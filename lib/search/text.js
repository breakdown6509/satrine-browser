'use strict';

// Text helpers for the Satine search engine (tokenizing, stemming, language detection,
// typo distance, near-duplicate fingerprints, snippets and HTML escaping).
// Pure functions only; no network and no disk access.

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by', 'can', 'could', 'did', 'do',
  'does', 'doing', 'for', 'from', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him',
  'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'me', 'more', 'most', 'my', 'no',
  'not', 'of', 'on', 'only', 'or', 'other', 'our', 'out', 'over', 'own', 'same', 'she', 'should', 'so',
  'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'then', 'there', 'these', 'they',
  'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what',
  'when', 'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your',
  'yours', 'about', 'after', 'all', 'also', 'any', 'because', 'before', 'between', 'both', 'each',
  'few', 'find', 'search', 'show', 'tell', 'top', 'best', 'near',
]);

// Common words used only to guess the language of a page (not removed from the index).
const LANGUAGE_WORDS = {
  en: ['the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with', 'this', 'are', 'from', 'was', 'or', 'be', 'by', 'not', 'have', 'it', 'on'],
  es: ['el', 'la', 'de', 'que', 'y', 'en', 'los', 'las', 'del', 'por', 'para', 'con', 'una', 'un', 'es', 'se', 'su', 'como', 'más', 'pero'],
  fr: ['le', 'la', 'les', 'de', 'des', 'et', 'en', 'un', 'une', 'du', 'que', 'est', 'pour', 'pas', 'dans', 'ce', 'sur', 'avec', 'plus', 'au'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'von', 'den', 'ein', 'eine', 'zu', 'auf', 'für', 'sich', 'dem', 'des', 'im', 'auch', 'werden'],
  pt: ['de', 'que', 'não', 'em', 'um', 'uma', 'para', 'com', 'os', 'as', 'do', 'da', 'dos', 'das', 'por', 'mais', 'como', 'mas', 'foi', 'ao'],
  it: ['il', 'di', 'che', 'la', 'per', 'un', 'una', 'con', 'non', 'sono', 'del', 'della', 'dei', 'da', 'in', 'su', 'come', 'anche', 'più', 'ma'],
  nl: ['de', 'het', 'een', 'van', 'en', 'in', 'is', 'dat', 'op', 'te', 'voor', 'met', 'zijn', 'niet', 'aan', 'er', 'ook', 'als', 'bij', 'maar'],
};
const SUPPORTED_LANGUAGES = Object.keys(LANGUAGE_WORDS);

function normalizeText(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"');
}

/** All plain words in a text, in order (a-z, 0-9). */
function words(value) {
  const m = normalizeText(value).match(/[a-z0-9]+/g);
  return m || [];
}

function undouble(s) {
  const last = s[s.length - 1];
  if (s.length > 3 && last === s[s.length - 2] && !/[aeiou]/.test(last) && !/[lsz]/.test(last)) return s.slice(0, -1);
  return s;
}

function stem(token) {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 5 && token.endsWith('ing')) return undouble(token.slice(0, -3));
  if (token.length > 4 && token.endsWith('ed')) return undouble(token.slice(0, -2));
  if (token.length > 3 && token.endsWith('es')) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

/** Index tokens: lower-case words without stop words, stemmed. */
function tokenize(value) {
  return words(value).filter((t) => t.length > 1 && !STOP_WORDS.has(t)).map(stem);
}

/** Guess the language from the words of a page. Returns '' when there is not enough evidence. */
function detectLanguage(text, hint) {
  const cleanHint = String(hint || '').toLowerCase().slice(0, 2);
  if (SUPPORTED_LANGUAGES.includes(cleanHint)) return cleanHint;
  const list = words(text).slice(0, 400);
  if (list.length < 12) return '';
  const scores = {};
  for (const word of list) {
    for (const [code, common] of Object.entries(LANGUAGE_WORDS)) {
      if (common.includes(word)) scores[code] = (scores[code] || 0) + 1;
    }
  }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] < 3) return '';
  const second = ranked[1] ? ranked[1][1] : 0;
  if (ranked[0][1] < second * 1.5) return '';
  return ranked[0][0];
}

