'use strict';

// HTML page extraction and sitemap parsing for the Satine crawler.
// Regex based and dependency free. It does not run JavaScript, does not fetch anything and
// never executes page content. Pages that need JavaScript are reported as jsRequired.

const { normalizeUrl, siteOf, hostMatches } = require('./urls');

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', middot: '·', copy: '©', reg: '®',
  trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', deg: '°', times: '×', divide: '÷', bull: '•',
  eacute: 'é', egrave: 'è', agrave: 'à', ccedil: 'ç', uuml: 'ü', ouml: 'ö', auml: 'ä', szlig: 'ß',
  ntilde: 'ñ', oacute: 'ó', iacute: 'í', aacute: 'á', uacute: 'ú', ecirc: 'ê', ocirc: 'ô', acirc: 'â',
};

function decodeEntities(value) {
  return String(value == null ? '' : value).replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]{1,10});/gi, (all, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try { return String.fromCodePoint(code); } catch (_) { return all; }
      }
      return all;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named == null ? all : named;
  });
}

function collapse(value) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function attr(tag, name) {
  // The name must start the tag or follow a space or "<", so data-href and data-name do not match href and name.
  const re = new RegExp(`(?:^|[\\s<])${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const m = String(tag).match(re);
  return m ? decodeEntities(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]) : '';
}

function metaContent(html, key, value) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const tag of tags) {
    if (attr(tag, key).toLowerCase() === value) return collapse(attr(tag, 'content'));
  }
  return '';
}

function parseDate(value) {
  const text = String(value || '').trim();
  if (!text) return 0;
  const t = Date.parse(text);
  if (!Number.isFinite(t)) return 0;
  const year = new Date(t).getUTCFullYear();
  if (year < 1990 || t > Date.now() + 2 * 24 * 3600 * 1000) return 0;
  return t;
}

function stripTags(html) {
  return collapse(decodeEntities(String(html || '').replace(/<[^>]*>/g, ' ')));
}

/**
 * Extract indexable fields from an HTML page.
 * @returns {{ title, description, headings, text, lang, canonical, noindex, nofollow,
 *   links: Array<{url, text, nofollow}>, images: number, schemaTypes, publishedAt, jsRequired }}
 */
function extractPage(html, pageUrl) {
  const raw = String(html == null ? '' : html).slice(0, 1_500_000);
  const host = siteOf(pageUrl);
  const htmlTag = (raw.match(/<html\b[^>]*>/i) || [''])[0];
  const lang = attr(htmlTag, 'lang').toLowerCase().split(/[-_]/)[0].replace(/[^a-z]/g, '').slice(0, 2);

  const titleTag = (raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || ['', ''])[1];
  const ogTitle = metaContent(raw, 'property', 'og:title') || metaContent(raw, 'name', 'twitter:title');
  const h1 = (raw.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i) || ['', ''])[1];
  const title = collapse(decodeEntities(titleTag)).slice(0, 200) || collapse(ogTitle).slice(0, 200) || collapse(stripTags(h1)).slice(0, 200);

  const description = (metaContent(raw, 'name', 'description') || metaContent(raw, 'property', 'og:description') || metaContent(raw, 'name', 'twitter:description')).slice(0, 400);

  const robotsMeta = `${metaContent(raw, 'name', 'robots')} ${metaContent(raw, 'name', 'googlebot')}`.toLowerCase();
  const noindex = /\bnoindex\b/.test(robotsMeta);
  const nofollow = /\bnofollow\b/.test(robotsMeta);

  let canonical = '';
  const linkTags = raw.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    if (/(?:^|[\s<])rel\s*=\s*(?:"canonical"|'canonical'|canonical\b)/i.test(tag)) {
      const href = attr(tag, 'href');
      if (href) { canonical = normalizeUrl(href, pageUrl); break; }
    }
  }

  const headings = [];
  const hRe = /<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let hm;
  while ((hm = hRe.exec(raw)) && headings.length < 16) {
    const text = stripTags(hm[2]).slice(0, 200);
    if (text && !headings.includes(text)) headings.push(text);
  }

  // Structured data hints (article, product, job posting, scholarly article).
  const schemaTypes = [];
  const ldRe = /<script\b[^>]*type\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json')[^>]*>([\s\S]*?)<\/script>/gi;
  let lm;
  let ldJson = '';
  while ((lm = ldRe.exec(raw)) && ldJson.length < 20000) ldJson += lm[1];
  for (const t of ['NewsArticle', 'Article', 'BlogPosting', 'Product', 'JobPosting', 'ScholarlyArticle', 'FAQPage', 'HowTo']) {
    if (new RegExp(`"@type"\\s*:\\s*(?:\\[[^\\]]*)?["']${t}["']`).test(ldJson)) schemaTypes.push(t);
  }
  let publishedAt = parseDate(metaContent(raw, 'property', 'article:published_time'))
    || parseDate(metaContent(raw, 'name', 'article:published_time'))
    || parseDate(metaContent(raw, 'name', 'pubdate'))
    || parseDate(metaContent(raw, 'name', 'date'))
    || parseDate(metaContent(raw, 'property', 'og:updated_time'));
  if (!publishedAt) {
    const ldDate = ldJson.match(/"datePublished"\s*:\s*"([^"]{4,40})"/);
    if (ldDate) publishedAt = parseDate(ldDate[1]);
  }
  if (!publishedAt) {
    const timeTag = raw.match(/<time\b[^>]*datetime\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    if (timeTag) publishedAt = parseDate(timeTag[1] || timeTag[2]);
  }

  // Links (before scripts are removed, links inside <noscript> are common).
  const links = [];
  const seenLinks = new Set();
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let am;
  while ((am = aRe.exec(raw)) && links.length < 400) {
    const attrs = am[1];
    const href = attr(attrs, 'href');
    if (!href || /^(?:#|javascript:|mailto:|tel:|data:)/i.test(href.trim())) continue;
    const abs = normalizeUrl(href, pageUrl);
    if (!abs || abs === pageUrl || seenLinks.has(abs)) continue;
    seenLinks.add(abs);
    const text = stripTags(am[2]).slice(0, 120);
    links.push({ url: abs, text, nofollow: /\bnofollow\b/i.test(attr(attrs, 'rel')) });
  }

  // Images (count only; image search is not part of this phase).
  const images = (raw.match(/<img\b[^>]*>/gi) || []).length;

  // Visible text: remove non-content elements, then tags.
  let body = raw;
  const bodyMatch = raw.match(/<body\b[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) body = bodyMatch[1];
  const stripped = body
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|canvas|iframe|object|embed|select|option)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(br|hr|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/header|\/footer|\/blockquote|\/pre|\/table|\/ul|\/ol|\/dd|\/dt)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const text = collapse(decodeEntities(stripped)).slice(0, 30000);

  const jsOnly = /<noscript\b/i.test(raw) || /\bid\s*=\s*["'](?:root|app|__next|__nuxt|react-root)["']/i.test(raw) || (raw.match(/<script\b/gi) || []).length >= 3;
  const jsRequired = text.length < 150 && jsOnly;

  return {
    title, description, headings, text, lang, canonical, noindex, nofollow,
    links, images, schemaTypes, publishedAt, jsRequired,
    internalLinks: links.filter((l) => hostMatches(siteOf(l.url), host) || hostMatches(host, siteOf(l.url))).length,
  };
}

/** Parse a sitemap XML document: a urlset of pages or an index of other sitemaps. */
function parseSitemap(xml) {
  const raw = String(xml == null ? '' : xml).slice(0, 2_000_000);
  const sitemaps = [];
  const indexRe = /<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi;
  let im;
  while ((im = indexRe.exec(raw)) && sitemaps.length < 100) {
    const loc = (im[1].match(/<loc\b[^>]*>([\s\S]*?)<\/loc>/i) || ['', ''])[1];
    const clean = normalizeUrl(collapse(decodeEntities(loc)));
    if (clean) sitemaps.push(clean);
  }
  if (sitemaps.length && /<sitemapindex\b/i.test(raw)) return { type: 'index', urls: [], sitemaps };
  const urls = [];
  const urlRe = /<url\b[^>]*>([\s\S]*?)<\/url>/gi;
  let um;
  while ((um = urlRe.exec(raw)) && urls.length < 5000) {
    const loc = (um[1].match(/<loc\b[^>]*>([\s\S]*?)<\/loc>/i) || ['', ''])[1];
    const lastmod = (um[1].match(/<lastmod\b[^>]*>([\s\S]*?)<\/lastmod>/i) || ['', ''])[1];
    const clean = normalizeUrl(collapse(decodeEntities(loc)));
    if (clean) urls.push({ loc: clean, lastmod: collapse(lastmod).slice(0, 40) });
  }
  return { type: 'urlset', urls, sitemaps: [] };
}

module.exports = { decodeEntities, stripTags, extractPage, parseSitemap, parseDate };
