'use strict';

// Full-text index (BM25 over weighted fields) and quality / spam heuristics for Satine Search.
// Satine's own code: no external search engine, no external index library.

const { tokenize, words, normalizeText } = require('./text');

const K1 = 1.2;
const B = 0.75;
const FIELD_WEIGHTS = { title: 4, headings: 2.5, description: 2, url: 1.5, body: 1 };

const SPAM_WORDS = /\b(casino|viagra|cialis|porn|xxx|escort|camgirl|payday ?loans?|buy followers|cheap meds|replica watches|crypto airdrop|binary options)\b/i;
const ADULT_WORDS = /\b(porn|pornography|xxx|hentai|nude|nudes|escort|escorts|camgirl|sex cam|erotic|milf|onlyfans)\b/i;

/** Heuristic quality and spam signals for one page. Each signal is a short plain-words reason. */
function spamSignals(doc) {
  const signals = [];
  const host = String(doc.host || '');
  const title = String(doc.title || '');
  const url = String(doc.url || '');
  const textWords = words(doc.text || '').filter((w) => w.length > 2);
  const titleWords = words(title);
  if (textWords.length >= 80) {
    const counts = new Map();
    for (const w of textWords) counts.set(w, (counts.get(w) || 0) + 1);
    const top = Math.max(...counts.values());
    if (top / textWords.length > 0.16) signals.push('repeated words in the text (keyword stuffing)');
  }
  if (titleWords.length >= 6) {
    const counts = new Map();
    for (const w of titleWords) counts.set(w, (counts.get(w) || 0) + 1);
    if (Math.max(...counts.values()) >= 4) signals.push('repeated words in the title');
  }
  if (titleWords.length > 22) signals.push('very long title');
  if (Array.isArray(doc.links) && doc.links.length >= 60 && textWords.length < doc.links.length * 2) signals.push('too many links for its text (link list pattern)');
  if (!doc.metadataOnly && (doc.wordCount || 0) > 0 && doc.wordCount < 45 && (doc.links || []).length < 2) signals.push('very little text');
  if (SPAM_WORDS.test(title) || SPAM_WORDS.test(url)) signals.push('spam words in the title or address');
  const hostDashes = (host.match(/-/g) || []).length;
  if (hostDashes >= 4 || /\d{6,}/.test(host)) signals.push('unusual domain name');
  return signals;
}

/** Simple adult-content heuristic for SafeSearch. */
function isAdult(doc) {
  const hay = `${doc.url || ''} ${doc.title || ''} ${doc.description || ''}`.slice(0, 2000);
  return ADULT_WORDS.test(hay);
}

class TextIndex {
  constructor() {
    this.docs = new Map(); // url -> { len }
    this.postings = new Map(); // token -> Map(url -> weighted tf)
    this.docTokens = new Map(); // url -> string[]
    this.docSurface = new Map(); // url -> Map(word -> count)
    this.surfaceCounts = new Map(); // word -> number of pages that use it
    this.totalLen = 0;
    this.totalDocs = 0;
  }

  fieldTokens(doc) {
    let pathText = '';
    try { pathText = decodeURIComponent(new URL(doc.url).pathname.replace(/[\/_-]+/g, ' ')); } catch (_) { pathText = ''; }
    return {
      title: tokenize(doc.title || ''),
      headings: tokenize((doc.headings || []).join(' ')),
      description: tokenize(doc.description || ''),
      url: tokenize(`${doc.host || ''} ${pathText}`),
      body: tokenize(String(doc.text || '').slice(0, 30000)),
    };
  }

