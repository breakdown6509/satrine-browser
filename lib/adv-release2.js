'use strict';

/*
 * SATRINE Advanced Mode - Release 2 helpers (pure logic, shared by main.js and the unit tests).
 * Covering: 06 Extension Permissions, 07 Interface Architect, 08 Performance Profiles,
 * 09 Smart Containers, 10 Universal Display.
 * Nothing in this file sends data anywhere or touches the network.
 */

const { cleanText, cleanHost, TAB_COLORS } = require('./adv-release1');

// ---------------------------------------------------------------------------
// 06 - Extension Permissions
// ---------------------------------------------------------------------------
const EXT_PERMISSION_INFO = {
  '<all_urls>': ['Read and change all your data on all websites', 'high'],
  'debugger': ['Attach to browser tabs and read their contents', 'high'],
  'nativeMessaging': ['Talk to programs installed on your computer', 'high'],
  'proxy': ['Control the browser proxy settings', 'high'],
  'management': ['Manage other extensions', 'high'],
  'privacy': ['Change browser privacy settings', 'high'],
  'webRequest': ['Watch network requests', 'high'],
  'webRequestBlocking': ['Block or change network requests', 'high'],
  'declarativeNetRequest': ['Block or change network requests', 'high'],
  'browsingData': ['Clear browsing data', 'high'],
  'contentSettings': ['Change website content settings', 'high'],
  'desktopCapture': ['Capture your screen', 'high'],
  'cookies': ['Read and change cookies', 'high'],
  'history': ['Read and change browsing history', 'medium'],
  'downloads': ['Manage downloaded files', 'medium'],
  'tabs': ['Read tab titles and addresses', 'medium'],
  'bookmarks': ['Read and change bookmarks', 'medium'],
  'geolocation': ['Know your location', 'medium'],
  'identity': ['Know your sign-in email address', 'medium'],
  'pageCapture': ['Save pages as files', 'medium'],
  'scripting': ['Run scripts inside websites', 'medium'],
  'clipboardRead': ['Read your clipboard', 'medium'],
  'clipboardWrite': ['Write to your clipboard', 'low'],
  'storage': ['Store data on this computer', 'low'],
  'alarms': ['Run scheduled tasks', 'low'],
  'contextMenus': ['Add browser menu items', 'low'],
  'notifications': ['Show notifications', 'low'],
  'sidePanel': ['Show a side panel', 'low'],
  'unlimitedStorage': ['Store large amounts of data', 'low'],
  'activeTab': ['Access the current tab after you click the extension', 'low'],
  'idle': ['Know when the computer is idle', 'low'],
  'tts': ['Read text aloud', 'low'],
  'webNavigation': ['Watch page navigation', 'medium'],
  'sessions': ['Read recently closed tabs', 'medium'],
  'topSites': ['Read your most visited sites', 'low'],
  'readingList': ['Read and change the reading list', 'low'],
};
const EXT_CATEGORIES = {
  privacy: 'Privacy and security', productivity: 'Productivity', appearance: 'Appearance and themes',
  developer: 'Developer tools', other: 'Other',
};
const BROAD_HOSTS = new Set(['<all_urls>', '*://*/*', 'http://*/*', 'https://*/*', '*://*/*', 'file:///*']);

function extPermissionInfo(name) {
  const key = String(name || '');
  const known = EXT_PERMISSION_INFO[key];
  if (known) return { name: key, label: known[0], risk: known[1] };
  if (/^[a-z][a-z0-9+.-]*:\/\/|\*:\/\//i.test(key)) {
    const broad = BROAD_HOSTS.has(key) || /\*:\/\/\*\//.test(key) || key === '<all_urls>';
    return { name: key, label: broad ? 'Read and change all your data on all websites' : 'Read and change data on matching websites', risk: broad ? 'high' : 'low', host: true };
  }
  return { name: key, label: 'Other browser feature', risk: 'low' };
}

