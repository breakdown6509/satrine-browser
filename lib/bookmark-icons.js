'use strict';

// Helpers for bookmark website icons (favicons).
// The main process fetches the icon from the bookmarked website itself, checks the bytes here,
// and stores a small data URL in the local icon cache. These pure helpers do not use the
// network or Electron, so unit tests can call them directly.

const MAX_ICON_BYTES = 64 * 1024;
const MAX_SVG_BYTES = 24 * 1024;
const MAX_ICON_DATA_CHARS = Math.ceil(MAX_ICON_BYTES / 3) * 4 + 128;
const MAX_PAGE_HTML_BYTES = 250 * 1024;
const MAX_CACHE_ENTRIES = 400;
const MAX_ICON_LINKS = 4;

/** Origin key for a bookmark address ("https://example.com"), or '' when it cannot have an icon. */
function iconOrigin(url) {
  try {
    const parsed = new URL(String(url == null ? '' : url).trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (!parsed.hostname) return '';
    return parsed.origin;
  } catch (_) {
    return '';
  }
}

/** True for localhost, loopback, LAN, link-local, CGNAT and private IPv6 hosts. */
function isPrivateHost(hostname) {
  let host = String(hostname == null ? '' : hostname).trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (!host) return true;
  if (host.endsWith('.')) host = host.slice(0, -1);
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || host.endsWith('.internal') || host.endsWith('.home.arpa')) return true;
  if (host.includes(':')) {
    const mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateHost(mapped[1]);
    // URL parsers write an IPv4-mapped address as [::ffff:7f00:1], not [::ffff:127.0.0.1].
    const mappedHex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const high = parseInt(mappedHex[1], 16);
      const low = parseInt(mappedHex[2], 16);
      return isPrivateHost(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    if (host === '::1' || host === '::') return true;
    const first = host.split(':')[0];
    if (/^f[cd][0-9a-f]{0,2}$/.test(first)) return true;
    if (/^fe[89ab][0-9a-f]$/.test(first)) return true;
    return false;
  }
  const parts = host.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) {
    const [a, b] = parts.map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  return false;
}

/** An icon address is allowed when it is the bookmark origin itself or a public http(s) host. */
function iconTargetAllowed(origin, targetUrl) {
  const bookmarkOrigin = iconOrigin(origin);
  let target;
  try { target = new URL(String(targetUrl || '')); } catch (_) { return false; }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return false;
  if (!bookmarkOrigin || target.origin !== bookmarkOrigin) {
    if (isPrivateHost(target.hostname)) return false;
  }
  return true;
}

function decodeEntities(value) {
  return String(value == null ? '' : value)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (match, digits) => {
      const code = Number(digits);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    });
}

function parseAttributes(tag) {
  const attrs = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match;
  while ((match = re.exec(tag))) {
    const value = match[2] !== undefined ? match[2] : (match[3] !== undefined ? match[3] : match[4]);
    attrs[match[1].toLowerCase()] = decodeEntities(value);
  }
  return attrs;
}

function cleanDataUrl(value) {
  const clean = sanitizeIconDataUrl(value);
  return clean ? [clean] : [];
}

/**
 * Find the icon links a page declares (rel="icon" / "shortcut icon", then apple-touch-icon
 * links). Returns absolute http/https URLs and inline data:image URLs in preference order.
 * Other links (stylesheets, mask-icon, preload, canonical) are ignored.
 */
function parseIconLinks(html, pageUrl) {
  const text = String(html == null ? '' : html);
  if (!text) return [];
  let base = '';
  try { base = new URL(String(pageUrl || '')).href; } catch (_) { base = ''; }
  if (base) {
    const baseTag = /<base\b[^>]*>/i.exec(text);
    if (baseTag) {
      const baseHref = String(parseAttributes(baseTag[0]).href || '').trim();
      if (baseHref) {
        try {
          const resolvedBase = new URL(baseHref, base);
          if (resolvedBase.protocol === 'http:' || resolvedBase.protocol === 'https:') base = resolvedBase.href;
        } catch (_) { /* keep the page address */ }
      }
    }
  }
  const icons = [];
  const touches = [];
  const seen = new Set();
  const add = (list, href) => {
    if (list.length >= MAX_ICON_LINKS || seen.has(href)) return;
    seen.add(href);
    list.push(href);
  };
  const linkRe = /<link\b[^>]*>/gi;
  let match;
  while ((match = linkRe.exec(text)) && icons.length + touches.length < MAX_ICON_LINKS * 2) {
    const attrs = parseAttributes(match[0]);
    const rel = String(attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!rel.length) continue;
    const isIcon = rel.includes('icon');
    const isTouch = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed');
    if (!isIcon && !isTouch) continue;
    if (rel.includes('mask-icon')) continue;
    const rawHref = String(attrs.href || '').trim();
    if (!rawHref) continue;
    if (/^data:image\//i.test(rawHref)) {
      for (const clean of cleanDataUrl(rawHref)) add(isIcon ? icons : touches, clean);
      continue;
    }
    if (!base) continue;
    try {
      const resolved = new URL(rawHref, base);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      add(isIcon ? icons : touches, resolved.href);
    } catch (_) { /* skip a bad link */ }
  }
  return [...icons, ...touches].slice(0, MAX_ICON_LINKS);
}

