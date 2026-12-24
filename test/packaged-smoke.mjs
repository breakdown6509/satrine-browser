import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/*
 * Packaged-build smoke test: launches the unpacked packaged app (dist/win-unpacked) with Playwright
 * and checks the things a development launch cannot show:
 *   - the packaged app starts, is packaged and reports the package.json version
 *   - the browser UI window opens with the address bar
 *   - the default update channel is Stable
 *   - a local web page opens in the packaged build and its script/DOM run
 * It uses a temp user data folder and never touches the normal Satrine profile.
 * Run: npm run test:packaged   (needs `npm run pack` first; optional arg SATRINE_PACKAGED_EXE)
 */
const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const DEFAULT_EXE = path.join(ROOT, 'dist', 'win-unpacked', 'Satrine Browser.exe');
const EXE = path.resolve(process.env.SATRINE_PACKAGED_EXE || process.argv[2] || DEFAULT_EXE);
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-packaged-smoke-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let fails = 0;
function check(ok, label, detail = '') {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? ` -- ${detail}` : ''}`);
}

async function waitFor(fn, description, timeout = 30000, interval = 250) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) { lastError = err; }
    await sleep(interval);
  }
  throw new Error(`Timed out after ${timeout}ms waiting for ${description}${lastError ? `: ${lastError.message}` : ''}`);
}

async function main() {
  if (!fs.existsSync(EXE)) throw new Error(`Packaged exe not found: ${EXE}. Run "npm run pack" first.`);
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html><head><title>Packaged Smoke</title></head><body><h1 id="smoke">packaged-smoke-ok</h1></body></html>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const pageUrl = `http://127.0.0.1:${server.address().port}/smoke`;
  let app = null;
  try {
    const env = {
      ...process.env,
      SATRINE_USER_DATA: USER_DATA,
      SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR,
      SATRINE_TORRENT_DIR: path.join(DOWNLOAD_DIR, 'Torrents'),
      SATRINE_DISABLE_AUTO_UPDATE: '1',
    };
    for (const key of ['SATRINE_UPDATE_FEED', 'SATRINE_UPDATE_PUBLIC_KEY', 'SATRINE_PORTABLE_DIR', 'PORTABLE_EXECUTABLE_DIR', 'PORTABLE_EXECUTABLE_FILE']) delete env[key];
    app = await electron.launch({ executablePath: EXE, args: [], cwd: ROOT, env, timeout: 90000 });
    const page = await waitFor(async () => {
      for (const candidate of app.windows()) {
        try {
          if (await candidate.locator('#address-input').count()) return candidate;
        } catch (_) { /* window may still be loading */ }
      }
      return null;
    }, 'browser UI window with address bar', 45000, 300);
    await page.waitForSelector('#address-input', { timeout: 30000 });
    check(true, 'packaged app starts and shows the browser window with the address bar');

    const info = await app.evaluate(({ app: electronApp }) => ({ packaged: electronApp.isPackaged, version: electronApp.getVersion(), name: electronApp.getName() }));
    check(info.packaged === true, 'app.isPackaged is true', JSON.stringify(info));
    check(info.version === pkg.version, `packaged version matches package.json (${pkg.version})`, `got ${info.version}`);

    const getState = () => page.evaluate(() => window.satrine.getState());
    const state = await waitFor(async () => {
      const s = await getState();
      return s && Array.isArray(s.tabs) && s.tabs.length ? s : null;
    }, 'app state with tabs', 20000, 200);
    check(state.info && state.info.appVersion === pkg.version, 'app state reports the packaged version', state.info && state.info.appVersion);
    check(state.settings && state.settings.updateChannel === 'stable', 'default update channel is stable', state.settings && state.settings.updateChannel);

    await page.locator('#address-input').click();
    await page.locator('#address-input').fill(pageUrl);
    await page.locator('#address-input').press('Enter');
    const loaded = await waitFor(async () => {
      const s = await getState();
      const active = s.tabs.find((t) => t.id === s.activeTabId);
      return active && active.url === pageUrl && !active.loading ? active : null;
    }, 'local test page to load in the active tab', 20000, 200);
    check(Boolean(loaded), 'a local web page opens in the packaged build');
    const smokeText = await app.evaluate(async ({ webContents }, target) => {
      for (let i = 0; i < 40; i += 1) {
        const wc = webContents.getAllWebContents().find((w) => !w.isDestroyed() && w.getURL() === target);
        if (wc) {
          try {
            return await wc.executeJavaScript('document.getElementById("smoke") ? document.getElementById("smoke").textContent : ""');
          } catch (_) { return ''; }
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return '';
    }, pageUrl);
    check(smokeText === 'packaged-smoke-ok', 'the page DOM and scripts run in the packaged build', JSON.stringify(smokeText));
  } finally {
    try { if (app) await app.close(); } catch (_) { /* ignore */ }
    try { server.close(); } catch (_) { /* ignore */ }
    try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }
  if (fails) {
    console.log(`\nFAILED: ${fails} packaged smoke check(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log('\nAll packaged smoke checks passed.');
  }
}

main().catch((err) => {
  console.error(`FAIL  packaged smoke test error: ${err && err.message ? err.message : err}`);
  process.exitCode = 1;
});
