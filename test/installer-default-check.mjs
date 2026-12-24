import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/*
 * Automated check for the Windows installer in the default per-user folder.
 *
 * It runs "Install Satrine.exe /S" with no /D switch, so the installer uses its default per-user
 * folder (%LOCALAPPDATA%\Programs\Satrine Browser), then checks:
 *   - the installed files, the bundled Tor and VPN engines and the app.asar hash
 *   - the installed app.asar holds the new slogan and brand line on New Tab and Welcome
 *   - the installed exe version info
 *   - the Desktop and Start Menu shortcuts (target, working folder and icon) and the uninstall entry
 *   - the installed app starts through the Start Menu shortcut with a temporary data folder, stays
 *     running, writes the startup and Satine engine log lines without an error line, registers
 *     itself for Windows Default apps, and closes cleanly on request
 *   - the temporary data folder is removed
 *
 * The check installs over any older copy in the default folder and leaves the new build installed
 * for the current user. It needs the built installer and the built app.asar from "npm run dist".
 * The temporary-folder installer check (silent install, checks, launch, silent uninstall) is separate.
 */
const require = createRequire(import.meta.url);
const { REG_KEYS, APP_REG_NAME, parseRegString } = require('../lib/default-browser.js');
const asar = require('@electron/asar');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const IS_WINDOWS = process.platform === 'win32';
const SYSTEM_ROOT = process.env.SystemRoot || 'C:\\Windows';
const REG_EXE = path.join(SYSTEM_ROOT, 'System32', 'reg.exe');
const TASKKILL_EXE = path.join(SYSTEM_ROOT, 'System32', 'taskkill.exe');

