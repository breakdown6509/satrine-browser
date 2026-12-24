'use strict';

/* SATRINE Advanced Mode - Release 1 panels: Control Center, Site Control Center, Tracker Intelligence,
   Tab Command, Bookmark Intelligence, Cookie Control. Registers itself into window.SatrineAdvRegistry. */
(() => {
  const R = window.SatrineAdvRegistry = window.SatrineAdvRegistry || { render: {}, actions: {}, changes: {}, inputs: {}, init: [] };
  let C = null;
  R.init.push((ctx) => { C = ctx; });

  const PERM_LABELS = { camera: 'Camera', microphone: 'Microphone', geolocation: 'Location', notifications: 'Notifications', clipboard: 'Clipboard', screen: 'Screen sharing', midi: 'Music devices', downloads: 'Automatic downloads', other: 'Other permissions' };
  const PERM_KEYS = ['camera', 'microphone', 'geolocation', 'notifications', 'clipboard', 'screen', 'midi', 'downloads', 'other'];
  const PRESETS = { trusted: ['Trusted', 'Allow camera, microphone, location, notifications and clipboard for this website.'], standard: ['Standard', 'Use Permission Guardian rules. A permission stays blocked until you allow it.'], restricted: ['Restricted', 'Block camera, microphone, location, notifications and every other permission.'], custom: ['Custom', 'Use the per-permission switches below. Screen sharing is always asked again.'] };
  const CONSENT_LABELS = { ask: 'Ask each time', reject: 'Reject optional cookies', necessary: 'Necessary cookies only', allow: 'Accept optional cookies' };
  const TAB_COLOR_ORDER = ['', 'blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'orange', 'teal', 'grey'];
  const cleanHost = (value) => {
    let raw = String(value || '').trim().toLowerCase();
    if (!raw) return '';
    if (!/^[a-z][a-z0-9+.-]*:\/\//.test(raw)) raw = `https://${raw}`;
    try { const u = new URL(raw); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch (_) { return ''; }
  };

  // =====================================================================
  // Control Center (home)
  // =====================================================================
  function catLabel(id) { const c = C.CATEGORIES.find((x) => x.id === id); return c ? c.label : id; }
  function toolStatus(id) {
    const S = C.S;
    if (!S) return '';
    const tabs = S.tabs || [];
    try {
      if (id === 'sites') { const n = Object.keys(S.sites || {}).length; const cur = S.trackers.siteHost; return `${C.pill(`${n} website${n === 1 ? '' : 's'} with rules`)}${cur && S.sites[cur] ? C.pill(`This site: ${(PRESETS[S.sites[cur].preset] || ['Standard'])[0]}`, S.sites[cur].preset === 'restricted' ? 'warn' : 'ok') : ''}`; }
      if (id === 'trackers') { const st = S.trackers.stats; return `${C.pill(`${st.blocked} blocked`, 'ok')}${C.pill(`${st.allowed} allowed`)}${C.pill(S.settings.blockTrackers ? 'Protection on' : 'Protection off', S.settings.blockTrackers ? 'ok' : 'warn')}`; }
      if (id === 'tabs') { const h = tabs.filter((t) => t.hibernated).length; return `${C.pill(`${tabs.length} tabs`)}${h ? C.pill(`${h} sleeping`) : ''}`; }
      if (id === 'bookmarks') { const rows = S.bookmarks.rows || []; const broken = rows.filter((r) => r.health && !r.health.ok).length; return `${C.pill(`${rows.length} bookmarks`)}${C.pill(`${(S.bookmarks.collections || []).length} collections`)}${broken ? C.pill(`${broken} link problems`, 'warn') : ''}`; }
      if (id === 'cookies') { return `${C.pill(CONSENT_LABELS[S.consent.global] || 'Ask')}${C.pill(`${(S.consent.history || []).length} recorded choices`)}`; }
      if (id === 'extensions') { const rows = S.extensions.rows || []; const en = rows.filter((r) => r.enabled).length; const warn = rows.filter((r) => (r.warnings || []).length).length; const errs = rows.filter((r) => r.error).length; return `${C.pill(`${rows.length} installed`)}${C.pill(`${en} enabled`, 'ok')}${warn ? C.pill(`${warn} warnings`, 'warn') : ''}${errs ? C.pill(`${errs} errors`, 'bad') : ''}`; }
      if (id === 'interface') { const cfg = C.uiConfig(); return cfg ? `${C.pill(`Layout: ${cfg.name}`)}${C.pill(`${(cfg.config.hiddenTools || []).length} hidden tools`)}` : ''; }
      if (id === 'performance') { const s = S.perf.lastSample; const p = S.perf.prefs; return s ? `${C.pill(`${s.totalMB} MB`)}${C.pill(`${s.cpu}% CPU`)}${C.pill((S.perf.profiles[p.profile] || {}).label || p.profile)}` : ''; }
      if (id === 'containers') { const open = (S.containers || []).reduce((n, c) => n + (c.tabs || []).length, 0); return `${C.pill(`${(S.containers || []).length} containers`)}${open ? C.pill(`${open} container tabs`, 'info') : ''}`; }
      if (id === 'display') { const d = S.display; const on = d.enabled && (d.rule.mode !== 'off' || d.rule.fontSize !== 100 || d.rule.fontFamily || d.rule.zoom !== 100 || d.rule.contrast === 'high' || d.rule.readingLayout); return `${C.pill(on ? 'Display changes on' : 'Original appearance', on ? 'ok' : '')}${C.pill(`${Object.keys(d.sites || {}).length} site rules`)}${(d.exclusions || []).length ? C.pill(`${d.exclusions.length} excluded`) : ''}`; }
      if (id === 'multiview') { const m = S.multi; return `${C.pill(m.active ? `Active: ${m.layout === '2v' ? '2 side by side' : m.layout === '2h' ? '2 top and bottom' : m.layout === '3' ? '3 panes' : '4 panes'}` : 'Not active', m.active ? 'ok' : '')}${C.pill(`${(m.savedLayouts || []).length} saved`)}`; }
      if (id === 'sessions') { const s = S.sessions; return `${C.pill(`${s.items.length} saved`)}${C.pill(`${s.closedWindows.length} closed windows`)}${C.pill(`${s.backups.length} backups`)}`; }
      if (id === 'commands') { return `${C.pill(`${(S.commands.recent || []).length} recent`)}${C.pill(`${(S.commands.custom || []).length} custom`)}${C.pill(`${Object.keys(S.commands.aliases || {}).length} aliases`)}`; }
      if (id === 'media') { const n = (S.media.sessions || []).length; return `${C.pill(n ? `${n} active media` : 'No media playing', n ? 'ok' : '')}${S.media.floatOpen ? C.pill('Floating remote open', 'info') : ''}`; }
      if (id === 'connection') { return S.activeHost ? `${C.pill(`Current: ${S.activeHost}`, 'info')}` : C.pill('Open a website to inspect'); }
    } catch (_) { /* ignore status errors */ }
    return '';
  }

  R.render.center = () => {
    const S = C.S; const st = C.st;
    if (!S) return C.frame('center', C.empty('Loading Advanced Mode data...'));
    const q = String(st.centerQuery || '').trim().toLowerCase();
    const cat = st.centerCat || 'all';
    const favs = (S.center && S.center.favorites) || [];
    const list = C.TOOLS.filter((t) => (cat === 'all' || t.cat === cat) && (!q || `${t.title} ${t.desc} ${t.keywords} ${t.id} ${catLabel(t.cat)}`.toLowerCase().includes(q)));
    list.sort((a, b) => (favs.includes(b.id) ? 1 : 0) - (favs.includes(a.id) ? 1 : 0));
    // Each card holds two sibling buttons (open the tool, pin it to the top) so a button is never
    // nested inside another button, and the tool button is named by its visible text.
    const cards = list.map((t) => `<div class="adv-tool-card">
      <button type="button" class="adv-tool-main" data-adv-action="open-tool" data-tool="${t.id}">
        <span class="adv-tool-top"><span class="adv-tool-icon" aria-hidden="true">${C.icon(t.icon)}</span><strong>${C.h(t.title)}</strong></span>
        <span class="adv-tool-desc">${C.h(t.desc)}</span>
        <span class="adv-tool-status">${toolStatus(t.id)}</span>
      </button>
      <button type="button" class="adv-fav ${favs.includes(t.id) ? 'on' : ''}" data-adv-action="center-fav" data-tool="${t.id}" title="${favs.includes(t.id) ? 'Unpin from top' : 'Pin to top'}" aria-label="${favs.includes(t.id) ? 'Unpin' : 'Pin'} ${C.attr(t.title)}"><span aria-hidden="true">${favs.includes(t.id) ? '★' : '☆'}</span></button>
    </div>`).join('');
    const cats = C.CATEGORIES.map((c) => `<button type="button" class="${cat === c.id ? 'active' : ''}" data-adv-action="center-cat" data-cat="${c.id}">${C.h(c.label)}</button>`).join('');
    const warn = [];
    if (S.perf.lastSample && S.perf.lastSample.recommendations) for (const r of S.perf.lastSample.recommendations) if (r.level === 'warn') warn.push(r.text);
    if (S.trackers && !S.settings.blockTrackers) warn.push('Tracker protection is off in Settings. Open Tracker Intelligence to review it.');
    const activity = (S.activity || []).slice(0, 8).map((a) => `<li><time>${C.h(C.fmtTime(a.at))}</time><span>${C.h(a.text)}</span></li>`).join('') || '<li><span>No advanced activity yet.</span></li>';
    const quick = `<div class="adv-row">
      ${C.btn('Quick Commands', 'open-palette', {}, 'primary')}${C.btn('Hibernate idle tabs', 'center-hibernate')}${C.btn('Vertical tabs', 'center-vtabs')}${C.btn('Find duplicate tabs', 'center-dups')}${C.btn('New container', 'open-tool', { tool: 'containers' })}${C.btn('Save session', 'center-save-session')}
    </div>`;
    const body = `<div class="adv-center-search"><input id="adv-center-search" class="adv-input" type="text" placeholder="Search all tools and settings (for example: camera, dark mode, cookies, certificate)" aria-label="Search tools" value="${C.attr(st.centerQuery)}" data-adv-input="center-search">${st.centerQuery ? C.btn('Clear', 'center-clear-search', {}, 'small') : ''}</div>
      <div class="adv-cats">${cats}</div>
      ${warn.length ? `<div class="adv-danger-note" style="margin-bottom:9px">${warn.map((w) => `⚠ ${C.h(w)}`).join('<br>')}</div>` : ''}
      ${C.section('Quick actions', quick)}
      ${C.section(`Tools (${list.length})`, cards ? `<div class="adv-tool-grid">${cards}</div>` : C.empty('No tool matches that search. Try another word.'))}
      <div class="adv-grid two">
        ${C.section('Recent activity', `<ul class="adv-activity">${activity}</ul>`)}
        ${C.section('Status', `<div class="adv-row">${C.pill(S.tabs.length + ' tabs open')}${C.pill('Active website: ' + (S.activeHost || 'none'))}${C.pill('Mode: Advanced', 'ok')}${C.pill('SATRINE build ' + (S.buildVersion || ''))}</div><p class="adv-hint">Every tool opens its real controls. Nothing here shows simulated statistics: numbers come from this browser on this computer.</p>`)}
      </div>`;
    return C.frame('center', body, { wide: true });
  };
  R.actions['center-cat'] = (ds) => { C.st.centerCat = ds.cat || 'all'; C.ui.renderModal(); };
  R.actions['center-clear-search'] = () => { C.st.centerQuery = ''; C.ui.renderModal(); };
  R.actions['center-fav'] = async (ds) => {
    const favs = new Set((C.S.center && C.S.center.favorites) || []);
    if (favs.has(ds.tool)) favs.delete(ds.tool); else favs.add(ds.tool);
    await C.call('centerSet', { favorites: [...favs] }, { quiet: true });
  };
  R.actions['center-hibernate'] = () => C.runHibernateFlow();
  R.actions['center-vtabs'] = () => C.toggleVerticalTabs();
  R.actions['center-dups'] = () => C.runCommandId('find-duplicate-tabs');
  R.actions['center-save-session'] = async () => { C.openTool('sessions'); };
  R.inputs['center-search'] = (value) => { C.st.centerQuery = value; C.ui.renderModal(); };

  // =====================================================================
  // 01 - Site Control Center
  // =====================================================================
  function siteDetail(host) {
    const S = C.S; const site = S.sites[host];
    if (!site) return C.empty('Choose a website on the left, or add one.');
    const preset = site.preset || 'standard';
    const presetSeg = C.seg(Object.keys(PRESETS).map((id) => ({ id, label: PRESETS[id][0] })), preset, 'site-preset', { host });
    const effective = (key) => {
      if (key === 'screen') return 'Always asked';
      if (preset === 'trusted') return 'Allowed';
      if (preset === 'restricted') return 'Blocked';
      if (preset === 'custom') return site.permissions && site.permissions[key] === 'allow' ? 'Allowed' : 'Blocked';
      return 'Uses Permission Guardian rule';
    };
    const permRows = PERM_KEYS.map((key) => {
      const cur = site.permissions && site.permissions[key] ? site.permissions[key] : 'default';
      const segHtml = key === 'downloads'
        ? C.seg([{ id: 'allow', label: 'Allow' }, { id: 'ask', label: 'Ask' }, { id: 'block', label: 'Block' }], site.autoDownload === true ? 'allow' : (site.autoDownload === false ? 'block' : 'ask'), 'site-download', { host })
        : C.seg([{ id: 'allow', label: 'Allow' }, { id: 'block', label: 'Block' }, { id: 'default', label: 'Preset' }], cur, 'site-perm', { host, key });
      return `<div class="adv-perm-row"><div class="adv-perm-label">${C.h(PERM_LABELS[key] || key)}<small>Now effective: ${C.h(effective(key))}</small></div><div>${segHtml}</div></div>`;
    }).join('');
    const access = site.accessibility || { dark: 'default', contrast: 'default', textScale: 100 };
    const priv = site.privacy || { thirdPartyCookies: 'default', blockPopups: false, blockReferrer: false };
    const httpsNow = site.httpsOnly ? 'on' : (preset === 'trusted' ? 'trusted' : 'default');
    return `${C.section(`<span>${C.h(host)}</span>${C.pill(PRESETS[preset][0], preset === 'restricted' ? 'warn' : (preset === 'trusted' ? 'ok' : 'info'))}${host === S.trackers.siteHost ? C.pill('Current website', 'info') : ''}`,
      `<div class="adv-row between"><div class="adv-row">${presetSeg}</div><div class="adv-row">${host !== S.trackers.siteHost && S.activeHost === host ? C.btn('Use current website', 'site-select', { host }) : ''}${C.btn('Reset website', 'site-reset', {}, 'small danger')}</div></div><p class="adv-hint">${C.h(PRESETS[preset][1])} Changes apply to new permission requests from this website.</p>`)}
      ${C.section('Permissions', permRows, 'Real browser permission decisions')}
      ${C.section('Security and privacy', `
        <div class="adv-perm-row"><div class="adv-perm-label">HTTPS-Only for this website<small>${preset === 'trusted' ? 'Trusted preset lets the website use plain HTTP.' : 'Default follows Settings. Force HTTPS upgrades http addresses.'}</small></div>${C.seg([{ id: 'default', label: 'Default' }, { id: 'on', label: 'Force HTTPS' }], httpsNow === 'on' ? 'on' : 'default', 'site-https', { host })}</div>
        <div class="adv-perm-row"><div class="adv-perm-label">Third-party cookies<small>Block removes the Cookie header from requests that go to other websites.</small></div>${C.seg([{ id: 'default', label: 'Default' }, { id: 'block', label: 'Block third-party' }], priv.thirdPartyCookies === 'block' ? 'block' : 'default', 'site-tpc', { host })}</div>
        <div class="adv-row" style="margin-top:6px"><label class="adv-check"><input type="checkbox" data-adv-change="site-popups" data-host="${C.attr(host)}" ${priv.blockPopups ? 'checked' : ''}> Block pop-up windows from this website</label><label class="adv-check"><input type="checkbox" data-adv-change="site-referrer" data-host="${C.attr(host)}" ${priv.blockReferrer ? 'checked' : ''}> Do not send referrer information</label></div>`, 'Website security and privacy settings')}
      ${C.section('Accessibility for this website', `
        <div class="adv-perm-row"><div class="adv-perm-label">Dark mode<small>Overrides Universal Display for this website.</small></div>${C.seg([{ id: 'default', label: 'Default' }, { id: 'on', label: 'On' }, { id: 'off', label: 'Off' }], access.dark || 'default', 'site-access', { host, field: 'dark' })}</div>
        <div class="adv-perm-row"><div class="adv-perm-label">High contrast</div>${C.seg([{ id: 'default', label: 'Default' }, { id: 'on', label: 'On' }], access.contrast || 'default', 'site-access', { host, field: 'contrast' })}</div>
        <div class="adv-perm-row"><div class="adv-perm-label">Text size for this website</div><select class="adv-select" data-adv-change="site-access" data-host="${C.attr(host)}" data-field="textScale" aria-label="Text size for this website">${[100, 110, 120, 130, 140].map((n) => `<option value="${n}"${Number(access.textScale || 100) === n ? ' selected' : ''}>${n}%</option>`).join('')}</select></div>`)}
      ${C.section('Preferences', `
        <div class="adv-perm-row"><div class="adv-perm-label">Cookie banner<small>Used by Cookie Control for this website.</small></div>${C.seg([{ id: 'ask', label: 'Ask' }, { id: 'reject', label: 'Reject' }, { id: 'necessary', label: 'Necessary' }, { id: 'allow', label: 'Accept' }], site.consent || 'ask', 'site-consent', { host })}</div>
        <div class="adv-row" style="margin-top:6px"><span class="adv-hint">Tracker protection: ${site.trackerOff ? 'paused for this website' : 'active'}. ${C.btn(site.trackerOff ? 'Resume tracking protection here' : 'Pause protection here', 'tracker-toggle-site', { host }, 'small')}</span></div>
        <label class="adv-hint" for="adv-site-notes" style="display:block;margin-top:8px">Private note about this website (stored only on this computer)</label>
        <textarea id="adv-site-notes" class="adv-textarea" maxlength="300" placeholder="For example: work account, allow microphone for meetings">${C.h(site.notes || '')}</textarea>
        <div class="adv-row" style="margin-top:5px">${C.btn('Save note', 'site-notes-save', { host }, 'small')}</div>`, 'Website-specific preferences')}`;
  }
  R.render.sites = () => {
    const S = C.S; const st = C.st;
    if (!S) return C.frame('sites', C.empty('Loading...'));
    const hosts = Object.keys(S.sites || {}).sort((a, b) => ((S.sites[b].updatedAt || 0) - (S.sites[a].updatedAt || 0)));
    const q = String(st.siteQuery || '').toLowerCase();
    const shown = hosts.filter((h) => !q || h.includes(q));
    const activeKey = (S.trackers && S.trackers.siteHost) || '';
    const sel = st.siteSelected && S.sites[st.siteSelected] ? st.siteSelected : (activeKey || hosts[0] || '');
    const listHtml = shown.map((h) => `<button type="button" class="adv-item ${h === sel ? 'selected' : ''}" data-adv-action="site-select" data-host="${C.attr(h)}" style="width:100%;text-align:left;cursor:pointer"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(h)}</span><span class="adv-sub" style="display:block">${C.h((PRESETS[S.sites[h].preset] || ['Standard'])[0])}${S.sites[h].trackerOff ? ' · protection paused' : ''}</span></span></button>`).join('') || C.empty('No saved websites match.');
    const body = `<div class="adv-sites-layout">
      <div class="adv-sites-side">
        <input id="adv-site-search" class="adv-input" type="text" placeholder="Search saved websites" aria-label="Search saved websites" value="${C.attr(st.siteQuery)}" data-adv-input="site-search">
        <div class="adv-row"><input id="adv-site-new" class="adv-input grow" type="text" placeholder="Add website, e.g. example.com" aria-label="Add website">${C.btn('Add', 'site-add', {}, 'small primary')}</div>
        ${S.activeHost ? `<div class="adv-row">${C.btn(`Use current website (${S.activeHost})`, 'site-select-current', {}, 'small')}</div>` : ''}
        <div class="adv-list" style="max-height:430px">${listHtml}</div>
        <p class="adv-hint">Saved websites: ${hosts.length}. ${C.h(S.permissionHistory.length)} recent permission decisions are recorded on this computer.</p>
        ${(S.permissionHistory || []).length ? `<details class="adv-hist" open><summary>Permission history (latest ${Math.min(8, S.permissionHistory.length)})</summary><ul class="adv-list" style="max-height:150px;margin-top:5px">${S.permissionHistory.slice(0, 8).map((e) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(e.host || 'unknown')} · ${C.h(e.label || e.permission || 'permission')}</span><span class="adv-sub" style="display:block">${C.h(C.fmtDate(e.at))} · ${C.h(e.source || '')}</span></span>${C.pill(e.decision === 'allowed' ? 'Allowed' : (e.decision === 'asked' ? 'Asked' : 'Blocked'), e.decision === 'allowed' ? 'ok' : (e.decision === 'asked' ? 'warn' : 'bad'))}</li>`).join('')}</ul></details>` : ''}
      </div>
      <div style="min-width:0;max-height:62vh;overflow-y:auto">${sel ? siteDetail(sel) : C.empty('No website settings yet. Add a website, or open a website and choose “Use current website”.')}</div>
    </div>`;
    return C.frame('sites', body);
  };
  const hostFromDs = (ds) => ds.host || C.st.siteSelected || '';
  R.actions['site-add'] = async () => {
    const input = document.getElementById('adv-site-new');
    const host = cleanHost(input && input.value);
    if (!host) { C.toast('Enter a website address, for example example.com', 'error'); return; }
    const res = await C.call('siteSet', { host, patch: {} });
    if (res.ok) { C.st.siteSelected = res.host; C.ui.renderModal(); }
  };
  R.actions['site-select'] = (ds) => { C.st.siteSelected = ds.host; C.ui.renderModal(); };
  R.actions['site-select-current'] = async () => {
    const host = C.S.activeHost; if (!host) { C.toast('Open a website first.', 'info'); return; }
    const res = await C.call('siteSet', { host, patch: {} });
    if (res.ok) { C.st.siteSelected = res.host; C.ui.renderModal(); }
  };
  R.actions['site-preset'] = async (ds) => { const preset = ds.value || ds.preset; if (!PRESETS[preset]) return; await C.call('siteSet', { host: hostFromDs(ds), patch: { preset }, preset }); };
  R.actions['site-perm'] = async (ds) => { await C.call('sitePermission', { host: hostFromDs(ds), key: ds.key, state: ds.value }); };
  R.actions['site-download'] = async (ds) => { const v = ds.value === 'allow' ? true : (ds.value === 'block' ? false : 'ask'); await C.call('siteSet', { host: hostFromDs(ds), patch: { autoDownload: v } }); };
  R.actions['site-https'] = async (ds) => { await C.call('siteSet', { host: hostFromDs(ds), patch: { httpsOnly: ds.value === 'on' } }); };
  R.actions['site-tpc'] = async (ds) => { await C.call('siteSet', { host: hostFromDs(ds), patch: { privacy: { thirdPartyCookies: ds.value } } }); };
  R.actions['site-access'] = async (ds) => { const val = ds.field === 'textScale' ? Number(ds.value) || 100 : ds.value; await C.call('siteSet', { host: hostFromDs(ds), patch: { accessibility: { [ds.field]: val } } }); };
  R.actions['site-consent'] = async (ds) => { await C.call('siteSet', { host: hostFromDs(ds), patch: { consent: ds.value } }); };
  R.actions['site-notes-save'] = async (ds) => { const el = document.getElementById('adv-site-notes'); await C.call('siteSet', { host: hostFromDs(ds), patch: { notes: el ? el.value : '' } }); C.toast('Note saved.', 'success'); };
  R.actions['site-reset'] = (ds) => {
    const host = hostFromDs(ds);
    C.confirmAsk({ title: `Reset all settings for ${host}?`, message: 'Permissions go back to the Standard preset, the tracker pause is removed, and the note, cookie rule and accessibility overrides for this website are deleted.', confirmLabel: 'Reset website', onYes: async () => { await C.call('siteReset', { host }); C.st.siteSelected = ''; C.openTool('sites'); } });
  };
  R.changes['site-popups'] = async (value, ds) => { await C.call('siteSet', { host: ds.host, patch: { privacy: { blockPopups: Boolean(value) } } }); };
  R.changes['site-referrer'] = async (value, ds) => { await C.call('siteSet', { host: ds.host, patch: { privacy: { blockReferrer: Boolean(value) } } }); };
  R.changes['site-access'] = async (value, ds) => { const val = ds.field === 'textScale' ? Number(value) || 100 : value; await C.call('siteSet', { host: ds.host, patch: { accessibility: { [ds.field]: val } } }); };
  R.inputs['site-search'] = (value) => { C.st.siteQuery = value; C.ui.renderModal(); };

  // =====================================================================
  // 02 - Tracker Intelligence
  // =====================================================================
  const CAT_COLORS = { advertising: '#ff8f6b', analytics: '#6bb8ff', social: '#b18cff', fingerprinting: '#ffd166', 'session-replay': '#ff7bb0', other: '#93a1b3' };
  R.render.trackers = () => {
    const S = C.S; if (!S) return C.frame('trackers', C.empty('Loading...'));
    const T = S.trackers || { stats: { blocked: 0, allowed: 0, thirdParty: 0, since: Date.now() }, sites: [], config: { allowlist: [], blocklist: [] } };
    const stats = T.stats;
    const siteHost = T.siteHost || '';
    const site = T.site || null;
    const siteStats = (T.sites || []).find((x) => x.host === siteHost);
    const events = (siteStats && siteStats.events) || [];
    const byCat = {};
    for (const e of events) { const c = e.category || 'other'; byCat[c] = (byCat[c] || 0) + 1; }
    const totalCat = Object.values(byCat).reduce((a, b) => a + b, 0) || 1;
    const bar = Object.entries(byCat).map(([c, n]) => `<i style="width:${(n / totalCat) * 100}%;background:${CAT_COLORS[c] || '#93a1b3'}" title="${C.attr(c)}: ${n}"></i>`).join('');
    const eventRows = events.slice(0, 24).map((e) => `<li class="adv-item"><span class="adv-dot" style="background:${e.blocked ? '#ff8f6b' : '#52d68a'}"></span><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(e.host || e.tracker || 'Tracker')}</span><span class="adv-sub" style="display:block">${C.h(e.url)}</span></span>${C.pill(e.category || 'other')}${C.pill(e.blocked ? 'Blocked' : (e.reason === 'site-off' ? 'Site paused' : (e.reason === 'site-allow' ? 'Site allowlist' : (e.reason === 'loopback' ? 'Allowed (local address)' : 'Allowed'))), e.blocked ? 'bad' : 'ok')}</li>`).join('');
    const siteList = (T.sites || []).slice(0, 12).map((x) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(x.host)}</span><span class="adv-sub" style="display:block">Blocked ${x.blocked} · Allowed ${x.allowed} · Third-party ${x.thirdParty}</span></span></li>`).join('');
    const allowList = ((site && site.trackerAllow) || []).map((d) => `<span class="adv-pill info">${C.h(d)} <button type="button" class="adv-btn small icon" data-adv-action="tracker-allow-remove" data-host="${C.attr(siteHost)}" data-domain="${C.attr(d)}" title="Remove from site allowlist" aria-label="Remove ${C.attr(d)}">×</button></span>`).join(' ');
    const body = `<div class="adv-section"><h3>Protection status ${C.pill(S.settings.blockTrackers ? 'Global protection on' : 'Global protection off', S.settings.blockTrackers ? 'ok' : 'warn')}</h3>
      <div class="adv-stat-row"><div class="adv-stat"><b>${stats.blocked}</b><span>blocked since ${C.h(C.fmtDate(stats.since))}</span></div><div class="adv-stat"><b>${stats.allowed}</b><span>allowed tracker requests</span></div><div class="adv-stat"><b>${stats.thirdParty}</b><span>third-party tracker requests seen</span></div></div>
      <p class="adv-hint">SATRINE blocks requests to known advertising, analytics, social and fingerprinting trackers from its built-in list and your custom blocklist. No list catches every tracker. Requests that do not match the list are not called trackers, and a blocked count is not a guarantee that all tracking stopped.</p>
      <div class="adv-row" style="margin-top:6px">${C.btn('Reset statistics', 'tracker-stats-reset', {}, 'small danger')}${C.btn('Change global tracking protection in Settings', 'tracker-open-settings', {}, 'small')}</div></div>
      ${C.section('This website', siteHost ? `
        <div class="adv-row between"><div class="adv-row"><strong>${C.h(siteHost)}</strong>${site ? C.pill('Preset: ' + (PRESETS[site.preset] || ['Standard'])[0], site.preset === 'restricted' ? 'warn' : 'info') : C.pill('No site rule yet')}${site && site.trackerOff ? C.pill('Protection paused for this site', 'warn') : ''}</div><div>${C.btn(site && site.trackerOff ? 'Resume protection here' : 'Pause protection for this site', 'tracker-toggle-site', { host: siteHost }, site && site.trackerOff ? 'small primary' : 'small')}</div></div>
        <div class="adv-stat-row" style="margin-top:8px"><div class="adv-stat"><b>${siteStats ? siteStats.blocked : 0}</b><span>blocked on this site</span></div><div class="adv-stat"><b>${siteStats ? siteStats.allowed : 0}</b><span>allowed on this site</span></div><div class="adv-stat"><b>${siteStats ? siteStats.thirdParty : 0}</b><span>third-party requests</span></div></div>
        ${bar ? `<div class="adv-cat-bar">${bar}</div><p class="adv-hint">Categories in the list below: ${Object.entries(byCat).map(([c, n]) => `${C.h(c)} ${n}`).join(' · ')}</p>` : ''}
        ${eventRows ? `<ul class="adv-list" style="margin-top:6px">${eventRows}</ul>` : C.empty('No tracker requests have been seen on this website since you opened it. Reload the page to collect new events.')}
        <p class="adv-hint">This is a live connection report for the current website from this tab's requests. Private tabs are never recorded here.</p>` : C.empty('Open a website to see its tracker report and per-site controls.'))}
      ${C.section('Allowlist for this website', siteHost ? `<p class="adv-hint">Trackers on this list are allowed only on ${C.h(siteHost)}. Use it when a page stops working.</p><div class="adv-row" style="margin-top:5px"><input id="adv-tracker-allow-input" class="adv-input grow" type="text" placeholder="Tracker domain, e.g. example-analytics.com" aria-label="Tracker domain to allow on this site">${C.btn('Allow on this site', 'tracker-allow-add', { host: siteHost }, 'small primary')}</div><div class="adv-row" style="margin-top:6px">${allowList || '<span class="adv-hint">No allowed trackers for this website.</span>'}</div>` : C.empty('Open a website first.'))}
      ${C.section('Custom lists for all websites', `
        <div class="adv-grid two"><div><label class="adv-hint" for="adv-allowlist">Custom allowlist (one domain or domain/path per line). These are never blocked.</label><textarea id="adv-allowlist" class="adv-textarea" spellcheck="false">${C.h((T.config.allowlist || []).join('\n'))}</textarea></div>
        <div><label class="adv-hint" for="adv-blocklist">Custom blocklist (one domain or domain/path per line). Requests to these are always blocked, even if they are not in the built-in list.</label><textarea id="adv-blocklist" class="adv-textarea" spellcheck="false">${C.h((T.config.blocklist || []).join('\n'))}</textarea></div></div>
        <div class="adv-row" style="margin-top:6px">${C.btn('Save custom lists', 'tracker-lists-save', {}, 'small primary')}</div>`)}
      ${siteList ? C.section('Websites with recorded tracker activity', `<ul class="adv-list">${siteList}</ul>`) : ''}`;
    return C.frame('trackers', body);
  };
  R.actions['tracker-toggle-site'] = async (ds) => {
    const host = ds.host || (C.S.trackers && C.S.trackers.siteHost) || '';
    if (!host) { C.toast('Open a website first.', 'info'); return; }
    const cur = C.S.sites[host] && C.S.sites[host].trackerOff;
    await C.call('trackerSiteToggle', { host, off: !cur });
  };
  R.actions['tracker-allow-add'] = async (ds) => { const input = document.getElementById('adv-tracker-allow-input'); const domain = input ? input.value.trim() : ''; if (!domain) { C.toast('Enter a tracker domain first.', 'error'); return; } await C.call('trackerSiteAllow', { host: ds.host, domain }); };
  R.actions['tracker-allow-remove'] = async (ds) => { await C.call('trackerSiteAllow', { host: ds.host, domain: ds.domain, remove: true }); };
  R.actions['tracker-lists-save'] = async () => {
    const split = (id) => { const el = document.getElementById(id); return el ? el.value.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean) : []; };
    await C.call('trackerConfigSet', { allowlist: split('adv-allowlist'), blocklist: split('adv-blocklist') });
    C.toast('Custom lists saved.', 'success');
  };
  R.actions['tracker-stats-reset'] = () => C.confirmAsk({ title: 'Reset tracker statistics?', message: 'Blocked and allowed counters and the per-website event reports are cleared. Your rules and lists stay.', confirmLabel: 'Reset statistics', onYes: async () => { await C.call('trackerResetStats'); C.openTool('trackers'); } });
  R.actions['tracker-open-settings'] = () => C.ui.openModal('settings');

  // =====================================================================
  // 03 - Tab Command
  // =====================================================================
  R.render.tabs = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('tabs', C.empty('Loading...'));
    const tabs = S.tabs || [];
    const groups = (C.B && C.B.tabGroups) || [];
    const groupName = (id) => (groups.find((g) => g.id === id) || {}).name || '';
    const domains = [...new Set(tabs.map((t) => t.host).filter(Boolean))].sort();
    const q = String(st.tabQuery || '').toLowerCase();
    const filter = st.tabFilter || 'all';
    const seen = new Map(); const dupIds = new Set();
    for (const t of tabs) { const k = String(t.url || '').replace(/[#?].*$/, '').replace(/\/+$/, ''); if (k && /^https?:/i.test(t.url || '')) { if (seen.has(k)) { dupIds.add(t.id); dupIds.add(seen.get(k)); } else seen.set(k, t.id); } }
    const shown = tabs.filter((t) => {
      if (q && !`${t.title} ${t.url}`.toLowerCase().includes(q)) return false;
      if (st.tabDomain && st.tabDomain !== 'all' && t.host !== st.tabDomain) return false;
      if (filter === 'duplicates' && !dupIds.has(t.id)) return false;
      if (filter === 'hibernated' && !t.hibernated) return false;
      if (filter === 'pinned' && !t.pinned) return false;
      return true;
    });
    const rows = shown.map((t, idx) => {
      const color = C.TAB_COLOR_HEX[t.tabColor] || '#4c5e72';
      const editing = st.tabEdit && st.tabEdit.id === t.id;
      const titleHtml = editing
        ? `<div class="adv-row"><input id="adv-tab-rename-input" class="adv-input grow" type="text" maxlength="40" value="${C.attr(t.customName || '')}" placeholder="${C.attr(t.pageTitle || 'Tab name')}" aria-label="Tab name">${C.btn('Save', 'tabs-rename-save', { id: t.id }, 'small primary')}${C.btn('Cancel', 'tabs-rename-cancel', {}, 'small')}</div>`
        : `<span class="adv-title" style="display:block">${t.active ? '● ' : ''}${C.h(t.customName || t.pageTitle || t.title || t.url || 'Tab')}</span>`;
      const pills = `${t.active ? C.pill('Active', 'ok') : ''}${t.pinned ? C.pill('Pinned') : ''}${t.hibernated ? C.pill('Hibernating', 'warn') : ''}${t.private ? C.pill('Private') : ''}${t.containerId ? C.pill('Container', 'info') : ''}${t.groupId ? C.pill('Group: ' + groupName(t.groupId)) : ''}${dupIds.has(t.id) ? C.pill('Duplicate', 'warn') : ''}`;
      return `<div class="adv-item">
        <button type="button" class="adv-tab-dot" style="background:${color};border:0;cursor:pointer" data-adv-action="tabs-color" data-id="${C.attr(t.id)}" title="Change tab color" aria-label="Change tab color"></button>
        <div class="adv-grow">${titleHtml}<div class="adv-sub" title="${C.attr(t.url)}">${C.h(t.url || '')}</div><div class="adv-row" style="margin-top:3px;gap:4px">${pills}</div></div>
        <div class="adv-row" style="gap:3px;flex-wrap:wrap;justify-content:flex-end;max-width:330px">
          ${editing ? '' : C.btn('Open', 'tabs-activate', { id: t.id }, 'small')}
          ${editing ? '' : C.btn('Rename', 'tabs-rename-start', { id: t.id }, 'small')}
          ${C.btn(t.pinned ? 'Unpin' : 'Pin', 'tabs-pin', { id: t.id }, 'small')}
          ${t.hibernated ? C.btn('Wake', 'tabs-wake', { id: t.id }, 'small primary') : C.btn('Hibernate', 'tabs-hibernate', { id: t.id }, 'small')}
          ${C.btn('↑', 'tabs-up', { id: t.id }, 'small icon', 'title="Move up" aria-label="Move tab up"')}${C.btn('↓', 'tabs-down', { id: t.id }, 'small icon', 'title="Move down" aria-label="Move tab down"')}
          ${C.btn('✕', 'tabs-close', { id: t.id }, 'small icon danger', 'title="Close tab" aria-label="Close tab"')}
        </div>
      </div>`;
    }).join('');
    const dupRes = st.dupResult && st.dupResult.groups ? st.dupResult.groups : null;
    const dupHtml = dupRes ? (dupRes.length ? `<ul class="adv-list" style="margin-top:6px">${dupRes.map((g) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(g.tabs[0].title || g.key)}</span><span class="adv-sub" style="display:block">${g.tabs.length} open tabs with the same address</span></span>${C.btn('Keep one and close ' + (g.tabs.length - 1), 'tabs-close-dups', { key: g.key }, 'small danger')}</li>`).join('')}</ul>` : C.empty('No duplicate tabs are open.')) : '';
    const vtCfg = C.uiConfig && C.uiConfig();
    const vtOn = Boolean(vtCfg && vtCfg.config && vtCfg.config.panels && vtCfg.config.panels.verticalSidebar);
    const body = `<div class="adv-row between">
        <div class="adv-row"><input id="adv-tab-query" class="adv-input" style="width:190px" type="text" placeholder="Search tabs" aria-label="Search tabs" value="${C.attr(st.tabQuery)}" data-adv-input="tab-query">
        <select class="adv-select" data-adv-change="tab-domain" aria-label="Filter by website"><option value="all">All websites</option>${domains.map((d) => `<option value="${C.attr(d)}"${st.tabDomain === d ? ' selected' : ''}>${C.h(d)}</option>`).join('')}</select>
        ${C.seg([{ id: 'all', label: 'All' }, { id: 'duplicates', label: 'Duplicates' }, { id: 'hibernated', label: 'Hibernating' }, { id: 'pinned', label: 'Pinned' }], filter, 'tabs-filter')}</div>
        <div class="adv-row">${C.btn('New tab', 'tabs-new', {}, 'small primary')}${C.btn('Reopen closed tab', 'tabs-reopen', {}, 'small')}${C.btn(vtOn ? 'Vertical tabs: on' : 'Vertical tabs: off', 'tabs-vtabs', {}, 'small')}</div>
      </div>
      <div class="adv-row" style="margin:8px 0">${C.btn('Find duplicate tabs', 'tabs-find-dups', {}, 'small')}${C.btn('Group tabs by website', 'tabs-auto-group', {}, 'small')}${C.btn('Save current tab to Session Vault', 'tabs-save-one', { id: S.activeTabId || '' }, 'small')}${C.btn('Reopen last closed', 'tabs-reopen', {}, 'small')}</div>
      ${dupHtml}
      ${C.section(`${shown.length} of ${tabs.length} tabs`, rows ? `<div class="adv-list flat" style="max-height:44vh">${rows}</div>` : C.empty('No tabs match this filter.'), 'Drag reorder: use ↑ ↓ or the vertical sidebar')}
      <p class="adv-hint">Hibernation unloads a sleeping tab from memory. The tab stays in the tab strip with its title. When you open it again, SATRINE reloads the page from its address; text typed into forms on that page may be lost. Pinned, private and audible tabs are never hibernated automatically. Moving tabs to a second window is not possible in this single-window browser; use tab groups, the vertical sidebar and Session Vault instead.</p>`;
    return C.frame('tabs', body);
  };
  const tabById = (id) => (C.S.tabs || []).find((t) => t.id === id);
  R.actions['tabs-activate'] = (ds) => { C.api.activateTab(ds.id); };
  R.actions['tabs-close'] = (ds) => { C.api.closeTab(ds.id); };
  R.actions['tabs-new'] = () => { C.api.createTab({ active: true }); };
  R.actions['tabs-reopen'] = () => { C.api.tabAction('reopen-closed').then(() => C.refresh()); };
  R.actions['tabs-pin'] = (ds) => { const t = tabById(ds.id); if (t) C.api.tabAction(t.pinned ? 'unpin' : 'pin', ds.id).then(() => C.refresh()); };
  R.actions['tabs-color'] = async (ds) => {
    const t = tabById(ds.id); if (!t) return;
    const idx = TAB_COLOR_ORDER.indexOf(t.tabColor || '');
    const next = TAB_COLOR_ORDER[(idx + 1) % TAB_COLOR_ORDER.length];
    await C.call('tabColor', { id: ds.id, color: next });
  };
  R.actions['tabs-rename-start'] = (ds) => { C.st.tabEdit = { id: ds.id }; C.ui.renderModal(); };
  R.actions['tabs-rename-cancel'] = () => { C.st.tabEdit = null; C.ui.renderModal(); };
  R.actions['tabs-rename-save'] = async (ds) => {
    const input = document.getElementById('adv-tab-rename-input');
    C.st.tabEdit = null;
    await C.call('tabRename', { id: ds.id, name: input ? input.value : '' });
  };
  R.actions['tabs-hibernate'] = async (ds) => {
    const res = await C.call('tabHibernate', { id: ds.id }, { quiet: true });
    if (res.ok) C.toast('Tab hibernated. Open it again to reload the page.', 'success'); else C.toast(res.error || 'The tab could not hibernate.', 'error');
  };
  R.actions['tabs-wake'] = async (ds) => { const res = await C.call('tabWake', { id: ds.id }, { quiet: true }); if (!res.ok) C.toast(res.error || 'The tab could not wake.', 'error'); };
  async function moveTab(id, dir) {
    const tabs = C.S.tabs || []; const idx = tabs.findIndex((t) => t.id === id); if (idx < 0) return;
    const target = idx + dir; if (target < 0 || target >= tabs.length) return;
    let beforeId;
    if (dir < 0) beforeId = tabs[idx - 1] ? tabs[idx - 1].id : '';
    else beforeId = tabs[idx + 2] ? tabs[idx + 2].id : '';
    await C.call('tabMove', { id, beforeId }, { quiet: true });
  }
  R.actions['tabs-up'] = (ds) => moveTab(ds.id, -1);
  R.actions['tabs-down'] = (ds) => moveTab(ds.id, 1);
  R.actions['tabs-filter'] = (ds) => { C.st.tabFilter = ds.value; C.ui.renderModal(); };
  R.actions['tabs-vtabs'] = () => C.toggleVerticalTabs();
  R.actions['tabs-auto-group'] = async () => {
    const res = await C.call('tabAutoGroup', {}, { quiet: true });
    if (res.ok) C.toast(res.groups ? `Created ${res.groups} tab group(s) by website name.` : 'No website had two or more ungrouped tabs.', res.groups ? 'success' : 'info');
  };
  R.actions['tabs-find-dups'] = async () => {
    const res = await C.api.advCall('tabDuplicates');
    C.st.dupResult = res && res.ok ? res : { groups: [] };
    C.ui.renderModal();
  };
  R.actions['tabs-close-dups'] = (ds) => {
    const groups = (C.st.dupResult && C.st.dupResult.groups) || [];
    const g = groups.find((x) => x.key === ds.key); if (!g) return;
    const keep = g.tabs.find((t) => t.active) || g.tabs.find((t) => t.pinned) || g.tabs[0];
    const close = g.tabs.filter((t) => t.id !== keep.id);
    C.confirmAsk({ title: `Close ${close.length} duplicate tab(s)?`, message: `SATRINE keeps “${keep.title || keep.url}”. The other tabs with the same address close. You can reopen them with Undo.`, confirmLabel: 'Close duplicates', onYes: async () => { for (const t of close) await C.api.closeTab(t.id); C.st.dupResult = null; await C.call('tabDuplicates'); C.openTool('tabs'); } });
  };
  R.actions['tabs-save-one'] = async (ds) => {
    const t = tabById(ds.id); if (!t || !/^https?:/i.test(t.url || '')) { C.toast('Open a web page first.', 'info'); return; }
    const res = await C.call('tabSaveGroupAsSession', { ids: [ds.id], name: (t.title || 'Tab').slice(0, 60) }, { quiet: true });
    if (res.ok) C.toast('Saved this tab to Session Vault.', 'success'); else C.toast(res.error || 'The tab could not be saved.', 'error');
  };
  R.changes['tab-domain'] = (value) => { C.st.tabDomain = value; C.ui.renderModal(); };
  R.inputs['tab-query'] = (value) => { C.st.tabQuery = value; C.ui.renderModal(); };

  // =====================================================================
  // 04 - Bookmark Intelligence
  // =====================================================================
  function bmRuleSummary(rule) {
    const parts = [];
    if (rule.folder) parts.push(`folder is “${rule.folder}”`);
    if (rule.domain) parts.push(`website is ${rule.domain}`);
    if (rule.tag) parts.push(`has tag “${rule.tag}”`);
    if (rule.titleContains) parts.push(`title or address has “${rule.titleContains}”`);
    if (rule.visited === 'yes') parts.push('visited before');
    if (rule.visited === 'no') parts.push('never visited');
    if (rule.addedWithinDays) parts.push(`added in the last ${rule.addedWithinDays} days`);
    if (rule.notVisitedDays) parts.push(`not visited for ${rule.notVisitedDays} days`);
    return parts.length ? parts.join(' and ') : 'no conditions yet';
  }
  R.render.bookmarks = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('bookmarks', C.empty('Loading...'));
    const rows = S.bookmarks.rows || [];
    const meta = S.bookmarks.meta || {};
    const collections = S.bookmarks.collections || [];
    const folders = [...new Set(rows.map((r) => r.folder || 'Bookmarks Bar'))].sort();
    const q = String(st.bmQuery || '').trim().toLowerCase();
    const col = collections.find((c) => c.id === st.bmCollection);
    let shown = rows.filter((r) => {
      const m = meta[r.id] || {};
      if (st.bmFolder && (r.folder || 'Bookmarks Bar') !== st.bmFolder) return false;
      if (col && !(col.ids || []).includes(r.id)) return false;
      if (!q) return true;
      return `${r.title} ${r.url} ${r.folder} ${(m.tags || []).join(' ')} ${m.description || ''}`.toLowerCase().includes(q);
    });
    const sort = st.bmSort || 'title';
    const visited = (r) => (meta[r.id] && meta[r.id].lastVisitedAt) || 0;
    shown = shown.slice().sort((a, b) => {
      if (sort === 'visited') return visited(b) - visited(a) || a.title.localeCompare(b.title);
      if (sort === 'added') return (b.createdAt || 0) - (a.createdAt || 0);
      if (sort === 'folder') return (a.folder || '').localeCompare(b.folder || '') || a.title.localeCompare(b.title);
      if (sort === 'url') return a.url.localeCompare(b.url);
      if (sort === 'health') return ((a.health && a.health.ok) ? 1 : 0) - ((b.health && b.health.ok) ? 1 : 0) || a.title.localeCompare(b.title);
      return a.title.localeCompare(b.title);
    });
    const selected = (st.bmSelected || []).filter((id) => rows.some((r) => r.id === id));
    const brokenCount = rows.filter((r) => r.health && !r.health.ok).length;
    const itemHtml = shown.slice(0, 300).map((r) => {
      const m = meta[r.id] || {};
      const editing = st.bmEdit && st.bmEdit.id === r.id;
      const hlt = r.health ? C.pill(r.health.ok ? `Link OK (${r.health.status || 'reachable'})` : `Problem: ${r.health.error || r.health.status || 'failed'}`, r.health.ok ? 'ok' : 'bad') : '';
      const body = editing
        ? `<div class="adv-row" style="margin-top:5px"><input id="adv-bm-edit-tags" class="adv-input" type="text" placeholder="Tags, comma separated" value="${C.attr((m.tags || []).join(', '))}" aria-label="Bookmark tags"><input id="adv-bm-edit-icon" class="adv-input" type="text" maxlength="2" style="width:46px" placeholder="Icon" value="${C.attr(m.customIcon || '')}" aria-label="Custom icon (one or two characters)"></div>
           <textarea id="adv-bm-edit-desc" class="adv-textarea" maxlength="400" placeholder="Description" style="margin-top:5px;min-height:44px">${C.h(m.description || '')}</textarea>
           <div class="adv-row" style="margin-top:4px">${C.btn('Save details', 'bm-edit-save', { id: r.id }, 'small primary')}${C.btn('Cancel', 'bm-edit-cancel', {}, 'small')}</div>`
        : `<div class="adv-sub" title="${C.attr(r.url)}">${C.h(r.url)}</div><div class="adv-row" style="margin-top:3px;gap:4px">${C.pill(r.folder || 'Bookmarks Bar')}${(m.tags || []).map((t) => C.pill('#' + t, 'info')).join('')}${m.lastVisitedAt ? C.pill('Last visited ' + C.fmtDate(m.lastVisitedAt)) : C.pill('Not visited yet')}${hlt}${r.icon || m.customIcon ? `<span class="adv-pill">${C.h(m.customIcon || r.icon)}</span>` : ''}</div>${m.description ? `<div class="adv-hint" style="margin-top:3px">${C.h(m.description)}</div>` : ''}`;
      return `<div class="adv-item"><input type="checkbox" data-adv-change="bm-select" data-id="${C.attr(r.id)}" ${selected.includes(r.id) ? 'checked' : ''} aria-label="Select bookmark" style="accent-color:var(--accent-strong,#5aa9ff)">
        <div class="adv-grow"><div class="adv-row" style="gap:5px"><button type="button" class="adv-btn small" style="background:transparent;border-color:transparent;padding:0 2px;height:auto;font-size:12px;font-weight:650;text-align:left;white-space:normal" data-adv-action="bm-open" data-url="${C.attr(r.url)}" title="Open bookmark in a new tab">${C.h(r.title)}</button></div>${body}</div>
        <div class="adv-row" style="gap:3px">${editing ? '' : C.btn('Edit', 'bm-edit', { id: r.id }, 'small')}${editing ? '' : C.btn('✕', 'bm-delete-one', { id: r.id }, 'small icon danger', 'title="Delete bookmark" aria-label="Delete bookmark"')}</div>
      </div>`;
    }).join('');
    const bulk = selected.length ? `<div class="adv-section" style="border-color:rgba(90,169,255,.45)"><h3>Bulk edit ${C.pill(selected.length + ' selected', 'info')}</h3><div class="adv-row">
        <input id="adv-bm-bulk-folder" class="adv-input" type="text" placeholder="Move to folder" aria-label="Folder for selected bookmarks">${C.btn('Move', 'bm-bulk-folder', {}, 'small')}
        <input id="adv-bm-bulk-tag" class="adv-input" type="text" placeholder="Tag" aria-label="Tag for selected bookmarks" style="width:120px">${C.btn('Add tag', 'bm-bulk-tag', {}, 'small')}${C.btn('Remove tag', 'bm-bulk-untag', {}, 'small')}
        ${C.btn('Clear selection', 'bm-select-clear', {}, 'small')}${C.btn('Delete selected', 'bm-bulk-delete', {}, 'small danger')}
      </div></div>` : '';
    const colHtml = collections.map((c) => `<li class="adv-item ${st.bmCollection === c.id ? 'selected' : ''}"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(c.name)}</span><span class="adv-sub" style="display:block">${(c.ids || []).length} bookmarks · ${C.h(bmRuleSummary(c.rule))}</span></span>${C.btn(st.bmCollection === c.id ? 'Showing' : 'Show', 'bm-collection-show', { id: c.id }, 'small')}${C.btn('✕', 'bm-collection-remove', { id: c.id }, 'small icon danger', 'title="Delete collection" aria-label="Delete collection"')}</li>`).join('');
    const dupGroups = S.bookmarks.duplicates || [];
    const searchRes = st.bmPageSearch;
    const body = `<div class="adv-row between">
        <div class="adv-row"><input id="adv-bm-query" class="adv-input" style="width:210px" type="text" placeholder="Search title, address, tag, note" aria-label="Search bookmarks" value="${C.attr(st.bmQuery)}" data-adv-input="bm-query">
        <select class="adv-select" data-adv-change="bm-folder" aria-label="Filter by folder"><option value="">All folders</option>${folders.map((f) => `<option value="${C.attr(f)}"${st.bmFolder === f ? ' selected' : ''}>${C.h(f)}</option>`).join('')}</select>
        <select class="adv-select" data-adv-change="bm-sort" aria-label="Sort bookmarks">${[['title', 'Sort by title'], ['url', 'Sort by address'], ['folder', 'Sort by folder'], ['added', 'Newest first'], ['visited', 'Last visited'], ['health', 'Link problems first']].map(([id, label]) => `<option value="${id}"${sort === id ? ' selected' : ''}>${label}</option>`).join('')}</select></div>
        <div class="adv-row">${C.btn('Apply sort to bookmark list', 'bm-apply-sort', {}, 'small', 'title="Reorders the real bookmark list and bookmarks bar"')}${C.btn('Check links', 'bm-check-links', {}, 'small')}${C.btn('Backup now', 'bm-backup-now', {}, 'small')}${C.btn('Restore backup', 'bm-backup-restore', {}, 'small danger')}</div>
      </div>
      <div class="adv-row" style="margin:7px 0">${C.btn('Export JSON backup', 'bm-export-json', {}, 'small')}${C.btn('Export HTML', 'bm-export-html', {}, 'small')}${C.btn('Import from file', 'bm-import-file', {}, 'small')}
        ${dupGroups.length ? C.pill(`${dupGroups.length} duplicate address group(s)`, 'warn') + C.btn('Remove duplicate bookmarks', 'bm-dedup', {}, 'small danger') : C.pill('No duplicate bookmarks')}
        ${S.bookmarks.health.at ? C.pill(`Links checked ${C.fmtDate(S.bookmarks.health.at)}${brokenCount ? ` · ${brokenCount} with problems` : ''}`, brokenCount ? 'warn' : 'ok') : C.pill('Links not checked yet')}</div>
      ${st.bmImportResult ? `<div class="adv-row" id="adv-bm-import-status" role="status" aria-live="polite">${C.pill('Import Successful', 'ok')}<span class="adv-hint" style="margin:0">${C.h(st.bmImportResult.detail)}</span></div>` : ''}
      ${rows.length ? `<div class="adv-row" style="margin:5px 0">${C.btn('Select all shown', 'bm-select-shown', {}, 'small')}${selected.length ? C.pill(selected.length + ' selected', 'info') : ''}</div>` : ''}
      ${bulk}
      ${col ? `<div class="adv-row" style="margin:6px 0">${C.pill(`Showing only the collection “${col.name}” (${(col.ids || []).length} bookmarks)`, 'info')}${C.btn('Show all bookmarks', 'bm-collection-show', { id: col.id }, 'small')}</div>` : ''}
      ${C.section(`Bookmarks (${shown.length} of ${rows.length})`, itemHtml ? `<div class="adv-list flat" style="max-height:36vh">${itemHtml}</div>` : C.empty('No bookmarks match this filter.'))}
      <div class="adv-grid two">
        ${C.section('Smart collections', `${colHtml ? `<ul class="adv-list">${colHtml}</ul>` : '<p class="adv-hint" style="margin-top:0">No smart collections yet. A collection fills itself from rules you choose.</p>'}
          <p class="adv-hint" style="margin-top:8px">New collection: leave a field empty to ignore it. All filled fields must match.</p>
          <div class="adv-row" style="margin-top:4px"><input id="adv-col-name" class="adv-input grow" type="text" placeholder="Collection name" aria-label="Collection name"></div>
          <div class="adv-row" style="margin-top:4px"><input id="adv-col-folder" class="adv-input" type="text" placeholder="Folder" aria-label="Collection folder"><input id="adv-col-domain" class="adv-input" type="text" placeholder="Website domain" aria-label="Collection domain"><input id="adv-col-tag" class="adv-input" type="text" placeholder="Tag" aria-label="Collection tag"></div>
          <div class="adv-row" style="margin-top:4px"><input id="adv-col-title" class="adv-input grow" type="text" placeholder="Words in title or address" aria-label="Collection title words"><select id="adv-col-visited" class="adv-select" aria-label="Visited rule"><option value="any">Visited: any</option><option value="yes">Visited before</option><option value="no">Never visited</option></select></div>
          <div class="adv-row" style="margin-top:4px"><input id="adv-col-added" class="adv-input num" type="number" min="0" max="3650" placeholder="Added days" aria-label="Added in the last N days"><input id="adv-col-notvisited" class="adv-input num" type="number" min="0" max="3650" placeholder="Idle days" aria-label="Not visited for N days">${C.btn('Add collection', 'bm-collection-add', {}, 'small primary')}</div>`)}
        ${C.section('Search inside bookmarked pages', `<p class="adv-hint" style="margin-top:0">SATRINE downloads the page text of up to 12 bookmarks that do not match your words in title or address, then searches that text on this computer. Pages behind a sign-in cannot be read.</p>
          <div class="adv-row" style="margin-top:5px"><input id="adv-bm-pagesearch-q" class="adv-input grow" type="text" placeholder="Words to find in page text" aria-label="Words to find in page text" value="${C.attr(st.bmPageSearchQuery || '')}" data-adv-input="bm-pagesearch">${C.btn('Search page text', 'bm-page-search', {}, 'small primary')}</div>
          ${searchRes ? (searchRes.hits && searchRes.hits.length ? `<ul class="adv-list" style="margin-top:6px">${searchRes.hits.map((x) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(x.title)}</span><span class="adv-sub" style="display:block">…${C.h(x.snippet)}…</span></span>${C.btn('Open', 'bm-open', { url: x.url }, 'small')}</li>`).join('')}</ul>` : `<p class="adv-hint">Searched ${searchRes.searched || 0} page(s). No match found.</p>`) : ''}
          <p class="adv-hint" style="margin-top:8px">Paste a Satrine backup (.json) or a bookmarks HTML file to import. Existing addresses are updated, never duplicated.</p>
          <textarea id="adv-bm-import-text" class="adv-textarea" spellcheck="false" placeholder='Paste {"bookmarks":[...]} or &lt;DT&gt;&lt;A HREF="..."&gt;...'></textarea>
          <div class="adv-row" style="margin-top:4px">${C.btn('Import pasted bookmarks', 'bm-import-text', {}, 'small')}</div>`)}
      </div>
      <p class="adv-hint">Link checks send a HEAD request (then a small GET if needed) from this computer. Some websites block automatic checks, so a “problem” can be a false alarm. Sign-in cookies are never part of a bookmark export or backup. Exports and backups stay on this computer; the JSON backup includes tags, notes and smart collections.</p>`;
    return C.frame('bookmarks', body, { wide: true });
  };
  R.actions['bm-open'] = (ds) => { if (ds.url) C.api.go(ds.url, { newTab: true }); };
  R.actions['bm-select-shown'] = () => {
    const st = C.st; const rows = C.S.bookmarks.rows || []; const meta = C.S.bookmarks.meta || {};
    const q = String(st.bmQuery || '').toLowerCase();
    const ids = rows.filter((r) => { if (st.bmFolder && (r.folder || 'Bookmarks Bar') !== st.bmFolder) return false; if (!q) return true; const m = meta[r.id] || {}; return `${r.title} ${r.url} ${r.folder} ${(m.tags || []).join(' ')} ${m.description || ''}`.toLowerCase().includes(q); }).map((r) => r.id);
    st.bmSelected = [...new Set([...(st.bmSelected || []), ...ids])];
    C.ui.renderModal();
  };
  R.actions['bm-select-clear'] = () => { C.st.bmSelected = []; C.ui.renderModal(); };
  R.actions['bm-edit'] = (ds) => { C.st.bmEdit = { id: ds.id }; C.ui.renderModal(); };
  R.actions['bm-edit-cancel'] = () => { C.st.bmEdit = null; C.ui.renderModal(); };
  R.actions['bm-edit-save'] = async (ds) => {
    const tags = (document.getElementById('adv-bm-edit-tags') || {}).value || '';
    const desc = (document.getElementById('adv-bm-edit-desc') || {}).value || '';
    const icon = (document.getElementById('adv-bm-edit-icon') || {}).value || '';
    C.st.bmEdit = null;
    await C.call('bookmarkMeta', { id: ds.id, meta: { tags, description: desc, customIcon: icon } });
  };
  R.actions['bm-delete-one'] = (ds) => {
    const row = (C.S.bookmarks.rows || []).find((r) => r.id === ds.id);
    C.confirmAsk({ title: 'Delete this bookmark?', message: `“${row ? row.title : 'Bookmark'}” is removed from your bookmarks. Tags and notes for it are removed too.`, confirmLabel: 'Delete bookmark', onYes: async () => { C.st.bmSelected = []; await C.call('bookmarkBulk', { ids: [ds.id], action: 'delete', confirm: true }); C.openTool('bookmarks'); } });
  };
  R.actions['bm-bulk-folder'] = async () => { const v = ((document.getElementById('adv-bm-bulk-folder') || {}).value || '').trim(); if (!v) { C.toast('Enter a folder name.', 'error'); return; } const res = await C.call('bookmarkBulk', { ids: C.st.bmSelected, action: 'folder', value: v }); if (res.ok) { C.st.bmSelected = []; C.toast(`Moved ${res.updated} bookmark(s).`, 'success'); C.ui.renderModal(); } };
  R.actions['bm-bulk-tag'] = async () => { const v = ((document.getElementById('adv-bm-bulk-tag') || {}).value || '').trim(); if (!v) { C.toast('Enter a tag.', 'error'); return; } const res = await C.call('bookmarkBulk', { ids: C.st.bmSelected, action: 'tag', value: v }); if (res.ok) { C.toast(`Tagged ${res.updated} bookmark(s).`, 'success'); C.ui.renderModal(); } };
  R.actions['bm-bulk-untag'] = async () => { const v = ((document.getElementById('adv-bm-bulk-tag') || {}).value || '').trim(); if (!v) { C.toast('Enter the tag to remove.', 'error'); return; } const res = await C.call('bookmarkBulk', { ids: C.st.bmSelected, action: 'untag', value: v }); if (res.ok) { C.toast(`Removed the tag from ${res.updated} bookmark(s).`, 'success'); C.ui.renderModal(); } };
  R.actions['bm-bulk-delete'] = () => { const n = (C.st.bmSelected || []).length; if (!n) return; C.confirmAsk({ title: `Delete ${n} selected bookmark(s)?`, message: 'The selected bookmarks and their tags and notes are removed. A backup is taken first by the normal bookmark backup. This cannot be undone from here.', confirmLabel: 'Delete bookmarks', onYes: async () => { const ids = C.st.bmSelected.slice(); C.st.bmSelected = []; await C.call('bookmarkBulk', { ids, action: 'delete', confirm: true }); C.openTool('bookmarks'); } }); };
  R.actions['bm-apply-sort'] = async () => {
    const map = { title: 'title', url: 'url', folder: 'folder', added: 'added', visited: 'visited' };
    const by = map[C.st.bmSort] || 'title';
    if (!map[C.st.bmSort]) { C.toast('Link-problem order is a view only. Choose another sort to apply it to the real list.', 'info'); return; }
    await C.call('bookmarkSort', { by });
    C.toast('Bookmark order saved.', 'success');
  };
  R.actions['bm-check-links'] = async () => {
    C.toast('Checking bookmark links. This can take a few seconds...', 'info');
    const res = await C.call('bookmarkCheckLinks', {}, { quiet: true });
    if (res.ok) C.toast(`Checked ${res.checked} link(s): ${res.ok === undefined ? '' : res.ok} reachable, ${res.broken} with problems${res.skipped ? `, ${res.skipped} skipped (limit 150 per run)` : ''}.`, res.broken ? 'warning' : 'success');
    else C.toast(res.error || 'The link check failed.', 'error');
    C.ui.renderModal();
  };
  R.actions['bm-dedup'] = () => {
    const groups = C.S.bookmarks.duplicates || []; if (!groups.length) { C.toast('No duplicate bookmarks.', 'info'); return; }
    const ids = []; for (const g of groups) { const list = g.ids || []; ids.push(...list.slice(1)); }
    C.confirmAsk({ title: `Remove ${ids.length} duplicate bookmark(s)?`, message: 'For each address SATRINE keeps the bookmark that comes first in your list and removes the other copies.', confirmLabel: 'Remove duplicates', onYes: async () => { await C.call('bookmarkBulk', { ids, action: 'delete', confirm: true }); C.openTool('bookmarks'); } });
  };
  R.actions['bm-export-json'] = async () => { const res = await C.call('bookmarkExportFile', { format: 'json' }, { quiet: true }); if (res.ok) C.toast(`Bookmarks saved to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.actions['bm-export-html'] = async () => { const res = await C.call('bookmarkExportFile', { format: 'html' }, { quiet: true }); if (res.ok) C.toast(`Bookmarks saved to ${res.path}`, 'success'); else if (!res.canceled) C.toast(res.error || 'Export failed.', 'error'); };
  R.actions['bm-import-file'] = async () => { C.st.bmImportResult = null; const res = await C.call('bookmarkImportFile', {}, { quiet: true }); if (res.ok) { C.st.bmImportResult = { detail: `Imported: ${res.added} new, ${res.updated} updated.` }; C.toast(`Import Successful — ${C.st.bmImportResult.detail}`, 'success'); } else if (!res.canceled) C.toast(res.error || 'Import failed.', 'error'); C.ui.renderModal(); };
  R.actions['bm-import-text'] = async () => { const el = document.getElementById('adv-bm-import-text'); const text = el ? el.value : ''; if (!text.trim()) { C.toast('Paste a bookmark backup or HTML first.', 'error'); return; } C.st.bmImportResult = null; const res = await C.call('bookmarkImportText', { text }, { quiet: true }); if (res.ok) { C.st.bmImportResult = { detail: `Imported: ${res.added} new, ${res.updated} updated.` }; C.toast(`Import Successful — ${C.st.bmImportResult.detail}`, 'success'); } else C.toast(res.error || 'Import failed.', 'error'); C.ui.renderModal(); };
  R.actions['bm-backup-now'] = async () => { await C.call('bookmarkBackupNow'); C.toast('Local bookmark backup saved.', 'success'); };
  R.actions['bm-backup-restore'] = () => C.confirmAsk({ title: 'Restore the latest bookmark backup?', message: 'Your current bookmark list, tags, notes and smart collections are replaced by the newest local SATRINE backup. A new backup of the current list is written first.', confirmLabel: 'Restore backup', onYes: async () => { const res = await C.call('bookmarkBackupRestore', {}, { quiet: true }); C.toast(res.ok ? `Restored ${res.restored} bookmark(s).` : (res.error || 'Restore failed.'), res.ok ? 'success' : 'error'); C.openTool('bookmarks'); } });
  R.actions['bm-page-search'] = async () => {
    const q = C.st.bmPageSearchQuery || '';
    if (q.trim().length < 2) { C.toast('Type at least two letters.', 'error'); return; }
    C.toast('Fetching page text for a few bookmarks...', 'info');
    const res = await C.call('bookmarkPageSearch', { query: q }, { quiet: true });
    if (res.ok) { C.st.bmPageSearch = res; C.ui.renderModal(); C.toast(`Searched ${res.searched} page(s), ${res.hits.length} match(es).`, 'info'); } else C.toast(res.error || 'Page search failed.', 'error');
  };
  R.actions['bm-collection-add'] = async () => {
    const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
    const name = val('adv-col-name'); if (!name) { C.toast('Give the collection a name.', 'error'); return; }
    const rule = { folder: val('adv-col-folder'), domain: val('adv-col-domain'), tag: val('adv-col-tag'), titleContains: val('adv-col-title'), visited: val('adv-col-visited') || 'any', addedWithinDays: Number(val('adv-col-added')) || 0, notVisitedDays: Number(val('adv-col-notvisited')) || 0 };
    const list = (C.S.bookmarks.collections || []).map((c) => ({ id: c.id, name: c.name, rule: c.rule })).concat([{ id: '', name, rule }]);
    const res = await C.call('collectionsSet', { collections: list });
    if (res.ok) C.toast('Smart collection saved.', 'success');
  };
  R.actions['bm-collection-show'] = (ds) => { C.st.bmCollection = C.st.bmCollection === ds.id ? '' : ds.id; C.ui.renderModal(); };
  R.actions['bm-collection-remove'] = async (ds) => { const list = (C.S.bookmarks.collections || []).filter((c) => c.id !== ds.id).map((c) => ({ id: c.id, name: c.name, rule: c.rule })); const res = await C.call('collectionsSet', { collections: list }); if (res.ok && C.st.bmCollection === ds.id) C.st.bmCollection = ''; };
  R.changes['bm-select'] = (value, ds) => { const set = new Set(C.st.bmSelected || []); if (value) set.add(ds.id); else set.delete(ds.id); C.st.bmSelected = [...set]; C.ui.renderModal(); };
  R.changes['bm-sort'] = (value) => { C.st.bmSort = value; C.ui.renderModal(); };
  R.changes['bm-folder'] = (value) => { C.st.bmFolder = value; C.ui.renderModal(); };
  R.inputs['bm-query'] = (value) => { C.st.bmQuery = value; C.ui.renderModal(); };
  R.inputs['bm-pagesearch'] = (value) => { C.st.bmPageSearchQuery = value; };

  // =====================================================================
  // 05 - Cookie Control
  // =====================================================================
  R.render.cookies = () => {
    const S = C.S; const st = C.st; if (!S) return C.frame('cookies', C.empty('Loading...'));
    const host = S.activeHost || '';
    const activeTabId = S.activeTabId || '';
    const detected = (S.consent.detected && S.consent.detected[activeTabId]) || null;
    const site = host ? S.sites[host] : null;
    const siteMode = site && site.consent ? site.consent : 'ask';
    const ck = st.ck && st.ck.host === host ? st.ck : null;
    const cookiesHtml = ck ? (ck.cookies.length ? `<div class="adv-table-wrap" style="max-height:190px"><table class="adv-table"><thead><tr><th>Name</th><th>Domain</th><th>Flags</th><th></th></tr></thead><tbody>${ck.cookies.slice(0, 80).map((c) => `<tr><td class="adv-url">${C.h(c.name)}</td><td>${C.h(c.domain)}${C.h(c.path || '')}</td><td>${c.auth ? C.pill('Sign-in cookie', 'warn') : ''} ${c.httpOnly ? C.pill('HttpOnly') : ''} ${c.session ? C.pill('Session') : ''}</td><td>${C.btn('Remove', 'consent-cookie-remove', { name: c.name }, 'small danger')}</td></tr>`).join('')}</tbody></table></div>` : C.empty('No cookies are stored for this website.')) : `<p class="adv-hint" style="margin-top:0">Load the cookie list to see cookies stored for ${C.h(host || 'this website')}. Sign-in cookies are marked so you do not remove them by accident.</p>`;
    const hist = (S.consent.history || []).slice(0, 30).map((x) => `<li class="adv-item"><span class="adv-grow"><span class="adv-title" style="display:block">${C.h(x.host || 'unknown')} · ${C.h(CONSENT_LABELS[x.choice] || x.choice)}</span><span class="adv-sub" style="display:block">${C.h(C.fmtDate(x.at))} · ${x.source === 'automatic' ? 'Automatic' : 'Manual'}${x.clicked ? ` · clicked “${C.h(x.clicked)}”` : ''} · ${C.h(x.outcome || '')}</span></span>${C.pill(x.ok ? 'Changed' : 'No change', x.ok ? 'ok' : 'warn')}</li>`).join('') || C.empty('No consent choices recorded yet.');
    const detHtml = detected ? `<div class="adv-row" style="margin-top:6px">${detected.banner ? C.pill('Cookie banner found', 'warn') : C.pill('No cookie banner found')}${detected.auto ? C.pill('Automatic choice: ' + (detected.outcome || ''), detected.result && detected.result.ok ? 'ok' : 'warn') : ''}${(detected.buttons || []).length ? `<span class="adv-hint">Buttons: ${detected.buttons.map((b) => `“${C.h(b)}”`).join(', ')}</span>` : ''}</div>` : '';
    const body = `<div class="adv-section"><h3>Cookie banner preference for all websites ${C.pill(CONSENT_LABELS[S.consent.global] || '', S.consent.global === 'ask' ? '' : (S.consent.global === 'allow' ? 'warn' : 'ok'))}</h3>
      ${C.seg([{ id: 'ask', label: 'Ask each time' }, { id: 'reject', label: 'Reject optional' }, { id: 'necessary', label: 'Necessary only' }, { id: 'allow', label: 'Accept optional' }], S.consent.global, 'consent-global')}
      <p class="adv-hint">“Reject optional” and “Necessary only” press a real reject or necessary-only button on cookie banners SATRINE can recognise. “Accept optional” is the only setting that presses an accept button, and SATRINE never chooses it unless you do. If no matching button exists, nothing changes and the record says “No change”. SATRINE does not pretend a choice was made.</p></div>
      ${C.section('This website', host ? `
        <div class="adv-row between"><div class="adv-row"><strong>${C.h(host)}</strong>${siteMode === 'ask' ? C.pill('Uses the global preference') : C.pill('Site rule: ' + CONSENT_LABELS[siteMode], siteMode === 'allow' ? 'warn' : 'ok')}</div>${C.seg([{ id: 'ask', label: 'Global' }, { id: 'reject', label: 'Reject' }, { id: 'necessary', label: 'Necessary' }, { id: 'allow', label: 'Accept' }], siteMode, 'consent-site', { host })}</div>
        ${detHtml}
        <div class="adv-row" style="margin-top:8px">${C.btn('Scan this page now', 'consent-scan', {}, 'small primary')}${C.btn('Reject optional cookies', 'consent-apply', { choice: 'reject' }, 'small')}${C.btn('Necessary only', 'consent-apply', { choice: 'necessary' }, 'small')}${C.btn('Accept optional cookies', 'consent-apply', { choice: 'accept', ask: 1 }, 'small')}${C.btn('Close banner', 'consent-apply', { choice: 'close' }, 'small')}</div>
        <p class="adv-hint">Buttons above act on the banner in the current tab only when you click them. “Accept optional cookies” asks for confirmation first.</p>` : C.empty('Open a website tab to scan its cookie banner and manage its cookies.'))}
      ${C.section(`Cookies stored for ${host || 'this website'}`, host ? `<div class="adv-row" style="margin-bottom:6px">${C.btn(ck ? 'Reload cookie list' : 'Load cookies', 'consent-load', {}, 'small')}${C.btn('Clear non-sign-in cookies', 'consent-clear', {}, 'small danger')}${C.btn('Clear ALL cookies', 'consent-clear-all', {}, 'small danger')}</div><label class="adv-check"><input id="adv-ck-auth" type="checkbox"> Include sign-in cookies in clearing (you may be signed out)</label>${cookiesHtml}
        <div class="adv-row" style="margin-top:8px"><label class="adv-check"><input id="adv-ck-storage" type="checkbox" checked> Local storage and site data</label><label class="adv-check"><input id="adv-ck-cache" type="checkbox"> Cached files</label>${C.btn('Clear site data', 'consent-clear-data', {}, 'small danger')}</div>
        <p class="adv-hint">Selective clearing keeps sign-in cookies by default. Clearing everything can sign you out of this website.</p>` : C.empty('Open a website first.'))}
      ${C.section('Consent history', `${hist ? `<ul class="adv-list">${hist}</ul>` : hist}<div class="adv-row" style="margin-top:6px">${C.btn('Clear history', 'consent-history-clear', {}, 'small danger')}</div>`, 'Stored only on this computer')}`;
    return C.frame('cookies', body);
  };
  R.actions['consent-global'] = async (ds) => { await C.call('consentSetGlobal', { mode: ds.value }); };
  R.actions['consent-site'] = async (ds) => { await C.call('consentSetSite', { host: ds.host, mode: ds.value, tabId: C.S.activeTabId }); };
  R.actions['consent-scan'] = async () => { const res = await C.call('consentScan', { tabId: C.S.activeTabId }, { quiet: true }); if (!res.ok) C.toast(res.error || 'Scan failed.', 'error'); else C.toast('Scanning the page for a cookie banner...', 'info'); };
  R.actions['consent-apply'] = (ds) => {
    const run = async () => {
      const res = await C.call('consentApply', { tabId: C.S.activeTabId, choice: ds.choice }, { quiet: true });
      if (res.ok) C.toast(res.outcome || 'Button pressed.', res.bannerGone ? 'success' : 'warning'); else C.toast(res.outcome || res.error || 'Nothing changed.', 'error');
      C.ui.renderModal();
    };
    if (ds.ask) C.confirmAsk({ title: 'Accept optional cookies on this website?', message: 'This presses the Accept button on the cookie banner. It allows optional tracking cookies that the website chooses. Only do this if you agree with that website’s cookie use.', confirmLabel: 'Accept optional cookies', onYes: async () => { C.openTool('cookies'); await C.call('consentApply', { tabId: C.S.activeTabId, choice: 'accept' }, { quiet: true }).then((res) => { if (res.ok) C.toast(res.outcome || 'Button pressed.', res.bannerGone ? 'success' : 'warning'); else C.toast(res.outcome || res.error || 'Nothing changed.', 'error'); }); C.ui.renderModal(); } });
    else run();
  };
  R.actions['consent-load'] = async () => { const host = C.S.activeHost; if (!host) return; const res = await C.call('consentCookies', { host }, { quiet: true }); if (res.ok) { C.st.ck = { host, cookies: res.cookies, authCount: res.authCount, otherCount: res.otherCount }; C.ui.renderModal(); } else C.toast(res.error || 'Could not load cookies.', 'error'); };
  R.actions['consent-cookie-remove'] = async (ds) => { const host = C.S.activeHost; const res = await C.call('consentClearCookies', { host, names: [ds.name], includeAuth: true }, { quiet: true }); C.toast(res.ok ? `Removed ${res.removed} cookie.` : (res.error || 'Could not remove the cookie.'), res.ok ? 'success' : 'error'); if (res.ok) C.st.ck = null; };
  async function clearCookies(includeAuth) {
    const host = C.S.activeHost; if (!host) return;
    const res = await C.call('consentClearCookies', { host, includeAuth }, { quiet: true });
    C.st.ck = null;
    C.toast(res.ok ? `Removed ${res.removed} cookie(s).${res.skippedAuth ? ` Kept ${res.skippedAuth} sign-in cookie(s).` : ''}` : (res.error || 'Could not clear cookies.'), res.ok ? 'success' : 'error');
    C.ui.renderModal();
  }
  R.actions['consent-clear'] = () => clearCookies(false);
  R.actions['consent-clear-all'] = () => {
    const host = C.S.activeHost; if (!host) return;
    C.confirmAsk({ title: `Clear ALL cookies for ${host}?`, message: 'Sign-in cookies are included. You will probably be signed out of this website.', confirmLabel: 'Clear all cookies', onYes: () => clearCookies(true) });
  };
  R.actions['consent-clear-data'] = () => {
    const host = C.S.activeHost; if (!host) return;
    const includeAuth = Boolean((document.getElementById('adv-ck-auth') || {}).checked);
    const storage = Boolean((document.getElementById('adv-ck-storage') || {}).checked);
    const cache = Boolean((document.getElementById('adv-ck-cache') || {}).checked);
    C.confirmAsk({ title: `Clear website data for ${host}?`, message: `${includeAuth ? 'All cookies (including sign-in cookies)' : 'Cookies except sign-in cookies'}, ${storage ? 'local storage' : 'no storage'}${cache ? ' and cached files' : ''} are removed for this website. You may be signed out if sign-in cookies are included.`, confirmLabel: 'Clear site data', onYes: async () => { const res = await C.call('consentClearSiteData', { host, includeAuth, storage, cache }, { quiet: true }); C.st.ck = null; C.toast(res.ok ? `Cleared: ${res.cookies} cookie(s)${res.storage ? ', storage' : ''}${res.cache ? ', cache' : ''}.` : (res.error || 'Could not clear site data.'), res.ok ? 'success' : 'error'); C.openTool('cookies'); } });
  };
  R.actions['consent-history-clear'] = () => C.confirmAsk({ title: 'Clear consent history?', message: 'The record of cookie banner choices is removed from this computer. Rules and preferences stay.', confirmLabel: 'Clear history', onYes: async () => { await C.call('consentHistoryClear'); C.openTool('cookies'); } });
})();
