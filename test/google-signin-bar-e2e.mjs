// Google sign-in bar end-to-end check: on a Google OAuth sign-in page ("Continue with Google"
// for another website) Satrine shows a bar that says Google sign-in does not work in this browser
// and offers Chrome / Edge buttons. Plain Google sign-in pages show no bar.
//
// Runs against the development app (node test/google-signin-bar-e2e.mjs) or a packaged build:
//   SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" node test/google-signin-bar-e2e.mjs
// The browser buttons are not started for real: SATRINE_OPEN_BROWSER_LOG records each request.
// The check needs Internet access (github.com and accounts.google.com).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-google-bar-'));
const USER_DATA = path.join(TEST_ROOT, 'data');
const BROWSER_LOG = path.join(TEST_ROOT, 'open-browser.log');
fs.mkdirSync(USER_DATA, { recursive: true });
fs.writeFileSync(path.join(USER_DATA, 'settings.json'), JSON.stringify({
  welcomeSeen: true, firstRunComplete: true, torEnabled: false, vpnEnabled: false, blockAds: true,
}));

const OAUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=invalid-123&redirect_uri=https%3A%2F%2Fexample.com%2Fcb&response_type=code&scope=openid%20email';
const PLAIN_SIGNIN_URL = 'https://accounts.google.com/v3/signin/identifier?continue=https%3A%2F%2Faccounts.google.com%2F&flowName=GlifWebSignIn';

let fails = 0;
function check(ok, label) {
  if (!ok) fails += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
}

async function activeTab(app) {
  return app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed());
    if (!win) return null;
    let state = null;
    try { state = await win.webContents.executeJavaScript('window.satrine.getState()'); } catch (_) { return null; }
    if (!state) return null;
    const tab = (state.tabs || []).find((t) => t.id === state.activeTabId) || (state.tabs || [])[0];
    return tab ? { id: tab.id, url: tab.url, loading: Boolean(tab.loading), googleSignInBar: tab.googleSignInBar || null } : null;
  });
}

async function waitForTab(app, predicate, timeoutMs = 30000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await activeTab(app);
    if (last && predicate(last)) return last;
    await sleep(250);
  }
  return last;
}

async function gotoViaAddressBar(page, url) {
  const input = page.locator('#address-input');
  await input.fill(url);
  await input.press('Enter');
}

function barLog() {
  if (!fs.existsSync(BROWSER_LOG)) return [];
  return fs.readFileSync(BROWSER_LOG, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch (_) { return null; }
  }).filter(Boolean);
}

