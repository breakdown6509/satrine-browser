'use strict';

// Pure builder for the Satine index health panel.
// No disk, database or crawler access: the engine collects the numbers and this file turns them
// into checks, plain-word details and one overall status. This keeps the status rules testable
// without a crawl or a database file.

// Content notes: they show a "Check" badge on their row but do not change the headline.
const ADVISORY_CHECKS = new Set(['spam', 'due']);

function fmtBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1048576).toFixed(2)} MB`;
}

/**
 * Build the health report from plain values.
 * Status: empty (no pages), unhealthy (a failed check), attention (recovery note or unreadable
 * rows), otherwise healthy. Spam signals and pages due for a recrawl are advisory notes.
 */
function buildHealth(input = {}) {
  const i = input;
  const dbOpen = Boolean(i.dbOpen);
  const integrity = i.integrity || { ok: false, detail: 'Not checked', ms: 0, mode: 'integrity_check' };
  const stats = i.stats || {};
  const pages = Number(i.pages) || 0;
  const due = Number(i.due) || 0;
  const spamFlagged = Number(i.spamFlagged) || 0;
  const badRows = Number(i.badRows) || 0;
  const queue = Number(i.queue) || 0;
  const seenCount = Number(i.seenCount) || 0;
  const checks = [];
  const add = (id, label, status, detail) => checks.push({ id, label, status, detail });

  if (dbOpen) {
    add('database', 'Database file', 'ok', `SQLite database ${stats.file} (${fmtBytes(stats.bytes)}, schema v${stats.schemaVersion})${i.migratedFromJson ? '; imported from the old pages.json file' : ''}`);
    add('integrity', 'Database integrity', integrity.ok ? 'ok' : 'bad', integrity.ok
      ? `${integrity.mode === 'integrity_check' ? 'PRAGMA integrity_check' : 'PRAGMA quick_check'}: ok (${integrity.ms} ms)`
      : `The database integrity check failed: ${integrity.detail}`);
  } else {
    add('database', 'Database file', 'bad', `The index database could not be opened: ${i.openError || 'unknown error'}`);
    add('integrity', 'Database integrity', 'bad', 'Skipped because the database is not open.');
  }

  if (pages > 0) add('pages', 'Indexed pages', 'ok', `${pages} page(s) in the database (${fmtBytes(stats.dataBytes)} of page data); ${seenCount} address(es) discovered and ${queue} in the crawl queue`);
  else add('pages', 'Indexed pages', 'warn', 'The index is empty. Add a website and start a crawl.');
  if (badRows > 0) add('rows', 'Stored rows', 'warn', `${badRows} stored row(s) could not be read and were skipped while loading`);
  else add('rows', 'Stored rows', 'ok', 'All stored rows loaded without errors');
  add('terms', 'Search terms', 'ok', `${Number(i.terms) || 0} term(s) and ${Number(i.postings) || 0} word position(s) in the inverted index`);
  add('vocabulary', 'Vocabulary', 'ok', `${Number(i.vocabulary) || 0} word(s) in the vocabulary`);
  add('synonyms', 'Synonym groups', 'ok', `${Number(i.synonymGroups) || 0} group(s) with ${Number(i.synonymWords) || 0} words (for example car \u2192 automobile)`);
  add('spam', 'Spam signals', spamFlagged ? 'warn' : 'ok', spamFlagged ? `${spamFlagged} page(s) carry spam signals and rank lower` : 'No page carries spam signals');
  if (pages === 0) add('due', 'Pages due for a fresh crawl', 'ok', 'Nothing to recrawl while the index is empty');
  else add('due', 'Pages due for a fresh crawl', due ? 'warn' : 'ok', due ? `${due} page(s) are older than their recrawl interval (default check every ${Number(i.recrawlIntervalMinutes) || 30} minutes)` : 'No indexed page is due for a recrawl');
  if (stats.backupExists) add('backup', 'Backup copy', 'ok', `index.sqlite.bak exists (${fmtBytes(stats.backupBytes)}); Satine writes it before it changes a filled index`);
  else add('backup', 'Backup copy', 'ok', 'No backup copy yet. Satine writes index.sqlite.bak before the next change to a filled index');
  if (!dbOpen) add('recovery', 'Recovery', 'bad', `The database could not be opened${i.openError ? `: ${i.openError}` : ''}. A damaged file, if any, is kept as a .corrupt copy.`);
  else if (i.recoveredFromBackup) add('recovery', 'Recovery', 'warn', i.recoveryNote || 'The database was damaged on the last start. Satine restored the backup copy (index.sqlite.bak).');
  else if (i.openError) add('recovery', 'Recovery', 'warn', `A damaged database file was kept as a .corrupt copy: ${i.openError}`);
  else add('recovery', 'Recovery', 'ok', 'No recovery was needed');
  add('crawler', 'Crawler', 'ok', i.running ? `Crawler is running with ${queue} address(es) left in the queue` : `Crawler is idle; ${queue} address(es) in the queue`);

  const hasBad = checks.some((c) => c.status === 'bad');
  const hasWarn = checks.some((c) => c.status === 'warn' && !ADVISORY_CHECKS.has(c.id) && !(c.id === 'pages' && pages === 0));
  let status = 'healthy';
  let label = 'Healthy';
  if (hasBad) { status = 'unhealthy'; label = 'Problem found'; }
  else if (pages === 0) { status = 'empty'; label = 'Empty index'; }
  else if (hasWarn) { status = 'attention'; label = 'Needs attention'; }

  return {
    ok: !hasBad,
    status,
    label,
    checks,
    database: {
      engine: 'sqlite',
      file: stats.file || 'index.sqlite',
      bytes: Number(stats.bytes) || 0,
      schemaVersion: stats.schemaVersion,
      integrity: integrity.ok ? 'ok' : integrity.detail,
      integrityMode: integrity.mode,
      lastSavedAt: Number(stats.lastSavedAt) || 0,
      backupExists: Boolean(stats.backupExists),
      backupBytes: Number(stats.backupBytes) || 0,
      migratedFromJson: Boolean(i.migratedFromJson),
      recoveredFromBackup: Boolean(i.recoveredFromBackup),
    },
    counts: {
      pages,
      terms: Number(i.terms) || 0,
      postings: Number(i.postings) || 0,
      vocabulary: Number(i.vocabulary) || 0,
      synonymGroups: Number(i.synonymGroups) || 0,
      synonymWords: Number(i.synonymWords) || 0,
      spamFlagged,
      adults: Number(i.adults) || 0,
      due,
    },
    generatedAt: i.now,
    tookMs: 0,
  };
}

module.exports = { buildHealth, fmtBytes, ADVISORY_CHECKS };
