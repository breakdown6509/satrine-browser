'use strict';

/*
 * SATRINE Advanced Mode - Release 3 helpers (pure logic, shared by main.js and the unit tests).
 * Covering: 11 MultiView, 12 Session Vault, 13 Quick Commands, 14 Media Studio,
 * 15 Connection Inspector.
 * Nothing in this file sends data anywhere or touches the network.
 */

const { cleanText, cleanHost, hostFromUrl, isThirdParty } = require('./adv-release1');

// ---------------------------------------------------------------------------
// 11 - MultiView
// ---------------------------------------------------------------------------
const MULTIVIEW_LAYOUTS = {
  '2v': { label: 'Two pages, side by side', panes: 2 },
  '2h': { label: 'Two pages, top and bottom', panes: 2 },
  '3': { label: 'Three pages: one large, two small', panes: 3 },
  '4': { label: 'Four pages, 2 x 2 grid', panes: 4 },
};
const MULTIVIEW_GAP = 4;

function clampRatio(value, fallback = 0.5) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0.15, Math.min(0.85, n));
}
function cleanRatios(list) {
  const src = Array.isArray(list) ? list : [];
  return [clampRatio(src[0]), clampRatio(src[1])];
}
function cleanMultiState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const saved = [];
  for (const item of Array.isArray(src.savedLayouts) ? src.savedLayouts : []) {
    if (!item || typeof item !== 'object') continue;
    const id = cleanText(item.id, 40).replace(/[^a-z0-9_-]/gi, '');
    const layout = MULTIVIEW_LAYOUTS[item.layout] ? item.layout : '2v';
    const entries = [];
    for (const e of Array.isArray(item.entries) ? item.entries.slice(0, 4) : []) {
      const url = String((e && e.url) || '');
      if (!/^https?:\/\//i.test(url)) continue;
      entries.push({ url: url.slice(0, 2000), title: cleanText(e.title, 200) });
    }
    if (id && entries.length && saved.length < 20) saved.push({ id, name: cleanText(item.name, 60) || 'MultiView layout', layout, entries, ratios: cleanRatios(item.ratios) });
  }
  return {
    active: Boolean(src.active),
    layout: MULTIVIEW_LAYOUTS[src.layout] ? src.layout : '2v',
    panes: (Array.isArray(src.panes) ? src.panes : []).slice(0, 4).map((id) => cleanText(id, 80)),
    focusIndex: Math.max(0, Math.min(3, Number(src.focusIndex) || 0)),
    ratios: cleanRatios(src.ratios),
    syncScroll: Boolean(src.syncScroll),
    savedLayouts: saved,
  };
}
/** Calculate the real on-screen rectangle of every pane inside the content area. */
function computeMultiRects(area, layout, ratios) {
  const x = Math.max(0, Number(area && area.x) || 0);
  const y = Math.max(0, Number(area && area.y) || 0);
  const w = Math.max(0, Number(area && area.width) || 0);
  const h = Math.max(0, Number(area && area.height) || 0);
  const [r0, r1] = cleanRatios(ratios);
  const g = MULTIVIEW_GAP;
  const halfW = (W) => Math.max(0, Math.round((W - g) / 2));
  const rect = (rx, ry, rw, rh) => ({ x: Math.round(rx), y: Math.round(ry), width: Math.max(0, Math.round(rw)), height: Math.max(0, Math.round(rh)) });
  if (layout === '2v') {
    const leftW = Math.round(w * r0 - g / 2);
    return [rect(x, y, leftW, h), rect(x + leftW + g, y, w - leftW - g, h)];
  }
  if (layout === '2h') {
    const topH = Math.round(h * r0 - g / 2);
    return [rect(x, y, w, topH), rect(x, y + topH + g, w, h - topH - g)];
  }
  if (layout === '3') {
    // Pane 0 is the top row, panes 1 and 2 sit side by side below it.
    const topH = Math.round(h * r0 - g / 2);
    const bottomY = y + topH + g;
    const bottomH = h - topH - g;
    const leftW = Math.round(w * r1 - g / 2);
    return [rect(x, y, w, topH), rect(x, bottomY, leftW, bottomH), rect(x + leftW + g, bottomY, w - leftW - g, bottomH)];
  }
  if (layout === '4') {
    const leftW = Math.round(w * r0 - g / 2);
    const topH = Math.round(h * r1 - g / 2);
    const rightX = x + leftW + g;
    const rightW = w - leftW - g;
    const bottomY = y + topH + g;
    const bottomH = h - topH - g;
    return [rect(x, y, leftW, topH), rect(rightX, y, rightW, topH), rect(x, bottomY, leftW, bottomH), rect(rightX, bottomY, rightW, bottomH)];
  }
  return [rect(x, y, w, h)];
}
function swapPanes(panes, a, b) {
  const list = Array.isArray(panes) ? panes.slice(0, 4) : [];
  if (a < 0 || b < 0 || a >= list.length || b >= list.length) return list;
  const t = list[a];
  list[a] = list[b];
  list[b] = t;
  return list;
}
function multiPaneIds(state) {
  const st = cleanMultiState(state);
  const count = MULTIVIEW_LAYOUTS[st.layout].panes;
  return st.panes.slice(0, count).map((id) => (typeof id === 'string' ? id : ''));
}