const env = { ...process.env, SATRINE_USER_DATA: USER_DATA, SATRINE_OPEN_BROWSER_LOG: BROWSER_LOG };
delete env.ELECTRON_RUN_AS_NODE;
delete env.SATRINE_E2E_EXE;
const opts = { cwd: ROOT, env, timeout: 60000 };
if (EXE) { opts.executablePath = EXE; opts.args = []; } else { opts.args = [ROOT]; }
const app = await electron.launch(opts);
try {
  const page = await app.firstWindow();
  await page.waitForSelector('#address-input', { timeout: 30000 });
  await sleep(1200);
  const banner = page.locator('#google-signin-banner');

  // 1. GitHub login page: no bar.
  await gotoViaAddressBar(page, 'https://github.com/login');
  let tab = await waitForTab(app, (t) => /^https:\/\/github\.com\/login/.test(t.url) && !t.loading, 45000);
  check(Boolean(tab && /github\.com\/login/.test(tab.url)), 'GitHub login page loads in the tab');
  check(await banner.evaluate((el) => el.hidden) === true, 'no Google sign-in bar on the GitHub login page');
  await sleep(1500);

  // 2. Real "Continue with Google" click: the tab goes to accounts.google.com and the bar shows.
  const clicked = await app.evaluate(async ({ webContents }) => {
    for (const wc of webContents.getAllWebContents()) {
      try {
        if (!/^https:\/\/github\.com\/login/.test(wc.getURL())) continue;
        return await wc.executeJavaScript(`(() => {
          const nodes = [...document.querySelectorAll('a, button, input[type="submit"]')];
          const el = nodes.find((n) => /continue with google/i.test((n.innerText || n.value || n.getAttribute('aria-label') || '').trim()));
          if (!el) return false;
          el.click();
          return true;
        })()`);
      } catch (_) { /* ignore */ }
    }
    return null;
  });
  check(clicked === true, 'Continue with Google link found and clicked on the GitHub login page');
  tab = clicked === true
    ? await waitForTab(app, (t) => /^https:\/\/accounts\.google\.com\//.test(t.url) && Boolean(t.googleSignInBar), 45000)
    : await activeTab(app);
  check(Boolean(tab && /^https:\/\/accounts\.google\.com\//.test(tab.url)), `tab moved to accounts.google.com (${tab ? tab.url.split('?')[0] : 'none'})`);
  let barState = tab && tab.googleSignInBar;
  check(Boolean(barState), 'active tab reports the Google sign-in bar on the OAuth page');
  check(Boolean(barState && /^https:\/\/github\.com\/(login|sessions\/social\/google\/initiate)/.test(barState.targetUrl)), `bar opens the GitHub page where sign-in began (${barState ? barState.targetUrl : 'none'})`);
  await sleep(1200);
  const visible = await banner.evaluate((el) => !el.hidden);
  check(visible === true, 'Google sign-in bar is visible on the OAuth sign-in page');
  const text = visible ? await banner.innerText() : '';
  if (visible && process.env.SHOT_PNG) await page.screenshot({ path: process.env.SHOT_PNG }).catch(() => {});
  check(/Google sign-in does not work in this browser\./.test(text), 'bar says: Google sign-in does not work in this browser.');
  check(/Open the sign-in page in Chrome or Edge to continue\./.test(text), 'bar tells the user to open the sign-in page in Chrome or Edge');
  const buttons = await banner.locator('[data-action="open-google-signin"]').evaluateAll((els) => els.map((el) => ({ browser: el.dataset.browser, label: el.innerText.trim(), name: el.textContent.trim() })));
  check(buttons.every((b) => ['chrome', 'edge'].includes(b.browser) && /^Open in (Chrome|Edge)$/.test(b.label)), `bar offers only Chrome and Edge buttons (${buttons.map((b) => b.label).join(', ') || 'none found'})`);
  if (!buttons.length) check(/No Chrome or Edge was found on this computer\./.test(text), 'bar says when no Chrome or Edge is installed');

  // 3. The button records the right browser and opens the GitHub login page (test log, no real browser).
  if (buttons.length) {
    const first = buttons[0];
    await banner.locator(`[data-action="open-google-signin"][data-browser="${first.browser}"]`).click();
    await sleep(900);
    const entries = barLog();
    const firstEntry = entries[0] || {};
    check(entries.length === 1 && firstEntry.browser === first.browser && /^https:\/\/github\.com\/(login|sessions\/social\/google\/initiate)/.test(firstEntry.url || ''), `${first.label} asks for ${first.browser} with the GitHub page where sign-in began (log: ${JSON.stringify(entries)})`);
    const toast = await page.locator('#toast').innerText().catch(() => '');
    check(new RegExp(`Opened the sign-in page in ${firstEntry.name || first.label.replace(/^Open in /, '')}\.`).test(toast), `a toast confirms the browser request (toast: ${JSON.stringify(toast)})`);
  }

  // 4. Plain Google sign-in page (the Google account login): no bar, page is not rejected.
  await gotoViaAddressBar(page, PLAIN_SIGNIN_URL);
  tab = await waitForTab(app, (t) => /^https:\/\/accounts\.google\.com\/v3\/signin\/identifier/.test(t.url) && !t.loading, 45000);
  check(Boolean(tab && /accounts\.google\.com\/v3\/signin\/identifier/.test(tab.url)), `plain Google sign-in page loads (${tab ? tab.url.split('?')[0] : 'none'})`);
  check(Boolean(tab && !tab.googleSignInBar), 'plain Google sign-in page has no Google sign-in bar');
  await sleep(1000);
  check(await banner.evaluate((el) => el.hidden) === true, 'bar stays hidden on the plain Google sign-in page');
  const plain = await app.evaluate(async ({ webContents }) => {
    for (const wc of webContents.getAllWebContents()) {
      try {
        if (!/^https:\/\/accounts\.google\.com\/v3\/signin\/identifier/.test(wc.getURL())) continue;
        return await wc.executeJavaScript(`(() => ({
          title: document.title,
          text: (document.body && document.body.innerText || '').slice(0, 4000),
          emailField: Boolean(document.querySelector('input[type="email"], input[name="identifier"]')),
        }))()`);
      } catch (_) { /* ignore */ }
    }
    return null;
  });
  check(Boolean(plain && /Google/.test(plain.title || '')), `plain sign-in page title is a Google page (${plain ? JSON.stringify(plain.title) : 'none'})`);
  check(!/may not be secure|not supported|not-supported/i.test((plain && plain.text) || ''), 'plain sign-in page is not the "browser may not be secure" block page');
  check(Boolean(plain && plain.emailField), 'plain sign-in page still shows the email field');

  // 5. Direct OAuth URL in a new tab (no earlier page): the bar falls back to the current page.
  await page.click('#new-tab-button');
  await sleep(800);
  await gotoViaAddressBar(page, OAUTH_URL);
  tab = await waitForTab(app, (t) => /^https:\/\/accounts\.google\.com\//.test(t.url) && Boolean(t.googleSignInBar), 45000);
  check(Boolean(tab && tab.googleSignInBar && /^https:\/\/accounts\.google\.com\//.test(tab.googleSignInBar.targetUrl)), 'direct OAuth URL in a new tab shows the bar with the current Google page as the target');
  await sleep(800);
  const directButtons = banner.locator('[data-action="open-google-signin"]');
  check((await directButtons.count()) > 0, 'the direct OAuth tab shows a Chrome or Edge button');
  await directButtons.first().click();
  await sleep(900);
  const entries = barLog();
  const last = entries[entries.length - 1];
  check(entries.length === 2 && Boolean(last) && /^https:\/\/accounts\.google\.com\//.test(last.url), `button opens the Google OAuth page when there is no earlier page (log: ${JSON.stringify(last)})`);

  console.log(`\n${fails ? 'FAILED' : 'ALL'} ${fails ? `${fails} CHECK(S) FAILED` : 'GOOGLE SIGN-IN BAR CHECKS PASSED'}`);
} catch (err) {
  fails += 1;
  console.error('CHECK ERROR:', err && err.stack ? err.stack : err);
  try { console.error('log tail:', fs.existsSync(path.join(USER_DATA, 'satrine.log')) ? fs.readFileSync(path.join(USER_DATA, 'satrine.log'), 'utf8').split(/\r?\n/).slice(-20).join('\n') : 'none'); } catch (_) { /* ignore */ }
} finally {
  try { await app.close(); } catch (_) { /* ignore */ }
  if (!fails) {
    try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  } else {
    console.log(`Test files kept at: ${TEST_ROOT}`);
  }
}
process.exit(fails ? 1 : 0);
