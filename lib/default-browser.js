'use strict';

const path = require('path');
const { execFile, spawn } = require('child_process');

// Windows knows browsers through HKCU\Software\Clients\StartMenuInternet\<name> and the
// RegisteredApplications list. Windows protects the real default choice (UserChoice),
// so Satrine registers itself and opens the Windows Default apps page for the user to confirm.

const APP_REG_NAME = 'Satrine';
const PROG_ID = 'SatrineHTML';
const CLIENT_KEY = 'HKCU\\Software\\Clients\\StartMenuInternet\\Satrine';
const CAPABILITIES_KEY = `${CLIENT_KEY}\\Capabilities`;
const CAPABILITIES_REL = 'Software\\Clients\\StartMenuInternet\\Satrine\\Capabilities';
const PROG_KEY = `HKCU\\Software\\Classes\\${PROG_ID}`;
const COMMAND_KEY = `${PROG_KEY}\\shell\\open\\command`;
const REGISTERED_APPS_KEY = 'HKCU\\Software\\RegisteredApplications';
const USER_CHOICE_BASE = 'HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations';
const REG_KEYS = { CLIENT: CLIENT_KEY, PROG: PROG_KEY, COMMAND: COMMAND_KEY, REGISTERED_APPS: REGISTERED_APPS_KEY };

function regExe() {
  const root = process.env.SystemRoot || 'C:\\Windows';
  return path.join(root, 'System32', 'reg.exe');
}

function runReg(args) {
  return new Promise((resolve) => {
    execFile(regExe(), args, { windowsHide: true, timeout: 5000 }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
        error: error ? (error.message || String(error)) : '',
      });
    });
  });
}

function regAdd(key, valueName, type, data) {
  const args = ['add', key];
  if (valueName == null) args.push('/ve');
  else args.push('/v', valueName);
  args.push('/t', type, '/d', String(data), '/f');
  return runReg(args);
}

function buildLaunchCommand({ isPackaged, execPath, appDir }) {
  if (isPackaged) return `"${execPath}" "%1"`;
  return `"${execPath}" "${appDir}" "%1"`;
}

function parseUserChoiceProgId(output) {
  // Match only a value line such as "    ProgId    REG_SZ    SatrineHTML". Do not match the
  // key path line, which can also end in "ProgId" (for example UserChoiceLatest\\ProgId).
  const match = /^\s*ProgId\s+REG_(?:EXPAND_)?SZ\s+([^\r\n]+)$/im.exec(String(output || ''));
  return match ? match[1].trim() : '';
}

/** Read one REG_SZ value from reg.exe query output. Pass valueName for /v, or null for /ve. */
function parseRegString(output, valueName = null) {
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = /^\s*(.+?)\s+REG_(?:EXPAND_)?SZ\s+(.*)$/.exec(line);
    if (!match) continue;
    if (valueName == null || match[1] === valueName) return match[2];
  }
  return null;
}

/** Choose the current ProgId from UserChoiceLatest and the older UserChoice output. */
function pickUserChoiceProgId(latestOutput, legacyOutput) {
  return parseUserChoiceProgId(latestOutput) || parseUserChoiceProgId(legacyOutput);
}

async function readUserChoiceProgId(scheme) {
  const base = `${USER_CHOICE_BASE}\\${scheme}`;
  // Windows 11 24H2 and later record the real Default apps choice in UserChoiceLatest\ProgId
  // and can leave the legacy UserChoice value stale. Read the new key first, then fall back.
  const latest = await runReg(['query', `${base}\\UserChoiceLatest\\ProgId`, '/v', 'ProgId']);
  const legacy = await runReg(['query', `${base}\\UserChoice`, '/v', 'ProgId']);
  return pickUserChoiceProgId(latest.ok ? latest.stdout : '', legacy.ok ? legacy.stdout : '');
}

async function isDefaultBrowser() {
  if (process.platform !== 'win32') return false;
  for (const scheme of ['http', 'https']) {
    if ((await readUserChoiceProgId(scheme)) !== PROG_ID) return false;
  }
  return true;
}

