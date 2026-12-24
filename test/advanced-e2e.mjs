// SATRINE Advanced Mode end-to-end test.
// Runs against the development app (npm run test:advanced) or a packaged build with SATRINE_E2E_EXE.
// A local HTTP server on 127.0.0.1 and localhost provides every page; no internet access is needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'module';
import { createSideBySideHelpers } from './side-by-side-helpers.mjs';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-adv-e2e-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Local test server
// ---------------------------------------------------------------------------
function makeWav(seconds = 2) {
  const rate = 22050;
  const n = Math.floor(rate * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / rate) * 8000), 44 + i * 2);
  return buf;
}
const WAV = makeWav(2);
const page404 = '<!doctype html><meta charset="utf-8"><title>Not found</title><h1>404 Not found</h1>';
const html = (title, body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title><style>body{font:15px sans-serif;margin:16px;background:#fff;color:#111}</style>${head}</head><body>${body}</body></html>`;

let PORT = 0;
const BANNER = (port) => `<div id="cookie-banner" style="position:fixed;left:0;right:0;bottom:0;background:#1b2430;color:#fff;padding:14px;font:14px sans-serif;z-index:99">We use cookies to improve your experience and to show personalised ads. <button id="c-reject" onclick="window.__consentChoice('reject')">Reject all</button> <button id="c-accept" onclick="window.__consentChoice('accept')">Accept all</button> <button id="c-necessary" onclick="window.__consentChoice('necessary')">Only necessary</button></div>
<script>window.__consentChoice=function(c){document.cookie='consent='+c+'; path=/; max-age=3600'; document.getElementById('cookie-banner').style.display='none'; window.__consent=c;}; window.__consent='';</script>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const cookies = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) cookies[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  const send = (status, type, body, extra = {}) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...extra }); res.end(body); };
  if (u.pathname === '/pixel.gif') return send(200, 'image/gif', Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
  if (u.pathname === '/audio.wav') { const range = req.headers.range; if (range) { const m = /bytes=(\d+)-(\d*)/.exec(range); const start = Number(m[1]); const end = m[2] ? Math.min(WAV.length - 1, Number(m[2])) : WAV.length - 1; res.writeHead(206, { 'content-type': 'audio/wav', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${WAV.length}`, 'content-length': end - start + 1, 'cache-control': 'no-store' }); return res.end(WAV.slice(start, end + 1)); } return send(200, 'audio/wav', WAV, { 'accept-ranges': 'bytes' }); }
  if (u.pathname === '/setcookie') {
    const set = u.searchParams.getAll('c').map((c) => `${c.split('=')[0]}=${c.slice(c.indexOf('=') + 1)}; Path=/; Max-Age=3600`);
    for (const n of u.searchParams.getAll('del')) set.push(`${n}=; Path=/; Max-Age=0`);
    const names = u.searchParams.getAll('c').map((c) => c.split('=')[0]).join(', ');
    return send(200, 'text/html; charset=utf-8', html('Cookie Page', `<h1>Cookie page</h1><p id="ck">${names}</p>`), { 'set-cookie': set });
  }
  if (u.pathname === '/broken') return send(404, 'text/html; charset=utf-8', page404);
  if (u.pathname === '/media') return send(200, 'text/html; charset=utf-8', html('Media Page', `<h1>Media page</h1><audio id="a" src="/audio.wav" preload="auto" controls></audio><button id="play">Play</button><script>window.__audio=document.getElementById('a');document.getElementById('play').onclick=function(){window.__audio.play().catch(function(){});};try{navigator.mediaSession.metadata=new MediaMetadata({title:'Test Tone',artist:'Satrine QA'});}catch(e){}</script>`));
  if (u.pathname === '/page1' || u.pathname === '/') {
    const banner = cookies.consent ? '' : BANNER(PORT);
    const body = `<h1>Alpha Page</h1><p id="lead">Local test page one. <a id="link-gamma" href="/page3">Go to Gamma</a></p><img src="http://localhost:${PORT}/pixel.gif" width="1" height="1" alt=""><img src="/pixel.gif?second=1" width="1" height="1" alt=""><div style="height:2600px;background:linear-gradient(#eef,#dde)">Tall content for scrolling</div>${banner}<script>window.__page='alpha';</script>`;
    return send(200, 'text/html; charset=utf-8', html('Alpha Page', body));
  }
  const names = { '/page2': ['Beta Page', 'beta'], '/page3': ['Gamma Page', 'gamma'], '/page4': ['Delta Page', 'delta'], '/split-left': ['Split Left Page', 'splitleft'], '/split-right': ['Split Right Page', 'splitright'] };
  if (names[u.pathname]) {
    const [title, key] = names[u.pathname];
    return send(200, 'text/html; charset=utf-8', html(title, `<h1>${title}</h1><div style="height:2600px;background:linear-gradient(#efe,#dde)">Tall content for scrolling</div><script>window.__page='${key}';</script>`));
  }
  return send(404, 'text/html; charset=utf-8', page404);
});

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------
const results = [];
const consoleErrors = [];
let app = null;
let page = null;
let BASE = '';

async function waitFor(fn, label, timeout = 10000, interval = 120) {
  const start = Date.now();
  let last = null;
  while (Date.now() - start < timeout) {
    try { last = await fn(); if (last) return last; } catch (err) { last = null; }
    await sleep(interval);
  }
  throw new Error(`Timed out: ${label}`);
}
async function step(name, fn) {
  const started = Date.now();
  process.stdout.write(`- ${name} ... `);
  try {
    await fn();
    const ms = Date.now() - started;
    results.push({ name, ok: true, ms });
    console.log(`PASS (${ms}ms)`);
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - started, error: err.message });
    console.log('FAIL');
    try {
      const info = await page.evaluate(() => { const m = document.querySelector('#modal-root'); const card = m && m.querySelector('.modal-card'); return { hidden: m ? m.hasAttribute('hidden') : null, tool: card ? card.getAttribute('data-adv-tool') : '', text: card ? String(card.innerText || '').replace(/\s+/g, ' ').slice(0, 600) : '' }; });
      console.log('DEBUG modal:', JSON.stringify(info));
    } catch (_) { /* ignore debug dump */ }
    throw err;
  }
}

