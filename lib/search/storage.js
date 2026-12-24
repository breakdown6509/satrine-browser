'use strict';

// SQLite storage for the Satine page index.
// Uses Node's built-in node:sqlite module (synchronous API, no native npm package, no WASM file).
// One row per indexed page: the full document sits in the data column while the fields used for
// SQL lookups and health checks (host, hash, dates, category, ...) have their own columns.
// meta holds the schema version, the last save time and small one-time flags.

const fs = require('fs');
const path = require('path');

const SCHEMA_VERSION = 2;
const DB_FILE = 'index.sqlite';

function loadSqlite() {
  try {
    return require('node:sqlite');
  } catch (err) {
    const e = new Error('SQLite is not available in this Node build (node:sqlite is missing).');
    e.cause = err;
    throw e;
  }
}

function docParams(doc) {
  const data = {};
  for (const key of Object.keys(doc)) if (!key.startsWith('_')) data[key] = doc[key];
  const spam = Array.isArray(doc.spam) ? doc.spam.length : 0;
  return [
    String(doc.url),
    String(doc.title || ''),
    String(doc.host || ''),
    String(doc.contentHash || ''),
    Number(doc.crawledAt) || 0,
    Number(doc.updatedAt) || 0,
    Number(doc.publishedAt) || 0,
    Number(doc.wordCount) || 0,
    String(doc.fileType || ''),
    String(doc.category || ''),
    String(doc.lang || ''),
    spam,
    JSON.stringify(data),
  ];
}

class PageDatabase {
  constructor({ file, now = () => Date.now(), onRecover = null } = {}) {
    this.file = file || path.join('.', DB_FILE);
    this.backupFile = `${this.file}.bak`;
    this.now = now;
    this.onRecover = onRecover;
    this.db = null;
    this.backupMade = false;
    this.recoveredFromBackup = false;
    this.isNew = false; // true only when index.sqlite did not exist before open()
    this.driverMissing = false;
    this.damagedCopy = '';
    this.badRows = 0;
    this.lastError = '';
    this.openError = '';
    this.lastSavedAt = 0;
    this.schemaVersion = SCHEMA_VERSION;
    this._stmts = null;
  }

  _rawOpen(file, sqlite) {
    const DatabaseSync = (sqlite || loadSqlite()).DatabaseSync;
    const db = new DatabaseSync(file);
    try {
      const row = db.prepare('PRAGMA quick_check').get();
      const value = row ? String(Object.values(row)[0]) : '';
      if (value.toLowerCase() !== 'ok') throw new Error(`The database file is damaged (${value || 'no answer'})`);
      return db;
    } catch (err) {
      try { db.close(); } catch (_) { /* ignore */ }
      throw err;
    }
  }

  _keepDamaged(file) {
    if (!file || !fs.existsSync(file)) return '';
    const target = `${file}.corrupt-${this.now()}`;
    try { fs.copyFileSync(file, target); return target; } catch (_) { return ''; }
  }

  _initSchema(db) {
    db.exec(`
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS pages (
        url TEXT PRIMARY KEY,
        title TEXT NOT NULL DEFAULT '',
        host TEXT NOT NULL DEFAULT '',
        content_hash TEXT NOT NULL DEFAULT '',
        crawled_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0,
        published_at INTEGER NOT NULL DEFAULT 0,
        word_count INTEGER NOT NULL DEFAULT 0,
        file_type TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        lang TEXT NOT NULL DEFAULT '',
        spam_count INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pages_host ON pages(host);
      CREATE INDEX IF NOT EXISTS idx_pages_hash ON pages(content_hash);
      CREATE INDEX IF NOT EXISTS idx_pages_crawled ON pages(crawled_at);
      CREATE INDEX IF NOT EXISTS idx_pages_category ON pages(category);
    `);
    const getMeta = db.prepare('SELECT value FROM meta WHERE key = ?');
    const setMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    if (!getMeta.get('schema_version')) setMeta.run('schema_version', String(SCHEMA_VERSION));
    if (!getMeta.get('created_at')) setMeta.run('created_at', String(this.now()));
    try { this.schemaVersion = Number(getMeta.get('schema_version').value) || SCHEMA_VERSION; } catch (_) { this.schemaVersion = SCHEMA_VERSION; }
    const saved = getMeta.get('saved_at');
    this.lastSavedAt = saved ? Number(saved.value) || 0 : 0;
  }

