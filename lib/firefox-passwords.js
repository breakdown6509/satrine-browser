'use strict';

const fs = require('fs');
const crypto = require('crypto');

/**
 * Read saved passwords from Firefox and Firefox-based browser profiles.
 *
 * Firefox stores encrypted logins in logins.json and the wrapping key in key4.db.
 * This module supports the modern key4 format:
 *  - PBES2 (PBKDF2-HMAC-SHA256 + AES-256-CBC) and legacy PBE-SHA1-3DES key wrapping
 *  - legacy 3DES-CBC and Firefox 144+ AES-256-CBC login encryption
 * A profile with a Primary Password cannot be decrypted without that password, so its
 * rows are reported as unsupported. Other browser files are copied before reading and
 * are never changed.
 */

const CKA_ID_HEX = 'f8000000000000000000000000000001';
const OID_PBES2 = '2a864886f70d01050d';
const OID_PBKDF2 = '2a864886f70d01050c';
const OID_HMAC_SHA256 = '2a864886f70d0209';
const OID_AES_256_CBC = '60864801650304012a';
const OID_3DES_CBC = '2a864886f70d0307';
const OID_PBE_SHA1_3DES = '2a864886f70d010c050103';

function withSqliteCopy(dbPath, fn) {
  const helper = require('./bookmarks-import');
  return helper.withSqliteCopy(dbPath, fn);
}

