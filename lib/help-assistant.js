'use strict';

/*
 * Plain-language helpers for the Forgotten Password Assistant and Satrine AI Simple Help.
 * These replies are built locally, use short sentences and never ask for secrets.
 */

const RECOVERY_SITES = [
  { domains: ['google.com', 'gmail.com', 'youtube.com'], name: 'Google or Gmail', loginUrl: 'https://accounts.google.com/', recoveryUrl: 'https://accounts.google.com/signin/recovery', note: 'Look for "Forgot password?" on the Google sign-in page.' },
  { domains: ['microsoft.com', 'outlook.com', 'live.com', 'hotmail.com', 'msn.com', 'office.com', 'xbox.com'], name: 'Microsoft or Outlook', loginUrl: 'https://account.microsoft.com/', recoveryUrl: 'https://account.live.com/password/reset', note: 'Choose "Forgot password?" on the Microsoft sign-in page.' },
  { domains: ['yahoo.com', 'ymail.com'], name: 'Yahoo', loginUrl: 'https://login.yahoo.com/', recoveryUrl: 'https://login.yahoo.com/account/challenge/username', note: 'Choose "Trouble signing in?" on the Yahoo sign-in page.' },
  { domains: ['apple.com', 'icloud.com'], name: 'Apple', loginUrl: 'https://www.apple.com/', recoveryUrl: 'https://iforgot.apple.com/', note: 'Use the official Apple password reset page.' },
  { domains: ['facebook.com', 'fb.com'], name: 'Facebook', loginUrl: 'https://www.facebook.com/login', recoveryUrl: 'https://www.facebook.com/login/identify', note: 'Choose "Forgot password?" on the Facebook login page.' },
  { domains: ['amazon.com', 'amazon.co.uk', 'amazon.ca'], name: 'Amazon', loginUrl: 'https://www.amazon.com/', recoveryUrl: 'https://www.amazon.com/ap/forgotpassword', note: 'Choose "Forgot your password?" on the Amazon sign-in page.' },
  { domains: ['paypal.com'], name: 'PayPal', loginUrl: 'https://www.paypal.com/', recoveryUrl: 'https://www.paypal.com/signin/help', note: 'Choose "Having trouble logging in?" on the PayPal sign-in page.' },
  { domains: ['instagram.com'], name: 'Instagram', loginUrl: 'https://www.instagram.com/', recoveryUrl: 'https://www.instagram.com/accounts/password/reset/', note: 'Choose "Forgot password?" on the Instagram login page.' },
  { domains: ['netflix.com'], name: 'Netflix', loginUrl: 'https://www.netflix.com/login', recoveryUrl: 'https://www.netflix.com/loginhelp', note: 'Choose "Forgot password?" on the Netflix sign-in page.' },
  { domains: ['github.com'], name: 'GitHub', loginUrl: 'https://github.com/login', recoveryUrl: 'https://github.com/password_reset', note: 'Choose "Forgot password?" on the GitHub sign-in page.' },
];

function hostOnly(input) {
  let value = String(input || '').trim().toLowerCase();
  if (!value) return '';
  if (value.includes('://')) {
    try { value = new URL(value).hostname; } catch (_) { return ''; }
  } else if (value.includes('/')) {
    value = value.split('/')[0];
  }
  value = value.replace(/^www\./, '').replace(/\.$/, '');
  if (!value || value.length > 253 || !/^[a-z0-9.-]+$/.test(value) || !value.includes('.')) return '';
  return value;
}

function domainMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function officialRecoveryFor(input) {
  const host = hostOnly(input);
  if (!host) return null;
  const known = RECOVERY_SITES.find((site) => site.domains.some((domain) => domainMatches(host, domain)));
  if (known) {
    return {
      host,
      name: known.name,
      loginUrl: known.loginUrl,
      recoveryUrl: known.recoveryUrl,
      note: known.note,
      known: true,
    };
  }
  const display = host;
  return {
    host,
    name: display,
    loginUrl: `https://${host}/`,
    recoveryUrl: '',
    note: 'Open the website yourself and look for "Forgot password?", "Can\'t sign in?" or "Trouble signing in?".',
    known: false,
  };
}

/**
 * Build a friendly recovery guide. Pass entries that contain only usernames (never passwords).
 */
