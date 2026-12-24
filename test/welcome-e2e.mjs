// Welcome page launch paths end-to-end test.
// Covers the launch paths that the main E2E does not:
//   1. A first run launched with a link opens the link and skips the Welcome page.
//   2. The first normal launch after that shows the Welcome page once (with a New Tab behind it).
//   3. The Welcome page Bring your data step imports bookmarks and history from Chrome, Edge,
//      Firefox and Opera fixtures, and saved passwords (Chrome, Edge and Firefox) only after
//      the consent box is ticked. A profile with only settings is listed but not offered.
//   4. Start browsing turns the Welcome tab into a New Tab when Welcome is the only tab.
//   5. A second normal launch skips the Welcome page.
// Runs against the development app (npm run test:welcome) or a packaged build with SATRINE_E2E_EXE.
// Uses only a local HTTP server on 127.0.0.1 and local fixture files; no internet access is needed.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const initSqlJs = require('sql.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-welcome-e2e-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
const FAKE_LOCAL = path.join(TEST_ROOT, 'localappdata');
const FAKE_ROAMING = path.join(TEST_ROOT, 'roaming');
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const WELCOME_URL = 'satrine://welcome/';

const pageHtml = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  if (u.pathname === '/linked') return res.end(pageHtml('Linked Page From Link Launch', '<p id="linked-body">Opened straight from the launch link.</p>'));
  return res.end(pageHtml('Local Home', '<p>Local test home</p>'));
});

