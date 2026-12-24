'use strict';

// Satine is Satrine's own built-in search engine. Users can choose another engine in Settings.
const SATINE_SCHEME = 'satine';
const SATINE_SEARCH_URL = 'satine://search/';
const TORRENTS_URL = 'satrine://torrents/';
const WELCOME_URL = 'satrine://welcome/';

function buildSatineUrl(query) {
  return `${SATINE_SEARCH_URL}?q=${encodeURIComponent(String(query || ''))}`;
}

// Search engines a user can pick in Settings. Satine stays the default. Public engines open their
// normal results page in a tab, so queries use the active Tor or VPN route like any other page.
const DEFAULT_SEARCH_ENGINE = 'satine';
const SEARCH_ENGINES = Object.freeze([
  Object.freeze({
    id: 'satine', name: 'Satine', builtIn: true, host: '', searchUrl: '',
    description: 'Built into Satrine. Searches its own site index and your local bookmarks and history. It never sends queries to a public search engine.',
  }),
  Object.freeze({
    id: 'duckduckgo', name: 'DuckDuckGo', builtIn: false, host: 'duckduckgo.com', searchUrl: 'https://duckduckgo.com/?q=',
    description: 'Public search engine with a large web index. Queries go to duckduckgo.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'google', name: 'Google', builtIn: false, host: 'www.google.com', searchUrl: 'https://www.google.com/search?q=',
    description: 'The largest public web index. Queries go to google.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'bing', name: 'Bing', builtIn: false, host: 'www.bing.com', searchUrl: 'https://www.bing.com/search?q=',
    description: 'Public search engine from Microsoft. Queries go to bing.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'yahoo', name: 'Yahoo', builtIn: false, host: 'search.yahoo.com', searchUrl: 'https://search.yahoo.com/search?p=',
    description: 'Public search engine from Yahoo. Queries go to search.yahoo.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'brave', name: 'Brave Search', builtIn: false, host: 'search.brave.com', searchUrl: 'https://search.brave.com/search?q=',
    description: 'Public search engine with its own web index. Queries go to search.brave.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'startpage', name: 'Startpage', builtIn: false, host: 'www.startpage.com', searchUrl: 'https://www.startpage.com/sp/search?query=',
    description: 'Public search engine that returns private Google results. Queries go to startpage.com through your current Tor or VPN route.',
  }),
  Object.freeze({
    id: 'ecosia', name: 'Ecosia', builtIn: false, host: 'www.ecosia.org', searchUrl: 'https://www.ecosia.org/search?q=',
    description: 'Public search engine that uses Bing results and funds tree planting. Queries go to ecosia.org through your current Tor or VPN route.',
  }),
]);
// Accept the names older builds used for a saved search engine choice.
const SEARCH_ENGINE_ALIASES = Object.freeze({
  satine: 'satine', 'satine search': 'satine',
  duckduckgo: 'duckduckgo', ddg: 'duckduckgo', 'duck duck go': 'duckduckgo',
  google: 'google', bing: 'bing', yahoo: 'yahoo', 'yahoo search': 'yahoo', brave: 'brave', 'brave search': 'brave',
  startpage: 'startpage', ecosia: 'ecosia',
  custom: 'custom', 'custom search': 'custom',
});
// A custom search engine is a name and an https address with %s where the search words go, for
// example https://example.com/search?q=%s. http, script and data addresses are refused.
const CUSTOM_SEARCH_ENGINE = 'custom';
const CUSTOM_SEARCH_PLACEHOLDER = '%s';
function cleanCustomSearch(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const name = String(src.name == null ? '' : src.name).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30);
  const url = String(src.url == null ? '' : src.url).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 500);
  if (!name || !url || url.length > 500) return null;
  if (!/^https:\/\//i.test(url)) return null;
  const afterScheme = url.slice(8);
  const firstSlash = afterScheme.indexOf('/');
  // The placeholder belongs in the path or query, never in the host name.
  if (firstSlash < 1 || !afterScheme.slice(firstSlash).includes(CUSTOM_SEARCH_PLACEHOLDER)) return null;
  if (!/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(afterScheme.slice(0, firstSlash))) return null;
  try {
    const parsed = new URL(url.split(CUSTOM_SEARCH_PLACEHOLDER).join('q'));
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    return { name, url, host: parsed.hostname };
  } catch (_) {
    return null;
  }
}

/** Return the matching engine id for a stored value, or `fallback` when the value is unknown. */
function normalizeSearchEngine(value, fallback = DEFAULT_SEARCH_ENGINE) {
  const key = String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');
  const id = SEARCH_ENGINE_ALIASES[key] || key;
  return id === CUSTOM_SEARCH_ENGINE || SEARCH_ENGINES.some((engine) => engine.id === id) ? id : fallback;
}

