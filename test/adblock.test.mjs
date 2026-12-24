import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const adblockLib = require('../lib/adblocker.js');

let sharedDir = null;
let shared = null;

async function getShared() {
  if (!shared) {
    sharedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-adblock-shared-'));
    shared = adblockLib.createAdblocker({ userDataDir: sharedDir });
    await shared.ready;
  }
  return shared;
}

test.after(() => {
  if (sharedDir) fs.rmSync(sharedDir, { recursive: true, force: true });
});

test('bundled ad filter lists are free-licensed and present', () => {
  assert.equal(adblockLib.BUNDLED_LISTS.length, 15, 'EasyList, EasyPrivacy and 13 uBlock Origin lists are bundled');
  for (const item of adblockLib.BUNDLED_LISTS) {
    const file = path.join(adblockLib.ASSET_DIR, item.file);
    assert.ok(fs.existsSync(file), `${item.file} exists`);
    assert.ok(adblockLib.validateListText(fs.readFileSync(file, 'utf8')), `${item.file} is a filter list`);
  }
  const titles = adblockLib.BUNDLED_LISTS.map((item) => item.title);
  for (const title of ['EasyList', 'EasyPrivacy', 'uBlock filters - Badware risks', 'uBlock filters - 2020', 'uBlock filters - 2025', 'uBlock filters - 2026', 'uBlock filters - Quick fixes', 'uBlock filters - Unbreak', 'uBlock filters - Privacy']) {
    assert.ok(titles.includes(title), `${title} is bundled`);
  }
  assert.ok(adblockLib.BUNDLED_LISTS.some((item) => item.url.endsWith('/ublock-origin/filters-2025.txt')), 'the 2025 uBlock list is in the refresh set');
  assert.ok(adblockLib.BUNDLED_LISTS.some((item) => item.url.endsWith('/ublock-origin/filters-2026.txt')), 'the 2026 uBlock list is in the refresh set');
  const resources = fs.readFileSync(path.join(adblockLib.ASSET_DIR, 'ublock-origin-resources.json'), 'utf8');
  assert.ok(adblockLib.validateResources(resources), 'uBlock Origin scriptlet resources are valid');
  const licenses = fs.readFileSync(path.join(adblockLib.ASSET_DIR, 'LICENSES.md'), 'utf8');
  for (const word of ['MPL', 'GPLv3', 'CC BY-SA', 'EasyList authors', 'https://easylist.to/', 'deduplicated', 'restorePeterLoweRules', 'GPL-3.0.txt', 'CC-BY-SA-3.0.txt']) {
    assert.ok(licenses.includes(word), `LICENSES.md mentions ${word}`);
  }
  assert.ok(fs.statSync(path.join(adblockLib.ASSET_DIR, 'GPL-3.0.txt')).size > 30000, 'the GPLv3 license text is bundled');
  assert.ok(fs.statSync(path.join(adblockLib.ASSET_DIR, 'CC-BY-SA-3.0.txt')).size > 15000, 'the CC BY-SA 3.0 license text is bundled');
  const sample = 'a\n! [dup] from peter-lowe/serverlist.txt\n! ||restored.example^$third-party\nb\n';
  assert.equal(adblockLib.restorePeterLoweRules(sample), 'a\n||restored.example^$third-party\nb\n', 'rules commented as duplicates of the Peter Lowe list are restored');
  assert.equal(adblockLib.restorePeterLoweRules('a\n! [dup] from easylist/easylist.txt\n! ||stay.example^\n'), 'a\n! [dup] from easylist/easylist.txt\n! ||stay.example^\n', 'duplicates of bundled lists stay commented out');
  assert.ok(!adblockLib.BUNDLED_LISTS.some((item) => /peter-lowe|serverlist/i.test(item.url)), 'the unclear-license Peter Lowe list is not shipped');
  assert.ok(fs.existsSync(adblockLib.PRELOAD_PATH), 'Ghostery preload script exists');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.dependencies['@ghostery/adblocker-electron'], 'Ghostery adblocker library is a dependency');
  assert.ok(pkg.dependencies['@ghostery/adblocker-electron-preload'], 'Ghostery preload is a direct dependency');
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages['node_modules/@ghostery/adblocker-electron'].license, 'MPL-2.0');
  assert.equal(lock.packages['node_modules/@ghostery/adblocker-electron-preload'].version, lock.packages['node_modules/@ghostery/adblocker-electron'].version, 'library and preload versions match');
});