function svgIsSafe(text) {
  if (text.length > MAX_SVG_BYTES) return false;
  if (!/^(?:\uFEFF\s*)?(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype\s+svg[^>]*>\s*)?<svg[\s>]/i.test(text)) return false;
  if (/<\s*(?:script|foreignobject|iframe|embed|object|audio|video|image)\b/i.test(text)) return false;
  if (/\son[a-z]+\s*=/i.test(text)) return false;
  if (/javascript\s*:/i.test(text)) return false;
  if (/<!entity\b/i.test(text) || /@import\b/i.test(text)) return false;
  if (/url\s*\(\s*['"]?\s*(?!#)/i.test(text)) return false;
  const hrefRe = /(?:xlink:href|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
  let match;
  while ((match = hrefRe.exec(text))) {
    const value = String(match[1] !== undefined ? match[1] : (match[2] !== undefined ? match[2] : match[3])).trim();
    if (value && !value.startsWith('#')) return false;
  }
  return true;
}

/**
 * Check image bytes and turn them into a data URL. PNG, JPEG, GIF, ICO, WebP, BMP and clean SVG
 * are accepted up to MAX_ICON_BYTES; HTML, scripts, other data and oversized files are rejected.
 * @returns {{ok: boolean, dataUrl?: string, mime?: string, reason?: string}}
 */
function dataUrlForIcon(input) {
  const buffer = Buffer.isBuffer(input) ? input : (input instanceof Uint8Array ? Buffer.from(input) : null);
  if (!buffer || !buffer.length) return { ok: false, reason: 'empty' };
  if (buffer.length > MAX_ICON_BYTES) return { ok: false, reason: 'too-big' };
  const b = buffer;
  let mime = '';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
    && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) mime = 'image/png';
  else if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) mime = 'image/jpeg';
  else if (b.length >= 6 && (b.subarray(0, 6).toString('latin1') === 'GIF87a' || b.subarray(0, 6).toString('latin1') === 'GIF89a')) mime = 'image/gif';
  else if (b.length >= 6 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0 && b.readUInt16LE(4) > 0) mime = 'image/x-icon';
  else if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') mime = 'image/webp';
  else if (b.length >= 26 && b[0] === 0x42 && b[1] === 0x4d && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) mime = 'image/bmp';
  else if (b.length <= MAX_SVG_BYTES) {
    const text = b.toString('utf8');
    if (/<svg[\s>]/i.test(text.slice(0, 4096)) && svgIsSafe(text)) mime = 'image/svg+xml';
  }
  if (!mime) return { ok: false, reason: 'not-an-image' };
  const dataUrl = `data:${mime};base64,${b.toString('base64')}`;
  if (dataUrl.length > MAX_ICON_DATA_CHARS) return { ok: false, reason: 'too-big' };
  return { ok: true, dataUrl, mime };
}

/** Accept only a clean image data URL (base64) and return it in canonical form, or ''. */
function sanitizeIconDataUrl(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw || raw.length > MAX_ICON_DATA_CHARS) return '';
  const match = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(raw);
  if (!match) return '';
  try {
    const buffer = Buffer.from(match[1].replace(/\s+/g, ''), 'base64');
    const checked = dataUrlForIcon(buffer);
    return checked.ok ? checked.dataUrl : '';
  } catch (_) {
    return '';
  }
}

/**
 * Clean the saved icon cache: valid origins only, clean data URLs, newest entries first.
 * options (optional): { origins: Set of allowed origins, now, iconTtlMs, missTtlMs }.
 */
function cleanIconCache(raw, options) {
  const out = { icons: {}, misses: {} };
  if (!raw || typeof raw !== 'object') return out;
  const opts = options && typeof options === 'object' ? options : null;
  const allowed = opts && opts.origins instanceof Set ? opts.origins : null;
  const now = opts && Number(opts.now) > 0 ? Number(opts.now) : Date.now();
  const iconTtl = opts && Number(opts.iconTtlMs) > 0 ? Number(opts.iconTtlMs) : Infinity;
  const missTtl = opts && Number(opts.missTtlMs) > 0 ? Number(opts.missTtlMs) : Infinity;
  const icons = raw.icons && typeof raw.icons === 'object' ? raw.icons : {};
  const entries = [];
  for (const key of Object.keys(icons)) {
    const entry = icons[key];
    if (iconOrigin(key) !== key || !entry || typeof entry !== 'object') continue;
    if (allowed && !allowed.has(key)) continue;
    const dataUrl = sanitizeIconDataUrl(entry.dataUrl);
    const fetchedAt = Number(entry.fetchedAt) || 0;
    if (!dataUrl || !fetchedAt) continue;
    if (now - fetchedAt > iconTtl) continue;
    entries.push({ origin: key, dataUrl, fetchedAt });
  }
  entries.sort((a, b) => b.fetchedAt - a.fetchedAt);
  for (const entry of entries.slice(0, MAX_CACHE_ENTRIES)) {
    out.icons[entry.origin] = { dataUrl: entry.dataUrl, fetchedAt: entry.fetchedAt };
  }
  const misses = raw.misses && typeof raw.misses === 'object' ? raw.misses : {};
  const missEntries = [];
  for (const key of Object.keys(misses)) {
    if (iconOrigin(key) !== key || out.icons[key]) continue;
    if (allowed && !allowed.has(key)) continue;
    const missedAt = Number(misses[key]) || 0;
    if (missedAt <= 0) continue;
    if (now - missedAt > missTtl) continue;
    missEntries.push({ origin: key, missedAt });
  }
  missEntries.sort((a, b) => b.missedAt - a.missedAt);
  for (const entry of missEntries.slice(0, MAX_CACHE_ENTRIES)) {
    out.misses[entry.origin] = entry.missedAt;
  }
  return out;
}

module.exports = {
  MAX_ICON_BYTES,
  MAX_SVG_BYTES,
  MAX_ICON_DATA_CHARS,
  MAX_PAGE_HTML_BYTES,
  MAX_CACHE_ENTRIES,
  MAX_ICON_LINKS,
  iconOrigin,
  isPrivateHost,
  iconTargetAllowed,
  parseIconLinks,
  dataUrlForIcon,
  sanitizeIconDataUrl,
  cleanIconCache,
};
