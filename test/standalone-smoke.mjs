import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/*
 * Automated smoke test for the single-file standalone exe.
 * It copies the exe to an empty temp folder, launches it with a loopback link, checks:
 *   - SatrineData and Downloads are created next to the copied exe
 *   - Tor connects on 127.0.0.1:19050 (log line and tor-data folder)
 *   - the default browser registration points to the copied exe, not the temp unpack folder
 *   - the link passed on first launch opens and enters local history
 *   - a second launch exits quickly and opens its link in the first instance (single-instance lock)
 * Then it closes the app, restores the previous default browser registration and removes the temp folder.
 *
 * Playwright cannot attach to the self-extracting NSIS launcher, so this test uses the log file,
 * folders, history file and registry instead of driving the browser UI.
 */
const require = createRequire(import.meta.url);
const { REG_KEYS, APP_REG_NAME, parseRegString } = require('../lib/default-browser.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const DEFAULT_EXE = path.join(ROOT, 'dist', `Satrine-Standalone-${pkg.version}-win-x64.exe`);
const SOURCE_EXE = path.resolve(process.env.SATRINE_STANDALONE_EXE || process.argv[2] || DEFAULT_EXE);
const IS_WINDOWS = process.platform === 'win32';
const SYSTEM_ROOT = process.env.SystemRoot || 'C:\\Windows';
const REG_EXE = path.join(SYSTEM_ROOT, 'System32', 'reg.exe');
const TASKKILL_EXE = path.join(SYSTEM_ROOT, 'System32', 'taskkill.exe');
const TOR_PORT = 19050;
const CLIENT_KEY = REG_KEYS.CLIENT;
const PROG_KEY = REG_KEYS.PROG;
const COMMAND_KEY = REG_KEYS.COMMAND;
const REGISTERED_APPS_KEY = REG_KEYS.REGISTERED_APPS;
const TOR_LINE = `Tor connected on 127.0.0.1:${TOR_PORT}`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function runReg(args) {
  const result = spawnSync(REG_EXE, args, { encoding: 'utf8', windowsHide: true });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    error: result.error,
  };
}

function queryDefaultValue(key) {
  const result = runReg(['query', key, '/ve']);
  if (result.status !== 0) return null;
  return parseRegString(result.stdout);
}

function queryValue(key, valueName) {
  const result = runReg(['query', key, '/v', valueName]);
  if (result.status !== 0) return null;
  return parseRegString(result.stdout, valueName);
}

function exportKey(key, file) {
  const exists = runReg(['query', key]);
  if (exists.status !== 0) return { exists: false, file: null };
  const result = runReg(['export', key, file, '/y']);
  if (result.status !== 0 || !fs.existsSync(file)) {
    throw new Error(`Could not save registry backup for ${key}: ${(result.stderr || result.stdout || (result.error && result.error.message) || '').trim()}`);
  }
  return { exists: true, file };
}

function snapshotRegistration(backupDir) {
  return {
    client: exportKey(CLIENT_KEY, path.join(backupDir, 'client.reg')),
    prog: exportKey(PROG_KEY, path.join(backupDir, 'prog.reg')),
    progCommand: queryDefaultValue(COMMAND_KEY),
    registeredValue: queryValue(REGISTERED_APPS_KEY, APP_REG_NAME),
  };
}

function deleteKey(key) {
  if (runReg(['query', key]).status !== 0) return null;
  const result = runReg(['delete', key, '/f']);
  if (result.status === 0 || runReg(['query', key]).status !== 0) return null;
  return `Could not delete ${key}: ${(result.stderr || result.stdout || '').trim()}`;
}

