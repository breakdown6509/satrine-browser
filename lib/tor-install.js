'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

// Official Tor Expert Bundle (Tor Project). The hash is from sha256sums.txt for this release.
const TOR_VERSION = '16.0.4';
const TOR_BUNDLE_FILE = `tor-expert-bundle-windows-x86_64-${TOR_VERSION}.tar.gz`;
const TOR_URL = `https://dist.torproject.org/torbrowser/${TOR_VERSION}/${TOR_BUNDLE_FILE}`;
const TOR_SHA256 = 'a604c095282582fb7a466a47c945715f0ea148cbe8bbfe71a070970c702dbbd9';

function torPaths(baseDir) {
  const installDir = path.join(baseDir, 'vendor', 'tor');
  return {
    installDir,
    binary: path.join(installDir, 'tor', 'tor.exe'),
    dataDir: path.join(installDir, 'data'),
    geoip: path.join(installDir, 'data', 'geoip'),
    geoip6: path.join(installDir, 'data', 'geoip6'),
    versionFile: path.join(installDir, 'satrine-tor.json'),
  };
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Download and verify the Tor Expert Bundle when it is not installed.
 * The official archive is checked against a pinned SHA-256 before extraction.
 */
async function ensureTorInstalled({ baseDir, force = false, log = () => {} } = {}) {
  const paths = torPaths(baseDir);
  if (!force && fs.existsSync(paths.binary)) {
    return { installed: true, downloaded: false, ...paths, version: TOR_VERSION };
  }

  fs.mkdirSync(paths.installDir, { recursive: true });
  const archive = path.join(paths.installDir, TOR_BUNDLE_FILE);
  log(`[setup] Downloading Tor Expert Bundle ${TOR_VERSION} from torproject.org ...`);

  const res = await fetch(TOR_URL, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`Tor download failed: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(archive));

  const digest = await sha256File(archive);
  if (digest !== TOR_SHA256) {
    try { fs.rmSync(archive, { force: true }); } catch (_) { /* ignore */ }
    throw new Error(`Tor archive checksum mismatch. Expected ${TOR_SHA256}, got ${digest}`);
  }
  log('[setup] Checksum matches the official Tor Project release.');

  // tar is only needed when Tor must be downloaded and extracted, not on normal startup.
  const tar = require('tar');
  await tar.x({ file: archive, cwd: paths.installDir, strict: true });
  if (!fs.existsSync(paths.binary)) {
    throw new Error('Tor archive extracted, but tor.exe was not found.');
  }
  fs.writeFileSync(paths.versionFile, JSON.stringify({
    version: TOR_VERSION,
    sha256: TOR_SHA256,
    source: TOR_URL,
    installedAt: new Date().toISOString(),
  }, null, 2));
  try { fs.rmSync(archive, { force: true }); } catch (_) { /* ignore */ }
  log(`[setup] Tor is installed at ${paths.binary}`);
  return { installed: true, downloaded: true, ...paths, version: TOR_VERSION };
}

module.exports = {
  TOR_VERSION,
  TOR_URL,
  TOR_SHA256,
  torPaths,
  sha256File,
  ensureTorInstalled,
};