// ---------------------------------------------------------------------------
// 12 - Session Vault
// ---------------------------------------------------------------------------
const SESSION_TAB_LIMIT = 300;
function cleanSessionTab(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const url = String(src.url || '');
  if (!/^https?:\/\//i.test(url)) return null;
  return {
    url: url.slice(0, 2000),
    title: cleanText(src.title, 200) || hostFromUrl(url) || url,
    pinned: Boolean(src.pinned),
    group: cleanText(src.group, 24),
  };
}
function cleanSessionItem(raw, existingIds = []) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let id = String(src.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
  if (!id || existingIds.includes(id)) id = `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const tabs = [];
  for (const t of Array.isArray(src.tabs) ? src.tabs.slice(0, SESSION_TAB_LIMIT) : []) {
    const clean = cleanSessionTab(t);
    if (clean) tabs.push(clean);
  }
  return {
    id,
    name: cleanText(src.name, 80) || 'Saved session',
    description: cleanText(src.description, 400),
    folderId: cleanText(src.folderId, 40).replace(/[^a-z0-9_-]/gi, ''),
    createdAt: Number(src.createdAt) || Date.now(),
    updatedAt: Number(src.updatedAt) || Date.now(),
    tabs,
  };
}
function cleanSessionFolder(raw, existingIds = []) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let id = String(src.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
  if (!id || existingIds.includes(id)) id = `f-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  return { id, name: cleanText(src.name, 50) || 'Folder', createdAt: Number(src.createdAt) || Date.now() };
}
function searchSessions(items, query, folders = []) {
  const q = cleanText(query, 100).toLowerCase();
  const folderName = new Map((Array.isArray(folders) ? folders : []).map((f) => [f.id, String(f.name || '').toLowerCase()]));
  const list = Array.isArray(items) ? items : [];
  if (!q) return list.slice();
  return list.filter((s) => `${s.name} ${s.description} ${folderName.get(s.folderId) || ''} ${(s.tabs || []).map((t) => `${t.title} ${t.url}`).join(' ')}`.toLowerCase().includes(q));
}
/** Export only page addresses and titles. Cookies, passwords and form data are never included. */
function sanitizeSessionExport(items, now = Date.now()) {
  const sessions = (Array.isArray(items) ? items : []).map((s) => ({
    name: cleanText(s.name, 80) || 'Saved session',
    description: cleanText(s.description, 400),
    createdAt: Number(s.createdAt) || now,
    folder: '',
    tabs: (Array.isArray(s.tabs) ? s.tabs : []).slice(0, SESSION_TAB_LIMIT).map((t) => ({
      url: String(t.url || '').slice(0, 2000), title: cleanText(t.title, 200), pinned: Boolean(t.pinned), group: cleanText(t.group, 24),
    })).filter((t) => /^https?:\/\//i.test(t.url)),
  }));
  return {
    format: 'satrine-session-export',
    version: 1,
    exportedAt: now,
    warning: 'This file lists the websites in your saved sessions. Page addresses can contain private search words or tokens. It does not include passwords or sign-in cookies. Keep it private.',
    sessions,
  };
}
function parseSessionImport(input, now = Date.now()) {
  let src = input;
  if (typeof input === 'string') {
    try { src = JSON.parse(input); } catch (_) { return { ok: false, error: 'That file is not valid JSON.' }; }
  }
  if (!src || typeof src !== 'object' || src.format !== 'satrine-session-export' || !Array.isArray(src.sessions)) {
    return { ok: false, error: 'That file is not a Satrine session export.' };
  }
  const existing = [];
  const out = [];
  for (const raw of src.sessions.slice(0, 100)) {
    const item = cleanSessionItem({ ...raw, folderId: '', createdAt: Number(raw && raw.createdAt) || now, updatedAt: now }, existing);
    if (!item.tabs.length) continue;
    existing.push(item.id);
    // Keep the exported folder name beside the cleaned item so the importer can put sessions back into folders.
    out.push({ ...item, folder: cleanText(raw && raw.folder, 50) });
  }
  if (!out.length) return { ok: false, error: 'That file has no sessions with web pages.' };
  return { ok: true, sessions: out, warning: cleanText(src.warning, 300) };
}
function sessionBackups(list, max = 5) {
  return (Array.isArray(list) ? list : []).slice(0, max);
}

// ---------------------------------------------------------------------------
// 13 - Quick Commands
// ---------------------------------------------------------------------------
function normalizeCommandQuery(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/\s+/g, ' ').trim();
}
/** Subsequence fuzzy score. Higher is better; 0 means no match. */
function fuzzyScore(query, text) {
  const q = normalizeCommandQuery(query).replace(/ /g, '');
  const t = String(text == null ? '' : text).toLowerCase();
  if (!q) return 1;
  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti += 1) {
    if (t[ti] === q[qi]) {
      qi += 1;
      streak += 1;
      score += 2 + streak;
      const prev = ti > 0 ? t[ti - 1] : ' ';
      if (/[\s\-_/:.]/.test(prev)) score += 6;
      if (ti === 0) score += 6;
    } else {
      streak = 0;
    }
  }
  if (qi < q.length) {
    // Also try word initials, e.g. "owb" for "Open Workspace Business".
    const words = t.split(/[\s\-_/:]+/).filter(Boolean);
    const initials = words.map((w) => w[0]).join('');
    if (initials.includes(q)) return 8 + Math.max(0, 20 - initials.indexOf(q));
    return 0;
  }
  if (t.startsWith(normalizeCommandQuery(query))) score += 12;
  return score;
}
function filterCommands(query, items, limit = 40) {
  const q = normalizeCommandQuery(query);
  const rows = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !item.id) continue;
    const hay = `${item.title || ''} ${item.subtitle || ''} ${(item.keywords || []).join(' ')}`;
    let score = q ? fuzzyScore(q, item.title || '') * 2 : 1;
    for (const kw of [item.subtitle || '', ...(Array.isArray(item.keywords) ? item.keywords : [])]) {
      if (!q) break;
      const s = fuzzyScore(q, kw);
      if (s > score) score = s + 3;
    }
    if (!q) score = 1;
    if (score > 0) rows.push({ item, score });
  }
  rows.sort((a, b) => b.score - a.score || String(a.item.title || '').localeCompare(String(b.item.title || '')));
  return rows.slice(0, limit).map((r) => r.item);
}
function cleanAliases(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [alias, cmd] of Object.entries(raw).slice(0, 100)) {
    const a = normalizeCommandQuery(alias).slice(0, 40);
    const c = cleanText(cmd, 80);
    if (a && c) out[a] = c;
  }
  return out;
}
function cleanCustomCommands(raw) {
  const out = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, 30) : []) {
    if (!item || typeof item !== 'object') continue;
    const id = cleanText(item.id, 50).replace(/[^a-z0-9_-]/gi, '') || `custom-${out.length + 1}`;
    const sequence = (Array.isArray(item.sequence) ? item.sequence : []).map((x) => cleanText(x, 80)).filter(Boolean).slice(0, 12);
    if (!sequence.length) continue;
    out.push({ id, name: cleanText(item.name, 60) || 'Custom command', sequence, description: cleanText(item.description, 160) });
  }
  return out;
}
function cleanRecentCommands(list) {
  return (Array.isArray(list) ? list : []).map((x) => cleanText(x, 80)).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).slice(0, 12);
}
function pushRecentCommand(list, id) {
  const clean = cleanText(id, 80);
  if (!clean) return cleanRecentCommands(list);
  return cleanRecentCommands([clean, ...(Array.isArray(list) ? list : [])]);
}
function sequenceLabel(sequence, titleFor) {
  return (Array.isArray(sequence) ? sequence : []).map((id) => (typeof titleFor === 'function' ? titleFor(id) : id) || id).join(' → ');
}

