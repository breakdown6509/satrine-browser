'use strict';

(() => {
  const api = window.satrineFloat;
  const $ = (id) => document.getElementById(id);
  let state = { sessions: [], prefs: {} };
  let selectedTabId = '';
  let noteTimer = 0;

  function fmt(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  }
  function current() {
    const list = Array.isArray(state.sessions) ? state.sessions : [];
    return list.find((s) => s.tabId === selectedTabId) || list[0] || null;
  }
  function showNote(text, ms = 3500) {
    const el = $('note');
    el.textContent = text || '';
    if (noteTimer) clearTimeout(noteTimer);
    if (text) noteTimer = setTimeout(() => { el.textContent = ''; }, ms);
  }
  function cmd(action, value) {
    const cur = current();
    if (!cur) return;
    api.cmd({ tabId: cur.tabId, action, value });
  }
  function render() {
    const cur = current();
    const player = $('player');
    const empty = $('empty');
    if (!cur) {
      player.classList.add('hidden');
      empty.classList.remove('hidden');
      $('head').classList.remove('live');
      $('title').textContent = 'SATRINE Media Studio';
      return;
    }
    selectedTabId = cur.tabId;
    player.classList.remove('hidden');
    empty.classList.add('hidden');
    $('head').classList.toggle('live', Boolean(cur.playing));
    $('title').textContent = cur.title || 'Playing media';
    $('site').textContent = cur.artist ? `${cur.artist} · ${cur.site || ''}` : (cur.site || '');
    $('play').textContent = cur.playing ? '❚❚' : '▶';
    const rateSel = $('speed');
    const rate = Math.round((Number(cur.rate) || 1) * 100) / 100;
    if (![...rateSel.options].some((o) => Number(o.value) === rate)) {
      const opt = document.createElement('option');
      opt.value = String(rate);
      opt.textContent = `${rate}×`;
      rateSel.appendChild(opt);
    }
    rateSel.value = String(rate);
    $('mute').textContent = cur.muted ? '🔇' : '🔊';
    const vol = $('vol');
    if (document.activeElement !== vol) vol.value = String(cur.muted ? 0 : (Number(cur.volume) || 1));
    $('time').textContent = cur.duration > 0 ? `${fmt(cur.currentTime)} / ${fmt(cur.duration)}` : '';
    $('pip').disabled = !cur.video;
    $('back').disabled = !(cur.duration > 0);
    $('fwd').disabled = !(cur.duration > 0);
  }

  $('play').addEventListener('click', () => cmd('toggle'));
  $('back').addEventListener('click', () => cmd('seek-by', -15));
  $('fwd').addEventListener('click', () => cmd('seek-by', 15));
  $('speed').addEventListener('change', (e) => cmd('rate', Number(e.target.value) || 1));
  $('mute').addEventListener('click', () => cmd('mute'));
  $('vol').addEventListener('change', (e) => { cmd('set-muted', false); cmd('volume', Number(e.target.value) || 0); });
  $('pip').addEventListener('click', () => cmd('pip'));
  $('return').addEventListener('click', () => {
    const cur = current();
    if (cur) api.cmd({ action: 'return', tabId: cur.tabId });
  });
  $('close').addEventListener('click', () => api.cmd({ action: 'close' }));

  api.onState((next) => { state = next || { sessions: [] }; render(); });
  api.onNote((payload) => { if (payload && payload.error) showNote(payload.error); });
  document.addEventListener('keydown', (e) => {
    if (e.key === ' ' && e.target === document.body) { e.preventDefault(); cmd('toggle'); }
  });
  render();
  api.cmd({ action: 'state' });
})();
