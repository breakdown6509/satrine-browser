'use strict';

// Satine Search engine: own crawler, own on-disk index, own ranking.
// Nothing in this file asks Google, Bing, DuckDuckGo or any other search engine.
// The crawler obeys robots.txt, uses a polite delay per website, follows sitemaps, and only
// reads public http(s) pages. See docs/SEARCH_ENGINE.md for the architecture and limits.

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const T = require('./text');
const U = require('./urls');
const R = require('./robots');
const H = require('./html');
const Q = require('./query');
const { TextIndex, spamSignals, isAdult, qualityFactor, spamMultiplier } = require('./rank');
const { synonymsFor, synonymGroups, synonymWordCount } = require('./synonyms');
const { PageDatabase } = require('./storage');
const { buildHealth } = require('./health');

const ENGINE_VERSION = 1;
const SCHEMA_VERSION = 2;
const SYNONYM_WEIGHT = 0.45; // a synonym match counts less than a word the reader typed
const PROXIMITY_WINDOW = 24; // query words within this many words of each other add a bonus
const PROXIMITY_WEIGHT = 0.9;
const USER_AGENT = 'SatrineSearchBot/1.0 (Satine search engine; local desktop index)';
const CATEGORIES = ['web', 'docs', 'news', 'dev', 'academic'];
const TIME_RANGES = { any: 0, day: 86400000, week: 7 * 86400000, month: 31 * 86400000, year: 366 * 86400000 };
const DEFAULT_CONFIG = {
  autoRecrawl: true,
  maxDepth: 3,
  maxPagesPerHost: 50,
  maxPagesPerRun: 40,
  maxHosts: 25,
  maxQueue: 4000,
  maxConcurrency: 2,
  defaultDelayMs: 800,
  recrawlIntervalMinutes: 30,
  maxPageBytes: 2 * 1024 * 1024,
  robotsTtlMs: 30 * 60 * 1000,
};
const DOC_MIME = new Map([
  ['application/pdf', 'pdf'], ['application/msword', 'doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
  ['application/vnd.ms-excel', 'xls'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
  ['application/vnd.ms-powerpoint', 'ppt'],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'],
  ['application/epub+zip', 'epub'], ['text/csv', 'csv'], ['text/tab-separated-values', 'csv'],
]);
const RETRY_STATUS = new Set([429, 502, 503, 504]);
const RANKING_SIGNALS = [
  'Word match score (BM25) over title, headings, description, address and page text',
  'Exact phrase matches in the title, description and text',
  'Synonyms: related words widen a search at a lower weight (for example car \u2192 automobile)',
  'Word closeness: pages where your words appear near each other rank higher',
  'Title and heading matches: your words in the page title and headings rank higher',
  'Coverage: pages that contain more of your words rank higher',
  'Freshness from the page date or the last change time',
  'Links from other indexed pages',
  'Page quality: enough text scores higher than a stub',
  'Spam signals lower the score and are shown on the result',
  'Your filters: website, file type, language, dates, SafeSearch',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
const sha1 = (text) => crypto.createHash('sha1').update(String(text)).digest('hex');
const clampInt = (value, min, max, fallback) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

function originOf(url) {
  try { return new URL(url).origin.toLowerCase(); } catch (_) { return ''; }
}

function isLoopbackHost(url) {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === 'localhost' || h === '::1' || h === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(h);
  } catch (_) { return false; }
}

/** Minimal HTTP(S) GET with a size limit and timeout. Redirects are handled by the caller. */
function rawFetch(url, opts = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch (_) { reject(new Error('Bad address')); return; }
    const mod = u.protocol === 'https:' ? https : http;
    const maxBytes = opts.maxBytes || 2 * 1024 * 1024;
    let settled = false;
    const finish = (fn, value) => { if (settled) return; settled = true; fn(value); };
    let req;
    try {
      req = mod.request({
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        headers: {
          'user-agent': opts.userAgent || USER_AGENT,
          accept: 'text/html,application/xhtml+xml,text/plain,application/xml;q=0.9,*/*;q=0.5',
          'accept-language': 'en;q=0.8,*;q=0.5',
          'accept-encoding': 'identity',
        },
      }, (res) => {
        const chunks = [];
        let size = 0;
        let tooBig = false;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > maxBytes) { tooBig = true; req.destroy(); finish(reject, Object.assign(new Error('Page is larger than the size limit'), { permanent: true, tooBig: true })); return; }
          chunks.push(chunk);
        });
        res.on('end', () => finish(resolve, { status: res.statusCode || 0, headers: res.headers || {}, body: Buffer.concat(chunks), tooBig: false }));
        res.on('error', (err) => finish(reject, tooBig ? Object.assign(new Error('Page is larger than the size limit'), { permanent: true }) : err));
      });
    } catch (err) { reject(err); return; }
    req.setTimeout(opts.timeoutMs || 10000, () => { req.destroy(new Error('The website did not answer in time')); });
    req.on('error', (err) => finish(reject, err));
    req.end();
  });
}

function emptyStats() {
  return { indexed: 0, crawled: 0, failed: 0, skipped: 0, changed: 0, duplicates: 0, robotsBlocked: 0, runs: 0, lastCrawlAt: 0, lastRunMs: 0, pagesPerMinute: 0, bytesCrawled: 0 };
}

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, file);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function basenameOf(url) {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
    return decodeURIComponent(seg).replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').trim() || new URL(url).hostname;
  } catch (_) { return ''; }
}

class SearchEngine {
  constructor(options = {}) {
    if (!options.dir) throw new Error('SearchEngine needs a data folder (dir).');
    this.dir = options.dir;
    this.dbFile = path.join(this.dir, 'index.sqlite');
    this.legacyPagesFile = path.join(this.dir, 'pages.json');
    this.stateFile = path.join(this.dir, 'state.json');
    this.logger = typeof options.logger === 'function' ? options.logger : () => {};
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this.fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : rawFetch;
    this.allowLoopback = options.allowLoopback !== false;
    this.userAgent = options.userAgent || USER_AGENT;
    this.config = { ...DEFAULT_CONFIG };
    if (options.config && typeof options.config === 'object') Object.assign(this.config, options.config);

    this.docs = new Map(); // url -> doc
    this.textIndex = new TextIndex();
    this.hashIndex = new Map(); // content hash -> url
    this.seen = new Map(); // url -> { state, depth, discoveredAt, note, priority }
    this.queue = [];
    this.history = [];
    this.stats = emptyStats();
    this.hosts = new Map(); // origin -> { parsed, crawlDelaySec, nextAllowedAt, pagesFetched, sitemapsQueued, robotsStatus }
    this.hostSeenCounts = new Map(); // origin -> number of seen URLs (for the per-host cap)
    this.inLinkCounts = new Map();
    this.hostInLinkCounts = new Map();
    this.hostInFlight = new Set();
    this.workers = [];
    this._running = false;
    this._stopRequested = false;
    this._runPromise = null;
    this._processed = 0;
    this._runStarted = 0;
    this._scheduler = null;
    this._vocabDirty = true;
    this._vocab = [];
    this.lastError = '';
    this.recoveredFromBackup = false;
    this.recoveryNote = '';
    this.migratedFromJson = false;
    this.dbRowErrors = 0;
    this._dbRev = 0;
    this._integrity = null;
    this._integrityMode = '';
    this._integrityAt = 0;
    this._integrityRev = -1;
    this.db = new PageDatabase({
      file: this.dbFile,
      now: () => this.now(),
      onRecover: (note) => { this.recoveredFromBackup = true; this.recoveryNote = note; },
    });

    fs.mkdirSync(this.dir, { recursive: true });
    this._load();
    this.recomputeLinkStats();
  }

  // ------------------------------------------------------------------ storage

  _load() {
    let state = null;
    try {
      if (fs.existsSync(this.stateFile)) state = readJson(this.stateFile);
    } catch (err) {
      this._backupBadFile(this.stateFile);
      state = null;
    }
    if (state && typeof state === 'object') {
      if (state.config && typeof state.config === 'object') this._mergeConfig(state.config);
      if (state.stats && typeof state.stats === 'object') this.stats = { ...emptyStats(), ...state.stats };
      if (Array.isArray(state.history)) this.history = state.history.filter((h) => h && typeof h.url === 'string').slice(-300);
      if (Array.isArray(state.seen)) {
        for (const row of state.seen) {
          if (Array.isArray(row) && typeof row[0] === 'string' && row[1] && typeof row[1] === 'object') this.seen.set(row[0], row[1]);
        }
      }
      if (Array.isArray(state.queue)) {
        this.queue = state.queue.filter((q) => q && typeof q.url === 'string' && U.normalizeUrl(q.url)).map((q) => ({
          url: q.url, depth: clampInt(q.depth, 0, 20, 0), priorityRank: clampInt(q.priorityRank, 1, 9, 4), priorityClass: String(q.priorityClass || 'general'),
          addedAt: Number(q.addedAt) || 0, notBefore: Number(q.notBefore) || 0, attempts: clampInt(q.attempts, 0, 5, 0), source: String(q.source || 'seed'),
        }));
      }
    }
    for (const q of this.queue) this.seen.set(q.url, { ...(this.seen.get(q.url) || {}), state: 'queued' });
    this._recountHosts();

    // Pages live in a SQLite database (index.sqlite). If it cannot be opened, the database
    // helper keeps the damaged file and tries index.sqlite.bak before it starts a fresh file.
    if (!this.db.open()) {
      this.lastError = `Could not open the index database: ${this.db.openError || 'unknown error'}`;
    } else if (this.db.recoveredFromBackup) {
      this.recoveredFromBackup = true;
    }
    let list = this.db.loadAll();
    this.dbRowErrors = this.db.badRows || 0;
    if (this.db.db) {
      // Import the old JSON file only on a first-run database (or a retry after a failed import).
      const legacyPresent = fs.existsSync(this.legacyPagesFile);
      if (this.db.isNew && !legacyPresent) this.db.setMeta('legacy_import_done', '1');
      const legacyPending = legacyPresent && (this.db.isNew || this.db.getMeta('legacy_import_done') !== '1');
      if (!list.length && legacyPending) list = this._importLegacyJson();
    }
    for (const doc of list) {
      if (!doc || typeof doc.url !== 'string' || !doc.url) continue;
      const clean = this._cleanLoadedDoc(doc);
      if (clean) this._indexDoc(clean, { persist: false });
    }
  }