function buildRecoveryGuide({ input = '', entries = [] } = {}) {
  const info = officialRecoveryFor(input);
  if (!info) {
    return { ok: false, error: 'Enter the website address, for example gmail.com or your bank name.' };
  }
  const usernames = [...new Set((entries || []).map((entry) => String(entry.username || '').trim()).filter(Boolean))];
  const steps = [];
  steps.push(`Open ${info.name} in a normal tab. Type the website address yourself, or use the official button below.`);
  if (usernames.length) {
    steps.push(`Try one of your saved user names: ${usernames.join(', ')}. You can use "Autofill login" on this page when the sign-in form is open.`);
  } else {
    steps.push('Type the email address or user name you think you used. If you are not sure, try another email address you own.');
  }
  steps.push(info.known && info.recoveryUrl
    ? `On the sign-in page, choose "Forgot password?" or "Can't sign in?". If you do not see it, use the official recovery page button below.`
    : 'On the sign-in page, choose "Forgot password?", "Can\'t sign in?" or "Trouble signing in?".');
  steps.push('Follow the steps the website shows. It may send a code to your email or phone. Enter that code only on the official website.');
  steps.push('Choose a new password that you have not used on other websites. Satrine can offer to save it in your Password Vault.');
  steps.push('If you did not ask to reset this password, do not continue. Contact the company using its official support page.');
  return {
    ok: true,
    host: info.host,
    name: info.name,
    known: info.known,
    loginUrl: info.loginUrl,
    recoveryUrl: info.recoveryUrl,
    officialNote: info.note,
    usernames,
    hasSavedLogin: usernames.length > 0,
    steps,
    safetyNotes: [
      'Satrine never bypasses two-step verification, security checks or a website\'s recovery rules.',
      'A real company will never ask for your password or verification code by email, text or a phone call.',
      'Satrine AI and Family Assist helpers never need your password or verification code.',
    ],
  };
}

const SIGN_OFF = 'Never share your password or verification code with Satrine AI or anyone who contacts you.';

