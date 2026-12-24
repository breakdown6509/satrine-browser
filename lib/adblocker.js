'use strict';

// Ad blocking engine for Satrine.
//
// Uses the free, open-source Ghostery adblocker library (MPL-2.0) with free public
// filter lists: EasyList and EasyPrivacy (GPLv3 / CC BY-SA 3.0) and uBlock Origin
// filters (GPLv3). The lists are bundled with the app so blocking works offline on
// the first start, and are refreshed from the official list files when a privacy
// route is connected.
//
// Ghostery's own webRequest helpers are not used because Electron allows one
// listener per webRequest event; main.js calls this engine from its existing
// request handler instead. Cosmetic filters (hiding ad spaces and page scriptlets)
// use Ghostery's sandboxed preload script, registered on each tab session.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ElectronBlocker, fromElectronDetails } = require('@ghostery/adblocker-electron');

const ASSET_DIR = path.join(__dirname, 'adblocker-assets');
const PRELOAD_PATH = require.resolve('@ghostery/adblocker-electron-preload');
const CDN = 'https://raw.githubusercontent.com/ghostery/adblocker/master/packages/adblocker/assets';
const RESOURCES_FILE = 'ublock-origin-resources.json';
const RESOURCES_URL = `${CDN}/ublock-origin/resources.json`;

// Peter Lowe's server list is not included because its redistribution terms are not
// clearly stated. The lists below carry free licenses (see adblocker-assets/LICENSES.md).
const BUNDLED_LISTS = [
  { file: 'easylist-easylist.txt', title: 'EasyList', url: `${CDN}/easylist/easylist.txt` },
  { file: 'easylist-easyprivacy.txt', title: 'EasyPrivacy', url: `${CDN}/easylist/easyprivacy.txt` },
  { file: 'ublock-origin-badware.txt', title: 'uBlock filters - Badware risks', url: `${CDN}/ublock-origin/badware.txt` },
  { file: 'ublock-origin-filters-2020.txt', title: 'uBlock filters - 2020', url: `${CDN}/ublock-origin/filters-2020.txt` },
  { file: 'ublock-origin-filters-2021.txt', title: 'uBlock filters - 2021', url: `${CDN}/ublock-origin/filters-2021.txt` },
  { file: 'ublock-origin-filters-2022.txt', title: 'uBlock filters - 2022', url: `${CDN}/ublock-origin/filters-2022.txt` },
  { file: 'ublock-origin-filters-2023.txt', title: 'uBlock filters - 2023', url: `${CDN}/ublock-origin/filters-2023.txt` },
  { file: 'ublock-origin-filters-2024.txt', title: 'uBlock filters - 2024', url: `${CDN}/ublock-origin/filters-2024.txt` },
  { file: 'ublock-origin-filters-2025.txt', title: 'uBlock filters - 2025', url: `${CDN}/ublock-origin/filters-2025.txt` },
  { file: 'ublock-origin-filters-2026.txt', title: 'uBlock filters - 2026', url: `${CDN}/ublock-origin/filters-2026.txt` },
  { file: 'ublock-origin-filters.txt', title: 'uBlock filters', url: `${CDN}/ublock-origin/filters.txt` },
  { file: 'ublock-origin-quick-fixes.txt', title: 'uBlock filters - Quick fixes', url: `${CDN}/ublock-origin/quick-fixes.txt` },
  { file: 'ublock-origin-resource-abuse.txt', title: 'uBlock filters - Resource abuse', url: `${CDN}/ublock-origin/resource-abuse.txt` },
  { file: 'ublock-origin-unbreak.txt', title: 'uBlock filters - Unbreak', url: `${CDN}/ublock-origin/unbreak.txt` },
  { file: 'ublock-origin-privacy.txt', title: 'uBlock filters - Privacy', url: `${CDN}/ublock-origin/privacy.txt` },
];

const PETER_LOWE_DUP_MARKER = '! [dup] from peter-lowe/serverlist.txt';

