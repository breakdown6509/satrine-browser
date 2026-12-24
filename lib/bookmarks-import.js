'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const {
  parseChromiumPreferencesFile, parseFirefoxPrefsFile, countChromiumPasswords,
} = require('./profile-import');
const { countFirefoxPasswords } = require('./firefox-passwords');
// sql.js is loaded only when a SQLite browser database (Firefox places.sqlite or a Chromium
// History file) is parsed, so startup stays light.

const MAX_FOLDER_LENGTH = 1000;
const MAX_HISTORY = 5000;
const SQLITE_LIMIT = 20000;
// Chromium timestamps are microseconds since 1601-01-01 UTC.
const CHROMIUM_EPOCH_OFFSET_MS = 11644473600000;

// Numeric character references beyond the Unicode range must not throw and stop the import.
function codePointChar(code) {
  return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

function decodeEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => codePointChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (match, dec) => codePointChar(Number(dec)));
}

function cleanTitle(title, url) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 300);
  try { return new URL(url).hostname; } catch (_) { return 'Bookmark'; }
}

function isWebUrl(url) {
  return bookmarkKey(url) !== '';
}

function browserSlug(name) {
  return String(name || 'browser').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function walkChromiumNode(node, browser, folderPath, out) {
  if (!node || typeof node !== 'object') return;
  const ownName = node.type === 'folder' ? cleanTitle(node.name, '') : '';
  const currentFolder = node.type === 'folder'
    ? [...folderPath, node.name || 'Folder'].join(' / ')
    : folderPath.join(' / ');
  if (node.type === 'url' && isWebUrl(node.url)) {
    out.push({
      title: cleanTitle(node.name, node.url),
      url: node.url,
      folder: currentFolder || browser,
    });
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walkChromiumNode(child, browser, node.type === 'folder' ? [...folderPath, ownName] : folderPath, out);
    }
  }
}

/** Parse a Chromium-style Bookmarks JSON file (Chrome, Edge, Brave, Vivaldi, Opera). */
function parseChromiumBookmarks(json, browser = 'Chromium') {
  const out = [];
  const roots = json && json.roots ? json.roots : {};
  const labels = { bookmark_bar: 'Bookmarks Bar', other: 'Other Bookmarks', synced: 'Mobile Bookmarks' };
  for (const key of ['bookmark_bar', 'other', 'synced']) {
    const root = roots[key];
    if (!root) continue;
    const base = [browser, labels[key] || key];
    if (Array.isArray(root.children)) {
      for (const child of root.children) {
        walkChromiumNode(child, browser, base, out);
      }
    } else if (root.type === 'url' && isWebUrl(root.url)) {
      out.push({ title: cleanTitle(root.name, root.url), url: root.url, folder: base.join(' / ') });
    }
  }
  return out;
}

/** Parse a Firefox JSON bookmark backup (bookmarks-*.json). */
function parseFirefoxJsonBackup(root) {
  const out = [];
  const walk = (node, folders) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child, folders);
      return;
    }
    if (node.type === 'text/x-moz-place' && typeof node.uri === 'string') {
      if (isWebUrl(node.uri)) {
        out.push({
          title: cleanTitle(node.title, node.uri),
          url: node.uri,
          folder: ['Imported file', ...folders].join(' / '),
        });
      }
      return;
    }
    if (Array.isArray(node.children)) {
      const rawTitle = String(node.title || '').replace(/\s+/g, ' ').trim();
      const skip = !rawTitle || /^(root|bookmarks menu|bookmarks toolbar|other bookmarks|unfiled bookmarks|mobile bookmarks|tags)$/i.test(rawTitle);
      const next = skip ? folders : [...folders, rawTitle.slice(0, 200)];
      for (const child of node.children) walk(child, next);
    }
  };
  walk(root, []);
  return out;
}

