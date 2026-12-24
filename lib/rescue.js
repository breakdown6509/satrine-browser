'use strict';

const fs = require('fs');
const path = require('path');

/*
 * Satrine Rescue helpers: setting-change undo history, plain-language error explanations,
 * cookie grouping and safe session-tab cleanup. No Electron dependency.
 */

const ERROR_EXPLANATIONS = {
  '-105': { title: 'The website address could not be found', plain: 'Satrine could not find a website with that name. The address may be misspelled, or the website may be offline.', steps: ['Check the address for spelling mistakes.', 'Make sure you are connected to the internet.', 'Try again in a few minutes or search for the company name.', 'If the Tor shield is on, try turning it off for this site only if you trust it.'] },
  '-106': { title: 'No internet connection', plain: 'This computer is not connected to the internet, or the network is turned off.', steps: ['Check that Wi-Fi or the network cable is connected.', 'Open another website you know works.', 'If Tor or Free VPN is starting, wait until it says On or Connected and try again.'] },
  '-102': { title: 'The website refused the connection', plain: 'The website is reachable, but it did not accept the connection request.', steps: ['Wait a moment and reload the page.', 'Check that the address starts with https://.', 'The website may be down for maintenance.'] },
  '-7': { title: 'The website took too long to answer', plain: 'The website did not answer in time. The connection may be slow, or the website may be busy.', steps: ['Reload the page.', 'Check your internet connection.', 'If the Tor shield is on, the site may be blocking Tor. You can turn Tor off in the toolbar for this site if you trust it.'] },
  '-118': { title: 'The connection timed out', plain: 'Satrine waited for the website, but it did not answer.', steps: ['Reload the page.', 'Check your internet connection.', 'Turn off the Tor shield for this site if the site does not allow Tor.'] },
  '-101': { title: 'The connection was interrupted', plain: 'The connection to the website closed before the page finished loading.', steps: ['Reload the page.', 'Try again in a moment.'] },
  '-109': { title: 'The website address cannot be reached', plain: 'The address exists, but the network could not reach it.', steps: ['Check your internet connection.', 'Check the address for mistakes.', 'Try again later.'] },
  '-111': { title: 'The private route could not connect', plain: 'Tor or Free VPN could not open a secure route to this website.', steps: ['Wait until the Tor shield says On or Free VPN says Connected.', 'Click Retry on the Tor or VPN status if it shows an error.', 'Open Satrine Rescue to check the route, or turn off the shield for this site if you trust it.'] },
  '-130': { title: 'The privacy connection is not ready', plain: 'Satrine is holding the page because Tor or Free VPN is not connected yet.', steps: ['Wait until the Tor shield says On or the Free VPN says Connected.', 'If the status shows an error, click Retry.', 'You can turn Tor and Free VPN off in the toolbar or Settings to use a direct connection.'] },
  '-200': { title: 'The website security certificate is not trusted', plain: 'The website could not prove that it is really the site you asked for. This can happen when the computer clock is wrong or when someone is intercepting the connection.', steps: ['Check that the date and time on this computer are correct.', 'Do not enter passwords or payment details on this page.', 'Go back to safety and try again later, or contact the company through a known address.'] },
  '-201': { title: 'The website security certificate does not match', plain: 'The website gave a security certificate for a different address. This can be a sign of an unsafe connection.', steps: ['Go back to safety. Do not enter personal details on this page.', 'Check the website address for spelling mistakes.', 'Try again later.'] },
  '-501': { title: 'The page was not found', plain: 'The website answered, but this page does not exist.', steps: ['Check the address for spelling mistakes.', 'Go to the website home page and look for the page there.'] },
  '-6': { title: 'The file could not be found', plain: 'The file or page is missing.', steps: ['Check that the file still exists.', 'Go back and choose it again.'] },
  'renderer-gone': { title: 'The page stopped working', plain: 'The part of Satrine that shows the page stopped. The rest of the browser is usually fine.', steps: ['Reload the page.', 'If the page still fails, close the tab and open it again.', 'Open Satrine Rescue and try restoring your tabs.'] },
};

