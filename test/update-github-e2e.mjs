// GitHub releases update check end-to-end test (development app, local mock GitHub API).
// Checks that Satrine reads GitHub releases, verifies the installer, auto-downloads and tries
// to install when Check for updates is clicked in Settings, and refuses bad releases.
// Run: node test/update-github-e2e.mjs   (no Internet needed)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const updater = require('../lib/updater.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// This test uses a fake installer and checks the development-only install message, so it runs
// against the development app only. A packaged build would really start the fake installer.
const EXE = null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-update-github-'));
const USER_DATA = path.join(TEST_ROOT, 'data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
fs.writeFileSync(path.join(USER_DATA, 'settings.json'), JSON.stringify({
  welcomeSeen: true, firstRunComplete: true, torEnabled: false, vpnEnabled: false, blockAds: false, autoUpdateCheck: true,
}));

const keys = crypto.generateKeyPairSync('ed25519');
const publicKeyPem = keys.publicKey.export({ type: 'spki', format: 'pem' });
const privateKeyPem = keys.privateKey.export({ type: 'pkcs8', format: 'pem' });
const NEW_VERSION = '9.9.8';
const BODY = Buffer.from('satrine github update installer payload for the local test server');
const GOOD_SHA = crypto.createHash('sha256').update(BODY).digest('hex');

let fails = 0;
function check(ok, label) {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}

// ---- Mock GitHub API and release asset server ----
const state = { apiStatus: 200, downloads: 0, manifestFetches: 0, releaseMode: 'digest' };
const server = http.createServer((req, res) => {
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const installerUrl = `${base}/releases/download/v${NEW_VERSION}/Install-Satrine-${NEW_VERSION}.exe`;
  const manifestUrl = `${base}/releases/download/v${NEW_VERSION}/update-manifest.json`;
  const url = req.url.split('?')[0];
  if (url === '/api/releases') {
    if (state.apiStatus !== 200) {
      res.writeHead(state.apiStatus, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'API rate limit exceeded' }));
      return;
    }
    let releases = [];
    if (state.releaseMode === 'uptodate') {
      releases = [{ tag_name: 'v1.5.1', draft: false, prerelease: false, body: 'Old release', published_at: '2026-12-24T05:55:58Z', assets: [] }];
    } else if (state.releaseMode === 'nodigest') {
      releases = [{ tag_name: `v${NEW_VERSION}`, draft: false, prerelease: false, body: 'No digest', published_at: '2026-12-24T00:00:00Z', assets: [{ name: `Install-Satrine-${NEW_VERSION}.exe`, size: BODY.length, digest: null, browser_download_url: installerUrl }] }];
    } else {
      const assets = [{ name: `Install-Satrine-${NEW_VERSION}.exe`, size: BODY.length, digest: `sha256:${GOOD_SHA}`, browser_download_url: installerUrl }];
      if (['signed', 'bad-signature', 'wrong-fingerprint'].includes(state.releaseMode)) {
        const manifest = {
          version: NEW_VERSION, url: installerUrl, sha256: state.releaseMode === 'wrong-fingerprint' ? 'c'.repeat(64) : GOOD_SHA,
          size: BODY.length, notes: 'GitHub signed update', publishedAt: '2026-12-24T00:00:00Z',
          sequence: Math.floor(Date.now() / 1000), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        };
        const key = state.releaseMode === 'bad-signature' ? crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) : privateKeyPem;
        manifest.signature = updater.signUpdateManifest(manifest, key);
        manifest.signatureV2 = updater.signUpdateManifestV2(manifest, key);
        state.manifestText = JSON.stringify(manifest, null, 2);
        assets.push({ name: 'update-manifest.json', size: Buffer.byteLength(state.manifestText), digest: null, browser_download_url: manifestUrl });
      }
      releases = [{
        tag_name: `v${NEW_VERSION}`, draft: false, prerelease: false, name: `Satrine ${NEW_VERSION}`,
        body: 'GitHub release notes for the test update', published_at: '2026-12-24T00:00:00Z', assets,
      }];
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(releases));
    return;
  }
  if (url === `/releases/download/v${NEW_VERSION}/update-manifest.json`) {
    state.manifestFetches += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(state.manifestText || '{}');
    return;
  }
  if (url === `/releases/download/v${NEW_VERSION}/Install-Satrine-${NEW_VERSION}.exe`) {
    state.downloads += 1;
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': BODY.length });
    res.end(BODY);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const PORT = server.address().port;
const API_URL = `http://127.0.0.1:${PORT}/api/releases`;

async function getState(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return null;
    try { return await win.webContents.executeJavaScript('window.satrine.getState()'); } catch (_) { return null; }
  });
}

