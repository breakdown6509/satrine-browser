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

// Default update source: the public GitHub releases of Satrine Browser.
// `npm run publish:update` uploads the installer and a signed update-manifest.json to a release
// in this repository. Installed copies of Satrine read the releases list at startup and every
// 6 hours. SATRINE_UPDATE_FEED can point at a signed manifest file instead (local tests/feeds).
const GITHUB_UPDATE_REPO = 'breakdown6509/satrine-browser';
const GITHUB_RELEASES_URL = `https://api.github.com/repos/${GITHUB_UPDATE_REPO}/releases?per_page=30`;
const GITHUB_RELEASE_DOWNLOAD_PREFIX = `https://github.com/${GITHUB_UPDATE_REPO}/releases/download/`;
const GITHUB_MANIFEST_ASSET = 'update-manifest.json';

// Copies 1.5.x and older read their update feed from this repository (DEFAULT_UPDATE_FEED_URL
// in those builds). It must stay public and hold the newest signed manifest, so old installed
// copies can find and install GitHub release builds.
const LEGACY_UPDATE_FEED_REPO = 'breakdown6509/satrine-updates';
const LEGACY_UPDATE_FEED_BRANCH = 'main';
function legacyFeedRawUrl(repo = LEGACY_UPDATE_FEED_REPO, branch = LEGACY_UPDATE_FEED_BRANCH) {
  return `https://raw.githubusercontent.com/${repo}/${branch}/update-manifest.json`;
}

const UPDATE_SIGNATURE_CONTEXT = 'satrine-update-v1';
const MAX_MANIFEST_BYTES = 16 * 1024;
const MAX_INSTALLER_BYTES = 700 * 1024 * 1024;

/** Release notes from text or a notes file: LF line endings, trimmed, at most 2000 characters. */
function cleanReleaseNotes(raw) {
  return String(raw == null ? '' : raw).replace(/\r\n/g, '\n').trim().slice(0, 2000);
}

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

/** Compare dotted versions, including a prerelease suffix such as -beta.1. Returns 1 when a
 *  is newer, -1 when older, 0 when equal. A final release is newer than its prereleases. */
function compareVersions(a, b) {
  const parse = (value) => {
    const text = String(value == null ? '0' : value).trim().replace(/^v/i, '');
    const dash = text.indexOf('-');
    const core = dash >= 0 ? text.slice(0, dash) : text;
    const pre = dash >= 0 ? text.slice(dash + 1) : '';
    return { nums: core.split('.').map((part) => parseInt(part, 10) || 0), pre };
  };
  const left = parse(a);
  const right = parse(b);
  const length = Math.max(left.nums.length, right.nums.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left.nums[i] || 0) - (right.nums[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  if (left.pre === right.pre) return 0;
  if (!left.pre) return 1;
  if (!right.pre) return -1;
  const l = left.pre.split('.');
  const r = right.pre.split('.');
  const count = Math.max(l.length, r.length);
  for (let i = 0; i < count; i += 1) {
    if (l[i] === undefined) return -1;
    if (r[i] === undefined) return 1;
    if (l[i] === r[i]) continue;
    const ln = /^\d+$/.test(l[i]);
    const rn = /^\d+$/.test(r[i]);
    if (ln && rn) return Number(l[i]) > Number(r[i]) ? 1 : -1;
    if (ln !== rn) return ln ? -1 : 1;
    return l[i] > r[i] ? 1 : -1;
  }
  return 0;
}

/** True for a download address inside the Satrine GitHub releases. Loopback HTTP is for local tests only. */
function isGithubAssetUrl(raw, { allowLocalHttp = false } = {}) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text) return false;
  try {
    const u = new URL(text);
    if (u.protocol === 'https:') {
      return u.origin === 'https://github.com' && `${u.origin}${u.pathname}`.startsWith(GITHUB_RELEASE_DOWNLOAD_PREFIX);
    }
    if (allowLocalHttp && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]')) return true;
  } catch (_) { /* not a URL */ }
  return false;
}

/** SHA-256 fingerprint GitHub reports for a release asset ("sha256:<hex>"), or ''. */
function githubAssetSha256(asset) {
  const m = /^sha256:([0-9a-f]{64})$/i.exec(String((asset && asset.digest) || '').trim());
  return m ? m[1].toLowerCase() : '';
}

/**
 * Read one GitHub release. Returns null when the release is a draft, a prerelease or not a
 * version. The installer is Install-Satrine-<version>.exe (or Install Satrine.exe); a release
 * may also carry the signed update-manifest.json asset.
 */
