'use strict';

/*
 * Satrine Safe Browsing: local, explainable checks for risky addresses, page text and downloads.
 * These checks are heuristics, not a guarantee. They run on this computer and never send the
 * page address or page text to a third-party service.
 */

const BRANDS = [
  { name: 'PayPal', brand: 'paypal', domain: 'paypal.com' },
  { name: 'Google', brand: 'google', domain: 'google.com' },
  { name: 'Gmail', brand: 'gmail', domain: 'gmail.com' },
  { name: 'Microsoft', brand: 'microsoft', domain: 'microsoft.com' },
  { name: 'Outlook', brand: 'outlook', domain: 'outlook.com' },
  { name: 'Apple', brand: 'apple', domain: 'apple.com' },
  { name: 'iCloud', brand: 'icloud', domain: 'icloud.com' },
  { name: 'Amazon', brand: 'amazon', domain: 'amazon.com' },
  { name: 'Facebook', brand: 'facebook', domain: 'facebook.com' },
  { name: 'Instagram', brand: 'instagram', domain: 'instagram.com' },
  { name: 'Netflix', brand: 'netflix', domain: 'netflix.com' },
  { name: 'WhatsApp', brand: 'whatsapp', domain: 'whatsapp.com' },
  { name: 'GitHub', brand: 'github', domain: 'github.com' },
  { name: 'Dropbox', brand: 'dropbox', domain: 'dropbox.com' },
  { name: 'Bank of America', brand: 'bankofamerica', domain: 'bankofamerica.com' },
  { name: 'Wells Fargo', brand: 'wellsfargo', domain: 'wellsfargo.com' },
  { name: 'Citibank', brand: 'citibank', domain: 'citibank.com' },
  { name: 'Chase', brand: 'chase', domain: 'chase.com' },
  { name: 'DHL', brand: 'dhl', domain: 'dhl.com' },
  { name: 'FedEx', brand: 'fedex', domain: 'fedex.com' },
  { name: 'UPS', brand: 'ups', domain: 'ups.com' },
  { name: 'USPS', brand: 'usps', domain: 'usps.com' },
  { name: 'Coinbase', brand: 'coinbase', domain: 'coinbase.com' },
  { name: 'Binance', brand: 'binance', domain: 'binance.com' },
  { name: 'Steam', brand: 'steamcommunity', domain: 'steamcommunity.com' },
  { name: 'LinkedIn', brand: 'linkedin', domain: 'linkedin.com' },
  { name: 'eBay', brand: 'ebay', domain: 'ebay.com' },
  { name: 'Walmart', brand: 'walmart', domain: 'walmart.com' },
  { name: 'Yahoo', brand: 'yahoo', domain: 'yahoo.com' },
  { name: 'Proton Mail', brand: 'protonmail', domain: 'protonmail.com' },
  { name: 'Proton', brand: 'proton', domain: 'proton.me' },
];

// TLDs that are common in abuse campaigns. A warning needs another signal, such as a login word.
const RISKY_TLDS = new Set([
  'tk', 'ml', 'ga', 'cf', 'gq', 'work', 'click', 'loan', 'mom', 'cam', 'rest', 'quest',
  'cfd', 'sbs', 'lol', 'buzz', 'monster', 'cyou', 'icu', 'top', 'zip', 'mov',
]);

const LOGIN_WORDS = /(login|log-in|signin|sign-in|verify|verification|account|secure|security|update|unlock|bank|banking|wallet|pay|payment|billing|support|password|recover|recovery|confirm)/i;

