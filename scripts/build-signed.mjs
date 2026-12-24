// Build the Windows installer with code signing (electron-builder reads CSC_LINK and
// CSC_KEY_PASSWORD, or the WIN_ versions) and then check the Authenticode signatures.
//
//   npm run dist:signed        # build dist/Install Satrine.exe with signing, then verify
//   npm run verify:signature   # only verify the built files in dist/
//
// Signing values can come from the environment or from a local file `.signing.env`
// in the project root (KEY=value lines; the file is not committed). See docs/CODE_SIGNING.md.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(ROOT, '.signing.env');
const VERIFY_ONLY = process.argv.includes('--verify-only');
const FILES = [
  path.join(ROOT, 'dist', 'Install Satrine.exe'),
  path.join(ROOT, 'dist', 'win-unpacked', 'Satrine Browser.exe'),
];

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

// Load .signing.env without overriding values that are already set.
function loadEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return false;
  const lines = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined || process.env[key] === '') process.env[key] = value;
  }
  return true;
}

function signingValues() {
  const link = process.env.WIN_CSC_LINK || process.env.CSC_LINK || '';
  const password = process.env.WIN_CSC_KEY_PASSWORD || process.env.CSC_KEY_PASSWORD || '';
  return { link, password };
}

function describeLink(link) {
  if (/^https:\/\//i.test(link)) return 'URL';
  if (/^[A-Za-z]:[\\/]/.test(link) || link.startsWith('/') || link.startsWith('.')) return 'file path';
  return 'base64 text';
}

function checkCertificateLink(link, password) {
  if (!link) fail('CSC_LINK is not set. Set CSC_LINK and CSC_KEY_PASSWORD (see docs/CODE_SIGNING.md).');
  if (!password) fail('CSC_KEY_PASSWORD is not set. Set it together with CSC_LINK (see docs/CODE_SIGNING.md).');
  const kind = describeLink(link);
  if (kind === 'file path') {
    const full = path.resolve(ROOT, link);
    if (!fs.existsSync(full)) fail(`CSC_LINK points to a file that does not exist: ${full}`);
  }
}

function verifySignatures() {
  const ps = `
    $ErrorActionPreference = 'Stop'
    $out = @()
    foreach ($f in $env:SATRINE_VERIFY_FILES -split "\\|") {
      if (-not (Test-Path -LiteralPath $f)) {
        $out += [pscustomobject]@{ file = $f; exists = $false; status = 'Missing'; signer = '' }
        continue
      }
      $sig = Get-AuthenticodeSignature -LiteralPath $f
      $out += [pscustomobject]@{
        file = $f
        exists = $true
        status = [string]$sig.Status
        message = [string]$sig.StatusMessage
        signer = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
        thumbprint = if ($sig.SignerCertificate) { $sig.SignerCertificate.Thumbprint } else { '' }
      }
    }
    $out | ConvertTo-Json -Compress
  `;
  const res = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
    encoding: 'utf8',
    env: { ...process.env, SATRINE_VERIFY_FILES: FILES.join('|') },
  });
  if (res.status !== 0) fail(`signature check could not run: ${(res.stderr || res.stdout || '').trim()}`);
  let rows;
  try { rows = JSON.parse(res.stdout.trim()); } catch (err) { fail(`could not read signature check output: ${res.stdout}`); }
  if (!Array.isArray(rows)) rows = [rows];
  let bad = 0;
  for (const row of rows) {
    const name = path.relative(ROOT, row.file);
    if (!row.exists) {
      console.log(`FAIL  ${name}: file not found`);
      bad += 1;
      continue;
    }
    if (row.status === 'Valid') {
      console.log(`PASS  ${name}: Valid signature by ${row.signer}`);
    } else if (row.status === 'NotTrusted' || (row.status === 'UnknownError' && /not trusted|trusted root|certificate chain|untrusted/i.test(String(row.message || '')))) {
      // The signature is present but this machine does not trust the certificate root
      // (for example a self-signed test certificate). Windows on user PCs checks trust.
      console.log(`WARN  ${name}: ${row.status} (signed by ${row.signer || 'unknown'}; this PC does not trust the certificate)`);
    } else {
      // Any other status (including a changed file or an invalid signature) is a failure.
      console.log(`FAIL  ${name}: ${row.status} (${row.message || 'invalid signature'}; signed by ${row.signer || 'none'})`);
      bad += 1;
    }
  }
  return bad;
}

if (!VERIFY_ONLY) {
  const usedFile = loadEnvFile();
  const { link, password } = signingValues();
  checkCertificateLink(link, password);
  console.log(`Signing with CSC_LINK (${describeLink(link)})${usedFile ? ' from .signing.env' : ' from the environment'}.`);
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const build = spawnSync(npmCmd, ['run', 'dist'], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, CSC_LINK: link, CSC_KEY_PASSWORD: password },
    shell: process.platform === 'win32',
  });
  if (build.status !== 0) fail('electron-builder failed. Read the output above. Check CSC_LINK and CSC_KEY_PASSWORD.');
}

console.log('Checking Authenticode signatures...');
const bad = verifySignatures();
if (bad > 0) {
  console.error(`ERROR: ${bad} file(s) are not signed.`);
  process.exit(1);
}
console.log('Signature check done.');