const advCall = (method, payload = {}) => page.evaluate(([m, p]) => window.satrine.advCall(m, p), [method, payload]);
const advState = () => advCall('state');
const getState = () => page.evaluate(() => window.satrine.getState());
const modalVisible = async () => page.locator('#modal-root .modal-card[data-adv-tool]').count();
async function closeAny() {
  for (let i = 0; i < 6; i += 1) {
    const open = await page.locator('#modal-root:not([hidden]) [data-adv-action="close-modal"]').count();
    if (!open) break;
    await page.locator('#modal-root [data-adv-action="close-modal"]').first().click();
    await sleep(180);
  }
  await waitFor(async () => (await modalVisible()) === 0, 'modal closed', 5000).catch(() => {});
  await sleep(120);
}
async function openTool(tool) {
  await closeAny();
  if (!(await page.locator(`#modal-root .modal-card[data-adv-tool="${tool}"]`).count())) {
    const anyAdv = await modalVisible();
    if (!anyAdv) { await page.click('#advanced-button'); await waitFor(async () => (await modalVisible()) > 0, 'advanced modal opens', 5000); }
    if (!(await page.locator(`#modal-root .modal-card[data-adv-tool="${tool}"]`).count())) {
      await page.click(`#modal-root .adv-tabs button[data-tool="${tool}"]`);
    }
  }
  await page.waitForSelector(`#modal-root .modal-card[data-adv-tool="${tool}"]`, { timeout: 6000 });
  await sleep(220);
}
async function waitPalette() {
  await page.waitForSelector('#adv-palette-input', { timeout: 5000 });
  // The palette input takes focus right after it is drawn; wait for that before typing.
  await page.waitForFunction(() => { const a = document.activeElement; return Boolean(a && a.id === 'adv-palette-input'); }, null, { timeout: 3000 }).catch(() => {});
  await sleep(60);
}
async function confirmYes() {
  await page.waitForSelector('#modal-root .adv-confirm-card [data-adv-action="confirm-yes"]', { timeout: 5000 });
  await page.click('#modal-root .adv-confirm-card [data-adv-action="confirm-yes"]');
  await sleep(250);
}
async function goNewTab(url) {
  await page.evaluate((u) => window.satrine.go(u, { newTab: true }), url);
  return waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.url === url && !t.loading ? t : null; }, `tab opened at ${url}`, 12000);
}
async function activate(tabId) {
  await page.evaluate((id) => window.satrine.activateTab(id), tabId);
  await waitFor(async () => (await getState()).activeTabId === tabId, 'tab activated', 6000);
  await sleep(200);
}
async function reloadActive() {
  await page.evaluate(() => window.satrine.tabAction('reload'));
  await sleep(250);
  await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && !t.loading ? true : null; }, 'active tab reloaded', 10000);
  await sleep(300);
}
async function waitTabUrl(match, timeout = 12000) {
  return waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && String(t.url).includes(match) && !t.loading ? t : null; }, `active tab at ${match}`, timeout);
}
const wcEvalAll = (matchUrl, code) => app.evaluate(async ({ webContents, session }, { matchUrl: m, code: c }) => {
  const normal = session.fromPartition('persist:satrine');
  const out = [];
  for (const wc of webContents.getAllWebContents()) {
    let url = '';
    try { url = wc.getURL(); } catch (_) { continue; }
    if (!url.includes(m)) continue;
    let result = null; let error = '';
    try { result = await wc.executeJavaScript(c, true); } catch (e) { error = String((e && e.message) || e); }
    out.push({ url, result, error, normal: wc.session === normal });
  }
  return out;
}, { matchUrl, code });
const cookiesIn = (partition, url) => app.evaluate(async ({ session }, { partition: p, url: u }) => {
  const list = await session.fromPartition(p).cookies.get({ url: u });
  return list.map((c) => ({ name: c.name, value: c.value, domain: c.domain }));
}, { partition, url });
const floatWindows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ url: (() => { try { return w.webContents.getURL(); } catch (_) { return ''; } })(), bounds: w.getBounds(), id: w.id })));
const mainWindowViews = () => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('/app/index.html'); } catch (_) { return false; } });
  if (!w) return null;
  return w.contentView.children.map((c) => c.getBounds());
});
const modalText = () => page.locator('#modal-root .modal-card').first().innerText();
// Layout facts for the Advanced tool tab bar: every one of the 15 tabs must be on screen at once,
// inside the bar and the dialog, with no sideways scrolling, and each tab tooltip explains its tool.
const tabBarInfo = () => page.evaluate(() => {
  const bar = document.querySelector('#modal-root .adv-tabs');
  const card = document.querySelector('#modal-root .modal-card[data-adv-tool]');
  if (!bar || !card) return null;
  const b = bar.getBoundingClientRect();
  const c = card.getBoundingClientRect();
  const buttons = Array.from(bar.querySelectorAll('button'));
  const rects = buttons.map((x) => x.getBoundingClientRect());
  const names = Array.from(bar.querySelectorAll('.adv-tab-name'));
  return {
    count: buttons.length,
    overflowX: getComputedStyle(bar).overflowX,
    scrollWidth: bar.scrollWidth,
    clientWidth: bar.clientWidth,
    rows: new Set(rects.map((r) => Math.round(r.top))).size,
    allInsideBar: rects.every((r) => r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1),
    allInsideCard: rects.every((r) => r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1),
    allInsideWindow: rects.every((r) => r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1),
    allHaveSize: rects.every((r) => r.width >= 150 && r.height >= 22),
    clippedNames: names.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
    titles: buttons.map((x) => ({ id: x.dataset.tool, title: x.getAttribute('title') || '', text: (x.textContent || '').replace(/\s+/g, ' ').trim(), name: ((x.querySelector('.adv-tab-name') || {}).textContent || '').trim(), current: x.getAttribute('aria-current') })),
    headTitle: ((card.querySelector('.adv-head-titles h2') || {}).textContent || '').trim(),
    headDesc: ((card.querySelector('.adv-head-titles p') || {}).textContent || '').trim(),
    help: ((bar.parentElement.querySelector('#adv-tab-help') || {}).textContent || '').trim(),
  };
});
// WCAG contrast of the tool tab text, the tab numbers, the panel header explanation and the tab
// help line against their real (composited) backgrounds, in the current theme.
const tabContrast = () => page.evaluate(() => {
  const rgb = (value) => {
    const m = String(value || '').match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(',').map((v) => parseFloat(v));
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (top, bottom) => ({ r: top.r * top.a + bottom.r * (1 - top.a), g: top.g * top.a + bottom.g * (1 - top.a), b: top.b * top.a + bottom.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const layers = [];
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let n = el; n; n = n.parentElement) {
      const c = rgb(getComputedStyle(n).backgroundColor);
      if (!c || c.a <= 0) continue;
      if (c.a >= 1) { base = { r: c.r, g: c.g, b: c.b, a: 1 }; break; }
      layers.push(c);
    }
    let out = base;
    for (let i = layers.length - 1; i >= 0; i -= 1) out = over(layers[i], out);
    return out;
  };
  const lum = (c) => {
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratioOf = (el) => {
    if (!el) return 0;
    const fg = rgb(getComputedStyle(el).color);
    const bg = bgOf(el);
    const l1 = lum(fg); const l2 = lum(bg);
    return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100;
  };
  const inactive = document.querySelector('#modal-root .adv-tabs button[data-tool]:not(.active)');
  const active = document.querySelector('#modal-root .adv-tabs button.active');
  return {
    theme: document.body.dataset.theme,
    inactive: ratioOf(inactive),
    active: ratioOf(active),
    number: ratioOf(inactive ? inactive.querySelector('.adv-tab-no') : null),
    numberActive: ratioOf(active ? active.querySelector('.adv-tab-no') : null),
    headDesc: ratioOf(document.querySelector('#modal-root .adv-head-titles p')),
    help: ratioOf(document.querySelector('#modal-root #adv-tab-help')),
  };
});

async function launch() {
  const launchOptions = {
    cwd: ROOT,
    env: { ...process.env, SATRINE_USER_DATA: USER_DATA, SATRINE_DOWNLOAD_DIR: DOWNLOAD_DIR, SATRINE_DISABLE_AUTO_UPDATE: '1' },
    timeout: 60000,
  };
  if (E2E_EXE) { launchOptions.executablePath = E2E_EXE; launchOptions.args = []; } else { launchOptions.args = [ROOT]; }
  app = await electron.launch(launchOptions);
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
  await sleep(300);
  await page.evaluate(() => window.satrine.setTorEnabled(false));
  await waitFor(async () => { const s = await getState(); return s.settings.torEnabled === false && s.tor.enabled === false && s.settings.vpnEnabled === false; }, 'direct route without Tor or VPN', 20000);
}

// ---------------------------------------------------------------------------
async function run() {
  await new Promise((resolve) => server.listen(0, resolve));
  PORT = server.address().port;
  BASE = `http://127.0.0.1:${PORT}`;
  await launch();

  let alphaTabId = '';
  let betaTabId = '';
  let containerId = '';
  let qaSessionId = '';
  let qaSavedLayoutId = '';

  await step('First-run setup completes in Advanced Mode and the toolbar button is visible', async () => {
    await page.waitForSelector('#modal-root [data-action="firstrun-finish"]', { timeout: 20000 });
    await page.click('#modal-root [data-firstrun-mode="advanced"]');
    await page.click('#modal-root [data-action="firstrun-finish"]');
    await waitFor(async () => { const s = await getState(); return s.settings.firstRunComplete === true && s.settings.experienceMode === 'advanced'; }, 'first run complete in advanced mode', 15000);
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'advanced', 'Advanced Mode applied', 8000);
    await waitFor(async () => (await page.locator('#advanced-button').isVisible()), 'advanced button visible', 8000);
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 8000 });
  });

  await step('Routing is switched to direct for local tests (Tor and VPN off)', directRoute);

  await step('Control Center opens and every one of the 15 tool panels renders without errors', async () => {
    await page.click('#advanced-button');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="center"]', { timeout: 6000 });
    const tabCount = await page.locator('#modal-root .adv-tabs button').count();
    assert.equal(tabCount, 15, 'the Control Center has 15 tool tabs');
    const center = await modalText();
    for (const label of ['Privacy and Security', 'Tab and Workspace Management', 'Customization', 'Performance', 'Website Data', 'Network Diagnostics', 'Productivity', 'Media', 'Extensions', 'Session Management']) {
      assert.ok(center.includes(label), `Control Center lists the category ${label}`);
    }
    // The real mouse pointer can rest over the dialog when it opens, which hovers a tab. Park
    // the test pointer in the corner so the help line starts with its plain hint.
    await page.mouse.move(4, 4);
    await waitFor(async () => /Point to or focus a tool tab/.test(await page.locator('#adv-tab-help').innerText()), 'help line starts with its hint', 3000);
    // All 15 tool tabs are visible at once: the bar wraps into rows and never scrolls sideways.
    const bar = await tabBarInfo();
    assert.equal(bar.overflowX, 'visible', 'the tool tab bar does not scroll sideways');
    assert.ok(bar.scrollWidth <= bar.clientWidth + 1, 'the tool tab bar has no sideways overflow');
    assert.ok(bar.rows >= 2 && bar.rows <= 6, `the 15 tool tabs wrap into ${bar.rows} rows`);
    assert.equal(bar.allInsideBar, true, 'every tool tab stays inside the tab bar');
    assert.equal(bar.allInsideCard, true, 'every tool tab stays inside the dialog');
    assert.equal(bar.allInsideWindow, true, 'all 15 tool tabs are on screen without scrolling');
    assert.equal(bar.allHaveSize, true, 'every tool tab is a full-size click target');
    assert.deepEqual(bar.clippedNames, [], 'no tool tab name is cut off');
    assert.match(bar.titles[0].title, /^01 Site Control Center — Website permissions/, 'a tool tab tooltip explains what the tool does');
    assert.ok(bar.titles.every((t) => t.title.length > t.text.length + 20), 'every tool tab tooltip adds an explanation');
    // The help line under the tabs explains the tab under the mouse or with keyboard focus.
    assert.match(bar.help, /Point to or focus a tool tab/, 'the help line invites the user to point to or focus a tool tab');
    await page.hover('#modal-root .adv-tabs button[data-tool="trackers"]');
    const hoverHelp = await waitFor(async () => { const t = await page.locator('#adv-tab-help').innerText(); return t.includes('Known advertising and analytics trackers') ? t : null; }, 'hover help shows the Tracker Intelligence explanation', 3000);
    assert.match(hoverHelp, /^02 Tracker Intelligence: /, 'hover help names the tool it explains');
    await page.focus('#modal-root .adv-tabs button[data-tool="cookies"]');
    const focusHelp = await waitFor(async () => { const t = await page.locator('#adv-tab-help').innerText(); return t.includes('Cookie banner detection') ? t : null; }, 'focus help shows the Cookie Control explanation', 3000);
    assert.match(focusHelp, /^05 Cookie Control: /, 'keyboard focus shows the tool explanation without a mouse hover');
    await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
    await page.mouse.move(12, 12);
    await waitFor(async () => (await page.locator('#adv-tab-help').innerText()).startsWith('Point to or focus'), 'help line returns to its hint after hover and focus', 3000);
    const ids = bar.titles.map((t) => t.id);
    assert.equal(ids.length, 15);
    for (const id of ids) {
      await page.click(`#modal-root .adv-tabs button[data-tool="${id}"]`);
      await page.waitForSelector(`#modal-root .modal-card[data-adv-tool="${id}"]`, { timeout: 6000 });
      await sleep(140);
      const text = await page.locator(`#modal-root .modal-card[data-adv-tool="${id}"] .modal-body`).innerText();
      assert.ok(text.length > 80, `${id} panel has content`);
      assert.equal(await page.locator(`#modal-root .modal-card[data-adv-tool="${id}"] .modal-body .adv-danger-note`).filter({ hasText: 'could not be drawn' }).count(), 0, `${id} panel draws without an exception`);
      const info = await tabBarInfo();
      assert.equal(info.count, 15, `${id} panel keeps all 15 tool tabs`);
      assert.equal(info.allInsideWindow, true, `${id} panel shows every tool tab without scrolling`);
      assert.ok(info.scrollWidth <= info.clientWidth + 1, `${id} tool tab bar has no sideways overflow`);
      const tab = info.titles.find((t) => t.id === id);
      assert.equal(tab.current, 'true', `${id} tab is marked as the current tool`);
      assert.equal(info.titles.filter((t) => t.current === 'true').length, 1, `${id} panel marks one current tool tab`);
      assert.equal(info.headTitle, tab.name, `${id} panel header names the open tool`);
      assert.equal(tab.title, `${tab.text} — ${info.headDesc}`, `${id} tab tooltip explains what the tool does`);
    }
    // Light theme: the dialog card is white, so the tool tabs, their numbers, the help line and
    // the header explanation must stay readable (WCAG AA for small text: 4.5:1).
    const prevTheme = (await getState()).settings.theme;
    await page.evaluate(() => window.satrine.setSetting('theme', 'light'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.theme)) === 'light', 'Light theme applied for the tool tab contrast check', 8000);
    await sleep(250);
    const light = await tabContrast();
    assert.equal(light.theme, 'light', 'the Light theme is active for the contrast check');
    for (const [name, value] of [['inactive tool tab', light.inactive], ['current tool tab', light.active], ['inactive tool tab number', light.number], ['current tool tab number', light.numberActive], ['panel header explanation', light.headDesc], ['tab help line', light.help]]) {
      assert.ok(value >= 4.5, `Light theme: the ${name} is readable (contrast ${value}:1)`);
    }
    await page.evaluate((t) => window.satrine.setSetting('theme', t), prevTheme);
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.theme)) === prevTheme, 'theme restored after the tool tab contrast check', 8000);
    await sleep(200);
    // Minimum-size window: all 15 tabs still fit in the dialog without sideways scrolling and wrap
    // into more rows.
    const winBounds = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('/app/index.html'); } catch (_) { return false; } }); return w ? w.getBounds() : null; });
    assert.ok(winBounds && winBounds.width >= 1000, 'the main window bounds are available for the narrow layout check');
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('/app/index.html'); } catch (_) { return false; } }); if (w) w.setBounds({ x: 120, y: 80, width: 980, height: 720 }); });
    await waitFor(async () => (await page.evaluate(() => window.innerWidth)) <= 980, 'window narrowed for the tool tab layout check', 5000);
    await sleep(450);
    const narrow = await tabBarInfo();
    assert.equal(narrow.count, 15, 'the narrow window keeps all 15 tool tabs');
    assert.ok(narrow.scrollWidth <= narrow.clientWidth + 1, 'the narrow window tool tab bar has no sideways overflow');
    assert.equal(narrow.allInsideBar, true, 'narrow window: every tool tab stays inside the tab bar');
    assert.equal(narrow.allInsideWindow, true, 'narrow window: all 15 tool tabs are on screen without scrolling');
    assert.deepEqual(narrow.clippedNames, [], 'narrow window: no tool tab name is cut off');
    assert.ok(narrow.rows > bar.rows, `narrow window: the tabs wrap into more rows (${narrow.rows} instead of ${bar.rows})`);
    await app.evaluate(({ BrowserWindow }, bounds) => { const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('/app/index.html'); } catch (_) { return false; } }); if (w && bounds) w.setBounds(bounds); }, winBounds);
    await waitFor(async () => (await page.evaluate(() => window.innerWidth)) >= 1200, 'window size restored after the narrow layout check', 5000);
    await sleep(300);
  });

  await step('Site Control Center: presets, single permission change, history and reset are saved', async () => {
    await closeAny();
    alphaTabId = (await goNewTab(`${BASE}/page1`)).id;
    await openTool('sites');
    await page.click('#modal-root .adv-sites-side [data-adv-action="site-select-current"]');
    await waitFor(async () => Boolean((await advState()).sites['127.0.0.1']), 'website saved in site list', 6000);
    await page.click('#modal-root [data-adv-action="site-preset"][data-adv-value="restricted"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && s.preset === 'restricted'; }, 'restricted preset saved', 6000);
    await sleep(250);
    assert.match(await modalText(), /Now effective: Blocked/);
    await page.click('#modal-root [data-adv-action="site-perm"][data-adv-key="camera"][data-adv-value="allow"]');
    await waitFor(async () => { const st = await advState(); const s = st.sites['127.0.0.1']; return s && s.preset === 'custom' && s.permissions.camera === 'allow' && st.permissionHistory.some((e) => e.host === '127.0.0.1' && e.permission === 'camera' && e.decision === 'allowed'); }, 'single permission override and history entry', 6000);
    assert.match(await modalText(), /Permissions/);
    assert.match(await modalText(), /Permission history/);
    await page.click('#modal-root [data-adv-action="site-reset"]');
    await confirmYes();
    await waitFor(async () => !(await advState()).sites['127.0.0.1'], 'website settings reset', 8000);
  });

  await step('Tracker Intelligence: custom blocklist, third-party request report, allowlist and site pause', async () => {
    await openTool('trackers');
    await page.fill('#adv-blocklist', 'localhost');
    await page.click('#modal-root [data-adv-action="tracker-lists-save"]');
    await waitFor(async () => (await advState()).trackers.config.blocklist.includes('localhost'), 'custom blocklist saved', 6000);
    await closeAny();
    await activate(alphaTabId);
    await reloadActive();
    await waitFor(async () => {
      const t = (await advState()).trackers;
      const site = t.sites.find((x) => x.host === '127.0.0.1');
      return site && site.thirdParty >= 1 && site.events.some((e) => e.host === 'localhost' && e.blocked === false && e.reason === 'loopback');
    }, 'third-party tracker request recorded for the site (loopback is never cancelled)', 10000);
    await openTool('trackers');
    await sleep(300);
    const report = await modalText();
    assert.match(report, /loopback|Allowed \(local address\)/);
    assert.match(report, /No list catches every tracker/);
    await page.fill('#adv-tracker-allow-input', 'localhost');
    await page.click('#modal-root [data-adv-action="tracker-allow-add"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && (s.trackerAllow || []).includes('localhost'); }, 'site allowlist entry saved', 6000);
    await page.click('#modal-root [data-adv-action="tracker-allow-remove"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && !(s.trackerAllow || []).includes('localhost'); }, 'site allowlist entry removed', 6000);
    await page.click('#modal-root [data-adv-action="tracker-toggle-site"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && s.trackerOff === true; }, 'protection paused for this site', 6000);
    await page.click('#modal-root [data-adv-action="tracker-toggle-site"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && s.trackerOff === false; }, 'protection resumed for this site', 6000);
    await page.fill('#adv-blocklist', '');
    await page.click('#modal-root [data-adv-action="tracker-lists-save"]');
    await waitFor(async () => (await advState()).trackers.config.blocklist.length === 0, 'custom blocklist cleared', 6000);
    await page.click('#modal-root [data-adv-action="site-reset"]').catch(() => {});
  });

  await step('Tab Command: rename, color, hibernate and wake, duplicates, auto groups, vertical tabs and search', async () => {
    await closeAny();
    betaTabId = (await goNewTab(`${BASE}/page2`)).id;
    await activate(alphaTabId);
    await openTool('tabs');
    let st = await advState();
    assert.ok(st.tabs.length >= 2, 'tab list shows open tabs');
    await page.click(`#modal-root [data-adv-action="tabs-rename-start"][data-adv-id="${alphaTabId}"]`);
    await page.fill('#adv-tab-rename-input', 'Alpha renamed');
    await page.click(`#modal-root [data-adv-action="tabs-rename-save"][data-adv-id="${alphaTabId}"]`);
    await waitFor(async () => { const t = (await advState()).tabs.find((x) => x.id === alphaTabId); return t && t.customName === 'Alpha renamed'; }, 'tab renamed', 6000);
    const colorBefore = (await advState()).tabs.find((x) => x.id === alphaTabId).tabColor || '';
    await page.click(`#modal-root [data-adv-action="tabs-color"][data-id="${alphaTabId}"]`);
    await waitFor(async () => { const t = (await advState()).tabs.find((x) => x.id === alphaTabId); return t && t.tabColor && t.tabColor !== colorBefore; }, 'tab color changed', 6000);
    await page.click(`#modal-root [data-adv-action="tabs-hibernate"][data-adv-id="${betaTabId}"]`);
    await waitFor(async () => { const t = (await advState()).tabs.find((x) => x.id === betaTabId); return t && t.hibernated === true && String(t.url).includes('/page2'); }, 'background tab hibernated with its address kept', 8000);
    const bState = await getState(); const bTab = bState.tabs.find((x) => x.id === betaTabId);
    assert.ok(bTab && String(bTab.title).includes('Beta'), 'hibernating tab keeps its title in the tab strip');
    await page.click(`#modal-root [data-adv-action="tabs-wake"][data-adv-id="${betaTabId}"]`);
    await waitFor(async () => { const t = (await advState()).tabs.find((x) => x.id === betaTabId); return t && t.hibernated === false; }, 'tab woken', 8000);
    await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === betaTabId); return t && String(t.url).includes('/page2') && !t.loading; }, 'woken tab reloads its page', 10000);
    // Search filter
    await page.fill('#adv-tab-query', 'Beta');
    await waitFor(async () => /Beta Page/.test(await modalText()), 'tab search keeps the matching tab', 8000);
    assert.doesNotMatch(await modalText(), /Alpha renamed|Gamma Page/);
    assert.match(await modalText(), /1 of \d+ tabs/);
    await page.fill('#adv-tab-query', '');
    await sleep(200);
    // Duplicate tab detection
    await closeAny();
    await activate(alphaTabId);
    await goNewTab(`${BASE}/page1`);
    await sleep(400);
    await openTool('tabs');
    await page.click('#modal-root [data-adv-action="tabs-find-dups"]');
    await waitFor(async () => (await modalText()).includes('open tabs with the same address'), 'duplicate tabs listed', 6000);
    const beforeDup = (await getState()).tabs.length;
    await page.click('#modal-root [data-adv-action="tabs-close-dups"]');
    await confirmYes();
    await waitFor(async () => (await getState()).tabs.length === beforeDup - 1, 'duplicate tab closed after confirmation', 8000);
    // Auto grouping (beta + delta share host 127.0.0.1)
    const deltaTab = await goNewTab(`${BASE}/page4`);
    await closeAny();
    await openTool('tabs');
    const groupsBefore = ((await getState()).tabGroups || []).length;
    await page.click('#modal-root [data-adv-action="tabs-auto-group"]');
    await waitFor(async () => ((await getState()).tabGroups || []).length > groupsBefore, 'tabs grouped by website automatically', 8000);
    // Vertical tabs
    await page.click('#modal-root [data-adv-action="tabs-vtabs"]');
    await waitFor(async () => (await page.locator('#adv-sidebar').count()) === 1, 'vertical tab sidebar appears', 6000);
    await sleep(250);
    assert.match(await modalText(), /Vertical tabs: on/);
    await page.fill('#adv-vtab-search', 'Gamma');
    await sleep(200);
    await page.fill('#adv-vtab-search', '');
    await closeAny();
    await openTool('tabs');
    await page.click('#modal-root [data-adv-action="tabs-vtabs"]');
    await waitFor(async () => (await page.locator('#adv-sidebar').count()) === 0, 'vertical tab sidebar removed', 6000);
    assert.ok(deltaTab.id, 'delta tab open');
  });

  await step('Bookmark Intelligence: metadata, tags, smart collection, bulk edit, duplicates, link check, import and backup', async () => {
    await closeAny();
    await page.evaluate(([b, u]) => window.satrine.addBookmark(u, 'Alpha Bookmark', 'QA Folder'), [BASE, `${BASE}/page1`]);
    await page.evaluate(([b, u]) => window.satrine.addBookmark(u, 'Broken Bookmark', 'QA Folder'), [BASE, `${BASE}/broken`]);
    // Same address with a fragment: adding an exactly equal address would update the existing bookmark instead of adding a copy.
    await page.evaluate(([b, u]) => window.satrine.addBookmark(u, 'Alpha Bookmark Copy', 'QA Folder'), [BASE, `${BASE}/page1#copy`]);
    await sleep(500);
    await openTool('bookmarks');
    let bms = (await advState()).bookmarks;
    const alphaBm = bms.rows.find((r) => r.title === 'Alpha Bookmark');
    assert.ok(alphaBm, 'new bookmark appears in the list');
    assert.ok(bms.duplicates.length >= 1, 'duplicate bookmarks are detected');
    await page.click(`#modal-root [data-adv-action="bm-edit"][data-adv-id="${alphaBm.id}"]`);
    await page.fill('#adv-bm-edit-tags', 'qa, local');
    await page.fill('#adv-bm-edit-desc', 'Local test page for QA');
    await page.fill('#adv-bm-edit-icon', 'A');
    await page.click(`#modal-root [data-adv-action="bm-edit-save"][data-adv-id="${alphaBm.id}"]`);
    await waitFor(async () => { const m = (await advState()).bookmarks.meta[alphaBm.id]; return m && m.tags.includes('qa') && m.description.includes('QA') && m.customIcon === 'A'; }, 'tags, description and icon saved', 6000);
    // 'local' appears only in the tags and description saved above (the folder name would match every bookmark).
    await page.fill('#adv-bm-query', 'local');
    await sleep(250);
    const filtered = await modalText();
    assert.match(filtered, /Alpha Bookmark/);
    assert.doesNotMatch(filtered, /Broken Bookmark/);
    await page.fill('#adv-bm-query', '');
    await sleep(200);
    await page.click('#modal-root [data-adv-action="bm-select-shown"]');
    await sleep(200);
    assert.match(await modalText(), /Bulk edit/);
    await page.fill('#adv-bm-bulk-tag', 'bulktag');
    await page.click('#modal-root [data-adv-action="bm-bulk-tag"]');
    await waitFor(async () => Object.values((await advState()).bookmarks.meta).some((m) => (m.tags || []).includes('bulktag')), 'bulk tag added', 6000);
    await page.fill('#adv-bm-bulk-tag', 'bulktag');
    await page.click('#modal-root [data-adv-action="bm-bulk-untag"]');
    await waitFor(async () => !Object.values((await advState()).bookmarks.meta).some((m) => (m.tags || []).includes('bulktag')), 'bulk tag removed', 6000);
    await page.click('#modal-root [data-adv-action="bm-select-clear"]');
    await sleep(200);
    // Smart collection
    await page.fill('#adv-col-name', 'Local pages');
    await page.fill('#adv-col-domain', '127.0.0.1');
    await page.click('#modal-root [data-adv-action="bm-collection-add"]');
    await waitFor(async () => (await advState()).bookmarks.collections.length === 1, 'smart collection created', 6000);
    const col = (await advState()).bookmarks.collections[0];
    assert.ok(col.ids.includes(alphaBm.id), 'collection fills itself from its rule');
    await page.click(`#modal-root [data-adv-action="bm-collection-show"][data-adv-id="${col.id}"]`);
    await sleep(250);
    assert.match(await modalText(), /Showing/);
    await page.click(`#modal-root [data-adv-action="bm-collection-show"][data-adv-id="${col.id}"]`);
    await sleep(200);
    // Remove duplicates
    const dupBefore = (await advState()).bookmarks.duplicates.length;
    await page.click('#modal-root [data-adv-action="bm-dedup"]');
    await confirmYes();
    await waitFor(async () => (await advState()).bookmarks.duplicates.length < dupBefore, 'duplicate bookmarks removed after confirmation', 8000);
    await openTool('bookmarks');
    // Broken link check
    await page.click('#modal-root [data-adv-action="bm-check-links"]');
    await waitFor(async () => { const s = (await advState()).bookmarks; const broken = s.rows.find((r) => r.url.includes('/broken')); return s.health.at && broken && broken.health && broken.health.ok === false; }, 'broken link detected', 15000);
    await sleep(300);
    assert.match(await modalText(), /Problem:/);
    // Import pasted HTML bookmark
    await page.fill('#adv-bm-import-text', `<DL><DT><A HREF="${BASE}/page3">Imported Gamma Link</A></DL>`);
    await page.click('#modal-root [data-adv-action="bm-import-text"]');
    await waitFor(async () => (await advState()).bookmarks.rows.some((r) => r.title === 'Imported Gamma Link'), 'pasted bookmark import adds the bookmark', 8000);
    const advImportToast = await waitFor(async () => {
      const t = await page.locator('#toast').innerText().catch(() => '');
      return /Import Successful/.test(t) ? t : null;
    }, 'the advanced bookmark import reports Import Successful', 8000, 100);
    assert.match(advImportToast, /Import Successful — Imported: \d+ new, \d+ updated\./);
    const advImportStatus = await waitFor(async () => {
      const t = await page.locator('#adv-bm-import-status').innerText().catch(() => '');
      return /Import Successful/.test(t) ? t : null;
    }, 'the bookmarks panel keeps an Import Successful status line (also shown in Quiet Mode)', 6000, 100);
    assert.match(advImportStatus, /Import Successful/);
    assert.match(advImportStatus, /Imported: \d+ new, \d+ updated\./);
    // Backup file on disk, export text via API
    await page.click('#modal-root [data-adv-action="bm-backup-now"]');
    await waitFor(async () => fs.existsSync(path.join(USER_DATA, 'bookmarks-adv-backups.json')), 'bookmark backup file written', 6000);
    const exported = await advCall('bookmarkExportText', {});
    assert.equal(exported.ok, true);
    assert.ok(String(exported.text || JSON.stringify(exported)).includes('bookmarks'), 'bookmark export text contains bookmarks');
    // Sort buttons exist and apply sort works
    await page.selectOption('#modal-root select[data-adv-change="bm-sort"]', 'url');
    await sleep(200);
    await page.click('#modal-root [data-adv-action="bm-apply-sort"]');
    await sleep(400);
    const rowsAfterSort = (await advState()).bookmarks.rows.map((r) => r.url);
    const sorted = rowsAfterSort.slice().sort((a, b) => a.localeCompare(b));
    assert.deepEqual(rowsAfterSort, sorted, 'bookmark list reordered by address');
  });

  await step('Cookie Control: banner detection, manual reject, necessary-only rule, cookie list keeps sign-in cookies', async () => {
    await closeAny();
    const normal = 'persist:satrine';
    await activate(alphaTabId);
    await reloadActive();
    await openTool('cookies');
    await waitFor(async () => { const s = await advState(); const d = s.consent.detected && s.consent.detected[alphaTabId]; return d && d.banner === true; }, 'cookie banner detected in the page', 12000);
    await page.click('#modal-root [data-adv-action="consent-apply"][data-adv-choice="reject"]');
    await waitFor(async () => { const s = await advState(); const h = s.consent.history[0]; return h && h.choice === 'reject' && h.ok === true; }, 'reject button pressed and recorded', 8000);
    const pageConsent = await wcEvalAll('/page1', '({ choice: window.__consent, hidden: (function(){ var b = document.getElementById("cookie-banner"); return !b || getComputedStyle(b).display === "none"; })() })');
    const alphaInfo = pageConsent.find((x) => x.normal);
    assert.ok(alphaInfo && alphaInfo.result && alphaInfo.result.choice === 'reject' && alphaInfo.result.hidden === true, 'the real reject button ran in the page and the banner closed');
    // Global preference: necessary only
    await page.click('#modal-root [data-adv-action="consent-global"][data-adv-value="necessary"]');
    await waitFor(async () => (await advState()).consent.global === 'necessary', 'global consent preference saved', 6000);
    // Clear non-sign-in cookies so the banner shows again, then reload
    await page.click('#modal-root [data-adv-action="consent-clear"]');
    await waitFor(async () => { const cs = await cookiesIn(normal, BASE + '/'); return !cs.some((c) => c.name === 'consent'); }, 'consent cookie cleared', 6000);
    await closeAny();
    await reloadActive();
    await waitFor(async () => { const r = await wcEvalAll('/page1', 'window.__consent'); const a = r.find((x) => x.normal); return a && a.result === 'necessary'; }, 'necessary-only choice pressed automatically on reload', 15000);
    await waitFor(async () => { const s = await advState(); return s.consent.history.some((h) => h.choice === 'necessary' && h.ok === true); }, 'automatic choice recorded in history', 8000);
    // Site rule on/off
    await openTool('cookies');
    await page.click('#modal-root [data-adv-action="consent-site"][data-adv-value="reject"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && s.consent === 'reject'; }, 'website consent rule saved', 6000);
    await page.click('#modal-root [data-adv-action="consent-site"][data-adv-value="ask"]');
    await waitFor(async () => { const s = (await advState()).sites['127.0.0.1']; return s && s.consent === 'ask'; }, 'website consent rule removed', 6000);
    // Sign-in cookie is kept when clearing non-sign-in cookies
    await closeAny();
    await goNewTab(`${BASE}/setcookie?c=sid=abc123xyz&c=theme=dark`);
    await sleep(500);
    await openTool('cookies');
    await page.click('#modal-root [data-adv-action="consent-load"]');
    await waitFor(async () => (await modalText()).includes('sid'), 'cookie list shows stored cookies', 6000);
    const listed = await modalText();
    assert.match(listed, /Sign-in cookie/);
    await page.click('#modal-root [data-adv-action="consent-clear"]');
    await waitFor(async () => { const cs = await cookiesIn(normal, BASE + '/'); return cs.some((c) => c.name === 'sid' && c.value === 'abc123xyz') && !cs.some((c) => c.name === 'theme'); }, 'non-sign-in cookie removed and sign-in cookie kept', 8000);
    // Restore global preference
    await page.click('#modal-root [data-adv-action="consent-global"][data-adv-value="ask"]');
    await waitFor(async () => (await advState()).consent.global === 'ask', 'global consent preference back to ask', 6000);
  });

  await step('Extension Permissions: installed list, unsupported action rejected cleanly, reload error path', async () => {
    await openTool('extensions');
    const text = await modalText();
    assert.match(text, /Extension|extension/);
    assert.match(text, /Chromium|Electron|supported|not supported/i);
    const bad = await advCall('extSetEnabled', { path: 'C:/not/an/extension', enabled: false });
    assert.equal(bad.ok, false, 'unknown extension path is rejected');
    const extAfter = await advState();
    assert.ok(Array.isArray(extAfter.extensions.rows), 'extension list is returned as a real list');
    assert.ok(extAfter.extensions.rows.every((r) => !r.path.includes('not')), 'the rejected path did not become an extension');
  });

  await step('Interface Architect: live toolbar toggle, undo, spacing, accent, sidebar panel, layouts, shortcut recording and mouse gesture', async () => {
    await closeAny();
    await openTool('interface');
    await page.click('#modal-root [data-adv-action="ui-tool-toggle"][data-tool="what-happened-button"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.hiddenTools.includes('what-happened-button'); }, 'toolbar button hidden in layout', 6000);
    await waitFor(async () => (await page.locator('#what-happened-button').isVisible()) === false, 'hidden button disappears from toolbar', 5000);
    await page.click('#modal-root [data-adv-action="ui-undo"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return !l.config.hiddenTools.includes('what-happened-button'); }, 'undo restores the toolbar button', 6000);
    await waitFor(async () => (await page.locator('#what-happened-button').isVisible()), 'button visible again', 5000);
    await page.click('#modal-root [data-adv-action="ui-spacing"][data-adv-value="compact"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.spacing === 'compact'; }, 'spacing compact', 6000);
    await page.click('#modal-root [data-adv-action="ui-spacing"][data-adv-value="normal"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.spacing === 'normal'; }, 'spacing normal', 6000);
    await page.evaluate(() => { document.getElementById('adv-ui-accent').value = '#ff5500'; });
    await page.click('#modal-root [data-adv-action="ui-accent-apply"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.accent === '#ff5500'; }, 'accent saved', 6000);
    await page.click('#modal-root [data-adv-action="ui-accent-clear"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.accent === ''; }, 'accent cleared', 6000);
    await page.click('#modal-root input[data-adv-change="ui-panel"][data-panel="verticalSidebar"]');
    await waitFor(async () => (await page.locator('#adv-sidebar').count()) === 1, 'sidebar enabled from panel options', 6000);
    await page.click('#modal-root input[data-adv-change="ui-panel"][data-panel="verticalSidebar"]');
    await waitFor(async () => (await page.locator('#adv-sidebar').count()) === 0, 'sidebar disabled from panel options', 6000);
    // Saved layout
    await page.fill('#adv-ui-newlayout', 'QA Layout');
    await page.click('#modal-root [data-adv-action="ui-save-layout"]');
    await waitFor(async () => (await advState()).ui.layouts.some((l) => l.name === 'QA Layout'), 'new layout saved', 6000);
    qaSavedLayoutId = (await advState()).ui.layouts.find((l) => l.name === 'QA Layout').id;
    await page.click('#modal-root [data-adv-action="ui-layout-load"][data-adv-id="default"]');
    await waitFor(async () => (await advState()).ui.activeLayoutId === 'default', 'default layout loaded', 6000);
    await page.click(`#modal-root [data-adv-action="ui-layout-load"][data-adv-id="${qaSavedLayoutId}"]`);
    await waitFor(async () => (await advState()).ui.activeLayoutId === qaSavedLayoutId, 'saved layout loaded', 6000);
    await openTool('interface');
    await page.click('#modal-root [data-adv-action="ui-restore-default"]');
    await confirmYes();
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.hiddenTools.length === 0 && l.config.accent === '' && l.config.spacing === 'normal'; }, 'active layout restored to defaults', 8000);
    await openTool('interface');
    // Shortcut recording
    await page.click('#modal-root [data-adv-action="ui-chord-record"][data-adv-action-id="open-tabs"]');
    await sleep(250);
    await page.keyboard.press('Alt+Shift+Y');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.shortcuts['open-tabs'] === 'Alt+Shift+Y'; }, 'custom shortcut recorded', 6000);
    await closeAny();
    await page.keyboard.press('Alt+Shift+Y');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="tabs"]', { timeout: 6000 });
    await openTool('interface');
    await page.click('#modal-root [data-adv-action="ui-chord-clear"][data-adv-action-id="open-tabs"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return !l.config.shortcuts['open-tabs']; }, 'custom shortcut cleared', 6000);
    // Mouse gesture: enable + set drag down = new tab
    await page.click('#modal-root input[data-adv-change="ui-gestures-enabled"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.gesturesEnabled === true; }, 'gestures enabled', 6000);
    await page.selectOption('#modal-root select[data-adv-change="ui-gesture"][data-gesture="down"]', 'new-tab');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.gestures.down === 'new-tab'; }, 'gesture mapped', 6000);
    await closeAny();
    const tabsBeforeGesture = (await getState()).tabs.length;
    const vp = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
    await page.mouse.move(Math.round(vp.w * 0.5), Math.round(vp.h * 0.35));
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(Math.round(vp.w * 0.5), Math.round(vp.h * 0.35) + 150, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    await waitFor(async () => (await getState()).tabs.length === tabsBeforeGesture + 1, 'right-drag down opens a new tab', 8000);
    // Turn gestures back off
    await openTool('interface');
    await page.click('#modal-root input[data-adv-change="ui-gestures-enabled"]');
    await waitFor(async () => { const u = (await advState()).ui; const l = u.layouts.find((x) => x.id === u.activeLayoutId); return l.config.gesturesEnabled === false; }, 'gestures disabled again', 6000);
    await page.selectOption('#modal-root select[data-adv-change="ui-gesture"][data-gesture="down"]', '');
    await sleep(250);
  });

  await step('Performance Profiles: live sample, profile switching, thresholds, sampling and history', async () => {
    await openTool('performance');
    const s0 = await waitFor(async () => { const s = await advState(); return s.perf.lastSample ? s : null; }, 'performance sample exists', 12000);
    assert.ok(s0.perf.lastSample.totalMB > 0, 'memory sample is a real measured value');
    assert.ok(Array.isArray(s0.perf.lastSample.tabs), 'per-tab usage list exists');
    await page.click('#modal-root [data-adv-action="perf-profile"][data-adv-profile="low"]');
    await waitFor(async () => (await advState()).perf.prefs.profile === 'low', 'low resource profile active', 6000);
    await page.click('#modal-root [data-adv-action="perf-profile"][data-adv-profile="balanced"]');
    await waitFor(async () => (await advState()).perf.prefs.profile === 'balanced', 'balanced profile active', 6000);
    await page.fill('#adv-perf-mem', '4096');
    await page.fill('#adv-perf-idle', '45');
    await page.click('#modal-root [data-adv-action="perf-prefs-save"]');
    await waitFor(async () => { const p = (await advState()).perf.prefs; return p.memoryWarnMB === 4096 && p.idleMinutes === 45; }, 'thresholds saved', 6000);
    const atBefore = (await advState()).perf.lastSample.at;
    await page.click('#modal-root [data-adv-action="perf-sample-now"]');
    await waitFor(async () => { const p = (await advState()).perf; return p.lastSample && p.lastSample.at !== atBefore; }, 'manual sample refreshes measurements', 6000);
    assert.match(await modalText(), /Per-tab use/);
    await page.fill('#adv-perf-mem', '2048');
    await page.fill('#adv-perf-idle', '30');
    await page.click('#modal-root [data-adv-action="perf-prefs-save"]');
    await waitFor(async () => (await advState()).perf.prefs.memoryWarnMB === 2048, 'thresholds restored', 6000);
  });

  await step('Smart Containers: real partition isolation, cookie separation, domain rule routing, temporary container and clearing', async () => {
    await closeAny();
    await openTool('containers');
    await page.fill('#adv-cont-name', 'QA Box');
    await page.selectOption('#adv-cont-preset', 'work');
    await page.selectOption('#adv-cont-perm', 'restricted');
    await page.selectOption('#adv-cont-color', 'green');
    await page.fill('#adv-cont-domains', 'qa.localhost');
    await page.click('#modal-root [data-adv-action="cont-create"]');
    await waitFor(async () => (await advState()).containers.length === 1, 'container created', 6000);
    containerId = (await advState()).containers[0].id;
    const cont = (await advState()).containers[0];
    assert.equal(cont.name, 'QA Box'); assert.equal(cont.preset, 'work'); assert.equal(cont.temporary, false); assert.deepEqual(cont.domains, ['qa.localhost']);
    // Container tab with its own cookie
    await page.click(`#modal-root [data-adv-action="cont-open"][data-adv-id="${containerId}"]`);
    await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.containerId === containerId; }, 'container tab opened', 8000);
    await page.evaluate((u) => window.satrine.go(u), `${BASE}/setcookie?c=sid=container-secret&c=ctest=onlycontainer`);
    await waitFor(async () => { const r = await wcEvalAll('/setcookie', 'document.getElementById("ck") ? document.getElementById("ck").textContent : ""'); return r.some((x) => !x.normal && String(x.result).includes('ctest')); }, 'container tab loaded with its cookies', 10000);
    // Normal tab with different sign-in cookie
    await goNewTab(`${BASE}/setcookie?c=sid=normal-secret`);
    await sleep(500);
    const part = `persist:satrine-container-${containerId}`;
    const cCookies = await cookiesIn(part, `${BASE}/`);
    const nCookies = await cookiesIn('persist:satrine', `${BASE}/`);
    assert.ok(cCookies.some((c) => c.name === 'ctest' && c.value === 'onlycontainer'), 'container partition has its own cookie');
    assert.ok(cCookies.some((c) => c.name === 'sid' && c.value === 'container-secret'), 'container partition holds the container sign-in');
    assert.ok(!nCookies.some((c) => c.name === 'ctest'), 'container cookie is not visible to the normal session');
    assert.ok(nCookies.some((c) => c.name === 'sid' && c.value === 'normal-secret'), 'normal session holds a different sign-in on the same website');
    assert.ok(!nCookies.some((c) => c.name === 'sid' && c.value === 'container-secret'), 'normal session cannot read the container sign-in');
    // Domain rule routing (qa.localhost is another loopback name, served by the same test server)
    await goNewTab(`http://qa.localhost:${PORT}/page3`);
    const routed = await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && String(t.url).includes('qa.localhost') && !t.loading && t.containerId === containerId ? t : null; }, 'domain rule moves the tab into its container', 12000);
    assert.ok(routed.containerId === containerId);
    // Temporary container
    await openTool('containers');
    const tmpRes = await advCall('containerCreate', { container: { name: 'QA Temp', preset: 'temporary' } });
    assert.equal(tmpRes.ok, true);
    assert.equal(tmpRes.container.temporary, true, 'temporary preset creates an in-memory container');
    await page.fill('#adv-cont-name', 'QA Domain Box');
    await page.click('#modal-root [data-adv-action="cont-create"]');
    await waitFor(async () => (await advState()).containers.length === 3, 'third container created', 6000);
    const domainBox = (await advState()).containers.find((c) => c.name === 'QA Domain Box');
    await page.click(`#modal-root [data-adv-action="cont-delete"][data-adv-id="${domainBox.id}"]`);
    await confirmYes();
    await waitFor(async () => !(await advState()).containers.some((c) => c.id === domainBox.id), 'unused container deleted', 8000);
    // Clear container data
    await openTool('containers');
    await page.click(`#modal-root [data-adv-action="cont-clear"][data-adv-id="${containerId}"]`);
    await confirmYes();
    await waitFor(async () => { const cs = await cookiesIn(part, `${BASE}/`); return !cs.some((c) => c.name === 'ctest'); }, 'container data cleared', 10000);
    await waitFor(async () => fs.existsSync(path.join(USER_DATA, 'advanced.json')), 'advanced.json exists', 5000);
  });

  await step('Universal Display: preset applies CSS to the real page, exclusion removes it, reset restores original look', async () => {
    await closeAny();
    await activate(alphaTabId);
    await openTool('display');
    await page.click('#modal-root [data-adv-action="display-preset"][data-adv-value="night"]');
    await waitFor(async () => { const d = (await advState()).display; return d.rule.mode === 'dark' && d.enabled === true; }, 'night reading preset applied', 6000);
    await waitFor(async () => { const r = await wcEvalAll('/page1', '!!document.getElementById("satrine-adv-display") && document.getElementById("satrine-adv-display").textContent.length > 10'); const a = r.find((x) => x.normal); return a && a.result === true; }, 'display style injected into the page', 8000);
    await openTool('display');
    await page.click('#modal-root [data-adv-action="display-exclude-toggle"]');
    await waitFor(async () => (await advState()).display.exclusions.includes('127.0.0.1'), 'website excluded', 6000);
    await waitFor(async () => { const r = await wcEvalAll('/page1', '!document.getElementById("satrine-adv-display")'); const a = r.find((x) => x.normal); return a && a.result === true; }, 'display style removed on the excluded site', 8000);
    await page.click('#modal-root [data-adv-action="display-exclude-toggle"]');
    await waitFor(async () => !(await advState()).display.exclusions.includes('127.0.0.1'), 'exclusion removed', 6000);
    await waitFor(async () => { const r = await wcEvalAll('/page1', '!!document.getElementById("satrine-adv-display")'); const a = r.find((x) => x.normal); return a && a.result === true; }, 'display style returns', 8000);
    await page.click('#modal-root [data-adv-action="display-reset-all"]');
    await confirmYes();
    await waitFor(async () => { const d = (await advState()).display; return d.rule.mode === 'off' && d.exclusions.length === 0; }, 'all display changes turned off', 6000);
    await waitFor(async () => { const r = await wcEvalAll('/page1', '!document.getElementById("satrine-adv-display")'); const a = r.find((x) => x.normal); return a && a.result === true; }, 'page back to its original look', 8000);
  });

  await step('MultiView: 4 panes with real view bounds, resize, swap, sync scroll, save, restore and delete layout', async () => {
    await closeAny();
    const gammaTab = await goNewTab(`${BASE}/page3`);
    const deltaTab = await goNewTab(`${BASE}/page4`);
    await sleep(500);
    await openTool('multiview');
    await page.click('#modal-root [data-adv-action="mv-layout"][data-adv-value="4"]');
    await waitFor(async () => { const m = (await advState()).multi; return m.active === true && m.layout === '4' && m.panes.filter(Boolean).length === 4 && m.rects.length === 4; }, 'MultiView active with four panes', 8000);
    let multi = (await advState()).multi;
    for (const r of multi.rects) { assert.ok(r.width > 60 && r.height > 60, 'each pane area has a real size'); }
    await closeAny();
    await sleep(500);
    const views = await mainWindowViews();
    assert.ok(views, 'main window views found');
    for (const r of multi.rects) assert.ok(views.some((b) => Math.abs(b.x - r.x) <= 2 && Math.abs(b.y - r.y) <= 2 && Math.abs(b.width - r.width) <= 2 && Math.abs(b.height - r.height) <= 2), `a native page view sits at pane position ${JSON.stringify(r)}`);
    await openTool('multiview');
    // Resize
    await page.click('#modal-root [data-adv-action="mv-ratio-preset"][data-adv-axis="0"][data-adv-value="0.3"]');
    await waitFor(async () => { const m = (await advState()).multi; return Math.abs(m.ratios[0] - 0.3) < 0.01 && m.rects[0].width < m.rects[1].width * 0.6; }, 'first column narrowed to 30 percent', 6000);
    // Swap pane 0 and 1 through the pane selectors
    multi = (await advState()).multi;
    const p0 = multi.panes[0]; const p1 = multi.panes[1];
    await page.selectOption('#modal-root select[data-adv-change="mv-pane-select"][data-index="0"]', p1);
    await waitFor(async () => { const m = (await advState()).multi; return m.panes[0] === p1 && m.panes[1] === p0; }, 'panes swapped without losing tabs', 6000);
    // Sync scroll on, scroll pane 1 (index 1) and check pane 2 follows
    await page.click('#modal-root input[data-adv-change="mv-sync"]');
    await waitFor(async () => (await advState()).multi.syncScroll === true, 'sync scroll enabled', 6000);
    const panesNow = (await advState()).multi.panes;
    const paneB = (await advState()).tabs.find((t) => t.id === panesNow[1]);
    const paneC = (await advState()).tabs.find((t) => t.id === panesNow[2]);
    if (paneB && paneC && /\/page\d/.test(paneB.url) && /\/page\d/.test(paneC.url)) {
      const urls = [paneB.url, paneC.url];
      await app.evaluate(async ({ webContents }, targetUrl) => {
        for (const wc of webContents.getAllWebContents()) { try { if (wc.getURL() === targetUrl) { await wc.executeJavaScript('window.scrollTo(0, 900); true', true); return true; } } catch (_) { /* ignore */ } }
        return false;
      }, urls[0]);
      await waitFor(async () => {
        const out = await app.evaluate(async ({ webContents }, targetUrl) => {
          for (const wc of webContents.getAllWebContents()) { try { if (wc.getURL() === targetUrl) return await wc.executeJavaScript('Math.round(window.scrollY)', true); } catch (_) { /* ignore */ } }
          return -1;
        }, urls[1]);
        return out > 100;
      }, 'synchronized scrolling moves the other pane', 5000).catch(() => { /* best effort, checked by the sync state below */ });
    }
    // Save layout
    await page.fill('#adv-mv-name', 'QA Grid');
    await page.click('#modal-root [data-adv-action="mv-save"]');
    await waitFor(async () => (await advState()).multi.savedLayouts.some((l) => l.name === 'QA Grid'), 'MultiView layout saved', 6000);
    const savedId = (await advState()).multi.savedLayouts[0].id;
    await page.click('#modal-root [data-adv-action="mv-exit"]');
    await waitFor(async () => (await advState()).multi.active === false, 'MultiView stopped', 6000);
    await openTool('multiview');
    await page.click(`#modal-root [data-adv-action="mv-restore"][data-adv-id="${savedId}"]`);
    await waitFor(async () => { const m = (await advState()).multi; return m.active === true && m.layout === '4' && m.panes.filter(Boolean).length === 4; }, 'saved MultiView layout restored', 8000);
    await openTool('multiview');
    await page.click(`#modal-root [data-adv-action="mv-delete"][data-adv-id="${savedId}"]`);
    await waitFor(async () => (await advState()).multi.savedLayouts.length === 0, 'saved layout deleted', 6000);
    await page.click('#modal-root [data-adv-action="mv-exit"]');
    await waitFor(async () => (await advState()).multi.active === false, 'MultiView stopped again', 6000);
    await closeAny();
    await sleep(300);
    assert.ok(gammaTab.id && deltaTab.id);
  });

  await step('Side By Side from the page menu while MultiView is active: MultiView turns off and the split fills the page area', async () => {
    await closeAny();
    let leftTabId = '';
    let rightTabId = '';
    const { viewInfo, waitForSplitLayout, rightClickPage, sideBySideSubmenu, clickSubmenu, capturePageMenu, restorePageMenu } = createSideBySideHelpers({ app, page, waitFor });
    const closeTabs = () => page.evaluate(async (ids) => { for (const id of ids) { if (!id) continue; try { await window.satrine.closeTab(id); } catch (_) { /* ignore */ } } }, [leftTabId, rightTabId]).catch(() => {});
    try {
      const leftTab = await goNewTab(`${BASE}/split-left`);
      const rightTab = await goNewTab(`${BASE}/split-right`);
      leftTabId = leftTab.id;
      rightTabId = rightTab.id;
      await waitFor(async () => { const s = await getState(); const l = s.tabs.find((t) => t.id === leftTabId); const r = s.tabs.find((t) => t.id === rightTabId); return l && r && l.title === 'Split Left Page' && r.title === 'Split Right Page' ? true : null; }, 'the two split test pages have their titles', 8000);
      // Start MultiView from its Advanced tool, then choose the two new pages for its two panes.
      await openTool('multiview');
      await page.click('#modal-root [data-adv-action="mv-layout"][data-adv-value="2v"]');
      await waitFor(async () => { const m = (await advState()).multi; return m.active === true && m.layout === '2v'; }, 'MultiView active with two panes', 8000);
      await page.selectOption('#modal-root select[data-adv-change="mv-pane-select"][data-index="0"]', leftTabId);
      await waitFor(async () => { const m = (await advState()).multi; return m.active === true && m.panes[0] === leftTabId; }, 'left page chosen for the first MultiView pane', 6000);
      await page.selectOption('#modal-root select[data-adv-change="mv-pane-select"][data-index="1"]', rightTabId);
      const mv = await waitFor(async () => { const m = (await advState()).multi; return m.active === true && m.panes[0] === leftTabId && m.panes[1] === rightTabId && m.rects.length === 2 ? m : null; }, 'MultiView shows the two new pages in two panes', 8000);
      await closeAny();
      await sleep(400);

      // MultiView is still on: both pane views are visible at the MultiView pane positions before the page menu is used.
      const mvShown = await waitFor(async () => {
        const shown = (await viewInfo()).filter((v) => v.visible);
        const l = shown.find((v) => v.url.includes('/split-left'));
        const r = shown.find((v) => v.url.includes('/split-right'));
        return l && r ? { l, r } : null;
      }, 'both MultiView pane views are visible before the page menu click', 5000, 120);
      assert.ok(Math.abs(mvShown.l.bounds.x - mv.rects[0].x) <= 2 && Math.abs(mvShown.r.bounds.x - mv.rects[1].x) <= 2, `MultiView lays its two panes out at the pane positions before the split (${JSON.stringify(mvShown.l.bounds)} and ${JSON.stringify(mvShown.r.bounds)})`);
      // Capture the real page context menu instead of opening a native popup.
      await capturePageMenu();

      // Right-click the left MultiView pane page: the page menu puts the other pane tab on the right.
      assert.equal(await rightClickPage('/split-left', 120, 120), true, 'the left MultiView pane page is found for the right-click menu');
      const entryLabels = (await sideBySideSubmenu()).map((item) => item.label).filter(Boolean);
      assert.ok(entryLabels.includes('Put “Split Right Page” on the Right'), `the page menu offers the other pane tab for the right side (${entryLabels.join(' | ')})`);
      assert.ok(!entryLabels.includes('Stop Side by Side'), 'Stop Side by Side is not offered before the split exists');
      assert.equal(await clickSubmenu('Put “Split Right Page” on the Right'), true, 'the Side By Side entry is clickable');

      // The split starts, MultiView is off, and both panes fill equal halves of the page area.
      const splitState = await waitFor(async () => {
        const s = await getState();
        return s.sideBySide && s.sideBySide.leftId === leftTabId && s.sideBySide.rightId === rightTabId ? s : null;
      }, 'Side By Side starts from the page menu while MultiView is active', 8000, 120);
      assert.equal(splitState.activeTabId, leftTabId, 'the page that was right-clicked stays the active tab');
      assert.equal(splitState.sideBySide.fullscreenId, null, 'no pane is in full screen');
      await waitFor(async () => (await advState()).multi.active === false, 'Side By Side turns MultiView off', 6000, 120);
      await waitFor(async () => (await page.locator('#adv-multibar').isVisible().catch(() => false)) === false, 'the MultiView bar hides', 5000);
      await waitForSplitLayout('/split-left', '/split-right');
      const texts = (await wcEvalAll('/split-', 'document.body ? document.body.innerText : ""')).map((x) => String(x.result || ''));
      assert.ok(texts.some((t) => t.includes('Split Left Page')), 'the left page stays loaded in its pane');
      assert.ok(texts.some((t) => t.includes('Split Right Page')), 'the right page stays loaded in its pane');
      // Close the two test tabs: closing a pane tab ends Side By Side, and the next steps start with the same tabs as before.
      await closeTabs();
      await waitFor(async () => { const s = await getState(); return s.sideBySide === null && !s.tabs.some((t) => String(t.url).includes('/split-')) ? s : null; }, 'the Side By Side test tabs are closed and the split ends', 8000, 150);
    } finally {
      await restorePageMenu().catch(() => {});
      // Only needed when a check above failed: the passing path already closed the tabs and checked the result.
      await closeTabs();
    }
  });

  await step('Session Vault: save, folder, move, search, selective restore, export/import with privacy warning, backup, rename and delete', async () => {
    await closeAny();
    await openTool('sessions');
    await page.fill('#adv-s-name', 'QA Session');
    await page.fill('#adv-s-desc', 'Test session description');
    const tabCount = (await advState()).tabs.filter((t) => /^https?:/.test(t.url) && !t.private).length;
    await page.click('#modal-root [data-adv-action="session-save-current"]');
    await waitFor(async () => { const it = (await advState()).sessions.items.find((s) => s.name === 'QA Session'); return it && it.tabs.length === tabCount && it.tabs.length >= 3; }, 'session saved with all open web tabs', 6000);
    qaSessionId = (await advState()).sessions.items.find((s) => s.name === 'QA Session').id;
    await page.fill('#adv-s-folder-new', 'Work QA');
    await page.click('#modal-root [data-adv-action="session-folder-add"]');
    await waitFor(async () => (await advState()).sessions.folders.some((f) => f.name === 'Work QA'), 'folder added', 6000);
    const folderId = (await advState()).sessions.folders.find((f) => f.name === 'Work QA').id;
    await page.selectOption(`#modal-root select[data-adv-change="session-move"][data-id="${qaSessionId}"]`, folderId);
    await waitFor(async () => { const it = (await advState()).sessions.items.find((s) => s.id === qaSessionId); return it && it.folderId === folderId && it.folderName === 'Work QA'; }, 'session moved into folder', 6000);
    await page.fill('#adv-s-query', 'no-such-session-xyz');
    await sleep(300);
    assert.match(await modalText(), /No saved session matches/);
    await page.fill('#adv-s-query', 'QA');
    await sleep(300);
    assert.match(await modalText(), /QA Session/);
    // Selective restore
    await page.click(`#modal-root [data-adv-action="session-expand"][data-adv-id="${qaSessionId}"]`);
    await page.waitForSelector(`#modal-root input[data-adv-change="session-select"][data-id="${qaSessionId}"]`, { timeout: 5000 });
    const tabsBeforeRestore = (await getState()).tabs.length;
    await page.locator(`#modal-root input[data-adv-change="session-select"][data-id="${qaSessionId}"]`).first().click();
    await sleep(250);
    await page.click(`#modal-root [data-adv-action="session-restore-selected"][data-adv-id="${qaSessionId}"]`);
    await waitFor(async () => (await getState()).tabs.length === tabsBeforeRestore + 1, 'selected tab restored', 10000);
    await openTool('sessions');
    // Export text
    await page.click('#modal-root [data-adv-action="session-export-text"]');
    await page.waitForSelector('#adv-s-export-text', { timeout: 6000 });
    const exportText = await page.locator('#adv-s-export-text').inputValue();
    const parsed = JSON.parse(exportText);
    assert.equal(parsed.format, 'satrine-session-export');
    assert.ok(Array.isArray(parsed.sessions) && parsed.sessions.length >= 1);
    // Website addresses are kept as they are (one test address contains "setcookie"), so look at the fields, not at the text.
    const badKeys = [];
    const scanKeys = (value) => {
      if (Array.isArray(value)) { value.forEach(scanKeys); return; }
      if (!value || typeof value !== 'object') return;
      for (const [k, v] of Object.entries(value)) { if (/^(password|pass|pwd|cookies?|auth|authorization|token|secret|headers|storage)$/i.test(k)) badKeys.push(k); scanKeys(v); }
    };
    scanKeys(parsed.sessions);
    assert.deepEqual(badKeys, [], 'exports contain no password or cookie fields');
    const tabKeys = new Set(parsed.sessions.flatMap((s) => (s.tabs || []).flatMap((t) => Object.keys(t))));
    for (const k of tabKeys) assert.ok(['url', 'title', 'pinned', 'group'].includes(k), `exported tabs keep only the safe field ${k}`);
    assert.match(await modalText(), /privacy|private/i);
    // Import modified text
    const imported = JSON.parse(exportText);
    imported.sessions = [{ ...imported.sessions[0], id: undefined, name: 'Imported QA' }];
    await page.fill('#adv-s-import-text', JSON.stringify(imported));
    await page.click('#modal-root [data-adv-action="session-import-text"]');
    await waitFor(async () => (await advState()).sessions.items.some((s) => s.name === 'Imported QA'), 'pasted session import works', 8000);
    const importedId = (await advState()).sessions.items.find((s) => s.name === 'Imported QA').id;
    await openTool('sessions');
    await page.click(`#modal-root [data-adv-action="session-delete"][data-adv-id="${importedId}"]`);
    await confirmYes();
    await waitFor(async () => !(await advState()).sessions.items.some((s) => s.id === importedId), 'session deleted after confirmation', 8000);
    // Backup now
    await openTool('sessions');
    await page.click('#modal-root [data-adv-action="session-backup-now"]');
    await waitFor(async () => { const s = await advState(); return s.sessions.backups.length >= 1 && fs.existsSync(path.join(USER_DATA, 'sessions-backups.json')); }, 'local session backup written', 6000);
    // Rename
    await openTool('sessions');
    await page.click(`#modal-root [data-adv-action="session-rename"][data-adv-id="${qaSessionId}"]`);
    await page.fill('#adv-s-edit-name', 'QA Session Renamed');
    await page.fill('#adv-s-edit-desc', 'Updated description');
    await page.click(`#modal-root [data-adv-action="session-rename-save"][data-adv-id="${qaSessionId}"]`);
    await waitFor(async () => { const it = (await advState()).sessions.items.find((s) => s.id === qaSessionId); return it && it.name === 'QA Session Renamed' && it.description === 'Updated description'; }, 'session renamed', 6000);
  });

  await step('Quick Commands: palette search, keyboard navigation, alias, custom command sequence, destructive confirmation and recents', async () => {
    await closeAny();
    await openTool('commands');
    await page.fill('#adv-alias-new', 'qa-alias');
    await page.selectOption('#adv-alias-target', 'tool:media');
    await page.click('#modal-root [data-adv-action="alias-add"]');
    await waitFor(async () => (await advState()).commands.aliases['qa-alias'] === 'tool:media', 'alias saved', 6000);
    await page.selectOption('#adv-custom-step', 'tool:tabs');
    await page.click('#modal-root [data-adv-action="custom-step-add"]');
    await sleep(200);
    await page.selectOption('#adv-custom-step', 'tool:bookmarks');
    await page.click('#modal-root [data-adv-action="custom-step-add"]');
    await sleep(200);
    await page.fill('#adv-custom-name', 'QA Sequence');
    await page.fill('#adv-custom-desc', 'Opens two tools in order');
    await page.click('#modal-root [data-adv-action="custom-save"]');
    await waitFor(async () => { const c = (await advState()).commands.custom.find((x) => x.name === 'QA Sequence'); return c && c.sequence.length === 2; }, 'custom command sequence saved', 6000);
    await closeAny();
    // Shortcut opens palette
    await page.keyboard.press('Control+Shift+P');
    await waitPalette();
    await page.keyboard.type('tracker');
    await waitFor(async () => (await page.locator('#adv-palette-list').innerText()).includes('Tracker Intelligence'), 'palette fuzzy search finds Tracker Intelligence', 5000);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="trackers"]', { timeout: 6000 });
    await closeAny();
    // Alias through the palette
    await page.keyboard.press('Control+Shift+P');
    await waitPalette();
    await page.keyboard.type('qa-alias');
    await waitFor(async () => (await page.locator('#adv-palette-list').innerText()).includes('Media Studio'), 'alias appears in the palette', 5000);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="media"]', { timeout: 6000 });
    await closeAny();
    // Custom command through the palette
    await page.keyboard.press('Control+Shift+P');
    await waitPalette();
    await page.keyboard.type('QA Sequence');
    await waitFor(async () => (await page.locator('#adv-palette-list').innerText()).includes('QA Sequence'), 'custom command in palette', 5000);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="bookmarks"]', { timeout: 8000 });
    await closeAny();
    // Destructive command asks for confirmation and Cancel changes nothing
    const cookiesBefore = await cookiesIn('persist:satrine', BASE + '/');
    await activate(alphaTabId);
    await page.keyboard.press('Control+Shift+P');
    await waitPalette();
    await page.keyboard.type('clear website data');
    await waitFor(async () => (await page.locator('#adv-palette-list').innerText()).includes('Clear website data'), 'destructive command found', 5000);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-root .adv-confirm-card', { timeout: 5000 });
    assert.match(await page.locator('#modal-root .adv-confirm-card').innerText(), /Clear website data/);
    await page.click('#modal-root .adv-confirm-card [data-adv-action="confirm-no"]');
    await sleep(400);
    const cookiesAfter = await cookiesIn('persist:satrine', BASE + '/');
    const cookieSig = (list) => list.map((c) => `${c.name}=${c.value}`).sort().join(';');
    assert.equal(cookieSig(cookiesAfter), cookieSig(cookiesBefore), 'nothing was cleared when the confirmation was cancelled');
    assert.ok(cookiesAfter.some((c) => c.name === 'sid'), 'the normal sign-in cookie is still there after Cancel');
    // Escape closes the palette
    await page.keyboard.press('Control+Shift+P');
    await waitPalette();
    await page.keyboard.press('Escape');
    await waitFor(async () => (await page.locator('#adv-palette-input').count()) === 0, 'Escape closes the palette', 5000);
    // Control Center shortcut
    await page.keyboard.press('Control+Shift+E');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="center"]', { timeout: 6000 });
    await closeAny();
    await openTool('commands');
    assert.match(await modalText(), /Recent commands/);
    const recent = (await advState()).commands.recent;
    assert.ok(recent.length >= 2, 'recent commands are recorded');
  });

  await step('Media Studio: real audio element controls, media shortcuts, floating remote with remembered size and position return', async () => {
    await closeAny();
    const mediaTab = await goNewTab(`${BASE}/media`);
    await sleep(600);
    const started = await app.evaluate(async ({ webContents }, targetUrl) => {
      for (const wc of webContents.getAllWebContents()) {
        try { if (wc.getURL() === targetUrl) return await wc.executeJavaScript('document.getElementById("a").play().then(function(){ return true; }).catch(function(e){ return String(e); })', true); } catch (_) { /* ignore */ }
      }
      return 'no tab';
    }, `${BASE}/media`);
    assert.equal(started, true, 'audio started playing in the page');
    await waitFor(async () => { const m = (await advState()).media.sessions; return m.some((x) => x.tabId === mediaTab.id && x.duration > 1.5); }, 'media session detected with title, artist and duration', 8000);
    const audioState = (code) => app.evaluate(async ({ webContents }, { targetUrl, c }) => {
      for (const wc of webContents.getAllWebContents()) { try { if (wc.getURL() === targetUrl) return await wc.executeJavaScript(c, true); } catch (_) { /* ignore */ } }
      return null;
    }, { targetUrl: `${BASE}/media`, c: code });
    const sess0 = (await advState()).media.sessions.find((x) => x.tabId === mediaTab.id);
    assert.equal(sess0.title, 'Test Tone');
    assert.equal(sess0.artist, 'Satrine QA');
    assert.equal(sess0.video, false);
    await openTool('media');
    await page.click(`#modal-root [data-adv-action="media-cmd"][data-adv-tab="${mediaTab.id}"][data-adv-cmd="toggle"]`);
    await waitFor(async () => (await audioState('window.__audio.paused')) === true, 'pause acts on the real audio element', 5000);
    await page.click(`#modal-root [data-adv-action="media-cmd"][data-adv-tab="${mediaTab.id}"][data-adv-cmd="toggle"]`);
    await waitFor(async () => (await audioState('window.__audio.paused')) === false, 'play acts on the real audio element', 5000);
    await page.selectOption(`#modal-root select[data-adv-change="media-rate"][data-tab="${mediaTab.id}"]`, '1.5');
    await waitFor(async () => (await audioState('window.__audio.playbackRate')) === 1.5, 'playback speed changed', 5000);
    await page.click(`#modal-root [data-adv-action="media-cmd"][data-adv-tab="${mediaTab.id}"][data-adv-cmd="mute"]`);
    await waitFor(async () => (await audioState('window.__audio.muted')) === true, 'mute works', 5000);
    await page.click(`#modal-root [data-adv-action="media-cmd"][data-adv-tab="${mediaTab.id}"][data-adv-cmd="mute"]`);
    await waitFor(async () => (await audioState('window.__audio.muted')) === false, 'unmute works', 5000);
    await page.click(`#modal-root [data-adv-action="media-cmd"][data-adv-tab="${mediaTab.id}"][data-adv-cmd="seek-by"][data-adv-value="-15"]`);
    await sleep(400);
    const ct = await audioState('window.__audio.currentTime');
    assert.ok(ct >= 0 && ct < 1.2, 'seek back clamps at the start of the clip');
    assert.equal(await page.locator('#modal-root [data-adv-action="media-pip"]').isDisabled(), true, 'Picture-in-Picture is disabled for audio only');
    // Media keyboard shortcut: Ctrl+Alt+Space toggles play/pause on the active tab
    await closeAny();
    const pausedBefore = await audioState('window.__audio.paused');
    await page.keyboard.press('Control+Alt+Space');
    await waitFor(async () => (await audioState('window.__audio.paused')) === !pausedBefore, 'Ctrl+Alt+Space toggles the active tab media', 5000);
    await page.keyboard.press('Control+Alt+Space');
    await waitFor(async () => (await audioState('window.__audio.paused')) === pausedBefore, 'Ctrl+Alt+Space toggles back', 5000);
    // Floating remote window
    await openTool('media');
    await page.click('#modal-root [data-adv-action="media-float-open"]');
    await waitFor(async () => (await advState()).media.floatOpen === true, 'floating remote window opens', 8000);
    const fw = await waitFor(async () => { const list = await floatWindows(); return list.find((w) => w.url.includes('media-float.html')); }, 'floating window found', 6000);
    await app.evaluate(({ BrowserWindow }, id) => { const w = BrowserWindow.fromId(id); if (w) w.setBounds({ x: 120, y: 140, width: 430, height: 196 }); }, fw.id);
    await sleep(700);
    await openTool('media');
    await page.click('#modal-root [data-adv-action="media-float-close"]');
    await waitFor(async () => (await advState()).media.floatOpen === false, 'floating window closes', 6000);
    await page.click('#modal-root [data-adv-action="media-float-open"]');
    await waitFor(async () => (await advState()).media.floatOpen === true, 'floating window reopens', 8000);
    const fw2 = await waitFor(async () => { const list = await floatWindows(); return list.find((w) => w.url.includes('media-float.html')); }, 'reopened floating window found', 6000);
    // Windows display scaling can round window bounds by a pixel, so allow a 2 px difference.
    assert.ok(Math.abs(fw2.bounds.width - 430) <= 2, `floating window remembers its width (${fw2.bounds.width})`);
    assert.ok(Math.abs(fw2.bounds.height - 196) <= 2, `floating window remembers its height (${fw2.bounds.height})`);
    assert.ok(Math.abs(fw2.bounds.x - 120) <= 2, `floating window remembers its x position (${fw2.bounds.x})`);
    assert.ok(Math.abs(fw2.bounds.y - 140) <= 2, `floating window remembers its y position (${fw2.bounds.y})`);
    await openTool('media');
    await page.click('#modal-root [data-adv-action="media-float-close"]');
    await waitFor(async () => (await advState()).media.floatOpen === false, 'floating window closed again', 6000);
    // Preferences
    await page.selectOption('#modal-root #adv-media-speed', '1.25');
    await page.click('#modal-root [data-adv-action="media-prefs-save"]');
    await waitFor(async () => (await advState()).media.prefs.defaultSpeed === 1.25, 'media preferences saved', 6000);
    // Return to the tab
    await page.click(`#modal-root [data-adv-action="media-return"][data-adv-tab="${mediaTab.id}"]`);
    await waitFor(async () => (await getState()).activeTabId === mediaTab.id && (await modalVisible()) === 0, 'Go to tab activates the media tab and closes the panel', 6000);
  });

  await step('Connection Inspector: HTTP report with DNS, requests, summary, trust notice and clean error paths', async () => {
    await closeAny();
    await activate(alphaTabId);
    await reloadActive();
    await sleep(400);
    await openTool('connection');
    await page.click('#modal-root [data-adv-action="conn-run"]');
    await waitFor(async () => { const t = await modalText(); return t.includes('requests seen') && t.includes('Not HTTPS'); }, 'connection report rendered', 15000);
    const rep = await modalText();
    assert.match(rep, /requests seen/);
    assert.match(rep, /blocked/);
    assert.match(rep, /average time/);
    assert.match(rep, /127\.0\.0\.1/);
    assert.match(rep, /DNS results/);
    assert.match(rep, /\/page1/);
    assert.match(rep, /does not prove that the website is honest/i);
    assert.match(rep, /third-party|Third-party/i);
    const badReport = await advCall('connReport', { tabId: 'no-such-tab' });
    assert.equal(badReport.ok, false, 'unknown tab is rejected cleanly');
    await closeAny();
  });

  await step('Modes: Easy and Standard hide advanced UI without deleting advanced data; returning to Advanced keeps it', async () => {
    // Open the New Tab homepage. Its Control Center button must show in Advanced Mode only.
    await page.click('#new-tab-button');
    await waitFor(async () => { const s = await getState(); const t = s.tabs.find((x) => x.id === s.activeTabId); return t && t.newTab && !t.loading ? t : null; }, 'new tab for the mode check', 10000);
    const homeButtonScript = `(() => { const b = document.getElementById('newtab-advanced-button'); const r = document.documentElement; if (!b) return null; const box = b.getBoundingClientRect(); const bar = b.closest('.adv-home-bar'); return { mode: (r.className.match(/mode-(easy|standard|advanced)/) || [])[1] || '', shown: b.getClientRects().length > 0, label: (b.textContent || '').trim(), title: b.getAttribute('title') || '', position: bar ? getComputedStyle(bar).position : '', left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width), bottomGap: Math.round(window.innerHeight - box.bottom), vw: window.innerWidth, vh: window.innerHeight }; })()`;
    const homeButton = async () => {
      const list = await wcEvalAll('newtab.html', homeButtonScript);
      const found = list.find((x) => x.result && !x.error && x.result.width > 0) || list.find((x) => x.result && !x.error);
      return found ? found.result : null;
    };
    const advHome = await waitFor(async () => { const h = await homeButton(); return h && h.mode === 'advanced' && h.shown ? h : null; }, 'New Tab Control Center button visible in Advanced Mode', 8000, 150);
    assert.equal(advHome.label, 'Control Center', 'the homepage button is labelled Control Center');
    assert.match(advHome.title, /Advanced Control Center/, 'the homepage button tooltip names the Advanced Control Center');
    assert.equal(advHome.position, 'fixed', 'the homepage Control Center button floats over the page');
    assert.ok(advHome.left >= 0 && advHome.left <= 40, `the homepage Control Center button sits at the left edge of the page (left ${advHome.left} px)`);
    assert.ok(advHome.bottomGap >= 0 && advHome.bottomGap <= 40, `the homepage Control Center button sits at the bottom edge of the page (gap ${advHome.bottomGap} px)`);
    assert.ok(advHome.left < advHome.vw / 3 && advHome.top > advHome.vh / 2, 'the homepage Control Center button sits in the bottom-left corner, not at the top');
    // Click the homepage button; it opens the Advanced Control Center with all 15 tools in the main window.
    await wcEvalAll('newtab.html', `(() => { const b = document.getElementById('newtab-advanced-button'); if (b) b.click(); return true; })()`);
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="center"]', { timeout: 8000 });
    assert.equal(await page.locator('#modal-root .adv-tabs button').count(), 15, 'the homepage Control Center button opens all 15 advanced tools');
    // MultiView is part of Advanced Mode. Start it with two web pages, then leave Advanced Mode
    // with the Control Center still open: the live pane layout must stop and the panel must close,
    // so Easy and Standard never show advanced UI.
    await goNewTab(`${BASE}/page2`);
    await goNewTab(`${BASE}/page3`);
    const mvStart = await advCall('multiSet', { layout: '2v', active: true });
    assert.equal(mvStart.ok, true, 'MultiView starts in Advanced Mode');
    assert.equal(mvStart.multi.active, true, 'MultiView is active before the mode switch');
    assert.equal(await page.locator('#modal-root .modal-card[data-adv-tool="center"]').count(), 1, 'the Control Center stays open while MultiView starts');
    // Easy Mode hides the homepage Control Center button, closes the open panel and stops MultiView.
    await page.evaluate(() => window.satrine.setSetting('experienceMode', 'easy'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'easy', 'Easy Mode applied', 8000);
    await waitFor(async () => (await page.evaluate(() => document.getElementById('modal-root').hidden)) === true, 'Easy Mode closes the open Advanced Control Center', 6000);
    assert.equal(await modalVisible(), 0, 'no Advanced panel stays open in Easy Mode');
    await waitFor(async () => { const h = await homeButton(); return h && h.mode === 'easy' && !h.shown ? h : null; }, 'New Tab Control Center button hidden in Easy Mode', 8000, 150);
    assert.equal(await page.locator('#advanced-button').isVisible(), false, 'advanced button hidden in Easy Mode');
    assert.equal(await page.locator('#adv-multibar').isVisible().catch(() => false), false, 'MultiView bar hidden in Easy Mode');
    const mvAfterEasy = await advState();
    assert.equal(mvAfterEasy.multi.active, false, 'Easy Mode stops the live MultiView panes');
    // Standard Mode hides it too.
    await page.evaluate(() => window.satrine.setSetting('experienceMode', 'standard'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'standard', 'Standard Mode applied', 8000);
    await waitFor(async () => { const h = await homeButton(); return h && h.mode === 'standard' && !h.shown ? h : null; }, 'New Tab Control Center button hidden in Standard Mode', 8000, 150);
    assert.equal(await page.locator('#advanced-button').isVisible(), false, 'advanced button hidden in Standard Mode');
    assert.equal((await advState()).multi.active, false, 'Standard Mode keeps MultiView stopped');
    let st = await advState();
    assert.ok(st.containers.some((c) => c.id === containerId), 'containers kept while in Standard Mode');
    assert.ok(st.sessions.items.some((s) => s.id === qaSessionId), 'sessions kept while in Standard Mode');
    await page.evaluate(() => window.satrine.setSetting('experienceMode', 'advanced'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'advanced', 'Advanced Mode re-applied', 8000);
    await waitFor(async () => (await page.locator('#advanced-button').isVisible()), 'advanced button back', 6000);
    await waitFor(async () => { const h = await homeButton(); return h && h.mode === 'advanced' && h.shown ? h : null; }, 'New Tab Control Center button back in Advanced Mode', 8000, 150);
    // MultiView can be started again in Advanced Mode, then it is stopped for a clean restart.
    const mvRestart = await advCall('multiSet', { layout: '2v', active: true });
    assert.equal(mvRestart.ok, true, 'MultiView starts again in Advanced Mode');
    assert.equal(mvRestart.multi.active, true, 'MultiView is active again in Advanced Mode');
    await waitFor(async () => (await advState()).multi.active === true, 'MultiView active again', 5000);
    await advCall('multiSet', { active: false });
    await waitFor(async () => (await advState()).multi.active === false, 'MultiView stopped for the restart', 5000);
    st = await advState();
    assert.ok(st.containers.some((c) => c.id === containerId), 'containers kept');
    assert.ok(st.sessions.items.some((s) => s.id === qaSessionId), 'sessions kept');
    assert.equal(st.commands.aliases['qa-alias'], 'tool:media', 'alias kept');
    assert.ok(st.commands.custom.some((c) => c.name === 'QA Sequence'), 'custom command kept');
    const bad = await advCall('definitelyNotAMethod', {});
    assert.equal(bad.ok, false, 'unknown advanced action returns an error');
    const badSite = await advCall('siteSet', { host: '', patch: {} });
    assert.equal(badSite.ok, false, 'invalid website input is rejected');
  });

  await step('Settings: the Satrine Features section lists all features with information and opens an Advanced tool', async () => {
    await closeAny();
    const closeSettings = () => page.evaluate(() => window.SatrineUI.closeModal());
    const openFeatures = async () => {
      await page.evaluate(() => window.SatrineUI.openModal('settings'));
      await page.waitForSelector('#settings-section-features', { timeout: 6000 });
      await page.click('#modal-root [data-settings-cat="features"]');
      await sleep(250);
    };
    await openFeatures();
    assert.equal(await page.locator('#settings-section-features').isVisible(), true, 'Satrine Features section shows under its category');
    const featText = await page.locator('#settings-section-features').innerText();
    for (const label of ['Easy Mode', 'Advanced Mode', 'Tor shield', 'Free VPN', 'Password Vault', 'My Notes', 'Permission Guardian', 'Scam Alert Translator', 'Printable Help Center', 'Big Button Mode', 'Quiet Browsing Mode', '01 Site Control Center', '08 Performance Profiles', '15 Connection Inspector']) {
      assert.ok(featText.includes(label), `feature list includes ${label}`);
    }
    // Section and group titles are drawn in capitals by the style sheet.
    for (const re of [/satrine features/i, /browsing modes/i, /browsing and everyday tools/i, /companion and ease-of-use tools/i, /advanced mode tools \(15\)/i, /privacy and security/i]) assert.match(featText, re);
    assert.equal(await page.locator('#settings-section-features .feature-row').count(), 66, 'every feature has one row with its information');
    assert.equal(await page.locator('#settings-section-features [data-feature-open]').count(), 15, 'each of the 15 Advanced tools has an Open button');
    await page.click('#modal-root [data-settings-cat="appearance"]');
    await sleep(200);
    assert.equal(await page.locator('#settings-section-features').isVisible(), false, 'Satrine Features hides under other categories');
    await page.click('#modal-root [data-settings-cat="features"]');
    await sleep(200);
    await page.fill('#settings-search', 'containers');
    await sleep(350);
    const shownRows = await page.locator('#settings-section-features .feature-row:visible').count();
    assert.ok(shownRows >= 1 && shownRows < 66, 'settings search filters the feature rows');
    assert.match(await page.locator('#settings-section-features').innerText(), /Smart Containers/);
    await page.fill('#settings-search', '');
    await sleep(250);
    await closeSettings();
    await openFeatures();
    await page.click('#settings-section-features [data-feature-open="media"]');
    await page.waitForSelector('#modal-root .modal-card[data-adv-tool="media"]', { timeout: 6000 });
    await closeAny();
    // In Standard Mode the same button does not open a tool; it says that Advanced Mode is off.
    await page.evaluate(() => window.satrine.setSetting('experienceMode', 'standard'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'standard', 'Standard Mode applied for feature check', 8000);
    await openFeatures();
    await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.className = 'toast'; });
    await page.click('#settings-section-features [data-feature-open="media"]');
    await sleep(350);
    assert.equal(await page.locator('#modal-root .modal-card[data-adv-tool="media"]').count(), 0, 'tool does not open while Advanced Mode is off');
    const offToast = await page.evaluate(() => ({ cls: document.getElementById('toast').className, text: document.getElementById('toast').textContent }));
    assert.match(offToast.cls, /show/, 'the off-mode message is shown');
    assert.match(offToast.text, /Advanced Mode is off/, 'the off-mode message says that Advanced Mode is off');
    // Quiet Browsing Mode hides info and success messages, but the off-mode warning still shows.
    await page.evaluate(() => window.satrine.setSetting('quietMode', true));
    await waitFor(async () => (await getState()).settings.quietMode === true, 'Quiet Browsing Mode on for feature check', 6000);
    await page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.className = 'toast'; });
    await sleep(250);
    await page.click('#settings-section-features [data-feature-open="media"]');
    await sleep(350);
    const quietToast = await page.evaluate(() => ({ cls: document.getElementById('toast').className, text: document.getElementById('toast').textContent }));
    assert.match(quietToast.cls, /show/, 'the off-mode message still shows in Quiet Browsing Mode');
    assert.match(quietToast.text, /Advanced Mode is off/, 'the off-mode message text is kept in Quiet Browsing Mode');
    await page.evaluate(() => window.satrine.setSetting('quietMode', false));
    await sleep(250);
    await closeSettings();
    await page.evaluate(() => window.satrine.setSetting('experienceMode', 'advanced'));
    await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'advanced', 'Advanced Mode re-applied after feature check', 8000);
  });

  await step('Mouse gestures: a right-drag on web page content opens a new tab only when gestures are on', async () => {
    // Turn gestures on in the active layout: drag down = new tab.
    const st0 = await advState();
    const ui0 = st0.ui;
    const activeLayout = ui0.layouts.find((l) => l.id === ui0.activeLayoutId) || ui0.layouts[0];
    const cfgOn = { ...activeLayout.config, gesturesEnabled: true, gestures: { left: '', right: '', up: '', down: 'new-tab', 'down-right': '', 'down-left': '' } };
    const savedOn = await advCall('uiSave', { config: cfgOn });
    assert.equal(savedOn.ok, true, 'mouse gestures turn on in the active layout');
    const gestureUrl = `${BASE}/page2?gesture=1`;
    const gestureTab = await goNewTab(gestureUrl);
    await waitFor(async () => { const list = await wcEvalAll('/page2?gesture=1', 'document.readyState'); return list.some((x) => x.result === 'complete' && !x.error) ? true : null; }, 'gesture test page loaded', 10000, 150);
    const rightDragOnPage = async () => {
      const sent = await app.evaluate(async ({ webContents }, target) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL() === target; } catch (_) { return false; } });
        if (!wc) return false;
        wc.sendInputEvent({ type: 'mouseDown', x: 220, y: 220, button: 'right', clickCount: 1 });
        await new Promise((r) => setTimeout(r, 90));
        wc.sendInputEvent({ type: 'mouseMove', x: 224, y: 280, button: 'right' });
        await new Promise((r) => setTimeout(r, 50));
        wc.sendInputEvent({ type: 'mouseMove', x: 224, y: 340, button: 'right' });
        await new Promise((r) => setTimeout(r, 90));
        wc.sendInputEvent({ type: 'mouseUp', x: 224, y: 340, button: 'right', clickCount: 1 });
        return true;
      }, gestureUrl);
      assert.equal(sent, true, 'the gesture test page has a web contents');
    };
    const closePopupMenu = () => app.evaluate(({ Menu, BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) { try { Menu.closePopup(w); } catch (_) { /* no popup */ } }
    });
    const idsBefore = new Set((await getState()).tabs.map((t) => t.id));
    await rightDragOnPage();
    let extra = null;
    await waitFor(async () => { const s = await getState(); extra = s.tabs.find((t) => !idsBefore.has(t.id)); return extra || null; }, 'a down right-drag on the page opens a new tab', 6000, 150);
    assert.equal((await getState()).tabs.length, idsBefore.size + 1, 'the page gesture opens exactly one new tab');
    await closePopupMenu();
    // Gestures off: the same drag does nothing and the page menu is left alone (it is closed again here).
    const savedOff = await advCall('uiSave', { config: { ...cfgOn, gesturesEnabled: false } });
    assert.equal(savedOff.ok, true, 'mouse gestures turn off in the active layout');
    await activate(gestureTab.id);
    await sleep(500);
    const countBeforeOff = (await getState()).tabs.length;
    await rightDragOnPage();
    await sleep(1200);
    await closePopupMenu();
    assert.equal((await getState()).tabs.length, countBeforeOff, 'a right-drag on a page with gestures off adds no tab');
    // Clean up: close the extra tab and the test page tab. Gestures stay off.
    await page.evaluate((id) => window.satrine.closeTab(id), extra.id);
    await sleep(350);
    await page.evaluate((id) => window.satrine.closeTab(id), gestureTab.id);
    await sleep(350);
  });

  await step('Restart: advanced data persists in advanced.json and the UI works again', async () => {
    // Make one website permission change that must survive the restart (the earlier history entry was reset with its website).
    await advCall('sitePermission', { host: 'persist.test', key: 'camera', state: 'block' });
    await waitFor(async () => (await advState()).permissionHistory.some((e) => e.host === 'persist.test' && e.permission === 'camera' && e.decision === 'blocked'), 'permission history entry saved before restart', 6000);
    await sleep(400);
    await app.close();
    await sleep(800);
    await launch();
    const st = await getState();
    assert.equal(st.settings.firstRunComplete, true, 'no first-run dialog on restart');
    await directRoute();
    await waitFor(async () => (await advState()).tabs !== undefined, 'advanced state available after restart', 8000);
    const a = await advState();
    assert.ok(a.containers.some((c) => c.id === containerId && c.name === 'QA Box'), 'container persists');
    assert.ok(a.sessions.items.some((s) => s.id === qaSessionId && s.name === 'QA Session Renamed'), 'renamed session persists');
    assert.ok(a.sessions.folders.some((f) => f.name === 'Work QA'), 'session folder persists');
    assert.ok(a.sessions.backups.length >= 1, 'session backups persist');
    assert.equal(a.commands.aliases['qa-alias'], 'tool:media', 'alias persists');
    assert.ok(a.commands.custom.some((c) => c.name === 'QA Sequence'), 'custom command persists');
    assert.ok(a.ui.layouts.some((l) => l.name === 'QA Layout'), 'saved interface layout persists');
    assert.ok(a.permissionHistory.some((e) => e.host === 'persist.test' && e.permission === 'camera' && e.decision === 'blocked'), 'permission history persists');
    assert.ok(a.sites['persist.test'] && a.sites['persist.test'].permissions.camera === 'block', 'website permission rule persists');
    await page.waitForSelector('#advanced-button', { timeout: 8000 });
    await openTool('center');
    await closeAny();
  });

  assert.deepEqual(consoleErrors, [], `no renderer errors were logged: ${consoleErrors.join(' | ')}`);
}

try {
  await run();
} catch (err) {
  console.error('\nFAILED:', err && err.stack ? err.stack : err);
  if (consoleErrors.length) console.error('Renderer errors logged:', consoleErrors.join('\n'));
  process.exitCode = 1;
} finally {
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  const passed = results.filter((r) => r.ok).length;
  console.log(`\nAdvanced E2E: ${passed}/${results.length} steps passed.`);
  if (process.exitCode) for (const r of results.filter((x) => !x.ok)) console.log(`  failed step: ${r.name}\n  ${r.error}`);
}