function hostFromUrl(value) {
  try {
    const u = new URL(String(value || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || host.length > 253 || !host.includes('.')) return '';
    return host;
  } catch (_) {
    return '';
  }
}

function readDerNode(buffer, offset = 0) {
  if (!buffer || offset + 2 > buffer.length) throw new Error('Short ASN.1 data');
  const tag = buffer[offset];
  let length = buffer[offset + 1];
  let header = 2;
  if (length & 0x80) {
    const count = length & 0x7f;
    if (!count || count > 4 || offset + 2 + count > buffer.length) throw new Error('Bad ASN.1 length');
    length = 0;
    for (let i = 0; i < count; i += 1) length = (length * 256) + buffer[offset + 2 + i];
    header = 2 + count;
  }
  const contentStart = offset + header;
  const end = contentStart + length;
  if (length < 0 || end > buffer.length) throw new Error('Truncated ASN.1 data');
  return { tag, content: buffer.subarray(contentStart, end), end };
}

function readDerChildren(buffer) {
  const out = [];
  let offset = 0;
  while (offset < buffer.length) {
    const node = readDerNode(buffer, offset);
    out.push(node);
    offset = node.end;
  }
  return out;
}

function derInteger(node) {
  let value = 0;
  for (const byte of node.content) value = (value * 256) + byte;
  return value;
}

function stripPkcs7(buffer) {
  if (!buffer || !buffer.length) return buffer;
  const pad = buffer[buffer.length - 1];
  if (pad < 1 || pad > 16 || pad > buffer.length) return buffer;
  for (let i = buffer.length - pad; i < buffer.length; i += 1) {
    if (buffer[i] !== pad) return buffer;
  }
  return buffer.subarray(0, buffer.length - pad);
}

/** Derive key material from a Firefox PBE structure. Returns a Buffer or null. */
function decryptPbe(derBuffer, globalSalt, masterPassword = Buffer.alloc(0)) {
  try {
    const top = readDerNode(derBuffer, 0);
    if (top.tag !== 0x30) return null;
    const parts = readDerChildren(top.content);
    if (parts.length < 2 || parts[0].tag !== 0x30 || parts[1].tag !== 0x04) return null;
    const algChildren = readDerChildren(parts[0].content);
    if (algChildren.length < 2 || algChildren[0].tag !== 0x06) return null;
    const oid = algChildren[0].content.toString('hex');
    const encrypted = parts[1].content;

    if (oid === OID_PBE_SHA1_3DES) {
      const params = readDerChildren(algChildren[1].content);
      if (!params.length || params[0].tag !== 0x04) return null;
      const entrySalt = params[0].content;
      const hp = crypto.createHash('sha1').update(globalSalt).update(masterPassword).digest();
      const paddedSalt = Buffer.alloc(20);
      entrySalt.copy(paddedSalt, 0, 0, Math.min(20, entrySalt.length));
      const chp = crypto.createHash('sha1').update(hp).update(entrySalt).digest();
      const k1 = crypto.createHmac('sha1', chp).update(paddedSalt).update(entrySalt).digest();
      const tk = crypto.createHmac('sha1', chp).update(paddedSalt).digest();
      const k2 = crypto.createHmac('sha1', chp).update(tk).update(entrySalt).digest();
      const derived = Buffer.concat([k1, k2]);
      const key = derived.subarray(0, 24);
      const iv = derived.subarray(derived.length - 8);
      const decipher = crypto.createDecipheriv('des-ede3-cbc', key, iv);
      return stripPkcs7(Buffer.concat([decipher.update(encrypted), decipher.final()]));
    }

    if (oid === OID_PBES2) {
      const params = readDerChildren(algChildren[1].content);
      if (params.length < 2 || params[0].tag !== 0x30 || params[1].tag !== 0x30) return null;
      const kdf = readDerChildren(params[0].content);
      if (kdf.length < 2 || kdf[0].tag !== 0x06 || kdf[0].content.toString('hex') !== OID_PBKDF2) return null;
      const kdfParams = readDerChildren(kdf[1].content);
      if (kdfParams.length < 3 || kdfParams[0].tag !== 0x04 || kdfParams[1].tag !== 0x02 || kdfParams[2].tag !== 0x02) return null;
      const entrySalt = kdfParams[0].content;
      const iterations = derInteger(kdfParams[1]);
      const keyLength = derInteger(kdfParams[2]);
      if (iterations < 1 || iterations > 10000000 || keyLength !== 32) return null;
      if (kdfParams[3]) {
        const prf = readDerChildren(kdfParams[3].content);
        if (prf.length && prf[0].tag === 0x06 && prf[0].content.toString('hex') !== OID_HMAC_SHA256) return null;
      }
      const encScheme = readDerChildren(params[1].content);
      if (encScheme.length < 2 || encScheme[0].tag !== 0x06 || encScheme[0].content.toString('hex') !== OID_AES_256_CBC) return null;
      if (encScheme[1].tag !== 0x04) return null;
      const ivBody = encScheme[1].content;
      if (ivBody.length !== 14) return null;
      // NSS hashes global salt + password with SHA-1 for 20-byte salt, SHA-384 for 48-byte salt (Primary Password).
      const seedHash = globalSalt.length === 48 ? 'sha384' : 'sha1';
      const seed = crypto.createHash(seedHash).update(globalSalt).update(masterPassword).digest();
      const key = crypto.pbkdf2Sync(seed, entrySalt, iterations, 32, 'sha256');
      const iv = Buffer.concat([Buffer.from([0x04, 0x0e]), ivBody]);
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      return stripPkcs7(Buffer.concat([decipher.update(encrypted), decipher.final()]));
    }
  } catch (_) {
    return null;
  }
  return null;
}

/** Decrypt one encryptedUsername/encryptedPassword value from logins.json. */
function decryptLoginField(base64Text, keyVariants) {
  try {
    const raw = Buffer.from(String(base64Text || ''), 'base64');
    const top = readDerNode(raw, 0);
    if (top.tag !== 0x30) return null;
    const parts = readDerChildren(top.content);
    if (parts.length < 3 || parts[1].tag !== 0x30 || parts[2].tag !== 0x04) return null;
    const params = readDerChildren(parts[1].content);
    if (params.length < 2 || params[0].tag !== 0x06 || params[1].tag !== 0x04) return null;
    const oid = params[0].content.toString('hex');
    const iv = params[1].content;
    const ciphertext = parts[2].content;
    let algorithm = '';
    if (oid === OID_AES_256_CBC) algorithm = 'aes';
    else if (oid === OID_3DES_CBC) algorithm = '3des';
    else if (iv.length === 16) algorithm = 'aes';
    else if (iv.length === 8) algorithm = '3des';
    else return null;
    for (const variant of keyVariants) {
      if (variant.alg !== algorithm) continue;
      try {
        const decipher = crypto.createDecipheriv(algorithm === 'aes' ? 'aes-256-cbc' : 'des-ede3-cbc', variant.key, iv);
        const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return plain.toString('utf8');
      } catch (_) { /* try the next candidate key */ }
    }
  } catch (_) { /* ignore malformed field */ }
  return null;
}

/** Count web login rows in a Firefox logins.json file. */
function countFirefoxPasswords(loginsFile) {
  try {
    if (!loginsFile || !fs.existsSync(loginsFile)) return 0;
    const json = JSON.parse(fs.readFileSync(loginsFile, 'utf8'));
    const rows = json && Array.isArray(json.logins) ? json.logins : [];
    let count = 0;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      if (typeof row.encryptedPassword !== 'string' || !row.encryptedPassword) continue;
      if (typeof row.encryptedUsername !== 'string' || !row.encryptedUsername) continue;
      if (!hostFromUrl(row.hostname) && !hostFromUrl(row.formSubmitURL)) continue;
      count += 1;
    }
    return count;
  } catch (_) {
    return 0;
  }
}

