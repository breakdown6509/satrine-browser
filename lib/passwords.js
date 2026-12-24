'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalizeCategory, suggestCategory } = require('./vault-tools');
const { normalizeTotpSecret } = require('./vault-lock');

/** Lower-case a host name and drop "www.". Returns '' for invalid hosts. */
function normalizeHost(input) {
  let value = String(input || '').trim().toLowerCase();
  if (!value) return '';
  if (value.includes('://')) {
    try { value = new URL(value).hostname; } catch (_) { return ''; }
  }
  value = value.replace(/\.$/, '').replace(/^www\./, '');
  if (!value || value.length > 253 || !/^[a-z0-9.-]+$/.test(value) || !value.includes('.')) return '';
  return value;
}

/** True when a saved login for entryHost may fill a form on pageHost. */
function hostMatches(entryHost, pageHost) {
  const saved = normalizeHost(entryHost);
  const page = normalizeHost(pageHost);
  if (!saved || !page) return false;
  if (saved === page) return true;
  return page.endsWith(`.${saved}`);
}

/**
 * Small encrypted local password vault. Passwords are encrypted with Electron
 * safeStorage (Windows DPAPI). When secure storage is unavailable, saving fails;
 * there is no plain-text or Base64 fallback. This module has no Electron dependency;
 * the caller passes safeStorage.
 */
