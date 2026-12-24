#!/usr/bin/env node
// Publish a signed Satrine update to GitHub releases. Uploads the installer and the signed
// update-manifest.json to a release of the Satrine Browser repository. Installed copies of
// Satrine 1.6.0 and newer check the GitHub releases of breakdown6509/satrine-browser.
//
// It also commits the same signed manifest to the public legacy feed repository
// (breakdown6509/satrine-updates, made public if it is private). Copies 1.5.x and older read
// https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json
// with no GitHub token; GitHub answers 404 for a private repository, so that feed must stay
// public. Use --no-legacy to skip this step, or --legacy-repo owner/name for another feed.
//
// Usage:
//   npm run publish:update -- --notes "What is new in this version."
//   node scripts/publish-update.mjs --file "dist/Install Satrine.exe" --version 1.6.0 ^
//     --notes-file dist/notes.txt [--repo breakdown6509/satrine-browser] [--tag v1.6.0] [--force] ^
//     [--legacy-repo breakdown6509/satrine-updates] [--no-legacy] [--prerelease] ^
//     [--portable dist/Satrine-Portable-<version>-win-x64.zip] [--standalone dist/Satrine-Standalone-<version>-win-x64.exe]
//
// --prerelease marks the GitHub release as a prerelease for beta versions (1.8.0-beta.1) and
// never updates the legacy feed (old copies have no prerelease filter). --portable and
// --standalone add those files to the signed list and upload them to the release.
//
// Use --notes-file for notes with several lines: `npm run` on Windows cuts a multi-line
// --notes value after the first line. The release page and the signed manifest use the notes.
//
// Guards: --version must equal the version in package.json (the installer is built from that
// version). The script refuses to publish a version whose GitHub release already exists;
// use --force only to replace the files of the same release after a rebuild.
//
// Token: set GITHUB_TOKEN (a GitHub token with repo access). When GITHUB_TOKEN is not set, the
// script asks Git Credential Manager (git credential fill for github.com), so the same computer
// that pushes the Satrine source can publish updates without copying a token into a file.
//
// What it does:
//  1. Signs a manifest (version, installer URL, size, SHA-256, notes, publish date) with the
//     Satrine update private key (keys/satrine-update-private.pem).
//  2. Creates the GitHub release for the tag (default v<version>), or reuses it with --force.
//  3. Uploads the installer as Install-Satrine-<version>.exe and the manifest as
//     update-manifest.json (replacing old assets of the same names).
//  4. Checks the uploaded files: the manifest verifies with the embedded Satrine update key,
//     its version, size and SHA-256 match the release asset, and the installer download
//     address answers with the right size.
//  5. Commits update-manifest.json to the legacy feed repository (public), and checks that the
//     raw address answers with the same signed manifest.
//
// Installed copies of Satrine read the update source a few seconds after they start and then
// every 6 hours. When a newer release is ready they show the update bar with the Update Satrine
// button. Check for updates in Settings downloads and starts the installer at once.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  signUpdateManifest, signUpdateManifestV2, verifyUpdateManifest, sha256File, isValidVersion, isPrereleaseVersion, isHttpsUrl, GITHUB_UPDATE_REPO,
  LEGACY_UPDATE_FEED_REPO, LEGACY_UPDATE_FEED_BRANCH, legacyFeedRawUrl, cleanReleaseNotes, UPDATE_EXPIRY_DAYS,
} = require('../lib/updater.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    const name = key.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args[name] = true;
    else { args[name] = next; i += 1; }
  }
  return args;
}

function fail(message) {
  console.error(`publish-update: ${message}`);
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function gitCredentialToken() {
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      cwd: ROOT,
      input: 'protocol=https\nhost=github.com\n\n',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const match = out.match(/^password=(.+)$/m);
    return match ? match[1].trim() : '';
  } catch (_) {
    return '';
  }
}

