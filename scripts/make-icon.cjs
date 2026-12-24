'use strict';

/*
 * Builds the Satrine app icon: just the planet emblem from app/brand/satrine-mark.png on a
 * transparent square. There is no background tile and no wording (no "Satrine Browser" text).
 * The emblem is trimmed to its visible pixels and drawn at ART_WIDTH_RATIO (0.953) of the icon
 * width, so it is as wide as the Google Chrome and Microsoft Edge icons; its height keeps the
 * artwork's own wider-than-tall shape.
 *   build/icon.png  (512x512, transparent background)
 *   build/icon.ico  (16, 24, 32, 48, 64, 128 and 256 px images)
 *
 * Run with: npm run icon   (or: npx electron scripts/make-icon.cjs)
 * scripts/make-brand-assets.py writes the same icon from the source artwork.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');
const BRAND_ART = path.join(ROOT, 'app', 'brand', 'satrine-mark.png');
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const CANVAS = 512;
// Emblem width as a share of the icon width. Keep the same value as ICON_FILL in
// scripts/make-brand-assets.py and as the Chrome and Edge icons.
const ART_WIDTH_RATIO = 0.953;

function iconHtml() {
  const art = `data:image/png;base64,${fs.readFileSync(BRAND_ART).toString('base64')}`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; width: ${CANVAS}px; height: ${CANVAS}px; background: transparent; overflow: hidden; }
  #art { position: absolute; display: block; max-width: none; }
</style>
</head>
<body><img id="art" src="${art}" alt=""></body>
</html>`;
}

// Runs in the page: find the visible pixel box of the artwork and place the image so that box
// is centered and ART_WIDTH_RATIO of the canvas wide.
const PLACE_SCRIPT = `(async () => {
  const img = document.getElementById('art');
  try { await img.decode(); } catch (_) { return false; }
  if (!img.complete || !img.naturalWidth) return false;
  const probe = document.createElement('canvas');
  probe.width = img.naturalWidth;
  probe.height = img.naturalHeight;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let minX = probe.width; let maxX = -1; let minY = probe.height; let maxY = -1;
  for (let y = 0; y < probe.height; y += 1) {
    for (let x = 0; x < probe.width; x += 1) {
      if (pixels[(y * probe.width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return false;
  const artW = maxX - minX + 1;
  const scale = (${CANVAS} * ${ART_WIDTH_RATIO}) / artW;
  img.style.width = (probe.width * scale) + 'px';
  img.style.height = (probe.height * scale) + 'px';
  img.style.left = ((${CANVAS} / 2) - (((minX + maxX + 1) / 2) * scale)) + 'px';
  img.style.top = ((${CANVAS} / 2) - (((minY + maxY + 1) / 2) * scale)) + 'px';
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return true;
})()`;

function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // icon type
  header.writeUInt16LE(count, 4);
  const directory = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  pngBuffers.forEach((buf, i) => {
    const size = SIZES[i];
    const entry = 16 * i;
    directory.writeUInt8(size >= 256 ? 0 : size, entry);
    directory.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    directory.writeUInt8(0, entry + 2);
    directory.writeUInt8(0, entry + 3);
    directory.writeUInt16LE(1, entry + 4); // planes
    directory.writeUInt16LE(32, entry + 6); // bits per pixel
    directory.writeUInt32LE(buf.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, directory, ...pngBuffers]);
}

async function capture(win, html) {
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  const ready = await win.webContents.executeJavaScript(PLACE_SCRIPT);
  if (!ready) throw new Error('Brand artwork did not load for the icon.');
  await new Promise((resolve) => setTimeout(resolve, 150));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width: CANVAS, height: CANVAS });
  if (image.isEmpty()) throw new Error('Icon capture was empty.');
  // Guard against a blank transparent frame: the Satrine artwork must cover a real part of the icon.
  const bitmap = image.toBitmap();
  let opaque = 0;
  for (let i = 3; i < bitmap.length; i += 4) if (bitmap[i] > 16) opaque += 1;
  if (opaque < (CANVAS * CANVAS) * 0.05) throw new Error('Icon capture contains too little artwork.');
  return image;
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  try {
    fs.mkdirSync(BUILD_DIR, { recursive: true });
    if (!fs.existsSync(BRAND_ART)) throw new Error(`Brand artwork is missing: ${BRAND_ART}`);
    const win = new BrowserWindow({
      width: CANVAS,
      height: CANVAS,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      webPreferences: { offscreen: true, contextIsolation: true, sandbox: true },
    });
    const icon = await capture(win, iconHtml());
    fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), icon.toPNG());
    const resized = SIZES.map((size) => icon.resize({ width: size, height: size, quality: 'best' }).toPNG());
    fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), buildIco(resized));
    console.log(`Icon written: ${path.join(BUILD_DIR, 'icon.ico')} (${SIZES.join(', ')} px)`);
    console.log(`Preview written: ${path.join(BUILD_DIR, 'icon.png')}`);
    win.destroy();
    app.quit();
  } catch (err) {
    console.error(`Icon generation failed: ${err.message}`);
    app.exit(1);
  }
});