const FAKE_SUPPORT_PATTERNS = [
  /microsoft\s+(technical\s+)?support.{0,80}(call|phone|number|toll[- ]free)/i,
  /apple\s+(technical\s+)?support.{0,80}(call|phone|number|toll[- ]free)/i,
  /(your|this)\s+(computer|pc|device|system)\s+(is|may be|has been|was)\s+(infected|at risk|compromised|blocked)/i,
  /virus(es)?\s+(detected|found|alert)/i,
  /call\s+(this|our|the)\s+(number|support|helpline)|call\s+\+?\d[\d\s().-]{7,}/i,
  /windows\s+(defender|security).{0,60}(alert|phone|call|virus|infected)/i,
  /(mcafee|norton|windows|microsoft|apple).{0,40}(expired|subscription).{0,60}(call|renew|virus)/i,
  /do\s+not\s+(close|shut down|restart)\s+(this|your)\s+(window|computer|pc)/i,
  /(download|install|run|open)\s+(anydesk|teamviewer|logme ?in|quick ?assist|screen ?connect|remote (desktop|access|support|utilities))/i,
  /(anydesk|teamviewer|logme ?in|quick ?assist|screen ?connect).{0,60}(support|technician|agent|help you|connect)/i,
  /(your|this)\s+(computer|pc|device|system)\s+(is|has been|was)\s+(locked|blocked)\s+(by|due to|because)/i,
];

const PHISHING_TEXT_PATTERNS = [
  /(verify|confirm|update|validate)\s+your\s+(account|password|identity|payment|billing|card)/i,
  /your\s+(account|card|membership)\s+(will be|has been|was)\s+(suspended|locked|closed|limited|deactivated)/i,
  /unusual\s+(sign[- ]?in|login|activity)/i,
  /(seed phrase|recovery phrase|private key).{0,60}(enter|provide|share|type)/i,
  /(enter|confirm)\s+your\s+(full\s+)?(password|pin|card number|social security)/i,
];

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'msi', 'msp', 'bat', 'cmd', 'com', 'scr', 'pif', 'vbs', 'vbe', 'js', 'jse',
  'wsf', 'wsh', 'ps1', 'psm1', 'jar', 'reg', 'hta', 'lnk', 'cpl', 'msc', 'application', 'appref-ms',
]);
const ARCHIVE_OR_MACRO_EXTENSIONS = new Set(['zip', 'rar', '7z', 'iso', 'img', 'apk', 'dmg', 'docm', 'xlsm', 'pptm']);
const DOCUMENT_EXTENSIONS = /\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|txt|zip|rar|7z)$/i;

function normalizeHostname(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

function isLoopback(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true;
  // Only a real 127.x.x.x address is loopback. A name such as "127.example.com" is not.
  const ipv4 = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return Boolean(ipv4 && Number(ipv4[1]) <= 255 && Number(ipv4[2]) <= 255 && Number(ipv4[3]) <= 255);
}

function isIpAddress(hostname) {
  const h = String(hostname || '').replace(/^\[|\]$/g, '');
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(h) || h.includes(':');
}

function matchDomain(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

// Other company domains of each brand. Ownership is per brand: a page on a shared hosting name
// such as paypal.github.io is still a fake PayPal page, while someone.github.io is a normal
// GitHub Pages site and is not flagged as a fake GitHub page.
const BRAND_ALIASES = {
  paypal: ['paypal.me'],
  google: ['googlemail.com', 'googleusercontent.com', 'gstatic.com', 'youtube.com', 'ytimg.com', 'youtu.be', 'goo.gl', 'g.co'],
  gmail: ['googlemail.com', 'google.com'],
  microsoft: ['live.com', 'outlook.com', 'office.com', 'microsoftonline.com', 'bing.com', 'xbox.com', 'msn.com'],
  outlook: ['live.com', 'hotmail.com', 'msn.com', 'microsoft.com'],
  apple: ['icloud.com'],
  icloud: ['apple.com', 'me.com'],
  facebook: ['fb.com', 'fbcdn.net', 'messenger.com'],
  instagram: ['cdninstagram.com'],
  whatsapp: ['whatsapp.net', 'wa.me'],
  netflix: ['nflxvideo.net'],
  github: ['githubassets.com'],
  steamcommunity: ['steampowered.com', 'steamstatic.com', 'steamgames.com'],
  linkedin: ['licdn.com'],
  protonmail: ['proton.me'],
  proton: ['protonmail.com', 'protonvpn.com'],
};

// Hosting and storage domains where customers, not the brand, publish the content.
const SHARED_HOST_DOMAINS = {
  google: ['googleusercontent.com'],
  amazon: ['amazonaws.com'],
  github: ['github.io', 'githubusercontent.com'],
  dropbox: ['dropboxusercontent.com'],
};

// Brands that run their own websites under country endings (google.co.uk, amazon.de, ebay.co.uk).
const REGIONAL_BRANDS = new Set(['google', 'amazon', 'ebay', 'yahoo', 'apple', 'microsoft', 'paypal', 'chase']);
const REGIONAL_TLDS = new Set([
  'uk', 'de', 'fr', 'it', 'es', 'nl', 'be', 'ch', 'at', 'se', 'no', 'dk', 'fi', 'ie', 'pt', 'pl', 'cz', 'gr', 'hu', 'ro', 'bg', 'hr', 'sk', 'si', 'lt', 'lv', 'ee', 'lu', 'is', 'tr', 'ru', 'ua',
  'ca', 'mx', 'br', 'ar', 'cl', 'au', 'nz', 'jp', 'kr', 'cn', 'hk', 'tw', 'sg', 'my', 'id', 'th', 'vn', 'ph', 'in', 'pk', 'sa', 'ae', 'eg', 'za', 'ng', 'ke', 'il',
]);

// Country-code endings where the part before the ending is the registered name (example.co.uk).
const SECOND_LEVEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'com.br', 'net.br', 'org.br', 'com.mx', 'org.mx',
  'com.ar', 'com.tr', 'co.in', 'net.in', 'org.in', 'co.nz', 'net.nz', 'org.nz', 'co.za', 'org.za',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.tw', 'com.hk', 'com.sg', 'co.kr', 'or.kr', 'com.my',
  'com.ph', 'com.vn', 'co.id', 'co.th', 'com.ua', 'com.pl', 'co.il', 'com.sa', 'com.eg', 'com.ng', 'com.pk', 'co.ke',
]);

