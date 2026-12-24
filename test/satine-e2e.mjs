// Satine search engine end-to-end test: dashboard, real crawl of a local test website, own index,
// own ranking, test search, results page with highlights and explanations, views, typo correction,
// remove / recrawl / clear, and restart persistence.
// Runs against the development app (npm run test:satine) or a packaged build with SATRINE_E2E_EXE.
// Uses only a local HTTP server on 127.0.0.1; no internet access and no public search engine is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const { DatabaseSync } = require('node:sqlite');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-satine-e2e-'));
const USER_DATA = path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = path.join(TEST_ROOT, 'downloads');
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pageHtml = (title, body, head = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;

let BASE = '';
const hits = new Map();
const published = new Date(Date.now() - 2 * 86400000).toISOString();
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  hits.set(u.pathname, (hits.get(u.pathname) || 0) + 1);
  const send = (status, type, body) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  if (u.pathname === '/robots.txt') return send(200, 'text/plain', `User-agent: *\nDisallow: /private/\nSitemap: ${BASE}/sitemap.xml\n`);
  if (u.pathname === '/sitemap.xml') return send(200, 'application/xml', `<?xml version="1.0"?><urlset><url><loc>${BASE}/discover</loc></url><url><loc>${BASE}/private/vault</loc></url></urlset>`);
  if (u.pathname === '/') {
    return send(200, 'text/html', pageHtml('Satrine Local Test Site',
      '<h1>Local test website</h1><p>This local test website has a guide, a news article and a PDF manual for the Satine crawler tests.</p>'
      + '<p><a href="/guide">Saturn guide</a> <a href="/news">Telescope news</a> <a href="/docs/manual.pdf">Manual PDF</a> <a href="/private/secret">Private page</a></p>'));
  }
  if (u.pathname === '/guide') {
    return send(200, 'text/html', pageHtml('Saturn Guide for Stargazers',
      '<h1>Saturn Rings and Moons</h1><p>Saturn rings and moons guide for stargazers. A small telescope shows the rings of Saturn on a clear night. '
      + 'Python scripts on this page compute the next full moon and planet positions for the observer. Read the guide to learn how to find Saturn in the night sky and when the rings look widest.</p>'
      + '<p><a href="/news">Telescope news</a></p>'));
  }
  if (u.pathname === '/news') {
    return send(200, 'text/html', pageHtml('Telescope News: New Moon Found Around Saturn',
      '<article><h1>Telescope news from the observatory</h1><p>Astronomers with a large telescope report a new moon around Saturn. '
      + 'The telescope team watched the small moon for six nights and measured its orbit with care. The observatory will publish a full report this month for other stargazers and planet watchers.</p></article>',
      `<meta property="article:published_time" content="${published}"><script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"New Moon Found Around Saturn"}</script>`));
  }
  if (u.pathname === '/docs/manual.pdf') return send(200, 'application/pdf', '%PDF-1.4 local test manual without text');
  if (u.pathname === '/discover') {
    return send(200, 'text/html', pageHtml('Page Found In The Sitemap',
      '<h1>Found in the sitemap</h1><p>This page was listed in the sitemap file and adds one more indexed page to the Satine test index on this computer. It has its own words so the index keeps it apart from the other test pages.</p>'));
  }
  if (u.pathname === '/private/secret' || u.pathname === '/private/vault') return send(200, 'text/html', pageHtml('Private page', '<p>Private text that the crawler must never fetch.</p>'));
  return send(404, 'text/html', pageHtml('Not found', '<p>Not found</p>'));
});

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------
const results = [];
const consoleErrors = [];
const dialogs = [];
let app = null;
let page = null;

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
        return { hidden: m ? m.hasAttribute('hidden') : null, cls: card ? card.className : '', text: card ? String(card.innerText || '').replace(/\s+/g, ' ').slice(0, 700) : '' };
      });
      console.log('DEBUG modal:', JSON.stringify(info));
    } catch (_) { /* ignore */ }
    throw err;
  }
}