  /**
   * One-time import of the old pages.json file into SQLite. A damaged pages.json falls back to
   * pages.json.bak. The old file is renamed .migrated only after a successful import; on failure
   * it is kept so the next start can try again.
   */
  _importLegacyJson() {
    const legacy = this.legacyPagesFile;
    let rawPages = null;
    let corrupt = false;
    try {
      const parsed = readJson(legacy);
      rawPages = parsed && Array.isArray(parsed.pages) ? parsed.pages : [];
    } catch (err) {
      corrupt = true;
      rawPages = null;
    }
    if (rawPages === null) {
      this._backupBadFile(legacy);
      const bak = `${legacy}.bak`;
      let backupPages = null;
      if (fs.existsSync(bak)) {
        try {
          const parsed = readJson(bak);
          if (parsed && Array.isArray(parsed.pages)) backupPages = parsed.pages;
        } catch (_) { backupPages = null; }
      }
      if (backupPages === null) {
        this.lastError = 'The old pages.json file is damaged and no usable pages.json.bak was found. The index starts empty.';
        this.db.setMeta('legacy_import_done', '1');
        return [];
      }
      rawPages = backupPages;
      this.recoveredFromBackup = true;
      this.recoveryNote = 'The old pages.json file was damaged. Satine imported the pages from the backup copy pages.json.bak instead.';
      this.db.setMeta('legacy_import_done', '1');
    }
    const docs = [];
    for (const doc of rawPages) {
      if (!doc || typeof doc.url !== 'string' || !doc.url) continue;
      const clean = this._cleanLoadedDoc(doc);
      if (clean) docs.push(clean);
    }
    if (docs.length) {
      const imported = this.db.importDocs(docs);
      if (imported <= 0) {
        this.lastError = `Could not import pages.json into the index database: ${this.db.lastError || 'unknown error'}. The old file is kept for the next start.`;
        return [];
      }
      this.migratedFromJson = true;
      try {
        const done = `${legacy}.migrated`;
        try { fs.renameSync(legacy, done); } catch (_) { fs.copyFileSync(legacy, done); fs.unlinkSync(legacy); }
      } catch (_) { /* the database now holds the pages, so the import does not run again */ }
    } else {
      // Valid empty old file, or a damaged file imported from a valid but empty backup: move it aside.
      try {
        const done = `${legacy}.migrated`;
        try { fs.renameSync(legacy, done); } catch (_) { if (!corrupt) fs.unlinkSync(legacy); }
      } catch (_) { /* nothing imported */ }
    }
    this.db.setMeta('legacy_import_done', '1');
    return docs;
  }

  _backupBadFile(file) {
    try { if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`); } catch (_) { /* best effort */ }
  }

  _mergeConfig(raw) {
    if (typeof raw.autoRecrawl === 'boolean') this.config.autoRecrawl = raw.autoRecrawl;
    this.config.maxDepth = clampInt(raw.maxDepth, 0, 8, this.config.maxDepth);
    this.config.maxPagesPerHost = clampInt(raw.maxPagesPerHost, 1, 2000, this.config.maxPagesPerHost);
    this.config.maxPagesPerRun = clampInt(raw.maxPagesPerRun, 1, 500, this.config.maxPagesPerRun);
    this.config.maxHosts = clampInt(raw.maxHosts, 1, 500, this.config.maxHosts);
    this.config.maxQueue = clampInt(raw.maxQueue, 10, 50000, this.config.maxQueue);
    this.config.maxConcurrency = clampInt(raw.maxConcurrency, 1, 4, this.config.maxConcurrency);
    this.config.defaultDelayMs = clampInt(raw.defaultDelayMs, 0, 30000, this.config.defaultDelayMs);
    this.config.recrawlIntervalMinutes = clampInt(raw.recrawlIntervalMinutes, 1, 1440, this.config.recrawlIntervalMinutes);
    this.config.maxPageBytes = clampInt(raw.maxPageBytes, 50000, 20000000, this.config.maxPageBytes);
    this.config.robotsTtlMs = clampInt(raw.robotsTtlMs, 50, 86400000, this.config.robotsTtlMs);
  }

  _cleanLoadedDoc(doc) {
    if (!/^https?:\/\//i.test(doc.url)) return null;
    const out = { ...doc };
    for (const key of Object.keys(out)) if (key.startsWith('_')) delete out[key];
    out.headings = Array.isArray(out.headings) ? out.headings.filter((h) => typeof h === 'string').slice(0, 16) : [];
    out.links = Array.isArray(out.links) ? out.links.filter((l) => typeof l === 'string').slice(0, 400) : [];
    out.spam = Array.isArray(out.spam) ? out.spam.filter((s) => typeof s === 'string') : [];
    out.title = String(out.title || out.url).slice(0, 200);
    out.description = String(out.description || '').slice(0, 400);
    out.text = String(out.text || '').slice(0, 30000);
    out.host = String(out.host || U.siteOf(out.url));
    out.fileType = String(out.fileType || '');
    out.category = String(out.category || 'general');
    out.lang = String(out.lang || '');
    out.wordCount = Number(out.wordCount) || 0;
    out.crawledAt = Number(out.crawledAt) || 0;
    out.updatedAt = Number(out.updatedAt) || out.crawledAt;
    out.publishedAt = Number(out.publishedAt) || 0;
    out.contentHash = String(out.contentHash || sha1(T.normalizeText(`${out.title}\n${out.description}\n${out.text}`)));
    out.simhash = String(out.simhash || '');
    out.adult = Boolean(out.adult);
    out.metadataOnly = Boolean(out.metadataOnly);
    return out;
  }

  _indexDoc(doc, { persist = true } = {}) {
    this.docs.set(doc.url, doc);
    this.textIndex.add(doc);
    this.hashIndex.set(doc.contentHash, doc.url);
    this._vocabDirty = true;
    if (persist) this._dbWrite('upsert', doc);
  }

  _unindexDoc(url, { persist = true } = {}) {
    const doc = this.docs.get(url);
    if (!doc) return false;
    this.docs.delete(url);
    this.textIndex.remove(url);
    if (this.hashIndex.get(doc.contentHash) === url) {
      this.hashIndex.delete(doc.contentHash);
      for (const other of this.docs.values()) if (other.contentHash === doc.contentHash) { this.hashIndex.set(other.contentHash, other.url); break; }
    }
    this._vocabDirty = true;
    if (persist) this._dbWrite('remove', url);
    return true;
  }

  /** Write one page change to the SQLite index. */
  _dbWrite(kind, value) {
    this._dbRev += 1;
    if (!this.db || !this.db.db) {
      this.lastError = 'The index database is not open. The change was not saved.';
      return false;
    }
    const ok = kind === 'upsert' ? this.db.upsert(value) : kind === 'remove' ? this.db.remove(value) : false;
    if (!ok && this.db.lastError) this.lastError = `Could not save the index: ${this.db.lastError}`;
    return ok;
  }

  _recountHosts() {
    this.hostSeenCounts.clear();
    for (const url of this.seen.keys()) {
      const origin = originOf(url);
      if (origin) this.hostSeenCounts.set(origin, (this.hostSeenCounts.get(origin) || 0) + 1);
    }
  }

  _saveState() {
    const state = {
      version: ENGINE_VERSION, savedAt: this.now(), config: this.config, stats: this.stats,
      queue: this.queue.map((q) => ({ url: q.url, depth: q.depth, priorityRank: q.priorityRank, priorityClass: q.priorityClass, addedAt: q.addedAt, notBefore: q.notBefore, attempts: q.attempts, source: q.source })),
      seen: [...this.seen.entries()],
      history: this.history.slice(-300),
    };
    try {
      writeJsonAtomic(this.stateFile, state);
      return true;
    } catch (err) { this.lastError = `Could not save crawl state: ${err.message}`; return false; }
  }

  // Pages are written to SQLite as they change; there is no whole-file JSON save any more.

  // ------------------------------------------------------------------ crawling: queue

  _priorityFor(url, isSeed) {
    const p = U.priorityOf(url);
    return isSeed ? { ...p, rank: Math.max(p.rank, 4) } : p;
  }

  _enqueue(url, { depth = 0, source = 'seed', notBefore = 0, force = false } = {}) {
    if (this.queue.length >= this.config.maxQueue) return false;
    const existing = this.seen.get(url);
    const reusable = existing && (existing.state === 'failed' || (source === 'seed' && (existing.state === 'skipped' || existing.state === 'removed' || existing.state === 'redirect')));
    if (existing && !reusable && !(force && (existing.state === 'removed' || existing.state === 'indexed' || existing.state === 'skipped' || existing.state === 'redirect'))) return false;
    if (source === 'link' || source === 'sitemap') {
      const origin = originOf(url);
      const count = this.hostSeenCounts.get(origin) || 0;
      if (count >= this.config.maxPagesPerHost) return false;
      if (count === 0 && this.hostSeenCounts.size >= this.config.maxHosts) return false;
    }
    const p = this._priorityFor(url, source === 'seed');
    const isNew = !existing;
    this.seen.set(url, { ...(existing || {}), state: 'queued', depth, discoveredAt: existing && existing.discoveredAt ? existing.discoveredAt : this.now(), priority: p.className });
    if (isNew) {
      const origin = originOf(url);
      this.hostSeenCounts.set(origin, (this.hostSeenCounts.get(origin) || 0) + 1);
    }
    this.queue.push({ url, depth, priorityRank: p.rank, priorityClass: p.className, addedAt: this.now(), notBefore, attempts: 0, source });
    return true;
  }

  /** Add website addresses to the crawl queue. Returns how many were added and skipped. */
  addSeeds(urls) {
    const list = Array.isArray(urls) ? urls : [urls];
    let added = 0;
    const rejected = [];
    const seenNow = new Set();
    for (const raw of list.slice(0, 50)) {
      const text = String(raw == null ? '' : raw).trim();
      if (!text) continue;
      const url = U.normalizeUrl(/^https?:\/\//i.test(text) ? text : `https://${text}`);
      if (!url) { rejected.push(`${text.slice(0, 60)} (not a public web address)`); continue; }
      if (!this.allowLoopback && isLoopbackHost(url)) { rejected.push(`${text.slice(0, 60)} (local addresses are off)`); continue; }
      if (seenNow.has(url)) continue;
      seenNow.add(url);
      if (this._enqueue(url, { depth: 0, source: 'seed' })) added += 1;
      else if (this.docs.has(url) || (this.seen.get(url) && ['queued', 'indexed'].includes(this.seen.get(url).state))) rejected.push(`${url.slice(0, 80)} (already added)`);
      else rejected.push(`${url.slice(0, 80)} (crawl queue is full)`);
    }
    if (added) this._saveState();
    return { added, rejected };
  }