// ---------------------------------------------------------------------------
// 14 - Media Studio
// ---------------------------------------------------------------------------
const MEDIA_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
function stepMediaSpeed(current, direction, speeds = MEDIA_SPEEDS) {
  const list = Array.isArray(speeds) && speeds.length ? speeds : MEDIA_SPEEDS;
  const c = Number(current) || 1;
  let idx = list.findIndex((s) => Math.abs(s - c) < 0.01);
  if (idx < 0) idx = list.reduce((best, s, i) => (Math.abs(s - c) < Math.abs(list[best] - c) ? i : best), 0);
  const next = Math.max(0, Math.min(list.length - 1, idx + (direction < 0 ? -1 : 1)));
  return list[next];
}
function cleanMediaPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const b = src.windowBounds && typeof src.windowBounds === 'object' ? src.windowBounds : {};
  const hasBounds = ['x', 'y', 'width', 'height'].every((k) => Number.isFinite(Number(b[k])));
  return {
    autoPip: Boolean(src.autoPip),
    defaultSpeed: MEDIA_SPEEDS.includes(Number(src.defaultSpeed)) ? Number(src.defaultSpeed) : 1,
    rememberBounds: src.rememberBounds !== false,
    windowBounds: hasBounds ? { x: Math.round(Number(b.x)), y: Math.round(Number(b.y)), width: Math.max(240, Math.min(1200, Math.round(Number(b.width)))), height: Math.max(160, Math.min(900, Math.round(Number(b.height)))) } : { x: 80, y: 80, width: 380, height: 190 },
    keepFloatingOnTop: src.keepFloatingOnTop !== false,
  };
}
function formatMediaTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
function cleanMediaSession(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    id: cleanText(src.id, 80),
    tabId: cleanText(src.tabId, 80),
    title: cleanText(src.title, 160) || 'Playing media',
    site: cleanHost(src.site) || cleanText(src.site, 80),
    playing: Boolean(src.playing),
    paused: Boolean(src.paused),
    muted: Boolean(src.muted),
    volume: Math.max(0, Math.min(1, Number.isFinite(Number(src.volume)) ? Number(src.volume) : 1)),
    rate: Math.max(0.25, Math.min(4, Number(src.rate) || 1)),
    currentTime: Math.max(0, Number(src.currentTime) || 0),
    duration: Math.max(0, Number(src.duration) || 0),
    video: Boolean(src.video),
    audioOnly: Boolean(src.audioOnly),
    subtitles: (Array.isArray(src.subtitles) ? src.subtitles : []).map((s) => cleanText(s, 60)).slice(0, 12),
    subtitleActive: cleanText(src.subtitleActive, 60),
    artist: cleanText(src.artist, 120),
    artwork: /^https?:\/\//i.test(String(src.artwork || '')) ? String(src.artwork).slice(0, 1000) : '',
  };
}

