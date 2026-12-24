'use strict';

// Back up my Satrine / Restore my Satrine and the separate password-protected Password Vault backup.
// The one-file Satrine backup never contains Password Vault data or machine-only settings.
// The vault backup is a separate file encrypted with AES-256-GCM and a key derived from a
// backup password the user chooses (scrypt). This module has no Electron dependency.

const crypto = require('crypto');
const { cleanNote, cleanReminder, LIMITS } = require('./companion');

const APP_NAME = 'Satrine Browser';
const BACKUP_KIND = 'satrine-backup';
const VAULT_KIND = 'vault-backup';
const BACKUP_VERSION = 1;
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_VAULT_BACKUP_BYTES = 5 * 1024 * 1024;
const VAULT_PASSWORD_MIN = 8;
const HISTORY_LIMIT_DEFAULT = 5000;

// Settings that stay on this computer: local paths, the theme image file, routing choices,
// added extension code, Remember Me trusted websites and first-run markers.
// When a new machine-only or security-sensitive setting is added to DEFAULT_SETTINGS, add it here too.
const SETTINGS_SKIP_KEYS = Object.freeze([
  'firstRunComplete', 'welcomeSeen', 'voicePermissionGranted', 'extensionPaths', 'trustedSites',
  'torEnabled', 'vpnEnabled', 'themeBackground', 'themeBackgroundName', 'themeBackgroundVersion',
  'downloadDir', 'torrentSaveDir',
]);

const SCRYPT = Object.freeze({ N: 16384, r: 8, p: 1, keyLength: 32 });
const VAULT_AAD = Buffer.from(`satrine-vault-backup:${VAULT_KIND}:${BACKUP_VERSION}`, 'utf8');
const WRONG_VAULT_PASSWORD = 'That password cannot open this vault backup. Check the password and try again.';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
}

function cleanOneLine(value, max) {
  return cleanText(value, max).replace(/\s+/g, ' ');
}

function cleanWebUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch (_) { /* ignore */ }
  return '';
}

function cleanHistoryUrl(value) {
  const raw = String(value || '').trim();
  if (!/^(https?|satine):/i.test(raw)) return '';
  try { return new URL(raw).toString(); } catch (_) { return ''; }
}

function isSkippedSetting(key) {
  return SETTINGS_SKIP_KEYS.includes(key) || String(key).startsWith('themeBackground');
}

/** Settings allowed in a backup: personal preferences that are safe to move to another computer. */
function pickBackupSettings(settings) {
  const src = isPlainObject(settings) ? settings : {};
  const out = {};
  for (const key of Object.keys(src)) {
    if (isSkippedSetting(key)) continue;
    out[key] = clone(src[key]);
  }
  return out;
}