  _takeNext(worker) {
    const now = this.now();
    let best = -1;
    for (let i = 0; i < this.queue.length; i += 1) {
      const item = this.queue[i];
      if (item.notBefore > now) continue;
      if (this.hostInFlight.has(originOf(item.url))) continue;
      if (best < 0) { best = i; continue; }
      const b = this.queue[best];
      if (item.priorityRank > b.priorityRank
        || (item.priorityRank === b.priorityRank && (item.depth < b.depth || (item.depth === b.depth && item.addedAt < b.addedAt)))) best = i;
    }
    if (best < 0) return null;
    const [item] = this.queue.splice(best, 1);
    item.origin = originOf(item.url);
    this.hostInFlight.add(item.origin);
    item.workerId = worker.id;
    return item;
  }

  /** Start crawling queued pages (and any new website addresses). Runs in the background. */
  start({ urls = [] } = {}) {
    const seedResult = urls && (Array.isArray(urls) ? urls.length : urls) ? this.addSeeds(urls) : { added: 0, rejected: [] };
    if (this._running) return { ok: true, running: true, queue: this.queue.length, ...seedResult };
    if (!this.queue.length) return { ok: true, running: false, queue: 0, ...seedResult };
    this._stopRequested = false;
    this._runPromise = this._run().catch((err) => {
      this.lastError = `Crawl stopped: ${err.message}`;
      this._running = false;
      this.logger(`Satine crawl error: ${err.stack || err.message}`);
    });
    return { ok: true, running: true, queue: this.queue.length, ...seedResult };
  }

  stop() {
    this._stopRequested = true;
    return { ok: true, stopping: true, running: this._running };
  }

  async _run() {
    if (this._running) return;
    this._running = true;
    this._stopRequested = false;
    this._processed = 0;
    this._runStarted = this.now();
    this.workers = Array.from({ length: this.config.maxConcurrency }, (_, i) => ({ id: i + 1, state: 'idle', url: '' }));
    const worker = async (w) => {
      for (;;) {
        if (this._stopRequested || this._processed >= this.config.maxPagesPerRun) { w.state = 'idle'; w.url = ''; return; }
        const item = this._takeNext(w);
        if (!item) {
          if (!this.queue.length) { w.state = 'idle'; w.url = ''; return; }
          await sleep(40);
          continue;
        }
        w.state = 'crawling';
        w.url = item.url;
        let done = true;
        try {
          done = await this._process(item);
        } catch (err) {
          this._recordFail(item.url, err && err.message ? err.message : 'Crawl error');
          this.hostInFlight.delete(item.origin);
        }
        w.state = 'idle';
        w.url = '';
        if (done !== false) this._processed += 1;
        if (this._processed % 5 === 0) this._saveState();
      }
    };
    try {
      await Promise.all(this.workers.map((w) => worker(w)));
    } finally {
      this._running = false;
      this.hostInFlight.clear();
      for (const w of this.workers) { w.state = 'idle'; w.url = ''; }
      const end = this.now();
      const ms = Math.max(1, end - this._runStarted);
      this.stats.lastCrawlAt = end;
      this.stats.lastRunMs = ms;
      this.stats.pagesPerMinute = Math.round(((this._processed / ms) * 60000) * 10) / 10;
      this.stats.runs = (this.stats.runs || 0) + 1;
      this.recomputeLinkStats();
      this._saveState();
      this.logger(`Satine crawl finished: ${this._processed} page(s) tried, ${this.docs.size} indexed, ${this.queue.length} in queue.`);
    }
  }

  // ------------------------------------------------------------------ crawling: network & robots

  async _fetchRaw(url) {
    if (!this.allowLoopback && isLoopbackHost(url)) throw Object.assign(new Error('Local addresses are not crawled.'), { permanent: true });
    return this.fetchImpl(url, { timeoutMs: 10000, maxBytes: this.config.maxPageBytes, userAgent: this.userAgent });
  }

  async _fetchFollowing(startUrl) {
    let current = startUrl;
    const chain = [];
    let bytes = 0;
    for (let hop = 0; hop < 5; hop += 1) {
      if (hop > 0) {
        // Every redirect target goes through the host policy: robots.txt, crawl delay and host limits.
        const hopOrigin = originOf(current);
        if (!hopOrigin) throw Object.assign(new Error('Redirect to an address Satine does not crawl'), { permanent: true });
        if (!this.hosts.has(hopOrigin) && this.hosts.size >= this.config.maxHosts) {
          throw Object.assign(new Error('Redirect leaves the crawl limit for websites'), { permanent: true });
        }
        const hopHost = await this._ensureHost(hopOrigin, { sitemaps: false });
        if (!R.isAllowed(hopHost.parsed, current)) {
          throw Object.assign(new Error('Redirect target is blocked by the website robots.txt rules'), { permanent: true, robotsBlocked: true, blockedUrl: current });
        }
        const hopWait = Math.max(0, hopHost.nextAllowedAt - Date.now());
        if (hopWait > 0) await sleep(Math.min(hopWait, 35000));
        hopHost.nextAllowedAt = Date.now() + Math.max(this.config.defaultDelayMs, hopHost.crawlDelaySec * 1000);
        hopHost.pagesFetched += 1;
      }
      const res = await this._fetchRaw(current);
      if (res && res.body && res.body.length) bytes += res.body.length;
      if (res.status >= 300 && res.status < 400 && res.headers && res.headers.location) {
        const next = U.normalizeUrl(String(res.headers.location), current);
        if (!next) throw Object.assign(new Error('Redirect to an address Satine does not crawl'), { permanent: true });
        if (next === current || chain.includes(next)) throw Object.assign(new Error('Redirect loop'), { permanent: true });
        chain.push(next);
        current = next;
        continue;
      }
      return { ...res, finalUrl: current, redirects: chain.length, bytes };
    }
    throw Object.assign(new Error('Too many redirects'), { permanent: true });
  }

  _robotsForbidden() {
    return R.parseRobots('User-agent: *\nDisallow: /\n', R.CRAWLER_TOKEN);
  }

  async _ensureHost(origin, { sitemaps = true } = {}) {
    const existing = this.hosts.get(origin);
    if (existing && existing._robotsPromise) {
      try { await existing._robotsPromise; } catch (_) { /* status stays as recorded */ }
      return existing;
    }
    // robots.txt is read again when the cached copy is older than robotsTtlMs (default 30 minutes).
    if (existing && existing.robotsCheckedAt && Date.now() - existing.robotsCheckedAt < this.config.robotsTtlMs) return existing;
    const rec = existing || { origin, parsed: null, crawlDelaySec: 0, nextAllowedAt: 0, pagesFetched: 0, robotsStatus: 'none', sitemapsQueued: false, robotsCheckedAt: 0 };
    if (!existing) this.hosts.set(origin, rec);
    rec.robotsCheckedAt = Date.now();
    rec.parsed = null;
    rec.crawlDelaySec = 0;
    const load = (async () => {
      try {
        const res = await this._fetchRaw(`${origin}/robots.txt`);
        if (res.status >= 200 && res.status < 300) {
          const text = res.body.toString('utf8').slice(0, 500000);
          if (/<html\b/i.test(text.slice(0, 200)) && !/user-agent\s*:/i.test(text)) {
            rec.robotsStatus = 'missing';
          } else {
            const parsed = R.parseRobots(text, R.CRAWLER_TOKEN);
            rec.parsed = parsed;
            rec.crawlDelaySec = parsed.crawlDelay == null ? 0 : Math.min(30, parsed.crawlDelay);
            rec.robotsStatus = 'found';
          }
        } else if (res.status === 401 || res.status === 403) {
          // A protected robots.txt means the whole website is off limits.
          rec.parsed = this._robotsForbidden();
          rec.robotsStatus = `HTTP ${res.status} (whole website blocked)`;
        } else {
          rec.robotsStatus = res.status === 404 || res.status === 410 ? 'missing' : `HTTP ${res.status}`;
        }
      } catch (err) {
        rec.robotsStatus = `unreachable (${err.message})`;
      }
      if (!rec.parsed) rec.parsed = { rules: [], crawlDelay: null, sitemaps: [] };
    })();
    rec._robotsPromise = load;
    try { await load; } finally { delete rec._robotsPromise; }
    if (sitemaps && !rec.sitemapsQueued) {
      rec.sitemapsQueued = true;
      this._queueSitemaps(rec).catch(() => {});
    }
    return rec;
  }

