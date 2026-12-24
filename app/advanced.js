'use strict';

/*
 * SATRINE Advanced Mode - renderer core.
 * Loads after advanced-r1.js, advanced-r2.js and advanced-r3.js (which register the 15 tool panels)
 * and before renderer.js. renderer.js calls SatrineAdvanced.attach(window.SatrineUI) at start-up.
 * No network access here. Every state change goes through api.advCall -> main process.
 */
(() => {
  const registry = window.SatrineAdvRegistry || { render: {}, actions: {}, changes: {}, inputs: {}, drags: {} };
  let ui = null;
  let api = null;
  let S = null;
  let B = null;
  let refreshTimer = 0;
  let chromeQueued = false;
  let lastTabsKey = '';
  let recordingChord = null;
  let selftest = null; // in-memory UI state shared with panel modules via ctx.st

  const ICONS = {
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>',
    shield: '<path d="M12 3l7 3v6c0 4.2-2.8 7.6-7 9-4.2-1.4-7-4.8-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    radar: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 12l6-6"/>',
    tabs: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M8 7V4h9v3"/>',
    bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
    cookie: '<path d="M20 12a8 8 0 1 1-8-8 3 3 0 0 0 4 4 3 3 0 0 0 4 4z"/><circle cx="9" cy="14" r="1"/><circle cx="13" cy="16" r="1"/>',
    puzzle: '<path d="M9 4h6v3a2 2 0 1 0 4 0h1v6h-3a2 2 0 1 0 0 4v3H9v-3a2 2 0 1 1-4 0H4V9h3a2 2 0 1 0 2-2z"/>',
    layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    gauge: '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 16l4-5"/><circle cx="12" cy="16" r="1.5"/>',
    box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    grid: '<rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="7" rx="1.5"/><rect x="13" y="13" width="8" height="7" rx="1.5"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10h14V9M10 13h4"/>',
    bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
    play: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M10 9l5 3-5 3z"/>',
    plug: '<path d="M9 3v6M15 3v6"/><path d="M6 9h12v3a6 6 0 0 1-12 0z"/><path d="M12 18v3"/>',
  };

  const CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'privacy', label: 'Privacy and Security' },
    { id: 'tabs', label: 'Tab and Workspace Management' },
    { id: 'custom', label: 'Customization' },
    { id: 'performance', label: 'Performance' },
    { id: 'webdata', label: 'Website Data' },
    { id: 'network', label: 'Network Diagnostics' },
    { id: 'productivity', label: 'Productivity' },
    { id: 'media', label: 'Media' },
    { id: 'extensions', label: 'Extensions' },
    { id: 'sessions', label: 'Session Management' },
  ];

  const TOOLS = [
    { id: 'sites', no: '01', title: 'Site Control Center', icon: 'shield', cat: 'privacy', r: 1, desc: 'Website permissions, privacy, security and accessibility settings for each website.', keywords: 'camera microphone location notifications clipboard download https popup preset trusted restricted custom' },
    { id: 'trackers', no: '02', title: 'Tracker Intelligence', icon: 'radar', cat: 'privacy', r: 1, desc: 'Known advertising and analytics trackers, blocked and allowed requests, allowlists and a report for each website.', keywords: 'advertising analytics third party block allow protection list' },
    { id: 'tabs', no: '03', title: 'Tab Command', icon: 'tabs', cat: 'tabs', r: 1, desc: 'Vertical tabs, groups, search, duplicates, colors, names, stacks and hibernation.', keywords: 'vertical group stack pin duplicate suspend sleep rename color reopen' },
    { id: 'bookmarks', no: '04', title: 'Bookmark Intelligence', icon: 'bookmark', cat: 'productivity', r: 1, desc: 'Tags, descriptions, smart collections, duplicate and broken-link checks, page text search and backups.', keywords: 'folder tag collection duplicate broken link search import export backup' },
    { id: 'cookies', no: '05', title: 'Cookie Control', icon: 'cookie', cat: 'webdata', r: 1, desc: 'Cookie banner detection, necessary-only choice, consent rules, cookie lists and selective website data clearing.', keywords: 'consent banner gdpr reject necessary cookies site data clear' },
    { id: 'extensions', no: '06', title: 'Extension Permissions', icon: 'puzzle', cat: 'extensions', r: 2, desc: 'Installed extensions, their real permissions, broad warnings, enable, disable and reload.', keywords: 'addon addon permission warning disable enable reload category' },
    { id: 'interface', no: '07', title: 'Interface Architect', icon: 'layout', cat: 'custom', r: 2, desc: 'Toolbar order, hidden buttons, panels, tab menu, shortcuts, mouse gestures, spacing, accent and saved layouts.', keywords: 'toolbar sidebar panel shortcut gesture theme accent spacing layout undo' },
    { id: 'performance', no: '08', title: 'Performance Profiles', icon: 'gauge', cat: 'performance', r: 2, desc: 'Live memory and CPU, per-tab use, Low Resource, Balanced and Maximum Performance profiles, hibernation.', keywords: 'memory cpu process tab profile hibernate low resource balanced maximum' },
    { id: 'containers', no: '09', title: 'Smart Containers', icon: 'box', cat: 'privacy', r: 2, desc: 'Real isolated sessions for separate logins, with presets, domain rules, permissions and data clearing.', keywords: 'container isolated session login account personal business work research shopping testing temporary' },
    { id: 'display', no: '10', title: 'Universal Display', icon: 'eye', cat: 'custom', r: 2, desc: 'Dark mode, fonts, size, zoom, spacing, contrast, reading layout and website rules.', keywords: 'dark mode font zoom contrast reading night comfortable high contrast background' },
    { id: 'multiview', no: '11', title: 'MultiView', icon: 'grid', cat: 'productivity', r: 3, desc: 'Two, three or four pages at once with adjustable panes, swapping, synchronized scrolling and saved layouts.', keywords: 'split screen panes layout four three two sync scroll swap' },
    { id: 'sessions', no: '12', title: 'Session Vault', icon: 'archive', cat: 'sessions', r: 3, desc: 'Save, name, search, restore, export and back up groups of tabs, closed windows and local backups.', keywords: 'save session restore closed window export import folder backup' },
    { id: 'commands', no: '13', title: 'Quick Commands', icon: 'bolt', cat: 'productivity', r: 3, desc: 'Universal command palette, fuzzy search, aliases, custom commands and command sequences.', keywords: 'palette command search alias custom sequence shortcut ctrl shift p' },
    { id: 'media', no: '14', title: 'Media Studio', icon: 'play', cat: 'media', r: 3, desc: 'Picture-in-Picture, floating remote window, speed, volume, subtitles and active media tabs.', keywords: 'video audio picture in picture pip floating speed volume subtitle mute' },
    { id: 'connection', no: '15', title: 'Connection Inspector', icon: 'plug', cat: 'network', r: 3, desc: 'Certificate, TLS, DNS, redirects, third-party connections, failures, timing and diagnostic report export.', keywords: 'certificate tls https dns redirect request network report diagnostic' },
  ];
  const TOOL_MAP = {};
  for (const t of TOOLS) TOOL_MAP[t.id] = t;

  // ---------------------------------------------------------------------
  // Small helpers shared with the panel modules (ctx)
  // ---------------------------------------------------------------------
  const h = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const attr = (value) => h(value);
  const fmtDate = (ms) => { try { return new Date(Number(ms) || Date.now()).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return String(ms || ''); } };
  const fmtTime = (ms) => { try { return new Date(Number(ms) || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } };
  const hostOf = (url) => { try { return new URL(String(url)).hostname.toLowerCase(); } catch (_) { return ''; } };
  const uid = () => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.home}</svg>`;

  function dsAttrs(ds) {
    let out = '';
    for (const [k, v] of Object.entries(ds || {})) {
      if (v === undefined || v === null || v === false) continue;
      // camelCase keys become kebab-case attributes so el.dataset gives the same key back (actionId -> data-adv-action-id).
      out += ` data-adv-${String(k).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${attr(v === true ? '1' : v)}"`;
    }
    return out;
  }
  function btn(label, action, ds = {}, cls = '', extra = '') {
    return `<button type="button" class="adv-btn ${cls}" data-adv-action="${attr(action)}"${dsAttrs(ds)} ${extra}>${label}</button>`;
  }
  function seg(options, current, action, ds = {}) {
    const list = Array.isArray(options) ? options : Object.entries(options).map(([id, label]) => ({ id, label }));
    return `<span class="adv-seg" role="group">${list.map((o) => `<button type="button" class="${o.id === current ? 'active' : ''}" data-adv-action="${attr(action)}"${dsAttrs({ ...ds, value: o.id })} aria-pressed="${o.id === current}">${h(o.label)}</button>`).join('')}</span>`;
  }
  const pill = (text, cls = '') => `<span class="adv-pill ${cls}">${h(text)}</span>`;
  const empty = (text) => `<div class="adv-empty">${h(text)}</div>`;
  const section = (title, body, hintText = '') => `<div class="adv-section"><h3>${title}${hintText ? `<span class="adv-hint">${h(hintText)}</span>` : ''}</h3>${body}</div>`;
  const note = (text, cls = 'adv-hint') => `<p class="${cls}">${text}</p>`;

  const ctx = {
    get S() { return S; },
    get B() { return B; },
    get ui() { return ui; },
    get api() { return api; },
    st: { centerCat: 'all', centerQuery: '', siteQuery: '', siteSelected: '', tabQuery: '', tabDomain: '', tabFilter: 'all', tabEdit: null, vTabQuery: '', vCollapsed: {}, sidebarCollapsed: false, bmQuery: '', bmFolder: '', bmSort: 'title', bmEdit: null, bmSelected: [], bmPageSearch: null, collectionsOpen: false, ck: null, sessionQuery: '', sessionOpen: '', sessionEdit: null, sessionSelected: [], hibCandidates: null, conn: null, connTabId: '', mvDragged: null, pbDragged: null, uiUndo: [], seqDraft: [], }
  };

  async function call(method, payload = {}, opts = {}) {
    let res;
    try { res = await api.advCall(method, payload); } catch (err) { res = { ok: false, error: err && err.message ? err.message : 'The action failed.' }; }
    if (!res || typeof res !== 'object') res = { ok: false, error: 'No answer from the browser.' };
    if (!res.ok && !opts.quiet && res.error) ui.showToast(res.error, 'error');
    if (res.ok && res.message && !opts.quiet) ui.showToast(res.message, 'success');
    await refresh(res.ok ? {} : { quiet: true });
    return res;
  }
  function toast(message, type = 'info') { if (ui) ui.showToast(String(message), type); }

  async function refresh(opts = {}) {
    if (!api || typeof api.advCall !== 'function') return;
    try {
      const res = await api.advCall('state');
      if (res && res.ok) {
        S = res;
        applyUiToDom();
        renderChrome();
      }
    } catch (_) { /* keep the previous data */ }
    if (!ui) return;
    const m = ui.getModal();
    if (!m) return;
    if (m.type === 'adv-palette') updatePaletteList();
    // Never replace the panel DOM in the middle of a mouse click: wait until the click has finished.
    else if (m.type && m.type.indexOf('adv-') === 0) {
      if (pointerDownInModal) modalRenderDeferred = true;
      else ui.renderModal({ keepDrafts: Boolean(opts && opts.keepDrafts) });
    }
  }
  let pointerDownInModal = false;
  let modalRenderDeferred = false;
  let pressedAction = null; // button pressed inside a panel; used if a redraw replaces it before the click
  function onPointerDown(event) {
    if (event.target && event.target.closest && event.target.closest('#modal-root')) {
      pointerDownInModal = true;
      const act = event.target.closest('[data-adv-action]');
      pressedAction = act ? { el: act, at: Date.now(), x: Number(event.clientX) || 0, y: Number(event.clientY) || 0 } : null;
    } else {
      pressedAction = null;
    }
  }
  function onPointerUp() {
    if (!pointerDownInModal) return;
    pointerDownInModal = false;
    if (!modalRenderDeferred) return;
    modalRenderDeferred = false;
    // Run after the click event of this press has been handled.
    setTimeout(() => {
      const m = ui && ui.getModal();
      if (m && String(m.type || '').indexOf('adv-') === 0) ui.renderModal();
    }, 60);
  }
  function scheduleRefresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(() => { refreshTimer = 0; refresh({ keepDrafts: true }).catch(() => {}); }, 160);
  }

  const isAdvanced = () => document.body.dataset.mode === 'advanced';
  const currentTool = () => { const m = ui && ui.getModal(); return m && m.tool ? m.tool : 'center'; };

  function uiConfig() {
    const st = S && S.ui;
    if (!st || !Array.isArray(st.layouts)) return null;
    const layout = st.layouts.find((l) => l.id === st.activeLayoutId) || st.layouts[0];
    return layout ? { id: layout.id, name: layout.name, config: layout.config } : null;
  }
  function openTool(tool) {
    if (!isAdvanced()) { toast('Advanced Mode is off. Turn it on in Settings, Browsing mode.', 'warning'); return; }
    const id = TOOL_MAP[tool] ? tool : 'center';
    ui.setModal({ type: 'adv-' + id, tool: id, query: '', _scrollTop: 0 });
    ui.renderModal();
    refresh().catch(() => {});
  }
  function closeModal() { ui.closeModal(); }

  function confirmAsk(opts) {
    ui.setModal({ type: 'adv-confirm', title: opts.title || 'Confirm', message: opts.message || '', confirmLabel: opts.confirmLabel || 'Confirm', danger: opts.danger !== false, onYes: opts.onYes, _scrollTop: 0 });
    ui.renderModal();
  }

  const TAB_HELP_DEFAULT = 'Point to or focus a tool tab to see what that tool does.';
  // The help line under the tool tabs shows the description of the tab under the mouse or with
  // keyboard focus, so the explanations are visible without a mouse hover.
  function updateTabHelp() {
    const help = document.getElementById('adv-tab-help');
    if (!help) return;
    const ae = document.activeElement;
    let el = ae && ae.closest ? ae.closest('#modal-root .adv-tabs button[data-tool]') : null;
    if (!el) el = document.querySelector('#modal-root .adv-tabs button[data-tool]:hover');
    const t = el ? TOOL_MAP[el.dataset.tool] : null;
    help.textContent = t ? `${t.no} ${t.title}: ${t.desc}` : TAB_HELP_DEFAULT;
  }

  function frame(tool, bodyHtml, opts = {}) {
    const t = TOOL_MAP[tool] || { title: 'Advanced Control Center', icon: 'home', desc: 'All SATRINE Advanced Mode tools in one place.' };
    // Every tool tab shows its number and name. Its tooltip carries the same explanation as the
    // panel header, so each of the 15 tools says what it does before you open it.
    const tabs = TOOLS.map((x) => {
      const active = x.id === tool;
      const tip = `${x.no} ${x.title} — ${x.desc}`;
      return `<button type="button" class="adv-tab${active ? ' active' : ''}"${active ? ' aria-current="true"' : ''} data-adv-action="open-tool" data-tool="${x.id}" title="${attr(tip)}"><span class="adv-tab-no">${h(x.no)}</span> <span class="adv-tab-name">${h(x.title)}</span></button>`;
    }).join('');
    return `<div class="modal-card adv-card ${opts.wide ? 'adv-wide' : ''}" data-adv-tool="${attr(tool)}">
      <div class="modal-head">
        <div class="modal-icon">${icon(t.icon)}</div>
        <div class="adv-head-titles"><h2>${h(t.title)}</h2><p>${h(t.desc || '')}</p></div>
        <button class="icon-btn small" type="button" data-adv-action="close-modal" title="Close" aria-label="Close">✕</button>
      </div>
      <div class="adv-tabs" role="group" aria-label="Advanced tools">${tabs}</div>
      <p class="adv-tab-help" id="adv-tab-help">${h(TAB_HELP_DEFAULT)}</p>
      <div class="modal-body">${bodyHtml}</div>
      <div class="modal-foot"><span class="hint">SATRINE Advanced Mode · Release ${t.r || '1–3'}</span><div class="adv-row"><button type="button" class="adv-btn" data-adv-action="open-tool" data-tool="center">Control Center</button><button type="button" class="adv-btn primary" data-adv-action="close-modal">Done</button></div></div>
    </div>`;
  }

  // ---------------------------------------------------------------------
  // Quick Commands: browser commands + palette
  // ---------------------------------------------------------------------
  const COMMANDS = [
    { id: 'open-advanced', title: 'Open Advanced Control Center', kind: 'Command', keywords: 'advanced center home', run: () => openTool('center') },
    { id: 'open-palette', title: 'Open Quick Commands', kind: 'Command', keywords: 'palette command', run: () => openPalette() },
    { id: 'new-tab', title: 'New tab', kind: 'Command', keywords: 'open tab', run: () => api.createTab({ active: true }) },
    { id: 'new-private-tab', title: 'New private tab', kind: 'Command', keywords: 'private incognito', run: () => api.createTab({ private: true, active: true }) },
    { id: 'close-tab', title: 'Close current tab', kind: 'Command', keywords: 'close', run: () => { const t = ui.activeTab(); if (t) api.closeTab(t.id); } },
    { id: 'reload', title: 'Reload this page', kind: 'Command', keywords: 'refresh', run: () => api.tabAction('reload') },
    { id: 'back', title: 'Back', kind: 'Command', keywords: 'previous page', run: () => api.tabAction('back') },
    { id: 'forward', title: 'Forward', kind: 'Command', keywords: 'next page', run: () => api.tabAction('forward') },
    { id: 'find', title: 'Find in page', kind: 'Command', keywords: 'search text', run: () => { closeModal(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true })); } },
    { id: 'open-history', title: 'Open History', kind: 'Command', keywords: 'past visited', run: () => ui.openModal('history') },
    { id: 'open-downloads', title: 'Open Downloads', kind: 'Command', keywords: 'files', run: () => ui.openModal('downloads') },
    { id: 'open-bookmarks', title: 'Open Bookmarks', kind: 'Command', keywords: 'favorites', run: () => ui.openModal('bookmarks') },
    { id: 'open-settings', title: 'Open Settings', kind: 'Command', keywords: 'preferences options', run: () => ui.openModal('settings') },
    { id: 'open-permissions', title: 'Open Permission Guardian', kind: 'Command', keywords: 'permission camera microphone', run: () => ui.openModal('permissions') },
    { id: 'open-passwords', title: 'Open Password Vault', kind: 'Command', keywords: 'password login', run: () => ui.openModal('passwords') },
    { id: 'open-notes', title: 'Open My Notes', kind: 'Command', keywords: 'notes', run: () => ui.openModal('notes') },
    { id: 'open-torrents', title: 'Open Torrents', kind: 'Command', keywords: 'download torrent', run: () => ui.openModal('torrents') },
    { id: 'restore-last-closed', title: 'Reopen the last closed tab', kind: 'Command', keywords: 'restore last closed tab undo', run: () => api.tabAction('reopen-closed').then(() => refresh()) },
    { id: 'find-duplicate-tabs', title: 'Find duplicate tabs', kind: 'Command', keywords: 'duplicate tabs same website', run: () => { openTool('tabs'); ctx.st.tabFilter = 'duplicates'; api.advCall('tabDuplicates').then((res) => { if (res && res.ok) { ctx.st.dupResult = res; ui.renderModal(); } }); } },
    { id: 'hibernate-background', title: 'Hibernate background tabs', kind: 'Command', keywords: 'sleep memory free', run: () => runHibernateFlow() },
    { id: 'toggle-vertical-tabs', title: 'Toggle vertical tabs', kind: 'Command', keywords: 'sidebar tab strip', run: () => toggleVerticalTabs() },
    { id: 'save-session', title: 'Save the current tabs to Session Vault', kind: 'Command', keywords: 'session save workspace', run: () => { openTool('sessions'); } },
    { id: 'create-container', title: 'Create a new container', kind: 'Command', keywords: 'container isolated', run: () => openTool('containers') },
    { id: 'open-workspace-business', title: 'Open workspace Business', kind: 'Command', keywords: 'workspace business session restore', run: () => runWorkspace('Business') },
    { id: 'open-workspace-personal', title: 'Open workspace Personal', kind: 'Command', keywords: 'workspace personal session restore', run: () => runWorkspace('Personal') },
    { id: 'switch-profile-personal', title: 'Switch to profile Personal', kind: 'Command', keywords: 'profile personal account', run: () => { openTool('containers'); toast('SATRINE has one browser profile. Use Smart Containers for separate logins on the same website.', 'info'); } },
    { id: 'clear-site-cache', title: 'Clear website data for the current website', kind: 'Command', keywords: 'clear cache cookies site data', run: () => runClearSiteData() },
    { id: 'open-tracker-intelligence', title: 'Open Tracker Intelligence', kind: 'Command', keywords: 'trackers blocked requests', run: () => openTool('trackers') },
    { id: 'open-connection-inspector', title: 'Open Connection Inspector', kind: 'Command', keywords: 'certificate tls dns connection', run: () => openTool('connection') },
  ];
  function commandById(id) {
    if (COMMAND_MAP[id]) return COMMAND_MAP[id];
    if (String(id).indexOf('tool:') === 0) { const t = TOOL_MAP[String(id).slice(5)]; if (t) return { id, title: 'Open ' + t.title, kind: 'Tool', run: () => openTool(t.id) }; }
    return null;
  }
  const COMMAND_MAP = {};
  for (const c of COMMANDS) COMMAND_MAP[c.id] = c;

  async function runCommandId(id) {
    const cmd = commandById(id);
    if (!cmd) { toast('That command no longer exists.', 'error'); return false; }
    try { await cmd.run(); } catch (err) { toast(`Command failed: ${err.message}`, 'error'); return false; }
    api.advCall('commandsRecent', { id }).catch(() => {});
    return true;
  }
  async function runWorkspace(name) {
    const items = (S && S.sessions && S.sessions.items) || [];
    const found = items.find((s) => s.name.toLowerCase() === name.toLowerCase()) || items.find((s) => (s.folderName || '').toLowerCase() === name.toLowerCase());
    if (!found) { openTool('sessions'); toast(`No saved session or folder named “${name}”. Save one in Session Vault first.`, 'info'); return; }
    confirmAsk({ title: `Open workspace “${found.name}”?`, message: `This opens ${found.tabs.length} tab(s) from Session Vault.`, confirmLabel: 'Open tabs', danger: false, onYes: async () => { openTool('sessions'); await call('sessionRestore', { id: found.id }); } });
  }
  function runClearSiteData() {
    const host = S && S.activeHost;
    if (!host) { toast('Open a website first.', 'info'); return; }
    confirmAsk({ title: `Clear website data for ${host}?`, message: 'This removes cookies (sign-in cookies are kept unless you include them), local storage and cache for this website. You may be signed out on some sites.', confirmLabel: 'Clear website data', danger: true, onYes: async () => { await call('consentClearSiteData', { host, storage: true, cache: true, includeAuth: true }); openTool('cookies'); } });
  }
  async function runHibernateFlow() {
    const res = await api.advCall('perfHibernateBackground', {});
    if (!res || !res.ok) { toast((res && res.error) || 'Could not check idle tabs.', 'error'); return; }
    const list = res.candidates || [];
    if (!list.length) { toast('No background tabs are idle long enough to hibernate.', 'info'); openTool('performance'); return; }
    ctx.st.hibCandidates = list;
    openTool('performance');
    confirmAsk({ title: `Hibernate ${list.length} idle tab(s)?`, message: list.slice(0, 8).map((t) => `“${t.title}” (${t.idleMinutes} min idle)`).join('\n') + (list.length > 8 ? `\n…and ${list.length - 8} more` : '') + '\n\nHibernating unloads the page from memory. The tab stays in the tab strip and reloads when you open it again.', confirmLabel: 'Hibernate tabs', danger: false, onYes: async () => { await call('perfHibernateBackground', { ids: list.map((t) => t.id), confirm: true }); openTool('performance'); } });
  }

  function buildCommands() {
    const out = [];
    for (const t of TOOLS) out.push({ id: 'tool:' + t.id, kind: 'Tool', title: t.title, sub: t.desc, keywords: `${t.id} ${t.keywords} ${t.title}`, run: () => openTool(t.id) });
    for (const c of COMMANDS) out.push({ id: c.id, kind: c.kind, title: c.title, sub: '', keywords: c.keywords || '', run: c.run });
    const tabs = (S && S.tabs) || [];
    for (const t of tabs) out.push({ id: 'tab:' + t.id, kind: 'Tab', title: t.customName || t.pageTitle || t.title || t.url || 'Tab', sub: t.host || t.url || '', keywords: 'tab switch ' + (t.host || ''), run: () => { api.activateTab(t.id); closeModal(); } });
    const bms = (B && B.bookmarks) || [];
    for (const b of bms.slice(0, 400)) out.push({ id: 'bm:' + b.id, kind: 'Bookmark', title: b.title || b.url, sub: b.url, keywords: 'bookmark ' + (b.folder || ''), run: () => { api.go(b.url, { newTab: true }); closeModal(); } });
    const hist = (B && B.history) || [];
    for (const item of hist.slice(0, 250)) out.push({ id: 'hist:' + (item.url || ''), kind: 'History', title: item.title || item.url, sub: item.url, keywords: 'history', run: () => { api.go(item.url, { newTab: false }); closeModal(); } });
    const sess = (S && S.sessions && S.sessions.items) || [];
    for (const s of sess) out.push({ id: 'session:' + s.id, kind: 'Session', title: `Restore session: ${s.name}`, sub: `${s.tabs.length} tabs${s.folderName ? ' · ' + s.folderName : ''}`, keywords: 'session restore workspace ' + (s.folderName || ''), run: () => { confirmAsk({ title: `Restore session “${s.name}”?`, message: `This opens ${s.tabs.length} tab(s) in the current window.`, confirmLabel: 'Restore tabs', danger: false, onYes: async () => { closeModal(); await call('sessionRestore', { id: s.id }); } }); } });
    const conts = (S && S.containers) || [];
    for (const c of conts) out.push({ id: 'container:' + c.id, kind: 'Container', title: `New tab in container: ${c.name}`, sub: c.domains.join(', ') || 'No domain rules', keywords: 'container open ' + c.name, run: () => { call('containerOpen', { id: c.id }); closeModal(); } });
    const customs = (S && S.commands && S.commands.custom) || [];
    for (const c of customs) out.push({ id: 'custom:' + c.id, kind: 'Custom', title: c.name, sub: c.description || c.sequence.join(' → '), keywords: 'custom command sequence ' + c.name, run: async () => { closeModal(); for (const step of c.sequence) { await runCommandId(step); await new Promise((r) => setTimeout(r, 250)); } } });
    const aliases = (S && S.commands && S.commands.aliases) || {};
    const recent = (S && S.commands && S.commands.recent) || [];
    const recentSet = new Set(recent);
    for (const item of out) item.recent = recentSet.has(item.id);
    return { all: out, aliases };
  }
  function fuzzy(query, text) {
    const q = String(query || '').toLowerCase().replace(/\s+/g, '');
    const t = String(text || '').toLowerCase();
    if (!q) return 1;
    if (t.includes(String(query).toLowerCase().trim())) return 60 - t.indexOf(String(query).toLowerCase().trim());
    let qi = 0; let score = 0; let streak = 0;
    for (let i = 0; i < t.length && qi < q.length; i += 1) {
      if (t[i] === q[qi]) { qi += 1; streak += 1; score += 2 + streak; if (i === 0 || /[\s\-_/:.]/.test(t[i - 1])) score += 5; } else streak = 0;
    }
    return qi === q.length ? score : 0;
  }
  let paletteCache = [];
  function computePalette() {
    const { all, aliases } = buildCommands();
    const q = String(ctx.st.palQuery || '').trim();
    const ql = q.toLowerCase();
    const rows = [];
    if (q) {
      for (const [alias, cmd] of Object.entries(aliases)) {
        if (alias === ql || alias.startsWith(ql)) {
          const target = commandById(cmd);
          if (target) rows.push({ item: { id: target.id, kind: 'Alias', title: `${alias} → ${target.title}`, sub: 'Command alias', run: target.run }, score: 1000 - alias.length });
        }
      }
    }
    for (const item of all) {
      let score = 0;
      if (!q) score = item.recent ? 5 : 1;
      else {
        score = Math.max(fuzzy(q, item.title) * 2, fuzzy(q, `${item.title} ${item.sub || ''} ${item.keywords || ''}`));
        if (score > 0 && item.kind !== 'Tool' && item.kind !== 'Command' && !/tab|bookmark|session|history|container|custom|alias/i.test(q) && fuzzy(q, item.title) === 0) score = 0;
      }
      if (score > 0) rows.push({ item, score: score + (item.recent ? 3 : 0) });
    }
    rows.sort((a, b) => b.score - a.score || (a.item.recent === b.item.recent ? 0 : (a.item.recent ? -1 : 1)) || String(a.item.title).localeCompare(String(b.item.title)));
    paletteCache = rows.slice(0, 60).map((r) => r.item);
    if (ctx.st.palIndex >= paletteCache.length) ctx.st.palIndex = 0;
  }
  function paletteListHtml() {
    if (!paletteCache.length) return `<div class="adv-empty">No command, tab or bookmark matches “${h(ctx.st.palQuery || '')}”.</div>`;
    return paletteCache.map((item, i) => `<div class="adv-palette-item ${i === ctx.st.palIndex ? 'sel' : ''}" data-adv-action="palette-run" data-index="${i}" role="option" aria-selected="${i === ctx.st.palIndex}"><span class="adv-kind">${h(item.kind)}</span><span class="adv-p-label">${h(item.title)}</span><span class="adv-p-sub">${h(item.sub || '')}</span></div>`).join('');
  }
  function updatePaletteList() {
    computePalette();
    const root = ui && ui.getModalRoot();
    const list = root && root.querySelector('#adv-palette-list');
    if (list) list.innerHTML = paletteListHtml();
  }
  function openPalette() {
    if (!isAdvanced()) { toast('Advanced Mode is off. Turn it on in Settings, Browsing mode.', 'warning'); return; }
    ctx.st.palQuery = ''; ctx.st.palIndex = 0;
    ui.setModal({ type: 'adv-palette', query: '', _scrollTop: 0 });
    computePalette();
    ui.renderModal();
    // Focus at once so typing starts in the palette; the short timer retries after the redraw.
    const inputNow = document.getElementById('adv-palette-input'); if (inputNow) inputNow.focus();
    refresh({ quiet: true }).catch(() => {});
    setTimeout(() => { const input = document.getElementById('adv-palette-input'); if (input && document.activeElement !== input) { input.focus(); } }, 30);
  }
  async function runPaletteIndex(i) {
    const item = paletteCache[i];
    if (!item) return;
    closeModal();
    try { await item.run(); } catch (err) { toast(`Command failed: ${err.message}`, 'error'); }
    api.advCall('commandsRecent', { id: item.id }).catch(() => {});
  }

  // ---------------------------------------------------------------------
  // Render dispatch
  // ---------------------------------------------------------------------
  function render(modal) {
    if (!modal) return '';
    if (modal.type === 'adv-palette') {
      if (!ctx.st.palQuery && !paletteCache.length) computePalette();
      return `<div class="modal-card adv-palette-card" role="dialog" aria-label="Quick Commands">
        <input id="adv-palette-input" class="adv-palette-input" type="text" spellcheck="false" autocomplete="off" placeholder="Type a command, tool, tab, bookmark, history, session..." aria-label="Search commands" value="${attr(ctx.st.palQuery || '')}" data-adv-input="palette">
        <div id="adv-palette-list" class="adv-palette-list" role="listbox">${paletteListHtml()}</div>
        <div class="adv-palette-foot"><span>↑ ↓ choose</span><span>Enter run</span><span>Esc close</span><span>Destructive commands ask first</span></div>
      </div>`;
    }
    if (modal.type === 'adv-confirm') {
      return `<div class="modal-card adv-confirm-card" role="dialog" aria-label="${attr(modal.title)}">
        <div class="modal-head"><div class="modal-icon">${icon('shield')}</div><div class="adv-head-titles"><h2>${h(modal.title)}</h2><p>Please confirm</p></div></div>
        <div class="modal-body"><p class="adv-hint" style="white-space:pre-line;font-size:12px;color:#d5e0ec">${h(modal.message)}</p></div>
        <div class="modal-foot"><span class="hint">Nothing changes until you confirm.</span><div class="adv-row"><button type="button" class="adv-btn" data-adv-action="confirm-no">Cancel</button><button type="button" class="adv-btn ${modal.danger ? 'danger' : 'primary'}" data-adv-action="confirm-yes">${h(modal.confirmLabel || 'Confirm')}</button></div></div>
      </div>`;
    }
    const tool = modal.tool && TOOL_MAP[modal.tool] ? modal.tool : (String(modal.type || '').replace(/^adv-/, '') || 'center');
    if (registry.render[tool]) {
      try { return registry.render[tool](ctx); }
      catch (err) { return frame(tool, `<div class="adv-danger-note">This panel could not be drawn: ${h(err.message)}</div>`); }
    }
    if (registry.render.center) { try { return registry.render.center(ctx); } catch (err) { return `<div class="modal-card adv-card"><div class="modal-body"><div class="adv-danger-note">${h(err.message)}</div></div></div>`; } }
    return frame(tool, empty('This tool is not available.'));
  }

  async function hibernateBackground(payload) {
    const res = await api.advCall('perfHibernateBackground', payload);
    if (!res || !res.ok) { toast((res && res.error) || 'Could not hibernate tabs.', 'error'); return res; }
    await refresh();
    return res;
  }
  ctx.call = call;
  ctx.refresh = refresh;
  ctx.openTool = openTool;
  ctx.closeModal = closeModal;
  ctx.toast = toast;
  ctx.confirmAsk = confirmAsk;
  ctx.frame = frame;
  ctx.runCommandId = runCommandId;
  ctx.runHibernateFlow = runHibernateFlow;
  ctx.h = h;
  ctx.attr = attr;
  ctx.fmtDate = fmtDate;
  ctx.fmtTime = fmtTime;
  ctx.hostOf = hostOf;
  ctx.uid = uid;
  ctx.icon = icon;
  ctx.btn = btn;
  ctx.seg = seg;
  ctx.pill = pill;
  ctx.empty = empty;
  ctx.section = section;
  ctx.note = note;
  ctx.dsAttrs = dsAttrs;
  ctx.hibernateBackground = hibernateBackground;
  ctx.CATEGORIES = CATEGORIES;
  ctx.TOOLS = TOOLS;
  ctx.TOOL_MAP = TOOL_MAP;
  ctx.COMMANDS = COMMANDS;
  ctx.COMMAND_MAP = COMMAND_MAP;
  ctx.uiConfig = uiConfig;

  // ---------------------------------------------------------------------
  // Toolbar, sidebar, MultiView bar, interface layout
  // ---------------------------------------------------------------------
  const UI_TOOL_IDS = ['advanced-button', 'bookmarks-button', 'downloads-button', 'open-pdf-button', 'torrents-button', 'private-button', 'ai-button', 'what-happened-button', 'voice-button', 'tor-button'];
  const TAB_COLOR_HEX = { blue: '#5aa9ff', green: '#52d68a', yellow: '#ffd166', red: '#ff7b7b', purple: '#b18cff', pink: '#ff8fc7', cyan: '#5fe0e6', grey: '#93a1b3', orange: '#ffa94d', teal: '#38c7b0' };
  ctx.TAB_COLOR_HEX = TAB_COLOR_HEX;

  let appliedAccent = '';
  function accentPaletteFromHex(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
    const mix = (c, to, f) => Math.round(c + (to - c) * f);
    const rgb = `${r}, ${g}, ${b}`;
    const strong = `rgb(${mix(r, 0, 0.25)}, ${mix(g, 0, 0.25)}, ${mix(b, 0, 0.25)})`;
    const light = `rgb(${mix(r, 255, 0.28)}, ${mix(g, 255, 0.28)}, ${mix(b, 255, 0.28)})`;
    const hover = `rgb(${mix(r, 255, 0.14)}, ${mix(g, 255, 0.14)}, ${mix(b, 255, 0.14)})`;
    return { rgb, soft: `rgba(${rgb}, 0.16)`, strong, light, hover };
  }

  function setAccent(hex) {
    const root = document.documentElement.style;
    if (!hex) {
      if (!appliedAccent) return;
      ['--accent-rgb', '--accent-soft', '--accent-strong', '--accent-light', '--accent-hover', '--amber', '--amber2'].forEach((k) => root.removeProperty(k));
      appliedAccent = '';
      return;
    }
    if (appliedAccent === hex) return;
    const p = accentPaletteFromHex(hex);
    if (!p) return;
    root.setProperty('--accent-rgb', p.rgb);
    root.setProperty('--accent-soft', p.soft);
    root.setProperty('--accent-strong', p.strong);
    root.setProperty('--accent-light', p.light);
    root.setProperty('--accent-hover', p.hover);
    root.setProperty('--amber', `rgb(${p.rgb})`);
    root.setProperty('--amber2', p.light);
    appliedAccent = hex;
  }

  function applyUiToDom() {
    const layout = uiConfig();
    const cfg = layout && layout.config;
    const adv = isAdvanced();
    // Advanced panels belong to Advanced Mode only. Leaving the mode (Settings, a suggestion,
    // Restore to default or Restore my Satrine) closes any open Advanced panel at once.
    const openPanel = ui && ui.getModal();
    if (!adv && openPanel && String(openPanel.type || '').indexOf('adv-') === 0) ui.closeModal();
    const toolbar = document.getElementById('toolbar');
    const menuBtn = document.getElementById('menu-button');
    if (toolbar) {
      if (adv && cfg) {
        for (const id of cfg.toolbarOrder || []) {
          const el = document.getElementById(id);
          if (el && el.parentElement === toolbar && menuBtn && el !== menuBtn) toolbar.insertBefore(el, menuBtn);
        }
      }
      for (const id of UI_TOOL_IDS) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (id === 'advanced-button') { el.hidden = !adv; continue; }
        const hide = adv && cfg && (cfg.hiddenTools || []).includes(id);
        el.style.display = hide ? 'none' : '';
      }
    }
    const ab = document.getElementById('advanced-button');
    if (ab && !ab.innerHTML.trim()) ab.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS.shield}</svg>`;
    document.body.classList.toggle('adv-spacing-compact', Boolean(adv && cfg && cfg.spacing === 'compact'));
    document.body.classList.toggle('adv-spacing-comfortable', Boolean(adv && cfg && cfg.spacing === 'comfortable'));
    document.body.classList.toggle('adv-no-bookmarks-bar', Boolean(adv && cfg && cfg.panels && cfg.panels.bookmarksBar === false));
    if (adv && cfg && cfg.accent) setAccent(cfg.accent); else setAccent('');
    renderSidebar();
    renderMultiBar();
  }

  function ensureSidebar() {
    let el = document.getElementById('adv-sidebar');
    if (el) return el;
    const ws = document.getElementById('workspace');
    if (!ws) return null;
    el = document.createElement('aside');
    el.id = 'adv-sidebar';
    el.setAttribute('aria-label', 'Vertical tabs');
    ws.insertBefore(el, ws.firstChild);
    return el;
  }
  function renderSidebar() {
    const el = document.getElementById('adv-sidebar');
    const layout = uiConfig();
    const cfg = layout && layout.config;
    const show = Boolean(isAdvanced() && cfg && cfg.panels && cfg.panels.verticalSidebar && cfg.sidebar && cfg.sidebar.enabled !== false);
    if (!show) { if (el) el.remove(); return; }
    const side = ensureSidebar();
    if (!side) return;
    side.hidden = false;
    side.classList.toggle('adv-collapsed', Boolean(ctx.st.sidebarCollapsed));
    side.style.width = ctx.st.sidebarCollapsed ? '0px' : `${(cfg.sidebar.width || 232)}px`;
    const tabs = (S && S.tabs) || [];
    const groups = (B && B.tabGroups) || [];
    const q = String(ctx.st.vTabQuery || '').toLowerCase();
    const dupKeys = new Set();
    if (S && S.bookmarks && S.bookmarks.duplicates) { /* bookmark dups, not tab dups */ }
    const seen = new Map();
    for (const t of tabs) { const k = String(t.url || '').replace(/[#?].*$/, '').replace(/\/+$/, ''); if (k && t.url) { if (seen.has(k)) { dupKeys.add(t.id); dupKeys.add(seen.get(k)); } else seen.set(k, t.id); } }
    const matches = (t) => !q || `${t.title} ${t.url}`.toLowerCase().includes(q);
    const row = (t) => {
      const color = t.tabColor && TAB_COLOR_HEX[t.tabColor] ? TAB_COLOR_HEX[t.tabColor] : '';
      return `<div class="adv-vtab ${t.active ? 'active' : ''} ${t.hibernated ? 'sleep' : ''} ${dupKeys.has(t.id) ? 'dup' : ''}" draggable="true" data-adv-action="vtab-activate" data-id="${attr(t.id)}" data-adv-drag="vtab" title="${attr(t.url || t.title)}" role="button" tabindex="0">
        ${color ? `<span class="adv-dot" style="background:${color}"></span>` : `<span class="adv-dot" style="background:${t.private ? '#b18cff' : '#4c5e72'}"></span>`}
        <span class="adv-vtab-title">${t.pinned ? '📌 ' : ''}${t.hibernated ? '💤 ' : ''}${h(t.title || t.url || 'Tab')}</span>
        ${t.containerId ? `<span class="adv-pill info" title="Container tab">C</span>` : ''}
        <button type="button" class="adv-vtab-x" data-adv-action="vtab-close" data-id="${attr(t.id)}" title="Close tab" aria-label="Close tab">×</button>
      </div>`;
    };
    const parts = [];
    const grouped = new Set();
    for (const g of groups) {
      const members = tabs.filter((t) => t.groupId === g.id && matches(t));
      if (!members.length) continue;
      for (const t of members) grouped.add(t.id);
      const collapsed = Boolean(ctx.st.vCollapsed[g.id]);
      parts.push(`<div class="adv-vgroup ${collapsed ? 'collapsed' : ''}" data-adv-action="vtab-group-toggle" data-id="${attr(g.id)}" title="Collapse or expand group"><span>${collapsed ? '▸' : '▾'}</span><span class="adv-dot" style="background:${TAB_COLOR_HEX[g.color] || '#5aa9ff'}"></span><span class="adv-vgroup-name">${h(g.name)}</span><span>${members.length}</span></div><div class="adv-vgroup-children">${members.map(row).join('')}</div>`);
    }
    const loose = tabs.filter((t) => (!t.groupId || !grouped.has(t.id)) && matches(t));
    parts.push(loose.map(row).join(''));
    side.innerHTML = `<div class="adv-side-head"><input class="adv-input adv-side-search" id="adv-vtab-search" type="text" placeholder="Search tabs" aria-label="Search tabs" value="${attr(ctx.st.vTabQuery || '')}" data-adv-input="vtab-search">${btn('+', 'vtab-new', {}, 'small icon', 'title="New tab" aria-label="New tab"')}${btn('«', 'vtab-collapse', {}, 'small icon', 'title="Collapse sidebar" aria-label="Collapse sidebar"')}</div>
      <div class="adv-side-list" id="adv-side-list">${parts.join('') || '<div class="adv-empty">No tabs match.</div>'}</div>
      <div class="adv-side-foot">${btn('Tab Command', 'open-tool', { tool: 'tabs' }, 'small')}${btn('Find duplicates', 'vtab-dups', {}, 'small')}</div>`;
    const list = side.querySelector('#adv-side-list');
    if (list) {
      list.addEventListener('dragstart', (e) => { const rowEl = e.target.closest('[data-id]'); if (rowEl) { e.dataTransfer.setData('text/plain', rowEl.dataset.id); e.dataTransfer.effectAllowed = 'move'; } });
      list.addEventListener('dragover', (e) => { if (e.target.closest('[data-id]')) e.preventDefault(); });
      list.addEventListener('drop', (e) => { const target = e.target.closest('[data-id]'); if (!target) return; e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id && id !== target.dataset.id) call('tabMove', { id, beforeId: target.dataset.id }); });
    }
  }

  function ensureMultiBar() {
    let el = document.getElementById('adv-multibar');
    if (el) return el;
    const bar = document.getElementById('bookmarks-bar');
    if (!bar || !bar.parentElement) return null;
    el = document.createElement('div');
    el.id = 'adv-multibar';
    el.setAttribute('aria-label', 'MultiView controls');
    bar.parentElement.insertBefore(el, bar.nextSibling);
    // Listeners are attached once: the bar element is reused across renders.
    el.addEventListener('dragstart', (e) => { const chip = e.target.closest('[data-index]'); if (chip) { ctx.st.mvDragged = Number(chip.dataset.index); try { e.dataTransfer.setData('text/plain', String(ctx.st.mvDragged)); e.dataTransfer.effectAllowed = 'move'; } catch (_) { /* ignore */ } } });
    el.addEventListener('dragover', (e) => { if (e.target.closest('[data-index]')) e.preventDefault(); });
    el.addEventListener('drop', (e) => {
      const chip = e.target.closest('[data-index]'); if (!chip) return; e.preventDefault();
      const from = Number(e.dataTransfer.getData('text/plain')); const to = Number(chip.dataset.index);
      if (Number.isInteger(from) && from !== to) call('multiSet', { swap: [from, to], active: true }, { quiet: true });
    });
    return el;
  }
  function renderMultiBar() {
    const el = document.getElementById('adv-multibar');
    const layout = uiConfig();
    const cfg = layout && layout.config;
    const multi = S && S.multi;
    const show = Boolean(isAdvanced() && multi && multi.active && (!cfg || !cfg.panels || cfg.panels.multiviewBar !== false));
    if (!show) { if (el) { el.hidden = true; el.innerHTML = ''; } return; }
    const bar = ensureMultiBar();
    if (!bar) return;
    bar.hidden = false;
    const tabs = (S && S.tabs) || [];
    const count = multi.layout === '4' ? 4 : (multi.layout === '3' ? 3 : 2);
    const chips = [];
    for (let i = 0; i < count; i += 1) {
      const t = tabs.find((x) => x.id === multi.panes[i]);
      chips.push(`<span class="adv-pane-chip ${t ? 'on' : 'empty'} ${multi.focusIndex === i ? 'active' : ''}" draggable="true" data-adv-action="mv-focus" data-index="${i}" data-adv-drag="pane" title="Pane ${i + 1}. Drag onto another pane to swap."><b>${i + 1}</b><span>${t ? h(t.title || t.url) : 'Empty'}</span></span>`);
    }
    bar.innerHTML = `<strong>MultiView</strong>
      <select class="adv-select" data-adv-change="multi-layout-quick" aria-label="MultiView layout">
        <option value="2v"${multi.layout === '2v' ? ' selected' : ''}>2 side by side</option><option value="2h"${multi.layout === '2h' ? ' selected' : ''}>2 top and bottom</option><option value="3"${multi.layout === '3' ? ' selected' : ''}>3 panes</option><option value="4"${multi.layout === '4' ? ' selected' : ''}>4 panes</option>
      </select>
      ${chips.join('')}
      <span class="adv-spacer"></span>
      <label class="adv-check"><input type="checkbox" data-adv-change="multi-sync-toggle" ${multi.syncScroll ? 'checked' : ''}> Sync scroll</label>
      ${btn('−', 'mv-ratio', { axis: 0, dir: -1 }, 'small icon', 'title="Make left / top panes smaller"')}${btn('+', 'mv-ratio', { axis: 0, dir: 1 }, 'small icon', 'title="Make left / top panes larger"')}
      ${btn('−', 'mv-ratio', { axis: 1, dir: -1 }, 'small icon', 'title="Make second split smaller"')}${btn('+', 'mv-ratio', { axis: 1, dir: 1 }, 'small icon', 'title="Make second split larger"')}
      ${btn('Controls', 'open-tool', { tool: 'multiview' }, 'small')}${btn('Exit', 'mv-exit', {}, 'small danger')}`;
  }
  function renderChrome() { applyUiToDom(); renderSidebar(); }

  async function toggleVerticalTabs() {
    const layout = uiConfig();
    if (!layout) return;
    const cfg = JSON.parse(JSON.stringify(layout.config));
    cfg.panels.verticalSidebar = !cfg.panels.verticalSidebar;
    if (cfg.panels.verticalSidebar) ctx.st.sidebarCollapsed = false;
    await call('uiSave', { config: cfg });
    toast(cfg.panels.verticalSidebar ? 'Vertical tabs on.' : 'Vertical tabs off.', 'info');
  }
  ctx.toggleVerticalTabs = toggleVerticalTabs;

  // ---------------------------------------------------------------------
  // Actions / changes / inputs
  // ---------------------------------------------------------------------
  const coreActions = {
    'close-modal': () => { closeModal(); },
    'open-tool': (ds) => { openTool(ds.tool || 'center'); },
    'open-palette': () => { openPalette(); },
    'confirm-no': () => { closeModal(); },
    'confirm-yes': async () => { const m = ui.getModal(); const fn = m && m.onYes; closeModal(); if (typeof fn === 'function') { try { await fn(); } catch (err) { toast(`Action failed: ${err.message}`, 'error'); } } },
    'palette-run': (ds) => { runPaletteIndex(Number(ds.index) || 0); },
    'vtab-activate': async (ds) => { api.activateTab(ds.id); },
    'vtab-close': (ds, el, ev) => { ev.stopPropagation(); api.closeTab(ds.id); },
    'vtab-new': () => { api.createTab({ active: true }); },
    'vtab-collapse': () => { ctx.st.sidebarCollapsed = !ctx.st.sidebarCollapsed; renderSidebar(); setTimeout(() => window.dispatchEvent(new Event('resize')), 30); },
    'vtab-group-toggle': (ds) => { ctx.st.vCollapsed[ds.id] = !ctx.st.vCollapsed[ds.id]; renderSidebar(); },
    'vtab-dups': () => { openTool('tabs'); },
    'mv-focus': (ds) => { call('multiSet', { focusIndex: Number(ds.index) || 0, active: true }); },
    'mv-ratio': (ds) => { const m = S && S.multi; if (!m) return; const ratios = (m.ratios || [0.5, 0.5]).slice(); const axis = Number(ds.axis) || 0; ratios[axis] = Math.max(0.15, Math.min(0.85, Math.round((ratios[axis] + (Number(ds.dir) || 0) * 0.05) * 100) / 100)); call('multiSet', { ratios, active: true }); },
    'mv-exit': () => { call('multiSet', { active: false }); },
  };
  const coreChanges = {
    'multi-layout-quick': (value) => { call('multiSet', { layout: value, active: true }); },
    'multi-sync-toggle': (value, ds, el) => { call('multiSet', { syncScroll: el.checked, active: true }); },
  };
  const coreInputs = {
    'palette': (value) => { ctx.st.palQuery = value; ctx.st.palIndex = 0; updatePaletteList(); },
    'vtab-search': (value) => { ctx.st.vTabQuery = value; renderSidebar(); const input = document.getElementById('adv-vtab-search'); if (input) { input.focus(); try { input.setSelectionRange(value.length, value.length); } catch (_) { /* ignore */ } } },
  };

  function findHandler(map, name) { return map[name] || (registry.actions && registry.actions[name]); }
  async function onActionClick(event) {
    let el = event.target.closest && event.target.closest('[data-adv-action]');
    const pressed = pressedAction;
    pressedAction = null;
    if (!el && pressed && pressed.el && pressed.el.dataset && Date.now() - pressed.at < 1500) {
      // A background update replaced the button between the press and the click. If the press and
      // the click are at the same spot, count the click as a press on the same button.
      const dx = Math.abs((Number(event.clientX) || 0) - pressed.x);
      const dy = Math.abs((Number(event.clientY) || 0) - pressed.y);
      if (dx <= 8 && dy <= 8) el = pressed.el;
    }
    if (!el) return;
    const action = el.dataset.advAction;
    if (el.disabled) return;
    const ds = {};
    for (const [k, v] of Object.entries(el.dataset)) {
      if (k === 'advAction' || k === 'advDrag') continue;
      if (k.indexOf('adv') === 0 && k.length > 3) { const key = k[3].toLowerCase() + k.slice(4); ds[key] = v; }
    }
    // Plain data-x attributes are also exposed without the adv prefix (data-index, data-id, data-tool...).
    for (const [k, v] of Object.entries(el.dataset)) { if (!(k in ds) && k.indexOf('adv') !== 0) ds[k] = v; }
    const handler = coreActions[action] || (registry.actions && registry.actions[action]);
    if (!handler) return;
    event.preventDefault();
    try { await handler(ds, el, event); } catch (err) { toast(`Action failed: ${err.message}`, 'error'); }
  }
  async function onChange(event) {
    const el = event.target.closest && event.target.closest('[data-adv-change]');
    if (!el) return;
    const name = el.dataset.advChange;
    const handler = coreChanges[name] || (registry.changes && registry.changes[name]);
    if (!handler) return;
    const value = el.type === 'checkbox' ? el.checked : el.value;
    try { await handler(value, el.dataset, el, event); } catch (err) { toast(`Change failed: ${err.message}`, 'error'); }
  }
  function onInput(event) {
    const el = event.target.closest && event.target.closest('[data-adv-input]');
    if (!el) return;
    const name = el.dataset.advInput;
    const handler = coreInputs[name] || (registry.inputs && registry.inputs[name]);
    if (!handler) return;
    try { handler(el.value, el.dataset, el, event); } catch (err) { /* ignore typing errors */ }
    // Some input handlers rebuild their panel. Put the caret back so typing continues smoothly.
    const again = document.querySelector(`[data-adv-input="${name}"]`);
    if (again && again !== el) {
      again.focus();
      try { if (typeof again.setSelectionRange === 'function' && typeof again.value === 'string') again.setSelectionRange(again.value.length, again.value.length); } catch (_) { /* ignore */ }
    }
  }

  function chordFromEvent(e) {
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    let key = String(e.key || '');
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(key)) return '';
    if (key === ' ') key = 'Space';
    else if (key.length === 1) key = key.toUpperCase();
    else if (key.indexOf('Arrow') === 0) key = key.slice(5);
    // Accept only the keys the main process accepts in cleanChord, so a saved shortcut is never dropped.
    if (!/^([A-Z0-9]|F[1-9]|F1[0-2]|Space|Left|Right|Up|Down|Home|End|PageUp|PageDown)$/.test(key)) return '';
    if (!mods.length) return '';
    return [...mods, key].join('+');
  }

  function onKeydown(event) {
    const m = ui && ui.getModal();
    // Recording a new shortcut in Interface Architect.
    if (recordingChord && registry.actions && registry.actions['ui-chord-captured']) {
      event.preventDefault(); event.stopPropagation();
      if (event.key === 'Escape') { recordingChord = null; toast('Shortcut recording cancelled.', 'info'); ui.renderModal(); return; }
      const chord = chordFromEvent(event);
      if (!chord) return;
      const target = recordingChord; recordingChord = null;
      registry.actions['ui-chord-captured'](chord, target, {});
      return;
    }
    if (m && m.type === 'adv-palette') {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeModal(); return; }
      if (event.key === 'ArrowDown') { event.preventDefault(); event.stopPropagation(); ctx.st.palIndex = Math.min(paletteCache.length - 1, ctx.st.palIndex + 1); updatePaletteList(); const sel = document.querySelector('.adv-palette-item.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' }); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); event.stopPropagation(); ctx.st.palIndex = Math.max(0, ctx.st.palIndex - 1); updatePaletteList(); const sel = document.querySelector('.adv-palette-item.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' }); return; }
      if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); runPaletteIndex(ctx.st.palIndex); return; }
      return;
    }
    if (!isAdvanced()) return;
    // Media keyboard shortcuts: Ctrl+Alt+Space play/pause, Ctrl+Alt+Left/Right 15 seconds, Ctrl+Alt+M mute.
    if (event.ctrlKey && event.altKey && !event.shiftKey && !(m && String(m.type || '').indexOf('adv-') === 0)) {
      const mkey = String(event.key || '').toLowerCase();
      const mediaAction = mkey === ' ' ? { action: 'toggle' } : (mkey === 'arrowleft' ? { action: 'seek-by', value: -15 } : (mkey === 'arrowright' ? { action: 'seek-by', value: 15 } : (mkey === 'm' ? { action: 'mute' } : null)));
      if (mediaAction) {
        event.preventDefault(); event.stopPropagation();
        const mt = ui.activeTab();
        if (mt) call('mediaCmd', { tabId: mt.id, action: mediaAction.action, value: mediaAction.value }, { quiet: true }).then((res) => { if (res && !res.ok) toast(res.error || 'No media element answered in this tab.', 'info'); });
        return;
      }
    }
    if (m && String(m.type || '').indexOf('adv-') === 0 && event.key === 'Escape' && !recordingChord) {
      // Let the renderer close a normal adv tool modal with Escape as usual; the palette is handled above.
      return;
    }
    // User-configured Advanced shortcuts.
    const layout = uiConfig();
    const cfg = layout && layout.config;
    if (!cfg || !cfg.shortcuts) return;
    if (m && (m.type === 'passwords' || m.type === 'forgot' || m.type === 'first-run')) return;
    const chord = chordFromEvent(event);
    if (!chord) return;
    for (const [actionId, saved] of Object.entries(cfg.shortcuts)) {
      if (!saved || saved !== chord) continue;
      event.preventDefault(); event.stopPropagation();
      runShortcutAction(actionId);
      return;
    }
  }
  async function runShortcutAction(actionId) {
    const map = { 'open-advanced': () => openTool('center'), 'open-palette': () => openPalette(), 'open-site-control': () => openTool('sites'), 'open-trackers': () => openTool('trackers'), 'open-tabs': () => openTool('tabs'), 'open-bookmarks-intel': () => openTool('bookmarks'), 'open-cookies': () => openTool('cookies'), 'open-extensions-adv': () => openTool('extensions'), 'open-interface': () => openTool('interface'), 'open-performance': () => openTool('performance'), 'open-containers': () => openTool('containers'), 'open-display': () => openTool('display'), 'open-multiview': () => openTool('multiview'), 'open-session-vault': () => openTool('sessions'), 'open-media': () => openTool('media'), 'open-connection': () => openTool('connection'), 'toggle-vertical-tabs': () => toggleVerticalTabs(), 'hibernate-background': () => runHibernateFlow() };
    if (map[actionId]) { try { await map[actionId](); } catch (_) { /* ignore */ } }
  }
  ctx.runShortcutAction = runShortcutAction;

  // Mouse gestures: hold the right mouse button, drag, then release. The browser interface
  // (window mouse events below) and web pages (right-button drags forwarded by the tab preload
  // through main as an "adv-gesture" command) use the same start and end handlers.
  let gesture = null;
  function onGestureStart(x, y) {
    if (!isAdvanced()) return;
    const layout = uiConfig(); const cfg = layout && layout.config;
    if (!cfg || !cfg.gesturesEnabled || !cfg.gestures || !Object.keys(cfg.gestures).length) return;
    const m = ui.getModal();
    if (m && String(m.type || '').indexOf('adv-') === 0) return;
    gesture = { x: Number(x) || 0, y: Number(y) || 0, at: Date.now() };
  }
  function onGestureEnd(x, y) {
    if (!gesture) return false;
    const g = gesture; gesture = null;
    if (Date.now() - g.at > 30000) return false; // an end without its start (tab changed mid-drag) is ignored
    const dx = (Number(x) || 0) - g.x; const dy = (Number(y) || 0) - g.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 70) return false;
    const layout = uiConfig(); const cfg = layout && layout.config;
    if (!cfg || !cfg.gesturesEnabled) return false;
    let dir;
    if (Math.abs(dx) > Math.abs(dy) * 1.6) dir = dx < 0 ? 'left' : 'right';
    else if (Math.abs(dy) > Math.abs(dx) * 1.6) dir = dy < 0 ? 'up' : 'down';
    else if (dx > 0 && dy > 0) dir = 'down-right';
    else if (dx < 0 && dy > 0) dir = 'down-left';
    else return false;
    const action = cfg.gestures[dir];
    if (!action) return false;
    runGestureAction(action);
    return true;
  }
  function onMouseDown(event) {
    if (event.button !== 2 || !isAdvanced()) return;
    onGestureStart(event.clientX, event.clientY);
  }
  function onMouseUp(event) {
    if (event.button !== 2 || !gesture) return;
    if (onGestureEnd(event.clientX, event.clientY)) event.preventDefault();
  }
  function runGestureAction(action) {
    const tab = ui.activeTab();
    const map = {
      back: () => api.tabAction('back'), forward: () => api.tabAction('forward'), reload: () => api.tabAction('reload'),
      'new-tab': () => api.createTab({ active: true }), 'close-tab': () => { if (tab) api.closeTab(tab.id); },
      'duplicate-tab': () => { if (tab) api.tabAction('duplicate', tab.id); },
      'copy-url': () => { if (tab && tab.url) { api.copyText(tab.url); toast('Page address copied.', 'success'); } },
      'scroll-top': () => { call('pageScroll', { to: 'top' }, { quiet: true }); },
      'scroll-bottom': () => { call('pageScroll', { to: 'bottom' }, { quiet: true }); },
    };
    if (map[action]) { try { map[action](); } catch (_) { /* ignore */ } }
  }

  // ---------------------------------------------------------------------
  // Public events
  // ---------------------------------------------------------------------
  function onCommand(payload) {
    if (!payload || !payload.command) return false;
    if (payload.command === 'open-advanced') {
      if (!isAdvanced()) { toast('Advanced Mode is off. Turn it on in Settings, Browsing mode.', 'info'); ui.openModal('settings'); return true; }
      openTool(payload.tool || 'center');
      return true;
    }
    if (payload.command === 'open-adv-palette') { openPalette(); return true; }
    if (payload.command === 'adv-gesture') {
      if (payload.phase === 'start') onGestureStart(payload.x, payload.y);
      else if (payload.phase === 'end') onGestureEnd(payload.x, payload.y);
      else gesture = null;
      return true;
    }
    if (payload.command === 'adv-event') {
      if (payload.section === 'consent' && payload.tabId) { /* reserved */ }
      scheduleRefresh();
      return true;
    }
    return false;
  }
  function onBrowserState(state) {
    B = state;
    const tabs = state.tabs || [];
    const key = tabs.map((t) => `${t.id}|${t.title}|${t.url}|${t.active ? 1 : 0}|${t.groupId || ''}|${t.pinned ? 1 : 0}|${t.hibernated ? 1 : 0}`).join('\n');
    if (key !== lastTabsKey) {
      lastTabsKey = key;
      if (isAdvanced()) {
        renderSidebar();
        // Keep an open Advanced panel in step with tab title, group and hibernation changes, unless the user is typing.
        const m = ui && ui.getModal();
        const ae = document.activeElement;
        const typing = ae && ae.closest && ae.closest('#modal-root, #adv-sidebar') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
        if (m && String(m.type || '').indexOf('adv-') === 0 && !typing) scheduleRefresh();
      }
    }
    if (chromeQueued) return;
    chromeQueued = true;
    requestAnimationFrame(() => { chromeQueued = false; if (isAdvanced() && !document.getElementById('adv-sidebar')) renderSidebar(); });
  }

  function attach(uiBridge) {
    ui = uiBridge; api = ui.api;
    if (!ctx.st.palQuery) ctx.st.palQuery = '';
    if (typeof ctx.st.palIndex !== 'number') ctx.st.palIndex = 0;
    document.addEventListener('click', onActionClick);
    document.addEventListener('mousedown', onPointerDown, true);
    document.addEventListener('mouseup', onPointerUp, true);
    const ab = document.getElementById('advanced-button');
    if (ab) ab.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); openTool('center'); });
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    for (const evt of ['mouseover', 'mouseout', 'focusin', 'focusout']) {
      document.addEventListener(evt, (event) => {
        const target = event.target;
        if (target && target.closest && target.closest('#modal-root .adv-tabs, #adv-tab-help')) setTimeout(updateTabHelp, 0);
      });
    }
    window.addEventListener('keydown', onKeydown, true);
    window.addEventListener('mousedown', onMouseDown, true);
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('contextmenu', (e) => { if (gesture && isAdvanced()) e.preventDefault(); }, true);
    window.addEventListener('resize', () => { if (isAdvanced()) renderMultiBar(); });
    try {
      const obs = new MutationObserver(() => applyUiToDom());
      obs.observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
    } catch (_) { /* ignore */ }
    if (api && typeof api.onCommand === 'function') { /* renderer forwards commands to onCommand directly */ }
    setTimeout(() => { refresh().catch(() => {}); }, 120);
    window.addEventListener('focus', () => { if (isAdvanced()) scheduleRefresh(); });
  }

  // Let the panel modules (advanced-r1.js, advanced-r2.js, advanced-r3.js) receive their context.
  for (const fn of registry.init || []) { try { fn(ctx); } catch (err) { /* one panel must not stop the others */ } }
  (registry.drags || []).forEach((fn) => { try { fn(ctx); } catch (err) { /* ignore */ } });

  window.SatrineAdvanced = {
    attach, render, onCommand, onBrowserState,
    openTool, openPalette, refresh: () => refresh(),
    setRecordingChord: (value) => { recordingChord = value; },
    // Short list of the 15 Advanced Mode tools for Settings > Satrine Features.
    featureList: () => TOOLS.map((t) => ({
      id: t.id, no: t.no, title: t.title, desc: t.desc, release: t.r,
      category: (CATEGORIES.find((c) => c.id === t.cat) || {}).label || '',
    })),
  };
})();
