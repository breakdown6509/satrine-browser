// Bookmarks bar overflow end-to-end check: the "More bookmarks" arrow (») appears when the bar
// is full, lists the hidden bookmarks in a native menu, opens one, and hides again when every
// bookmark fits. Runs against the development app (node test/bookmark-overflow-e2e.mjs) or a
// packaged build with SATRINE_E2E_EXE. Uses a local test server only (no Internet needed).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-bm-overflow-'));
const USER_DATA = path.join(TEST_ROOT, 'data');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.writeFileSync(path.join(USER_DATA, 'settings.json'), JSON.stringify({
  welcomeSeen: true, firstRunComplete: true, torEnabled: false, vpnEnabled: false, blockAds: false, showBookmarksBar: true,
}));

let fails = 0;
function check(ok, label) {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}

// A tiny official-looking 16 px website icon (blue tile with a white square) served by the first
// local website at /official-icon.png and declared with <link rel="icon"> in its pages.
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}
function makeIconPng(size = 16) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const inside = x >= 5 && x <= 10 && y >= 5 && y <= 10;
      raw[row + 1 + x * 3] = inside ? 0xff : 0x2f;
      raw[row + 2 + x * 3] = inside ? 0xff : 0x7b;
      raw[row + 3 + x * 3] = inside ? 0xff : 0xd6;
    }
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', header), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
}
const ICON_PNG = makeIconPng(16);

let iconRequests = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/official-icon.png') {
    iconRequests += 1;
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': ICON_PNG.length, 'cache-control': 'no-store' });
    res.end(ICON_PNG);
    return;
  }
  if (url.pathname === '/favicon.ico') {
    res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    res.end('no icon file');
    return;
  }
  const name = `Page ${req.url.replace('/', '')}`;
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><link rel="icon" type="image/png" href="/official-icon.png"></head><body><h1>${name}</h1></body></html>`);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${server.address().port}`;
// A second local website on its own port (own origin) that has no icon at all.
const serverNoIcon = http.createServer((req, res) => {
  if (req.url === '/favicon.ico' || req.url === '/') {
    res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    res.end('no icon file');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end('<!doctype html><html><head><meta charset="utf-8"><title>No Icon Website</title></head><body><h1>No icon website</h1></body></html>');
});
await new Promise((resolve) => serverNoIcon.listen(0, '127.0.0.1', resolve));
const BASE2 = `http://127.0.0.1:${serverNoIcon.address().port}`;
// A third local website publishes no icon link; its icon is only at /favicon.ico.
const serverIco = http.createServer((req, res) => {
  if (req.url === '/favicon.ico') {
    res.writeHead(200, { 'content-type': 'image/x-icon', 'content-length': ICON_PNG.length, 'cache-control': 'no-store' });
    res.end(ICON_PNG);
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end('<!doctype html><html><head><meta charset="utf-8"><title>Ico Website</title></head><body><h1>Ico website</h1></body></html>');
});
await new Promise((resolve) => serverIco.listen(0, '127.0.0.1', resolve));
const BASE_ICO = `http://127.0.0.1:${serverIco.address().port}`;
// A fourth local website declares an icon file with a PNG signature but broken image data.
const BROKEN_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('this is not a real png image at all')]);
const serverBroken = http.createServer((req, res) => {
  if (req.url === '/broken.png') {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': BROKEN_PNG.length, 'cache-control': 'no-store' });
    res.end(BROKEN_PNG);
    return;
  }
  if (req.url === '/favicon.ico') {
    res.writeHead(404, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    res.end('no icon file');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end('<!doctype html><html><head><meta charset="utf-8"><title>Broken Icon Website</title><link rel="icon" type="image/png" href="/broken.png"></head><body><h1>Broken icon website</h1></body></html>');
});
await new Promise((resolve) => serverBroken.listen(0, '127.0.0.1', resolve));
const BASE_BROKEN = `http://127.0.0.1:${serverBroken.address().port}`;

async function getState(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return null;
    try { return await win.webContents.executeJavaScript('window.satrine.getState()'); } catch (_) { return null; }
  });
}

async function waitForState(app, predicate, label, timeout = 12000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeout) {
    last = await getState(app);
    if (last && predicate(last)) return last;
    await sleep(200);
  }
  check(false, `${label} (timeout)`);
  return last;
}

async function newTabInfo(app, script) {
  return app.evaluate(async ({ webContents }, code) => {
    for (const wc of webContents.getAllWebContents()) {
      try {
        if (!wc.getURL().includes('newtab.html')) continue;
        const res = await wc.executeJavaScript(code);
        if (res) return res;
      } catch (_) { /* ignore loading views */ }
    }
    return null;
  }, script);
}