// ---------------------------------------------------------------------------
// Browser fixtures for the Welcome page Bring your data step
// ---------------------------------------------------------------------------
// The Chrome profile has a saved password, encrypted the way Chrome does it on Windows:
// AES-256-GCM with a random key that Windows DPAPI wraps for the current user.
function dpapiProtect(buffer) {
  const b64 = buffer.toString('base64');
  const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('${b64}'); $r=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($r)`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
    windowsHide: true, timeout: 20000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  });
  const text = String(out || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
  return Buffer.from(text, 'base64');
}

// Firefox saved-password fixture helpers: key4.db with a PBES2-wrapped AES key and a logins.json
// entry encrypted the way Firefox writes it (the same format as the unit test fixtures).
function derLength(length) {
  if (length < 128) return Buffer.from([length]);
  const bytes = [];
  let value = length;
  while (value > 0) { bytes.unshift(value & 255); value = Math.floor(value / 256); }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
function derNode(tag, content) {
  const body = Buffer.isBuffer(content) ? content : Buffer.concat(content);
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body]);
}
const derSeq = (...parts) => derNode(0x30, Buffer.concat(parts));
const derOctet = (buffer) => derNode(0x04, buffer);
const derOid = (hex) => derNode(0x06, Buffer.from(hex, 'hex'));
function derInt(value) {
  const bytes = [];
  let n = Number(value);
  if (n === 0) bytes.push(0);
  while (n > 0) { bytes.unshift(n & 255); n = Math.floor(n / 256); }
  if (bytes[0] & 0x80) bytes.unshift(0);
  return derNode(0x02, Buffer.from(bytes));
}
const FIREFOX_CKA_HEX = 'f8000000000000000000000000000001';
function firefoxPbes2Encrypt(plain, globalSalt, entrySalt, iterations) {
  const seed = crypto.createHash('sha1').update(globalSalt).digest();
  const key = crypto.pbkdf2Sync(seed, entrySalt, iterations, 32, 'sha256');
  const ivBody = crypto.randomBytes(14);
  const iv = Buffer.concat([Buffer.from([0x04, 0x0e]), ivBody]);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return derSeq(
    derSeq(
      derOid('2a864886f70d01050d'),
      derSeq(
        derSeq(derOid('2a864886f70d01050c'), derSeq(derOctet(entrySalt), derInt(iterations), derInt(32), derSeq(derOid('2a864886f70d0209')))),
        derSeq(derOid('60864801650304012a'), derOctet(ivBody)),
      ),
    ),
    derOctet(ciphertext),
  );
}
function firefoxEncryptField(textValue, key) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key.subarray(0, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(textValue, 'utf8'), cipher.final()]);
  return derSeq(derOctet(Buffer.from(FIREFOX_CKA_HEX, 'hex')), derSeq(derOid('60864801650304012a'), derOctet(iv)), derOctet(ciphertext)).toString('base64');
}

async function writeWelcomeFixtures() {
  const chromeBase = path.join(FAKE_LOCAL, 'Google', 'Chrome', 'User Data');
  const chromeDir = path.join(chromeBase, 'Default');
  fs.mkdirSync(chromeDir, { recursive: true });
  const key = crypto.randomBytes(32);
  const wrappedKey = dpapiProtect(key);
  assert.ok(wrappedKey.length >= 32, 'Windows DPAPI wrapped the fixture password key');
  const encrypt = (text) => {
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([Buffer.from('v10'), nonce, ciphertext, cipher.getAuthTag()]);
  };
  fs.writeFileSync(path.join(chromeBase, 'Local State'), JSON.stringify({
    profile: { info_cache: { Default: { name: 'Welcome Chrome' } } },
    os_crypt: { encrypted_key: Buffer.concat([Buffer.from('DPAPI'), wrappedKey]).toString('base64') },
  }));
  fs.writeFileSync(path.join(chromeDir, 'Bookmarks'), JSON.stringify({
    roots: {
      bookmark_bar: {
        children: [
          { type: 'url', name: 'Welcome Chrome One', url: 'https://welcome-chrome.example/one' },
          {
            type: 'folder', name: 'Reading', children: [
              { type: 'url', name: 'Welcome Chrome Two', url: 'https://welcome-chrome.example/two' },
            ],
          },
        ],
      },
      other: { children: [] },
      synced: { children: [] },
    },
  }, null, 2));
  const distDir = path.dirname(require.resolve('sql.js'));
  const SQL = await initSqlJs({ locateFile: (file) => path.join(distDir, file) });
  const chromeMicros = Math.round((Date.UTC(2026, 0, 4, 12, 0, 0) + 11644473600000) * 1000);
  const historyDb = new SQL.Database();
  historyDb.run(`
    CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER, hidden INTEGER DEFAULT 0);
    INSERT INTO urls VALUES
      (1, 'https://welcome-chrome-history.example/one', 'Welcome Chrome History', ${chromeMicros}, 0),
      (2, 'https://welcome-chrome-history.example/two', 'Welcome Chrome History Two', ${chromeMicros - 1000000}, 0);
  `);
  fs.writeFileSync(path.join(chromeDir, 'History'), Buffer.from(historyDb.export()));
  historyDb.close();
  const loginDb = new SQL.Database();
  loginDb.run('CREATE TABLE logins (origin_url TEXT, signon_realm TEXT, username_value TEXT, password_value BLOB, blacklisted_by_user INTEGER);');
  loginDb.run(`INSERT INTO logins VALUES ('https://welcome-login.example/login', 'https://welcome-login.example/', 'welcome-user', X'${encrypt('Welcome-Imported-Pass-2026!').toString('hex')}', 0);`);
  fs.writeFileSync(path.join(chromeDir, 'Login Data'), Buffer.from(loginDb.export()));
  loginDb.close();

  // Microsoft Edge uses the same Chromium layout under Microsoft\Edge\User Data.
  const edgeBase = path.join(FAKE_LOCAL, 'Microsoft', 'Edge', 'User Data');
  const edgeDir = path.join(edgeBase, 'Default');
  fs.mkdirSync(edgeDir, { recursive: true });
  fs.writeFileSync(path.join(edgeBase, 'Local State'), JSON.stringify({
    profile: { info_cache: { Default: { name: 'Welcome Edge' } } },
    os_crypt: { encrypted_key: Buffer.concat([Buffer.from('DPAPI'), wrappedKey]).toString('base64') },
  }));
  fs.writeFileSync(path.join(edgeDir, 'Bookmarks'), JSON.stringify({
    roots: {
      bookmark_bar: {
        children: [
          { type: 'url', name: 'Welcome Edge One', url: 'https://welcome-edge.example/one' },
          {
            type: 'folder', name: 'Favorites', children: [
              { type: 'url', name: 'Welcome Edge Two', url: 'https://welcome-edge.example/two' },
            ],
          },
        ],
      },
      other: { children: [] },
      synced: { children: [] },
    },
  }, null, 2));
  const edgeMicros = chromeMicros - 2000000;
  const edgeHistoryDb = new SQL.Database();
  edgeHistoryDb.run(`
    CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER, hidden INTEGER DEFAULT 0);
    INSERT INTO urls VALUES
      (1, 'https://welcome-edge-history.example/one', 'Welcome Edge History', ${edgeMicros}, 0),
      (2, 'https://welcome-edge-history.example/two', 'Welcome Edge History Two', ${edgeMicros - 1000000}, 0);
  `);
  fs.writeFileSync(path.join(edgeDir, 'History'), Buffer.from(edgeHistoryDb.export()));
  edgeHistoryDb.close();
  const edgeLoginDb = new SQL.Database();
  edgeLoginDb.run('CREATE TABLE logins (origin_url TEXT, signon_realm TEXT, username_value TEXT, password_value BLOB, blacklisted_by_user INTEGER);');
  edgeLoginDb.run(`INSERT INTO logins VALUES ('https://edge-login.example/login', 'https://edge-login.example/', 'edge-user', X'${encrypt('Welcome-Edge-Pass-2026!').toString('hex')}', 0);`);
  fs.writeFileSync(path.join(edgeDir, 'Login Data'), Buffer.from(edgeLoginDb.export()));
  edgeLoginDb.close();

  // Opera keeps its profile files directly in the Roaming "Opera Stable" folder.
  const operaDir = path.join(FAKE_ROAMING, 'Opera Software', 'Opera Stable');
  fs.mkdirSync(operaDir, { recursive: true });
  fs.writeFileSync(path.join(operaDir, 'Bookmarks'), JSON.stringify({
    roots: {
      bookmark_bar: {
        children: [
          { type: 'url', name: 'Welcome Opera One', url: 'https://welcome-opera.example/one' },
          { type: 'url', name: 'Welcome Opera Two', url: 'https://welcome-opera.example/two' },
        ],
      },
      other: { children: [] },
      synced: { children: [] },
    },
  }, null, 2));
  const operaMicros = chromeMicros - 3000000;
  const operaHistoryDb = new SQL.Database();
  operaHistoryDb.run(`
    CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER, hidden INTEGER DEFAULT 0);
    INSERT INTO urls VALUES
      (1, 'https://welcome-opera-history.example/one', 'Welcome Opera History', ${operaMicros}, 0),
      (2, 'https://welcome-opera-history.example/two', 'Welcome Opera History Two', ${operaMicros - 1000000}, 0);
  `);
  fs.writeFileSync(path.join(operaDir, 'History'), Buffer.from(operaHistoryDb.export()));
  operaHistoryDb.close();

  // A profile that holds only settings: the Welcome step never imports settings, so this
  // profile must be listed as empty, left unticked and disabled.
  const chromiumDir = path.join(FAKE_LOCAL, 'Chromium', 'User Data', 'Default');
  fs.mkdirSync(chromiumDir, { recursive: true });
  fs.writeFileSync(path.join(chromiumDir, 'Preferences'), JSON.stringify({
    homepage: 'https://welcome-settings.example/',
    homepage_is_newtabpage: false,
    bookmark_bar: { show_on_all_tabs: true },
    download: { prompt_for_download: true },
  }, null, 2));

  const ffBase = path.join(FAKE_ROAMING, 'Mozilla', 'Firefox');
  const ffDir = path.join(ffBase, 'Profiles', 'welcome.default-release');
  fs.mkdirSync(ffDir, { recursive: true });
  fs.writeFileSync(path.join(ffBase, 'profiles.ini'), '[Profile0]\nName=welcome-default\nIsRelative=1\nPath=Profiles/welcome.default-release\nDefault=1\n');
  const ffVisit = Date.UTC(2026, 0, 5, 12, 0, 0);
  const ffDb = new SQL.Database();
  ffDb.run(`
    CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_date INTEGER);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);
    INSERT INTO moz_places VALUES
      (1, 'https://welcome-firefox.example/one', 'Welcome Firefox One', ${ffVisit * 1000}),
      (2, 'https://welcome-firefox.example/two', 'Welcome Firefox Two', ${(ffVisit - 60000) * 1000});
    INSERT INTO moz_bookmarks VALUES
      (1, 2, NULL, 0, 'root', 0),
      (2, 2, NULL, 1, 'Bookmarks Toolbar', 0),
      (3, 1, 1, 2, 'Welcome Firefox One', 10),
      (4, 2, NULL, 2, 'Reading', 0),
      (5, 1, 2, 4, 'Welcome Firefox Two', 20);
  `);
  fs.writeFileSync(path.join(ffDir, 'places.sqlite'), Buffer.from(ffDb.export()));
  ffDb.close();
  const ffAesKey = crypto.randomBytes(32);
  const ffDesKey = crypto.randomBytes(24);
  const ffSalt = crypto.randomBytes(20);
  const ffCheck = firefoxPbes2Encrypt(Buffer.from('password-check'), ffSalt, crypto.randomBytes(16), 1000);
  const ffWrappedAes = firefoxPbes2Encrypt(ffAesKey, ffSalt, crypto.randomBytes(32), 1000);
  const ffWrappedDes = firefoxPbes2Encrypt(ffDesKey, ffSalt, crypto.randomBytes(16), 1000);
  const ffKeyDb = new SQL.Database();
  ffKeyDb.run('CREATE TABLE metaData (id TEXT PRIMARY KEY, item1 BLOB, item2 BLOB);');
  ffKeyDb.run('CREATE TABLE nssPrivate (id INTEGER PRIMARY KEY, a0 BLOB, a11 BLOB, a102 BLOB);');
  ffKeyDb.run(`INSERT INTO metaData VALUES ('password', X'${ffSalt.toString('hex')}', X'${ffCheck.toString('hex')}');`);
  ffKeyDb.run(`INSERT INTO nssPrivate VALUES (1, X'00000004', X'${ffWrappedDes.toString('hex')}', X'${FIREFOX_CKA_HEX}');`);
  ffKeyDb.run(`INSERT INTO nssPrivate VALUES (2, X'00000004', X'${ffWrappedAes.toString('hex')}', X'${FIREFOX_CKA_HEX}');`);
  fs.writeFileSync(path.join(ffDir, 'key4.db'), Buffer.from(ffKeyDb.export()));
  ffKeyDb.close();
  fs.writeFileSync(path.join(ffDir, 'logins.json'), JSON.stringify({
    logins: [{
      hostname: 'https://welcome-firefox-login.example', formSubmitURL: 'https://welcome-firefox-login.example/login', timeCreated: 1700000000000,
      encryptedUsername: firefoxEncryptField('firefox-user', ffAesKey),
      encryptedPassword: firefoxEncryptField('Welcome-Firefox-Pass-2026!', ffAesKey),
    }],
  }));
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------
const results = [];
const consoleErrors = [];
let app = null;
let page = null;
let BASE = '';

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
const welcomeEval = (script) => app.evaluate(async ({ webContents }, code) => {
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (wc.getURL().startsWith('satrine://welcome')) return await wc.executeJavaScript(code);
    } catch (_) { /* the view may still be loading */ }
  }
  return null;
}, script);
const clickWelcomeAction = (action) => welcomeEval(`(() => { const b = document.querySelector('[data-welcome-action="${action}"]'); if (!b) return false; b.click(); return true; })()`);
const countWelcomeViews = () => app.evaluate(async ({ webContents }) => {
  let n = 0;
  for (const wc of webContents.getAllWebContents()) {
    try { if (wc.getURL().startsWith('satrine://welcome')) n += 1; } catch (_) { /* ignore closed views */ }
  }
  return n;
});
const evalForUrl = (url, script) => app.evaluate(async ({ webContents }, payload) => {
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (wc.getURL() === payload.url) return await wc.executeJavaScript(payload.script);
    } catch (_) { /* ignore loading views */ }
  }
  return null;
}, { url, script });
const newTabEval = (script) => app.evaluate(async ({ webContents, session }, code) => {
  const normal = session.fromPartition('persist:satrine');
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (!wc.getURL().includes('newtab.html') || wc.session !== normal) continue;
      return await wc.executeJavaScript(code);
    } catch (_) { /* ignore loading views */ }
  }
  return null;
}, script);
const dashboardShown = () => newTabEval(`(() => { const d = document.getElementById('newtab-dashboard'); return Boolean(d && !d.hidden && d.querySelector('.dash-grid')); })()`);

async function launch(linkUrl = '') {
  const env = {
    ...process.env,
    SATRINE_USER_DATA: USER_DATA,
    SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR,
    SATRINE_SCAN_LOCALAPPDATA: FAKE_LOCAL,
    SATRINE_SCAN_APPDATA: FAKE_ROAMING,
    SATRINE_DISABLE_AUTO_UPDATE: '1',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.SATRINE_E2E_EXE;
  const opts = { cwd: ROOT, env, timeout: 60000 };
  if (E2E_EXE) {
    opts.executablePath = E2E_EXE;
    opts.args = linkUrl ? [linkUrl] : [];
  } else {
    opts.args = linkUrl ? [ROOT, linkUrl] : [ROOT];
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
}
async function closeApp() {
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  app = null;
  page = null;
  await sleep(1200);
}
function settingsOnDisk() {
  return JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  BASE = `http://127.0.0.1:${server.address().port}`;
  const LINK = `${BASE}/linked`;
  await writeWelcomeFixtures();
  console.log(`Welcome E2E (${E2E_EXE ? `packaged: ${path.basename(E2E_EXE)}` : 'development app'})`);

  // 1. First run launched with a link: the link opens, Welcome does not appear.
  await step('First run launched with a link opens the link and skips the Welcome page', async () => {
    await launch(LINK);
    const first = await waitFor(async () => {
      const s = await getState();
      if (!s || s.tabs.length !== 1) return null;
      const t = s.tabs[0];
      return t.url === LINK && !t.loading && t.title === 'Linked Page From Link Launch' ? s : null;
    }, 'first launch with a link opens the link tab', 25000, 150);
    assert.equal(first.activeTabId, first.tabs[0].id, 'the link tab is the active tab');
    assert.equal(first.tabs[0].newTab, false, 'the startup tab is the link page, not a New Tab');
    assert.ok(!first.tabs.some((t) => String(t.url).startsWith(WELCOME_URL)), 'no Welcome tab on a first run launched with a link');
    assert.equal(await countWelcomeViews(), 0, 'no Welcome page is loaded');
    assert.equal(first.settings.welcomeSeen, false, 'welcomeSeen stays false, so the first normal launch still shows Welcome');
    const body = await evalForUrl(LINK, `document.getElementById('linked-body')?.textContent || ''`);
    assert.match(String(body), /Opened straight from the launch link/, 'the link page really loaded from the local server');
    // On a first run the setup dialog shows; skip it. The link tab must stay open and active.
    await page.waitForSelector('#modal-root:not([hidden]) .firstrun-card', { timeout: 12000 });
    await page.click('#modal-root [data-action="firstrun-skip"]');
    await waitFor(async () => { const s = await getState(); return s.settings.firstRunComplete === true; }, 'first-run setup skipped', 8000, 150);
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 8000 });
    const afterSkip = await getState();
    assert.equal(afterSkip.tabs.length, 1, 'still one tab after the setup dialog closes');
    assert.equal(afterSkip.tabs[0].url, LINK, 'the link tab is still the startup page');
    assert.equal(afterSkip.activeTabId, afterSkip.tabs[0].id, 'the link tab is still active');
    await closeApp();
  });

  // 2. First normal launch: Welcome appears once, with a New Tab behind it.
  await step('First normal launch after the link launch shows the Welcome page once', async () => {
    await launch();
    const normal = await waitFor(async () => {
      const s = await getState();
      if (!s || s.tabs.length !== 2) return null;
      const w = s.tabs.find((t) => String(t.url).startsWith(WELCOME_URL));
      const n = s.tabs.find((t) => t.newTab);
      if (!w || !n || s.activeTabId !== w.id || w.loading) return null;
      return s;
    }, 'first normal launch opens the Welcome page', 25000, 150);
    assert.ok(normal.tabs.some((t) => t.newTab && t.url === 'about:newtab'), 'a New Tab waits behind Welcome');
    assert.equal(normal.settings.welcomeSeen, true, 'welcomeSeen is set after Welcome shows');
    await waitFor(async () => settingsOnDisk().welcomeSeen === true, 'welcomeSeen is saved in settings.json', 6000, 150);
    assert.equal(await welcomeEval(`document.querySelector('h1')?.textContent || ''`), 'Designed for the Way You Browse.', 'the real Welcome page is loaded in the active tab');
    assert.equal(await welcomeEval(`document.querySelector('.hero .tagline')?.textContent || ''`), 'Meet Satrine. Your browser. Your way.', 'the Welcome hero shows the new tagline');
    assert.equal(await page.locator('#modal-root:not([hidden]) .firstrun-card').count(), 0, 'no first-run setup dialog on the first normal launch after setup was skipped');
  });

  // 3. The Welcome page Bring your data step: bookmarks and history import at once, and
  //    saved passwords import only after the user ticks the consent box.
  await step('Welcome page imports bookmarks and history, and saved passwords only after consent', async () => {
    // A real first run has no Password Vault lock yet. The step must import saved passwords
    // before the lock is set up, so the test checks the vault file first and sets the lock up
    // only after the consent import.
    assert.equal(fs.existsSync(path.join(USER_DATA, 'vault-lock.json')), false, 'no vault lock is set up before the Welcome import step');
    const passwordFile = path.join(USER_DATA, 'passwords.json');
    const storedPasswords = () => {
      if (!fs.existsSync(passwordFile)) return [];
      const raw = JSON.parse(fs.readFileSync(passwordFile, 'utf8'));
      return Array.isArray(raw.entries) ? raw.entries : [];
    };
    const vaultEntries = async () => {
      const unlocked = await page.evaluate(() => window.satrine.vaultUnlock({ password: 'Welcome-Master-2026!' }));
      assert.equal(unlocked.ok, true, 'the vault unlocks');
      const list = await page.evaluate(() => window.satrine.vaultList());
      await page.evaluate(() => window.satrine.vaultLock());
      assert.equal(list.ok, true, 'the vault list is readable when unlocked');
      return list.entries || [];
    };
    const info = await waitFor(async () => {
      const value = await welcomeEval(`(() => {
        const rows = [...document.querySelectorAll('#welcome-import-list .bring-source')];
        const consent = document.getElementById('welcome-import-passwords');
        const run = document.getElementById('welcome-import-run');
        const clean = (el) => (el ? el.textContent.replace(/\\s+/g, ' ').trim() : '');
        return {
          rows: rows.map((row) => ({ text: clean(row), checked: Boolean(row.querySelector('input') && row.querySelector('input').checked), disabled: Boolean(row.querySelector('input') && row.querySelector('input').disabled) })),
          statusHidden: document.getElementById('welcome-import-status').hidden,
          consentChecked: consent ? consent.checked : null,
          consentText: clean(consent && consent.closest('label')),
          runText: clean(run),
          runDisabled: run ? run.disabled : null,
        };
      })()`);
      return value && value.rows.length === 5 && value.statusHidden ? value : null;
    }, 'Welcome page lists the five browser profiles found on this computer', 15000, 200);
    const chromeRow = info.rows.find((r) => /Google Chrome/.test(r.text));
    const edgeRow = info.rows.find((r) => /Microsoft Edge/.test(r.text));
    const firefoxRow = info.rows.find((r) => /Mozilla Firefox/.test(r.text));
    const operaRow = info.rows.find((r) => /Opera/.test(r.text));
    const chromiumRow = info.rows.find((r) => /Chromium/.test(r.text));
    assert.ok(chromeRow && edgeRow && firefoxRow && operaRow && chromiumRow, 'the Chrome, Edge, Firefox and Opera fixture profiles plus the settings-only Chromium profile are listed');
    assert.match(chromeRow.text, /Welcome Chrome · read-only browser profile/);
    assert.match(chromeRow.text, /2 bookmarks · 2 history · 1 saved password/);
    assert.match(edgeRow.text, /Welcome Edge · read-only browser profile/);
    assert.match(edgeRow.text, /2 bookmarks · 2 history · 1 saved password/);
    assert.match(firefoxRow.text, /welcome-default · read-only browser profile/);
    assert.match(firefoxRow.text, /2 bookmarks · 2 history · 1 saved password/);
    assert.match(operaRow.text, /Default · read-only browser profile/);
    assert.match(operaRow.text, /2 bookmarks · 2 history/);
    assert.match(chromiumRow.text, /Default · read-only browser profile/);
    assert.match(chromiumRow.text, /Empty/);
    assert.ok(!/setting/i.test(chromiumRow.text), 'a profile with settings only shows no settings count in the Welcome step');
    for (const row of [chromeRow, edgeRow, firefoxRow, operaRow]) assert.equal(row.checked, true, 'every profile with bookmarks, history or saved passwords is selected by default');
    assert.equal(chromiumRow.checked, false, 'the settings-only profile is not selected');
    assert.equal(chromiumRow.disabled, true, 'the settings-only profile box is disabled');
    assert.equal(info.consentChecked, false, 'the saved-password consent box starts empty');
    assert.match(info.consentText, /Also import saved passwords\./);
    assert.match(info.consentText, /give Satrine consent to read the saved passwords stored by the selected browsers on this computer and add them to your Password Vault/);
    assert.match(info.consentText, /never sent to Satrine or anyone else/);
    assert.match(info.runText, /Import bookmarks and history from 4 profiles/);
    assert.equal(info.runDisabled, false, 'the import button is ready when profiles are found');
    const settingsBefore = (await getState()).settings;

    // First import with the consent box empty: bookmarks and history only.
    assert.equal(await welcomeEval(`(() => { document.getElementById('welcome-import-run').click(); return true; })()`), true);
    const readImportResult = () => welcomeEval(`(() => {
      const r = document.getElementById('welcome-import-result');
      if (!r || r.hidden) return null;
      const title = r.querySelector('.bring-result-title');
      const detail = r.querySelector('.bring-result-detail');
      return { title: title ? title.textContent.trim() : '', detail: detail ? detail.textContent.trim() : '' };
    })()`);
    const firstResult = await waitFor(async () => {
      const value = await readImportResult();
      return value && value.detail.includes('Imported 8 bookmarks and 8 history entries from 4 profiles.') ? value : null;
    }, 'Welcome page reports the bookmarks and history import', 15000, 150);
    assert.equal(firstResult.title, 'Import Successful', 'the Welcome import shows Import Successful when the import worked');
    assert.equal(firstResult.detail, 'Imported 8 bookmarks and 8 history entries from 4 profiles.');
    assert.ok(!/password/i.test(firstResult.title), 'the first result does not mention saved passwords');
    const afterFirst = await getState();
    assert.equal(afterFirst.settings.homepage, settingsBefore.homepage, 'the Welcome import does not change the homepage');
    assert.equal(afterFirst.settings.showBookmarksBar, settingsBefore.showBookmarksBar, 'the Welcome import does not change the bookmarks bar setting');
    assert.equal(afterFirst.settings.askDownloadLocation, settingsBefore.askDownloadLocation, 'the Welcome import does not import settings');
    assert.equal(afterFirst.settings.downloadDir, settingsBefore.downloadDir, 'the Welcome import does not import a download folder');
    const firstBookmarks = afterFirst.bookmarks.map((b) => b.url);
    for (const url of ['https://welcome-chrome.example/one', 'https://welcome-chrome.example/two', 'https://welcome-edge.example/one', 'https://welcome-edge.example/two', 'https://welcome-firefox.example/one', 'https://welcome-firefox.example/two', 'https://welcome-opera.example/one', 'https://welcome-opera.example/two']) {
      assert.ok(firstBookmarks.includes(url), `bookmark imported from the Welcome page: ${url}`);
    }
    const firstHistory = afterFirst.history.map((h) => h.url);
    for (const url of ['https://welcome-chrome-history.example/one', 'https://welcome-chrome-history.example/two', 'https://welcome-edge-history.example/one', 'https://welcome-edge-history.example/two', 'https://welcome-firefox.example/one', 'https://welcome-firefox.example/two', 'https://welcome-opera-history.example/one', 'https://welcome-opera-history.example/two']) {
      assert.ok(firstHistory.includes(url), `history imported from the Welcome page: ${url}`);
    }
    const importedFolder = afterFirst.bookmarks.find((b) => b.url === 'https://welcome-chrome.example/two');
    assert.match(importedFolder.folder, /Google Chrome \/ Bookmarks Bar \/ Reading/);
    const edgeFolder = afterFirst.bookmarks.find((b) => b.url === 'https://welcome-edge.example/two');
    assert.match(edgeFolder.folder, /Microsoft Edge \/ Bookmarks Bar \/ Favorites/);
    assert.equal(storedPasswords().length, 0, 'the empty consent box imports no saved passwords');

    // Tick the consent box: the button says so, and the saved password lands in the vault.
    const ticked = await welcomeEval(`(() => { const box = document.getElementById('welcome-import-passwords'); box.click(); return { checked: box.checked, label: document.getElementById('welcome-import-run').textContent.trim() }; })()`);
    assert.equal(ticked.checked, true, 'the consent box can be ticked');
    assert.match(ticked.label, /Import bookmarks, history and saved passwords from 4 profiles/);
    assert.equal(await welcomeEval(`(() => { document.getElementById('welcome-import-run').click(); return true; })()`), true);
    const secondResult = await waitFor(async () => {
      const value = await readImportResult();
      return value && /saved passwords? added to your Password Vault/.test(value.detail) ? value : null;
    }, 'Welcome page reports the saved password import after consent', 20000, 150);
    assert.equal(secondResult.title, 'Import Successful', 'the consent import also shows Import Successful');
    assert.equal(secondResult.detail, 'Imported 0 bookmarks · 8 duplicate bookmarks removed from 4 profiles · 3 saved passwords added to your Password Vault.', 'the second import keeps bookmarks deduplicated and reports the saved passwords');
    const afterSecond = await getState();
    assert.equal(afterSecond.bookmarks.filter((b) => /welcome-.*\.example/.test(b.url)).length, 8, 'the second import adds no duplicate bookmarks');
    const stored = storedPasswords();
    assert.equal(stored.length, 3, 'the consent import saves three logins to the encrypted vault file');
    const rawVault = fs.readFileSync(passwordFile, 'utf8');
    assert.ok(!/Welcome-Imported-Pass-2026!|Welcome-Edge-Pass-2026!|Welcome-Firefox-Pass-2026!/.test(rawVault), 'the vault file holds no plain-text password');
    assert.equal(stored.every((e) => e.secret && e.secret.scheme === 'safe' && typeof e.secret.data === 'string' && e.secret.data.length > 0), true, 'each imported login is encrypted with Windows secure storage');
    const setup = await page.evaluate(() => window.satrine.vaultSetup({ password: 'Welcome-Master-2026!' }));
    assert.equal(setup.ok, true, 'the Password Vault lock is set up after the import, as on a first run');
    const entries = await vaultEntries();
    const saved = entries.find((e) => e.host === 'welcome-login.example');
    assert.ok(saved, 'the imported Chrome saved password is in the Password Vault');
    assert.equal(saved.username, 'welcome-user');
    assert.equal(saved.password, 'Welcome-Imported-Pass-2026!');
    const edgeSaved = entries.find((e) => e.host === 'edge-login.example');
    assert.ok(edgeSaved, 'the imported Edge saved password is in the Password Vault');
    assert.equal(edgeSaved.username, 'edge-user');
    assert.equal(edgeSaved.password, 'Welcome-Edge-Pass-2026!');
    const firefoxSaved = entries.find((e) => e.host === 'welcome-firefox-login.example');
    assert.ok(firefoxSaved, 'the imported Firefox saved password is in the Password Vault');
    assert.equal(firefoxSaved.username, 'firefox-user');
    assert.equal(firefoxSaved.password, 'Welcome-Firefox-Pass-2026!');
    assert.equal(entries.length, 3, 'exactly three vault entries are imported (one each from Chrome, Edge and Firefox)');

    // A repeat import with the consent box still ticked reports the saved password as already in the vault.
    assert.equal(await welcomeEval(`(() => { document.getElementById('welcome-import-run').click(); return true; })()`), true);
    const repeatPanel = await waitFor(async () => {
      const value = await welcomeEval(`(() => {
        const r = document.getElementById('welcome-import-result');
        const run = document.getElementById('welcome-import-run');
        if (!r || r.hidden || run.disabled) return null;
        const title = r.querySelector('.bring-result-title');
        const detail = r.querySelector('.bring-result-detail');
        return { title: title ? title.textContent.trim() : '', detail: detail ? detail.textContent.trim() : '' };
      })()`);
      return value && /already in your Password Vault/.test(value.detail) ? value : null;
    }, 'Welcome page reports saved passwords that are already in the vault', 20000, 150);
    assert.equal(repeatPanel.title, 'Import Successful', 'a repeat import that finishes shows Import Successful');
    assert.equal(repeatPanel.detail, 'Imported 0 bookmarks · 8 duplicate bookmarks removed from 4 profiles · 3 saved passwords were already in your Password Vault.', 'a repeat import with consent skips the saved passwords');
    assert.equal((await vaultEntries()).length, 3, 'the repeat import adds no second vault entry');

    // Untick Firefox, then Scan again: the page keeps the user's choice and clears the old result.
    const readPanel = () => welcomeEval(`(() => {
      const rows = [...document.querySelectorAll('#welcome-import-list .bring-source')];
      const run = document.getElementById('welcome-import-run');
      const status = document.getElementById('welcome-import-status');
      const result = document.getElementById('welcome-import-result');
      const consent = document.getElementById('welcome-import-passwords');
      return {
        rows: rows.map((row) => ({ text: row.textContent.replace(/\\s+/g, ' ').trim(), checked: Boolean(row.querySelector('input') && row.querySelector('input').checked), disabled: Boolean(row.querySelector('input') && row.querySelector('input').disabled) })),
        listHidden: document.getElementById('welcome-import-list').hidden,
        statusHidden: status.hidden,
        statusText: status.textContent.trim(),
        resultHidden: result.hidden,
        consentChecked: Boolean(consent && consent.checked),
        runText: run.textContent.trim(),
        runDisabled: run.disabled,
      };
    })()`);
    const clickPanel = (id) => welcomeEval(`(() => { const el = document.getElementById('${id}'); if (!el) return false; el.click(); return true; })()`);
    const clickProfile = (browserName) => welcomeEval(`(() => {
      const row = [...document.querySelectorAll('#welcome-import-list .bring-source')].find((r) => r.textContent.includes('${browserName}'));
      const box = row && row.querySelector('input[type="checkbox"]');
      if (!box || box.disabled) return false;
      box.click();
      return true;
    })()`);
    assert.equal(await clickProfile('Mozilla Firefox'), true, 'the Firefox profile box can be unticked');
    let panel = await waitFor(async () => {
      const value = await readPanel();
      return value && /Import bookmarks, history and saved passwords from 3 profiles$/.test(value.runText) ? value : null;
    }, 'the button follows the unticked profile', 5000, 150);
    assert.equal(panel.rows.find((r) => /Google Chrome/.test(r.text)).checked, true, 'Chrome stays ticked');
    assert.equal(panel.rows.find((r) => /Microsoft Edge/.test(r.text)).checked, true, 'Edge stays ticked');
    assert.equal(panel.rows.find((r) => /Opera/.test(r.text)).checked, true, 'Opera stays ticked');
    assert.equal(panel.rows.find((r) => /Mozilla Firefox/.test(r.text)).checked, false, 'Firefox is unticked');
    assert.equal(panel.rows.find((r) => /Chromium/.test(r.text)).checked, false, 'the settings-only Chromium profile stays unticked');
    assert.equal(panel.rows.find((r) => /Chromium/.test(r.text)).disabled, true, 'the settings-only Chromium profile stays disabled');
    assert.equal(await clickPanel('welcome-import-rescan'), true, 'Scan again is available');
    panel = await waitFor(async () => {
      const value = await readPanel();
      return value && value.rows.length === 5 && value.statusHidden && value.resultHidden && !value.runDisabled ? value : null;
    }, 'Scan again lists the profiles again and clears the old result', 15000, 150);
    assert.equal(panel.rows.find((r) => /Google Chrome/.test(r.text)).checked, true, 'Scan again keeps Chrome ticked');
    assert.equal(panel.rows.find((r) => /Microsoft Edge/.test(r.text)).checked, true, 'Scan again keeps Edge ticked');
    assert.equal(panel.rows.find((r) => /Opera/.test(r.text)).checked, true, 'Scan again keeps Opera ticked');
    assert.equal(panel.rows.find((r) => /Mozilla Firefox/.test(r.text)).checked, false, 'Scan again keeps Firefox unticked');
    assert.equal(panel.rows.find((r) => /Chromium/.test(r.text)).checked, false, 'Scan again keeps the settings-only Chromium profile unticked');
    assert.equal(panel.consentChecked, true, 'Scan again keeps the consent choice the user made');
    assert.match(panel.runText, /Import bookmarks, history and saved passwords from 3 profiles$/);
    assert.equal(await clickProfile('Mozilla Firefox'), true, 'the Firefox profile box can be ticked again');
    panel = await waitFor(async () => {
      const value = await readPanel();
      return value && /Import bookmarks, history and saved passwords from 4 profiles$/.test(value.runText) ? value : null;
    }, 'the button follows the four ticked profiles again', 5000, 150);

    // With the browser folders hidden, Scan again shows the no-profiles message; restoring them brings the list back.
    const hiddenLocal = `${FAKE_LOCAL}-away`;
    const hiddenRoaming = `${FAKE_ROAMING}-away`;
    fs.renameSync(FAKE_LOCAL, hiddenLocal);
    fs.renameSync(FAKE_ROAMING, hiddenRoaming);
    try {
      assert.equal(await clickPanel('welcome-import-rescan'), true);
      panel = await waitFor(async () => {
        const value = await readPanel();
        return value && value.listHidden && !value.statusHidden && /^No other browser profiles were found on this computer\./.test(value.statusText) ? value : null;
      }, 'Welcome page explains when no browser profiles are found', 15000, 150);
      assert.equal(panel.runDisabled, true, 'the import button is disabled when no profile is found');
      assert.equal(panel.resultHidden, true, 'Scan again clears the old result');
      assert.equal(panel.rows.length, 0, 'the old profile list is hidden when no profile is found');
    } finally {
      fs.renameSync(hiddenLocal, FAKE_LOCAL);
      fs.renameSync(hiddenRoaming, FAKE_ROAMING);
    }
    assert.equal(await clickPanel('welcome-import-rescan'), true);
    panel = await waitFor(async () => {
      const value = await readPanel();
      return value && value.rows.length === 5 && value.statusHidden && !value.runDisabled ? value : null;
    }, 'Scan again finds the profiles after the folders return', 15000, 150);
    const usableRows = panel.rows.filter((r) => /Google Chrome|Microsoft Edge|Mozilla Firefox|Opera/.test(r.text));
    assert.equal(usableRows.length, 4, 'the four usable profiles are listed again');
    assert.equal(usableRows.every((r) => r.checked), true, 'profiles found after an empty scan are ticked again');
    const chromiumAgain = panel.rows.find((r) => /Chromium/.test(r.text));
    assert.ok(chromiumAgain && chromiumAgain.checked === false && chromiumAgain.disabled === true, 'the settings-only Chromium profile stays unticked and disabled after the rescan');
    assert.match(panel.runText, /Import bookmarks, history and saved passwords from 4 profiles$/);
  });

  // 4. Welcome is the only tab: Start browsing turns that tab into a New Tab.
  await step('Start browsing turns Welcome into a New Tab when it is the only tab', async () => {
    const before = await getState();
    const welcomeId = before.activeTabId;
    const other = before.tabs.find((t) => t.id !== welcomeId);
    assert.ok(other && other.newTab, 'the New Tab behind Welcome is found');
    await page.hover(`.tab[data-tab-id="${other.id}"]`);
    await page.click(`.tab[data-tab-id="${other.id}"] .tab-close`);
    const only = await waitFor(async () => {
      const s = await getState();
      return s.tabs.length === 1 && s.tabs[0].id === welcomeId && s.activeTabId === welcomeId ? s : null;
    }, 'Welcome is the only tab left', 10000, 150);
    assert.ok(String(only.tabs[0].url).startsWith(WELCOME_URL), 'the only tab is the Welcome page');
    assert.notEqual(only.tabs[0].newTab, true, 'the Welcome tab is not a New Tab yet');
    assert.equal(await clickWelcomeAction('start'), true, 'Welcome has a Start browsing button');
    const converted = await waitFor(async () => {
      const s = await getState();
      const t = s.tabs.length === 1 ? s.tabs[0] : null;
      return t && t.id === welcomeId && t.newTab && t.url === 'about:newtab' && !t.loading && s.activeTabId === welcomeId ? s : null;
    }, 'Start browsing turns the Welcome tab into a New Tab', 10000, 150);
    assert.equal(converted.tabs.length, 1, 'still one tab');
    assert.equal(converted.tabs[0].id, welcomeId, 'the same tab becomes the New Tab (nothing is closed or added)');
    assert.equal(converted.tabs[0].newTab, true, 'the tab is now a New Tab');
    assert.equal(await countWelcomeViews(), 0, 'the Welcome page is gone');
    const shown = await waitFor(dashboardShown, 'New Tab dashboard loads in the converted tab', 10000, 200);
    assert.equal(shown, true, 'the converted tab shows the real New Tab page');
    await closeApp();
  });

  // 5. Second normal launch: Welcome does not come back.
  await step('Second normal launch skips the Welcome page and opens only a New Tab', async () => {
    await launch();
    const again = await waitFor(async () => {
      const s = await getState();
      if (!s || s.tabs.length !== 1) return null;
      const t = s.tabs[0];
      return t.newTab && t.url === 'about:newtab' && !t.loading && s.activeTabId === t.id ? s : null;
    }, 'second normal launch opens only a New Tab', 25000, 150);
    assert.ok(!again.tabs.some((t) => String(t.url).startsWith(WELCOME_URL)), 'no Welcome tab on the second normal launch');
    assert.equal(again.settings.welcomeSeen, true, 'welcomeSeen stays true');
    assert.equal(await countWelcomeViews(), 0, 'no Welcome page is loaded on the second normal launch');
    assert.equal(await page.locator('#modal-root:not([hidden]) .firstrun-card').count(), 0, 'no first-run setup dialog on the second normal launch');
    const shown = await waitFor(dashboardShown, 'New Tab dashboard loads on the second normal launch', 10000, 200);
    assert.equal(shown, true, 'the second normal launch shows the real New Tab page');
    await closeApp();
    assert.deepEqual(consoleErrors, [], 'the renderer logged no console errors');
  });
}

run().then(async () => {
  await new Promise((resolve) => server.close(resolve));
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nWelcome E2E: ${passed}/${results.length} steps passed.`);
  if (consoleErrors.length) console.log('Renderer console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  if (passed !== results.length) process.exitCode = 1;
}).catch(async (err) => {
  console.error('FAILED:', err && err.stack ? err.stack : err);
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nWelcome E2E: ${passed}/${Math.max(results.length, 1)} steps passed (one failed).`);
  process.exit(1);
});
