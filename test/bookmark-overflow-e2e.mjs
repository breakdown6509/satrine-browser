// Bookmarks bar overflow end-to-end check: the "More bookmarks" arrow (») appears when the bar
// is full, lists the hidden bookmarks in a native menu, opens one, and hides again when every
// bookmark fits. Runs against the development app (node test/bookmark-overflow-e2e.mjs) or a
// packaged build with SATRINE_E2E_EXE. Uses a local test server only (no Internet needed).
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

const server = http.createServer((req, res) => {
  const name = `Page ${req.url.replace('/', '')}`;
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
try {
  const page = await app.firstWindow();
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

  let info = await barInfo(page);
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
  check(Boolean(menu && menu.icons.length > 0 && menu.icons.every(Boolean)), 'every menu item has a letter icon');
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
  try { server.close(); } catch (_) { /* ignore */ }
  if (!fails) {
    try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  } else {
    console.log(`Test files kept at: ${TEST_ROOT}`);
  }
}
process.exit(fails ? 1 : 0);
