'use strict';

/*
 * Shared (browser + Node) helpers for Satrine Vault: categories, weak/reused password checks,
 * search and password file export/import (JSON and CSV). No Electron dependency.
 */
(function initVaultTools(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SatrineVaultTools = api;
})(typeof window !== 'undefined' ? window : null, () => {
  const CATEGORIES = ['General', 'Email', 'Banking', 'Shopping', 'Social Media', 'Work', 'Utilities', 'Government', 'Healthcare', 'Entertainment', 'Other'];
  const CATEGORY_ALIASES = { social: 'Social Media', health: 'Healthcare', medical: 'Healthcare' };

  const CATEGORY_RULES = [
    ['Email', /(gmail|googlemail|outlook|hotmail|live\.com|yahoo|proton|icloud|aol|zoho|fastmail|mail\.)/i],
    ['Banking', /(bank|chase|wellsfargo|citi|capitalone|paypal|venmo|wise|revolut|americanexpress|amex|discover|fidelity|schwab|vanguard|coinbase|binance|kraken)/i],
    ['Shopping', /(amazon|ebay|walmart|target|etsy|shop|store|bestbuy|costco|aliexpress|temu|shein|nike|adidas)/i],
    ['Social Media', /(facebook|instagram|twitter|x\.com|reddit|tiktok|snapchat|discord|pinterest|linkedin|mastodon|threads)/i],
    ['Work', /(slack|teams|zoom|github|gitlab|atlassian|jira|notion|asana|trello|office|sharepoint|workday)/i],
    ['Utilities', /(utility|power|electric|water|gas|internet|comcast|xfinity|verizon|att\.com|spectrum|t-mobile|wifi|broadband)/i],
    ['Government', /(\.gov$|irs|dmv|usps|ssa\.gov|medicare|tax)/i],
    ['Healthcare', /(health|medical|hospital|pharmacy|doctor|dental|cvs|walgreens|mychart|insurance)/i],
    ['Entertainment', /(netflix|hulu|disney|spotify|youtube|twitch|steam|epicgames|playstation|xbox|hbo|primevideo|audible)/i],
  ];

  const COMMON_PASSWORDS = new Set([
    'password', 'password1', 'password123', 'passw0rd', '123456', '1234567', '12345678', '123456789',
    '1234567890', '111111', '000000', 'abc123', 'qwerty', 'qwerty123', 'letmein', 'welcome',
    'welcome1', 'admin', 'administrator', 'iloveyou', 'monkey', 'dragon', 'sunshine', 'princess',
    'football', 'baseball', 'login', 'master', 'shadow', 'superman', 'trustno1', 'starwars',
    'satrine', 'satrine1', 'changeme', 'secret', 'test1234', 'asdfghjk', 'zxcvbnm', 'qazwsx',
  ]);

  function normalizeCategory(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return 'General';
    const lower = raw.toLowerCase();
    const found = CATEGORIES.find((item) => item.toLowerCase() === lower);
    if (found) return found;
    return CATEGORY_ALIASES[lower] || 'General';
  }

  function suggestCategory(host, site) {
    const text = `${String(host || '')} ${String(site || '')}`.trim();
    if (!text) return 'General';
    for (const [category, pattern] of CATEGORY_RULES) {
      if (pattern.test(text)) return category;
    }
    return 'General';
  }

  function passwordStrength(password) {
    const value = String(password == null ? '' : password);
    const reasons = [];
    const lower = value.toLowerCase();
    if (value.length < 8) reasons.push('It is shorter than 8 characters.');
    else if (value.length < 12) reasons.push('It is shorter than 12 characters.');
    if (COMMON_PASSWORDS.has(lower) || COMMON_PASSWORDS.has(lower.replace(/[!@#$%^&*._-]+$/g, ''))) {
      reasons.push('It is a common password that attackers try first.');
    }
    if (value && new Set(value).size <= 2) reasons.push('It uses only one or two different characters.');
    if (/^(?:0123456789|1234567890|abcdefghijklmnopqrstuvwxyz|qwertyuiop|asdfghjkl)/i.test(value)) {
      reasons.push('It follows an easy-to-guess pattern.');
    }
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(value)).length;
    if (value.length >= 16 && classes >= 3) reasons.push('...');
    const weak = value.length < 12 || reasons.some((reason) => reason !== 'It is shorter than 12 characters.' && reason !== '...');
    const cleanReasons = reasons.filter((reason) => reason !== '...');
    let score = 0;
    if (value.length >= 8) score += 1;
    if (value.length >= 12) score += 1;
    if (value.length >= 16) score += 1;
    if (classes >= 3) score += 1;
    if (!weak) score = Math.max(score, 3);
    let label = 'Very weak';
    if (score >= 4 && !weak) label = 'Strong';
    else if (score >= 3 && !weak) label = 'Good';
    else if (score >= 2) label = 'Fair';
    else if (score >= 1) label = 'Weak';
    return { weak, score: Math.min(4, score), label, reasons: cleanReasons };
  }

  /** Return warning metadata keyed by entry id. Passwords are compared in memory and never returned. */
  function auditEntries(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const byPassword = new Map();
    for (const entry of list) {
      const pw = String(entry && entry.password != null ? entry.password : '');
      if (!pw) continue;
      if (!byPassword.has(pw)) byPassword.set(pw, []);
      byPassword.get(pw).push(entry.id);
    }
    const map = new Map();
    let weakCount = 0;
    let reusedPasswords = 0;
    let reusedEntries = 0;
    for (const entry of list) {
      const pw = String(entry && entry.password != null ? entry.password : '');
      const strength = passwordStrength(pw);
      const shared = pw ? (byPassword.get(pw) || []) : [];
      const duplicate = shared.length > 1;
      if (strength.weak) weakCount += 1;
      if (duplicate) { reusedEntries += 1; }
      map.set(entry.id, {
        weak: strength.weak,
        strengthLabel: strength.label,
        reasons: strength.reasons,
        duplicate,
        reuseCount: shared.length,
        category: normalizeCategory(entry.category),
      });
    }
    for (const ids of byPassword.values()) {
      if (ids.length > 1) reusedPasswords += 1;
    }
    return {
      byId: map,
      summary: {
        total: list.length,
        weak: weakCount,
        reusedEntries,
        reusedPasswords,
      },
    };
  }

  /** Reuse check for one password typed in the Add/Edit login form. The edited entry itself is skipped. */
  function reuseInfo(entries, password, excludeId = null) {
    const value = String(password == null ? '' : password);
    if (!value) return { reused: false, others: 0 };
    const list = Array.isArray(entries) ? entries : [];
    const others = list.filter((entry) => entry && entry.id !== excludeId && String(entry.password != null ? entry.password : '') === value).length;
    return { reused: others > 0, others };
  }

  function matchesSearch(entry, query) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return true;
    return [entry.site, entry.host, entry.username, entry.category]
      .some((value) => String(value || '').toLowerCase().includes(q));
  }

  function csvEscape(value) {
    let text = String(value == null ? '' : value);
    // Stop spreadsheet formula injection in text columns.
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function csvQuote(value) {
    const text = String(value == null ? '' : value);
    if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function exportEntries(entries, format = 'json') {
    const list = Array.isArray(entries) ? entries : [];
    const clean = list.map((entry) => ({
      site: String(entry.site || entry.host || ''),
      host: String(entry.host || ''),
      username: String(entry.username || ''),
      password: String(entry.password || ''),
      category: normalizeCategory(entry.category),
    }));
    if (String(format).toLowerCase() === 'csv') {
      const header = 'name,url,username,password,category';
      // Passwords are quoted but never prefixed, so an export and import keeps every password exact.
      const rows = clean.map((entry) => [csvEscape(entry.site), csvEscape(`https://${entry.host}`), csvEscape(entry.username), csvQuote(entry.password), csvEscape(entry.category)].join(','));
      return `${header}\r\n${rows.join('\r\n')}\r\n`;
    }
    return JSON.stringify({ format: 'satrine-vault', version: 1, exportedAt: new Date().toISOString(), entries: clean }, null, 2);
  }

  function parseCsvLine(line) {
    const fields = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') { current += '"'; i += 1; } else inQuotes = false;
        } else current += ch;
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        fields.push(current); current = '';
      } else {
        current += ch;
      }
    }
    fields.push(current);
    return fields;
  }

  // Split CSV text into records. A newline inside a quoted field (a password with a line break)
  // stays in that field instead of starting a new row.
  function splitCsvRecords(text) {
    const records = [];
    let current = '';
    let inQuotes = false;
    const source = String(text || '');
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '"') {
        if (inQuotes && source[i + 1] === '"') { current += '""'; i += 1; }
        else { inQuotes = !inQuotes; current += ch; }
      } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
        if (ch === '\r' && source[i + 1] === '\n') i += 1;
        if (current.trim()) records.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    if (current.trim()) records.push(current);
    return records;
  }

  function looseHost(input) {
    let value = String(input || '').trim().toLowerCase();
    if (!value) return '';
    if (value.includes('://')) { try { value = new URL(value).hostname; } catch (_) { return ''; } }
    value = value.replace(/\.$/, '').replace(/^www\./, '');
    if (!value || value.length > 253 || !/^[a-z0-9.-]+$/.test(value) || !value.includes('.')) return '';
    return value;
  }

  function normalizeImportRows(rows, skippedStart = 0) {
    let skipped = skippedStart;
    const out = [];
    const seen = new Set();
    for (const row of rows) {
      if (!row || typeof row !== 'object') { skipped += 1; continue; }
      const host = looseHost(row.host || row.url || row.website || row.origin || '');
      const username = String(row.username || row.user || row.login || row.email || '').trim().slice(0, 300);
      const password = String(row.password || row.pass || '');
      if (!host || !password || password.length > 1000) { skipped += 1; continue; }
      const key = `${host}|${username}|${password}`;
      if (seen.has(key)) { skipped += 1; continue; }
      seen.add(key);
      out.push({
        site: String(row.site || row.name || row.title || host).trim().slice(0, 150) || host,
        host,
        username,
        password,
        category: normalizeCategory(row.category),
      });
    }
    return { entries: out, skipped };
  }

  /** Parse a Satrine JSON export, a generic JSON list, or a Chrome/generic CSV file. */
  function parseImport(text, { maxEntries = 5000 } = {}) {
    const raw = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
    if (!raw) return { ok: false, error: 'That file is empty.', entries: [], skipped: 0, format: '' };
    if (raw.length > 5 * 1024 * 1024) return { ok: false, error: 'That password file is too large. Use a file up to 5 MB.', entries: [], skipped: 0, format: '' };
    let rows = null;
    let format = '';
    let skipped = 0;
    if (raw.startsWith('{') || raw.startsWith('[')) {
      try {
        const data = JSON.parse(raw);
        rows = Array.isArray(data) ? data : (data && Array.isArray(data.entries) ? data.entries : null);
        format = 'json';
      } catch (_) {
        return { ok: false, error: 'That JSON file could not be read. It may be damaged.', entries: [], skipped: 0, format: 'json' };
      }
    } else {
      const lines = splitCsvRecords(raw);
      if (lines.length < 2) return { ok: false, error: 'That CSV file has no password rows.', entries: [], skipped: 0, format: 'csv' };
      const header = parseCsvLine(lines[0]).map((cell) => cell.trim().toLowerCase());
      const find = (...names) => header.findIndex((h) => names.includes(h));
      const idx = {
        url: find('url', 'website', 'host', 'origin', 'login_url'),
        username: find('username', 'user', 'login', 'email', 'login_username'),
        password: find('password', 'pass'),
        name: find('name', 'site', 'title'),
        category: find('category', 'folder', 'group'),
      };
      if (idx.password < 0 || (idx.url < 0 && find('host') < 0)) {
        return { ok: false, error: 'That CSV file needs url and password columns. Satrine, Chrome and Edge exports work.', entries: [], skipped: 0, format: 'csv' };
      }
      rows = [];
      for (let i = 1; i < lines.length; i += 1) {
        const cells = parseCsvLine(lines[i]);
        rows.push({
          url: idx.url >= 0 ? cells[idx.url] : '',
          username: idx.username >= 0 ? cells[idx.username] : '',
          password: idx.password >= 0 ? cells[idx.password] : '',
          name: idx.name >= 0 ? cells[idx.name] : '',
          category: idx.category >= 0 ? cells[idx.category] : '',
        });
      }
      format = 'csv';
    }
    if (!Array.isArray(rows)) return { ok: false, error: 'No password entries were found in that file.', entries: [], skipped: 0, format };
    if (rows.length > maxEntries) skipped += rows.length - maxEntries;
    const parsed = normalizeImportRows(rows.slice(0, maxEntries), skipped);
    if (!parsed.entries.length) return { ok: false, error: 'No usable logins were found. Each row needs a website address and a password.', entries: [], skipped: parsed.skipped, format };
    return { ok: true, entries: parsed.entries, skipped: parsed.skipped, format };
  }

  return {
    CATEGORIES,
    normalizeCategory,
    suggestCategory,
    passwordStrength,
    auditEntries,
    reuseInfo,
    matchesSearch,
    exportEntries,
    parseImport,
  };
});
