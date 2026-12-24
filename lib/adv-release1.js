'use strict';

/*
 * SATRINE Advanced Mode - Release 1 helpers (pure logic, shared by main.js and the unit tests).
 * Covering: 01 Site Control Center, 02 Tracker Intelligence, 03 Tab Command,
 * 04 Bookmark Intelligence, 05 Cookie Control.
 * Nothing in this file sends data anywhere or touches the network.
 */

const { TRACKER_DOMAINS } = require('./url-utils');

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanHost(value) {
  let raw = String(value == null ? '' : value).trim().toLowerCase();
  raw = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').split(/[/?#]/)[0];
  raw = raw.replace(/^\[|\]$/g, '').replace(/:\d+$/, '');
  try { raw = new URL(`http://${raw}`).hostname.toLowerCase(); } catch (_) { return ''; }
  raw = raw.replace(/^www\./, '').replace(/\.$/, '');
  if (!raw || raw.length > 253 || !/^[a-z0-9.-]+$/.test(raw) || raw.startsWith('.') || raw.includes('..')) return '';
  return raw;
}

function hostFromUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (!/^https?:$/.test(u.protocol)) return '';
    return cleanHost(u.hostname);
  } catch (_) { return ''; }
}

/** True when two hosts share the same site. Uses a small public-suffix list for common cases. */
const TWO_PART_SUFFIXES = new Set(['co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.au', 'net.au', 'org.au', 'co.jp', 'ne.jp', 'or.jp', 'com.br', 'com.cn', 'com.mx', 'com.tr', 'co.in', 'co.nz', 'co.za', 'com.sg', 'co.kr', 'com.hk', 'com.tw']);
function siteOfHost(host) {
  const h = cleanHost(host);
  if (!h) return '';
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const lastTwo = parts.slice(-2).join('.');
  if (TWO_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) return parts.slice(-3).join('.');
  return lastTwo;
}
function isThirdParty(pageHost, requestHost) {
  const a = siteOfHost(pageHost);
  const b = siteOfHost(requestHost);
  return Boolean(a && b && a !== b);
}

// ---------------------------------------------------------------------------
// 01 - Site Control Center
// ---------------------------------------------------------------------------
const SITE_PERMISSION_KEYS = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard', 'screen', 'midi', 'downloads', 'other'];
const SITE_PERMISSION_LABELS = {
  camera: 'Camera', microphone: 'Microphone', geolocation: 'Location', notifications: 'Notifications',
  clipboard: 'Clipboard', screen: 'Screen sharing', midi: 'Music devices', downloads: 'Automatic downloads', other: 'Other permissions',
};
const SITE_PRESETS = {
  trusted: { label: 'Trusted', description: 'Allow camera, microphone, location, notifications, clipboard and automatic downloads for this website.', allow: ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard', 'midi', 'downloads', 'other'] },
  standard: { label: 'Standard', description: 'Use your Permission Guardian rules. A permission stays blocked until you allow it.' },
  restricted: { label: 'Restricted', description: 'Block camera, microphone, location, notifications, clipboard and every other permission.', allow: [] },
  custom: { label: 'Custom', description: 'Use the per-permission switches below. Screen sharing is always asked again.' },
};
const SITE_PRESET_KEYS = Object.keys(SITE_PRESETS);

function normalizeSitePreset(value) {
  return SITE_PRESET_KEYS.includes(value) ? value : 'standard';
}

/** Clean one website record. Unknown fields are dropped so saved data stays small and safe. */
function cleanSiteRule(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const perms = {};
  if (src.permissions && typeof src.permissions === 'object') {
    for (const key of SITE_PERMISSION_KEYS) {
      const v = src.permissions[key];
      if (v === 'allow' || v === 'block') perms[key] = v;
    }
  }
  const out = {
    preset: normalizeSitePreset(src.preset),
    permissions: perms,
    trackerOff: Boolean(src.trackerOff),
    trackerAllow: cleanDomainList(src.trackerAllow),
    consent: ['ask', 'reject', 'necessary', 'allow'].includes(src.consent) ? src.consent : 'ask',
    autoDownload: src.autoDownload === true ? true : (src.autoDownload === false ? false : 'ask'),
    httpsOnly: Boolean(src.httpsOnly),
    notes: cleanText(src.notes, 300),
    updatedAt: Number(src.updatedAt) || 0,
  };
  return out;
}

function cleanSiteMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [host, value] of Object.entries(raw).slice(0, 1000)) {
    const key = cleanHost(host);
    if (!key) continue;
    out[key] = cleanSiteRule(value);
  }
  return out;
}

