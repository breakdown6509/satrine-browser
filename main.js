'use strict';

const { app, BrowserWindow, WebContentsView, webContents, session, protocol, ipcMain, Menu, clipboard, dialog, shell, safeStorage, desktopCapturer, nativeImage, nativeTheme, net } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { fileURLToPath, pathToFileURL } = require('url');

const { JsonStore } = require('./lib/store');
const { TorManager, portIsOpen } = require('./lib/tor-manager');
const { TOR_VERSION, torPaths } = require('./lib/tor-install');
const { VpnManager } = require('./lib/vpn-manager');
const { USQUE_VERSION } = require('./lib/vpn-install');
const {
  SATINE_SCHEME, SATINE_SEARCH_URL, TORRENTS_URL, WELCOME_URL, resolveInput, stripTrackingParams, policyReferer, isTrackerUrl,
  isLoopbackHost, isOnionHost, isTorrentsUrl, isWelcomeUrl, findLaunchUrl,
  DEFAULT_SEARCH_ENGINE, SEARCH_ENGINES, CUSTOM_SEARCH_ENGINE, cleanCustomSearch, getSearchEngine, normalizeSearchEngine, searchEngineConfig, buildSearchUrl,
} = require('./lib/url-utils');
const { TorrentManager } = require('./lib/torrents');
const { SOURCES_CHECKED_AT, LEGAL_SOURCES, FEATURED_TORRENTS } = require('./lib/torrent-sources');
const { askAI, buildLocalFallback } = require('./lib/ai');
const { PRESET_ACCENTS, normalizeAccent, paletteFor, logoTintTables, logoFilterFor, logoOriginalFor } = require('./lib/theme-color');
const { createSideBySide } = require('./lib/side-by-side-main');
const { chromeBrandList, chromeHintHeaders } = require('./lib/user-agent');
const {
  googleSignInBar, isGoogleOAuthSignInUrl, installedBrowsers, openInInstalledBrowser,
} = require('./lib/google-signin-bar');
const { sleepCandidates, lastSessionSummary } = require('./lib/tab-extras');
const { bookmarkOverflowMenuItems } = require('./lib/bookmark-overflow');
const bookmarkIconsLib = require('./lib/bookmark-icons');
const {
  MAX_THEME_IMAGE_BYTES, THEME_IMAGE_TYPES, detectImageMime, isSupportedThemeImage,
} = require('./lib/theme-image');
const updaterLib = require('./lib/updater');
const { readLimitedResponse } = require('./lib/limited-response');
const pageStateLib = require('./lib/page-state');
// Tabs that sent a crash-restore snapshot, by webContents id (one listener for every tab).
const pageStateTabs = new Map();
ipcMain.on('page:state-snapshot', (event, payload) => {
  const tab = event && event.sender ? pageStateTabs.get(event.sender.id) : null;
  if (!tab) return;
  const snap = pageStateLib.cleanPageStateSnapshot(payload);
  if (snap) tab.pageState = snap;
});
const { createAdvanced } = require('./lib/adv-main');
const { SearchEngine } = require('./lib/search/engine');
let advanced = null;
let adblocker = null;
let adblockerLib = null;
function getAdblockerLib() {
  if (!adblockerLib) adblockerLib = require('./lib/adblocker');
  return adblockerLib;
}

// Heavy or rarely used modules load on first use so startup stays fast and light.
let satinePageRenderer = null;
function getRenderSatinePage() {
  if (!satinePageRenderer) satinePageRenderer = require('./lib/satine').renderSatinePage;
  return satinePageRenderer;
}
let bookmarksImport = null;
function getBookmarksImport() {
  if (!bookmarksImport) bookmarksImport = require('./lib/bookmarks-import');
  return bookmarksImport;
}
let profileImport = null;
function getProfileImport() {
  if (!profileImport) profileImport = require('./lib/profile-import');
  return profileImport;
}
let defaultBrowserLib = null;
function getDefaultBrowserLib() {
  if (!defaultBrowserLib) defaultBrowserLib = require('./lib/default-browser');
  return defaultBrowserLib;
}
let passwordLib = null;
function getPasswordLib() {
  if (!passwordLib) passwordLib = require('./lib/passwords');
  return passwordLib;
}
let vaultLockLib = null;
function getVaultLib() {
  if (!vaultLockLib) vaultLockLib = require('./lib/vault-lock');
  return vaultLockLib;
}
let firefoxPasswordsLib = null;
function getFirefoxPasswords() {
  if (!firefoxPasswordsLib) firefoxPasswordsLib = require('./lib/firefox-passwords');
  return firefoxPasswordsLib;
}
let safeBrowsingLib = null;
function getSafeBrowsingLib() {
  if (!safeBrowsingLib) safeBrowsingLib = require('./lib/safe-browsing');
  return safeBrowsingLib;
}
let helloLib = null;
function getHelloLib() {
  if (!helloLib) helloLib = require('./lib/windows-hello');
  return helloLib;
}
let vaultToolsLib = null;
function getVaultToolsLib() {
  if (!vaultToolsLib) vaultToolsLib = require('./lib/vault-tools');
  return vaultToolsLib;
}
let helpLib = null;
function getHelpLib() {
  if (!helpLib) helpLib = require('./lib/help-assistant');
  return helpLib;
}
let familyAssistLib = null;
function getFamilyAssistLib() {
  if (!familyAssistLib) familyAssistLib = require('./lib/family-assist');
  return familyAssistLib;
}
let rescueLib = null;
function getRescueLib() {
  if (!rescueLib) rescueLib = require('./lib/rescue');
  return rescueLib;
}
let rememberSessionLib = null;
function getRememberSessionLib() {
  if (!rememberSessionLib) rememberSessionLib = require('./lib/remember-session');
  return rememberSessionLib;
}
let assistToolsLib = null;
function getAssistLib() {
  if (!assistToolsLib) assistToolsLib = require('./lib/assist-tools');
  return assistToolsLib;
}
let breachCheckLib = null;
function getBreachLib() {
  if (!breachCheckLib) breachCheckLib = require('./lib/breach-check');
  return breachCheckLib;
}
let companionLib = null;
function getCompanionLib() {
  if (!companionLib) companionLib = require('./lib/companion');
  return companionLib;
}
let satrineBackupLib = null;
function getBackupLib() {
  if (!satrineBackupLib) satrineBackupLib = require('./lib/satrine-backup');
  return satrineBackupLib;
}
// Satine search engine: own crawler, own index and own ranking, stored in USER_DATA_DIR/search.
// The engine is created lazily and only touches this computer's disk.
let satineEngine = null;
function getSatineEngine() {
  if (!satineEngine) {
    const dir = path.join(USER_DATA_DIR, 'search');
    satineEngine = new SearchEngine({ dir, allowLoopback: true, logger: (line) => log(`Satine: ${line}`) });
  }
  return satineEngine;
}
function initSatineEngine() {
  try {
    const engine = getSatineEngine();
    if (engine.config.autoRecrawl) engine.schedulerStart();
    log(`Satine engine ready: ${engine.docs.size} indexed page(s), ${engine.queue.length} in queue.`);
    // A crawl queue saved when the last run was stopped or the app closed continues automatically.
    if (engine.queue.length && !engine._running) engine.start().catch(() => {});
  } catch (err) {
    log(`Satine engine start error: ${err && err.message ? err.message : err}`);
  }
}

let quickLinksLib = null;
function getQuickLinksLib() {
  if (!quickLinksLib) quickLinksLib = require('./lib/quick-links');
  return quickLinksLib;
}

const APP_NAME = 'Satrine Browser';
const TOR_PORT = 19050;
const VPN_PORT = 19055;
// Closed local port used as the proxy target while a privacy route is not ready.
const BLOCKED_PROXY_PORT = 9;
const NEWTAB_URL = 'about:newtab';
const NEWTAB_FILE = path.join(__dirname, 'app', 'newtab.html');
const INDEX_FILE = path.join(__dirname, 'app', 'index.html');
const TORRENTS_FILE = path.join(__dirname, 'app', 'torrents.html');
const TORRENTS_JS_FILE = path.join(__dirname, 'app', 'torrents.js');
const WELCOME_FILE = path.join(__dirname, 'app', 'welcome.html');
const WELCOME_JS_FILE = path.join(__dirname, 'app', 'welcome.js');
const BRAND_ART_FILE = path.join(__dirname, 'app', 'brand', 'satrine-mark.png');
const BRAND_ART_ROUTE = '/brand/satrine-mark.png';
const PRELOAD_FILE = path.join(__dirname, 'preload.js');
const TAB_PRELOAD_FILE = path.join(__dirname, 'app', 'tab-preload.js');
const SATRINE_SCHEME = 'satrine';
// A random per-run token guards the uploaded theme image on the satrine:// protocol.
const THEME_BACKGROUND_TOKEN = crypto.randomBytes(16).toString('hex');
// In an installed build, Tor and the Free VPN engine live under resources/vendor (outside app.asar).
const VENDOR_BASE_DIR = app.isPackaged ? process.resourcesPath : __dirname;

const CHROME_FULL_VERSION = String(process.versions.chrome || '156.0.0.0');
const CHROME_MAJOR_VERSION = CHROME_FULL_VERSION.split('.')[0] || '156';
// Chrome's reduced User-Agent string freezes the minor, build and patch parts to 0.0.0. The full
// version is sent only in the User-Agent Client Hints, as desktop Chrome does.
const USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR_VERSION}.0.0.0 Safari/537.36`;
// Google's sign-in pages do not accept a browser that claims to be desktop Chrome unless every
// Chrome-only signal matches, and they reject a partial disguise ("This browser or app may not
// be secure"). Electron's own user agent (with the app name, Chrome and Electron tokens) gets
// Google's standard sign-in page instead, so requests to Google's sign-in hosts carry that user
// agent and keep Chromium's own client hints and native page values.
const GOOGLE_SIGNIN_HOSTS = ['accounts.google.com', 'accounts.youtube.com'];
function isGoogleSignInHost(hostname) {
  return GOOGLE_SIGNIN_HOSTS.includes(String(hostname || '').toLowerCase());
}
function isGoogleSignInUrl(rawUrl) {
  try { return isGoogleSignInHost(new URL(String(rawUrl || '')).hostname); } catch (_) { return false; }
}
function externalBrowsers() {
  return installedBrowsers();
}
/** The Google OAuth sign-in bar data for a tab, or null when the tab is not on such a page. */
function googleSignInBarForTab(tab) {
  if (!tab) return null;
  const url = tab.hibernated ? (tab.hibernatedUrl || tab.url) : tab.url;
  return googleSignInBar(tab.signInStartUrl || '', url, externalBrowsers());
}
function electronUserAgent() {
  try { return String(app.userAgentFallback || ''); } catch (_) { return ''; }
}
/** One argument gives web page preloads the Chrome brand list and sign-in hosts that main uses. */
function preloadIdentityArguments() {
  const identity = { chrome: chromeBrandList(CHROME_FULL_VERSION), signInHosts: GOOGLE_SIGNIN_HOSTS };
  return [`--satrine-identity=${encodeURIComponent(JSON.stringify(identity))}`];
}

/**
 * Set the webContents-wide user agent when a main frame navigates to an http(s) address, so the
 * page, its iframes (for example accounts.youtube.com/accounts/CheckConnection) and its
 * request headers report the same identity: Electron's own user agent on Google sign-in hosts
 * and Chrome on other sites. Request headers are also checked per URL in onBeforeSendHeaders.
 */
function applyBrowserIdentity(wc, rawUrl) {
  if (!wc || wc.isDestroyed() || !/^https?:/i.test(String(rawUrl || ''))) return;
  try {
    const ua = electronUserAgent();
    wc.setUserAgent(isGoogleSignInUrl(rawUrl) && ua ? ua : USER_AGENT);
  } catch (_) { /* ignore */ }
}

// Covers tabs, popups and nested popups (all webContents), including their first navigation.
app.on('web-contents-created', (_event, contents) => {
  contents.on('did-start-navigation', (_e, url, _isInPlace, isMainFrame) => {
    if (isMainFrame) applyBrowserIdentity(contents, url);
  });
  contents.on('will-redirect', (_e, url, _isInPlace, isMainFrame) => {
    if (isMainFrame) applyBrowserIdentity(contents, url);
  });
});
const DEFAULT_DASHBOARD = Object.freeze({ clock: true, weather: true, favorites: true, recent: true, downloads: true, shortcuts: true });
const DEFAULT_SETTINGS = {
  homepage: '',
  searchEngine: DEFAULT_SEARCH_ENGINE,
  customSearchName: '',
  customSearchUrl: '',
  updateChannel: 'stable',
  welcomeSeen: false,
  showBookmarksBar: true,
  verticalTabs: false,
  tabSleepEnabled: false,
  torEnabled: true,
  vpnEnabled: true,
  httpsOnly: true,
  blockTrackers: true,
  blockAds: true,
  stripParams: true,
  theme: 'space',
  themeAccent: '',
  themeBackground: '',
  themeBackgroundName: '',
  themeBackgroundVersion: 0,
  extensionPaths: [],
  downloadDir: '',
  askDownloadLocation: false,
  torrentSaveDir: '',
  savePasswords: true,
  experienceMode: 'standard',
  textSize: 'normal',
  interfaceScale: 'normal',
  highContrast: false,
  reducedMotion: false,
  showShortcuts: true,
  passwordManagement: true,
  aiEnabled: true,
  simpleAi: true,
  explainIt: true,
  firstRunComplete: false,
  rememberMe: true,
  trustedSites: [],
  readableFont: false,
  textSpacing: 'normal',
  navigationLayout: 'full',
  notifications: 'all',
  experienceLearning: true,
  autoUpdateCheck: true,
  vaultAutoLockMinutes: 5,
  voiceEnabled: false,
  voicePermissionGranted: false,
  dashboard: { ...DEFAULT_DASHBOARD },
  weatherCity: '',
  bigButtons: false,
  quietMode: false,
  confirmActions: true,
  ttsRate: 1,
  ttsVoice: '',
  familyLinks: getCompanionLib().cleanFamilyLinks(null),
  learnedLessons: [],
  learnEnabled: true,
  quickLinks: {},
  quickShortcuts: [],
  quickHidden: [],
};
const EXPERIENCE_MODES = ['easy', 'standard', 'advanced'];
const SIZE_LEVELS = ['small', 'normal', 'large', 'xlarge'];
const TEXT_SPACING_OPTIONS = ['normal', 'comfortable', 'wide'];
const NAV_LAYOUTS = ['full', 'simple'];
const NOTIFY_PREFS = ['all', 'important'];
const VAULT_AUTOLOCK_OPTIONS = [0, 1, 5, 15, 30];
const BOOL_SETTING_KEYS = ['showBookmarksBar', 'httpsOnly', 'blockTrackers', 'blockAds', 'stripParams', 'askDownloadLocation', 'savePasswords', 'highContrast', 'reducedMotion', 'showShortcuts', 'passwordManagement', 'aiEnabled', 'simpleAi', 'explainIt', 'rememberMe', 'firstRunComplete', 'readableFont', 'experienceLearning', 'voiceEnabled', 'voicePermissionGranted', 'bigButtons', 'quietMode', 'confirmActions', 'learnEnabled', 'autoUpdateCheck', 'verticalTabs', 'tabSleepEnabled'];
const SETTING_LABELS = {
  experienceMode: 'Browsing mode', textSize: 'Text size', interfaceScale: 'Interface scaling',
  highContrast: 'High contrast', reducedMotion: 'Reduced motion', showShortcuts: 'Website shortcuts',
  passwordManagement: 'Password management', aiEnabled: 'Satrine AI assistance', simpleAi: 'Simple explanations', explainIt: 'Explain it',
  savePasswords: 'Offer to save passwords', rememberMe: 'Remember me', theme: 'Theme', themeAccent: 'Accent color',
  homepage: 'Homepage', searchEngine: 'Search engine', customSearchName: 'Custom search name', customSearchUrl: 'Custom search address',
  updateChannel: 'Update channel', showBookmarksBar: 'Bookmarks bar', httpsOnly: 'HTTPS-Only mode',
  blockTrackers: 'Tracker blocking', blockAds: 'Ad blocking', stripParams: 'Tracking parameter removal',
  verticalTabs: 'Vertical tabs', tabSleepEnabled: 'Sleep tabs after 1 hour unused', askDownloadLocation: 'Ask where to save downloads',
  readableFont: 'Readable font', textSpacing: 'Text spacing', navigationLayout: 'Navigation layout',
  notifications: 'Browser messages', experienceLearning: 'Preference suggestions', autoUpdateCheck: 'Automatic update checks', vaultAutoLockMinutes: 'Password Vault auto-lock',
  voiceEnabled: 'Talk to Satrine voice commands', dashboard: 'Daily dashboard cards', weatherCity: 'Weather city',
  bigButtons: 'Big Button Mode', quietMode: 'Quiet Browsing Mode', confirmActions: 'Accidental click protection',
  ttsRate: 'Reading voice speed', ttsVoice: 'Reading voice', familyLinks: 'Family & Friends shortcuts', learnedLessons: 'Lessons completed',
  learnEnabled: 'Learn As You Browse lessons', quickLinks: 'Quick shortcuts', quickShortcuts: 'Personal quick shortcuts', quickHidden: 'Hidden quick shortcuts',
};
const VAULT_CLIPBOARD_CLEAR_MS = Math.max(500, Number(process.env.SATRINE_CLIPBOARD_CLEAR_MS) || 30000);
const VOICE_TEST_TRANSCRIPT = process.env.SATRINE_VOICE_TEST_TRANSCRIPT || '';
const LOCAL_TIME_ZONE = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; } })();
const THEMES = Object.keys(PRESET_ACCENTS);

const DEFAULT_HISTORY = [];
const DEFAULT_BOOKMARKS = [];

// ---------------------------------------------------------------------------
// Process setup. This must run before app.whenReady().
// ---------------------------------------------------------------------------
app.setName(APP_NAME);

// Portable mode: keep all data next to the app instead of in AppData.
// It turns on when the app is started with PORTABLE_EXECUTABLE_DIR (single-file portable builds),
// SATRINE_PORTABLE_DIR, or a "portable.flag" file next to the exe (portable folder/zip builds).
function detectPortableRoot() {
  const explicit = process.env.SATRINE_PORTABLE_DIR || process.env.PORTABLE_EXECUTABLE_DIR;
  if (explicit) return path.resolve(explicit);
  if (app.isPackaged) {
    const exeDir = path.dirname(app.getPath('exe'));
    if (fs.existsSync(path.join(exeDir, 'portable.flag'))) return exeDir;
  }
  return null;
}
const PORTABLE_ROOT = detectPortableRoot();
if (PORTABLE_ROOT) fs.mkdirSync(PORTABLE_ROOT, { recursive: true });
const USER_DATA_DIR = process.env.SATRINE_USER_DATA
  || (PORTABLE_ROOT ? path.join(PORTABLE_ROOT, 'SatrineData') : path.join(app.getPath('appData'), 'Satrine'));
app.setPath('userData', USER_DATA_DIR);
fs.mkdirSync(USER_DATA_DIR, { recursive: true });
const LOG_FILE = path.join(USER_DATA_DIR, 'satrine.log');
const THEME_BACKGROUND_FILE = path.join(USER_DATA_DIR, 'theme-background.img');
const SESSION_FILE = path.join(USER_DATA_DIR, 'session.json');
const REMEMBER_SESSION_FILE = path.join(USER_DATA_DIR, 'remember-session.json');
const ASSIST_FILE = path.join(USER_DATA_DIR, 'family-assist.json');
const BOOKMARKS_BACKUP_FILE = path.join(USER_DATA_DIR, 'bookmarks-backup.json');
const BOOKMARK_ICONS_FILE = path.join(USER_DATA_DIR, 'bookmark-icons.json');
const BOOKMARK_ICON_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BOOKMARK_ICON_MISS_TTL_MS = 24 * 60 * 60 * 1000;
const BOOKMARK_ICON_MAX_PER_RUN = 250;
const BOOKMARK_ICON_CONCURRENCY = 3;
const HELLO_UNLOCK_FILE = path.join(USER_DATA_DIR, 'hello-unlock.json');
const SETTINGS_HISTORY_FILE = path.join(USER_DATA_DIR, 'settings-history.json');
const ACTIVITY_FILE = path.join(USER_DATA_DIR, 'activity.json');
const UNDO_HISTORY_FILE = path.join(USER_DATA_DIR, 'undo-history.json');
const EXPERIENCE_FILE = path.join(USER_DATA_DIR, 'experience.json');
const NOTES_FILE = path.join(USER_DATA_DIR, 'notes.json');
const REMINDERS_FILE = path.join(USER_DATA_DIR, 'reminders.json');
const PERMISSIONS_FILE = path.join(USER_DATA_DIR, 'permissions.json');
const DOWNLOAD_DIR = process.env.SATRINE_DOWNLOAD_DIR
  || (PORTABLE_ROOT ? path.join(PORTABLE_ROOT, 'Downloads') : app.getPath('downloads'));
const TORRENT_DIR = process.env.SATRINE_TORRENT_DIR || path.join(DOWNLOAD_DIR, 'Torrents');
if (process.env.SATRINE_DOWNLOAD_DIR || PORTABLE_ROOT) {
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  app.setPath('downloads', DOWNLOAD_DIR);
}

// Privacy-related Chromium switches.
app.commandLine.appendSwitch('force-webrtc-ip-handling-policy', 'disable_non_proxied_udp');
app.commandLine.appendSwitch('disable-quic');
app.commandLine.appendSwitch('dns-prefetch-disable');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-component-update');
// Turn off Chromium background services that this browser does not use. This saves memory and startup work.
app.commandLine.appendSwitch('disable-features', 'MediaRouter,OptimizationHints,Translate,InterestFeedContentSuggestions,AutofillServerCommunication');

app.setAppUserModelId('com.satrine.browser');

// Satine uses its own custom scheme. Register it before app.whenReady().
protocol.registerSchemesAsPrivileged([
  { scheme: SATINE_SCHEME, privileges: { standard: true, secure: true } },
  { scheme: SATRINE_SCHEME, privileges: { standard: true, secure: true } },
]);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  // Quit through Electron so the first instance receives the command line, but do not register
  // any startup handlers below for this second process.
  app.quit();
}

let win = null;
let settingsStore;
let bookmarksStore;
let historyStore;
let settings = { ...DEFAULT_SETTINGS };
let bookmarks = [];
let history = [];
let bookmarksRev = 0;
let historyRev = 0;
let iconsRev = 0;
const lastSentCollections = { bookmarks: -1, history: -1, icons: -1 };
let bookmarkIconCache = { icons: {}, misses: {} };
let bookmarkIconSession = null;
let bookmarkIconTimer = null;
let bookmarkIconRunning = false;
const allowedPrivateIconOrigins = new Set();
let broadcastTimer = null;
let lastBroadcastAt = 0;
let broadcastQueued = false;
let normalSession = null;
let rememberSessionStore = null;
let rememberSaveTimer = null;
let aiSession = null;
let privateSession = null;
let privateSessionReady = Promise.resolve();
let privateEpoch = 0;
let torManager = null;
let torrentManager = null;
let vpnManager = null;
let torReady = false;
let vpnReady = false;
let torChain = Promise.resolve();
let vpnChain = Promise.resolve();
let proxyApplyChain = Promise.resolve();
let lastTorStatus = 'stopped';
let lastVpnStatus = 'stopped';
let activeTabId = null;
let tabSeq = 0;
let appMenu = null;
let importCache = new Map();
const HISTORY_LIMIT = 5000;
let downloads = [];
let downloadSeq = 0;
let defaultBrowser = { supported: process.platform === 'win32', checked: false, isDefault: false };
let defaultRegistrationPromise = null;
let defaultRefreshRunning = false;
let passwordStore = null;
// Popup webContents -> { private }. A WeakMap frees each entry when its popup webContents is collected.
const popupPages = new WeakMap();
let vaultLock = null;
let vaultUnlocked = false;
let vaultSetupPending = false;
let passwordPromptOpen = false;
let helloUnlock = null;
let settingHistory = null;
let assistState = { invite: null, share: null, history: [] };
let assistFrameTimer = null;
let assistCaptureBusy = false;
let recentlyClosed = [];
let tabGroups = [];
let previousSession = [];
let sessionSaveTimer = null;
let undoHistory = null;
let experienceStore = null;
let experienceStats = { zoomInCount: 0, easyModeSwitches: 0, dismissed: [] };
let activityLog = [];
let activitySeq = 0;
const activityDedupe = new Map();
const permissionLogCache = new Map();
let notes = [];
let reminders = [];
let permissionStore = { rules: [], requests: [] };
let remindersTimer = null;
let lastVaultActivityAt = Date.now();
let vaultAutoLockTimer = null;
let clipboardClearTimer = null;
const breachCache = new Map();
let weatherCache = { city: '', at: 0, data: null };
let voiceState = { listening: false, child: null, timer: null, stopping: false };
const passwordOfferCache = new Map();
const extensionErrors = new Map();
let pendingLaunchUrl = findLaunchUrl(process.argv);
const tabs = new Map();
const stats = { trackersBlocked: 0, adsBlocked: 0, httpsUpgrades: 0, paramsStripped: 0 };
const contentLayout = { x: 0, y: 0, width: 0, height: 0, overlay: false };
// Side By Side: two tabs shown at the same time, one in each half of the page area.
// The split state, its layout rules and the context submenu live in lib/side-by-side-main.js.
const sideBySide = createSideBySide({
  log: (line) => log(line),
  notify: (message, type) => notify(message, type),
  getWin: () => win,
  getTabs: () => tabs,
  getContentLayout: () => contentLayout,
  setActiveTabId: (id) => { activeTabId = id; },
  getAdvanced: () => advanced,
  onTabActivated: (tab) => { if (advanced) advanced.onTabActivated(tab); },
  newTabUrl: NEWTAB_URL,
  createTab: (url, opts) => createTab(url, opts),
  activateTab: (id) => activateTab(id),
  applyLayout: () => applyLayout(),
  broadcast: () => broadcast(),
  sendThemeToTab: (tab) => sendThemeToTab(tab),
  sendCommand: (command, payload) => sendCommand(command, payload),
});

function log(line) {
  try {
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${line}\n`);
  } catch (_) { /* logging must never break the browser */ }
}

function notify(message, type = 'info', action = null) {
  if (settings.notifications === 'important' && type === 'info') return;
  if (win && !win.isDestroyed()) win.webContents.send('toast', { message, type, action: action && action.action ? action : null });
}

function sendCommand(command, payload = {}) {
  if (win && !win.isDestroyed()) win.webContents.send('ui:command', { command, ...payload });
}

function persistActivity() {
  try {
    const tmp = `${ACTIVITY_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, events: activityLog.slice(0, 40) }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, ACTIVITY_FILE);
  } catch (err) { log(`activity save error: ${err.message}`); }
}

function loadActivity() {
  try {
    if (!fs.existsSync(ACTIVITY_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(ACTIVITY_FILE, 'utf8'));
    const list = raw && Array.isArray(raw.events) ? raw.events : [];
    activityLog = list.map((item) => getAssistLib().cleanActivity(item)).filter(Boolean).slice(0, 40);
    activitySeq = activityLog.length;
  } catch (_) { activityLog = []; }
}

// ---------------------------------------------------------------------------
// Satrine Companion stores: My Notes, Website Reminders and Permission Guardian rules.
// They stay in the Satrine data folder on this computer and are never sent anywhere.
// ---------------------------------------------------------------------------
function persistJsonFile(file, data) {
  try {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (err) { log(`save error (${path.basename(file)}): ${err.message}`); }
}

function loadCompanionStores() {
  const lib = getCompanionLib();
  try { notes = lib.cleanNotes(JSON.parse(fs.readFileSync(NOTES_FILE, 'utf8'))); } catch (_) { notes = []; }
  try { reminders = lib.cleanReminders(JSON.parse(fs.readFileSync(REMINDERS_FILE, 'utf8'))); } catch (_) { reminders = []; }
  try { permissionStore = lib.cleanPermissionStore(JSON.parse(fs.readFileSync(PERMISSIONS_FILE, 'utf8'))); } catch (_) { permissionStore = { rules: [], requests: [] }; }
}
function saveNotes() { persistJsonFile(NOTES_FILE, notes); }
function saveReminders() { persistJsonFile(REMINDERS_FILE, reminders); }
function savePermissionStore() { persistJsonFile(PERMISSIONS_FILE, permissionStore); }
function newLocalId(prefix) { return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`; }

/** The first pending reminder linked to this page's website, or null. Private tabs never match. */
function reminderForTab(tab) {
  if (!tab || tab.private || !/^https?:/i.test(String(tab.url || ''))) return null;
  const lib = getCompanionLib();
  const now = Date.now();
  return reminders.find((item) => lib.siteReminderFor(item, tab.url, now)) || null;
}

/** Show a reminder banner in the browser window and remember when it was shown. */
function showReminder(reminder) {
  if (!reminder || !win || win.isDestroyed()) return;
  const lib = getCompanionLib();
  const now = Date.now();
  if (reminder.host && lib.siteReminderFor(reminder, `https://${reminder.host}/`, now)) reminder.lastShownAt = now;
  if (reminder.dueAt && reminder.dueAt <= now && (!reminder.notifiedAt || reminder.notifiedAt < reminder.dueAt)) reminder.notifiedAt = now;
  saveReminders();
  sendCommand('reminder-show', { reminder: { id: reminder.id, text: reminder.text, url: reminder.url, host: reminder.host, dueAt: reminder.dueAt } });
}

/** Time-based reminders: run every 30 seconds. A reminder shows once until it is snoozed or done. */
function checkDueReminders() {
  if (!win || win.isDestroyed()) return;
  try {
    for (const reminder of getCompanionLib().dueReminders(reminders, Date.now()).slice(0, 3)) showReminder(reminder);
  } catch (err) { log(`reminder check error: ${err.message}`); }
}

/** Add one plain-language event to the local What Just Happened? list. Never stores private tab URLs. */
function recordActivity(kind, data = {}) {
  try {
    const lib = getAssistLib();
    if (!lib.ACTIVITY_KINDS[kind]) return null;
    const title = String(data.title || lib.ACTIVITY_KINDS[kind].label).slice(0, 140);
    const dedupeKey = `${kind}|${title}|${data.detail || ''}|${data.private ? 'p' : ''}`;
    const now = Date.now();
    const lastAt = activityDedupe.get(dedupeKey) || 0;
    if (lastAt && now - lastAt < 2500) return null;
    activityDedupe.set(dedupeKey, now);
    if (activityDedupe.size > 80) {
      for (const [key, at] of activityDedupe) if (now - at > 60000) activityDedupe.delete(key);
    }
    const item = lib.cleanActivity({
      id: `ev-${++activitySeq}-${crypto.randomUUID().slice(0, 4)}`,
      kind, at: now, title, detail: data.detail || '', explanation: data.explanation || '',
      tone: data.tone || 'info', actions: data.actions || [], private: Boolean(data.private),
    });
    if (!item) return null;
    activityLog.unshift(item);
    activityLog = activityLog.slice(0, 40);
    persistActivity();
    broadcast();
    return item;
  } catch (_) { return null; }
}

function activityItemForKind(kind) {
  return activityLog.find((item) => item.kind === kind) || null;
}

function isMainFrameEvent(event) {
  try { return Boolean(event && event.senderFrame && event.senderFrame === event.sender.mainFrame); } catch (_) { return false; }
}

function isFileUrl(url, file) {
  try { return String(url || '').startsWith('file:') && path.resolve(fileURLToPath(url)) === path.resolve(file); } catch (_) { return false; }
}

/** Only the main frame of Satrine's own browser UI may use the trusted IPC channels. */
function isTrustedSender(event) {
  return Boolean(win && !win.isDestroyed() && event && event.sender === win.webContents
    && isMainFrameEvent(event) && isFileUrl(event.senderFrame.url, INDEX_FILE));
}

// ---------------------------------------------------------------------------
// Application updates
// ---------------------------------------------------------------------------
// By default Satrine checks the public GitHub releases of Satrine Browser
// (updaterLib.GITHUB_RELEASES_URL). A release can carry the installer and the signed
// update-manifest.json file; when the signed list is missing, the GitHub SHA-256
// fingerprint (the asset digest) and the size are used. SATRINE_UPDATE_FEED points
// Satrine at a signed manifest file instead (local tests and other feeds), and
// SATRINE_UPDATE_GITHUB_API replaces the GitHub releases address (local tests only).
// Satrine checks automatically a few seconds after it starts and then every 6 hours;
// a newer version shows the update bar with the Update Satrine button. Check for
// updates in Settings asks GitHub, then downloads, checks and starts the installer
// automatically. Every signed manifest must pass its Ed25519 check, and the downloaded
// file must match the size and SHA-256 fingerprint before the installer can start.
const UPDATE_FEED_URL = String(process.env.SATRINE_UPDATE_FEED || '').trim();
const UPDATE_GITHUB_API_URL = String(process.env.SATRINE_UPDATE_GITHUB_API || updaterLib.GITHUB_RELEASES_URL || '').trim();
const UPDATE_USES_GITHUB = !UPDATE_FEED_URL && Boolean(UPDATE_GITHUB_API_URL);
const UPDATE_RELEASES_MAX_BYTES = 2 * 1024 * 1024;
const UPDATE_DOWNLOAD_DIR = path.join(USER_DATA_DIR, 'updates');
const UPDATE_GUARD_FILE = path.join(USER_DATA_DIR, 'update-guard.json');
const UPDATE_STATUSES_BUSY = new Set(['checking', 'downloading', 'installing']);

let updateState = {
  status: 'idle',
  currentVersion: '',
  latestVersion: '',
  notes: '',
  publishedAt: '',
  progress: 0,
  receivedBytes: 0,
  totalBytes: 0,
  error: '',
  fileName: '',
  verified: false,
  installing: false,
  checkedAt: 0,
};
let pendingUpdate = null; // verified manifest that is ready to download
let verifiedUpdateFile = ''; // downloaded installer that passed the SHA-256 check

// Loopback HTTP is allowed only for a local test feed; all other feeds must be HTTPS.
function updateAllowsLoopback() {
  const urls = [UPDATE_FEED_URL, UPDATE_USES_GITHUB ? UPDATE_GITHUB_API_URL : ''];
  return urls.some((url) => /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?\//i.test(url));
}

function updateConfigured() {
  return Boolean(UPDATE_FEED_URL) || UPDATE_USES_GITHUB;
}

function updatePublicKey() {
  const raw = process.env.SATRINE_UPDATE_PUBLIC_KEY;
  return raw ? raw.replace(/\\n/g, '\n') : updaterLib.UPDATE_PUBLIC_KEY_PEM;
}

// 'stable' (default) offers full releases only; 'beta' also offers prereleases like 1.8.0-beta.1.
function updateChannel() {
  return settings.updateChannel === 'beta' ? 'beta' : 'stable';
}
// Rollback protection memory: the highest manifest sequence and the highest version offered on
// each channel. A replayed, older signed manifest is refused after a newer one was seen.
function readUpdateGuard() {
  try {
    const data = JSON.parse(fs.readFileSync(UPDATE_GUARD_FILE, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (_) {
    return {};
  }
}
function writeUpdateGuard(guard) {
  try { fs.writeFileSync(UPDATE_GUARD_FILE, JSON.stringify(guard, null, 2), 'utf8'); } catch (err) { log(`update guard save error: ${err.message}`); }
}

function updatePayload() {
  return {
    ...updateState,
    currentVersion: app.getVersion(),
    configured: updateConfigured(),
    source: UPDATE_FEED_URL ? 'feed' : 'github',
    autoCheck: settings.autoUpdateCheck !== false,
    canCheck: !UPDATE_STATUSES_BUSY.has(updateState.status),
    canDownload: Boolean(pendingUpdate) && !verifiedUpdateFile && (updateState.status === 'available' || updateState.status === 'error'),
    canInstall: updateState.status === 'downloaded' && Boolean(verifiedUpdateFile),
    // Portable and single-file builds live in their own folder, so the Windows installer cannot replace them in place.
    installSupported: !PORTABLE_ROOT,
  };
}

// Which kind of Satrine is running: the installed desktop copy, a portable folder/zip build, or the
// single-file standalone exe. Portable and standalone builds download their own release file when
// the signed update list offers one, then the user replaces that file by hand.
function updateBuildKind() {
  if (!PORTABLE_ROOT) return 'installed';
  return process.env.PORTABLE_EXECUTABLE_FILE ? 'standalone' : 'portable';
}
// The file to download for this build and update offer: { url, sha256, size, fileName, kind }.
function updateAsset(manifest) {
  const m = manifest || pendingUpdate;
  if (!m) return null;
  const kind = updateBuildKind();
  const extra = kind !== 'installed' && m.assets ? updaterLib.cleanManifestAssets(m.assets)[kind] : null;
  if (extra) {
    const safeName = path.basename(String(extra.name || '')).replace(/[^A-Za-z0-9._ -]/g, '');
    return { url: extra.url, sha256: extra.sha256, size: extra.size, fileName: safeName || `Satrine-${kind}-${m.version}${kind === 'portable' ? '.zip' : '.exe'}`, kind };
  }
  return { url: m.url, sha256: m.sha256, size: m.size, fileName: `Install-Satrine-${m.version}.exe`, kind: 'installer' };
}

function broadcastUpdate() {
  if (!win || win.isDestroyed()) return;
  try { win.webContents.send('update:state', updatePayload()); } catch (_) { /* ignore */ }
}

function setUpdateFailure(message) {
  updateState.status = 'error';
  updateState.error = message;
  updateState.installing = false;
}

function friendlyUpdateError(err, fallback) {
  const raw = String((err && err.message) || '');
  if (err && err.name === 'AbortError') return 'The update server took too long to answer. Check your internet connection and try again.';
  if (/net::/i.test(raw)) return 'Satrine could not reach the update server. Check your internet connection and try again.';
  return raw || fallback;
}

// Run one update network task with a 15 second limit. The controller aborts the fetch when
// the time is over, so a stuck server cannot hold the update check.
async function withUpdateTimeout(task, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch (_) { /* ignore */ } }, timeoutMs);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

// Read an update answer with a byte limit: a large Content-Length is refused at once and a
// streamed body is cancelled as soon as it passes the limit, before the text is parsed.
async function readUpdateText(res, maxBytes, tooLargeMessage) {
  try {
    return (await readLimitedResponse(res, maxBytes)).toString('utf8');
  } catch (err) {
    if (err && (err.code === 'TOO_LARGE' || err.message === 'too large')) throw new Error(tooLargeMessage);
    throw err;
  }
}

async function fetchFeedManifest() {
  const allowLocalHttp = updateAllowsLoopback();
  if (!updaterLib.isHttpsUrl(UPDATE_FEED_URL, { allowLocalHttp })) {
    throw new Error('The update address is not a secure HTTPS address.');
  }
  return withUpdateTimeout(async (signal) => {
    const res = await net.fetch(UPDATE_FEED_URL, { cache: 'no-store', signal });
    if (!res.ok) throw new Error(`The update server answered with code ${res.status}.`);
    const text = await readUpdateText(res, updaterLib.MAX_MANIFEST_BYTES, 'The update information is too large.');
    const checked = updaterLib.verifyUpdateManifest(text, { publicKeyPem: updatePublicKey(), allowLocalHttp, requireReplayProtection: true });
    if (!checked.ok) throw new Error(checked.error);
    return checked.manifest;
  });
}

// Read the releases of the Satrine Browser GitHub repository and return the manifest for the
// newest release that is newer than this copy, or null when this copy is up to date.
// A release with the signed update-manifest.json asset uses that signed list (the signature,
// version, download address, size and fingerprint must all match the GitHub release). A
// release without it uses the installer asset and the SHA-256 digest GitHub reports for it.
async function fetchGithubManifest() {
  const allowLocalHttp = updateAllowsLoopback();
  if (!updaterLib.isHttpsUrl(UPDATE_GITHUB_API_URL, { allowLocalHttp })) {
    throw new Error('The GitHub update address is not a secure HTTPS address.');
  }
  return withUpdateTimeout(async (signal) => {
    let res;
    try {
      res = await net.fetch(UPDATE_GITHUB_API_URL, {
        cache: 'no-store',
        signal,
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Satrine-Browser', 'X-GitHub-Api-Version': '2022-11-28' },
      });
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      throw new Error('GitHub could not be reached. Check your internet connection and try again.');
    }
    if (res.status === 403 || res.status === 429) {
      throw new Error(`GitHub refused the update check (code ${res.status}). The GitHub request limit may be reached. Try again later.`);
    }
    if (res.status === 404) throw new Error('GitHub did not answer with Satrine releases (code 404).');
    if (!res.ok) throw new Error(`GitHub answered with code ${res.status} when Satrine checked for updates.`);
    const text = await readUpdateText(res, UPDATE_RELEASES_MAX_BYTES, 'GitHub sent more update information than Satrine can read.');
    let releases = null;
    try { releases = JSON.parse(text); } catch (_) { throw new Error('GitHub sent update information that could not be read.'); }
    const picked = updaterLib.selectGithubUpdate(releases, app.getVersion(), { allowLocalHttp, allowPrerelease: updateChannel() === 'beta' });
    if (!picked.ok) throw new Error(picked.error);
    if (!picked.candidate) return null;
    const candidate = picked.candidate;
    if (!candidate.manifestUrl) return updaterLib.manifestFromGithubRelease(candidate);
    const manifestRes = await net.fetch(candidate.manifestUrl, { cache: 'no-store', signal });
    if (!manifestRes.ok) throw new Error(`The signed update list on GitHub answered with code ${manifestRes.status}.`);
    const manifestText = await readUpdateText(manifestRes, updaterLib.MAX_MANIFEST_BYTES, 'The update information is too large.');
    const checked = updaterLib.verifyUpdateManifest(manifestText, { publicKeyPem: updatePublicKey(), allowLocalHttp, requireReplayProtection: true });
    if (!checked.ok) throw new Error(checked.error);
    const signed = checked.manifest;
    if (signed.version !== candidate.version) throw new Error('The signed update list does not match the GitHub release version.');
    if (signed.url !== candidate.installer.url) throw new Error('The signed update list does not match the GitHub installer file.');
    if (candidate.installer.sha256 && signed.sha256 !== candidate.installer.sha256) throw new Error('The signed update list fingerprint does not match the GitHub installer file.');
    if (signed.size !== candidate.installer.size) throw new Error('The signed update list size does not match the GitHub installer file.');
    // Portable and standalone files: keep the signed entries; fill a missing entry from the GitHub
    // release file (already checked above by SHA-256 fingerprint and size). A signed entry that
    // differs from the GitHub release file is refused.
    const extra = candidate.assets || {};
    for (const key of ['portable', 'standalone']) {
      const c = extra[key];
      if (!c) continue;
      const s = signed.assets && signed.assets[key];
      if (s) {
        if (s.url !== c.url || s.size !== c.size || (c.sha256 && s.sha256 !== c.sha256)) throw new Error(`The signed update list does not match the GitHub ${key} file.`);
      } else if (c.sha256) {
        if (!signed.assets) signed.assets = {};
        signed.assets[key] = c;
      }
    }
    return signed;
  });
}

async function checkForUpdates() {
  if (updateState.status === 'checking') return { ok: false, error: 'Satrine is already checking for updates.' };
  if (updateState.status === 'downloading') return { ok: false, error: 'Wait for the update download to finish.' };
  if (updateState.status === 'installing') return { ok: false, error: 'The update is already starting.' };
  const current = app.getVersion();
  pendingUpdate = null;
  verifiedUpdateFile = '';
  updateState = {
    status: 'idle', currentVersion: current, latestVersion: '', notes: '', publishedAt: '',
    progress: 0, receivedBytes: 0, totalBytes: 0, error: '', fileName: '', verified: false, installing: false, checkedAt: Date.now(),
  };
  if (!updateConfigured()) {
    updateState.status = 'unconfigured';
    updateState.error = 'This build of Satrine has no update source, so updates cannot be checked.';
    broadcastUpdate();
    broadcast();
    return { ok: false, unconfigured: true, error: updateState.error };
  }
  updateState.status = 'checking';
  broadcastUpdate();
  try {
    const manifest = UPDATE_FEED_URL ? await fetchFeedManifest() : await fetchGithubManifest();
    updateState.checkedAt = Date.now();
    // The Stable channel ignores prerelease offers (for example 1.8.0-beta.1).
    if (!manifest || (updateChannel() !== 'beta' && updaterLib.isPrereleaseVersion(manifest.version))) {
      updateState.latestVersion = current;
      updateState.status = 'uptodate';
      broadcastUpdate();
      broadcast();
      return { ok: true, status: 'uptodate', version: current };
    }
    // Refuse a replayed older manifest or an expired one, then remember this offer.
    const guarded = updaterLib.checkUpdateReplay(manifest, readUpdateGuard(), { channel: updateChannel(), currentVersion: current });
    if (!guarded.ok) throw new Error(guarded.error);
    writeUpdateGuard(guarded.guard);
    updateState.latestVersion = manifest.version;
    updateState.notes = manifest.notes;
    updateState.publishedAt = manifest.publishedAt;
    if (updaterLib.compareVersions(manifest.version, current) <= 0) {
      updateState.status = 'uptodate';
      broadcastUpdate();
      broadcast();
      return { ok: true, status: 'uptodate', version: current };
    }
    pendingUpdate = manifest;
    updateState.status = 'available';
    updateState.totalBytes = updateAsset(manifest).size;
    broadcastUpdate();
    broadcast();
    return { ok: true, status: 'available', version: manifest.version };
  } catch (err) {
    pendingUpdate = null;
    setUpdateFailure(friendlyUpdateError(err, 'Satrine could not check for updates right now. Try again later.'));
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  }
}

// Settings > Updates > Check for updates: ask GitHub and, when a newer GitHub release is
// uploaded, download it, check its size and fingerprint, and start the installer at once.
// A custom SATRINE_UPDATE_FEED (signed test feed) keeps the separate check, download and
// install steps.
async function checkAndInstallUpdate() {
  const checked = await checkForUpdates();
  if (!checked || !checked.ok || checked.status !== 'available' || !pendingUpdate) return checked;
  if (!UPDATE_USES_GITHUB) return checked;
  const version = pendingUpdate.version;
  const downloaded = await downloadUpdate();
  if (!downloaded || !downloaded.ok) return downloaded;
  if (PORTABLE_ROOT) return { ok: true, status: 'downloaded', version, installSupported: false };
  const installed = await installUpdate();
  if (!installed || !installed.ok) {
    return { ok: false, status: 'downloaded', version, downloaded: true, error: (installed && installed.error) || 'Satrine could not start the update installer.' };
  }
  return { ok: true, status: 'installing', version };
}

async function downloadUpdate() {
  if (updateState.status === 'downloading') return { ok: false, error: 'The update is already downloading.' };
  const manifest = pendingUpdate;
  if (!manifest || (updateState.status !== 'available' && updateState.status !== 'error')) {
    return { ok: false, error: 'Check for updates first.' };
  }
  const allowLocalHttp = updateAllowsLoopback();
  const asset = updateAsset(manifest);
  if (!updaterLib.isHttpsUrl(asset.url, { allowLocalHttp })) {
    setUpdateFailure('The update download address is not secure. Satrine will not download this update.');
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  }
  if (UPDATE_USES_GITHUB && !updaterLib.isGithubAssetUrl(asset.url, { allowLocalHttp })) {
    setUpdateFailure('The update download address is not a Satrine GitHub release file. Satrine will not download this update.');
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  }
  const target = path.join(UPDATE_DOWNLOAD_DIR, asset.fileName);
  const partial = `${target}.part`;
  verifiedUpdateFile = '';
  updateState = {
    ...updateState, status: 'downloading', error: '', progress: 0, receivedBytes: 0,
    totalBytes: asset.size, fileName: path.basename(target), verified: false, installing: false,
  };
  broadcastUpdate();
  let out = null;
  let idleTimer = null;
  try {
    fs.mkdirSync(UPDATE_DOWNLOAD_DIR, { recursive: true });
    // Keep only the newest downloaded installer so old updates do not pile up on disk.
    try {
      for (const name of fs.readdirSync(UPDATE_DOWNLOAD_DIR)) {
        if (/^(Install-Satrine-.*|Satrine-(Portable|Standalone)-.*)\.(exe|zip|part)$/i.test(name) && name !== path.basename(target) && name !== path.basename(partial)) {
          try { fs.rmSync(path.join(UPDATE_DOWNLOAD_DIR, name), { force: true }); } catch (_) { /* ignore */ }
        }
      }
    } catch (_) { /* ignore */ }
    for (const stale of [partial, target]) {
      try { fs.rmSync(stale, { force: true }); } catch (_) { /* ignore */ }
    }
    // Stop a stalled update download after 60 seconds with no data, so Updates never stays stuck.
    const controller = new AbortController();
    const armIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { try { controller.abort(); } catch (_) { /* ignore */ } }, 60000);
    };
    armIdle();
    const res = await net.fetch(asset.url, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) throw new Error(`The update server answered with code ${res.status}.`);
    if (!res.body) throw new Error('The update server sent an empty reply.');
    out = fs.createWriteStream(partial);
    const hash = crypto.createHash('sha256');
    const reader = res.body.getReader();
    let received = 0;
    let lastReport = 0;
    for (;;) {
      const { done, value } = await reader.read();
      armIdle();
      if (done) break;
      received += value.length;
      if (received > asset.size || received > updaterLib.MAX_INSTALLER_BYTES) {
        try { await reader.cancel(); } catch (_) { /* ignore */ }
        throw new Error('The update file is larger than the signed size. The download was stopped.');
      }
      hash.update(value);
      if (!out.write(value)) {
        await new Promise((resolve, reject) => { out.once('drain', resolve); out.once('error', reject); });
      }
      const now = Date.now();
      if (now - lastReport >= 120 || received === asset.size) {
        lastReport = now;
        updateState.receivedBytes = received;
        updateState.progress = Math.min(100, Math.floor((received / asset.size) * 100));
        broadcastUpdate();
      }
    }
    await new Promise((resolve, reject) => { out.once('finish', resolve); out.once('error', reject); out.end(); });
    out = null;
    if (received !== asset.size) throw new Error('The update file size does not match the signed size. Satrine will not install it.');
    if (hash.digest('hex') !== asset.sha256) throw new Error('The update file failed its security check. Satrine will not install it.');
    fs.renameSync(partial, target);
    verifiedUpdateFile = target;
    updateState.status = 'downloaded';
    updateState.verified = true;
    updateState.progress = 100;
    updateState.receivedBytes = received;
    updateState.error = '';
    broadcastUpdate();
    broadcast();
    return { ok: true, status: 'downloaded', version: manifest.version };
  } catch (err) {
    try { if (out) { out.destroy(); out = null; } } catch (_) { /* ignore */ }
    try { fs.rmSync(partial, { force: true }); } catch (_) { /* ignore */ }
    updateState.verified = false;
    setUpdateFailure(friendlyUpdateError(err, 'Satrine could not download the update. Try again.'));
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
  }
}

// Folder of the installed desktop copy when Satrine runs from it (the uninstaller sits next to
// the exe). An unpacked build returns '', so its update still installs over the desktop copy.
function installedDesktopDir() {
  try {
    const dir = path.dirname(app.getPath('exe'));
    return fs.existsSync(path.join(dir, 'Uninstall Satrine Browser.exe')) ? dir : '';
  } catch (_) {
    return '';
  }
}

async function installUpdate() {
  const manifest = pendingUpdate;
  if (!verifiedUpdateFile || updateState.status !== 'downloaded' || !manifest) {
    return { ok: false, error: 'Download and verify an update first.' };
  }
  if (!app.isPackaged) {
    return { ok: false, error: 'Updates can only be installed from the installed version of Satrine.' };
  }
  if (PORTABLE_ROOT) {
    return { ok: false, status: 'downloaded', installSupported: false, error: 'Automatic install is not available in portable mode. Open the updates folder and use the downloaded file to replace this copy of Satrine.' };
  }
  const asset = updateAsset(manifest);
  let digest = '';
  let size = -1;
  try {
    digest = updaterLib.sha256File(verifiedUpdateFile);
    size = fs.statSync(verifiedUpdateFile).size;
  } catch (_) { /* checked below */ }
  if (digest !== asset.sha256 || size !== asset.size) {
    try { fs.rmSync(verifiedUpdateFile, { force: true }); } catch (_) { /* ignore */ }
    verifiedUpdateFile = '';
    updateState.verified = false;
    setUpdateFailure('The downloaded update no longer matches its security check. Download it again.');
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  }
  updateState.status = 'installing';
  updateState.installing = true;
  updateState.error = '';
  broadcastUpdate();
  broadcast();
  log(`Starting verified update installer ${path.basename(verifiedUpdateFile)} (version ${manifest.version})`);
  // Satrine closes first, then a short helper opens the normal Satrine Setup window. The setup
  // wizard shows its own steps, progress bar and finish page, and it can replace program files
  // only after the browser has exited. User data stays in place.
  const installerPath = verifiedUpdateFile.replace(/"/g, '');
  // Updates always apply to the installed desktop copy: /currentuser keeps the per-user install,
  // and /D=<folder> (last and unquoted, the NSIS rule) pins the folder of the running installed
  // copy, so the update replaces that copy in place even if the install registry entry is missing.
  // Unpacked builds pass no /D, so the installer updates the existing desktop install (or creates
  // it in the default per-user folder). Portable builds never reach here (they return above).
  const installDir = installedDesktopDir();
  const installerArgs = updaterLib.updateInstallerArgs(installDir);
  log(`Update target folder: ${installDir || 'installed desktop copy (default per-user folder)'} [${installerArgs}]`);
  // cmd.exe needs verbatim arguments below, and `timeout` fails when stdin is ignored (no console).
  // `ping -n 3` gives the same short delay without reading input.
  const launcher = `ping -n 3 127.0.0.1 >nul & start "" "${installerPath}" ${installerArgs}`;
  try {
    await new Promise((resolve, reject) => {
      const child = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', launcher], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
      child.once('error', reject);
      child.once('spawn', () => { child.unref(); resolve(); });
    });
  } catch (err) {
    // Keep the verified file and status so the user can try Install update again.
    updateState.status = 'downloaded';
    updateState.installing = false;
    updateState.error = 'The update installer could not start. Try Install update again, or run the downloaded file from the Satrine updates folder.';
    broadcastUpdate();
    broadcast();
    return { ok: false, error: updateState.error };
  }
  setTimeout(() => { try { app.quit(); } catch (_) { /* ignore */ } }, 600);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Automatic update checks and the Update Satrine prompt
// ---------------------------------------------------------------------------
// Satrine reads the signed update feed in the background: once a few seconds after the window is
// up, then every 6 hours while the app runs. A check only reads the manifest. It never downloads
// or installs an update without a click on Update Satrine (in the update bar) or on the buttons
// in Settings > Updates. When the feed offers a newer version, the renderer gets the normal
// update:state message and shows the update bar with the Update Satrine button.
const UPDATE_AUTOCHECK_DELAY_MS = Math.max(500, Number(process.env.SATRINE_UPDATE_AUTOCHECK_MS) || 6000);
const UPDATE_AUTOCHECK_INTERVAL_MS = Math.max(60000, Number(process.env.SATRINE_UPDATE_AUTOCHECK_INTERVAL_MS) || 6 * 60 * 60 * 1000);
let updateAutoTimer = null;

function stopAutoUpdateChecks() {
  if (updateAutoTimer) { clearTimeout(updateAutoTimer); clearInterval(updateAutoTimer); updateAutoTimer = null; }
}

function autoUpdateChecksEnabled() {
  return process.env.SATRINE_DISABLE_AUTO_UPDATE !== '1' && settings.autoUpdateCheck !== false && updateConfigured();
}

function runAutoUpdateCheck() {
  if (!autoUpdateChecksEnabled()) return;
  // Do not disturb an update that is being checked, downloaded or is already ready to install.
  if (updateState.status === 'checking' || updateState.status === 'downloading' || updateState.status === 'installing' || updateState.status === 'downloaded') return;
  // A periodic check never replaces or drops an update that is already offered (or whose download
  // failed and can be retried): the update bar keeps its Update Satrine / Try update again button.
  if (pendingUpdate) return;
  checkForUpdates().then((res) => {
    if (res && res.ok && res.status === 'available') {
      log(`Automatic update check: Satrine ${res.version} is ready. The update bar offers Update Satrine.`);
    } else if (res && res.ok && res.status === 'uptodate') {
      log(`Automatic update check: Satrine ${app.getVersion()} is the newest version.`);
    }
  }).catch((err) => log(`Automatic update check error: ${err.message}`));
}

/** Start (or restart) the automatic update checks. A delay of a few seconds lets the first screen load first. */
function startAutoUpdateChecks(delayMs = UPDATE_AUTOCHECK_DELAY_MS) {
  stopAutoUpdateChecks();
  if (!autoUpdateChecksEnabled()) return;
  const wait = Math.max(500, Number(delayMs) || UPDATE_AUTOCHECK_DELAY_MS);
  updateAutoTimer = setTimeout(() => {
    updateAutoTimer = null;
    runAutoUpdateCheck();
    if (!autoUpdateChecksEnabled()) return;
    updateAutoTimer = setInterval(runAutoUpdateCheck, UPDATE_AUTOCHECK_INTERVAL_MS);
  }, wait);
}

function isTabActive(tab) {
  return Boolean(tab && tab.id === activeTabId);
}

// ---------------------------------------------------------------------------
// URL and session helpers
// ---------------------------------------------------------------------------
function isNewTabFileUrl(url) {
  return isFileUrl(url, NEWTAB_FILE);
}

/** True for Satrine's own pages that should follow the active accent color. */
function isInternalThemeUrl(url) {
  if (isNewTabFileUrl(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'satine:' || (parsed.protocol === 'satrine:' && (parsed.hostname === 'torrents' || parsed.hostname === 'welcome'));
  } catch (_) { return false; }
}

function themeBackgroundUrl() {
  if (!isSupportedThemeImage(settings.themeBackground)) return '';
  try {
    if (!fs.existsSync(THEME_BACKGROUND_FILE)) return '';
  } catch (_) { return ''; }
  const version = Number(settings.themeBackgroundVersion) || 1;
  return `satrine://theme/bg/${THEME_BACKGROUND_TOKEN}?v=${version}`;
}

/** Read the stored background file and return its real image MIME type, or ''. */
function themeBackgroundFileMime() {
  let fd = null;
  try {
    const stat = fs.statSync(THEME_BACKGROUND_FILE);
    if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_THEME_IMAGE_BYTES) return '';
    fd = fs.openSync(THEME_BACKGROUND_FILE, 'r');
    const head = Buffer.alloc(16);
    const read = fs.readSync(fd, head, 0, head.length, 0);
    return detectImageMime(head.subarray(0, read));
  } catch (_) {
    return '';
  } finally {
    if (fd != null) { try { fs.closeSync(fd); } catch (_) { /* ignore */ } }
  }
}

/** "system" (Match Windows) uses Satrine Dark or Satrine Light from the Windows appearance setting. */
function resolveThemeName(theme) {
  if (theme === 'system') return nativeTheme.shouldUseDarkColors ? 'space' : 'light';
  return theme;
}

/** Colors for the Windows caption buttons and the window background, matched to the Satrine palette. */
function nativeChromeFor(themeName) {
  return themeName === 'light'
    ? { bg: '#e9eff4', symbol: '#102a43' }
    : { bg: '#0d141c', symbol: '#f4f7fa' };
}

/** Keep the native title bar overlay and window background in step with the active theme. */
function applyNativeThemeChrome() {
  if (!win || win.isDestroyed()) return;
  const chrome = nativeChromeFor(resolveThemeName(settings.theme));
  try { win.setTitleBarOverlay({ color: chrome.bg, symbolColor: chrome.symbol, height: 40 }); } catch (_) { /* overlay not available */ }
  try { win.setBackgroundColor(chrome.bg); } catch (_) { /* ignore */ }
}

function themePayload() {
  const themeName = resolveThemeName(settings.theme);
  const palette = paletteFor(themeName, settings.themeAccent);
  return {
    ...palette,
    themeName,
    themeSetting: settings.theme,
    // Built-in page logo colors: the title bar and built-in page logos show the original Satrine
    // artwork on the default Satrine Dark theme with no custom accent, and follow the active theme
    // and custom accent on every other theme (high contrast always uses the yellow contrast tint).
    logoOriginal: logoOriginalFor(themeName, settings.themeAccent, Boolean(settings.highContrast)),
    logoFilter: logoFilterFor(palette, false),
    logoFilterContrast: logoFilterFor(palette, true),
    searchEngine: searchEngineConfig(settings.searchEngine, customSearch()),
    appVersion: app.getVersion(),
    backgroundUrl: themeBackgroundUrl(),
    backgroundName: settings.themeBackground ? String(settings.themeBackgroundName || 'Custom image') : '',
    a11y: {
      experienceMode: settings.experienceMode || 'standard',
      textSize: settings.textSize || 'normal',
      interfaceScale: settings.interfaceScale || 'normal',
      highContrast: Boolean(settings.highContrast),
      reducedMotion: Boolean(settings.reducedMotion),
      showShortcuts: settings.showShortcuts !== false,
      aiEnabled: settings.aiEnabled !== false,
      passwordManagement: settings.passwordManagement !== false,
      readableFont: Boolean(settings.readableFont),
      textSpacing: settings.textSpacing || 'normal',
      navigationLayout: settings.navigationLayout || 'full',
      bigButtons: Boolean(settings.bigButtons),
      quietMode: Boolean(settings.quietMode),
    },
  };
}

/** Only normal New Tab pages get the uploaded background URL; Satine, Torrents and private tabs get colors only. */
function themePayloadForUrl(url, { isPrivate = false } = {}) {
  const payload = themePayload();
  if (isPrivate || !isNewTabFileUrl(url)) return { ...payload, backgroundUrl: '', backgroundName: '' };
  return payload;
}

/** Push the active accent palette (and optional background URL) to one of our own pages. */
function sendThemeToTab(tab) {
  try {
    if (!tab || !tab.wc || tab.wc.isDestroyed()) return;
    const url = tab.wc.getURL();
    if (!isInternalThemeUrl(url)) return;
    tab.wc.send('theme:changed', themePayloadForUrl(url, { isPrivate: Boolean(tab.private) }));
  } catch (_) { /* ignore closed or loading tabs */ }
}

/** Push the active accent palette to all of our own open pages. */
function sendThemeToTabs() {
  for (const tab of tabs.values()) sendThemeToTab(tab);
}

function textSizeZoom() {
  if (settings.textSize === 'small') return 0.92;
  if (settings.textSize === 'large') return 1.1;
  if (settings.textSize === 'xlarge') return 1.25;
  return 1;
}

function applyTextSizeToAllTabs() {
  const factor = textSizeZoom();
  for (const tab of tabs.values()) {
    try {
      if (tab.wc.isDestroyed()) continue;
      if (/^https?:/i.test(tab.url)) {
        tab.wc.setZoomFactor(factor);
        tab.contentZoomTextSize = settings.textSize;
      } else {
        tab.wc.setZoomFactor(1);
      }
    } catch (_) { /* ignore closed tabs */ }
  }
}

// ---------------------------------------------------------------------------
// Satrine Safe Browsing helpers
// ---------------------------------------------------------------------------
function tabUrlSafety(tab, url) {
  if (!/^https?:/i.test(String(url || ''))) return null;
  try {
    if (tab && tab.allowedSafetyUrls && tab.allowedSafetyUrls.has(url)) return null;
    return getSafeBrowsingLib().assessUrl(url);
  } catch (_) { return null; }
}

function setBeforeLoadSafety(tab, url, warningInfo, extra = {}) {
  tab.loading = false;
  tab.safety = { ...warningInfo, ...extra, url, stage: 'before' };
  recordActivity('safety-warning', {
    title: warningInfo.title || 'A safety warning appeared',
    detail: `${warningInfo.why || 'This address looked risky.'} ${tab.private ? '' : url}`.trim(),
    tone: 'warning',
    private: Boolean(tab.private),
    actions: [{ action: 'open-rescue', label: 'Open Satrine Rescue' }],
  });
  broadcast();
}

const PAGE_SAFETY_SCRIPT = `(() => {
  const pw = document.querySelector('input[type="password"]');
  let visible = false;
  if (pw) { try { const r = pw.getBoundingClientRect(); visible = r.width > 0 && r.height > 0; } catch (_) {} }
  return { title: document.title || '', text: document.body ? String(document.body.innerText || '').slice(0, 8000) : '', hasPasswordField: Boolean(pw && visible) };
})()`;

/** Read the title, visible text and password-field state from a tab or popup page. */
async function readPageSafetyInfo(wc, timeoutMs = 2500) {
  try {
    return await Promise.race([
      wc.executeJavaScript(PAGE_SAFETY_SCRIPT, true),
      new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch (_) { return null; }
}

async function runPageSafetyCheck(tab) {
  if (!tab || !tab.wc || tab.wc.isDestroyed()) return;
  let url = '';
  try { url = tab.wc.getURL(); } catch (_) { return; }
  if (!/^https?:/i.test(url)) return;
  if ((tab.allowedSafetyUrls && tab.allowedSafetyUrls.has(url)) || tab.safety) return;
  const serial = (tab.safetyCheckSerial || 0) + 1;
  tab.safetyCheckSerial = serial;
  const info = await readPageSafetyInfo(tab.wc);
  if (!info || tab.safetyCheckSerial !== serial || tab.wc.isDestroyed()) return;
  try { if (tab.wc.getURL() !== url) return; } catch (_) { return; }
  let warningInfo = null;
  try {
    warningInfo = getSafeBrowsingLib().assessContent({
      url, title: info.title || tab.title, text: info.text || '', hasPasswordField: Boolean(info.hasPasswordField),
    });
  } catch (_) { warningInfo = null; }
  if (warningInfo && !(tab.allowedSafetyUrls && tab.allowedSafetyUrls.has(url))) {
    tab.safety = { ...warningInfo, url, stage: 'after' };
    recordActivity('safety-warning', {
      title: warningInfo.title || 'A safety warning appeared',
      detail: `${warningInfo.why || 'This page looked risky.'} ${tab.private ? '' : url}`.trim(),
      tone: 'warning',
      private: Boolean(tab.private),
      actions: [{ action: 'open-rescue', label: 'Open Satrine Rescue' }],
    });
    broadcast();
  }
}

function cancelTabSafety(tab) {
  if (!tab || !tab.safety) return { ok: false, error: 'No safety warning is open.' };
  const info = tab.safety;
  tab.safety = null;
  try { tab.safetyCheckSerial = (tab.safetyCheckSerial || 0) + 1; } catch (_) { /* ignore */ }
  if (info.stage === 'after') {
    const nav = tab.wc.navigationHistory;
    if (nav && nav.canGoBack()) nav.goBack();
    else loadNewTab(tab);
  }
  broadcast();
  return { ok: true };
}

function allowTabSafety(tab) {
  if (!tab || !tab.safety) return { ok: false, error: 'No safety warning is open.' };
  const info = tab.safety;
  if (info.url) tab.allowedSafetyUrls.add(info.url);
  tab.safety = null;
  if (info.stage === 'before') {
    tab.pendingUrl = null;
    navigateTab(tab, info.url, { bypassSafety: true });
  } else {
    broadcast();
  }
  return { ok: true };
}

const POPUP_WEB_PREFERENCES = {
  preload: TAB_PRELOAD_FILE,
  contextIsolation: false,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  allowRunningInsecureContent: false,
  spellcheck: false,
  plugins: false,
};

function popupWindowOptions(ses, parent) {
  return {
    width: 560, height: 760, minWidth: 360, minHeight: 420,
    parent: parent && !parent.isDestroyed() ? parent : undefined,
    autoHideMenuBar: true, backgroundColor: '#1B2733', title: 'Satrine Browser',
    webPreferences: { session: ses, ...POPUP_WEB_PREFERENCES, additionalArguments: preloadIdentityArguments() },
  };
}

function popupUrlSafetyWarning(rawUrl) {
  if (!/^https?:/i.test(String(rawUrl || ''))) return null;
  try { return getSafeBrowsingLib().assessUrl(rawUrl); } catch (_) { return null; }
}

/** Show a blocked popup warning on the normal tab that started it, or in a new warned tab. */
function showPopupBlockedWarning(url, warningInfo, openerTabId, isPrivate) {
  recordActivity('popup-blocked', {
    title: 'Satrine blocked a popup',
    detail: `${warningInfo.title || 'The popup looked unsafe.'} ${isPrivate ? '' : url}`.trim(),
    tone: 'warning',
    private: Boolean(isPrivate),
    actions: [{ action: 'open-rescue', label: 'Open Satrine Rescue' }],
  });
  const opener = openerTabId ? tabs.get(openerTabId) : null;
  if (opener && !opener.wc.isDestroyed() && !opener.private) {
    setBeforeLoadSafety(opener, url, warningInfo);
    if (activeTabId !== opener.id) activateTab(opener.id);
    return;
  }
  createTab(url, { private: Boolean(isPrivate), active: true }).catch(() => {});
}

/** One window.open policy for normal tabs and child popups, so nested popups cannot skip safety checks. */
function handleWindowOpenPolicy(details, { tab = null, isPrivate = false, ses, openerTabId = null, parentWindow = win } = {}) {
  const target = details && details.url ? details.url : '';
  if (advanced && tab && advanced.popupBlocked(tab)) {
    notify('A popup was blocked by this website’s privacy settings in the Site Control Center.', 'info');
    return { action: 'deny' };
  }
  const wantsChildWindow = Boolean(details && details.disposition === 'new-window' && (normalizeTabUrl(target) || target === 'about:blank'));
  if (wantsChildWindow) {
    if (target !== 'about:blank') {
      const warningInfo = tab ? tabUrlSafety(tab, target) : popupUrlSafetyWarning(target);
      if (warningInfo) {
        if (tab) setBeforeLoadSafety(tab, target, warningInfo);
        else showPopupBlockedWarning(target, warningInfo, openerTabId, Boolean(isPrivate));
        return { action: 'deny' };
      }
    }
    let host = '';
    try { host = target !== 'about:blank' ? new URL(target).hostname : ''; } catch (_) { host = ''; }
    recordActivity('popup-opened', {
      title: 'A popup window opened',
      detail: isPrivate ? 'A popup opened from a private tab. Its data is cleared with the private session.' : (host ? `A popup window opened from ${host}.` : 'A website opened a smaller window.'),
      private: Boolean(isPrivate),
    });
    return { action: 'allow', overrideBrowserWindowOptions: popupWindowOptions(ses, parentWindow) };
  }
  if (normalizeTabUrl(target)) {
    // A Google sign-in link opened in a new tab keeps the https page it came from, so the Google
    // sign-in bar can open that page in Chrome or Edge.
    let signInStartUrl = '';
    if (isGoogleOAuthSignInUrl(target)) {
      const openerUrl = tab && tab.wc && !tab.wc.isDestroyed() ? String(tab.wc.getURL() || '') : '';
      signInStartUrl = (tab && tab.signInStartUrl)
        || (/^https:\/\//i.test(openerUrl) && !isGoogleSignInUrl(openerUrl) ? openerUrl : '');
    }
    createTab(target, { private: Boolean(isPrivate), active: true, signInStartUrl }).catch(() => {});
  }
  return { action: 'deny' };
}

function cleanThemeImageName(name) {
  const cleaned = String(name || '').replace(/[\\/\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return cleaned || 'Custom image';
}

/** True only for the local New Tab page loaded in one of our own tabs. */
function isNewTabSender(event) {
  try {
    return Boolean(isMainFrameEvent(event) && isNewTabFileUrl(event.senderFrame.url)
      && [...tabs.values()].some((tab) => tab.wc === event.sender));
  } catch (_) { return false; }
}

/** The Welcome page in one of our own tabs, or null. */
function welcomeTabForSender(event) {
  try {
    if (!isMainFrameEvent(event) || !isWelcomeUrl(event.senderFrame.url)) return null;
    return [...tabs.values()].find((tab) => !tab.wc.isDestroyed() && tab.wc === event.sender) || null;
  } catch (_) { return null; }
}

function isExternalNetworkUrl(url) {
  try {
    const u = new URL(url);
    const protocol = u.protocol.toLowerCase();
    return (protocol === 'http:' || protocol === 'https:' || protocol === 'ws:' || protocol === 'wss:') && !isLoopbackHost(u.hostname);
  } catch (_) { return false; }
}

function normalizeWebUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch (_) { /* ignore */ }
  return null;
}

/** Tab URLs may be http(s) pages or a built-in Satine, Torrents or Welcome page. */
function normalizeTabUrl(url) {
  const web = normalizeWebUrl(url);
  if (web) return web;
  try {
    const u = new URL(String(url || '').trim());
    if (u.protocol === 'satine:') return u.toString();
    if (u.protocol === 'satrine:' && u.hostname === 'torrents') return TORRENTS_URL;
    if (u.protocol === 'satrine:' && u.hostname === 'welcome') return WELCOME_URL;
  } catch (_) { /* ignore */ }
  return null;
}

/** Public Satrine brand artwork (the Satrine mark) shown on the built-in pages. */
function brandArtResponse() {
  try {
    const body = fs.readFileSync(BRAND_ART_FILE);
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'content-length': String(body.length),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (err) {
    log(`Brand artwork error: ${err.message}`);
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
  }
}

/**
 * Satine protocol handler. It builds results from the built-in index and local
 * bookmarks/history only. It never forwards the query to a public search engine.
 * It also serves the local Satrine brand artwork for the results page header.
 */
function handleSatineRequest(request) {
  try {
    const parsed = new URL(request.url);
    if (parsed.pathname === BRAND_ART_ROUTE) return brandArtResponse();
    const query = parsed.searchParams.get('q') || '';
    let engine = null;
    try { engine = getSatineEngine(); } catch (err) { log(`Satine engine error: ${err.message}`); }
    const html = getRenderSatinePage()({
      query, bookmarks, history, engine,
      category: parsed.searchParams.get('cat') || 'web',
      time: parsed.searchParams.get('time') || 'any',
      safesearch: parsed.searchParams.get('safe') !== '0',
    });
    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self' satine:; base-uri 'none'; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    log(`Satine error: ${err.message}`);
    return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>Satine error</title><body style="background:#111820;color:#f4f7fa;font-family:Segoe UI,sans-serif;padding:40px"><h1>Satine could not build this page</h1><p>Try again from the address bar, or open a new tab.</p></body></html>', {
      status: 500,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
}

/**
 * Satrine protocol handler for the built-in Torrents and Welcome pages. Only local app files
 * are served (the page HTML, its script and the Satrine brand artwork); everything else is a 404.
 */
function handleSatrineRequest(request, { allowTheme = false } = {}) {
  const notFound = () => new Response('Not found', {
    status: 404,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
  try {
    const parsed = new URL(request.url);
    if (parsed.protocol !== 'satrine:') return notFound();
    if (parsed.hostname === 'theme') {
      if (!allowTheme || parsed.pathname !== `/bg/${THEME_BACKGROUND_TOKEN}`) return notFound();
      if (!isSupportedThemeImage(settings.themeBackground) || !fs.existsSync(THEME_BACKGROUND_FILE)) return notFound();
      const body = fs.readFileSync(THEME_BACKGROUND_FILE);
      return new Response(body, {
        status: 200,
        headers: {
          'content-type': settings.themeBackground,
          'content-length': String(body.length),
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'",
          'cross-origin-resource-policy': 'same-origin',
        },
      });
    }
    const pages = {
      torrents: { html: TORRENTS_FILE, scriptFile: TORRENTS_JS_FILE, scriptPath: '/torrents.js' },
      welcome: { html: WELCOME_FILE, scriptFile: WELCOME_JS_FILE, scriptPath: '/welcome.js' },
    };
    const page = pages[parsed.hostname];
    if (!page) return notFound();
    if (parsed.pathname === BRAND_ART_ROUTE) return brandArtResponse();
    let file = null;
    let contentType = '';
    if (parsed.pathname === '/' || parsed.pathname === '/index.html') {
      file = page.html;
      contentType = 'text/html; charset=utf-8';
    } else if (parsed.pathname === page.scriptPath) {
      file = page.scriptFile;
      contentType = 'text/javascript; charset=utf-8';
    } else {
      return notFound();
    }
    const body = fs.readFileSync(file, 'utf8');
    const headers = {
      'content-type': contentType,
      'x-content-type-options': 'nosniff',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    };
    if (contentType.startsWith('text/html')) {
      headers['content-security-policy'] = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    }
    return new Response(body, { status: 200, headers });
  } catch (err) {
    log(`Satrine protocol error: ${err.message}`);
    return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>Satrine page error</title><body style="background:#111820;color:#f4f7fa;font-family:Segoe UI,sans-serif;padding:40px"><h1>Satrine could not load this page</h1><p>Restart Satrine and try again.</p></body></html>', {
      status: 500,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    });
  }
}

function activeRoute() {
  if (settings.torEnabled) return 'tor';
  if (settings.vpnEnabled) return 'vpn';
  return 'direct';
}

function activeRouteReady() {
  const route = activeRoute();
  if (route === 'tor') return torReady;
  if (route === 'vpn') return vpnReady;
  return true;
}

function routeBlocksUrl(url) {
  return activeRoute() !== 'direct' && !activeRouteReady() && isExternalNetworkUrl(url);
}

function routeHoldMessage() {
  return activeRoute() === 'vpn'
    ? 'Free VPN is still connecting. Satrine is holding this page until the VPN is ready.'
    : 'Tor is still connecting. Satrine is holding this page until the shield is ready.';
}

function proxyConfigForPort(port) {
  return {
    mode: 'fixed_servers',
    proxyRules: `socks5://127.0.0.1:${port}`,
    proxyBypassRules: 'localhost;127.0.0.1;[::1]',
  };
}

function blockedProxyConfig() {
  return {
    mode: 'fixed_servers',
    proxyRules: `socks5://127.0.0.1:${BLOCKED_PROXY_PORT}`,
    proxyBypassRules: 'localhost;127.0.0.1;[::1]',
  };
}

function proxyConfigForRoute() {
  const route = activeRoute();
  if (route === 'tor') return torReady ? proxyConfigForPort(TOR_PORT) : blockedProxyConfig();
  if (route === 'vpn') return vpnReady ? proxyConfigForPort(VPN_PORT) : blockedProxyConfig();
  return { mode: 'direct' };
}

function proxySessions() {
  return [normalSession, aiSession, privateSession, bookmarkIconSession, ...(advanced ? advanced.sessions() : [])].filter(Boolean);
}

// Serialize every proxy change. The target config is read when the job runs, so an older
// transition can never finish last and leave a session on the wrong route.
function applyProxy() {
  const job = async () => {
    const config = proxyConfigForRoute();
    for (const ses of proxySessions()) {
      try { await ses.setProxy(config); } catch (err) { log(`setProxy failed: ${err.message}`); }
    }
    // A switch to Direct, or a route that just became ready, releases tabs that were held waiting.
    // A navigation problem must never reject the proxy change itself.
    try { flushPendingNavigations(); } catch (err) { log(`pending navigation flush error: ${err.message}`); }
    // Bookmark icons wait for the route (Tor or Free VPN) before they contact any website.
    try { scheduleBookmarkIcons(600); } catch (_) { /* ignore */ }
  };
  proxyApplyChain = proxyApplyChain.then(job, job);
  return proxyApplyChain;
}

// ---------------------------------------------------------------------------
// Request protection: kill switch, HTTPS-only, tracking removal, tracker blocking
// ---------------------------------------------------------------------------
/** Current page address of the tab or popup that owns a request, or an empty string. */
function requestPageUrl(details) {
  try {
    const id = Number(details && details.webContentsId);
    if (!Number.isInteger(id) || id <= 0) return '';
    const wc = webContents.fromId(id);
    if (!wc || wc.isDestroyed()) return '';
    return typeof wc.getURL === 'function' ? String(wc.getURL() || '') : '';
  } catch (_) { return ''; }
}

function onBeforeRequest(details, callback) {
  try {
    const rawUrl = details.url;
    if (!/^(https?|wss?):/i.test(rawUrl)) return callback({});
    let u;
    try { u = new URL(rawUrl); } catch (_) { return callback({}); }
    if (isLoopbackHost(u.hostname)) {
      if (advanced) { const loopDecision = advanced.trackerDecision(details); if (loopDecision) advanced.noteTrackerVerdict(details, loopDecision); }
      return callback({});
    }

    // Kill switch: no external HTTP(S) or WebSocket request leaves the browser while the
    // active privacy route is not ready. The session also points at a closed local proxy port.
    if (routeBlocksUrl(rawUrl)) return callback({ cancel: true });
    if (!/^https?:/i.test(rawUrl)) return callback({});

    const trackerDecision = advanced ? advanced.trackerDecision(details) : null;
    if (advanced && trackerDecision) advanced.noteTrackerVerdict(details, trackerDecision);
    const trackerBlocked = trackerDecision ? Boolean(trackerDecision.block) : (settings.blockTrackers && isTrackerUrl(rawUrl));
    if (trackerBlocked) {
      stats.trackersBlocked += 1;
      return callback({ cancel: true });
    }

    // Ad blocking: the free EasyList, EasyPrivacy and uBlock Origin lists cancel ad and
    // tracking requests before they leave the browser. Yahoo Mail is left out of ad blocking
    // because its filter rules hide the message view (Yahoo's help page says ad blockers can
    // hide messages in Yahoo Mail). The owning tab or popup address is checked too, because
    // requests from a message frame can have no Yahoo Mail referrer. Google's sign-in pages
    // are left out of ad blocking too, so the sign-in page loads exactly as in Chrome (the
    // filter lists cancel its generate_204 network check, which Google's sign-in script uses).
    if (adblocker && settings.blockAds !== false) {
      const skipAdblock = isGoogleSignInUrl(rawUrl) || getAdblockerLib().shouldSkipAdblock(rawUrl, details.referrer, requestPageUrl(details));
      const adMatch = skipAdblock ? null : adblocker.matchDetails(details);
      if (adMatch) {
        stats.adsBlocked += 1;
        return callback({ cancel: true });
      }
    }

    if (details.resourceType === 'mainFrame') {
      const httpsOverride = advanced ? advanced.httpsOnlyOverride(String(u.hostname || '').toLowerCase()) : null;
      const httpsOn = httpsOverride === null ? Boolean(settings.httpsOnly) : httpsOverride;
      if (httpsOn && u.protocol === 'http:' && !isOnionHost(u.hostname)) {
        stats.httpsUpgrades += 1;
        return callback({ redirectURL: `https://${u.host}${u.pathname}${u.search}${u.hash}` });
      }
      if (settings.stripParams) {
        const cleaned = stripTrackingParams(rawUrl);
        if (cleaned && cleaned !== rawUrl) {
          stats.paramsStripped += 1;
          return callback({ redirectURL: cleaned });
        }
      }
    }
    return callback({});
  } catch (err) {
    log(`request handler error: ${err.message}`);
    if (details && routeBlocksUrl(details.url)) return callback({ cancel: true });
    return callback({});
  }
}

function requestHeaderValue(headers, name) {
  const lower = String(name || '').toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return String(headers[key] == null ? '' : headers[key]);
  }
  return '';
}

function setRequestHeader(headers, name, value) {
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name.toLowerCase()) delete headers[key];
  }
  headers[name] = value;
}

// Match the UA Client Hints a current desktop Chrome sends (GREASE brand, version and order
// from lib/user-agent.js). Chrome sends the low-entropy hints on every HTTPS request and the
// high-entropy hints only when the site asked for them with an Accept-CH response header.
// Sites that check browser brands reject hints that do not match the Chrome version in the
// User-Agent string.
function chromeClientHintHeaders(url, acceptedHints) {
  if (!/^https:/i.test(String(url || ''))) return null;
  let requested = [];
  try {
    const set = acceptedHints && acceptedHints.size ? acceptedHints.get(new URL(String(url)).origin) : null;
    if (set) requested = [...set];
  } catch (_) { /* ignore */ }
  return chromeHintHeaders(CHROME_FULL_VERSION, requested);
}

const MAX_ACCEPT_CH_ORIGINS = 500;

/** Remember which Sec-CH-UA-* hints a site asked for with Accept-CH (HTTPS responses only). */
function onHeadersReceived(details, callback, acceptedHints) {
  try {
    if (acceptedHints && /^https:/i.test(String(details.url || ''))) {
      const responseHeaders = details.responseHeaders || {};
      let acceptCh = '';
      for (const key of Object.keys(responseHeaders)) {
        if (key.toLowerCase() !== 'accept-ch') continue;
        const value = responseHeaders[key];
        acceptCh = Array.isArray(value) ? value.join(',') : String(value || '');
        break;
      }
      const tokens = acceptCh.split(',').map((item) => item.trim().toLowerCase())
        .filter((item) => item.startsWith('sec-ch-ua-'));
      if (tokens.length) {
        const origin = new URL(String(details.url)).origin;
        if (!acceptedHints.has(origin) && acceptedHints.size >= MAX_ACCEPT_CH_ORIGINS) {
          acceptedHints.delete(acceptedHints.keys().next().value);
        }
        acceptedHints.set(origin, new Set(tokens));
      }
    }
  } catch (_) { /* ignore */ }
  callback({});
}

function onBeforeSendHeaders(details, callback, acceptedHints) {
  const headers = { ...details.requestHeaders };
  try {
    // Keep the full Referer on same-origin requests and send only the origin to other
    // sites. This matches Chrome's default referrer policy and prevents login and
    // video servers from refusing requests because the Referer header is missing.
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() !== 'referer') continue;
      const next = policyReferer(headers[key], details.url);
      if (next) headers[key] = next;
      else delete headers[key];
    }
    const signInUrl = isGoogleSignInUrl(details.url);
    // Requests from a tab or popup that is on a Google sign-in page keep Electron's identity
    // (their User-Agent header carries the Electron token), so hints never mix the two
    // identities inside one page.
    const electronRequest = signInUrl || / Electron\//i.test(requestHeaderValue(headers, 'user-agent'));
    if (electronRequest) {
      // Google's sign-in pages get Electron's own user agent and Chromium's native client
      // hints. No Chrome-only hints, Do Not Track or Global Privacy Control headers are added.
      if (signInUrl) {
        const ua = electronUserAgent();
        if (ua) setRequestHeader(headers, 'User-Agent', ua);
      }
    } else {
      // Every top-level page outside Google's sign-in hosts is desktop Chrome, even when a
      // redirect leaves a sign-in page.
      if (details.resourceType === 'mainFrame') setRequestHeader(headers, 'User-Agent', USER_AGENT);
      const hints = chromeClientHintHeaders(details.url, acceptedHints);
      if (hints) {
        for (const key of Object.keys(headers)) {
          if (key.toLowerCase().startsWith('sec-ch-ua')) delete headers[key];
        }
        Object.assign(headers, hints);
      }
      headers.DNT = '1';
      headers['Sec-GPC'] = '1';
    }
  } catch (_) { /* ignore */ }
  if (advanced) advanced.onBeforeSendHeaders(details, headers);
  callback({ requestHeaders: headers });
}

// ---------------------------------------------------------------------------
// Ad blocking: filter list refresh and page reload helpers
// ---------------------------------------------------------------------------
const ADBLOCK_UPDATE_CHECK_MS = 6 * 60 * 60 * 1000;
let adblockRefreshBusy = false;
let adblockUpdateTimer = null;

async function adblockFetchText(url) {
  const res = await normalSession.fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function refreshAdblockLists(reason = 'schedule') {
  if (!adblocker || adblockRefreshBusy || !normalSession || settings.blockAds === false) return Promise.resolve(null);
  if (activeRoute() !== 'direct' && !activeRouteReady()) {
    log(`Ad blocking filter list update skipped (${reason}): the privacy route is not ready yet.`);
    return Promise.resolve({ ok: false, error: 'The privacy route is not ready yet.' });
  }
  adblockRefreshBusy = true;
  return adblocker.refresh(adblockFetchText)
    .then((out) => {
      if (out && out.ok && out.updated) log(`Ad blocking filter lists updated (${String(out.version).slice(0, 12)}).`);
      else if (out && !out.ok) log(`Ad blocking filter list update skipped (${reason}): ${out.error}`);
      return out;
    })
    .catch((err) => { log(`Ad blocking filter list update error: ${err.message}`); return { ok: false, error: err.message }; })
    .finally(() => { adblockRefreshBusy = false; });
}

function tickAdblockListUpdate() {
  try {
    if (adblocker && settings.blockAds !== false && normalSession && adblocker.shouldRefresh()) refreshAdblockLists('schedule');
  } catch (err) { log(`Ad blocking list check error: ${err.message}`); }
}

function startAdblockListUpdates() {
  if (adblockUpdateTimer) return;
  adblockUpdateTimer = setInterval(tickAdblockListUpdate, ADBLOCK_UPDATE_CHECK_MS);
  setTimeout(tickAdblockListUpdate, 25000);
}

// Reload open web pages when the Ad blocking switch changes, so ad spaces hide or return at once.
function reloadWebTabsForAdblockChange() {
  let count = 0;
  for (const tab of tabs.values()) {
    try {
      if (!tab || !tab.wc || tab.wc.isDestroyed() || tab.newTab || tab.error) continue;
      const current = typeof tab.wc.getURL === 'function' ? tab.wc.getURL() : tab.url;
      if (/^https?:/i.test(String(current || ''))) { tab.wc.reload(); count += 1; }
    } catch (_) { /* ignore closed tabs */ }
  }
  return count;
}

function setupPrivacySession(ses, label, opts = {}) {
  ses.setUserAgent(USER_AGENT, 'en-US,en');
  if (adblocker) {
    try {
      // Ghostery's sandboxed preload hides ad spaces and runs page scriptlets for this session.
      ses.registerPreloadScript({ type: 'frame', filePath: getAdblockerLib().PRELOAD_PATH });
    } catch (err) {
      log(`Ad blocking preload setup error: ${err.message}`);
    }
  }
  try {
    ses.protocol.handle(SATINE_SCHEME, (request) => handleSatineRequest(request));
  } catch (err) {
    log(`Satine protocol setup error: ${err.message}`);
  }
  try {
    // Only the normal session may load the uploaded theme image (for the New Tab page).
    // Private tabs never receive the token or the image.
    ses.protocol.handle(SATRINE_SCHEME, (request) => handleSatrineRequest(request, { allowTheme: label === 'normal' }));
  } catch (err) {
    log(`Satrine protocol setup error: ${err.message}`);
  }
  // Client hints a site asked for with Accept-CH, per origin, for this session only.
  const acceptedHints = new Map();
  ses.webRequest.onBeforeRequest((details, callback) => onBeforeRequest(details, callback));
  ses.webRequest.onBeforeSendHeaders((details, callback) => onBeforeSendHeaders(details, callback, acceptedHints));
  ses.webRequest.onHeadersReceived((details, callback) => onHeadersReceived(details, callback, acceptedHints));
  ses.webRequest.onCompleted((details) => { if (advanced) advanced.onRequestCompleted(details); });
  ses.webRequest.onErrorOccurred((details) => { if (advanced) advanced.onRequestError(details); });
  ses.webRequest.onBeforeRedirect((details) => { if (advanced) advanced.onRequestRedirect(details); });

  // Permission Guardian: a sensitive request (camera, microphone, location, notifications, clipboard,
  // screen sharing, music devices) is denied unless the user allowed that exact website and
  // permission in Permission Guardian. Private tabs always deny and never keep rules.
  const sessionOrigin = (wc, requestingOrigin) => {
    if (requestingOrigin) {
      try { const u = new URL(String(requestingOrigin)); if (/^https?:$/i.test(u.protocol)) return u.hostname.toLowerCase(); } catch (_) { /* use the page address */ }
    }
    try { const u = new URL(wc && typeof wc.getURL === 'function' ? wc.getURL() : ''); if (/^https?:$/i.test(u.protocol)) return u.hostname.toLowerCase(); } catch (_) { return ''; }
    return '';
  };
  const decidePermission = (wc, permission, details, requestingOrigin) => {
    if (permission === 'fullscreen') return true;
    if (advanced) return advanced.decidePermission(wc, permission, details || {}, requestingOrigin, { label, container: opts.container || null });
    const keys = getCompanionLib().permissionKeys(permission, details || {});
    if (!keys.length || label !== 'normal') return false;
    const origin = sessionOrigin(wc, requestingOrigin);
    if (!origin) return false;
    return getCompanionLib().permissionAllowed(permissionStore, origin, keys);
  };
  ses.setPermissionRequestHandler((wc, permission, callback, details) => {
    const allowed = decidePermission(wc, permission, details || {}, '');
    callback(allowed);
    if (allowed || permission === 'fullscreen') return;
    try {
      const lib = getCompanionLib();
      let origin = '';
      try { const u = new URL(wc.getURL()); if (/^https?:$/i.test(u.protocol)) origin = u.hostname; } catch (_) { origin = ''; }
      const host = lib.originOf(origin);
      const keys = lib.permissionKeys(permission, details || {});
      const key = `${label}|${host}|${permission}`;
      const now = Date.now();
      if (label === 'normal' && host && keys.length) {
        let changed = false;
        for (const item of keys) {
          const before = JSON.stringify(permissionStore);
          permissionStore = lib.recordPermissionRequest(permissionStore, host, item, now);
          if (JSON.stringify(permissionStore) !== before) changed = true;
        }
        if (changed) savePermissionStore();
      }
      if (!permissionLogCache.has(key) || now - permissionLogCache.get(key) > 60000) {
        permissionLogCache.set(key, now);
        const names = { media: 'camera or microphone', geolocation: 'location', notifications: 'notifications', midi: 'MIDI', midiSysex: 'MIDI', 'clipboard-read': 'clipboard reading', clipboardRead: 'clipboard reading', 'display-capture': 'screen capture', displayCapture: 'screen capture' };
        const permNames = keys.map((k) => (lib.PERMISSION_KINDS.find((p) => p.key === k) || {}).label || k).join(' and ');
        recordActivity('permission-denied', {
          title: `A website asked for ${names[permission] || permNames || permission}`,
          detail: label === 'private' ? 'Satrine blocked the request in a private tab. Private tabs always block camera, microphone, location and notifications.' : `${origin || 'A website'} asked for permission. Satrine blocked it. Open Permission Guardian in the Companion menu to allow it for this website.`,
          private: label === 'private',
          actions: label === 'private' ? [{ action: 'open-help', label: 'Why is this blocked?' }] : [{ action: 'open-permissions', label: 'Open Permission Guardian' }, { action: 'open-help', label: 'Why is this blocked?' }],
        });
        if (label === 'normal' && host) sendCommand('permission-request', { origin: host, permission: permNames || permission });
      }
    } catch (_) { /* never block a permission callback */ }
  });
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => decidePermission(wc, permission, details || {}, requestingOrigin));
  try { ses.setDisplayMediaRequestHandler((_request, callback) => callback(null)); } catch (_) { /* optional on older Electron */ }

  ses.on('will-download', (_event, item, wc) => { if (advanced && advanced.onWillDownload(item, ses, label, wc)) return; registerDownload(item, ses, label); });
}

function setupAiSession(ses) {
  ses.setUserAgent(USER_AGENT, 'en-US,en');
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (routeBlocksUrl(details.url)) return callback({ cancel: true });
    return callback({});
  });
}

async function getPrivateSession() {
  if (privateSession) { await privateSessionReady; return privateSession; }
  const ses = session.fromPartition(`satrine-private-${++privateEpoch}`, { cache: false });
  setupPrivacySession(ses, 'private');
  privateSession = ses;
  // A second private tab made while the proxy is still being applied must wait for it too.
  privateSessionReady = applyProxy();
  await privateSessionReady;
  return ses;
}

async function clearPrivateSession(ses) {
  if (!ses) return;
  try { await ses.clearStorageData(); } catch (_) { /* ignore */ }
  try { await ses.clearCache(); } catch (_) { /* ignore */ }
  try { await ses.clearAuthCache(); } catch (_) { /* ignore */ }
  try { await ses.setProxy({ mode: 'direct' }); } catch (_) { /* ignore */ }
}

/** Close every popup (including nested ones) that uses a private session before it is cleared. */
function closePrivatePopups(ses) {
  if (!ses) return Promise.resolve();
  const waits = [];
  for (const w of BrowserWindow.getAllWindows()) {
    if (w === win || w.isDestroyed()) continue;
    let usesSession = false;
    try { usesSession = Boolean(w.webContents && !w.webContents.isDestroyed() && w.webContents.session === ses); } catch (_) { usesSession = false; }
    if (!usesSession) continue;
    waits.push(new Promise((resolve) => {
      let settled = false;
      let timer = null;
      const done = () => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve();
      };
      timer = setTimeout(done, 1000);
      w.once('closed', done);
      try { w.destroy(); } catch (_) { done(); }
    }));
  }
  return Promise.all(waits);
}

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------
function effectiveDownloadDir() {
  return settings.downloadDir ? path.resolve(settings.downloadDir) : DOWNLOAD_DIR;
}

function effectiveTorrentDir() {
  return settings.torrentSaveDir ? path.resolve(settings.torrentSaveDir) : TORRENT_DIR;
}

function ensureFolder(dir) {
  const resolved = path.resolve(String(dir || ''));
  fs.mkdirSync(resolved, { recursive: true });
  if (!fs.statSync(resolved).isDirectory()) throw new Error('That save location is not a folder.');
  return resolved;
}

function safeFileName(filename) {
  return path.basename(String(filename || 'download.bin')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'download.bin';
}

function uniqueDownloadPath(filename, dir = effectiveDownloadDir()) {
  const safe = safeFileName(filename);
  ensureFolder(dir);
  let candidate = path.join(dir, safe);
  const ext = path.extname(safe);
  const stem = safe.slice(0, safe.length - ext.length);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${stem} (${n})${ext}`);
    n += 1;
  }
  return candidate;
}

// Remove a cancelled download file. Chromium can hold the file open for a few milliseconds after
// cancel, so try a few times with a short wait until the file is really gone.
// Remove a cancelled download file and its .crdownload part. Returns true when a file was found
// or could not be removed yet, so the caller keeps watching.
function sweepDownloadFiles(file) {
  if (!file) return false;
  let touched = false;
  for (const target of [file, `${file}.crdownload`]) {
    try {
      if (fs.existsSync(target)) {
        touched = true;
        fs.rmSync(target, { force: true, maxRetries: 3, retryDelay: 30 });
      }
      if (fs.existsSync(target)) touched = true;
    } catch (_) { touched = true; }
  }
  return touched;
}

// Chromium can rename or delete its temporary download file shortly after the done event fires.
// For a cancelled download, remove the file and wait for a short quiet period before the cancelled
// state is shown, so no view ever reports "cancelled" while the file is still on disk.
async function settleCancelledDownload(record, finish) {
  const started = Date.now();
  let quiet = 0;
  while (Date.now() - started < 2500 && quiet < 8) {
    quiet = sweepDownloadFiles(record.path) ? 0 : quiet + 1;
    if (quiet < 8) await new Promise((resolve) => setTimeout(resolve, 35));
  }
  sweepDownloadFiles(record.path);
  finish();
}

function setDownloadFolder(dir) {
  const resolved = ensureFolder(dir);
  settings.downloadDir = resolved;
  settingsStore.set(settings);
  broadcast();
  return resolved;
}

function setTorrentFolder(dir) {
  const resolved = ensureFolder(dir);
  settings.torrentSaveDir = resolved;
  settingsStore.set(settings);
  if (torrentManager) torrentManager.setDownloadDir(resolved);
  broadcast();
  sendTorrentStateToTabs();
  return resolved;
}

function registerDownload(item, ses, label) {
  const id = `dl-${++downloadSeq}-${crypto.randomUUID().slice(0, 6)}`;
  const record = {
    id,
    filename: item.getFilename(),
    url: String(item.getURL() || ''),
    category: getAssistLib().downloadCategory(item.getFilename()),
    path: '',
    totalBytes: item.getTotalBytes(),
    receivedBytes: 0,
    state: 'progressing',
    private: label === 'private',
    safety: null,
    startedAt: Date.now(),
  };
  try {
    const check = getSafeBrowsingLib().assessDownload({ url: item.getURL(), filename: record.filename });
    if (check.risky) {
      record.safety = { level: check.level, reason: check.reason, advice: check.advice, host: check.host };
    }
  } catch (_) { /* a safety check must never stop the download list */ }
  const targetDir = effectiveDownloadDir();
  try {
    if (settings.askDownloadLocation) {
      // Do not set a save path: Electron opens the Windows Save As dialog at this folder.
      ensureFolder(targetDir);
      if (typeof item.setSaveDialogOptions === 'function') {
        item.setSaveDialogOptions({
          title: `Save ${record.filename}`,
          defaultPath: path.join(targetDir, safeFileName(record.filename)),
        });
      }
    } else {
      item.setSavePath(uniqueDownloadPath(record.filename, targetDir));
    }
  } catch (_) { /* Electron falls back to its own dialog */ }
  record.path = item.getSavePath();
  downloads.unshift(record);
  downloads = downloads.slice(0, 100);
  log(`download started: ${record.filename}`);
  recordActivity('download', {
    title: `Download started: ${record.filename}`,
    detail: record.private ? 'A download started in a private tab.' : getAssistLib().friendlyDownload(record),
    private: Boolean(record.private),
    actions: [{ action: 'open-downloads', label: 'Open Downloads' }],
  });
  broadcast();

  if (record.safety) {
    recordActivity('safety-warning', {
      title: 'Satrine stopped a risky download',
      detail: `${record.filename}: ${record.safety.reason}`,
      tone: 'warning',
      private: Boolean(record.private),
      actions: [{ action: 'open-downloads', label: 'Open Downloads' }],
    });
    // Hold a risky download until the user reads a plain-language warning and chooses.
    try { item.pause(); } catch (_) { /* ignore */ }
    setTimeout(async () => {
      let choice = 0;
      try {
        const res = await dialog.showMessageBox(win, {
          type: 'warning',
          title: 'Check this download',
          message: `This download could harm your computer: ${record.filename}`,
          detail: `${record.safety.reason}\n\n${record.safety.advice.join(' ')}\n\nFrom: ${record.safety.host || 'unknown website'}`,
          buttons: ['Cancel download', 'Keep downloading'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        choice = res.response;
      } catch (_) { choice = 0; }
      if (choice === 1) {
        try { item.resume(); } catch (_) { /* ignore */ }
      } else {
        // Ask Chromium to cancel. Do not mark the record as cancelled here: the done handler sets
        // the state, removes the partial file and only then broadcasts, so no view ever reports
        // "cancelled" while the file is still on disk.
        try {
          item.cancel();
        } catch (_) {
          record.state = 'cancelled';
          sweepDownloadFiles(record.path);
          notify(`Download canceled for your safety: ${record.filename}`, 'info');
          broadcast();
        }
      }
    }, 0);
  }

  item.on('updated', (_event, state) => {
    record.receivedBytes = item.getReceivedBytes();
    record.totalBytes = item.getTotalBytes();
    const currentPath = item.getSavePath();
    if (currentPath) record.path = currentPath;
    if (state === 'interrupted') record.state = 'interrupted';
    else if (state === 'progressing' && record.state === 'interrupted') record.state = 'progressing';
    broadcast();
  });
  item.once('done', (_event, state) => {
    record.path = item.getSavePath() || record.path;
    record.receivedBytes = item.getReceivedBytes();
    record.finishedAt = Date.now();
    const finish = () => {
      record.state = state === 'completed' ? 'completed' : state;
      log(`download ${record.state}: ${record.filename}`);
      recordActivity('download', {
        title: record.state === 'completed' ? `Download finished: ${record.filename}` : `Download ${record.state}: ${record.filename}`,
        detail: getAssistLib().friendlyDownload(record),
        tone: record.state === 'completed' ? 'success' : 'warning',
        private: Boolean(record.private),
        actions: [{ action: 'open-downloads', label: 'Open Downloads' }],
      });
      if (record.state === 'completed') notify(`Download complete: ${record.filename}`, 'success');
      else notify(`Download ${record.state}: ${record.filename}`, 'warning');
      broadcast();
    };
    // A cancelled download must leave no partial file behind, especially dangerous program types.
    if (state === 'cancelled') {
      settleCancelledDownload(record, finish).catch(finish);
      return;
    }
    finish();
  });
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function publicTab(tab) {
  return {
    id: tab.id,
    title: tab.customName || (tab.hibernated ? (tab.hibernatedTitle || tab.title) : tab.title),
    url: tab.hibernated ? (tab.hibernatedUrl || tab.url) : tab.url,
    loading: tab.loading,
    canGoBack: tab.canGoBack,
    canGoForward: tab.canGoForward,
    private: tab.private,
    newTab: tab.newTab,
    error: tab.error,
    safety: tab.safety || null,
    pendingUrl: tab.pendingUrl,
    googleSignInBar: googleSignInBarForTab(tab),
    pinned: Boolean(tab.pinned),
    groupId: tab.groupId || null,
    createdAt: tab.createdAt,
    containerId: tab.containerId || null,
    tabColor: tab.tabColor || '',
    customName: tab.customName || '',
    hibernated: Boolean(tab.hibernated),
  };
}

function snapshot({ lean = false } = {}) {
  const data = {
    settings,
    tabs: [...tabs.values()].map(publicTab),
    tabGroups: tabGroups.map((group) => ({ id: group.id, name: group.name, color: group.color })),
    activeTabId,
    sideBySide: sideBySide.snapshot(),
    tor: {
      enabled: Boolean(settings.torEnabled),
      status: torManager ? torManager.status : 'stopped',
      progress: torManager ? torManager.progress : 0,
      message: torManager ? torManager.message : '',
      version: TOR_VERSION,
      port: TOR_PORT,
    },
    vpn: {
      enabled: Boolean(settings.vpnEnabled),
      active: activeRoute() === 'vpn',
      waitingForTor: Boolean(settings.torEnabled && settings.vpnEnabled),
      status: vpnManager ? vpnManager.status : 'stopped',
      message: vpnManager ? vpnManager.message : '',
      transport: vpnManager ? vpnManager.transport : '',
      version: USQUE_VERSION,
      port: VPN_PORT,
      provider: 'Cloudflare WARP',
    },
    downloads: downloads.map((d) => ({
      ...d,
      category: d.category || getAssistLib().downloadCategory(d.filename),
      friendly: getAssistLib().friendlyDownload(d),
    })),
    stats: { ...stats },
    info: {
      appVersion: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      tor: TOR_VERSION,
      vpn: USQUE_VERSION,
      searchEngine: getSearchEngine(settings.searchEngine, customSearch()).name,
      searchEngineId: settings.searchEngine,
      searchEngines: [
        ...SEARCH_ENGINES.map((engine) => ({ id: engine.id, name: engine.name, builtIn: engine.builtIn, host: engine.host, description: engine.description })),
        ...(() => { const own = cleanCustomSearch(customSearch()); return [own ? { id: CUSTOM_SEARCH_ENGINE, name: own.name, builtIn: false, host: own.host, description: `Your own search site (${own.host}). Queries go to ${own.host} through your current Tor or VPN route.` } : { id: CUSTOM_SEARCH_ENGINE, name: 'Custom search', builtIn: false, host: '', description: 'Your own search site. Set a custom search name and an https address with %s in Settings > Search Engine.' }]; })(),
      ],
      satineSearchUrl: SATINE_SEARCH_URL,
      theme: themePayload(),
      portable: Boolean(PORTABLE_ROOT),
      downloadDir: effectiveDownloadDir(),
      torrentDir: effectiveTorrentDir(),
    },
    defaultBrowser: {
      supported: defaultBrowser.supported,
      checked: defaultBrowser.checked,
      isDefault: defaultBrowser.isDefault,
    },
    lastSession: lastSessionSummary(previousSession),
    updates: updatePayload(),
    assist: {
      sharing: Boolean(assistState.share && assistState.share.helperName),
      helperName: assistState.share ? assistState.share.helperName : '',
    },
    activityLog: activityLog.slice(0, 25),
    undo: undoPayload(),
    experience: {
      zoomInCount: Number(experienceStats.zoomInCount) || 0,
      easyModeSwitches: Number(experienceStats.easyModeSwitches) || 0,
      learningOn: settings.experienceLearning !== false,
      suggestions: currentExperienceSuggestions(),
    },
    voice: {
      enabled: Boolean(settings.voiceEnabled),
      permissionGranted: Boolean(settings.voicePermissionGranted),
      listening: Boolean(voiceState.listening),
    },
  };
  // Static Companion content (lessons, default Family & Friends links, permission names) travels once.
  if (!lean) data.companion = getCompanionLib().clientInfo();
  // Bookmarks, their website icons and history are large. Send them only when they changed
  // (or on a full state request).
  if (!lean || lastSentCollections.bookmarks !== bookmarksRev) data.bookmarks = bookmarks;
  if (!lean || lastSentCollections.icons !== iconsRev) data.bookmarkIcons = bookmarkIconsPayload();
  if (!lean || lastSentCollections.history !== historyRev) data.history = history;
  return data;
}

function sendStateNow() {
  if (!win || win.isDestroyed()) return;
  const payload = snapshot({ lean: true });
  lastSentCollections.bookmarks = bookmarksRev;
  lastSentCollections.icons = iconsRev;
  lastSentCollections.history = historyRev;
  win.webContents.send('state:changed', payload);
  try { syncTabMenu(); } catch (_) { /* ignore */ }
  scheduleNewtabDashboard();
}

// Coalesce bursts of page events (start, navigate, title, finish) into at most one UI update per 32 ms.
function broadcast() {
  if (!win || win.isDestroyed()) return;
  const now = Date.now();
  const minGap = 32;
  const elapsed = now - lastBroadcastAt;
  if (elapsed >= minGap) {
    if (broadcastTimer) { clearTimeout(broadcastTimer); broadcastTimer = null; }
    broadcastQueued = false;
    lastBroadcastAt = now;
    sendStateNow();
    return;
  }
  broadcastQueued = true;
  if (!broadcastTimer) {
    broadcastTimer = setTimeout(() => {
      broadcastTimer = null;
      if (!broadcastQueued) return;
      broadcastQueued = false;
      lastBroadcastAt = Date.now();
      sendStateNow();
    }, minGap - elapsed);
  }
}

// Escape leaves full screen: an HTML5 video leaves its own full screen first (the page handles that),
// and a full-screen window returns to the standard window size.
function handleFullscreenEscape(_event, input) {
  try {
    if (!win || win.isDestroyed() || !win.isFullScreen()) return;
    if (!input || input.type !== 'keyDown') return;
    const key = String(input.key || '');
    const code = String(input.code || '');
    if (key !== 'Escape' && key !== 'Esc' && code !== 'Escape') return;
    if (htmlFullscreenTab()) return;
    win.setFullScreen(false);
  } catch (err) {
    log(`full screen escape error: ${err.message}`);
  }
}

/** The tab in HTML5 full screen (for example a video player's own full-screen button), or null. */
function htmlFullscreenTab() {
  for (const tab of tabs.values()) {
    if (tab && tab.htmlFullscreen && tab.wc && !tab.wc.isDestroyed()) return tab;
  }
  return null;
}

/**
 * A page in HTML5 full screen fills the whole window, over the title bar and the Satrine toolbar,
 * until it leaves full screen; leaving full screen re-applies the split, MultiView or normal layout.
 */
function applyHtmlFullscreenLayout(tab) {
  const bounds = win.getContentBounds();
  const visible = !contentLayout.overlay && bounds.width > 2 && bounds.height > 2;
  for (const item of tabs.values()) {
    try {
      if (!item.view || !item.wc || item.wc.isDestroyed()) continue;
      if (visible && item.id === tab.id) {
        item.view.setBounds({ x: 0, y: 0, width: Math.round(bounds.width), height: Math.round(bounds.height) });
        item.view.setVisible(true);
      } else {
        item.view.setVisible(false);
      }
    } catch (err) {
      log(`full screen layout error: ${err.message}`);
    }
  }
}

function applyLayout() {
  if (!win || win.isDestroyed()) return;
  // A page in HTML5 full screen fills the whole window, over the title bar and the Satrine toolbar,
  // in a single tab, a Side By Side pane and a MultiView pane; the split and MultiView states stay.
  const fullTab = htmlFullscreenTab();
  if (fullTab) { applyHtmlFullscreenLayout(fullTab); return; }
  if (sideBySide.applyBounds()) return;
  if (advanced) { advanced.applyLayout(); return; }
  for (const tab of tabs.values()) {
    const visible = tab.id === activeTabId && !contentLayout.overlay
      && contentLayout.width > 2 && contentLayout.height > 2;
    try {
      if (visible) {
        tab.view.setBounds({
          x: Math.round(contentLayout.x),
          y: Math.round(contentLayout.y),
          width: Math.round(contentLayout.width),
          height: Math.round(contentLayout.height),
        });
      }
      tab.view.setVisible(visible);
    } catch (err) {
      log(`layout error: ${err.message}`);
    }
  }
}

function refreshNavState(tab) {
  try {
    const nav = tab.wc.navigationHistory;
    if (nav) {
      tab.canGoBack = nav.canGoBack();
      tab.canGoForward = nav.canGoForward();
    }
  } catch (_) { /* keep previous values */ }
}

function activateTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  // Switching to a tab that is not part of Side By Side ends the split.
  sideBySide.onTabActivated(id);
  activeTabId = id;
  tab.lastActiveAt = Date.now();
  if (advanced) advanced.onTabActivated(tab);
  applyLayout();
  // Switching tabs re-sends the saved theme, so the chosen colors never fall back to older ones.
  sendThemeToTab(tab);
  broadcast();
}

// ---------------------------------------------------------------------------
// Tab sleep (Phase 1): background tabs unused for 1 hour go to sleep and free memory.
// The sleep and wake code is the Advanced Mode hibernation code, so both paths behave the same.
// ---------------------------------------------------------------------------
let tabSleepTimer = null;

function startTabSleepTimer() {
  if (tabSleepTimer) clearInterval(tabSleepTimer);
  tabSleepTimer = setInterval(() => runTabSleepSweep(), 30000);
}

function runTabSleepSweep(now = Date.now()) {
  if (!settings.tabSleepEnabled || !advanced || !win || win.isDestroyed()) return 0;
  const items = [...tabs.values()].map((tab) => {
    let audible = false;
    try { audible = Boolean(tab.wc && !tab.wc.isDestroyed() && tab.wc.isCurrentlyAudible()); } catch (_) { audible = false; }
    return {
      id: tab.id, url: tab.url, private: tab.private, pinned: tab.pinned, hibernated: tab.hibernated,
      newTab: tab.newTab, audible, lastActiveAt: tab.lastActiveAt || tab.createdAt, createdAt: tab.createdAt,
    };
  });
  // Never put a tab to sleep while it is on screen in a Side By Side or MultiView pane.
  const visiblePanes = new Set();
  const splitNow = sideBySide.snapshot();
  if (splitNow) { visiblePanes.add(splitNow.leftId); visiblePanes.add(splitNow.rightId); }
  if (advanced.isMultiViewActive()) { for (const id of advanced.multiPaneIds()) visiblePanes.add(id); }
  const ids = sleepCandidates(items, { activeId: activeTabId, now }).filter((id) => !visiblePanes.has(id));
  let count = 0;
  for (const id of ids) {
    const tab = tabs.get(id);
    if (!tab) continue;
    try { if (advanced.hibernateTab(tab).ok) count += 1; } catch (err) { log(`Tab sleep error: ${err.message}`); }
  }
  if (count) { log(`Tab sleep: put ${count} tab(s) to sleep.`); broadcast(); }
  return count;
}

function syncTabFromUrl(tab, url) {
  if (isNewTabFileUrl(url)) {
    tab.newTab = true;
    tab.url = NEWTAB_URL;
    tab.title = 'New Tab';
    tab.error = null;
    tab.pendingUrl = null;
    return;
  }
  if (/^(https?|satine|satrine):/i.test(url)) {
    tab.newTab = false;
    tab.url = url;
  }
}

function attachTabEvents(tab) {
  const wc = tab.wc;

  wc.on('did-start-navigation', (_event, url, _isInPlace, isMainFrame) => {
    if (!isMainFrame) return;
    tab.safetyCheckSerial = (tab.safetyCheckSerial || 0) + 1;
    tab.loadFailed = false;
    if (tab.safety) tab.safety = null;
    if (/^https?:/i.test(url) && tab.contentZoomTextSize !== settings.textSize) {
      tab.contentZoomTextSize = settings.textSize;
      try { wc.setZoomFactor(textSizeZoom()); } catch (_) { /* ignore */ }
    }
    if (/^(https?|satine|satrine):/i.test(url)) {
      tab.newTab = false;
      tab.url = url;
      tab.error = null;
      tab.pendingUrl = null;
      broadcast();
    }
  });

  wc.on('did-start-loading', () => {
    tab.loading = true;
    broadcast();
  });

  wc.on('dom-ready', () => {
    // The page preload is running now; send the current theme so New Tab, Satine and
    // Torrents pages show the saved accent and background on startup and reload.
    sendThemeToTab(tab);
    // After a page process stop, put the scroll position and typed form text back (once).
    if (tab.pendingRestore) {
      const restore = tab.pendingRestore;
      tab.pendingRestore = null;
      try {
        if (Date.now() - (restore.at || 0) <= 5 * 60 * 1000 && pageStateLib.samePageUrl(restore.url, wc.getURL() || restore.url)) {
          wc.send('page:restore-state', { scrollY: restore.scrollY, fields: restore.fields });
          log(`Restoring scroll position and ${restore.fields.length} typed form fields after a page process stop`);
        }
      } catch (_) { /* ignore */ }
    }
  });

  wc.on('did-stop-loading', () => {
    tab.loading = false;
    refreshNavState(tab);
    try { syncTabFromUrl(tab, wc.getURL()); } catch (_) { /* ignore */ }
    broadcast();
  });

  wc.on('did-navigate', (_event, url, httpResponseCode) => {
    syncTabFromUrl(tab, url);
    // Remember the last https page outside Google's sign-in hosts, so the Google sign-in bar can
    // open the page where sign-in began (for example the GitHub login page) in Chrome or Edge.
    if (/^https:\/\//i.test(url) && !isGoogleSignInUrl(url)) tab.signInStartUrl = url;
    if (tab.newTab) tab.title = 'New Tab';
    tab.error = null;
    tab.loadFailed = false;
    // A saved crash-restore state belongs to one page only.
    if (tab.pendingRestore && !pageStateLib.samePageUrl(tab.pendingRestore.url, url)) tab.pendingRestore = null;
    refreshNavState(tab);
    if (!tab.private && (httpResponseCode === 403 || httpResponseCode === 429) && /^https?:/i.test(url)) {
      notify(`This site refused the request (HTTP ${httpResponseCode}). Some sites block Tor or automated traffic. If the page is blank, turn off the Tor shield or try another network.`, 'warning');
    }
    broadcast();
  });

  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame) return;
    syncTabFromUrl(tab, url);
    refreshNavState(tab);
    broadcast();
  });

  wc.on('page-title-updated', (_event, title) => {
    if (tab.newTab) return;
    const clean = String(title || '').trim();
    if (!clean) return;
    tab.title = clean.slice(0, 300);
    updateHistoryTitleFor(tab);
    broadcast();
  });

  wc.on('did-finish-load', () => {
    tab.loading = false;
    refreshNavState(tab);
    try { syncTabFromUrl(tab, wc.getURL()); } catch (_) { /* ignore */ }
    // Electron also fires did-finish-load for its built-in error page after did-fail-load.
    // Keep the error in that case so Satrine Rescue can explain it, and do not save the failed page.
    if (!tab.loadFailed) {
      tab.error = null;
      if (!tab.newTab) addHistoryFor(tab);
      if (isTorrentsTab(tab)) sendTorrentStateToTabs();
      saveSessionSnapshotSoon();
    }
    sendThemeToTab(tab);
    broadcast();
    if (!tab.loadFailed && !tab.newTab && /^https?:/i.test(tab.url)) runPageSafetyCheck(tab);
    if (!tab.loadFailed && !tab.newTab && !tab.private && /^https?:/i.test(tab.url)) {
      const reminder = reminderForTab(tab);
      if (reminder) showReminder(reminder);
    }
  });

  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3 is an aborted navigation
    tab.loading = false;
    tab.loadFailed = true;
    tab.error = {
      code: errorCode,
      description: errorDescription || 'Page could not be loaded',
      url: validatedURL || tab.url,
    };
    if (!/^(about|file|satrine|satine):/i.test(String(tab.error.url || ''))) {
      const explained = getRescueLib().explainError(tab.error);
      recordActivity('site-error', {
        title: 'A website did not load',
        detail: tab.private ? 'A page failed to load in a private tab. Satrine Rescue can explain the error.' : `${explained.title || errorDescription}: ${tab.error.url}`,
        tone: 'warning',
        private: Boolean(tab.private),
        actions: [{ action: 'open-rescue', label: 'Explain this error' }],
      });
    }
    refreshNavState(tab);
    broadcast();
  });

  wc.on('will-navigate', (event, url) => {
    if (routeBlocksUrl(url)) {
      event.preventDefault();
      tab.pendingUrl = url;
      notify(routeHoldMessage(), 'warning');
      broadcast();
      return;
    }
    if (!/^https?:/i.test(String(url || ''))) return;
    const warningInfo = tabUrlSafety(tab, url);
    if (warningInfo) {
      event.preventDefault();
      setBeforeLoadSafety(tab, url, warningInfo);
    }
  });

  // A server redirect can jump to a phishing site without the user clicking anything.
  wc.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
    if (isMainFrame === false) return;
    if (routeBlocksUrl(url)) {
      event.preventDefault();
      tab.pendingUrl = url;
      notify(routeHoldMessage(), 'warning');
      broadcast();
      return;
    }
    if (!/^https?:/i.test(String(url || ''))) return;
    const warningInfo = tabUrlSafety(tab, url);
    if (warningInfo) {
      event.preventDefault();
      setBeforeLoadSafety(tab, url, warningInfo, {
        redirect: true,
        kind: 'suspicious-redirect',
        title: 'Satrine stopped a redirect to a suspicious website',
        why: `This page tried to send you to another address automatically. ${warningInfo.why}`,
      });
      notify('Satrine stopped a redirect to an unsafe website.', 'warning');
    }
  });

  // Crash restore: the tab preload sends the scroll position and typed form text (never passwords)
  // while the user works. The data stays in memory for this tab only and is used after a reload
  // when the page process stops (render-process-gone below). One global listener looks the tab up
  // by its webContents id (pageStateTabs, defined at the top of this file).
  pageStateTabs.set(wc.id, tab);
  wc.once('destroyed', () => { try { pageStateTabs.delete(wc.id); } catch (_) { /* ignore */ } });

  wc.on('render-process-gone', (_event, details) => {
    tab.loading = false;
    // Keep the last scroll position and form text so a reload can put the page back.
    if (tab.pageState && pageStateLib.samePageUrl(tab.pageState.url, tab.url || tab.pageState.url)) {
      tab.pendingRestore = { ...tab.pageState, at: Date.now() };
      log(`Page process stopped; saved page state for restore (${tab.pendingRestore.fields.length} fields)`);
    }
    tab.pageState = null;
    tab.error = { code: 'renderer-gone', description: `Page process stopped (${details.reason})`, url: tab.url };
    recordActivity('site-error', {
      title: 'A page stopped working',
      detail: 'The page process stopped. Reload the page or use Satrine Rescue to restore your tabs.',
      tone: 'warning',
      actions: [{ action: 'open-rescue', label: 'Open Satrine Rescue' }],
    });
    broadcast();
  });

  wc.on('found-in-page', (_event, result) => {
    if (!isTabActive(tab) || !win || win.isDestroyed()) return;
    win.webContents.send('find:result', {
      activeMatchOrdinal: result.activeMatchOrdinal || 0,
      matches: result.matches || 0,
      finalUpdate: Boolean(result.finalUpdate),
    });
  });

  wc.on('context-menu', (_event, params) => { showPageContextMenu(tab, params).catch(() => {}); });

  // Side By Side: a click in the other pane makes that pane's tab active (toolbar, address bar, tab strip).
  wc.on('focus', () => {
    if (sideBySide.isPane(tab.id) && tab.id !== activeTabId) activateTab(tab.id);
  });

  // Escape in full screen: a web video leaves its own full screen first; a full-screen window returns to normal.
  // HTML5 full screen (a video player's own full-screen button) fills the whole window, over the Satrine
  // toolbar; in Side By Side the full-screen pane covers the split, and leaving brings the toolbar and split back.
  wc.on('enter-html-full-screen', () => {
    tab.htmlFullscreen = true;
    applyLayout();
    broadcast();
  });
  wc.on('leave-html-full-screen', () => {
    tab.htmlFullscreen = false;
    applyLayout();
    broadcast();
  });
  wc.on('before-input-event', handleFullscreenEscape);
}

function loadNewTab(tab) {
  tab.newTab = true;
  tab.pdfPath = null;
  tab.url = NEWTAB_URL;
  tab.title = 'New Tab';
  tab.error = null;
  tab.loadFailed = false;
  tab.pendingUrl = null;
  tab.loading = true;
  tab.canGoBack = false;
  tab.canGoForward = false;
  tab.wc.loadFile(NEWTAB_FILE).catch((err) => log(`newtab load error: ${err.message}`));
  applyLayout();
  broadcast();
}

function navigateTab(tab, rawUrl, opts = {}) {
  const url = normalizeTabUrl(rawUrl);
  if (!url || !tab || !tabs.has(tab.id)) return false;
  if (routeBlocksUrl(url)) {
    tab.pendingUrl = url;
    notify(routeHoldMessage(), 'warning');
    broadcast();
    return false;
  }
  if (!opts.bypassSafety) {
    const warningInfo = tabUrlSafety(tab, url);
    if (warningInfo) {
      setBeforeLoadSafety(tab, url, warningInfo);
      return false;
    }
  }
  tab.safety = null;
  tab.newTab = false;
  tab.pdfPath = null;
  tab.url = url;
  tab.title = 'Loading...';
  tab.error = null;
  tab.loadFailed = false;
  tab.pendingUrl = null;
  tab.loading = true;
  tab.wc.loadURL(url).catch(() => { /* did-fail-load reports the real error */ });
  broadcast();
  return true;
}

async function createTab(url = NEWTAB_URL, { private: isPrivate = false, active = true, pdfPath = null, pinned = false, groupId = null, containerId = null, sideBySideWith = null, signInStartUrl = '' } = {}) {
  if (!win || win.isDestroyed() || !normalSession) return null;
  const container = !isPrivate && containerId && advanced ? advanced.containerById(String(containerId)) : null;
  const ses = isPrivate ? await getPrivateSession() : (container ? advanced.containerSession(container) : normalSession);
  if (!win || win.isDestroyed()) return null;
  const pdfFile = pdfPath ? path.resolve(String(pdfPath)) : null;
  const pdfUrl = pdfFile ? pathToFileURL(pdfFile).href : null;

  const id = `tab-${++tabSeq}-${crypto.randomUUID().slice(0, 8)}`;
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      preload: TAB_PRELOAD_FILE,
      contextIsolation: false,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
      backgroundThrottling: true,
      // The built-in Chromium PDF viewer is a plugin. Enable it only for local PDF tabs.
      plugins: Boolean(pdfFile),
      additionalArguments: preloadIdentityArguments(),
    },
  });
  const wc = view.webContents;
  watchPopupOpener(wc, isPrivate);
  const tab = {
    id, view, wc, private: isPrivate, pdfPath: pdfFile, welcomeReturnId: null,
    title: pdfFile ? path.basename(pdfFile) : 'New Tab',
    url: pdfFile ? pdfUrl : NEWTAB_URL,
    loading: false, canGoBack: false, canGoForward: false, error: null,
    safety: null, allowedSafetyUrls: new Set(), safetyCheckSerial: 0,
    pendingUrl: null,
    signInStartUrl: /^https:\/\//i.test(signInStartUrl) && !isGoogleSignInUrl(signInStartUrl) ? signInStartUrl : '',
    newTab: !pdfFile, createdAt: Date.now(), lastActiveAt: Date.now(),
    pinned: Boolean(pinned), groupId: null, htmlFullscreen: false,
    containerId: container ? container.id : null, customName: '', tabColor: '', hibernated: false, hibernatedUrl: '', hibernatedTitle: '', lastActiveAt: Date.now(),
  };
  if (!pinned && groupId) {
    const group = tabGroupById(groupId);
    if (group) tab.groupId = group.id;
  }
  tabs.set(id, tab);
  if (tab.pinned) normalizeTabOrder();
  win.contentView.addChildView(view);
  view.setVisible(false);
  view.setBounds({ x: 0, y: 0, width: 1, height: 1 });
  try { wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp'); } catch (_) { /* ignore */ }

  // Real popups (window.open with features, sign-in with Google/Facebook/Apple, payment flows)
  // stay as a child window so window.opener and postMessage keep working. Normal links open in a tab.
  wc.setWindowOpenHandler((details) => handleWindowOpenPolicy(details, {
    tab, isPrivate: tab.private, ses, parentWindow: win,
  }));

  attachTabEvents(tab);
  if (advanced) advanced.attachTab(tab);

  // Side By Side: this tab opens beside another tab, or a normal new active tab ends an active split.
  const besideId = sideBySideWith && sideBySideWith !== id && tabs.has(sideBySideWith) ? sideBySideWith : null;
  sideBySide.onTabCreated({ id, active, besideId });
  if (active || !activeTabId) activeTabId = id;
  applyLayout();

  if (pdfFile) {
    tab.newTab = false;
    tab.loading = true;
    tab.pendingUrl = null;
    tab.wc.loadURL(pdfUrl).catch((err) => log(`PDF load error: ${err.message}`));
    broadcast();
  } else {
    const initial = url === NEWTAB_URL ? null : normalizeTabUrl(url);
    if (initial) navigateTab(tab, initial);
    else loadNewTab(tab);
  }

  return tab;
}

// ---------------------------------------------------------------------------
// Tab tools: pin, duplicate, reopen closed, close others and tab groups
// ---------------------------------------------------------------------------
const TAB_GROUP_COLORS = ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'grey'];
const TAB_GROUP_LIMIT = 12;

function cleanTabGroupName(name) {
  return String(name == null ? '' : name).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
}

function normalizeTabGroupColor(color) {
  const value = String(color || '').toLowerCase();
  return TAB_GROUP_COLORS.includes(value) ? value : 'blue';
}

function tabGroupById(id) {
  return tabGroups.find((group) => group.id === id) || null;
}

/** Remove groups that no open tab uses any more. */
function pruneTabGroups() {
  if (!tabGroups.length) return;
  const used = new Set([...tabs.values()].map((tab) => tab.groupId).filter(Boolean));
  const next = tabGroups.filter((group) => used.has(group.id));
  if (next.length !== tabGroups.length) tabGroups = next;
}

function reorderTabs(orderedIds) {
  const next = new Map();
  for (const id of orderedIds) {
    const tab = tabs.get(id);
    if (tab) next.set(id, tab);
  }
  for (const [id, tab] of tabs) {
    if (!next.has(id)) next.set(id, tab);
  }
  tabs.clear();
  for (const [id, tab] of next) tabs.set(id, tab);
}

/** Pinned tabs always sit first in the tab strip; the order inside each part stays the same. */
function pinnedFirstOrder() {
  const all = [...tabs.values()];
  return [...all.filter((tab) => tab.pinned), ...all.filter((tab) => !tab.pinned)].map((tab) => tab.id);
}

function normalizeTabOrder() {
  reorderTabs(pinnedFirstOrder());
}

function moveTabAfter(tabId, afterId) {
  if (!tabId || !afterId || tabId === afterId || !tabs.has(tabId) || !tabs.has(afterId)) return;
  const ids = [...tabs.keys()].filter((id) => id !== tabId);
  const at = ids.indexOf(afterId);
  if (at === -1) return;
  ids.splice(at + 1, 0, tabId);
  reorderTabs(ids);
}

async function setTabPinned(id, pinned) {
  const tab = tabs.get(id);
  if (!tab) return { ok: false, error: 'That tab is no longer open.' };
  const next = Boolean(pinned);
  if (Boolean(tab.pinned) === next) {
    return { ok: true, pinned: next, message: next ? 'This tab is already pinned.' : 'This tab is not pinned.' };
  }
  tab.pinned = next;
  if (next) {
    // Pinned tabs are never part of a group.
    tab.groupId = null;
    pruneTabGroups();
  }
  normalizeTabOrder();
  saveSessionSnapshotSoon();
  broadcast();
  notify(next ? 'Tab pinned. Pinned tabs stay at the start of the tab strip.' : 'Tab unpinned.', 'info');
  return { ok: true, pinned: next };
}

async function duplicateTab(tab) {
  if (!tab) return { ok: false, error: 'That tab is no longer open.' };
  const opts = { private: tab.private, active: true };
  if (tab.pdfPath) opts.pdfPath = tab.pdfPath;
  if (tab.pinned) opts.pinned = true;
  else if (tab.groupId && tabGroupById(tab.groupId)) opts.groupId = tab.groupId;
  const target = tab.pdfPath || tab.newTab ? NEWTAB_URL : tab.url;
  const copy = await createTab(target, opts);
  if (!copy) return { ok: false, error: 'Could not duplicate that tab.' };
  // The copy sits right after the original tab (and in the same group when the original is grouped).
  moveTabAfter(copy.id, tab.id);
  normalizeTabOrder();
  broadcast();
  return { ok: true, id: copy.id };
}

async function closeOtherTabs(tabId) {
  const keep = tabs.get(tabId);
  if (!keep) return { ok: false, error: 'That tab is no longer open.' };
  const others = [...tabs.values()].filter((tab) => tab.id !== tabId);
  for (const other of others) await closeTab(other.id);
  if (tabs.has(tabId)) activateTab(tabId);
  return { ok: true, closed: others.length };
}

async function closeTabsToRight(tabId) {
  const ids = [...tabs.keys()];
  const at = ids.indexOf(tabId);
  if (at === -1) return { ok: false, error: 'That tab is no longer open.' };
  const right = ids.slice(at + 1);
  for (const otherId of right.reverse()) await closeTab(otherId);
  return { ok: true, closed: right.length };
}

/** Menu path for Close Other Tabs: asks first when Accidental click protection is on. */
async function menuCloseOtherTabs(tab) {
  if (!tab) return;
  const others = [...tabs.values()].filter((other) => other.id !== tab.id);
  if (!others.length) return;
  if (settings.confirmActions) {
    const ok = await confirmTabClose(`Close ${others.length} other tab${others.length === 1 ? '' : 's'}?`);
    if (!ok) return;
  }
  await closeOtherTabs(tab.id);
}

/** Menu path for Close Tabs to the Right: asks first when Accidental click protection is on. */
async function menuCloseTabsToRight(tab) {
  if (!tab) return;
  const ids = [...tabs.keys()];
  const at = ids.indexOf(tab.id);
  if (at === -1) return;
  const right = ids.slice(at + 1);
  if (!right.length) return;
  if (settings.confirmActions) {
    const ok = await confirmTabClose(`Close the ${right.length} tab${right.length === 1 ? '' : 's'} to the right?`);
    if (!ok) return;
  }
  await closeTabsToRight(tab.id);
}

/** A closed tab comes back pinned or in its old group when that state is still valid. */
function closedTabOptions(item) {
  const pinned = Boolean(item && item.pinned);
  const groupId = !pinned && item && item.groupId && tabGroupById(item.groupId) ? item.groupId : null;
  return { pinned, groupId };
}

/** Put a reopened grouped tab next to the last member of its group so the group stays together. */
function placeInGroup(tab, groupId) {
  if (!tab || !groupId) return;
  const members = [...tabs.values()].filter((other) => other.groupId === groupId && other.id !== tab.id);
  const last = members[members.length - 1];
  if (last) moveTabAfter(tab.id, last.id);
  normalizeTabOrder();
}

/** Reopen the tab that was closed last (Ctrl+Shift+T). Private tabs are never kept, so they never come back. */
async function reopenClosedTab() {
  while (recentlyClosed.length) {
    const item = recentlyClosed.shift();
    const href = normalizeWebUrl(item && item.url);
    if (!href) continue;
    const alreadyOpen = [...tabs.values()].some((tab) => !tab.private && (tab.url === href || tab.pendingUrl === href));
    if (alreadyOpen) continue;
    const opts = closedTabOptions(item);
    const tab = await createTab(href, { active: true, ...opts });
    if (!tab) return { ok: false, error: 'Could not reopen that tab.' };
    placeInGroup(tab, opts.groupId);
    if (win && !win.isDestroyed()) { try { win.webContents.focus(); } catch (_) { /* ignore */ } }
    return { ok: true, id: tab.id, url: href, title: item.title || href };
  }
  notify('There is no closed tab to reopen.', 'info');
  return { ok: true, count: 0, message: 'There is no closed tab to reopen.' };
}

async function assignTabToGroup(tabId, { name, color, groupId } = {}) {
  const tab = tabs.get(tabId);
  if (!tab) return { ok: false, error: 'That tab is no longer open.' };
  if (tab.pinned) return { ok: false, error: 'Pinned tabs cannot be in a group. Unpin the tab first.' };
  let group = groupId ? tabGroupById(groupId) : null;
  if (groupId && !group) return { ok: false, error: 'That tab group no longer exists.' };
  if (!group) {
    const clean = cleanTabGroupName(name);
    if (!clean) return { ok: false, error: 'Enter a name for the tab group.' };
    if (tabGroups.length >= TAB_GROUP_LIMIT) return { ok: false, error: `Satrine can keep up to ${TAB_GROUP_LIMIT} tab groups at a time.` };
    group = { id: `group-${crypto.randomUUID()}`, name: clean, color: normalizeTabGroupColor(color) };
    tabGroups.push(group);
  }
  tab.groupId = group.id;
  // A tab that leaves its old group can leave that group empty; remove it.
  pruneTabGroups();
  // Grouped tabs stay next to each other: the tab joins at the end of its group.
  const members = [...tabs.values()].filter((other) => other.groupId === group.id && other.id !== tab.id);
  const last = members[members.length - 1];
  if (last) moveTabAfter(tab.id, last.id);
  normalizeTabOrder();
  saveSessionSnapshotSoon();
  broadcast();
  return { ok: true, groupId: group.id, group: { ...group } };
}

async function ungroupTab(tabId) {
  const tab = tabs.get(tabId);
  if (!tab) return { ok: false, error: 'That tab is no longer open.' };
  if (!tab.groupId) return { ok: true, message: 'This tab is not in a group.' };
  tab.groupId = null;
  pruneTabGroups();
  saveSessionSnapshotSoon();
  broadcast();
  return { ok: true };
}

async function updateTabGroup(groupId, { name, color } = {}) {
  const group = tabGroupById(groupId);
  if (!group) return { ok: false, error: 'That tab group no longer exists.' };
  if (name !== undefined) {
    const clean = cleanTabGroupName(name);
    if (!clean) return { ok: false, error: 'Enter a name for the tab group.' };
    group.name = clean;
  }
  if (color !== undefined) group.color = normalizeTabGroupColor(color);
  saveSessionSnapshotSoon();
  broadcast();
  return { ok: true, group: { ...group } };
}

async function ungroupAllTabs(groupId) {
  const group = tabGroupById(groupId);
  if (!group) return { ok: false, error: 'That tab group no longer exists.' };
  for (const tab of tabs.values()) {
    if (tab.groupId === groupId) tab.groupId = null;
  }
  pruneTabGroups();
  saveSessionSnapshotSoon();
  broadcast();
  return { ok: true };
}

function isPdfPath(filePath) {
  return path.extname(String(filePath || '')).toLowerCase() === '.pdf';
}

async function openPdfFile(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (_) {
    return { ok: false, error: 'That PDF file could not be found.' };
  }
  if (!stat.isFile()) return { ok: false, error: 'Choose a PDF file.' };
  if (!isPdfPath(resolved)) {
    return { ok: false, error: 'Only PDF files can be opened in Satrine.' };
  }
  let tab;
  try {
    tab = await createTab(NEWTAB_URL, { active: true, pdfPath: resolved });
  } catch (err) {
    log(`PDF open error: ${err.message}`);
    return { ok: false, error: 'Could not open that PDF.' };
  }
  if (!tab) return { ok: false, error: 'Could not open a tab for the PDF.' };
  return { ok: true, tabId: tab.id };
}

async function openPdfDialog() {
  try {
    const result = await dialog.showOpenDialog(win, {
      title: 'Open PDF',
      properties: ['openFile'],
      filters: [{ name: 'PDF documents', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePaths || !result.filePaths[0]) {
      return { ok: false, canceled: true };
    }
    return await openPdfFile(result.filePaths[0]);
  } catch (err) {
    log(`Open PDF error: ${err.message}`);
    return { ok: false, error: err.message || 'Could not open that PDF.' };
  }
}

async function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  const wasActive = activeTabId === id;
  const ids = [...tabs.keys()];
  const index = ids.indexOf(id);
  let closedTitle = '';
  let undoableClose = false;
  if (!tab.private && !tab.newTab && /^https?:/i.test(tab.url)) {
    // Keep a snapshot that includes this tab so Rescue can restore it.
    saveSessionBeforeClose();
    const title = tab.title && tab.title !== 'Loading...' ? tab.title : tab.url;
    closedTitle = String(title).slice(0, 120);
    undoableClose = true;
    recentlyClosed = [
      { url: tab.url, title: String(title).slice(0, 300), closedAt: Date.now(), pinned: Boolean(tab.pinned), groupId: tab.pinned ? null : (tab.groupId || null) },
      ...recentlyClosed.filter((item) => item.url !== tab.url),
    ].slice(0, 15);
    recordActivity('tab-closed', {
      title: 'A tab closed',
      detail: `“${String(title).slice(0, 120)}” — ${tab.url}`,
      actions: [{ action: 'reopen-tab', label: 'Reopen tab' }],
    });
  } else if (tab.private) {
    recordActivity('tab-closed', {
      title: 'A private tab closed',
      detail: 'Private tabs keep no history, and their cookies and site data are cleared.',
      private: true,
    });
  }
  tabs.delete(id);
  pruneTabGroups();
  sideBySide.onTabClosed(id);
  if (wasActive) activeTabId = null;
  try { if (tab.view) win.contentView.removeChildView(tab.view); } catch (_) { /* ignore */ }
  try { if (tab.wc) tab.wc.close(); } catch (_) { /* ignore */ }

  const remaining = [...tabs.values()];

  if (tab.private && !remaining.some((t) => t.private)) {
    const oldPrivate = privateSession;
    privateSession = null;
    // A private popup must not stay open on a cleared session or the direct proxy route.
    closePrivatePopups(oldPrivate).then(() => clearPrivateSession(oldPrivate)).catch(() => {});
  }

  // Closing the last tab closes the browser window, and with it Satrine.
  if (remaining.length === 0) {
    activeTabId = null;
    if (win && !win.isDestroyed()) win.close();
    return;
  }

  if (undoableClose) {
    pushUndo({ type: 'tab-close', label: `Tab closed: ${closedTitle}`, data: { url: tab.url, title: closedTitle } });
    notify(`Closed “${closedTitle}”.`, 'info', { action: 'undo-last', label: 'Undo' });
  }
  if (wasActive) activeTabId = remaining[Math.min(index, remaining.length - 1)].id;
  applyLayout();
  broadcast();
}

async function cycleTab(direction) {
  const ids = [...tabs.keys()];
  if (ids.length < 2) return;
  const index = ids.indexOf(activeTabId);
  const next = ids[(index + direction + ids.length) % ids.length];
  activateTab(next);
}

async function tabAction(action, tabId = null, extra = {}) {
  try {
    // Tab tools that work on a tab, on a group or on the whole tab strip.
    if (action === 'reopen-closed') return await reopenClosedTab();
    if (action === 'update-group') return await updateTabGroup(tabId, extra || {});
    if (action === 'ungroup-all') return await ungroupAllTabs(tabId);
    const tab = (tabId && tabs.get(tabId)) || tabs.get(activeTabId);
    if (!tab) return { ok: false, error: 'That tab is no longer open.' };
    if (action === 'duplicate') return await duplicateTab(tab);
    if (action === 'pin') return await setTabPinned(tab.id, true);
    if (action === 'unpin') return await setTabPinned(tab.id, false);
    if (action === 'close-others') return await closeOtherTabs(tab.id);
    if (action === 'close-right') return await closeTabsToRight(tab.id);
    if (action === 'group') return await assignTabToGroup(tab.id, extra || {});
    if (action === 'ungroup') return await ungroupTab(tab.id);
    const nav = tab.wc.navigationHistory;
    if (action === 'back') {
      if (nav && nav.canGoBack()) nav.goBack();
    } else if (action === 'forward') {
      if (nav && nav.canGoForward()) nav.goForward();
    } else if (action === 'reload') {
      if (tab.newTab) loadNewTab(tab);
      else if (tab.error && normalizeTabUrl(tab.error.url)) navigateTab(tab, tab.error.url);
      else tab.wc.reload();
    } else if (action === 'hard-reload') {
      if (tab.newTab) loadNewTab(tab);
      else if (tab.error && normalizeTabUrl(tab.error.url)) navigateTab(tab, tab.error.url);
      else tab.wc.reloadIgnoringCache();
    } else if (action === 'stop') {
      tab.wc.stop();
    } else if (action === 'home') {
      const home = settings.homepage ? resolveInput(settings.homepage) : null;
      if (home && normalizeWebUrl(home)) navigateTab(tab, home);
      else loadNewTab(tab);
    }
    return { ok: true };
  } catch (err) {
    log(`tabAction ${action} error: ${err.message}`);
    return { ok: false, error: 'That tab action did not work. Try again.' };
  }
}

function flushPendingNavigations() {
  for (const tab of tabs.values()) {
    if (tab.pendingUrl && !routeBlocksUrl(tab.pendingUrl)) {
      const pending = tab.pendingUrl;
      tab.pendingUrl = null;
      navigateTab(tab, pending);
    }
  }
}

// ---------------------------------------------------------------------------
// History and bookmarks
// ---------------------------------------------------------------------------
function saveHistory() {
  historyRev += 1;
  try { historyStore.set(history); } catch (err) { log(`history save error: ${err.message}`); }
}

function saveBookmarks() {
  bookmarksRev += 1;
  lastSentCollections.icons = -1;
  try { bookmarksStore.set(bookmarks); } catch (err) { log(`bookmarks save error: ${err.message}`); }
  scheduleBookmarkIcons(600);
}

function writeBookmarksBackup(list = bookmarks) {
  try {
    const tmp = `${BOOKMARKS_BACKUP_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, savedAt: Date.now(), bookmarks: Array.isArray(list) ? list : [] }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, BOOKMARKS_BACKUP_FILE);
  } catch (err) {
    log(`bookmarks backup error: ${err.message}`);
  }
}

function readBookmarksBackup() {
  try {
    if (!fs.existsSync(BOOKMARKS_BACKUP_FILE)) return [];
    const raw = JSON.parse(fs.readFileSync(BOOKMARKS_BACKUP_FILE, 'utf8'));
    const list = raw && Array.isArray(raw.bookmarks) ? raw.bookmarks : [];
    return list.filter((item) => item && typeof item.url === 'string' && normalizeWebUrl(item.url));
  } catch (_) { return []; }
}

// ---------------------------------------------------------------------------
// Bookmark website icons (favicons)
// The icon is fetched from the bookmarked website itself (its declared icon link or
// /favicon.ico) through the same proxy route as tabs, with no cookies and no referrer.
// Results are cached in bookmark-icons.json; a letter badge stays as the fallback.
// ---------------------------------------------------------------------------
function bookmarkIconFor(url) {
  const origin = bookmarkIconsLib.iconOrigin(url);
  const entry = origin ? bookmarkIconCache.icons[origin] : null;
  return entry && typeof entry.dataUrl === 'string' ? entry.dataUrl : '';
}

function bookmarkIconsPayload() {
  const out = {};
  const origins = new Set();
  for (const b of bookmarks) {
    const origin = bookmarkIconsLib.iconOrigin(b && b.url);
    if (origin) origins.add(origin);
  }
  for (const origin of origins) {
    const entry = bookmarkIconCache.icons[origin];
    if (entry && typeof entry.dataUrl === 'string') out[origin] = entry.dataUrl;
  }
  return out;
}

function loadBookmarkIconCache() {
  try {
    const raw = fs.existsSync(BOOKMARK_ICONS_FILE) ? JSON.parse(fs.readFileSync(BOOKMARK_ICONS_FILE, 'utf8')) : null;
    bookmarkIconCache = bookmarkIconsLib.cleanIconCache(raw);
  } catch (_) {
    bookmarkIconCache = { icons: {}, misses: {} };
  }
}

function saveBookmarkIcons() {
  try {
    const origins = new Set();
    for (const b of bookmarks) {
      const origin = bookmarkIconsLib.iconOrigin(b && b.url);
      if (origin) origins.add(origin);
    }
    // One cleaner keeps memory and disk in step: bookmarked origins only, valid data, fresh
    // entries, at most MAX_CACHE_ENTRIES.
    bookmarkIconCache = bookmarkIconsLib.cleanIconCache(bookmarkIconCache, {
      origins,
      iconTtlMs: BOOKMARK_ICON_TTL_MS,
      missTtlMs: BOOKMARK_ICON_MISS_TTL_MS,
    });
    const tmp = `${BOOKMARK_ICONS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, ...bookmarkIconCache }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, BOOKMARK_ICONS_FILE);
  } catch (err) {
    log(`bookmark icons save: ${err.message}`);
  }
}

function pendingBookmarkIconOrigins() {
  const now = Date.now();
  const out = [];
  const seen = new Set();
  for (const b of bookmarks) {
    const origin = bookmarkIconsLib.iconOrigin(b && b.url);
    if (!origin || seen.has(origin)) continue;
    seen.add(origin);
    const cached = bookmarkIconCache.icons[origin];
    if (cached && typeof cached.dataUrl === 'string' && now - (Number(cached.fetchedAt) || 0) < BOOKMARK_ICON_TTL_MS) continue;
    const missedAt = Number(bookmarkIconCache.misses[origin]) || 0;
    if (missedAt && now - missedAt < BOOKMARK_ICON_MISS_TTL_MS) continue;
    out.push(origin);
    if (out.length >= BOOKMARK_ICON_MAX_PER_RUN) break;
  }
  return out;
}

function scheduleBookmarkIcons(delay = 600) {
  if (!bookmarkIconSession || bookmarkIconTimer) return;
  bookmarkIconTimer = setTimeout(() => {
    bookmarkIconTimer = null;
    runBookmarkIconBatch().catch((err) => log(`bookmark icons: ${err && err.message ? err.message : err}`));
  }, Math.max(50, Number(delay) || 600));
}

async function fetchIconBytes(origin, url) {
  if (!bookmarkIconSession) return { dataUrl: '', miss: false, transient: true };
  if (!bookmarkIconsLib.iconTargetAllowed(origin, url)) return { dataUrl: '', miss: false, transient: false };
  try {
    const res = await bookmarkIconSession.fetch(url, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      headers: { Accept: 'image/webp,image/apng,image/svg+xml,image/png,image/*;q=0.8,*/*;q=0.5' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res) return { dataUrl: '', miss: false, transient: true };
    if (!res.ok) {
      try { if (res.body) await res.body.cancel(); } catch (_) { /* ignore */ }
      return { dataUrl: '', miss: res.status === 404 || res.status === 410 || res.status === 204, transient: res.status >= 500 || res.status === 429 || res.status === 408 };
    }
    let bytes;
    try {
      bytes = await readLimitedResponse(res, bookmarkIconsLib.MAX_ICON_BYTES);
    } catch (err) {
      if (err && (err.code === 'TOO_LARGE' || err.message === 'too large')) return { dataUrl: '', miss: true, transient: false };
      throw err;
    }
    const icon = bookmarkIconsLib.dataUrlForIcon(bytes);
    // A 200 answer that is not a usable image is a definite "no icon" for this address.
    return icon.ok ? { dataUrl: icon.dataUrl, miss: false, transient: false } : { dataUrl: '', miss: true, transient: false };
  } catch (_) {
    return { dataUrl: '', miss: false, transient: true };
  }
}

async function fetchBookmarkIcon(origin) {
  if (!bookmarkIconSession) return { dataUrl: '', miss: false };
  const base = `${origin}/`;
  let transient = false;
  // 1. Read the home page and use the icon the website declares.
  try {
    const res = await bookmarkIconSession.fetch(base, {
      method: 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'follow',
      headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
      signal: AbortSignal.timeout(8000),
    });
    if (res && res.ok) {
      const type = String(res.headers.get('content-type') || '').toLowerCase();
      if (type.includes('html') || type.includes('xhtml')) {
        const buffer = await readLimitedResponse(res, bookmarkIconsLib.MAX_PAGE_HTML_BYTES);
        const links = bookmarkIconsLib.parseIconLinks(buffer.toString('utf8'), res.url || base);
        for (const link of links) {
          if (/^data:image\//i.test(link)) {
            const direct = bookmarkIconsLib.sanitizeIconDataUrl(link);
            if (direct) return { dataUrl: direct, miss: false };
          } else {
            const found = await fetchIconBytes(origin, link);
            if (found.dataUrl) return { dataUrl: found.dataUrl, miss: false };
            if (found.transient) transient = true;
          }
          if (!activeRouteReady()) return { dataUrl: '', miss: false };
        }
      } else if (res.body) {
        try { await res.body.cancel(); } catch (_) { /* ignore */ }
      }
    } else if (res) {
      try { if (res.body) await res.body.cancel(); } catch (_) { /* ignore */ }
      if (res.status >= 500 || res.status === 429 || res.status === 408) transient = true;
    }
  } catch (_) { /* try the standard address below */ }
  if (!activeRouteReady()) return { dataUrl: '', miss: false };
  // 2. Standard address: /favicon.ico (also tried when the named icons are missing or unusable).
  const ico = await fetchIconBytes(origin, `${origin}/favicon.ico`);
  if (ico.dataUrl) return { dataUrl: ico.dataUrl, miss: false };
  if (ico.transient) transient = true;
  return { dataUrl: '', miss: Boolean(ico.miss && !transient) };
}

async function runBookmarkIconBatch() {
  if (bookmarkIconRunning || !bookmarkIconSession || !activeRouteReady()) return;
  const queue = pendingBookmarkIconOrigins();
  if (!queue.length) return;
  const runFull = queue.length >= BOOKMARK_ICON_MAX_PER_RUN;
  bookmarkIconRunning = true;
  let loaded = 0;
  let missing = 0;
  let dirty = false;
  let flushTimer = null;
  const flush = (announce) => {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (!dirty) return;
    dirty = false;
    saveBookmarkIcons();
    if (announce) broadcast();
  };
  try {
    const worker = async () => {
      for (;;) {
        const origin = queue.shift();
        if (!origin || !activeRouteReady()) return;
        let localOrigin = false;
        try { localOrigin = bookmarkIconsLib.isPrivateHost(new URL(origin).hostname); } catch (_) { localOrigin = true; }
        if (localOrigin) allowedPrivateIconOrigins.add(origin);
        let result;
        try {
          result = await fetchBookmarkIcon(origin);
        } finally {
          if (localOrigin) allowedPrivateIconOrigins.delete(origin);
        }
        if (result && result.dataUrl) {
          bookmarkIconCache.icons[origin] = { dataUrl: result.dataUrl, fetchedAt: Date.now() };
          delete bookmarkIconCache.misses[origin];
          iconsRev += 1;
          loaded += 1;
          dirty = true;
          // Show icons in small groups instead of writing the cache and messaging the UI for each one.
          if (!flushTimer) flushTimer = setTimeout(() => { try { flush(true); } catch (_) { /* ignore */ } }, 700);
        } else if (result && result.miss && activeRouteReady()) {
          bookmarkIconCache.misses[origin] = Date.now();
          missing += 1;
          dirty = true;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(BOOKMARK_ICON_CONCURRENCY, queue.length) }, () => worker()));
  } finally {
    bookmarkIconRunning = false;
    flush(loaded > 0);
    if (loaded || missing) log(`Bookmark icons: ${loaded} website icon(s) loaded, ${missing} not available.`);
    // More origins wait only when this run stopped at its per-run limit; short-lived failures
    // are tried again at the next start or bookmark change, not in a tight loop.
    if (runFull && activeRouteReady() && pendingBookmarkIconOrigins().length) scheduleBookmarkIcons(1200);
  }
}

function addHistoryFor(tab) {
  if (tab.private) return; // Private tab visits never enter history.
  if (!/^(https?|satine):/i.test(tab.url)) return;
  let title = tab.title && tab.title !== 'Loading...' ? tab.title : '';
  if (!title) {
    try { title = new URL(tab.url).hostname; } catch (_) { title = tab.url; }
  }
  const now = Date.now();
  const existingIndex = history.findIndex((h) => h.url === tab.url);
  if (existingIndex >= 0 && now - history[existingIndex].visitedAt < 60000) {
    history[existingIndex] = { ...history[existingIndex], title, visitedAt: now };
  } else {
    if (existingIndex >= 0) history.splice(existingIndex, 1);
    history.unshift({ id: crypto.randomUUID(), url: tab.url, title: String(title).slice(0, 300), visitedAt: now });
  }
  history = history.slice(0, HISTORY_LIMIT);
  saveHistory();
}

function updateHistoryTitleFor(tab) {
  if (tab.private) return;
  if (!history.length) return;
  if (history[0].url === tab.url && tab.title && tab.title !== 'Loading...') {
    history[0] = { ...history[0], title: tab.title.slice(0, 300) };
    saveHistory();
  }
}

function toggleBookmark(url, title) {
  const cleanUrl = normalizeWebUrl(url);
  if (!cleanUrl) return { added: false, error: 'This page cannot be bookmarked.' };
  const index = bookmarks.findIndex((b) => b.url === cleanUrl);
  if (index >= 0) {
    const removed = bookmarks[index];
    writeBookmarksBackup(bookmarks);
    bookmarks.splice(index, 1);
    pushUndo({ type: 'bookmark-remove', label: `Bookmark removed: ${removed.title || removed.url}`, data: { bookmark: removed } });
    saveBookmarks();
    recordActivity('bookmark-removed', {
      title: 'A favorite website was removed',
      detail: removed.title || removed.url,
      actions: [{ action: 'undo-last', label: 'Undo' }, { action: 'open-bookmarks', label: 'Open Bookmarks' }],
    });
    broadcast();
    return { added: false, undoable: true };
  }
  bookmarks.unshift({
    id: crypto.randomUUID(),
    title: getBookmarksImport().cleanTitle(title, cleanUrl),
    url: cleanUrl,
    folder: 'Bookmarks Bar',
    icon: '',
    onHome: false,
    createdAt: Date.now(),
  });
  saveBookmarks();
  broadcast();
  return { added: true };
}

function addBookmark({ url, title, folder, icon, onHome }) {
  const cleanUrl = normalizeWebUrl(url);
  if (!cleanUrl) return { ok: false, error: 'Enter a full web address starting with http:// or https://' };
  const cleanFolder = String(folder || 'Bookmarks Bar').trim().slice(0, 80) || 'Bookmarks Bar';
  const cleanIcon = String(icon || '').trim().slice(0, 2);
  const proposedTitle = String(title || '').trim();
  const cleanTitle = proposedTitle
    ? proposedTitle.slice(0, 300)
    : getBookmarksImport().cleanTitle('', cleanUrl);
  const existing = bookmarks.find((b) => b.url === cleanUrl);
  if (existing) {
    existing.title = cleanTitle;
    existing.folder = cleanFolder;
    if (icon !== undefined) existing.icon = cleanIcon;
    if (onHome !== undefined) existing.onHome = Boolean(onHome);
    saveBookmarks();
    broadcast();
    return { ok: true, existed: true };
  }
  bookmarks.unshift({
    id: crypto.randomUUID(),
    title: cleanTitle,
    url: cleanUrl,
    folder: cleanFolder,
    icon: cleanIcon,
    onHome: Boolean(onHome),
    createdAt: Date.now(),
  });
  saveBookmarks();
  broadcast();
  return { ok: true, existed: false };
}

function bookmarkActivePage() {
  const tab = tabs.get(activeTabId);
  if (!tab || tab.newTab || !normalizeWebUrl(tab.url)) {
    notify('Open a web page first to bookmark it.', 'warning');
    return;
  }
  const res = toggleBookmark(tab.url, tab.title);
  if (res.error) notify(res.error, 'warning');
  else if (res.added) notify('Favorite website saved.', 'success');
  else notify('Favorite website removed.', 'info', { action: 'undo-last', label: 'Undo' });
}

function addImportedBookmarks(entries) {
  const merged = getBookmarksImport().mergeBookmarks(bookmarks, entries);
  if (merged.added || merged.duplicatesRemoved) {
    bookmarks = merged.bookmarks;
    saveBookmarks();
    broadcast();
  }
  return { added: merged.added, duplicatesRemoved: merged.duplicatesRemoved };
}

function addImportedHistory(entries) {
  const merged = getBookmarksImport().mergeHistory(history, entries, HISTORY_LIMIT);
  if (merged.added) {
    history = merged.history;
    saveHistory();
    broadcast();
  }
  return { added: merged.added, skipped: merged.skipped };
}

/**
 * Apply supported settings from selected browser profiles. Only appearance and download
 * preferences are imported; Tor, privacy and security settings are never changed.
 */
function applyImportedProfileSettings(profileSettings) {
  let count = 0;
  const keys = [];
  const applyOne = (data) => {
    if (!data || typeof data !== 'object') return;
    if (typeof data.homepage === 'string') {
      const homepage = normalizeWebUrl(data.homepage);
      if (homepage) { settings.homepage = homepage.slice(0, 1000); count += 1; keys.push('homepage'); }
    }
    if (typeof data.showBookmarksBar === 'boolean') {
      settings.showBookmarksBar = data.showBookmarksBar;
      count += 1;
      keys.push('showBookmarksBar');
    }
    if (typeof data.askDownloadLocation === 'boolean') {
      settings.askDownloadLocation = data.askDownloadLocation;
      count += 1;
      keys.push('askDownloadLocation');
    }
    if (typeof data.downloadDir === 'string' && data.downloadDir.trim()) {
      try {
        const dir = path.resolve(data.downloadDir.trim());
        if (fs.statSync(dir).isDirectory()) {
          settings.downloadDir = dir;
          count += 1;
          keys.push('downloadDir');
        }
      } catch (_) { /* folder does not exist on this computer; skip it */ }
    }
  };
  for (const data of profileSettings || []) applyOne(data);
  if (count > 0) {
    settingsStore.set(settings);
    broadcast();
  }
  return { count, keys };
}

/**
 * Import saved passwords from selected Chromium and Firefox profiles into the encrypted
 * local vault. Existing vault entries with the same site and user name are skipped.
 * The returned summary has counts only; decrypted passwords never leave this function.
 */
async function importPasswordsFromSources(sources) {
  const result = {
    added: 0, skipped: 0, failed: 0, unsupported: 0,
    primaryPassword: 0, missingKey: 0, profiles: [],
  };
  if (!passwordStore) return result;
  const seen = new Set(passwordStore.list().map((entry) => `${entry.host}|${entry.username}`));
  const profileLib = getProfileImport();
  for (const source of sources || []) {
    if (!source || !source.loginFile) continue;
    const isFirefox = source.kind === 'gecko';
    const before = { added: result.added, skipped: result.skipped, failed: result.failed, unsupported: result.unsupported };
    let found = null;
    try {
      if (isFirefox) {
        found = await getFirefoxPasswords().readFirefoxPasswords({
          loginsFile: source.loginFile,
          key4File: source.key4File || '',
        });
      } else {
        found = await profileLib.readChromiumPasswords({
          dbPath: source.loginFile,
          localStateFile: source.localStateFile || '',
          decryptDpapi: profileLib.dpapiUnprotect,
        });
      }
    } catch (err) {
      log(`password import error (${source.browser || 'browser'} ${source.profile || ''}): ${err.message}`);
      result.failed += 1;
      result.profiles.push({
        browser: source.browser || 'Browser', profile: source.profile || '', kind: isFirefox ? 'firefox' : 'chromium',
        added: 0, skipped: 0, failed: 1, unsupported: 0, primaryPassword: false, missingKey: false, error: true,
      });
      continue;
    }
    result.failed += found.failed || 0;
    result.unsupported += found.unsupported || 0;
    if (found.primaryPassword) result.primaryPassword += 1;
    if (found.missingKey) result.missingKey += 1;
    for (const credential of found.credentials || []) {
      const key = `${credential.host}|${credential.username}`;
      if (seen.has(key)) { result.skipped += 1; continue; }
      const saved = passwordStore.save({
        site: credential.site,
        host: credential.host,
        username: credential.username,
        password: credential.password,
      });
      if (saved.ok) {
        result.added += 1;
        seen.add(key);
      } else {
        result.failed += 1;
      }
    }
    result.profiles.push({
      browser: source.browser || 'Browser', profile: source.profile || '', kind: isFirefox ? 'firefox' : 'chromium',
      added: result.added - before.added,
      skipped: result.skipped - before.skipped,
      failed: result.failed - before.failed,
      unsupported: result.unsupported - before.unsupported,
      primaryPassword: Boolean(found.primaryPassword),
      missingKey: Boolean(found.missingKey),
      error: false,
    });
  }
  return result;
}

// ---------------------------------------------------------------------------
// Tor
// ---------------------------------------------------------------------------
function startTor() {
  if (!torManager) return;
  if (torManager.status === 'starting' || torManager.status === 'connected') return;
  torReady = false;
  const paths = torPaths(VENDOR_BASE_DIR);
  if (!fs.existsSync(paths.binary)) {
    torManager.progress = 0;
    torManager.setState('starting', 0, 'Downloading and verifying Tor...');
  }
  torManager.start().catch((err) => log(`Tor start error: ${err.message}`));
}

async function handleTorState(state) {
  const prev = lastTorStatus;
  lastTorStatus = state.status;
  if (state.status === 'connected' && settings.torEnabled) {
    const wasReady = torReady;
    torReady = true;
    await applyProxy();
    lastTorStatus = 'connected';
    log(`Tor connected on 127.0.0.1:${TOR_PORT}`);
    broadcast();
    sendTorrentStateToTabs();
    flushPendingNavigations();
    if (!wasReady && prev !== 'connected') {
      notify('Tor shield is connected. Browser traffic now uses the Tor network.', 'success');
    }
  } else {
    const wasReady = torReady;
    torReady = false;
    if (wasReady || state.status === 'connected') await applyProxy();
    if (wasReady) log(`Tor no longer ready: ${state.status} ${state.message || ''}`);
    if (state.status === 'error' && prev !== 'error' && settings.torEnabled) {
      recordActivity('tor-error', {
        title: 'The Tor shield had a problem',
        detail: state.message || 'Tor could not connect. Browser traffic stays blocked until Tor works again.',
        tone: 'warning',
        actions: [{ action: 'retry-tor', label: 'Try Tor again' }, { action: 'open-rescue', label: 'Open Satrine Rescue' }],
      });
    }
    broadcast();
    sendTorrentStateToTabs();
  }
}

function setupTor() {
  torManager = new TorManager({ baseDir: VENDOR_BASE_DIR, userDataDir: USER_DATA_DIR, port: TOR_PORT });
  torManager.on('state', (state) => {
    torChain = torChain.then(() => handleTorState(state)).catch((err) => log(`Tor state handler error: ${err.message}`));
  });
}

// ---------------------------------------------------------------------------
// Free VPN (Cloudflare WARP via usque)
// ---------------------------------------------------------------------------
function startVpn() {
  if (!vpnManager) return;
  if (!settings.vpnEnabled || settings.torEnabled) return;
  if (vpnManager.status === 'starting' || vpnManager.status === 'connected') return;
  vpnReady = false;
  vpnManager.start().catch((err) => log(`Free VPN start error: ${err.message}`));
}

async function handleVpnState(state) {
  const prev = lastVpnStatus;
  lastVpnStatus = state.status;
  const routeActive = activeRoute() === 'vpn';
  if (state.status === 'connected' && routeActive) {
    const wasReady = vpnReady;
    vpnReady = true;
    await applyProxy();
    log(`Free VPN connected on 127.0.0.1:${VPN_PORT} (${state.transport || 'Cloudflare WARP'})`);
    broadcast();
    flushPendingNavigations();
    if (!wasReady && prev !== 'connected') {
      notify('Free VPN is connected through Cloudflare WARP.', 'success');
    }
  } else {
    const wasReady = vpnReady;
    vpnReady = false;
    if (wasReady || (state.status === 'connected' && !routeActive)) await applyProxy();
    if (wasReady) log(`Free VPN no longer ready: ${state.status} ${state.message || ''}`);
    broadcast();
  }
}

function setupVpn() {
  vpnManager = new VpnManager({ baseDir: VENDOR_BASE_DIR, userDataDir: USER_DATA_DIR, port: VPN_PORT });
  vpnManager.on('state', (state) => {
    vpnChain = vpnChain.then(() => handleVpnState(state)).catch((err) => log(`Free VPN state handler error: ${err.message}`));
  });
}

async function setVpnEnabled(enabled) {
  const next = Boolean(enabled);
  if (settings.vpnEnabled === next) return { ok: true, settings };
  settings.vpnEnabled = next;
  settingsStore.set(settings);
  if (!next) {
    vpnReady = false;
    if (vpnManager) await vpnManager.stop();
    await applyProxy();
    if (activeRoute() === 'direct') notify('Free VPN is off. Browser traffic goes directly.', 'warning');
    else notify('Free VPN is off. The Tor shield stays on.', 'info');
  } else if (activeRoute() === 'vpn') {
    vpnReady = false;
    await applyProxy();
    startVpn();
    notify('Turning on Free VPN. Browser traffic is held until it connects.', 'info');
  } else {
    notify('Free VPN is on and will connect when the Tor shield is off.', 'info');
  }
  broadcast();
  return { ok: true, settings };
}

async function retryVpn() {
  if (!settings.vpnEnabled) {
    settings.vpnEnabled = true;
    settingsStore.set(settings);
  }
  if (activeRoute() !== 'vpn') {
    broadcast();
    return { ok: true };
  }
  vpnReady = false;
  await applyProxy();
  if (vpnManager) await vpnManager.stop();
  startVpn();
  broadcast();
  return { ok: true };
}

async function setTorEnabled(enabled) {
  const next = Boolean(enabled);
  if (settings.torEnabled === next) return { ok: true };
  settings.torEnabled = next;
  settingsStore.set(settings);
  if (next) {
    // Torrent peer traffic does not go through Tor or the Free VPN. Stop the torrent engine before Tor starts.
    if (torrentManager) {
      try { await torrentManager.handleTorEnabled(true); } catch (err) { log(`Torrent pause on Tor enable failed: ${err.message}`); }
    }
    torReady = false;
    vpnReady = false;
    await applyProxy();
    if (vpnManager) await vpnManager.stop();
    startTor();
    notify('Turning on Tor shield. The Free VPN stops, torrents are paused and external traffic is blocked until Tor connects.', 'info');
  } else {
    torReady = false;
    vpnReady = false;
    await applyProxy();
    await torManager.stop();
    if (torrentManager) {
      try { await torrentManager.handleTorEnabled(false); } catch (err) { log(`Torrent state update failed: ${err.message}`); }
    }
    if (settings.vpnEnabled) {
      startVpn();
      notify('Tor shield is off. Connecting the Free VPN before browser traffic is allowed.', 'info');
    } else {
      notify('Tor shield is off. Browser traffic goes directly.', 'warning');
    }
  }
  sendTorrentStateToTabs();
  broadcast();
  return { ok: true };
}

async function waitForTorReady(timeoutMs = 20000) {
  if (torReady) return true;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (torReady) return true;
    if (!settings.torEnabled || torManager.status === 'error' || torManager.status === 'stopped') return false;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return torReady;
}

async function waitForVpnReady(timeoutMs = 30000) {
  if (vpnReady) return true;
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (vpnReady) return true;
    if (activeRoute() !== 'vpn' || !vpnManager || vpnManager.status === 'error' || vpnManager.status === 'stopped') return false;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return vpnReady;
}

// ---------------------------------------------------------------------------
// Page context and AI
// ---------------------------------------------------------------------------
async function getPageContext(tab) {
  if (!tab || tab.newTab || !/^https?:/i.test(tab.url)) return { title: '', url: tab ? tab.url : '', text: '', selection: '' };
  try {
    const script = `(() => {
      const selection = window.getSelection ? String(window.getSelection()) : '';
      const text = document.body ? document.body.innerText : '';
      return { title: document.title || '', url: location.href, text: text.slice(0, 9000), selection: selection.slice(0, 3000) };
    })()`;
    const result = await Promise.race([
      tab.wc.executeJavaScript(script, true),
      new Promise((resolve) => setTimeout(() => resolve(null), 2500)),
    ]);
    if (result && typeof result === 'object') {
      return {
        title: String(result.title || tab.title || ''),
        url: String(result.url || tab.url),
        text: String(result.text || ''),
        selection: String(result.selection || ''),
      };
    }
  } catch (err) {
    log(`page context error: ${err.message}`);
  }
  return { title: tab.title, url: tab.url, text: '', selection: '' };
}

// ---------------------------------------------------------------------------
// Explain it (Easy Mode only): plain-language help for a word or short text picked on a web page.
function explainItActive() {
  return settings.experienceMode === 'easy' && settings.explainIt !== false;
}

let explainLibCache = null;
function getExplainLib() {
  if (!explainLibCache) explainLibCache = require('./lib/explain');
  return explainLibCache;
}

function sendExplainConfigToTabs() {
  const enabled = explainItActive();
  for (const tab of tabs.values()) {
    if (!tab || !tab.wc || tab.wc.isDestroyed()) continue;
    if (tab.newTab || !/^https?:/i.test(tab.url)) continue;
    try { tab.wc.send('explain:config', { enabled }); } catch (_) { /* ignore a tab that is closing */ }
  }
}

function openExplainIt(tab, rawText) {
  const text = getExplainLib().cleanExplainText(rawText);
  if (!text || !explainItActive() || !win || win.isDestroyed()) return false;
  try {
    if (tab && tabs.has(tab.id) && activeTabId !== tab.id) activateTab(tab.id);
    win.webContents.send('ui:command', { command: 'open-explain', text });
    win.webContents.focus();
    return true;
  } catch (_) { return false; }
}

async function handleExplainIt(rawText, { simpler = false } = {}) {
  const explainLib = getExplainLib();
  const text = explainLib.cleanExplainText(rawText);
  if (!text) return { ok: false, code: 'empty', error: 'Select a word or a short sentence on a webpage first, then choose Explain it.' };
  const local = explainLib.localExplain(text, { simpler });
  if (settings.aiEnabled === false) {
    if (local) return { ok: true, text: local.text, provider: explainLib.LOCAL_PROVIDER, fallback: true };
    return { ok: false, code: 'ai-off', error: 'Satrine AI help is turned off. Turn on Satrine AI help in Settings, or try a common computer word such as CPU, RAM, Wi-Fi or phishing.' };
  }
  let res = null;
  try {
    // Only the picked words go to the AI service. The prompt already carries them, so the page
    // title, address and body text are not attached to this request.
    res = await handleAiAsk([{ role: 'user', content: explainLib.explainPrompt(text, { simpler }) }], { useContext: false, task: 'explain' });
  } catch (err) {
    res = { ok: false, error: err.message };
  }
  if (res && res.ok && res.text && !res.fallback && !res.simpleHelp) {
    return { ok: true, text: String(res.text).trim().slice(0, 4000), provider: res.provider || 'Satrine AI', fallback: false };
  }
  if (local) {
    return {
      ok: true,
      text: `${local.text}\n\nSatrine AI is busy or cannot be reached right now, so this is a built-in plain-words answer (not AI).`,
      provider: explainLib.LOCAL_PROVIDER,
      fallback: true,
    };
  }
  return { ok: false, code: 'ai-failed', error: 'Satrine AI could not explain this right now. Check your Internet connection or the Tor shield, then try again.' };
}

// Right-click on a word without a selection: find the word under the pointer in the page.
async function pageWordAtPoint(tab, x, y) {
  if (!tab || !tab.wc || tab.wc.isDestroyed()) return '';
  const px = Number(x) || 0;
  const py = Number(y) || 0;
  try {
    const script = `((x, y) => {
      try {
        let node = null;
        let offset = 0;
        if (document.caretRangeFromPoint) {
          const range = document.caretRangeFromPoint(x, y);
          if (range) { node = range.startContainer; offset = range.startOffset; }
        }
        if (!node && document.caretPositionFromPoint) {
          const pos = document.caretPositionFromPoint(x, y);
          if (pos) { node = pos.offsetNode; offset = pos.offset; }
        }
        if (!node || node.nodeType !== 3) return '';
        const el = node.parentElement;
        if (!el || el.closest('#satrine-explain-host, input, textarea, [contenteditable=""], [contenteditable="true"]')) return '';
        const text = String(node.nodeValue || '');
        const isWord = (ch) => /[\\p{L}\\p{N}\\p{M}\\u2019'-]/u.test(ch);
        const at = Math.min(Math.max(0, offset), text.length);
        let start = at;
        let end = at;
        while (start > 0 && isWord(text[start - 1])) start -= 1;
        while (end < text.length && isWord(text[end])) end += 1;
        if (start === end) return '';
        return text.slice(start, end).replace(/^['\\u2019-]+|['\\u2019-]+$/g, '').slice(0, 60);
      } catch (_) { return ''; }
    })(${px}, ${py})`;
    const result = await Promise.race([
      tab.wc.executeJavaScript(script, true),
      new Promise((resolve) => setTimeout(() => resolve(''), 1200)),
    ]);
    const word = String(result || '').replace(/\s+/g, ' ').trim();
    // Words in any language work: Unicode letters, numbers and combining marks.
    return /^[\p{L}\p{N}][\p{L}\p{N}\p{M}\u2019'-]{0,59}$/u.test(word) ? word : '';
  } catch (_) { return ''; }
}

async function handleAiAsk(messages, { useContext = true, task = '' } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const lastUser = [...list].reverse().find((m) => m && m.role === 'user' && typeof m.content === 'string');
  const tab = tabs.get(activeTabId);
  // Translate This Page and other explicit actions pass their own text. They do not need Satrine
  // to attach the page again; the user already saw exactly what will be sent.
  const pageContext = useContext ? await getPageContext(tab) : { title: '', url: '', text: '', selection: '' };
  const contextWithSafety = {
    ...pageContext,
    safety: tab && tab.safety ? { title: tab.safety.title, why: tab.safety.why, advice: tab.safety.advice } : null,
  };
  // Plain-language help answers are built on this computer, so they work offline and never send secrets.
  // Explicit AI tasks such as Translate This Page skip these chat shortcuts and go to the AI service.
  if (lastUser && !task) {
    const askLib = getAssistLib();
    const question = String(lastUser.content || '').trim();
    if (/\b(what just happened|what happened|why did that happen|what was that)\b/i.test(question)) {
      const latest = activityLog[0];
      let text;
      if (latest) {
        text = `The last thing that happened was: ${latest.title}. ${latest.explanation || ''}`.trim();
        if (latest.detail) text += `\n\nDetails: ${latest.detail}`;
        if (latest.actions && latest.actions.length) text += `\n\nYou can choose: ${latest.actions.map((a) => a.label).join(', ')} in What Just Happened?.`;
        text += '\n\nOpen What Just Happened? from the toolbar or Help & Support to see more and take action.';
      } else {
        text = 'Nothing unusual has happened yet. If a tab closes, a popup is blocked, a download changes or a safety warning appears, Satrine records a plain-language note here.';
      }
      return { ok: true, text, provider: 'Satrine Simple Help (offline, private)', simpleHelp: true };
    }
    const whereReply = askLib.whereWasIReply(history, question, { now: Date.now() });
    if (whereReply) {
      return { ok: true, text: whereReply, provider: 'Where Was I? (local history, offline)', simpleHelp: true };
    }
    const simple = getHelpLib().simpleReplyFor(lastUser.content, { downloadDir: effectiveDownloadDir(), safety: contextWithSafety.safety });
    if (simple) {
      return { ok: true, text: simple, provider: 'Satrine Simple Help (offline, private)', simpleHelp: true };
    }
  }
  if (settings.aiEnabled === false) {
    return { ok: false, error: 'AI assistance is turned off. You can turn it on in Settings. Help & Support still has simple guides that work without AI.' };
  }

  if (activeRoute() !== 'direct' && !activeRouteReady()) {
    const route = activeRoute();
    const ready = route === 'tor' ? await waitForTorReady(20000) : await waitForVpnReady(30000);
    if (!ready) {
      return {
        ...buildLocalFallback({ messages: list, pageContext: contextWithSafety }),
        fallback: true,
        error: route === 'tor' ? 'Tor is not connected yet.' : 'Free VPN is not connected yet.',
      };
    }
  }

  const fetchImpl = aiSession ? aiSession.fetch.bind(aiSession) : fetch;
  let result;
  try {
    result = await askAI({ messages: list, pageContext, fetchImpl, simple: task === 'translate' ? false : task === 'explain' ? true : settings.simpleAi !== false });
  } catch (err) {
    result = { ok: false, unavailable: true, error: err.message };
  }
  if (result.unavailable) {
    return { ...buildLocalFallback({ messages: list, pageContext: contextWithSafety }), fallback: true, error: result.error };
  }
  return result;
}

// ---------------------------------------------------------------------------
// Context menus and app menu
// ---------------------------------------------------------------------------
function askAiFromSelection(text, autoSend = true) {
  notify('Opening Satrine AI...', 'info');
  // WebContentsViews sit above the window UI. The renderer opens the panel and resizes the view,
  // so wait one tick before sending the prompt to keep focus in the side panel.
  setTimeout(() => {
    if (win && !win.isDestroyed()) win.webContents.send('ai:prefill', { text, autoSend });
  }, 60);
}

async function showPageContextMenu(tab, params) {
  const template = [];
  const info = params && typeof params === 'object' ? params : {};
  const rawSelection = info.selectionText ? String(info.selectionText) : '';
  const hasSelection = Boolean(rawSelection.trim());
  const selection = rawSelection.trim().slice(0, 1500);
  const explainHere = explainItActive() && tab && !tab.newTab && /^https?:/i.test(tab.url);
  // Right-click on a word with no selection: find the word under the pointer.
  const word = explainHere && !hasSelection && !info.isEditable ? await pageWordAtPoint(tab, info.x, info.y) : '';
  if (explainHere && word) {
    const shown = word.length > 36 ? `${word.slice(0, 36)}…` : word;
    template.push(
      { label: `Explain “${shown}” in Simple Words`, click: () => { openExplainIt(tab, word); } },
      { type: 'separator' },
    );
  }
  if (info.linkURL && normalizeWebUrl(info.linkURL)) {
    const link = normalizeWebUrl(info.linkURL);
    template.push(
      { label: 'Open Link in New Tab', click: () => createTab(link, { private: tab.private, active: true }).catch(() => {}) },
      { label: 'Open Link in New Private Tab', click: () => createTab(link, { private: true, active: true }).catch(() => {}) },
      { label: 'Copy Link Address', click: () => clipboard.writeText(link) },
      { type: 'separator' },
    );
  }
  if (hasSelection) {
    if (explainHere) {
      template.push(
        { label: 'Explain it in Simple Words', click: () => { openExplainIt(tab, selection); } },
        { type: 'separator' },
      );
    }
    template.push(
      { label: 'Copy', click: () => clipboard.writeText(rawSelection) },
      { label: 'Ask Satrine AI About This', click: () => askAiFromSelection(`Explain this selected text:\n\n"${selection}"`, true) },
      { label: 'Check for Scam Signs', click: () => { try { if (win && !win.isDestroyed()) { win.webContents.send('ui:command', { command: 'open-scam-check', selection }); win.webContents.focus(); } } catch (_) { /* ignore */ } } },
      { type: 'separator' },
    );
  }
  if (info.isEditable) {
    template.push(
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
      { type: 'separator' },
    );
  }
  if (!info.linkURL && !hasSelection && !info.isEditable) {
    template.push(
      { label: 'Back', enabled: tab.canGoBack, click: () => tabAction('back', tab.id) },
      { label: 'Forward', enabled: tab.canGoForward, click: () => tabAction('forward', tab.id) },
      { label: 'Reload', click: () => tabAction('reload', tab.id) },
      { type: 'separator' },
      sideBySide.buildMenuItem(tab),
      { type: 'separator' },
      { label: 'Copy Page Address', click: () => clipboard.writeText(tab.url) },
      { label: 'Summarize This Page with Satrine AI', click: () => askAiFromSelection('Summarize this page and list its key points.', true) },
    );
  }
  if (!template.length) return;
  Menu.buildFromTemplate(template).popup({ window: win });
}

/** Accidental click protection: ask before closing several tabs at once. */
async function confirmTabClose(message) {
  if (!win || win.isDestroyed()) return true;
  try {
    const res = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'Close tabs?',
      message,
      detail: 'You can turn this question off in Settings under Accidental click protection. Closed tabs can also be restored from Satrine Rescue.',
      buttons: ['Close tabs', 'Keep them open'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    return res.response === 0;
  } catch (_) { return false; }
}

// The bookmarks bar's "More bookmarks" arrow opens this native menu with the bookmarks that do
// not fit in the bar. A native menu sits above web pages, so the page view never hides it.
function showBookmarkOverflowMenu(rawItems, pos = {}) {
  const items = bookmarkOverflowMenuItems(rawItems);
  if (!items.length) return { ok: false, error: 'No hidden bookmarks.' };
  const template = items.map((item) => ({
    label: item.title,
    ...(item.icon ? { icon: nativeImage.createFromDataURL(item.icon) } : {}),
    click: (_menuItem, _browserWindow, event) => {
      const newTab = Boolean(event && (event.ctrlKey || event.metaKey));
      sendCommand('open-bookmark-url', { url: item.url, newTab });
      if (win && !win.isDestroyed()) win.webContents.focus();
    },
  }));
  const menu = Menu.buildFromTemplate(template);
  const opts = { window: win };
  const x = Number(pos && pos.x);
  const y = Number(pos && pos.y);
  if (Number.isFinite(x) && Number.isFinite(y)) {
    opts.x = Math.max(0, Math.round(x));
    opts.y = Math.max(0, Math.round(y));
  }
  // Resolve when the menu closes, so the browser UI keeps aria-expanded="true" while it is open.
  return new Promise((resolve) => {
    menu.popup({ ...opts, callback: () => resolve({ ok: true, count: template.length }) });
  });
}

function showTabMenu(tabId) {
  const tab = tabs.get(tabId);
  if (!tab) return;
  const groupItems = [];
  if (tab.groupId) {
    const current = tabGroupById(tab.groupId);
    groupItems.push({ label: `Remove from Group${current ? ` “${current.name}”` : ''}`, click: () => ungroupTab(tab.id).catch(() => {}) });
  }
  const otherGroups = tabGroups.filter((group) => group.id !== tab.groupId);
  if (otherGroups.length) {
    groupItems.push({
      label: 'Add Tab to Group',
      submenu: otherGroups.map((group) => ({
        label: group.name,
        enabled: !tab.pinned,
        click: () => assignTabToGroup(tab.id, { groupId: group.id }).catch(() => {}),
      })),
    });
  }
  groupItems.push({
    label: 'New Group…',
    enabled: !tab.pinned,
    click: () => {
      if (tab.pinned) return;
      sendCommand('tab-new-group', { tabId: tab.id });
      if (win && !win.isDestroyed()) win.webContents.focus();
    },
  });
  const ids = [...tabs.keys()];
  const template = [
    { label: 'New Tab', click: () => createTab(NEWTAB_URL, { active: true }).catch(() => {}) },
    { label: 'New Private Tab', click: () => createTab(NEWTAB_URL, { private: true, active: true }).catch(() => {}) },
    { type: 'separator' },
    { label: 'Reload', click: () => tabAction('reload', tab.id) },
    { label: 'New Tor circuit for this site', enabled: Boolean(settings.torEnabled && torManager && torManager.status === 'connected' && /^https?:/i.test(tab.url || '')), click: () => { newTorCircuitForTab(tab).catch(() => {}); } },
    { label: 'Duplicate Tab', click: () => duplicateTab(tab).catch(() => {}) },
    { label: tab.pinned ? 'Unpin Tab' : 'Pin Tab', click: () => setTabPinned(tab.id, !tab.pinned).catch(() => {}) },
    { type: 'separator' },
    ...groupItems,
    { type: 'separator' },
    { label: 'Reopen Closed Tab', enabled: recentlyClosed.length > 0, click: () => reopenClosedTab().catch(() => {}) },
    { type: 'separator' },
    { label: 'Close Tab', click: () => closeTab(tab.id).catch(() => {}) },
    { label: 'Close Other Tabs', enabled: tabs.size > 1, click: () => { menuCloseOtherTabs(tab).catch(() => {}); } },
    { label: 'Close Tabs to the Right', enabled: ids.indexOf(tab.id) >= 0 && ids.indexOf(tab.id) < ids.length - 1, click: () => { menuCloseTabsToRight(tab).catch(() => {}); } },
  ];
  Menu.buildFromTemplate(advanced ? advanced.filterTabMenu(template, tab.id) : template).popup({ window: win });
}

// Ask Tor for a fresh circuit (SIGNAL NEWNYM) and reload the site on it.
async function newTorCircuitForTab(tab) {
  if (!settings.torEnabled) {
    notify('Turn on the Tor shield to get a new Tor circuit.', 'warning');
    return { ok: false, error: 'Tor is off.' };
  }
  if (!torManager || torManager.status !== 'connected') {
    notify('Tor is not connected yet. Try again when Tor is connected.', 'warning');
    return { ok: false, error: 'Tor is not connected.' };
  }
  const res = await torManager.newCircuit();
  if (!res || !res.ok) {
    notify((res && res.error) || 'Could not ask Tor for a new circuit.', 'warning');
    return { ok: false, error: res && res.error };
  }
  log(`New Tor circuit requested for ${tab && tab.url ? tab.url : 'the active site'}.`);
  notify('New Tor circuit requested. Reloading this site.', 'info');
  try {
    if (tab && tab.wc && !tab.wc.isDestroyed() && /^https?:/i.test(tab.url || '')) navigateTab(tab, tab.url);
  } catch (err) { log(`Tor circuit reload error: ${err.message}`); }
  return { ok: true };
}

function focusWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// Open a link passed by Windows (default browser) or by a second launch. Reuse an empty normal tab.
function openExternalUrl(rawUrl) {
  const url = normalizeWebUrl(rawUrl);
  if (!url) return false;
  if (!app.isReady() || !win || win.isDestroyed() || !normalSession || tabs.size === 0) {
    pendingLaunchUrl = url;
    return true;
  }
  focusWindow();
  const active = activeTabId ? tabs.get(activeTabId) : null;
  if (active && active.newTab && !active.private) {
    navigateTab(active, url);
    return true;
  }
  createTab(url, { active: true }).catch((err) => log(`Open link error: ${err.message}`));
  return true;
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => { createTab(NEWTAB_URL, { active: true }).then(() => { if (win) { win.webContents.focus(); sendCommand('focus-address'); } }).catch(() => {}); } },
        { label: 'New Private Tab', accelerator: 'CmdOrCtrl+Shift+N', click: () => { createTab(NEWTAB_URL, { private: true, active: true }).then(() => { if (win) { win.webContents.focus(); sendCommand('focus-address'); } }).catch(() => {}); } },
        { type: 'separator' },
        { label: 'Open PDF...', accelerator: 'CmdOrCtrl+O', click: () => sendCommand('open-pdf') },
        { type: 'separator' },
        { label: 'Focus Address Bar', accelerator: 'CmdOrCtrl+L', click: () => sendCommand('focus-address') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => { if (activeTabId) closeTab(activeTabId).catch(() => {}); } },
        { type: 'separator' },
        { label: 'Quit Satrine', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Find in Page', accelerator: 'CmdOrCtrl+F', click: () => sendCommand('find') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload', accelerator: 'CmdOrCtrl+R', click: () => { tabAction('reload').catch(() => {}); } },
        { label: 'Reload (Ignore Cache)', accelerator: 'CmdOrCtrl+Shift+R', click: () => { tabAction('hard-reload').catch(() => {}); } },
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: () => zoomActive('in') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => zoomActive('out') },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => zoomActive('reset') },
        { type: 'separator' },
        { label: 'Reading Mode', click: () => sendCommand('open-reader') },
        { label: 'Reading Comfort...', click: () => sendCommand('open-reading') },
        { type: 'separator' },
        { id: 'view-vertical-tabs', label: 'Vertical Tabs', type: 'checkbox', checked: Boolean(settings.verticalTabs), click: (item) => {
          settings.verticalTabs = Boolean(item.checked);
          try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
          sendCommand('vertical-tabs-changed');
          broadcast();
        } },
        { label: 'Toggle Full Screen', accelerator: 'F11', role: 'togglefullscreen' },
      ],
    },
    {
      label: 'History',
      submenu: [
        { label: 'Back', accelerator: 'Alt+Left', click: () => { tabAction('back').catch(() => {}); } },
        { label: 'Forward', accelerator: 'Alt+Right', click: () => { tabAction('forward').catch(() => {}); } },
        { label: 'Home', accelerator: 'Alt+Home', click: () => { tabAction('home').catch(() => {}); } },
        { type: 'separator' },
        { label: 'Show History', accelerator: 'CmdOrCtrl+H', click: () => sendCommand('open-history') },
        { label: 'Show Downloads', accelerator: 'CmdOrCtrl+J', click: () => sendCommand('open-downloads') },
      ],
    },
    {
      label: 'Bookmarks',
      submenu: [
        { label: 'Bookmark This Page', accelerator: 'CmdOrCtrl+D', click: () => bookmarkActivePage() },
        { label: 'Add Bookmark Manually...', click: () => sendCommand('open-bookmarks') },
        { label: 'Show Bookmarks', accelerator: 'CmdOrCtrl+Shift+O', click: () => sendCommand('open-bookmarks') },
        { label: 'Import Bookmarks...', click: () => sendCommand('open-import') },
      ],
    },
    {
      label: 'Advanced',
      submenu: [
        { label: 'Advanced Control Center', accelerator: 'CmdOrCtrl+Shift+E', click: () => sendCommand('open-advanced') },
        { label: 'Quick Commands...', accelerator: 'CmdOrCtrl+Shift+P', click: () => sendCommand('open-adv-palette') },
        { type: 'separator' },
        { label: 'Site Control Center', click: () => sendCommand('open-advanced', { tool: 'sites' }) },
        { label: 'Tracker Intelligence', click: () => sendCommand('open-advanced', { tool: 'trackers' }) },
        { label: 'Tab Command', click: () => sendCommand('open-advanced', { tool: 'tabs' }) },
        { label: 'Bookmark Intelligence', click: () => sendCommand('open-advanced', { tool: 'bookmarks' }) },
        { label: 'Cookie Control', click: () => sendCommand('open-advanced', { tool: 'cookies' }) },
        { type: 'separator' },
        { label: 'Extension Permissions', click: () => sendCommand('open-advanced', { tool: 'extensions' }) },
        { label: 'Interface Architect', click: () => sendCommand('open-advanced', { tool: 'interface' }) },
        { label: 'Performance Profiles', click: () => sendCommand('open-advanced', { tool: 'performance' }) },
        { label: 'Smart Containers', click: () => sendCommand('open-advanced', { tool: 'containers' }) },
        { label: 'Universal Display', click: () => sendCommand('open-advanced', { tool: 'display' }) },
        { type: 'separator' },
        { label: 'MultiView', click: () => sendCommand('open-advanced', { tool: 'multiview' }) },
        { label: 'Session Vault', click: () => sendCommand('open-advanced', { tool: 'sessions' }) },
        { label: 'Media Studio', click: () => sendCommand('open-advanced', { tool: 'media' }) },
        { label: 'Connection Inspector', click: () => sendCommand('open-advanced', { tool: 'connection' }) },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        { label: 'Ask Satrine AI', accelerator: 'Alt+A', click: () => sendCommand('toggle-ai') },
        { label: 'What Just Happened?', click: () => sendCommand('open-what-happened') },
        { label: 'Scam Alert Translator...', click: () => sendCommand('open-scam-check') },
        { label: 'Where Was I?...', click: () => sendCommand('open-where-was-i') },
        { label: 'Printable Help Center', click: () => sendCommand('open-printable-guides') },
        { label: 'Talk to Satrine (Voice)', click: () => sendCommand('toggle-voice') },
        { type: 'separator' },
        { label: 'Torrents', accelerator: 'CmdOrCtrl+Shift+D', click: () => sendCommand('open-torrents') },
        { label: 'Password Vault...', accelerator: 'CmdOrCtrl+Alt+P', click: () => sendCommand('open-passwords') },
        { type: 'separator' },
        { label: 'Settings', accelerator: 'Alt+S', click: () => sendCommand('open-settings') },
      ],
    },
    {
      label: 'Companion',
      submenu: [
        { label: 'My Notes', click: () => sendCommand('open-notes') },
        { label: 'Website Reminders', click: () => sendCommand('open-reminders') },
        { type: 'separator' },
        { label: 'Check This Website', click: () => sendCommand('open-site-check') },
        { label: 'Translate This Page...', click: () => sendCommand('open-translate') },
        { label: 'Read This Page to Me', click: () => sendCommand('open-read-aloud') },
        { type: 'separator' },
        { label: 'Permission Guardian', click: () => sendCommand('open-permissions') },
        { label: 'Privacy Checkup', click: () => sendCommand('open-privacy') },
        { type: 'separator' },
        { label: 'Family & Friends', click: () => sendCommand('open-family-connect') },
        { label: 'Learn As You Browse', click: () => sendCommand('open-learn') },
      ],
    },
    {
      label: 'Tabs',
      submenu: [
        { label: 'Next Tab', accelerator: 'Ctrl+Tab', click: () => { cycleTab(1).catch(() => {}); } },
        { label: 'Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: () => { cycleTab(-1).catch(() => {}); } },
        { label: 'Search Tabs…', accelerator: 'CmdOrCtrl+Shift+K', click: () => sendCommand('focus-tab-search') },
        { type: 'separator' },
        { id: 'tabs-duplicate', label: 'Duplicate Tab', click: () => { const tab = tabs.get(activeTabId); if (tab) duplicateTab(tab).catch(() => {}); } },
        { id: 'tabs-pin', label: 'Pin Tab', click: () => { const tab = tabs.get(activeTabId); if (tab && !tab.pinned) setTabPinned(tab.id, true).catch(() => {}); } },
        { id: 'tabs-unpin', label: 'Unpin Tab', click: () => { const tab = tabs.get(activeTabId); if (tab && tab.pinned) setTabPinned(tab.id, false).catch(() => {}); } },
        { id: 'tabs-new-group', label: 'Add Tab to New Group…', click: () => { const tab = tabs.get(activeTabId); if (tab && !tab.pinned) sendCommand('tab-new-group', { tabId: tab.id }); } },
        { id: 'tabs-remove-group', label: 'Remove Tab from Group', click: () => { const tab = tabs.get(activeTabId); if (tab && tab.groupId) ungroupTab(tab.id).catch(() => {}); } },
        { type: 'separator' },
        { id: 'tabs-reopen', label: 'Reopen Closed Tab', accelerator: 'CmdOrCtrl+Shift+T', enabled: false, click: () => { reopenClosedTab().catch(() => {}); } },
        { type: 'separator' },
        { id: 'tabs-close-others', label: 'Close Other Tabs', click: () => { menuCloseOtherTabs(tabs.get(activeTabId)).catch(() => {}); } },
        { id: 'tabs-close-right', label: 'Close Tabs to the Right', click: () => { menuCloseTabsToRight(tabs.get(activeTabId)).catch(() => {}); } },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Welcome to Satrine', click: () => sendCommand('open-welcome') },
        { label: 'Help & Support', accelerator: 'F1', click: () => sendCommand('open-help') },
        { type: 'separator' },
        { label: 'Forgotten Password Assistant', click: () => sendCommand('open-forgot') },
        { label: 'Satrine Rescue', click: () => sendCommand('open-rescue') },
        { label: 'Remember Me & Website Sessions', click: () => sendCommand('open-remember') },
        { label: 'Family Assist', click: () => sendCommand('open-family') },
        { type: 'separator' },
        { label: 'Back up my Satrine...', click: () => { createSatrineBackup().catch((err) => log(`backup menu error: ${err.message}`)); } },
        { label: 'Restore my Satrine...', click: () => { restoreSatrineBackupFromFile().catch((err) => log(`restore menu error: ${err.message}`)); } },
      ],
    },
  ];
  appMenu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(appMenu);
  syncTabMenu();
}

/** The application menu is built once; keep the Tabs menu enabled states in step with the active tab. */
function syncTabMenu() {
  if (!appMenu) return;
  const tab = tabs.get(activeTabId) || null;
  const ids = [...tabs.keys()];
  const setEnabled = (id, enabled) => {
    const item = appMenu.getMenuItemById(id);
    if (item) item.enabled = Boolean(enabled);
  };
  setEnabled('tabs-duplicate', Boolean(tab));
  setEnabled('tabs-pin', Boolean(tab && !tab.pinned));
  setEnabled('tabs-unpin', Boolean(tab && tab.pinned));
  setEnabled('tabs-new-group', Boolean(tab && !tab.pinned));
  setEnabled('tabs-remove-group', Boolean(tab && tab.groupId));
  setEnabled('tabs-reopen', recentlyClosed.length > 0);
  setEnabled('tabs-close-others', tabs.size > 1);
  setEnabled('tabs-close-right', Boolean(tab) && ids.indexOf(tab.id) >= 0 && ids.indexOf(tab.id) < ids.length - 1);
  const vtItem = appMenu.getMenuItemById('view-vertical-tabs');
  if (vtItem) vtItem.checked = Boolean(settings.verticalTabs);
}

async function zoomActive(direction) {
  const tab = tabs.get(activeTabId);
  if (!tab) return;
  try {
    const current = tab.wc.getZoomFactor();
    let next = current;
    if (direction === 'in') next = Math.min(2.5, current + 0.1);
    else if (direction === 'out') next = Math.max(0.5, current - 0.1);
    else next = 1;
    tab.wc.setZoomFactor(next);
    if (direction === 'in' && next > current) trackExperience('zoomInCount');
    notify(`Zoom ${Math.round(next * 100)}%`, 'info');
  } catch (err) {
    log(`zoom error: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Built-in torrents
// ---------------------------------------------------------------------------
function torrentStatePayload() {
  return {
    blocked: Boolean(settings.torEnabled),
    torEnabled: Boolean(settings.torEnabled),
    torStatus: torManager ? torManager.status : 'stopped',
    downloadDir: effectiveTorrentDir(),
    items: torrentManager ? torrentManager.list() : [],
    sourcesCheckedAt: SOURCES_CHECKED_AT,
    legalSources: LEGAL_SOURCES,
    featured: FEATURED_TORRENTS,
  };
}

function isTorrentsTab(tab) {
  if (!tab) return false;
  try { return isTorrentsUrl(tab.wc.getURL()); } catch (_) { return false; }
}

function sendTorrentStateToTabs() {
  if (!win || win.isDestroyed()) return;
  const payload = torrentStatePayload();
  for (const tab of tabs.values()) {
    if (tab.wc.isDestroyed() || !isTorrentsTab(tab)) continue;
    try { tab.wc.send('torrents:state', payload); } catch (err) { log(`torrent state send error: ${err.message}`); }
  }
}

function torrentTabForSender(event) {
  for (const tab of tabs.values()) {
    if (!tab.wc.isDestroyed() && tab.wc === event.sender) return tab;
  }
  return null;
}

function isTrustedTorrentSender(event) {
  if (!isMainFrameEvent(event) || !torrentTabForSender(event)) return false;
  try {
    const u = new URL(event.senderFrame.url);
    return u.protocol === 'satrine:' && u.hostname === 'torrents';
  } catch (_) { return false; }
}

function openTorrentsTab() {
  const existing = [...tabs.values()].find((tab) => isTorrentsTab(tab) || isTorrentsUrl(tab.url));
  if (existing) {
    activateTab(existing.id);
    sendTorrentStateToTabs();
    return { ok: true, tabId: existing.id };
  }
  createTab(TORRENTS_URL, { active: true })
    .then(() => sendTorrentStateToTabs())
    .catch((err) => log(`open torrents error: ${err.message}`));
  return { ok: true };
}

async function openWelcomeTab() {
  const existing = [...tabs.values()].find((tab) => isWelcomeUrl(tab.url));
  const source = tabs.get(activeTabId);
  const returnTab = source && !isWelcomeUrl(source.url) ? source : null;
  if (existing) {
    if (returnTab) existing.welcomeReturnId = returnTab.id;
    activateTab(existing.id);
    return { ok: true, tabId: existing.id };
  }
  // Open the Welcome page in the same normal or private session as the tab it will return to.
  const created = await createTab(WELCOME_URL, { active: true, private: Boolean(returnTab && returnTab.private) })
    .catch((err) => { log(`open welcome error: ${err.message}`); return null; });
  if (!created) return { ok: false };
  if (returnTab) created.welcomeReturnId = returnTab.id;
  return { ok: true, tabId: created.id };
}

async function openTorrentFolder(id) {
  try {
    const fallbackDir = ensureFolder(effectiveTorrentDir());
    if (id && torrentManager) {
      const record = torrentManager.getRecord(id);
      if (record) {
        const saved = record.savePath ? path.resolve(record.savePath) : '';
        if (saved && fs.existsSync(saved)) {
          if (fs.statSync(saved).isDirectory()) {
            const error = await shell.openPath(saved);
            return { ok: !error, error: error || null };
          }
          shell.showItemInFolder(saved);
          return { ok: true };
        }
        const folder = torrentManager.baseDirFor(record);
        if (folder && fs.existsSync(folder)) {
          const error = await shell.openPath(folder);
          return { ok: !error, error: error || null };
        }
      }
    }
    const error = await shell.openPath(fallbackDir);
    return { ok: !error, error: error || null };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function setupTorrents() {
  try {
    const defaultDir = effectiveTorrentDir();
    torrentManager = new TorrentManager({
      downloadDir: defaultDir,
      storeFile: path.join(USER_DATA_DIR, 'torrents.json'),
      getTorEnabled: () => Boolean(settings.torEnabled),
      log: (line) => log(line),
    });
    torrentManager.on('change', () => sendTorrentStateToTabs());
    log(`Torrents ready. Save folder: ${defaultDir}`);
  } catch (err) {
    log(`Torrent manager setup error: ${err.message}`);
    torrentManager = null;
  }
}

// ---------------------------------------------------------------------------
// Default browser
// ---------------------------------------------------------------------------
function ensureDefaultBrowserRegistration() {
  if (process.platform !== 'win32') return Promise.resolve({ ok: false, changed: false });
  if (!defaultRegistrationPromise) {
    defaultRegistrationPromise = Promise.resolve()
      .then(() => getDefaultBrowserLib().registerBrowser({
        isPackaged: app.isPackaged,
        // A single-file standalone exe unpacks itself to a temp folder. Register the original exe, not the temp copy.
        execPath: path.resolve(process.env.PORTABLE_EXECUTABLE_FILE || process.execPath),
        appDir: __dirname,
        description: 'Satrine Browser - Designed for the Way You Browse. Private browser with Tor shield, free Cloudflare WARP VPN, Satine search and built-in torrents',
      }))
      .then((res) => {
        if (!res.ok) log(`Default browser registration error: ${res.error || 'unknown error'}`);
        else if (res.changed) log('Registered Satrine in Windows Default apps.');
        return res;
      })
      .catch((err) => {
        log(`Default browser registration error: ${err.message}`);
        return { ok: false, changed: false, error: err.message };
      })
      .finally(() => { defaultRegistrationPromise = null; });
  }
  return defaultRegistrationPromise;
}

async function refreshDefaultBrowserState() {
  if (process.platform !== 'win32') {
    defaultBrowser.checked = true;
    defaultBrowser.supported = false;
    broadcast();
    return false;
  }
  if (defaultRefreshRunning) return defaultBrowser.isDefault;
  defaultRefreshRunning = true;
  try {
    const firstCheck = !defaultBrowser.checked;
    const wasDefault = defaultBrowser.isDefault;
    const isDefault = await getDefaultBrowserLib().isDefaultBrowser();
    defaultBrowser.checked = true;
    defaultBrowser.isDefault = isDefault;
    if (!firstCheck && !wasDefault && isDefault) notify('Satrine is now your default browser.', 'success');
    broadcast();
    return isDefault;
  } catch (err) {
    log(`Default browser check error: ${err.message}`);
    defaultBrowser.checked = true;
    broadcast();
    return defaultBrowser.isDefault;
  } finally {
    defaultRefreshRunning = false;
  }
}

// ---------------------------------------------------------------------------
// Password manager helpers
// ---------------------------------------------------------------------------

/** Assess a popup page body with the same heuristics used for normal tabs. */
async function popupContentWarning(wc, url) {
  const info = await readPageSafetyInfo(wc);
  if (!info || wc.isDestroyed()) return null;
  try {
    return getSafeBrowsingLib().assessContent({
      url, title: info.title || '', text: info.text || '', hasPasswordField: Boolean(info.hasPasswordField),
    });
  } catch (_) { return null; }
}

/**
 * Track child popup windows (window.open) so normal-tab sign-in popups can use the password
 * manager. Popups also get the same window-open policy and Safe Browsing checks as tabs:
 * a flagged address or page closes the popup and reopens it as a normal tab, where the
 * warning and its Go back button work.
 */
function watchPopupOpener(wc, isPrivate, openerTabId = null) {
  wc.on('did-create-window', (childWindow) => {
    if (!childWindow || childWindow.isDestroyed()) return;
    const childWc = childWindow.webContents;
    const owner = openerTabId || (() => {
      for (const tab of tabs.values()) {
        if (!tab.wc.isDestroyed() && tab.wc === wc) return tab.id;
      }
      return null;
    })();
    const isChildPrivate = Boolean(isPrivate);
    popupPages.set(childWc, { private: isChildPrivate });

    // Nested popups use the same open policy as tabs and first-level popups.
    childWc.setWindowOpenHandler((details) => handleWindowOpenPolicy(details, {
      isPrivate: isChildPrivate,
      ses: childWc.session,
      openerTabId: owner,
      parentWindow: BrowserWindow.fromWebContents(childWc) || childWindow,
    }));

    let blankCheckTimer = null;
    childWc.once('destroyed', () => { if (blankCheckTimer) clearTimeout(blankCheckTimer); });

    const closeBlankScamPopup = async () => {
      const warningInfo = await popupContentWarning(childWc, 'http://popup.invalid/');
      if (!warningInfo || childWindow.isDestroyed()) return;
      try { childWindow.close(); } catch (_) { /* ignore */ }
      notify(`Satrine closed a popup that tried to show a scam page: ${warningInfo.title}`, 'warning');
    };

    const blockPopupNavigation = (event, url) => {
      const warningInfo = popupUrlSafetyWarning(url);
      if (!warningInfo) return;
      event.preventDefault();
      showPopupBlockedWarning(url, warningInfo, owner, isChildPrivate);
      try { childWindow.close(); } catch (_) { /* ignore */ }
    };
    childWc.on('will-navigate', (event, url) => { blockPopupNavigation(event, url); });
    childWc.on('will-redirect', (event, url, _isInPlace, isMainFrame) => {
      if (isMainFrame === false) return;
      blockPopupNavigation(event, url);
    });
    childWc.on('did-finish-load', async () => {
      let url = '';
      try { url = childWc.getURL(); } catch (_) { return; }
      if (childWindow.isDestroyed()) return;
      const isHttp = /^https?:/i.test(url);
      const isBlank = url === 'about:blank';
      if (!isHttp && !isBlank) return;
      if (isBlank) {
        // Some popups write content straight into about:blank. Check now and again after scripts run.
        await closeBlankScamPopup();
        if (blankCheckTimer) clearTimeout(blankCheckTimer);
        blankCheckTimer = setTimeout(() => {
          if (childWindow.isDestroyed() || childWc.isDestroyed()) return;
          try { if (childWc.getURL() === 'about:blank') closeBlankScamPopup(); } catch (_) { /* ignore */ }
        }, 1500);
        return;
      }
      if (!isChildPrivate && owner) {
        const opener = tabs.get(owner);
        if (opener && opener.allowedSafetyUrls && opener.allowedSafetyUrls.has(url)) return;
      }
      const warningInfo = await popupContentWarning(childWc, url);
      if (warningInfo && !childWindow.isDestroyed()) {
        try { childWindow.close(); } catch (_) { /* ignore */ }
        createTab(url, { private: isChildPrivate, active: true }).catch(() => {});
      }
    });

    watchPopupOpener(childWc, isChildPrivate, owner);
  });
}

function pageForSenderEvent(event) {
  if (!isMainFrameEvent(event)) return null;
  let tab = null;
  for (const candidate of tabs.values()) {
    if (!candidate.wc.isDestroyed() && candidate.wc === event.sender) { tab = candidate; break; }
  }
  if (!tab) {
    const info = popupPages.get(event.sender);
    if (!info) return null;
    tab = { private: Boolean(info.private) };
  }
  try {
    const url = new URL(event.senderFrame.url || event.sender.getURL());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return { tab, url };
  } catch (_) { return null; }
}

// ---------------------------------------------------------------------------
// Extensions helpers
// ---------------------------------------------------------------------------
function normalizeExtensionPath(dirPath) {
  try { return path.resolve(String(dirPath || '')); } catch (_) { return ''; }
}

function loadedExtensionList() {
  try { return normalSession ? normalSession.extensions.getAllExtensions() : []; } catch (_) { return []; }
}

function findLoadedExtension(normalizedPath) {
  return loadedExtensionList().find((ext) => normalizeExtensionPath(ext.path) === normalizedPath) || null;
}

async function refreshExtensionStatuses() {
  const result = [];
  for (const item of settings.extensionPaths || []) {
    const normalized = normalizeExtensionPath(item);
    if (!normalized) continue;
    const ext = findLoadedExtension(normalized);
    let error = extensionErrors.get(normalized) || null;
    if (!ext && !error) {
      if (!fs.existsSync(path.join(normalized, 'manifest.json'))) error = 'That folder has no manifest.json file.';
      else if (!normalSession) error = 'Browser session is not ready.';
    }
    result.push({
      path: normalized,
      name: ext ? ext.name : (path.basename(normalized) || normalized),
      version: ext ? ext.version : '',
      id: ext ? ext.id : '',
      loaded: Boolean(ext),
      error,
    });
  }
  return result;
}

async function loadExtensionDirectory(dirPath, persist = false) {
  const normalized = normalizeExtensionPath(dirPath);
  if (!normalized) return { ok: false, error: 'Choose an extension folder.' };
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(normalized, 'manifest.json'), 'utf8'));
  } catch (err) {
    const message = err && err.code === 'ENOENT'
      ? 'That folder has no manifest.json file. Choose an unpacked extension folder.'
      : `Could not read manifest.json: ${err.message}`;
    extensionErrors.set(normalized, message);
    return { ok: false, error: message };
  }
  if (!manifest || typeof manifest.name !== 'string' || !manifest.name.trim() || !manifest.version || !manifest.manifest_version) {
    const message = 'manifest.json is missing name, version or manifest_version.';
    extensionErrors.set(normalized, message);
    return { ok: false, error: message };
  }
  if (!normalSession) return { ok: false, error: 'Browser session is not ready.' };
  try {
    let ext = findLoadedExtension(normalized);
    // Least privilege: extensions load without blanket file:// access.
    if (!ext) ext = await normalSession.loadExtension(normalized);
    extensionErrors.delete(normalized);
    if (persist && !settings.extensionPaths.includes(normalized)) {
      settings.extensionPaths = [...settings.extensionPaths, normalized];
      settingsStore.set(settings);
      broadcast();
    }
    const info = findLoadedExtension(normalized) || ext;
    return {
      ok: true,
      extension: { path: normalized, name: info.name || manifest.name, version: info.version || String(manifest.version), id: info.id || '', loaded: Boolean(info) },
    };
  } catch (err) {
    const message = (err && err.message) ? err.message : 'Electron could not load this extension.';
    extensionErrors.set(normalized, message);
    log(`Extension load error (${normalized}): ${message}`);
    return { ok: false, error: message };
  }
}

async function loadConfiguredExtensions() {
  for (const dir of settings.extensionPaths || []) {
    if (advanced && advanced.isExtensionDisabled(normalizeExtensionPath(dir))) { log(`Extension disabled by user: ${dir}`); continue; }
    const res = await loadExtensionDirectory(dir);
    if (res.ok) log(`Extension loaded: ${res.extension.name} ${res.extension.version || ''}`.trim());
    else log(`Extension failed (${dir}): ${res.error}`);
  }
}

// ---------------------------------------------------------------------------
// Settings, session, Rescue, Remember Me and Family Assist helpers
// ---------------------------------------------------------------------------
function customSearch() {
  return { name: settings.customSearchName, url: settings.customSearchUrl };
}
function sanitizeSettingValue(key, value) {
  if (BOOL_SETTING_KEYS.includes(key)) return { ok: true, value: Boolean(value) };
  if (key === 'experienceMode') {
    return EXPERIENCE_MODES.includes(value) ? { ok: true, value } : { ok: false, error: 'Choose Easy, Standard or Advanced mode.' };
  }
  if (key === 'textSize' || key === 'interfaceScale') {
    return SIZE_LEVELS.includes(value) ? { ok: true, value } : { ok: false, error: 'Choose Small, Normal, Large or Extra large.' };
  }
  if (key === 'textSpacing') return TEXT_SPACING_OPTIONS.includes(value) ? { ok: true, value } : { ok: false, error: 'Choose Normal, Comfortable or Wide spacing.' };
  if (key === 'navigationLayout') return NAV_LAYOUTS.includes(value) ? { ok: true, value } : { ok: false, error: 'Choose Full or Simple navigation.' };
  if (key === 'notifications') return NOTIFY_PREFS.includes(value) ? { ok: true, value } : { ok: false, error: 'Choose All messages or Important messages only.' };
  if (key === 'vaultAutoLockMinutes') {
    const mins = Number(value);
    return VAULT_AUTOLOCK_OPTIONS.includes(mins) ? { ok: true, value: mins } : { ok: false, error: 'Choose 0, 1, 5, 15 or 30 minutes.' };
  }
  if (key === 'weatherCity') return { ok: true, value: String(value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80) };
  if (key === 'searchEngine') {
    const id = normalizeSearchEngine(value, null);
    return id ? { ok: true, value: id } : { ok: false, error: 'Choose Satine, DuckDuckGo, Google, Bing, Brave Search, Startpage, Ecosia, Yahoo or Custom search.' };
  }
  if (key === 'updateChannel') return value === 'beta' || value === 'stable' ? { ok: true, value } : { ok: false, error: 'Choose the Stable or Beta update channel.' };
  if (key === 'customSearchName') return { ok: true, value: String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 30) };
  if (key === 'customSearchUrl') {
    const cleaned = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, '').replace(/[\t\r\n]/g, '').trim().slice(0, 500);
    if (cleaned && !cleanCustomSearch({ name: 'x', url: cleaned })) return { ok: false, error: 'Enter an https search address with %s where the search words go, for example https://example.com/search?q=%s.' };
    return { ok: true, value: cleaned };
  }
  if (key === 'dashboard') {
    const src = value && typeof value === 'object' ? value : {};
    const out = { ...DEFAULT_DASHBOARD };
    for (const name of Object.keys(DEFAULT_DASHBOARD)) {
      if (Object.prototype.hasOwnProperty.call(src, name)) out[name] = Boolean(src[name]);
    }
    return { ok: true, value: out };
  }
  if (key === 'ttsRate') {
    const rate = Number(value);
    return Number.isFinite(rate) && rate >= 0.5 && rate <= 2 ? { ok: true, value: Math.round(rate * 100) / 100 } : { ok: false, error: 'Choose a reading speed between 0.5 and 2.' };
  }
  if (key === 'ttsVoice') return { ok: true, value: String(value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 300) };
  if (key === 'familyLinks') return { ok: true, value: getCompanionLib().cleanFamilyLinks(value) };
  if (key === 'learnedLessons') return { ok: true, value: getCompanionLib().cleanLearnedLessons(value) };
  if (key === 'quickLinks') return { ok: true, value: getQuickLinksLib().cleanQuickLinks(value) };
  if (key === 'quickShortcuts') return { ok: true, value: getQuickLinksLib().cleanQuickShortcuts(value) };
  if (key === 'quickHidden') return { ok: true, value: getQuickLinksLib().cleanQuickHidden(value) };
  if (key === 'theme') return { ok: true, value: THEMES.includes(value) ? value : 'space' };
  if (key === 'themeAccent') return { ok: true, value: normalizeAccent(value) };
  if (key === 'homepage') return { ok: true, value: String(value || '').trim().slice(0, 1000) };
  return { ok: false, error: 'Unknown setting.' };
}

const APPEARANCE_KEYS = ['theme', 'themeAccent', 'experienceMode', 'textSize', 'interfaceScale', 'highContrast', 'reducedMotion', 'readableFont', 'textSpacing', 'navigationLayout', 'bigButtons', 'quietMode'];
const PAGE_STYLE_KEYS = [...APPEARANCE_KEYS, 'showShortcuts', 'aiEnabled', 'simpleAi', 'passwordManagement']; 

/** Apply one validated setting. Side effects keep tabs, built-in pages and undo history in sync.
 *  batch: the caller (Restore to default) saves, applies the theme, sends to tabs and broadcasts once at the end. */
function applySettingValue(key, value, { record = true, batch = false } = {}) {
  const checked = sanitizeSettingValue(key, value);
  if (!checked.ok) return checked;
  const previous = settings[key];
  const next = checked.value;
  if (record && settingHistory) settingHistory.record(key, SETTING_LABELS[key] || key, previous, next);
  settings[key] = next;
  if (key === 'theme' && previous !== next) settings.themeAccent = '';
  // MultiView belongs to Advanced Mode. Leaving Advanced Mode stops the live pane layout, so Easy
  // and Standard Mode never show panes without the MultiView bar; saved layouts stay.
  if (key === 'experienceMode' && next !== 'advanced' && advanced && typeof advanced.isMultiViewActive === 'function' && advanced.isMultiViewActive()) {
    try { advanced.stopMultiView(); } catch (err) { log(`MultiView stop on mode change: ${err.message}`); }
  }
  if (!batch) {
    try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
    if (PAGE_STYLE_KEYS.includes(key)) sendThemeToTabs();
    if (key === 'experienceMode' || key === 'explainIt') sendExplainConfigToTabs();
    if (key === 'experienceMode' && advanced && typeof advanced.sendGestureModeToAllTabs === 'function') {
      try { advanced.sendGestureModeToAllTabs(); } catch (err) { log(`gesture mode sync: ${err.message}`); }
    }
    if (key === 'theme') applyNativeThemeChrome();
    if (key === 'searchEngine' || key === 'customSearchName' || key === 'customSearchUrl') sendThemeToTabs();
    if (key === 'textSize') applyTextSizeToAllTabs();
  }
  // Leaving the Beta channel drops a beta update that was offered but not downloaded or installed.
  if (key === 'updateChannel' && next === 'stable' && pendingUpdate && updaterLib.isPrereleaseVersion(pendingUpdate.version)) {
    pendingUpdate = null;
    verifiedUpdateFile = '';
    updateState = {
      ...updateState, status: 'idle', latestVersion: '', notes: '', publishedAt: '', progress: 0, receivedBytes: 0,
      totalBytes: 0, error: '', fileName: '', verified: false, installing: false,
    };
    broadcastUpdate();
  }
  if (key === 'weatherCity') weatherCache = { city: '', at: 0, data: null };
  if (key === 'voiceEnabled' && !next) stopVoiceListening();
  if (key === 'autoUpdateCheck') { if (next) startAutoUpdateChecks(1200); else stopAutoUpdateChecks(); }
  if (key === 'blockAds' && previous !== next) {
    reloadWebTabsForAdblockChange();
    if (next && adblocker) setTimeout(() => { if (settings.blockAds !== false && adblocker && adblocker.shouldRefresh()) refreshAdblockLists('enabled'); }, 1500);
  }
  if (record && key === 'experienceMode' && previous === 'easy' && next !== 'easy') trackExperience('easyModeSwitches');
  if (record && APPEARANCE_KEYS.includes(key) && JSON.stringify(previous) !== JSON.stringify(next)) {
    recordActivity('appearance', {
      title: 'Browser appearance changed',
      detail: `${SETTING_LABELS[key] || key} changed. You can change it back in Settings or Reading Comfort.`,
      actions: [{ action: 'open-reading', label: 'Open Reading Comfort' }, { action: 'open-settings', label: 'Open Settings' }],
    });
  }
  if (!batch) broadcast();
  return { ok: true, settings };
}

// Settings that are not reset by Restore to default: the onboarding markers, the microphone
// permission, added extensions, Remember Me trusted websites, the Tor / Free VPN route choices
// and personal items (Quick Shortcuts, Quick Links, Family & Friends links, learned lessons).
const RESTORE_KEEP_KEYS = ['firstRunComplete', 'welcomeSeen', 'voicePermissionGranted', 'extensionPaths', 'trustedSites', 'torEnabled', 'vpnEnabled', 'quickShortcuts', 'quickLinks', 'familyLinks', 'learnedLessons'];

/** Put the theme and every other Satrine setting back to its default value (DEFAULT_SETTINGS). */
async function restoreDefaultSettings() {
  const clone = (value) => (value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value);
  let changed = 0;
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (RESTORE_KEEP_KEYS.includes(key) || key.startsWith('themeBackground')) continue;
    const fallback = clone(DEFAULT_SETTINGS[key]);
    if (JSON.stringify(settings[key]) === JSON.stringify(fallback)) continue;
    if (key === 'downloadDir' || key === 'torrentSaveDir') {
      settings[key] = fallback;
      changed += 1;
      continue;
    }
    // No per-key undo entries, activity rows, saves or broadcasts: Restore to default is one
    // batch with one save, one theme update and one broadcast below.
    const res = applySettingValue(key, fallback, { record: false, batch: true });
    if (res && res.ok) changed += 1;
  }
  // The theme background image is a file plus three settings; remove both.
  if (settings.themeBackground || settings.themeBackgroundName || settings.themeBackgroundVersion) {
    try { await fs.promises.rm(THEME_BACKGROUND_FILE, { force: true }); } catch (err) { log(`Theme background remove error: ${err.message}`); }
    settings.themeBackground = '';
    settings.themeBackgroundName = '';
    settings.themeBackgroundVersion = 0;
    changed += 1;
  }
  try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
  applyNativeThemeChrome();
  sendThemeToTabs();
  applyTextSizeToAllTabs();
  sendExplainConfigToTabs();
  broadcast();
  return { ok: true, changed, message: 'Theme and settings were restored to their default values.', settings, theme: themePayload() };
}

/** Build and save the one-file Satrine backup: bookmarks, favorites, history, notes, reminders and settings. */
async function createSatrineBackup() {
  if (!win || win.isDestroyed()) return { ok: false, error: 'Not allowed.' };
  const lib = getBackupLib();
  const backup = lib.buildBackup({ bookmarks, history, notes, reminders, settings, appVersion: app.getVersion() });
  let picked;
  try {
    const stamp = new Date().toISOString().slice(0, 10);
    picked = await dialog.showSaveDialog(win, {
      title: 'Back up my Satrine',
      defaultPath: path.join(app.getPath('documents'), `satrine-backup-${stamp}.json`),
      filters: [{ name: 'Satrine backup', extensions: ['json'] }],
    });
  } catch (_) { return { ok: false, error: 'Could not open the save window.' }; }
  if (!picked || picked.canceled || !picked.filePath) return { ok: false, canceled: true };
  const fileName = path.basename(picked.filePath);
  try {
    await fs.promises.writeFile(picked.filePath, JSON.stringify(backup, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    log(`backup save error: ${err.message}`);
    return { ok: false, error: 'Could not save the backup file. Check the folder and try again.' };
  }
  const message = `Satrine backup saved: ${lib.describeCounts(backup.counts)} in ${fileName}. Saved passwords are not in this file.`;
  notify(message, 'success');
  return { ok: true, fileName, counts: backup.counts, message };
}

/** Merge a Satrine backup into the data on this computer and apply its settings. */
function applySatrineBackup(backup) {
  const lib = getBackupLib();
  const now = Date.now();
  const bm = lib.mergeBookmarksForRestore(bookmarks, backup.bookmarks, now);
  bookmarks = bm.bookmarks;
  if (bm.added || bm.updated) saveBookmarks();
  const hist = lib.mergeHistoryForRestore(history, backup.history, HISTORY_LIMIT, now);
  history = hist.history;
  if (hist.added) saveHistory();
  const nt = lib.mergeNotesForRestore(notes, backup.notes, now);
  notes = nt.notes;
  if (nt.added) saveNotes();
  const rm = lib.mergeRemindersForRestore(reminders, backup.reminders, now);
  reminders = rm.reminders;
  if (rm.added) saveReminders();
  const fromBackup = lib.pickRestorableSettings(backup.settings, Object.keys(DEFAULT_SETTINGS));
  let settingsRestored = 0;
  for (const key of Object.keys(fromBackup)) {
    // One batch: one save, one theme update and one broadcast below (the Restore to default pattern).
    // Only settings whose value changed are counted in the result message.
    const before = JSON.stringify(settings[key]);
    const res = applySettingValue(key, fromBackup[key], { record: false, batch: true });
    if (res && res.ok && JSON.stringify(settings[key]) !== before) settingsRestored += 1;
  }
  if (settingsRestored) {
    try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
    applyNativeThemeChrome();
    sendThemeToTabs();
    applyTextSizeToAllTabs();
    sendExplainConfigToTabs();
  }
  const restored = { bookmarks: bm.added, favorites: bm.favorites, history: hist.added, notes: nt.added, reminders: rm.added, settings: settingsRestored };
  const message = `Restored ${lib.describeCounts(restored)}.`;
  notify(message, 'success');
  broadcast();
  return { ok: true, restored, message };
}

/** Pick a Satrine backup file, confirm, and restore it without deleting data added after the backup. */
async function restoreSatrineBackupFromFile() {
  if (!win || win.isDestroyed()) return { ok: false, error: 'Not allowed.' };
  const lib = getBackupLib();
  let picked;
  try {
    picked = await dialog.showOpenDialog(win, {
      title: 'Restore my Satrine',
      properties: ['openFile'],
      filters: [{ name: 'Satrine backup', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }],
    });
  } catch (_) { return { ok: false, error: 'Could not open the file window.' }; }
  if (!picked || picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, canceled: true };
  let parsed;
  try {
    const stat = await fs.promises.stat(picked.filePaths[0]);
    if (!stat.isFile() || stat.size <= 0) return { ok: false, error: 'That backup file is empty.' };
    if (stat.size > lib.MAX_BACKUP_BYTES) return { ok: false, error: 'That file is too large to be a Satrine backup.' };
    parsed = lib.parseBackup(await fs.promises.readFile(picked.filePaths[0], 'utf8'));
  } catch (err) {
    log(`backup read error: ${err.message}`);
    return { ok: false, error: 'Could not read that backup file.' };
  }
  if (!parsed.ok) return parsed;
  const backup = parsed.backup;
  let when = 'an unknown date';
  if (backup.exportedAt) {
    try { when = new Date(backup.exportedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { when = backup.exportedAt; }
  }
  try {
    const confirm = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'Restore my Satrine?',
      message: 'Add this backup to Satrine?',
      detail: `Backup from ${when}: ${lib.describeCounts(backup.counts)}.\n\nSatrine adds bookmarks and homepage favorites, history, notes and reminders that are not here yet, and applies the settings saved in the backup. Items already on this computer stay. Saved passwords are not changed: the Password Vault uses its own password-protected backup (Back up vault... and Restore vault backup...).`,
      buttons: ['Restore my Satrine', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (!confirm || confirm.response !== 0) return { ok: false, canceled: true };
  } catch (_) { return { ok: false, error: 'Could not show the restore question.' }; }
  try {
    return applySatrineBackup(backup);
  } catch (err) {
    log(`backup restore error: ${err.message}`);
    return { ok: false, error: 'Could not restore that Satrine backup.' };
  }
}

function completeFirstRun(draft) {
  const source = draft && typeof draft === 'object' ? draft : {};
  const keys = ['experienceMode', 'textSize', 'interfaceScale', 'theme', 'highContrast', 'reducedMotion', 'showShortcuts', 'passwordManagement', 'aiEnabled', 'simpleAi', 'readableFont', 'textSpacing', 'voiceEnabled', 'notifications', 'experienceLearning', 'homepage', 'searchEngine', 'vaultAutoLockMinutes'];
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(source, key)) applySettingValue(key, source[key], { record: false });
  }
  settings.firstRunComplete = true;
  try { settingsStore.set(settings); } catch (err) { log(`first-run save error: ${err.message}`); }
  applyNativeThemeChrome();
  sendThemeToTabs();
  broadcast();
  return { ok: true, settings };
}

function readSessionFile() {
  try {
    if (!fs.existsSync(SESSION_FILE)) return { tabs: [], groups: [] };
    const raw = JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    const rescueLib = getRescueLib();
    const tabsList = rescueLib.cleanSessionTabs(raw && raw.tabs ? raw.tabs : []);
    return { tabs: tabsList, groups: rescueLib.cleanSessionGroups(raw && raw.groups ? raw.groups : [], tabsList) };
  } catch (_) { return { tabs: [], groups: [] }; }
}

function readSessionSnapshot() {
  return readSessionFile().tabs;
}

function writeSessionSnapshot(list, groups = []) {
  try {
    const rescueLib = getRescueLib();
    const tabsList = rescueLib.cleanSessionTabs(list);
    const groupsList = rescueLib.cleanSessionGroups(groups, tabsList);
    const tmp = `${SESSION_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 2, savedAt: Date.now(), tabs: tabsList, groups: groupsList }), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, SESSION_FILE);
  } catch (err) { log(`session snapshot error: ${err.message}`); }
}

function openWebTabsForSnapshot() {
  return [...tabs.values()]
    .filter((tab) => tab && !tab.private && !tab.newTab && /^https?:/i.test(tab.url))
    .map((tab) => ({ url: tab.url, title: tab.title, pinned: Boolean(tab.pinned), groupId: tab.groupId || null }));
}

function saveSessionBeforeClose() {
  writeSessionSnapshot(openWebTabsForSnapshot(), tabGroups);
}

function saveSessionSnapshotSoon() {
  if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = null;
    if (win && !win.isDestroyed()) writeSessionSnapshot(openWebTabsForSnapshot(), tabGroups);
  }, 700);
}

function restorableSessionTabs() {
  const all = [...readSessionSnapshot(), ...previousSession];
  const out = [];
  const seen = new Set();
  for (const tab of all) {
    if (!tab || !tab.url || seen.has(tab.url)) continue;
    seen.add(tab.url);
    out.push(tab);
  }
  return out.slice(0, 25);
}

function resumeTabsFromList(list, { skipOpen = true } = {}) {
  const openUrls = new Set(skipOpen ? [...tabs.values()].filter((tab) => !tab.private).map((tab) => tab.url) : []);
  return (list || []).filter((item) => item && item.url && !openUrls.has(item.url)).slice(0, 12);
}

async function restoreClosedTabsFromRescue() {
  if (!recentlyClosed.length) return { ok: true, count: 0, message: 'There are no recently closed tabs to restore.' };
  const list = recentlyClosed.slice(0, 10);
  recentlyClosed = recentlyClosed.slice(10);
  let first = null;
  let count = 0;
  for (const item of [...list].reverse()) {
    const opts = closedTabOptions(item);
    const tab = await createTab(item.url, { active: false, ...opts });
    if (!tab) continue;
    placeInGroup(tab, opts.groupId);
    if (!first) first = tab;
    count += 1;
  }
  if (first) activateTab(first.id);
  return { ok: true, count, message: count ? `Restored ${count} recently closed tab${count === 1 ? '' : 's'}.` : 'No closed tabs could be restored.' };
}

async function restorePreviousSessionFromRescue() {
  // The saved session also keeps pinned tabs and tab groups, so a restored session looks like it did before.
  const snapshot = readSessionFile();
  const all = [...snapshot.tabs, ...previousSession];
  const groupsById = new Map(snapshot.groups.map((group) => [group.id, group]));
  const openUrls = new Set([...tabs.values()].filter((tab) => !tab.private).map((tab) => tab.url));
  const missing = [];
  const seen = new Set();
  for (const item of all) {
    if (!item || !item.url || seen.has(item.url)) continue;
    seen.add(item.url);
    if (!openUrls.has(item.url)) missing.push(item);
    if (missing.length >= 12) break;
  }
  if (!missing.length) return { ok: true, count: 0, message: 'All tabs from the saved session are already open.' };
  let first = null;
  let count = 0;
  for (const item of missing) {
    const opts = { active: false };
    if (item.pinned) opts.pinned = true;
    else if (item.groupId && groupsById.has(item.groupId)) {
      const saved = groupsById.get(item.groupId);
      if (!tabGroupById(saved.id)) tabGroups.push({ id: saved.id, name: saved.name, color: saved.color });
      opts.groupId = saved.id;
    }
    const tab = await createTab(item.url, opts);
    if (!tab) continue;
    if (!first) first = tab;
    count += 1;
  }
  if (count) normalizeTabOrder();
  if (first) activateTab(first.id);
  return { ok: true, count, message: count ? `Restored ${count} tab${count === 1 ? '' : 's'} from the saved session.` : 'No saved tabs could be restored.' };
}

function restoreBookmarksFromBackup() {
  const backup = readBookmarksBackup();
  if (!backup.length) return { ok: true, count: 0, message: 'No bookmark backup was found to restore.' };
  writeBookmarksBackup(bookmarks);
  const existing = new Set(bookmarks.map((b) => b.url));
  let added = 0;
  for (const item of backup) {
    const url = normalizeWebUrl(item.url);
    if (!url || existing.has(url)) continue;
    existing.add(url);
    bookmarks.push({
      id: crypto.randomUUID(), url,
      title: getBookmarksImport().cleanTitle(item.title || '', url),
      folder: String(item.folder || 'Bookmarks Bar').slice(0, 80) || 'Bookmarks Bar',
      createdAt: Number(item.createdAt) || Date.now(),
    });
    added += 1;
  }
  if (added) { saveBookmarks(); broadcast(); }
  return { ok: true, count: added, message: added ? `Recovered ${added} bookmark${added === 1 ? '' : 's'} from the backup.` : 'All bookmarks from the backup are already in your list.' };
}

function undoLastSettingChange() {
  const item = settingHistory ? settingHistory.undo() : null;
  if (!item) return { ok: false, error: 'There is no setting change to undo.' };
  const res = applySettingValue(item.key, item.value, { record: false });
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'Could not undo that setting change.' };
  return { ok: true, message: `Restored ${item.label || item.key}.` };
}

// ---------------------------------------------------------------------------
// Undo Almost Everything, preference learning, dashboard, weather
// ---------------------------------------------------------------------------
function pushUndo(entry) {
  if (!undoHistory || !entry || !entry.type) return null;
  return undoHistory.push(entry);
}

function undoPayload() {
  const lastUndo = undoHistory ? undoHistory.peek() : null;
  const lastSetting = settingHistory ? settingHistory.peek() : null;
  return {
    canUndo: Boolean(lastUndo || lastSetting),
    lastUndo: lastUndo ? { type: lastUndo.type, label: lastUndo.label } : null,
    lastSetting: lastSetting ? { key: lastSetting.key, label: lastSetting.label } : null,
    history: undoHistory ? undoHistory.stack.slice(-6).reverse().map((item) => ({ type: item.type, label: item.label || '' })) : [],
  };
}

async function applyUndoEntry(entry) {
  if (!entry) return { ok: false, error: 'There is nothing to undo.' };
  const data = entry.data && typeof entry.data === 'object' ? entry.data : {};
  if (entry.type === 'tab-close' && data.url) {
    let closedUrl = null;
    try { closedUrl = new URL(String(data.url)); } catch (_) { closedUrl = null; }
    if (!closedUrl || (closedUrl.protocol !== 'http:' && closedUrl.protocol !== 'https:')) {
      return { ok: false, error: 'That tab can no longer be reopened.' };
    }
    const href = closedUrl.href;
    const alreadyOpen = [...tabs.values()].some((t) => !t.private && (t.url === href || t.pendingUrl === href));
    if (!alreadyOpen) {
      const reopened = await createTab(href, { active: true });
      if (!reopened) return { ok: false, error: 'Could not reopen that tab.' };
      if (win && !win.isDestroyed()) { try { win.webContents.focus(); } catch (_) { /* ignore */ } }
    }
    return { ok: true, message: `Reopened tab: ${data.title || href}` };
  }
  if (entry.type === 'bookmark-remove') {
    const bm = data.bookmark;
    if (!bm || !bm.url) return { ok: false, error: 'That bookmark can no longer be restored.' };
    if (!bookmarks.some((b) => b.url === bm.url)) {
      bookmarks.unshift({ ...bm, id: bm.id || crypto.randomUUID(), icon: String(bm.icon || '').slice(0, 2), onHome: Boolean(bm.onHome) });
      saveBookmarks();
    }
    return { ok: true, message: `Restored favorite: ${bm.title || bm.url}` };
  }
  if (entry.type === 'bookmark-update') {
    const bm = bookmarks.find((b) => b.id === data.id);
    if (!bm || !data.before) return { ok: false, error: 'That bookmark can no longer be restored.' };
    for (const field of ['title', 'url', 'folder', 'icon', 'onHome']) {
      if (Object.prototype.hasOwnProperty.call(data.before, field)) bm[field] = data.before[field];
    }
    saveBookmarks();
    return { ok: true, message: `Restored favorite: ${bm.title || bm.url}` };
  }
  if (entry.type === 'bookmark-move' && Array.isArray(data.order)) {
    const byId = new Map(bookmarks.map((b) => [b.id, b]));
    const nextOrder = [];
    for (const id of data.order) {
      if (byId.has(id)) { nextOrder.push(byId.get(id)); byId.delete(id); }
    }
    bookmarks = [...nextOrder, ...byId.values()];
    saveBookmarks();
    return { ok: true, message: 'Restored the bookmark order.' };
  }
  if (entry.type === 'history-remove' && data.item && data.item.url) {
    if (!history.some((h) => h.id === data.item.id || (h.url === data.item.url && h.visitedAt === data.item.visitedAt))) {
      history.push(data.item);
      history.sort((a, b) => Number(b.visitedAt) - Number(a.visitedAt));
      history = history.slice(0, HISTORY_LIMIT);
      saveHistory();
    }
    return { ok: true, message: 'Restored the history item.' };
  }
  if (entry.type === 'history-clear' && Array.isArray(data.items)) {
    let added = 0;
    for (const item of data.items) {
      if (!item || !item.url) continue;
      if (!history.some((h) => h.id === item.id || (h.url === item.url && h.visitedAt === item.visitedAt))) {
        history.push(item);
        added += 1;
      }
    }
    if (added) {
      history.sort((a, b) => Number(b.visitedAt) - Number(a.visitedAt));
      history = history.slice(0, HISTORY_LIMIT);
      saveHistory();
    }
    return { ok: true, message: `Restored ${added} history item${added === 1 ? '' : 's'}.` };
  }
  return { ok: false, error: 'That action cannot be undone.' };
}

async function undoLastAction() {
  const undoItem = undoHistory ? undoHistory.peek() : null;
  const settingStack = settingHistory && Array.isArray(settingHistory.stack) ? settingHistory.stack : [];
  const settingAt = settingStack.length ? Number(settingStack[settingStack.length - 1].at) || 0 : 0;
  const undoAt = undoItem ? Number(undoItem.at) || 0 : 0;
  if (!undoItem && !settingStack.length) return { ok: false, error: 'There is nothing to undo right now.' };
  if (undoItem && (!settingStack.length || undoAt >= settingAt)) {
    const popped = undoHistory.pop();
    const res = await applyUndoEntry(popped);
    if (!res.ok) { undoHistory.push(popped); return res; }
    broadcast();
    notify(res.message, 'success');
    return res;
  }
  const res = undoLastSettingChange();
  if (res && res.ok) notify(res.message, 'success');
  return res;
}

function loadExperience() {
  experienceStats = { zoomInCount: 0, easyModeSwitches: 0, dismissed: [] };
  try {
    if (!fs.existsSync(EXPERIENCE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(EXPERIENCE_FILE, 'utf8'));
    if (!raw || typeof raw !== 'object') return;
    experienceStats.zoomInCount = Math.max(0, Math.min(100, Number(raw.zoomInCount) || 0));
    experienceStats.easyModeSwitches = Math.max(0, Math.min(100, Number(raw.easyModeSwitches) || 0));
    experienceStats.dismissed = Array.isArray(raw.dismissed) ? raw.dismissed.map((x) => String(x).slice(0, 120)).slice(0, 50) : [];
  } catch (_) { /* start fresh */ }
}

function persistExperience() {
  try {
    const tmp = `${EXPERIENCE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, ...experienceStats }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, EXPERIENCE_FILE);
  } catch (err) { log(`experience save error: ${err.message}`); }
}

function trackExperience(field) {
  if (settings.experienceLearning === false) return;
  if (field === 'zoomInCount' || field === 'easyModeSwitches') {
    experienceStats[field] = Math.min(100, (Number(experienceStats[field]) || 0) + 1);
    persistExperience();
    broadcast();
  }
}

function currentExperienceSuggestions() {
  const hosts = [];
  for (const b of bookmarks) {
    try { hosts.push(new URL(b.url).hostname.replace(/^www\./i, '').toLowerCase()); } catch (_) { /* skip */ }
  }
  return getAssistLib().experienceSuggestions({
    settings: { ...settings, __bookmarkedHosts: hosts },
    stats: experienceStats,
    history,
    dismissed: experienceStats.dismissed,
  });
}

function acceptExperience(id) {
  const suggestion = currentExperienceSuggestions().find((item) => item.id === id);
  if (!suggestion) return { ok: false, error: 'That suggestion is no longer available.' };
  let message = 'Done.';
  if (suggestion.kind === 'text-size') {
    const res = applySettingValue('textSize', suggestion.value || 'large');
    if (!res.ok) return res;
    message = 'Larger text is now on for every website.';
  } else if (suggestion.kind === 'easy-mode') {
    const res = applySettingValue('experienceMode', 'easy');
    if (!res.ok) return res;
    message = 'Easy Mode is now on. Your tabs and favorites are unchanged.';
  } else if (suggestion.kind === 'favorite') {
    const res = addBookmark({ url: suggestion.url, title: suggestion.title, folder: 'Favorites', icon: '', onHome: true });
    if (!res.ok) return res;
    message = `${suggestion.host} was added to your homepage favorites.`;
  }
  if (!experienceStats.dismissed.includes(id)) experienceStats.dismissed.push(String(id).slice(0, 120));
  persistExperience();
  notify(message, 'success');
  broadcast();
  return { ok: true, message };
}

function dismissExperience(id) {
  const key = String(id || '').slice(0, 120);
  if (key && !experienceStats.dismissed.includes(key)) experienceStats.dismissed.push(key);
  persistExperience();
  broadcast();
  return { ok: true };
}

function weatherBase() {
  const raw = process.env.SATRINE_WEATHER_API_BASE;
  return raw ? raw.replace(/\/?$/, '/') : 'https://api.open-meteo.com/v1/';
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  if (!normalSession) throw new Error('The browser session is not ready.');
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch (_) { /* ignore */ } }, timeoutMs);
  try {
    const res = await normalSession.fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal, cache: 'no-store' });
    if (!res.ok) throw new Error(`Weather service returned ${res.status}.`);
    return await res.json();
  } finally { clearTimeout(timer); }
}

/** Fetch current weather for the saved city using Open-Meteo (no account or key). Cached for 10 minutes. */
async function getWeatherInfo(force = false) {
  const lib = getAssistLib();
  const city = String(settings.weatherCity || '').trim();
  if (!city) return { configured: false, city: '', summary: 'Add your city in Settings to see local weather.' };
  if (!force && weatherCache.data && weatherCache.city === city && Date.now() - weatherCache.at < 10 * 60 * 1000) return weatherCache.data;
  try {
    const base = weatherBase();
    const useTestBase = Boolean(process.env.SATRINE_WEATHER_API_BASE);
    const geoUrl = useTestBase
      ? `${base}geo?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
      : `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
    const geo = await fetchJsonWithTimeout(geoUrl);
    const place = geo && Array.isArray(geo.results) ? geo.results[0] : null;
    if (!place || !Number.isFinite(Number(place.latitude)) || !Number.isFinite(Number(place.longitude))) {
      const data = { configured: true, city, error: `Satrine could not find “${city}”. Check the spelling in Settings.` };
      weatherCache = { city, at: Date.now(), data };
      return data;
    }
    const placeName = String(place.name || city).slice(0, 80);
    const region = String(place.admin1 || place.country || '').slice(0, 80);
    const forecastUrl = `${base}forecast?latitude=${encodeURIComponent(place.latitude)}&longitude=${encodeURIComponent(place.longitude)}&current=temperature_2m,weather_code&timezone=auto`;
    const forecast = await fetchJsonWithTimeout(forecastUrl);
    const parsed = lib.parseWeatherResponse(forecast);
    const data = parsed
      ? { configured: true, city: placeName, region, ...parsed }
      : { configured: true, city: placeName, region, error: 'The weather service sent an answer Satrine could not read.' };
    weatherCache = { city, at: Date.now(), data };
    return data;
  } catch (err) {
    const cached = weatherCache.city === city && weatherCache.data && !weatherCache.data.error ? weatherCache.data : null;
    if (cached) return cached;
    const data = { configured: true, city, error: 'Satrine could not reach the weather service. Check your connection and try again later.' };
    weatherCache = { city, at: Date.now(), data };
    return data;
  }
}

/** Quick dashboard cards: built-in shortcuts, provider choices for email and bank, and personal shortcuts. */
function quickCardsForDashboard() {
  return getQuickLinksLib().buildQuickCards({
    quickLinks: settings.quickLinks,
    custom: settings.quickShortcuts,
    hidden: settings.quickHidden,
    searchFor: (query) => buildSearchUrl(query, settings.searchEngine, customSearch()),
  });
}

function buildDashboardData() {
  const lib = getAssistLib();
  const city = String(settings.weatherCity || '').trim();
  const weather = weatherCache.data && weatherCache.city === city
    ? weatherCache.data
    : { configured: Boolean(city), city, summary: city ? 'Loading weather...' : 'Add your city in Settings to see local weather.' };
  const recent = [];
  const seen = new Set();
  for (const item of history) {
    if (!item || !/^https?:/i.test(String(item.url || '')) || seen.has(item.url)) continue;
    seen.add(item.url);
    recent.push({ id: item.id, title: String(item.title || item.url).slice(0, 120), url: item.url, visitedAt: Number(item.visitedAt) || 0 });
    if (recent.length >= 6) break;
  }
  return {
    timeZone: LOCAL_TIME_ZONE,
    easyMode: settings.experienceMode === 'easy',
    dashboard: { ...DEFAULT_DASHBOARD, ...(settings.dashboard || {}) },
    quickCards: quickCardsForDashboard(),
    weather,
    weatherCity: city,
    favorites: bookmarks.filter((b) => b.onHome).slice(0, 12).map((b) => ({ id: b.id, title: b.title || b.url, url: b.url, icon: lib.bookmarkIconFor(b), iconImage: bookmarkIconFor(b.url) })),
    recent,
    downloads: downloads.filter((d) => !d.private).slice(0, 5).map((d) => ({
      id: d.id, filename: d.filename, state: d.state, category: d.category || lib.downloadCategory(d.filename),
      friendly: lib.friendlyDownload(d), canOpen: d.state === 'completed' && Boolean(d.path) && d.path !== '__cancelled__' && d.path !== '__blocked__',
    })),
  };
}

let newtabDashboardTimer = null;
function scheduleNewtabDashboard() {
  if (newtabDashboardTimer) return;
  newtabDashboardTimer = setTimeout(() => {
    newtabDashboardTimer = null;
    pushNewtabDashboard().catch((err) => log(`dashboard push error: ${err.message}`));
  }, 120);
}

// Private tabs get the clock, weather and quick shortcuts, but never normal favorites,
// recent history or download names from the normal session.
function dashboardForNewTab(tab, data) {
  if (!tab || !tab.private) return data;
  return {
    ...data,
    privateMode: true,
    favorites: [],
    recent: [],
    downloads: [],
    dashboard: { ...(data.dashboard || {}), favorites: false, recent: false, downloads: false },
  };
}

async function pushNewtabDashboard() {
  const city = String(settings.weatherCity || '').trim();
  if (city && (weatherCache.city !== city || !weatherCache.data)) {
    await getWeatherInfo();
  }
  const data = buildDashboardData();
  for (const tab of tabs.values()) {
    if (!tab || !tab.newTab || tab.wc.isDestroyed()) continue;
    try { tab.wc.send('newtab:dashboard', dashboardForNewTab(tab, data)); } catch (_) { /* tab may be navigating */ }
  }
  return data;
}

async function restartTorService() {
  // Turning Tor on from off must use the normal switch: it pauses torrents, stops the Free VPN
  // and blocks external traffic until Tor is connected.
  if (!settings.torEnabled) { await setTorEnabled(true); return; }
  torReady = false;
  if (torManager) {
    // Use the manager's own stop: it also clears a reused existing process, the restart timer
    // and the status, so the fresh start is not skipped.
    try { await torManager.stop(); } catch (_) { /* ignore */ }
  }
  broadcast();
  // Wait for the old process to free the SOCKS port so the new one does not reuse a dying process.
  for (let i = 0; i < 20; i += 1) {
    if (!torManager || !(await portIsOpen(TOR_PORT))) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  startTor();
  broadcast();
}

function rescueStatePayload() {
  const active = activeTabId ? tabs.get(activeTabId) : null;
  const sessionTabs = restorableSessionTabs();
  const backup = readBookmarksBackup();
  const last = settingHistory ? settingHistory.peek() : null;
  return {
    recentlyClosed: [...recentlyClosed],
    previousSession: { count: sessionTabs.length, tabs: sessionTabs.slice(0, 8).map((tab) => ({ url: tab.url, title: tab.title || tab.url })) },
    bookmarksBackup: { count: backup.length },
    canUndoSetting: Boolean(last),
    lastSettingChange: last ? { label: last.label, key: last.key, previous: last.previous, next: last.next } : null,
    undo: undoPayload(),
    currentError: active && active.error ? getRescueLib().explainError(active.error) : null,
    commonErrors: getRescueLib().commonErrorExplanations(),
    tor: { enabled: Boolean(settings.torEnabled), status: torManager ? torManager.status : 'stopped' },
  };
}

async function rescueAction(action, payload = {}) {
  if (action === 'restore-closed') return restoreClosedTabsFromRescue();
  if (action === 'restore-session') return restorePreviousSessionFromRescue();
  if (action === 'restore-bookmarks') return restoreBookmarksFromBackup();
  if (action === 'undo-setting') return undoLastSettingChange();
  if (action === 'undo-last') return undoLastAction();
  if (action === 'reset-accessibility') {
    for (const key of ['readableFont', 'textSpacing', 'highContrast', 'reducedMotion', 'navigationLayout']) {
      const fallback = DEFAULT_SETTINGS[key];
      if (settings[key] !== fallback) applySettingValue(key, fallback, { record: true });
    }
    for (const key of ['textSize', 'interfaceScale']) if (settings[key] !== 'normal') applySettingValue(key, 'normal', { record: true });
    return { ok: true, message: 'Reading Comfort settings were reset to Normal. Your tabs, favorites and passwords did not change.' };
  }
  if (action === 'reset-privacy') {
    for (const key of ['rememberMe', 'httpsOnly', 'blockTrackers', 'blockAds', 'stripParams']) {
      const fallback = DEFAULT_SETTINGS[key];
      if (settings[key] !== fallback) applySettingValue(key, fallback, { record: true });
    }
    for (const key of ['notifications', 'weatherCity', 'experienceLearning']) {
      const fallback = DEFAULT_SETTINGS[key];
      if (JSON.stringify(settings[key]) !== JSON.stringify(fallback)) applySettingValue(key, fallback, { record: true });
    }
    if (settings.dashboard) applySettingValue('dashboard', { ...DEFAULT_DASHBOARD }, { record: true });
    return { ok: true, message: 'Privacy and homepage settings were reset to their private defaults. Saved passwords, cookies and favorites did not change.' };
  }
  if (action === 'repair-config') {
    const repaired = [];
    for (const key of BOOL_SETTING_KEYS) {
      if (typeof settings[key] !== 'boolean') { settings[key] = Boolean(DEFAULT_SETTINGS[key]); repaired.push(key); }
    }
    if (!EXPERIENCE_MODES.includes(settings.experienceMode)) { settings.experienceMode = 'standard'; repaired.push('experienceMode'); }
    if (!SIZE_LEVELS.includes(settings.textSize)) { settings.textSize = 'normal'; repaired.push('textSize'); }
    if (!SIZE_LEVELS.includes(settings.interfaceScale)) { settings.interfaceScale = 'normal'; repaired.push('interfaceScale'); }
    if (!TEXT_SPACING_OPTIONS.includes(settings.textSpacing)) { settings.textSpacing = 'normal'; repaired.push('textSpacing'); }
    if (!NAV_LAYOUTS.includes(settings.navigationLayout)) { settings.navigationLayout = 'full'; repaired.push('navigationLayout'); }
    if (!NOTIFY_PREFS.includes(settings.notifications)) { settings.notifications = 'all'; repaired.push('notifications'); }
    if (!VAULT_AUTOLOCK_OPTIONS.includes(Number(settings.vaultAutoLockMinutes))) { settings.vaultAutoLockMinutes = 5; repaired.push('vaultAutoLockMinutes'); }
    if (!THEMES.includes(settings.theme)) { settings.theme = 'space'; repaired.push('theme'); }
    settings.dashboard = sanitizeSettingValue('dashboard', settings.dashboard).value;
    settings.trustedSites = Array.isArray(settings.trustedSites) ? settings.trustedSites : [];
    if (!Array.isArray(settings.extensionPaths)) settings.extensionPaths = [];
    try { settingsStore.set(settings); } catch (err) { log(`config repair save error: ${err.message}`); }
    sendThemeToTabs();
    applyTextSizeToAllTabs();
    sendExplainConfigToTabs();
    broadcast();
    return { ok: true, repaired, message: repaired.length ? `Repaired ${repaired.length} configuration value${repaired.length === 1 ? '' : 's'}. Nothing was erased.` : 'Satrine checked the configuration and found nothing to repair. Nothing was erased.' };
  }
  if (action === 'reload-tabs') {
    let count = 0;
    for (const tab of tabs.values()) {
      if (!tab || tab.wc.isDestroyed()) continue;
      if (tab.newTab) { loadNewTab(tab); count += 1; continue; }
      if (tab.error && normalizeTabUrl(tab.error.url)) { navigateTab(tab, tab.error.url); count += 1; continue; }
      try { tab.wc.reload(); count += 1; } catch (_) { /* ignore */ }
    }
    return { ok: true, count, message: `Reloaded ${count} tab${count === 1 ? '' : 's'}.` };
  }
  if (action === 'reset-zoom') {
    for (const tab of tabs.values()) {
      try { if (!tab.wc.isDestroyed()) tab.wc.setZoomFactor(textSizeZoom()); } catch (_) { /* ignore */ }
    }
    notify(`Page zoom reset to ${Math.round(textSizeZoom() * 100)}%.`, 'info');
    return { ok: true, message: 'Page zoom was reset to your chosen text size.' };
  }
  if (action === 'retry-tor') { await restartTorService(); return { ok: true, message: 'Retrying the Tor shield. Watch the Tor status in the toolbar.' }; }
  if (action === 'open-downloads-folder') {
    try {
      const dir = ensureFolder(effectiveDownloadDir());
      const error = await shell.openPath(dir);
      return { ok: !error, error: error || null, message: error ? 'Windows could not open the Downloads folder.' : 'Opened the Downloads folder.' };
    } catch (err) { return { ok: false, error: err.message || 'Could not open the Downloads folder.' }; }
  }
  if (action === 'fresh-tab') {
    const tab = await createTab(NEWTAB_URL, { active: true });
    return { ok: Boolean(tab), message: 'Opened a fresh New Tab.' };
  }
  if (action === 'explain-error') {
    const tab = tabs.get(activeTabId);
    const info = tab && tab.error ? getRescueLib().explainError(tab.error) : null;
    return { ok: Boolean(info), info, message: info ? info.plain : 'The current tab has no error to explain.' };
  }
  return { ok: false, error: 'Unknown rescue action.' };
}

// ---------------------------------------------------------------------------
// Remember Me: cookie groups and site data
// ---------------------------------------------------------------------------
function cookieRemovalUrl(cookie) {
  const host = String(cookie.domain || '').replace(/^\./, '');
  const proto = cookie.secure ? 'https://' : 'http://';
  let pathPart = String(cookie.path || '/');
  if (!pathPart.startsWith('/')) pathPart = `/${pathPart}`;
  return `${proto}${host}${pathPart}`;
}

async function removeCookieRecords(cookies) {
  let removed = 0;
  for (const cookie of cookies || []) {
    try {
      await normalSession.cookies.remove(cookieRemovalUrl(cookie), cookie.name);
      removed += 1;
    } catch (err) { log(`cookie remove error: ${err.message}`); }
  }
  return removed;
}

// Chromium drops session cookies when the app closes. Save them shortly after cookie changes and
// on quit, then put them back on the next start; Remember Me off removes the untrusted ones
// before any page loads.
function scheduleRememberSessionSave() {
  if (!normalSession || !rememberSessionStore) return;
  if (rememberSaveTimer) clearTimeout(rememberSaveTimer);
  rememberSaveTimer = setTimeout(() => {
    rememberSaveTimer = null;
    saveRememberSessionCookies();
  }, 250);
  if (rememberSaveTimer.unref) rememberSaveTimer.unref();
}

async function saveRememberSessionCookies() {
  if (!normalSession || !rememberSessionStore) return 0;
  try {
    const cookies = await normalSession.cookies.get({});
    const records = getRememberSessionLib().sessionCookieRecords(cookies);
    rememberSessionStore.saveRecords(records);
    return records.length;
  } catch (err) {
    log(`remember session save error: ${err.message}`);
    return 0;
  }
}

async function restoreRememberSessionCookies() {
  if (!normalSession || !rememberSessionStore) return 0;
  let restored = 0;
  for (const record of rememberSessionStore.loadRecords()) {
    const details = getRememberSessionLib().cookieRestoreDetails(record);
    if (!details) continue;
    try {
      await normalSession.cookies.set(details);
      restored += 1;
    } catch (err) {
      log(`remember session restore error: ${err.message}`);
    }
  }
  if (restored) log(`Remember Me: restored ${restored} session cookie(s) from the last session.`);
  return restored;
}

async function buildRememberState() {
  const cookies = normalSession ? await normalSession.cookies.get({}) : [];
  const trustedSites = Array.isArray(settings.trustedSites) ? settings.trustedSites : [];
  return {
    ok: true,
    totalCookies: cookies.length,
    sites: getRescueLib().groupCookies(cookies, trustedSites),
    trustedSites,
    rememberMe: settings.rememberMe !== false,
  };
}

async function sessionAction(payload = {}) {
  const action = payload.action;
  if (!normalSession) return { ok: false, error: 'The browser session is not ready.' };
  if (action === 'clear-site') {
    const domain = getRescueLib().normalizeCookieDomain(payload.domain);
    if (!domain) return { ok: false, error: 'Choose a website first.' };
    const cookies = (await normalSession.cookies.get({})).filter((cookie) => getRescueLib().normalizeCookieDomain(cookie.domain) === domain);
    const removed = await removeCookieRecords(cookies);
    for (const origin of [`https://${domain}`, `http://${domain}`]) {
      try { await normalSession.clearStorageData({ origin, storages: ['localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] }); } catch (_) { /* site may not use these stores */ }
    }
    await saveRememberSessionCookies();
    return { ok: true, removed, message: `Cleared cookies and site data for ${domain} (${removed} cookie${removed === 1 ? '' : 's'}). You may be signed out of this website.`, state: await buildRememberState() };
  }
  if (action === 'clear-all') {
    const cookies = await normalSession.cookies.get({});
    try {
      await normalSession.clearStorageData();
      await normalSession.clearCache();
      await normalSession.clearAuthCache();
    } catch (err) { log(`clear site data error: ${err.message}`); }
    await saveRememberSessionCookies();
    return { ok: true, removed: cookies.length, message: 'Cleared all cookies and site data. You may be signed out of websites on normal tabs.', state: await buildRememberState() };
  }
  if (action === 'toggle-trust') {
    const domain = getRescueLib().normalizeCookieDomain(payload.domain);
    if (!domain) return { ok: false, error: 'Choose a website first.' };
    const current = new Set(Array.isArray(settings.trustedSites) ? settings.trustedSites : []);
    if (payload.trusted) current.add(domain); else current.delete(domain);
    settings.trustedSites = [...current].slice(0, 200);
    try { settingsStore.set(settings); } catch (err) { log(`trusted sites save error: ${err.message}`); }
    broadcast();
    return { ok: true, message: payload.trusted ? `${domain} is now a trusted website.` : `${domain} is no longer a trusted website.`, state: await buildRememberState() };
  }
  return { ok: false, error: 'Unknown session action.' };
}

// ---------------------------------------------------------------------------
// Forgotten Password Assistant and explicit autofill
// ---------------------------------------------------------------------------
function hostFromUrl(raw) {
  try { return getPasswordLib().normalizeHost(new URL(String(raw || '')).hostname); } catch (_) { return ''; }
}

function forgotAnalyze(input) {
  if (!passwordStore) return { ok: false, error: 'The Password Vault is not ready.' };
  const raw = String(input || '').trim();
  const parsed = getHelpLib().hostOnly(raw);
  if (!parsed) return { ok: false, error: 'Enter the website address, for example gmail.com or your bank name.' };
  const locked = Boolean(vaultLock && vaultLock.hasLock() && !vaultUnlocked);
  const managementOn = settings.passwordManagement !== false;
  // A locked vault hides saved user names, but the official recovery guide still works.
  const saved = !locked && managementOn ? passwordStore.forHost(parsed) : [];
  const entries = saved.map((entry) => ({
    id: entry.id, username: entry.username, site: entry.site, host: entry.host,
    category: entry.category || 'General', updatedAt: entry.updatedAt,
  }));
  const guide = getHelpLib().buildRecoveryGuide({ input: parsed, entries });
  const active = tabs.get(activeTabId);
  let activeHost = '';
  let activeIsWeb = false;
  let activeSafe = false;
  let activeUrl = '';
  try {
    activeUrl = active && !active.wc.isDestroyed() ? active.wc.getURL() : '';
    activeIsWeb = /^https?:/i.test(activeUrl);
    activeHost = activeIsWeb ? hostFromUrl(activeUrl) : '';
    activeSafe = Boolean(active && !active.private && activeIsWeb && !active.safety && !tabUrlSafety(active, activeUrl));
  } catch (_) { activeSafe = false; }
  const activeMatches = Boolean(active && !active.private && activeHost && getPasswordLib().hostMatches(parsed, activeHost));
  const canAutofillOnActiveTab = Boolean(activeMatches && activeSafe && managementOn && entries.length > 0);
  let autofillHint = '';
  if (locked) autofillHint = 'Unlock the Password Vault to check saved user names and fill a login. The recovery steps below still work.';
  else if (!entries.length) autofillHint = 'No saved login was found for this website.';
  else if (!managementOn) autofillHint = 'Password management is turned off in Settings.';
  else if (!active || active.private) autofillHint = 'Open this website in a normal tab, then use Autofill login.';
  else if (!activeMatches) autofillHint = `The tab that is open now is not ${parsed}. Open ${parsed} in a normal tab to fill the login.`;
  else if (!activeSafe) autofillHint = 'Satrine will not fill a password while a safety warning is showing or the page is not private.';
  return {
    ok: true, locked, host: parsed, name: guide.name, known: guide.known,
    entries, guide, passwordManagementOff: !managementOn,
    activeTab: { id: active ? active.id : null, host: activeHost, private: Boolean(active && active.private), open: Boolean(active), url: activeUrl },
    activeMatches, canAutofillOnActiveTab, autofillHint,
  };
}

// ---------------------------------------------------------------------------
// Family Assist: local permissions, invite and approved screen-share preview
// ---------------------------------------------------------------------------
function loadAssistState() {
  try {
    if (!fs.existsSync(ASSIST_FILE)) { assistState = { invite: null, share: null, history: [] }; return; }
    const raw = JSON.parse(fs.readFileSync(ASSIST_FILE, 'utf8'));
    const norm = getFamilyAssistLib().normalizeAssistState(raw);
    assistState = { invite: norm.invite, share: null, history: norm.history };
  } catch (err) {
    log(`family assist load error: ${err.message}`);
    assistState = { invite: null, share: null, history: [] };
  }
}

function saveAssistState() {
  try {
    const tmp = `${ASSIST_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, invite: assistState.invite, history: assistState.history }, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, ASSIST_FILE);
  } catch (err) { log(`family assist save error: ${err.message}`); }
}

function assistPublic() {
  return getFamilyAssistLib().publicState(assistState);
}

function pushAssistHistory(helperName, action) {
  if (!helperName) return;
  assistState.history = [{ helperName, action, at: Date.now() }, ...(assistState.history || [])].slice(0, 10);
}

function stopAssistShare({ announce = true } = {}) {
  if (assistFrameTimer) { clearInterval(assistFrameTimer); assistFrameTimer = null; }
  if (!assistState.share) return false;
  const helperName = assistState.share.helperName;
  assistState.share = null;
  pushAssistHistory(helperName, 'stopped screen sharing');
  saveAssistState();
  if (win && !win.isDestroyed()) {
    try { win.webContents.send('assist:frame', null); } catch (_) { /* ignore */ }
  }
  if (announce) broadcast();
  return true;
}

async function captureAssistFrame() {
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 560, height: 350 }, fetchWindowIcons: false });
  if (!sources || !sources.length) throw new Error('No screen is available to share.');
  const source = sources.find((item) => item.id === 'screen:0:0') || sources[0];
  const dataUrl = source.thumbnail ? source.thumbnail.toDataURL() : '';
  if (!dataUrl || dataUrl.length < 100) throw new Error('The screen preview is empty.');
  return dataUrl;
}

function startAssistFrameLoop() {
  if (assistFrameTimer) clearInterval(assistFrameTimer);
  const tick = async () => {
    if (assistCaptureBusy || !assistState.share) return;
    assistCaptureBusy = true;
    try {
      const dataUrl = await captureAssistFrame();
      if (dataUrl && assistState.share && win && !win.isDestroyed()) {
        win.webContents.send('assist:frame', { dataUrl, helperName: assistState.share.helperName, startedAt: assistState.share.startedAt });
      }
    } catch (err) { log(`assist screen preview error: ${err.message}`); }
    finally { assistCaptureBusy = false; }
  };
  tick();
  assistFrameTimer = setInterval(tick, 1500);
}

async function createAssistInvite(payload = {}) {
  const lib = getFamilyAssistLib();
  const clean = lib.sanitizePermissions(payload.permissions || {});
  if (clean.rejected.length) {
    return { ok: false, error: 'Helpers can never get access to passwords, private tabs, cookies, history or financial accounts.' };
  }
  const created = lib.createInvite({ helperName: payload.helperName, permissions: clean.permissions });
  if (!created.ok) return created;
  stopAssistShare({ announce: false });
  assistState.invite = created.invite;
  pushAssistHistory(created.invite.helperName, 'invite created');
  saveAssistState();
  broadcast();
  return { ok: true, state: assistPublic() };
}

async function startAssistShare() {
  if (!assistState.invite) return { ok: false, error: 'Create an invite for a trusted helper first.' };
  if (!assistState.invite.permissions.screenShare) return { ok: false, error: 'Screen sharing is turned off for this invite. Turn on "See my screen" first.' };
  if (assistState.share) return { ok: true, state: assistPublic() };
  let response = 1;
  try {
    const res = await dialog.showMessageBox(win, {
      type: 'question',
      title: 'Share your screen?',
      message: `Share your screen with ${assistState.invite.helperName}?`,
      detail: 'Only share while you are getting help. Your helper will see what is on your screen until you click Stop sharing. Passwords, private tabs and financial accounts are never shared automatically. You can stop at any time.',
      buttons: ['Share screen', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
    response = res.response;
  } catch (_) { response = 1; }
  if (response !== 0) return { ok: false, canceled: true, error: 'Screen sharing was not approved.' };
  try {
    const first = await captureAssistFrame();
    assistState.share = { helperName: assistState.invite.helperName, startedAt: Date.now() };
    pushAssistHistory(assistState.invite.helperName, 'started screen sharing');
    saveAssistState();
    if (win && !win.isDestroyed()) {
      try { win.webContents.send('assist:frame', { dataUrl: first, helperName: assistState.share.helperName, startedAt: assistState.share.startedAt }); } catch (_) { /* ignore */ }
    }
    startAssistFrameLoop();
    broadcast();
    return { ok: true, state: assistPublic() };
  } catch (err) {
    log(`assist share start error: ${err.message}`);
    return { ok: false, error: 'Screen sharing could not start on this computer. You can still use the permission settings.' };
  }
}

function revokeAssistAccess() {
  stopAssistShare({ announce: false });
  const name = assistState.invite ? assistState.invite.helperName : '';
  assistState.invite = null;
  if (name) pushAssistHistory(name, 'access revoked');
  saveAssistState();
  broadcast();
  return { ok: true, state: assistPublic(), message: 'Helper access was revoked. The old invite code no longer works.' };
}

function updateAssistPermissions(permissions) {
  if (!assistState.invite) return { ok: false, error: 'Create an invite first.' };
  const lib = getFamilyAssistLib();
  const clean = lib.sanitizePermissions(permissions || {});
  if (clean.rejected.length) return { ok: false, error: 'Helpers can never get access to passwords, private tabs, cookies, history or financial accounts.' };
  if (!lib.ALLOWED_PERMISSIONS.some((key) => clean.permissions[key])) return { ok: false, error: 'Choose at least one kind of help, or revoke access.' };
  assistState.invite.permissions = clean.permissions;
  if (!clean.permissions.screenShare) stopAssistShare({ announce: false });
  pushAssistHistory(assistState.invite.helperName, 'permissions updated');
  saveAssistState();
  broadcast();
  return { ok: true, state: assistPublic(), message: 'Helper permissions updated.' };
}

// ---------------------------------------------------------------------------
// Ease-of-use: Reading Mode, Scam Alert Translator, Where Was I?, printable PDF,
// breach check, auto-lock, clipboard clearing and Talk to Satrine voice commands
// ---------------------------------------------------------------------------
async function readerOpen() {
  const tab = tabs.get(activeTabId);
  if (!tab || tab.wc.isDestroyed()) return { ok: false, error: 'Open a web page first, then choose Reading Mode.' };
  let url;
  try { url = new URL(tab.wc.getURL()); } catch (_) { return { ok: false, error: 'Open a web page first, then choose Reading Mode.' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, error: 'Reading Mode works on news stories and articles on websites. Open a web page first.' };
  }
  if (tab.safety) return { ok: false, error: 'Reading Mode is not available while a safety warning is showing.' };
  const script = `(() => {
    const pick = document.querySelector('article') || document.querySelector('main') || document.body;
    if (!pick) return { title: document.title || '', url: location.href, blocks: [] };
    const blocks = [];
    const nodes = pick.querySelectorAll('h1, h2, h3, p, li, blockquote');
    for (const node of nodes) {
      if (blocks.length >= 160) break;
      const text = String(node.innerText || '').replace(/\\s+/g, ' ').trim();
      if (!text) continue;
      const tag = node.tagName.toLowerCase();
      if ((tag === 'p' || tag === 'li' || tag === 'blockquote') && text.length < 25) continue;
      blocks.push({ tag, text: text.slice(0, 1500) });
    }
    return { title: String(document.title || '').slice(0, 300), url: location.href, blocks };
  })()`;
  try {
    const data = await tab.wc.executeJavaScript(script, true);
    if (!data || !Array.isArray(data.blocks) || !data.blocks.length) {
      return { ok: false, error: 'Satrine could not find article text on this page. Open a news story or article, then try again.' };
    }
    return { ok: true, title: data.title || tab.title || 'Reading Mode', url: data.url || url.href, blocks: data.blocks.slice(0, 160) };
  } catch (err) {
    return { ok: false, error: 'Satrine could not read this page for Reading Mode.' };
  }
}

async function pageSelection() {
  const tab = tabs.get(activeTabId);
  if (!tab || tab.wc.isDestroyed()) return { ok: true, text: '' };
  try {
    const text = await tab.wc.executeJavaScript('String(window.getSelection ? window.getSelection().toString() : "")', true);
    return { ok: true, text: String(text || '').trim().slice(0, 8000) };
  } catch (_) { return { ok: true, text: '' }; }
}

function scamAnalyze(input) {
  return getAssistLib().scamAnalysis(input);
}

function scamPrompt(input, flags) {
  return { ok: true, prompt: getAssistLib().scamAiPrompt(input, Array.isArray(flags) ? flags : []) };
}

function whereSearch({ query = '', when = 'all' } = {}) {
  const lib = getAssistLib();
  const safeWhen = lib.HISTORY_RANGES.some(([id]) => id === when) ? when : 'all';
  const results = lib.whereWasISearch(history, { query, when: safeWhen, now: Date.now(), limit: 60 });
  return {
    ok: true, query: String(query || ''), when: safeWhen, label: lib.historyRangeLabel(safeWhen), results,
    closed: recentlyClosed.slice(0, 10).map((item) => ({ title: item.title, url: item.url, closedAt: item.closedAt })),
    session: restorableSessionTabs().slice(0, 10).map((item) => ({ title: item.title || item.url, url: item.url })),
    ranges: lib.HISTORY_RANGES.map(([id, label]) => ({ id, label })),
  };
}

async function exportPrintableHelpPdf() {
  if (!win || win.isDestroyed()) return { ok: false, error: 'The browser window is not ready.' };
  const res = await dialog.showSaveDialog(win, {
    title: 'Save printable help as PDF',
    defaultPath: path.join(app.getPath('documents'), 'satrine-printable-help.pdf'),
    filters: [{ name: 'PDF document', extensions: ['pdf'] }],
  });
  if (!res || res.canceled || !res.filePath) return { ok: false, canceled: true };
  try {
    const pdf = await win.webContents.printToPDF({
      printBackground: true, pageSize: 'A4',
      margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
      preferCSSPageSize: false,
    });
    fs.writeFileSync(res.filePath, pdf);
    notify('Printable help was saved as a PDF.', 'success');
    return { ok: true, path: res.filePath, bytes: pdf.length };
  } catch (err) {
    log(`printable PDF error: ${err.message}`);
    return { ok: false, error: 'Satrine could not save the PDF. Check the folder and try again.' };
  }
}

// Clipboard protection: copied vault secrets are cleared after a short time if still unchanged.
function writeSensitiveClipboard(text) {
  const value = String(text || '');
  clipboard.writeText(value);
  if (clipboardClearTimer) { clearTimeout(clipboardClearTimer); clipboardClearTimer = null; }
  clipboardClearTimer = setTimeout(async () => {
    clipboardClearTimer = null;
    try {
      // Electron 45 clipboard methods return promises, so wait for the text before comparing.
      const current = String(await clipboard.readText());
      if (current === value) await clipboard.clear();
    } catch (_) { /* ignore */ }
  }, VAULT_CLIPBOARD_CLEAR_MS);
  if (clipboardClearTimer.unref) clipboardClearTimer.unref();
}

// Vault inactivity auto-lock.
function touchVault() { lastVaultActivityAt = Date.now(); }
function lockVaultForInactivity() {
  if (!vaultUnlocked) return false;
  vaultUnlocked = false;
  vaultSetupPending = false;
  if (vaultLock) { try { vaultLock.cancelTotpSetup(); } catch (_) { /* ignore */ } }
  sendCommand('vault-auto-locked');
  notify('Password Vault locked because it was not used for a while.', 'info');
  broadcast();
  return true;
}
function startVaultAutoLockTimer() {
  if (vaultAutoLockTimer) clearInterval(vaultAutoLockTimer);
  vaultAutoLockTimer = setInterval(() => {
    if (!vaultUnlocked) { lastVaultActivityAt = Date.now(); return; }
    const envMs = Number(process.env.SATRINE_VAULT_AUTOLOCK_MS);
    let inactive;
    if (Number.isFinite(envMs) && envMs > 0) inactive = Date.now() - lastVaultActivityAt >= envMs;
    else inactive = getAssistLib().isVaultInactive(lastVaultActivityAt, Date.now(), settings.vaultAutoLockMinutes);
    if (inactive) lockVaultForInactivity();
  }, 5000);
  if (vaultAutoLockTimer.unref) vaultAutoLockTimer.unref();
}

// k-anonymity range request to the Pwned Passwords service: only a 5-character SHA-1 hash prefix is sent.
function breachRangeFetcher() {
  const rawBase = process.env.SATRINE_BREACH_API_BASE || 'https://api.pwnedpasswords.com/range/';
  const base = rawBase.replace(/\/?$/, '/');
  return async (prefix) => {
    const controller = new AbortController();
    const timer = setTimeout(() => { try { controller.abort(); } catch (_) { /* ignore */ } }, 20000);
    try {
      const res = await normalSession.fetch(`${base}${prefix}`, {
        headers: { 'User-Agent': USER_AGENT, 'Add-Padding': 'true' },
        signal: controller.signal, cache: 'no-store',
      });
      if (!res.ok) throw new Error(`The breach service answered with status ${res.status}.`);
      return await res.text();
    } finally { clearTimeout(timer); }
  };
}

async function vaultBreachCheck() {
  if (!passwordStore || !vaultLock || !vaultLock.hasLock() || !vaultUnlocked) {
    return { ok: false, locked: true, error: 'Unlock the Password Vault first.' };
  }
  if (settings.passwordManagement === false) return { ok: false, error: 'Password management is turned off in Settings.' };
  const lib = getBreachLib();
  const fetchRange = breachRangeFetcher();
  const entries = passwordStore.list();
  const results = {};
  let checked = 0;
  let breached = 0;
  let failed = 0;
  for (const entry of entries) {
    try {
      const count = await lib.breachCount(entry.password, fetchRange, { cache: breachCache });
      results[entry.id] = { count, breached: count > 0 };
      checked += 1;
      if (count > 0) breached += 1;
    } catch (_) {
      results[entry.id] = { count: 0, breached: false, error: true };
      failed += 1;
    }
  }
  return { ok: true, results, checkedAt: Date.now(), checked, breached, failed, total: entries.length };
}

// Check one password typed in the Add/Edit login form or made by the generator. Same k-anonymity
// range request as vaultBreachCheck(): only the first 5 characters of a SHA-1 hash leave this
// computer, and the answer is not saved. A warning in the form never blocks saving.
async function vaultCheckPassword(password) {
  if (!passwordStore || !vaultLock || !vaultLock.hasLock() || !vaultUnlocked) {
    return { ok: false, locked: true, error: 'Unlock the Password Vault first.' };
  }
  if (settings.passwordManagement === false) return { ok: false, error: 'Password management is turned off in Settings.' };
  const secret = String(password == null ? '' : password);
  if (!secret) return { ok: false, error: 'Type a password to check.' };
  if (secret.length > 1000) return { ok: false, error: 'That password is too long to check.' };
  const lib = getBreachLib();
  const count = await lib.breachCount(secret, breachRangeFetcher(), { cache: breachCache });
  return { ok: true, count, breached: count > 0 };
}

// Talk to Satrine: optional Windows speech recognition. Nothing is sent to a remote service.
function voiceSendState(extra = {}) {
  if (win && !win.isDestroyed()) win.webContents.send('voice:state', { listening: Boolean(voiceState.listening), ...extra });
}

function clearVoiceProcess() {
  if (voiceState.timer) { clearTimeout(voiceState.timer); voiceState.timer = null; }
  voiceState.child = null;
}

function stopVoiceListening({ silent = false } = {}) {
  const wasListening = voiceState.listening;
  voiceState.stopping = true;
  voiceState.listening = false;
  if (voiceState.child) {
    try { voiceState.child.kill(); } catch (_) { /* ignore */ }
  }
  clearVoiceProcess();
  voiceState.stopping = false;
  if (wasListening && !silent) voiceSendState({ canceled: true });
  broadcast();
}

function finishVoiceTranscript(transcript, error = '') {
  clearVoiceProcess();
  voiceState.listening = false;
  voiceState.stopping = false;
  voiceState.child = null;
  voiceSendState({ transcript: String(transcript || ''), error: error || '' });
  broadcast();
}

function voiceListen() {
  if (settings.voiceEnabled === false) return { ok: false, error: 'Voice commands are turned off. You can turn them on in Settings.' };
  if (!settings.voicePermissionGranted) return { ok: false, permissionNeeded: true, error: 'Microphone permission is needed before Satrine can listen.' };
  if (voiceState.listening) return { ok: true, listening: true };
  if (VOICE_TEST_TRANSCRIPT) {
    voiceState.listening = true;
    voiceSendState({});
    broadcast();
    voiceState.timer = setTimeout(() => {
      if (!voiceState.listening) return;
      finishVoiceTranscript(VOICE_TEST_TRANSCRIPT);
    }, 700);
    return { ok: true, listening: true };
  }
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Talk to Satrine voice commands use Windows speech recognition. They are not available on this computer.' };
  }
  const script = [
    'Add-Type -AssemblyName System.Speech',
    '$culture = [System.Globalization.CultureInfo]::CurrentUICulture',
    'try { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture) } catch { $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine }',
    '$engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))',
    '$engine.SetInputToDefaultAudioDevice()',
    '$result = $engine.Recognize([TimeSpan]::FromSeconds(12))',
    'if ($result -ne $null) { Write-Output ("VOICE_JSON:" + (@{ text = $result.Text } | ConvertTo-Json -Compress)) } else { Write-Output "VOICE_JSON:{\"text\":\"\"}" }',
  ].join('; ');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  let child;
  try {
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    return { ok: false, error: 'Windows speech recognition could not start on this computer.' };
  }
  voiceState.listening = true;
  voiceState.stopping = false;
  voiceState.child = child;
  let stdout = '';
  child.stdout.on('data', (chunk) => { stdout += String(chunk); if (stdout.length > 20000) stdout = stdout.slice(-20000); });
  child.on('error', () => {
    if (voiceState.child !== child) return;
    finishVoiceTranscript('', 'Windows speech recognition could not start. Check that a microphone is connected.');
  });
  child.on('close', () => {
    if (voiceState.child !== child) return;
    if (voiceState.stopping) { clearVoiceProcess(); return; }
    const line = stdout.split(/\r?\n/).reverse().find((l) => l.trim().startsWith('VOICE_JSON:'));
    if (!line) {
      finishVoiceTranscript('', 'Satrine did not hear a command. Check your microphone and try again.');
      return;
    }
    let text = '';
    try {
      const parsed = JSON.parse(line.trim().slice('VOICE_JSON:'.length));
      text = String(parsed && parsed.text || '').trim();
    } catch (_) { text = ''; }
    if (!text) finishVoiceTranscript('', 'Satrine did not hear a command. Try again and speak clearly.');
    else finishVoiceTranscript(text);
  });
  voiceState.timer = setTimeout(() => {
    if (voiceState.child === child && voiceState.listening) {
      try { child.kill(); } catch (_) { /* ignore */ }
      finishVoiceTranscript('', 'Listening timed out. Try again and speak clearly.');
    }
  }, 22000);
  voiceSendState({});
  broadcast();
  return { ok: true, listening: true };
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------
/** Scan this computer's browser profiles for the import UI. Other browsers are only read, never changed. */
async function scanBrowserProfiles() {
  try {
    const sources = await getBookmarksImport().scanInstalledBrowsers(process.env);
    importCache = new Map(sources.map((s) => [s.id, s]));
    return {
      ok: true,
      sources: sources.map((s) => ({
        id: s.id,
        browser: s.browser,
        profile: s.profile,
        count: s.bookmarks.length,
        bookmarks: s.bookmarks.length,
        history: (s.history || []).length,
        settings: s.settings || 0,
        passwords: s.passwords || 0,
        error: s.error || null,
      })),
    };
  } catch (err) {
    return { ok: false, sources: [], error: err.message };
  }
}

/** Import bookmarks and history from scanned browser profiles, with optional settings and saved passwords. */
async function importBrowserProfiles({ sourceIds = [], includeSettings = false, includePasswords = false } = {}) {
  const ids = Array.isArray(sourceIds) ? sourceIds : [];
  let missing = false;
  const entries = [];
  const historyEntries = [];
  const profileSources = [];
  const collect = () => {
    entries.length = 0;
    historyEntries.length = 0;
    profileSources.length = 0;
    for (const id of ids) {
      const source = importCache.get(id);
      if (!source) { missing = true; continue; }
      entries.push(...(source.bookmarks || []));
      historyEntries.push(...(source.history || []));
      profileSources.push(source);
    }
  };
  collect();
  if (missing) {
    try {
      const sources = await getBookmarksImport().scanInstalledBrowsers(process.env);
      importCache = new Map(sources.map((s) => [s.id, s]));
      missing = false;
      collect();
    } catch (_) { /* use what was already collected */ }
  }
  if (!profileSources.length) {
    return { ok: false, error: 'None of the selected browser profiles could be read. Scan again and retry.' };
  }
  const bookResult = addImportedBookmarks(entries);
  const historyResult = addImportedHistory(historyEntries);
  const settingsResult = includeSettings
    ? applyImportedProfileSettings(profileSources.map((s) => s.settingsData).filter(Boolean))
    : { count: 0, keys: [] };
  const passwordResult = includePasswords
    ? await importPasswordsFromSources(profileSources)
    : { added: 0, skipped: 0, failed: 0, unsupported: 0 };
  return {
    ok: true,
    ...bookResult,
    historyAdded: historyResult.added,
    historySkipped: historyResult.skipped,
    settingsImported: settingsResult.count,
    passwordsAdded: passwordResult.added,
    passwordsSkipped: passwordResult.skipped,
    passwordsFailed: passwordResult.failed + passwordResult.unsupported,
    profiles: profileSources.length,
  };
}

function registerIpc() {
  ipcMain.handle('welcome:open', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    return openWelcomeTab();
  });

  ipcMain.handle('welcome:action', async (event, action) => {
    const tab = welcomeTabForSender(event);
    if (!tab) return { ok: false };
    if (action === 'settings') {
      focusWindow();
      if (win && !win.isDestroyed()) win.webContents.focus();
      sendCommand('open-settings');
      return { ok: true };
    }
    if (action === 'torrents') return openTorrentsTab();
    if (action === 'start') {
      // Return to the tab that opened Welcome, even across normal/private sessions.
      const returnTab = tab.welcomeReturnId ? tabs.get(tab.welcomeReturnId) : null;
      const others = [...tabs.values()].filter((item) => item.id !== tab.id && !isWelcomeUrl(item.url));
      const target = (returnTab && !isWelcomeUrl(returnTab.url) ? returnTab : null)
        || others.find((item) => item.private === tab.private)
        || others[others.length - 1];
      if (target) {
        await closeTab(tab.id);
        activateTab(target.id);
      } else {
        loadNewTab(tab);
      }
      return { ok: true };
    }
    return { ok: false };
  });

  // Welcome page data import step. Only the Welcome tab can call these. Saved passwords are
  // imported only when the page sends both the ticked consent box and the saved-passwords choice.
  ipcMain.handle('welcome:importScan', async (event) => {
    if (!welcomeTabForSender(event)) return { ok: false, sources: [] };
    return scanBrowserProfiles();
  });

  ipcMain.handle('welcome:importRun', async (event, payload = {}) => {
    if (!welcomeTabForSender(event)) return { ok: false, error: 'Not allowed.' };
    const includePasswords = payload.includePasswords === true && payload.consent === true;
    return importBrowserProfiles({
      sourceIds: Array.isArray(payload.sourceIds) ? payload.sourceIds.map(String) : [],
      includeSettings: false,
      includePasswords,
    });
  });

  ipcMain.handle('torrents:open', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    return openTorrentsTab();
  });

  ipcMain.handle('torrents:getState', (event) => {
    if (!isTrustedTorrentSender(event)) return null;
    return torrentStatePayload();
  });

  ipcMain.handle('torrents:add', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !torrentManager) return { ok: false, error: 'Not allowed.' };
    try {
      const record = await torrentManager.add(payload.input, { savePath: payload.savePath || '' });
      return { ok: true, savePath: record.savePath };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not add that torrent.' };
    }
  });

  ipcMain.handle('torrents:addFile', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !torrentManager) return { ok: false, error: 'Not allowed.' };
    try {
      if (typeof payload.data !== 'string' || !payload.data) return { ok: false, error: 'Could not read that .torrent file.' };
      const record = await torrentManager.addFile(Buffer.from(payload.data, 'base64'), payload.name, { savePath: payload.savePath || '' });
      return { ok: true, savePath: record.savePath };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not add that .torrent file.' };
    }
  });

  ipcMain.handle('torrents:pause', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !torrentManager) return { ok: false, error: 'Not allowed.' };
    try {
      await torrentManager.pause(String(payload.id || ''));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not pause that torrent.' };
    }
  });

  ipcMain.handle('torrents:resume', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !torrentManager) return { ok: false, error: 'Not allowed.' };
    try {
      await torrentManager.resume(String(payload.id || ''));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not resume that torrent.' };
    }
  });

  ipcMain.handle('torrents:remove', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !torrentManager) return { ok: false, error: 'Not allowed.' };
    try {
      const result = await torrentManager.remove(String(payload.id || ''));
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not remove that torrent.' };
    }
  });

  ipcMain.handle('torrents:openFolder', (event, payload = {}) => {
    if (!isTrustedTorrentSender(event)) return { ok: false, error: 'Not allowed.' };
    return openTorrentFolder(payload.id ? String(payload.id) : null);
  });

  ipcMain.handle('torrents:chooseFolder', async (event, payload = {}) => {
    if (!isTrustedTorrentSender(event) || !win) return { ok: false, error: 'Not allowed.' };
    try {
      const res = await dialog.showOpenDialog(win, {
        title: 'Choose save folder for this torrent',
        defaultPath: payload.defaultPath ? String(payload.defaultPath) : effectiveTorrentDir(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      return { ok: true, path: path.resolve(res.filePaths[0]) };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not choose that folder.' };
    }
  });

  ipcMain.handle('torrents:chooseDefaultFolder', async (event) => {
    if (!isTrustedTorrentSender(event) || !win) return { ok: false, error: 'Not allowed.' };
    try {
      const res = await dialog.showOpenDialog(win, {
        title: 'Choose default torrent save folder',
        defaultPath: effectiveTorrentDir(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      const chosen = setTorrentFolder(res.filePaths[0]);
      log(`Torrent default save folder changed to: ${chosen}`);
      return { ok: true, path: chosen, downloadDir: chosen };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not change the save folder.' };
    }
  });

  ipcMain.handle('app:chooseFolder', async (event, { target } = {}) => {
    if (!isTrustedSender(event) || !win) return { ok: false, error: 'Not allowed.' };
    const isTorrent = target === 'torrent';
    if (!isTorrent && target !== 'download') return { ok: false, error: 'Unknown folder type.' };
    try {
      const res = await dialog.showOpenDialog(win, {
        title: isTorrent ? 'Choose default torrent save folder' : 'Choose download folder',
        defaultPath: isTorrent ? effectiveTorrentDir() : effectiveDownloadDir(),
        properties: ['openDirectory', 'createDirectory'],
      });
      if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
      if (isTorrent) {
        const chosen = setTorrentFolder(res.filePaths[0]);
        notify(`Torrent save folder changed to ${chosen}.`, 'success');
        return { ok: true, path: chosen };
      }
      const chosen = setDownloadFolder(res.filePaths[0]);
      notify(`Download folder changed to ${chosen}.`, 'success');
      return { ok: true, path: chosen };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not change the folder.' };
    }
  });

  ipcMain.handle('app:getState', (event) => {
    if (!isTrustedSender(event)) return null;
    return snapshot();
  });

  // The "Appearance / Themes" button on the New Tab page asks the browser UI to open the theme gallery.
  ipcMain.on('newtab:openThemes', (event) => {
    if (!isNewTabSender(event)) return;
    if (!win || win.isDestroyed()) return;
    try {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
      win.webContents.focus();
    } catch (_) { /* ignore */ }
    sendCommand('open-themes');
  });

  ipcMain.handle('theme:getTabTheme', (event) => {
    try {
      if (!isMainFrameEvent(event)) return null;
      if (!isInternalThemeUrl(event.senderFrame.url)) return null;
      const tab = [...tabs.values()].find((item) => !item.wc.isDestroyed() && item.wc === event.sender);
      if (!tab) return null;
      return themePayloadForUrl(event.senderFrame.url, { isPrivate: Boolean(tab.private) });
    } catch (_) { return null; }
  });

  ipcMain.handle('theme:uploadBackground', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const tempFile = `${THEME_BACKGROUND_FILE}.${process.pid}.tmp`;
    try {
      const picked = await dialog.showOpenDialog(win, {
        title: 'Choose a theme background image',
        buttonLabel: 'Use image',
        properties: ['openFile'],
        filters: [{
          name: `Images (${Object.values(THEME_IMAGE_TYPES).map((type) => type.label).join(', ')})`,
          extensions: [...new Set(Object.values(THEME_IMAGE_TYPES).flatMap((type) => [...type.extensions]))],
        }],
      });
      if (!picked || picked.canceled || !Array.isArray(picked.filePaths) || !picked.filePaths[0]) {
        return { ok: false, canceled: true };
      }
      const filePath = picked.filePaths[0];
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile()) return { ok: false, error: 'Choose an image file.' };
      if (stat.size <= 0) return { ok: false, error: 'That image file is empty.' };
      if (stat.size > MAX_THEME_IMAGE_BYTES) return { ok: false, error: 'That image is too large. Choose an image up to 20 MB.' };
      const buffer = await fs.promises.readFile(filePath);
      if (buffer.length > MAX_THEME_IMAGE_BYTES) return { ok: false, error: 'That image is too large. Choose an image up to 20 MB.' };
      const mime = detectImageMime(buffer);
      if (!isSupportedThemeImage(mime)) {
        return { ok: false, error: 'That file is not a supported image. Choose a PNG, JPEG, WebP, GIF or BMP image.' };
      }
      await fs.promises.writeFile(tempFile, buffer, { mode: 0o600 });
      await fs.promises.rename(tempFile, THEME_BACKGROUND_FILE);
      settings.themeBackground = mime;
      settings.themeBackgroundName = cleanThemeImageName(path.basename(filePath));
      settings.themeBackgroundVersion = Date.now();
      settingsStore.set(settings);
      sendThemeToTabs();
      broadcast();
      return { ok: true, settings, theme: themePayload() };
    } catch (err) {
      log(`Theme background upload error: ${err.message}`);
      try { await fs.promises.rm(tempFile, { force: true }); } catch (_) { /* ignore */ }
      return { ok: false, error: 'Could not use that image. Try another file.' };
    }
  });

  ipcMain.handle('theme:removeBackground', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    try {
      await fs.promises.rm(THEME_BACKGROUND_FILE, { force: true });
    } catch (err) {
      log(`Theme background remove error: ${err.message}`);
      return { ok: false, error: 'Could not remove the background image. Close any app using the file and try again.' };
    }
    settings.themeBackground = '';
    settings.themeBackgroundName = '';
    settings.themeBackgroundVersion = 0;
    settingsStore.set(settings);
    sendThemeToTabs();
    broadcast();
    return { ok: true, settings, theme: themePayload() };
  });

  ipcMain.handle('app:setSetting', (event, { key, value } = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (key === 'vpnEnabled') return setVpnEnabled(value);
    return applySettingValue(key, value);
  });

  ipcMain.handle('app:restoreDefaults', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    try { return await restoreDefaultSettings(); } catch (err) {
      log(`Restore to default error: ${err.message}`);
      return { ok: false, error: err.message || 'Could not restore the default settings.' };
    }
  });

  ipcMain.handle('backup:create', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return createSatrineBackup();
  });

  ipcMain.handle('backup:restore', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return restoreSatrineBackupFromFile();
  });

  ipcMain.handle('session:restoreLast', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const res = await restorePreviousSessionFromRescue();
    previousSession = [];
    broadcast();
    return res;
  });

  ipcMain.handle('session:dismissLast', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    previousSession = [];
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('firstRun:complete', (event, draft = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return completeFirstRun(draft);
  });

  ipcMain.handle('safety:action', (event, { action } = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    const tab = tabs.get(activeTabId);
    if (action === 'back') return cancelTabSafety(tab);
    if (action === 'continue') return allowTabSafety(tab);
    return { ok: false, error: 'Unknown safety action.' };
  });

  ipcMain.handle('app:setTorEnabled', async (event, { enabled }) => {
    if (!isTrustedSender(event)) return { ok: false };
    return setTorEnabled(enabled);
  });

  ipcMain.handle('app:retryTor', async (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    await restartTorService();
    return { ok: true };
  });

  ipcMain.handle('app:retryVpn', async (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    return retryVpn();
  });

  ipcMain.handle('app:setDefaultBrowser', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    if (process.platform !== 'win32') return { ok: false, error: 'Setting the default browser is only available on Windows.' };
    const reg = await ensureDefaultBrowserRegistration();
    if (!reg.ok) log(`Default browser registration failed: ${reg.error || 'unknown error'}`);
    const opened = await getDefaultBrowserLib().openDefaultAppsSettings(shell);
    if (opened.ok) return { ok: true };
    return { ok: false, error: opened.error || 'Could not open Windows Default apps settings.' };
  });

  // The Google sign-in bar opens the sign-in page in an installed Chrome or Edge.
  ipcMain.handle('googleSignIn:openInBrowser', (event, { browser } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const tab = activeTabId ? tabs.get(activeTabId) : null;
    const bar = googleSignInBarForTab(tab);
    if (!bar) return { ok: false, error: 'This page is not a Google sign-in page.' };
    return openInInstalledBrowser(String(browser || ''), bar.targetUrl, { browsers: externalBrowsers() });
  });

  // Clear history by date: range is 'all' (default), 'hour', 'day', 'week' or 'month'.
  // A range removes the visits inside that time span; entries outside it stay.
  ipcMain.handle('app:clearData', async (event, { scope, range } = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    let historyCleared = 0;
    if (scope === 'history' || scope === 'all') {
      const spans = { hour: 3600000, day: 86400000, week: 7 * 86400000, month: 30 * 86400000 };
      const rangeLabels = { hour: 'the last hour', day: 'the last 24 hours', week: 'the last 7 days', month: 'the last 4 weeks' };
      const span = spans[range];
      const removed = span ? history.filter((h) => Number(h.visitedAt || 0) >= Date.now() - span) : [...history];
      if (removed.length) {
        historyCleared = removed.length;
        pushUndo({ type: 'history-clear', label: 'History cleared', data: { items: removed } });
        const removedIds = new Set(removed.map((h) => h.id));
        history = span ? history.filter((h) => !removedIds.has(h.id)) : [];
        saveHistory();
        recordActivity('history-removed', {
          title: span ? `Browsing history from ${rangeLabels[range]} was cleared` : 'Browsing history was cleared',
          detail: span
            ? `History visits from ${rangeLabels[range]} were removed. Older history, open tabs, favorites and saved passwords did not change.`
            : 'History on this computer was cleared. Open tabs, favorites and saved passwords did not change.',
          actions: [{ action: 'undo-last', label: 'Undo' }],
        });
      }
    }
    if (scope === 'cookies' || scope === 'cache' || scope === 'all') {
      try {
        await normalSession.clearStorageData();
        await normalSession.clearCache();
        await normalSession.clearAuthCache();
      } catch (err) {
        log(`clear data error: ${err.message}`);
      }
      // Also drop the saved session cookies, so cleared cookies cannot come back after a restart.
      await saveRememberSessionCookies();
    }
    notify('Browsing data cleared.', 'success', historyCleared ? { action: 'undo-last', label: 'Undo' } : null);
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('update:getState', (event) => {
    if (!isTrustedSender(event)) return null;
    return updatePayload();
  });

  ipcMain.handle('update:check', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return checkForUpdates();
  });

  ipcMain.handle('update:checkAndInstall', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return checkAndInstallUpdate();
  });

  ipcMain.handle('update:download', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return downloadUpdate();
  });

  ipcMain.handle('update:install', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return installUpdate();
  });

  ipcMain.handle('update:openFolder', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    try {
      if (verifiedUpdateFile && fs.existsSync(verifiedUpdateFile)) { shell.showItemInFolder(verifiedUpdateFile); return { ok: true }; }
      fs.mkdirSync(UPDATE_DOWNLOAD_DIR, { recursive: true });
      const opened = await shell.openPath(UPDATE_DOWNLOAD_DIR);
      return opened ? { ok: false, error: opened } : { ok: true };
    } catch (err) {
      return { ok: false, error: (err && err.message) || 'Could not open the updates folder.' };
    }
  });

  ipcMain.handle('app:zoom', (event, { direction }) => {
    if (!isTrustedSender(event)) return { ok: false };
    zoomActive(direction);
    return { ok: true };
  });

  ipcMain.handle('nav:go', async (event, { input, newTab }) => {
    if (!isTrustedSender(event)) return { ok: false };
    const target = resolveInput(input, settings.searchEngine, customSearch());
    if (!target) return { ok: false, error: 'Enter an address or search text.' };

    if (newTab) {
      const tab = await createTab(target, { active: true });
      if (!tab) return { ok: false, error: 'Could not open a tab.' };
      if (tab.pendingUrl) return { ok: false, blocked: true, url: target };
      if (tab.safety) return { ok: false, safety: true, blocked: true, url: target };
      const ok = tab.url !== NEWTAB_URL;
      return { ok, url: target };
    }

    if (routeBlocksUrl(target)) {
      const tab = tabs.get(activeTabId);
      if (tab) tab.pendingUrl = target;
      notify(routeHoldMessage(), 'warning');
      broadcast();
      return { ok: false, blocked: true, url: target };
    }

    const tab = tabs.get(activeTabId);
    if (!tab) {
      await createTab(target, { active: true });
      return { ok: true, url: target };
    }
    if (tab.newTab) tab.newTab = false;
    const ok = navigateTab(tab, target);
    if (!ok && tab.safety) return { ok: false, safety: true, blocked: true, url: target };
    return { ok, url: target };
  });

  ipcMain.handle('tabs:create', async (event, opts = {}) => {
    if (!isTrustedSender(event)) return null;
    const tab = await createTab(NEWTAB_URL, { private: Boolean(opts.private), active: opts.active !== false });
    return tab ? publicTab(tab) : null;
  });

  ipcMain.handle('tabs:close', async (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    await closeTab(id);
    return { ok: true };
  });

  ipcMain.handle('tabs:activate', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    activateTab(id);
    return { ok: true };
  });

  ipcMain.handle('tabs:action', async (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    const { action, id, ...extra } = payload || {};
    return tabAction(action, id || activeTabId, extra);
  });

  ipcMain.handle('tabs:menu', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    showTabMenu(id);
    return { ok: true };
  });

  ipcMain.handle('bookmarks:toggle', (event, { url, title }) => {
    if (!isTrustedSender(event)) return { ok: false };
    return toggleBookmark(url, title);
  });

  ipcMain.handle('bookmarks:remove', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    const before = bookmarks.length;
    const removed = bookmarks.find((b) => b.id === id);
    if (removed) writeBookmarksBackup(bookmarks);
    bookmarks = bookmarks.filter((b) => b.id !== id);
    if (bookmarks.length !== before) {
      if (removed) {
        pushUndo({ type: 'bookmark-remove', label: `Favorite removed: ${removed.title || removed.url}`, data: { bookmark: removed } });
        recordActivity('bookmark-removed', {
          title: 'A favorite website was removed',
          detail: removed.title || removed.url,
          actions: [{ action: 'undo-last', label: 'Undo' }, { action: 'open-bookmarks', label: 'Open Bookmarks' }],
        });
        notify('Favorite website removed.', 'info', { action: 'undo-last', label: 'Undo' });
      }
      saveBookmarks();
      broadcast();
    }
    return { ok: true, undoable: Boolean(removed) };
  });

  ipcMain.handle('bookmarks:overflowMenu', (event, { items, pos } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return showBookmarkOverflowMenu(items, pos);
  });

  ipcMain.handle('bookmarks:add', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return addBookmark(payload);
  });

  ipcMain.handle('bookmarks:update', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const bm = bookmarks.find((b) => b.id === payload.id);
    if (!bm) return { ok: false, error: 'Bookmark not found.' };
    const before = { title: bm.title, url: bm.url, folder: bm.folder, icon: bm.icon || '', onHome: Boolean(bm.onHome) };
    const cleanUrl = payload.url !== undefined ? normalizeWebUrl(payload.url) : bm.url;
    if (!cleanUrl) return { ok: false, error: 'Enter a full web address starting with http:// or https://' };
    if (payload.url !== undefined && cleanUrl !== bm.url && bookmarks.some((b) => b.url === cleanUrl && b.id !== bm.id)) {
      return { ok: false, error: 'That website is already in your bookmarks.' };
    }
    if (payload.title !== undefined) {
      const nextTitle = String(payload.title || '').trim().slice(0, 300);
      bm.title = nextTitle || getBookmarksImport().cleanTitle('', cleanUrl);
    }
    bm.url = cleanUrl;
    if (payload.folder !== undefined) bm.folder = String(payload.folder || 'Bookmarks Bar').trim().slice(0, 80) || 'Bookmarks Bar';
    if (payload.icon !== undefined) bm.icon = String(payload.icon || '').trim().slice(0, 2);
    if (payload.onHome !== undefined) bm.onHome = Boolean(payload.onHome);
    const after = { title: bm.title, url: bm.url, folder: bm.folder, icon: bm.icon || '', onHome: Boolean(bm.onHome) };
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      pushUndo({ type: 'bookmark-update', label: `Favorite changed: ${before.title || before.url}`, data: { id: bm.id, before, after } });
      saveBookmarks();
      broadcast();
    }
    return { ok: true };
  });

  ipcMain.handle('bookmarks:move', (event, { id, direction } = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    const index = bookmarks.findIndex((b) => b.id === id);
    if (index < 0) return { ok: false, error: 'Bookmark not found.' };
    const target = direction === 'up' || direction === 'top' ? index - 1 : index + 1;
    if (target < 0 || target >= bookmarks.length) return { ok: false, error: 'That favorite is already at the edge of the list.' };
    const order = bookmarks.map((b) => b.id);
    const [item] = bookmarks.splice(index, 1);
    bookmarks.splice(target, 0, item);
    pushUndo({ type: 'bookmark-move', label: 'Favorite order changed', data: { order } });
    saveBookmarks();
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('history:remove', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    const item = history.find((h) => h.id === id);
    if (item) pushUndo({ type: 'history-remove', label: 'History item removed', data: { item } });
    history = history.filter((h) => h.id !== id);
    saveHistory();
    if (item) {
      recordActivity('history-removed', {
        title: 'A history item was removed',
        detail: item.title || item.url,
        actions: [{ action: 'undo-last', label: 'Undo' }],
      });
    }
    broadcast();
    return { ok: true, undoable: Boolean(item) };
  });

  ipcMain.handle('history:clear', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (history.length) pushUndo({ type: 'history-clear', label: 'History cleared', data: { items: [...history] } });
    history = [];
    saveHistory();
    recordActivity('history-removed', {
      title: 'Browsing history was cleared',
      detail: 'History on this computer was cleared. Open tabs, favorites and saved passwords did not change.',
      actions: [{ action: 'undo-last', label: 'Undo' }],
    });
    notify('History cleared.', 'success', { action: 'undo-last', label: 'Undo' });
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('browsers:scan', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, sources: [] };
    return scanBrowserProfiles();
  });

  ipcMain.handle('bookmarks:import', async (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    return importBrowserProfiles({
      sourceIds: payload.sourceIds,
      includeSettings: Boolean(payload.includeSettings),
      includePasswords: Boolean(payload.includePasswords),
    });
  });

  ipcMain.handle('bookmarks:importHtml', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, canceled: true };
    const result = await dialog.showOpenDialog(win, {
      title: 'Import bookmarks from a browser file',
      properties: ['openFile'],
      filters: [
        { name: 'Bookmark files (HTML, JSON, SQLite)', extensions: ['html', 'htm', 'json', 'sqlite', 'sqlite3', 'db'] },
        { name: 'Bookmarks HTML', extensions: ['html', 'htm'] },
        { name: 'Bookmarks JSON (Chrome, Edge, Firefox)', extensions: ['json'] },
        { name: 'Firefox places.sqlite', extensions: ['sqlite', 'sqlite3', 'db'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    try {
      const data = await getBookmarksImport().parseBookmarksFile(result.filePaths[0]);
      const bookResult = addImportedBookmarks(data.bookmarks || []);
      const historyResult = addImportedHistory(data.history || []);
      return {
        ok: true,
        ...bookResult,
        historyAdded: historyResult.added,
        historySkipped: historyResult.skipped,
        profiles: 1,
      };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('pdf:open', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return openPdfDialog();
  });

  ipcMain.handle('downloads:action', async (event, { action, id }) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (action === 'clear') {
      downloads = downloads.filter((d) => d.state === 'progressing');
      broadcast();
      return { ok: true };
    }
    const record = downloads.find((d) => d.id === id);
    if (!record) return { ok: false };
    if (action === 'remove') {
      downloads = downloads.filter((d) => d.id !== id);
      notify('Removed from the downloads list. The file was not deleted.', 'info');
      broadcast();
      return { ok: true };
    }
    if (action === 'retry') {
      if (!getAssistLib().canRetryDownload(record)) return { ok: false, error: 'This download cannot be tried again.' };
      const sourceSession = record.private ? privateSession : normalSession;
      if (!sourceSession) return { ok: false, error: 'The browser session is not ready.' };
      const retryUrl = record.url;
      const wasPrivate = Boolean(record.private);
      try {
        downloads = downloads.filter((d) => d.id !== id);
        await sourceSession.downloadURL(retryUrl);
        recordActivity('download', {
          title: `Download tried again: ${record.filename}`,
          detail: 'Satrine started the download again. Open Downloads to see the result.',
          private: wasPrivate,
          actions: [{ action: 'open-downloads', label: 'Open Downloads' }],
        });
        broadcast();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: 'Satrine could not start that download again.' };
      }
    }
    if (!record.path) return { ok: false };
    if (action === 'open') {
      if (record.state !== 'completed') return { ok: false };
      if (isPdfPath(record.path)) return openPdfFile(record.path);
      const err = await shell.openPath(record.path);
      return { ok: !err, error: err || null };
    }
    if (action === 'show') {
      shell.showItemInFolder(record.path);
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('find:start', (event, { query, findNext, forward }) => {
    if (!isTrustedSender(event)) return { ok: false };
    const tab = tabs.get(activeTabId);
    const text = String(query || '');
    if (!tab || !text) return { ok: false, matches: 0 };
    try {
      tab.wc.findInPage(text, { findNext: Boolean(findNext), forward: forward !== false });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('find:stop', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    const tab = tabs.get(activeTabId);
    try { if (tab) tab.wc.stopFindInPage('clearSelection'); } catch (_) { /* ignore */ }
    return { ok: true };
  });

  ipcMain.handle('ai:ask', async (event, { messages, useContext, task } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return handleAiAsk(messages, { useContext: useContext !== false, task: typeof task === 'string' ? task.slice(0, 40) : '' });
  });

  // Explain it (Easy Mode only). Only a normal web tab may ask for the on-page button state
  // or send a click request, and only the browser window may ask for the explanation itself.
  ipcMain.handle('explain:state', (event) => {
    const page = pageForSenderEvent(event);
    if (!page || !page.tab || page.tab.newTab || page.tab.wc !== event.sender) return { enabled: false };
    return { enabled: explainItActive() };
  });

  ipcMain.on('explain:request', (event, payload) => {
    const page = pageForSenderEvent(event);
    // Only a real top-level web tab can open the dialog; popup pages are not tabs.
    if (!page || !page.tab || page.tab.wc !== event.sender || page.tab.newTab || !explainItActive()) return;
    openExplainIt(page.tab, payload && payload.text);
  });

  ipcMain.handle('explain:ask', async (event, { text, simpler } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, code: 'denied', error: 'Not allowed.' };
    if (!explainItActive()) return { ok: false, code: 'disabled', error: 'Explain it works only in Easy Mode. Turn on Easy Mode in Settings to use it.' };
    return handleExplainIt(text, { simpler: Boolean(simpler) });
  });

  function vaultPublicStatus() {
    const status = vaultLock ? vaultLock.status() : { hasLock: false, totpEnabled: false, lockedUntil: 0 };
    const hasLock = Boolean(status.hasLock);
    return {
      ...status,
      unlocked: Boolean(hasLock && vaultUnlocked),
      entryCount: passwordStore ? passwordStore.count() : 0,
      helloEnabled: Boolean(helloUnlock && helloUnlock.isEnabled()),
    };
  }

  /** Current one-time code for a saved login, or '' when it has no readable code key. */
  function vaultTotpForEntry(entry) {
    if (!entry || !entry.totp) return '';
    const secret = passwordStore.totpSecretFor(entry.id);
    if (!secret) return '';
    try { return getVaultLib().generateTotp(secret) || ''; } catch (_) { return ''; }
  }

  function requireVaultUnlocked(event) {
    if (!isTrustedSender(event) || !passwordStore || !vaultLock) return { ok: false, error: 'Not allowed.' };
    if (!vaultLock.hasLock() || !vaultUnlocked) return { ok: false, locked: true, error: 'Unlock the Password Vault first.' };
    return null;
  }

  ipcMain.handle('vault:status', (event) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:setup', (event, payload = {}) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    const result = vaultLock.setup(payload.password);
    if (!result.ok) return result;
    if (helloUnlock) helloUnlock.disable();
    vaultUnlocked = false;
    vaultSetupPending = false;
    if (payload.enableTotp) {
      const totp = vaultLock.beginTotpSetup();
      if (!totp.ok) return totp;
      vaultSetupPending = true;
      return { ok: true, unlocked: false, totpSetup: { secret: totp.secret, uri: totp.uri }, ...vaultPublicStatus() };
    }
    vaultUnlocked = true;
    touchVault();
    return { ok: true, unlocked: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:totpConfirm', (event, { code } = {}) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    const result = vaultLock.confirmTotpSetup(code);
    if (!result.ok) return result;
    if (vaultSetupPending) {
      vaultSetupPending = false;
      vaultUnlocked = true;
      touchVault();
    }
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:totpSkip', (event) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    if (!vaultSetupPending) return { ok: false, error: 'No 2FA setup is in progress.' };
    vaultLock.cancelTotpSetup();
    vaultSetupPending = false;
    vaultUnlocked = true;
    touchVault();
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:totpCancel', (event) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    vaultLock.cancelTotpSetup();
    return { ok: true };
  });

  ipcMain.handle('vault:unlock', (event, payload = {}) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    if (!vaultLock.hasLock()) return { ok: false, error: 'Set up the Password Vault lock first.' };
    const result = vaultLock.verifyUnlock(payload.password, payload.code);
    if (!result.ok) return { ...result, ok: false, ...vaultPublicStatus(), unlocked: false };
    vaultUnlocked = true;
    vaultSetupPending = false;
    touchVault();
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:touch', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (vaultUnlocked) touchVault();
    return { ok: true };
  });

  ipcMain.handle('vault:breachCheck', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    touchVault();
    try { return await vaultBreachCheck(); } catch (err) { return { ok: false, error: 'The breach check could not finish. Check your connection and try again.' }; }
  });

  ipcMain.handle('vault:checkPassword', async (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    touchVault();
    try { return await vaultCheckPassword(payload && payload.password); } catch (err) { return { ok: false, error: 'The breach check could not finish. Check your connection and try again.' }; }
  });

  ipcMain.handle('vault:lock', (event) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    vaultUnlocked = false;
    vaultSetupPending = false;
    vaultLock.cancelTotpSetup();
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:reset', (event) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    if (vaultUnlocked) return { ok: false, error: 'Lock the Password Vault before resetting it.' };
    // A forgotten master password can never unlock the old vault. Recovery only offers a
    // fresh start. Erase every saved login before removing the lock so a failed erase never
    // leaves a new master password with access to the old logins.
    let erased = 0;
    if (passwordStore) {
      const cleared = passwordStore.clearAll();
      if (!cleared.ok) return { ok: false, error: cleared.error || 'Could not erase the saved passwords.' };
      erased = cleared.removed;
    }
    const result = vaultLock.reset();
    if (!result.ok) return result;
    if (helloUnlock) helloUnlock.disable();
    vaultUnlocked = false;
    vaultSetupPending = false;
    notify(`Vault reset. ${erased} saved login${erased === 1 ? '' : 's'} erased. Create a new master password to start again.`, 'warning');
    broadcast();
    return { ok: true, erased, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:list', (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return { ...denied, entries: [] };
    return { ok: true, entries: passwordStore.list() };
  });

  ipcMain.handle('vault:scan', async (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return { ...denied, sources: [] };
    try {
      const sources = await getBookmarksImport().scanInstalledBrowsers(process.env);
      importCache = new Map(sources.map((s) => [s.id, s]));
      return {
        ok: true,
        sources: sources
          .filter((s) => s.loginFile && (s.passwords || 0) > 0)
          .map((s) => ({
            id: s.id, browser: s.browser, profile: s.profile, kind: s.kind || 'chromium',
            passwords: s.passwords || 0, error: s.error || null,
          })),
      };
    } catch (err) {
      return { ok: false, sources: [], error: err.message };
    }
  });

  ipcMain.handle('vault:importPasswords', async (event, { sourceIds } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    const ids = Array.isArray(sourceIds) ? sourceIds.map(String) : [];
    let sources = ids.map((id) => importCache.get(id)).filter(Boolean);
    if (sources.length !== ids.length) {
      try {
        const all = await getBookmarksImport().scanInstalledBrowsers(process.env);
        importCache = new Map(all.map((s) => [s.id, s]));
        sources = ids.map((id) => importCache.get(id)).filter(Boolean);
      } catch (_) { /* use the sources that were found in the cache */ }
    }
    if (!sources.length) return { ok: false, error: 'Choose at least one browser profile with saved passwords.', added: 0, skipped: 0, failed: 0, unsupported: 0, profiles: [] };
    const summary = await importPasswordsFromSources(sources);
    return { ok: true, ...summary };
  });

  ipcMain.handle('vault:save', (event, payload = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    const tools = getVaultToolsLib();
    const result = passwordStore.save({
      id: payload.id ? String(payload.id) : null,
      site: payload.site,
      host: payload.host,
      username: payload.username,
      password: payload.password,
      category: payload.category ? tools.normalizeCategory(payload.category) : tools.suggestCategory(payload.host, payload.site),
      totp: payload.totp,
    });
    if (!result.ok) return result;
    const entry = result.entry || {};
    return { ok: true, entry: { id: entry.id, site: entry.site, host: entry.host, username: entry.username, category: entry.category, createdAt: entry.createdAt, updatedAt: entry.updatedAt } };
  });

  ipcMain.handle('vault:totpCode', (event, { id } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    // Do not touch the vault activity time here: the unlocked vault window refreshes the shown
    // codes every second, and that refresh must not keep an idle vault from locking itself.
    const secret = passwordStore.totpSecretFor(String(id || ''));
    if (!secret) return { ok: false, error: 'This saved login has no one-time code.' };
    const state = getVaultLib().totpCodeState(secret);
    if (!state) return { ok: false, error: 'Could not make a one-time code for this login.' };
    return { ok: true, ...state };
  });

  ipcMain.handle('vault:remove', (event, { id } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    return passwordStore.remove(String(id || ''));
  });

  ipcMain.handle('vault:helloStatus', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    if (!helloUnlock) return { ok: true, available: false, enabled: false, reason: 'Windows Hello is not available.' };
    const res = await helloUnlock.availability();
    return { ok: true, available: Boolean(res.available), enabled: Boolean(res.enabled), reason: res.reason || '' };
  });

  ipcMain.handle('vault:helloEnable', async (event, { password } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    if (!helloUnlock) return { ok: false, error: 'Windows Hello is not available.' };
    const avail = await helloUnlock.availability();
    if (!avail.available) return { ok: false, error: avail.reason || 'Windows Hello is not set up on this computer.' };
    const check = vaultLock.verifyPassword(password);
    if (!check.ok) return check;
    const enabled = helloUnlock.enable(password);
    if (!enabled.ok) return enabled;
    notify('One-Tap Unlock with Windows Hello is on.', 'success');
    broadcast();
    return { ok: true, enabled: true, available: true };
  });

  ipcMain.handle('vault:helloDisable', async (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    if (!helloUnlock) return { ok: true, enabled: false };
    const res = helloUnlock.disable();
    if (!res.ok) return res;
    notify('One-Tap Unlock is off.', 'info');
    broadcast();
    return { ok: true, enabled: false };
  });

  ipcMain.handle('vault:unlockHello', async (event, { code } = {}) => {
    if (!isTrustedSender(event) || !vaultLock) return { ok: false, error: 'Not allowed.' };
    if (!vaultLock.hasLock()) return { ok: false, error: 'Set up the Password Vault lock first.' };
    if (!helloUnlock || !helloUnlock.isEnabled()) return { ok: false, error: 'One-Tap Unlock is not turned on. Use your master password.' };
    const status = vaultLock.status();
    if (status.lockedUntil > Date.now()) {
      const seconds = Math.max(1, Math.ceil((status.lockedUntil - Date.now()) / 1000));
      return { ok: false, error: `Too many wrong attempts. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.` };
    }
    if (status.totpEnabled && !/^\d{6}$/.test(String(code || '').trim())) {
      return { ok: false, needsTotp: true, error: 'Enter the 6-digit code from your authenticator app, then try One-Tap Unlock again.' };
    }
    const verified = await helloUnlock.unlock({ reason: 'Unlock your Satrine Password Vault' });
    if (!verified.ok) return { ok: false, canceled: Boolean(verified.canceled), error: verified.error };
    const result = vaultLock.verifyUnlock(verified.password, code || '');
    if (!result.ok) return { ...result, ok: false, ...vaultPublicStatus(), unlocked: false };
    vaultUnlocked = true;
    vaultSetupPending = false;
    touchVault();
    return { ok: true, ...vaultPublicStatus() };
  });

  ipcMain.handle('vault:exportFile', async (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    const entries = passwordStore.list();
    if (!entries.length) return { ok: false, error: 'There are no saved logins to export.' };
    try {
      const confirm = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Export saved passwords?',
        message: 'The export file will contain your passwords in plain text.',
        detail: 'Anyone who can open the file can read your passwords. Save it only in a safe place, use it only to move to another password manager, and delete it when you finish. One-time codes for saved logins are not included in the export.',
        buttons: ['Choose file and export', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
      });
      if (confirm.response !== 0) return { ok: false, canceled: true };
      const stamp = new Date().toISOString().slice(0, 10);
      const picked = await dialog.showSaveDialog(win, {
        title: 'Export Password Vault',
        defaultPath: path.join(app.getPath('documents'), `satrine-passwords-${stamp}.csv`),
        filters: [{ name: 'CSV password file (plain text)', extensions: ['csv'] }, { name: 'JSON password file (plain text)', extensions: ['json'] }],
      });
      if (picked.canceled || !picked.filePath) return { ok: false, canceled: true };
      const format = path.extname(picked.filePath).toLowerCase() === '.json' ? 'json' : 'csv';
      const text = getVaultToolsLib().exportEntries(entries, format);
      await fs.promises.writeFile(picked.filePath, text, { encoding: 'utf8', mode: 0o600 });
      notify(`Exported ${entries.length} login${entries.length === 1 ? '' : 's'} to ${path.basename(picked.filePath)}. Delete the file when you finish.`, 'success');
      return { ok: true, count: entries.length, format, fileName: path.basename(picked.filePath) };
    } catch (err) {
      log(`vault export error: ${err.message}`);
      return { ok: false, error: 'Could not export the Password Vault. Check the folder and try again.' };
    }
  });

  ipcMain.handle('vault:importFile', async (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    try {
      const picked = await dialog.showOpenDialog(win, {
        title: 'Import saved passwords from a file',
        properties: ['openFile'],
        filters: [{ name: 'Password files (CSV, JSON)', extensions: ['csv', 'json', 'txt'] }, { name: 'All files', extensions: ['*'] }],
      });
      if (picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, canceled: true };
      const file = picked.filePaths[0];
      const stat = await fs.promises.stat(file);
      if (!stat.isFile() || stat.size <= 0) return { ok: false, error: 'That file is empty.' };
      if (stat.size > 5 * 1024 * 1024) return { ok: false, error: 'That password file is too large. Use a file up to 5 MB.' };
      const raw = await fs.promises.readFile(file, 'utf8');
      const tools = getVaultToolsLib();
      const parsed = tools.parseImport(raw);
      if (!parsed.ok) return parsed;
      const seen = new Set(passwordStore.list().map((entry) => `${entry.host}|${entry.username}`));
      let imported = 0;
      let failed = 0;
      for (const entry of parsed.entries) {
        const key = `${entry.host}|${entry.username}`;
        if (seen.has(key)) continue;
        const saved = passwordStore.save({
          site: entry.site, host: entry.host, username: entry.username, password: entry.password,
          category: entry.category && entry.category !== 'General' ? entry.category : tools.suggestCategory(entry.host, entry.site),
        });
        if (saved.ok) { imported += 1; seen.add(key); } else failed += 1;
      }
      notify(`Imported ${imported} saved login${imported === 1 ? '' : 's'} from ${parsed.format.toUpperCase()} file.`, 'success');
      broadcast();
      return { ok: true, imported, skipped: parsed.skipped, failed, format: parsed.format, total: parsed.entries.length };
    } catch (err) {
      log(`vault import file error: ${err.message}`);
      return { ok: false, error: 'Could not read that password file. Check that the file is a Satrine JSON, Chrome CSV or generic CSV export.' };
    }
  });

  ipcMain.handle('vault:backupExport', async (event, { password } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    const lib = getBackupLib();
    let entries;
    try { entries = passwordStore.listForBackup(); } catch (_) { entries = []; }
    if (!entries.length) return { ok: false, error: 'There are no saved logins to back up.' };
    const locked = lib.encryptVaultBackup(entries, password);
    if (!locked.ok) return locked;
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const picked = await dialog.showSaveDialog(win, {
        title: 'Back up Password Vault',
        defaultPath: path.join(app.getPath('documents'), `satrine-vault-backup-${stamp}.vault`),
        filters: [{ name: 'Satrine vault backup (locked with a password)', extensions: ['vault'] }, { name: 'All files', extensions: ['*'] }],
      });
      if (!picked || picked.canceled || !picked.filePath) return { ok: false, canceled: true };
      await fs.promises.writeFile(picked.filePath, JSON.stringify(locked.envelope, null, 2), { encoding: 'utf8', mode: 0o600 });
      const fileName = path.basename(picked.filePath);
      notify(`Vault backup saved: ${entries.length} login${entries.length === 1 ? '' : 's'} in ${fileName}. Keep the backup password safe: the file cannot be opened without it.`, 'success');
      return { ok: true, count: entries.length, fileName };
    } catch (err) {
      log(`vault backup export error: ${err.message}`);
      return { ok: false, error: 'Could not save the vault backup. Check the folder and try again.' };
    }
  });

  ipcMain.handle('vault:backupImport', async (event, { password } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    const lib = getBackupLib();
    if (!String(password || '')) return { ok: false, error: 'Type the password for this vault backup.' };
    let file;
    try {
      const picked = await dialog.showOpenDialog(win, {
        title: 'Restore Password Vault backup',
        properties: ['openFile'],
        filters: [{ name: 'Satrine vault backup', extensions: ['vault', 'json'] }, { name: 'All files', extensions: ['*'] }],
      });
      if (!picked || picked.canceled || !picked.filePaths || !picked.filePaths[0]) return { ok: false, canceled: true };
      file = picked.filePaths[0];
    } catch (_) { return { ok: false, error: 'Could not open the file window.' }; }
    try {
      const stat = await fs.promises.stat(file);
      if (!stat.isFile() || stat.size <= 0) return { ok: false, error: 'That file is empty.' };
      if (stat.size > lib.MAX_VAULT_BACKUP_BYTES) return { ok: false, error: 'That file is too large to be a Satrine vault backup.' };
      const opened = lib.decryptVaultBackup(await fs.promises.readFile(file, 'utf8'), password);
      if (!opened.ok) return opened;
      if (!opened.entries.length) return { ok: false, error: 'That vault backup has no saved logins.' };
      const ops = lib.planVaultRestore(passwordStore.listForBackup(), opened.entries);
      let added = 0;
      let updated = 0;
      let unchanged = 0;
      let failed = 0;
      for (const op of ops) {
        if (op.action === 'same') { unchanged += 1; continue; }
        const entry = op.entry;
        const saved = passwordStore.save({
          id: op.action === 'update' ? op.id : undefined,
          site: entry.site, host: entry.host, username: entry.username, password: entry.password,
          category: entry.category, totp: entry.totp || '',
        });
        if (!saved.ok) { failed += 1; continue; }
        if (op.action === 'add') added += 1; else updated += 1;
      }
      const parts = [];
      if (added) parts.push(`added ${added} login${added === 1 ? '' : 's'}`);
      if (updated) parts.push(`updated ${updated} login${updated === 1 ? '' : 's'}`);
      if (unchanged) parts.push(`${unchanged} already up to date`);
      if (failed) parts.push(`${failed} could not be saved`);
      const message = `Vault backup restored: ${parts.length ? parts.join(', ') : 'no saved logins'}.`;
      notify(message, failed ? 'warning' : 'success');
      if (added || updated) broadcast();
      return { ok: true, added, updated, unchanged, failed, message, fileName: path.basename(file) };
    } catch (err) {
      log(`vault backup import error: ${err.message}`);
      return { ok: false, error: 'Could not read that vault backup file.' };
    }
  });

  ipcMain.handle('vault:totpBegin', (event) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    if (vaultLock.status().totpEnabled) return { ok: false, error: '2FA is already on.' };
    return vaultLock.beginTotpSetup();
  });

  ipcMain.handle('vault:totpDisable', (event, { password } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return denied;
    return vaultLock.disableTotp(password);
  });

  ipcMain.handle('passwords:copy', (event, { text } = {}) => {
    const denied = requireVaultUnlocked(event);
    if (denied) return { ok: false, error: denied.error };
    try {
      writeSensitiveClipboard(String(text || ''));
      return { ok: true, clearsInMs: VAULT_CLIPBOARD_CLEAR_MS };
    } catch (_) { return { ok: false, error: 'Could not copy the password.' }; }
  });

  ipcMain.handle('passwords:forPage', (event) => {
    const page = pageForSenderEvent(event);
    if (!page || page.tab.private || !passwordStore || settings.passwordManagement === false) return [];
    const url = page.url;
    // Never autofill on a public unencrypted page, a flagged domain, or a page with a safety warning.
    if (url.protocol !== 'https:' && !isLoopbackHost(url.hostname)) return [];
    if (page.tab.safety) return [];
    try { if (getSafeBrowsingLib().assessUrl(url.href)) return []; } catch (_) { /* keep going */ }
    return passwordStore.forHost(url.hostname).map((entry) => ({ username: entry.username, password: entry.password, totp: vaultTotpForEntry(entry) }));
  });

  ipcMain.on('passwords:offerSave', async (event, payload = {}) => {
    const page = pageForSenderEvent(event);
    if (!page || page.tab.private || !passwordStore || passwordPromptOpen) return;
    let promptWin = win;
    try {
      const senderWin = BrowserWindow.fromWebContents(event.sender);
      if (senderWin && !senderWin.isDestroyed()) promptWin = senderWin;
    } catch (_) { /* fall back to the main window */ }
    if (!promptWin || promptWin.isDestroyed()) return;
    if (!settings.savePasswords || settings.passwordManagement === false) return;
    if (page.url.protocol !== 'https:' && !isLoopbackHost(page.url.hostname)) return;
    if (page.tab.safety) return;
    try { if (getSafeBrowsingLib().assessUrl(page.url.href)) return; } catch (_) { /* keep going */ }
    const host = page.url.hostname;
    const normalizedHost = getPasswordLib().normalizeHost(host);
    const username = String(payload.username || '').trim().slice(0, 300);
    const password = String(payload.password || '');
    if (!normalizedHost || !password || password.length > 1000) return;
    const site = String(payload.site || host).trim().slice(0, 150) || host;
    const existing = passwordStore.list().find((entry) => entry.host === normalizedHost && entry.username === username);
    if (existing && existing.password === password) return;
    const tools = getVaultToolsLib();
    recordActivity('login-request', {
      title: `Satrine offered to ${existing ? 'update' : 'save'} a login for ${host}`,
      detail: existing ? 'A saved password changed on the website. Satrine asked before updating it.' : 'Satrine asked whether to save this login in Satrine Vault. Passwords stay on this computer.',
      actions: [{ action: 'open-passwords', label: 'Open Password Vault' }],
    });
    if (existing) {
      // Ask before changing a saved login. Never replace it silently.
      passwordPromptOpen = true;
      try {
        const choice = await dialog.showMessageBox(promptWin, {
          type: 'question',
          buttons: ['Update saved password', 'Keep old password'],
          defaultId: 0,
          cancelId: 1,
          noLink: true,
          title: 'Update saved password?',
          message: `Update the saved password for ${host}?`,
          detail: `${username ? `User name: ${username}\n` : ''}This login changed on the website. Choose Update to replace the password in your Password Vault, or Keep old password to leave it as it is.`,
        });
        if (choice.response !== 0) return;
        const updated = passwordStore.save({ id: existing.id, site, host: normalizedHost, username, password, category: existing.category });
        if (updated.ok) notify(`Password updated in your Password Vault for ${host}.`, 'success');
        else notify(updated.error || 'Could not update the password in your Password Vault.', 'error');
      } catch (err) {
        log(`password update prompt error: ${err.message}`);
      } finally {
        passwordPromptOpen = false;
      }
      return;
    }
    const key = `${normalizedHost}|${username}|${crypto.createHash('sha256').update(password).digest('hex')}`;
    const now = Date.now();
    if (passwordOfferCache.get(key) && now - passwordOfferCache.get(key) < 120000) return;
    for (const [cacheKey, at] of passwordOfferCache) {
      if (now - at >= 120000) passwordOfferCache.delete(cacheKey);
    }
    passwordOfferCache.set(key, now);
    const category = tools.suggestCategory(normalizedHost, site);
    const strength = tools.passwordStrength(password);
    const weakNote = strength.weak
      ? `\n\nWeak password warning: ${strength.reasons[0] || 'This password is easy to guess.'} Consider a longer password before you save it.`
      : '';
    passwordPromptOpen = true;
    try {
      const choice = await dialog.showMessageBox(promptWin, {
        type: 'question',
        buttons: ['Save password', 'Not now'],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
        title: 'Save password?',
        message: `Save this login for ${host}?`,
        detail: `${username ? `User name: ${username}` : 'This login has no user name.'}\nCategory: ${category}. It is stored only on this computer.${weakNote}`,
      });
      if (choice.response !== 0) return;
      const result = passwordStore.save({ site, host: normalizedHost, username, password, category });
      if (result.ok) notify(`Password saved for ${host}.`, 'success');
      else notify(result.error || 'Could not save the password.', 'error');
    } catch (err) {
      log(`password prompt error: ${err.message}`);
    } finally {
      passwordPromptOpen = false;
    }
  });

  ipcMain.handle('forgot:analyze', (event, { input } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return forgotAnalyze(input);
  });

  ipcMain.handle('passwords:fillActive', (event, { host, username } = {}) => {
    if (!isTrustedSender(event) || !passwordStore) return { ok: false, error: 'Not allowed.' };
    if (settings.passwordManagement === false) return { ok: false, error: 'Password management is turned off in Settings.' };
    const tab = tabs.get(activeTabId);
    if (!tab || tab.private || !tab.wc || tab.wc.isDestroyed()) {
      return { ok: false, error: 'Open the website in a normal tab, then use Autofill login. Private tabs never use saved passwords.' };
    }
    let u;
    try { u = new URL(tab.wc.getURL()); } catch (_) { return { ok: false, error: 'Open the website in a normal tab first.' }; }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isLoopbackHost(u.hostname))) {
      return { ok: false, error: 'Satrine will not fill passwords on an unencrypted page. Open the official HTTPS website first.' };
    }
    if (tab.safety) return { ok: false, error: 'Satrine will not fill a password while a safety warning is showing.' };
    try { if (getSafeBrowsingLib().assessUrl(u.href)) return { ok: false, error: 'This website was flagged as suspicious, so Satrine will not fill a password here.' }; } catch (_) { /* ignore */ }
    const pageHost = getPasswordLib().normalizeHost(u.hostname);
    const wantedHost = host ? getPasswordLib().normalizeHost(host) : pageHost;
    if (!pageHost || !wantedHost || !getPasswordLib().hostMatches(wantedHost, pageHost)) {
      return { ok: false, error: 'The open tab is not this website. Open the website first, then use Autofill login.' };
    }
    const entry = passwordStore.forHost(u.hostname).find((item) => !username || item.username === String(username));
    if (!entry) return { ok: false, error: 'No saved login matches this website and user name.' };
    const totp = vaultTotpForEntry(entry);
    try {
      tab.wc.send('passwords:fill-active', { username: entry.username, password: entry.password, totp });
    } catch (_) {
      return { ok: false, error: 'Could not reach the page to fill the login. Reload the page and try again.' };
    }
    return { ok: true, filled: true, username: entry.username, totp: Boolean(totp) };
  });

  ipcMain.handle('sessions:list', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    try { return await buildRememberState(); } catch (err) { return { ok: false, error: err.message || 'Could not read website sessions.' }; }
  });

  ipcMain.handle('sessions:action', async (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    try { return await sessionAction(payload); } catch (err) { return { ok: false, error: err.message || 'Could not change website sessions.' }; }
  });

  ipcMain.handle('rescue:state', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, ...rescueStatePayload() };
  });

  ipcMain.handle('rescue:action', async (event, { action, payload } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const result = await rescueAction(action, payload || {});
    if (result && result.message) notify(result.message, result.ok ? 'success' : 'info');
    return result;
  });

  ipcMain.handle('assist:getState', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, state: assistPublic() };
  });

  ipcMain.handle('assist:createInvite', async (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return createAssistInvite(payload);
  });

  ipcMain.handle('assist:updatePermissions', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return updateAssistPermissions(payload.permissions || {});
  });

  ipcMain.handle('assist:revoke', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return revokeAssistAccess();
  });

  ipcMain.handle('assist:startShare', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return startAssistShare();
  });

  ipcMain.handle('assist:stopShare', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const stopped = stopAssistShare();
    return { ok: true, stopped, state: assistPublic(), message: stopped ? 'Screen sharing stopped.' : 'Screen sharing was not active.' };
  });

  ipcMain.handle('extensions:list', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, extensions: [] };
    return { ok: true, extensions: await refreshExtensionStatuses() };
  });

  ipcMain.handle('extensions:add', async (event) => {
    if (!isTrustedSender(event) || !win) return { ok: false, error: 'Not allowed.' };
    const result = await dialog.showOpenDialog(win, {
      title: 'Add unpacked extension',
      buttonLabel: 'Add extension',
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    const loaded = await loadExtensionDirectory(result.filePaths[0], true);
    return { ...loaded, extensions: await refreshExtensionStatuses() };
  });

  ipcMain.handle('extensions:remove', async (event, { path: dirPath }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const normalized = normalizeExtensionPath(dirPath);
    if (!normalized) return { ok: false, error: 'Unknown extension.' };
    try {
      const ext = findLoadedExtension(normalized);
      if (ext && normalSession) normalSession.removeExtension(ext.id);
    } catch (err) { log(`extension remove error: ${err.message}`); }
    settings.extensionPaths = (settings.extensionPaths || []).filter((p) => normalizeExtensionPath(p) !== normalized);
    extensionErrors.delete(normalized);
    try { settingsStore.set(settings); } catch (_) { /* ignore */ }
    broadcast();
    return { ok: true, extensions: await refreshExtensionStatuses() };
  });

  ipcMain.handle('undo:last', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return undoLastAction();
  });

  ipcMain.handle('experience:accept', (event, { id } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return acceptExperience(String(id || ''));
  });

  ipcMain.handle('experience:dismiss', (event, { id } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return dismissExperience(String(id || ''));
  });

  ipcMain.handle('experience:track', (event, { field } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    trackExperience(String(field || ''));
    return { ok: true };
  });

  ipcMain.handle('companion:translatePrompt', (event, { text, code } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, prompt: getCompanionLib().translatePrompt(text, code) };
  });

  ipcMain.handle('notes:list', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, notes };
  });

  ipcMain.handle('notes:save', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const lib = getCompanionLib();
    const now = Date.now();
    const src = payload && typeof payload === 'object' ? payload : {};
    const existing = src.id ? notes.find((n) => n.id === src.id) : null;
    if (src.id && !existing) return { ok: false, error: 'That note no longer exists.' };
    const cleaned = lib.cleanNote({ ...(existing || {}), ...src, id: existing ? existing.id : '', createdAt: existing ? existing.createdAt : now, updatedAt: now }, now);
    if (!cleaned) return { ok: false, error: 'Type something in the note first.' };
    if (existing) {
      const next = { ...cleaned, id: existing.id };
      notes = [next, ...notes.filter((n) => n.id !== existing.id)].sort((a, b) => b.updatedAt - a.updatedAt);
      saveNotes();
      return { ok: true, note: next, notes };
    }
    if (notes.length >= lib.LIMITS.notes) return { ok: false, error: 'You have reached the note limit. Delete a note first.' };
    const note = { ...cleaned, id: newLocalId('note') };
    notes = [note, ...notes];
    saveNotes();
    return { ok: true, note, notes };
  });

  ipcMain.handle('notes:remove', (event, { id } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const before = notes.length;
    notes = notes.filter((n) => n.id !== id);
    if (notes.length === before) return { ok: false, error: 'That note no longer exists.' };
    saveNotes();
    return { ok: true, notes };
  });

  ipcMain.handle('notes:export', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    if (!win || win.isDestroyed()) return { ok: false, error: 'Not allowed.' };
    const stamp = new Date().toISOString().slice(0, 10);
    let picked;
    try {
      picked = await dialog.showSaveDialog(win, {
        title: 'Save my notes backup',
        defaultPath: path.join(app.getPath('documents'), `satrine-notes-${stamp}.json`),
        filters: [{ name: 'Satrine notes backup', extensions: ['json'] }],
      });
    } catch (_) { return { ok: false, error: 'Could not open the save window.' }; }
    if (!picked || picked.canceled || !picked.filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(picked.filePath, JSON.stringify({ app: 'Satrine Browser', kind: 'notes-backup', version: 1, exportedAt: new Date().toISOString(), notes }, null, 2), { encoding: 'utf8', mode: 0o600 });
      return { ok: true, count: notes.length, path: picked.filePath };
    } catch (_) { return { ok: false, error: 'Could not save the notes backup.' }; }
  });

  ipcMain.handle('reminders:list', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, reminders };
  });

  ipcMain.handle('reminders:save', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const lib = getCompanionLib();
    const now = Date.now();
    const src = payload && typeof payload === 'object' ? payload : {};
    const existing = src.id ? reminders.find((r) => r.id === src.id) : null;
    if (src.id && !existing) return { ok: false, error: 'That reminder no longer exists.' };
    const cleaned = lib.cleanReminder({ ...(existing || {}), ...src, id: existing ? existing.id : '', createdAt: existing ? existing.createdAt : now }, now);
    if (!cleaned) return { ok: false, error: 'Add what you want to remember, and a website or a date and time.' };
    if (existing) {
      const next = { ...cleaned, id: existing.id, lastShownAt: 0, notifiedAt: 0, snoozedUntil: 0 };
      reminders = [next, ...reminders.filter((r) => r.id !== existing.id)].sort((a, b) => b.createdAt - a.createdAt);
      saveReminders();
      return { ok: true, reminder: next, reminders };
    }
    if (reminders.length >= lib.LIMITS.reminders) return { ok: false, error: 'You have reached the reminder limit. Delete a reminder first.' };
    const reminder = { ...cleaned, id: newLocalId('rem') };
    reminders = [reminder, ...reminders];
    saveReminders();
    return { ok: true, reminder, reminders };
  });

  ipcMain.handle('reminders:action', (event, { id, action } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const reminder = reminders.find((r) => r.id === id);
    if (!reminder) return { ok: false, error: 'That reminder no longer exists.' };
    const now = Date.now();
    if (action === 'done') { reminder.done = true; }
    else if (action === 'snooze') {
      if (reminder.dueAt && reminder.dueAt <= now + 59000 && !reminder.host) { reminder.dueAt = now + 60 * 60 * 1000; reminder.notifiedAt = 0; }
      else reminder.snoozedUntil = now + 60 * 60 * 1000;
      reminder.lastShownAt = 0;
    } else if (action === 'remove') { reminders = reminders.filter((r) => r.id !== id); }
    else return { ok: false, error: 'Unknown reminder action.' };
    saveReminders();
    return { ok: true, reminders };
  });

  ipcMain.handle('permissions:state', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, ...permissionStore };
  });

  ipcMain.handle('permissions:set', (event, { origin, key, state } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const before = JSON.stringify(permissionStore);
    permissionStore = getCompanionLib().setPermissionRule(permissionStore, origin, key, state, Date.now());
    if (JSON.stringify(permissionStore) === before) return { ok: false, error: 'Choose a website and a permission first.' };
    savePermissionStore();
    return { ok: true, ...permissionStore };
  });

  ipcMain.handle('permissions:forget', (event, { origin, key } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const host = getCompanionLib().originOf(origin);
    permissionStore.rules = permissionStore.rules.filter((r) => !(r.origin === host && r.key === key));
    permissionStore.requests = permissionStore.requests.filter((r) => !(r.origin === host && r.key === key));
    savePermissionStore();
    return { ok: true, ...permissionStore };
  });

  ipcMain.handle('permissions:clear', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    permissionStore = { rules: [], requests: [] };
    savePermissionStore();
    return { ok: true, ...permissionStore };
  });

  ipcMain.handle('privacy:overview', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    let sessions = { ok: false, totalCookies: 0, sites: [] };
    try { sessions = await buildRememberState(); } catch (_) { sessions = { ok: false, totalCookies: 0, sites: [] }; }
    return {
      ok: true,
      passwords: vaultPublicStatus(),
      permissions: { rules: permissionStore.rules.length, requests: permissionStore.requests.length, pending: permissionStore.requests.slice(0, 8) },
      sessions: { totalCookies: Number(sessions.totalCookies) || 0, siteCount: Array.isArray(sessions.sites) ? sessions.sites.length : 0 },
      historyCount: history.length,
      bookmarksCount: bookmarks.length,
      downloadsCount: downloads.length,
      stats: { ...stats },
      settings: {
        rememberMe: settings.rememberMe !== false, httpsOnly: Boolean(settings.httpsOnly), blockTrackers: Boolean(settings.blockTrackers), blockAds: settings.blockAds !== false,
        stripParams: Boolean(settings.stripParams), notifications: settings.notifications || 'all', quietMode: Boolean(settings.quietMode),
        aiEnabled: settings.aiEnabled !== false, voiceEnabled: Boolean(settings.voiceEnabled),
        experienceLearning: settings.experienceLearning !== false, savePasswords: settings.savePasswords !== false,
      },
      dataFolder: USER_DATA_DIR,
    };
  });

  ipcMain.handle('site:check', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const tab = tabs.get(activeTabId);
    if (!tab || tab.newTab || !/^https?:/i.test(String(tab.url || ''))) return { ok: false, error: 'Open a website first, then choose Check This Website.' };
    if (tab.safety) return { ok: false, error: 'A safety warning is already showing for this page. Read it first.' };
    const page = { url: tab.url, title: tab.title || '', text: '', hasPasswordField: false, hasPaymentField: false };
    try {
      const script = `(() => {
        const text = document.body ? String(document.body.innerText || '') : '';
        const passwords = document.querySelectorAll('input[type="password"]').length;
        const paymentHint = /(card number|credit card|debit card|cardholder|expiration date|expiry date|cvv|cvc|security code)/i;
        const payment = [...document.querySelectorAll('input')].some((el) => {
          const meta = [el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('autocomplete')].join(' ').toLowerCase();
          return /(cc-number|cc-name|cc-exp|cc-csc|cardnumber|card-number)/.test(meta) || paymentHint.test(meta);
        });
        return { title: document.title || '', url: location.href, text: text.slice(0, 9000), hasPasswordField: passwords > 0, hasPaymentField: payment };
      })()`;
      const data = await Promise.race([tab.wc.executeJavaScript(script, true), new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
      if (data && typeof data === 'object') {
        page.text = String(data.text || '');
        page.title = String(data.title || page.title);
        page.url = String(data.url || page.url);
        page.hasPasswordField = Boolean(data.hasPasswordField);
        page.hasPaymentField = Boolean(data.hasPaymentField);
      }
    } catch (_) { /* check the address alone when the page cannot be read */ }
    const report = getCompanionLib().buildSiteReport(page);
    if (!report) return { ok: false, error: 'Check This Website works on http and https websites.' };
    return report;
  });

  ipcMain.handle('read:getText', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const tab = tabs.get(activeTabId);
    if (!tab || tab.newTab || !/^https?:/i.test(String(tab.url || ''))) return { ok: false, error: 'Open a website first, then choose Read This Page to Me.' };
    if (tab.safety) return { ok: false, error: 'Reading aloud is not available while a safety warning is showing.' };
    const script = `(() => {
      const skip = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON']);
      const pick = document.querySelector('article') || document.querySelector('main') || document.body;
      if (!pick) return { title: document.title || '', url: location.href, text: '' };
      const parts = [];
      let length = 0;
      const walker = document.createTreeWalker(pick, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent || skip.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          if (parent.closest('[aria-hidden="true"], [hidden]')) return NodeFilter.FILTER_REJECT;
          try {
            const style = window.getComputedStyle(parent);
            if (style && (style.display === 'none' || style.visibility === 'hidden')) return NodeFilter.FILTER_REJECT;
          } catch (_) { /* ignore */ }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      let node;
      while ((node = walker.nextNode())) {
        const value = String(node.nodeValue || '').replace(/\\s+/g, ' ').trim();
        if (value.length < 2) continue;
        parts.push(value);
        length += value.length + 1;
        if (length >= 16000) break;
      }
      return { title: String(document.title || '').slice(0, 300), url: location.href, text: parts.join(' ').slice(0, 16000) };
    })()`;
    try {
      const data = await Promise.race([tab.wc.executeJavaScript(script, true), new Promise((resolve) => setTimeout(() => resolve(null), 3500))]);
      if (!data || !String(data.text || '').trim()) return { ok: false, error: 'Satrine could not find words to read on this page. Try Reading Mode, or open a news story or article.' };
      return { ok: true, title: String(data.title || tab.title || 'This page').slice(0, 300), url: String(data.url || tab.url), text: String(data.text || ''), truncated: String(data.text || '').length >= 16000, chunks: getCompanionLib().speechChunks(`${String(data.title || '').slice(0, 200)}. ${String(data.text || '')}`) };
    } catch (_) { return { ok: false, error: 'Satrine could not read this page.' }; }
  });

  ipcMain.handle('reader:open', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return readerOpen();
  });

  ipcMain.handle('page:selection', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return pageSelection();
  });

  ipcMain.handle('scam:analyze', (event, { text } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return scamAnalyze(text);
  });

  ipcMain.handle('scam:prompt', (event, { text, flags } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return scamPrompt(text, flags);
  });

  ipcMain.handle('where:search', (event, payload = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return whereSearch(payload);
  });

  ipcMain.handle('help:exportPdf', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return exportPrintableHelpPdf();
  });

  ipcMain.handle('help:guides', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.', guides: [] };
    return { ok: true, guides: getAssistLib().printableGuides() };
  });

  ipcMain.handle('weather:setCity', async (event, { city } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const res = applySettingValue('weatherCity', city);
    if (!res.ok) return res;
    const weather = await getWeatherInfo(true);
    broadcast();
    return { ok: true, weather, settings: res.settings };
  });

  ipcMain.handle('voice:listen', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return voiceListen();
  });

  ipcMain.handle('voice:stop', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    stopVoiceListening();
    return { ok: true };
  });

  ipcMain.handle('voice:parse', (event, { transcript } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, ...getAssistLib().parseVoiceCommand(transcript) };
  });

  ipcMain.handle('newtab:getDashboard', async (event) => {
    if (!isNewTabSender(event)) return null;
    const tab = [...tabs.values()].find((item) => item.wc === event.sender) || null;
    const data = await pushNewtabDashboard();
    return dashboardForNewTab(tab, data);
  });

  ipcMain.on('newtab:action', (event, payload = {}) => {
    if (!isNewTabSender(event)) return;
    if (!win || win.isDestroyed()) return;
    const action = String(payload.action || '');
    const showMain = () => {
      try {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        win.webContents.focus();
      } catch (_) { /* ignore */ }
    };
    // Quick Shortcuts: "Add" on My Email / My Bank opens the provider chooser in the main window;
    // "Edit shortcuts" opens the Quick Shortcuts editor in Settings.
    if (action === 'quick-setup') {
      showMain();
      sendCommand('open-quick-setup', { id: payload.id === 'bank' ? 'bank' : 'email' });
      return;
    }
    if (action === 'edit-shortcuts') {
      showMain();
      sendCommand('open-quick-shortcuts');
      return;
    }
    const map = {
      help: 'open-help', settings: 'open-settings', history: 'open-history', downloads: 'open-downloads',
      bookmarks: 'open-bookmarks', passwords: 'open-passwords', rescue: 'open-rescue', family: 'open-family-connect', 'open-family-connect': 'open-family-connect',
      'what-happened': 'open-what-happened', reading: 'open-reading', 'where-was-i': 'open-where-was-i',
      advanced: 'open-advanced',
    };
    const command = map[action];
    if (!command) return;
    showMain();
    sendCommand(command);
  });

  // Quick Shortcuts helpers for the settings dialog. They only read or open what the user
  // chose; passwords and sign-in details never pass through these channels.
  ipcMain.handle('quick:providers', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    return { ok: true, ...getQuickLinksLib().providerCatalog() };
  });

  ipcMain.handle('quick:openSignIn', async (event, { id } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const key = id === 'bank' ? 'bank' : id === 'email' ? 'email' : '';
    const entry = key && settings.quickLinks ? settings.quickLinks[key] : null;
    const url = entry && typeof entry.url === 'string' ? entry.url : '';
    if (!key || !/^https?:\/\//i.test(url)) return { ok: false, error: 'Choose an email provider or bank first.' };
    try {
      focusWindow();
      await createTab(url, { active: true });
      return { ok: true, url };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Could not open the sign-in page.' };
    }
  });

  ipcMain.handle('quick:checkSignIn', async (event, { providerId } = {}) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Not allowed.' };
    const QL = getQuickLinksLib();
    const provider = QL.findProvider('email', providerId) || QL.findProvider('bank', providerId);
    if (!provider) return { ok: true, checkable: false, signedIn: false };
    if (!QL.providerIsCheckable(provider) || !normalSession) return { ok: true, checkable: QL.providerIsCheckable(provider), signedIn: false };
    try {
      const cookies = await normalSession.cookies.get({ url: provider.url });
      return { ok: true, checkable: true, signedIn: QL.signInDetected(provider, cookies) };
    } catch (_) {
      return { ok: true, checkable: true, signedIn: false };
    }
  });

  // Satine search engine administration. Only the main frame of Satrine's own UI may call these
  // channels. Crawler, index and ranking run on this computer; no query or page is sent to another
  // search provider.
  const satineGuard = (event) => {
    if (!isTrustedSender(event)) return { engine: null, error: 'Not allowed.' };
    try { return { engine: getSatineEngine(), error: '' }; } catch (err) { return { engine: null, error: err && err.message ? err.message : 'Satine engine is not available.' }; }
  };
  ipcMain.handle('satine:status', (event) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try { return { ok: true, ...g.engine.status() }; } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:crawl', (event, { urls } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const list = Array.isArray(urls) ? urls : String(urls == null ? '' : urls).split(/[\s,]+/);
      const res = g.engine.start({ urls: list });
      log(`Satine crawl requested: ${res.added} new address(es), queue ${res.queue}.`);
      return { ok: true, ...res, rejected: res.rejected || [] };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:stop', (event) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try { return { ok: true, ...g.engine.stop() }; } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:recrawlDue', (event) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const queued = g.engine.recrawlDue();
      return { ok: true, queued, running: Boolean(g.engine._running) };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:recrawlPage', (event, { url } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try { return { ...g.engine.enqueueRecrawl(String(url || '')) }; } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:removePage', (event, { url } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const res = g.engine.deletePage(String(url || ''));
      if (res.ok) log(`Satine page removed from the index: ${res.removed}`);
      return res;
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:clearIndex', (event, { forgetSeen } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const res = g.engine.clearIndex({ forgetSeen: Boolean(forgetSeen) });
      log('Satine index was cleared by the user.');
      return res;
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:setConfig', (event, { patch } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const res = g.engine.setConfig(patch && typeof patch === 'object' ? patch : {});
      if (g.engine.config.autoRecrawl) g.engine.schedulerStart(); else g.engine.schedulerStop();
      return res;
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:search', (event, { query, opts } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error };
    try {
      const o = opts && typeof opts === 'object' ? opts : {};
      const res = g.engine.search(String(query == null ? '' : query), {
        category: o.category, time: o.time, safesearch: o.safesearch, limit: Number(o.limit) || 10,
      });
      return { ok: true, ...res };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('satine:suggest', (event, { prefix } = {}) => {
    const g = satineGuard(event);
    if (!g.engine) return { ok: false, error: g.error, suggestions: [] };
    try { return { ok: true, suggestions: g.engine.suggest(String(prefix == null ? '' : prefix)) }; } catch (err) { return { ok: false, error: err.message, suggestions: [] }; }
  });

  ipcMain.on('layout:set', (event, layout) => {
    if (!isTrustedSender(event) || !layout) return;
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    contentLayout.x = Math.max(0, num(layout.x));
    contentLayout.y = Math.max(0, num(layout.y));
    contentLayout.width = Math.max(0, num(layout.width));
    contentLayout.height = Math.max(0, num(layout.height));
    contentLayout.overlay = Boolean(layout.overlay);
    applyLayout();
  });

  ipcMain.on('menu:show', (event) => {
    if (!isTrustedSender(event) || !appMenu) return;
    appMenu.popup({ window: win });
  });
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------
function createWindow() {
  const initialChrome = nativeChromeFor(resolveThemeName(settings.theme));
  win = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 960,
    minHeight: 600,
    show: true,
    backgroundColor: initialChrome.bg,
    title: APP_NAME,
    icon: !app.isPackaged && fs.existsSync(path.join(__dirname, 'build', 'icon.ico')) ? path.join(__dirname, 'build', 'icon.ico') : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: initialChrome.bg, symbolColor: initialChrome.symbol, height: 40 },
    webPreferences: {
      preload: PRELOAD_FILE,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.loadFile(INDEX_FILE).catch((err) => log(`UI load error: ${err.message}`));
  win.once('ready-to-show', () => { if (win && !win.isDestroyed()) win.focus(); });
  win.on('resize', () => applyLayout());
  win.on('maximize', () => applyLayout());
  win.on('unmaximize', () => applyLayout());
  // Escape in a full-screen window (F11 or the View menu) returns it to the standard size.
  win.webContents.on('before-input-event', handleFullscreenEscape);
  // Refresh on every return to the window so the banner hides when Satrine becomes default
  // and comes back if another browser took that role.
  win.on('focus', () => {
    if (process.platform === 'win32' && defaultBrowser.checked) {
      refreshDefaultBrowserState().catch((err) => log(`Default browser check error: ${err.message}`));
    }
  });
  win.on('closed', () => {
    try { stopAssistShare({ announce: false }); } catch (_) { /* ignore */ }
    try { stopVoiceListening({ silent: true }); } catch (_) { /* ignore */ }
    win = null;
  });
  win.webContents.on('render-process-gone', (_e, details) => {
    log(`UI renderer gone: ${details.reason}`);
    if (details.reason === 'clean-exit' || !win || win.isDestroyed()) return;
    // The browser window stopped (for example after a graphics driver reset).
    // Reload the window in place: open tabs, bookmarks, settings and downloads live in the main process.
    try {
      recordActivity('app-recovered', {
        title: 'The Satrine window recovered from a crash',
        detail: 'The browser window stopped and was reloaded. Open tabs, bookmarks, settings and downloads are kept.',
        tone: 'warning',
        actions: [{ action: 'open-rescue', label: 'Open Satrine Rescue' }],
      });
    } catch (_) { /* ignore */ }
    try { win.webContents.reload(); } catch (_) { /* ignore */ }
  });
}

if (gotLock) {
  app.on('second-instance', (_event, commandLine) => {
    const url = findLaunchUrl(commandLine);
    if (url) openExternalUrl(url);
    else focusWindow();
  });

  app.whenReady().then(async () => {
    log(`Starting ${APP_NAME} ${app.getVersion()} (Electron ${process.versions.electron}, Chromium ${process.versions.chrome})`);

    settingsStore = new JsonStore(path.join(USER_DATA_DIR, 'settings.json'), DEFAULT_SETTINGS);
    bookmarksStore = new JsonStore(path.join(USER_DATA_DIR, 'bookmarks.json'), DEFAULT_BOOKMARKS);
    historyStore = new JsonStore(path.join(USER_DATA_DIR, 'history.json'), DEFAULT_HISTORY);
    settings = { ...DEFAULT_SETTINGS, ...settingsStore.data };
    settings.extensionPaths = Array.isArray(settings.extensionPaths)
      ? [...new Set(settings.extensionPaths.filter((p) => typeof p === 'string' && p.trim()).map(normalizeExtensionPath).filter(Boolean))]
      : [];
    if (!THEMES.includes(settings.theme)) settings.theme = 'space';
    settings.themeAccent = normalizeAccent(settings.themeAccent);
    settings.quickLinks = getQuickLinksLib().cleanQuickLinks(settings.quickLinks);
    settings.quickShortcuts = getQuickLinksLib().cleanQuickShortcuts(settings.quickShortcuts);
    settings.quickHidden = getQuickLinksLib().cleanQuickHidden(settings.quickHidden);
    // Match Windows: push the light or dark palette to our pages when the OS appearance changes.
    nativeTheme.on('updated', () => {
      if (settings.theme !== 'system') return;
      applyNativeThemeChrome();
      sendThemeToTabs();
      broadcast();
    });
    settings.familyLinks = getCompanionLib().cleanFamilyLinks(settings.familyLinks);
    settings.learnedLessons = getCompanionLib().cleanLearnedLessons(settings.learnedLessons);
    { const rate = sanitizeSettingValue('ttsRate', settings.ttsRate); settings.ttsRate = rate.ok ? rate.value : 1; }
    settings.ttsVoice = sanitizeSettingValue('ttsVoice', settings.ttsVoice).value;
    settings.searchEngine = normalizeSearchEngine(settings.searchEngine);
    settings.updateChannel = settings.updateChannel === 'beta' ? 'beta' : 'stable';
    { const ownName = sanitizeSettingValue('customSearchName', settings.customSearchName); settings.customSearchName = ownName.ok ? ownName.value : ''; }
    { const ownUrl = sanitizeSettingValue('customSearchUrl', settings.customSearchUrl); settings.customSearchUrl = ownUrl.ok ? ownUrl.value : ''; }
    const storedBackgroundMime = isSupportedThemeImage(settings.themeBackground) ? settings.themeBackground : '';
    if (!storedBackgroundMime || themeBackgroundFileMime() !== storedBackgroundMime) {
      settings.themeBackground = '';
      settings.themeBackgroundName = '';
      settings.themeBackgroundVersion = 0;
    } else {
      settings.themeBackgroundVersion = Number(settings.themeBackgroundVersion) || 1;
      settings.themeBackgroundName = cleanThemeImageName(settings.themeBackgroundName);
    }
    if (typeof settings.downloadDir !== 'string') settings.downloadDir = '';
    if (typeof settings.torrentSaveDir !== 'string') settings.torrentSaveDir = '';
    settings.askDownloadLocation = Boolean(settings.askDownloadLocation);
    if (!EXPERIENCE_MODES.includes(settings.experienceMode)) settings.experienceMode = 'standard';
    if (!SIZE_LEVELS.includes(settings.textSize)) settings.textSize = 'normal';
    if (!SIZE_LEVELS.includes(settings.interfaceScale)) settings.interfaceScale = 'normal';
    for (const key of ['highContrast', 'reducedMotion', 'showShortcuts', 'passwordManagement', 'aiEnabled', 'simpleAi', 'firstRunComplete', 'rememberMe', 'bigButtons', 'quietMode', 'confirmActions', 'learnEnabled', 'blockAds', 'verticalTabs', 'tabSleepEnabled']) {
      settings[key] = settings[key] === undefined ? DEFAULT_SETTINGS[key] : Boolean(settings[key]);
    }
    settings.trustedSites = Array.isArray(settings.trustedSites)
      ? [...new Set(settings.trustedSites.map((item) => getRescueLib().normalizeCookieDomain(item)).filter((item) => item && /^[a-z0-9.-]+$/.test(item)))].slice(0, 200)
      : [];
    settings.rememberMe = settings.rememberMe !== false;
    for (const key of ['readableFont', 'experienceLearning', 'voiceEnabled', 'voicePermissionGranted', 'explainIt', 'autoUpdateCheck']) {
      settings[key] = settings[key] === undefined ? DEFAULT_SETTINGS[key] : Boolean(settings[key]);
    }
    if (!TEXT_SPACING_OPTIONS.includes(settings.textSpacing)) settings.textSpacing = 'normal';
    if (!NAV_LAYOUTS.includes(settings.navigationLayout)) settings.navigationLayout = 'full';
    if (!NOTIFY_PREFS.includes(settings.notifications)) settings.notifications = 'all';
    if (!VAULT_AUTOLOCK_OPTIONS.includes(Number(settings.vaultAutoLockMinutes))) settings.vaultAutoLockMinutes = 5;
    else settings.vaultAutoLockMinutes = Number(settings.vaultAutoLockMinutes);
    settings.dashboard = sanitizeSettingValue('dashboard', settings.dashboard).value;
    settings.weatherCity = String(settings.weatherCity || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80);
    settingHistory = new (getRescueLib().SettingHistory)({ file: SETTINGS_HISTORY_FILE, limit: 25, log: (line) => log(line) });
    undoHistory = new (getRescueLib().UndoHistory)({ file: UNDO_HISTORY_FILE, limit: 20, log: (line) => log(line) });
    loadActivity();
    loadExperience();
    loadCompanionStores();
    lastVaultActivityAt = Date.now();
    loadAssistState();
    previousSession = readSessionSnapshot();
    // Keep a saved search engine choice when it is supported (or its old name maps to one), and
    // write the normalized value back so an unknown value is replaced with Satine on disk too.
    if (settingsStore.data && settingsStore.data.searchEngine !== settings.searchEngine) {
      settingsStore.data.searchEngine = settings.searchEngine;
      try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
    }
    bookmarks = Array.isArray(bookmarksStore.data) ? bookmarksStore.data : [];
    bookmarks = bookmarks.filter((b) => b && typeof b.url === 'string' && b.url).map((b) => ({
      ...b,
      icon: String(b.icon || '').trim().slice(0, 2),
      onHome: Boolean(b.onHome),
    }));
    history = Array.isArray(historyStore.data) ? historyStore.data : [];
    if (!fs.existsSync(BOOKMARKS_BACKUP_FILE)) writeBookmarksBackup(bookmarks);
    loadBookmarkIconCache();

    try {
      adblocker = getAdblockerLib().createAdblocker({
        userDataDir: USER_DATA_DIR,
        log: (line) => log(`Ad blocking: ${line}`),
      });
      await adblocker.ready;
      log(`Ad blocking engine ready (${adblocker.info.source}${adblocker.info.cached ? ', cached' : ''}, ${adblocker.info.listCount} free filter lists).`);
    } catch (err) {
      adblocker = null;
      log(`Ad blocking engine could not start: ${err.message}`);
    }
    try {
      // Page rules (cosmetic filters and scriptlets) are requested by Ghostery's preload script.
      ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', async (event, url, msg) => {
        if (!adblocker || settings.blockAds === false) return;
        const frameUrl = event && event.senderFrame ? String(event.senderFrame.url || '') : '';
        if (!/^https?:\/\//i.test(frameUrl)) return;
        if (getAdblockerLib().isYahooMailUrl(frameUrl) || getAdblockerLib().isYahooMailUrl(url)) return;
        try { await adblocker.handleCosmeticInjection(event, url, msg); } catch (err) { log(`Ad blocking page rule error: ${err.message}`); }
      });
      ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', (event) => {
        const frameUrl = event && event.senderFrame ? String(event.senderFrame.url || '') : '';
        if (getAdblockerLib().isYahooMailUrl(frameUrl)) return false;
        return Boolean(adblocker && settings.blockAds !== false && /^https?:\/\//i.test(frameUrl));
      });
    } catch (err) {
      log(`Ad blocking page rule setup error: ${err.message}`);
    }

    normalSession = session.fromPartition('persist:satrine');
    aiSession = session.fromPartition('satrine-ai');
    // Bookmark icons use their own in-memory session: no cookies, no disk cache, and the same
    // proxy route (Tor, Free VPN or direct) as normal tabs.
    bookmarkIconSession = session.fromPartition('satrine-bookmark-icons', { cache: false });
    try { bookmarkIconSession.setUserAgent(USER_AGENT, 'en-US,en'); } catch (_) { /* ignore */ }
    try { bookmarkIconSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false)); } catch (_) { /* ignore */ }
    try {
      // Only the bookmark's own website may be a local or LAN address; a public website may not
      // point the icon fetch at localhost, the router or the local network (also blocks redirects).
      bookmarkIconSession.webRequest.onBeforeRequest((details, callback) => {
        let local = true;
        try { local = bookmarkIconsLib.isPrivateHost(new URL(details.url).hostname); } catch (_) { local = true; }
        const target = bookmarkIconsLib.iconOrigin(details.url);
        callback({ cancel: Boolean(local && !(target && allowedPrivateIconOrigins.has(target))) });
      });
    } catch (_) { /* ignore */ }
    setupPrivacySession(normalSession, 'normal');
    setupAiSession(aiSession);
    if (remindersTimer) clearInterval(remindersTimer);
    remindersTimer = setInterval(checkDueReminders, 30000);
    setTimeout(checkDueReminders, 5000);
    rememberSessionStore = new (getRememberSessionLib().RememberSessionStore)({
      file: REMEMBER_SESSION_FILE,
      safeStorage,
      log: (line) => log(line),
    });
    // Put back the session cookies saved on the last quit. Remember Me off is an explicit choice
    // with a warning in the UI: on this start, remove only session cookies from untrusted sites;
    // trusted websites keep their session cookies, and persistent cookies are never touched.
    try {
      const restored = await restoreRememberSessionCookies();
      if (settings.rememberMe === false) {
        const cookies = await normalSession.cookies.get({});
        const drop = getRescueLib().untrustedSessionCookies(cookies, settings.trustedSites);
        const removed = await removeCookieRecords(drop);
        if (removed) log(`Remember Me is off: removed ${removed} session cookie(s) from untrusted sites.`);
        if (restored || removed) await saveRememberSessionCookies();
      }
    } catch (err) { log(`remember me cleanup error: ${err.message}`); }
    // Keep the saved file close to the live cookie jar, so a crash or forced exit cannot bring
    // back a session cookie that the website or the user removed.
    normalSession.cookies.on('changed', () => scheduleRememberSessionSave());
    // Start fail-closed: until the active route (Tor by default) connects, use the closed proxy port.
    await applyProxy();
    try {
      // The browser UI runs in the default session and shows previews / chrome backgrounds
      // from satrine://theme. Torrents remain available only on tab sessions.
      session.defaultSession.protocol.handle(SATRINE_SCHEME, (request) => handleSatrineRequest(request, { allowTheme: true }));
    } catch (err) {
      log(`Satrine UI protocol setup error: ${err.message}`);
    }
    passwordStore = new (getPasswordLib().PasswordStore)({
      file: path.join(USER_DATA_DIR, 'passwords.json'),
      safeStorage,
      log: (line) => log(line),
    });
    vaultLock = new (getVaultLib().VaultLock)({
      file: path.join(USER_DATA_DIR, 'vault-lock.json'),
      safeStorage,
      log: (line) => log(line),
    });
    helloUnlock = new (getHelloLib().HelloUnlock)({
      file: HELLO_UNLOCK_FILE,
      safeStorage,
      log: (line) => log(line),
    });
    advanced = createAdvanced({
      electron: { app, session, dialog, shell, ipcMain, BrowserWindow, clipboard, net, screen: require('electron').screen },
      userDataDir: USER_DATA_DIR, newtabUrl: NEWTAB_URL,
      log, notify, recordActivity, sendCommand, broadcast, isTrustedSender,
      getWin: () => win,
      getSettings: () => settings,
      saveSettings: () => { try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); } },
      getTabs: () => tabs,
      getActiveTabId: () => activeTabId,
      setActiveTabId: (id) => { activeTabId = id; },
      getTabGroups: () => tabGroups,
      getBookmarks: () => bookmarks,
      setBookmarks: (list) => { bookmarks = list; },
      saveBookmarks: () => saveBookmarks(),
      getHistory: () => history,
      getDownloads: () => downloads,
      getPermissionStore: () => permissionStore,
      getExtensionErrors: () => [...extensionErrors.entries()].map(([itemPath, message]) => ({ path: itemPath, message })),
      getContentLayout: () => contentLayout,
      getNormalSession: () => normalSession,
      companion: getCompanionLib(),
      tabTextSizeZoom: () => textSizeZoom(),
      onMultiViewActive: () => { sideBySide.clear(); },
      isVisiblePane: (id) => sideBySide.isPane(id) || Boolean(advanced && advanced.isMultiViewActive() && advanced.multiPaneIds().includes(id)),
      createTab, closeTab, activateTab, navigateTab, applyLayout, reorderTabs, normalizeTabOrder, assignTabToGroup,
      applyProxy, setupPrivacySession,
      extensions: {
        statuses: refreshExtensionStatuses,
        load: loadExtensionDirectory,
        unload: (dir) => { try { const ext = findLoadedExtension(normalizeExtensionPath(dir)); if (ext && normalSession) normalSession.removeExtension(ext.id); } catch (err) { log(`extension unload error: ${err.message}`); } },
        remove: async (dir) => {
          const normalized = normalizeExtensionPath(dir);
          try { const ext = findLoadedExtension(normalized); if (ext && normalSession) normalSession.removeExtension(ext.id); } catch (err) { log(`extension remove error: ${err.message}`); }
          settings.extensionPaths = (settings.extensionPaths || []).filter((itemPath) => normalizeExtensionPath(itemPath) !== normalized);
          extensionErrors.delete(normalized);
          try { settingsStore.set(settings); } catch (err) { log(`settings save error: ${err.message}`); }
          broadcast();
          return { ok: true };
        },
      },
    });
    advanced.init();
    loadConfiguredExtensions().catch((err) => log(`Extension startup error: ${err.message}`));

    setupTor();
    setupVpn();
    setupTorrents();
    registerIpc();
    initSatineEngine();
    createWindow();
    buildAppMenu();
    startVaultAutoLockTimer();

    const launchedWithLink = Boolean(pendingLaunchUrl);
    const startupUrl = pendingLaunchUrl || NEWTAB_URL;
    pendingLaunchUrl = null;
    await createTab(startupUrl, { active: true });
    let hadQueuedLink = false;
    if (pendingLaunchUrl) {
      hadQueuedLink = true;
      const queued = pendingLaunchUrl;
      pendingLaunchUrl = null;
      openExternalUrl(queued);
    }
    // First normal launch opens the Welcome page once. Link launches and repeat launches skip it.
    if (!launchedWithLink && !hadQueuedLink && !settings.welcomeSeen) {
      settings.welcomeSeen = true;
      try { settingsStore.set(settings); } catch (err) { log(`welcome setting save error: ${err.message}`); }
      await openWelcomeTab();
    }
    broadcast();

    // The window and first tab are already up. Start Tor and the default-browser check afterward,
    // so neither one slows the first screen.
    if (settings.torEnabled) {
      setTimeout(() => { if (settings.torEnabled) startTor(); }, 150);
    } else if (settings.vpnEnabled) {
      setTimeout(() => { if (!settings.torEnabled && settings.vpnEnabled) startVpn(); }, 150);
    }
    if (process.platform === 'win32') {
      setTimeout(() => {
        ensureDefaultBrowserRegistration()
          .then(() => refreshDefaultBrowserState())
          .catch((err) => log(`Default browser startup error: ${err.message}`));
      }, 1200);
    } else {
      defaultBrowser.checked = true;
      defaultBrowser.supported = false;
      broadcast();
    }
    // Automatic update check: read the signed feed a few seconds after the window is up, then
    // every 6 hours. A newer version only shows the Update Satrine bar; nothing installs by itself.
    startAutoUpdateChecks();
    startAdblockListUpdates();
    startTabSleepTimer();
  }).catch((err) => {
    log(`Startup error: ${err.stack || err.message}`);
    dialog.showErrorBox('Satrine could not start', String(err.message || err));
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  let rememberCookiesSaved = false;
  app.on('before-quit', (event) => {
    if (rememberCookiesSaved || !normalSession || !rememberSessionStore) return;
    event.preventDefault();
    rememberCookiesSaved = true;
    if (rememberSaveTimer) { clearTimeout(rememberSaveTimer); rememberSaveTimer = null; }
    const finish = () => { try { app.quit(); } catch (_) { /* ignore */ } };
    Promise.race([
      saveRememberSessionCookies(),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]).catch((err) => log(`remember session save error: ${err.message}`)).finally(finish);
  });

  app.on('will-quit', () => {
    try { if (rememberSaveTimer) { clearTimeout(rememberSaveTimer); rememberSaveTimer = null; } } catch (_) { /* ignore */ }
    try { stopAssistShare({ announce: false }); } catch (_) { /* ignore */ }
    try { stopVoiceListening({ silent: true }); } catch (_) { /* ignore */ }
    try { if (vaultAutoLockTimer) { clearInterval(vaultAutoLockTimer); vaultAutoLockTimer = null; } } catch (_) { /* ignore */ }
    try { if (clipboardClearTimer) { clearTimeout(clipboardClearTimer); clipboardClearTimer = null; } } catch (_) { /* ignore */ }
    try { if (newtabDashboardTimer) { clearTimeout(newtabDashboardTimer); newtabDashboardTimer = null; } } catch (_) { /* ignore */ }
    try { stopAutoUpdateChecks(); } catch (_) { /* ignore */ }
    try { if (tabSleepTimer) { clearInterval(tabSleepTimer); tabSleepTimer = null; } } catch (_) { /* ignore */ }
    try { if (adblockUpdateTimer) { clearInterval(adblockUpdateTimer); adblockUpdateTimer = null; } } catch (_) { /* ignore */ }
    try {
      if (tabs.size) saveSessionBeforeClose();
    } catch (_) { /* ignore */ }
    try {
      if (torrentManager) {
        torrentManager.shutdown().catch((err) => log(`Torrent shutdown error: ${err.message}`));
      }
    } catch (_) { /* ignore */ }
    try {
      if (torManager) {
        torManager.stopping = true;
        if (torManager.restartTimer) clearTimeout(torManager.restartTimer);
        if (torManager.child) torManager.child.kill();
        torManager.removeAllListeners('state');
      }
    } catch (_) { /* ignore */ }
    try {
      if (vpnManager) vpnManager.shutdown();
    } catch (_) { /* ignore */ }
    try { if (advanced) advanced.shutdown(); } catch (_) { /* ignore */ }
    try { if (satineEngine) satineEngine.close(); } catch (_) { /* ignore */ }
    log('Satrine exited.');
  });
}