function classifyExtension(manifest, path) {
  const src = manifest && typeof manifest === 'object' ? manifest : {};
  const perms = [...new Set([
    ...(Array.isArray(src.permissions) ? src.permissions : []),
    ...(Array.isArray(src.host_permissions) ? src.host_permissions : []),
  ].map((p) => String(p || '')))].filter(Boolean);
  const info = perms.map(extPermissionInfo);
  const hosts = info.filter((p) => p.host || BROAD_HOSTS.has(p.name)).map((p) => p.name);
  const broad = hosts.some((h) => BROAD_HOSTS.has(h) || /^\*:\/\/\*\//.test(h));
  const contentMatches = [];
  for (const script of Array.isArray(src.content_scripts) ? src.content_scripts : []) {
    for (const m of Array.isArray(script && script.matches) ? script.matches : []) {
      const v = String(m || '');
      if (v && !contentMatches.includes(v)) contentMatches.push(v);
    }
  }
  const contentAllSites = contentMatches.some((m) => BROAD_HOSTS.has(m) || /^\*:\/\/\*\//.test(m));
  const warnings = [];
  if (broad || contentAllSites) warnings.push('This extension can read and change all your data on all websites.');
  const high = info.filter((p) => p.risk === 'high' && !p.host && p.name !== '<all_urls>');
  if (high.length) warnings.push(`This extension asks for powerful permissions: ${high.map((p) => p.name).join(', ')}.`);
  if (src.manifest_version === 2) warnings.push('This extension uses Manifest V2. Newer browser features may not work.');
  const names = `${src.name || ''} ${path || ''}`.toLowerCase();
  const set = new Set(perms.map((p) => p.toLowerCase()));
  let category = 'other';
  if (set.has('debugger') || set.has('declarativeNetRequest') || set.has('webRequest') || set.has('nativeMessaging') || set.has('management') || /dev|debug|inspect|api|json/.test(names)) category = 'developer';
  else if (set.has('cookies') || set.has('browsingData') || set.has('history') || set.has('privacy') || /privacy|block|vpn|adblock|guard|secure|dark reader/.test(names)) category = 'privacy';
  else if (src.theme || src.chrome_url_overrides || /theme|style|dark|font|color|appearance|wallpaper/.test(names)) category = 'appearance';
  else if (set.has('bookmarks') || set.has('downloads') || set.has('tabs') || set.has('contextMenus') || set.has('alarms') || set.has('storage') || /note|todo|tab|translat|clip|password|product|time/.test(names)) category = 'productivity';
  const risk = warnings.length ? (broad || high.length ? 'high' : 'medium') : (info.some((p) => p.risk === 'medium') ? 'medium' : 'low');
  return {
    permissions: info,
    hosts,
    broad,
    contentMatches,
    contentAllSites,
    warnings,
    category,
    risk,
    manifestVersion: Number(src.manifest_version) || 0,
    hasOptions: Boolean(src.options_page || src.options_ui),
    actionTitle: cleanText((src.action && src.action.default_title) || (src.browser_action && src.browser_action.default_title) || '', 80),
  };
}

/** Merge loaded extensions, manifest analysis and the user's enabled/disabled choices. */
function buildExtensionRow({ path, manifest, loaded, loadedInfo, error, state, category }) {
  const analyzed = classifyExtension(manifest || {}, path);
  const id = (loadedInfo && loadedInfo.id) || '';
  const name = (loadedInfo && loadedInfo.name) || (manifest && manifest.name) || path;
  const version = String((loadedInfo && loadedInfo.version) || (manifest && manifest.version) || '');
  return {
    path,
    id,
    name: cleanText(name, 120),
    version: cleanText(version, 40),
    loaded: Boolean(loaded),
    enabled: Boolean(loaded),
    temporary: Boolean(state && state.temporary),
    error: error || null,
    category: EXT_CATEGORIES[category] ? category : analyzed.category,
    risk: analyzed.risk,
    warnings: analyzed.warnings,
    permissions: analyzed.permissions,
    hosts: analyzed.hosts,
    broad: analyzed.broad,
    contentAllSites: analyzed.contentAllSites,
    manifestVersion: analyzed.manifestVersion,
    updateStatus: loaded ? 'Loaded from folder. Unpacked extensions do not update by themselves: replace the files and choose Reload.' : (error ? 'Not loaded' : 'Disabled'),
    siteAccess: 'Follows the manifest host permissions. Electron does not let Satrine limit an extension to chosen websites.',
  };
}

// ---------------------------------------------------------------------------
// 07 - Interface Architect
// ---------------------------------------------------------------------------
const UI_ESSENTIAL = ['back-button', 'forward-button', 'reload-button', 'home-button', 'address-form', 'new-tab-button', 'menu-button'];
const UI_TOOLS = [
  { id: 'advanced-button', label: 'Advanced Control Center' },
  { id: 'bookmarks-button', label: 'Bookmarks' },
  { id: 'downloads-button', label: 'Downloads' },
  { id: 'open-pdf-button', label: 'Open PDF' },
  { id: 'torrents-button', label: 'Torrents' },
  { id: 'private-button', label: 'Private tab' },
  { id: 'ai-button', label: 'Satrine AI' },
  { id: 'what-happened-button', label: 'What just happened?' },
  { id: 'voice-button', label: 'Voice' },
  { id: 'tor-button', label: 'Tor shield' },
];
const UI_PANELS = [
  { id: 'bookmarksBar', label: 'Bookmarks bar' },
  { id: 'verticalSidebar', label: 'Vertical tab sidebar (Tab Command)' },
  { id: 'multiviewBar', label: 'MultiView control bar' },
];
const UI_TAB_MENU_ITEMS = [
  { id: 'new-tab', label: 'New Tab' }, { id: 'new-private', label: 'New Private Tab' }, { id: 'reload', label: 'Reload' },
  { id: 'duplicate', label: 'Duplicate Tab' }, { id: 'pin', label: 'Pin Tab' }, { id: 'group', label: 'Group actions' },
  { id: 'hibernate', label: 'Hibernate Tab' }, { id: 'reopen', label: 'Reopen Closed Tab' }, { id: 'close', label: 'Close Tab' },
  { id: 'close-others', label: 'Close Other Tabs' }, { id: 'close-right', label: 'Close Tabs to the Right' },
];
const UI_GESTURES = [
  { id: 'left', label: 'Drag left' }, { id: 'right', label: 'Drag right' }, { id: 'up', label: 'Drag up' }, { id: 'down', label: 'Drag down' },
  { id: 'down-right', label: 'Drag down and right' }, { id: 'down-left', label: 'Drag down and left' },
];
const GESTURE_ACTIONS = { back: 'Back', forward: 'Forward', 'new-tab': 'New tab', 'close-tab': 'Close tab', reload: 'Reload', 'scroll-top': 'Scroll to top', 'scroll-bottom': 'Scroll to bottom', 'duplicate-tab': 'Duplicate tab', 'copy-url': 'Copy page address' };
const RESERVED_CHORDS = ['Ctrl+W', 'Ctrl+T', 'Ctrl+Q', 'Ctrl+Shift+T', 'F11', 'Ctrl+Shift+W', 'Alt+F4'];
const SHORTCUT_ACTIONS = {
  'open-advanced': 'Open Advanced Control Center', 'open-palette': 'Open Quick Commands', 'open-site-control': 'Open Site Control Center',
  'open-trackers': 'Open Tracker Intelligence', 'open-tabs': 'Open Tab Command', 'open-bookmarks-intel': 'Open Bookmark Intelligence',
  'open-cookies': 'Open Cookie Control', 'open-extensions-adv': 'Open Extension Permissions', 'open-interface': 'Open Interface Architect',
  'open-performance': 'Open Performance Profiles', 'open-containers': 'Open Smart Containers', 'open-display': 'Open Universal Display',
  'open-multiview': 'Open MultiView', 'open-session-vault': 'Open Session Vault', 'open-media': 'Open Media Studio', 'open-connection': 'Open Connection Inspector',
  'toggle-vertical-tabs': 'Toggle vertical tabs', 'hibernate-background': 'Hibernate background tabs',
};
const CHORD_RE = /^(Ctrl|Alt|Shift)(\+(Ctrl|Alt|Shift)){0,2}\+([A-Z0-9]|F[1-9]|F1[0-2]|Space|Left|Right|Up|Down|Home|End|PageUp|PageDown)$/;
function cleanChord(value) {
  let raw = String(value == null ? '' : value).trim().replace(/\s+/g, '');
  if (!raw) return '';
  const parts = raw.split('+').filter(Boolean).map((p) => {
    const low = p.toLowerCase();
    if (low === 'ctrl' || low === 'control') return 'Ctrl';
    if (low === 'alt') return 'Alt';
    if (low === 'shift') return 'Shift';
    if (low === 'space') return 'Space';
    if (low === 'pageup') return 'PageUp';
    if (low === 'pagedown') return 'PageDown';
    if (low === 'left') return 'Left';
    if (low === 'right') return 'Right';
    if (low === 'up') return 'Up';
    if (low === 'down') return 'Down';
    if (low === 'home') return 'Home';
    if (low === 'end') return 'End';
    return p.length === 1 ? p.toUpperCase() : p;
  });
  if (parts.length < 2) return '';
  const mods = ['Ctrl', 'Alt', 'Shift'].filter((m) => parts.includes(m));
  const key = parts.filter((p) => !['Ctrl', 'Alt', 'Shift'].includes(p));
  if (key.length !== 1) return '';
  const chord = [...mods, key[0]].join('+');
  return CHORD_RE.test(chord) ? chord : '';
}
function isReservedChord(chord) {
  return RESERVED_CHORDS.includes(cleanChord(chord));
}
function cleanShortcutMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [action, chord] of Object.entries(raw).slice(0, 80)) {
    if (!SHORTCUT_ACTIONS[action]) continue;
    const c = cleanChord(chord);
    if (c && !isReservedChord(c)) out[action] = c;
  }
  return out;
}
function cleanGestureMap(raw) {
  const out = {};
  for (const g of UI_GESTURES) {
    const v = raw && typeof raw === 'object' ? raw[g.id] : '';
    out[g.id] = GESTURE_ACTIONS[v] ? v : '';
  }
  return out;
}
function defaultUiConfig() {
  return {
    toolbarOrder: UI_TOOLS.map((t) => t.id),
    hiddenTools: [],
    spacing: 'normal',
    sidebar: { enabled: true, width: 232 },
    panels: { bookmarksBar: true, verticalSidebar: false, multiviewBar: true },
    tabMenuHidden: [],
    shortcuts: { 'open-advanced': 'Ctrl+Shift+E', 'open-palette': 'Ctrl+Shift+P' },
    gestures: { left: 'back', right: 'forward', up: 'scroll-top', down: 'new-tab', 'down-right': 'close-tab', 'down-left': 'reload' },
    gesturesEnabled: false,
    themePreset: '', accent: '',
  };
}
function cleanUiConfig(raw) {
  const def = defaultUiConfig();
  const src = raw && typeof raw === 'object' ? raw : {};
  const allowed = new Set(UI_TOOLS.map((t) => t.id));
  const order = [];
  for (const id of Array.isArray(src.toolbarOrder) ? src.toolbarOrder : []) {
    if (allowed.has(id) && !order.includes(id)) order.push(id);
  }
  for (const id of def.toolbarOrder) if (!order.includes(id)) order.push(id);
  const hidden = [...new Set((Array.isArray(src.hiddenTools) ? src.hiddenTools : []).filter((id) => allowed.has(id)))];
  const spacing = ['compact', 'normal', 'comfortable'].includes(src.spacing) ? src.spacing : 'normal';
  const sidebar = src.sidebar && typeof src.sidebar === 'object' ? src.sidebar : {};
  const panels = src.panels && typeof src.panels === 'object' ? src.panels : {};
  const tabMenuHidden = [...new Set((Array.isArray(src.tabMenuHidden) ? src.tabMenuHidden : []).filter((id) => UI_TAB_MENU_ITEMS.some((i) => i.id === id)))];
  return {
    toolbarOrder: order,
    hiddenTools: hidden,
    spacing,
    sidebar: { enabled: sidebar.enabled !== false, width: Math.max(180, Math.min(360, Number(sidebar.width) || def.sidebar.width)) },
    panels: {
      bookmarksBar: panels.bookmarksBar !== false,
      verticalSidebar: Boolean(panels.verticalSidebar),
      multiviewBar: panels.multiviewBar !== false,
    },
    tabMenuHidden,
    shortcuts: cleanShortcutMap(src.shortcuts) || def.shortcuts,
    gestures: cleanGestureMap(src.gestures && Object.keys(src.gestures).length ? src.gestures : null),
    gesturesEnabled: src.gesturesEnabled === true,
    themePreset: cleanText(src.themePreset, 40),
    accent: /^#[0-9a-fA-F]{6}$/.test(String(src.accent || '')) ? String(src.accent) : '',
  };
}
function defaultUiState() {
  const config = defaultUiConfig();
  return { activeLayoutId: 'default', layouts: [{ id: 'default', name: 'Default', config }] };
}
function cleanUiLayout(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = cleanText(src.id, 40).replace(/[^a-z0-9_-]/gi, '') || `layout-${Date.now().toString(36)}`;
  return { id, name: cleanText(src.name, 40) || 'Layout', config: cleanUiConfig(src.config) };
}
function cleanUiState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const layouts = [];
  for (const item of Array.isArray(src.layouts) ? src.layouts : []) {
    const l = cleanUiLayout(item);
    if (layouts.length < 10 && !layouts.some((x) => x.id === l.id)) layouts.push(l);
  }
  if (!layouts.length) layouts.push({ id: 'default', name: 'Default', config: defaultUiConfig() });
  const activeLayoutId = layouts.some((l) => l.id === src.activeLayoutId) ? src.activeLayoutId : layouts[0].id;
  return { activeLayoutId, layouts };
}
function activeUiConfig(uiState) {
  const st = uiState && Array.isArray(uiState.layouts) ? uiState : defaultUiState();
  const layout = st.layouts.find((l) => l.id === st.activeLayoutId) || st.layouts[0];
  return cleanUiConfig(layout && layout.config);
}
function pushUndo(stack, snapshot, max = 25) {
  const next = Array.isArray(stack) ? stack.slice(0, max - 1) : [];
  next.unshift(snapshot);
  return next;
}

