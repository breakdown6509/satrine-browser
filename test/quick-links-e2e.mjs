// Quick Shortcuts end-to-end test (My Email / My Bank provider setup and personal shortcuts).
// Runs against the development app (npm run test:quick-links) or a packaged build with SATRINE_E2E_EXE.
// Uses only a local HTTP server on 127.0.0.1; no internet access is needed.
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
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-quick-e2e-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pageHtml = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><h1>${title}</h1>${body}</body></html>`;

let PORT = 0;
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(body); };
  if (u.pathname === '/login') return send(200, pageHtml('QA Mail sign in', '<form id="signin"><input type="email" aria-label="Email"><button type="submit">Sign in</button></form>'));
  if (u.pathname === '/bank-login') return send(200, pageHtml('QA Bank sign in', '<form id="signin"><input type="text" aria-label="User"><button type="submit">Sign in</button></form>'));
  if (u.pathname === '/page2') return send(200, pageHtml('Page Two', '<p>Second page</p>'));
  return send(200, pageHtml('Home', '<p>Local test home</p>'));
});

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
    try {
      const info = await page.evaluate(() => {
        const m = document.getElementById('modal-root');
        const card = m && m.querySelector('.modal-card');
        return { hidden: m ? m.hasAttribute('hidden') : null, cls: card ? card.className : '', step: card ? card.getAttribute('data-quick-step') : '', text: card ? String(card.innerText || '').replace(/\s+/g, ' ').slice(0, 500) : '' };
      });
      console.log('DEBUG modal:', JSON.stringify(info));
    } catch (_) { /* ignore */ }
    throw err;
  }
}

const getState = () => page.evaluate(() => window.satrine.getState());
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
const modalInfo = () => page.evaluate(() => {
  const card = document.querySelector('#modal-root .modal-card');
  if (!card) return null;
  return { cls: card.className, step: card.getAttribute('data-quick-step') || '', text: String(card.innerText || '').replace(/\s+/g, ' ') };
});
const modalHidden = () => page.evaluate(() => { const m = document.getElementById('modal-root'); return !m || m.hasAttribute('hidden') || !m.querySelector('.modal-card'); });
const onceDialog = (fn) => page.once('dialog', async (d) => { await fn(d); });

async function launch() {
  const opts = { cwd: ROOT, env: { ...process.env, SATRINE_USER_DATA: USER_DATA, SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR, SATRINE_DISABLE_AUTO_UPDATE: '1' }, timeout: 60000 };
  if (E2E_EXE) { opts.executablePath = E2E_EXE; opts.args = []; } else { opts.args = [ROOT]; }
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
async function directRoute() {
  await page.evaluate(() => window.satrine.setSetting('vpnEnabled', false));
  await sleep(250);
  await page.evaluate(() => window.satrine.setTorEnabled(false));
  await waitFor(async () => { const s = await getState(); return s.settings.torEnabled === false && s.tor.enabled === false && s.settings.vpnEnabled === false; }, 'direct route without Tor or VPN', 20000);
}
async function openNewTab() {
  const before = await getState();
  const known = new Set(before.tabs.filter((t) => t.newTab).map((t) => t.id));
  await page.click('#new-tab-button');
  const tab = await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.newTab && !t.loading && !known.has(t.id) ? t : null; }, 'new tab opened', 10000);
  await sleep(300);
  return tab;
}
async function activateTab(id) {
  await page.evaluate((tid) => window.satrine.activateTab(tid), id);
  await waitFor(async () => (await getState()).activeTabId === id, 'tab activated', 6000);
  await sleep(250);
}
const waitQuickTiles = () => waitFor(async () => {
  const info = await newTabEval(`(() => {
    const host = document.getElementById('newtab-dashboard');
    if (!host || host.hidden) return null;
    const tiles = [...host.querySelectorAll('.dash-quick')].map((n) => ({
      id: n.dataset.quick || '', label: (n.querySelector('.dash-quick-label') || {}).textContent || '',
      hint: (n.querySelector('.dash-quick-hint') || {}).textContent || '', tag: n.tagName,
      href: n.getAttribute('href') || '', badge: (n.querySelector('.dash-quick-badge') || {}).textContent || '',
    }));
    return tiles.length ? { tiles, edit: Boolean(host.querySelector('.dash-quick-edit')) } : null;
  })()`);
  return info && info.tiles.length >= 8 ? info : null;
}, 'dashboard quick shortcuts rendered', 12000, 150);
const tile = (dash, id) => dash.tiles.find((t) => t.id === id) || null;
const waitTile = (pred, label, timeout = 9000) => waitFor(async () => { const d = await waitQuickTiles(); return pred(d) ? d : null; }, label, timeout, 150);
const quickLinks = async () => (await getState()).settings.quickLinks || {};
const quickCustom = async () => (await getState()).settings.quickShortcuts || [];

// ---------------------------------------------------------------------------
async function run() {
  await new Promise((resolve) => server.listen(0, resolve));
  PORT = server.address().port;
  BASE = `http://127.0.0.1:${PORT}`;
  await launch();
  let newTabId = '';

  await step('First-run setup completes in Standard Mode', async () => {
    await page.waitForSelector('#modal-root [data-action="firstrun-finish"]', { timeout: 20000 });
    if (await page.locator('#modal-root [data-firstrun-mode="standard"]').count()) await page.click('#modal-root [data-firstrun-mode="standard"]');
    await page.click('#modal-root [data-action="firstrun-finish"]');
    await waitFor(async () => { const s = await getState(); return s.settings.firstRunComplete === true && s.settings.experienceMode === 'standard'; }, 'first run complete in standard mode', 15000);
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 8000 });
  });

  await step('Routing is switched to direct for local tests (Tor and VPN off)', directRoute);

  await step('Dashboard: My Email and My Bank show an Add button and open the provider list', async () => {
    const tab = await openNewTab();
    newTabId = tab.id;
    const dash = await waitQuickTiles();
    assert.equal(dash.edit, true, 'the Quick Shortcuts card has an Edit shortcuts button');
    const email = tile(dash, 'email');
    const bank = tile(dash, 'bank');
    assert.equal(email.tag, 'BUTTON', 'My Email is a button until it is set up');
    assert.equal(email.badge, 'Add', 'My Email shows the Add button');
    assert.equal(email.hint, 'Add your email');
    assert.equal(email.href, '', 'My Email has no link before setup');
    assert.equal(bank.tag, 'BUTTON', 'My Bank is a button until it is set up');
    assert.equal(bank.badge, 'Add', 'My Bank shows the Add button');
    assert.equal(bank.hint, 'Add your bank');
    assert.equal(tile(dash, 'family').tag, 'BUTTON', 'Family and Friends opens its dialog');
    assert.equal(tile(dash, 'family').href, '', 'Family and Friends does not search the web');
    assert.match(tile(dash, 'calendar').href, /^https:\/\/calendar\.google\.com\//, 'My Calendar keeps its default link');
    // The provider lists come from the app (no network needed).
    const catalog = await page.evaluate(() => window.satrine.quickProviders());
    assert.equal(catalog.ok, true);
    assert.ok(catalog.email.length >= 10 && catalog.bank.length >= 40, 'provider lists are filled');
    const noCheck = await page.evaluate(() => window.satrine.quickCheckSignIn('not-a-provider'));
    assert.deepEqual(noCheck, { ok: true, checkable: false, signedIn: false }, 'unknown providers are refused cleanly');
    const gmailCheck = await page.evaluate(() => window.satrine.quickCheckSignIn('gmail'));
    assert.equal(gmailCheck.ok, true);
    assert.equal(gmailCheck.checkable, true, 'Gmail sign-in can be checked');
    assert.equal(gmailCheck.signedIn, false, 'no Gmail cookies in a clean test profile');
    // Clicking My Email on the dashboard opens the email provider chooser in the main window.
    await newTabEval(`document.querySelector('.dash-quick[data-quick="email"]').click()`);
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="choose"]', { timeout: 6000 });
    let info = await modalInfo();
    assert.match(info.text, /Choose your email provider/);
    assert.match(info.text, /My Email/);
    const providers = await page.locator('#quick-provider-grid [data-quick-provider]').count();
    assert.equal(providers, catalog.email.length + 1, 'every email provider plus Other is listed');
    for (const id of ['gmail', 'outlook', 'yahoo', 'icloud', 'proton', 'zoho', 'gmx', 'aol', 'fastmail', 'tuta', 'custom']) {
      assert.equal(await page.locator(`#quick-provider-grid [data-quick-provider="${id}"]`).count(), 1, `email provider ${id} is listed`);
    }
    assert.match(await page.locator('#quick-provider-grid').innerText(), /Gmail/);
    assert.match(await page.locator('#quick-provider-grid').innerText(), /Other email provider/);
    // The filter box narrows the list; Other stays visible.
    await page.fill('#quick-filter', 'proton');
    await sleep(150);
    const visible = await page.locator('#quick-provider-grid [data-quick-provider]:visible').count();
    assert.equal(visible, 2, 'filter keeps only the matching provider and Other');
    assert.equal(await page.locator('#quick-provider-grid [data-quick-provider="proton"]').isVisible(), true);
    await page.fill('#quick-filter', 'zzzz-nothing');
    await sleep(150);
    assert.match((await modalInfo()).text, /No name matches/);
    await page.click('#modal-root [data-action="quick-setup-cancel"]');
    await waitFor(modalHidden, 'setup dialog closed', 5000);
  });

  await step('My Email: Add, choose "Other email provider", open the sign-in page, confirm sign-in', async () => {
    assert.equal((await getState()).settings.quickLinks.email, undefined, 'nothing is saved before the flow');
    await newTabEval(`document.querySelector('.dash-quick[data-quick="email"]').click()`);
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="choose"]', { timeout: 6000 });
    await page.click('#quick-provider-grid [data-quick-provider="custom"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="custom"]', { timeout: 5000 });
    // Empty and unsafe addresses are refused.
    await page.click('#modal-root [data-action="quick-custom-continue"]');
    await sleep(200);
    assert.match((await modalInfo()).text, /Type the name of your email provider/);
    await page.fill('#quick-custom-name', 'QA Mail');
    await page.fill('#quick-custom-url', 'javascript:alert(1)');
    await page.click('#modal-root [data-action="quick-custom-continue"]');
    await sleep(200);
    assert.match((await modalInfo()).text, /Type the sign-in page address/);
    assert.equal((await getState()).settings.quickLinks.email, undefined, 'bad input saves nothing');
    await page.fill('#quick-custom-url', `${BASE}/login`);
    await page.click('#modal-root [data-action="quick-custom-continue"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="confirm"]', { timeout: 5000 });
    assert.match((await modalInfo()).text, /QA Mail/);
    assert.match((await modalInfo()).text, /Your password stays on the QA Mail website/);
    // Before opening the sign-in page the shortcut is not connected.
    assert.equal((await getState()).settings.quickLinks.email, undefined);
    await page.click('#modal-root [data-action="quick-open-signin"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="signin"]', { timeout: 8000 });
    const loginTab = await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.url === `${BASE}/login` && !t.loading ? t : null; }, 'provider sign-in page opened in a new tab', 15000);
    const email = (await quickLinks()).email;
    assert.equal(email.providerId, 'custom');
    assert.equal(email.providerName, 'QA Mail');
    assert.equal(email.url, `${BASE}/login`);
    assert.equal(email.signedIn, false, 'sign-in is not confirmed yet');
    assert.match((await modalInfo()).text, /The QA Mail page is open in a new tab/);
    assert.match((await modalInfo()).text, /Satrine cannot check sign-in for this website/);
    // The dashboard tile is now a link to the provider.
    await activateTab(newTabId);
    const dash = await waitQuickTiles();
    const emailTile = tile(dash, 'email');
    assert.equal(emailTile.tag, 'A', 'My Email is now a link');
    assert.equal(emailTile.href, `${BASE}/login`);
    assert.equal(emailTile.hint, 'Sign in to QA Mail');
    assert.equal(emailTile.badge, '', 'the Add button is gone');
    await activateTab(loginTab.id);
    await page.click('#modal-root [data-action="quick-confirm-signin"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="done"]', { timeout: 8000 });
    assert.match((await modalInfo()).text, /My Email is connected to QA Mail/);
    assert.equal((await quickLinks()).email.signedIn, true, 'sign-in is confirmed and saved');
    assert.ok(Number((await quickLinks()).email.signedInAt) > 0, 'the sign-in time is saved');
    await page.click('#modal-root [data-action="quick-done"]');
    await waitFor(modalHidden, 'dialog closes after Done', 5000);
    const dash2 = await waitTile((d) => tile(d, 'email') && tile(d, 'email').hint === 'Signed in to QA Mail', 'dashboard shows the signed-in email hint');
    assert.equal(tile(dash2, 'email').hint, 'Signed in to QA Mail');
  });

  await step('My Bank: provider list, "Other bank", sign-in page and connection', async () => {
    const before = await getState();
    await activateTab(newTabId);
    await newTabEval(`document.querySelector('.dash-quick[data-quick="bank"]').click()`);
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="choose"]', { timeout: 6000 });
    assert.match((await modalInfo()).text, /Choose your bank/);
    const text = await page.locator('#quick-provider-grid').innerText();
    for (const name of ['Chase', 'Bank of America', 'Wells Fargo', 'Barclays', 'HSBC UK', 'RBC Royal Bank', 'Commonwealth Bank', 'HDFC Bank', 'ING', 'Deutsche Bank', 'Other bank']) {
      assert.ok(text.includes(name), `bank list includes ${name}`);
    }
    assert.equal((await getState()).tabs.length, before.tabs.length, 'choosing a bank does not open any website yet');
    // A listed bank shows its real address in the confirm step and opens nothing yet.
    await page.click('#quick-provider-grid [data-quick-provider="chase"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="confirm"]', { timeout: 5000 });
    assert.match((await modalInfo()).text, /Chase/);
    assert.match((await modalInfo()).text, /chase\.com/);
    assert.match((await modalInfo()).text, /Your My Bank shortcut will open this website/);
    assert.equal((await getState()).settings.quickLinks.bank, undefined, 'nothing is saved before Sign in is pressed');
    assert.equal((await getState()).tabs.length, before.tabs.length, 'no website opened in the confirm step');
    await page.click('#modal-root [data-action="quick-choose-back"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="choose"]', { timeout: 5000 });
    // Use the local test bank so the sign-in page can load without internet.
    await page.click('#quick-provider-grid [data-quick-provider="custom"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="custom"]', { timeout: 5000 });
    await page.fill('#quick-custom-name', 'QA Bank');
    await page.fill('#quick-custom-url', `${BASE}/bank-login`);
    await page.click('#modal-root [data-action="quick-custom-continue"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="confirm"]', { timeout: 5000 });
    assert.match((await modalInfo()).text, /QA Bank/);
    await page.click('#modal-root [data-action="quick-open-signin"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="signin"]', { timeout: 8000 });
    const bankTab = await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.url === `${BASE}/bank-login` && !t.loading ? t : null; }, 'bank sign-in page opened in a new tab', 15000);
    const bank = (await quickLinks()).bank;
    assert.equal(bank.providerId, 'custom');
    assert.equal(bank.providerName, 'QA Bank');
    assert.equal(bank.url, `${BASE}/bank-login`);
    assert.equal(bank.signedIn, false);
    assert.match((await modalInfo()).text, /Satrine cannot check sign-in for this website/);
    await page.click('#modal-root [data-action="quick-confirm-signin"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="done"]', { timeout: 8000 });
    assert.match((await modalInfo()).text, /My Bank is connected to QA Bank/);
    assert.equal((await quickLinks()).bank.signedIn, true);
    await page.click('#modal-root [data-action="quick-done"]');
    await waitFor(modalHidden, 'bank dialog closes after Done', 5000);
    assert.ok(bankTab.id, 'bank sign-in tab exists');
  });

  await step('Manage shortcuts: Edit shortcuts opens the editor; add, validate, edit, move, hide, reset and remove', async () => {
    await activateTab(newTabId);
    await newTabEval(`document.querySelector('.dash-quick-edit').click()`);
    await page.waitForSelector('#modal-root .quick-shortcuts-modal', { timeout: 8000 });
    await waitFor(async () => (await page.locator('#modal-root .qs-row[data-quick-row="email"]').count()) === 1, 'editor rows load', 6000);
    const emailRow = await page.locator('#modal-root .qs-row[data-quick-row="email"]').innerText();
    assert.match(emailRow, /QA Mail · Signed in/);
    assert.match(emailRow, /Change/);
    assert.match(emailRow, /Remove/);
    const bankRow = await page.locator('#modal-root .qs-row[data-quick-row="bank"]').innerText();
    assert.match(bankRow, /QA Bank · Signed in/);
    const famRow = await page.locator('#modal-root .qs-row[data-quick-row="family"]').innerText();
    assert.match(famRow, /Opens the Family & Friends shortcuts dialog/);
    // Add a personal shortcut.
    await page.fill('#qs-name', 'My Library');
    await page.fill('#qs-url', 'library.test');
    await page.click('#modal-root [data-action="quick-save"]');
    await waitFor(async () => (await quickCustom()).length === 1, 'personal shortcut saved', 6000);
    let list = await quickCustom();
    assert.equal(list[0].name, 'My Library');
    assert.equal(list[0].url, 'https://library.test/');
    const libId = list[0].id;
    // Unsafe address is refused and nothing is saved.
    await page.fill('#qs-name', 'Bad Link');
    await page.fill('#qs-url', 'javascript:alert(1)');
    await page.click('#modal-root [data-action="quick-save"]');
    await sleep(300);
    assert.match(await page.locator('#modal-root .quick-shortcuts-modal .form-error').innerText(), /Type a website address such as https:\/\/example\.com/);
    assert.equal((await quickCustom()).length, 1, 'bad shortcut was not saved');
    // A missing name is refused.
    await page.fill('#qs-name', '');
    await page.fill('#qs-url', 'https://ok.test/');
    await page.click('#modal-root [data-action="quick-save"]');
    await sleep(250);
    assert.match(await page.locator('#modal-root .quick-shortcuts-modal .form-error').innerText(), /Type a name for the shortcut/);
    assert.equal((await quickCustom()).length, 1);
    // Add a second personal shortcut.
    await page.fill('#qs-name', 'QA Docs');
    await page.fill('#qs-url', `${BASE}/page2`);
    await page.click('#modal-root [data-action="quick-save"]');
    await waitFor(async () => (await quickCustom()).length === 2, 'second personal shortcut saved', 6000);
    list = await quickCustom();
    assert.deepEqual(list.map((c) => c.name), ['My Library', 'QA Docs'], 'new shortcuts are added at the end');
    // Edit the first one.
    await page.click(`#modal-root [data-action="quick-edit"][data-quick-kind="custom"][data-quick-id="${libId}"]`);
    await sleep(200);
    assert.equal(await page.inputValue('#qs-name'), 'My Library', 'the edit form is prefilled');
    assert.equal(await page.inputValue('#qs-url'), 'https://library.test/');
    await page.fill('#qs-name', 'My Town Library');
    await page.fill('#qs-url', 'town.test/library');
    await page.click('#modal-root [data-action="quick-save"]');
    await waitFor(async () => { const l = await quickCustom(); return l[0].name === 'My Town Library' && l[0].url === 'https://town.test/library'; }, 'edited shortcut saved', 6000);
    assert.equal(await page.inputValue('#qs-name'), '', 'the form is cleared after saving');
    // Move down and up again.
    const docsId = (await quickCustom())[1].id;
    await page.click(`#modal-root [data-action="quick-move"][data-quick-id="${libId}"][data-dir="down"]`);
    await waitFor(async () => (await quickCustom())[0].id === docsId, 'shortcut moved down', 6000);
    await sleep(200);
    await page.click(`#modal-root [data-action="quick-move"][data-quick-id="${libId}"][data-dir="up"]`);
    await waitFor(async () => (await quickCustom())[0].id === libId, 'shortcut moved up again', 6000);
    // Hide and show a built-in shortcut.
    await page.click('#modal-root [data-action="quick-hide"][data-quick-id="news"]');
    await waitFor(async () => (await getState()).settings.quickHidden.includes('news'), 'News shortcut hidden', 6000);
    await page.waitForSelector('#modal-root .qs-hidden-row[data-quick-hidden="news"]', { timeout: 5000 });
    assert.match(await page.locator('#modal-root .qs-hidden-row[data-quick-hidden="news"]').innerText(), /Hidden from the Quick Shortcuts/);
    await page.click('#modal-root .qs-hidden-row[data-quick-hidden="news"] [data-action="quick-show"]');
    await waitFor(async () => !(await getState()).settings.quickHidden.includes('news'), 'News shortcut shown again', 6000);
    // Edit and reset a built-in shortcut.
    await page.click('#modal-root [data-action="quick-edit"][data-quick-kind="builtin"][data-quick-id="shopping"]');
    await sleep(200);
    assert.equal(await page.inputValue('#qs-name'), 'Shopping');
    await page.fill('#qs-name', 'My Shops');
    await page.fill('#qs-url', 'https://shops.test/');
    await page.click('#modal-root [data-action="quick-save"]');
    await waitFor(async () => { const l = (await quickLinks()).shopping; return l && l.label === 'My Shops' && l.url === 'https://shops.test/'; }, 'built-in shortcut edited', 6000);
    await sleep(200);
    await page.click('#modal-root [data-action="quick-reset"][data-quick-id="shopping"]');
    await waitFor(async () => !(await quickLinks()).shopping, 'built-in shortcut reset', 6000);
    // Rename a built-in shortcut and leave the address empty: it keeps its search.
    await page.click('#modal-root [data-action="quick-edit"][data-quick-kind="builtin"][data-quick-id="news"]');
    await sleep(200);
    assert.equal(await page.inputValue('#qs-name'), 'News');
    assert.equal(await page.inputValue('#qs-url'), '', 'the address is empty for a search shortcut');
    assert.equal(await page.locator('#qs-edit-hint').isVisible(), true, 'the editor explains that an empty address keeps the current action');
    await page.fill('#qs-name', 'My News');
    await page.click('#modal-root [data-action="quick-save"]');
    await waitFor(async () => { const l = (await quickLinks()).news; return l && l.label === 'My News' && !l.url; }, 'built-in shortcut renamed without a website address', 6000);
    await sleep(250);
    assert.match(await page.locator('#modal-root .qs-row[data-quick-row="news"]').innerText(), /My News/);
    assert.match(await page.locator('#modal-root .qs-row[data-quick-row="news"]').innerText(), /Searches for “news”/);
    assert.equal(await page.inputValue('#qs-name'), '', 'the form is cleared after saving a rename');
    await page.click('#modal-root [data-action="quick-reset"][data-quick-id="news"]');
    await waitFor(async () => !(await quickLinks()).news, 'renamed shortcut reset', 6000);
    // Remove a personal shortcut (with the confirmation question).
    onceDialog(async (d) => { assert.match(d.message(), /Remove the shortcut for QA Docs/); await d.accept(); });
    await page.click(`#modal-root [data-action="quick-remove"][data-quick-id="${docsId}"]`);
    await waitFor(async () => (await quickCustom()).length === 1, 'personal shortcut removed', 6000);
    assert.equal((await quickCustom())[0].name, 'My Town Library');
    await page.click('#modal-root .quick-shortcuts-modal .modal-foot [data-close-modal]');
    await waitFor(modalHidden, 'editor closed', 5000);
  });

  await step('Dashboard shows the saved shortcuts: email and bank links, personal shortcut, and no bank search', async () => {
    const s = await getState();
    const active = s.tabs.find((t) => t.id === s.activeTabId);
    if (!active || !active.newTab) await activateTab(newTabId);
    await waitFor(async () => (await newTabEval(`Boolean(document.getElementById('newtab-dashboard')) && !document.getElementById('newtab-dashboard').hidden`)) === true, 'dashboard is visible', 8000, 150);
    const dash = await waitTile((d) => tile(d, 'email').hint === 'Signed in to QA Mail' && tile(d, 'bank').hint === 'Signed in to QA Bank' && d.tiles.some((t) => t.label === 'My Town Library'), 'dashboard shows the saved email, bank and personal shortcuts');
    const ids = dash.tiles.map((t) => t.id);
    assert.ok(ids.some((id) => id.startsWith('custom-')), 'the personal shortcut has a custom- id on the dashboard');
    const custom = dash.tiles.find((t) => t.label === 'My Town Library');
    assert.equal(custom.tag, 'A');
    assert.equal(custom.href, 'https://town.test/library');
    assert.equal(custom.hint, 'town.test');
    assert.equal(tile(dash, 'email').href, `${BASE}/login`);
    assert.equal(tile(dash, 'email').hint, 'Signed in to QA Mail');
    assert.equal(tile(dash, 'bank').href, `${BASE}/bank-login`);
    assert.equal(tile(dash, 'bank').hint, 'Signed in to QA Bank');
    assert.match(tile(dash, 'shopping').href, /^(satine|https?):\/\//, 'Shopping is a search link again after reset');
    assert.ok(!tile(dash, 'shopping').href.includes('shops.test'), 'the edited Shopping address was removed by Reset');
    assert.equal(tile(dash, 'help').tag, 'BUTTON');
    assert.ok(!dash.tiles.some((t) => /bank/i.test(t.label) && t.tag === 'A' && /search/.test(t.href)), 'My Bank is not a web search');
  });

  await step('Settings → Quick shortcuts opens the editor; Restore default shortcuts resets all choices', async () => {
    await page.evaluate(() => window.SatrineUI.openModal('settings'));
    await page.waitForSelector('#settings-section-features, .settings-card', { timeout: 6000 });
    await page.fill('#settings-search', 'quick shortcuts');
    await sleep(400);
    const editBtn = page.locator('#modal-root [data-action="open-quick-shortcuts"]');
    assert.equal(await editBtn.count(), 1, 'Settings has one Edit shortcuts button');
    assert.equal(await editBtn.isVisible(), true, 'Edit shortcuts is visible for the search words');
    await editBtn.click();
    await page.waitForSelector('#modal-root .quick-shortcuts-modal', { timeout: 8000 });
    await waitFor(async () => (await page.locator('#modal-root .qs-row[data-quick-row="email"]').count()) === 1, 'editor rows load', 6000);
    onceDialog(async (d) => { assert.match(d.message(), /Restore the default Quick shortcuts/); await d.accept(); });
    await page.click('#modal-root [data-action="quick-reset-all"]');
    await waitFor(async () => { const s = await getState(); return Object.keys(s.settings.quickLinks || {}).length === 0 && (s.settings.quickShortcuts || []).length === 0 && (s.settings.quickHidden || []).length === 0; }, 'defaults restored', 8000);
    await sleep(300);
    assert.match(await page.locator('#modal-root .qs-row[data-quick-row="email"]').innerText(), /Not set up yet/);
    assert.match(await page.locator('#modal-root .qs-row[data-quick-row="bank"]').innerText(), /Not set up yet/);
    await page.click('#modal-root .quick-shortcuts-modal .modal-foot [data-close-modal]');
    await waitFor(modalHidden, 'editor closed', 5000);
    await page.evaluate(() => window.SatrineUI.closeModal());
    await sleep(300);
    const dash = await waitTile((d) => tile(d, 'email').badge === 'Add' && tile(d, 'bank').badge === 'Add' && !d.tiles.some((t) => t.label === 'My Town Library'), 'dashboard returns to the default shortcuts');
    assert.equal(tile(dash, 'email').badge, 'Add', 'My Email shows Add again after the reset');
    assert.equal(tile(dash, 'bank').badge, 'Add', 'My Bank shows Add again after the reset');
    assert.ok(!dash.tiles.some((t) => t.label === 'My Town Library'), 'personal shortcut removed by the reset');
  });

  await step('Restart: shortcut choices and sign-in state are saved in settings.json and the dashboard works again', async () => {
    // Set up the local email again and add one personal shortcut, then restart.
    await page.evaluate((base) => window.satrine.setSetting('quickLinks', {
      email: { providerId: 'custom', providerName: 'QA Mail', url: `${base}/login`, signedIn: true, signedInAt: Date.now() },
      bank: { providerId: 'chase', url: 'https://www.chase.com/', signedIn: true, signedInAt: Date.now() },
    }), BASE);
    await page.evaluate((base) => window.satrine.setSetting('quickShortcuts', [{ id: 'persist', name: 'QA Persist', url: `${base}/page2` }]), BASE);
    await waitFor(async () => { const s = await getState(); return s.settings.quickShortcuts.length === 1 && s.settings.quickLinks.bank && s.settings.quickLinks.bank.providerName === 'Chase'; }, 'shortcuts saved before restart', 6000);
    await sleep(400);
    await app.close();
    await sleep(800);
    const disk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));
    assert.equal(disk.quickLinks.email.providerName, 'QA Mail');
    assert.equal(disk.quickLinks.bank.providerId, 'chase');
    assert.equal(disk.quickShortcuts[0].name, 'QA Persist');
    await launch();
    const s = await getState();
    assert.equal(s.settings.firstRunComplete, true, 'no first-run dialog on restart');
    await directRoute();
    await page.click('#new-tab-button');
    await waitFor(async () => { const st = await getState(); const t = st.tabs.find((x) => x.id === st.activeTabId); return t && t.newTab && !t.loading; }, 'new tab after restart', 10000);
    const dash = await waitTile((d) => tile(d, 'email').hint === 'Signed in to QA Mail' && tile(d, 'bank').href === 'https://www.chase.com/' && d.tiles.some((t) => t.label === 'QA Persist'), 'dashboard shows the saved shortcuts after restart');
    assert.equal(tile(dash, 'email').href, `${BASE}/login`);
    assert.equal(tile(dash, 'email').hint, 'Signed in to QA Mail');
    assert.equal(tile(dash, 'bank').href, 'https://www.chase.com/');
    assert.equal(tile(dash, 'bank').tag, 'A');
    assert.ok(dash.tiles.some((t) => t.label === 'QA Persist' && t.href === `${BASE}/page2`), 'personal shortcut survives a restart');
    // A tampered provider id is cleaned on load and falls back to the Add state.
    await page.evaluate(() => window.satrine.setSetting('quickLinks', { email: { providerId: 'evil', url: 'https://evil.test/' } }));
    await waitFor(async () => Object.keys((await getState()).settings.quickLinks || {}).length === 0, 'unknown provider id is dropped by the sanitizer', 6000);
  });

  await step('Listed email provider: Gmail opens its real sign-in page and connects by itself when the sign-in cookie is found', async () => {
    const tab = await openNewTab();
    newTabId = tab.id;
    await waitTile((d) => tile(d, 'email') && tile(d, 'email').badge === 'Add' && tile(d, 'email').tag === 'BUTTON', 'My Email is back to the Add state');
    await newTabEval(`document.querySelector('.dash-quick[data-quick="email"]').click()`);
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="choose"]', { timeout: 6000 });
    await page.click('#quick-provider-grid [data-quick-provider="gmail"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="confirm"]', { timeout: 5000 });
    let info = await modalInfo();
    assert.match(info.text, /Sign in to Gmail/);
    assert.match(info.text, /mail\.google\.com/);
    assert.equal((await getState()).settings.quickLinks.email, undefined, 'nothing is saved before Open sign-in page');
    await page.click('#modal-root [data-action="quick-open-signin"]');
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="signin"]', { timeout: 8000 });
    const gmail = (await quickLinks()).email;
    assert.equal(gmail.providerId, 'gmail');
    assert.equal(gmail.url, 'https://mail.google.com/');
    assert.equal(gmail.signedIn, false, 'not signed in yet');
    const signTab = await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && /^https:\/\/mail\.google\.com\//.test(t.url) ? t : null; }, 'the Gmail sign-in tab is opened', 12000);
    assert.equal(signTab.url, 'https://mail.google.com/', 'the real Gmail address opens in a new tab');
    assert.match((await modalInfo()).text, /Satrine checks for a Gmail sign-in cookie/);
    await activateTab(newTabId);
    const dash = await waitTile((d) => tile(d, 'email').href === 'https://mail.google.com/' && tile(d, 'email').hint === 'Sign in to Gmail' && tile(d, 'email').badge === '', 'dashboard tile points to Gmail and waits for sign-in');
    assert.equal(tile(dash, 'email').tag, 'A', 'My Email is now a link to Gmail');
    // A Gmail session cookie in the browser profile must let the dialog finish by itself (no click).
    await app.evaluate(async ({ session }) => {
      await session.fromPartition('persist:satrine').cookies.set({ url: 'https://mail.google.com/', name: 'SID', value: 'satrine-e2e-test-cookie', path: '/', secure: true, httpOnly: true });
    });
    await page.waitForSelector('#modal-root .quick-setup-modal[data-quick-step="done"]', { timeout: 12000 });
    info = await modalInfo();
    assert.match(info.text, /My Email is connected to Gmail/);
    const saved = (await quickLinks()).email;
    assert.equal(saved.providerId, 'gmail');
    assert.equal(saved.signedIn, true, 'the automatic check marked the shortcut as signed in');
    assert.ok(Number(saved.signedInAt) > 0, 'the sign-in time is saved');
    await page.click('#modal-root [data-action="quick-done"]');
    await waitFor(modalHidden, 'dialog closes after Done', 5000);
    const dash2 = await waitTile((d) => tile(d, 'email').hint === 'Signed in to Gmail', 'dashboard shows Signed in to Gmail');
    assert.equal(tile(dash2, 'email').href, 'https://mail.google.com/');
    // Remove the test cookie again and put the shortcuts back to the Add state.
    await app.evaluate(async ({ session }) => {
      await session.fromPartition('persist:satrine').cookies.remove('https://mail.google.com/', 'SID');
    });
    const cleaned = await page.evaluate(() => window.satrine.quickCheckSignIn('gmail'));
    assert.equal(cleaned.checkable, true);
    assert.equal(cleaned.signedIn, false, 'without the cookie the check reports signed out');
    await page.evaluate(() => window.satrine.setSetting('quickLinks', {}));
    await waitFor(async () => Object.keys((await getState()).settings.quickLinks || {}).length === 0, 'the Gmail choice is removed after the step', 6000);
  });

  await app.close();
  await new Promise((resolve) => server.close(resolve));
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nQuick Shortcuts E2E: ${passed}/${results.length} steps passed.`);
  if (consoleErrors.length) console.log('Renderer console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  if (passed !== results.length) process.exitCode = 1;
}

run().catch(async (err) => {
  console.error('FAILED:', err && err.stack ? err.stack : err);
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  process.exit(1);
});