/** Decide one permission for a website. Returns "allow", "block" or "ask". */
function evaluateSitePermission({ preset = 'standard', permissions = {}, guardianRules = {} } = {}, key) {
  if (!SITE_PERMISSION_KEYS.includes(key)) return 'block';
  if (key === 'screen') return 'ask';
  if (preset === 'trusted') return 'allow';
  if (preset === 'restricted') return 'block';
  if (preset === 'custom') return permissions[key] === 'allow' ? 'allow' : 'block';
  const rule = guardianRules[key];
  if (rule === 'allow') return 'allow';
  return 'block';
}

/** Preset-level switches shown in the dashboard (custom permissions override the preset). */
function effectivePermissionMap(rule, guardianRules = {}) {
  const src = rule || {};
  const preset = normalizeSitePreset(src.preset);
  const map = {};
  for (const key of SITE_PERMISSION_KEYS) {
    let value = evaluateSitePermission({ preset, permissions: src.permissions || {}, guardianRules }, key);
    if (preset === 'custom' && (src.permissions || {})[key]) value = src.permissions[key] === 'allow' ? 'allow' : 'block';
    map[key] = value;
  }
  return map;
}

function searchSites(sites, query) {
  const q = cleanText(query, 100).toLowerCase();
  const rows = Object.entries(sites || {}).map(([host, rule]) => ({
    host,
    preset: normalizeSitePreset((rule || {}).preset),
    trackerOff: Boolean((rule || {}).trackerOff),
    consent: (rule || {}).consent || 'ask',
    updatedAt: Number((rule || {}).updatedAt) || 0,
  }));
  rows.sort((a, b) => (b.updatedAt - a.updatedAt) || a.host.localeCompare(b.host));
  if (!q) return rows;
  return rows.filter((row) => row.host.includes(q) || SITE_PRESETS[row.preset].label.toLowerCase().includes(q));
}

const PERMISSION_HISTORY_LIMIT = 300;
function pushPermissionHistory(list, entry) {
  const raw = entry && typeof entry === 'object' ? entry : {};
  const decision = ['allowed', 'blocked', 'asked'].includes(raw.decision) ? raw.decision : (raw.decision === 'allow' ? 'allowed' : 'blocked');
  const permission = cleanText(raw.permission, 40) || 'other';
  const item = {
    at: Number(raw.at) || Date.now(),
    host: cleanHost(raw.host),
    permission,
    label: cleanText(raw.label, 60) || permission,
    decision,
    source: cleanText(raw.source, 60) || 'Site rule',
  };
  const next = Array.isArray(list) ? list.slice(0, PERMISSION_HISTORY_LIMIT - 1) : [];
  next.unshift(item);
  return next;
}

// ---------------------------------------------------------------------------
// 02 - Tracker Intelligence
// ---------------------------------------------------------------------------
const TRACKER_CATEGORIES = {
  advertising: { label: 'Advertising', help: 'Ad networks and ad measurement services.' },
  analytics: { label: 'Analytics', help: 'Visit counters and product analytics services.' },
  social: { label: 'Social media', help: 'Social network buttons, pixels and share trackers.' },
  other: { label: 'Other tracking', help: 'Other known tracking services.' },
};

