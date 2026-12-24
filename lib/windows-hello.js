'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

/*
 * One-Tap Unlock with Windows Hello (PIN, fingerprint or face).
 *
 * Windows checks the user with UserConsentVerifier from the Windows Runtime. We call it through
 * PowerShell so no native module is needed. After Windows approves the user, the vault master
 * password is read from a secret encrypted by Electron safeStorage (Windows DPAPI). The master
 * password itself is never stored in plain text.
 */

const AVAILABILITY = {
  0: { available: true, reason: '' },
  1: { available: false, reason: 'This computer does not have Windows Hello hardware.' },
  2: { available: false, reason: 'Windows Hello is not set up for this Windows user.' },
  3: { available: false, reason: 'Windows Hello is turned off by policy on this computer.' },
  4: { available: false, reason: 'Windows Hello is busy right now. Try again in a moment.' },
};

const VERIFY_RESULTS = {
  0: { ok: true, canceled: false },
  1: { ok: false, canceled: false, error: 'This computer does not have Windows Hello hardware.' },
  2: { ok: false, canceled: false, error: 'Windows Hello is not set up for this Windows user. Use your master password.' },
  3: { ok: false, canceled: false, error: 'Windows Hello is turned off by policy on this computer. Use your master password.' },
  4: { ok: false, canceled: false, error: 'Windows Hello is busy right now. Use your master password or try again.' },
  5: { ok: false, canceled: false, error: 'Windows Hello did not recognize you after several tries. Use your master password.' },
  6: { ok: false, canceled: true, error: 'Windows Hello was canceled. Use your master password or try again.' },
};

function psQuote(text) {
  return `'${String(text == null ? '' : text).replace(/'/g, "''")}'`;
}

function wrapPowerShell(body) {
  return [
    "$ErrorActionPreference = 'Stop'",
    'try {',
    '  Add-Type -AssemblyName System.Runtime.WindowsRuntime | Out-Null',
    '  $null = [Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    // Single quotes keep the backtick in the generic interface name IAsyncOperation`1 literal.
    // With double quotes PowerShell treats `1 as an escape and the lookup returns nothing.
    "  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1)",
    "  if ($null -eq $asTask) { throw 'The Windows Runtime async helper was not found.' }",
    '  function Await-WinRt($op, $type) {',
    '    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))',
    '    $task.Wait(-1) | Out-Null',
    '    return $task.Result',
    '  }',
    body,
    '} catch {',
    '  Write-Output ("ERROR:" + $_.Exception.Message)',
    '}',
  ].join('\n');
}

function availabilityScript() {
  return wrapPowerShell([
    '  $type = [Windows.Security.Credentials.UI.UserConsentVerifierAvailability, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    '  $result = Await-WinRt ([Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()) $type',
    '  Write-Output ("VALUE:" + [int]$result)',
  ].join('\n'));
}

function verifyScript(message) {
  return wrapPowerShell([
    '  $type = [Windows.Security.Credentials.UI.UserConsentVerificationResult, Windows.Security.Credentials.UI, ContentType=WindowsRuntime]',
    `  $result = Await-WinRt ([Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync(${psQuote(message)})) $type`,
    '  Write-Output ("VALUE:" + [int]$result)',
  ].join('\n'));
}

function runPowerShell(script, { timeoutMs = 120000, execFileImpl = execFile } = {}) {
  return new Promise((resolve) => {
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    try {
      execFileImpl('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 64 * 1024,
      }, (err, stdout, stderr) => {
        const out = String(stdout || '').trim();
        const valueMatch = /VALUE:(-?\d+)/.exec(out);
        if (valueMatch) return resolve({ ok: true, value: Number(valueMatch[1]), raw: out });
        const errorMatch = /ERROR:([^\r\n]*)/.exec(`${out}\n${stderr || ''}`);
        if (err && err.killed) return resolve({ ok: false, error: 'Windows Hello timed out.' });
        resolve({ ok: false, error: errorMatch ? errorMatch[1].trim() : (err ? err.message : 'Windows Hello did not answer.') });
      });
    } catch (err) {
      resolve({ ok: false, error: err.message });
    }
  });
}