async function barInfo(page) {
  return page.evaluate(() => {
    const bar = document.getElementById('bookmarks-bar');
    if (!bar) return null;
    const track = bar.querySelector('.bm-track');
    const more = bar.querySelector('.bm-more');
    const manage = bar.querySelector('.bm-manage');
    const chips = [...bar.querySelectorAll('.bm-chip')];
    const visible = chips.filter((chip) => !chip.classList.contains('bm-chip-hidden'));
    const hidden = chips.filter((chip) => chip.classList.contains('bm-chip-hidden'));
    const t = track ? track.getBoundingClientRect() : null;
    const lastVisible = visible.length ? visible[visible.length - 1].getBoundingClientRect() : null;
    const moreRect = more ? more.getBoundingClientRect() : null;
    return {
      hiddenAttr: bar.hidden,
      track: Boolean(track),
      more: Boolean(more),
      moreHidden: more ? more.hidden : null,
      moreLabel: more ? more.getAttribute('aria-label') : '',
      moreTitle: more ? more.title : '',
      moreHasPopup: more ? more.getAttribute('aria-haspopup') : '',
      moreExpanded: more ? more.getAttribute('aria-expanded') : '',
      manageRect: manage ? { w: Math.round(manage.getBoundingClientRect().width), h: Math.round(manage.getBoundingClientRect().height) } : null,
      moreBeforeManage: Boolean(more && manage && (more.compareDocumentPosition(manage) & Node.DOCUMENT_POSITION_FOLLOWING)),
      manageVisible: Boolean(manage && manage.getBoundingClientRect().width > 0),
      total: chips.length,
      visible: visible.length,
      hidden: hidden.length,
      hiddenTitles: hidden.map((chip) => chip.querySelector('.bm-title').textContent),
      hiddenUrls: hidden.map((chip) => chip.dataset.url),
      favicons: chips.filter((chip) => Boolean(chip.querySelector('.bm-letter.has-favicon img'))).length,
      letters: chips.filter((chip) => { const el = chip.querySelector('.bm-letter'); return Boolean(el && !el.classList.contains('has-favicon')); }).length,
      iconBox: (() => { const el = chips[0] && chips[0].querySelector('.bm-letter'); if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; })(),
      contiguous: visible.every((chip, i) => Number(chip.dataset.bmIndex) === i),
      lastVisibleRight: lastVisible ? lastVisible.right : 0,
      lastVisibleLeft: lastVisible ? lastVisible.left : 0,
      trackLeft: t ? t.left : 0,
      trackRight: t ? t.right : 0,
      barClientWidth: bar.clientWidth,
      barScrollWidth: bar.scrollWidth,
      moreRect: moreRect ? { w: Math.round(moreRect.width), h: Math.round(moreRect.height) } : null,
    };
  });
}

