// Remember Me restart end-to-end test.
// Covers the behavior that needs more than one app start:
//   1. With Remember Me on, sign in to an untrusted site (127.0.0.1) and a trusted site (localhost)
//      with session cookies (plus a persistent cookie on the untrusted site). The session cookies
//      are saved while the app runs; after a forced exit, on the next app start both sites are
//      still signed in with the same cookie attributes.
//   2. In that second start, mark localhost as trusted and turn Remember Me off with the warning
//      accepted. Cookies must stay until the restart; the saved session cookie file is encrypted.
//   3. On the next app start, untrusted session cookies are removed, the trusted site stays signed
//      in, and persistent cookies are kept.
// Runs against the development app (npm run test:remember) or a packaged build with SATRINE_E2E_EXE.
// Uses only a local HTTP server on 127.0.0.1 / localhost; no internet access is needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-remember-e2e-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const UNSAFE_HOST = '127.0.0.1';
const TRUSTED_HOST = 'localhost';
const UNSAFE_SESSION = 'untrusted_session';
const UNSAFE_SESSION_VALUE = 'untrusted-ok';
const UNSAFE_SAVED = 'untrusted_saved';
const TRUSTED_SESSION = 'trusted_session';
const TRUSTED_SESSION_VALUE = 'trusted-ok';

function cookieFromHeader(header, name) {
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === name) return part.slice(idx + 1).trim();
  }
  return '';
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const host = String(req.headers.host || '').split(':')[0].toLowerCase();
  const html = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
  if (u.pathname === '/signin') {
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (host === TRUSTED_HOST) {
      headers['Set-Cookie'] = `${TRUSTED_SESSION}=${TRUSTED_SESSION_VALUE}; Path=/; HttpOnly; SameSite=Lax`;
    } else {
      headers['Set-Cookie'] = [
        `${UNSAFE_SESSION}=${UNSAFE_SESSION_VALUE}; Path=/; HttpOnly; SameSite=Lax`,
        `${UNSAFE_SAVED}=saved-ok; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax`,
      ];
    }
    res.writeHead(200, headers);
    return res.end(html('Sign in', `<h1 id="signin-host">Sign in page for ${host}</h1>`));
  }
  if (u.pathname === '/whoami') {
    const sessionName = host === TRUSTED_HOST ? TRUSTED_SESSION : UNSAFE_SESSION;
    const signedIn = cookieFromHeader(req.headers.cookie, sessionName) !== '';
    const saved = cookieFromHeader(req.headers.cookie, UNSAFE_SAVED) !== '';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(html('Who am I', `<h1 id="whoami">${signedIn ? 'Signed in' : 'Signed out'}</h1><p id="saved-cookie">${saved ? 'Saved cookie present' : 'No saved cookie'}</p>`));
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(html('Local Home', '<h1>Local test home</h1>'));
});

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------
const results = [];
const consoleErrors = [];
let app = null;
let page = null;
let port = 0;

async function waitFor(fn, label, timeout = 10000, interval = 120) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try { const v = await fn(); if (v) return v; } catch (_) { /* retry */ }
    await sleep(interval);
  }
  throw new Error(`Timed out: ${label}`);
}
async function step(name, fn) {
  const started = Date.now();
  process.stdout.write(`- ${name} ... `);
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS (${Date.now() - started}ms)`);
  } catch (err) {
    results.push({ name, ok: false, error: err.message });
    console.log('FAIL');
    throw err;
  }
}

const getState = () => page.evaluate(() => window.satrine.getState());
const normalCookies = () => app.evaluate(async ({ session }) => session.fromPartition('persist:satrine').cookies.get({}));
const siteCookies = async () => (await normalCookies())
  .filter((c) => c.domain === UNSAFE_HOST || c.domain === TRUSTED_HOST)
  .map((c) => ({
    name: c.name, domain: c.domain, value: c.value, session: c.session,
    httpOnly: Boolean(c.httpOnly), secure: Boolean(c.secure), sameSite: c.sameSite, hostOnly: Boolean(c.hostOnly),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));
const settingsOnDisk = () => JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));

async function clickMenuItem(label) {
  const clicked = await app.evaluate(({ Menu, BrowserWindow }, wanted) => {
    const walk = (items) => {
      for (const item of items || []) {
        if (item.submenu) {
          if (walk(item.submenu.items)) return true;
          continue;
        }
        if (item.label === wanted && typeof item.click === 'function') {
          item.click(item, BrowserWindow.getFocusedWindow(), {});
          return true;
        }
      }
      return false;
    };
    const menu = Menu.getApplicationMenu();
    return menu ? walk(menu.items) : false;
  }, label);
  assert.equal(clicked, true, `application menu item "${label}" should exist and be clickable`);
}

function onceDialog(handler) {
  const listener = async (dialog) => {
    try { await handler(dialog); } catch (err) { console.error(`DIALOG ERROR: ${err.message}`); throw err; } finally { page.off('dialog', listener); }
  };
  page.on('dialog', listener);
}
async function toggleSwitch(id) {
  await page.locator(`#${id}`).locator('..').locator('.slider').click();
}

