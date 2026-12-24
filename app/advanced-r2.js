'use strict';

/* SATRINE Advanced Mode - Release 2 panels: Extension Permissions, Interface Architect, Performance Profiles,
   Smart Containers, Universal Display. */
(() => {
  const R = window.SatrineAdvRegistry = window.SatrineAdvRegistry || { render: {}, actions: {}, changes: {}, inputs: {}, init: [] };
  let C = null;
  R.init.push((ctx) => { C = ctx; wireUiDragAndDrop(); });

  const CONTAINER_COLORS = ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'grey', 'orange', 'teal'];
  const CONTAINER_PRESETS = { personal: 'Personal', business: 'Business', work: 'Work', research: 'Research', shopping: 'Shopping', testing: 'Testing', temporary: 'Temporary' };
  const COLOR_HEX = { blue: '#5aa9ff', green: '#52d68a', yellow: '#ffd166', red: '#ff7b7b', purple: '#b18cff', pink: '#ff8fc7', cyan: '#5fe0e6', grey: '#93a1b3', orange: '#ffa94d', teal: '#38c7b0' };
  const DISPLAY_FONTS = { '': 'Website font', system: 'System font (Segoe UI)', serif: 'Serif (Georgia)', readable: 'Readable (Verdana)', mono: 'Monospace (Consolas)' };
  const DISPLAY_BACKGROUNDS = { '': 'Website background', default: 'Default for mode', sepia: 'Sepia paper', soft: 'Soft dark slate', black: 'Black', white: 'White' };
  const DISPLAY_PRESETS = {
    standard: { label: 'Standard', rule: { enabled: true, mode: 'off', fontFamily: '', fontSize: 100, zoom: 100, letterSpacing: 0, lineHeight: 0, contrast: 'normal', readingLayout: false, background: 'default' } },
    comfortable: { label: 'Comfortable', rule: { enabled: true, mode: 'off', fontFamily: 'readable', fontSize: 110, zoom: 100, letterSpacing: 0.4, lineHeight: 1.7, contrast: 'normal', readingLayout: false, background: 'default' } },
    'high-contrast': { label: 'High Contrast', rule: { enabled: true, mode: 'off', fontFamily: 'system', fontSize: 112, zoom: 100, letterSpacing: 0.5, lineHeight: 1.7, contrast: 'high', readingLayout: false, background: 'default' } },
    night: { label: 'Night Reading', rule: { enabled: true, mode: 'dark', fontFamily: 'serif', fontSize: 106, zoom: 100, letterSpacing: 0.3, lineHeight: 1.7, contrast: 'normal', readingLayout: true, background: 'default' } },
    custom: { label: 'Custom', rule: null },
  };
  const SHORTCUT_ACTIONS = { 'open-advanced': 'Open Advanced Control Center', 'open-palette': 'Open Quick Commands', 'open-site-control': 'Open Site Control Center', 'open-trackers': 'Open Tracker Intelligence', 'open-tabs': 'Open Tab Command', 'open-bookmarks-intel': 'Open Bookmark Intelligence', 'open-cookies': 'Open Cookie Control', 'open-extensions-adv': 'Open Extension Permissions', 'open-interface': 'Open Interface Architect', 'open-performance': 'Open Performance Profiles', 'open-containers': 'Open Smart Containers', 'open-display': 'Open Universal Display', 'open-multiview': 'Open MultiView', 'open-session-vault': 'Open Session Vault', 'open-media': 'Open Media Studio', 'open-connection': 'Open Connection Inspector', 'toggle-vertical-tabs': 'Toggle vertical tabs', 'hibernate-background': 'Hibernate background tabs' };
  const GESTURES = [['left', 'Drag left'], ['right', 'Drag right'], ['up', 'Drag up'], ['down', 'Drag down'], ['down-right', 'Drag down and right'], ['down-left', 'Drag down and left']];
  const GESTURE_ACTIONS = { '': 'Do nothing', back: 'Back', forward: 'Forward', 'new-tab': 'New tab', 'close-tab': 'Close tab', reload: 'Reload', 'duplicate-tab': 'Duplicate tab', 'copy-url': 'Copy page address', 'scroll-top': 'Scroll page to top', 'scroll-bottom': 'Scroll page to bottom' };
  const RESERVED_CHORDS = ['Ctrl+W', 'Ctrl+T', 'Ctrl+Q', 'Ctrl+Shift+T', 'F11', 'Ctrl+Shift+W', 'Alt+F4'];
  const UI_TOOLS = [['advanced-button', 'Advanced Control Center'], ['bookmarks-button', 'Bookmarks'], ['downloads-button', 'Downloads'], ['open-pdf-button', 'Open PDF'], ['torrents-button', 'Torrents'], ['private-button', 'Private tab'], ['ai-button', 'Satrine AI'], ['what-happened-button', 'What just happened?'], ['voice-button', 'Voice'], ['tor-button', 'Tor shield']];
  const TAB_MENU_ITEMS = [['new-tab', 'New Tab'], ['new-private', 'New Private Tab'], ['reload', 'Reload'], ['duplicate', 'Duplicate Tab'], ['pin', 'Pin Tab'], ['group', 'Group actions'], ['hibernate', 'Hibernate Tab'], ['reopen', 'Reopen Closed Tab'], ['close', 'Close Tab'], ['close-others', 'Close Other Tabs'], ['close-right', 'Close Tabs to the Right']];
  const cleanHost = (value) => {
    let raw = String(value || '').trim().toLowerCase();
    if (!raw) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//.test(raw)) raw = `https://${raw}`;
    try { const u = new URL(raw); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch (_) { return ''; }
  };

  // =====================================================================
  // 06 - Extension Permissions
  // =====================================================================
  R.render.extensions = () => {
    const S = C.S; if (!S) return C.frame('extensions', C.empty('Loading...'));
    const rows = (S.extensions && S.extensions.rows) || [];
    const cats = (S.extensions && S.extensions.categories) || {};
    const errs = (S.extensions && S.extensions.errors) || [];
    const listHtml = rows.map((r) => {
      const perms = (r.permissions || []).slice(0, 12).map((p) => C.pill(p.label + (p.risk === 'high' ? ' (powerful)' : ''), p.risk === 'high' ? 'warn' : (p.risk === 'medium' ? 'info' : ''))).join(' ') + ((r.permissions || []).length > 12 ? ` ${C.pill(`+${r.permissions.length - 12} more`)}` : '');
      const warnings = (r.warnings || []).map((w) => `<div class="adv-danger-note" style="margin-top:5px">⚠ ${C.h(w)}</div>`).join('');
      return `<div class="adv-item" style="align-items:flex-start;flex-direction:column;gap:6px">
        <div class="adv-row" style="width:100%"><div class="adv-grow"><span class="adv-title" style="display:block">${C.h(r.name)} ${r.version ? `<span class="adv-muted">v${C.h(r.version)}</span>` : ''}</span>
          <span class="adv-sub" style="display:block;white-space:normal">${C.h(r.path)}${r.id ? ` · ID ${C.h(r.id)}` : ''}</span></div>
          <div class="adv-row" style="gap:4px">${r.enabled ? C.pill('Enabled', 'ok') : (r.disabled ? C.pill('Disabled by you', 'warn') : C.pill('Not loaded', 'bad'))}${r.error ? C.pill('Error', 'bad') : ''}${r.risk === 'high' ? C.pill('Broad access', 'warn') : C.pill('Risk: ' + (r.risk || 'low'))}${C.pill('v' + (r.manifestVersion || '?'))}</div></div>
        ${r.error ? `<div class="adv-danger-note">${C.h(r.error)}</div>` : ''}${warnings}
        <div class="adv-row" style="gap:4px">${C.pill('Category: ' + (cats[r.category] || r.category || 'Other'))}${r.broad ? C.pill('All websites', 'warn') : ''}${r.contentAllSites ? C.pill('Scripts on all websites', 'warn') : ''}</div>
        <div class="adv-row" style="gap:4px">${perms || '<span class="adv-hint">No extra permissions are listed in its manifest.</span>'}</div>
        <p class="adv-hint" style="margin:0">${C.h(r.siteAccess || '')} ${C.h(r.updateStatus || '')}</p>
        <div class="adv-row">
          <select class="adv-select" data-adv-change="ext-category" data-path="${C.attr(r.path)}" aria-label="Extension category">${Object.entries(cats).map(([id, label]) => `<option value="${id}"${r.category === id ? ' selected' : ''}>${C.h(label)}</option>`).join('')}</select>
          ${r.enabled ? C.btn('Disable', 'ext-toggle', { path: r.path, enabled: 0 }, 'small') : C.btn('Enable', 'ext-toggle', { path: r.path, enabled: 1 }, 'small primary')}
          ${C.btn('Reload', 'ext-reload', { path: r.path }, 'small')}${C.btn('Remove from SATRINE', 'ext-remove', { path: r.path }, 'small danger')}
        </div>
      </div>`;
    }).join('');
    const extraErrors = errs.filter((e) => !rows.some((r) => r.path === e.path)).map((e) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(e.path)}</span><span class="adv-sub" style="display:block;white-space:normal">${C.h(e.message)}</span></span></li>`).join('');
    const body = `<div class="adv-danger-note" style="margin-bottom:9px"><strong>What the browser engine supports.</strong> SATRINE lists real installed extensions from Electron and shows the permissions written in each extension's manifest. Electron does not let a browser limit an extension to chosen websites, grant temporary permissions, or report each extension's CPU and memory. Those controls are not shown because they cannot work here. Disable unloads the extension; Enable loads it again. Removing an extension from SATRINE does not delete its folder.</div>
      ${C.section(`Installed extensions (${rows.length})`, listHtml ? `<div class="adv-list flat">${listHtml}</div>` : C.empty('No extensions are installed. Add an unpacked extension folder in Settings, Extensions.'), 'Real extension list from the browser session')}
      ${extraErrors ? C.section('Other extension errors', `<ul class="adv-list">${extraErrors}</ul>`) : ''}
      <p class="adv-hint">Unpacked extensions do not update by themselves. To update one, replace its files and choose Reload. Extension settings apply to the SATRINE profile on this computer. Private tabs use a separate session without your extensions.</p>`;
    return C.frame('extensions', body, { wide: true });
  };
  R.actions['ext-toggle'] = async (ds) => {
    const enable = String(ds.enabled) === '1';
    const res = await C.call('extSetEnabled', { path: ds.path, enabled: enable }, { quiet: true });
    C.toast(res.ok ? (enable ? 'Extension enabled.' : 'Extension disabled.') : (res.error || 'The extension could not be changed.'), res.ok ? 'success' : 'error');
  };
  R.actions['ext-reload'] = async (ds) => { const res = await C.call('extReload', { path: ds.path }, { quiet: true }); C.toast(res.ok ? 'Extension reloaded.' : (res.error || 'Reload failed.'), res.ok ? 'success' : 'error'); };
  R.actions['ext-remove'] = (ds) => C.confirmAsk({ title: 'Remove this extension from SATRINE?', message: `The extension at ${ds.path} is unloaded and removed from the extension list. Its folder on the disk is not deleted.`, confirmLabel: 'Remove extension', onYes: async () => { const res = await C.call('extRemove', { path: ds.path, confirm: true }, { quiet: true }); if (!res.ok) C.toast(res.error || 'Remove failed.', 'error'); C.openTool('extensions'); } });
  R.changes['ext-category'] = async (value, ds) => { await C.call('extSetCategory', { path: ds.path, category: value }, { quiet: true }); };

  // =====================================================================
  // 07 - Interface Architect
  // =====================================================================
  function currentCfg() { const cur = C.uiConfig(); return cur ? cur.config : null; }
  function saveUi(mutator, opts = {}) {
    const cur = currentCfg(); if (!cur) return Promise.resolve();
    const cfg = JSON.parse(JSON.stringify(cur));
    mutator(cfg);
    C.st.uiUndo.push(JSON.stringify(cur));
    if (C.st.uiUndo.length > 20) C.st.uiUndo.shift();
    return C.call('uiSave', { config: cfg }, { quiet: true }).then((res) => { if (!res.ok) C.toast(res.error || 'The interface change failed.', 'error'); else if (opts.toast) C.toast(opts.toast, 'success'); });
  }
  function chordConflict(chord, actionId, cfg) {
    const own = { 'open-advanced': 'Ctrl+Shift+E', 'open-palette': 'Ctrl+Shift+P' };
    if (RESERVED_CHORDS.includes(chord)) return 'That combination belongs to a fixed browser shortcut.';
    for (const [id, value] of Object.entries(cfg.shortcuts || {})) {
      if (id !== actionId && value === chord) return `That combination is already used by “${SHORTCUT_ACTIONS[id] || id}”.`;
    }
    return '';
  }
  R.actions['ui-chord-captured'] = async (chord, target) => {
    const cfg = currentCfg(); if (!cfg || !target) return;
    const actionId = target.actionId;
    const conflict = chordConflict(chord, actionId, cfg);
    if (conflict) { C.toast(conflict, 'error'); C.ui.renderModal(); return; }
    await saveUi((c) => { c.shortcuts[actionId] = chord; });
    C.toast(`Shortcut for “${SHORTCUT_ACTIONS[actionId] || actionId}” set to ${chord}.`, 'success');
  };
  function uiUndoPush(cfg) { C.st.uiUndo.push(JSON.stringify(cfg)); if (C.st.uiUndo.length > 20) C.st.uiUndo.shift(); }
  R.render.interface = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('interface', C.empty('Loading...'));
    const cur = C.uiConfig(); if (!cur) return C.frame('interface', C.empty('No interface layout data.'));
    const cfg = cur.config;
    const layouts = (S.ui && S.ui.layouts) || [];
    const recording = window.SatrineAdvanced && st.recordingChord ? st.recordingChord.actionId : '';
    const chips = (cfg.toolbarOrder || []).map((id, idx) => {
      const meta = UI_TOOLS.find((t) => t[0] === id); if (!meta) return '';
      const hidden = (cfg.hiddenTools || []).includes(id);
      return `<span class="adv-order-chip ${hidden ? 'off' : ''}" draggable="true" data-adv-drag="tool" data-tool="${id}" title="Drag to reorder. Double-click to show or hide.">
        <button type="button" class="adv-btn small icon" data-adv-action="ui-tool-toggle" data-tool="${id}" title="${hidden ? 'Show' : 'Hide'} ${C.attr(meta[1])}" aria-label="${hidden ? 'Show' : 'Hide'} ${C.attr(meta[1])}">${hidden ? '○' : '◉'}</button>
        <span>${C.h(meta[1])}</span>
        ${C.btn('◀', 'ui-tool-left', { tool: id }, 'small icon', 'title="Move left" aria-label="Move left"')}${C.btn('▶', 'ui-tool-right', { tool: id }, 'small icon', 'title="Move right" aria-label="Move right"')}
      </span>`;
    }).join('');
    const shortcutRows = Object.entries(SHORTCUT_ACTIONS).map(([id, label]) => `<div class="adv-shortcut-row"><span>${C.h(label)}</span><span class="adv-row" style="gap:4px"><button type="button" class="adv-input adv-shortcut-input grow ${recording === id ? 'adv-btn active' : ''}" data-adv-action="ui-chord-record" data-adv-action-id="${id}" title="Click, then press the new key combination">${recording === id ? 'Press keys… (Esc cancels)' : C.h(cfg.shortcuts[id] || 'Not set')}</button>${cfg.shortcuts[id] ? C.btn('Clear', 'ui-chord-clear', { actionId: id }, 'small') : ''}</span></div>`).join('');
    const gestureRows = GESTURES.map(([id, label]) => `<div class="adv-shortcut-row"><span>${C.h(label)}</span><select class="adv-select" data-adv-change="ui-gesture" data-gesture="${id}" aria-label="${C.attr(label)}">${Object.entries(GESTURE_ACTIONS).map(([aid, alabel]) => `<option value="${aid}"${(cfg.gestures[id] || '') === aid ? ' selected' : ''}>${C.h(alabel)}</option>`).join('')}</select></div>`).join('');
    const menuRows = TAB_MENU_ITEMS.map(([id, label]) => `<label class="adv-check" style="margin:2px 8px 2px 0"><input type="checkbox" data-adv-change="ui-tabmenu" data-id="${id}" ${(cfg.tabMenuHidden || []).includes(id) ? 'checked' : ''} ${['new-tab', 'close', 'reopen'].includes(id) ? 'disabled' : ''}> Hide “${C.h(label)}”</label>`).join('');
    const layoutRows = layouts.map((l) => `<li class="adv-item ${l.id === (S.ui && S.ui.activeLayoutId) ? 'selected' : ''}"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(l.name)}</span><span class="adv-sub" style="display:block">${l.id === 'default' ? 'Built-in layout' : 'Saved layout'}${l.id === (S.ui && S.ui.activeLayoutId) ? ' · in use' : ''}</span></span>${l.id === (S.ui && S.ui.activeLayoutId) ? C.pill('Active', 'ok') : C.btn('Use', 'ui-layout-load', { id: l.id }, 'small')}${l.id !== 'default' && l.id !== (S.ui && S.ui.activeLayoutId) ? C.btn('✕', 'ui-layout-delete', { id: l.id }, 'small icon danger', 'title="Delete layout" aria-label="Delete layout"') : ''}</li>`).join('');
    const body = `<div class="adv-section"><h3>Live preview ${C.pill('Layout: ' + C.h(cur.name), 'info')}${C.pill('Essential controls are always kept: Back, Forward, Reload, Home, address bar, New tab and Menu')}</h3>
      <p class="adv-hint">Every change below is applied to the browser window at once and saved in the active layout. Use Undo to step back.</p>
      <div class="adv-row" style="margin-top:6px">${C.btn('Undo last change', 'ui-undo', {}, 'small', st.uiUndo.length ? '' : 'disabled')}${C.btn('Restore default interface', 'ui-restore-default', {}, 'small')}${C.btn('Restore all defaults (reset layouts)', 'ui-restore-all', {}, 'small danger')}${C.btn('Open Themes dialog', 'ui-open-themes', {}, 'small')}</div></div>
      ${C.section('Saved layouts', `<ul class="adv-list">${layoutRows}</ul><div class="adv-row" style="margin-top:6px"><input id="adv-ui-newlayout" class="adv-input grow" type="text" maxlength="40" placeholder="Name for a new layout, e.g. Writing" aria-label="New layout name">${C.btn('Save current setup as new layout', 'ui-save-layout', {}, 'small primary')}</div>
        <div class="adv-row" style="margin-top:6px">${C.btn('Export configuration file', 'ui-export-file', {}, 'small')}${C.btn('Import configuration file', 'ui-import-file', {}, 'small')}</div>
        <p class="adv-hint">Export writes a JSON file with all layouts. Import adds the file's active layout as a new layout, or replaces the current one. You can keep up to 10 layouts.</p>`)}
      ${C.section('Toolbar buttons', `<div class="adv-tool-order" id="adv-tool-order">${chips}</div><p class="adv-hint">Drag a button to a new place, or use ◀ ▶. The ◉ button shows or hides a button. Essential navigation and recovery controls cannot be hidden.</p>`)}
      ${C.section('Panels and spacing', `
        <div class="adv-row"><label class="adv-check"><input type="checkbox" data-adv-change="ui-panel" data-panel="bookmarksBar" ${cfg.panels.bookmarksBar !== false ? 'checked' : ''}> Bookmarks bar</label>
        <label class="adv-check"><input type="checkbox" data-adv-change="ui-panel" data-panel="verticalSidebar" ${cfg.panels.verticalSidebar ? 'checked' : ''}> Vertical tab sidebar</label>
        <label class="adv-check"><input type="checkbox" data-adv-change="ui-panel" data-panel="multiviewBar" ${cfg.panels.multiviewBar !== false ? 'checked' : ''}> MultiView control bar</label></div>
        <div class="adv-row" style="margin-top:8px"><span class="adv-hint">Interface spacing</span>${C.seg([{ id: 'compact', label: 'Compact' }, { id: 'normal', label: 'Normal' }, { id: 'comfortable', label: 'Comfortable' }], cfg.spacing, 'ui-spacing')}
        <span class="adv-hint">Sidebar width</span><input class="adv-input num" type="number" min="180" max="360" step="4" value="${Number(cfg.sidebar.width) || 232}" data-adv-change="ui-sidebar-width" aria-label="Sidebar width in pixels"></div>`)}
      ${C.section('Custom accent color', `<div class="adv-row"><input id="adv-ui-accent" type="color" value="${C.attr(cfg.accent || '#5aa9ff')}" aria-label="Custom accent color" style="width:44px;height:30px;background:transparent;border:1px solid #33465b;border-radius:7px;padding:1px">${C.btn('Apply accent', 'ui-accent-apply', {}, 'small primary')}${C.btn('Use theme accent', 'ui-accent-clear', {}, 'small')}${cfg.accent ? C.pill('Custom accent: ' + C.attr(cfg.accent), 'info') : C.pill('Theme accent from Themes dialog')}</div><p class="adv-hint">A custom accent color changes buttons, highlights and active tabs in the browser window. Press “Use theme accent” to return to the accent of your chosen theme.</p>`)}
      ${C.section('Browser tab context menu', `<div class="adv-row">${menuRows}</div><p class="adv-hint">New Tab, Close Tab and Reopen Closed Tab are always kept in the tab menu so you can never lock yourself out.</p>`)}
      ${C.section('Keyboard shortcuts', `<div style="max-height:220px;overflow-y:auto">${shortcutRows}</div><p class="adv-hint">Click a shortcut, then press the new combination (for example Ctrl+Alt+T). Fixed browser shortcuts such as Ctrl+T, Ctrl+W and F11 cannot be replaced. Ctrl+Shift+P opens Quick Commands and Ctrl+Shift+E opens this Control Center by default. Shortcuts only work in Advanced Mode.</p>`)}
      ${C.section('Mouse gestures', `<label class="adv-check"><input type="checkbox" data-adv-change="ui-gestures-enabled" ${cfg.gesturesEnabled ? 'checked' : ''}> Enable mouse gestures in Advanced Mode</label><p class="adv-hint">Hold the right mouse button on a page, drag in a direction, then release. A plain right-click still opens the page menu.</p><div style="margin-top:5px">${gestureRows}</div>`)}`;
    return C.frame('interface', body, { wide: true });
  };
  R.actions['ui-tool-toggle'] = (ds) => saveUi((c) => { const s = new Set(c.hiddenTools || []); if (s.has(ds.tool)) s.delete(ds.tool); else s.add(ds.tool); c.hiddenTools = [...s]; });
  function moveTool(tool, dir) {
    return saveUi((c) => { const order = (c.toolbarOrder || []).slice(); const i = order.indexOf(tool); if (i < 0) return; const j = i + dir; if (j < 0 || j >= order.length) return; order.splice(i, 1); order.splice(j, 0, tool); c.toolbarOrder = order; });
  }
  R.actions['ui-tool-left'] = (ds) => moveTool(ds.tool, -1);
  R.actions['ui-tool-right'] = (ds) => moveTool(ds.tool, 1);
  R.actions['ui-undo'] = async () => { const prev = C.st.uiUndo.pop(); if (!prev) { C.toast('Nothing to undo.', 'info'); return; } let cfg = null; try { cfg = JSON.parse(prev); } catch (_) { cfg = null; } if (!cfg) return; await C.call('uiSave', { config: cfg }, { quiet: true }); C.toast('Last interface change undone.', 'info'); };
  R.actions['ui-restore-default'] = () => C.confirmAsk({ title: 'Restore the default interface?', message: 'Toolbar order, hidden buttons, panels, spacing, accent, tab menu, shortcuts and gestures of the active layout go back to their defaults. Saved layouts and other layouts stay.', confirmLabel: 'Restore defaults', danger: false, onYes: async () => { uiUndoPush(currentCfg()); await C.call('uiRestoreDefault', { keepTheme: true }, { quiet: true }); C.openTool('interface'); } });
  R.actions['ui-restore-all'] = () => C.confirmAsk({ title: 'Reset every layout to defaults?', message: 'All saved layouts and custom shortcuts are deleted and the interface returns to the built-in Default layout. Browser settings, bookmarks and sessions are not touched.', confirmLabel: 'Reset all layouts', onYes: async () => { C.st.uiUndo = []; await C.call('uiRestoreDefault', { all: true }, { quiet: true }); C.openTool('interface'); } });
  R.actions['ui-save-layout'] = async () => { const input = document.getElementById('adv-ui-newlayout'); const name = input ? input.value.trim() : ''; if (!name) { C.toast('Give the new layout a name.', 'error'); return; } const res = await C.call('uiSaveLayout', { name, config: currentCfg() }, { quiet: true }); C.toast(res.ok ? `Layout “${name}” saved.` : (res.error || 'Could not save the layout.'), res.ok ? 'success' : 'error'); };
  R.actions['ui-layout-load'] = async (ds) => { await C.call('uiLoadLayout', { id: ds.id }, { quiet: true }); C.toast('Layout loaded.', 'success'); };
  R.actions['ui-layout-delete'] = (ds) => C.confirmAsk({ title: 'Delete this saved layout?', message: 'The layout and its saved configuration are removed. Your open tabs and browser data stay.', confirmLabel: 'Delete layout', onYes: async () => { await C.call('uiDeleteLayout', { id: ds.id }, { quiet: true }); C.openTool('interface'); } });
  R.actions['ui-export-file'] = async () => { const res = await C.call('uiExportFile', {}, { quiet: true }); if (res.ok) C.toast(`Interface configuration saved to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.actions['ui-import-file'] = async () => { const res = await C.call('uiImportFile', {}, { quiet: true }); if (res.ok) C.toast('Interface configuration imported as a new layout.', 'success'); else if (!res.canceled) C.toast(res.error || 'Import failed.', 'error'); };
  R.actions['ui-spacing'] = (ds) => saveUi((c) => { c.spacing = ds.value; });
  R.actions['ui-accent-apply'] = async () => { const el = document.getElementById('adv-ui-accent'); const hex = el ? String(el.value || '').toLowerCase() : ''; if (!/^#[0-9a-f]{6}$/.test(hex)) { C.toast('Choose a color first.', 'error'); return; } await saveUi((c) => { c.accent = hex; }, { toast: 'Accent color applied.' }); };
  R.actions['ui-accent-clear'] = () => saveUi((c) => { c.accent = ''; }, { toast: 'Theme accent restored.' });
  R.actions['ui-open-themes'] = () => C.ui.openModal('themes');
  R.actions['ui-chord-record'] = (ds) => { C.st.recordingChord = { actionId: ds.actionId }; if (window.SatrineAdvanced && window.SatrineAdvanced.setRecordingChord) window.SatrineAdvanced.setRecordingChord({ actionId: ds.actionId }); C.ui.renderModal(); };
  R.actions['ui-chord-clear'] = async (ds) => { await saveUi((c) => { c.shortcuts[ds.actionId] = ''; }); };
  R.changes['ui-panel'] = (value, ds) => saveUi((c) => { c.panels[ds.panel] = Boolean(value); });
  R.changes['ui-sidebar-width'] = (value) => saveUi((c) => { c.sidebar.width = Math.max(180, Math.min(360, Number(value) || 232)); });
  R.changes['ui-tabmenu'] = (value, ds) => saveUi((c) => { const s = new Set(c.tabMenuHidden || []); if (value) s.add(ds.id); else s.delete(ds.id); c.tabMenuHidden = [...s]; });
  R.changes['ui-gesture'] = (value, ds) => saveUi((c) => { c.gestures[ds.gesture] = value || ''; });
  R.changes['ui-gestures-enabled'] = (value) => saveUi((c) => { c.gesturesEnabled = Boolean(value); });

  function wireUiDragAndDrop() {
    let draggedTool = '';
    document.addEventListener('dragstart', (e) => { const chip = e.target.closest && e.target.closest('[data-adv-drag="tool"]'); if (!chip) return; draggedTool = chip.dataset.tool; chip.classList.add('dragging'); try { e.dataTransfer.setData('text/plain', 'tool:' + draggedTool); e.dataTransfer.effectAllowed = 'move'; } catch (_) { /* ignore */ } });
    document.addEventListener('dragend', (e) => { const chip = e.target.closest && e.target.closest('[data-adv-drag="tool"]'); if (chip) chip.classList.remove('dragging'); draggedTool = ''; });
    document.addEventListener('dragover', (e) => { if (draggedTool && e.target.closest && e.target.closest('[data-adv-drag="tool"]')) e.preventDefault(); });
    document.addEventListener('drop', (e) => {
      if (!draggedTool) return;
      const chip = e.target.closest && e.target.closest('[data-adv-drag="tool"]');
      if (!chip) return;
      e.preventDefault(); e.stopPropagation();
      const from = draggedTool; const to = chip.dataset.tool; draggedTool = '';
      if (!from || from === to) return;
      saveUi((c) => { const order = (c.toolbarOrder || []).slice(); const fi = order.indexOf(from); order.splice(fi, 1); const ti = order.indexOf(to); order.splice(ti < 0 ? order.length : ti, 0, from); c.toolbarOrder = order; });
    });
  }

  // =====================================================================
  // 08 - Performance Profiles
  // =====================================================================
  function graphSvg(history) {
    const pts = (history || []).slice(-60);
    if (pts.length < 2) return '<p class="adv-hint" style="margin-top:4px">History builds while the browser runs: one sample every few seconds, kept for the last 60 samples.</p>';
    const W = 560; const H = 74; const pad = 4;
    const maxMb = Math.max(64, ...pts.map((p) => Number(p.totalMB) || 0));
    const mem = pts.map((p, i) => `${pad + (i / (pts.length - 1)) * (W - pad * 2)},${H - pad - ((Number(p.totalMB) || 0) / maxMb) * (H - pad * 2)}`).join(' ');
    const cpu = pts.map((p, i) => `${pad + (i / (pts.length - 1)) * (W - pad * 2)},${H - pad - (Math.min(100, Number(p.cpu) || 0) / 100) * (H - pad * 2)}`).join(' ');
    return `<svg class="adv-graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Memory and CPU history"><polyline points="${mem}" fill="none" stroke="#5aa9ff" stroke-width="2"/><polyline points="${cpu}" fill="none" stroke="#ffb454" stroke-width="1.6" stroke-dasharray="4 3"/></svg><p class="adv-hint">Solid blue: total memory (top ${maxMb} MB). Dashed orange: total CPU (0–100%). ${pts.length} samples.</p>`;
  }
  R.render.performance = () => {
    const S = C.S; if (!S) return C.frame('performance', C.empty('Loading...'));
    const P = S.perf; const prefs = P.prefs; const sample = P.lastSample;
    const profiles = P.profiles || {};
    const profileCards = Object.entries(profiles).map(([id, info]) => `<div class="adv-cont-card" style="${prefs.profile === id ? 'border-color:rgba(90,169,255,.6)' : ''}"><header><span class="adv-dot" style="background:${id === 'low' ? '#52d68a' : id === 'balanced' ? '#5aa9ff' : '#ffb454'}"></span><strong>${C.h(info.label)}</strong>${prefs.profile === id ? C.pill('Active', 'ok') : C.btn('Use profile', 'perf-profile', { profile: id }, 'small')}</header><p class="adv-hint" style="margin:0">${C.h(info.description)}</p></div>`).join('');
    const recs = sample && sample.recommendations ? sample.recommendations.map((r) => `<div class="${r.level === 'warn' ? 'adv-danger-note' : 'adv-hint'}" style="margin-top:4px">${r.level === 'warn' ? '⚠ ' : '• '}${C.h(r.text)}</div>`).join('') : '<p class="adv-hint">No sample yet.</p>';
    const tabs = (sample && sample.tabs) || [];
    const maxMb = Math.max(1, ...tabs.map((t) => t.mb || 0));
    const rows = tabs.map((t) => {
      const live = (S.tabs || []).find((x) => x.id === t.id);
      const canHib = live && !t.hibernated && !t.private && !t.active && /^https?:/i.test(t.url || '');
      const shared = t.pid ? tabs.filter((x) => x.pid === t.pid).length : 0;
      return `<tr><td class="adv-url">${C.h(t.title || t.url || 'Tab')}${shared > 1 ? ` ${C.pill(`shared process (${shared} tabs)`, 'info')}` : ''}</td><td>${t.pid || '—'}</td><td>${t.mb == null ? '—' : t.mb + ' MB'}</td><td>${t.cpu == null ? '—' : t.cpu + '%'}</td><td><div class="adv-bar-track"><div class="adv-bar-fill" style="width:${Math.round(((t.mb || 0) / maxMb) * 100)}%"></div></div></td><td>${t.hibernated ? C.pill('Hibernating', 'warn') : (t.private ? C.pill('Private') : '')}</td><td>${canHib ? C.btn('Hibernate', 'perf-hib', { id: t.id }, 'small') : ''}</td></tr>`;
    }).join('');
    const stats = sample ? `<div class="adv-stat-row"><div class="adv-stat"><b>${sample.totalMB} MB</b><span>total memory (all browser processes)</span></div><div class="adv-stat"><b>${sample.cpu}%</b><span>total CPU since last sample</span></div><div class="adv-stat"><b>${sample.tabMB} MB</b><span>tab processes</span></div><div class="adv-stat"><b>${sample.otherMB} MB</b><span>other browser processes</span></div><div class="adv-stat"><b>${sample.tabCount}</b><span>open tabs</span></div></div><p class="adv-hint">Measured at ${C.h(C.fmtDate(sample.at))} from the operating system process list of this browser. Tabs that share one renderer process show the same process values.</p>` : C.empty('No sample yet.');
    const body = `<div class="adv-section"><h3>Performance profile ${C.pill((profiles[prefs.profile] || {}).label || prefs.profile, 'info')}</h3><div class="adv-grid three">${profileCards}</div>
      <p class="adv-hint">Low Resource turns on automatic hibernation of idle background tabs (after the idle time below) and samples less often. Balanced keeps everything manual. Maximum Performance never hibernates tabs automatically. Profiles change scheduling and hibernation only; SATRINE does not claim a speed or memory improvement without a measurement on your computer.</p></div>
      ${C.section('Live resources', `${stats}<div class="adv-row" style="margin:7px 0">${C.btn('Sample now', 'perf-sample-now', {}, 'small')}${C.btn('Hibernate idle tabs...', 'perf-hib-bg', {}, 'small')}${C.btn('Clear history', 'perf-clear-history', {}, 'small danger')}</div>${recs}`)}
      ${C.section('Per-tab use', tabs.length ? `<div class="adv-table-wrap"><table class="adv-table"><thead><tr><th>Tab</th><th>Process</th><th>Memory</th><th>CPU</th><th></th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : C.empty('No tab data in the last sample.'))}
      ${C.section('Memory and CPU history', graphSvg(P.history))}
      ${C.section('Thresholds and sampling', `
        <div class="adv-row"><label class="adv-check">Memory warning (MB) <input id="adv-perf-mem" class="adv-input num" type="number" min="256" max="32768" value="${Number(prefs.memoryWarnMB) || 2048}" aria-label="Memory warning in MB"></label>
        <label class="adv-check">CPU warning (%) <input id="adv-perf-cpu" class="adv-input num" type="number" min="10" max="100" value="${Number(prefs.cpuWarnPercent) || 80}" aria-label="CPU warning percent"></label>
        <label class="adv-check">Idle minutes before hibernation <input id="adv-perf-idle" class="adv-input num" type="number" min="1" max="240" value="${Number(prefs.idleMinutes) || 30}" aria-label="Idle minutes"></label>
        <label class="adv-check">Sample every <select id="adv-perf-sample" class="adv-select" aria-label="Sample interval">${[5, 10, 15, 30, 60].map((n) => `<option value="${n}"${Number(prefs.sampleSeconds) === n ? ' selected' : ''}>${n} seconds</option>`).join('')}</select></label>
        <label class="adv-check"><input id="adv-perf-auto" type="checkbox" ${prefs.autoHibernate ? 'checked' : ''}> Hibernate idle background tabs automatically</label>
        ${C.btn('Save performance settings', 'perf-prefs-save', {}, 'small primary')}</div>`)}
      <p class="adv-hint">Hibernation never touches the active tab, pinned tabs, private tabs, tabs playing audio or tabs shown in MultiView or Side By Side. SATRINE asks before it hibernates tabs by hand. Per-tab values come from Electron's process metrics; tabs that share a process are marked “shared process”.</p>`;
    return C.frame('performance', body, { wide: true });
  };
  R.actions['perf-profile'] = async (ds) => { const res = await C.call('perfProfile', { profile: ds.profile }, { quiet: true }); if (res.ok) C.toast(`Profile set to ${((C.S.perf.profiles || {})[ds.profile] || {}).label || ds.profile}.`, 'success'); else C.toast(res.error || 'Unknown profile.', 'error'); };
  R.actions['perf-sample-now'] = async () => { await C.call('perfSampleNow', {}, { quiet: true }); };
  R.actions['perf-hib'] = async (ds) => { const res = await C.call('tabHibernate', { id: ds.id }, { quiet: true }); if (!res.ok) C.toast(res.error || 'The tab could not hibernate.', 'error'); else C.toast('Tab hibernated.', 'success'); };
  R.actions['perf-hib-bg'] = () => C.runHibernateFlow();
  R.actions['perf-clear-history'] = () => C.confirmAsk({ title: 'Clear performance history?', message: 'The stored memory and CPU samples are removed. The live values keep updating.', confirmLabel: 'Clear history', onYes: async () => { await C.call('perfClearHistory', {}, { quiet: true }); C.openTool('performance'); } });
  R.actions['perf-prefs-save'] = async () => {
    const val = (id) => (document.getElementById(id) || {}).value;
    const checked = (id) => Boolean((document.getElementById(id) || {}).checked);
    const res = await C.call('perfSetPrefs', { prefs: { memoryWarnMB: Number(val('adv-perf-mem')) || 2048, cpuWarnPercent: Number(val('adv-perf-cpu')) || 80, idleMinutes: Number(val('adv-perf-idle')) || 30, sampleSeconds: Number(val('adv-perf-sample')) || 10, autoHibernate: checked('adv-perf-auto') } }, { quiet: true });
    C.toast(res.ok ? 'Performance settings saved.' : (res.error || 'Could not save.'), res.ok ? 'success' : 'error');
  };

  // =====================================================================
  // 09 - Smart Containers
  // =====================================================================
  R.render.containers = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('containers', C.empty('Loading...'));
    const list = S.containers || [];
    const cards = list.map((c) => {
      const editing = st.contEdit === c.id;
      const tabs = c.tabs || [];
      return `<div class="adv-cont-card">
        <header><span class="adv-dot" style="background:${COLOR_HEX[c.color] || '#5aa9ff'}"></span><strong>${C.h(c.name)}</strong>${C.pill(CONTAINER_PRESETS[c.preset] || c.preset)}${c.temporary ? C.pill('Temporary (in memory)', 'warn') : C.pill('Saved on this computer')}${C.pill('Permissions: ' + c.permissionPreset, c.permissionPreset === 'trusted' ? 'warn' : (c.permissionPreset === 'restricted' ? 'ok' : ''))}</header>
        ${editing ? `<div class="adv-row"><input id="adv-cont-edit-name" class="adv-input grow" type="text" maxlength="40" value="${C.attr(c.name)}" aria-label="Container name"></div>
          <div class="adv-row"><input id="adv-cont-edit-domains" class="adv-input grow" type="text" placeholder="Domains that open here, comma separated" value="${C.attr((c.domains || []).join(', '))}" aria-label="Container domains">
          <select id="adv-cont-edit-perm" class="adv-select" aria-label="Container permissions">${[['standard', 'Standard permissions'], ['trusted', 'Trusted (allow requests)'], ['restricted', 'Restricted (block requests)']].map(([id, l]) => `<option value="${id}"${c.permissionPreset === id ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <select id="adv-cont-edit-color" class="adv-select" aria-label="Container color">${CONTAINER_COLORS.map((col) => `<option value="${col}"${c.color === col ? ' selected' : ''}>${col}</option>`).join('')}</select></div>
          <div class="adv-row"><label class="adv-check"><input id="adv-cont-edit-temp" type="checkbox" ${c.temporary ? 'checked' : ''}> Temporary (data is lost when SATRINE closes)</label>${C.btn('Save container', 'cont-edit-save', { id: c.id }, 'small primary')}${C.btn('Cancel', 'cont-edit-cancel', {}, 'small')}</div>`
        : `<div class="adv-sub" style="white-space:normal">Stored in its own browser session: <span class="adv-mono">${c.temporary ? `memory-only partition for ${C.h(c.id)}` : `persist:satrine-container-${C.h(c.id)}`}</span></div>
          <div class="adv-row" style="gap:4px">${(c.domains || []).length ? (c.domains || []).map((d) => C.pill('Opens ' + d, 'info')).join('') : '<span class="adv-hint">No domain rules: open this container with its “New tab” button.</span>'}</div>
          <div class="adv-hint">${tabs.length ? `Open tabs in this container (${tabs.length}): ${tabs.slice(0, 4).map((t) => C.h(t.title || t.url)).join(', ')}` : 'No open tabs in this container.'}</div>
          <div class="adv-row">${C.btn('New tab in container', 'cont-open', { id: c.id }, 'small primary')}${S.activeHost ? C.btn(`Open current page (${S.activeHost})`, 'cont-open-url', { id: c.id, url: (S.tabs.find((t) => t.id === S.activeTabId) || {}).url || '' }, 'small') : ''}${C.btn('Edit', 'cont-edit', { id: c.id }, 'small')}${C.btn('Clear data', 'cont-clear', { id: c.id }, 'small danger')}${C.btn('Delete', 'cont-delete', { id: c.id }, 'small danger')}</div>`}
      </div>`;
    }).join('');
    const body = `<div class="adv-section"><h3>How containers isolate websites</h3><p class="adv-hint">Each container is a separate Chromium session partition. Cookies, local storage, sign-in sessions and cache in one container are not visible to another container or to normal tabs. A temporary container lives in memory only. Containers use the same Tor / VPN route as normal tabs, and private tabs never use containers. Cookie and site data clearing below removes data that is already on the disk for that container.</p>
      <div class="adv-row" style="margin-top:6px">${C.pill(list.length + ' containers')}${C.pill('Limit: ' + (S.containerLimit || 30))}</div></div>
      ${C.section(`Your containers (${list.length})`, cards ? `<div class="adv-grid two">${cards}</div>` : C.empty('No containers yet. Create one below, for example “Work” or “Shopping”.'))}
      ${C.section('Create a container', `
        <div class="adv-row"><input id="adv-cont-name" class="adv-input grow" type="text" maxlength="40" placeholder="Name, e.g. Work" aria-label="Container name">
        <select id="adv-cont-preset" class="adv-select" aria-label="Container preset">${Object.entries(CONTAINER_PRESETS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select>
        <select id="adv-cont-perm" class="adv-select" aria-label="Container permissions"><option value="standard">Standard permissions</option><option value="trusted">Trusted (allow requests)</option><option value="restricted">Restricted (block requests)</option></select>
        <select id="adv-cont-color" class="adv-select" aria-label="Container color">${CONTAINER_COLORS.map((col) => `<option value="${col}">${col}</option>`).join('')}</select></div>
        <div class="adv-row" style="margin-top:6px"><input id="adv-cont-domains" class="adv-input grow" type="text" placeholder="Domains that open in this container (optional), e.g. mail.example.com, bank.example" aria-label="Domains for this container"><label class="adv-check"><input id="adv-cont-temp" type="checkbox"> Temporary: keep only in memory, clear when SATRINE closes</label>${C.btn('Create container', 'cont-create', {}, 'small primary')}</div>
        <p class="adv-hint">Domains are matched including subdomains. When a normal tab opens a listed domain, SATRINE opens it in that container and closes the normal tab. If two containers list the same domain, the saved (not temporary) container wins. Changing a container between saved and temporary starts a new empty session for it.</p>`)}`;
    return C.frame('containers', body, { wide: true });
  };
  R.actions['cont-create'] = async () => {
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const name = val('adv-cont-name') || CONTAINER_PRESETS[val('adv-cont-preset')] || 'Container';
    const domains = val('adv-cont-domains').split(/[\s,;]+/).map(cleanHost).filter(Boolean);
    const res = await C.call('containerCreate', { container: { name, preset: val('adv-cont-preset') || 'personal', permissionPreset: val('adv-cont-perm') || 'standard', color: val('adv-cont-color') || 'blue', domains, temporary: Boolean((document.getElementById('adv-cont-temp') || {}).checked) } }, { quiet: true });
    C.toast(res.ok ? `Container “${res.container.name}” created.` : (res.error || 'Could not create the container.'), res.ok ? 'success' : 'error');
  };
  R.actions['cont-open'] = async (ds) => { const res = await C.call('containerOpen', { id: ds.id }, { quiet: true }); if (res.ok) C.toast('New container tab opened.', 'success'); else C.toast(res.error || 'Could not open the tab.', 'error'); };
  R.actions['cont-open-url'] = async (ds) => { if (!/^https?:\/\//i.test(String(ds.url || ''))) { C.toast('Open a web page first.', 'info'); return; } const res = await C.call('tabOpenInContainer', { containerId: ds.id, url: ds.url }, { quiet: true }); if (res.ok) C.toast('Page opened in the container.', 'success'); else C.toast(res.error || 'Could not open the page.', 'error'); };
  R.actions['cont-edit'] = (ds) => { C.st.contEdit = ds.id; C.ui.renderModal(); };
  R.actions['cont-edit-cancel'] = () => { C.st.contEdit = ''; C.ui.renderModal(); };
  R.actions['cont-edit-save'] = (ds) => {
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const current = (C.S.containers || []).find((c) => c.id === ds.id);
    const nextTemp = Boolean((document.getElementById('adv-cont-edit-temp') || {}).checked);
    // Read the fields before a confirmation closes the panel.
    const patch = { name: val('adv-cont-edit-name'), domains: val('adv-cont-edit-domains').split(/[\s,;]+/).map(cleanHost).filter(Boolean), permissionPreset: val('adv-cont-edit-perm'), color: val('adv-cont-edit-color'), temporary: nextTemp };
    const save = async (reopen) => {
      const res = await C.call('containerUpdate', { id: ds.id, patch }, { quiet: true });
      if (res.ok) { C.st.contEdit = ''; C.toast('Container saved.', 'success'); } else C.toast(res.error || 'Could not save the container.', 'error');
      if (reopen) C.openTool('containers');
    };
    const tabCount = current ? (current.tabs || []).length : 0;
    if (current && tabCount && Boolean(current.temporary) !== nextTemp) {
      C.confirmAsk({ title: nextTemp ? `Make “${current.name}” temporary?` : `Save “${current.name}” as a saved container?`, message: `${tabCount} open tab(s) in this container will close, and the container starts a new empty session.`, confirmLabel: 'Save and close tabs', danger: false, onYes: () => save(true) });
      return;
    }
    return save(false);
  };
  R.actions['cont-clear'] = (ds) => {
    const c = (C.S.containers || []).find((x) => x.id === ds.id); if (!c) return;
    C.confirmAsk({ title: `Clear all data in “${c.name}”?`, message: 'Cookies, local storage, cache and saved sign-ins in this container are removed. Open tabs in this container stay open and may write new data until you close or reload them.', confirmLabel: 'Clear container data', onYes: async () => { const res = await C.call('containerClearData', { id: ds.id }, { quiet: true }); C.toast(res.ok ? 'Container data cleared.' : (res.error || 'Could not clear.'), res.ok ? 'success' : 'error'); C.openTool('containers'); } });
  };
  R.actions['cont-delete'] = (ds) => {
    const c = (C.S.containers || []).find((x) => x.id === ds.id); if (!c) return;
    C.confirmAsk({ title: `Delete container “${c.name}”?`, message: `${(c.tabs || []).length} open tab(s) in this container will close. Its cookies and site data are cleared and the container is removed.`, confirmLabel: 'Delete container', onYes: async () => { const res = await C.call('containerDelete', { id: ds.id, confirm: true }, { quiet: true }); C.toast(res.ok ? 'Container deleted.' : (res.error || 'Could not delete.'), res.ok ? 'success' : 'error'); C.openTool('containers'); } });
  };

  // =====================================================================
  // 10 - Universal Display
  // =====================================================================
  R.render.display = () => {
    const S = C.S; if (!S) return C.frame('display', C.empty('Loading...'));
    const D = S.display; const r = D.rule;
    const presetSeg = C.seg(Object.entries(DISPLAY_PRESETS).map(([id, p]) => ({ id, label: p.label })).concat([{ id: 'off', label: 'Turn all off' }]), 'custom', 'display-preset');
    const host = S.activeHost;
    const siteRule = host ? (D.sites || {})[host] : null;
    const excluded = host && (D.exclusions || []).includes(host);
    const excludes = (D.exclusions || []).map((h) => `<span class="adv-pill">${C.h(h)} <button type="button" class="adv-btn small icon" data-adv-action="display-exclude-remove" data-host="${C.attr(h)}" title="Remove from exclusion list" aria-label="Remove ${C.attr(h)}">×</button></span>`).join(' ');
    const range = (id, label, min, max, step, value, suffix) => `<div class="adv-range-row"><label for="${id}">${C.h(label)}</label><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-adv-range="${id}"><span id="${id}-val">${value}${suffix}</span></div>`;
    const body = `<div class="adv-section"><h3>Presets ${C.pill(D.enabled ? 'Display changes on' : 'All display changes off', D.enabled ? 'ok' : '')}</h3>
      <div class="adv-row">${presetSeg}</div>
      <p class="adv-hint">Presets fill the settings below and apply at once. “Turn all off” restores the original look of every page, including website accessibility overrides. Website rules, when you make them, win over the global setting.</p></div>
      ${C.section('Global reading settings', `
        <div class="adv-row"><span class="adv-hint">Color mode</span>${C.seg([{ id: 'off', label: 'Off' }, { id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }], r.mode, 'display-quick', { field: 'mode' })}
        <span class="adv-hint">Font</span><select id="adv-d-font" class="adv-select" aria-label="Font">${Object.entries(DISPLAY_FONTS).map(([id, label]) => `<option value="${id}"${(r.fontFamily || '') === id ? ' selected' : ''}>${C.h(label)}</option>`).join('')}</select>
        <span class="adv-hint">Background</span><select id="adv-d-bg" class="adv-select" aria-label="Background">${Object.entries(DISPLAY_BACKGROUNDS).map(([id, label]) => `<option value="${id}"${((r.background || 'default') === id || (id === 'default' && !(r.background || 'default'))) ? ' selected' : ''}>${C.h(label)}</option>`).join('')}</select></div>
        <div style="margin-top:6px">
          ${range('adv-d-size', 'Font size', 85, 140, 1, r.fontSize, '%')}
          ${range('adv-d-zoom', 'Page zoom', 50, 200, 5, r.zoom, '%')}
          ${range('adv-d-letter', 'Text spacing', 0, 3, 0.1, r.letterSpacing, 'px')}
          ${range('adv-d-line', 'Line spacing', 0, 2.6, 0.05, r.lineHeight, '')}
        </div>
        <div class="adv-row" style="margin-top:6px"><span class="adv-hint">Contrast</span>${C.seg([{ id: 'normal', label: 'Normal' }, { id: 'high', label: 'High contrast' }], r.contrast, 'display-quick', { field: 'contrast' })}<label class="adv-check"><input id="adv-d-reading" type="checkbox" ${r.readingLayout ? 'checked' : ''}> Reading layout (narrow text column)</label>${C.btn('Apply settings', 'display-apply', {}, 'small primary')}</div>
        <p class="adv-hint">A value of 0 for line spacing means “keep the website's spacing”. Letter spacing 0 means no change. Changes are applied to open web pages at once and to every page loaded later.</p>`)}
      ${C.section('This website', host ? `
        <div class="adv-row between"><div class="adv-row"><strong>${C.h(host)}</strong>${excluded ? C.pill('Excluded from display changes', 'warn') : (siteRule ? C.pill((DISPLAY_PRESETS.night && siteRule.mode === 'dark') ? 'Site rule: dark mode' : 'Site rule: custom', 'info') : C.pill('Uses the global settings'))}</div>
        <div class="adv-row">${C.btn(siteRule && siteRule.mode === 'dark' ? 'Dark mode off here' : 'Dark mode on this site', 'display-site-dark', { host }, 'small')}${C.btn('Copy global settings to this site', 'display-site-copy', { host }, 'small')}${siteRule ? C.btn('Use global settings', 'display-site-remove', { host }, 'small') : ''}${C.btn(excluded ? 'Allow display changes here' : 'Exclude this site', 'display-exclude-toggle', { host }, 'small')}</div></div>
        <p class="adv-hint">Site accessibility overrides from Site Control Center (dark mode, high contrast, text size) also apply on top of these settings.</p>` : C.empty('Open a website to make a rule for it.'))}
      ${C.section('Exclusion list', `<p class="adv-hint" style="margin-top:0">Excluded websites always keep their original appearance, even when a global mode is on. A website rule for that site still applies.</p><div class="adv-row" style="margin-top:5px"><input id="adv-d-exclude-input" class="adv-input grow" type="text" placeholder="Website to exclude, e.g. bank.example" aria-label="Website to exclude">${C.btn('Add to exclusions', 'display-exclude-add', {}, 'small')}${host ? C.btn('Exclude current site', 'display-exclude-toggle', { host }, 'small') : ''}</div><div class="adv-row" style="margin-top:6px">${excludes || '<span class="adv-hint">No excluded websites.</span>'}</div>`)}
      <div class="adv-row">${C.btn('Restore original appearance everywhere', 'display-reset-all', {}, 'danger')}</div>
      <p class="adv-hint">Limits: dark mode is a careful color filter, not a redesign of each website. Some sites with their own dark styles, protected players or shadow-root components can look imperfect; use the exclusion list for those. Font and spacing changes rely on CSS and can only affect text the website lets the browser restyle.</p>`;
    return C.frame('display', body, { wide: true });
  };
  function readDisplayForm() {
    const v = (id, def) => (document.getElementById(id) || {}).value || def;
    return { enabled: true, fontFamily: String(v('adv-d-font', '')), fontSize: Number(v('adv-d-size', 100)), zoom: Number(v('adv-d-zoom', 100)), letterSpacing: Number(v('adv-d-letter', 0)), lineHeight: Number(v('adv-d-line', 0)), readingLayout: Boolean((document.getElementById('adv-d-reading') || {}).checked), background: String(v('adv-d-bg', 'default')) };
  }
  R.actions['display-preset'] = async (ds) => {
    if (ds.value === 'off') { await R.actions['display-reset-all'](); return; }
    const p = DISPLAY_PRESETS[ds.value]; if (!p) return;
    if (ds.value === 'custom') { C.toast('Custom: change any setting below, then press Apply settings.', 'info'); return; }
    await C.call('displaySet', { config: { enabled: true }, rule: { ...p.rule } }, { quiet: true });
    C.toast(`Preset “${p.label}” applied.`, 'success');
  };
  R.actions['display-quick'] = async (ds) => { await C.call('displaySet', { config: { enabled: true }, rule: { [ds.field]: ds.value } }, { quiet: true }); };
  R.actions['display-apply'] = async () => {
    const form = readDisplayForm();
    if (!form.background || form.background === '') form.background = 'default';
    await C.call('displaySet', { config: { enabled: true }, rule: form }, { quiet: true });
    C.toast('Display settings applied.', 'success');
  };
  R.actions['display-site-dark'] = async (ds) => {
    const cur = ((C.S.display.sites || {})[ds.host]) || null;
    if (cur && cur.mode === 'dark') await C.call('displaySetSite', { host: ds.host, remove: true }, { quiet: true });
    else await C.call('displaySetSite', { host: ds.host, rule: { enabled: true, mode: 'dark', background: 'default' } }, { quiet: true });
    C.toast(cur && cur.mode === 'dark' ? 'Site dark mode removed.' : 'Dark mode on for this website.', 'success');
  };
  R.actions['display-site-copy'] = async (ds) => { await C.call('displaySetSite', { host: ds.host, rule: { ...C.S.display.rule, enabled: true } }, { quiet: true }); C.toast('Global settings copied to this website.', 'success'); };
  R.actions['display-site-remove'] = async (ds) => { await C.call('displaySetSite', { host: ds.host, remove: true }, { quiet: true }); C.toast('This website uses the global display settings again.', 'success'); };
  R.actions['display-exclude-toggle'] = async (ds) => { const excluded = (C.S.display.exclusions || []).includes(ds.host); await C.call('displayExclusion', { host: ds.host, remove: excluded }, { quiet: true }); C.toast(excluded ? 'Display changes allowed on this website again.' : 'This website is excluded from display changes.', 'success'); };
  R.actions['display-exclude-add'] = async () => { const el = document.getElementById('adv-d-exclude-input'); const host = cleanHost(el ? el.value : ''); if (!host) { C.toast('Enter a website address.', 'error'); return; } await C.call('displayExclusion', { host }, { quiet: true }); C.toast(`${host} added to the exclusion list.`, 'success'); };
  R.actions['display-exclude-remove'] = async (ds) => { await C.call('displayExclusion', { host: ds.host, remove: true }, { quiet: true }); };
  R.actions['display-reset-all'] = () => C.confirmAsk({ title: 'Restore the original appearance of all pages?', message: 'Global display settings, website display rules, exclusions and website accessibility overrides are removed. Pages look as their authors made them.', confirmLabel: 'Restore original appearance', danger: false, onYes: async () => { await C.call('displayResetAll', {}, { quiet: true }); C.openTool('display'); } });
  R.inputs['display-range'] = () => { /* handled below */ };
  R.changes['display-range'] = () => { /* handled below */ };
  // Live labels for range sliders.
  R.init.push(() => {
    document.addEventListener('input', (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-adv-range]') : null;
      if (!el) return;
      const out = document.getElementById(el.id + '-val');
      if (out) out.textContent = el.value + (el.id === 'adv-d-size' || el.id === 'adv-d-zoom' ? '%' : (el.id === 'adv-d-letter' ? 'px' : ''));
    });
  });
})();