function restoreRegistration(snapshot) {
  const errors = [];
  const restoreKey = (key, item) => {
    // Delete first so old subkeys/values that the test added do not survive a merge import.
    const delError = deleteKey(key);
    if (delError) errors.push(delError);
    if (item.exists && item.file) {
      const result = runReg(['import', item.file]);
      if (result.status !== 0) errors.push(`Could not restore ${key}: ${(result.stderr || result.stdout || '').trim()}`);
    }
  };
  if (snapshot.client) restoreKey(CLIENT_KEY, snapshot.client);
  if (snapshot.prog) restoreKey(PROG_KEY, snapshot.prog);

  if (snapshot.registeredValue == null) {
    const result = runReg(['delete', REGISTERED_APPS_KEY, '/v', APP_REG_NAME, '/f']);
    if (result.status !== 0 && queryValue(REGISTERED_APPS_KEY, APP_REG_NAME) != null) {
      errors.push(`Could not remove RegisteredApplications\\${APP_REG_NAME}: ${(result.stderr || result.stdout || '').trim()}`);
    }
  } else {
    const result = runReg([
      'add', REGISTERED_APPS_KEY, '/v', APP_REG_NAME, '/t', 'REG_SZ', '/d', snapshot.registeredValue, '/f',
    ]);
    if (result.status !== 0) errors.push(`Could not restore RegisteredApplications: ${(result.stderr || result.stdout || '').trim()}`);
  }

  const restoredCommand = queryDefaultValue(COMMAND_KEY);
  if (restoredCommand !== snapshot.progCommand) {
    errors.push(`Registry restore mismatch for open command (got ${JSON.stringify(restoredCommand)})`);
  }
  const restoredRegistered = queryValue(REGISTERED_APPS_KEY, APP_REG_NAME);
  if (restoredRegistered !== snapshot.registeredValue) {
    errors.push(`Registry restore mismatch for RegisteredApplications (got ${JSON.stringify(restoredRegistered)})`);
  }
  return errors;
}

function runPowerShell(command) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
  });
  return {
    status: result.status,
    stdout: (result.stdout || '').trim(),
    stderr: (result.stderr || '').trim(),
    error: result.error,
  };
}

function findMainPid(wrapperPid) {
  // The NSIS portable wrapper starts one "Satrine Browser.exe" main process in its unpack folder.
  const script = [
    `$p = Get-CimInstance Win32_Process -Filter "ParentProcessId = ${Number(wrapperPid)}"`,
    "| Where-Object { $_.Name -eq 'Satrine Browser.exe' }",
    '| Sort-Object CreationDate | Select-Object -First 1;',
    'if ($p) { [Console]::Out.Write($p.ProcessId) }',
  ].join(' ');
  const result = runPowerShell(script);
  const pid = Number(result.stdout);
  return Number.isInteger(pid) && pid > 0 ? pid : null;
}

function isProcessAlive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function taskkill(args) {
  return spawnSync(TASKKILL_EXE, args, { encoding: 'utf8', windowsHide: true });
}

function forceKillTree(pid) {
  if (!pid) return;
  taskkill(['/PID', String(pid), '/T', '/F']);
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function waitFor(fn, description, timeout, interval = 300) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await sleep(interval);
  }
  throw new Error(`Timed out after ${timeout}ms waiting for ${description}${lastError ? ` (last error: ${lastError.message})` : ''}`);
}

function readTail(file, lines = 30) {
  try {
    if (!fs.existsSync(file)) return '(log file not created)';
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).slice(-lines).join('\n');
  } catch (err) {
    return `(could not read log: ${err.message})`;
  }
}