/** Ask Windows whether Windows Hello can be used. */
async function checkWindowsHello({ platform = process.platform, run = runPowerShell } = {}) {
  if (platform !== 'win32') return { available: false, reason: 'Windows Hello is only available on Windows.', enabled: false };
  const res = await run(availabilityScript(), { timeoutMs: 15000 });
  if (!res.ok) return { available: false, reason: 'Windows Hello could not be checked on this computer. Use your master password.', detail: res.error };
  return { ...(AVAILABILITY[res.value] || { available: false, reason: 'Windows Hello is not available. Use your master password.' }), code: res.value };
}

/** Show the Windows Hello prompt. The returned promise resolves only after Windows answers. */
async function verifyWindowsHello({ message = 'Unlock your Satrine Password Vault', platform = process.platform, run = runPowerShell } = {}) {
  if (platform !== 'win32') return { ok: false, canceled: false, error: 'Windows Hello is only available on Windows. Use your master password.' };
  const res = await run(verifyScript(message), { timeoutMs: 120000 });
  if (!res.ok) return { ok: false, canceled: false, error: 'Windows Hello could not verify you. Use your master password.' };
  const mapped = VERIFY_RESULTS[res.value] || { ok: false, canceled: false, error: 'Windows Hello did not verify you. Use your master password.' };
  return { ...mapped, code: res.value };
}

/**
 * Stores the master password encrypted by OS credential storage and releases it only after a
 * successful Windows Hello check. Disabling or resetting removes the stored secret.
 */
class HelloUnlock {
  constructor({ file, safeStorage = null, log = () => {}, verify = verifyWindowsHello, check = checkWindowsHello, platform = process.platform } = {}) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.log = log;
    this.verify = verify;
    this.check = check;
    this.platform = platform;
  }

  encryptionAvailable() {
    try { return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable()); } catch (_) { return false; }
  }

  isEnabled() {
    try {
      if (!fs.existsSync(this.file)) return false;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Boolean(raw && raw.scheme === 'safe' && typeof raw.data === 'string' && raw.data);
    } catch (_) { return false; }
  }

  enable(password) {
    const value = String(password == null ? '' : password);
    if (!value) return { ok: false, error: 'Enter your master password first.' };
    if (!this.encryptionAvailable()) return { ok: false, error: 'Secure storage is not available on this computer. One-Tap Unlock cannot be saved safely.' };
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const data = this.safeStorage.encryptString(value).toString('base64');
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, scheme: 'safe', data, updatedAt: Date.now() }, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
      return { ok: true };
    } catch (err) {
      this.log(`hello unlock save error: ${err.message}`);
      return { ok: false, error: 'Could not save One-Tap Unlock on this computer.' };
    }
  }

  disable() {
    try {
      if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    } catch (err) {
      this.log(`hello unlock remove error: ${err.message}`);
      return { ok: false, error: 'Could not turn off One-Tap Unlock.' };
    }
    return { ok: true };
  }

  readSecret() {
    if (!this.isEnabled() || !this.encryptionAvailable()) return '';
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return this.safeStorage.decryptString(Buffer.from(raw.data, 'base64'));
    } catch (err) {
      this.log(`hello unlock read error: ${err.message}`);
      return '';
    }
  }

  async availability() {
    const res = await this.check({ platform: this.platform });
    return { ...res, enabled: this.isEnabled() };
  }

  /** Verify with Windows Hello and then return the protected master password. */
  async unlock({ reason = 'Unlock your Satrine Password Vault' } = {}) {
    if (!this.isEnabled()) return { ok: false, error: 'One-Tap Unlock is not turned on. Use your master password.' };
    if (!this.encryptionAvailable()) return { ok: false, error: 'Secure storage is not available on this computer. Use your master password.' };
    let verified;
    try {
      verified = await this.verify({ message: reason, platform: this.platform });
    } catch (err) {
      verified = { ok: false, canceled: false, error: err.message || 'Windows Hello failed.' };
    }
    if (!verified || !verified.ok) {
      return { ok: false, canceled: Boolean(verified && verified.canceled), error: (verified && verified.error) || 'Windows Hello did not verify you. Use your master password.' };
    }
    const secret = this.readSecret();
    if (!secret) return { ok: false, error: 'The saved Windows Hello key could not be read. Use your master password and turn One-Tap Unlock on again.' };
    return { ok: true, password: secret };
  }
}

module.exports = {
  HelloUnlock,
  checkWindowsHello,
  verifyWindowsHello,
  availabilityScript,
  verifyScript,
  AVAILABILITY,
  VERIFY_RESULTS,
};