const getState = () => page.evaluate(() => window.satrine.getState());
const satineStatus = () => page.evaluate(() => window.satrine.satineStatus());
const modalInfo = () => page.evaluate(() => {
  const card = document.querySelector('#modal-root .modal-card');
  if (!card) return null;
  return { cls: card.className, text: String(card.innerText || '').replace(/\s+/g, ' ') };
});
const modalHidden = () => page.evaluate(() => { const m = document.getElementById('modal-root'); return !m || m.hasAttribute('hidden') || !m.querySelector('.modal-card'); });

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
  page.on('dialog', async (d) => { dialogs.push(d.message()); try { await d.accept(); } catch (_) { /* ignore */ } });
  await page.waitForSelector('#address-input', { timeout: 30000 });
}
async function directRoute() {
  await page.evaluate(() => window.satrine.setSetting('vpnEnabled', false));
  await sleep(250);
  await page.evaluate(() => window.satrine.setTorEnabled(false));
  await waitFor(async () => { const s = await getState(); return s.settings.torEnabled === false && s.tor.enabled === false && s.settings.vpnEnabled === false; }, 'direct route without Tor or VPN', 20000);
}
async function openDashboardFromSettings() {
  await page.evaluate(() => window.SatrineUI.openModal('settings'));
  await page.waitForSelector('#modal-root #settings-search', { timeout: 6000 });
  const btn = page.locator('#modal-root [data-action="open-satine-admin"]');
  await btn.waitFor({ state: 'visible', timeout: 6000 });
  await btn.click();
  await page.waitForSelector('#modal-root .satine-admin-modal .sa-stats', { timeout: 10000 });
}
async function waitTab(urlPart, timeout = 15000) {
  return waitFor(async () => {
    const s = await getState();
    const t = s.tabs.find((x) => String(x.url || '').includes(urlPart) && !x.loading);
    return t || null;
  }, `tab with ${urlPart}`, timeout, 150);
}
async function satinePageEval(urlPart, code) {
  return waitFor(async () => {
    const value = await app.evaluate(async ({ webContents }, { part, script }) => {
      for (const wc of webContents.getAllWebContents()) {
        try {
          if (!wc.getURL().includes(part)) continue;
          return await wc.executeJavaScript(script);
        } catch (_) { /* still loading */ }
      }
      return null;
    }, { part: urlPart, script: code });
    return value || null;
  }, `Satine page data for ${urlPart}`, 15000, 200);
}
const PAGE_INFO = `(() => {
  const results = Array.from(document.querySelectorAll('.result')).map((a) => ({
    title: (a.querySelector('.r-title') || {}).textContent || '',
    href: a.href,
    badge: (a.querySelector('.badge') || {}).textContent || '',
    descHtml: (a.querySelector('.r-desc') || {}).innerHTML || '',
    meta: (a.querySelector('.r-meta') || {}).textContent || '',
    why: (a.querySelector('.r-why') || {}).textContent || '',
  }));
  const form = document.querySelector('form.search');
  return {
    url: location.href,
    text: String(document.body.innerText || '').replace(/\\s+/g, ' '),
    scripts: document.scripts.length,
    imgs: document.querySelectorAll('img').length,
    formAction: form ? form.getAttribute('action') : null,
    results,
    tabs: Array.from(document.querySelectorAll('.tabs .tab')).map((a) => ({ label: a.textContent, href: a.getAttribute('href'), active: a.classList.contains('active') })),
    didYouMean: (document.querySelector('.didyou') || {}).textContent || '',
  };
})()`;
async function openSatine(url) {
  await page.evaluate((target) => window.satrine.go(target, { newTab: true }), url);
  return waitTab(url.replace('satine://search/', 'satine://search/'));
}

