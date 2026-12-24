import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/*
 * Builds the portable Satrine distribution from dist/win-unpacked:
 *   dist/Satrine-Portable-<version>-win-x64/      folder with portable.flag next to the exe
 *   dist/Satrine-Portable-<version>-win-x64.zip   same folder, zipped
 *
 * Portable mode keeps data in <folder>/SatrineData and downloads in <folder>/Downloads.
 * No installer and no writes to AppData are needed.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const distDir = path.join(root, 'dist');
const sourceDir = path.join(distDir, 'win-unpacked');
const exeName = 'Satrine Browser.exe';
const folderName = `Satrine-Portable-${pkg.version}-win-x64`;
const destDir = path.join(distDir, folderName);
const zipPath = path.join(distDir, `${folderName}.zip`);

if (!fs.existsSync(path.join(sourceDir, exeName))) {
  console.error(`[portable] ${path.relative(root, sourceDir)} is missing. Run "npm run pack" first.`);
  process.exit(1);
}

function dirSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

if (fs.existsSync(destDir)) {
  for (const dataName of ['SatrineData', 'Downloads']) {
    if (fs.existsSync(path.join(destDir, dataName))) {
      console.error(`[portable] ${path.relative(root, destDir)} contains ${dataName}. Move or remove the old portable folder before rebuilding.`);
      process.exit(1);
    }
  }
}

console.log('[portable] Copying the unpacked app...');
if (fs.existsSync(destDir)) fs.rmSync(destDir, { recursive: true, force: true });
if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });
fs.cpSync(sourceDir, destDir, { recursive: true });

// This marker turns on portable mode in main.js (data and downloads stay next to the exe).
fs.writeFileSync(path.join(destDir, 'portable.flag'), [
  'Satrine portable mode',
  '',
  'Keep this file next to Satrine Browser.exe.',
  'Bookmarks, history, settings, Tor and Free VPN data, and logs go to the SatrineData folder next to this app.',
  'Downloads go to the Downloads folder next to this app (torrents go to Downloads\\Torrents).',
  'Remove this file to use the normal AppData folder again.',
  '',
].join('\r\n'), 'utf8');

fs.writeFileSync(path.join(destDir, 'README-Portable.txt'), [
  `Satrine Browser ${pkg.version} - Portable (Windows 64-bit)`,
  '',
  'HOW TO USE',
  '1. Extract the whole folder from the zip to a writable place (for example a USB drive or your Desktop).',
  '2. Run "Satrine Browser.exe". No installation is needed.',
  '3. Keep portable.flag next to the exe. It stores all data in SatrineData and downloads in Downloads,',
  '   both inside this folder. Nothing is written to AppData.',
  '',
  'NOTES',
  '- The Tor shield and Free VPN need the bundled engines in resources\\vendor\\tor and resources\\vendor\\vpn. Keep the resources folder with the exe.',
  '- To move the browser, copy or move the whole folder. Your bookmarks, history, settings and downloads move with it.',
  '- The Free VPN (Cloudflare WARP) is free and enabled by default. It connects when the Tor shield is off. Tor has priority when both are on.',
  '- Torrents still work only while the Tor shield is off, because BitTorrent peer traffic does not go through Tor or the Free VPN.',
  '- The installer (Install Satrine.exe) is separate. This folder is the portable build.',
  '',
].join('\r\n'), 'utf8');

console.log('[portable] Creating zip...');
const zipIsValid = (result) => result.status === 0 && fs.existsSync(zipPath) && fs.statSync(zipPath).size > 0;
let zipped = false;
const systemTar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
if (fs.existsSync(systemTar)) {
  const result = spawnSync(systemTar, ['-a', '-c', '-f', zipPath, '-C', distDir, folderName], { stdio: 'inherit' });
  if (zipIsValid(result)) zipped = true;
  else fs.rmSync(zipPath, { force: true });
}
if (!zipped) {
  const ps = `Compress-Archive -Path "${destDir}" -DestinationPath "${zipPath}" -Force -CompressionLevel Optimal`;
  const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { stdio: 'inherit' });
  if (!zipIsValid(result)) {
    fs.rmSync(zipPath, { force: true });
    console.error('[portable] Could not create the zip file.');
    process.exit(1);
  }
}

console.log(`[portable] Folder: ${path.relative(root, destDir)} (${mb(dirSize(destDir))})`);
console.log(`[portable] Zip:    ${path.relative(root, zipPath)} (${mb(fs.statSync(zipPath).size)})`);
console.log('[portable] Portable mode is active when portable.flag is next to Satrine Browser.exe.');