function getSearchEngine(value, custom) {
  const id = normalizeSearchEngine(value);
  if (id === CUSTOM_SEARCH_ENGINE) {
    const own = cleanCustomSearch(custom);
    if (own) {
      return {
        id: CUSTOM_SEARCH_ENGINE, name: own.name, builtIn: false, host: own.host, searchUrl: own.url,
        description: `Your own search site (${own.host}). Queries go to ${own.host} through your current Tor or VPN route.`,
      };
    }
    return SEARCH_ENGINES[0];
  }
  return SEARCH_ENGINES.find((engine) => engine.id === id) || SEARCH_ENGINES[0];
}

/** Small copy of one engine that is safe to send to the built-in pages. */
function searchEngineConfig(value, custom) {
  const engine = getSearchEngine(value, custom);
  return { id: engine.id, name: engine.name, builtIn: engine.builtIn, searchUrl: engine.searchUrl };
}

function buildSearchUrl(query, searchEngine, custom) {
  const engine = getSearchEngine(searchEngine, custom);
  const text = String(query == null ? '' : query);
  if (engine.builtIn) return buildSatineUrl(text);
  if (engine.id === CUSTOM_SEARCH_ENGINE) return engine.searchUrl.split(CUSTOM_SEARCH_PLACEHOLDER).join(encodeURIComponent(text));
  return `${engine.searchUrl}${encodeURIComponent(text)}`;
}

function isSatineUrl(value) {
  try { return new URL(value).protocol === 'satine:'; } catch (_) { return false; }
}

function isTorrentsUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'satrine:' && u.hostname === 'torrents';
  } catch (_) { return false; }
}

function isWelcomeUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'satrine:' && u.hostname === 'welcome';
  } catch (_) { return false; }
}

const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'twclid', 'igshid',
  'mc_cid', 'mc_eid', 'mkt_tok', 'yclid', '_hsenc', '_hsmi', '_openstat', 'vero_id',
]);

const TRACKER_DOMAINS = [
  'google-analytics.com', 'googletagmanager.com', 'googletagservices.com',
  'doubleclick.net', 'googleadservices.com', 'googlesyndication.com',
  'analytics.google.com', 'adservice.google.com',
  'connect.facebook.net', 'an.facebook.com',
  'scorecardresearch.com', 'comscore.com', 'quantserve.com', 'quantcount.com',
  'criteo.com', 'criteo.net', 'taboola.com', 'outbrain.com', 'adsrvr.org',
  'amazon-adsystem.com', 'adnxs.com', 'rubiconproject.com', 'pubmatic.com',
  'openx.net', 'casalemedia.com', 'advertising.com', 'yieldmo.com',
  'hotjar.com', 'fullstory.com', 'mixpanel.com', 'segment.io', 'segment.com',
  'amplitude.com', 'heap.io', 'clarity.ms', 'mouseflow.com', 'inspectlet.com',
  'nr-data.net', 'branch.io', 'appsflyer.com', 'adjust.com', 'kochava.com',
  'onesignal.com', 'pushwoosh.com', 'mc.yandex.ru', 'top-fwz1.mail.ru',
  'bat.bing.com', 'analytics.tiktok.com', 'ads.tiktok.com', 'ads-api.twitter.com',
  'static.ads-twitter.com', 'analytics.twitter.com', 'ads.linkedin.com',
  'px.ads.linkedin.com', 'snap.licdn.com', 'tr.snapchat.com', 'sc-static.net',
  'pinterest.com/ct', 'ct.pinterest.com', 'stats.g.doubleclick.net',
];

function hostMatches(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function isLoopbackHost(hostname) {
  const h = (hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true;
  // Only a real 127.x.x.x address is loopback. A name such as "127.example.com" is not.
  const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return Boolean(ipv4 && Number(ipv4[1]) <= 255 && Number(ipv4[2]) <= 255 && Number(ipv4[3]) <= 255);
}

function isOnionHost(hostname) {
  return (hostname || '').toLowerCase().endsWith('.onion');
}

function isLoopbackUrl(urlString) {
  try { return isLoopbackHost(new URL(urlString).hostname); } catch (_) { return false; }
}

function isTrackerUrl(urlString) {
  let u;
  try { u = new URL(urlString); } catch (_) { return false; }
  const host = u.hostname.toLowerCase();
  if (isLoopbackHost(host)) return false;
  for (const domain of TRACKER_DOMAINS) {
    if (domain.includes('/')) {
      const [d, p] = domain.split('/');
      if (hostMatches(host, d) && u.pathname.startsWith(`/${p}`)) return true;
    } else if (hostMatches(host, domain)) {
      return true;
    }
  }
  if (hostMatches(host, 'facebook.com') && (u.pathname === '/tr' || u.pathname.startsWith('/tr/'))) return true;
  return false;
}

/** Remove common campaign parameters. Returns a new URL string, or null when unchanged. */
function stripTrackingParams(urlString) {
  let u;
  try { u = new URL(urlString); } catch (_) { return null; }
  let changed = false;
  for (const key of [...u.searchParams.keys()]) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_PARAMS.has(lower)) {
      u.searchParams.delete(key);
      changed = true;
    }
  }
  return changed ? u.toString() : null;
}