  surfaceOf(doc) {
    const counts = new Map();
    const source = `${doc.title || ''} ${(doc.headings || []).slice(0, 8).join(' ')} ${String(doc.text || '').slice(0, 4000)}`;
    for (const w of words(source)) {
      if (w.length < 3 || /^\d+$/.test(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    return counts;
  }

  add(doc) {
    if (this.docs.has(doc.url)) this.remove(doc.url);
    const fields = this.fieldTokens(doc);
    const tf = new Map();
    let len = 0;
    for (const [field, tokens] of Object.entries(fields)) {
      len += tokens.length;
      const weight = FIELD_WEIGHTS[field];
      for (const token of tokens) tf.set(token, (tf.get(token) || 0) + weight);
    }
    for (const [token, weighted] of tf) {
      let list = this.postings.get(token);
      if (!list) { list = new Map(); this.postings.set(token, list); }
      list.set(doc.url, weighted);
    }
    this.docTokens.set(doc.url, [...tf.keys()]);
    this.docs.set(doc.url, { len: Math.max(1, len) });
    this.totalLen += Math.max(1, len);
    this.totalDocs += 1;
    const surface = this.surfaceOf(doc);
    this.docSurface.set(doc.url, surface);
    for (const w of surface.keys()) this.surfaceCounts.set(w, (this.surfaceCounts.get(w) || 0) + 1);
  }

  remove(url) {
    const info = this.docs.get(url);
    if (!info) return false;
    for (const token of this.docTokens.get(url) || []) {
      const list = this.postings.get(token);
      if (!list) continue;
      list.delete(url);
      if (!list.size) this.postings.delete(token);
    }
    this.docTokens.delete(url);
    this.docs.delete(url);
    this.totalLen -= info.len;
    this.totalDocs -= 1;
    const surface = this.docSurface.get(url);
    if (surface) {
      for (const w of surface.keys()) {
        const left = (this.surfaceCounts.get(w) || 0) - 1;
        if (left > 0) this.surfaceCounts.set(w, left); else this.surfaceCounts.delete(w);
      }
      this.docSurface.delete(url);
    }
    return true;
  }

  clear() {
    this.docs.clear();
    this.postings.clear();
    this.docTokens.clear();
    this.docSurface.clear();
    this.surfaceCounts.clear();
    this.totalLen = 0;
    this.totalDocs = 0;
  }

  /**
   * BM25 score for each page that contains at least one of the stems.
   * weights (optional Map stem -> number) gives a typed word 1 and a synonym less than 1.
   */
  search(stems, weights = null) {
    const scores = new Map();
    const n = this.totalDocs;
    if (!n) return scores;
    const avgLen = this.totalLen / n || 1;
    const weighted = weights && typeof weights.get === 'function';
    for (const token of new Set(stems)) {
      const list = this.postings.get(token);
      if (!list || !list.size) continue;
      const weight = weighted && weights.has(token) ? Number(weights.get(token)) : 1;
      if (!(weight > 0)) continue;
      const df = list.size;
      const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
      for (const [url, tf] of list) {
        const info = this.docs.get(url);
        const len = info ? info.len : avgLen;
        const norm = (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (len / avgLen)));
        scores.set(url, (scores.get(url) || 0) + idf * norm * weight);
      }
    }
    return scores;
  }

  /** Number of term -> page entries in the inverted index (for the health panel). */
  postingCount() {
    let total = 0;
    for (const list of this.postings.values()) total += list.size;
    return total;
  }

  /** Words used in indexed pages (surface forms) with the number of pages that use them. */
  vocabulary() {
    return [...this.surfaceCounts.entries()].map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count || (a.word < b.word ? -1 : 1));
  }

  /** Index-building helper kept small: is this page in the index? */
  has(url) {
    return this.docs.has(url);
  }
}

/** Small quality factor: substantial pages rank a little higher than thin ones. */
function qualityFactor(doc) {
  if (doc.metadataOnly) return 0.7;
  const wordsCount = doc.wordCount || 0;
  if (wordsCount >= 250) return 1.08;
  if (wordsCount >= 80) return 1;
  if (wordsCount >= 40) return 0.9;
  return 0.75;
}

/** Multiplier from the spam signals: 1 for clean pages, lower for each signal. */
function spamMultiplier(signals) {
  const n = Array.isArray(signals) ? signals.length : 0;
  return n ? Math.max(0.3, 1 - 0.25 * n) : 1;
}

module.exports = { K1, B, FIELD_WEIGHTS, SPAM_WORDS, ADULT_WORDS, spamSignals, isAdult, TextIndex, qualityFactor, spamMultiplier };