function keyVariantsFromPlain(plain) {
  const variants = [];
  if (!plain || !plain.length) return variants;
  if (plain.length >= 32) variants.push({ alg: 'aes', key: plain.subarray(0, 32) });
  if (plain.length >= 24) variants.push({ alg: '3des', key: plain.subarray(0, 24) });
  return variants;
}

async function readFirefoxPasswords({ loginsFile, key4File = '' } = {}) {
  const result = {
    credentials: [], rowsSeen: 0, skipped: 0, failed: 0, unsupported: 0,
    primaryPassword: false, missingKey: false,
  };
  if (!loginsFile || !fs.existsSync(loginsFile)) return result;
  let rows = [];
  try {
    const json = JSON.parse(fs.readFileSync(loginsFile, 'utf8'));
    rows = json && Array.isArray(json.logins) ? json.logins : [];
  } catch (_) {
    return result;
  }

  const candidates = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    if (typeof row.encryptedPassword !== 'string' || !row.encryptedPassword) { result.skipped += 1; continue; }
    if (typeof row.encryptedUsername !== 'string' || !row.encryptedUsername) { result.skipped += 1; continue; }
    const host = hostFromUrl(row.hostname) || hostFromUrl(row.formSubmitURL);
    if (!host) { result.skipped += 1; continue; }
    candidates.push({ row, host });
  }
  result.rowsSeen = candidates.length;
  if (!candidates.length) return result;
  if (!key4File || !fs.existsSync(key4File)) {
    result.missingKey = true;
    result.unsupported = candidates.length;
    return result;
  }

  const unwrap = await (async () => {
    try {
      return await withSqliteCopy(key4File, (db) => {
        let meta = [];
        try {
          const data = db.exec("SELECT hex(item1), hex(item2) FROM metaData WHERE id = 'password'");
          if (data.length) meta = data[0].values || [];
        } catch (_) { meta = []; }
        if (!meta.length || !meta[0][0] || !meta[0][1]) return { primaryPassword: true, variants: [] };
        const globalSalt = Buffer.from(String(meta[0][0]), 'hex');
        const passwordCheck = Buffer.from(String(meta[0][1]), 'hex');
        const checkPlain = decryptPbe(passwordCheck, globalSalt, Buffer.alloc(0));
        if (!checkPlain || !checkPlain.toString('latin1').startsWith('password-check')) {
          return { primaryPassword: true, variants: [] };
        }
        const keys = [];
        try {
          const data = db.exec('SELECT hex(a11), hex(a102) FROM nssPrivate');
          const keyRows = data.length ? (data[0].values || []) : [];
          for (const [a11Hex, a102Hex] of keyRows) {
            if (!a11Hex || !a102Hex) continue;
            if (String(a102Hex).toLowerCase() !== CKA_ID_HEX) continue;
            const plain = decryptPbe(Buffer.from(String(a11Hex), 'hex'), globalSalt, Buffer.alloc(0));
            if (plain && plain.length) keys.push(plain);
          }
        } catch (_) { /* no key rows */ }
        const variants = [];
        const seen = new Set();
        for (const plain of keys) {
          for (const variant of keyVariantsFromPlain(plain)) {
            const id = `${variant.alg}:${variant.key.toString('hex')}`;
            if (seen.has(id)) continue;
            seen.add(id);
            variants.push(variant);
          }
        }
        return { primaryPassword: false, variants };
      });
    } catch (_) {
      return { primaryPassword: false, variants: [], keyError: true };
    }
  })();

  if (unwrap.primaryPassword || !unwrap.variants.length) {
    result.primaryPassword = Boolean(unwrap.primaryPassword);
    result.missingKey = !unwrap.primaryPassword && !unwrap.variants.length;
    result.unsupported = candidates.length;
    return result;
  }

  for (const { row, host } of candidates) {
    const username = decryptLoginField(row.encryptedUsername, unwrap.variants);
    const password = decryptLoginField(row.encryptedPassword, unwrap.variants);
    if (username == null || password == null) { result.failed += 1; continue; }
    if (!password || password.length > 1000) { result.skipped += 1; continue; }
    result.credentials.push({
      site: host,
      host,
      username: String(username).trim().slice(0, 300),
      password,
      origin: String(row.hostname || row.formSubmitURL || '').slice(0, 500),
    });
  }
  return result;
}

module.exports = {
  CKA_ID_HEX, decryptPbe, decryptLoginField, countFirefoxPasswords, readFirefoxPasswords, hostFromUrl,
};