function parseGithubRelease(release, { allowLocalHttp = false } = {}) {
  if (!release || typeof release !== 'object' || release.draft || release.prerelease) return null;
  const version = String(release.tag_name || '').trim().replace(/^v/i, '');
  if (!isValidVersion(version)) return null;
  const notes = typeof release.body === 'string' ? release.body.replace(/\r\n/g, '\n').trim().slice(0, 2000) : '';
  const publishedAt = typeof release.published_at === 'string' ? release.published_at.trim().slice(0, 40) : '';
  const assets = Array.isArray(release.assets) ? release.assets.filter((a) => a && typeof a === 'object') : [];
  const findAsset = (name) => assets.find((a) => String(a.name || '').toLowerCase() === name.toLowerCase()) || null;
  const manifestAsset = findAsset(GITHUB_MANIFEST_ASSET);
  const manifestUrl = manifestAsset && isGithubAssetUrl(manifestAsset.browser_download_url, { allowLocalHttp })
    && (!Number.isFinite(manifestAsset.size) || manifestAsset.size <= MAX_MANIFEST_BYTES) ? String(manifestAsset.browser_download_url).trim() : '';
  const installer = findAsset(`Install-Satrine-${version}.exe`) || findAsset('Install Satrine.exe');
  const candidate = { version, notes, publishedAt, installer: null, manifestUrl, usable: false, problem: '' };
  if (!installer) { candidate.problem = `GitHub release v${version} has no installer file (Install-Satrine-${version}.exe).`; return candidate; }
  const url = String(installer.browser_download_url || '').trim();
  const size = installer.size;
  const sha256 = githubAssetSha256(installer);
  candidate.installer = { name: String(installer.name || ''), url, size, sha256 };
  if (!isGithubAssetUrl(url, { allowLocalHttp })) { candidate.problem = `The installer file in GitHub release v${version} does not have a Satrine GitHub download address.`; return candidate; }
  if (!Number.isInteger(size) || size <= 0 || size > MAX_INSTALLER_BYTES) { candidate.problem = `The installer file in GitHub release v${version} has an invalid size.`; return candidate; }
  if (!sha256 && !manifestUrl) { candidate.problem = `GitHub release v${version} has no SHA-256 fingerprint or signed update list, so Satrine cannot check the file.`; return candidate; }
  candidate.usable = true;
  return candidate;
}

/**
 * Pick the newest GitHub release that is newer than the installed version.
 * Returns { ok: true, candidate: null } when Satrine is up to date,
 * { ok: true, candidate } when a newer usable release exists, or { ok: false, error }.
 */
function selectGithubUpdate(releases, currentVersion, { allowLocalHttp = false } = {}) {
  if (!Array.isArray(releases)) return { ok: false, error: 'GitHub sent update information that could not be read.' };
  const newer = [];
  const seen = new Set();
  for (const release of releases) {
    const candidate = parseGithubRelease(release, { allowLocalHttp });
    if (!candidate || compareVersions(candidate.version, currentVersion) <= 0) continue;
    if (seen.has(candidate.version)) continue;
    seen.add(candidate.version);
    newer.push(candidate);
  }
  if (!newer.length) return { ok: true, candidate: null };
  newer.sort((a, b) => compareVersions(b.version, a.version));
  const best = newer[0];
  if (!best.usable) return { ok: false, error: best.problem || `GitHub release v${best.version} is not ready to install yet.` };
  return { ok: true, candidate: best };
}

/** Update manifest for a GitHub release that has no signed update-manifest.json asset. */
function manifestFromGithubRelease(candidate) {
  const text = cleanFeedText(candidate);
  return {
    version: candidate.version,
    url: candidate.installer.url,
    sha256: candidate.installer.sha256,
    size: candidate.installer.size,
    notes: text.notes,
    publishedAt: text.publishedAt,
  };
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

/**
 * Arguments for the downloaded installer when Satrine applies an update.
 * /currentuser keeps the update in the per-user installation (no admin rights, like the app).
 * /D=<folder> must be the last argument and is not quoted (NSIS rule); it pins an installed copy
 * to its own desktop folder, so the update replaces that copy in place even if the install
 * registry entry is missing. An empty or unsafe folder (characters cmd.exe treats as syntax) is
 * left out; the installer then uses the folder recorded at install time (the same desktop folder).
 */
function updateInstallerArgs(installedDir = '') {
  const dir = String(installedDir == null ? '' : installedDir).trim();
  const safe = /^[A-Za-z]:\\[A-Za-z0-9 ._\-\\()]+$/.test(dir);
  return safe ? `/currentuser /D=${dir}` : '/currentuser';
}

module.exports = {
  UPDATE_PUBLIC_KEY_PEM,
  GITHUB_UPDATE_REPO,
  GITHUB_RELEASES_URL,
  GITHUB_RELEASE_DOWNLOAD_PREFIX,
  GITHUB_MANIFEST_ASSET,
  LEGACY_UPDATE_FEED_REPO,
  LEGACY_UPDATE_FEED_BRANCH,
  legacyFeedRawUrl,
  isGithubAssetUrl,
  githubAssetSha256,
  parseGithubRelease,
  selectGithubUpdate,
  manifestFromGithubRelease,
  cleanReleaseNotes,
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
  updateInstallerArgs,
};
