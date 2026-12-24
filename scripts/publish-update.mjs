#!/usr/bin/env node
// Publish a signed Satrine update: upload the new installer to a GitHub release and commit the
// signed update-manifest.json to the public update feed repository.
//
// Usage:
//   npm run publish:update -- --notes "What is new in this version."
//   node scripts/publish-update.mjs --file "dist/Install Satrine.exe" --version 1.1.0 ^
//     --notes "What is new." [--repo breakdown6509/satrine-updates] [--tag v1.1.0] [--force]
//
// Guards: --version must equal the version in package.json (the installer is built from that
// version). The script refuses to publish a version that the public feed already offers, or a
// version older than that; use --force only to publish the same version again after a rebuild.
//
// Token: set GITHUB_TOKEN (a GitHub token with repo access). When GITHUB_TOKEN is not set, the
// script asks Git Credential Manager (git credential fill for github.com), so the same computer
// that pushes the Satrine source can publish updates without copying a token into a file.
//
// What it does:
//  1. Signs a manifest (version, installer URL, size, SHA-256, notes, publish date) with the
//     Satrine update private key (keys/satrine-update-private.pem).
//  2. Creates the GitHub release for the tag (default v<version>), or reuses it.
//  3. Uploads the installer as the release asset Install-Satrine-<version>.exe.
//  4. Commits update-manifest.json (the feed) to the default branch of the feed repository.
//  5. Checks the raw feed address (signature and version) and the installer download address.
//
// Installed copies of Satrine read the raw feed a few seconds after they start and then every
// 6 hours. When the signed version is newer than the installed one, they show the update bar
// with the Update Satrine button.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { signUpdateManifest, verifyUpdateManifest, sha256File, isValidVersion, isHttpsUrl, compareVersions } = require('../lib/updater.js');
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
const repo = String(typeof args.repo === 'string' ? args.repo : 'breakdown6509/satrine-updates').trim();
const tag = String(typeof args.tag === 'string' ? args.tag : `v${version}`).trim();
const notes = (typeof args.notes === 'string' ? args.notes : '').trim().slice(0, 2000);
const keyPath = path.resolve(ROOT, typeof args.key === 'string' ? args.key : 'keys/satrine-update-private.pem');
const outPath = path.resolve(ROOT, typeof args.out === 'string' ? args.out : 'dist/update-manifest.json');

if (!fs.existsSync(file)) fail(`installer not found: ${file}. Run "npm run dist" first.`);
if (!isValidVersion(version)) fail(`invalid --version: ${version}`);
if (version !== pkg.version) fail(`--version ${version} does not match package.json version ${pkg.version}. Bump package.json version and rebuild (npm run dist) before publishing.`);
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) fail(`invalid --repo: ${repo}`);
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
if (!isHttpsUrl(downloadUrl)) fail('the download address is not HTTPS');

// 1. Sign the manifest first, so nothing is uploaded unless the manifest is valid.
const manifest = {
  version,
  url: downloadUrl,
  sha256: sha256File(file),
  size: fs.statSync(file).size,
  notes,
  publishedAt: new Date().toISOString(),
};
manifest.signature = signUpdateManifest(manifest, fs.readFileSync(keyPath, 'utf8'));
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`;
const checked = verifyUpdateManifest(manifestText);
if (!checked.ok) fail(`the signed manifest does not verify with the embedded Satrine update key: ${checked.error}`);
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, manifestText, 'utf8');
console.log(`[publish-update] Signed manifest for Satrine ${version} (${manifest.size.toLocaleString('en-US')} bytes, SHA-256 ${manifest.sha256})`);
console.log(`[publish-update] Local manifest: ${path.relative(ROOT, outPath)}`);

// 2. Repository information (default branch and the raw feed address).
const repoRes = await api('GET', `/repos/${owner}/${repoName}`);
if (!repoRes.ok) fail(apiError('reading the feed repository', repoRes));
const branch = (repoRes.data && repoRes.data.default_branch) || 'main';
const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/update-manifest.json`;
console.log(`[publish-update] Feed address: ${rawUrl}`);

