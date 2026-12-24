'use strict';

/*
 * User-Agent Client Hints for a Chromium browser that presents itself as desktop Google Chrome.
 *
 * Chrome does not choose the fake GREASE brand, its version or the order of the three brands
 * at random. They come from fixed tables indexed by the major version (Chromium's
 * GenerateBrandVersionList). Sign-in pages and bot checks can compare the version a browser
 * claims with these values, so a browser that says "Chrome" must send the matching list.
 */

// Chromium's GREASE tables, in source order.
const GREASE_CHARS = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
const GREASE_VERSIONS = ['8', '99', '24'];
// Brand positions [GREASE, Chromium, Google Chrome], one order for each major % 6.
const BRAND_ORDERS = [
  [0, 1, 2], // 0: GREASE, Chromium, Google Chrome
  [0, 2, 1], // 1: GREASE, Google Chrome, Chromium
  [1, 0, 2], // 2: Chromium, GREASE, Google Chrome
  [2, 0, 1], // 3: Google Chrome, GREASE, Chromium
  [1, 2, 0], // 4: Chromium, Google Chrome, GREASE
  [2, 1, 0], // 5: Google Chrome, Chromium, GREASE
];

/**
 * Build Chrome's brand list for a full Chrome version such as "156.0.8078.159".
 * Returns the significant-version brands (navigator.userAgentData.brands and Sec-CH-UA),
 * the full-version list (uaFullVersion list and Sec-CH-UA-Full-Version-List), the full
 * version string and the major version.
 */
function chromeBrandList(fullVersion) {
  const full = String(fullVersion || '').trim();
  const parsed = Number.parseInt(full.split('.')[0], 10);
  const major = Number.isFinite(parsed) && parsed > 0 ? parsed : 156;
  const greaseBrand = `Not${GREASE_CHARS[major % 11]}A${GREASE_CHARS[(major + 1) % 11]}Brand`;
  const greaseVersion = GREASE_VERSIONS[major % 3];
  const items = [
    { brand: greaseBrand, version: greaseVersion, fullVersion: `${greaseVersion}.0.0.0` },
    { brand: 'Chromium', version: String(major), fullVersion: full },
    { brand: 'Google Chrome', version: String(major), fullVersion: full },
  ];
  const order = BRAND_ORDERS[major % 6];
  return {
    fullVersion: full,
    major: String(major),
    brands: order.map((i) => ({ brand: items[i].brand, version: items[i].version })),
    fullVersionList: order.map((i) => ({ brand: items[i].brand, version: items[i].fullVersion })),
  };
}

/** Serialize a brand list the way the Sec-CH-UA headers are written. */
function serializeBrandList(list) {
  return (list || []).map((item) => `"${item.brand}";v="${item.version}"`).join(', ');
}

// High-entropy hints. Desktop Chrome sends them only when the site asks for them with an
// Accept-CH response header. Keys are Accept-CH tokens in lowercase.
const HIGH_ENTROPY_HINTS = {
  'sec-ch-ua-arch': { header: 'Sec-CH-UA-Arch', value: () => '"x86"' },
  'sec-ch-ua-bitness': { header: 'Sec-CH-UA-Bitness', value: () => '"64"' },
  'sec-ch-ua-form-factors': { header: 'Sec-CH-UA-Form-Factors', value: () => '"Desktop"' },
  'sec-ch-ua-full-version': { header: 'Sec-CH-UA-Full-Version', value: (list) => `"${list.fullVersion}"` },
  'sec-ch-ua-full-version-list': { header: 'Sec-CH-UA-Full-Version-List', value: (list) => serializeBrandList(list.fullVersionList) },
  'sec-ch-ua-model': { header: 'Sec-CH-UA-Model', value: () => '""' },
  'sec-ch-ua-platform-version': { header: 'Sec-CH-UA-Platform-Version', value: () => '"19.0.0"' },
  'sec-ch-ua-wow64': { header: 'Sec-CH-UA-WoW64', value: () => '?0' },
};

/**
 * Sec-CH-UA* request headers a current desktop Chrome sends for the given full version.
 * Chrome sends only the low-entropy hints (brands, mobile, platform) on its own. High-entropy
 * hints are added only for the Accept-CH tokens the site asked for, for example
 * "Sec-CH-UA-Arch" or "Sec-CH-UA-Full-Version-List".
 */
function chromeHintHeaders(fullVersion, acceptCh = []) {
  const list = chromeBrandList(fullVersion);
  const headers = {
    'Sec-CH-UA': serializeBrandList(list.brands),
    'Sec-CH-UA-Mobile': '?0',
    'Sec-CH-UA-Platform': '"Windows"',
  };
  const asked = Array.isArray(acceptCh) ? acceptCh : (acceptCh instanceof Set ? [...acceptCh] : []);
  for (const token of asked) {
    const hint = HIGH_ENTROPY_HINTS[String(token || '').trim().toLowerCase()];
    if (hint) headers[hint.header] = hint.value(list);
  }
  return headers;
}

module.exports = { chromeBrandList, chromeHintHeaders, serializeBrandList };