function trackerCategory(domain) {
  const d = String(domain || '').toLowerCase();
  if (/analytics|segment|mixpanel|amplitude|heap\.io|hotjar|fullstory|clarity\.ms|mouseflow|inspectlet|nr-data|branch\.io|appsflyer|adjust\.com|kochava|onesignal|pushwoosh|top-fwz1|mc\.yandex|scorecardresearch|comscore|quantserve|quantcount|yieldmo/.test(d)) return 'analytics';
  if (/doubleclick|googlesyndication|googleadservices|adservice|ads\.|adsrvr|adnxs|rubiconproject|pubmatic|openx|casalemedia|advertising\.com|criteo|taboola|outbrain|amazon-adsystem|bat\.bing|ads-twitter|snapchat|pinterest\.com\/ct|ct\.pinterest|an\.facebook/.test(d)) return 'advertising';
  if (/facebook|analytics\.tiktok|ads\.tiktok|analytics\.twitter|linkedin|snap\.licdn|sc-static/.test(d)) return 'social';
  return 'other';
}

const DOMAIN_RULE_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(\/[a-z0-9._~\-/]*)?$/i;
function cleanDomainList(list) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    let value = String(item == null ? '' : item).trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^www\./, '').split(/[?#]/)[0].replace(/\/+$/, '');
    if (!value || value.length > 200 || !DOMAIN_RULE_RE.test(value)) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= 400) break;
  }
  return out;
}

function hostMatchesDomain(host, entry) {
  const domain = String(entry || '').split('/')[0];
  return host === domain || host.endsWith(`.${domain}`);
}

function matchDomainList(host, url, list) {
  const h = String(host || '').toLowerCase();
  const path = (() => { try { return new URL(url).pathname.toLowerCase(); } catch (_) { return '/'; } })();
  for (const entry of Array.isArray(list) ? list : []) {
    const [d, p] = String(entry).split('/');
    if (!hostMatchesDomain(h, d)) continue;
    if (!p) return entry;
    if (path === `/${p}` || path.startsWith(`/${p}/`)) return entry;
  }
  return '';
}

/** Find the known tracker entry for a URL, including path rules such as pinterest.com/ct. */
function builtinTrackerMatch(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch (_) { return null; }
  const host = u.hostname.toLowerCase();
  for (const domain of TRACKER_DOMAINS) {
    if (domain.includes('/')) {
      const [d, p] = domain.split('/');
      if (hostMatchesDomain(host, d) && u.pathname.startsWith(`/${p}`)) return { domain, category: trackerCategory(domain) };
    } else if (hostMatchesDomain(host, domain)) {
      return { domain, category: trackerCategory(domain) };
    }
  }
  if (hostMatchesDomain(host, 'facebook.com') && (u.pathname === '/tr' || u.pathname.startsWith('/tr/'))) {
    return { domain: 'facebook.com/tr', category: 'social' };
  }
  return null;
}

/** Classify one request URL against the built-in list and the user's custom lists. */
function classifyRequest(rawUrl, trackerConfig = {}) {
  let u;
  try { u = new URL(rawUrl); } catch (_) { return { tracker: false, category: '', domain: '', matchedBy: '' }; }
  const host = u.hostname.toLowerCase();
  const custom = trackerConfig || {};
  // Saved settings use { allowlist, blocklist }; the shorter { allow, block } names are accepted too.
  const blockList = Array.isArray(custom.blocklist) ? custom.blocklist : (Array.isArray(custom.block) ? custom.block : []);
  const allowList = Array.isArray(custom.allowlist) ? custom.allowlist : (Array.isArray(custom.allow) ? custom.allow : []);
  const customBlock = matchDomainList(host, rawUrl, blockList);
  const customAllow = matchDomainList(host, rawUrl, allowList);
  const builtin = builtinTrackerMatch(rawUrl);
  // An explicit allowlist entry overrides the blocklist and the built-in list for that address.
  if (customBlock && !customAllow) return { tracker: true, category: builtin ? builtin.category : 'custom', domain: customBlock, matchedBy: 'custom-block' };
  if (builtin) {
    if (customAllow) return { tracker: true, category: builtin.category, domain: builtin.domain, matchedBy: 'custom-allow' };
    return { tracker: true, category: builtin.category, domain: builtin.domain, matchedBy: 'builtin' };
  }
  return { tracker: false, category: '', domain: host, matchedBy: '' };
}

/**
 * Decide whether one request must be blocked and why. The result is also used for the site report:
 * reason "site-off" and "allowed-list" mean a known tracker loaded on purpose.
 */
