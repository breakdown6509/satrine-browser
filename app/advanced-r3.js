'use strict';

/* SATRINE Advanced Mode - Release 3 panels: MultiView, Session Vault, Quick Commands, Media Studio, Connection Inspector. */
(() => {
  const R = window.SatrineAdvRegistry = window.SatrineAdvRegistry || { render: {}, actions: {}, changes: {}, inputs: {}, init: [] };
  let C = null;
  R.init.push((ctx) => { C = ctx; wirePaneDrag(); });

  const LAYOUT_LABELS = { '2v': 'Two pages, side by side', '2h': 'Two pages, top and bottom', '3': 'Three pages: one large, two small', '4': 'Four pages, 2 × 2 grid' };
  const PANE_COUNT = { '2v': 2, '2h': 2, '3': 3, '4': 4 };
  const MEDIA_SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const fmtTime = (sec) => { const s = Math.max(0, Math.floor(Number(sec) || 0)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const r = s % 60; return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };

  // =====================================================================
  // 11 - MultiView
  // =====================================================================
  R.render.multiview = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('multiview', C.empty('Loading...'));
    const M = S.multi; const count = PANE_COUNT[M.layout] || 2;
    const tabs = (S.tabs || []).filter((t) => /^https?:/i.test(t.url || '') && !t.private);
    const used = (M.panes || []).slice(0, count);
    const paneCards = [];
    for (let i = 0; i < count; i += 1) {
      const cur = tabs.find((t) => t.id === used[i]);
      const options = tabs.map((t) => `<option value="${C.attr(t.id)}"${t.id === used[i] ? ' selected' : ''}>${C.h((t.title || t.url || 'Tab').slice(0, 70))}</option>`).join('');
      paneCards.push(`<div class="adv-cont-card">
        <header><span class="adv-pane-chip ${cur ? 'on' : 'empty'}" draggable="${cur ? 'true' : 'false'}" data-adv-drag="pane" data-index="${i}" title="Drag onto another pane to swap"><b>${i + 1}</b></span><strong>${cur ? C.h(cur.title || cur.url) : 'Empty pane'}</strong>${M.focusIndex === i && M.active ? C.pill('Has focus', 'ok') : ''}</header>
        <select class="adv-select" data-adv-change="mv-pane-select" data-index="${i}" aria-label="Tab for pane ${i + 1}"><option value="">— Empty —</option>${options}</select>
        <div class="adv-row">${cur ? C.btn(M.active ? 'Focus pane' : 'Select tab', 'mv-focus', { index: i }, 'small') : ''}${C.btn('Open highlighted tab in new tab', 'mv-open-standalone', { id: cur ? cur.id : '' }, 'small', cur ? '' : 'disabled')}</div>
      </div>`);
    }
    const saved = (M.savedLayouts || []).map((x) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(x.name)}</span><span class="adv-sub" style="display:block">${C.h(LAYOUT_LABELS[x.layout] || x.layout)} · ${x.entries.length} page(s): ${x.entries.map((e) => C.h(e.title || e.url)).join(', ')}</span></span>${C.btn('Restore', 'mv-restore', { id: x.id }, 'small primary')}${C.btn('✕', 'mv-delete', { id: x.id }, 'small icon danger', 'title="Delete saved layout" aria-label="Delete saved layout"')}</li>`).join('');
    const ratioBtn = (axis, label, values) => `<div class="adv-row"><span class="adv-hint">${C.h(label)}</span>${C.seg(values.map((v) => ({ id: String(v), label: `${Math.round(v * 100)}/${Math.round((1 - v) * 100)}` })), String((M.ratios || [0.5, 0.5])[axis]), 'mv-ratio-preset', { axis })}</div>`;
    const body = `<div class="adv-section"><h3>Status ${M.active ? C.pill('MultiView active: ' + (LAYOUT_LABELS[M.layout] || M.layout), 'ok') : C.pill('MultiView is off')}</h3>
      <div class="adv-row"><span class="adv-hint">Layout</span>${C.seg(Object.entries(LAYOUT_LABELS).map(([id, label]) => ({ id, label: id === '2v' ? '2 side by side' : id === '2h' ? '2 top / bottom' : id === '3' ? '3 panes' : '4 panes' })), M.active ? M.layout : '2v', 'mv-layout', { quick: 1 })}${M.active ? C.btn('Stop MultiView', 'mv-exit', {}, 'danger') : C.btn('Start MultiView', 'mv-start', {}, 'primary')}</div>
      <p class="adv-hint">MultiView shows two, three or four real tabs at the same time in one window. The active pane is the tab in the address bar: click a pane to give it focus. Panes are native page views separated by a small gap, so pane controls live here and in the MultiView bar under the bookmarks bar.</p></div>
      ${C.section('Pages in each pane', `<div class="adv-grid two">${paneCards.join('')}</div><p class="adv-hint">Choose a tab for each pane from its menu. Drag a numbered chip onto another pane chip to swap the two pages, or drag a tab from the vertical tab sidebar onto a pane to show it there. Only normal web tabs can be shown; private tabs and internal pages are never placed in a pane.</p>`)}
      ${C.section('Pane sizes', `${ratioBtn(0, 'First split (left / right or top / bottom)', [0.3, 0.4, 0.5, 0.6, 0.7])}${M.layout === '3' || M.layout === '4' ? `<div style="margin-top:5px">${ratioBtn(1, 'Second split (bottom row or right column)', [0.35, 0.5, 0.65])}</div>` : ''}
        <div class="adv-row" style="margin-top:7px">${C.btn('−', 'mv-ratio', { axis: 0, dir: -1 }, 'small icon', 'title="Shrink first split"')}${C.btn('+', 'mv-ratio', { axis: 0, dir: 1 }, 'small icon', 'title="Grow first split"')}${C.btn('−', 'mv-ratio', { axis: 1, dir: -1 }, 'small icon', 'title="Shrink second split"')}${C.btn('+', 'mv-ratio', { axis: 1, dir: 1 }, 'small icon', 'title="Grow second split"')}
        <label class="adv-check"><input type="checkbox" data-adv-change="mv-sync" ${M.syncScroll ? 'checked' : ''}> Synchronized scrolling</label></div>
        <p class="adv-hint">Synchronized scrolling sends the scroll position as a percentage of each page to the other panes. It is best effort: a page that does not scroll (for example a short page) simply stays in place. ${M.active && M.rects && M.rects.length ? `Pane areas right now: ${M.rects.map((r, i) => `${i + 1}: ${r.width}×${r.height}`).join(' · ')}.` : ''}</p>`)}
      ${C.section('Save and restore MultiView layouts', `<div class="adv-row"><input id="adv-mv-name" class="adv-input grow" type="text" maxlength="50" placeholder="Layout name, e.g. Research" aria-label="MultiView layout name">${C.btn('Save current pages', 'mv-save', {}, 'small primary')}${C.btn('Save pages as Session Vault session', 'mv-save-session', {}, 'small')}</div>
        ${saved ? `<ul class="adv-list" style="margin-top:7px">${saved}</ul>` : '<p class="adv-hint" style="margin-top:6px">No saved MultiView layouts yet. A saved layout stores the addresses, page order, layout and pane sizes. Restoring opens matching open tabs or new tabs for missing pages.</p>'}`)}
      <p class="adv-hint">Workspaces: use “Save pages as Session Vault session” to keep the same set of pages as a named workspace, then open it from Quick Commands (for example “Open workspace Business”) or Session Vault. Shortcut: open MultiView from Quick Commands or set a shortcut for “Open MultiView” in Interface Architect.</p>`;
    return C.frame('multiview', body, { wide: true });
  };
  // Choosing a layout in the panel always starts MultiView with that layout.
  R.actions['mv-layout'] = async (ds) => { await C.call('multiSet', { layout: ds.value, active: true }, { quiet: true }); };
  R.actions['mv-start'] = async () => { await C.call('multiSet', { layout: C.S.multi.layout || '2v', active: true }, { quiet: true }); C.toast('MultiView started. Choose the page for each pane.', 'success'); };
  R.actions['mv-exit'] = async () => { await C.call('multiSet', { active: false }, { quiet: true }); };
  R.actions['mv-pane-clear'] = async (ds) => { const panes = (C.S.multi.panes || []).slice(); panes[Number(ds.index) || 0] = ''; await C.call('multiSet', { panes, active: true }, { quiet: true }); };
  R.actions['mv-open-standalone'] = (ds) => { const t = (C.S.tabs || []).find((x) => x.id === ds.id); if (t) C.api.activateTab(t.id); };
  R.actions['mv-ratio-preset'] = async (ds) => { const ratios = (C.S.multi.ratios || [0.5, 0.5]).slice(); ratios[Number(ds.axis) || 0] = Number(ds.value) || 0.5; await C.call('multiSet', { ratios, active: true }, { quiet: true }); };
  R.actions['mv-ratio'] = async (ds) => { const ratios = (C.S.multi.ratios || [0.5, 0.5]).slice(); const axis = Number(ds.axis) || 0; ratios[axis] = Math.max(0.15, Math.min(0.85, Math.round((ratios[axis] + (Number(ds.dir) || 0) * 0.05) * 100) / 100)); await C.call('multiSet', { ratios, active: true }, { quiet: true }); };
  R.actions['mv-save'] = async () => { const input = document.getElementById('adv-mv-name'); const name = input ? input.value.trim() : ''; if (!name) { C.toast('Give the layout a name.', 'error'); return; } const res = await C.call('multiSaveLayout', { name }, { quiet: true }); C.toast(res.ok ? `MultiView layout “${name}” saved.` : (res.error || 'Could not save.'), res.ok ? 'success' : 'error'); };
  R.actions['mv-restore'] = async (ds) => { const res = await C.call('multiRestoreLayout', { id: ds.id }, { quiet: true }); C.toast(res.ok ? 'MultiView layout restored.' : (res.error || 'Could not restore.'), res.ok ? 'success' : 'error'); };
  R.actions['mv-delete'] = async (ds) => { await C.call('multiDeleteLayout', { id: ds.id }, { quiet: true }); };
  R.actions['mv-save-session'] = async () => {
    const M = C.S.multi; const count = PANE_COUNT[M.layout] || 2; const tabs = [];
    for (let i = 0; i < count; i += 1) { const t = (C.S.tabs || []).find((x) => x.id === (M.panes || [])[i]); if (t && /^https?:/i.test(t.url || '')) tabs.push({ url: t.url, title: t.title, pinned: false, group: '', windowIndex: 0 }); }
    if (!tabs.length) { C.toast('Open at least one page in MultiView first.', 'info'); return; }
    const input = document.getElementById('adv-mv-name');
    const name = (input && input.value.trim()) || `MultiView ${new Date().toLocaleDateString()}`;
    const res = await C.call('sessionSave', { name, description: `MultiView layout: ${LAYOUT_LABELS[M.layout] || M.layout}`, tabs }, { quiet: true });
    C.toast(res.ok ? `Saved “${name}” to Session Vault.` : (res.error || 'Could not save.'), res.ok ? 'success' : 'error');
  };
  R.changes['mv-pane-select'] = async (value, ds) => {
    const panes = (C.S.multi.panes || []).slice();
    const idx = Number(ds.index) || 0;
    // A tab can be shown in one pane only: choosing a tab already shown elsewhere swaps the two panes.
    const other = value ? panes.findIndex((id, i) => i !== idx && id === value) : -1;
    if (other >= 0) { panes[other] = panes[idx] || ''; }
    panes[idx] = value || '';
    const count = PANE_COUNT[C.S.multi.layout] || 2;
    await C.call('multiSet', { panes: panes.slice(0, count), active: true }, { quiet: true });
  };
  R.changes['mv-sync'] = async (value) => { await C.call('multiSet', { syncScroll: Boolean(value), active: true }, { quiet: true }); };
  function wirePaneDrag() {
    let dragged = -1;
    document.addEventListener('dragstart', (e) => { const el = e.target.closest && e.target.closest('[data-adv-drag="pane"]'); if (!el || el.getAttribute('draggable') !== 'true') return; dragged = Number(el.dataset.index); try { e.dataTransfer.setData('text/plain', 'pane:' + dragged); e.dataTransfer.effectAllowed = 'move'; } catch (_) { /* ignore */ } });
    document.addEventListener('dragend', () => { dragged = -1; });
    document.addEventListener('dragover', (e) => {
      const chip = e.target.closest && e.target.closest('[data-adv-drag="pane"]');
      if (!chip) return;
      const types = e.dataTransfer && e.dataTransfer.types ? Array.from(e.dataTransfer.types) : [];
      if (dragged >= 0 || types.includes('text/plain')) e.preventDefault();
    });
    document.addEventListener('drop', (e) => {
      const el = e.target.closest && e.target.closest('[data-adv-drag="pane"]');
      if (!el) return;
      const to = Number(el.dataset.index);
      if (dragged >= 0) {
        // Dragging a numbered pane chip onto another pane swaps the two panes.
        e.preventDefault(); e.stopPropagation();
        const from = dragged; dragged = -1;
        if (Number.isInteger(to) && to !== from) C.call('multiSet', { swap: [from, to], active: true }, { quiet: true });
        return;
      }
      // A tab dragged from the vertical tab sidebar is placed into this pane.
      let text = '';
      try { text = String(e.dataTransfer.getData('text/plain') || ''); } catch (_) { text = ''; }
      if (!text || text.indexOf('pane:') === 0) return;
      const tab = (C.S.tabs || []).find((t) => t.id === text);
      if (!tab) return;
      if (tab.private || !/^https?:/i.test(tab.url || '')) { C.toast('Only normal web tabs can be placed in a MultiView pane.', 'info'); return; }
      e.preventDefault(); e.stopPropagation();
      const panes = (C.S.multi.panes || []).slice();
      const other = panes.findIndex((id, i) => i !== to && id === text);
      if (other >= 0) panes[other] = panes[to] || '';
      panes[to] = text;
      C.call('multiSet', { panes: panes.slice(0, PANE_COUNT[C.S.multi.layout] || 2), active: true }, { quiet: true });
    });
  }

  // =====================================================================
  // 12 - Session Vault
  // =====================================================================
  R.render.sessions = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('sessions', C.empty('Loading...'));
    const SV = S.sessions;
    const q = String(st.sessionQuery || '').trim().toLowerCase();
    const items = (SV.items || []).filter((s) => !q || `${s.name} ${s.description} ${s.folderName || ''} ${s.tabs.map((t) => `${t.title} ${t.url}`).join(' ')}`.toLowerCase().includes(q));
    const folders = SV.folders || [];
    const folderOptions = (sel) => `<option value="">No folder</option>${folders.map((f) => `<option value="${C.attr(f.id)}"${sel === f.id ? ' selected' : ''}>${C.h(f.name)}</option>`).join('')}`;
    const currentTabs = (S.tabs || []).filter((t) => /^https?:/i.test(t.url || '') && !t.private);
    const itemHtml = items.map((s) => {
      const open = st.sessionOpen === s.id;
      const editing = st.sessionEdit && st.sessionEdit.id === s.id;
      const selIdx = (st.sessionSel && st.sessionSel[s.id]) || [];
      const tabList = open ? `<div class="adv-list" style="margin-top:6px;max-height:190px">${s.tabs.map((t, i) => `<label class="adv-item" style="cursor:pointer"><input type="checkbox" data-adv-change="session-select" data-id="${C.attr(s.id)}" data-index="${i}" ${selIdx.includes(i) ? 'checked' : ''} style="accent-color:var(--accent-strong,#5aa9ff)"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(t.title || t.url)}</span><span class="adv-sub" style="display:block">${C.h(t.url)}</span></span>${t.pinned ? C.pill('Pinned') : ''}${t.group ? C.pill('Group: ' + t.group) : ''}</label>`).join('')}</div>
        <div class="adv-row" style="margin-top:6px">${C.btn(`Restore selected (${selIdx.length})`, 'session-restore-selected', { id: s.id }, 'small primary', selIdx.length ? '' : 'disabled')}${C.btn('Restore Window 1 (all tabs in that window)', 'session-restore-window', { id: s.id, window: 0 }, 'small')}${C.btn('Select all', 'session-select-all', { id: s.id }, 'small')}</div>` : '';
      const editor = editing ? `<div class="adv-row" style="margin-top:6px"><input id="adv-s-edit-name" class="adv-input" type="text" maxlength="80" value="${C.attr(s.name)}" aria-label="Session name"><input id="adv-s-edit-desc" class="adv-input grow" type="text" maxlength="400" value="${C.attr(s.description || '')}" placeholder="Description" aria-label="Session description">${C.btn('Save', 'session-rename-save', { id: s.id }, 'small primary')}${C.btn('Cancel', 'session-rename-cancel', {}, 'small')}</div>` : '';
      return `<div class="adv-cont-card">
        <header><span class="adv-dot" style="background:#5aa9ff"></span><strong>${C.h(s.name)}</strong>${s.folderName ? C.pill(s.folderName, 'info') : ''}${C.pill(s.tabs.length + ' tabs')}</header>
        ${s.description ? `<div class="adv-session-desc">${C.h(s.description)}</div>` : ''}
        <div class="adv-sub" style="white-space:normal">Created ${C.h(C.fmtDate(s.createdAt))}${s.updatedAt && s.updatedAt - s.createdAt > 60000 ? ` · changed ${C.h(C.fmtDate(s.updatedAt))}` : ''}</div>
        ${editor}
        <div class="adv-row">${C.btn('Restore session', 'session-restore', { id: s.id }, 'small primary')}${C.btn(open ? 'Hide tabs' : 'Choose tabs / windows', 'session-expand', { id: s.id }, 'small')}${C.btn('Rename', 'session-rename', { id: s.id }, 'small')}
          <select class="adv-select" data-adv-change="session-move" data-id="${C.attr(s.id)}" aria-label="Move session to folder">${folderOptions(s.folderId)}</select>
          ${C.btn('Delete', 'session-delete', { id: s.id }, 'small danger')}</div>
        ${tabList}
      </div>`;
    }).join('');
    const closed = (SV.closedWindows || []).map((w) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(C.fmtDate(w.at))} · ${w.tabs.length} tab(s)</span><span class="adv-sub" style="display:block;white-space:normal">${w.tabs.slice(0, 5).map((t) => C.h(t.title || t.url)).join(' · ')}${w.tabs.length > 5 ? ' …' : ''}</span></span>${C.btn('Restore window', 'closed-restore', { id: w.id }, 'small primary')}${C.btn('✕', 'closed-delete', { id: w.id }, 'small icon danger', 'title="Remove from list" aria-label="Remove from list"')}</li>`).join('');
    const backups = (SV.backups || []).map((b) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(C.fmtDate(b.at))}</span><span class="adv-sub" style="display:block">${C.h(b.reason || 'automatic')} · ${b.count} saved session(s)</span></span>${C.btn('Restore this backup', 'backup-restore', { index: b.index }, 'small')}</li>`).join('');
    const folderChips = folders.map((f) => `<span class="adv-pill info">${C.h(f.name)} <button type="button" class="adv-btn small icon" data-adv-action="session-folder-delete" data-id="${C.attr(f.id)}" title="Delete folder (sessions are kept)" aria-label="Delete folder ${C.attr(f.name)}">×</button></span>`).join(' ');
    const body = `<div class="adv-danger-note" style="margin-bottom:9px"><strong>Privacy:</strong> exported and backed-up sessions contain page addresses, titles, pinned flags and group names only. They never contain passwords, sign-in cookies or form data. Page addresses can still include private search words or tokens, so keep export files private.</div>
      ${C.section('Save the current tabs', `<div class="adv-row"><input id="adv-s-name" class="adv-input grow" type="text" maxlength="80" placeholder="Session name, e.g. Research reading" aria-label="Session name"><select id="adv-s-folder" class="adv-select" aria-label="Session folder">${folderOptions('')}</select>${C.btn(`Save ${currentTabs.length} open tab(s)`, 'session-save-current', {}, 'small primary')}</div>
        <textarea id="adv-s-desc" class="adv-textarea" maxlength="400" placeholder="Description (optional)" style="margin-top:6px;min-height:40px"></textarea>
        <p class="adv-hint">Saves every open web tab of this window, including hibernating tabs. Private tabs are never saved.</p>`)}
      ${C.section('Folders', `<div class="adv-row"><input id="adv-s-folder-new" class="adv-input" type="text" maxlength="50" placeholder="New folder name" aria-label="New folder name">${C.btn('Add folder', 'session-folder-add', {}, 'small')}</div><div class="adv-row" style="margin-top:6px">${folderChips || '<span class="adv-hint">No folders yet.</span>'}</div>`)}
      ${C.section(`Saved sessions (${items.length}${q ? ` of ${SV.items.length}` : ''})`, `<div class="adv-row" style="margin-bottom:7px"><input id="adv-s-query" class="adv-input grow" type="text" placeholder="Search sessions, descriptions and page addresses" aria-label="Search saved sessions" value="${C.attr(st.sessionQuery)}" data-adv-input="session-query">${C.btn('Export all to file', 'session-export-file', {}, 'small')}${C.btn('Show export text', 'session-export-text', {}, 'small')}${C.btn('Import from file', 'session-import-file', {}, 'small')}${C.btn('Back up now', 'session-backup-now', {}, 'small')}</div>
        ${st.exportText ? `<div class="adv-section"><h3>Export text ${C.pill('Ready to copy', 'ok')}</h3><p class="adv-hint">${C.h(st.exportText.warning || '')}</p><textarea class="adv-textarea" id="adv-s-export-text" readonly style="min-height:110px">${C.h(st.exportText.text || '')}</textarea><div class="adv-row" style="margin-top:5px">${C.btn('Close export text', 'session-export-text-close', {}, 'small')}</div></div>` : ''}
        ${itemHtml ? `<div class="adv-list flat">${itemHtml}</div>` : C.empty(q ? 'No saved session matches that search.' : 'No saved sessions yet. Save the current tabs above.')}`)}
      <div class="adv-grid two">
        ${C.section('Import sessions', `<p class="adv-hint" style="margin-top:0">Paste the text of a SATRINE session export, or use “Import from file”. Imported sessions are added to your list; folders in the export are created when missing. A warning from the export file is shown when it is present.</p><textarea id="adv-s-import-text" class="adv-textarea" spellcheck="false" placeholder='Paste a "satrine-session-export" file'></textarea><div class="adv-row" style="margin-top:5px">${C.btn('Import pasted sessions', 'session-import-text', {}, 'small primary')}</div>`)}
        <div>
          ${C.section(`Closed windows (${(SV.closedWindows || []).length})`, closed ? `<ul class="adv-list">${closed}</ul><p class="adv-hint">SATRINE is a single-window browser. A snapshot is saved when a window with web tabs closes. Restoring opens that window's tabs in this window, where you can choose the ones you need.</p>` : C.empty('No closed window snapshots are stored.'))}
          ${C.section(`Local backups (${backups.length})`, backups ? `<ul class="adv-list">${backups}</ul><p class="adv-hint">SATRINE keeps up to six local backups: after saving, before a delete and once a day when sessions exist. Restoring a backup replaces the current saved list.</p>` : C.empty('No backups yet.'))}
        </div>
      </div>`;
    return C.frame('sessions', body, { wide: true });
  };
  const sessionById = (id) => ((C.S.sessions && C.S.sessions.items) || []).find((s) => s.id === id);
  R.actions['session-save-current'] = async () => {
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const name = val('adv-s-name') || `Session ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    const res = await C.call('sessionSaveCurrent', { name, description: val('adv-s-desc'), folderId: val('adv-s-folder') }, { quiet: true });
    C.toast(res.ok ? `Saved “${res.item.name}” (${res.item.tabs.length} tabs).` : (res.error || 'Could not save the session.'), res.ok ? 'success' : 'error');
  };
  R.actions['session-folder-add'] = async () => { const el = document.getElementById('adv-s-folder-new'); const name = el ? el.value.trim() : ''; if (!name) { C.toast('Enter a folder name.', 'error'); return; } const res = await C.call('sessionFolderAdd', { name }, { quiet: true }); if (!res.ok) C.toast(res.error || 'Could not add the folder.', 'error'); };
  R.actions['session-folder-delete'] = (ds) => C.confirmAsk({ title: 'Delete this folder?', message: 'Sessions in the folder are kept; they move to “No folder”.', confirmLabel: 'Delete folder', onYes: async () => { await C.call('sessionFolderDelete', { id: ds.id }, { quiet: true }); C.openTool('sessions'); } });
  R.actions['session-restore'] = async (ds) => {
    const s = sessionById(ds.id); if (!s) return;
    const res = await C.call('sessionRestore', { id: ds.id }, { quiet: true });
    if (res.ok) { C.closeModal(); C.toast(`Restored ${res.opened} tab(s) from “${s.name}”.`, 'success'); } else C.toast(res.error || 'Could not restore the session.', 'error');
  };
  R.actions['session-restore-window'] = async (ds) => {
    const s = sessionById(ds.id); if (!s) return;
    const res = await C.call('sessionRestore', { id: ds.id, windows: [Number(ds.window) || 0] }, { quiet: true });
    if (res.ok) { C.closeModal(); C.toast(`Restored ${res.opened} tab(s) from Window 1.`, 'success'); } else C.toast(res.error || 'Could not restore the window.', 'error');
  };
  R.actions['session-restore-selected'] = async (ds) => {
    const s = sessionById(ds.id); const idx = (C.st.sessionSel && C.st.sessionSel[s ? s.id : '']) || [];
    if (!idx.length) { C.toast('Choose at least one tab.', 'info'); return; }
    const res = await C.call('sessionRestore', { id: ds.id, indexes: idx }, { quiet: true });
    if (res.ok) { C.closeModal(); C.toast(`Restored ${res.opened} selected tab(s).`, 'success'); } else C.toast(res.error || 'Could not restore the tabs.', 'error');
  };
  R.actions['session-select-all'] = (ds) => { const s = sessionById(ds.id); if (!s) return; C.st.sessionSel = { ...(C.st.sessionSel || {}), [ds.id]: s.tabs.map((_t, i) => i) }; C.ui.renderModal(); };
  R.actions['session-expand'] = (ds) => { C.st.sessionOpen = C.st.sessionOpen === ds.id ? '' : ds.id; C.ui.renderModal(); };
  R.actions['session-rename'] = (ds) => { C.st.sessionEdit = { id: ds.id }; C.ui.renderModal(); };
  R.actions['session-rename-cancel'] = () => { C.st.sessionEdit = null; C.ui.renderModal(); };
  R.actions['session-rename-save'] = async (ds) => {
    const name = ((document.getElementById('adv-s-edit-name') || {}).value || '').trim();
    const description = ((document.getElementById('adv-s-edit-desc') || {}).value || '').trim();
    C.st.sessionEdit = null;
    if (!name) { C.toast('A session needs a name.', 'error'); C.ui.renderModal(); return; }
    await C.call('sessionUpdate', { id: ds.id, name, description }, { quiet: true });
  };
  R.actions['session-delete'] = (ds) => { const s = sessionById(ds.id); if (!s) return; C.confirmAsk({ title: `Delete saved session “${s.name}”?`, message: 'A safety copy of your saved sessions is written to the local backups first, so you can restore it from Local backups.', confirmLabel: 'Delete session', onYes: async () => { await C.call('sessionDelete', { id: ds.id, confirm: true }, { quiet: true }); C.openTool('sessions'); } }); };
  R.actions['session-export-file'] = async () => { const res = await C.call('sessionExportFile', {}, { quiet: true }); if (res.ok) C.toast(`Exported ${res.count} session(s) to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.actions['session-export-text'] = async () => { const res = await C.call('sessionExportText', {}, { quiet: true }); if (res.ok) { C.st.exportText = { text: res.text, warning: res.warning }; C.ui.renderModal(); } else C.toast(res.error || 'Nothing to export.', 'error'); };
  R.actions['session-export-text-close'] = () => { C.st.exportText = null; C.ui.renderModal(); };
  R.actions['session-import-file'] = async () => { const res = await C.call('sessionImportFile', {}, { quiet: true }); if (res.ok) { C.toast(`Imported ${res.added} session(s).`, 'success'); C.ui.renderModal(); } else if (!res.canceled) C.toast(res.error || 'Import failed.', 'error'); };
  R.actions['session-import-text'] = async () => { const el = document.getElementById('adv-s-import-text'); const text = el ? el.value : ''; if (!text.trim()) { C.toast('Paste session export text first.', 'error'); return; } const res = await C.call('sessionImportText', { text }, { quiet: true }); C.toast(res.ok ? `Imported ${res.added} session(s).` : (res.error || 'Import failed.'), res.ok ? 'success' : 'error'); };
  R.actions['session-backup-now'] = async () => { await C.call('sessionBackupNow', {}, { quiet: true }); C.toast('Local session backup saved.', 'success'); };
  R.actions['backup-restore'] = (ds) => C.confirmAsk({ title: 'Restore this local backup?', message: 'Your current saved sessions list is replaced by the backup. A backup of the current list is written first.', confirmLabel: 'Restore backup', onYes: async () => { const res = await C.call('sessionRestoreBackup', { index: Number(ds.index) || 0, confirm: true }, { quiet: true }); C.toast(res.ok ? `Restored ${res.sessions} saved session(s).` : (res.error || 'Restore failed.'), res.ok ? 'success' : 'error'); C.openTool('sessions'); } });
  R.actions['closed-restore'] = async (ds) => { const res = await C.call('sessionRestoreClosed', { id: ds.id }, { quiet: true }); if (res.ok) { C.closeModal(); C.toast(`Restored ${res.opened} tab(s) from the closed window.`, 'success'); } else C.toast(res.error || 'Could not restore.', 'error'); };
  R.actions['closed-delete'] = async (ds) => { await C.call('sessionClosedDelete', { id: ds.id }, { quiet: true }); C.ui.renderModal(); };
  R.changes['session-move'] = async (value, ds) => { await C.call('sessionUpdate', { id: ds.id, folderId: value }, { quiet: true }); };
  R.changes['session-select'] = (value, ds) => {
    const id = ds.id; const idx = Number(ds.index) || 0;
    const cur = new Set((C.st.sessionSel && C.st.sessionSel[id]) || []);
    if (value) cur.add(idx); else cur.delete(idx);
    C.st.sessionSel = { ...(C.st.sessionSel || {}), [id]: [...cur].sort((a, b) => a - b) };
    C.ui.renderModal();
  };
  R.inputs['session-query'] = (value) => { C.st.sessionQuery = value; C.ui.renderModal(); };

  // =====================================================================
  // 13 - Quick Commands panel
  // =====================================================================
  function cmdLabel(id) {
    const cmd = C.COMMAND_MAP[id]; if (cmd) return cmd.title;
    if (String(id).indexOf('tool:') === 0) { const t = C.TOOL_MAP[String(id).slice(5)]; return t ? 'Open ' + t.title : String(id); }
    return String(id);
  }
  R.render.commands = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('commands', C.empty('Loading...'));
    const CM = S.commands;
    const targetOptions = C.COMMANDS.map((c) => `<option value="${C.attr(c.id)}">${C.h(c.title)}</option>`).join('') + C.TOOLS.map((t) => `<option value="tool:${t.id}">Open ${C.h(t.title)}</option>`).join('');
    const aliases = Object.entries(CM.aliases || {}).map(([alias, target]) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(alias)} <span class="adv-muted">→</span> ${C.h(cmdLabel(target))}</span></span>${C.btn('Run', 'alias-run', { alias }, 'small')}${C.btn('✕', 'alias-remove', { alias }, 'small icon danger', 'title="Remove alias" aria-label="Remove alias"')}</li>`).join('');
    const customs = (CM.custom || []).map((c) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(c.name)}</span><span class="adv-sub" style="display:block;white-space:normal">${c.sequence.map((id) => C.h(cmdLabel(id))).join(' → ')}</span></span>${C.btn('Run', 'custom-run', { id: c.id }, 'small primary')}${C.btn('✕', 'custom-delete', { id: c.id }, 'small icon danger', 'title="Delete custom command" aria-label="Delete custom command"')}</li>`).join('');
    const draft = (st.seqDraft || []).map((id, i) => `<span class="adv-pill info">${i + 1}. ${C.h(cmdLabel(id))} <button type="button" class="adv-btn small icon" data-adv-action="custom-step-remove" data-index="${i}" title="Remove step" aria-label="Remove step">×</button></span>`).join(' ');
    const recent = (CM.recent || []).map((id) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(cmdLabel(id) === id ? id : cmdLabel(id))}</span></span>${C.btn('Run', 'palette-run-recent', { id }, 'small')}</li>`).join('');
    const body = `<div class="adv-section"><h3>Universal command palette ${C.pill('Ctrl + Shift + P', 'info')}</h3><div class="adv-row">${C.btn('Open Quick Commands', 'open-palette', {}, 'primary')}<span class="adv-hint">Search tools, settings, open tabs, bookmarks, history, sessions, containers, commands and your custom commands. Use ↑ ↓ and Enter. Destructive commands ask for confirmation first.</span></div></div>
      <div class="adv-grid two">
        ${C.section('Command aliases', `${aliases ? `<ul class="adv-list">${aliases}</ul>` : '<p class="adv-hint" style="margin-top:0">No aliases yet. An alias is a short word that runs a command from Quick Commands.</p>'}<div class="adv-row" style="margin-top:6px"><input id="adv-alias-new" class="adv-input" type="text" maxlength="40" placeholder="Alias, e.g. work" aria-label="New alias"><select id="adv-alias-target" class="adv-select" aria-label="Command for the alias">${targetOptions}</select>${C.btn('Add alias', 'alias-add', {}, 'small primary')}</div>`)}
        ${C.section('Custom commands (sequences)', `${customs ? `<ul class="adv-list">${customs}</ul>` : '<p class="adv-hint" style="margin-top:0">No custom commands yet. A custom command runs several commands in order.</p>'}<div class="adv-row" style="margin-top:6px"><input id="adv-custom-name" class="adv-input" type="text" maxlength="60" placeholder="Command name, e.g. Morning news" aria-label="Custom command name"><input id="adv-custom-desc" class="adv-input grow" type="text" maxlength="160" placeholder="Description (optional)" aria-label="Custom command description"></div><div class="adv-row" style="margin-top:5px"><select id="adv-custom-step" class="adv-select" aria-label="Command to add to the sequence">${targetOptions}</select>${C.btn('Add step', 'custom-step-add', {}, 'small')}${C.btn('Save custom command', 'custom-save', {}, 'small primary', draft ? '' : 'disabled')}</div><div class="adv-row" style="margin-top:6px">${draft || '<span class="adv-hint">Steps: none yet.</span>'}</div>`)}
      </div>
      ${C.section('Recent commands', recent ? `<ul class="adv-list">${recent}</ul>` : C.empty('No commands run yet.'))}
      ${C.section('Examples that work out of the box', `<div class="adv-row" style="gap:5px">${['open workspace business', 'switch profile personal', 'find duplicate tabs', 'open tracker intelligence', 'restore last closed tab', 'hibernate background tabs', 'clear website data for the current website', 'toggle vertical tabs'].map((x) => C.pill(x)).join(' ')}</div><p class="adv-hint">“Open workspace Business” opens a saved Session Vault session or folder named Business. SATRINE has one browser profile per computer, so “Switch profile Personal” opens Smart Containers and explains the supported way to keep separate logins. “Clear website data” is destructive and always asks first.</p>`)}`;
    return C.frame('commands', body, { wide: true });
  };
  R.actions['alias-add'] = async () => {
    const alias = ((document.getElementById('adv-alias-new') || {}).value || '').trim().toLowerCase();
    const target = (document.getElementById('adv-alias-target') || {}).value || '';
    if (!alias) { C.toast('Enter an alias word.', 'error'); return; }
    const aliases = { ...(C.S.commands.aliases || {}), [alias]: target };
    await C.call('commandsSave', { aliases }, { quiet: true });
    C.toast(`Alias “${alias}” added.`, 'success');
  };
  R.actions['alias-remove'] = async (ds) => { const aliases = { ...(C.S.commands.aliases || {}) }; delete aliases[ds.alias]; await C.call('commandsSave', { aliases }, { quiet: true }); };
  R.actions['alias-run'] = (ds) => { const target = (C.S.commands.aliases || {})[ds.alias]; if (target) { C.closeModal(); C.runCommandId(target); } };
  R.actions['custom-step-add'] = () => { const id = (document.getElementById('adv-custom-step') || {}).value; if (!id) return; if ((C.st.seqDraft || []).length >= 12) { C.toast('A custom command can have up to 12 steps.', 'info'); return; } C.st.seqDraft = [...(C.st.seqDraft || []), id]; C.ui.renderModal(); };
  R.actions['custom-step-remove'] = (ds) => { const list = (C.st.seqDraft || []).slice(); list.splice(Number(ds.index) || 0, 1); C.st.seqDraft = list; C.ui.renderModal(); };
  R.actions['custom-save'] = async () => {
    const name = ((document.getElementById('adv-custom-name') || {}).value || '').trim();
    const description = ((document.getElementById('adv-custom-desc') || {}).value || '').trim();
    if (!name) { C.toast('Give the custom command a name.', 'error'); return; }
    if (!(C.st.seqDraft || []).length) { C.toast('Add at least one step.', 'error'); return; }
    const list = (C.S.commands.custom || []).map((c) => ({ id: c.id, name: c.name, description: c.description, sequence: c.sequence })).concat([{ id: '', name, description, sequence: C.st.seqDraft }]);
    const res = await C.call('commandsSave', { custom: list }, { quiet: true });
    if (res.ok) { C.st.seqDraft = []; C.toast(`Custom command “${name}” saved.`, 'success'); }
  };
  R.actions['custom-run'] = async (ds) => { const c = (C.S.commands.custom || []).find((x) => x.id === ds.id); if (!c) return; C.closeModal(); for (const step of c.sequence) { await C.runCommandId(step); await new Promise((r) => setTimeout(r, 250)); } };
  R.actions['custom-delete'] = async (ds) => { const list = (C.S.commands.custom || []).filter((c) => c.id !== ds.id).map((c) => ({ id: c.id, name: c.name, description: c.description, sequence: c.sequence })); await C.call('commandsSave', { custom: list }, { quiet: true }); };
  R.actions['palette-run-recent'] = (ds) => { C.closeModal(); C.runCommandId(ds.id); };

  // =====================================================================
  // 14 - Media Studio
  // =====================================================================
  R.render.media = () => {
    const S = C.S; if (!S) return C.frame('media', C.empty('Loading...'));
    const M = S.media; const prefs = M.prefs; const sessions = M.sessions || [];
    const cards = sessions.map((m) => `<div class="adv-cont-card">
      <header><span class="adv-dot" style="background:${m.playing ? '#3ddc97' : '#7c8aa0'}"></span><strong>${C.h(m.title || 'Playing media')}</strong>${m.playing ? C.pill('Playing', 'ok') : C.pill('Paused')}${m.video ? C.pill('Video') : C.pill('Audio only')}${m.muted ? C.pill('Muted', 'warn') : ''}</header>
      <div class="adv-sub" style="white-space:normal">${m.artist ? `${C.h(m.artist)} · ` : ''}${C.h(m.site || '')}${m.tabTitle ? ` · Tab: ${C.h(m.tabTitle)}` : ''}</div>
      <div class="adv-sub">${m.duration > 0 ? `${fmtTime(m.currentTime)} / ${fmtTime(m.duration)}` : `${fmtTime(m.currentTime)} played`} · speed ${m.rate}×${m.subtitles && m.subtitles.length ? ` · subtitles: ${m.subtitleActive ? C.h(m.subtitleActive) : 'off'} (${m.subtitles.length} tracks)` : ''}</div>
      <div class="adv-row">
        ${C.btn(m.playing ? 'Pause' : 'Play', 'media-cmd', { tab: m.tabId, cmd: 'toggle' }, 'small primary')}${C.btn('−15s', 'media-cmd', { tab: m.tabId, cmd: 'seek-by', value: -15 }, 'small')}${C.btn('+15s', 'media-cmd', { tab: m.tabId, cmd: 'seek-by', value: 15 }, 'small')}
        ${C.btn('Mute', 'media-cmd', { tab: m.tabId, cmd: 'mute' }, 'small')}
        <select class="adv-select" data-adv-change="media-rate" data-tab="${C.attr(m.tabId)}" aria-label="Playback speed">${MEDIA_SPEEDS.map((v) => `<option value="${v}"${Math.abs(v - m.rate) < 0.01 ? ' selected' : ''}>${v}×</option>`).join('')}</select>
        ${C.btn('Picture-in-Picture', 'media-pip', { tab: m.tabId }, 'small', m.video ? '' : 'disabled title="Audio only has no picture"')}
        ${m.subtitles && m.subtitles.length ? C.btn('Next subtitle track', 'media-cmd', { tab: m.tabId, cmd: 'subtitle-next' }, 'small') : ''}
        ${C.btn('Go to tab', 'media-return', { tab: m.tabId }, 'small')}
      </div>
    </div>`).join('');
    const body = `<div class="adv-section"><h3>Active media ${C.pill(sessions.length + ' session(s)', sessions.length ? 'ok' : '')}</h3>
      <p class="adv-hint">SATRINE reads the real media element (video or audio) of each tab. Play, pause, seek, mute, speed and subtitle controls act on that element in the page. A tab that only plays sound is shown from the browser's audio indicator.</p>
      <div class="adv-row" style="margin:6px 0">${C.btn(M.floatOpen ? 'Floating remote is open' : 'Open floating remote', 'media-float-open', {}, 'small primary', M.floatOpen ? 'disabled' : '')}${C.btn('Close floating remote', 'media-float-close', {}, 'small', M.floatOpen ? '' : 'disabled')}${C.btn('Refresh', 'media-refresh', {}, 'small')}</div>
      ${cards ? `<div class="adv-grid two">${cards}</div>` : C.empty('Nothing is playing right now. Start a video or audio file in any tab.')}</div>
      ${C.section('Floating remote and preferences', `
        <p class="adv-hint" style="margin-top:0">Media keyboard shortcuts in Advanced Mode: <strong>Ctrl+Alt+Space</strong> play or pause, <strong>Ctrl+Alt+Left</strong> and <strong>Ctrl+Alt+Right</strong> skip 15 seconds back or forward, <strong>Ctrl+Alt+M</strong> mute. In the floating window, Space toggles play and pause. Shortcuts act on the active tab's media element.</p>
        <div class="adv-row"><label class="adv-check"><input id="adv-media-remember" type="checkbox" ${prefs.rememberBounds !== false ? 'checked' : ''}> Remember floating window position and size</label>
        <label class="adv-check"><input id="adv-media-ontop" type="checkbox" ${prefs.keepFloatingOnTop !== false ? 'checked' : ''}> Keep the floating window above other windows</label>
        <label class="adv-check">Default speed <select id="adv-media-speed" class="adv-select" aria-label="Default playback speed">${MEDIA_SPEEDS.map((v) => `<option value="${v}"${Number(prefs.defaultSpeed) === v ? ' selected' : ''}>${v}×</option>`).join('')}</select></label>
        <label class="adv-check"><input id="adv-media-autopip" type="checkbox" ${prefs.autoPip ? 'checked' : ''}> Try Picture-in-Picture automatically when you switch tabs (best effort)</label>
        ${C.btn('Save media preferences', 'media-prefs-save', {}, 'small primary')}</div>
        <p class="adv-hint">The floating remote is a small always-on-top SATRINE window with play/pause, ±15 seconds, speed, volume, mute, Picture-in-Picture and “Go to tab”. It shows information about the media; the video picture itself stays in the page or in Chromium's Picture-in-Picture window. Position and size are saved when you move or resize it, and clamped to the screen next time.</p>`)}
      ${C.section('Limits you should know', `<ul class="adv-hint" style="margin:0;padding-left:16px"><li>Picture-in-Picture is a browser feature that websites can disable. Protected (DRM) videos from streaming services usually refuse it. SATRINE reports the exact answer from the page instead of pretending it worked.</li><li>Chromium owns the Picture-in-Picture window: SATRINE cannot move or resize it. Use the floating remote for position and size control of your controls.</li><li>Subtitles can only be changed for text tracks the page exposes to the browser.</li><li>Automatic Picture-in-Picture can be refused by Chromium when the page did not receive a click.</li></ul>`)}`;
    return C.frame('media', body, { wide: true });
  };
  async function mediaCmd(tabId, action, value) {
    const res = await C.api.advCall('mediaCmd', { tabId, action, value });
    if (res && res.message) C.toast(res.message, 'success');
    else if (res && !res.ok) C.toast((res && res.error) || 'The page did not accept the media command.', 'error');
    C.ui.renderModal();
    return res;
  }
  R.actions['media-cmd'] = (ds) => mediaCmd(ds.tab, ds.cmd, ds.value === undefined ? undefined : Number(ds.value));
  R.actions['media-pip'] = (ds) => mediaCmd(ds.tab, 'pip');
  R.actions['media-return'] = async (ds) => { const res = await C.call('mediaReturnTab', { tabId: ds.tab }, { quiet: true }); if (res.ok) C.closeModal(); else C.toast(res.error || 'Could not go to the tab.', 'error'); };
  R.actions['media-refresh'] = async () => { await C.call('mediaState', {}, { quiet: true }); };
  R.actions['media-float-open'] = async () => { const res = await C.call('mediaFloatOpen', {}, { quiet: true }); if (!res.ok) C.toast(res.error || 'Could not open the floating window.', 'error'); };
  R.actions['media-float-close'] = async () => { await C.call('mediaFloatClose', {}, { quiet: true }); };
  R.actions['media-prefs-save'] = async () => {
    const checked = (id) => Boolean((document.getElementById(id) || {}).checked);
    const res = await C.call('mediaPrefsSet', { prefs: { rememberBounds: checked('adv-media-remember'), keepFloatingOnTop: checked('adv-media-ontop'), defaultSpeed: Number((document.getElementById('adv-media-speed') || {}).value) || 1, autoPip: checked('adv-media-autopip') } }, { quiet: true });
    C.toast(res.ok ? 'Media preferences saved.' : (res.error || 'Could not save.'), res.ok ? 'success' : 'error');
  };
  R.changes['media-rate'] = (value, ds) => mediaCmd(ds.tab, 'rate', Number(value) || 1);

  // =====================================================================
  // 15 - Connection Inspector
  // =====================================================================
  R.render.connection = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('connection', C.empty('Loading...'));
    const httpTabs = (S.tabs || []).filter((t) => /^https?:/i.test(t.url || ''));
    const tabId = st.connTabId && httpTabs.some((t) => t.id === st.connTabId) ? st.connTabId : (httpTabs.some((t) => t.id === S.activeTabId) ? S.activeTabId : (httpTabs[0] ? httpTabs[0].id : ''));
    const tab = httpTabs.find((t) => t.id === tabId) || null;
    const r = st.conn && st.conn.tabId === tabId ? st.conn.report : null;
    const tabSelect = `<select class="adv-select" data-adv-change="conn-tab" aria-label="Tab to inspect">${httpTabs.map((t) => `<option value="${C.attr(t.id)}"${t.id === tabId ? ' selected' : ''}>${C.h((t.title || t.url || 'Tab').slice(0, 60))} — ${C.h(t.host || '')}</option>`).join('')}</select>`;
    let reportHtml = '';
    if (r) {
      const cert = r.certificate || {}; const tls = r.tls || {}; const cs = r.certificateStatus || {};
      const reqRows = (r.requests || []).slice(0, 80).map((q) => `<tr class="${q.error ? 'bad' : (q.blocked ? 'blk' : '')}"><td>${C.h(q.method || 'GET')}</td><td>${q.status || (q.error ? '—' : '')}</td><td>${C.h(q.type || '')}</td><td class="adv-url">${C.h(q.host || '')}${C.h((q.url || '').replace(/^https?:\/\/[^/]+/, '').slice(0, 90))}</td><td>${q.durationMs == null ? '—' : q.durationMs + ' ms'}</td><td>${q.blocked ? C.pill('Blocked', 'warn') : ''}${q.tracker ? C.pill('Tracker', 'bad') : ''}${q.thirdParty ? C.pill('Third-party', 'info') : ''}${q.error ? C.pill(C.h(q.error.slice(0, 30)), 'bad') : ''}${q.redirectTo ? C.pill('Redirect', 'info') : ''}</td></tr>`).join('');
      const certStateText = { valid: 'Valid now', expired: 'Expired', 'not-yet-valid': 'Not valid yet', unknown: 'Unknown' }[cs.state] || cs.state;
      reportHtml = `<div class="adv-grid two">
        ${C.section('Page and connection', `<dl class="adv-kv"><dt>Page</dt><dd>${C.h((r.page || {}).title || '')}</dd><dt>Address</dt><dd class="adv-mono">${C.h((r.page || {}).url || '')}</dd><dt>Connection</dt><dd>${r.https ? C.pill('HTTPS: encrypted connection', 'ok') : C.pill('Not HTTPS: not encrypted', 'bad')}</dd><dt>TLS</dt><dd>${r.https ? `${C.h(tls.protocol || 'unknown')} · ${C.h(tls.cipher || 'unknown cipher')}` : 'No TLS on this page'}</dd>${r.probeError ? `<dt>Probe problem</dt><dd class="adv-warn">${C.h(r.probeError)}</dd>` : ''}</dl>
          <p class="adv-hint">${C.h(r.note || '')}</p>`)}
        ${C.section('Certificate', r.https ? `<dl class="adv-kv"><dt>Issued to</dt><dd>${C.h(cert.subject || '—')}</dd><dt>Issued by</dt><dd>${C.h(cert.issuer || '—')}</dd><dt>Valid from</dt><dd>${C.h(cert.validFrom || '—')}</dd><dt>Valid to</dt><dd>${C.h(cert.validTo || '—')}</dd><dt>Status</dt><dd>${C.pill(certStateText, cs.valid ? 'ok' : (cs.state === 'unknown' ? '' : 'bad'))}${cs.daysLeft != null ? ` ${C.pill(cs.daysLeft + ' days left')}` : ''}</dd><dt>Names on certificate</dt><dd>${C.h(cert.subjectAltName || '—')}</dd><dt>SHA-256 fingerprint</dt><dd class="adv-mono">${C.h(cert.fingerprint256 || '—')}</dd></dl>` : `<p class="adv-hint">This page is not using HTTPS, so there is no certificate.</p>`)}
      </div>
      <div class="adv-grid two">
        ${C.section('DNS results', (r.dns && (r.dns.addresses || []).length) ? `<div class="adv-row">${r.dns.addresses.map((a) => C.pill(`${a.address} (IPv${a.family})`, 'info')).join(' ')}</div>` : `<p class="adv-hint">${C.h((r.dns && r.dns.error) || 'No DNS result.')}</p>`)}
        ${C.section('Summary', `<div class="adv-stat-row"><div class="adv-stat"><b>${r.summary.total}</b><span>requests seen</span></div><div class="adv-stat"><b>${r.summary.blocked}</b><span>blocked</span></div><div class="adv-stat"><b>${r.summary.failed}</b><span>failed</span></div><div class="adv-stat"><b>${r.summary.averageMs == null ? '—' : r.summary.averageMs + ' ms'}</b><span>average time</span></div></div>`)}
      </div>
      ${C.section('Third-party connections', (r.thirdParty || []).length ? `<div class="adv-row">${r.thirdParty.slice(0, 40).map((t) => C.pill(`${t.host} · ${t.count}${t.blocked ? ` (${t.blocked} blocked)` : ''}`, t.blocked ? 'warn' : 'info')).join(' ')}</div>` : '<p class="adv-hint">No third-party connections were recorded for this page yet.</p>')}
      ${C.section('Redirects', (r.redirects || []).length ? `<ul class="adv-list">${r.redirects.map((x) => `<li class="adv-item"><span class="adv-grow"><span class="adv-sub" style="white-space:normal">${C.h(x.url)} → ${C.h(x.to)}</span></span>${C.pill('HTTP ' + (x.status || ''))}</li>`).join('')}</ul>` : '<p class="adv-hint">No redirects were recorded.</p>')}
      ${C.section('Failed requests', (r.failed || []).length ? `<div class="adv-table-wrap"><table class="adv-table"><thead><tr><th>Request</th><th>Error</th></tr></thead><tbody>${r.failed.map((f) => `<tr class="bad"><td class="adv-url">${C.h(f.url)}</td><td>${C.h(f.error)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="adv-hint">No failed requests were recorded.</p>')}
      ${C.section('Requests', reqRows ? `<div class="adv-table-wrap"><table class="adv-table"><thead><tr><th>Method</th><th>Status</th><th>Type</th><th>Host and path</th><th>Time</th><th>Flags</th></tr></thead><tbody>${reqRows}</tbody></table></div>` : `<p class="adv-hint">No requests are recorded for this page yet.</p>`)}
      <p class="adv-hint">${C.h(r.probeNote || '')} ${C.h(r.requestNote || '')} ${C.h(r.limitNote || '')}</p>`;
    }
    const body = `<div class="adv-section"><h3>Inspect the connection of one tab</h3>
      <div class="adv-row"><span class="adv-hint">Tab</span>${httpTabs.length ? tabSelect : ''}${tab ? C.btn('Run connection report', 'conn-run', {}, 'primary') : ''}${r ? C.btn('Export JSON', 'conn-export-json', {}, 'small') + C.btn('Export text report', 'conn-export-txt', {}, 'small') : ''}</div>
      <p class="adv-hint">The report reads the certificate and TLS details with a direct secure connection test, looks up DNS from this computer and lists the requests this tab made since it opened the page. A valid certificate means the connection is encrypted and the certificate matches the website name. It does not prove that the website is honest, official or safe.</p></div>
      ${!httpTabs.length ? C.empty('Open a website tab first.') : (!r ? C.section('Ready', `<p class="adv-hint" style="margin-top:0">${tab ? `Selected tab: <strong>${C.h(tab.host || '')}</strong> (${/^https:/i.test(tab.url || '') ? 'HTTPS' : 'not HTTPS'}). Reload the page, then run the report to collect its requests.` : 'Choose a tab.'}</p>`) : reportHtml)}`;
    return C.frame('connection', body, { wide: true });
  };
  R.actions['conn-run'] = async () => {
    const st = C.st; const S = C.S;
    const httpTabs = (S.tabs || []).filter((t) => /^https?:/i.test(t.url || ''));
    const tabId = st.connTabId && httpTabs.some((t) => t.id === st.connTabId) ? st.connTabId : (httpTabs.some((t) => t.id === S.activeTabId) ? S.activeTabId : (httpTabs[0] ? httpTabs[0].id : ''));
    if (!tabId) { C.toast('Open a website tab first.', 'info'); return; }
    C.toast('Testing TLS, DNS and collecting requests...', 'info');
    const res = await C.call('connReport', { tabId }, { quiet: true });
    if (res.ok) { st.conn = { tabId, report: res.report }; C.ui.renderModal(); } else C.toast(res.error || 'The report failed.', 'error');
  };
  R.actions['conn-export-json'] = async () => { const res = await C.call('connExport', { tabId: (C.st.conn && C.st.conn.tabId) || '', format: 'json' }, { quiet: true }); if (res.ok) C.toast(`Connection report saved to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.actions['conn-export-txt'] = async () => { const res = await C.call('connExport', { tabId: (C.st.conn && C.st.conn.tabId) || '', format: 'txt' }, { quiet: true }); if (res.ok) C.toast(`Text report saved to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.changes['conn-tab'] = (value) => { C.st.connTabId = value; C.st.conn = null; C.ui.renderModal(); };
})();