/** The name a person registers under: "example" for www.shop.example.co.uk. */
function registrableLabel(host) {
  const labels = String(host || '').split('.').filter(Boolean);
  if (labels.length <= 1) return labels[0] || '';
  const take = SECOND_LEVEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  return labels.length >= take ? labels[labels.length - take] : labels[0];
}

/** True when the host belongs to this brand (its own site, company domains or regional site). */
function hostOwnedByBrand(host, entry, includeShared = true) {
  if (matchDomain(host, entry.domain)) return true;
  if ((BRAND_ALIASES[entry.brand] || []).some((domain) => matchDomain(host, domain))) return true;
  if (includeShared && (SHARED_HOST_DOMAINS[entry.brand] || []).some((domain) => matchDomain(host, domain))) return true;
  // google.de and amazon.co.uk belong to the brand; paypal.xyz and paypal.tk do not.
  if (REGIONAL_BRANDS.has(entry.brand) && REGIONAL_TLDS.has(host.split('.').pop() || '') && registrableLabel(host) === entry.brand) return true;
  return false;
}

/** True when the host belongs to one of the trusted brands. */
function isBrandOwnedDomain(host, includeShared = true) {
  const h = normalizeHostname(host);
  return BRANDS.some((entry) => hostOwnedByBrand(h, entry, includeShared));
}

function deLeet(text) {
  return String(text || '').toLowerCase()
    .replace(/0/g, 'o').replace(/1/g, 'l').replace(/3/g, 'e')
    .replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/\$/g, 's');
}

/** Return the brand record when a host copies a trusted brand without being its real domain. */
function brandLookalike(hostname) {
  const host = normalizeHostname(hostname);
  if (!host || isIpAddress(host) || isLoopback(host)) return null;
  const plain = deLeet(host);
  const labels = host.split('.');
  const base = labels.length > 2 ? labels.slice(-2).join('.') : host;
  const basePlain = deLeet(base);
  const slashParts = plain.split(/[.-]/);
  for (const entry of BRANDS) {
    // The brand's own domains (including google.co.uk, amazon.de, ebay.co.uk, paypal.me and
    // protonmail.com) are never lookalikes. Shared hosts (someone.github.io) only skip their
    // own brand, so paypal.github.io and paypal.s3.amazonaws.com are still flagged as PayPal.
    if (hostOwnedByBrand(host, entry)) continue;
    const brand = entry.brand;
    if (slashParts.includes(brand) || slashParts.includes(brand + 's')) return entry;
    const baseNoTld = basePlain.split('.')[0] || '';
    const brandNoTld = entry.domain.split('.')[0];
    if (baseNoTld.length >= brand.length && baseNoTld.includes(brandNoTld)) return entry;
    if (baseNoTld.length >= brand.length && brand.length >= 5 && baseNoTld.includes(brand)) return entry;
  }
  return null;
}

