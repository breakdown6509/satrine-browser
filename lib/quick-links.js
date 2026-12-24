'use strict';

// Quick Shortcuts for the Satrine Daily Dashboard (New Tab and Easy Mode home).
// Holds the provider lists for "My Email" and "My Bank", the default behavior of every
// built-in shortcut, and pure helpers that turn saved settings into dashboard cards.
// Nothing here talks to the network or reads account data; sign-in happens on the
// provider's own website in a normal browser tab.

const { QUICK_CARD_DEFS } = require('./assist-tools');

const MAX_CUSTOM = 20;
const MAX_NAME = 40;
const MAX_LABEL = 30;
const MAX_URL = 500;
const OVERRIDE_IDS = ['email', 'bank', 'shopping', 'family', 'news', 'weather', 'calendar'];
const PROVIDER_KINDS = ['email', 'bank'];

// Email providers. url is the page the shortcut opens (it shows the sign-in form when the
// user is signed out). cookieNames / cookiePrefixes are checked to tell whether the browser
// already has a signed-in session for providers where the cookie names are well known.
const EMAIL_PROVIDERS = [
  { id: 'gmail', name: 'Gmail', url: 'https://mail.google.com/', cookieNames: ['SID', 'HSID', 'SSID', 'APISID', 'SAPISID', 'OSID', '__Secure-1PSID', '__Secure-3PSID'] },
  { id: 'outlook', name: 'Outlook.com', url: 'https://outlook.live.com/mail/', cookieNames: ['MSPAuth', 'MSPPre', 'RPSSecAuth', 'RPSSecNon'] },
  { id: 'yahoo', name: 'Yahoo Mail', url: 'https://mail.yahoo.com/', cookieNames: ['A1', 'A1S'] },
  { id: 'icloud', name: 'iCloud Mail', url: 'https://www.icloud.com/mail/', cookieNames: ['X-APPLE-WEBAUTH-USER', 'X-APPLE-WEBAUTH-TOKEN'] },
  { id: 'proton', name: 'Proton Mail', url: 'https://mail.proton.me/', cookiePrefixes: ['AUTH-', 'REFRESH-'] },
  { id: 'zoho', name: 'Zoho Mail', url: 'https://mail.zoho.com/' },
  { id: 'gmx', name: 'GMX', url: 'https://www.gmx.com/' },
  { id: 'aol', name: 'AOL Mail', url: 'https://mail.aol.com/' },
  { id: 'fastmail', name: 'Fastmail', url: 'https://app.fastmail.com/' },
  { id: 'tuta', name: 'Tuta Mail', url: 'https://app.tuta.com/' },
];

// Banks: the bank's sign-in page where one is known (ING, Deutsche Bank, Societe Generale,
// BNP Paribas, SBI), otherwise its official website, which carries the sign-in link. The list
// is a starting point; "Other bank" takes any bank name and address.
const BANK_PROVIDERS = [
  { id: 'chase', name: 'Chase', url: 'https://www.chase.com/' },
  { id: 'bankofamerica', name: 'Bank of America', url: 'https://www.bankofamerica.com/' },
  { id: 'wellsfargo', name: 'Wells Fargo', url: 'https://www.wellsfargo.com/' },
  { id: 'citibank', name: 'Citibank', url: 'https://www.citi.com/' },
  { id: 'capitalone', name: 'Capital One', url: 'https://www.capitalone.com/' },
  { id: 'usbank', name: 'U.S. Bank', url: 'https://www.usbank.com/' },
  { id: 'pnc', name: 'PNC Bank', url: 'https://www.pnc.com/' },
  { id: 'td', name: 'TD Bank', url: 'https://www.td.com/' },
  { id: 'truist', name: 'Truist', url: 'https://www.truist.com/' },
  { id: 'amex', name: 'American Express', url: 'https://www.americanexpress.com/' },
  { id: 'ally', name: 'Ally Bank', url: 'https://www.ally.com/' },
  { id: 'navyfederal', name: 'Navy Federal Credit Union', url: 'https://www.navyfederal.org/' },
  { id: 'schwab', name: 'Charles Schwab', url: 'https://www.schwab.com/' },
  { id: 'barclays', name: 'Barclays', url: 'https://www.barclays.co.uk/' },
  { id: 'hsbc-uk', name: 'HSBC UK', url: 'https://www.hsbc.co.uk/' },
  { id: 'lloyds', name: 'Lloyds Bank', url: 'https://www.lloydsbank.com/' },
  { id: 'natwest', name: 'NatWest', url: 'https://www.natwest.com/' },
  { id: 'santander-uk', name: 'Santander UK', url: 'https://www.santander.co.uk/' },
  { id: 'halifax', name: 'Halifax', url: 'https://www.halifax.co.uk/' },
  { id: 'nationwide', name: 'Nationwide Building Society', url: 'https://www.nationwide.co.uk/' },
  { id: 'monzo', name: 'Monzo', url: 'https://monzo.com/' },
  { id: 'starling', name: 'Starling Bank', url: 'https://www.starlingbank.com/' },
  { id: 'revolut', name: 'Revolut', url: 'https://www.revolut.com/' },
  { id: 'rbc', name: 'RBC Royal Bank', url: 'https://www.rbcroyalbank.com/' },
  { id: 'scotiabank', name: 'Scotiabank', url: 'https://www.scotiabank.com/' },
  { id: 'bmo', name: 'BMO', url: 'https://www.bmo.com/' },
  { id: 'cibc', name: 'CIBC', url: 'https://www.cibc.com/' },
  { id: 'desjardins', name: 'Desjardins', url: 'https://www.desjardins.com/' },
  { id: 'commbank', name: 'Commonwealth Bank', url: 'https://www.commbank.com.au/' },
  { id: 'anz', name: 'ANZ', url: 'https://www.anz.com.au/' },
  { id: 'westpac', name: 'Westpac', url: 'https://www.westpac.com.au/' },
  { id: 'nab', name: 'NAB', url: 'https://www.nab.com.au/' },
  { id: 'hdfc', name: 'HDFC Bank', url: 'https://www.hdfcbank.com/' },
  { id: 'icici', name: 'ICICI Bank', url: 'https://www.icicibank.com/' },
  { id: 'sbi', name: 'State Bank of India', url: 'https://www.onlinesbi.sbi/' },
  { id: 'axis', name: 'Axis Bank', url: 'https://www.axisbank.com/' },
  { id: 'ing', name: 'ING', url: 'https://mijn.ing.nl/login' },
  { id: 'rabobank', name: 'Rabobank', url: 'https://www.rabobank.nl/' },
  { id: 'abnamro', name: 'ABN AMRO', url: 'https://www.abnamro.nl/' },
  { id: 'deutschebank', name: 'Deutsche Bank', url: 'https://meine.deutsche-bank.de/' },
  { id: 'bnpparibas', name: 'BNP Paribas', url: 'https://mabanque.bnpparibas/' },
  { id: 'santander-es', name: 'Santander (Spain)', url: 'https://www.bancosantander.es/' },
  { id: 'bbva', name: 'BBVA', url: 'https://www.bbva.es/' },
  { id: 'caixabank', name: 'CaixaBank', url: 'https://www.caixabank.es/' },
  { id: 'unicredit', name: 'UniCredit', url: 'https://www.unicredit.it/' },
  { id: 'societegenerale', name: 'Société Générale', url: 'https://particuliers.sg.fr/com/icd-web/cbo/index.html' },
];

