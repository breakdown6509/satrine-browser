'use strict';

// Small built-in synonym list for Satine Search.
// Each group is a set of common English words with the same or a close meaning.
// The links work in both directions. A synonym always counts less than a word the reader typed.

const SYNONYM_GROUPS = [
  ['car', 'automobile', 'vehicle'],
  ['buy', 'purchase'],
  ['cheap', 'affordable', 'inexpensive', 'budget'],
  ['fast', 'quick', 'rapid', 'speedy'],
  ['slow', 'sluggish'],
  ['job', 'career', 'employment'],
  ['doctor', 'physician'],
  ['hospital', 'clinic'],
  ['movie', 'film', 'cinema'],
  ['photo', 'picture', 'image'],
  ['beginner', 'novice', 'newbie'],
  ['start', 'begin', 'launch'],
  ['help', 'assist', 'aid'],
  ['error', 'mistake', 'fault'],
  ['child', 'kid'],
  ['big', 'large', 'huge'],
  ['small', 'tiny', 'little'],
  ['house', 'home'],
  ['price', 'cost'],
  ['learn', 'study'],
  ['build', 'create', 'make'],
  ['fix', 'repair', 'mend'],
  ['bike', 'bicycle'],
  ['tv', 'television'],
  ['phone', 'telephone'],
  ['sick', 'ill', 'unwell'],
  ['happy', 'glad', 'joyful'],
  ['remove', 'delete'],
  ['tutorial', 'lesson'],
  ['guide', 'manual', 'handbook'],
  ['moon', 'satellite'],
  ['answer', 'reply', 'response'],
];

const MAX_SYNONYMS_PER_TERM = 6;
const SYNONYM_MAP = new Map(); // word -> [other words in its group]

for (const group of SYNONYM_GROUPS) {
  for (const word of group) {
    let others = SYNONYM_MAP.get(word);
    if (!others) { others = []; SYNONYM_MAP.set(word, others); }
    for (const other of group) if (other !== word && !others.includes(other)) others.push(other);
  }
}

/** Related words for one word (empty when the word has no synonyms). */
function synonymsFor(word) {
  const key = String(word == null ? '' : word).toLowerCase().trim();
  if (!key) return [];
  const list = SYNONYM_MAP.get(key);
  return list ? list.slice(0, MAX_SYNONYMS_PER_TERM) : [];
}

/** A copy of the synonym groups (for tests and the health panel). */
function synonymGroups() {
  return SYNONYM_GROUPS.map((group) => group.slice());
}

/** Number of words that have at least one synonym. */
function synonymWordCount() {
  return SYNONYM_MAP.size;
}

module.exports = { SYNONYM_GROUPS, MAX_SYNONYMS_PER_TERM, synonymsFor, synonymGroups, synonymWordCount };