const INSTALLER = path.resolve(process.env.SATRINE_INSTALLER_EXE || process.argv[2] || path.join(ROOT, 'dist', 'Install Satrine.exe'));
const BUILT_ASAR = path.resolve(process.env.SATRINE_BUILT_ASAR || path.join(ROOT, 'dist', 'win-unpacked', 'resources', 'app.asar'));
const LOCAL_APP_DATA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const INSTALL_DIR = path.join(LOCAL_APP_DATA, 'Programs', 'Satrine Browser');
const APP_EXE = path.join(INSTALL_DIR, 'Satrine Browser.exe');
const UNINSTALLER = path.join(INSTALL_DIR, 'Uninstall Satrine Browser.exe');
const INSTALLED_ASAR = path.join(INSTALL_DIR, 'resources', 'app.asar');
const TOR_EXE = path.join(INSTALL_DIR, 'resources', 'vendor', 'tor', 'tor', 'tor.exe');
const VPN_EXE = path.join(INSTALL_DIR, 'resources', 'vendor', 'vpn', 'usque.exe');
const SHORTCUT_FILE = 'Satrine Browser.lnk';
const INSTALL_GUID = '366049d3-243e-55d5-9e55-261339bf8862';
const UNINSTALL_KEY = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${INSTALL_GUID}`;
const INSTALL_KEY = `HKCU\\Software\\${INSTALL_GUID}`;
const SLOGAN = 'Designed for the Way You Browse.';
const BRAND_LINE = 'Meet Satrine. Your browser. Your way.';
const PROCESS_NAME = 'Satrine Browser';
const START_LINE = `Starting Satrine Browser ${pkg.version}`;
const ENGINE_LINE = 'Satine engine ready: 0 indexed page(s), 0 in queue.';
const LAUNCH_MIN_MS = 11000;
const TOR_PORT = 19050;
const PRODUCT_NAME = pkg.build?.productName || pkg.productName || pkg.name;
const COMPANY_NAME = typeof pkg.author === 'string' ? pkg.author : (pkg.author?.name || '');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isFile(file) {
  try {
    return fs.statSync(file).isFile();
  } catch (_) {
    return false;
  }
}

function isDir(dir) {
  try {
    return fs.statSync(dir).isDirectory();
  } catch (_) {
    return false;
  }
}

function samePath(a, b) {
  if (!a || !b) return false;
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

function sha256File(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch (_) {
    return null;
  }
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (_) {
    return '';
  }
}

function runReg(args) {
  const result = spawnSync(REG_EXE, args, { encoding: 'utf8', windowsHide: true, timeout: 10000 });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error,
  };
}

function regKeyExists(key) {
  return runReg(['query', key]).status === 0;
}

function regValue(key, valueName) {
  const args = ['query', key];
  if (valueName == null) args.push('/ve');
  else args.push('/v', valueName);
  const result = runReg(args);
  if (result.status !== 0) return null;
  return parseRegString(result.stdout, valueName == null ? null : valueName);
}

function runPowerShell(script, extraEnv = {}, timeout = 60000) {
  const full = `$ProgressPreference = 'SilentlyContinue'\n[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n${script}`;
  const encoded = Buffer.from(full, 'utf16le').toString('base64');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    encoding: 'utf8',
    windowsHide: true,
    timeout,
    env: { ...process.env, ...extraEnv },
  });
  return {
    status: result.status,
    stdout: (result.stdout || '').replace(/^\uFEFF/, '').trim(),
    stderr: (result.stderr || '').replace(/^\uFEFF/, '').trim(),
    error: result.error,
  };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

function readVersionInfo(exe) {
  const script = `
$v = (Get-Item -LiteralPath $env:SATRINE_EXE).VersionInfo
[pscustomobject]@{
  productName = [string]$v.ProductName
  companyName = [string]$v.CompanyName
  fileDescription = [string]$v.FileDescription
  productVersion = [string]$v.ProductVersion
  fileVersion = [string]$v.FileVersion
} | ConvertTo-Json -Compress
`;
  const result = runPowerShell(script, { SATRINE_EXE: exe });
  if (result.status !== 0) return null;
  return parseJson(result.stdout);
}

function readShortcuts() {
  const script = `
$ws = New-Object -ComObject WScript.Shell
$out = [ordered]@{}
foreach ($pair in @(@('desktop', [Environment]::GetFolderPath('Desktop')), @('programs', [Environment]::GetFolderPath('Programs')))) {
  $lnk = Join-Path $pair[1] $env:SATRINE_SHORTCUT_FILE
  $item = [ordered]@{
    exists = [bool](Test-Path -LiteralPath $lnk)
    path = [string]$lnk
    target = ''
    workingDirectory = ''
    iconLocation = ''
  }
  if ($item.exists) {
    $s = $ws.CreateShortcut($lnk)
    $item.target = [string]$s.TargetPath
    $item.workingDirectory = [string]$s.WorkingDirectory
    $item.iconLocation = [string]$s.IconLocation
  }
  $out[$pair[0]] = $item
}
$out | ConvertTo-Json -Depth 4 -Compress
`;
  const result = runPowerShell(script, { SATRINE_SHORTCUT_FILE: SHORTCUT_FILE });
  if (result.status !== 0) return null;
  return parseJson(result.stdout);
}

function listSatrineProcesses() {
  const script = `
$procs = @(Get-Process -Name $env:SATRINE_PROCESS_NAME -ErrorAction SilentlyContinue | ForEach-Object {
  [pscustomobject]@{
    id = [int]$_.Id
    path = [string]$_.Path
    window = [int64]$_.MainWindowHandle
    title = [string]$_.MainWindowTitle
  }
})
ConvertTo-Json -InputObject $procs -Compress
`;
  const result = runPowerShell(script, { SATRINE_PROCESS_NAME: PROCESS_NAME });
  if (result.status !== 0) {
    throw new Error(`Could not list running Satrine processes: ${result.error ? result.error.message : (result.stderr || `exit code ${result.status}`)}`);
  }
  const data = parseJson(result.stdout);
  if (data == null) return [];
  return Array.isArray(data) ? data : [data];
}

function listInstalledProcesses() {
  const script = `
$root = $env:SATRINE_INSTALL_DIR.TrimEnd('\\') + '\\'
$procs = @(Get-Process -Name 'Satrine Browser','tor','usque' -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object {
  [pscustomobject]@{
    id = [int]$_.Id
    name = [string]$_.ProcessName
    path = [string]$_.Path
    window = [int64]$_.MainWindowHandle
    title = [string]$_.MainWindowTitle
  }
})
ConvertTo-Json -InputObject @($procs) -Compress
`;
  const result = runPowerShell(script, { SATRINE_INSTALL_DIR: INSTALL_DIR });
  if (result.status !== 0) {
    throw new Error(`Could not list processes in the install folder: ${result.error ? result.error.message : (result.stderr || `exit code ${result.status}`)}`);
  }
  const data = parseJson(result.stdout);
  if (data == null) return [];
  return Array.isArray(data) ? data : [data];
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

function closeMainWindow(pid) {
  const script = `
$p = Get-Process -Id $env:SATRINE_PID -ErrorAction SilentlyContinue
if ($p) { [Console]::Out.Write([string]($p.CloseMainWindow())) } else { [Console]::Out.Write('no-process') }
`;
  return runPowerShell(script, { SATRINE_PID: String(pid) }, 30000);
}

function forceKillInstalledProcesses() {
  const left = listInstalledProcesses();
  for (const proc of left) {
    spawnSync(TASKKILL_EXE, ['/PID', String(proc.id), '/T', '/F'], { encoding: 'utf8', windowsHide: true });
  }
  return left.length;
}

async function main() {
  if (!IS_WINDOWS) throw new Error('The installer default-folder check only runs on Windows.');
  if (!isFile(INSTALLER)) throw new Error(`Installer not found: ${INSTALLER}. Run "npm run dist" first.`);
  if (!isFile(BUILT_ASAR)) throw new Error(`Built app.asar not found: ${BUILT_ASAR}. Run "npm run dist" first.`);

  for (const name of [
    'SATRINE_USER_DATA', 'SATRINE_PORTABLE_DIR', 'PORTABLE_EXECUTABLE_DIR', 'PORTABLE_EXECUTABLE_FILE',
    'PORTABLE_EXECUTABLE_APP_FILENAME', 'SATRINE_DOWNLOAD_DIR', 'SATRINE_TORRENT_DIR',
  ]) {
    delete process.env[name];
  }

  const runningBefore = listSatrineProcesses();
  if (runningBefore.length) {
    throw new Error(`Close Satrine Browser before this check (${runningBefore.length} process(es) are running).`);
  }
  const installedRunningBefore = listInstalledProcesses();
  if (installedRunningBefore.length) {
    throw new Error(`Close Satrine and its Tor/VPN engines before this check (${installedRunningBefore.map((proc) => proc.name).join(', ')} running from ${INSTALL_DIR}).`);
  }
  if (!(await isPortFree(TOR_PORT))) {
    throw new Error(`Port ${TOR_PORT} (Satrine's Tor port) is already in use. Close running Satrine windows and Tor, then run the check again.`);
  }

  const results = { pass: 0, failures: [] };
  const verify = (name, ok, detail = '') => {
    if (ok) {
      results.pass += 1;
      console.log(`PASS ${name}`);
      return true;
    }
    const line = detail ? `${name} — ${detail}` : name;
    results.failures.push(line);
    console.log(`FAIL ${line}`);
    return false;
  };

  const installerHash = sha256File(INSTALLER);
  const builtHash = sha256File(BUILT_ASAR);
  const hadFolder = isDir(INSTALL_DIR);
  const asarBefore = hadFolder ? sha256File(INSTALLED_ASAR) : null;
  console.log(`[installer-default-check] Installer: ${INSTALLER} (${fs.statSync(INSTALLER).size.toLocaleString('en-US')} bytes, SHA-256 ${installerHash})`);
  console.log(`[installer-default-check] Built app.asar SHA-256: ${builtHash}`);
  console.log(`[installer-default-check] Default per-user folder: ${INSTALL_DIR}`);
  console.log(`[installer-default-check] Before install: ${hadFolder ? `folder exists, app.asar SHA-256 ${asarBefore || 'missing'}` : 'folder does not exist'}`);

  let dataDir = null;
  let fatal = null;
  try {
    console.log(`[installer-default-check] Running "${path.basename(INSTALLER)}" /S (no /D switch; default folder) ...`);
    const installRun = spawnSync(INSTALLER, ['/S'], { encoding: 'utf8', windowsHide: true, timeout: 300000 });
    const installOutput = [installRun.stderr, installRun.stdout].filter(Boolean).join(' ').trim().slice(0, 300);
    verify(
      'installer "/S" (no "/D") exited with code 0',
      installRun.status === 0 && !installRun.error,
      installRun.error ? installRun.error.message : `exit code ${installRun.status}${installOutput ? `: ${installOutput}` : ''}`,
    );

    // Installed files and app identity.
    verify(`default per-user install folder exists (${INSTALL_DIR})`, isDir(INSTALL_DIR));
    verify('installed Satrine Browser.exe', isFile(APP_EXE));
    verify('installed Uninstall Satrine Browser.exe', isFile(UNINSTALLER));
    verify('installed resources\\app.asar', isFile(INSTALLED_ASAR));
    verify('installed bundled Tor engine (resources\\vendor\\tor\\tor\\tor.exe)', isFile(TOR_EXE));
    verify('installed bundled Free VPN engine (resources\\vendor\\vpn\\usque.exe)', isFile(VPN_EXE));

    const installedHash = sha256File(INSTALLED_ASAR);
    console.log(`[installer-default-check] Installed app.asar SHA-256: ${installedHash || 'missing'}`);
    verify(
      'installed resources\\app.asar SHA-256 equals the built app.asar',
      installedHash != null && installedHash === builtHash,
      `installed ${installedHash || 'missing'}, built ${builtHash || 'missing'}`,
    );

    let newTabCopy = false;
    let welcomeCopyCount = -1;
    let welcomeSloganCount = -1;
    let oldCopyGone = false;
    let asarReadError = '';
    try {
      if (installedHash) {
        const newTab = asar.extractFile(INSTALLED_ASAR, 'app/newtab.html').toString('utf8');
        const welcome = asar.extractFile(INSTALLED_ASAR, 'app/welcome.html').toString('utf8');
        oldCopyGone = !newTab.includes('A Better Way to Browse.') && !welcome.includes('A Better Way to Browse.')
          && !newTab.includes("it's Your internet, your way") && !welcome.includes("it's Your internet, your way");
        newTabCopy = newTab.includes(`<p class="tag-copy">${BRAND_LINE}</p>`)
          && newTab.includes(`<p class="tag">${SLOGAN}</p>`);
        welcomeCopyCount = welcome.split(BRAND_LINE).length - 1;
        welcomeSloganCount = welcome.split(SLOGAN).length - 1;
      }
    } catch (err) {
      asarReadError = err.message;
    }
    verify('installed app.asar has the new slogan and tag line on New Tab (old slogan and tagline absent)', newTabCopy && oldCopyGone, asarReadError || `newTabCopy=${newTabCopy}, oldCopyGone=${oldCopyGone}`);
    verify('installed app.asar has the new slogan twice and the new brand line twice on Welcome (hero and closing)', welcomeCopyCount === 2 && welcomeSloganCount === 2 && oldCopyGone, asarReadError || `found ${welcomeCopyCount} brand lines, ${welcomeSloganCount} slogans, oldCopyGone=${oldCopyGone}`);

    const version = isFile(APP_EXE) ? readVersionInfo(APP_EXE) : null;
    const expectedProductVersion = `${pkg.version}.0`;
    verify(
      `installed exe version info: ProductName "${PRODUCT_NAME}", FileDescription "${PRODUCT_NAME}", CompanyName "${COMPANY_NAME}"`,
      !!version && version.productName === PRODUCT_NAME && version.fileDescription === PRODUCT_NAME && version.companyName === COMPANY_NAME,
      version ? `got ${JSON.stringify(version)}` : 'no version info',
    );
    verify(
      `installed exe version info: ProductVersion ${expectedProductVersion}, FileVersion ${pkg.version}`,
      !!version && version.productVersion === expectedProductVersion && version.fileVersion === pkg.version,
      version ? `got ProductVersion ${version.productVersion}, FileVersion ${version.fileVersion}` : 'no version info',
    );

    // Desktop and Start Menu shortcuts (the real folders, including a redirected Desktop).
    const shortcuts = readShortcuts();
    const expectedIcon = `${APP_EXE},0`;
    for (const [key, label] of [['desktop', 'Desktop'], ['programs', 'Start Menu']]) {
      const sc = shortcuts && shortcuts[key] ? shortcuts[key] : null;
      const missingNote = sc ? `missing at ${sc.path}` : 'shortcut info not available';
      if (sc) console.log(`[installer-default-check] ${label} shortcut: ${sc.path}`);
      verify(`${label} shortcut Satrine Browser.lnk exists`, !!sc && sc.exists === true, missingNote);
      verify(`${label} shortcut targets the installed Satrine Browser.exe`, !!sc && samePath(sc.target, APP_EXE), sc ? `target ${sc.target || '(empty)'}` : missingNote);
      verify(`${label} shortcut working folder is the default install folder`, !!sc && samePath(sc.workingDirectory, INSTALL_DIR), sc ? `working folder ${sc.workingDirectory || '(empty)'}` : missingNote);
      verify(`${label} shortcut icon is the installed Satrine Browser.exe`, !!sc && String(sc.iconLocation || '').toLowerCase() === expectedIcon.toLowerCase(), sc ? `icon ${sc.iconLocation || '(empty)'}` : missingNote);
    }

    // Uninstall and install registry entries.
    verify(`uninstall entry exists (${UNINSTALL_KEY})`, regKeyExists(UNINSTALL_KEY));
    const displayName = regValue(UNINSTALL_KEY, 'DisplayName');
    const displayVersion = regValue(UNINSTALL_KEY, 'DisplayVersion');
    const publisher = regValue(UNINSTALL_KEY, 'Publisher');
    verify(
      `uninstall entry: DisplayName "${PRODUCT_NAME}", DisplayVersion "${pkg.version}", Publisher "${COMPANY_NAME}"`,
      displayName === PRODUCT_NAME && displayVersion === pkg.version && publisher === COMPANY_NAME,
      `got ${displayName} | ${displayVersion} | ${publisher}`,
    );
    const expectedUninstallString = `"${UNINSTALLER}" /currentuser`;
    const uninstallString = regValue(UNINSTALL_KEY, 'UninstallString');
    verify('uninstall entry: UninstallString runs the installed uninstaller', !!uninstallString && uninstallString.toLowerCase() === expectedUninstallString.toLowerCase(), `got ${uninstallString}`);
    const quietUninstallString = regValue(UNINSTALL_KEY, 'QuietUninstallString');
    verify('uninstall entry: QuietUninstallString runs the installed uninstaller', !!quietUninstallString && quietUninstallString.toLowerCase() === `${expectedUninstallString} /S`.toLowerCase(), `got ${quietUninstallString}`);
    const displayIcon = regValue(UNINSTALL_KEY, 'DisplayIcon');
    verify('uninstall entry: DisplayIcon uses the installed uninstallerIcon.ico', samePath(displayIcon, path.join(INSTALL_DIR, 'uninstallerIcon.ico')), `got ${displayIcon}`);
    const installLocation = regValue(INSTALL_KEY, 'InstallLocation');
    verify('install registry InstallLocation is the default install folder', samePath(installLocation, INSTALL_DIR), `got ${installLocation}`);

    // Launch the installed app through the Start Menu shortcut with a temporary data folder.
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-installer-default-'));
    const logFile = path.join(dataDir, 'satrine.log');
    const startLnk = shortcuts && shortcuts.programs && shortcuts.programs.exists ? shortcuts.programs.path : null;
    let launchOk = false;
    let launchStartedAt = 0;
    if (startLnk) {
      launchStartedAt = Date.now();
      const launchRun = runPowerShell('Start-Process -FilePath $env:SATRINE_LNK', { SATRINE_LNK: startLnk, SATRINE_USER_DATA: dataDir }, 60000);
      launchOk = launchRun.status === 0 && !launchRun.error;
      if (!launchOk) console.log(`[installer-default-check] Start-Process failed: ${launchRun.error ? launchRun.error.message : (launchRun.stderr || `exit code ${launchRun.status}`)}`);
    } else {
      console.log('[installer-default-check] Start-Process skipped: Start Menu shortcut is missing.');
    }
    if (launchOk) {
      const deadline = Date.now() + 40000;
      while (Date.now() < deadline) {
        const log = readText(logFile);
        if (log.includes(START_LINE) && log.includes(ENGINE_LINE)) break;
        await sleep(250);
      }
      const remaining = LAUNCH_MIN_MS - (Date.now() - launchStartedAt);
      if (remaining > 0) await sleep(remaining);
    }
    const logText = readText(logFile);
    const procs = launchOk ? listSatrineProcesses() : [];
    const installedProcs = procs.filter((proc) => samePath(proc.path, APP_EXE));
    const foreignProcs = procs.filter((proc) => !samePath(proc.path, APP_EXE));
    const mainProc = installedProcs.find((proc) => Number(proc.window) !== 0) || null;
    const appLaunched = launchOk && installedProcs.length > 0;
    verify('installed app launched through the Start Menu shortcut', appLaunched, !launchOk ? 'Start-Process failed or Start Menu shortcut missing' : `no process from ${APP_EXE}`);
    verify('all running Satrine processes come from the default install folder', appLaunched && foreignProcs.length === 0, foreignProcs.map((proc) => proc.path || `pid ${proc.id}`).join(', '));
    verify(`installed app stays running after ${LAUNCH_MIN_MS / 1000} s with a main window`, appLaunched && !!mainProc, mainProc ? '' : `processes from install folder: ${installedProcs.length}, main window: none`);
    verify('satrine.log created in the temporary data folder', isFile(logFile));
    verify(`log contains "${START_LINE}"`, logText.includes(START_LINE));
    verify(`log contains "${ENGINE_LINE}"`, logText.includes(ENGINE_LINE));
    const errorLines = logText.split(/\r?\n/).filter((line) => /\b(error|failed|fatal|uncaught|exception|could not|unable to)\b/i.test(line));
    verify('log has no startup error line', logText.length > 0 && errorLines.length === 0, errorLines.join(' | ').slice(0, 300));

    const registered = regValue(REG_KEYS.REGISTERED_APPS, APP_REG_NAME);
    verify('Windows Default apps registration value Satrine points at Satrine Capabilities', registered === 'Software\\Clients\\StartMenuInternet\\Satrine\\Capabilities', `got ${registered}`);
    const openCommand = regValue(`${REG_KEYS.CLIENT}\\shell\\open\\command`, null);
    const expectedCommand = `"${APP_EXE}" "%1"`;
    verify('default app open command runs the installed Satrine Browser.exe', !!openCommand && openCommand.toLowerCase() === expectedCommand.toLowerCase(), `got ${openCommand}`);

    // Close the installed app cleanly.
    let closeOk = false;
    if (appLaunched && mainProc) {
      const closeRun = closeMainWindow(mainProc.id);
      closeOk = closeRun.status === 0 && closeRun.stdout === 'True';
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        if (listInstalledProcesses().length === 0) break;
        await sleep(300);
      }
    }
    const leftAfterClose = appLaunched ? listInstalledProcesses() : [];
    verify('window closed cleanly on request (CloseMainWindow)', closeOk, closeOk ? '' : (mainProc ? 'CloseMainWindow returned false' : 'no main window process'));
    verify('no installed Satrine, Tor or VPN process stayed after close', appLaunched && leftAfterClose.length === 0, appLaunched ? `${leftAfterClose.length} process(es) left: ${leftAfterClose.map((proc) => `${proc.name} (${proc.path})`).join(', ')}` : 'app did not launch');
  } catch (err) {
    fatal = err;
    results.failures.push(`fatal: ${err.message}`);
    console.error(`\nFATAL: ${err.message}`);
  } finally {
    try {
      forceKillInstalledProcesses();
      if (dataDir) await sleep(200);
    } catch (err) {
      results.failures.push(`cleanup: could not stop installed Satrine processes: ${err.message}`);
    }
    if (dataDir) {
      try {
        fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      } catch (err) {
        results.failures.push(`cleanup: could not remove temporary data folder: ${err.message}`);
      }
      verify('temporary data folder removed', !fs.existsSync(dataDir), dataDir);
    }
  }

  console.log(`INSTALL_CHECK_PASS=${results.pass}`);
  console.log(`INSTALL_CHECK_FAILS=${results.failures.length}`);
  if (results.failures.length || fatal) {
    for (const line of results.failures) console.log(`FAILED CHECK: ${line}`);
    console.log('INSTALLER DEFAULT FOLDER CHECK FAILED');
    process.exitCode = 1;
  } else {
    console.log(`[installer-default-check] Left installed for the current user: ${APP_EXE}`);
    console.log('INSTALLER DEFAULT FOLDER CHECK PASSED');
  }
}

await main();
