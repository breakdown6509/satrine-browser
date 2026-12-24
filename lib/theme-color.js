'use strict';

/*
 * Shared accent palette helpers. The main process uses this module with require(),
 * and the browser UI loads the same file as a plain script (window.SatrineThemeColor)
 * so preset themes, the color wheel and the built-in pages all derive the same colors.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SatrineThemeColor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const PRESET_ACCENTS = Object.freeze({
    system: '#55b6ee',
    space: '#55b6ee',
    midnight: '#63b8ff',
    amethyst: '#c3a5ff',
    contrast: '#ffd400',
    nord: '#88c0d0',
    dracula: '#bd93f9',
    gruvbox: '#fabd2f',
    'catppuccin-mocha': '#cba6f7',
    'rose-pine': '#ebbcba',
    'tokyo-night': '#7aa2f7',
    'solarized-dark': '#2aa198',
    warm: '#ffb86b',
    light: '#318bcb',
  });

  /** Accept #rgb, #rrggbb, rgb or rrggbb and return a lowercase #rrggbb value, or ''. */
  function normalizeAccent(value) {
    const raw = String(value == null ? '' : value).trim().toLowerCase();
    const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(raw);
    if (!match) return '';
    const hex = match[1];
    if (hex.length === 3) return `#${hex.split('').map((c) => c + c).join('')}`;
    return `#${hex}`;
  }

  function hexToRgb(hex) {
    const value = normalizeAccent(hex) || PRESET_ACCENTS.space;
    return {
      r: parseInt(value.slice(1, 3), 16),
      g: parseInt(value.slice(3, 5), 16),
      b: parseInt(value.slice(5, 7), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const part = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
    return `#${part(r)}${part(g)}${part(b)}`;
  }

  function rgbToHsl({ r, g, b }) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    return { h: h / 6, s, l };
  }

  function hslToRgb({ h, s, l }) {
    if (s === 0) return { r: l * 255, g: l * 255, b: l * 255 };
    const hue = (p, q, t) => {
      let x = t;
      if (x < 0) x += 1;
      if (x > 1) x -= 1;
      if (x < 1 / 6) return p + (q - p) * 6 * x;
      if (x < 1 / 2) return q;
      if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return { r: hue(p, q, h + 1 / 3) * 255, g: hue(p, q, h) * 255, b: hue(p, q, h - 1 / 3) * 255 };
  }

  function shiftLightness(hex, delta, saturationDelta = 0) {
    const hsl = rgbToHsl(hexToRgb(hex));
    const next = {
      h: hsl.h,
      s: Math.max(0, Math.min(1, hsl.s + saturationDelta)),
      l: Math.max(0.04, Math.min(0.96, hsl.l + delta)),
    };
    const rgb = hslToRgb(next);
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const linear = (c) => {
      const n = c / 255;
      return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  }

  /** Pick dark or light text for a button filled with the accent color. */
  function contrastInk(hex) {
    const l = relativeLuminance(hex);
    const dark = 0.012;
    const light = 1;
    const darkContrast = (l + 0.05) / (dark + 0.05);
    const lightContrast = (light + 0.05) / (l + 0.05);
    return darkContrast >= lightContrast ? '#0b1b2b' : '#ffffff';
  }

  // Very dark or near-white picks keep their hue but stay in a usable lightness range,
  // so focus rings, accent buttons and the Satrine logo never disappear on the dark UI.
  const MIN_ACCENT_LIGHTNESS = 0.38;
  const MAX_ACCENT_LIGHTNESS = 0.88;

  function clampAccent(hex) {
    const hsl = rgbToHsl(hexToRgb(hex));
    const l = Math.max(MIN_ACCENT_LIGHTNESS, Math.min(MAX_ACCENT_LIGHTNESS, hsl.l));
    if (Math.abs(l - hsl.l) < 0.001) return hex;
    const rgb = hslToRgb({ h: hsl.h, s: hsl.s, l });
    return rgbToHex(rgb.r, rgb.g, rgb.b);
  }

  function paletteFor(themeId, customAccent) {
    const requested = normalizeAccent(customAccent) || PRESET_ACCENTS[themeId] || PRESET_ACCENTS.space;
    const accent = clampAccent(requested);
    const rgb = hexToRgb(accent);
    return {
      accent,
      accent2: shiftLightness(accent, 0.10, 0.02),
      rgb: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
      soft: shiftLightness(accent, 0.085, 0.02),
      strong: shiftLightness(accent, -0.10, 0.04),
      light: shiftLightness(accent, 0.16, 0.02),
      hover: shiftLightness(accent, -0.05, 0.02),
      ink: contrastInk(accent),
      logoLight: shiftLightness(accent, 0.21, 0.02),
      logoMid: accent,
      logoDark: shiftLightness(accent, -0.34),
      logoRing: shiftLightness(accent, 0.14, 0.02),
      logoRingHi: shiftLightness(accent, 0.26, 0.02),
    };
  }

  // Logo tint: tableValues for the SVG filter that maps the brightness of the Satrine artwork
  // onto the theme's logo colors (dark, mid, ring, light, highlight). This keeps the exact
  // artwork and makes the logo in the title bar and on the built-in pages (New Tab, Welcome,
  // Torrents, Satine) match every theme and custom accent.
  function logoTintTables(colors) {
    if (!colors) return null;
    const read = (hex) => {
      const c = hexToRgb(hex);
      return [c.r / 255, c.g / 255, c.b / 255];
    };
    const stops = [
      [0, read(colors.logoDark)],
      [0.22, read(colors.logoDark)],
      [0.46, read(colors.logoMid)],
      [0.64, read(colors.logoRing)],
      [0.8, read(colors.logoLight)],
      [0.92, read(colors.logoRingHi)],
      [1, [1, 1, 1]],
    ];
    const sample = (x) => {
      for (let i = 0; i < stops.length - 1; i += 1) {
        const [x0, c0] = stops[i];
        const [x1, c1] = stops[i + 1];
        if (x <= x1) {
          const t = x1 === x0 ? 1 : (x - x0) / (x1 - x0);
          return c0.map((v, k) => v + (c1[k] - v) * t);
        }
      }
      return stops[stops.length - 1][1];
    };
    const count = 13;
    const channels = [[], [], []];
    for (let i = 0; i < count; i += 1) {
      const rgb = sample(i / (count - 1));
      for (let k = 0; k < 3; k += 1) channels[k].push(rgb[k].toFixed(4));
    }
    return { r: channels[0].join(' '), g: channels[1].join(' '), b: channels[2].join(' ') };
  }

  // Pick the logo tint for the active palette. Accessibility high contrast uses the yellow
  // contrast palette for the logo on every surface, like the rest of the high-contrast UI.
  function logoFilterFor(palette, highContrast) {
    return logoTintTables(highContrast ? paletteFor('contrast', '') : palette);
  }

  // The default Satrine Dark theme with no custom accent shows the original Satrine artwork
  // (purple, blue and orange, the same as the desktop icon). Other themes, custom accent colors
  // and high contrast tint the artwork with the active palette.
  function logoOriginalFor(themeId, customAccent, highContrast) {
    return !highContrast && themeId === 'space' && !normalizeAccent(customAccent);
  }

  return { PRESET_ACCENTS, normalizeAccent, paletteFor, logoTintTables, logoFilterFor, logoOriginalFor };
});
