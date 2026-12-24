'use strict';

/*
 * Plain-language helpers for Satrine ease-of-use features:
 * download categories, What Just Happened?, Scam Alert Translator, Where Was I?,
 * Talk to Satrine voice commands, printable guides and preference suggestions.
 * No Electron dependency; all functions are local and deterministic.
 */

// ---------------------------------------------------------------------------
// Simple Download Center
// ---------------------------------------------------------------------------
const DOWNLOAD_CATEGORIES = ['All', 'Pictures', 'Documents', 'Videos', 'Music', 'Other Files'];

const DOWNLOAD_EXTENSIONS = {
  Pictures: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg', 'heic', 'ico'],
  Documents: ['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'md', 'epub'],
  Videos: ['mp4', 'mkv', 'mov', 'avi', 'webm', 'wmv', 'm4v', 'mpg', 'mpeg'],
  Music: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'wma', 'opus'],
};

function extensionOf(filename) {
  const match = /\.([a-z0-9]+)$/i.exec(String(filename || '').trim());
  return match ? match[1].toLowerCase() : '';
}

/** Put a downloaded file into one of the five beginner-friendly groups. */
function downloadCategory(filename) {
  const ext = extensionOf(filename);
  for (const [category, list] of Object.entries(DOWNLOAD_EXTENSIONS)) {
    if (list.includes(ext)) return category;
  }
  return 'Other Files';
}

const DOWNLOAD_WORDS = {
  Pictures: 'picture',
  Documents: 'document',
  Videos: 'video',
  Music: 'song',
  'Other Files': 'file',
};

/** One plain sentence that says what happened to a download. */
function friendlyDownload(record = {}) {
  const category = downloadCategory(record.filename);
  const word = DOWNLOAD_WORDS[category] || 'file';
  const state = String(record.state || '');
  if (state === 'completed') return `Your ${word} has finished downloading.`;
  if (state === 'progressing') return `Your ${word} is downloading now.`;
  if (state === 'cancelled') {
    if (record.safety && record.safety.reason) {
      return 'Satrine stopped this download to keep you safe. Read the reason before you try again.';
    }
    return 'The download stopped before it finished. You can try again.';
  }
  if (state === 'interrupted') return 'Your download could not finish. Would you like to try again?';
  return `Your ${word} is in the downloads list.`;
}

function canRetryDownload(record = {}) {
  return Boolean(record.url) && record.state !== 'progressing' && record.state !== 'completed';
}

// ---------------------------------------------------------------------------
// What Just Happened?
// ---------------------------------------------------------------------------
const ACTIVITY_KINDS = {
  'tab-closed': {
    label: 'A tab closed',
    meaning: 'A tab is no longer open. You can open it again if you closed it by mistake.',
  },
  'popup-blocked': {
    label: 'A popup was blocked',
    meaning: 'A website tried to open a popup that looked unsafe or unwanted. Satrine stopped it.',
  },
  'popup-opened': {
    label: 'A popup window opened',
    meaning: 'A website opened a smaller window, often for signing in.',
  },
  download: {
    label: 'A download started or changed',
    meaning: 'A file was downloaded or a download changed its state.',
  },
  'site-error': {
    label: 'A website did not load',
    meaning: 'The website could not be reached or returned an error. Satrine saved the reason so it can explain it.',
  },
  'app-recovered': {
    label: 'The Satrine window recovered',
    meaning: 'The browser window stopped and Satrine reloaded it. Open tabs, bookmarks, settings and downloads are kept.',
  },
  'safety-warning': {
    label: 'A safety warning appeared',
    meaning: 'Satrine Safe Browsing stopped to warn you about a website, a download or a redirect.',
  },
  'permission-denied': {
    label: 'A website asked for a private permission',
    meaning: 'A website asked to use the camera, microphone, location or another sensitive feature. Satrine denied it to protect you.',
  },
  appearance: {
    label: 'The browser appearance changed',
    meaning: 'Text size, contrast, motion, theme or another display setting changed. You can change it back at any time.',
  },
  settings: {
    label: 'A setting changed',
    meaning: 'A browser setting was changed. Satrine Rescue can undo many setting changes.',
  },
  'login-request': {
    label: 'A website asked to sign in',
    meaning: 'A sign-in form was detected or Satrine offered to save a login. Satrine Vault keeps passwords only on this computer.',
  },
  'tor-error': {
    label: 'The Tor shield had a problem',
    meaning: 'Tor could not connect or stopped. Satrine blocks external traffic until Tor works again.',
  },
  'bookmark-removed': {
    label: 'A bookmark was removed',
    meaning: 'A saved website was removed from your favorites list. You can undo this from the message or Satrine Rescue.',
  },
  'history-removed': {
    label: 'A history item was removed',
    meaning: 'A page was removed from local browsing history.',
  },
};

