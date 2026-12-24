'use strict';

/*
 * Fingerprint shielding for web pages.
 * This preload runs sandboxed with no Node.js access and shares the page world on purpose,
 * so it can normalize values before page scripts read them. It exposes no privileged API.
 */
(() => {
  // Identify Satrine's own pages. Themes, accent colors and the optional uploaded background
  // are sent only to these pages, never to web pages.
  const pageKind = (() => {
    try {
      if (location.protocol === 'file:' && /\/newtab\.html$/i.test(location.pathname)) return 'newtab';
      if (location.protocol === 'satine:') return 'satine';
      if (location.protocol === 'satrine:' && location.hostname === 'torrents') return 'torrents';
      if (location.protocol === 'satrine:' && location.hostname === 'welcome') return 'welcome';
    } catch (_) { /* ignore */ }
    return '';
  })();

  // Browser identity passed by main.js in one preload argument: the Chrome brand list and the
  // Google sign-in hosts. main.js sets the webContents user agent and the request headers, so
  // the page, its iframes and its requests agree. Google's sign-in pages keep Electron's own
  // user agent (set natively by main.js) and Chromium's native client hints and page values.
  // Google rejects a browser that claims to be desktop Chrome while other signals say Electron
  // ("This browser or app may not be secure").
  const identity = (() => {
    try {
      const prefix = '--satrine-identity=';
      const found = (process.argv || []).find((item) => typeof item === 'string' && item.startsWith(prefix));
      return found ? JSON.parse(decodeURIComponent(found.slice(prefix.length))) || {} : {};
    } catch (_) { return {}; }
  })();
  const googleSignInHost = (() => {
    try {
      if (!/^https?:$/.test(location.protocol)) return false;
      const hosts = Array.isArray(identity.signInHosts) ? identity.signInHosts : [];
      const host = location.hostname.toLowerCase();
      return hosts.some((item) => String(item).toLowerCase() === host);
    } catch (_) { return false; }
  })();
  const chromeUa = identity.chrome && typeof identity.chrome === 'object' ? identity.chrome : null;

  const applyA11yClasses = (a11y) => {
    try {
      if (!a11y) return;
      const root = document.documentElement;
      const classes = ['mode-easy', 'mode-standard', 'mode-advanced', 'text-small', 'text-large', 'text-xlarge', 'ui-large', 'ui-xlarge', 'high-contrast', 'reduced-motion', 'no-shortcuts', 'ai-off', 'readable-font', 'spacing-comfortable', 'spacing-wide'];
      for (const cls of classes) root.classList.remove(cls);
      const mode = ['easy', 'standard', 'advanced'].includes(a11y.experienceMode) ? a11y.experienceMode : 'standard';
      root.classList.add(`mode-${mode}`);
      if (['small', 'large', 'xlarge'].includes(a11y.textSize)) root.classList.add(`text-${a11y.textSize}`);
      if (a11y.interfaceScale === 'large' || a11y.interfaceScale === 'xlarge') root.classList.add(`ui-${a11y.interfaceScale}`);
      if (a11y.highContrast) root.classList.add('high-contrast');
      if (a11y.reducedMotion) root.classList.add('reduced-motion');
      if (a11y.showShortcuts === false) root.classList.add('no-shortcuts');
      if (a11y.aiEnabled === false) root.classList.add('ai-off');
      if (a11y.readableFont) root.classList.add('readable-font');
      if (a11y.textSpacing === 'comfortable' || a11y.textSpacing === 'wide') root.classList.add(`spacing-${a11y.textSpacing}`);
      root.classList.toggle('big-buttons', Boolean(a11y.bigButtons));
      root.classList.toggle('quiet-mode', Boolean(a11y.quietMode));
      root.dataset.experienceMode = mode;
      root.dataset.textSize = a11y.textSize || 'normal';
    } catch (_) { /* never break page scripts */ }
  };

  const injectA11yPageStyle = () => {
    try {
      if (document.getElementById('satrine-a11y-page-style')) return;
      const style = document.createElement('style');
      style.id = 'satrine-a11y-page-style';
      style.textContent = `
        html.reduced-motion *, html.reduced-motion *::before, html.reduced-motion *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        html.text-small body { font-size: 92%; }
        html.text-large body { font-size: 112%; }
        html.text-xlarge body { font-size: 125%; }
        html.readable-font body, html.readable-font input, html.readable-font button, html.readable-font textarea, html.readable-font select { font-family: Verdana, Tahoma, "Segoe UI", sans-serif !important; letter-spacing: .015em !important; }
        html.spacing-comfortable body { line-height: 1.7 !important; }
        html.spacing-comfortable p, html.spacing-comfortable li { margin-top: .7em !important; margin-bottom: .7em !important; letter-spacing: .02em !important; word-spacing: .08em !important; }
        html.spacing-wide body { line-height: 1.95 !important; }
        html.spacing-wide p, html.spacing-wide li { margin-top: 1em !important; margin-bottom: 1em !important; letter-spacing: .04em !important; word-spacing: .14em !important; }
        html.ui-large body { font-size: 108%; }
        html.ui-xlarge body { font-size: 118%; }
        html.high-contrast { --bg0:#000 !important; --bg1:#000 !important; --bg2:#000 !important; --panel:#000 !important; --panel2:#000 !important; --line:#fff !important; --line2:#fff !important; --text:#fff !important; --muted:#f2f2f2 !important; --dim:#e6e6e6 !important; --amber:#ffd400 !important; --amber2:#ffe45c !important; --amber-ink:#000 !important; --accent-soft:#ffe45c !important; --accent-strong:#ffd400 !important; }
        html.high-contrast body { background:#000 !important; color:#fff !important; }
        html.high-contrast .stars, html.high-contrast .space { opacity:.15 !important; }
        html.high-contrast a, html.high-contrast button { text-underline-offset: 3px; }
        html.high-contrast :focus-visible { outline: 3px solid #ffd400 !important; outline-offset: 3px !important; }
        html.no-shortcuts .links { display: none !important; }
        html.big-buttons { font-size: 18px; }
        html.big-buttons .link, html.big-buttons .dash-fav, html.big-buttons .dash-quick, html.big-buttons .dash-btn, html.big-buttons .search button { min-height: 58px; }
        html.quiet-mode *, html.quiet-mode *::before, html.quiet-mode *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        @media (max-width: 640px) { html.text-xlarge body { font-size: 118%; } }
      `;
      (document.head || document.documentElement).appendChild(style);
    } catch (_) { /* ignore */ }
  };

  // New Tab search box follows the search engine chosen in Settings. Satine uses the page's own
  // form (satine://search/). Other engines open their results page in the same tab.
  let newTabSearchConfig = null;
  const applyNewTabSearch = (config) => {
    if (pageKind !== 'newtab') return;
    try {
      if (config && typeof config === 'object' && config.id) newTabSearchConfig = config;
      const cfg = newTabSearchConfig || { id: 'satine', name: 'Satine', builtIn: true, searchUrl: '' };
      const form = document.querySelector('form.search');
      if (!form) return;
      const input = form.querySelector('input[name="q"]');
      if (input) {
        const label = cfg.id === 'satine' ? 'Satine' : (cfg.name || 'search');
        input.placeholder = `Search ${label} or type a web address in the bar above`;
        input.setAttribute('aria-label', `Search ${label}`);
      }
    } catch (_) { /* never break the page */ }
  };
  const submitNewTabSearch = (event) => {
    if (pageKind !== 'newtab') return;
    try {
      const cfg = newTabSearchConfig;
      if (!cfg || cfg.id === 'satine' || !cfg.searchUrl) return;
      const form = event.currentTarget || document.querySelector('form.search');
      if (!form) return;
      const input = form.querySelector('input[name="q"]');
      const query = String(input ? input.value : '').trim();
      if (!query) { if (input) input.focus(); return; }
      const url = `${cfg.searchUrl}${encodeURIComponent(query)}`;
      event.preventDefault();
      window.location.href = url;
    } catch (_) { /* never break the page */ }
  };

  // Built-in page emblem: tint the Satrine artwork with the active theme or custom accent color.
  // The table values come from the main process (built from the same theme palette as the UI).
  // New Tab, Welcome, Torrents and Satine pages carry the same #satrine-logo-tint filter.
  // On the default Satrine Dark theme with no custom accent, theme.logoOriginal is true: the
  // html.logo-original class turns the tint filter off and the original purple, blue and orange
  // artwork shows, the same as the desktop icon.
  const applyLogoTint = (theme) => {
    if (!theme) return;
    try {
      const root = document.documentElement;
      root.classList.toggle('logo-original', Boolean(theme.logoOriginal) && !root.classList.contains('high-contrast'));
      const filter = document.getElementById('satrine-logo-tint');
      if (!filter) return;
      const highContrast = root.classList.contains('high-contrast');
      const tint = highContrast ? (theme.logoFilterContrast || theme.logoFilter) : theme.logoFilter;
      if (!tint) return;
      for (const [tag, value] of [['feFuncR', tint.r], ['feFuncG', tint.g], ['feFuncB', tint.b]]) {
        const node = filter.querySelector(tag);
        if (node && typeof value === 'string') node.setAttribute('tableValues', value);
      }
    } catch (_) { /* never break the page */ }
  };

  const applyChromeTheme = (theme) => {
    if (!theme || !theme.accent) return;
    try {
      const root = document.documentElement;
      const style = root.style;
      style.setProperty('--amber', theme.accent);
      style.setProperty('--amber2', theme.accent2);
      style.setProperty('--amber-ink', theme.ink);
      style.setProperty('--accent-rgb', theme.rgb);
      style.setProperty('--accent-soft', theme.soft);
      style.setProperty('--accent-strong', theme.strong);
      style.setProperty('--accent-light', theme.light);
      root.classList.toggle('theme-light', theme.themeName === 'light');
      if (theme.a11y) applyA11yClasses(theme.a11y);
      if (pageKind === 'newtab' || pageKind === 'welcome' || pageKind === 'satine' || pageKind === 'torrents') injectA11yPageStyle();
      if (pageKind === 'newtab') applyNewTabSearch(theme.searchEngine);
      if (theme.appVersion) {
        document.querySelectorAll('[data-satrine-version]').forEach((node) => { node.textContent = String(theme.appVersion); });
      }
      applyLogoTint(theme);
      if (theme.backgroundUrl && pageKind === 'newtab') {
        style.setProperty('--theme-image', `url("${theme.backgroundUrl}")`);
        root.classList.add('theme-has-image');
      } else {
        style.removeProperty('--theme-image');
        root.classList.remove('theme-has-image');
      }
    } catch (_) { /* never break page scripts */ }
  };

  if (pageKind) {
    try {
      const { ipcRenderer } = require('electron');
      const refreshTheme = () => ipcRenderer.invoke('theme:getTabTheme').then(applyChromeTheme).catch(() => {});
      ipcRenderer.on('theme:changed', (_event, theme) => applyChromeTheme(theme));
      refreshTheme();
      // Re-check the saved theme whenever this tab is shown again, so tab switches keep the chosen colors.
      document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshTheme(); });
      window.addEventListener('focus', refreshTheme);
    } catch (_) { /* never break page scripts */ }
  }

  // The New Tab page has an Appearance / Themes button and the Satrine Daily Dashboard. The preload
  // binds them because the page uses a strict CSP with no scripts. The main process checks that the
  // sender is our local New Tab file in one of our tabs and sends only plain display data.
  try {
    if (pageKind === 'newtab') {
      const { ipcRenderer } = require('electron');
      const openThemes = () => {
        try { ipcRenderer.send('newtab:openThemes'); } catch (_) { /* ignore */ }
      };
      const newtabAction = (action, extra) => {
        try { ipcRenderer.send('newtab:action', { action, ...(extra || {}) }); } catch (_) { /* ignore */ }
      };
      const el = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
      };
      const safeHref = (url) => {
        const raw = String(url || '').trim();
        if (/^https?:\/\//i.test(raw) || /^satine:\/\//i.test(raw)) return raw;
        return '';
      };
      const clockFormat = (timeZone, opts) => {
        try { return new Intl.DateTimeFormat('en-US', { timeZone: timeZone || 'UTC', ...opts }); }
        catch (_) { return new Intl.DateTimeFormat('en-US', opts); }
      };
      let clockTimeEl = null;
      let clockDateEl = null;
      let clockZone = 'UTC';
      let lastDashboardJson = '';
      const updateClock = () => {
        if (!clockTimeEl || !clockDateEl) return;
        const now = new Date();
        try {
          clockTimeEl.textContent = clockFormat(clockZone, { hour: 'numeric', minute: '2-digit', hour12: true }).format(now);
          clockDateEl.textContent = clockFormat(clockZone, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now);
        } catch (_) { /* ignore */ }
      };
      const addCard = (parent, id, title, wide) => {
        const card = el('section', `dash-card${wide ? ' dash-wide' : ''}`);
        card.id = id;
        card.appendChild(el('h2', 'dash-title', title));
        parent.appendChild(card);
        return card;
      };
      const renderDashboard = (data) => {
        if (!data || typeof data !== 'object') return;
        const host = document.getElementById('newtab-dashboard');
        if (!host) return;
        // Background state pushes often carry the same dashboard data. Skip the rebuild so focus
        // and clicks inside the cards stay where they are.
        let dashboardJson = '';
        try { dashboardJson = JSON.stringify(data); } catch (_) { dashboardJson = ''; }
        if (dashboardJson && dashboardJson === lastDashboardJson) return;
        lastDashboardJson = dashboardJson;
        host.textContent = '';
        const cards = data.dashboard || {};
        const root = document.documentElement;
        root.classList.toggle('dashboard-easy', Boolean(data.easyMode));
        clockTimeEl = null;
        clockDateEl = null;
        clockZone = data.timeZone || 'UTC';
        const grid = el('div', 'dash-grid');
        host.appendChild(grid);
        if (cards.clock) {
          const card = addCard(grid, 'dash-clock-card', 'Today');
          clockTimeEl = el('p', 'dash-clock', '');
          clockDateEl = el('p', 'dash-date', '');
          card.appendChild(clockTimeEl);
          card.appendChild(clockDateEl);
          updateClock();
        }
        if (cards.weather) {
          const card = addCard(grid, 'dash-weather-card', 'Weather');
          const weather = data.weather || {};
          if (weather.error) {
            card.appendChild(el('p', 'dash-note', weather.error));
          } else if (!weather.configured) {
            card.appendChild(el('p', 'dash-note', 'Add your city in Settings to see local weather.'));
          } else if (typeof weather.tempC === 'number') {
            const temp = el('p', 'dash-weather-temp', `${weather.tempC}°C / ${Math.round(weather.tempC * 9 / 5 + 32)}°F`);
            card.appendChild(temp);
            card.appendChild(el('p', 'dash-note', `${weather.summary || 'Current weather'} in ${weather.city || data.weatherCity || ''}${weather.region ? `, ${weather.region}` : ''}`));
          } else {
            card.appendChild(el('p', 'dash-note', weather.summary || 'Loading weather...'));
          }
          const change = el('button', 'dash-btn', weather.configured ? 'Change city' : 'Add your city');
          change.type = 'button';
          change.addEventListener('click', () => newtabAction('settings'));
          card.appendChild(change);
        }
        if (cards.favorites) {
          const card = addCard(grid, 'dash-favorites-card', 'My Favorite Websites', true);
          const list = el('div', 'dash-favorites');
          const favs = Array.isArray(data.favorites) ? data.favorites : [];
          if (!favs.length) {
            card.appendChild(el('p', 'dash-note', 'No favorites on your homepage yet. Open Bookmarks and turn on “Show on my homepage”.'));
          } else {
            for (const fav of favs.slice(0, 12)) {
              const href = safeHref(fav.url);
              if (!href) continue;
              const link = el('a', 'dash-fav');
              link.href = href;
              const badge = el('span', 'dash-fav-icon');
              const favicon = typeof fav.iconImage === 'string' && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(fav.iconImage) ? fav.iconImage : '';
              const letter = String(fav.icon || '?').slice(0, 2);
              if (favicon) {
                badge.classList.add('has-icon');
                const img = el('img', 'dash-fav-img');
                img.src = favicon;
                img.alt = '';
                img.draggable = false;
                img.addEventListener('error', () => {
                  badge.classList.remove('has-icon');
                  badge.textContent = letter;
                });
                badge.appendChild(img);
              } else {
                badge.textContent = letter;
              }
              link.appendChild(badge);
              link.appendChild(el('span', 'dash-fav-name', fav.title || fav.url));
              list.appendChild(link);
            }
            card.appendChild(list);
          }
          const manage = el('button', 'dash-btn', 'Open Bookmarks');
          manage.type = 'button';
          manage.addEventListener('click', () => newtabAction('bookmarks'));
          card.appendChild(manage);
        }
        if (cards.recent) {
          const card = addCard(grid, 'dash-recent-card', 'Recently Visited');
          const recent = Array.isArray(data.recent) ? data.recent : [];
          if (!recent.length) card.appendChild(el('p', 'dash-note', 'Websites you visit will appear here.'));
          else {
            const list = el('ul', 'dash-list');
            for (const item of recent.slice(0, 6)) {
              const href = safeHref(item.url);
              if (!href) continue;
              const li = document.createElement('li');
              const a = el('a', '', item.title || item.url);
              a.href = href;
              a.title = item.title || item.url;
              li.appendChild(a);
              list.appendChild(li);
            }
            card.appendChild(list);
          }
          const historyBtn = el('button', 'dash-btn', 'Open History');
          historyBtn.type = 'button';
          historyBtn.addEventListener('click', () => newtabAction('history'));
          card.appendChild(historyBtn);
        }
        if (cards.downloads) {
          const card = addCard(grid, 'dash-downloads-card', 'My Downloads');
          const list = el('ul', 'dash-list');
          const items = Array.isArray(data.downloads) ? data.downloads : [];
          if (!items.length) card.appendChild(el('p', 'dash-note', 'Files you download will appear here.'));
          else {
            for (const item of items.slice(0, 5)) {
              const li = document.createElement('li');
              li.appendChild(el('span', 'dash-download-name', item.filename));
              li.appendChild(el('span', 'dash-note', item.friendly || ''));
              list.appendChild(li);
            }
            card.appendChild(list);
          }
          const downloadsBtn = el('button', 'dash-btn', 'Open Downloads');
          downloadsBtn.type = 'button';
          downloadsBtn.addEventListener('click', () => newtabAction('downloads'));
          card.appendChild(downloadsBtn);
        }
        if (cards.shortcuts) {
          const section = el('section', 'dash-shortcuts');
          section.id = 'dash-shortcuts';
          const head = el('div', 'dash-quick-head');
          head.appendChild(el('h2', 'dash-title', 'Quick Shortcuts'));
          const editBtn = el('button', 'dash-btn dash-quick-edit', 'Edit shortcuts');
          editBtn.type = 'button';
          editBtn.addEventListener('click', () => newtabAction('edit-shortcuts'));
          head.appendChild(editBtn);
          section.appendChild(head);
          const quickGrid = el('div', 'dash-quick-grid');
          for (const cardDef of Array.isArray(data.quickCards) ? data.quickCards : []) {
            const href = safeHref(cardDef.url);
            let node;
            if (href) {
              node = el('a', 'dash-quick');
              node.href = href;
            } else {
              node = el('button', 'dash-quick');
              node.type = 'button';
              node.addEventListener('click', () => newtabAction(cardDef.action || cardDef.id, cardDef.action === 'quick-setup' ? { id: cardDef.id } : null));
            }
            node.dataset.quick = String(cardDef.id || '');
            if (cardDef.add) node.classList.add('dash-quick-setup');
            node.appendChild(el('span', 'dash-quick-icon', String(cardDef.label || '?').slice(0, 1).toUpperCase()));
            node.appendChild(el('span', 'dash-quick-label', cardDef.label || ''));
            if (cardDef.hint) node.appendChild(el('span', 'dash-quick-hint', cardDef.hint));
            if (cardDef.add) node.appendChild(el('span', 'dash-quick-badge', 'Add'));
            quickGrid.appendChild(node);
          }
          section.appendChild(quickGrid);
          host.appendChild(section);
        }
        host.hidden = false;
      };
      const bindThemesButton = () => {
        const searchForm = document.querySelector('form.search');
        if (searchForm) {
          searchForm.addEventListener('submit', submitNewTabSearch);
          applyNewTabSearch();
          // Give the search box keyboard focus on New Tab. focus({ preventScroll: true }) replaces the
          // HTML autofocus attribute, which scrolled the page to the bottom while the dashboard loaded.
          const searchInput = searchForm.querySelector('input[name="q"]');
          if (searchInput && document.activeElement !== searchInput) {
            try { searchInput.focus({ preventScroll: true }); } catch (_) { /* never break the page */ }
          }
        }
        const button = document.getElementById('newtab-themes-button');
        if (button) {
          button.addEventListener('click', (event) => {
            event.preventDefault();
            openThemes();
          });
        }
        // Control Center button: shown by CSS in Advanced Mode only. The main process also
        // refuses to open the Advanced Control Center while Advanced Mode is off.
        const controlCenter = document.getElementById('newtab-advanced-button');
        if (controlCenter) {
          controlCenter.addEventListener('click', (event) => {
            event.preventDefault();
            if (!document.documentElement.classList.contains('mode-advanced')) return;
            newtabAction('advanced');
          });
        }
        const load = () => ipcRenderer.invoke('newtab:getDashboard').then(renderDashboard).catch(() => {});
        ipcRenderer.on('newtab:dashboard', (_event, data) => renderDashboard(data));
        load();
        setInterval(updateClock, 20000);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindThemesButton, { once: true });
      else bindThemesButton();
      window.satrineNewTab = { openThemes, action: newtabAction };
    }
  } catch (_) { /* never break page scripts */ }

  // Built-in Welcome page API. It is exposed only on Satrine's own satrine://welcome page.
  try {
    if (pageKind === 'welcome') {
      const { ipcRenderer } = require('electron');
      window.satrineWelcome = {
        start: () => ipcRenderer.invoke('welcome:action', 'start'),
        openSettings: () => ipcRenderer.invoke('welcome:action', 'settings'),
        openTorrents: () => ipcRenderer.invoke('welcome:action', 'torrents'),
        importScan: () => ipcRenderer.invoke('welcome:importScan'),
        importRun: (payload = {}) => ipcRenderer.invoke('welcome:importRun', {
          sourceIds: Array.isArray(payload.sourceIds) ? payload.sourceIds.map(String) : [],
          includePasswords: payload.includePasswords === true,
          consent: payload.consent === true,
        }),
      };
    }
  } catch (_) { /* never break page scripts */ }

  // Built-in Torrents tab API. It is exposed only on Satrine's own satrine://torrents page,
  // never on web pages. The main process also checks the sender URL for every call.
  try {
    if (pageKind === 'torrents') {
      const { ipcRenderer } = require('electron');
      const listeners = new Set();
      ipcRenderer.on('torrents:state', (_event, data) => {
        for (const callback of listeners) {
          try { callback(data); } catch (_) { /* ignore page errors */ }
        }
      });
      window.satrineTorrents = {
        getState: () => ipcRenderer.invoke('torrents:getState'),
        onState: (callback) => {
          if (typeof callback !== 'function') return () => {};
          listeners.add(callback);
          return () => listeners.delete(callback);
        },
        add: (input, saveDir) => ipcRenderer.invoke('torrents:add', { input: String(input || ''), savePath: saveDir ? String(saveDir) : '' }),
        addFile: (name, data, saveDir) => ipcRenderer.invoke('torrents:addFile', { name: String(name || 'upload.torrent'), data: String(data || ''), savePath: saveDir ? String(saveDir) : '' }),
        chooseFolder: (defaultPath) => ipcRenderer.invoke('torrents:chooseFolder', { defaultPath: defaultPath ? String(defaultPath) : '' }),
        chooseDefaultFolder: () => ipcRenderer.invoke('torrents:chooseDefaultFolder'),
        pause: (id) => ipcRenderer.invoke('torrents:pause', { id: String(id || '') }),
        resume: (id) => ipcRenderer.invoke('torrents:resume', { id: String(id || '') }),
        remove: (id) => ipcRenderer.invoke('torrents:remove', { id: String(id || '') }),
        openFolder: (id) => ipcRenderer.invoke('torrents:openFolder', { id: id ? String(id) : null }),
      };
    }
  } catch (_) { /* never break page scripts */ }

  const define = (target, prop, getter) => {
    try {
      Object.defineProperty(target, prop, { get: getter, configurable: true });
    } catch (_) { /* some engines do not allow an override */ }
  };

  // Fingerprint shielding for web pages. Google's sign-in hosts are left completely unmodified:
  // no page value is redefined there. main.js sets Electron's own user agent on the webContents
  // and in the request headers, so navigator.userAgent keeps its native getter and returns the
  // same string as the headers, while client hints, timezone, graphics and WebRTC stay
  // Chromium's native values. A scripted getter would be visible to page scripts and is a
  // tamper signal; Google's risk check rejects a browser that claims to be Chrome while its
  // signals say Electron ("This browser or app may not be secure").
  if (!googleSignInHost) {
    try {
      define(Navigator.prototype, 'webdriver', () => false);
      define(Navigator.prototype, 'language', () => 'en-US');
      define(Navigator.prototype, 'languages', () => Object.freeze(['en-US', 'en']));
      define(Navigator.prototype, 'platform', () => 'Win32');
      define(Navigator.prototype, 'hardwareConcurrency', () => 4);
      define(Navigator.prototype, 'deviceMemory', () => 8);
      define(Navigator.prototype, 'maxTouchPoints', () => 0);
    } catch (_) { /* ignore */ }

    // Report the same UA Client Hints brands as desktop Google Chrome, with the GREASE brand,
    // version and order that match this Chrome version (built in lib/user-agent.js and sent by
    // main.js in the request headers too).
    try {
      const versions = (typeof process !== 'undefined' && process.versions) ? process.versions : {};
      const full = (chromeUa && chromeUa.fullVersion) || String(versions.chrome || '156.0.0.0');
      const brandList = chromeUa && Array.isArray(chromeUa.brands) && chromeUa.brands.length
        ? chromeUa.brands
        : [{ brand: 'Chromium', version: full.split('.')[0] }, { brand: 'Google Chrome', version: full.split('.')[0] }];
      const fullList = chromeUa && Array.isArray(chromeUa.fullVersionList) && chromeUa.fullVersionList.length
        ? chromeUa.fullVersionList
        : brandList.map((item) => ({ brand: item.brand, version: full }));
      const brands = Object.freeze(brandList.map((item) => ({ brand: String(item.brand), version: String(item.version) })));
      const fullVersionList = Object.freeze(fullList.map((item) => ({ brand: String(item.brand), version: String(item.version) })));
      const uad = {
        brands,
        mobile: false,
        platform: 'Windows',
        getHighEntropyValues: (hints) => {
          // Hints are requested in camelCase (for example fullVersionList) but the lookup keys
          // stay lowercase, and the result uses the same camelCase names the browser returns.
          const wanted = Array.isArray(hints) ? hints.map((h) => String(h).toLowerCase()) : [];
          const result = { brands, mobile: false, platform: 'Windows' };
          const extra = {
            architecture: ['architecture', 'x86'],
            bitness: ['bitness', '64'],
            formfactors: ['formFactors', ['Desktop']],
            fullversionlist: ['fullVersionList', fullVersionList],
            model: ['model', ''],
            platformversion: ['platformVersion', '19.0.0'],
            uafullversion: ['uaFullVersion', full],
            wow64: ['wow64', false],
          };
          for (const key of wanted) {
            const item = extra[key];
            if (item) result[item[0]] = item[1];
          }
          return Promise.resolve(result);
        },
        toJSON: () => ({ brands, mobile: false, platform: 'Windows' }),
      };
      define(Navigator.prototype, 'userAgentData', () => uad);
    } catch (_) { /* ignore */ }

    // Present UTC as the browser timezone, as Tor Browser does.
    try {
      const pairs = {
        getFullYear: 'getUTCFullYear', getMonth: 'getUTCMonth', getDate: 'getUTCDate',
        getDay: 'getUTCDay', getHours: 'getUTCHours', getMinutes: 'getUTCMinutes',
        getSeconds: 'getUTCSeconds', getMilliseconds: 'getUTCMilliseconds',
      };
      for (const [localName, utcName] of Object.entries(pairs)) {
        const original = Date.prototype[utcName];
        Date.prototype[localName] = function patchedLocalGetter(...args) {
          return original.apply(this, args);
        };
      }
      Date.prototype.getTimezoneOffset = function patchedTimezoneOffset() { return 0; };
      if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
        const originalResolved = Intl.DateTimeFormat.prototype.resolvedOptions;
        Intl.DateTimeFormat.prototype.resolvedOptions = function patchedResolvedOptions() {
          const result = originalResolved.call(this);
          try { result.timeZone = 'UTC'; } catch (_) { /* ignore */ }
          return result;
        };
      }
    } catch (_) { /* ignore */ }

    // Normalize WebGL vendor and renderer strings.
    try {
      const patchGL = (Ctor) => {
        if (!Ctor || !Ctor.prototype || !Ctor.prototype.getParameter) return;
        const original = Ctor.prototype.getParameter;
        Ctor.prototype.getParameter = function patchedGetParameter(parameter) {
          if (parameter === 37445) return 'Google Inc. (Google)';
          if (parameter === 37446) return 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)';
          return original.call(this, parameter);
        };
      };
      if (typeof window !== 'undefined') {
        patchGL(window.WebGLRenderingContext);
        patchGL(window.WebGL2RenderingContext);
      }
    } catch (_) { /* ignore */ }

    // WebRTC must not bypass the Tor circuit. Disable peer connections in shielded tabs.
    try {
      for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel']) {
        try {
          Object.defineProperty(window, name, { value: undefined, configurable: true, writable: false });
        } catch (_) { /* ignore */ }
      }
    } catch (_) { /* ignore */ }
  }

  // Password manager autofill and save prompt. The main process checks the sender URL and
  // returns credentials only for the current top-level host. This runs only in top-level
  // http(s) pages, never in Satrine's own pages.
  try {
    if (window === window.top && /^https?:$/.test(location.protocol)) {
      const { ipcRenderer } = require('electron');
      const nativeSet = (input, value) => {
        try {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          setter.call(input, value);
        } catch (_) { input.value = value; }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const visible = (input) => {
        try {
          if (input.disabled || input.readOnly || input.type === 'hidden') return false;
          const rect = input.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        } catch (_) { return false; }
      };
      // A one-time code field is separate from the user name field and gets the current code for a
      // saved login that has a TOTP key. Only text-entry fields count: a card security code field
      // or a checkbox named mfa must never take the place of a one-time code field.
      const otpField = (input) => {
        const type = String(input.type || 'text').toLowerCase();
        const textEntry = ['text', 'tel', 'number', 'email', 'search'].includes(type);
        const auto = String(input.getAttribute('autocomplete') || '').toLowerCase();
        if (auto === 'one-time-code') return textEntry;
        if (!textEntry) return false;
        const hint = `${input.name || ''} ${input.id || ''} ${input.placeholder || ''} ${input.getAttribute('aria-label') || ''} ${auto}`;
        return /one[-_ ]?time|otp|totp|2fa|mfa|authenticat|verification[-_ ]?code|verify[-_ ]?code|auth[-_ ]?code/i.test(hint);
      };
      // Prefer a field in the password's own form; on a code-only step accept the only field on the page.
      const otpInputFor = (form) => {
        const inForm = form ? [...form.querySelectorAll('input')].find((i) => visible(i) && otpField(i)) : null;
        if (inForm) return inForm;
        const all = [...document.querySelectorAll('input')].filter((i) => visible(i) && otpField(i));
        return all.length === 1 ? all[0] : null;
      };
      const usernameInputFor = (form, pw) => {
        const scope = form || document;
        const list = [...scope.querySelectorAll('input')].filter((i) => i !== pw && visible(i) && !otpField(i)
          && ['text', 'email', 'tel', 'number', 'search'].includes((i.type || 'text').toLowerCase()));
        const score = (i) => {
          const hint = `${i.name || ''} ${i.id || ''} ${i.placeholder || ''} ${i.getAttribute('autocomplete') || ''}`.toLowerCase();
          let s = 0;
          if (/user|email|login|mail|phone|account/.test(hint)) s += 5;
          if (i.type === 'email') s += 4;
          if (i.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING) s += 1;
          return s;
        };
        list.sort((a, b) => score(b) - score(a));
        return list[0] || null;
      };
      let filling = false;
      let chooserShown = false;
      let chooserKeyHandler = null;
      const fillOtpCode = (cred, form) => {
        if (!cred || !cred.totp) return false;
        const otp = otpInputFor(form);
        if (!otp || otp.value) return false;
        nativeSet(otp, String(cred.totp));
        return true;
      };
      const fillCredential = (pw, cred) => {
        const form = pw.form || pw.closest('form');
        const userInput = usernameInputFor(form, pw);
        if (userInput && cred.username) nativeSet(userInput, String(cred.username));
        if (!pw.value && visible(pw)) nativeSet(pw, String(cred.password));
        fillOtpCode(cred, form);
      };
      // Multiple saved logins: show an isolated chooser in a closed shadow root. Passwords stay in
      // this preload closure until the user chooses an account. Nothing is exposed to page scripts.
      const showAccountChooser = (creds, pw, hostName) => {
        try {
          const existing = document.getElementById('satrine-account-chooser-host');
          if (existing) existing.remove();
          const host = document.createElement('div');
          host.id = 'satrine-account-chooser-host';
          host.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647;';
          const shadow = host.attachShadow({ mode: 'closed' });
          const box = document.createElement('div');
          box.setAttribute('role', 'dialog');
          box.setAttribute('aria-label', 'Choose your account');
          box.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(380px, calc(100vw - 32px)); background: #1B2733; color: #F4F7FA; border: 1px solid #33475b; border-radius: 16px; padding: 20px; box-shadow: 0 24px 64px rgba(0,0,0,.55); font-family: "Segoe UI", system-ui, sans-serif; font-size: 16px;';
          const title = document.createElement('div');
          title.textContent = 'Choose your account';
          title.style.cssText = 'font-size: 19px; font-weight: 700; margin-bottom: 6px;';
          const sub = document.createElement('div');
          sub.textContent = `Satrine found ${creds.length} saved logins for ${hostName}. Pick the one to fill in.`;
          sub.style.cssText = 'font-size: 14px; color: #AAB8C5; line-height: 1.5; margin-bottom: 14px;';
          box.appendChild(title);
          box.appendChild(sub);
          const close = () => {
            try { host.remove(); } catch (_) { /* ignore */ }
            chooserShown = false;
            if (chooserKeyHandler) { document.removeEventListener('keydown', chooserKeyHandler, true); chooserKeyHandler = null; }
          };
          const onKey = (event) => { if (event.key === 'Escape') { event.preventDefault(); close(); } };
          creds.forEach((cred, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-account-index', String(index));
            btn.textContent = cred.username ? cred.username : `Saved account ${index + 1}`;
            btn.style.cssText = 'display: block; width: 100%; text-align: left; margin: 8px 0; padding: 14px 16px; border-radius: 12px; border: 1px solid #3D6E93; background: #172532; color: #F4F7FA; font: inherit; font-size: 17px; font-weight: 600; cursor: pointer;';
            btn.addEventListener('click', () => {
              const chosen = creds[index];
              close();
              if (chosen) fillCredential(pw, chosen);
            });
            box.appendChild(btn);
          });
          const cancel = document.createElement('button');
          cancel.type = 'button';
          cancel.textContent = 'Cancel';
          cancel.style.cssText = 'display: block; width: 100%; margin-top: 12px; padding: 11px 16px; border-radius: 12px; border: 1px solid #33475b; background: transparent; color: #AAB8C5; font: inherit; font-size: 15px; cursor: pointer;';
          cancel.addEventListener('click', close);
          box.appendChild(cancel);
          const backdrop = document.createElement('div');
          backdrop.style.cssText = 'position: fixed; inset: 0; background: rgba(2, 6, 16, .62);';
          backdrop.addEventListener('click', close);
          shadow.appendChild(backdrop);
          shadow.appendChild(box);
          document.documentElement.appendChild(host);
          if (chooserKeyHandler) document.removeEventListener('keydown', chooserKeyHandler, true);
          chooserKeyHandler = onKey;
          document.addEventListener('keydown', onKey, true);
          try { const first = box.querySelector('button'); if (first) first.focus(); } catch (_) { /* ignore */ }
          return true;
        } catch (_) {
          // If the chooser cannot show, do not fill silently. Allow a later try.
          return false;
        }
      };
      const autofill = async () => {
        if (filling) return;
        const pw = [...document.querySelectorAll('input[type="password"]')].find(visible);
        if (pw && pw.value) {
          const otp = otpInputFor(pw.form || pw.closest('form'));
          if (!otp || otp.value) return;
        } else if (!pw) {
          const otp = otpInputFor(null);
          if (!otp || otp.value) return;
        }
        filling = true;
        try {
          const creds = await ipcRenderer.invoke('passwords:forPage');
          if (!Array.isArray(creds) || !creds.length) return;
          if (pw && !pw.value) {
            if (creds.length > 1) {
              if (chooserShown && document.getElementById('satrine-account-chooser-host')) return;
              chooserShown = true;
              if (!showAccountChooser(creds, pw, location.hostname)) chooserShown = false;
              return;
            }
            fillCredential(pw, creds[0]);
            return;
          }
          // The password is already filled (by the website or an earlier autofill) or the page is
          // a second sign-in step that asks only for a one-time code: fill the code when exactly
          // one saved login for this website has a code key, and for a filled password only when
          // the user name matches that login, so Satrine never guesses an account.
          const form = pw ? (pw.form || pw.closest('form')) : null;
          const otp = otpInputFor(form);
          if (!otp || otp.value) return;
          const withCode = creds.filter((cred) => cred && cred.totp);
          if (withCode.length !== 1) return;
          if (pw) {
            const userInput = usernameInputFor(form, pw);
            const typedUser = userInput ? String(userInput.value || '').trim() : '';
            if (typedUser && typedUser !== String(withCode[0].username || '').trim()) return;
          }
          nativeSet(otp, String(withCode[0].totp));
        } catch (_) { /* ignore */ }
        finally { filling = false; }
      };
      document.addEventListener('focusin', (e) => {
        const t = e.target;
        if (t && t.tagName === 'INPUT' && (t.type === 'password' || ['text', 'email', 'tel'].includes((t.type || '').toLowerCase()))) autofill();
      }, true);
      document.addEventListener('submit', (e) => {
        try {
          const form = e.target;
          if (!form || !form.querySelector) return;
          const pw = [...form.querySelectorAll('input[type="password"]')].find((i) => i.value);
          if (!pw) return;
          const userInput = usernameInputFor(form, pw);
          ipcRenderer.send('passwords:offerSave', {
            username: userInput ? String(userInput.value || '').trim() : '',
            password: pw.value,
            site: String(document.title || location.hostname).slice(0, 150),
          });
        } catch (_) { /* ignore */ }
      }, true);
      const scheduleAutofill = () => { setTimeout(autofill, 500); setTimeout(autofill, 1800); setTimeout(autofill, 3500); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleAutofill, { once: true });
      else scheduleAutofill();

      // The Forgotten Password Assistant asks the main process to fill a chosen login on this
      // tab after the user clicks "Autofill login". Credentials arrive only for this page's host.
      const fillFromAssistant = (cred) => {
        try {
          if (!cred || typeof cred !== 'object' || !cred.password) return;
          const pw = [...document.querySelectorAll('input[type="password"]')].find(visible);
          let form = null;
          if (pw) {
            form = pw.form || pw.closest('form');
            const userInput = usernameInputFor(form, pw);
            if (userInput && cred.username) nativeSet(userInput, String(cred.username));
            nativeSet(pw, String(cred.password));
            try { pw.focus(); } catch (_) { /* ignore */ }
          }
          fillOtpCode(cred, form);
        } catch (_) { /* ignore */ }
      };
      ipcRenderer.on('passwords:fill-active', (_event, cred) => fillFromAssistant(cred));
    }
  } catch (_) { /* never break page scripts */ }

  // Explain it (Easy Mode only): show a small "Explain it" button near selected page text.
  // The button appears only when the main process says the feature is on (Easy Mode and the
  // Explain it setting). Nothing leaves the page until the user clicks the button. The page
  // itself never receives a privileged API; only this isolated preload closure can send the request.
  try {
    // The DOM root may not exist yet at preload time, so only the document itself is checked here.
    if (window === window.top && /^https?:$/.test(location.protocol) && document) {
      const { ipcRenderer } = require('electron');
      const HOST_ID = 'satrine-explain-host';
      const MAX_SELECTION = 600;
      let explainOn = false;
      let pendingCheck = 0;
      let host = null;
      let button = null;

      const hideBubble = () => {
        try { if (host) host.remove(); } catch (_) { /* ignore */ }
        host = null;
        button = null;
      };

      const selectedText = () => {
        try {
          const sel = window.getSelection ? window.getSelection() : null;
          if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
          const range = sel.getRangeAt(0);
          const node = range.commonAncestorContainer;
          const el = node && node.nodeType === 1 ? node : (node ? node.parentElement : null);
          if (el && ((el.closest && el.closest('input, textarea, #' + HOST_ID)) || el.isContentEditable)) return null;
          const text = String(sel.toString() || '').replace(/\s+/g, ' ').trim();
          if (!text || text.length > MAX_SELECTION) return null;
          const rects = range.getClientRects();
          const rect = rects && rects.length ? rects[rects.length - 1] : range.getBoundingClientRect();
          if (!rect || (rect.width === 0 && rect.height === 0)) return null;
          return { text, rect };
        } catch (_) { return null; }
      };

      const buildBubble = (text, rect) => {
        hideBubble();
        const el = document.createElement('div');
        el.id = HOST_ID;
        el.style.cssText = 'all: initial; position: fixed; z-index: 2147483647; left: 0; top: 0; width: 0; height: 0;';
        const shadow = el.attachShadow ? el.attachShadow({ mode: 'open' }) : null;
        if (!shadow) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-satrine-explain', '1');
        btn.setAttribute('aria-label', 'Explain this in simple words');
        btn.title = 'Explain this in simple words';
        btn.textContent = 'Explain it';
        btn.style.cssText = 'all: initial; box-sizing: border-box; position: fixed; display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 9px 16px; border: 2px solid #59b8ee; border-radius: 999px; background: #12283d; color: #ffffff; font-family: "Segoe UI", system-ui, Arial, sans-serif; font-size: 15px; font-weight: 700; line-height: 1.1; letter-spacing: 0; text-align: left; white-space: nowrap; cursor: pointer; box-shadow: 0 8px 24px rgba(0, 0, 0, .45); pointer-events: auto; user-select: none; -webkit-user-select: none;';
        const glyph = document.createElement('span');
        glyph.setAttribute('aria-hidden', 'true');
        glyph.textContent = '?';
        glyph.style.cssText = 'all: initial; display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: #ffb454; color: #12283d; font-family: "Segoe UI", system-ui, Arial, sans-serif; font-size: 15px; font-weight: 800; line-height: 1;';
        btn.insertBefore(glyph, btn.firstChild);
        btn.addEventListener('focus', () => { btn.style.outline = '3px solid #ffd166'; btn.style.outlineOffset = '2px'; });
        btn.addEventListener('blur', () => { btn.style.outline = 'none'; });
        btn.addEventListener('mousedown', (event) => { event.preventDefault(); event.stopPropagation(); });
        btn.addEventListener('click', (event) => {
          // Only a real click from the user opens the dialog. A page script cannot press this button.
          if (!event.isTrusted) return;
          event.preventDefault();
          event.stopPropagation();
          const textToSend = text;
          hideBubble();
          try { const sel = window.getSelection ? window.getSelection() : null; if (sel) sel.removeAllRanges(); } catch (_) { /* ignore */ }
          try { ipcRenderer.send('explain:request', { text: textToSend }); } catch (_) { /* ignore */ }
        });
        shadow.appendChild(btn);
        document.documentElement.appendChild(el);
        const size = btn.getBoundingClientRect();
        const boxW = size.width || 150;
        const boxH = size.height || 40;
        const margin = 8;
        const left = Math.min(Math.max(margin, rect.left), Math.max(margin, window.innerWidth - boxW - margin));
        let top = rect.bottom + 8;
        if (top + boxH + margin > window.innerHeight) top = rect.top - boxH - 8;
        if (top < margin) top = Math.min(Math.max(margin, rect.bottom + 8), Math.max(margin, window.innerHeight - boxH - margin));
        btn.style.left = Math.round(left) + 'px';
        btn.style.top = Math.round(top) + 'px';
        host = el;
        button = btn;
      };

      const scheduleCheck = () => {
        if (pendingCheck) clearTimeout(pendingCheck);
        pendingCheck = setTimeout(() => {
          pendingCheck = 0;
          if (!explainOn) { hideBubble(); return; }
          const picked = selectedText();
          if (!picked) { hideBubble(); return; }
          if (host && button && host.isConnected && host.dataset.text === picked.text) return;
          buildBubble(picked.text, picked.rect);
          if (host) host.dataset.text = picked.text;
        }, 30);
      };

      document.addEventListener('mouseup', (event) => {
        if (!explainOn) return;
        if (event.button === 2) { hideBubble(); return; }
        scheduleCheck();
      }, true);
      document.addEventListener('keyup', (event) => {
        if (!explainOn) return;
        if (event.shiftKey || event.key === 'Shift' || (event.ctrlKey && String(event.key || '').toLowerCase() === 'a')) scheduleCheck();
      }, true);
      document.addEventListener('mousedown', (event) => {
        if (!host) return;
        try { if (event.composedPath && event.composedPath().includes(host)) return; } catch (_) { /* ignore */ }
        hideBubble();
      }, true);
      document.addEventListener('contextmenu', () => { hideBubble(); }, true);
      document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && host) hideBubble(); }, true);
      window.addEventListener('scroll', () => hideBubble(), true);
      window.addEventListener('resize', () => hideBubble(), true);
      document.addEventListener('selectionchange', () => {
        if (!explainOn || !host) return;
        if (!selectedText()) hideBubble();
      }, true);

      const applyExplainState = (next) => {
        explainOn = Boolean(next && next.enabled);
        if (!explainOn) hideBubble();
      };
      ipcRenderer.on('explain:config', (_event, next) => applyExplainState(next));
      try {
        Promise.resolve(ipcRenderer.invoke('explain:state')).then((next) => applyExplainState(next)).catch(() => {});
      } catch (_) { /* ignore */ }
    }
  } catch (_) { /* never break page scripts */ }

  // --- SATRINE Advanced Mode: page-side helpers (display, cookie banners, media, scroll sync) ---
  // Runs only in top-level http(s) pages. Nothing here talks to any server: every message goes to
  // the browser's own main process.
  try {
    const isTopWeb = (() => { try { return window.top === window && /^https?:$/.test(location.protocol); } catch (_) { return false; } })();
    if (isTopWeb) {
      const { ipcRenderer } = require('electron');

      // 1. Universal Display: one managed style element per page.
      const applyDisplay = (payload) => {
        try {
          const css = payload && typeof payload.css === 'string' ? payload.css : '';
          let style = document.getElementById('satrine-adv-display');
          if (!css) { if (style) style.remove(); return; }
          if (!style) {
            style = document.createElement('style');
            style.id = 'satrine-adv-display';
            (document.head || document.documentElement).appendChild(style);
          }
          if (style.textContent !== css) style.textContent = css;
        } catch (_) { /* ignore */ }
      };
      ipcRenderer.on('adv-display', (_event, payload) => { try { applyDisplay(payload); } catch (_) { /* ignore */ } });

      // 2. Cookie Control: detect a consent banner and press one real button in it.
      const textOf = (el) => String((el && (el.innerText || el.textContent || el.value)) || '').replace(/\s+/g, ' ').trim();
      const isVisible = (el) => {
        try {
          if (!el || !el.isConnected) return false;
          const r = el.getBoundingClientRect();
          if (r.width < 24 || r.height < 10) return false;
          const s = getComputedStyle(el);
          return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
        } catch (_) { return false; }
      };
      const BTN_SEL = 'button, [role="button"], input[type="button"], input[type="submit"], a';
      const CONSENT_HINT = /(cookie|consent|gdpr|tracking|trackers|personali[sz]ed ads|data protection)/i;
      const REJECT_RE = /(reject|decline|deny|refuse|disagree|only necessary|necessary only|necessary cookies|use necessary|allow necessary|accept necessary|essential only|only essential|strictly necessary|continue without accepting|do not accept|don't accept|no,? thanks)/i;
      const NECESSARY_RE = /(only necessary|necessary only|necessary cookies only|use necessary|allow necessary|accept necessary|essential only|only essential|strictly necessary)/i;
      const ACCEPT_RE = /^(accept|allow|agree|got it|i agree|accept all|allow all|accept cookies|ok)\b/i;
      const CLOSE_RE = /^(close|dismiss|×|x|✕)$/i;
      const findBanner = () => {
        const candidates = [];
        const roots = document.querySelectorAll('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="gdpr" i], [class*="gdpr" i], [aria-label*="cookie" i], [aria-label*="consent" i], [role="dialog"], [role="alertdialog"]');
        for (const el of roots) {
          if (candidates.length > 60) break;
          if (!isVisible(el)) continue;
          const text = textOf(el);
          if (!CONSENT_HINT.test(text) || text.length > 5000) continue;
          const btns = [...el.querySelectorAll(BTN_SEL)].filter((b) => isVisible(b) && textOf(b).length > 0 && textOf(b).length <= 60);
          if (btns.length < 2) continue;
          const rect = el.getBoundingClientRect();
          candidates.push({ el, btns, area: rect.width * rect.height });
        }
        // The smallest element that still holds the banner buttons is the banner itself.
        candidates.sort((a, b) => a.area - b.area);
        return candidates[0] || null;
      };
      const pickButton = (banner, choice) => {
        const norm = banner.btns.map((el) => ({ el, t: textOf(el).replace(/[.!\u2026]+$/g, '').trim() }));
        const match = (re) => norm.find((b) => re.test(b.t)) || null;
        if (choice === 'accept') return match(ACCEPT_RE) || match(/accept all|allow all|accept cookies/i);
        if (choice === 'reject') return match(REJECT_RE) || null;
        if (choice === 'necessary') return match(NECESSARY_RE) || match(REJECT_RE) || null;
        if (choice === 'close') return match(CLOSE_RE) || null;
        return null;
      };
      const applyConsent = (banner, choice) => new Promise((resolve) => {
        if (!banner) { resolve({ ok: false, clicked: '', bannerGone: true, buttonCount: 0 }); return; }
        const target = pickButton(banner, choice);
        if (!target) { resolve({ ok: false, clicked: '', bannerGone: !isVisible(banner.el), buttonCount: banner.btns.length }); return; }
        const clicked = target.t;
        try { target.el.click(); } catch (_) { /* ignore */ }
        setTimeout(() => { resolve({ ok: true, clicked, bannerGone: !isVisible(banner.el), buttonCount: banner.btns.length }); }, 350);
      });
      let consentMode = 'ask';
      const autoDone = new WeakSet();
      const runConsent = async (mode) => {
        const banner = findBanner();
        ipcRenderer.send('adv:consent-detected', { banner: Boolean(banner), mode, buttons: banner ? banner.btns.map((b) => textOf(b).slice(0, 40)) : [] });
        if (!banner || mode === 'ask' || autoDone.has(banner.el)) return;
        autoDone.add(banner.el);
        const choice = mode === 'allow' ? 'accept' : mode;
        const result = await applyConsent(banner, choice);
        ipcRenderer.send('adv:consent-result', { auto: true, choice, mode, result });
      };
      ipcRenderer.on('adv-consent-mode', (_event, payload) => {
        consentMode = payload && payload.mode ? String(payload.mode) : 'ask';
        runConsent(consentMode).catch(() => {});
      });
      ipcRenderer.on('adv-consent-scan', () => { runConsent(consentMode).catch(() => {}); });
      ipcRenderer.on('adv-consent-apply', async (_event, payload) => {
        const id = payload && payload.id;
        const choice = String((payload && payload.choice) || 'necessary');
        const banner = findBanner();
        const result = await applyConsent(banner, choice);
        ipcRenderer.send('adv:consent-result', { id, manual: true, choice, result });
      });
      const scheduleConsent = () => {
        [900, 2600, 5200].forEach((ms) => setTimeout(() => {
          try { if (document.visibilityState !== 'hidden') runConsent(consentMode).catch(() => {}); } catch (_) { /* ignore */ }
        }, ms));
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scheduleConsent, { once: true });
      else scheduleConsent();

      // 3. Media Studio: report the page media element and act on its real controls.
      const pickMedia = () => {
        const list = [...document.querySelectorAll('video, audio')].filter((m) => { try { return m.isConnected && (m.currentSrc || m.src || m.readyState > 0); } catch (_) { return false; } });
        if (!list.length) return null;
        list.sort((a, b) => {
          const av = a.tagName === 'VIDEO' ? 1 : 0;
          const bv = b.tagName === 'VIDEO' ? 1 : 0;
          if (av !== bv) return bv - av;
          const aArea = a.clientWidth * a.clientHeight;
          const bArea = b.clientWidth * b.clientHeight;
          if (aArea !== bArea) return bArea - aArea;
          return (b.duration || 0) - (a.duration || 0);
        });
        return list[0];
      };
      const mediaSnapshot = () => {
        const m = pickMedia();
        if (!m) return null;
        const md = navigator.mediaSession && navigator.mediaSession.metadata ? navigator.mediaSession.metadata : null;
        const tracks = m.tagName === 'VIDEO' && m.textTracks ? [...m.textTracks] : [];
        const activeTrack = tracks.find((t) => t.mode === 'showing');
        const art = md && md.artwork && md.artwork.length ? md.artwork[0].src : '';
        return {
          title: (md && md.title) || document.title || 'Playing media', artist: (md && md.artist) || '', artwork: art, site: location.hostname,
          playing: !m.paused && !m.ended, paused: m.paused, muted: Boolean(m.muted || m.volume === 0), volume: Number(m.volume) || 0, rate: Number(m.playbackRate) || 1,
          currentTime: Number(m.currentTime) || 0, duration: Number.isFinite(m.duration) ? m.duration : 0, video: m.tagName === 'VIDEO', audioOnly: m.tagName === 'AUDIO',
          subtitles: tracks.map((t) => t.label || t.language || 'Track'), subtitleActive: activeTrack ? (activeTrack.label || activeTrack.language || 'Track') : '',
        };
      };
      let lastMediaKey = '';
      setInterval(() => {
        try {
          if (document.visibilityState === 'hidden') return;
          const snap = mediaSnapshot();
          if (!snap) { lastMediaKey = ''; return; }
          const key = JSON.stringify(snap);
          if (key !== lastMediaKey) { lastMediaKey = key; ipcRenderer.send('adv:media-state', snap); }
        } catch (_) { /* ignore */ }
      }, 1000);
      ipcRenderer.on('adv:media-cmd', (_event, payload) => {
        try {
          const m = pickMedia();
          if (!m) return;
          const action = String((payload && payload.action) || '');
          const value = payload ? payload.value : undefined;
          if (action === 'play') m.play().catch(() => {});
          else if (action === 'pause') m.pause();
          else if (action === 'toggle') { if (m.paused) m.play().catch(() => {}); else m.pause(); }
          else if (action === 'mute') m.muted = !m.muted;
          else if (action === 'set-muted') m.muted = Boolean(value);
          else if (action === 'volume') m.volume = Math.max(0, Math.min(1, Number(value) || 0));
          else if (action === 'rate') m.playbackRate = Math.max(0.25, Math.min(4, Number(value) || 1));
          else if (action === 'seek') m.currentTime = Math.max(0, Number(value) || 0);
          else if (action === 'seek-by') m.currentTime = Math.max(0, Math.min(m.duration || 1e9, m.currentTime + (Number(value) || 0)));
          else if (action === 'subtitle-next' || action === 'subtitle-off') {
            if (m.tagName === 'VIDEO' && m.textTracks && m.textTracks.length) {
              const tracks = [...m.textTracks];
              const cur = tracks.findIndex((t) => t.mode === 'showing');
              tracks.forEach((t) => { try { t.mode = 'disabled'; } catch (_) { /* ignore */ } });
              if (action === 'subtitle-next') { const next = tracks[(cur + 1) % tracks.length]; try { next.mode = 'showing'; } catch (_) { /* ignore */ } }
            }
          }
          // Send the new state at once: a hidden tab does not run the one-second timer above,
          // and the floating remote must show the result of the command it just sent.
          const snap = mediaSnapshot();
          if (snap) { lastMediaKey = JSON.stringify(snap); ipcRenderer.send('adv:media-state', snap); }
          else lastMediaKey = '';
        } catch (_) { /* ignore */ }
      });
      let autoPip = false;
      ipcRenderer.on('adv-media-prefs', (_event, prefs) => { autoPip = Boolean(prefs && prefs.autoPip); });
      document.addEventListener('visibilitychange', () => {
        // Keep the floating remote current when this tab goes to the background or comes back.
        try {
          const snap = mediaSnapshot();
          if (snap) { lastMediaKey = JSON.stringify(snap); ipcRenderer.send('adv:media-state', snap); }
        } catch (_) { /* ignore */ }
        // Best effort: Chromium may refuse Picture-in-Picture when the page did not get a click.
        if (document.visibilityState !== 'hidden' || !autoPip) return;
        try {
          const v = [...document.querySelectorAll('video')].find((x) => !x.paused && x.readyState > 0);
          if (v && !document.pictureInPictureElement && v.requestPictureInPicture) v.requestPictureInPicture().catch(() => {});
        } catch (_) { /* ignore */ }
      });

      // 4. MultiView: optional synchronized scrolling.
      let scrollSync = false;
      let scrollGroup = 'multi';
      let applyingScroll = false;
      ipcRenderer.on('adv-scroll-sync', (_event, payload) => { scrollSync = Boolean(payload && payload.on); scrollGroup = String((payload && payload.group) || 'multi'); });
      let scrollPending = false;
      window.addEventListener('scroll', () => {
        if (!scrollSync || applyingScroll || scrollPending) return;
        scrollPending = true;
        requestAnimationFrame(() => {
          scrollPending = false;
          try {
            const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
            ipcRenderer.send('adv-scroll-msg', { group: scrollGroup, ratio: Math.max(0, Math.min(1, window.scrollY / max)) });
          } catch (_) { /* ignore */ }
        });
      }, { passive: true });
      ipcRenderer.on('adv-scroll-apply', (_event, payload) => {
        if (!scrollSync) return;
        applyingScroll = true;
        try {
          const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          window.scrollTo(0, Math.round(max * Math.max(0, Math.min(1, Number(payload && payload.ratio) || 0))));
        } catch (_) { /* ignore */ }
        setTimeout(() => { applyingScroll = false; }, 90);
      });

      // 5. Mouse gestures: right-button drags on the page go to the browser UI (app/advanced.js),
      //    which owns the gesture map and the actions. A drag also hides the page context menu.
      let gestureModeOn = false;
      try {
        ipcRenderer.on('adv-gesture-mode', (_event, payload) => { gestureModeOn = Boolean(payload && payload.enabled); });
      } catch (_) { /* ignore */ }
      let gestureStart = null;
      let gestureDragged = false;
      let suppressMenuUntil = 0;
      const GESTURE_MIN_PX = 70;
      const GESTURE_TRAIL_PX = 8;
      // A blue trail and dot follow the right-button drag so the user sees the gesture being drawn.
      // The overlay is one SVG layer that ignores pointer events and is removed when the drag ends.
      let trail = null;
      function trailPoint(x, y) {
        if (!trail) {
          try {
            const ns = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(ns, 'svg');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.cssText = 'position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;pointer-events:none!important;z-index:2147483647!important;margin:0!important;padding:0!important;overflow:hidden!important;';
            const path = document.createElementNS(ns, 'path');
            path.style.cssText = 'fill:none!important;stroke:#3b82f6!important;stroke-width:5px!important;stroke-linecap:round!important;stroke-linejoin:round!important;filter:drop-shadow(0 0 4px rgba(0,0,0,.55))!important;';
            const dot = document.createElementNS(ns, 'circle');
            dot.setAttribute('r', '7');
            dot.style.cssText = 'fill:#3b82f6!important;stroke:#ffffff!important;stroke-width:2px!important;';
            svg.appendChild(path);
            svg.appendChild(dot);
            (document.documentElement || document.body).appendChild(svg);
            trail = { svg, path, dot, points: [] };
          } catch (_) { trail = null; return; }
        }
        try {
          const points = trail.points;
          points.push([Math.round(x), Math.round(y)]);
          if (points.length > 96) points.shift();
          trail.path.setAttribute('d', points.map((p, i) => `${i ? 'L' : 'M'} ${p[0]} ${p[1]}`).join(' '));
          trail.dot.setAttribute('cx', String(Math.round(x)));
          trail.dot.setAttribute('cy', String(Math.round(y)));
        } catch (_) { /* ignore */ }
      }
      function trailClear() {
        if (trail) { try { trail.svg.remove(); } catch (_) { /* ignore */ } }
        trail = null;
      }
      window.addEventListener('mousedown', (event) => {
        if (!gestureModeOn || event.button !== 2 || !event.isTrusted) return;
        gestureStart = { x: event.clientX, y: event.clientY };
        gestureDragged = false;
        try { ipcRenderer.send('adv:gesture', { phase: 'start', x: event.clientX, y: event.clientY }); } catch (_) { /* ignore */ }
      }, true);
      window.addEventListener('mousemove', (event) => {
        if (!gestureStart || !(event.buttons & 2)) return;
        const dx = event.clientX - gestureStart.x;
        const dy = event.clientY - gestureStart.y;
        if (!gestureDragged && Math.max(Math.abs(dx), Math.abs(dy)) >= GESTURE_TRAIL_PX) trailPoint(gestureStart.x, gestureStart.y);
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= GESTURE_TRAIL_PX) trailPoint(event.clientX, event.clientY);
        if (Math.max(Math.abs(dx), Math.abs(dy)) >= GESTURE_MIN_PX) {
          gestureDragged = true;
          suppressMenuUntil = Date.now() + 700;
        }
      }, true);
      window.addEventListener('mouseup', (event) => {
        if (event.button !== 2 || !gestureStart || !event.isTrusted) return;
        const moved = gestureDragged || Math.max(Math.abs(event.clientX - gestureStart.x), Math.abs(event.clientY - gestureStart.y)) >= GESTURE_MIN_PX;
        gestureStart = null;
        gestureDragged = false;
        trailClear();
        if (!moved) {
          try { ipcRenderer.send('adv:gesture', { phase: 'cancel' }); } catch (_) { /* ignore */ }
          return;
        }
        suppressMenuUntil = Date.now() + 700;
        try { ipcRenderer.send('adv:gesture', { phase: 'end', x: event.clientX, y: event.clientY }); } catch (_) { /* ignore */ }
      }, true);
      window.addEventListener('contextmenu', (event) => {
        if (gestureModeOn && Date.now() < suppressMenuUntil) { suppressMenuUntil = 0; event.preventDefault(); event.stopPropagation(); }
      }, true);
      window.addEventListener('blur', () => {
        trailClear();
        if (!gestureStart) return;
        gestureStart = null;
        gestureDragged = false;
        try { ipcRenderer.send('adv:gesture', { phase: 'cancel' }); } catch (_) { /* ignore */ }
      });

      // 6. Crash restore: send the scroll position and typed form text to the browser process, in
      //    memory only. After a page process stops and the tab reloads, the browser sends this back
      //    to put the scroll position and typed text in place again. Password fields are never sent.
      let pageStateTimer = null;
      let pageStateLast = '';
      function fieldSelector(el) {
        if (!el || el.nodeType !== 1) return '';
        const esc = (v) => (window.CSS && typeof window.CSS.escape === 'function' ? window.CSS.escape(v) : String(v).replace(/[^A-Za-z0-9_-]/g, '\\$&'));
        if (el.id && document.querySelectorAll(`#${esc(el.id)}`).length === 1) return `#${esc(el.id)}`;
        const parts = [];
        let node = el;
        let depth = 0;
        while (node && node.nodeType === 1 && node !== document.documentElement && depth < 8) {
          let part = node.tagName.toLowerCase();
          if (node.id && document.querySelectorAll(`#${esc(node.id)}`).length === 1) { parts.unshift(`#${esc(node.id)}`); break; }
          const parent = node.parentElement;
          if (parent) {
            const same = [...parent.children].filter((c) => c.tagName === node.tagName);
            if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
          }
          parts.unshift(part);
          node = node.parentElement;
          depth += 1;
        }
        return parts.join(' > ');
      }
      function formFieldsSnapshot() {
        const out = [];
        try {
          for (const el of document.querySelectorAll('input, textarea')) {
            if (out.length >= 40) break;
            if (el.disabled || el.readOnly) continue;
            if (el.tagName === 'INPUT') {
              const type = String(el.type || 'text').toLowerCase();
              // Passwords, checkboxes, files and other input types are never sent.
              if (!['text', 'search', 'email', 'url', 'tel', 'number'].includes(type)) continue;
            }
            let value = '';
            try { value = String(el.value || ''); } catch (_) { continue; }
            if (!value || value === String(el.defaultValue || '')) continue;
            const path = fieldSelector(el);
            if (!path) continue;
            out.push({ path, value: value.slice(0, 500) });
          }
        } catch (_) { /* ignore */ }
        return out;
      }
      function sendPageState() {
        pageStateTimer = null;
        try {
          if (!/^https?:$/i.test(location.protocol)) return;
          const snap = { url: location.href, scrollY: Math.round(window.scrollY || 0), fields: formFieldsSnapshot() };
          const key = JSON.stringify(snap);
          if (key === pageStateLast) return;
          pageStateLast = key;
          ipcRenderer.send('page:state-snapshot', snap);
        } catch (_) { /* ignore */ }
      }
      function schedulePageState(delay) {
        if (pageStateTimer) return;
        pageStateTimer = setTimeout(sendPageState, delay);
      }
      window.addEventListener('scroll', () => schedulePageState(400), { passive: true });
      const isFormField = (t) => Boolean(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'));
      window.addEventListener('input', (event) => { if (isFormField(event.target)) schedulePageState(500); }, true);
      window.addEventListener('change', (event) => { if (isFormField(event.target)) schedulePageState(500); }, true);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden') return;
        if (pageStateTimer) { clearTimeout(pageStateTimer); pageStateTimer = null; }
        sendPageState();
      });
      // Put typed text and the scroll position back once after a crash reload.
      let restoreApplied = '';
      ipcRenderer.on('page:restore-state', (_event, payload) => {
        try {
          if (!payload || typeof payload !== 'object') return;
          const url = String(location.href || '');
          if (restoreApplied === url) return;
          restoreApplied = url;
          const fields = Array.isArray(payload.fields) ? payload.fields : [];
          for (const item of fields) {
            if (!item || typeof item.path !== 'string' || typeof item.value !== 'string') continue;
            let el = null;
            try { el = document.querySelector(item.path); } catch (_) { el = null; }
            if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') || el.disabled || el.readOnly) continue;
            if (el.tagName === 'INPUT' && String(el.type || '').toLowerCase() === 'password') continue;
            try {
              const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
              setter.call(el, item.value);
              el.dispatchEvent(new Event('input', { bubbles: true }));
              el.dispatchEvent(new Event('change', { bubbles: true }));
            } catch (_) { try { el.value = item.value; } catch (__) { /* ignore */ } }
          }
          const y = Math.max(0, Math.round(Number(payload.scrollY) || 0));
          if (y > 0) {
            const jump = () => { try { window.scrollTo(0, y); } catch (_) { /* ignore */ } };
            requestAnimationFrame(jump);
            setTimeout(() => { try { if (window.scrollY === 0) jump(); } catch (_) { /* ignore */ } }, 350);
          }
        } catch (_) { /* ignore */ }
      });
    }
  } catch (_) { /* never break page scripts */ }
})();
