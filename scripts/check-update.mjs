#!/usr/bin/env node
// Live check of the published Satrine update, without a GitHub token (the installed app's view).
// Reads the public GitHub releases list, the signed update-manifest.json on the release and the
// public legacy 1.5.x feed, and checks the download addresses and file sizes.
//
// Usage:
//   node scripts/check-update.mjs                 # checks the version in package.json
//   node scripts/check-update.mjs --version 1.6.1
//
// Local files in dist/ (when present) are compared with the GitHub digests. The script only
// reads; it changes nothing and exits 1 if a check fails.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const updater = require('../lib/updater.js');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const argv = process.argv.slice(2);
let version = pkg.version;
const vIndex = argv.indexOf('--version');
if (vIndex >= 0 && argv[vIndex + 1]) version = argv[vIndex + 1].trim().replace(/^v/i, '');
if (!updater.isValidVersion(version)) {
  console.error(`check-update: invalid version: ${version}`);
  process.exit(2);
}

let fails = 0;
const check = (ok, label) => { if (!ok) fails += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`); };
const sha256 = (file) => {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let n;
  while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  fs.closeSync(fd);
  return h.digest('hex');
};
const NO_TOKEN = { 'User-Agent': 'satrine-check-update' };
const repo = updater.GITHUB_UPDATE_REPO;
const assets = {
  installer: `Install-Satrine-${version}.exe`,
  portable: `Satrine-Portable-${version}-win-x64.zip`,
  standalone: `Satrine-Standalone-${version}-win-x64.exe`,
  cleanzip: `Satrine-Browser-${version}.zip`,
};
const localFiles = {
  installer: path.join(ROOT, 'dist', 'Install Satrine.exe'),
  portable: path.join(ROOT, 'dist', assets.portable),
  standalone: path.join(ROOT, 'dist', assets.standalone),
  cleanzip: path.join(ROOT, 'dist', assets.cleanzip),
};
const local = {};
for (const [key, file] of Object.entries(localFiles)) {
  if (fs.existsSync(file)) local[key] = { size: fs.statSync(file).size, sha: sha256(file) };
}
console.log(`Checking published Satrine ${version} in ${repo} (current package.json version ${pkg.version})`);

// 1. Public releases list (no token).
const listRes = await fetch(updater.GITHUB_RELEASES_URL, { headers: { ...NO_TOKEN, Accept: 'application/vnd.github+json' } });
check(listRes.status === 200, `GitHub releases list answers HTTP ${listRes.status}`);
const releases = listRes.ok ? await listRes.json() : [];
const tag = Array.isArray(releases) ? releases.find((r) => r.tag_name === `v${version}` || r.tag_name === version) : null;
check(Boolean(tag && !tag.draft && !tag.prerelease), `release v${version} exists and is a full release`);
const tagAssets = (tag && Array.isArray(tag.assets)) ? tag.assets : [];
const found = tagAssets.map((a) => a.name);
const want = [...Object.values(assets), updater.GITHUB_MANIFEST_ASSET];
check(want.every((n) => found.includes(n)), `release v${version} holds all expected files: ${want.join(', ')}`);

// 2. The app's own selection for older copies and for the same version.
const pickCurrent = updater.selectGithubUpdate(releases, version);
check(pickCurrent.ok && pickCurrent.candidate === null, `a ${version} copy reports up to date (no newer release)`);
const older = (Array.isArray(releases) ? releases : [])
  .map((r) => String(r.tag_name || '').replace(/^v/i, ''))
  .filter((v) => updater.isValidVersion(v) && updater.compareVersions(v, version) < 0)
  .sort((a, b) => updater.compareVersions(b, a));
const probe = [];
if (older[0]) probe.push(older[0]);
for (const legacy of ['1.5.0', '1.5.1']) {
  if (updater.compareVersions(legacy, version) < 0 && !probe.includes(legacy)) probe.push(legacy);
}
for (const from of probe) {
  const pick = updater.selectGithubUpdate(releases, from);
  check(pick.ok && Boolean(pick.candidate) && pick.candidate.version === version && Boolean(pick.candidate.manifestUrl), `selectGithubUpdate(releases, '${from}') finds ${pick.candidate && pick.candidate.version} with the signed manifest`);
}

// 3. GitHub latest release.
const latestRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: NO_TOKEN });
const latest = latestRes.ok ? await latestRes.json() : {};
check(latestRes.status === 200 && String(latest.tag_name || '').replace(/^v/i, '') === version && latest.name === `Satrine ${version}`, `latest release is v${version} (${latest.name})`);

// 4. Signed manifest asset on the release.
const manifestAsset = tagAssets.find((a) => a.name === updater.GITHUB_MANIFEST_ASSET);
let manifest = {};
let manifestText = '';
if (manifestAsset && manifestAsset.browser_download_url) {
  const res = await fetch(manifestAsset.browser_download_url + '?t=' + Date.now(), { cache: 'no-store', headers: NO_TOKEN });
  manifestText = res.ok ? await res.text() : '';
}
const mCheck = updater.verifyUpdateManifest(manifestText);
check(mCheck.ok, `release manifest signature verifies with the embedded Satrine key${mCheck.ok ? '' : ': ' + mCheck.error}`);
manifest = mCheck.manifest || {};
const installerAsset = tagAssets.find((a) => a.name === assets.installer);
const installerSha = updater.githubAssetSha256(installerAsset);
check(Boolean(installerAsset) && manifest.version === version && manifest.size === installerAsset.size && manifest.sha256 === installerSha, 'release manifest version, size and SHA-256 match the GitHub installer asset');
check(Boolean(installerAsset) && manifest.url === `https://github.com/${repo}/releases/download/v${version}/${assets.installer}`, 'release manifest points at the installer asset on GitHub');
check(Boolean(manifest.notes) && manifest.notes.trim() === String(latest.body || '').trim(), 'release page body and signed manifest notes are the same text');
if (local.installer) check(manifest.sha256 === local.installer.sha && manifest.size === local.installer.size, 'release manifest matches the local dist/Install Satrine.exe (size and SHA-256)');

// 5. Legacy feed for 1.5.x copies (raw.githubusercontent.com, no token).
const rawUrl = updater.legacyFeedRawUrl();
const rawRes = await fetch(rawUrl + '?t=' + Date.now(), { cache: 'no-store', headers: { ...NO_TOKEN, 'Cache-Control': 'no-cache' } });
check(rawRes.status === 200, `legacy feed answers HTTP ${rawRes.status}`);
const rawCheck = updater.verifyUpdateManifest(rawRes.ok ? await rawRes.text() : '');
check(rawCheck.ok && rawCheck.manifest.version === version && rawCheck.manifest.sha256 === manifest.sha256 && rawCheck.manifest.size === manifest.size, 'legacy feed manifest is signed and has the same version, size and SHA-256');
if (rawCheck.ok) {
  const legacyNewer = ['1.5.0', '1.5.1'].filter((x) => updater.compareVersions(x, version) < 0)
    .every((x) => updater.compareVersions(rawCheck.manifest.version, x) > 0);
  check(legacyNewer, '1.5.x copies see the feed version as newer than their own');
  check(updater.isGithubAssetUrl(rawCheck.manifest.url), 'the legacy feed installer address is a Satrine GitHub release asset');
}

// 6. Every release file answers HTTP 200 with the right size (HEAD, like the updater check).
async function headCheck(key) {
  const name = assets[key];
  const asset = tagAssets.find((a) => a.name === name);
  if (!asset) { check(false, `${name} is missing from the release`); return; }
  const res = await fetch(asset.browser_download_url, { method: 'HEAD', redirect: 'follow', headers: NO_TOKEN });
  const len = Number(res.headers.get('content-length') || 0);
  check(res.ok && len === asset.size, `${name} HEAD answers ${res.status} with ${len} bytes (release asset ${asset.size})`);
  const digest = updater.githubAssetSha256(asset);
  check(Boolean(digest), `${name} has a GitHub SHA-256 digest (${digest.slice(0, 16)}...)`);
  if (local[key]) check(digest === local[key].sha && asset.size === local[key].size, `${name} GitHub digest and size match the local dist file`);
}
for (const key of Object.keys(assets)) await headCheck(key);

console.log(fails ? `\nFAILED ${fails} CHECK(S)` : `\nALL LIVE UPDATE CHECKS FOR SATRINE ${version} PASSED`);
process.exit(fails ? 1 : 0);