class PasswordStore {
  constructor({ file, safeStorage = null, log = () => {} }) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.log = log;
    this.entries = [];
    this.load();
  }

  encryptionAvailable() {
    try { return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable()); } catch (_) { return false; }
  }

  encrypt(password) {
    if (!this.encryptionAvailable()) return null;
    try {
      return { scheme: 'safe', data: this.safeStorage.encryptString(password).toString('base64') };
    } catch (err) {
      this.log(`password encrypt error: ${err.message}`);
      return null;
    }
  }

  decrypt(record) {
    if (!record || record.scheme !== 'safe' || typeof record.data !== 'string' || !this.encryptionAvailable()) return '';
    try {
      return this.safeStorage.decryptString(Buffer.from(record.data, 'base64'));
    } catch (err) {
      this.log(`password decrypt error: ${err.message}`);
      return '';
    }
  }

  count() {
    return this.entries.length;
  }

  load() {
    this.entries = [];
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const list = raw && Array.isArray(raw.entries) ? raw.entries : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const host = normalizeHost(item.host || '');
        if (!host) continue;
        this.entries.push({
          id: String(item.id || crypto.randomUUID()),
          site: String(item.site || host).slice(0, 150),
          host,
          username: String(item.username || '').slice(0, 300),
          category: normalizeCategory(item.category),
          secret: item.secret && typeof item.secret === 'object' ? item.secret : null,
          totpSecret: item.totpSecret && typeof item.totpSecret === 'object' ? item.totpSecret : null,
          createdAt: Number(item.createdAt) || Date.now(),
          updatedAt: Number(item.updatedAt) || Date.now(),
        });
      }
    } catch (err) {
      this.log(`password vault load error: ${err.message}`);
      this.entries = [];
    }
  }

  persist() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const payload = { version: 1, entries: this.entries };
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log(`password vault save error: ${err.message}`);
      throw err;
    }
  }

  list() {
    const out = [];
    for (const item of this.entries) {
      const password = this.decrypt(item.secret);
      if (!password) continue;
      out.push({
        id: item.id, site: item.site, host: item.host, username: item.username, category: item.category || 'General', password,
        totp: Boolean(item.totpSecret && this.decrypt(item.totpSecret)), createdAt: item.createdAt, updatedAt: item.updatedAt,
      });
    }
    out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return out;
  }

  /** Decrypted logins for a password-protected vault backup (one-time code keys included as secrets). */
  listForBackup() {
    const out = [];
    for (const item of this.entries) {
      const password = this.decrypt(item.secret);
      if (!password) continue;
      out.push({
        id: item.id, site: item.site, host: item.host, username: item.username, category: item.category || 'General', password,
        totp: item.totpSecret ? (this.decrypt(item.totpSecret) || '') : '', createdAt: item.createdAt, updatedAt: item.updatedAt,
      });
    }
    out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return out;
  }

  forHost(pageHost) {
    return this.list().filter((item) => hostMatches(item.host, pageHost));
  }

  /** Decrypted Base32 one-time code key for a saved login, or '' when it has none. */
  totpSecretFor(id) {
    const item = this.entries.find((e) => e.id === id);
    if (!item || !item.totpSecret) return '';
    return this.decrypt(item.totpSecret);
  }

  save({ id, site, host, username, password, category, totp }) {
    const cleanHost = normalizeHost(host);
    if (!cleanHost) return { ok: false, error: 'Enter a valid website address, for example https://example.com.' };
    const secret = String(password || '');
    if (!secret) return { ok: false, error: 'Enter a password.' };
    if (secret.length > 1000) return { ok: false, error: 'That password is too long.' };
    const cleanUser = String(username || '').trim().slice(0, 300);
    const cleanSite = String(site || cleanHost).trim().slice(0, 150) || cleanHost;
    const now = Date.now();
    const encrypted = this.encrypt(secret);
    if (!encrypted) return { ok: false, error: 'Secure storage is not available on this computer. Satrine will not save passwords without encryption.' };
    // totp: undefined keeps the saved one-time code key, an empty value removes it, and any
    // other value replaces it after the key is checked.
    let nextTotp;
    let encryptedTotp = null;
    if (totp !== undefined && totp !== null && String(totp).trim() !== '') {
      const parsedTotp = normalizeTotpSecret(totp);
      if (!parsedTotp.ok) return { ok: false, error: parsedTotp.error };
      encryptedTotp = this.encrypt(parsedTotp.secret);
      if (!encryptedTotp) return { ok: false, error: 'Secure storage is not available on this computer. Satrine will not save one-time code keys without encryption.' };
      nextTotp = parsedTotp.secret;
    } else if (totp !== undefined) {
      nextTotp = null;
    }
    let target = id ? this.entries.find((e) => e.id === id) : null;
    if (!target) target = this.entries.find((e) => e.host === cleanHost && e.username === cleanUser) || null;
    const suppliedCategory = String(category || '').trim() ? normalizeCategory(category) : '';
    const isNew = !target;
    const beforeUpdate = isNew ? null : { ...target };
    if (target) {
      target.site = cleanSite;
      target.host = cleanHost;
      target.username = cleanUser;
      target.category = suppliedCategory || normalizeCategory(target.category);
      target.secret = encrypted;
      if (nextTotp !== undefined) target.totpSecret = encryptedTotp;
      target.updatedAt = now;
    } else {
      target = {
        id: crypto.randomUUID(), site: cleanSite, host: cleanHost, username: cleanUser,
        category: suppliedCategory || suggestCategory(cleanHost, cleanSite),
        secret: encrypted, totpSecret: encryptedTotp, createdAt: now, updatedAt: now,
      };
      this.entries.unshift(target);
    }
    try {
      this.persist();
    } catch (err) {
      // Keep the list equal to the saved file when the write fails.
      if (isNew) this.entries = this.entries.filter((e) => e !== target);
      else Object.assign(target, beforeUpdate);
      return { ok: false, error: 'Could not save the password vault.' };
    }
    return {
      ok: true,
      entry: { id: target.id, site: target.site, host: target.host, username: target.username, category: target.category || 'General', password: secret, totp: Boolean(target.totpSecret), createdAt: target.createdAt, updatedAt: target.updatedAt },
    };
  }

  remove(id) {
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== before) {
      try { this.persist(); } catch (_) { return { ok: false, error: 'Could not save the password vault.' }; }
    }
    return { ok: true };
  }

  /** Erase every saved login. Used only by an explicit vault reset when the master password is lost. */
  clearAll() {
    const removed = this.entries.length;
    this.entries = [];
    try {
      this.persist();
    } catch (_) {
      return { ok: false, removed: 0, error: 'Could not erase the password vault.' };
    }
    return { ok: true, removed };
  }
}

module.exports = { PasswordStore, normalizeHost, hostMatches };
