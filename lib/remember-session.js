'use strict';

const fs = require('fs');
const path = require('path');

const MAX_SESSION_COOKIES = 500;
const MAX_COOKIE_NAME = 256;
const MAX_COOKIE_VALUE = 8192;
const SAME_SITE_VALUES = ['unspecified', 'no_restriction', 'lax', 'strict'];

function validCookieDomain(domain) {
  const value = String(domain || '').trim().toLowerCase().replace(/^\./, '');
  if (!value || value.length > 253 || !/^[a-z0-9.-]+$/.test(value)) return '';
  return value;
}

function cleanCookiePath(value) {
  const cookiePath = String(value || '/');
  return cookiePath.startsWith('/') ? cookiePath.slice(0, 1024) : '/';
}

function cleanSameSite(value) {
  return SAME_SITE_VALUES.includes(value) ? value : 'unspecified';
}

function cleanRecord(record) {
  if (!record || typeof record !== 'object') return null;
  const domain = validCookieDomain(record.domain);
  const name = typeof record.name === 'string' ? record.name : '';
  const value = typeof record.value === 'string' ? record.value : '';
  if (!domain || !name || name.length > MAX_COOKIE_NAME || value.length > MAX_COOKIE_VALUE) return null;
  return {
    name,
    value,
    domain,
    path: cleanCookiePath(record.path),
    hostOnly: record.hostOnly !== false,
    secure: Boolean(record.secure),
    httpOnly: Boolean(record.httpOnly),
    sameSite: cleanSameSite(record.sameSite),
  };
}

function normalizeRecords(list, requireSession) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    if (requireSession && (!item || item.session !== true)) continue;
    const record = cleanRecord(item);
    if (!record) continue;
    const key = `${record.domain}|${record.name}|${record.path}|${record.hostOnly ? 'h' : 'd'}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(record);
    if (out.length >= MAX_SESSION_COOKIES) break;
  }
  return out;
}

/** Keep only session cookies (no expiry date) in a small JSON-safe form. */
function sessionCookieRecords(cookies) {
  return normalizeRecords(cookies, true);
}

/** Validate cookie records loaded from disk. */
function cleanSessionCookieRecords(records) {
  return normalizeRecords(records, false);
}

/** Electron cookies.set() options that restore one saved session cookie. */
function cookieRestoreDetails(record) {
  const clean = cleanRecord(record);
  if (!clean) return null;
  const details = {
    url: `${clean.secure ? 'https' : 'http'}://${clean.domain}${clean.path}`,
    name: clean.name,
    value: clean.value,
    path: clean.path,
    secure: clean.secure,
    httpOnly: clean.httpOnly,
    sameSite: clean.sameSite,
  };
  if (!clean.hostOnly) details.domain = `.${clean.domain}`;
  return details;
}

/**
 * Encrypted local store for session cookies, so trusted sites (and all sites while Remember Me
 * is on) stay signed in across app starts. Like the Password Vault, there is no plain-text fallback.
 * This module has no Electron dependency; the caller passes safeStorage.
 */
class RememberSessionStore {
  constructor({ file, safeStorage = null, log = () => {} }) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.log = log;
  }

  encryptionAvailable() {
    try { return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable()); } catch (_) { return false; }
  }

  loadRecords() {
    try {
      if (!this.file || !fs.existsSync(this.file)) return [];
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!saved || saved.scheme !== 'safe' || typeof saved.data !== 'string') return [];
      if (!this.encryptionAvailable()) return [];
      const text = this.safeStorage.decryptString(Buffer.from(saved.data, 'base64'));
      const parsed = JSON.parse(text);
      return cleanSessionCookieRecords(Array.isArray(parsed) ? parsed : parsed && parsed.cookies);
    } catch (err) {
      this.log(`remember session load error: ${err.message}`);
      return [];
    }
  }

  saveRecords(records) {
    if (!this.encryptionAvailable()) {
      this.log('remember session save skipped: secure storage is not available.');
      return false;
    }
    try {
      const clean = cleanSessionCookieRecords(records);
      const data = this.safeStorage.encryptString(JSON.stringify({ cookies: clean })).toString('base64');
      if (this.file) {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp-${process.pid}`;
        fs.writeFileSync(tmp, JSON.stringify({ version: 1, scheme: 'safe', data }), 'utf8');
        fs.renameSync(tmp, this.file);
      }
      return true;
    } catch (err) {
      this.log(`remember session save error: ${err.message}`);
      return false;
    }
  }
}

module.exports = {
  sessionCookieRecords,
  cleanSessionCookieRecords,
  cookieRestoreDetails,
  RememberSessionStore,
  MAX_SESSION_COOKIES,
};