function decideTracker({ rawUrl, pageHost, site = {}, config = {}, protectionOn = true }) {
  const info = classifyRequest(rawUrl, config || {});
  if (!info.tracker) return { block: false, tracker: false, category: '', domain: info.domain, reason: 'not-tracker' };
  if (info.matchedBy === 'custom-allow') return { block: false, tracker: true, category: info.category, domain: info.domain, reason: 'allow-list' };
  if (info.matchedBy === 'custom-block') return { block: true, tracker: true, category: info.category, domain: info.domain, reason: 'custom-block' };
  const siteSrc = site || {};
  // The per-site allowlist names trackers allowed on this website, so it matches the request address, not the page address.
  if (matchDomainList(hostFromUrl(rawUrl), rawUrl, siteSrc.trackerAllow)) {
    return { block: false, tracker: true, category: info.category, domain: info.domain, reason: 'site-allow' };
  }
  if (siteSrc.trackerOff) return { block: false, tracker: true, category: info.category, domain: info.domain, reason: 'site-off' };
  if (!protectionOn) return { block: false, tracker: true, category: info.category, domain: info.domain, reason: 'protection-off' };
  return { block: true, tracker: true, category: info.category, domain: info.domain, reason: 'blocked' };
}

function emptyTrackerStats() {
  return { blocked: 0, allowed: 0, thirdParty: 0, byCategory: {}, bySite: {} };
}
function summarizeTrackerEvents(events) {
  const summary = { blocked: 0, allowed: 0, thirdParty: 0, byCategory: {}, bySite: {}, byAction: {} };
  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev) continue;
    if (ev.action === 'blocked') summary.blocked += 1; else summary.allowed += 1;
    if (ev.thirdParty) summary.thirdParty += 1;
    const cat = ev.category || 'other';
    summary.byCategory[cat] = (summary.byCategory[cat] || 0) + 1;
    if (ev.page) summary.bySite[ev.page] = (summary.bySite[ev.page] || 0) + 1;
    summary.byAction[ev.action || 'allowed'] = (summary.byAction[ev.action || 'allowed'] || 0) + 1;
  }
  return summary;
}

// ---------------------------------------------------------------------------
// 03 - Tab Command
// ---------------------------------------------------------------------------
const TAB_COLORS = ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'grey', 'orange', 'teal'];
function normalizeTabColor(value) {
  const v = String(value || '').toLowerCase();
  return TAB_COLORS.includes(v) ? v : '';
}
function cleanTabName(value) {
  return cleanText(value, 40);
}
/** URL key used to detect duplicate tabs: no hash, no common tracking parameters. */
function tabUrlKey(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    if (!/^https?:$/.test(u.protocol)) return String(rawUrl || '');
    u.hash = '';
    for (const p of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid', 'mc_cid', 'mc_eid']) u.searchParams.delete(p);
    let s = u.toString();
    if (s.endsWith('/') && u.pathname !== '/') s = s.slice(0, -1);
    return s;
  } catch (_) { return String(rawUrl || ''); }
}
function findDuplicateTabs(tabs) {
  const map = new Map();
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!tab || !tab.url || tab.private) continue;
    if (!/^https?:/i.test(tab.url)) continue;
    const key = tabUrlKey(tab.url);
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ id: tab.id, title: tab.title || '', url: tab.url});
  }
  return [...map.entries()].filter(([, list]) => list.length > 1).map(([key, list]) => ({ key, tabs: list }));
}
function filterTabs(tabs, { query = '', domain = '' } = {}) {
  const q = cleanText(query, 80).toLowerCase();
  const d = cleanHost(domain);
  return (Array.isArray(tabs) ? tabs : []).filter((tab) => {
    if (!tab) return false;
    let host = '';
    try { host = cleanHost(new URL(tab.url).hostname); } catch (_) { host = ''; }
    if (d && host !== d && !host.endsWith(`.${d}`)) return false;
    if (!q) return true;
    return String(tab.title || '').toLowerCase().includes(q) || String(tab.url || '').toLowerCase().includes(q);
  });
}
/** Suggest domain groups for tabs that share a website (at least two tabs, normal web pages). */
function suggestDomainGroups(tabs) {
  const bySite = new Map();
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!tab || tab.private || tab.pinned || tab.groupId) continue;
    let host = '';
    try { host = siteOfHost(new URL(tab.url).hostname); } catch (_) { host = ''; }
    if (!host || !/^https?:/i.test(tab.url)) continue;
    if (!bySite.has(host)) bySite.set(host, []);
    bySite.get(host).push(tab.id);
  }
  return [...bySite.entries()].filter(([, ids]) => ids.length >= 2).map(([domain, ids]) => ({ domain, name: domain.replace(/\.[a-z]+$/, '').slice(0, 18) || domain, tabs: ids }));
}