function parseIni(text) {
  const sections = [];
  let current = null;
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const header = /^\[(.+)]$/.exec(line);
    if (header) {
      current = { name: header[1] };
      sections.push(current);
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0 && current) current[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return sections;
}

/** Resolve Gecko profile directories from profiles.ini and the Profiles folder. */
function findFirefoxProfiles(roamingDir, relativeBase = path.join('Mozilla', 'Firefox')) {
  const base = path.join(roamingDir, relativeBase);
  const iniFile = path.join(base, 'profiles.ini');
  const profiles = new Map();
  try {
    if (fs.existsSync(iniFile)) {
      const sections = parseIni(fs.readFileSync(iniFile, 'utf8'));
      for (const sec of sections) {
        if (!sec.Path) continue;
        const resolved = sec.IsRelative === '0' ? sec.Path : path.join(base, sec.Path);
        const name = sec.Name || path.basename(resolved);
        profiles.set(path.resolve(resolved), name);
      }
    }
  } catch (_) { /* fall back to folder scan */ }
  const profilesDir = path.join(base, 'Profiles');
  try {
    if (fs.existsSync(profilesDir)) {
      for (const entry of fs.readdirSync(profilesDir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          const dir = path.resolve(profilesDir, entry.name);
          if (!profiles.has(dir)) profiles.set(dir, entry.name);
        }
      }
    }
  } catch (_) { /* ignore */ }
  return [...profiles.entries()].map(([dir, name]) => ({ dir, name }));
}

let sqlPromise = null;
function loadSql() {
  if (!sqlPromise) {
    const initSqlJs = require('sql.js');
    const distDir = path.dirname(require.resolve('sql.js'));
    sqlPromise = initSqlJs({ locateFile: (file) => path.join(distDir, file) });
  }
  return sqlPromise;
}

/** Run a query against a temporary copy of a SQLite database so a running browser does not lock it. */
async function withSqliteCopy(dbPath, fn) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-sql-'));
  const copy = path.join(tmpDir, path.basename(dbPath));
  try {
    fs.copyFileSync(dbPath, copy);
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(dbPath + suffix)) fs.copyFileSync(dbPath + suffix, copy + suffix);
    }
    const SQL = await loadSql();
    const db = new SQL.Database(fs.readFileSync(copy));
    try {
      return await fn(db);
    } finally {
      db.close();
    }
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }
}

const FIREFOX_BOOKMARK_QUERY = `
WITH RECURSIVE folders(id, path) AS (
  SELECT id, COALESCE(title, 'Bookmarks') FROM moz_bookmarks WHERE parent = 1 AND type = 2
  UNION ALL
  SELECT b.id, folders.path || ' / ' || COALESCE(b.title, 'Untitled')
  FROM moz_bookmarks b JOIN folders ON b.parent = folders.id
  WHERE b.type = 2
)
SELECT COALESCE(b.title, p.title, p.url) AS title, p.url AS url, COALESCE(f.path, 'Bookmarks') AS folder
FROM moz_bookmarks b
JOIN moz_places p ON p.id = b.fk
LEFT JOIN folders f ON f.id = b.parent
WHERE b.type = 1 AND (p.url LIKE 'http://%' OR p.url LIKE 'https://%')
ORDER BY b.dateAdded
`;

const FIREFOX_HISTORY_QUERY = `
SELECT url, title, last_visit_date FROM moz_places
WHERE last_visit_date IS NOT NULL AND (url LIKE 'http://%' OR url LIKE 'https://%')
ORDER BY last_visit_date DESC
LIMIT ${SQLITE_LIMIT}
`;

function firefoxTimeToMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Firefox stores microseconds since the Unix epoch.
  const ms = Math.floor(n / 1000);
  return ms > 0 ? ms : 0;
}

function chromiumTimeToMs(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = Math.floor(n / 1000) - CHROMIUM_EPOCH_OFFSET_MS;
  return ms > 0 ? ms : 0;
}

/** Read a Firefox places.sqlite database: bookmarks and history. */
async function parseFirefoxProfile(dbPath, browser = 'Mozilla Firefox') {
  if (!fs.existsSync(dbPath)) return { bookmarks: [], history: [] };
  return withSqliteCopy(dbPath, (db) => {
    const bookmarks = [];
    const result = db.exec(FIREFOX_BOOKMARK_QUERY);
    if (result.length) {
      for (const row of result[0].values) {
        const [title, url, folder] = row;
        if (!isWebUrl(url)) continue;
        bookmarks.push({
          title: cleanTitle(title, url),
          url,
          folder: [browser, folder].filter(Boolean).join(' / '),
        });
      }
    }
    const history = [];
    try {
      const hist = db.exec(FIREFOX_HISTORY_QUERY);
      if (hist.length) {
        for (const row of hist[0].values) {
          const [url, title, visitDate] = row;
          if (!isWebUrl(url)) continue;
          const visitedAt = firefoxTimeToMs(visitDate);
          if (!visitedAt) continue;
          history.push({ url, title: cleanTitle(title, url), visitedAt });
        }
      }
    } catch (_) { /* older or test databases may have no last_visit_date column */ }
    return { bookmarks, history };
  });
}

