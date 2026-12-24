// Phase 1 end-to-end check: "Restore last session" bar at start, tab search box, and vertical tabs.
// Runs against the development app (node test/phase1-tab-extras-e2e.mjs) or a packaged build with
// SATRINE_E2E_EXE. Uses a local test server only (no Internet needed).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-phase1-'));
const USER_DATA = path.join(TEST_ROOT, 'data');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.writeFileSync(path.join(USER_DATA, 'settings.json'), JSON.stringify({
  welcomeSeen: true, firstRunComplete: true, torEnabled: false, vpnEnabled: false, blockAds: false,
}));
fs.writeFileSync(path.join(USER_DATA, 'session.json'), JSON.stringify({
  version: 2, savedAt: Date.now(),
  tabs: [
    { url: 'https://example.com/', title: 'Example Domain', pinned: false, groupId: null },
    { url: 'https://example.org/', title: 'Example Org', pinned: false, groupId: null },
  ],
  groups: [],
}));

let fails = 0;
function check(ok, label) {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}

// Local pages for the tab search check.
const server = http.createServer((req, res) => {
  const name = req.url === '/alpha' ? 'Alpha Page' : 'Beta Page';
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>${name}</title><h1>${name}</h1>`);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;

async function getState(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return null;
    try { return await win.webContents.executeJavaScript('window.satrine.getState()'); } catch (_) { return null; }
  });
}

async function gotoViaAddressBar(page, url) {
  const input = page.locator('#address-input');
  await input.fill(url);
  await input.press('Enter');
}

const env = { ...process.env, SATRINE_USER_DATA: USER_DATA };
delete env.ELECTRON_RUN_AS_NODE;
delete env.SATRINE_E2E_EXE;
const opts = { cwd: ROOT, env, timeout: 60000 };
if (EXE) { opts.executablePath = EXE; opts.args = []; } else { opts.args = [ROOT]; }
const app = await electron.launch(opts);
try {
  const page = await app.firstWindow();
  await page.waitForSelector('#address-input', { timeout: 30000 });
  await sleep(1200);

  // 1. Restore last session bar at start.
  const restoreBar = page.locator('#session-restore-banner');
  let state = await getState(app);
  check(Boolean(state && state.lastSession && state.lastSession.count === 2), `state reports 2 tabs from the last session (${state && state.lastSession ? JSON.stringify(state.lastSession.count) : 'none'})`);
  const restoreVisible = await restoreBar.evaluate((el) => !el.hidden);
  check(restoreVisible === true, 'Restore last session bar is visible at start');
  const restoreText = restoreVisible ? await restoreBar.innerText() : '';
  check(/Restore last session\?/.test(restoreText) && /2 tabs were open when Satrine closed/.test(restoreText), `bar asks to restore and gives the count (${JSON.stringify(restoreText.replace(/\s+/g, ' ').slice(0, 80))})`);
  check(await restoreBar.locator('[data-action="session-restore"]').count() === 1 && await restoreBar.locator('[data-action="session-dismiss"]').count() === 1, 'bar has Restore last session and Start fresh buttons');
  await restoreBar.locator('[data-action="session-dismiss"]').click();
  await sleep(700);
  check(await restoreBar.evaluate((el) => el.hidden) === true, 'Start fresh hides the bar');
  state = await getState(app);
  check(Boolean(state && state.lastSession === null), 'after Start fresh the last session is cleared');

  // 2. Tab search box: open with the toolbar button, filter, and switch tabs.
  await gotoViaAddressBar(page, `${BASE}/alpha`);
  await sleep(1200);
  await page.click('#new-tab-button');
  await sleep(700);
  await gotoViaAddressBar(page, `${BASE}/beta`);
  await sleep(1200);
  state = await getState(app);
  const totalTabs = state.tabs.length;
  check(totalTabs === 2, `two tabs are open: Alpha and Beta (${totalTabs})`);
  await page.click('#tab-search-button');
  await sleep(400);
  const panel = page.locator('#tab-search');
  check(await panel.evaluate((el) => !el.hidden), 'the Search tabs button opens the tab search box');
  const input = page.locator('#tab-search-input');
  check(await input.count() === 1, 'the tab search box has a text field');
  await input.fill('alpha');
  await sleep(300);
  const items = await panel.locator('.tab-search-item').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' ')));
  check(items.length === 1 && /Alpha Page/.test(items[0]), `typing "alpha" leaves only the Alpha tab (${JSON.stringify(items)})`);
  await input.fill('beta');
  await sleep(300);
  const betaItems = await panel.locator('.tab-search-item').evaluateAll((els) => els.map((el) => el.innerText.replace(/\s+/g, ' ')));
  check(betaItems.length === 1 && /Beta Page/.test(betaItems[0]), 'typing "beta" leaves only the Beta tab');
  await input.fill('no-such-tab-xyz');
  await sleep(300);
  check(/No open tab matches/.test(await panel.locator('#tab-search-list').innerText()), 'a query with no match shows a plain message');
  await input.fill('alpha');
  await sleep(300);
  await input.press('Enter');
  await sleep(900);
  state = await getState(app);
  const active = state.tabs.find((t) => t.id === state.activeTabId);
  check(Boolean(active && /\/alpha$/.test(active.url)), `Enter on a search result switches to that tab (${active ? active.url : 'none'})`);
  check(await panel.evaluate((el) => el.hidden), 'picking a tab closes the tab search box');
  await page.click('#tab-search-button');
  await sleep(300);
  await page.locator('#tab-search-input').press('Escape');
  await sleep(300);
  check(await panel.evaluate((el) => el.hidden), 'Escape closes the tab search box');

  // 3. Vertical tabs: the setting moves the tab strip to the left and shifts the page area right.
  const horizontal = await page.evaluate(() => {
    const r = document.getElementById('tabs').getBoundingClientRect();
    const p = document.getElementById('page-slot').getBoundingClientRect();
    return { tabsTop: Math.round(r.top), tabsLeft: Math.round(r.left), tabsWidth: Math.round(r.width), tabsHeight: Math.round(r.height), pageLeft: Math.round(p.left) };
  });
  await page.evaluate(() => window.satrine.setSetting('verticalTabs', true));
  await sleep(700);
  const vertical = await page.evaluate(() => {
    const r = document.getElementById('tabs').getBoundingClientRect();
    const p = document.getElementById('page-slot').getBoundingClientRect();
    const body = document.body.classList.contains('vertical-tabs');
    const items = [...document.querySelectorAll('#tabs .tab')].map((el) => Math.round(el.getBoundingClientRect().left));
    return { body, tabsTop: Math.round(r.top), tabsLeft: Math.round(r.left), tabsWidth: Math.round(r.width), tabsHeight: Math.round(r.height), pageLeft: Math.round(p.left), items };
  });
  check(horizontal.tabsWidth > horizontal.tabsHeight, `tab strip is at the top by default (${horizontal.tabsWidth}x${horizontal.tabsHeight})`);
  check(vertical.body === true && vertical.tabsLeft <= 1 && vertical.tabsWidth === 220 && vertical.tabsHeight > 300, `vertical tabs put a 220 px strip on the left (${vertical.tabsWidth}x${vertical.tabsHeight} at x=${vertical.tabsLeft})`);
  check(vertical.pageLeft >= 219 && vertical.pageLeft > horizontal.pageLeft, `the page area moves right of the strip (page left ${horizontal.pageLeft} -> ${vertical.pageLeft})`);
  check(vertical.items.length === totalTabs && new Set(vertical.items).size === 1, 'every tab sits in the side strip in one column');
  state = await getState(app);
  check(Boolean(state && state.settings.verticalTabs === true), 'the Vertical tabs setting is saved');
  await page.evaluate(() => window.satrine.setSetting('verticalTabs', false));
  await sleep(700);
  const back = await page.evaluate(() => {
    const r = document.getElementById('tabs').getBoundingClientRect();
    return { body: document.body.classList.contains('vertical-tabs'), width: Math.round(r.width), height: Math.round(r.height) };
  });
  check(back.body === false && back.width > back.height, 'turning Vertical tabs off puts the tab strip back at the top');

  // 4. Tab sleep setting exists and is saved as a boolean.
  await page.evaluate(() => window.satrine.setSetting('tabSleepEnabled', true));
  await sleep(500);
  state = await getState(app);
  check(Boolean(state && state.settings.tabSleepEnabled === true), 'the Sleep tabs after 1 hour setting is saved');
  await page.evaluate(() => window.satrine.setSetting('tabSleepEnabled', false));
  await sleep(400);

  console.log(`\n${fails ? 'FAILED' : 'ALL'} ${fails ? `${fails} CHECK(S) FAILED` : 'PHASE 1 TAB EXTRAS CHECKS PASSED'}`);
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
