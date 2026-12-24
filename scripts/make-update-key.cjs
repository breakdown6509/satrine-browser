#!/usr/bin/env node
'use strict';

// Create a new Ed25519 key pair for signing Satrine update manifests.
//
// Usage:
//   node scripts/make-update-key.cjs [--out keys/satrine-update-private.pem] [--force]
//
// The private key stays on the maintainer's computer (keys/ is not packed into
// the app and is listed in .gitignore). Replace UPDATE_PUBLIC_KEY_PEM in
// lib/updater.js with the printed public key and rebuild Satrine when you
// change the key pair. Old builds will then reject manifests signed with the
// old key, so keep using the same pair for released versions.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const argv = process.argv.slice(2);
const outIndex = argv.indexOf('--out');
const outPath = outIndex >= 0 && argv[outIndex + 1]
  ? path.resolve(argv[outIndex + 1])
  : path.join(__dirname, '..', 'keys', 'satrine-update-private.pem');
if (fs.existsSync(outPath) && !argv.includes('--force')) {
  console.error(`Key already exists: ${outPath} (use --force to replace it)`);
  process.exit(1);
}
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, privatePem, { mode: 0o600 });
console.log(`Private key written to ${outPath} (keep this file secret)`);
console.log('Public key for UPDATE_PUBLIC_KEY_PEM in lib/updater.js:');
console.log(publicPem);