function warning(level, kind, title, why, advice, extra = {}) {
  return { level, kind, title, why, advice: advice.filter(Boolean), ...extra };
}

/** Check a web address before loading it. Returns null for safe addresses. */
function assessUrl(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch (_) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = normalizeHostname(u.hostname);
  if (!host || isLoopback(host)) return null;
  const hostPath = `${host}${u.pathname}${u.search}`;
  const shownHost = u.hostname;

  // An "@" in the address before the first slash is the sign-in-name trick. An "@" in the
  // path or query (an e-mail address in a search or login link) is normal.
  const authority = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(String(rawUrl || '').trim());
  if (u.username || u.password || (authority && authority[1].includes('@'))) {
    return warning('danger', 'phishing', 'This link may be trying to trick you',
      'The link contains an extra sign-in name before the website address. This is a common way to make a fake link look real.',
      ['Go back to safety. Do not open this link.', 'If a message sent you this link, do not reply to it.', 'Type the website address yourself in the address bar.'],
      { host: shownHost });
  }

  const lookalike = brandLookalike(host);
  if (lookalike) {
    return warning('danger', 'phishing', `This website is not the real ${lookalike.name}`,
      `The address ${shownHost} uses the name ${lookalike.name}, but the official website is ${lookalike.domain}. Fake sites copy trusted names to steal passwords and card numbers.`,
      [`Go back to safety. Do not type your password, card number or verification code on this page.`, `If you need ${lookalike.name}, type ${lookalike.domain} in the address bar yourself.`, `If you already entered your password here, change it on the official ${lookalike.domain} website.`],
      { host: shownHost, brand: lookalike.name, official: lookalike.domain });
  }

  if (host.startsWith('xn--') || host.split('.').some((label) => label.startsWith('xn--'))) {
    return warning('warning', 'phishing', 'Check this website address carefully',
      'This address uses coded international letters. Some fake websites use coded letters to look like a trusted name.',
      ['Check the website address before you sign in or pay.', 'If you did not expect this website, go back to safety.', 'Type the trusted website address yourself.'],
      { host: shownHost });
  }

  const tld = host.split('.').pop() || '';
  if (RISKY_TLDS.has(tld) && LOGIN_WORDS.test(hostPath)) {
    return warning('warning', 'phishing', 'This website address looks suspicious',
      `The address ends in .${tld}, and it uses sign-in or payment words. Many scam websites use addresses like this.`,
      ['Go back to safety unless you are sure this website is real.', 'Do not enter passwords, card numbers or verification codes.', 'Open the company website by typing its known address yourself.'],
      { host: shownHost });
  }

  if (isIpAddress(host) && LOGIN_WORDS.test(u.pathname + u.search)) {
    return warning('warning', 'phishing', 'This login page has an unusual address',
      'This page asks you to sign in using a number-only address instead of a company name. Real companies usually use their own website name for sign-in pages.',
      ['Go back to safety unless you know this address belongs to your company or router.', 'Do not enter passwords or card numbers on an unexpected number-only address.'],
      { host: shownHost });
  }

  if (u.protocol === 'http:' && LOGIN_WORDS.test(hostPath)) {
    return warning('warning', 'insecure-login', 'This sign-in page is not private',
      'The connection to this page is not encrypted (it does not use HTTPS). Someone on the same network could see your password.',
      ['Go back to safety and try the website with https:// at the start.', 'Do not sign in or enter payment details on this page.', 'Turn on HTTPS-Only mode in Settings if it is off.'],
      { host: shownHost });
  }

  return null;
}

