(() => {
  'use strict';

  const api = window.satrine;
  const { normalizeAccent, paletteFor, logoFilterFor, logoOriginalFor } = window.SatrineThemeColor;
  const VT = window.SatrineVaultTools || { CATEGORIES: ['General'], normalizeCategory: (v) => v || 'General', suggestCategory: () => 'General', passwordStrength: () => ({ weak: false, label: '', reasons: [] }), reuseInfo: () => ({ reused: false, others: 0 }), auditEntries: () => ({ byId: new Map(), summary: { total: 0, weak: 0, reusedEntries: 0, reusedPasswords: 0 } }), matchesSearch: () => true };
  const $ = (id) => document.getElementById(id);
  const els = {
    tabs: $('tabs'), newTabButton: $('new-tab-button'), backButton: $('back-button'),
    forwardButton: $('forward-button'), reloadButton: $('reload-button'), homeButton: $('home-button'),
    addressForm: $('address-form'), addressInput: $('address-input'), siteIcon: $('site-icon'),
    starButton: $('star-button'), privatePill: $('private-pill'), torButton: $('tor-button'),
    torLabel: $('tor-label'), bookmarksButton: $('bookmarks-button'), downloadsButton: $('downloads-button'),
    openPdfButton: $('open-pdf-button'), torrentsButton: $('torrents-button'), privateButton: $('private-button'), aiButton: $('ai-button'), menuButton: $('menu-button'),
    bookmarksBar: $('bookmarks-bar'), defaultBanner: $('default-banner'), updateBanner: $('update-banner'), googleSignInBanner: $('google-signin-banner'), findBar: $('find-bar'), findIcon: $('find-icon'),
    findInput: $('find-input'), findCount: $('find-count'), findPrev: $('find-prev'),
    findNext: $('find-next'), findClose: $('find-close'), pageSlot: $('page-slot'), sideDivider: $('side-divider'),
    modalRoot: $('modal-root'), aiPanel: $('ai-panel'), aiContext: $('ai-context'),
    aiMessages: $('ai-messages'), aiInput: $('ai-input'), aiSend: $('ai-send'), aiClose: $('ai-close'),
    toast: $('toast'), easyBar: $('easy-bar'), assistBanner: $('assist-banner'),
    assistBannerIcon: $('assist-banner-icon'), assistBannerTitle: $('assist-banner-title'),
    assistPreview: $('assist-preview'), aiSimpleToggle: $('ai-simple-toggle'), aiSimplePick: $('ai-simple-pick'),
    whatHappenedButton: $('what-happened-button'), voiceButton: $('voice-button'),
    voiceIndicator: $('voice-indicator'), voiceIndicatorText: $('voice-indicator-text'), voiceStop: $('voice-stop'),
    experienceBanner: $('experience-banner'), reminderBanner: $('reminder-banner'),
  };

  els.tabSearch = $('tab-search');
  els.tabSearchButton = $('tab-search-button');
  els.sessionRestoreBanner = $('session-restore-banner');

  let state = null;
  let modal = null;
  let modalReturnFocus = null;
  let aiOpen = false;
  let aiMessages = [];
  let aiBusy = false;
  let addressDirty = false;
  let lastActiveId = null;
  let toastTimer = null;
  let defaultPromptDismissed = false;
  let updatePromptDismissedVersion = '';
  let updatePromptError = '';
  let updatePromptBusy = false;
  let updateBannerKey = '';
  let googleSignInBannerKey = '';
  let lastSessionBannerKey = '';
  let lastSessionPromptDismissed = false;
  let tabSearchOpen = false;
  let tabSearchQuery = '';
  let tabSearchIndex = 0;
  let updateBannerPercent = -1;
  const UPDATE_TOAST_NORMAL = 'Update downloaded and checked. You can install it now.';
  const UPDATE_TOAST_PORTABLE = 'Update downloaded and checked. Automatic install is not available in portable mode. Open the updates folder to find the downloaded file.';
  let importState = freshImportState();
  let vaultStatus = null;
  let vaultEntries = null;
  let vaultLoadError = null;
  let vaultError = '';
  let vaultEditingId = null;
  let vaultDraft = { host: '', site: '', user: '', pass: '', category: 'General', totp: '' };
  // The remove-one-time-code tick also survives a redraw of the Edit login form (for example when
  // the Windows Hello check finishes and redraws the vault dialog).
  let vaultTotpRemove = false;
  // Clearing the add-login draft also clears the form password check that belongs to it.
  const resetVaultDraft = () => { vaultDraft = { host: '', site: '', user: '', pass: '', category: 'General', totp: '' }; vaultTotpRemove = false; resetPasswordFormCheck(); resetVaultBackupDraft(); };
  // Keep the add-login draft in step with what the user types, so a redraw never loses it and a save clears it.
  const syncVaultDraftField = (target) => {
    if (!target) return;
    if (target.id === 'vault-backup-pass') { vaultBackupDraft.pass = target.value; return; }
    if (target.id === 'vault-backup-confirm') { vaultBackupDraft.confirm = target.value; return; }
    if (target.id === 'pw-totp-remove') { vaultTotpRemove = Boolean(target.checked); return; }
    if (vaultEditingId) return;
    if (target.id === 'pw-host') vaultDraft.host = target.value;
    else if (target.id === 'pw-site') vaultDraft.site = target.value;
    else if (target.id === 'pw-user') vaultDraft.user = target.value;
    else if (target.id === 'pw-pass') vaultDraft.pass = target.value;
    else if (target.id === 'pw-category') vaultDraft.category = VT.normalizeCategory(target.value);
    else if (target.id === 'pw-totp') vaultDraft.totp = target.value;
  };
  let vaultRevealed = new Set();
  let vaultTotpCodes = {};
  let vaultTotpTimer = null;
  let vaultTotpSetup = null;
  let vaultManage = null;
  // Typed values of the Password Vault backup and restore forms. They stay in place when a
  // background status update redraws the dialog, and they are cleared when the form closes.
  let vaultBackupDraft = { pass: '', confirm: '' };
  const resetVaultBackupDraft = () => { vaultBackupDraft = { pass: '', confirm: '' }; };
  let vaultResetConfirm = false;
  let vaultImport = null;
  let extensionEntries = null;
  let extensionError = null;
  let extensionBusy = false;
  let themeBusy = false;
  // Live color-wheel preview: the chosen color shows at once, and it is saved after a short pause
  // so a new tab or a tab switch never falls back to the previously saved accent.
  let accentPreview = null;
  let accentSaveTimer = null;
  let accentPicking = false;
  let liveAccentSent = null;
  // Satrine Companion state (My Notes, reminders, Permission Guardian, privacy, site check, translate, read aloud).
  let notesState = { items: [], loading: false, editingId: null, title: '', body: '', url: '', pageTitle: '', query: '', error: '', busy: false };
  let remindersState = { items: [], loading: false, text: '', site: '', when: '', error: '', busy: false };
  let permState = { rules: [], requests: [], loading: false, busy: false, error: '' };
  let privacyState = { overview: null, loading: false, busy: false, error: '' };
  let siteState = { report: null, loading: false, error: '' };
  let translateState = { text: '', title: '', url: '', lang: 'es', result: '', provider: '', showOriginal: false, busy: false, error: '', loading: false, confirm: false };
  let explainState = { text: '', result: '', provider: '', loading: false, busy: false, error: '', code: '', fallback: false, simpler: false, seq: 0 };
  let readState = { title: '', text: '', chunks: [], index: 0, status: 'idle', rate: 1, voice: '', voices: [], error: '', loading: false, truncated: false };
  let lessonOpen = null;
  let familyState = { name: '', kind: 'Email', url: '', error: '', busy: false };
  // Quick Shortcuts: provider choices for My Email / My Bank and the user's own shortcuts.
  let quickState = { error: '', editing: null, busy: false, name: '', url: '' };
  let quickCatalog = null;
  let quickPollTimer = null;
  let reminderBanner = null;
  let vaultSearch = '';
  let vaultCategory = 'All';
  let vaultWarnFilter = '';
  let vaultHello = null;
  let vaultHelloBusy = false;
  let vaultHelloError = '';
  let vaultBackupBusy = false;
  let forgotInput = '';
  let forgotState = null;
  let rescueState = null;
  let rescueLoading = false;
  let rememberState = null;
  let rememberLoading = false;
  let assistInfo = null;
  let assistLoading = false;
  let assistError = '';
  let assistDraft = { helperName: '', permissions: { screenShare: true, setupHelp: true, troubleshooting: true } };
  let assistFrameData = null;
  let firstRunDraft = null;
  let firstRunAutoOpened = false;
  let voiceListening = false;
  let vaultBreach = null;
  let vaultBreachConfirm = false;
  let vaultBreachBusy = false;
  // Single-password check in the Add/Edit login form: weak, reused and known data breaches.
  // state is idle, checking, done or error for pwFormCheck.value (the password the answer is for).
  let pwFormCheck = { value: '', state: 'idle', count: 0, error: '' };
  let pwFormCheckTimer = null;
  let pwFormCheckSeq = 0;
  let downloadsFilter = 'All';
  let bookmarkEditId = null;
  let bookmarkNotice = '';
  // Bookmarks that do not fit in the bookmarks bar; the "More bookmarks" arrow lists them.
  let bookmarkOverflowItems = [];
  const bookmarkLetterIconCache = new Map();
  const bookmarkFaviconPngCache = new Map();
  let scamState = { input: '', result: null, error: '', busy: false, aiConfirm: false, aiPrompt: '' };
  let whereState = { query: '', when: 'all', result: null, busy: false, error: '' };
  let readerState = { title: '', url: '', blocks: [], scale: 1, error: '' };
  let printableGuides = null;
  let printableBusy = false;
  let lastVoiceTranscript = '';
  let rescueConfirm = '';
  let restoreDefaultsConfirm = false;
  let voiceError = '';
  const find = { open: false, query: '', matches: 0, active: 0 };

  const AI_PRESETS = {
    summarize: 'Summarize this page in a few short bullet points.',
    keypoints: 'List the key points on this page as a short, clear list.',
    explain: 'Explain the selected text on this page. If nothing is selected, explain the main idea of the page.',
  };

  // Built-in themes plus free open-source palettes (all MIT). Credits and sources are in README.md.
  const THEMES = [
    { id: 'system', name: 'Match Windows', desc: 'Follows the Windows light or dark setting automatically.', credit: 'Satrine built-in', license: '', preview: { bg: '#111820', panel: '#1B2733', line: '#33475b', accent: '#55b6ee', accent2: '#8fd0f5' } },
    { id: 'space', name: 'Satrine Dark', desc: 'Deep navy and Satrine blue, easy on the eyes day and night.', credit: 'Satrine built-in', license: '', preview: { bg: '#111820', panel: '#1B2733', line: '#33475b', accent: '#55b6ee', accent2: '#8fd0f5' } },
    { id: 'midnight', name: 'Midnight Blue', desc: 'Dark navy night sky with cool blue accents.', credit: 'Satrine built-in', license: '', preview: { bg: '#040b16', panel: '#0b1a2e', line: '#284a70', accent: '#63b8ff', accent2: '#9bd4ff' } },
    { id: 'amethyst', name: 'Amethyst', desc: 'Deep purple with soft lavender highlights.', credit: 'Satrine built-in', license: '', preview: { bg: '#090614', panel: '#120d26', line: '#3c2d68', accent: '#c3a5ff', accent2: '#dcc9ff' } },
    { id: 'contrast', name: 'High Contrast', desc: 'Pure black and white with bright yellow focus.', credit: 'Satrine built-in', license: '', preview: { bg: '#000000', panel: '#0b0b0b', line: '#777777', accent: '#ffd400', accent2: '#ffe45c' } },
    { id: 'nord', name: 'Nord', desc: 'Arctic, north-bluish palette with cool frost accents.', credit: 'Nord by Arctic Ice Studio / Sven Greb', license: 'MIT', preview: { bg: '#2e3440', panel: '#3b4252', line: '#4c566a', accent: '#88c0d0', accent2: '#8fbcbb' } },
    { id: 'dracula', name: 'Dracula', desc: 'Gothic dark palette with purple and pink accents.', credit: 'Dracula by Zeno Rocha and contributors', license: 'MIT', preview: { bg: '#282a36', panel: '#21222c', line: '#44475a', accent: '#bd93f9', accent2: '#ff79c6' } },
    { id: 'gruvbox', name: 'Gruvbox Dark', desc: 'Warm retro groove colors on a dark background.', credit: 'Gruvbox by Pavel Pertsev (morhetz)', license: 'MIT', preview: { bg: '#282828', panel: '#32302f', line: '#504945', accent: '#fabd2f', accent2: '#fe8019' } },
    { id: 'catppuccin-mocha', name: 'Catppuccin Mocha', desc: 'Soothing pastel colors on a deep mocha base.', credit: 'Catppuccin by Catppuccin Org', license: 'MIT', preview: { bg: '#1e1e2e', panel: '#181825', line: '#313244', accent: '#cba6f7', accent2: '#89b4fa' } },
    { id: 'rose-pine', name: 'Rosé Pine', desc: 'All natural pine, faux fur and a bit of soho vibes.', credit: 'Rosé Pine by Rosé Pine', license: 'MIT', preview: { bg: '#191724', panel: '#1f1d2e', line: '#403d52', accent: '#ebbcba', accent2: '#f6c177' } },
    { id: 'tokyo-night', name: 'Tokyo Night', desc: 'Deep indigo night palette with neon blue and purple.', credit: 'Tokyo Night by Enkia', license: 'MIT', preview: { bg: '#1a1b26', panel: '#16161e', line: '#292e42', accent: '#7aa2f7', accent2: '#bb9af7' } },
    { id: 'solarized-dark', name: 'Solarized Dark', desc: 'Precision-tuned dark colors made for low eye strain.', credit: 'Solarized by Ethan Schoonover', license: 'MIT', preview: { bg: '#002b36', panel: '#073642', line: '#17505f', accent: '#2aa198', accent2: '#268bd2' } },
    { id: 'warm', name: 'Warm Amber', desc: 'Warm brown and amber tones that are gentle on the eyes in the evening.', credit: 'Satrine built-in', license: '', preview: { bg: '#1b1410', panel: '#271c14', line: '#54402f', accent: '#ffb86b', accent2: '#ffd9ad' } },
    { id: 'light', name: 'Satrine Light', desc: 'Soft white pages with deep navy text and Satrine blue accents.', credit: 'Satrine built-in', license: '', preview: { bg: '#f8fafc', panel: '#ffffff', line: '#d5dfe8', accent: '#318bcb', accent2: '#2679b3' } },
  ];

  // -------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------
  function icon(name, cls = '') {
    return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }
  const THEME_SWATCHES = ['#55b6ee', '#318bcb', '#6bb8e8', '#102a43', '#ff6b6b', '#ff8f4d', '#ffd400', '#8bd450', '#2dd4bf', '#5b8cff', '#a78bfa', '#e879f9'];
  // Tab group colors: key, color, plain name. The keys match main.js so the group looks the same after a restart.
  const TAB_GROUP_COLORS = [
    ['blue', '#318bcb', 'Blue'], ['green', '#3fa66a', 'Green'], ['yellow', '#d9a13b', 'Yellow'], ['red', '#d9534f', 'Red'],
    ['purple', '#8e6fd8', 'Purple'], ['pink', '#d668a8', 'Pink'], ['cyan', '#38a8b8', 'Cyan'], ['grey', '#7b8794', 'Grey'],
  ];
  function tabGroupColorHex(key) {
    const hit = TAB_GROUP_COLORS.find((color) => color[0] === key);
    return (hit && hit[1]) || '#318bcb';
  }

  // "system" (Match Windows) follows the Windows light or dark setting.
  function resolveThemeId(theme) {
    const id = theme || 'space';
    if (id !== 'system') return id;
    try {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'space';
    } catch (_) {
      return 'space';
    }
  }

  function themeInfo() {
    const s = (state && state.settings) || {};
    const themeSetting = s.theme || 'space';
    const themeId = resolveThemeId(themeSetting);
    const custom = normalizeAccent(accentPreview || s.themeAccent);
    const palette = paletteFor(themeId, custom);
    const infoTheme = state && state.info && state.info.theme;
    return {
      themeId,
      themeSetting,
      custom,
      palette,
      backgroundUrl: (infoTheme && infoTheme.backgroundUrl) || '',
      backgroundName: (infoTheme && infoTheme.backgroundName) || '',
    };
  }

  // Set the accent variables that tabs, dialogs, buttons, the Satrine AI panel and the title bar brand read. The title bar logo is tinted by the same theme filter as the built-in page emblems, except on the default Satrine Dark theme with no custom accent, where the original Satrine artwork shows (body.logo-original).
  // Preset themes keep their own CSS for panels; custom colors override the theme's accent.
  // Tint the title bar Satrine mark with the active theme or custom accent colors.
  // The table values map the artwork brightness onto the theme palette, like the built-in page emblems.
  function paintLogoTint(palette) {
    try {
      const filter = document.getElementById('satrine-logo-tint');
      if (!filter) return;
      const highContrast = Boolean(state && state.settings && state.settings.highContrast);
      const tint = logoFilterFor(palette, highContrast);
      if (!tint) return;
      for (const [tag, value] of [['feFuncR', tint.r], ['feFuncG', tint.g], ['feFuncB', tint.b]]) {
        const node = filter.querySelector(tag);
        if (node && typeof value === 'string') node.setAttribute('tableValues', value);
      }
    } catch (_) { /* never break the browser UI */ }
  }

  function paintAccent(palette, custom) {
    const root = document.documentElement.style;
    root.setProperty('--accent-rgb', palette.rgb);
    root.setProperty('--accent-soft', palette.soft);
    root.setProperty('--accent-strong', palette.strong);
    root.setProperty('--accent-light', palette.light);
    root.setProperty('--accent-hover', palette.hover);
    root.setProperty('--logo-light', palette.logoLight);
    root.setProperty('--logo-mid', palette.logoMid);
    root.setProperty('--logo-dark', palette.logoDark);
    root.setProperty('--logo-ring', palette.logoRing);
    root.setProperty('--logo-ring-hi', palette.logoRingHi);
    paintLogoTint(palette);
    // The default Satrine Dark theme with no custom accent shows the original purple, blue and
    // orange Satrine artwork. Other themes, custom accents and high contrast use the tint filter.
    const themeSettings = (state && state.settings) || {};
    const originalLogo = logoOriginalFor(resolveThemeId(themeSettings.theme), accentPreview || themeSettings.themeAccent, Boolean(themeSettings.highContrast));
    document.body.classList.toggle('logo-original', originalLogo);
    const bodyStyle = document.body.style;
    if (custom) {
      bodyStyle.setProperty('--amber', palette.accent);
      bodyStyle.setProperty('--amber2', palette.accent2);
      bodyStyle.setProperty('--amber-ink', palette.ink);
      document.body.dataset.accent = 'custom';
    } else {
      bodyStyle.removeProperty('--amber');
      bodyStyle.removeProperty('--amber2');
      bodyStyle.removeProperty('--amber-ink');
      delete document.body.dataset.accent;
    }
  }

  function applyAccentPreview(value) {
    const hex = normalizeAccent(value);
    if (!hex) return;
    accentPreview = hex;
    const themeId = resolveThemeId(state && state.settings && state.settings.theme);
    paintAccent(paletteFor(themeId, hex), true);
  }

  function cancelAccentPreview() {
    accentPreview = null;
    accentPicking = false;
    liveAccentSent = null;
    if (accentSaveTimer) { clearTimeout(accentSaveTimer); accentSaveTimer = null; }
  }

  // A pick that still waits for its short save delay is saved; a hex value that was only previewed
  // is dropped, so the browser UI never shows a color that is not in the saved settings.
  function settleAccentPreview() {
    accentPicking = false;
    if (accentSaveTimer) {
      const pending = accentPreview;
      clearTimeout(accentSaveTimer);
      accentSaveTimer = null;
      if (pending) saveLiveAccent(pending).catch(() => {});
      return;
    }
    if (accentPreview && liveAccentSent !== accentPreview) {
      cancelAccentPreview();
      applyThemeChrome();
      syncAccentInputs();
    }
  }

  function applyThemeChrome() {
    if (!state) return;
    const s = state.settings || {};
    document.body.dataset.theme = resolveThemeId(s.theme);
    const theme = themeInfo();
    paintAccent(theme.palette, Boolean(theme.custom));
    if (theme.backgroundUrl) {
      document.body.dataset.themeBg = 'custom';
      document.body.style.setProperty('--theme-image', `url("${theme.backgroundUrl}")`);
    } else {
      delete document.body.dataset.themeBg;
      document.body.style.removeProperty('--theme-image');
    }
    // Experience mode, text size, interface scaling, contrast and motion.
    const mode = ['easy', 'standard', 'advanced'].includes(s.experienceMode) ? s.experienceMode : 'standard';
    document.body.dataset.mode = mode;
    document.body.dataset.textSize = s.textSize || 'normal';
    document.body.dataset.uiScale = s.interfaceScale || 'normal';
    document.body.classList.toggle('high-contrast', Boolean(s.highContrast));
    document.body.classList.toggle('reduced-motion', Boolean(s.reducedMotion));
    document.body.classList.toggle('readable-font', Boolean(s.readableFont));
    document.body.classList.toggle('spacing-comfortable', s.textSpacing === 'comfortable');
    document.body.classList.toggle('spacing-wide', s.textSpacing === 'wide');
    document.body.classList.toggle('nav-simple', s.navigationLayout === 'simple');
    document.body.classList.toggle('big-buttons', Boolean(s.bigButtons));
    document.body.classList.toggle('quiet-mode', Boolean(s.quietMode));
    document.body.classList.toggle('vertical-tabs', Boolean(s.verticalTabs));
    if (els.voiceButton) els.voiceButton.hidden = !s.voiceEnabled;
    const textFactor = s.textSize === 'xlarge' ? 1.22 : s.textSize === 'large' ? 1.1 : s.textSize === 'small' ? 0.92 : 1;
    const uiFactor = s.interfaceScale === 'xlarge' ? 1.18 : s.interfaceScale === 'large' ? 1.08 : 1;
    const zoom = Math.min(1.45, Math.round(textFactor * uiFactor * 100) / 100);
    document.body.style.setProperty('--chrome-zoom', String(zoom));
    document.body.style.setProperty('--chrome-inv', String(Math.round((1 / zoom) * 10000) / 10000));
    if (s.aiEnabled === false && aiOpen) {
      aiOpen = false;
      els.aiPanel.hidden = true;
      els.aiButton.classList.remove('active');
    }
    if (els.aiButton) els.aiButton.hidden = s.aiEnabled === false;
  }

  function accentControlsHtml() {
    const { custom, palette } = themeInfo();
    const color = palette.accent;
    return `<div class="theme-color-row">
      <label class="color-wheel-wrap" title="Open the color wheel">
        <input id="theme-accent-picker" class="color-wheel-input" type="color" data-theme-accent-picker value="${color}" aria-label="Open the color wheel to pick any accent color">
      </label>
      <input id="theme-accent-hex" class="color-hex-input" type="text" data-theme-accent-hex value="${color}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Accent color hex value">
      <button type="button" class="btn small" data-action="theme-accent-reset" ${custom ? '' : 'disabled'}>Use theme color</button>
    </div>`;
  }

  function themeSwatchesHtml() {
    const { palette } = themeInfo();
    const color = palette.accent;
    return `<div class="theme-swatches" aria-label="Quick colors">
      ${THEME_SWATCHES.map((hex) => `<button type="button" class="theme-swatch${color === hex ? ' active' : ''}" style="--swatch:${hex}" data-theme-swatch="${hex}" title="Use ${hex}" aria-label="Use color ${hex}"></button>`).join('')}
    </div>`;
  }

  function backgroundControlsHtml() {
    const { backgroundUrl, backgroundName } = themeInfo();
    return `<div class="theme-bg-current">
        ${backgroundUrl
          ? `<span class="theme-bg-thumb"><img src="${esc(backgroundUrl)}" alt="Current theme background"></span><span class="theme-bg-meta"><strong>${esc(backgroundName || 'Custom image')}</strong><span>Active in the browser bars, dialogs and New Tab page.</span></span>`
          : '<span class="theme-bg-empty">No custom image. The theme colors are used.</span>'}
      </div>
      <div class="theme-bg-actions">
        <button type="button" class="btn small primary" data-action="theme-upload-bg" ${themeBusy ? 'disabled' : ''}>${icon('upload')}${themeBusy ? 'Choosing...' : (backgroundUrl ? 'Change image...' : 'Upload image...')}</button>
        ${backgroundUrl ? `<button type="button" class="btn small" data-action="theme-remove-bg" ${themeBusy ? 'disabled' : ''}>Remove image</button>` : ''}
      </div>`;
  }
  function freshImportState() {
    return {
      loading: false, scanned: false, sources: [], selected: new Set(), error: null, busy: false,
      includeSettings: false, includePasswords: false, result: null,
    };
  }
  // A profile is importable when it holds bookmarks, history, settings or passwords.
  const importSourceHasData = (s) => ((s.bookmarks != null ? s.bookmarks : (s.count || 0)) > 0 || (s.history || 0) > 0 || (s.settings || 0) > 0 || (s.passwords || 0) > 0);
  function hueFor(text) {
    let hash = 0;
    for (let i = 0; i < String(text).length; i += 1) hash = ((hash << 5) - hash + String(text).charCodeAt(i)) | 0;
    return Math.abs(hash) % 360;
  }
  function siteLetter(title, url) {
    let source = String(title || '').replace(/^https?:\/\/(www\.)?/i, '').trim();
    if (!source) {
      try { source = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { source = '?'; }
    }
    const match = source.match(/[a-z0-9]/i);
    return match ? match[0].toUpperCase() : '#';
  }
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
  }
  function bookmarkIconForUrl(url) {
    try {
      if (!state || !state.bookmarkIcons || !url) return '';
      const value = state.bookmarkIcons[new URL(url).origin];
      return typeof value === 'string' && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(value) ? value : '';
    } catch (_) { return ''; }
  }
  // Bookmark badge: the website's own icon when it was found, else the custom letters or the
  // colored site letter. The outer class keeps the same size for both kinds.
  function bookmarkBadgeHtml(title, url, customIcon, cls) {
    const hue = hueFor(hostOf(url) || title);
    const custom = String(customIcon || '').trim().slice(0, 2);
    const letter = custom ? custom.toUpperCase() : siteLetter(title, url);
    const favicon = bookmarkIconForUrl(url);
    if (favicon) {
      return `<span class="${cls} has-favicon" style="--h:${hue}" data-icon-letter="${esc(letter)}"${custom ? ' data-icon-custom="1"' : ''} aria-hidden="true"><img src="${esc(favicon)}" alt="" draggable="false"></span>`;
    }
    return `<span class="${cls}${custom ? ' custom-icon' : ''}" style="--h:${hue}" aria-hidden="true">${esc(letter)}</span>`;
  }
  // An icon image the browser cannot draw falls back to the letter badge.
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!img || img.tagName !== 'IMG' || !img.closest) return;
    const badge = img.closest('.bm-letter.has-favicon, .row-favicon.has-favicon');
    if (!badge) return;
    badge.classList.remove('has-favicon');
    if (badge.dataset.iconCustom === '1') badge.classList.add('custom-icon');
    badge.textContent = badge.dataset.iconLetter || '?';
  }, true);
  function activeTab() {
    if (!state) return null;
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }
  function tabVisual(tab) {
    if (tab.newTab) return { letter: 'S', hue: 38 };
    const title = tab.title && tab.title !== 'Loading...' ? tab.title : hostOf(tab.url);
    return { letter: siteLetter(title, tab.url), hue: hueFor(hostOf(tab.url) || title) };
  }
  function displayUrl(tab) {
    if (!tab || tab.newTab) return '';
    return tab.url || '';
  }
  function searchEngineList() {
    const list = state && state.info && Array.isArray(state.info.searchEngines) ? state.info.searchEngines : [];
    return list.length ? list : [{ id: 'satine', name: 'Satine', builtIn: true, description: 'Built into Satrine. Searches its own site index and your local bookmarks and history. It never sends queries to a public search engine.' }];
  }
  function currentSearchEngine() {
    const chosen = state && state.settings ? state.settings.searchEngine : 'satine';
    const list = searchEngineList();
    return list.find((engine) => engine.id === chosen) || list[0];
  }
  function searchEngineOptions() {
    return searchEngineList().map((engine) => [engine.id, engine.builtIn ? `${engine.name} (built in)` : engine.name]);
  }
  function searchEngineHelp(engine) {
    const picked = engine || currentSearchEngine();
    return picked.description || '';
  }
  function engineName() {
    return currentSearchEngine().name;
  }
  function formatTime(ts) {
    try {
      return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (_) { return ''; }
  }
  function formatBytes(n) {
    if (!Number.isFinite(n) || n <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = n;
    let i = 0;
    while (value >= 1024 && i < units.length - 1) { value /= 1024; i += 1; }
    return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }
  function fire(promise, errorMessage) {
    return Promise.resolve(promise).catch((err) => {
      if (errorMessage) showToast(errorMessage, 'error');
      return null;
    });
  }
  function showToast(message, type = 'info', action = null) {
    if (!els.toast) return;
    // Quiet Browsing Mode hides small helpful messages. Errors, warnings and Undo buttons always show.
    if (state && state.settings && state.settings.quietMode && (type === 'success' || type === 'info') && !(action && action.action)) return;
    els.toast.textContent = '';
    const text = document.createElement('span');
    text.textContent = String(message || '');
    els.toast.appendChild(text);
    if (action && action.action) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = action.label || 'Undo';
      btn.addEventListener('click', () => {
        els.toast.className = 'toast';
        handleToastAction(action.action);
      });
      els.toast.appendChild(btn);
    }
    els.toast.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.className = 'toast'; }, action && action.action ? 7500 : 4600);
  }

  async function handleToastAction(action) {
    if (action === 'undo-last') {
      const res = await fire(api.undoLast(), 'Could not undo that action.');
      if (res && res.ok) showToast(res.message || 'Undone.', 'success');
      else if (res && res.error) showToast(res.error, 'warning');
    }
  }

  function renderExperienceBanner() {
    if (!els.experienceBanner) return;
    const exp = state && state.experience;
    const list = exp && Array.isArray(exp.suggestions) ? exp.suggestions : [];
    const suggestion = list[0];
    if (!suggestion || (state.settings && state.settings.experienceLearning === false) || (state.settings && state.settings.quietMode)) {
      els.experienceBanner.hidden = true;
      els.experienceBanner.innerHTML = '';
      return;
    }
    const heading = suggestion.heading || suggestion.title || 'Suggestion';
    els.experienceBanner.innerHTML = `<span class="experience-icon">${icon('spark')}</span>
      <div class="experience-text"><strong>${esc(heading)}</strong><span>${esc(suggestion.detail || '')}</span></div>
      <div class="experience-actions">
        <button type="button" class="btn small primary" data-experience-accept="${esc(suggestion.id)}">${esc(suggestion.acceptLabel || 'Yes')}</button>
        <button type="button" class="btn small" data-experience-dismiss="${esc(suggestion.id)}">${esc(suggestion.dismissLabel || 'Not now')}</button>
      </div>`;
    els.experienceBanner.hidden = false;
  }

  function renderVoiceIndicator() {
    if (!els.voiceIndicator || !els.voiceIndicatorText) return;
    els.voiceIndicator.hidden = !voiceListening;
    if (voiceListening) els.voiceIndicatorText.textContent = 'Microphone is on. Listening... Say “help”, “what just happened”, “open example.com”, “search for recipes” or “stop”.';
  }
  function syncLayout() {
    if (!els.pageSlot) return;
    const r = els.pageSlot.getBoundingClientRect();
    const active = activeTab();
    const overlay = Boolean(modal) || Boolean(active && active.safety);
    api.setLayout({ x: r.left, y: r.top, width: r.width, height: r.height, overlay });
    // The divider sits in the gap between the two Side By Side panes; it hides while a pane is in full screen.
    if (els.sideDivider) {
      const split = state && state.sideBySide;
      els.sideDivider.hidden = !split || Boolean(split.fullscreenId) || overlay;
    }
  }

  function renderAssistBanner() {
    if (!els.assistBanner) return;
    const info = state && state.assist;
    const sharing = Boolean(info && info.sharing);
    els.assistBanner.hidden = !sharing;
    if (!sharing) return;
    const name = info.helperName || 'your helper';
    els.assistBannerTitle.textContent = `Family Assist: screen sharing is on for ${name} (approved by you)`;
    if (assistFrameData && assistFrameData.dataUrl) {
      if (els.assistPreview.getAttribute('src') !== assistFrameData.dataUrl) els.assistPreview.src = assistFrameData.dataUrl;
      els.assistPreview.hidden = false;
    } else {
      els.assistPreview.hidden = true;
    }
  }

  // -------------------------------------------------------------------------
  // Render: tabs, toolbar, bookmarks bar
  // -------------------------------------------------------------------------
  function renderTabs(activeChanged) {
    const groups = new Map((state.tabGroups || []).map((group) => [group.id, group]));
    let html = '';
    let openGroup = null;
    const closeGroup = () => { if (openGroup) { html += '</div>'; openGroup = null; } };
    for (const tab of state.tabs) {
      const group = (!tab.pinned && tab.groupId && groups.get(tab.groupId)) || null;
      const groupId = group ? group.id : null;
      if (groupId !== openGroup) {
        closeGroup();
        if (group) {
          // Grouped tabs sit inside one colored pill with the group name in front.
          html += `<div class="tab-group" data-tab-group="${esc(group.id)}" data-group-color="${esc(group.color)}" style="--group-color:${tabGroupColorHex(group.color)}">`
            + `<button type="button" class="tab-group-label" data-edit-group="${esc(group.id)}" title="Tab group “${esc(group.name)}”. Click to rename, recolor or ungroup." aria-label="Edit tab group ${esc(group.name)}"><span class="tab-group-dot" aria-hidden="true"></span><span class="tab-group-name">${esc(group.name)}</span></button>`;
          openGroup = group.id;
        }
      }
      const vis = tabVisual(tab);
      const title = tab.newTab ? 'New Tab' : (tab.title || hostOf(tab.url) || 'Untitled');
      const tip = tab.pinned ? `Pinned tab — ${title}. Right-click the tab to unpin it.` : (tab.private ? `Private tab — ${title}` : title);
      const active = tab.id === state.activeTabId;
      // The tab and close controls are sibling buttons inside a labelled group, so no control is
      // nested inside another (screen readers announce "<title>, button, current" and then
      // "Close tab, button" separately).
      html += `<div class="tab ${active ? 'active' : ''} ${tab.private ? 'private' : ''} ${tab.loading ? 'loading' : ''} ${tab.pinned ? 'pinned' : ''} ${groupId ? 'grouped' : ''}"
        data-tab-id="${esc(tab.id)}" title="${esc(tip)}">
        <button type="button" class="tab-main"${active ? ' aria-current="true"' : ''} data-tab-select="${esc(tab.id)}" title="${esc(tip)}">
        ${tab.pinned ? `<span class="tab-pin" aria-hidden="true">${icon('pin')}</span>` : ''}
        <span class="tab-favicon" style="--h:${vis.hue}" aria-hidden="true">${esc(vis.letter)}</span>
        <span class="tab-title">${esc(title)}</span>
        ${tab.private ? `<span class="tab-private" aria-hidden="true">${icon('incognito')}</span>` : ''}
        </button>
        ${tab.pinned ? '' : `<button type="button" class="tab-close" data-close-tab="${esc(tab.id)}" title="Close tab" aria-label="Close tab">${icon('x')}</button>`}
      </div>`;
    }
    closeGroup();
    els.tabs.innerHTML = html;
    if (activeChanged) {
      const activeEl = els.tabs.querySelector('.tab.active');
      if (activeEl) requestAnimationFrame(() => activeEl.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    }
  }

  function renderToolbar(active, activeChanged) {
    const url = active && !active.newTab ? active.url : '';
    const isWeb = /^https?:/i.test(url);
    const bookmarked = Boolean(isWeb && state.bookmarks.some((b) => b.url === url));

    els.backButton.disabled = !active || !active.canGoBack;
    els.forwardButton.disabled = !active || !active.canGoForward;
    els.reloadButton.innerHTML = icon(active && active.loading ? 'x' : 'reload');
    els.reloadButton.title = active && active.loading ? 'Stop loading' : 'Reload (Ctrl+R)';

    if (/^https:/i.test(url)) {
      els.siteIcon.className = 'site-icon secure';
      els.siteIcon.innerHTML = icon('lock');
      els.siteIcon.title = 'HTTPS connection';
    } else if (/^http:/i.test(url)) {
      els.siteIcon.className = 'site-icon insecure';
      els.siteIcon.innerHTML = icon('globe');
      els.siteIcon.title = 'Not HTTPS';
    } else if (/^satine:/i.test(url)) {
      els.siteIcon.className = 'site-icon secure';
      els.siteIcon.innerHTML = icon('search');
      els.siteIcon.title = 'Satine search — own index, no public engine';
    } else if (/^satrine:\/\/torrents/i.test(url)) {
      els.siteIcon.className = 'site-icon secure';
      els.siteIcon.innerHTML = icon('magnet');
      els.siteIcon.title = 'Satrine Torrents — built-in downloader';
    } else if (/^file:/i.test(url)) {
      els.siteIcon.className = 'site-icon secure';
      els.siteIcon.innerHTML = icon('pdf');
      els.siteIcon.title = 'Local PDF file';
    } else {
      els.siteIcon.className = 'site-icon';
      els.siteIcon.innerHTML = icon('globe');
      els.siteIcon.title = 'New Tab';
    }

    els.starButton.innerHTML = icon('star', bookmarked ? 'filled' : '');
    els.starButton.classList.toggle('active', bookmarked);
    els.starButton.disabled = !isWeb;
    els.starButton.title = bookmarked ? 'Remove bookmark' : 'Bookmark this page';
    els.starButton.setAttribute('aria-label', bookmarked ? 'Remove bookmark' : 'Bookmark this page');

    els.addressInput.placeholder = `Search with ${engineName()} or enter an address`;
    if (activeChanged) {
      addressDirty = false;
      els.addressInput.value = url;
    } else if (!addressDirty && document.activeElement !== els.addressInput && els.addressInput.value !== url) {
      els.addressInput.value = url;
    }

    els.privatePill.hidden = !(active && active.private);
    els.privatePill.innerHTML = `${icon('incognito')} Private`;
    document.body.classList.toggle('private-active', Boolean(active && active.private));

    const tor = state.tor;
    let torClass = 'tor-off';
    let torText = 'Tor Off';
    let torTip = 'Tor shield is off. Click to turn it on.';
    if (tor.status === 'connected') {
      torClass = 'tor-connected';
      torText = 'Tor On';
      torTip = 'Connected through Tor. Click to turn the shield off.';
    } else if (tor.status === 'starting') {
      torClass = 'tor-starting';
      torText = `Tor ${tor.progress || 0}%`;
      torTip = tor.message || 'Connecting to the Tor network...';
    } else if (tor.status === 'error') {
      torClass = 'tor-error';
      torText = 'Tor Error';
      torTip = `${tor.message || 'Tor could not connect.'} Click to retry.`;
    }
    els.torButton.className = `tor-pill ${torClass}`;
    els.torLabel.textContent = torText;
    // The visible words ("Tor On", "Tor 45%", "Tor Off") must be part of the accessible name.
    els.torButton.setAttribute('aria-label', `Tor shield: ${torText}`);
    els.torButton.title = torTip;
    els.torButton.dataset.state = tor.status;
    els.aiButton.classList.toggle('active', aiOpen);
    const mode = (state.settings && state.settings.experienceMode) || 'standard';
    if (els.easyBar) els.easyBar.hidden = mode !== 'easy';
  }

  // Google sign-in bar: shown on Google's OAuth sign-in pages ("Continue with Google" for another
  // website), which do not finish inside Satrine. The buttons open the page where sign-in began
  // in an installed Chrome or Edge. Plain Google sign-in pages show no bar.
  function renderGoogleSignInBanner() {
    if (!els.googleSignInBanner) return;
    const active = activeTab();
    const bar = active && active.googleSignInBar;
    const browsers = bar && Array.isArray(bar.browsers) ? bar.browsers : [];
    const key = bar ? [bar.targetUrl, ...browsers.map((b) => b.id)].join('|') : '';
    if (key === googleSignInBannerKey) return;
    googleSignInBannerKey = key;
    if (!bar) {
      els.googleSignInBanner.hidden = true;
      if (els.googleSignInBanner.innerHTML) els.googleSignInBanner.innerHTML = '';
      return;
    }
    const buttons = browsers.map((b) => `<button type="button" class="btn primary small" data-action="open-google-signin" data-browser="${esc(b.id)}">Open in ${esc(b.name)}</button>`).join('');
    const missing = browsers.length ? '' : '<span>No Chrome or Edge was found on this computer.</span>';
    els.googleSignInBanner.innerHTML = `<span class="google-signin-banner-icon">${icon('shield')}</span>
      <div class="google-signin-banner-text"><strong>Google sign-in does not work in this browser.</strong><span>Open the sign-in page in Chrome or Edge to continue.</span>${missing}</div>
      <div class="google-signin-banner-actions">${buttons}</div>`;
    els.googleSignInBanner.hidden = false;
  }

  // "Restore last session" bar: shown at start when the last run closed with web tabs open.
  function renderSessionRestoreBanner() {
    if (!els.sessionRestoreBanner) return;
    const info = state && state.lastSession;
    const show = Boolean(info && info.count > 0 && !lastSessionPromptDismissed);
    const key = show ? String(info.count) : '';
    if (key === lastSessionBannerKey) return;
    lastSessionBannerKey = key;
    if (!show) {
      els.sessionRestoreBanner.hidden = true;
      if (els.sessionRestoreBanner.innerHTML) els.sessionRestoreBanner.innerHTML = '';
      return;
    }
    const count = Number(info.count) || 0;
    els.sessionRestoreBanner.innerHTML = `<div class="session-restore-banner-text"><strong>Restore last session?</strong><span>${count} tab${count === 1 ? '' : 's'} were open when Satrine closed.</span></div>
      <div class="session-restore-banner-actions">
        <button type="button" class="btn primary small" data-action="session-restore">Restore last session</button>
        <button type="button" class="btn small" data-action="session-dismiss">Start fresh</button>
      </div>`;
    els.sessionRestoreBanner.hidden = false;
  }

  // Tab search: filter the open tabs by name or address and switch to the picked one.
  function tabSearchResults() {
    const list = (state && state.tabs) || [];
    const words = String(tabSearchQuery || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return list.slice();
    return list.filter((tab) => {
      const text = `${tab.title || ''} ${tab.url || ''}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }
  function openTabSearch() {
    if (!els.tabSearch) return;
    if (modal) closeModal();
    tabSearchOpen = true;
    tabSearchQuery = '';
    tabSearchIndex = 0;
    els.tabSearch.hidden = false;
    els.tabSearch.innerHTML = `<div class="tab-search-box">${icon('search')}<input id="tab-search-input" type="text" spellcheck="false" autocomplete="off" placeholder="Search open tabs" aria-label="Search open tabs"><span class="tab-search-count" id="tab-search-count"></span></div><div class="tab-search-list" id="tab-search-list" role="listbox" aria-label="Matching tabs"></div>`;
    renderTabSearchList();
    const input = $('tab-search-input');
    if (input) { input.focus(); input.select(); }
  }
  function closeTabSearch() {
    if (!els.tabSearch || !tabSearchOpen) return;
    tabSearchOpen = false;
    els.tabSearch.hidden = true;
    els.tabSearch.innerHTML = '';
  }
  function renderTabSearchList() {
    const list = $('tab-search-list');
    if (!list) return;
    const results = tabSearchResults();
    if (tabSearchIndex >= results.length) tabSearchIndex = Math.max(0, results.length - 1);
    const count = $('tab-search-count');
    if (count) count.textContent = `${results.length} of ${(state && state.tabs ? state.tabs.length : 0)}`;
    if (!results.length) {
      list.innerHTML = '<div class="tab-search-empty">No open tab matches those words.</div>';
      return;
    }
    list.innerHTML = results.map((tab, i) => {
      let where = tab.url || '';
      try { const u = new URL(tab.url); where = u.host || u.pathname || tab.url; } catch (_) { /* keep the address */ }
      const title = tab.hibernated ? `${tab.title || tab.url} (sleeping)` : (tab.title || tab.url || 'New Tab');
      return `<button type="button" class="tab-search-item${i === tabSearchIndex ? ' active' : ''}" role="option" aria-selected="${i === tabSearchIndex}" data-tab-search-id="${esc(tab.id)}"><span class="tab-search-item-title">${esc(title)}</span><span class="tab-search-item-url">${esc(where)}</span></button>`;
    }).join('');
    const current = list.querySelector('.tab-search-item.active');
    if (current && typeof current.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
  }
  async function pickTabSearchResult() {
    const results = tabSearchResults();
    const pick = results[tabSearchIndex];
    if (!pick) return;
    closeTabSearch();
    await fire(api.activateTab(pick.id));
  }

  function renderDefaultBanner() {
    if (!els.defaultBanner) return;
    const db = state && state.defaultBrowser;
    const show = Boolean(db && db.supported && db.checked && !db.isDefault && !defaultPromptDismissed && !(state.settings && state.settings.quietMode));
    els.defaultBanner.hidden = !show;
    if (!show) { els.defaultBanner.innerHTML = ''; return; }
    els.defaultBanner.innerHTML = `<span class="default-banner-icon">${icon('star')}</span>
      <div class="default-banner-text"><strong>Make Satrine your default browser?</strong><span>Open web links from other apps in Satrine. Windows will ask you to confirm in Default apps settings.</span></div>
      <div class="default-banner-actions">
        <button type="button" class="btn primary small" data-action="set-default">Set as default</button>
        <button type="button" class="btn small" data-action="dismiss-default">Not now</button>
      </div>`;
  }

  // Update prompt bar: Satrine <version> is ready. [Update Satrine] [Later]. It appears when the
  // automatic check (or a manual check in Settings) finds a newer signed version. Update Satrine
  // downloads the installer, checks its size and SHA-256 against the signed feed, and then starts
  // Satrine Setup. Later hides the bar for that version until a newer version is offered.
  function updateBannerModel() {
    const u = (state && state.updates) || {};
    const status = u.status || 'idle';
    const version = u.latestVersion || '';
    if (!u.configured || !version) return null;
    if (updatePromptDismissedVersion && updatePromptDismissedVersion === version) return null;
    if (status === 'available' || status === 'downloading' || status === 'downloaded' || status === 'installing') return u;
    if (status === 'error' && u.canDownload) return u;
    return null;
  }

  function renderUpdateBanner() {
    if (!els.updateBanner) return;
    const u = updateBannerModel();
    const wasHidden = els.updateBanner.hidden;
    if (!u) {
      const wasShown = !wasHidden;
      els.updateBanner.hidden = true;
      if (els.updateBanner.innerHTML) els.updateBanner.innerHTML = '';
      updateBannerKey = '';
      updateBannerPercent = -1;
      if (wasShown) syncLayout();
      return;
    }
    const status = u.status;
    const version = u.latestVersion;
    const percent = Math.max(0, Math.min(100, Number(u.progress) || 0));
    const errorText = updatePromptError || u.error || '';
    const key = [status, version, errorText, Boolean(updatePromptBusy), String(u.installSupported), status === 'available' ? String(u.notes || '') : ''].join('|');
    const keyChanged = key !== updateBannerKey;
    let announce = '';
    if (keyChanged) {
      updateBannerKey = key;
      updateBannerPercent = -1;
      let message = '';
      let button = '';
      let later = '';
      if (status === 'available') {
        message = 'A newer version of Satrine is ready to install. Your settings, bookmarks, history and saved passwords stay.';
        button = `<button type="button" class="btn primary small" data-action="update-now" ${updatePromptBusy ? 'disabled' : ''}>Update Satrine</button>`;
        later = `<button type="button" class="btn small" data-action="dismiss-update-banner" ${updatePromptBusy ? 'disabled' : ''}>Later</button>`;
        announce = `Satrine ${version} is ready to install.`;
      } else if (status === 'downloading') {
        message = `<span id="update-banner-progress-text">Downloading Satrine ${esc(version)}... ${percent}% (${esc(formatMegabytes(u.receivedBytes))} of ${esc(formatMegabytes(u.totalBytes))})</span>`;
        button = '<button type="button" class="btn primary small" data-action="update-now" disabled>Updating...</button>';
        announce = `Downloading Satrine ${version}.`;
      } else if (status === 'downloaded') {
        if (errorText) {
          message = esc(errorText);
          button = u.installSupported === false ? '' : `<button type="button" class="btn primary small" data-action="update-now" ${updatePromptBusy ? 'disabled' : ''}>Try install again</button>`;
          later = '<button type="button" class="btn small" data-action="dismiss-update-banner">Later</button>';
          announce = `Satrine update: ${errorText}`;
        } else if (u.installSupported === false) {
          const file = esc(u.fileName || `Install-Satrine-${version}.exe`);
          message = `Version ${esc(version)} was downloaded and passed its security check. Automatic install is not available in portable mode; open the Satrine updates folder and use ${file} to replace this portable copy. Your settings, bookmarks and history stay.`;
          button = `<button type="button" class="btn primary small" data-action="update-open-folder">Open updates folder</button>`;
          later = '<button type="button" class="btn small" data-action="dismiss-update-banner">Later</button>';
          announce = `Satrine ${version} was downloaded. Automatic install is not available in portable mode.`;
        } else {
          message = `Version ${esc(version)} was downloaded and passed its security check. Click Install update to close Satrine and open Satrine Setup. Setup installs the update over this Satrine copy (the Desktop version). Your settings, bookmarks, history and saved passwords stay.`;
          button = `<button type="button" class="btn primary small" data-action="update-now" ${updatePromptBusy ? 'disabled' : ''}>Install update</button>`;
          later = `<button type="button" class="btn small" data-action="dismiss-update-banner" ${updatePromptBusy ? 'disabled' : ''}>Later</button>`;
          announce = `Satrine ${version} was downloaded and passed its security check.`;
        }
      } else if (status === 'installing') {
        message = 'Satrine is closing now and Satrine Setup will open in a moment. Open Satrine again when setup finishes. Your settings, bookmarks and history stay.';
        button = '<button type="button" class="btn primary small" data-action="update-now" disabled>Updating...</button>';
        announce = 'Satrine is closing to install the update.';
      } else {
        // status === 'error' with a pending update that can be downloaded again.
        const text = errorText || 'Satrine could not download the update. Try again.';
        message = esc(text);
        button = `<button type="button" class="btn primary small" data-action="update-now" ${updatePromptBusy ? 'disabled' : ''}>Try update again</button>`;
        later = '<button type="button" class="btn small" data-action="dismiss-update-banner">Later</button>';
        announce = `Satrine update: ${text}`;
      }
      const notes = status === 'available' && u.notes ? `<span class="update-banner-notes">What is new: ${esc(u.notes)}</span>` : '';
      const progress = status === 'downloading'
        ? `<div class="update-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="Update download progress"><div class="update-progress-fill" style="width:${percent}%"></div></div>`
        : '';
      els.updateBanner.innerHTML = `<span class="update-banner-icon">${icon('download')}</span>
        <div class="update-banner-text"><strong>Satrine ${esc(version)} is ready.</strong><span id="update-banner-message">${message}</span>${notes}${progress}</div>
        <div class="update-banner-actions">${button}${later}</div>
        <span class="update-banner-live" id="update-banner-live" role="status" aria-live="polite"></span>`;
    }
    els.updateBanner.hidden = false;
    if (status === 'downloading' && percent !== updateBannerPercent) {
      updateBannerPercent = percent;
      const fill = els.updateBanner.querySelector('.update-progress-fill');
      const bar = els.updateBanner.querySelector('.update-progress');
      const text = document.getElementById('update-banner-progress-text');
      if (fill) fill.style.width = `${percent}%`;
      if (bar) bar.setAttribute('aria-valuenow', String(percent));
      if (text) text.textContent = `Downloading Satrine ${version}... ${percent}% (${formatMegabytes(u.receivedBytes)} of ${formatMegabytes(u.totalBytes)})`;
    }
    const live = document.getElementById('update-banner-live');
    // Announce once when the bar appears; progress changes stay silent.
    if (live && wasHidden) live.textContent = announce;
    // The bar changes the height of the page area, so the web page view must follow it.
    if (wasHidden || keyChanged) syncLayout();
  }

  function renderBookmarksBar() {
    if (!state.settings.showBookmarksBar) {
      els.bookmarksBar.hidden = true;
      bookmarkOverflowItems = [];
      return;
    }
    els.bookmarksBar.hidden = false;
    if (!state.bookmarks.length) {
      bookmarkOverflowItems = [];
      els.bookmarksBar.innerHTML = `<span class="bm-empty">No bookmarks yet. Use the star on a page, add one, or import them.
        <button type="button" data-bm-action="open-bookmarks">Add bookmark</button>
        <button type="button" data-bm-action="open-import">Import bookmarks</button></span>`;
      return;
    }
    const chips = state.bookmarks.slice(0, 160).map((b, i) => {
      const title = b.title || hostOf(b.url) || b.url;
      return `<button type="button" class="bm-chip" data-url="${esc(b.url)}" data-bm-index="${i}" title="${esc(`${title} — ${b.url}`)}">
        ${bookmarkBadgeHtml(title, b.url, '', 'bm-letter')}
        <span class="bm-title">${esc(title)}</span></button>`;
    }).join('');
    els.bookmarksBar.innerHTML = `<div class="bm-track">${chips}</div>
      <span class="bm-actions">
        <button type="button" class="bm-more" data-bm-action="open-overflow" aria-haspopup="menu" aria-expanded="false" title="More bookmarks" aria-label="More bookmarks" hidden>${icon('chevrons-right')}</button>
        <button type="button" class="bm-manage" data-bm-action="open-bookmarks" title="Manage bookmarks" aria-label="Manage bookmarks">${icon('sliders')}</button>
      </span>`;
    bookmarkOverflowItems = [];
    layoutBookmarkOverflow();
  }

  // Hide the bookmark chips that do not fit in the bar and remember them for the More bookmarks
  // menu. Runs after each render and when the bar changes size.
  function layoutBookmarkOverflow() {
    if (!els.bookmarksBar) return;
    if (els.bookmarksBar.hidden) { bookmarkOverflowItems = []; return; }
    const track = els.bookmarksBar.querySelector('.bm-track');
    const more = els.bookmarksBar.querySelector('.bm-more');
    if (!track || !more) { bookmarkOverflowItems = []; return; }
    const chips = [...track.querySelectorAll('.bm-chip')];
    more.hidden = true;
    for (const chip of chips) chip.classList.remove('bm-chip-hidden');
    if (!chips.length || track.clientWidth < 1) { bookmarkOverflowItems = []; return; }
    const parsedGap = parseFloat(getComputedStyle(track).columnGap || '');
    const GAP = Number.isFinite(parsedGap) ? parsedGap : 3;
    const cutIndex = (available) => {
      let used = 0;
      for (let i = 0; i < chips.length; i += 1) {
        const need = chips[i].offsetWidth + (i > 0 ? GAP : 0);
        if (used + need > available + 1) return i;
        used += need;
      }
      return chips.length;
    };
    let cut = cutIndex(track.clientWidth);
    if (cut < chips.length) {
      // Showing the arrow takes width from the track, so pick the cut again with it visible.
      more.hidden = false;
      cut = cutIndex(track.clientWidth);
      for (let i = cut; i < chips.length; i += 1) chips[i].classList.add('bm-chip-hidden');
      bookmarkOverflowItems = chips.slice(cut).map((chip) => state.bookmarks[Number(chip.dataset.bmIndex)]).filter(Boolean);
    } else {
      bookmarkOverflowItems = [];
    }
    const hiddenCount = bookmarkOverflowItems.length;
    const label = hiddenCount ? `More bookmarks (${hiddenCount} not shown)` : 'More bookmarks';
    more.title = label;
    more.setAttribute('aria-label', label);
  }

  // Small PNG letter badge for a bookmark in the native overflow menu (same colors as the bar).
  function bookmarkLetterIcon(title, url) {
    const letter = siteLetter(title, url);
    const hue = hueFor(hostOf(url) || title);
    const key = `${letter}:${hue}`;
    if (bookmarkLetterIconCache.has(key)) return bookmarkLetterIconCache.get(key);
    let dataUrl = '';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 32;
      canvas.height = 32;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 32, 32);
        grad.addColorStop(0, `hsl(${hue} 68% 56%)`);
        grad.addColorStop(1, `hsl(${hue} 62% 36%)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(1, 1, 30, 30, 9); else ctx.rect(1, 1, 30, 30);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, 16, 17);
        dataUrl = canvas.toDataURL('image/png');
      }
    } catch (_) { dataUrl = ''; }
    if (bookmarkLetterIconCache.size > 300) bookmarkLetterIconCache.clear();
    bookmarkLetterIconCache.set(key, dataUrl);
    return dataUrl;
  }

  // Website icon as a 32 px PNG for the native overflow menu (the menu needs PNG data URLs).
  function bookmarkFaviconPng(dataUrl) {
    if (bookmarkFaviconPngCache.has(dataUrl)) return bookmarkFaviconPngCache.get(dataUrl);
    const job = new Promise((resolve) => {
      try {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 32;
            canvas.height = 32;
            const ctx = canvas.getContext('2d');
            if (!ctx) { resolve(''); return; }
            const w = img.naturalWidth || 1;
            const h = img.naturalHeight || 1;
            const scale = Math.min(30 / w, 30 / h);
            const dw = Math.max(1, Math.round(w * scale));
            const dh = Math.max(1, Math.round(h * scale));
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, (32 - dw) / 2, (32 - dh) / 2, dw, dh);
            resolve(canvas.toDataURL('image/png'));
          } catch (_) { resolve(''); }
        };
        img.onerror = () => resolve('');
        img.src = dataUrl;
      } catch (_) { resolve(''); }
    });
    if (bookmarkFaviconPngCache.size > 300) bookmarkFaviconPngCache.clear();
    bookmarkFaviconPngCache.set(dataUrl, job);
    return job;
  }

  async function bookmarkMenuIcon(title, url) {
    const favicon = bookmarkIconForUrl(url);
    if (favicon) {
      const png = await bookmarkFaviconPng(favicon);
      if (png) return png;
    }
    return bookmarkLetterIcon(title, url);
  }

  async function openBookmarkOverflowMenu(button) {
    if (!bookmarkOverflowItems.length) layoutBookmarkOverflow();
    if (!bookmarkOverflowItems.length) return;
    const items = await Promise.all(bookmarkOverflowItems.map(async (b) => {
      const title = b.title || hostOf(b.url) || b.url;
      return { title, url: b.url, icon: await bookmarkMenuIcon(title, b.url) };
    }));
    const rect = button.getBoundingClientRect();
    button.setAttribute('aria-expanded', 'true');
    let res = null;
    try {
      res = await api.bookmarkOverflowMenu(items, { x: Math.round(rect.left), y: Math.round(rect.bottom + 2) });
    } catch (err) { res = { ok: false, error: err.message }; }
    button.setAttribute('aria-expanded', 'false');
    if (res && res.ok === false && res.error && res.error !== 'No hidden bookmarks.') showToast(res.error, 'error');
  }

  // -------------------------------------------------------------------------
  // Render: accessibility, safety, help, rescue and assist views
  // -------------------------------------------------------------------------
  function renderSafetyModal(safety) {
    const advice = (safety.advice || []).map((line) => `<li>${esc(line)}</li>`).join('');
    const isDownload = safety.kind && safety.kind.startsWith('download');
    return `<div class="modal-card narrow safety-card" role="alertdialog" aria-modal="true" aria-labelledby="safety-title">
      <div class="modal-head">
        <div class="modal-icon">${icon('shield')}</div>
        <div class="modal-titles"><h2 id="safety-title">${esc(safety.title || 'This page may not be safe')}</h2><p>Satrine Safe Browsing stopped to warn you</p></div>
      </div>
      <div class="modal-body safety-body">
        ${safety.url ? `<div><div class="safety-label">Website or file</div><code class="safety-url">${esc(safety.url)}</code></div>` : ''}
        <div><div class="safety-label">Why am I seeing this?</div><p class="safety-why">${esc(safety.why || 'This page showed signs that are common on unsafe websites.')}</p></div>
        <div><div class="safety-label">What you should do</div><ol class="safety-advice">${advice || '<li>Go back to the page you were on before.</li>'}</ol></div>
        <div class="safety-actions">
          <button type="button" class="btn primary" data-action="safety-back" id="safety-back-btn">${isDownload ? 'Close' : 'Go back to safety'}</button>
          ${isDownload ? '' : '<button type="button" class="btn safety-continue" data-action="safety-continue">Continue anyway (not recommended)</button>'}
        </div>
      </div>
    </div>`;
  }

  function selectOptions(pairs, current) {
    return pairs.map(([value, label]) => `<option value="${esc(value)}" ${value === current ? 'selected' : ''}>${esc(label)}</option>`).join('');
  }

  function freshFirstRunDraft() {
    const s = (state && state.settings) || {};
    return {
      experienceMode: ['easy', 'standard', 'advanced'].includes(s.experienceMode) ? s.experienceMode : 'standard',
      searchEngine: s.searchEngine || 'satine',
      textSize: s.textSize || 'normal',
      interfaceScale: s.interfaceScale || 'normal',
      theme: s.theme || 'space',
      highContrast: Boolean(s.highContrast),
      reducedMotion: Boolean(s.reducedMotion),
      showShortcuts: s.showShortcuts !== false,
      passwordManagement: s.passwordManagement !== false,
      aiEnabled: s.aiEnabled !== false,
      simpleAi: s.simpleAi !== false,
      readableFont: Boolean(s.readableFont),
      textSpacing: s.textSpacing || 'normal',
      voiceEnabled: Boolean(s.voiceEnabled),
      notifications: s.notifications || 'all',
      experienceLearning: s.experienceLearning !== false,
    };
  }

  function renderFirstRunModal() {
    if (!firstRunDraft) firstRunDraft = freshFirstRunDraft();
    const d = firstRunDraft;
    const modes = [
      ['easy', 'Easy Mode', 'Bigger text and buttons, a simple home page and one clearly labelled bar for the main tasks.'],
      ['standard', 'Standard Mode', 'The normal Satrine layout. A good balance of tools and space for most people.'],
      ['advanced', 'Advanced Mode', 'The full toolbar and every power feature close at hand. Good if you know your way around.'],
    ];
    const modeCards = modes.map(([id, title, desc]) => `<button type="button" class="firstrun-mode-card${d.experienceMode === id ? ' active' : ''}" data-firstrun-mode="${id}" aria-pressed="${d.experienceMode === id ? 'true' : 'false'}">
      <strong>${title}</strong><span>${desc}</span></button>`).join('');
    const toggle = (key, label) => `<label class="firstrun-toggle" for="fr-${key}"><span>${label}</span><input id="fr-${key}" type="checkbox" data-firstrun-toggle="${key}" ${d[key] ? 'checked' : ''}></label>`;
    const themeOpts = THEMES.map((t) => [t.id, t.name]);
    return `<div class="modal-card narrow firstrun-card">
      ${modalHeader('spark', '', 'Welcome to Satrine', 'Choose how you want the browser to work for you. This takes about a minute, or you can skip it.')}
      <div class="modal-body">
        <div class="firstrun-brand"><img class="firstrun-logo" src="brand/satrine-logo.png" alt="Satrine logo"><div><strong>SATRINE</strong><span>Designed for the Way You Browse.</span></div></div>
        <p class="firstrun-hero">Pick a mode first. Your open tabs, bookmarks, history and saved passwords are never lost when you change mode later.</p>
        <div class="firstrun-mode-grid">${modeCards}</div>
        <div class="firstrun-grid">
          <div class="firstrun-field"><label for="fr-textSize">Text size</label>
            <select id="fr-textSize" data-firstrun-field="textSize">${selectOptions([['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], d.textSize)}</select>
            <small>Makes words easier to read in the browser and on websites.</small></div>
          <div class="firstrun-field"><label for="fr-textSpacing">Text spacing</label>
            <select id="fr-textSpacing" data-firstrun-field="textSpacing">${selectOptions([['normal', 'Normal'], ['comfortable', 'Comfortable'], ['wide', 'Wide']], d.textSpacing)}</select>
            <small>Adds more space between lines and words.</small></div>
          <div class="firstrun-field"><label for="fr-notifications">Browser messages</label>
            <select id="fr-notifications" data-firstrun-field="notifications">${selectOptions([['all', 'Show all helpful messages'], ['important', 'Only important messages']], d.notifications)}</select>
            <small>Controls small messages at the bottom of the window.</small></div>
          <div class="firstrun-field"><label for="fr-interfaceScale">Interface size</label>
            <select id="fr-interfaceScale" data-firstrun-field="interfaceScale">${selectOptions([['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], d.interfaceScale)}</select>
            <small>Makes tabs, buttons and dialogs bigger.</small></div>
          <div class="firstrun-field"><label for="fr-theme">Theme</label>
            <select id="fr-theme" data-firstrun-field="theme">${selectOptions(themeOpts, d.theme)}</select>
            <small>Colors for the browser window. You can pick any custom color or background later.</small></div>
          <div class="firstrun-field"><label for="fr-searchEngine">Search engine</label>
            <select id="fr-searchEngine" data-firstrun-field="searchEngine" aria-label="Search engine">${selectOptions(searchEngineOptions().filter(([id]) => id !== 'custom'), d.searchEngine === 'custom' ? 'satine' : (d.searchEngine || 'satine'))}</select>
            <small>${esc(searchEngineHelp(searchEngineList().find((e) => e.id === (d.searchEngine || 'satine'))))}</small></div>
        </div>
        <div class="firstrun-toggles">
          ${toggle('highContrast', 'High contrast colors')}
          ${toggle('reducedMotion', 'Reduce motion')}
          ${toggle('readableFont', 'Readable font on websites')}
          ${toggle('showShortcuts', 'Website shortcuts on New Tab')}
          ${toggle('passwordManagement', 'Password Vault and password help')}
          ${toggle('aiEnabled', 'Satrine AI help')}
          ${toggle('simpleAi', 'Use simple AI explanations')}
          ${toggle('voiceEnabled', 'Talk to Satrine voice commands (asks for microphone permission the first time)')}
          ${toggle('experienceLearning', 'Offer helpful suggestions based on how I browse (never changes settings alone)')}
        </div>
        <div class="firstrun-privacy">${icon('shield')}<div><strong>Your privacy choices are in your hands.</strong> Bookmarks, history, settings and saved passwords stay on this computer. The Tor shield is on at startup and Free VPN is ready when you want it; both can be changed in Settings. Satrine AI help is optional: turn it off below and every browsing feature still works. Every choice here can be changed later in Settings.</div></div>
        <p class="firstrun-note">You can change every choice later in Settings, and switch between Easy, Standard and Advanced Mode at any time. Nothing is deleted when you switch.</p>
      </div>
      <div class="modal-foot firstrun-actions">
        <button type="button" class="btn primary" data-action="firstrun-finish">Start using Satrine</button>
        <button type="button" class="btn" data-action="firstrun-skip">Skip for now</button>
        <span class="hint">Skip uses the current settings and keeps Standard Mode. Setup will not show again.</span>
      </div>
    </div>`;
  }

  function renderHelpModal() {
    const cards = [
      ['open-what-happened', 'help', 'What just happened?', 'See a plain explanation of the last thing that happened and choose a safe next step.'],
      ['open-forgot', 'lock', 'Forgotten password help', 'Find a saved login for a website, or get simple steps from the official recovery page.'],
      ['open-rescue', 'shield', 'Satrine Rescue', 'Fix common problems, restore tabs or bookmarks, and undo a setting you changed by mistake.'],
      ['open-reading', 'book', 'Reading Comfort', 'Change text size, spacing, readable font, Light or Dark theme, reading mode and zoom.'],
      ['open-scam-check', 'shield', 'Scam Alert Translator', 'Check a suspicious message for common scam signs in plain words. Nothing is sent without your approval.'],
      ['open-where-was-i', 'search', 'Where Was I?', 'Find a website you visited before by name, date or search words. It uses history on this computer only.'],
      ['open-printable-guides', 'book', 'Printable Help Center', 'Read or save easy guides with big text and numbered steps as a PDF.'],
      ['open-remember', 'clock', 'Remember Me & sessions', 'See which websites keep you signed in, mark trusted sites, and clear cookies for one website.'],
      ['open-family', 'globe', 'Satrine Family Assist', 'Invite a trusted helper, choose what they may help with, and stop sharing at any time.'],
      ['open-passwords', 'lock', 'Password Vault', 'See saved logins, create a strong password, or add a login by hand.'],
      ['open-settings', 'sliders', 'Settings & accessibility', 'Change text size, interface size, Easy Mode, high contrast, reduced motion and more.'],
      ['open-site-check', 'shield', 'Check this website', 'See a plain-language report about the website open now: its address, connection and any warning signs.'],
      ['open-read-aloud', 'mic', 'Read this page to me', 'Hear the words on the page with the voice on this computer. Pause, resume or stop at any time. Nothing is sent online.'],
      ['open-translate', 'globe', 'Translate this page', 'Translate the page into another language with Satrine AI. The page itself is not changed, and you can see the original again.'],
      ['open-permissions', 'lock', 'Permission Guardian', 'See which websites asked for your camera, microphone, location or notifications, and choose Allow or Block.'],
      ['open-privacy', 'shield', 'Privacy checkup', 'See saved logins, cookies, history, trackers and website permissions in one place, and clean up safely.'],
      ['open-notes', 'book', 'My Notes', 'Write private notes on this computer and attach the page you are on.'],
      ['open-reminders', 'clock', 'Website reminders', 'Get a reminder when you open a website, or at a date and time you choose.'],
      ['open-family-connect', 'mail', 'Family & Friends', 'Big shortcuts for email, video calls and messages on official websites. Satrine opens the site; the call or email stays on that site.'],
      ...(state.settings && state.settings.learnEnabled === false ? [] : [['open-learn', 'sun', 'Learn as you browse', 'Short, friendly lessons about tabs, bookmarks, downloads, passwords and scams. Repeat or skip them any time.']]),
    ].map(([action, ic, title, desc]) => `<button type="button" class="help-card" data-action="${action}"><span class="help-ic">${icon(ic)}</span><span><strong>${title}</strong><span>${desc}</span></span></button>`).join('');
    return `<div class="modal-card narrow">
      ${modalHeader('info', '', 'Help & Support', 'Plain answers and one step at a time. No question is too simple.')}
      <div class="modal-body">
        <p class="firstrun-hero">Pick a topic below. These tools explain things in everyday words and never ask for your password.</p>
        <div class="help-grid">${cards}
          <button type="button" class="help-card" data-action="help-ai-simple"><span class="help-ic">${icon('spark')}</span><span><strong>Ask Satrine AI in simple words</strong><span>Open the chat with Simple explanations ready. Satrine AI never asks for passwords or codes.</span></span></button>
          <button type="button" class="help-card" data-action="open-themes"><span class="help-ic">${icon('sliders')}</span><span><strong>Colors and themes</strong><span>Pick a theme, a custom accent color, or your own background image.</span></span></button>
        </div>
        <div class="section-title" style="margin-bottom:7px">Common questions</div>
        <div class="help-faq">
          <details><summary>How do I log into my email?</summary><ol>
            <li>Open your email website, for example mail.google.com or outlook.com.</li>
            <li>Click the box for your email address and type it in.</li>
            <li>Click Next. Then type your password and click Sign in.</li>
            <li>If Satrine asks to save the password, click Save password. If you forgot it, open Help &amp; Support, then Forgotten password help.</li>
          </ol></details>
          <details><summary>Where did my download go?</summary><ol>
            <li>Click the Downloads button in the toolbar, or Downloads on the Easy bar.</li>
            <li>Find the file in the list. Click Open File to open it, or Show in Folder to see it in File Explorer. If it stopped, click Try Again.</li>
            <li>If a file was blocked, Satrine shows a warning. Only keep a download if you trust the website and know the file is safe.</li>
          </ol></details>
          <details><summary>How do I save a website?</summary><ol>
            <li>Open the website you want to keep.</li>
            <li>Click the star in the address bar. The star turns gold.</li>
            <li>The website now appears on your bookmarks bar and in Bookmarks. To remove it, click the gold star again.</li>
          </ol></details>
          <details><summary>Why is this website asking for my password?</summary><p>A website asks for your password to check that it is really you, usually when you sign in or open a private account. Type your password only on a website you trust. Satrine shows the address at the top. If you did not expect the question, or the address looks strange, close the page and open the website by typing its address yourself. Satrine AI and helpers never need your password.</p></details>
          <details><summary>How do I make the text bigger?</summary><ol>
            <li>Click Help &amp; Support, then choose Reading Comfort. Or open Settings from the menu button.</li>
            <li>Click SMALL, NORMAL, LARGE or EXTRA LARGE. The change is shown at once.</li>
            <li>You can also hold Ctrl and press + to zoom a page, and Ctrl and 0 to reset it. Ctrl and - makes it smaller.</li>
          </ol></details>
          <details><summary>How do I get back to the website I was visiting?</summary><ol>
            <li>Click the Back arrow at the top left, or press Alt and Left arrow.</li>
            <li>If you closed the tab by mistake, open the menu, click Satrine Rescue, then Restore recently closed tabs.</li>
          </ol></details>
          <details><summary>Why am I seeing a warning?</summary><p>Satrine Safe Browsing shows a warning when an address or page looks like a phishing site, a fake support page, a harmful download or an unsafe redirect. Read the short reason on the warning. If you are not sure, click Go back to safety. Never enter a password or payment details on a page that scared you. Type the website address yourself instead.</p></details>
        </div>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><span class="hint">Press F1 at any time to open Help &amp; Support.</span></div>
    </div>`;
  }

  function renderForgotModal() {
    const st = forgotState;
    const active = activeTab();
    const activeWeb = active && !active.newTab && !active.private && /^https?:/i.test(active.url);
    let resultPart = '';
    if (st && st.loading) {
      resultPart = '<div class="loading-state"><div class="spin"></div>Checking Satrine Vault for saved logins...</div>';
    } else if (st && st.error) {
      resultPart = `<div class="form-error">${esc(st.error)}</div>`;
      if (st.locked) resultPart += `<div class="button-row"><button type="button" class="btn primary small" data-action="open-passwords">Unlock Password Vault</button><span class="pw-note">Your master password is needed before Satrine can look for saved logins. Recovery steps still work without it.</span></div>`;
    } else if (st && st.result) {
      const r = st.result;
      const guide = r.guide || {};
      const accounts = (r.entries || []).map((entry) => {
        const disabled = !r.canAutofillOnActiveTab;
        const why = disabled ? (r.autofillHint || 'Open this website in the current normal tab to use Autofill.') : '';
        return `<div class="forgot-account">
          <span class="row-favicon" style="--h:${hueFor(entry.host)};width:32px;height:32px;font-size:13px">${esc(siteLetter(entry.site || r.host, entry.host))}</span>
          <div class="row-main"><div class="row-title">${esc(entry.username || 'No user name saved')}</div><div class="row-sub">${esc(entry.site || entry.host)} · ${esc(entry.host)}</div>${why ? `<div class="row-sub" style="color:var(--amber2)">${esc(why)}</div>` : ''}</div>
          <button type="button" class="btn small primary" data-action="forgot-fill" data-forgot-host="${esc(entry.host)}" data-forgot-user="${esc(entry.username || '')}" ${disabled ? 'disabled' : ''}>Autofill login</button>
        </div>`;
      }).join('');
      let accountsPart = '';
      if (r.locked) {
        accountsPart = `<div class="vault-warning"><strong>Unlock the Password Vault to check saved user names</strong><p>Your saved logins are locked. Unlock the vault to see matching user names and fill the login automatically. The official recovery steps below work without unlocking.</p><div class="button-row"><button type="button" class="btn primary small" data-action="open-passwords">Unlock Password Vault</button></div></div>`;
      } else {
        accountsPart = accounts
          ? `<div style="margin-bottom:10px">${accounts}</div>`
          : `<div class="forgot-note"><strong>No saved login was found for ${esc(r.name || r.host)}.</strong>${r.passwordManagementOff ? ' Password management is turned off in Settings.' : ''} You can still get back in with the official recovery steps below. If you save a new password later, Satrine can offer to remember it for you.</div>`;
      }
      const notes = (guide.safetyNotes || []).map((n) => `<div class="forgot-note">${esc(n)}</div>`).join('');
      const steps = (guide.steps || []).map((s) => `<li>${esc(s)}</li>`).join('');
      resultPart = `
        <div class="forgot-site-box"><strong>${esc(r.name || r.host)}</strong><p>Website identified: ${esc(r.host)}${r.known ? ' · official recovery details are built into Satrine' : ' · no built-in recovery page for this website, so the steps below explain how to find the official one'}</p></div>
        ${accountsPart}
        <div class="forgot-site-box"><strong>How to recover your account</strong><ol class="forgot-steps">${steps}</ol>
          <div class="button-row" style="margin-top:10px">
            ${guide.recoveryUrl ? `<button type="button" class="btn primary small" data-open-url="${esc(guide.recoveryUrl)}">Open official recovery page</button>` : ''}
            ${guide.loginUrl ? `<button type="button" class="btn small" data-open-url="${esc(guide.loginUrl)}">Open ${esc(guide.name || 'website')}</button>` : ''}
          </div>
          <p class="forgot-note" style="margin-bottom:0">${esc(guide.officialNote || 'Always check the address bar. Type the website address yourself if you are not sure.')}</p>
        </div>
        ${notes}`;
    } else {
      resultPart = '<p class="firstrun-note">Type the website you are trying to sign in to, then click Check saved logins. Satrine looks only on this computer and never sends your saved logins to Satrine AI or anyone else.</p>';
    }
    return `<div class="modal-card narrow">
      ${modalHeader('lock', '', 'Forgotten Password Assistant', 'Find a saved login or get simple steps to recover a website account')}
      <div class="modal-body">
        <div class="vault-toolbar">
          <div class="search-box" style="flex:1">${icon('search')}<input id="forgot-site" type="text" placeholder="Website, for example gmail.com" value="${esc(forgotInput)}" aria-label="Website you want to sign in to" autocomplete="off" spellcheck="false"></div>
          <button type="button" class="btn primary small" data-action="forgot-check">Check saved logins</button>
          ${activeWeb ? '<button type="button" class="btn small" data-action="forgot-use-current">Use this tab\'s website</button>' : ''}
        </div>
        ${resultPart}
        <p class="forgot-note" style="margin-bottom:0">Satrine never bypasses multifactor authentication, security checks or a website\'s recovery rules. It only fills a saved login when the website address matches exactly.</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-help">Help &amp; Support</button></div>
    </div>`;
  }

  function renderRescueModal() {
    const st = rescueState;
    let body = '';
    if (!st) {
      body = `<div class="loading-state"><div class="spin"></div>${rescueLoading ? 'Checking what Satrine can recover...' : 'Loading Satrine Rescue...'}</div>`;
      return `<div class="modal-card narrow">${modalHeader('shield', '', 'Satrine Rescue', 'Recover tabs, bookmarks and settings, and fix common browser problems')}<div class="modal-body">${body}</div><div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button></div></div>`;
    }
    const closedCount = (st.recentlyClosed || []).length;
    const prevCount = (st.previousSession && st.previousSession.count) || 0;
    const bmCount = (st.bookmarksBackup && st.bookmarksBackup.count) || 0;
    const last = st.lastSettingChange;
    const canUndo = Boolean(st.canUndoSetting && last);
    const showVal = (v) => (v === true ? 'On' : v === false ? 'Off' : typeof v === 'object' ? JSON.stringify(v) : String(v == null ? '' : v));
    let undoDesc = 'No setting changes have been recorded yet. Change a setting in Settings and it will appear here.';
    if (canUndo) {
      undoDesc = `Undo: change ${esc(last.label || last.key)} from ${esc(showVal(last.previous))} back to ${esc(showVal(last.next))}.`;
    }
    const err = st.currentError
      ? `<div class="rescue-error"><strong>${esc(st.currentError.title)}</strong><p>${esc(st.currentError.plain)}</p><ol>${(st.currentError.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>`
      : '';
    const loadError = st.error ? `<div class="form-error" role="alert">${esc(st.error)}</div>` : '';
    const common = (st.commonErrors || []).map((e) => `<details class="rescue-guide"><summary>${esc(e.title)}</summary><ol>${(e.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol></details>`).join('');
    const undoList = (st.undo && Array.isArray(st.undo.history) ? st.undo.history : []).map((item, index) => `<li>${esc(item.label || item.type)}${index === 0 ? ' <em>(next to undo)</em>' : ''}</li>`).join('');
    const canUndoLast = Boolean(st.undo && st.undo.canUndo);
    const lastUndoLabel = st.undo && st.undo.lastUndo ? st.undo.lastUndo.label : (last ? `Setting change: ${last.label || last.key}` : '');
    const confirmBlock = (action, text) => (rescueConfirm === action
      ? `<div class="rescue-confirm"><span>${esc(text)}</span><div class="button-row"><button type="button" class="btn small primary" data-action="rescue-confirm" data-confirm-action="${action}">Yes, continue</button><button type="button" class="btn small" data-action="rescue-confirm-cancel">Cancel</button></div></div>`
      : '');
    return `<div class="modal-card">
      ${modalHeader('shield', '', 'Satrine Rescue', 'Recover tabs, bookmarks and settings, and fix common browser problems')}
      <div class="modal-body">
        ${loadError}${err}
        <div class="rescue-grid">
          <div class="rescue-card"><strong>Recently closed tabs</strong><span>${closedCount ? `${closedCount} closed tab${closedCount === 1 ? '' : 's'} can be opened again.` : 'No recently closed tabs are waiting to be restored.'}</span><button type="button" class="btn small primary" data-action="rescue-restore-closed" ${closedCount ? '' : 'disabled'}>Restore closed tabs</button></div>
          <div class="rescue-card"><strong>Previous session</strong><span>${prevCount ? `${prevCount} tab${prevCount === 1 ? '' : 's'} from your last browsing session can be opened again. Private tabs are never restored.` : 'No earlier session with normal tabs was saved yet.'}</span><button type="button" class="btn small primary" data-action="rescue-restore-session" ${prevCount ? '' : 'disabled'}>Restore previous session</button></div>
          <div class="rescue-card"><strong>Saved bookmarks backup</strong><span>${bmCount ? `${bmCount} bookmark${bmCount === 1 ? '' : 's'} are in the automatic backup.` : 'No bookmark backup is stored yet. Satrine saves a backup when bookmarks change.'}</span><button type="button" class="btn small primary" data-action="rescue-restore-bookmarks" ${bmCount ? '' : 'disabled'}>Recover bookmarks</button></div>
          <div class="rescue-card"><strong>Undo a setting change</strong><span>${undoDesc}</span><button type="button" class="btn small" data-action="rescue-undo-setting" ${canUndo ? '' : 'disabled'}>Undo last setting change</button></div>
          <div class="rescue-card"><strong>Undo almost everything</strong><span>${canUndoLast ? `Next to undo: ${esc(lastUndoLabel)}.` : 'No recent bookmark, history or setting change is waiting to be undone.'}${undoList ? `<ul class="rescue-undo-list">${undoList}</ul>` : ''}</span><button type="button" class="btn small primary" data-action="rescue-undo-last" ${canUndoLast ? '' : 'disabled'}>Undo last action</button></div>
        </div>
        <div class="section-title" style="margin-bottom:7px">Repair and reset tools</div>
        <div class="rescue-grid" style="margin-bottom:12px">
          <div class="rescue-card"><strong>Repair browser configuration</strong><span>Checks settings for missing or invalid values and repairs them. Tabs, bookmarks, history, passwords, cookies and files are not erased.</span><button type="button" class="btn small" data-action="rescue-repair-config">Check and repair</button></div>
          <div class="rescue-card"><strong>Reset Reading Comfort</strong><span>Sets text size, interface size, spacing, readable font, high contrast, reduced motion and navigation layout back to Normal. Tabs, favorites and passwords are not changed.</span><button type="button" class="btn small" data-action="rescue-reset-accessibility" ${rescueConfirm === 'reset-accessibility' ? 'disabled' : ''}>Reset Reading Comfort...</button>${confirmBlock('reset-accessibility', 'Reset Reading Comfort settings to Normal now? You can undo each change in Satrine Rescue or turn it back on in Reading Comfort.')}</div>
          <div class="rescue-card"><strong>Reset privacy and homepage settings</strong><span>Sets Remember Me, HTTPS-Only, tracker blocking, tracking parameter removal, browser messages, homepage suggestion learning, weather city and dashboard cards back to private defaults. Saved passwords, cookies and favorites are not erased.</span><button type="button" class="btn small danger" data-action="rescue-reset-privacy" ${rescueConfirm === 'reset-privacy' ? 'disabled' : ''}>Reset privacy settings...</button>${confirmBlock('reset-privacy', 'Reset privacy and homepage settings to their private defaults now? Saved passwords, cookies and favorites will not be erased.')}</div>
          <div class="rescue-card"><strong>Find previous downloads</strong><span>Open the Downloads list to see files from this session, open a file, show it in its folder or try a failed download again.</span><button type="button" class="btn small" data-action="open-downloads">Open Downloads</button></div>
        </div>
        <div class="section-title" style="margin-bottom:7px">Quick fixes</div>
        <div class="rescue-grid" style="margin-bottom:12px">
          <div class="rescue-card"><strong>Text is too small</strong><span>Make text and buttons bigger in Settings. Easy Mode also makes the main buttons larger.</span><button type="button" class="btn small" data-action="open-settings">Open accessibility settings</button></div>
          <div class="rescue-card"><strong>A download is missing</strong><span>Open the Downloads list to find a saved file or show it in its folder.</span><div class="button-row"><button type="button" class="btn small" data-action="open-downloads">Open Downloads</button><button type="button" class="btn small" data-action="rescue-open-folder">Open downloads folder</button></div></div>
          <div class="rescue-card"><strong>Pages look broken or zoomed</strong><span>Reload every normal tab and reset page zoom to 100%.</span><div class="button-row"><button type="button" class="btn small" data-action="rescue-reset-zoom">Reset zoom</button><button type="button" class="btn small" data-action="rescue-reload-tabs">Reload tabs</button></div></div>
          <div class="rescue-card"><strong>Tor or Free VPN will not connect</strong><span>Retry the Tor connection. Some websites block Tor, so the Tor shield can be turned off in Settings if you trust the site.</span><div class="button-row"><button type="button" class="btn small" data-action="rescue-retry-tor">Retry Tor</button><button type="button" class="btn small" data-action="rescue-fresh-tab">Open a fresh tab</button></div></div>
        </div>
        <div class="section-title" style="margin-bottom:7px">Step-by-step repair guides</div>
        <details class="rescue-guide"><summary>A website will not open</summary><ol>
          <li>Check the address for spelling mistakes.</li>
          <li>Click the Reload button, or press Ctrl and R.</li>
          <li>Wait a moment. Some websites are slow or temporarily down.</li>
          <li>If the Tor shield is on, that website may block Tor. Try again with Tor off only if you trust the website, or use Free VPN.</li>
          <li>Open a fresh tab and try the address again.</li>
        </ol></details>
        <details class="rescue-guide"><summary>The browser feels slow or frozen</summary><ol>
          <li>Close tabs you do not need. Each tab uses memory.</li>
          <li>Open Downloads and clear finished downloads from the list.</li>
          <li>Turn off Tor or Free VPN if you do not need them; both add a little delay.</li>
          <li>Reload the page. If the window still does not respond, close Satrine and open it again. Your bookmarks, settings, history and vault stay saved.</li>
        </ol></details>
        <details class="rescue-guide"><summary>I cannot sign in to a website</summary><ol>
          <li>Open Forgotten Password Assistant from Help &amp; Support.</li>
          <li>Check whether a saved login matches the website.</li>
          <li>If there is no match, use the official recovery button on the website. Satrine never bypasses 2FA or security checks.</li>
        </ol></details>
        <div class="section-title" style="margin:12px 0 7px">What common error messages mean</div>
        ${common}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="rescue-refresh">Refresh rescue info</button><button type="button" class="btn" data-action="open-help">Help &amp; Support</button></div>
    </div>`;
  }

  function renderRememberModal() {
    const st = rememberState;
    const rememberOn = (st && typeof st.rememberMe === 'boolean') ? st.rememberMe : state.settings.rememberMe !== false;
    const warning = `<div class="remember-warning"><strong>How Remember Me works</strong><span>When Remember Me is on, Satrine keeps website cookies so you stay signed in until the website ends your session. When it is off, Satrine removes untrusted session cookies when the browser restarts. Persistent cookies and trusted websites are kept. Each website still decides when a session expires; Satrine never promises permanent sign-in.</span></div>`;
    let body = '';
    if (!st) {
      body = `<div class="loading-state"><div class="spin"></div>${rememberLoading ? 'Reading website cookies...' : 'Loading website sessions...'}</div>`;
    } else if (st.error) {
      body = `<div class="form-error">${esc(st.error)}</div><div class="button-row"><button type="button" class="btn small" data-action="remember-refresh">Try again</button></div>`;
    } else {
      const sites = st.sites || [];
      const rows = sites.map((site) => `<div class="remember-row">
        <span class="row-favicon" style="--h:${hueFor(site.domain)};width:32px;height:32px;font-size:13px">${esc(String(site.domain || '?').slice(0, 1).toUpperCase())}</span>
        <div class="row-main"><div class="row-title">${esc(site.domain)} ${site.trusted ? '<span class="remember-badge">Trusted</span>' : ''}</div><div class="row-sub">${site.count} cookie${site.count === 1 ? '' : 's'} · ${site.sessionCount} end when the session closes · ${site.persistentCount} saved until the website expires them</div></div>
        <label class="vault-check" title="Trusted websites keep session cookies when Remember Me is off"><input type="checkbox" data-remember-trust="${esc(site.domain)}" ${site.trusted ? 'checked' : ''}> Trusted</label>
        <button type="button" class="btn small danger" data-remember-clear="${esc(site.domain)}">Clear site</button>
      </div>`).join('');
      body = `
        <div class="setting-row">
          <div class="setting-label"><span class="name">Remember Me</span><span class="help">Keep website login sessions when supported. Turning this off shows a warning first and keeps trusted sites signed in.</span></div>
          <div class="setting-control"><label class="switch"><input id="remember-me-toggle" type="checkbox" data-setting="rememberMe" aria-label="Remember Me" ${rememberOn ? 'checked' : ''}><span class="slider"></span></label></div>
        </div>
        <div class="vault-toolbar" style="margin-top:10px"><span class="pw-note">${st.totalCookies || 0} cookie${st.totalCookies === 1 ? '' : 's'} on ${sites.length} website${sites.length === 1 ? '' : 's'}${rememberOn ? '' : ' · Remember Me is off'}</span><span style="flex:1"></span><button type="button" class="btn small" data-action="remember-refresh">Refresh list</button><button type="button" class="btn small danger" data-action="remember-clear-all" ${sites.length ? '' : 'disabled'}>Clear all cookies</button></div>
        ${sites.length ? `<div class="list">${rows}</div>` : emptyState('globe', 'No website cookies yet', 'When you sign in to a website, its cookies appear here so you can see them, trust the site, or clear them.')}
        <p class="forgot-note" style="margin-bottom:0">Clearing a website signs you out of it. Satrine never deletes cookies without asking, and never sees the secret values inside cookies.</p>`;
    }
    return `<div class="modal-card narrow">
      ${modalHeader('clock', '', 'Remember Me & Website Sessions', 'Stay signed in on websites you trust, and stay in control of cookies')}
      <div class="modal-body">${warning}${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-help">Help &amp; Support</button></div>
    </div>`;
  }

  function renderFamilyAssistModal() {
    const info = assistInfo;
    const forbidden = ['Saved passwords', 'Private tabs and history', 'Financial accounts', 'Cookies and form data'];
    const guarantee = `<div class="assist-guarantee"><strong>Your rules:</strong> helpers only get the permissions you approve. They never get automatic access to saved passwords, private browsing information, cookies or financial accounts. You can stop sharing or revoke access at any time.</div><div class="assist-forbidden">${forbidden.map((f) => `<span>Never shared: ${esc(f)}</span>`).join('')}</div>`;
    let inner = '';
    if (!info) {
      inner = `<div class="loading-state"><div class="spin"></div>${assistLoading ? 'Loading Family Assist...' : 'Loading Family Assist...'}</div>`;
    } else {
      const invite = info.invite;
      const sharing = Boolean(info.sharing);
      const helperName = (info.share && info.share.helperName) || (invite && invite.helperName) || 'your helper';
      const when = (ts) => { const n = Number(ts); if (!n) return ''; try { return new Date(n).toLocaleString(); } catch (_) { return ''; } };
      const err = assistError ? `<div class="form-error">${esc(assistError)}</div>` : '';
      let invitePart = '';
      if (invite) {
        const perms = invite.permissions || {};
        const permLabels = [
          ['screenShare', 'View my screen while I approve it', 'You approve screen sharing before it starts. A live preview stays on this computer so you can see what is shown.'],
          ['setupHelp', 'Help me set up the browser', 'A helper may guide you through setup steps. They cannot change settings or passwords without you doing it.'],
          ['troubleshooting', 'Help me fix browser problems', 'A helper may suggest troubleshooting steps. You stay in control of every action.'],
        ];
        const permRows = permLabels.map(([key, label, desc]) => `<label class="assist-perm"><input type="checkbox" data-assist-perm="${key}" ${perms[key] ? 'checked' : ''} ${key === 'screenShare' && sharing ? 'disabled' : ''}><span>${esc(label)}<small>${esc(desc)}</small></span></label>`).join('');
        invitePart = `<div class="assist-invite-box">
          <div><strong>Invite for ${esc(invite.helperName || 'trusted helper')}</strong>${invite.createdAt ? ` · created ${esc(when(invite.createdAt))}` : ''}</div>
          <div class="assist-code" id="assist-code">${esc(invite.code)}</div>
          <div class="button-row"><button type="button" class="btn small" data-action="assist-copy-code">Copy invite code</button></div>
          <p class="pw-note">Share this code only with the helper you trust. An invite is not a password and gives no access to saved logins.</p>
        </div>
        <div class="section-title" style="margin-bottom:7px">Permissions for this helper</div>
        <div class="assist-perms">${permRows}</div>
        <div class="button-row" style="margin-bottom:12px">
          ${sharing ? '<button type="button" class="btn danger" data-action="assist-stop-share">Stop sharing</button>' : `<button type="button" class="btn primary" data-action="assist-start-share" ${perms.screenShare ? '' : 'disabled'}>Share my screen...</button>`}
          <button type="button" class="btn danger" data-action="assist-revoke">Revoke access</button>
          <span class="pw-note">${sharing ? `Screen sharing is ON for ${esc(helperName)}. Use the banner or this button to stop it.` : 'Starting screen sharing always opens a Windows approval prompt. Cancel it to share nothing. Satrine has no remote relay; the preview stays on this computer.'}</span>
        </div>`;
      } else {
        const p = assistDraft.permissions;
        const draftPerm = (key, label, desc) => `<label class="assist-perm"><input type="checkbox" data-assist-draft-perm="${key}" ${p[key] ? 'checked' : ''}><span>${esc(label)}<small>${esc(desc)}</small></span></label>`;
        invitePart = `<div class="pw-form">
          <div class="pw-form-title">Invite a trusted helper</div>
          <div class="pw-grid"><label>Helper name<input id="assist-name" type="text" placeholder="For example: Maria (daughter)" value="${esc(assistDraft.helperName || '')}" autocomplete="off"></label></div>
          <div class="assist-perms">
            ${draftPerm('screenShare', 'View my screen while I approve it', 'You approve screen sharing before it starts. A live preview stays on this computer so you can see what is shown.')}
            ${draftPerm('setupHelp', 'Help me set up the browser', 'A helper may guide you through setup steps.')}
            ${draftPerm('troubleshooting', 'Help me fix browser problems', 'A helper may suggest troubleshooting steps.')}
          </div>
          <div class="button-row"><button type="button" class="btn primary small" data-action="assist-create">Create invite code</button><span class="pw-note">Only invite someone you trust, like a family member or friend. You can revoke access at any time.</span></div>
        </div>`;
      }
      const history = (info.history || []).slice(0, 10).map((h) => `<div class="assist-history-row"><span>${esc(h.helperName || 'Helper')} · ${esc(h.action || '')}</span><span>${esc(when(h.at))}</span></div>`).join('');
      inner = `${err}${invitePart}${history ? `<div class="section-title" style="margin:12px 0 4px">Recent Family Assist activity</div><div class="assist-history">${history}</div>` : ''}`;
    }
    return `<div class="modal-card narrow">
      ${modalHeader('globe', '', 'Satrine Family Assist', 'Invite a trusted helper and choose exactly what they may help with')}
      <div class="modal-body">${guarantee}${inner}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-help">Help &amp; Support</button></div>
    </div>`;
  }

  // -------------------------------------------------------------------------
  // Render: modal views
  // -------------------------------------------------------------------------
  function modalHeader(iconName, iconClass, title, subtitle) {
    return `<div class="modal-head">
      <div class="modal-icon ${iconClass}">${icon(iconName)}</div>
      <div class="modal-titles"><h2>${esc(title)}</h2><p>${esc(subtitle)}</p></div>
      <button type="button" class="icon-btn" data-close-modal title="Close (Esc)" aria-label="Close">${icon('x')}</button>
    </div>`;
  }

  function emptyState(iconName, title, text, action = '') {
    return `<div class="empty-state">
      <div class="empty-icon">${icon(iconName)}</div>
      <h3>${esc(title)}</h3><p>${esc(text)}</p>${action}
    </div>`;
  }

  // Remembers the chosen Clear range while the History dialog is open, so a background rebuild keeps it.
  let historyClearRange = 'all';
  function renderHistoryModal() {
    const query = (modal.query || '').trim().toLowerCase();
    const items = state.history.filter((h) => !query
      || h.title.toLowerCase().includes(query) || h.url.toLowerCase().includes(query));
    const rows = items.map((h) => {
      const title = h.title || hostOf(h.url) || h.url;
      return `<div class="list-row">
        <span class="row-favicon" style="--h:${hueFor(hostOf(h.url) || title)}">${esc(siteLetter(title, h.url))}</span>
        <div class="row-main">
          <button type="button" class="row-title" data-open-url="${esc(h.url)}" title="${esc(h.url)}">${esc(title)}</button>
          <div class="row-sub">${esc(h.url)}</div>
        </div>
        <span class="row-meta">${esc(formatTime(h.visitedAt))}</span>
        <button type="button" class="row-x" data-remove-history="${esc(h.id)}" title="Remove from history" aria-label="Remove from history">${icon('x')}</button>
      </div>`;
    }).join('');

    const toolbar = `<div class="toolbar-row">
      <div class="search-box">${icon('search')}<input id="modal-search" type="text" data-modal-search placeholder="Search history" value="${esc(modal.query || '')}" autocomplete="off" spellcheck="false"></div>
      <button type="button" class="btn" data-action="open-where-was-i">${icon('clock')} Where Was I?</button>
      <label class="history-range-label" for="history-clear-range">Clear</label>
      <select id="history-clear-range" aria-label="Which history to clear">
        ${[['all', 'All time'], ['hour', 'Last hour'], ['day', 'Last 24 hours'], ['week', 'Last 7 days'], ['month', 'Last 4 weeks']].map(([id, label]) => `<option value="${id}" ${historyClearRange === id ? 'selected' : ''}>${label}</option>`).join('')}
      </select>
      <button type="button" class="btn danger" data-action="history-clear" ${state.history.length ? '' : 'disabled'}>${icon('trash')} Clear history</button>
    </div>`;

    let content;
    if (!state.history.length) {
      content = emptyState('clock', 'No history yet', 'Pages you visit are listed here. Private tabs never appear in history.');
    } else if (!items.length) {
      content = emptyState('search', 'No matches', `No history entries match “${modal.query}”.`);
    } else {
      content = `<div class="list">${rows}</div>`;
    }

    return `<div class="modal-card">${modalHeader('clock', '', 'History', `${state.history.length} visits · stored only on this computer`)}
      <div class="modal-body">${toolbar}${content}</div></div>`;
  }

  function renderBookmarksModal() {
    const query = (modal.query || '').trim().toLowerCase();
    const items = state.bookmarks.filter((b) => !query
      || b.title.toLowerCase().includes(query) || b.url.toLowerCase().includes(query)
      || (b.folder || '').toLowerCase().includes(query));
    const rows = items.map((b) => {
      const title = b.title || hostOf(b.url) || b.url;
      const index = state.bookmarks.findIndex((x) => x.id === b.id);
      const editing = bookmarkEditId === b.id;
      // A background state update can rebuild this dialog while a favorite is being edited.
      // Read the values already in the form first so unsaved words are never replaced by old data.
      const editField = (suffix, fallback) => {
        const el = editing ? document.getElementById(`bm-edit-${suffix}-${b.id}`) : null;
        return el && typeof el.value === 'string' ? el.value : fallback;
      };
      const editHome = editing ? document.getElementById(`bm-edit-home-${b.id}`) : null;
      const draftTitle = editField('title', title);
      const draftUrl = editField('url', b.url);
      const draftFolder = editField('folder', b.folder || 'Bookmarks Bar');
      const draftIcon = editField('icon', b.icon || '');
      const draftOnHome = editHome ? editHome.checked : Boolean(b.onHome);
      const main = editing
        ? `<div class="bm-edit" data-bookmark-edit-form="${esc(b.id)}">
            <div class="bm-edit-grid">
              <label>Name<input id="bm-edit-title-${esc(b.id)}" type="text" value="${esc(draftTitle)}" maxlength="300" autocomplete="off"></label>
              <label>Web address<input id="bm-edit-url-${esc(b.id)}" type="text" value="${esc(draftUrl)}" spellcheck="false" autocomplete="off"></label>
              <label>Folder<input id="bm-edit-folder-${esc(b.id)}" type="text" value="${esc(draftFolder)}" maxlength="80" autocomplete="off"></label>
              <label>Icon (1–2 letters)<input id="bm-edit-icon-${esc(b.id)}" type="text" value="${esc(draftIcon)}" maxlength="2" autocomplete="off"></label>
            </div>
            <label class="bm-edit-home"><input id="bm-edit-home-${esc(b.id)}" type="checkbox" ${draftOnHome ? 'checked' : ''}> Show on my homepage</label>
            <div class="button-row"><button type="button" class="btn small primary" data-action="bookmark-edit-save" data-bookmark-id="${esc(b.id)}">Save changes</button><button type="button" class="btn small" data-action="bookmark-edit-cancel">Cancel</button></div>
          </div>`
        : `<div class="row-main">
            <button type="button" class="row-title" data-open-url="${esc(b.url)}" title="${esc(b.url)}">${esc(title)}</button>
            <div class="row-sub">${esc(b.url)}</div>
          </div>
          <span class="row-meta" title="${esc(b.folder || '')}">${esc(b.folder || '')}${b.onHome ? ' · On homepage' : ''}</span>
          <div class="row-actions">
            ${b.onHome ? '' : `<button type="button" class="btn small" data-action="bookmark-toggle-home" data-bookmark-id="${esc(b.id)}" title="Show this favorite on the New Tab and Easy Mode home screen">Show on homepage</button>`}
            <button type="button" class="icon-btn small" data-bookmark-move="${esc(b.id)}" data-direction="up" title="Move up" aria-label="Move favorite up" ${index <= 0 ? 'disabled' : ''}>${icon('chevron-left')}</button>
            <button type="button" class="icon-btn small" data-bookmark-move="${esc(b.id)}" data-direction="down" title="Move down" aria-label="Move favorite down" ${index >= state.bookmarks.length - 1 ? 'disabled' : ''}>${icon('chevron-right')}</button>
            <button type="button" class="icon-btn small" data-action="bookmark-edit" data-bookmark-id="${esc(b.id)}" title="Rename or edit favorite" aria-label="Edit favorite">${icon('sliders')}</button>
            <button type="button" class="icon-btn small" data-open-url="${esc(b.url)}" data-new-tab="1" title="Open in new tab" aria-label="Open in new tab">${icon('external')}</button>
            <button type="button" class="row-x" data-remove-bookmark="${esc(b.id)}" title="Delete bookmark" aria-label="Delete bookmark">${icon('trash')}</button>
          </div>`;
      return `<div class="list-row${editing ? ' editing' : ''}" data-bookmark-row="${esc(b.id)}">
        ${bookmarkBadgeHtml(title, b.url, b.icon, 'row-favicon')}
        ${main}
      </div>`;
    }).join('');

    const toolbar = `<div class="toolbar-row">
      <div class="search-box">${icon('search')}<input id="modal-search" type="text" data-modal-search placeholder="Search bookmarks" value="${esc(modal.query || '')}" autocomplete="off" spellcheck="false"></div>
      <button type="button" class="btn purple" data-action="open-import">${icon('download')} Import bookmarks</button>
    </div>`;

    // Keep the half-filled add form across background UI updates, so a status change never clears it.
    const addDraft = (modal && modal.addDraft) || { url: '', title: '', folder: (modal && modal.folderDraft) || 'Bookmarks Bar', icon: '', onHome: false };
    const addRow = `<div class="quick-add bm-add">
      <input id="bm-add-url" type="text" placeholder="Web address, e.g. https://example.com" value="${esc(addDraft.url || '')}" spellcheck="false" autocomplete="off" aria-label="Bookmark web address">
      <input id="bm-add-title" type="text" placeholder="Name you will recognize" value="${esc(addDraft.title || '')}" autocomplete="off" aria-label="Bookmark title">
      <input id="bm-add-folder" type="text" placeholder="Folder" value="${esc(addDraft.folder || 'Bookmarks Bar')}" autocomplete="off" aria-label="Bookmark folder">
      <input id="bm-add-icon" type="text" placeholder="Icon (1–2 letters)" value="${esc(addDraft.icon || '')}" maxlength="2" autocomplete="off" aria-label="Favorite icon (one or two letters)">
      <label class="bm-add-home"><input id="bm-add-home" type="checkbox" ${addDraft.onHome ? 'checked' : ''}> Show on my homepage</label>
      <button type="button" class="btn primary small" data-action="add-bookmark">${icon('plus')} Add favorite</button>
    </div>`;

    let content;
    if (!state.bookmarks.length) {
      content = emptyState('bookmarks', 'No bookmarks yet',
        'Bookmark a page with the star in the address bar, add one with the form above, or import bookmarks and history from another browser profile.',
        `<button type="button" class="btn purple" data-action="open-import">${icon('download')} Import bookmarks</button>`);
    } else if (!items.length) {
      content = emptyState('search', 'No matches', `No bookmarks match “${modal.query}”.`);
    } else {
      content = `<div class="list">${rows}</div>`;
    }

    return `<div class="modal-card">${modalHeader('bookmarks', '', 'Bookmarks', `${state.bookmarks.length} bookmarks · stored only on this computer`)}
      <div class="modal-body">${toolbar}${addRow}${content}</div></div>`;
  }

  function downloadStatusText(d) {
    if (d.state === 'completed') return 'Completed';
    if (d.state === 'progressing') {
      if (d.totalBytes > 0) return `${Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100))}%`;
      return 'Downloading...';
    }
    if (d.state === 'cancelled') return 'Cancelled';
    if (d.state === 'interrupted') return 'Interrupted';
    return d.state || 'Unknown';
  }

  function renderDownloadsModal() {
    const categories = ['All', 'Pictures', 'Documents', 'Videos', 'Music', 'Other Files'];
    const categoryOf = (d) => (d.category && categories.includes(d.category) ? d.category : 'Other Files');
    const visible = state.downloads.filter((d) => downloadsFilter === 'All' || categoryOf(d) === downloadsFilter);
    const rows = visible.map((d) => {
      const pct = d.state === 'completed' ? 100
        : d.totalBytes > 0 ? Math.min(100, Math.round((d.receivedBytes / d.totalBytes) * 100))
          : (d.state === 'progressing' ? 8 : 0);
      const received = formatBytes(d.receivedBytes);
      const total = formatBytes(d.totalBytes);
      const status = d.private ? `${downloadStatusText(d)} · private tab` : downloadStatusText(d);
      const sizeText = total ? `${received || '0 B'} of ${total}` : (received || '');
      const hasRealPath = Boolean(d.path) && d.path !== '__cancelled__' && d.path !== '__blocked__';
      const canRetry = Boolean(d.url) && d.state !== 'completed' && d.state !== 'progressing' && !(d.state === 'cancelled' && d.safety);
      const friendly = d.friendly || downloadStatusText(d);
      return `<div class="dl-row ${esc(d.state)}" data-download-row="${esc(d.id)}">
        <div class="dl-icon">${icon('download')}</div>
        <div class="dl-main">
          <div class="dl-name">${esc(d.filename)}</div>
          <div class="dl-friendly">${esc(friendly)}</div>
          <div class="dl-meta">${esc(status)}${sizeText ? ` · ${esc(sizeText)}` : ''}${hasRealPath ? ` · ${esc(d.path)}` : ''}${d.category ? ` · ${esc(d.category)}` : ''}</div>
          <div class="dl-bar"><span style="width:${pct}%"></span></div>
        </div>
        <div class="dl-actions">
          ${d.state === 'completed' ? `<button type="button" class="btn primary" data-download-open="${esc(d.id)}">Open File</button>` : ''}
          ${hasRealPath && d.state === 'completed' ? `<button type="button" class="btn" data-download-show="${esc(d.id)}">Show in Folder</button>` : ''}
          ${canRetry ? `<button type="button" class="btn primary" data-download-retry="${esc(d.id)}">Try Again</button>` : ''}
          ${d.state !== 'progressing' ? `<button type="button" class="btn" data-download-remove="${esc(d.id)}">Remove from List</button>` : ''}
        </div>
      </div>`;
    }).join('');

    const chips = `<div class="dl-filters" role="group" aria-label="Download types">
      ${categories.map((cat) => {
        const count = cat === 'All' ? state.downloads.length : state.downloads.filter((d) => categoryOf(d) === cat).length;
        return `<button type="button" class="dl-filter${downloadsFilter === cat ? ' active' : ''}" data-download-filter="${esc(cat)}" aria-pressed="${downloadsFilter === cat ? 'true' : 'false'}">${esc(cat)} (${count})</button>`;
      }).join('')}
    </div>`;

    const downloadDir = (state.info && state.info.downloadDir) || '';
    const saveOptions = `<div class="save-options">
      <div class="save-options-row">
        <div class="save-options-main"><span class="save-label">Save downloaded files to</span><code class="folder-path">${esc(downloadDir)}</code></div>
        <button type="button" class="btn small" data-action="choose-download-dir">Change folder</button>
      </div>
      <div class="save-options-row">
        <div class="save-options-main"><span class="save-label">Ask where to save each file</span><span class="save-help">When on, Windows shows a Save As window for every download.</span></div>
        <label class="switch"><input id="setting-askDownloadLocation" type="checkbox" data-setting="askDownloadLocation" ${state.settings.askDownloadLocation ? 'checked' : ''} aria-label="Ask where to save each file"><span class="slider"></span></label>
      </div>
    </div>`;

    const toolbar = `<div class="toolbar-row">
      <span style="color:var(--muted);font-size:12px;flex:1">Files are never opened automatically. Choose Open File when you trust the file.</span>
      <button type="button" class="btn" data-action="downloads-clear" ${state.downloads.length ? '' : 'disabled'}>${icon('trash')} Clear finished</button>
    </div>`;

    let content;
    if (!state.downloads.length) {
      content = emptyState('download', 'No downloads yet', 'Files you download appear here. Private tabs still save files when you choose to download them.');
    } else if (!visible.length) {
      content = emptyState('download', 'Nothing in this group yet', `No ${downloadsFilter.toLowerCase()} have been downloaded in this session. Choose All to see every file.`);
    } else {
      content = `<div class="list">${rows}</div>`;
    }

    return `<div class="modal-card">${modalHeader('download', 'downloads', 'Downloads', `${state.downloads.length} items in this session`)}
      <div class="modal-body">${saveOptions}${chips}${toolbar}${content}</div></div>`;
  }

  function renderImportModal() {
    let body;
    if (importState.loading) {
      body = `<div class="loading-state"><div class="spin"></div>Scanning installed browsers for profiles...</div>`;
    } else {
      const sources = importState.sources || [];
      const sourceBookmarks = (s) => (s.bookmarks != null ? s.bookmarks : (s.count || 0));
      const sourceHistory = (s) => (s.history || 0);
      const sourceSettings = (s) => (s.settings || 0);
      const sourcePasswords = (s) => (s.passwords || 0);
      const hasData = importSourceHasData;
      const importable = sources.filter((s) => hasData(s) && !s.error);
      const selectedCount = importable.filter((s) => importState.selected.has(s.id)).length;
      const allSelected = importable.length > 0 && selectedCount === importable.length;

      const sourceRows = sources.map((s) => {
        const bookmarksCount = sourceBookmarks(s);
        const historyCount = sourceHistory(s);
        const settingsCount = sourceSettings(s);
        const passwordsCount = sourcePasswords(s);
        const counts = [];
        if (bookmarksCount) counts.push(`${bookmarksCount} bookmark${bookmarksCount === 1 ? '' : 's'}`);
        if (historyCount) counts.push(`${historyCount} history`);
        if (settingsCount) counts.push(`${settingsCount} setting${settingsCount === 1 ? '' : 's'}`);
        if (passwordsCount) counts.push(`${passwordsCount} saved password${passwordsCount === 1 ? '' : 's'}`);
        return `<label class="import-source" for="import-src-${esc(s.id)}">
          <input id="import-src-${esc(s.id)}" type="checkbox" data-import-source="${esc(s.id)}" ${importState.selected.has(s.id) ? 'checked' : ''} ${importState.busy || s.error || !hasData(s) ? 'disabled' : ''}>
          <span class="src-icon" style="--h:${hueFor(s.browser)}">${esc((s.browser || '?').slice(0, 1).toUpperCase())}</span>
          <div class="src-main">
            <div class="src-name">${esc(s.browser)}</div>
            <div class="src-sub">${esc(s.profile || 'Default profile')} · ${s.error ? `Could not read this profile: ${esc(s.error)}` : 'read-only browser profile'}</div>
          </div>
          <span class="src-count ${s.error ? 'err' : ''}">${s.error ? 'Unreadable' : (counts.join(' · ') || 'Empty')}</span>
        </label>`;
      }).join('');

      const extras = [];
      if (importState.includeSettings) extras.push('settings');
      if (importState.includePasswords) extras.push('passwords');
      const importLabel = importState.busy
        ? 'Importing...'
        : (extras.length
          ? `Import ${selectedCount} profile${selectedCount === 1 ? '' : 's'} with ${extras.join(' & ')}`
          : `Import ${selectedCount} profile${selectedCount === 1 ? '' : 's'}`);

      const optionsPart = `<div class="import-options">
        <div class="import-options-title">Include profile data</div>
        <label class="import-option" for="import-opt-settings">
          <input id="import-opt-settings" type="checkbox" data-import-option="settings" ${importState.includeSettings ? 'checked' : ''} ${importState.busy ? 'disabled' : ''}>
          <span><span class="opt-name">Profile settings</span><span class="opt-help">Homepage, bookmarks bar, download folder and "Ask where to save each file" when the other browser has them. Tor and privacy settings are never imported.</span></span>
        </label>
        <label class="import-option" for="import-opt-passwords">
          <input id="import-opt-passwords" type="checkbox" data-import-option="passwords" ${importState.includePasswords ? 'checked' : ''} ${importState.busy ? 'disabled' : ''}>
          <span><span class="opt-name">Saved passwords</span><span class="opt-help">From Chrome, Edge, Brave, Vivaldi, Opera, Firefox, Waterfox, LibreWolf, Floorp and other Chromium or Firefox browsers. Imported logins go into your Password Vault. Some newer Chrome passwords with app-bound encryption cannot be read. Firefox profiles with a Primary Password cannot be read and are skipped.</span></span>
        </label>
        <div class="import-options-note">Tick both options to import the full profile: bookmarks, history, settings and saved passwords.</div>
      </div>`;

      let listPart;
      if (importState.error) {
        listPart = emptyState('info', 'Scan failed', importState.error,
          `<button type="button" class="btn" data-action="rescan-import">Try again</button>`);
      } else if (!sources.length) {
        listPart = emptyState('bookmarks', 'No browser profiles found',
          'Open each browser at least once so it creates its profile files, or import a bookmarks file (HTML, JSON or Firefox places.sqlite) below.');
      } else {
        listPart = `<div class="import-list">${sourceRows}</div>
          <div class="toolbar-row" style="margin-bottom:14px">
            <label for="import-all" style="display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12.5px;cursor:pointer">
              <input id="import-all" type="checkbox" data-import-all ${allSelected ? 'checked' : ''} ${importable.length && !importState.busy ? '' : 'disabled'} style="accent-color:var(--amber);width:15px;height:15px"> Select all profiles
            </label>
            <span style="flex:1"></span>
            <button type="button" class="btn primary" data-action="import-selected" ${selectedCount === 0 || importState.busy ? 'disabled' : ''}>${importLabel}</button>
          </div>`;
      }

      const resultPart = importState.result
        ? `<div class="import-result ok" role="status" aria-live="polite"><strong>Import Successful</strong><span>${esc(importState.result)}</span></div>`
        : '';
      body = `${resultPart}${optionsPart}${listPart}
        <div class="import-html-row">
          <p><strong>Import from a file</strong><br>Choose a bookmarks HTML export, a Chrome/Edge/Brave Bookmarks file, a Firefox bookmark backup (.json) or a Firefox places.sqlite file. This works for any browser.</p>
          <button type="button" class="btn" data-action="import-html" ${importState.busy ? 'disabled' : ''}>Import from file</button>
        </div>`;
    }

    return `<div class="modal-card">${modalHeader('download', 'import', 'Import browser profiles', 'Bring bookmarks, history, settings and saved passwords from your other browser profiles into Satrine. Other browsers are never changed.')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><span class="hint">Duplicate bookmarks with the same web address are removed before import, including duplicates already in Satrine; the first copy is kept. No bookmarks are cut off. Cookies are never imported. Saved passwords are imported only when you tick that option, into your encrypted vault.</span>
      <button type="button" class="btn" data-action="open-bookmarks">View bookmarks</button></div></div>`;
  }

  async function addBookmarkFromModal() {
    const urlEl = $('bm-add-url');
    const titleEl = $('bm-add-title');
    const folderEl = $('bm-add-folder');
    const iconEl = $('bm-add-icon');
    const homeEl = $('bm-add-home');
    if (!urlEl || !modal) return;
    const url = urlEl.value.trim();
    const title = titleEl ? titleEl.value.trim() : '';
    const folder = folderEl ? folderEl.value.trim() : '';
    const icon = iconEl ? iconEl.value.trim().slice(0, 2) : '';
    const onHome = homeEl ? homeEl.checked : false;
    if (!url) { showToast('Enter a web address first.', 'warning'); urlEl.focus(); return; }
    let res = null;
    try { res = await api.addBookmark(url, title, folder, { icon, onHome }); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) {
      showToast((res && res.error) || 'Could not add that bookmark.', 'error');
      return;
    }
    if (modal) modal.folderDraft = folder || 'Bookmarks Bar';
    if (modal) modal.addDraft = { url: '', title: '', folder: folder || 'Bookmarks Bar', icon: '', onHome: false };
    showToast(res.existed ? 'Bookmark updated.' : 'Bookmark added.', 'success');
    renderModal();
    const nextUrl = $('bm-add-url');
    if (nextUrl) { nextUrl.value = ''; nextUrl.focus(); }
    const nextTitle = $('bm-add-title');
    if (nextTitle) nextTitle.value = '';
  }

  function generatePassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
    const values = new Uint32Array(20);
    crypto.getRandomValues(values);
    return [...values].map((n) => chars[n % chars.length]).join('');
  }

  // One-time codes for saved logins: ask the main process for the current code while the
  // unlocked vault window is open. The refresh only paints the shown digits, so typing in the
  // form is never interrupted, and it does not count as vault activity for auto-lock.
  const vaultShowsTotpCodes = () => Boolean(modal && modal.type === 'passwords' && vaultStatus && vaultStatus.unlocked
    && (vaultEntries || []).some((entry) => entry.totp));
  const paintVaultTotpCodes = () => {
    els.modalRoot.querySelectorAll('[data-vault-totp-code]').forEach((node) => {
      const state = vaultTotpCodes[node.dataset.vaultTotpCode];
      node.textContent = state ? state.code : '------';
    });
    els.modalRoot.querySelectorAll('[data-vault-totp-time]').forEach((node) => {
      const state = vaultTotpCodes[node.dataset.vaultTotpTime];
      node.textContent = state ? `New code in ${state.secondsRemaining} s` : '';
    });
  };
  async function refreshVaultTotpCodes() {
    if (!vaultShowsTotpCodes()) return;
    for (const entry of vaultEntries.filter((item) => item.totp)) {
      let res = null;
      try { res = await api.vaultTotpCode(entry.id); } catch (_) { res = null; }
      if (res && res.ok && res.code) vaultTotpCodes[entry.id] = { code: res.code, secondsRemaining: res.secondsRemaining || 0, period: res.period || 30 };
      else delete vaultTotpCodes[entry.id];
    }
    paintVaultTotpCodes();
  }
  function syncVaultTotpTimer() {
    if (!vaultShowsTotpCodes()) {
      if (vaultTotpTimer) { clearInterval(vaultTotpTimer); vaultTotpTimer = null; }
      return;
    }
    if (!vaultTotpTimer) vaultTotpTimer = setInterval(() => { refreshVaultTotpCodes(); }, 1000);
    refreshVaultTotpCodes();
  }

  async function loadVaultStatus() {
    let res = null;
    try { res = await api.vaultStatus(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      vaultStatus = {
        hasLock: Boolean(res.hasLock),
        totpEnabled: Boolean(res.totpEnabled),
        unlocked: Boolean(res.unlocked),
        entryCount: res.entryCount || 0,
        error: null,
      };
      if (vaultStatus.unlocked) {
        let listRes = null;
        try { listRes = await api.vaultList(); } catch (err) { listRes = { ok: false, error: err.message }; }
        if (listRes && listRes.ok) {
          vaultEntries = listRes.entries || [];
          vaultLoadError = null;
        } else {
          vaultEntries = [];
          vaultLoadError = (listRes && listRes.error) || 'Could not load saved passwords.';
          if (listRes && listRes.locked) { vaultStatus.unlocked = false; vaultEntries = null; }
        }
      } else {
        vaultEntries = null;
        vaultLoadError = null;
      }
    } else {
      vaultStatus = { hasLock: false, totpEnabled: false, unlocked: false, entryCount: 0, error: (res && res.error) || 'Could not load the Password Vault.' };
      vaultEntries = null;
    }
    if (modal && modal.type === 'passwords') renderModal();
    if (vaultStatus && vaultStatus.hasLock) refreshVaultHello();
  }

  async function refreshVaultHello() {
    if (!vaultStatus || !vaultStatus.hasLock) {
      vaultHello = null;
      if (modal && modal.type === 'passwords') renderModal();
      return;
    }
    let res = null;
    try { res = await api.vaultHelloStatus(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      vaultHello = { available: Boolean(res.available), enabled: Boolean(res.enabled), reason: res.reason || '' };
    } else {
      vaultHello = { available: false, enabled: false, reason: (res && res.error) || 'Windows Hello could not be checked on this computer.' };
    }
    if (modal && modal.type === 'passwords') renderModal();
  }

  async function enableVaultHelloFromModal() {
    if (vaultHelloBusy) return;
    const passEl = $('vault-hello-pass');
    const password = passEl ? passEl.value : '';
    if (!password) { vaultHelloError = 'Enter your master password to turn on One-Tap Unlock.'; renderModal(); return; }
    vaultHelloBusy = true;
    vaultHelloError = '';
    renderModal();
    let res = null;
    try { res = await api.vaultHelloEnable(password); } catch (err) { res = { ok: false, error: err.message }; }
    vaultHelloBusy = false;
    if (!res || !res.ok) {
      vaultHelloError = (res && res.error) || 'Could not turn on One-Tap Unlock.';
      await refreshVaultHello();
      showToast(vaultHelloError, 'error');
      return;
    }
    vaultHello = { available: true, enabled: true, reason: '' };
    showToast('One-Tap Unlock is on. Use Windows Hello, PIN, fingerprint or face next time.', 'success');
    await loadVaultStatus();
  }

  async function disableVaultHelloFromModal() {
    if (vaultHelloBusy) return;
    vaultHelloBusy = true;
    vaultHelloError = '';
    renderModal();
    let res = null;
    try { res = await api.vaultHelloDisable(); } catch (err) { res = { ok: false, error: err.message }; }
    vaultHelloBusy = false;
    if (!res || !res.ok) {
      vaultHelloError = (res && res.error) || 'Could not turn off One-Tap Unlock.';
      renderModal();
      showToast(vaultHelloError, 'error');
      return;
    }
    if (vaultHello) vaultHello = { ...vaultHello, enabled: false };
    showToast('One-Tap Unlock is off. Your master password still unlocks the vault.', 'success');
    await loadVaultStatus();
  }

  async function unlockVaultWithHelloFromModal() {
    if (vaultHelloBusy) return;
    const codeEl = $('vault-unlock-code');
    const code = codeEl ? codeEl.value.trim() : '';
    if (vaultStatus && vaultStatus.totpEnabled && !/^\d{6}$/.test(code)) {
      vaultError = 'Enter the 6-digit code from your authenticator app before you use One-Tap Unlock.';
      renderModal();
      return;
    }
    vaultHelloBusy = true;
    vaultError = '';
    renderModal();
    let res = null;
    try { res = await api.vaultUnlockHello(code); } catch (err) { res = { ok: false, error: err.message }; }
    vaultHelloBusy = false;
    if (!res || !res.ok) {
      vaultError = (res && res.error) || 'One-Tap Unlock did not complete. Use your master password.';
      renderModal();
      return;
    }
    vaultRevealed = new Set();
    vaultEditingId = null;
    vaultTotpSetup = null;
    await loadVaultStatus();
    showToast('Password Vault unlocked with Windows Hello.', 'success');
  }

  async function exportVaultFromModal() {
    if (vaultHelloBusy) return;
    vaultHelloBusy = true;
    renderModal();
    let res = null;
    try { res = await api.vaultExportFile(); } catch (err) { res = { ok: false, error: err.message }; }
    vaultHelloBusy = false;
    renderModal();
    if (res && res.ok) showToast(`Exported ${res.count} saved login${res.count === 1 ? '' : 's'} to ${res.fileName}. Delete that file when you finish.`, 'success');
    else if (res && !res.canceled) showToast((res && res.error) || 'Could not export the Password Vault.', 'error');
  }

  async function importVaultFileFromModal() {
    if (vaultHelloBusy) return;
    vaultHelloBusy = true;
    renderModal();
    let res = null;
    try { res = await api.vaultImportFile(); } catch (err) { res = { ok: false, error: err.message }; }
    vaultHelloBusy = false;
    if (res && res.ok) {
      const parts = [`Imported ${res.imported} saved login${res.imported === 1 ? '' : 's'}`];
      if (res.skipped) parts.push(`· ${res.skipped} already in the vault`);
      if (res.failed) parts.push(`· ${res.failed} could not be saved`);
      showToast(parts.join(' '), 'success');
      await loadVaultStatus();
    } else {
      if (modal && modal.type === 'passwords') renderModal();
      if (res && !res.canceled) showToast((res && res.error) || 'Could not import that password file.', 'error');
    }
  }

  async function backupVaultFromModal() {
    if (vaultBackupBusy) return;
    const passEl = $('vault-backup-pass');
    const confirmEl = $('vault-backup-confirm');
    const password = passEl ? passEl.value : '';
    const confirm = confirmEl ? confirmEl.value : '';
    if (password.length < 8) { vaultError = 'Use a backup password with at least 8 characters.'; renderModal(); return; }
    if (password !== confirm) { vaultError = 'The backup passwords do not match. Type the same password in both boxes.'; renderModal(); return; }
    vaultError = '';
    vaultBackupBusy = true;
    renderModal();
    let res = null;
    try { res = await api.vaultBackupExport(password); } catch (err) { res = { ok: false, error: err.message }; }
    vaultBackupBusy = false;
    if (res && res.ok) {
      // The main process shows the saved toast; close the form so the typed backup password is gone.
      vaultManage = null;
      resetVaultBackupDraft();
      renderModal();
    } else {
      if (res && res.canceled) { vaultManage = null; resetVaultBackupDraft(); }
      else if (res) vaultError = res.error || 'Could not save the vault backup.';
      renderModal();
    }
  }

  async function restoreVaultBackupFromModal() {
    if (vaultBackupBusy) return;
    const passEl = $('vault-backup-pass');
    const password = passEl ? passEl.value : '';
    if (!password) { vaultError = 'Type the password for this vault backup.'; renderModal(); return; }
    vaultError = '';
    vaultBackupBusy = true;
    renderModal();
    let res = null;
    try { res = await api.vaultBackupImport(password); } catch (err) { res = { ok: false, error: err.message }; }
    vaultBackupBusy = false;
    if (res && res.ok) {
      // The main process shows the restored toast and the vault list reloads below.
      vaultManage = null;
      resetVaultBackupDraft();
      await loadVaultStatus();
    } else {
      if (res && res.canceled) { vaultManage = null; resetVaultBackupDraft(); }
      else if (res) vaultError = res.error || 'Could not restore that vault backup.';
      if (modal && modal.type === 'passwords') renderModal();
    }
  }

  async function runForgotAnalyze(input) {
    forgotInput = String(input == null ? forgotInput : input);
    forgotState = { loading: true };
    if (modal && modal.type === 'forgot') renderModal();
    let res = null;
    try { res = await api.forgotAnalyze(forgotInput); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) forgotState = { result: res };
    else forgotState = { error: (res && res.error) || 'Could not check saved logins. Try again.', locked: Boolean(res && res.locked) };
    if (modal && modal.type === 'forgot') renderModal();
  }

  async function fillForgotLogin(host, username) {
    let res = null;
    try { res = await api.fillActivePassword(host, username); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) showToast('Login filled on the page. Click the website Sign in button when you are ready.', 'success');
    else showToast((res && res.error) || 'Could not fill the login on this tab.', 'error');
  }

  async function loadRescueState() {
    rescueLoading = true;
    if (modal && modal.type === 'rescue') renderModal();
    let res = null;
    try { res = await api.rescueState(); } catch (err) { res = { ok: false, error: err.message }; }
    rescueLoading = false;
    if (res && res.ok) rescueState = res;
    else rescueState = { error: (res && res.error) || 'Could not load rescue information.', recentlyClosed: [], previousSession: {}, bookmarksBackup: {}, commonErrors: [], canUndoSetting: false, lastSettingChange: null, currentError: null };
    if (modal && modal.type === 'rescue') renderModal();
  }

  async function runRescueAction(action, payload = {}) {
    let res = null;
    try { res = await api.rescueAction(action, payload); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      if (res.message) showToast(res.message, 'success');
    } else {
      showToast((res && res.error) || 'That repair step did not finish.', 'error');
    }
    if (modal && modal.type === 'rescue') await loadRescueState();
    if (res && res.openDownloads) openModal('downloads');
    return res;
  }

  async function loadRememberState() {
    rememberLoading = true;
    if (modal && modal.type === 'remember') renderModal();
    let res = null;
    try { res = await api.sessionsList(); } catch (err) { res = { ok: false, error: err.message }; }
    rememberLoading = false;
    rememberState = res && res.ok ? res : { error: (res && res.error) || 'Could not read website sessions.' };
    if (modal && modal.type === 'remember') renderModal();
  }

  async function runRememberAction(payload, successFallback = '') {
    let res = null;
    try { res = await api.sessionsAction(payload); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      if (res.state) rememberState = res.state;
      showToast(res.message || successFallback, 'success');
    } else {
      showToast((res && res.error) || 'Could not change website sessions.', 'error');
    }
    if (modal && modal.type === 'remember') renderModal();
    return res;
  }

  async function loadAssistInfo() {
    assistLoading = true;
    if (modal && modal.type === 'family-assist') renderModal();
    let res = null;
    try { res = await api.assistGetState(); } catch (err) { res = { ok: false, error: err.message }; }
    assistLoading = false;
    if (res && res.ok) { assistInfo = res.state; assistError = ''; }
    else { assistInfo = { invite: null, sharing: false, history: [], share: null }; assistError = (res && res.error) || 'Could not load Family Assist.'; }
    if (modal && modal.type === 'family-assist') renderModal();
  }

  async function stopAssistSharing() {
    let res = null;
    try { res = await api.assistStopShare(); } catch (err) { res = { ok: false, error: err.message }; }
    assistFrameData = null;
    if (els.assistPreview) { els.assistPreview.hidden = true; els.assistPreview.removeAttribute('src'); }
    if (res && res.ok) {
      if (res.state) assistInfo = res.state;
      showToast(res.message || 'Screen sharing stopped.', 'success');
    } else showToast((res && res.error) || 'Could not stop screen sharing.', 'error');
    if (modal && modal.type === 'family-assist') renderModal();
  }

  async function createAssistInviteFromModal() {
    const perms = { ...assistDraft.permissions };
    let res = null;
    try { res = await api.assistCreateInvite({ helperName: assistDraft.helperName, permissions: perms }); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      assistInfo = res.state;
      assistError = '';
      assistDraft = { helperName: '', permissions: { screenShare: true, setupHelp: true, troubleshooting: true } };
      showToast('Invite code created. Share it only with your trusted helper.', 'success');
      if (modal && modal.type === 'family-assist') renderModal();
    } else {
      assistError = (res && res.error) || 'Could not create an invite code.';
      if (modal && modal.type === 'family-assist') renderModal();
    }
  }

  async function updateAssistPermissionsFromCheckbox() {
    if (!assistInfo || !assistInfo.invite) return;
    const permissions = { screenShare: false, setupHelp: false, troubleshooting: false };
    els.modalRoot.querySelectorAll('[data-assist-perm]').forEach((el) => { permissions[el.dataset.assistPerm] = el.checked; });
    let res = null;
    try { res = await api.assistUpdatePermissions(permissions); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      assistInfo = res.state;
      assistError = '';
      showToast(res.message || 'Helper permissions updated.', 'success');
    } else {
      assistError = (res && res.error) || 'Could not update permissions.';
      showToast(assistError, 'error');
    }
    if (modal && modal.type === 'family-assist') renderModal();
  }

  async function startAssistSharingFromModal() {
    let res = null;
    try { res = await api.assistStartShare(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      if (res.state) assistInfo = res.state;
      showToast('Screen sharing is on. You can stop at any time.', 'success');
    } else if (res && !res.canceled) {
      assistError = res.error || 'Screen sharing could not start.';
      showToast(assistError, 'error');
    } else {
      showToast('Screen sharing was not approved. Nothing is shared.', 'info');
    }
    if (modal && modal.type === 'family-assist') renderModal();
  }

  async function revokeAssistAccessFromModal() {
    if (!window.confirm('Revoke helper access? This stops screen sharing immediately and the old invite code stops working.')) return;
    let res = null;
    try { res = await api.assistRevoke(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      assistInfo = res.state;
      assistError = '';
      assistFrameData = null;
      showToast(res.message || 'Helper access revoked.', 'success');
    } else {
      assistError = (res && res.error) || 'Could not revoke helper access.';
      showToast(assistError, 'error');
    }
    if (modal && modal.type === 'family-assist') renderModal();
  }

  function maybeOpenFirstRunIfNeeded() {
    if (firstRunAutoOpened || !state || !state.settings) return;
    if (state.settings.firstRunComplete) return;
    if (modal) return;
    firstRunAutoOpened = true;
    openModal('first-run');
  }

  async function finishFirstRun(skip) {
    const draft = skip ? {} : { ...(firstRunDraft || freshFirstRunDraft()) };
    let res = null;
    try { res = await api.completeFirstRun(draft); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) {
      showToast((res && res.error) || 'Could not save your setup choices. Try again or skip.', 'error');
      return;
    }
    state.settings = { ...state.settings, firstRunComplete: true, ...(res.settings || {}) };
    firstRunDraft = null;
    if (modal && modal.type === 'first-run') closeModal();
    showToast(skip ? 'Setup skipped. You can change any choice later in Settings.' : 'Satrine is ready. You can change any choice later in Settings.', 'success');
  }

  async function setupVaultFromModal() {
    const passEl = $('vault-new-pass');
    const confirmEl = $('vault-confirm-pass');
    const totpEl = $('vault-enable-totp');
    const password = passEl ? passEl.value : '';
    if (password.length < 8) { vaultError = 'Use at least 8 characters for the master password.'; renderModal(); return; }
    if (confirmEl && confirmEl.value !== password) { vaultError = 'The two master passwords do not match.'; renderModal(); return; }
    vaultError = '';
    let res = null;
    try { res = await api.vaultSetup({ password, enableTotp: Boolean(totpEl && totpEl.checked) }); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not set up the Password Vault lock.'; renderModal(); return; }
    if (res.totpSetup) vaultTotpSetup = { secret: res.totpSetup.secret, uri: res.totpSetup.uri, mode: 'setup' };
    else { vaultTotpSetup = null; showToast('Password Vault lock created.', 'success'); }
    await loadVaultStatus();
  }

  async function unlockVaultFromModal() {
    const passEl = $('vault-unlock-pass');
    const codeEl = $('vault-unlock-code');
    const password = passEl ? passEl.value : '';
    const code = codeEl ? codeEl.value.trim() : '';
    if (!password) { vaultError = 'Enter your master password.'; renderModal(); return; }
    if (vaultStatus && vaultStatus.totpEnabled && !/^\d{6}$/.test(code)) { vaultError = 'Enter the 6-digit code from your authenticator app.'; renderModal(); return; }
    vaultError = '';
    let res = null;
    try { res = await api.vaultUnlock({ password, code }); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) {
      vaultError = (res && res.error) || 'Could not unlock the Password Vault.';
      await loadVaultStatus();
      return;
    }
    vaultRevealed = new Set();
    vaultEditingId = null;
    vaultTotpSetup = null;
    await loadVaultStatus();
    showToast('Password Vault unlocked.', 'success');
  }

  async function confirmVaultTotpFromModal() {
    const codeEl = $('vault-totp-code');
    const code = codeEl ? codeEl.value.trim() : '';
    if (!/^\d{6}$/.test(code)) { vaultError = 'Enter the 6-digit code from your authenticator app.'; renderModal(); return; }
    vaultError = '';
    let res = null;
    try { res = await api.vaultTotpConfirm(code); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not confirm 2FA.'; renderModal(); return; }
    vaultTotpSetup = null;
    await loadVaultStatus();
    showToast('2FA is on for the Password Vault.', 'success');
  }

  async function skipVaultTotpFromModal() {
    let res = null;
    try { res = await api.vaultTotpSkip(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not skip 2FA.'; renderModal(); return; }
    vaultTotpSetup = null;
    vaultError = '';
    await loadVaultStatus();
    showToast('Password Vault lock created without 2FA.', 'success');
  }

  async function beginVaultTotpFromModal() {
    let res = null;
    try { res = await api.vaultTotpBegin(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not start 2FA setup.'; renderModal(); return; }
    vaultTotpSetup = { secret: res.secret, uri: res.uri, mode: 'enable' };
    vaultError = '';
    renderModal();
  }

  async function cancelVaultTotpFromModal() {
    try { await api.vaultTotpCancel(); } catch (_) { /* ignore */ }
    vaultTotpSetup = null;
    vaultError = '';
    renderModal();
  }

  async function disableVaultTotpFromModal() {
    const passEl = $('vault-current-pass');
    const password = passEl ? passEl.value : '';
    if (!password) { vaultError = 'Enter your master password to turn off 2FA.'; renderModal(); return; }
    vaultError = '';
    let res = null;
    try { res = await api.vaultTotpDisable(password); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not turn off 2FA.'; renderModal(); return; }
    vaultManage = null;
    await loadVaultStatus();
    showToast('2FA is off for the Password Vault.', 'success');
  }

  async function lockVaultFromModal() {
    try { await api.vaultLock(); } catch (_) { /* ignore */ }
    vaultEntries = null;
    vaultRevealed = new Set();
    vaultEditingId = null;
    resetVaultDraft();
    vaultManage = null;
    vaultTotpSetup = null;
    vaultResetConfirm = false;
    vaultImport = null;
    vaultError = '';
    vaultHelloError = '';
    vaultSearch = '';
    vaultCategory = 'All';
    vaultWarnFilter = '';
    await loadVaultStatus();
  }

  async function openVaultImport() {
    vaultImport = { loading: true, sources: [], selected: new Set(), busy: false, error: '', result: null };
    vaultError = '';
    vaultManage = null;
    renderModal();
    let res = null;
    try { res = await api.vaultScan(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!vaultImport) return;
    vaultImport.loading = false;
    if (!res || !res.ok) {
      vaultImport.error = (res && res.error) || 'Could not scan browser profiles.';
    } else {
      vaultImport.sources = res.sources || [];
      vaultImport.selected = new Set(vaultImport.sources.filter((s) => !s.error && (s.passwords || 0) > 0).map((s) => s.id));
    }
    if (modal && modal.type === 'passwords') renderModal();
  }

  async function runVaultImport() {
    if (!vaultImport || vaultImport.busy) return;
    const ids = [...vaultImport.selected];
    if (!ids.length) { vaultImport.error = 'Select at least one profile with saved passwords.'; renderModal(); return; }
    vaultImport.busy = true;
    vaultImport.error = '';
    vaultImport.result = null;
    renderModal();
    let res = null;
    try { res = await api.vaultImportPasswords(ids); } catch (err) { res = { ok: false, error: err.message }; }
    if (!vaultImport) return;
    vaultImport.busy = false;
    if (!res || !res.ok) {
      vaultImport.error = (res && res.error) || 'Could not import saved passwords.';
      renderModal();
      return;
    }
    vaultImport.result = {
      added: res.added || 0,
      skipped: res.skipped || 0,
      failed: res.failed || 0,
      unsupported: res.unsupported || 0,
      primaryPassword: res.primaryPassword || 0,
      missingKey: res.missingKey || 0,
      profiles: res.profiles || [],
    };
    const parts = [`Imported ${res.added || 0} saved password${res.added === 1 ? '' : 's'}`];
    if (res.skipped) parts.push(`· ${res.skipped} already in vault`);
    const unread = (res.failed || 0) + (res.unsupported || 0);
    if (unread) parts.push(`· ${unread} could not be read`);
    showToast(parts.join(' '), 'success');
    await loadVaultStatus();
  }

  async function resetVaultLockFromModal() {
    let res = null;
    try { res = await api.vaultReset(); } catch (err) { res = { ok: false, error: err.message }; }
    vaultResetConfirm = false;
    if (!res || !res.ok) { vaultError = (res && res.error) || 'Could not reset the vault lock.'; renderModal(); return; }
    vaultEntries = null;
    vaultError = '';
    vaultHello = null;
    vaultHelloError = '';
    vaultSearch = '';
    vaultCategory = 'All';
    vaultWarnFilter = '';
    await loadVaultStatus();
    showToast('Vault erased and reset. Create a new master password.', 'success');
  }

  async function savePasswordFromModal() {
    const siteEl = $('pw-site');
    const hostEl = $('pw-host');
    const userEl = $('pw-user');
    const passEl = $('pw-pass');
    const catEl = $('pw-category');
    const totpEl = $('pw-totp');
    const totpRemoveEl = $('pw-totp-remove');
    if (!hostEl) return;
    let category = catEl ? catEl.value : 'General';
    if (!vaultEditingId && category === 'General') category = VT.suggestCategory(hostEl.value.trim(), siteEl ? siteEl.value.trim() : '');
    const payload = {
      id: vaultEditingId,
      site: siteEl ? siteEl.value.trim() : '',
      host: hostEl.value.trim(),
      username: userEl ? userEl.value.trim() : '',
      password: passEl ? passEl.value : '',
      category,
    };
    const typedTotp = totpEl ? totpEl.value.trim() : '';
    if ((totpRemoveEl && totpRemoveEl.checked) || vaultTotpRemove) payload.totp = '';
    else if (typedTotp) payload.totp = typedTotp;
    let res = null;
    try {
      res = await api.vaultSave(payload);
    } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) {
      showToast((res && res.error) || 'Could not save the password.', 'error');
      return;
    }
    showToast(vaultEditingId ? 'Saved login updated.' : 'Login saved.', 'success');
    vaultEditingId = null;
    resetVaultDraft();
    await loadVaultStatus();
  }

  function renderVaultImportView() {
    const st = vaultImport;
    const sources = st.sources || [];
    const selectable = sources.filter((s) => !s.error && (s.passwords || 0) > 0);
    const selectedCount = selectable.filter((s) => st.selected.has(s.id)).length;
    const allSelected = selectable.length > 0 && selectedCount === selectable.length;
    const rows = sources.map((s) => {
      const count = s.passwords || 0;
      return `<label class="import-source" for="vault-src-${esc(s.id)}">
        <input id="vault-src-${esc(s.id)}" type="checkbox" data-vault-import-source="${esc(s.id)}" ${st.selected.has(s.id) ? 'checked' : ''} ${st.busy || s.error || !count ? 'disabled' : ''}>
        <span class="src-icon" style="--h:${hueFor(s.browser)}">${esc((s.browser || '?').slice(0, 1).toUpperCase())}</span>
        <div class="src-main">
          <div class="src-name">${esc(s.browser)}</div>
          <div class="src-sub">${esc(s.profile || 'Default profile')} · ${s.error ? `Could not read this profile: ${esc(s.error)}` : (s.kind === 'firefox' ? 'Firefox profile · read-only copy' : 'Chromium profile · read-only copy')}</div>
        </div>
        <span class="src-count ${s.error ? 'err' : ''}">${s.error ? 'Unreadable' : `${count} saved password${count === 1 ? '' : 's'}`}</span>
      </label>`;
    }).join('');
    let resultBox = '';
    if (st.result) {
      const r = st.result;
      const unread = r.failed + r.unsupported;
      resultBox = `<div class="vault-box vault-import-result">
        <div class="vault-box-title">Import result</div>
        <p class="vault-help"><strong>${r.added}</strong> added to your Password Vault · <strong>${r.skipped}</strong> already in vault (skipped)${unread ? ` · <strong>${unread}</strong> could not be read` : ''}.</p>
        ${r.primaryPassword ? `<p class="vault-help">${r.primaryPassword} Firefox profile${r.primaryPassword === 1 ? ' uses a' : 's use a'} Primary Password. Those logins cannot be read and were skipped. Remove the Primary Password in Firefox, restart Firefox once, then try again.</p>` : ''}
        ${r.missingKey ? `<p class="vault-help">${r.missingKey} Firefox profile${r.missingKey === 1 ? ' had' : 's had'} no readable key4.db file. Those logins cannot be read and were skipped.</p>` : ''}
        ${r.unsupported && !r.primaryPassword && !r.missingKey ? '<p class="vault-help">Some logins could not be read. Chrome 127+ app-bound passwords (v20) and locked Firefox profiles cannot be decrypted by another app.</p>' : ''}
        ${r.failed ? '<p class="vault-help">Some rows were damaged or had a format Satrine could not read. They were skipped.</p>' : ''}
      </div>`;
    }
    let listPart = '';
    if (st.loading) {
      listPart = '<div class="loading-state"><div class="spin"></div>Scanning installed browsers for saved passwords...</div>';
    } else if (sources.length) {
      listPart = `<div class="import-list">${rows}</div>
        <div class="toolbar-row" style="margin-bottom:14px">
          <label for="vault-import-all" style="display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12.5px;cursor:pointer">
            <input id="vault-import-all" type="checkbox" data-vault-import-all ${allSelected ? 'checked' : ''} ${selectable.length && !st.busy ? '' : 'disabled'} style="accent-color:var(--amber);width:15px;height:15px"> Select all profiles
          </label>
          <span style="flex:1"></span>
          <button type="button" class="btn primary" data-action="vault-import-run" ${selectedCount === 0 || st.busy ? 'disabled' : ''}>${st.busy ? 'Importing...' : `Import ${selectedCount} profile${selectedCount === 1 ? '' : 's'}`}</button>
        </div>`;
    } else {
      listPart = emptyState('lock', 'No saved passwords found', 'Open another browser and sign in once so it can save a password, or add a login by hand in the vault.');
    }
    return `<div class="modal-card narrow">${modalHeader('lock', '', 'Import passwords', 'Copy saved logins from other browser profiles into your Password Vault')}
      <div class="modal-body">
        <div class="vault-warning vault-import-warning">
          <strong>Read these warnings before importing</strong>
          <p>Import passwords only from your own browser profiles on this computer. Other browsers' files are copied for reading and are never changed. Imported logins go into your Password Vault, protected by Windows encryption.</p>
          <p>Chrome 127 and later may protect passwords with app-bound encryption (v20). Satrine cannot read those passwords and skips them. Firefox profiles with a Primary Password cannot be read and are skipped; remove the Primary Password in Firefox, restart Firefox once, then try again. Logins already in the vault with the same site and user name are skipped. Nothing is deleted from the vault or from the other browser. Cookies are not imported.</p>
        </div>
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        ${resultBox}
        ${listPart}
        <div class="button-row">
          <button type="button" class="btn small" data-action="vault-import-back" ${st.busy ? 'disabled' : ''}>Back to vault</button>
        </div>
      </div></div>`;
  }

  function renderVaultHelloBox() {
    const h = vaultHello;
    const busy = vaultHelloBusy ? ' disabled' : '';
    const err = vaultHelloError ? `<div class="form-error">${esc(vaultHelloError)}</div>` : '';
    if (!h) {
      return `<div class="vault-hello-box"><strong>One-Tap Unlock (Windows Hello)</strong><p>Checking whether Windows Hello, PIN, fingerprint or face is ready on this computer...</p></div>`;
    }
    if (h.enabled) {
      return `<div class="vault-hello-box"><strong>One-Tap Unlock is on</strong><p>Unlock the vault from the lock screen with Windows Hello, PIN, fingerprint or face. Your master password always works as a fallback.${vaultStatus && vaultStatus.totpEnabled ? ' 2FA is on, so you still enter your 6-digit code.' : ''}</p>${err}<div class="vault-hello-row"><button type="button" class="btn small" data-action="vault-hello-disable" ${busy}>${vaultHelloBusy ? 'Working...' : 'Turn off One-Tap Unlock'}</button></div></div>`;
    }
    if (!h.available) {
      return `<div class="vault-hello-box notice"><strong>One-Tap Unlock (Windows Hello)</strong><p>${esc(h.reason || 'Windows Hello is not set up on this computer.')} You can still unlock with your master password. To use One-Tap Unlock, set up Windows Hello, a PIN, fingerprint or face in Windows Settings, then return here.</p>${err}</div>`;
    }
    return `<div class="vault-hello-box"><strong>Turn on One-Tap Unlock (Windows Hello)</strong><p>Unlock next time with Windows Hello, PIN, fingerprint or face. Your master password stays as a fallback. Confirm with your master password to allow this.</p>${err}<div class="vault-hello-row"><input id="vault-hello-pass" type="password" placeholder="Master password" autocomplete="current-password" spellcheck="false" aria-label="Master password to turn on One-Tap Unlock"><button type="button" class="btn primary small" data-action="vault-hello-enable" ${busy}>${vaultHelloBusy ? 'Working...' : 'Turn on One-Tap Unlock'}</button></div></div>`;
  }

  // Shown with every breach result so a clean result is never read as a guarantee.
  const BREACH_CHECK_CAVEAT = 'A breach check does not prove a password is completely safe.';
  function renderVaultBreachBox(entries) {
    if (!entries.length) return '';
    const rows = vaultBreach && vaultBreach.results
      ? entries.map((entry) => {
        const r = vaultBreach.results[entry.id];
        if (!r) return '';
        let pill;
        if (r.error) pill = `<span class="vault-pill reused">Could not check</span>`;
        else if (r.breached) pill = `<span class="vault-pill weak" data-breach-result="${esc(entry.id)}">Found in breach (${esc(r.count)})</span>`;
        else pill = `<span class="vault-pill category" data-breach-result="${esc(entry.id)}">Not found in breach</span>`;
        return `<div class="breach-row"><span class="breach-name">${esc(entry.site || entry.host)}${entry.username ? ` · ${esc(entry.username)}` : ''}</span>${pill}</div>`;
      }).join('')
      : '';
    let box = '';
    if (vaultBreachBusy) {
      box = `<div class="breach-box"><div class="loading-inline">Checking saved passwords for known data breaches...</div></div>`;
    } else if (vaultBreachConfirm) {
      box = `<div class="vault-warning breach-box"><strong>Check saved passwords for known data breaches?</strong><p>Satrine will ask the Pwned Passwords service (Have I Been Pwned) about each saved password. Only the first 5 characters of a one-way SHA-1 hash leave this computer. Your password, user name and website address are never sent. The answer is shown here and is not saved.</p><div class="button-row"><button type="button" class="btn small primary" data-action="vault-breach-run">Check now</button><button type="button" class="btn small" data-action="vault-breach-cancel">Cancel</button></div></div>`;
    } else if (vaultBreach && vaultBreach.ok) {
      const failedNote = vaultBreach.failed ? ` ${vaultBreach.failed} could not be checked.` : '';
      const breachAdvice = vaultBreach.breached
        ? `A password found in a breach should be changed on that website as soon as possible. Satrine does not change it for you. ${BREACH_CHECK_CAVEAT} The known breach list is not complete.`
        : `No saved password was found in the known breach list. ${BREACH_CHECK_CAVEAT}`;
      box = `<div class="vault-box breach-box${vaultBreach.breached ? '' : ' clean'}"><strong>Breach check finished: ${vaultBreach.breached} of ${vaultBreach.checked} saved password${vaultBreach.checked === 1 ? '' : 's'} found in known data breaches.</strong><span>${breachAdvice}${esc(failedNote)}</span><div class="breach-results">${rows}</div><div class="button-row"><button type="button" class="btn small" data-action="vault-breach-start">Check again</button></div></div>`;
    } else if (vaultBreach && !vaultBreach.ok && vaultBreach.error) {
      box = `<div class="vault-box breach-box"><strong>Breach check could not finish.</strong><span>${esc(vaultBreach.error)}</span><div class="button-row"><button type="button" class="btn small" data-action="vault-breach-start">Try again</button></div></div>`;
    } else {
      box = `<div class="vault-box breach-box"><strong>Check for known data breaches</strong><span>Find out whether any saved password appears in public data breaches. Only a short part of a one-way hash is sent to the Pwned Passwords service; your passwords never leave this computer.</span><div class="button-row"><button type="button" class="btn small" data-action="vault-breach-start">Check for data breaches...</button></div></div>`;
    }
    return box;
  }

  // Inline check for the password in the Add/Edit login form and the generator, shown before the
  // login is saved. Weak and reused checks run on this computer at once. The breach check sends
  // only the first 5 characters of a SHA-1 hash to the Pwned Passwords service. A warning never
  // blocks saving.
  function resetPasswordFormCheck() {
    if (pwFormCheckTimer) { clearTimeout(pwFormCheckTimer); pwFormCheckTimer = null; }
    pwFormCheckSeq += 1;
    pwFormCheck = { value: '', state: 'idle', count: 0, error: '' };
  }

  function passwordFormCheckMarkup(pw) {
    if (!pw) return '';
    const strength = VT.passwordStrength(pw);
    const reuse = VT.reuseInfo(vaultEntries || [], pw, vaultEditingId || null);
    const lines = [];
    if (strength.weak) {
      lines.push(`<div class="pw-check-line weak" data-pw-check="weak"><strong>Weak password (${esc(strength.label)}).</strong> ${esc((strength.reasons || []).join(' ') || 'This password is easy to guess.')}</div>`);
    } else {
      lines.push(`<div class="pw-check-line ok" data-pw-check="strong"><strong>Password strength: ${esc(strength.label)}.</strong> Satrine found no weak-password signs.</div>`);
    }
    if (reuse.reused) {
      lines.push(`<div class="pw-check-line weak" data-pw-check="reused"><strong>Reused password.</strong> ${reuse.others === 1 ? 'Another saved login uses' : `${reuse.others} other saved logins use`} this same password. Choose a different password for each website.</div>`);
    } else {
      lines.push(`<div class="pw-check-line ok" data-pw-check="not-reused"><strong>Not reused.</strong> No other saved login uses this password.</div>`);
    }
    const hasAnswer = pwFormCheck.value === pw && pwFormCheck.state === 'done';
    if (hasAnswer && pwFormCheck.count > 0) {
      lines.push(`<div class="pw-check-line weak" data-pw-check="breach"><strong>Found in known data breaches (${pwFormCheck.count} times).</strong> Choose a different password for this website. ${BREACH_CHECK_CAVEAT}</div>`);
    } else if (hasAnswer) {
      lines.push(`<div class="pw-check-line ok" data-pw-check="clean"><strong>Not found in the known breach list.</strong> ${BREACH_CHECK_CAVEAT}</div>`);
    } else if (pwFormCheck.value === pw && pwFormCheck.state === 'error') {
      lines.push(`<div class="pw-check-line weak" data-pw-check="error"><strong>Could not check this password for known data breaches.</strong> ${esc(pwFormCheck.error || 'Check your connection and try again.')}</div>`);
    } else {
      lines.push(`<div class="pw-check-line muted" data-pw-check="checking">Checking this password for known data breaches...</div>`);
    }
    lines.push('<div class="pw-check-note">Only the first 5 characters of a one-way SHA-1 hash of this password leave this computer. The answer is not saved. You can still save the login when a warning shows.</div>');
    return lines.join('');
  }

  function passwordFormChanged({ immediate = false } = {}) {
    const passEl = $('pw-pass');
    const box = $('pw-check');
    if (!passEl || !box) return;
    const pw = passEl.value;
    if (pwFormCheckTimer) { clearTimeout(pwFormCheckTimer); pwFormCheckTimer = null; }
    pwFormCheckSeq += 1;
    if (!pw) {
      pwFormCheck = { value: '', state: 'idle', count: 0, error: '' };
      box.innerHTML = '';
      return;
    }
    if (pwFormCheck.value !== pw || pwFormCheck.state !== 'done') {
      pwFormCheck = { value: pw, state: 'checking', count: 0, error: '' };
    }
    box.innerHTML = passwordFormCheckMarkup(pw);
    if (pwFormCheck.state !== 'checking') return; // An answer for this exact password is already shown.
    const seq = pwFormCheckSeq;
    const run = async () => {
      pwFormCheckTimer = null;
      let res = null;
      try { res = await api.vaultCheckPassword(pw); } catch (err) { res = { ok: false, error: err.message }; }
      if (seq !== pwFormCheckSeq) return;
      if (!modal || modal.type !== 'passwords') return;
      const current = $('pw-pass');
      if (!current || current.value !== pw) return;
      if (res && res.ok) pwFormCheck = { value: pw, state: 'done', count: Number(res.count) || 0, error: '' };
      else pwFormCheck = { value: pw, state: 'error', count: 0, error: (res && res.error) || 'Check your connection and try again.' };
      const boxNow = $('pw-check');
      if (boxNow) boxNow.innerHTML = passwordFormCheckMarkup(pw);
    };
    if (immediate) run();
    else pwFormCheckTimer = setTimeout(run, 600);
  }

  // Keep the form check in step with the password field after every redraw of the dialog. A check
  // that is already waiting, running or answered for this exact password is only redrawn, so a
  // redraw neither drops its answer nor sends the range request a second time.
  function syncPasswordFormCheck() {
    if (!modal || modal.type !== 'passwords' || !$('pw-pass') || !$('pw-check')) return;
    const pw = $('pw-pass').value;
    if (pw && pwFormCheck.value === pw && pwFormCheck.state !== 'idle') {
      $('pw-check').innerHTML = passwordFormCheckMarkup(pw);
      return;
    }
    passwordFormChanged();
  }

  function renderPasswordsModal() {
    const head = (subtitle) => modalHeader('lock', '', 'Password Vault', subtitle);
    if (!vaultStatus) {
      return `<div class="modal-card narrow">${head('Locked password vault')}
        <div class="modal-body"><div class="loading-state"><div class="spin"></div>Loading Password Vault...</div></div></div>`;
    }
    if (vaultStatus.error) {
      return `<div class="modal-card narrow">${head('Local password vault')}
        <div class="modal-body"><div class="form-error">${esc(vaultStatus.error)}</div></div></div>`;
    }
    const err = vaultError ? `<div class="form-error">${esc(vaultError)}</div>` : '';

    if (vaultTotpSetup) {
      const mode = vaultTotpSetup.mode;
      return `<div class="modal-card narrow">${head(mode === 'setup' ? 'Finish 2FA setup' : 'Turn on 2FA')}
        <div class="modal-body">
          <div class="vault-box">
            <div class="vault-box-title">Add this key to your authenticator app</div>
            <p class="vault-help">Open an authenticator app (for example Aegis, Google Authenticator, 1Password or Microsoft Authenticator) and add a new login with this setup key. Then enter the 6-digit code below.</p>
            <div class="vault-secret" id="vault-totp-secret">${esc(vaultTotpSetup.secret)}</div>
            <div class="vault-uri" id="vault-totp-uri">${esc(vaultTotpSetup.uri)}</div>
          </div>
          ${err}
          <div class="pw-form">
            <div class="pw-form-title">Confirm 2FA code</div>
            <div class="pw-grid">
              <label>6-digit code<input id="vault-totp-code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code" spellcheck="false"></label>
            </div>
            <div class="button-row">
              <button type="button" class="btn primary small" data-action="vault-totp-confirm">Confirm 2FA</button>
              ${mode === 'setup'
                ? '<button type="button" class="btn small" data-action="vault-totp-skip">Skip 2FA for now</button>'
                : '<button type="button" class="btn small" data-action="vault-totp-cancel">Cancel</button>'}
            </div>
          </div>
        </div></div>`;
    }

    if (!vaultStatus.hasLock) {
      return `<div class="modal-card narrow">${head('Create a master password to lock your saved logins')}
        <div class="modal-body">
          <div class="vault-box">
            <div class="vault-box-title">How the Password Vault works</div>
            <p class="vault-help">Passwords are encrypted with Windows protection on this computer. The vault asks for your master password before it shows any saved password. You can also turn on 2FA with a 6-digit code from an authenticator app. Autofill on normal tabs and sign-in popups keeps working while the vault is locked.</p>
          </div>
          ${vaultStatus.entryCount ? `<div class="vault-box"><div class="vault-box-title">Saved logins on this computer</div><p class="vault-help">${vaultStatus.entryCount} saved login${vaultStatus.entryCount === 1 ? '' : 's'} will be kept when you create the lock.</p></div>` : ''}
          ${err}
          <div class="pw-form">
            <div class="pw-form-title">Set master password</div>
            <div class="pw-grid">
              <label>Master password<input id="vault-new-pass" type="password" placeholder="At least 8 characters" autocomplete="new-password" spellcheck="false"></label>
              <label>Confirm master password<input id="vault-confirm-pass" type="password" placeholder="Type it again" autocomplete="new-password" spellcheck="false"></label>
            </div>
            <label class="vault-check"><input id="vault-enable-totp" type="checkbox"> Also require a 6-digit code from an authenticator app (2FA)</label>
            <div class="button-row">
              <button type="button" class="btn primary small" data-action="vault-setup">Create vault lock</button>
              <span class="pw-note">Satrine cannot open saved passwords without the master password. If you forget it, the only option is to erase the vault and all saved logins, then start again. Keep your master password somewhere safe.</span>
            </div>
          </div>
        </div></div>`;
    }

    if (!vaultStatus.unlocked) {
      const count = vaultStatus.entryCount || 0;
      const resetBox = vaultResetConfirm
        ? `<div class="vault-warning"><strong>Erase the vault and start over?</strong><p>Satrine cannot open saved passwords without the master password. Erasing removes the master password${vaultStatus.totpEnabled ? ' and 2FA' : ''}, permanently deletes all saved logins, and turns off One-Tap Unlock. This cannot be undone.</p><div class="button-row"><button type="button" class="btn small danger" data-action="vault-reset">Erase vault and reset</button><button type="button" class="btn small" data-action="vault-forgot-cancel">Cancel</button></div></div>`
        : '';
      let helloLocked = '';
      if (vaultHello && vaultHello.enabled) {
        helloLocked = vaultHello.available
          ? `<div class="vault-hello-box"><strong>One-Tap Unlock (Windows Hello)</strong><p>Use Windows Hello, PIN, fingerprint or face to unlock.${vaultStatus.totpEnabled ? ' 2FA is on: enter the 6-digit code in the box below first.' : ''} If you cancel the Windows prompt, use your master password below.</p><button type="button" class="btn primary small" data-action="vault-unlock-hello" ${vaultHelloBusy ? 'disabled' : ''}>${vaultHelloBusy ? 'Waiting for Windows Hello...' : 'Unlock with Windows Hello'}</button></div>`
          : `<div class="vault-hello-box notice"><strong>One-Tap Unlock (Windows Hello)</strong><p>${esc(vaultHello.reason || 'Windows Hello is not available right now.')} Use your master password below.</p></div>`;
      } else if (vaultHello && !vaultHello.available) {
        helloLocked = `<div class="vault-hello-box notice"><strong>One-Tap Unlock (Windows Hello)</strong><p>${esc(vaultHello.reason || 'Windows Hello is not set up on this computer.')} Use your master password below.</p></div>`;
      }
      return `<div class="modal-card narrow">${head('Locked · enter your master password to view saved passwords')}
        <div class="modal-body">
          ${err}
          ${helloLocked}
          ${vaultHelloError ? `<div class="form-error">${esc(vaultHelloError)}</div>` : ''}
          ${resetBox}
          <div class="pw-form">
            <div class="pw-form-title">Unlock Password Vault</div>
            <div class="pw-grid">
              <label>Master password<input id="vault-unlock-pass" type="password" placeholder="Master password" autocomplete="current-password" spellcheck="false"></label>
              ${vaultStatus.totpEnabled ? '<label>6-digit 2FA code<input id="vault-unlock-code" type="text" inputmode="numeric" maxlength="6" placeholder="123456" autocomplete="one-time-code" spellcheck="false"></label>' : ''}
            </div>
            <div class="button-row">
              <button type="button" class="btn primary small" data-action="vault-unlock">Unlock vault</button>
              <button type="button" class="btn small" data-action="vault-forgot">Forgot master password?</button>
              <span class="pw-note">${count} saved login${count === 1 ? '' : 's'} on this computer. ${vaultStatus.totpEnabled ? '2FA is on.' : '2FA is off.'}</span>
            </div>
          </div>
        </div></div>`;
    }

    if (vaultImport) return renderVaultImportView();
    const entries = vaultEntries || [];
    const editing = vaultEditingId ? entries.find((e) => e.id === vaultEditingId) : null;
    // A background state update can rebuild this dialog while the user types a new login. The draft
    // is updated from input and change events, so the whole add-login form comes back here.
    const audit = VT.auditEntries(entries);
    const summary = audit.summary;
    const currentCategory = editing ? VT.normalizeCategory(editing.category) : VT.normalizeCategory(vaultDraft.category);
    const filtered = entries.filter((entry) => {
      const meta = audit.byId.get(entry.id) || {};
      if (!VT.matchesSearch(entry, vaultSearch)) return false;
      if (vaultCategory !== 'All' && VT.normalizeCategory(entry.category) !== vaultCategory) return false;
      if (vaultWarnFilter === 'weak' && !meta.weak) return false;
      if (vaultWarnFilter === 'reused' && !meta.duplicate) return false;
      return true;
    });
    const rows = filtered.map((entry) => {
      const shown = vaultRevealed.has(entry.id);
      const meta = audit.byId.get(entry.id) || {};
      const pills = [];
      if (meta.weak) pills.push(`<span class="vault-pill weak" title="${esc((meta.reasons || []).join(' ') || 'This password is easy to guess.')}">Weak password</span>`);
      if (meta.duplicate) pills.push(`<span class="vault-pill reused" title="This password is used on ${meta.reuseCount || 2} saved logins.">Reused password</span>`);
      pills.push(`<span class="vault-pill category">${esc(meta.category || VT.normalizeCategory(entry.category))}</span>`);
      return `<div class="list-row">
        <span class="row-favicon" style="--h:${hueFor(entry.host)}">${esc(siteLetter(entry.site, entry.host))}</span>
        <div class="row-main">
          <div class="row-title">${esc(entry.site || entry.host)} ${pills.join('')}</div>
          <div class="row-sub">${esc(entry.host)}${entry.username ? ` · ${esc(entry.username)}` : ''}</div>
          <div class="vault-password">${shown ? `<code id="vault-pass-${esc(entry.id)}">${esc(entry.password)}</code>` : '<span class="vault-mask">••••••••</span>'}</div>
          ${entry.totp ? `<div class="vault-totp"><span class="vault-pill totp">One-time code</span><code class="vault-totp-code" data-vault-totp-code="${esc(entry.id)}">${vaultTotpCodes[entry.id] ? esc(vaultTotpCodes[entry.id].code) : '------'}</code><span class="vault-totp-time" data-vault-totp-time="${esc(entry.id)}">${vaultTotpCodes[entry.id] ? `New code in ${vaultTotpCodes[entry.id].secondsRemaining} s` : ''}</span><button type="button" class="btn small" data-pw-copy-totp="${esc(entry.id)}" title="Copy one-time code">Copy code</button></div>` : ''}
        </div>
        <div class="row-actions">
          <button type="button" class="btn small" data-pw-reveal="${esc(entry.id)}" aria-pressed="${shown ? 'true' : 'false'}">${shown ? 'Hide' : 'Show'}</button>
          <button type="button" class="btn small" data-pw-copy="${esc(entry.id)}" title="Copy password">Copy</button>
          <button type="button" class="btn small" data-pw-edit="${esc(entry.id)}">Edit</button>
          <button type="button" class="row-x" data-pw-remove="${esc(entry.id)}" title="Delete saved login" aria-label="Delete saved login">${icon('trash')}</button>
        </div>
      </div>`;
    }).join('');
    let listPart = '';
    if (entries.length && filtered.length) listPart = `<div class="list">${rows}</div>`;
    else if (entries.length) listPart = emptyState('search', 'No saved logins match', 'No saved logins match your search or filters.', '<button type="button" class="btn small" data-action="vault-clear-filters">Clear search and filters</button>');
    else listPart = emptyState('lock', 'No saved logins yet', 'Add a login below, or sign in on a website and choose Save password when Satrine asks.');
    let auditBox = '';
    if (entries.length) {
      if (summary.weak || summary.reusedEntries) {
        auditBox = `<div class="vault-audit"><strong>Password check found items to improve.</strong><span>${summary.weak} weak password${summary.weak === 1 ? '' : 's'} · ${summary.reusedEntries} login${summary.reusedEntries === 1 ? '' : 's'} reuse${summary.reusedEntries === 1 ? 's' : ''} a password shared by ${summary.reusedPasswords} password${summary.reusedPasswords === 1 ? '' : 's'}. Click Edit to choose a stronger, different password. The check runs only on this computer.</span></div>`;
      } else {
        auditBox = `<div class="vault-audit clean"><strong>Password check passed.</strong><span>No weak or reused passwords were found. Strong passwords are long and are not used on other websites.</span></div>`;
      }
    }
    const filterActive = Boolean(vaultSearch.trim() || vaultCategory !== 'All' || vaultWarnFilter);
    const manageBox = vaultManage === 'disableTotp'
      ? `<div class="pw-form"><div class="pw-form-title">Turn off 2FA</div><div class="pw-grid"><label>Master password<input id="vault-current-pass" type="password" placeholder="Master password" autocomplete="current-password" spellcheck="false"></label></div><div class="button-row"><button type="button" class="btn small danger" data-action="vault-totp-disable-confirm">Turn off 2FA</button><button type="button" class="btn small" data-action="vault-totp-disable-cancel">Cancel</button></div></div>`
      : vaultManage === 'backup'
        ? `<div class="pw-form"><div class="pw-form-title">Back up Password Vault</div><div class="pw-grid"><label>Backup password<input id="vault-backup-pass" type="password" placeholder="At least 8 characters" autocomplete="new-password" spellcheck="false" value="${esc(vaultBackupDraft.pass)}"></label><label>Confirm backup password<input id="vault-backup-confirm" type="password" placeholder="Type it again" autocomplete="new-password" spellcheck="false" value="${esc(vaultBackupDraft.confirm)}"></label></div><div class="button-row"><button type="button" class="btn primary small" data-action="vault-backup-save" ${vaultBackupBusy ? 'disabled' : ''}>Save vault backup</button><button type="button" class="btn small" data-action="vault-backup-cancel">Cancel</button><span class="pw-note">The backup file holds your saved logins and one-time code keys, locked with the backup password you type here (AES-256-GCM with a key from scrypt). Choose a password you will remember: Satrine cannot open the file without it. Keep the file and the password in safe places.</span></div></div>`
        : vaultManage === 'restore'
          ? `<div class="pw-form"><div class="pw-form-title">Restore Password Vault backup</div><div class="pw-grid"><label>Backup password<input id="vault-backup-pass" type="password" placeholder="Password for the backup file" autocomplete="current-password" spellcheck="false" value="${esc(vaultBackupDraft.pass)}"></label></div><div class="button-row"><button type="button" class="btn primary small" data-action="vault-backup-restore-run" ${vaultBackupBusy ? 'disabled' : ''}>Choose backup file and restore</button><button type="button" class="btn small" data-action="vault-backup-cancel">Cancel</button><span class="pw-note">Logins from the backup are added to this vault. A saved login with the same website and user name is updated from the backup. Other saved logins stay. You need the password that was used to make the backup file.</span></div></div>`
          : '';
    const catOptions = VT.CATEGORIES.map((cat) => `<option value="${esc(cat)}" ${currentCategory === cat ? 'selected' : ''}>${esc(cat)}</option>`).join('');
    return `<div class="modal-card narrow">${head(`Unlocked · ${entries.length} saved login${entries.length === 1 ? '' : 's'} · encrypted on this computer`)}
      <div class="modal-body">
        <div class="vault-bar">
          <label class="vault-check"><input type="checkbox" data-setting="savePasswords" ${state.settings.savePasswords !== false ? 'checked' : ''}> Offer to save passwords on websites</label>
          <div class="button-row">
            <button type="button" class="btn small" data-action="open-forgot">Forgot a website password?</button>
            <button type="button" class="btn small" data-action="vault-import-open">Import from browser...</button>
            <button type="button" class="btn small" data-action="vault-import-file">Import file...</button>
            <button type="button" class="btn small" data-action="vault-export">Export file...</button>
            <button type="button" class="btn small" data-action="vault-backup-open" ${vaultBackupBusy ? 'disabled' : ''}>Back up vault...</button>
            <button type="button" class="btn small" data-action="vault-backup-restore-open" ${vaultBackupBusy ? 'disabled' : ''}>Restore vault backup...</button>
            ${vaultStatus.totpEnabled
              ? '<button type="button" class="btn small" data-action="vault-totp-disable-start">Turn off 2FA</button>'
              : '<button type="button" class="btn small" data-action="vault-totp-begin">Turn on 2FA</button>'}
            <button type="button" class="btn small" data-action="vault-lock">Lock vault</button>
          </div>
        </div>
        <div class="vault-statusline">2FA: ${vaultStatus.totpEnabled ? 'On' : 'Off'} · if a saved password changes on its website, Satrine asks before updating it here.</div>
        ${err}
        ${manageBox}
        ${renderVaultHelloBox()}
        <div class="vault-toolbar">
          <div class="search-box" style="flex:1;min-width:170px">${icon('search')}<input id="vault-search" type="text" data-vault-search placeholder="Search saved logins" value="${esc(vaultSearch)}" aria-label="Search saved logins" autocomplete="off" spellcheck="false"></div>
          <select id="vault-category-filter" data-vault-category aria-label="Filter by category"><option value="All" ${vaultCategory === 'All' ? 'selected' : ''}>All categories</option>${VT.CATEGORIES.map((cat) => `<option value="${esc(cat)}" ${vaultCategory === cat ? 'selected' : ''}>${esc(cat)}</option>`).join('')}</select>
          <select id="vault-warn-filter" data-vault-warn aria-label="Show only passwords with warnings"><option value="" ${!vaultWarnFilter ? 'selected' : ''}>All logins</option><option value="weak" ${vaultWarnFilter === 'weak' ? 'selected' : ''}>Weak passwords only</option><option value="reused" ${vaultWarnFilter === 'reused' ? 'selected' : ''}>Reused passwords only</option></select>
        </div>
        ${auditBox}
        ${renderVaultBreachBox(entries)}
        <div class="pw-form">
          <div class="pw-form-title">${editing ? 'Edit login' : 'Add login'}</div>
          <div class="pw-grid">
            <label>Website<input id="pw-host" type="text" placeholder="https://example.com" value="${esc(editing ? editing.host : vaultDraft.host)}" spellcheck="false" autocomplete="off"></label>
            <label>Site name<input id="pw-site" type="text" placeholder="Example" value="${esc(editing ? editing.site : vaultDraft.site)}" autocomplete="off"></label>
            <label>User name<input id="pw-user" type="text" placeholder="name@example.com" value="${esc(editing ? editing.username : vaultDraft.user)}" autocomplete="off" spellcheck="false"></label>
            <label>Password<span class="pw-pass-row"><input id="pw-pass" type="password" placeholder="Password" value="${esc(editing ? editing.password : vaultDraft.pass)}" autocomplete="new-password" spellcheck="false"><button type="button" class="btn small" data-action="pw-generate">Generate</button></span></label>
            <label>Category<select id="pw-category" class="vault-cat-select">${catOptions}</select></label>
            <label>One-time code key (optional)<input id="pw-totp" type="password" placeholder="${editing && editing.totp ? 'Leave empty to keep the current key' : 'Setup key or otpauth:// link'}" value="${editing ? '' : esc(vaultDraft.totp)}" autocomplete="off" spellcheck="false"></label>
          </div>
          ${editing && editing.totp ? `<div class="pw-totp-note"><span><span class="vault-pill totp">One-time code on</span> This login makes a new 6-digit code every 30 seconds and fills it on its sign-in page. Paste a new key above to replace it.</span><label class="vault-check"><input id="pw-totp-remove" type="checkbox" ${vaultTotpRemove ? 'checked' : ''}> Remove the one-time code from this login</label></div>` : ''}
          <div id="pw-check" class="pw-check" role="status" aria-live="polite" data-pw-check-box>${passwordFormCheckMarkup(editing ? editing.password : vaultDraft.pass)}</div>
          <div class="button-row">
            <button type="button" class="btn primary small" data-action="pw-save">${editing ? 'Update login' : 'Save login'}</button>
            ${editing ? '<button type="button" class="btn small" data-action="pw-cancel-edit">Cancel</button>' : ''}
            <span class="pw-note">Generate makes a strong random password. Autofill works only when the website address matches, on normal tabs and sign-in popups. A login with a one-time code key also fills the 6-digit code on its sign-in page. Private tabs never autofill and never save passwords. Satrine AI never sees saved passwords.</span>
          </div>
        </div>
        ${vaultLoadError ? `<div class="form-error">${esc(vaultLoadError)}</div>` : ''}
        ${entries.length ? `<div class="vault-statusline">Showing ${filtered.length} of ${entries.length} saved login${entries.length === 1 ? '' : 's'}${filterActive ? ` · <button type="button" class="vault-link-btn" data-action="vault-clear-filters">Clear search and filters</button>` : ''}</div>` : ''}
        ${listPart}
      </div></div>`;
  }

  async function loadExtensionsForSettings() {
    let res = null;
    try { res = await api.listExtensions(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) {
      extensionEntries = res.extensions || [];
      extensionError = null;
    } else {
      extensionEntries = [];
      extensionError = (res && res.error) || 'Could not list extensions.';
    }
    if (modal && modal.type === 'settings') renderModal();
  }

  async function addExtensionFromSettings() {
    if (extensionBusy) return;
    extensionBusy = true;
    renderModal();
    let res = null;
    try { res = await api.addExtension(); } catch (err) { res = { ok: false, error: err.message }; }
    extensionBusy = false;
    if (res && Array.isArray(res.extensions)) extensionEntries = res.extensions;
    if (res && res.ok) showToast(`Extension loaded: ${(res.extension && res.extension.name) || 'extension'}.`, 'success');
    else if (res && !res.canceled) showToast(res.error || 'Could not load that extension.', 'error');
    await loadExtensionsForSettings();
  }

  async function removeExtensionFromSettings(dirPath) {
    let res = null;
    try { res = await api.removeExtension(dirPath); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && Array.isArray(res.extensions)) extensionEntries = res.extensions;
    showToast(res && res.ok ? 'Extension removed.' : (res && res.error) || 'Could not remove that extension.', res && res.ok ? 'success' : 'error');
    await loadExtensionsForSettings();
  }

  function torPillForSettings(tor) {
    if (tor.status === 'connected') return `<span class="pill-static"><span class="dot"></span> Connected</span>`;
    if (tor.status === 'starting') return `<span class="pill-static amber"><span class="dot"></span> Connecting ${tor.progress || 0}%</span>`;
    if (tor.status === 'error') return `<span class="pill-static red"><span class="dot"></span> Error</span>`;
    return `<span class="pill-static gray"><span class="dot"></span> Off</span>`;
  }

  function vpnPillForSettings(vpn) {
    if (!vpn.enabled) return `<span class="pill-static gray"><span class="dot"></span> Off</span>`;
    if (vpn.waitingForTor) return `<span class="pill-static amber"><span class="dot"></span> Standby</span>`;
    if (vpn.status === 'connected') return `<span class="pill-static"><span class="dot"></span> Connected</span>`;
    if (vpn.status === 'starting') return `<span class="pill-static amber"><span class="dot"></span> Connecting</span>`;
    if (vpn.status === 'error') return `<span class="pill-static red"><span class="dot"></span> Error</span>`;
    if (vpn.status === 'stopped') return `<span class="pill-static amber"><span class="dot"></span> Stopped</span>`;
    return `<span class="pill-static gray"><span class="dot"></span> Off</span>`;
  }

  function vpnHelpText(vpn) {
    if (!vpn.enabled) return 'Free Cloudflare WARP VPN for browser traffic only. No account or payment. Turn it on to use it when the Tor shield is off.';
    if (vpn.waitingForTor) return 'On and ready. The Tor shield has priority; the Free VPN connects automatically when the Tor shield is off. Free Cloudflare WARP, no account or payment. Browser traffic only; using it accepts Cloudflare\'s terms.';
    if (vpn.status === 'connected') {
      return `Connected through Cloudflare WARP${vpn.transport ? ` (${vpn.transport})` : ''}. Browser traffic uses this free VPN. Not a system VPN; other apps are not covered.`;
    }
    if (vpn.status === 'starting') return vpn.message || 'Connecting to free Cloudflare WARP...';
    if (vpn.status === 'error') return `${vpn.message || 'Free VPN could not connect.'} Use Retry, or turn it off.`;
    if (vpn.status === 'stopped') return `${vpn.message || 'Free VPN is enabled but not connected.'} Use Retry, or turn it off.`;
    return vpn.message || 'Free VPN is starting...';
  }

  function renderThemesModal() {
    const current = (state.settings && state.settings.theme) || 'space';
    const { custom, palette, themeId: resolvedTheme } = themeInfo();
    const activeTheme = THEMES.find((t) => t.id === resolvedTheme) || THEMES[0];
    const adjusted = Boolean(custom && custom !== palette.accent);
    const cards = THEMES.map((t) => {
      const active = t.id === current;
      const p = t.id === 'system' ? activeTheme.preview : t.preview;
      return `<button type="button" class="theme-card${active ? ' active' : ''}" data-theme-pick="${esc(t.id)}" aria-pressed="${active ? 'true' : 'false'}" title="Use the ${esc(t.name)} theme">
        <span class="theme-preview" style="background:${p.bg};border-color:${p.line}">
          <span class="theme-preview-bar" style="background:${p.panel};border-bottom-color:${p.line}"><span class="theme-preview-dot" style="background:${p.accent}"></span><span class="theme-preview-dot" style="background:${p.accent2}"></span></span>
          <span class="theme-preview-body">
            <span class="theme-preview-line" style="background:${p.accent}"></span>
            <span class="theme-preview-line short" style="background:${p.line}"></span>
            <span class="theme-preview-chip" style="background:${p.accent2};color:${p.bg}">Search</span>
          </span>
        </span>
        <span class="theme-card-info">
          <span class="theme-card-title">${esc(t.name)}${active ? `<span class="theme-active-pill">${icon('check')} ${custom ? 'Base theme' : 'Active'}</span>` : ''}</span>
          <span class="theme-card-sub">${esc(t.desc)}</span>
          <span class="theme-card-credit">${esc(t.credit)} · ${t.license ? `${esc(t.license)} license` : 'built in'}</span>
        </span>
      </button>`;
    }).join('');
    return `<div class="modal-card">${modalHeader('sliders', '', 'Appearance / Themes', 'Pick a theme, use the color wheel, or upload your own background. Web pages keep their own colors.')}
      <div class="modal-body">
        <div class="theme-grid">${cards}</div>
        <div class="theme-custom-grid">
          <section class="theme-custom-card">
            <div class="theme-custom-head"><span class="theme-custom-icon">${icon('sliders')}</span><div><h3>Color wheel</h3><p>Pick any accent color. Tabs, buttons, focus rings, Satrine AI and the Satrine logo change with it. On the default Satrine Dark theme with no custom color, the logo shows its original purple, blue and orange artwork.</p></div></div>
            ${accentControlsHtml()}
            ${themeSwatchesHtml()}
            <p class="theme-color-status">${custom
              ? (adjusted
                ? `Custom accent color ${esc(custom)} is on. It is lightened to ${esc(palette.accent)} so the controls stay visible.`
                : `Custom accent color ${esc(custom)} is on.`)
              : `Using the accent color of ${esc(activeTheme.name)}.`}</p>
          </section>
          <section class="theme-custom-card">
            <div class="theme-custom-head"><span class="theme-custom-icon">${icon('upload')}</span><div><h3>Theme background</h3><p>Upload your own image for the browser bars, dialogs and New Tab page.</p></div></div>
            ${backgroundControlsHtml()}
            <p class="theme-note">PNG, JPEG, WebP, GIF or BMP, up to 20 MB. The image is stored on this computer and is not used in private tabs.</p>
          </section>
        </div>
        <p class="theme-note">Match Windows follows the Windows light or dark setting. Satrine Dark and Satrine Light use the Satrine palette. Free open-source palettes are used with credit to their authors: Nord, Dracula, Gruvbox, Catppuccin, Rosé Pine, Tokyo Night and Solarized (all MIT licensed). Midnight Blue, Amethyst, Warm Amber and High Contrast are also built into Satrine. Theme credits and source links are in the README.</p>
      </div></div>`;
  }

  function renderWhatHappenedModal() {
    const items = (state.activityLog || []).slice(0, 12);
    const rows = items.map((item) => {
      const tone = ['warning', 'error', 'success'].includes(item.tone) ? item.tone : 'info';
      const actions = (item.actions || []).map((a) => `<button type="button" class="btn small${a.action === 'undo-last' || a.action === 'reopen-tab' ? ' primary' : ''}" data-activity-action="${esc(a.action)}">${esc(a.label || 'Open')}</button>`).join('');
      return `<div class="activity-card ${tone}" data-activity-kind="${esc(item.kind)}">
        <div class="activity-head"><span class="activity-ic">${icon(tone === 'warning' || tone === 'error' ? 'shield' : 'info')}</span><div><strong>${esc(item.title)}</strong><span class="activity-time">${esc(formatTime(item.at))}</span></div></div>
        ${item.detail ? `<p class="activity-detail">${esc(item.detail)}</p>` : ''}
        <p class="activity-explain">${esc(item.explanation || '')}</p>
        ${actions ? `<div class="button-row activity-actions">${actions}</div>` : ''}
      </div>`;
    }).join('');
    const content = items.length
      ? `<div class="activity-list">${rows}</div>`
      : emptyState('help', 'Nothing unusual has happened', 'When a tab closes, a popup is blocked, a download changes, a website asks for a permission or a safety warning appears, Satrine writes a simple note here.');
    return `<div class="modal-card narrow">
      ${modalHeader('help', '', 'What Just Happened?', 'A plain explanation of the last few things that happened, and what you can do next')}
      <div class="modal-body">
        <p class="firstrun-hero">Something unexpected? Look at the newest note first. Nothing here leaves your computer, and private tab addresses are never saved.</p>
        ${content}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn primary" data-action="what-ai-explain">${icon('spark')} Ask Satrine AI to explain</button><button type="button" class="btn" data-action="open-rescue">Satrine Rescue</button></div>
    </div>`;
  }

  function renderReadingComfortModal() {
    const s = state.settings || {};
    const sizes = [['small', 'SMALL'], ['normal', 'NORMAL'], ['large', 'LARGE'], ['xlarge', 'EXTRA LARGE']];
    const sizeButtons = sizes.map(([id, label]) => `<button type="button" class="reading-size-btn${(s.textSize || 'normal') === id ? ' active' : ''}" data-reading-size="${id}" aria-pressed="${(s.textSize || 'normal') === id ? 'true' : 'false'}"><span class="reading-aa reading-aa-${id}" aria-hidden="true">Aa</span><strong>${label}</strong></button>`).join('');
    const darkOn = (s.theme || 'space') !== 'light';
    return `<div class="modal-card narrow reading-modal">
      ${modalHeader('book', '', 'Satrine Reading Comfort', 'Make the browser fit your eyes. Every change is shown at once and stays after you restart.')}
      <div class="modal-body">
        <div class="section-title" style="margin-bottom:7px">Text size</div>
        <div class="reading-sizes" role="group" aria-label="Text size">${sizeButtons}</div>
        <p class="pw-note">Choose a size and watch the words change straight away. Page zoom for one website is under Zoom below.</p>
        <div class="section-title" style="margin:14px 0 7px">Display and comfort</div>
        <div class="settings-card">
          <div class="setting-row"><div class="setting-label"><span class="name">Interface scaling</span><span class="help">Makes tabs, buttons, the address bar and dialogs bigger.</span></div><div class="setting-control"><select id="setting-interfaceScale" data-setting="interfaceScale" aria-label="Interface scaling">${selectOptions([['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], s.interfaceScale || 'normal')}</select></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Theme</span><span class="help">Choose a bright Light theme or a calm Dark theme.</span></div><div class="setting-control button-row"><button type="button" class="btn small${darkOn ? ' primary' : ''}" data-action="reading-theme-dark" aria-pressed="${darkOn}">Dark</button><button type="button" class="btn small${!darkOn ? ' primary' : ''}" data-action="reading-theme-light" aria-pressed="${!darkOn}">Light</button></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Text spacing</span><span class="help">Adds more space between lines and words.</span></div><div class="setting-control"><select id="setting-textSpacing" data-setting="textSpacing" aria-label="Text spacing">${selectOptions([['normal', 'Normal'], ['comfortable', 'Comfortable'], ['wide', 'Wide']], s.textSpacing || 'normal')}</select></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Readable font</span><span class="help">Use a clear, wide font on websites and built-in pages.</span></div><div class="setting-control"><label class="switch"><input id="setting-readableFont" type="checkbox" data-setting="readableFont" ${s.readableFont ? 'checked' : ''} aria-label="Readable font"><span class="slider"></span></label></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">High contrast</span><span class="help">Black backgrounds, bright white text and yellow focus rings in the browser window.</span></div><div class="setting-control"><label class="switch"><input id="setting-highContrast" type="checkbox" data-setting="highContrast" ${s.highContrast ? 'checked' : ''} aria-label="High contrast"><span class="slider"></span></label></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Reduce motion</span><span class="help">Turn off most animations and smooth scrolling.</span></div><div class="setting-control"><label class="switch"><input id="setting-reducedMotion" type="checkbox" data-setting="reducedMotion" ${s.reducedMotion ? 'checked' : ''} aria-label="Reduce motion"><span class="slider"></span></label></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Big Button Mode</span><span class="help">Make buttons, tabs and click targets bigger everywhere. Nothing is removed.</span></div><div class="setting-control"><label class="switch"><input id="setting-bigButtons" type="checkbox" data-setting="bigButtons" ${s.bigButtons ? 'checked' : ''} aria-label="Big Button Mode"><span class="slider"></span></label></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Quiet Browsing Mode</span><span class="help">Hide small helpful messages, suggestions and animations. Safety warnings, errors and Undo buttons always appear.</span></div><div class="setting-control"><label class="switch"><input id="setting-quietMode" type="checkbox" data-setting="quietMode" ${s.quietMode ? 'checked' : ''} aria-label="Quiet Browsing Mode"><span class="slider"></span></label></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Navigation layout</span><span class="help">Simple hides secondary toolbar buttons to reduce clutter. Easy Mode still shows the big Easy bar.</span></div><div class="setting-control"><select id="setting-navigationLayout" data-setting="navigationLayout" aria-label="Navigation layout">${selectOptions([['full', 'Full toolbar'], ['simple', 'Simple toolbar']], s.navigationLayout || 'full')}</select></div></div>
        </div>
        <div class="section-title" style="margin:14px 0 7px">Page zoom and reading mode</div>
        <div class="settings-card">
          <div class="setting-row"><div class="setting-label"><span class="name">Zoom this page</span><span class="help">Changes the size of the website open now. Ctrl and +, Ctrl and -, or Ctrl and 0 also work.</span></div><div class="setting-control button-row"><button type="button" class="btn small" data-action="reading-zoom-out" aria-label="Zoom out">A−</button><button type="button" class="btn small" data-action="reading-zoom-reset">100%</button><button type="button" class="btn small" data-action="reading-zoom-in" aria-label="Zoom in">A+</button></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Reading Mode</span><span class="help">Show the main article from the page open now in a clean, calm view with large text. It works on news stories and articles.</span></div><div class="setting-control"><button type="button" class="btn small primary" data-action="open-reader">Open Reading Mode</button></div></div>
          <div class="setting-row"><div class="setting-label"><span class="name">Read this page to me</span><span class="help">Hear the words on the page read aloud with the voice on this computer. Pause, resume or stop at any time. Nothing is sent online.</span></div><div class="setting-control button-row"><button type="button" class="btn small" data-action="open-read-aloud">Read aloud</button><button type="button" class="btn small" data-action="open-translate">Translate page</button></div></div>
        </div>
        <p class="forgot-note" style="margin-bottom:0">Page zoom magnifies the website. On Windows, press the Windows key and + to open Windows Magnifier for the whole screen (Windows key and Esc closes it). Keyboard users can press Tab to move through controls; focus rings are always visible. Screen readers can read the page title, headings, articles, forms and labels.</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-settings">All Settings</button><button type="button" class="btn" data-action="open-help">Help &amp; Support</button></div>
    </div>`;
  }

  function renderScamModal() {
    const st = scamState;
    const result = st.result;
    let resultHtml = '';
    const aiArea = st.aiConfirm
      ? `<div class="scam-ai-confirm"><strong>Send this message to Satrine AI?</strong><p>Satrine AI uses free third-party AI services through your active Tor or Free VPN route. The message text you typed or pasted will leave this computer. Do not include passwords, card numbers or verification codes. Only continue if you approve.</p><div class="button-row"><button type="button" class="btn small primary" data-action="scam-ai-send">Send to Satrine AI</button><button type="button" class="btn small" data-action="scam-ai-cancel">Cancel</button></div></div>`
      : '';
    if (result && result.ok) {
      const flags = (result.flags || []).map((f) => `<li><strong>${esc(f.title)}</strong><span>${esc(f.why)}</span></li>`).join('');
      const steps = (result.steps || []).map((s) => `<li>${esc(s)}</li>`).join('');
      resultHtml = `<div class="scam-result ${esc(result.level)}" data-scam-level="${esc(result.level)}">
        <div class="scam-summary"><strong>${esc(result.summary)}</strong></div>
        ${flags ? `<div class="scam-block"><div class="section-title">Warning signs found</div><ul class="scam-flags">${flags}</ul></div>` : ''}
        <div class="scam-block"><div class="section-title">What to do next</div><ol class="scam-steps">${steps}</ol></div>
        <p class="scam-disclaimer">${esc(result.disclaimer)}</p>
        <div class="button-row"><button type="button" class="btn small" data-action="scam-ask-ai">${icon('spark')} Ask Satrine AI to explain</button></div>
      </div>${aiArea}`;
    } else if (st.error) {
      resultHtml = `<div class="form-error">${esc(st.error)}</div>`;
    }
    return `<div class="modal-card narrow">
      ${modalHeader('shield', '', 'Scam Alert Translator', 'Check a suspicious message for common scam warning signs in plain words')}
      <div class="modal-body">
        <p class="firstrun-hero">Paste an email, text message or pop-up message below. The check runs on this computer first. It can warn about honest messages and cannot catch every scam.</p>
        <textarea id="scam-input" class="scam-input" rows="6" maxlength="12000" placeholder="Paste the message here, for example: “Your bank account will be closed today. Call this number…”" aria-label="Message text to check">${esc(st.input || '')}</textarea>
        <div class="button-row scam-buttons">
          <button type="button" class="btn small" data-action="scam-use-selection">Use selected text from page</button>
          <button type="button" class="btn primary" data-action="scam-check" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Checking...' : 'Check for scam signs'}</button>
          <button type="button" class="btn small" data-action="scam-clear">Clear</button>
        </div>
        ${resultHtml}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><span class="hint">Local checks never send your message anywhere. Satrine AI is used only if you approve it above.</span></div>
    </div>`;
  }

  function renderWhereWasIModal() {
    const st = whereState;
    const ranges = (st.result && st.result.ranges) || [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['all', 'Any time']].map(([id, label]) => ({ id, label }));
    const result = st.result;
    const row = (item, meta) => `<div class="list-row">
      <span class="row-favicon" style="--h:${hueFor(hostOf(item.url) || item.title || '')}">${esc(siteLetter(item.title, item.url))}</span>
      <div class="row-main"><button type="button" class="row-title" data-open-url="${esc(item.url)}">${esc(item.title || hostOf(item.url) || item.url)}</button><div class="row-sub">${esc(item.url)}</div></div>
      <span class="row-meta">${esc(meta || '')}</span>
    </div>`;
    let content = '';
    if (st.error) content = `<div class="form-error">${esc(st.error)}</div>`;
    if (st.busy) {
      content += `<div class="loading-state"><div class="spin"></div>Looking in history on this computer...</div>`;
    } else if (result) {
      const historyRows = (result.results || []).map((item) => row(item, formatTime(item.visitedAt))).join('');
      const closedRows = (result.closed || []).map((item) => row(item, 'Closed tab')).join('');
      const sessionRows = (result.session || []).map((item) => row(item, 'Saved session')).join('');
      content += `<div class="section-title" style="margin-bottom:6px">History matches (${(result.results || []).length})</div>`
        + (historyRows ? `<div class="list">${historyRows}</div>` : emptyState('search', 'No matching history', 'No page in local history matches these words and date. Private tabs never appear in history. Try fewer words or choose Any time.'))
        + (closedRows ? `<div class="section-title" style="margin:14px 0 6px">Recently closed tabs</div><div class="list">${closedRows}</div>` : '')
        + (sessionRows ? `<div class="section-title" style="margin:14px 0 6px">Saved session tabs</div><div class="list">${sessionRows}</div>` : '');
    } else if (!st.busy) {
      content += `<p class="firstrun-note">Type part of a website name, a word from the page, or choose a date. Satrine searches history stored on this computer only.</p>`;
    }
    return `<div class="modal-card narrow">
      ${modalHeader('search', '', 'Where Was I?', 'Find a website you visited before by name, words from the page, or approximate date')}
      <div class="modal-body">
        <div class="where-form">
          <div class="search-box" style="flex:1">${icon('search')}<input id="where-query" type="text" placeholder="For example: recipe, bank, news" value="${esc(st.query || '')}" aria-label="Words from the website or page" autocomplete="off" spellcheck="false"></div>
          <select id="where-when" aria-label="When did you visit it">${ranges.map((r) => `<option value="${esc(r.id)}" ${r.id === (st.when || 'all') ? 'selected' : ''}>${esc(r.label)}</option>`).join('')}</select>
          <button type="button" class="btn primary" data-action="where-search" ${st.busy ? 'disabled' : ''}>${st.busy ? 'Searching...' : 'Search'}</button>
        </div>
        <p class="pw-note">History is stored only on this computer. Private tabs are never saved. Deleting a history item removes it here too.</p>
        ${content}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-history">Open History</button><button type="button" class="btn" data-action="where-ai-explain">${icon('spark')} Ask Satrine AI</button></div>
    </div>`;
  }

  function renderPrintableGuidesModal() {
    let body;
    if (!printableGuides) {
      body = `<div class="loading-state"><div class="spin"></div>Loading printable guides...</div>`;
    } else {
      const toc = printableGuides.map((g, i) => `<a href="#guide-${esc(g.id)}" class="print-toc-link" data-print-jump="guide-${esc(g.id)}">${i + 1}. ${esc(g.title)}</a>`).join('');
      const guides = printableGuides.map((g, i) => `<article class="print-guide" id="guide-${esc(g.id)}">
        <div class="print-guide-head"><span class="print-guide-num">${i + 1}</span><span class="print-guide-icon">${icon(g.icon || 'info')}</span><div><h3>${esc(g.title)}</h3><p>${esc(g.intro || '')}</p></div></div>
        <ol class="print-guide-steps">${(g.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      </article>`).join('');
      body = `<div class="print-cover"><strong>Satrine Printable Help Center</strong><span>Easy guides with big text and numbered steps. Save this page as a PDF to print it or keep it.</span></div><nav class="print-toc" aria-label="Guide list">${toc}</nav><div class="print-guides">${guides}</div>`;
    }
    return `<div class="modal-card printable-modal">
      ${modalHeader('book', '', 'Printable Help Center', 'Easy-to-read guides with large fonts, simple words and numbered steps')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn primary" data-action="print-guides-pdf" ${printableBusy || !printableGuides ? 'disabled' : ''}>${printableBusy ? 'Preparing PDF...' : 'Save printable PDF'}</button></div>
    </div>`;
  }

  function renderReaderModal() {
    const st = readerState;
    let body;
    if (st.loading) {
      body = `<div class="loading-state"><div class="spin"></div>Reading the page and finding the main article...</div>`;
    } else if (st.error) {
      body = `<div class="form-error">${esc(st.error)}</div><p class="pw-note">Open a news story or article in a normal or private tab, then choose Reading Mode again. Built-in pages such as New Tab cannot be opened in Reading Mode.</p>`;
    } else if (!st.blocks || !st.blocks.length) {
      body = `<div class="loading-state"><div class="spin"></div>Reading...</div>`;
    } else {
      const blocks = st.blocks.map((b) => {
        const tag = ['h1', 'h2', 'h3', 'li', 'blockquote'].includes(b.tag) ? b.tag : 'p';
        if (tag === 'li') return `<li>${esc(b.text)}</li>`;
        return `<${tag}>${esc(b.text)}</${tag}>`;
      }).join('');
      body = `<article class="reader-article" style="--reader-scale:${st.scale}">${blocks}</article>`;
    }
    return `<div class="modal-card reader-modal">
      ${modalHeader('book', '', st.title || 'Reading Mode', 'A calm view of the main article with large, clear text')}
      <div class="reader-toolbar">
        <button type="button" class="btn small" data-action="reader-smaller" aria-label="Smaller reading text">A−</button>
        <button type="button" class="btn small" data-action="reader-reset">Reset size</button>
        <button type="button" class="btn small" data-action="reader-larger" aria-label="Larger reading text">A+</button>
        ${st.url ? `<span class="reader-url">${esc(hostOf(st.url) || '')}</span>` : ''}
        <span style="flex:1"></span>
        ${!st.loading && !st.error && st.blocks && st.blocks.length ? `<button type="button" class="btn small" data-action="reader-ask-ai">${icon('spark')} Ask Satrine AI</button>` : ''}
      </div>
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-reading">Reading Comfort</button></div>
    </div>`;
  }

  // Settings center: categories, live search and the Updates panel.
  const SETTINGS_CATEGORIES = [
    ['all', 'All settings'],
    ['general', 'General'],
    ['features', 'Satrine Features'],
    ['appearance', 'Appearance'],
    ['easy', 'Easy Mode'],
    ['accessibility', 'Accessibility'],
    ['privacy', 'Privacy & Security'],
    ['search', 'Search Engine'],
    ['ai', 'AI Assistant'],
    ['bookmarks', 'Bookmarks'],
    ['downloads', 'Downloads'],
    ['passwords', 'Passwords'],
    ['extensions', 'Extensions'],
    ['notifications', 'Notifications'],
    ['startup', 'Startup Behavior'],
    ['updates', 'Updates'],
    ['about', 'About Satrine'],
  ];
  let settingsSearch = '';
  let settingsCategory = 'all';
  let updateActionBusy = false;
  let backupBusy = false;

  function formatMegabytes(bytes) {
    const value = Number(bytes || 0);
    if (!value) return '0 MB';
    if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }

  function updateSectionInner() {
    const u = (state && state.updates) || {};
    const status = u.status || 'idle';
    const current = u.currentVersion || (state.info && state.info.appVersion) || '';
    const percent = Math.max(0, Math.min(100, Number(u.progress) || 0));
    let message = '';
    let tone = 'info';
    if (!u.configured || status === 'unconfigured') {
      message = 'This build of Satrine has no update source configured, so updates cannot be checked here. All other features work as usual.';
      tone = 'muted';
    } else if (status === 'idle') {
      const fromGithub = u.source !== 'feed';
      message = `Satrine checks ${fromGithub ? 'the GitHub releases of Satrine Browser' : 'the signed update list'} automatically when Check for updates automatically is on. Check for updates now asks ${fromGithub ? 'GitHub' : 'the update list'}, then downloads and installs a newer release.`;
      tone = 'muted';
    } else if (status === 'checking') {
      message = `Checking ${u.source === 'feed' ? 'the signed update list' : 'GitHub releases'} for a newer version of Satrine...`;
    } else if (status === 'uptodate') {
      message = `Satrine ${current} is the newest version.`;
      tone = 'ok';
    } else if (status === 'available') {
      message = `Version ${u.latestVersion} is ready to download (${formatMegabytes(u.totalBytes)}). Satrine verifies the signature and fingerprint before installing it.`;
      tone = 'ok';
    } else if (status === 'downloading') {
      message = `Downloading version ${u.latestVersion}... ${percent}% (${formatMegabytes(u.receivedBytes)} of ${formatMegabytes(u.totalBytes)})`;
    } else if (status === 'downloaded') {
      if (u.error) {
        message = u.error;
        tone = 'warning';
      } else if (u.installSupported === false) {
        message = `Version ${u.latestVersion} was downloaded and passed its security check (signature, size and SHA-256 fingerprint). Automatic install is not available in portable mode: open the Satrine updates folder and use ${esc(u.fileName || `Install-Satrine-${u.latestVersion}.exe`)} to replace this portable copy. Your settings, bookmarks and history stay.`;
        tone = 'ok';
      } else {
        message = `Version ${u.latestVersion} was downloaded and passed its security check (signature, size and SHA-256 fingerprint). Install update closes Satrine and opens the Satrine Setup window, which shows the installer steps and progress. Open Satrine again when setup finishes. Your settings, bookmarks and history stay.`;
        tone = 'ok';
      }
    } else if (status === 'installing') {
      message = 'Satrine is closing now and the Satrine Setup window will open in a moment. Follow its steps; the setup window shows the installation progress. Open Satrine again when setup finishes. Your settings, bookmarks and history stay.';
      tone = 'ok';
    } else if (status === 'error') {
      message = u.error || 'Satrine could not check for updates right now. Try again later.';
      tone = 'warning';
    }
    const busy = Boolean(updateActionBusy) || !u.canCheck;
    const progress = status === 'downloading'
      ? `<div class="update-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}" aria-label="Update download progress"><div class="update-progress-fill" style="width:${percent}%"></div></div>`
      : '';
    let buttons = '';
    if (status === 'available' || (status === 'error' && u.canDownload)) {
      buttons += `<button type="button" class="btn small primary" data-action="update-download" ${busy ? 'disabled' : ''}>${status === 'error' ? 'Try download again' : `Download update (${formatMegabytes(u.totalBytes)})`}</button>`;
    }
    if (status === 'downloaded' && u.installSupported !== false) {
      buttons += `<button type="button" class="btn small primary" data-action="update-install" ${busy ? 'disabled' : ''}>Install update</button>`;
    } else if (status === 'downloaded' && u.installSupported === false) {
      buttons += `<button type="button" class="btn small primary" data-action="update-open-folder" ${busy ? 'disabled' : ''}>Open updates folder</button>`;
    }
    buttons += `<button type="button" class="btn small${buttons ? '' : ' primary'}" data-action="update-check" ${busy || status === 'downloading' || status === 'installing' ? 'disabled' : ''}>${status === 'checking' ? 'Checking...' : 'Check for updates'}</button>`;
    const notes = u.notes && (status === 'available' || status === 'downloaded')
      ? `<span class="help update-notes"><strong>What is new:</strong> ${esc(u.notes)}</span>` : '';
    return `
      <div class="setting-row">
        <div class="setting-label"><span class="name">Current version</span><span class="help">The version of Satrine on this computer.</span></div>
        <div class="setting-control"><span class="pill-static" id="update-current">Satrine ${esc(current)}</span></div>
      </div>
      <div class="setting-row">
        <div class="setting-label"><span class="name">Available version</span><span class="help">The newest version published on the GitHub releases of Satrine Browser. It appears only after Satrine checks the release and its fingerprint.</span></div>
        <div class="setting-control"><span class="pill-static ${u.latestVersion ? '' : 'gray'}" id="update-latest">${esc(u.latestVersion || 'Not checked yet')}</span></div>
      </div>
      <div class="setting-row update-row" id="update-row">
        <div class="setting-label">
          <span class="name">Update status</span>
          <span class="help update-message" id="update-message" data-tone="${tone}">${esc(message)}</span>
          ${notes}
          ${progress}
        </div>
        <div class="setting-control button-row" id="update-actions">${buttons}</div>
      </div>
      <div class="setting-row">
        <div class="setting-label"><span class="name">How updates are protected</span><span class="help">Satrine reads the public GitHub releases of breakdown6509/satrine-browser. A release must carry Install-Satrine-&lt;version&gt;.exe with a SHA-256 fingerprint from GitHub. When the release also carries the signed update-manifest.json file, Satrine checks its signature from the Satrine update key first, and the signed version, download address, size and release notes must match the GitHub release. The downloaded installer must match the size and SHA-256 fingerprint before the installer starts, and the fingerprint is checked again from disk right before the Satrine Setup window opens. A changed signed list is refused. Only the newest downloaded installer is kept, in the updates folder inside the Satrine data folder. When Check for updates automatically is on, Satrine checks GitHub a few seconds after it starts and every 6 hours; a newer version shows the update bar at the top of the window with the Update Satrine button, and nothing is installed until you click Update Satrine. Check for updates in Settings downloads and starts the installer at once when a newer GitHub release is ready. Install update works for installed copies of Satrine and always installs over the installed desktop copy (the Desktop version) in the same folder; portable and single-file builds must be replaced with the new version by hand. To go back to an earlier version, run that version's Install Satrine.exe again; your settings, bookmarks, history and saved passwords stay.</span></div>
        <div class="setting-control"></div>
      </div>`;
  }

  function refreshUpdateSection() {
    const box = document.getElementById('update-section-body');
    if (box) box.innerHTML = updateSectionInner();
    if (modal && modal.type === 'settings') applySettingsFilter();
  }

  function applySettingsFilter() {
    const root = document.getElementById('modal-root');
    if (!root) return;
    const query = String(settingsSearch || '').trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    let anyShown = false;
    root.querySelectorAll('.settings-section').forEach((section) => {
      const cats = String(section.dataset.cat || '').split(/\s+/).filter(Boolean);
      const catOk = settingsCategory === 'all' || cats.includes(settingsCategory);
      const rows = [...section.querySelectorAll('.setting-row, .feature-row')];
      if (!rows.length) {
        const text = section.textContent.toLowerCase();
        const ok = catOk && terms.every((term) => text.includes(term));
        section.hidden = !ok;
        if (ok) anyShown = true;
        return;
      }
      let visibleRows = 0;
      rows.forEach((row) => {
        const text = row.textContent.toLowerCase();
        const ok = catOk && terms.every((term) => text.includes(term));
        row.hidden = !ok;
        if (ok) visibleRows += 1;
      });
      // Items outside .setting-row / .feature-row (dashboard switches, extension list, error text) show only in the unfiltered view.
      section.querySelectorAll('.settings-card > :not(.setting-row):not(.feature-row)').forEach((el) => {
        el.hidden = Boolean(query) || !catOk;
      });
      const show = catOk && (!query || visibleRows > 0);
      section.hidden = !show;
      if (show) anyShown = true;
    });
    // A card inside a visible section can end up with no visible rows (for example the Satrine Features
    // cards while a search word only matches one card). Hide such empty cards so no empty border shows.
    root.querySelectorAll('.settings-section .settings-card').forEach((card) => {
      const cardRows = [...card.querySelectorAll('.setting-row, .feature-row')];
      if (cardRows.length) card.hidden = !cardRows.some((row) => !row.hidden);
    });
    const empty = document.getElementById('settings-search-empty');
    const emptyText = document.getElementById('settings-search-empty-text');
    if (empty) empty.hidden = anyShown;
    if (emptyText) emptyText.textContent = query || settingsCategory;
    const clearBtn = root.querySelector('[data-action="clear-settings-search"]');
    if (clearBtn) clearBtn.hidden = !settingsSearch;
    root.querySelectorAll('[data-settings-cat]').forEach((btn) => {
      const active = btn.dataset.settingsCat === settingsCategory;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  async function runUpdateAction(action) {
    if (updateActionBusy) return;
    updateActionBusy = true;
    refreshUpdateSection();
    try {
      if (action === 'update-check') {
        const res = api.updateCheckAndInstall ? await api.updateCheckAndInstall() : await api.updateCheck();
        if (!res || !res.ok) {
          if (res && res.unconfigured) showToast('No update source is set for this build of Satrine.', 'info');
          else showToast((res && res.error) || 'Satrine could not check for updates.', 'warning');
        } else if (res.status === 'uptodate') showToast('Satrine is up to date.', 'success');
        else if (res.status === 'available') showToast(`Satrine ${res.version} is ready to download.`, 'success');
        else if (res.status === 'downloaded') showToast(UPDATE_TOAST_PORTABLE, 'success');
        else if (res.status === 'installing') showToast('Satrine will close and open Satrine Setup. Follow its steps to finish.', 'success');
      } else if (action === 'update-download') {
        const res = await api.updateDownload();
        if (res && res.ok) {
          const portable = state && state.updates && state.updates.installSupported === false;
          showToast(portable ? UPDATE_TOAST_PORTABLE : UPDATE_TOAST_NORMAL, 'success');
        } else showToast((res && res.error) || 'Satrine could not download the update.', 'warning');
      } else if (action === 'update-install') {
        const res = await api.updateInstall();
        if (res && res.ok) showToast('Satrine will close and open Satrine Setup. Follow its steps to finish.', 'success');
        else showToast((res && res.error) || 'Satrine could not start the installer.', 'warning');
      } else if (action === 'update-open-folder') {
        const res = api.updateOpenFolder ? await api.updateOpenFolder() : { ok: false, error: 'Open the updates folder from Settings > Updates.' };
        if (!res || !res.ok) showToast((res && res.error) || 'Could not open the updates folder.', 'warning');
      }
    } catch (err) {
      showToast('The update action could not finish. Try again.', 'warning');
    } finally {
      updateActionBusy = false;
      if (state && state.updates) refreshUpdateSection();
    }
  }

  async function runSatrineBackupAction(kind) {
    if (backupBusy) return;
    backupBusy = true;
    let res = null;
    try {
      res = kind === 'create' ? await api.backupCreate() : await api.backupRestore();
    } catch (err) {
      res = { ok: false, error: err.message };
    }
    backupBusy = false;
    // A saved or restored backup shows its result toast from the main process. Only errors need a toast here.
    if (res && !res.ok && !res.canceled) showToast((res && res.error) || 'The backup action could not finish. Try again.', 'error');
  }

  async function updatePromptInstall() {
    updatePromptBusy = true;
    updatePromptError = '';
    renderUpdateBanner();
    let res = null;
    try { res = await api.updateInstall(); } catch (err) { res = { ok: false, error: err.message }; }
    updatePromptBusy = false;
    if (!res || !res.ok) {
      updatePromptError = (res && res.error) || 'Satrine could not start the update installer. Try again.';
      showToast(updatePromptError, 'warning');
    } else {
      showToast('Satrine will close and open Satrine Setup. Follow its steps to finish.', 'success');
    }
    renderUpdateBanner();
    if (state && state.updates) refreshUpdateSection();
  }

  async function updatePromptDownloadThenInstall() {
    updatePromptBusy = true;
    updatePromptError = '';
    renderUpdateBanner();
    let res = null;
    try { res = await api.updateDownload(); } catch (err) { res = { ok: false, error: err.message }; }
    updatePromptBusy = false;
    if (!res || !res.ok) {
      updatePromptError = (res && res.error) || 'Satrine could not download the update. Try again.';
      showToast(updatePromptError, 'warning');
      renderUpdateBanner();
      if (state && state.updates) refreshUpdateSection();
      return;
    }
    if (api.updateGetState) {
      try {
        const fresh = await api.updateGetState();
        if (fresh && state) state = { ...state, updates: fresh };
      } catch (_) { /* the update:state message carries the same state */ }
    }
    const fresh = (state && state.updates) || {};
    if (fresh.installSupported === false) {
      showToast(UPDATE_TOAST_PORTABLE, 'success');
      renderUpdateBanner();
      if (state && state.updates) refreshUpdateSection();
      return;
    }
    await updatePromptInstall();
  }

  // The Update Satrine button in the update bar: download and verify the signed installer, then
  // start Satrine Setup. If the installer is already downloaded, it only starts the install step.
  async function runUpdateNow() {
    if (updatePromptBusy) return;
    const u = (state && state.updates) || {};
    if (u.status === 'available' || (u.status === 'error' && u.canDownload)) {
      await updatePromptDownloadThenInstall();
    } else if (u.status === 'downloaded' && u.canInstall) {
      await updatePromptInstall();
    }
  }

  // Settings → Satrine Features: one list of what the browser offers, with a short note for each feature.
  function featureRow(name, info, pills, toolId = '') {
    const tags = (pills || []).map(([text, cls]) => `<span class="pill-static ${cls || ''}">${esc(text)}</span>`).join('');
    const open = toolId ? `<button type="button" class="btn small" data-feature-open="${esc(toolId)}">Open</button>` : '';
    // Feature rows use their own class (not .setting-row) so settings-row tools and tests never confuse them with real settings.
    return `<div class="feature-row"><div class="setting-label"><span class="name">${esc(name)}</span><span class="help">${esc(info)}</span></div><div class="setting-control feature-tags">${tags}${open}</div></div>`;
  }
  function satrineFeaturesHtml() {
    const group = (title, rows) => `<div class="feature-group-title">${esc(title)}</div>${rows.join('')}`;
    const modes = group('Browsing modes', [
      featureRow('Standard Mode', 'The everyday Satrine browser: tabs, address bar and search, bookmarks, history, downloads, themes, privacy shields and accessibility controls.', [['Standard', 'gray']]),
      featureRow('Easy Mode', 'A simpler, calmer layout with fewer choices for comfortable everyday browsing. Easy Mode never deletes your bookmarks, history or settings.', [['Easy', 'gray']]),
      featureRow('Advanced Mode', 'Adds the SATRINE Advanced Control Center with 15 extra tools, listed at the end of this section. Switching to Easy or Standard Mode hides the advanced tools and keeps their data.', [['Advanced', '']]),
    ]);
    const everyday = group('Browsing and everyday tools', [
      featureRow('Tabs and groups', 'Tab strip, pinned tabs, named and colored tab groups, duplicate tab, reopen closed tab (Ctrl+Shift+T) and close other tabs.', [['All modes', 'gray']]),
      featureRow('Address bar and search', 'Type an address or search words. Search words go to Satine, or to DuckDuckGo, Google, Bing, Yahoo, Brave Search, Startpage or Ecosia when you pick one in Settings.', [['All modes', 'gray']]),
      featureRow('Satine search engine', 'Satrine’s own small site index plus your local bookmarks and history. It sends no search words to a public search engine.', [['All modes', 'gray']]),
      featureRow('Bookmarks and history', 'Star button, Ctrl+D, bookmarks bar and bookmark manager with folders. History lists visited pages and can be cleared by date.', [['All modes', 'gray']]),
      featureRow('Downloads', 'The Downloads panel lists saved files. You can change the save folder or ask where to save each file in Settings.', [['All modes', 'gray']]),
      featureRow('Find in page, zoom and page tools', 'Ctrl+F finds words on the page. Zoom, print and other page actions are in the Page menu and the address bar menu.', [['All modes', 'gray']]),
      featureRow('Built-in PDF viewer', 'Open local PDF files in a tab with File > Open PDF, Ctrl+O or the PDF button on the toolbar.', [['All modes', 'gray']]),
      featureRow('Torrent downloader', 'The Torrents tab has a built-in torrent downloader for magnet links, .torrent links and curated legal sources.', [['All modes', 'gray']]),
      featureRow('Reader and reading comfort', 'Open a page in a calm reading view and adjust text size, spacing and contrast for the page you read.', [['All modes', 'gray']]),
      featureRow('Themes', '14 browser themes, including Satrine Dark, Satrine Light and Match Windows, plus custom accent colors.', [['All modes', 'gray']]),
      featureRow('Satrine AI', 'Free keyless assistant in the side panel. It summarizes or explains the current page and falls back to local help when no AI route answers.', [['All modes', 'gray']]),
      featureRow('Extensions', 'Load unpacked extensions in Settings > Extensions. They run in normal tabs only, not in private tabs.', [['All modes', 'gray']]),
      featureRow('Import from other browsers', 'Import bookmarks, history and profile data from Chrome, Edge, Brave, Firefox, Opera and other browsers installed on this computer.', [['All modes', 'gray']]),
      featureRow('Accessibility', 'Text size, interface scaling, high contrast, reduced motion and Easy Mode controls for comfortable reading.', [['All modes', 'gray']]),
      featureRow('Welcome, help and recovery', 'The Welcome page on first run, the Help menu, Forgotten Password Assistant, Satrine Rescue and Family Assist on this computer.', [['All modes', 'gray']]),
    ]);
    const companion = group('Companion and ease-of-use tools', [
      featureRow('My Notes', 'Write notes with a title and text, attach the page open in the current tab, search, edit, delete and export a backup file. Notes stay on this computer; private tab pages cannot be attached.', [['All modes', 'gray']]),
      featureRow('Website Reminders', 'A reminder linked to a website, a date and time, or both. A banner shows it when you open that website or when the time comes, with Open website, Remind me in 1 hour and Done.', [['All modes', 'gray']]),
      featureRow('Check This Website', 'A plain-language local report about the open page: encrypted or not, lookalike brand names, risky address endings and scam or remote-access patterns. It uses local checks only and never says a site is guaranteed safe.', [['All modes', 'gray']]),
      featureRow('Translate This Page', 'Shows the page text in one of 12 languages inside a dialog after you agree to send it to Satrine AI. The website in the tab is never changed.', [['All modes', 'gray']]),
      featureRow('Read This Page to Me', 'Reads the page aloud with the Windows voices on this computer, with voice choice, speed, pause and resume. Password boxes, typing boxes and hidden text are skipped.', [['All modes', 'gray']]),
      featureRow('Permission Guardian', 'Camera, microphone, location, notifications and other permissions stay blocked until you allow them for that exact website. Private tabs always block them.', [['All modes', 'gray']]),
      featureRow('Privacy Checkup', 'One page that explains your saved passwords, website permissions, cookies, history, trackers and AI settings, with Clear history (Undo), Clear cookies and the tracker switch.', [['All modes', 'gray']]),
      featureRow('Family & Friends', 'Large shortcut tiles for official email, video-call and message websites, plus your own shortcuts. Satrine opens the website in a new tab; it has no built-in calling or email account connection.', [['All modes', 'gray']]),
      featureRow('Learn As You Browse', 'Seven short lessons (tabs, bookmarks, spotting scams, downloads, passwords, strange messages, easier reading) with numbered steps and a real Try it button. Lessons are never graded.', [['All modes', 'gray']]),
      featureRow('Scam Alert Translator', 'Paste a suspicious message or pull the selected page text. Local checks flag fake support numbers, gift-card demands, impersonation, phishing links and more, with plain explanations.', [['All modes', 'gray']]),
      featureRow('Where Was I?', 'Finds pages you visited by words, website name and approximate date, and lists recently closed tabs and saved session tabs. It uses local history; private tabs never appear.', [['All modes', 'gray']]),
      featureRow('Printable Help Center', 'Ten large-text guides with numbered steps (open websites, save passwords, log in, find downloads, favorites, text size, closed tabs, suspicious websites, Satrine AI, support) and Save printable PDF.', [['All modes', 'gray']]),
      featureRow('Talk to Satrine (voice)', 'Optional microphone button that uses Windows speech recognition on this computer for short commands such as open a website, search for words, summarize this page and stop.', [['All modes', 'gray']]),
      featureRow('Satrine Simple Download Center', 'Plain status sentences for each download, groups for pictures, documents, videos, music and other files, and large Open File, Show in Folder and Try Again buttons. Files never open by themselves.', [['All modes', 'gray']]),
      featureRow('Satrine Daily Dashboard', 'New Tab and Easy Mode home show a clock, date, local weather, homepage favorites, recent pages, recent downloads and quick shortcuts. Quick shortcuts can be set to your email provider, your bank or your own websites, and each card can be hidden in Settings.', [['All modes', 'gray']]),
      featureRow('My Favorite Websites', 'Bookmarks with a 1–2 letter icon, a folder, a homepage flag and Up/Down order, with search, add, rename, reorder, remove and Show on my homepage.', [['All modes', 'gray']]),
      featureRow('Explain it', 'Easy Mode only: highlight a word or short sentence and get a simple explanation from Satrine AI, or from a built-in offline word list when AI is off.', [['Easy', 'gray']]),
      featureRow('Custom homepage and default browser', 'Pick your own homepage in Settings and, if you want, set Satrine as the default browser. Windows asks you to confirm in Default apps.', [['All modes', 'gray']]),
      featureRow('Big Button Mode', 'Makes toolbar buttons, tabs, dialog buttons, form fields, switches and settings rows larger everywhere. Nothing is hidden or removed.', [['All modes', 'gray']]),
      featureRow('Quiet Browsing Mode', 'Hides small success messages, suggestions, the default-browser offer and animations. Safety warnings, errors and Undo buttons always appear.', [['All modes', 'gray']]),
      featureRow('Accidental click protection', 'Asks before deleting a note or favorite, removing a saved login or shortcut, closing other tabs, or clearing history, cookies or every permission choice.', [['All modes', 'gray']]),
      featureRow('First-time onboarding', 'A short welcome setup asks for mode, text size, theme, homepage, website shortcuts, passwords, AI, voice, messages, learning, contrast, motion and readable font. Any step can be skipped.', [['All modes', 'gray']]),
      featureRow('Helpful suggestions from my habits', 'Optional: a banner may suggest bigger text, keeping Easy Mode or adding a favorite after a few local signals. Nothing changes unless you choose the suggestion.', [['All modes', 'gray']]),
    ]);
    const privacy = group('Privacy and security', [
      featureRow('Tor shield', 'Routes Satrine browser traffic through the Tor network and waits until the circuit is ready. Tor is not a VPN.', [['All modes', 'gray']]),
      featureRow('Free VPN', 'Routes browser traffic through Cloudflare WARP on this computer, with no account or payment. Tor has priority when both are on.', [['All modes', 'gray']]),
      featureRow('Tracker blocking', 'Blocks requests to known advertising and analytics domains. Advanced Mode adds Tracker Intelligence with reports for each website.', [['All modes', 'gray']]),
      featureRow('Ad blocking', 'Blocks ad requests and hides ad spaces with the free EasyList, EasyPrivacy and uBlock Origin filter lists, in normal, private and container tabs.', [['All modes', 'gray']]),
      featureRow('HTTPS upgrades and link cleaning', 'HTTP pages are upgraded to HTTPS before a request leaves. Tracking parameters such as utm_*, fbclid and gclid are removed from page addresses.', [['All modes', 'gray']]),
      featureRow('Private tabs', 'An in-memory session for private browsing. Cookies and storage are deleted when the last private tab closes, and private pages never enter history.', [['All modes', 'gray']]),
      featureRow('Password Vault', 'Saves passwords encrypted for this Windows user. Viewing them needs your master password; an optional 6-digit code adds a second step.', [['All modes', 'gray']]),
      featureRow('Satrine Safe Browsing', 'Warns you about dangerous pages and downloads before they open.', [['All modes', 'gray']]),
      featureRow('Leak reduction', 'WebRTC is disabled and browser details look like a common desktop browser, so websites learn less about your computer.', [['All modes', 'gray']]),
      featureRow('Remember Me and website sessions', 'Keeps or clears website sign-ins for each website, with a list of the sites that keep you signed in.', [['All modes', 'gray']]),
    ]);
    const tools = (window.SatrineAdvanced && typeof window.SatrineAdvanced.featureList === 'function') ? window.SatrineAdvanced.featureList() : [];
    const toolRows = tools.map((t) => featureRow(`${t.no} ${t.title}`, t.desc, [[t.category, 'gray'], [`Release ${t.release}`, '']], t.id));
    const advanced = group('Advanced Mode tools (15)', toolRows.length ? toolRows : ['<div class="setting-empty">Advanced Mode tools load with the browser.</div>']);
    return `<div class="section-title">Satrine Features</div>
      <div class="settings-card"><div class="feature-intro">Every feature in Satrine with a short note on what it does. Type a word in the settings search box above to find a feature, or pick a category. Advanced Mode tools open with the Open button when Advanced Mode is on.</div>${modes}</div>
      <div class="settings-card">${everyday}</div>
      <div class="settings-card">${companion}</div>
      <div class="settings-card">${privacy}</div>
      <div class="settings-card">${advanced}</div>`;
  }
  function renderSettingsModal() {
    const s = state.settings;
    const tor = state.tor;
    const vpn = state.vpn || {};
    const torButtonLabel = !tor.enabled ? 'Turn on' : tor.status === 'error' ? 'Retry' : 'Turn off';
    const torHelp = tor.status === 'connected'
      ? 'Connected. External browser traffic is routed through Tor, and WebRTC is blocked.'
      : tor.status === 'starting'
        ? (tor.message || 'Connecting to Tor. External traffic is blocked until the circuit is ready.')
        : tor.status === 'error'
          ? (tor.message || 'Tor could not connect. Use Retry, or turn the shield off knowingly.')
          : (tor.enabled ? 'Starting Tor...' : 'Tor is off. Browser traffic goes directly to websites.');

    // Each switch is named by its visible title (a real label) and described by its help text, so
    // screen readers say "High contrast, switch, off" instead of an unnamed checkbox.
    const toggleRow = (key, name, help, checked) => `<div class="setting-row">
      <div class="setting-label"><label class="name" for="setting-${key}">${name}</label><span class="help" id="setting-help-${key}">${help}</span></div>
      <div class="setting-control"><label class="switch"><input id="setting-${key}" type="checkbox" data-setting="${key}" aria-describedby="setting-help-${key}" ${checked ? 'checked' : ''}><span class="slider" aria-hidden="true"></span></label></div>
    </div>`;

    const stats = state.stats;
    const db = state.defaultBrowser || {};
    const defaultHelp = db.isDefault
      ? 'Satrine is your default browser for web links.'
      : db.supported
        ? 'Satrine is not your default browser yet. Windows asks you to confirm in Default apps settings.'
        : 'Setting the default browser is only available on Windows.';
    const defaultControl = db.isDefault
      ? '<span class="pill-static">Default</span>'
      : db.supported
        ? '<button type="button" class="btn small primary" data-action="set-default">Set as default</button>'
        : '<span class="pill-static gray">Not available</span>';
    const extensionRows = extensionEntries === null
      ? '<div class="loading-inline">Loading extensions...</div>'
      : (extensionEntries.length
        ? `<div class="ext-list">${extensionEntries.map((ext) => `<div class="ext-row">
            <div class="row-main">
              <div class="row-title">${esc(ext.name)}${ext.version ? ` <span class="ext-ver">${esc(ext.version)}</span>` : ''}</div>
              <div class="row-sub">${esc(ext.path)}${ext.error ? ` · ${esc(ext.error)}` : ''}</div>
            </div>
            <span class="pill-static ${ext.loaded ? '' : 'red'}">${ext.loaded ? 'Loaded' : (ext.error ? 'Failed' : 'Not loaded')}</span>
            <button type="button" class="row-x" data-ext-remove="${esc(ext.path)}" title="Remove extension" aria-label="Remove extension">${icon('trash')}</button>
          </div>`).join('')}</div>`
        : '<div class="setting-empty">No extensions added yet. Add an unpacked extension folder that contains a manifest.json file.</div>');
    const categoryButtons = SETTINGS_CATEGORIES.map(([id, label]) => `<button type="button" class="settings-cat${settingsCategory === id ? ' active' : ''}" data-settings-cat="${id}" aria-pressed="${settingsCategory === id ? 'true' : 'false'}">${esc(label)}</button>`).join('');
    return `<div class="modal-card narrow">${modalHeader('sliders', '', 'Settings', 'Find any option with search or a category')}
      <div class="modal-body">
        <div class="settings-tools">
          <div class="settings-search-box">${icon('search')}<input id="settings-search" type="search" placeholder="Search settings (for example: theme, downloads, passwords)" aria-label="Search settings" autocomplete="off" spellcheck="false" value="${esc(settingsSearch)}"><button type="button" class="btn small" data-action="clear-settings-search" ${settingsSearch ? '' : 'hidden'}>Clear</button></div>
          <div class="settings-cats" role="group" aria-label="Settings categories">${categoryButtons}</div>
        </div>
        <div class="settings-search-empty" id="settings-search-empty" hidden>No settings match “<span id="settings-search-empty-text"></span>”. Try another word or choose All settings.</div>
        <div class="security-note">${icon('shield')}<div><strong>Tor is not a VPN.</strong> The Tor shield routes this browser through the Tor network. The separate <strong>Free VPN</strong> routes this browser through free Cloudflare WARP (no account, no payment). Neither covers other apps. If both are on, Tor has priority. Satrine does not include all of Tor Browser's hardening, and fingerprint shielding is partial. Satrine AI sends prompts to third-party free AI services (Kilo Gateway and fallbacks), through the active Tor or Free VPN route.</div></div>

        <div class="settings-section" data-cat="easy accessibility">
          <div class="section-title">Easy Mode and accessibility</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Browsing mode</span><span class="help">Easy Mode shows bigger controls, a simpler home page and a clear bar of large buttons. Switching mode never deletes tabs, bookmarks, history or saved passwords.</span></div>
              <div class="setting-control"><select id="setting-experienceMode" data-setting="experienceMode" aria-label="Browsing mode">${selectOptions([['easy', 'Easy Mode'], ['standard', 'Standard Mode'], ['advanced', 'Advanced Mode']], s.experienceMode || 'standard')}</select></div>
            </div>
            ${toggleRow('explainIt', 'Explain it', 'Easy Mode only. Highlight words on a webpage or right-click a word to get a plain-language explanation from Satrine AI. Turn this off to hide the Explain it button and right-click item.', s.explainIt !== false)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Text size</span><span class="help">Makes words easier to read in the browser and on websites. You can also hold Ctrl and press + or - to zoom one page.</span></div>
              <div class="setting-control"><select id="setting-textSize" data-setting="textSize" aria-label="Text size">${selectOptions([['small', 'Small'], ['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], s.textSize || 'normal')}</select></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Interface scaling</span><span class="help">Makes tabs, buttons, the address bar and dialogs bigger. Text size also makes page text bigger.</span></div>
              <div class="setting-control"><select id="setting-interfaceScale" data-setting="interfaceScale" aria-label="Interface scaling">${selectOptions([['normal', 'Normal'], ['large', 'Large'], ['xlarge', 'Extra large']], s.interfaceScale || 'normal')}</select></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Text spacing</span><span class="help">Adds more space between lines and words on pages that support it. Useful for readers who find dense text hard to follow.</span></div>
              <div class="setting-control"><select id="setting-textSpacing" data-setting="textSpacing" aria-label="Text spacing">${selectOptions([['normal', 'Normal'], ['comfortable', 'Comfortable'], ['wide', 'Wide']], s.textSpacing || 'normal')}</select></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Navigation layout</span><span class="help">Simple hides secondary toolbar buttons for a calmer window. The address bar, tabs, Back, Forward, Reload, Home and the menu stay.</span></div>
              <div class="setting-control"><select id="setting-navigationLayout" data-setting="navigationLayout" aria-label="Navigation layout">${selectOptions([['full', 'Full toolbar'], ['simple', 'Simple toolbar']], s.navigationLayout || 'full')}</select></div>
            </div>
            ${toggleRow('highContrast', 'High contrast colors', 'Use pure black backgrounds, bright white text and yellow focus rings in the browser window. Web pages keep their own colors.', s.highContrast)}
            ${toggleRow('reducedMotion', 'Reduce motion', 'Turn off most animations and smooth scrolling in the browser and on built-in pages.', s.reducedMotion)}
            ${toggleRow('bigButtons', 'Big Button Mode', 'Make buttons, tabs and click targets bigger everywhere, including the toolbars, dialogs and Easy bar. Nothing is removed.', s.bigButtons)}
            ${toggleRow('readableFont', 'Readable font', 'Use a clear, wide font with a little extra letter spacing on websites and built-in pages.', s.readableFont)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Reading Comfort</span><span class="help">Open the easy accessibility center with big text size buttons, Light and Dark theme, readable font, spacing, zoom and Reading Mode.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="open-reading">Open Reading Comfort</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="ai">
          <div class="section-title">AI Assistant</div>
          <div class="settings-card">
            ${toggleRow('aiEnabled', 'Satrine AI help', 'Show the Satrine AI button and panel. Simple Help answers without the internet. Other prompts go to free third-party AI services.', s.aiEnabled !== false)}
            ${toggleRow('simpleAi', 'Simple AI explanations', 'Ask Satrine AI to use short sentences, plain words and one step at a time. Good for beginners and anyone who wants less jargon.', s.simpleAi !== false)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Everyday helpers</span><span class="help">Check This Website, Read This Page to Me, Translate This Page, Permission Guardian, Privacy Checkup, My Notes, Website Reminders, Family &amp; Friends and Learn As You Browse live in the Companion menu. These buttons open them here.</span></div>
              <div class="setting-control companion-btn-grid">
                <button type="button" class="btn small" data-action="open-site-check">Check This Website</button>
                <button type="button" class="btn small" data-action="open-read-aloud">Read This Page to Me</button>
                <button type="button" class="btn small" data-action="open-translate">Translate This Page</button>
                <button type="button" class="btn small" data-action="open-permissions">Permission Guardian</button>
                <button type="button" class="btn small" data-action="open-privacy">Privacy Checkup</button>
                <button type="button" class="btn small" data-action="open-notes">My Notes</button>
                <button type="button" class="btn small" data-action="open-reminders">Website Reminders</button>
                <button type="button" class="btn small" data-action="open-family-connect">Family &amp; Friends</button>
                <button type="button" class="btn small" data-action="open-learn">Learn As You Browse</button>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="privacy">
          <div class="section-title">Privacy and Security</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Tor shield</span><span class="help">${esc(torHelp)}</span></div>
              <div class="setting-control">${torPillForSettings(tor)}<button type="button" class="btn small" data-action="toggle-tor">${torButtonLabel}</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Free VPN</span><span class="help">${esc(vpnHelpText(vpn))}</span></div>
              <div class="setting-control">${vpnPillForSettings(vpn)}${vpn.enabled && !vpn.waitingForTor && vpn.status !== 'connected' && vpn.status !== 'starting' ? '<button type="button" class="btn small" data-action="retry-vpn">Retry</button>' : ''}<label class="switch"><input id="setting-vpnEnabled" type="checkbox" data-setting="vpnEnabled" ${vpn.enabled ? 'checked' : ''} aria-label="Free VPN"><span class="slider"></span></label></div>
            </div>
            ${toggleRow('httpsOnly', 'HTTPS-Only mode', 'Try HTTPS first on every website. .onion sites and local addresses are left on HTTP. A site without HTTPS may fail to load.', s.httpsOnly)}
            ${toggleRow('blockTrackers', 'Block trackers and ad networks', 'Cancels requests to a built-in list of common tracking, analytics and advertising domains.', s.blockTrackers)}
            ${toggleRow('blockAds', 'Block ads on websites', 'Blocks ad requests and hides ad spaces with the free EasyList, EasyPrivacy and uBlock Origin filter lists. Filter lists update automatically.', s.blockAds !== false)}
            ${toggleRow('stripParams', 'Remove tracking parameters', 'Strips utm_* and common click IDs from page addresses.', s.stripParams)}
            ${toggleRow('confirmActions', 'Accidental click protection', 'Ask before deleting a favorite, removing a saved login, closing several tabs at once, clearing history or removing website permissions.', s.confirmActions !== false)}
            <div class="setting-row"><div class="setting-label"><span class="name">WebRTC</span><span class="help">Peer-to-peer connections are disabled in web pages so they cannot reveal your real address.</span></div><div class="setting-control"><span class="pill-static">Blocked</span></div></div>
            <div class="setting-row"><div class="setting-label"><span class="name">Fingerprint shielding</span><span class="help">Normalizes user agent, platform, language, timezone and WebGL values. Google sign-in pages keep the real browser values so you can sign in. This is partial protection, not a guarantee against fingerprinting.</span></div><div class="setting-control"><span class="pill-static amber">Partial</span></div></div>
            <div class="setting-row"><div class="setting-label"><span class="name">Sensitive permissions</span><span class="help">Camera, microphone, location, notifications, MIDI and screen capture requests are denied.</span></div><div class="setting-control"><span class="pill-static">Denied</span></div></div>
            <div class="setting-row"><div class="setting-label"><span class="name">Referrer and tracking headers</span><span class="help">Same-site referrers are kept and cross-site referrers are trimmed to the origin, so logins and media load. Do Not Track and Global Privacy Control are sent.</span></div><div class="setting-control"><span class="pill-static">Trimmed</span></div></div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">History</span><span class="help">See the pages you visited, remove single visits, or clear history by date (last hour, last 24 hours, last 7 days, last 4 weeks or all time). Private tabs never appear in history.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-history">Open History</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Remember Me &amp; website sessions</span><span class="help">See which websites store cookies, mark trusted sites, or clear cookies for one website. Clearing cookies signs you out. Satrine never promises permanent sign-in; each website decides when its session expires.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-remember">Manage sessions</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Clear browsing data</span><span class="help">Private tabs always clear their cookies and storage when the last private tab closes. Clearing cookies signs you out of websites on normal tabs. Downloads you saved stay on disk. History can be cleared by date in the History window.</span></div>
              <div class="setting-control"></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">History, cookies and cache</span><span class="help">Clearing cookies signs you out of websites. This does not change bookmarks, settings, your Password Vault or downloaded files.</span></div>
              <div class="setting-control button-row">
                <button type="button" class="btn small" data-clear="history">Clear history</button>
                <button type="button" class="btn small" data-clear="cookies">Clear cookies &amp; cache</button>
                <button type="button" class="btn small danger" data-clear="all">Clear everything</button>
              </div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="appearance">
          <div class="section-title">Appearance</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Theme</span><span class="help">Colors for the browser window, tabs and dialogs. Choose Satrine Dark, Satrine Light, or Match Windows to follow the Windows light or dark setting. Web pages keep their own colors. The default Satrine Dark theme shows the Satrine logo in its original purple, blue and orange artwork. Browse the theme gallery for more themes.</span></div>
              <div class="setting-control theme-select-control"><select id="setting-theme" data-setting="theme" aria-label="Browser theme">
                ${THEMES.map((t) => `<option value="${esc(t.id)}" ${s.theme === t.id ? 'selected' : ''}>${esc(t.name)}${t.id === 'space' ? ' (default)' : ''}</option>`).join('')}
              </select><button type="button" class="btn small" data-action="open-themes">Browse themes...</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Custom accent color</span><span class="help">Pick any color with the wheel. Buttons, focus rings, Satrine AI and the Satrine logo follow it. Selecting a preset theme returns to that theme's color. The default Satrine Dark theme with no custom color shows the logo's original purple, blue and orange artwork.</span></div>
              <div class="setting-control theme-color-control">${accentControlsHtml()}</div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Theme background</span><span class="help">Upload your own image for the browser bars, dialogs and New Tab page. Stored on this computer and never used in private tabs.</span></div>
              <div class="setting-control theme-bg-control">${backgroundControlsHtml()}</div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Restore to default</span><span class="help">Put the theme and all Satrine settings back to their default values. The Satrine logo returns to its original purple, blue and orange artwork. Bookmarks, history, saved passwords, open tabs, downloads, added extensions, quick shortcuts, quick links, trusted websites, family links, learned lessons, onboarding and the Tor and VPN route choices stay as they are.</span></div>
              <div class="setting-control button-row">${restoreDefaultsConfirm
                ? `<button type="button" class="btn small primary" data-action="restore-default-confirm">Yes, restore defaults</button><button type="button" class="btn small" data-action="restore-default-cancel">Cancel</button>`
                : `<button type="button" class="btn small danger" data-action="restore-default">Restore to default</button>`}</div>
            </div>
            ${restoreDefaultsConfirm ? '<div class="rescue-confirm" role="status"><span>Restore the theme and settings to their default values now? Bookmarks, history, saved passwords and open tabs are not changed.</span></div>' : ''}
          </div>
        </div>

        <div class="settings-section" data-cat="passwords">
          <div class="section-title">Passwords</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Password Vault</span><span class="help">Save logins on this computer and view them in a locked vault. The vault uses a master password, optional 6-digit 2FA code and optional One-Tap Unlock with Windows Hello. Autofill works only when the website matches, on normal tabs and sign-in popups. If a saved password changes on a website, Satrine asks before updating it. Private tabs never autofill or save passwords.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-passwords">Open Password Vault</button></div>
            </div>
            ${toggleRow('savePasswords', 'Offer to save passwords', 'When on, Satrine asks to save a new login after you sign in on a website. Turn it off to opt out of saving passwords.', s.savePasswords !== false)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Lock Password Vault after inactivity</span><span class="help">The vault locks itself when you have not used it for this long. Choose Never only if nobody else uses this computer.</span></div>
              <div class="setting-control"><select id="setting-vaultAutoLockMinutes" data-setting="vaultAutoLockMinutes" aria-label="Password Vault auto-lock">${selectOptions([['0', 'Never'], ['1', 'After 1 minute'], ['5', 'After 5 minutes'], ['15', 'After 15 minutes'], ['30', 'After 30 minutes']], String(s.vaultAutoLockMinutes == null ? 5 : s.vaultAutoLockMinutes))}</select></div>
            </div>
            ${toggleRow('passwordManagement', 'Password Vault and password help', 'When off, Satrine does not offer to save or fill passwords, and hides password help tools. Saved logins stay on this computer.', s.passwordManagement !== false)}
          </div>
        </div>

        <div class="settings-section" data-cat="appearance">
          <div class="section-title">Home dashboard</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Weather city</span><span class="help">Type your city for the Daily Dashboard weather card. Satrine uses the free Open-Meteo service (no account). Only the city name is sent.</span></div>
              <div class="setting-control"><input id="setting-weatherCity" type="text" data-setting-text="weatherCity" value="${esc(s.weatherCity || '')}" placeholder="For example: Chicago" maxlength="80" autocomplete="off"><button type="button" class="btn small" data-action="save-weather-city">Save city</button></div>
            </div>
            <div class="setting-row"><div class="setting-label"><span class="name">Homepage dashboard cards</span><span class="help">Choose what appears on the New Tab and Easy Mode home screen. Quick shortcuts stay available.</span></div><div class="setting-control"></div></div>
            <div class="dashboard-toggles">
              ${[['clock', 'Clock and date'], ['weather', 'Weather'], ['favorites', 'Favorite websites'], ['recent', 'Recently visited'], ['downloads', 'My Downloads'], ['shortcuts', 'Quick shortcuts']].map(([key, label]) => `<label class="dashboard-toggle"><input type="checkbox" data-dashboard-card="${key}" ${(!s.dashboard || s.dashboard[key] !== false) ? 'checked' : ''}><span>${label}</span></label>`).join('')}
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Quick shortcuts</span><span class="help">Choose your email provider for My Email, your bank for My Bank, and your own shortcuts for the Quick Shortcuts on New Tab and Easy Mode home. Each shortcut can be changed, hidden or removed.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="open-quick-shortcuts">Edit shortcuts</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="extensions">
          <div class="section-title">Extensions</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Unpacked extensions</span><span class="help">Add an unpacked extension folder that contains a manifest.json file. Chrome Web Store installs are not supported. Extensions run in normal tabs only, not in private tabs.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="add-extension" ${extensionBusy ? 'disabled' : ''}>${extensionBusy ? 'Adding...' : 'Add extension folder...'}</button></div>
            </div>
            ${extensionError ? `<div class="form-error">${esc(extensionError)}</div>` : ''}
            ${extensionRows}
          </div>
        </div>

        <div class="settings-section" data-cat="downloads">
          <div class="section-title">Downloads</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Downloads list</span><span class="help">Open a finished file, show it in its folder, try a failed download again, or remove a record from the list. Satrine warns you before a download that looks dangerous, and dangerous files are held until you decide.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="open-downloads">Open Downloads</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Download folder</span><span class="help">Regular downloads are saved here: ${esc((state.info && state.info.downloadDir) || '')}</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="choose-download-dir">Change folder...</button></div>
            </div>
            ${toggleRow('askDownloadLocation', 'Ask where to save each file', 'When on, Windows shows a Save As window for every regular download. You can pick any folder there.', s.askDownloadLocation)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Default torrent save folder</span><span class="help">New torrents are saved here unless you choose another folder for one torrent: ${esc((state.info && state.info.torrentDir) || '')}</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="choose-torrent-dir">Change folder...</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="search">
          <div class="section-title">Search Engine</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Search engine</span><span class="help">${esc(searchEngineHelp())} The address bar and the New Tab search box use this engine when you type search words instead of a web address.</span></div>
              <div class="setting-control"><select id="setting-searchEngine" data-setting="searchEngine" aria-label="Search engine">${selectOptions(searchEngineOptions(), currentSearchEngine().id)}</select></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Custom search name</span><span class="help">Shown in the search engine list when Custom search is selected. For example: My Library. Save the name, then pick Custom search above.</span></div>
              <div class="setting-control"><input id="setting-customSearchName" type="text" data-setting-text="customSearchName" value="${esc(s.customSearchName || '')}" placeholder="My search" maxlength="30" autocomplete="off"></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Custom search address</span><span class="help">An https address with %s where the search words go. For example: https://example.com/search?q=%s. HTTP and script addresses are refused.</span></div>
              <div class="setting-control"><input id="setting-customSearchUrl" type="text" data-setting-text="customSearchUrl" value="${esc(s.customSearchUrl || '')}" placeholder="https://example.com/search?q=%s" maxlength="500" autocomplete="off" spellcheck="false"></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Satine index and crawler</span><span class="help">Satine builds its own web index on this computer. Open the dashboard to start a crawl, see live crawl statistics, test the ranking, and remove pages. No other search provider is contacted.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="open-satine-admin">Open Satine Dashboard</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="startup">
          <div class="section-title">Startup Behavior</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Default browser</span><span class="help">${esc(defaultHelp)}</span></div>
              <div class="setting-control">${defaultControl}</div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Homepage</span><span class="help">Leave blank to open the New Tab page. Enter a full web address to use a custom homepage.</span></div>
              <div class="setting-control"><input id="setting-homepage" type="text" data-setting-text="homepage" value="${esc(s.homepage || '')}" placeholder="about:newtab" spellcheck="false"><button type="button" class="btn small" data-action="save-homepage">Save</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Welcome page</span><span class="help">Open the Welcome to Satrine page again. It covers all features, why choose Satrine, and a comparison with Chrome, Edge, Firefox and Opera.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-welcome">Open Welcome Page</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Open tabs after a restart</span><span class="help">Satrine saves your open web tabs in session.json when it closes. If Satrine closed unexpectedly, Satrine Rescue can bring those tabs back. Private tabs are never saved.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-rescue">Open Satrine Rescue</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="general">
          <div class="section-title">General</div>
          <div class="settings-card">
            ${toggleRow('verticalTabs', 'Vertical tabs', 'Show open tabs in a side strip on the left side of the window.', s.verticalTabs)}
            ${toggleRow('tabSleepEnabled', 'Sleep tabs after 1 hour unused', 'Background tabs you have not opened for 1 hour go to sleep and free memory. They reload when you click them. Pinned, private and audio tabs stay awake.', s.tabSleepEnabled)}
            ${toggleRow('showShortcuts', 'Website shortcuts on New Tab', 'Show large shortcuts to your most visited websites on the New Tab page. Easy Mode shows them bigger.', s.showShortcuts !== false)}
            ${toggleRow('learnEnabled', 'Learn as you browse lessons', 'Show the friendly lessons in Help & Support and the Companion menu. You can turn them off at any time.', s.learnEnabled !== false)}
            ${toggleRow('experienceLearning', 'Helpful suggestions from my habits', 'Satrine may suggest bigger text, Easy Mode or a homepage favorite based on how you browse. It never changes a setting without your approval. Counts stay on this computer.', s.experienceLearning !== false)}
            ${toggleRow('voiceEnabled', 'Talk to Satrine voice commands', 'Show the microphone button for simple spoken commands. Satrine asks for microphone permission the first time and shows a banner while the microphone is on. Speech is recognized on this computer with Windows speech recognition.', s.voiceEnabled)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Help &amp; Support</span><span class="help">Open plain-language guides for passwords, downloads, bookmarks, safety warnings, Family Assist and more. Press F1 at any time.</span></div>
              <div class="setting-control"><button type="button" class="btn small primary" data-action="open-help">Open Help &amp; Support</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="bookmarks">
          <div class="section-title">Bookmarks</div>
          <div class="settings-card">
            ${toggleRow('showBookmarksBar', 'Show bookmarks bar', 'Show your bookmarks under the address bar for one-click access.', s.showBookmarksBar)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Bookmark Manager</span><span class="help">Add a bookmark with the star in the address bar or Ctrl+D. In the manager you can search, edit, move bookmarks into folders, show them on your homepage, and import or export bookmarks. Bookmarks stay on this computer.</span></div>
              <div class="setting-control button-row"><button type="button" class="btn small primary" data-action="open-bookmarks">Open Bookmark Manager</button><button type="button" class="btn small" data-action="open-import">Import bookmarks...</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="notifications">
          <div class="section-title">Notifications</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Browser messages</span><span class="help">Choose whether small helpful messages appear at the bottom of the window. Warnings and errors always appear.</span></div>
              <div class="setting-control"><select id="setting-notifications" data-setting="notifications" aria-label="Browser messages">${selectOptions([['all', 'Show all helpful messages'], ['important', 'Only important messages']], s.notifications || 'all')}</select></div>
            </div>
            ${toggleRow('quietMode', 'Quiet Browsing Mode', 'Hide non-essential messages, suggestions and animations. Safety warnings, errors and Undo buttons always appear.', s.quietMode)}
          </div>
        </div>

        <div class="settings-section" data-cat="features" id="settings-section-features">${satrineFeaturesHtml()}</div>

        <div class="settings-section" data-cat="updates" id="settings-section-updates">
          <div class="section-title">Updates</div>
          <div class="settings-card">
            ${toggleRow('autoUpdateCheck', 'Check for updates automatically', 'Satrine checks the GitHub releases of Satrine Browser when it starts and every 6 hours. When a newer version is ready, a bar at the top of the window shows Update Satrine.', s.autoUpdateCheck !== false)}
            <div class="setting-row">
              <div class="setting-label"><span class="name">Update channel</span><span class="help">Stable gets full releases only. Beta also gets test releases with a name like 1.8.0-beta.1. You can switch back at any time.</span></div>
              <div class="setting-control"><select id="setting-updateChannel" data-setting="updateChannel" aria-label="Update channel">${selectOptions([['stable', 'Stable (full releases)'], ['beta', 'Beta (test releases too)']], s.updateChannel === 'beta' ? 'beta' : 'stable')}</select></div>
            </div>
          </div>
          <div class="settings-card" id="update-section-body" style="margin-top:10px">${updateSectionInner()}</div>
        </div>

        <div class="settings-section" data-cat="about" id="settings-section-backup">
          <div class="section-title">Back up and restore</div>
          <div class="settings-card">
            <div class="setting-row">
              <div class="setting-label"><span class="name">Back up my Satrine</span><span class="help">Saves one backup file with your bookmarks and favorite websites, history, notes, reminders and settings. Saved passwords are never in this file. Keep the backup file in a safe place.</span></div>
              <div class="setting-control button-row"><button type="button" class="btn small primary" data-action="backup-create" ${backupBusy ? 'disabled' : ''}>Back up my Satrine</button><button type="button" class="btn small" data-action="backup-restore" ${backupBusy ? 'disabled' : ''}>Restore my Satrine</button></div>
            </div>
            <div class="setting-row">
              <div class="setting-label"><span class="name">Password Vault backup</span><span class="help">Your saved passwords stay out of the Satrine backup file. Open the Password Vault and choose Back up vault... to save them in their own file locked with a password you choose. Restore vault backup... brings them back on this or another computer.</span></div>
              <div class="setting-control"><button type="button" class="btn small" data-action="open-vault-backup">Open Password Vault</button></div>
            </div>
          </div>
        </div>

        <div class="settings-section" data-cat="about">
          <div class="section-title">About Satrine</div>
          <div class="about-grid">
            <div class="about-cell"><div class="k">Satrine Browser</div><div class="v">${esc(state.info.appVersion)} · Designed for the Way You Browse.</div></div>
            <div class="about-cell"><div class="k">Created By</div><div class="v">Chris Kelley and Craig Norris</div></div>
            <div class="about-cell"><div class="k">Engine</div><div class="v">Electron ${esc(state.info.electron)} · Chromium ${esc(state.info.chrome)}</div></div>
            <div class="about-cell"><div class="k">Tor</div><div class="v">Expert Bundle ${esc(state.info.tor)} · SOCKS5 on 127.0.0.1:${esc(tor.port)}</div></div>
            <div class="about-cell"><div class="k">Search engine</div><div class="v">${esc(currentSearchEngine().name)} · ${currentSearchEngine().builtIn ? 'built-in index + local bookmarks and history' : 'public search engine, opened through your current route'}</div></div>
            <div class="about-cell"><div class="k">Satrine AI</div><div class="v">Kilo Gateway + fallbacks · no API key · local fallback if all routes fail</div></div>
            <div class="about-cell"><div class="k">Blocked this session</div><div class="v">${esc(stats.adsBlocked)} ads · ${esc(stats.trackersBlocked)} trackers · ${esc(stats.httpsUpgrades)} HTTPS upgrades · ${esc(stats.paramsStripped)} cleaned links</div></div>
            <div class="about-cell"><div class="k">Local data folder</div><div class="v">Bookmarks, history and settings stay on this computer.</div></div>
          </div>
        </div>
      </div></div>`;
  }

  // Replace the modal DOM. A blur/change event during innerHTML removal can call back into the
  // modal code; the guard stops a second innerHTML replacement while the first is still running.
  let modalRendering = false;
  function renderModal(opts = {}) {
    if (modalRendering) return;
    modalRendering = true;
    try { renderModalContent(opts); } finally { modalRendering = false; }
  }

  // -------------------------------------------------------------------------
  // Satrine Companion helpers: My Notes, Website Reminders, Permission Guardian,
  // Privacy Checkup, Check This Website, Translate This Page, Read This Page to Me,
  // Learn As You Browse and Family & Friends. Private data stays on this computer
  // unless the user approves sending page text to Satrine AI.
  // -------------------------------------------------------------------------
  function companion() {
    return (state && state.companion) || { lessons: [], familyLinks: [], familyKinds: ['Email', 'Video call', 'Messages', 'Other'], permissionKinds: [], languages: [] };
  }
  function permissionLabel(key) {
    const found = (companion().permissionKinds || []).find((p) => p.key === key);
    return found ? found.label : key;
  }
  function permissionHelp(key) {
    const found = (companion().permissionKinds || []).find((p) => p.key === key);
    return found ? found.help : '';
  }
  function formatWhen(ms) {
    try { return new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); } catch (_) { return formatTime(ms); }
  }
  function siteOfTab(tab) {
    if (!tab || tab.newTab || tab.private || !/^https?:/i.test(String(tab.url || ''))) return null;
    return { url: tab.url, host: hostOf(tab.url), title: tab.title || hostOf(tab.url) || '' };
  }

  async function loadNotes() {
    const res = await fire(api.notesList(), 'Could not load your notes.');
    if (!modal || modal.type !== 'notes') return;
    notesState.items = res && res.ok && Array.isArray(res.notes) ? res.notes : [];
    notesState.loading = false;
    renderModal();
  }
  async function saveNoteFromModal() {
    if (notesState.busy) return;
    const title = notesState.title.trim();
    const body = notesState.body.trim();
    if (!title && !body) { notesState.error = 'Type something in the note first.'; renderModal(); return; }
    notesState.busy = true; notesState.error = '';
    let res = null;
    try { res = await api.notesSave({ id: notesState.editingId || '', title, body, url: notesState.url, pageTitle: notesState.pageTitle }); } catch (err) { res = { ok: false, error: err.message }; }
    notesState.busy = false;
    if (!res || !res.ok) { notesState.error = (res && res.error) || 'Could not save the note.'; renderModal(); return; }
    notesState.items = res.notes || notesState.items;
    notesState.editingId = null; notesState.title = ''; notesState.body = ''; notesState.url = ''; notesState.pageTitle = ''; notesState.error = '';
    showToast('Note saved.', 'success');
    renderModal();
  }
  function editNoteFromModal(id) {
    const note = notesState.items.find((n) => n.id === id);
    if (!note) return;
    notesState.editingId = note.id; notesState.title = note.title; notesState.body = note.body; notesState.url = note.url || ''; notesState.pageTitle = note.pageTitle || ''; notesState.error = '';
    renderModal();
    // Move the cursor to the note text for quick edits, but never steal focus from a field the user already picked.
    requestAnimationFrame(() => {
      const el = $('note-body');
      const active = document.activeElement;
      if (el && (!active || active === document.body || active === el)) el.focus();
    });
  }
  function cancelNoteEdit() {
    notesState.editingId = null; notesState.title = ''; notesState.body = ''; notesState.url = ''; notesState.pageTitle = ''; notesState.error = '';
    renderModal();
  }
  async function removeNoteFromModal(id) {
    if (notesState.busy) return;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm('Delete this note? This cannot be undone.')) return;
    notesState.busy = true;
    let res = null;
    try { res = await api.notesRemove(id); } catch (err) { res = { ok: false, error: err.message }; }
    notesState.busy = false;
    if (res && res.ok) {
      notesState.items = res.notes || [];
      if (notesState.editingId === id) { notesState.editingId = null; notesState.title = ''; notesState.body = ''; notesState.url = ''; notesState.pageTitle = ''; }
      showToast('Note deleted.', 'success');
    } else showToast((res && res.error) || 'Could not delete the note.', 'error');
    renderModal();
  }
  async function exportNotesFromModal() {
    let res = null;
    try { res = await api.notesExport(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || res.canceled) return;
    showToast(res.ok ? `Notes backup saved (${res.count} note${res.count === 1 ? '' : 's'}).` : (res.error || 'Could not save the backup.'), res.ok ? 'success' : 'error');
  }
  async function loadReminders() {
    const res = await fire(api.remindersList(), 'Could not load your reminders.');
    if (!modal || modal.type !== 'reminders') return;
    remindersState.items = res && res.ok && Array.isArray(res.reminders) ? res.reminders : [];
    remindersState.loading = false;
    renderModal();
  }
  async function saveReminderFromModal() {
    if (remindersState.busy) return;
    const text = remindersState.text.trim();
    const site = remindersState.site.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    let url = '';
    let dueAt = 0;
    if (site) {
      url = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(site) ? `https://${site}/` : '';
      if (!url) { remindersState.error = 'Type a website address like example.com, or leave that box empty.'; renderModal(); return; }
    }
    if (remindersState.when) {
      const when = new Date(remindersState.when);
      if (Number.isNaN(when.getTime())) { remindersState.error = 'Choose a valid date and time.'; renderModal(); return; }
      dueAt = when.getTime();
    }
    if (!text) { remindersState.error = 'Type what you want to remember.'; renderModal(); return; }
    if (!url && !dueAt) { remindersState.error = 'Add a website or a date and time so Satrine knows when to remind you.'; renderModal(); return; }
    remindersState.busy = true; remindersState.error = '';
    let res = null;
    try { res = await api.remindersSave({ text, url, dueAt }); } catch (err) { res = { ok: false, error: err.message }; }
    remindersState.busy = false;
    if (!res || !res.ok) { remindersState.error = (res && res.error) || 'Could not save the reminder.'; renderModal(); return; }
    remindersState.items = res.reminders || remindersState.items;
    remindersState.text = ''; remindersState.site = ''; remindersState.when = '';
    showToast('Reminder saved.', 'success');
    renderModal();
  }
  async function reminderAction(id, action) {
    let res = null;
    try { res = await api.remindersAction(id, action); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || !res.ok) { if (res && res.error) showToast(res.error, 'error'); return; }
    remindersState.items = res.reminders || remindersState.items;
    if (reminderBanner && reminderBanner.id === id) { reminderBanner = null; renderReminderBanner(); }
    if (action === 'done') showToast('Reminder marked as done.', 'success');
    else if (action === 'snooze') showToast('Satrine will remind you again in 1 hour.', 'info');
    else if (action === 'remove') showToast('Reminder deleted.', 'success');
    if (modal && (modal.type === 'reminders' || modal.type === 'settings')) renderModal();
  }
  function renderReminderBanner() {
    if (!els.reminderBanner) return;
    const r = reminderBanner;
    els.reminderBanner.hidden = !r;
    if (!r) { els.reminderBanner.innerHTML = ''; return; }
    const when = r.dueAt ? ` - ${esc(formatWhen(r.dueAt))}` : '';
    els.reminderBanner.innerHTML = `<span class="reminder-ic">${icon('clock')}</span>
      <div class="reminder-text"><strong>Reminder${r.host ? ` for ${esc(r.host)}` : ''}${when}</strong><span>${esc(r.text)}</span></div>
      <div class="reminder-actions">
        ${r.url ? '<button type="button" class="btn small primary" data-reminder-action="open">Open website</button>' : ''}
        <button type="button" class="btn small" data-reminder-action="snooze">Remind me in 1 hour</button>
        <button type="button" class="btn small" data-reminder-action="done">Done</button>
        <button type="button" class="btn small ghost" data-reminder-action="close" title="Dismiss this reminder" aria-label="Dismiss this reminder">${icon('x')}</button>
      </div>`;
  }
  function renderNotesModal() {
    const st = notesState;
    const query = st.query.trim().toLowerCase();
    const list = st.items.filter((n) => !query || `${n.title}\n${n.body}\n${n.url || ''}`.toLowerCase().includes(query));
    const rows = list.map((n) => `<div class="note-item" data-note-id="${esc(n.id)}">
        <div class="note-item-head"><strong>${esc(n.title)}</strong><span class="note-date">${esc(formatWhen(n.updatedAt))}</span></div>
        ${n.body ? `<p class="note-body">${esc(n.body.slice(0, 260))}${n.body.length > 260 ? '...' : ''}</p>` : ''}
        ${n.url ? `<button type="button" class="note-page-link" data-note-open="${esc(n.url)}">${icon('globe')} ${esc(n.pageTitle || n.url)}</button>` : ''}
        <div class="button-row">
          <button type="button" class="btn small" data-note-edit="${esc(n.id)}">Edit</button>
          <button type="button" class="btn small danger" data-note-remove="${esc(n.id)}" ${st.busy ? 'disabled' : ''}>Delete</button>
        </div>
      </div>`).join('');
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('book', '', 'My Notes', 'Private notes saved on this computer only. Never store passwords, card numbers or medical details in notes.')}
      <div class="modal-body">
        <div class="companion-hero"><strong>${st.editingId ? 'Edit note' : 'New note'}</strong><p>Give the note a title, then write anything you want to remember. You can attach the page you are on now.</p></div>
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        <div class="note-form">
          <label class="field-label" for="note-title">Title</label>
          <input id="note-title" class="text-input" type="text" maxlength="120" placeholder="For example: Call the plumber" value="${esc(st.title)}" autocomplete="off">
          <label class="field-label" for="note-body">Note</label>
          <textarea id="note-body" class="text-input" rows="4" maxlength="20000" placeholder="Write your note here...">${esc(st.body)}</textarea>
          ${st.url ? `<div class="note-link">${icon('globe')} Linked page: ${esc(st.pageTitle || st.url)} <button type="button" class="btn small ghost" data-action="note-unlink">Remove link</button></div>` : ''}
        </div>
        <div class="button-row">
          <button type="button" class="btn primary" data-action="note-save" ${st.busy ? 'disabled' : ''}>${st.editingId ? 'Save changes' : 'Save note'}</button>
          ${st.editingId ? '<button type="button" class="btn" data-action="note-cancel">Cancel</button>' : '<button type="button" class="btn" data-action="note-link-current">Attach this page</button>'}
        </div>
        <div class="section-title" style="margin:14px 0 7px">Saved notes (${list.length})</div>
        <input id="note-search" class="text-input" type="search" placeholder="Search my notes" value="${esc(st.query)}" aria-label="Search my notes">
        ${st.loading ? '<p class="pw-note">Loading your notes...</p>' : (rows ? `<div class="note-list">${rows}</div>` : `<p class="pw-note">${st.items.length ? 'No notes match your search.' : 'No notes yet. Write your first note above.'}</p>`)}
        <p class="pw-note">Notes are stored in notes.json in the Satrine data folder. Use Export backup to save a copy you can keep.</p>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" data-close-modal>Close</button>
        <button type="button" class="btn" data-action="note-export" ${st.items.length ? '' : 'disabled'}>Export backup</button>
      </div>
    </div>`;
  }
  function renderRemindersModal() {
    const st = remindersState;
    const items = st.items || [];
    const rows = items.map((r) => `<div class="reminder-item${r.done ? ' done' : ''}" data-reminder-id="${esc(r.id)}">
        <div class="reminder-item-main"><strong>${esc(r.text)}</strong>
          <span class="reminder-meta">${r.host ? `${icon('globe')} ${esc(r.host)}` : ''}${r.dueAt ? ` ${icon('clock')} ${esc(formatWhen(r.dueAt))}` : ''}${r.done ? ' - Done' : ''}</span>
        </div>
        <div class="button-row">
          ${r.done ? '' : `<button type="button" class="btn small" data-reminder-action="done" data-reminder-id="${esc(r.id)}">Done</button>`}
          <button type="button" class="btn small danger" data-reminder-action="remove" data-reminder-id="${esc(r.id)}">Delete</button>
        </div>
      </div>`).join('');
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('clock', '', 'Website Reminders', 'Satrine shows a reminder at the top of the window when you open a website or when the time comes. Reminders stay on this computer.')}
      <div class="modal-body">
        <div class="companion-hero"><strong>New reminder</strong><p>Type what you want to remember. Add a website, a date and time, or both. Do not put passwords, card numbers or medical details in a reminder.</p></div>
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        <label class="field-label" for="reminder-text">What should Satrine remind you about?</label>
        <input id="reminder-text" class="text-input" type="text" maxlength="300" placeholder="For example: Pay the electricity bill" value="${esc(st.text)}" autocomplete="off">
        <div class="reminder-form-row">
          <div><label class="field-label" for="reminder-site">When I open this website (optional)</label>
            <input id="reminder-site" class="text-input" type="text" maxlength="120" placeholder="example.com" value="${esc(st.site)}" autocomplete="off">
            <button type="button" class="btn small ghost" data-action="reminder-use-current">Use the website open now</button></div>
          <div><label class="field-label" for="reminder-when">Or at this date and time (optional)</label>
            <input id="reminder-when" class="text-input" type="datetime-local" value="${esc(st.when)}"></div>
        </div>
        <div class="button-row"><button type="button" class="btn primary" data-action="reminder-save" ${st.busy ? 'disabled' : ''}>Save reminder</button></div>
        <div class="section-title" style="margin:14px 0 7px">My reminders (${items.filter((r) => !r.done).length} open)</div>
        ${st.loading ? '<p class="pw-note">Loading your reminders...</p>' : (rows ? `<div class="reminder-list">${rows}</div>` : '<p class="pw-note">No reminders yet. Add one above.</p>')}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button></div>
    </div>`;
  }
  async function loadPermissions() {
    const res = await fire(api.permissionsState(), 'Could not load Permission Guardian.');
    if (!modal || modal.type !== 'permissions') return;
    if (res && res.ok) { permState.rules = res.rules || []; permState.requests = res.requests || []; }
    permState.loading = false;
    renderModal();
  }
  async function setPermissionFromModal(origin, key, value) {
    if (permState.busy) return;
    permState.busy = true;
    let res = null;
    try { res = await api.permissionsSet(origin, key, value); } catch (err) { res = { ok: false, error: err.message }; }
    permState.busy = false;
    if (res && res.ok) {
      permState.rules = res.rules || []; permState.requests = res.requests || [];
      showToast(value === 'allow' ? `Allowed ${permissionLabel(key).toLowerCase()} for ${origin}.` : `Blocked ${permissionLabel(key).toLowerCase()} for ${origin}.`, 'success');
    } else showToast((res && res.error) || 'Could not save the permission.', 'error');
    renderModal();
  }
  async function forgetPermissionFromModal(origin, key) {
    let res = null;
    try { res = await api.permissionsForget(origin, key); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) { permState.rules = res.rules || []; permState.requests = res.requests || []; renderModal(); }
  }
  async function clearPermissionsFromModal() {
    if (permState.busy) return;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm('Remove every website permission choice? Websites stay blocked until you allow them again.')) return;
    permState.busy = true;
    let res = null;
    try { res = await api.permissionsClear(); } catch (err) { res = { ok: false, error: err.message }; }
    permState.busy = false;
    if (res && res.ok) { permState.rules = []; permState.requests = []; showToast('Website permission choices were removed.', 'success'); }
    else showToast((res && res.error) || 'Could not remove the permission choices.', 'error');
    if (modal && modal.type === 'permissions') renderModal();
  }
  function renderPermissionsModal() {
    const st = permState;
    const pending = (st.requests || []).map((r) => `<div class="perm-row pending" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}">
        <div class="perm-info"><strong>${esc(r.origin)}</strong><span>Asked to use your ${esc(permissionLabel(r.key).toLowerCase())}${r.count > 1 ? ` (${r.count} times)` : ''}. Satrine blocked it. ${esc(permissionHelp(r.key))}</span></div>
        <div class="perm-actions"><button type="button" class="btn small primary" data-perm-set="allow" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}" ${st.busy ? 'disabled' : ''}>Allow</button><button type="button" class="btn small" data-perm-forget data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}">Ask later</button><button type="button" class="btn small" data-perm-set="block" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}">Block</button></div>
      </div>`).join('');
    const rules = (st.rules || []).map((r) => `<div class="perm-row" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}">
        <div class="perm-info"><strong>${esc(r.origin)}</strong><span>${esc(permissionLabel(r.key))}: ${r.state === 'allow' ? 'Allowed' : 'Blocked'}. ${esc(permissionHelp(r.key))}</span></div>
        <div class="perm-actions">
          ${r.state === 'allow' ? `<button type="button" class="btn small" data-perm-set="block" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}" ${st.busy ? 'disabled' : ''}>Block instead</button>` : `<button type="button" class="btn small" data-perm-set="allow" data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}" ${st.busy ? 'disabled' : ''}>Allow instead</button>`}
          <button type="button" class="btn small" data-perm-forget data-perm-origin="${esc(r.origin)}" data-perm-key="${esc(r.key)}">Forget</button>
        </div>
      </div>`).join('');
    const kinds = (companion().permissionKinds || []).map((p) => `<li><strong>${esc(p.label)}</strong> - ${esc(p.help)}</li>`).join('');
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('shield', '', 'Permission Guardian', 'Satrine blocks camera, microphone, location, notifications and other sensitive requests unless you allow them for that website here.')}
      <div class="modal-body">
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        <p class="firstrun-hero">"Ask later" keeps the request blocked for now; the website can ask again later. Private tabs always block these requests. "Forget" removes your choice so the next request appears in this list again.</p>
        ${pending ? `<div class="section-title" style="margin-bottom:7px">Waiting for your choice</div><div class="perm-list">${pending}</div>` : ''}
        <div class="section-title" style="margin:14px 0 7px">Websites you chose (${(st.rules || []).length})</div>
        ${st.loading ? '<p class="pw-note">Loading permissions...</p>' : (rules ? `<div class="perm-list">${rules}</div>` : '<p class="pw-note">No website has a saved permission yet. When a website asks for your camera, microphone, location or notifications, it appears here and stays blocked.</p>')}
        <details class="perm-help"><summary>What each permission means</summary><ul class="scam-flags">${kinds}</ul></details>
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" data-close-modal>Close</button>
        <button type="button" class="btn danger" data-action="permissions-clear" ${((st.rules || []).length || (st.requests || []).length) && !st.busy ? '' : 'disabled'}>Remove all permission choices</button>
      </div>
    </div>`;
  }

  async function loadPrivacyOverview() {
    const res = await fire(api.privacyOverview(), 'Could not load the privacy checkup.');
    if (!modal || modal.type !== 'privacy') return;
    if (res && res.ok) { privacyState.overview = res; privacyState.error = ''; }
    else privacyState.error = (res && res.error) || 'Could not load the privacy checkup.';
    privacyState.loading = false;
    renderModal();
  }
  async function runPrivacyCleanup(which) {
    if (privacyState.busy) return;
    if (which === 'history') {
      if (state.settings && state.settings.confirmActions !== false && !window.confirm('Clear all browsing history? You can undo this right away from the message at the bottom of the window. Open tabs, favorites and saved passwords do not change.')) return;
      privacyState.busy = true;
      const res = await fire(api.clearData('history'));
      privacyState.busy = false;
      if (res && res.ok) showToast('Browsing history cleared. Use Undo to bring it back.', 'success', { action: 'undo-last', label: 'Undo' });
      privacyState.loading = true;
      await loadPrivacyOverview();
      return;
    }
    if (which === 'cookies') {
      if (state.settings && state.settings.confirmActions !== false && !window.confirm('Clear cookies and site data for normal tabs? This may sign you out of websites. Bookmarks, history, settings, notes and your Password Vault are kept. Private tabs are already cleared when they close.')) return;
      privacyState.busy = true;
      const res = await fire(api.clearData('cookies'));
      privacyState.busy = false;
      if (res && res.ok) showToast('Cookies and site data cleared.', 'success');
      privacyState.loading = true;
      await loadPrivacyOverview();
      return;
    }
    if (which === 'trackers') {
      const next = !(state.settings && state.settings.blockTrackers);
      privacyState.busy = true;
      await saveSetting('blockTrackers', next, next ? 'Tracker blocking is on.' : 'Tracker blocking is off.');
      privacyState.busy = false;
      privacyState.loading = true;
      await loadPrivacyOverview();
      return;
    }
    if (which === 'permissions') {
      await clearPermissionsFromModal();
      privacyState.loading = true;
      await loadPrivacyOverview();
    }
  }
  function renderPrivacyModal() {
    const st = privacyState;
    const o = st.overview;
    let body = '';
    if (st.loading || (!o && !st.error)) {
      body = '<div class="loading-state"><div class="spin"></div>Looking at your privacy settings...</div>';
    } else if (!o) {
      body = `<div class="form-error">${esc(st.error || 'Could not load the privacy checkup.')}</div>`;
    } else {
      const pw = o.passwords || {};
      const perm = o.permissions || {};
      const sess = o.sessions || {};
      const stats = o.stats || {};
      const os = o.settings || {};
      const n = (v) => Number(v) || 0;
      body = `<p class="firstrun-hero">Everything below stays on this computer unless a row says otherwise. Cleanup buttons ask you first and tell you what will change.</p>
        <div class="privacy-grid">
          <div class="privacy-card"><span class="privacy-ic">${icon('lock')}</span><strong>Saved passwords</strong><span>${n(pw.entryCount)} saved login${n(pw.entryCount) === 1 ? '' : 's'} in your Password Vault. ${pw.hasLock ? (pw.helloEnabled ? 'Windows Hello unlock is on.' : 'Vault lock is on.') : 'The vault lock is not set yet.'} Passwords are never sent to AI.</span><div class="button-row"><button type="button" class="btn small" data-action="open-passwords">Open Password Vault</button></div></div>
          <div class="privacy-card"><span class="privacy-ic">${icon('shield')}</span><strong>Website permissions</strong><span>${n(perm.rules)} saved choice${n(perm.rules) === 1 ? '' : 's'}, ${n(perm.requests)} waiting. Camera, microphone, location and notifications stay blocked unless you allow them in Permission Guardian. Private tabs always block them.</span><div class="button-row"><button type="button" class="btn small" data-action="open-permissions">Open Permission Guardian</button></div></div>
          <div class="privacy-card"><span class="privacy-ic">${icon('clock')}</span><strong>Cookies and sign-ins</strong><span>${n(sess.totalCookies)} cookie${n(sess.totalCookies) === 1 ? '' : 's'} on ${n(sess.siteCount)} website${n(sess.siteCount) === 1 ? '' : 's'}. Remember Me is ${os.rememberMe ? 'on' : 'off'}. Clearing cookies can sign you out of websites.</span><div class="button-row"><button type="button" class="btn small" data-action="privacy-clean-cookies" ${st.busy ? 'disabled' : ''}>Clear cookies and site data</button><button type="button" class="btn small" data-action="open-remember">Review sites</button></div></div>
          <div class="privacy-card"><span class="privacy-ic">${icon('search')}</span><strong>Browsing history</strong><span>${n(o.historyCount)} page visit${n(o.historyCount) === 1 ? '' : 's'} saved, with ${n(o.bookmarksCount)} favorite${n(o.bookmarksCount) === 1 ? '' : 's'} and ${n(o.downloadsCount)} download${n(o.downloadsCount) === 1 ? '' : 's'}. Private tabs never appear in history.</span><div class="button-row"><button type="button" class="btn small" data-action="privacy-clean-history" ${st.busy || !n(o.historyCount) ? 'disabled' : ''}>Clear history</button></div></div>
          <div class="privacy-card"><span class="privacy-ic">${icon('shield')}</span><strong>Trackers and protection</strong><span>Since Satrine started it blocked ${n(stats.adsBlocked)} ad${n(stats.adsBlocked) === 1 ? '' : 's'} and ${n(stats.trackersBlocked)} tracker${n(stats.trackersBlocked) === 1 ? '' : 's'} and upgraded ${n(stats.httpsUpgrades)} page${n(stats.httpsUpgrades) === 1 ? '' : 's'} to HTTPS. Ad blocking is ${os.blockAds ? 'on' : 'off'}; tracker blocking is ${os.blockTrackers ? 'on' : 'off'}; HTTPS-only mode is ${os.httpsOnly ? 'on' : 'off'}. Your browsing history is never sold or shared.</span><div class="button-row"><button type="button" class="btn small" data-action="privacy-toggle-trackers" ${st.busy ? 'disabled' : ''}>${os.blockTrackers ? 'Turn tracker blocking off' : 'Turn tracker blocking on'}</button><button type="button" class="btn small" data-action="open-settings">Privacy settings</button></div></div>
          <div class="privacy-card"><span class="privacy-ic">${icon('spark')}</span><strong>AI, voice and learning</strong><span>Satrine AI is ${os.aiEnabled ? 'on' : 'off'}; page text goes to AI only when you ask about the page. Voice commands are ${os.voiceEnabled ? 'on' : 'off'}. Habit suggestions are ${os.experienceLearning ? 'on' : 'off'} and never change settings without your approval. Quiet Browsing Mode is ${os.quietMode ? 'on' : 'off'}.</span><div class="button-row"><button type="button" class="btn small" data-action="open-settings">Review AI settings</button></div></div>
        </div>
        <p class="pw-note">Your Satrine data folder: <code>${esc(o.dataFolder || '')}</code>. Clearing cookies or history here changes only normal tabs on this computer.</p>`;
    }
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('shield', '', 'Privacy Checkup', 'See what Satrine remembers on this computer, and clean up with one clear step at a time.')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="privacy-refresh" ${st.loading ? 'disabled' : ''}>Check again</button></div>
    </div>`;
  }
  async function loadSiteCheck() {
    const res = await fire(api.siteCheck(), 'Could not check this website.');
    if (!modal || modal.type !== 'site-check') return;
    if (res && res.ok) { siteState.report = res; siteState.error = ''; }
    else { siteState.report = null; siteState.error = (res && res.error) || 'Could not check this website.'; }
    siteState.loading = false;
    renderModal();
  }
  function renderSiteCheckModal() {
    const st = siteState;
    const r = st.report;
    let body = '';
    if (st.loading) body = '<div class="loading-state"><div class="spin"></div>Checking this website with local checks...</div>';
    else if (!r) body = `${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}<p class="firstrun-note">Open a website in a normal tab, then choose Check This Website again. This report uses local checks only and never sends the address to a server.</p>`;
    else {
      const label = r.level === 'warning' ? 'Warning signs found' : r.level === 'caution' ? 'Check before you trust it' : r.level === 'good' ? 'No local warning signs found' : 'Basic information';
      const findings = (r.findings || []).map((f) => `<div class="site-finding ${esc(f.level)}"><span class="site-dot" aria-hidden="true"></span><div><strong>${esc(f.text)}</strong><span>${esc(f.detail || '')}</span></div></div>`).join('');
      body = `<div class="site-report-head ${esc(r.level)}"><span class="site-badge">${icon(r.level === 'warning' ? 'shield' : 'globe')} ${esc(label)}</span><strong>${esc(r.title || r.host)}</strong><span class="site-url">${esc(r.url)}</span><p>${esc(r.summary)}</p></div>
        <div class="site-findings">${findings}</div>
        <p class="pw-note">${esc(r.disclaimer || 'Satrine Safe Browsing uses local checks only. It can miss new scams and never guarantees that a site is safe.')}</p>`;
    }
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('shield', '', 'Check This Website', 'A plain-language report about the website open now. Local checks only; nothing is sent to an AI service.')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="site-check-again" ${st.loading ? 'disabled' : ''}>Check again</button></div>
    </div>`;
  }

  async function loadTranslateSource() {
    const res = await fire(api.readPageText(), 'Could not read this page.');
    if (!modal || modal.type !== 'translate') return;
    if (res && res.ok) {
      translateState.text = res.text || '';
      translateState.title = res.title || translateState.title;
      translateState.url = res.url || translateState.url;
      translateState.error = '';
    } else translateState.error = (res && res.error) || 'Translation is not available on this page.';
    translateState.loading = false;
    renderModal();
  }
  async function runTranslate() {
    if (translateState.busy || !translateState.text) return;
    translateState.busy = true; translateState.error = ''; translateState.result = ''; translateState.showOriginal = false; translateState.confirm = false;
    renderModal();
    let res = null;
    try {
      const built = await api.translatePrompt(translateState.text, translateState.lang);
      if (!built || !built.ok || !built.prompt) { translateState.busy = false; translateState.error = 'Translation is not available right now.'; renderModal(); return; }
      res = await api.askAI([{ role: 'user', content: built.prompt }], { useContext: false, task: 'translate' });
    } catch (err) { res = { ok: false, error: err.message }; }
    translateState.busy = false;
    if (res && res.ok && !res.fallback && !res.simpleHelp && res.text) {
      translateState.result = res.text;
      translateState.provider = res.provider || 'Satrine AI';
    } else if (res && res.ok && res.fallback) {
      translateState.error = 'Translation needs Satrine AI and an Internet connection. Satrine does not pretend to translate when the AI service is not available. The page in the tab was not changed.';
    } else {
      translateState.error = (res && res.error) || 'Translation is not available right now. The page in the tab was not changed.';
    }
    if (!modal || modal.type !== 'translate') return;
    renderModal();
  }
  function renderTranslateModal() {
    const st = translateState;
    const langs = (companion().languages || []).map((l) => [l.code, l.name]);
    const langName = ((companion().languages || []).find((l) => l.code === st.lang) || { name: 'Spanish' }).name;
    let body = '';
    if (st.loading) body = '<div class="loading-state"><div class="spin"></div>Reading the words on this page...</div>';
    else if (!st.text) body = `${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}<p class="firstrun-note">Open a website with words on it, then choose Translate This Page again.</p>`;
    else {
      const limit = Number(companion().translateChars) || 3800;
      const sentChars = Math.min(limit, st.text.length);
      const chars = sentChars.toLocaleString();
      const longer = st.text.length > sentChars ? ' (the first part of this long page)' : '';
      const countLabel = longer ? `the first ${chars} characters` : `${chars} characters`;
      const shown = st.showOriginal || !st.result ? st.text : st.result;
      let confirmBox = '';
      if (st.confirm && !st.result && !st.busy) {
        confirmBox = `<div class="vault-warning scam-ai-confirm"><strong>Send this page's text to Satrine AI?</strong><p>About ${chars} characters${longer} of text from "${esc(st.title || st.url)}" will leave this computer and go to a free third-party AI service. Satrine uses your active Tor or Free VPN route when it is on. Do not translate pages that show your bank, medical or other private details unless you agree. The website in the tab is not changed.</p><div class="button-row"><button type="button" class="btn small primary" data-action="translate-confirm">Send and translate</button><button type="button" class="btn small" data-action="translate-cancel">Cancel</button></div></div>`;
      }
      body = `<div class="translate-controls">
          <div><label class="field-label" for="translate-lang">Translate this page into</label><select id="translate-lang" class="text-input" data-translate-lang>${selectOptions(langs, st.lang)}</select></div>
          <button type="button" class="btn primary" data-action="translate-start" ${st.busy || !langs.length ? 'disabled' : ''}>${st.busy ? 'Translating...' : (st.result ? 'Translate again' : `Translate into ${esc(langName)}`)}</button>
        </div>
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        ${confirmBox}
        ${st.result ? `<div class="section-title" style="margin:12px 0 4px">${st.showOriginal ? 'Original page text' : `Translated text (${esc(langName)})`}</div><p class="pw-note" style="margin-top:0">${st.showOriginal ? 'This is the original text from the page.' : `Translated by ${esc(st.provider || 'Satrine AI')}. Check important details such as names, dates, amounts and addresses on the original page.`}</p>` : `<div class="section-title" style="margin:12px 0 6px">Page text (${countLabel})</div>`}
        <div class="translate-output" tabindex="0" aria-label="${st.result && !st.showOriginal ? 'Translated text' : 'Page text'}">${esc(shown.slice(0, 12000))}${shown.length > 12000 ? '...' : ''}</div>
        <p class="pw-note">The website in the tab is not changed. Close this window to see the page as it was. ${st.result ? '' : 'Nothing is sent until you click Translate and then approve.'}</p>`;
    }
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('globe', '', 'Translate This Page', 'Translate the words on this page with Satrine AI. The original website stays as it is.')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button>${st.result ? `<button type="button" class="btn primary" data-action="translate-toggle-original">${st.showOriginal ? 'Show translation' : 'Show original page'}</button>` : ''}</div>
    </div>`;
  }

  async function runExplainIt(simpler) {
    if (!modal || modal.type !== 'explain' || explainState.busy) return;
    const seq = explainState.seq + 1;
    explainState.seq = seq;
    explainState.busy = true; explainState.loading = true; explainState.error = ''; explainState.code = ''; explainState.result = ''; explainState.provider = ''; explainState.fallback = false; explainState.simpler = Boolean(simpler);
    renderModal();
    let res = null;
    try { res = await api.explainIt(explainState.text, Boolean(simpler)); } catch (err) { res = { ok: false, error: err.message, code: 'ai-failed' }; }
    if (!modal || modal.type !== 'explain' || explainState.seq !== seq) return;
    explainState.busy = false; explainState.loading = false;
    if (res && res.ok && res.text) {
      explainState.result = String(res.text).slice(0, 4000);
      explainState.provider = res.provider || 'Satrine AI';
      explainState.fallback = Boolean(res.fallback);
      explainState.error = '';
      explainState.code = '';
    } else {
      explainState.error = (res && res.error) || 'Satrine AI could not explain this right now. Try again.';
      explainState.code = (res && res.code) || 'ai-failed';
    }
    renderModal();
  }
  function explainAnswerHtml(text) {
    return String(text || '').split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)
      .map((part) => `<p>${esc(part).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>')}</p>`)
      .join('');
  }
  function renderExplainModal() {
    const st = explainState;
    const busy = st.busy || st.loading;
    let body = '';
    if (busy) body = '<div class="loading-state"><div class="spin"></div>Finding simple words for this...</div>';
    else if (st.result) {
      body = `<div class="explain-answer" id="explain-answer" tabindex="0" aria-label="Simple explanation">${explainAnswerHtml(st.result)}</div>
        <p class="explain-provider">${esc(st.provider || 'Satrine AI')}</p>
        <p class="pw-note">${st.fallback ? 'This answer comes from the built-in word list and works without the Internet.' : 'Satrine sent only the words above to a free third-party AI service through your Tor or Free VPN route. Do not select passwords or private details.'}</p>`;
    } else if (st.error) {
      const note = st.code === 'disabled' ? '<p class="pw-note">Explain it only works in Easy Mode with the Explain it setting on.</p>' : '';
      body = `<div class="form-error" role="alert">${esc(st.error)}</div>${note}`;
    }
    return `<div class="modal-card narrow companion-modal explain-modal">
      ${modalHeader('spark', '', 'Explain it', 'Simple, everyday words for anything you pick on a webpage.')}
      <div class="modal-body">
        <div class="explain-picked"><span class="explain-picked-label">You asked about</span><blockquote class="explain-quoted" id="explain-text">“${esc(st.text)}”</blockquote></div>
        ${body}
      </div>
      <div class="modal-foot">
        <button type="button" class="btn" data-close-modal>Close</button>
        ${st.error && !busy && (!st.code || st.code === 'ai-failed') ? '<button type="button" class="btn primary" data-action="explain-retry">Try again</button>' : ''}
        ${st.result && !busy ? `<button type="button" class="btn primary" data-action="explain-simpler">${st.simpler ? 'Explain it even simpler' : 'Explain it simpler'}</button>` : ''}
      </div>
    </div>`;
  }

  function speechEngine() {
    try { return window.speechSynthesis || null; } catch (_) { return null; }
  }
  function refreshVoices() {
    const synth = speechEngine();
    let list = [];
    try { list = synth && typeof synth.getVoices === 'function' ? synth.getVoices() : []; } catch (_) { list = []; }
    readState.voices = Array.isArray(list) ? list.map((v) => ({ uri: v.voiceURI || v.name || '', name: v.name || v.voiceURI || 'Voice', lang: v.lang || '' })).filter((v) => v.uri) : [];
    if (readState.voice && !readState.voices.some((v) => v.uri === readState.voice)) readState.voice = '';
    if (!readState.voice && readState.voices.length) {
      const saved = String((state.settings || {}).ttsVoice || '');
      const picked = readState.voices.find((v) => v.uri === saved) || readState.voices.find((v) => /^en/i.test(v.lang)) || readState.voices[0];
      readState.voice = picked ? picked.uri : '';
    }
  }
  async function loadReadAloud() {
    refreshVoices();
    const res = await fire(api.readPageText(), 'Could not read this page.');
    if (!modal || modal.type !== 'read-aloud') return;
    if (res && res.ok) {
      readState.title = res.title || 'This page';
      readState.text = res.text || '';
      readState.chunks = Array.isArray(res.chunks) ? res.chunks : [];
      readState.truncated = Boolean(res.truncated);
      readState.error = '';
    } else readState.error = (res && res.error) || 'Satrine could not read this page.';
    readState.loading = false;
    renderModal();
  }
  function readAloudStatusText() {
    const total = readState.chunks.length;
    if (readState.status === 'idle') return `Ready to read ${total} part${total === 1 ? '' : 's'}. Click Start reading.`;
    if (readState.status === 'playing') return `Reading part ${Math.min(total, readState.index + 1)} of ${total}.`;
    if (readState.status === 'paused') return `Paused at part ${Math.min(total, readState.index + 1)} of ${total}.`;
    if (readState.status === 'done') return 'Finished reading this page. You can read it again or close this window.';
    return '';
  }
  function stopReading() {
    const synth = speechEngine();
    try { if (synth && typeof synth.cancel === 'function') synth.cancel(); } catch (_) { /* ignore */ }
    readState.status = 'idle';
    readState.index = 0;
  }
  function speakNextChunk() {
    const synth = speechEngine();
    if (!synth) { readState.status = 'idle'; readState.error = 'This computer did not give Satrine a reading voice. Try Reading Mode, or use Windows Narrator (press Windows key + Ctrl + Enter).'; renderModal(); return; }
    if (readState.index >= readState.chunks.length) { readState.status = 'done'; renderModal(); return; }
    let utter = null;
    try { utter = new window.SpeechSynthesisUtterance(readState.chunks[readState.index]); } catch (_) { utter = null; }
    if (!utter) { readState.status = 'idle'; readState.error = 'The reading voice is not available on this computer.'; renderModal(); return; }
    utter.rate = Math.max(0.5, Math.min(2, Number(readState.rate) || 1));
    try {
      if (readState.voice && typeof synth.getVoices === 'function') {
        const chosen = synth.getVoices().find((v) => (v.voiceURI || v.name) === readState.voice);
        if (chosen) { utter.voice = chosen; if (chosen.lang) utter.lang = chosen.lang; }
      }
    } catch (_) { /* use the default voice */ }
    utter.onend = () => {
      if (readState.status !== 'playing') return;
      if (readState.index + 1 >= readState.chunks.length) { readState.status = 'done'; renderModal(); return; }
      readState.index += 1;
      renderModal();
      speakNextChunk();
    };
    utter.onerror = (event) => {
      if (readState.status !== 'playing') return;
      if (event && (event.error === 'canceled' || event.error === 'interrupted')) return;
      readState.status = 'idle';
      readState.error = 'The reading voice stopped before the end. Click Start reading to try again.';
      renderModal();
    };
    try { synth.speak(utter); } catch (_) { readState.status = 'idle'; readState.error = 'The reading voice could not start.'; renderModal(); }
  }
  function startReading() {
    const synth = speechEngine();
    readState.error = '';
    if (!readState.chunks.length) { readState.error = 'There are no words to read on this page.'; renderModal(); return; }
    if (readState.status === 'paused') {
      try { if (synth && typeof synth.resume === 'function') synth.resume(); } catch (_) { /* ignore */ }
      readState.status = 'playing';
      renderModal();
      return;
    }
    if (!synth) { readState.error = 'This computer did not give Satrine a reading voice. Try Reading Mode, or use Windows Narrator (press Windows key + Ctrl + Enter).'; renderModal(); return; }
    try { if (typeof synth.cancel === 'function') synth.cancel(); } catch (_) { /* ignore */ }
    readState.index = 0; readState.status = 'playing';
    if (readState.voice && readState.voice !== String((state.settings || {}).ttsVoice || '')) saveSetting('ttsVoice', readState.voice);
    renderModal();
    speakNextChunk();
  }
  function pauseReading() {
    const synth = speechEngine();
    if (readState.status !== 'playing') return;
    try { if (synth && typeof synth.pause === 'function') synth.pause(); } catch (_) { /* ignore */ }
    readState.status = 'paused';
    renderModal();
  }
  function stopReadingToIdle() {
    stopReading();
    readState.error = '';
    renderModal();
  }
  function renderReadAloudModal() {
    const st = readState;
    const total = st.chunks.length;
    const pct = total ? Math.round(((st.status === 'done' ? total : st.index) / total) * 100) : 0;
    const voiceOptions = st.voices.length ? st.voices.map((v) => [v.uri, `${v.name}${v.lang ? ` (${v.lang})` : ''}`]) : [['', 'Default voice on this computer']];
    const rateOptions = [['0.75', 'Slower (0.75x)'], ['1', 'Normal (1x)'], ['1.25', 'A little faster (1.25x)'], ['1.5', 'Fast (1.5x)'], ['2', 'Very fast (2x)']];
    let body = '';
    if (st.loading) body = '<div class="loading-state"><div class="spin"></div>Finding the words on this page...</div>';
    else if (!total) body = `${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}<p class="firstrun-note">Open a page with words, such as a news story or article, then choose Read This Page to Me again.</p>`;
    else {
      const playing = st.status === 'playing';
      const paused = st.status === 'paused';
      body = `<div class="read-now"><span class="read-ic">${icon('mic')}</span><div><strong>${esc(st.title || 'This page')}</strong><span>${total} part${total === 1 ? '' : 's'}${st.truncated ? ' (the first part of a long page)' : ''}. Passwords, typing boxes and hidden text are never read.</span></div></div>
        ${st.error ? `<div class="form-error">${esc(st.error)}</div>` : ''}
        <div class="read-progress" role="status" aria-live="polite"><div class="read-bar"><span style="width:${pct}%"></span></div><span>${esc(readAloudStatusText())}</span></div>
        <div class="read-controls">
          ${playing || paused ? '' : `<button type="button" class="btn primary big" data-action="read-start">${st.status === 'done' ? 'Read again' : 'Start reading'}</button>`}
          ${playing ? '<button type="button" class="btn big" data-action="read-pause">Pause</button>' : ''}
          ${paused ? '<button type="button" class="btn primary big" data-action="read-start">Resume</button>' : ''}
          ${playing || paused ? '<button type="button" class="btn big" data-action="read-stop">Stop</button>' : ''}
        </div>
        <div class="read-options">
          <div><label class="field-label" for="read-voice">Voice on this computer</label><select id="read-voice" class="text-input" data-read-voice>${selectOptions(voiceOptions, st.voice)}</select></div>
          <div><label class="field-label" for="read-rate">Reading speed</label><select id="read-rate" class="text-input" data-read-rate>${selectOptions(rateOptions, String(st.rate))}</select></div>
        </div>
        <p class="pw-note">The words are spoken by the voice on this computer. Nothing is sent to the internet. If no voice is listed, add a voice in Windows Settings under Time &amp; language, Speech.</p>`;
    }
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('mic', '', 'Read This Page to Me', 'Hear the words on this page read aloud. Pause, resume or stop at any time.')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button></div>
    </div>`;
  }
  async function toggleLessonDone(id) {
    const current = new Set(Array.isArray((state.settings || {}).learnedLessons) ? state.settings.learnedLessons : []);
    if (current.has(id)) current.delete(id); else current.add(id);
    const res = await saveSetting('learnedLessons', [...current], current.has(id) ? 'Lesson marked as done.' : 'Lesson marked as not done yet.');
    if (res && res.ok && modal && modal.type === 'learn') renderModal();
  }
  async function runLessonTry(action) {
    if (action === 'new-tab') { closeModal(); await fire(api.createTab({ active: true })); return; }
    const targets = { 'open-bookmarks': 'bookmarks', 'open-site-check': 'site-check', 'open-downloads': 'downloads', 'open-passwords': 'passwords', 'open-scam-check': 'scam-check', 'open-reading': 'reading-comfort' };
    if (targets[action]) openModal(targets[action]);
  }
  function renderLearnModal() {
    const lessons = companion().lessons || [];
    const s = state.settings || {};
    const done = new Set(Array.isArray(s.learnedLessons) ? s.learnedLessons : []);
    const off = s.learnEnabled === false;
    const doneCount = lessons.filter((l) => done.has(l.id)).length;
    const cards = lessons.map((l) => {
      const isDone = done.has(l.id);
      const open = lessonOpen === l.id;
      return `<div class="lesson-card${open ? ' open' : ''}${isDone ? ' done' : ''}">
        <button type="button" class="lesson-head" data-lesson-toggle="${esc(l.id)}" aria-expanded="${open}"><span class="lesson-check" aria-hidden="true">${isDone ? icon('check') : ''}</span><span class="lesson-title">${esc(l.title)}</span><span class="lesson-meta">${isDone ? 'Done' : 'Not done yet'} - ${open ? 'Hide' : 'Open'}</span></button>
        ${open ? `<div class="lesson-body"><p>${esc(l.intro)}</p><ol>${(l.steps || []).map((step) => `<li>${esc(step)}</li>`).join('')}</ol>
          <div class="button-row">${l.tryAction ? `<button type="button" class="btn small primary" data-lesson-try="${esc(l.tryAction)}">${esc(l.tryLabel || 'Try it')}</button>` : ''}<button type="button" class="btn small" data-lesson-done="${esc(l.id)}">${isDone ? 'Mark as not done yet' : 'Mark as done'}</button></div></div>` : ''}
      </div>`;
    }).join('');
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('sun', '', 'Learn As You Browse', 'Short, friendly lessons about the browser. Nothing is graded, and you can repeat any lesson at any time.')}
      <div class="modal-body">
        ${off ? `<div class="vault-warning"><strong>Lessons are turned off.</strong><p>You turned lessons off in Settings. You can turn them back on whenever you like.</p><div class="button-row"><button type="button" class="btn small primary" data-action="learn-enable">Turn lessons back on</button></div></div>` : `<p class="firstrun-hero">${lessons.length ? `${doneCount} of ${lessons.length} lessons marked as done. Pick a lesson to open it. Mistakes are normal; Satrine never grades you.` : 'No lessons are available right now.'}</p><div class="lesson-list">${cards}</div>`}
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="open-settings">Lesson settings</button></div>
    </div>`;
  }

  async function addFamilyLinkFromModal() {
    if (familyState.busy) return;
    const name = familyState.name.trim();
    const rawUrl = familyState.url.trim();
    if (!name || !rawUrl) { familyState.error = 'Type a name and a website address.'; renderModal(); return; }
    let url = rawUrl;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
    let valid = false;
    try { const u = new URL(url); valid = /^https?:$/i.test(u.protocol) && u.hostname.includes('.'); } catch (_) { valid = false; }
    if (!valid) { familyState.error = 'Type a website address such as https://example.com.'; renderModal(); return; }
    const links = Array.isArray((state.settings || {}).familyLinks) ? state.settings.familyLinks : [];
    if (links.length >= 20) { familyState.error = 'You can keep up to 20 shortcuts. Remove one first.'; renderModal(); return; }
    familyState.busy = true;
    const res = await saveSetting('familyLinks', [...links, { name, kind: familyState.kind || 'Email', url }], `${name} was added.`);
    familyState.busy = false;
    if (res && res.ok) { familyState.name = ''; familyState.url = ''; familyState.error = ''; }
    else familyState.error = (res && res.error) || 'Could not add the shortcut.';
    if (modal && modal.type === 'family-connect') renderModal();
  }
  async function removeFamilyLinkFromModal(index) {
    const links = Array.isArray((state.settings || {}).familyLinks) ? [...state.settings.familyLinks] : [];
    const item = links[index];
    if (!item) return;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm(`Remove the shortcut for ${item.name}?`)) return;
    familyState.error = '';
    links.splice(index, 1);
    await saveSetting('familyLinks', links, `${item.name} was removed.`);
    if (modal && modal.type === 'family-connect') renderModal();
  }
  async function restoreFamilyLinks() {
    familyState.error = '';
    const defaults = companion().familyLinks || [];
    await saveSetting('familyLinks', defaults, 'Family & Friends shortcuts were restored.');
    if (modal && modal.type === 'family-connect') renderModal();
  }
  function renderFamilyConnectModal() {
    const s = state.settings || {};
    const links = Array.isArray(s.familyLinks) ? s.familyLinks : [];
    const kinds = companion().familyKinds || ['Email', 'Video call', 'Messages', 'Other'];
    const kindIcon = (kind) => (kind === 'Email' ? 'mail' : kind === 'Video call' ? 'globe' : kind === 'Messages' ? 'spark' : 'bookmark');
    const groups = kinds.map((kind) => {
      const items = links.map((item, index) => ({ item, index })).filter(({ item }) => (item.kind || 'Other') === kind);
      if (!items.length) return '';
      return `<div class="section-title" style="margin:12px 0 7px">${esc(kind)}</div><div class="family-grid">${items.map(({ item, index }) => `<div class="family-tile-wrap">
          <button type="button" class="family-tile" data-family-open="${esc(item.url)}"><span class="family-ic">${icon(kindIcon(kind))}</span><strong>${esc(item.name)}</strong><span class="family-host">${esc(hostOf(item.url) || item.url)}</span></button>
          <button type="button" class="family-remove" data-family-remove="${index}" title="Remove ${esc(item.name)}" aria-label="Remove ${esc(item.name)}">${icon('x')}</button>
        </div>`).join('')}</div>`;
    }).join('');
    return `<div class="modal-card narrow companion-modal">
      ${modalHeader('mail', '', 'Family & Friends', 'Big shortcuts for email, video calls and messages on official websites. Satrine opens the website in a new tab. It does not make calls or send email by itself.')}
      <div class="modal-body">
        ${groups || '<p class="pw-note">No shortcuts yet. Add one below, or restore the starting set.</p>'}
        <div class="vault-box family-note"><strong>About calling and email</strong><span>Satrine does not connect to your calling or email accounts directly. The call or email happens on the website you open, and you sign in there as usual. To check a strange message, use Scam Alert Translator or ask Satrine AI.</span><div class="button-row"><button type="button" class="btn small" data-action="open-scam-check">Explain a message</button><button type="button" class="btn small" data-action="open-help">Help with email</button></div></div>
        <div class="section-title" style="margin:14px 0 7px">Add your own shortcut</div>
        ${familyState.error ? `<div class="form-error">${esc(familyState.error)}</div>` : ''}
        <div class="family-form">
          <div><label class="field-label" for="family-name">Name</label><input id="family-name" class="text-input" type="text" maxlength="40" placeholder="For example: My bank" value="${esc(familyState.name)}" autocomplete="off"></div>
          <div><label class="field-label" for="family-url">Website address</label><input id="family-url" class="text-input" type="text" maxlength="300" placeholder="https://example.com" value="${esc(familyState.url)}" autocomplete="off"></div>
          <div><label class="field-label" for="family-kind">Kind</label><select id="family-kind" class="text-input" data-family-kind>${selectOptions(kinds.map((k) => [k, k]), familyState.kind)}</select></div>
        </div>
        <div class="button-row"><button type="button" class="btn primary" data-action="family-add" ${familyState.busy ? 'disabled' : ''}>Add shortcut</button></div>
        <p class="pw-note">Only add websites you know. Type the address yourself instead of using a link from an email or message. You can keep up to 20 shortcuts.</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close-modal>Close</button><button type="button" class="btn" data-action="family-restore">Restore starting shortcuts</button></div>
    </div>`;
  }
  // ---------------------------------------------------------------------------
  // Quick Shortcuts: My Email / My Bank providers and personal shortcuts
  // ---------------------------------------------------------------------------
  function quickBuiltinLabel(id) {
    const list = (quickCatalog && Array.isArray(quickCatalog.builtins)) ? quickCatalog.builtins : [];
    const found = list.find((b) => b.id === id);
    return found ? found.label : String(id || '');
  }
  function quickHost(url) {
    try { return new URL(url).hostname.replace(/^www\./i, ''); } catch (_) { return ''; }
  }
  function normalizeQuickUrl(raw) {
    let text = String(raw || '').trim();
    if (!text) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
    try {
      const u = new URL(text);
      if (!/^https?:$/i.test(u.protocol)) return '';
      const host = u.hostname.toLowerCase();
      if (!host || (!host.includes('.') && host !== 'localhost')) return '';
      return u.href.slice(0, 500);
    } catch (_) { return ''; }
  }
  function quickDefaultsText(id) {
    return ({
      shopping: 'Searches for “online shopping” with the search engine chosen in Settings.',
      family: 'Opens the Family & Friends shortcuts dialog.',
      news: 'Searches for “news” with the search engine chosen in Settings.',
      weather: 'Searches for “weather forecast” with the search engine chosen in Settings.',
      calendar: 'Opens calendar.google.com.',
      help: 'Opens Help & Support.',
    })[id] || '';
  }
  async function loadQuickCatalog() {
    if (quickCatalog) return quickCatalog;
    try {
      const res = await api.quickProviders();
      if (res && res.ok) quickCatalog = { email: res.email || [], bank: res.bank || [], builtins: res.builtins || [] };
    } catch (_) { quickCatalog = null; }
    return quickCatalog;
  }
  function stopQuickPoll() {
    if (quickPollTimer) { clearInterval(quickPollTimer); quickPollTimer = null; }
  }
  function startQuickPoll() {
    stopQuickPoll();
    if (!modal || modal.type !== 'quick-setup' || modal.step !== 'signin' || !modal.provider || !modal.provider.checkable) return;
    const providerId = modal.provider.id;
    quickPollTimer = setInterval(async () => {
      if (!modal || modal.type !== 'quick-setup' || modal.step !== 'signin' || !modal.provider || modal.provider.id !== providerId) { stopQuickPoll(); return; }
      let res = null;
      try { res = await api.quickCheckSignIn(providerId); } catch (_) { res = null; }
      if (!modal || modal.type !== 'quick-setup' || modal.step !== 'signin' || !modal.provider || modal.provider.id !== providerId) { stopQuickPoll(); return; }
      if (res && res.ok && res.signedIn) { stopQuickPoll(); await finishQuickSignIn('check'); }
    }, 2000);
  }
  function renderQuickSetupModal() {
    const m = modal || {};
    const id = m.id === 'bank' ? 'bank' : 'email';
    const kindName = id === 'bank' ? 'bank' : 'email provider';
    const label = id === 'bank' ? 'My Bank' : 'My Email';
    const iconName = id === 'bank' ? 'lock' : 'mail';
    const step = m.step || 'choose';
    const list = (quickCatalog && Array.isArray(quickCatalog[id])) ? quickCatalog[id] : [];
    let body = '';
    if (!quickCatalog) {
      body = `<p class="pw-note">Loading ${esc(kindName)} choices...</p>`;
    } else if (step === 'choose') {
      const filter = String(m.filter || '').trim().toLowerCase();
      const items = list.filter((p) => !filter || p.name.toLowerCase().includes(filter));
      const otherLabel = id === 'email' ? 'Other email provider…' : 'Other bank…';
      body = `<label class="field-label" for="quick-filter">Find your ${esc(kindName)}</label>
        <input id="quick-filter" class="text-input" type="text" maxlength="40" placeholder="Type a name to filter the list" value="${esc(m.filter || '')}" autocomplete="off">
        <div class="qs-provider-grid" id="quick-provider-grid">
          ${items.map((p) => `<button type="button" class="qs-provider" data-quick-provider="${esc(p.id)}"><strong>${esc(p.name)}</strong><span>${esc(quickHost(p.url))}</span></button>`).join('')}
          <button type="button" class="qs-provider qs-provider-other" data-quick-provider="custom"><strong>${esc(otherLabel)}</strong><span>Type its name and address</span></button>
        </div>
        <p class="pw-note" id="quick-no-match" ${items.length ? 'hidden' : ''}>No name matches. Use “Other” to type your own address.</p>`;
    } else if (step === 'custom') {
      body = `<p class="pw-note">Type the name of your ${esc(kindName)} and the address of its sign-in page. Satrine opens that page in a new tab.</p>
        ${m.error ? `<div class="form-error">${esc(m.error)}</div>` : ''}
        <label class="field-label" for="quick-custom-name">Name</label>
        <input id="quick-custom-name" class="text-input" type="text" maxlength="40" placeholder="${id === 'bank' ? 'For example: My local bank' : 'For example: My work email'}" value="${esc(m.customName || '')}" autocomplete="off">
        <label class="field-label" for="quick-custom-url" style="margin-top:10px">Sign-in page address</label>
        <input id="quick-custom-url" class="text-input" type="text" maxlength="300" placeholder="https://example.com" value="${esc(m.customUrl || '')}" autocomplete="off">`;
    } else if (step === 'confirm' && m.provider) {
      const p = m.provider;
      body = `<div class="qs-chosen"><span class="qs-chosen-ic">${esc(String(p.name).slice(0, 1).toUpperCase())}</span><div><strong>${esc(p.name)}</strong><span>${esc(quickHost(p.url))}</span></div></div>
        <p class="pw-note">Press <strong>Open sign-in page</strong> to sign in to ${esc(p.name)} in a new tab. Satrine will remember ${esc(p.name)} as your ${esc(label)} shortcut. Your password stays on the ${esc(p.name)} website; Satrine never sees it.</p>`;
    } else if (step === 'signin' && m.provider) {
      const p = m.provider;
      body = `<div class="qs-chosen"><span class="qs-chosen-ic">${esc(String(p.name).slice(0, 1).toUpperCase())}</span><div><strong>${esc(p.name)}</strong><span>${esc(quickHost(p.url))}</span></div></div>
        <p class="pw-note">The ${esc(p.name)} page is open in a new tab. Sign in there, then press <strong>I have signed in</strong>.</p>
        ${p.checkable ? `<p class="pw-note" id="quick-check-note">${esc(m.checkNote || `Satrine checks for a ${p.name} sign-in cookie every few seconds. If nothing happens, press “I have signed in”.`)}</p>` : '<p class="pw-note">Satrine cannot check sign-in for this website, so press “I have signed in” when you finish.</p>'}
        ${m.error ? `<div class="form-error">${esc(m.error)}</div>` : ''}`;
    } else if (step === 'done' && m.provider) {
      const p = m.provider;
      body = `<div class="qs-done"><span class="qs-done-ic">✓</span><strong>${esc(label)} is connected to ${esc(p.name)}.</strong><p class="pw-note">The ${esc(label)} shortcut on New Tab and Easy Mode home now opens ${esc(p.name)}. You can change or remove it in Settings → Home dashboard → Quick shortcuts.</p></div>`;
    }
    let foot = '';
    if (step === 'choose') foot = '<button type="button" class="btn" data-action="quick-setup-cancel">Cancel</button>';
    else if (step === 'custom') foot = '<button type="button" class="btn" data-action="quick-setup-cancel">Cancel</button><button type="button" class="btn primary" data-action="quick-custom-continue">Continue</button>';
    else if (step === 'confirm') foot = '<button type="button" class="btn" data-action="quick-choose-back">Choose another</button><button type="button" class="btn primary" data-action="quick-open-signin" ' + (m.busy ? 'disabled' : '') + '>Open sign-in page</button>';
    else if (step === 'signin') foot = `<button type="button" class="btn" data-action="quick-open-signin" ${m.busy ? 'disabled' : ''}>Open sign-in page again</button><button type="button" class="btn primary" data-action="quick-confirm-signin" ${m.busy ? 'disabled' : ''}>I have signed in</button>`;
    else if (step === 'done') foot = '<button type="button" class="btn primary" data-action="quick-done">Done</button>';
    const titles = { choose: id === 'bank' ? 'Choose your bank' : 'Choose your email provider', custom: id === 'bank' ? 'Your bank' : 'Your email provider', confirm: `Sign in to ${m.provider ? m.provider.name : ''}`, signin: `Sign in to ${m.provider ? m.provider.name : ''}`, done: 'Shortcut connected' };
    const subs = { choose: `Pick the ${kindName} you use for ${label}. You sign in on its own website.`, custom: `Satrine remembers this address as your ${label} shortcut.`, confirm: `Your ${label} shortcut will open this website.`, signin: 'Sign in on the website page that opened in the new tab.', done: 'The shortcut is saved on this computer.' };
    return `<div class="modal-card narrow companion-modal quick-setup-modal" data-quick-step="${esc(step)}">
      ${modalHeader(iconName, '', titles[step] || '', subs[step] || '')}
      <div class="modal-body">${body}</div>
      <div class="modal-foot">${foot}</div>
    </div>`;
  }
  function renderQuickShortcutsModal() {
    const s = state.settings || {};
    const links = s.quickLinks && typeof s.quickLinks === 'object' ? s.quickLinks : {};
    const custom = Array.isArray(s.quickShortcuts) ? s.quickShortcuts : [];
    const hidden = Array.isArray(s.quickHidden) ? s.quickHidden : [];
    const builtins = (quickCatalog && quickCatalog.builtins) || [];
    const rows = [];
    for (const b of builtins) {
      if (hidden.includes(b.id)) continue;
      const over = links[b.id];
      const name = (over && over.label) || b.label;
      let sub = '';
      let buttons = '';
      if (b.id === 'email' || b.id === 'bank') {
        if (over && over.providerName) {
          sub = `${over.providerName} · ${over.signedIn ? 'Signed in' : 'Not signed in yet'}`;
          buttons = `<button type="button" class="btn small" data-action="quick-setup" data-quick-id="${b.id}">Change</button><button type="button" class="btn small" data-action="quick-remove-provider" data-quick-id="${b.id}">Remove</button>`;
        } else {
          sub = b.id === 'email' ? 'Not set up yet. Add your email provider.' : 'Not set up yet. Add your bank.';
          buttons = `<button type="button" class="btn small primary" data-action="quick-setup" data-quick-id="${b.id}">Set up</button>`;
        }
      } else {
        sub = over ? `${over.label ? 'Renamed. ' : ''}${over.url ? `Opens ${quickHost(over.url)}.` : quickDefaultsText(b.id)}` : quickDefaultsText(b.id);
        if (b.id !== 'help') {
          buttons = `<button type="button" class="btn small" data-action="quick-edit" data-quick-kind="builtin" data-quick-id="${esc(b.id)}">Edit</button>`;
          if (over) buttons += `<button type="button" class="btn small" data-action="quick-reset" data-quick-id="${esc(b.id)}">Reset</button>`;
          buttons += `<button type="button" class="btn small" data-action="quick-hide" data-quick-id="${esc(b.id)}">Hide</button>`;
        }
      }
      rows.push(`<div class="qs-row" data-quick-row="${esc(b.id)}"><span class="qs-ic">${esc(String(name).slice(0, 1).toUpperCase())}</span><div class="qs-info"><strong class="qs-name">${esc(name)}</strong><span class="qs-sub">${esc(sub)}</span></div><div class="qs-actions">${buttons}</div></div>`);
    }
    custom.forEach((item, index) => {
      rows.push(`<div class="qs-row" data-quick-row="custom-${esc(item.id)}"><span class="qs-ic">${esc(String(item.name).slice(0, 1).toUpperCase())}</span><div class="qs-info"><strong class="qs-name">${esc(item.name)}</strong><span class="qs-sub">${esc(quickHost(item.url) || item.url)}</span></div><div class="qs-actions"><button type="button" class="btn small" data-action="quick-move" data-quick-id="${esc(item.id)}" data-dir="up" ${index === 0 ? 'disabled' : ''} aria-label="Move ${esc(item.name)} up">Up</button><button type="button" class="btn small" data-action="quick-move" data-quick-id="${esc(item.id)}" data-dir="down" ${index === custom.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(item.name)} down">Down</button><button type="button" class="btn small" data-action="quick-edit" data-quick-kind="custom" data-quick-id="${esc(item.id)}">Edit</button><button type="button" class="btn small" data-action="quick-remove" data-quick-id="${esc(item.id)}">Remove</button></div></div>`);
    });
    const hiddenRows = hidden.map((id) => `<div class="qs-row qs-hidden-row" data-quick-hidden="${esc(id)}"><span class="qs-ic">${esc(quickBuiltinLabel(id).slice(0, 1).toUpperCase())}</span><div class="qs-info"><strong class="qs-name">${esc(quickBuiltinLabel(id))}</strong><span class="qs-sub">Hidden from the Quick Shortcuts.</span></div><div class="qs-actions"><button type="button" class="btn small" data-action="quick-show" data-quick-id="${esc(id)}">Show</button></div></div>`).join('');
    const editing = quickState.editing;
    const formTitle = editing ? 'Edit shortcut' : 'Add your own shortcut';
    const saveLabel = editing ? 'Save changes' : 'Add shortcut';
    const namePlaceholder = editing && editing.kind === 'builtin' ? esc(quickBuiltinLabel(editing.id)) : 'For example: My library';
    const urlPlaceholder = editing && editing.kind === 'builtin' ? 'Leave empty to keep the current action' : 'https://example.com';
    return `<div class="modal-card narrow companion-modal quick-shortcuts-modal">
      ${modalHeader('star', '', 'Quick shortcuts', 'Choose what the Quick Shortcuts on New Tab and Easy Mode home open. Set up My Email and My Bank, or add your own websites. Everything is saved on this computer.')}
      <div class="modal-body">
        ${quickState.error ? `<div class="form-error">${esc(quickState.error)}</div>` : ''}
        <div class="feature-group-title">Shortcuts on your home page</div>
        <div class="qs-list">${rows.join('') || '<p class="pw-note">No shortcuts are shown. Restore the default shortcuts below.</p>'}</div>
        ${hiddenRows ? `<div class="feature-group-title">Hidden shortcuts</div><div class="qs-list">${hiddenRows}</div>` : ''}
        <div class="section-title" style="margin:14px 0 7px">${formTitle}</div>
        <div class="qs-form">
          <div><label class="field-label" for="qs-name">Name</label><input id="qs-name" class="text-input" type="text" maxlength="40" placeholder="${namePlaceholder}" value="${esc(quickState.name)}" autocomplete="off"></div>
          <div><label class="field-label" for="qs-url">Website address</label><input id="qs-url" class="text-input" type="text" maxlength="300" placeholder="${urlPlaceholder}" value="${esc(quickState.url)}" autocomplete="off"></div>
        </div>
        ${editing && editing.kind === 'builtin' ? '<p class="pw-note" id="qs-edit-hint">Change the name to rename this shortcut. Leave the website address empty to keep what it does now, or type an address to open a website instead.</p>' : ''}
        <div class="button-row">
          <button type="button" class="btn primary" data-action="quick-save" ${quickState.busy ? 'disabled' : ''}>${saveLabel}</button>
          ${editing ? '<button type="button" class="btn" data-action="quick-edit-cancel">Cancel</button>' : ''}
        </div>
        <p class="pw-note">My Email and My Bank open the provider you choose. Satrine opens the website in a new tab; you sign in there. You can keep up to 20 personal shortcuts.</p>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-action="quick-reset-all">Restore default shortcuts</button><button type="button" class="btn primary" data-close-modal>Done</button></div>
    </div>`;
  }
  function filterQuickProviders(query) {
    const q = String(query || '').trim().toLowerCase();
    let shown = 0;
    document.querySelectorAll('#quick-provider-grid [data-quick-provider]').forEach((btn) => {
      if (btn.dataset.quickProvider === 'custom') { btn.hidden = false; return; }
      const hide = Boolean(q) && !String(btn.textContent || '').toLowerCase().includes(q);
      btn.hidden = hide;
      if (!hide) shown += 1;
    });
    const note = document.getElementById('quick-no-match');
    if (note) note.hidden = shown > 0;
  }
  async function quickOpenSignInFromModal() {
    if (!modal || modal.type !== 'quick-setup' || !modal.provider || modal.busy) return;
    const id = modal.id === 'bank' ? 'bank' : 'email';
    const p = modal.provider;
    const current = (state.settings && state.settings.quickLinks && typeof state.settings.quickLinks === 'object') ? state.settings.quickLinks : {};
    const saved = current[id];
    const same = Boolean(saved && saved.providerId === p.id && saved.url === p.url);
    const entry = p.id === 'custom'
      ? { providerId: 'custom', providerName: p.name, url: p.url, signedIn: Boolean(same && saved.signedIn), signedInAt: same && saved.signedIn ? Number(saved.signedInAt) || Date.now() : 0 }
      : { providerId: p.id, url: p.url, signedIn: Boolean(same && saved.signedIn), signedInAt: same && saved.signedIn ? Number(saved.signedInAt) || Date.now() : 0 };
    modal.busy = true;
    if (!same || Boolean(saved.signedIn) !== entry.signedIn) {
      const res = await saveSetting('quickLinks', { ...current, [id]: entry }, '');
      if (!modal || modal.type !== 'quick-setup') return;
      if (!res || res.ok === false) { modal.busy = false; modal.error = (res && res.error) || 'Could not save the shortcut.'; renderModal(); return; }
    }
    modal.busy = false;
    const opened = await fire(api.quickOpenSignIn(id));
    if (!modal || modal.type !== 'quick-setup') return;
    if (!opened || opened.ok === false) { modal.error = (opened && opened.error) || 'Could not open the sign-in page.'; renderModal(); return; }
    modal.step = 'signin';
    modal.error = '';
    modal.checkNote = '';
    modal._scrollTop = 0;
    renderModal();
    startQuickPoll();
  }
  async function finishQuickSignIn(by) {
    if (!modal || modal.type !== 'quick-setup' || !modal.provider) return;
    stopQuickPoll();
    const id = modal.id === 'bank' ? 'bank' : 'email';
    const p = modal.provider;
    const label = id === 'bank' ? 'My Bank' : 'My Email';
    const current = (state.settings && state.settings.quickLinks && typeof state.settings.quickLinks === 'object') ? state.settings.quickLinks : {};
    const entry = p.id === 'custom'
      ? { providerId: 'custom', providerName: p.name, url: p.url, signedIn: true, signedInAt: Date.now() }
      : { providerId: p.id, url: p.url, signedIn: true, signedInAt: Date.now() };
    modal.busy = true;
    const res = await saveSetting('quickLinks', { ...current, [id]: entry }, by === 'check' ? `${label} is connected to ${p.name}. You are signed in.` : `${label} is connected to ${p.name}.`);
    if (!modal || modal.type !== 'quick-setup') return;
    modal.busy = false;
    if (!res || res.ok === false) { modal.error = (res && res.error) || 'Could not save the shortcut.'; renderModal(); return; }
    modal.step = 'done'; modal.error = ''; renderModal();
  }
  function quickCustomContinue() {
    if (!modal || modal.type !== 'quick-setup') return;
    const name = String(modal.customName || '').trim().slice(0, 40);
    const url = normalizeQuickUrl(modal.customUrl || '');
    if (!name) { modal.error = modal.id === 'bank' ? 'Type the name of your bank.' : 'Type the name of your email provider.'; renderModal(); return; }
    if (!url) { modal.error = 'Type the sign-in page address, such as https://example.com.'; renderModal(); return; }
    modal.provider = { id: 'custom', name, url, checkable: false };
    modal.step = 'confirm';
    modal.error = '';
    renderModal();
  }
  function startQuickEdit(kind, id) {
    quickState.error = '';
    if (kind === 'custom') {
      const item = ((state.settings || {}).quickShortcuts || []).find((c) => c.id === id);
      if (!item) return;
      quickState.editing = { kind: 'custom', id: item.id };
      quickState.name = item.name;
      quickState.url = item.url;
    } else {
      const over = ((state.settings || {}).quickLinks || {})[id] || null;
      quickState.editing = { kind: 'builtin', id };
      quickState.name = (over && over.label) || quickBuiltinLabel(id);
      quickState.url = (over && over.url) || (id === 'calendar' ? 'https://calendar.google.com/' : '');
    }
    renderModal();
    requestAnimationFrame(() => { const el = $('qs-name'); if (el) { el.focus(); el.select(); } });
  }
  async function saveQuickFromModal() {
    if (quickState.busy) return;
    const rawName = String(quickState.name || '').trim();
    const typedUrl = String(quickState.url || '').trim();
    const cleanUrl = normalizeQuickUrl(typedUrl);
    const editing = quickState.editing;
    const s = state.settings || {};
    const builtinEdit = Boolean(editing && editing.kind === 'builtin');
    // A built-in shortcut can be renamed with the address left empty; it then keeps its current action.
    if (typedUrl && !cleanUrl) { quickState.error = 'Type a website address such as https://example.com.'; renderModal(); return; }
    if (!builtinEdit && !cleanUrl) { quickState.error = 'Type a website address such as https://example.com.'; renderModal(); return; }
    if (!editing && !rawName) { quickState.error = 'Type a name for the shortcut.'; renderModal(); return; }
    quickState.busy = true;
    let res = null;
    if (editing && editing.kind === 'custom') {
      const list = Array.isArray(s.quickShortcuts) ? s.quickShortcuts.slice() : [];
      const index = list.findIndex((c) => c.id === editing.id);
      if (index < 0) { quickState.busy = false; quickState.editing = null; quickState.error = 'That shortcut no longer exists.'; renderModal(); return; }
      const name = rawName || list[index].name;
      list[index] = { ...list[index], name, url: cleanUrl };
      res = await saveSetting('quickShortcuts', list, `${name} was saved.`);
    } else if (editing && editing.kind === 'builtin') {
      const id = editing.id;
      const defaultLabel = quickBuiltinLabel(id);
      const name = rawName || defaultLabel;
      const entry = {};
      if (name !== defaultLabel) entry.label = name;
      if (cleanUrl) entry.url = cleanUrl;
      const links = { ...(s.quickLinks || {}) };
      let msg = `${name} was saved.`;
      if (Object.keys(entry).length) links[id] = entry;
      else { delete links[id]; msg = `${defaultLabel} was reset.`; }
      res = await saveSetting('quickLinks', links, msg);
    } else {
      const list = Array.isArray(s.quickShortcuts) ? s.quickShortcuts.slice() : [];
      if (list.length >= 20) { quickState.busy = false; quickState.error = 'You can keep up to 20 personal shortcuts. Remove one first.'; renderModal(); return; }
      const item = { id: `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: rawName, url: cleanUrl };
      res = await saveSetting('quickShortcuts', [...list, item], `${rawName} was added to Quick shortcuts.`);
    }
    quickState.busy = false;
    if (res && res.ok !== false) { quickState.editing = null; quickState.name = ''; quickState.url = ''; quickState.error = ''; }
    else quickState.error = (res && res.error) || 'Could not save the shortcut.';
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }
  async function removeQuickProvider(id) {
    const label = id === 'bank' ? 'My Bank' : 'My Email';
    const links = { ...((state.settings || {}).quickLinks || {}) };
    if (!links[id]) return;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm(`Remove the ${label} shortcut?`)) return;
    delete links[id];
    quickState.error = '';
    await saveSetting('quickLinks', links, `${label} shortcut removed.`);
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }
  async function resetQuickBuiltin(id) {
    const links = { ...((state.settings || {}).quickLinks || {}) };
    if (!links[id]) return;
    delete links[id];
    quickState.error = '';
    if (quickState.editing && quickState.editing.kind === 'builtin' && quickState.editing.id === id) { quickState.editing = null; quickState.name = ''; quickState.url = ''; }
    await saveSetting('quickLinks', links, `${quickBuiltinLabel(id)} was reset.`);
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }
  async function removeQuickCustom(id) {
    const list = Array.isArray((state.settings || {}).quickShortcuts) ? state.settings.quickShortcuts.slice() : [];
    const item = list.find((c) => c.id === id);
    if (!item) return;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm(`Remove the shortcut for ${item.name}?`)) return;
    quickState.error = '';
    if (quickState.editing && quickState.editing.kind === 'custom' && quickState.editing.id === id) { quickState.editing = null; quickState.name = ''; quickState.url = ''; }
    await saveSetting('quickShortcuts', list.filter((c) => c.id !== id), `${item.name} was removed.`);
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }
  async function moveQuickCustom(id, dir) {
    const list = Array.isArray((state.settings || {}).quickShortcuts) ? state.settings.quickShortcuts.slice() : [];
    const index = list.findIndex((c) => c.id === id);
    const to = dir === 'up' ? index - 1 : index + 1;
    if (index < 0 || to < 0 || to >= list.length) return;
    const tmp = list[index]; list[index] = list[to]; list[to] = tmp;
    await saveSetting('quickShortcuts', list, '');
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }
  async function resetAllQuick() {
    if (state.settings && state.settings.confirmActions !== false && !window.confirm('Restore the default Quick shortcuts? Your own shortcuts are removed.')) return;
    quickState.error = '';
    quickState.editing = null;
    quickState.name = '';
    quickState.url = '';
    await saveSetting('quickHidden', [], '');
    await saveSetting('quickShortcuts', [], '');
    await saveSetting('quickLinks', {}, 'Default shortcuts restored.');
    if (modal && modal.type === 'quick-shortcuts') renderModal();
  }

  // ---------------------------------------------------------------------------
  // Tab groups: create, rename, recolor and ungroup
  // ---------------------------------------------------------------------------
  function openTabGroupDialog(opts = {}) {
    const allGroups = (state && state.tabGroups) || [];
    const mode = opts.mode === 'edit' && opts.groupId ? 'edit' : 'new';
    const group = mode === 'edit' ? allGroups.find((item) => item.id === opts.groupId) : null;
    if (mode === 'edit' && !group) { showToast('That tab group no longer exists.', 'error'); return; }
    const usedColors = new Set(allGroups.map((item) => item.color));
    const nextColor = (TAB_GROUP_COLORS.find((color) => !usedColors.has(color[0])) || TAB_GROUP_COLORS[allGroups.length % TAB_GROUP_COLORS.length])[0];
    openModal('tabgroup', {
      mode,
      tabId: opts.tabId || state.activeTabId || null,
      groupId: group ? group.id : null,
      name: group ? group.name : `Group ${allGroups.length + 1}`,
      color: group ? group.color : nextColor,
      error: '',
      busy: false,
    });
    requestAnimationFrame(() => {
      const input = $('tabgroup-name');
      if (input) { input.focus(); input.select(); }
    });
  }

  function renderTabGroupModal() {
    const allGroups = (state && state.tabGroups) || [];
    const group = modal.mode === 'edit' ? allGroups.find((item) => item.id === modal.groupId) : null;
    if (modal.mode === 'edit' && !group) {
      // The group was removed in another window or menu while this dialog was open.
      return `<div class="modal-card narrow tabgroup-modal">
        ${modalHeader('pin', '', 'Tab group', '')}
        <div class="modal-body"><p class="pw-note">This tab group no longer exists. Its tabs are still open.</p></div>
        <div class="modal-foot"><button type="button" class="btn primary" data-close-modal>Close</button></div>
      </div>`;
    }
    const editing = modal.mode === 'edit' && Boolean(group);
    const color = modal.color || (group && group.color) || 'blue';
    const swatches = TAB_GROUP_COLORS.map(([key, hex, label]) => `<button type="button" class="group-color${key === color ? ' active' : ''}" data-group-swatch="${key}" style="--swatch:${hex}" title="${label}" aria-label="${label} color" aria-pressed="${key === color}"></button>`).join('');
    return `<div class="modal-card narrow tabgroup-modal">
      ${modalHeader('pin', '', editing ? 'Tab group' : 'New tab group', editing ? 'Change the group name or color, or ungroup its tabs.' : 'Give this group a name and a color. Tabs in the same group stay next to each other in the tab strip.')}
      <div class="modal-body">
        ${modal.error ? `<div class="form-error">${esc(modal.error)}</div>` : ''}
        <label class="field-label" for="tabgroup-name">Group name</label>
        <input id="tabgroup-name" class="text-input" type="text" maxlength="24" placeholder="For example: Work" value="${esc(modal.name || '')}" autocomplete="off">
        <div class="field-label" style="margin-top:12px">Color</div>
        <div class="group-colors" role="group" aria-label="Group color">${swatches}</div>
        <p class="pw-note">Pinned tabs cannot be in a group. Pin a grouped tab to take it out of its group.</p>
      </div>
      <div class="modal-foot">
        ${editing ? '<button type="button" class="btn" data-action="tabgroup-ungroup">Ungroup all tabs</button>' : ''}
        <button type="button" class="btn" data-close-modal>Cancel</button>
        <button type="button" class="btn primary" data-action="tabgroup-save" ${modal.busy ? 'disabled' : ''}>${editing ? 'Save group' : 'Create group'}</button>
      </div>
    </div>`;
  }

  async function saveTabGroupFromModal() {
    if (!modal || modal.type !== 'tabgroup' || modal.busy) return;
    const input = $('tabgroup-name');
    const name = String(input ? input.value : modal.name || '').trim();
    if (!name) {
      modal.name = '';
      modal.error = 'Enter a name for the tab group.';
      renderModal();
      const again = $('tabgroup-name');
      if (again) again.focus();
      return;
    }
    const editing = modal.mode === 'edit' && Boolean(modal.groupId);
    modal.name = name;
    modal.error = '';
    modal.busy = true;
    let res = null;
    try {
      if (editing) res = await api.tabAction('update-group', modal.groupId, { name, color: modal.color });
      else res = await api.tabAction('group', modal.tabId || state.activeTabId, { name, color: modal.color });
    } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'tabgroup') return;
    if (res && res.ok) {
      showToast(editing ? `Tab group saved: ${name}` : `Tab group created: ${name}`, 'success');
      closeModal();
      return;
    }
    modal.busy = false;
    modal.error = (res && res.error) || 'The tab group could not be saved. Try again.';
    if (modal && modal.type === 'tabgroup') renderModal();
  }

  async function ungroupFromModal() {
    if (!modal || modal.type !== 'tabgroup' || !modal.groupId || modal.busy) return;
    modal.busy = true;
    let res = null;
    try { res = await api.tabAction('ungroup-all', modal.groupId); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'tabgroup') return;
    if (res && res.ok) {
      closeModal();
      showToast('Tab group removed. Its tabs stay open.', 'success');
      return;
    }
    modal.busy = false;
    modal.error = (res && res.error) || 'The tab group could not be removed. Try again.';
    renderModal();
  }

  // ---------------------------------------------------------------------------
  // Satine search engine dashboard: own crawler, own index, own ranking (local to this computer)
  // ---------------------------------------------------------------------------
  let satineState = { status: null, loading: true, error: '', seedText: '', testQuery: '', testResult: null, testBusy: false, message: '', suggestions: [], cfgDraft: null, statusSig: '', shownMessage: '' };
  let satinePoll = null;
  function stopSatinePoll() {
    if (satinePoll) { clearInterval(satinePoll); satinePoll = null; }
  }
  function startSatinePoll() {
    stopSatinePoll();
    satinePoll = setInterval(() => {
      if (!modal || modal.type !== 'satine-admin') { stopSatinePoll(); return; }
      loadSatineStatus(false);
    }, 900);
  }
  async function loadSatineStatus(showSpinner) {
    if (showSpinner) { satineState.loading = true; satineState.error = ''; }
    let res = null;
    try { res = await api.satineStatus(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    satineState.loading = false;
    if (res && res.ok) {
      // Redraw only when the status changed, so the 900 ms poll does not wipe edits or clicks.
      const sigObj = { ...res };
      if (sigObj.health && typeof sigObj.health === 'object') sigObj.health = { status: sigObj.health.status, label: sigObj.health.label };
      const sig = JSON.stringify(sigObj);
      // A short action message (for example "Nothing new to crawl.") must still be drawn when
      // the status itself did not change.
      const pending = satineState.message !== satineState.shownMessage;
      const same = !showSpinner && !satineState.error && !pending && sig === satineState.statusSig;
      satineState.status = res; satineState.error = ''; satineState.statusSig = sig; satineState.shownMessage = satineState.message;
      if (same) return;
    } else {
      satineState.error = (res && res.error) || 'The Satine engine is not available.';
    }
    renderModal();
  }
  async function satineStartCrawl() {
    const raw = String(satineState.seedText || '').trim();
    const urls = raw.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
    const queued = satineState.status ? Number(satineState.status.queue) || 0 : 0;
    if (!urls.length && !queued) { satineState.error = ''; satineState.message = 'Type at least one website address first, for example https://example.com'; renderModal(); return; }
    satineState.message = ''; satineState.error = '';
    satineState.message = urls.length ? 'Starting the crawler...' : 'Continuing the saved crawl queue...';
    renderModal();
    let res = null;
    try { res = await api.satineCrawl(urls); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) {
      const rejected = Array.isArray(res.rejected) && res.rejected.length ? ` Not used: ${res.rejected.slice(0, 3).join('; ')}.` : '';
      satineState.message = (res.added || res.running)
        ? (urls.length ? `Crawl started. New addresses added: ${res.added}. Queue: ${res.queue}.${rejected}` : `Crawl continues with the saved queue. Queue: ${res.queue}.`)
        : `Nothing new to crawl.${rejected}`;
      if (res.added || res.running) satineState.seedText = '';
    } else { satineState.message = ''; satineState.error = (res && res.error) || 'The crawl could not start.'; }
    await loadSatineStatus(false);
  }
  async function satineStopCrawl() {
    let res = null;
    try { res = await api.satineStop(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) { satineState.message = 'Stopping the crawler after the current page...'; satineState.error = ''; }
    else { satineState.message = ''; satineState.error = (res && res.error) || 'The crawler could not be stopped.'; }
    await loadSatineStatus(false);
  }
  async function satineRecrawlDue() {
    let res = null;
    try { res = await api.satineRecrawlDue(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) {
      satineState.error = '';
      satineState.message = res.queued ? `Queued ${res.queued} page(s) for a fresh crawl.` : 'No indexed pages are due for a recrawl yet.';
    } else { satineState.message = ''; satineState.error = (res && res.error) || 'Recrawl could not start.'; }
    await loadSatineStatus(false);
  }
  async function satineSaveConfig() {
    const readNum = (id) => { const el = document.getElementById(id); return el && el.value !== '' ? Number(el.value) : NaN; };
    const patch = {
      maxPagesPerRun: readNum('sa-cfg-maxPagesPerRun'), maxDepth: readNum('sa-cfg-maxDepth'),
      maxPagesPerHost: readNum('sa-cfg-maxPagesPerHost'), maxHosts: readNum('sa-cfg-maxHosts'),
      maxQueue: readNum('sa-cfg-maxQueue'), defaultDelayMs: readNum('sa-cfg-defaultDelayMs'),
    };
    for (const key of Object.keys(patch)) if (!Number.isFinite(patch[key])) delete patch[key];
    let res = null;
    try { res = await api.satineSetConfig(patch); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) { satineState.error = ''; satineState.message = 'Crawl limits saved.'; satineState.cfgDraft = null; }
    else { satineState.message = ''; satineState.error = (res && res.error) || 'The limits could not be saved.'; }
    await loadSatineStatus(false);
  }
  async function runSatineTest() {
    if (!modal || modal.type !== 'satine-admin') return;
    const q = String(satineState.testQuery || '').trim();
    if (!q) { satineState.testResult = null; satineState.error = ''; satineState.message = 'Type words to test in the box first.'; renderModal(); return; }
    satineState.testBusy = true; satineState.error = ''; satineState.message = ''; satineState.suggestions = [];
    renderModal();
    let res = null;
    try { res = await api.satineSearch(q, { limit: 8 }); } catch (err) { res = { ok: false, error: err.message }; }
    satineState.testBusy = false;
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) { satineState.testResult = res; }
    else { satineState.testResult = null; satineState.error = (res && res.error) || 'The test search failed.'; }
    renderModal();
  }
  async function satinePageAction(kind, url) {
    if (!url) return;
    if (kind === 'remove' && state.settings && state.settings.confirmActions !== false
      && !window.confirm(`Remove this page from the Satine index?\n\n${url}`)) return;
    let res = null;
    try { res = kind === 'remove' ? await api.satineRemovePage(url) : await api.satineRecrawlPage(url); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) { satineState.error = ''; satineState.message = kind === 'remove' ? 'Page removed from the index.' : 'Page queued for a fresh crawl.'; }
    else { satineState.message = ''; satineState.error = (res && res.error) || 'That action did not work.'; }
    await loadSatineStatus(false);
  }
  async function satineClearIndex() {
    const count = satineState.status ? satineState.status.indexed : 0;
    const msg = `Clear the whole Satine index?\n\nThis removes ${count} indexed page(s), the crawl queue and the crawl history from this computer. Bookmarks, history and settings stay as they are.`;
    if (state.settings && state.settings.confirmActions !== false && !window.confirm(msg)) return;
    let res = null;
    try { res = await api.satineClearIndex(true); } catch (err) { res = { ok: false, error: err.message }; }
    if (!modal || modal.type !== 'satine-admin') return;
    if (res && res.ok) { satineState.testResult = null; satineState.error = ''; satineState.message = 'The Satine index was cleared.'; }
    else { satineState.message = ''; satineState.error = (res && res.error) || 'The index could not be cleared.'; }
    await loadSatineStatus(false);
  }
  function renderSatineAdminModal() {
    const st = satineState.status;
    const cfg = { ...((st && st.config) || {}), ...(satineState.cfgDraft || {}) };
    const fmtTime = (ms) => { if (!ms) return 'Never'; try { return new Date(ms).toLocaleString(); } catch (_) { return String(ms); } };
    const fmtBytes = (n) => { const b = Number(n) || 0; if (b < 1024) return `${b} B`; if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`; return `${(b / 1048576).toFixed(2)} MB`; };
    let inner = '';
    if (satineState.error) inner += `<div class="form-error">${esc(satineState.error)}</div>`;
    if (satineState.message) inner += `<div class="sa-note">${esc(satineState.message)}</div>`;
    if (!st) {
      inner += `<p class="pw-note">${satineState.loading ? 'Reading the Satine index...' : 'The Satine engine did not report any status yet.'}</p>`;
    } else {
      const running = Boolean(st.running);
      const workers = Array.isArray(st.workers) ? st.workers : [];
      const busy = workers.filter((w) => w.state !== 'idle').length;
      const stats = [
        ['Indexed pages', String(st.indexed)], ['URLs discovered', String(st.discovered)], ['Crawl queue', String(st.queue)],
        ['URLs crawled', String(st.crawled)], ['Crawl failures', String(st.failed)], ['Skipped pages', String(st.skipped)],
        ['Robots.txt blocked', String(st.robotsBlocked)], ['Need JavaScript', String(st.needsJs)], ['Duplicate skipped', String(st.duplicates)],
        ['Domains visited', String(st.domains)], ['Pages changed', String(st.changed)], ['Crawl speed', `${Number(st.pagesPerMinute) || 0} pages/min`],
        ['Last successful crawl', fmtTime(st.lastCrawlAt)], ['Storage used', fmtBytes(st.storageBytes)],
        ['Crawler', running ? 'Running' : 'Idle'], ['Workers', `${busy} busy of ${workers.length}`],
      ];
      inner += `<div class="feature-group-title">Dashboard</div>
        <div class="sa-stats">${stats.map(([label, value]) => `<div class="sa-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join('')}</div>
        ${workers.length ? `<p class="sa-workers">Workers: ${workers.map((w) => `#${esc(String(w.id))} ${esc(String(w.state || 'idle'))}${w.url ? ` (${esc(String(w.url))})` : ''}`).join(' · ')}</p>` : ''}
        ${st.lastError ? `<div class="sa-warn">Last crawl error: ${esc(String(st.lastError))}</div>` : ''}
        ${st.recoveredFromBackup ? '<div class="sa-warn">The index database was damaged. Satine restored the index from the backup copy (index.sqlite.bak).</div>' : ''}`;

      const health = st.health || null;
      if (health && Array.isArray(health.checks)) {
        const badgeText = { ok: 'OK', warn: 'Check', bad: 'Problem' };
        const dbInfo = health.database || {};
        const dbKind = dbInfo.engine === 'sqlite' ? 'SQLite database' : 'Database';
        const healthPages = health.counts && health.counts.pages != null ? health.counts.pages : st.indexed;
        inner += `<div class="feature-group-title">Index health</div>
          <div class="sa-card sa-health" role="region" aria-label="Index health" data-health-status="${esc(String(health.status || ''))}">
            <div class="sa-health-head">
              <span class="sa-health-pill ${esc(String(health.status || ''))}">${esc(String(health.label || 'Index health'))}</span>
              <span class="sa-health-sum">${esc(String(healthPages))} page(s) · ${esc(dbKind)} ${esc(String(dbInfo.file || 'index.sqlite'))}${dbInfo.bytes ? ` (${esc(fmtBytes(dbInfo.bytes))})` : ''} · checked ${esc(fmtTime(health.generatedAt))} in ${esc(String(health.tookMs == null ? 0 : health.tookMs))} ms</span>
            </div>
            <div class="sa-health-list">${health.checks.map((c) => `<div class="sa-health-row" data-check="${esc(String(c.id || ''))}">
              <span class="sa-health-dot ${esc(String(c.status || 'ok'))}" aria-hidden="true"></span>
              <span class="sa-health-label">${esc(String(c.label || ''))}</span>
              <span class="sa-health-badge ${esc(String(c.status || 'ok'))}">${esc(badgeText[c.status] || 'OK')}</span>
              <span class="sa-health-detail">${esc(String(c.detail || ''))}</span>
            </div>`).join('')}</div>
          </div>`;
      } else {
        inner += `<div class="feature-group-title">Index health</div>
          <div class="sa-card"><p class="pw-note">The engine did not report index health yet. Click Refresh.</p></div>`;
      }

      inner += `<div class="feature-group-title">Crawler</div>
        <div class="sa-card">
          <label class="field-label" for="sa-seeds">Websites to crawl (one address per line or separated by commas)</label>
          <textarea id="sa-seeds" class="text-input sa-seeds" rows="2" placeholder="https://example.com" spellcheck="false" ${running ? 'disabled' : ''}>${esc(satineState.seedText)}</textarea>
          <div class="button-row">
            <button type="button" class="btn primary" data-action="satine-crawl" ${running ? 'disabled' : ''}>${running ? 'Crawling...' : (Number(st.queue) > 0 ? 'Continue crawl' : 'Start crawl')}</button>
            <button type="button" class="btn" data-action="satine-stop" ${running ? '' : 'disabled'}>Stop crawler</button>
            <button type="button" class="btn" data-action="satine-due" ${running ? 'disabled' : ''}>Recrawl due pages</button>
            <button type="button" class="btn" data-action="satine-refresh">Refresh</button>
          </div>
          ${!running && Number(st.queue) > 0 ? `<p class="pw-note">Saved crawl queue: ${esc(String(st.queue))} address(es) left from the last run. Click Continue crawl to fetch them (robots.txt and delays apply again).</p>` : ''}
          <label class="sa-check"><input type="checkbox" id="sa-auto" ${cfg.autoRecrawl ? 'checked' : ''}><span>Recrawl pages automatically when they are due (checks every ${esc(String(Number(cfg.recrawlIntervalMinutes) || 30))} minutes while Satrine is open)</span></label>
          <p class="pw-note">The crawler reads robots.txt, follows sitemaps, waits between requests to the same website and never bypasses logins, paywalls or CAPTCHAs. Pages that need JavaScript are skipped and counted. Only public pages that allow crawling are fetched.</p>
        </div>`;

      const cfgFields = [['maxPagesPerRun', 'Pages per run'], ['maxDepth', 'Link depth'], ['maxPagesPerHost', 'Pages per website'], ['maxHosts', 'Websites per crawl'], ['maxQueue', 'Queue limit'], ['defaultDelayMs', 'Delay between requests (ms)']];
      inner += `<div class="feature-group-title">Crawl limits</div>
        <div class="sa-card">
          <div class="sa-cfg">${cfgFields.map(([key, label]) => `<label class="sa-cfg-item"><span>${esc(label)}</span><input id="sa-cfg-${key}" type="number" min="0" step="1" value="${esc(String(cfg[key] == null ? '' : cfg[key]))}" ${running ? 'disabled' : ''}></label>`).join('')}</div>
          <div class="button-row"><button type="button" class="btn" data-action="satine-save-config" ${running ? 'disabled' : ''}>Save limits</button></div>
        </div>`;

      const tr = satineState.testResult;
      let testHtml = '';
      const queryDraft = String(satineState.testQuery || '').trim();
      if (!tr && satineState.suggestions.length && queryDraft.length >= 2) {
        testHtml += `<div class="sa-suggest"><span>Suggestions:</span>${satineState.suggestions.map((s) => `<button type="button" class="sa-sug" data-action="satine-suggest" data-q="${esc(s)}">${esc(s)}</button>`).join('')}</div>`;
      }
      if (tr) {
        testHtml += `<div class="sa-test-res"><div class="sa-test-meta">${esc(String(tr.total))} result(s) in ${esc(String(tr.tookMs))} ms · ${esc(String(tr.indexedPages))} indexed page(s) searched${tr.didYouMean ? ` · spelled as “${esc(tr.didYouMean)}”` : ''}${Array.isArray(tr.synonymsUsed) && tr.synonymsUsed.length ? ` · related words: ${esc(tr.synonymsUsed.join(', '))}` : ''}</div>`;
        const hits = Array.isArray(tr.results) ? tr.results : [];
        if (!hits.length) testHtml += `<p class="pw-note">${tr.empty ? 'Type a query first.' : 'No indexed page matched this query. Crawl a website that has these words, or try fewer words. Only pages stored in the Satine index are searched here.'}</p>`;
        for (const r of hits) {
          testHtml += `<div class="sa-hit">
            <div class="sa-hit-top"><button type="button" class="sa-hit-title" data-open-url="${esc(r.url)}">${esc(r.title || r.url)}</button><span class="sa-score">score ${esc(String(r.score))}</span></div>
            <div class="sa-hit-url">${esc(r.url)}</div>
            <div class="sa-hit-snip">${r.snippetHtml || esc(r.snippet || '')}</div>
            <div class="sa-hit-why">${esc((Array.isArray(r.explanation) ? r.explanation : []).join(' · '))}</div>
            ${Array.isArray(r.spam) && r.spam.length ? `<div class="sa-warn">Quality warning: ${esc(r.spam.join('; '))}. Ranked lower.</div>` : ''}
          </div>`;
        }
        testHtml += '</div>';
      }
      inner += `<div class="feature-group-title">Test ranking</div>
        <div class="sa-card">
          <div class="sa-test-row">
            <input id="sa-test-q" class="text-input" type="text" placeholder="Type a query to test the Satine index" value="${esc(satineState.testQuery)}" autocomplete="off" spellcheck="false" aria-label="Test query">
            <button type="button" class="btn primary" data-action="satine-test" ${satineState.testBusy ? 'disabled' : ''}>${satineState.testBusy ? 'Searching...' : 'Test search'}</button>
            ${queryDraft ? '<button type="button" class="btn" data-action="satine-open-results">Open in Satine</button>' : ''}
          </div>
          ${testHtml}
        </div>`;

      const pages = Array.isArray(st.pages) ? st.pages : [];
      const pagesHtml = !st.pageCount
        ? '<p class="pw-note">No pages are indexed yet. Add a website above and start a crawl. Satine lists only pages that its crawler really fetched and stored.</p>'
        : `<div class="sa-pages">${pages.map((p) => `<div class="sa-page"><div class="sa-page-info"><strong>${esc(p.title || p.url)}</strong><span class="sa-page-url">${esc(p.url)}</span><span>${esc([p.category, p.lang, `${Number(p.wordCount) || 0} words`, p.metadataOnly ? 'metadata only' : ''].filter(Boolean).join(' · '))}</span></div><div class="sa-page-actions"><button type="button" class="btn small" data-action="satine-recrawl-page" data-url="${esc(p.url)}">Recrawl</button><button type="button" class="btn small" data-action="satine-remove-page" data-url="${esc(p.url)}">Remove</button></div></div>`).join('')}</div>${st.pageCount > pages.length ? `<p class="pw-note">Showing the newest ${pages.length} of ${st.pageCount} indexed pages. Use the test search to check the others.</p>` : ''}`;
      inner += `<div class="feature-group-title">Indexed pages (${esc(String(st.pageCount))})</div><div class="sa-card">${pagesHtml}</div>`;

      const hist = Array.isArray(st.history) ? st.history : [];
      const histHtml = hist.length
        ? `<div class="sa-hist">${hist.slice(0, 12).map((h) => `<div class="sa-hist-row"><span class="sa-hist-time">${esc(fmtTime(h.at))}</span><span class="sa-hist-badge ${h.ok ? 'ok' : 'bad'}">${esc(String(h.status || ''))}</span><span class="sa-hist-url">${esc(h.url || '')}</span><span class="sa-hist-note">${esc(h.note || '')}</span></div>`).join('')}</div>`
        : '<p class="pw-note">No crawl history yet.</p>';
      inner += `<div class="feature-group-title">Crawl history</div><div class="sa-card">${histHtml}</div>`;

      const q = st.quality || {};
      const signals = Array.isArray(st.rankingSignals) ? st.rankingSignals : [];
      inner += `<div class="feature-group-title">Ranking signals</div>
        <div class="sa-card">
          <ul class="sa-list">${signals.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
          <p class="pw-note">Index counts: average ${esc(String(q.avgWords || 0))} words per page · ${esc(String(q.spamFlagged || 0))} page(s) with spam signals · ${esc(String(q.adults || 0))} adult page(s) hidden by SafeSearch · ${esc(String(q.metadataOnly || 0))} metadata-only document(s) · ${esc(String(q.duplicates || 0))} duplicate(s) skipped · ${esc(String(q.terms || 0))} search term(s).</p>
        </div>`;
    }
    return `<div class="modal-card wide companion-modal satine-admin-modal">
      ${modalHeader('globe', '', 'Satine index and crawler', 'Satine finds pages with its own crawler, stores them in its own index on this computer and ranks them with its own ranking. No other search provider is contacted.')}
      <div class="modal-body">${inner}</div>
      <div class="modal-foot"><button type="button" class="btn danger" data-action="satine-clear-index" ${st && st.indexed ? '' : 'disabled'}>Clear index...</button><button type="button" class="btn primary" data-close-modal>Done</button></div>
    </div>`;
  }

  function renderModalContent(opts = {}) {
    const activeNow = activeTab();
    const safetyNow = activeNow && activeNow.safety;
    if (!modal && !safetyNow) {
      els.modalRoot.hidden = true;
      els.modalRoot.innerHTML = '';
      return;
    }
    // While the user drags the color wheel, keep the open picker and its input in place. The browser
    // UI follows applyAccentPreview(), the color is saved live, and the next render refreshes the dialog.
    if (!safetyNow && modal && accentPicking && els.modalRoot.querySelector('[data-theme-accent-picker]')) return;
    let html = '';
    if (safetyNow) html = renderSafetyModal(safetyNow);
    else if (modal.type === 'history') html = renderHistoryModal();
    else if (modal.type === 'bookmarks') html = renderBookmarksModal();
    else if (modal.type === 'downloads') html = renderDownloadsModal();
    else if (modal.type === 'what-happened') html = renderWhatHappenedModal();
    else if (modal.type === 'reading-comfort') html = renderReadingComfortModal();
    else if (modal.type === 'scam-check') html = renderScamModal();
    else if (modal.type === 'where-was-i') html = renderWhereWasIModal();
    else if (modal.type === 'printable-guides') html = renderPrintableGuidesModal();
    else if (modal.type === 'reader') html = renderReaderModal();
    else if (modal.type === 'import') html = renderImportModal();
    else if (modal.type === 'settings') html = renderSettingsModal();
    else if (modal.type === 'themes') html = renderThemesModal();
    else if (modal.type === 'passwords') html = renderPasswordsModal();
    else if (modal.type === 'help') html = renderHelpModal();
    else if (modal.type === 'forgot') html = renderForgotModal();
    else if (modal.type === 'rescue') html = renderRescueModal();
    else if (modal.type === 'remember') html = renderRememberModal();
    else if (modal.type === 'family-assist') html = renderFamilyAssistModal();
    else if (modal.type === 'first-run') html = renderFirstRunModal();
    else if (modal.type === 'notes') html = renderNotesModal();
    else if (modal.type === 'reminders') html = renderRemindersModal();
    else if (modal.type === 'permissions') html = renderPermissionsModal();
    else if (modal.type === 'privacy') html = renderPrivacyModal();
    else if (modal.type === 'site-check') html = renderSiteCheckModal();
    else if (modal.type === 'translate') html = renderTranslateModal();
    else if (modal.type === 'explain') html = renderExplainModal();
    else if (modal.type === 'read-aloud') html = renderReadAloudModal();
    else if (modal.type === 'learn') html = renderLearnModal();
    else if (modal.type === 'family-connect') html = renderFamilyConnectModal();
    else if (modal.type === 'quick-shortcuts') html = renderQuickShortcutsModal();
    else if (modal.type === 'quick-setup') html = renderQuickSetupModal();
    else if (modal.type === 'satine-admin') html = renderSatineAdminModal();
    else if (modal.type === 'tabgroup') html = renderTabGroupModal();
    else if (modal.type.indexOf('adv-') === 0 && window.SatrineAdvanced) html = window.SatrineAdvanced.render(modal);
    else { modal = null; els.modalRoot.hidden = true; els.modalRoot.innerHTML = ''; return; }

    const activeEl = document.activeElement;
    const keepFocus = activeEl && els.modalRoot.contains(activeEl) ? activeEl.id : null;
    // A late status update can rebuild a dialog while the user is typing. Keep the typed value
    // and caret in the focused text field so the update never erases the entry.
    const keepValue = Boolean(keepFocus && ['INPUT', 'TEXTAREA'].includes(activeEl.tagName)
      && !['checkbox', 'radio', 'file'].includes(String(activeEl.type || '').toLowerCase()));
    const typedValue = keepValue ? activeEl.value : null;
    let selStart = null;
    let selEnd = null;
    if (keepFocus && typeof activeEl.selectionStart === 'number') {
      selStart = activeEl.selectionStart;
      selEnd = activeEl.selectionEnd;
    }
    const prevScroll = modal ? (modal._scrollTop || 0) : 0;

    // A background redraw of an Advanced panel (for example a performance sample) must not erase
    // words the user typed in a field that is not focused. Keep those edits when the field still
    // has the same default value in the new panel, so saved values always win.
    const fieldDefault = (el) => (el.tagName === 'SELECT' ? ((el.querySelector('option[selected]') || el.options[0] || {}).value || '') : String(el.defaultValue == null ? '' : el.defaultValue));
    const fieldTypes = 'input[id], textarea[id], select[id]';
    const skipDraft = (el) => ['checkbox', 'radio', 'color', 'file', 'hidden'].includes(String(el.type || '').toLowerCase());
    let draftsPrev = null;
    if (opts.keepDrafts && modal && String(modal.type || '').indexOf('adv-') === 0) {
      draftsPrev = {};
      els.modalRoot.querySelectorAll(fieldTypes).forEach((el) => { if (!skipDraft(el)) draftsPrev[el.id] = { def: fieldDefault(el), val: String(el.value) }; });
    }

    els.modalRoot.hidden = false;
    els.modalRoot.innerHTML = html;
    if (draftsPrev) {
      els.modalRoot.querySelectorAll(fieldTypes).forEach((el) => {
        const old = draftsPrev[el.id];
        if (!old || skipDraft(el) || old.val === old.def) return;
        if (fieldDefault(el) !== old.def) return;
        if (String(el.value) !== old.val) el.value = old.val;
      });
    }
    const card = els.modalRoot.querySelector('.modal-card');
    if (card) {
      if (!safetyNow) {
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'true');
        // Name the dialog from its visible title and subtitle, so a screen reader announces the
        // same words a sighted user sees instead of an internal name such as "passwords dialog".
        const titleEl = card.querySelector('.modal-head h2');
        const subEl = card.querySelector('.modal-head p');
        if (titleEl) {
          if (!titleEl.id) titleEl.id = 'modal-title';
          card.setAttribute('aria-labelledby', titleEl.id);
        } else if (!card.hasAttribute('aria-label') && !card.hasAttribute('aria-labelledby')) {
          card.setAttribute('aria-label', modal && modal.type ? String(modal.type).replace(/-/g, ' ') : 'Satrine dialog');
        }
        if (subEl && subEl.textContent.trim()) {
          if (!subEl.id) subEl.id = 'modal-subtitle';
          card.setAttribute('aria-describedby', subEl.id);
        } else {
          card.removeAttribute('aria-describedby');
        }
      }
      if (!card.hasAttribute('tabindex')) card.setAttribute('tabindex', '-1');
    }

    const bodyEl = els.modalRoot.querySelector('.modal-body');
    if (bodyEl) {
      bodyEl.scrollTop = prevScroll;
      bodyEl.addEventListener('scroll', () => { if (modal) modal._scrollTop = bodyEl.scrollTop; });
    }
    if (keepFocus) {
      const el = document.getElementById(keepFocus);
      if (el) {
        if (typedValue != null && el.value !== typedValue) el.value = typedValue;
        el.focus({ preventScroll: true });
        if (selStart != null && typeof el.setSelectionRange === 'function') {
          try { el.setSelectionRange(selStart, selEnd); } catch (_) { /* ignore */ }
        }
      }
    } else if (safetyNow) {
      const backBtn = $('safety-back-btn');
      if (backBtn) { try { backBtn.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
    } else if (modal && card && (!document.activeElement || !els.modalRoot.contains(document.activeElement))) {
      try { card.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }
    // Re-apply the Settings search word and category after every rebuild of the dialog.
    if (modal && modal.type === 'settings') applySettingsFilter();
    if (modal && modal.type === 'passwords') syncPasswordFormCheck();
    syncVaultTotpTimer();
  }

  function openModal(type, payload = {}) {
    settleAccentPreview();
    if (modal && modal.type === 'passwords' && type !== 'passwords' && type !== 'forgot') api.vaultLock();
    if (modal && modal.type === 'forgot' && type !== 'forgot' && type !== 'passwords') api.vaultLock();
    if (!modal && document.activeElement && document.activeElement !== document.body && !els.modalRoot.contains(document.activeElement)) {
      modalReturnFocus = document.activeElement;
    }
    modal = { type, query: '', _scrollTop: 0, ...payload };
    if (type === 'import') importState = freshImportState();
    if (type === 'passwords') {
      vaultStatus = null;
      vaultEntries = null;
      vaultLoadError = null;
      vaultError = '';
      vaultHello = null;
      vaultHelloError = '';
      vaultEditingId = null;
      resetVaultDraft();
      vaultRevealed = new Set();
      vaultTotpSetup = null;
      vaultManage = null;
      vaultResetConfirm = false;
      vaultImport = null;
      vaultSearch = '';
      vaultCategory = 'All';
      vaultWarnFilter = '';
      vaultTotpCodes = {};
    }
    if (type === 'settings') { extensionEntries = null; extensionError = null; settingsSearch = ''; settingsCategory = 'all'; restoreDefaultsConfirm = false; }
    if (type === 'first-run') firstRunDraft = freshFirstRunDraft();
    if (type === 'forgot') {
      forgotState = null;
      forgotInput = '';
      delete modal._scrollTop;
    }
    if (type === 'rescue') { rescueState = null; rescueLoading = true; rescueConfirm = ''; }
    if (type === 'remember') { rememberState = null; rememberLoading = true; }
    if (type === 'family-assist') { assistInfo = null; assistLoading = true; assistError = ''; }
    if (type === 'scam-check') {
      scamState = { input: typeof modal.fromSelection === 'string' && modal.fromSelection ? modal.fromSelection : '', result: null, error: '', busy: false, aiConfirm: false, aiPrompt: '' };
    }
    if (type === 'where-was-i') whereState = { query: '', when: 'all', result: whereState.result, busy: true, error: '' };
    if (type === 'printable-guides') { printableGuides = null; printableBusy = false; }
    if (type === 'reader') readerState = { title: '', url: '', blocks: [], scale: 1, error: '', loading: true };
    if (type === 'bookmarks') {
      bookmarkEditId = null;
      modal.addDraft = { url: '', title: '', folder: modal.folderDraft || 'Bookmarks Bar', icon: '', onHome: false };
    }
    if (type === 'history') historyClearRange = 'all';
    if (type === 'downloads') downloadsFilter = 'All';
    if (type === 'passwords') { vaultBreach = null; vaultBreachConfirm = false; vaultBreachBusy = false; }
    if (type === 'notes') notesState = { items: notesState.items || [], loading: true, editingId: null, title: '', body: '', url: '', pageTitle: '', query: '', error: '', busy: false };
    if (type === 'reminders') remindersState = { items: remindersState.items || [], loading: true, text: '', site: '', when: '', error: '', busy: false };
    if (type === 'permissions') permState = { ...permState, loading: true, busy: false, error: '' };
    if (type === 'privacy') privacyState = { overview: null, loading: true, busy: false, error: '' };
    if (type === 'site-check') siteState = { report: null, loading: true, error: '' };
    if (type === 'translate') translateState = { text: '', title: '', url: '', lang: translateState.lang || 'es', result: '', provider: '', showOriginal: false, busy: false, error: '', loading: true, confirm: false };
    // Keep the sequence counter so an answer for an earlier dialog can never land in a new one.
    if (type === 'explain') explainState = { text: String(modal.text || '').slice(0, 600), result: '', provider: '', loading: true, busy: false, error: '', code: '', fallback: false, simpler: false, seq: explainState.seq || 0 };
    if (type === 'read-aloud') {
      stopReading();
      const st = state.settings || {};
      readState = { title: '', text: '', chunks: [], index: 0, status: 'idle', rate: Number(st.ttsRate) || 1, voice: String(st.ttsVoice || ''), voices: [], error: '', loading: true, truncated: false };
    }
    if (type === 'learn') lessonOpen = null;
    if (type === 'family-connect') familyState = { name: '', kind: 'Email', url: '', error: '', busy: false };
    if (type === 'quick-shortcuts') {
      quickState = { error: '', editing: null, busy: false, name: '', url: '' };
      if (!quickCatalog) loadQuickCatalog().then(() => { if (modal && (modal.type === 'quick-shortcuts' || modal.type === 'quick-setup')) renderModal(); });
    }
    if (type === 'quick-setup') {
      modal.id = modal.id === 'bank' ? 'bank' : 'email';
      modal.step = 'choose';
      modal.provider = null;
      modal.error = '';
      modal.filter = '';
      modal.customName = '';
      modal.customUrl = '';
      modal.checkNote = '';
      modal.busy = false;
      stopQuickPoll();
      if (!quickCatalog) loadQuickCatalog().then(() => { if (modal && modal.type === 'quick-setup') renderModal(); });
    }
    if (type === 'satine-admin') {
      satineState = { status: null, loading: true, error: '', seedText: '', testQuery: '', testResult: null, testBusy: false, message: '', suggestions: [], cfgDraft: null, statusSig: '', shownMessage: '' };
    }
    render();
    if (type === 'satine-admin') { loadSatineStatus(true); startSatinePoll(); }
    if (type === 'where-was-i') runWhereSearch();
    if (type === 'printable-guides') loadPrintableGuides();
    if (type === 'reader') loadReaderContent();
    if (type === 'import') scanImportSources();
    if (type === 'rescue') loadRescueState();
    if (type === 'remember') loadRememberState();
    if (type === 'family-assist') loadAssistInfo();
    if (type === 'notes') loadNotes();
    if (type === 'reminders') loadReminders();
    if (type === 'permissions') loadPermissions();
    if (type === 'privacy') loadPrivacyOverview();
    if (type === 'site-check') loadSiteCheck();
    if (type === 'translate') loadTranslateSource();
    if (type === 'explain') runExplainIt(false);
    if (type === 'read-aloud') loadReadAloud();
    if (type === 'forgot') {
      const tab = activeTab();
      if (tab && !tab.newTab && !tab.private && /^https?:/i.test(tab.url)) {
        let host = '';
        try { host = new URL(tab.url).hostname.replace(/^www\./i, ''); } catch (_) { host = ''; }
        if (host) { forgotInput = host; runForgotAnalyze(host); }
      }
      requestAnimationFrame(() => { const input = $('forgot-site'); if (input) input.focus(); });
    }
    if (type === 'passwords') {
      (async () => {
        try { await api.vaultLock(); } catch (_) { /* ignore */ }
        if (modal && modal.type === 'passwords') await loadVaultStatus();
      })();
    }
    if (type === 'settings') loadExtensionsForSettings();
    if (type === 'history' || type === 'bookmarks') {
      requestAnimationFrame(() => {
        const input = $('modal-search');
        if (input) input.focus();
      });
    }
  }

  function closeModal() {
    if (!modal) return;
    stopQuickPoll();
    stopSatinePoll();
    settleAccentPreview();
    if (modal.type === 'passwords' || modal.type === 'forgot') {
      api.vaultLock().catch(() => {});
      vaultStatus = null;
      vaultEntries = null;
      vaultRevealed = new Set();
      vaultTotpSetup = null;
      vaultManage = null;
      vaultError = '';
      vaultResetConfirm = false;
      vaultImport = null;
      resetVaultDraft();
      vaultHello = null;
      vaultHelloError = '';
      vaultSearch = '';
      vaultCategory = 'All';
      vaultWarnFilter = '';
      vaultBreach = null;
      vaultBreachConfirm = false;
      vaultBreachBusy = false;
      vaultTotpCodes = {};
      if (vaultTotpTimer) { clearInterval(vaultTotpTimer); vaultTotpTimer = null; }
    }
    if (modal.type === 'forgot') { forgotState = null; forgotInput = ''; }
    if (modal.type === 'bookmarks') bookmarkEditId = null;
    if (modal.type === 'read-aloud') stopReading();
    if (modal.type === 'notes') notesState.editingId = null;
    const back = modalReturnFocus;
    modalReturnFocus = null;
    modal = null;
    renderModal();
    syncLayout();
    if (back && document.contains(back) && typeof back.focus === 'function') {
      try { back.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }
  }

  async function scanImportSources() {
    if (!modal || modal.type !== 'import') return;
    importState.loading = true;
    importState.error = null;
    importState.result = null;
    renderModal();
    let res = null;
    try { res = await api.scanBrowsers(); } catch (err) { importState.error = err.message; }
    importState.loading = false;
    importState.scanned = true;
    if (res && res.ok) {
      importState.sources = res.sources || [];
      importState.selected = new Set(importState.sources
        .filter((s) => importSourceHasData(s) && !s.error)
        .map((s) => s.id));
    } else {
      importState.sources = [];
      importState.error = (res && res.error) || importState.error || 'Could not scan installed browsers.';
    }
    if (modal && modal.type === 'import') renderModal();
  }

  function duplicateBookmarksNote(count) {
    return `· ${count} duplicate bookmark${count === 1 ? '' : 's'} removed`;
  }

  async function importSelected() {
    if (importState.busy) return;
    const ids = [...importState.selected];
    if (!ids.length) { showToast('Select at least one browser to import.', 'warning'); return; }
    importState.busy = true;
    importState.result = null;
    renderModal();
    let res = null;
    const options = { includeSettings: importState.includeSettings, includePasswords: importState.includePasswords };
    try { res = await api.importBookmarks(ids, options); } catch (err) { res = { ok: false, error: err.message }; }
    importState.busy = false;
    if (res && res.ok) {
      const historyAdded = res.historyAdded || 0;
      const settingsImported = res.settingsImported || 0;
      const passwordsAdded = res.passwordsAdded || 0;
      const passwordsFailed = res.passwordsFailed || 0;
      const profileCount = res.profiles || ids.length;
      const parts = [`Imported ${res.added} bookmark${res.added === 1 ? '' : 's'}`];
      if (historyAdded) parts.push(`and ${historyAdded} history entr${historyAdded === 1 ? 'y' : 'ies'}`);
      if (settingsImported) parts.push(`· ${settingsImported} setting${settingsImported === 1 ? '' : 's'}`);
      if (passwordsAdded) parts.push(`· ${passwordsAdded} saved password${passwordsAdded === 1 ? '' : 's'}`);
      if (passwordsFailed) parts.push(`· ${passwordsFailed} saved password${passwordsFailed === 1 ? '' : 's'} could not be read`);
      if (res.duplicatesRemoved) parts.push(duplicateBookmarksNote(res.duplicatesRemoved));
      const detail = `${parts.join(' ')} from ${profileCount} profile${profileCount === 1 ? '' : 's'}`;
      importState.result = detail;
      showToast(`Import Successful — ${detail}`, 'success');
    } else {
      importState.result = null;
      showToast((res && res.error) || 'Could not import browser profiles.', 'error');
    }
    if (modal && modal.type === 'import') { modal._scrollTop = 0; renderModal(); }
  }

  async function importHtml() {
    if (importState.busy) return;
    importState.busy = true;
    importState.result = null;
    renderModal();
    let res = null;
    try { res = await api.importBookmarksHtml(); } catch (err) { res = { ok: false, error: err.message }; }
    importState.busy = false;
    if (res && res.ok) {
      const historyAdded = res.historyAdded || 0;
      const parts = [`Imported ${res.added} bookmark${res.added === 1 ? '' : 's'} from file`];
      if (historyAdded) parts.push(`and ${historyAdded} history entr${historyAdded === 1 ? 'y' : 'ies'}`);
      if (res.duplicatesRemoved) parts.push(duplicateBookmarksNote(res.duplicatesRemoved));
      const detail = parts.join(' ');
      importState.result = detail;
      showToast(`Import Successful — ${detail}`, 'success');
    } else {
      importState.result = null;
      if (res && !res.canceled) showToast(res.error || 'Could not import that bookmarks file.', 'error');
    }
    if (modal && modal.type === 'import') { modal._scrollTop = 0; renderModal(); }
  }

  // -------------------------------------------------------------------------
  // Render: AI panel
  // -------------------------------------------------------------------------
  function renderAiChrome() {
    const tab = activeTab();
    if (tab && !tab.newTab && /^https?:/i.test(tab.url)) {
      els.aiContext.innerHTML = `Asking about <b>${esc(tab.title || hostOf(tab.url))}</b>${tab.private ? ' · private tab' : ''}`;
    } else {
      els.aiContext.textContent = 'No page context yet. Ask Satrine AI anything.';
    }
    els.aiSend.disabled = aiBusy || !els.aiInput.value.trim();
    els.aiInput.disabled = aiBusy;
    els.aiPanel.querySelectorAll('.ai-suggestions button').forEach((b) => { b.disabled = aiBusy; });
    if (els.aiSimpleToggle) els.aiSimpleToggle.checked = !state || !state.settings || state.settings.simpleAi !== false;
    if (els.aiSimplePick) els.aiSimplePick.disabled = aiBusy;
  }

  function renderAiMessages() {
    if (!aiMessages.length && !aiBusy) {
      els.aiMessages.innerHTML = `<div class="ai-welcome">
        <div class="orb"></div>
        <h3>How can I help?</h3>
        <p>Ask about the page you are on, summarize it, or get help with anything else. No account or API key is needed.</p>
      </div>`;
      return;
    }
    const bubbles = aiMessages.map((m) => {
      const cls = m.role === 'user' ? 'user' : `assistant${m.fallback ? ' fallback' : ''}${m.error ? ' error' : ''}`;
      const meta = m.role === 'assistant' && m.provider ? `<div class="meta">${esc(m.provider)}</div>` : '';
      return `<div class="ai-msg ${cls}">${esc(m.content)}${meta}</div>`;
    }).join('');
    const typing = aiBusy ? `<div class="ai-typing" aria-label="Satrine AI is thinking"><span></span><span></span><span></span></div>` : '';
    els.aiMessages.innerHTML = bubbles + typing;
    els.aiMessages.scrollTop = els.aiMessages.scrollHeight;
  }

  function autoGrowAiInput() {
    els.aiInput.style.height = 'auto';
    els.aiInput.style.height = `${Math.min(126, Math.max(42, els.aiInput.scrollHeight))}px`;
  }

  function openAi() {
    if (aiOpen) return;
    if (state && state.settings && state.settings.aiEnabled === false) {
      showToast('Satrine AI is turned off in Settings. Turn it on under AI Assistant in Settings to use it.', 'warning');
      return;
    }
    aiOpen = true;
    els.aiPanel.hidden = false;
    els.aiButton.classList.add('active');
    renderAiMessages();
    renderAiChrome();
    syncLayout();
    setTimeout(() => els.aiInput.focus(), 70);
  }

  function closeAi() {
    if (!aiOpen) return;
    aiOpen = false;
    els.aiPanel.hidden = true;
    els.aiButton.classList.remove('active');
    syncLayout();
    els.addressInput.focus();
  }

  function toggleAi() {
    if (aiOpen) closeAi(); else openAi();
  }

  async function sendAiMessage(presetText) {
    if (aiBusy) return;
    const text = String(typeof presetText === 'string' ? presetText : els.aiInput.value).trim();
    if (!text) return;
    if (!aiOpen) openAi();
    if (!aiOpen) return;

    aiMessages.push({ role: 'user', content: text });
    els.aiInput.value = '';
    autoGrowAiInput();
    aiBusy = true;
    renderAiMessages();
    renderAiChrome();

    try {
      const historyPayload = aiMessages
        .filter((m) => m.role === 'user' || (m.role === 'assistant' && !m.error && m.includeInHistory !== false))
        .map((m) => ({ role: m.role, content: m.content }));
      const res = await api.askAI(historyPayload);
      if (res && res.ok) {
        aiMessages.push({
          role: 'assistant',
          content: res.text || '',
          provider: res.provider || 'Satrine AI',
          fallback: Boolean(res.fallback),
          error: false,
          includeInHistory: !res.fallback,
        });
      } else if (res && res.rateLimited) {
        aiMessages.push({
          role: 'assistant',
          content: res.error || 'All free AI services are busy right now. Wait about 30-45 seconds and try again.',
          provider: 'Free tier limit',
          error: true,
          includeInHistory: false,
        });
      } else {
        aiMessages.push({
          role: 'assistant',
          content: (res && res.error) || 'Satrine AI could not answer. Check your connection and try again.',
          provider: 'Connection problem',
          error: true,
          includeInHistory: false,
        });
      }
    } catch (err) {
      aiMessages.push({
        role: 'assistant',
        content: `Satrine AI could not answer: ${err.message}`,
        provider: 'Connection problem',
        error: true,
        includeInHistory: false,
      });
    }

    aiBusy = false;
    renderAiMessages();
    renderAiChrome();
    els.aiInput.focus();
  }

  // -------------------------------------------------------------------------
  // Ease-of-use actions: activity, scam check, Where Was I?, Reading Mode,
  // printable guides, vault breach check, bookmarks and voice commands
  // -------------------------------------------------------------------------
  function askAiWithPrompt(text) {
    if (!text) return;
    if (modal) closeModal();
    openAi();
    if (!aiOpen) return;
    sendAiMessage(text);
  }

  async function runActivityAction(action) {
    if (action === 'reopen-tab') {
      const res = await fire(api.rescueAction('restore-closed', {}));
      if (res && res.ok) showToast(res.message || 'Tab reopened.', res.count ? 'success' : 'info');
    } else if (action === 'undo-last') {
      closeModal();
      const res = await fire(api.undoLast());
      if (res && res.ok) showToast(res.message || 'Undone.', 'success');
      else showToast((res && res.error) || 'There is nothing to undo.', 'warning');
    } else if (action === 'open-downloads') openModal('downloads');
    else if (action === 'open-rescue') openModal('rescue');
    else if (action === 'open-settings') openModal('settings');
    else if (action === 'open-reading') openModal('reading-comfort');
    else if (action === 'open-passwords') openModal('passwords');
    else if (action === 'open-help') openModal('help');
    else if (action === 'open-bookmarks') openModal('bookmarks');
    else if (action === 'open-permissions') { closeModal(); openModal('permissions'); }
    else if (action === 'retry-tor') { await fire(api.retryTor()); showToast('Trying the Tor shield again. Watch the Tor status in the toolbar.', 'info'); }
  }

  async function loadPrintableGuides() {
    const res = await fire(api.printableGuides(), 'Could not load the printable guides.');
    if (!modal || modal.type !== 'printable-guides') return;
    printableGuides = res && res.ok && Array.isArray(res.guides) ? res.guides : [];
    renderModal();
  }

  async function loadReaderContent() {
    const res = await fire(api.readerOpen(), 'Could not open Reading Mode.');
    if (!modal || modal.type !== 'reader') return;
    if (res && res.ok) {
      readerState = { title: res.title || 'Reading Mode', url: res.url || '', blocks: res.blocks || [], scale: 1, error: '', loading: false };
    } else {
      readerState = { title: 'Reading Mode', url: '', blocks: [], scale: 1, error: (res && res.error) || 'Satrine could not find article text on this page.', loading: false };
    }
    renderModal();
  }

  async function runWhereSearch() {
    const qEl = $('where-query');
    const wEl = $('where-when');
    const query = qEl ? qEl.value.trim() : (whereState.query || '');
    const when = wEl ? wEl.value : (whereState.when || 'all');
    whereState.query = query;
    whereState.when = when;
    whereState.busy = true;
    whereState.error = '';
    if (modal && modal.type === 'where-was-i') renderModal();
    const res = await fire(api.whereSearch(query, when), 'Could not search history.');
    if (!modal || modal.type !== 'where-was-i') return;
    whereState.busy = false;
    if (res && res.ok) whereState.result = res;
    else whereState.error = (res && res.error) || 'Could not search history.';
    renderModal();
  }

  async function runScamCheck() {
    const ta = $('scam-input');
    if (ta) scamState.input = ta.value;
    if (!String(scamState.input || '').trim()) {
      scamState.error = 'Paste or type the message you want to check first.';
      scamState.result = null;
      renderModal();
      return;
    }
    scamState.busy = true;
    scamState.error = '';
    scamState.result = null;
    scamState.aiConfirm = false;
    renderModal();
    const res = await fire(api.scamAnalyze(scamState.input), 'Could not check that message.');
    if (!modal || modal.type !== 'scam-check') return;
    scamState.busy = false;
    if (res && res.ok) scamState.result = res;
    else scamState.error = (res && res.error) || 'Could not check that message.';
    renderModal();
  }

  async function askScamAi() {
    const ta = $('scam-input');
    if (ta) scamState.input = ta.value;
    if (!String(scamState.input || '').trim()) {
      scamState.error = 'Paste or type the message you want Satrine AI to explain first.';
      renderModal();
      return;
    }
    const res = await fire(api.scamPrompt(scamState.input, (scamState.result && scamState.result.flags) || []), 'Could not prepare the message for Satrine AI.');
    if (!modal || modal.type !== 'scam-check') return;
    if (res && res.ok) {
      scamState.aiPrompt = res.prompt;
      scamState.aiConfirm = true;
    } else {
      scamState.error = (res && res.error) || 'Could not prepare the message for Satrine AI.';
    }
    renderModal();
  }

  async function exportGuidesPdf() {
    if (printableBusy) return;
    printableBusy = true;
    renderModal();
    document.body.classList.add('print-guides');
    try {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const res = await fire(api.exportPrintableHelp(), 'Could not save the printable PDF.');
      if (res && res.ok) showToast('Printable help saved as a PDF.', 'success');
      else if (res && !res.canceled) showToast((res && res.error) || 'Could not save the printable PDF.', 'error');
    } finally {
      document.body.classList.remove('print-guides');
      printableBusy = false;
      if (modal && modal.type === 'printable-guides') renderModal();
    }
  }

  async function runVaultBreachCheck() {
    if (vaultBreachBusy) return;
    vaultBreachBusy = true;
    vaultBreachConfirm = false;
    vaultBreach = null;
    renderModal();
    const res = await fire(api.vaultBreachCheck(), 'The breach check could not finish.');
    if (!modal || modal.type !== 'passwords') { vaultBreachBusy = false; return; }
    vaultBreachBusy = false;
    if (res && res.locked) {
      vaultBreach = null;
      vaultError = res.error || 'Unlock the Password Vault first.';
      await loadVaultStatus();
      return;
    }
    vaultBreach = res && typeof res === 'object' ? res : { ok: false, error: 'The breach check could not finish.' };
    renderModal();
  }

  async function saveBookmarkEdit(id) {
    if (!id) return;
    const titleEl = $(`bm-edit-title-${id}`);
    const urlEl = $(`bm-edit-url-${id}`);
    const folderEl = $(`bm-edit-folder-${id}`);
    const iconEl = $(`bm-edit-icon-${id}`);
    const homeEl = $(`bm-edit-home-${id}`);
    const res = await fire(api.updateBookmark({
      id,
      title: titleEl ? titleEl.value : '',
      url: urlEl ? urlEl.value : '',
      folder: folderEl ? folderEl.value : '',
      icon: iconEl ? iconEl.value : '',
      onHome: homeEl ? homeEl.checked : false,
    }), 'Could not save that favorite.');
    if (res && res.ok) {
      bookmarkEditId = null;
      showToast('Favorite updated.', 'success');
      renderModal();
    } else {
      showToast((res && res.error) || 'Could not save that favorite.', 'error');
    }
  }

  let lastVaultTouchSent = 0;
  function touchVaultSoon() {
    const now = Date.now();
    if (now - lastVaultTouchSent < 4000) return;
    lastVaultTouchSent = now;
    try { api.vaultTouch(); } catch (_) { /* ignore */ }
  }

  async function toggleVoiceListening() {
    if (!state) return;
    if (voiceListening) { await fire(api.voiceStop()); voiceListening = false; renderVoiceIndicator(); return; }
    if (state.settings.voiceEnabled === false) {
      showToast('Voice commands are turned off. Turn on Talk to Satrine in Settings first.', 'warning');
      return;
    }
    if (!state.voice || !state.voice.permissionGranted) {
      const ok = window.confirm('Allow Satrine to use the microphone for voice commands? Satrine shows a banner while the microphone is on. Speech is recognized on this computer with Windows speech recognition and is not sent to Satrine AI unless you ask a question.');
      if (!ok) return;
      const saved = await saveSetting('voicePermissionGranted', true);
      if (!saved || saved.ok === false) return;
    }
    const res = await fire(api.voiceListen(), 'Could not start voice listening.');
    if (res && res.ok) {
      voiceListening = true;
      renderVoiceIndicator();
    } else {
      showToast((res && res.error) || 'Voice commands are not available right now.', 'warning');
    }
  }

  async function runVoiceTranscript(transcript) {
    const text = String(transcript || '').trim();
    if (!text) return;
    let parsed = null;
    try { parsed = await api.voiceParse(text); } catch (_) { parsed = null; }
    if (!parsed || !parsed.ok) { showToast('Satrine could not understand that voice command.', 'warning'); return; }
    if (parsed.kind === 'help') { closeModal(); openModal('help'); showToast(`Heard: “${text}”. Opening Help & Support.`, 'info'); }
    else if (parsed.kind === 'what') openModal('what-happened');
    else if (parsed.kind === 'rescue') openModal('rescue');
    else if (parsed.kind === 'stop') { await fire(api.voiceStop()); showToast('Voice listening stopped.', 'info'); }
    else if (parsed.kind === 'bookmark') {
      closeModal();
      openModal('bookmarks');
      if (modal && modal.type === 'bookmarks') { modal.query = parsed.query || ''; renderModal(); showToast(`Showing favorites that match “${parsed.query || ''}”.`, 'info'); }
    } else if (parsed.kind === 'open') {
      const target = String(parsed.target || '').trim();
      if (target) {
        closeModal();
        let res = null;
        try { res = await api.go(target); } catch (err) { res = { ok: false, error: err.message }; }
        showToast(`Opening ${target}.`, 'info');
        if (res && !res.ok && !res.blocked) showToast(res.error || 'Could not open that address.', 'error');
      }
    } else if (parsed.kind === 'search') {
      if (parsed.query) { closeModal(); const res = await fire(api.go(parsed.query)); if (res && !res.ok && !res.blocked) showToast(res.error || 'Could not search for that.', 'error'); else showToast(`Searching for “${parsed.query}”.`, 'info'); }
    } else if (parsed.kind === 'ai') {
      askAiWithPrompt(parsed.prompt || text);
    } else {
      showToast('I did not hear a command. Try “help”, “what just happened”, “open example.com” or “search for recipes”.', 'warning');
    }
  }

  function handleVoiceState(payload) {
    if (!payload) return;
    voiceListening = Boolean(payload.listening);
    if (payload.error) { voiceError = payload.error; voiceListening = false; showToast(payload.error, 'warning'); }
    renderVoiceIndicator();
    if (payload.transcript) {
      lastVoiceTranscript = payload.transcript;
      runVoiceTranscript(payload.transcript);
    }
  }

  // -------------------------------------------------------------------------
  // Main render
  // -------------------------------------------------------------------------
  function render() {
    if (!state) return;
    // Once the saved accent matches the live preview, the preview flag is no longer needed.
    if (accentPreview && state.settings && normalizeAccent(state.settings.themeAccent) === accentPreview) accentPreview = null;
    applyThemeChrome();
    const active = activeTab();
    const activeChanged = lastActiveId !== state.activeTabId;

    if (activeChanged && find.open) closeFindInternal();
    renderTabs(activeChanged);
    renderToolbar(active, activeChanged);
    renderBookmarksBar();
    renderDefaultBanner();
    renderUpdateBanner();
    renderGoogleSignInBanner();
    renderSessionRestoreBanner();
    renderAssistBanner();
    renderExperienceBanner();
    renderReminderBanner();
    renderVoiceIndicator();
    if (aiOpen) { renderAiMessages(); renderAiChrome(); }
    // A browser state update can arrive while an Advanced panel is open. Keep words typed in the
    // panel fields so the update never erases them.
    renderModal(modal && String(modal.type || '').indexOf('adv-') === 0 ? { keepDrafts: true } : {});
    syncLayout();
    lastActiveId = state.activeTabId;
  }

  // -------------------------------------------------------------------------
  // Address bar, tabs, toolbar actions
  // -------------------------------------------------------------------------
  async function go(input, newTab = false) {
    const value = String(input == null ? '' : input).trim();
    if (!value) return;
    if (modal) closeModal();
    addressDirty = false;
    els.addressInput.blur();
    // Chromium can hand focus back to the field while the Enter key press is still in flight.
    // Let it go again and show the page address, so the bar never keeps the words just sent.
    setTimeout(() => {
      if (document.activeElement === els.addressInput && !addressDirty) {
        els.addressInput.blur();
        resetAddressFromTab();
      }
    }, 0);
    let res = null;
    try { res = await api.go(value, { newTab }); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && !res.ok && !res.blocked) showToast(res.error || 'Could not open that address.', 'error');
  }

  function resetAddressFromTab() {
    const tab = activeTab();
    addressDirty = false;
    els.addressInput.value = displayUrl(tab);
  }

  function focusAddress() {
    if (modal) closeModal();
    els.addressInput.focus();
    els.addressInput.select();
  }

  async function openTorrents() {
    if (modal) closeModal();
    await fire(api.openTorrents());
  }

  async function openPdf() {
    if (modal) closeModal();
    const res = await fire(api.openPdf(), 'Could not open that PDF.');
    if (!res || res.canceled || res.ok) return;
    showToast(res.error || 'Could not open that PDF.', 'error');
  }

  async function toggleBookmark() {
    const tab = activeTab();
    if (!tab || tab.newTab || !/^https?:/i.test(tab.url)) return;
    let res = null;
    try { res = await api.toggleBookmark(tab.url, tab.title || hostOf(tab.url)); } catch (err) { res = { error: err.message }; }
    if (res && res.error) showToast(res.error, 'error');
    else if (res) showToast(res.added ? 'Bookmark added.' : 'Bookmark removed.', 'success');
  }

  async function onTorButtonClick() {
    if (!state) return;
    const tor = state.tor;
    if (!tor.enabled) await fire(api.setTorEnabled(true));
    else if (tor.status === 'error') await fire(api.retryTor());
    else await fire(api.setTorEnabled(false));
  }

  async function onVpnRetryClick() {
    const res = await fire(api.retryVpn());
    if (res && res.ok) showToast('Retrying the Free VPN...', 'info');
    else if (res && res.error) showToast(res.error, 'error');
  }

  async function setDefaultBrowser() {
    let res = null;
    try { res = await api.setDefaultBrowser(); } catch (err) { res = { ok: false, error: err.message }; }
    if (res && res.ok) showToast('Default apps settings is open. Choose Satrine and click Set default.', 'info');
    else showToast((res && res.error) || 'Could not open Windows Default apps settings.', 'error');
  }

  // -------------------------------------------------------------------------
  // Find in page
  // -------------------------------------------------------------------------
  function closeFindInternal() {
    find.open = false;
    find.query = '';
    find.matches = 0;
    find.active = 0;
    els.findBar.hidden = true;
    els.findCount.textContent = '0/0';
    fire(api.findStop());
  }

  function openFind() {
    if (modal) closeModal();
    if (!find.open) {
      find.open = true;
      els.findBar.hidden = false;
      syncLayout();
    }
    els.findInput.focus();
    els.findInput.select();
    if (els.findInput.value.trim()) startFind(false, true);
  }

  function closeFind() {
    closeFindInternal();
    syncLayout();
  }

  function startFind(findNext, forward = true) {
    const query = els.findInput.value;
    if (!query) {
      els.findCount.textContent = '0/0';
      find.matches = 0;
      find.active = 0;
      fire(api.findStop());
      return;
    }
    find.query = query;
    fire(api.findStart(query, findNext, forward));
  }

  // -------------------------------------------------------------------------
  // Settings, clearing data
  // -------------------------------------------------------------------------
  async function saveSetting(key, value, successMessage = '') {
    if (key === 'theme' || key === 'themeAccent') cancelAccentPreview();
    let res = null;
    try { res = await api.setSetting(key, value); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || res.ok === false) showToast((res && res.error) || 'Could not save that setting.', 'error');
    else if (successMessage) showToast(successMessage, 'success');
    return res;
  }

  // Keep keyboard focus on the Restore to default controls when the row swaps to its confirm state.
  function focusRestoreDefaultButton(action) {
    requestAnimationFrame(() => {
      const btn = document.querySelector(`#modal-root [data-action="${action}"]`);
      if (btn && typeof btn.focus === 'function') btn.focus();
    });
  }

  // Restore to default: main.js puts every setting back to its default value; the reply carries
  // the restored settings and theme so the open Settings dialog and the title bar update at once.
  async function restoreDefaultSettingsFromModal() {
    restoreDefaultsConfirm = false;
    cancelAccentPreview();
    let res = null;
    try { res = await api.restoreDefaults(); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || res.ok === false) {
      showToast((res && res.error) || 'Could not restore the default settings.', 'warning');
    } else {
      if (state) {
        state = {
          ...state,
          settings: res.settings || state.settings,
          info: { ...(state.info || {}), theme: res.theme || (state.info && state.info.theme) },
        };
      }
      applyThemeChrome();
      showToast((res && res.message) || 'Theme and settings were restored to their default values.', 'success');
    }
    if (state && modal && modal.type === 'settings') { renderModal(); focusRestoreDefaultButton('restore-default'); }
  }

  function syncAccentInputs() {
    const { palette } = themeInfo();
    const color = palette.accent;
    const picker = els.modalRoot.querySelector('[data-theme-accent-picker]');
    const hexInput = els.modalRoot.querySelector('[data-theme-accent-hex]');
    if (picker) picker.value = color;
    if (hexInput) hexInput.value = color;
  }

  async function saveThemeAccent(value, announce = true) {
    const hex = normalizeAccent(value);
    if (accentSaveTimer) { clearTimeout(accentSaveTimer); accentSaveTimer = null; }
    accentPicking = false;
    if (!hex) {
      cancelAccentPreview();
      showToast('Enter a color as #RRGGBB, for example #2aa198.', 'warning');
      applyThemeChrome();
      syncAccentInputs();
      return;
    }
    if (state && state.settings && normalizeAccent(state.settings.themeAccent) === hex) {
      accentPreview = null;
      liveAccentSent = hex;
      applyThemeChrome();
      syncAccentInputs();
      if (announce) showToast(`Accent color set to ${hex}.`, 'success');
      if (modal) renderModal();
      return;
    }
    // Show the new accent at once while the setting is saved.
    applyAccentPreview(hex);
    liveAccentSent = hex;
    let res = null;
    try { res = await api.setSetting('themeAccent', hex); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || res.ok === false) {
      cancelAccentPreview();
      applyThemeChrome();
      syncAccentInputs();
      showToast((res && res.error) || 'Could not save that accent color.', 'error');
      return;
    }
    if (announce) showToast(`Accent color set to ${hex}.`, 'success');
  }

  // Save the color wheel pick while the user drags, so the color on screen is also the saved color.
  function queueLiveAccentSave(hex) {
    accentPicking = true;
    if (accentSaveTimer) clearTimeout(accentSaveTimer);
    accentSaveTimer = setTimeout(() => {
      accentSaveTimer = null;
      saveLiveAccent(hex).catch(() => {});
    }, 120);
  }

  async function saveLiveAccent(value) {
    const hex = normalizeAccent(value);
    if (!hex || liveAccentSent === hex) return;
    liveAccentSent = hex;
    let res = null;
    try { res = await api.setSetting('themeAccent', hex); } catch (err) { res = { ok: false, error: err.message }; }
    if (!res || res.ok === false) {
      liveAccentSent = null;
      cancelAccentPreview();
      applyThemeChrome();
      syncAccentInputs();
      showToast((res && res.error) || 'Could not save that accent color.', 'error');
    }
  }

  async function uploadThemeBackgroundFromModal() {
    if (themeBusy) return;
    themeBusy = true;
    if (modal) renderModal();
    let res = null;
    try { res = await api.uploadThemeBackground(); } catch (err) { res = { ok: false, error: err.message }; }
    themeBusy = false;
    if (res && res.ok) showToast('Theme background image set.', 'success');
    else if (res && !res.canceled) showToast((res && res.error) || 'Could not use that image.', 'error');
    if (modal) renderModal();
  }

  async function removeThemeBackgroundFromModal() {
    if (themeBusy) return;
    themeBusy = true;
    if (modal) renderModal();
    let res = null;
    try { res = await api.removeThemeBackground(); } catch (err) { res = { ok: false, error: err.message }; }
    themeBusy = false;
    if (res && res.ok) showToast('Theme background removed.', 'success');
    else showToast((res && res.error) || 'Could not remove the background image.', 'error');
    if (modal) renderModal();
  }

  async function copyPlainText(text) {
    const value = String(text == null ? '' : text);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(value); return true; }
    } catch (_) { /* fall back below */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.left = '-9999px';
      els.modalRoot.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) { return false; }
  }

  async function clearData(scope, range = 'all') {
    const rangeLabels = { hour: 'the last hour', day: 'the last 24 hours', week: 'the last 7 days', month: 'the last 4 weeks' };
    const text = scope === 'history'
      ? (rangeLabels[range]
        ? `Clear browsing history from ${rangeLabels[range]}? Older visits stay, and you can undo this right away from the message at the bottom of the window.`
        : 'Clear all browsing history? You can undo this right away from the message at the bottom of the window.')
      : scope === 'cookies'
        ? 'Clearing website information may sign you out of websites. Would you like to continue? Bookmarks, history, settings and your Password Vault are kept. Private tabs are already cleared when they close.'
        : 'Clear history, cookies, site storage and cache? Clearing website information may sign you out of websites. You can undo the history part right away. Bookmarks, settings and your Password Vault are kept.';
    if (!window.confirm(text)) return;
    const res = await fire(api.clearData(scope, range));
    if (res && res.ok) showToast('Browsing data cleared.', 'success', scope === 'history' || scope === 'all' ? { action: 'undo-last', label: 'Undo' } : null);
  }

  function saveHomepageFromModal() {
    const input = $('setting-homepage');
    if (!input) return;
    const value = input.value.trim();
    if (value && !/^https?:\/\//i.test(value)) {
      showToast('Enter a full address starting with http:// or https://', 'warning');
      return;
    }
    saveSetting('homepage', value, 'Homepage saved.');
  }

  // -------------------------------------------------------------------------
  // Event handlers
  // -------------------------------------------------------------------------
  function setStaticIcons() {
    els.newTabButton.innerHTML = icon('plus');
    els.backButton.innerHTML = icon('back');
    els.forwardButton.innerHTML = icon('forward');
    els.homeButton.innerHTML = icon('home');
    els.bookmarksButton.innerHTML = icon('bookmarks');
    els.downloadsButton.innerHTML = icon('download');
    els.openPdfButton.innerHTML = icon('pdf');
    els.torrentsButton.innerHTML = icon('magnet');
    els.privateButton.innerHTML = icon('incognito');
    els.aiButton.innerHTML = `${icon('spark')}<span>AI</span>`;
    els.menuButton.innerHTML = icon('menu');
    els.findIcon.innerHTML = icon('search');
    els.findPrev.innerHTML = icon('chevron-left');
    els.findNext.innerHTML = icon('chevron-right');
    els.findClose.innerHTML = icon('x');
    els.aiClose.innerHTML = icon('x');
    els.aiSend.innerHTML = icon('forward');
    if (els.assistBannerIcon) els.assistBannerIcon.innerHTML = icon('shield');
    if (els.whatHappenedButton) els.whatHappenedButton.innerHTML = icon('help');
    if (els.voiceButton) els.voiceButton.innerHTML = icon('mic');
    document.querySelectorAll('[data-easy-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.easyIcon); });
  }

  function attachEvents() {
    // Tabs
    els.tabs.addEventListener('click', (e) => {
      const editGroup = e.target.closest('[data-edit-group]');
      if (editGroup) {
        e.stopPropagation();
        openTabGroupDialog({ mode: 'edit', groupId: editGroup.dataset.editGroup });
        return;
      }
      const close = e.target.closest('[data-close-tab]');
      if (close) {
        e.stopPropagation();
        fire(api.closeTab(close.dataset.closeTab));
        return;
      }
      const tabEl = e.target.closest('[data-tab-id]');
      if (tabEl) fire(api.activateTab(tabEl.dataset.tabId));
    });
    els.tabs.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const tabEl = e.target.closest('[data-tab-id]');
      if (tabEl) { e.preventDefault(); fire(api.closeTab(tabEl.dataset.tabId)); }
    });
    els.tabs.addEventListener('contextmenu', (e) => {
      const tabEl = e.target.closest('[data-tab-id]');
      if (!tabEl) return;
      e.preventDefault();
      fire(api.showTabMenu(tabEl.dataset.tabId));
    });

    els.newTabButton.addEventListener('click', async () => {
      if (modal) closeModal();
      await fire(api.createTab({ active: true }));
      setTimeout(focusAddress, 40);
    });

    // Tab search box
    if (els.tabSearchButton) els.tabSearchButton.addEventListener('click', openTabSearch);
    if (els.tabSearch) {
      els.tabSearch.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'tab-search-input') { tabSearchQuery = e.target.value; tabSearchIndex = 0; renderTabSearchList(); }
      });
      els.tabSearch.addEventListener('keydown', (e) => {
        if (!tabSearchOpen) return;
        const results = tabSearchResults();
        if (e.key === 'ArrowDown') { e.preventDefault(); tabSearchIndex = results.length ? (tabSearchIndex + 1) % results.length : 0; renderTabSearchList(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); tabSearchIndex = results.length ? (tabSearchIndex - 1 + results.length) % results.length : 0; renderTabSearchList(); }
        else if (e.key === 'Enter') { e.preventDefault(); pickTabSearchResult(); }
        else if (e.key === 'Escape') { e.preventDefault(); closeTabSearch(); }
      });
      els.tabSearch.addEventListener('click', (e) => {
        const item = e.target.closest('[data-tab-search-id]');
        if (!item) return;
        const results = tabSearchResults();
        const idx = results.findIndex((t) => t.id === item.dataset.tabSearchId);
        if (idx >= 0) tabSearchIndex = idx;
        pickTabSearchResult();
      });
    }

    // "Restore last session" bar
    if (els.sessionRestoreBanner) {
      els.sessionRestoreBanner.addEventListener('click', async (e) => {
        const button = e.target.closest('[data-action]');
        if (!button) return;
        const action = button.dataset.action;
        if (action === 'session-dismiss') {
          lastSessionPromptDismissed = true;
          try { await api.sessionDismissLast(); } catch (_) { /* ignore */ }
          renderSessionRestoreBanner();
          syncLayout();
        } else if (action === 'session-restore') {
          let res = null;
          try { res = await api.sessionRestoreLast(); } catch (err) { res = { ok: false, error: err.message }; }
          lastSessionPromptDismissed = true;
          renderSessionRestoreBanner();
          syncLayout();
          if (res && res.ok && res.count) showToast(res.message || `Restored ${res.count} tab${res.count === 1 ? '' : 's'}.`, 'success');
          else if (res && res.message) showToast(res.message, 'info');
          else if (res && res.error) showToast(res.error, 'warning');
        }
      });
    }

    // Navigation buttons
    els.backButton.addEventListener('click', () => fire(api.tabAction('back')));
    els.forwardButton.addEventListener('click', () => fire(api.tabAction('forward')));
    els.reloadButton.addEventListener('click', () => {
      const tab = activeTab();
      fire(api.tabAction(tab && tab.loading ? 'stop' : 'reload'));
    });
    els.homeButton.addEventListener('click', () => fire(api.tabAction('home')));

    // Address bar
    els.addressForm.addEventListener('submit', (e) => {
      e.preventDefault();
      go(els.addressInput.value, false);
    });
    els.addressInput.addEventListener('input', () => { addressDirty = true; });
    els.addressInput.addEventListener('focus', () => {
      if (!addressDirty) requestAnimationFrame(() => els.addressInput.select());
    });
    els.addressInput.addEventListener('blur', () => {
      if (addressDirty) resetAddressFromTab();
    });
    els.addressInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.altKey) {
        e.preventDefault();
        go(els.addressInput.value, true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        resetAddressFromTab();
        els.addressInput.blur();
      }
    });
    els.starButton.addEventListener('click', toggleBookmark);

    // Toolbar
    els.torButton.addEventListener('click', onTorButtonClick);
    els.bookmarksButton.addEventListener('click', () => openModal('bookmarks'));
    els.downloadsButton.addEventListener('click', () => openModal('downloads'));
    els.openPdfButton.addEventListener('click', openPdf);
    els.torrentsButton.addEventListener('click', openTorrents);
    els.privateButton.addEventListener('click', async () => {
      if (modal) closeModal();
      await fire(api.createTab({ private: true, active: true }));
      setTimeout(focusAddress, 40);
    });
    els.aiButton.addEventListener('click', toggleAi);
    els.menuButton.addEventListener('click', () => api.showMenu());
    if (els.whatHappenedButton) els.whatHappenedButton.addEventListener('click', () => openModal('what-happened'));
    if (els.voiceButton) els.voiceButton.addEventListener('click', toggleVoiceListening);
    if (els.voiceStop) els.voiceStop.addEventListener('click', async () => { await fire(api.voiceStop()); voiceListening = false; renderVoiceIndicator(); });

    // Easy Mode navigation bar
    if (els.easyBar) {
      els.easyBar.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-easy-action]');
        if (!btn) return;
        const action = btn.dataset.easyAction;
        if (action === 'back') { if (modal) closeModal(); fire(api.tabAction('back')); }
        else if (action === 'forward') { if (modal) closeModal(); fire(api.tabAction('forward')); }
        else if (action === 'home') { if (modal) closeModal(); fire(api.tabAction('home')); }
        else if (action === 'refresh') { if (modal) closeModal(); const tab = activeTab(); fire(api.tabAction(tab && tab.loading ? 'stop' : 'reload')); }
        else if (action === 'search') { focusAddress(); }
        else if (action === 'bookmarks') openModal('bookmarks');
        else if (action === 'downloads') openModal('downloads');
        else if (action === 'help') openModal('help');
      });
    }
    if (els.experienceBanner) {
      els.experienceBanner.addEventListener('click', async (e) => {
        const accept = e.target.closest('[data-experience-accept]');
        const dismiss = e.target.closest('[data-experience-dismiss]');
        if (accept) {
          const res = await fire(api.experienceAccept(accept.dataset.experienceAccept), 'Could not apply that suggestion.');
          if (res && res.ok && res.message) showToast(res.message, 'success');
        } else if (dismiss) {
          await fire(api.experienceDismiss(dismiss.dataset.experienceDismiss));
        }
      });
    }
    if (els.assistBanner) {
      els.assistBanner.addEventListener('click', async (e) => {
        if (e.target.closest('[data-assist-stop-share]')) await stopAssistSharing();
      });
    }

    // Bookmarks bar
    els.bookmarksBar.addEventListener('click', (e) => {
      const actionEl = e.target.closest('[data-bm-action]');
      if (actionEl) {
        if (actionEl.dataset.bmAction === 'open-import') openModal('import');
        else if (actionEl.dataset.bmAction === 'open-bookmarks') openModal('bookmarks');
        else if (actionEl.dataset.bmAction === 'open-overflow') openBookmarkOverflowMenu(actionEl);
        return;
      }
      const chip = e.target.closest('[data-url]');
      if (chip) {
        if (modal) closeModal();
        fire(api.go(chip.dataset.url, { newTab: Boolean(e.ctrlKey || e.metaKey) }));
      }
    });
    els.bookmarksBar.addEventListener('auxclick', (e) => {
      if (e.button !== 1) return;
      const chip = e.target.closest('[data-url]');
      if (chip) { e.preventDefault(); fire(api.go(chip.dataset.url, { newTab: true })); }
    });

    // Default browser prompt
    if (els.defaultBanner) {
      els.defaultBanner.addEventListener('click', async (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        if (actionEl.dataset.action === 'dismiss-default') {
          defaultPromptDismissed = true;
          renderDefaultBanner();
          syncLayout();
        } else if (actionEl.dataset.action === 'set-default') {
          await setDefaultBrowser();
        }
      });
    }

    // Update prompt bar
    if (els.updateBanner) {
      els.updateBanner.addEventListener('click', async (e) => {
        const actionEl = e.target.closest('[data-action]');
        if (!actionEl) return;
        if (actionEl.dataset.action === 'update-now') await runUpdateNow();
        else if (actionEl.dataset.action === 'update-open-folder') {
          const res = api.updateOpenFolder ? await api.updateOpenFolder() : { ok: false, error: 'Open the updates folder from Settings > Updates.' };
          if (!res || !res.ok) {
            updatePromptError = (res && res.error) || 'Could not open the updates folder.';
            showToast(updatePromptError, 'warning');
            renderUpdateBanner();
          }
        } else if (actionEl.dataset.action === 'dismiss-update-banner') {
          const u = (state && state.updates) || {};
          updatePromptDismissedVersion = u.latestVersion || '';
          updatePromptError = '';
          renderUpdateBanner();
        }
      });
    }

    // Google sign-in bar: open the sign-in page in Chrome or Edge
    if (els.googleSignInBanner) {
      els.googleSignInBanner.addEventListener('click', async (e) => {
        const button = e.target.closest('[data-action="open-google-signin"]');
        if (!button) return;
        let res = null;
        try { res = await api.googleOpenInBrowser(button.dataset.browser); } catch (err) { res = { ok: false, error: err.message }; }
        if (res && res.ok) showToast(`Opened the sign-in page in ${res.name || 'another browser'}.`, 'info');
        else showToast((res && res.error) || 'Could not open the sign-in page in another browser.', 'warning');
      });
    }

    // Website reminder banner
    if (els.reminderBanner) {
      els.reminderBanner.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-reminder-action]');
        if (!btn || !reminderBanner) return;
        const action = btn.dataset.reminderAction;
        if (action === 'close') { reminderBanner = null; renderReminderBanner(); syncLayout(); return; }
        if (action === 'open') { const url = reminderBanner.url; if (url) fire(api.go(url)); return; }
        await reminderAction(reminderBanner.id, action);
      });
    }

    // Find bar
    els.findInput.addEventListener('input', () => startFind(false, true));
    els.findInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        startFind(true, !e.shiftKey);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeFind();
      }
    });
    els.findNext.addEventListener('click', () => startFind(true, true));
    els.findPrev.addEventListener('click', () => startFind(true, false));
    els.findClose.addEventListener('click', closeFind);

    // AI panel
    els.aiClose.addEventListener('click', closeAi);
    els.aiSend.addEventListener('click', () => sendAiMessage());
    els.aiInput.addEventListener('input', () => {
      autoGrowAiInput();
      els.aiSend.disabled = aiBusy || !els.aiInput.value.trim();
    });
    els.aiInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendAiMessage();
      }
    });
    els.aiPanel.querySelectorAll('.ai-suggestions button').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.aiAction === 'scam') openModal('scam-check');
        else sendAiMessage(AI_PRESETS[btn.dataset.aiAction] || btn.textContent);
      });
    });
    if (els.aiSimpleToggle) {
      els.aiSimpleToggle.addEventListener('change', async () => {
        const on = els.aiSimpleToggle.checked;
        await saveSetting('simpleAi', on, on ? 'Simple explanations are on.' : 'Simple explanations are off.');
        renderAiChrome();
      });
    }
    if (els.aiSimplePick) {
      els.aiSimplePick.addEventListener('change', () => {
        const question = els.aiSimplePick.value;
        els.aiSimplePick.value = '';
        if (question) sendAiMessage(question);
      });
    }

    // Modal root: click
    els.modalRoot.addEventListener('click', async (e) => {
      accentPicking = false;
      if (modal && (modal.type === 'passwords' || modal.type === 'forgot')) touchVaultSoon();
      if (e.target === els.modalRoot) {
        const active = activeTab();
        if (active && active.safety) return;
        closeModal();
        return;
      }
      if (e.target.closest('[data-close-modal]')) { closeModal(); return; }

      const reminderBtn = e.target.closest('[data-reminder-action]');
      if (reminderBtn) {
        const remId = reminderBtn.dataset.reminderId || (reminderBanner && reminderBanner.id) || '';
        if (remId) await reminderAction(remId, reminderBtn.dataset.reminderAction);
        return;
      }
      const noteEditBtn = e.target.closest('[data-note-edit]');
      if (noteEditBtn) { editNoteFromModal(noteEditBtn.dataset.noteEdit); return; }
      const noteRemoveBtn = e.target.closest('[data-note-remove]');
      if (noteRemoveBtn) { await removeNoteFromModal(noteRemoveBtn.dataset.noteRemove); return; }
      const noteOpenBtn = e.target.closest('[data-note-open]');
      if (noteOpenBtn) { const url = noteOpenBtn.dataset.noteOpen; closeModal(); fire(api.go(url)); return; }
      const permSetBtn = e.target.closest('[data-perm-set]');
      if (permSetBtn) { await setPermissionFromModal(permSetBtn.dataset.permOrigin, permSetBtn.dataset.permKey, permSetBtn.dataset.permSet); return; }
      const permForgetBtn = e.target.closest('[data-perm-forget]');
      if (permForgetBtn) { await forgetPermissionFromModal(permForgetBtn.dataset.permOrigin, permForgetBtn.dataset.permKey); return; }
      const familyOpenBtn = e.target.closest('[data-family-open]');
      if (familyOpenBtn) { const url = familyOpenBtn.dataset.familyOpen; closeModal(); fire(api.go(url, { newTab: true })); return; }
      const familyRemoveBtn = e.target.closest('[data-family-remove]');
      if (familyRemoveBtn) { await removeFamilyLinkFromModal(Number(familyRemoveBtn.dataset.familyRemove)); return; }
      const lessonToggleBtn = e.target.closest('[data-lesson-toggle]');
      if (lessonToggleBtn) { const id = lessonToggleBtn.dataset.lessonToggle; lessonOpen = lessonOpen === id ? null : id; renderModal(); return; }
      const lessonDoneBtn = e.target.closest('[data-lesson-done]');
      if (lessonDoneBtn) { await toggleLessonDone(lessonDoneBtn.dataset.lessonDone); return; }
      const lessonTryBtn = e.target.closest('[data-lesson-try]');
      if (lessonTryBtn) { await runLessonTry(lessonTryBtn.dataset.lessonTry); return; }

      const groupSwatch = e.target.closest('[data-group-swatch]');
      if (groupSwatch && modal && modal.type === 'tabgroup') {
        modal.color = groupSwatch.dataset.groupSwatch;
        renderModal();
        // Keep keyboard focus on the chosen color after the dialog redraws.
        const again = document.querySelector(`[data-group-swatch="${modal.color}"]`);
        if (again) again.focus();
        return;
      }

      const settingsCatBtn = e.target.closest('[data-settings-cat]');
      if (settingsCatBtn) {
        settingsCategory = settingsCatBtn.dataset.settingsCat || 'all';
        applySettingsFilter();
        return;
      }

      const providerBtn = e.target.closest('[data-quick-provider]');
      if (providerBtn && modal && modal.type === 'quick-setup') {
        const pid = providerBtn.dataset.quickProvider;
        if (pid === 'custom') {
          modal.step = 'custom';
          modal.error = '';
          modal.customName = '';
          modal.customUrl = '';
          renderModal();
          requestAnimationFrame(() => { const el = $('quick-custom-name'); if (el) el.focus(); });
          return;
        }
        const kind = modal.id === 'bank' ? 'bank' : 'email';
        const found = ((quickCatalog && quickCatalog[kind]) || []).find((p) => p.id === pid);
        if (!found) return;
        modal.provider = { id: found.id, name: found.name, url: found.url, checkable: Boolean(found.checkable) };
        modal.step = 'confirm';
        modal.error = '';
        renderModal();
        return;
      }

      const featureOpen = e.target.closest('[data-feature-open]');
      if (featureOpen) {
        // Open an Advanced Mode tool from Settings > Satrine Features. Outside Advanced Mode the
        // advanced core shows a message that says how to turn Advanced Mode on.
        if (window.SatrineAdvanced && typeof window.SatrineAdvanced.openTool === 'function') {
          if (document.body.dataset.mode === 'advanced') closeModal();
          window.SatrineAdvanced.openTool(featureOpen.dataset.featureOpen || 'center');
        }
        return;
      }

      const modeCard = e.target.closest('[data-firstrun-mode]');
      if (modeCard) {
        if (!firstRunDraft) firstRunDraft = freshFirstRunDraft();
        firstRunDraft.experienceMode = modeCard.dataset.firstrunMode;
        if (modal && modal.type === 'first-run') renderModal();
        return;
      }

      const actionEl = e.target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.dataset.action;
        if (action === 'open-import') openModal('import');
        else if (action === 'open-bookmarks') openModal('bookmarks');
        else if (action === 'rescan-import') { importState = freshImportState(); renderModal(); scanImportSources(); }
        else if (action === 'import-selected') await importSelected();
        else if (action === 'import-html') await importHtml();
        else if (action === 'history-clear') await clearData('history', ($('history-clear-range') || {}).value || historyClearRange || 'all');
        else if (action === 'tabgroup-save') await saveTabGroupFromModal();
        else if (action === 'tabgroup-ungroup') await ungroupFromModal();
        else if (action === 'update-check' || action === 'update-download' || action === 'update-install' || action === 'update-open-folder') await runUpdateAction(action);
        else if (action === 'update-now') await runUpdateNow();
        else if (action === 'dismiss-update-banner') {
          const u = (state && state.updates) || {};
          updatePromptDismissedVersion = u.latestVersion || '';
          updatePromptError = '';
          renderUpdateBanner();
        }
        else if (action === 'clear-settings-search') {
          settingsSearch = '';
          const searchInput = document.getElementById('settings-search');
          if (searchInput) { searchInput.value = ''; searchInput.focus(); }
          applySettingsFilter();
        }
        else if (action === 'downloads-clear') {
          const res = await fire(api.downloadAction('clear'));
          if (res && res.ok) showToast('Finished downloads cleared from the list.', 'success');
        } else if (action === 'toggle-tor') await onTorButtonClick();
        else if (action === 'retry-vpn') await onVpnRetryClick();
        else if (action === 'set-default') await setDefaultBrowser();
        else if (action === 'save-homepage') saveHomepageFromModal();
        else if (action === 'restore-default') { restoreDefaultsConfirm = true; renderModal(); focusRestoreDefaultButton('restore-default-confirm'); }
        else if (action === 'restore-default-cancel') { restoreDefaultsConfirm = false; renderModal(); focusRestoreDefaultButton('restore-default'); }
        else if (action === 'restore-default-confirm') await restoreDefaultSettingsFromModal();
        else if (action === 'open-passwords') openModal('passwords');
        else if (action === 'open-help') { closeModal(); openModal('help'); }
        else if (action === 'open-forgot') openModal('forgot');
        else if (action === 'open-rescue') openModal('rescue');
        else if (action === 'open-remember') openModal('remember');
        else if (action === 'open-family') openModal('family-assist');
        else if (action === 'open-downloads') openModal('downloads');
        else if (action === 'help-ai-simple') {
          closeModal();
          openAi();
          if (state && state.settings && state.settings.simpleAi === false) await saveSetting('simpleAi', true, 'Simple explanations are on.');
          if (els.aiSimpleToggle) els.aiSimpleToggle.checked = true;
          if (els.aiSimplePick) els.aiSimplePick.focus();
        }
        else if (action === 'safety-back') { await fire(api.safetyAction('back')); }
        else if (action === 'safety-continue') { await fire(api.safetyAction('continue')); }
        else if (action === 'firstrun-finish') await finishFirstRun(false);
        else if (action === 'firstrun-skip') await finishFirstRun(true);
        else if (action === 'forgot-check') await runForgotAnalyze(forgotInput);
        else if (action === 'forgot-use-current') {
          const tab = activeTab();
          let input = '';
          if (tab && !tab.newTab && /^https?:/i.test(tab.url)) { try { input = new URL(tab.url).hostname.replace(/^www\./i, ''); } catch (_) { input = ''; } }
          await runForgotAnalyze(input);
        }
        else if (action === 'forgot-fill') await fillForgotLogin(actionEl.dataset.forgotHost, actionEl.dataset.forgotUser || '');
        else if (action === 'rescue-restore-closed') await runRescueAction('restore-closed');
        else if (action === 'rescue-restore-session') await runRescueAction('restore-session');
        else if (action === 'rescue-restore-bookmarks') await runRescueAction('restore-bookmarks');
        else if (action === 'rescue-undo-setting') await runRescueAction('undo-setting');
        else if (action === 'rescue-open-folder') await runRescueAction('open-downloads-folder');
        else if (action === 'rescue-reset-zoom') await runRescueAction('reset-zoom');
        else if (action === 'rescue-reload-tabs') await runRescueAction('reload-tabs');
        else if (action === 'rescue-retry-tor') await runRescueAction('retry-tor');
        else if (action === 'rescue-fresh-tab') { await runRescueAction('fresh-tab'); closeModal(); }
        else if (action === 'rescue-refresh') await loadRescueState();
        else if (action === 'rescue-undo-last') { rescueConfirm = ''; await runRescueAction('undo-last'); }
        else if (action === 'rescue-repair-config') await runRescueAction('repair-config');
        else if (action === 'rescue-reset-accessibility') { rescueConfirm = rescueConfirm === 'reset-accessibility' ? '' : 'reset-accessibility'; if (modal && modal.type === 'rescue') modal._scrollTop = modal._scrollTop || 0; renderModal(); }
        else if (action === 'rescue-reset-privacy') { rescueConfirm = rescueConfirm === 'reset-privacy' ? '' : 'reset-privacy'; renderModal(); }
        else if (action === 'rescue-confirm') { const which = actionEl.dataset.confirmAction; rescueConfirm = ''; if (which) await runRescueAction(which); }
        else if (action === 'rescue-confirm-cancel') { rescueConfirm = ''; renderModal(); }
        else if (action === 'open-what-happened') openModal('what-happened');
        else if (action === 'open-reading') openModal('reading-comfort');
        else if (action === 'open-reader') openModal('reader');
        else if (action === 'open-scam-check') openModal('scam-check');
        else if (action === 'open-where-was-i') openModal('where-was-i');
        else if (action === 'open-printable-guides') openModal('printable-guides');
        else if (action === 'open-notes') openModal('notes');
        else if (action === 'open-reminders') openModal('reminders');
        else if (action === 'open-permissions') openModal('permissions');
        else if (action === 'open-privacy') openModal('privacy');
        else if (action === 'open-site-check') openModal('site-check');
        else if (action === 'open-translate') openModal('translate');
        else if (action === 'open-read-aloud') openModal('read-aloud');
        else if (action === 'open-learn') openModal('learn');
        else if (action === 'open-family-connect') openModal('family-connect');
        else if (action === 'note-save') await saveNoteFromModal();
        else if (action === 'note-cancel') cancelNoteEdit();
        else if (action === 'note-link-current') {
          const site = siteOfTab(activeTab());
          if (!site) notesState.error = 'Open a website in a normal tab first. Private tab pages cannot be linked in notes.';
          else { notesState.url = site.url; notesState.pageTitle = site.title; notesState.error = ''; }
          renderModal();
        }
        else if (action === 'note-unlink') { notesState.url = ''; notesState.pageTitle = ''; renderModal(); }
        else if (action === 'note-export') await exportNotesFromModal();
        else if (action === 'reminder-save') await saveReminderFromModal();
        else if (action === 'reminder-use-current') {
          const site = siteOfTab(activeTab());
          if (!site) remindersState.error = 'Open a website in a normal tab first. Private tab pages cannot be linked in reminders.';
          else { remindersState.site = site.host; remindersState.error = ''; }
          renderModal();
        }
        else if (action === 'permissions-clear') await clearPermissionsFromModal();
        else if (action === 'privacy-clean-history') await runPrivacyCleanup('history');
        else if (action === 'privacy-clean-cookies') await runPrivacyCleanup('cookies');
        else if (action === 'privacy-toggle-trackers') await runPrivacyCleanup('trackers');
        else if (action === 'privacy-refresh') { privacyState.loading = true; privacyState.error = ''; renderModal(); await loadPrivacyOverview(); }
        else if (action === 'site-check-again') { siteState.loading = true; siteState.error = ''; renderModal(); await loadSiteCheck(); }
        else if (action === 'translate-start') { if (translateState.busy) return; if (!translateState.confirm && !translateState.result) { translateState.confirm = true; translateState.error = ''; renderModal(); } else await runTranslate(); }
        else if (action === 'translate-confirm') await runTranslate();
        else if (action === 'translate-cancel') { translateState.confirm = false; renderModal(); }
        else if (action === 'translate-toggle-original') { translateState.showOriginal = !translateState.showOriginal; renderModal(); }
        else if (action === 'explain-simpler') await runExplainIt(true);
        else if (action === 'explain-retry') await runExplainIt(explainState.simpler);
        else if (action === 'read-start') startReading();
        else if (action === 'read-pause') pauseReading();
        else if (action === 'read-stop') stopReadingToIdle();
        else if (action === 'learn-enable') { await saveSetting('learnEnabled', true, 'Lessons are back on.'); renderModal(); }
        else if (action === 'family-add') await addFamilyLinkFromModal();
        else if (action === 'family-restore') await restoreFamilyLinks();
        else if (action === 'open-satine-admin') openModal('satine-admin');
        else if (action === 'satine-crawl') await satineStartCrawl();
        else if (action === 'satine-stop') await satineStopCrawl();
        else if (action === 'satine-due') await satineRecrawlDue();
        else if (action === 'satine-refresh') await loadSatineStatus(true);
        else if (action === 'satine-save-config') await satineSaveConfig();
        else if (action === 'satine-test') await runSatineTest();
        else if (action === 'satine-open-results') { const q = String(satineState.testQuery || '').trim(); if (q) { closeModal(); addressDirty = false; api.go(`satine://search/?q=${encodeURIComponent(q)}`, { newTab: true }).catch(() => {}); } }
        else if (action === 'satine-suggest') { satineState.testQuery = actionEl.dataset.q || ''; satineState.suggestions = []; await runSatineTest(); }
        else if (action === 'satine-recrawl-page') await satinePageAction('recrawl', actionEl.dataset.url);
        else if (action === 'satine-remove-page') await satinePageAction('remove', actionEl.dataset.url);
        else if (action === 'satine-clear-index') await satineClearIndex();
        else if (action === 'open-quick-shortcuts') openModal('quick-shortcuts');
        else if (action === 'quick-setup') openModal('quick-setup', { id: actionEl.dataset.quickId, returnTo: (modal && modal.type === 'quick-shortcuts') ? 'quick-shortcuts' : '' });
        else if (action === 'quick-setup-cancel') { stopQuickPoll(); if (modal && modal.returnTo === 'quick-shortcuts') openModal('quick-shortcuts'); else closeModal(); }
        else if (action === 'quick-choose-back') { if (modal) { modal.step = 'choose'; modal.provider = null; modal.error = ''; stopQuickPoll(); renderModal(); } }
        else if (action === 'quick-open-signin') await quickOpenSignInFromModal();
        else if (action === 'quick-confirm-signin') await finishQuickSignIn('you');
        else if (action === 'quick-custom-continue') quickCustomContinue();
        else if (action === 'quick-done') { if (modal && modal.returnTo === 'quick-shortcuts') openModal('quick-shortcuts'); else closeModal(); }
        else if (action === 'quick-save') await saveQuickFromModal();
        else if (action === 'quick-edit') startQuickEdit(actionEl.dataset.quickKind, actionEl.dataset.quickId);
        else if (action === 'quick-edit-cancel') { quickState.editing = null; quickState.error = ''; quickState.name = ''; quickState.url = ''; renderModal(); }
        else if (action === 'quick-remove') await removeQuickCustom(actionEl.dataset.quickId);
        else if (action === 'quick-move') await moveQuickCustom(actionEl.dataset.quickId, actionEl.dataset.dir);
        else if (action === 'quick-hide') { const cur = Array.isArray((state.settings || {}).quickHidden) ? state.settings.quickHidden : []; await saveSetting('quickHidden', [...new Set([...cur, actionEl.dataset.quickId])], 'Shortcut hidden.'); if (modal && modal.type === 'quick-shortcuts') renderModal(); }
        else if (action === 'quick-show') { const cur = Array.isArray((state.settings || {}).quickHidden) ? state.settings.quickHidden : []; await saveSetting('quickHidden', cur.filter((x) => x !== actionEl.dataset.quickId), 'Shortcut shown again.'); if (modal && modal.type === 'quick-shortcuts') renderModal(); }
        else if (action === 'quick-reset') await resetQuickBuiltin(actionEl.dataset.quickId);
        else if (action === 'quick-reset-all') await resetAllQuick();
        else if (action === 'quick-remove-provider') await removeQuickProvider(actionEl.dataset.quickId);
        else if (action === 'open-history') openModal('history');
        else if (action === 'what-ai-explain') askAiWithPrompt('What just happened?');
        else if (action === 'where-ai-explain') {
          const q = whereState.query ? `I was looking for “${whereState.query}”.` : 'Where was I?';
          askAiWithPrompt(q);
        }
        else if (action === 'reading-theme-light') await saveSetting('theme', 'light', 'Satrine Light theme is on.');
        else if (action === 'reading-theme-dark') { if (state && state.settings && state.settings.theme === 'light') await saveSetting('theme', 'space', 'Dark theme is on.'); }
        else if (action === 'reading-zoom-in') await fire(api.zoom('in'));
        else if (action === 'reading-zoom-out') await fire(api.zoom('out'));
        else if (action === 'reading-zoom-reset') await fire(api.zoom('reset'));
        else if (action === 'scam-use-selection') {
          const sel = await fire(api.pageSelection());
          if (sel && sel.ok && sel.text) { scamState = { input: sel.text.slice(0, 12000), result: null, error: '', busy: false, aiConfirm: false, aiPrompt: '' }; renderModal(); showToast('Selected text was added. Choose Check for scam signs.', 'info'); }
          else showToast('Select some text on a web page first, then try again. You can also paste the message here.', 'warning');
        }
        else if (action === 'scam-check') await runScamCheck();
        else if (action === 'scam-clear') { scamState = { input: '', result: null, error: '', busy: false, aiConfirm: false, aiPrompt: '' }; renderModal(); }
        else if (action === 'scam-ask-ai') await askScamAi();
        else if (action === 'scam-ai-cancel') { scamState.aiConfirm = false; renderModal(); }
        else if (action === 'scam-ai-send') {
          const prompt = scamState.aiPrompt;
          scamState.aiConfirm = false;
          if (prompt) askAiWithPrompt(prompt);
        }
        else if (action === 'where-search') await runWhereSearch();
        else if (action === 'print-guides-pdf') await exportGuidesPdf();
        else if (action === 'print-jump') {
          const target = actionEl.dataset.printTarget || '';
          const guide = target ? document.getElementById(target) : null;
          if (guide) guide.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        else if (action === 'reader-smaller') { readerState.scale = Math.max(0.8, Math.round((readerState.scale - 0.1) * 10) / 10); renderModal(); }
        else if (action === 'reader-larger') { readerState.scale = Math.min(1.8, Math.round((readerState.scale + 0.1) * 10) / 10); renderModal(); }
        else if (action === 'reader-reset') { readerState.scale = 1; renderModal(); }
        else if (action === 'reader-ask-ai') {
          const title = readerState.title || 'this article';
          const excerpt = (readerState.blocks || []).slice(0, 12).map((b) => b.text).join(' ').slice(0, 1500);
          askAiWithPrompt(`Summarize this article in simple words and list its key points. Title: ${title}. Text: ${excerpt}`);
        }
        else if (action === 'vault-breach-start') { vaultBreachConfirm = true; vaultBreach = null; renderModal(); }
        else if (action === 'vault-breach-cancel') { vaultBreachConfirm = false; renderModal(); }
        else if (action === 'vault-breach-run') await runVaultBreachCheck();
        else if (action === 'bookmark-edit') { bookmarkEditId = actionEl.dataset.bookmarkId || null; renderModal(); }
        else if (action === 'bookmark-edit-cancel') { bookmarkEditId = null; renderModal(); }
        else if (action === 'bookmark-edit-save') await saveBookmarkEdit(actionEl.dataset.bookmarkId || bookmarkEditId);
        else if (action === 'bookmark-toggle-home') {
          const id = actionEl.dataset.bookmarkId;
          const bm = state.bookmarks.find((b) => b.id === id);
          if (bm) {
            const res = await fire(api.updateBookmark({ id, onHome: !bm.onHome }), 'Could not update that favorite.');
            if (res && res.ok) showToast(bm.onHome ? 'Favorite removed from your homepage.' : 'Favorite added to your homepage.', 'success');
          }
        }
        else if (action === 'save-weather-city') {
          const input = $('setting-weatherCity');
          const city = input ? input.value.trim() : '';
          const res = await fire(api.setWeatherCity(city), 'Could not save the weather city.');
          if (res && res.ok) {
            const w = res.weather || {};
            if (!city) showToast('Weather city cleared. The dashboard will ask for a city.', 'success');
            else if (w.error) showToast(w.error, 'warning');
            else showToast(`Weather city saved: ${w.city || city}.`, 'success');
          } else showToast((res && res.error) || 'Could not save the weather city.', 'error');
        }
        else if (action === 'remember-refresh') await loadRememberState();
        else if (action === 'remember-clear-all') {
          const ok = window.confirm('Clear all cookies and site data for normal tabs? This will sign you out of websites. Bookmarks, history, settings and your Password Vault are kept.');
          if (ok) await runRememberAction({ action: 'clear-all' }, 'All cookies and site data cleared.');
        }
        else if (action === 'assist-create') await createAssistInviteFromModal();
        else if (action === 'assist-start-share') await startAssistSharingFromModal();
        else if (action === 'assist-stop-share') await stopAssistSharing();
        else if (action === 'assist-revoke') await revokeAssistAccessFromModal();
        else if (action === 'assist-copy-code') {
          const invite = assistInfo && assistInfo.invite;
          if (invite) {
            const ok = await copyPlainText(invite.code);
            showToast(ok ? 'Invite code copied.' : 'Could not copy the code. Select the code and copy it by hand.', ok ? 'success' : 'error');
          }
        }
        else if (action === 'vault-hello-enable') await enableVaultHelloFromModal();
        else if (action === 'vault-hello-disable') await disableVaultHelloFromModal();
        else if (action === 'vault-unlock-hello') await unlockVaultWithHelloFromModal();
        else if (action === 'vault-export') await exportVaultFromModal();
        else if (action === 'vault-import-file') await importVaultFileFromModal();
        else if (action === 'vault-backup-open') { vaultManage = 'backup'; vaultError = ''; resetVaultBackupDraft(); renderModal(); }
        else if (action === 'vault-backup-restore-open') { vaultManage = 'restore'; vaultError = ''; resetVaultBackupDraft(); renderModal(); }
        else if (action === 'vault-backup-cancel') { vaultManage = null; vaultError = ''; resetVaultBackupDraft(); renderModal(); }
        else if (action === 'vault-backup-save') await backupVaultFromModal();
        else if (action === 'vault-backup-restore-run') await restoreVaultBackupFromModal();
        else if (action === 'vault-clear-filters') { vaultSearch = ''; vaultCategory = 'All'; vaultWarnFilter = ''; renderModal(); }
        else if (action === 'open-themes') openModal('themes');
        else if (action === 'open-settings') openModal('settings');
        else if (action === 'open-vault-backup') { vaultManage = null; vaultError = ''; openModal('passwords'); }
        else if (action === 'backup-create') await runSatrineBackupAction('create');
        else if (action === 'backup-restore') await runSatrineBackupAction('restore');
        else if (action === 'open-welcome') { closeModal(); await api.openWelcome(); }
        else if (action === 'theme-accent-reset') await saveSetting('themeAccent', '', 'Using the theme accent color.');
        else if (action === 'theme-upload-bg') await uploadThemeBackgroundFromModal();
        else if (action === 'theme-remove-bg') await removeThemeBackgroundFromModal();
        else if (action === 'add-bookmark') await addBookmarkFromModal();
        else if (action === 'pw-generate') {
          const passEl = $('pw-pass');
          if (passEl) { passEl.value = generatePassword(); if (!vaultEditingId) vaultDraft.pass = passEl.value; passEl.focus(); passwordFormChanged({ immediate: true }); }
        } else if (action === 'pw-save') await savePasswordFromModal();
        else if (action === 'pw-cancel-edit') { vaultEditingId = null; resetVaultDraft(); renderModal(); }
        else if (action === 'vault-setup') await setupVaultFromModal();
        else if (action === 'vault-unlock') await unlockVaultFromModal();
        else if (action === 'vault-forgot') { vaultResetConfirm = true; vaultError = ''; renderModal(); }
        else if (action === 'vault-forgot-cancel') { vaultResetConfirm = false; vaultError = ''; renderModal(); }
        else if (action === 'vault-reset') await resetVaultLockFromModal();
        else if (action === 'vault-lock') await lockVaultFromModal();
        else if (action === 'vault-totp-confirm') await confirmVaultTotpFromModal();
        else if (action === 'vault-totp-skip') await skipVaultTotpFromModal();
        else if (action === 'vault-totp-cancel') await cancelVaultTotpFromModal();
        else if (action === 'vault-totp-begin') await beginVaultTotpFromModal();
        else if (action === 'vault-totp-disable-start') { vaultManage = 'disableTotp'; vaultError = ''; renderModal(); }
        else if (action === 'vault-totp-disable-confirm') await disableVaultTotpFromModal();
        else if (action === 'vault-totp-disable-cancel') { vaultManage = null; vaultError = ''; renderModal(); }
        else if (action === 'vault-import-open') await openVaultImport();
        else if (action === 'vault-import-run') await runVaultImport();
        else if (action === 'vault-import-back') { vaultImport = null; renderModal(); }
        else if (action === 'add-extension') await addExtensionFromSettings();
        else if (action === 'choose-download-dir' || action === 'choose-torrent-dir') {
          const target = action === 'choose-torrent-dir' ? 'torrent' : 'download';
          const res = await fire(api.chooseFolder(target));
          if (res && res.ok === false && !res.canceled) showToast(res.error || 'Could not change the folder.', 'error');
        }
        return;
      }

      const swatchEl = e.target.closest('[data-theme-swatch]');
      if (swatchEl) {
        await saveThemeAccent(swatchEl.dataset.themeSwatch, true);
        return;
      }

      const themeEl = e.target.closest('[data-theme-pick]');
      if (themeEl) {
        const picked = THEMES.find((t) => t.id === themeEl.dataset.themePick);
        if (picked) await saveSetting('theme', picked.id, `Theme changed to ${picked.name}.`);
        return;
      }

      const readingSizeEl = e.target.closest('[data-reading-size]');
      if (readingSizeEl) {
        await saveSetting('textSize', readingSizeEl.dataset.readingSize);
        return;
      }
      const bmMoveEl = e.target.closest('[data-bookmark-move]');
      if (bmMoveEl) {
        const res = await fire(api.moveBookmark(bmMoveEl.dataset.bookmarkMove, bmMoveEl.dataset.direction), 'Could not move that favorite.');
        if (res && !res.ok && res.error) showToast(res.error, 'warning');
        return;
      }
      const dlFilterEl = e.target.closest('[data-download-filter]');
      if (dlFilterEl) {
        downloadsFilter = dlFilterEl.dataset.downloadFilter || 'All';
        if (modal) modal._scrollTop = 0;
        renderModal();
        return;
      }
      const dlRetry = e.target.closest('[data-download-retry]');
      if (dlRetry) {
        const res = await fire(api.downloadAction('retry', dlRetry.dataset.downloadRetry), 'Could not try that download again.');
        if (res && res.ok) showToast('Trying the download again. Open Downloads to see the result.', 'info');
        else showToast((res && res.error) || 'Could not try that download again.', 'error');
        return;
      }
      const dlRemove = e.target.closest('[data-download-remove]');
      if (dlRemove) {
        await fire(api.downloadAction('remove', dlRemove.dataset.downloadRemove));
        return;
      }
      const activityEl = e.target.closest('[data-activity-action]');
      if (activityEl) {
        await runActivityAction(activityEl.dataset.activityAction);
        return;
      }

      const openEl = e.target.closest('[data-open-url]');
      if (openEl) {
        const url = openEl.dataset.openUrl;
        const newTab = openEl.dataset.newTab === '1';
        closeModal();
        addressDirty = false;
        let res = null;
        try { res = await api.go(url, { newTab }); } catch (err) { res = { ok: false, error: err.message }; }
        if (res && !res.ok && !res.blocked) showToast(res.error || 'Could not open that page.', 'error');
        return;
      }

      const removeBookmarkEl = e.target.closest('[data-remove-bookmark]');
      if (removeBookmarkEl) {
        if (state.settings && state.settings.confirmActions !== false) {
          const bm = (state.bookmarks || []).find((b) => b.id === removeBookmarkEl.dataset.removeBookmark);
          if (!window.confirm(`Remove the favorite "${(bm && (bm.title || bm.url)) || 'this website'}"? You can undo this from the message at the bottom.`)) return;
        }
        fire(api.removeBookmark(removeBookmarkEl.dataset.removeBookmark));
        return;
      }
      const removeHistoryEl = e.target.closest('[data-remove-history]');
      if (removeHistoryEl) {
        fire(api.removeHistory(removeHistoryEl.dataset.removeHistory));
        return;
      }
      const dlOpen = e.target.closest('[data-download-open]');
      if (dlOpen) {
        const res = await fire(api.downloadAction('open', dlOpen.dataset.downloadOpen), 'Could not open that file.');
        if (res && !res.ok) showToast(res.error || 'Could not open that file.', 'error');
        else if (res && res.tabId) closeModal();
        return;
      }
      const dlShow = e.target.closest('[data-download-show]');
      if (dlShow) { fire(api.downloadAction('show', dlShow.dataset.downloadShow)); return; }

      const pwReveal = e.target.closest('[data-pw-reveal]');
      if (pwReveal) {
        const id = pwReveal.dataset.pwReveal;
        if (vaultRevealed.has(id)) vaultRevealed.delete(id);
        else vaultRevealed.add(id);
        renderModal();
        return;
      }
      const pwCopy = e.target.closest('[data-pw-copy]');
      if (pwCopy) {
        const entry = (vaultEntries || []).find((item) => item.id === pwCopy.dataset.pwCopy);
        if (entry) {
          const res = await fire(api.copyText(entry.password));
          showToast(res && res.ok ? 'Password copied.' : (res && res.error) || 'Could not copy the password.', res && res.ok ? 'success' : 'error');
        }
        return;
      }
      const pwCopyTotp = e.target.closest('[data-pw-copy-totp]');
      if (pwCopyTotp) {
        const id = pwCopyTotp.dataset.pwCopyTotp;
        let res = null;
        try { res = await api.vaultTotpCode(id); } catch (_) { res = null; }
        if (!res || !res.ok) { showToast((res && res.error) || 'Could not make a one-time code.', 'error'); return; }
        vaultTotpCodes[id] = { code: res.code, secondsRemaining: res.secondsRemaining || 0, period: res.period || 30 };
        paintVaultTotpCodes();
        const copied = await fire(api.copyText(res.code));
        showToast(copied && copied.ok ? 'One-time code copied. It clears from the clipboard automatically.' : (copied && copied.error) || 'Could not copy the one-time code.', copied && copied.ok ? 'success' : 'error');
        return;
      }
      const pwEdit = e.target.closest('[data-pw-edit]');
      if (pwEdit) { vaultEditingId = pwEdit.dataset.pwEdit; resetVaultDraft(); renderModal(); return; }
      const pwRemove = e.target.closest('[data-pw-remove]');
      if (pwRemove) {
        const entry = (vaultEntries || []).find((item) => item.id === pwRemove.dataset.pwRemove);
        if (state.settings && state.settings.confirmActions !== false && !window.confirm(`Delete the saved login for ${entry ? (entry.title || entry.host || entry.username) : 'this website'}? This cannot be undone.`)) return;
        const res = await fire(api.vaultRemove(pwRemove.dataset.pwRemove));
        if (res && res.ok) showToast('Saved login deleted.', 'success');
        else showToast((res && res.error) || 'Could not delete the saved login.', 'error');
        await loadVaultStatus();
        return;
      }
      const extRemove = e.target.closest('[data-ext-remove]');
      if (extRemove) { await removeExtensionFromSettings(extRemove.dataset.extRemove); return; }

      const remClear = e.target.closest('[data-remember-clear]');
      if (remClear) {
        const domain = remClear.dataset.rememberClear;
        const ok = window.confirm(`Clear cookies and site data for ${domain}? This will sign you out of ${domain}. You may need to sign in again.`);
        if (ok) await runRememberAction({ action: 'clear-site', domain }, `Cleared cookies for ${domain}.`);
        return;
      }

      const clearEl = e.target.closest('[data-clear]');
      if (clearEl) { await clearData(clearEl.dataset.clear); return; }
    });

    // Modal root: change
    els.modalRoot.addEventListener('change', async (e) => {
      const t = e.target;
      if (modal && modal.type === 'passwords') syncVaultDraftField(t);
      if (t.id === 'sa-auto' && modal && modal.type === 'satine-admin') {
        let res = null;
        try { res = await api.satineSetConfig({ autoRecrawl: Boolean(t.checked) }); } catch (err) { res = { ok: false, error: err.message }; }
        if (modal && modal.type === 'satine-admin') {
          if (res && res.ok) { satineState.error = ''; satineState.message = t.checked ? 'Automatic recrawl is on.' : 'Automatic recrawl is off.'; }
          else { satineState.message = ''; satineState.error = (res && res.error) || 'The setting could not be saved.'; }
          await loadSatineStatus(false);
        }
        return;
      }
      if (t.id === 'history-clear-range') {
        historyClearRange = ['all', 'hour', 'day', 'week', 'month'].includes(t.value) ? t.value : 'all';
        return;
      }
      if (t.id === 'bm-add-home' && modal && modal.type === 'bookmarks' && modal.addDraft) {
        modal.addDraft.onHome = t.checked;
        return;
      }
      if (t.matches('[data-import-source]')) {
        if (importState.busy) { renderModal(); return; }
        if (t.checked) importState.selected.add(t.dataset.importSource);
        else importState.selected.delete(t.dataset.importSource);
        renderModal();
        return;
      }
      if (t.id === 'import-all' && t.matches('[data-import-all]')) {
        if (importState.busy) { renderModal(); return; }
        if (t.checked) {
          importState.selected = new Set(importState.sources.filter((s) => importSourceHasData(s) && !s.error).map((s) => s.id));
        } else {
          importState.selected.clear();
        }
        renderModal();
        return;
      }
      if (t.matches('[data-import-option]')) {
        if (importState.busy) { renderModal(); return; }
        if (t.dataset.importOption === 'settings') importState.includeSettings = t.checked;
        else if (t.dataset.importOption === 'passwords') importState.includePasswords = t.checked;
        renderModal();
        return;
      }
      if (t.matches('[data-vault-import-source]')) {
        if (!vaultImport) return;
        if (t.checked) vaultImport.selected.add(t.dataset.vaultImportSource);
        else vaultImport.selected.delete(t.dataset.vaultImportSource);
        renderModal();
        return;
      }
      if (t.matches('[data-vault-import-all]')) {
        if (!vaultImport) return;
        if (t.checked) vaultImport.selected = new Set((vaultImport.sources || []).filter((s) => !s.error && (s.passwords || 0) > 0).map((s) => s.id));
        else vaultImport.selected = new Set();
        renderModal();
        return;
      }
      if (t.matches('[data-firstrun-field]')) {
        if (firstRunDraft) firstRunDraft[t.dataset.firstrunField] = t.value;
        renderModal();
        return;
      }
      if (t.matches('[data-firstrun-toggle]')) {
        if (firstRunDraft) firstRunDraft[t.dataset.firstrunToggle] = t.checked;
        return;
      }
      if (t.matches('[data-vault-category]')) {
        vaultCategory = t.value;
        if (modal) modal._scrollTop = 0;
        renderModal();
        return;
      }
      if (t.matches('[data-vault-warn]')) {
        vaultWarnFilter = t.value;
        if (modal) modal._scrollTop = 0;
        renderModal();
        return;
      }
      if (t.matches('[data-assist-draft-perm]')) {
        assistDraft.permissions[t.dataset.assistDraftPerm] = t.checked;
        return;
      }
      if (t.matches('[data-assist-perm]')) {
        await updateAssistPermissionsFromCheckbox();
        return;
      }
      if (t.matches('[data-remember-trust]')) {
        await runRememberAction({ action: 'toggle-trust', domain: t.dataset.rememberTrust, trusted: t.checked });
        return;
      }
      if (t.matches('[data-theme-accent-picker]')) {
        await saveThemeAccent(t.value, true);
        return;
      }
      if (t.matches('[data-theme-accent-hex]')) {
        await saveThemeAccent(t.value, true);
        return;
      }
      if (t.matches('[data-dashboard-card]')) {
        const key = t.dataset.dashboardCard;
        const next = { clock: true, weather: true, favorites: true, recent: true, downloads: true, shortcuts: true, ...(state.settings.dashboard || {}) };
        next[key] = t.checked;
        await saveSetting('dashboard', next, t.checked ? 'Dashboard card shown.' : 'Dashboard card hidden.');
        return;
      }
      if (t.matches('[data-translate-lang]')) {
        // A new target language makes an old translation stale; the next one asks for consent again.
        translateState.lang = t.value; translateState.result = ''; translateState.showOriginal = false; translateState.confirm = false; translateState.error = '';
        renderModal();
        return;
      }
      if (t.matches('[data-read-voice]')) { readState.voice = t.value; return; }
      if (t.matches('[data-read-rate]')) { readState.rate = Number(t.value) || 1; saveSetting('ttsRate', readState.rate); return; }
      if (t.matches('[data-family-kind]')) { familyState.kind = t.value; return; }
      if (t.matches('[data-setting]')) {
        const key = t.dataset.setting;
        const value = t.type === 'checkbox' ? t.checked : t.value;
        if (key === 'rememberMe' && value === false) {
          const ok = window.confirm('Turn off Remember Me? When Satrine restarts, session cookies for websites you have not marked as trusted will be removed. Websites may sign you out. Persistent cookies and trusted websites are kept.');
          if (!ok) { renderModal(); return; }
        }
        if (key === 'blockAds') {
          await saveSetting(key, value, value ? 'Ad blocking is on. Open web pages reloaded.' : 'Ad blocking is off. Open web pages reloaded.');
          return;
        }
        if (key === 'searchEngine') {
          const picked = searchEngineList().find((engine) => engine.id === value);
          const res = await saveSetting(key, value, `Search engine set to ${picked ? picked.name : 'Satine'}.`);
          if (res && res.ok) renderModal();
          return;
        }
        const res = await saveSetting(key, value);
        // On a refused value, redraw so the control shows the saved setting again.
        if ((!res || res.ok === false) && modal) renderModal();
        if (key === 'rememberMe' && modal && modal.type === 'remember') loadRememberState();
        return;
      }
      if (t.matches('[data-setting-text]')) {
        const key = t.dataset.settingText;
        const value = t.value.trim();
        if (key === 'homepage' && value && !/^https?:\/\//i.test(value)) {
          showToast('Enter a full address starting with http:// or https://', 'warning');
          return;
        }
        if (key === 'customSearchUrl' && value && !/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/.*%s/i.test(value)) {
          showToast('Enter an https search address with %s where the search words go, for example https://example.com/search?q=%s', 'warning');
          return;
        }
        const res = await saveSetting(key, value, key === 'homepage' ? 'Homepage saved.' : key === 'customSearchName' ? 'Custom search name saved.' : key === 'customSearchUrl' ? (value ? 'Custom search address saved. Pick Custom search above.' : 'Custom search address cleared.') : '');
        if ((!res || res.ok === false) && modal) renderModal();
      }
    });

    // Modal root: input and keyboard
    els.modalRoot.addEventListener('input', (e) => {
      if (modal && (modal.type === 'passwords' || modal.type === 'forgot')) touchVaultSoon();
      if (modal && modal.type === 'passwords') syncVaultDraftField(e.target);
      if (modal && modal.type === 'passwords' && e.target.id === 'pw-pass') passwordFormChanged();
      if (modal && modal.type === 'bookmarks' && modal.addDraft) {
        if (e.target.id === 'bm-add-url') modal.addDraft.url = e.target.value;
        else if (e.target.id === 'bm-add-title') modal.addDraft.title = e.target.value;
        else if (e.target.id === 'bm-add-folder') modal.addDraft.folder = e.target.value;
        else if (e.target.id === 'bm-add-icon') modal.addDraft.icon = e.target.value;
      }
      if (e.target.id === 'settings-search') {
        settingsSearch = e.target.value;
        applySettingsFilter();
      }
      if (e.target.id === 'scam-input') scamState.input = e.target.value;
      if (e.target.id === 'where-query') whereState.query = e.target.value;
      if (e.target.id === 'modal-search' && modal) {
        modal.query = e.target.value;
        modal._scrollTop = 0;
        renderModal();
      }
      if (e.target.id === 'vault-search' && modal) {
        vaultSearch = e.target.value;
        modal._scrollTop = 0;
        renderModal();
      }
      if (e.target.id === 'tabgroup-name' && modal && modal.type === 'tabgroup') modal.name = e.target.value;
      if (e.target.id === 'forgot-site') forgotInput = e.target.value;
      if (e.target.id === 'assist-name') assistDraft.helperName = e.target.value;
      if (e.target.id === 'note-title') notesState.title = e.target.value;
      if (e.target.id === 'note-body') notesState.body = e.target.value;
      if (e.target.id === 'note-search') { notesState.query = e.target.value; renderModal(); }
      if (e.target.id === 'reminder-text') remindersState.text = e.target.value;
      if (e.target.id === 'reminder-site') remindersState.site = e.target.value;
      if (e.target.id === 'reminder-when') remindersState.when = e.target.value;
      if (e.target.id === 'family-name') familyState.name = e.target.value;
      if (e.target.id === 'family-url') familyState.url = e.target.value;
      if (e.target.id === 'sa-seeds') satineState.seedText = e.target.value;
      if (e.target.id && e.target.id.indexOf('sa-cfg-') === 0) {
        if (!satineState.cfgDraft) satineState.cfgDraft = {};
        satineState.cfgDraft[e.target.id.slice(7)] = e.target.value;
      }
      if (e.target.id === 'sa-test-q') {
        satineState.testQuery = e.target.value;
        satineState.testResult = null;
        const typed = e.target.value;
        if (typed.trim().length >= 2) {
          api.satineSuggest(typed).then((r) => {
            if (modal && modal.type === 'satine-admin' && satineState.testQuery === typed && !satineState.testBusy) {
              satineState.suggestions = (r && r.suggestions) || [];
              renderModal();
            }
          }).catch(() => {});
        } else satineState.suggestions = [];
      }
      if (e.target.id === 'qs-name') quickState.name = e.target.value;
      if (e.target.id === 'qs-url') quickState.url = e.target.value;
      if (e.target.id === 'quick-filter' && modal && modal.type === 'quick-setup') { modal.filter = e.target.value; filterQuickProviders(e.target.value); }
      if (e.target.id === 'quick-custom-name' && modal && modal.type === 'quick-setup') modal.customName = e.target.value;
      if (e.target.id === 'quick-custom-url' && modal && modal.type === 'quick-setup') modal.customUrl = e.target.value;
      if (e.target.matches('[data-theme-accent-picker]')) {
        const hex = normalizeAccent(e.target.value);
        const hexInput = els.modalRoot.querySelector('[data-theme-accent-hex]');
        if (hex && hexInput) hexInput.value = hex;
        if (hex) {
          applyAccentPreview(hex);
          queueLiveAccentSave(hex);
        }
      }
      if (e.target.matches('[data-theme-accent-hex]')) {
        const raw = String(e.target.value || '').trim().replace(/^#/, '');
        if (raw.length === 6) {
          const hex = normalizeAccent(raw);
          applyAccentPreview(hex);
          const picker = els.modalRoot.querySelector('[data-theme-accent-picker]');
          if (hex && picker) picker.value = hex;
        }
      }
    });
    els.modalRoot.addEventListener('keydown', (e) => {
      if (modal && (modal.type === 'passwords' || modal.type === 'forgot')) touchVaultSoon();
      if (e.target.id === 'setting-weatherCity' && e.key === 'Enter') {
        e.preventDefault();
        const btn = els.modalRoot.querySelector('[data-action="save-weather-city"]');
        if (btn) btn.click();
      } else if (e.target.id === 'setting-homepage' && e.key === 'Enter') {
        e.preventDefault();
        saveHomepageFromModal();
      } else if (e.target.matches('[data-theme-accent-hex]') && e.key === 'Enter') {
        e.preventDefault();
        saveThemeAccent(e.target.value, true);
      } else if (['bm-add-url', 'bm-add-title', 'bm-add-folder', 'bm-add-icon'].includes(e.target.id) && e.key === 'Enter') {
        e.preventDefault();
        addBookmarkFromModal();
      } else if (e.target.closest('[data-bookmark-edit-form]') && e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') {
        e.preventDefault();
        const form = e.target.closest('[data-bookmark-edit-form]');
        saveBookmarkEdit(form ? form.dataset.bookmarkEditForm : '');
      } else if (e.target.id === 'where-query' && e.key === 'Enter') {
        e.preventDefault();
        runWhereSearch();
      } else if (e.target.id === 'scam-input' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        runScamCheck();
      } else if (e.target.id === 'forgot-site' && e.key === 'Enter') {
        e.preventDefault();
        runForgotAnalyze(forgotInput);
      } else if (e.target.id === 'vault-hello-pass' && e.key === 'Enter') {
        e.preventDefault();
        enableVaultHelloFromModal();
      } else if (e.target.id === 'assist-name' && e.key === 'Enter') {
        e.preventDefault();
        createAssistInviteFromModal();
      } else if (e.target.id === 'tabgroup-name' && e.key === 'Enter') {
        e.preventDefault();
        saveTabGroupFromModal();
      }
    });

    // Keep keyboard focus inside an open dialog, even when focus started outside it.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || els.modalRoot.hidden) return;
      const focusable = [...els.modalRoot.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((el) => el.offsetParent !== null);
      if (!focusable.length) {
        const card = els.modalRoot.querySelector('.modal-card');
        if (card) { e.preventDefault(); try { card.focus({ preventScroll: true }); } catch (_) { /* ignore */ } }
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement;
      const currentIndex = focusable.indexOf(current);
      if (!els.modalRoot.contains(current) || currentIndex === -1) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && currentIndex === 0) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && currentIndex === focusable.length - 1) {
        e.preventDefault();
        first.focus();
      }
    }, true);

    // Global keys inside the browser UI
    document.addEventListener('keydown', (e) => {
      const active = activeTab();
      if (e.key === 'F1') {
        e.preventDefault();
        if (active && active.safety) return;
        if (modal) closeModal();
        openModal('help');
        return;
      }
      if (e.key !== 'Escape') return;
      if (active && active.safety) { e.preventDefault(); fire(api.safetyAction('back')); }
      else if (modal) { e.preventDefault(); closeModal(); }
      else if (find.open) { e.preventDefault(); closeFind(); }
    });

    window.addEventListener('resize', () => { syncLayout(); layoutBookmarkOverflow(); });
    try {
      window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
        if (state && state.settings && state.settings.theme === 'system') applyThemeChrome();
      });
    } catch (_) { /* matchMedia is always present in Electron */ }
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => syncLayout()).observe(els.pageSlot);
      if (els.bookmarksBar) new ResizeObserver(() => layoutBookmarkOverflow()).observe(els.bookmarksBar);
    }
  }

  function onCommand(payload) {
    if (!payload || !payload.command) return;
    if (window.SatrineAdvanced && window.SatrineAdvanced.onCommand && window.SatrineAdvanced.onCommand(payload)) return;
    const command = payload.command;
    if (command === 'tab-new-group') {
      if (payload.tabId && state.tabs.some((t) => t.id === payload.tabId)) openTabGroupDialog({ mode: 'new', tabId: payload.tabId });
      return;
    }
    if (command === 'focus-address') focusAddress();
    else if (command === 'focus-tab-search') openTabSearch();
    else if (command === 'vertical-tabs-changed') applyThemeChrome();
    else if (command === 'find') openFind();
    else if (command === 'open-history') openModal('history');
    else if (command === 'open-bookmarks') openModal('bookmarks');
    else if (command === 'open-bookmark-url') { if (payload.url) { if (modal) closeModal(); fire(api.go(payload.url, { newTab: Boolean(payload.newTab) })); } }
    else if (command === 'open-downloads') openModal('downloads');
    else if (command === 'open-pdf') openPdf();
    else if (command === 'open-torrents') openTorrents();
    else if (command === 'open-import') openModal('import');
    else if (command === 'open-welcome') { closeModal(); api.openWelcome(); }
    else if (command === 'open-settings') openModal('settings');
    else if (command === 'open-themes') openModal('themes');
    else if (command === 'open-passwords') openModal('passwords');
    else if (command === 'open-help') { if (modal) closeModal(); openModal('help'); }
    else if (command === 'open-forgot') openModal('forgot');
    else if (command === 'open-rescue') openModal('rescue');
    else if (command === 'open-remember') openModal('remember');
    else if (command === 'open-family') openModal('family-assist');
    else if (command === 'open-what-happened') openModal('what-happened');
    else if (command === 'open-reading') openModal('reading-comfort');
    else if (command === 'open-reader') openModal('reader');
    else if (command === 'open-scam-check') openModal('scam-check', payload.selection ? { fromSelection: payload.selection } : {});
    else if (command === 'open-where-was-i') openModal('where-was-i');
    else if (command === 'open-printable-guides') openModal('printable-guides');
    else if (command === 'open-notes') openModal('notes');
    else if (command === 'open-reminders') openModal('reminders');
    else if (command === 'open-permissions') openModal('permissions');
    else if (command === 'open-privacy') openModal('privacy');
    else if (command === 'open-site-check') openModal('site-check');
    else if (command === 'open-explain') { if (payload && payload.text) openModal('explain', { text: payload.text }); }
    else if (command === 'open-translate') openModal('translate');
    else if (command === 'open-read-aloud') openModal('read-aloud');
    else if (command === 'open-learn') openModal('learn');
    else if (command === 'open-family-connect') openModal('family-connect');
    else if (command === 'open-quick-shortcuts') openModal('quick-shortcuts');
    else if (command === 'open-quick-setup') openModal('quick-setup', { id: payload.id === 'bank' ? 'bank' : 'email', returnTo: modal && modal.type === 'quick-shortcuts' ? 'quick-shortcuts' : '' });
    else if (command === 'reminder-show') { reminderBanner = payload.reminder || null; renderReminderBanner(); syncLayout(); }
    else if (command === 'permission-request') { showToast(`${payload.origin || 'A website'} asked to use your ${payload.permission || 'permission'}. Satrine blocked it. Open Permission Guardian in the Companion menu to allow it.`, 'warning'); }
    else if (command === 'toggle-voice') toggleVoiceListening();
    else if (command === 'vault-auto-locked') {
      vaultStatus = vaultStatus ? { ...vaultStatus, unlocked: false } : null;
      vaultEntries = null;
      vaultRevealed = new Set();
      vaultEditingId = null;
      resetVaultDraft();
      vaultBreach = null;
      vaultBreachConfirm = false;
      vaultBreachBusy = false;
      forgotState = null;
      if (modal && (modal.type === 'passwords' || modal.type === 'forgot')) {
        if (modal.type === 'forgot') openModal('forgot');
        else loadVaultStatus();
      }
      renderModal();
    }
    else if (command === 'toggle-ai') toggleAi();
  }

  function onAiPrefill(payload) {
    if (!payload || !payload.text) return;
    openAi();
    if (!aiOpen) return;
    els.aiInput.value = payload.text;
    autoGrowAiInput();
    els.aiSend.disabled = aiBusy || !els.aiInput.value.trim();
    if (payload.autoSend) sendAiMessage(payload.text);
    else els.aiInput.focus();
  }

  // -------------------------------------------------------------------------
  // Start-up
  // -------------------------------------------------------------------------
  function wireIpc() {
    api.onState((next) => {
      if (!next) return;
      // State updates omit bookmarks/history when those lists did not change; keep the local copies.
      if (!state) {
        state = { settings: {}, bookmarks: [], history: [], tabs: [], activeTabId: null, tor: {}, downloads: [], stats: {}, info: {}, ...next };
      } else {
        state = { ...state, ...next };
      }
      if (window.SatrineAdvanced && window.SatrineAdvanced.onBrowserState) { try { window.SatrineAdvanced.onBrowserState(state); } catch (_) { /* advanced UI must never stop the main UI */ } }
      render();
      maybeOpenFirstRunIfNeeded();
    });
    api.onAssistFrame((payload) => {
      assistFrameData = payload && payload.dataUrl ? payload : null;
      if (els.assistPreview) {
        if (assistFrameData) { els.assistPreview.src = assistFrameData.dataUrl; els.assistPreview.hidden = false; }
        else { els.assistPreview.hidden = true; els.assistPreview.removeAttribute('src'); }
      }
      renderAssistBanner();
    });
    if (api.onUpdateState) {
      api.onUpdateState((next) => {
        if (!next || !state) return;
        if (next.status === 'checking' || next.status === 'available' || next.status === 'downloading' || next.status === 'uptodate') updatePromptError = '';
        state = { ...state, updates: next };
        if (modal && modal.type === 'settings') refreshUpdateSection();
        renderUpdateBanner();
      });
    }
    api.onCommand(onCommand);
    api.onToast((payload) => {
      if (payload && payload.message) showToast(payload.message, payload.type || 'info', payload.action || null);
    });
    if (api.onVoiceState) api.onVoiceState(handleVoiceState);
    api.onFind((result) => {
      if (!result) return;
      find.matches = result.matches || 0;
      find.active = result.activeMatchOrdinal || 0;
      els.findCount.textContent = find.matches > 0 ? `${find.active}/${find.matches}` : 'No matches';
    });
    api.onAiPrefill(onAiPrefill);
  }

  async function init() {
    setStaticIcons();
    attachEvents();
    wireIpc();
    try {
      const initial = await api.getState();
      if (initial) {
        state = initial;
        render();
        maybeOpenFirstRunIfNeeded();
      }
    } catch (err) {
      showToast(`Satrine could not load its interface: ${err.message}`, 'error');
    }
  }

  // SATRINE Advanced Mode bridge: advanced.js uses these hooks to open dialogs and render inside
  // the same modal system. Nothing here changes Easy or Standard behavior.
  window.SatrineUI = {
    openModal: (type, payload = {}) => { openModal(type, payload); },
    closeModal: () => { closeModal(); },
    renderModal: (opts) => { renderModal(opts || {}); },
    showToast: (message, type = 'info') => { showToast(message, type); },
    getState: () => state,
    getModal: () => modal,
    setModal: (next) => { modal = next; },
    getModalRoot: () => els.modalRoot,
    activeTab: () => activeTab(),
    api,
  };
  if (window.SatrineAdvanced && window.SatrineAdvanced.attach) {
    try { window.SatrineAdvanced.attach(window.SatrineUI); } catch (err) { /* advanced UI must never stop the browser UI */ }
  }

  init();
})();
