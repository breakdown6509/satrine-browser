'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

// usque (MIT): an open-source client for Cloudflare WARP's MASQUE protocol.
// It registers a free WARP device and exposes the tunnel as a local SOCKS5 proxy.
// Both hashes were checked against the official GitHub release asset for this version.
const USQUE_VERSION = '4.2.1';
const VPN_ARCHIVE_FILE = `usque_${USQUE_VERSION}_windows_amd64.zip`;
const VPN_URL = `https://github.com/Diniboy1123/usque/releases/download/v${USQUE_VERSION}/${VPN_ARCHIVE_FILE}`;
const VPN_SHA256 = 'f6f7f0a1a2bc9bcc15cf563ec1f892d00690a92c086b23ed3211b802209099e7';
const VPN_EXE_SHA256 = '122f2e40208e81bb814fcb4be4fbbbdc9246860f1f3784f72ae4512b97667e91';

function vpnPaths(baseDir) {
  const installDir = path.join(baseDir, 'vendor', 'vpn');
  return {
    installDir,
    binary: path.join(installDir, 'usque.exe'),
    licenseFile: path.join(installDir, 'LICENSE.md'),
    versionFile: path.join(installDir, 'satrine-vpn.json'),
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

/** Read one file from a standard ZIP archive without external tools. */
function extractZipEntry(buffer, wantedName) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('The VPN archive is not a valid ZIP file.');
  }
  let eocd = -1;
  const min = Math.max(0, buffer.length - 0xffff - 22);
  for (let i = buffer.length - 22; i >= min; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('The VPN archive has no ZIP directory.');
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < entries; i += 1) {
    if (offset < 0 || offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('The VPN archive directory is damaged.');
    }
    const flags = buffer.readUInt16LE(offset + 8);
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8');
    if (name === wantedName || name.endsWith(`/${wantedName}`)) {
      if (flags & 0x1) throw new Error('The VPN archive entry is encrypted.');
      if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
        throw new Error('The VPN archive file header is damaged.');
      }
      const localNameLen = buffer.readUInt16LE(localOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      const end = start + compressedSize;
      if (end > buffer.length) throw new Error('The VPN archive entry is cut off.');
      const compressed = buffer.subarray(start, end);
      let data;
      if (method === 0) data = Buffer.from(compressed);
      else if (method === 8) data = zlib.inflateRawSync(compressed);
      else throw new Error(`The VPN archive uses unsupported compression (${method}).`);
      if (uncompressedSize && data.length !== uncompressedSize) {
        throw new Error('The VPN archive entry size does not match.');
      }
      return data;
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`The VPN archive does not contain ${wantedName}.`);
}

/**
 * Download and verify the usque Windows binary when it is not installed.
 * The release archive and extracted executable are checked against pinned SHA-256 values.
 */
async function ensureVpnInstalled({ baseDir, force = false, log = () => {} } = {}) {
  const paths = vpnPaths(baseDir);
  if (!force && fs.existsSync(paths.binary)) {
    return { installed: true, downloaded: false, ...paths, version: USQUE_VERSION };
  }

  fs.mkdirSync(paths.installDir, { recursive: true });
  const archive = path.join(paths.installDir, `${VPN_ARCHIVE_FILE}.part`);
  log(`[setup] Downloading usque ${USQUE_VERSION} from github.com ...`);
  const res = await fetch(VPN_URL, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`VPN download failed: HTTP ${res.status}`);
  }
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(archive));
    const digest = await sha256File(archive);
    if (digest !== VPN_SHA256) {
      throw new Error(`VPN archive checksum mismatch. Expected ${VPN_SHA256}, got ${digest}`);
    }
    log('[setup] Checksum matches the pinned usque release.');

    const zip = fs.readFileSync(archive);
    const exe = extractZipEntry(zip, 'usque.exe');
    const exeDigest = crypto.createHash('sha256').update(exe).digest('hex');
    if (exeDigest !== VPN_EXE_SHA256) {
      throw new Error(`VPN executable checksum mismatch. Expected ${VPN_EXE_SHA256}, got ${exeDigest}`);
    }
    fs.writeFileSync(paths.binary, exe, { mode: 0o755 });
    try {
      fs.writeFileSync(paths.licenseFile, extractZipEntry(zip, 'LICENSE.md'));
    } catch (_) { /* the license notice is optional for the binary to run */ }
    fs.writeFileSync(paths.versionFile, JSON.stringify({
      version: USQUE_VERSION,
      archiveSha256: VPN_SHA256,
      exeSha256: VPN_EXE_SHA256,
      source: VPN_URL,
      installedAt: new Date().toISOString(),
    }, null, 2));
    log(`[setup] Free VPN engine is installed at ${paths.binary}`);
    return { installed: true, downloaded: true, ...paths, version: USQUE_VERSION };
  } finally {
    try { fs.rmSync(archive, { force: true }); } catch (_) { /* ignore */ }
  }
}

module.exports = {
  USQUE_VERSION,
  VPN_URL,
  VPN_SHA256,
  VPN_EXE_SHA256,
  vpnPaths,
  sha256File,
  extractZipEntry,
  ensureVpnInstalled,
};