  _prepare(db) {
    this._stmts = {
      insert: db.prepare(`INSERT INTO pages (url, title, host, content_hash, crawled_at, updated_at, published_at, word_count, file_type, category, lang, spam_count, data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(url) DO UPDATE SET title = excluded.title, host = excluded.host, content_hash = excluded.content_hash,
          crawled_at = excluded.crawled_at, updated_at = excluded.updated_at, published_at = excluded.published_at,
          word_count = excluded.word_count, file_type = excluded.file_type, category = excluded.category,
          lang = excluded.lang, spam_count = excluded.spam_count, data = excluded.data`),
      remove: db.prepare('DELETE FROM pages WHERE url = ?'),
      clear: db.prepare('DELETE FROM pages'),
      count: db.prepare('SELECT COUNT(*) AS n FROM pages'),
      docs: db.prepare('SELECT data FROM pages ORDER BY crawled_at DESC'),
      totals: db.prepare('SELECT COUNT(*) AS pages, COALESCE(SUM(LENGTH(data)), 0) AS data_bytes FROM pages'),
      saved: db.prepare("INSERT INTO meta (key, value) VALUES ('saved_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"),
      metaGet: db.prepare('SELECT value FROM meta WHERE key = ?'),
      metaSet: db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    };
  }

  /**
   * Open (or create) the database. Recovers from index.sqlite.bak when the main file is damaged.
   * The SQLite driver is loaded before any file is touched, so a build without node:sqlite never
   * copies or removes a valid index.sqlite.
   */
  open() {
    if (this.db) return true;
    let sqlite;
    try {
      sqlite = loadSqlite();
    } catch (err) {
      this.driverMissing = true;
      this.openError = err && err.message ? err.message : String(err);
      return false;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const existedBefore = fs.existsSync(this.file);
    this.isNew = !existedBefore;
    let db = null;
    let initialError = '';
    let kept = '';
    if (existedBefore) {
      try {
        db = this._rawOpen(this.file, sqlite);
      } catch (err) {
        initialError = err && err.message ? err.message : String(err);
        db = null;
        kept = this._keepDamaged(this.file);
        this.damagedCopy = kept;
      }
    }
    if (!db && fs.existsSync(this.backupFile)) {
      const temp = `${this.file}.restore-${process.pid}`;
      try {
        fs.copyFileSync(this.backupFile, temp);
        const test = this._rawOpen(temp, sqlite);
        try { test.close(); } catch (_) { /* ignore */ }
        fs.copyFileSync(temp, this.file);
        try { fs.unlinkSync(temp); } catch (_) { /* ignore */ }
        db = this._rawOpen(this.file, sqlite);
        this.recoveredFromBackup = true;
        this.openError = initialError;
        if (typeof this.onRecover === 'function') this.onRecover('The index database was damaged. Satine restored it from the backup copy (index.sqlite.bak).');
      } catch (err) {
        try { if (fs.existsSync(temp)) fs.unlinkSync(temp); } catch (_) { /* ignore */ }
        kept = this._keepDamaged(this.backupFile) || kept;
        const backupError = err && err.message ? err.message : String(err);
        this.openError = `${initialError || 'open failed'}${backupError ? `; backup copy could not be used (${backupError})` : ''}`;
        db = null;
      }
    }
    if (!db) {
      try {
        if (fs.existsSync(this.file)) {
          if (!kept) kept = this._keepDamaged(this.file);
          if (!kept) throw new Error('the damaged database file could not be copied, so it was left in place');
          fs.unlinkSync(this.file);
        }
        db = new sqlite.DatabaseSync(this.file); // fresh database
        this.openError = initialError;
        this.damagedCopy = kept;
      } catch (err) {
        this.openError = initialError || (err && err.message ? err.message : String(err));
        if (kept) this.openError += `; kept as ${path.basename(kept)}`;
        return false;
      }
    }
    try {
      this._initSchema(db);
      this._prepare(db);
    } catch (err) {
      this.openError = err && err.message ? err.message : String(err);
      try { db.close(); } catch (_) { /* ignore */ }
      this._stmts = null;
      return false;
    }
    this.db = db;
    this.lastError = '';
    return true;
  }

  count() {
    if (!this.db) return 0;
    try { return Number(this._stmts.count.get().n) || 0; } catch (_) { return 0; }
  }

  /** Small named value in the meta table (schema version, saved time, legacy import flag). */
  getMeta(key) {
    if (!this.db) return null;
    try {
      const row = this._stmts.metaGet.get(String(key));
      return row ? String(row.value) : null;
    } catch (_) { return null; }
  }

  setMeta(key, value) {
    if (!this.db) return false;
    try { this._stmts.metaSet.run(String(key), String(value)); return true; } catch (_) { return false; }
  }

  /** Read every stored page. Rows whose JSON cannot be read are counted in badRows and skipped. */
  loadAll() {
    this.badRows = 0;
    if (!this.db) return [];
    let rows = [];
    try { rows = this._stmts.docs.all(); } catch (err) { this.lastError = err && err.message ? err.message : String(err); return []; }
    const out = [];
    for (const row of rows) {
      try {
        const doc = JSON.parse(row.data);
        if (doc && typeof doc.url === 'string' && doc.url) out.push(doc); else this.badRows += 1;
      } catch (_) { this.badRows += 1; }
    }
    return out;
  }

  /** Copy the database to index.sqlite.bak before the first change of a filled database in this session. */
  _beforeWrite() {
    if (this.backupMade || !this.db) return;
    try {
      if (fs.existsSync(this.file) && this.count() > 0) {
        fs.copyFileSync(this.file, this.backupFile);
        this.backupMade = true;
      }
    } catch (_) { /* the next write tries again */ }
  }

  _touch() {
    this.lastSavedAt = this.now();
    try { this._stmts.saved.run(String(this.lastSavedAt)); } catch (_) { /* best effort */ }
  }

  upsert(doc) {
    if (!this.db) { this.lastError = 'The index database is not open.'; return false; }
    try {
      this._beforeWrite();
      this._stmts.insert.run(...docParams(doc));
      this._touch();
      this.lastError = '';
      return true;
    } catch (err) { this.lastError = err && err.message ? err.message : String(err); return false; }
  }

  remove(url) {
    if (!this.db) return false;
    try {
      this._beforeWrite();
      this._stmts.remove.run(String(url));
      this._touch();
      this.lastError = '';
      return true;
    } catch (err) { this.lastError = err && err.message ? err.message : String(err); return false; }
  }

  clear() {
    if (!this.db) return false;
    try {
      this._beforeWrite();
      this._stmts.clear.run();
      this._touch();
      this.lastError = '';
      return true;
    } catch (err) { this.lastError = err && err.message ? err.message : String(err); return false; }
  }

  /** Write many pages in one transaction (used for the pages.json to SQLite import). */
  importDocs(docs) {
    if (!this.db || !Array.isArray(docs) || !docs.length) return 0;
    let n = 0;
    try {
      this._beforeWrite();
      this.db.exec('BEGIN IMMEDIATE');
      for (const doc of docs) { this._stmts.insert.run(...docParams(doc)); n += 1; }
      this._touch();
      this.db.exec('COMMIT');
      this.lastError = '';
      return n;
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch (_) { /* ignore */ }
      this.lastError = err && err.message ? err.message : String(err);
      return 0;
    }
  }

  /** SQLite integrity check. deep = full PRAGMA integrity_check; false = fast PRAGMA quick_check. */
  integrity(deep = true) {
    const mode = deep ? 'integrity_check' : 'quick_check';
    if (!this.db) return { ok: false, detail: this.openError || 'The database is not open.', ms: 0, mode };
    const started = Date.now();
    try {
      const rows = this.db.prepare(`PRAGMA ${mode}`).all();
      const values = rows.map((row) => String(Object.values(row)[0]));
      const ok = values.length === 1 && values[0].toLowerCase() === 'ok';
      return { ok, detail: ok ? 'ok' : values.slice(0, 3).join('; '), ms: Math.max(0, Date.now() - started), mode };
    } catch (err) {
      return { ok: false, detail: err && err.message ? err.message : String(err), ms: Math.max(0, Date.now() - started), mode };
    }
  }

  fileSize() {
    try { return fs.existsSync(this.file) ? fs.statSync(this.file).size : 0; } catch (_) { return 0; }
  }

  backupSize() {
    try { return fs.existsSync(this.backupFile) ? fs.statSync(this.backupFile).size : 0; } catch (_) { return 0; }
  }

  stats() {
    let pages = 0;
    let dataBytes = 0;
    if (this.db) {
      try { const row = this._stmts.totals.get(); pages = Number(row.pages) || 0; dataBytes = Number(row.data_bytes) || 0; } catch (_) { /* ignore */ }
    }
    const backupBytes = this.backupSize();
    return {
      file: path.basename(this.file), bytes: this.fileSize(), backupExists: backupBytes > 0, backupBytes,
      pages, dataBytes, schemaVersion: this.schemaVersion, lastSavedAt: this.lastSavedAt,
    };
  }

  close() {
    try { if (this.db) this.db.close(); } catch (_) { /* ignore */ }
    this.db = null;
    this._stmts = null;
  }
}

module.exports = { PageDatabase, SCHEMA_VERSION, DB_FILE };
