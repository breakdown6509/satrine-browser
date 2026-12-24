'use strict';

// Google's OAuth sign-in pages ("Continue with Google" for another website) do not finish inside
// Satrine: Google serves the page, but it does not hand the account back to the website. Plain
// Google sign-in pages (for example Gmail or a Google account login) still work. This module
// finds the OAuth pages and starts the installed Chrome or Edge with the page where sign-in
// began, so the user can finish there.

const fs = require('fs');
const { spawn } = require('child_process');

const ACCOUNTS_HOST = 'accounts.google.com';
const OAUTH_PATH_RE = /^\/(?:o\/oauth2\/(?:v2\/)?auth|signin\/oauth)(?:\/|$)/i;
const MAX_CONTINUE_DEPTH = 2;

function parseUrl(rawUrl) {
  try { return new URL(String(rawUrl || '')); } catch (_) { return null; }
}

function isOAuthPath(pathname) {
  return OAUTH_PATH_RE.test(String(pathname || ''));
}

function isOAuthFlow(parsed) {
  const flow = parsed.searchParams.get('flowName') || parsed.searchParams.get('flow') || '';
  return /^GeneralOAuth/i.test(flow);
}

/** The URL carries an OAuth address in its continue (or continue_url) parameter. */
function hasOAuthContinue(parsed, depth) {
  if (depth > MAX_CONTINUE_DEPTH) return false;
  for (const key of ['continue', 'continue_url']) {
    const value = parsed.searchParams.get(key);
    if (!value) continue;
    const inner = parseUrl(value);
    if (!inner || inner.protocol !== 'https:' || inner.username || inner.password) continue;
    if (inner.hostname.toLowerCase() !== ACCOUNTS_HOST) continue;
    if (isOAuthPath(inner.pathname) || isOAuthFlow(inner)) return true;
    if (hasOAuthContinue(inner, depth + 1)) return true;
  }
  return false;
}

/**
 * True only for a Google OAuth sign-in page ("Continue with Google" for another website).
 * Plain Google sign-in pages (continue pointing at a Google service, flowName=GlifWebSignIn),
 * account recovery pages and non-Google pages return false.
 */
function isGoogleOAuthSignInUrl(rawUrl) {
  const parsed = parseUrl(rawUrl);
  if (!parsed || parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.hostname.toLowerCase() !== ACCOUNTS_HOST) return false;
  if (isOAuthPath(parsed.pathname)) return true;
  if (isOAuthFlow(parsed)) return true;
  return hasOAuthContinue(parsed, 0);
}

function isGoogleHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === ACCOUNTS_HOST || host === 'google.com' || host.endsWith('.google.com')
    || host === 'accounts.youtube.com' || host.endsWith('.youtube.com');
}

/** The https page where the sign-in began (the site's own page), or '' when it is not usable. */
function signInStartPage(rawUrl) {
  const parsed = parseUrl(rawUrl);
  if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
  if (isGoogleHost(parsed.hostname)) return '';
  return parsed.toString();
}

/**
 * What the Google sign-in bar shows for the active tab: null when the tab is not on a Google
 * OAuth sign-in page. The buttons open the page where sign-in started (for example the GitHub
 * login page), or the current page when there is no usable earlier page.
 */
function googleSignInBar(startUrl, currentUrl, browsers = []) {
  if (!isGoogleOAuthSignInUrl(currentUrl)) return null;
  const start = signInStartPage(startUrl);
  return {
    targetUrl: start || String(currentUrl),
    browsers: (Array.isArray(browsers) ? browsers : [])
      .filter((browser) => browser && browser.id && browser.name)
      .map((browser) => ({ id: browser.id, name: browser.name })),
  };
}

const BROWSER_DEFS = [
  { id: 'chrome', name: 'Chrome', envKey: 'SATRINE_CHROME_PATH' },
  { id: 'edge', name: 'Edge', envKey: 'SATRINE_EDGE_PATH' },
];

function joinPath(base, ...parts) {
  return [String(base || '').replace(/[\\/]+$/, ''), ...parts].join('\\');
}

/** Where Chrome or Edge may be installed on this computer. Empty values are skipped. */
function browserCandidatePaths(id, platform, env) {
  const e = env || {};
  if (platform === 'win32') {
    const local = e.LOCALAPPDATA;
    const pf = e.ProgramFiles;
    const pf86 = e['ProgramFiles(x86)'];
    if (id === 'chrome') {
      return [pf && joinPath(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        pf86 && joinPath(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        local && joinPath(local, 'Google', 'Chrome', 'Application', 'chrome.exe')];
    }
    return [pf86 && joinPath(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      pf && joinPath(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      local && joinPath(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe')];
  }
  if (platform === 'darwin') {
    const base = id === 'chrome' ? 'Google Chrome.app/Contents/MacOS/Google Chrome' : 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
    return [`/Applications/${base}`];
  }
  return id === 'chrome' ? ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'] : ['/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable'];
}

/** Installed Chrome and Edge, found by their usual program paths. */
function installedBrowsers({ platform = process.platform, env = process.env, existsSync = fs.existsSync } = {}) {
  const found = [];
  for (const def of BROWSER_DEFS) {
    const override = env && env[def.envKey] ? String(env[def.envKey]) : '';
    const candidates = override ? [override] : browserCandidatePaths(def.id, platform, env || {});
    const path = candidates.find((item) => item && existsSync(item));
    if (path) found.push({ id: def.id, name: def.name, path });
  }
  return found;
}

/**
 * Open an https page in an installed Chrome or Edge. Other browsers are never started. When
 * SATRINE_OPEN_BROWSER_LOG is set (tests only), the request goes to that file instead of starting
 * a real browser window.
 */
function openInInstalledBrowser(browserId, targetUrl, {
  browsers = [], spawnFn = spawn, env = process.env, existsSync = fs.existsSync,
} = {}) {
  const parsed = parseUrl(targetUrl);
  if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { ok: false, error: 'Only a secure web page can open in another browser.' };
  }
  const entry = (Array.isArray(browsers) ? browsers : []).find((item) => item && item.id === String(browserId || ''));
  if (!entry || !entry.path) return { ok: false, error: 'That browser was not found on this computer.' };
  const url = parsed.toString();
  const logFile = env && env.SATRINE_OPEN_BROWSER_LOG ? String(env.SATRINE_OPEN_BROWSER_LOG) : '';
  if (logFile) {
    try {
      fs.appendFileSync(logFile, `${JSON.stringify({ browser: entry.id, name: entry.name, url })}\n`);
    } catch (err) {
      return { ok: false, error: `Could not record the browser request: ${err.message}` };
    }
    return { ok: true, browser: entry.id, name: entry.name, url };
  }
  if (!existsSync(entry.path)) {
    return { ok: false, error: `${entry.name} was not found on this computer.` };
  }
  try {
    const child = spawnFn(entry.path, [url], { detached: true, stdio: 'ignore' });
    if (child && typeof child.unref === 'function') child.unref();
    if (child && typeof child.on === 'function') child.on('error', () => {});
  } catch (err) {
    return { ok: false, error: `Could not start ${entry.name}: ${err.message}` };
  }
  return { ok: true, browser: entry.id, name: entry.name, url };
}

module.exports = {
  isGoogleOAuthSignInUrl,
  signInStartPage,
  googleSignInBar,
  browserCandidatePaths,
  installedBrowsers,
  openInInstalledBrowser,
};