function explainError(error) {
  if (!error) return null;
  const code = String(error.code == null ? '' : error.code);
  const known = Object.prototype.hasOwnProperty.call(ERROR_EXPLANATIONS, code) ? ERROR_EXPLANATIONS[code] : null;
  const description = String(error.description || 'The page could not be loaded.');
  if (known) return { code, ...known };
  const lower = description.toLowerCase();
  if (/timed? out/.test(lower)) return { code, ...ERROR_EXPLANATIONS['-7'] };
  if (/refused/.test(lower)) return { code, ...ERROR_EXPLANATIONS['-102'] };
  if (/name not resolved|not known|find/.test(lower)) return { code, ...ERROR_EXPLANATIONS['-105'] };
  if (/internet|disconnect|offline/.test(lower)) return { code, ...ERROR_EXPLANATIONS['-106'] };
  if (/cert/.test(lower)) return { code, ...ERROR_EXPLANATIONS['-200'] };
  return {
    code,
    title: 'This page could not be loaded',
    plain: `Satrine could not load this page (${description}). This is usually a temporary network or website problem.`,
    steps: ['Click Reload to try again.', 'Check your internet connection.', 'Wait until Tor or Free VPN says it is connected, then try again.', 'Open Satrine Rescue if the problem continues.'],
  };
}

function commonErrorExplanations() {
  return ['-105', '-106', '-7', '-111', '-130', '-200', '-501'].map((code) => ({ code, ...ERROR_EXPLANATIONS[code] }));
}

/** Persistent undo stack for supported settings. */
class SettingHistory {
  constructor({ file = '', limit = 25, log = () => {} } = {}) {
    this.file = file;
    this.limit = limit;
    this.log = log;
    this.stack = [];
    this.load();
  }

  load() {
    this.stack = [];
    if (!this.file) return;
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.stack) ? raw.stack : []);
      this.stack = list.filter((item) => item && typeof item.key === 'string' && item.key).slice(-this.limit);
    } catch (err) {
      this.log(`setting history load error: ${err.message}`);
      this.stack = [];
    }
  }

  persist() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, stack: this.stack }, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log(`setting history save error: ${err.message}`);
    }
  }

  record(key, label, previous, next) {
    if (!key) return;
    if (JSON.stringify(previous) === JSON.stringify(next)) return;
    const last = this.stack[this.stack.length - 1];
    // Keep the oldest value when the same setting changes repeatedly in a row.
    if (!last || last.key !== key) {
      this.stack.push({ key: String(key), label: String(label || key), previous, next, at: Date.now() });
    } else {
      last.next = next;
      last.at = Date.now();
    }
    if (this.stack.length > this.limit) this.stack = this.stack.slice(-this.limit);
    this.persist();
  }

  peek() {
    if (!this.stack.length) return null;
    const last = this.stack[this.stack.length - 1];
    return { key: last.key, label: last.label, previous: last.previous, next: last.next, remaining: this.stack.length };
  }

  undo() {
    const last = this.stack.pop();
    if (!last) return null;
    this.persist();
    return { key: last.key, label: last.label, value: last.previous };
  }

  clear() {
    this.stack = [];
    this.persist();
  }
}

/** Persistent undo stack for reversible actions other than settings (bookmarks, history, favorites). */
class UndoHistory {
  constructor({ file = '', limit = 20, log = () => {} } = {}) {
    this.file = file;
    this.limit = limit;
    this.log = log;
    this.stack = [];
    this.load();
  }

  load() {
    this.stack = [];
    if (!this.file) return;
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.stack) ? raw.stack : []);
      this.stack = list.filter((item) => item && typeof item.type === 'string' && item.type).slice(-this.limit);
    } catch (err) {
      this.log(`undo history load error: ${err.message}`);
      this.stack = [];
    }
  }

  persist() {
    if (!this.file) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, stack: this.stack }, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, this.file);
    } catch (err) {
      this.log(`undo history save error: ${err.message}`);
    }
  }

  push(entry) {
    if (!entry || !entry.type) return null;
    const item = { ...entry, at: Number(entry.at) || Date.now() };
    this.stack.push(item);
    if (this.stack.length > this.limit) this.stack = this.stack.slice(-this.limit);
    this.persist();
    return item;
  }

  peek() {
    if (!this.stack.length) return null;
    const last = this.stack[this.stack.length - 1];
    return { type: last.type, label: last.label || '', at: last.at || 0, remaining: this.stack.length };
  }

  pop() {
    const last = this.stack.pop();
    if (!last) return null;
    this.persist();
    return last;
  }

  clear() {
    this.stack = [];
    this.persist();
  }
}

