'use strict';

/*
 * Welcome page actions. In Satrine the preload bridge exposes window.satrineWelcome.
 * When this page is opened directly in another browser, show a static preview note and
 * disable the buttons instead of failing silently.
 */
(() => {
  const bridge = window.satrineWelcome;
  const buttons = [...document.querySelectorAll('[data-welcome-action]')];
  const importCard = document.getElementById('welcome-import');
  const importStatus = document.getElementById('welcome-import-status');
  const importList = document.getElementById('welcome-import-list');
  const importRun = document.getElementById('welcome-import-run');
  const importRescan = document.getElementById('welcome-import-rescan');
  const importResult = document.getElementById('welcome-import-result');
  const consentBox = document.getElementById('welcome-import-passwords');

  if (!bridge) {
    document.body.classList.add('static-preview');
    const note = document.getElementById('static-note');
    if (note) note.hidden = false;
    for (const button of buttons) {
      button.disabled = true;
      button.title = 'Open Satrine Browser to use this button.';
    }
    if (importStatus) importStatus.textContent = 'Open Satrine Browser to import bookmarks, history and saved passwords from your other browsers.';
    for (const el of [importRun, importRescan, consentBox]) {
      if (el) {
        el.disabled = true;
        el.title = 'Open Satrine Browser to use this step.';
      }
    }
    return;
  }

  for (const button of buttons) {
    button.addEventListener('click', async () => {
      const action = button.dataset.welcomeAction;
      button.disabled = true;
      try {
        if (action === 'start') await bridge.start();
        else if (action === 'settings') await bridge.openSettings();
        else if (action === 'torrents') await bridge.openTorrents();
      } catch (_) {
        /* The tab may close before the reply arrives. */
      } finally {
        if (button.isConnected) button.disabled = false;
      }
    });
  }

  // ---- Bring your data step: bookmarks and history, plus saved passwords only after consent ----
  if (!importCard || !importStatus || !importList || !importRun || typeof bridge.importScan !== 'function') return;

  let sources = [];
  let selected = new Set();
  let busy = false;
  let scanned = false;

  // The Welcome step imports bookmarks, history and (after consent) saved passwords only.
  // Profile settings are imported from Bookmarks → Import bookmarks, so a profile that holds
  // only settings has nothing to offer in this step.
  const hasData = (s) => (s.bookmarks || 0) + (s.history || 0) + (s.passwords || 0) > 0;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function countsText(s) {
    const parts = [];
    if (s.bookmarks) parts.push(plural(s.bookmarks, 'bookmark', 'bookmarks'));
    if (s.history) parts.push(`${s.history} history`);
    if (s.passwords) parts.push(plural(s.passwords, 'saved password', 'saved passwords'));
    return parts.join(' · ') || 'Empty';
  }

  function updateControls() {
    const count = selected.size;
    const withPasswords = Boolean(consentBox && consentBox.checked);
    if (busy) {
      importRun.textContent = 'Importing...';
    } else if (count > 0) {
      const from = `from ${plural(count, 'profile', 'profiles')}`;
      importRun.textContent = withPasswords ? `Import bookmarks, history and saved passwords ${from}` : `Import bookmarks and history ${from}`;
    } else {
      importRun.textContent = withPasswords ? 'Import bookmarks, history and saved passwords' : 'Import bookmarks and history';
    }
    importRun.disabled = busy || count === 0;
    if (importRescan) importRescan.disabled = busy;
    if (consentBox) consentBox.disabled = busy;
    // Source ticks cannot change while an import is running, so the result matches the ticks on screen.
    if (importList) {
      for (const box of importList.querySelectorAll('input[type="checkbox"]')) {
        const src = sources.find((s) => String(s.id) === String(box.dataset.welcomeImportSource));
        box.disabled = busy || !src || Boolean(src.error) || !hasData(src);
      }
    }
  }

  function renderSources() {
    importList.textContent = '';
    if (!sources.length) {
      importList.hidden = true;
      importStatus.hidden = false;
      importStatus.textContent = 'No other browser profiles were found on this computer. Open another browser at least once to create its profile, or import later in Bookmarks → Import bookmarks.';
      return;
    }
    sources.forEach((s, index) => {
      const row = document.createElement('label');
      row.className = 'bring-source';
      row.htmlFor = `welcome-import-src-${index}`;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.id = `welcome-import-src-${index}`;
      box.dataset.welcomeImportSource = s.id;
      box.disabled = Boolean(s.error) || !hasData(s);
      box.checked = selected.has(s.id);
      box.addEventListener('change', () => {
        if (busy) { box.checked = selected.has(s.id); return; }
        if (box.checked) selected.add(s.id);
        else selected.delete(s.id);
        updateControls();
      });
      const icon = document.createElement('span');
      icon.className = 'bring-src-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = String(s.browser || '?').slice(0, 1).toUpperCase();
      const main = document.createElement('span');
      main.className = 'bring-src-main';
      const name = document.createElement('span');
      name.className = 'bring-src-name';
      name.textContent = s.browser || 'Browser';
      const sub = document.createElement('span');
      sub.className = 'bring-src-sub';
      sub.textContent = `${s.profile || 'Default profile'} · ${s.error ? `Could not read this profile: ${s.error}` : 'read-only browser profile'}`;
      main.append(name, sub);
      const count = document.createElement('span');
      count.className = `bring-src-count${s.error ? ' err' : ''}`;
      count.textContent = s.error ? 'Unreadable' : countsText(s);
      row.append(box, icon, main, count);
      importList.append(row);
    });
    importList.hidden = false;
    importStatus.hidden = true;
  }

  async function scan() {
    if (busy) return;
    // Every scan, including Scan again after a failure, starts with a fresh status and locks the controls.
    importStatus.hidden = false;
    importStatus.textContent = 'Checking this computer for other browsers...';
    importResult.hidden = true;
    importResult.textContent = '';
    importRun.disabled = true;
    if (importRescan) importRescan.disabled = true;
    for (const box of importList.querySelectorAll('input[type="checkbox"]')) box.disabled = true;
    const firstScan = !scanned;
    const knownIds = new Set(sources.map((s) => s.id));
    let res = null;
    try { res = await bridge.importScan(); } catch (_) { res = { ok: false, sources: [], error: 'Could not scan this computer for other browsers.' }; }
    scanned = true;
    if (res && res.ok) {
      sources = Array.isArray(res.sources) ? res.sources : [];
      const usable = sources.filter((s) => hasData(s) && !s.error);
      // The first scan selects every readable profile. A rescan keeps the user's ticks and adds new profiles.
      selected = new Set(usable.filter((s) => firstScan || selected.has(s.id) || !knownIds.has(s.id)).map((s) => s.id));
      renderSources();
    } else {
      sources = [];
      selected = new Set();
      importList.hidden = true;
      importStatus.hidden = false;
      importStatus.textContent = (res && res.error) || 'Could not scan this computer for other browsers.';
    }
    updateControls();
  }

  async function runImport() {
    if (busy || !selected.size) return;
    const ids = [...selected];
    const withPasswords = Boolean(consentBox && consentBox.checked);
    busy = true;
    importResult.hidden = true;
    importResult.textContent = '';
    updateControls();
    let res = null;
    try {
      // Saved passwords are sent with the consent flag only when the user ticked the consent box.
      res = await bridge.importRun({ sourceIds: ids, includePasswords: withPasswords, consent: withPasswords });
    } catch (_) {
      res = { ok: false, error: 'Could not import browser data. Try again.' };
    }
    busy = false;
    updateControls();
    importResult.hidden = false;
    if (!res || !res.ok) {
      importResult.className = 'bring-result error';
      importResult.textContent = (res && res.error) || 'Could not import browser data. Try again.';
      return;
    }
    const profiles = res.profiles || ids.length;
    const parts = [`Imported ${plural(res.added || 0, 'bookmark', 'bookmarks')}`];
    if (res.historyAdded) parts.push(`and ${plural(res.historyAdded, 'history entry', 'history entries')}`);
    if (res.duplicatesRemoved) parts.push(`· ${plural(res.duplicatesRemoved, 'duplicate bookmark', 'duplicate bookmarks')} removed`);
    parts.push(`from ${plural(profiles, 'profile', 'profiles')}`);
    if (withPasswords) {
      const added = res.passwordsAdded || 0;
      const failed = res.passwordsFailed || 0;
      const skipped = res.passwordsSkipped || 0;
      if (added) parts.push(`· ${plural(added, 'saved password', 'saved passwords')} added to your Password Vault`);
      if (skipped) parts.push(`· ${plural(skipped, 'saved password was', 'saved passwords were')} already in your Password Vault`);
      if (failed) parts.push(`· ${plural(failed, 'saved password', 'saved passwords')} could not be read`);
      if (!added && !failed && !skipped) parts.push('· no saved passwords were found in the selected profiles');
    }
    importResult.className = 'bring-result ok';
    importResult.textContent = '';
    const resultTitle = document.createElement('strong');
    resultTitle.className = 'bring-result-title';
    resultTitle.textContent = 'Import Successful';
    const resultDetail = document.createElement('span');
    resultDetail.className = 'bring-result-detail';
    resultDetail.textContent = `${parts.join(' ')}.`;
    importResult.append(resultTitle, resultDetail);
  }

  if (importRescan) importRescan.addEventListener('click', scan);
  importRun.addEventListener('click', runImport);
  if (consentBox) consentBox.addEventListener('change', updateControls);
  updateControls();
  scan();
})();