function simpleReplyFor(question, ctx = {}) {
  const q = String(question || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!q) return null;
  const downloadDir = ctx.downloadDir ? ` The normal Downloads folder is: ${ctx.downloadDir}` : '';

  if (/(log|sign) ?in.*(email|e-mail|gmail|outlook|mail)|email.*(log|sign) ?in|check my email/.test(q)) {
    const site = /gmail|google/.test(q) ? 'Gmail' : /outlook|hotmail|microsoft/.test(q) ? 'Outlook' : /yahoo/.test(q) ? 'Yahoo' : 'your email website';
    return [
      `Here is how to log in to ${site}:`,
      '',
      `1. Open ${site} in a normal tab. Type the address yourself, for example ${/gmail|google/.test(q) ? 'mail.google.com' : /outlook|hotmail|microsoft/.test(q) ? 'outlook.com' : /yahoo/.test(q) ? 'mail.yahoo.com' : 'your email website'}.`,
      '2. Click "Sign in".',
      '3. Type your email address, then click "Next".',
      '4. Type your password. If your login is in Satrine Vault, click the password box and Satrine can fill it for you.',
      '5. Click "Sign in". If you forgot your password, open Help & Support, then choose Forgotten Password Assistant.',
      '',
      SIGN_OFF,
    ].join('\n');
  }

  if (/where.*(download|file)|download.*(go|went|missing|find)|find.*download/.test(q)) {
    return [
      'Here is how to find a download:',
      '',
      '1. Click the Downloads button in the toolbar. In Easy Mode, it is the large button labelled "Downloads".',
      '2. Find the file in the list.',
      '3. Click "Show in folder" to open the folder where it was saved.',
      '4. If you saved it somewhere else, look for the folder you chose in the Save window.',
      `5. You can also open the Downloads folder from the Start menu.${downloadDir}`,
      '',
      'If the file is not in the list, the download may not have finished. Try downloading it again.',
    ].join('\n');
  }

  if (/(save|bookmark).*(website|page|site)|how.*(save|bookmark)|bookmark.*page/.test(q)) {
    return [
      'Here is how to save a website:',
      '',
      '1. Open the website you want to save.',
      '2. Click the star in the address bar. It is next to the website address.',
      '3. You can also press Ctrl and D on the keyboard.',
      '4. The website is now in your bookmarks. Click "Bookmarks" in the toolbar to see it again.',
      '',
      'To remove a bookmark, click the star again.',
    ].join('\n');
  }

  if (/why.*(ask|asking|want|wanting).*(password)|website.*(ask|asking).*password|asking for my password/.test(q)) {
    return [
      'A website asks for your password to check that it is really you.',
      '',
      '1. Look at the address bar first. It should show the company\'s real address and a lock icon.',
      '2. If Satrine Safe Browsing shows a warning, do not type your password. Go back to safety.',
      '3. Type your password only on the real website. Satrine Vault can fill it for you when the address matches a saved login.',
      '4. Satrine AI will never ask for your password or verification code. Do not type them into a chat.',
      '',
      'If you are not sure why a page wants your password, close the tab and open the website by typing its address yourself.',
    ].join('\n');
  }

  if (/(make|get).*(text|font|writing).*(big|larger|bigger)|text.*(too small|bigger|larger)|font size|zoom/.test(q)) {
    return [
      'Here are two easy ways to make text bigger:',
      '',
      '1. Press Ctrl and + (the plus key) together to zoom in. Press Ctrl and 0 to go back to normal.',
      '2. Open Settings, then "Easy Mode and accessibility" (or type "text size" in the Settings search box). Choose a larger Text size or Interface scaling.',
      '3. Easy Mode already uses larger text and bigger buttons. You can switch to Easy Mode in Settings.',
      '',
      'If you cannot read the screen at all, ask someone you trust to help you set Text size to Extra large.',
    ].join('\n');
  }

  if (/back.*(website|page|site)|get back|went back|go back|previous (page|site|website)/.test(q)) {
    return [
      'Here is how to get back to the website you were visiting:',
      '',
      '1. Click the Back arrow at the top left of the window.',
      '2. You can also press Alt and the Left arrow key together.',
      '3. If you closed the tab, open Help & Support, then choose Satrine Rescue, and restore recently closed tabs.',
      '4. To find an older page, click History in the toolbar or press Ctrl and H.',
      '',
      'Tip: Bookmarks keep a website you use often. Click the star in the address bar to save it.',
    ].join('\n');
  }

  if (/why.*(warning|warned|alert|blocked)|seeing this warning|safety warning|unsafe/.test(q)) {
    const w = ctx.safety;
    if (w && w.title) {
      return [
        `You are seeing this warning: ${w.title}`,
        w.why || '',
        '',
        'What to do next:',
        '1. Click "Go back to safety". This is the safest choice.',
        ...(Array.isArray(w.advice) ? w.advice.slice(0, 2).map((line, idx) => `${idx + 2}. ${line}`) : []),
        '',
        'Only click "Continue anyway" if you are sure the website is real and you trust it.',
      ].join('\n');
    }
    return [
      'Satrine Safe Browsing shows a warning when a website or download looks risky.',
      '',
      'Common reasons are:',
      '- The address copies a trusted name but is not the real website (phishing).',
      '- A page pretends to be technical support and shows a phone number.',
      '- A download is a program that could harm your computer.',
      '- A sign-in page is not private or uses a strange address.',
      '',
      'What to do next:',
      '1. Click "Go back to safety" or cancel the download.',
      '2. Do not type passwords, card numbers or verification codes.',
      '3. If you need the company, type its real address in the address bar yourself.',
      '4. If you think the warning is wrong, ask someone you trust before you continue.',
    ].join('\n');
  }

  if (/how.*(use|open).*(password vault|vault)|password vault.*how|save.*password/.test(q)) {
    return [
      'Here is how Satrine Vault helps you:',
      '',
      '1. Click "Passwords" in Easy Mode, or open Help & Support, then "Password Vault".',
      '2. The first time, create a master password. It must have at least 8 characters. Keep it private.',
      '3. When you sign in on a website, Satrine offers to save the login.',
      '4. Next time, Satrine fills in the login only when the website address matches your saved login.',
      '5. Click "Lock vault" when you finish. Never share your master password with anyone.',
      '',
      'If you forgot a website password, open Help & Support, then choose Forgotten Password Assistant.',
    ].join('\n');
  }

  if (/forgot.*(website|site|login|account) password|can't remember.*password|cannot remember.*password|password recovery|reset.*website password/.test(q) && !/master/.test(q)) {
    return [
      'Here is how to recover a website login:',
      '',
      '1. Open Help & Support, then choose Forgotten Password Assistant.',
      '2. Type the website name, or use the website that is open now.',
      '3. Satrine checks your Password Vault for saved user names. It never shows saved passwords in the assistant.',
      '4. If a login is saved, open the website and click "Autofill login".',
      '5. If nothing is saved, use the official "Forgot password?" link on the website and follow its steps.',
      '',
      'Satrine never bypasses two-step verification or website security checks.',
    ].join('\n');
  }

  if (/easy mode|text too small|confus|overwhelm|too many buttons|simpl(e|er) browser|help.*lost|i am lost/.test(q)) {
    return [
      'Easy Mode makes Satrine simpler:',
      '',
      '1. Open Settings, then "Easy Mode and accessibility" (or type "browsing mode" in the Settings search box).',
      '2. Choose "Easy Mode".',
      '3. You will see larger text, bigger buttons and a simple bar with Home, Bookmarks, History, Downloads, Passwords, Settings and Help & Support.',
      '4. Your bookmarks, history, passwords and tabs are kept when you switch modes.',
      '',
      'You can switch back to Standard or Advanced Mode at any time.',
    ].join('\n');
  }

  if (/satrine ai|are you (a )?robot|what can you do|help me/.test(q) && q.length < 60) {
    return [
      'I can help you in simple words.',
      '',
      '1. Ask a short question, for example "Where did my download go?"',
      '2. You can also click a button in Help & Support for passwords, safety warnings or fixing problems.',
      '3. I will give you short steps, one at a time.',
      '',
      SIGN_OFF,
    ].join('\n');
  }

  return null;
}

module.exports = {
  RECOVERY_SITES,
  hostOnly,
  officialRecoveryFor,
  buildRecoveryGuide,
  simpleReplyFor,
};