async function navigate(input, part) {
  await page.fill('#address-input', input);
  await page.press('#address-input', 'Enter');
  await waitFor(async () => {
    const s = await getState();
    const tab = s.tabs.find((t) => t.id === s.activeTabId);
    return tab && tab.url.includes(part) && !tab.loading ? tab : null;
  }, `navigation to ${input}`, 30000, 150);
}

const textForUrl = (part) => app.evaluate(async ({ webContents, session }, wanted) => {
  const normal = session.fromPartition('persist:satrine');
  let target = null;
  for (const wc of webContents.getAllWebContents()) {
    try { if (wc.session === normal && wc.getURL().includes(wanted)) target = wc; } catch (_) { /* ignore */ }
  }
  return target ? target.executeJavaScript('document.body ? document.body.innerText : ""') : '';
}, part);

async function launch() {
  const env = { ...process.env, SATRINE_USER_DATA: USER_DATA, SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR, SATRINE_DISABLE_AUTO_UPDATE: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SATRINE_E2E_EXE;
  const opts = { cwd: ROOT, env, timeout: 60000 };
  if (E2E_EXE) {
    opts.executablePath = E2E_EXE;
    opts.args = [];
  } else {
    opts.args = [ROOT];
  }
  app = await electron.launch(opts);
  page = await waitFor(async () => {
    for (const candidate of app.windows()) {
      try { if (await candidate.locator('#address-input').count()) return candidate; } catch (_) { /* not ready */ }
    }
    return null;
  }, 'browser UI window', 40000, 300);
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`); });
  await page.waitForSelector('#address-input', { timeout: 30000 });
  // Skip the first-run setup dialog on the first launch.
  const skip = page.locator('#modal-root:not([hidden]) [data-action="firstrun-skip"]');
  if (await skip.count()) {
    await skip.click();
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 8000 });
  }
  const state = await waitFor(async () => {
    const s = await getState();
    return s && s.settings ? s : null;
  }, 'browser state', 20000, 150);
  return state;
}
async function closeApp() {
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  app = null;
  page = null;
  await sleep(800);
}
async function exitAppImmediately() {
  const proc = app.process();
  try { await app.evaluate(({ app: electronApp }) => { electronApp.exit(0); }); } catch (_) { /* the connection closes as the app exits */ }
  await new Promise((resolve) => {
    if (proc.exitCode !== null) { resolve(); return; }
    const timer = setTimeout(resolve, 6000);
    proc.once('exit', () => { clearTimeout(timer); resolve(); });
  });
  app = null;
  page = null;
  await sleep(1200);
}
async function waitForSignedIn(host, signedIn) {
  const url = `http://${host}:${port}/whoami`;
  await navigate(url, `${host}:${port}/whoami`);
  const expected = signedIn ? 'Signed in' : 'Signed out';
  await waitFor(async () => (await textForUrl(`${host}:${port}/whoami`)).includes(expected), `${host} shows ${expected}`, 8000);
  return textForUrl(`${host}:${port}/whoami`);
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  const UNSAFE = `http://${UNSAFE_HOST}:${port}`;
  const TRUSTED = `http://${TRUSTED_HOST}:${port}`;
  const cookieFlags = { httpOnly: true, secure: false, sameSite: 'lax', hostOnly: true };
  const expectedCookies = [
    { name: TRUSTED_SESSION, domain: TRUSTED_HOST, value: TRUSTED_SESSION_VALUE, session: true, ...cookieFlags },
    { name: UNSAFE_SAVED, domain: UNSAFE_HOST, value: 'saved-ok', session: false, ...cookieFlags },
    { name: UNSAFE_SESSION, domain: UNSAFE_HOST, value: UNSAFE_SESSION_VALUE, session: true, ...cookieFlags },
  ];
  const rememberFile = path.join(USER_DATA, 'remember-session.json');
  console.log(`Remember Me E2E (${E2E_EXE ? `packaged: ${path.basename(E2E_EXE)}` : 'development app'})`);

  // 1. With Remember Me on, session cookies are saved while running and survive a forced exit.
  await step('Remember Me on saves session cookies while running and keeps untrusted and trusted sessions across a forced restart', async () => {
    const first = await launch();
    assert.equal(first.settings.rememberMe, true, 'Remember Me is on by default');
    assert.deepEqual(first.settings.trustedSites, [], 'no website is trusted by default');

    // Sign in with real HTTP Set-Cookie headers: a session cookie plus a persistent cookie on
    // the untrusted host, and a session cookie on the host that will be marked trusted.
    await navigate(`${UNSAFE}/signin`, `${UNSAFE_HOST}:${port}/signin`);
    await navigate(`${TRUSTED}/signin`, `${TRUSTED_HOST}:${port}/signin`);
    assert.deepEqual(await siteCookies(), expectedCookies, 'sign-in sets session cookies on both hosts and a persistent cookie on the untrusted host');
    await waitFor(() => fs.existsSync(rememberFile), 'session cookies are saved while the app is still running', 6000, 100);
    // Forced exit: app.exit() skips before-quit, so only the save made after the cookie change can be used.
    await exitAppImmediately();

    const second = await launch();
    assert.equal(second.settings.rememberMe, true, 'Remember Me stays on after the restart');
    await waitFor(async () => (await siteCookies()).length === expectedCookies.length, 'session cookies are restored on startup', 10000, 150);
    assert.deepEqual(await siteCookies(), expectedCookies, 'Remember Me on keeps every session cookie and its attributes across the forced restart');
    const untrusted = await waitForSignedIn(UNSAFE_HOST, true);
    assert.match(untrusted, /Saved cookie present/, 'persistent cookie is present on the untrusted site');
    const trusted = await waitForSignedIn(TRUSTED_HOST, true);
    assert.match(trusted, /Signed in/, 'trusted candidate site is signed in after the restart');
  });

  // 2. In the second start, trust localhost and turn Remember Me off.
  await step('Turning Remember Me off keeps cookies until the next start and saves only trusted sites as trusted', async () => {
    await clickMenuItem('Remember Me & Website Sessions');
    await page.waitForSelector('#modal-root #remember-me-toggle', { state: 'attached', timeout: 10000 });
    await waitFor(async () => {
      const text = await page.locator('#modal-root').innerText();
      return text.includes(UNSAFE_HOST) && text.includes(TRUSTED_HOST);
    }, 'both websites appear in the Remember Me list', 10000);
    assert.equal(await page.locator('#remember-me-toggle').isChecked(), true, 'Remember Me switch is on');

    // Mark localhost as a trusted website.
    await page.locator(`#modal-root [data-remember-trust="${TRUSTED_HOST}"]`).check();
    await waitFor(async () => (await getState()).settings.trustedSites.includes(TRUSTED_HOST), 'trusted website is saved', 8000);
    await waitFor(async () => /Trusted/.test(await page.locator('#modal-root .remember-row', { hasText: TRUSTED_HOST }).innerText()), 'Trusted badge appears for localhost');
    assert.ok(!(await getState()).settings.trustedSites.includes(UNSAFE_HOST), 'untrusted website is not marked trusted');

    // Turn Remember Me off through its switch and accept the warning.
    onceDialog(async (d) => {
      assert.match(d.message(), /Turn off Remember Me\?/);
      assert.match(d.message(), /trusted websites are kept/i);
      await d.accept();
    });
    await toggleSwitch('remember-me-toggle');
    await waitFor(async () => (await getState()).settings.rememberMe === false, 'Remember Me turns off after consent', 8000);
    await waitFor(async () => /Remember Me is off/.test(await page.locator('#modal-root').innerText()), 'the dialog shows Remember Me is off');
    await waitFor(async () => {
      const disk = settingsOnDisk();
      return disk.rememberMe === false && Array.isArray(disk.trustedSites) && disk.trustedSites.includes(TRUSTED_HOST);
    }, 'Remember Me off and trustedSites are saved in settings.json', 6000, 100);
    await page.waitForSelector('#modal-root:not([hidden]) .modal-head [data-close-modal]', { timeout: 5000 });
    await page.click('#modal-root .modal-head [data-close-modal]');
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

    // The removal happens on the next start, so all cookies must still be present now.
    assert.deepEqual(await siteCookies(), expectedCookies, 'turning Remember Me off does not remove cookies until the next start');

    // Both websites still see their cookies while this launch is running.
    const untrusted = await waitForSignedIn(UNSAFE_HOST, true);
    assert.match(untrusted, /Saved cookie present/, 'persistent cookie is present before the restart');
    await waitForSignedIn(TRUSTED_HOST, true);

    // Closing the app saves the session cookies in an encrypted file without plain cookie values.
    await closeApp();
    await waitFor(() => fs.existsSync(rememberFile), 'session cookie file is saved when the app closes', 6000, 100);
    const savedFile = fs.readFileSync(rememberFile, 'utf8');
    assert.ok(savedFile.includes('"scheme":"safe"'), 'saved session cookies use secure storage');
    assert.ok(!savedFile.includes(UNSAFE_SESSION_VALUE) && !savedFile.includes(TRUSTED_SESSION_VALUE), 'cookie values are not stored as plain text');
    assert.ok(!savedFile.includes(UNSAFE_SESSION) && !savedFile.includes(TRUSTED_SESSION), 'cookie names are not stored as plain text');
  });

  // 3. Next start with Remember Me off: untrusted session cookie is removed; trusted site stays signed in.
  await step('On the next app start untrusted session cookies are removed while the trusted site stays signed in', async () => {
    const third = await launch();
    assert.equal(third.settings.rememberMe, false, 'Remember Me stays off after the restart');
    assert.ok(third.settings.trustedSites.includes(TRUSTED_HOST), 'trusted website stays saved after the restart');

    await waitFor(async () => {
      const cookies = await siteCookies();
      return !cookies.some((c) => c.name === UNSAFE_SESSION) && cookies.some((c) => c.name === TRUSTED_SESSION);
    }, 'startup restore and Remember Me cleanup finish', 10000, 150);
    const after = await siteCookies();
    assert.deepEqual(after, [
      { name: TRUSTED_SESSION, domain: TRUSTED_HOST, value: TRUSTED_SESSION_VALUE, session: true, ...cookieFlags },
      { name: UNSAFE_SAVED, domain: UNSAFE_HOST, value: 'saved-ok', session: false, ...cookieFlags },
    ], 'untrusted session cookie is removed; the trusted session cookie and the persistent cookie are kept');
    assert.ok(!after.some((c) => c.name === UNSAFE_SESSION), 'untrusted session cookie is gone after the restart');

    const untrusted = await waitForSignedIn(UNSAFE_HOST, false);
    assert.match(untrusted, /Signed out/, 'untrusted site is signed out after the restart');
    assert.match(untrusted, /Saved cookie present/, 'persistent cookie still reaches the untrusted site');

    const trusted = await waitForSignedIn(TRUSTED_HOST, true);
    assert.match(trusted, /Signed in/, 'trusted site stays signed in after the restart');

    const disk = settingsOnDisk();
    assert.equal(disk.rememberMe, false, 'settings.json keeps Remember Me off');
    assert.ok(Array.isArray(disk.trustedSites) && disk.trustedSites.includes(TRUSTED_HOST), 'settings.json keeps the trusted website');
    await closeApp();
    assert.deepEqual(consoleErrors, [], 'the renderer logged no console errors');
  });
}

run().then(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nRemember Me E2E: ${passed}/${results.length} steps passed.`);
  if (consoleErrors.length) console.log('Renderer console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  if (passed !== results.length) process.exitCode = 1;
}).catch(async (err) => {
  console.error('FAILED:', err && err.stack ? err.stack : err);
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nRemember Me E2E: ${passed}/${Math.max(results.length, 1)} steps passed (one failed).`);
  process.exit(1);
});