  async _queueSitemaps(rec) {
    if (this.config.maxDepth < 1) return;
    const candidates = [...(rec.parsed.sitemaps || [])];
    if (!candidates.length) candidates.push(`${rec.origin}/sitemap.xml`);
    const visited = new Set();
    let queued = 0;
    const maxUrls = Math.min(100, this.config.maxPagesPerHost);
    const handle = async (sitemapUrl, level) => {
      if (visited.has(sitemapUrl) || visited.size >= 6 || queued >= maxUrls) return;
      visited.add(sitemapUrl);
      if (!R.isAllowed(rec.parsed, sitemapUrl)) return;
      const waitMs = Math.max(0, rec.nextAllowedAt - Date.now());
      if (waitMs > 0) await sleep(Math.min(waitMs, 35000));
      rec.nextAllowedAt = Date.now() + Math.max(this.config.defaultDelayMs, rec.crawlDelaySec * 1000);
      let res;
      try { res = await this._fetchFollowing(sitemapUrl); } catch (_) { return; }
      if (!res || res.status < 200 || res.status >= 300 || !res.body) return;
      const parsed = H.parseSitemap(res.body.toString('utf8'));
      if (parsed.type === 'index' && level < 1) {
        for (const child of parsed.sitemaps.slice(0, 3)) await handle(child, level + 1);
        return;
      }
      for (const entry of parsed.urls) {
        if (queued >= maxUrls) break;
        if (originOf(entry.loc) !== rec.origin) continue;
        if (this._enqueue(entry.loc, { depth: 1, source: 'sitemap' })) queued += 1;
      }
    };
    for (const s of candidates.slice(0, 2)) await handle(s, 0);
    if (queued) this._saveState();
  }

  // ------------------------------------------------------------------ crawling: one page

  _recordHistory(entry) {
    this.history.push({ at: this.now(), ...entry });
    if (this.history.length > 300) this.history.splice(0, this.history.length - 300);
  }

  _recordFail(url, note, status = 'failed') {
    const prev = this.seen.get(url) || {};
    this.seen.set(url, { ...prev, state: 'failed', note: String(note || 'Crawl failed').slice(0, 200) });
    this.queue = this.queue.filter((q) => q.url !== url);
    this.stats.failed += 1;
    this.lastError = `${url}: ${note}`;
    this._recordHistory({ url, ok: false, status, note: String(note || '').slice(0, 160) });
    this._saveState();
  }

  _recordSkip(url, note, reason, depth = 0) {
    const prev = this.seen.get(url) || {};
    this.seen.set(url, { ...prev, state: 'skipped', note: String(note || '').slice(0, 200), reason: reason || 'skipped', depth: prev.depth == null ? depth : prev.depth });
    if (reason === 'robots') this.stats.robotsBlocked += 1;
    if (reason === 'duplicate' || reason === 'near-duplicate' || reason === 'canonical') this.stats.duplicates += 1;
    this.stats.skipped += 1;
    this._recordHistory({ url, ok: false, status: 'skipped', note: String(note || '').slice(0, 160) });
  }

  // A page that is already indexed must leave the index when a later crawl finds that it may no
  // longer be indexed (noindex, robots.txt, duplicate, canonical, empty, needs JavaScript, gone).
  _unindexQuiet(url, why, depth = 0) {
    if (!url || !this.docs.has(url)) return false;
    this._unindexDoc(url);
    this.recomputeLinkStats();
    this._recordHistory({ url, ok: false, status: 'removed', note: `Removed from the index: ${why}`, depth });
    return true;
  }

  _evict(url, reason, note, depth = 0) {
    this._unindexQuiet(url, note || reason, depth);
    this._recordSkip(url, note, reason, depth);
  }

  async _process(item) {
    const url = item.url;
    const origin = item.origin;
    const host = await this._ensureHost(origin);
    const now = this.now();
    try {
      if (!R.isAllowed(host.parsed, url)) {
        this._evict(url, 'robots', 'Blocked by the website robots.txt rules', item.depth);
        return;
      }
      const wait = Math.max(0, host.nextAllowedAt - Date.now());
      if (wait > 0) await sleep(Math.min(wait, 35000));
      if (this._stopRequested) {
        // The crawler was stopped while this page waited for the host delay: keep it in the queue.
        item.notBefore = 0;
        this.queue.push(item);
        return false;
      }
      const delayMs = Math.max(this.config.defaultDelayMs, host.crawlDelaySec * 1000);
      host.nextAllowedAt = Date.now() + delayMs;
      host.pagesFetched += 1;

      let res;
      try {
        res = await this._fetchFollowing(url);
      } catch (err) {
        if (err && err.robotsBlocked) {
          const blocked = err.blockedUrl || url;
          this._evict(blocked, 'robots', 'Blocked by the website robots.txt rules', item.depth);
          if (blocked !== url) {
            const prev = this.seen.get(url) || {};
            this.seen.set(url, { ...prev, state: 'redirect', note: `Redirects to ${blocked} (blocked by robots.txt)`, depth: prev.depth == null ? item.depth : prev.depth });
            this._recordHistory({ url, ok: false, status: 'skipped', note: `Redirect target ${blocked} is blocked by robots.txt`, depth: item.depth });
          }
          return;
        }
        if (err && err.tooBig) { this._evict(url, 'too-big', err.message, item.depth); return; }
        if (!err.permanent && item.attempts < 2) {
          item.attempts += 1;
          item.notBefore = this.now() + 1200 * item.attempts;
          this.queue.push(item);
          this._recordHistory({ url, ok: false, status: 'retry', note: `Temporary problem (${err.message}); will try again` });
          return;
        }
        this._recordFail(url, err.message || 'Network error');
        return;
      }
      this.stats.bytesCrawled += res.bytes || 0;
      if (RETRY_STATUS.has(res.status) && item.attempts < 2) {
        item.attempts += 1;
        item.notBefore = this.now() + 1500 * item.attempts;
        this.queue.push(item);
        this._recordHistory({ url, ok: false, status: 'retry', note: `HTTP ${res.status}; will try again` });
        return;
      }
      if (res.status < 200 || res.status >= 300) {
        if (res.status === 404 || res.status === 410) this._unindexQuiet(url, `the page returned HTTP ${res.status}`, item.depth);
        this._recordFail(url, `HTTP ${res.status}`);
        return;
      }
      if (res.tooBig) { this._evict(url, 'too-big', 'Page is larger than the size limit', item.depth); return; }

      const finalUrl = res.finalUrl;
      const contentTypeFull = String((res.headers && res.headers['content-type']) || '');
      const mime = contentTypeFull.split(';')[0].trim().toLowerCase();
      const ext = U.fileTypeOf(finalUrl);
      let doc = null;
      let outLinks = [];
      let metaOnly = false;

      const isHtml = mime === 'text/html' || mime === 'application/xhtml+xml' || (!mime && (U.HTML_EXTENSIONS.has(ext) || !ext));
      if (isHtml) {
        const page = H.extractPage(res.body.toString('utf8'), finalUrl);
        if (page.noindex) { this._evict(finalUrl, 'noindex', 'The page asks search engines not to index it (noindex)', item.depth); this._rememberRedirect(url, finalUrl, res); return; }
        if (!page.text || page.text.length < 20) {
          this._evict(finalUrl, page.jsRequired ? 'needs-js' : 'empty', page.jsRequired ? 'The page needs JavaScript; Satine does not run page scripts' : 'The page has no readable text', item.depth);
          this._rememberRedirect(url, finalUrl, res);
          return;
        }
        doc = this._buildDoc({
          url: finalUrl, title: page.title || U.siteOf(finalUrl), description: page.description, headings: page.headings,
          text: page.text, lang: T.detectLanguage(page.text, page.lang), links: page.links.map((l) => l.url),
          fileType: ext || 'html', contentType: 'text/html', schemaTypes: page.schemaTypes, publishedAt: page.publishedAt,
          canonical: page.canonical, jsRequired: page.jsRequired, images: page.images, redirectedFrom: res.redirects ? url : '',
        });
        outLinks = page.links.filter((l) => !l.nofollow).map((l) => l.url);
      } else if (mime === 'text/plain' || mime === 'text/csv' || mime === 'text/markdown' || ['txt', 'csv', 'md'].includes(ext)) {
        const text = res.body.toString('utf8').replace(/\s+/g, ' ').trim().slice(0, 30000);
        const type = ext || (mime === 'text/csv' ? 'csv' : 'txt');
        doc = this._buildDoc({
          url: finalUrl, title: basenameOf(finalUrl), description: `Plain text document (${type.toUpperCase()}).`,
          headings: [], text, lang: T.detectLanguage(text, ''), links: [], fileType: type, contentType: mime || 'text/plain',
          schemaTypes: [], publishedAt: 0, canonical: '', redirectedFrom: res.redirects ? url : '',
        });
      } else if (U.isDocFileType(ext) || DOC_MIME.has(mime)) {
        const type = U.isDocFileType(ext) ? ext : DOC_MIME.get(mime);
        metaOnly = true;
        doc = this._buildDoc({
          url: finalUrl, title: `${basenameOf(finalUrl)} (${String(type).toUpperCase()} document)`,
          description: `Document file (${String(type).toUpperCase()}) at ${U.siteOf(finalUrl)}. Satine indexed its title, address and file type; the text inside this format is not extracted.`,
          headings: [], text: '', lang: '', links: [], fileType: type, contentType: mime || `application/${type}`,
          schemaTypes: [], publishedAt: 0, canonical: '', metadataOnly: true, redirectedFrom: res.redirects ? url : '',
        });
      } else {
        this._evict(finalUrl, 'unsupported', `Unsupported content type (${mime || 'unknown'})`, item.depth);
        this._rememberRedirect(url, finalUrl, res);
        return;
      }

      // Duplicate and canonical checks.
      if (doc.canonical && doc.canonical !== doc.url) {
        if (this.docs.has(doc.canonical)) {
          this._evict(doc.url, 'canonical', `Duplicate of ${doc.canonical} (the page names it as the original)`, item.depth);
          this._rememberRedirect(url, finalUrl, res);
          return;
        }
      }
      const sameHash = this.hashIndex.get(doc.contentHash);
      if (sameHash && sameHash !== doc.url && this.docs.has(sameHash)) {
        this._evict(doc.url, 'duplicate', `Duplicate content of ${sameHash}`, item.depth);
        this._rememberRedirect(url, finalUrl, res);
        return;
      }
      if (doc.wordCount >= 40 && doc.simhash && !metaOnly) {
        for (const other of this.docs.values()) {
          if (other.url === doc.url || !other.simhash || other.metadataOnly) continue;
          if (other.wordCount >= 40 && T.hammingHex(doc.simhash, other.simhash) <= 3) {
            this._evict(doc.url, 'near-duplicate', `Near-duplicate content of ${other.url}`, item.depth);
            this._rememberRedirect(url, finalUrl, res);
            return;
          }
        }
      }

      const existing = this.docs.get(doc.url);
      const when = this.now();
      if (existing) {
        if (existing.contentHash === doc.contentHash) {
          existing.crawledAt = when;
          existing.unchangedCount = (existing.unchangedCount || 0) + 1;
          this.seen.set(doc.url, { ...(this.seen.get(doc.url) || {}), state: 'indexed', depth: item.depth });
          this.seen.set(url, { ...(this.seen.get(url) || {}), state: url === doc.url ? 'indexed' : 'redirect', depth: item.depth, note: url === doc.url ? '' : `Redirects to ${finalUrl}` });
          this.stats.crawled += 1;
          this._dbWrite('upsert', existing);
          this._recordHistory({ url, ok: true, status: 'unchanged', note: 'Not changed since the last crawl', depth: item.depth });
        } else {
          doc.firstIndexedAt = existing.firstIndexedAt || existing.crawledAt || when;
          doc.crawledAt = when;
          doc.updatedAt = when;
          doc.changedCount = (existing.changedCount || 0) + 1;
          doc.unchangedCount = 0;
          this._unindexDoc(doc.url, { persist: false });
          this._indexDoc(doc);
          this.seen.set(doc.url, { ...(this.seen.get(doc.url) || {}), state: 'indexed', depth: item.depth });
          this.seen.set(url, { ...(this.seen.get(url) || {}), state: url === doc.url ? 'indexed' : 'redirect', depth: item.depth, note: url === doc.url ? '' : `Redirects to ${finalUrl}` });
          this.stats.crawled += 1;
          this.stats.changed += 1;
          this._recordHistory({ url, ok: true, status: 'changed', note: 'Page changed and was indexed again', depth: item.depth });
        }
      } else {
        doc.crawledAt = when;
        doc.updatedAt = doc.publishedAt || when;
        doc.firstIndexedAt = when;
        this._indexDoc(doc);
        this.seen.set(doc.url, { ...(this.seen.get(doc.url) || {}), state: 'indexed', depth: item.depth });
        this.seen.set(url, { ...(this.seen.get(url) || {}), state: url === doc.url ? 'indexed' : 'redirect', depth: item.depth, note: url === doc.url ? '' : `Redirects to ${finalUrl}` });
        this.stats.crawled += 1;
        this.stats.indexed += 1;
        this._recordHistory({ url, ok: true, status: 'indexed', note: `${doc.category}${doc.lang ? ` · ${doc.lang}` : ''} · ${doc.wordCount} words`, depth: item.depth });
      }

      if (res.redirects && url !== finalUrl) {
        this._unindexQuiet(url, `the address now redirects to ${finalUrl}`, item.depth);
        const originSeen = this.seen.get(url);
        if (originSeen) this.seen.set(url, { ...originSeen, state: 'redirect', note: `Redirects to ${finalUrl}`, depth: item.depth });
      }

      // Follow links: deeper pages only when the depth allows, and only inside the host/queue limits.
      if (outLinks.length && item.depth + 1 <= this.config.maxDepth) {
        for (const link of outLinks) this._enqueue(link, { depth: item.depth + 1, source: 'link' });
      }
    } finally {
      this.hostInFlight.delete(origin);
    }
  }