// Ghostery's EasyList and EasyPrivacy copies comment out rules that duplicate Peter Lowe's
// server list. Satrine does not bundle that list (its redistribution terms are not clearly
// stated), so the rules marked as duplicates of it are restored to active filters here, for
// both the bundled lists and refreshed lists.
function restorePeterLoweRules(text) {
  if (typeof text !== 'string' || !text.includes(PETER_LOWE_DUP_MARKER)) return text;
  const lines = text.split(/\r?\n/);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const next = lines[i + 1] || '';
    if (lines[i] === PETER_LOWE_DUP_MARKER && next.startsWith('! ') && !next.startsWith('! [dup]')) {
      out.push(next.slice(2));
      i += 1;
    } else {
      out.push(lines[i]);
    }
  }
  return out.join('\n');
}

const CACHE_FORMAT = 1;
const CACHE_ENGINE_FILE = 'adblock-engine.bin';
const CACHE_META_FILE = 'adblock-lists.json';
const REFRESH_INTERVAL_MS = 4 * 24 * 60 * 60 * 1000;
const REFRESH_RETRY_MS = 60 * 60 * 1000;
const MIN_LIST_BYTES = 1000;

function sha256(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function listVersion(lists, resources) {
  const hash = crypto.createHash('sha256');
  for (const item of lists) {
    hash.update(String(item.name));
    hash.update('\0');
    hash.update(String(item.content));
    hash.update('\0');
  }
  hash.update(String(resources));
  return hash.digest('hex');
}

function loadBundledAssets(assetDir = ASSET_DIR) {
  const lists = BUNDLED_LISTS.map((item) => ({
    name: item.file,
    content: restorePeterLoweRules(fs.readFileSync(path.join(assetDir, item.file), 'utf8')),
  }));
  const resources = fs.readFileSync(path.join(assetDir, RESOURCES_FILE), 'utf8');
  return { lists, resources };
}

function validateListText(text) {
  // Filter lists start with comment or header lines such as [Adblock Plus 2.0] or "! Title".
  return typeof text === 'string' && text.length >= MIN_LIST_BYTES && /(^|\n)\s*(?:!|#|\[)/.test(text);
}

function validateResources(text) {
  if (typeof text !== 'string' || text.length < MIN_LIST_BYTES) return false;
  try {
    const data = JSON.parse(text);
    return Boolean(data && Array.isArray(data.scriptlets) && data.scriptlets.length > 0);
  } catch (_) {
    return false;
  }
}

function buildEngine(lists, resources) {
  const filters = lists.map((item) => item.content).join('\n');
  const engine = ElectronBlocker.parse(filters, {
    enableMutationObserver: true,
    loadNetworkFilters: true,
    loadCosmeticFilters: true,
    loadExceptionFilters: true,
    loadGenericCosmeticsFilters: true,
    loadExtendedSelectors: false,
    loadCSPFilters: false,
  });
  engine.updateResources(resources, sha256(resources).slice(0, 16));
  return engine;
}

// Yahoo Mail hides the message body when an ad blocker filters its pages. Yahoo's own help page
// ("Fix problems with Yahoo websites due to ad blocking software") says ad blockers can hide
// messages in Yahoo Mail. Satrine therefore leaves Yahoo Mail out of ad blocking: network
// matches, cosmetic rules and scriptlets are all skipped for this site, as if the visitor had
// paused the blocker there. Other Yahoo sites (for example www.yahoo.com) still get ad blocking.
function isYahooMailUrl(url) {
  try {
    const host = new URL(String(url || '')).hostname.toLowerCase().replace(/\.$/, '');
    if (host === 'mail.yahoo.com' || host.endsWith('.mail.yahoo.com')) return true;
    return /^mail\.yahoo\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/i.test(host);
  } catch (_) { return false; }
}

/** True when a request must skip ad blocking because it or its page is Yahoo Mail. */
function shouldSkipAdblock(url, referrer, pageUrl) {
  return isYahooMailUrl(url) || isYahooMailUrl(referrer) || isYahooMailUrl(pageUrl);
}

function createAdblocker({ userDataDir = '', assetDir = ASSET_DIR, log = () => {}, now = () => Date.now() } = {}) {
  let engine = null;
  let version = '';
  let source = 'bundled';
  let updatedAt = 0;
  let lastCheckAt = 0;
  let lastAttemptAt = 0;
  let cached = false;
  let bundledVersion = '';
  let listTitles = BUNDLED_LISTS.map((item) => item.title);
  let meta = null;

  const engineFile = userDataDir ? path.join(userDataDir, CACHE_ENGINE_FILE) : '';
  const metaFile = userDataDir ? path.join(userDataDir, CACHE_META_FILE) : '';

  function info() {
    return { source, cached, version, updatedAt, lastCheckAt, listCount: listTitles.length, lists: listTitles.slice() };
  }

  function readMeta() {
    if (!metaFile) return null;
    try {
      const data = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      return data && typeof data === 'object' ? data : null;
    } catch (_) {
      return null;
    }
  }

  function saveMeta(next) {
    meta = next;
    if (!metaFile) return;
    try {
      fs.mkdirSync(path.dirname(metaFile), { recursive: true });
      fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2));
    } catch (err) {
      log(`Could not save ad blocking list info: ${err.message}`);
    }
  }

  function saveCache() {
    if (!engine || !engineFile || !metaFile) return;
    try {
      fs.mkdirSync(path.dirname(engineFile), { recursive: true });
      const tmp = `${engineFile}.tmp`;
      fs.writeFileSync(tmp, Buffer.from(engine.serialize()));
      fs.renameSync(tmp, engineFile);
      saveMeta(meta);
    } catch (err) {
      log(`Could not save ad blocking cache: ${err.message}`);
    }
  }

  function tryCachedEngine() {
    if (!engineFile) return null;
    try {
      const buf = fs.readFileSync(engineFile);
      if (!buf || buf.length < 1024) return null;
      const loaded = ElectronBlocker.deserialize(new Uint8Array(buf));
      if (!loaded || typeof loaded.match !== 'function' || typeof loaded.getCosmeticsFilters !== 'function' || typeof loaded.serialize !== 'function') return null;
      if (!loaded.config || loaded.config.loadNetworkFilters !== true || loaded.config.loadCosmeticFilters !== true) return null;
      return loaded;
    } catch (err) {
      log(`Ad blocking cache ignored: ${err.message}`);
      return null;
    }
  }

  const ready = (async () => {
    const bundled = loadBundledAssets(assetDir);
    bundledVersion = listVersion(bundled.lists, bundled.resources);
    const saved = readMeta();
    if (saved && saved.format === CACHE_FORMAT && saved.version && saved.bundledVersion === bundledVersion) {
      const loaded = tryCachedEngine();
      if (loaded) {
        engine = loaded;
        version = saved.version;
        source = saved.source === 'network' ? 'network' : 'bundled';
        updatedAt = Number(saved.updatedAt) || now();
        lastCheckAt = Number(saved.lastCheckAt) || 0;
        cached = true;
        if (Array.isArray(saved.lists) && saved.lists.length) listTitles = saved.lists;
        meta = saved;
        return info();
      }
    }
    engine = buildEngine(bundled.lists, bundled.resources);
    version = bundledVersion;
    source = 'bundled';
    updatedAt = now();
    // Keep the last successful network check time so list updates stay on schedule.
    lastCheckAt = saved && Number(saved.lastCheckAt) ? Number(saved.lastCheckAt) : 0;
    cached = false;
    listTitles = BUNDLED_LISTS.map((item) => item.title);
    meta = { format: CACHE_FORMAT, version, bundledVersion, source, updatedAt, lastCheckAt, lists: listTitles };
    saveCache();
    return info();
  })();

  function shouldRefresh(at = now()) {
    if (!engine) return false;
    if (lastAttemptAt && at - lastAttemptAt < REFRESH_RETRY_MS) return false;
    const fresh = Boolean(lastCheckAt) && at - lastCheckAt <= REFRESH_INTERVAL_MS;
    return !fresh;
  }

  async function refresh(fetchText) {
    lastAttemptAt = now();
    if (typeof fetchText !== 'function') return { ok: false, error: 'No network fetch is available.' };
    try {
      const lists = await Promise.all(BUNDLED_LISTS.map(async (item) => ({
        name: item.file,
        content: restorePeterLoweRules(await fetchText(item.url)),
      })));
      const resources = await fetchText(RESOURCES_URL);
      for (let i = 0; i < lists.length; i += 1) {
        if (!validateListText(lists[i].content)) throw new Error(`The downloaded ${BUNDLED_LISTS[i].title} list is not valid.`);
      }
      if (!validateResources(resources)) throw new Error('The downloaded filter resources are not valid.');
      const nextVersion = listVersion(lists, resources);
      if (nextVersion === version && engine) {
        lastCheckAt = now();
        saveMeta({ ...(meta || {}), format: CACHE_FORMAT, version, bundledVersion, source, updatedAt, lastCheckAt, lists: listTitles });
        return { ok: true, updated: false, version, source };
      }
      const nextEngine = buildEngine(lists, resources); // parse before swapping, so a bad list keeps the old engine
      lastCheckAt = now();
      engine = nextEngine;
      version = nextVersion;
      source = 'network';
      updatedAt = lastCheckAt;
      cached = false;
      listTitles = BUNDLED_LISTS.map((item) => item.title);
      meta = { format: CACHE_FORMAT, version, bundledVersion, source, updatedAt, lastCheckAt, lists: listTitles };
      saveCache();
      return { ok: true, updated: true, version, source };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  // Returns { blocked, filter, redirect } when the engine blocks a subresource request,
  // or null when the request can continue. Page navigations (mainFrame) are never blocked.
  // Redirect rules (safe stubs) are cancelled like other blocked requests: Electron's
  // webRequest does not load data: URL redirects (the request ends with ERR_ABORTED).
  function matchDetails(details) {
    if (!engine || !details) return null;
    try {
      const request = fromElectronDetails(details);
      if (!request || request.isMainFrame()) return null;
      const result = engine.match(request);
      if (!result) return null;
      if (!result.match && !result.redirect) return null;
      return { blocked: true, filter: result.filter ? String(result.filter) : '', redirect: Boolean(result.redirect) };
    } catch (err) {
      log(`Ad blocking match error: ${err.message}`);
      return null;
    }
  }

  // Called from main.js for the '@ghostery/adblocker/inject-cosmetic-filters' IPC channel.
  // Only http(s) pages receive cosmetic filters; built-in pages are left untouched.
  // Yahoo Mail is skipped: its filter rules hide the message view (see isYahooMailUrl).
  async function handleCosmeticInjection(event, url, msg) {
    if (!engine) return;
    if (!/^https?:\/\//i.test(String(url || ''))) return;
    if (isYahooMailUrl(url)) return;
    await engine.onInjectCosmeticFilters(event, url, msg);
  }

  return {
    ready,
    get engine() { return engine; },
    get info() { return info(); },
    shouldRefresh,
    refresh,
    matchDetails,
    handleCosmeticInjection,
    isYahooMailUrl,
    shouldSkipAdblock,
  };
}

module.exports = {
  createAdblocker,
  isYahooMailUrl,
  shouldSkipAdblock,
  loadBundledAssets,
  restorePeterLoweRules,
  listVersion,
  validateListText,
  validateResources,
  BUNDLED_LISTS,
  RESOURCES_URL,
  ASSET_DIR,
  PRELOAD_PATH,
  CACHE_ENGINE_FILE,
  CACHE_META_FILE,
  REFRESH_INTERVAL_MS,
};
