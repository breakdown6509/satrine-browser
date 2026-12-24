'use strict';

// Phase 1 tab helpers: tab sleep rule, last-session prompt data and tab search matching. Pure
// functions with no Electron imports, so unit tests can check the rules directly.

const TAB_IDLE_MS = 60 * 60 * 1000;
const LAST_SESSION_PROMPT_LIMIT = 5;

/**
 * Background tabs that should go to sleep now. A tab sleeps only when it is an http(s) web page,
 * not the active tab, not private, not pinned, not already sleeping, not playing audio, and has
 * not been the active tab for at least idleMs.
 */
function sleepCandidates(tabs, { activeId = '', now = Date.now(), idleMs = TAB_IDLE_MS } = {}) {
  const out = [];
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!tab || !tab.id || tab.id === activeId) continue;
    if (tab.private || tab.pinned || tab.hibernated) continue;
    if (tab.audible) continue;
    if (tab.newTab) continue;
    if (!/^https?:/i.test(String(tab.url || ''))) continue;
    const last = Number(tab.lastActiveAt || tab.createdAt || 0);
    if (!last || now - last < idleMs) continue;
    out.push(tab.id);
  }
  return out;
}

/** What the "Restore last session" bar shows at start, or null when there is nothing to restore. */
function lastSessionSummary(previousSession, { limit = LAST_SESSION_PROMPT_LIMIT } = {}) {
  const list = (Array.isArray(previousSession) ? previousSession : [])
    .filter((item) => item && /^https?:/i.test(String(item.url || '')));
  if (!list.length) return null;
  const seen = new Set();
  const tabs = [];
  for (const item of list) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    tabs.push({ url: item.url, title: String(item.title || item.url).slice(0, 120) });
    if (tabs.length >= limit) break;
  }
  return { count: list.length, tabs };
}

/** Case-insensitive search over open tabs: every word must appear in the title or the address. */
function filterTabs(tabs, query) {
  const words = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const list = Array.isArray(tabs) ? tabs : [];
  if (!words.length) return list.slice();
  return list.filter((tab) => {
    if (!tab) return false;
    const text = `${tab.title || ''} ${tab.url || ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Move the highlighted tab in the search list, with wrap-around at both ends. */
function moveSearchIndex(index, length, delta) {
  if (!length) return 0;
  const next = (Number(index) || 0) + delta;
  return ((next % length) + length) % length;
}

module.exports = {
  TAB_IDLE_MS,
  sleepCandidates,
  lastSessionSummary,
  filterTabs,
  moveSearchIndex,
};
