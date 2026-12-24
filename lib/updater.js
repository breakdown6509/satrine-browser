'use strict';

// Satrine update verification helpers.
//
// An update feed (a small JSON file hosted on an HTTPS address) lists the newest
// version of Satrine, where its installer is stored, the installer's SHA-256
// fingerprint, its size in bytes, its release notes and publish date, and an
// Ed25519 signature over all of those fields.
// Satrine checks the signature with the public key below BEFORE it downloads
// anything, then checks the SHA-256 and size of the downloaded file BEFORE it
// can start the installer. The matching private key is kept off this computer
// build: it is not part of the application package and must never be shared.

const crypto = require('crypto');
const fs = require('fs');

// Public half of the Satrine update signing key (Ed25519, SPKI PEM).
// Generate a new pair with `node scripts/make-update-key.cjs` and replace this
// value (and keys/satrine-update-private.pem) if the key is ever changed.
const UPDATE_PUBLIC_KEY_PEM = [
  '-----BEGIN PUBLIC KEY-----',
  'MCowBQYDK2VwAyEA2zNKARdJPsjbo+bec84pMYteSSwAgVE897+LdBnZ6xE=',
  '-----END PUBLIC KEY-----',
].join('\n') + '\n';

// Public signed update feed. `npm run publish:update` (scripts/publish-update.mjs) signs a
// manifest for a new installer, uploads the installer to a GitHub release and commits the
// manifest here. Installed copies of Satrine read this address at startup and every 6 hours.
const DEFAULT_UPDATE_FEED_URL = 'https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json';

const UPDATE_SIGNATURE_CONTEXT = 'satrine-update-v1';
const MAX_MANIFEST_BYTES = 16 * 1024;
const MAX_INSTALLER_BYTES = 700 * 1024 * 1024;

/** Trim and cap release notes and publish date the same way for signing and checking. */
function cleanFeedText(manifest) {
  return {
    notes: typeof manifest.notes === 'string' ? manifest.notes.trim().slice(0, 2000) : '',
    publishedAt: typeof manifest.publishedAt === 'string' ? manifest.publishedAt.trim().slice(0, 40) : '',
  };
}

/** The exact bytes that are signed. Field order and spelling are fixed. */
function canonicalUpdatePayload({ version, url, sha256, size, notes, publishedAt }) {
  const text = cleanFeedText({ notes, publishedAt });
  return Buffer.from([
    UPDATE_SIGNATURE_CONTEXT,
    String(version || '').trim(),
    String(url || '').trim(),
    String(sha256 || '').trim().toLowerCase(),
    String(size == null ? '' : size),
    text.notes,
    text.publishedAt,
  ].join('\n'), 'utf8');
}

/** True for https URLs. Loopback http is accepted only for local test feeds. */
function isHttpsUrl(raw, { allowLocalHttp = false } = {}) {
  try {
    const parsed = new URL(String(raw == null ? '' : raw));
    if (parsed.protocol === 'https:') return true;
    if (allowLocalHttp && parsed.protocol === 'http:'
      && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]')) {
      return true;
    }
    return false;
  } catch (_) {
    return false;
  }
}

/** A release version such as 1.0.0 or 1.2.0-beta.1 (no spaces or path characters). */
function isValidVersion(value) {
  return /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,32})?$/.test(String(value == null ? '' : value));
}

/** Compare dotted versions. Returns 1 when a is newer, -1 when older, 0 when equal. */
function compareVersions(a, b) {
  const parse = (value) => String(value == null ? '0' : value).replace(/^v/i, '').split('-')[0]
    .split('.').map((part) => parseInt(part, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** Sign an update manifest with an Ed25519 private key (PEM). Used by the release tool. */
function signUpdateManifest(manifest, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  return crypto.sign(null, canonicalUpdatePayload({
    version: manifest.version,
    url: manifest.url,
    sha256: manifest.sha256,
    size: manifest.size,
    notes: manifest.notes,
    publishedAt: manifest.publishedAt,
  }), key).toString('base64');
}

/**
 * Check a feed document. Returns { ok: true, manifest } when the fields are
 * valid, the address is secure and the signature matches the Satrine key.
 * Anything else returns { ok: false, error } with a plain message for the user.
 */
function verifyUpdateManifest(raw, { publicKeyPem = UPDATE_PUBLIC_KEY_PEM, allowLocalHttp = false } = {}) {
  let data = raw;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > MAX_MANIFEST_BYTES) {
      return { ok: false, error: 'The update information is too large.' };
    }
    try {
      data = JSON.parse(raw);
    } catch (_) {
      return { ok: false, error: 'The update information could not be read.' };
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'The update information is empty.' };
  }
  const version = typeof data.version === 'string' ? data.version.trim() : '';
  const url = typeof data.url === 'string' ? data.url.trim() : '';
  const sha256 = typeof data.sha256 === 'string' ? data.sha256.trim().toLowerCase() : '';
  const size = data.size;
  const signature = data.signature;
  if (!isValidVersion(version)) return { ok: false, error: 'The update version number is not valid.' };
  if (!isHttpsUrl(url, { allowLocalHttp })) return { ok: false, error: 'The update download address must use HTTPS.' };
  if (!/^[0-9a-f]{64}$/.test(sha256)) return { ok: false, error: 'The update file fingerprint is not valid.' };
  if (!Number.isInteger(size) || size <= 0 || size > MAX_INSTALLER_BYTES) {
    return { ok: false, error: 'The update file size is not valid.' };
  }
  if (typeof signature !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) {
    return { ok: false, error: 'The update is not signed. Satrine will not install it.' };
  }
  // Release notes and the publish date are part of the signed data, so a changed feed cannot
  // swap in other text without breaking the signature.
  const { notes, publishedAt } = cleanFeedText(data);
  let valid = false;
  try {
    const key = crypto.createPublicKey(publicKeyPem);
    valid = crypto.verify(null, canonicalUpdatePayload({ version, url, sha256, size, notes, publishedAt }), key, Buffer.from(signature, 'base64'));
  } catch (_) {
    valid = false;
  }
  if (!valid) {
    return { ok: false, error: 'The update signature is not valid. Satrine will not install this update.' };
  }
  return {
    ok: true,
    manifest: { version, url, sha256, size, notes, publishedAt },
  };
}

/** SHA-256 fingerprint of a file on disk (lower-case hex). */
function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let read = 0;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

module.exports = {
  UPDATE_PUBLIC_KEY_PEM,
  DEFAULT_UPDATE_FEED_URL,
  UPDATE_SIGNATURE_CONTEXT,
  MAX_MANIFEST_BYTES,
  MAX_INSTALLER_BYTES,
  canonicalUpdatePayload,
  isHttpsUrl,
  isValidVersion,
  compareVersions,
  signUpdateManifest,
  verifyUpdateManifest,
  sha256File,
};