// ---------------------------------------------------------------------------
// 15 - Connection Inspector
// ---------------------------------------------------------------------------
const RESOURCE_LABELS = {
  mainFrame: 'Page', subFrame: 'Frame', stylesheet: 'Style sheet', script: 'Script', image: 'Image', font: 'Font',
  object: 'Plugin content', xhr: 'Data request (XHR)', ping: 'Ping', cspReport: 'Security report', media: 'Media',
  webSocket: 'WebSocket', other: 'Other',
};
function certStatus(cert, now = Date.now()) {
  if (!cert || !cert.validFrom || !cert.validTo) return { state: 'unknown', valid: false, daysLeft: null };
  const from = Date.parse(cert.validFrom);
  const to = Date.parse(cert.validTo);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { state: 'unknown', valid: false, daysLeft: null };
  const daysLeft = Math.floor((to - now) / 86400000);
  if (now < from) return { state: 'not-yet-valid', valid: false, daysLeft };
  if (now > to) return { state: 'expired', valid: false, daysLeft };
  return { state: 'valid', valid: true, daysLeft };
}
/** Group raw request records into a per-page report with third-party and failure lists. */
function summarizeRequests(entries, pageHost) {
  const list = Array.isArray(entries) ? entries : [];
  const host = cleanHost(pageHost);
  const byType = {};
  const thirdPartyHosts = new Map();
  const failed = [];
  const redirects = [];
  let blocked = 0;
  let totalMs = 0;
  let timed = 0;
  for (const r of list) {
    if (!r) continue;
    const type = RESOURCE_LABELS[r.type] || r.type || 'Other';
    byType[type] = (byType[type] || 0) + 1;
    if (r.blocked) blocked += 1;
    if (r.error && !r.blocked) failed.push(r);
    if (r.redirectTo) redirects.push({ url: r.url, to: r.redirectTo, status: r.status || 0 });
    const h = r.host || hostFromUrl(r.url);
    if (h && host && isThirdParty(host, h)) {
      const key = h;
      if (!thirdPartyHosts.has(key)) thirdPartyHosts.set(key, { host: key, count: 0, blocked: 0 });
      const item = thirdPartyHosts.get(key);
      item.count += 1;
      if (r.blocked) item.blocked += 1;
    }
    if (Number.isFinite(Number(r.durationMs)) && Number(r.durationMs) >= 0) { totalMs += Number(r.durationMs); timed += 1; }
  }
  return {
    total: list.length,
    blocked,
    failed,
    redirects,
    byType,
    thirdPartyHosts: [...thirdPartyHosts.values()].sort((a, b) => b.count - a.count),
    averageMs: timed ? Math.round(totalMs / timed) : null,
    slowest: list.filter((r) => Number.isFinite(Number(r.durationMs))).sort((a, b) => b.durationMs - a.durationMs).slice(0, 5),
  };
}
function reportFileName(host, now = Date.now()) {
  const d = new Date(now);
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `satrine-connection-report-${(cleanHost(host) || 'page').replace(/[^a-z0-9.-]/g, '_')}-${stamp}.json`;
}
/** Build the exported diagnostic report. The trust note is always included. */
function buildConnectionReport(data, now = Date.now()) {
  const d = data && typeof data === 'object' ? data : {};
  const requests = Array.isArray(d.requests) ? d.requests.slice(0, 400) : [];
  const summary = summarizeRequests(requests, d.pageHost);
  return {
    format: 'satrine-connection-report',
    version: 1,
    generatedAt: now,
    note: 'A valid HTTPS certificate only means the connection to this website is encrypted and the certificate matches its name. It does not prove that the website is honest, safe or official.',
    page: { url: d.url || '', host: d.pageHost || '', title: cleanText(d.title, 200) },
    https: Boolean(d.https),
    tls: d.tls || null,
    certificate: d.certificate || null,
    certificateStatus: certStatus(d.certificate, now),
    dns: d.dns || { addresses: [], error: '' },
    redirects: summary.redirects,
    requests: requests.map((r) => ({
      url: String(r.url || '').slice(0, 1000), host: r.host || '', type: RESOURCE_LABELS[r.type] || r.type || 'Other', method: r.method || 'GET',
      status: r.status || 0, blocked: Boolean(r.blocked), error: r.error || '', durationMs: Number.isFinite(Number(r.durationMs)) ? Number(r.durationMs) : null,
      thirdParty: Boolean(r.thirdParty), tracker: Boolean(r.tracker), at: Number(r.at) || 0,
    })),
    summary: { total: summary.total, blocked: summary.blocked, failed: summary.failed.length, averageMs: summary.averageMs, byType: summary.byType },
    thirdParty: summary.thirdPartyHosts,
    failed: summary.failed.map((r) => ({ url: String(r.url || '').slice(0, 1000), error: r.error || 'Failed', type: r.type || '' })),
    limitNote: requests.length < (Array.isArray(d.requests) ? d.requests.length : 0) ? 'Only the first 400 requests are included.' : '',
  };
}
/** Plain-text version for people who want to read the report in Notepad. */
function reportToText(report) {
  const r = report && typeof report === 'object' ? report : {};
  const lines = [];
  const cert = r.certificate || {};
  const tls = r.tls || {};
  lines.push('SATRINE CONNECTION REPORT');
  lines.push(`Created: ${new Date(Number(r.generatedAt) || Date.now()).toLocaleString()}`);
  lines.push('');
  lines.push(`Page: ${(r.page && r.page.title) || '(no title)'}`);
  lines.push(`Address: ${(r.page && r.page.url) || '(unknown)'}`);
  lines.push(`Connection: ${r.https ? 'HTTPS (encrypted)' : 'Not HTTPS'}`);
  if (r.https) {
    lines.push(`TLS: ${tls.protocol || 'unknown'} · ${tls.cipher || 'unknown cipher'}`);
    lines.push(`Certificate for: ${cert.subject || 'unknown'}`);
    lines.push(`Issued by: ${cert.issuer || 'unknown'}`);
    lines.push(`Valid from: ${cert.validFrom || 'unknown'} · Valid to: ${cert.validTo || 'unknown'} (${(r.certificateStatus && r.certificateStatus.state) || 'unknown'})`);
    lines.push(`Certificate fingerprint (SHA-256): ${cert.fingerprint256 || 'unknown'}`);
  } else {
    lines.push('This page is not using HTTPS, so there is no certificate to show.');
  }
  const dns = r.dns || {};
  lines.push(`DNS: ${(dns.addresses || []).map((a) => `${a.address || a}${a.family ? ` (IPv${a.family})` : ''}`).join(', ') || dns.error || 'no result'}`);
  lines.push('');
  lines.push(`Requests seen for this page: ${(r.summary && r.summary.total) || 0} · blocked: ${(r.summary && r.summary.blocked) || 0} · failed: ${(r.summary && r.summary.failed) || 0}`);
  const third = Array.isArray(r.thirdParty) ? r.thirdParty : [];
  lines.push(`Third-party connections: ${third.length ? third.map((t) => `${t.host} (${t.count}${t.blocked ? `, ${t.blocked} blocked` : ''})`).join(', ') : 'none seen'}`);
  const redirects = Array.isArray(r.redirects) ? r.redirects : [];
  lines.push(`Redirects: ${redirects.length ? redirects.map((x) => `${x.url} -> ${x.to}`).join(' | ') : 'none seen'}`);
  const failed = Array.isArray(r.failed) ? r.failed : [];
  if (failed.length) {
    lines.push('');
    lines.push('Failed requests:');
    for (const f of failed.slice(0, 30)) lines.push(`- ${f.type || 'Request'} ${f.url} (${f.error})`);
  }
  lines.push('');
  lines.push(`Note: ${r.note || ''}`);
  if (r.limitNote) lines.push(r.limitNote);
  return lines.join('\n') + '\n';
}

module.exports = {
  MULTIVIEW_LAYOUTS, MULTIVIEW_GAP, cleanRatios, cleanMultiState, computeMultiRects, swapPanes, multiPaneIds,
  SESSION_TAB_LIMIT, cleanSessionTab, cleanSessionItem, cleanSessionFolder, searchSessions, sanitizeSessionExport, parseSessionImport, sessionBackups,
  normalizeCommandQuery, fuzzyScore, filterCommands, cleanAliases, cleanCustomCommands, cleanRecentCommands, pushRecentCommand, sequenceLabel,
  MEDIA_SPEEDS, stepMediaSpeed, cleanMediaPrefs, formatMediaTime, cleanMediaSession,
  RESOURCE_LABELS, certStatus, summarizeRequests, reportFileName, buildConnectionReport, reportToText,
};
