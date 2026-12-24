// New Tab overflow check: long "Recently Visited" names on the real New Tab dashboard must stay
// inside their card and never run into the "My Downloads" card. Also checks the long download
// name wrap, the hover tooltip, HTML-looking titles and focus clearance inside cards.
//
// Runs against the development app (node test/newtab-overflow.mjs) or a packaged build:
//   SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" node test/newtab-overflow.mjs
// Optional: SHOT_PNG=<file.png> saves a screenshot of the New Tab view.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const SHOT = process.env.SHOT_PNG || '';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-newtab-overflow-'));
const USER_DATA = path.join(TEST_ROOT, 'data');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.writeFileSync(path.join(USER_DATA, 'settings.json'), JSON.stringify({ welcomeSeen: true }));

// Real history entries (newest first). The dashboard caps a recent title at 120 characters.
const HISTORY_TITLES = [
  'Iconic Piano Pieces in 2024 - 1 hour Relaxing Piano (by Janine Tenoso) - YouTube',
  'social media email - Google Search',
  '300 Most Difficult "SAT" Words - Vocabulary List | Vocabulary.com',
  'A very long page name with_no_spaces_at_all_that_keeps_going_and_going_forever_0123456789_abcdefghijklmnopqrstuvwxyz_ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'give me 5 complicated words - Google Search',
  '<img src=x onerror="window.__satrineXss=1"> page title with markup',
];
const now = Date.now();
fs.writeFileSync(path.join(USER_DATA, 'history.json'), JSON.stringify(HISTORY_TITLES.map((title, i) => ({
  id: `history-${i + 1}`, url: `https://example.com/page-${i + 1}`, title, visitedAt: now - i * 60000,
}))));
const LONG_FILE = 'Ridiculously_long_download_file_name_without_any_spaces_final_version_2026_0123456789_abcdefghijklmnopqrstuvwxyz.pdf';

let fails = 0;
function check(ok, label) {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}

async function newTab(app, script) {
  return app.evaluate(async ({ webContents }, code) => {
    for (const wc of webContents.getAllWebContents()) {
      try {
        if (!wc.getURL().includes('newtab.html')) continue;
        return await wc.executeJavaScript(code);
      } catch (_) { /* the view may still be loading */ }
    }
    return null;
  }, script);
}

// Adds one long download row with the same classes the real download list uses, so the wrap rule
// for long file names is checked in the real My Downloads card.
const ADD_DOWNLOAD = `(() => {
  const card = document.getElementById('dash-downloads-card');
  if (!card) return 'no downloads card';
  for (const n of [...card.querySelectorAll('.dash-list, .dash-note')]) n.remove();
  const ul = document.createElement('ul'); ul.className = 'dash-list'; ul.id = 'check-downloads';
  const li = document.createElement('li');
  const name = document.createElement('span'); name.className = 'dash-download-name'; name.textContent = ${JSON.stringify(LONG_FILE)};
  const note = document.createElement('span'); note.className = 'dash-note'; note.textContent = 'Downloaded from a long file name test';
  li.appendChild(name); li.appendChild(note); ul.appendChild(li);
  card.insertBefore(ul, card.querySelector('.dash-btn'));
  return 'added';
})()`;