// The published feed must move forward, so installed copies always see a newer version.
if (!args.force) {
  try {
    const feedRes = await fetch(`${rawUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (feedRes.ok) {
      const published = verifyUpdateManifest(await feedRes.text());
      if (published.ok && compareVersions(version, published.manifest.version) <= 0) {
        fail(`the public feed already offers Satrine ${published.manifest.version}. Raise the version in package.json and rebuild, or pass --force to publish ${version} again.`);
      }
    }
  } catch (_) { /* a missing or unreachable feed is fine for the first publish */ }
}

// 3. Release for this version.
let release = null;
const existing = await api('GET', `/repos/${owner}/${repoName}/releases/tags/${encodeURIComponent(tag)}`);
if (existing.ok && existing.data && existing.data.id) {
  release = existing.data;
  console.log(`[publish-update] Using the existing release ${tag} (id ${release.id})`);
} else if (existing.status === 404) {
  const created = await api('POST', `/repos/${owner}/${repoName}/releases`, {
    json: {
      tag_name: tag,
      target_commitish: branch,
      name: `Satrine ${version}`,
      body: notes || `Satrine ${version} installer for Windows 64-bit.`,
      draft: false,
      prerelease: false,
      make_latest: 'true',
    },
  });
  if (!created.ok) fail(apiError('creating the GitHub release', created));
  release = created.data;
  console.log(`[publish-update] Created release ${tag} (id ${release.id}): ${release.html_url}`);
} else {
  fail(apiError('reading the release', existing));
}

// Replace an existing asset with the same name (GitHub assets cannot be overwritten in place).
const oldAsset = (release.assets || []).find((asset) => asset.name === assetName);
if (oldAsset) {
  const removed = await api('DELETE', `/repos/${owner}/${repoName}/releases/assets/${oldAsset.id}`);
  if (!removed.ok && removed.status !== 404) fail(apiError('removing the old release asset', removed));
  console.log(`[publish-update] Removed the old ${assetName} asset (id ${oldAsset.id})`);
}

// 4. Upload the installer (GitHub release assets allow files up to 2 GB).
const installerBytes = fs.readFileSync(file);
console.log(`[publish-update] Uploading ${assetName} (${(installerBytes.length / (1024 * 1024)).toFixed(1)} MB) to release ${tag}...`);
const upload = await api('POST', `https://uploads.github.com/repos/${owner}/${repoName}/releases/${release.id}/assets?name=${encodeURIComponent(assetName)}`, {
  body: installerBytes,
  contentType: 'application/octet-stream',
});
if (!upload.ok) fail(apiError('uploading the installer asset', upload));
const asset = upload.data;
if (!asset || asset.size !== manifest.size) {
  fail(`the uploaded asset size does not match the installer (${asset ? asset.size : '?'} vs ${manifest.size})`);
}
console.log(`[publish-update] Uploaded asset: ${asset.browser_download_url || downloadUrl}`);

// 5. Commit update-manifest.json to the default branch of the feed repository.
const existingFile = await api('GET', `/repos/${owner}/${repoName}/contents/update-manifest.json?ref=${encodeURIComponent(branch)}`);
const currentSha = existingFile.ok && existingFile.data && existingFile.data.sha ? existingFile.data.sha : '';
const committed = await api('PUT', `/repos/${owner}/${repoName}/contents/update-manifest.json`, {
  json: {
    message: `Satrine ${version} update manifest`,
    content: Buffer.from(manifestText, 'utf8').toString('base64'),
    branch,
    ...(currentSha ? { sha: currentSha } : {}),
  },
});
if (!committed.ok) fail(apiError('committing the update manifest', committed));
console.log(`[publish-update] Committed update-manifest.json to ${repo}@${branch}`);

// 6. Verify the public feed and the installer download address.
let feedOk = false;
let feedText = '';
for (let attempt = 1; attempt <= 10; attempt += 1) {
  try {
    const res = await fetch(`${rawUrl}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      feedText = await res.text();
      if (feedText.trim() === manifestText.trim()) { feedOk = true; break; }
    }
  } catch (_) { /* retry */ }
  if (attempt < 10) await sleep(6000);
}
if (!feedOk) fail(`the raw feed did not return the new manifest yet: ${rawUrl}. Check it again in a few minutes.`);
const feedCheck = verifyUpdateManifest(feedText);
if (!feedCheck.ok || feedCheck.manifest.version !== version || feedCheck.manifest.sha256 !== manifest.sha256) {
  fail(`the public feed manifest did not verify: ${feedCheck.error || 'different version or fingerprint'}`);
}
console.log(`[publish-update] Verified the public feed: signed by the Satrine key, version ${feedCheck.manifest.version}`);

const head = await fetch(downloadUrl, { method: 'HEAD', redirect: 'follow' });
const length = Number(head.headers.get('content-length') || 0);
if (!head.ok) fail(`the installer download address answered HTTP ${head.status}: ${downloadUrl}`);
if (length && length !== manifest.size) fail(`the installer download size (${length}) does not match the manifest (${manifest.size})`);
console.log(`[publish-update] Verified the installer download address: HTTP ${head.status}, ${length ? `${length.toLocaleString('en-US')} bytes` : 'size not reported by HEAD'}`);

console.log('');
console.log(`Published Satrine ${version}.`);
console.log(`  Release page:    ${release.html_url}`);
console.log(`  Installer:       ${downloadUrl}`);
console.log(`  Update feed:     ${rawUrl}`);
console.log('Installed copies of Satrine check this feed at startup and every 6 hours, then show the Update Satrine bar.');
