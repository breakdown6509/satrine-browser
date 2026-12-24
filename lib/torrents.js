'use strict';

/*
 * Satrine TorrentManager.
 *
 * BitTorrent peer traffic does NOT go through the browser's Tor SOCKS proxy in
 * this build (WebTorrent has no SOCKS peer transport). To prevent an IP leak:
 *   - torrent downloads are refused while the Tor shield is enabled;
 *   - turning the Tor shield on pauses all active torrents and destroys the client;
 *   - the WebTorrent client is destroyed when no torrent is active;
 *   - seeding stops when a download completes (files stay on disk).
 * When the Tor shield is off, torrent traffic goes directly to peers and the UI
 * warns the user about this.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { JsonStore } = require('./store');

const ACTIVE_STATES = new Set(['metadata', 'downloading']);
const TOR_BLOCK_MESSAGE = 'Torrents are disabled while the Tor shield is on. BitTorrent peer traffic does not go through Tor in this build. Turn off the Tor shield first.';
const DEFAULT_METADATA_TIMEOUT_MS = 90000;

function parseMagnet(value) {
  if (!/^magnet:\?/i.test(String(value || ''))) return null;
  const info = { infoHash: null, hasXt: false, displayName: '' };
  try {
    const params = new URLSearchParams(value.slice(value.indexOf('?') + 1));
    for (const [key, val] of params) {
      const k = key.toLowerCase();
      if (k === 'xt') {
        info.hasXt = true;
        const m = /^urn:btih:([a-z0-9]{32,40})$/i.exec(val.trim());
        if (m) info.infoHash = m[1].toLowerCase();
      } else if (k === 'dn' && !info.displayName) {
        info.displayName = val;
      }
    }
  } catch (_) {
    return null;
  }
  return info;
}

function looksLikeTorrentFile(buffer) {
  if (!buffer || buffer.length < 12) return false;
  // A .torrent file is a bencoded dictionary (starts with "d", ends with "e") with an "info" section.
  if (buffer[0] !== 0x64 || buffer[buffer.length - 1] !== 0x65) return false;
  return buffer.indexOf('4:info') > 0;
}

function parseAddInput(rawInput) {
  let text = String(rawInput || '').trim();
  if (!text) throw new Error('Paste a magnet link or a .torrent web address.');
  if (text.length > 8192) throw new Error('That link is too long.');
  if (text.startsWith('<') && text.endsWith('>')) text = text.slice(1, -1).trim();

  if (/^magnet:\?/i.test(text)) {
    const magnet = parseMagnet(text);
    if (!magnet || !magnet.hasXt) {
      throw new Error('That magnet link has no BitTorrent info hash (xt=urn:btih:...).');
    }
    return {
      kind: 'magnet',
      value: text,
      infoHash: magnet.infoHash,
      nameGuess: (magnet.displayName || 'Fetching torrent details...').slice(0, 200),
    };
  }

  // Accept any http(s) link from any website, including links with query strings or redirects.
  // Also accept a bare web address such as "example.com/file.torrent".
  let candidate = text;
  if (/^\/\//.test(candidate)) {
    candidate = `https:${candidate}`;
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(candidate)
    && /^[^\s/]+\.[a-z]{2,63}(:\d+)?([/?#].*)?$/i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  if (/^https?:\/\//i.test(candidate)) {
    let u;
    try { u = new URL(candidate); } catch (_) { throw new Error('That web address is not valid.'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('Only http and https .torrent addresses are allowed.');
    let file = '';
    try { file = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); } catch (_) { file = u.pathname.split('/').pop() || ''; }
    const nameGuess = file.replace(/\.torrent$/i, '') || `${u.hostname} torrent`;
    return { kind: 'url', value: u.toString(), infoHash: null, nameGuess: nameGuess.slice(0, 200) };
  }

  throw new Error('Only magnet links and http(s) .torrent addresses are allowed here. Use "Open .torrent file" for a file on disk.');
}

class TorrentManager extends EventEmitter {
  constructor({ downloadDir, storeFile, getTorEnabled, log = () => {}, metadataTimeoutMs = DEFAULT_METADATA_TIMEOUT_MS }) {
    super();
    this.downloadDir = path.resolve(downloadDir);
    fs.mkdirSync(this.downloadDir, { recursive: true });
    this.getTorEnabled = typeof getTorEnabled === 'function' ? getTorEnabled : () => false;
    this.log = log;
    this.metadataTimeoutMs = metadataTimeoutMs;
    this.store = new JsonStore(storeFile, []);
    this.records = new Map();
    this.client = null;
    this.WebTorrent = null;
    this.importPromise = null;
    this.wtTorrents = new Map();
    this.metadataTimers = new Map();
    this.tickTimer = null;
    this.lastPersistAt = 0;
    this.shuttingDown = false;

    const loaded = Array.isArray(this.store.data) ? this.store.data : [];
    for (const raw of loaded) {
      if (!raw || !raw.id) continue;
      const record = { ...raw };
      // Downloads cannot continue after the app closes. Keep them as paused so they can resume.
      if (ACTIVE_STATES.has(record.status)) record.status = 'paused';
      record.downloadSpeed = 0;
      record.uploadSpeed = 0;
      record.numPeers = 0;
      if (!Array.isArray(record.errors)) delete record.errors;
      this.records.set(record.id, record);
    }
  }

  // -------------------------------------------------------------------------
  // Public state
  // -------------------------------------------------------------------------
  list() {
    const order = { downloading: 0, metadata: 0, paused: 1, error: 2, completed: 3 };
    return [...this.records.values()]
      .sort((a, b) => ((order[a.status] ?? 9) - (order[b.status] ?? 9)) || ((b.addedAt || 0) - (a.addedAt || 0)))
      .map((record) => ({
        id: record.id,
        name: record.name,
        infoHash: record.infoHash || '',
        status: record.status,
        progress: Number(record.progress) || 0,
        downloadedBytes: Number(record.downloadedBytes) || 0,
        totalBytes: Number(record.totalBytes) || 0,
        downloadSpeed: Number(record.downloadSpeed) || 0,
        uploadSpeed: Number(record.uploadSpeed) || 0,
        numPeers: Number(record.numPeers) || 0,
        savePath: record.savePath || '',
        error: record.error || '',
        addedAt: record.addedAt || 0,
        completedAt: record.completedAt || null,
        sourceUrl: record.sourceUrl || null,
        canResume: Boolean(record.magnet || record.sourceUrl || record.torrentData),
      }));
  }

  getRecord(id) {
    return this.records.get(id) || null;
  }

  emitChange() {
    try { this.emit('change'); } catch (err) { this.log(`Torrent change listener error: ${err.message}`); }
  }

  persist() {
    try {
      this.store.set([...this.records.values()].map((record) => ({ ...record })));
      this.lastPersistAt = Date.now();
    } catch (err) {
      this.log(`Torrent save error: ${err.message}`);
    }
  }

  // -------------------------------------------------------------------------
  // WebTorrent lifecycle
  // -------------------------------------------------------------------------
  async loadWebTorrent() {
    if (this.WebTorrent) return this.WebTorrent;
    if (!this.importPromise) {
      this.importPromise = (async () => {
        // WebTorrent logs a long warning when optional utp-native is absent. uTP is disabled
        // in this app; keep that one message out of the log.
        const originalWarn = console.warn;
        console.warn = (...args) => {
          if (args.length && typeof args[0] === 'string' && args[0].startsWith('WebTorrent: uTP not supported')) return;
          originalWarn.apply(console, args);
        };
        try {
          const mod = await import('webtorrent');
          this.WebTorrent = mod.default || mod;
          return this.WebTorrent;
        } finally {
          console.warn = originalWarn;
        }
      })().catch((err) => {
        this.importPromise = null;
        throw err;
      });
    }
    return this.importPromise;
  }

  async ensureClient() {
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    if (this.client) return this.client;
    const WebTorrent = await this.loadWebTorrent();
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    if (this.client) return this.client;
    const client = new WebTorrent({
      maxConns: 40,
      dht: true,
      tracker: true,
      lsd: false,
      utp: false,
      natUpnp: false,
      natPmp: false,
    });
    this.client = client;
    client.on('error', (err) => {
      this.log(`Torrent client error: ${err && err.message ? err.message : err}`);
    });
    this.startTicker();
    if (this.getTorEnabled()) {
      await this.destroyClient();
      throw new Error(TOR_BLOCK_MESSAGE);
    }
    return client;
  }

  startTicker() {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => this.tick(), 500);
    if (this.tickTimer.unref) this.tickTimer.unref();
  }

  stopTicker() {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  async destroyClient() {
    this.stopTicker();
    for (const timer of this.metadataTimers.values()) clearTimeout(timer);
    this.metadataTimers.clear();
    const client = this.client;
    this.client = null;
    this.wtTorrents.clear();
    if (!client) return;
    await new Promise((resolve) => {
      let finished = false;
      const finish = () => { if (!finished) { finished = true; resolve(); } };
      try { client.destroy(() => finish()); } catch (err) {
        this.log(`Torrent client destroy error: ${err.message}`);
        finish();
      }
      setTimeout(finish, 2500);
    });
  }

  async stopTorrent(record, { destroyStore = false } = {}) {
    const timer = this.metadataTimers.get(record.id);
    if (timer) {
      clearTimeout(timer);
      this.metadataTimers.delete(record.id);
    }
    const torrent = this.wtTorrents.get(record.id);
    if (!torrent) {
      if (this.wtTorrents.size === 0) await this.destroyClient();
      return;
    }
    // Delete before destroy so events fired during teardown are ignored.
    this.wtTorrents.delete(record.id);
    await new Promise((resolve) => {
      let finished = false;
      const finish = () => { if (!finished) { finished = true; resolve(); } };
      try { torrent.destroy({ destroyStore: Boolean(destroyStore) }, finish); } catch (err) {
        this.log(`Torrent destroy error: ${err.message}`);
        finish();
      }
      setTimeout(finish, 2500);
    });
    if (this.wtTorrents.size === 0) await this.destroyClient();
  }

  /** Change the default folder for new torrents. Existing torrents keep their own folder. */
  setDownloadDir(dir) {
    const resolved = path.resolve(String(dir || ''));
    fs.mkdirSync(resolved, { recursive: true });
    if (!fs.statSync(resolved).isDirectory()) throw new Error('That save location is not a folder.');
    this.downloadDir = resolved;
    return resolved;
  }

  /** Resolve and prepare a save folder for one torrent. Empty means the default folder. */
  resolveSaveDir(rawDir) {
    let dir = this.downloadDir;
    if (rawDir && typeof rawDir === 'string' && rawDir.trim()) {
      const candidate = path.resolve(rawDir.trim());
      fs.mkdirSync(candidate, { recursive: true });
      if (!fs.statSync(candidate).isDirectory()) throw new Error('That save location is not a folder.');
      dir = candidate;
    }
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  baseDirFor(record) {
    return record && record.saveDir ? path.resolve(record.saveDir) : this.downloadDir;
  }

  computeSavePath(record, torrent) {
    const baseDir = this.baseDirFor(record);
    if (torrent && Array.isArray(torrent.files) && torrent.files.length) {
      if (torrent.files.length === 1) {
        const file = torrent.files[0];
        return path.join(baseDir, file.path || file.name);
      }
      return path.join(baseDir, torrent.name || record.name || 'torrent');
    }
    return record.name && record.name !== 'Fetching torrent details...' ? path.join(baseDir, record.name) : '';
  }

  bindTorrent(record, torrent) {
    const isCurrent = () => this.wtTorrents.get(record.id) === torrent;

    const clearMetadataTimer = () => {
      const timer = this.metadataTimers.get(record.id);
      if (timer) {
        clearTimeout(timer);
        this.metadataTimers.delete(record.id);
      }
    };

    const onMetadata = () => {
      if (!isCurrent()) return;
      if (record.status === 'completed') return;
      clearMetadataTimer();
      record.infoHash = torrent.infoHash || record.infoHash || '';
      record.name = torrent.name || record.name;
      record.totalBytes = Number(torrent.length) || record.totalBytes || 0;
      record.status = 'downloading';
      record.error = '';
      record.savePath = this.computeSavePath(record, torrent);
      record.updatedAt = Date.now();
      this.persist();
      this.emitChange();
    };

    torrent.on('metadata', onMetadata);
    torrent.on('ready', onMetadata);

    torrent.on('done', () => {
      if (!isCurrent()) return;
      clearMetadataTimer();
      record.name = torrent.name || record.name;
      record.totalBytes = Number(torrent.length) || record.totalBytes || 0;
      record.downloadedBytes = record.totalBytes || Number(torrent.downloaded) || 0;
      record.progress = 1;
      record.downloadSpeed = 0;
      record.uploadSpeed = 0;
      record.numPeers = Number(torrent.numPeers) || 0;
      record.status = 'completed';
      record.completedAt = Date.now();
      record.updatedAt = Date.now();
      record.error = '';
      record.savePath = this.computeSavePath(record, torrent);
      this.persist();
      this.emitChange();
      // Stop seeding after completion. Files stay on disk.
      this.stopTorrent(record, { destroyStore: false }).catch((err) => this.log(`Torrent stop error: ${err.message}`));
    });

    torrent.on('error', (err) => {
      if (!isCurrent()) return;
      clearMetadataTimer();
      record.status = 'error';
      record.error = (err && err.message) || 'Torrent failed.';
      record.downloadSpeed = 0;
      record.uploadSpeed = 0;
      record.numPeers = 0;
      record.updatedAt = Date.now();
      this.persist();
      this.emitChange();
      this.stopTorrent(record, { destroyStore: false }).catch((stopErr) => this.log(`Torrent stop error: ${stopErr.message}`));
    });

    const timer = setTimeout(() => {
      if (!isCurrent()) return;
      if (record.status !== 'metadata') return;
      record.status = 'error';
      record.error = 'No peers answered within 90 seconds. The torrent may have no seeders, or trackers may be blocked on this network.';
      record.downloadSpeed = 0;
      record.uploadSpeed = 0;
      record.numPeers = 0;
      record.updatedAt = Date.now();
      this.persist();
      this.emitChange();
      this.stopTorrent(record, { destroyStore: false }).catch((err) => this.log(`Torrent stop error: ${err.message}`));
    }, this.metadataTimeoutMs);
    if (timer.unref) timer.unref();
    this.metadataTimers.set(record.id, timer);
  }

  tick() {
    if (!this.wtTorrents.size) return;
    let changed = false;
    for (const [id, torrent] of this.wtTorrents) {
      const record = this.records.get(id);
      if (!record) continue;
      changed = true;
      if (torrent.ready) {
        if (record.status === 'metadata') {
          record.status = 'downloading';
          record.name = torrent.name || record.name;
          record.totalBytes = Number(torrent.length) || record.totalBytes || 0;
          record.savePath = this.computeSavePath(record, torrent);
        }
        record.name = torrent.name || record.name;
        record.totalBytes = Number(torrent.length) || record.totalBytes || 0;
        record.downloadedBytes = Math.max(Number(record.downloadedBytes) || 0, Number(torrent.downloaded) || 0);
        if (record.totalBytes > 0) record.progress = Math.max(record.progress || 0, Math.min(1, record.downloadedBytes / record.totalBytes));
        record.savePath = this.computeSavePath(record, torrent);
      }
      record.downloadSpeed = Number(torrent.downloadSpeed) || 0;
      record.uploadSpeed = Number(torrent.uploadSpeed) || 0;
      record.numPeers = Number(torrent.numPeers) || 0;
    }
    if (changed) {
      if (Date.now() - this.lastPersistAt > 3000) this.persist();
      this.emitChange();
    }
  }

  // -------------------------------------------------------------------------
  // Adding torrents
  // -------------------------------------------------------------------------
  makeRecord({ name, infoHash = null, magnet = null, sourceUrl = null, torrentData = null, saveDir = '' }) {
    const now = Date.now();
    const record = {
      id: `torrent-${crypto.randomUUID().slice(0, 8)}`,
      name: name || 'Fetching torrent details...',
      infoHash: infoHash || '',
      magnet: magnet || null,
      sourceUrl: sourceUrl || null,
      torrentData: torrentData || null,
      saveDir: saveDir || '',
      status: 'metadata',
      progress: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      downloadSpeed: 0,
      uploadSpeed: 0,
      numPeers: 0,
      savePath: '',
      error: '',
      addedAt: now,
      completedAt: null,
      updatedAt: now,
    };
    this.records.set(record.id, record);
    return record;
  }

  startAddedTorrent(record, input, options = {}) {
    const client = this.client;
    if (!client) throw new Error('The torrent engine is not running.');
    let torrent;
    try {
      torrent = client.add(input, { path: this.baseDirFor(record), destroyStoreOnDestroy: false });
    } catch (err) {
      if (options.dropRecord) {
        this.records.delete(record.id);
        if (!this.wtTorrents.size) this.destroyClient().catch(() => {});
        throw new Error(options.invalidMessage || 'That torrent could not be added.');
      }
      record.status = 'error';
      record.error = (err && err.message) || 'That torrent could not be added.';
      record.updatedAt = Date.now();
      this.persist();
      this.emitChange();
      return null;
    }
    this.wtTorrents.set(record.id, torrent);
    this.bindTorrent(record, torrent);
    this.persist();
    this.emitChange();
    return torrent;
  }

  async add(rawInput, options = {}) {
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    const parsed = parseAddInput(rawInput);
    if (parsed.infoHash) {
      const duplicate = [...this.records.values()].find((r) => r.infoHash === parsed.infoHash && r.status !== 'error');
      if (duplicate) throw new Error('This torrent is already in the list.');
    }
    const saveDir = this.resolveSaveDir(options && options.savePath);
    await this.ensureClient();
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    const record = this.makeRecord({
      name: parsed.nameGuess,
      infoHash: parsed.infoHash,
      magnet: parsed.kind === 'magnet' ? parsed.value : null,
      sourceUrl: parsed.kind === 'url' ? parsed.value : null,
      saveDir,
    });
    this.startAddedTorrent(record, parsed.value);
    return record;
  }

  async addFile(bytesLike, filename = 'upload.torrent', options = {}) {
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    let buffer;
    try { buffer = Buffer.from(bytesLike); } catch (_) { throw new Error('Could not read that .torrent file.'); }
    if (!buffer.length) throw new Error('That .torrent file is empty.');
    if (buffer.length > 5 * 1024 * 1024) throw new Error('That .torrent file is larger than 5 MB.');
    if (!looksLikeTorrentFile(buffer)) throw new Error('That file is not a valid .torrent file.');
    const base = path.basename(String(filename || 'upload.torrent')).replace(/\.torrent$/i, '') || 'torrent';
    const saveDir = this.resolveSaveDir(options && options.savePath);
    await this.ensureClient();
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    const record = this.makeRecord({ name: base, torrentData: buffer.toString('base64'), saveDir });
    this.startAddedTorrent(record, buffer, { dropRecord: true, invalidMessage: 'That file is not a valid .torrent file.' });
    return record;
  }

  // -------------------------------------------------------------------------
  // Controls
  // -------------------------------------------------------------------------
  async pause(id) {
    const record = this.records.get(id);
    if (!record) throw new Error('Torrent not found.');
    if (!ACTIVE_STATES.has(record.status)) return record;
    await this.stopTorrent(record, { destroyStore: false });
    record.status = 'paused';
    record.downloadSpeed = 0;
    record.uploadSpeed = 0;
    record.numPeers = 0;
    record.error = '';
    record.updatedAt = Date.now();
    this.persist();
    this.emitChange();
    return record;
  }

  async resume(id) {
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    const record = this.records.get(id);
    if (!record) throw new Error('Torrent not found.');
    if (record.status === 'completed' || ACTIVE_STATES.has(record.status)) return record;
    if (!record.magnet && !record.sourceUrl && !record.torrentData) {
      throw new Error('This torrent has no saved link or file to resume. Add it again.');
    }
    await this.ensureClient();
    if (this.getTorEnabled()) throw new Error(TOR_BLOCK_MESSAGE);
    const input = record.torrentData ? Buffer.from(record.torrentData, 'base64') : (record.magnet || record.sourceUrl);
    record.status = 'metadata';
    record.error = '';
    record.downloadSpeed = 0;
    record.uploadSpeed = 0;
    record.numPeers = 0;
    record.updatedAt = Date.now();
    this.startAddedTorrent(record, input);
    return record;
  }

  removePartialData(record) {
    if (!record.savePath) return;
    const root = this.baseDirFor(record);
    const target = path.resolve(record.savePath);
    if (target === root || !target.startsWith(root + path.sep)) return;
    try { fs.rmSync(target, { recursive: true, force: true }); } catch (_) { /* best effort */ }
  }

  async remove(id) {
    const record = this.records.get(id);
    if (!record) return { ok: true, keptFiles: false };
    const wasCompleted = record.status === 'completed';
    if (this.wtTorrents.has(id)) {
      // Active partial downloads are deleted. Completed files are kept.
      await this.stopTorrent(record, { destroyStore: !wasCompleted });
    } else if (!wasCompleted) {
      this.removePartialData(record);
    }
    this.records.delete(id);
    this.persist();
    this.emitChange();
    if (this.wtTorrents.size === 0) await this.destroyClient();
    return { ok: true, keptFiles: wasCompleted };
  }

  /**
   * Called when the Tor shield changes. When it turns on, every active torrent is
   * paused and the engine is shut down so no peer, tracker or DHT traffic leaks
   * outside Tor.
   */
  async handleTorEnabled(enabled) {
    if (enabled) {
      const activeRecords = [...this.wtTorrents.keys()]
        .map((id) => this.records.get(id))
        .filter((record) => record && ACTIVE_STATES.has(record.status));
      await this.destroyClient();
      for (const record of activeRecords) {
        record.status = 'paused';
        record.downloadSpeed = 0;
        record.uploadSpeed = 0;
        record.numPeers = 0;
        record.updatedAt = Date.now();
      }
      if (activeRecords.length) this.persist();
      this.emitChange();
    } else {
      this.emitChange();
    }
  }

  async shutdown() {
    this.shuttingDown = true;
    for (const [id, record] of this.records) {
      if (!ACTIVE_STATES.has(record.status)) continue;
      await this.stopTorrent(record, { destroyStore: false });
      record.status = 'paused';
      record.downloadSpeed = 0;
      record.uploadSpeed = 0;
      record.numPeers = 0;
      record.updatedAt = Date.now();
      record.id = id;
    }
    await this.destroyClient();
    this.persist();
  }
}

module.exports = {
  TorrentManager,
  TOR_BLOCK_MESSAGE,
  ACTIVE_STATES,
  looksLikeTorrentFile,
  parseMagnet,
  parseAddInput,
};