/**
 * Apply the browser's referrer policy to one request. Same-origin requests keep the full
 * Referer (some login and media servers need it). Cross-origin requests keep only the
 * origin, which matches Chrome's default strict-origin-when-cross-origin policy.
 * Returns null when the Referer header must be removed.
 */
function policyReferer(referer, targetUrl) {
  if (!referer) return null;
  let ref;
  let target;
  try {
    ref = new URL(referer);
    target = new URL(targetUrl);
  } catch (_) {
    return null;
  }
  if (ref.protocol !== 'http:' && ref.protocol !== 'https:') return null;
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
  // Never send a referrer from a private HTTPS page to a plain HTTP page.
  if (ref.protocol === 'https:' && target.protocol === 'http:') return null;
  if (ref.origin === target.origin) return ref.href;
  return `${ref.origin}/`;
}

/**
 * Turn address bar text into a safe http(s) URL or a search URL for the chosen engine.
 * Satine (the default) searches only its own index plus local bookmarks/history. Other engines
 * open their normal results page. Unknown engine values fall back to Satine.
 * Non-web schemes such as javascript:, data: and file: are treated as search text.
 */
function resolveInput(rawInput, searchEngine, custom) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  if (/^satine:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      if (u.protocol === 'satine:') return u.toString();
    } catch (_) { /* fall through and search */ }
  }

  if (/^satrine:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      if (u.protocol === 'satrine:' && u.hostname === 'torrents') return TORRENTS_URL;
      if (u.protocol === 'satrine:' && u.hostname === 'welcome') return WELCOME_URL;
    } catch (_) { /* fall through and search */ }
  }

  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    } catch (_) { /* fall through and search */ }
  }

  // A scheme we do not allow in the address bar becomes search text.
  if (/^[a-z][a-z0-9+.-]*:/i.test(input) && !/^[^\s/:]+:\d+(\/|$)/.test(input)) {
    return buildSearchUrl(input, searchEngine, custom);
  }

  const looksLikeHost = !/\s/.test(input) && (
    /^localhost(:\d+)?(\/.*)?$/i.test(input)
    || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(input)
    || /^\[[0-9a-f:]+\](:\d+)?(\/.*)?$/i.test(input)
    || /^[^\s/]+\.[a-z]{2,63}(:\d+)?(\/.*)?$/i.test(input)
    || /^[^\s/]+\.onion(:\d+)?(\/.*)?$/i.test(input)
  );
  if (looksLikeHost) {
    const hostMatch = /^(\[[^\]]+\]|[^/:]+)/.exec(input);
    const hostPart = (hostMatch ? hostMatch[1] : '').toLowerCase();
    const local = hostPart === 'localhost' || hostPart === '127.0.0.1' || hostPart === '[::1]';
    try {
      if (isOnionHost(hostPart) || local) return new URL(`http://${input}`).toString();
      return new URL(`https://${input}`).toString();
    } catch (_) {
      return buildSearchUrl(input, searchEngine, custom);
    }
  }

  return buildSearchUrl(input, searchEngine, custom);
}

/** Return the first http(s) URL in a process command line, or null. */
function findLaunchUrl(args) {
  if (!Array.isArray(args)) return null;
  // Index 0 is the executable. In development, the app folder is also an argument.
  for (let i = 1; i < args.length; i += 1) {
    const arg = String(args[i] || '').trim();
    if (!arg || arg.startsWith('-')) continue;
    try {
      const u = new URL(arg);
      if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
    } catch (_) { /* not a URL */ }
  }
  return null;
}

module.exports = {
  SATINE_SCHEME,
  SATINE_SEARCH_URL,
  TORRENTS_URL,
  WELCOME_URL,
  DEFAULT_SEARCH_ENGINE,
  SEARCH_ENGINES,
  CUSTOM_SEARCH_ENGINE,
  CUSTOM_SEARCH_PLACEHOLDER,
  cleanCustomSearch,
  buildSatineUrl,
  buildSearchUrl,
  normalizeSearchEngine,
  getSearchEngine,
  searchEngineConfig,
  isSatineUrl,
  isTorrentsUrl,
  isWelcomeUrl,
  findLaunchUrl,
  TRACKER_DOMAINS,
  isLoopbackHost,
  isOnionHost,
  isLoopbackUrl,
  isTrackerUrl,
  stripTrackingParams,
  policyReferer,
  resolveInput,
};
