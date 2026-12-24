#!/usr/bin/env node
'use strict';

// Build and sign a Satrine update feed file.
//
// Usage:
//   node scripts/make-update-manifest.cjs --file "dist/Install Satrine.exe" ^
//     --version 1.0.1 --url "https://downloads.example.com/satrine/Install-Satrine-1.0.1.exe" ^
//     --notes "What is new in this version." [--key keys/satrine-update-private.pem]
//     [--out update-manifest.json]
//
// Upload the installer and the manifest JSON (as update-manifest.json) to a GitHub release of
// breakdown6509/satrine-browser; `npm run publish:update` does that for you. The manifest is
// signed with the private key that matches UPDATE_PUBLIC_KEY_PEM in lib/updater.js.

const fs = require('fs');
const path = require('path');
const { isValidVersion, isHttpsUrl, signUpdateManifest, sha256File } = require('../lib/updater');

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
  console.error(`make-update-manifest: ${message}`);
  process.exit(1);
}

const args = parseArgs(process.argv.slice(2));
const file = args.file;
const version = args.version;
const url = args.url;
if (typeof file !== 'string') fail('missing --file (path to the built Install Satrine.exe)');
if (!isValidVersion(version)) fail('missing or invalid --version (for example 1.0.1)');
if (!isHttpsUrl(url)) fail('missing or invalid --url (the download address must use https://)');
if (!fs.existsSync(file)) fail(`file not found: ${file}`);

const keyPath = typeof args.key === 'string' ? args.key : path.join(__dirname, '..', 'keys', 'satrine-update-private.pem');
if (!fs.existsSync(keyPath)) fail(`signing key not found: ${keyPath}`);
const privateKeyPem = fs.readFileSync(keyPath, 'utf8');

const stat = fs.statSync(file);
const manifest = {
  version: String(version).trim(),
  url: String(url).trim(),
  sha256: sha256File(file),
  size: stat.size,
  notes: typeof args.notes === 'string' ? args.notes.trim().slice(0, 2000) : '',
  publishedAt: new Date().toISOString(),
};
manifest.signature = signUpdateManifest(manifest, privateKeyPem);

const outPath = typeof args.out === 'string' ? args.out : path.join(process.cwd(), 'update-manifest.json');
fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`Wrote ${outPath}`);
console.log(`  version ${manifest.version}`);
console.log(`  size    ${manifest.size} bytes`);
console.log(`  sha256  ${manifest.sha256}`);
console.log('Upload the installer and update-manifest.json to a GitHub release of breakdown6509/satrine-browser (or run npm run publish:update).');