/** Read a copy of Firefox places.sqlite bookmarks. Kept for callers that only need bookmarks. */
async function parseFirefoxPlaces(dbPath, browser = 'Mozilla Firefox') {
  if (!fs.existsSync(dbPath)) return [];
  const data = await parseFirefoxProfile(dbPath, browser);
  return data.bookmarks;
}

/** Read a copy of a Chromium History database (Chrome, Edge, Brave, Vivaldi, Opera). */
async function parseChromiumHistory(dbPath) {
  if (!fs.existsSync(dbPath)) return [];
  return withSqliteCopy(dbPath, (db) => {
    let result;
    try {
      result = db.exec(`SELECT url, title, last_visit_time FROM urls WHERE hidden = 0 AND (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY last_visit_time DESC LIMIT ${SQLITE_LIMIT}`);
    } catch (_) {
      result = db.exec(`SELECT url, title, last_visit_time FROM urls WHERE (url LIKE 'http://%' OR url LIKE 'https://%') ORDER BY last_visit_time DESC LIMIT ${SQLITE_LIMIT}`);
    }
    const out = [];
    if (result.length) {
      for (const row of result[0].values) {
        const [url, title, lastVisit] = row;
        if (!isWebUrl(url)) continue;
        const visitedAt = chromiumTimeToMs(lastVisit);
        if (!visitedAt) continue;
        out.push({ url, title: cleanTitle(title, url), visitedAt });
      }
    }
    return out;
  });
}

