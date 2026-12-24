'use strict';

/*
 * SATRINE Advanced Mode - main process brain.
 * One factory: createAdvanced(ctx). main.js passes its state accessors and helpers.
 * All persistent data stays in USER_DATA_DIR/advanced.json (plus backup files).
 * No browsing data is sent anywhere. Network probes happen only when the user asks for them.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const dns = require('dns');
const tls = require('tls');
const crypto = require('crypto');

const R1 = require('./adv-release1');
const R2 = require('./adv-release2');
const R3 = require('./adv-release3');

const MAX_SITES = 400;
const MAX_EVENTS_PER_SITE = 60;
const MAX_TRACKER_SITES = 60;
const PERF_HISTORY_LIMIT = 60;

function createAdvanced(ctx) {
  const E = ctx.electron;
  const { app, session, dialog, ipcMain, BrowserWindow, clipboard, shell } = E;
  const { cleanText, cleanHost, hostFromUrl, isThirdParty, siteOfHost } = R1;
  const ADV_FILE = path.join(ctx.userDataDir, 'advanced.json');
  const BM_BACKUP_FILE = path.join(ctx.userDataDir, 'bookmarks-adv-backups.json');
  const SESSION_BACKUP_FILE = path.join(ctx.userDataDir, 'sessions-backups.json');
  const FLOAT_HTML = path.join(__dirname, '..', 'app', 'media-float.html');
  const FLOAT_PRELOAD = path.join(__dirname, '..', 'app', 'media-float-preload.js');

  let disposed = false;
  let saveTimer = null;
  let perfTimer = null;
  let maintainTimer = null;
  const containerSessions = new Map();
  const reqLog = new Map(); // tabId -> { entries: [], open: Map, host: '' }
  const consentPending = new Map(); // request id -> { resolve, timer }
  const consentDetected = new Map(); // tabId -> detection info
  const mediaInfo = new Map(); // tabId -> latest media snapshot from page
  const mediaAutoState = new Map(); // tabId -> { started: bool, lastTitle }
  const disabledExtCache = new Set();
  let floatWin = null;
  let floatBoundsTimer = null;
  let lastWarnAt = 0;
  let seq = 0;

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------
  function defaultAdvState() {
    return {
      version: 1,
      sites: {},
      permissionHistory: [],
      trackers: { config: { allowlist: [], blocklist: [] }, stats: { blocked: 0, allowed: 0, thirdParty: 0, since: Date.now() }, sites: {} },
      consent: { global: 'ask', history: [] },
      bookmarks: { meta: {}, collections: [], health: { at: 0, results: {} } },
      extensions: { categories: {}, disabled: [] },
      ui: R2.defaultUiState(),
      perf: { prefs: R2.cleanPerfPrefs({}), history: [], profileChosenAt: 0 },
      containers: [],
      display: R2.cleanDisplayConfig({}),
      multi: R3.cleanMultiState({}),
      sessions: { folders: [], items: [], closedWindows: [] },
      commands: { aliases: {}, custom: [], recent: [] },
      media: { prefs: R3.cleanMediaPrefs({}) },
      center: { favorites: [], hidden: [] },
      activity: [],
    };
  }
  let S = defaultAdvState();

  function log(line) { try { ctx.log(`[advanced] ${line}`); } catch (_) { /* ignore */ } }

  function cleanSiteEntry(host, raw) {
    const base = R1.cleanSiteRule(raw);
    const src = raw && typeof raw === 'object' ? raw : {};
    const a = src.accessibility && typeof src.accessibility === 'object' ? src.accessibility : {};
    const p = src.privacy && typeof src.privacy === 'object' ? src.privacy : {};
    return {
      ...base,
      accessibility: {
        dark: ['default', 'on', 'off'].includes(a.dark) ? a.dark : 'default',
        contrast: ['default', 'on', 'off'].includes(a.contrast) ? a.contrast : 'default',
        textScale: Math.max(100, Math.min(150, Number(a.textScale) || 100)),
      },
      privacy: {
        thirdPartyCookies: p.thirdPartyCookies === 'block' ? 'block' : 'default',
        blockPopups: Boolean(p.blockPopups),
        blockReferrer: Boolean(p.blockReferrer),
      },
      updatedAt: Number(src.updatedAt) || Date.now(),
    };
  }

  function defaultSiteEntry() { return cleanSiteEntry('', {}); }

  function load() {
    const base = defaultAdvState();
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(ADV_FILE, 'utf8')); } catch (_) { raw = null; }
    if (!raw || typeof raw !== 'object') { S = base; return; }
    S = base;
    if (raw.sites && typeof raw.sites === 'object') {
      for (const [host, rule] of Object.entries(raw.sites).slice(0, MAX_SITES)) {
        const h = cleanHost(host);
        if (h) S.sites[h] = cleanSiteEntry(h, rule);
      }
    }
    S.permissionHistory = (Array.isArray(raw.permissionHistory) ? raw.permissionHistory : []).slice(0, R1.PERMISSION_HISTORY_LIMIT).map((e) => ({
      at: Number(e && e.at) || 0, host: cleanHost(e && e.host), permission: cleanText(e && e.permission, 30), label: cleanText(e && e.label, 60),
      decision: ['allowed', 'blocked', 'asked'].includes(e && e.decision) ? e.decision : 'blocked', source: cleanText(e && e.source, 30),
    }));
    if (raw.trackers && typeof raw.trackers === 'object') {
      const c = raw.trackers.config || {};
      S.trackers.config = { allowlist: R1.cleanDomainList(c.allowlist), blocklist: R1.cleanDomainList(c.blocklist) };
      const st = raw.trackers.stats || {};
      S.trackers.stats = { blocked: Number(st.blocked) || 0, allowed: Number(st.allowed) || 0, thirdParty: Number(st.thirdParty) || 0, since: Number(st.since) || Date.now() };
      if (raw.trackers.sites && typeof raw.trackers.sites === 'object') {
        for (const [host, info] of Object.entries(raw.trackers.sites).slice(0, MAX_TRACKER_SITES)) {
          const h = cleanHost(host);
          if (!h || !info) continue;
          S.trackers.sites[h] = {
            stats: { blocked: Number(info.stats && info.stats.blocked) || 0, allowed: Number(info.stats && info.stats.allowed) || 0, thirdParty: Number(info.stats && info.stats.thirdParty) || 0, since: Number(info.stats && info.stats.since) || Date.now() },
            events: (Array.isArray(info.events) ? info.events : []).slice(0, MAX_EVENTS_PER_SITE).map((e) => ({
              at: Number(e && e.at) || 0, url: String((e && e.url) || '').slice(0, 300), host: cleanHost(e && e.host), category: cleanText(e && e.category, 20),
              tracker: cleanText(e && e.tracker, 80), blocked: Boolean(e && e.blocked), reason: cleanText(e && e.reason, 30), type: cleanText(e && e.type, 20),
            })),
          };
        }
      }
    }
    const cons = raw.consent && typeof raw.consent === 'object' ? raw.consent : {};
    S.consent.global = ['ask', 'reject', 'necessary', 'allow'].includes(cons.global) ? cons.global : 'ask';
    S.consent.history = R1.pushConsentHistory([], null, 0).length === 0 ? [] : [];
    S.consent.history = (Array.isArray(cons.history) ? cons.history : []).slice(0, 200).map((h) => ({
      at: Number(h && h.at) || 0, host: cleanHost(h && h.host), choice: cleanText(h && h.choice, 20), clicked: cleanText(h && h.clicked, 60),
      ok: Boolean(h && h.ok), source: cleanText(h && h.source, 20), outcome: cleanText(h && h.outcome, 200),
    }));
    const bm = raw.bookmarks && typeof raw.bookmarks === 'object' ? raw.bookmarks : {};
    S.bookmarks.meta = R1.cleanBookmarkMetaMap(bm.meta);
    S.bookmarks.collections = (Array.isArray(bm.collections) ? bm.collections : []).slice(0, 30).map((c, i) => {
      const cleaned = R1.cleanCollection(c);
      if (!cleaned.id) cleaned.id = `col-${i + 1}`;
      cleaned.updatedAt = Number(c && c.updatedAt) || Date.now();
      return cleaned;
    });
    const health = bm.health && typeof bm.health === 'object' ? bm.health : {};
    S.bookmarks.health = { at: Number(health.at) || 0, results: {} };
    for (const [id, r] of Object.entries(health.results && typeof health.results === 'object' ? health.results : {}).slice(0, 5000)) {
      S.bookmarks.health.results[cleanText(id, 80)] = { ok: Boolean(r && r.ok), status: Number(r && r.status) || 0, error: cleanText(r && r.error, 80), at: Number(r && r.at) || 0 };
    }
    const ex = raw.extensions && typeof raw.extensions === 'object' ? raw.extensions : {};
    S.extensions.disabled = (Array.isArray(ex.disabled) ? ex.disabled : []).map((p) => String(p || '')).filter(Boolean).slice(0, 100);
    S.extensions.categories = {};
    for (const [p, cat] of Object.entries(ex.categories && typeof ex.categories === 'object' ? ex.categories : {}).slice(0, 100)) {
      if (R2.EXT_CATEGORIES[cat]) S.extensions.categories[String(p)] = cat;
    }
    S.ui = R2.cleanUiState(raw.ui);
    S.perf.prefs = R2.cleanPerfPrefs(raw.perf && raw.perf.prefs);
    S.perf.history = (Array.isArray(raw.perf && raw.perf.history) ? raw.perf.history : []).filter((x) => x && typeof x === 'object').slice(-PERF_HISTORY_LIMIT);
    S.perf.profileChosenAt = Number(raw.perf && raw.perf.profileChosenAt) || 0;
    S.containers = (Array.isArray(raw.containers) ? raw.containers : []).slice(0, R2.CONTAINER_LIMIT).map((c) => R2.cleanContainer(c, []));
    S.display = R2.cleanDisplayConfig(raw.display);
    S.multi = R3.cleanMultiState(raw.multi);
    const sv = raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {};
    S.sessions.folders = (Array.isArray(sv.folders) ? sv.folders : []).slice(0, 60).map((f) => R3.cleanSessionFolder(f, []));
    const folderIds = S.sessions.folders.map((f) => f.id);
    const itemIds = [];
    S.sessions.items = [];
    for (const it of (Array.isArray(sv.items) ? sv.items : []).slice(0, 100)) {
      const clean = R3.cleanSessionItem(it, itemIds);
      clean.folderId = folderIds.includes(clean.folderId) ? clean.folderId : '';
      itemIds.push(clean.id);
      S.sessions.items.push(clean);
    }
    S.sessions.closedWindows = (Array.isArray(sv.closedWindows) ? sv.closedWindows : []).slice(0, 10).map((w) => ({
      id: cleanText(w && w.id, 40) || `w-${Math.random().toString(36).slice(2, 8)}`,
      at: Number(w && w.at) || Date.now(),
      tabs: (Array.isArray(w && w.tabs) ? w.tabs : []).slice(0, 60).map((t) => R3.cleanSessionTab(t)).filter(Boolean),
    })).filter((w) => w.tabs.length);
    const cmd = raw.commands && typeof raw.commands === 'object' ? raw.commands : {};
    S.commands.aliases = R3.cleanAliases(cmd.aliases);
    S.commands.custom = R3.cleanCustomCommands(cmd.custom);
    S.commands.recent = R3.cleanRecentCommands(cmd.recent);
    S.media.prefs = R3.cleanMediaPrefs(raw.media && raw.media.prefs);
    const center = raw.center && typeof raw.center === 'object' ? raw.center : {};
    S.center.favorites = (Array.isArray(center.favorites) ? center.favorites : []).map((x) => cleanText(x, 40)).filter(Boolean).slice(0, 20);
    S.center.hidden = (Array.isArray(center.hidden) ? center.hidden : []).map((x) => cleanText(x, 40)).filter(Boolean).slice(0, 40);
    S.activity = (Array.isArray(raw.activity) ? raw.activity : []).slice(0, 30).map((a) => ({ at: Number(a && a.at) || 0, text: cleanText(a && a.text, 160), kind: cleanText(a && a.kind, 20) }));
  }

  function saveNow() {
    if (disposed) return;
    try {
      const tmp = `${ADV_FILE}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(S), 'utf8');
      fs.renameSync(tmp, ADV_FILE);
    } catch (err) { log(`save error: ${err.message}`); }
  }
  function save() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 250);
  }
  function emit(section, extra) {
    save();
    if (section === 'ui') sendGestureModeToAllTabs();
    try { ctx.sendCommand('adv-event', { section, ...(extra || {}) }); } catch (_) { /* ignore */ }
  }
  function pushActivity(text, kind = 'info') {
    S.activity.unshift({ at: Date.now(), text: cleanText(text, 160), kind });
    S.activity = S.activity.slice(0, 30);
  }
  function fail(error) { return { ok: false, error: String(error || 'The action failed.') }; }
  function okObj(extra) { return { ok: true, ...(extra || {}) }; }

  // ---------------------------------------------------------------------
  // Tabs helpers
  // ---------------------------------------------------------------------
  function liveTabs() { return [...ctx.getTabs().values()]; }
  function tabById(id) { return ctx.getTabs().get(id) || null; }
  function tabByWcId(wcId) {
    if (!wcId) return null;
    for (const tab of ctx.getTabs().values()) {
      if (tab.wc && !tab.wc.isDestroyed() && tab.wc.id === wcId) return tab;
    }
    return null;
  }
  function tabByWc(wc) {
    if (!wc) return null;
    for (const tab of ctx.getTabs().values()) {
      if (tab.wc === wc) return tab;
    }
    return null;
  }
  // Messages from the advanced page helper (tab preload) come from a tab's webContents, not from the
  // browser UI. Accept them only from the main frame of a webContents that is a known tab of this window.
  function isTabSender(event) {
    try {
      const wc = event && event.sender;
      if (!wc || wc.isDestroyed() || !tabByWc(wc)) return false;
      return Boolean(event.senderFrame && wc.mainFrame && event.senderFrame === wc.mainFrame);
    } catch (_) { return false; }
  }
  function tabHost(tab) {
    if (!tab) return '';
    if (tab.hibernated && tab.hibernatedUrl) return hostFromUrl(tab.hibernatedUrl);
    return /^https?:/i.test(String(tab.url || '')) ? hostFromUrl(tab.url) : '';
  }
  function isHttpTab(tab) {
    if (!tab) return false;
    const url = tab.hibernated ? tab.hibernatedUrl : tab.url;
    return /^https?:/i.test(String(url || ''));
  }
  function siteFor(host) {
    const h = cleanHost(host);
    if (!h) return null;
    if (S.sites[h]) return S.sites[h];
    const parent = siteOfHost(h);
    if (parent && parent !== h && S.sites[parent]) return S.sites[parent];
    return null;
  }
  function siteKeyFor(host) {
    const h = cleanHost(host);
    if (!h) return '';
    if (S.sites[h]) return h;
    const parent = siteOfHost(h);
    return parent && S.sites[parent] ? parent : h;
  }
  function ensureSite(host) {
    const h = siteKeyFor(host);
    if (!h) return null;
    if (!S.sites[h]) {
      S.sites[h] = defaultSiteEntry();
      const keys = Object.keys(S.sites);
      if (keys.length > MAX_SITES) {
        keys.sort((a, b) => (S.sites[a].updatedAt || 0) - (S.sites[b].updatedAt || 0));
        for (const old of keys.slice(0, keys.length - MAX_SITES)) delete S.sites[old];
      }
    }
    return S.sites[h];
  }

  // ---------------------------------------------------------------------
  // Containers
  // ---------------------------------------------------------------------
  function containerById(id) { return S.containers.find((c) => c.id === id) || null; }
  function containerSession(container) {
    if (!container) return null;
    const existing = containerSessions.get(container.id);
    if (existing) return existing;
    const partition = R2.containerPartition(container);
    if (!partition) return null;
    const ses = session.fromPartition(partition, container.temporary ? { cache: false } : {});
    try { ctx.setupPrivacySession(ses, 'container', { container }); } catch (err) { log(`container session setup error: ${err.message}`); }
    containerSessions.set(container.id, ses);
    ctx.applyProxy().catch(() => {});
    return ses;
  }
  function containerSessionsList() { return [...containerSessions.values()]; }

  // ---------------------------------------------------------------------
  // Request protection hooks (called from main.js)
  // ---------------------------------------------------------------------
  function trackerDecision(details) {
    try {
      const rawUrl = String(details.url || '');
      if (!/^(https?|wss?):/i.test(rawUrl)) return null;
      const tab = tabByWcId(details.webContentsId);
      const pageHost = tabHost(tab);
      const site = pageHost ? siteFor(pageHost) : null;
      const settings = ctx.getSettings();
      const protectionOn = Boolean(settings.blockTrackers) || (site && site.preset === 'restricted');
      if (details.resourceType !== 'mainFrame' || details.webContentsId) recordRequestStart(details, tab, pageHost);
      if (!tab) {
        // No tab: popups and helper requests. Keep the original global tracker blocking only.
        if (settings.blockTrackers && R1.builtinTrackerMatch(rawUrl)) return { block: true, tracker: true, category: R1.trackerCategory(String(R1.builtinTrackerMatch(rawUrl).domain)), domain: '', reason: 'blocked', pageHost };
        return { block: false, tracker: false };
      }
      const isPrivate = Boolean(tab.private);
      const decision = R1.decideTracker({ rawUrl, pageHost, site: site || {}, config: S.trackers.config, protectionOn: isPrivate ? Boolean(settings.blockTrackers) : protectionOn });
      if (!decision.tracker) return { ...decision, block: false, pageHost };
      // Loopback addresses (127.0.0.0/8, localhost, ::1) are never cancelled: blocking them would break local tools and pages.
      // The request is still recorded, and the report says why it was allowed.
      if (decision.block && /^(localhost|127(\.\d{1,3}){3}|::1|\[::1\])$/i.test(hostFromUrl(rawUrl))) { decision.block = false; decision.reason = 'loopback'; }
      const isThird = pageHost ? isThirdParty(pageHost, decision.domain) : false;
      if (isThird && pageHost) S.trackers.stats.thirdParty += 1;
      if (!isPrivate) {
        if (decision.block) S.trackers.stats.blocked += 1;
        else S.trackers.stats.allowed += 1;
        if (pageHost) {
          recordTrackerEvent(pageHost, decision, details, isThird);
        }
        if (details.resourceType === 'mainFrame' || decision.block) save();
      }
      return { ...decision, pageHost };
    } catch (err) {
      log(`tracker decision error: ${err.message}`);
      return null;
    }
  }

  function recordTrackerEvent(pageHost, decision, details, isThird) {
    if (!S.trackers.sites[pageHost]) {
      const keys = Object.keys(S.trackers.sites);
      if (keys.length >= MAX_TRACKER_SITES) {
        keys.sort((a, b) => (S.trackers.sites[a].stats.since || 0) - (S.trackers.sites[b].stats.since || 0));
        delete S.trackers.sites[keys[0]];
      }
      S.trackers.sites[pageHost] = { stats: { blocked: 0, allowed: 0, thirdParty: 0, since: Date.now() }, events: [] };
    }
    const entry = S.trackers.sites[pageHost];
    if (decision.block) entry.stats.blocked += 1; else entry.stats.allowed += 1;
    if (isThird) entry.stats.thirdParty += 1;
    entry.events.unshift({
      at: Date.now(), url: String(details.url || '').slice(0, 300), host: decision.domain || hostFromUrl(details.url), category: decision.category || 'other',
      tracker: decision.domain || '', blocked: Boolean(decision.block), reason: decision.reason || '', type: String(details.resourceType || ''),
    });
    entry.events = entry.events.slice(0, MAX_EVENTS_PER_SITE);
  }

  function httpsOnlyOverride(host) {
    const site = siteFor(host);
    if (!site) return null;
    if (site.httpsOnly) return true;
    // Trusted preset means the user accepts the site's own HTTP/HTTPS choice; Standard/Restricted keep the global rule.
    if (site.preset === 'trusted') return false;
    return null;
  }

  function onBeforeSendHeaders(details, headers) {
    try {
      if (!/^https?:/i.test(String(details.url || ''))) return;
      const tab = tabByWcId(details.webContentsId);
      const pageHost = tabHost(tab);
      if (!pageHost) return;
      const site = siteFor(pageHost);
      if (!site) return;
      const reqHost = hostFromUrl(details.url);
      if (site.privacy && site.privacy.thirdPartyCookies === 'block' && details.resourceType !== 'mainFrame' && reqHost && isThirdParty(pageHost, reqHost)) {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'cookie') delete headers[key];
        }
      }
      if (site.privacy && site.privacy.blockReferrer) {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase() === 'referer') delete headers[key];
        }
      }
    } catch (_) { /* never break a request */ }
  }

  function onWillDownload(item, ses, label, webContents) {
    try {
      if (label === 'private' || !webContents) return false;
      const tab = tabByWc(webContents);
      const pageHost = tabHost(tab);
      if (!pageHost) return false;
      const site = siteFor(pageHost);
      if (!site) return false;
      if (site.autoDownload === true) return false;
      if (site.autoDownload === 'ask') {
        const key = `dl|${pageHost}`;
        const now = Date.now();
        const last = downloadAskCache.get(key) || 0;
        if (!last || now - last > 60000) { downloadAskCache.set(key, now); return false; }
      }
      ctx.notify(`Automatic download blocked for ${pageHost}. Allow it in the Site Control Center.`, 'warning');
      pushActivity(`Blocked an automatic download from ${pageHost}`, 'block');
      emit('sites');
      return true;
    } catch (_) { return false; }
  }
  const downloadAskCache = new Map();

  // ---------------------------------------------------------------------
  // Permissions (called from setupPrivacySession)
  // ---------------------------------------------------------------------
  function guardianRulesFor(host) {
    const out = {};
    const store = ctx.getPermissionStore() || {};
    for (const rule of Array.isArray(store.rules) ? store.rules : []) {
      if (!rule || !rule.key) continue;
      if (rule.origin === host || host.endsWith(`.${rule.origin}`)) out[rule.key] = rule.state;
    }
    return out;
  }
  function originOfRequest(wc, requestingOrigin) {
    const candidates = [requestingOrigin];
    try { candidates.push(wc && typeof wc.getURL === 'function' ? wc.getURL() : ''); } catch (_) { /* ignore */ }
    for (const c of candidates) {
      const raw = String(c || '');
      if (!raw) continue;
      try {
        const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
        if (/^https?:$/i.test(u.protocol)) return u.hostname.toLowerCase();
      } catch (_) { /* try next */ }
    }
    return '';
  }
  function recordPermission(host, keys, decision, source, permission) {
    const label = keys.map((k) => (R1.SITE_PERMISSION_LABELS[k] || k)).join(' and ');
    S.permissionHistory = R1.pushPermissionHistory(S.permissionHistory, { at: Date.now(), host, permission: permission || keys[0] || '', label, decision, source });
    save();
  }
  function decidePermission(wc, permission, details, requestingOrigin, opts = {}) {
    if (permission === 'fullscreen') return true;
    const companion = ctx.companion;
    const keys = companion.permissionKeys(permission, details || {});
    if (!keys.length) return false;
    const host = originOfRequest(wc, requestingOrigin);
    if (!host) return false;
    const tab = tabByWc(wc);
    if (opts.label === 'private' || (tab && tab.private)) return false;
    const container = opts.container || (tab && tab.containerId ? containerById(tab.containerId) : null);
    if (container) {
      if (container.permissionPreset === 'trusted' && !keys.includes('screen')) {
        recordPermission(host, keys, 'allowed', `container:${container.name}`, permission);
        return true;
      }
      if (container.permissionPreset === 'restricted') {
        recordPermission(host, keys, 'blocked', `container:${container.name}`, permission);
        return false;
      }
      // Standard container falls through to the website's own rule below.
    }
    const site = siteFor(host);
    const rule = site ? R1.cleanSiteRule(site) : R1.cleanSiteRule({});
    const guardianRules = guardianRulesFor(host);
    let allowed = true;
    let asked = false;
    for (const key of keys) {
      const verdict = R1.evaluateSitePermission({ preset: rule.preset, permissions: rule.permissions, guardianRules }, key);
      if (verdict === 'ask') asked = true;
      if (verdict !== 'allow') allowed = false;
    }
    if (asked && !keys.includes('screen')) allowed = false;
    const source = container ? `container:${container.name}:${rule.preset}` : rule.preset;
    if (!(site && rule.preset === 'trusted' && host in S.sites)) {
      recordPermission(host, keys, allowed ? 'allowed' : (asked ? 'asked' : 'blocked'), source, permission);
    } else {
      recordPermission(host, keys, 'allowed', 'trusted', permission);
    }
    return allowed;
  }
  function setupContainerSession(ses, container) {
    // Called by main's setupPrivacySession through ctx; only records nothing here.
    if (!ses || !container) return;
  }

  // ---------------------------------------------------------------------
  // Connection log
  // ---------------------------------------------------------------------
  function logFor(tabId) {
    if (!reqLog.has(tabId)) reqLog.set(tabId, { entries: [], open: new Map(), host: '' });
    return reqLog.get(tabId);
  }
  function recordRequestStart(details, tab, pageHost) {
    if (!tab) return;
    const lg = logFor(tab.id);
    if (details.resourceType === 'mainFrame' && details.method === 'GET' && details.url !== lg.lastMainUrl) {
      // A new top-level navigation starts a fresh connection report.
      if (lg.lastMainUrl && R1.tabUrlKey(details.url) !== R1.tabUrlKey(lg.lastMainUrl)) { lg.entries = []; lg.open.clear(); }
      lg.lastMainUrl = details.url;
    }
    lg.open.set(details.id, { at: Date.now(), url: String(details.url || '').slice(0, 1000), host: hostFromUrl(details.url), type: String(details.resourceType || 'other'), method: String(details.method || 'GET'), pageHost: pageHost || '', trackerInfo: null });
    if (lg.open.size > 600) { const first = lg.open.keys().next().value; lg.open.delete(first); }
  }
  function noteTrackerVerdict(details, decision) {
    if (!details || !details.id) return;
    for (const lg of reqLog.values()) {
      const open = lg.open.get(details.id);
      if (open) { open.trackerInfo = decision || null; break; }
    }
  }
  function finishRequest(details, kind) {
    try {
      const tab = tabByWcId(details.webContentsId);
      if (!tab) return;
      const lg = logFor(tab.id);
      const open = lg.open.get(details.id);
      lg.open.delete(details.id);
      const url = String(details.url || (open && open.url) || '');
      const pageHost = (open && open.pageHost) || tabHost(tab);
      const reqHost = hostFromUrl(url);
      // A tracker, ad or ad-blocker request that the browser cancelled is blocked, not failed.
      const blocked = Boolean(open && ((open.trackerInfo && open.trackerInfo.block) || /ERR_BLOCKED_BY_CLIENT/i.test(String(details.error || ''))));
      const entry = {
        at: (open && open.at) || Date.now(), url: url.slice(0, 800), host: reqHost, type: (open && open.type) || String(details.resourceType || 'other'),
        method: (open && open.method) || String(details.method || 'GET'), status: Number(details.statusCode) || 0,
        durationMs: open ? Math.max(0, Date.now() - open.at) : null, thirdParty: Boolean(pageHost && reqHost && isThirdParty(pageHost, reqHost)),
        tracker: Boolean(open && open.trackerInfo && open.trackerInfo.tracker), blocked, error: '',
      };
      if (kind === 'error') {
        if (details.error === 'net::ERR_ABORTED') return;
        if (!blocked) entry.error = String(details.error || 'Request failed');
      }
      if (kind === 'redirect') entry.redirectTo = String(details.redirectURL || '').slice(0, 800);
      lg.entries.push(entry);
      if (lg.entries.length > 400) lg.entries.splice(0, lg.entries.length - 400);
    } catch (err) { /* logging must never break the network stack */ }
  }
  function onRequestCompleted(details) { finishRequest(details, 'complete'); }
  function onRequestError(details) { finishRequest(details, 'error'); }
  function onRequestRedirect(details) { finishRequest(details, 'redirect'); }
  function resetRequestLog(tabId) { const lg = logFor(tabId); lg.entries = []; lg.open.clear(); lg.lastMainUrl = ''; }

  // ---------------------------------------------------------------------
  // Display (Universal Display) and consent sending to pages
  // ---------------------------------------------------------------------
  function displayRuleFor(host, tab) {
    const cfg = S.display;
    const h = cleanHost(host);
    if (cfg.exclusions.includes(h)) return { css: '', zoom: 1, excluded: true };
    const site = siteFor(h);
    const access = site && site.accessibility ? site.accessibility : null;
    const excluded = (cfg.exclusions || []).includes(h);
    const siteRule = cfg.sites[h] ? R2.cleanDisplayRule(cfg.sites[h]) : null;
    const hasSiteRule = Boolean(siteRule && siteRule.enabled !== false && !R2.ruleIsNeutral(siteRule));
    const globalRule = R2.cleanDisplayRule(cfg.rule);
    let rule = null;
    if (hasSiteRule) rule = siteRule;
    else if (cfg.enabled !== false && !excluded && !R2.ruleIsNeutral(globalRule)) rule = globalRule;
    // Website accessibility overrides from Site Control Center apply on top, even when excluded.
    const siteDark = access && access.dark === 'on' ? 'dark' : null;
    const siteContrast = access && access.contrast === 'on' ? 'high' : null;
    const siteScale = access && access.textScale && access.textScale !== 100 ? access.textScale : null;
    if (!siteDark && !siteContrast && !siteScale) {
      if (!rule) return { css: '', zoom: 1, excluded };
      return { css: R2.displayCss(rule), zoom: Math.max(0.5, Math.min(2, rule.zoom / 100)), excluded: false };
    }
    const base = rule ? { ...rule } : R2.cleanDisplayRule({ enabled: true, mode: 'off' });
    if (siteDark) base.mode = siteDark;
    if (siteContrast) base.contrast = siteContrast;
    if (siteScale) base.fontSize = Math.round(base.fontSize * (siteScale / 100));
    base.enabled = true;
    return { css: R2.displayCss(base), zoom: Math.max(0.5, Math.min(2, base.zoom / 100)), excluded: false };
  }
  function sendDisplayToTab(tab) {
    if (!tab || !tab.wc || tab.wc.isDestroyed() || !isHttpTab(tab) || tab.hibernated) return;
    try {
      const host = hostFromUrl(tab.hibernated ? tab.hibernatedUrl : tab.url);
      const res = displayRuleFor(host, tab);
      try { tab.wc.send('adv-display', { css: res.css, zoom: res.zoom, host }); }
      catch (_) { /* ignore */ }
      try { tab.wc.send('adv-media-prefs', { autoPip: Boolean(S.media.prefs.autoPip) }); } catch (_) { /* ignore */ }
      try { tab.wc.setZoomFactor((ctx.tabTextSizeZoom ? ctx.tabTextSizeZoom() : 1) * res.zoom); } catch (_) { /* ignore */ }
    } catch (_) { /* tab may be navigating */ }
  }
  function sendDisplayToAll() { for (const tab of liveTabs()) sendDisplayToTab(tab); }
  function consentModeFor(host) {
    const site = siteFor(host);
    if (site && ['reject', 'necessary', 'allow'].includes(site.consent)) return site.consent;
    return S.consent.global;
  }
  function sendConsentMode(tab) {
    if (!tab || !tab.wc || tab.wc.isDestroyed() || !isHttpTab(tab) || tab.hibernated) return;
    try { tab.wc.send('adv-consent-mode', { mode: consentModeFor(hostFromUrl(tab.url)) }); } catch (_) { /* ignore */ }
  }
  // Mouse gestures work on web pages only when Advanced Mode is on and the active layout has
  // mouse gestures turned on with at least one action. The tab preload asks nothing: main
  // pushes this flag on dom-ready, after a layout change and after a mode change.
  function gestureModeEnabled() {
    const settings = ctx.getSettings();
    if (!settings || settings.experienceMode !== 'advanced') return false;
    const cfg = R2.activeUiConfig(S.ui);
    return Boolean(cfg && cfg.gesturesEnabled && cfg.gestures && Object.keys(cfg.gestures).length);
  }
  function sendGestureMode(tab) {
    if (!tab || !tab.wc || tab.wc.isDestroyed() || tab.hibernated) return;
    try { tab.wc.send('adv-gesture-mode', { enabled: gestureModeEnabled() }); } catch (_) { /* ignore */ }
  }
  function sendGestureModeToAllTabs() { for (const tab of liveTabs()) sendGestureMode(tab); }
  function publicConsentDetected() {
    const active = ctx.getActiveTabId();
    const out = {};
    for (const [tabId, info] of consentDetected) {
      if (!tabById(tabId)) { consentDetected.delete(tabId); continue; }
      if (tabId === active) out[tabId] = info;
    }
    return out;
  }
  function recordConsent(host, choice, result, source) {
    const outcome = R1.consentOutcomeText(choice, result);
    S.consent.history = R1.pushConsentHistory(S.consent.history, { at: Date.now(), host, choice, clicked: (result && result.clicked) || '', ok: Boolean(result && result.ok), source, outcome });
    if (result && result.ok) pushActivity(`Cookie choice “${choice}” applied on ${host}: clicked “${result.clicked}”`, 'consent');
    save();
  }
  function onConsentResult(wc, payload) {
    const tab = tabByWc(wc);
    const host = tab ? tabHost(tab) : '';
    const data = payload && typeof payload === 'object' ? payload : {};
    const result = data.result && typeof data.result === 'object' ? { ok: Boolean(data.result.ok), clicked: cleanText(data.result.clicked, 60), bannerGone: Boolean(data.result.bannerGone), buttonCount: Number(data.result.buttonCount) || 0 } : { ok: false };
    if (data.id && consentPending.has(data.id)) {
      const pending = consentPending.get(data.id);
      consentPending.delete(data.id);
      clearTimeout(pending.timer);
      if (data.manual) {
        recordConsent(host, data.choice, result, 'manual');
        emit('consent');
      }
      pending.resolve({ ...result, outcome: R1.consentOutcomeText(data.choice, result), host });
      return;
    }
    if (data.auto) {
      if (tab) consentDetected.set(tab.id, { at: Date.now(), mode: data.mode || '', auto: true, result, outcome: R1.consentOutcomeText(data.choice, result), buttons: [] });
      if (result.ok) recordConsent(host, data.choice, result, 'automatic');
      emit('consent');
    }
  }
  function onConsentDetected(wc, payload) {
    const tab = tabByWc(wc);
    if (!tab) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    consentDetected.set(tab.id, {
      at: Date.now(), banner: Boolean(data.banner), mode: cleanText(data.mode, 20), auto: false, result: null,
      buttons: (Array.isArray(data.buttons) ? data.buttons : []).slice(0, 8).map((b) => cleanText(b, 40)),
      kind: cleanText(data.kind, 30),
    });
    emit('consent');
  }

  // ---------------------------------------------------------------------
  // Page media snapshots (from tab preload)
  // ---------------------------------------------------------------------
  function onMediaState(wc, payload) {
    const tab = tabByWc(wc);
    if (!tab) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const prev = mediaInfo.get(tab.id);
    const next = R3.cleanMediaSession({
      id: `${tab.id}:${cleanText(data.kind, 10) || 'video'}`, tabId: tab.id, title: data.title || (prev && prev.title) || tab.title || 'Playing media',
      site: hostFromUrl(tab.url), playing: data.playing, paused: data.paused, muted: data.muted, volume: data.volume, rate: data.rate,
      currentTime: data.currentTime, duration: data.duration, video: data.video, audioOnly: data.audioOnly, subtitles: data.subtitles,
      subtitleActive: data.subtitleActive, artist: data.artist, artwork: data.artwork,
    });
    next.tabTitle = tab.title || '';
    next.url = tab.url || '';
    next.fromTab = true;
    next.at = Date.now();
    mediaInfo.set(tab.id, next);
    updateFloatWindow();
    if (data.playing && !(prev && prev.playing) && mediaInfo.has(tab.id)) emit('media');
  }
  function mediaList() {
    const out = [];
    for (const [tabId, info] of mediaInfo) {
      if (!tabById(tabId)) { mediaInfo.delete(tabId); continue; }
      out.push(info);
    }
    // Also show tabs the browser knows are playing audio/video.
    for (const tab of liveTabs()) {
      if (!tab.wc || tab.wc.isDestroyed() || tab.hibernated) continue;
      let audible = false;
      try { audible = tab.wc.isCurrentlyAudible(); } catch (_) { audible = false; }
      if (audible && !out.some((m) => m.tabId === tab.id)) {
        out.push({ id: `${tab.id}:audible`, tabId: tab.id, tabTitle: tab.title || '', url: tab.url || '', title: tab.title || 'Audio playing', site: hostFromUrl(tab.url), playing: true, paused: false, muted: false, volume: 1, rate: 1, currentTime: 0, duration: 0, video: false, audioOnly: true, subtitles: [], subtitleActive: '', artist: '', artwork: '', audibleOnly: true, at: Date.now() });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // Tab event hooks
  // ---------------------------------------------------------------------
  function onTabNavigated(tab, url) {
    if (!tab || !/^https?:/i.test(String(url || ''))) return;
    const host = hostFromUrl(url);
    // Bookmark last visited info.
    const bm = (ctx.getBookmarks() || []).find((b) => b && R1.tabUrlKey(b.url) === R1.tabUrlKey(url));
    if (bm) {
      const meta = S.bookmarks.meta[bm.id] || R1.cleanBookmarkMeta(null);
      meta.lastVisitedAt = Date.now();
      S.bookmarks.meta[bm.id] = meta;
      save();
    }
    // Container rule: move a normal tab into its container for listed domains.
    const tabNow = tabById(tab.id);
    if (tabNow && !tabNow.private && !tabNow.containerId) {
      const target = R2.matchContainerForHost(S.containers, host);
      if (target) {
        ctx.createTab(url, { containerId: target.id, active: true }).then(() => {
          ctx.notify(`Opened ${host} in the ${target.name} container.`, 'info');
          ctx.closeTab(tab.id).catch(() => {});
        }).catch(() => {});
        return;
      }
    }
    // Popup rule for websites that should not open popups.
    const site = siteFor(host);
    if (site && site.privacy && site.privacy.blockPopups) {
      // Handled in main via popupPolicy hook below.
    }
  }
  function popupBlocked(tab) {
    const host = tabHost(tab);
    const site = siteFor(host);
    return Boolean(site && site.privacy && site.privacy.blockPopups);
  }

  function attachTab(tab) {
    const wc = tab.wc;
    if (!wc) return;
    tab.lastActiveAt = tab.lastActiveAt || Date.now();
    wc.on('dom-ready', () => {
      try {
        if (tab.hibernated) return;
        sendDisplayToTab(tab);
        sendConsentMode(tab);
        sendGestureMode(tab);
      } catch (_) { /* ignore */ }
    });
    wc.on('did-navigate', (_e, url) => {
      try {
        if (tab.hibernated) {
          // Keep the tab's saved address in the tab strip while it sleeps on about:blank.
          tab.url = tab.hibernatedUrl || tab.url;
          tab.title = tab.hibernatedTitle || tab.title;
          tab.loading = false;
          tab.error = null;
          return;
        }
        if (/^https?:/i.test(String(url || ''))) {
          consentDetected.delete(tab.id);
          onTabNavigated(tab, url);
        }
      } catch (_) { /* ignore */ }
    });
    wc.on('did-finish-load', () => {
      try { if (!tab.hibernated) sendDisplayToTab(tab); } catch (_) { /* ignore */ }
    });
    wc.on('page-title-updated', () => {
      try { if (tab.hibernated) { tab.title = tab.hibernatedTitle || tab.title; } } catch (_) { /* ignore */ }
    });
    wc.on('media-started-playing', () => {
      try { mediaAutoState.set(tab.id, { started: true, at: Date.now() }); emit('media'); } catch (_) { /* ignore */ }
    });
    wc.on('media-paused', () => {
      try { mediaAutoState.set(tab.id, { started: false, at: Date.now() }); emit('media'); } catch (_) { /* ignore */ }
    });
    wc.on('focus', () => {
      try {
        if (S.multi.active) {
          const paneIds = R3.multiPaneIds(S.multi);
          const idx = paneIds.indexOf(tab.id);
          if (idx >= 0) {
            S.multi.focusIndex = idx;
            if (ctx.getActiveTabId() !== tab.id) { save(); ctx.activateTab(tab.id); }
          }
        }
      } catch (_) { /* ignore */ }
    });
    wc.on('destroyed', () => {
      mediaInfo.delete(tab.id);
      consentDetected.delete(tab.id);
      reqLog.delete(tab.id);
    });
  }

  // ---------------------------------------------------------------------
  // Hibernation
  // ---------------------------------------------------------------------
  /** True when the tab is on screen in a Side By Side or MultiView pane, so it must not hibernate. */
  function isVisiblePane(id) {
    if (!id) return false;
    if (S.multi.active && R3.multiPaneIds(S.multi).includes(id)) return true;
    try { return Boolean(ctx.isVisiblePane && ctx.isVisiblePane(id)); } catch (_) { return false; }
  }
  function hibernateTab(tab) {
    if (!tab || tab.hibernated || tab.private || !isHttpTab(tab)) return { ok: false, error: 'Only normal web tabs can hibernate.' };
    if (tab.id === ctx.getActiveTabId()) return { ok: false, error: 'Switch to another tab before hibernating this one.' };
    if (isVisiblePane(tab.id)) return { ok: false, error: 'This tab is shown in a split or MultiView pane.' };
    if (!tab.wc || tab.wc.isDestroyed()) return { ok: false, error: 'This tab is not running.' };
    try { if (tab.wc.isCurrentlyAudible()) return { ok: false, error: 'This tab is playing audio. Stop the media first.' }; } catch (_) { /* ignore */ }
    tab.hibernated = true;
    tab.hibernatedUrl = tab.url;
    tab.hibernatedTitle = tab.customName || tab.title || tab.url;
    try { tab.wc.loadURL('about:blank').catch(() => {}); } catch (_) { /* ignore */ }
    tab.url = tab.hibernatedUrl;
    tab.title = tab.hibernatedTitle;
    tab.loading = false;
    pushActivity(`Hibernated “${cleanText(tab.hibernatedTitle, 50)}”`, 'perf');
    return { ok: true };
  }
  function wakeTab(tab) {
    if (!tab || !tab.hibernated) return false;
    const url = tab.hibernatedUrl;
    tab.hibernated = false;
    tab.hibernatedUrl = '';
    tab.hibernatedTitle = '';
    if (url && /^https?:/i.test(url)) ctx.navigateTab(tab, url);
    return true;
  }
  function hibernateCandidates(now = Date.now()) {
    const prefs = R2.cleanPerfPrefs(S.perf.prefs);
    const active = ctx.getActiveTabId();
    const paneIds = S.multi.active ? R3.multiPaneIds(S.multi) : [];
    const opts = { activeId: active, idleMs: prefs.idleMinutes * 60000, now };
    const out = [];
    for (const tab of liveTabs()) {
      if (paneIds.includes(tab.id) || isVisiblePane(tab.id)) continue;
      let audible = false;
      try { audible = Boolean(tab.wc && !tab.wc.isDestroyed() && tab.wc.isCurrentlyAudible()); } catch (_) { audible = false; }
      const candidate = R2.canHibernate({ ...tab, lastActiveAt: tab.lastActiveAt || tab.createdAt, audible, pinned: tab.pinned }, opts);
      if (candidate) out.push(tab.id);
    }
    return out;
  }

  // ---------------------------------------------------------------------
  // MultiView layout
  // ---------------------------------------------------------------------
  function pruneMulti() {
    if (!S.multi.active) return;
    if (!R3.MULTIVIEW_LAYOUTS[S.multi.layout]) S.multi.layout = '2v';
    const count = R3.MULTIVIEW_LAYOUTS[S.multi.layout].panes;
    const panes = R3.multiPaneIds(S.multi);
    let changed = false;
    for (let i = 0; i < panes.length; i += 1) {
      if (panes[i] && !tabById(panes[i])) { panes[i] = ''; changed = true; }
    }
    const cleaned = panes.slice(0, count);
    while (cleaned.length < count) cleaned.push('');
    if (cleaned.join('|') !== S.multi.panes.join('|')) changed = true;
    S.multi.panes = cleaned;
    if (S.multi.focusIndex >= count) { S.multi.focusIndex = 0; changed = true; }
    if (!cleaned.some(Boolean)) { S.multi.active = false; changed = true; }
    if (changed) save();
  }
  function multiRects() {
    const area = ctx.getContentLayout();
    const count = R3.MULTIVIEW_LAYOUTS[S.multi.layout] ? R3.MULTIVIEW_LAYOUTS[S.multi.layout].panes : 2;
    return R3.computeMultiRects(area, S.multi.layout, S.multi.ratios).slice(0, count);
  }
  function applyLayout() {
    const win = ctx.getWin();
    if (!win || win.isDestroyed()) return false;
    const area = ctx.getContentLayout();
    pruneMulti();
    const tabs = ctx.getTabs();
    const active = ctx.getActiveTabId();
    const gap = R3.MULTIVIEW_GAP;
    if (S.multi.active && !area.overlay && area.width > 40 && area.height > 40) {
      const rects = multiRects();
      const paneIds = R3.multiPaneIds(S.multi);
      const shown = new Set();
      for (const tab of tabs.values()) {
        if (!tab.view || !tab.wc || tab.wc.isDestroyed()) { try { if (tab.view) tab.view.setVisible(false); } catch (_) { /* ignore */ } continue; }
        const idx = paneIds.indexOf(tab.id);
        try {
          if (idx >= 0 && !shown.has(tab.id)) {
            tab.view.setBounds(rects[idx]);
            tab.view.setVisible(true);
            shown.add(tab.id);
          } else {
            tab.view.setVisible(false);
          }
        } catch (err) { log(`multiview layout error: ${err.message}`); }
      }
      return true;
    }
    for (const tab of tabs.values()) {
      const visible = tab.id === active && !area.overlay && area.width > 2 && area.height > 2;
      try {
        if (visible) {
          tab.view.setBounds({ x: Math.round(area.x), y: Math.round(area.y), width: Math.round(area.width), height: Math.round(area.height) });
        }
        tab.view.setVisible(visible);
      } catch (err) { log(`layout error: ${err.message}`); }
    }
    return true;
  }

  function isMultiViewActive() { return Boolean(S.multi.active); }

  /**
   * Turn MultiView off (for example when Satrine's Side By Side takes the page area).
   * Pass { relayout: false } when the caller applies its own layout right after, so the page area
   * is laid out once and the final state is broadcast once.
   */
  function stopMultiView({ relayout = true } = {}) {
    if (!S.multi.active) return false;
    S.multi.active = false;
    save();
    emit('multi');
    if (relayout) {
      ctx.applyLayout();
      ctx.broadcast();
    }
    return true;
  }

  // ---------------------------------------------------------------------
  // Performance sampling
  // ---------------------------------------------------------------------
  function takeSample() {
    try {
      const metrics = app.getAppMetrics();
      const tabPid = {};
      const tabsLight = [];
      for (const tab of liveTabs()) {
        let pid = 0;
        try { if (tab.wc && !tab.wc.isDestroyed() && !tab.hibernated) pid = tab.wc.getOSProcessId(); } catch (_) { pid = 0; }
        if (pid) tabPid[tab.id] = pid;
        tabsLight.push({ id: tab.id, title: tab.title, url: tab.url, pinned: tab.pinned, hibernated: tab.hibernated, private: tab.private });
      }
      const sample = R2.buildPerfSample(metrics, tabPid, tabsLight, Date.now());
      sample.recommendations = R2.perfRecommendations(sample, S.perf.prefs);
      S.perf.lastSample = sample;
      const hist = Array.isArray(S.perf.history) ? S.perf.history : [];
      const last = hist[hist.length - 1];
      if (!last || sample.at - last.at >= 2000) {
        hist.push({ at: sample.at, totalMB: sample.totalMB, cpu: sample.cpu, tabMB: sample.tabMB, otherMB: sample.otherMB, tabCount: sample.tabCount });
        S.perf.history = hist.slice(-PERF_HISTORY_LIMIT);
      }
      return sample;
    } catch (err) {
      log(`perf sample error: ${err.message}`);
      return null;
    }
  }
  function restartPerfTimer() {
    if (perfTimer) clearInterval(perfTimer);
    perfTimer = null;
    if (disposed) return;
    const secs = R2.cleanPerfPrefs(S.perf.prefs).sampleSeconds;
    perfTimer = setInterval(() => {
      const win = ctx.getWin();
      if (!win || win.isDestroyed()) return;
      const sample = takeSample();
      if (!sample) return;
      const prefs = S.perf.prefs;
      if (sample.totalMB >= prefs.memoryWarnMB || sample.cpu >= prefs.cpuWarnPercent) {
        const now = Date.now();
        if (now - lastWarnAt > 600000) {
          lastWarnAt = now;
          ctx.notify(`Satrine is using ${sample.totalMB} MB of memory. Open Performance Profiles to see which tabs use the most.`, 'warning');
        }
      }
      emit('perf');
    }, secs * 1000);
  }
  function applyPerfProfile(profile, explicit) {
    if (!R2.PERF_PROFILES[profile]) return null;
    const prefs = R2.cleanPerfPrefs(S.perf.prefs);
    prefs.profile = profile;
    if (profile === 'low') { prefs.autoHibernate = true; prefs.sampleSeconds = 30; prefs.idleMinutes = 5; }
    else if (profile === 'balanced') { prefs.autoHibernate = false; prefs.sampleSeconds = 10; prefs.idleMinutes = 30; }
    else { prefs.autoHibernate = false; prefs.sampleSeconds = 10; }
    S.perf.prefs = prefs;
    S.perf.profileChosenAt = Date.now();
    if (explicit) { pushActivity(`Performance profile set to ${R2.PERF_PROFILES[profile].label}`, 'perf'); emit('perf'); }
    restartPerfTimer();
    return prefs;
  }

  // ---------------------------------------------------------------------
  // Extension helpers
  // ---------------------------------------------------------------------
  function readManifest(dir) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch (_) { return null; }
  }
  async function extensionRows() {
    const settings = ctx.getSettings();
    const statuses = await ctx.extensions.statuses();
    const rows = [];
    for (const st of statuses) {
      const disabled = S.extensions.disabled.includes(st.path);
      const manifest = readManifest(st.path);
      const row = R2.buildExtensionRow({
        path: st.path, manifest, loaded: st.loaded && !disabled, loadedInfo: { id: st.id, name: st.name, version: st.version }, error: st.error || null,
        state: { temporary: false }, category: S.extensions.categories[st.path],
      });
      row.disabled = disabled;
      row.enabled = st.loaded && !disabled;
      row.persisted = (settings.extensionPaths || []).includes(st.path);
      if (disabled) { row.updateStatus = 'Disabled by you. Enable it to load it again.'; row.error = null; }
      row.manifestVersion = Number(manifest && manifest.manifest_version) || row.manifestVersion || 0;
      rows.push(row);
    }
    return rows;
  }
  function isExtensionDisabled(dir) { return S.extensions.disabled.includes(String(dir || '')); }

  // ---------------------------------------------------------------------
  // Bookmarks helpers
  // ---------------------------------------------------------------------
  const bookmarkById = (id) => (ctx.getBookmarks() || []).find((b) => b && b.id === id) || null;
  function bookmarkRows() {
    return (ctx.getBookmarks() || []).map((b) => {
      const m = S.bookmarks.meta[b.id] || {};
      const health = S.bookmarks.health.results[b.id] || null;
      return {
        id: b.id, title: cleanText(b.title, 200) || b.url, url: b.url, folder: b.folder || '', icon: b.icon || '', onHome: Boolean(b.onHome),
        createdAt: R1.bookmarkAddedAt(b), meta: R1.cleanBookmarkMeta(m), health,
      };
    });
  }
  function resolvedCollections() {
    const now = Date.now();
    const bookmarks = ctx.getBookmarks() || [];
    return S.bookmarks.collections.map((c) => ({
      ...c,
      ids: bookmarks.filter((b) => R1.collectionMatches(b, S.bookmarks.meta[b.id] || {}, c.rule, now)).map((b) => b.id),
    }));
  }
  function writeBookmarkBackupFile() {
    try {
      let store = { backups: [] };
      try { store = JSON.parse(fs.readFileSync(BM_BACKUP_FILE, 'utf8')); } catch (_) { store = { backups: [] }; }
      const backups = Array.isArray(store.backups) ? store.backups : [];
      backups.unshift({ at: Date.now(), data: R1.buildBookmarkBackup(ctx.getBookmarks(), S.bookmarks.meta, S.bookmarks.collections) });
      fs.writeFileSync(BM_BACKUP_FILE, JSON.stringify({ backups: backups.slice(0, 5) }), 'utf8');
      return true;
    } catch (err) { log(`bookmark backup error: ${err.message}`); return false; }
  }
  function parseBookmarksHtml(text) {
    const out = [];
    const src = String(text || '');
    let folder = 'Imported';
    const re = /<DT>\s*<H3[^>]*>([\s\S]*?)<\/H3>|<A\s+[^>]*HREF="([^"]+)"[^>]*>([\s\S]*?)<\/A>/gi;
    let m;
    while ((m = re.exec(src))) {
      if (m[1] != null) { folder = cleanText(m[1].replace(/<[^>]+>/g, ''), 80) || 'Imported'; continue; }
      const url = String(m[2] || '').trim();
      if (!/^https?:\/\//i.test(url)) continue;
      out.push({ url: url.slice(0, 2000), title: cleanText(String(m[3] || '').replace(/<[^>]+>/g, ''), 300) || url, folder });
      if (out.length >= 3000) break;
    }
    return out;
  }
  function pageTextFromHtml(html) {
    return String(html || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ').trim();
  }
  async function fetchWithTimeout(url, opts = {}, ms = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => { try { ctrl.abort(); } catch (_) { /* ignore */ } }, ms);
    try {
      return await ctx.net.fetch(url, { ...opts, signal: ctrl.signal, redirect: 'follow' });
    } finally { clearTimeout(timer); }
  }
  const pageTextCache = new Map(); // url -> { at, text }
  async function fetchPageText(url) {
    const hit = pageTextCache.get(url);
    if (hit && Date.now() - hit.at < 10 * 60000) return hit.text;
    let text = '';
    try {
      const res = await fetchWithTimeout(url, { method: 'GET', headers: { Accept: 'text/html,application/xhtml+xml' } }, 8000);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && (ct.includes('text/html') || ct.includes('text/plain') || !ct)) {
        const body = (await res.text()).slice(0, 400000);
        text = ct.includes('text/plain') ? body.replace(/\s+/g, ' ').trim() : pageTextFromHtml(body);
      }
    } catch (_) { text = ''; }
    pageTextCache.set(url, { at: Date.now(), text: text.slice(0, 200000) });
    return text;
  }

  // ---------------------------------------------------------------------
  // Session vault helpers
  // ---------------------------------------------------------------------
  function writeSessionBackup(reason) {
    try {
      let store = { backups: [] };
      try { store = JSON.parse(fs.readFileSync(SESSION_BACKUP_FILE, 'utf8')); } catch (_) { store = { backups: [] }; }
      const backups = Array.isArray(store.backups) ? store.backups : [];
      backups.unshift({ at: Date.now(), reason: reason || 'automatic', sessions: JSON.parse(JSON.stringify(S.sessions.items)), folders: JSON.parse(JSON.stringify(S.sessions.folders)) });
      fs.writeFileSync(SESSION_BACKUP_FILE, JSON.stringify({ backups: backups.slice(0, 6) }), 'utf8');
    } catch (err) { log(`session backup error: ${err.message}`); }
  }
  function sessionBackupsList() {
    try {
      const store = JSON.parse(fs.readFileSync(SESSION_BACKUP_FILE, 'utf8'));
      return (Array.isArray(store.backups) ? store.backups : []).map((b, i) => ({ index: i, at: Number(b.at) || 0, reason: cleanText(b.reason, 20), count: (b.sessions || []).length }));
    } catch (_) { return []; }
  }
  function currentWindowTabs() {
    const out = [];
    for (const tab of liveTabs()) {
      const url = tab.hibernated ? tab.hibernatedUrl : tab.url;
      if (!url || !/^https?:/i.test(url) || tab.private) continue;
      const group = tab.groupId ? (ctx.getTabGroups() || []).find((g) => g.id === tab.groupId) : null;
      out.push({ url, title: tab.customName || tab.title || url, pinned: Boolean(tab.pinned), group: group ? group.name : '', windowIndex: 0 });
    }
    return out;
  }
  function saveClosedWindowSnapshot() {
    try {
      const tabs = currentWindowTabs();
      if (!tabs.length) return;
      const last = S.sessions.closedWindows[0];
      if (last && JSON.stringify(last.tabs.map((t) => t.url)) === JSON.stringify(tabs.map((t) => t.url))) return;
      S.sessions.closedWindows.unshift({ id: `w-${Date.now().toString(36)}`, at: Date.now(), tabs: tabs.map((t) => R3.cleanSessionTab(t)).filter(Boolean) });
      S.sessions.closedWindows = S.sessions.closedWindows.slice(0, 10);
      saveNow();
    } catch (err) { log(`closed window snapshot error: ${err.message}`); }
  }

  // ---------------------------------------------------------------------
  // Floating media window
  // ---------------------------------------------------------------------
  function floatState() {
    const list = mediaList();
    const prefs = S.media.prefs;
    return { sessions: list, prefs, activeTabId: ctx.getActiveTabId() };
  }
  function updateFloatWindow() {
    if (!floatWin || floatWin.isDestroyed()) return;
    try { floatWin.webContents.send('adv:float-state', floatState()); } catch (_) { /* ignore */ }
  }
  function closeFloatWindow() {
    if (floatWin && !floatWin.isDestroyed()) { try { floatWin.close(); } catch (_) { /* ignore */ } }
    floatWin = null;
  }
  function openFloatWindow() {
    if (floatWin && !floatWin.isDestroyed()) { floatWin.show(); floatWin.focus(); updateFloatWindow(); return { ok: true }; }
    const prefs = S.media.prefs;
    const b = prefs.windowBounds;
    const bounds = { width: b.width, height: b.height };
    // Clamp to a visible display using the primary display work area.
    try {
      const disp = E.screen.getPrimaryDisplay().workArea;
      bounds.width = Math.min(bounds.width, disp.width);
      bounds.height = Math.min(bounds.height, disp.height);
      bounds.x = Math.max(disp.x, Math.min(b.x, disp.x + disp.width - bounds.width));
      bounds.y = Math.max(disp.y, Math.min(b.y, disp.y + disp.height - bounds.height));
      if (!prefs.rememberBounds || b.x + b.y <= 0) { bounds.x = disp.x + disp.width - bounds.width - 24; bounds.y = disp.y + disp.height - bounds.height - 24; }
    } catch (_) { /* ignore */ }
    floatWin = new BrowserWindow({
      ...bounds, minWidth: 280, minHeight: 150, frame: false, resizable: true, minimizable: false, maximizable: false, fullscreenable: false,
      alwaysOnTop: prefs.keepFloatingOnTop, skipTaskbar: false, backgroundColor: '#11161f', title: 'Satrine Media Studio',
      webPreferences: { preload: FLOAT_PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true },
    });
    floatWin.setMenu(null);
    // On scaled Windows displays a new frameless window can be a few pixels larger than asked.
    // Apply the stored bounds once more so the remembered size and position stay exact.
    try { floatWin.setBounds(bounds); } catch (_) { /* keep the created bounds */ }
    floatWin.loadFile(FLOAT_HTML).catch((err) => log(`float window load error: ${err.message}`));
    floatWin.webContents.on('did-finish-load', () => updateFloatWindow());
    const remember = () => {
      if (!floatWin || floatWin.isDestroyed()) return;
      if (floatBoundsTimer) clearTimeout(floatBoundsTimer);
      floatBoundsTimer = setTimeout(() => {
        try {
          if (!floatWin || floatWin.isDestroyed()) return;
          const prefsNow = R3.cleanMediaPrefs(S.media.prefs);
          if (prefsNow.rememberBounds) prefsNow.windowBounds = floatWin.getBounds();
          S.media.prefs = prefsNow;
          save();
        } catch (_) { /* ignore */ }
      }, 350);
    };
    floatWin.on('move', remember);
    floatWin.on('resize', remember);
    floatWin.on('closed', () => { floatWin = null; });
    return { ok: true };
  }

  // ---------------------------------------------------------------------
  // Media commands
  // ---------------------------------------------------------------------
  async function mediaCommand(payload) {
    const tab = tabById(payload.tabId);
    if (!tab || !tab.wc || tab.wc.isDestroyed() || tab.hibernated) return fail('That tab is not available.');
    const action = String(payload.action || '');
    if (action === 'pip') {
      try {
        const res = await tab.wc.executeJavaScript(`(async () => {
          try {
            if (document.pictureInPictureElement) { await document.exitPictureInPicture(); return 'exit'; }
            const vids = [...document.querySelectorAll('video')].filter((v) => v.readyState > 0 || v.currentSrc);
            vids.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
            const v = vids[0];
            if (!v) return 'no-video';
            if (typeof v.disablePictureInPicture !== 'undefined' && v.disablePictureInPicture) return 'blocked-by-site';
            await v.requestPictureInPicture();
            return 'enter';
          } catch (err) { return 'error:' + (err && err.message ? err.message : String(err)); }
        })()`, true);
        if (res === 'enter') return okObj({ message: 'Picture-in-Picture opened. The picture window is managed by Chromium: you can move and resize it there.' });
        if (res === 'exit') return okObj({ message: 'Picture-in-Picture closed.' });
        if (res === 'no-video') return fail('This page has no video to show in Picture-in-Picture.');
        if (res === 'blocked-by-site') return fail('This website disabled Picture-in-Picture for its video.');
        if (String(res).startsWith('error:')) return fail(`The website did not allow Picture-in-Picture: ${String(res).slice(6)}`);
        return fail('Picture-in-Picture did not open.');
      } catch (err) { return fail(`Picture-in-Picture failed: ${err.message}`); }
    }
    try { tab.wc.send('adv:media-cmd', { action, value: payload.value }); } catch (_) { return fail('The page did not accept the media command.'); }
    return okObj();
  }

  // ---------------------------------------------------------------------
  // Connection inspector
  // ---------------------------------------------------------------------
  function tlsProbe(host, port = 443, timeout = 5000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => { if (done) return; done = true; try { socket.destroy(); } catch (_) { /* ignore */ } resolve(value); };
      const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: false, timeout }, () => {
        try {
          const c = socket.getPeerCertificate() || {};
          const cipher = socket.getCipher() || {};
          finish({ ok: true, tls: { protocol: socket.getProtocol() || '', cipher: cipher.name || cipher.standardName || '' }, certificate: {
            subject: c.subject ? (c.subject.CN || c.subject.O || '') : '', issuer: c.issuer ? (Array.isArray(c.issuer.O) ? c.issuer.O[0] : (c.issuer.O || c.issuer.CN || '')) : '',
            validFrom: c.valid_from || '', validTo: c.valid_to || '', fingerprint256: c.fingerprint256 || '', subjectAltName: cleanText(c.subjectaltname, 300),
          } });
        } catch (err) { finish({ ok: false, error: err.message }); }
      });
      socket.on('timeout', () => finish({ ok: false, error: 'The secure connection test timed out.' }));
      socket.on('error', (err) => finish({ ok: false, error: err.code || err.message || 'TLS connection failed' }));
    });
  }
  async function dnsLookup(host) {
    try {
      const res = await Promise.race([dns.promises.lookup(host, { all: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('DNS lookup timed out')), 4000))]);
      return { addresses: res.map((a) => ({ address: a.address, family: a.family })), error: '' };
    } catch (err) { return { addresses: [], error: err.code || err.message || 'DNS lookup failed' }; }
  }
  function buildReportForTab(tab, extra = {}) {
    const url = tab.hibernated ? tab.hibernatedUrl : tab.url;
    const host = hostFromUrl(url);
    const https = /^https:/i.test(url);
    const lg = reqLog.get(tab.id) || { entries: [] };
    const requests = lg.entries.slice();
    if (extra.requests && Array.isArray(extra.requests)) requests.push(...extra.requests);
    return R3.buildConnectionReport({
      url, pageHost: host, title: tab.title, https, tls: extra.tls || null, certificate: extra.certificate || null,
      dns: extra.dns || { addresses: [], error: '' }, requests,
    });
  }

  // ---------------------------------------------------------------------
  // State snapshot for the renderer
  // ---------------------------------------------------------------------
  async function stateSnapshot() {
    pruneMulti();
    if (!S.perf.lastSample) takeSample();
    const settings = ctx.getSettings();
    const tabs = liveTabs().map((tab) => ({
      id: tab.id, title: tab.customName || (tab.hibernated ? tab.hibernatedTitle : tab.title) || '', url: tab.hibernated ? tab.hibernatedUrl : tab.url,
      host: tabHost(tab), pinned: Boolean(tab.pinned), private: Boolean(tab.private), containerId: tab.containerId || null, hibernated: Boolean(tab.hibernated),
      customName: tab.customName || '', tabColor: tab.tabColor || '', groupId: tab.groupId || null, active: tab.id === ctx.getActiveTabId(),
      pageTitle: tab.title || '', loading: Boolean(tab.loading),
    }));
    const activeTab = tabById(ctx.getActiveTabId());
    const activeHost = tabHost(activeTab);
    const extRows = await extensionRows();
    const trackerSiteStats = Object.entries(S.trackers.sites).map(([host, info]) => ({ host, ...info.stats, events: info.events.slice(0, 30) })).sort((a, b) => (b.blocked + b.allowed) - (a.blocked + a.allowed)).slice(0, 40);
    return {
      ok: true,
      now: Date.now(),
      appVersion: app.getVersion(),
      containerLimit: R2.CONTAINER_LIMIT,
      mode: settings.experienceMode,
      sites: S.sites,
      permissionHistory: S.permissionHistory.slice(0, 120),
      trackers: { config: S.trackers.config, stats: S.trackers.stats, sites: trackerSiteStats, siteHost: siteKeyFor(activeHost), site: siteKeyFor(activeHost) ? S.sites[siteKeyFor(activeHost)] || null : null },
      consent: { global: S.consent.global, history: S.consent.history.slice(0, 80), detected: publicConsentDetected() },
      bookmarks: {
        rows: bookmarkRows(), meta: S.bookmarks.meta, collections: resolvedCollections(), health: S.bookmarks.health,
        healthAgeMinutes: S.bookmarks.health.at ? Math.round((Date.now() - S.bookmarks.health.at) / 60000) : null,
        duplicates: R1.findDuplicateBookmarks(ctx.getBookmarks()).map((g) => ({ key: g.key, ids: g.bookmarks.map((b) => b.id), titles: g.bookmarks.map((b) => b.title), url: g.bookmarks[0].url })),
      },
      extensions: { rows: extRows, categories: R2.EXT_CATEGORIES, errors: ctx.getExtensionErrors() },
      ui: S.ui,
      perf: { prefs: S.perf.prefs, history: S.perf.history, lastSample: S.perf.lastSample || null, profiles: R2.PERF_PROFILES },
      containers: S.containers.map((c) => ({ ...c, tabs: liveTabs().filter((t) => t.containerId === c.id).map((t) => ({ id: t.id, title: t.title, url: t.url })) })),
      display: S.display,
      multi: { ...S.multi, rects: S.multi.active ? multiRects() : [] },
      sessions: {
        folders: S.sessions.folders, items: S.sessions.items.map((s) => ({ ...s, folderName: (S.sessions.folders.find((f) => f.id === s.folderId) || {}).name || '' })),
        closedWindows: S.sessions.closedWindows, backups: sessionBackupsList(),
      },
      commands: S.commands,
      media: { prefs: S.media.prefs, sessions: mediaList(), floatOpen: Boolean(floatWin && !floatWin.isDestroyed()) },
      center: S.center,
      activity: S.activity.slice(0, 20),
      tabs,
      activeTabId: ctx.getActiveTabId(),
      activeHost,
      settings: {
        blockTrackers: Boolean(settings.blockTrackers), httpsOnly: Boolean(settings.httpsOnly), theme: settings.theme, experienceMode: settings.experienceMode,
        bookmarksCount: (ctx.getBookmarks() || []).length, downloads: (ctx.getDownloads() || []).slice(0, 20).map((d) => ({ id: d.id, filename: d.filename, state: d.state, url: d.url })),
      },
      capabilities: {
        extensions: true, perExtensionSiteAccess: false, perExtensionMetrics: false, windowMoveTabs: false, singleWindow: true,
        tlsProbe: 'Direct TLS and DNS checks from this computer, not through the active privacy route.',
      },
    };
  }

  // ---------------------------------------------------------------------
  // UI / runtime helpers for commands
  // ---------------------------------------------------------------------
  function applyUiConfig() {
    // The renderer applies visual layout itself. Main keeps the tab menu rules and sends an event.
  }

  // ---------------------------------------------------------------------
  // Method table
  // ---------------------------------------------------------------------
  const methods = {
    async state() { return stateSnapshot(); },

    // ----- Site Control Center -----
    async siteSet(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('Enter a website address first.');
      const site = ensureSite(host);
      const key = siteKeyFor(host);
      const patch = payload.patch && typeof payload.patch === 'object' ? payload.patch : {};
      const merged = {
        ...S.sites[key],
        ...patch,
        permissions: { ...(S.sites[key].permissions || {}), ...(patch.permissions || {}) },
        accessibility: { ...(S.sites[key].accessibility || {}), ...(patch.accessibility || {}) },
        privacy: { ...(S.sites[key].privacy || {}), ...(patch.privacy || {}) },
        updatedAt: Date.now(),
      };
      S.sites[key] = cleanSiteEntry(key, merged);
      if (payload.preset && R1.SITE_PRESETS[payload.preset]) S.sites[key].preset = payload.preset;
      emit('sites');
      return okObj({ host: key, site: S.sites[key] });
    },
    async siteReset(payload) {
      const key = siteKeyFor(payload.host);
      if (!key || !S.sites[key]) return fail('That website has no saved settings.');
      delete S.sites[key];
      S.permissionHistory = S.permissionHistory.filter((e) => e.host !== key);
      pushActivity(`Reset all settings for ${key}`, 'sites');
      emit('sites');
      sendDisplayToAll();
      return okObj({ host: key });
    },
    async sitePermission(payload) {
      const host = cleanHost(payload.host);
      const key = payload.key;
      const state = payload.state;
      if (!host || !R1.SITE_PERMISSION_KEYS.includes(key) || !['allow', 'block', 'default'].includes(state)) return fail('Unknown permission.');
      const site = ensureSite(host);
      const k = siteKeyFor(host);
      const perms = { ...S.sites[k].permissions };
      if (state === 'default') delete perms[key]; else perms[key] = state;
      S.sites[k].permissions = perms;
      // Only an explicit Allow or Block makes the site Custom. "Preset" means follow the site's
      // preset again, so choosing it on a Trusted or Standard site must not block other permissions.
      if (state !== 'default') S.sites[k].preset = 'custom';
      else if (S.sites[k].preset === 'custom' && !Object.keys(perms).length) S.sites[k].preset = 'standard';
      S.sites[k].updatedAt = Date.now();
      S.permissionHistory = R1.pushPermissionHistory(S.permissionHistory, { at: Date.now(), host: k, permission: key, label: R1.SITE_PERMISSION_LABELS[key] || key, decision: state === 'block' ? 'blocked' : 'allowed', source: state === 'default' ? 'Reset to preset (manual change)' : `Manual change: ${state}` });
      save();
      emit('sites');
      return okObj({ host: k, site: S.sites[k] });
    },
    async permissionHistoryClear() { S.permissionHistory = []; emit('sites'); return okObj(); },

    // ----- Tracker Intelligence -----
    async trackerSiteToggle(payload) {
      const site = ensureSite(payload.host);
      const k = siteKeyFor(payload.host);
      if (!site) return fail('Open a website first.');
      S.sites[k].trackerOff = Boolean(payload.off);
      S.sites[k].updatedAt = Date.now();
      pushActivity(`Tracker protection ${S.sites[k].trackerOff ? 'paused' : 'resumed'} for ${k}`, 'trackers');
      emit('trackers');
      return okObj({ host: k, trackerOff: S.sites[k].trackerOff });
    },
    async trackerSiteAllow(payload) {
      const k = siteKeyFor(payload.host);
      if (!k) return fail('Open a website first.');
      const site = ensureSite(k);
      const domain = cleanHost(payload.domain) || String(payload.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      if (!domain) return fail('Enter a tracker domain.');
      const list = new Set(site.trackerAllow || []);
      if (payload.remove) list.delete(domain); else list.add(domain);
      S.sites[k].trackerAllow = R1.cleanDomainList([...list]);
      S.sites[k].updatedAt = Date.now();
      emit('trackers');
      return okObj({ host: k, trackerAllow: S.sites[k].trackerAllow });
    },
    async trackerConfigSet(payload) {
      S.trackers.config = { allowlist: R1.cleanDomainList(payload.allowlist), blocklist: R1.cleanDomainList(payload.blocklist) };
      save();
      emit('trackers');
      return okObj({ config: S.trackers.config });
    },
    async trackerResetStats() {
      S.trackers.stats = { blocked: 0, allowed: 0, thirdParty: 0, since: Date.now() };
      S.trackers.sites = {};
      pushActivity('Tracker protection statistics were reset', 'trackers');
      emit('trackers');
      return okObj();
    },

    // ----- Tab Command -----
    async tabRename(payload) {
      const tab = tabById(payload.id);
      if (!tab) return fail('That tab is not open.');
      tab.customName = R1.cleanTabName(payload.name);
      emit('tabs'); ctx.broadcast();
      return okObj({ title: tab.customName || tab.title });
    },
    async tabColor(payload) {
      const tab = tabById(payload.id);
      if (!tab) return fail('That tab is not open.');
      tab.tabColor = R1.normalizeTabColor(payload.color);
      emit('tabs'); ctx.broadcast();
      return okObj({ color: tab.tabColor });
    },
    async tabHibernate(payload) {
      const tab = tabById(payload.id);
      if (!tab) return fail('That tab is not open.');
      const res = hibernateTab(tab);
      if (res.ok) { ctx.broadcast(); emit('perf'); }
      return res;
    },
    async tabWake(payload) {
      const tab = tabById(payload.id);
      if (!tab) return fail('That tab is not open.');
      if (!wakeTab(tab)) return fail('That tab is not hibernating.');
      ctx.activateTab(tab.id);
      return okObj();
    },
    async tabMove(payload) {
      const id = String(payload.id || '');
      const beforeId = String(payload.beforeId || '');
      if (!tabById(id)) return fail('That tab is not open.');
      const ids = [...ctx.getTabs().keys()].filter((x) => x !== id);
      const at = beforeId ? ids.indexOf(beforeId) : -1;
      if (at === -1) ids.push(id); else ids.splice(at, 0, id);
      ctx.reorderTabs(ids);
      ctx.normalizeTabOrder();
      ctx.applyLayout();
      ctx.broadcast();
      return okObj();
    },
    async tabAutoGroup() {
      const tabs = liveTabs().filter((t) => !t.pinned && isHttpTab(t)).map((t) => ({ id: t.id, url: t.hibernated ? t.hibernatedUrl : t.url, title: t.title, groupId: t.groupId }));
      const suggestions = R1.suggestDomainGroups(tabs).filter((s) => !s.tabs.some((id) => (tabById(id) || {}).groupId));
      let made = 0;
      const colors = ['blue', 'green', 'purple', 'orange', 'cyan', 'pink'];
      for (const s of suggestions.slice(0, 6)) {
        const name = cleanText(s.name, 24);
        if (!name) continue;
        let first = true;
        for (const id of s.tabs) {
          const t = tabById(id);
          if (!t || t.groupId || t.pinned) continue;
          await ctx.assignTabToGroup(id, first ? { name, color: colors[made % colors.length] } : { groupId: (liveTabs().find((x) => x.id === s.tabs[0]) || {}).groupId });
          first = false;
        }
        made += 1;
      }
      if (made) { pushActivity(`Created ${made} tab group(s) from website names`, 'tabs'); ctx.broadcast(); }
      return okObj({ groups: made });
    },
    async tabDuplicates() {
      const tabs = liveTabs().map((t) => ({ id: t.id, url: t.hibernated ? t.hibernatedUrl : t.url, title: t.title, pinned: t.pinned, private: t.private, active: t.id === ctx.getActiveTabId() }));
      const groups = R1.findDuplicateTabs(tabs);
      return okObj({ groups });
    },
    async tabCloseDuplicates(payload) {
      const confirm = payload.confirm === true;
      const tabs = liveTabs().map((t) => ({ id: t.id, url: t.hibernated ? t.hibernatedUrl : t.url, title: t.title, pinned: t.pinned, private: t.private, active: t.id === ctx.getActiveTabId() }));
      const groups = R1.findDuplicateTabs(tabs);
      const toClose = [];
      for (const g of groups) {
        const keep = g.tabs.find((t) => t.active) || g.tabs.find((t) => t.pinned) || g.tabs[0];
        for (const t of g.tabs) if (t.id !== keep.id) toClose.push(t.id);
      }
      if (!confirm) return okObj({ groups, toClose: toClose.length });
      for (const id of toClose) await ctx.closeTab(id);
      pushActivity(`Closed ${toClose.length} duplicate tab(s)`, 'tabs');
      return okObj({ closed: toClose.length });
    },
    async tabOpenInContainer(payload) {
      const cont = containerById(String(payload.containerId || ''));
      if (!cont) return fail('Choose a container.');
      const url = /^https?:\/\//i.test(String(payload.url || '')) ? payload.url : null;
      if (!url) return fail('Only web addresses can open in a container.');
      const tab = await ctx.createTab(url, { containerId: cont.id, active: payload.active !== false });
      return tab ? okObj({ tabId: tab.id }) : fail('The tab could not be created.');
    },
    async tabSaveGroupAsSession(payload) {
      const ids = (Array.isArray(payload.ids) ? payload.ids : []).map((id) => tabById(id)).filter((t) => t && isHttpTab(t));
      if (!ids.length) return fail('Choose at least one tab.');
      const tabs = ids.map((t) => ({ url: t.hibernated ? t.hibernatedUrl : t.url, title: t.title, pinned: Boolean(t.pinned), group: '', windowIndex: 0 }));
      const item = R3.cleanSessionItem({ name: payload.name || 'Tab stack', description: payload.description || '', tabs }, S.sessions.items.map((s) => s.id));
      S.sessions.items.unshift(item);
      S.sessions.items = S.sessions.items.slice(0, 100);
      writeSessionBackup('saved');
      pushActivity(`Saved ${tabs.length} tab(s) to Session Vault as “${item.name}”`, 'sessions');
      emit('sessions');
      return okObj({ id: item.id });
    },

    // ----- Bookmark Intelligence -----
    async bookmarkMeta(payload) {
      const bm = bookmarkById(payload.id);
      if (!bm) return fail('That bookmark no longer exists.');
      const prev = S.bookmarks.meta[bm.id] || R1.cleanBookmarkMeta(null);
      S.bookmarks.meta[bm.id] = R1.cleanBookmarkMeta({ ...prev, ...(payload.meta || {}) });
      emit('bookmarks');
      return okObj({ meta: S.bookmarks.meta[bm.id] });
    },
    async bookmarkBulk(payload) {
      const ids = (Array.isArray(payload.ids) ? payload.ids : []).map(String);
      const action = String(payload.action || '');
      const list = ctx.getBookmarks() || [];
      const targets = list.filter((b) => ids.includes(b.id));
      if (!targets.length) return fail('Choose at least one bookmark.');
      if (action === 'delete') {
        if (payload.confirm !== true) return fail('Deleting bookmarks needs confirmation.');
        ctx.setBookmarks(list.filter((b) => !ids.includes(b.id)));
        for (const id of ids) delete S.bookmarks.meta[id];
        ctx.saveBookmarks();
        ctx.broadcast();
        emit('bookmarks');
        return okObj({ removed: targets.length });
      }
      if (action === 'folder' || action === 'tag' || action === 'untag') {
        if (action === 'folder') {
          const folder = cleanText(payload.value, 80);
          if (!folder) return fail('Enter a folder name.');
          for (const b of targets) b.folder = folder;
        } else {
          const tag = R1.cleanTags(payload.value)[0];
          if (!tag) return fail('Enter one tag.');
          for (const b of targets) {
            const meta = S.bookmarks.meta[b.id] || R1.cleanBookmarkMeta(null);
            const tags = new Set(meta.tags || []);
            if (action === 'tag') tags.add(tag); else tags.delete(tag);
            meta.tags = R1.cleanTags([...tags]);
            S.bookmarks.meta[b.id] = meta;
          }
        }
        ctx.saveBookmarks();
        ctx.broadcast();
        emit('bookmarks');
        return okObj({ updated: targets.length });
      }
      return fail('Unknown bulk action.');
    },
    async bookmarkSort(payload) {
      const by = ['title', 'url', 'folder', 'added', 'visited'].includes(payload.by) ? payload.by : 'manual';
      ctx.setBookmarks(R1.sortBookmarks(ctx.getBookmarks() || [], S.bookmarks.meta, by));
      ctx.saveBookmarks();
      ctx.broadcast();
      emit('bookmarks');
      return okObj({ by });
    },
    async collectionsSet(payload) {
      const list = [];
      for (const raw of Array.isArray(payload.collections) ? payload.collections : []) {
        if (list.length >= 30) break;
        const c = R1.cleanCollection(raw);
        if (!cleanText(raw && raw.name, 60)) continue;
        if (!c.id || list.some((x) => x.id === c.id)) c.id = `col-${Date.now().toString(36)}-${list.length}`;
        c.updatedAt = Date.now();
        list.push(c);
      }
      S.bookmarks.collections = list;
      emit('bookmarks');
      return okObj({ collections: resolvedCollections() });
    },
    async bookmarkCheckLinks(payload) {
      const rows = bookmarkRows();
      const selected = Array.isArray(payload.ids) && payload.ids.length ? rows.filter((r) => payload.ids.includes(r.id)) : rows;
      const batch = selected.slice(0, 150);
      const results = { ...S.bookmarks.health.results };
      let broken = 0;
      let okCount = 0;
      let cursor = 0;
      const worker = async () => {
        while (cursor < batch.length) {
          const row = batch[cursor++];
          let entry = { ok: false, status: 0, error: '', at: Date.now() };
          try {
            let res = await fetchWithTimeout(row.url, { method: 'HEAD' }, 8000);
            if (res.status === 405 || res.status === 501 || res.status === 403) res = await fetchWithTimeout(row.url, { method: 'GET', headers: { Range: 'bytes=0-1023' } }, 8000);
            entry = { ok: res.status >= 200 && res.status < 400, status: res.status, error: res.status >= 400 ? `HTTP ${res.status}` : '', at: Date.now() };
          } catch (err) { entry = { ok: false, status: 0, error: cleanText(err && (err.code || err.message), 60) || 'Could not connect', at: Date.now() }; }
          results[row.id] = entry;
          if (entry.ok) okCount += 1; else broken += 1;
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      S.bookmarks.health = { at: Date.now(), results };
      pushActivity(`Link check finished: ${okCount} reachable, ${broken} with problems`, 'bookmarks');
      emit('bookmarks');
      return okObj({ checked: batch.length, reachable: okCount, broken, skipped: Math.max(0, selected.length - batch.length), results });
    },
    async bookmarkPageSearch(payload) {
      const query = cleanText(payload.query, 80).toLowerCase();
      if (query.length < 2) return fail('Type at least two letters to search page text.');
      const rows = bookmarkRows();
      const candidates = rows.filter((r) => !`${r.title} ${r.url}`.toLowerCase().includes(query)).slice(0, 12);
      const hits = [];
      let cursor = 0;
      const worker = async () => {
        while (cursor < candidates.length) {
          const row = candidates[cursor++];
          const text = await fetchPageText(row.url);
          const idx = text.toLowerCase().indexOf(query);
          if (idx >= 0) hits.push({ id: row.id, title: row.title, url: row.url, snippet: text.slice(Math.max(0, idx - 60), idx + 100) });
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      return okObj({ searched: candidates.length, hits });
    },
    async bookmarkExportText(payload) {
      const format = payload.format === 'html' ? 'html' : 'json';
      if (format === 'html') return okObj({ format, text: R1.buildBookmarkExportHtml(ctx.getBookmarks() || [], S.bookmarks.meta) });
      return okObj({ format, text: JSON.stringify(R1.buildBookmarkBackup(ctx.getBookmarks() || [], S.bookmarks.meta, resolvedCollections()), null, 2) });
    },
    async bookmarkExportFile(payload) {
      const win = ctx.getWin();
      const format = payload.format === 'html' ? 'html' : 'json';
      const res = await dialog.showSaveDialog(win, {
        title: 'Export bookmarks', defaultPath: format === 'html' ? 'satrine-bookmarks.html' : 'satrine-bookmarks-backup.json',
        filters: format === 'html' ? [{ name: 'Web page bookmarks', extensions: ['html'] }] : [{ name: 'Satrine bookmark backup', extensions: ['json'] }],
      });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      const text = format === 'html' ? R1.buildBookmarkExportHtml(ctx.getBookmarks() || [], S.bookmarks.meta) : JSON.stringify(R1.buildBookmarkBackup(ctx.getBookmarks() || [], S.bookmarks.meta, resolvedCollections()), null, 2);
      try { fs.writeFileSync(res.filePath, text, 'utf8'); } catch (err) { return fail(`Could not save the file: ${err.message}`); }
      return okObj({ path: res.filePath, format });
    },
    async bookmarkImportText(payload) {
      const text = String(payload.text || '');
      if (!text.trim()) return fail('Paste or choose a bookmark file first.');
      let incoming = [];
      let meta = {};
      let collections = null;
      let kind = 'html';
      const trimmed = text.trim();
      if (trimmed.startsWith('{')) {
        const parsed = R1.validateBookmarkImport(trimmed);
        if (!parsed.ok) return fail(parsed.error);
        incoming = parsed.bookmarks; meta = parsed.meta || {}; collections = parsed.collections || null; kind = 'json';
      } else {
        incoming = parseBookmarksHtml(text);
        if (!incoming.length) return fail('No bookmarks were found. Use a Satrine backup (.json) or a bookmarks HTML file.');
      }
      const list = (ctx.getBookmarks() || []).slice();
      const existing = new Map(list.map((b) => [R1.tabUrlKey(b.url), b]));
      let added = 0;
      let updated = 0;
      for (const item of incoming) {
        const key = R1.tabUrlKey(item.url);
        const found = existing.get(key);
        if (found) {
          if (item.title && item.title !== found.title) { found.title = item.title; updated += 1; }
          if (item.folder && item.folder !== found.folder) { found.folder = item.folder; updated += 1; }
          if (meta[item.id]) S.bookmarks.meta[found.id] = R1.cleanBookmarkMeta({ ...(S.bookmarks.meta[found.id] || {}), ...meta[item.id] });
        } else {
          const id = `bm-${crypto.randomUUID().slice(0, 10)}`;
          list.push({ id, url: item.url, title: item.title || item.url, folder: item.folder || 'Bookmarks Bar', icon: item.icon || '', onHome: Boolean(item.onHome) });
          // Tags, notes and the visit date in the backup belong to the new bookmark.
          if (meta[item.id]) S.bookmarks.meta[id] = R1.cleanBookmarkMeta(meta[item.id]);
          existing.set(key, list[list.length - 1]);
          added += 1;
        }
      }
      ctx.setBookmarks(list);
      ctx.saveBookmarks();
      if (collections && collections.length) {
        for (const raw of collections.slice(0, 30)) {
          const c = R1.cleanCollection(raw);
          if (!S.bookmarks.collections.some((x) => x.name === c.name) && S.bookmarks.collections.length < 30) { c.id = c.id || `col-${Date.now().toString(36)}`; S.bookmarks.collections.push(c); }
        }
      }
      writeBookmarkBackupFile();
      pushActivity(`Imported bookmarks: ${added} new, ${updated} updated`, 'bookmarks');
      ctx.broadcast();
      emit('bookmarks');
      return okObj({ kind, added, updated, total: list.length });
    },
    async bookmarkImportFile() {
      const win = ctx.getWin();
      const res = await dialog.showOpenDialog(win, { title: 'Import bookmarks', properties: ['openFile'], filters: [{ name: 'Bookmarks', extensions: ['json', 'html', 'htm'] }] });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      let text = '';
      try { text = fs.readFileSync(res.filePaths[0], 'utf8'); } catch (err) { return fail(`Could not read the file: ${err.message}`); }
      return methods.bookmarkImportText({ text });
    },
    async bookmarkBackupNow() {
      writeBookmarkBackupFile();
      emit('bookmarks');
      return okObj({ at: Date.now() });
    },
    async bookmarkBackupRestore() {
      let store = null;
      try { store = JSON.parse(fs.readFileSync(BM_BACKUP_FILE, 'utf8')); } catch (_) { store = null; }
      const backup = store && Array.isArray(store.backups) ? store.backups[0] : null;
      if (!backup || !backup.data || !Array.isArray(backup.data.bookmarks)) return fail('There is no SATRINE bookmark backup yet.');
      const before = ctx.getBookmarks() || [];
      ctx.setBookmarks(backup.data.bookmarks.map((b) => ({ ...b, icon: String(b.icon || '').slice(0, 2), onHome: Boolean(b.onHome) })));
      S.bookmarks.meta = R1.cleanBookmarkMetaMap(backup.data.meta);
      ctx.saveBookmarks();
      writeBookmarkBackupFile();
      pushActivity(`Restored bookmarks from the backup of ${new Date(backup.at).toLocaleString()}`, 'bookmarks');
      ctx.broadcast();
      emit('bookmarks');
      return okObj({ restored: ctx.getBookmarks().length, previous: before.length, at: backup.at });
    },

    // ----- Cookie Control -----
    async consentSetGlobal(payload) {
      if (!['ask', 'reject', 'necessary', 'allow'].includes(payload.mode)) return fail('Unknown cookie preference.');
      S.consent.global = payload.mode;
      pushActivity(`Cookie banner preference set to: ${R1.CONSENT_RULES[payload.mode]}`, 'consent');
      emit('consent');
      sendModeToAllTabs();
      return okObj({ global: S.consent.global });
    },
    async consentSetSite(payload) {
      const k = siteKeyFor(payload.host);
      if (!k) return fail('Open a website first.');
      const mode = ['ask', 'reject', 'necessary', 'allow'].includes(payload.mode) ? payload.mode : 'ask';
      const site = ensureSite(k);
      S.sites[k].consent = mode;
      S.sites[k].updatedAt = Date.now();
      emit('consent');
      const tab = tabById(payload.tabId) || tabById(ctx.getActiveTabId());
      if (tab) sendConsentMode(tab);
      return okObj({ host: k, mode });
    },
    async consentScan(payload) {
      const tab = tabById(payload.tabId || ctx.getActiveTabId());
      if (!tab || !tab.wc || tab.wc.isDestroyed() || !isHttpTab(tab) || tab.hibernated) return fail('Open a website tab first.');
      consentDetected.delete(tab.id);
      try { tab.wc.send('adv-consent-scan'); } catch (_) { return fail('The page is not ready. Try again after it loads.'); }
      return okObj({ pending: true });
    },
    async consentApply(payload) {
      const tab = tabById(payload.tabId || ctx.getActiveTabId());
      if (!tab || !tab.wc || tab.wc.isDestroyed() || !isHttpTab(tab) || tab.hibernated) return fail('Open a website tab first.');
      const choice = ['necessary', 'reject', 'accept', 'close'].includes(payload.choice) ? payload.choice : 'necessary';
      const id = `c-${++seq}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => { consentPending.delete(id); resolve(fail('The page did not answer. Nothing changed.')); }, 4000);
        consentPending.set(id, { resolve, timer });
        try { tab.wc.send('adv-consent-apply', { id, choice, manual: true }); } catch (_) { clearTimeout(timer); consentPending.delete(id); resolve(fail('The page is not ready.')); }
      });
    },
    async consentCookies(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('No website selected.');
      const ses = ctx.getNormalSession();
      let cookies = [];
      try { cookies = await ses.cookies.get({ domain: host }); } catch (err) { return fail(`Could not read cookies: ${err.message}`); }
      const split = R1.splitCookies(cookies);
      return okObj({ host, cookies: [...split.auth, ...split.other].map((c) => ({ name: c.name, domain: c.domain, path: c.path, secure: Boolean(c.secure), httpOnly: Boolean(c.httpOnly), session: Boolean(c.session), expirationDate: c.expirationDate || null, auth: R1.isAuthLikeCookie(c) })), authCount: split.auth.length, otherCount: split.other.length });
    },
    async consentClearCookies(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('No website selected.');
      const ses = ctx.getNormalSession();
      let cookies = [];
      try { cookies = await ses.cookies.get({ domain: host }); } catch (err) { return fail(`Could not read cookies: ${err.message}`); }
      const names = Array.isArray(payload.names) && payload.names.length ? new Set(payload.names.map(String)) : null;
      const includeAuth = payload.includeAuth === true;
      let removed = 0;
      for (const c of cookies) {
        if (names && !names.has(c.name)) continue;
        if (!names && !includeAuth && R1.isAuthLikeCookie(c)) continue;
        const dom = String(c.domain || host).replace(/^\./, '');
        const url = `${c.secure ? 'https' : 'http'}://${dom}${c.path || '/'}`;
        try { await ses.cookies.remove(url, c.name); removed += 1; } catch (_) { /* ignore single cookie */ }
      }
      pushActivity(`Removed ${removed} cookie(s) for ${host}`, 'consent');
      emit('consent');
      return okObj({ removed, skippedAuth: names || includeAuth ? 0 : R1.splitCookies(cookies).auth.length });
    },
    async consentClearSiteData(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('No website selected.');
      const ses = ctx.getNormalSession();
      const out = { cookies: 0, storage: false, cache: false };
      try {
        const cookies = await ses.cookies.get({ domain: host });
        for (const c of cookies) {
          if (!payload.includeAuth && R1.isAuthLikeCookie(c)) continue;
          const dom = String(c.domain || host).replace(/^\./, '');
          try { await ses.cookies.remove(`${c.secure ? 'https' : 'http'}://${dom}${c.path || '/'}`, c.name); out.cookies += 1; } catch (_) { /* ignore */ }
        }
      } catch (_) { /* ignore */ }
      if (payload.storage !== false) {
        try { await ses.clearStorageData({ origin: `https://${host}` }); await ses.clearStorageData({ origin: `http://${host}` }); out.storage = true; } catch (_) { out.storage = false; }
      }
      if (payload.cache) { try { await ses.clearCache(); out.cache = true; } catch (_) { out.cache = false; } }
      pushActivity(`Cleared website data for ${host}: ${out.cookies} cookie(s)${out.storage ? ', storage' : ''}${out.cache ? ', cache' : ''}`, 'consent');
      emit('consent');
      return okObj(out);
    },
    async consentHistoryClear() { S.consent.history = []; emit('consent'); return okObj(); },

    // ----- Extension Permissions -----
    async extList() { return okObj({ rows: await extensionRows(), categories: R2.EXT_CATEGORIES, errors: ctx.getExtensionErrors() }); },
    async extSetEnabled(payload) {
      const dir = String(payload.path || '');
      if (!dir) return fail('Unknown extension.');
      const settings = ctx.getSettings();
      if (!(settings.extensionPaths || []).includes(dir)) return fail('This extension is not in your extension list.');
      const enable = payload.enabled === true;
      if (enable) {
        S.extensions.disabled = S.extensions.disabled.filter((p) => p !== dir);
        const res = await ctx.extensions.load(dir, false);
        if (!res.ok) { S.extensions.disabled.push(dir); emit('extensions'); return fail(res.error); }
        pushActivity(`Enabled extension ${res.extension.name}`, 'extensions');
      } else {
        if (!S.extensions.disabled.includes(dir)) S.extensions.disabled.push(dir);
        ctx.extensions.unload(dir);
        pushActivity(`Disabled extension ${path.basename(dir)}`, 'extensions');
      }
      emit('extensions'); ctx.broadcast();
      return okObj({ rows: await extensionRows() });
    },
    async extReload(payload) {
      const dir = String(payload.path || '');
      if (!dir || !(ctx.getSettings().extensionPaths || []).includes(dir)) return fail('This extension is not in your extension list.');
      S.extensions.disabled = S.extensions.disabled.filter((p) => p !== dir);
      ctx.extensions.unload(dir);
      const res = await ctx.extensions.load(dir, false);
      if (!res.ok) return fail(res.error);
      pushActivity(`Reloaded extension ${res.extension.name}`, 'extensions');
      emit('extensions'); ctx.broadcast();
      return okObj({ rows: await extensionRows() });
    },
    async extSetCategory(payload) {
      const dir = String(payload.path || '');
      if (!dir || !(ctx.getSettings().extensionPaths || []).includes(dir)) return fail('Unknown extension.');
      if (R2.EXT_CATEGORIES[payload.category]) S.extensions.categories[dir] = payload.category;
      else delete S.extensions.categories[dir];
      emit('extensions');
      return okObj({ rows: await extensionRows() });
    },
    async extRemove(payload) {
      const dir = String(payload.path || '');
      if (!dir) return fail('Unknown extension.');
      if (payload.confirm !== true) return fail('Removing an extension needs confirmation.');
      S.extensions.disabled = S.extensions.disabled.filter((p) => p !== dir);
      delete S.extensions.categories[dir];
      const res = await ctx.extensions.remove(dir);
      pushActivity(`Removed extension ${path.basename(dir)} from the browser (files were not deleted)`, 'extensions');
      emit('extensions'); ctx.broadcast();
      return okObj({ rows: await extensionRows(), result: res });
    },

    // ----- Interface Architect -----
    async uiSave(payload) {
      const state = R2.cleanUiState(S.ui);
      const active = state.layouts.find((l) => l.id === state.activeLayoutId) || state.layouts[0];
      active.config = R2.cleanUiConfig(payload.config);
      S.ui = state;
      applyUiConfig();
      save();
      emit('ui');
      return okObj({ ui: S.ui });
    },
    async uiSaveLayout(payload) {
      const state = R2.cleanUiState(S.ui);
      const name = cleanText(payload.name, 40);
      if (!name) return fail('Give the layout a name.');
      if (state.layouts.length >= 10) return fail('You can keep up to 10 saved layouts. Delete one first.');
      const id = `lay-${Date.now().toString(36)}`;
      state.layouts.push({ id, name, config: R2.cleanUiConfig(payload.config) });
      state.activeLayoutId = id;
      S.ui = state;
      pushActivity(`Saved interface layout “${name}”`, 'ui');
      emit('ui');
      return okObj({ ui: S.ui, id });
    },
    async uiLoadLayout(payload) {
      const state = R2.cleanUiState(S.ui);
      if (!state.layouts.some((l) => l.id === payload.id)) return fail('That layout does not exist.');
      state.activeLayoutId = payload.id;
      S.ui = state;
      emit('ui');
      return okObj({ ui: S.ui });
    },
    async uiDeleteLayout(payload) {
      const state = R2.cleanUiState(S.ui);
      const target = state.layouts.find((l) => l.id === payload.id);
      if (!target) return fail('That layout does not exist.');
      if (state.layouts.length <= 1) return fail('Keep at least one layout.');
      if (target.id === 'default') return fail('The Default layout cannot be deleted.');
      state.layouts = state.layouts.filter((l) => l.id !== target.id);
      if (state.activeLayoutId === target.id) state.activeLayoutId = state.layouts[0].id;
      S.ui = state;
      emit('ui');
      return okObj({ ui: S.ui });
    },
    async uiRestoreDefault(payload) {
      const state = R2.cleanUiState(S.ui);
      if (payload.all === true) { S.ui = R2.defaultUiState(); }
      else {
        const cfg = R2.defaultUiConfig();
        if (payload.keepTheme) { const cur = R2.activeUiConfig(state); cfg.themePreset = cur.themePreset; cfg.accent = cur.accent; }
        const active = state.layouts.find((l) => l.id === state.activeLayoutId) || state.layouts[0];
        active.config = cfg;
        S.ui = state;
      }
      pushActivity('Interface settings restored to defaults', 'ui');
      emit('ui');
      return okObj({ ui: S.ui });
    },
    async uiExportText() { return okObj({ text: JSON.stringify({ format: 'satrine-ui-export', version: 1, ui: R2.cleanUiState(S.ui) }, null, 2) }); },
    async uiExportFile() {
      const win = ctx.getWin();
      const res = await dialog.showSaveDialog(win, { title: 'Export interface configuration', defaultPath: 'satrine-interface.json', filters: [{ name: 'SATRINE interface configuration', extensions: ['json'] }] });
      if (res.canceled || !res.filePath) return { ok: false, canceled: true };
      try { fs.writeFileSync(res.filePath, JSON.stringify({ format: 'satrine-ui-export', version: 1, ui: R2.cleanUiState(S.ui) }, null, 2), 'utf8'); } catch (err) { return fail(`Could not save: ${err.message}`); }
      return okObj({ path: res.filePath });
    },
    async uiImportText(payload) {
      let src = null;
      try { src = JSON.parse(String(payload.text || '')); } catch (_) { return fail('That file is not valid JSON.'); }
      if (!src || src.format !== 'satrine-ui-export' || !src.ui) return fail('That file is not a SATRINE interface export.');
      const incoming = R2.cleanUiState(src.ui);
      const state = R2.cleanUiState(S.ui);
      const incomingLayout = incoming.layouts.find((l) => l.id === incoming.activeLayoutId) || incoming.layouts[0];
      const config = R2.cleanUiConfig(incomingLayout.config);
      if (payload.asNew === false) state.layouts.find((l) => l.id === state.activeLayoutId).config = config;
      else {
        if (state.layouts.length >= 10) return fail('You can keep up to 10 saved layouts. Delete one first.');
        const id = `lay-${Date.now().toString(36)}`;
        state.layouts.push({ id, name: cleanText(payload.name, 40) || 'Imported layout', config });
        state.activeLayoutId = id;
      }
      S.ui = state;
      pushActivity('Imported interface configuration', 'ui');
      emit('ui');
      return okObj({ ui: S.ui });
    },
    async uiImportFile() {
      const win = ctx.getWin();
      const res = await dialog.showOpenDialog(win, { title: 'Import interface configuration', properties: ['openFile'], filters: [{ name: 'SATRINE interface configuration', extensions: ['json'] }] });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      let text = '';
      try { text = fs.readFileSync(res.filePaths[0], 'utf8'); } catch (err) { return fail(`Could not read: ${err.message}`); }
      return methods.uiImportText({ text });
    },

    // ----- Performance Profiles -----
    async perfSampleNow() { const sample = takeSample(); emit('perf'); return okObj({ sample }); },
    async perfSetPrefs(payload) {
      const prefs = R2.cleanPerfPrefs({ ...S.perf.prefs, ...(payload.prefs || {}) });
      S.perf.prefs = prefs;
      restartPerfTimer();
      emit('perf');
      return okObj({ prefs });
    },
    async perfProfile(payload) {
      const prefs = applyPerfProfile(String(payload.profile || ''), true);
      if (!prefs) return fail('Unknown profile.');
      return okObj({ prefs });
    },
    async perfHibernateBackground(payload) {
      pruneMulti();
      const now = Date.now();
      const prefs = R2.cleanPerfPrefs(S.perf.prefs);
      const candidates = [];
      const paneIds = S.multi.active ? R3.multiPaneIds(S.multi) : [];
      const opts = { activeId: ctx.getActiveTabId(), idleMs: prefs.idleMinutes * 60000, now };
      for (const tab of liveTabs()) {
        if (paneIds.includes(tab.id) || isVisiblePane(tab.id)) continue;
        let audible = false;
        try { audible = Boolean(tab.wc && !tab.wc.isDestroyed() && tab.wc.isCurrentlyAudible()); } catch (_) { audible = false; }
        const info = R2.canHibernate({ ...tab, lastActiveAt: tab.lastActiveAt || tab.createdAt, audible, pinned: tab.pinned }, opts);
        if (info) candidates.push({ id: tab.id, title: tab.title, url: tab.url, idleMinutes: Math.round((now - (tab.lastActiveAt || tab.createdAt)) / 60000) });
      }
      const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : null;
      if (!ids) return okObj({ candidates });
      if (payload.confirm !== true) return fail('Hibernating tabs needs confirmation.');
      let done = 0;
      for (const id of ids) {
        if (id === ctx.getActiveTabId()) continue;
        const tab = tabById(id);
        if (!tab) continue;
        const res = hibernateTab(tab);
        if (res.ok) done += 1;
      }
      if (done) { ctx.broadcast(); emit('perf'); }
      return okObj({ hibernated: done });
    },
    async perfClearHistory() { S.perf.history = []; emit('perf'); return okObj(); },

    // ----- Smart Containers -----
    async containerCreate(payload) {
      if (S.containers.length >= R2.CONTAINER_LIMIT) return fail(`You can keep up to ${R2.CONTAINER_LIMIT} containers. Delete one first.`);
      const cont = R2.cleanContainer({ ...(payload.container || {}), id: '' }, S.containers.map((c) => c.id));
      S.containers.push(cont);
      pushActivity(`Created ${cont.temporary ? 'temporary ' : ''}container “${cont.name}”`, 'containers');
      emit('containers');
      return okObj({ container: cont });
    },
    async containerUpdate(payload) {
      const idx = S.containers.findIndex((c) => c.id === payload.id);
      if (idx < 0) return fail('That container does not exist.');
      const prev = S.containers[idx];
      const merged = R2.cleanContainer({ ...prev, ...(payload.patch || {}), id: prev.id, temporary: payload.patch && payload.patch.temporary !== undefined ? Boolean(payload.patch.temporary) : prev.temporary }, S.containers.filter((c) => c.id !== prev.id).map((c) => c.id));
      merged.createdAt = prev.createdAt;
      S.containers[idx] = merged;
      if (prev.temporary !== merged.temporary) {
        // Switching between saved and temporary starts a new empty session, as the panel says.
        const old = containerSessions.get(prev.id);
        containerSessions.delete(prev.id);
        if (old) {
          try { await old.clearStorageData(); } catch (_) { /* ignore */ }
          try { await old.clearCache(); } catch (_) { /* ignore */ }
        }
        const closing = liveTabs().filter((tab) => tab.containerId === prev.id);
        // Closing the last tab closes the window, so keep one normal tab open first.
        if (closing.length && closing.length === liveTabs().length) await ctx.createTab(NEWTAB_FALLBACK(), { active: false });
        for (const t of closing) await ctx.closeTab(t.id);
      }
      emit('containers');
      return okObj({ container: merged });
    },
    async containerClearData(payload) {
      const cont = containerById(payload.id);
      if (!cont) return fail('That container does not exist.');
      const ses = containerSessions.get(cont.id);
      if (ses) {
        try { await ses.clearStorageData(); } catch (_) { /* ignore */ }
        try { await ses.clearCache(); } catch (_) { /* ignore */ }
        try { await ses.clearAuthCache(); } catch (_) { /* ignore */ }
      }
      pushActivity(`Cleared all data in container “${cont.name}”`, 'containers');
      emit('containers');
      return okObj({ cleared: Boolean(ses) });
    },
    async containerDelete(payload) {
      const cont = containerById(payload.id);
      if (!cont) return fail('That container does not exist.');
      if (payload.confirm !== true) return fail('Deleting a container needs confirmation.');
      const tabsIn = liveTabs().filter((t) => t.containerId === cont.id);
      // Closing the last tab closes the window, so keep one normal tab open first.
      if (tabsIn.length && tabsIn.length === liveTabs().length) await ctx.createTab(NEWTAB_FALLBACK(), { active: false });
      for (const t of tabsIn) await ctx.closeTab(t.id);
      const ses = containerSessions.get(cont.id);
      if (ses) {
        try { await ses.clearStorageData(); } catch (_) { /* ignore */ }
        try { await ses.clearCache(); } catch (_) { /* ignore */ }
        containerSessions.delete(cont.id);
      }
      S.containers = S.containers.filter((c) => c.id !== cont.id);
      pushActivity(`Deleted container “${cont.name}” and its data`, 'containers');
      emit('containers'); ctx.broadcast();
      return okObj({ closedTabs: tabsIn.length });
    },
    async containerOpen(payload) {
      const cont = containerById(payload.id);
      if (!cont) return fail('That container does not exist.');
      const url = /^https?:\/\//i.test(String(payload.url || '')) ? payload.url : NEWTAB_FALLBACK();
      const tab = await ctx.createTab(url, { containerId: cont.id, active: true });
      return tab ? okObj({ tabId: tab.id }) : fail('The tab could not be created.');
    },

    // ----- Universal Display -----
    async displaySet(payload) {
      const cfg = R2.cleanDisplayConfig({ ...S.display, ...(payload.config || {}) });
      if (payload.rule) cfg.rule = R2.cleanDisplayRule({ ...cfg.rule, ...payload.rule });
      S.display = cfg;
      sendDisplayToAll();
      pushActivity('Display settings updated', 'display');
      emit('display');
      return okObj({ display: S.display });
    },
    async displaySetSite(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('Open a website first.');
      if (payload.remove === true) delete S.display.sites[host];
      else S.display.sites[host] = R2.cleanDisplayRule({ ...(S.display.sites[host] || {}), ...(payload.rule || {}), enabled: true });
      sendDisplayToAll();
      emit('display');
      return okObj({ display: S.display });
    },
    async displayExclusion(payload) {
      const host = cleanHost(payload.host);
      if (!host) return fail('Enter a website address.');
      const set = new Set(S.display.exclusions);
      if (payload.remove) set.delete(host); else set.add(host);
      S.display.exclusions = [...set].slice(0, 300);
      sendDisplayToAll();
      emit('display');
      return okObj({ display: S.display });
    },
    async displayResetAll() {
      S.display = R2.cleanDisplayConfig({});
      for (const site of Object.values(S.sites)) { if (site.accessibility) site.accessibility = { dark: 'default', contrast: 'default', textScale: 100 }; }
      sendDisplayToAll();
      pushActivity('All display changes were turned off. Pages look as their authors made them.', 'display');
      emit('display');
      return okObj({ display: S.display });
    },

    // ----- MultiView -----
    async multiSet(payload) {
      const cur = R3.cleanMultiState(S.multi);
      const next = { ...cur };
      if (payload.layout && R3.MULTIVIEW_LAYOUTS[payload.layout]) {
        next.layout = payload.layout;
        const count = R3.MULTIVIEW_LAYOUTS[next.layout].panes;
        const panes = (Array.isArray(payload.panes) ? payload.panes : cur.panes).slice(0, count);
        while (panes.length < count) {
          // Fill an empty pane with the next web tab that is not already shown.
          const free = liveTabs().find((t) => isHttpTab(t) && !t.private && !panes.includes(t.id));
          panes.push(free ? free.id : '');
        }
        next.panes = panes;
      } else if (Array.isArray(payload.panes)) next.panes = payload.panes.map((x) => cleanText(x, 80)).slice(0, 4);
      if (Array.isArray(payload.ratios)) next.ratios = R3.cleanRatios(payload.ratios);
      if (payload.syncScroll !== undefined) next.syncScroll = Boolean(payload.syncScroll);
      if (payload.focusIndex !== undefined) next.focusIndex = Math.max(0, Math.min(3, Number(payload.focusIndex) || 0));
      if (payload.active !== undefined) next.active = Boolean(payload.active);
      if (payload.swap && Array.isArray(payload.swap)) next.panes = R3.swapPanes(next.panes, Number(payload.swap[0]), Number(payload.swap[1]));
      S.multi = R3.cleanMultiState(next);
      if (S.multi.active) {
        // Every pane must hold a real, non-private tab; drop private tabs from panes.
        S.multi.panes = S.multi.panes.map((id) => { const t = tabById(id); return t && !t.private && isHttpTab(t) ? id : ''; });
        const count = R3.MULTIVIEW_LAYOUTS[S.multi.layout].panes;
        for (let i = 0; i < count; i += 1) {
          if (S.multi.panes[i]) continue;
          const free = liveTabs().find((t) => isHttpTab(t) && !t.private && !S.multi.panes.includes(t.id));
          if (free) S.multi.panes[i] = free.id;
        }
        pruneMulti();
        if (!S.multi.panes.some(Boolean)) { S.multi.active = false; }
        else {
          const focusId = S.multi.panes[Math.max(0, Math.min(count - 1, S.multi.focusIndex))] || S.multi.panes.find(Boolean);
          if (focusId && ctx.getActiveTabId() !== focusId) { ctx.setActiveTabId(focusId); }
        }
      }
      if (S.multi.active && typeof ctx.onMultiViewActive === 'function') {
        try { ctx.onMultiViewActive(); } catch (err) { log(`multiview hook error: ${err.message}`); }
      }
      ctx.applyLayout();
      ctx.broadcast();
      emit('multi');
      if (S.multi.active) sendScrollSyncState();
      return okObj({ multi: { ...S.multi, rects: S.multi.active ? multiRects() : [] } });
    },
    async multiSaveLayout(payload) {
      const name = cleanText(payload.name, 50);
      if (!name) return fail('Give the layout a name.');
      const panes = R3.multiPaneIds(S.multi);
      const entries = panes.map((id) => { const t = tabById(id); return t ? { url: t.hibernated ? t.hibernatedUrl : t.url, title: t.title } : null; }).filter(Boolean);
      if (entries.length < 1) return fail('Open at least one page in MultiView first.');
      const saved = R3.cleanMultiState(S.multi).savedLayouts;
      if (saved.length >= 20) return fail('You can keep up to 20 saved MultiView layouts.');
      const id = `mv-${Date.now().toString(36)}`;
      const layout = { id, name, layout: S.multi.layout, entries, ratios: S.multi.ratios };
      S.multi.savedLayouts = [{ id, name: cleanText(name, 50), layout: layout.layout, entries, ratios: R3.cleanRatios(S.multi.ratios) }, ...saved.filter((x) => x.id !== id)].slice(0, 20);
      pushActivity(`Saved MultiView layout “${name}”`, 'multiview');
      emit('multi');
      return okObj({ id, multi: { ...S.multi, rects: S.multi.active ? multiRects() : [] } });
    },
    async multiRestoreLayout(payload) {
      const saved = R3.cleanMultiState(S.multi).savedLayouts.find((x) => x.id === payload.id);
      if (!saved) return fail('That MultiView layout does not exist.');
      const panes = [];
      for (const entry of saved.entries.slice(0, R3.MULTIVIEW_LAYOUTS[saved.layout].panes)) {
        let tab = liveTabs().find((t) => isHttpTab(t) && !t.private && R1.tabUrlKey(t.hibernated ? t.hibernatedUrl : t.url) === R1.tabUrlKey(entry.url));
        if (!tab) tab = await ctx.createTab(entry.url, { active: false });
        panes.push(tab ? tab.id : '');
      }
      return methods.multiSet({ layout: saved.layout, panes, ratios: saved.ratios, active: true, focusIndex: 0 });
    },
    async multiDeleteLayout(payload) {
      S.multi.savedLayouts = R3.cleanMultiState(S.multi).savedLayouts.filter((x) => x.id !== payload.id);
      emit('multi');
      return okObj({ multi: { ...S.multi, rects: S.multi.active ? multiRects() : [] } });
    },
    async multiOpenInPane(payload) {
      const idx = Math.max(0, Math.min(3, Number(payload.index) || 0));
      const url = payload.url ? String(payload.url) : (payload.tabId && tabById(payload.tabId) ? (tabById(payload.tabId).hibernated ? tabById(payload.tabId).hibernatedUrl : tabById(payload.tabId).url) : '');
      if (!/^https?:\/\//i.test(url)) return fail('Choose a web tab or address.');
      const panes = R3.multiPaneIds(S.multi);
      panes[idx] = payload.tabId || '';
      if (!payload.tabId) {
        const tab = await ctx.createTab(url, { active: false });
        if (!tab) return fail('The tab could not be created.');
        panes[idx] = tab.id;
      }
      return methods.multiSet({ panes });
    },

    // ----- Session Vault -----
    async sessionSaveCurrent(payload) {
      return methods.sessionSave(payload);
    },
    async sessionSave(payload) {
      let tabs = Array.isArray(payload.tabs) && payload.tabs.length ? payload.tabs.map((t) => R3.cleanSessionTab(t)).filter(Boolean) : currentWindowTabs();
      if (!tabs.length) return fail('There are no web tabs to save.');
      const item = R3.cleanSessionItem({ name: payload.name, description: payload.description, folderId: payload.folderId, tabs }, S.sessions.items.map((s) => s.id));
      item.folderId = S.sessions.folders.some((f) => f.id === item.folderId) ? item.folderId : '';
      S.sessions.items.unshift(item);
      S.sessions.items = S.sessions.items.slice(0, 100);
      writeSessionBackup('saved');
      pushActivity(`Saved session “${item.name}” (${item.tabs.length} tabs)`, 'sessions');
      emit('sessions');
      return okObj({ id: item.id, item });
    },
    async sessionUpdate(payload) {
      const item = S.sessions.items.find((s) => s.id === payload.id);
      if (!item) return fail('That saved session does not exist.');
      if (payload.name !== undefined) item.name = cleanText(payload.name, 80) || item.name;
      if (payload.description !== undefined) item.description = cleanText(payload.description, 400);
      if (payload.folderId !== undefined) item.folderId = S.sessions.folders.some((f) => f.id === payload.folderId) ? payload.folderId : '';
      item.updatedAt = Date.now();
      emit('sessions');
      return okObj({ item });
    },
    async sessionDelete(payload) {
      const item = S.sessions.items.find((s) => s.id === payload.id);
      if (!item) return fail('That saved session does not exist.');
      if (payload.confirm !== true) return fail('Deleting a saved session needs confirmation.');
      writeSessionBackup('before-delete');
      S.sessions.items = S.sessions.items.filter((s) => s.id !== payload.id);
      pushActivity(`Deleted saved session “${item.name}”`, 'sessions');
      emit('sessions');
      return okObj();
    },
    async sessionFolderAdd(payload) {
      const name = cleanText(payload.name, 50);
      if (!name) return fail('Give the folder a name.');
      if (S.sessions.folders.length >= 60) return fail('You can keep up to 60 folders.');
      const folder = R3.cleanSessionFolder({ name }, S.sessions.folders.map((f) => f.id));
      S.sessions.folders.push(folder);
      emit('sessions');
      return okObj({ folder });
    },
    async sessionFolderDelete(payload) {
      if (!S.sessions.folders.some((f) => f.id === payload.id)) return fail('That folder does not exist.');
      S.sessions.folders = S.sessions.folders.filter((f) => f.id !== payload.id);
      for (const item of S.sessions.items) if (item.folderId === payload.id) item.folderId = '';
      emit('sessions');
      return okObj();
    },
    async sessionRestore(payload) {
      const item = S.sessions.items.find((s) => s.id === payload.id);
      if (!item) return fail('That saved session does not exist.');
      let tabs = item.tabs;
      if (Array.isArray(payload.indexes)) {
        const set = new Set(payload.indexes.map(Number));
        tabs = tabs.filter((_t, i) => set.has(i));
      } else if (Array.isArray(payload.windows)) {
        const set = new Set(payload.windows.map(Number));
        tabs = tabs.filter((t) => set.has(Number(t.windowIndex) || 0));
      }
      if (!tabs.length) return fail('Choose at least one tab to restore.');
      let opened = 0;
      let first = true;
      for (const t of tabs.slice(0, 60)) {
        if (!/^https?:\/\//i.test(t.url)) continue;
        const tab = await ctx.createTab(t.url, { active: first, pinned: Boolean(t.pinned) });
        if (tab) { opened += 1; first = false; }
      }
      pushActivity(`Restored ${opened} tab(s) from “${item.name}”`, 'sessions');
      return okObj({ opened, total: tabs.length });
    },
    async sessionExportText(payload) {
      let items = S.sessions.items;
      if (payload && Array.isArray(payload.ids) && payload.ids.length) items = items.filter((s) => payload.ids.includes(s.id));
      if (!items.length) return fail('There are no saved sessions to export.');
      const data = R3.sanitizeSessionExport(items);
      const folders = new Map(S.sessions.folders.map((f) => [f.id, f.name]));
      for (let i = 0; i < items.length; i += 1) data.sessions[i].folder = folders.get(items[i].folderId) || '';
      return okObj({ text: JSON.stringify(data, null, 2), count: data.sessions.length, warning: data.warning });
    },
    async sessionExportFile(payload) {
      const res = await methods.sessionExportText(payload);
      if (!res.ok) return res;
      const win = ctx.getWin();
      const dlg = await dialog.showSaveDialog(win, { title: 'Export saved sessions', defaultPath: 'satrine-sessions-export.json', filters: [{ name: 'SATRINE session export', extensions: ['json'] }] });
      if (dlg.canceled || !dlg.filePath) return { ok: false, canceled: true };
      try { fs.writeFileSync(dlg.filePath, res.text, 'utf8'); } catch (err) { return fail(`Could not save: ${err.message}`); }
      pushActivity(`Exported ${res.count} session(s) to a file`, 'sessions');
      return okObj({ path: dlg.filePath, count: res.count, warning: res.warning });
    },
    async sessionImportText(payload) {
      const parsed = R3.parseSessionImport(String(payload.text || ''));
      if (!parsed.ok) return fail(parsed.error);
      let added = 0;
      const folderByName = new Map(S.sessions.folders.map((f) => [f.name.toLowerCase(), f.id]));
      for (const imported of parsed.sessions) {
        if (S.sessions.items.length >= 100) break;
        const { folder: importedFolder, ...item } = imported;
        const fname = cleanText(importedFolder, 50);
        if (fname) {
          if (!folderByName.has(fname.toLowerCase()) && S.sessions.folders.length < 60) {
            const f = R3.cleanSessionFolder({ name: fname }, S.sessions.folders.map((x) => x.id));
            S.sessions.folders.push(f);
            folderByName.set(fname.toLowerCase(), f.id);
          }
          if (folderByName.has(fname.toLowerCase())) item.folderId = folderByName.get(fname.toLowerCase());
        }
        S.sessions.items.unshift(item);
        added += 1;
      }
      if (!added) return fail('Those sessions could not be added. The vault may be full.');
      writeSessionBackup('imported');
      pushActivity(`Imported ${added} saved session(s)`, 'sessions');
      emit('sessions');
      return okObj({ added, warning: parsed.warning });
    },
    async sessionImportFile() {
      const win = ctx.getWin();
      const res = await dialog.showOpenDialog(win, { title: 'Import saved sessions', properties: ['openFile'], filters: [{ name: 'SATRINE session export', extensions: ['json'] }] });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      let text = '';
      try { text = fs.readFileSync(res.filePaths[0], 'utf8'); } catch (err) { return fail(`Could not read: ${err.message}`); }
      return methods.sessionImportText({ text });
    },
    async sessionRestoreClosed(payload) {
      const w = S.sessions.closedWindows.find((x) => x.id === payload.id);
      if (!w) return fail('That closed window is not in the list.');
      let tabs = w.tabs;
      if (Array.isArray(payload.indexes)) { const set = new Set(payload.indexes.map(Number)); tabs = tabs.filter((_t, i) => set.has(i)); }
      let opened = 0;
      let first = true;
      for (const t of tabs.slice(0, 60)) {
        if (!/^https?:\/\//i.test(t.url)) continue;
        const tab = await ctx.createTab(t.url, { active: first, pinned: Boolean(t.pinned) });
        if (tab) { opened += 1; first = false; }
      }
      return okObj({ opened });
    },
    async sessionClosedDelete(payload) {
      S.sessions.closedWindows = S.sessions.closedWindows.filter((x) => x.id !== payload.id);
      emit('sessions');
      return okObj();
    },
    async sessionBackupNow() { writeSessionBackup('manual'); emit('sessions'); return okObj({ backups: sessionBackupsList() }); },
    async sessionRestoreBackup(payload) {
      let store = null;
      try { store = JSON.parse(fs.readFileSync(SESSION_BACKUP_FILE, 'utf8')); } catch (_) { store = null; }
      const backup = store && Array.isArray(store.backups) ? store.backups[Number(payload.index) || 0] : null;
      if (!backup || !Array.isArray(backup.sessions)) return fail('That backup does not exist.');
      if (payload.confirm !== true) return fail('Restoring a backup replaces the current saved sessions. Confirm first.');
      writeSessionBackup('before-restore');
      const ids = [];
      const folders = (Array.isArray(backup.folders) ? backup.folders : []).map((f) => R3.cleanSessionFolder(f, []));
      S.sessions.folders = folders;
      S.sessions.items = backup.sessions.map((s) => { const c = R3.cleanSessionItem(s, ids); ids.push(c.id); c.folderId = folders.some((f) => f.id === c.folderId) ? c.folderId : ''; return c; });
      pushActivity(`Restored ${S.sessions.items.length} session(s) from a local backup`, 'sessions');
      emit('sessions');
      return okObj({ sessions: S.sessions.items.length });
    },

    // ----- Quick Commands -----
    async commandsSave(payload) {
      if (payload.aliases !== undefined) S.commands.aliases = R3.cleanAliases(payload.aliases);
      if (payload.custom !== undefined) S.commands.custom = R3.cleanCustomCommands(payload.custom);
      if (payload.recent !== undefined) S.commands.recent = R3.cleanRecentCommands(payload.recent);
      emit('commands');
      return okObj({ commands: S.commands });
    },
    async commandsRecent(payload) {
      S.commands.recent = R3.pushRecentCommand(S.commands.recent, payload.id);
      save();
      return okObj({ recent: S.commands.recent });
    },

    // ----- Center -----
    async centerSet(payload) {
      if (Array.isArray(payload.favorites)) S.center.favorites = payload.favorites.map((x) => cleanText(x, 40)).filter(Boolean).slice(0, 20);
      if (Array.isArray(payload.hidden)) S.center.hidden = payload.hidden.map((x) => cleanText(x, 40)).filter(Boolean).slice(0, 40);
      emit('center');
      return okObj({ center: S.center });
    },

    // ----- Media Studio -----
    async mediaState() { return okObj({ sessions: mediaList(), prefs: S.media.prefs, floatOpen: Boolean(floatWin && !floatWin.isDestroyed()) }); },
    async mediaCmd(payload) { return mediaCommand(payload); },
    async mediaPrefsSet(payload) {
      S.media.prefs = R3.cleanMediaPrefs({ ...S.media.prefs, ...(payload.prefs || {}) });
      if (floatWin && !floatWin.isDestroyed()) floatWin.setAlwaysOnTop(S.media.prefs.keepFloatingOnTop);
      emit('media');
      return okObj({ prefs: S.media.prefs });
    },
    async mediaFloatOpen() { const res = openFloatWindow(); emit('media'); return res; },
    async mediaFloatClose() { closeFloatWindow(); emit('media'); return okObj(); },
    async mediaReturnTab(payload) {
      const tab = tabById(payload.tabId);
      if (!tab) return fail('The original media tab was closed.');
      if (tab.hibernated) wakeTab(tab);
      ctx.activateTab(tab.id);
      pushActivity(`Returned to the tab playing “${cleanText(tab.title, 40)}”`, 'media');
      return okObj();
    },
    async pageScroll(payload) {
      const tab = tabById(payload.tabId || ctx.getActiveTabId());
      if (!tab || !tab.wc || tab.wc.isDestroyed() || tab.hibernated) return fail('Open a website tab first.');
      const bottom = payload.to === 'bottom';
      try {
        await tab.wc.executeJavaScript(bottom ? 'window.scrollTo(0, Math.max(document.documentElement ? document.documentElement.scrollHeight : 0, document.body ? document.body.scrollHeight : 0)); true' : 'window.scrollTo(0, 0); true', true);
        return okObj({ to: bottom ? 'bottom' : 'top' });
      } catch (_) { return fail('The page did not accept the scroll command.'); }
    },

    // ----- Connection Inspector -----
    async connReport(payload) {
      const tab = tabById(payload.tabId || ctx.getActiveTabId());
      if (!tab || !isHttpTab(tab)) return fail('Open a website tab first.');
      const url = tab.hibernated ? tab.hibernatedUrl : tab.url;
      const host = hostFromUrl(url);
      const https = /^https:/i.test(url);
      let extra = {};
      if (https) {
        const probe = await tlsProbe(host, 443);
        if (probe.ok) extra = { tls: probe.tls, certificate: probe.certificate };
        else extra.probeError = probe.error;
      }
      extra.dns = await dnsLookup(host);
      const report = buildReportForTab(tab, extra);
      report.requestNote = reqLog.has(tab.id) ? '' : 'No requests were recorded for this tab yet. Reload the page, then run the report again.';
      report.probeError = extra.probeError || '';
      report.probeNote = 'TLS and DNS are checked directly from this computer, not through the active Tor or VPN route.';
      report.requestsShown = (reqLog.get(tab.id) ? reqLog.get(tab.id).entries.length : 0);
      report.text = R3.reportToText(report);
      return okObj({ report, tabId: tab.id });
    },
    async connExport(payload) {
      const res = await methods.connReport(payload);
      if (!res.ok) return res;
      const win = ctx.getWin();
      const format = payload.format === 'txt' ? 'txt' : 'json';
      const base = R3.reportFileName(res.report.page.host).replace(/\.json$/, format === 'txt' ? '.txt' : '.json');
      const dlg = await dialog.showSaveDialog(win, { title: 'Export connection report', defaultPath: base, filters: format === 'txt' ? [{ name: 'Text report', extensions: ['txt'] }] : [{ name: 'Connection report (JSON)', extensions: ['json'] }] });
      if (dlg.canceled || !dlg.filePath) return { ok: false, canceled: true };
      try { fs.writeFileSync(dlg.filePath, format === 'txt' ? res.report.text : JSON.stringify(res.report, null, 2), 'utf8'); } catch (err) { return fail(`Could not save the report: ${err.message}`); }
      pushActivity(`Exported a connection report for ${res.report.page.host}`, 'network');
      return okObj({ path: dlg.filePath, format });
    },
  };
  function NEWTAB_FALLBACK() { return ctx.newtabUrl || 'about:blank'; }
  function sendModeToAllTabs() { for (const tab of liveTabs()) sendConsentMode(tab); }
  function sendScrollSyncState() {
    const on = Boolean(S.multi.active && S.multi.syncScroll);
    const paneIds = new Set(R3.multiPaneIds(S.multi));
    for (const tab of liveTabs()) {
      if (!tab.wc || tab.wc.isDestroyed() || !paneIds.has(tab.id)) continue;
      try { tab.wc.send('adv-scroll-sync', { on, group: 'multi' }); } catch (_) { /* ignore */ }
    }
  }

  // ---------------------------------------------------------------------
  // IPC and events
  // ---------------------------------------------------------------------
  async function call(method, payload) {
    try {
      if (!Object.prototype.hasOwnProperty.call(methods, method) || typeof methods[method] !== 'function') return fail('Unknown advanced action.');
      return await methods[method](payload && typeof payload === 'object' ? payload : {});
    } catch (err) {
      log(`action ${method} failed: ${err.stack || err.message}`);
      return fail(err.message || 'The action failed.');
    }
  }

  function wire() {
    ipcMain.handle('adv:call', async (event, method, payload) => {
      if (!ctx.isTrustedSender(event)) return fail('Not allowed.');
      return call(String(method || ''), payload || {});
    });
    ipcMain.on('adv:consent-detected', (event, payload) => { if (isTabSender(event)) onConsentDetected(event.sender, payload); });
    ipcMain.on('adv:consent-result', (event, payload) => { if (isTabSender(event)) onConsentResult(event.sender, payload); });
    ipcMain.on('adv:media-state', (event, payload) => { if (isTabSender(event)) onMediaState(event.sender, payload); });
    // Right-button drags in web pages: the tab preload sends start/end/cancel, and the browser
    // UI runs the gesture action with its gesture map (app/advanced.js).
    ipcMain.on('adv:gesture', (event, payload) => {
      if (!isTabSender(event) || !gestureModeEnabled()) return;
      const tab = tabByWc(event.sender);
      if (!tab) return;
      const data = payload && typeof payload === 'object' ? payload : {};
      const phase = data.phase === 'end' ? 'end' : data.phase === 'cancel' ? 'cancel' : 'start';
      const x = Math.round(Number(data.x) || 0);
      const y = Math.round(Number(data.y) || 0);
      try { ctx.sendCommand('adv-gesture', { phase, x, y, tabId: tab.id }); } catch (_) { /* ignore */ }
    });
    ipcMain.on('adv-scroll-msg', (event, payload) => {
      if (!isTabSender(event) || !S.multi.active || !S.multi.syncScroll) return;
      const from = tabByWc(event.sender);
      if (!from) return;
      const panes = R3.multiPaneIds(S.multi);
      if (!panes.includes(from.id)) return;
      const ratio = Math.max(0, Math.min(1, Number(payload && payload.ratio) || 0));
      for (const id of panes) {
        if (id === from.id) continue;
        const t = tabById(id);
        if (t && t.wc && !t.wc.isDestroyed() && !t.hibernated) { try { t.wc.send('adv-scroll-apply', { ratio }); } catch (_) { /* ignore */ } }
      }
    });
    ipcMain.on('adv:float-cmd', (event, payload) => {
      if (!floatWin || floatWin.isDestroyed() || event.sender !== floatWin.webContents) return;
      const data = payload && typeof payload === 'object' ? payload : {};
      const action = String(data.action || '');
      if (action === 'close') { closeFloatWindow(); return; }
      if (action === 'state') { updateFloatWindow(); return; }
      if (action === 'return') {
        const t = tabById(data.tabId);
        if (t) {
          if (t.hibernated) wakeTab(t);
          ctx.activateTab(t.id);
          const w = ctx.getWin();
          if (w && !w.isDestroyed()) { try { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } catch (_) { /* ignore */ } }
        }
        return;
      }
      if (data.tabId) mediaCommand({ tabId: data.tabId, action, value: data.value }).then((res) => {
        if (!res.ok && res.error) { try { event.sender.send('adv:float-note', { error: res.error }); } catch (_) { /* ignore */ } }
        updateFloatWindow();
      }).catch(() => {});
    });
  }

  // ---------------------------------------------------------------------
  // Timer loop for idle hibernation (low resource profile) + backups
  // ---------------------------------------------------------------------
  function maintain() {
    try {
      const prefs = R2.cleanPerfPrefs(S.perf.prefs);
      if (prefs.autoHibernate) {
        const ids = hibernateCandidates().filter((id) => id !== ctx.getActiveTabId() && !isVisiblePane(id));
        let done = 0;
        for (const id of ids.slice(0, 3)) { const tab = tabById(id); if (tab && hibernateTab(tab).ok) done += 1; }
        if (done) { ctx.broadcast(); emit('perf'); }
      }
      pruneMulti();
    } catch (err) { log(`maintenance error: ${err.message}`); }
  }

  function extensionDisabledInit() {
    for (const p of S.extensions.disabled) disabledExtCache.add(p);
  }

  const api = {
    init() {
      load();
      extensionDisabledInit();
      wire();
      restartPerfTimer();
      if (maintainTimer) clearInterval(maintainTimer);
      maintainTimer = setInterval(maintain, 60000);
      // First sample after startup settles.
      setTimeout(() => { try { takeSample(); } catch (_) { /* ignore */ } }, 4000);
      // Automatic local backup of saved sessions once per day after start.
      setTimeout(() => {
        try {
          const backups = sessionBackupsList();
          if (S.sessions.items.length && (!backups.length || Date.now() - backups[0].at > 86400000)) writeSessionBackup('daily');
        } catch (_) { /* ignore */ }
      }, 15000);
      ipcMain.on('adv:float-window', () => { /* reserved */ });
      pushActivity('Advanced Mode services started', 'system');
    },
    shutdown() {
      disposed = true;
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      if (perfTimer) { clearInterval(perfTimer); perfTimer = null; }
      if (maintainTimer) { clearInterval(maintainTimer); maintainTimer = null; }
      if (floatBoundsTimer) { clearTimeout(floatBoundsTimer); floatBoundsTimer = null; }
      try { saveClosedWindowSnapshot(); } catch (_) { /* ignore */ }
      try { closeFloatWindow(); } catch (_) { /* ignore */ }
      saveNow();
    },
    call,
    trackerDecision,
    noteTrackerVerdict,
    httpsOnlyOverride,
    onBeforeSendHeaders,
    onWillDownload,
    decidePermission,
    setupContainerSession,
    onRequestCompleted,
    onRequestError,
    onRequestRedirect,
    resetRequestLog,
    attachTab,
    applyLayout,
    hibernateTab,
    wakeTab,
    pruneMulti,
    multiRects,
    multiPaneIds() { return S.multi.active ? R3.multiPaneIds(S.multi) : []; },
    isMultiViewActive,
    stopMultiView,
    popupBlocked,
    sessions: containerSessionsList,
    containerSession,
    containerById,
    isExtensionDisabled,
    filterTabMenu,
    extensionRows,
    pushActivity,
    onTabActivated(tab) {
      if (tab) tab.lastActiveAt = Date.now();
      if (tab && tab.hibernated) wakeTab(tab);
      consentDetected.delete(tab ? tab.id : '');
      if (S.multi.active) {
        const idx = R3.multiPaneIds(S.multi).indexOf(tab ? tab.id : '');
        if (idx >= 0) S.multi.focusIndex = idx;
      }
      save();
    },
    onBeforeQuit() { try { saveClosedWindowSnapshot(); } catch (_) { /* ignore */ } },
    sendScrollSyncState,
    sendDisplayToAll,
    sendGestureModeToAllTabs,
    displayRuleFor,
    getInternals() { return { S, reqLog, mediaInfo }; },
  };

  function filterTabMenu(template) {
    const map = {
      'New Tab': 'new-tab', 'New Private Tab': 'new-private', 'Reload': 'reload', 'Duplicate Tab': 'duplicate', 'Pin Tab': 'pin', 'Unpin Tab': 'pin',
      'Remove from Group': 'group', 'Add Tab to Group': 'group', 'New Group…': 'group', 'Hibernate Tab': 'hibernate', 'Reopen Closed Tab': 'reopen',
      'Close Tab': 'close', 'Close Other Tabs': 'close-others', 'Close Tabs to the Right': 'close-right',
    };
    const cfg = R2.activeUiConfig(S.ui);
    const hidden = new Set(cfg.tabMenuHidden || []);
    const out = [];
    for (const item of Array.isArray(template) ? template : []) {
      if (!item || typeof item !== 'object') continue;
      if (item.type === 'separator') { out.push(item); continue; }
      const id = item.id || map[String(item.label || '')] || '';
      if (id && hidden.has(id) && !['new-tab', 'close', 'reopen'].includes(id)) continue;
      out.push({ ...item, id: id || undefined });
    }
    // Remove duplicate separators created by hidden items.
    const cleaned = [];
    for (const item of out) {
      if (item.type === 'separator' && (!cleaned.length || cleaned[cleaned.length - 1].type === 'separator')) continue;
      cleaned.push(item);
    }
    while (cleaned.length && cleaned[cleaned.length - 1].type === 'separator') cleaned.pop();
    return cleaned;
  }

  return api;
}

module.exports = { createAdvanced };
