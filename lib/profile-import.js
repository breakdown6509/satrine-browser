'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

/**
 * Profile import helpers: read supported browser settings and saved passwords
 * from other browsers without changing their files.
 *
 * Supported settings: homepage, bookmarks bar visibility, "ask where to save"
 * download option and custom download folder. Security settings such as Tor,
 * HTTPS-Only and tracker blocking are never imported.
 *
 * Saved passwords: Chromium-based browsers on Windows. Password values use
 * AES-256-GCM with a key from Local State wrapped by Windows DPAPI. Legacy
 * per-value DPAPI blobs are also supported. Chrome 127+ app-bound encryption
 * (v20) cannot be decrypted by another app, so those rows are reported as
 * unsupported. Firefox saved passwords (NSS key4.db) are not imported.
 */

function isWindowsAbsolutePath(value) {
  const text = String(value || '').trim();
  return /^[a-zA-Z]:[\\/]/.test(text) || /^\\\\[^\\]/.test(text);
}

function cleanHomepage(value) {
  const candidates = String(value || '').split('|').map((part) => part.trim()).filter(Boolean);
  for (const candidate of candidates) {
    if (!/^https?:\/\//i.test(candidate)) continue;
    try {
      const url = new URL(candidate);
      if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) {
        return url.toString().slice(0, 1000);
      }
    } catch (_) { /* skip invalid value */ }
  }
  return '';
}

/** Pick supported settings from a Chromium Preferences object (Chrome, Edge, Brave, Vivaldi, Opera). */
function parseChromiumPreferences(json) {
  const out = {};
  if (!json || typeof json !== 'object') return out;
  const usesNewTab = json.homepage_is_newtabpage === true;
  if (!usesNewTab) {
    const homepage = cleanHomepage(json.homepage);
    if (homepage) out.homepage = homepage;
  }
  if (json.bookmark_bar && typeof json.bookmark_bar.show_on_all_tabs === 'boolean') {
    out.showBookmarksBar = json.bookmark_bar.show_on_all_tabs;
  }
  if (json.download && typeof json.download.prompt_for_download === 'boolean') {
    out.askDownloadLocation = json.download.prompt_for_download;
  }
  if (json.download && typeof json.download.default_directory === 'string' && isWindowsAbsolutePath(json.download.default_directory)) {
    out.downloadDir = json.download.default_directory.trim();
  }
  return out;
}

function parseChromiumPreferencesFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  return parseChromiumPreferences(JSON.parse(fs.readFileSync(filePath, 'utf8')));
}

function parsePrefValue(raw) {
  const text = String(raw || '').trim();
  if (text === 'true') return true;
  if (text === 'false') return false;
  try { return JSON.parse(text); } catch (_) { return undefined; }
}

/** Pick supported settings from Firefox prefs.js text. */
function parseFirefoxPrefs(text) {
  const prefs = {};
  const pattern = /user_pref\(\s*"((?:[^"\\]|\\.)+)"\s*,\s*(.+?)\s*\);/g;
  let match;
  while ((match = pattern.exec(String(text || ''))) !== null) {
    const key = match[1].replace(/\\(.)/g, '$1');
    const value = parsePrefValue(match[2]);
    if (value !== undefined) prefs[key] = value;
  }
  const out = {};
  if (typeof prefs['browser.startup.homepage'] === 'string') {
    const homepage = cleanHomepage(prefs['browser.startup.homepage']);
    if (homepage) out.homepage = homepage;
  }
  const visibility = prefs['browser.toolbars.bookmarks.visibility'];
  if (visibility === 'always' || visibility === 'never' || visibility === 'newtab') {
    out.showBookmarksBar = visibility === 'always';
  }
  if (typeof prefs['browser.download.useDownloadDir'] === 'boolean') {
    out.askDownloadLocation = !prefs['browser.download.useDownloadDir'];
  }
  if (prefs['browser.download.folderList'] === 2 && typeof prefs['browser.download.dir'] === 'string'
    && isWindowsAbsolutePath(prefs['browser.download.dir'])) {
    out.downloadDir = prefs['browser.download.dir'].trim();
  }
  return out;
}

function parseFirefoxPrefsFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return {};
  return parseFirefoxPrefs(fs.readFileSync(filePath, 'utf8'));
}