const PROVIDERS = { email: EMAIL_PROVIDERS, bank: BANK_PROVIDERS };

// What each built-in shortcut does until the user changes it.
const BUILTIN_DEFAULTS = {
  email: { mode: 'setup', hint: 'Add your email' },
  bank: { mode: 'setup', hint: 'Add your bank' },
  shopping: { search: 'online shopping', hint: 'Find shops' },
  family: { action: 'open-family-connect', hint: 'Open your family shortcuts' },
  news: { search: 'news', hint: 'Read today’s news' },
  weather: { search: 'weather forecast', hint: 'See the weather' },
  calendar: { url: 'https://calendar.google.com/', hint: 'Open calendar' },
  help: { action: 'help', hint: 'Get simple help' },
};

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Turn typed text into an http(s) address, or '' when it cannot be a website address. */
function normalizeHttpUrl(raw) {
  let text = String(raw == null ? '' : raw).trim().slice(0, MAX_URL + 40);
  if (!text) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  let u = null;
  try { u = new URL(text); } catch (_) { return ''; }
  if (!/^https?:$/i.test(u.protocol)) return '';
  const host = u.hostname.toLowerCase();
  if (!host || (!host.includes('.') && host !== 'localhost') || /\s/.test(host)) return '';
  return u.href.slice(0, MAX_URL);
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./i, ''); } catch (_) { return ''; }
}

function findProvider(kind, id) {
  const list = PROVIDERS[kind];
  if (!Array.isArray(list)) return null;
  return list.find((p) => p.id === String(id || '')) || null;
}

function providerIsCheckable(provider) {
  return Boolean(provider && ((Array.isArray(provider.cookieNames) && provider.cookieNames.length) || (Array.isArray(provider.cookiePrefixes) && provider.cookiePrefixes.length)));
}

/** Public provider catalog for the settings dialog. */
function providerCatalog() {
  const list = (items) => items.map((p) => ({ id: p.id, name: p.name, url: p.url, checkable: providerIsCheckable(p) }));
  return { email: list(EMAIL_PROVIDERS), bank: list(BANK_PROVIDERS), builtins: QUICK_CARD_DEFS.map((d) => ({ id: d.id, label: d.label })) };
}

/** True when the browser holds a known sign-in cookie for this provider. */
function signInDetected(provider, cookies) {
  if (!provider || !Array.isArray(cookies)) return false;
  const names = Array.isArray(provider.cookieNames) ? provider.cookieNames : [];
  const prefixes = Array.isArray(provider.cookiePrefixes) ? provider.cookiePrefixes : [];
  if (!names.length && !prefixes.length) return false;
  return cookies.some((c) => c && typeof c.name === 'string' && (names.includes(c.name) || prefixes.some((prefix) => c.name.startsWith(prefix))));
}