  _rememberRedirect(url, finalUrl, res) {
    if (!finalUrl || finalUrl === url) return;
    this._unindexQuiet(url, `the address now redirects to ${finalUrl}`, 0);
    const prev = this.seen.get(url) || {};
    const finalSeen = this.seen.get(finalUrl);
    this.seen.set(url, { ...prev, state: finalSeen && finalSeen.state ? finalSeen.state : 'redirect', note: `Redirects to ${finalUrl}`, depth: prev.depth });
    if (finalSeen && finalSeen.state === 'indexed') { this.stats.crawled += 1; this._recordHistory({ url, ok: true, status: 'redirect', note: `Redirects to ${finalUrl}` }); }
  }

  _buildDoc(input) {
    const url = input.url;
    const host = U.siteOf(url);
    const title = String(input.title || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    const description = String(input.description || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    const headings = Array.isArray(input.headings) ? input.headings.map((h) => String(h).replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 16) : [];
    const text = String(input.text || '').replace(/\s+/g, ' ').trim().slice(0, 30000);
    const links = Array.isArray(input.links) ? input.links.slice(0, 400) : [];
    const publishedAt = Number(input.publishedAt) > 0 ? Number(input.publishedAt) : 0;
    const metadataOnly = Boolean(input.metadataOnly);
    const doc = {
      url, host, title: title || host, description, headings, text, links,
      lang: String(input.lang || '').slice(0, 5), fileType: String(input.fileType || ''), contentType: String(input.contentType || ''),
      schemaTypes: Array.isArray(input.schemaTypes) ? input.schemaTypes : [],
      publishedAt, canonical: input.canonical && input.canonical !== url ? input.canonical : '',
      redirectedFrom: input.redirectedFrom || '', jsRequired: Boolean(input.jsRequired), images: Number(input.images) || 0,
      metadataOnly, wordCount: T.words(`${title} ${text}`).length,
      contentHash: sha1(T.normalizeText(`${title}\n${description}\n${text}`)),
      simhash: metadataOnly ? '' : T.simhash(T.tokenize(`${title} ${headings.join(' ')} ${text}`).slice(0, 2000)),
      priorityClass: U.priorityOf(url).className,
    };
    doc.category = U.classifyPage({ url, host, fileType: doc.fileType, schemaTypes: doc.schemaTypes, publishedAt });
    doc.spam = spamSignals(doc);
    doc.adult = isAdult(doc);
    doc.inLinks = 0;
    doc.hostInLinks = 0;
    return doc;
  }

  // ------------------------------------------------------------------ link graph

  recomputeLinkStats() {
    const urlCounts = new Map();
    const hostCounts = new Map();
    const indexedHosts = new Set();
    for (const doc of this.docs.values()) indexedHosts.add(doc.host);
    for (const doc of this.docs.values()) {
      for (const link of doc.links || []) {
        if (this.docs.has(link)) urlCounts.set(link, (urlCounts.get(link) || 0) + 1);
        const linkHost = U.siteOf(link);
        if (indexedHosts.has(linkHost)) hostCounts.set(linkHost, (hostCounts.get(linkHost) || 0) + 1);
      }
    }
    this.inLinkCounts = urlCounts;
    this.hostInLinkCounts = hostCounts;
    for (const doc of this.docs.values()) {
      doc.inLinks = urlCounts.get(doc.url) || 0;
      doc.hostInLinks = hostCounts.get(doc.host) || 0;
    }
  }

  // ------------------------------------------------------------------ recrawl & maintenance

  recrawlIntervalMs(doc) {
    const cls = U.PRIORITY_CLASSES.find((c) => c.className === doc.priorityClass) || U.PRIORITY_CLASSES[5];
    let base = cls.recrawlHours * 3600000;
    base *= 1 + Math.min(3, (doc.unchangedCount || 0) * 0.5);
    if ((doc.changedCount || 0) > 0) base *= 0.75;
    return Math.round(base);
  }

  dueUrls(limit = 25) {
    const now = this.now();
    const due = [];
    for (const doc of this.docs.values()) {
      if (this.seen.get(doc.url) && this.seen.get(doc.url).state === 'queued') continue;
      if (now - (doc.crawledAt || 0) >= this.recrawlIntervalMs(doc)) due.push(doc);
      if (due.length >= limit) break;
    }
    return due.map((d) => d.url);
  }

  /** Re-queue pages whose recrawl time has come. Returns how many were queued. */
  recrawlDue(limit = 25) {
    const urls = this.dueUrls(limit);
    let queued = 0;
    for (const url of urls) if (this._enqueue(url, { depth: 0, source: 'recrawl', force: true })) queued += 1;
    if (queued) { this._saveState(); this.start(); }
    return queued;
  }

  enqueueRecrawl(url) {
    const clean = U.normalizeUrl(url);
    if (!clean || !this.docs.has(clean)) return { ok: false, error: 'That page is not in the index.' };
    if (this._enqueue(clean, { depth: 0, source: 'recrawl', force: true })) { this._saveState(); this.start(); return { ok: true, queued: true }; }
    return { ok: false, error: 'That page is already queued.' };
  }

  deletePage(url) {
    const clean = U.normalizeUrl(url);
    if (!clean || !this.docs.has(clean)) return { ok: false, error: 'That page is not in the index.' };
    this._unindexDoc(clean);
    const prev = this.seen.get(clean) || {};
    this.seen.set(clean, { ...prev, state: 'removed', note: 'Removed from the index by the user' });
    this.queue = this.queue.filter((q) => q.url !== clean);
    this.recomputeLinkStats();
    this._saveState();
    return { ok: true, removed: clean, indexed: this.docs.size };
  }

  clearIndex({ forgetSeen = false } = {}) {
    this.docs.clear();
    this.textIndex.clear();
    this.hashIndex.clear();
    this.queue = [];
    this.history = [];
    this.stats = emptyStats();
    if (forgetSeen) { this.seen.clear(); this.hostSeenCounts.clear(); }
    this._vocabDirty = true;
    this.recomputeLinkStats();
    if (this.db && this.db.db) {
      const ok = this.db.clear();
      if (!ok && this.db.lastError) this.lastError = `Could not clear the index: ${this.db.lastError}`;
    }
    this._dbRev += 1;
    this._saveState();
    return { ok: true, indexed: 0 };
  }

  setConfig(patch = {}) {
    this._mergeConfig(patch || {});
    this._saveState();
    return { ok: true, config: { ...this.config } };
  }

  /** Stop timers and close the index database (used by tests and on app exit). */
  close() {
    this.stop();
    this.schedulerStop();
    try { if (this.db) this.db.close(); } catch (_) { /* ignore */ }
  }

  schedulerStart() {
    if (this._scheduler) return;
    const every = Math.max(60000, this.config.recrawlIntervalMinutes * 60000);
    this._scheduler = setInterval(() => { try { this._schedulerTick(); } catch (_) { /* keep the app running */ } }, every);
    if (this._scheduler.unref) this._scheduler.unref();
  }

  schedulerStop() {
    if (this._scheduler) { clearInterval(this._scheduler); this._scheduler = null; }
  }

  _schedulerTick() {
    if (this._running || !this.config.autoRecrawl) return 0;
    return this.recrawlDue(25);
  }

  // ------------------------------------------------------------------ search

  _vocabulary() {
    if (this._vocabDirty || !this._vocab.length) {
      this._vocab = this.textIndex.vocabulary();
      this._vocabDirty = false;
    }
    return this._vocab;
  }

  _expandStems(sub) {
    const stems = new Set(sub.stems);
    if (!stems.size) return stems;
    // Prefix matching: a typed part of a word (>= 3 letters) also matches longer indexed words.
    for (const stem of [...stems]) {
      if (this.textIndex.postings.has(stem)) continue;
      if (stem.length < 3) continue;
      let added = 0;
      for (const { word } of this._vocabulary()) {
        if (word.startsWith(stem)) {
          const s = T.stem(word);
          if (!stems.has(s)) { stems.add(s); added += 1; }
          if (added >= 8) break;
        }
      }
    }
    return stems;
  }

  correctTerms(terms) {
    const vocab = this._vocabulary();
    const known = new Set(this.textIndex.postings.keys());
    const fixed = [];
    let changed = false;
    for (const term of terms) {
      const stemmed = T.stem(term);
      if (known.has(stemmed) || term.length < 4) { fixed.push(term); continue; }
      let best = null;
      const maxDist = term.length >= 5 ? 2 : 1;
      for (const { word, count } of vocab) {
        if (Math.abs(word.length - term.length) > maxDist) continue;
        const dist = T.editDistance(term, word, maxDist);
        if (dist > maxDist) continue;
        if (!best || dist < best.dist || (dist === best.dist && count > best.count)) best = { word, dist, count };
      }
      if (best && best.word !== term) { fixed.push(best.word); changed = true; } else fixed.push(term);
    }
    return { changed, terms: fixed, text: fixed.join(' ') };
  }

  _norm(doc) {
    if (!doc._norm) {
      doc._norm = {
        title: T.normalizeText(doc.title),
        desc: T.normalizeText(`${doc.description} ${(doc.headings || []).join(' ')}`),
        text: '', // filled on demand below
        url: T.normalizeText(doc.url),
      };
    }
    if (doc._norm.text === '') doc._norm.text = T.normalizeText(doc.text || '');
    return doc._norm;
  }

  _fieldTokenSets(doc) {
    if (!doc._fields) {
      const pathText = (() => { try { return decodeURIComponent(new URL(doc.url).pathname.replace(/[\/_-]+/g, ' ')); } catch (_) { return ''; } })();
      doc._fields = {
        title: new Set(T.tokenize(doc.title || '')),
        headings: new Set(T.tokenize((doc.headings || []).join(' '))),
        description: new Set(T.tokenize(doc.description || '')),
        url: new Set(T.tokenize(`${doc.host || ''} ${pathText}`)),
        text: new Set(T.tokenize(String(doc.text || '').slice(0, 30000))),
      };
    }
    return doc._fields;
  }

  _passesFilters(doc, sub, opts, now) {
    if (opts.safesearch !== false && doc.adult) return false;
    const category = opts.category || 'web';
    if (category !== 'web') {
      const ok = category === 'docs' ? (doc.category === 'docs' || U.isDocFileType(doc.fileType)) : doc.category === category;
      if (!ok) return false;
    }
    const timeMs = TIME_RANGES[opts.time] || 0;
    const docTime = doc.publishedAt || doc.updatedAt || doc.crawledAt || 0;
    if (timeMs && !(docTime >= now - timeMs)) return false;
    if (sub.site.length && !sub.site.some((domain) => U.hostMatches(doc.host, domain))) return false;
    if (sub.excludeSites.some((domain) => U.hostMatches(doc.host, domain))) return false;
    if (sub.filetype.length) {
      const ext = String(doc.fileType || '').toLowerCase();
      if (!sub.filetype.includes(ext)) return false;
    }
    if (sub.lang && !String(doc.lang || '').toLowerCase().startsWith(sub.lang)) return false;
    if (sub.before || sub.after) {
      if (!docTime) return false;
      if (sub.before && docTime > sub.before) return false;
      if (sub.after && docTime < sub.after) return false;
    }
    const fields = this._fieldTokenSets(doc);
    const norm = this._norm(doc);
    if (sub.excluded.length) {
      const words = T.words(`${doc.title} ${doc.description} ${doc.url} ${String(doc.text || '').slice(0, 4000)}`);
      const stems = new Set(words.map(T.stem));
      for (const ex of sub.excluded) {
        const s = T.stem(ex);
        if (words.includes(ex) || stems.has(s) || norm.text.includes(ex)) return false;
      }
    }
    for (const req of sub.required) {
      const s = T.stem(req);
      if (!['title', 'headings', 'description', 'url', 'text'].some((f) => fields[f].has(s))) return false;
    }
    if (sub.intitle.length) {
      for (const word of sub.intitle) {
        const s = T.stem(word);
        const hit = [...fields.title].some((t) => t === s || t.startsWith(s)) || norm.title.includes(word);
        if (!hit) return false;
      }
    }
    if (sub.inurl.length) {
      for (const word of sub.inurl) if (!norm.url.includes(word)) return false;
    }
    for (const phrase of sub.phrases) {
      const p = T.normalizeText(phrase);
      if (!(norm.title.includes(p) || norm.desc.includes(p) || norm.text.includes(p) || norm.url.includes(p))) return false;
    }
    return true;
  }

  /** Related words for a typed word, including its stem form (buying -> buy -> purchase). */
  _synonymWords(term) {
    const out = [];
    for (const key of new Set([term, T.stem(term)])) {
      for (const word of synonymsFor(key)) if (!out.includes(word)) out.push(word);
    }
    return out;
  }

  /** Synonym stems for the typed words: stem -> [{ term, word }] */
  _synonymStems(sub) {
    const map = new Map();
    for (const term of sub.terms) {
      for (const word of this._synonymWords(term)) {
        const s = T.stem(word);
        if (!s) continue;
        if (!map.has(s)) map.set(s, []);
        const list = map.get(s);
        if (!list.some((x) => x.term === term && x.word === word)) list.push({ term, word });
      }
    }
    return map;
  }

  /** Bonus when all query words appear close together (smallest window of words, in order or not). */
  _proximityBoost(doc, stems) {
    const need = new Set([...stems].filter(Boolean));
    if (need.size < 2) return 0;
    const text = `${doc.title || ''} ${(doc.headings || []).slice(0, 8).join(' ')} ${doc.description || ''} ${String(doc.text || '').slice(0, 6000)}`;
    const tokens = T.tokenize(text);
    if (tokens.length < need.size) return 0;
    const counts = new Map();
    let have = 0;
    let start = 0;
    let best = Infinity;
    for (let end = 0; end < tokens.length; end += 1) {
      const tok = tokens[end];
      if (need.has(tok)) {
        const c = (counts.get(tok) || 0) + 1;
        counts.set(tok, c);
        if (c === 1) have += 1;
      }
      while (have === need.size) {
        const span = end - start + 1;
        if (span < best) best = span;
        const left = tokens[start];
        if (need.has(left)) {
          const c = (counts.get(left) || 0) - 1;
          counts.set(left, c);
          if (c === 0) have -= 1;
        }
        start += 1;
      }
    }
    if (!Number.isFinite(best) || best > PROXIMITY_WINDOW) return 0;
    return Math.round(PROXIMITY_WEIGHT * (1 - (best - 1) / PROXIMITY_WINDOW) * 1000) / 1000;
  }

  _scoreSub(sub, opts, now) {
    const stems = this._expandStems(sub);
    const synonymMap = this._synonymStems(sub);
    for (const s of stems) synonymMap.delete(s);
    const synonymKeys = [...synonymMap.keys()];
    const weights = new Map();
    for (const s of stems) weights.set(s, 1);
    for (const s of synonymKeys) weights.set(s, SYNONYM_WEIGHT);
    const allStems = new Set([...stems, ...synonymKeys]);
    const totalTyped = stems.size;
    const scored = new Map();
    let bm25 = allStems.size ? this.textIndex.search([...allStems], weights) : new Map();
    const filterOnly = !allStems.size && !sub.phrases.length;
    if (filterOnly) {
      for (const doc of this.docs.values()) bm25.set(doc.url, 0);
    }
    for (const [url, base] of bm25) {
      const doc = this.docs.get(url);
      if (!doc) continue;
      if (!this._passesFilters(doc, sub, opts, now)) continue;
      const fields = this._fieldTokenSets(doc);
      const norm = this._norm(doc);
      const fieldNames = ['title', 'headings', 'description', 'url', 'text'];
      const hasStem = (s) => fieldNames.some((f) => fields[f].has(s));
      const matchedFields = [];
      for (const [name, set] of Object.entries(fields)) {
        if ([...stems].some((s) => set.has(s)) || synonymKeys.some((s) => set.has(s))) matchedFields.push(name);
      }
      if (allStems.size && !matchedFields.length && !sub.phrases.length) continue;
      const matched = [...stems].filter(hasStem);
      const coverage = totalTyped ? matched.length / totalTyped : 0;
      const synonymHits = [];
      for (const s of synonymKeys) {
        if (!hasStem(s)) continue;
        for (const src of synonymMap.get(s) || []) {
          if (hasStem(T.stem(src.term))) continue; // the page already has the word the reader typed
          const label = `${src.term} \u2192 ${src.word}`;
          if (!synonymHits.includes(label)) synonymHits.push(label);
        }
      }
      const titleHits = [...stems].filter((s) => fields.title.has(s)).length;
      const headingHits = [...stems].filter((s) => fields.headings.has(s)).length;
      let phraseBoost = 0;
      const phraseHits = [];
      for (const phrase of sub.phrases) {
        const p = T.normalizeText(phrase);
        if (norm.title.includes(p)) { phraseBoost += 6; phraseHits.push(phrase); }
        else if (norm.desc.includes(p)) { phraseBoost += 3; phraseHits.push(phrase); }
        else if (norm.text.includes(p)) { phraseBoost += 2; phraseHits.push(phrase); }
        else if (norm.url.includes(p)) { phraseBoost += 1; phraseHits.push(phrase); }
      }
      let score = base * qualityFactor(doc) * spamMultiplier(doc.spam);
      score += coverage * 2.2 + (coverage >= 1 && totalTyped ? 0.4 : 0);
      score += Math.min(1.0, 0.3 * synonymHits.length);
      if (totalTyped) {
        score += 0.55 * (titleHits / totalTyped);
        score += 0.25 * Math.min(1, headingHits / totalTyped);
      }
      score += phraseBoost;
      // Freshness: small boost for dated pages, larger for newer ones.
      const date = doc.publishedAt || doc.updatedAt || 0;
      let freshness = 0;
      if (date) {
        const ageDays = Math.max(0, (now - date) / 86400000);
        freshness = 0.7 * Math.exp(-ageDays / 150);
        score += freshness;
      }
      // Link signals from other indexed pages of this local index.
      score += Math.min(1.2, 0.35 * Math.log2(1 + (doc.inLinks || 0))) + Math.min(0.6, 0.12 * Math.log2(1 + (doc.hostInLinks || 0)));
      if (sub.intitle.length) score += 0.4 * sub.intitle.length;
      if (sub.inurl.length) score += 0.3 * sub.inurl.length;
      if (filterOnly) score = 0.1 + freshness;
      scored.set(url, { doc, score, base, matched, matchedFields, phraseHits, freshness, synonymHits, titleHits, headingHits, proximity: 0, typedTotal: totalTyped });
    }
    // Word closeness: only the best candidates need this extra pass.
    if (scored.size > 1 && stems.size > 1) {
      const top = [...scored.values()].sort((a, b) => b.score - a.score).slice(0, 40);
      for (const entry of top) {
        const boost = this._proximityBoost(entry.doc, stems);
        if (boost > 0) { entry.proximity = boost; entry.score += boost; }
      }
    }
    return scored;
  }

  _termKnown(term) {
    const s = T.stem(term);
    if (this.textIndex.postings.has(s)) return true;
    for (const word of this._synonymWords(term)) if (this.textIndex.postings.has(T.stem(word))) return true;
    if (s.length < 3) return false;
    for (const { word } of this._vocabulary()) {
      if (word.startsWith(s) && this.textIndex.postings.has(T.stem(word))) return true;
    }
    return false;
  }

  _runSub(sub, opts, now, allowCorrect = true) {
    let scored = this._scoreSub(sub, opts, now);
    if (allowCorrect && sub.terms.length && !sub.phrases.length) {
      const unknown = sub.terms.filter((t) => !this._termKnown(t));
      if (!scored.size || unknown.length) {
        const pool = unknown.length ? unknown : sub.terms;
        const fix = this.correctTerms(pool);
        if (fix.changed) {
          let newTerms = fix.terms;
          if (unknown.length) {
            const it = fix.terms[Symbol.iterator]();
            newTerms = sub.terms.map((t) => (unknown.includes(t) ? it.next().value : t));
          }
          const sub2 = { ...sub, terms: newTerms, stems: newTerms.map((t) => T.stem(t)) };
          const scored2 = this._scoreSub(sub2, opts, now);
          const top = (m) => { let best = 0; for (const v of m.values()) if (v.score > best) best = v.score; return best; };
          if (scored2.size && (!scored.size || top(scored2) >= top(scored))) {
            return { scored: scored2, sub: sub2, correctedFrom: sub.terms.join(' '), corrected: newTerms.join(' ') };
          }
        }
      }
    }
    return { scored, sub, correctedFrom: '', corrected: '' };
  }

  _explain(entry, sub, opts, corrected) {
    const doc = entry.doc;
    const lines = [];
    const names = { title: 'title', headings: 'headings', description: 'description', url: 'address', text: 'page text' };
    if (entry.matchedFields.length) lines.push(`Your words appear in the ${entry.matchedFields.map((f) => names[f]).join(', ')}`);
    if (entry.phraseHits.length) lines.push(`Contains the exact phrase “${entry.phraseHits.join('”, “')}”`);
    if (entry.synonymHits && entry.synonymHits.length) lines.push(`Found with related words: ${entry.synonymHits.slice(0, 4).join(', ')}`);
    if (entry.typedTotal > 1 && entry.titleHits >= entry.typedTotal) lines.push('All of your words are in the title');
    else if (entry.titleHits && entry.typedTotal) lines.push(`${entry.titleHits} of your ${entry.typedTotal} words are in the title`);
    if (entry.proximity >= 0.35) lines.push('Your words appear close together on the page');
    if (sub.site.length) lines.push(`Website limited to ${sub.site.join(', ')}`);
    if (sub.filetype.length) lines.push(`File type ${sub.filetype.join(', ')}`);
    if (sub.intitle.length) lines.push(`Title contains ${sub.intitle.join(', ')}`);
    if (sub.inurl.length) lines.push(`Address contains ${sub.inurl.join(', ')}`);
    if (sub.lang) lines.push(`Language ${sub.lang}`);
    if (sub.after || sub.before) lines.push(`Within the date range you set`);
    if (opts.category && opts.category !== 'web') lines.push(`Category: ${opts.category}`);
    if (opts.time && opts.time !== 'any') lines.push(`Time filter: past ${opts.time}`);
    const date = doc.publishedAt || doc.updatedAt || 0;
    if (date) lines.push(new Date(date).toISOString().slice(0, 10));
    if (doc.inLinks) lines.push(`Linked from ${doc.inLinks} other indexed page${doc.inLinks === 1 ? '' : 's'}`);
    if (doc.metadataOnly) lines.push('Title, address and file type only; the text inside this file type is not extracted');
    if (doc.jsRequired) lines.push('Needs JavaScript');
    for (const signal of doc.spam || []) lines.push(`Quality warning: ${signal}`);
    if (corrected) lines.push('Found with the corrected spelling');
    return lines;
  }

  _breadcrumb(doc) {
    const parts = [doc.host || U.siteOf(doc.url)];
    try {
      const segs = decodeURIComponent(new URL(doc.url).pathname).split('/').filter(Boolean).slice(0, 4);
      for (const seg of segs) parts.push(seg.replace(/\.(html?|php|aspx?)$/i, '').replace(/[-_]+/g, ' ').slice(0, 40));
    } catch (_) { /* ignore */ }
    return parts.filter(Boolean);
  }

  /**
   * Search the Satine index.
   * @param {string} query search words and operators
   * @param {{limit?: number, offset?: number, category?: string, time?: string, safesearch?: boolean}} opts
   */
  search(query, opts = {}) {
    const started = Date.now();
    const now = this.now();
    const parsed = Q.parseQuery(query);
    const options = {
      limit: clampInt(opts.limit, 1, 50, 10),
      offset: clampInt(opts.offset, 0, 500, 0),
      category: CATEGORIES.includes(opts.category) ? opts.category : 'web',
      time: Object.prototype.hasOwnProperty.call(TIME_RANGES, opts.time) ? opts.time : 'any',
      safesearch: opts.safesearch !== false,
    };
    const base = {
      query: parsed.raw, operators: parsed.operators, indexedPages: this.docs.size, tookMs: 0,
      results: [], total: 0, didYouMean: '', correctedFrom: '', related: [], synonymsUsed: [], empty: parsed.isEmpty,
    };
    if (parsed.isEmpty) return { ...base, tookMs: Math.max(0, Date.now() - started) };

    const merged = new Map();
    let correctedFrom = '';
    let corrected = '';
    let usedTermPhrases = parsed.highlightPhrases;
    let usedTerms = parsed.highlightTerms;
    for (const sub of parsed.alternatives) {
      const run = this._runSub(sub, options, now);
      if (run.correctedFrom) { correctedFrom = run.correctedFrom; corrected = run.corrected; usedTerms = run.sub.terms; usedTermPhrases = run.sub.phrases; }
      for (const [url, entry] of run.scored) {
        const prev = merged.get(url);
        if (prev) { prev.score += entry.score; prev.groups += 1; } else merged.set(url, { ...entry, sub: run.sub, groups: 1 });
      }
    }
    merged.forEach((entry, url) => { if (!this.docs.has(url)) merged.delete(url); });
    const synonymSet = new Set();
    for (const entry of merged.values()) for (const label of entry.synonymHits || []) synonymSet.add(label);
    const synonymsUsed = [...synonymSet].slice(0, 8);

    const ordered = [...merged.values()].sort((a, b) => (b.score - a.score) || ((b.doc.updatedAt || 0) - (a.doc.updatedAt || 0)) || a.doc.title.localeCompare(b.doc.title));
    const page = ordered.slice(options.offset, options.offset + options.limit);
    const highlight = { terms: usedTerms, phrases: usedTermPhrases };

    const results = page.map((entry) => {
      const doc = entry.doc;
      const snippet = T.makeSnippet(doc.description || doc.text || doc.title, highlight.terms, highlight.phrases);
      return {
        url: doc.url, title: doc.title, host: doc.host, breadcrumb: this._breadcrumb(doc),
        description: doc.description, snippet: snippet.text, snippetHtml: snippet.html,
        date: doc.publishedAt || doc.updatedAt || 0, updatedAt: doc.updatedAt || 0, crawledAt: doc.crawledAt || 0,
        category: doc.category, fileType: doc.fileType, lang: doc.lang, wordCount: doc.wordCount, metadataOnly: Boolean(doc.metadataOnly),
        score: Math.round(entry.score * 1000) / 1000,
        matched: entry.matched, spam: doc.spam || [],
        explanation: this._explain(entry, entry.sub || parsed.alternatives[0], options, corrected),
        source: 'Indexed page', badge: 'Indexed page',
      };
    });

    // Related searches: frequent title words of the top results that are not in the query.
    const skip = new Set([...usedTerms.flatMap((t) => [t, T.stem(t)]), ...Q.queryWords(parsed.raw).map(T.stem)]);
    const counts = new Map();
    for (const entry of ordered.slice(0, 5)) {
      for (const w of T.words(entry.doc.title)) {
        if (w.length < 4 || skip.has(w) || skip.has(T.stem(w)) || T.STOP_WORDS.has(w) || /^\d+$/.test(w)) continue;
        counts.set(w, (counts.get(w) || 0) + 1);
      }
    }
    const related = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w]) => (usedTerms[0] ? `${usedTerms[0]} ${w}` : w));