const MEASURE = `(() => {
  const cards = [...document.querySelectorAll('#newtab-dashboard .dash-card')];
  const recent = document.getElementById('dash-recent-card');
  const downloads = document.getElementById('dash-downloads-card');
  if (!recent || !downloads) return { error: 'cards missing' };
  const rr = recent.getBoundingClientRect();
  const dr = downloads.getBoundingClientRect();
  const rs = getComputedStyle(recent);
  const innerRight = rr.right - parseFloat(rs.paddingRight) - parseFloat(rs.borderRightWidth);
  const links = [...recent.querySelectorAll('.dash-list a')].map((a) => {
    const r = a.getBoundingClientRect();
    const cs = getComputedStyle(a);
    return {
      text: a.textContent, titleAttr: a.getAttribute('title'), right: r.right, left: r.left, top: r.top, bottom: r.bottom,
      scrollWidth: a.scrollWidth, clientWidth: a.clientWidth,
      ellipsis: cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap' && cs.overflowX === 'hidden' && cs.display === 'block',
    };
  });
  const focus = [];
  for (const card of cards) {
    const cr = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('a, button')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      focus.push({
        label: (el.textContent || '').trim().slice(0, 24),
        clearance: Math.min(r.left - cr.left, cr.right - r.right, r.top - cr.top, cr.bottom - r.bottom),
      });
    }
  }
  const dl = document.getElementById('check-downloads');
  let download = null;
  if (dl) {
    const ds = getComputedStyle(downloads);
    const dInner = dr.right - parseFloat(ds.paddingRight) - parseFloat(ds.borderRightWidth);
    const dLeft = dr.left + parseFloat(ds.paddingLeft) + parseFloat(ds.borderLeftWidth);
    const n = dl.querySelector('.dash-download-name');
    const nr = n.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(n).lineHeight) || 20;
    download = { right: nr.right, left: nr.left, bottom: nr.bottom, innerRight: dInner, innerLeft: dLeft, cardBottom: dr.bottom, height: nr.height, lineHeight: lh };
  }
  const vw = document.documentElement.clientWidth;
  return {
    viewport: vw, cards: cards.length,
    recent: { left: rr.left, right: rr.right, top: rr.top, bottom: rr.bottom, innerRight },
    downloads: { left: dr.left, right: dr.right, top: dr.top, bottom: dr.bottom },
    apart: (rr.right <= dr.left + 0.5) || (dr.right <= rr.left + 0.5) || (rr.bottom <= dr.top + 0.5) || (dr.bottom <= rr.top + 0.5),
    pageOverflowX: document.documentElement.scrollWidth > vw + 1,
    injected: recent.querySelectorAll('img, b, script').length, xssFlag: Boolean(window.__satrineXss),
    links, focus, download,
  };
})()`;

function report(tag, m, opts = {}) {
  if (!m || m.error) { check(false, `${tag}: measurements available (${m && m.error ? m.error : 'no data'})`); return; }
  const worst = Math.max(...m.links.map((l) => l.right - m.recent.innerRight));
  const clipped = m.links.filter((l) => l.scrollWidth > l.clientWidth);
  check(m.links.length === HISTORY_TITLES.length, `${tag}: ${HISTORY_TITLES.length} recently visited names shown from real history`);
  check(m.links.every((l) => l.right <= m.recent.innerRight + 0.6 && l.left >= m.recent.left + 10), `${tag}: every name starts and ends inside the Recently Visited card (worst overhang ${worst.toFixed(1)} px)`);
  check(clipped.length >= 2 && clipped.every((l) => l.ellipsis), `${tag}: ${clipped.length} long names are cut with an ellipsis (single line, hidden overflow)`);
  check(m.links.every((l) => l.text.length <= 120), `${tag}: recent titles respect the 120-character dashboard limit`);
  check(m.apart, `${tag}: the Recently Visited and My Downloads cards do not overlap`);
  check(!m.pageOverflowX, `${tag}: the page has no horizontal overflow at ${Math.round(m.viewport)} px`);
  check(m.injected === 0 && !m.xssFlag && m.links.some((l) => l.text.includes('<img src=x')), `${tag}: an HTML-looking history title is shown as plain text, not markup`);
  check(m.links.every((l) => l.titleAttr === l.text), `${tag}: each name carries the same text as its hover tooltip`);
  check(m.download && m.download.right <= m.download.innerRight + 0.6 && m.download.left >= m.download.innerLeft - 0.6 && m.download.bottom <= m.download.cardBottom && m.download.height > m.download.lineHeight * 1.5, `${tag}: the long download file name wraps onto more than one line inside My Downloads`);
  const minClear = m.focus.length ? Math.min(...m.focus.map((f) => f.clearance)) : 0;
  check(m.focus.length >= 5 && minClear >= 6, `${tag}: card buttons and names keep at least 6 px from the clip edge (min ${minClear.toFixed(1)} px, so focus outlines are not cut)`);
  if (opts.stacked) check(m.downloads.top >= m.recent.bottom - 0.5, `${tag}: cards stack in one column at ${Math.round(m.viewport)} px`);
  else check(Math.abs(m.downloads.top - m.recent.top) <= 2, `${tag}: cards sit side by side at ${Math.round(m.viewport)} px`);
  for (const l of m.links) console.log(`      [${tag}] ${l.right <= m.recent.innerRight + 0.6 ? 'in ' : 'OUT'} clip=${String(l.scrollWidth > l.clientWidth).padEnd(5)} len=${String(l.text.length).padStart(3)} "${l.text.slice(0, 46)}"`);
}