function brandClaim(host, title, text) {
  const hostLower = normalizeHostname(host);
  if (isLoopback(hostLower)) return null;
  // A page on a company domain is not pretending to be another brand. For example, Yahoo
  // Mail pages can mention Gmail accounts without being a fake Gmail sign-in page. Shared
  // hosting (paypal.github.io) is not a company domain, so its text is still checked.
  if (isBrandOwnedDomain(hostLower, false)) return null;
  const haystack = `${title || ''}\n${String(text || '').slice(0, 4000)}`;
  const lower = haystack.toLowerCase();
  const titleTrim = String(title || '').trim();
  for (const entry of BRANDS) {
    if (hostOwnedByBrand(hostLower, entry)) continue;
    const name = entry.name.toLowerCase();
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const claim = new RegExp(`(official\\s+)?${escaped}\\s+(account|support|sign[- ]?in|login|security|verification|billing)|(official\\s+)?${escaped}\\s+(website|site)|sign\\s+in\\s+to\\s+(your\\s+)?${escaped}|${escaped}\\s+account\\s+(is\\s+)?(locked|suspended|limited)`, 'i');
    if (claim.test(lower)) return entry;
    // A page title that is only the brand name, or the brand name plus a sign-in word, claims
    // to be that brand. Other titles (news articles, reviews) do not.
    const titleClaim = new RegExp(`^(official\\s+)?(the\\s+)?${escaped}(\\s*[-–:|·]\\s*(official\\s+)?(site|website|home|homepage))?$|^(official\\s+)?${escaped}\\s*[-–:|·]?\\s*(sign[- ]?in|log[- ]?in|login|account|support|security|verification|billing|wallet|checkout|payment|banking)(\\s+(page|portal|center|help))?$`, 'i');
    if (titleTrim && titleClaim.test(titleTrim)) return entry;
  }
  return null;
}