    return {
      ...base,
      results, total: ordered.length,
      didYouMean: corrected ? `${corrected}` : '',
      correctedFrom,
      related,
      synonymsUsed,
      operators: parsed.operators,
      tookMs: Math.max(0, Date.now() - started),
    };
  }

  /** Word suggestions for a partly typed query (from the words of indexed pages). */
  suggest(prefix, limit = 8) {
    const q = T.normalizeText(String(prefix || '')).replace(/[^a-z0-9 ]/g, '').trim();
    if (!q) return [];
    const last = q.split(' ').pop();
    if (last.length < 2) return [];
    return this._vocabulary().filter((v) => v.word.startsWith(last)).slice(0, clampInt(limit, 1, 20, 8)).map((v) => v.word);
  }

  /** Ranking evaluation: precision at 10, mean reciprocal rank and NDCG at 10 for judged queries. */
  evaluate(judgments = []) {
    const details = [];
    for (const item of Array.isArray(judgments) ? judgments : []) {
      if (!item || typeof item.query !== 'string') continue;
      const t0 = Date.now();
      const res = this.search(item.query, { limit: 10, ...(item.opts || {}) });
      const ms = Date.now() - t0;
      const rel = new Set((item.relevant || []).map((u) => U.normalizeUrl(u) || String(u)));
      const urls = res.results.map((r) => r.url);
      const hits = urls.filter((u) => rel.has(u)).length;
      const first = urls.findIndex((u) => rel.has(u));
      const dcg = urls.reduce((sum, u, i) => sum + (rel.has(u) ? 1 / Math.log2(i + 2) : 0), 0);
      const ideal = Array.from({ length: Math.min(rel.size, 10) }, (_, i) => 1 / Math.log2(i + 2)).reduce((a, b) => a + b, 0);
      details.push({ query: item.query, precisionAt10: hits / 10, mrr: first >= 0 ? 1 / (first + 1) : 0, ndcgAt10: ideal ? dcg / ideal : 0, ms, hits, top: urls.slice(0, 3) });
    }
    const avg = (key) => (details.length ? details.reduce((sum, d) => sum + d[key], 0) / details.length : 0);
    return {
      queries: details.length,
      precisionAt10: avg('precisionAt10'), mrr: avg('mrr'), ndcgAt10: avg('ndcgAt10'), avgMs: avg('ms'),
      details,
    };
  }

  // ------------------------------------------------------------------ status

  storageBytes() {
    let total = 0;
    for (const file of [this.dbFile, `${this.dbFile}.bak`, this.stateFile]) {
      try { if (fs.existsSync(file)) total += fs.statSync(file).size; } catch (_) { /* ignore */ }
    }
    return total;
  }

  /**
   * Index health for the dashboard. Counts (queue, running state, pages, terms) are read fresh on
   * every call. The SQLite integrity check is cached: a full check once the index is idle and has
   * changed, a fast quick_check at most every 10 s while a crawl runs.
   */
  indexHealth() {
    const now = this.now();
    const started = Date.now();
    const deep = !this._running;
    const mode = deep ? 'd' : 'q';
    const dbOpen = Boolean(this.db && this.db.db);
    let integrity;
    if (dbOpen && this._integrity && this._integrity.ok && this._integrityMode === mode && now - this._integrityAt < 10000
      && (!deep || this._integrityRev === this._dbRev)) {
      integrity = this._integrity;
    } else {
      integrity = this.db.integrity(deep);
      this._integrity = integrity;
      this._integrityMode = mode;
      this._integrityAt = now;
      this._integrityRev = this._dbRev;
    }
    let spamFlagged = 0;
    let adults = 0;
    for (const doc of this.docs.values()) {
      if (doc.spam && doc.spam.length) spamFlagged += 1;
      if (doc.adult) adults += 1;
    }
    let due = 0;
    for (const doc of this.docs.values()) if (now - (doc.crawledAt || 0) >= this.recrawlIntervalMs(doc)) due += 1;
    const health = buildHealth({
      now,
      running: Boolean(this._running),
      queue: this.queue.length,
      seenCount: this.seen.size,
      pages: this.docs.size,
      terms: this.textIndex.postings.size,
      postings: this.textIndex.postingCount(),
      vocabulary: this._vocabulary().length,
      synonymGroups: synonymGroups().length,
      synonymWords: synonymWordCount(),
      spamFlagged,
      adults,
      due,
      recrawlIntervalMinutes: this.config.recrawlIntervalMinutes,
      badRows: this.dbRowErrors || this.db.badRows || 0,
      dbOpen,
      openError: this.db.openError || '',
      integrity,
      stats: this.db.stats(),
      migratedFromJson: this.migratedFromJson,
      recoveredFromBackup: this.recoveredFromBackup,
      recoveryNote: this.recoveryNote,
    });
    health.tookMs = Math.max(0, Date.now() - started);
    return health;
  }

  status() {
    let spamFlagged = 0;
    let adults = 0;
    let wordsTotal = 0;
    let metadataOnly = 0;
    const hosts = new Set();
    for (const doc of this.docs.values()) {
      if (doc.spam && doc.spam.length) spamFlagged += 1;
      if (doc.adult) adults += 1;
      wordsTotal += doc.wordCount || 0;
      if (doc.metadataOnly) metadataOnly += 1;
      hosts.add(doc.host);
    }
    let robotsBlocked = 0;
    let noindexSkipped = 0;
    let needsJs = 0;
    let duplicates = 0;
    for (const entry of this.seen.values()) {
      if (entry.reason === 'robots') robotsBlocked += 1;
      if (entry.reason === 'noindex') noindexSkipped += 1;
      if (entry.reason === 'needs-js') needsJs += 1;
      if (['duplicate', 'near-duplicate', 'canonical'].includes(entry.reason)) duplicates += 1;
    }
    const pages = [...this.docs.values()]
      .sort((a, b) => (b.crawledAt || 0) - (a.crawledAt || 0))
      .slice(0, 100)
      .map((doc) => ({
        url: doc.url, title: doc.title, host: doc.host, category: doc.category, fileType: doc.fileType, lang: doc.lang,
        wordCount: doc.wordCount, crawledAt: doc.crawledAt, updatedAt: doc.updatedAt, publishedAt: doc.publishedAt,
        spam: doc.spam || [], metadataOnly: Boolean(doc.metadataOnly), inLinks: doc.inLinks || 0,
      }));
    return {
      ok: true,
      running: this._running,
      queue: this.queue.length,
      workers: this.workers.map((w) => ({ ...w })),
      indexed: this.docs.size,
      discovered: this.seen.size,
      crawled: this.stats.crawled,
      failed: this.stats.failed,
      skipped: this.stats.skipped,
      changed: this.stats.changed,
      robotsBlocked,
      noindexSkipped,
      needsJs,
      duplicates,
      domains: hosts.size,
      hostsCrawled: [...this.hosts.values()].filter((h) => h.pagesFetched > 0).length,
      storageBytes: this.storageBytes(),
      lastCrawlAt: this.stats.lastCrawlAt,
      lastRunMs: this.stats.lastRunMs,
      pagesPerMinute: this.stats.pagesPerMinute,
      bytesCrawled: this.stats.bytesCrawled,
      runs: this.stats.runs,
      lastError: this.lastError,
      recoveredFromBackup: this.recoveredFromBackup,
      config: { ...this.config },
      database: {
        engine: 'sqlite', file: 'index.sqlite', bytes: this.db.fileSize(), backupBytes: this.db.backupSize(),
        schemaVersion: SCHEMA_VERSION, migratedFromJson: this.migratedFromJson,
      },
      health: this.indexHealth(),
      quality: {
        spamFlagged, adults, metadataOnly,
        avgWords: this.docs.size ? Math.round(wordsTotal / this.docs.size) : 0,
        vocabulary: this._vocabulary().length,
        terms: this.textIndex.postings.size,
        postings: this.textIndex.postingCount(),
        synonymGroups: synonymGroups().length,
        duplicates,
      },
      rankingSignals: RANKING_SIGNALS,
      pages,
      pageCount: this.docs.size,
      history: this.history.slice(-30).reverse(),
      hosts: [...this.hosts.values()].map((h) => ({ origin: h.origin, robotsStatus: h.robotsStatus, crawlDelaySec: h.crawlDelaySec, pagesFetched: h.pagesFetched })),
    };
  }
}

module.exports = {
  SearchEngine, ENGINE_VERSION, SCHEMA_VERSION, SYNONYM_WEIGHT, PROXIMITY_WINDOW, PROXIMITY_WEIGHT,
  USER_AGENT, CATEGORIES, TIME_RANGES, DEFAULT_CONFIG, RANKING_SIGNALS,
  rawFetch, originOf, isLoopbackHost, emptyStats,
};