/** Settings from a backup that may be applied, in the default settings order. */
function pickRestorableSettings(backupSettings, defaultKeys) {
  const src = isPlainObject(backupSettings) ? backupSettings : {};
  const out = {};
  for (const key of Array.isArray(defaultKeys) ? defaultKeys : []) {
    if (isSkippedSetting(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(src, key)) continue;
    out[key] = clone(src[key]);
  }
  return out;
}

/** Count what a backup holds. Favorites are bookmarks marked to show on the homepage. */
function summarizeBackup(backup) {
  const b = isPlainObject(backup) ? backup : {};
  const bookmarks = Array.isArray(b.bookmarks) ? b.bookmarks : [];
  return {
    bookmarks: bookmarks.length,
    favorites: bookmarks.filter((item) => item && item.onHome === true).length,
    history: Array.isArray(b.history) ? b.history.length : 0,
    notes: Array.isArray(b.notes) ? b.notes.length : 0,
    reminders: Array.isArray(b.reminders) ? b.reminders.length : 0,
    settings: isPlainObject(b.settings) ? Object.keys(b.settings).length : 0,
  };
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : (many || `${one}s`)}`;
}

/** Short plain-language list of what a backup holds, for buttons and messages. */
function describeCounts(counts) {
  const c = isPlainObject(counts) ? counts : {};
  const n = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
  return `${plural(n(c.bookmarks), 'bookmark')} (${plural(n(c.favorites), 'homepage favorite')}), ${plural(n(c.history), 'history visit')}, ${plural(n(c.notes), 'note')}, ${plural(n(c.reminders), 'reminder')} and ${plural(n(c.settings), 'setting')}`;
}

/** Build the one-file Satrine backup. It never contains Password Vault data. */
function buildBackup({ bookmarks = [], history = [], notes = [], reminders = [], settings = {}, appVersion = '' } = {}, now = Date.now()) {
  const lists = {
    bookmarks: Array.isArray(bookmarks) ? clone(bookmarks) : [],
    history: Array.isArray(history) ? clone(history) : [],
    notes: Array.isArray(notes) ? clone(notes) : [],
    reminders: Array.isArray(reminders) ? clone(reminders) : [],
  };
  const picked = pickBackupSettings(settings);
  return {
    app: APP_NAME,
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: new Date(now).toISOString(),
    appVersion: String(appVersion || ''),
    vaultIncluded: false,
    counts: {
      bookmarks: lists.bookmarks.length,
      favorites: lists.bookmarks.filter((item) => item && item.onHome === true).length,
      history: lists.history.length,
      notes: lists.notes.length,
      reminders: lists.reminders.length,
      settings: Object.keys(picked).length,
    },
    bookmarks: lists.bookmarks,
    history: lists.history,
    notes: lists.notes,
    reminders: lists.reminders,
    settings: picked,
  };
}

/** Check that a file is a Satrine backup this version can restore. */
function parseBackup(input) {
  let raw = input;
  if (typeof raw === 'string') {
    if (raw.length > MAX_BACKUP_BYTES) return { ok: false, error: 'That file is too large to be a Satrine backup.' };
    try { raw = JSON.parse(raw); } catch (_) { return { ok: false, error: 'That file is not a Satrine backup.' }; }
  }
  if (!isPlainObject(raw)) return { ok: false, error: 'That file is not a Satrine backup.' };
  if (raw.app !== APP_NAME || raw.kind !== BACKUP_KIND) return { ok: false, error: 'That file is not a Satrine backup.' };
  if (raw.version !== BACKUP_VERSION) {
    return { ok: false, error: 'This Satrine backup was made by a different version of Satrine. Update Satrine and try again.' };
  }
  for (const key of ['bookmarks', 'history', 'notes', 'reminders']) {
    if (raw[key] !== undefined && !Array.isArray(raw[key])) return { ok: false, error: 'That Satrine backup is damaged.' };
  }
  if (raw.settings !== undefined && !isPlainObject(raw.settings)) return { ok: false, error: 'That Satrine backup is damaged.' };
  if (raw.bookmarks === undefined && raw.history === undefined && raw.notes === undefined && raw.reminders === undefined && raw.settings === undefined) {
    return { ok: false, error: 'That Satrine backup is empty.' };
  }
  const backup = {
    app: APP_NAME,
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : '',
    vaultIncluded: false,
    bookmarks: Array.isArray(raw.bookmarks) ? clone(raw.bookmarks) : [],
    history: Array.isArray(raw.history) ? clone(raw.history) : [],
    notes: Array.isArray(raw.notes) ? clone(raw.notes) : [],
    reminders: Array.isArray(raw.reminders) ? clone(raw.reminders) : [],
    settings: isPlainObject(raw.settings) ? clone(raw.settings) : {},
  };
  backup.counts = summarizeBackup(backup);
  return { ok: true, backup };
}

function cleanBookmarkForRestore(input, now) {
  const src = isPlainObject(input) ? input : {};
  const url = cleanWebUrl(src.url);
  if (!url) return null;
  let fallback = url;
  try { fallback = new URL(url).hostname || url; } catch (_) { /* ignore */ }
  const created = Number(src.createdAt);
  return {
    id: typeof src.id === 'string' && /^[a-z0-9-]{6,64}$/i.test(src.id) ? src.id : '',
    title: cleanOneLine(src.title, 300) || fallback,
    url,
    folder: cleanOneLine(src.folder, 200) || 'Bookmarks Bar',
    icon: cleanOneLine(src.icon, 2),
    onHome: src.onHome === true,
    createdAt: Number.isFinite(created) && created > 0 ? created : now,
  };
}

/**
 * Add missing backup bookmarks and restore homepage favorite flags. Bookmarks added after the
 * backup stay, and bookmarks already present keep their title and folder.
 */
function mergeBookmarksForRestore(existing, incoming, now = Date.now()) {
  const list = (Array.isArray(existing) ? existing : []).filter((item) => item && typeof item.url === 'string').map((item) => ({ ...item }));
  const byUrl = new Map();
  // Compare cleaned addresses, so https://example.com and https://example.com/ are the same bookmark.
  for (const item of list) {
    const key = cleanWebUrl(item.url) || item.url;
    if (!byUrl.has(key)) byUrl.set(key, item);
  }
  const ids = new Set(list.map((item) => item.id).filter(Boolean));
  const additions = [];
  let updated = 0;
  let favorites = 0;
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const item = cleanBookmarkForRestore(raw, now);
    if (!item) continue;
    const current = byUrl.get(item.url);
    if (current) {
      if (Boolean(current.onHome) !== item.onHome) {
        if (item.onHome) favorites += 1;
        current.onHome = item.onHome;
        updated += 1;
      }
      continue;
    }
    const id = item.id && !ids.has(item.id) ? item.id : crypto.randomUUID();
    ids.add(id);
    const fresh = { id, title: item.title, url: item.url, folder: item.folder, icon: item.icon, onHome: item.onHome, createdAt: item.createdAt };
    additions.push(fresh);
    if (fresh.onHome) favorites += 1;
    byUrl.set(cleanWebUrl(fresh.url) || fresh.url, fresh);
  }
  return { bookmarks: [...additions, ...list], added: additions.length, updated, favorites };
}

function cleanHistoryForRestore(input, now) {
  const src = isPlainObject(input) ? input : {};
  const url = cleanHistoryUrl(src.url);
  if (!url) return null;
  const visitedAt = Number(src.visitedAt);
  if (!Number.isFinite(visitedAt) || visitedAt <= 0) return null;
  let fallback = url;
  try { fallback = new URL(url).hostname || url; } catch (_) { /* ignore */ }
  return {
    id: typeof src.id === 'string' && /^[a-z0-9-]{6,64}$/i.test(src.id) ? src.id : '',
    url,
    title: cleanOneLine(src.title, 300) || fallback,
    visitedAt: Math.round(visitedAt) || now,
  };
}

/** Add backup history visits that are not on this computer yet, newest first. */
function mergeHistoryForRestore(existing, incoming, limit = HISTORY_LIMIT_DEFAULT, now = Date.now()) {
  const list = (Array.isArray(existing) ? existing : []).filter((item) => item && typeof item.url === 'string').map((item) => ({ ...item }));
  const seenIds = new Set(list.map((item) => item.id).filter(Boolean));
  const seenVisits = new Set(list.map((item) => `${item.url}|${Number(item.visitedAt) || 0}`));
  const additions = [];
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const item = cleanHistoryForRestore(raw, now);
    if (!item) continue;
    const visitKey = `${item.url}|${item.visitedAt}`;
    if ((item.id && seenIds.has(item.id)) || seenVisits.has(visitKey)) continue;
    const id = item.id && !seenIds.has(item.id) ? item.id : crypto.randomUUID();
    seenIds.add(id);
    seenVisits.add(visitKey);
    additions.push({ id, url: item.url, title: item.title, visitedAt: item.visitedAt });
  }
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.round(Number(limit)) : HISTORY_LIMIT_DEFAULT;
  const merged = [...list, ...additions].sort((a, b) => (Number(b.visitedAt) || 0) - (Number(a.visitedAt) || 0)).slice(0, max);
  const kept = new Set(merged);
  return { history: merged, added: additions.filter((item) => kept.has(item)).length };
}

/** Add backup notes that are not on this computer yet (same id or same words counts as already here). */
function mergeNotesForRestore(existing, incoming, now = Date.now()) {
  const list = (Array.isArray(existing) ? existing : []).filter(isPlainObject).map((item) => ({ ...item }));
  const ids = new Set(list.map((item) => item.id).filter(Boolean));
  const contentKeys = new Set(list.map((item) => `${String(item.title || '')}\n${String(item.body || '')}`));
  const additions = [];
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const cleaned = cleanNote(isPlainObject(raw) ? raw : {}, now);
    if (!cleaned) continue;
    const key = `${cleaned.title}\n${cleaned.body}`;
    if (cleaned.id && ids.has(cleaned.id)) continue;
    if (contentKeys.has(key)) continue;
    const note = { ...cleaned, id: cleaned.id && !ids.has(cleaned.id) ? cleaned.id : crypto.randomUUID() };
    ids.add(note.id);
    contentKeys.add(key);
    additions.push(note);
  }
  const merged = [...additions, ...list].sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)).slice(0, LIMITS.notes);
  const kept = new Set(merged);
  return { notes: merged, added: additions.filter((item) => kept.has(item)).length };
}

/** Add backup reminders that are not on this computer yet. Restored reminders can show again. */
function mergeRemindersForRestore(existing, incoming, now = Date.now()) {
  const list = (Array.isArray(existing) ? existing : []).filter(isPlainObject).map((item) => ({ ...item }));
  const ids = new Set(list.map((item) => item.id).filter(Boolean));
  const keys = new Set(list.map((item) => `${String(item.text || '')}|${String(item.url || '')}|${Number(item.dueAt) || 0}`));
  const additions = [];
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const cleaned = cleanReminder(isPlainObject(raw) ? raw : {}, now);
    if (!cleaned) continue;
    const key = `${cleaned.text}|${cleaned.url}|${cleaned.dueAt}`;
    if (cleaned.id && ids.has(cleaned.id)) continue;
    if (keys.has(key)) continue;
    const reminder = { ...cleaned, id: cleaned.id && !ids.has(cleaned.id) ? cleaned.id : crypto.randomUUID(), lastShownAt: 0, notifiedAt: 0, snoozedUntil: 0 };
    ids.add(reminder.id);
    keys.add(key);
    additions.push(reminder);
  }
  const merged = [...additions, ...list].sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)).slice(0, LIMITS.reminders);
  const kept = new Set(merged);
  return { reminders: merged, added: additions.filter((item) => kept.has(item)).length };
}

// ---------------------------------------------------------------------------
// Password Vault backup: its own file, locked with a password the user chooses
// ---------------------------------------------------------------------------

function cleanVaultEntry(input) {
  const src = isPlainObject(input) ? input : {};
  const host = cleanOneLine(src.host, 253).toLowerCase().replace(/^www\./, '');
  const password = typeof src.password === 'string' ? src.password : '';
  if (!host || !password || password.length > 1000) return null;
  return {
    site: cleanOneLine(src.site, 150) || host,
    host,
    username: cleanOneLine(src.username, 300),
    password,
    category: cleanOneLine(src.category, 40) || 'General',
    totp: typeof src.totp === 'string' ? cleanOneLine(src.totp, 300) : '',
  };
}

function normalizeVaultBackupEntries(entries) {
  const out = [];
  for (const raw of Array.isArray(entries) ? entries : []) {
    const entry = cleanVaultEntry(raw);
    if (entry) out.push(entry);
  }
  return out;
}

function deriveVaultKey(password, salt, params) {
  const maxmem = Math.max(64 * 1024 * 1024, 256 * params.N * params.r);
  return crypto.scryptSync(password, salt, params.keyLength, { N: params.N, r: params.r, p: params.p, maxmem });
}

/** Lock saved logins (with one-time code keys) in their own file with a backup password. */
function encryptVaultBackup(entries, password, now = Date.now()) {
  const clean = normalizeVaultBackupEntries(entries);
  if (!clean.length) return { ok: false, error: 'There are no saved logins to back up.' };
  const pass = typeof password === 'string' ? password : '';
  if (pass.length < VAULT_PASSWORD_MIN) return { ok: false, error: `Use a backup password with at least ${VAULT_PASSWORD_MIN} characters.` };
  if (pass.length > 200) return { ok: false, error: 'That backup password is too long.' };
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveVaultKey(pass, salt, SCRYPT);
  try {
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(VAULT_AAD);
    const plaintext = Buffer.from(JSON.stringify({ entries: clean }), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      ok: true,
      envelope: {
        app: APP_NAME,
        kind: VAULT_KIND,
        version: BACKUP_VERSION,
        exportedAt: new Date(now).toISOString(),
        count: clean.length,
        cipher: 'aes-256-gcm',
        kdf: 'scrypt',
        kdfParams: { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, keyLength: SCRYPT.keyLength },
        salt: salt.toString('base64'),
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        ciphertext: ciphertext.toString('base64'),
      },
    };
  } finally {
    key.fill(0);
  }
}

function readVaultEnvelope(input) {
  let raw = input;
  if (typeof raw === 'string') {
    if (raw.length > MAX_VAULT_BACKUP_BYTES) return { ok: false, error: 'That file is too large to be a Satrine vault backup.' };
    try { raw = JSON.parse(raw); } catch (_) { return { ok: false, error: 'That file is not a Satrine vault backup.' }; }
  }
  if (!isPlainObject(raw) || raw.app !== APP_NAME || raw.kind !== VAULT_KIND) {
    return { ok: false, error: 'That file is not a Satrine vault backup.' };
  }
  if (raw.version !== BACKUP_VERSION) {
    return { ok: false, error: 'This vault backup was made by a different version of Satrine. Update Satrine and try again.' };
  }
  const damaged = { ok: false, error: 'That Satrine vault backup is damaged.' };
  if (raw.cipher !== 'aes-256-gcm' || raw.kdf !== 'scrypt') return damaged;
  const p = isPlainObject(raw.kdfParams) ? raw.kdfParams : {};
  // Accept only the parameters Satrine writes, so a crafted file cannot make scrypt use huge memory or CPU time.
  if (Number(p.N) !== SCRYPT.N || Number(p.r) !== SCRYPT.r || Number(p.p) !== SCRYPT.p || Number(p.keyLength) !== SCRYPT.keyLength) {
    return damaged;
  }
  const salt = Buffer.from(String(raw.salt || ''), 'base64');
  const iv = Buffer.from(String(raw.iv || ''), 'base64');
  const tag = Buffer.from(String(raw.tag || ''), 'base64');
  const ciphertext = Buffer.from(String(raw.ciphertext || ''), 'base64');
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return damaged;
  return { ok: true, envelope: raw, salt, iv, tag, ciphertext, params: SCRYPT };
}

/** Open a vault backup file with the password that locked it. */
function decryptVaultBackup(input, password) {
  const parsed = readVaultEnvelope(input);
  if (!parsed.ok) return parsed;
  const pass = typeof password === 'string' ? password : '';
  if (!pass) return { ok: false, error: 'Type the password for this vault backup.' };
  let key = null;
  try {
    key = deriveVaultKey(pass, parsed.salt, parsed.params);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, parsed.iv);
    decipher.setAAD(VAULT_AAD);
    decipher.setAuthTag(parsed.tag);
    const plaintext = Buffer.concat([decipher.update(parsed.ciphertext), decipher.final()]);
    const data = JSON.parse(plaintext.toString('utf8'));
    if (!isPlainObject(data) || !Array.isArray(data.entries)) return { ok: false, error: 'That Satrine vault backup is damaged.' };
    const entries = normalizeVaultBackupEntries(data.entries);
    return { ok: true, entries, count: entries.length, exportedAt: typeof parsed.envelope.exportedAt === 'string' ? parsed.envelope.exportedAt : '' };
  } catch (_) {
    // A wrong password and a changed file both fail the AES-GCM check. Satrine cannot tell them apart.
    return { ok: false, error: WRONG_VAULT_PASSWORD };
  } finally {
    if (key) key.fill(0);
  }
}

function vaultEntryKey(entry) {
  const host = String(entry && entry.host || '').trim().toLowerCase().replace(/^www\./, '');
  return `${host}|${String(entry && entry.username || '').trim()}`;
}

/**
 * Plan how backup logins are merged into the vault that is open now. A login with the same
 * website and user name is updated only when its password, one-time code key, site name or
 * category changed. Other saved logins stay.
 */
function planVaultRestore(existing, incoming) {
  const byKey = new Map();
  for (const item of Array.isArray(existing) ? existing : []) {
    if (!item || typeof item.host !== 'string') continue;
    const key = vaultEntryKey(item);
    if (!byKey.has(key)) byKey.set(key, item);
  }
  const ops = [];
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const entry = cleanVaultEntry(raw);
    if (!entry) continue;
    const prev = byKey.get(vaultEntryKey(entry));
    if (!prev) { ops.push({ action: 'add', entry }); continue; }
    const prevTotp = typeof prev.totp === 'string' ? prev.totp : '';
    const sameContent = String(prev.password || '') === entry.password && prevTotp === entry.totp;
    const sameDetails = String(prev.site || '') === entry.site && String(prev.category || '') === entry.category;
    if (sameContent && sameDetails) ops.push({ action: 'same', id: prev.id, entry });
    else ops.push({ action: 'update', id: prev.id, entry });
  }
  return ops;
}

module.exports = {
  APP_NAME,
  BACKUP_KIND,
  VAULT_KIND,
  BACKUP_VERSION,
  MAX_BACKUP_BYTES,
  MAX_VAULT_BACKUP_BYTES,
  VAULT_PASSWORD_MIN,
  SETTINGS_SKIP_KEYS,
  pickBackupSettings,
  pickRestorableSettings,
  summarizeBackup,
  describeCounts,
  buildBackup,
  parseBackup,
  mergeBookmarksForRestore,
  mergeHistoryForRestore,
  mergeNotesForRestore,
  mergeRemindersForRestore,
  encryptVaultBackup,
  decryptVaultBackup,
  planVaultRestore,
};