function notifyShellAssociationsChanged() {
  if (process.platform !== 'win32') return;
  const script = "Add-Type -Namespace Satrine -Name ShellNative -MemberDefinition '[System.Runtime.InteropServices.DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);'; [Satrine.ShellNative]::SHChangeNotify(0x08000000, 0, [System.IntPtr]::Zero, [System.IntPtr]::Zero)";
  try {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script], {
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', () => {});
    child.unref();
  } catch (_) { /* best effort */ }
}

async function registerBrowser({ isPackaged, execPath, appDir, description }) {
  if (process.platform !== 'win32') return { ok: false, changed: false, error: 'Default browser registration is only available on Windows.' };
  const command = buildLaunchCommand({ isPackaged, execPath, appDir });
  const icon = `"${execPath}",0`;

  // Skip registry writes only when the command and the RegisteredApplications entry match exactly.
  const current = await runReg(['query', COMMAND_KEY, '/ve']);
  const currentCommand = current.ok ? parseRegString(current.stdout) : null;
  const registered = await runReg(['query', REGISTERED_APPS_KEY, '/v', APP_REG_NAME]);
  const registeredValue = registered.ok ? parseRegString(registered.stdout, APP_REG_NAME) : null;
  if (currentCommand === command && registeredValue === CAPABILITIES_REL) {
    return { ok: true, changed: false };
  }

  const writes = [
    [CLIENT_KEY, null, 'REG_SZ', APP_REG_NAME],
    [`${CLIENT_KEY}\\DefaultIcon`, null, 'REG_SZ', icon],
    [`${CLIENT_KEY}\\shell\\open\\command`, null, 'REG_SZ', command],
    [CAPABILITIES_KEY, 'ApplicationName', 'REG_SZ', APP_REG_NAME],
    [CAPABILITIES_KEY, 'ApplicationDescription', 'REG_SZ', description || 'Satrine Browser'],
    [CAPABILITIES_KEY, 'ApplicationIcon', 'REG_SZ', icon],
    [`${CAPABILITIES_KEY}\\URLAssociations`, 'http', 'REG_SZ', PROG_ID],
    [`${CAPABILITIES_KEY}\\URLAssociations`, 'https', 'REG_SZ', PROG_ID],
    [`${CAPABILITIES_KEY}\\FileAssociations`, '.htm', 'REG_SZ', PROG_ID],
    [`${CAPABILITIES_KEY}\\FileAssociations`, '.html', 'REG_SZ', PROG_ID],
    [`${CAPABILITIES_KEY}\\StartMenu`, 'StartMenuInternet', 'REG_SZ', APP_REG_NAME],
    [REGISTERED_APPS_KEY, APP_REG_NAME, 'REG_SZ', CAPABILITIES_REL],
    [PROG_KEY, null, 'REG_SZ', 'Satrine HTML Document'],
    [`${PROG_KEY}\\DefaultIcon`, null, 'REG_SZ', icon],
    [`${PROG_KEY}\\Application`, 'ApplicationName', 'REG_SZ', APP_REG_NAME],
    [`${PROG_KEY}\\Application`, 'ApplicationIcon', 'REG_SZ', icon],
    [COMMAND_KEY, null, 'REG_SZ', command],
  ];

  for (const [key, valueName, type, data] of writes) {
    const res = await regAdd(key, valueName, type, data);
    if (!res.ok) {
      return { ok: false, changed: true, error: res.stderr.trim() || res.error || 'Could not write the default browser registration.' };
    }
  }
  notifyShellAssociationsChanged();
  return { ok: true, changed: true };
}

async function openDefaultAppsSettings(shell) {
  const deepLink = `ms-settings:defaultapps?registeredAppUser=${encodeURIComponent(APP_REG_NAME)}`;
  try {
    await shell.openExternal(deepLink);
    return { ok: true };
  } catch (_) {
    try {
      await shell.openExternal('ms-settings:defaultapps');
      return { ok: true, fallback: true };
    } catch (err) {
      return { ok: false, error: 'Could not open Windows Default apps settings.' };
    }
  }
}

module.exports = {
  APP_REG_NAME,
  PROG_ID,
  REG_KEYS,
  buildLaunchCommand,
  parseUserChoiceProgId,
  pickUserChoiceProgId,
  parseRegString,
  isDefaultBrowser,
  registerBrowser,
  openDefaultAppsSettings,
};
