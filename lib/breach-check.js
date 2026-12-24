'use strict';

/*
 * Breach check helper using the Pwned Passwords range API (k-anonymity).
 * Only the first five characters of a SHA-1 hash leave this computer.
 * The full password, user name and website address are never sent.
 */

const crypto = require('crypto');

function sha1Hex(value) {
  return crypto.createHash('sha1').update(String(value), 'utf8').digest('hex').toUpperCase();
}

function parseRangeResponse(body, suffix) {
  const wanted = String(suffix || '').toUpperCase();
  const lines = String(body || '').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [hashSuffix, countText] = trimmed.split(':');
    if (!hashSuffix || hashSuffix.toUpperCase() !== wanted) continue;
    const count = Number.parseInt(String(countText || '0').replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(count) && count > 0 ? count : 0;
  }
  return 0;
}

function prefixFor(password) {
  const hash = sha1Hex(password);
  return { prefix: hash.slice(0, 5), suffix: hash.slice(5) };
}

/**
 * Ask the range service how many times a password appears in known breaches.
 * fetchRange(prefix) must return the response text. Returns 0 when not found.
 */
async function breachCount(password, fetchRange, { cache = null } = {}) {
  if (typeof fetchRange !== 'function') throw new Error('A breach range service is not available.');
  const secret = String(password || '');
  if (!secret) return 0;
  const { prefix, suffix } = prefixFor(secret);
  let body;
  if (cache && cache.has(prefix)) body = cache.get(prefix);
  else {
    body = await fetchRange(prefix);
    if (typeof body !== 'string') throw new Error('The breach service returned an invalid response.');
    if (cache) cache.set(prefix, body);
  }
  return parseRangeResponse(body, suffix);
}

module.exports = { sha1Hex, prefixFor, parseRangeResponse, breachCount };
