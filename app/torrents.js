(() => {
  'use strict';

  const api = window.satrineTorrents;
  const $ = (id) => document.getElementById(id);
  const els = {
    banner: $('tor-banner'),
    input: $('torrent-input'),
    form: $('torrent-add-form'),
    addButton: $('torrent-add-button'),
    fileButton: $('torrent-file-button'),
    fileInput: $('torrent-file-input'),
    message: $('add-message'),
    downloadDir: $('download-dir'),
    addSaveDir: $('add-save-dir'),
    resetAddFolderButton: $('reset-add-folder-button'),
    count: $('torrent-count'),
    list: $('torrent-list'),
    featured: $('featured-list'),
    sources: $('sources-list'),
    checkedDate: $('checked-date'),
    openFolderButton: $('open-folder-button'),
  };

  const STATUS_LABEL = {
    metadata: 'Finding peers',
    downloading: 'Downloading',
    paused: 'Paused',
    completed: 'Completed',
    error: 'Error',
  };

  let state = null;
  let featuredRendered = false;
  let sourcesRendered = false;
  let lastItemsHtml = '';
  let messageTimer = null;
  let addSaveDir = null; // null means use the default save folder; otherwise one folder for the next torrent.

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function formatBytes(n) {
    const value = Number(n);
    if (!Number.isFinite(value) || value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let v = value;
    let i = 0;
    while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
    return `${v.toFixed(i === 0 ? 0 : (v >= 100 ? 0 : 1))} ${units[i]}`;
  }

  function showMessage(text, type = 'info') {
    if (!els.message) return;
    els.message.textContent = String(text || '');
    els.message.className = `message ${type}`;
    clearTimeout(messageTimer);
    if (type !== 'error') {
      messageTimer = setTimeout(() => {
        if (els.message && els.message.textContent === String(text || '')) {
          els.message.textContent = '';
          els.message.className = 'message';
        }
      }, 6000);
    }
  }

  async function invoke(promise, okMessage = '') {
    let res;
    try {
      res = await promise;
    } catch (err) {
      res = { ok: false, error: err.message };
    }
    if (!res || res.ok === false) {
      showMessage((res && res.error) || 'Something went wrong.', 'error');
      return false;
    }
    if (okMessage) showMessage(okMessage, 'success');
    return true;
  }

  function renderBanner(s) {
    const blocked = Boolean(s.torEnabled);
    els.banner.className = `banner ${blocked ? 'blocked' : 'open'}`;
    if (blocked) {
      const torLine = s.torStatus === 'starting' ? ' Tor is connecting.' : '';
      els.banner.innerHTML = '<strong>Torrents are disabled while the Tor shield is on.</strong>'
        + `<span>BitTorrent peer traffic does not go through Tor or the Free VPN in this build, so torrents stay blocked to protect your IP address. Turn off the Tor shield in the toolbar to use torrents.${torLine}</span>`;
    } else {
      els.banner.innerHTML = '<strong>Tor shield is off.</strong>'
        + '<span>BitTorrent peers can see your IP address. Torrent traffic is not routed through Tor or the Free VPN. Seeding after completion is off.</span>';
    }
  }

  function applyDisabled(s) {
    const blocked = Boolean(s.torEnabled);
    if (els.input) {
      els.input.disabled = blocked;
      els.input.placeholder = blocked
        ? 'Turn off the Tor shield in the toolbar to add torrents'
        : 'magnet:?xt=urn:btih:... or https://.../file.torrent';
    }
    if (els.addButton) els.addButton.disabled = blocked;
    if (els.fileButton) els.fileButton.disabled = blocked;
    for (const btn of document.querySelectorAll('[data-action="add-featured"]')) btn.disabled = blocked;
  }

  function itemHtml(t, blocked) {
    const status = String(t.status || 'error');
    const label = STATUS_LABEL[status] || status;
    const pct = Math.max(0, Math.min(100, Math.round((Number(t.progress) || 0) * 100)));
    const parts = [];
    if (Number(t.totalBytes) > 0) parts.push(`${formatBytes(t.downloadedBytes)} of ${formatBytes(t.totalBytes)}`);
    else if (status === 'metadata') parts.push('Waiting for torrent details');
    if (Number(t.downloadSpeed) > 0) parts.push(`Download ${formatBytes(t.downloadSpeed)}/s`);
    if (Number(t.numPeers) > 0) parts.push(`${t.numPeers} peer${t.numPeers === 1 ? '' : 's'}`);

    let actions = '';
    if (status === 'metadata' || status === 'downloading') {
      actions += `<button type="button" class="ghost-btn small" data-action="pause" data-id="${esc(t.id)}">Pause</button>`;
    }
    if (status === 'paused' || status === 'error') {
      actions += `<button type="button" class="primary-btn small" data-action="resume" data-id="${esc(t.id)}"${blocked ? ' disabled' : ''}>Resume</button>`;
    }
    actions += `<button type="button" class="ghost-btn small" data-action="folder" data-id="${esc(t.id)}">Open folder</button>`;
    actions += `<button type="button" class="ghost-btn small danger" data-action="remove" data-id="${esc(t.id)}">Remove</button>`;

    const errorHtml = t.error ? `<div class="item-error">${esc(t.error)}</div>` : '';
    const pathHtml = (status === 'completed' && t.savePath)
      ? `<div class="item-path">Saved to ${esc(t.savePath)}</div>`
      : (t.savePath && status !== 'completed' ? `<div class="item-path">Saving to ${esc(t.savePath)}</div>` : '');

    return `<article class="torrent-item ${esc(status)}" data-torrent-id="${esc(t.id)}">
      <div class="item-top">
        <span class="item-name">${esc(t.name || 'Torrent')}</span>
        <span class="badge ${esc(status)}">${esc(label)}</span>
      </div>
      <div class="bar" role="progressbar" aria-label="Download progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      <div class="item-meta"><span class="pct">${pct}%</span>${parts.map((p) => `<span>${esc(p)}</span>`).join('')}</div>
      ${errorHtml}
      ${pathHtml}
      <div class="item-actions">${actions}</div>
    </article>`;
  }

  function renderItems(s) {
    const items = Array.isArray(s.items) ? s.items : [];
    els.count.textContent = `${items.length} torrent${items.length === 1 ? '' : 's'}`;
    if (!items.length) {
      const empty = '<div class="empty"><strong>No torrents yet</strong>Add a magnet link, a .torrent web address, or open a .torrent file above.</div>';
      if (lastItemsHtml !== empty) {
        els.list.innerHTML = empty;
        lastItemsHtml = empty;
      }
      return;
    }
    const html = items.map((t) => itemHtml(t, Boolean(s.torEnabled))).join('');
    if (html !== lastItemsHtml) {
      els.list.innerHTML = html;
      lastItemsHtml = html;
    }
  }

  function renderFeatured(s) {
    const featured = Array.isArray(s.featured) ? s.featured : [];
    const blocked = Boolean(s.torEnabled);
    els.featured.innerHTML = featured.map((f) => `<article class="featured-card">
      <div class="tag-row"><span class="tag">${esc(f.category)}</span><span class="tag source">${esc(f.source)}</span></div>
      <h3>${esc(f.name)}</h3>
      <p>${esc(f.note)}</p>
      <p class="license">${esc(f.license)}</p>
      <div class="card-actions">
        <button type="button" class="primary-btn small" data-action="add-featured" data-id="${esc(f.id)}"${blocked ? ' disabled' : ''}>Add torrent</button>
        <a class="link" href="${esc(f.pageUrl)}" target="_blank" rel="noopener noreferrer">Source page ↗</a>
      </div>
    </article>`).join('');
    featuredRendered = true;
  }

  function renderSources(s) {
    const sources = Array.isArray(s.legalSources) ? s.legalSources : [];
    els.sources.innerHTML = sources.map((src) => `<a class="source-card" href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">
      <span class="source-name">${esc(src.name)}<span class="arrow">↗</span></span>
      <span class="source-desc">${esc(src.description)}</span>
    </a>`).join('');
    sourcesRendered = true;
  }

  function render() {
    if (!state) return;
    renderBanner(state);
    els.downloadDir.textContent = state.downloadDir || 'Downloads/Torrents';
    if (els.addSaveDir) {
      els.addSaveDir.textContent = addSaveDir || `Default (${state.downloadDir || 'Downloads/Torrents'})`;
    }
    if (els.resetAddFolderButton) els.resetAddFolderButton.hidden = !addSaveDir;
    if (state.sourcesCheckedAt) els.checkedDate.textContent = `Checked ${state.sourcesCheckedAt}`;
    if (!featuredRendered) renderFeatured(state);
    if (!sourcesRendered) renderSources(state);
    applyDisabled(state);
    renderItems(state);
  }

  function findFeatured(id) {
    if (!state || !Array.isArray(state.featured)) return null;
    return state.featured.find((f) => f.id === id) || null;
  }

  function toBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function onAddSubmit(event) {
    event.preventDefault();
    if (state && state.torEnabled) {
      showMessage('Turn off the Tor shield in the toolbar before adding torrents.', 'error');
      return;
    }
    const value = els.input.value.trim();
    if (!value) {
      showMessage('Paste a magnet link or a .torrent web address.', 'error');
      els.input.focus();
      return;
    }
    els.addButton.disabled = true;
    const ok = await invoke(api.add(value, addSaveDir || ''));
    els.addButton.disabled = Boolean(state && state.torEnabled);
    if (ok) {
      addSaveDir = null;
      if (state) render();
      els.input.value = '';
      showMessage('Torrent added. Looking for peers…', 'success');
      els.input.focus();
    }
  }

  async function onFilePicked() {
    const file = els.fileInput.files && els.fileInput.files[0];
    if (!file) return;
    try {
      if (state && state.torEnabled) {
        showMessage('Turn off the Tor shield in the toolbar before adding torrents.', 'error');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showMessage('That .torrent file is larger than 5 MB.', 'error');
        return;
      }
      const buffer = await file.arrayBuffer();
      const ok = await invoke(api.addFile(file.name, toBase64(buffer), addSaveDir || ''));
      if (ok) {
        addSaveDir = null;
        if (state) render();
        showMessage(`Torrent file "${file.name}" added. Looking for peers…`, 'success');
      }
    } catch (err) {
      showMessage(`Could not read that file: ${err.message}`, 'error');
    } finally {
      els.fileInput.value = '';
    }
  }

  async function onClick(event) {
    const btn = event.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id || '';

    if (action === 'open-folder') {
      const res = await api.openFolder(null).catch((err) => ({ ok: false, error: err.message }));
      if (res && res.ok === false) showMessage(res.error || 'Could not open the Torrents folder.', 'error');
    } else if (action === 'add-featured') {
      if (state && state.torEnabled) {
        showMessage('Turn off the Tor shield in the toolbar before adding torrents.', 'error');
        return;
      }
      const item = findFeatured(id);
      if (!item) return;
      btn.disabled = true;
      const ok = await invoke(api.add(item.torrentUrl, addSaveDir || ''), `Added: ${item.name}. Looking for peers…`);
      if (ok) {
        addSaveDir = null;
        if (state) render();
      } else if (state) {
        applyDisabled(state);
      }
    } else if (action === 'pause') {
      await invoke(api.pause(id), 'Torrent paused.');
    } else if (action === 'resume') {
      await invoke(api.resume(id));
    } else if (action === 'folder') {
      const res = await api.openFolder(id).catch((err) => ({ ok: false, error: err.message }));
      if (res && res.ok === false) showMessage(res.error || 'Could not open the Torrents folder.', 'error');
    } else if (action === 'remove') {
      const blocked = Boolean(state && state.torEnabled);
      if (!window.confirm('Remove this torrent from the list? Partial files of an active download are deleted. Completed files stay in their save folder.')) return;
      const res = await api.remove(id).catch((err) => ({ ok: false, error: err.message }));
      if (!res || res.ok === false) {
        showMessage((res && res.error) || 'Could not remove that torrent.', 'error');
      } else if (res.keptFiles) {
        showMessage('Removed from the list. Downloaded files were kept.', 'info');
      } else {
        showMessage(blocked ? 'Removed from the list.' : 'Torrent removed and partial files deleted.', 'info');
      }
    } else if (action === 'change-default-folder') {
      const res = await api.chooseDefaultFolder().catch((err) => ({ ok: false, error: err.message }));
      if (res && res.ok) {
        if (state) { state.downloadDir = res.path; render(); }
        showMessage(`Default save folder changed to ${res.path}.`, 'success');
      } else if (res && !res.canceled) {
        showMessage(res.error || 'Could not change the save folder.', 'error');
      }
    } else if (action === 'choose-add-folder') {
      const start = addSaveDir || (state && state.downloadDir) || '';
      const res = await api.chooseFolder(start).catch((err) => ({ ok: false, error: err.message }));
      if (res && res.ok && res.path) {
        addSaveDir = res.path;
        render();
        showMessage(`This torrent will be saved to ${res.path}.`, 'info');
      } else if (res && !res.canceled) {
        showMessage(res.error || 'Could not choose that folder.', 'error');
      }
    } else if (action === 'reset-add-folder') {
      addSaveDir = null;
      render();
      showMessage('Using the default save folder.', 'info');
    }
  }

  if (!api) {
    if (els.message) {
      els.message.textContent = 'Torrent engine bridge is not available on this page.';
      els.message.className = 'message error';
    }
    return;
  }

  els.form.addEventListener('submit', onAddSubmit);
  els.fileButton.addEventListener('click', () => {
    if (state && state.torEnabled) {
      showMessage('Turn off the Tor shield in the toolbar before adding torrents.', 'error');
      return;
    }
    els.fileInput.value = '';
    els.fileInput.click();
  });
  els.fileInput.addEventListener('change', onFilePicked);
  document.addEventListener('click', onClick);

  api.onState((next) => {
    if (!next || typeof next !== 'object') return;
    state = next;
    render();
  });

  (async () => {
    try {
      const initial = await api.getState();
      if (initial && typeof initial === 'object') {
        state = initial;
        render();
      } else {
        showMessage('Could not connect to the torrent engine. Try reloading this tab.', 'error');
      }
    } catch (err) {
      showMessage(`Could not load torrent state: ${err.message}`, 'error');
    }
  })();
})();