const args = parseArgs(process.argv.slice(2));
const file = path.resolve(ROOT, typeof args.file === 'string' ? args.file : 'dist/Install Satrine.exe');
const version = String(typeof args.version === 'string' ? args.version : pkg.version).trim();
const repo = String(typeof args.repo === 'string' ? args.repo : GITHUB_UPDATE_REPO).trim();
const tag = String(typeof args.tag === 'string' ? args.tag : `v${version}`).trim();
const notesFile = typeof args['notes-file'] === 'string' ? path.resolve(ROOT, args['notes-file']) : '';
if (notesFile && !fs.existsSync(notesFile)) fail(`notes file not found: ${notesFile}`);
const notes = cleanReleaseNotes(notesFile ? fs.readFileSync(notesFile, 'utf8') : (typeof args.notes === 'string' ? args.notes : ''));
// The same text goes into the signed manifest and the release page, so they always match.
const releaseNotes = notes || `Satrine ${version} installer for Windows 64-bit.`;
const keyPath = path.resolve(ROOT, typeof args.key === 'string' ? args.key : 'keys/satrine-update-private.pem');
const outPath = path.resolve(ROOT, typeof args.out === 'string' ? args.out : 'dist/update-manifest.json');
const manifestAssetName = 'update-manifest.json';
// Beta releases (prerelease version names like 1.8.0-beta.1) are marked as GitHub prereleases so
// Stable copies skip them; Beta channel copies read them. A beta release never updates the legacy
// public feed: copies 1.5.x-1.6.x read that feed without a prerelease filter.
const prerelease = args.prerelease === true;
const useLegacyFeed = args['no-legacy'] !== true && !prerelease;
const legacyRepo = String(typeof args['legacy-repo'] === 'string' ? args['legacy-repo'] : LEGACY_UPDATE_FEED_REPO).trim();

if (!fs.existsSync(file)) fail(`installer not found: ${file}. Run "npm run dist" first.`);
if (!isValidVersion(version)) fail(`invalid --version: ${version}`);
if (isPrereleaseVersion(version) !== prerelease) fail('use --prerelease only with a prerelease --version (for example 1.8.0-beta.1), and always for a prerelease version.');
if (version !== pkg.version) fail(`--version ${version} does not match package.json version ${pkg.version}. Bump package.json version and rebuild (npm run dist) before publishing.`);
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) fail(`invalid --repo: ${repo}`);
if (useLegacyFeed && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(legacyRepo)) fail(`invalid --legacy-repo: ${legacyRepo}`);
if (!fs.existsSync(keyPath)) fail(`signing key not found: ${keyPath}`);
const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || gitCredentialToken()).trim();
if (!token) fail('no GitHub token: set GITHUB_TOKEN or sign in with Git Credential Manager for github.com');
const [owner, repoName] = repo.split('/');