/** Decrypt a Windows DPAPI blob for the current user and return the raw bytes. */
function dpapiUnprotect(buffer) {
  if (process.platform !== 'win32') return null;
  try {
    const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
    if (!input.length || input.length > 1024 * 1024) return null;
    const b64 = input.toString('base64');
    const script = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String('${b64}'); $r=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser); [Convert]::ToBase64String($r)`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true,
      timeout: 15000,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const text = String(out || '').trim().split(/\r?\n/).filter(Boolean).pop() || '';
    if (!text) return null;
    const result = Buffer.from(text, 'base64');
    return result.length ? result : null;
  } catch (_) {
    return null;
  }
}

function loadChromiumKey(localStateFile, decryptDpapi) {
  if (!localStateFile || !fs.existsSync(localStateFile) || typeof decryptDpapi !== 'function') return null;
  try {
    const json = JSON.parse(fs.readFileSync(localStateFile, 'utf8'));
    const encoded = json && json.os_crypt && json.os_crypt.encrypted_key;
    if (typeof encoded !== 'string' || !encoded) return null;
    const withHeader = Buffer.from(encoded, 'base64');
    if (withHeader.subarray(0, 5).toString('latin1') !== 'DPAPI') return null;
    const key = decryptDpapi(withHeader.subarray(5));
    if (!key || key.length !== 32) return null;
    return Buffer.from(key);
  } catch (_) {
    return null;
  }
}

function decodePassword(buffer) {
  if (!buffer || !buffer.length) return '';
  let text = buffer.toString('utf8').replace(/\u0000+$/, '');
  if (text.includes('\uFFFD')) {
    const utf16 = buffer.toString('utf16le').replace(/\u0000+$/, '');
    if (!utf16.includes('\uFFFD')) text = utf16;
  }
  return text;
}

/**
 * Decrypt one Chromium password_value blob.
 * Returns { ok: true, value } or { ok: false, reason: 'empty' | 'unsupported' | 'failed' }.
 */
function decryptChromiumValue(buffer, key, decryptDpapi = dpapiUnprotect) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) return { ok: false, reason: 'empty' };
  const prefix = buffer.subarray(0, 3).toString('latin1');
  if (prefix === 'v10' || prefix === 'v11') {
    if (!key || key.length !== 32 || buffer.length < 3 + 12 + 16) return { ok: false, reason: 'failed' };
    try {
      const nonce = buffer.subarray(3, 15);
      const tag = buffer.subarray(buffer.length - 16);
      const ciphertext = buffer.subarray(15, buffer.length - 16);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      const value = decodePassword(plain);
      return value ? { ok: true, value } : { ok: false, reason: 'empty' };
    } catch (_) {
      return { ok: false, reason: 'failed' };
    }
  }
  if (prefix === 'v20') return { ok: false, reason: 'unsupported' };
  if (typeof decryptDpapi === 'function') {
    const plain = decryptDpapi(buffer);
    if (plain && plain.length) {
      const value = decodePassword(plain);
      if (value) return { ok: true, value };
    }
  }
  return { ok: false, reason: 'failed' };
}

async function withSqliteCopy(dbPath, fn) {
  const helper = require('./bookmarks-import');
  return helper.withSqliteCopy(dbPath, fn);
}

/** Count saved login rows that have an encrypted password (for the import profile list). */
async function countChromiumPasswords(dbPath) {
  if (!dbPath || !fs.existsSync(dbPath)) return 0;
  try {
    return await withSqliteCopy(dbPath, (db) => {
      const result = db.exec('SELECT COUNT(*) FROM logins WHERE COALESCE(blacklisted_by_user, 0) = 0 AND length(password_value) > 0');
      if (!result.length || !result[0].values.length) return 0;
      return Number(result[0].values[0][0]) || 0;
    });
  } catch (_) {
    return 0;
  }
}

/** Normalize a host from origin_url or signon_realm without importing the vault module. */
function hostFromUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch (_) { return ''; }
}

/**
 * Read and decrypt saved passwords from a Chromium Login Data database.
 * The database is copied to a temp folder first, so a running browser is not locked.
 */
async function readChromiumPasswords({ dbPath, localStateFile = '', decryptDpapi = dpapiUnprotect } = {}) {
  const result = { credentials: [], rowsSeen: 0, skipped: 0, failed: 0, unsupported: 0 };
  if (!dbPath || !fs.existsSync(dbPath)) return result;
  const key = loadChromiumKey(localStateFile, decryptDpapi);
  try {
    await withSqliteCopy(dbPath, (db) => {
      let rows = [];
      try {
        const data = db.exec('SELECT origin_url, signon_realm, username_value, hex(password_value), blacklisted_by_user FROM logins');
        if (data.length) rows = data[0].values || [];
      } catch (_) {
        return;
      }
      for (const row of rows) {
        result.rowsSeen += 1;
        const [originUrl, signonRealm, usernameRaw, passwordHex, blacklisted] = row;
        if (Number(blacklisted) === 1) { result.skipped += 1; continue; }
        if (!passwordHex) { result.skipped += 1; continue; }
        const host = hostFromUrl(originUrl) || hostFromUrl(signonRealm);
        if (!host || host.length > 253) { result.skipped += 1; continue; }
        const blob = Buffer.from(String(passwordHex), 'hex');
        const decrypted = decryptChromiumValue(blob, key, decryptDpapi);
        if (!decrypted.ok) {
          if (decrypted.reason === 'unsupported') result.unsupported += 1;
          else if (decrypted.reason === 'failed') result.failed += 1;
          else result.skipped += 1;
          continue;
        }
        if (decrypted.value.length > 1000) { result.skipped += 1; continue; }
        const username = String(usernameRaw || '').trim().slice(0, 300);
        result.credentials.push({
          site: host,
          host,
          username,
          password: decrypted.value,
          origin: String(originUrl || signonRealm || '').slice(0, 500),
        });
      }
    });
  } catch (_) {
    // Leave result empty; caller reports 0 passwords.
  }
  return result;
}

module.exports = {
  parseChromiumPreferences,
  parseChromiumPreferencesFile,
  parseFirefoxPrefs,
  parseFirefoxPrefsFile,
  decryptChromiumValue,
  loadChromiumKey,
  countChromiumPasswords,
  readChromiumPasswords,
  dpapiUnprotect,
};
