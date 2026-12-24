'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SCRYPT_KEYLEN = 64;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30000;

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const idx = BASE32.indexOf(char);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotp(secret, timeMs = Date.now(), period = 30, digits = 6) {
  const key = base32Decode(secret);
  if (!key.length) return '';
  let counter = Math.floor(timeMs / 1000 / period);
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  counterBuf.writeUInt32BE(high >>> 0, 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

function safeEqualText(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  try { return crypto.timingSafeEqual(bufA, bufB); } catch (_) { return false; }
}

/** Verify a 6-digit authenticator code. Allows one time step before and after for clock drift. */
function verifyTotp(secret, code, timeMs = Date.now(), window = 1, period = 30) {
  const clean = String(code == null ? '' : code).trim();
  if (!/^\d{6}$/.test(clean)) return false;
  for (let step = -window; step <= window; step += 1) {
    const candidate = generateTotp(secret, timeMs + step * period * 1000, period, 6);
    if (candidate && safeEqualText(candidate, clean)) return true;
  }
  return false;
}

function totpUri(secret, label = 'Satrine Vault:user', issuer = 'Satrine') {
  return `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Read a one-time code setup key from a saved login. Accepts a Base32 key or an
 * otpauth://totp/... link that uses the same SHA1, 6-digit, 30-second codes as generateTotp.
 * Returns { ok: true, secret } with a clean Base32 key, or { ok: false, error }.
 */
function normalizeTotpSecret(input) {
  let raw = String(input == null ? '' : input).trim();
  if (!raw) return { ok: false, error: 'Enter a one-time code setup key or an otpauth:// link.' };
  if (raw.length > 2048) return { ok: false, error: 'That one-time code key is too long.' };
  if (/^otpauth:\/\//i.test(raw)) {
    let url;
    try { url = new URL(raw); } catch (_) { return { ok: false, error: 'That otpauth:// link could not be read. Paste the setup key instead.' }; }
    if (url.protocol !== 'otpauth:' || String(url.hostname || '').toLowerCase() !== 'totp') {
      return { ok: false, error: 'Only time-based one-time code links (otpauth://totp/...) work. Counter-based HOTP links are not supported.' };
    }
    if (String(url.searchParams.get('algorithm') || 'SHA1').toUpperCase() !== 'SHA1') {
      return { ok: false, error: 'Only authenticator keys with SHA1 codes work.' };
    }
    if (String(url.searchParams.get('digits') || '6') !== '6') return { ok: false, error: 'Only 6-digit authenticator codes work.' };
    if (String(url.searchParams.get('period') || '30') !== '30') return { ok: false, error: 'Only 30-second authenticator codes work.' };
    const encoder = String(url.searchParams.get('encoder') || '').toLowerCase();
    if (encoder && encoder !== '1') return { ok: false, error: 'Only standard authenticator links work. Steam Guard links use a different code type.' };
    raw = url.searchParams.get('secret') || '';
    if (!raw) return { ok: false, error: 'That otpauth:// link has no secret key.' };
  }
  const clean = raw.toUpperCase().replace(/[\s=-]/g, '');
  if (!clean) return { ok: false, error: 'Enter a one-time code setup key or an otpauth:// link.' };
  if (!/^[A-Z2-7]+$/.test(clean)) return { ok: false, error: 'A one-time code setup key uses only the letters A to Z and the numbers 2 to 7.' };
  const key = base32Decode(clean);
  if (key.length < 10) return { ok: false, error: 'That one-time code setup key is too short. Paste the full key from the website.' };
  if (key.length > 64) return { ok: false, error: 'That one-time code setup key is too long.' };
  return { ok: true, secret: clean };
}

/** Current code for a saved login, plus how long the code stays valid. */
function totpCodeState(secret, timeMs = Date.now(), period = 30) {
  const code = generateTotp(secret, timeMs, period, 6);
  if (!code) return null;
  const seconds = Math.floor(timeMs / 1000);
  return { code, secondsRemaining: period - (seconds % period), period };
}

/**
 * Local lock for the Password Vault. It stores only a scrypt hash of the master
 * password and a safeStorage-encrypted TOTP secret. Passwords stay in PasswordStore.
 * 2FA setup fails when secure storage is unavailable; the secret is never stored in Base64.
 */
class VaultLock {
  constructor({ file, safeStorage = null, log = () => {}, scrypt = null }) {
    this.file = file;
    this.safeStorage = safeStorage;
    this.log = log;
    this.scrypt = scrypt || ((password, salt) => crypto.scryptSync(password, salt, SCRYPT_KEYLEN));
    this.config = null;
    this.pendingTotpSecret = null;
    this.load();
  }

  encryptionAvailable() {
    try { return Boolean(this.safeStorage && this.safeStorage.isEncryptionAvailable()); } catch (_) { return false; }
  }

  encryptSecret(secret) {
    if (!this.encryptionAvailable()) return null;
    try {
      return { scheme: 'safe', data: this.safeStorage.encryptString(secret).toString('base64') };
    } catch (err) {
      this.log(`vault lock encrypt error: ${err.message}`);
      return null;
    }
  }

  decryptSecret(record) {
    if (!record || record.scheme !== 'safe' || typeof record.data !== 'string' || !this.encryptionAvailable()) return '';
    try {
      return this.safeStorage.decryptString(Buffer.from(record.data, 'base64'));
    } catch (err) {
      this.log(`vault lock decrypt error: ${err.message}`);
      return '';
    }
  }

  load() {
    this.config = null;
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!raw || typeof raw !== 'object') return;
      if (typeof raw.salt !== 'string' || !raw.salt || typeof raw.hash !== 'string' || !raw.hash) return;
      this.config = {
        version: 1,
        salt: raw.salt,
        hash: raw.hash,
        totpEnabled: Boolean(raw.totpEnabled && raw.totpSecret),
        totpSecret: raw.totpSecret && typeof raw.totpSecret === 'object' ? raw.totpSecret : null,
        failedAttempts: Number(raw.failedAttempts) || 0,
        lockedUntil: Number(raw.lockedUntil) || 0,
      };
      if (!this.config.totpEnabled) {
        this.config.totpEnabled = false;
        this.config.totpSecret = null;
      }
    } catch (err) {
      this.log(`vault lock load error: ${err.message}`);
      this.config = null;
    }
  }

  persist() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.config, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log(`vault lock save error: ${err.message}`);
      throw err;
    }
  }

  hasLock() {
    return Boolean(this.config && this.config.salt && this.config.hash);
  }

  status() {
    const lockedUntil = this.config && this.config.lockedUntil > Date.now() ? this.config.lockedUntil : 0;
    return {
      hasLock: this.hasLock(),
      totpEnabled: Boolean(this.hasLock() && this.config.totpEnabled),
      lockedUntil,
    };
  }

  validatePassword(password) {
    const value = String(password == null ? '' : password);
    if (value.length < 8) return { ok: false, error: 'Use at least 8 characters for the master password.' };
    if (value.length > 200) return { ok: false, error: 'The master password is too long.' };
    return { ok: true, password: value };
  }

  setup(password) {
    if (this.hasLock()) return { ok: false, error: 'The Password Vault already has a lock. Unlock it to change settings.' };
    const checked = this.validatePassword(password);
    if (!checked.ok) return checked;
    const salt = crypto.randomBytes(16).toString('hex');
    this.config = {
      version: 1,
      salt,
      hash: this.scrypt(checked.password, salt).toString('hex'),
      totpEnabled: false,
      totpSecret: null,
      failedAttempts: 0,
      lockedUntil: 0,
    };
    try {
      this.persist();
    } catch (_) {
      this.config = null;
      return { ok: false, error: 'Could not save the Password Vault lock.' };
    }
    return { ok: true };
  }

  recordFailure() {
    if (!this.config) return 0;
    this.config.failedAttempts = (this.config.failedAttempts || 0) + 1;
    if (this.config.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      this.config.failedAttempts = 0;
      this.config.lockedUntil = Date.now() + LOCKOUT_MS;
    }
    try { this.persist(); } catch (_) { /* keep the in-memory count */ }
    return this.config.lockedUntil > Date.now() ? this.config.lockedUntil : 0;
  }

  verifyPassword(password) {
    if (!this.hasLock()) return { ok: false, error: 'Set up the Password Vault lock first.' };
    const now = Date.now();
    if (this.config.lockedUntil > now) {
      const seconds = Math.max(1, Math.ceil((this.config.lockedUntil - now) / 1000));
      return { ok: false, error: `Too many wrong attempts. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.`, lockedUntil: this.config.lockedUntil };
    }
    const check = this.validatePassword(password);
    const supplied = String(password == null ? '' : password);
    let candidate = '';
    try { candidate = this.scrypt(supplied, this.config.salt).toString('hex'); } catch (_) { candidate = ''; }
    if (!check.ok || !candidate || !safeEqualText(candidate, this.config.hash)) {
      const lockedUntil = this.recordFailure();
      const error = lockedUntil ? 'Too many wrong attempts. Try again in 30 seconds.' : 'Wrong master password.';
      return { ok: false, error, lockedUntil };
    }
    if (this.config.failedAttempts || this.config.lockedUntil) {
      this.config.failedAttempts = 0;
      this.config.lockedUntil = 0;
      try { this.persist(); } catch (_) { /* ignore */ }
    }
    return { ok: true };
  }

  verifyUnlock(password, code = '') {
    const passwordResult = this.verifyPassword(password);
    if (!passwordResult.ok) return passwordResult;
    if (!this.config.totpEnabled) return { ok: true };
    const secret = this.decryptSecret(this.config.totpSecret);
    if (!secret) return { ok: false, needsTotp: true, error: 'The 2FA secret cannot be read on this computer.' };
    if (!String(code || '').trim()) return { ok: false, needsTotp: true, error: 'Enter the 6-digit code from your authenticator app.' };
    if (!verifyTotp(secret, code)) {
      const lockedUntil = this.recordFailure();
      return {
        ok: false,
        needsTotp: true,
        lockedUntil,
        error: lockedUntil ? 'Too many wrong attempts. Try again in 30 seconds.' : 'Wrong 6-digit code. Check the current code in your authenticator app.',
      };
    }
    return { ok: true };
  }

  beginTotpSetup() {
    if (!this.hasLock()) return { ok: false, error: 'Set up the Password Vault lock first.' };
    if (!this.encryptionAvailable()) return { ok: false, error: 'Secure storage is not available on this computer. 2FA cannot be saved safely.' };
    const secret = base32Encode(crypto.randomBytes(20));
    this.pendingTotpSecret = secret;
    return { ok: true, secret, uri: totpUri(secret) };
  }

  confirmTotpSetup(code) {
    if (!this.pendingTotpSecret) return { ok: false, error: 'Start 2FA setup first.' };
    if (!verifyTotp(this.pendingTotpSecret, code)) {
      return { ok: false, error: 'Wrong 6-digit code. Check that the code in your authenticator app is current.' };
    }
    if (!this.config) return { ok: false, error: 'Set up the Password Vault lock first.' };
    const encrypted = this.encryptSecret(this.pendingTotpSecret);
    if (!encrypted) return { ok: false, error: 'Secure storage is not available on this computer. 2FA cannot be saved safely.' };
    const before = { totpEnabled: this.config.totpEnabled, totpSecret: this.config.totpSecret };
    this.config.totpEnabled = true;
    this.config.totpSecret = encrypted;
    try {
      this.persist();
    } catch (_) {
      // Keep memory equal to the saved file and keep the pending secret, so the same code can be retried.
      this.config.totpEnabled = before.totpEnabled;
      this.config.totpSecret = before.totpSecret;
      return { ok: false, error: 'Could not save 2FA settings.' };
    }
    this.pendingTotpSecret = null;
    return { ok: true };
  }

  cancelTotpSetup() {
    this.pendingTotpSecret = null;
    return { ok: true };
  }

  disableTotp(password) {
    if (!this.hasLock()) return { ok: false, error: 'The Password Vault has no lock.' };
    const passwordResult = this.verifyPassword(password);
    if (!passwordResult.ok) return passwordResult;
    const before = { totpEnabled: this.config.totpEnabled, totpSecret: this.config.totpSecret, pendingTotpSecret: this.pendingTotpSecret };
    this.config.totpEnabled = false;
    this.config.totpSecret = null;
    this.pendingTotpSecret = null;
    try {
      this.persist();
    } catch (_) {
      this.config.totpEnabled = before.totpEnabled;
      this.config.totpSecret = before.totpSecret;
      this.pendingTotpSecret = before.pendingTotpSecret;
      return { ok: false, error: 'Could not save 2FA settings.' };
    }
    return { ok: true };
  }

  reset() {
    this.config = null;
    this.pendingTotpSecret = null;
    try {
      if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    } catch (err) {
      this.log(`vault lock reset error: ${err.message}`);
      return { ok: false, error: 'Could not reset the vault lock.' };
    }
    return { ok: true };
  }
}

module.exports = {
  VaultLock, base32Encode, base32Decode, generateTotp, verifyTotp, totpUri, normalizeTotpSecret, totpCodeState,
};