// ---------------------------------------------------------------------------
async function run() {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  BASE = `http://127.0.0.1:${port}`;
  await launch();
  let indexedCount = 0;

  await step('First-run setup completes in Standard Mode', async () => {
    await page.waitForSelector('#modal-root [data-action="firstrun-finish"]', { timeout: 20000 });
    if (await page.locator('#modal-root [data-firstrun-mode="standard"]').count()) await page.click('#modal-root [data-firstrun-mode="standard"]');
    await page.click('#modal-root [data-action="firstrun-finish"]');
    await waitFor(async () => { const s = await getState(); return s.settings.firstRunComplete === true && s.settings.experienceMode === 'standard'; }, 'first run complete in standard mode', 15000);
    await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 8000 });
  });

  await step('Routing is switched to direct for local tests (Tor and VPN off)', directRoute);

  await step('Settings has one search row and opens the Satine dashboard with an honest empty index', async () => {
    await page.evaluate(() => window.SatrineUI.openModal('settings'));
    await page.waitForSelector('#modal-root #settings-search', { timeout: 6000 });
    const engineRows = await page.locator('#modal-root .setting-row', { hasText: 'Search engine' }).count();
    assert.equal(engineRows, 1, 'the original Search engine row is still the only row with that text');
    const dashBtn = page.locator('#modal-root [data-action="open-satine-admin"]');
    assert.equal(await dashBtn.count(), 1, 'one Open Satine Dashboard button');
    assert.equal(await dashBtn.isVisible(), true);
    const status0 = await satineStatus();
    assert.equal(status0.ok, true);
    assert.equal(status0.indexed, 0, 'a clean profile has no indexed pages');
    await dashBtn.click();
    await page.waitForSelector('#modal-root .satine-admin-modal .sa-stats', { timeout: 10000 });
    const info = await modalInfo();
    assert.match(info.cls, /satine-admin-modal/);
    assert.match(info.text, /Indexed pages 0/);
    assert.match(info.text, /No pages are indexed yet/);
    assert.equal(await page.locator('#modal-root .sa-page').count(), 0, 'no fake page rows are shown');
    assert.match(info.text, /never bypasses logins, paywalls or CAPTCHAs/i);
    assert.equal(hits.get('/'), undefined, 'opening the dashboard does not crawl anything by itself');
    // Index health panel: real database checks, empty state, synonym list.
    const healthPanel = page.locator('#modal-root .sa-health');
    assert.equal(await healthPanel.count(), 1, 'the dashboard has an Index health panel');
    assert.equal(await healthPanel.getAttribute('data-health-status'), 'empty', 'a clean profile has an empty index');
    const health0 = await healthPanel.innerText();
    assert.match(health0, /Empty index/);
    assert.match(health0, /Database file/);
    assert.match(health0, /SQLite database index\.sqlite/);
    assert.match(health0, /PRAGMA integrity_check: ok/);
    assert.match(health0, /All stored rows loaded without errors/);
    assert.match(health0, /Synonym groups/);
    assert.match(health0, /for example car → automobile/);
    const stHealth0 = await satineStatus();
    assert.equal(stHealth0.database.engine, 'sqlite');
    assert.equal(stHealth0.health.status, 'empty');
    assert.equal(stHealth0.health.ok, true);
    assert.equal(stHealth0.health.database.integrity, 'ok');
    assert.ok(stHealth0.health.counts.synonymGroups >= 25 && stHealth0.health.counts.synonymWords > 60);
  });

  await step('Crawl: a real local website is fetched, robots.txt is obeyed and the pages are indexed', async () => {
    await page.fill('#sa-cfg-defaultDelayMs', '50');
    await page.click('#modal-root [data-action="satine-save-config"]');
    await waitFor(async () => (await satineStatus()).config.defaultDelayMs === 50, 'crawl delay saved', 8000);
    await waitFor(async () => /Crawl limits saved/.test((await modalInfo()).text), 'limits saved message', 6000);
    await page.fill('#sa-seeds', BASE + '/');
    await page.click('#modal-root [data-action="satine-crawl"]');
    const st = await waitFor(async () => {
      const s = await satineStatus();
      return s.ok && s.running === false && s.indexed >= 5 && s.runs >= 1 ? s : null;
    }, 'crawl finished with indexed pages', 45000, 300);
    indexedCount = st.indexed;
    assert.equal(st.domains, 1);
    assert.equal(st.queue, 0);
    assert.ok(st.robotsBlocked >= 2, `private pages blocked by robots.txt (${st.robotsBlocked})`);
    assert.equal(hits.get('/private/secret') || 0, 0, 'a disallowed linked page was never requested');
    assert.equal(hits.get('/private/vault') || 0, 0, 'a disallowed sitemap page was never requested');
    const urls = st.pages.map((p) => p.url);
    for (const p of ['/', '/guide', '/news', '/discover', '/docs/manual.pdf']) assert.ok(urls.some((u) => u === `${BASE}${p}` || u === `${BASE}/` && p === '/'), `${p} is indexed`);
    assert.ok(!urls.some((u) => u.includes('/private/')), 'no private page is in the index');
    assert.equal(st.pages.find((p) => p.url === `${BASE}/news`).category, 'news');
    assert.equal(st.pages.find((p) => p.url === `${BASE}/docs/manual.pdf`).metadataOnly, true);
    assert.ok(st.storageBytes > 0, 'index data is stored on disk');
    assert.ok(Number(st.lastCrawlAt) > 0);
    assert.ok(st.pagesPerMinute >= 0);
    assert.equal(st.workers.every((w) => w.state === 'idle'), true, 'workers report idle when the crawl ends');
    await waitFor(async () => (await page.locator('#modal-root .sa-page').count()) >= 5, 'dashboard lists the indexed pages', 8000, 250);
    const text = (await modalInfo()).text;
    assert.match(text, /Saturn Guide for Stargazers/);
    const pageRows = await page.locator('#modal-root .sa-page').allInnerTexts();
    assert.ok(!pageRows.join(' ').includes('/private/'), 'the indexed pages list never shows a robots-blocked page');
    assert.ok(pageRows.some((t) => t.includes('Saturn Guide for Stargazers')), 'the guide is in the indexed pages list');
    assert.ok(st.history.some((h) => h.url === `${BASE}/private/secret` && h.status === 'skipped'), 'crawl history records the robots.txt skip');
    assert.ok(st.history.every((h) => h.status !== 'indexed' || !String(h.url).includes('/private/')), 'history never reports a private page as indexed');
    // Index health panel after the crawl: Healthy with real checks, counts, SQLite database
    // and a backup copy. A very short test page can carry a spam signal ("very little text"):
    // that row shows Check, but content notes do not change the Healthy headline.
    await waitFor(async () => (await page.locator('#modal-root .sa-health').getAttribute('data-health-status')) === 'healthy', 'index health becomes healthy after the crawl', 8000, 250);
    const healthText = await page.locator('#modal-root .sa-health').innerText();
    const stHealth = st.health;
    assert.equal(stHealth.ok, true);
    assert.equal(stHealth.status, 'healthy');
    assert.equal(stHealth.label, 'Healthy');
    assert.match(healthText, /Healthy/);
    assert.match(healthText, /SQLite database index\.sqlite/);
    assert.match(healthText, /PRAGMA integrity_check: ok/);
    assert.match(healthText, new RegExp(`${indexedCount} page\\(s\\) in the database`));
    assert.match(healthText, /index\.sqlite\.bak exists/);
    assert.match(healthText, /No indexed page is due for a recrawl/);
    assert.match(healthText, /All stored rows loaded without errors/);
    assert.equal(stHealth.checks.find((c) => c.id === 'integrity').status, 'ok');
    assert.equal(stHealth.checks.find((c) => c.id === 'backup').status, 'ok');
    const spamCheck = stHealth.checks.find((c) => c.id === 'spam');
    if (stHealth.counts.spamFlagged > 0) {
      assert.equal(spamCheck.status, 'warn');
      assert.match(spamCheck.detail, /\d+ page\(s\) carry spam signals and rank lower/);
      assert.equal(await page.locator('#modal-root .sa-health-row[data-check="spam"] .sa-health-badge').innerText(), 'CHECK');
    } else {
      assert.equal(spamCheck.status, 'ok');
    }
    assert.equal(stHealth.database.engine, 'sqlite');
    assert.equal(stHealth.database.file, 'index.sqlite');
    assert.equal(stHealth.database.integrity, 'ok');
    assert.equal(stHealth.database.backupExists, true);
    assert.equal(stHealth.counts.pages, indexedCount);
    assert.ok(stHealth.counts.terms > 20 && stHealth.counts.postings >= stHealth.counts.terms, 'the health panel counts the real inverted index');
    assert.ok(stHealth.counts.synonymGroups >= 25);
    assert.equal(st.database.engine, 'sqlite');
  });

  await step('Dashboard test search: ranking, highlights, explanations, typo correction, filters and suggestions', async () => {
    const dash = () => page.locator('#modal-root .satine-admin-modal');
    await page.fill('#sa-test-q', 'saturn rings guide');
    await page.click('#modal-root [data-action="satine-test"]');
    await waitFor(async () => (await dash().locator('.sa-hit').count()) >= 1, 'test search shows hits', 8000, 150);
    const first = await dash().locator('.sa-hit').first();
    assert.equal(await first.locator('.sa-hit-title').innerText(), 'Saturn Guide for Stargazers');
    assert.equal(await first.locator('.sa-hit-url').innerText(), `${BASE}/guide`);
    assert.ok((await first.locator('.sa-hit-snip mark').count()) >= 1, 'matching words are highlighted in the snippet');
    assert.match(await first.locator('.sa-hit-why').innerText(), /title|page text|address/i, 'the result explains its rank');
    assert.match(await dash().locator('.sa-test-meta').innerText(), /result\(s\) in \d+ ms/);
    // Typo correction.
    await page.fill('#sa-test-q', 'pyhton guide');
    await page.click('#modal-root [data-action="satine-test"]');
    await waitFor(async () => /spelled as/.test(await dash().locator('.sa-test-meta').innerText()), 'typo correction is shown', 8000, 150);
    assert.match(await dash().locator('.sa-test-meta').innerText(), /spelled as “python guide”/);
    assert.equal(await dash().locator('.sa-hit').first().locator('.sa-hit-title').innerText(), 'Saturn Guide for Stargazers');
    // Synonyms: "satellite" also finds the indexed pages that say "moon", and the dashboard says so.
    await page.fill('#sa-test-q', 'satellite');
    await page.click('#modal-root [data-action="satine-test"]');
    await waitFor(async () => /related words/.test(await dash().locator('.sa-test-meta').innerText()), 'synonyms are shown in the test result', 8000, 150);
    assert.match(await dash().locator('.sa-test-meta').innerText(), /satellite → moon/);
    const synTitles = await dash().locator('.sa-hit-title').allInnerTexts();
    assert.ok(synTitles.some((t) => t.includes('Saturn Guide for Stargazers') || t.includes('Telescope News')), 'a synonym finds the pages about the moon');
    assert.match(await dash().locator('.sa-hit-why').first().innerText(), /related words/i, 'the result explains the synonym');
    // File type operator.
    await page.fill('#sa-test-q', 'filetype:pdf manual');
    await page.click('#modal-root [data-action="satine-test"]');
    await waitFor(async () => (await dash().locator('.sa-hit').first().locator('.sa-hit-url').innerText()) === `${BASE}/docs/manual.pdf`, 'filetype filter finds the PDF', 8000, 150);
    // Suggestions come from the words in the index.
    await page.fill('#sa-test-q', 'satu');
    await waitFor(async () => (await dash().locator('.sa-sug').count()) >= 1, 'word suggestions appear while typing', 8000, 150);
    const sugText = await dash().locator('.sa-sug').first().innerText();
    assert.match(sugText, /^saturn/i);
    const direct = await page.evaluate(() => window.satrine.satineSuggest('tele'));
    assert.equal(direct.ok, true);
    assert.ok(direct.suggestions.includes('telescope'), 'suggestions come from indexed page words');
    // A query with no match in the index is honest about it.
    await page.fill('#sa-test-q', 'zzzznothinghere');
    await page.click('#modal-root [data-action="satine-test"]');
    await waitFor(async () => /No indexed page matched this query/.test((await modalInfo()).text), 'no-result message is honest', 8000, 150);
  });

  await step('Satine results page: indexed result first with badge, highlight, explanation and views', async () => {
    await page.fill('#sa-test-q', 'saturn rings guide');
    await page.click('#modal-root [data-action="satine-open-results"]');
    await waitFor(async () => {
      const s = await getState();
      return s.tabs.some((t) => String(t.url || '').startsWith('satine://search/') && !t.loading);
    }, 'Satine results tab opened', 15000, 200);
    const info = await satinePageEval('q=saturn%20rings%20guide', PAGE_INFO);
    assert.equal(info.scripts, 0, 'the Satine page has no scripts');
    assert.equal(info.imgs, 1, 'the Satine page has only the local brand mark image');
    assert.equal(info.formAction, 'satine://search/');
    assert.equal(info.results[0].title, 'Saturn Guide for Stargazers', 'the crawled page is the first result');
    assert.equal(info.results[0].href, `${BASE}/guide`);
    assert.equal(info.results[0].badge, 'Indexed page', 'crawled results carry the Indexed page badge');
    assert.match(info.results[0].descHtml, /<mark>/i, 'the snippet highlights matching words');
    assert.match(info.results[0].why, /Why this result/);
    assert.match(info.results[0].why, /title|page text|address/i);
    assert.ok(info.text.includes('never asks another search engine'), 'the own-index banner is kept');
    assert.ok(info.text.includes(`${indexedCount} indexed page`), 'the page states the real number of indexed pages');
    assert.deepEqual(info.tabs.map((t) => t.label), ['Web', 'Documents', 'News', 'Developer', 'Academic']);
    assert.equal(info.tabs[0].active, true);
    const newsTab = info.tabs.find((t) => t.label === 'News');
    assert.equal(newsTab.href, 'satine://search/?q=saturn%20rings%20guide&cat=news', 'view links keep the query');
    assert.equal(info.tabs.find((t) => t.label === 'Documents').href, 'satine://search/?q=saturn%20rings%20guide&cat=docs');
    assert.ok(info.results.every((r) => /^https?:\/\//.test(r.href)));
    assert.ok(!/duckduckgo|google\.[a-z.]+\/search|bing\.com\/search|search\.brave\.com|startpage\.com/i.test(info.results.map((r) => r.href).join(' ')), 'no result points at a public search engine');

    // News view: only indexed pages of that category, with date and language.
    await page.evaluate(() => window.satrine.go('satine://search/?q=telescope&cat=news', { newTab: true }));
    await waitTab('cat=news');
    const news = await satinePageEval('cat=news', PAGE_INFO);
    assert.equal(news.results[0].title, 'Telescope News: New Moon Found Around Saturn');
    assert.equal(news.results[0].badge, 'Indexed page');
    assert.match(news.results[0].meta, /news/);
    assert.match(news.results[0].meta, /\d{4}-\d{2}-\d{2}/, 'the article date is shown');
    assert.equal(news.tabs.find((t) => t.label === 'News').active, true);
    assert.equal(news.tabs.find((t) => t.label === 'Web').href, 'satine://search/?q=telescope');

    // Documents view with the filetype operator.
    await page.evaluate(() => window.satrine.go('satine://search/?q=filetype%3Apdf%20manual&cat=docs', { newTab: true }));
    await waitTab('cat=docs');
    const docs = await satinePageEval('cat=docs', PAGE_INFO);
    assert.equal(docs.results[0].href, `${BASE}/docs/manual.pdf`);
    assert.equal(docs.results[0].badge, 'Indexed page');
    assert.match(docs.results[0].meta, /PDF/);

    // Typo correction on the page.
    await page.evaluate(() => window.satrine.go('satine://search/?q=pyhton%20guide', { newTab: true }));
    const typo = await satinePageEval('q=pyhton%20guide', PAGE_INFO);
    assert.match(typo.didYouMean, /Did you mean/);
    assert.match(typo.didYouMean, /python guide/);
    assert.equal(typo.results[0].badge, 'Indexed page', 'the corrected query finds the indexed guide first');
    assert.equal(typo.results[0].title, 'Saturn Guide for Stargazers');

    // An empty category view explains that only indexed pages appear there.
    await page.evaluate(() => window.satrine.go('satine://search/?q=anything&cat=academic', { newTab: true }));
    await waitTab('cat=academic');
    const empty = await satinePageEval('cat=academic', PAGE_INFO);
    assert.match(empty.text, /No indexed pages for/);
    assert.match(empty.text, /This view shows only pages that the Satine crawler has found and indexed/);
    assert.equal(empty.results.length, 0);
  });

  await step('Remove a page, recrawl a page, and keep the queue and history honest', async () => {
    await openDashboardFromSettings();
    await waitFor(async () => (await page.locator('#modal-root .sa-page').count()) >= 5, 'pages listed', 8000, 250);
    const before = await satineStatus();
    const row = page.locator('#modal-root .sa-page', { hasText: `${BASE}/discover` });
    assert.equal(await row.count(), 1, 'the sitemap page has one row');
    await row.locator('[data-action="satine-remove-page"]').click();
    const after = await waitFor(async () => {
      const s = await satineStatus();
      return s.indexed === before.indexed - 1 ? s : null;
    }, 'page removed from the index', 10000, 200);
    assert.equal(after.pages.some((p) => p.url === `${BASE}/discover`), false);
    assert.ok(dialogs.some((m) => /Remove this page from the Satine index/.test(m)), 'removal asked for confirmation first');
    assert.ok(!after.pages.some((p) => p.url === `${BASE}/discover`));
    const res = await page.evaluate((u) => window.satrine.satineSearch('Page Found In The Sitemap', { limit: 5 }), BASE);
    assert.equal(res.ok, true);
    assert.equal(res.results.some((r) => r.url === `${BASE}/discover`), false, 'a removed page no longer appears in the index search');
    // Recrawl the guide page.
    const guideRow = page.locator('#modal-root .sa-page', { hasText: `${BASE}/guide` });
    await guideRow.locator('[data-action="satine-recrawl-page"]').click();
    const recrawled = await waitFor(async () => {
      const s = await satineStatus();
      return s.running === false && s.queue === 0 && s.history && s.history[0] && s.history[0].url === `${BASE}/guide` && s.history[0].ok === true ? s : null;
    }, 'guide page recrawled', 15000, 200);
    assert.equal(recrawled.indexed, after.indexed, 'recrawl keeps the same page count');
    indexedCount = recrawled.indexed;
    assert.ok(recrawled.history[0].note.length > 0, 'the crawl history records what happened');
  });

  await step('Restart: the Satine index, config and results are saved on disk and load again', async () => {
    await page.evaluate(() => window.SatrineUI.closeModal());
    await sleep(400);
    await app.close();
    await sleep(900);
    const dbFile = path.join(USER_DATA, 'search', 'index.sqlite');
    assert.equal(fs.existsSync(dbFile), true, 'the SQLite index database exists in the user data folder');
    assert.equal(fs.existsSync(path.join(USER_DATA, 'search', 'pages.json')), false, 'new indexes are not stored in pages.json');
    assert.equal(fs.existsSync(`${dbFile}.bak`), true, 'a backup copy of the index database exists');
    const diskDb = new DatabaseSync(dbFile);
    const stored = diskDb.prepare('SELECT COUNT(*) AS n FROM pages').get();
    const dbTables = diskDb.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    const storedDocs = diskDb.prepare('SELECT data FROM pages').all().map((r) => JSON.parse(r.data));
    diskDb.close();
    assert.equal(Number(stored.n), indexedCount, 'every indexed page is in the SQLite database');
    assert.ok(dbTables.includes('pages') && dbTables.includes('meta'), 'the database has pages and meta tables');
    assert.ok(storedDocs.some((d) => String(d.url).endsWith('/guide')), 'the guide page is stored as a database row');
    assert.equal(fs.existsSync(path.join(USER_DATA, 'search', 'pages.json')), false);
    const stateFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'search', 'state.json'), 'utf8'));
    assert.equal(stateFile.config.defaultDelayMs, 50, 'crawl limits are saved');
    await launch();
    await directRoute();
    const st = await satineStatus();
    assert.equal(st.ok, true);
    assert.equal(st.indexed, indexedCount, 'indexed pages survive a restart');
    assert.equal(st.config.defaultDelayMs, 50);
    assert.equal(st.running, false);
    assert.equal(st.database.engine, 'sqlite');
    assert.equal(st.health.database.integrity, 'ok');
    assert.equal(st.health.ok, true);
    assert.equal(st.health.status, 'healthy');
    assert.ok(st.health.counts.pages === indexedCount && st.health.counts.terms > 0);
    assert.equal(fs.existsSync(path.join(USER_DATA, 'search', 'pages.json')), false, 'no pages.json is created on a restart');
    await page.evaluate(() => window.satrine.go('satine://search/?q=saturn%20rings%20guide', { newTab: true }));
    await waitTab('q=saturn%20rings%20guide');
    const info = await satinePageEval('q=saturn%20rings%20guide', PAGE_INFO);
    assert.equal(info.results[0].title, 'Saturn Guide for Stargazers');
    assert.equal(info.results[0].badge, 'Indexed page', 'saved index results still rank first after a restart');
  });

  await step('Clear index: all indexed pages and history are removed, directory search still works', async () => {
    await openDashboardFromSettings();
    await page.click('#modal-root [data-action="satine-clear-index"]');
    const st = await waitFor(async () => { const s = await satineStatus(); return s.ok && s.indexed === 0 && s.queue === 0 ? s : null; }, 'index cleared', 10000, 200);
    assert.equal(st.discovered, 0);
    assert.ok(dialogs.some((m) => /Clear the whole Satine index/.test(m)), 'clearing asked for confirmation first');
    await waitFor(async () => /No pages are indexed yet/.test((await modalInfo()).text), 'dashboard shows the empty state', 8000, 250);
    assert.equal(await page.locator('#modal-root .sa-page').count(), 0);
    await waitFor(async () => (await page.locator('#modal-root .sa-health').getAttribute('data-health-status')) === 'empty', 'index health shows the empty state after clearing', 8000, 250);
    assert.match(await page.locator('#modal-root .sa-health').innerText(), /Empty index/);
    await page.evaluate(() => window.SatrineUI.closeModal());
    await waitFor(modalHidden, 'dashboard closed', 5000);
    const clearedDb = new DatabaseSync(path.join(USER_DATA, 'search', 'index.sqlite'));
    assert.equal(Number(clearedDb.prepare('SELECT COUNT(*) AS n FROM pages').get().n), 0, 'cleared pages are removed from the database');
    clearedDb.close();
    assert.equal(fs.existsSync(`${path.join(USER_DATA, 'search', 'index.sqlite')}.bak`), true, 'the backup copy stays after clearing');
    // The built-in directory still works without the crawled index.
    await page.evaluate(() => window.satrine.go('satine://search/?q=tor%20check', { newTab: true }));
    await waitTab('q=tor%20check');
    const info = await satinePageEval('q=tor%20check', PAGE_INFO);
    assert.equal(info.results[0].title, 'Tor Project — Tor Check');
    assert.equal(info.results[0].badge, 'Satine Index');
    assert.ok(info.text.includes('0 indexed pages'), 'the page says the crawled index is empty');
    assert.match(info.text, /never asks another search engine/i);
    assert.equal(info.scripts, 0);
  });

  await app.close();
  await new Promise((resolve) => server.close(resolve));
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }

  const passed = results.filter((r) => r.ok).length;
  console.log(`\nSatine Search E2E: ${passed}/${results.length} steps passed.`);
  if (consoleErrors.length) console.log('Renderer console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  if (passed !== results.length) process.exitCode = 1;
}

run().catch(async (err) => {
  console.error('FAILED:', err && err.stack ? err.stack : err);
  try { if (app) await app.close(); } catch (_) { /* ignore */ }
  try { server.close(); } catch (_) { /* ignore */ }
  try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  process.exit(1);
});