/** Check the visible page after it loads. Returns null when nothing looks wrong. */
function assessContent({ url, title = '', text = '', hasPasswordField = false } = {}) {
  let u;
  try { u = new URL(String(url || '').trim()); } catch (_) { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = normalizeHostname(u.hostname);
  const titleText = String(title || '').slice(0, 300);
  const bodyText = String(text || '').slice(0, 8000);
  const combined = `${titleText}\n${bodyText}`;

  if (FAKE_SUPPORT_PATTERNS.some((pattern) => pattern.test(combined))) {
    return warning('danger', 'fake-support', 'This page looks like a fake support scam',
      'The page warns about a virus or shows a support phone number. Real companies like Microsoft and Apple do not put phone numbers in warning pop-ups, and they do not ask you to call them from a web page.',
      ['Close this tab. Do not call any phone number on the page.', 'Do not download any file the page offers or let anyone connect to your computer.', 'If you are worried about a virus, open Windows Security from the Start menu yourself.'],
      { host: u.hostname, originalUrl: u.href });
  }

  const brand = brandClaim(host, titleText, bodyText);
  if (brand) {
    return warning('warning', 'phishing', `This page says it is ${brand.name}, but the address is different`,
      `The page claims to be connected to ${brand.name}, but the website address is ${u.hostname}, not ${brand.domain}. Fake sign-in pages often copy a trusted name on a different address.`,
      ['Go back to safety. Do not type your password, card number or verification code.', `Open ${brand.name} by typing ${brand.domain} in the address bar yourself.`, 'If you already signed in here, change your password on the official website.'],
      { host: u.hostname, brand: brand.name, official: brand.domain, originalUrl: u.href });
  }

  if (PHISHING_TEXT_PATTERNS.some((pattern) => pattern.test(combined)) && (hasPasswordField || assessUrl(u.href))) {
    const existing = assessUrl(u.href);
    if (existing && existing.level === 'danger') return { ...existing, originalUrl: u.href };
    return warning('warning', 'phishing', 'This page is asking for private information in a risky way',
      'The page uses urgent words about your account or payment, and it is asking you to sign in or share private details. Scam pages often try to make you hurry.',
      ['Go back to safety. Do not enter passwords, card numbers or security codes.', 'Check the website address first. Open your account from the company website you already know.', 'Ask someone you trust before you pay or share private information.'],
      { host: u.hostname, originalUrl: u.href });
  }

  if (hasPasswordField && !isLoopback(host)) {
    if (u.protocol === 'http:') {
      return warning('warning', 'insecure-login', 'This sign-in page is not private',
        'This page asks for a password, but the connection is not encrypted (it does not use HTTPS). Your password could be seen by someone else on the network.',
        ['Go back to safety. Do not sign in here.', 'Try opening the website with https:// at the start of the address.', 'Turn on HTTPS-Only mode in Settings if it is off.'],
        { host: u.hostname, originalUrl: u.href });
    }
    if (isIpAddress(host) || host.startsWith('xn--')) {
      return warning('warning', 'suspicious-login', 'Check this sign-in page carefully',
        'This page asks for a password on an address that does not use a normal company name. Make sure you know who owns this website before you sign in.',
        ['Go back if you did not expect this page.', 'Do not enter your password or verification code.', 'Open the website by typing its known address yourself.'],
        { host: u.hostname, originalUrl: u.href });
    }
  }

  return null;
}

function extensionOf(filename) {
  const match = /\.([a-z0-9]{1,12})$/i.exec(String(filename || ''));
  return match ? match[1].toLowerCase() : '';
}

/** Check a download before it is kept. Dangerous programs get a plain-language warning. */
function assessDownload({ url = '', filename = '' } = {}) {
  const name = String(filename || 'download').slice(0, 300);
  const ext = extensionOf(name);
  let host = '';
  try { host = new URL(String(url)).hostname; } catch (_) { host = ''; }
  const hostWarning = assessUrl(url);
  const doubleExtension = /\.[a-z0-9]{2,5}\.(exe|scr|bat|cmd|com|pif|vbs|js|jar|ps1|msi|lnk)$/i.test(name) && DOCUMENT_EXTENSIONS.test(name.replace(/\.(exe|scr|bat|cmd|com|pif|vbs|js|jar|ps1|msi|lnk)$/i, ''));
  if (doubleExtension) {
    return {
      risky: true,
      level: 'danger',
      kind: 'dangerous-download',
      reason: 'The file name looks like a document, but it really ends with .' + extensionOf(name) + '. It is a program that can install viruses or steal information.',
      advice: ['Cancel this download unless you are completely sure it is safe.', 'If you already opened it, run a virus scan and change important passwords from a trusted device.'],
      host,
    };
  }
  if (DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      risky: true,
      level: 'danger',
      kind: 'dangerous-download',
      reason: `This file is a program (.${ext}). Programs from websites can install viruses, spyware or fake support tools on your computer.`,
      advice: ['Cancel this download unless you trust this website and expected this exact file.', 'Do not open it if a pop-up, email or phone call told you to download it.', 'If you already opened it, run a virus scan from Windows Security.'],
      host,
    };
  }
  if (hostWarning && hostWarning.level === 'danger') {
    return {
      risky: true,
      level: 'danger',
      kind: 'dangerous-download',
      reason: `This download comes from ${host}, which Satrine Safe Browsing flagged as suspicious (${hostWarning.title.toLowerCase()}).`,
      advice: ['Cancel this download.', ...hostWarning.advice.slice(0, 2)],
      host,
    };
  }
  if (hostWarning && ARCHIVE_OR_MACRO_EXTENSIONS.has(ext)) {
    return {
      risky: true,
      level: 'warning',
      kind: 'suspicious-download',
      reason: `This file comes from ${host}, which looks suspicious. Files inside downloads can contain programs or scripts that harm your computer.`,
      advice: ['Cancel this download unless you trust the website.', 'If you keep it, open it only after checking it with Windows Security.'],
      host,
    };
  }
  return { risky: false, level: 'safe', kind: '', reason: '', advice: [], host };
}

module.exports = {
  BRANDS,
  RISKY_TLDS,
  DANGEROUS_EXTENSIONS,
  brandLookalike,
  assessUrl,
  assessContent,
  assessDownload,
  normalizeHostname,
  isLoopback,
  isIpAddress,
  isBrandOwnedDomain,
};