/** Parse a Netscape bookmarks HTML export, keeping nested folders. */
function parseBookmarksHtml(html) {
  const out = [];
  const stack = [];
  let pendingFolder = '';
  const token = /<H3[^>]*>([\s\S]*?)<\/H3>|<A\s+[^>]*?HREF\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*>([\s\S]*?)<\/A>|<DL[^>]*>|<\/DL>/gi;
  let match;
  while ((match = token.exec(String(html || ''))) !== null) {
    if (match[0].toUpperCase().startsWith('<DL')) {
      stack.push(pendingFolder);
      pendingFolder = '';
      continue;
    }
    if (match[0].toUpperCase() === '</DL>') {
      stack.pop();
      pendingFolder = '';
      continue;
    }
    if (match[1] !== undefined) {
      pendingFolder = decodeEntities(match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim().slice(0, 200);
      continue;
    }
    const rawUrl = match[2] !== undefined ? match[2] : match[3];
    const url = decodeEntities(rawUrl || '').trim();
    if (!isWebUrl(url)) continue;
    const title = cleanTitle(decodeEntities(String(match[4] || '').replace(/<[^>]+>/g, '')), url);
    const folders = stack.filter(Boolean);
    out.push({
      title,
      url,
      folder: ['Imported HTML', ...folders].join(' / ').slice(0, MAX_FOLDER_LENGTH),
    });
  }
  return out;
}

/** Parse an exported bookmarks file from any browser (HTML, Chromium JSON, Firefox JSON backup or places.sqlite). */
async function parseBookmarksFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const buf = fs.readFileSync(filePath);
  const isSqlite = ext === '.sqlite' || ext === '.sqlite3' || ext === '.db' || buf.subarray(0, 15).toString('latin1') === 'SQLite format 3';
  if (isSqlite) {
    try {
      const data = await parseFirefoxProfile(filePath, 'Imported file');
      if (data.bookmarks.length) return data;
    } catch (_) { /* fall through to an empty result below */ }
    return { bookmarks: [], history: [] };
  }
  const text = buf.toString('utf8').replace(/^\uFEFF/, '');
  if (ext === '.json' || /^\s*[{[]/.test(text)) {
    let json = null;
    try { json = JSON.parse(text); } catch (_) { json = null; }
    if (json) {
      if (json.roots) return { bookmarks: parseChromiumBookmarks(json, 'Imported file'), history: [] };
      const container = Array.isArray(json) || json.type === 'text/x-moz-place-container' || Array.isArray(json.children);
      if (container || json.type === 'text/x-moz-place') return { bookmarks: parseFirefoxJsonBackup(json), history: [] };
    }
  }
  return { bookmarks: parseBookmarksHtml(text), history: [] };
}

function scanRoots(env = process.env) {
  const home = env.USERPROFILE || env.HOME || os.homedir();
  return {
    home,
    local: env.SATRINE_SCAN_LOCALAPPDATA || env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
    roaming: env.SATRINE_SCAN_APPDATA || env.APPDATA || path.join(home, 'AppData', 'Roaming'),
  };
}

function readChromiumProfileNames(baseDir) {
  const names = {};
  try {
    const localState = path.join(baseDir, 'Local State');
    if (!fs.existsSync(localState)) return names;
    const data = JSON.parse(fs.readFileSync(localState, 'utf8'));
    const cache = data && data.profile && data.profile.info_cache;
    if (cache && typeof cache === 'object') {
      for (const [dirName, info] of Object.entries(cache)) {
        if (info && typeof info.name === 'string' && info.name.trim()) names[dirName] = info.name.trim().slice(0, 80);
      }
    }
  } catch (_) { /* names are optional */ }
  return names;
}

const SKIP_PROFILE_DIRS = new Set(['system profile', 'guest profile', 'crashpad', 'shadercache', 'grshadercache']);

function readChromiumProfiles(baseDir, browser) {
  const sources = [];
  if (!fs.existsSync(baseDir)) return sources;
  const names = readChromiumProfileNames(baseDir);
  const seenDirs = new Set();
  const addSource = (profileKey, profileDir) => {
    const resolvedDir = path.resolve(profileDir);
    if (seenDirs.has(resolvedDir)) return;
    const file = path.join(resolvedDir, 'Bookmarks');
    const historyFile = path.join(resolvedDir, 'History');
    const preferencesFile = path.join(resolvedDir, 'Preferences');
    const loginFile = path.join(resolvedDir, 'Login Data');
    const hasBookmarks = fs.existsSync(file);
    const hasHistory = fs.existsSync(historyFile);
    const hasPreferences = fs.existsSync(preferencesFile);
    const hasLogins = fs.existsSync(loginFile);
    if (!hasBookmarks && !hasHistory && !hasPreferences && !hasLogins) return;
    seenDirs.add(resolvedDir);
    const displayName = names[profileKey] || (profileKey === 'Default' ? 'Default' : profileKey);
    sources.push({
      profile: displayName, profileKey: browserSlug(profileKey),
      file: hasBookmarks ? file : null, historyFile: hasHistory ? historyFile : null,
      preferencesFile: hasPreferences ? preferencesFile : null,
      loginFile: hasLogins ? loginFile : null,
      localStateFile: path.join(baseDir, 'Local State'),
      profileDir: resolvedDir, kind: 'chromium',
    });
  };
  addSource('Default', baseDir);
  let entries = [];
  try { entries = fs.readdirSync(baseDir, { withFileTypes: true }); } catch (_) { return sources; }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (SKIP_PROFILE_DIRS.has(entry.name.toLowerCase())) continue;
    if (entry.name.startsWith('.')) continue;
    addSource(entry.name, path.join(baseDir, entry.name));
  }
  return sources.map((s) => ({ ...s, browser }));
}

const CHROMIUM_DEFS = [
  ['Google Chrome', ['Google', 'Chrome', 'User Data']],
  ['Google Chrome Beta', ['Google', 'Chrome Beta', 'User Data']],
  ['Google Chrome Dev', ['Google', 'Chrome Dev', 'User Data']],
  ['Google Chrome Canary', ['Google', 'Chrome SxS', 'User Data']],
  ['Microsoft Edge', ['Microsoft', 'Edge', 'User Data']],
  ['Microsoft Edge Beta', ['Microsoft', 'Edge Beta', 'User Data']],
  ['Microsoft Edge Dev', ['Microsoft', 'Edge Dev', 'User Data']],
  ['Microsoft Edge Canary', ['Microsoft', 'Edge SxS', 'User Data']],
  ['Brave', ['BraveSoftware', 'Brave-Browser', 'User Data']],
  ['Brave Beta', ['BraveSoftware', 'Brave-Browser-Beta', 'User Data']],
  ['Brave Nightly', ['BraveSoftware', 'Brave-Browser-Nightly', 'User Data']],
  ['Chromium', ['Chromium', 'User Data']],
  ['Vivaldi', ['Vivaldi', 'User Data']],
  ['Vivaldi Snapshot', ['Vivaldi Snapshot', 'User Data']],
  ['Yandex', ['Yandex', 'YandexBrowser', 'User Data']],
  ['DuckDuckGo', ['DuckDuckGo', 'User Data']],
];

const OPERA_DEFS = [
  ['Opera', ['Opera Software', 'Opera Stable']],
  ['Opera Beta', ['Opera Software', 'Opera Beta']],
  ['Opera Developer', ['Opera Software', 'Opera Developer']],
  ['Opera GX', ['Opera Software', 'Opera GX Stable']],
];

const GECKO_DEFS = [
  ['Mozilla Firefox', ['Mozilla', 'Firefox']],
  ['Waterfox', ['Waterfox']],
  ['LibreWolf', ['librewolf']],
  ['Floorp', ['Floorp']],
];

/** Scan installed browsers for bookmark and history sources. Never writes to another browser's files. */
async function scanInstalledBrowsers(env = process.env) {
  const roots = scanRoots(env);

  const chromiumSources = [];
  for (const [browser, parts] of CHROMIUM_DEFS) {
    for (const source of readChromiumProfiles(path.join(roots.local, ...parts), browser)) chromiumSources.push(source);
  }
  for (const [browser, parts] of OPERA_DEFS) {
    for (const source of readChromiumProfiles(path.join(roots.roaming, ...parts), browser)) chromiumSources.push(source);
  }

  const chromiumPromise = Promise.all(chromiumSources.map(async (source) => {
    const id = `${browserSlug(source.browser)}:${source.profileKey}`;
    let bookmarks = [];
    let history = [];
    let error = null;
    if (source.file) {
      try {
        const json = JSON.parse(fs.readFileSync(source.file, 'utf8'));
        bookmarks = parseChromiumBookmarks(json, source.browser);
      } catch (err) {
        error = err.message;
      }
    }
    if (source.historyFile) {
      try { history = await parseChromiumHistory(source.historyFile); } catch (_) { history = []; }
    }
    let settingsData = {};
    if (source.preferencesFile) {
      try { settingsData = parseChromiumPreferencesFile(source.preferencesFile); } catch (_) { settingsData = {}; }
    }
    let passwords = 0;
    if (source.loginFile) {
      try { passwords = await countChromiumPasswords(source.loginFile); } catch (_) { passwords = 0; }
    }
    return {
      id, browser: source.browser, profile: source.profile,
      bookmarks, history, error,
      settings: Object.keys(settingsData).length, settingsData,
      passwords, kind: 'chromium', loginFile: source.loginFile || null, localStateFile: source.localStateFile || '',
    };
  }));

  // Gecko browsers keep profiles in separate folders. Each database is copied before reading.
  const firefoxPromise = Promise.all(GECKO_DEFS.flatMap(([browser, parts]) => (
    findFirefoxProfiles(roots.roaming, path.join(...parts)).map(async (p) => {
      const places = path.join(p.dir, 'places.sqlite');
      const prefsFile = path.join(p.dir, 'prefs.js');
      const loginsFile = path.join(p.dir, 'logins.json');
      const key4File = path.join(p.dir, 'key4.db');
      const hasPlaces = fs.existsSync(places);
      const hasPrefs = fs.existsSync(prefsFile);
      const hasLogins = fs.existsSync(loginsFile);
      const hasKey4 = fs.existsSync(key4File);
      if (!hasPlaces && !hasPrefs && !hasLogins) return null;
      const id = `${browserSlug(browser)}:${browserSlug(p.name)}`;
      let bookmarks = [];
      let history = [];
      let error = null;
      if (hasPlaces) {
        try {
          const data = await parseFirefoxProfile(places, browser);
          bookmarks = data.bookmarks;
          history = data.history;
        } catch (err) {
          error = err.message;
        }
      }
      let settingsData = {};
      if (hasPrefs) {
        try { settingsData = parseFirefoxPrefsFile(prefsFile); } catch (_) { settingsData = {}; }
      }
      const settingsCount = Object.keys(settingsData).length;
      let passwords = 0;
      if (hasLogins) {
        try { passwords = countFirefoxPasswords(loginsFile); } catch (_) { passwords = 0; }
      }
      if (!bookmarks.length && !history.length && !settingsCount && !passwords && !error) return null;
      return {
        id, browser, profile: p.name, bookmarks, history, error,
        settings: settingsCount, settingsData, passwords, kind: 'gecko',
        loginFile: hasLogins ? loginsFile : null, key4File: hasKey4 ? key4File : null, localStateFile: '',
      };
    })
  ))).then((list) => list.filter(Boolean));

  const [chromiumResults, firefoxResults] = await Promise.all([chromiumPromise, firefoxPromise]);
  return [...chromiumResults, ...firefoxResults]
    .filter((s) => s.bookmarks.length > 0 || s.history.length > 0 || s.settings > 0 || s.passwords > 0 || s.error)
    .sort((a, b) => a.browser.localeCompare(b.browser) || a.profile.localeCompare(b.profile));
}

/**
 * Canonical key and validator for web URLs: the full URL with normalised host, port and path.
 * Trailing slashes are ignored, so /page and /page/ count as the same bookmark.
 * Returns '' for non-web or malformed URLs.
 */
function bookmarkKey(url) {
  const raw = typeof url === 'string' ? url.trim() : '';
  if (!/^https?:\/\//i.test(raw)) return '';
  try {
    const parsed = new URL(raw);
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    return parsed.href;
  } catch (_) { return ''; }
}

/**
 * Remove duplicate bookmarks by URL, then merge imported bookmarks into the existing list.
 * The first copy is kept and later copies are dropped. The result reports how many
 * bookmarks were added and how many duplicates were removed.
 */
function mergeBookmarks(existing, entries) {
  const list = Array.isArray(existing) ? existing : [];
  const seen = new Set();
  const cleanedExisting = [];
  let duplicatesRemoved = 0;
  for (const item of list) {
    if (!item || typeof item.url !== 'string') continue;
    const key = bookmarkKey(item.url);
    if (!key) { cleanedExisting.push(item); continue; }
    if (seen.has(key)) { duplicatesRemoved += 1; continue; }
    seen.add(key);
    cleanedExisting.push(item);
  }

  const additions = [];
  const now = Date.now();
  for (const entry of entries || []) {
    if (!entry || typeof entry.url !== 'string') continue;
    const url = entry.url.trim();
    const key = bookmarkKey(url);
    if (!key) continue;
    if (seen.has(key)) { duplicatesRemoved += 1; continue; }
    const title = cleanTitle(entry.title, url);
    const folder = String(entry.folder || 'Imported').slice(0, MAX_FOLDER_LENGTH);
    const bookmark = { id: randomUUID(), title, url, folder, createdAt: now };
    seen.add(key);
    additions.push(bookmark);
  }
  return { bookmarks: [...additions, ...cleanedExisting], added: additions.length, duplicatesRemoved };
}

/** Merge imported history into the existing list, keeping the newest visit for each URL. */
function mergeHistory(existing, entries, limit = MAX_HISTORY) {
  const byUrl = new Map();
  for (const item of existing || []) {
    if (item && typeof item.url === 'string') byUrl.set(item.url, item);
  }
  let added = 0;
  let skipped = 0;
  for (const entry of entries || []) {
    if (!entry || typeof entry.url !== 'string') { skipped += 1; continue; }
    const url = entry.url.trim();
    if (!isWebUrl(url)) { skipped += 1; continue; }
    const raw = Number(entry.visitedAt);
    const visitedAt = Number.isFinite(raw) && raw > 0 ? raw : Date.now();
    const current = byUrl.get(url);
    if (current && (Number(current.visitedAt) || 0) >= visitedAt) { skipped += 1; continue; }
    byUrl.set(url, {
      id: current && current.id ? current.id : randomUUID(),
      url,
      title: cleanTitle(entry.title, url),
      visitedAt,
    });
    added += 1;
  }
  const history = [...byUrl.values()]
    .sort((a, b) => (Number(b.visitedAt) || 0) - (Number(a.visitedAt) || 0))
    .slice(0, limit);
  return { history, added, skipped };
}

module.exports = {
  parseChromiumBookmarks,
  parseChromiumHistory,
  parseFirefoxProfile,
  parseFirefoxPlaces,
  parseFirefoxJsonBackup,
  parseBookmarksHtml,
  parseBookmarksFile,
  findFirefoxProfiles,
  scanInstalledBrowsers,
  withSqliteCopy,
  mergeBookmarks,
  mergeHistory,
  cleanTitle,
  decodeEntities,
  MAX_HISTORY,
};