function removeDir(dir) {
  if (!dir || !fs.existsSync(dir)) return;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

function startLinkServer() {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end('<!doctype html><html><head><meta charset="utf-8"><title>Standalone Smoke Link</title></head><body>ok</body></html>');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function waitForHistoryEntry(historyFile, url) {
  return waitFor(() => {
    try {
      const list = JSON.parse(fs.readFileSync(historyFile, 'utf8'));
      return Array.isArray(list) && list.some((entry) => entry.url === url);
    } catch (_) {
      return false;
    }
  }, `history entry for ${url}`, 30000);
}

async function closeApp(wrapper, mainPid) {
  if (!wrapper) {
    if (mainPid) {
      forceKillTree(mainPid);
      await sleep(200);
    }
    return;
  }
  if (mainPid) {
    // No /F: Windows sends WM_CLOSE to the browser window. Electron then quits and the NSIS
    // wrapper removes its temporary unpack folder before it exits.
    taskkill(['/PID', String(mainPid)]);
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const wrapperGone = wrapper.exitCode !== null || wrapper.signalCode !== null;
      if (wrapperGone && !isProcessAlive(mainPid)) break;
      await sleep(250);
    }
  }
  const wrapperGone = wrapper.exitCode !== null || wrapper.signalCode !== null;
  if (!wrapperGone) forceKillTree(wrapper.pid);
  if (mainPid && isProcessAlive(mainPid)) forceKillTree(mainPid);
  await sleep(400);
}

async function main() {
  if (!IS_WINDOWS) throw new Error('The standalone smoke test only runs on Windows.');
  if (!fs.existsSync(SOURCE_EXE)) {
    throw new Error(`Standalone exe not found: ${SOURCE_EXE}. Run "npm run standalone" first.`);
  }
  if (!(await isPortFree(TOR_PORT))) {
    throw new Error(`Port ${TOR_PORT} is already in use. Close running Satrine windows and Tor, then run the test again.`);
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-standalone-smoke-'));
  const appDir = path.join(tempRoot, 'app');
  const backupDir = path.join(tempRoot, 'registry-backup');
  const dataDir = path.join(appDir, 'SatrineData');
  const downloadsDir = path.join(appDir, 'Downloads');
  const historyFile = path.join(dataDir, 'history.json');
  const logFile = path.join(dataDir, 'satrine.log');
  const copiedExe = path.join(appDir, path.basename(SOURCE_EXE));
  let wrapper = null;
  let secondWrapper = null;
  let linkServer = null;
  let mainPid = null;
  let registrationSnapshot = null;
  let failed = false;

  console.log(`[standalone-smoke] Source exe: ${SOURCE_EXE}`);

  try {
    fs.mkdirSync(appDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });
    console.log(`[standalone-smoke] Copying exe to ${appDir} ...`);
    fs.copyFileSync(SOURCE_EXE, copiedExe);
    assert.equal(fs.statSync(copiedExe).size, fs.statSync(SOURCE_EXE).size, 'copied exe should have the same size as the source');

    registrationSnapshot = snapshotRegistration(backupDir);
    linkServer = await startLinkServer();
    const baseUrl = `http://127.0.0.1:${linkServer.address().port}`;
    const firstLink = `${baseUrl}/standalone-first`;

    const env = { ...process.env };
    for (const name of [
      'SATRINE_PORTABLE_DIR', 'PORTABLE_EXECUTABLE_DIR', 'PORTABLE_EXECUTABLE_FILE',
      'PORTABLE_EXECUTABLE_APP_FILENAME', 'SATRINE_USER_DATA', 'SATRINE_DOWNLOAD_DIR',
      'SATRINE_TORRENT_DIR',
    ]) {
      delete env[name];
    }

    let spawnError = null;
    wrapper = spawn(copiedExe, [firstLink], {
      cwd: appDir,
      env,
      stdio: 'ignore',
      windowsHide: false,
    });
    wrapper.once('error', (err) => { spawnError = err; });
    console.log(`[standalone-smoke] Launched standalone wrapper (pid ${wrapper.pid}) with a test link. Waiting for Tor ...`);

    await waitFor(() => {
      if (spawnError) throw spawnError;
      if (wrapper.exitCode !== null || wrapper.signalCode !== null) {
        throw new Error(`Standalone app exited before Tor connected (code ${wrapper.exitCode}, signal ${wrapper.signalCode}).`);
      }
      if (!fs.existsSync(logFile)) return false;
      return fs.readFileSync(logFile, 'utf8').includes(TOR_LINE);
    }, 'standalone log line "Tor connected"', 120000);

    // Find the main browser process now so the test can close only its own process tree later.
    mainPid = await waitFor(() => findMainPid(wrapper.pid), 'standalone main browser process', 10000, 500);

    assert.equal(fs.existsSync(dataDir) && fs.statSync(dataDir).isDirectory(), true, `data folder should exist next to the exe: ${dataDir}`);
    assert.equal(fs.existsSync(downloadsDir) && fs.statSync(downloadsDir).isDirectory(), true, `downloads folder should exist next to the exe: ${downloadsDir}`);
    assert.equal(fs.existsSync(path.join(dataDir, 'tor-data')) && fs.statSync(path.join(dataDir, 'tor-data')).isDirectory(), true, 'Tor data folder should exist in SatrineData');
    assert.ok(fs.readFileSync(logFile, 'utf8').includes(TOR_LINE), `log should contain "${TOR_LINE}"`);
    console.log('PASS data folders exist next to the exe (SatrineData, Downloads, tor-data)');
    console.log(`PASS Tor connected on 127.0.0.1:${TOR_PORT}`);

    await waitForHistoryEntry(historyFile, firstLink);
    console.log('PASS link passed on first launch opened in a tab');

    const expectedCommand = `"${copiedExe}" "%1"`;
    const registeredCommand = await waitFor(() => {
      const value = queryDefaultValue(COMMAND_KEY);
      if (!value) return false;
      return value.toLowerCase() === expectedCommand.toLowerCase() ? value : false;
    }, 'default browser registration pointing to the copied exe', 15000, 300);
    assert.equal(registeredCommand.toLowerCase(), expectedCommand.toLowerCase(), 'registered command should use the copied standalone exe path');
    console.log(`PASS registered exe path: ${registeredCommand}`);

    // Launch the same copied exe again with another link. The second app must exit through the
    // single-instance lock and the first window must open the link.
    const secondLink = `${baseUrl}/standalone-second`;
    let secondSpawnError = null;
    secondWrapper = spawn(copiedExe, [secondLink], {
      cwd: appDir,
      env,
      stdio: 'ignore',
      windowsHide: false,
    });
    secondWrapper.once('error', (err) => { secondSpawnError = err; });
    console.log('[standalone-smoke] Launched a second instance with another test link ...');
    await waitFor(() => {
      if (secondSpawnError) throw secondSpawnError;
      return secondWrapper.exitCode !== null || secondWrapper.signalCode !== null;
    }, 'second standalone instance to exit', 90000);
    assert.equal(secondWrapper.exitCode, 0, `second standalone instance should exit with code 0 (got code ${secondWrapper.exitCode}, signal ${secondWrapper.signalCode})`);
    assert.equal(wrapper.exitCode === null && wrapper.signalCode === null && isProcessAlive(mainPid), true, 'first standalone instance should stay running');
    await waitForHistoryEntry(historyFile, secondLink);
    console.log('PASS second launch exits and opens its link in the first window');
  } catch (err) {
    failed = true;
    console.error(`\nFAIL: ${err.message}`);
    console.error('--- satrine.log (tail) ---');
    console.error(readTail(logFile));
    process.exitCode = 1;
  } finally {
    const cleanupErrors = [];
    const hadMainPid = mainPid;
    try {
      if (secondWrapper && secondWrapper.exitCode === null && secondWrapper.signalCode === null) {
        forceKillTree(secondWrapper.pid);
        await sleep(300);
      }
      await closeApp(wrapper, mainPid);
      if (wrapper && wrapper.exitCode === null && wrapper.signalCode === null) {
        cleanupErrors.push('standalone wrapper did not exit');
      }
      if (hadMainPid && isProcessAlive(hadMainPid)) cleanupErrors.push('standalone browser process is still running');
    } catch (err) {
      cleanupErrors.push(`could not close the app: ${err.message}`);
    }
    if (registrationSnapshot) {
      try {
        cleanupErrors.push(...restoreRegistration(registrationSnapshot));
      } catch (err) {
        cleanupErrors.push(`could not restore registry: ${err.message}`);
      }
    }
    try {
      removeDir(tempRoot);
      if (fs.existsSync(tempRoot)) cleanupErrors.push(`temp folder still exists: ${tempRoot}`);
    } catch (err) {
      cleanupErrors.push(`could not remove temp folder: ${err.message}`);
    }
    if (linkServer) {
      try {
        await new Promise((resolve) => {
          let finished = false;
          const finish = () => { if (!finished) { finished = true; resolve(); } };
          try {
            linkServer.close(finish);
            if (typeof linkServer.closeAllConnections === 'function') linkServer.closeAllConnections();
          } catch (_) { finish(); }
          setTimeout(finish, 1000);
        });
      } catch (_) { /* ignore */ }
    }
    if (cleanupErrors.length) {
      failed = true;
      process.exitCode = 1;
      for (const line of cleanupErrors) console.error(`CLEANUP ERROR: ${line}`);
    } else if (!failed) {
      console.log('PASS app closed, registry restored and temp folder removed');
    }
  }

  if (!failed) console.log('\nSTANDALONE SMOKE TEST PASSED');
}

await main();