async function api(method, apiPath, { json, body, contentType } = {}) {
  const url = apiPath.startsWith('https://') ? apiPath : `https://api.github.com${apiPath}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'satrine-publish-update',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  let payload = body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(json);
  } else if (contentType) {
    headers['Content-Type'] = contentType;
  }
  const res = await fetch(url, { method, headers, body: payload });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  return { status: res.status, ok: res.ok, data, text };
}

function apiError(what, res) {
  const detail = res && res.data && res.data.message ? res.data.message : (res && res.text ? String(res.text).slice(0, 300) : '');
  return `${what} failed (HTTP ${res ? res.status : '?'})${detail ? `: ${detail}` : ''}`;
}

const assetName = `Install-Satrine-${version}.exe`;
const downloadUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${assetName}`;
const manifestUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${manifestAssetName}`;
if (!isHttpsUrl(downloadUrl)) fail('the download address is not HTTPS');

// 1. Sign the manifest first, so nothing is uploaded unless the manifest is valid.
const privateKeyPem = fs.readFileSync(keyPath, 'utf8');
const manifest = {
  version,
  url: downloadUrl,
  sha256: sha256File(file),
  size: fs.statSync(file).size,
  notes,
  publishedAt: new Date().toISOString(),
};
// Rollback protection: a publish sequence (UTC seconds) and an expiry date. The v1 signature stays
// as it was so older Satrine copies still accept the manifest; signatureV2 covers both new fields.
manifest.sequence = Math.floor(Date.now() / 1000);
manifest.expiresAt = new Date(Date.parse(manifest.publishedAt) + UPDATE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();
// Optional portable and standalone files: --portable <file> and --standalone <file>. They are
// signed inside signatureV2 so portable copies download the file that matches their build.
const extraAssets = {};
const extraPaths = {};
for (const key of ['portable', 'standalone']) {
  const raw = args[key];
  if (typeof raw !== 'string' || !raw.trim()) continue;
  const extraPath = path.resolve(ROOT, raw);
  if (!fs.existsSync(extraPath)) fail(`${key} file not found: ${extraPath}`);
  extraPaths[key] = extraPath;
  const extraName = path.basename(extraPath);
  const extraUrl = `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(extraName)}`;
  if (!isHttpsUrl(extraUrl)) fail(`the ${key} download address is not HTTPS`);
  extraAssets[key] = { name: extraName, url: extraUrl, sha256: sha256File(extraPath), size: fs.statSync(extraPath).size };
  console.log(`[publish-update] Signed ${key} file: ${extraName} (${extraAssets[key].size.toLocaleString('en-US')} bytes, SHA-256 ${extraAssets[key].sha256})`);
}
if (Object.keys(extraAssets).length) manifest.assets = extraAssets;
manifest.signature = signUpdateManifest(manifest, privateKeyPem);
manifest.signatureV2 = signUpdateManifestV2(manifest, privateKeyPem);
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
const checked = verifyUpdateManifest(manifestText, { requireReplayProtection: true });
if (!checked.ok) fail(`the signed manifest does not verify with the embedded Satrine update key: ${checked.error}`);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, manifestText, 'utf8');
console.log(`[publish-update] Signed manifest for Satrine ${version} (${manifest.size.toLocaleString('en-US')} bytes, SHA-256 ${manifest.sha256})`);
console.log(`[publish-update] Local manifest: ${path.relative(ROOT, outPath)}`);

// 2. Repository information.
const repoRes = await api('GET', `/repos/${owner}/${repoName}`);
if (!repoRes.ok) fail(apiError('reading the repository', repoRes));
const branch = (repoRes.data && repoRes.data.default_branch) || 'main';

// 3. Release for this version.
let release = null;
const existing = await api('GET', `/repos/${owner}/${repoName}/releases/tags/${encodeURIComponent(tag)}`);
if (existing.ok && existing.data && existing.data.id) {
  if (!args.force) {
    fail(`GitHub release ${tag} already exists in ${repo}. Raise the version in package.json and rebuild, or pass --force to replace its files.`);
  }
  release = existing.data;
  const updated = await api('PATCH', `/repos/${owner}/${repoName}/releases/${release.id}`, {
    json: { name: `Satrine ${version}`, body: releaseNotes, prerelease, make_latest: prerelease ? 'false' : 'true' },
  });
  if (!updated.ok) fail(apiError('updating the GitHub release notes', updated));
  release = updated.data;
  console.log(`[publish-update] Replacing the files of the existing release ${tag} (id ${release.id})`);
} else if (existing.status === 404) {
  const created = await api('POST', `/repos/${owner}/${repoName}/releases`, {
    json: {
      tag_name: tag,
      target_commitish: branch,
      name: `Satrine ${version}`,
      body: releaseNotes,
      draft: false,
      prerelease,
      make_latest: prerelease ? 'false' : 'true',
    },
  });
  if (!created.ok) fail(apiError('creating the GitHub release', created));
  release = created.data;
  console.log(`[publish-update] Created release ${tag} (id ${release.id}): ${release.html_url}`);
} else {
  fail(apiError('reading the release', existing));
}
if (release.prerelease && !prerelease) fail(`GitHub release ${tag} is a prerelease. Satrine Stable ignores prereleases; publish a full version, or pass --prerelease for a beta version.`);
if (!release.prerelease && prerelease) fail(`GitHub release ${tag} is not marked as a prerelease. Pass --force to mark it, or publish a full version without --prerelease.`);

// Replace existing assets with the same names (GitHub assets cannot be overwritten in place).
async function replaceAsset(name, bytes, type) {
  const oldAsset = ((release.assets || []).find((asset) => asset.name === name)) || null;
  if (oldAsset) {
    const removed = await api('DELETE', `/repos/${owner}/${repoName}/releases/assets/${oldAsset.id}`);
    if (!removed.ok && removed.status !== 404) fail(apiError(`removing the old ${name} asset`, removed));
    console.log(`[publish-update] Removed the old ${name} asset (id ${oldAsset.id})`);
  }
  const upload = await api('POST', `https://uploads.github.com/repos/${owner}/${repoName}/releases/${release.id}/assets?name=${encodeURIComponent(name)}`, {
    body: bytes,
    contentType: type,
  });
  const repairNote = oldAsset ? ' The release is incomplete now: run this publish command again with --force to repair it.' : '';
  if (!upload.ok) fail(apiError(`uploading the ${name} asset`, upload) + repairNote);
  if (!upload.data || upload.data.size !== bytes.length) {
    fail(`the uploaded ${name} size does not match (${upload.data ? upload.data.size : '?'} vs ${bytes.length}).${repairNote}`);
  }
  return upload.data;
}

