'use strict';
// Crash restore helpers: check and limit page-state snapshots (scroll position and typed form
// text) that the tab preload sends. Snapshots stay in main-process memory for their tab only and
// are never written to disk. Password fields are not in the snapshot.
const PAGE_STATE_MAX_FIELDS = 40;
const PAGE_STATE_MAX_PATH = 400;
const PAGE_STATE_MAX_VALUE = 500;
const PAGE_STATE_MAX_SCROLL = 5000000;

/** Returns a clean { url, scrollY, fields } snapshot, or null when it is not usable. */
function cleanPageStateSnapshot(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const url = typeof raw.url === 'string' ? raw.url.trim().slice(0, 4096) : '';
  if (!/^https?:\/\//i.test(url)) return null;
  let scroll = Number(raw.scrollY);
  if (!Number.isFinite(scroll) || scroll < 0) scroll = 0;
  scroll = Math.min(PAGE_STATE_MAX_SCROLL, Math.round(scroll));
  const fields = [];
  const seen = new Set();
  const list = Array.isArray(raw.fields) ? raw.fields : [];
  for (const item of list) {
    if (fields.length >= PAGE_STATE_MAX_FIELDS) break;
    if (!item || typeof item !== 'object') continue;
    const path = typeof item.path === 'string' ? item.path.trim() : '';
    if (!path || path.length > PAGE_STATE_MAX_PATH || /[\u0000-\u001f\u007f]/.test(path)) continue;
    if (seen.has(path)) continue;
    if (typeof item.value !== 'string' || !item.value) continue;
    seen.add(path);
    fields.push({ path, value: item.value.slice(0, PAGE_STATE_MAX_VALUE) });
  }
  return { url, scrollY: scroll, fields };
}

/** True when two addresses point to the same page; the # part is ignored. */
function samePageUrl(a, b) {
  try {
    const ua = new URL(String(a || ''));
    const ub = new URL(String(b || ''));
    const norm = (u) => `${u.origin}${u.pathname.replace(/\/+$/, '') || '/'}${u.search}`;
    return norm(ua) === norm(ub);
  } catch (_) {
    return false;
  }
}

module.exports = {
  cleanPageStateSnapshot,
  samePageUrl,
  PAGE_STATE_MAX_FIELDS,
  PAGE_STATE_MAX_PATH,
  PAGE_STATE_MAX_VALUE,
  PAGE_STATE_MAX_SCROLL,
};