// ---------------------------------------------------------------------------
// 08 - Performance Profiles
// ---------------------------------------------------------------------------
const PERF_PROFILES = {
  low: { label: 'Low Resource', description: 'Fewer background tasks, lower sampling rate and a gentle offer to hibernate idle tabs. Best for older or busy computers.' },
  balanced: { label: 'Balanced', description: 'Normal browsing with real resource reporting. Nothing is hibernated automatically.' },
  max: { label: 'Maximum Performance', description: 'Background tabs are never slowed down by the browser. Uses more CPU and memory.' },
};
function cleanPerfPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    profile: Object.keys(PERF_PROFILES).includes(src.profile) ? src.profile : 'balanced',
    memoryWarnMB: Math.max(256, Math.min(32768, Number(src.memoryWarnMB) || 2048)),
    cpuWarnPercent: Math.max(10, Math.min(100, Number(src.cpuWarnPercent) || 80)),
    idleMinutes: Math.max(1, Math.min(240, Number(src.idleMinutes) || (src.profile === 'low' ? 5 : 30))),
    autoHibernate: Boolean(src.autoHibernate),
    sampleSeconds: [5, 10, 15, 30, 60].includes(Number(src.sampleSeconds)) ? Number(src.sampleSeconds) : (src.profile === 'low' ? 30 : 10),
  };
}
/** Turn raw Electron process metrics into one bounded sample with per-tab numbers where the OS PID matches. */
function buildPerfSample(processMetrics, tabPid, tabs, now = Date.now()) {
  const list = Array.isArray(processMetrics) ? processMetrics : [];
  const byPid = new Map();
  let totalMB = 0;
  let totalCpu = 0;
  const seen = new Set();
  for (const m of list) {
    const pid = Number(m && m.pid) || 0;
    if (!pid || seen.has(pid)) continue;
    seen.add(pid);
    const mb = Math.max(0, Math.round(((m.memory && m.memory.workingSetSize) || 0) / 1024));
    const cpu = Math.max(0, Math.round(((m.cpu && m.cpu.percentCPUUsage) || 0) * 10) / 10);
    totalMB += mb;
    totalCpu += cpu;
    byPid.set(pid, { mb, cpu, type: m.type || 'Unknown' });
  }
  const pids = tabPid && typeof tabPid === 'object' ? tabPid : {};
  const tabMap = new Map();
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!tab || !tab.id) continue;
    const pid = Number(pids[tab.id]) || 0;
    const m = byPid.get(pid);
    tabMap.set(tab.id, { id: tab.id, pid: pid || null, title: tab.title || 'Tab', url: tab.url || '', pinned: Boolean(tab.pinned), hibernated: Boolean(tab.hibernated), private: Boolean(tab.private), mb: m ? m.mb : null, cpu: m ? m.cpu : null });
  }
  const tabProcessPids = new Set(Object.values(pids).map((p) => Number(p)).filter(Boolean));
  let otherMB = 0;
  let otherCpu = 0;
  for (const [pid, m] of byPid) {
    if (tabProcessPids.has(pid)) continue;
    otherMB += m.mb;
    otherCpu += m.cpu;
  }
  return {
    at: now,
    totalMB,
    cpu: Math.round(totalCpu * 10) / 10,
    tabMB: totalMB - otherMB >= 0 ? totalMB - otherMB : 0,
    otherMB,
    otherCpu: Math.round(otherCpu * 10) / 10,
    tabs: [...tabMap.values()].sort((a, b) => (b.mb || 0) - (a.mb || 0)),
    tabCount: tabMap.size,
  };
}
function perfRecommendations(sample, prefs) {
  const out = [];
  if (!sample) return out;
  const p = cleanPerfPrefs(prefs);
  if (sample.totalMB >= p.memoryWarnMB) out.push({ level: 'warn', text: `Satrine is using ${sample.totalMB} MB of memory, above your warning level of ${p.memoryWarnMB} MB. Consider hibernating tabs you do not use.` });
  if (sample.cpu >= p.cpuWarnPercent) out.push({ level: 'warn', text: `Satrine is using ${sample.cpu}% CPU right now, above your warning level of ${p.cpuWarnPercent}%.` });
  const heavy = (sample.tabs || []).filter((t) => t.mb != null && t.mb >= 350);
  for (const t of heavy.slice(0, 3)) out.push({ level: 'info', text: `“${cleanText(t.title, 50) || 'Tab'}” is using ${t.mb} MB. You can hibernate it if you do not need it now.` });
  if (sample.tabCount >= 25) out.push({ level: 'info', text: `You have ${sample.tabCount} tabs open. Pinning a few or hibernating background tabs keeps memory lower.` });
  if (!out.length) out.push({ level: 'ok', text: 'No memory or CPU warning right now. These numbers are measured live on this computer.' });
  return out;
}
function pushPerfHistory(list, sample, max = 120) {
  if (!sample) return Array.isArray(list) ? list.slice(-max) : [];
  const item = { at: sample.at, totalMB: sample.totalMB, cpu: sample.cpu, otherMB: sample.otherMB, tabCount: sample.tabCount };
  const next = Array.isArray(list) ? list.slice() : [];
  next.push(item);
  while (next.length > max) next.shift();
  return next;
}
/** Should a background tab be offered for hibernation? Never active, audible, pinned or private tabs. */
function canHibernate(tab, { activeId = '', idleMs = 0, now = Date.now() } = {}) {
  if (!tab || !tab.id) return false;
  if (tab.id === activeId || tab.private || tab.pinned || tab.hibernated || tab.pdfPath || tab.loading) return false;
  if (tab.audible) return false;
  if (!/^https?:/i.test(String(tab.url || ''))) return false;
  if (idleMs > 0) {
    const last = Number(tab.lastActiveAt || tab.createdAt || 0);
    if (last && now - last < idleMs) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// 09 - Smart Containers
// ---------------------------------------------------------------------------
const CONTAINER_COLORS = ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'grey', 'orange', 'teal'];
const CONTAINER_PRESETS = {
  personal: { label: 'Personal', color: 'blue', permissionPreset: 'standard' },
  business: { label: 'Business', color: 'grey', permissionPreset: 'standard' },
  work: { label: 'Work', color: 'green', permissionPreset: 'standard' },
  research: { label: 'Research', color: 'purple', permissionPreset: 'standard' },
  shopping: { label: 'Shopping', color: 'orange', permissionPreset: 'standard' },
  testing: { label: 'Testing', color: 'yellow', permissionPreset: 'restricted' },
  temporary: { label: 'Temporary', color: 'pink', permissionPreset: 'restricted' },
};
const CONTAINER_LIMIT = 30;
function cleanContainer(raw, existingIds = []) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const preset = Object.keys(CONTAINER_PRESETS).includes(src.preset) ? src.preset : 'personal';
  const base = CONTAINER_PRESETS[preset];
  let id = String(src.id || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
  if (!id || existingIds.includes(id)) id = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const temporary = src.temporary === true || preset === 'temporary';
  return {
    id,
    name: cleanText(src.name, 40) || base.label,
    color: CONTAINER_COLORS.includes(src.color) ? src.color : base.color,
    preset,
    permissionPreset: ['standard', 'trusted', 'restricted'].includes(src.permissionPreset) ? src.permissionPreset : base.permissionPreset,
    domains: [...new Set((Array.isArray(src.domains) ? src.domains : []).map(cleanHost).filter(Boolean))].slice(0, 60),
    temporary,
    createdAt: Number(src.createdAt) || Date.now(),
  };
}
/** Real Electron session partition. Temporary containers use an in-memory partition that is empty after a restart. */
function containerPartition(container) {
  const id = String((container && container.id) || '').replace(/[^a-z0-9-]/gi, '').slice(0, 40);
  if (!id) return '';
  return container.temporary ? `satrine-container-${id}` : `persist:satrine-container-${id}`;
}
function matchContainerForHost(containers, host) {
  const h = cleanHost(host);
  if (!h) return null;
  const list = Array.isArray(containers) ? containers : [];
  // Persistent containers win over temporary ones when both list the same website.
  const ordered = [...list.filter((c) => !c.temporary), ...list.filter((c) => c.temporary)];
  for (const c of ordered) {
    if ((c.domains || []).some((d) => h === d || h.endsWith(`.${d}`))) return c;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 10 - Universal Display
// ---------------------------------------------------------------------------
const DISPLAY_FONTS = { '': 'Website font', system: '"Segoe UI", system-ui, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', readable: 'Verdana, Tahoma, sans-serif', mono: 'Consolas, "Courier New", monospace' };
const DISPLAY_BACKGROUNDS = { default: 'Website background', sepia: '#f4ecd8', soft: '#1f2730', black: '#000000', white: '#ffffff' };
const DISPLAY_PRESETS = {
  standard: { label: 'Standard', rule: { enabled: true, mode: 'off', fontFamily: '', fontSize: 100, zoom: 100, letterSpacing: 0, lineHeight: 0, contrast: 'normal', readingLayout: false, background: 'default' } },
  comfortable: { label: 'Comfortable', rule: { enabled: true, mode: 'off', fontFamily: 'readable', fontSize: 110, zoom: 100, letterSpacing: 0.4, lineHeight: 1.7, contrast: 'normal', readingLayout: false, background: 'default' } },
  'high-contrast': { label: 'High Contrast', rule: { enabled: true, mode: 'light', fontFamily: 'system', fontSize: 112, zoom: 100, letterSpacing: 0.5, lineHeight: 1.7, contrast: 'high', readingLayout: false, background: 'black' } },
  night: { label: 'Night Reading', rule: { enabled: true, mode: 'dark', fontFamily: 'serif', fontSize: 106, zoom: 100, letterSpacing: 0.3, lineHeight: 1.7, contrast: 'normal', readingLayout: true, background: 'soft' } },
  custom: { label: 'Custom', rule: null },
};
function cleanDisplayRule(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const num = (v, min, max, def) => Math.max(min, Math.min(max, Number.isFinite(Number(v)) ? Number(v) : def));
  return {
    enabled: src.enabled !== false,
    mode: ['off', 'dark', 'light'].includes(src.mode) ? src.mode : 'off',
    fontFamily: Object.prototype.hasOwnProperty.call(DISPLAY_FONTS, src.fontFamily) ? src.fontFamily : '',
    fontSize: num(src.fontSize, 85, 140, 100),
    zoom: num(src.zoom, 50, 200, 100),
    letterSpacing: num(src.letterSpacing, 0, 3, 0),
    lineHeight: num(src.lineHeight, 0, 2.6, 0),
    contrast: src.contrast === 'high' ? 'high' : 'normal',
    readingLayout: Boolean(src.readingLayout),
    background: Object.prototype.hasOwnProperty.call(DISPLAY_BACKGROUNDS, src.background) ? src.background : 'default',
  };
}
function cleanDisplayConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const sites = {};
  if (src.sites && typeof src.sites === 'object') {
    for (const [host, rule] of Object.entries(src.sites).slice(0, 500)) {
      const h = cleanHost(host);
      if (h) sites[h] = cleanDisplayRule(rule);
    }
  }
  return {
    enabled: src.enabled !== false,
    rule: cleanDisplayRule(src.rule),
    sites,
    exclusions: [...new Set((Array.isArray(src.exclusions) ? src.exclusions : []).map(cleanHost).filter(Boolean))].slice(0, 300),
  };
}
function ruleIsNeutral(rule) {
  if (!rule || rule.enabled === false) return true;
  return rule.mode === 'off' && !rule.fontFamily && rule.fontSize === 100 && rule.zoom === 100 && rule.letterSpacing === 0 && rule.lineHeight === 0
    && rule.contrast === 'normal' && !rule.readingLayout && rule.background === 'default';
}
/** Rule that applies to one page: a website rule wins, otherwise the global rule unless excluded. */
function effectiveDisplayRule(config, host) {
  const cfg = config && typeof config === 'object' ? config : {};
  if (cfg.enabled === false) return null;
  const h = cleanHost(host);
  const sites = cfg.sites && typeof cfg.sites === 'object' ? cfg.sites : {};
  if (h && sites[h] && !ruleIsNeutral(sites[h])) return cleanDisplayRule(sites[h]);
  if (h && Array.isArray(cfg.exclusions) && cfg.exclusions.includes(h)) return null;
  const globalRule = cleanDisplayRule(cfg.rule);
  return ruleIsNeutral(globalRule) ? null : globalRule;
}
/** CSS injected into the page by tab-preload. Returns an empty string when nothing should change. */
function displayCss(rule) {
  if (ruleIsNeutral(rule)) return '';
  const r = cleanDisplayRule(rule);
  const parts = [];
  const dark = r.mode === 'dark';
  const light = r.mode === 'light';
  if (dark) {
    parts.push('html { filter: invert(1) hue-rotate(180deg) !important; background: #101418 !important; }');
    parts.push('img, video, picture, canvas, svg, iframe, embed, object, [style*="background-image"] { filter: invert(1) hue-rotate(180deg) !important; }');
  }
  const bg = r.background === 'default' ? (dark ? '#101418' : (light ? '#ffffff' : '')) : DISPLAY_BACKGROUNDS[r.background];
  if (bg) {
    parts.push(`html, body { background-color: ${bg} !important; }`);
    if (!dark) {
      const text = ['black', 'soft'].includes(r.background) ? '#f2f5f8' : '#14181d';
      parts.push(`body { color: ${text} !important; }`);
    }
    if (r.background === 'sepia') parts.push('body { color: #3b2f1c !important; }');
  }
  if (r.contrast === 'high') {
    parts.push('html, body { background-color: #000000 !important; color: #ffffff !important; }');
    parts.push('a, a * { color: #ffd400 !important; text-decoration: underline !important; }');
    parts.push('button, input, select, textarea { background-color: #111111 !important; color: #ffffff !important; border-color: #ffffff !important; }');
    parts.push('* { text-shadow: none !important; }');
  }
  if (r.fontFamily) parts.push(`body, body *:not(code):not(pre):not(kbd):not(samp) { font-family: ${DISPLAY_FONTS[r.fontFamily]} !important; }`);
  if (r.fontSize !== 100) parts.push(`body { font-size: ${r.fontSize}% !important; }`);
  if (r.letterSpacing > 0) parts.push(`body, body p, body li, body a, body span { letter-spacing: ${r.letterSpacing}px !important; }`);
  if (r.lineHeight > 0) parts.push(`body, body p, body li, body div { line-height: ${r.lineHeight} !important; }`);
  if (r.readingLayout) {
    parts.push('body { max-width: 74ch !important; margin-left: auto !important; margin-right: auto !important; padding-left: 22px !important; padding-right: 22px !important; }');
    parts.push('article, main, section { max-width: none !important; }');
    parts.push('body * { max-width: 100% !important; }');
  }
  if (r.zoom !== 100) parts.push(`body { zoom: ${r.zoom / 100} !important; }`);
  return parts.join('\n');
}

module.exports = {
  EXT_PERMISSION_INFO, EXT_CATEGORIES, extPermissionInfo, classifyExtension, buildExtensionRow,
  UI_ESSENTIAL, UI_TOOLS, UI_PANELS, UI_TAB_MENU_ITEMS, UI_GESTURES, GESTURE_ACTIONS, RESERVED_CHORDS, SHORTCUT_ACTIONS,
  cleanChord, isReservedChord, cleanShortcutMap, cleanGestureMap, defaultUiConfig, cleanUiConfig, defaultUiState, cleanUiLayout, cleanUiState, activeUiConfig, pushUndo,
  PERF_PROFILES, cleanPerfPrefs, buildPerfSample, perfRecommendations, pushPerfHistory, canHibernate,
  CONTAINER_COLORS, CONTAINER_PRESETS, CONTAINER_LIMIT, cleanContainer, containerPartition, matchContainerForHost,
  DISPLAY_FONTS, DISPLAY_BACKGROUNDS, DISPLAY_PRESETS, cleanDisplayRule, cleanDisplayConfig, ruleIsNeutral, effectiveDisplayRule, displayCss,
};
