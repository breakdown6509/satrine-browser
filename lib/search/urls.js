'use strict';

// URL rules for the Satine crawler and index: normalization, file types, loop protection,
// crawl priority classes and site classification. No network access.

const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_name',
  'gclid', 'dclid', 'fbclid', 'msclkid', 'mc_cid', 'mc_eid', 'igshid', 'twclid', 'yclid', 'spm',
  'ref_src', 'ref_url', '_hsenc', '_hsmi', 'mkt_tok', 'gbraid', 'wbraid',
]);
const SESSION_PARAMS = new Set(['phpsessid', 'jsessionid', 'sessionid', 'sid', 'aspsessionid', 'cfid', 'cftoken']);
const BINARY_EXT = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'ico', 'bmp', 'tif', 'tiff', 'avif', 'heic',
  'mp4', 'webm', 'mkv', 'mov', 'avi', 'wmv', 'mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac', 'aac',
  'zip', 'rar', '7z', 'gz', 'tgz', 'bz2', 'xz', 'tar', 'exe', 'msi', 'dll', 'apk', 'dmg', 'iso', 'bin',
  'woff', 'woff2', 'ttf', 'otf', 'eot', 'swf', 'class', 'jar', 'wasm',
]);
// Document types that Satine indexes (metadata only for formats it cannot read as text).
const DOC_EXTENSIONS = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'epub', 'rtf', 'md', 'json', 'xml']);
const HTML_EXTENSIONS = new Set(['html', 'htm', 'xhtml', 'shtml', 'php', 'asp', 'aspx', 'jsp', 'cfm']);

const NEWS_HOSTS = [
  'bbc.com', 'bbc.co.uk', 'cnn.com', 'reuters.com', 'apnews.com', 'npr.org', 'theguardian.com',
  'aljazeera.com', 'nytimes.com', 'washingtonpost.com', 'wsj.com', 'bloomberg.com', 'ft.com',
  'economist.com', 'abcnews.go.com', 'cbsnews.com', 'nbcnews.com', 'foxnews.com', 'news.sky.com',
  'arstechnica.com', 'theverge.com', 'wired.com', 'techcrunch.com', 'engadget.com', 'news.ycombinator.com',
];
const DEV_HOSTS = [
  'developer.mozilla.org', 'docs.python.org', 'nodejs.org', 'react.dev', 'reactjs.org', 'typescriptlang.org',
  'docs.docker.com', 'kubernetes.io', 'learn.microsoft.com', 'devblogs.microsoft.com', 'stackoverflow.com',
  'stackexchange.com', 'github.com', 'gitlab.com', 'npmjs.com', 'pypi.org', 'crates.io', 'go.dev',
  'rust-lang.org', 'php.net', 'ruby-lang.org', 'electronjs.org', 'www.electronjs.org', 'w3.org', 'www.w3.org',
  'caniuse.com', 'freecodecamp.org', 'w3schools.com', 'geeksforgeeks.org', 'huggingface.co', 'pytorch.org',
  'tensorflow.org', 'djangoproject.com', 'flask.palletsprojects.com', 'spring.io', 'dotnet.microsoft.com',
];
const ACADEMIC_HOSTS = [
  'arxiv.org', 'pubmed.ncbi.nlm.nih.gov', 'ncbi.nlm.nih.gov', 'scholar.google.com', 'semanticscholar.org',
  'nature.com', 'science.org', 'sciencedirect.com', 'springer.com', 'link.springer.com', 'ieee.org',
  'dl.acm.org', 'acm.org', 'jstor.org', 'biorxiv.org', 'medrxiv.org', 'plos.org', 'journals.plos.org',
  'frontiersin.org', 'mdpi.com', 'cell.com', 'cambridge.org', 'academic.oup.com', 'wiley.com',
  'openstax.org', 'mit.edu', 'ocw.mit.edu', 'coursera.org', 'khanacademy.org',
];
const REFERENCE_HOSTS = [
  'wikipedia.org', 'britannica.com', 'archive.org', 'merriam-webster.com', 'dictionary.com',
  'wolframalpha.com', 'wikihow.com', 'gutenberg.org', 'wikimedia.org', 'worldcat.org',
];

function extOfPath(pathname) {
  const m = String(pathname || '').toLowerCase().match(/\.([a-z0-9]{1,5})$/);
  return m ? m[1] : '';
}

function hostMatches(host, domain) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  const d = String(domain || '').toLowerCase().replace(/^www\./, '');
  return Boolean(d) && (h === d || h.endsWith(`.${d}`));
}

function hostInList(host, list) {
  return list.some((d) => hostMatches(host, d));
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return ''; }
}

/** Host without a leading www. */
function siteOf(url) {
  return hostOf(url).replace(/^www\./, '');
}

function fileTypeOf(url) {
  try { return extOfPath(new URL(url).pathname); } catch (_) { return ''; }
}

function isDocFileType(ext) {
  return DOC_EXTENSIONS.has(String(ext || '').toLowerCase());
}

function isBinaryExtension(ext) {
  return BINARY_EXT.has(String(ext || '').toLowerCase());
}

/**
 * Normalize a URL for crawling and the index. Returns '' for anything that is not a plain
 * http(s) page Satine should crawl (other schemes, binary files, very long URLs, credentials,
 * session ids, tracking parameters and obvious crawl traps).
 */