const env = { ...process.env, SATRINE_USER_DATA: USER_DATA };
delete env.ELECTRON_RUN_AS_NODE;
delete env.SATRINE_E2E_EXE;
const opts = { cwd: ROOT, env, timeout: 60000 };
if (EXE) { opts.executablePath = EXE; opts.args = []; } else { opts.args = [ROOT]; }
const app = await electron.launch(opts);
try {
  let ready = false;
  for (let i = 0; i < 100 && !ready; i += 1) {
    ready = await newTab(app, `(() => { const d = document.getElementById('newtab-dashboard'); return Boolean(d && !d.hidden && document.querySelectorAll('#dash-recent-card .dash-list a').length === ${HISTORY_TITLES.length} && document.getElementById('dash-downloads-card')); })()`);
    if (ready !== true) await sleep(300);
  }
  check(ready === true, 'New Tab page shows the real dashboard with the seeded history in Recently Visited');
  if (ready === true) {
    check((await newTab(app, ADD_DOWNLOAD)) === 'added', 'long download row added to the real My Downloads card');
    await sleep(300);
    const wide = await newTab(app, MEASURE);
    console.log(`      window: ${EXE ? 'packaged build' : 'development app'}`);
    report('wide', wide);

    // Real small viewport: device emulation at 560 px wide; the page switches to one column.
    const emulated = await app.evaluate(async ({ webContents }) => {
      for (const wc of webContents.getAllWebContents()) {
        try {
          if (!wc.getURL().includes('newtab.html')) continue;
          wc.enableDeviceEmulation({ screenPosition: 'desktop', screenSize: { width: 560, height: 1000 }, viewSize: { width: 560, height: 1000 }, viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 0, scale: 1 });
          return true;
        } catch (err) { return String(err && err.message ? err.message : err); }
      }
      return false;
    });
    check(emulated === true, '560 px device emulation applied to the New Tab view');
    if (emulated === true) {
      await sleep(500);
      const narrow = await newTab(app, MEASURE);
      report('560px', narrow, { stacked: true });
      await app.evaluate(async ({ webContents }) => {
        for (const wc of webContents.getAllWebContents()) {
          try { if (wc.getURL().includes('newtab.html')) wc.disableDeviceEmulation(); } catch (_) { /* ignore */ }
        }
      });
      await sleep(300);
    }

    if (SHOT) {
      const dataUrl = await app.evaluate(async ({ webContents }) => {
        for (const wc of webContents.getAllWebContents()) {
          try {
            if (!wc.getURL().includes('newtab.html')) continue;
            await wc.executeJavaScript(`(() => { const el = document.getElementById('dash-recent-card'); if (el) el.scrollIntoView({ block: 'center' }); return true; })()`);
            await new Promise((r) => setTimeout(r, 400));
            const img = await wc.capturePage();
            return img.isEmpty() ? '' : img.toDataURL();
          } catch (_) { /* ignore */ }
        }
        return '';
      });
      if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
        fs.writeFileSync(SHOT, Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64'));
        console.log(`      screenshot saved: ${SHOT}`);
      }
    }
  }
} finally {
  try { await app.close(); } catch (_) { /* ignore */ }
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
}
console.log(`New Tab overflow check: ${fails === 0 ? 'PASSED' : 'FAILED'} (NEWTAB_OVERFLOW_FAILS=${fails})`);
process.exit(fails ? 1 : 0);