/** Levenshtein distance, stopped early when it passes max. */
function editDistance(a, b, max = 2) {
  const s = String(a || '');
  const t = String(b || '');
  if (s === t) return 0;
  if (Math.abs(s.length - t.length) > max) return max + 1;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[t.length];
}

function fnv1a(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 64-bit SimHash of a token list as 16 hex characters (used for near-duplicate detection). */
function simhash(tokens) {
  const bits = new Array(64).fill(0);
  for (const token of tokens) {
    const a = fnv1a(token, 0x811c9dc5);
    const b = fnv1a(token, 0x9e3779b9);
    for (let i = 0; i < 32; i += 1) {
      bits[i] += (a >>> i) & 1 ? 1 : -1;
      bits[32 + i] += (b >>> i) & 1 ? 1 : -1;
    }
  }
  let out = 0n;
  for (let i = 0; i < 64; i += 1) if (bits[i] > 0) out |= 1n << BigInt(i);
  return out.toString(16).padStart(16, '0');
}

function hammingHex(a, b) {
  try {
    let x = BigInt(`0x${String(a)}`) ^ BigInt(`0x${String(b)}`);
    let count = 0;
    while (x) { x &= x - 1n; count += 1; }
    return count;
  } catch (_) {
    return 64;
  }
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Words to mark in a snippet: raw query words (without operators) and their stems. */
function highlightWords(terms = [], phrases = []) {
  const set = new Set();
  for (const phrase of phrases) for (const w of words(phrase)) if (w.length > 1) set.add(w);
  for (const term of terms) {
    for (const w of words(term)) {
      if (w.length > 1) { set.add(w); set.add(stem(w)); }
    }
  }
  return [...set].filter((w) => w.length > 1).sort((a, b) => b.length - a.length);
}

function markText(raw, wordsToMark) {
  const text = String(raw == null ? '' : raw);
  if (!wordsToMark.length) return escapeHtml(text);
  const re = new RegExp(`(${wordsToMark.map((w) => `${escapeRegExp(w)}[a-z0-9]*`).join('|')})`, 'gi');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    out += escapeHtml(text.slice(last, m.index)) + `<mark>${escapeHtml(m[0])}</mark>`;
    last = m.index + m[0].length;
    if (m[0].length === 0) re.lastIndex += 1;
  }
  return out + escapeHtml(text.slice(last));
}

/** Build a short snippet around the first matching word, plus an HTML version with <mark>. */
function makeSnippet(text, terms = [], phrases = [], maxLen = 220) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  const marks = highlightWords(terms, phrases);
  if (!clean) return { text: '', html: '' };
  if (clean.length <= maxLen) return { text: clean, html: markText(clean, marks) };
  let at = -1;
  const lower = normalizeText(clean);
  for (const w of marks) {
    const i = lower.indexOf(w);
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  let start = 0;
  if (at > maxLen * 0.6) {
    start = Math.max(0, at - 60);
    const space = clean.indexOf(' ', start);
    if (space > 0 && space < at) start = space + 1;
  }
  let end = Math.min(clean.length, start + maxLen);
  if (end < clean.length) {
    const space = clean.lastIndexOf(' ', end);
    if (space > start + maxLen * 0.5) end = space;
  }
  const piece = clean.slice(start, end).trim();
  const out = `${start > 0 ? '…' : ''}${piece}${end < clean.length ? '…' : ''}`;
  return { text: out, html: markText(out, marks) };
}

module.exports = {
  STOP_WORDS,
  SUPPORTED_LANGUAGES,
  normalizeText,
  words,
  stem,
  tokenize,
  detectLanguage,
  editDistance,
  simhash,
  hammingHex,
  escapeHtml,
  escapeRegExp,
  highlightWords,
  markText,
  makeSnippet,
};