function normalizeUrl(raw, base) {
  let text = String(raw == null ? '' : raw).trim();
  if (!text || text.length > 2048) return '';
  let u;
  try { u = base ? new URL(text, base) : new URL(text); } catch (_) { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  if (u.username || u.password) return '';
  const host = u.hostname.toLowerCase();
  if (!host || (!host.includes('.') && host !== 'localhost') || /\s/.test(host)) return '';
  // Keep the default port implicit.
  if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) u.port = '';
  // Query: drop tracking and session parameters, sort the rest for a stable key.
  const params = [];
  for (const [key, value] of u.searchParams.entries()) {
    const k = key.toLowerCase();
    if (TRACKING_PARAMS.has(k) || SESSION_PARAMS.has(k)) continue;
    params.push([key, value]);
  }
  if (params.length > 12) return '';
  params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const query = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  // Path: collapse repeated slashes, drop the trailing slash outside the root.
  let pathname = u.pathname.replace(/\/{2,}/g, '/');
  if (pathname.length > 1) pathname = pathname.replace(/\/+$/, '');
  if (!pathname) pathname = '/';
  if (pathname.length > 300) return '';
  // Crawl traps: deep paths, repeated path segments (calendars, faceted filters), long runs of digits.
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length > 12) return '';
  let repeats = 0;
  for (let i = 1; i < segments.length; i += 1) if (segments[i] === segments[i - 1]) repeats += 1;
  if (repeats >= 2) return '';
  if (segments.some((s) => /\d{10,}/.test(s))) return '';
  const ext = extOfPath(pathname);
  if (ext && isBinaryExtension(ext)) return '';
  const url = `${u.protocol}//${host}${u.port ? `:${u.port}` : ''}${pathname}${query ? `?${query}` : ''}`;
  if (url.length > 512) return '';
  return url;
}

/** Lower-case path + query used for robots.txt checks. */
function pathOf(url) {
  try {
    const u = new URL(url);
    return `${u.pathname || '/'}${u.search || ''}`;
  } catch (_) { return '/'; }
}

const PRIORITY_CLASSES = [
  { className: 'news', rank: 7, recrawlHours: 6 },
  { className: 'gov', rank: 6, recrawlHours: 168 },
  { className: 'edu', rank: 6, recrawlHours: 168 },
  { className: 'docs', rank: 5, recrawlHours: 168 },
  { className: 'reference', rank: 5, recrawlHours: 168 },
  { className: 'general', rank: 4, recrawlHours: 336 },
  { className: 'business', rank: 3, recrawlHours: 504 },
];

/** Priority class for a URL: news, gov, edu, docs, reference, business or general. */
function priorityOf(url) {
  const host = siteOf(url);
  let path = '';
  try { path = new URL(url).pathname.toLowerCase(); } catch (_) { /* ignore */ }
  if (hostInList(host, NEWS_HOSTS)) return PRIORITY_CLASSES[0];
  if (/\.(gov|gov\.[a-z]{2}|gouv\.fr|europa\.eu|mil)$/.test(host)) return PRIORITY_CLASSES[1];
  if (/\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/.test(host) || hostInList(host, ACADEMIC_HOSTS)) return PRIORITY_CLASSES[2];
  if (hostInList(host, DEV_HOSTS) || /^(docs|developer|developers|dev|api|learn|manual)\./.test(host)) return PRIORITY_CLASSES[3];
  if (hostInList(host, REFERENCE_HOSTS)) return PRIORITY_CLASSES[4];
  if (/(^|[.\/_-])(shop|store|buy|deals|cart|products?)([.\/_-]|$)/.test(`${host}${path}`)) return PRIORITY_CLASSES[6];
  return PRIORITY_CLASSES[5];
}

/** Content category of an indexed page: docs, news, dev, academic, reference or general. */
function classifyPage({ url = '', host = '', fileType = '', schemaTypes = [], publishedAt = 0 } = {}) {
  const h = host || siteOf(url);
  const ext = String(fileType || fileTypeOf(url)).toLowerCase();
  if (ext && isDocFileType(ext) && !HTML_EXTENSIONS.has(ext)) return 'docs';
  if (schemaTypes.includes('NewsArticle') || hostInList(h, NEWS_HOSTS)) return 'news';
  if (/\.(edu|ac\.[a-z]{2}|edu\.[a-z]{2})$/.test(h) || hostInList(h, ACADEMIC_HOSTS)) return 'academic';
  if (hostInList(h, DEV_HOSTS) || /^(docs|developer|developers|dev|api|learn|manual)\./.test(h)) return 'dev';
  if (hostInList(h, REFERENCE_HOSTS)) return 'reference';
  let path = '';
  try { path = new URL(url).pathname.toLowerCase(); } catch (_) { /* ignore */ }
  if (schemaTypes.includes('Article') && publishedAt) return 'news';
  if (publishedAt && /\/(news|article|articles|story|stories|blog|press)\//.test(`${path}/`)) return 'news';
  return 'general';
}

module.exports = {
  TRACKING_PARAMS,
  SESSION_PARAMS,
  BINARY_EXT,
  DOC_EXTENSIONS,
  HTML_EXTENSIONS,
  NEWS_HOSTS,
  DEV_HOSTS,
  ACADEMIC_HOSTS,
  REFERENCE_HOSTS,
  PRIORITY_CLASSES,
  hostMatches,
  hostInList,
  hostOf,
  siteOf,
  fileTypeOf,
  isDocFileType,
  isBinaryExtension,
  normalizeUrl,
  pathOf,
  priorityOf,
  classifyPage,
};