// 4. Upload the installer and the signed manifest (GitHub release assets allow files up to 2 GB).
const installerBytes = fs.readFileSync(file);
console.log(`[publish-update] Uploading ${assetName} (${(installerBytes.length / (1024 * 1024)).toFixed(1)} MB) to release ${tag}...`);
const installerAsset = await replaceAsset(assetName, installerBytes, 'application/octet-stream');
console.log(`[publish-update] Uploaded installer: ${installerAsset.browser_download_url || downloadUrl}`);
// Upload the portable and standalone files first, so the manifest never points at a missing file.
for (const key of Object.keys(extraAssets)) {
  const extra = extraAssets[key];
  console.log(`[publish-update] Uploading ${extra.name} (${(extra.size / (1024 * 1024)).toFixed(1)} MB) to release ${tag}...`);
  const uploaded = await replaceAsset(extra.name, fs.readFileSync(extraPaths[key]), 'application/octet-stream');
  console.log(`[publish-update] Uploaded ${key} file: ${uploaded.browser_download_url || extra.url}`);
}
console.log(`[publish-update] Uploading ${manifestAssetName}...`);
const manifestAsset = await replaceAsset(manifestAssetName, Buffer.from(manifestText, 'utf8'), 'application/json');
console.log(`[publish-update] Uploaded manifest: ${manifestAsset.browser_download_url || manifestUrl}`);

