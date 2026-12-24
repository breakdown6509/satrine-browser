'use strict';

const MAX_THEME_IMAGE_BYTES = 20 * 1024 * 1024;

const THEME_IMAGE_TYPES = Object.freeze({
  'image/png': Object.freeze({ label: 'PNG', extensions: Object.freeze(['png']) }),
  'image/jpeg': Object.freeze({ label: 'JPEG', extensions: Object.freeze(['jpg', 'jpeg']) }),
  'image/webp': Object.freeze({ label: 'WebP', extensions: Object.freeze(['webp']) }),
  'image/gif': Object.freeze({ label: 'GIF', extensions: Object.freeze(['gif']) }),
  'image/bmp': Object.freeze({ label: 'BMP', extensions: Object.freeze(['bmp']) }),
});

function startsWith(buffer, bytes, offset = 0) {
  if (buffer.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i += 1) {
    if (buffer[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function asciiAt(buffer, text, offset = 0) {
  if (buffer.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (buffer[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** Detect a supported image type from its magic bytes. SVG and other markup are rejected. */
function detectImageMime(buffer) {
  if (!buffer || typeof buffer.length !== 'number') return '';
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (asciiAt(buffer, 'GIF87a') || asciiAt(buffer, 'GIF89a')) return 'image/gif';
  if (asciiAt(buffer, 'RIFF') && asciiAt(buffer, 'WEBP', 8)) return 'image/webp';
  if (asciiAt(buffer, 'BM')) return 'image/bmp';
  return '';
}

function isSupportedThemeImage(mime) {
  return Object.prototype.hasOwnProperty.call(THEME_IMAGE_TYPES, String(mime || ''));
}

module.exports = {
  MAX_THEME_IMAGE_BYTES,
  THEME_IMAGE_TYPES,
  detectImageMime,
  isSupportedThemeImage,
};
