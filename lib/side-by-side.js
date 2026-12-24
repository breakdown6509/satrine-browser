'use strict';

/*
 * Satrine Side By Side helpers.
 * Two tabs share the page area at the same time: one in the left half and one in the right half,
 * with a small gap between them for the divider. The functions here are pure so the layout and
 * menu rules can be unit tested. Only the helpers used outside this file are exported.
 */

const SIDE_BY_SIDE_GAP = 6;
const SIDE_BY_SIDE_TITLE_MAX = 46;
const SIDE_BY_SIDE_MENU_LIMIT = 40;

function toPixels(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function toGap(gap) {
  const n = Number(gap);
  return Number.isFinite(n) ? Math.round(Math.max(0, n)) : SIDE_BY_SIDE_GAP;
}

/**
 * Bounds for the left and right pane inside the page area.
 * Both panes get the same width (the right pane can be 1 pixel wider when the space is odd),
 * the same height and the same top edge. The gap between them holds the divider.
 */
function sideBySideRects(area, gap = SIDE_BY_SIDE_GAP) {
  const x = toPixels(area && area.x);
  const y = toPixels(area && area.y);
  const width = toPixels(area && area.width);
  const height = toPixels(area && area.height);
  // The gap never takes space from the two panes: each pane keeps at least 1 pixel.
  const g = Math.min(toGap(gap), Math.max(0, width - 2));
  const leftWidth = Math.floor((width - g) / 2);
  const rightWidth = width - g - leftWidth;
  return {
    left: { x, y, width: leftWidth, height },
    right: { x: x + leftWidth + g, y, width: rightWidth, height },
  };
}

/** A short, single-line tab title for the Side By Side submenu. */
function cleanPaneTitle(title, url = '') {
  let text = String(title == null ? '' : title).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text === 'Loading...') {
    try {
      const parsed = new URL(String(url || ''));
      text = parsed.protocol === 'file:' ? '' : (parsed.hostname.replace(/^www\./i, '') || '');
    } catch (_) { text = ''; }
  }
  if (!text) text = 'Tab';
  return text.length > SIDE_BY_SIDE_TITLE_MAX ? `${text.slice(0, SIDE_BY_SIDE_TITLE_MAX - 1).trimEnd()}…` : text;
}

/**
 * Other open tabs that can be shown beside the page that was right-clicked.
 * Normal tabs stay with normal tabs and private tabs stay with private tabs.
 */
function sideBySideCandidates(tabs, currentId) {
  const list = [];
  let items = [];
  if (Array.isArray(tabs)) items = tabs;
  else if (tabs && typeof tabs.values === 'function') items = [...tabs.values()];
  else if (tabs && typeof tabs[Symbol.iterator] === 'function') items = [...tabs];
  const current = items.find((tab) => tab && tab.id === currentId);
  const privatePair = Boolean(current && current.private);
  for (const tab of items) {
    if (!tab || typeof tab !== 'object' || !tab.id || tab.id === currentId) continue;
    if (tab.hibernated) continue;
    if (Boolean(tab.private) !== privatePair) continue;
    list.push({ id: tab.id, title: cleanPaneTitle(tab.title, tab.url || '') });
  }
  return list.slice(0, SIDE_BY_SIDE_MENU_LIMIT);
}

/** Submenu entry text for a tab that can be put on the right. */
function sideBySideMenuItemLabel(title) {
  return `Put “${cleanPaneTitle(title)}” on the Right`;
}

/** Keep only a real pair of different tabs; anything else is no split. */
function normalizeSplit(split) {
  if (!split || !split.leftId || !split.rightId || split.leftId === split.rightId) return null;
  return { leftId: String(split.leftId), rightId: String(split.rightId) };
}

/** Which pane holds the tab ("left" or "right"), or null when the tab is not in the split. */
function splitSideForTab(split, tabId) {
  const clean = normalizeSplit(split);
  if (!clean || !tabId) return null;
  if (clean.leftId === tabId) return 'left';
  if (clean.rightId === tabId) return 'right';
  return null;
}


module.exports = {
  SIDE_BY_SIDE_GAP,
  sideBySideRects,
  sideBySideCandidates,
  sideBySideMenuItemLabel,
  splitSideForTab,
};