// 5. Verify the uploaded manifest and installer download address.
let manifestOk = false;
for (let attempt = 1; attempt <= 10; attempt += 1) {
  try {
    const res = await fetch(`${manifestUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      const text = await res.text();
      const feedCheck = verifyUpdateManifest(text);
      if (feedCheck.ok && feedCheck.manifest.version === version && feedCheck.manifest.sha256 === manifest.sha256 && feedCheck.manifest.url === downloadUrl) {
        manifestOk = true;
        break;
      }
    }
  } catch (_) { /* retry */ }
  if (attempt < 10) await sleep(6000);
}
if (!manifestOk) fail(`the uploaded manifest did not verify yet: ${manifestUrl}. Check the release again in a few minutes.`);
console.log(`[publish-update] Verified the uploaded manifest: signed by the Satrine key, version ${version}`);

let installerOk = false;
let installerLength = 0;
for (let attempt = 1; attempt <= 10; attempt += 1) {
  try {
    const head = await fetch(downloadUrl, { method: 'HEAD', redirect: 'follow' });
    installerLength = Number(head.headers.get('content-length') || 0);
    // A reply without a length is not proof; the next attempt checks again.
    if (head.ok && installerLength === manifest.size) { installerOk = true; break; }
  } catch (_) { /* retry */ }
  if (attempt < 10) await sleep(6000);
}
if (!installerOk) fail(`the installer download address is not ready or has the wrong size: ${downloadUrl}`);
console.log(`[publish-update] Verified the installer download address: ${installerLength.toLocaleString('en-US')} bytes`);

// The signed portable and standalone files must answer with their signed size too.
for (const key of Object.keys(extraAssets)) {
  const extra = extraAssets[key];
  let extraOk = false;
  let extraLength = 0;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      const head = await fetch(extra.url, { method: 'HEAD', redirect: 'follow' });
      extraLength = Number(head.headers.get('content-length') || 0);
      if (head.ok && extraLength === extra.size) { extraOk = true; break; }
    } catch (_) { /* retry */ }
    if (attempt < 10) await sleep(6000);
  }
  if (!extraOk) fail(`the ${key} download address is not ready or has the wrong size: ${extra.url}`);
  console.log(`[publish-update] Verified the ${key} download address: ${extraLength.toLocaleString('en-US')} bytes`);
}

// 6. Keep the legacy public feed current for copies 1.5.x and older (see publishLegacyFeed).
let legacyRawUrl = '';
if (useLegacyFeed) legacyRawUrl = await publishLegacyFeed();

// Copies 1.5.x and older read
// https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json
// without a GitHub token. GitHub answers 404 for raw files in a private repository and for a
// missing file. This commits the manifest first, checks the committed file with the contents
// API, makes the repository public (if needed), then checks the raw address that older copies
// read. The raw CDN can serve the previous manifest for up to 5 minutes after a re-publish,
// so the raw check warns instead of failing: the committed file is already verified.
async function publishLegacyFeed() {
  const [legacyOwner, legacyName] = legacyRepo.split('/');
  let legacyInfo = await api('GET', `/repos/${legacyOwner}/${legacyName}`);
  if (legacyInfo.status === 404) {
    const me = await api('GET', '/user');
    if (!me.ok || !me.data || String(me.data.login || '').toLowerCase() !== legacyOwner.toLowerCase()) {
      fail(`the legacy update feed repository ${legacyRepo} does not exist and cannot be created for ${legacyOwner}.`);
    }
    // Start private and open it only after the manifest is committed, so the feed never opens
    // without its manifest (the raw file would answer HTTP 404).
    const created = await api('POST', '/user/repos', {
      json: {
        name: legacyName,
        description: 'Signed update feed for Satrine Browser: update-manifest.json that installed copies of Satrine read to find new versions.',
        private: true,
        auto_init: true,
      },
    });
    if (!created.ok) fail(apiError('creating the legacy update feed repository', created));
    console.log(`[publish-update] Created the legacy update feed repository ${legacyRepo}`);
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      await sleep(2000);
      legacyInfo = await api('GET', `/repos/${legacyOwner}/${legacyName}`);
      if (legacyInfo.ok) break;
    }
  }
  if (!legacyInfo.ok) fail(apiError('reading the legacy update feed repository', legacyInfo));
  const legacyBranch = String((legacyInfo.data && legacyInfo.data.default_branch) || LEGACY_UPDATE_FEED_BRANCH).trim();
  const rawUrl = legacyFeedRawUrl(legacyRepo, legacyBranch);
  const legacyPath = `/repos/${legacyOwner}/${legacyName}/contents/update-manifest.json`;
  const existingLegacy = await api('GET', `${legacyPath}?ref=${encodeURIComponent(legacyBranch)}`);
  let legacySha = existingLegacy.ok && existingLegacy.data && existingLegacy.data.sha ? existingLegacy.data.sha : '';
  let legacyCommitted = false;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const committed = await api('PUT', legacyPath, {
      json: {
        message: `Satrine ${version} update manifest`,
        content: Buffer.from(manifestText, 'utf8').toString('base64'),
        branch: legacyBranch,
        ...(legacySha ? { sha: legacySha } : {}),
      },
    });
    if (committed.ok) { legacyCommitted = true; break; }
    if (committed.status === 409) {
      const again = await api('GET', `${legacyPath}?ref=${encodeURIComponent(legacyBranch)}`);
      if (again.ok && again.data && again.data.sha) { legacySha = again.data.sha; continue; }
    }
    fail(apiError('committing the manifest to the legacy update feed', committed));
  }
  if (!legacyCommitted) fail('could not commit update-manifest.json to the legacy update feed.');
  console.log(`[publish-update] Committed update-manifest.json to ${legacyRepo}@${legacyBranch}`);
  // GitHub's contents API can answer with the previous file for a moment after the commit, so the
  // read-back is retried a few times before it counts as a failure.
  let storedText = '';
  let storedCheck = { ok: false, error: 'the committed file could not be read back' };
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const stored = await api('GET', `${legacyPath}?ref=${encodeURIComponent(legacyBranch)}&t=${Date.now()}`);
    storedText = '';
    if (stored.ok && stored.data && typeof stored.data.content === 'string') {
      storedText = Buffer.from(stored.data.content.replace(/\s+/g, ''), 'base64').toString('utf8');
    }
    storedCheck = storedText ? verifyUpdateManifest(storedText) : { ok: false, error: 'the committed file could not be read back' };
    if (storedText && storedText.trim() === manifestText.trim() && storedCheck.ok && storedCheck.manifest.version === version && storedCheck.manifest.sha256 === manifest.sha256) break;
    if (attempt < 6) await sleep(2000);
  }
  if (!storedText || storedText.trim() !== manifestText.trim() || !storedCheck.ok || storedCheck.manifest.version !== version || storedCheck.manifest.sha256 !== manifest.sha256) {
    fail(`the committed legacy update feed did not verify: ${storedCheck.error || 'different text, version or fingerprint'}`);
  }
  if (legacyInfo.data && legacyInfo.data.private) {
    const opened = await api('PATCH', `/repos/${legacyOwner}/${legacyName}`, { json: { private: false } });
    if (!opened.ok) fail(apiError(`making ${legacyRepo} public (older copies read its raw files without a GitHub token)`, opened));
    console.log(`[publish-update] Made ${legacyRepo} public: older installed copies read its raw files without a GitHub token.`);
    await sleep(1500);
  }
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      const res = await fetch(rawUrl, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
      if (res.ok) {
        const text = await res.text();
        const check = verifyUpdateManifest(text);
        if (text.trim() === manifestText.trim() && check.ok && check.manifest.version === version && check.manifest.sha256 === manifest.sha256) {
          console.log(`[publish-update] Verified the legacy 1.5.x update feed: ${rawUrl} (signed, version ${version})`);
          return rawUrl;
        }
      }
    } catch (_) { /* retry */ }
    if (attempt < 10) await sleep(6000);
  }
  console.log(`[publish-update] WARNING: the legacy 1.5.x update feed ${rawUrl} still serves an older copy from the GitHub raw cache. The new manifest is committed and will show there within about 5 minutes.`);
  return rawUrl;
}

console.log('');
console.log(`Published Satrine ${version}.`);
console.log(`  Release page:    ${release.html_url}`);
console.log(`  Installer:       ${downloadUrl}`);
console.log(`  Signed manifest: ${manifestUrl}`);
if (legacyRawUrl) console.log(`  Legacy feed:     ${legacyRawUrl}`);
console.log('Installed copies of Satrine check for updates a few seconds after start and every 6 hours, then show the Update Satrine bar. 1.5.x copies read the legacy feed and update to the new GitHub release.');