function describeActivity(event = {}) {
  const kind = ACTIVITY_KINDS[event.kind] ? event.kind : 'settings';
  const base = ACTIVITY_KINDS[kind];
  const at = Number(event.at) || 0;
  let title = String(event.title || base.label);
  let detail = String(event.detail || '');
  if (event.private && kind !== 'tab-closed') detail = detail.replace(/https?:\/\/\S+/gi, '').trim();
  let explanation = String(event.explanation || base.meaning);
  const actions = Array.isArray(event.actions) ? event.actions.filter((item) => item && item.action) : [];
  return { id: String(event.id || ''), kind, at, title, detail, explanation, actions, tone: event.tone || 'info' };
}

function cleanActivity(event) {
  if (!event || typeof event !== 'object' || !ACTIVITY_KINDS[event.kind]) return null;
  const actions = (Array.isArray(event.actions) ? event.actions : [])
    .filter((item) => item && ['reopen-tab', 'open-downloads', 'open-rescue', 'open-settings', 'open-reading', 'open-passwords', 'undo-last', 'open-help', 'retry-tor'].includes(item.action))
    .slice(0, 3)
    .map((item) => ({ action: item.action, label: String(item.label || 'Open').slice(0, 40) }));
  return {
    id: String(event.id || `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).slice(0, 80),
    kind: event.kind,
    at: Number(event.at) || Date.now(),
    title: String(event.title || ACTIVITY_KINDS[event.kind].label).slice(0, 140),
    detail: String(event.detail || '').slice(0, 400),
    explanation: String(event.explanation || '').slice(0, 400),
    tone: ['info', 'warning', 'success', 'error'].includes(event.tone) ? event.tone : 'info',
    actions,
    private: Boolean(event.private),
  };
}

// ---------------------------------------------------------------------------
// Scam Alert Translator (local checks; never claims perfect detection)
// ---------------------------------------------------------------------------
function scamAnalysis(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { ok: false, error: 'Paste or type the message you want to check.' };
  if (raw.length > 12000) return { ok: false, error: 'That text is too long. Check one message at a time (up to 12,000 characters).' };
  const text = raw.replace(/\s+/g, ' ');
  const lower = text.toLowerCase();
  const flags = [];
  const add = (id, title, why, severity = 'high') => {
    if (!flags.some((f) => f.id === id)) flags.push({ id, title, why, severity });
  };

  const hasBrand = /(microsoft|apple|google|amazon|paypal|irs|social security|medicare|bank|chase|wells fargo|citibank|netflix|facebook|instagram|whatsapp|ups|fedex|dhl)/i.test(text);
  const hasSupportWords = /(support|helpline|help ?line|technician|tech support|customer (care|service)|toll[- ]free|call (us|now|this number)|phone number)/i.test(text);
  const hasPhone = /(?:\+?\d[\d\s().-]{8,}\d)/.test(text);
  if (hasPhone && (hasSupportWords || hasBrand) && /(call|phone|support|helpline|technician|number)/i.test(lower)) {
    add('fake-support-number', 'A phone number is pushed as support', 'Real companies rarely ask you to call a number shown in a pop-up, email or text. Scammers answer these numbers themselves.');
  }
  if (/(gift ?card|itunes card|steam card|google play card|amazon card|recharge card)/i.test(lower) || (/(wire transfer|western union|money order|zelle|venmo|cash app|bitcoin|crypto|send money|pay .{0,20}now)/i.test(lower) && /(urgent|immediately|fine|fee|tax|prize|refund|account|card)/i.test(lower))) {
    add('payment-demand', 'It asks for an unusual payment', 'Gift cards, money transfers and crypto are hard to reverse. Real companies and government offices do not demand them by message.');
  }
  if (hasBrand && /(suspended|locked|closed|unusual (sign|activity|login)|verify your|confirm your|reactivate|re-activate|problem with your account|deactivated|limited access|account will be|update your (payment|billing)|security alert)/i.test(lower)) {
    add('impersonation', 'It pretends to be a company you know', 'Scammers copy the name and logo of a real company. Check the sender address and open the company website yourself instead of using a link in the message.');
  }
  if (/(account|password|card|certificate|subscription|membership|license).{0,50}(expire|expired|will be (closed|suspended|deleted|charged)|suspended|locked|closed)|(expire|expired|suspended|locked|deleted).{0,40}within \d+ (hour|day)/i.test(lower)) {
    add('account-expiry', 'It says your account will expire or be closed', 'Urgent threats about losing an account are a common way to make people act before they think. Sign in through the official website to check.');
  }
  if (/(anydesk|teamviewer|logme ?in|quick ?assist|screen ?connect|remote (desktop|access|support)|allow (remote|access)|install (this|our) (app|software|program|tool)|download (this|our) (app|software|tool))/i.test(lower)) {
    add('remote-access', 'It asks to control your computer', 'Never let someone you did not contact install remote-control software. They could see your bank, email and saved passwords.');
  }
  if (/(seed phrase|recovery phrase|12[- ]word|24[- ]word|verification code|one[- ]time code|2fa code|security code|pin code)/i.test(lower) && /(send|share|give|provide|tell|forward|read out|enter|type)/i.test(lower)) {
    add('code-request', 'It asks for a secret code or recovery phrase', 'Real support staff never ask for your password, one-time code or wallet recovery phrase. Sharing a code can give someone access to your account.');
  }
  if (/(click here|verify (your )?(account|identity|information)|confirm (your )?(account|identity|details)|update your (payment|billing)|sign in to (confirm|verify)|re-?activate your account|unlock your account)/i.test(lower) || (/(https?:\/\/|www\.)/i.test(text) && /(urgent|account|verify|login|secure|gift|prize|refund)/i.test(lower))) {
    add('phishing-link', 'It pushes you to open a link and sign in', 'A link in a message can lead to a fake website that copies the real login page. Type the website address yourself instead.');
  }
  if (/(act now|immediately|within \d+ (hours?|minutes?)|urgent|final warning|last chance|expires today|right away|do not delay|you will lose)/i.test(lower)) {
    add('urgency', 'It tries to rush you', 'Scammers want you to panic so you do not check the facts. Slow down and ask someone you trust.');
  }
  if (/(do not (tell|share)|don'?t (tell|share)|keep (this|it) (secret|confidential)|between us|do not contact your bank)/i.test(lower)) {
    add('secrecy', 'It asks you to keep it secret', 'Real companies never ask you to hide a payment or a problem from your family or your bank.');
  }
  if (/(congratulations|you (have )?won|cash prize|lottery|free gift|claim your prize|selected as a winner)/i.test(lower) && /(fee|pay|claim|click|gift card|bank)/i.test(lower)) {
    add('fake-prize', 'It promises a prize or refund you did not expect', 'A surprise prize that needs a fee or payment is almost always a scam.');
  }
  if (/(password|credit card|card number|social security|ssn|bank account|routing number)/i.test(lower) && /(send|enter|confirm|provide|reply with|fill (in|out)|share)/i.test(lower)) {
    add('personal-data', 'It asks for private information in a message', 'Real companies do not ask for passwords, card numbers or Social Security numbers by email or text.');
  }
  if (/(if you (do not|don'?t)|unless you).{0,40}(reply|call|pay|confirm|click)/i.test(lower)) {
    add('threat', 'It threatens a bad result if you do not reply', 'Threats are used to scare people into paying or sharing information. Check the claim through an official phone number or website.');
  }

  flags.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
  const high = flags.filter((f) => f.severity === 'high').length;
  let level = 'none';
  let summary = 'No common scam signs were found in this text. That does not prove it is safe. Think before you click, pay or share a code.';
  if (high >= 2 || (high >= 1 && flags.length >= 2)) {
    level = 'high';
    summary = 'This message has several warning signs of a scam. Do not send money, share codes, install anything or click links in it.';
  } else if (flags.length) {
    level = 'caution';
    summary = 'This message has a warning sign. Be careful. Check it another way before you act.';
  }
  const steps = [
    'Stop and do not reply, pay, click links or install anything yet.',
    'Open the company website or app yourself by typing its address. Do not use a link or phone number from the message.',
    'Call the company using the phone number on your bank card, bill or the official website.',
    'Ask a family member or friend you trust to look at the message with you. Family Assist can help.',
    'If you already sent money or shared a code, contact your bank right away. In the United States you can report fraud to the FTC at ReportFraud.ftc.gov.',
  ];
  return {
    ok: true,
    level,
    flags,
    summary,
    steps,
    highCount: high,
    disclaimer: 'Scam Alert Translator uses simple local checks on this computer. It cannot catch every scam and can warn about honest messages. A result does not prove that a message is safe or unsafe.',
  };
}

function scamAiPrompt(text, flags = []) {
  const trimmed = String(text || '').trim().slice(0, 4000);
  const labels = (flags || []).map((f) => f.title).join('; ');
  return `I approved sending this message text to Satrine AI for a simple scam check. Explain the warning signs in plain words and tell me what to do next. Do not ask for any password, code or personal information.\n\nLocal check found: ${labels || 'no common signs'}.\n\nMessage text:\n${trimmed}`;
}

// ---------------------------------------------------------------------------
// Where Was I? (local history assistant)
// ---------------------------------------------------------------------------
const HISTORY_RANGES = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['week', 'Last 7 days'],
  ['month', 'Last 30 days'],
  ['all', 'Any time'],
];

function startOfLocalDay(now) {
  const d = new Date(Number(now) || Date.now());
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function historyRangeBounds(when, now = Date.now()) {
  const today = startOfLocalDay(now);
  const day = 24 * 60 * 60 * 1000;
  if (when === 'today') return { from: today, to: today + day };
  if (when === 'yesterday') return { from: today - day, to: today };
  if (when === 'week') return { from: today - 6 * day, to: today + day };
  if (when === 'month') return { from: today - 29 * day, to: today + day };
  return { from: 0, to: Infinity };
}

function historyRangeLabel(when) {
  const found = HISTORY_RANGES.find(([id]) => id === when);
  return found ? found[1] : 'Any time';
}

/** Search local history by words and a simple date range. Private visits are never stored in history. */
function whereWasISearch(history, { query = '', when = 'all', now = Date.now(), limit = 50 } = {}) {
  const terms = String(query || '').toLowerCase().split(/\s+/).map((t) => t.trim()).filter(Boolean);
  const bounds = historyRangeBounds(when, now);
  const rows = [];
  for (const item of Array.isArray(history) ? history : []) {
    if (!item || !item.url) continue;
    const at = Number(item.visitedAt || item.at || 0);
    if (at < bounds.from || at >= bounds.to) continue;
    const hay = `${item.title || ''} ${item.url || ''}`.toLowerCase();
    if (terms.length && !terms.every((term) => hay.includes(term))) continue;
    rows.push({
      id: String(item.id || `${at}-${item.url}`),
      title: String(item.title || item.url),
      url: String(item.url),
      visitedAt: at,
    });
  }
  rows.sort((a, b) => b.visitedAt - a.visitedAt);
  return rows.slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
}

/** Turn a sentence like "I was looking at a recipe yesterday" into search settings. */
function parseHistoryQuestion(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  if (!/(where was i|what (website|page) was i|i was (looking|reading|visiting|researching|browsing|on|at)|find (a |the )?(page|website|site) i (visited|saw|was|read)|remember (a |the )?(page|website|site))/i.test(raw)) return null;
  let when = 'all';
  if (/\byesterday\b/i.test(raw)) when = 'yesterday';
  else if (/\btoday\b/i.test(raw)) when = 'today';
  else if (/\b(this|last) week\b/i.test(raw)) when = 'week';
  else if (/\b(this|last) month\b/i.test(raw)) when = 'month';
  let q = raw
    .replace(/\b(where was i|what (website|page) was i (looking at|reading|on|visiting)|i was (looking at|reading about|reading|visiting|researching|browsing|on|at))\b/gi, ' ')
    .replace(/\b(find|can you find|help me find|remember)\b/gi, ' ')
    .replace(/\b(a|an|the|some|few|website|page|site|about|please|earlier|recently|once)\b/gi, ' ')
    .replace(/\b(yesterday|today|this week|last week|this month|last month)\b/gi, ' ')
    .replace(/[?!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { query: q, when };
}

function whereWasIReply(history, input, { now = Date.now() } = {}) {
  const parsed = parseHistoryQuestion(input);
  if (!parsed) return null;
  const rows = whereWasISearch(history, { query: parsed.query, when: parsed.when, now, limit: 5 });
  const whenLabel = historyRangeLabel(parsed.when).toLowerCase();
  const topic = parsed.query ? `about “${parsed.query}”` : '';
  if (!rows.length) {
    return `I could not find a page ${topic}${parsed.when === 'all' ? '' : ` from ${whenLabel}`} in your local history on this computer. Private tabs never appear in history. Open History (Ctrl+H) or Satrine Rescue to check closed tabs.`;
  }
  const lines = rows.map((item, index) => `${index + 1}. ${item.title} — ${item.url}`);
  return `I found ${rows.length} page${rows.length === 1 ? '' : 's'} ${topic}${parsed.when === 'all' ? '' : ` from ${whenLabel}`} in your local history:\n\n${lines.join('\n')}\n\nOpen History or the Where Was I? tool to open one. I used only history stored on this computer.`;
}

// ---------------------------------------------------------------------------
// Talk to Satrine voice command parsing
// ---------------------------------------------------------------------------
function parseVoiceCommand(transcript) {
  const text = String(transcript || '').replace(/\s+/g, ' ').trim();
  const lower = text.toLowerCase().replace(/[.!?]+$/g, '').trim();
  if (!lower) return { kind: 'none', text: '' };
  if (/^(stop|cancel|stop listening|stop voice|quiet)$/.test(lower)) return { kind: 'stop', text };
  if (/^(help|open help|help me|i need help|open support|help and support)$/.test(lower)) return { kind: 'help', text };
  if (/^(what just happened|what happened|why did that happen|what was that)$/.test(lower)) return { kind: 'what', text };
  if (/^(explain (this |the )?(error|problem)|why (is|did) (this|the) (page|website) (not|fail))/.test(lower)) return { kind: 'rescue', text };
  if (/^(summari[sz]e|summary|key points|main points)( this| the)?( page| website)?$/.test(lower)) {
    return { kind: 'ai', prompt: 'Summarize this page in a few short bullet points.', text };
  }
  let match = /^(?:find|search for|look for)\s+(?:my\s+)?(?:bookmark|favorite|favourite|saved)s?(?:\s+(?:for|about|called))?\s+(.+)$/i.exec(text);
  if (match) return { kind: 'bookmark', query: match[1].trim(), text };
  match = /^(?:open|go to|visit|take me to)\s+(.+)$/i.exec(text);
  if (match) return { kind: 'open', target: match[1].trim(), text };
  match = /^(?:search(?:\s+(?:the web|satine))?\s+for|search|look up|find)\s+(.+)$/i.exec(text);
  if (match) return { kind: 'search', query: match[1].trim(), text };
  if (/^(ask|tell me|what|how|why|who|when|where|can you|explain|is |are |do |does )\b/i.test(lower)) {
    return { kind: 'ai', prompt: text, text };
  }
  return { kind: 'search', query: text, text };
}

// ---------------------------------------------------------------------------
// Printable Help Center
// ---------------------------------------------------------------------------
function printableGuides() {
  return [
    {
      id: 'open-websites', title: 'How to open websites', icon: 'globe',
      intro: 'Use the address bar at the top of the window for a web address or search words.',
      steps: [
        'Click the long box at the top of the window. It shows “Search with Satine or enter an address”.',
        'Type the website address, for example example.com, or type words you want to find.',
        'Press Enter on the keyboard, or click the arrow at the right if you see one.',
        'Wait for the page to load. The title appears in the tab at the top.',
        'To go back, click the Back arrow at the top left, or press Alt and the Left arrow.',
      ],
    },
    {
      id: 'save-passwords', title: 'How to save passwords', icon: 'lock',
      intro: 'Satrine Vault saves logins on this computer and fills them for you on the real website.',
      steps: [
        'Sign in to a website in a normal tab. Type your user name and password as usual.',
        'After you sign in, Satrine may ask “Save password?”. Click Save password.',
        'The first time, create a master password with at least 8 characters. Keep it private.',
        'To see saved logins, open the menu and choose Password Vault, or click Passwords in Easy Mode.',
        'Enter your master password to unlock the vault. Never share your master password with anyone.',
      ],
    },
    {
      id: 'log-in', title: 'How to log into websites', icon: 'check',
      intro: 'Let Satrine fill your saved login when the website matches.',
      steps: [
        'Open the website yourself by typing its address in the address bar.',
        'Click the user name or password box on the sign-in page.',
        'If you saved this login, Satrine Vault fills it in. If you have more than one saved account, choose the one you want.',
        'Click the website’s Sign in button.',
        'If you forgot your password, open Help & Support and choose Forgotten password help.',
      ],
    },
    {
      id: 'find-downloads', title: 'How to find downloads', icon: 'download',
      intro: 'The Downloads list shows every file you downloaded, with large buttons that are easy to click.',
      steps: [
        'Open the menu and choose Show Downloads, or press Ctrl and J. In Easy Mode, click Downloads.',
        'Find the file in the list. Pictures, Documents, Videos and Music are grouped by type.',
        'Click Open File to open it, or Show in Folder to see where it is saved.',
        'If a download did not finish, click Try Again.',
        'Click Remove from List to hide an old item. This does not delete the file from your computer.',
      ],
    },
    {
      id: 'save-favorites', title: 'How to save favorite websites', icon: 'star',
      intro: 'Favorites (bookmarks) keep websites you use often one click away.',
      steps: [
        'Open the website you want to keep.',
        'Click the star in the address bar, or press Ctrl and D. The star turns gold.',
        'Open Bookmarks to rename it, choose a letter icon, move it up or down, or mark “Show on my homepage”.',
        'Favorites marked “Show on my homepage” appear on the New Tab page and the Easy Mode home screen.',
        'To remove a favorite, click the trash button in Bookmarks. You can undo this right away.',
      ],
    },
    {
      id: 'bigger-text', title: 'How to increase text size', icon: 'search',
      intro: 'You can make text and buttons larger in a few clicks.',
      steps: [
        'Open Help & Support, then choose Reading Comfort.',
        'Click SMALL, NORMAL, LARGE or EXTRA LARGE. The change is shown at once.',
        'Turn on Readable font or Comfortable spacing if words are hard to read.',
        'For one website only, press Ctrl and + together to zoom in. Press Ctrl and 0 to go back.',
        'Choose Easy Mode in Settings for bigger buttons and a simpler home screen.',
      ],
    },
    {
      id: 'recover-tabs', title: 'How to recover closed tabs', icon: 'clock',
      intro: 'Closed a tab by mistake? You can open it again.',
      steps: [
        'Open the menu and choose Satrine Rescue, or press F1 and choose Satrine Rescue.',
        'Click Restore closed tabs. The tab opens again.',
        'To bring back all normal tabs from your last session, click Restore previous session.',
        'If a bookmark disappeared, click Recover bookmarks.',
        'For a recent action, look for the Undo button in the message at the bottom of the window.',
      ],
    },
    {
      id: 'spot-scams', title: 'How to recognize suspicious websites', icon: 'shield',
      intro: 'Slow down if a website or message tries to scare you or rush you.',
      steps: [
        'Check the address bar. A real company name is usually before the first slash, with a lock icon for HTTPS.',
        'Be careful of messages that say your account will be closed today, ask for gift cards, or show a phone number to call.',
        'Never share a password, one-time code or remote-control app with someone who contacted you.',
        'If Satrine Safe Browsing shows a warning, click Go back to safety.',
        'Use Scam Alert Translator in Help & Support to check a suspicious message. It cannot catch every scam.',
      ],
    },
    {
      id: 'use-ai', title: 'How to use Satrine AI', icon: 'spark',
      intro: 'Satrine AI answers questions and explains pages in simple words.',
      steps: [
        'Click the Satrine AI button at the top right, or press Alt and A.',
        'Type a short question in the box at the bottom of the side panel, then press Enter.',
        'Use “Summarize page” or “Key points” to understand the page open now.',
        'Choose a question from “Common questions...” for offline answers built on this computer.',
        'Never type passwords, card numbers or verification codes into any chat. Satrine AI never asks for them.',
      ],
    },
    {
      id: 'contact-support', title: 'How to contact support', icon: 'info',
      intro: 'Satrine has no telephone hotline. Scammers sometimes pretend to be support and show a phone number.',
      steps: [
        'For built-in help, press F1 or open Help & Support. Read the common questions or printable guides.',
        'For browser problems, open Satrine Rescue and follow the step-by-step guides.',
        'For a forgotten website password, use Forgotten Password Assistant. Never pay someone to recover an account.',
        'Ask a family member or friend you trust to help. Family Assist lets you choose what they may see.',
        'If someone calls and says they are Satrine or computer support, hang up. Satrine never calls you.',
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Automatic preference learning (only suggests; never changes settings alone)
// ---------------------------------------------------------------------------
function experienceSuggestions({ settings = {}, stats = {}, history = [], dismissed = [] } = {}) {
  const skip = new Set((Array.isArray(dismissed) ? dismissed : []).map(String));
  const out = [];
  if (settings.experienceLearning === false) return out;
  const zoomCount = Number(stats.zoomInCount) || 0;
  if (zoomCount >= 3 && settings.textSize === 'normal' && !skip.has('text-size')) {
    out.push({
      id: 'text-size', kind: 'text-size', title: 'You often make pages bigger. Keep larger text on every website?',
      detail: 'Satrine counted three zoom-ins. It will not change your text size unless you choose Keep larger text.',
      acceptLabel: 'Keep larger text', dismissLabel: 'Not now', value: 'large',
    });
  }
  const easySwitches = Number(stats.easyModeSwitches) || 0;
  if (easySwitches >= 2 && settings.experienceMode !== 'easy' && !skip.has('easy-mode')) {
    out.push({
      id: 'easy-mode', kind: 'easy-mode', title: 'You use Easy Mode often. Keep Easy Mode on?',
      detail: 'Easy Mode has larger buttons, a simple home screen and a clear bar of help buttons. Your tabs, favorites and passwords stay the same.',
      acceptLabel: 'Keep Easy Mode on', dismissLabel: 'Not now', value: 'easy',
    });
  }
  const counts = new Map();
  for (const item of Array.isArray(history) ? history : []) {
    if (!item || !/^https?:/i.test(String(item.url || ''))) continue;
    let host = '';
    try { host = new URL(item.url).hostname.replace(/^www\./i, '').toLowerCase(); } catch (_) { continue; }
    if (!host) continue;
    const entry = counts.get(host) || { host, count: 0, title: String(item.title || host), url: String(item.url) };
    entry.count += 1;
    entry.title = item.title || entry.title;
    entry.url = item.url || entry.url;
    counts.set(host, entry);
  }
  const bookmarked = new Set((Array.isArray(settings.__bookmarkedHosts) ? settings.__bookmarkedHosts : []).map(String));
  const frequent = [...counts.values()].filter((e) => e.count >= 3 && !bookmarked.has(e.host)).sort((a, b) => b.count - a.count || a.host.localeCompare(b.host))[0];
  if (frequent && !skip.has(`favorite:${frequent.host}`)) {
    out.push({
      id: `favorite:${frequent.host}`, kind: 'favorite', host: frequent.host, url: frequent.url, title: frequent.title,
      heading: `You visit ${frequent.host} often. Add it to your homepage favorites?`,
      detail: `Satrine counted ${frequent.count} visits in your local history. It will not add a favorite unless you choose Add favorite.`,
      acceptLabel: 'Add favorite', dismissLabel: 'Not now',
    });
  }
  return out.slice(0, 3);
}

function bookmarkIconFor(bookmark = {}) {
  const raw = String(bookmark.icon || '').trim().slice(0, 2);
  if (raw) return raw.toUpperCase();
  const title = String(bookmark.title || bookmark.url || '?').replace(/^https?:\/\/(www\.)?/i, '').trim();
  const match = title.match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : '#';
}

function isVaultInactive(lastActivityAt, now, minutes) {
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins <= 0) return false;
  const last = Number(lastActivityAt);
  if (!Number.isFinite(last) || last <= 0) return false;
  return Number(now) - last >= mins * 60 * 1000;
}

// ---------------------------------------------------------------------------
// Built-in Easy Mode / dashboard quick shortcuts
// ---------------------------------------------------------------------------
const QUICK_CARD_DEFS = [
  { id: 'email', label: 'My Email', icon: 'mail', hint: 'Add your email' },
  { id: 'bank', label: 'My Bank', icon: 'lock', hint: 'Add your bank' },
  { id: 'shopping', label: 'Shopping', icon: 'star', hint: 'Find shops' },
  { id: 'family', label: 'Family and Friends', icon: 'globe', hint: 'Open your family shortcuts' },
  { id: 'news', label: 'News', icon: 'info', hint: 'Read today’s news' },
  { id: 'weather', label: 'Weather', icon: 'sun', hint: 'See the weather' },
  { id: 'calendar', label: 'My Calendar', icon: 'calendar', hint: 'Open calendar' },
  { id: 'help', label: 'Help & Support', icon: 'info', hint: 'Get simple help' },
];

function parseWeatherResponse(payload) {
  try {
    const current = payload && payload.current ? payload.current : {};
    const temp = Number(current.temperature_2m);
    const code = Number(current.weather_code);
    if (!Number.isFinite(temp)) return null;
    const labels = {
      0: 'Clear sky', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog',
      51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain',
      71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy showers',
      95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm',
    };
    return { tempC: Math.round(temp), code: Number.isFinite(code) ? code : -1, summary: labels[code] || 'Current weather' };
  } catch (_) { return null; }
}

module.exports = {
  DOWNLOAD_CATEGORIES,
  downloadCategory,
  friendlyDownload,
  canRetryDownload,
  ACTIVITY_KINDS,
  describeActivity,
  cleanActivity,
  scamAnalysis,
  scamAiPrompt,
  HISTORY_RANGES,
  historyRangeBounds,
  historyRangeLabel,
  whereWasISearch,
  parseHistoryQuestion,
  whereWasIReply,
  parseVoiceCommand,
  printableGuides,
  experienceSuggestions,
  bookmarkIconFor,
  isVaultInactive,
  QUICK_CARD_DEFS,
  parseWeatherResponse,
};