async function waitForState(app, predicate, timeoutMs = 15000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await getState(app);
    if (last && last.updates && predicate(last.updates)) return last.updates;
    await sleep(150);
  }
  return last ? last.updates : null;
}

async function clickMenuItem(app, label) {
  return app.evaluate(({ Menu, BrowserWindow }, wanted) => {
    const walk = (items) => {
      for (const item of items || []) {
        if (item.submenu) { if (walk(item.submenu.items)) return true; continue; }
        if (item.label === wanted && typeof item.click === 'function') { item.click(item, BrowserWindow.getFocusedWindow(), {}); return true; }
      }
      return false;
    };
    const menu = Menu.getApplicationMenu();
    return menu ? walk(menu.items) : false;
  }, label);
}

const env = {
  ...process.env,
  SATRINE_USER_DATA: USER_DATA,
  SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR,
  SATRINE_UPDATE_GITHUB_API: API_URL,
  SATRINE_UPDATE_PUBLIC_KEY: publicKeyPem.replace(/\n/g, '\\n'),
  SATRINE_UPDATE_AUTOCHECK_MS: '1200',
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.SATRINE_E2E_EXE;
delete env.SATRINE_UPDATE_FEED;
const opts = { cwd: ROOT, env, timeout: 60000 };
if (EXE) { opts.executablePath = EXE; opts.args = []; } else { opts.args = [ROOT]; }
const app = await electron.launch(opts);
try {
  const page = await app.firstWindow();
  await page.waitForSelector('#address-input', { timeout: 30000 });
  await sleep(800);

  // 1. Automatic start check reads the GitHub releases list (digest-only release, no signed manifest).
  state.releaseMode = 'digest';
  let u = await waitForState(app, (x) => x.status === 'available' && x.latestVersion === NEW_VERSION, 12000);
  check(Boolean(u && u.status === 'available' && u.latestVersion === NEW_VERSION), `startup check finds GitHub release ${NEW_VERSION} (status ${u && u.status}, version ${u && u.latestVersion})`);
  check(Boolean(u && u.configured && u.source === 'github'), 'the update source is GitHub by default');
  check(Boolean(u && /GitHub release notes/.test(u.notes || '')), 'release notes come from the GitHub release');
  await page.waitForSelector('#update-banner:not([hidden]) [data-action="update-now"]', { timeout: 6000 });
  const bannerText = await page.locator('#update-banner').innerText();
  check(new RegExp(`Satrine ${NEW_VERSION.replace(/\./g, '\\.')} is ready`).test(bannerText) && /Update Satrine/.test(bannerText), 'the update bar offers Update Satrine for the GitHub release');
  check(state.downloads === 0, 'the automatic check does not download anything by itself');

  // Open Settings > Updates.
  const opened = await clickMenuItem(app, 'Settings');
  check(opened === true, 'the application menu opens Settings');
  await page.waitForSelector('#modal-root:not([hidden]) #settings-search', { timeout: 8000 });
  await page.click('#modal-root [data-settings-cat="updates"]');
  await page.waitForSelector('#update-section-body [data-action="update-check"]', { timeout: 5000 });
  const sectionHelp = await page.locator('#update-section-body').innerText();
  check(/GitHub releases of Satrine Browser/.test(sectionHelp) && /breakdown6509\/satrine-browser/.test(sectionHelp), 'Settings says updates come from the Satrine Browser GitHub releases');

  const checkButton = page.locator('#update-section-body [data-action="update-check"]');
  const savedInstaller = path.join(USER_DATA, 'updates', `Install-Satrine-${NEW_VERSION}.exe`);

  // 2. Settings Check for updates: check GitHub, download automatically, then try to install.
  // This is a development copy, so the install step reports its normal limit; the download
  // must start from the single Check for updates click.
  state.releaseMode = 'digest';
  const beforeDownloads = state.downloads;
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'downloaded' && x.verified === true, 15000);
  check(Boolean(u && u.status === 'downloaded' && u.verified === true), `Check for updates downloads and verifies the GitHub release by itself (status ${u && u.status})`);
  check(state.downloads === beforeDownloads + 1, `the installer was downloaded once from the GitHub release URL (${state.downloads - beforeDownloads})`);
  check(fs.existsSync(savedInstaller) && updater.sha256File(savedInstaller) === GOOD_SHA, 'the saved installer matches the GitHub SHA-256 digest');
  await page.waitForSelector('#toast.show', { timeout: 5000 });
  const toast = await page.locator('#toast').innerText();
  check(/only be installed from the installed version/i.test(toast), `after the automatic download the install step runs and reports the development limit (toast: ${JSON.stringify(toast.slice(0, 90))})`);
  await page.waitForSelector('#update-message', { timeout: 5000 });
  check(/passed its security check/i.test(await page.locator('#update-message').innerText()), 'Settings shows that the downloaded update passed its security check');

  // 3. A GitHub release with the signed update-manifest.json asset: Satrine checks the signature
  // and that the signed list matches the GitHub installer, then downloads it.
  state.releaseMode = 'signed';
  const beforeSigned = state.downloads;
  const beforeManifest = state.manifestFetches;
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'downloaded' && x.verified === true && x.error === '', 15000);
  // The download counter changes only after the signature and matching checks pass.
  const midDownloads = state.downloads;
  check(midDownloads === beforeSigned + 1, `the signed manifest on the GitHub release is used and the installer downloads once (${midDownloads - beforeSigned})`);
  check(state.manifestFetches === beforeManifest + 1, 'the signed update-manifest.json asset was fetched once');
  check(Boolean(u && u.status === 'downloaded' && u.verified === true), 'the signed GitHub release passes its check and is ready to install');

  // 4. A signed manifest whose fingerprint does not match the GitHub installer file is refused.
  state.releaseMode = 'wrong-fingerprint';
  const beforeWrong = state.downloads;
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'error' && /fingerprint does not match the GitHub installer file/i.test(x.error || ''), 10000);
  check(Boolean(u && /fingerprint does not match the GitHub installer file/i.test(u.error || '')), `a signed list with a different fingerprint is refused (${u && u.error})`);
  check(state.downloads === beforeWrong, 'nothing is downloaded when the signed list does not match GitHub');
  check(/Not checked yet/.test(await page.locator('#update-latest').innerText()) || (u.latestVersion === ''), 'a refused release is not shown as an available version');

  // 5. A signed manifest with a bad signature is refused.
  state.releaseMode = 'bad-signature';
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'error' && /signature is not valid/i.test(x.error || ''), 10000);
  check(Boolean(u && /signature is not valid/i.test(u.error || '')), `a signed list with a bad signature is refused (${u && u.error})`);

  // 6. A newer GitHub release without a SHA-256 digest or signed list is refused.
  state.releaseMode = 'nodigest';
  const beforeNoDigest = state.downloads;
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'error' && /SHA-256 fingerprint or signed update list/i.test(x.error || ''), 10000);
  check(Boolean(u && /SHA-256 fingerprint or signed update list/i.test(u.error || '')), `a release with no digest and no signed list is refused (${u && u.error})`);
  check(state.downloads === beforeNoDigest, 'nothing is downloaded for a release that cannot be checked');

  // 7. A GitHub 403 (rate limit) answer gets a plain message.
  state.apiStatus = 403;
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'error' && /GitHub refused the update check \(code 403\)/i.test(x.error || ''), 10000);
  check(Boolean(u && /GitHub refused the update check \(code 403\)/i.test(u.error || '') && /request limit/i.test(u.error || '')), `a GitHub 403 answer gets a plain rate-limit message (${u && u.error})`);
  await page.waitForSelector('#update-message', { timeout: 4000 });
  check(/GitHub refused the update check \(code 403\)/.test(await page.locator('#update-message').innerText()), 'Settings shows the GitHub 403 message in Update status');
  state.apiStatus = 200;

  // 8. No newer GitHub release: Satrine reports that it is up to date and hides the update bar.
  state.releaseMode = 'uptodate';
  await checkButton.click();
  u = await waitForState(app, (x) => x.status === 'uptodate', 10000);
  check(Boolean(u && u.status === 'uptodate'), `an older GitHub release reports Satrine is up to date (status ${u && u.status}, version ${u && u.latestVersion})`);
  await page.waitForSelector('#update-message', { timeout: 4000 });
  check(/newest version/.test(await page.locator('#update-message').innerText()), 'Settings says Satrine is the newest version');
  const bannerHidden = await page.locator('#update-banner').isHidden();
  check(bannerHidden === true, 'the update bar hides when there is no newer GitHub release');

  console.log(`\n${fails ? 'FAILED' : 'ALL'} ${fails ? `${fails} CHECK(S) FAILED` : 'GITHUB UPDATE CHECKS PASSED'}`);
} catch (err) {
  fails += 1;
  console.error('CHECK ERROR:', err && err.stack ? err.stack : err);
  try { console.error('log tail:', fs.existsSync(path.join(USER_DATA, 'satrine.log')) ? fs.readFileSync(path.join(USER_DATA, 'satrine.log'), 'utf8').split(/\r?\n/).slice(-20).join('\n') : 'none'); } catch (_) { /* ignore */ }
} finally {
  try { await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  if (!fails) {
    try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  } else {
    console.log(`Test files kept at: ${TEST_ROOT}`);
  }
}
process.exit(fails ? 1 : 0);
