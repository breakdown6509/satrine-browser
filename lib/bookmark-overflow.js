'use strict';

// Helpers for the bookmarks bar overflow menu (the "More bookmarks" arrow).
// Pure logic only: the browser UI measures the bar, finds the bookmarks that do not fit, and
// sends them here. This module cleans each entry and limits the menu to a safe size.

const MAX_MENU_ITEMS = 160;
const MAX_LABEL_CHARS = 90;
const MAX_ICON_CHARS = 24000;

function cleanLabel(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Clean the hidden bookmarks for the overflow menu.
 * Keeps only http/https addresses, makes a label from the title or the address, cuts long
 * labels, drops bad entries and accepts only a small PNG data URL for the letter icon.
 * @returns {Array<{url: string, title: string, icon: string}>}
 */
function bookmarkOverflowMenuItems(rawItems, limit = MAX_MENU_ITEMS) {
  const max = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_MENU_ITEMS) : MAX_MENU_ITEMS;
  const out = [];
  for (const raw of Array.isArray(rawItems) ? rawItems : []) {
    if (out.length >= max) break;
    if (!raw || typeof raw !== 'object') continue;
    let url = '';
    try {
      const parsed = new URL(String(raw.url == null ? '' : raw.url).trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
      url = parsed.href;
    } catch (_) { continue; }
    const fullTitle = cleanLabel(raw.title);
    let title = fullTitle || url;
    if (title.length > MAX_LABEL_CHARS) title = `${title.slice(0, MAX_LABEL_CHARS - 1)}…`;
    const icon = typeof raw.icon === 'string' && raw.icon.length <= MAX_ICON_CHARS
      && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw.icon) ? raw.icon : '';
    out.push({ url, title, icon });
  }
  return out;
}

module.exports = { bookmarkOverflowMenuItems, MAX_MENU_ITEMS, MAX_LABEL_CHARS, MAX_ICON_CHARS };