const env = { ...process.env, SATRINE_USER_DATA: USER_DATA };
delete env.ELECTRON_RUN_AS_NODE;
delete env.SATRINE_E2E_EXE;
const opts = { cwd: ROOT, env, timeout: 60000 };
if (EXE) { opts.executablePath = EXE; opts.args = []; } else { opts.args = [ROOT]; }
const app = await electron.launch(opts);
let app2 = null;
try {
  // A packaged or installed build can list the new tab view before the browser UI window.
  let page = await app.firstWindow();
  for (let i = 0; i < 40 && !String(page.url()).includes('app/index.html'); i += 1) {
    const mainPage = app.windows().find((p) => String(p.url()).includes('app/index.html'));
    if (mainPage) { page = mainPage; break; }
    await sleep(250);
  }
  await page.waitForSelector('#address-input', { timeout: 30000 });
  await sleep(1200);

  // Make the window narrow enough that the bookmarks bar fills up.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
    if (w) w.setSize(980, 700);
  });
  await sleep(700);

  // 1. Add 12 bookmarks with long titles.
  const bookmarks = Array.from({ length: 12 }, (_, i) => ({
    url: `${BASE}/site-${i + 1}`,
    title: `Overflow Bookmark ${String(i + 1).padStart(2, '0')}`,
  }));
  for (const b of bookmarks) await page.evaluate(({ url, title }) => window.satrine.addBookmark(url, title), b);
  await waitForState(app, (s) => (s.bookmarks || []).length === 12, 'all 12 bookmarks are saved');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-chip').length === 12, null, { timeout: 8000 });
  await sleep(700);

  // 1a. The first local website declares an icon: it is fetched and shown instead of letters.
  const withIcons = await waitForState(app, (s) => Boolean(s.bookmarkIcons && String(s.bookmarkIcons[BASE] || '').startsWith('data:image/png;base64,')), 'the website icon is loaded from the local test website');
  const iconUrl = withIcons && withIcons.bookmarkIcons ? withIcons.bookmarkIcons[BASE] : '';
  check(iconUrl.startsWith('data:image/png;base64,'), 'the website icon is a PNG data URL from the declared link');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-letter.has-favicon img').length === 12, null, { timeout: 8000 });

  let info = await barInfo(page);
  check(Boolean(info && info.favicons === 12 && info.letters === 0), `the bookmarks bar shows the website icon on every bookmark instead of a letter (${info && info.favicons} icons, ${info && info.letters} letters)`);
  check(Boolean(info && info.iconBox && info.iconBox.w === 17 && info.iconBox.h === 17), `the website icon keeps the 17x17 px badge size (${info && info.iconBox ? `${info.iconBox.w}x${info.iconBox.h}` : '?'})`);
  const barIconSrc = await page.evaluate(() => { const img = document.querySelector('#bookmarks-bar .bm-letter.has-favicon img'); return img ? { src: img.src, complete: img.complete, naturalWidth: img.naturalWidth } : null; });
  check(Boolean(barIconSrc && barIconSrc.src === iconUrl && barIconSrc.complete && barIconSrc.naturalWidth > 0), 'the bookmark website icon image is loaded in the bar');
  check(Boolean(info && info.hiddenAttr === false && info.track && info.more && info.manageVisible), 'the bookmarks bar shows its track, the More button and the manage button');
  check(Boolean(info && info.moreHidden === false && info.moreRect && info.moreRect.w > 0 && info.moreRect.h > 0), `the » More bookmarks arrow shows when the bar is full (${info && info.moreRect ? `${info.moreRect.w}x${info.moreRect.h} px` : 'missing'})`);
  check(Boolean(info && info.moreHasPopup === 'menu' && /More bookmarks/.test(info.moreLabel) && /More bookmarks/.test(info.moreTitle)), `the arrow says More bookmarks (${info && info.moreLabel})`);
  check(Boolean(info && info.moreBeforeManage === true), 'the arrow sits to the left of the manage bookmarks button');
  check(Boolean(info && info.hidden >= 1 && info.visible >= 1 && info.visible + info.hidden === 12), `some bookmarks are shown and the rest are hidden (${info && info.visible} shown, ${info && info.hidden} hidden)`);
  check(Boolean(info && info.moreLabel.includes(`(${info.hidden} not shown)`)), `the arrow label gives the hidden count (${info && info.moreLabel})`);
  check(Boolean(info && info.contiguous === true), 'the first bookmarks are the ones shown in the bar');
  check(Boolean(info && info.lastVisibleRight <= info.trackRight + 1.5 && info.lastVisibleLeft >= info.trackLeft - 1.5), 'the last shown bookmark fits inside the bar track');
  check(Boolean(info && info.barScrollWidth <= info.barClientWidth + 1), `the bar has no horizontal scroll (${info && info.barScrollWidth} <= ${info && info.barClientWidth})`);

  // 2. Click the arrow: the native menu gets the hidden bookmarks, in order, with icons.
  await app.evaluate(({ Menu }) => {
    globalThis.__bmMenuTemplate = null;
    globalThis.__bmPopup = null;
    Menu.buildFromTemplate = (template) => {
      globalThis.__bmMenuTemplate = template;
      return { popup: (options) => { globalThis.__bmPopup = options || {}; } };
    };
  });
  await page.click('#bookmarks-bar .bm-more');
  let menu = null;
  for (let i = 0; i < 30; i += 1) {
    menu = await app.evaluate(() => ({
      labels: (globalThis.__bmMenuTemplate || []).map((x) => x.label),
      hasClick: (globalThis.__bmMenuTemplate || []).length > 0 && (globalThis.__bmMenuTemplate || []).every((x) => typeof x.click === 'function'),
      icons: (globalThis.__bmMenuTemplate || []).map((x) => Boolean(x.icon && typeof x.icon.isEmpty === 'function' && !x.icon.isEmpty())),
      iconsPng: (globalThis.__bmMenuTemplate || []).every((x) => { try { const size = x.icon && typeof x.icon.getSize === 'function' ? x.icon.getSize() : null; const png = x.icon && typeof x.icon.toPNG === 'function' ? x.icon.toPNG() : null; return Boolean(png && png.length > 0 && size && size.width === 32 && size.height === 32); } catch (_) { return false; } }),
      popupWindow: Boolean(globalThis.__bmPopup && globalThis.__bmPopup.window),
      popupX: globalThis.__bmPopup ? globalThis.__bmPopup.x : null,
      popupY: globalThis.__bmPopup ? globalThis.__bmPopup.y : null,
    }));
    if (menu.labels.length) break;
    await sleep(200);
  }
  info = await barInfo(page);
  check(Boolean(menu && menu.labels.length === info.hidden && info.hidden >= 1), `the More menu lists exactly the hidden bookmarks (${menu ? menu.labels.length : 0} of ${info ? info.hidden : '?'})`);
  check(Boolean(menu && JSON.stringify(menu.labels) === JSON.stringify(info.hiddenTitles)), `the menu labels match the hidden bookmarks in bar order (${menu ? menu.labels.join(', ') : ''})`);
  check(Boolean(menu && menu.hasClick === true), 'every menu item can open its bookmark');
  check(Boolean(menu && menu.icons.length > 0 && menu.icons.every(Boolean)), 'every menu item has an icon');
  check(Boolean(menu && menu.iconsPng === true), 'every menu item uses a 32 px PNG icon (the website icon when the website has one)');
  check(Boolean(menu && menu.popupWindow === true && Number.isFinite(menu.popupX) && Number.isFinite(menu.popupY)), `the menu opens under the arrow (${menu && menu.popupX}, ${menu && menu.popupY})`);
  check(Boolean(menu && menu.labels.length <= 160), 'the menu is never longer than 160 items');
  info = await barInfo(page);
  check(info && info.moreExpanded === 'true', 'the arrow shows pressed while the More menu is open');

  // 3. Choose the first hidden bookmark: Satrine opens it in the active tab.
  const targetUrl = info.hiddenUrls[0];
  await app.evaluate(() => { globalThis.__bmMenuTemplate[0].click(); });
  await waitForState(app, (s) => {
    const t = (s.tabs || []).find((x) => x.id === s.activeTabId);
    return Boolean(t && String(t.url || '').startsWith(targetUrl));
  }, 'clicking a hidden bookmark in the More menu opens it in the active tab');
  await sleep(900);
  const opened = await getState(app);
  const active = opened && (opened.tabs || []).find((x) => x.id === opened.activeTabId);
  check(Boolean(active && String(active.url || '').startsWith(targetUrl)), `the hidden bookmark opened in the current tab (${active && active.url})`);

  // 3b. Close the menu: the arrow is no longer pressed. Ctrl+click on a menu item opens a new tab.
  await app.evaluate(() => { if (globalThis.__bmPopup && typeof globalThis.__bmPopup.callback === 'function') globalThis.__bmPopup.callback(); });
  let closed = null;
  for (let i = 0; i < 20; i += 1) {
    closed = await barInfo(page);
    if (closed && closed.moreExpanded === 'false') break;
    await sleep(150);
  }
  check(Boolean(closed && closed.moreExpanded === 'false'), 'the arrow is not pressed after the More menu closes');
  const tabsBefore = opened ? opened.tabs.length : 0;
  await app.evaluate(() => { globalThis.__bmMenuTemplate[0].click(null, null, { ctrlKey: true }); });
  await waitForState(app, (s) => {
    const t = (s.tabs || []).find((x) => x.id === s.activeTabId);
    return (s.tabs || []).length === tabsBefore + 1 && Boolean(t && String(t.url || '').startsWith(targetUrl));
  }, 'Ctrl+click on a hidden bookmark opens it in a new tab');
  const afterCtrl = await getState(app);
  const ctrlTab = afterCtrl && (afterCtrl.tabs || []).find((x) => x.id === afterCtrl.activeTabId);
  check(Boolean(afterCtrl && afterCtrl.tabs.length === tabsBefore + 1 && ctrlTab && String(ctrlTab.url || '').startsWith(targetUrl)), `Ctrl+click opened a new tab with the hidden bookmark (${afterCtrl && afterCtrl.tabs.length} tabs, ${ctrlTab && ctrlTab.url})`);

  // 4. Remove most bookmarks: the arrow disappears and every chip fits again.
  const current = await getState(app);
  const keepIds = new Set((current.bookmarks || []).slice(0, 2).map((b) => b.id));
  const removeIds = (current.bookmarks || []).filter((b) => !keepIds.has(b.id)).map((b) => b.id);
  await page.evaluate((ids) => Promise.all(ids.map((id) => window.satrine.removeBookmark(id))), removeIds);
  await waitForState(app, (s) => (s.bookmarks || []).length === 2, 'only 2 bookmarks remain');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-chip').length === 2, null, { timeout: 8000 });
  await sleep(500);
  info = await barInfo(page);
  check(Boolean(info && info.moreHidden === true && info.hidden === 0 && info.visible === 2), 'with 2 bookmarks every chip shows and the arrow hides');
  check(Boolean(info && info.barScrollWidth <= info.barClientWidth + 1), 'the bar still has no horizontal scroll');

  // 5. Add 10 short bookmarks: full at 980 px, then wider the bar shows more (and all fit on a
  // screen that can hold the 1380 px window).
  for (let i = 1; i <= 10; i += 1) {
    await page.evaluate(({ url, title }) => window.satrine.addBookmark(url, title), { url: `${BASE}/short-${i}`, title: `Short ${String(i).padStart(2, '0')}` });
  }
  await waitForState(app, (s) => (s.bookmarks || []).length === 12, '12 bookmarks are saved again');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-chip').length === 12, null, { timeout: 8000 });
  await sleep(700);
  const narrow = await barInfo(page);
  check(Boolean(narrow && narrow.moreHidden === false && narrow.hidden >= 1 && narrow.visible + narrow.hidden === 12), `at 980 px the bar overflows again (${narrow && narrow.visible} shown, ${narrow && narrow.hidden} hidden)`);

  // 5b. Easy Mode makes the arrow and the manage button the same 36x36 px size.
  await page.evaluate(() => window.satrine.setSetting('experienceMode', 'easy'));
  await sleep(900);
  let easy = await barInfo(page);
  for (let i = 0; i < 12 && !(easy && easy.moreRect && easy.moreRect.w === 36); i += 1) { await sleep(200); easy = await barInfo(page); }
  check(Boolean(easy && easy.moreHidden === false && easy.moreRect && easy.moreRect.w === 36 && easy.moreRect.h === 36 && easy.manageRect && easy.manageRect.w === 36 && easy.manageRect.h === 36), `Easy Mode makes the arrow and manage button the same size (${easy && easy.moreRect ? `${easy.moreRect.w}x${easy.moreRect.h}` : '?'} vs ${easy && easy.manageRect ? `${easy.manageRect.w}x${easy.manageRect.h}` : '?'})`);
  check(Boolean(easy && easy.lastVisibleRight <= easy.trackRight + 1.5 && easy.barScrollWidth <= easy.barClientWidth + 1), 'Easy Mode still fits the chips inside the bar with no horizontal scroll');
  await page.evaluate(() => window.satrine.setSetting('experienceMode', 'standard'));
  await sleep(700);
  const work = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workAreaSize);
  const wideWidth = Math.min(1380, Math.max(980, (work && work.width ? work.width : 1380) - 20));
  await app.evaluate(({ BrowserWindow }, width) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
    if (w) w.setSize(width, 820);
  }, wideWidth);
  await sleep(900);
  let wide = await barInfo(page);
  if (wideWidth >= 1200) {
    for (let i = 0; i < 20 && wide.moreHidden !== true; i += 1) { await sleep(250); wide = await barInfo(page); }
    check(Boolean(wide && wide.moreHidden === true && wide.hidden === 0 && wide.visible === 12), `at ${wideWidth} px every bookmark fits and the arrow hides (${wide && wide.visible} shown, ${wide && wide.hidden} hidden)`);
  } else {
    check(Boolean(wide && wide.visible >= narrow.visible), `at ${wideWidth} px the bar shows at least as many bookmarks as at 980 px (${wide && wide.visible} >= ${narrow && narrow.visible})`);
  }
  check(Boolean(wide && wide.barScrollWidth <= wide.barClientWidth + 1), 'the wide bar has no horizontal scroll');

  // 6. A website without an icon keeps the letter badge; the website with an icon keeps its icon.
  const noIconBookmarks = [{ url: `${BASE2}/page-1`, title: 'No Icon One' }, { url: `${BASE2}/page-2`, title: 'No Icon Two' }];
  for (const b of noIconBookmarks) await page.evaluate(({ url, title }) => window.satrine.addBookmark(url, title), b);
  await waitForState(app, (s) => (s.bookmarks || []).length === 14, '14 bookmarks are saved (2 on a website without an icon)');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-chip').length === 14, null, { timeout: 8000 });
  await sleep(900);
  const stateFallback = await getState(app);
  check(Boolean(stateFallback && stateFallback.bookmarkIcons && stateFallback.bookmarkIcons[BASE] === iconUrl && !stateFallback.bookmarkIcons[BASE2]), 'icons exist for the website that has one and not for the website without one');
  let cacheFile = null;
  for (let i = 0; i < 40; i += 1) {
    try { cacheFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'bookmark-icons.json'), 'utf8')); } catch (_) { cacheFile = null; }
    if (cacheFile && cacheFile.icons && cacheFile.icons[BASE] && cacheFile.icons[BASE].dataUrl === iconUrl && cacheFile.misses && cacheFile.misses[BASE2]) break;
    await sleep(250);
  }
  check(Boolean(cacheFile && cacheFile.icons && cacheFile.icons[BASE] && cacheFile.icons[BASE].dataUrl === iconUrl), 'the website icon is saved in bookmark-icons.json for the next start');
  check(Boolean(cacheFile && cacheFile.misses && Number(cacheFile.misses[BASE2]) > 0), 'a website without an icon is remembered so it is not asked again at once');
  const mixed = await page.evaluate((base2) => {
    const chips = [...document.querySelectorAll('#bookmarks-bar .bm-chip')];
    const left = chips.filter((chip) => String(chip.dataset.url || '').startsWith(base2));
    const right = chips.filter((chip) => !String(chip.dataset.url || '').startsWith(base2));
    return {
      leftCount: left.length,
      leftLetters: left.map((chip) => { const el = chip.querySelector('.bm-letter'); return el && !el.classList.contains('has-favicon') ? el.textContent : ''; }),
      leftHasImg: left.some((chip) => Boolean(chip.querySelector('.bm-letter.has-favicon img'))),
      rightCount: right.length,
      rightWithImg: right.filter((chip) => Boolean(chip.querySelector('.bm-letter.has-favicon img'))).length,
    };
  }, BASE2);
  check(Boolean(mixed && mixed.leftCount === 2 && mixed.leftLetters.join('') === 'NN' && !mixed.leftHasImg && mixed.rightCount === 12 && mixed.rightWithImg === 12), 'a website without an icon keeps the letter badge while the other bookmarks show the website icon');

  // 7. The More menu still lists the hidden bookmarks with 32 px PNG icons when the bar is full.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
    if (w) w.setSize(980, 820);
  });
  await sleep(700);
  await app.evaluate(({ Menu }) => {
    globalThis.__bmMenuTemplate = null;
    globalThis.__bmPopup = null;
    Menu.buildFromTemplate = (template) => {
      globalThis.__bmMenuTemplate = template;
      return { popup: (options) => { globalThis.__bmPopup = options || {}; } };
    };
  });
  let mixedBar = await barInfo(page);
  for (let i = 0; i < 12 && !(mixedBar && mixedBar.moreHidden === false); i += 1) { await sleep(250); mixedBar = await barInfo(page); }
  await page.click('#bookmarks-bar .bm-more');
  let mixedMenu = null;
  for (let i = 0; i < 30; i += 1) {
    mixedMenu = await app.evaluate(() => ({
      labels: (globalThis.__bmMenuTemplate || []).map((x) => x.label),
      iconsPng: (globalThis.__bmMenuTemplate || []).every((x) => { try { const size = x.icon && typeof x.icon.getSize === 'function' ? x.icon.getSize() : null; const png = x.icon && typeof x.icon.toPNG === 'function' ? x.icon.toPNG() : null; return Boolean(png && png.length > 0 && size && size.width === 32 && size.height === 32); } catch (_) { return false; } }),
    }));
    if (mixedMenu.labels.length) break;
    await sleep(200);
  }
  check(Boolean(mixedMenu && mixedBar && mixedBar.hidden >= 1 && mixedMenu.labels.length === mixedBar.hidden && mixedMenu.iconsPng === true), `the More menu lists the hidden bookmarks with PNG icons after mixed icons arrive (${mixedMenu ? mixedMenu.labels.length : 0} of ${mixedBar ? mixedBar.hidden : '?'})`);
  await app.evaluate(() => { if (globalThis.__bmPopup && typeof globalThis.__bmPopup.callback === 'function') globalThis.__bmPopup.callback(); });
  await sleep(200);

  // 8. The Bookmarks dialog shows the website icon, or the letter when the website has none.
  await page.click('#bookmarks-bar .bm-manage');
  await page.waitForSelector('#modal-root .list-row', { timeout: 8000 });
  await sleep(200);
  const modalIcons = await page.evaluate((base2) => {
    const rows = [...document.querySelectorAll('#modal-root .list-row')];
    const rowSub = (row) => (row.querySelector('.row-sub') || {}).textContent || '';
    const withImg = rows.filter((row) => Boolean(row.querySelector('.row-favicon.has-favicon img')));
    const noIcon = rows.filter((row) => rowSub(row).startsWith(base2));
    const box = rows[0] && rows[0].querySelector('.row-favicon');
    const rect = box ? box.getBoundingClientRect() : null;
    const firstImg = withImg[0] ? withImg[0].querySelector('.row-favicon.has-favicon img') : null;
    return {
      rows: rows.length,
      withImg: withImg.length,
      noIconCount: noIcon.length,
      noIconLetters: noIcon.map((row) => { const el = row.querySelector('.row-favicon'); return el && !el.classList.contains('has-favicon') ? el.textContent : ''; }),
      imgSrc: firstImg ? firstImg.src : '',
      imgLoaded: Boolean(firstImg && firstImg.complete && firstImg.naturalWidth > 0),
      box: rect ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null,
    };
  }, BASE2);
  check(Boolean(modalIcons && modalIcons.rows === 14 && modalIcons.withImg === 12 && modalIcons.imgSrc === iconUrl && modalIcons.imgLoaded), `the Bookmarks dialog shows the website icon on the 12 bookmarks that have one (${modalIcons && modalIcons.withImg} of ${modalIcons && modalIcons.rows})`);
  check(Boolean(modalIcons && modalIcons.noIconCount === 2 && modalIcons.noIconLetters.join('') === 'NN'), 'the Bookmarks dialog keeps the letter badge for the 2 bookmarks without a website icon');
  check(Boolean(modalIcons && modalIcons.box && modalIcons.box.w === 28 && modalIcons.box.h === 28), `the website icon keeps the 28x28 px dialog badge size (${modalIcons && modalIcons.box ? `${modalIcons.box.w}x${modalIcons.box.h}` : '?'})`);
  await page.keyboard.press('Escape');
  await sleep(300);

  // 9. Homepage favorites: the website icon when available, the letter otherwise.
  const allBookmarks = (await getState(app)).bookmarks || [];
  const iconFavorite = allBookmarks.find((b) => b.title === 'Overflow Bookmark 12') || allBookmarks.find((b) => String(b.url).startsWith(BASE));
  const plainFavorite = allBookmarks.find((b) => b.title === 'No Icon One');
  if (iconFavorite) await page.evaluate((id) => window.satrine.updateBookmark({ id, onHome: true }), iconFavorite.id);
  if (plainFavorite) await page.evaluate((id) => window.satrine.updateBookmark({ id, onHome: true }), plainFavorite.id);
  await waitForState(app, (s) => (s.bookmarks || []).filter((b) => b.onHome).length >= 2, 'an icon favorite and a plain favorite are on the homepage');
  await page.click('#new-tab-button');
  let favInfo = null;
  for (let i = 0; i < 50; i += 1) {
    favInfo = await newTabInfo(app, `(() => {
      const card = document.getElementById('dash-favorites-card');
      if (!card) return null;
      const items = [...card.querySelectorAll('.dash-fav')].map((a) => {
        const img = a.querySelector('.dash-fav-icon.has-icon img');
        const letter = a.querySelector('.dash-fav-icon:not(.has-icon)');
        return {
          name: (a.querySelector('.dash-fav-name') || {}).textContent || '',
          hasImg: Boolean(img), src: img ? img.src : '', loaded: Boolean(img && img.complete && img.naturalWidth > 0),
          letter: letter ? letter.textContent : '',
        };
      });
      return items.length ? { items } : null;
    })()`);
    const withIcon = favInfo && favInfo.items.find((x) => x.name === (iconFavorite && iconFavorite.title));
    const plain = favInfo && favInfo.items.find((x) => x.name === 'No Icon One');
    if (withIcon && withIcon.hasImg && withIcon.loaded && withIcon.src === iconUrl && plain && !plain.hasImg && plain.letter === 'N') break;
    await sleep(250);
  }
  const favWithIcon = favInfo && favInfo.items.find((x) => x.name === (iconFavorite && iconFavorite.title));
  const favPlain = favInfo && favInfo.items.find((x) => x.name === 'No Icon One');
  check(Boolean(favWithIcon && favWithIcon.hasImg && favWithIcon.loaded && favWithIcon.src === iconUrl), 'a homepage favorite with a website icon shows the icon instead of a letter');
  check(Boolean(favPlain && !favPlain.hasImg && favPlain.letter === 'N'), 'a homepage favorite without a website icon keeps its letter');

  // 10. Fallbacks: /favicon.ico is used when a page names no icon, and a broken icon file falls
  // back to the letter badge in the bar and the Bookmarks dialog.
  const extraBookmarks = [{ url: `${BASE_ICO}/`, title: 'Ico Site' }, { url: `${BASE_BROKEN}/`, title: 'Broken Site' }];
  for (const b of extraBookmarks) await page.evaluate(({ url, title }) => window.satrine.addBookmark(url, title), b);
  await waitForState(app, (s) => (s.bookmarks || []).length === 16, '16 bookmarks are saved (one icon only at /favicon.ico, one broken icon)');
  await page.waitForFunction(() => document.querySelectorAll('#bookmarks-bar .bm-chip').length === 16, null, { timeout: 8000 });
  const withExtraIcons = await waitForState(app, (s) => Boolean(s.bookmarkIcons && s.bookmarkIcons[BASE_ICO] && s.bookmarkIcons[BASE_BROKEN]), 'icons are fetched for the /favicon.ico website and the broken icon website');
  const icoIconUrl = withExtraIcons && withExtraIcons.bookmarkIcons ? withExtraIcons.bookmarkIcons[BASE_ICO] : '';
  check(icoIconUrl === iconUrl, 'the /favicon.ico file is used as the website icon when the page names no icon');
  let extraBar = null;
  for (let i = 0; i < 30; i += 1) {
    extraBar = await page.evaluate(({ baseIco, baseBroken }) => {
      const chips = [...document.querySelectorAll('#bookmarks-bar .bm-chip')];
      const find = (base) => chips.find((chip) => String(chip.dataset.url || '').startsWith(base));
      const icoChip = find(baseIco);
      const brokenChip = find(baseBroken);
      const icoImg = icoChip ? icoChip.querySelector('.bm-letter.has-favicon img') : null;
      const brokenBadge = brokenChip ? brokenChip.querySelector('.bm-letter') : null;
      return {
        icoHasImg: Boolean(icoImg), icoLoaded: Boolean(icoImg && icoImg.complete && icoImg.naturalWidth > 0), icoSrc: icoImg ? icoImg.src : '',
        brokenHasImg: Boolean(brokenChip && brokenChip.querySelector('.bm-letter.has-favicon img')),
        brokenLetter: brokenBadge ? brokenBadge.textContent : '', brokenHasFavicon: Boolean(brokenBadge && brokenBadge.classList.contains('has-favicon')),
      };
    }, { baseIco: BASE_ICO, baseBroken: BASE_BROKEN });
    if (extraBar && extraBar.icoHasImg && extraBar.icoLoaded && extraBar.icoSrc === icoIconUrl && !extraBar.brokenHasImg) break;
    await sleep(200);
  }
  check(Boolean(extraBar && extraBar.icoHasImg && extraBar.icoLoaded && extraBar.icoSrc === icoIconUrl), 'the bookmark whose site only has /favicon.ico shows the icon in the bar');
  check(Boolean(extraBar && !extraBar.brokenHasImg && extraBar.brokenLetter === 'B' && !extraBar.brokenHasFavicon), `a broken icon file falls back to the letter badge in the bar (${extraBar && extraBar.brokenHasImg ? 'icon still shown' : `letter ${extraBar && extraBar.brokenLetter}`})`);
  await page.click('#bookmarks-bar .bm-manage');
  await page.waitForSelector('#modal-root .list-row', { timeout: 8000 });
  let dialogExtra = null;
  for (let i = 0; i < 25; i += 1) {
    dialogExtra = await page.evaluate(({ baseIco, baseBroken }) => {
      const rows = [...document.querySelectorAll('#modal-root .list-row')];
      const find = (base) => rows.find((row) => ((row.querySelector('.row-sub') || {}).textContent || '').startsWith(base));
      const icoRow = find(baseIco);
      const brokenRow = find(baseBroken);
      const icoImg = icoRow ? icoRow.querySelector('.row-favicon.has-favicon img') : null;
      const brokenBadge = brokenRow ? brokenRow.querySelector('.row-favicon') : null;
      return {
        rows: rows.length,
        icoLoaded: Boolean(icoImg && icoImg.complete && icoImg.naturalWidth > 0),
        brokenHasImg: Boolean(brokenRow && brokenRow.querySelector('.row-favicon.has-favicon img')),
        brokenLetter: brokenBadge ? brokenBadge.textContent : '',
      };
    }, { baseIco: BASE_ICO, baseBroken: BASE_BROKEN });
    if (dialogExtra && dialogExtra.icoLoaded && !dialogExtra.brokenHasImg && dialogExtra.brokenLetter === 'B') break;
    await sleep(200);
  }
  check(Boolean(dialogExtra && dialogExtra.icoLoaded && !dialogExtra.brokenHasImg && dialogExtra.brokenLetter === 'B'), 'the Bookmarks dialog shows the /favicon.ico icon and the letter for the broken icon');
  await page.keyboard.press('Escape');
  await sleep(250);

  // 11. A restart reuses the saved icons: the local websites are offline, yet the icons show.
  const requestsBefore = iconRequests;
  await app.close();
  await sleep(700);
  try { server.close(); } catch (_) { /* ignore */ }
  try { serverNoIcon.close(); } catch (_) { /* ignore */ }
  try { serverIco.close(); } catch (_) { /* ignore */ }
  try { serverBroken.close(); } catch (_) { /* ignore */ }
  app2 = await electron.launch(opts);
  let page2 = await app2.firstWindow();
  for (let i = 0; i < 40 && !String(page2.url()).includes('app/index.html'); i += 1) {
    const mainPage = app2.windows().find((p) => String(p.url()).includes('app/index.html'));
    if (mainPage) { page2 = mainPage; break; }
    await sleep(250);
  }
  await page2.waitForSelector('#address-input', { timeout: 30000 });
  await sleep(900);
  await page2.waitForFunction((expected) => {
    const imgs = [...document.querySelectorAll('#bookmarks-bar .bm-letter.has-favicon img')];
    return imgs.length >= 13 && imgs.every((img) => img.src === expected && img.complete && img.naturalWidth > 0);
  }, iconUrl, { timeout: 12000 });
  const restarted = await page2.evaluate(() => {
    const chips = [...document.querySelectorAll('#bookmarks-bar .bm-chip')];
    const imgs = chips.map((chip) => chip.querySelector('.bm-letter.has-favicon img')).filter(Boolean);
    return { chips: chips.length, withImg: imgs.length, allSame: imgs.every((img) => img.src === imgs[0].src), loaded: imgs.every((img) => img.complete && img.naturalWidth > 0) };
  });
  const stateAfterRestart = await getState(app2);
  check(Boolean(stateAfterRestart && stateAfterRestart.bookmarkIcons && stateAfterRestart.bookmarkIcons[BASE] === iconUrl && stateAfterRestart.bookmarkIcons[BASE_ICO] === icoIconUrl), 'after a restart the cached website icons load from bookmark-icons.json without asking the websites again');
  check(Boolean(restarted && restarted.chips === 16 && restarted.withImg === 13 && restarted.allSame && restarted.loaded && iconRequests === requestsBefore), `after a restart the bar shows the saved icons while the websites are offline (${restarted && restarted.withImg} icons, ${iconRequests - requestsBefore} new requests)`);

  console.log(`\n${fails ? 'FAILED' : 'ALL'} ${fails ? `${fails} CHECK(S) FAILED` : 'BOOKMARK OVERFLOW CHECKS PASSED'}`);
} catch (err) {
  fails += 1;
  console.error('CHECK ERROR:', err && err.stack ? err.stack : err);
  try {
    console.error('log tail:', fs.existsSync(path.join(USER_DATA, 'satrine.log'))
      ? fs.readFileSync(path.join(USER_DATA, 'satrine.log'), 'utf8').split(/\r?\n/).slice(-20).join('\n')
      : 'no log');
  } catch (_) { /* ignore */ }
} finally {
  try { await app.close(); } catch (_) { /* ignore */ }
  try { if (app2) await app2.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  try { serverNoIcon.close(); } catch (_) { /* ignore */ }
  try { serverIco.close(); } catch (_) { /* ignore */ }
  try { serverBroken.close(); } catch (_) { /* ignore */ }
  if (!fails) {
    try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  } else {
    console.log(`Test files kept at: ${TEST_ROOT}`);
  }
}
process.exit(fails ? 1 : 0);
