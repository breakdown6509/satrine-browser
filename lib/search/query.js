'use strict';

// Query parser for Satine Search.
// Supported operators:
//   "exact phrase"   -term   +term   OR   site:example.com   -site:example.com
//   filetype:pdf     intitle:word   inurl:word   before:YYYY-MM-DD   after:YYYY-MM-DD   lang:en
// Anything else is a plain word. Operators are also understood by the Advanced search builder.

const { normalizeText, stem, words } = require('./text');

const MAX_QUERY_LENGTH = 256;
const MAX_TERMS = 16;
const OPERATOR_KEYS = new Set(['site', 'filetype', 'ext', 'intitle', 'inurl', 'before', 'after', 'lang']);

function cleanQuery(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH);
}

/** Split a query on the word OR outside of quotes. */
function splitOr(text) {
  const parts = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') { quoted = !quoted; current += ch; continue; }
    if (!quoted && /\s/.test(ch)) {
      const rest = text.slice(i);
      const m = rest.match(/^\s+OR\s+/i);
      if (m) { parts.push(current.trim()); current = ''; i += m[0].length - 1; continue; }
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts.length ? parts : [''];
}

/** Timestamp for before:/after: values (YYYY, YYYY-MM or YYYY-MM-DD). Returns 0 when invalid. */
function dateBound(value, mode) {
  const m = String(value || '').match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return 0;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : 0;
  const day = m[3] ? Number(m[3]) : 0;
  if (year < 1990 || year > 2100) return 0;
  if (month && (month < 1 || month > 12)) return 0;
  if (day && (day < 1 || day > 31)) return 0;
  if (mode === 'before') {
    if (!month) return Date.UTC(year + 1, 0, 1) - 1;
    if (!day) return Date.UTC(year, month, 1) - 1;
    return Date.UTC(year, month - 1, day, 23, 59, 59, 999);
  }
  if (!month) return Date.UTC(year, 0, 1);
  if (!day) return Date.UTC(year, month - 1, 1);
  return Date.UTC(year, month - 1, day);
}

/**
 * Parse one query without OR alternatives.
 * @returns {{ terms: string[], stems: string[], phrases: string[], required: string[], excluded: string[],
 *   site: string[], excludeSites: string[], filetype: string[], intitle: string[], inurl: string[],
 *   before: number, after: number, lang: string, operators: string[] }}
 */
function parseSimple(text) {
  const out = {
    terms: [], stems: [], phrases: [], required: [], excluded: [],
    site: [], excludeSites: [], filetype: [], intitle: [], inurl: [],
    before: 0, after: 0, lang: '', operators: [],
  };
  const addTerm = (word, required = false) => {
    const clean = normalizeText(word).replace(/[^a-z0-9'-]/g, '').replace(/^['-]+|['-]+$/g, '');
    if (!clean) return;
    if (out.terms.length < MAX_TERMS) out.terms.push(clean);
    if (required && out.required.length < 8) out.required.push(clean);
  };
  const src = String(text || '');
  const re = /"([^"]{1,80})"|(-?)([a-z][a-z0-9_-]{0,15}):("([^"]{1,120})"|[^\s]+)|(\S+)/gi;
  let m;
  while ((m = re.exec(src))) {
    if (m[1] != null) {
      const phrase = normalizeText(m[1]).replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
      if (phrase) {
        if (out.phrases.length < 6) out.phrases.push(phrase);
        out.operators.push('phrase');
        for (const w of phrase.split(' ')) addTerm(w);
      }
      continue;
    }
    if (m[3]) {
      const sign = m[2] || '';
      const key = m[3].toLowerCase();
      let value = m[4] || '';
      if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
      value = value.trim();
      if (!OPERATOR_KEYS.has(key) || !value) { addTerm(`${sign}${key}:${value}`); continue; }
      if (key === 'site') {
        const domain = value.toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '').replace(/^\*\./, '').replace(/^www\./, '');
        if (!domain || !/^[a-z0-9.-]+$/.test(domain)) continue;
        if (sign === '-') { out.excludeSites.push(domain); out.operators.push('-site'); } else { out.site.push(domain); out.operators.push('site'); }
      } else if (key === 'filetype' || key === 'ext') {
        const ext = value.toLowerCase().replace(/^\./, '').replace(/[^a-z0-9]/g, '').slice(0, 8);
        if (ext) { out.filetype.push(ext); out.operators.push('filetype'); }
      } else if (key === 'intitle' || key === 'inurl') {
        const word = normalizeText(value).replace(/[^a-z0-9'-]/g, '');
        if (word) { out[key].push(word); out.operators.push(key); }
      } else if (key === 'before' || key === 'after') {
        const t = dateBound(value, key);
        if (t) { out[key] = t; out.operators.push(key); }
      } else if (key === 'lang') {
        const code = value.toLowerCase().slice(0, 2).replace(/[^a-z]/g, '');
        if (code) { out.lang = code; out.operators.push('lang'); }
      }
      continue;
    }
    const word = m[6];
    if (!word) continue;
    if (word.startsWith('-') && word.length > 1) {
      const clean = normalizeText(word.slice(1)).replace(/[^a-z0-9'-]/g, '');
      if (clean && out.excluded.length < 10) { out.excluded.push(clean); out.operators.push('-'); }
      continue;
    }
    if (word.startsWith('+') && word.length > 1) { addTerm(word.slice(1), true); out.operators.push('+'); continue; }
    if (/^[a-z]+:\/\//i.test(word)) { addTerm(word.replace(/^[a-z]+:\/\//i, '')); continue; } // pasted address: search its words
    addTerm(word);
  }
  out.stems = [...new Set([...out.terms].map((t) => stem(t)).filter(Boolean))];
  return out;
}

/** Parse a full query, including OR alternatives. */
function parseQuery(raw) {
  const query = cleanQuery(raw);
  const parts = query ? splitOr(query) : [''];
  const alternatives = parts.map(parseSimple).filter((sub) => sub.terms.length || sub.phrases.length || sub.site.length || sub.excludeSites.length || sub.filetype.length || sub.before || sub.after || sub.intitle.length || sub.inurl.length || sub.lang || sub.excluded.length);
  const base = alternatives[0] || parseSimple('');
  const isEmpty = !alternatives.length || (!base.terms.length && !base.phrases.length && !base.site.length && !base.excludeSites.length && !base.filetype.length && !base.intitle.length && !base.inurl.length && !base.before && !base.after && !base.lang && !base.excluded.length);
  const highlightTerms = [...new Set(alternatives.flatMap((s) => s.terms))];
  const highlightPhrases = [...new Set(alternatives.flatMap((s) => s.phrases))];
  const operators = [...new Set(alternatives.flatMap((s) => s.operators))];
  if (alternatives.length > 1) operators.push('OR');
  return { raw: query, alternatives, alternativesCount: alternatives.length, isEmpty, highlightTerms, highlightPhrases, operators };
}

/** Describe the operators found in a query in plain words (for the results page). */
function describeQuery(parsed) {
  const parts = [];
  const sub = (parsed.alternatives && parsed.alternatives[0]) || {};
  if (sub.phrases && sub.phrases.length) parts.push(`exact phrase ${sub.phrases.map((p) => `“${p}”`).join(', ')}`);
  if (sub.excluded && sub.excluded.length) parts.push(`without ${sub.excluded.join(', ')}`);
  if (sub.site && sub.site.length) parts.push(`only on ${sub.site.join(', ')}`);
  if (sub.excludeSites && sub.excludeSites.length) parts.push(`not on ${sub.excludeSites.join(', ')}`);
  if (sub.filetype && sub.filetype.length) parts.push(`file type ${sub.filetype.join(', ')}`);
  if (sub.intitle && sub.intitle.length) parts.push(`title has ${sub.intitle.join(', ')}`);
  if (sub.inurl && sub.inurl.length) parts.push(`address has ${sub.inurl.join(', ')}`);
  if (sub.after) parts.push(`after ${new Date(sub.after).toISOString().slice(0, 10)}`);
  if (sub.before) parts.push(`before ${new Date(sub.before).toISOString().slice(0, 10)}`);
  if (sub.lang) parts.push(`language ${sub.lang}`);
  if (parsed.alternativesCount > 1) parts.push('any of the OR groups');
  return parts;
}

function queryWords(text) {
  return words(text);
}

module.exports = { MAX_QUERY_LENGTH, OPERATOR_KEYS, cleanQuery, splitOr, dateBound, parseSimple, parseQuery, describeQuery, queryWords };