// ---------------------------------------------------------------------------
// 04 - Bookmark Intelligence
// ---------------------------------------------------------------------------
function cleanTags(input) {
  const list = Array.isArray(input) ? input : String(input == null ? '' : input).split(/[,\n]/);
  const out = [];
  for (const raw of list) {
    const tag = cleanText(raw, 24).toLowerCase().replace(/^#/, '');
    if (!tag || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}
function cleanBookmarkMeta(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    tags: cleanTags(src.tags),
    description: cleanText(src.description, 400),
    customIcon: cleanText(src.customIcon, 2),
    lastVisitedAt: Number(src.lastVisitedAt) || 0,
    containerId: cleanText(src.containerId, 40) || '',
  };
}
function cleanBookmarkMetaMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, value] of Object.entries(raw).slice(0, 5000)) {
    const key = cleanText(id, 80);
    if (key) out[key] = cleanBookmarkMeta(value);
  }
  return out;
}
const COLLECTION_FIELDS = ['folder', 'domain', 'tag', 'titleContains', 'visited', 'addedWithinDays', 'notVisitedDays'];
function cleanCollection(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rule = {
    folder: cleanText(src.rule && src.rule.folder, 80),
    domain: cleanHost(src.rule && src.rule.domain),
    tag: cleanTags(src.rule && src.rule.tag)[0] || '',
    titleContains: cleanText(src.rule && src.rule.titleContains, 80).toLowerCase(),
    visited: ['any', 'yes', 'no'].includes(src.rule && src.rule.visited) ? src.rule.visited : 'any',
    addedWithinDays: Math.max(0, Math.min(3650, Number(src.rule && src.rule.addedWithinDays) || 0)),
    notVisitedDays: Math.max(0, Math.min(3650, Number(src.rule && src.rule.notVisitedDays) || 0)),
  };
  return { id: cleanText(src.id, 60) || '', name: cleanText(src.name, 60) || 'Smart collection', rule, updatedAt: Number(src.updatedAt) || 0 };
}
function bookmarkAddedAt(bm) {
  const t = Number(bm && (bm.createdAt || bm.addedAt || bm.at)) || 0;
  return t;
}
function collectionMatches(bm, meta, rule, now = Date.now()) {
  if (!bm || !rule) return false;
  const m = meta || {};
  const host = hostFromUrl(bm.url);
  if (rule.folder && String(bm.folder || '') !== rule.folder) return false;
  if (rule.domain && !hostMatchesDomain(host, rule.domain)) return false;
  if (rule.tag && !(m.tags || []).includes(rule.tag)) return false;
  if (rule.titleContains && !`${bm.title || ''} ${bm.url || ''}`.toLowerCase().includes(rule.titleContains)) return false;
  if (rule.visited === 'yes' && !(m.lastVisitedAt > 0)) return false;
  if (rule.visited === 'no' && m.lastVisitedAt > 0) return false;
  const added = bookmarkAddedAt(bm);
  if (rule.addedWithinDays > 0 && (!added || now - added > rule.addedWithinDays * 86400000)) return false;
  if (rule.notVisitedDays > 0 && m.lastVisitedAt && now - m.lastVisitedAt < rule.notVisitedDays * 86400000) return false;
  return true;
}
function findDuplicateBookmarks(bookmarks) {
  const map = new Map();
  for (const bm of Array.isArray(bookmarks) ? bookmarks : []) {
    if (!bm || !bm.url) continue;
    const key = tabUrlKey(bm.url);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push({ id: bm.id, title: bm.title || '', url: bm.url, folder: bm.folder || '' });
  }
  return [...map.entries()].filter(([, list]) => list.length > 1).map(([key, list]) => ({ key, bookmarks: list }));
}
function sortBookmarks(bookmarks, metaMap, by = 'manual') {
  const list = Array.isArray(bookmarks) ? bookmarks.map((bm, index) => ({ bm, index })) : [];
  const meta = metaMap || {};
  const cmp = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
  const sorters = {
    title: (a, b) => cmp(a.bm.title || '', b.bm.title || '') || a.index - b.index,
    url: (a, b) => cmp(a.bm.url || '', b.bm.url || '') || a.index - b.index,
    folder: (a, b) => cmp(a.bm.folder || '', b.bm.folder || '') || cmp(a.bm.title || '', b.bm.title || ''),
    added: (a, b) => (bookmarkAddedAt(b.bm) - bookmarkAddedAt(a.bm)) || a.index - b.index,
    visited: (a, b) => ((meta[b.bm.id] || {}).lastVisitedAt || 0) - ((meta[a.bm.id] || {}).lastVisitedAt || 0) || a.index - b.index,
  };
  const fn = sorters[by] || (() => 0);
  return list.sort((a, b) => (by === 'manual' ? a.index - b.index : fn(a, b))).map((x) => x.bm);
}
function htmlEscape(value) {
  return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/** Netscape bookmark file (accepted by Chrome, Edge, Firefox and Satrine's own importer). */
function buildBookmarkExportHtml(bookmarks, metaMap) {
  const meta = metaMap || {};
  const byFolder = new Map();
  for (const bm of Array.isArray(bookmarks) ? bookmarks : []) {
    if (!bm || !bm.url) continue;
    const folder = bm.folder || 'Bookmarks Bar';
    if (!byFolder.has(folder)) byFolder.set(folder, []);
    byFolder.get(folder).push(bm);
  }
  const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>'];
  for (const [folder, list] of byFolder) {
    lines.push(`  <DT><H3>${htmlEscape(folder)}</H3>`);
    lines.push('  <DL><p>');
    for (const bm of list) {
      const m = meta[bm.id] || {};
      const add = bookmarkAddedAt(bm);
      const attrs = [`HREF="${htmlEscape(bm.url)}"`];
      if (add) attrs.push(`ADD_DATE="${Math.floor(add / 1000)}"`);
      if (m.tags && m.tags.length) attrs.push(`TAGS="${htmlEscape(m.tags.join(','))}"`);
      lines.push(`    <DT><A ${attrs.join(' ')}>${htmlEscape(bm.title || bm.url)}</A>`);
      if (m.description) lines.push(`    <DD>${htmlEscape(m.description)}`);
    }
    lines.push('  </DL><p>');
  }
  lines.push('</DL><p>');
  return lines.join('\n') + '\n';
}
/** Backup JSON for the Bookmark Intelligence view. */
function buildBookmarkBackup(bookmarks, metaMap, collections, now = Date.now()) {
  return { version: 1, kind: 'satrine-bookmarks', savedAt: now, bookmarks: Array.isArray(bookmarks) ? bookmarks : [], meta: metaMap || {}, collections: Array.isArray(collections) ? collections : [] };
}
function validateBookmarkImport(raw) {
  let src = raw;
  if (typeof raw === 'string') {
    try { src = JSON.parse(raw); } catch (_) { return { ok: false, error: 'That file is not valid JSON.' }; }
  }
  if (!src || typeof src !== 'object' || !Array.isArray(src.bookmarks)) return { ok: false, error: 'That file has no Satrine bookmark backup.' };
  const list = [];
  for (const item of src.bookmarks.slice(0, 5000)) {
    if (!item || typeof item.url !== 'string' || !/^https?:\/\//i.test(item.url)) continue;
    list.push({
      id: cleanText(item.id, 80),
      url: item.url.slice(0, 2000),
      title: cleanText(item.title, 300),
      folder: cleanText(item.folder, 80) || 'Bookmarks Bar',
      icon: cleanText(item.icon, 2),
      onHome: Boolean(item.onHome),
    });
  }
  return { ok: true, bookmarks: list, meta: cleanBookmarkMetaMap(src.meta), collections: Array.isArray(src.collections) ? src.collections.slice(0, 100).map(cleanCollection).filter((c) => c.id) : [] };
}

// ---------------------------------------------------------------------------
// 05 - Cookie Control
// ---------------------------------------------------------------------------
const CONSENT_RULES = {
  ask: 'Ask me each time (no automatic choice)',
  reject: 'Reject optional cookies automatically',
  necessary: 'Allow necessary cookies only automatically',
  allow: 'Accept optional cookies automatically',
};
function cleanConsentRule(value) {
  return Object.keys(CONSENT_RULES).includes(value) ? value : 'ask';
}
function pushConsentHistory(list, entry, limit = 200) {
  const raw = entry && typeof entry === 'object' ? entry : {};
  const item = {
    at: Number(raw.at) || Date.now(),
    host: cleanHost(raw.host),
    choice: cleanConsentRule(raw.choice),
    clicked: cleanText(raw.clicked, 60),
    ok: Boolean(raw.ok),
    source: raw.source === 'automatic' ? 'automatic' : 'manual',
    outcome: cleanText(raw.outcome, 200),
  };
  const next = Array.isArray(list) ? list.slice(0, limit - 1) : [];
  next.unshift(item);
  return next;
}
const AUTH_COOKIE_RE = /(^|[_\-.$])(sess|session|sid|sessid|connect\.sid|auth|token|jwt|login|logged|remember|user|csrf|xsrf|identity|account)([_\-.$]|$)/i;
function isAuthLikeCookie(cookie) {
  const name = String((cookie && cookie.name) || '');
  return AUTH_COOKIE_RE.test(name);
}
/** Split site cookies into sign-in cookies and other cookies for safe selective clearing. */
function splitCookies(cookies) {
  const auth = [];
  const other = [];
  for (const c of Array.isArray(cookies) ? cookies : []) {
    if (isAuthLikeCookie(c)) auth.push(c); else other.push(c);
  }
  return { auth, other };
}
function consentOutcomeText(choice, result) {
  if (!result || !result.ok) {
    if (result && result.bannerGone) return 'The banner was already gone.';
    if (result && result.clicked) return `Clicked “${result.clicked}”, but the banner is still visible. Check the website to confirm.`;
    return choice === 'accept' ? 'No “Accept” button was found on this banner. Nothing changed.' : 'No matching reject or necessary-only button was found. Nothing changed.';
  }
  return `Clicked “${result.clicked}”. ${result.bannerGone ? 'The banner closed.' : 'The banner is still visible on the page.'}`;
}

module.exports = {
  cleanText, cleanHost, hostFromUrl, siteOfHost, isThirdParty,
  SITE_PERMISSION_KEYS, SITE_PERMISSION_LABELS, SITE_PRESETS, SITE_PRESET_KEYS, normalizeSitePreset, cleanSiteRule, cleanSiteMap,
  evaluateSitePermission, effectivePermissionMap, searchSites, PERMISSION_HISTORY_LIMIT, pushPermissionHistory,
  TRACKER_CATEGORIES, trackerCategory, cleanDomainList, hostMatchesDomain, matchDomainList, builtinTrackerMatch, classifyRequest,
  decideTracker, emptyTrackerStats, summarizeTrackerEvents,
  TAB_COLORS, normalizeTabColor, cleanTabName, tabUrlKey, findDuplicateTabs, filterTabs, suggestDomainGroups,
  cleanTags, cleanBookmarkMeta, cleanBookmarkMetaMap, COLLECTION_FIELDS, cleanCollection, bookmarkAddedAt, collectionMatches,
  findDuplicateBookmarks, sortBookmarks, htmlEscape, buildBookmarkExportHtml, buildBookmarkBackup, validateBookmarkImport,
  CONSENT_RULES, cleanConsentRule, pushConsentHistory, isAuthLikeCookie, splitCookies, consentOutcomeText,
};