function normalizeCookieDomain(domain) {
  return String(domain || '').trim().toLowerCase().replace(/^\./, '').replace(/^www\./, '');
}

/** Group cookies by display domain without exposing cookie values. */
function groupCookies(cookies, trustedSites = []) {
  const groups = new Map();
  const trusted = new Set((trustedSites || []).map(normalizeCookieDomain).filter(Boolean));
  for (const cookie of Array.isArray(cookies) ? cookies : []) {
    if (!cookie || !cookie.domain) continue;
    const domain = normalizeCookieDomain(cookie.domain);
    if (!domain) continue;
    if (!groups.has(domain)) {
      groups.set(domain, {
        domain,
        count: 0,
        sessionCount: 0,
        persistentCount: 0,
        names: [],
        trusted: trusted.has(domain),
        latestExpiry: 0,
      });
    }
    const group = groups.get(domain);
    group.count += 1;
    if (cookie.session) group.sessionCount += 1;
    else group.persistentCount += 1;
    if (cookie.name && group.names.length < 4) group.names.push(String(cookie.name).slice(0, 60));
    const exp = Number(cookie.expirationDate) || 0;
    if (exp > group.latestExpiry) group.latestExpiry = exp;
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}

/**
 * When Remember Me is off, remove only session cookies (no expiry date) from untrusted sites.
 * Persistent cookies and trusted website cookies are kept. Returns what was removed.
 */
function untrustedSessionCookies(cookies, trustedSites = []) {
  const trusted = new Set((trustedSites || []).map(normalizeCookieDomain).filter(Boolean));
  return (Array.isArray(cookies) ? cookies : []).filter((cookie) => {
    if (!cookie || !cookie.domain || !cookie.session) return false;
    const domain = normalizeCookieDomain(cookie.domain);
    if (!domain) return false;
    return ![...trusted].some((item) => domain === item || domain.endsWith(`.${item}`) || item.endsWith(`.${domain}`));
  });
}

const TAB_GROUP_ID_PATTERN = /^group-[A-Za-z0-9-]{1,48}$/;
const TAB_GROUP_COLOR_KEYS = ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'cyan', 'grey'];

function cleanTabGroupId(value) {
  const id = typeof value === 'string' ? value : '';
  return TAB_GROUP_ID_PATTERN.test(id) ? id : null;
}

function cleanSessionTabs(tabs, limit = 25) {
  const max = Math.max(0, Number(limit) || 0);
  if (max === 0) return [];
  const seen = new Set();
  const out = [];
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (!tab || typeof tab !== 'object') continue;
    let url = '';
    try {
      const u = new URL(String(tab.url || ''));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
      if (u.hostname.toLowerCase().endsWith('.onion') && tab.private) continue;
      url = u.toString();
    } catch (_) { continue; }
    if (seen.has(url)) continue;
    seen.add(url);
    const pinned = Boolean(tab.pinned);
    // A pinned tab can never be saved inside a group.
    out.push({
      url,
      title: String(tab.title || '').slice(0, 300),
      pinned,
      groupId: pinned ? null : cleanTabGroupId(tab.groupId),
    });
    if (out.length >= max) break;
  }
  return out;
}

/** Keep only tab groups that are still used by a saved tab and have a safe shape. */
function cleanSessionGroups(groups, tabs) {
  const used = new Set((Array.isArray(tabs) ? tabs : []).map((tab) => tab && cleanTabGroupId(tab.groupId)).filter(Boolean));
  const seen = new Set();
  const out = [];
  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || typeof group !== 'object') continue;
    const id = cleanTabGroupId(group.id);
    if (!id || seen.has(id) || !used.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name: String(group.name || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24) || 'Group',
      color: TAB_GROUP_COLOR_KEYS.includes(group.color) ? group.color : 'blue',
    });
    if (out.length >= 12) break;
  }
  return out;
}

module.exports = {
  ERROR_EXPLANATIONS,
  explainError,
  commonErrorExplanations,
  SettingHistory,
  UndoHistory,
  normalizeCookieDomain,
  groupCookies,
  untrustedSessionCookies,
  cleanSessionTabs,
  cleanSessionGroups,
};
