import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const { ensureTorInstalled, TOR_VERSION, TOR_SHA256 } = require('../lib/tor-install.js');
const { ensureVpnInstalled, USQUE_VERSION, VPN_SHA256 } = require('../lib/vpn-install.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const baseDir = path.resolve(__dirname, '..');

let failed = false;
try {
  const result = await ensureTorInstalled({
    baseDir,
    log: (line) => console.log(line),
  });
  console.log(`[setup] Tor ${TOR_VERSION} is ready (${result.downloaded ? 'downloaded and verified' : 'already installed'}).`);
  console.log(`[setup] SHA-256: ${TOR_SHA256}`);
} catch (err) {
  failed = true;
  console.error(`[setup] Could not install Tor automatically: ${err.message}`);
  console.error('[setup] Satrine will retry the download when it starts, or run "npm run setup" again.');
}

try {
  const result = await ensureVpnInstalled({
    baseDir,
    log: (line) => console.log(line),
  });
  console.log(`[setup] Free VPN engine usque ${USQUE_VERSION} is ready (${result.downloaded ? 'downloaded and verified' : 'already installed'}).`);
  console.log(`[setup] SHA-256: ${VPN_SHA256}`);
} catch (err) {
  failed = true;
  console.error(`[setup] Could not install the Free VPN engine automatically: ${err.message}`);
  console.error('[setup] Satrine will retry the download when the Free VPN starts.');
}

console.log('[setup] AI: no setup needed. Satrine uses keyless free AI services (Kilo Gateway first) with a local fallback.');
if (failed) process.exitCode = 1;