test('ad blocking engine cancels ad and tracking requests and keeps normal sites', async () => {
  const ab = await getShared();
  const info = ab.info;
  assert.equal(info.source, 'bundled');
  assert.equal(info.cached, false);
  assert.equal(info.listCount, adblockLib.BUNDLED_LISTS.length);
  const details = (resourceType, url, referrer = 'https://mail.yahoo.com/') => ({ id: 7, url, resourceType, referrer, webContentsId: 3 });
  for (const [type, url] of [
    ['image', 'https://ads.yahoo.com/ads/banner_300x250.jpg'],
    ['script', 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'],
    ['xmlhttprequest', 'https://geo.yahoo.com/p?ads=1'],
    ['script', 'https://www.google-analytics.com/analytics.js'],
    ['image', 'https://www.google-analytics.com/collect?v=1&tid=UA-1'],
    ['script', 'https://cdn.taboola.com/libtrc/example/loader.js'],
    ['image', 'https://sb.scorecardresearch.com/p?c1=2&c2=1'],
    ['image', 'https://example.2o7.net/b/ss/example/1'],
    ['script', 'https://gurusmac.org/app.js'],
  ]) {
    const match = ab.matchDetails(details(type, url));
    assert.ok(match && match.blocked, `${url} is blocked`);
    assert.ok(match.filter.length > 0, 'the matched filter is reported');
  }
  const redirect = ab.matchDetails(details('script', 'https://www.google-analytics.com/analytics.js'));
  assert.equal(redirect.blocked, true, 'tracking stub rules cancel the request');
  assert.equal(redirect.redirect, true, 'a redirect rule is reported as such for tests');
  assert.equal(redirect.redirectUrl, undefined, 'no data URL redirect is returned (Electron cancels data URL redirects)');
  // Page navigations and normal first-party assets are left alone.
  assert.equal(ab.matchDetails({ id: 8, url: 'https://ads.yahoo.com/', resourceType: 'mainFrame', referrer: '', webContentsId: 3 }), null);
  assert.equal(ab.matchDetails(details('script', 'https://mail.yahoo.com/app.js', 'https://mail.yahoo.com/')), null);
  assert.equal(ab.matchDetails(details('image', 'https://cdn.example.com/logo.png', 'https://example.com/')), null);
  assert.equal(ab.matchDetails(details('mainFrame', 'https://www.example.com/')), null);
  assert.equal(ab.matchDetails(null), null);
  // Yahoo Mail is left out of ad blocking so its messages display (known ad blocker issue).
  for (const url of [
    'https://mail.yahoo.com/',
    'https://mail.yahoo.com/n/folders/1?.src=ym&reason=myc',
    'https://mail.yahoo.com/d/folders/1/messages/123',
    'https://a.mail.yahoo.com/x',
    'https://mail.yahoo.com./',
    'https://mail.yahoo.co.jp/',
    'https://mail.yahoo.com.au/',
    'https://mail.yahoo.co.uk/',
    'https://mail.yahoo.fr/',
  ]) {
    assert.equal(adblockLib.isYahooMailUrl(url), true, `${url} is Yahoo Mail`);
  }
  for (const url of [
    'https://www.yahoo.com/',
    'https://search.yahoo.com/search?p=a',
    'https://notmail.yahoo.com/',
    'https://mail.yahoo.example/',
    'https://mail.yahoo.com.evil.example/',
    'https://example.com/mail.yahoo.com',
    '',
    'not a url',
    null,
  ]) {
    assert.equal(adblockLib.isYahooMailUrl(url), false, `${url} is not Yahoo Mail`);
  }
  assert.equal(adblockLib.shouldSkipAdblock('https://mail.yahoo.com/', '', ''), true, 'a Yahoo Mail address skips ad blocking');
  assert.equal(adblockLib.shouldSkipAdblock('https://ads.yahoo.com/ads/banner.jpg', 'https://mail.yahoo.com/', ''), true, 'a Yahoo Mail referrer skips ad blocking');
  assert.equal(adblockLib.shouldSkipAdblock('https://geo.yahoo.com/p?ads=1', '', 'https://mail.yahoo.com/n/folders/1'), true, 'a request from a Yahoo Mail tab skips ad blocking even without a referrer');
  assert.equal(adblockLib.shouldSkipAdblock('https://ads.yahoo.com/ads/banner.jpg', 'http://demo.localhost:34567/adblock', 'http://demo.localhost:34567/adblock'), false, 'requests from other pages are still matched');
});

test('cosmetic filters hide Yahoo Mail ad spaces, run scriptlets and hide generic ads', async () => {
  const ab = await getShared();
  const engine = ab.engine;
  const mail = engine.getCosmeticsFilters({
    url: 'https://mail.yahoo.com/', hostname: 'mail.yahoo.com', domain: 'yahoo.com',
    getBaseRules: true, getInjectionRules: true, getExtendedRules: false, getRulesFromHostname: true, getRulesFromDOM: false,
    classes: [], hrefs: [], ids: [],
  });
  assert.equal(mail.active, true);
  assert.ok(mail.styles.includes('[data-test-id="right-rail-ad"]'), 'Yahoo Mail right rail ad selector is present');
  assert.ok(mail.styles.includes('a[data-test-id="search-ad"]'), 'Yahoo Mail search ad selector is present');
  assert.ok((mail.scripts || []).length >= 4, 'Yahoo Mail scriptlets are included');
  assert.ok((mail.scripts || []).every((script) => /scriptletGlobals|json-prune/.test(String(script))), 'scriptlets come from uBlock Origin resources');

  const home = engine.getCosmeticsFilters({
    url: 'https://www.yahoo.com/', hostname: 'www.yahoo.com', domain: 'yahoo.com',
    getBaseRules: true, getInjectionRules: true, getExtendedRules: false, getRulesFromHostname: true, getRulesFromDOM: false,
    classes: [], hrefs: [], ids: [],
  });
  assert.ok(home.styles.includes('#adsStream'), 'Yahoo home page ad stream selector is present');
  assert.ok((home.scripts || []).length >= 1, 'Yahoo home page scriptlets are present');

  const generic = engine.getCosmeticsFilters({
    url: 'https://example.com/', hostname: 'example.com', domain: 'example.com',
    getBaseRules: false, getInjectionRules: false, getExtendedRules: false, getRulesFromHostname: false, getRulesFromDOM: true,
    classes: ['advertisement', 'leaderboard'], hrefs: [], ids: ['yahoo_ads'],
  });
  assert.ok(generic.styles.includes('#yahoo_ads'), 'generic id ad slot is hidden');
  assert.ok(generic.styles.includes('.advertisement.leaderboard'), 'generic class ad slot is hidden');

  // The local E2E page is served from demo.localhost, which the engine treats as a real domain.
  const local = engine.getCosmeticsFilters({
    url: 'http://demo.localhost:34567/adblock', hostname: 'demo.localhost', domain: 'demo.localhost',
    getBaseRules: true, getInjectionRules: true, getExtendedRules: false, getRulesFromHostname: true, getRulesFromDOM: false,
    classes: [], hrefs: [], ids: [],
  });
  assert.ok(local.styles.includes('[class^="adDisplay-module"]'), 'base hiding rules apply to the local test host');
});

test('serialized engine cache loads fast, keeps blocking and ignores corrupt files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-adblock-cache-'));
  try {
    const first = adblockLib.createAdblocker({ userDataDir: dir });
    const firstInfo = await first.ready;
    const cacheFile = path.join(dir, adblockLib.CACHE_ENGINE_FILE);
    const metaFile = path.join(dir, adblockLib.CACHE_META_FILE);
    assert.ok(fs.existsSync(cacheFile), 'engine cache file is written');
    assert.ok(fs.statSync(cacheFile).size > 1000000, 'engine cache holds the compiled filter lists');
    const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
    assert.equal(meta.version, firstInfo.version);
    assert.equal(meta.source, 'bundled');

    const started = Date.now();
    const second = adblockLib.createAdblocker({ userDataDir: dir });
    const secondInfo = await second.ready;
    assert.equal(secondInfo.cached, true);
    assert.equal(secondInfo.version, firstInfo.version);
    assert.equal(secondInfo.source, 'bundled');
    assert.ok(Date.now() - started < 3000, 'cached engine loads without reparsing the lists');
    assert.ok(second.matchDetails({ id: 1, url: 'https://ads.yahoo.com/ads/banner_300x250.jpg', resourceType: 'image', referrer: 'https://mail.yahoo.com/' }).blocked);

    fs.writeFileSync(cacheFile, Buffer.from('broken cache'));
    const third = adblockLib.createAdblocker({ userDataDir: dir });
    const thirdInfo = await third.ready;
    assert.equal(thirdInfo.cached, false, 'a corrupt cache is rebuilt from the bundled lists');
    assert.equal(thirdInfo.version, firstInfo.version);
    assert.ok(third.matchDetails({ id: 1, url: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', resourceType: 'script', referrer: 'https://example.com/' }).blocked);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('filter list refresh swaps in new lists and keeps the old engine on failure', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-adblock-refresh-'));
  try {
    const bundle = adblockLib.loadBundledAssets();
    const mockFetch = async (url) => {
      if (url === adblockLib.RESOURCES_URL) return bundle.resources;
      const item = adblockLib.BUNDLED_LISTS.find((entry) => entry.url === url);
      assert.ok(item, `known list URL ${url}`);
      let text = bundle.lists.find((entry) => entry.name === item.file).content;
      if (item.file === 'easylist-easylist.txt') text += '\n||satrine-adblock-refresh-test.example^\n';
      return text;
    };
    const ab = adblockLib.createAdblocker({ userDataDir: dir });
    const info = await ab.ready;
    assert.equal(ab.shouldRefresh(), true, 'a fresh bundled engine asks for a list update');
    const out = await ab.refresh(mockFetch);
    assert.equal(out.ok, true);
    assert.equal(out.updated, true);
    assert.equal(out.source, 'network');
    assert.notEqual(out.version, info.version);
    assert.equal(ab.shouldRefresh(), false, 'a successful update waits for the next interval');
    const probe = { id: 2, url: 'https://satrine-adblock-refresh-test.example/ad.js', resourceType: 'script', referrer: 'https://example.com/' };
    assert.equal(ab.matchDetails(probe).blocked, true, 'the refreshed rules are active');

    const again = await ab.refresh(mockFetch);
    assert.equal(again.ok, true);
    assert.equal(again.updated, false, 'identical lists are not rebuilt');
    const meta = JSON.parse(fs.readFileSync(path.join(dir, adblockLib.CACHE_META_FILE), 'utf8'));
    assert.equal(meta.source, 'network');
    assert.equal(meta.version, out.version);
    assert.ok(meta.lastCheckAt > 0);

    const offline = await ab.refresh(async () => { throw new Error('offline'); });
    assert.equal(offline.ok, false);
    assert.equal(ab.info.version, out.version, 'a failed update keeps the current lists');
    assert.ok(ab.matchDetails({ id: 3, url: 'https://ads.yahoo.com/ads/banner_300x250.jpg', resourceType: 'image', referrer: 'https://mail.yahoo.com/' }).blocked);

    const bad = await ab.refresh(async () => '<html>not a filter list</html>');
    assert.equal(bad.ok, false);
    assert.equal(ab.info.version, out.version, 'invalid lists are ignored');

    const reloaded = adblockLib.createAdblocker({ userDataDir: dir });
    const reloadedInfo = await reloaded.ready;
    assert.equal(reloadedInfo.cached, true);
    assert.equal(reloadedInfo.source, 'network');
    assert.equal(reloadedInfo.version, out.version);
    assert.equal(reloaded.matchDetails(probe).blocked, true, 'refreshed rules survive a restart');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Satrine wires free ad blocking into settings, request protection, tab sessions and pages', () => {
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  const renderer = fs.readFileSync(path.join(ROOT, 'app', 'renderer.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.6.5');
  assert.ok(main.includes('getAdblockerLib().createAdblocker('));
  assert.ok(main.includes('adblocker.matchDetails(details)'));
  assert.ok(main.includes('stats.adsBlocked += 1'));
  assert.ok(main.includes("if (adblocker && settings.blockAds !== false)"));
  assert.ok(main.includes("ses.registerPreloadScript({ type: 'frame', filePath: getAdblockerLib().PRELOAD_PATH })"));
  assert.ok(main.includes("'@ghostery/adblocker/inject-cosmetic-filters'"));
  assert.ok(main.includes("'@ghostery/adblocker/is-mutation-observer-enabled'"));
  const adblockSource = fs.readFileSync(path.join(ROOT, 'lib', 'adblocker.js'), 'utf8');
  assert.ok(adblockSource.includes('if (isYahooMailUrl(url)) return;'), 'cosmetic rules and scriptlets skip Yahoo Mail pages');
  assert.ok(main.includes('getAdblockerLib().shouldSkipAdblock(rawUrl, details.referrer, requestPageUrl(details))'), 'Yahoo Mail requests are left out of ad matching by address, referrer and owning page');
  assert.ok(main.includes('const adMatch = skipAdblock ? null : adblocker.matchDetails(details);'), 'ad matching is skipped for Yahoo Mail and Google sign-in pages');
  assert.ok(main.includes("const skipAdblock = isGoogleSignInUrl(rawUrl) || getAdblockerLib().shouldSkipAdblock(rawUrl, details.referrer, requestPageUrl(details));"), 'requests to Google sign-in hosts skip ad matching');
  assert.ok(main.includes('const wc = webContents.fromId(id);'), 'the owning tab or popup address is read for the skip check');
  assert.ok(main.includes('if (getAdblockerLib().isYahooMailUrl(frameUrl) || getAdblockerLib().isYahooMailUrl(url)) return;'), 'page rule requests from Yahoo Mail frames are ignored');
  assert.ok(main.includes('if (getAdblockerLib().isYahooMailUrl(frameUrl)) return false;'), 'the page DOM observer is off on Yahoo Mail');
  assert.ok(main.includes('blockAds: true,'));
  assert.ok(main.includes("blockAds: 'Ad blocking'"));
  assert.ok(main.includes('startAdblockListUpdates();'));
  assert.ok(main.includes('the privacy route is not ready yet'), 'list refresh waits for a ready privacy route');
  assert.ok(main.includes('const frameUrl = event && event.senderFrame ? String(event.senderFrame.url || \'\') : \'\';'), 'page rule requests check the sender frame');
  assert.ok(main.includes("&& /^https?:\\/\\//i.test(frameUrl)"), 'page rule IPC answers http(s) pages only');
  assert.ok(main.includes("const key of ['rememberMe', 'httpsOnly', 'blockTrackers', 'blockAds', 'stripParams']"));
  assert.ok(renderer.includes("toggleRow('blockAds', 'Block ads on websites'"));
  assert.ok(renderer.includes("'Blocks ad requests and hides ad spaces with the free EasyList, EasyPrivacy and uBlock Origin filter lists. Filter lists update automatically.'"));
  assert.ok(!renderer.includes('Yahoo Mail'), 'settings help text does not add extra matches for a "yahoo" settings search');
  assert.ok(renderer.includes('stats.adsBlocked'));
  assert.ok(renderer.includes("if (key === 'blockAds')"));
});