function cleanCustomShortcut(input, existingIds = []) {
  if (!input || typeof input !== 'object') return null;
  const name = cleanText(input.name, MAX_NAME);
  const url = normalizeHttpUrl(input.url);
  if (!name || !url) return null;
  let id = String(input.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
  if (!id || existingIds.includes(id)) id = `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  return { id, name, url };
}

function cleanQuickShortcuts(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (out.length >= MAX_CUSTOM) break;
    const clean = cleanCustomShortcut(item, out.map((x) => x.id));
    if (clean) out.push(clean);
  }
  return out;
}

/**
 * Saved changes to built-in shortcuts: { [id]: { url, label?, providerId?, providerName?, signedIn?, signedInAt? } }.
 * Email and bank entries must come from the provider list ("custom" keeps a typed name and address).
 */
function cleanQuickLinks(value) {
  const src = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const out = {};
  for (const id of OVERRIDE_IDS) {
    const raw = src[id];
    if (!raw || typeof raw !== 'object') continue;
    const url = normalizeHttpUrl(raw.url);
    const label = cleanText(raw.label, MAX_LABEL);
    const isProvider = PROVIDER_KINDS.includes(id);
    // Email and bank always open a provider website. Other built-ins need a website address,
    // or only a name to rename the shortcut and keep what it does now.
    if (isProvider ? !url : (!url && !label)) continue;
    const entry = {};
    if (url) entry.url = url;
    if (label) entry.label = label;
    if (isProvider) {
      const provider = findProvider(id, raw.providerId);
      if (provider) {
        entry.providerId = provider.id;
        entry.providerName = provider.name;
        entry.url = provider.url;
      } else if (String(raw.providerId || '') === 'custom') {
        const name = cleanText(raw.providerName, MAX_NAME);
        if (!name) continue;
        entry.providerId = 'custom';
        entry.providerName = name;
      } else {
        continue;
      }
      entry.signedIn = Boolean(raw.signedIn);
      entry.signedInAt = entry.signedIn ? Number(raw.signedInAt) || 0 : 0;
    }
    out[id] = entry;
  }
  return out;
}

function cleanQuickHidden(list) {
  if (!Array.isArray(list)) return [];
  const known = new Set(QUICK_CARD_DEFS.map((d) => d.id));
  const out = [];
  for (const id of list) {
    const key = String(id || '');
    if (key !== 'help' && known.has(key) && !out.includes(key)) out.push(key);
  }
  return out;
}

/**
 * Dashboard cards for the Quick Shortcuts section. searchFor turns a search phrase into a
 * search address with the engine chosen in Settings.
 */
function buildQuickCards({ quickLinks, custom, hidden, searchFor } = {}) {
  const links = cleanQuickLinks(quickLinks);
  const hiddenSet = new Set(cleanQuickHidden(hidden));
  const cards = [];
  for (const def of QUICK_CARD_DEFS) {
    if (hiddenSet.has(def.id)) continue;
    const defaults = BUILTIN_DEFAULTS[def.id] || {};
    const over = links[def.id];
    const card = { id: def.id, label: def.label, icon: def.icon, hint: '', url: '', action: '' };
    // Default behavior first; a saved choice then changes the name, the address or the provider.
    if (defaults.mode === 'setup') {
      card.action = 'quick-setup';
      card.add = true;
      card.hint = defaults.hint;
    } else if (defaults.action) {
      card.action = defaults.action;
      card.hint = defaults.hint;
    } else if (defaults.search) {
      card.url = typeof searchFor === 'function' ? String(searchFor(defaults.search) || '') : '';
      card.hint = defaults.hint;
    } else if (defaults.url) {
      card.url = defaults.url;
      card.hint = defaults.hint;
    }
    if (over) {
      if (over.label) card.label = over.label;
      if (PROVIDER_KINDS.includes(def.id)) {
        delete card.add;
        card.action = '';
        card.url = over.url;
        card.providerId = over.providerId;
        card.providerName = over.providerName;
        card.signedIn = Boolean(over.signedIn);
        card.hint = card.signedIn ? `Signed in to ${over.providerName}` : `Sign in to ${over.providerName}`;
      } else if (over.url) {
        card.url = over.url;
        card.hint = `Opens ${hostOf(over.url)}`;
      }
    }
    cards.push(card);
  }
  for (const item of cleanQuickShortcuts(custom)) {
    cards.push({ id: `custom-${item.id}`, label: item.name, icon: 'star', hint: hostOf(item.url), url: item.url, custom: true });
  }
  return cards;
}

module.exports = {
  MAX_CUSTOM,
  EMAIL_PROVIDERS,
  BANK_PROVIDERS,
  OVERRIDE_IDS,
  BUILTIN_DEFAULTS,
  cleanText,
  normalizeHttpUrl,
  hostOf,
  findProvider,
  providerIsCheckable,
  providerCatalog,
  signInDetected,
  cleanCustomShortcut,
  cleanQuickShortcuts,
  cleanQuickLinks,
  cleanQuickHidden,
  buildQuickCards,
};
