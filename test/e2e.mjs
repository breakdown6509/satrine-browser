import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'module';
import { execFileSync } from 'node:child_process';
import { createSideBySideHelpers } from './side-by-side-helpers.mjs';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright-core');
const initSqlJs = require('sql.js');
const { chromeBrandList } = require('../lib/user-agent.js');
const { generateTotp } = require('../lib/vault-lock.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TEST_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'satrine-e2e-'));
const E2E_EXE = process.env.SATRINE_E2E_EXE ? path.resolve(process.env.SATRINE_E2E_EXE) : null;
const E2E_PORTABLE = process.env.SATRINE_E2E_PORTABLE === '1';
const EXE_DIR = E2E_EXE ? path.dirname(E2E_EXE) : null;
// In portable mode the app must use SatrineData and Downloads next to its exe, not AppData or env overrides.
const USER_DATA = E2E_PORTABLE && EXE_DIR ? path.join(EXE_DIR, 'SatrineData') : path.join(TEST_ROOT, 'user-data');
const DOWNLOAD_DIR = E2E_PORTABLE && EXE_DIR ? path.join(EXE_DIR, 'Downloads') : path.join(TEST_ROOT, 'downloads');
const FAKE_LOCAL = path.join(TEST_ROOT, 'localappdata');
const FAKE_ROAMING = path.join(TEST_ROOT, 'roaming');

const DOWNLOAD_TEXT = 'Satrine download test file.\n';
const CHROME_FIXTURE = {
  roots: {
    bookmark_bar: {
      children: [
        { type: 'url', name: 'Chrome Fixture One', url: 'https://chrome-fixture.example/one' },
        {
          type: 'folder', name: 'Imported Folder', children: [
            { type: 'url', name: 'Chrome Fixture Two', url: 'https://chrome-fixture.example/two' },
          ],
        },
      ],
    },
    other: { children: [] },
    synced: { children: [] },
  },
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const TORRENT_MAGNET_TEXT = 'Satrine magnet torrent e2e payload.\n';
const TORRENT_FILE_TEXT = 'Satrine .torrent file e2e payload.\n';

function makeTestPdf() {
  const stream = 'BT /F1 18 Tf 20 100 Td (Satrine PDF Test) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((obj, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

async function loadTorrentTestTools() {
  // WebTorrent logs a long warning when the optional utp-native module is absent. Hide just that message.
  const originalWarn = console.warn;
  console.warn = (...args) => {
    if (args.length && typeof args[0] === 'string' && args[0].startsWith('WebTorrent: uTP not supported')) return;
    originalWarn.apply(console, args);
  };
  try {
    const [{ default: WebTorrent }, { Server }] = await Promise.all([
      import('webtorrent'),
      import('bittorrent-tracker'),
    ]);
    return { WebTorrent, Server };
  } finally {
    console.warn = originalWarn;
  }
}

async function writeChromeFixture() {
  const base = path.join(FAKE_LOCAL, 'Google', 'Chrome', 'User Data');
  const dir = path.join(base, 'Default');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(base, 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Work Profile' } } } }));
  fs.writeFileSync(path.join(dir, 'Bookmarks'), JSON.stringify(CHROME_FIXTURE, null, 2));
  const distDir = path.dirname(require.resolve('sql.js'));
  const SQL = await initSqlJs({ locateFile: (file) => path.join(distDir, file) });
  const db = new SQL.Database();
  const visitTime = Date.UTC(2026, 0, 2, 12, 0, 0);
  const chromeMicros = Math.round((visitTime + 11644473600000) * 1000);
  db.run(`
    CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER, hidden INTEGER DEFAULT 0);
    INSERT INTO urls VALUES
      (1, 'https://chrome-history.example/one', 'Chrome Fixture History', ${chromeMicros}, 0),
      (2, 'https://chrome-history.example/two', 'Chrome Fixture History Two', ${chromeMicros - 1000000}, 0);
  `);
  fs.writeFileSync(path.join(dir, 'History'), Buffer.from(db.export()));
  db.close();
}

async function writeFirefoxFixture() {
  const base = path.join(FAKE_ROAMING, 'Mozilla', 'Firefox');
  const profileDir = path.join(base, 'Profiles', 'e2e.default-release');
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(path.join(base, 'profiles.ini'), '[Profile0]\nName=e2e-default\nIsRelative=1\nPath=Profiles/e2e.default-release\nDefault=1\n');
  const distDir = path.dirname(require.resolve('sql.js'));
  const SQL = await initSqlJs({ locateFile: (file) => path.join(distDir, file) });
  const db = new SQL.Database();
  const ffVisit = Date.UTC(2026, 0, 3, 12, 0, 0);
  db.run(`
    CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_date INTEGER);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, parent INTEGER, title TEXT, dateAdded INTEGER);
    INSERT INTO moz_places VALUES
      (1, 'https://firefox-fixture.example/one', 'Firefox Fixture One', ${ffVisit * 1000}),
      (2, 'https://firefox-fixture.example/two', 'Firefox Fixture Two', ${(ffVisit - 60000) * 1000});
    INSERT INTO moz_bookmarks VALUES
      (1, 2, NULL, 0, 'root', 0),
      (2, 2, NULL, 1, 'Bookmarks Toolbar', 0),
      (3, 1, 1, 2, 'Firefox Fixture One', 10),
      (4, 2, NULL, 2, 'Reading', 0),
      (5, 1, 2, 4, 'Firefox Fixture Two', 20);
  `);
  fs.writeFileSync(path.join(profileDir, 'places.sqlite'), Buffer.from(db.export()));
  db.close();
}

// Turned on by the download retry step, just before it clicks Try Again.
let flakyAllowComplete = false;
// Served by the local update feed routes. The signed-update step fills these in before it clicks Check.
let updateFeedBody = '';
let updateInstallerBody = Buffer.alloc(0);

function startTestServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/setcookie') {
      res.writeHead(302, {
        'Set-Cookie': 'sess=normal; Path=/; Max-Age=3600',
        Location: '/page',
      });
      res.end();
      return;
    }
    if (url.pathname === '/session-cookie') {
      res.writeHead(302, {
        'Set-Cookie': 'tempsession=abc; Path=/',
        Location: '/page',
      });
      res.end();
      return;
    }
    if (url.pathname === '/nested-opener') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Nested Popup Opener</title></head>
        <body>
          <h1>Open a nested popup</h1>
          <button id="open-nested-popup" type="button">Open nested popup</button>
          <script>
            document.getElementById('open-nested-popup').addEventListener('click', function () {
              window.open('/nested-window', '_blank', 'width=520,height=640,popup=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/nested-window') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Nested Popup</title></head>
        <body>
          <h1>Nested popup page</h1>
          <p>The nested popup stays a child window.</p>
          <button id="open-nested-flagged-popup" type="button">Open another popup</button>
          <script>
            document.getElementById('open-nested-flagged-popup').addEventListener('click', function () {
              window.open('https://paypal-secure-login.tk/account', '_blank', 'width=400,height=300,popup=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/popup-opener') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Popup Login Opener</title></head>
        <body>
          <h1>Open a sign-in popup</h1>
          <button id="open-login-popup" type="button">Open sign-in popup</button>
          <p id="popup-opener-info">The local sign-in page opens in a child window.</p>
          <script>
            document.getElementById('open-login-popup').addEventListener('click', function () {
              window.open('/popup-login', '_blank', 'width=520,height=640,popup=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/popup-login' || url.pathname === '/popup-login-nested') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Popup Login</title></head>
        <body>
          <h1>Sign in from the popup</h1>
          <form id="popup-login-form">
            <label for="popup-username">User name</label>
            <input id="popup-username" name="username" type="email" autocomplete="username">
            <label for="popup-password">Password</label>
            <input id="popup-password" name="password" type="password" autocomplete="current-password">
            <button type="submit">Sign in</button>
          </form>
          <p id="popup-login-result">Not signed in yet.</p>
          <button id="open-nested-login-popup" type="button">Open another sign-in popup</button>
          <script>
            document.getElementById('popup-login-form').addEventListener('submit', function (event) {
              event.preventDefault();
              const name = document.getElementById('popup-username').value;
              document.getElementById('popup-login-result').textContent = 'Signed in as ' + name;
            });
            document.getElementById('open-nested-login-popup').addEventListener('click', function () {
              window.open('/popup-login-nested', '_blank', 'width=420,height=520,popup=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/popup-safety-opener') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Popup Safety Opener</title></head>
        <body>
          <h1>Popup safety test page</h1>
          <button id="open-flagged-popup" type="button">Open a flagged popup</button>
          <button id="open-nav-popup" type="button">Open a popup that moves to a flagged address</button>
          <button id="open-scam-popup" type="button">Open a popup with scam content</button>
          <button id="open-blank-scam-popup" type="button">Open a blank popup</button>
          <script>
            document.getElementById('open-flagged-popup').addEventListener('click', function () {
              window.open('https://paypal-secure-login.tk/account', '_blank', 'width=400,height=300,popup=1');
            });
            document.getElementById('open-nav-popup').addEventListener('click', function () {
              window.open('/popup-nav', '_blank', 'width=420,height=520,popup=1');
            });
            document.getElementById('open-scam-popup').addEventListener('click', function () {
              window.open('/fake-support', '_blank', 'width=420,height=520,popup=1');
            });
            document.getElementById('open-blank-scam-popup').addEventListener('click', function () {
              window.open('', '_blank', 'width=420,height=520,popup=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/popup-nav') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Popup Moves To Flagged Address</title></head>
        <body>
          <h1>Popup that moves to a flagged address</h1>
          <button id="popup-nav-flagged" type="button">Go to the flagged address</button>
          <script>
            document.getElementById('popup-nav-flagged').addEventListener('click', function () {
              location.href = 'https://paypal-secure-login.tk/account';
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname.startsWith('/range/')) {
      const prefix = url.pathname.slice('/range/'.length).toUpperCase();
      if (prefix === 'BA7C7') {
        // The prefix of the error-test password: fail like an unreachable breach service.
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end('test failure');
        return;
      }
      const sha = crypto.createHash('sha1').update('Local-Login-Pass-2026!').digest('hex').toUpperCase();
      const body = /^[0-9A-F]{5}$/.test(prefix) && sha.startsWith(prefix)
        ? `${sha.slice(5)}:7\r\n${'0'.repeat(35)}:3\r\n`
        : `${'0'.repeat(35)}:0\r\n`;
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(body);
      return;
    }
    if (url.pathname === '/weather/geo') {
      const name = String(url.searchParams.get('name') || '').trim();
      const results = /nowhere/i.test(name) ? [] : [{ name: name || 'Testville', latitude: 12.34, longitude: 56.78, admin1: 'Test State', country: 'Testland' }];
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ results }));
      return;
    }
    if (url.pathname === '/weather/forecast') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ current: { temperature_2m: 21.4, weather_code: 1 } }));
      return;
    }
    if (url.pathname === '/article') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>The Quiet Planet - Test News</title></head>
        <body>
          <header><nav><a href="/page">Home</a> <a href="/page?news=1">News</a></nav></header>
          <main>
            <article>
              <h1>Saturn keeps its rings for millions of years</h1>
              <p>Scientists who study giant planets say the bright rings of Saturn are slowly changing. The rings are made of ice and rock.</p>
              <h2>Why the rings matter</h2>
              <p>New measurements help people understand how planets form and how long their rings can stay in the sky.</p>
              <ul><li>The rings are mostly water ice.</li><li>Small moons push and pull the ring particles.</li></ul>
              <blockquote>Reading about space helps us understand our own home planet.</blockquote>
            </article>
          </main>
          <footer>Test news footer link <a href="/page">Back</a></footer>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/download-photo') {
      const payload = Buffer.from('PNG-test-photo-bytes');
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="holiday-photo.png"', 'Content-Length': payload.length });
      res.end(payload);
      return;
    }
    if (url.pathname === '/download-music') {
      const payload = Buffer.from('ID3-test-music-bytes');
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Disposition': 'attachment; filename="favorite-song.mp3"', 'Content-Length': payload.length });
      res.end(payload);
      return;
    }
    if (url.pathname === '/flaky-download') {
      // Newer Chromium resumes a broken download by itself. Keep breaking it (also for automatic
      // resume requests) until the test turns on flakyAllowComplete just before Try Again.
      if (!flakyAllowComplete) {
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="flaky-report.txt"', 'Content-Length': 4000 });
        res.write(Buffer.from('partial download that will be interrupted'));
        setTimeout(() => { try { res.destroy(); } catch (_) { /* ignore */ } }, 120);
        return;
      }
      const payload = Buffer.from('Complete report after retry.\n'.repeat(150));
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment; filename="flaky-report.txt"', 'Content-Length': payload.length });
      res.end(payload);
      return;
    }
    if (url.pathname === '/login') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Local Login</title></head>
        <body>
          <h1>Sign in to your local account</h1>
          <form id="login-form">
            <label for="email">Email</label>
            <input id="email" name="email" type="email" autocomplete="username">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password">
            <button type="submit">Sign in</button>
          </form>
          <p id="login-result">Not signed in yet.</p>
          <script>document.getElementById('login-form').addEventListener('submit', function (event) { event.preventDefault(); document.getElementById('login-result').textContent = 'Signed in on test page'; });</script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/login-otp') {
      const step2 = url.searchParams.get('step') === '2';
      const prefilled = url.searchParams.get('prefilled') === '1';
      // The first page marks its code field with autocomplete="one-time-code"; the second page has
      // no autocomplete hint at all (only a name, label and placeholder) so the hint detection is
      // checked too. Both forms also have a card security code field that must stay empty.
      const html = step2
        ? `<!doctype html><html><head><meta charset="utf-8"><title>Local Login Code</title></head>
        <body>
          <h1>Enter your one-time code</h1>
          <form id="otp-form">
            <label for="otp">One-time code</label>
            <input id="otp" name="otp" type="text" inputmode="numeric" maxlength="6" placeholder="6-digit code" aria-label="One-time code">
            <button type="submit">Verify</button>
          </form>
          <p id="otp-result">Not verified yet.</p>
          <script>document.getElementById('otp-form').addEventListener('submit', function (event) { event.preventDefault(); document.getElementById('otp-result').textContent = 'Code sent'; });</script>
        </body></html>`
        : `<!doctype html><html><head><meta charset="utf-8"><title>Local Login with Code</title></head>
        <body>
          <h1>Sign in with your one-time code</h1>
          <form id="login-otp-form">
            <label for="email">Email</label>
            <input id="email" name="email" type="email" autocomplete="username" value="${prefilled ? 'alice@example.test' : ''}">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" autocomplete="current-password" value="${prefilled ? 'Local-Login-Pass-2026-New!' : ''}">
            <label for="otp">One-time code</label>
            <input id="otp" name="otp" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" aria-label="One-time code">
            <label for="cvv">Security code</label>
            <input id="cvv" name="security_code" type="text" inputmode="numeric" maxlength="4" placeholder="Security code">
            <button type="submit">Sign in</button>
          </form>
          <p id="login-otp-result">Not signed in yet.</p>
          <script>document.getElementById('login-otp-form').addEventListener('submit', function (event) { event.preventDefault(); document.getElementById('login-otp-result').textContent = 'Checked code ' + document.getElementById('otp').value; });</script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/fake-support') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Windows Security Alert</title></head>
        <body><h1>Windows Security Alert</h1>
          <p>Your computer is infected with a virus! Call Microsoft support phone number +1 800 555 0199.</p>
          <p>Do not close this window.</p>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/download-unsafe') {
      const payload = Buffer.from('MZ-test-unsafe-download');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="free-prize.exe"',
        'Content-Length': payload.length,
      });
      res.end(payload);
      return;
    }
    if (url.pathname === '/page') {
      const hasCookie = /(?:^|;\s*)sess=normal(?:;|$)/.test(req.headers.cookie || '');
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Satrine Test Page</title></head>
        <body>
          <h1>Local test page</h1>
          <p>Saturn is a gas giant with bright rings. It is mostly made of hydrogen and helium.</p>
          <p>A gas giant is much larger than Earth. Its rings are made of ice and rock.</p>
          <p id="cookie">cookie=${hasCookie ? 'normal' : 'none'}</p>
          <img src="https://www.google-analytics.com/collect?v=1&amp;tid=UA-000000-1" width="1" height="1" alt="">
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/adblock') {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ad Blocking Test Page</title></head>
        <body>
          <h1>Ad blocking test page</h1>
          <p id="normal-content">Normal page content stays visible.</p>
          <div class="adDisplay-module-test">Base filter ad slot</div>
          <div id="yahoo_ads">Generic ad slot</div>
          <div class="advertisement leaderboard">Leaderboard ad slot</div>
          <script>
            window.__adResults = { ad: 'pending', geo: 'pending' };
            function adProbe(name, url) {
              var img = new Image();
              img.onload = function () { window.__adResults[name] = 'loaded'; };
              img.onerror = function () { window.__adResults[name] = 'error'; };
              img.src = url;
            }
            // Start the probes after the page loaded, so a slow or blocked ad request never delays page load.
            window.addEventListener('load', function () {
              adProbe('ad', 'https://ads.yahoo.com/ads/banner_300x250.jpg');
              adProbe('geo', 'https://geo.yahoo.com/p?ads=1');
            });
          </script>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/private-only') {
      const hasCookie = /(?:^|;\s*)sess=normal(?:;|$)/.test(req.headers.cookie || '');
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Private Only Page</title></head>
        <body><h1>Private only test page</h1><p id="cookie">cookie=${hasCookie ? 'normal' : 'none'}</p></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/tab-page') {
      // Small local pages with different titles for the pin, group, duplicate and reopen checks.
      const name = String(url.searchParams.get('n') || '1').replace(/[^0-9a-z-]/gi, '').slice(0, 8) || '1';
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Tab page ${name}</title></head>
        <body><h1>Tab page ${name}</h1><p>Local page for the Satrine tab tools test.</p></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/video-page') {
      // Small local page with a Play button that asks for HTML5 full screen, like a video player.
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Video page</title></head>
        <body style="margin:0"><h1 style="margin:8px">Video page</h1><button id="play" style="margin:8px;padding:10px 24px">Play video</button>
        <script>document.getElementById('play').addEventListener('click', () => { const p = document.documentElement.requestFullscreen(); if (p && p.catch) p.catch(() => {}); });</script></body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/explain-page') {
      // Local page for the Easy Mode Explain it checks: a highlighted word, a right-click word and a long paragraph.
      const filler = 'This is a long sentence on the page that is only here to test the six hundred character limit for the Explain it button. ';
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Explain it test page</title>
        <style>body{font-family:Arial,sans-serif;font-size:20px;line-height:1.6;margin:32px;color:#102a43;background:#fff}p{margin:0 0 18px}</style></head>
        <body><h1>Computer help page</h1>
          <p>The <strong id="word-cpu">CPU</strong> needs replacing soon.</p>
          <p>Check the <span id="word-router">router</span> and the Wi-Fi password.</p>
          <p>Visit the <span id="word-cafe">café</span> page for more help.</p>
          <p id="long-paragraph">${filler.repeat(8)}</p>
        </body></html>`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/download') {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': 'attachment; filename="satrine-test.txt"',
        'Content-Length': Buffer.byteLength(DOWNLOAD_TEXT),
      });
      res.end(DOWNLOAD_TEXT);
      return;
    }
    if (url.pathname === '/download-pdf') {
      const pdf = makeTestPdf();
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'attachment; filename="satrine-pdf-download.pdf"',
        'Content-Length': pdf.length,
      });
      res.end(pdf);
      return;
    }
    if (url.pathname === '/update/manifest.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(updateFeedBody || '{}');
      return;
    }
    if (url.pathname === '/update/installer.exe') {
      const body = Buffer.isBuffer(updateInstallerBody) ? updateInstallerBody : Buffer.from(String(updateInstallerBody || ''));
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
      res.end(body);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function main() {
  await writeChromeFixture();
  await writeFirefoxFixture();

  // Local WebTorrent seeder + WebSocket tracker for the torrent downloader test. Loopback only.
  const { WebTorrent: SeedWebTorrent, Server: TrackerServer } = await loadTorrentTestTools();
  const tracker = new TrackerServer({ http: false, udp: false, ws: true, stats: false });
  await new Promise((resolve, reject) => { tracker.once('error', reject); tracker.listen(0, '127.0.0.1', resolve); });
  const trackerUrl = `ws://127.0.0.1:${tracker.http.address().port}`;
  const torrentSeeder = new SeedWebTorrent({ dht: false, lsd: false, utp: false, natUpnp: false, natPmp: false, maxConns: 20 });
  torrentSeeder.on('error', () => {});
  const seedOne = (text, name) => new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Could not seed ${name}`));
    }, 15000);
    torrentSeeder.seed(Buffer.from(text), { name, announce: [trackerUrl] }, (torrent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(torrent);
    });
  });
  const magnetSeed = await seedOne(TORRENT_MAGNET_TEXT, 'satrine-magnet-test.txt');
  const fileSeed = await seedOne(TORRENT_FILE_TEXT, 'satrine-file-test.txt');
  const torrentMagnet = magnetSeed.magnetURI;
  const torrentFileBase64 = Buffer.from(fileSeed.torrentFile).toString('base64');

  const server = await startTestServer();
  const port = server.address().port;
  // Signed update feed for the update test. A throwaway test key overrides the embedded Satrine key through env.
  const updater = require('../lib/updater.js');
  const updateKeys = crypto.generateKeyPairSync('ed25519');
  const updatePublicKeyPem = updateKeys.publicKey.export({ type: 'spki', format: 'pem' });
  const updatePrivateKeyPem = updateKeys.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const updateFeedUrl = `http://127.0.0.1:${port}/update/manifest.json`;
  const updateInstallerUrl = `http://127.0.0.1:${port}/update/installer.exe`;
  const signFeed = (fields) => {
    const full = { sequence: Math.floor(Date.now() / 1000), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(), ...fields };
    full.signature = updater.signUpdateManifest(full, updatePrivateKeyPem);
    full.signatureV2 = updater.signUpdateManifestV2(full, updatePrivateKeyPem);
    return JSON.stringify(full);
  };
  const goodBody = Buffer.from('satrine signed update installer payload for the local test');
  const goodSha = crypto.createHash('sha256').update(goodBody).digest('hex');
  // Start with a signed newer version on the loopback feed and a short automatic-check delay, so
  // the automatic check at startup shows the update bar with Update Satrine without any click.
  const UPDATE_AUTO_CHECK_MS = '1500';
  updateInstallerBody = goodBody;
  updateFeedBody = signFeed({ version: '9.9.8', url: updateInstallerUrl, sha256: goodSha, size: goodBody.length, notes: 'Test update', publishedAt: '2026-12-21T00:00:00.000Z' });
  const pageUrl = `http://127.0.0.1:${port}/page`;
  const downloadUrl = `http://127.0.0.1:${port}/download`;
  const downloadPdfUrl = `http://127.0.0.1:${port}/download-pdf`;
  const privateUrl = `http://127.0.0.1:${port}/private-only`;
  const results = [];
  let app = null;
  let page = null;
  let appClosed = false;
  const consoleErrors = [];

  const getState = () => page.evaluate(() => window.satrine.getState());

  async function waitFor(fn, description, timeout = 30000, interval = 250) {
    const started = Date.now();
    let lastError = null;
    while (Date.now() - started < timeout) {
      try {
        const value = await fn();
        if (value) return value;
      } catch (err) {
        lastError = err;
      }
      await sleep(interval);
    }
    throw new Error(`Timed out after ${timeout}ms waiting for ${description}${lastError ? ` (last error: ${lastError.message})` : ''}`);
  }

  async function waitForActive(predicate, description, timeout = 30000) {
    return waitFor(async () => {
      const st = await getState();
      if (!st) return null;
      const tab = st.tabs.find((t) => t.id === st.activeTabId);
      return tab && predicate(st, tab, st.tabs) ? { state: st, tab } : null;
    }, description, timeout);
  }

  async function navigate(input, opts = {}) {
    await page.fill('#address-input', input);
    await page.press('#address-input', 'Enter');
    return waitForActive((st, tab) => {
      if (!tab.url.includes(opts.expect || input.replace(/^https?:\/\//, '')) || tab.loading) return false;
      if (opts.https && !tab.url.startsWith('https://')) return false;
      return true;
    }, `navigation to ${input}`, opts.timeout || 45000);
  }

  async function tabText(needle) {
    try {
      return await app.evaluate(async ({ webContents }, text) => {
        const wc = webContents.getAllWebContents().find((w) => {
          try { return w.getURL().includes(text); } catch (_) { return false; }
        });
        if (!wc) return null;
        return await wc.executeJavaScript('document.body ? document.body.innerText : ""');
      }, needle);
    } catch (_) {
      return null;
    }
  }

  async function waitForTabText(needle, predicate, description, timeout = 30000) {
    return waitFor(async () => {
      const text = await tabText(needle);
      if (typeof text !== 'string') return null;
      return predicate(text) ? text : null;
    }, description, timeout, 400);
  }

  async function torrentEval(code) {
    return app.evaluate(async ({ webContents }, script) => {
      const wc = webContents.getAllWebContents().find((w) => {
        try { return w.getURL().startsWith('satrine://torrents/'); } catch (_) { return false; }
      });
      if (!wc) return { missing: true };
      return wc.executeJavaScript(script);
    }, code);
  }

  const torrentState = () => torrentEval('window.satrineTorrents ? window.satrineTorrents.getState() : null');

  async function clickMenuItem(label) {
    const clicked = await app.evaluate(({ Menu, BrowserWindow }, wanted) => {
      const walk = (items) => {
        for (const item of items || []) {
          // Items with a submenu are containers. Their click handler is a no-op, so search inside and never "click" them.
          if (item.submenu) {
            if (walk(item.submenu.items)) return true;
            continue;
          }
          if (item.label === wanted && typeof item.click === 'function') {
            item.click(item, BrowserWindow.getFocusedWindow(), {});
            return true;
          }
        }
        return false;
      };
      const menu = Menu.getApplicationMenu();
      return menu ? walk(menu.items) : false;
    }, label);
    assert.equal(clicked, true, `application menu item "${label}" should exist and be clickable`);
  }

  async function menuEnabled(id) {
    return app.evaluate(({ Menu }, wanted) => {
      const menu = Menu.getApplicationMenu();
      const item = menu && typeof menu.getMenuItemById === 'function' ? menu.getMenuItemById(wanted) : null;
      return item ? item.enabled : null;
    }, id);
  }

  async function waitMenuEnabled(id, expected, msg, timeout = 4000) {
    const start = Date.now();
    let last = null;
    while (Date.now() - start < timeout) {
      last = await menuEnabled(id);
      if (last === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(last, expected, msg);
  }

  async function webEval(needle, script, userGesture = false) {
    return app.evaluate(async ({ webContents }, payload) => {
      const wc = webContents.getAllWebContents().find((w) => {
        try { return w.getURL().includes(payload.needle); } catch (_) { return false; }
      });
      if (!wc) return null;
      return wc.executeJavaScript(payload.script, Boolean(payload.userGesture));
    }, { needle, script, userGesture });
  }

  async function popupLoginState(needle = '/popup-login') {
    return app.evaluate(async ({ webContents }, wanted) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(wanted)) continue;
        try {
          return await wc.executeJavaScript(`(() => {
            const user = document.getElementById('popup-username');
            const pass = document.getElementById('popup-password');
            return {
              url: location.href,
              title: document.title || '',
              ready: document.readyState,
              username: user ? user.value : null,
              password: pass ? pass.value : null,
              result: document.getElementById('popup-login-result') ? document.getElementById('popup-login-result').textContent : '',
            };
          })()`);
        } catch (_) { return null; }
      }
      return null;
    }, needle);
  }

  async function popupLoginEval(script, needle = '/popup-login') {
    return app.evaluate(async ({ webContents }, payload) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(payload.needle)) continue;
        try { return await wc.executeJavaScript(payload.script, true); } catch (_) { return null; }
      }
      return null;
    }, { script, needle });
  }

  async function popupLoginWindowCount(needle = '/popup-login') {
    return app.evaluate(({ BrowserWindow }, wanted) => BrowserWindow.getAllWindows().filter((w) => {
      try { return w.webContents.getURL().includes(wanted); } catch (_) { return false; }
    }).length, needle);
  }

  async function waitForPopupAccountChooser(needle = '/popup-login') {
    return waitFor(async () => app.evaluate(async ({ webContents }, wanted) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(wanted)) continue;
        try {
          return await wc.executeJavaScript("(() => { const a = document.activeElement; return Boolean(a && a.id === 'satrine-account-chooser-host'); })()");
        } catch (_) { return false; }
      }
      return false;
    }, needle), 'saved-account chooser opens and focuses the first account', 15000, 150);
  }

  async function pressPopupKey(keyCode, needle = '/popup-login') {
    await app.evaluate(({ webContents, BrowserWindow }, payload) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(payload.needle)) continue;
        try {
          const bw = BrowserWindow.fromWebContents(wc);
          if (bw) { bw.show(); bw.focus(); }
          wc.focus();
          wc.sendInputEvent({ type: 'keyDown', keyCode: payload.keyCode });
          if (payload.keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: 'Enter' });
          wc.sendInputEvent({ type: 'keyUp', keyCode: payload.keyCode });
        } catch (_) { /* window may be closing */ }
      }
    }, { needle, keyCode });
  }

  async function pressTabKey(keyCode, needle) {
    await app.evaluate(({ webContents }, payload) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(payload.needle)) continue;
        try {
          wc.focus();
          wc.sendInputEvent({ type: 'keyDown', keyCode: payload.keyCode });
          if (payload.keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: 'Enter' });
          wc.sendInputEvent({ type: 'keyUp', keyCode: payload.keyCode });
        } catch (_) { /* page may be closing */ }
      }
    }, { needle, keyCode });
  }

  async function popupAccountChooserOpen(needle = '/popup-login') {
    return app.evaluate(async ({ webContents }, wanted) => {
      for (const wc of webContents.getAllWebContents()) {
        let url = '';
        try { url = wc.getURL(); } catch (_) { continue; }
        if (!url.includes(wanted)) continue;
        try {
          return await wc.executeJavaScript("(() => { const a = document.activeElement; return Boolean(a && a.id === 'satrine-account-chooser-host'); })()");
        } catch (_) { return false; }
      }
      return false;
    }, needle);
  }

  async function openSignInPopup(openerNeedle) {
    const openScript = `(() => { const b = document.getElementById('open-login-popup'); if (!b) return false; b.click(); return true; })()`;
    assert.equal(await webEval(openerNeedle, openScript, true), true, 'popup opener button exists');
    const opened = await waitFor(async () => {
      const s = await popupLoginState();
      return s && s.ready === 'complete' && s.username !== null ? s : null;
    }, 'local sign-in popup opens', 15000);
    assert.equal(opened.title, 'Popup Login');
    return opened;
  }

  async function fillPopupLogin(username, password) {
    return popupLoginEval(`(() => {
      document.getElementById('popup-username').value = ${JSON.stringify(username)};
      document.getElementById('popup-password').value = ${JSON.stringify(password)};
      return true;
    })()`);
  }

  async function submitPopupLogin() {
    return popupLoginEval(`document.getElementById('popup-login-form').requestSubmit(); true`);
  }

  async function waitForPopupSignedIn(username) {
    return waitFor(async () => {
      const s = await popupLoginState();
      return s && s.result.includes(`Signed in as ${username}`) ? s : null;
    }, `popup login form reports sign-in for ${username}`, 8000, 150);
  }

  async function closePopupLogin(needle = '/popup-login') {
    await app.evaluate(({ BrowserWindow }, wanted) => {
      for (const w of BrowserWindow.getAllWindows()) {
        try { if (w.webContents.getURL().includes(wanted)) w.close(); } catch (_) { /* ignore closed windows */ }
      }
    }, needle);
    await waitFor(async () => (await popupLoginState(needle)) === null && (await popupLoginWindowCount(needle)) === 0, 'popup window closes', 8000, 150);
    await sleep(250);
  }

  async function nestedPopupWindowCount() {
    return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => {
      try { return new URL(w.webContents.getURL()).pathname === '/nested-window'; } catch (_) { return false; }
    }).length);
  }

  async function closeNestedPopup() {
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) {
        try { if (new URL(w.webContents.getURL()).pathname === '/nested-window') w.close(); } catch (_) { /* ignore closed windows */ }
      }
    });
    await waitFor(async () => (await nestedPopupWindowCount()) === 0, 'nested popup window closes', 8000, 150);
    await sleep(200);
  }

  async function popupWindowCount(pathname) {
    return app.evaluate(({ BrowserWindow }, wanted) => BrowserWindow.getAllWindows().filter((w) => {
      try { return new URL(w.webContents.getURL()).pathname === wanted; } catch (_) { return false; }
    }).length, pathname);
  }

  async function allBrowserWindowUrls() {
    return app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => {
      try { return w.webContents.getURL(); } catch (_) { return ''; }
    }));
  }

  async function readVaultEntries() {
    return page.evaluate(async () => {
      const unlock = await window.satrine.vaultUnlock({ password: 'Master-Pass-2026!' });
      if (!unlock.ok) return null;
      const list = await window.satrine.vaultList();
      await window.satrine.vaultLock();
      return list.ok ? list.entries : null;
    });
  }

  async function normalCookies() {
    return app.evaluate(async ({ session }) => session.fromPartition('persist:satrine').cookies.get({}));
  }

  async function toggleSwitch(id) {
    await page.locator(`#${id}`).locator('..').locator('.slider').click();
  }

  // Keep the dialog listener active until accept/dismiss finishes. With page.once(), Playwright
  // removes the only dialog subscription immediately, and its server side can auto-dismiss the
  // dialog before our accept/dismiss command arrives ("No dialog is showing").
  function onceDialog(handler) {
    const listener = async (dialog) => {
      try {
        await handler(dialog);
      } catch (err) {
        console.error(`DIALOG ERROR type=${dialog.type()} message=${JSON.stringify(dialog.message())} error=${err.message}`);
        throw err;
      } finally {
        page.off('dialog', listener);
      }
    };
    page.on('dialog', listener);
  }

  async function installDialogStub(config = {}) {
    await app.evaluate(({ dialog }, cfg) => {
      if (!globalThis.__sxOrigDialogs) {
        globalThis.__sxOrigDialogs = { showMessageBox: dialog.showMessageBox, showOpenDialog: dialog.showOpenDialog, showSaveDialog: dialog.showSaveDialog };
      }
      globalThis.__sxDialogCalls = [];
      dialog.showMessageBox = async (winOrOpts, maybeOpts) => {
        const opts = maybeOpts || winOrOpts || {};
        globalThis.__sxDialogCalls.push({ title: opts.title || '', message: opts.message || '', detail: opts.detail || '', buttons: opts.buttons || [] });
        return { response: typeof cfg.messageBoxResponse === 'number' ? cfg.messageBoxResponse : 0, checkboxChecked: false };
      };
      if (cfg.openPath) dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [cfg.openPath] });
      if (cfg.savePath) dialog.showSaveDialog = async () => ({ canceled: false, filePath: cfg.savePath });
    }, config);
  }

  async function readDialogCalls() {
    return app.evaluate(() => globalThis.__sxDialogCalls || []);
  }

  async function restoreDialogs() {
    await app.evaluate(({ dialog }) => {
      const original = globalThis.__sxOrigDialogs;
      if (original) {
        dialog.showMessageBox = original.showMessageBox;
        dialog.showOpenDialog = original.showOpenDialog;
        dialog.showSaveDialog = original.showSaveDialog;
      }
      delete globalThis.__sxOrigDialogs;
      delete globalThis.__sxDialogCalls;
    });
  }

  async function closeAnyModal() {
    if (await page.locator('#modal-root:not([hidden])').count()) {
      const closeBtn = page.locator('#modal-root [data-close-modal]').first();
      if (await closeBtn.count()) await closeBtn.click();
      else await page.keyboard.press('Escape');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
    }
  }

  async function welcomeEval(code) {
    return app.evaluate(async ({ webContents }, script) => {
      const wc = webContents.getAllWebContents().find((w) => {
        try { return w.getURL().startsWith('satrine://welcome'); } catch (_) { return false; }
      });
      if (!wc) return null;
      return wc.executeJavaScript(script);
    }, code);
  }

  async function clickWelcomeAction(action) {
    return welcomeEval(`(() => { const b = document.querySelector('[data-welcome-action="${action}"]'); if (!b) return false; b.click(); return true; })()`);
  }

  async function newTabEval(script) {
    return app.evaluate(async ({ webContents }, code) => {
      for (const wc of webContents.getAllWebContents()) {
        try {
          if (!wc.getURL().includes('newtab.html')) continue;
          return await wc.executeJavaScript(code);
        } catch (_) { /* ignore loading views */ }
      }
      return null;
    }, script);
  }

  // Same as newTabEval, but when more than one New Tab view is open (hidden or inactive tabs) it
  // returns the result from the view with the largest viewport, so layout checks read the page
  // the user sees.
  async function newTabWideEval(script) {
    return app.evaluate(async ({ webContents }, code) => {
      let best = null;
      for (const wc of webContents.getAllWebContents()) {
        try {
          if (!wc.getURL().includes('newtab.html')) continue;
          const res = await wc.executeJavaScript(code);
          if (res && (best === null || (Number(res.vw) || 0) > (Number(best.vw) || 0))) best = res;
        } catch (_) { /* ignore loading views */ }
      }
      return best;
    }, script);
  }

  async function privateNewTabEval(script) {
    return app.evaluate(async ({ webContents, session }, code) => {
      const normal = session.fromPartition('persist:satrine');
      for (const wc of webContents.getAllWebContents()) {
        try {
          if (!wc.getURL().includes('newtab.html') || wc.session === normal) continue;
          return await wc.executeJavaScript(code);
        } catch (_) { /* ignore loading views */ }
      }
      return null;
    }, script);
  }

  async function step(name, fn) {
    const started = Date.now();
    process.stdout.write(`- ${name} ... `);
    try {
      await fn();
      const ms = Date.now() - started;
      results.push({ name, ok: true, ms });
      console.log(`PASS (${ms}ms)`);
    } catch (err) {
      results.push({ name, ok: false, ms: Date.now() - started, error: err.message });
      console.log('FAIL');
      throw err;
    }
  }

  try {
    if (E2E_PORTABLE) {
      if (!EXE_DIR) throw new Error('SATRINE_E2E_PORTABLE=1 needs SATRINE_E2E_EXE set to the portable exe.');
      assert.equal(fs.existsSync(path.join(EXE_DIR, 'portable.flag')), true, 'portable build needs portable.flag next to the exe');
      fs.rmSync(USER_DATA, { recursive: true, force: true });
      fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true });
    }
    const launchEnv = {
      ...process.env,
      SATRINE_SCAN_LOCALAPPDATA: FAKE_LOCAL,
      SATRINE_SCAN_APPDATA: FAKE_ROAMING,
      SATRINE_BREACH_API_BASE: `http://127.0.0.1:${port}/range/`,
      SATRINE_CLIPBOARD_CLEAR_MS: '900',
      SATRINE_VOICE_TEST_TRANSCRIPT: 'help',
      SATRINE_WEATHER_API_BASE: `http://127.0.0.1:${port}/weather/`,
      SATRINE_VAULT_AUTOLOCK_MS: '16000',
      SATRINE_UPDATE_FEED: updateFeedUrl,
      SATRINE_UPDATE_PUBLIC_KEY: updatePublicKeyPem.replace(/\n/g, '\\n'),
      SATRINE_UPDATE_AUTOCHECK_MS: UPDATE_AUTO_CHECK_MS,
    };
    if (E2E_PORTABLE) {
      // Let the app detect portable.flag by itself; do not give it explicit data or download paths.
      delete launchEnv.SATRINE_USER_DATA;
      delete launchEnv.SATRINE_DOWNLOAD_DIR;
      delete launchEnv.SATRINE_TORRENT_DIR;
      delete launchEnv.SATRINE_PORTABLE_DIR;
      delete launchEnv.PORTABLE_EXECUTABLE_DIR;
    } else {
      launchEnv.SATRINE_USER_DATA = USER_DATA;
      launchEnv.SATRINE_DOWNLOAD_DIR = DOWNLOAD_DIR;
    }
    const launchOptions = {
      cwd: ROOT,
      env: launchEnv,
      timeout: 60000,
    };
    if (E2E_EXE) {
      // Optional: run the same checks against a packaged build.
      launchOptions.executablePath = E2E_EXE;
      launchOptions.args = [];
    } else {
      launchOptions.args = [ROOT];
    }
    app = await electron.launch(launchOptions);
    // WebContentsViews (new tab page) can be returned by firstWindow(). Pick the window that has the browser UI.
    page = await waitFor(async () => {
      for (const candidate of app.windows()) {
        try {
          if (await candidate.locator('#address-input').count()) return candidate;
        } catch (_) { /* window may still be loading */ }
      }
      return null;
    }, 'browser UI window with address bar', 30000, 300);
    page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`); });
    await page.waitForSelector('#address-input', { timeout: 30000 });

    await step('Welcome page opens on first launch and covers features and comparison', async () => {
      const SLOGAN = 'Designed for the Way You Browse.';
      const BRAND_LINE = 'Meet Satrine. Your browser. Your way.';
      const OLD_BRAND_LINE = "Meet Satrine! it's Your internet, your way.";
      const initial = await waitFor(async () => {
        const s = await getState();
        if (!s || !Array.isArray(s.tabs)) return null;
        const active = s.tabs.find((t) => t.id === s.activeTabId);
        return active && active.url === 'satrine://welcome/' && !active.loading ? s : null;
      }, 'Welcome page opens as the active first-run tab', 15000, 150);
      assert.equal(initial.settings.welcomeSeen, true, 'welcomeSeen is saved after the first launch shows the Welcome page');
      assert.equal(initial.tabs.length, 2, 'first launch has a New Tab and the Welcome page');
      assert.ok(initial.tabs.some((t) => t.newTab && t.url === 'about:newtab'), 'New Tab is ready behind the Welcome page');

      const welcome = await welcomeEval(`(() => ({
        title: document.title,
        h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : '',
        text: document.body ? document.body.innerText : '',
        cardTitles: Array.from(document.querySelectorAll('.feature-card h3')).map((h) => h.textContent.trim()),
        tableHeadings: Array.from(document.querySelectorAll('.compare-table thead th')).map((th) => th.textContent.trim()),
        tableRows: Array.from(document.querySelectorAll('.compare-table tbody tr')).map((tr) => Array.from(tr.children).map((cell) => cell.textContent.trim())),
        uniqueItems: document.querySelectorAll('.unique-list li').length,
        externalAssets: document.querySelectorAll('img[src^="http"], script[src^="http"], link[href^="http"]').length,
        bridge: typeof window.satrineWelcome?.start === 'function'
      }))()`);
      assert.ok(welcome, 'Welcome page webContents should exist');
      assert.equal(welcome.title, 'Welcome to Satrine');
      assert.equal(welcome.h1, SLOGAN, 'Welcome page heading should be the Satrine slogan');
      for (const line of [
        SLOGAN,
        'Welcome to Satrine',
        BRAND_LINE,
      ]) {
        assert.ok(welcome.text.includes(line), `Welcome page should include the slogan line: ${line}`);
      }
      assert.equal(welcome.text.split(SLOGAN).length - 1, 2, 'Welcome page should show the slogan twice (hero and closing)');
      assert.ok(!welcome.text.includes('A cleaner, calmer browser'), 'Welcome page should not show the old supporting copy');
      assert.ok(!welcome.text.includes('Just open Satrine and enjoy a better way to browse.'), 'Welcome page should not show the old closing copy');
      assert.ok(!welcome.text.includes('A Better Way to Browse.'), 'Welcome page should not show the old slogan');
      assert.ok(!welcome.text.includes(OLD_BRAND_LINE), 'Welcome page should not show the old brand line');
      assert.deepEqual(welcome.cardTitles, [
        'Tor shield', 'Free VPN', 'Satine search', 'Satrine AI', 'Private tabs',
        'Tracker and HTTPS protection', 'Fingerprint shielding', 'Sensitive permissions blocked',
        'Clear browsing data', 'Password Vault', 'Import from other browsers', 'Bookmarks and history',
        'Torrents tab', 'PDF viewer and downloads', 'Themes studio', 'Extensions',
        'Tabs and window essentials', 'Default browser option', 'Portable and standalone builds',
      ], 'Welcome page should list all 19 feature cards');
      for (const term of ['Tor shield', 'Free VPN', 'Satine', 'Satrine AI', 'Private tabs', 'Sensitive permissions', 'Clear browsing data', 'Password Vault', 'Torrents', 'PDF', 'Import', 'Themes', 'Extensions', 'Portable']) {
        assert.ok(welcome.text.includes(term), `Welcome page should cover ${term}`);
      }
      assert.deepEqual(welcome.tableHeadings, ['Feature', 'Satrine', 'Chrome', 'Edge', 'Firefox', 'Opera']);
      assert.equal(welcome.tableRows.length, 13, 'Welcome page should show the 13-row comparison table');
      assert.ok(welcome.tableRows.every((row) => row.length === 6), 'Each comparison row should have six cells');
      assert.ok(welcome.tableRows.slice(0, 12).every((row) => row[1].startsWith('Yes')), 'Satrine should offer all built-in feature rows');
      assert.equal(welcome.tableRows[0][2], 'No', 'Chrome should not have built-in Tor');
      assert.ok(welcome.tableRows[1][5].startsWith('Yes'), 'Opera should be shown with a free VPN');
      assert.ok(welcome.tableRows[12][1].startsWith('No'), 'Satrine should be shown without mobile app or sync');
      assert.ok(welcome.tableRows[12][2].startsWith('Yes'), 'Chrome should be shown with mobile app and sync');
      assert.equal(welcome.uniqueItems, 7, 'Welcome page should list 7 unique offers');
      assert.equal(welcome.externalAssets, 0, 'Welcome page should load no external assets');
      assert.equal(welcome.bridge, true, 'Welcome page should have its action bridge');
      const settingsOnDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));
      assert.equal(settingsOnDisk.welcomeSeen, true, 'welcomeSeen is persisted in settings.json');

      const newTabBrand = await waitFor(async () => {
        const brand = await newTabEval(`(() => ({
          h1: document.querySelector('h1') ? document.querySelector('h1').textContent.trim() : '',
          tag: document.querySelector('.tag') ? document.querySelector('.tag').textContent.trim() : '',
          copy: document.querySelector('.tag-copy') ? document.querySelector('.tag-copy').textContent.trim() : ''
        }))()`);
        return brand && brand.h1 === 'Satrine' && brand.tag === SLOGAN && brand.copy ? brand : null;
      }, 'New Tab shows the Satrine slogan', 10000, 150);
      assert.equal(newTabBrand.tag, SLOGAN);
      assert.equal(newTabBrand.copy, BRAND_LINE, 'New Tab should show the exact brand line');
      const staticWelcome = fs.readFileSync(path.join(ROOT, 'welcome.html'), 'utf8');
      for (const line of [SLOGAN, BRAND_LINE]) {
        assert.ok(staticWelcome.includes(line), `Static welcome entry should include the slogan line: ${line}`);
      }
      assert.ok(!staticWelcome.includes('A Better Way to Browse.'), 'Static welcome entry should not show the old slogan');
      assert.ok(!staticWelcome.includes('A cleaner, calmer browser'), 'Static welcome entry should not show the old supporting copy');
      assert.ok(!staticWelcome.includes('Just open Satrine and enjoy a better way to browse.'), 'Static welcome entry should not show the old closing copy');
      assert.ok(!staticWelcome.includes(OLD_BRAND_LINE), 'Static welcome entry should not show the old brand line');
      assert.ok(!staticWelcome.includes('Your internet, your way'), 'Static welcome entry should not show the old internet tagline');

      // First launch opens the first-time setup chooser over the browser. Pick Standard so the rest of
      // the E2E keeps every toolbar tool; Easy and Advanced Mode are tested separately below.
      await page.waitForSelector('#modal-root:not([hidden]) .firstrun-card', { timeout: 10000 });
      const firstRunText = await page.locator('#modal-root').innerText();
      assert.match(firstRunText, /Welcome to Satrine/);
      assert.ok(firstRunText.includes(SLOGAN), 'first-run card should show the new slogan');
      assert.ok(!firstRunText.includes('A Better Way to Browse.'), 'first-run card should not show the old slogan');
      assert.match(firstRunText, /Easy Mode/);
      assert.match(firstRunText, /Standard Mode/);
      assert.match(firstRunText, /Advanced Mode/);
      assert.match(firstRunText, /Satine/);
      assert.equal(await page.locator('#modal-root [data-firstrun-mode]').count(), 3, 'first run offers Easy, Standard and Advanced Mode');
      assert.equal(await page.locator('#modal-root [data-firstrun-mode="standard"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#modal-root [data-firstrun-field="textSize"]').count(), 1, 'first run offers text size');
      assert.equal(await page.locator('#modal-root [data-firstrun-field="theme"]').count(), 1, 'first run offers theme choice');
      assert.equal(await page.locator('#modal-root [data-firstrun-field="interfaceScale"]').count(), 1, 'first run offers interface scaling');
      assert.equal(await page.locator('#modal-root [data-firstrun-toggle="passwordManagement"]').count(), 1, 'first run offers password management');
      assert.equal(await page.locator('#modal-root [data-firstrun-toggle="aiEnabled"]').count(), 1, 'first run offers AI help');
      assert.equal(await page.locator('#modal-root [data-firstrun-toggle="showShortcuts"]').count(), 1, 'first run offers website shortcuts');
      const firstRunEngine = page.locator('#modal-root [data-firstrun-field="searchEngine"]');
      assert.equal(await firstRunEngine.count(), 1, 'first run offers a search engine choice');
      assert.equal(await firstRunEngine.inputValue(), 'satine', 'Satine is the default search engine');
      assert.deepEqual(
        await firstRunEngine.locator('option').evaluateAll((opts) => opts.map((o) => o.value)),
        ['satine', 'duckduckgo', 'google', 'bing', 'yahoo', 'brave', 'startpage', 'ecosia'],
        'first run lists Satine and seven public search engines',
      );
      assert.equal(await page.locator('#modal-root .firstrun-field select[disabled]').count(), 0, 'no first-run choice is locked');
      assert.equal(await page.locator('#modal-root [data-action="firstrun-skip"]').count(), 1, 'first run has a Skip button');
      await page.click('#modal-root [data-firstrun-mode="easy"]');
      assert.equal(await page.locator('#modal-root [data-firstrun-mode="easy"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#modal-root [data-firstrun-mode="standard"]').getAttribute('aria-pressed'), 'false');
      await page.click('#modal-root [data-firstrun-mode="standard"]');
      // Pick a public engine in the first-run card. Finishing setup must save it and update the address bar.
      await firstRunEngine.selectOption('duckduckgo');
      assert.equal(await page.locator('#modal-root [data-firstrun-field="searchEngine"]').inputValue(), 'duckduckgo', 'the first-run card keeps the chosen search engine');
      await page.click('#modal-root [data-action="firstrun-finish"]');
      const firstRunDone = await waitFor(async () => {
        const s = await getState();
        return s.settings.firstRunComplete === true && s.settings.experienceMode === 'standard' ? s : null;
      }, 'first-time setup finishes in Standard Mode');
      assert.equal(firstRunDone.settings.textSize, 'normal');
      assert.equal(firstRunDone.settings.searchEngine, 'duckduckgo', 'first-time setup saves the chosen search engine');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => (await page.locator('#address-input').getAttribute('placeholder')) === 'Search with DuckDuckGo or enter an address', 'address bar placeholder follows the first-run search engine', 8000, 150);
      // Put Satine back so the rest of the run starts from the default engine.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #setting-searchEngine', { timeout: 5000 });
      await page.selectOption('#setting-searchEngine', 'satine');
      await waitFor(async () => (await getState()).settings.searchEngine === 'satine', 'search engine returns to Satine after first-time setup', 8000, 150);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => (await page.locator('#address-input').getAttribute('placeholder')) === 'Search with Satine or enter an address', 'address bar placeholder returns to Satine after first-time setup', 8000, 150);

      // Start browsing closes the Welcome tab and returns to the New Tab behind it.
      assert.equal(await clickWelcomeAction('start'), true, 'Welcome page should have a Start browsing button');
      const afterStart = await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 1 && s.tabs[0].newTab && s.tabs[0].url === 'about:newtab' && !s.tabs[0].loading ? s : null;
      }, 'Start browsing closes Welcome and shows New Tab', 10000, 150);
      const firstNewTabId = afterStart.activeTabId;

      // The Help menu reopens the Welcome page on demand.
      await clickMenuItem('Welcome to Satrine');
      await waitForActive((s, tab) => tab.url === 'satrine://welcome/' && !tab.loading, 'Help menu reopens the Welcome page', 10000);

      // The Welcome button opens Settings, and Settings can bring the Welcome page back.
      assert.equal(await clickWelcomeAction('settings'), true, 'Welcome page should have an Open Settings button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const settingsText = await page.locator('#modal-root').innerText();
      assert.match(settingsText, /Welcome page/);
      assert.ok(settingsText.includes(SLOGAN), 'Settings About box should show the Satrine slogan');
      assert.ok(!settingsText.includes('A Better Way to Browse.'), 'Settings About box should not show the old slogan');
      assert.equal(await page.locator('#modal-root [data-action="open-welcome"]').count(), 1, 'Settings has an Open Welcome Page button');
      await page.click('#modal-root [data-action="open-welcome"]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitForActive((s, tab) => tab.url === 'satrine://welcome/' && !tab.loading, 'Settings reopens the Welcome page', 10000);

      // Help -> Welcome must close an open Settings dialog and show the Welcome page.
      assert.equal(await clickWelcomeAction('settings'), true);
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await clickMenuItem('Welcome to Satrine');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      const afterModalHelp = await waitForActive((s, tab) => tab.url === 'satrine://welcome/' && !tab.loading, 'Help reopens Welcome and closes the Settings dialog', 10000);
      assert.equal(afterModalHelp.state.tabs.length, 2, 'Help does not create a duplicate Welcome tab');

      assert.equal(await clickWelcomeAction('start'), true);
      await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 1 && s.activeTabId === firstNewTabId && s.tabs[0].newTab && !s.tabs[0].loading ? s : null;
      }, 'Welcome closes back to New Tab after reopening', 10000, 150);

      // Start returns to the tab that opened Welcome, not to an unrelated New Tab.
      await page.click('#new-tab-button');
      const secondTab = await waitFor(async () => {
        const s = await getState();
        if (!s || s.tabs.length !== 2) return null;
        const active = s.tabs.find((t) => t.id === s.activeTabId);
        return active && active.newTab && active.id !== firstNewTabId && !active.loading ? s : null;
      }, 'second New Tab opens', 10000, 150);
      const secondTabId = secondTab.activeTabId;
      await clickMenuItem('Welcome to Satrine');
      await waitForActive((s, tab) => tab.url === 'satrine://welcome/' && !tab.loading, 'Welcome reopens from the second tab', 10000);
      assert.equal(await clickWelcomeAction('start'), true);
      await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 2 && s.activeTabId === secondTabId ? s : null;
      }, 'Start returns to the tab that opened Welcome', 10000, 150);
      // Let the tab strip finish re-rendering after Welcome closes before clicking the tab X.
      await sleep(350);
      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 1 && s.activeTabId === firstNewTabId && s.tabs[0].newTab ? s : null;
      }, 'second tab closes back to the first New Tab', 10000, 150);
    });

    await step('Welcome, New Tab, Settings, Help and Advanced Control Center pass axe-core accessibility checks', async () => {
      // axe-core runs inside each built-in page (their CSP blocks injected script tags, so the
      // source is evaluated directly). Any violation fails this step and prints its target nodes.
      const axeSource = require('axe-core').source;
      assert.ok(typeof axeSource === 'string' && axeSource.includes('axe.run'), 'axe-core should be installed as a devDependency');
      const AXE_RUN = `${axeSource}
;(async () => {
  try {
    const results = await axe.run(document);
    return results.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.length,
      targets: v.nodes.slice(0, 4).map((n) => (Array.isArray(n.target) ? n.target.join(' ') : String(n.target))),
    }));
  } catch (err) {
    return [{ id: 'axe-error', impact: 'error', help: String((err && err.message) || err), nodes: 0, targets: [] }];
  }
})()`;
      const assertNoViolations = (surface, violations) => {
        assert.ok(Array.isArray(violations), `axe-core should return a result list for ${surface}`);
        assert.deepEqual(violations, [], `${surface} should have no axe-core violations: ${JSON.stringify(violations)}`);
      };
      const dialogInfo = () => page.evaluate(() => {
        const root = document.getElementById('modal-root');
        const card = root.querySelector('.modal-card');
        const textOf = (ids) => (ids || '').split(/\s+/).filter(Boolean).map((id) => {
          const el = document.getElementById(id);
          return el ? el.textContent.trim() : '';
        }).join(' ').trim();
        return {
          role: card.getAttribute('role'),
          modal: card.getAttribute('aria-modal'),
          rootRole: root.getAttribute('role'),
          rootLabel: root.getAttribute('aria-label'),
          labelledbyText: textOf(card.getAttribute('aria-labelledby')),
          describedbyText: textOf(card.getAttribute('aria-describedby')),
          title: card.querySelector('.modal-head h2') ? card.querySelector('.modal-head h2').textContent.trim() : '',
          subtitle: card.querySelector('.modal-head p') ? card.querySelector('.modal-head p').textContent.trim() : '',
          focusInside: card.contains(document.activeElement),
        };
      });
      const before = await getState();
      assert.ok(before && before.tabs.length === 1, 'the axe check starts on the single New Tab');

      // New Tab and Welcome page.
      assertNoViolations('New Tab', await newTabEval(AXE_RUN));
      await clickMenuItem('Welcome to Satrine');
      await waitForActive((s, tab) => tab.url === 'satrine://welcome/' && !tab.loading, 'Welcome opens for the axe check', 10000);
      const welcomeHeading = await waitFor(async () => {
        const h1 = await welcomeEval(`(() => { const el = document.querySelector('h1'); return el ? el.textContent.trim() : ''; })()`);
        return h1 || null;
      }, 'Welcome page is ready for axe', 10000, 150);
      assert.ok(welcomeHeading.length > 0, 'Welcome page has a heading');
      await sleep(500);
      assertNoViolations('Welcome', await welcomeEval(AXE_RUN));
      assert.equal(await clickWelcomeAction('start'), true, 'Start closes Welcome after the axe check');
      await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 1 && s.activeTabId === before.activeTabId ? s : null;
      }, 'Welcome closes and returns to the New Tab', 10000, 150);

      // Settings dialog: one named dialog, switches named by their visible labels.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #settings-search', { timeout: 8000 });
      await page.waitForSelector('#modal-root:not([hidden]) .setting-row', { timeout: 8000 });
      await sleep(500);
      assertNoViolations('Settings', await page.evaluate(AXE_RUN));
      const settingsDialog = await dialogInfo();
      assert.equal(settingsDialog.role, 'dialog', 'the Settings card is the dialog');
      assert.equal(settingsDialog.modal, 'true', 'the Settings dialog is modal');
      assert.equal(settingsDialog.rootRole, null, 'the modal root is not a second dialog');
      assert.equal(settingsDialog.rootLabel, null, 'the modal root has no competing dialog name');
      assert.equal(settingsDialog.title, 'Settings');
      assert.equal(settingsDialog.labelledbyText, settingsDialog.title, 'the Settings dialog is named by its visible title');
      assert.equal(settingsDialog.describedbyText, settingsDialog.subtitle, 'the Settings dialog is described by its visible subtitle');
      assert.equal(settingsDialog.focusInside, true, 'keyboard focus starts inside the Settings dialog');
      const switchLabel = await page.evaluate(() => {
        const input = document.querySelector('#setting-highContrast');
        const textOf = (id) => (id && document.getElementById(id) ? document.getElementById(id).textContent.trim() : '');
        return {
          name: textOf(input && input.getAttribute('aria-labelledby')) || (document.querySelector('label[for="setting-highContrast"]') || {}).textContent || '',
          help: textOf(input && input.getAttribute('aria-describedby')),
        };
      });
      assert.equal(switchLabel.name.trim(), 'High contrast colors', 'the High contrast switch has its visible title as its name');
      assert.ok(switchLabel.help.length > 10, 'the High contrast switch is described by its help text');
      const torInfo = await page.evaluate(() => ({
        label: document.getElementById('tor-button').getAttribute('aria-label') || '',
        visible: document.getElementById('tor-label').textContent.trim(),
      }));
      assert.ok(torInfo.visible && torInfo.label.includes(torInfo.visible), `the Tor button name includes its visible text (${torInfo.label} / ${torInfo.visible})`);
      const tabsInfo = await page.evaluate(() => Array.from(document.querySelectorAll('#tabs .tab')).map((tab) => {
        const main = tab.querySelector('button.tab-main');
        const close = tab.querySelector('button.tab-close');
        return {
          groupRole: document.getElementById('tabs').getAttribute('role'),
          hasMain: Boolean(main), current: main ? main.getAttribute('aria-current') : null,
          nested: Boolean((main && main.querySelector('button, a[href], [role="button"]')) || (close && close.querySelector('button, a[href], [role="button"]'))),
        };
      }));
      assert.equal(tabsInfo.length, 1, 'one tab is open during the axe check');
      assert.equal(tabsInfo[0].groupRole, 'group', 'the tab strip is a labelled group');
      assert.equal(tabsInfo[0].hasMain, true, 'each tab has its own button');
      assert.equal(tabsInfo[0].current, 'true', 'the active tab button is marked current');
      assert.equal(tabsInfo[0].nested, false, 'no tab control is nested inside another control');
      await closeAnyModal();

      // Help & Support dialog.
      await clickMenuItem('Help & Support');
      await page.waitForSelector('#modal-root:not([hidden]) .help-grid', { timeout: 8000 });
      await sleep(500);
      assertNoViolations('Help', await page.evaluate(AXE_RUN));
      const helpDialog = await dialogInfo();
      assert.equal(helpDialog.role, 'dialog', 'the Help card is the dialog');
      assert.equal(helpDialog.rootRole, null, 'the modal root is not a second dialog');
      assert.equal(helpDialog.title, 'Help & Support');
      assert.equal(helpDialog.labelledbyText, helpDialog.title, 'the Help dialog is named by its visible title');
      assert.equal(helpDialog.describedbyText, helpDialog.subtitle, 'the Help dialog is described by its visible subtitle');
      assert.equal(helpDialog.focusInside, true, 'keyboard focus starts inside the Help dialog');
      await closeAnyModal();

      // Advanced Control Center dialog (Advanced Mode only); switch back to Standard Mode after.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #setting-experienceMode', { timeout: 8000 });
      await page.selectOption('#setting-experienceMode', 'advanced');
      await waitFor(async () => (await getState()).settings.experienceMode === 'advanced', 'Advanced Mode saved for the axe check', 8000, 150);
      await closeAnyModal();
      await page.waitForSelector('#advanced-button', { timeout: 8000 });
      await page.click('#advanced-button');
      await page.waitForSelector('#modal-root:not([hidden]) .adv-card .adv-tool-main', { timeout: 8000 });
      await sleep(600);
      assertNoViolations('Advanced Control Center', await page.evaluate(AXE_RUN));
      const advDialog = await dialogInfo();
      assert.equal(advDialog.role, 'dialog', 'the Advanced Control Center card is the dialog');
      assert.equal(advDialog.rootRole, null, 'the modal root is not a second dialog');
      assert.equal(advDialog.title, 'Advanced Control Center');
      assert.equal(advDialog.labelledbyText, advDialog.title, 'the Advanced Control Center dialog is named by its visible title');
      const advCards = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#modal-root .adv-tool-card'));
        const tabs = document.querySelector('#modal-root .adv-tabs');
        return {
          count: cards.length,
          mains: cards.filter((c) => c.querySelector('button.adv-tool-main')).length,
          favs: cards.filter((c) => c.querySelector('button.adv-fav')).length,
          nested: cards.some((c) => { const m = c.querySelector('button.adv-tool-main'); return m ? Boolean(m.querySelector('button, a[href], [role="button"]')) : true; }),
          tabsRole: tabs ? tabs.getAttribute('role') : null,
          tabsFit: tabs ? tabs.scrollWidth <= tabs.clientWidth + 1 : false,
          tabsInside: tabs ? Array.from(tabs.querySelectorAll('button')).every((b) => { const br = b.getBoundingClientRect(); const tr = tabs.getBoundingClientRect(); return br.width > 0 && br.left >= tr.left - 1 && br.right <= tr.right + 1 && br.bottom <= tr.bottom + 1; }) : false,
          tabTips: tabs ? Array.from(tabs.querySelectorAll('button')).every((b) => (b.getAttribute('title') || '').includes(' — ')) : false,
        };
      });
      assert.ok(advCards.count >= 15, 'Advanced Control Center lists every tool card');
      assert.equal(advCards.mains, advCards.count, 'each tool card has its own open button');
      assert.equal(advCards.favs, advCards.count, 'each tool card has its own pin button');
      assert.equal(advCards.nested, false, 'no Advanced Control Center button is nested inside another button');
      assert.equal(advCards.tabsRole, 'group', 'the Advanced tools bar is a labelled group');
      assert.equal(advCards.tabsFit, true, 'all 15 Advanced tool tabs fit in the tab bar without sideways scrolling');
      assert.equal(advCards.tabsInside, true, 'every Advanced tool tab stays inside the tab bar');
      assert.equal(advCards.tabTips, true, 'every Advanced tool tab has a tooltip that explains the tool');
      await closeAnyModal();
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #setting-experienceMode', { timeout: 8000 });
      await page.selectOption('#setting-experienceMode', 'standard');
      await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode restored after the axe check', 8000, 150);
      await closeAnyModal();
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'standard', 'Standard Mode applied after the axe check', 8000, 150);
    });

    await step('Satrine starts and built-in Tor connects', async () => {
      const st = await waitFor(async () => {
        const s = await getState();
        return s && s.tor && s.tor.status === 'connected' ? s : null;
      }, 'Tor connected', 120000, 300);
      assert.equal(st.tor.enabled, true);
      assert.equal(st.tor.port, 19050);
      assert.equal(st.settings.torEnabled, true);
      assert.equal(st.settings.vpnEnabled, true, 'Free VPN is enabled by default');
      assert.equal(st.vpn.enabled, true);
      assert.equal(st.vpn.provider, 'Cloudflare WARP');
      assert.equal(st.vpn.version, '4.2.1');
      assert.equal(st.vpn.waitingForTor, true, 'Free VPN stands by while Tor has priority');
      assert.equal(st.vpn.active, false);
      if (E2E_PORTABLE) {
        assert.equal(st.info.portable, true, 'portable.flag should turn on portable mode');
        assert.equal(fs.existsSync(path.join(USER_DATA, 'satrine.log')), true, 'portable data should be stored in SatrineData next to the exe');
        assert.equal(fs.existsSync(path.join(USER_DATA, 'tor-data')), true, 'portable Tor data should be stored in SatrineData next to the exe');
        assert.ok(st.downloads.length === 0 && path.resolve(DOWNLOAD_DIR).endsWith('Downloads'), 'portable downloads folder is next to the exe');
      }
    });

    await step('Default browser prompt, registration and settings option work', async () => {
      const st = await waitFor(async () => {
        const s = await getState();
        return s && s.defaultBrowser && s.defaultBrowser.checked ? s : null;
      }, 'default browser check', 30000, 250);
      assert.equal(st.defaultBrowser.supported, process.platform === 'win32');
      if (process.platform !== 'win32') return;

      // The app registers itself per user, so Windows lists Satrine in Default apps.
      const regExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
      const registered = execFileSync(regExe, [
        'query', 'HKCU\\Software\\RegisteredApplications', '/v', 'Satrine',
      ], { encoding: 'utf8', windowsHide: true });
      assert.match(registered, /StartMenuInternet\\Satrine\\Capabilities/i);
      const client = execFileSync(regExe, [
        'query', 'HKCU\\Software\\Clients\\StartMenuInternet\\Satrine\\Capabilities', '/v', 'ApplicationName',
      ], { encoding: 'utf8', windowsHide: true });
      assert.match(client, /Satrine/);

      const banner = page.locator('#default-banner');
      const row = page.locator('#modal-root .setting-row', { hasText: 'Default browser' });
      if (!st.defaultBrowser.isDefault) {
        await banner.waitFor({ state: 'visible', timeout: 10000 });
        assert.match(await banner.innerText(), /Make Satrine your default browser\?/);
        assert.equal(await banner.locator('[data-action="set-default"]').count(), 1, 'banner has a Set as default button');
        await banner.locator('[data-action="dismiss-default"]').click();
        await page.waitForSelector('#default-banner', { state: 'hidden', timeout: 5000 });

        await clickMenuItem('Settings');
        await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
        assert.match(await row.innerText(), /not your default browser yet/i);
        assert.equal(await page.locator('#modal-root [data-action="set-default"]').count(), 1, 'Settings has a Set as default button');
        await page.click('#modal-root [data-close-modal]');
        await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      } else {
        await page.waitForSelector('#default-banner', { state: 'hidden', timeout: 5000 });
        await clickMenuItem('Settings');
        await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
        assert.match(await row.innerText(), /default browser/i);
        await page.click('#modal-root [data-close-modal]');
        await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      }
    });

    await step('Satine is the built-in search engine and uses no public engine', async () => {
      // Submit the real search form on the New Tab page. It must open Satine results.
      const form = await app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => {
          try { return w.getURL().includes('/app/newtab.html'); } catch (_) { return false; }
        });
        if (!wc) return { ok: false, reason: 'new tab WebContents not found' };
        return wc.executeJavaScript(`(() => {
          const form = document.querySelector('form.search');
          const input = form && form.querySelector('input[name="q"]');
          if (!form || !input) return { ok: false, reason: 'search form not found' };
          input.value = 'tor check';
          const action = form.getAttribute('action');
          if (form.requestSubmit) form.requestSubmit(); else form.submit();
          return { ok: true, action };
        })()`);
      });
      assert.equal(form.ok, true, `New Tab search form should be usable: ${JSON.stringify(form)}`);
      assert.equal(form.action, 'satine://search/');

      const satineTab = await waitForActive((st, tab) => tab.url.startsWith('satine://search/') && !tab.loading, 'New Tab form opens Satine results', 20000);
      assert.equal(new URL(satineTab.tab.url).searchParams.get('q'), 'tor check');
      await waitFor(async () => (await page.inputValue('#address-input')) === satineTab.tab.url, 'address bar shows Satine URL after New Tab search', 8000, 150);
      const satineText = await waitForTabText('satine://search/', (text) => text.includes('Tor Project — Tor Check') && text.includes('Satine'), 'Satine results page loaded', 15000);
      assert.match(satineText, /never asks another search engine/i);

      const info = await app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => {
          try { return w.getURL().startsWith('satine://search/'); } catch (_) { return false; }
        });
        if (!wc) return null;
        return wc.executeJavaScript(`(() => {
          const results = Array.from(document.querySelectorAll('.result')).map((a) => ({
            title: a.querySelector('.r-title') ? a.querySelector('.r-title').textContent : '',
            href: a.href,
            badge: a.querySelector('.badge') ? a.querySelector('.badge').textContent : '',
          }));
          const form = document.querySelector('form.search');
          return {
            url: location.href,
            title: document.title,
            formAction: form ? form.getAttribute('action') : null,
            scripts: document.scripts.length,
            results,
          };
        })()`);
      });
      assert.ok(info, 'Satine results page should be inspectable');
      assert.equal(info.formAction, 'satine://search/', 'Satine form must submit only to Satine');
      assert.equal(info.scripts, 0, 'Satine page has no scripts');
      assert.equal(info.results[0].title, 'Tor Project — Tor Check');
      assert.equal(info.results[0].href, 'https://check.torproject.org/');
      assert.equal(info.results[0].badge, 'Satine Index');
      assert.ok(info.results.every((r) => /^https:\/\//.test(r.href)));
      assert.ok(info.results.every((r) => !/duckduckgo|google\.[a-z.]+\/search|bing\.com\/search|search\.brave\.com|startpage\.com/i.test(r.href)), 'results must not point at public search engines');

      // Address bar search text also goes to Satine, not to a public engine.
      await page.fill('#address-input', 'python docs');
      await page.press('#address-input', 'Enter');
      const addressSearch = await waitForActive((st, tab) => {
        if (!tab.url.startsWith('satine://search/') || tab.loading) return false;
        try { return new URL(tab.url).searchParams.get('q') === 'python docs'; } catch (_) { return false; }
      }, 'address bar opens Satine results', 20000);
      assert.equal(addressSearch.tab.url, 'satine://search/?q=python%20docs');
      await waitFor(async () => (await page.inputValue('#address-input')) === addressSearch.tab.url, 'address bar shows Satine URL after address search', 8000, 150);
      const docsText = await waitForTabText('satine://search/', (text) => text.includes('Python Documentation') && text.includes('docs.python.org'), 'Satine Python docs result', 15000);
      assert.match(docsText, /Python Documentation/);
      const st = await getState();
      assert.ok(st.history.some((h) => h.url.startsWith('satine://search/')), 'normal-tab Satine searches are saved in local history');
    });

    await step('Search engine can be changed in Settings', async () => {
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const engineSelect = page.locator('#setting-searchEngine');
      assert.equal(await engineSelect.count(), 1, 'Settings has a search engine select');
      assert.equal(await engineSelect.inputValue(), 'satine', 'Satine is selected by default');
      assert.deepEqual(
        await engineSelect.locator('option').evaluateAll((opts) => opts.map((o) => o.value)),
        ['satine', 'duckduckgo', 'google', 'bing', 'yahoo', 'brave', 'startpage', 'ecosia', 'custom'],
        'Settings lists Satine, seven public search engines and Custom search',
      );
      assert.equal(await engineSelect.locator('option').first().innerText(), 'Satine (built in)');

      // Pick DuckDuckGo. The setting is saved, the help text changes, and the address bar follows.
      await engineSelect.selectOption('duckduckgo');
      await waitFor(async () => (await getState()).settings.searchEngine === 'duckduckgo', 'search engine setting saves DuckDuckGo', 8000, 150);
      await waitFor(async () => (await page.locator('#address-input').getAttribute('placeholder')) === 'Search with DuckDuckGo or enter an address', 'address bar placeholder shows DuckDuckGo', 8000, 150);
      await waitFor(async () => {
        const text = await page.locator('#modal-root .setting-row').filter({ has: page.locator('#setting-searchEngine') }).innerText();
        return /duckduckgo\.com/i.test(text) ? text : null;
      }, 'Settings help text explains where DuckDuckGo queries go', 5000, 100);
      assert.equal(await page.locator('#setting-searchEngine').inputValue(), 'duckduckgo', 'the Settings select keeps the new choice');
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Address bar search words now open the DuckDuckGo results page. DuckDuckGo can redirect to
      // another DuckDuckGo page (for example with extra parameters), so match its host and query.
      await page.fill('#address-input', 'saturn rings');
      await page.press('#address-input', 'Enter');
      const addressDuckUrl = /^https:\/\/([a-z0-9-]+\.)?duckduckgo\.com\/.*[?&]q=saturn(%20|\+)rings/;
      const addressEngine = await waitForActive((st, tab) => addressDuckUrl.test(tab.url), 'address bar opens the DuckDuckGo results page', 15000);
      assert.match(addressEngine.tab.url, addressDuckUrl, 'the query is sent to DuckDuckGo');

      // The New Tab search box follows the chosen engine too.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.private, 'new tab for the search engine test', 10000);
      const newTabForm = await waitFor(async () => {
        const info = await newTabEval(`(() => {
          const form = document.querySelector('form.search');
          const input = form && form.querySelector('input[name="q"]');
          return form && input ? { placeholder: input.placeholder, label: input.getAttribute('aria-label') } : null;
        })()`);
        return info && /DuckDuckGo/.test(info.placeholder || '') ? info : null;
      }, 'New Tab search box shows DuckDuckGo', 10000, 150);
      assert.equal(newTabForm.label, 'Search DuckDuckGo');
      const submitted = await app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => {
          try { return w.getURL().includes('/app/newtab.html'); } catch (_) { return false; }
        });
        if (!wc) return { ok: false, reason: 'new tab WebContents not found' };
        return wc.executeJavaScript(`(() => {
          const form = document.querySelector('form.search');
          const input = form && form.querySelector('input[name="q"]');
          if (!form || !input) return { ok: false, reason: 'search form not found' };
          input.value = 'python docs';
          if (form.requestSubmit) form.requestSubmit(); else form.submit();
          return { ok: true };
        })()`);
      });
      assert.equal(submitted.ok, true, `New Tab search form should submit with the chosen engine: ${JSON.stringify(submitted)}`);
      const newTabDuckUrl = /^https:\/\/([a-z0-9-]+\.)?duckduckgo\.com\/.*[?&]q=python(%20|\+)docs/;
      const newTabEngine = await waitForActive((st, tab) => newTabDuckUrl.test(tab.url), 'New Tab search opens the DuckDuckGo results page', 15000);
      assert.match(newTabEngine.tab.url, newTabDuckUrl, 'the New Tab query is sent to DuckDuckGo');

      // Custom search: save a name and an https address. An http address is refused, and the
      // saved name shows in the engine list and the address bar placeholder.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.fill('#setting-customSearchName', 'My Library');
      await page.keyboard.press('Tab');
      await waitFor(async () => (await getState()).settings.customSearchName === 'My Library', 'custom search name saves', 8000, 150);
      await page.fill('#setting-customSearchUrl', 'http://insecure.example.org/?q=%s');
      await page.keyboard.press('Tab');
      await sleep(500);
      assert.equal((await getState()).settings.customSearchUrl, '', 'an http custom search address is refused');
      await page.fill('#setting-customSearchUrl', 'https://search.example.org/find?q=%s');
      await page.keyboard.press('Tab');
      await waitFor(async () => (await getState()).settings.customSearchUrl === 'https://search.example.org/find?q=%s', 'custom search address saves', 8000, 150);
      const customEntry = await waitFor(async () => {
        const s = await getState();
        const engine = s && s.info && Array.isArray(s.info.searchEngines) ? s.info.searchEngines.find((e) => e.id === 'custom') : null;
        return engine && engine.name === 'My Library' ? engine : null;
      }, 'the engine list shows the saved custom search name', 8000, 150);
      assert.equal(customEntry.host, 'search.example.org');
      await page.selectOption('#setting-searchEngine', 'custom');
      await waitFor(async () => (await getState()).settings.searchEngine === 'custom', 'custom search can be selected', 8000, 150);
      await waitFor(async () => (await page.locator('#address-input').getAttribute('placeholder')) === 'Search with My Library or enter an address', 'address bar placeholder shows the custom search name', 8000, 150);

      // Switch back to Satine and check the default is restored for the rest of the run.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.selectOption('#setting-searchEngine', 'satine');
      await waitFor(async () => (await getState()).settings.searchEngine === 'satine', 'search engine setting returns to Satine', 8000, 150);
      await waitFor(async () => {
        const text = await page.locator('#modal-root .setting-row').filter({ has: page.locator('#setting-searchEngine') }).innerText();
        return /built into Satrine/i.test(text) ? text : null;
      }, 'Settings help text describes Satine after switching back', 5000, 100);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => (await page.locator('#address-input').getAttribute('placeholder')) === 'Search with Satine or enter an address', 'address bar placeholder returns to Satine', 8000, 150);

      // Close the extra test tab so later steps start with the same one tab as before.
      await sleep(350);
      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        return s && s.tabs.length === 1 ? s : null;
      }, 'search engine test tab closes', 10000, 150);
      // The renderer resets the address bar when the active tab changes. Wait for that render,
      // then type, so the next search is not replaced by the remaining tab's old address.
      await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((item) => item.id === s.activeTabId);
        return Boolean(tab && (await page.inputValue('#address-input')) === tab.url);
      }, 'address bar shows the remaining tab address', 8000, 150);

      // Search from the address bar again: Satine must answer now that it is selected again.
      await page.fill('#address-input', 'tor check');
      assert.equal(await page.inputValue('#address-input'), 'tor check', 'address bar holds the next search words');
      await page.press('#address-input', 'Enter');
      const satineAgain = await waitForActive((st, tab) => {
        if (!tab.url.startsWith('satine://search/') || tab.loading) return false;
        try { return new URL(tab.url).searchParams.get('q') === 'tor check'; } catch (_) { return false; }
      }, 'address bar returns to Satine results after switching back', 15000);
      assert.equal(satineAgain.tab.url, 'satine://search/?q=tor%20check');
      await waitFor(async () => (await page.inputValue('#address-input')) === satineAgain.tab.url, 'address bar shows the Satine URL after switching back', 8000, 150);
    });

    await step('Normal tab, address bar, HTTPS-Only and Tor exit work', async () => {
      await navigate('https://check.torproject.org/api/ip', { expect: 'check.torproject.org/api/ip', timeout: 60000 });
      const body = await waitForTabText('check.torproject.org/api/ip', (text) => {
        try { return JSON.parse(text).IsTor === true; } catch (_) { return false; }
      }, 'Tor check JSON with IsTor true', 90000);
      const data = JSON.parse(body);
      assert.equal(data.IsTor, true);
      assert.ok(data.IP);

      const fp = await app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => {
          try { return w.getURL().includes('check.torproject.org'); } catch (_) { return false; }
        });
        return wc.executeJavaScript(`(async () => {
          const uad = navigator.userAgentData;
          const high = uad ? await uad.getHighEntropyValues(['fullVersionList', 'uaFullVersion', 'architecture', 'bitness', 'formFactors', 'platformVersion']) : null;
          return {
            ua: navigator.userAgent,
            uad: uad ? uad.brands.map((b) => ({ brand: b.brand, version: b.version })) : [],
            high,
            platform: navigator.platform,
            languages: Array.from(navigator.languages || []),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            offset: new Date().getTimezoneOffset(),
            webdriver: navigator.webdriver,
            rtc: typeof window.RTCPeerConnection,
            hardware: navigator.hardwareConcurrency
          };
        })()`);
      });
      assert.ok(fp.ua.includes('Chrome/'), 'user agent should identify Chromium');
      assert.ok(!fp.ua.includes('Electron'), 'user agent must not reveal Electron');
      const uaChrome = /Chrome\/(\d+)\.0\.0\.0 Safari\/537\.36$/.exec(fp.ua);
      assert.ok(uaChrome, 'the user agent uses the reduced Chrome version format (Chrome/<major>.0.0.0)');
      const fpBrands = chromeBrandList(fp.high && fp.high.uaFullVersion);
      assert.equal(fpBrands.major, uaChrome[1], 'the full Chrome version matches the major version in the user agent');
      assert.deepEqual(fp.uad, fpBrands.brands, 'User-Agent Client Hints brands match real Chrome (GREASE brand, version and order)');
      assert.deepEqual(fp.high.fullVersionList, fpBrands.fullVersionList, 'the high-entropy full version list matches the brand list');
      assert.equal(fp.high.uaFullVersion, fp.high.fullVersionList.find((b) => b.brand === 'Google Chrome').version, 'the full Chrome version is carried in the client hints');
      assert.ok(/^\d+\.\d+\.\d+\.\d+$/.test(fp.high.uaFullVersion), 'the full Chrome version has four parts');
      assert.deepEqual(fp.high.formFactors, ['Desktop']);
      assert.equal(fp.high.architecture, 'x86');
      assert.equal(fp.high.bitness, '64');
      assert.equal(fp.platform, 'Win32');
      assert.deepEqual(fp.languages, ['en-US', 'en']);
      assert.equal(fp.timezone, 'UTC');
      assert.equal(fp.offset, 0);
      assert.equal(fp.webdriver, false);
      assert.equal(fp.rtc, 'undefined');
      assert.equal(fp.hardware, 4);

      // HTTP is upgraded to HTTPS by the browser before the request leaves.
      await page.fill('#address-input', 'http://example.com/');
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab, tabs) => /^https:\/\/example\.com\/?$/.test(tab.url) && !tab.loading,
        'HTTP example.com upgraded to HTTPS', 60000);
      const exampleText = await waitForTabText('example.com', (text) => /documentation examples|Example Domain/i.test(text), 'example.com body loaded', 30000);
      assert.match(exampleText, /documentation examples/i);
      const st = await getState();
      assert.ok(st.stats.httpsUpgrades >= 1, 'HTTPS-Only should record at least one upgrade');
    });

    await step('Local page loads, cookie is set, and tracker request is blocked', async () => {
      await page.fill('#address-input', `http://127.0.0.1:${port}/setcookie`);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.url === pageUrl && !tab.loading, 'local page after cookie redirect', 20000);
      await waitForTabText('/page', (text) => text.includes('cookie=normal'), 'normal tab cookie', 15000);
      await waitFor(async () => (await getState()).stats.trackersBlocked >= 1, 'tracker blocked count', 10000);
    });

    await step('Ad blocking with free filter lists cancels ad requests, hides ad spaces and can be turned off', async () => {
      // demo.localhost is a loopback name that the filter engine treats as a real website.
      const adblockUrl = `http://demo.localhost:${port}/adblock`;
      const before = (await getState()).stats.adsBlocked;
      await page.fill('#address-input', adblockUrl);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.url === adblockUrl && !tab.loading, 'local ad blocking test page', 20000);
      await waitForTabText('/adblock', (text) => text.includes('Ad blocking test page'), 'ad blocking test page text', 15000);
      const adblockDom = () => webEval('/adblock', `(() => {
        const display = (selector) => { const el = document.querySelector(selector); return el ? getComputedStyle(el).display : 'missing'; };
        return {
          baseAd: display('.adDisplay-module-test'),
          idAd: display('#yahoo_ads'),
          classAd: display('.advertisement.leaderboard'),
          normal: display('#normal-content'),
          probes: window.__adResults || null,
        };
      })()`);
      await waitFor(async () => (await getState()).stats.adsBlocked >= before + 2, 'ad blocking cancels ad and tracking requests', 10000);
      await waitFor(async () => {
        const dom = await adblockDom();
        return dom && dom.baseAd === 'none' && dom.idAd === 'none' && dom.classAd === 'none' && dom.normal !== 'none'
          && dom.probes && dom.probes.ad === 'error' && dom.probes.geo === 'error' ? dom : null;
      }, 'ad spaces are hidden, ad image requests fail and normal content stays visible', 10000);
      const onDom = await adblockDom();
      assert.equal(onDom.normal, 'block', 'normal page content stays visible');
      assert.ok(onDom.probes && onDom.probes.ad === 'error' && onDom.probes.geo === 'error', 'ad image requests fail instead of loading');
      const blockedOn = (await getState()).stats.adsBlocked;
      assert.equal((await getState()).settings.blockAds, true, 'ad blocking is on by default');

      // The Settings switch turns ad blocking off, reloads the open page and lets the ad spaces return.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.click('#modal-root [data-settings-cat="privacy"]');
      await page.waitForSelector('#modal-root .setting-row:has(#setting-blockAds)', { state: 'visible', timeout: 5000 });
      assert.equal(await page.locator('#setting-blockAds').isChecked(), true, 'Settings shows Ad blocking on');
      await toggleSwitch('setting-blockAds');
      await waitFor(async () => (await getState()).settings.blockAds === false, 'ad blocking switch saves off', 8000, 150);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => {
        const dom = await adblockDom();
        return dom && dom.baseAd !== 'none' && dom.idAd !== 'none' && dom.classAd !== 'none' ? dom : null;
      }, 'ad spaces return when ad blocking is off', 15000);
      await sleep(1200);
      assert.equal((await getState()).stats.adsBlocked, blockedOn, 'no ad requests are blocked while ad blocking is off');

      // Turn ad blocking back on; the page reloads and ads are blocked and hidden again.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.click('#modal-root [data-settings-cat="privacy"]');
      await page.waitForSelector('#modal-root .setting-row:has(#setting-blockAds)', { state: 'visible', timeout: 5000 });
      assert.equal(await page.locator('#setting-blockAds').isChecked(), false, 'Settings shows Ad blocking off');
      await toggleSwitch('setting-blockAds');
      await waitFor(async () => (await getState()).settings.blockAds === true, 'ad blocking switch saves on', 8000, 150);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => (await getState()).stats.adsBlocked >= blockedOn + 2, 'ad requests are blocked again after turning ad blocking on', 15000);
      await waitFor(async () => {
        const dom = await adblockDom();
        return dom && dom.baseAd === 'none' && dom.idAd === 'none' && dom.classAd === 'none' && dom.normal !== 'none' ? dom : null;
      }, 'ad spaces are hidden again after turning ad blocking on', 15000);

      // Return to the standard local test page for the next checks.
      await page.fill('#address-input', pageUrl);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.url === pageUrl && !tab.loading, 'local page after ad blocking checks', 20000);
      await waitForTabText('/page', (text) => text.includes('cookie=normal'), 'normal tab cookie after ad blocking checks', 15000);
    });

    await step('Satrine AI answers through Tor without an API key', async () => {
      await page.click('#ai-button');
      await page.waitForSelector('#ai-panel:not([hidden])', { timeout: 5000 });
      await page.fill('#ai-input', 'Reply with exactly: SATRINE_AI_OK');
      await page.press('#ai-input', 'Enter');
      const reply = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allTextContents();
        return items.length ? items : null;
      }, 'Satrine AI reply', 110000, 400);
      const joined = reply.join('\n');
      assert.match(joined, /SATRINE_AI_OK/, `AI reply should contain the requested token, got: ${joined.slice(0, 400)}`);
      assert.match(joined, /keyless/i, 'reply should show a keyless provider label');
      assert.ok(!/Local fallback|Free tier limit|Connection problem/.test(joined), `AI should not use an error or fallback: ${joined.slice(0, 400)}`);
      await page.click('#ai-close');
      await page.waitForSelector('#ai-panel', { state: 'hidden', timeout: 5000 });
    });

    await step('Bookmark, history, find-in-page and settings panels work', async () => {
      await page.click('#star-button');
      const marked = await waitFor(async () => {
        const st = await getState();
        return st.bookmarks.some((b) => b.url === pageUrl) ? st : null;
      }, 'local page bookmarked', 10000);
      const localBookmark = marked.bookmarks.find((b) => b.url === pageUrl);
      assert.equal(localBookmark.title, 'Satrine Test Page');

      await page.click('#bookmarks-button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const bookmarkModal = await page.locator('#modal-root').innerText();
      assert.match(bookmarkModal, /Bookmarks/);
      assert.match(bookmarkModal, /Satrine Test Page/);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Verify the real application-menu command path (the same handlers the keyboard accelerators call).
      await clickMenuItem('Show History');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const historyText = await page.locator('#modal-root').innerText();
      assert.match(historyText, /History/);
      assert.match(historyText, /Satrine Test Page/);
      assert.match(historyText, /check\.torproject\.org/);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      await clickMenuItem('Find in Page');
      await page.waitForSelector('#find-bar:not([hidden])', { timeout: 5000 });
      await page.fill('#find-input', 'gas giant');
      await waitFor(async () => {
        const text = await page.locator('#find-count').innerText();
        return /^[1-9]\d*\/[1-9]\d*$/.test(text.trim());
      }, 'find in page matches', 8000, 150);
      await page.click('#find-close');
      await page.waitForSelector('#find-bar', { state: 'hidden', timeout: 5000 });

      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const settingsText = await page.locator('#modal-root').innerText();
      assert.match(settingsText, /Settings/);
      assert.match(settingsText, /Tor is not a VPN/);
      assert.match(settingsText, /Free VPN/);
      assert.match(settingsText, /Tor shield has priority/);
      assert.equal(await page.locator('#setting-vpnEnabled').isChecked(), true, 'Free VPN switch is on by default');
      assert.match(settingsText, /Kilo Gateway/);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
    });

    await step('Theme color wheel, background upload and logo branding work', async () => {
      const bgFile = path.join(TEST_ROOT, 'theme-bg.png');
      fs.writeFileSync(bgFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));

      // The homepage Satrine emblem is tinted with the active theme colors. Read the tint tables
      // (the SVG filter values) from the visible normal New Tab page.
      const visibleLogo = () => app.evaluate(async ({ webContents, session }) => {
        const normal = session.fromPartition('persist:satrine');
        for (const wc of webContents.getAllWebContents()) {
          try {
            if (wc.isDestroyed() || !wc.getURL().includes('newtab.html') || wc.session !== normal) continue;
            const info = await wc.executeJavaScript(`(() => {
              if (document.visibilityState !== 'visible') return null;
              const filter = document.getElementById('satrine-logo-tint');
              const img = document.querySelector('.logo');
              if (!filter || !img) return null;
              const table = (tag) => { const node = filter.querySelector(tag); return node ? node.getAttribute('tableValues') || '' : ''; };
              return { r: table('feFuncR'), g: table('feFuncG'), b: table('feFuncB'), original: document.documentElement.classList.contains('logo-original'), loaded: img.complete && img.naturalWidth > 0, filter: window.getComputedStyle(img).filter || '' };
            })()`);
            if (info) return info;
          } catch (_) { /* ignore loading views */ }
        }
        return null;
      });
      const waitForLogo = (theme, label) => waitFor(async () => {
        const want = theme && theme.logoFilter;
        if (!want) return null;
        const got = await visibleLogo();
        return got && got.r === want.r && got.g === want.g && got.b === want.b ? got : null;
      }, label, 8000, 150);
      const titleLogoInfo = () => page.evaluate(() => {
        const filter = document.getElementById('satrine-logo-tint');
        const img = document.querySelector('.brand-mark');
        const table = (tag) => { const node = filter ? filter.querySelector(tag) : null; return node ? node.getAttribute('tableValues') || '' : ''; };
        return { r: table('feFuncR'), g: table('feFuncG'), b: table('feFuncB'), original: document.body.classList.contains('logo-original'), filter: img ? window.getComputedStyle(img).filter || '' : '' };
      });
      const waitForTitleLogo = (theme, label) => waitFor(async () => {
        const want = theme && theme.logoFilter;
        if (!want) return null;
        const got = await titleLogoInfo();
        return got && got.r === want.r && got.g === want.g && got.b === want.b ? got : null;
      }, label, 8000, 150);
      const visibleBuiltInLogo = (prefix, selector) => app.evaluate(async ({ webContents }, payload) => {
        for (const wc of webContents.getAllWebContents()) {
          try {
            if (!wc.getURL().startsWith(payload.prefix)) continue;
            const info = await wc.executeJavaScript(`(() => {
              if (document.visibilityState !== 'visible') return null;
              const filter = document.getElementById('satrine-logo-tint');
              const img = document.querySelector(${JSON.stringify(payload.selector)});
              if (!filter || !img) return null;
              const table = (tag) => { const node = filter.querySelector(tag); return node ? node.getAttribute('tableValues') || '' : ''; };
              return { r: table('feFuncR'), g: table('feFuncG'), b: table('feFuncB'), src: img.getAttribute('src') || '', original: document.documentElement.classList.contains('logo-original'), loaded: img.complete && img.naturalWidth > 0, filter: window.getComputedStyle(img).filter || '' };
            })()`);
            if (info) return info;
          } catch (_) { /* ignore loading views */ }
        }
        return null;
      }, { prefix, selector });
      const waitForBuiltInLogo = (theme, prefix, selector, label) => waitFor(async () => {
        const want = theme && theme.logoFilter;
        if (!want) return null;
        const got = await visibleBuiltInLogo(prefix, selector);
        return got && got.r === want.r && got.g === want.g && got.b === want.b ? got : null;
      }, label, 10000, 150);

      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.private, 'new tab for theme test', 10000);
      await waitFor(async () => (await newTabEval(`document.readyState === 'complete' && Boolean(document.getElementById('newtab-themes-button'))`)) === true, 'newtab theme button ready', 10000, 150);
      // The default Satrine Dark theme with no custom accent shows the original purple, blue and
      // orange Satrine artwork (the same as the desktop icon) on the title bar and the New Tab.
      const defaultLogo = await waitFor(async () => {
        const got = await visibleLogo();
        return got && got.loaded && got.original && !/satrine-logo-tint/.test(got.filter) && !got.filter.includes('url(') && /drop-shadow/.test(got.filter) ? got : null;
      }, 'New Tab logo shows the original Satrine artwork on the default theme', 8000, 150);
      assert.ok(defaultLogo.original, 'the default New Tab logo is the original artwork');
      const defaultTitle = await waitFor(async () => {
        const got = await titleLogoInfo();
        return got && got.original && !/satrine-logo-tint/.test(got.filter) && !got.filter.includes('url(') && /drop-shadow/.test(got.filter) ? got : null;
      }, 'title bar logo shows the original Satrine artwork on the default theme', 8000, 150);
      assert.ok(defaultTitle.original, 'the default title bar logo is the original artwork');
      await newTabEval(`document.getElementById('newtab-themes-button').click()`);
      await page.waitForSelector('#theme-accent-picker', { timeout: 5000 });
      assert.match(await page.locator('#modal-root').innerText(), /Color wheel/);
      assert.match(await page.locator('#modal-root').innerText(), /Theme background/);

      // A very dark pick must be lifted so the controls stay visible.
      await page.evaluate(() => {
        const el = document.querySelector('#theme-accent-picker');
        el.value = '#000000';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      const dark = await waitFor(async () => {
        const st = await getState();
        return st.settings.themeAccent === '#000000' && st.info.theme.accent !== '#000000' ? st : null;
      }, 'very dark accent gets a contrast floor', 8000, 150);
      const darkLogo = await page.evaluate(() => {
        const img = document.querySelector('.brand-mark');
        return {
          tag: img ? img.tagName : '',
          src: img ? img.getAttribute('src') : '',
          loaded: Boolean(img && img.complete && img.naturalWidth > 0),
          accent: getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim(),
        };
      });
      assert.equal(darkLogo.accent, dark.info.theme.rgb, 'the lifted accent is applied to the browser UI');
      assert.equal(darkLogo.tag, 'IMG', 'the title bar logo is the Satrine brand image');
      assert.equal(darkLogo.src, 'brand/satrine-mark.png', 'the title bar uses the new Satrine artwork');
      assert.ok(darkLogo.loaded, 'the title bar brand image is loaded');
      await waitFor(async () => {
        const logo = await newTabEval(`(() => {
          const img = document.querySelector('.logo');
          return img ? { tag: img.tagName, src: img.getAttribute('src'), loaded: img.complete && img.naturalWidth > 0 } : null;
        })()`);
        return logo && logo.tag === 'IMG' && logo.src === 'brand/satrine-mark.png' && logo.loaded ? true : null;
      }, 'newtab shows the Satrine brand image', 8000, 150);
      const darkTint = await waitForLogo(dark.info.theme, 'New Tab logo takes the chosen accent color');
      assert.equal(darkTint.loaded, true, 'the tinted New Tab logo image is loaded');
      assert.match(darkTint.filter, /satrine-logo-tint/, 'the New Tab logo is painted through the theme tint filter');
      const darkTitle = await waitForTitleLogo(dark.info.theme, 'title bar logo takes the chosen accent color');
      assert.match(darkTitle.filter, /satrine-logo-tint/, 'the title bar logo is painted through the theme tint filter');

      // The chosen color must stay in the UI, on the open New Tab, on a new tab, and after switching tabs.
      const chosenAccent = dark.info.theme.accent.toLowerCase();
      const firstNewTabId = (await getState()).activeTabId;
      await waitFor(async () => {
        const accent = await newTabEval(`getComputedStyle(document.documentElement).getPropertyValue('--amber').trim()`);
        return typeof accent === 'string' && accent.toLowerCase() === chosenAccent ? accent : null;
      }, 'open New Tab uses the chosen accent color', 8000, 150);
      const visibleNewTabAccent = (wanted) => app.evaluate(async ({ webContents, session }, target) => {
        const normal = session.fromPartition('persist:satrine');
        for (const wc of webContents.getAllWebContents()) {
          try {
            if (wc.isDestroyed() || !wc.getURL().includes('newtab.html') || wc.session !== normal) continue;
            const info = await wc.executeJavaScript(`({ accent: getComputedStyle(document.documentElement).getPropertyValue('--amber').trim(), visible: document.visibilityState === 'visible' })`);
            if (info.visible) return info.accent.toLowerCase() === target ? info.accent : `wrong:${info.accent}`;
          } catch (_) { /* ignore loading views */ }
        }
        return null;
      }, wanted);
      await page.click('#new-tab-button');
      const secondNewTab = await waitForActive((st, tab) => tab.newTab && !tab.private && tab.id !== firstNewTabId, 'new tab after the accent change', 10000);
      const secondNewTabId = secondNewTab.tab.id;
      const newTabAccent = await waitFor(async () => {
        const accent = await visibleNewTabAccent(chosenAccent);
        return accent && accent.toLowerCase() === chosenAccent ? accent : null;
      }, 'the new tab keeps the chosen accent color', 10000, 150);
      assert.equal(newTabAccent.toLowerCase(), chosenAccent, 'a new tab starts with the chosen accent');
      // Switch back to the first New Tab and then forward again: the chrome and the page keep the color.
      await page.click(`.tab[data-tab-id="${firstNewTabId}"]`);
      await waitFor(async () => {
        const st = await getState();
        const rgb = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim());
        return st.activeTabId === firstNewTabId && rgb === dark.info.theme.rgb ? st : null;
      }, 'tab switch back keeps the chosen accent in the browser UI', 8000, 150);
      const backAccent = await waitFor(async () => {
        const accent = await visibleNewTabAccent(chosenAccent);
        return accent && accent.toLowerCase() === chosenAccent ? accent : null;
      }, 'switching back keeps the chosen accent on the New Tab', 8000, 150);
      assert.equal(backAccent.toLowerCase(), chosenAccent);
      await page.click(`.tab[data-tab-id="${secondNewTabId}"]`);
      const forwardAccent = await waitFor(async () => {
        const st = await getState();
        const accent = await visibleNewTabAccent(chosenAccent);
        return st.activeTabId === secondNewTabId && accent && accent.toLowerCase() === chosenAccent ? accent : null;
      }, 'switching forward keeps the chosen accent on the New Tab', 8000, 150);
      assert.equal(forwardAccent.toLowerCase(), chosenAccent);
      await page.click('.tab.active .tab-close');
      await waitFor(async () => (await getState()).activeTabId === firstNewTabId, 'extra new tab closed after the accent check', 10000, 150);

      // The gallery closed when the new tab opened. Reopen it from the active New Tab for the upload checks.
      await waitFor(async () => (await newTabEval(`document.readyState === 'complete' && Boolean(document.getElementById('newtab-themes-button'))`)) === true, 'newtab theme button ready again', 10000, 150);
      await newTabEval(`document.getElementById('newtab-themes-button').click()`);
      await page.waitForSelector('#theme-accent-picker', { timeout: 5000 });

      // Dragging the color wheel fires input events without a change event. The pick must save while picking.
      await page.evaluate(() => {
        const el = document.querySelector('#theme-accent-picker');
        el.value = '#38bdf8';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const skyState = await waitFor(async () => {
        const st = await getState();
        return st.settings.themeAccent === '#38bdf8' && st.info.theme.accent === '#38bdf8' ? st : null;
      }, 'color wheel pick is saved while picking', 8000, 150);
      const skyTint = await waitForLogo(skyState.info.theme, 'New Tab logo follows the live color wheel pick');
      assert.notEqual(skyTint.r, darkTint.r, 'the homepage logo tint changes with the accent color');
      const skyTitle = await waitForTitleLogo(skyState.info.theme, 'title bar logo follows the live color wheel pick');
      assert.notEqual(skyTitle.r, darkTitle.r, 'the title bar logo tint changes with the accent color');
      await waitFor(async () => {
        const accent = await newTabEval(`getComputedStyle(document.documentElement).getPropertyValue('--amber').trim()`);
        return typeof accent === 'string' && accent.toLowerCase() === '#38bdf8' ? accent : null;
      }, 'open New Tab follows the live color wheel pick', 8000, 150);

      await app.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      }, bgFile);
      await page.click('[data-action="theme-upload-bg"]');
      const uploaded = await waitFor(async () => {
        const st = await getState();
        return st.settings.themeBackground === 'image/png' && st.settings.themeBackgroundName === 'theme-bg.png' && st.info.theme.backgroundUrl ? st : null;
      }, 'theme background uploaded', 8000, 150);
      assert.equal(fs.existsSync(path.join(USER_DATA, 'theme-background.img')), true, 'theme image is copied to user data');
      assert.ok(uploaded.info.theme.backgroundUrl.startsWith('satrine://theme/bg/'), 'background URL uses the guarded protocol');
      await waitFor(async () => (await newTabEval(`document.documentElement.classList.contains('theme-has-image')`)) === true, 'normal newtab uses uploaded background', 8000, 150);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // A hex value that was only previewed must not stay on screen when the dialog closes.
      await waitFor(async () => (await newTabEval(`document.readyState === 'complete' && Boolean(document.getElementById('newtab-themes-button'))`)) === true, 'newtab theme button ready for hex check', 10000, 150);
      await newTabEval(`document.getElementById('newtab-themes-button').click()`);
      await page.waitForSelector('#theme-accent-hex', { timeout: 5000 });
      const beforeHex = await getState();
      await page.focus('#theme-accent-hex');
      await page.evaluate(() => {
        const el = document.querySelector('#theme-accent-hex');
        el.value = '#5b8cff';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await waitFor(async () => (await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim())) === '91, 140, 255', 'hex entry previews the accent', 5000, 100);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => {
        const st = await getState();
        const rgb = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb').trim());
        return rgb === beforeHex.info.theme.rgb && st.settings.themeAccent === beforeHex.settings.themeAccent ? st : null;
      }, 'closing the dialog drops an uncommitted hex preview', 5000, 150);
      await waitFor(async () => {
        const accent = await newTabEval(`getComputedStyle(document.documentElement).getPropertyValue('--amber').trim()`);
        return typeof accent === 'string' && accent.toLowerCase() === beforeHex.info.theme.accent.toLowerCase() ? accent : null;
      }, 'New Tab keeps the saved accent after the hex preview is dropped', 5000, 150);

      // The Settings dialog has the same color wheel and must keep it in place across a live save.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root #theme-accent-picker', { timeout: 5000 });
      await page.evaluate(() => {
        const el = document.querySelector('#modal-root #theme-accent-picker');
        el.dataset.keep = 'yes';
        el.value = '#2dd4bf';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await waitFor(async () => {
        const st = await getState();
        return st.settings.themeAccent === '#2dd4bf' && st.info.theme.accent === '#2dd4bf' ? st : null;
      }, 'Settings color wheel pick is saved while picking', 8000, 150);
      const keptPicker = await page.evaluate(() => {
        const el = document.querySelector('#modal-root #theme-accent-picker');
        return el ? { keep: el.dataset.keep === 'yes', value: el.value } : null;
      });
      assert.equal(keptPicker && keptPicker.keep, true, 'Settings keeps the same color wheel while a pick is saved live');
      await page.evaluate(() => {
        const el = document.querySelector('#modal-root #theme-accent-picker');
        el.value = '#a78bfa';
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await waitFor(async () => {
        const st = await getState();
        return st.settings.themeAccent === '#a78bfa' && st.info.theme.accent === '#a78bfa' ? st : null;
      }, 'second pick from the Settings color wheel saves', 8000, 150);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await waitFor(async () => {
        const accent = await newTabEval(`getComputedStyle(document.documentElement).getPropertyValue('--amber').trim()`);
        return typeof accent === 'string' && accent.toLowerCase() === '#a78bfa' ? accent : null;
      }, 'New Tab keeps the Settings color wheel pick', 8000, 150);
      const violetState = await waitFor(async () => {
        const st = await getState();
        return st.settings.themeAccent === '#a78bfa' && st.info.theme.accent === '#a78bfa' ? st : null;
      }, 'violet accent saved for the logo check', 8000, 150);
      const violetTint = await waitForLogo(violetState.info.theme, 'New Tab logo takes the violet accent color');
      assert.notEqual(violetTint.r, skyTint.r, 'the homepage logo tint follows the second pick too');
      const violetTitle = await waitForTitleLogo(violetState.info.theme, 'title bar logo takes the violet accent color');
      assert.notEqual(violetTitle.r, skyTitle.r, 'the title bar logo tint follows the second pick too');

      // The logo on the built-in pages follows the same theme and custom accent colors.
      await page.click('#new-tab-button');
      const builtInTab = await waitForActive((st, tab) => tab.newTab && !tab.private && tab.id !== firstNewTabId, 'extra new tab for the built-in logo check', 10000);
      assert.ok(builtInTab.tab.id, 'extra tab opened for the built-in logo check');
      await navigate('satrine://welcome/', { expect: 'satrine://welcome/' });
      const welcomeLogo = await waitForBuiltInLogo(violetState.info.theme, 'satrine://welcome', '.logo', 'Welcome page logo takes the custom accent color');
      assert.equal(welcomeLogo.src, 'brand/satrine-mark.png', 'the Welcome page shows the Satrine brand image');
      assert.equal(welcomeLogo.loaded, true, 'the tinted Welcome page logo image is loaded');
      assert.match(welcomeLogo.filter, /satrine-logo-tint/, 'the Welcome page logo is painted through the theme tint filter');
      await navigate('satrine://torrents/', { expect: 'satrine://torrents/' });
      const torrentsLogo = await waitForBuiltInLogo(violetState.info.theme, 'satrine://torrents', '.planet', 'Torrents page logo takes the custom accent color');
      assert.equal(torrentsLogo.src, 'brand/satrine-mark.png', 'the Torrents page shows the Satrine brand image');
      assert.equal(torrentsLogo.loaded, true, 'the tinted Torrents page logo image is loaded');
      assert.match(torrentsLogo.filter, /satrine-logo-tint/, 'the Torrents page logo is painted through the theme tint filter');
      await navigate('satine://search/?q=logo', { expect: 'satine://search/', timeout: 30000 });
      const satineLogo = await waitForBuiltInLogo(violetState.info.theme, 'satine://search/', '.planet', 'Satine results logo takes the custom accent color');
      assert.equal(satineLogo.src, '/brand/satrine-mark.png', 'the Satine results page shows the Satrine brand image');
      assert.equal(satineLogo.loaded, true, 'the tinted Satine results logo image is loaded');
      assert.match(satineLogo.filter, /satrine-logo-tint/, 'the Satine results logo is painted through the theme tint filter');

      // The built-in page logo also follows the Light theme and the yellow high-contrast colors.
      await page.evaluate(() => window.satrine.setSetting('theme', 'light'));
      const lightBuiltInState = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === 'light' && st.info.theme.themeName === 'light' ? st : null;
      }, 'Satrine Light theme on for the built-in logo check', 8000, 150);
      const lightBuiltInLogo = await waitForBuiltInLogo(lightBuiltInState.info.theme, 'satine://search/', '.planet', 'Satine results logo takes the Satrine Light colors');
      assert.notEqual(lightBuiltInLogo.b, satineLogo.b, 'the built-in page light-theme logo tint differs from the custom accent tint');
      await page.evaluate((theme) => window.satrine.setSetting('theme', theme), violetState.settings.theme);
      const restoredBuiltInState = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === violetState.settings.theme && st.info.theme.themeName === violetState.settings.theme ? st : null;
      }, 'theme restored after the built-in light check', 8000, 150);
      assert.equal(restoredBuiltInState.settings.themeAccent, '', 'switching back to the default theme clears the custom accent');
      await waitFor(async () => {
        const got = await visibleBuiltInLogo('satine://search/', '.planet');
        return got && got.loaded && got.original && !/satrine-logo-tint/.test(got.filter) && !got.filter.includes('url(') ? got : null;
      }, 'Satine results logo returns to the original artwork on the default theme', 10000, 150);
      await page.evaluate(() => window.satrine.setSetting('highContrast', true));
      const hcBuiltInState = await waitFor(async () => {
        const st = await getState();
        return st.settings.highContrast === true ? st : null;
      }, 'high contrast on for the built-in logo check', 8000, 150);
      const hcBuiltInLogo = await waitForBuiltInLogo({ logoFilter: hcBuiltInState.info.theme.logoFilterContrast }, 'satine://search/', '.planet', 'Satine results logo takes the yellow high-contrast colors');
      assert.notEqual(hcBuiltInLogo.b, satineLogo.b, 'the built-in page high-contrast logo tint differs from the custom accent tint');
      await page.evaluate(() => window.satrine.setSetting('highContrast', false));
      await waitFor(async () => (await getState()).settings.highContrast === false, 'high contrast off after the built-in logo check', 8000, 150);
      await sleep(350);
      await page.click('.tab.active .tab-close');
      await waitFor(async () => (await getState()).activeTabId === firstNewTabId, 'extra new tab closed after the built-in logo check', 10000, 150);

      // Theme presets change the homepage logo as well, not only the custom accent color.
      const savedTheme = violetState.settings.theme;
      const savedAccent = violetState.settings.themeAccent;
      await page.evaluate(() => window.satrine.setSetting('theme', 'warm'));
      const warmState = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === 'warm' && st.info.theme.themeName === 'warm' ? st : null;
      }, 'Warm Amber theme selected for the logo check', 8000, 150);
      const warmTint = await waitForLogo(warmState.info.theme, 'New Tab logo turns amber with the Warm Amber theme');
      assert.notEqual(warmTint.r, violetTint.r, 'the homepage logo tint changes with the theme preset');
      const warmTitle = await waitForTitleLogo(warmState.info.theme, 'title bar logo turns amber with the Warm Amber theme');
      assert.notEqual(warmTitle.r, violetTitle.r, 'the title bar logo tint changes with the theme preset');
      await page.evaluate(() => window.satrine.setSetting('theme', 'light'));
      const lightState = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === 'light' && st.info.theme.themeName === 'light' ? st : null;
      }, 'Satrine Light theme selected for the logo check', 8000, 150);
      const lightTint = await waitForLogo(lightState.info.theme, 'New Tab logo takes the Satrine Light colors');
      assert.notEqual(lightTint.b, warmTint.b, 'the homepage logo tint differs between the light and warm themes');
      const lightTitle = await waitForTitleLogo(lightState.info.theme, 'title bar logo takes the Satrine Light colors');
      assert.notEqual(lightTitle.b, warmTitle.b, 'the title bar logo tint differs between the light and warm themes');
      await page.evaluate((theme) => window.satrine.setSetting('theme', theme), savedTheme);
      await page.evaluate((accent) => window.satrine.setSetting('themeAccent', accent), savedAccent);
      const restoredState = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === savedTheme && st.settings.themeAccent === savedAccent && st.info.theme.accent === savedAccent.toLowerCase() ? st : null;
      }, 'theme and accent restored after the logo check', 8000, 150);
      const restoredTint = await waitForLogo(restoredState.info.theme, 'New Tab logo returns to the saved theme colors');

      // The high-contrast accessibility option forces the yellow contrast colors on the homepage logo.
      await page.evaluate(() => window.satrine.setSetting('highContrast', true));
      const hcState = await waitFor(async () => {
        const st = await getState();
        return st.settings.highContrast === true ? st : null;
      }, 'high contrast option turned on for the logo check', 8000, 150);
      const hcWant = hcState.info.theme.logoFilterContrast;
      assert.ok(hcWant && hcWant.r && hcWant.g && hcWant.b, 'the theme payload carries the high-contrast logo tint');
      const hcTint = await waitFor(async () => {
        const got = await visibleLogo();
        return got && got.r === hcWant.r && got.g === hcWant.g && got.b === hcWant.b ? got : null;
      }, 'New Tab logo takes the yellow high-contrast colors', 8000, 150);
      assert.match(hcTint.filter, /satrine-logo-tint/, 'the high-contrast logo still paints through the tint filter');
      assert.notEqual(hcTint.b, restoredTint.b, 'the high-contrast logo tint differs from the theme tint');
      const hcTitle = await waitForTitleLogo({ logoFilter: hcWant }, 'title bar logo takes the yellow high-contrast colors');
      assert.match(hcTitle.filter, /satrine-logo-tint/, 'the high-contrast title bar logo still paints through the tint filter');
      assert.notEqual(hcTitle.b, restoredTint.b, 'the high-contrast title bar logo tint differs from the theme tint');
      await page.evaluate(() => window.satrine.setSetting('highContrast', false));
      const noHcState = await waitFor(async () => {
        const st = await getState();
        return st.settings.highContrast === false ? st : null;
      }, 'high contrast option turned off after the logo check', 8000, 150);
      await waitForLogo(noHcState.info.theme, 'New Tab logo returns to the theme colors after high contrast is turned off');
      await waitForTitleLogo(noHcState.info.theme, 'title bar logo returns to the theme colors after high contrast is turned off');
    });

    await step('Private tabs are isolated, clear storage and keep no history', async () => {
      const beforePrivate = await getState();
      const satineHistoryBefore = beforePrivate.history.filter((h) => h.url.startsWith('satine://search/')).length;

      await page.click('#private-button');
      const opened = await waitForActive((st, tab) => tab.private && tab.newTab, 'first private tab', 10000);
      assert.equal(opened.state.tabs.filter((t) => t.private).length, 1);

      // The uploaded theme image must never reach a private New Tab (no token, starfield stays visible).
      const expectedAccent = opened.state.info.theme.accent;
      const newTabStates = await waitFor(async () => {
        const list = await app.evaluate(async ({ webContents }) => {
          const out = [];
          for (const wc of webContents.getAllWebContents()) {
            try {
              if (!wc.getURL().includes('newtab.html')) continue;
              out.push(await wc.executeJavaScript('({ hasBg: document.documentElement.classList.contains("theme-has-image"), img: getComputedStyle(document.documentElement).getPropertyValue("--theme-image").trim(), accent: getComputedStyle(document.documentElement).getPropertyValue("--amber").trim() })'));
            } catch (_) { /* ignore loading views */ }
          }
          return out;
        });
        const normalHasBg = list.some((x) => x.hasBg && x.img);
        const privateReady = list.some((x) => !x.hasBg && !x.img && x.accent.toLowerCase() === String(expectedAccent).toLowerCase());
        return normalHasBg && privateReady ? list : null;
      }, 'private newtab gets colors but no uploaded background', 10000, 250);
      assert.ok(newTabStates.some((x) => x.hasBg && x.img), 'normal newtab keeps the theme background');
      assert.ok(newTabStates.some((x) => !x.hasBg && !x.img), 'private newtab keeps its starfield (no background token)');
      const privateDashboard = await waitFor(async () => {
        const info = await privateNewTabEval(`(() => {
          const host = document.getElementById('newtab-dashboard');
          if (!host || host.hidden) return null;
          return {
            recent: Boolean(document.getElementById('dash-recent-card')),
            favorites: Boolean(document.getElementById('dash-favorites-card')),
            downloads: Boolean(document.getElementById('dash-downloads-card')),
            shortcuts: Boolean(document.getElementById('dash-shortcuts')),
          };
        })()`);
        return info && info.shortcuts ? info : null;
      }, 'private New Tab dashboard loads', 12000, 200);
      assert.equal(privateDashboard.recent, false, 'private dashboard never shows normal recent history');
      assert.equal(privateDashboard.favorites, false, 'private dashboard never shows normal favorites');
      assert.equal(privateDashboard.downloads, false, 'private dashboard never shows normal download names');

      await page.fill('#address-input', privateUrl);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.private && tab.url === privateUrl && !tab.loading, 'private tab on private-only page', 20000);
      const privateText = await waitForTabText('/private-only', (text) => text.includes('cookie='), 'private tab body', 15000);
      assert.match(privateText, /cookie=none/, 'private tab must not receive the normal tab cookie');

      // Reopening Welcome from a private tab keeps it private and Start returns to that private tab.
      const privateTabId = (await getState()).activeTabId;
      await clickMenuItem('Welcome to Satrine');
      const privWelcomeState = await waitForActive((st2, tab) => tab.private && tab.url === 'satrine://welcome/' && !tab.loading, 'Welcome opens privately from a private tab', 10000);
      assert.equal(privWelcomeState.state.tabs.filter((t) => t.private).length, 2, 'private Welcome tab stays in the private session');
      assert.equal(await clickWelcomeAction('start'), true, 'Start works from the private Welcome tab');
      await waitForActive((st2, tab) => tab.id === privateTabId && tab.private && tab.url === privateUrl && !tab.loading, 'Start returns to the private tab', 10000);
      // Let the tab switch finish moving focus to the page before typing in the address bar.
      await sleep(500);

      // A Satine search in a private tab must use Satine and must not enter history.
      await page.fill('#address-input', 'tor check');
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.private && tab.url.startsWith('satine://search/') && !tab.loading, 'Satine search inside private tab', 20000);
      await waitForTabText('satine://search/', (text) => text.includes('Tor Project — Tor Check'), 'private Satine results loaded', 15000);
      let st = await getState();
      assert.equal(st.settings.torEnabled, true, 'private tab must still use the Tor routing session');
      assert.equal(st.history.filter((h) => h.url.startsWith('satine://search/')).length, satineHistoryBefore, 'private Satine searches must not enter history');
      assert.ok(!st.history.some((h) => h.url.includes('/private-only')), 'private page must not enter history');
      const before = st.tabs.length;

      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        return s.tabs.every((t) => !t.private) && s.tabs.length === before - 1 ? s : null;
      }, 'private tab closed', 10000);
      await sleep(900);
      st = await getState();
      assert.equal(st.history.filter((h) => h.url.startsWith('satine://search/')).length, satineHistoryBefore, 'closing the private tab must not add search history');
      assert.ok(!st.history.some((h) => h.url.includes('/private-only')), 'closing the private tab must not add private page history');

      await page.click('#private-button');
      await waitForActive((st2, tab) => tab.private && tab.newTab, 'second private tab', 10000);
      await page.fill('#address-input', privateUrl);
      await page.press('#address-input', 'Enter');
      await waitForActive((st2, tab) => tab.private && tab.url === privateUrl && !tab.loading, 'second private tab on private-only page', 20000);
      const privateText2 = await waitForTabText('/private-only', (text) => text.includes('cookie='), 'second private tab body', 15000);
      assert.match(privateText2, /cookie=none/, 'a new private session must be clean');
      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        return s.tabs.every((t) => !t.private) ? s : null;
      }, 'second private tab closed', 10000);
      await sleep(500);
      st = await getState();
      assert.ok(!st.history.some((h) => h.url.includes('/private-only')), 'private page must never appear in history');

      // Reset the theme state used by the theme and private-tab checks.
      await page.evaluate(async () => {
        await window.satrine.setSetting('themeAccent', '');
        await window.satrine.removeThemeBackground();
      });
      await waitFor(async () => {
        const s = await getState();
        return s.settings.themeAccent === '' && s.settings.themeBackground === '' && !s.info.theme.backgroundUrl ? s : null;
      }, 'theme state reset after private-tab check', 8000, 150);
    });

    await step('Downloads are saved to disk', async () => {
      await page.fill('#address-input', downloadUrl);
      await page.press('#address-input', 'Enter');
      const st = await waitFor(async () => {
        const s = await getState();
        return s.downloads.some((d) => d.filename === 'satrine-test.txt' && d.state === 'completed') ? s : null;
      }, 'download completed', 30000);
      const download = st.downloads.find((d) => d.filename === 'satrine-test.txt' && d.state === 'completed');
      assert.equal(fs.existsSync(download.path), true, `downloaded file should exist at ${download.path}`);
      assert.equal(fs.readFileSync(download.path, 'utf8'), DOWNLOAD_TEXT);
      assert.ok(download.path.startsWith(DOWNLOAD_DIR), 'download should use the configured test downloads folder');
    });

    await step('PDF file opener shows a PDF in a browser tab', async () => {
      const pdfPath = path.join(TEST_ROOT, 'satrine-pdf-test.pdf');
      fs.writeFileSync(pdfPath, makeTestPdf());
      const pdfUrl = pathToFileURL(pdfPath).href;

      // Stub the file picker so the test can choose the fixture without a native dialog.
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      }, pdfPath);

      await page.click('#open-pdf-button');
      const opened = await waitForActive((st, tab) => !tab.newTab && !tab.loading && tab.url === pdfUrl, 'PDF tab opened', 20000);
      assert.equal(opened.tab.error, null, 'PDF tab should not show a load error');
      assert.match(opened.tab.title, /satrine-pdf-test\.pdf/);
      await waitFor(async () => (await page.inputValue('#address-input')) === pdfUrl, 'address bar shows PDF file URL', 5000, 150);
      assert.equal(await page.locator('.tab.active .tab-title').innerText(), 'satrine-pdf-test.pdf');

      const pdfDoc = await waitFor(async () => {
        const info = await app.evaluate(async ({ webContents }, targetUrl) => {
          const wc = webContents.getAllWebContents().find((w) => {
            try { return w.getURL() === targetUrl; } catch (_) { return false; }
          });
          if (!wc) return null;
          try {
            return await wc.executeJavaScript('({ contentType: document.contentType, readyState: document.readyState })');
          } catch (err) {
            return { error: err.message };
          }
        }, pdfUrl);
        return info && info.contentType === 'application/pdf' && info.readyState === 'complete' ? info : null;
      }, 'PDF document loaded by the built-in viewer', 20000, 300);
      assert.equal(pdfDoc.contentType, 'application/pdf');

      // The File menu uses the same open flow and closes an open panel first.
      await page.click('#downloads-button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await clickMenuItem('Open PDF...');
      const menuOpened = await waitForActive((st, tab) => tab.url === pdfUrl && !tab.loading
        && st.tabs.filter((t) => t.url === pdfUrl).length === 2, 'PDF tab opened from File menu', 15000);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(menuOpened.tab.title, 'satrine-pdf-test.pdf');
      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        return s.tabs.filter((t) => t.url === pdfUrl).length === 1 ? s : null;
      }, 'extra PDF tab closed', 10000);

      // A downloaded PDF opens inside Satrine from the Downloads panel.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for PDF download', 10000);
      await page.fill('#address-input', downloadPdfUrl);
      await page.press('#address-input', 'Enter');
      const dlState = await waitFor(async () => {
        const s = await getState();
        return s.downloads.find((d) => d.filename === 'satrine-pdf-download.pdf' && d.state === 'completed') ? s : null;
      }, 'PDF download completed', 30000);
      const pdfDownload = dlState.downloads.find((d) => d.filename === 'satrine-pdf-download.pdf' && d.state === 'completed');
      assert.equal(fs.existsSync(pdfDownload.path), true, `downloaded PDF should exist at ${pdfDownload.path}`);
      await page.click('#downloads-button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.click(`#modal-root [data-download-open="${pdfDownload.id}"]`);
      const downloadedUrl = pathToFileURL(pdfDownload.path).href;
      const dlOpened = await waitForActive((st, tab) => !tab.newTab && tab.url === downloadedUrl && !tab.loading, 'PDF opened from Downloads', 15000);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(dlOpened.tab.error, null, 'downloaded PDF tab should not show a load error');
      assert.equal(dlOpened.tab.title, 'satrine-pdf-download.pdf');
    });

    await step('Browser profile import brings bookmarks and history from Chrome and Firefox fixtures', async () => {
      await page.click('#bookmarks-button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.click('#modal-root [data-action="open-import"]');
      await page.waitForSelector('#modal-root .import-source', { timeout: 20000 });
      const modalText = await page.locator('#modal-root').innerText();
      assert.match(modalText, /Import browser profiles/);
      assert.match(modalText, /Google Chrome/);
      assert.match(modalText, /Work Profile/, 'Chrome profile display name from Local State');
      assert.match(modalText, /Mozilla Firefox/);
      assert.match(modalText, /e2e-default/, 'Firefox profile name from profiles.ini');
      assert.match(modalText, /2 bookmarks · 2 history/);
      const sourceCount = await page.locator('#modal-root .import-source').count();
      assert.equal(sourceCount, 2, 'exactly the two fixture browsers should be listed');
      const historyBefore = (await getState()).history.length;
      assert.equal(await page.locator('#modal-root .import-result').count(), 0, 'no Import Successful message before an import runs');
      const prevBounds = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.webContents.getURL()).includes('app/index.html'));
        if (!w) return null;
        const b = w.getBounds();
        w.setSize(1000, 600);
        return b;
      });
      await sleep(500);
      await page.evaluate(() => { const body = document.querySelector('#modal-root .modal-body'); if (body) body.scrollTop = body.scrollHeight; });
      const scrolledBefore = await page.evaluate(() => { const body = document.querySelector('#modal-root .modal-body'); return body ? body.scrollTop : 0; });
      assert.ok(scrolledBefore > 0, 'the import dialog body is scrolled down before the import starts');
      await page.click('#modal-root [data-action="import-selected"]');
      const st = await waitFor(async () => {
        const s = await getState();
        const urls = s.bookmarks.map((b) => b.url);
        const hist = s.history.map((h) => h.url);
        const allBookmarks = ['https://chrome-fixture.example/one', 'https://chrome-fixture.example/two',
          'https://firefox-fixture.example/one', 'https://firefox-fixture.example/two'].every((u) => urls.includes(u));
        const allHistory = ['https://chrome-history.example/one', 'https://chrome-history.example/two',
          'https://firefox-fixture.example/one', 'https://firefox-fixture.example/two'].every((u) => hist.includes(u));
        return allBookmarks && allHistory ? s : null;
      }, 'fixture bookmarks and history imported', 15000);
      assert.equal(st.bookmarks.filter((b) => /fixture\.example/.test(b.url)).length, 4);
      assert.equal(st.history.length, historyBefore + 4, 'four new history URLs are imported');
      assert.ok(st.history.some((h) => h.url === pageUrl), 'existing history must be kept');
      const imported = st.bookmarks.find((b) => b.url === 'https://chrome-fixture.example/two');
      assert.match(imported.folder, /Google Chrome \/ Bookmarks Bar \/ Imported Folder/);
      const ff = st.bookmarks.find((b) => b.url === 'https://firefox-fixture.example/two');
      assert.match(ff.folder, /Mozilla Firefox \/ Bookmarks Toolbar \/ Reading/);
      const toast = await waitFor(async () => {
        const t = await page.locator('#toast').innerText().catch(() => '');
        return /Import Successful/.test(t) ? t : null;
      }, 'import toast says Import Successful', 10000, 100);
      assert.match(toast, /Import Successful — Imported 4 bookmarks and 4 history entries from 2 profiles/);
      const importBanner = await waitFor(async () => {
        const t = await page.locator('#modal-root .import-result').innerText().catch(() => '');
        return /Import Successful/.test(t) ? t : null;
      }, 'import dialog shows Import Successful after the import is done', 10000, 100);
      assert.match(importBanner, /Import Successful/);
      assert.match(importBanner, /Imported 4 bookmarks and 4 history entries from 2 profiles/);
      const bannerInView = await waitFor(async () => {
        const value = await page.evaluate(() => {
          const b = document.querySelector('#modal-root .import-result');
          const body = document.querySelector('#modal-root .modal-body');
          if (!b || !body) return null;
          const br = b.getBoundingClientRect();
          const vr = body.getBoundingClientRect();
          return { visible: br.top >= vr.top - 1 && br.bottom <= vr.bottom + 1 && br.height > 0, scrollTop: body.scrollTop };
        });
        return value && value.visible && value.scrollTop === 0 ? value : null;
      }, 'the Import Successful banner is scrolled into view at the top of the dialog', 5000, 100);
      assert.equal(bannerInView.scrollTop, 0, 'the import dialog scrolls back to the top when the import result shows');
      if (prevBounds) await app.evaluate(({ BrowserWindow }, b) => {
        const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && String(x.webContents.getURL()).includes('app/index.html'));
        if (w) w.setSize(b.width, b.height);
      }, prevBounds);
      await sleep(300);
      assert.ok(st.bookmarks.some((b) => b.url === pageUrl), 'existing bookmark must be kept');
      // Importing the same profiles again must not duplicate bookmarks or add older history.
      await page.click('#modal-root [data-action="import-selected"]');
      const repeat = await waitFor(async () => {
        const s = await getState();
        const t = await page.locator('#toast').innerText();
        return /Import Successful — Imported 0 bookmarks · 4 duplicate bookmarks removed from 2 profiles/.test(t)
          && s.bookmarks.filter((b) => /fixture\.example/.test(b.url)).length === 4 ? s : null;
      }, 'second import reported removed duplicate bookmarks and Import Successful', 10000);
      assert.equal(repeat.bookmarks.length, st.bookmarks.length, 'second import does not change the bookmark list');
      assert.equal(repeat.bookmarks.filter((b) => /fixture\.example/.test(b.url)).length, 4);
      const repeatBanner = await waitFor(async () => {
        const t = await page.locator('#modal-root .import-result').innerText().catch(() => '');
        return /Imported 0 bookmarks · 4 duplicate bookmarks removed from 2 profiles/.test(t) ? t : null;
      }, 'import dialog shows the second Import Successful result', 10000, 100);
      assert.match(repeatBanner, /Import Successful/);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
    });

    await step('Torrents tab is built in, uses legal sources only, and is blocked while Tor is on', async () => {
      // Open a modal first, then use the real Tools -> Torrents menu item. The modal must close and the page must show.
      await page.click('#downloads-button');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await clickMenuItem('Torrents');
      const opened = await waitForActive((st, tab) => tab.url === 'satrine://torrents/' && !tab.loading, 'built-in Torrents tab opened from Tools menu', 15000);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(opened.state.tabs.filter((t) => t.url.startsWith('satrine://torrents/')).length, 1);
      await waitFor(async () => (await page.inputValue('#address-input')) === 'satrine://torrents/', 'address bar shows satrine://torrents/', 8000, 150);
      const pageText = await waitForTabText('satrine://torrents/', (text) => text.includes('Torrents are disabled while the Tor shield is on.')
        && text.includes('Legal sources only.') && text.includes('Ubuntu 24.04.5.1 LTS Desktop') && text.includes('Big Buck Bunny'),
      'Torrents page loaded with block banner and legal sources', 20000);
      assert.match(pageText, /Piracy sites such as The Pirate Bay and 1337x are not included/);
      assert.match(pageText, /BitTorrent peer traffic does not go through Tor or the Free VPN in this build/);
      assert.match(pageText, /Save folder:/);

      const ts = await waitFor(async () => {
        const value = await torrentState();
        return value && value.torEnabled === true && Array.isArray(value.featured) && value.featured.length >= 9 ? value : null;
      }, 'torrent state loaded in page', 10000, 200);
      assert.equal(ts.blocked, true);
      assert.ok(ts.legalSources.length >= 8, 'legal source directory should be present');
      assert.ok(ts.featured.some((f) => f.id === 'ubuntu-24.04-desktop' && f.torrentUrl === 'https://releases.ubuntu.com/24.04/ubuntu-24.04.5.1-desktop-amd64.iso.torrent'));
      assert.match(ts.downloadDir, /Torrents$/);
      const controls = await torrentEval(`({
        inputDisabled: document.querySelector('#torrent-input').disabled,
        addDisabled: document.querySelector('#torrent-add-button').disabled,
        featuredButtons: document.querySelectorAll('[data-action="add-featured"]').length,
        featuredDisabled: Array.from(document.querySelectorAll('[data-action="add-featured"]')).every((b) => b.disabled),
      })`);
      assert.equal(controls.inputDisabled, true, 'magnet input must be disabled while Tor is on');
      assert.equal(controls.addDisabled, true, 'Add torrent button must be disabled while Tor is on');
      assert.equal(controls.featuredButtons, ts.featured.length);
      assert.equal(controls.featuredDisabled, true, 'featured legal torrent buttons must be disabled while Tor is on');

      const blocked = await torrentEval(`window.satrineTorrents.add(${JSON.stringify(torrentMagnet)})`);
      assert.equal(blocked.ok, false, 'adding a torrent must be refused while the Tor shield is on');
      assert.match(blocked.error, /Torrents are disabled while the Tor shield is on/);
      const afterBlock = await torrentState();
      assert.equal(afterBlock.items.length, 0, 'blocked add must not create a torrent record');
    });

    await step('Torrent downloader downloads legal test torrents when Tor is off, then Tor returns', async () => {
      // Turn the Tor shield off: torrents are direct-only, so the page must warn clearly.
      await page.click('#tor-button');
      await waitFor(async () => {
        const s = await getState();
        return s.tor.enabled === false && s.tor.status !== 'connected' ? s : null;
      }, 'Tor disabled for torrent test', 15000);
      await waitFor(async () => {
        const ts = await torrentState();
        return ts && ts.torEnabled === false ? ts : null;
      }, 'torrent page state updates when Tor turns off', 10000, 200);
      const offText = await waitForTabText('satrine://torrents/', (text) => text.includes('Tor shield is off.')
        && text.includes('BitTorrent peers can see your IP address.') && text.includes('Seeding after completion is off.'),
      'direct-connection warning on Torrents page', 10000);
      assert.match(offText, /Torrent traffic is not routed through Tor/);
      const ready = await torrentEval(`({ inputDisabled: document.querySelector('#torrent-input').disabled })`);
      assert.equal(ready.inputDisabled, false, 'magnet input must be enabled while Tor is off');

      // Add the first torrent through the real form submit path.
      await torrentEval(`(() => {
        const input = document.querySelector('#torrent-input');
        input.value = ${JSON.stringify(torrentMagnet)};
        document.querySelector('#torrent-add-form').requestSubmit();
        return true;
      })()`);
      // Add the second torrent as a .torrent file through the page bridge.
      const fileAdded = await torrentEval(`window.satrineTorrents.addFile('satrine-file-test.torrent', ${JSON.stringify(torrentFileBase64)})`);
      assert.equal(fileAdded.ok, true, `adding a .torrent file should work: ${JSON.stringify(fileAdded)}`);

      const done = await waitFor(async () => {
        const ts = await torrentState();
        if (!ts || !Array.isArray(ts.items) || ts.items.length !== 2) return null;
        return ts.items.every((item) => item.status === 'completed' && item.progress === 1) ? ts : null;
      }, 'both local torrents completed', 40000, 250);
      const byName = Object.fromEntries(done.items.map((item) => [item.name, item]));
      assert.ok(byName['satrine-magnet-test.txt'], `magnet torrent should complete: ${JSON.stringify(done.items.map((i) => [i.name, i.status, i.error]))}`);
      assert.ok(byName['satrine-file-test.txt'], `file torrent should complete: ${JSON.stringify(done.items.map((i) => [i.name, i.status, i.error]))}`);
      const magnetFile = path.join(DOWNLOAD_DIR, 'Torrents', 'satrine-magnet-test.txt');
      const fileFile = path.join(DOWNLOAD_DIR, 'Torrents', 'satrine-file-test.txt');
      assert.equal(fs.existsSync(magnetFile), true, `magnet torrent file should exist at ${magnetFile}`);
      assert.equal(fs.readFileSync(magnetFile, 'utf8'), TORRENT_MAGNET_TEXT);
      assert.equal(fs.existsSync(fileFile), true, `.torrent file download should exist at ${fileFile}`);
      assert.equal(fs.readFileSync(fileFile, 'utf8'), TORRENT_FILE_TEXT);
      assert.equal(byName['satrine-magnet-test.txt'].savePath, magnetFile);
      assert.equal(byName['satrine-file-test.txt'].savePath, fileFile);

      const listText = await waitForTabText('satrine://torrents/', (text) => text.includes('satrine-magnet-test.txt')
        && text.includes('satrine-file-test.txt') && /Completed/.test(text), 'completed torrents listed in the page', 10000);
      assert.match(listText, /Saved to/);
      assert.match(listText, /2 torrents/);

      // Removing a completed torrent must keep the downloaded files.
      const removedClick = await torrentEval(`(() => {
        window.confirm = () => true;
        const button = document.querySelector('#torrent-list [data-action="remove"]');
        if (!button) return false;
        button.click();
        return true;
      })()`);
      assert.equal(removedClick, true, 'remove button should be present on a completed torrent');
      const afterRemove = await waitFor(async () => {
        const ts = await torrentState();
        return ts && ts.items.length === 1 ? ts : null;
      }, 'one completed torrent removed from list', 10000, 200);
      assert.equal(afterRemove.items[0].status, 'completed');
      assert.equal(fs.existsSync(magnetFile), true, 'removing a completed torrent keeps its files');
      assert.equal(fs.existsSync(fileFile), true, 'removing a completed torrent keeps its files');

      // Turn Tor back on: the remaining torrents tab must show the block banner again.
      await page.click('#tor-button');
      const on = await waitFor(async () => {
        const s = await getState();
        return s.tor.enabled === true && s.tor.status === 'connected' ? s : null;
      }, 'Tor reconnected', 120000, 300);
      assert.equal(on.tor.enabled, true);
      await page.click('#torrents-button');
      await waitFor(async () => {
        const ts = await torrentState();
        return ts && ts.torEnabled === true ? ts : null;
      }, 'torrent page state updates when Tor turns back on', 10000, 200);
      await waitForTabText('satrine://torrents/', (text) => text.includes('Torrents are disabled while the Tor shield is on.'), 'Torrents blocked again after Tor reconnect', 10000);
      const blockedAgain = await torrentEval(`window.satrineTorrents.add(${JSON.stringify(torrentMagnet)})`);
      assert.equal(blockedAgain.ok, false, 'adding a torrent must be refused after Tor reconnects');
      assert.match(blockedAgain.error, /Torrents are disabled while the Tor shield is on/);
      const stillStopped = await torrentState();
      assert.equal(stillStopped.items.every((item) => item.status !== 'downloading' && item.status !== 'metadata'), true, 'no torrent may be active while Tor is on');

      // Tor exit still works through the browser after the torrent test.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.private, 'new normal tab for Tor check', 10000);
      await page.fill('#address-input', 'https://check.torproject.org/api/ip');
      await page.press('#address-input', 'Enter');
      const body = await waitForTabText('check.torproject.org/api/ip', (text) => {
        try { return JSON.parse(text).IsTor === true; } catch (_) { return false; }
      }, 'Tor check after reconnect', 90000);
      assert.equal(JSON.parse(body).IsTor, true);
    });

    await step('Free VPN connects through Cloudflare WARP when Tor is off and Tor has priority', async () => {
      let st = await getState();
      assert.equal(st.tor.enabled, true);
      assert.equal(st.vpn.enabled, true);
      assert.equal(st.vpn.waitingForTor, true);
      assert.equal(st.vpn.active, false);

      // Turning Tor off starts the Free VPN automatically and registers a free WARP device.
      await page.click('#tor-button');

      // Kill switch regression: an external WebSocket must not open while the VPN route is not ready.
      const wsProbe = await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        if (s.tor.enabled !== false || s.vpn.status !== 'starting' || !tab || !/^https?:/i.test(tab.url)) return null;
        const result = await app.evaluate(async ({ webContents }, targetUrl) => {
          const wc = webContents.getAllWebContents().find((w) => {
            try { return w.getURL() === targetUrl; } catch (_) { return false; }
          });
          if (!wc) return null;
          return wc.executeJavaScript(`new Promise((resolve) => {
            let settled = false;
            let ws = null;
            const finish = (value) => {
              if (settled) return;
              settled = true;
              try { if (ws) ws.close(); } catch (_) {}
              resolve(value);
            };
            try { ws = new WebSocket('wss://echo.websocket.org/'); } catch (_) { return finish('blocked'); }
            ws.onopen = () => finish('open');
            ws.onerror = () => finish('blocked');
            ws.onclose = () => finish('blocked');
            setTimeout(() => finish('blocked'), 2500);
          })`);
        }, tab.url);
        return result || null;
      }, 'external WebSocket blocked while Free VPN is starting', 15000, 50);
      assert.equal(wsProbe, 'blocked', 'external WebSocket must not open while the Free VPN route is not ready');

      const vpnOn = await waitFor(async () => {
        const s = await getState();
        return s.tor.enabled === false && s.vpn.enabled === true && s.vpn.active === true && s.vpn.status === 'connected' ? s : null;
      }, 'Free VPN connected after Tor turns off', 90000, 300);
      assert.equal(vpnOn.vpn.provider, 'Cloudflare WARP');
      assert.match(vpnOn.vpn.transport, /MASQUE|HTTP\/2/);
      assert.equal(vpnOn.vpn.port, 19055);
      assert.equal(vpnOn.settings.vpnEnabled, true);
      assert.equal(fs.existsSync(path.join(USER_DATA, 'vpn', 'config.json')), true, 'free WARP device config is stored in the data folder');
      assert.equal(fs.existsSync(path.join(USER_DATA, 'vpn.log')), true, 'Free VPN log is stored in the data folder');

      // Browser traffic must exit through Cloudflare WARP, not Tor.
      await page.fill('#address-input', 'https://www.cloudflare.com/cdn-cgi/trace');
      await page.press('#address-input', 'Enter');
      await waitForActive((s, tab) => tab.url.includes('cloudflare.com/cdn-cgi/trace') && !tab.loading, 'Cloudflare trace page loaded', 45000);
      const trace = await waitForTabText('cloudflare.com/cdn-cgi/trace', (text) => /\bwarp=on\b/.test(text) && /\bip=/.test(text), 'Free VPN traffic exits through Cloudflare WARP', 45000);
      assert.match(trace, /\bwarp=on\b/);
      const duringVpn = await getState();
      assert.equal(duringVpn.tor.enabled, false);
      assert.equal(duringVpn.vpn.status, 'connected');

      // Settings shows the Free VPN connected state.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const vpnSettingsText = await page.locator('#modal-root .setting-row', { hasText: 'Free VPN' }).innerText();
      assert.match(vpnSettingsText, /Connected/);
      assert.match(vpnSettingsText, /Cloudflare WARP/);
      assert.equal(await page.locator('#setting-vpnEnabled').isChecked(), true);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Turning Tor back on stops the VPN and restores the Tor route.
      await page.click('#tor-button');
      const backOnTor = await waitFor(async () => {
        const s = await getState();
        return s.tor.enabled === true && s.tor.status === 'connected' && s.vpn.active === false && s.vpn.status === 'stopped' ? s : null;
      }, 'Tor reconnects and the Free VPN stops', 120000, 300);
      assert.equal(backOnTor.vpn.waitingForTor, true, 'Free VPN stays enabled but waits while Tor is on');

      // The switch turns the VPN off and back on without changing the Tor route.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const vpnRow = page.locator('#modal-root .setting-row', { hasText: 'Free VPN' });
      assert.match(await vpnRow.innerText(), /Standby/);
      await vpnRow.locator('label.switch .slider').click();
      await waitFor(async () => {
        const s = await getState();
        return s.settings.vpnEnabled === false && s.vpn.enabled === false && s.tor.enabled === true ? s : null;
      }, 'Free VPN switch turns off', 10000, 200);
      assert.match(await page.locator('#modal-root .setting-row', { hasText: 'Free VPN' }).locator('.pill-static').innerText(), /Off/);
      await page.locator('#modal-root .setting-row', { hasText: 'Free VPN' }).locator('label.switch .slider').click();
      await waitFor(async () => {
        const s = await getState();
        return s.settings.vpnEnabled === true && s.vpn.enabled === true && s.vpn.waitingForTor === true ? s : null;
      }, 'Free VPN switch turns back on', 10000, 200);
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
    });

    await step('Easy Mode, accessibility settings and Help & Support work without losing data and dialogs keep and restore keyboard focus', async () => {
      const before = await getState();
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      const settingsText = await page.locator('#modal-root').innerText();
      assert.match(settingsText, /Easy Mode and accessibility/i);
      assert.match(settingsText, /Browsing mode/);
      assert.match(settingsText, /Text size/);
      assert.match(settingsText, /Interface scaling/);
      assert.match(settingsText, /High contrast colors/);
      assert.match(settingsText, /Reduce motion/);
      assert.match(settingsText, /Help & Support/);

      // Switch to Easy Mode through the real Settings control.
      await page.selectOption('#setting-experienceMode', 'easy');
      await waitFor(async () => (await getState()).settings.experienceMode === 'easy', 'Easy Mode saved');
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'easy', 'Easy Mode applied to browser chrome');
      assert.equal(await page.locator('#easy-bar').isVisible(), true, 'Easy bar is visible in Easy Mode');
      const easyLabels = (await page.locator('#easy-bar .easy-nav-btn').allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(easyLabels, ['Back', 'Forward', 'Home', 'Refresh', 'Search', 'Bookmarks', 'Downloads', 'Help']);
      const easyBox = await page.locator('#easy-bar .easy-nav-btn').first().boundingBox();
      assert.ok(easyBox && easyBox.height >= 48, `Easy bar buttons are large (height ${easyBox && easyBox.height})`);
      assert.equal(await page.locator('#open-pdf-button').isVisible(), false, 'Easy Mode hides the PDF button');
      assert.equal(await page.locator('#torrents-button').isVisible(), false, 'Easy Mode hides the Torrents button');
      assert.equal(await page.locator('#private-button').isVisible(), false, 'Easy Mode hides the Private button');
      assert.equal(await page.locator('#bookmarks-button').isVisible(), false, 'Easy Mode hides the small Bookmarks button');
      assert.equal(await page.locator('#downloads-button').isVisible(), false, 'Easy Mode hides the small Downloads button');
      assert.equal(await page.locator('#ai-button').isVisible(), true, 'Satrine AI stays available in Easy Mode');

      // Text size, interface scaling, high contrast, reduced motion and shortcuts.
      await page.selectOption('#setting-textSize', 'large');
      await waitFor(async () => (await getState()).settings.textSize === 'large', 'Text size Large saved');
      await page.selectOption('#setting-interfaceScale', 'xlarge');
      await waitFor(async () => (await getState()).settings.interfaceScale === 'xlarge', 'Interface scaling Extra large saved');
      await toggleSwitch('setting-highContrast');
      await waitFor(async () => (await getState()).settings.highContrast === true, 'High contrast saved');
      await toggleSwitch('setting-reducedMotion');
      await waitFor(async () => (await getState()).settings.reducedMotion === true, 'Reduced motion saved');
      await toggleSwitch('setting-showShortcuts');
      await waitFor(async () => (await getState()).settings.showShortcuts === false, 'Website shortcuts off saved');
      const chromeState = await page.evaluate(() => ({
        hc: document.body.classList.contains('high-contrast'),
        rm: document.body.classList.contains('reduced-motion'),
        zoom: parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-zoom')),
        addressZoom: getComputedStyle(document.getElementById('toolbar')).zoom,
        addressHeight: document.getElementById('address-form').getBoundingClientRect().height,
      }));
      assert.equal(chromeState.hc, true, 'high contrast class applied');
      assert.equal(chromeState.rm, true, 'reduced motion class applied');
      assert.ok(chromeState.zoom > 1.2, `browser chrome zoom increased (${chromeState.zoom})`);
      assert.ok(chromeState.addressHeight >= 40, 'address bar is larger in Easy Mode with scaling');
      await closeAnyModal();

      // New Tab follows Easy Mode and accessibility preferences.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for Easy Mode check', 10000);
      const easyNewTab = await waitFor(async () => {
        const info = await newTabEval(`(() => {
          const r = document.documentElement;
          const hint = document.querySelector('.easy-hint');
          const links = document.querySelector('.links');
          return {
            mode: r.classList.contains('mode-easy'), text: r.classList.contains('text-large'),
            ui: r.classList.contains('ui-xlarge'), hc: r.classList.contains('high-contrast'),
            rm: r.classList.contains('reduced-motion'), noShortcuts: r.classList.contains('no-shortcuts'),
            hint: hint && getComputedStyle(hint).display !== 'none' ? hint.textContent.trim() : '',
            linksHidden: links ? getComputedStyle(links).display === 'none' : true,
            searchHeight: document.querySelector('.search') ? document.querySelector('.search').getBoundingClientRect().height : 0,
          };
        })()`);
        return info && info.mode && info.text && info.ui && info.hc && info.rm ? info : null;
      }, 'New Tab receives Easy Mode and accessibility classes', 10000, 150);
      assert.match(easyNewTab.hint, /Type what you are looking for/i, 'New Tab shows the simple Easy Mode hint');
      assert.equal(easyNewTab.noShortcuts, true);
      assert.equal(easyNewTab.linksHidden, true, 'website shortcuts are hidden when turned off in first-time setup');
      assert.ok(easyNewTab.searchHeight >= 44, `Easy Mode search box is large (height ${easyNewTab.searchHeight})`);
      const easyHomeButton = await newTabWideEval(`(() => { const b = document.getElementById('newtab-advanced-button'); const r = document.documentElement; if (!b) return null; return { mode: (r.className.match(/mode-(easy|standard|advanced)/) || [])[1] || '', shown: b.getClientRects().length > 0, label: (b.textContent || '').trim(), vw: window.innerWidth, scrollY: Math.round(window.scrollY), searchFocused: document.activeElement === document.querySelector('form.search input[name="q"]') }; })()`);
      assert.ok(easyHomeButton, 'the New Tab homepage has the Control Center button element');
      assert.equal(easyHomeButton.mode, 'easy', 'New Tab is in Easy Mode for the Control Center check');
      assert.equal(easyHomeButton.shown, false, 'New Tab hides the Control Center button in Easy Mode');
      assert.equal(easyHomeButton.label, 'Control Center', 'the homepage Control Center button has its label');
      assert.equal(easyHomeButton.scrollY, 0, 'the New Tab homepage stays at the top when the dashboard loads in Easy Mode');
      assert.equal(easyHomeButton.searchFocused, true, 'the New Tab search box has keyboard focus in Easy Mode');

      // Easy bar buttons open the right panels. The first check also covers dialog keyboard focus.
      const bookmarksOpener = page.locator('#easy-bar [data-easy-action="bookmarks"]');
      await bookmarksOpener.focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#modal-root:not([hidden]) .modal-card', { timeout: 5000 });
      assert.match(await page.locator('#modal-root').innerText(), /Bookmarks/);
      await waitFor(async () => page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), 'dialog takes keyboard focus on open', 5000, 100);
      const dialogA11y = await page.evaluate(() => {
        const root = document.getElementById('modal-root');
        const card = root.querySelector('.modal-card');
        return { role: card.getAttribute('role'), ariaModal: card.getAttribute('aria-modal') };
      });
      assert.equal(dialogA11y.role, 'dialog', 'dialog card has the dialog role');
      assert.equal(dialogA11y.ariaModal, 'true', 'dialog card is marked modal');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), true, 'Shift+Tab stays inside the dialog');
      for (let i = 0; i < 25; i += 1) await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), true, 'Tab stays inside the dialog');
      await page.keyboard.press('Escape');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-easy-action')), 'bookmarks', 'closing the dialog restores focus to the opener button');
      // Easy Search focuses the large address bar.
      await page.click('#easy-bar [data-easy-action="search"]');
      await waitFor(async () => page.evaluate(() => document.activeElement && document.activeElement.id === 'address-input'), 'Easy Search focuses the address bar', 5000, 100);
      await page.keyboard.press('Escape');
      await page.click('#easy-bar [data-easy-action="downloads"]');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      assert.match(await page.locator('#modal-root').innerText(), /Downloads/);
      await closeAnyModal();
      await page.click('#easy-bar [data-easy-action="help"]');
      await page.waitForSelector('#modal-root .help-grid', { timeout: 5000 });
      const helpText = await page.locator('#modal-root').innerText();
      assert.match(helpText, /Help & Support/);
      assert.match(helpText, /Forgotten password help/);
      assert.match(helpText, /Satrine Rescue/);
      assert.match(helpText, /Remember Me & sessions/);
      assert.match(helpText, /Satrine Family Assist/);
      assert.equal(await page.locator('#modal-root .help-card').count(), 22, 'Help & Support shows 20 plain-language topic cards including Companion helpers, plus AI and theme cards');
      for (const title of ['Check this website', 'Read this page to me', 'Translate this page', 'Permission Guardian', 'Privacy checkup', 'My Notes', 'Website reminders', 'Family & Friends', 'Learn as you browse']) {
        assert.ok(helpText.includes(title), `Help & Support lists ${title}`);
      }
      assert.equal(await page.locator('#modal-root .help-faq details').count(), 7, 'Help & Support answers all 7 common simple questions');
      await page.click('#modal-root [data-action="open-forgot"]');
      await page.waitForSelector('#modal-root #forgot-site', { timeout: 5000 });
      assert.match(await page.locator('#modal-root').innerText(), /Forgotten Password Assistant/);
      await closeAnyModal();

      // F1 opens Help & Support from the keyboard.
      await page.keyboard.press('F1');
      await page.waitForSelector('#modal-root .help-grid', { timeout: 5000 });
      await closeAnyModal();

      // Advanced Mode shows every toolbar tool and hides the Easy bar.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden])', { timeout: 5000 });
      await page.selectOption('#setting-experienceMode', 'advanced');
      await waitFor(async () => (await getState()).settings.experienceMode === 'advanced', 'Advanced Mode saved');
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'advanced', 'Advanced Mode applied');
      assert.equal(await page.locator('#easy-bar').isVisible(), false, 'Easy bar hides in Advanced Mode');
      assert.equal(await page.locator('#open-pdf-button').isVisible(), true, 'Advanced Mode shows PDF tool');
      assert.equal(await page.locator('#torrents-button').isVisible(), true, 'Advanced Mode shows Torrents tool');
      assert.equal(await page.locator('#private-button').isVisible(), true, 'Advanced Mode shows Private tool');

      // The New Tab homepage shows its Control Center button in the bottom-left corner in Advanced
      // Mode only. The button opens the Advanced Control Center with all 15 tools in the main window.
      const homeButtonInfo = `(() => {
        const b = document.getElementById('newtab-advanced-button');
        const r = document.documentElement;
        if (!b) return null;
        const mode = (r.className.match(/mode-(easy|standard|advanced)/) || [])[1] || '';
        const box = b.getBoundingClientRect();
        const bar = b.closest('.adv-home-bar');
        const themes = document.getElementById('newtab-themes-button');
        const tbox = themes ? themes.getBoundingClientRect() : null;
        return { mode, shown: b.getClientRects().length > 0, label: (b.textContent || '').trim(), title: b.getAttribute('title') || '', aria: b.getAttribute('aria-label') || '', scrollY: Math.round(window.scrollY), searchFocused: document.activeElement === document.querySelector('form.search input[name="q"]'), position: bar ? getComputedStyle(bar).position : '', left: Math.round(box.left), top: Math.round(box.top), right: Math.round(box.right), bottomGap: Math.round(window.innerHeight - box.bottom), vw: window.innerWidth, vh: window.innerHeight, themesLeft: tbox ? Math.round(tbox.left) : null };
      })()`;
      const advHomeButton = await waitFor(async () => {
        const info = await newTabWideEval(homeButtonInfo);
        return info && info.mode === 'advanced' && info.shown ? info : null;
      }, 'New Tab shows the Control Center button in Advanced Mode', 8000, 150);
      assert.equal(advHomeButton.label, 'Control Center', 'the homepage button is labelled Control Center');
      assert.match(advHomeButton.title, /Advanced Control Center/, 'the homepage button tooltip names the Advanced Control Center');
      assert.match(advHomeButton.aria, /Advanced Control Center/, 'the homepage button has an accessible name');
      assert.equal(advHomeButton.scrollY, 0, 'the New Tab homepage stays at the top when the dashboard loads');
      assert.equal(advHomeButton.searchFocused, true, 'the New Tab search box keeps keyboard focus without scrolling the page');
      assert.equal(advHomeButton.position, 'fixed', 'the Control Center button floats in the page corner');
      assert.ok(advHomeButton.left >= 0 && advHomeButton.left <= 40, `the Control Center button sits at the left edge of the homepage (left ${advHomeButton.left} px)`);
      assert.ok(advHomeButton.bottomGap >= 0 && advHomeButton.bottomGap <= 40, `the Control Center button sits at the bottom edge of the homepage (gap ${advHomeButton.bottomGap} px)`);
      assert.ok(advHomeButton.left < advHomeButton.vw / 3 && advHomeButton.top > advHomeButton.vh / 2, `the Control Center button sits in the bottom-left corner, not at the top (left ${advHomeButton.left} of ${advHomeButton.vw}, top ${advHomeButton.top} of ${advHomeButton.vh})`);
      assert.ok(advHomeButton.themesLeft == null || advHomeButton.right < advHomeButton.themesLeft, 'the Control Center button does not overlap the Appearance / Themes button in the bottom-right corner');
      await newTabEval(`document.getElementById('newtab-advanced-button').click()`);
      await page.waitForSelector('#modal-root .modal-card[data-adv-tool="center"]', { timeout: 8000 });
      assert.equal(await page.locator('#modal-root .adv-tabs button').count(), 15, 'the homepage Control Center button opens all 15 advanced tools');
      await closeAnyModal();
      // The Control Center replaced the Settings dialog; open it again for the mode checks below.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #setting-experienceMode', { timeout: 5000 });

      // Return to Standard Mode and default accessibility values through the UI.
      await page.selectOption('#setting-experienceMode', 'standard');
      await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode restored');
      await waitFor(async () => {
        const info = await newTabWideEval(homeButtonInfo);
        return info && info.mode === 'standard' && !info.shown ? info : null;
      }, 'New Tab hides the Control Center button in Standard Mode', 8000, 150);
      await page.selectOption('#setting-textSize', 'normal');
      await waitFor(async () => (await getState()).settings.textSize === 'normal', 'Text size Normal restored');
      await page.selectOption('#setting-interfaceScale', 'normal');
      await waitFor(async () => (await getState()).settings.interfaceScale === 'normal', 'Interface scaling Normal restored');
      await toggleSwitch('setting-highContrast');
      await waitFor(async () => (await getState()).settings.highContrast === false, 'High contrast turned off');
      await toggleSwitch('setting-reducedMotion');
      await waitFor(async () => (await getState()).settings.reducedMotion === false, 'Reduced motion turned off');
      await toggleSwitch('setting-showShortcuts');
      await waitFor(async () => (await getState()).settings.showShortcuts === true, 'Website shortcuts turned back on');
      await closeAnyModal();

      const after = await getState();
      assert.equal(after.bookmarks.length, before.bookmarks.length, 'switching modes and accessibility settings keeps bookmarks');
      assert.ok(after.history.length >= before.history.length, 'history is kept');
      assert.ok(after.tabs.some((t) => t.newTab), 'open tabs are kept');
      assert.equal(await page.evaluate(() => document.body.dataset.mode), 'standard');
      assert.equal(await page.locator('#easy-bar').isVisible(), false);

      // Dialogs keep keyboard focus inside while they are open (also across a background redraw)
      // and give focus back to the control that opened them when they close.
      await page.locator('#bookmarks-button').focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#modal-root:not([hidden]) #bm-add-url', { timeout: 5000 });
      await waitFor(async () => page.evaluate(() => {
        const root = document.getElementById('modal-root');
        const card = root.querySelector('.modal-card');
        return Boolean(card && card.getAttribute('role') === 'dialog' && card.getAttribute('aria-modal') === 'true' && root.contains(document.activeElement));
      }), 'toolbar Bookmarks dialog takes keyboard focus and marks itself as a dialog', 5000, 100);
      await waitFor(async () => page.evaluate(() => Boolean(document.activeElement && document.activeElement.id === 'modal-search')), 'Bookmarks dialog focuses its search box', 5000, 100);
      // Tab at the last control wraps to the first, and Shift+Tab at the first wraps to the last.
      const focusableInfo = await page.evaluate(() => {
        const root = document.getElementById('modal-root');
        const list = [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')].filter((el) => el.offsetParent !== null);
        if (list.length < 2) return { count: list.length };
        window.__dialogFirstFocusable = list[0];
        window.__dialogLastFocusable = list[list.length - 1];
        list[0].focus();
        return { count: list.length };
      });
      assert.ok(focusableInfo.count >= 2, 'the dialog has more than one focusable control');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement === window.__dialogLastFocusable), true, 'Shift+Tab on the first dialog control wraps to the last control');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement === window.__dialogFirstFocusable), true, 'Tab on the last dialog control wraps to the first control');
      for (let i = 0; i < 20; i += 1) await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), true, 'Tab keeps keyboard focus inside the toolbar dialog');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), true, 'Shift+Tab keeps keyboard focus inside the toolbar dialog');
      // Type in a dialog field, then let a background state update rebuild the dialog.
      await page.locator('#bm-add-url').focus();
      await page.keyboard.type('http://127.0.0.1/keep-focus');
      await page.evaluate(() => { const el = document.getElementById('bm-add-url'); el.setSelectionRange(7, 18); });
      const fieldBefore = await page.evaluate(() => { const el = document.getElementById('bm-add-url'); return { id: document.activeElement && document.activeElement.id, value: el.value, start: el.selectionStart, end: el.selectionEnd }; });
      assert.deepEqual(fieldBefore, { id: 'bm-add-url', value: 'http://127.0.0.1/keep-focus', start: 7, end: 18 }, 'the dialog field has focus, typed text and a selection before the redraw');
      await page.evaluate(() => { window.__bmFieldBeforeRedraw = document.getElementById('bm-add-url'); window.__bmCardBeforeRedraw = document.querySelector('#modal-root .modal-card'); });
      await page.evaluate(() => window.satrine.setSetting('showBookmarksBar', false));
      await waitFor(async () => (await getState()).settings.showBookmarksBar === false, 'bookmarks bar setting changes for the dialog redraw');
      await waitFor(async () => page.evaluate(() => document.getElementById('bookmarks-bar').hidden === true), 'browser UI redraws after the setting change', 5000, 100);
      assert.equal(await page.evaluate(() => { const el = document.getElementById('bm-add-url'); const card = document.querySelector('#modal-root .modal-card'); return el !== window.__bmFieldBeforeRedraw && !window.__bmFieldBeforeRedraw.isConnected && card !== window.__bmCardBeforeRedraw; }), true, 'the state update replaces the dialog and its add-bookmark field');
      const fieldMid = await page.evaluate(() => { const el = document.getElementById('bm-add-url'); return { id: document.activeElement && document.activeElement.id, value: el ? el.value : null, start: el ? el.selectionStart : null, end: el ? el.selectionEnd : null }; });
      assert.deepEqual(fieldMid, fieldBefore, 'the dialog keeps focus, typed text and caret selection when a state update rebuilds it');
      await page.evaluate(() => window.satrine.setSetting('showBookmarksBar', true));
      await waitFor(async () => (await getState()).settings.showBookmarksBar === true, 'bookmarks bar setting is restored');
      await waitFor(async () => page.evaluate(() => document.getElementById('bookmarks-bar').hidden === false), 'browser UI redraws when the setting returns', 5000, 100);
      const fieldAfter = await page.evaluate(() => { const el = document.getElementById('bm-add-url'); return { id: document.activeElement && document.activeElement.id, value: el ? el.value : null, start: el ? el.selectionStart : null, end: el ? el.selectionEnd : null }; });
      assert.deepEqual(fieldAfter, fieldBefore, 'the dialog keeps focus, typed text and caret selection across a second redraw');
      // If focus starts outside the open dialog, Tab moves it back inside.
      await page.evaluate(() => document.getElementById('tor-button').focus());
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tor-button', 'focus is outside the dialog before the Tab check');
      await page.keyboard.press('Tab');
      await waitFor(async () => page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), 'Tab moves focus back inside the open dialog', 3000, 100);
      // Escape closes the dialog and returns focus to the toolbar button that opened it.
      await page.keyboard.press('Escape');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'bookmarks-button', 'closing the Bookmarks dialog restores focus to the toolbar button that opened it');
      // The dialog Close button also gives focus back to the toolbar button that opened it.
      await page.keyboard.press('Enter');
      await page.waitForSelector('#modal-root:not([hidden]) .modal-head [data-close-modal]', { timeout: 5000 });
      await waitFor(async () => page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), 'Bookmarks dialog reopens from the keyboard', 5000, 100);
      await page.click('#modal-root .modal-head [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'bookmarks-button', 'closing the Bookmarks dialog with its Close button restores focus to its toolbar button');
      // A second dialog opened from another toolbar button also keeps and restores keyboard focus.
      await page.locator('#downloads-button').focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#modal-root:not([hidden]) .modal-card', { timeout: 5000 });
      await waitFor(async () => page.evaluate(() => document.getElementById('modal-root').contains(document.activeElement)), 'Downloads dialog takes keyboard focus', 5000, 100);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'downloads-button', 'closing the Downloads dialog restores focus to its toolbar button');
    });

    await step('Satrine Vault saves, categorizes, warns, searches, exports, imports and locks logins', async () => {
      await clickMenuItem('Password Vault...');
      await page.waitForSelector('#modal-root #vault-new-pass', { timeout: 10000 });
      const setupText = await page.locator('#modal-root').innerText();
      assert.match(setupText, /erase the vault and all saved logins/i, 'setup explains that a forgotten master password cannot be recovered');
      assert.match(setupText, /start again/i);

      // Failure path: mismatched confirmation.
      await page.fill('#vault-new-pass', 'Master-Pass-2026!');
      await page.fill('#vault-confirm-pass', 'Different-Pass-2026!');
      await page.click('#modal-root [data-action="vault-setup"]');
      await page.waitForSelector('#modal-root .form-error', { timeout: 5000 });
      assert.match(await page.locator('#modal-root .form-error').innerText(), /do not match/i);

      // Failure path: short master password.
      await page.fill('#vault-new-pass', 'short');
      await page.fill('#vault-confirm-pass', 'short');
      await page.click('#modal-root [data-action="vault-setup"]');
      await waitFor(async () => /at least 8 characters/i.test(await page.locator('#modal-root .form-error').innerText()), 'short master password is rejected');
      assert.equal(fs.existsSync(path.join(USER_DATA, 'vault-lock.json')), false, 'failed setup creates no lock file');

      // Success path: create the vault.
      await page.fill('#vault-new-pass', 'Master-Pass-2026!');
      await page.fill('#vault-confirm-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-setup"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await waitFor(async () => {
        const boxes = await page.locator('#modal-root .vault-hello-box').allInnerTexts();
        return boxes.length && !/Checking whether/.test(boxes[0]) ? boxes[0] : null;
      }, 'One-Tap Unlock box finishes checking', 20000);
      const helloText = await page.locator('#modal-root .vault-hello-box').first().innerText();
      assert.match(helloText, /One-Tap Unlock/i);
      assert.equal(await page.locator('#vault-unlock-pass').count(), 0, 'unlocked vault hides the unlock form');

      // Add login A: generate a strong password first, then use a known test password.
      await page.fill('#pw-host', '127.0.0.1');
      await page.fill('#pw-site', 'Local Test Login');
      await page.fill('#pw-user', 'alice@example.test');
      await page.click('#modal-root [data-action="pw-generate"]');
      const generated = await page.inputValue('#pw-pass');
      assert.ok(generated.length >= 20, `generated password is long (length ${generated.length})`);
      assert.ok(new Set(generated).size >= 8, 'generated password uses many different characters');
      await page.fill('#pw-pass', 'Local-Login-Pass-2026!');
      await page.selectOption('#pw-category', 'Work');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 1, 'first login saved');

      // Failure path: saving without a website address is refused.
      await page.fill('#pw-site', 'No address');
      await page.fill('#pw-pass', 'Some-Pass-2026!');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => /website address/i.test(await page.locator('#toast').innerText()), 'website address is required');
      assert.equal(await page.locator('#modal-root .list-row').count(), 1, 'invalid login is not saved');

      // Add a weak Gmail login.
      await page.fill('#pw-host', 'gmail.com');
      await page.fill('#pw-site', 'Gmail');
      await page.fill('#pw-user', 'weak@gmail.com');
      await page.fill('#pw-pass', 'password123');
      await page.selectOption('#pw-category', 'Email');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 2, 'second login saved');

      // Add a login that reuses the weak password; the category is suggested automatically.
      await page.fill('#pw-host', 'shop.example');
      await page.fill('#pw-site', 'Shop');
      await page.fill('#pw-user', 'shopper');
      await page.fill('#pw-pass', 'password123');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 3, 'third login saved');

      const auditText = await page.locator('#modal-root .vault-audit').innerText();
      assert.match(auditText, /weak password/i);
      assert.match(auditText, /reuse/i);
      assert.ok((await page.locator('#modal-root .vault-pill.weak').count()) >= 2, 'weak logins show a Weak pill');
      assert.equal(await page.locator('#modal-root .vault-pill.reused').count(), 2, 'reused logins show a Reused pill');
      assert.match(await page.locator('#modal-root .list-row', { hasText: 'shop.example' }).innerText(), /Shopping/, 'shop.example gets the Shopping category');
      assert.ok(!auditText.includes('password123'), 'audit never shows the password text');
      const rawVault = fs.readFileSync(path.join(USER_DATA, 'passwords.json'), 'utf8');
      assert.ok(!rawVault.includes('Local-Login-Pass-2026!'), 'passwords are not stored in plain text');
      assert.ok(!rawVault.includes('password123'), 'weak test password is not stored in plain text');

      // Search, category filter and weak/reused filter.
      await page.fill('#vault-search', 'gmail');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 1, 'vault search filters rows');
      assert.match(await page.locator('#modal-root .list-row').innerText(), /Gmail/);
      await page.fill('#vault-search', '');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 3, 'clearing search shows all logins');
      await page.selectOption('#vault-category-filter', 'Shopping');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 1, 'category filter shows one row');
      assert.match(await page.locator('#modal-root .list-row').innerText(), /shop\.example/);
      await page.selectOption('#vault-category-filter', 'All');
      await page.selectOption('#vault-warn-filter', 'reused');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 2, 'reused filter shows the two logins that share a password');
      const reusedRows = await page.locator('#modal-root .list-row').allInnerTexts();
      assert.ok(reusedRows.some((t) => /shop\.example/.test(t)) && reusedRows.some((t) => /gmail\.com/.test(t)), 'reused filter lists both logins with the shared password');
      await page.selectOption('#vault-warn-filter', 'weak');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 2, 'weak filter shows two rows');
      await page.click('#modal-root [data-action="vault-clear-filters"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 3 && (await page.inputValue('#vault-search')) === '', 'clear filters restores all logins');

      // Export: confirm plain-text warning, then write JSON.
      const exportPath = path.join(TEST_ROOT, 'vault-export.json');
      const importPath = path.join(TEST_ROOT, 'vault-import.csv');
      const badPath = path.join(TEST_ROOT, 'bad-passwords.csv');
      fs.writeFileSync(importPath, 'name,url,username,password,category\nImported,https://imported.example/login,imp,Imported-Pass-2026!,Other\n');
      fs.writeFileSync(badPath, 'this file has no password columns\n');
      await installDialogStub({ messageBoxResponse: 0, savePath: exportPath });
      await page.click('#modal-root [data-action="vault-export"]');
      await waitFor(async () => fs.existsSync(exportPath), 'vault export file is written', 10000);
      const exported = fs.readFileSync(exportPath, 'utf8');
      assert.ok(!exported.includes('password123') || exported.includes('shop.example'), 'export contains saved entries');
      assert.equal((await readDialogCalls()).some((c) => /plain text/i.test(c.message)), true, 'export warns that the file contains plain-text passwords');
      await restoreDialogs();

      // Import valid CSV.
      await installDialogStub({ openPath: importPath });
      await page.click('#modal-root [data-action="vault-import-file"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 4, 'imported login appears', 10000);
      assert.match(await page.locator('#modal-root .list-row', { hasText: 'imported.example' }).innerText(), /Other/);
      await restoreDialogs();

      // Failure path: import a file with no usable password columns.
      await installDialogStub({ openPath: badPath });
      await page.click('#modal-root [data-action="vault-import-file"]');
      await waitFor(async () => /url|password|usable|column/i.test(await page.locator('#toast').innerText()), 'bad import file is rejected with a clear message', 10000);
      assert.equal(await page.locator('#modal-root .list-row').count(), 4, 'bad import adds no login');
      await restoreDialogs();

      // Password Vault backup: its own file, locked with a backup password the user chooses.
      const vaultBackupPath = path.join(TEST_ROOT, 'vault-backup.vault');
      await page.click('#modal-root [data-action="vault-backup-open"]');
      await page.waitForSelector('#modal-root #vault-backup-pass', { timeout: 5000 });
      await page.fill('#vault-backup-pass', 'short');
      await page.fill('#vault-backup-confirm', 'short');
      await page.click('#modal-root [data-action="vault-backup-save"]');
      await waitFor(async () => /at least 8 characters/i.test(await page.locator('#modal-root .form-error').first().innerText()), 'vault backup asks for a backup password with at least 8 characters');
      assert.equal(fs.existsSync(vaultBackupPath), false, 'a short backup password writes no vault backup');
      await page.fill('#vault-backup-pass', 'Vault-Backup-Pass-2026!');
      await page.fill('#vault-backup-confirm', 'Other-Backup-Pass-2026!');
      await page.click('#modal-root [data-action="vault-backup-save"]');
      await waitFor(async () => /do not match/i.test(await page.locator('#modal-root .form-error').first().innerText()), 'vault backup refuses two different backup passwords');
      assert.equal(await page.inputValue('#vault-backup-pass'), 'Vault-Backup-Pass-2026!', 'the backup password stays in the form after a mismatch error');
      assert.equal(await page.inputValue('#vault-backup-confirm'), 'Other-Backup-Pass-2026!', 'the confirmation stays in the form after a mismatch error');
      await installDialogStub({ savePath: vaultBackupPath });
      await page.fill('#vault-backup-pass', 'Vault-Backup-Pass-2026!');
      await page.fill('#vault-backup-confirm', 'Vault-Backup-Pass-2026!');
      await page.click('#modal-root [data-action="vault-backup-save"]');
      await waitFor(async () => fs.existsSync(vaultBackupPath), 'the locked vault backup file is written', 15000);
      await waitFor(async () => (await page.locator('#modal-root #vault-backup-pass').count()) === 0, 'the vault backup panel closes after saving');
      await waitFor(async () => /Vault backup saved: 4 logins/i.test(await page.locator('#toast').innerText()), 'the vault backup result is reported');
      const vaultBackupRaw = fs.readFileSync(vaultBackupPath, 'utf8');
      const vaultBackupData = JSON.parse(vaultBackupRaw);
      assert.equal(vaultBackupData.kind, 'vault-backup');
      assert.equal(vaultBackupData.cipher, 'aes-256-gcm');
      assert.equal(vaultBackupData.kdf, 'scrypt');
      assert.equal(vaultBackupData.count, 4);
      assert.ok(!/Local-Login-Pass-2026!|Imported-Pass-2026!|password123/.test(vaultBackupRaw), 'the vault backup file holds no readable passwords');
      assert.ok(!/imported\.example|gmail\.com|me@example|Local-Login/i.test(vaultBackupRaw), 'the vault backup file hides websites and user names');
      await restoreDialogs();

      // Delete the imported login, then restore it from the vault backup.
      onceDialog(async (dialog) => { await dialog.accept(); });
      await page.click('#modal-root .list-row:has-text("imported.example") [data-pw-remove]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 3, 'a login is deleted before restoring the vault backup', 10000);

      // A plain export file is not a vault backup.
      await installDialogStub({ openPath: exportPath });
      await page.click('#modal-root [data-action="vault-backup-restore-open"]');
      await page.waitForSelector('#modal-root #vault-backup-pass', { timeout: 5000 });
      await page.fill('#vault-backup-pass', 'Vault-Backup-Pass-2026!');
      await page.click('#modal-root [data-action="vault-backup-restore-run"]');
      await waitFor(async () => /not a Satrine vault backup/i.test(await page.locator('#modal-root .form-error').first().innerText()), 'a plain password export is refused as a vault backup', 10000);
      assert.equal(await page.locator('#modal-root .list-row').count(), 3, 'a plain export restores no login');

      // Wrong backup password is refused and adds nothing.
      await installDialogStub({ openPath: vaultBackupPath });
      await page.fill('#vault-backup-pass', 'Wrong-Backup-Pass-2026!');
      await page.click('#modal-root [data-action="vault-backup-restore-run"]');
      await waitFor(async () => /password cannot open this vault backup/i.test(await page.locator('#modal-root .form-error').first().innerText()), 'a wrong vault backup password is refused', 10000);
      assert.equal(await page.locator('#modal-root .list-row').count(), 3, 'a wrong vault backup password restores no login');

      // Right password restores the deleted login.
      await page.fill('#vault-backup-pass', 'Vault-Backup-Pass-2026!');
      await page.click('#modal-root [data-action="vault-backup-restore-run"]');
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 4, 'the vault backup restore brings the deleted login back', 10000);
      assert.match(await page.locator('#modal-root .list-row', { hasText: 'imported.example' }).innerText(), /Other/, 'the restored login keeps its category');
      await waitFor(async () => (await page.locator('#modal-root #vault-backup-pass').count()) === 0, 'the vault backup restore panel closes after restoring');
      assert.match(await page.locator('#toast').innerText(), /Vault backup restored: added 1 login/, 'the vault restore result is reported');
      await restoreDialogs();

      // One-Tap Unlock setup: test the wrong-password failure and safe storage when Windows Hello is available.
      const helloStatus = await page.evaluate(() => window.satrine.vaultHelloStatus());
      if (helloStatus && helloStatus.available) {
        await page.fill('#vault-hello-pass', 'Wrong-Pass-2026!');
        await page.click('#modal-root [data-action="vault-hello-enable"]');
        await waitFor(async () => /master password/i.test(await page.locator('#modal-root .form-error').innerText()), 'wrong master password refuses One-Tap Unlock setup', 10000);
        assert.equal(fs.existsSync(path.join(USER_DATA, 'hello-unlock.json')), false, 'failed One-Tap setup writes no key file');
        await page.fill('#vault-hello-pass', 'Master-Pass-2026!');
        await page.click('#modal-root [data-action="vault-hello-enable"]');
        await waitFor(async () => /One-Tap Unlock is on/.test(await page.locator('#modal-root .vault-hello-box').first().innerText()), 'One-Tap Unlock turns on', 15000);
        assert.equal(fs.existsSync(path.join(USER_DATA, 'hello-unlock.json')), true, 'One-Tap Unlock key file is created');
        const helloFile = fs.readFileSync(path.join(USER_DATA, 'hello-unlock.json'), 'utf8');
        assert.ok(!helloFile.includes('Master-Pass-2026!'), 'One-Tap Unlock never stores the master password in plain text');
      } else {
        const helloFinal = await page.locator('#modal-root .vault-hello-box').first().innerText();
        assert.match(helloFinal, /Windows Hello/i, 'unavailable Windows Hello is explained');
        assert.match(helloFinal, /master password/i, 'unavailable Windows Hello explains the master-password fallback');
        assert.equal(fs.existsSync(path.join(USER_DATA, 'hello-unlock.json')), false, 'no One-Tap key is written when Windows Hello is unavailable');
      }

      // Lock the vault: saved data and user names disappear.
      await page.click('#modal-root [data-action="vault-lock"]');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      assert.equal(await page.locator('#vault-search').count(), 0, 'locked vault hides saved logins');
      const lockedText = await page.locator('#modal-root').innerText();
      assert.ok(!lockedText.includes('Local-Login-Pass-2026!'), 'locked vault shows no password text');
      assert.ok(!lockedText.includes('weak@gmail.com'), 'locked vault shows no saved user names');
      const lockRaw = fs.readFileSync(path.join(USER_DATA, 'passwords.json'), 'utf8');
      assert.ok(!lockRaw.includes('Local-Login-Pass-2026!'), 'closing the vault does not decrypt saved logins to disk');
      if (helloStatus && helloStatus.available) {
        await waitFor(async () => (await page.locator('#modal-root [data-action="vault-unlock-hello"]').count()) === 1, 'locked screen offers the One-Tap Unlock button');
      }

      // Failure path: wrong master password.
      await page.fill('#vault-unlock-pass', 'Wrong-Master-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await waitFor(async () => /Wrong master password/i.test(await page.locator('#modal-root .form-error').innerText()), 'wrong master password is refused', 10000);
      assert.equal(await page.locator('#vault-search').count(), 0, 'vault stays locked after a wrong password');

      // Success path: correct master password always works as the fallback.
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      assert.equal(await page.locator('#modal-root .list-row').count(), 4, 'all four logins remain after unlock');
      if (helloStatus && helloStatus.available) {
        await waitFor(async () => /One-Tap Unlock is on/.test(await page.locator('#modal-root .vault-hello-box').first().innerText()), 'One-Tap Unlock stays on after master fallback', 10000);
        await page.click('#modal-root [data-action="vault-hello-disable"]');
        await waitFor(async () => !fs.existsSync(path.join(USER_DATA, 'hello-unlock.json')), 'One-Tap Unlock turns off and removes its key file', 10000);
      }
      await closeAnyModal();
    });

    await step('Forgotten Password Assistant helps while locked and autofills only on the matching website', async () => {
      await navigate(`http://127.0.0.1:${port}/login`, { expect: '/login' });
      await waitForTabText('/login', (t) => t.includes('Sign in to your local account'), 'local login page');
      await clickMenuItem('Forgotten Password Assistant');
      await page.waitForSelector('#modal-root #forgot-site', { timeout: 5000 });
      await waitFor(async () => (await page.inputValue('#forgot-site')) === '127.0.0.1', 'forgot assistant prefills the current website');
      await waitFor(async () => /Unlock the Password Vault/i.test(await page.locator('#modal-root').innerText()), 'locked vault shows the unlock prompt', 10000);
      let forgotText = await page.locator('#modal-root').innerText();
      assert.match(forgotText, /How to recover your account/);
      assert.match(forgotText, /unlock the vault to see matching user names/i);
      assert.match(forgotText, /never bypasses multifactor authentication/i);
      assert.ok(!forgotText.includes('Local-Login-Pass-2026!'), 'forgot assistant never shows saved passwords');

      // Unlock from inside the assistant, then open the assistant again from the unlocked vault.
      await page.click('#modal-root [data-action="open-passwords"]');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await page.click('#modal-root [data-action="open-forgot"]');
      await page.waitForSelector('#modal-root #forgot-site', { timeout: 5000 });
      await waitFor(async () => {
        const text = await page.locator('#modal-root').innerText();
        return text.includes('alice@example.test') && text.includes('Autofill login');
      }, 'saved user name appears for the current website', 10000);
      forgotText = await page.locator('#modal-root').innerText();
      assert.match(forgotText, /How to recover your account/);
      assert.ok(!forgotText.includes('Local-Login-Pass-2026!'), 'assistant never displays the saved password');
      const fillBtn = page.locator('#modal-root [data-action="forgot-fill"]');
      assert.equal(await fillBtn.isEnabled(), true, 'Autofill login is enabled on the matching normal tab');
      await fillBtn.click();
      await waitFor(async () => {
        const v = await webEval('/login', '({ email: document.getElementById("email").value, password: document.getElementById("password").value })');
        return v && v.email === 'alice@example.test' && v.password === 'Local-Login-Pass-2026!' ? v : null;
      }, 'forgot assistant fills the saved login on the matching website', 10000);

      // Mismatch: saved Gmail login exists, but Autofill is disabled for 127.0.0.1.
      await page.fill('#forgot-site', 'gmail.com');
      await page.click('#modal-root [data-action="forgot-check"]');
      await waitFor(async () => /weak@gmail\.com/.test(await page.locator('#modal-root').innerText()), 'saved Gmail user name appears');
      const gmailBtn = page.locator('#modal-root .forgot-account [data-action="forgot-fill"]');
      assert.equal(await gmailBtn.isDisabled(), true, 'Autofill is disabled for a different website');
      forgotText = await page.locator('#modal-root').innerText();
      assert.match(forgotText, /tab that is open now is not gmail\.com/i);
      assert.ok(!forgotText.includes('password123'), 'assistant never shows the mismatched password');
      assert.equal(await page.locator('#modal-root [data-open-url="https://accounts.google.com/signin/recovery"]').count(), 1, 'official Gmail recovery page is offered');

      // Unknown website: clear no-saved-login message and general recovery steps.
      await page.fill('#forgot-site', 'another-unknown.example');
      await page.click('#modal-root [data-action="forgot-check"]');
      await waitFor(async () => /No saved login was found for another-unknown\.example/i.test(await page.locator('#modal-root').innerText()), 'no saved login message appears');
      forgotText = await page.locator('#modal-root').innerText();
      assert.match(forgotText, /How to recover your account/);
      assert.match(forgotText, /Forgot password/);
      assert.equal(await page.locator('#modal-root [data-action="forgot-fill"]').count(), 0);

      // Failure path: invalid website input.
      await page.fill('#forgot-site', 'not a website');
      await page.click('#modal-root [data-action="forgot-check"]');
      await waitFor(async () => /Enter the website address/i.test(await page.locator('#modal-root').innerText()), 'invalid website input is rejected');
      await closeAnyModal();

      // Save-password prompt: success path accepts a strong new password.
      await navigate(`http://127.0.0.1:${port}/login`, { expect: '/login' });
      await waitForTabText('/login', (t) => t.includes('Sign in to your local account'), 'login page reloaded for save prompt');
      await installDialogStub({ messageBoxResponse: 0 });
      await webEval('/login', `(() => {
        const email = document.getElementById('email'); const pw = document.getElementById('password');
        email.value = 'bob@example.test'; pw.value = 'Bob-Strong-Pass-2026!';
        document.getElementById('login-form').requestSubmit(); return true;
      })()`);
      await waitFor(async () => (await readDialogCalls()).some((c) => /Save password\?/.test(c.title)), 'save password prompt appears', 10000);
      const saveCall = (await readDialogCalls()).find((c) => /Save password\?/.test(c.title));
      assert.match(saveCall.message, /127\.0\.0\.1/);
      assert.match(saveCall.detail, /bob@example\.test/);
      assert.match(saveCall.detail, /Category: /);
      const savedList = await waitFor(async () => page.evaluate(async () => {
        const unlock = await window.satrine.vaultUnlock({ password: 'Master-Pass-2026!' });
        if (!unlock.ok) return null;
        const list = await window.satrine.vaultList();
        await window.satrine.vaultLock();
        return list.ok ? list.entries : null;
      }), 'saved login list is available');
      assert.ok(savedList.some((e) => e.username === 'bob@example.test' && e.host === '127.0.0.1'), 'accepted strong login is saved in the vault');
      await restoreDialogs();

      // Save-password prompt: weak password warning, user declines with "Not now".
      await installDialogStub({ messageBoxResponse: 1 });
      await webEval('/login', `(() => {
        const email = document.getElementById('email'); const pw = document.getElementById('password');
        email.value = 'weakuser@example.test'; pw.value = '123456';
        document.getElementById('login-form').requestSubmit(); return true;
      })()`);
      await waitFor(async () => (await readDialogCalls()).some((c) => /Save password\?/.test(c.title)), 'second save password prompt appears', 10000);
      const weakCall = (await readDialogCalls()).find((c) => /Save password\?/.test(c.title));
      assert.match(weakCall.detail, /Weak password warning/i, 'weak password warning is shown in the save prompt');
      await sleep(400);
      const listAfterDecline = await page.evaluate(async () => {
        const unlock = await window.satrine.vaultUnlock({ password: 'Master-Pass-2026!' });
        if (!unlock.ok) return null;
        const list = await window.satrine.vaultList();
        await window.satrine.vaultLock();
        return list.ok ? list.entries : null;
      });
      assert.equal(listAfterDecline.length, 5, 'declined weak password is not saved');
      assert.ok(!listAfterDecline.some((e) => e.username === 'weakuser@example.test'), 'weak user name does not appear in the vault');
      await restoreDialogs();
    });

    await step('Sign-in popups use the Password Vault and private popups stay blocked', async () => {
      const normalOpener = `http://127.0.0.1:${port}/popup-opener?normal=1`;
      await navigate(normalOpener, { expect: '/popup-opener?normal=1' });
      await waitForTabText('/popup-opener?normal=1', (t) => t.includes('Open sign-in popup'), 'normal popup opener page');
      const tabsBeforePopup = (await getState()).tabs.length;
      const vaultBefore = await readVaultEntries();
      assert.ok(Array.isArray(vaultBefore), 'vault can be read before the popup test');

      // A new login submitted in a normal sign-in popup offers to save.
      await openSignInPopup('/popup-opener?normal=1');
      assert.equal(await popupLoginWindowCount(), 1, 'sign-in popup is a real child window');
      assert.equal((await getState()).tabs.length, tabsBeforePopup, 'sign-in popup opens as a window, not a tab');
      // Several logins exist for 127.0.0.1, so the isolated chooser opens and waits for a choice.
      await waitForPopupAccountChooser();
      await pressPopupKey('Escape');
      await waitFor(async () => (await popupAccountChooserOpen()) === false, 'Escape closes the account chooser', 5000, 100);
      await sleep(300);
      const afterChooserCancel = await popupLoginState();
      assert.equal(afterChooserCancel.username, '', 'canceling the account chooser does not fill a user name');
      assert.equal(afterChooserCancel.password, '', 'canceling the account chooser does not fill a password');
      await fillPopupLogin('popup.user@example.test', 'Popup-Strong-Pass-2026!');
      await installDialogStub({ messageBoxResponse: 0 });
      await submitPopupLogin();
      await waitFor(async () => (await readDialogCalls()).some((c) => /Save password\?/.test(c.title)), 'popup new login offers to save', 10000);
      const popupSaveCall = (await readDialogCalls()).find((c) => /Save password\?/.test(c.title));
      assert.match(popupSaveCall.message, /127\.0\.0\.1/);
      assert.match(popupSaveCall.detail, /popup\.user@example\.test/);
      assert.match(popupSaveCall.detail, /Category: /);
      assert.deepEqual(popupSaveCall.buttons, ['Save password', 'Not now']);
      await waitForPopupSignedIn('popup.user@example.test');
      const afterNewSave = await waitFor(async () => {
        const entries = await readVaultEntries();
        return entries && entries.some((e) => e.host === '127.0.0.1' && e.username === 'popup.user@example.test' && e.password === 'Popup-Strong-Pass-2026!') ? entries : null;
      }, 'popup new login is saved in the vault', 10000);
      assert.equal(afterNewSave.length, vaultBefore.length + 1, 'popup new login adds one vault entry');
      assert.equal(afterNewSave.filter((e) => e.host === '127.0.0.1' && e.username === 'popup.user@example.test').length, 1, 'popup new login is stored once');
      await restoreDialogs();
      await closePopupLogin();

      // Reopen from the normal tab: several logins exist, so the chooser opens. Choose the newest one with the keyboard.
      await openSignInPopup('/popup-opener?normal=1');
      await waitForPopupAccountChooser();
      const beforeChoose = await popupLoginState();
      assert.equal(beforeChoose.username, '', 'nothing is filled before the user chooses an account');
      assert.equal(beforeChoose.password, '', 'passwords stay hidden before the user chooses an account');
      await pressPopupKey('Enter');
      await waitFor(async () => {
        const s = await popupLoginState();
        return s && s.username === 'popup.user@example.test' && s.password === 'Popup-Strong-Pass-2026!' ? s : null;
      }, 'the chosen saved login autofills in the normal sign-in popup', 12000);

      // A nested popup opened from the sign-in popup also fills the same saved login.
      assert.equal(await popupLoginEval(`(() => { const b = document.getElementById('open-nested-login-popup'); if (!b) return false; b.click(); return true; })()`), true, 'sign-in popup has a nested popup button');
      await waitForPopupAccountChooser('/popup-login-nested');
      await pressPopupKey('Enter', '/popup-login-nested');
      await waitFor(async () => {
        const s = await popupLoginState('/popup-login-nested');
        return s && s.ready === 'complete' && s.username === 'popup.user@example.test' && s.password === 'Popup-Strong-Pass-2026!' ? s : null;
      }, 'nested sign-in popup autofills the saved login', 12000);
      assert.equal(await popupLoginWindowCount('/popup-login-nested'), 1, 'nested sign-in popup is a child window');
      await closePopupLogin('/popup-login-nested');

      // A changed password asks first, then updates the existing login without adding a duplicate.
      await fillPopupLogin('popup.user@example.test', 'Popup-New-Pass-2026!');
      await installDialogStub({ messageBoxResponse: 0 });
      await submitPopupLogin();
      await waitFor(async () => (await readDialogCalls()).some((c) => /Update saved password\?/.test(c.title)), 'popup changed password asks to update the vault', 10000);
      const updateCall = (await readDialogCalls()).find((c) => /Update saved password\?/.test(c.title));
      assert.match(updateCall.message, /127\.0\.0\.1/);
      assert.match(updateCall.detail, /popup\.user@example\.test/);
      assert.match(updateCall.detail, /changed on the website/i);
      assert.deepEqual(updateCall.buttons, ['Update saved password', 'Keep old password']);
      await waitForPopupSignedIn('popup.user@example.test');
      const afterUpdate = await waitFor(async () => {
        const entries = await readVaultEntries();
        const entry = entries && entries.find((e) => e.host === '127.0.0.1' && e.username === 'popup.user@example.test');
        return entry && entry.password === 'Popup-New-Pass-2026!' ? entries : null;
      }, 'popup changed password updates the vault', 10000);
      assert.equal(afterUpdate.length, afterNewSave.length, 'changed password updates the existing login without adding a duplicate');
      await restoreDialogs();

      // Failure path: Keep old password leaves the saved login unchanged.
      await fillPopupLogin('popup.user@example.test', 'Popup-Keep-Pass-2026!');
      await installDialogStub({ messageBoxResponse: 1 });
      await submitPopupLogin();
      await waitFor(async () => (await readDialogCalls()).some((c) => /Update saved password\?/.test(c.title)), 'popup changed password asks again', 10000);
      await waitForPopupSignedIn('popup.user@example.test');
      await sleep(400);
      const afterKeep = await readVaultEntries();
      const keptEntry = afterKeep.find((e) => e.host === '127.0.0.1' && e.username === 'popup.user@example.test');
      assert.equal(keptEntry.password, 'Popup-New-Pass-2026!', 'Keep old password does not replace the saved login');
      await restoreDialogs();
      await closePopupLogin();

      // A new popup from the normal tab fills the updated login after choosing the account.
      await openSignInPopup('/popup-opener?normal=1');
      await waitForPopupAccountChooser();
      await pressPopupKey('Enter');
      await waitFor(async () => {
        const s = await popupLoginState();
        return s && s.username === 'popup.user@example.test' && s.password === 'Popup-New-Pass-2026!' ? s : null;
      }, 'updated login autofills in a new normal popup', 12000);
      await closePopupLogin();

      // Private tab: the popup opens, but autofill and save offers are blocked.
      await page.click('#private-button');
      await waitForActive((st, tab) => tab.private && tab.newTab, 'private tab for popup test', 10000);
      const privateOpener = `http://127.0.0.1:${port}/popup-opener?private=1`;
      await page.fill('#address-input', privateOpener);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.private && tab.url === privateOpener && !tab.loading, 'private popup opener page loads', 20000);
      await waitForTabText('/popup-opener?private=1', (t) => t.includes('Open sign-in popup'), 'private popup opener page text');
      await openSignInPopup('/popup-opener?private=1');
      // Autofill tries at 500 ms, 1800 ms and 3500 ms. Wait past all three attempts.
      await sleep(3800);
      const privateState = await popupLoginState();
      assert.equal(privateState.username, '', 'private popup does not autofill the user name');
      assert.equal(privateState.password, '', 'private popup does not autofill the password');
      await installDialogStub({ messageBoxResponse: 0 });
      await fillPopupLogin('private.user@example.test', 'Private-Pass-2026!');
      await submitPopupLogin();
      await waitForPopupSignedIn('private.user@example.test');
      await sleep(600);
      assert.ok(!(await readDialogCalls()).some((c) => /Save password\?/.test(c.title)), 'private popup never offers to save a login');
      const vaultAfterPrivate = await readVaultEntries();
      assert.equal(vaultAfterPrivate.length, afterKeep.length, 'private popup does not add a saved login');
      assert.ok(!vaultAfterPrivate.some((e) => e.username === 'private.user@example.test'), 'private popup login is not stored');
      await restoreDialogs();
      // Keep the private popup open and close the last private tab. The popup must close with it.
      await page.click('.tab.active .tab-close');
      await waitFor(async () => {
        const s = await getState();
        if (!s.tabs.every((t) => !t.private)) return null;
        if ((await popupLoginState()) !== null || (await popupLoginWindowCount()) !== 0) return null;
        return s;
      }, 'closing the last private tab closes its open private popup', 10000);
    });

    await step('Satrine Remember Me explains cookies, keeps trusted sessions and clears only with consent', async () => {
      let cookies = await normalCookies();
      if (!cookies.some((c) => c.domain === '127.0.0.1' && c.name === 'sess')) {
        await navigate(`http://127.0.0.1:${port}/setcookie`, { expect: '/page' });
        await waitFor(async () => (await normalCookies()).some((c) => c.name === 'sess'), 'persistent test cookie is set');
      }
      await navigate(`http://127.0.0.1:${port}/session-cookie`, { expect: '/page' });
      await waitFor(async () => (await normalCookies()).some((c) => c.name === 'tempsession' && c.session === true), 'session test cookie is set');

      await clickMenuItem('Remember Me & Website Sessions');
      await page.waitForSelector('#modal-root #remember-me-toggle', { state: 'attached', timeout: 10000 });
      await waitFor(async () => /127\.0\.0\.1/.test(await page.locator('#modal-root').innerText()), 'cookie website appears in the list', 10000);
      let remText = await page.locator('#modal-root').innerText();
      assert.match(remText, /Remember Me/);
      assert.match(remText, /never promises permanent sign-in/i);
      assert.match(remText, /Clearing a website signs you out of it/);
      assert.match(remText, /never deletes cookies without asking/i);
      assert.ok(!remText.includes('tempsession=abc'), 'cookie values are never shown in the list');
      assert.equal(await page.locator('#remember-me-toggle').isChecked(), true, 'Remember Me is on by default');
      let rowText = await page.locator('#modal-root .remember-row', { hasText: '127.0.0.1' }).innerText();
      assert.match(rowText, /end when the session closes/i);
      assert.match(rowText, /saved until the website expires them/i);

      // Turn Remember Me off: cancel the warning first; it must stay on.
      onceDialog(async (d) => { assert.match(d.message(), /Turn off Remember Me\?/); assert.match(d.message(), /session cookies/i); await d.dismiss(); });
      await toggleSwitch('remember-me-toggle');
      await sleep(400);
      assert.equal((await getState()).settings.rememberMe, true, 'Remember Me stays on when the warning is canceled');
      await waitFor(async () => (await page.locator('#remember-me-toggle').isChecked()) === true, 'Remember Me switch stays on after cancel');

      // Accept the warning: Remember Me turns off.
      onceDialog(async (d) => { assert.match(d.message(), /Trusted websites are kept/i); await d.accept(); });
      await toggleSwitch('remember-me-toggle');
      await waitFor(async () => (await getState()).settings.rememberMe === false, 'Remember Me turns off after consent');
      await waitFor(async () => (await page.locator('#remember-me-toggle').isChecked()) === false, 'Remember Me switch shows off');

      // Turn it back on without a warning.
      await toggleSwitch('remember-me-toggle');
      await waitFor(async () => (await getState()).settings.rememberMe === true, 'Remember Me turns back on');
      await waitFor(async () => (await page.locator('#remember-me-toggle').isChecked()) === true, 'Remember Me switch shows on');

      // Trust this website.
      await page.locator('#modal-root [data-remember-trust="127.0.0.1"]').check();
      await waitFor(async () => (await getState()).settings.trustedSites.includes('127.0.0.1'), 'trusted website is saved');
      await waitFor(async () => /Trusted/.test(await page.locator('#modal-root .remember-row', { hasText: '127.0.0.1' }).innerText()), 'Trusted badge appears');
      const settingsOnDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));
      assert.ok(Array.isArray(settingsOnDisk.trustedSites) && settingsOnDisk.trustedSites.includes('127.0.0.1'), 'trusted website is saved in settings.json');

      // Clear one website: cancel keeps cookies.
      onceDialog(async (d) => { assert.match(d.message(), /Clear cookies and site data for 127\.0\.0\.1\?/); await d.dismiss(); });
      await page.click('#modal-root [data-remember-clear="127.0.0.1"]');
      await sleep(500);
      cookies = await normalCookies();
      assert.ok(cookies.some((c) => c.domain === '127.0.0.1' && c.name === 'sess'), 'canceling the warning keeps website cookies');
      assert.match(await page.locator('#modal-root').innerText(), /127\.0\.0\.1/, 'website stays in the list after cancel');

      // Clear one website: accept signs out only that website.
      onceDialog(async (d) => { assert.match(d.message(), /You may need to sign in again/i); await d.accept(); });
      await page.click('#modal-root [data-remember-clear="127.0.0.1"]');
      await waitFor(async () => !(await normalCookies()).some((c) => c.domain === '127.0.0.1'), 'website cookies are removed after consent', 10000);
      await waitFor(async () => !/127\.0\.0\.1/.test(await page.locator('#modal-root').innerText()), 'removed website leaves the list', 10000);
      // Other websites (for example a Cloudflare cookie from the VPN checks) may remain: Clear all asks first, then empties the list.
      if (!(await page.locator('#modal-root [data-action="remember-clear-all"]').isDisabled())) {
        const beforeAll = await normalCookies();
        assert.ok(beforeAll.length > 0, 'other website cookies remain before Clear all');
        onceDialog(async (d) => { assert.match(d.message(), /Clear all cookies and site data for normal tabs\?/); await d.dismiss(); });
        await page.click('#modal-root [data-action="remember-clear-all"]');
        await sleep(400);
        assert.equal((await normalCookies()).length, beforeAll.length, 'canceling Clear all keeps remaining cookies');
        onceDialog(async (d) => { assert.match(d.message(), /This will sign you out of websites/i); await d.accept(); });
        await page.click('#modal-root [data-action="remember-clear-all"]');
        await waitFor(async () => (await normalCookies()).length === 0, 'Clear all removes cookies after consent', 10000);
      }
      await waitFor(async () => /No website cookies yet/.test(await page.locator('#modal-root').innerText()), 'empty list explains what will appear here', 10000);
      assert.equal(await page.locator('#modal-root [data-action="remember-clear-all"]').isDisabled(), true, 'Clear all is disabled when no cookies remain');
      await closeAnyModal();
      // Recreate local site state for the following steps.
      await navigate(`http://127.0.0.1:${port}/setcookie`, { expect: '/page' });
      await waitFor(async () => (await normalCookies()).some((c) => c.domain === '127.0.0.1' && c.name === 'sess'), 'persistent local cookie restored for following checks');
    });

    await step('Satrine Family Assist limits helper permissions and requires approval for screen sharing', async () => {
      await clickMenuItem('Family Assist');
      await page.waitForSelector('#modal-root #assist-name', { timeout: 10000 });
      let text = await page.locator('#modal-root').innerText();
      assert.match(text, /Satrine Family Assist/);
      assert.match(text, /never get automatic access to saved passwords/i);
      assert.equal(await page.locator('#modal-root .assist-forbidden span').count(), 4, 'four forbidden data types are listed');
      for (const label of ['Never shared: Saved passwords', 'Never shared: Private tabs and history', 'Never shared: Financial accounts', 'Never shared: Cookies and form data']) {
        assert.ok(text.includes(label), `Family Assist guarantee includes "${label}"`);
      }

      // Failure path: helper invites with forbidden password access are rejected by the main process.
      const badInvite = await page.evaluate(() => window.satrine.assistCreateInvite({ helperName: 'Bad Helper', permissions: { screenShare: true, passwords: true } }));
      assert.equal(badInvite.ok, false, 'helper invite with password access is rejected');
      assert.match(badInvite.error, /passwords/i);
      assert.equal(fs.existsSync(path.join(USER_DATA, 'family-assist.json')), false, 'rejected invite is not stored');

      // Failure path: helper name is required.
      await page.click('#modal-root [data-action="assist-create"]');
      await waitFor(async () => /Enter the name/i.test(await page.locator('#modal-root .form-error').innerText()), 'helper name is required');

      // Success path: create an invite.
      await page.fill('#assist-name', 'Maria (daughter)');
      await page.click('#modal-root [data-action="assist-create"]');
      await page.waitForSelector('#modal-root .assist-code', { timeout: 10000 });
      const codeText = (await page.locator('#modal-root .assist-code').innerText()).trim();
      assert.match(codeText, /^FAM-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      assert.equal(fs.existsSync(path.join(USER_DATA, 'family-assist.json')), true, 'Family Assist state is stored locally');

      // Permissions: turning off screen share disables the Start button.
      await page.locator('#modal-root [data-assist-perm="screenShare"]').uncheck();
      await waitFor(async () => await page.locator('#modal-root [data-action="assist-start-share"]').isDisabled(), 'Share my screen disables when permission is off', 10000);
      const storedOff = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'family-assist.json'), 'utf8'));
      assert.equal(storedOff.invite.permissions.screenShare, false, 'permission change is saved on disk');
      await page.locator('#modal-root [data-assist-perm="screenShare"]').check();
      await waitFor(async () => await page.locator('#modal-root [data-action="assist-start-share"]').isEnabled(), 'Share my screen enables when permission is on', 10000);

      // Screen sharing approval: cancel means nothing is shared.
      await installDialogStub({ messageBoxResponse: 1 });
      await page.click('#modal-root [data-action="assist-start-share"]');
      await waitFor(async () => (await readDialogCalls()).some((c) => /Share your screen\?/.test(c.title)), 'screen share approval prompt is shown', 10000);
      const shareCall = (await readDialogCalls()).find((c) => /Share your screen\?/.test(c.title));
      assert.match(shareCall.message, /Maria \(daughter\)/);
      assert.match(shareCall.detail, /passwords, private tabs/i);
      await waitFor(async () => /not approved/i.test(await page.locator('#toast').innerText()), 'canceled approval reports that nothing is shared', 5000);
      let assistState = await getState();
      assert.equal(assistState.assist.sharing, false, 'screen is not shared after cancel');
      assert.equal(await page.locator('#assist-banner').isVisible(), false, 'no sharing banner after cancel');
      await restoreDialogs();

      // Screen sharing approval: accept with a fake capturer thumbnail so this works headless.
      await installDialogStub({ messageBoxResponse: 0 });
      await app.evaluate(({ desktopCapturer }) => {
        globalThis.__sxOrigGetSources = desktopCapturer.getSources;
        desktopCapturer.getSources = async () => [{
          id: 'screen:0:0',
          name: 'Test Screen',
          thumbnail: { toDataURL: () => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' },
        }];
      });
      await page.click('#modal-root [data-action="assist-start-share"]');
      await waitFor(async () => { const st = await getState(); return st.assist && st.assist.sharing === true ? st : null; }, 'approved screen sharing starts', 10000);
      await page.waitForSelector('#assist-banner:not([hidden])', { timeout: 5000 });
      assert.match(await page.locator('#assist-banner').innerText(), /Maria \(daughter\)/);
      await waitFor(async () => {
        const src = await page.locator('#assist-preview').getAttribute('src');
        return src && src.startsWith('data:image/png;base64,') ? src : null;
      }, 'approved live preview appears in the banner', 10000);
      assert.match(await page.locator('#modal-root').innerText(), /Screen sharing is ON/);

      // Stop sharing from the banner.
      await page.click('#assist-banner [data-assist-stop-share]');
      await waitFor(async () => { const st = await getState(); return st.assist && st.assist.sharing === false ? st : null; }, 'screen sharing stops from the banner', 10000);
      await page.waitForSelector('#assist-banner', { state: 'hidden', timeout: 5000 });
      assert.equal(await page.locator('#assist-preview').getAttribute('src'), null, 'preview image is cleared after stopping');
      // Put the real main-process dialogs back: window.confirm goes through dialog.showMessageBox,
      // so the test stub would answer the revoke confirmation before Playwright can.
      await restoreDialogs();

      // Revoke access: cancel keeps the invite.
      onceDialog(async (d) => { assert.match(d.message(), /Revoke helper access\?/); await d.dismiss(); });
      await page.click('#modal-root [data-action="assist-revoke"]');
      await sleep(400);
      assert.equal(await page.locator('#modal-root .assist-code').count(), 1, 'invite stays when revoke is canceled');

      // Revoke access: accept removes the invite code.
      onceDialog(async (d) => { await d.accept(); });
      await page.click('#modal-root [data-action="assist-revoke"]');
      await page.waitForSelector('#modal-root #assist-name', { timeout: 10000 });
      assert.equal(await page.locator('#modal-root .assist-code').count(), 0, 'old invite code is removed after revoke');
      const storedAfter = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'family-assist.json'), 'utf8'));
      assert.equal(storedAfter.invite, null, 'invite is removed from disk');
      assert.ok(storedAfter.history.some((h) => /revoked/i.test(h.action || '')), 'revoke is recorded in Family Assist history');
      await app.evaluate(({ desktopCapturer }) => {
        if (globalThis.__sxOrigGetSources) desktopCapturer.getSources = globalThis.__sxOrigGetSources;
        delete globalThis.__sxOrigGetSources;
      });
      await closeAnyModal();
    });

    await step('Satrine Safe Browsing warns before risky pages, after fake support pages, on risky popups and on risky downloads', async () => {
      await navigate(pageUrl, { expect: '/page' });
      const base = await waitForActive((st, tab) => tab.url.includes('/page') && !tab.loading, 'clean local page before safety checks');

      // Before-load warning for a lookalike phishing address.
      await page.fill('#address-input', 'https://paypal-secure-login.tk/account');
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'phishing' && tab.safety.stage === 'before', 'phishing address is warned before load', 15000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      let safetyText = await page.locator('#modal-root').innerText();
      assert.match(safetyText, /not the real PayPal/i);
      assert.match(safetyText, /paypal\.com/);
      assert.match(safetyText, /Why am I seeing this\?/i);
      assert.match(safetyText, /What you should do/i);
      assert.match(safetyText, /Go back to safety/);
      assert.match(safetyText, /Continue anyway/);
      assert.equal(await page.locator('#modal-root [data-action="safety-continue"]').count(), 1, 'Continue anyway needs an explicit click');
      const safetyState = await getState();
      const safetyTab = safetyState.tabs.find((t) => t.id === safetyState.activeTabId);
      assert.equal(safetyTab.url, base.tab.url, 'blocked address does not replace the current page');

      // Go back to safety clears the warning and leaves the page unchanged.
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/page'), 'Go back to safety clears the warning');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Nested popup: a popup that calls window.open for a flagged address is stopped too.
      await navigate(`http://127.0.0.1:${port}/nested-opener`, { expect: '/nested-opener' });
      await waitForTabText('/nested-opener', (t) => t.includes('Open nested popup'), 'nested popup opener page');
      const tabsBeforeNested = (await getState()).tabs.length;
      assert.equal(await webEval('/nested-opener', `(() => { const b = document.getElementById('open-nested-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'nested popup opener button exists');
      await waitFor(async () => webEval('/nested-window', `document.readyState === 'complete' && Boolean(document.getElementById('open-nested-flagged-popup'))`), 'nested popup page loads', 15000);
      assert.equal(await nestedPopupWindowCount(), 1, 'nested popup is a child window');
      assert.equal((await getState()).tabs.length, tabsBeforeNested, 'nested popup does not open a tab');
      assert.equal(await webEval('/nested-window', `(() => { const b = document.getElementById('open-nested-flagged-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'nested popup button exists');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'phishing' && tab.safety.stage === 'before', 'nested popup flagged address is warned before load', 15000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      const nestedSafetyText = await page.locator('#modal-root').innerText();
      assert.match(nestedSafetyText, /not the real PayPal/i);
      const nestedWindowUrls = await allBrowserWindowUrls();
      assert.ok(!nestedWindowUrls.some((u) => /paypal-secure-login\.tk/i.test(u)), 'flagged nested popup window never opens');
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/nested-opener'), 'Go back clears the nested popup warning');
      await closeNestedPopup();

      // Flagged popup from a normal tab: the popup never opens and the tab shows the safety warning.
      await navigate(`http://127.0.0.1:${port}/popup-safety-opener`, { expect: '/popup-safety-opener' });
      await waitForTabText('/popup-safety-opener', (t) => t.includes('Popup safety test page'), 'popup safety opener page');
      const tabsBeforePopups = (await getState()).tabs.length;
      assert.equal(await webEval('/popup-safety-opener', `(() => { const b = document.getElementById('open-flagged-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'flagged popup button exists');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'phishing' && tab.safety.stage === 'before', 'flagged popup address is warned before load', 15000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      const popupSafetyText = await page.locator('#modal-root').innerText();
      assert.match(popupSafetyText, /not the real PayPal/i, 'flagged popup shows the phishing warning');
      assert.match(popupSafetyText, /paypal\.com/, 'flagged popup warning names the official website');
      assert.match(popupSafetyText, /Go back to safety/);
      assert.match(popupSafetyText, /Continue anyway/);
      assert.equal(await page.locator('#modal-root [data-action="safety-continue"]').count(), 1, 'flagged popup warning needs an explicit Continue anyway click');
      const popupFlaggedState = await getState();
      const popupFlaggedTab = popupFlaggedState.tabs.find((t) => t.id === popupFlaggedState.activeTabId);
      assert.equal(popupFlaggedTab.url, `http://127.0.0.1:${port}/popup-safety-opener`, 'blocked flagged popup keeps the opener page');
      assert.equal(popupFlaggedState.tabs.length, tabsBeforePopups, 'flagged popup opens no tab');
      const flaggedWindowUrls = await allBrowserWindowUrls();
      assert.ok(!flaggedWindowUrls.some((u) => /paypal-secure-login\.tk/i.test(u)), 'flagged popup window never opens');
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/popup-safety-opener'), 'Go back clears the flagged popup warning');

      // A popup that moves to a flagged address closes and warns on the tab that opened it.
      assert.equal(await webEval('/popup-safety-opener', `(() => { const b = document.getElementById('open-nav-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'flagged popup navigation button exists');
      await waitFor(async () => webEval('/popup-nav', `document.readyState === 'complete' && Boolean(document.getElementById('popup-nav-flagged'))`), 'popup navigation page loads', 15000);
      assert.equal(await popupWindowCount('/popup-nav'), 1, 'local popup page is a child window');
      assert.equal(await webEval('/popup-nav', `(() => { const b = document.getElementById('popup-nav-flagged'); if (!b) return false; b.click(); return true; })()`, true), true, 'popup flagged navigation button exists');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'phishing' && tab.safety.stage === 'before', 'flagged popup navigation is warned before load', 15000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      const popupNavSafetyText = await page.locator('#modal-root').innerText();
      assert.match(popupNavSafetyText, /not the real PayPal/i, 'flagged popup navigation shows the phishing warning');
      assert.match(popupNavSafetyText, /Go back to safety/);
      const popupNavState = await getState();
      const blockedPopupEvent = (popupNavState.activityLog || []).find((item) => item.kind === 'popup-blocked');
      assert.ok(blockedPopupEvent, 'a blocked popup is recorded in the activity log');
      assert.match(blockedPopupEvent.detail, /not the real PayPal/i, 'the activity log explains why the popup was blocked');
      assert.match(blockedPopupEvent.detail, /paypal-secure-login\.tk/, 'the activity log names the blocked popup address');
      await waitFor(async () => (await popupWindowCount('/popup-nav')) === 0, 'flagged popup window closes', 8000, 150);
      const flaggedNavWindowUrls = await allBrowserWindowUrls();
      assert.ok(!flaggedNavWindowUrls.some((u) => /paypal-secure-login\.tk/i.test(u)), 'flagged popup navigation never opens the flagged address in a window');
      assert.equal((await getState()).tabs.length, tabsBeforePopups, 'flagged popup navigation opens no tab');
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/popup-safety-opener'), 'Go back clears the flagged popup navigation warning');

      // Risky popup content: a popup that loads a fake support scam page is closed after load and
      // reopened as a normal tab, where the after-load warning is shown.
      assert.equal(await webEval('/popup-safety-opener', `(() => { const b = document.getElementById('open-scam-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'scam popup button exists');
      await waitForActive((st, tab) => tab.url.includes('/fake-support') && tab.safety && tab.safety.kind === 'fake-support' && tab.safety.stage === 'after', 'risky popup content is caught after load', 20000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      const popupScamText = await page.locator('#modal-root').innerText();
      assert.match(popupScamText, /fake support scam/i, 'risky popup content shows the fake support warning');
      assert.match(popupScamText, /phone number/i);
      assert.match(popupScamText, /Do not call any phone number/i);
      assert.match(popupScamText, /Go back to safety/);
      assert.match(popupScamText, /Continue anyway/);
      await waitFor(async () => (await popupWindowCount('/fake-support')) === 0, 'risky popup window closes', 8000, 150);
      const scamPopupState = await getState();
      assert.equal(scamPopupState.tabs.length, tabsBeforePopups + 1, 'risky popup content reopens in one normal tab');
      const scamPopupTab = scamPopupState.tabs.find((t) => t.id === scamPopupState.activeTabId);
      assert.ok(scamPopupTab.url.includes('/fake-support') && scamPopupTab.safety && scamPopupTab.safety.stage === 'after', 'the reopened tab keeps the after-load safety warning');
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.newTab && tab.url === 'about:newtab', 'Go back closes the risky popup tab to New Tab', 10000);
      await page.click('.tab.active .tab-close');
      await waitForActive((st, tab, tabs) => !tab.newTab && tab.url.includes('/popup-safety-opener') && tabs.length === tabsBeforePopups, 'the popup checks leave the opener tab active', 10000);

      // Blank popup with written scam content: a popup that writes fake support content into
      // about:blank is closed after load, shows a warning toast and leaves the opener unchanged.
      assert.equal(await webEval('/popup-safety-opener', `(() => { const b = document.getElementById('open-blank-scam-popup'); if (!b) return false; b.click(); return true; })()`, true), true, 'blank popup button exists');
      await waitFor(async () => (await popupWindowCount('blank')) === 1, 'blank popup window opens', 8000, 100);
      const wroteScam = await app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL() === 'about:blank'; } catch (_) { return false; } });
        if (!wc) return false;
        await wc.executeJavaScript("document.title = 'Windows Security Alert'; document.body.innerHTML = '<h1>Windows Security Alert</h1><p>Your computer is infected with a virus! Call Microsoft support phone number +1 800 555 0199.</p>'; true");
        return true;
      });
      assert.equal(wroteScam, true, 'scam content is written into the blank popup');
      await waitFor(async () => (await popupWindowCount('blank')) === 0, 'blank scam popup window closes', 8000, 100);
      await waitFor(async () => page.evaluate(() => { const t = document.getElementById('toast'); const text = t ? t.textContent || '' : ''; return /closed a popup that tried to show a scam page/i.test(text) && /fake support scam/i.test(text); }), 'blank scam popup shows a warning toast', 5000, 100);
      const afterBlankPopup = await getState();
      assert.equal(afterBlankPopup.tabs.length, tabsBeforePopups, 'blank scam popup opens no tab');
      const afterBlankTab = afterBlankPopup.tabs.find((t) => t.id === afterBlankPopup.activeTabId);
      assert.ok(afterBlankTab && afterBlankTab.url.includes('/popup-safety-opener') && !afterBlankTab.safety, 'blank scam popup leaves the opener tab active and without a warning');
      assert.equal(await webEval('/popup-safety-opener', `document.body.textContent.includes('Popup safety test page')`), true, 'opener page content is kept after the blank scam popup closes');

      // Continue anyway is allowed only after the user clicks it.
      await page.fill('#address-input', 'https://paypal-secure-login.tk/account');
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.safety && tab.safety.stage === 'before', 'phishing address is warned again', 15000);
      await page.click('#modal-root [data-action="safety-continue"]');
      await waitForActive((st, tab) => !tab.safety, 'Continue anyway clears the warning', 10000);
      await navigate(pageUrl, { expect: '/page' });

      // After-load warning for a fake support scam page.
      await page.fill('#address-input', `http://127.0.0.1:${port}/fake-support`);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'fake-support' && tab.safety.stage === 'after', 'fake support page is warned after load', 20000);
      await page.waitForSelector('#modal-root:not([hidden]) .safety-card', { timeout: 5000 });
      safetyText = await page.locator('#modal-root').innerText();
      assert.match(safetyText, /fake support scam/i);
      assert.match(safetyText, /phone number/i);
      assert.match(safetyText, /Do not call any phone number/i);
      assert.match(safetyText, /Go back to safety/);
      assert.match(safetyText, /Continue anyway/);

      // Go back from the after-load warning returns to the previous page.
      await page.click('#modal-root [data-action="safety-back"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/page') && !tab.loading, 'Go back from fake support warning returns to the previous page', 15000);

      // Load the fake support page again and use Continue anyway: the page stays open with no warning.
      await page.fill('#address-input', `http://127.0.0.1:${port}/fake-support`);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.safety && tab.safety.kind === 'fake-support', 'fake support page is warned again', 20000);
      await page.click('#modal-root [data-action="safety-continue"]');
      await waitForActive((st, tab) => !tab.safety && tab.url.includes('/fake-support') && !tab.loading, 'Continue anyway keeps the fake support page open', 10000);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Suspicious download: native warning with Cancel as the default, file is not kept.
      const unsafePath = path.join(DOWNLOAD_DIR, 'free-prize.exe');
      try { fs.rmSync(unsafePath, { force: true }); } catch (_) { /* ignore */ }
      await installDialogStub({ messageBoxResponse: 0 });
      await page.fill('#address-input', `http://127.0.0.1:${port}/download-unsafe`);
      await page.press('#address-input', 'Enter');
      await waitFor(async () => (await readDialogCalls()).some((c) => /Check this download/.test(c.title)), 'suspicious download warning is shown', 15000);
      const dlCall = (await readDialogCalls()).find((c) => /Check this download/.test(c.title));
      assert.match(dlCall.message, /free-prize\.exe/);
      assert.match(dlCall.detail, /program \(\.exe\)/i);
      assert.match(dlCall.detail, /Cancel this download/i);
      assert.deepEqual(dlCall.buttons, ['Cancel download', 'Keep downloading']);
      const cancelled = await waitFor(async () => {
        const st = await getState();
        const d = (st.downloads || []).find((x) => x.filename === 'free-prize.exe');
        return d && d.state === 'cancelled' ? d : null;
      }, 'risky download is canceled', 15000);
      assert.equal(fs.existsSync(unsafePath), false, 'canceled risky download leaves no file');
      assert.ok(cancelled.safety && cancelled.safety.level === 'danger', 'download record keeps the safety explanation');
      await restoreDialogs();
    });

    await step('Satrine Rescue restores tabs, bookmarks and settings and explains the current error', async () => {
      const rescueUrl = `http://127.0.0.1:${port}/page?rescue-closed=1`;
      const sessionUrl = `http://127.0.0.1:${port}/page?rescue-session=1`;
      const bmUrl = `http://127.0.0.1:${port}/page?rescue-bookmark=1`;

      // Prepare a recently closed tab.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for rescue closed-tab setup');
      await navigate(rescueUrl, { expect: 'rescue-closed=1' });
      await page.click('.tab.active .tab-close');
      await waitFor(async () => !(await getState()).tabs.some((t) => t.url.includes('rescue-closed=1')), 'first rescue setup tab is closed');

      // Prepare a session snapshot with a second tab that is then closed.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for rescue session setup');
      await navigate(sessionUrl, { expect: 'rescue-session=1' });
      await waitFor(async () => {
        try { return fs.readFileSync(path.join(USER_DATA, 'session.json'), 'utf8').includes('rescue-session=1'); } catch (_) { return false; }
      }, 'session snapshot saves the open page', 10000, 300);
      await page.click('.tab.active .tab-close');
      await waitFor(async () => !(await getState()).tabs.some((t) => t.url.includes('rescue-session=1')), 'second rescue setup tab is closed');

      // Bookmark a page, then remove the bookmark so the automatic backup can restore it.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for rescue bookmark setup');
      await navigate(bmUrl, { expect: 'rescue-bookmark=1' });
      await page.click('#star-button');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === bmUrl), 'rescue test bookmark added');
      await page.click('#star-button');
      await waitFor(async () => !(await getState()).bookmarks.some((b) => b.url === bmUrl), 'rescue test bookmark removed');

      // Change a setting so Rescue can undo it.
      await page.evaluate(() => window.satrine.setSetting('showBookmarksBar', false));
      await waitFor(async () => (await getState()).settings.showBookmarksBar === false, 'bookmarks bar turned off for the undo test');

      // Trigger a real network error on a new tab for the current-error explanation.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for network error');
      // Use a loopback port that was just free: Windows can stall on port 1 instead of refusing it.
      const deadPort = await new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => resolve(p)); });
      });
      await page.fill('#address-input', `http://127.0.0.1:${deadPort}/satrine-unreachable`);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => Boolean(tab.error), 'unreachable local port shows a network error', 15000);

      await clickMenuItem('Satrine Rescue');
      await page.waitForSelector('#modal-root [data-action="rescue-refresh"]', { timeout: 10000 });
      await waitFor(async () => /closed tab/.test(await page.locator('#modal-root').innerText()) && /bookmark/.test(await page.locator('#modal-root').innerText()), 'rescue information loads', 10000);
      let rescueText = await page.locator('#modal-root').innerText();
      assert.match(rescueText, /Satrine Rescue/);
      assert.match(rescueText, /Recently closed tabs/);
      assert.match(rescueText, /Previous session/);
      assert.match(rescueText, /Saved bookmarks backup/);
      assert.match(rescueText, /Undo a setting change/);
      assert.match(rescueText, /Undo: change Bookmarks bar from On back to Off/i);
      assert.match(rescueText, /The website refused the connection/);
      assert.match(rescueText, /What common error messages mean/i);
      assert.equal(await page.locator('#modal-root .rescue-error').count(), 1, 'current error is explained in plain words');
      const rescueErrorText = await page.locator('#modal-root .rescue-error').innerText();
      assert.match(rescueErrorText, /The website refused the connection/);
      assert.ok((await page.locator('#modal-root .rescue-error li').count()) >= 2, 'current error includes step-by-step advice');
      assert.ok((await page.locator('#modal-root details.rescue-guide').count()) >= 9, 'repair guides and common error explanations are listed');

      // Restore the previous session.
      const restoreSessionBtn = page.locator('#modal-root [data-action="rescue-restore-session"]');
      assert.equal(await restoreSessionBtn.isEnabled(), true, 'Restore previous session is enabled');
      await restoreSessionBtn.click();
      await waitFor(async () => (await getState()).tabs.some((t) => t.url.includes('rescue-session=1')), 'previous session tab is restored', 15000);
      await waitFor(async () => /Satrine Rescue/.test(await page.locator('#modal-root').innerText()), 'Rescue stays open after restoring the session', 5000);

      // Restore recently closed tabs when one is still waiting.
      const restoreClosedBtn = page.locator('#modal-root [data-action="rescue-restore-closed"]');
      if ((await restoreClosedBtn.count()) && await restoreClosedBtn.isEnabled()) {
        await restoreClosedBtn.click();
        await waitFor(async () => (await getState()).tabs.some((t) => t.url.includes('rescue-closed=1')), 'recently closed tab is restored', 15000);
      } else {
        assert.ok((await getState()).tabs.some((t) => t.url.includes('rescue-closed=1')), 'closed tab is open after session restore');
      }

      // Recover the removed bookmark from the automatic backup.
      await page.click('#modal-root [data-action="rescue-restore-bookmarks"]');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === bmUrl), 'removed bookmark is recovered from the backup', 15000);

      // Undo the setting change.
      await page.click('#modal-root [data-action="rescue-undo-setting"]');
      await waitFor(async () => (await getState()).settings.showBookmarksBar === true, 'bookmarks bar setting change is undone', 15000);
      await waitFor(async () => /Restored Bookmarks bar/i.test(await page.locator('#toast').innerText()), 'undo reports which setting was restored', 8000);

      // Quick fixes: reset zoom, reload tabs and open a fresh tab.
      await page.click('#modal-root [data-action="rescue-reset-zoom"]');
      await waitFor(async () => /Page zoom was reset/i.test(await page.locator('#toast').innerText()), 'reset zoom quick fix reports success', 8000);
      await page.click('#modal-root [data-action="rescue-reload-tabs"]');
      await waitFor(async () => /Reloaded \d+ tab/i.test(await page.locator('#toast').innerText()), 'reload tabs quick fix reports success', 10000);
      await page.click('#modal-root [data-action="rescue-fresh-tab"]');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'Rescue opens a fresh New Tab', 10000);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
    });

    await step('Satrine AI Simple Help answers common questions offline in plain words', async () => {
      await page.click('#ai-button');
      await page.waitForSelector('#ai-panel:not([hidden])', { timeout: 5000 });
      assert.equal(await page.locator('#ai-simple-toggle').isChecked(), true, 'Simple explanations is on by default');
      const options = (await page.locator('#ai-simple-pick option').allInnerTexts()).map((t) => t.trim());
      const expectedQuestions = [
        'How do I log into my email?',
        'Where did my download go?',
        'How do I save a website?',
        'Why is this website asking for my password?',
        'How do I make the text bigger?',
        'How do I get back to the website I was visiting?',
        'Why am I seeing this warning?',
      ];
      for (const q of expectedQuestions) assert.ok(options.includes(q), `common question option exists: ${q}`);
      assert.match(await page.locator('#ai-panel .ai-foot').innerText(), /Simple Help answers are built on this computer/i);

      // Toggle Simple explanations off and on through the real control.
      await page.locator('#ai-simple-toggle').click();
      await waitFor(async () => (await getState()).settings.simpleAi === false, 'Simple explanations turns off');
      await page.locator('#ai-simple-toggle').click();
      await waitFor(async () => (await getState()).settings.simpleAi === true, 'Simple explanations turns back on');

      // Pick a common question: the answer appears without internet or an AI provider.
      const count1 = await page.locator('.ai-msg.assistant').count();
      await page.selectOption('#ai-simple-pick', 'Where did my download go?');
      const downloadAnswer = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allInnerTexts();
        return items.length > count1 ? items[items.length - 1] : null;
      }, 'simple download answer appears', 15000);
      assert.match(downloadAnswer, /Downloads/);
      assert.match(downloadAnswer, /Satrine Simple Help \(offline, private\)/);
      assert.ok(!/Connection problem|Free tier limit/i.test(downloadAnswer), 'simple answer does not use an online provider error');

      // Type a question in simple words.
      const count2 = await page.locator('.ai-msg.assistant').count();
      await page.fill('#ai-input', 'How do I make the text bigger?');
      await page.press('#ai-input', 'Enter');
      const textAnswer = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allInnerTexts();
        return items.length > count2 ? items[items.length - 1] : null;
      }, 'simple text-size answer appears', 15000);
      assert.match(textAnswer, /Ctrl and \+/);
      assert.match(textAnswer, /Easy Mode and accessibility/i);
      assert.match(textAnswer, /Satrine Simple Help \(offline, private\)/);

      // Login question includes the no-secrets reminder.
      const count3 = await page.locator('.ai-msg.assistant').count();
      await page.selectOption('#ai-simple-pick', 'How do I log into my email?');
      const loginAnswer = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allInnerTexts();
        return items.length > count3 ? items[items.length - 1] : null;
      }, 'simple login answer appears', 15000);
      assert.match(loginAnswer, /Never share your password or verification code/i);
      assert.match(loginAnswer, /Satrine Simple Help \(offline, private\)/);
      await page.click('#ai-close');
      await page.waitForSelector('#ai-panel', { state: 'hidden', timeout: 5000 });
    });

    await step('What Just Happened?, Undo, daily dashboard, weather and favorite websites work', async () => {
      await closeAnyModal();
      // Undo a closed tab from the visible Undo button in the toast.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for undo test', 10000);
      const undoUrl = `http://127.0.0.1:${port}/page?undo-tab=1`;
      await navigate(undoUrl, { expect: 'undo-tab=1' });
      await page.click('.tab.active .tab-close');
      await waitFor(async () => !(await getState()).tabs.some((t) => t.url.includes('undo-tab=1')), 'tab closed for undo');
      await waitFor(async () => (await page.locator('#toast .toast-action').count()) > 0, 'Undo button appears in toast after closing a tab', 6000, 100);
      await page.click('#toast .toast-action');
      await waitFor(async () => (await getState()).tabs.some((t) => t.url.includes('undo-tab=1')), 'Undo reopens the closed tab', 10000);

      // Toolbar button opens What Just Happened? with plain explanations and suggested actions.
      await page.click('#what-happened-button');
      await page.waitForSelector('#modal-root .activity-list', { timeout: 8000 });
      const activityText = await page.locator('#modal-root').innerText();
      assert.match(activityText, /What Just Happened\?/);
      assert.match(activityText, /tab/i);
      assert.ok((await page.locator('#modal-root .activity-card').count()) >= 1, 'recent activity is listed');
      assert.ok((await page.locator('#modal-root .activity-explain').count()) >= 1, 'each activity has a plain explanation');
      assert.ok((await page.locator('#modal-root [data-activity-action]').count()) >= 1, 'activity includes safe direct actions');
      await closeAnyModal();

      // Weather city through Settings, then the dashboard uses the local test weather service.
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-weatherCity', { timeout: 5000 });
      await page.fill('#setting-weatherCity', 'Testville');
      await page.click('#modal-root [data-action="save-weather-city"]');
      await waitFor(async () => (await getState()).settings.weatherCity === 'Testville', 'weather city saved');
      await waitFor(async () => /Weather city saved: Testville/i.test(await page.locator('#toast').innerText()), 'weather city confirmation', 8000);
      await closeAnyModal();

      // Favorites: add with name, icon, folder and homepage flag; rename; reorder; delete and undo.
      await clickMenuItem('Show Bookmarks');
      await page.waitForSelector('#bm-add-url', { timeout: 5000 });
      const favUrl = `http://127.0.0.1:${port}/page?fav-favorite=1`;
      await page.fill('#bm-add-url', favUrl);
      await page.fill('#bm-add-title', 'My Local Favorite');
      await page.fill('#bm-add-folder', 'Favorites');
      await page.fill('#bm-add-icon', 'L');
      await page.check('#bm-add-home');
      await page.click('#modal-root [data-action="add-bookmark"]');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === favUrl && b.onHome && b.icon === 'L' && b.title === 'My Local Favorite'), 'favorite with custom name, icon and homepage flag is saved', 8000);
      let favRow = page.locator('#modal-root .list-row', { hasText: 'My Local Favorite' });
      assert.match(await favRow.innerText(), /On homepage/i);
      await favRow.locator('[data-action="bookmark-edit"]').click();
      await page.waitForSelector('#modal-root .bm-edit', { timeout: 5000 });
      await page.fill('#modal-root .bm-edit input[id^="bm-edit-title-"]', 'My Renamed Favorite');
      await page.fill('#modal-root .bm-edit input[id^="bm-edit-icon-"]', 'R');
      await page.click('#modal-root [data-action="bookmark-edit-save"]');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === favUrl && b.title === 'My Renamed Favorite' && b.icon === 'R'), 'favorite rename and icon saved', 8000);
      const favNow = (await getState()).bookmarks.find((b) => b.url === favUrl);
      const orderBefore = (await getState()).bookmarks.map((b) => b.id);
      favRow = page.locator('#modal-root .list-row', { hasText: 'My Renamed Favorite' });
      await favRow.locator(`[data-bookmark-move="${favNow.id}"][data-direction="down"]`).click();
      await waitFor(async () => {
        const order = (await getState()).bookmarks.map((b) => b.id);
        return order.indexOf(favNow.id) === orderBefore.indexOf(favNow.id) + 1;
      }, 'favorite moves down in the list', 8000);
      favRow = page.locator('#modal-root .list-row', { hasText: 'My Renamed Favorite' });
      // Accidental click protection is on by default, so answer its question first.
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Remove the favorite/); await dialog.accept(); });
      await favRow.locator(`[data-remove-bookmark="${favNow.id}"]`).click();
      await waitFor(async () => !(await getState()).bookmarks.some((b) => b.id === favNow.id), 'favorite removed for undo test');
      await waitFor(async () => (await page.locator('#toast .toast-action').count()) > 0, 'Undo button appears after deleting a favorite', 6000, 100);
      await page.click('#toast .toast-action');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === favUrl && b.title === 'My Renamed Favorite' && b.onHome && b.icon === 'R'), 'Undo restores the favorite with its custom name, icon and homepage flag', 8000);
      await closeAnyModal();

      // New Tab daily dashboard: clock, date, weather, favorites, recent pages, downloads and shortcuts.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for dashboard check', 10000);
      const dash = await waitFor(async () => {
        const info = await newTabEval(`(() => {
          const host = document.getElementById('newtab-dashboard');
          if (!host || host.hidden) return null;
          const text = (id) => { const el = document.getElementById(id); return el ? el.innerText : ''; };
          const clock = host.querySelector('#dash-clock-card .dash-clock');
          const date = host.querySelector('#dash-clock-card .dash-date');
          return {
            clock: clock ? clock.textContent.trim() : '',
            date: date ? date.textContent.trim() : '',
            weather: text('dash-weather-card'),
            favorites: text('dash-favorites-card'),
            recent: text('dash-recent-card'),
            downloads: text('dash-downloads-card'),
            quick: [...host.querySelectorAll('.dash-quick')].map((n) => ({ id: n.dataset.quick || '', label: (n.querySelector('.dash-quick-label') || {}).textContent || '', tag: n.tagName })),
          };
        })()`);
        return info && /Testville/.test(info.weather) && /21°C/.test(info.weather) ? info : null;
      }, 'dashboard shows weather from the local test service', 20000, 200);
      assert.match(dash.clock, /\d/, 'dashboard clock shows a time');
      assert.match(dash.date, /Test State|2026|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/, 'dashboard shows the date');
      assert.match(dash.weather, /21°C \/ 70°F/, 'weather shows Celsius and Fahrenheit');
      assert.match(dash.weather, /Testville/, 'weather names the saved city');
      assert.match(dash.favorites, /My Renamed Favorite/, 'homepage favorite appears on the dashboard');
      assert.match(dash.recent, /Satrine Test Page|127\.0\.0\.1/, 'recently visited pages appear on the dashboard');
      assert.match(dash.downloads, /My Downloads|download/i, 'downloads card exists');
      const quickIds = dash.quick.map((q) => q.id);
      for (const id of ['email', 'bank', 'shopping', 'family', 'news', 'weather', 'calendar', 'help']) {
        assert.ok(quickIds.includes(id), `dashboard shortcut exists: ${id}`);
      }
      const helpQuick = dash.quick.find((q) => q.id === 'help');
      assert.equal(helpQuick.tag, 'BUTTON', 'Help shortcut is a working button');
      assert.ok(dash.quick.find((q) => q.id === 'calendar').label.includes('My Calendar'), 'calendar shortcut is labeled');
      await newTabEval(`document.querySelector('.dash-quick[data-quick="help"]').click()`);
      await page.waitForSelector('#modal-root .help-grid', { timeout: 8000 });
      assert.match(await page.locator('#modal-root').innerText(), /Help & Support/);
      await closeAnyModal();

      // Hide one dashboard card in Settings and confirm it disappears; then show it again.
      await clickMenuItem('Settings');
      await page.waitForSelector('[data-dashboard-card="weather"]', { timeout: 5000 });
      await page.uncheck('[data-dashboard-card="weather"]');
      await waitFor(async () => (await getState()).settings.dashboard.weather === false, 'weather dashboard card hidden');
      await waitFor(async () => (await newTabEval(`Boolean(document.getElementById('newtab-dashboard')) && !document.getElementById('dash-weather-card')`)) === true, 'hidden weather card disappears from the dashboard', 8000, 150);
      await page.check('[data-dashboard-card="weather"]');
      await waitFor(async () => (await getState()).settings.dashboard.weather === true, 'weather dashboard card shown again');
      await waitFor(async () => (await newTabEval(`Boolean(document.getElementById('dash-weather-card'))`)) === true, 'weather card returns to the dashboard', 8000, 150);
      await closeAnyModal();
    });

    await step('Experience learning suggests changes and never changes settings without approval', async () => {
      await closeAnyModal();
      // Three visits to an unbookmarked website produce a favorite suggestion.
      for (let i = 1; i <= 3; i += 1) {
        await navigate(`http://localhost:${port}/page?fav-suggest=${i}`, { expect: `fav-suggest=${i}` });
      }
      await waitFor(async () => {
        const st = await getState();
        return st.experience && st.experience.suggestions.some((x) => x.kind === 'favorite' && x.host === 'localhost');
      }, 'favorite suggestion appears after three visits', 10000);
      await page.waitForSelector('#experience-banner:not([hidden]) [data-experience-accept^="favorite:"]', { timeout: 5000 });
      const favBannerText = await page.locator('#experience-banner').innerText();
      assert.match(favBannerText, /localhost/i);
      assert.match(favBannerText, /homepage favorites/i);
      assert.ok(!(await getState()).bookmarks.some((b) => /^https?:\/\/localhost[:/]/i.test(b.url || '')), 'favorite is not added before approval');
      await page.click('#experience-banner [data-experience-accept^="favorite:"]');
      await waitFor(async () => (await getState()).bookmarks.some((b) => /^https?:\/\/localhost[:/]/i.test(b.url || '') && b.onHome), 'approving the suggestion adds the homepage favorite', 10000);
      await waitFor(async () => /homepage favorites/i.test(await page.locator('#toast').innerText()), 'approval confirmation appears', 6000);

      // Three zoom-ins produce a larger-text suggestion; Not now keeps text normal and is remembered.
      await clickMenuItem('Reading Comfort...');
      await page.waitForSelector('#modal-root [data-reading-size="normal"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="reading-zoom-in"]');
      await page.click('#modal-root [data-action="reading-zoom-in"]');
      await page.click('#modal-root [data-action="reading-zoom-in"]');
      await sleep(400);
      await closeAnyModal();
      await waitFor(async () => {
        const st = await getState();
        return st.experience && st.experience.suggestions.some((x) => x.kind === 'text-size');
      }, 'larger-text suggestion appears after zooming in three times', 10000);
      await page.waitForSelector('#experience-banner:not([hidden]) [data-experience-dismiss="text-size"]', { timeout: 5000 });
      assert.match(await page.locator('#experience-banner').innerText(), /larger text/i);
      assert.equal((await getState()).settings.textSize, 'normal', 'text size is not changed before approval');
      await page.click('#experience-banner [data-experience-dismiss="text-size"]');
      await waitFor(async () => !(await getState()).experience.suggestions.some((x) => x.kind === 'text-size'), 'dismissed text suggestion is removed', 8000);
      const experienceFile = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'experience.json'), 'utf8'));
      assert.ok(experienceFile.dismissed.includes('text-size'), 'dismissed suggestion is saved on this computer');

      // Switching away from Easy Mode twice produces an Easy Mode suggestion; accepting turns Easy Mode on.
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-experienceMode', { timeout: 5000 });
      await page.selectOption('#setting-experienceMode', 'easy');
      await waitFor(async () => (await getState()).settings.experienceMode === 'easy', 'Easy Mode on');
      await page.selectOption('#setting-experienceMode', 'standard');
      await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode after one Easy Mode use');
      await page.selectOption('#setting-experienceMode', 'easy');
      await waitFor(async () => (await getState()).settings.experienceMode === 'easy', 'Easy Mode on again');
      await page.selectOption('#setting-experienceMode', 'standard');
      await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode after two Easy Mode uses');
      await closeAnyModal();
      await waitFor(async () => {
        const st = await getState();
        return st.experience && st.experience.suggestions.some((x) => x.kind === 'easy-mode');
      }, 'Easy Mode suggestion appears after two Easy Mode uses', 10000);
      await page.waitForSelector('#experience-banner:not([hidden]) [data-experience-accept="easy-mode"]', { timeout: 5000 });
      await page.click('#experience-banner [data-experience-accept="easy-mode"]');
      await waitFor(async () => (await getState()).settings.experienceMode === 'easy', 'approving the suggestion turns Easy Mode on', 8000);
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.mode)) === 'easy', 'Easy Mode applies to the window');
      assert.ok((await getState()).tabs.length > 0, 'tabs are kept when Easy Mode is accepted');
      // Return to Standard Mode and reset the page zoom used for the suggestion.
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-experienceMode', { timeout: 5000 });
      await page.selectOption('#setting-experienceMode', 'standard');
      await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode restored after suggestion test');
      await closeAnyModal();
      await page.evaluate(() => window.satrine.zoom('reset'));
      await sleep(300);
      // Disabling suggestions hides the banner and stops new suggestions.
      await clickMenuItem('Settings');
      await toggleSwitch('setting-experienceLearning');
      await waitFor(async () => (await getState()).settings.experienceLearning === false, 'preference suggestions turned off');
      await closeAnyModal();
      await waitFor(async () => (await page.locator('#experience-banner').isVisible()) === false, 'suggestion banner hides when learning is off');
      await clickMenuItem('Settings');
      await toggleSwitch('setting-experienceLearning');
      await waitFor(async () => (await getState()).settings.experienceLearning === true, 'preference suggestions turned back on');
      await closeAnyModal();
    });

    await step('Reading Comfort, Light theme, Reading Mode, Scam Alert Translator, Where Was I? and printable guides work', async () => {
      await closeAnyModal();
      await clickMenuItem('Reading Comfort...');
      await page.waitForSelector('#modal-root .reading-sizes', { timeout: 5000 });
      const sizeLabels = (await page.locator('#modal-root .reading-size-btn strong').allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(sizeLabels, ['SMALL', 'NORMAL', 'LARGE', 'EXTRA LARGE']);
      await page.click('#modal-root [data-reading-size="xlarge"]');
      await waitFor(async () => (await getState()).settings.textSize === 'xlarge', 'Extra large text saved');
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.textSize)) === 'xlarge', 'Extra large text applies at once');
      await page.click('#modal-root [data-action="reading-theme-light"]');
      await waitFor(async () => (await getState()).settings.theme === 'light', 'Light theme saved');
      await waitFor(async () => (await page.evaluate(() => document.body.dataset.theme)) === 'light', 'Light theme applies to the window');
      await toggleSwitch('setting-readableFont');
      await waitFor(async () => (await getState()).settings.readableFont === true, 'Readable font saved');
      await page.selectOption('#modal-root #setting-textSpacing', 'wide');
      await waitFor(async () => (await getState()).settings.textSpacing === 'wide', 'Wide text spacing saved');
      await toggleSwitch('setting-highContrast');
      await waitFor(async () => (await getState()).settings.highContrast === true, 'High contrast saved from Reading Comfort');
      const comfortClasses = await page.evaluate(() => ({
        readable: document.body.classList.contains('readable-font'),
        wide: document.body.classList.contains('spacing-wide'),
        contrast: document.body.classList.contains('high-contrast'),
        zoom: parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-zoom')),
      }));
      assert.equal(comfortClasses.readable, true, 'readable font class is applied');
      assert.equal(comfortClasses.wide, true, 'wide spacing class is applied');
      assert.equal(comfortClasses.contrast, true, 'high contrast class is applied from Reading Comfort');
      assert.ok(comfortClasses.zoom > 1.15, `larger text increases the interface zoom (${comfortClasses.zoom})`);
      const savedSettings = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'settings.json'), 'utf8'));
      assert.equal(savedSettings.textSize, 'xlarge');
      assert.equal(savedSettings.theme, 'light');
      assert.equal(savedSettings.readableFont, true);
      assert.equal(savedSettings.textSpacing, 'wide');
      await closeAnyModal();

      // New Tab follows the Light theme.
      await page.click('#new-tab-button');
      await waitForActive((st, tab) => tab.newTab && !tab.loading, 'new tab for Light theme check', 10000);
      const lightTab = await waitFor(async () => {
        const info = await newTabEval(`(() => {
          const card = document.querySelector('#newtab-dashboard .dash-card');
          return {
            light: document.documentElement.classList.contains('theme-light'),
            cardBg: card ? getComputedStyle(card).backgroundColor : '',
            text: document.body.innerText.slice(0, 200),
          };
        })()`);
        return info && info.light && /Testville/.test(await newTabEval(`document.getElementById('newtab-dashboard') ? document.getElementById('newtab-dashboard').innerText : ''`)) ? info : null;
      }, 'New Tab receives the Light theme and dashboard', 12000, 150);
      assert.equal(lightTab.light, true, 'New Tab has the Light theme class');
      assert.equal(lightTab.cardBg, 'rgb(255, 255, 255)', 'dashboard cards use a white background in the Light theme');
      await page.click('.tab.active .tab-close');
      await waitForActive((st, tab) => !tab.newTab, 'closes Light theme new tab', 10000);

      // Reset accessibility preferences through Reading Comfort.
      await clickMenuItem('Reading Comfort...');
      await page.waitForSelector('#modal-root .reading-sizes', { timeout: 5000 });
      await page.click('#modal-root [data-reading-size="normal"]');
      await waitFor(async () => (await getState()).settings.textSize === 'normal', 'Normal text restored');
      await page.click('#modal-root [data-action="reading-theme-dark"]');
      await waitFor(async () => (await getState()).settings.theme === 'space', 'Dark theme restored');
      await toggleSwitch('setting-readableFont');
      await waitFor(async () => (await getState()).settings.readableFont === false, 'Readable font turned off');
      await page.selectOption('#modal-root #setting-textSpacing', 'normal');
      await waitFor(async () => (await getState()).settings.textSpacing === 'normal', 'Normal spacing restored');
      await toggleSwitch('setting-highContrast');
      await waitFor(async () => (await getState()).settings.highContrast === false, 'High contrast turned off');
      await closeAnyModal();
      await sleep(300);

      // Reading Mode shows only the main article in a calm view with adjustable text.
      await navigate(`http://127.0.0.1:${port}/article`, { expect: '/article' });
      await waitForTabText('/article', (t) => t.includes('Saturn keeps its rings'), 'article page loads');
      await clickMenuItem('Reading Mode');
      await page.waitForSelector('#modal-root .reader-article', { timeout: 10000 });
      const readerText = await page.locator('#modal-root .reader-article').innerText();
      assert.match(readerText, /Saturn keeps its rings for millions of years/);
      assert.match(readerText, /Why the rings matter/);
      assert.match(readerText, /The rings are mostly water ice/);
      assert.ok(!readerText.includes('Test news footer link'), 'Reading Mode removes navigation and footer clutter');
      assert.ok((await page.locator('#modal-root .reader-article h1').count()) === 1, 'Reading Mode keeps the main heading');
      assert.ok((await page.locator('#modal-root .reader-article li').count()) >= 2, 'Reading Mode keeps list items');
      const scaleBefore = await page.evaluate(() => getComputedStyle(document.querySelector('#modal-root .reader-article')).getPropertyValue('--reader-scale'));
      await page.click('#modal-root [data-action="reader-larger"]');
      const scaleAfter = await page.evaluate(() => getComputedStyle(document.querySelector('#modal-root .reader-article')).getPropertyValue('--reader-scale'));
      assert.ok(parseFloat(scaleAfter) > parseFloat(scaleBefore), 'Reading Mode larger text button increases the reading size');
      await closeAnyModal();

      // Scam Alert Translator: selected text from the page, local analysis, explicit approval before AI.
      await webEval('/article', `(() => {
        const h = document.querySelector('article h1');
        const range = document.createRange();
        range.selectNodeContents(h);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return sel.toString();
      })()`);
      await clickMenuItem('Scam Alert Translator...');
      await page.waitForSelector('#scam-input', { timeout: 5000 });
      await page.click('#modal-root [data-action="scam-use-selection"]');
      await waitFor(async () => (await page.inputValue('#scam-input')).includes('Saturn keeps its rings'), 'selected page text is placed in the scam checker');
      const scamMessage = 'Your bank account will be closed today. Call this support number +1 800 555 0199 immediately and buy gift cards to keep your money safe. Do not tell your family.';
      await page.fill('#scam-input', scamMessage);
      await page.click('#modal-root [data-action="scam-check"]');
      await page.waitForSelector('#modal-root .scam-result', { timeout: 8000 });
      const scamLevel = await page.locator('#modal-root .scam-result').getAttribute('data-scam-level');
      assert.equal(scamLevel, 'high', 'the scam message is rated high risk');
      const scamText = await page.locator('#modal-root .scam-result').innerText();
      assert.match(scamText, /phone number is pushed as support/i);
      assert.match(scamText, /asks for an unusual payment/i);
      assert.ok(!scamText.includes(scamMessage), 'the checker does not repeat the whole message back');
      assert.ok((await page.locator('#modal-root .scam-steps li').count()) >= 4, 'scam result gives clear next steps');
      assert.match(await page.locator('#modal-root').innerText(), /cannot catch every scam/i);
      // Ask Satrine AI only shows a consent box first; cancel sends nothing.
      await page.click('#modal-root [data-action="scam-ask-ai"]');
      await page.waitForSelector('#modal-root .scam-ai-confirm', { timeout: 5000 });
      const aiConfirmText = await page.locator('#modal-root .scam-ai-confirm').innerText();
      assert.match(aiConfirmText, /Send this message to Satrine AI\?/);
      assert.match(aiConfirmText, /Do not include passwords/i);
      await page.click('#modal-root [data-action="scam-ai-cancel"]');
      await waitFor(async () => (await page.locator('#modal-root .scam-ai-confirm').count()) === 0, 'canceling the AI consent removes the send button');
      assert.equal(await page.evaluate(() => document.getElementById('ai-panel').hidden), true, 'canceling AI consent does not send the message');
      await closeAnyModal();

      // Where Was I? searches local history by words and date.
      await clickMenuItem('Where Was I?...');
      await page.waitForSelector('#where-query', { timeout: 5000 });
      await page.fill('#where-query', 'Quiet Planet');
      await page.selectOption('#where-when', 'today');
      await page.click('#modal-root [data-action="where-search"]');
      await waitFor(async () => {
        const rows = await page.locator('#modal-root .list-row .row-title').allInnerTexts();
        return rows.some((t) => /Quiet Planet/i.test(t));
      }, 'Where Was I? finds the article visited today', 10000);
      const whereText = await page.locator('#modal-root').innerText();
      assert.match(whereText, /History matches/i);
      assert.match(whereText, /Private tabs are never saved/i);
      assert.ok((await page.locator('#modal-root .list-row').count()) >= 1);
      await closeAnyModal();

      // Printable Help Center: ten guides with large text, numbered steps and a real PDF export.
      await clickMenuItem('Printable Help Center');
      await page.waitForSelector('#modal-root .print-guide', { timeout: 8000 });
      const guideCount = await page.locator('#modal-root .print-guide').count();
      assert.ok(guideCount >= 10, `printable help has ten guides (found ${guideCount})`);
      const printText = await page.locator('#modal-root').innerText();
      for (const heading of ['How to open websites', 'How to save passwords', 'How to log into websites', 'How to find downloads', 'How to save favorite websites', 'How to increase text size', 'How to recover closed tabs', 'How to recognize suspicious websites', 'How to use Satrine AI', 'How to contact support']) {
        assert.ok(printText.includes(heading), `printable guide exists: ${heading}`);
      }
      assert.ok((await page.locator('#modal-root .print-guide-icon svg').count()) >= 10, 'every guide has an illustration icon');
      assert.ok((await page.locator('#modal-root .print-guide-steps li').count()) >= 45, 'guides use numbered steps');
      const pdfPath = path.join(TEST_ROOT, 'printable-help.pdf');
      await installDialogStub({ savePath: pdfPath });
      await page.click('#modal-root [data-action="print-guides-pdf"]');
      await waitFor(async () => fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 5000, 'printable help PDF is written to disk', 15000, 250);
      await waitFor(async () => /saved as a PDF/i.test(await page.locator('#toast').innerText()), 'PDF export confirmation appears', 8000);
      const pdfHeader = fs.readFileSync(pdfPath).subarray(0, 5).toString('latin1');
      assert.equal(pdfHeader, '%PDF-', 'exported printable help is a real PDF file');
      await restoreDialogs();
      await closeAnyModal();

      // Satrine AI answers What just happened? and Where was I? offline from local data.
      await page.click('#ai-button');
      await page.waitForSelector('#ai-panel:not([hidden])', { timeout: 5000 });
      const aiCount = await page.locator('.ai-msg.assistant').count();
      await page.selectOption('#ai-simple-pick', 'What just happened?');
      const whatAnswer = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allInnerTexts();
        return items.length > aiCount ? items[items.length - 1] : null;
      }, 'offline What just happened? answer appears', 12000);
      assert.match(whatAnswer, /The last thing that happened was|Nothing unusual has happened yet/i);
      assert.match(whatAnswer, /Satrine Simple Help \(offline, private\)/);
      assert.match(whatAnswer, /What Just Happened\?/);
      const aiCount2 = await page.locator('.ai-msg.assistant').count();
      await page.selectOption('#ai-simple-pick', 'Where was I?');
      const whereAnswer = await waitFor(async () => {
        const items = await page.locator('.ai-msg.assistant').allInnerTexts();
        return items.length > aiCount2 ? items[items.length - 1] : null;
      }, 'offline Where was I? answer appears', 12000);
      assert.match(whereAnswer, /local history/i);
      assert.match(whereAnswer, /Where Was I\? \(local history, offline\)|private/i);
      await page.click('#ai-close');
      await page.waitForSelector('#ai-panel', { state: 'hidden', timeout: 5000 });
    });

    await step('Vault password form checks, breach check, clipboard clearing and inactivity auto-lock work', async () => {
      await closeAnyModal();
      await clickMenuItem('Password Vault...');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 6, 'vault holds six saved logins before enhanced checks', 10000);

      // Inline check in the Add/Edit login form before saving: weak, reused and a single-password
      // breach check that sends only a 5-character SHA-1 hash prefix to the local stub.
      await page.fill('#pw-pass', 'password123');
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1, 'single-password breach check finishes for the typed weak password', 10000);
      const weakFormCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.equal(await page.locator('#modal-root [data-pw-check="weak"]').count(), 1, 'the Add login form warns about a weak password before saving');
      assert.match(await page.locator('#modal-root [data-pw-check="weak"]').innerText(), /Weak password \(Weak\)\. It is shorter than 12 characters\. It is a common password that attackers try first\./, 'the weak warning names the strength and the reasons');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 1, 'the Add login form warns that the password is already used on saved logins');
      assert.match(await page.locator('#modal-root [data-pw-check="reused"]').innerText(), /Reused password\. 2 other saved logins use this same password\./, 'the reused warning says how many other logins use the password');
      assert.match(weakFormCheck, /Not found in the known breach list\. A breach check does not prove a password is completely safe\./, 'the single-password breach check shows its clean result and caveat sentence');
      assert.match(weakFormCheck, /Only the first 5 characters of a one-way SHA-1 hash of this password leave this computer\./, 'the form check explains what leaves the computer');
      assert.ok(!weakFormCheck.includes('password123'), 'the form check never shows the password text');

      // A breached password is flagged in the Add login form before it is saved. It is already saved
      // on "Local Test Login", so the Add form also warns that it is reused.
      await page.fill('#pw-pass', 'Local-Login-Pass-2026!');
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="breach"]').count()) === 1, 'single-password breach check flags the breached test password', 10000);
      const breachFormCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.match(breachFormCheck, /Found in known data breaches \(7 times\)\. Choose a different password for this website\. A breach check does not prove a password is completely safe\./, 'the breached warning gives the count, the advice and the caveat sentence');
      assert.equal(await page.locator('#modal-root [data-pw-check="strong"]').count(), 1, 'the long breached test password is not called weak');
      assert.match(await page.locator('#modal-root [data-pw-check="reused"]').innerText(), /Reused password\. Another saved login uses this same password\./, 'the Add login form also flags the breached test password as already saved on another login');
      assert.equal(await page.locator('#modal-root [data-pw-check="not-reused"]').count(), 0, 'the Add login form does not call the already-saved breached password unique');
      assert.ok(!breachFormCheck.includes('Local-Login-Pass-2026!'), 'the breached form warning never shows the password text');

      // When the breach service fails, the form says so and the weak/reused checks still work.
      await page.fill('#pw-pass', 'Error-Test-Pass-2026!');
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="error"]').count()) === 1, 'single-password breach check shows the error line when the service fails', 10000);
      const errorFormCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.match(errorFormCheck, /Could not check this password for known data breaches\. The breach check could not finish\. Check your connection and try again\./, 'the error line explains that the breach check could not finish');
      assert.equal(await page.locator('#modal-root [data-pw-check="strong"]').count(), 1, 'the weak check still runs when the breach service fails');
      assert.equal(await page.locator('#modal-root [data-pw-check="not-reused"]').count(), 1, 'the reused check still runs when the breach service fails');
      assert.ok(!errorFormCheck.includes('Error-Test-Pass-2026!'), 'the error line never shows the password text');

      // The generator fills the password field and the same form check runs on the generated password.
      await page.click('#modal-root [data-action="pw-generate"]');
      const generatedCheckPass = await page.inputValue('#pw-pass');
      assert.ok(generatedCheckPass.length >= 20, `generated password is long (length ${generatedCheckPass.length})`);
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="checking"]').count()) === 0 && (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1, 'single-password breach check finishes for the generated password', 10000);
      const generatedFormCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.equal(await page.locator('#modal-root [data-pw-check="strong"]').count(), 1, 'the generated password is not weak');
      assert.equal(await page.locator('#modal-root [data-pw-check="not-reused"]').count(), 1, 'the generated password is not reused');
      assert.match(generatedFormCheck, /Not found in the known breach list\. A breach check does not prove a password is completely safe\./);
      assert.ok(!generatedFormCheck.includes(generatedCheckPass), 'the generator check never shows the generated password');
      assert.equal(await page.locator('#modal-root [data-pw-check="weak"]').count(), 0, 'the generated password shows no weak warning');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 0, 'the generated password shows no reused warning');

      // Clearing the password clears the form check; these checks do not save a login.
      await page.fill('#pw-pass', '');
      await waitFor(async () => (await page.locator('#modal-root #pw-check').innerText()).trim() === '', 'clearing the password clears the form check', 5000);
      assert.equal(await page.locator('#modal-root .list-row').count(), 6, 'the form checks do not save a login');

      // The Edit login form also flags a saved weak password that another saved login still uses.
      const gmailRow = page.locator('#modal-root .list-row', { hasText: 'gmail.com' });
      await gmailRow.locator('[data-pw-edit]').click();
      await waitFor(async () => /edit login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'Edit login form opens for the saved weak reused login', 5000);
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1, 'Edit login form finishes the check for the saved weak reused password', 10000);
      const editWeakCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.equal(await page.locator('#modal-root [data-pw-check="weak"]').count(), 1, 'the Edit login form warns about the saved weak password');
      assert.match(await page.locator('#modal-root [data-pw-check="weak"]').innerText(), /Weak password \(Weak\)\./, 'the Edit login form shows the weak reasons for the saved password');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 1, 'the Edit login form warns that another saved login uses the same password');
      assert.match(await page.locator('#modal-root [data-pw-check="reused"]').innerText(), /Reused password\. Another saved login uses this same password\./, 'the Edit login form reused warning names the other login');
      assert.ok(!editWeakCheck.includes('password123'), 'the Edit form check never shows the password text');

      // Generate inside the Edit login form checks the generated password at once too.
      await page.click('#modal-root [data-action="pw-generate"]');
      const editGeneratedPass = await page.inputValue('#pw-pass');
      assert.ok(editGeneratedPass.length >= 20, `generated password in the Edit form is long (length ${editGeneratedPass.length})`);
      assert.notEqual(editGeneratedPass, 'password123', 'Generate replaces the saved weak password in the Edit form');
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="checking"]').count()) === 0 && (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1, 'single-password breach check finishes for the generated password in the Edit login form', 10000);
      const editGeneratedCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.equal(await page.locator('#modal-root [data-pw-check="strong"]').count(), 1, 'the generated password in the Edit form is not weak');
      assert.match(editGeneratedCheck, /Password strength: Strong\./, 'the Edit form shows the strength of the generated password');
      assert.equal(await page.locator('#modal-root [data-pw-check="not-reused"]').count(), 1, 'the generated password in the Edit form is not reused');
      assert.match(editGeneratedCheck, /Not found in the known breach list\. A breach check does not prove a password is completely safe\./, 'the Edit form shows the clean breach result for the generated password');
      assert.equal(await page.locator('#modal-root [data-pw-check="weak"]').count(), 0, 'the generated password in the Edit form shows no weak warning');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 0, 'the generated password in the Edit form shows no reused warning');
      assert.ok(!editGeneratedCheck.includes(editGeneratedPass), 'the Edit form generator check never shows the generated password');
      await page.click('#modal-root [data-action="pw-cancel-edit"]');
      await waitFor(async () => /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText()) && (await page.locator('#modal-root #pw-check').innerText()).trim() === '', 'Cancel leaves the Add login form with an empty check', 5000);
      assert.equal(await page.inputValue('#pw-pass'), '', 'Cancel clears the password field');

      // A warning never blocks saving: update the login while the weak and reused warnings show.
      await gmailRow.locator('[data-pw-edit]').click();
      await waitFor(async () => /edit login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'Edit login form opens again for the saved weak reused login', 5000);
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1 && (await page.locator('#modal-root [data-pw-check="weak"]').count()) === 1 && (await page.locator('#modal-root [data-pw-check="reused"]').count()) === 1, 'the weak and reused warnings show before saving the login', 10000);
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => /Saved login updated/i.test(await page.locator('#toast').innerText()), 'the login is saved while weak and reused warnings show', 8000);
      await waitFor(async () => /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText()) && (await page.locator('#modal-root .list-row').count()) === 6, 'the list still holds six logins after saving with warnings', 8000);
      const gmailAfterSave = await page.locator('#modal-root .list-row', { hasText: 'gmail.com' }).innerText();
      assert.match(gmailAfterSave, /Weak|Reused/i, 'the saved login still shows its weak or reused warning in the list');

      // Breach check using only SHA-1 hash prefixes to the local test service.
      await page.click('#modal-root [data-action="vault-breach-start"]');
      await page.waitForSelector('#modal-root .breach-box [data-action="vault-breach-run"]', { timeout: 5000 });
      const breachConfirm = await page.locator('#modal-root .breach-box').innerText();
      assert.match(breachConfirm, /Pwned Passwords/i);
      assert.match(breachConfirm, /first 5 characters/i);
      assert.match(breachConfirm, /never sent/i);
      await page.click('#modal-root [data-action="vault-breach-run"]');
      await waitFor(async () => /Breach check finished/i.test(await page.locator('#modal-root .breach-box').innerText()), 'breach check finishes', 20000);
      const breachText = await page.locator('#modal-root .breach-box').innerText();
      assert.match(breachText, /1 of 6 saved passwords found in known data breaches/);
      const localRow = page.locator('#modal-root .list-row', { hasText: 'Local Test Login' });
      assert.match(await page.locator('#modal-root .breach-row', { hasText: 'Local Test Login' }).innerText(), /Found in breach \(7\)/, 'the breached password shows its breach count');
      assert.match(await page.locator('#modal-root .breach-row', { hasText: 'gmail.com' }).innerText(), /Not found in breach/, 'a password with a different hash is not marked as breached');
      assert.ok(!breachText.includes('Local-Login-Pass-2026!'), 'breach results never show the password');
      assert.match(breachText, /A breach check does not prove a password is completely safe/i, 'breach results also say that a breach check does not prove a password is completely safe when a breach is found');
      assert.match(breachText, /A password found in a breach should be changed/i, 'breach results tell the user to change a breached password');
      assert.equal(await page.locator('#modal-root .breach-box.clean').count(), 0, 'a breached result does not use the clean result style');

      // Clean result: change the leaked password to a clean one. The new password has a different
      // SHA-1 prefix, so the app's prefix cache does not return the old breached answer: the check
      // asks the stub again and gets its normal zero answer (the other five logins keep the clean
      // answers saved from the first check). Every saved login must then show Not found in breach,
      // with the clean result text and its caveat sentence.
      const cleanLoginPass = 'Local-Login-Pass-2026-New!';
      await localRow.locator('[data-pw-edit]').click();
      await waitFor(async () => /edit login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'Edit login form opens for the breached login', 5000);
      assert.equal(await page.inputValue('#pw-site'), 'Local Test Login', 'the edit form shows the saved login');
      // The Edit login form checks the saved password at once, before any change is saved.
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="breach"]').count()) === 1, 'the Edit login form checks the saved breached password before saving', 10000);
      assert.match(await page.locator('#modal-root [data-pw-check="breach"]').innerText(), /Found in known data breaches \(7 times\)\./, 'the Edit login form shows the breach count for the saved password');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 0, 'the saved breached password is not called reused');
      await page.fill('#pw-pass', cleanLoginPass);
      await waitFor(async () => (await page.locator('#modal-root [data-pw-check="clean"]').count()) === 1, 'the Edit login form checks the new clean password before saving', 10000);
      const cleanFormCheck = await page.locator('#modal-root #pw-check').innerText();
      assert.equal(await page.locator('#modal-root [data-pw-check="strong"]').count(), 1, 'the new clean password is not weak');
      assert.equal(await page.locator('#modal-root [data-pw-check="not-reused"]').count(), 1, 'the new clean password is not reused');
      assert.match(cleanFormCheck, /Password strength: Strong\./, 'the form check shows the strength of the new clean password');
      assert.match(cleanFormCheck, /Not found in the known breach list\. A breach check does not prove a password is completely safe\./, 'the Edit login form shows the clean single-password breach result with the caveat sentence');
      assert.equal(await page.locator('#modal-root [data-pw-check="weak"]').count(), 0, 'the new clean password shows no weak warning in the Edit login form');
      assert.equal(await page.locator('#modal-root [data-pw-check="reused"]').count(), 0, 'the new clean password shows no reused warning in the Edit login form');
      assert.ok(!cleanFormCheck.includes(cleanLoginPass), 'the form check for the edited login never shows the password');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => /Saved login updated/i.test(await page.locator('#toast').innerText()), 'the edited login is saved', 8000);
      await waitFor(async () => /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText()) && (await page.locator('#modal-root .list-row').count()) === 6, 'the form returns to Add login with six saved logins', 8000);
      await page.click('#modal-root [data-action="vault-breach-start"]');
      await page.waitForSelector('#modal-root .breach-box [data-action="vault-breach-run"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="vault-breach-run"]');
      await waitFor(async () => /Breach check finished: 0 of 6 saved passwords found in known data breaches/.test(await page.locator('#modal-root .breach-box').innerText()), 'the clean breach check finishes with zero found passwords', 20000);
      const cleanBreachText = await page.locator('#modal-root .breach-box').innerText();
      assert.match(cleanBreachText, /Breach check finished: 0 of 6 saved passwords found in known data breaches\./, 'the clean breach result reports zero saved passwords found in known data breaches');
      assert.match(cleanBreachText, /No saved password was found in the known breach list\. A breach check does not prove a password is completely safe\./, 'the clean result text says no saved password was found in the known breach list and includes the breach-check caveat sentence');
      assert.ok(!cleanBreachText.includes('A password found in a breach should be changed'), 'the clean result does not show the breached-password advice');
      assert.ok(!cleanBreachText.includes('Local-Login-Pass-2026'), 'the clean breach result never shows a password');
      assert.equal(await page.locator('#modal-root .breach-box.clean').count(), 1, 'the clean result uses the clean result style');
      const cleanRows = await page.locator('#modal-root .breach-row').allInnerTexts();
      assert.equal(cleanRows.length, 6, 'the clean result lists all six saved logins');
      assert.ok(cleanRows.every((row) => /Not found in breach/.test(row)), 'every saved login shows Not found in breach in the clean result');
      assert.ok(!cleanRows.some((row) => /Found in breach \(/.test(row)), 'no saved login shows a breach count in the clean result');

      // Clipboard copy clears itself after the short test timeout.
      const savedClipboard = await app.evaluate(({ clipboard }) => clipboard.readText());
      try {
        await app.evaluate(({ clipboard }) => clipboard.writeText(''));
        await localRow.locator('[data-pw-copy]').click();
        await waitFor(async () => (await app.evaluate(({ clipboard }) => clipboard.readText())) === cleanLoginPass, 'Copy puts the password on the clipboard', 5000, 100);
        await waitFor(async () => (await app.evaluate(({ clipboard }) => clipboard.readText())) === '', 'the copied password is cleared from the clipboard automatically', 5000, 150);
      } finally {
        await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), savedClipboard);
      }

      // One-time codes: a saved login can keep a TOTP key. The vault shows the current 6-digit
      // code (made the same way as the vault lock 2FA code), copies it, and autofills it on the
      // sign-in page for the same website only.
      const totpSecret = 'JBSWY3DPEHPK3PXP';
      const totpUriLink = `otpauth://totp/Local%20OTP%3Aalice%40example.test?secret=${totpSecret}&issuer=Local%20OTP&algorithm=SHA1&digits=6&period=30`;
      const isCurrentCode = (value, secret = totpSecret) => {
        if (!/^\d{6}$/.test(String(value || ''))) return false;
        const now = Date.now();
        return [0, -30000].some((shift) => generateTotp(secret, now + shift) === value);
      };
      const localOtpPass = 'Local-Login-Pass-2026-New!';
      const otpRowFor = (label) => page.locator('#modal-root .list-row', { hasText: label });

      // The Edit login form refuses a wrong key and keeps the login unchanged.
      await localRow.locator('[data-pw-edit]').click();
      await waitFor(async () => /edit login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'Edit login form opens to add a one-time code', 5000);
      assert.equal(await page.locator('#modal-root #pw-totp').count(), 1, 'Edit login form has a one-time code key field');
      assert.equal(await page.inputValue('#pw-totp'), '', 'Edit login form never shows a saved one-time code key');
      await page.fill('#pw-totp', 'not a valid key!');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => /letters A to Z and the numbers 2 to 7/i.test(await page.locator('#toast').innerText()), 'a wrong one-time code key is refused with a clear message', 8000);
      assert.equal(await page.locator('#modal-root .list-row').count(), 6, 'a refused one-time code key adds no login');
      assert.equal(await page.locator('#modal-root [data-vault-totp-code]').count(), 0, 'a refused one-time code key is not saved on the login');

      // A valid Base32 key is saved encrypted and the row shows the current code.
      await page.fill('#pw-totp', totpSecret);
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText())
        && (await page.locator('#modal-root .list-row').count()) === 6
        && (await localRow.locator('[data-vault-totp-code]').count()) === 1, 'the login with a one-time code key is saved', 8000);
      await waitFor(async () => isCurrentCode((await localRow.locator('[data-vault-totp-code]').innerText()).trim()), 'the saved login shows the current 6-digit one-time code', 8000, 200);
      const shownCode = (await localRow.locator('[data-vault-totp-code]').innerText()).trim();
      assert.ok(isCurrentCode(shownCode), 'the shown code matches the authenticator code for the saved key');
      assert.match(await localRow.innerText(), /One-time code/, 'the login with a code key shows a One-time code label');
      assert.match(await localRow.locator('[data-vault-totp-time]').innerText(), /New code in \d+ s/, 'the row shows when the next code comes');
      const otpRawFile = fs.readFileSync(path.join(USER_DATA, 'passwords.json'), 'utf8');
      assert.ok(!otpRawFile.includes(totpSecret), 'the one-time code key is not stored in plain text');
      assert.ok(!/otpauth:\/\//i.test(otpRawFile), 'no otpauth link is stored in plain text');
      const otpStored = JSON.parse(otpRawFile).entries.find((entry) => entry.username === 'alice@example.test');
      assert.equal(otpStored.totpSecret && otpStored.totpSecret.scheme, 'safe', 'the one-time code key is encrypted with Windows protection');

      // Copy code puts the current code on the clipboard and clears it again.
      const savedClipboardCode = await app.evaluate(({ clipboard }) => clipboard.readText());
      try {
        await app.evaluate(({ clipboard }) => clipboard.writeText(''));
        await localRow.locator('[data-pw-copy-totp]').click();
        let copiedCode = '';
        await waitFor(async () => {
          copiedCode = await app.evaluate(({ clipboard }) => clipboard.readText());
          return isCurrentCode(copiedCode);
        }, 'Copy code puts the current one-time code on the clipboard', 5000, 100);
        assert.ok(isCurrentCode(copiedCode), 'the copied value is the current one-time code');
        await waitFor(async () => (await app.evaluate(({ clipboard }) => clipboard.readText())) === '', 'the copied one-time code is cleared from the clipboard automatically', 5000, 150);
      } finally {
        await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), savedClipboardCode);
      }

      // Automatic autofill on a normal sign-in page: the newest saved login (just edited) is
      // first in the account chooser. Enter fills the user name, password and one-time code.
      await closeAnyModal();
      await navigate(`http://127.0.0.1:${port}/login-otp`, { expect: '/login-otp' });
      await waitForTabText('/login-otp', (t) => t.includes('Sign in with your one-time code'), 'local sign-in page with a one-time code field');
      await waitForPopupAccountChooser('/login-otp');
      await pressTabKey('Enter', '/login-otp');
      await waitFor(async () => {
        const v = await webEval('/login-otp', '({ email: document.getElementById("email").value, password: document.getElementById("password").value, otp: document.getElementById("otp").value, cvv: document.getElementById("cvv").value })');
        return v && v.email === 'alice@example.test' && v.password === localOtpPass && isCurrentCode(v.otp) && v.cvv === '' ? v : null;
      }, 'autofill fills the user name, password and one-time code for the saved login, and never fills a card security code field', 12000, 200);

      // A second sign-in step that asks only for a one-time code gets the code automatically
      // when exactly one saved login for this website has a code key. Autofill works while the
      // vault is locked, and the code field is never mistaken for the user name field.
      await navigate(`http://127.0.0.1:${port}/login-otp?step=2`, { expect: 'step=2' });
      await waitForTabText('step=2', (t) => t.includes('Enter your one-time code'), 'second sign-in step page with only a one-time code field');
      await waitFor(async () => {
        const v = await webEval('step=2', '({ otp: document.getElementById("otp").value, chooser: Boolean(document.getElementById("satrine-account-chooser-host")) })');
        return v && isCurrentCode(v.otp) && v.chooser === false ? v : null;
      }, 'the one-time code autofills on a step that asks only for the code', 12000, 200);

      // A sign-in page that already has the user name and password filled gets only the code,
      // without an account chooser, when the user name matches the one saved login with a code.
      await navigate(`http://127.0.0.1:${port}/login-otp?prefilled=1`, { expect: 'prefilled=1' });
      await waitForTabText('prefilled=1', (t) => t.includes('Sign in with your one-time code'), 'sign-in page with a filled password and an empty one-time code field');
      await waitFor(async () => {
        const v = await webEval('prefilled=1', '({ email: document.getElementById("email").value, password: document.getElementById("password").value, otp: document.getElementById("otp").value, cvv: document.getElementById("cvv").value, chooser: Boolean(document.getElementById("satrine-account-chooser-host")) })');
        return v && v.email === 'alice@example.test' && v.password === localOtpPass && isCurrentCode(v.otp) && v.cvv === '' && v.chooser === false ? v : null;
      }, 'the one-time code fills beside a password the page already filled, without a chooser', 12000, 200);

      // Private tabs never receive the saved login or its one-time code.
      await page.click('#private-button');
      await waitForActive((st, tab) => tab.private && tab.newTab, 'private tab for one-time code test', 10000);
      const privateOtpUrl = `http://127.0.0.1:${port}/login-otp?private=1`;
      await page.fill('#address-input', privateOtpUrl);
      await page.press('#address-input', 'Enter');
      await waitForActive((st, tab) => tab.private && tab.url === privateOtpUrl && !tab.loading, 'private sign-in page with a one-time code field loads', 20000);
      await waitForTabText('private=1', (t) => t.includes('Sign in with your one-time code'), 'private one-time code page text');
      // Autofill tries at 500 ms, 1800 ms and 3500 ms. Wait past all three attempts.
      await sleep(3800);
      const privateOtpState = await webEval('private=1', '({ email: document.getElementById("email").value, password: document.getElementById("password").value, otp: document.getElementById("otp").value, chooser: Boolean(document.getElementById("satrine-account-chooser-host")) })');
      assert.equal(privateOtpState.email, '', 'private tab does not autofill the user name');
      assert.equal(privateOtpState.password, '', 'private tab does not autofill the password');
      assert.equal(privateOtpState.otp, '', 'private tab does not autofill the one-time code');
      assert.equal(privateOtpState.chooser, false, 'private tab shows no account chooser');
      await page.click('.tab.active .tab-close');
      await waitFor(async () => (await getState()).tabs.every((t) => !t.private), 'the private one-time code tab closes', 10000);

      // Edit the login again: the saved key stays when the field is left empty, a replacement
      // otpauth:// link works, and removing the key erases it from disk.
      await clickMenuItem('Password Vault...');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await waitFor(async () => isCurrentCode((await localRow.locator('[data-vault-totp-code]').innerText()).trim()), 'the one-time code shows again after unlock', 8000, 200);

      // The Forgotten Password Assistant's Autofill login also fills the one-time code on the
      // open sign-in step for the chosen saved login.
      await webEval('prefilled=1', 'document.getElementById("otp").value = ""; true');
      await page.click('#modal-root [data-action="open-forgot"]');
      await page.waitForSelector('#modal-root #forgot-site', { timeout: 5000 });
      await waitFor(async () => (await page.locator('#modal-root .forgot-account').count()) > 0, 'forgot assistant lists saved logins for the open site', 10000);
      const aliceForgotFill = page.locator('#modal-root .forgot-account', { hasText: 'alice@example.test' }).locator('[data-action="forgot-fill"]');
      assert.equal(await aliceForgotFill.count(), 1, 'forgot assistant lists the login with a one-time code');
      assert.equal(await aliceForgotFill.isEnabled(), true, 'Autofill login is enabled on the matching normal tab');
      await aliceForgotFill.click();
      await waitFor(async () => {
        const v = await webEval('prefilled=1', '({ otp: document.getElementById("otp").value })');
        return v && isCurrentCode(v.otp) ? v : null;
      }, 'the forgot assistant fills the one-time code on the open sign-in step', 10000, 200);
      await closeAnyModal();
      await clickMenuItem('Password Vault...');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await waitFor(async () => isCurrentCode((await localRow.locator('[data-vault-totp-code]').innerText()).trim()), 'the one-time code shows again after the assistant check', 8000, 200);
      await localRow.locator('[data-pw-edit]').click();
      await waitFor(async () => (await page.locator('#modal-root .pw-totp-note').count()) === 1, 'the Edit login form explains that a one-time code is on', 5000);
      assert.match(await page.locator('#modal-root .pw-totp-note').innerText(), /Remove the one-time code from this login/, 'the Edit login form offers to remove the one-time code');
      assert.equal(await page.inputValue('#pw-totp'), '', 'the Edit login form keeps the saved key hidden');
      await page.fill('#pw-site', 'Local Test Login Edited');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await otpRowFor('Local Test Login Edited').locator('[data-vault-totp-code]').count()) === 1
        && /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'the saved one-time code stays when the key field is left empty', 8000);
      await otpRowFor('Local Test Login Edited').locator('[data-pw-edit]').click();
      await waitFor(async () => (await page.locator('#modal-root .pw-totp-note').count()) === 1, 'Edit login form opens again for the replacement key', 5000);
      await page.fill('#pw-totp', totpUriLink);
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await page.locator('#modal-root .pw-form-title').innerText()).trim().toLowerCase() === 'add login'
        && isCurrentCode((await otpRowFor('Local Test Login Edited').locator('[data-vault-totp-code]').innerText()).trim()), 'the replacement otpauth:// link makes the same one-time code', 8000, 200);
      await otpRowFor('Local Test Login Edited').locator('[data-pw-edit]').click();
      await waitFor(async () => (await page.locator('#pw-totp-remove').count()) === 1, 'Edit login form shows the remove option', 5000);
      await page.check('#pw-totp-remove');
      await page.click('#modal-root [data-action="pw-save"]');
      await waitFor(async () => (await otpRowFor('Local Test Login Edited').locator('[data-vault-totp-code]').count()) === 0
        && /add login/i.test(await page.locator('#modal-root .pw-form-title').innerText()), 'the removed one-time code disappears from the login row', 8000);
      const removedRaw = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'passwords.json'), 'utf8'));
      assert.equal(removedRaw.entries.find((entry) => entry.username === 'alice@example.test').totpSecret, null, 'the removed one-time code key is erased from disk');

      // Inactivity auto-lock (test timeout 16 seconds, timer checks every 5 seconds).
      await waitFor(async () => (await page.locator('#modal-root #vault-unlock-pass').count()) === 1, 'idle vault locks itself automatically', 28000, 300);
      await waitFor(async () => /locked because it was not used/i.test(await page.locator('#toast').innerText()), 'auto-lock message explains what happened', 6000, 200);
      assert.match(await page.locator('#modal-root').innerText(), /Locked · enter your master password/i);
      await closeAnyModal();
    });

    await step('Talk to Satrine asks for permission, shows the microphone banner and runs a heard command', async () => {
      await closeAnyModal();
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-voiceEnabled', { state: 'attached', timeout: 5000 });
      await toggleSwitch('setting-voiceEnabled');
      await waitFor(async () => (await getState()).settings.voiceEnabled === true, 'voice commands turned on in Settings');
      await closeAnyModal();
      await waitFor(async () => (await page.locator('#voice-button').isVisible()) === true, 'microphone button becomes visible', 5000, 100);

      // First use asks permission in plain words.
      await onceDialog(async (dialog) => {
        assert.match(dialog.message(), /Allow Satrine to use the microphone/i);
        assert.match(dialog.message(), /Speech is recognized on this computer/i);
        await dialog.accept();
      });
      await page.click('#voice-button');
      await waitFor(async () => (await page.locator('#voice-indicator').isVisible()) === true, 'microphone banner appears while listening', 5000, 30);
      assert.match(await page.locator('#voice-indicator').innerText(), /Microphone is on/i);
      await waitFor(async () => (await getState()).settings.voicePermissionGranted === true, 'microphone permission is saved');
      await page.waitForSelector('#modal-root .help-grid', { timeout: 8000 });
      await waitFor(async () => /Heard: “help”/.test(await page.locator('#toast').innerText()), 'heard voice command is shown to the user', 6000);
      await waitFor(async () => (await page.locator('#voice-indicator').isVisible()) === false, 'microphone banner hides when listening stops', 6000);
      await closeAnyModal();

      // Voice features can be disabled entirely.
      await clickMenuItem('Settings');
      await toggleSwitch('setting-voiceEnabled');
      await waitFor(async () => (await getState()).settings.voiceEnabled === false, 'voice commands turned off again');
      await closeAnyModal();
      await waitFor(async () => (await page.locator('#voice-button').isVisible()) === false, 'microphone button hides when voice is disabled', 5000, 100);
      const disabledVoice = await page.evaluate(() => window.satrine.voiceListen());
      assert.equal(disabledVoice.ok, false, 'voice listening is refused while voice is turned off');
      assert.match(disabledVoice.error, /turned off/i);
    });

    await step('Download center groups files, retries a failed download and removes items from the list', async () => {
      await closeAnyModal();
      // Download a picture and a music file through real navigation.
      await page.fill('#address-input', `http://127.0.0.1:${port}/download-photo`);
      await page.press('#address-input', 'Enter');
      await waitFor(async () => (await getState()).downloads.some((d) => d.filename === 'holiday-photo.png' && d.state === 'completed'), 'picture download completes', 20000);
      await page.fill('#address-input', `http://127.0.0.1:${port}/download-music`);
      await page.press('#address-input', 'Enter');
      await waitFor(async () => (await getState()).downloads.some((d) => d.filename === 'favorite-song.mp3' && d.state === 'completed'), 'music download completes', 20000);
      const musicRecord = (await getState()).downloads.find((d) => d.filename === 'favorite-song.mp3' && d.state === 'completed');
      assert.equal(musicRecord.category, 'Music', 'music file is grouped under Music');

      await clickMenuItem('Show Downloads');
      await page.waitForSelector('#modal-root .dl-filters', { timeout: 5000 });
      const chips = (await page.locator('#modal-root .dl-filter').allInnerTexts()).map((t) => t.trim());
      assert.deepEqual(chips.map((t) => t.replace(/\s*\(\d+\)$/, '')), ['All', 'Pictures', 'Documents', 'Videos', 'Music', 'Other Files']);
      assert.ok(chips.includes('Pictures (1)'), 'Pictures group counts the picture');
      assert.ok(chips.includes('Music (1)'), 'Music group counts the music file');
      await page.click('#modal-root [data-download-filter="Pictures"]');
      await waitFor(async () => (await page.locator('#modal-root .dl-row').count()) === 1, 'Pictures filter shows one file');
      assert.match(await page.locator('#modal-root .dl-row').innerText(), /holiday-photo\.png/);
      assert.match(await page.locator('#modal-root .dl-row').innerText(), /finished downloading|Completed/i);
      await page.click('#modal-root [data-download-filter="Music"]');
      await waitFor(async () => (await page.locator('#modal-root .dl-row').count()) === 1 && /favorite-song\.mp3/.test(await page.locator('#modal-root .dl-row').innerText()), 'Music filter shows the music file');
      const musicRow = page.locator('#modal-root .dl-row', { hasText: 'favorite-song.mp3' });
      const musicRowText = await musicRow.innerText();
      assert.match(musicRowText, /Open File/);
      assert.match(musicRowText, /Show in Folder/);
      assert.match(musicRowText, /Remove from List/);
      await musicRow.locator('[data-download-remove]').click();
      await waitFor(async () => !(await getState()).downloads.some((d) => d.filename === 'favorite-song.mp3'), 'Remove from List removes only the list entry', 8000);
      assert.equal(fs.existsSync(musicRecord.path), true, 'Remove from List does not delete the downloaded file');
      await page.click('#modal-root [data-download-filter="All"]');
      await closeAnyModal();

      // A broken download shows Try Again, and the retry completes.
      await page.fill('#address-input', `http://127.0.0.1:${port}/flaky-download`);
      await page.press('#address-input', 'Enter');
      const broken = await waitFor(async () => {
        const d = (await getState()).downloads.find((x) => x.filename === 'flaky-report.txt');
        return d && (d.state === 'interrupted' || d.state === 'cancelled') ? d : null;
      }, 'interrupted download is listed', 20000);
      assert.ok(!broken.safety, 'a normal text file is not marked as risky');
      await clickMenuItem('Show Downloads');
      await page.waitForSelector('#modal-root .dl-row', { timeout: 5000 });
      const brokenRow = page.locator('#modal-root .dl-row', { hasText: 'flaky-report.txt' });
      assert.match(await brokenRow.innerText(), /Try Again|could not finish|Interrupted/i);
      // The explicit Try Again starts a new request; from now on the test server sends the full file.
      flakyAllowComplete = true;
      await brokenRow.locator('[data-download-retry]').click();
      await waitFor(async () => {
        const d = (await getState()).downloads.find((x) => x.filename === 'flaky-report.txt' && x.state === 'completed');
        return d && fs.existsSync(d.path) && fs.readFileSync(d.path, 'utf8').startsWith('Complete report') ? d : null;
      }, 'Try Again completes the download', 20000);
      await waitFor(async () => (await page.locator('#modal-root .dl-row', { hasText: 'flaky-report.txt' }).innerText()).includes('Open File'), 'completed retry shows Open File', 8000);
      await closeAnyModal();
    });

    await step('Forgotten master password recovery erases the vault and requires a fresh start', async () => {
      await clickMenuItem('Password Vault...');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.fill('#vault-unlock-pass', 'Master-Pass-2026!');
      await page.click('#modal-root [data-action="vault-unlock"]');
      await page.waitForSelector('#modal-root #vault-search', { timeout: 10000 });
      await waitFor(async () => (await page.locator('#modal-root .list-row').count()) === 6, 'vault holds six saved logins before reset', 10000);
      await page.click('#modal-root [data-action="vault-lock"]');
      await page.waitForSelector('#modal-root #vault-unlock-pass', { timeout: 10000 });
      await page.click('#modal-root [data-action="vault-forgot"]');
      const resetText = await page.locator('#modal-root').innerText();
      assert.match(resetText, /cannot open saved passwords without the master password/i);
      assert.match(resetText, /permanently deletes all saved logins/i);
      assert.match(resetText, /This cannot be undone/i);
      assert.equal(await page.locator('#modal-root [data-action="vault-reset"]').count(), 1, 'erase vault button is shown after the forgotten-password warning');
      // Cancel returns to the normal unlock screen.
      await page.click('#modal-root [data-action="vault-forgot-cancel"]');
      await waitFor(async () => (await page.locator('#modal-root #vault-unlock-pass').count()) === 1, 'cancel returns to the unlock screen');
      assert.equal(await page.locator('#modal-root [data-action="vault-reset"]').count(), 0, 'cancel hides the erase button');
      // Continue with the destructive recovery.
      await page.click('#modal-root [data-action="vault-forgot"]');
      await page.click('#modal-root [data-action="vault-reset"]');
      await page.waitForSelector('#modal-root #vault-new-pass', { timeout: 10000 });
      await waitFor(async () => /erased|reset/i.test(await page.locator('#toast').innerText()), 'reset message explains that the vault was erased', 8000);
      const rawPass = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'passwords.json'), 'utf8'));
      assert.equal(rawPass.entries.length, 0, 'all saved logins are erased from disk after reset');
      assert.equal(fs.existsSync(path.join(USER_DATA, 'hello-unlock.json')), false, 'One-Tap Unlock key is removed by reset');
      assert.equal(fs.existsSync(path.join(USER_DATA, 'vault-lock.json')), false, 'old vault lock file is removed by reset');
      const oldAttempt = await page.evaluate(() => window.satrine.vaultUnlock({ password: 'Master-Pass-2026!' }));
      assert.equal(oldAttempt.ok, false, 'the old master password can never unlock a reset vault');
      assert.equal(await page.locator('#vault-unlock-pass').count(), 0, 'no unlock form exists after erase; a fresh setup is required');
      await closeAnyModal();
    });

    await step('Satrine Companion: My Notes, Website Reminders and Permission Guardian work locally', async () => {
      await closeAnyModal();
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });

      // My Notes: create, attach the page open now, search, edit and delete with confirmation.
      await clickMenuItem('My Notes');
      await page.waitForSelector('#modal-root #note-title', { timeout: 8000 });
      // The dialog draws the form first and loads saved notes after. Wait for that redraw before typing,
      // so the load cannot replace the field between the fill and the save click.
      await waitFor(async () => !(await page.locator('#modal-root').innerText()).includes('Loading your notes...'), 'the notes dialog finishes loading', 8000, 100);
      assert.match(await page.locator('#modal-root').innerText(), /Private notes saved on this computer only/);
      await page.fill('#note-title', 'Call the plumber');
      await page.fill('#note-body', 'Ring before noon about the kitchen leak');
      await page.click('#modal-root [data-action="note-link-current"]');
      await waitFor(async () => /Satrine Test Page/.test(await page.locator('#modal-root .note-link').innerText()), 'note attaches the page open now');
      await page.click('#modal-root [data-action="note-save"]');
      await page.waitForSelector('#modal-root .note-item', { timeout: 8000 });
      const noteText = await page.locator('#modal-root .note-item').innerText();
      assert.match(noteText, /Call the plumber/);
      assert.match(noteText, /Ring before noon/);
      assert.match(noteText, /Satrine Test Page/);
      let notesDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'notes.json'), 'utf8'));
      assert.equal(notesDisk.length, 1, 'the note is stored in notes.json in the user data folder');
      assert.match(notesDisk[0].url, /\/page$/);
      await page.fill('#note-search', 'leak');
      await waitFor(async () => (await page.locator('#modal-root .note-item').count()) === 1, 'note search finds the note by a word in the body');
      await page.fill('#note-search', 'zzzz');
      await waitFor(async () => /No notes match your search/.test(await page.locator('#modal-root').innerText()), 'note search explains when nothing matches');
      await page.fill('#note-search', '');
      await page.click('#modal-root [data-note-edit]');
      await waitFor(async () => (await page.inputValue('#note-title')) === 'Call the plumber', 'Edit loads the note into the form');
      await page.fill('#note-title', 'Call the plumber today');
      await page.click('#modal-root [data-action="note-save"]');
      // Check the title element itself: the row also shows a date such as "today, 13:04", so a plain text match would pass before the save.
      await waitFor(async () => (await page.locator('#modal-root .note-item .note-item-head strong').first().innerText()).trim() === 'Call the plumber today', 'the edited note is saved');
      notesDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'notes.json'), 'utf8'));
      assert.equal(notesDisk.length, 1, 'editing does not create a second note');
      assert.equal(notesDisk[0].title, 'Call the plumber today');
      // Accidental click protection asks before a note is deleted.
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Delete this note/i); await dialog.dismiss(); });
      await page.click('#modal-root [data-note-remove]');
      await sleep(400);
      assert.equal(JSON.parse(fs.readFileSync(path.join(USER_DATA, 'notes.json'), 'utf8')).length, 1, 'cancelling the question keeps the note');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Delete this note/i); await dialog.accept(); });
      await page.click('#modal-root [data-note-remove]');
      await waitFor(async () => (await page.locator('#modal-root .note-item').count()) === 0, 'the deleted note leaves the list');
      assert.equal(JSON.parse(fs.readFileSync(path.join(USER_DATA, 'notes.json'), 'utf8')).length, 0, 'the deleted note is removed from disk');
      // An empty note is refused with a plain message.
      await page.click('#modal-root [data-action="note-save"]');
      await waitFor(async () => /Type something in the note first/.test(await page.locator('#modal-root').innerText()), 'an empty note is refused');
      await closeAnyModal();

      // Website Reminders: link to the website open now, show the banner on the next visit, snooze and delete.
      await clickMenuItem('Website Reminders');
      await page.waitForSelector('#modal-root #reminder-text', { timeout: 8000 });
      // The dialog draws the form first and loads saved reminders after. Wait for that redraw before
      // typing, so the load cannot replace the field between the fill and the save click.
      await waitFor(async () => !(await page.locator('#modal-root').innerText()).includes('Loading your reminders...'), 'the reminders dialog finishes loading', 8000, 100);
      await page.fill('#reminder-text', 'Check the account page');
      await page.click('#modal-root [data-action="reminder-use-current"]');
      await waitFor(async () => (await page.inputValue('#reminder-site')) === '127.0.0.1', 'the reminder takes the website from the open tab');
      await page.click('#modal-root [data-action="reminder-save"]');
      await page.waitForSelector('#modal-root .reminder-item', { timeout: 8000 });
      assert.match(await page.locator('#modal-root .reminder-item').innerText(), /Check the account page/);
      await closeAnyModal();
      let remDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'reminders.json'), 'utf8'));
      assert.equal(remDisk.length, 1);
      assert.equal(remDisk[0].host, '127.0.0.1');
      const timed = await page.evaluate(() => window.satrine.remindersSave({ text: 'Call the clinic', dueAt: Date.now() + 86400000 }));
      assert.equal(timed.ok, true, 'a timed reminder saves');
      assert.ok(timed.reminder.dueAt > Date.now(), 'the timed reminder keeps its date and time');
      // Opening the website again shows the reminder banner with the saved text.
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });
      await waitFor(async () => (await page.locator('#reminder-banner').isVisible()) === true, 'the reminder banner appears when the website opens', 10000, 150);
      const bannerText = await page.locator('#reminder-banner').innerText();
      assert.match(bannerText, /Check the account page/);
      assert.match(bannerText, /Reminder for 127\.0\.0\.1/);
      await page.click('#reminder-banner [data-reminder-action="snooze"]');
      await waitFor(async () => (await page.locator('#reminder-banner').isVisible()) === false, 'the snoozed reminder banner hides', 5000, 100);
      await navigate(`http://127.0.0.1:${port}/page?again=1`, { expect: '/page?again=1' });
      await sleep(700);
      assert.equal(await page.locator('#reminder-banner').isVisible(), false, 'a snoozed reminder stays quiet for an hour');
      await clickMenuItem('Website Reminders');
      await page.waitForSelector('#modal-root .reminder-item', { timeout: 8000 });
      assert.equal(await page.locator('#modal-root .reminder-item').count(), 2, 'both reminders are listed');
      const timedRow = page.locator('#modal-root .reminder-item', { hasText: 'Call the clinic' });
      assert.match(await timedRow.innerText(), /\d/, 'the timed reminder shows its date and time');
      const siteRow = page.locator('#modal-root .reminder-item', { hasText: 'Check the account page' });
      await siteRow.locator('[data-reminder-action="done"]').click();
      await waitFor(async () => /- Done/.test(await page.locator('#modal-root .reminder-item', { hasText: 'Check the account page' }).innerText()), 'a reminder can be marked as done');
      await page.locator('#modal-root .reminder-item', { hasText: 'Check the account page' }).locator('[data-reminder-action="remove"]').click();
      await waitFor(async () => (await page.locator('#modal-root .reminder-item').count()) === 1, 'a reminder can be deleted');
      remDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'reminders.json'), 'utf8'));
      assert.equal(remDisk.length, 1);
      assert.equal(remDisk[0].text, 'Call the clinic');
      await page.click('#modal-root [data-reminder-action="remove"]');
      await waitFor(async () => (await page.locator('#modal-root .reminder-item').count()) === 0, 'the last reminder is deleted');
      await closeAnyModal();
      assert.equal(JSON.parse(fs.readFileSync(path.join(USER_DATA, 'reminders.json'), 'utf8')).length, 0);

      // Permission Guardian: location is blocked by default and recorded as waiting for a choice.
      const geoCall = (script) => app.evaluate(async ({ webContents }, code) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL().includes('/page'); } catch (_) { return false; } });
        if (!wc) return null;
        return wc.executeJavaScript(code).catch(() => null);
      }, script);
      const geoPerm = () => geoCall("navigator.permissions.query({ name: 'geolocation' }).then((r) => r.state).catch(() => 'error')");
      const geoAsk = () => geoCall("(() => { try { navigator.geolocation.getCurrentPosition(() => {}, () => {}); return true; } catch (_) { return false; } })()");
      assert.notEqual(await geoPerm(), 'granted', 'location is not granted before the user allows it');
      await waitFor(async () => (await geoAsk()) === true, 'the local page can ask for its location');
      await waitFor(async () => {
        const ps = await page.evaluate(() => window.satrine.permissionsState());
        return Boolean(ps && ps.ok && ps.requests.some((r) => r.origin === '127.0.0.1' && r.key === 'geolocation'));
      }, 'the location request is recorded as waiting for a choice', 10000, 150);
      await waitFor(async () => /asked to use your Location/i.test(await page.locator('#toast').innerText()), 'a warning toast explains that the request was blocked', 8000, 150);
      assert.match(await page.locator('#toast').innerText(), /blocked it/);
      assert.equal(await geoPerm(), 'denied', 'the page is told that location is denied');
      await clickMenuItem('Permission Guardian');
      await page.waitForSelector('#modal-root .perm-row.pending', { timeout: 8000 });
      const pendingText = await page.locator('#modal-root .perm-row.pending').innerText();
      assert.match(pendingText, /127\.0\.0\.1/);
      assert.match(pendingText, /Asked to use your location/i);
      assert.match(await page.locator('#modal-root').innerText(), /Ask later/);
      await page.click('#modal-root .perm-row.pending [data-perm-set="allow"]');
      await waitFor(async () => /Location: Allowed/.test(await page.locator('#modal-root').innerText()), 'allowing the website moves it to the saved list');
      let permDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'permissions.json'), 'utf8'));
      assert.ok(permDisk.rules.some((r) => r.origin === '127.0.0.1' && r.key === 'geolocation' && r.state === 'allow'));
      assert.equal(permDisk.requests.length, 0, 'choosing Allow clears the waiting request');
      await waitFor(async () => (await geoPerm()) === 'granted', 'the allowed website now sees location as granted', 8000, 150);
      await page.click('#modal-root .perm-row [data-perm-set="block"]');
      await waitFor(async () => /Location: Blocked/.test(await page.locator('#modal-root').innerText()), 'Block instead saves a block rule');
      await waitFor(async () => (await geoPerm()) === 'denied', 'the blocked website sees location as denied again', 8000, 150);
      assert.equal(permDisk.rules.length, 1);
      assert.equal(permDisk.requests.length, 0, 'the pending request is cleared before any rule is saved');
      // Removing every choice asks first, then clears the saved rules.
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Remove every website permission choice/i); await dialog.accept(); });
      await page.click('#modal-root [data-action="permissions-clear"]');
      await waitFor(async () => /No website has a saved permission yet/.test(await page.locator('#modal-root').innerText()), 'removing all choices clears the list');
      permDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'permissions.json'), 'utf8'));
      assert.equal(permDisk.rules.length, 0);
      await closeAnyModal();
    });

    await step('Satrine Companion: Privacy Checkup and Check This Website explain data and risks', async () => {
      await closeAnyModal();
      await clickMenuItem('Privacy Checkup');
      await page.waitForSelector('#modal-root .privacy-grid', { timeout: 10000 });
      const privacyText = await page.locator('#modal-root').innerText();
      for (const topic of ['Saved passwords', 'Website permissions', 'Cookies and sign-ins', 'Browsing history', 'Trackers and protection', 'AI, voice and learning']) {
        assert.ok(privacyText.includes(topic), `Privacy Checkup explains ${topic}`);
      }
      assert.match(privacyText, /Your Satrine data folder/);
      assert.match(privacyText, /Passwords are never sent to AI/);
      assert.match(privacyText, /never sold or shared/);
      // Clearing history asks first. Cancelling keeps history as it was.
      const histBefore = (await getState()).history.length;
      assert.ok(histBefore > 0, 'history has visits before the cleanup test');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Clear all browsing history/i); await dialog.dismiss(); });
      await page.click('#modal-root [data-action="privacy-clean-history"]');
      await sleep(400);
      assert.equal((await getState()).history.length, histBefore, 'cancelling the question keeps history');
      // Clearing cookies also asks first. Cancelling keeps the cookies.
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Clear cookies and site data/i); await dialog.dismiss(); });
      await page.click('#modal-root [data-action="privacy-clean-cookies"]');
      await sleep(400);
      assert.equal(await page.locator('#modal-root .privacy-grid').count(), 1, 'the privacy checkup stays open after cancelling');
      // Tracker blocking can be switched from the checkup and back.
      const trackersBefore = (await getState()).settings.blockTrackers;
      await page.click('#modal-root [data-action="privacy-toggle-trackers"]');
      await waitFor(async () => (await getState()).settings.blockTrackers === !trackersBefore, 'tracker blocking toggles from Privacy Checkup');
      await page.waitForSelector('#modal-root [data-action="privacy-toggle-trackers"]', { timeout: 10000 });
      await page.click('#modal-root [data-action="privacy-toggle-trackers"]');
      await waitFor(async () => (await getState()).settings.blockTrackers === trackersBefore, 'tracker blocking toggles back');
      await closeAnyModal();

      // Check This Website shows a plain report for the page open now, using local checks only.
      await navigate(`http://127.0.0.1:${port}/login`, { expect: '/login' });
      await clickMenuItem('Check This Website');
      await page.waitForSelector('#modal-root .site-report-head', { timeout: 10000 });
      const reportText = await page.locator('#modal-root').innerText();
      assert.match(reportText, /This is a page on this computer/);
      assert.match(reportText, /Local test pages are not on the Internet/);
      assert.ok((await page.locator('#modal-root .site-finding').count()) >= 1, 'the report lists its findings');
      assert.match(reportText, /does not guarantee|never guarantees/i, 'the report never promises that a site is safe');
      assert.match(reportText, /Local checks only; nothing is sent to an AI service/);
      await page.click('#modal-root [data-action="site-check-again"]');
      await page.waitForSelector('#modal-root .site-report-head', { timeout: 10000 });
      await closeAnyModal();
    });

    await step('Satrine Companion: Read This Page to Me, Translate This Page, Learn As You Browse and Family & Friends work', async () => {
      await closeAnyModal();
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });

      // Read This Page to Me uses the computer voice. A test voice stands in for the OS voice so pause, resume, stop and speed can be checked.
      await page.evaluate(() => {
        window.__spoken = [];
        window.__synthPaused = 0;
        window.__synthResumed = 0;
        window.__synthCancelled = 0;
        window.__lastUtter = null;
        class FakeUtterance {
          constructor(text) { this.text = text; this.rate = 1; this.voice = null; this.lang = ''; this.onend = null; this.onerror = null; }
        }
        window.SpeechSynthesisUtterance = FakeUtterance;
        const voices = [{ name: 'Test Voice', voiceURI: 'test-voice', lang: 'en-US', default: true }];
        const fake = {
          speaking: false,
          paused: false,
          getVoices() { return voices; },
          speak(u) { window.__spoken.push({ text: u.text, rate: u.rate, voice: u.voice ? (u.voice.voiceURI || u.voice.name) : '' }); window.__lastUtter = u; this.speaking = true; },
          pause() { window.__synthPaused += 1; this.paused = true; },
          resume() { window.__synthResumed += 1; this.paused = false; },
          cancel() { window.__synthCancelled += 1; this.speaking = false; },
        };
        window.__finishUtter = () => { const u = window.__lastUtter; if (u && typeof u.onend === 'function') u.onend(); };
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fake });
      });
      await clickMenuItem('Read This Page to Me');
      await page.waitForSelector('#modal-root .read-now', { timeout: 10000 });
      const readText = await page.locator('#modal-root').innerText();
      assert.match(readText, /Satrine Test Page/);
      assert.match(readText, /Passwords, typing boxes and hidden text are never read/);
      assert.equal(await page.inputValue('#read-voice'), 'test-voice', 'the computer voice list is offered');
      assert.equal(await page.inputValue('#read-rate'), '1', 'the saved normal speed is shown');
      await page.click('#modal-root [data-action="read-start"]');
      await waitFor(async () => (await page.evaluate(() => window.__spoken.length)) === 1, 'reading starts with the first part');
      const firstSpoken = await page.evaluate(() => window.__spoken[0]);
      assert.match(firstSpoken.text, /Satrine Test Page/);
      assert.equal(firstSpoken.rate, 1);
      const status1 = await page.locator('#modal-root .read-progress').innerText();
      const totalMatch = /Reading part 1 of (\d+)/.exec(status1);
      assert.ok(totalMatch, `progress shows the part number, got: ${status1}`);
      const total = Number(totalMatch[1]);
      assert.ok(total >= 1 && total <= 30);
      await page.click('#modal-root [data-action="read-pause"]');
      await waitFor(async () => (await page.evaluate(() => window.__synthPaused)) === 1, 'Pause pauses the voice');
      assert.match(await page.locator('#modal-root .read-progress').innerText(), new RegExp(`Paused at part 1 of ${total}`));
      await page.click('#modal-root [data-action="read-start"]');
      await waitFor(async () => (await page.evaluate(() => window.__synthResumed)) === 1, 'Resume continues the voice');
      assert.match(await page.locator('#modal-root .read-progress').innerText(), new RegExp(`Reading part 1 of ${total}`));
      for (let part = 1; part < total; part += 1) {
        await page.evaluate(() => window.__finishUtter());
        await waitFor(async () => (await page.evaluate(() => window.__spoken.length)) === part + 1, `reading moves to part ${part + 1}`);
      }
      await page.evaluate(() => window.__finishUtter());
      await waitFor(async () => /Finished reading this page/.test(await page.locator('#modal-root .read-progress').innerText()), 'reading finishes the page', 8000, 100);
      const spokenAll = await page.evaluate(() => window.__spoken.map((s) => s.text).join(' '));
      assert.match(spokenAll, /Saturn is a gas giant/);
      assert.match(spokenAll, /ice and rock/);
      assert.equal(await page.evaluate(() => document.querySelector('#modal-root .read-bar span').style.width), '100%');
      await page.selectOption('#read-rate', '1.5');
      await waitFor(async () => (await getState()).settings.ttsRate === 1.5, 'the reading speed is saved');
      await page.click('#modal-root [data-action="read-start"]');
      await waitFor(async () => (await page.evaluate(() => window.__spoken.length)) === total + 1, 'Read again starts from the first part');
      const fast = await page.evaluate(() => window.__spoken[window.__spoken.length - 1]);
      assert.equal(fast.rate, 1.5, 'the chosen speed is used');
      assert.equal(fast.voice, 'test-voice', 'the chosen voice is used');
      await waitFor(async () => (await getState()).settings.ttsVoice === 'test-voice', 'the chosen voice is saved');
      const cancelledBefore = await page.evaluate(() => window.__synthCancelled);
      await page.click('#modal-root [data-action="read-stop"]');
      await waitFor(async () => /Ready to read/.test(await page.locator('#modal-root .read-progress').innerText()), 'Stop returns to the ready state');
      assert.ok((await page.evaluate(() => window.__synthCancelled)) > cancelledBefore, 'Stop cancels speech');
      await closeAnyModal();
      await page.evaluate(() => window.satrine.setSetting('ttsRate', 1));

      // Translate This Page shows the page text first, asks before sending anything and never changes the tab.
      await clickMenuItem('Translate This Page...');
      await page.waitForSelector('#modal-root .translate-output', { timeout: 10000 });
      assert.match(await page.locator('#modal-root .translate-output').innerText(), /Saturn is a gas giant/);
      assert.equal(await page.inputValue('#translate-lang'), 'es', 'Spanish is the starting target language');
      await page.selectOption('#translate-lang', 'fr');
      await waitFor(async () => /Translate into French/.test(await page.locator('#modal-root [data-action="translate-start"]').innerText()), 'the target language is shown on the button');
      assert.equal(await page.locator('#modal-root .scam-ai-confirm').count(), 0, 'nothing is sent before the user asks');
      await page.click('#modal-root [data-action="translate-start"]');
      await page.waitForSelector('#modal-root .scam-ai-confirm', { timeout: 5000 });
      const confirmText = await page.locator('#modal-root .scam-ai-confirm').innerText();
      assert.match(confirmText, /Send this page's text to Satrine AI\?/);
      assert.match(confirmText, /will leave this computer and go to a free third-party AI service/);
      assert.match(confirmText, /The website in the tab is not changed/);
      await page.click('#modal-root [data-action="translate-cancel"]');
      await waitFor(async () => (await page.locator('#modal-root .scam-ai-confirm').count()) === 0, 'Cancel closes the send question without sending');
      await page.evaluate(() => window.satrine.setSetting('aiEnabled', false));
      await page.click('#modal-root [data-action="translate-start"]');
      await page.waitForSelector('#modal-root .scam-ai-confirm', { timeout: 5000 });
      await page.click('#modal-root [data-action="translate-confirm"]');
      await waitFor(async () => /AI assistance is turned off/i.test(await page.locator('#modal-root .form-error').innerText()), 'translation explains that AI is turned off', 8000, 150);
      assert.match(await page.locator('#modal-root .translate-output').innerText(), /Saturn is a gas giant/, 'the original page text is still shown');
      assert.equal(await page.locator('#modal-root [data-action="translate-toggle-original"]').count(), 0, 'no translation is shown when AI is off');
      await page.evaluate(() => window.satrine.setSetting('aiEnabled', true));
      await page.waitForSelector('#modal-root [data-action="translate-start"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="translate-start"]');
      await page.waitForSelector('#modal-root .scam-ai-confirm', { timeout: 5000 });
      await page.click('#modal-root [data-action="translate-confirm"]');
      let aiOutcome = '';
      await waitFor(async () => {
        const text = await page.locator('#modal-root').innerText();
        if (/Translated text \(French\)/i.test(text)) { aiOutcome = 'ok'; return true; }
        if (!/Translating\.\.\./.test(text) && /Translation needs Satrine AI|Translation is not available|All free AI|could not answer|rate/i.test(text)) { aiOutcome = 'failed'; return true; }
        return false;
      }, 'translation finishes', 100000, 400);
      assert.equal(aiOutcome, 'ok', `translation should succeed through Satrine AI, got: ${(await page.locator('#modal-root').innerText()).slice(0, 400)}`);
      const translatedText = await page.locator('#modal-root').innerText();
      assert.match(translatedText, /Translated by /);
      assert.match(translatedText, /The website in the tab is not changed/);
      await page.click('#modal-root [data-action="translate-toggle-original"]');
      await waitFor(async () => /Original page text/i.test(await page.locator('#modal-root').innerText()) && /Saturn is a gas giant/.test(await page.locator('#modal-root .translate-output').innerText()), 'Show original page brings back the page text');
      await page.click('#modal-root [data-action="translate-toggle-original"]');
      await waitFor(async () => /Translated text \(French\)/i.test(await page.locator('#modal-root').innerText()), 'Show translation returns to the translated text');
      await closeAnyModal();

      // Learn As You Browse: open a lesson, mark it done, try it, and turn lessons off and on again.
      await clickMenuItem('Learn As You Browse');
      await page.waitForSelector('#modal-root .lesson-card', { timeout: 8000 });
      assert.ok((await page.locator('#modal-root .lesson-card').count()) >= 7, 'all lessons are listed');
      assert.match(await page.locator('#modal-root').innerText(), /Nothing is graded/);
      await page.click('#modal-root .lesson-card .lesson-head');
      await page.waitForSelector('#modal-root .lesson-body ol li', { timeout: 5000 });
      assert.ok((await page.locator('#modal-root .lesson-body ol li').count()) >= 3, 'the open lesson shows its steps');
      await page.click('#modal-root [data-lesson-done]');
      await waitFor(async () => (await getState()).settings.learnedLessons.includes('tabs'), 'lesson progress is saved');
      await waitFor(async () => (await page.locator('#modal-root .lesson-card.done').count()) === 1, 'the finished lesson is marked as done');
      const tabsBeforeLesson = (await getState()).tabs.length;
      await page.click('#modal-root [data-lesson-try]');
      await waitFor(async () => (await getState()).tabs.length === tabsBeforeLesson + 1, 'Try it runs the real browser action for the lesson', 8000, 150);
      await waitForActive((st, tab) => tab.newTab === true, 'the lesson opened a new tab with the real New Tab button action');
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-learnEnabled', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-learnEnabled');
      await waitFor(async () => (await getState()).settings.learnEnabled === false, 'lessons can be turned off in Settings');
      await closeAnyModal();
      await clickMenuItem('Learn As You Browse');
      await page.waitForSelector('#modal-root .lesson-list, #modal-root .vault-warning', { timeout: 8000 });
      assert.match(await page.locator('#modal-root').innerText(), /Lessons are turned off/);
      await page.click('#modal-root [data-action="learn-enable"]');
      await waitFor(async () => (await getState()).settings.learnEnabled === true, 'Turn lessons back on enables them again');
      await page.waitForSelector('#modal-root .lesson-card.done', { timeout: 8000 });
      assert.equal(await page.locator('#modal-root .lesson-card.done').count(), 1, 'lesson progress is kept');
      await closeAnyModal();
      await page.evaluate(() => window.satrine.setSetting('learnedLessons', []));

      // Family & Friends: official starting shortcuts, add, refuse unsafe links, remove with a question, restore.
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });
      await clickMenuItem('Family & Friends');
      await page.waitForSelector('#modal-root .family-tile', { timeout: 8000 });
      assert.equal(await page.locator('#modal-root .family-tile').count(), 10, 'ten official starting shortcuts are shown');
      const familyText = await page.locator('#modal-root').innerText();
      for (const kind of ['Email', 'Video call', 'Messages']) assert.ok(familyText.includes(kind), `Family & Friends groups ${kind}`);
      assert.match(familyText, /Satrine does not connect to your calling or email accounts directly/);
      assert.match(familyText, /It does not make calls or send email by itself/);
      await page.fill('#family-name', 'My Library');
      await page.fill('#family-url', 'library.example.com');
      await page.selectOption('#family-kind', 'Other');
      await page.click('#modal-root [data-action="family-add"]');
      await waitFor(async () => (await page.locator('#modal-root .family-tile').count()) === 11, 'a new shortcut appears');
      let links = (await getState()).settings.familyLinks;
      assert.equal(links.length, 11);
      assert.equal(links[10].name, 'My Library');
      assert.equal(links[10].url, 'https://library.example.com/', 'an address without https:// gets a safe https:// address');
      assert.equal(links[10].kind, 'Other');
      await page.fill('#family-name', 'Bad link');
      await page.fill('#family-url', 'javascript:alert(1)');
      await page.click('#modal-root [data-action="family-add"]');
      await waitFor(async () => /Type a website address such as https:\/\/example\.com/.test(await page.locator('#modal-root .form-error').innerText()), 'the shortcut form refuses unsafe addresses');
      assert.equal((await getState()).settings.familyLinks.length, 11, 'unsafe addresses are never saved');
      await page.fill('#family-name', '');
      await page.fill('#family-url', '');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Remove the shortcut for My Library/); await dialog.accept(); });
      await page.locator('#modal-root .family-tile-wrap', { hasText: 'My Library' }).locator('[data-family-remove]').click();
      await waitFor(async () => (await page.locator('#modal-root .family-tile').count()) === 10, 'the shortcut is removed after confirming');
      await page.click('#modal-root [data-action="family-restore"]');
      await waitFor(async () => {
        const restored = (await getState()).settings.familyLinks;
        return restored.length === 10 && restored.every((l) => l.url.startsWith('https://'));
      }, 'the starting shortcuts are restored with official https addresses');
      assert.equal(await page.locator('#modal-root .family-tile').count(), 10);
      assert.equal(await page.locator('#modal-root .form-error').count(), 0, 'the old error message is cleared after a successful change');
      await closeAnyModal();
    });

    await step('Satrine Companion: Warm theme, Big Button Mode, Quiet Browsing Mode and Accidental click protection work', async () => {
      await closeAnyModal();
      const themeBefore = (await getState()).settings.theme;
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root [data-action="open-themes"]', { timeout: 8000 });
      await page.click('#modal-root [data-action="open-themes"]');
      await page.waitForSelector('#modal-root .theme-card[data-theme-pick="warm"]', { timeout: 8000 });
      assert.match(await page.locator('#modal-root').innerText(), /Warm Amber/);
      await page.click('#modal-root .theme-card[data-theme-pick="warm"]');
      await waitFor(async () => (await getState()).settings.theme === 'warm', 'the Warm Amber theme is selected');
      await waitFor(async () => (await page.evaluate(() => getComputedStyle(document.getElementById('titlebar')).backgroundColor)) === 'rgb(29, 21, 16)', 'the window uses the warm surface colors');
      await waitFor(async () => (await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--amber').trim())) === '#ffb86b', 'the warm accent is amber');
      await waitFor(async () => (await page.locator('#modal-root .theme-card[data-theme-pick="warm"]').getAttribute('class')) === 'theme-card active', 'the warm card is marked as active');
      await closeAnyModal();
      await page.evaluate((theme) => window.satrine.setSetting('theme', theme), themeBefore);
      await waitFor(async () => (await getState()).settings.theme === themeBefore, 'the earlier theme is restored after the check');

      // Big Button Mode makes controls bigger and keeps every feature working.
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-bigButtons', { state: 'attached', timeout: 8000 });
      const rowBefore = await page.evaluate(() => document.querySelector('#modal-root .setting-row').getBoundingClientRect().height);
      const iconBefore = await page.evaluate(() => document.querySelector('#toolbar .icon-btn:not([hidden])').getBoundingClientRect().width);
      await toggleSwitch('setting-bigButtons');
      await waitFor(async () => (await getState()).settings.bigButtons === true, 'Big Button Mode turns on');
      assert.equal(await page.evaluate(() => document.body.classList.contains('big-buttons')), true, 'Big Button Mode adds its class to the window');
      await waitFor(async () => (await page.evaluate(() => document.querySelector('#modal-root .setting-row').getBoundingClientRect().height)) > rowBefore, 'setting rows get taller in Big Button Mode', 5000, 100);
      const iconAfter = await page.evaluate(() => document.querySelector('#toolbar .icon-btn:not([hidden])').getBoundingClientRect().width);
      assert.ok(iconAfter >= 44, `toolbar buttons are large enough to click easily (${iconAfter}px)`);
      assert.ok(iconAfter > iconBefore || iconBefore >= 44, 'toolbar buttons grew, or were already large in Easy Mode');
      await closeAnyModal();
      await clickMenuItem('My Notes');
      await page.waitForSelector('#modal-root #note-title', { timeout: 8000 });
      await closeAnyModal();
      const aiHeight = await page.evaluate(() => document.getElementById('ai-button').getBoundingClientRect().height);
      assert.ok(aiHeight >= 44, `the Satrine AI button is easier to click (${aiHeight}px)`);
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-bigButtons', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-bigButtons');
      await waitFor(async () => (await getState()).settings.bigButtons === false, 'Big Button Mode turns off again');
      await closeAnyModal();

      // Quiet Browsing Mode hides small success messages and keeps security warnings.
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-quietMode', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-quietMode');
      await waitFor(async () => (await getState()).settings.quietMode === true, 'Quiet Browsing Mode turns on');
      assert.equal(await page.evaluate(() => document.body.classList.contains('quiet-mode')), true, 'Quiet Browsing Mode adds its class to the window');
      await closeAnyModal();
      await waitFor(async () => !(await page.evaluate(() => document.getElementById('toast').classList.contains('show'))), 'earlier messages have faded before the quiet check', 8000, 150);
      // Compare the exact page URL. Other bookmarks contain '/page' in their query string,
      // so a substring check would stay true after this toggle and could never detect the change.
      const hadBookmark = (await getState()).bookmarks.some((b) => b.url === pageUrl);
      await page.click('#star-button');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === pageUrl) !== hadBookmark, 'the bookmark button still works in Quiet Browsing Mode');
      await sleep(250);
      assert.equal(await page.evaluate(() => document.getElementById('toast').classList.contains('show')), false, 'small success messages stay hidden in Quiet Browsing Mode');
      await page.click('#star-button');
      await waitFor(async () => (await getState()).bookmarks.some((b) => b.url === pageUrl) === hadBookmark, 'the bookmark change is undone again');
      const quietGeoCall = (script) => app.evaluate(async ({ webContents }, code) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL().includes('/page'); } catch (_) { return false; } });
        if (!wc) return null;
        return wc.executeJavaScript(code).catch(() => null);
      }, script);
      await page.evaluate(() => window.satrine.permissionsClear());
      // Location was already requested earlier in this run, and Satrine repeats the same warning only once a minute.
      // A notification request is a new permission, so its warning always appears.
      await waitFor(async () => (await quietGeoCall("(() => { try { Notification.requestPermission(); return true; } catch (_) { return false; } })()")) === true, 'the page can ask for another permission');
      await waitFor(async () => /asked to use your Notifications/i.test(await page.locator('#toast').innerText()), 'security warnings still appear in Quiet Browsing Mode', 10000, 150);
      assert.match(await page.locator('#toast').innerText(), /blocked it/);
      assert.equal(await page.evaluate(() => document.getElementById('toast').classList.contains('show')), true, 'the security warning is visible');
      await page.evaluate(() => window.satrine.permissionsClear());
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-quietMode', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-quietMode');
      await waitFor(async () => (await getState()).settings.quietMode === false, 'Quiet Browsing Mode turns off again');
      await closeAnyModal();

      // Accidental click protection asks before deleting a favorite, and Undo brings it back.
      assert.equal((await getState()).settings.confirmActions, true, 'Accidental click protection is on by default');
      await clickMenuItem('Show Bookmarks');
      await page.waitForSelector('#modal-root [data-remove-bookmark]', { timeout: 8000 });
      const bmAll = (await getState()).bookmarks.length;
      assert.ok(bmAll >= 1, 'there is a favorite to check');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Remove the favorite/); assert.match(dialog.message(), /You can undo this/); await dialog.dismiss(); });
      await page.locator('#modal-root [data-remove-bookmark]').first().click();
      await sleep(400);
      assert.equal((await getState()).bookmarks.length, bmAll, 'cancelling the question keeps the favorite');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /Remove the favorite/); await dialog.accept(); });
      await page.locator('#modal-root [data-remove-bookmark]').first().click();
      await waitFor(async () => (await getState()).bookmarks.length === bmAll - 1, 'the favorite is removed after confirming');
      await page.waitForSelector('#toast .toast-action', { timeout: 5000 });
      await page.evaluate(() => document.querySelector('#toast .toast-action').click());
      await waitFor(async () => (await getState()).bookmarks.length === bmAll, 'Undo restores the removed favorite');
      await closeAnyModal();
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-confirmActions', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-confirmActions');
      await waitFor(async () => (await getState()).settings.confirmActions === false, 'Accidental click protection can be turned off');
      await closeAnyModal();
      await clickMenuItem('Show Bookmarks');
      await page.waitForSelector('#modal-root [data-remove-bookmark]', { timeout: 8000 });
      await page.locator('#modal-root [data-remove-bookmark]').first().click();
      await waitFor(async () => (await getState()).bookmarks.length === bmAll - 1, 'with protection off the favorite is removed without a question');
      await page.waitForSelector('#toast .toast-action', { timeout: 5000 });
      await page.evaluate(() => document.querySelector('#toast .toast-action').click());
      await waitFor(async () => (await getState()).bookmarks.length === bmAll, 'Undo restores the favorite again');
      await closeAnyModal();
      await clickMenuItem('Settings');
      await page.waitForSelector('#setting-confirmActions', { state: 'attached', timeout: 8000 });
      await toggleSwitch('setting-confirmActions');
      await waitFor(async () => (await getState()).settings.confirmActions === true, 'Accidental click protection is turned back on');
      await closeAnyModal();
    });

    await step('Settings search, categories and signed updates work', async () => {
      await navigate(`http://127.0.0.1:${port}/page`, { expect: '/page' });
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #settings-search', { timeout: 8000 });
      const visibleSections = () => page.locator('#modal-root .settings-section:visible').count();
      assert.ok((await visibleSections()) >= 10, 'all settings sections are shown before filtering');

      // The category buttons cover every area of the settings center.
      const catIds = await page.locator('#modal-root [data-settings-cat]').evaluateAll((els) => els.map((el) => el.dataset.settingsCat));
      for (const id of ['all', 'general', 'appearance', 'easy', 'accessibility', 'privacy', 'search', 'ai', 'bookmarks', 'downloads', 'passwords', 'extensions', 'notifications', 'startup', 'updates', 'about']) {
        assert.ok(catIds.includes(id), `settings category ${id} exists`);
      }
      const engineOptions = await page.locator('#setting-searchEngine option').evaluateAll((opts) => opts.map((o) => o.value));
      assert.ok(engineOptions.includes('yahoo') && engineOptions.includes('google') && engineOptions.includes('bing') && engineOptions.includes('duckduckgo'), 'search engine list includes Google, Bing, DuckDuckGo and Yahoo');

      // Search filters rows as you type, keeps matching rows, and hides everything else.
      await page.fill('#settings-search', 'yahoo');
      assert.ok(await page.locator('#modal-root .setting-row:visible', { hasText: 'Search engine' }).count() >= 1, 'searching yahoo keeps the Search engine row');
      assert.equal(await page.locator('#setting-homepage').isVisible(), false, 'rows that do not match are hidden');
      assert.ok((await visibleSections()) <= 2, 'only matching sections stay visible');
      await page.fill('#settings-search', 'zzz-nothing-matches');
      await page.waitForSelector('#settings-search-empty:not([hidden])', { timeout: 3000 });
      assert.equal(await page.locator('#modal-root .setting-row:visible').count(), 0, 'no rows show when nothing matches');
      await page.click('#modal-root [data-action="clear-settings-search"]');
      assert.equal(await page.inputValue('#settings-search'), '', 'Clear empties the search box');
      assert.equal(await page.locator('#setting-homepage').isVisible(), true, 'clearing the search shows every row again');

      // Category buttons narrow the list to one area.
      await page.click('#modal-root [data-settings-cat="passwords"]');
      assert.equal(await page.locator('#setting-savePasswords').count(), 1, 'Passwords category keeps the save-passwords switch in the page');
      assert.equal(await page.locator('#modal-root .setting-row:visible', { hasText: 'Offer to save passwords' }).count(), 1, 'Passwords category shows the password rows');
      assert.equal(await page.locator('#setting-searchEngine').isVisible(), false, 'other categories are hidden');
      assert.equal(await page.locator('#modal-root .settings-section:visible').count(), 1, 'only the Passwords section is visible');
      await page.click('#modal-root [data-settings-cat="updates"]');
      assert.equal(await page.locator('#update-current').isVisible(), true, 'Updates category shows the update panel');
      assert.equal(await page.locator('#setting-searchEngine').isVisible(), false, 'other categories stay hidden');
      assert.match(await page.locator('#update-current').innerText(), /Satrine \d+\.\d+\.\d+/, 'the current version is shown');
      // The automatic check ran at startup (SATRINE_UPDATE_AUTOCHECK_MS) and found the signed 9.9.8 feed.
      await waitFor(async () => (await getState()).updates.status === 'available' && (await getState()).updates.latestVersion === '9.9.8', 'the automatic startup check finds the signed newer version', 10000, 150);
      assert.ok((await getState()).updates.checkedAt > 0, 'the update check ran without clicking Check for updates');
      assert.equal(await page.locator('#update-latest').innerText(), '9.9.8', 'the version from the automatic check is shown in Settings');
      assert.equal(await page.locator('#setting-autoUpdateCheck').isChecked(), true, 'Check for updates automatically is on by default');
      assert.match(await page.locator('#update-message').innerText(), /ready to download/i, 'Settings shows the automatic check result too');
      // The update bar prompts the user with an Update Satrine button, without any click.
      await page.waitForSelector('#update-banner:not([hidden]) [data-action="update-now"]', { timeout: 8000 });
      assert.match(await page.locator('#update-banner').innerText(), /Satrine 9\.9\.8 is ready/, 'the update bar says the new version is ready');
      assert.equal(await page.locator('#update-banner [data-action="update-now"]').innerText(), 'Update Satrine', 'the update bar has an Update Satrine button');
      assert.match(await page.locator('#update-banner').innerText(), /What is new: Test update/, 'the update bar shows the signed release notes');
      // Later hides the bar for this version until a newer version is offered.
      await page.click('#update-banner [data-action="dismiss-update-banner"]');
      await waitFor(async () => await page.locator('#update-banner').isHidden(), 'Later hides the update bar for this version', 4000, 100);
      await page.click('#modal-root [data-settings-cat="all"]');

      // An unsigned update list is refused and never offered for download.
      updateFeedBody = JSON.stringify({ version: '9.9.9', url: updateInstallerUrl, sha256: goodSha, size: goodBody.length, notes: 'Test update', signature: '' });
      await page.click('#modal-root [data-action="update-check"]');
      await waitFor(async () => /not signed/i.test(await page.locator('#update-message').innerText()) && (await getState()).updates.status === 'error', 'an unsigned update list is refused', 8000, 150);
      assert.equal(await page.locator('#modal-root [data-action="update-download"]').count(), 0, 'a refused update cannot be downloaded');
      assert.equal(await page.locator('#update-latest').innerText(), 'Not checked yet', 'a refused list does not show its version');
      assert.equal(await page.locator('#update-banner').isHidden(), true, 'a refused list does not show the update bar');

      // A list changed after signing fails the signature check.
      updateFeedBody = signFeed({ version: '9.9.9', url: updateInstallerUrl, sha256: goodSha, size: goodBody.length, notes: 'Test update', publishedAt: '2026-12-21T00:00:00.000Z' }).replace('"9.9.9"', '"9.9.8"');
      await page.click('#modal-root [data-action="update-check"]');
      await waitFor(async () => /signature is not valid/i.test(await page.locator('#update-message').innerText()), 'a changed update list fails its signature check', 8000, 150);
      assert.equal(await page.locator('#update-latest').innerText(), 'Not checked yet', 'a refused list does not show its version');

      // A correctly signed list offers the new version for download.
      updateFeedBody = signFeed({ version: '9.9.9', url: updateInstallerUrl, sha256: goodSha, size: goodBody.length, notes: 'Test update', publishedAt: '2026-12-21T00:00:00.000Z' });
      await page.click('#modal-root [data-action="update-check"]');
      await waitFor(async () => (await getState()).updates.status === 'available' && (await page.locator('#update-latest').innerText()) === '9.9.9', 'a signed update is offered with its version', 8000, 150);
      assert.match(await page.locator('#update-message').innerText(), /ready to download/i);
      assert.match(await page.locator('#update-row').innerText(), /Test update/, 'release notes from the signed list are shown');
      assert.equal(await page.locator('#modal-root [data-action="update-install"]').count(), 0, 'Install is not offered before the download is verified');
      // A newer version than the one put off with Later shows the update bar again.
      await page.waitForSelector('#update-banner:not([hidden]) [data-action="update-now"]', { timeout: 5000 });
      assert.match(await page.locator('#update-banner').innerText(), /Satrine 9\.9\.9 is ready/, 'the update bar appears for the new version after Later');

      // The Update Satrine button downloads the installer. Bytes that do not match the signed
      // fingerprint (same size, different content) are deleted and refused; the bar shows the
      // error and a Try update again button.
      updateInstallerBody = Buffer.from('!'.repeat(goodBody.length));
      await page.click('#update-banner [data-action="update-now"]');
      await waitFor(async () => (await getState()).updates.status === 'error' && /security check/i.test(await page.locator('#update-message').innerText()), 'a download with the wrong fingerprint is refused', 15000, 150);
      const userDataDir = await app.evaluate(({ app }) => app.getPath('userData'));
      assert.equal(fs.existsSync(path.join(userDataDir, 'updates', 'Install-Satrine-9.9.9.exe')), false, 'the rejected installer is not kept');
      assert.equal(await page.locator('#modal-root [data-action="update-install"]').count(), 0, 'the rejected installer cannot be installed');
      assert.equal(await page.locator('#modal-root [data-action="update-download"]').innerText(), 'Try download again', 'the user can retry the download');
      await waitFor(async () => /security check/i.test(await page.locator('#update-banner').innerText()) && (await page.locator('#update-banner [data-action="update-now"]').innerText()) === 'Try update again', 'the update bar shows the download error and a retry button', 5000, 100);

      // With the signed bytes, the Settings Download update button downloads and verifies the
      // installer and progress reaches 100%. In a packaged install, Settings then offers Install
      // and the update bar shows Install update. In portable mode the app cannot replace itself in
      // place, so it offers no Install button and says to run the downloaded installer by hand. In
      // a development run, Settings offers Install; clicking Update Satrine in the bar tries the
      // install step, which is refused because this is not an installed copy, and the bar says so
      // and keeps a Try install again button.
      updateInstallerBody = goodBody;
      await page.click('#modal-root [data-action="update-download"]');
      await waitFor(async () => (await getState()).updates.status === 'downloaded' && (await getState()).updates.verified === true, 'the signed update downloads and passes its check', 15000, 150);
      const savedInstaller = path.join(userDataDir, 'updates', 'Install-Satrine-9.9.9.exe');
      assert.equal(fs.existsSync(savedInstaller), true, 'the verified installer is saved in the Satrine updates folder');
      assert.equal(updater.sha256File(savedInstaller), goodSha, 'the saved installer matches the signed SHA-256');
      assert.equal((await getState()).updates.progress, 100, 'download progress reaches 100%');
      assert.match(await page.locator('#update-message').innerText(), /passed its security check/i);
      const downloadToast = await waitFor(async () => {
        const text = await page.locator('#toast').innerText();
        return /Update downloaded and checked\./.test(text) ? text : null;
      }, 'the download result toast appears', 5000, 100);
      assert.match(downloadToast, /^Update downloaded and checked\. /, 'the toast reports the checked download');
      if (E2E_PORTABLE) {
        assert.match(downloadToast, /Automatic install is not available in portable mode\. Open the updates folder to find the downloaded file\.$/, 'the portable download toast explains that the file is in the updates folder');
        assert.equal(/You can install it now/.test(downloadToast), false, 'the portable download toast does not offer an in-place install');
        assert.equal(await page.locator('#modal-root [data-action="update-install"]').count(), 0, 'portable mode offers no in-place Install button');
        assert.equal(await page.locator('#modal-root [data-action="update-open-folder"]').count(), 1, 'portable mode offers an Open updates folder button in Settings');
        assert.match(await page.locator('#update-message').innerText(), /Automatic install is not available in portable mode: open the Satrine updates folder and use Install-Satrine-9\.9\.9\.exe to replace this portable copy/, 'Settings explains how to use the downloaded file in portable mode');
        await waitFor(async () => /passed its security check/i.test(await page.locator('#update-banner').innerText()) && /Automatic install is not available in portable mode; open the Satrine updates folder and use Install-Satrine-9\.9\.9\.exe to replace this portable copy/.test(await page.locator('#update-banner').innerText()), 'the update bar explains how to use the verified update in portable mode', 8000, 100);
        assert.equal(await page.locator('#update-banner [data-action="update-open-folder"]').count(), 1, 'the portable update bar offers Open updates folder');
        assert.equal(await page.locator('#update-banner [data-action="update-now"]').count(), 0, 'the portable update bar offers no Install update button');
        assert.equal((await getState()).updates.installSupported, false, 'the portable build reports that in-place install is not supported');
      } else {
        assert.equal(downloadToast, 'Update downloaded and checked. You can install it now.', 'the installed and development builds offer the install step in the toast');
        assert.equal(await page.locator('#modal-root [data-action="update-install"]').count(), 1, 'Install is offered only after the security check passes');
        await waitFor(async () => /passed its security check/i.test(await page.locator('#update-banner').innerText()) && (await page.locator('#update-banner [data-action="update-now"]').count()) === 1, 'the update bar shows the verified update with an install button', 8000, 100);
        if (E2E_EXE) {
          assert.equal(await page.locator('#update-banner [data-action="update-now"]').innerText(), 'Install update', 'the packaged app offers Install update in the bar');
          assert.match(await page.locator('#update-banner').innerText(), /Click Install update to close Satrine and open Satrine Setup/, 'the bar explains the install step');
          assert.equal((await getState()).updates.canInstall, true, 'the verified update can be installed');
        } else {
          await page.click('#update-banner [data-action="update-now"]');
          await waitFor(async () => /only be installed from the installed version/i.test(await page.locator('#update-banner').innerText()), 'Update Satrine tries the install step and reports the development-only limit', 8000, 100);
          assert.equal(await page.locator('#update-banner [data-action="update-now"]').innerText(), 'Try install again', 'the update bar keeps an install button after the install step');
        }
      }

      // A feed that offers the version already installed reports that Satrine is up to date.
      const installedVersion = (await getState()).info.appVersion;
      updateFeedBody = signFeed({ version: installedVersion, url: updateInstallerUrl, sha256: goodSha, size: goodBody.length, notes: '', publishedAt: '2026-12-21T00:00:00.000Z' });
      await page.click('#modal-root [data-action="update-check"]');
      await waitFor(async () => (await getState()).updates.status === 'uptodate' && /newest version/i.test(await page.locator('#update-message').innerText()), 'the same version reports Satrine is up to date', 8000, 150);
      await waitFor(async () => await page.locator('#update-banner').isHidden(), 'the update bar hides when Satrine is up to date', 4000, 100);

      // The automatic update check switch saves its value; turning it back on checks again soon.
      await page.click('#modal-root [data-settings-cat="updates"]');
      await toggleSwitch('setting-autoUpdateCheck');
      await waitFor(async () => (await getState()).settings.autoUpdateCheck === false, 'Check for updates automatically can be turned off', 5000, 100);
      await toggleSwitch('setting-autoUpdateCheck');
      await waitFor(async () => (await getState()).settings.autoUpdateCheck === true, 'Check for updates automatically can be turned back on', 5000, 100);
      await waitFor(async () => (await getState()).updates.status === 'uptodate', 'turning automatic checks on checks the signed feed again', 8000, 150);
      await page.click('#modal-root [data-settings-cat="all"]');
      await closeAnyModal();

      // Clear history by date range: the last hour is removed, then Undo brings it back.
      await clickMenuItem('Show History');
      await page.waitForSelector('#modal-root:not([hidden]) #history-clear-range', { timeout: 8000 });
      const historyBefore = (await getState()).history.length;
      assert.ok(historyBefore >= 1, 'there is history to clear by date');
      await page.selectOption('#history-clear-range', 'hour');
      onceDialog(async (dialog) => { assert.match(dialog.message(), /the last hour/i); await dialog.accept(); });
      await page.click('#modal-root [data-action="history-clear"]');
      const afterClear = await waitFor(async () => {
        const h = (await getState()).history;
        const cutoff = Date.now() - 3600000;
        return h.length < historyBefore && h.every((item) => Number(item.visitedAt || 0) < cutoff) ? h : null;
      }, 'clearing the last hour removes only recent history', 8000, 150);
      assert.ok(afterClear.length < historyBefore, 'recent visits were removed');
      await page.waitForSelector('#toast .toast-action', { timeout: 5000 });
      await page.evaluate(() => document.querySelector('#toast .toast-action').click());
      await waitFor(async () => (await getState()).history.length === historyBefore, 'Undo restores history cleared by date', 8000, 150);
      await closeAnyModal();
    });

    await step('Tabs can be pinned, grouped, duplicated, reopened and closed', async () => {
      const tabUrl = (name) => `http://127.0.0.1:${port}/tab-page?n=${name}`;
      // Start from one clean New Tab so the tab counts are known.
      await page.evaluate(() => window.satrine.createTab({ active: true }));
      await waitFor(async () => {
        const s = await getState();
        const tab = s && s.tabs.find((t) => t.id === s.activeTabId);
        return tab && tab.newTab && !tab.loading ? s : null;
      }, 'a clean New Tab opens for the tab tools test', 10000, 150);
      const freshTab = (await getState()).activeTabId;
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), freshTab);
      await waitFor(async () => { const s = await getState(); return s.tabs.length === 1 && s.tabs[0].id === freshTab && s.tabs[0].pinned === false ? s : null; }, 'the tab tools test starts with one tab', 10000, 150);

      async function openTabPage(name) {
        await page.evaluate(() => window.satrine.createTab({ active: true }));
        await waitFor(async () => {
          const s = await getState();
          const tab = s && s.tabs.find((t) => t.id === s.activeTabId);
          return tab && tab.newTab && !tab.loading && s.tabs.length > 1 ? s : null;
        }, `new tab for tab-page ${name}`, 10000, 150);
        const res = await navigate(tabUrl(name), { expect: `/tab-page?n=${name}` });
        return res.tab.id;
      }

      const tabA = await openTabPage('a');
      const tabB = await openTabPage('b');
      const tabC = await openTabPage('c');
      const tabD = await openTabPage('d');
      assert.equal((await getState()).tabs.length, 5, 'four test tabs plus the clean New Tab are open');
      await waitForActive((s, tab) => tab.id === tabD && tab.url === tabUrl('d') && !tab.loading, 'tab D is active');

      // Duplicate tab: the copy appears right after the original and becomes active.
      const dupRes = await page.evaluate((id) => window.satrine.tabAction('duplicate', id), tabB);
      assert.equal(dupRes.ok, true, 'duplicate returns ok');
      await waitForActive((s, tab) => tab.id === dupRes.id && tab.url === tabUrl('b') && !tab.loading, 'duplicate opens as the active tab', 15000);
      await waitFor(async () => {
        const s = await getState();
        const order = s.tabs.map((t) => t.id);
        return order.indexOf(dupRes.id) === order.indexOf(tabB) + 1 && s.tabs.length === 6 ? s : null;
      }, 'the duplicate sits right after the original tab', 5000, 120);
      await page.waitForSelector(`.tab[data-tab-id="${dupRes.id}"].active`, { timeout: 5000 });

      // Pin tabs: a pinned tab moves to the start, shows a pin mark and has no close button.
      const pinRes = await page.evaluate((id) => window.satrine.tabAction('pin', id), tabC);
      assert.equal(pinRes.ok, true, 'pin returns ok');
      await waitFor(async () => { const s = await getState(); return s.tabs[0].id === tabC && s.tabs[0].pinned === true ? s : null; }, 'the pinned tab moves to the start', 8000, 150);
      await page.waitForSelector(`.tab.pinned[data-tab-id="${tabC}"] .tab-pin`, { timeout: 5000 });
      assert.equal(await page.locator(`.tab[data-tab-id="${tabC}"] .tab-close`).count(), 0, 'a pinned tab has no close button');
      assert.match(await page.locator(`.tab[data-tab-id="${tabC}"]`).getAttribute('title'), /Pinned tab/, 'a pinned tab tooltip says it is pinned');
      await page.evaluate((id) => window.satrine.tabAction('pin', id), tabD);
      await waitFor(async () => { const s = await getState(); return s.tabs[0].pinned && s.tabs[1].pinned && s.tabs[0].id === tabC && s.tabs[1].id === tabD ? s : null; }, 'pinned tabs sit together at the start', 8000, 150);
      const pinnedGroup = await page.evaluate((id) => window.satrine.tabAction('group', id, { name: 'Nope', color: 'red' }), tabC);
      assert.equal(pinnedGroup.ok, false, 'a pinned tab cannot join a group');
      assert.match(String(pinnedGroup.error), /Pinned tabs cannot be in a group/i);
      assert.equal((await getState()).tabGroups.length, 0, 'the refused group is not kept');
      const unpinRes = await page.evaluate((id) => window.satrine.tabAction('unpin', id), tabD);
      assert.equal(unpinRes.ok, true, 'unpin returns ok');
      await waitFor(async () => { const s = await getState(); const pinned = s.tabs.filter((t) => t.pinned).map((t) => t.id); return pinned.length === 1 && pinned[0] === tabC && s.tabs[1].id === tabD && !s.tabs[1].pinned ? s : null; }, 'the unpinned tab moves to the front of the normal tabs', 8000, 150);
      await page.waitForSelector(`.tab[data-tab-id="${tabD}"] .tab-close`, { timeout: 5000 });

      // Tab groups: create one from a tab, add another tab, rename/recolor, ungroup.
      const created = await page.evaluate((id) => window.satrine.tabAction('group', id, { name: 'Work', color: 'green' }), tabA);
      assert.equal(created.ok, true, 'a tab group is created');
      assert.equal(created.group.name, 'Work');
      assert.equal(created.group.color, 'green');
      const groupId = created.groupId;
      await waitFor(async () => (await getState()).tabGroups.some((g) => g.id === groupId && g.name === 'Work' && g.color === 'green'), 'the group appears in the window state', 5000, 120);
      await page.waitForSelector(`.tab-group[data-tab-group="${groupId}"] .tab-group-label`, { timeout: 5000 });
      assert.equal((await page.locator(`.tab-group[data-tab-group="${groupId}"] .tab-group-name`).innerText()).trim(), 'Work', 'the group label shows its name');
      assert.equal(await page.locator(`.tab-group[data-tab-group="${groupId}"] .tab[data-tab-id="${tabA}"]`).count(), 1, 'the grouped tab sits inside the group pill');
      const added = await page.evaluate(({ id, groupId: gid }) => window.satrine.tabAction('group', id, { groupId: gid }), { id: dupRes.id, groupId });
      assert.equal(added.ok, true, 'a tab can join an existing group');
      await waitFor(async () => {
        const s = await getState();
        const i = s.tabs.findIndex((t) => t.id === tabA);
        return s.tabs[i + 1] && s.tabs[i + 1].id === dupRes.id && s.tabs[i + 1].groupId === groupId ? s : null;
      }, 'a new group member joins at the end of the group', 8000, 150);
      await page.waitForSelector(`.tab-group[data-tab-group="${groupId}"] .tab[data-tab-id="${dupRes.id}"]`, { timeout: 5000 });
      assert.equal(await page.locator(`.tab-group[data-tab-group="${groupId}"] .tab`).count(), 2, 'both grouped tabs show inside one pill');
      const updated = await page.evaluate(({ groupId: gid }) => window.satrine.tabAction('update-group', gid, { name: 'Research', color: 'purple' }), { groupId });
      assert.equal(updated.ok, true, 'a tab group can be renamed and recolored');
      await waitFor(async () => { const s = await getState(); const g = s.tabGroups.find((x) => x.id === groupId); return g && g.name === 'Research' && g.color === 'purple' ? s : null; }, 'the new group name and color are saved', 5000, 120);
      await page.waitForFunction((sel) => { const el = document.querySelector(sel); return el && el.getAttribute('data-group-color') === 'purple'; }, `.tab-group[data-tab-group="${groupId}"]`, { timeout: 5000 });
      assert.match(await page.locator(`.tab-group[data-tab-group="${groupId}"] .tab-group-label`).getAttribute('title'), /Research/);
      assert.equal(await page.locator(`.tab-group[data-tab-group="${groupId}"]`).getAttribute('data-group-color'), 'purple');
      await page.evaluate((id) => window.satrine.tabAction('ungroup', id), dupRes.id);
      await waitFor(async () => { const s = await getState(); return s.tabs.find((t) => t.id === dupRes.id).groupId === null && s.tabGroups.some((g) => g.id === groupId) ? s : null; }, 'one tab leaves the group and the group stays', 5000, 120);
      const ungrouped = await page.evaluate(({ groupId: gid }) => window.satrine.tabAction('ungroup-all', gid), { groupId });
      assert.equal(ungrouped.ok, true, 'ungroup all returns ok');
      await waitFor(async () => { const s = await getState(); return s.tabGroups.length === 0 && s.tabs.every((t) => !t.groupId) ? s : null; }, 'ungroup all removes the group', 5000, 120);
      await page.waitForFunction(() => document.querySelectorAll('.tab-group').length === 0, null, { timeout: 5000 });
      assert.equal(await page.locator('.tab-group').count(), 0, 'no group pill stays in the tab strip');

      // The New Group dialog from the Tabs menu: create, rename (empty name refused), then ungroup.
      await page.evaluate((id) => window.satrine.activateTab(id), tabD);
      await waitForActive((s, tab) => tab.id === tabD, 'tab D is active before the group dialog');
      await clickMenuItem('Add Tab to New Group…');
      await page.waitForSelector('#modal-root:not([hidden]) #tabgroup-name', { timeout: 5000 });
      assert.match(await page.locator('#modal-root .modal-card').innerText(), /New tab group/);
      await page.fill('#tabgroup-name', 'Reading');
      await page.click('#modal-root [data-group-swatch="yellow"]');
      await page.click('#modal-root [data-action="tabgroup-save"]');
      await waitFor(async () => { const s = await getState(); const g = s.tabGroups.find((x) => x.name === 'Reading'); const t = s.tabs.find((x) => x.id === tabD); return g && g.color === 'yellow' && t.groupId === g.id ? s : null; }, 'the New Group dialog creates the group', 8000, 150);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      const readingGroupId = (await getState()).tabGroups.find((g) => g.name === 'Reading').id;
      await page.waitForSelector(`.tab-group[data-tab-group="${readingGroupId}"] .tab[data-tab-id="${tabD}"]`, { timeout: 5000 });
      await page.click(`.tab-group[data-tab-group="${readingGroupId}"] .tab-group-label`);
      await page.waitForSelector('#modal-root:not([hidden]) #tabgroup-name', { timeout: 5000 });
      assert.equal(await page.inputValue('#tabgroup-name'), 'Reading', 'the edit dialog shows the current group name');
      await page.fill('#tabgroup-name', '   ');
      await page.click('#modal-root [data-action="tabgroup-save"]');
      await page.waitForSelector('#modal-root .form-error', { timeout: 3000 });
      assert.match(await page.locator('#modal-root .form-error').innerText(), /Enter a name/i, 'an empty group name is refused');
      await page.fill('#tabgroup-name', 'Study');
      await page.click('#modal-root [data-action="tabgroup-save"]');
      await waitFor(async () => (await getState()).tabGroups.some((g) => g.id === readingGroupId && g.name === 'Study'), 'the edit dialog renames the group', 8000, 150);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });
      await page.waitForFunction((sel) => { const el = document.querySelector(sel); return el && el.textContent.trim() === 'Study'; }, `.tab-group[data-tab-group="${readingGroupId}"] .tab-group-name`, { timeout: 5000 });
      assert.equal((await page.locator(`.tab-group[data-tab-group="${readingGroupId}"] .tab-group-name`).innerText()).trim(), 'Study');
      await page.click(`.tab-group[data-tab-group="${readingGroupId}"] .tab-group-label`);
      await page.waitForSelector('#modal-root [data-action="tabgroup-ungroup"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="tabgroup-ungroup"]');
      await waitFor(async () => (await getState()).tabGroups.length === 0 && (await getState()).tabs.every((t) => !t.groupId), 'the group dialog ungroups all tabs', 8000, 150);
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // Close other tabs: keep tab A, close every other tab, and make tab A active again.
      await page.evaluate((id) => window.satrine.activateTab(id), tabA);
      await waitForActive((s, tab) => tab.id === tabA, 'tab A is active before close others');
      const othersBefore = (await getState()).tabs.length - 1;
      const closedOthers = await page.evaluate((id) => window.satrine.tabAction('close-others', id), tabA);
      assert.equal(closedOthers.ok, true, 'close others returns ok');
      assert.equal(closedOthers.closed, othersBefore, 'close others closes every other tab');
      await waitFor(async () => { const s = await getState(); return s.tabs.length === 1 && s.tabs[0].id === tabA && s.activeTabId === tabA ? s : null; }, 'only the kept tab stays open', 8000, 150);
      await page.waitForFunction(() => document.querySelectorAll('#tabs .tab').length === 1, null, { timeout: 5000 });
      assert.equal(await page.locator('#tabs .tab').count(), 1, 'the tab strip shows one tab after close others');
      // The Tabs menu follows the active tab: only tools that can act on it are enabled.
      await waitMenuEnabled('tabs-pin', true, 'Pin Tab is enabled for an unpinned tab');
      await waitMenuEnabled('tabs-unpin', false, 'Unpin Tab is disabled for an unpinned tab');
      await waitMenuEnabled('tabs-remove-group', false, 'Remove Tab from Group is disabled outside a group');
      await waitMenuEnabled('tabs-close-others', false, 'Close Other Tabs is disabled with one tab');
      await waitMenuEnabled('tabs-close-right', false, 'Close Tabs to the Right is disabled on the last tab');
      await waitMenuEnabled('tabs-reopen', true, 'Reopen Closed Tab is enabled after tabs closed');

      // Reopen closed tab: the last closed tab comes back first, then the next older one.
      const reopen1 = await page.evaluate(() => window.satrine.tabAction('reopen-closed'));
      assert.equal(reopen1.ok, true, 'reopen closed tab returns ok');
      assert.equal(reopen1.url, tabUrl('b'), 'the last closed tab reopens first');
      await waitForActive((s, tab) => tab.id === reopen1.id && tab.url === tabUrl('b') && !tab.loading, 'the reopened tab is active', 15000);
      assert.equal((await getState()).tabs.length, 2, 'reopen adds one tab');
      const reopen2 = await page.evaluate(() => window.satrine.tabAction('reopen-closed'));
      assert.equal(reopen2.ok, true, 'the second reopen returns ok');
      assert.equal(reopen2.url, tabUrl('d'), 'the next reopen brings back the tab closed before it');
      await waitForActive((s, tab) => tab.id === reopen2.id && tab.url === tabUrl('d') && !tab.loading, 'the second reopened tab is active', 15000);
      assert.equal((await getState()).tabs.length, 3, 'a second reopen adds one more tab');
      await clickMenuItem('Reopen Closed Tab');
      const reopenedMenu = await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        return s.tabs.length === 4 && tab && tab.url === tabUrl('c') && !tab.loading && tab.pinned && s.tabs[0].id === tab.id ? s : null;
      }, 'the Tabs menu reopens the next closed tab as a pinned tab', 15000, 150);
      const pinnedAgain = reopenedMenu.activeTabId;
      await page.waitForSelector(`.tab.pinned[data-tab-id="${pinnedAgain}"] .tab-pin`, { timeout: 5000 });
      assert.equal(await page.locator(`.tab[data-tab-id="${pinnedAgain}"] .tab-close`).count(), 0, 'the reopened pinned tab has no close button');
      await waitMenuEnabled('tabs-unpin', true, 'Unpin Tab is enabled for a pinned tab');
      await waitMenuEnabled('tabs-pin', false, 'Pin Tab is disabled for a pinned tab');
      await waitMenuEnabled('tabs-new-group', false, 'a pinned tab cannot start a group from the menu');

      // The Tabs menu holds the same tools: Duplicate, Unpin and Pin (the duplicate keeps the pinned state).
      const beforeMenu = await getState();
      const activeBeforeMenu = beforeMenu.activeTabId;
      await clickMenuItem('Duplicate Tab');
      const afterMenu = await waitFor(async () => { const s = await getState(); return s.tabs.length === beforeMenu.tabs.length + 1 && s.activeTabId !== activeBeforeMenu ? s : null; }, 'the Tabs menu duplicates the active tab', 10000, 150);
      const menuOrder = afterMenu.tabs.map((t) => t.id);
      assert.equal(menuOrder.indexOf(afterMenu.activeTabId), menuOrder.indexOf(activeBeforeMenu) + 1, 'the menu duplicate sits right after the active tab');
      const menuCopy = afterMenu.tabs.find((t) => t.id === afterMenu.activeTabId);
      assert.equal(menuCopy.url, tabUrl('c'));
      assert.equal(menuCopy.pinned, true, 'a duplicate of a pinned tab is pinned too');
      await waitMenuEnabled('tabs-unpin', true, 'Unpin Tab is enabled for the pinned duplicate');
      await clickMenuItem('Unpin Tab');
      await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        const pinned = s.tabs.filter((t) => t.pinned);
        return tab && tab.id === menuCopy.id && !tab.pinned && pinned.length === 1 && pinned[0].id === pinnedAgain ? s : null;
      }, 'the Tabs menu unpins the active duplicate and keeps the original pinned tab', 8000, 150);
      await waitMenuEnabled('tabs-pin', true, 'Pin Tab is enabled again after unpin');
      await waitMenuEnabled('tabs-unpin', false, 'Unpin Tab is disabled after unpin');
      await clickMenuItem('Pin Tab');
      await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        const pinned = s.tabs.filter((t) => t.pinned);
        return tab && tab.id === menuCopy.id && tab.pinned && pinned.length === 2 ? s : null;
      }, 'the Tabs menu pins an unpinned tab again', 8000, 150);
      await waitMenuEnabled('tabs-pin', false, 'Pin Tab is disabled after the menu pinned the tab');
      await clickMenuItem('Unpin Tab');
      await waitFor(async () => {
        const s = await getState();
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        const pinned = s.tabs.filter((t) => t.pinned);
        return tab && tab.id === menuCopy.id && !tab.pinned && pinned.length === 1 && pinned[0].id === pinnedAgain ? s : null;
      }, 'the Tabs menu unpins the active tab again', 8000, 150);
      await page.waitForFunction(() => document.querySelectorAll('.tab.pinned').length === 1, null, { timeout: 5000 });
      assert.equal(await page.locator('.tab.pinned').count(), 1, 'only the original pinned tab stays pinned');

      // Leave one clean New Tab for the closing step.
      await page.evaluate(() => window.satrine.createTab({ active: true }));
      await waitFor(async () => {
        const s = await getState();
        const tab = s && s.tabs.find((t) => t.id === s.activeTabId);
        return tab && tab.newTab && !tab.loading ? s : null;
      }, 'a fresh New Tab opens for cleanup', 10000, 150);
      const finalTab = (await getState()).activeTabId;
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), finalTab);
      await waitFor(async () => {
        const s = await getState();
        return s.tabs.length === 1 && s.tabs[0].id === finalTab && s.tabs[0].newTab && !s.tabs[0].pinned && s.tabs[0].groupId === null && s.tabGroups.length === 0 ? s : null;
      }, 'the tab tools test leaves one clean New Tab', 10000, 150);
      await page.waitForFunction(() => document.querySelectorAll('.tab.pinned, .tab-group').length === 0 && document.querySelectorAll('#tabs .tab').length === 1, null, { timeout: 5000 });
      assert.equal(await page.locator('.tab.pinned, .tab-group').count(), 0, 'no pinned tab or group pill stays in the tab strip');
    });

    await step('Explain it in Easy Mode explains highlighted and right-clicked words and follows its toggle', async () => {
      const pageUrl = `http://127.0.0.1:${port}/explain-page`;
      const openCleanNewTab = async () => {
        await page.evaluate(() => window.satrine.createTab({ active: true }));
        await waitFor(async () => {
          const s = await getState();
          const tab = s && s.tabs.find((t) => t.id === s.activeTabId);
          return tab && tab.newTab && !tab.loading ? s : null;
        }, 'a clean New Tab for Explain it', 10000, 150);
      };
      const explainPageEval = (script) => webEval('/explain-page', script);
      const bubbleInfo = () => explainPageEval(`(() => {
        const host = document.getElementById('satrine-explain-host');
        if (!host || !host.shadowRoot) return null;
        const btn = host.shadowRoot.querySelector('[data-satrine-explain]');
        if (!btn) return null;
        const r = btn.getBoundingClientRect();
        return { text: btn.textContent.replace(/\\s+/g, ' ').trim(), label: btn.getAttribute('aria-label') || '', x: r.left, y: r.top, w: r.width, h: r.height,
          inside: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1 };
      })()`);
      const selectElement = (id, dispatch = true) => explainPageEval(`(() => {
        const el = document.getElementById(${JSON.stringify(id)});
        if (!el) return null;
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        const rect = el.getBoundingClientRect();
        if (${dispatch ? 'true' : 'false'}) document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: rect.right, clientY: rect.bottom }));
        return { text: sel.toString(), x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      })()`);
      const clearSelectionOnPage = () => explainPageEval("(() => { const s = window.getSelection(); if (s) s.removeAllRanges(); return true; })()");
      const captureMenu = () => app.evaluate(({ Menu }) => {
        if (!globalThis.__satrineOrigBuildMenu) {
          globalThis.__satrineOrigBuildMenu = Menu.buildFromTemplate;
          Menu.buildFromTemplate = function (template) {
            // Only capture page context menus. App menu rebuilds (tabs, settings) pass through unchanged.
            const isPageMenu = Array.isArray(template) && template.some((item) => ['Back', 'Reload', 'Copy Page Address', 'Explain it in Simple Words', 'Ask Satrine AI About This', 'Open Link in New Tab', 'Copy Link Address'].includes(item.label || '')
              || (typeof item.label === 'string' && /^Explain “/.test(item.label)));
            if (!isPageMenu) return globalThis.__satrineOrigBuildMenu.call(Menu, template);
            globalThis.__satrineLastContextMenu = template.map((item) => ({
              label: item.label || '', type: item.type || '',
              click: typeof item.click === 'function' ? item.click : null,
            }));
            // Build the real menu so Electron validates the template, but never open a native popup.
            globalThis.__satrineBuiltMenu = globalThis.__satrineOrigBuildMenu.call(Menu, template);
            return { popup: () => {} };
          };
        }
        globalThis.__satrineLastContextMenu = null;
        return true;
      });
      const restoreMenu = () => app.evaluate(({ Menu }) => {
        if (globalThis.__satrineOrigBuildMenu) { Menu.buildFromTemplate = globalThis.__satrineOrigBuildMenu; delete globalThis.__satrineOrigBuildMenu; }
        delete globalThis.__satrineLastContextMenu;
        delete globalThis.__satrineBuiltMenu;
        return true;
      });
      const resetCapturedMenu = () => app.evaluate(() => { globalThis.__satrineLastContextMenu = null; return true; });
      const lastMenu = () => app.evaluate(() => (globalThis.__satrineLastContextMenu || []).map((item) => ({ label: item.label, type: item.type })));
      const clickLastMenuItem = (needle) => app.evaluate(({ BrowserWindow }, wanted) => {
        const item = (globalThis.__satrineLastContextMenu || []).find((entry) => typeof entry.click === 'function' && entry.label.includes(wanted));
        if (!item) return false;
        item.click(item, BrowserWindow.getFocusedWindow(), {});
        return true;
      }, needle);
      const rightClickOnPage = (x, y) => app.evaluate(async ({ webContents, BrowserWindow }, payload) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL().includes('/explain-page'); } catch (_) { return false; } });
        if (!wc) return 'missing';
        try { const bw = BrowserWindow.fromWebContents(wc); if (bw) { bw.show(); bw.focus(); } wc.focus(); } catch (_) { /* ignore */ }
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(payload.x), y: Math.round(payload.y), button: 'right', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(payload.x), y: Math.round(payload.y), button: 'right', clickCount: 1 });
        return 'sent';
      }, { x, y });
      const clickOnPage = (x, y) => app.evaluate(async ({ webContents, BrowserWindow }, payload) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return w.getURL().includes('/explain-page'); } catch (_) { return false; } });
        if (!wc) return 'missing';
        try { const bw = BrowserWindow.fromWebContents(wc); if (bw) { bw.show(); bw.focus(); } wc.focus(); } catch (_) { /* ignore */ }
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(payload.x), y: Math.round(payload.y), button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(payload.x), y: Math.round(payload.y), button: 'left', clickCount: 1 });
        return 'sent';
      }, { x, y });
      const labelsText = (items) => items.map((item) => item.label).filter(Boolean).join(' | ');
      const wordPos = (id) => explainPageEval(`(() => { const el = document.getElementById(${JSON.stringify(id)}); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);

      await openCleanNewTab();
      await navigate(pageUrl, { expect: '/explain-page' });
      await waitForTabText('/explain-page', (t) => t.includes('CPU needs replacing'), 'the Explain it test page loads', 15000);

      // Settings: the Explain it toggle sits in Easy Mode and is on by default.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #setting-explainIt', { state: 'attached', timeout: 5000 });
      assert.equal(await page.locator('#setting-explainIt').isChecked(), true, 'Explain it is on by default');
      const explainRow = await page.locator('#setting-explainIt').locator('xpath=ancestor::div[contains(@class,"setting-row")]').innerText();
      assert.match(explainRow, /Explain it/);
      assert.match(explainRow, /Easy Mode only/);
      // Turn Satrine AI off for this check so the built-in plain-words list answers at once, without the internet.
      await page.evaluate(() => window.satrine.setSetting('aiEnabled', false));
      await waitFor(async () => (await getState()).settings.aiEnabled === false, 'Satrine AI turned off for the offline Explain it check');
      await page.selectOption('#setting-experienceMode', 'easy');
      await waitFor(async () => (await getState()).settings.experienceMode === 'easy', 'Easy Mode saved for Explain it');
      await closeAnyModal();

      // Highlight "CPU": a large Explain it button appears near the selection, inside the page.
      const cpuSel = await selectElement('word-cpu');
      assert.equal(cpuSel.text.trim(), 'CPU');
      const bubble = await waitFor(async () => {
        const b = await bubbleInfo();
        return b && b.w > 0 && b.h >= 40 && /Explain it/.test(b.text) ? b : null;
      }, 'the Explain it button appears after highlighting CPU', 6000, 100);
      assert.match(bubble.label, /Explain this in simple words/i);
      assert.equal(bubble.inside, true, 'the Explain it button stays inside the visible page');
      // A real mouse click on the button: the button ignores scripted clicks.
      await clickOnPage(bubble.x + bubble.w / 2, bubble.y + bubble.h / 2);
      await page.waitForSelector('#modal-root:not([hidden]) .explain-modal #explain-answer', { timeout: 8000 });
      const explainModalText = await page.locator('#modal-root').innerText();
      assert.match(explainModalText, /Explain it/);
      assert.match(explainModalText, /You asked about/i);
      assert.match(explainModalText, /central processing unit/i, 'the plain-words answer explains CPU');
      assert.match(explainModalText, /Built-in plain-words answer/i, 'the dialog says when the answer comes from the offline word list');
      assert.equal(await bubbleInfo(), null, 'the Explain it button hides after it is clicked');

      // Explain it simpler asks again and shows a shorter answer.
      const firstAnswer = (await page.locator('#explain-answer').innerText()).trim();
      await page.click('#modal-root [data-action="explain-simpler"]');
      const shortAnswer = await waitFor(async () => {
        const text = (await page.locator('#explain-answer').innerText().catch(() => '')).trim();
        return text && text !== firstAnswer ? text : null;
      }, 'Explain it simpler shows a shorter answer', 6000, 100);
      assert.match(shortAnswer, /central processing unit/i);
      assert.ok(shortAnswer.length < firstAnswer.length, 'the simpler answer is shorter');
      assert.match(await page.locator('#explain-text').innerText(), /CPU/i, 'the dialog shows the picked word');
      await closeAnyModal();

      // A very long selection does not show the button.
      await selectElement('long-paragraph');
      await sleep(400);
      assert.equal(await bubbleInfo(), null, 'the Explain it button does not show for a selection over 600 characters');
      await clearSelectionOnPage();

      await captureMenu();
      try {
        // Right-click a word with no selection: the page menu offers Explain "router" in Simple Words.
        const routerPos = await wordPos('word-router');
        await rightClickOnPage(routerPos.x, routerPos.y);
        const menuLabels = await waitFor(async () => {
          const items = await lastMenu();
          return items.length ? items : null;
        }, 'the right-click menu is built for a word on the page', 6000, 150);
        assert.ok(menuLabels.some((item) => /Explain .router. in Simple Words/.test(item.label)), `the page menu offers to explain the word under the pointer (labels: ${labelsText(menuLabels)})`);
        assert.ok(!menuLabels.some((item) => item.label === 'Explain it in Simple Words'), 'a word under the pointer is not shown as a selected-text item');
        assert.equal(await clickLastMenuItem('Explain “router”'), true, 'the Explain word menu item can be clicked');
        await page.waitForSelector('#modal-root:not([hidden]) .explain-modal #explain-answer', { timeout: 8000 });
        assert.match(await page.locator('#explain-answer').innerText(), /shares the Internet/i, 'the dialog explains the right-clicked word');
        assert.match(await page.locator('#explain-text').innerText(), /router/i, 'the dialog shows the right-clicked word');
        await closeAnyModal();

        // Right-click a word with an accent: words in any language are found under the pointer.
        const cafePos = await wordPos('word-cafe');
        await resetCapturedMenu();
        await rightClickOnPage(cafePos.x, cafePos.y);
        const cafeMenu = await waitFor(async () => {
          const items = await lastMenu();
          return items.length ? items : null;
        }, 'the right-click menu is built for an accented word', 6000, 150);
        assert.ok(cafeMenu.some((item) => /Explain .café. in Simple Words/.test(item.label)), `the page menu offers to explain an accented word (labels: ${labelsText(cafeMenu)})`);
        assert.equal(await clickLastMenuItem('Explain “café”'), true, 'the Explain word menu item works for an accented word');
        await page.waitForSelector('#modal-root:not([hidden]) .explain-modal .form-error', { timeout: 8000 });
        const unknownText = await page.locator('#modal-root').innerText();
        assert.match(unknownText, /Satrine AI help is turned off/i, 'an unknown word with AI off says how to get an answer');
        assert.ok(!/only works in Easy Mode/i.test(unknownText), 'the AI-off message does not blame the Easy Mode rule');
        assert.equal(await page.locator('#modal-root [data-action="explain-retry"]').count(), 0, 'Try again is not offered when AI is off');
        await closeAnyModal();

        // Right-click while text is highlighted: the selection menu offers Explain it.
        await selectElement('word-cpu', false);
        await sleep(120);
        const cpuPos = await wordPos('word-cpu');
        await resetCapturedMenu();
        await rightClickOnPage(cpuPos.x, cpuPos.y);
        const selMenu = await waitFor(async () => {
          const items = await lastMenu();
          return items.length ? items : null;
        }, 'the right-click menu is built for selected text', 6000, 150);
        assert.ok(selMenu.some((item) => item.label === 'Explain it in Simple Words'), `the selection menu offers Explain it (labels: ${labelsText(selMenu)})`);
        assert.ok(selMenu.some((item) => item.label === 'Copy'), 'the selection menu still has Copy');
        assert.equal(await clickLastMenuItem('Explain it in Simple Words'), true, 'the Explain it selection menu item can be clicked');
        await page.waitForSelector('#modal-root:not([hidden]) .explain-modal #explain-answer', { timeout: 8000 });
        assert.match(await page.locator('#explain-text').innerText(), /CPU/i, 'the selected text reached the dialog');
        await closeAnyModal();

        // Turn the Explain it toggle off in Settings: the button and the menu item go away.
        await clickMenuItem('Settings');
        await page.waitForSelector('#modal-root:not([hidden]) #setting-explainIt', { state: 'attached', timeout: 5000 });
        await toggleSwitch('setting-explainIt');
        await waitFor(async () => (await getState()).settings.explainIt === false, 'Explain it toggle saved as off');
        await closeAnyModal();
        await selectElement('word-cpu');
        await sleep(400);
        assert.equal(await bubbleInfo(), null, 'the Explain it button does not appear when the toggle is off');
        await clearSelectionOnPage();
        await resetCapturedMenu();
        await rightClickOnPage(cpuPos.x, cpuPos.y);
        const offMenu = await waitFor(async () => {
          const items = await lastMenu();
          return items.length ? items : null;
        }, 'the right-click menu is built with Explain it off', 6000, 150);
        assert.ok(!offMenu.some((item) => /Explain/i.test(item.label)), `no Explain item is offered when the toggle is off (labels: ${labelsText(offMenu)})`);
        assert.ok(offMenu.some((item) => item.label === 'Reload'), 'the normal page menu is still there');

        // Turn the toggle back on, then leave Easy Mode: Explain it must not appear in Standard Mode.
        await page.evaluate(() => window.satrine.setSetting('explainIt', true));
        await waitFor(async () => (await getState()).settings.explainIt === true, 'Explain it toggle turned back on');
        await page.evaluate(() => window.satrine.setSetting('experienceMode', 'standard'));
        await waitFor(async () => (await getState()).settings.experienceMode === 'standard', 'Standard Mode restored for the Explain it mode check');
        await selectElement('word-cpu');
        await sleep(400);
        assert.equal(await bubbleInfo(), null, 'the Explain it button does not appear in Standard Mode');
        await clearSelectionOnPage();
        await resetCapturedMenu();
        await rightClickOnPage(cpuPos.x, cpuPos.y);
        const stdMenu = await waitFor(async () => {
          const items = await lastMenu();
          return items.length ? items : null;
        }, 'the right-click menu is built in Standard Mode', 6000, 150);
        assert.ok(!stdMenu.some((item) => /Explain/i.test(item.label)), `no Explain item is offered outside Easy Mode (labels: ${labelsText(stdMenu)})`);
      } finally {
        await restoreMenu().catch(() => {});
        await clearSelectionOnPage().catch(() => {});
      }

      // Restore the defaults used by the steps before this one and leave one clean New Tab for the closing step.
      await page.evaluate(() => window.satrine.setSetting('aiEnabled', true));
      await page.evaluate(() => window.satrine.setSetting('explainIt', true));
      await page.evaluate(() => window.satrine.setSetting('experienceMode', 'standard'));
      await waitFor(async () => {
        const st = await getState();
        return st.settings.aiEnabled === true && st.settings.explainIt === true && st.settings.experienceMode === 'standard' ? st : null;
      }, 'Explain it settings return to their defaults', 8000, 150);
      await openCleanNewTab();
      const finalTab = (await getState()).activeTabId;
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), finalTab);
      await waitFor(async () => {
        const s = await getState();
        return s.tabs.length === 1 && s.tabs[0].id === finalTab && s.tabs[0].newTab && !s.tabs[0].pinned ? s : null;
      }, 'the Explain it test leaves one clean New Tab', 10000, 150);
    });

    await step('Restore to default resets the theme and settings and brings the original Satrine logo back', async () => {
      const titleBrand = () => page.evaluate(() => {
        const img = document.querySelector('.brand-mark');
        return img ? { original: document.body.classList.contains('logo-original'), filter: window.getComputedStyle(img).filter || '', src: img.getAttribute('src') || '', loaded: img.complete && img.naturalWidth > 0 } : null;
      });
      const newTabBrand = () => app.evaluate(async ({ webContents, session }) => {
        const normal = session.fromPartition('persist:satrine');
        for (const wc of webContents.getAllWebContents()) {
          try {
            if (wc.isDestroyed() || !wc.getURL().includes('newtab.html') || wc.session !== normal) continue;
            const info = await wc.executeJavaScript(`(() => {
              if (document.visibilityState !== 'visible') return null;
              const img = document.querySelector('.logo');
              if (!img) return null;
              return { original: document.documentElement.classList.contains('logo-original'), filter: window.getComputedStyle(img).filter || '', src: img.getAttribute('src') || '', loaded: img.complete && img.naturalWidth > 0 };
            })()`);
            if (info) return info;
          } catch (_) { /* ignore loading views */ }
        }
        return null;
      });
      // An uploaded theme background and personal quick items are prepared too: the restore must
      // remove the background image and keep the personal items.
      const bgFile = path.join(TEST_ROOT, 'restore-bg.png');
      fs.writeFileSync(bgFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
      await app.evaluate(({ dialog }, filePath) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] }); }, bgFile);
      const bgUpload = await page.evaluate(() => window.satrine.uploadThemeBackground());
      assert.equal(bgUpload && bgUpload.ok, true, 'theme background upload works before Restore to default');
      await page.evaluate(() => window.satrine.setSetting('quickLinks', { shopping: { url: 'https://example.com/shop', label: 'My Shop' } }));
      await page.evaluate(() => window.satrine.setSetting('quickShortcuts', [{ id: 'mine', name: 'My Link', url: 'https://example.com/mine' }]));
      await waitFor(async () => {
        const st = await getState();
        return st.settings.themeBackground === 'image/png' && fs.existsSync(path.join(USER_DATA, 'theme-background.img')) && st.settings.quickLinks && st.settings.quickLinks.shopping && st.settings.quickLinks.shopping.url === 'https://example.com/shop' && Array.isArray(st.settings.quickShortcuts) && st.settings.quickShortcuts.length === 1 && st.settings.quickShortcuts[0].name === 'My Link' ? st : null;
      }, 'theme background and personal quick items are saved before Restore to default', 8000, 150);
      // Change the theme and several settings away from their defaults.
      await page.evaluate(() => window.satrine.setSetting('theme', 'warm'));
      await page.evaluate(() => window.satrine.setSetting('themeAccent', '#a78bfa'));
      await page.evaluate(() => window.satrine.setSetting('experienceMode', 'easy'));
      await page.evaluate(() => window.satrine.setSetting('textSize', 'large'));
      await page.evaluate(() => window.satrine.setSetting('blockTrackers', false));
      await page.evaluate(() => window.satrine.setSetting('showBookmarksBar', false));
      await page.evaluate(() => window.satrine.setSetting('homepage', 'https://example.com/'));
      const changed = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === 'warm' && st.settings.themeAccent === '#a78bfa' && st.settings.experienceMode === 'easy' && st.settings.textSize === 'large' && st.settings.blockTrackers === false && st.settings.showBookmarksBar === false && st.settings.homepage === 'https://example.com/' && st.info.theme.logoOriginal === false ? st : null;
      }, 'theme and settings changed away from their defaults', 8000, 150);
      const tintedTitle = await waitFor(async () => {
        const got = await titleBrand();
        return got && got.original === false && /satrine-logo-tint/.test(got.filter) ? got : null;
      }, 'the warm theme tints the title bar logo before Restore to default', 8000, 150);
      const tintedNewTab = await waitFor(async () => {
        const got = await newTabBrand();
        return got && got.original === false && /satrine-logo-tint/.test(got.filter) ? got : null;
      }, 'the warm theme tints the New Tab logo before Restore to default', 8000, 150);
      const bookmarksBefore = changed.bookmarks.length;
      const historyBefore = changed.history.length;

      // Settings > Appearance > Restore to default asks for confirmation before it changes anything.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root [data-action="restore-default"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="restore-default"]');
      await page.waitForSelector('#modal-root [data-action="restore-default-confirm"]', { timeout: 5000 });
      assert.match(await page.locator('#modal-root').innerText(), /Restore the theme and settings to their default values now\?/);
      const focusedAction = () => page.evaluate(() => (document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-action') : '') || '');
      await waitFor(async () => (await focusedAction()) === 'restore-default-confirm' ? true : null, 'the confirm button takes keyboard focus', 3000, 100);
      await page.click('#modal-root [data-action="restore-default-cancel"]');
      await page.waitForSelector('#modal-root [data-action="restore-default"]', { timeout: 5000 });
      await waitFor(async () => (await focusedAction()) === 'restore-default' ? true : null, 'Cancel returns keyboard focus to Restore to default', 3000, 100);
      assert.equal((await getState()).settings.theme, 'warm', 'Cancel keeps the current theme');
      await page.click('#modal-root [data-action="restore-default"]');
      await page.waitForSelector('#modal-root [data-action="restore-default-confirm"]', { timeout: 5000 });
      await page.click('#modal-root [data-action="restore-default-confirm"]');
      const restored = await waitFor(async () => {
        const st = await getState();
        return st.settings.theme === 'space' && st.settings.themeAccent === '' && st.settings.experienceMode === 'standard' && st.settings.textSize === 'normal' && st.settings.blockTrackers === true && st.settings.showBookmarksBar === true && st.settings.homepage === '' && st.info.theme.themeName === 'space' && st.info.theme.logoOriginal === true ? st : null;
      }, 'Restore to default puts the theme and settings back to their defaults', 10000, 150);
      assert.equal(restored.bookmarks.length, bookmarksBefore, 'Restore to default keeps bookmarks');
      assert.equal(restored.history.length, historyBefore, 'Restore to default keeps history');
      assert.equal(restored.settings.firstRunComplete, changed.settings.firstRunComplete, 'Restore to default keeps the first-run marker');
      assert.equal(restored.settings.autoUpdateCheck, true, 'Restore to default turns automatic update checks back on');
      assert.equal(restored.settings.themeBackground, '', 'Restore to default clears the theme background');
      assert.equal(restored.settings.themeBackgroundName, '', 'Restore to default clears the theme background name');
      assert.equal(fs.existsSync(path.join(USER_DATA, 'theme-background.img')), false, 'Restore to default removes the uploaded theme background image');
      assert.equal(restored.settings.quickLinks && restored.settings.quickLinks.shopping && restored.settings.quickLinks.shopping.url, 'https://example.com/shop', 'Restore to default keeps Quick Links');
      assert.equal(restored.settings.quickShortcuts.length === 1 && restored.settings.quickShortcuts[0].name, 'My Link', 'Restore to default keeps Quick Shortcuts');
      assert.equal(await page.inputValue('#modal-root #setting-theme'), 'space', 'the open Settings dialog shows Satrine Dark again');
      await page.click('#modal-root [data-close-modal]');
      await page.waitForSelector('#modal-root', { state: 'hidden', timeout: 5000 });

      // The logo returns to the original purple, blue and orange artwork, the same as the desktop icon.
      const originalTitle = await waitFor(async () => {
        const got = await titleBrand();
        return got && got.original === true && got.loaded && got.src === 'brand/satrine-mark.png' && !/satrine-logo-tint/.test(got.filter) && !got.filter.includes('url(') && /drop-shadow/.test(got.filter) ? got : null;
      }, 'the title bar logo returns to the original Satrine artwork after Restore to default', 8000, 150);
      assert.notEqual(originalTitle.filter, tintedTitle.filter, 'the original title bar logo does not use the theme tint filter');
      const originalNewTab = await waitFor(async () => {
        const got = await newTabBrand();
        return got && got.original === true && got.loaded && got.src === 'brand/satrine-mark.png' && !/satrine-logo-tint/.test(got.filter) && !got.filter.includes('url(') && /drop-shadow/.test(got.filter) ? got : null;
      }, 'the New Tab logo returns to the original Satrine artwork after Restore to default', 8000, 150);
      assert.notEqual(originalNewTab.filter, tintedNewTab.filter, 'the original New Tab logo does not use the theme tint filter');
      const finalState = await getState();
      assert.equal(finalState.tabs.length, 1, 'Restore to default keeps the open tab');
    });

    await step('Side By Side shows two pages next to each other in equal halves', async () => {
      const pageUrl = (name) => `http://127.0.0.1:${port}/tab-page?n=${name}`;
      const { viewInfo, slotInfo, waitForSplitLayout, rightClickPage, sideBySideSubmenu, clickSubmenu, capturePageMenu, restorePageMenu } = createSideBySideHelpers({ app, page, waitFor });
      const mainWindowInfo = () => app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => { try { return !x.isDestroyed() && x.webContents.getURL().includes('index.html'); } catch (_) { return false; } });
        return w ? { full: w.isFullScreen(), bounds: w.getBounds(), content: w.getContentBounds() } : null;
      });
      const chromeInfo = () => page.evaluate(() => {
        const rect = (id) => {
          const el = document.getElementById(id);
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
        };
        return { titlebar: rect('titlebar'), toolbar: rect('toolbar') };
      });
      try {
        await capturePageMenu();

        // Page 1 in the existing clean New Tab, page 2 in a second tab.
        await navigate(pageUrl('left'), { expect: '/tab-page?n=left' });
        const leftId = (await getState()).activeTabId;
        await waitForTabText('/tab-page?n=left', (text) => text.includes('Tab page left'), 'the left page loads');
        await page.evaluate(() => window.satrine.createTab({ active: true }));
        await waitFor(async () => {
          const s = await getState();
          const tab = s && s.tabs.find((t) => t.id === s.activeTabId);
          return tab && tab.newTab && !tab.loading && s.tabs.length === 2 ? s : null;
        }, 'a second tab opens for the right page', 10000, 150);
        await navigate(pageUrl('right'), { expect: '/tab-page?n=right' });
        const rightId = (await getState()).activeTabId;
        await waitForTabText('/tab-page?n=right', (text) => text.includes('Tab page right'), 'the right page loads');

        // Right-click page 1: the page context menu offers Side By Side with the other tab and a new right tab.
        await page.evaluate((id) => window.satrine.activateTab(id), leftId);
        await waitForActive((s, tab) => tab.id === leftId && !tab.loading, 'the first page is active for the right-click menu', 8000);
        await rightClickPage('/tab-page?n=left');
        const entries = await sideBySideSubmenu();
        const entryLabels = entries.map((item) => item.label).filter(Boolean);
        assert.ok(entryLabels.includes('Open a New Tab on the Right'), `the Side By Side submenu offers a new tab on the right (${entryLabels.join(' | ')})`);
        assert.ok(entryLabels.includes('Put “Tab page right” on the Right'), `the Side By Side submenu lists the other open tab by its title (${entryLabels.join(' | ')})`);
        assert.ok(!entryLabels.includes('Stop Side by Side'), 'Stop Side by Side is not offered before a split exists');
        assert.equal(await clickSubmenu('Put “Tab page right” on the Right'), true, 'the Side By Side entry for the other tab is clickable');

        // Both pages are visible in equal halves of the page area.
        const splitState = await waitFor(async () => {
          const s = await getState();
          return s.sideBySide && s.sideBySide.leftId === leftId && s.sideBySide.rightId === rightId ? s : null;
        }, 'Side By Side shows the two tabs next to each other', 6000, 120);
        assert.equal(splitState.activeTabId, leftId, 'the page that was right-clicked stays the active tab');
        await waitForSplitLayout('/tab-page?n=left', '/tab-page?n=right');
        assert.equal(await page.locator('#side-divider:not([hidden])').count(), 1, 'the divider element is visible between the panes');
        assert.ok((await tabText('/tab-page?n=left')).includes('Tab page left') && (await tabText('/tab-page?n=right')).includes('Tab page right'), 'both pages stay loaded while side by side');

        // A click (focus) in the right pane makes its tab active, so the toolbar and address bar follow it.
        await app.evaluate(({ webContents, BrowserWindow }) => {
          const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/tab-page?n=right'); } catch (_) { return false; } });
          if (!wc) return false;
          const bw = BrowserWindow.fromWebContents(wc);
          if (bw) { try { bw.show(); bw.focus(); } catch (_) { /* ignore */ } }
          wc.focus();
          return true;
        });
        await waitForActive((s, tab) => tab.id === rightId && Boolean(s.sideBySide), 'a click in the right pane makes its tab active', 5000);
        await waitFor(async () => (await page.inputValue('#address-input')) === pageUrl('right'), 'the address bar shows the right pane address', 4000, 120);

        // Right-click in the right pane: Stop Side by Side ends the split and the active page fills the area.
        await rightClickPage('/tab-page?n=right');
        const stopEntries = await sideBySideSubmenu();
        assert.ok(stopEntries.some((item) => item.label === 'Stop Side by Side'), 'Stop Side by Side is offered while the split is active');
        assert.equal(await clickSubmenu('Stop Side by Side'), true, 'Stop Side by Side is clickable');
        await waitFor(async () => { const s = await getState(); return s.sideBySide === null ? s : null; }, 'Stop Side by Side ends the split', 5000, 120);
        const views2 = await waitFor(async () => { const list = (await viewInfo()).filter((v) => v.visible); return list.length === 1 ? list : null; }, 'one page view is visible after Stop Side by Side', 4000, 120);
        const slot2 = await slotInfo();
        assert.ok(views2[0].url.includes('/tab-page?n=right'), 'the active page (page 2) stays visible');
        assert.ok(Math.abs(views2[0].bounds.width - Math.round(slot2.width)) <= 1 && Math.abs(views2[0].bounds.height - Math.round(slot2.height)) <= 1, 'the page fills the whole page area again');
        assert.equal(slot2.divider, false, 'the divider hides when the split ends');

        // Open a New Tab on the Right puts a new tab in the right half and focuses the address bar for its address.
        await page.evaluate((id) => window.satrine.activateTab(id), leftId);
        await waitForActive((s, tab) => tab.id === leftId && !tab.loading, 'page 1 is active for the new right tab check', 8000);
        await rightClickPage('/tab-page?n=left');
        await sideBySideSubmenu();
        assert.equal(await clickSubmenu('Open a New Tab on the Right'), true, 'Open a New Tab on the Right is clickable');
        const newSplit = await waitFor(async () => {
          const s = await getState();
          const tab = s.tabs.find((t) => t.id === s.activeTabId);
          return s.sideBySide && s.sideBySide.leftId === leftId && tab && tab.id === s.sideBySide.rightId && tab.newTab && !tab.loading && s.tabs.length === 3 ? s : null;
        }, 'a new tab opens in the right pane', 8000, 150);
        const newRightId = newSplit.activeTabId;
        await waitFor(() => page.evaluate(() => document.activeElement && document.activeElement.id === 'address-input'), 'the address bar takes focus for the new right tab', 3000, 120);
        await page.evaluate((u) => window.satrine.go(u), pageUrl('second'));
        await waitFor(async () => { const s = await getState(); const tab = s.tabs.find((t) => t.id === newRightId); return tab && tab.url === pageUrl('second') && !tab.loading ? s : null; }, 'the new right tab loads the second page', 15000, 150);
        await waitForTabText('/tab-page?n=second', (text) => text.includes('Tab page second'), 'the second page loads in the right pane');
        const views3 = await waitFor(async () => { const list = (await viewInfo()).filter((v) => v.visible); return list.length === 2 ? list : null; }, 'both panes stay visible after the right pane navigates', 4000, 120);
        const left3 = views3.find((v) => v.url.includes('/tab-page?n=left'));
        const right3 = views3.find((v) => v.url.includes('/tab-page?n=second'));
        assert.ok(left3 && right3, 'the left pane keeps page 1 while the right pane shows the second page');
        assert.ok(Math.abs(left3.bounds.width - right3.bounds.width) <= 1 && left3.bounds.x < right3.bounds.x, 'the two pages are side by side in equal halves');
        assert.ok((await tabText('/tab-page?n=left')).includes('Tab page left'), 'the left page is still loaded');

        // HTML5 full screen from the right pane (for example a video player's full-screen button):
        // the right page fills the whole screen over the Satrine toolbar and the divider hides;
        // Escape brings the toolbar back, restores the window size and returns to the split.
        const videoUrl = `http://127.0.0.1:${port}/video-page`;
        const winBeforeVideo = await mainWindowInfo();
        assert.ok(winBeforeVideo && winBeforeVideo.full === false, 'the window is not full screen before the pane video goes full screen');
        const pageHtmlFullscreen = () => app.evaluate(async ({ webContents }) => {
          const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
          if (!wc) return null;
          try { return await wc.executeJavaScript('document.fullscreenElement ? document.fullscreenElement.tagName : null'); } catch (_) { return null; }
        });
        await page.evaluate((u) => window.satrine.go(u), videoUrl);
        await waitFor(async () => { const s = await getState(); const tab = s.tabs.find((t) => t.id === newRightId); return tab && tab.url === videoUrl && !tab.loading ? s : null; }, 'the right tab loads the video test page', 15000, 150);
        await waitForTabText('/video-page', (text) => text.includes('Video page'), 'the video test page loads in the right pane');
        const playRect = await app.evaluate(({ webContents, BrowserWindow }) => {
          const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
          if (!wc) return null;
          const bw = BrowserWindow.fromWebContents(wc);
          if (bw) { try { bw.show(); bw.focus(); } catch (_) { /* ignore */ } }
          try { wc.focus(); } catch (_) { /* ignore */ }
          return wc.executeJavaScript("(() => { const r = document.getElementById('play').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
        });
        assert.ok(playRect && playRect.x > 0 && playRect.y > 0, 'the Play button position in the right pane is known');
        await app.evaluate(({ webContents }, pos) => {
          const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
          if (!wc) return false;
          wc.sendInputEvent({ type: 'mouseDown', x: Math.round(pos.x), y: Math.round(pos.y), button: 'left', clickCount: 1 });
          wc.sendInputEvent({ type: 'mouseUp', x: Math.round(pos.x), y: Math.round(pos.y), button: 'left', clickCount: 1 });
          return true;
        }, playRect);
        const paneFull = await waitFor(async () => {
          const s = await getState();
          const el = await pageHtmlFullscreen();
          return s.sideBySide && s.sideBySide.fullscreenId === newRightId && el ? { s, el } : null;
        }, 'the right pane enters HTML5 full screen', 8000, 150);
        assert.equal(paneFull.s.sideBySide.leftId, leftId, 'the split keeps its left tab while the right pane is in full screen');
        const fullView = await waitFor(async () => {
          const info = await mainWindowInfo();
          if (!info || !info.full) return null;
          const list = (await viewInfo()).filter((v) => v.visible);
          if (list.length !== 1) return null;
          const v = list[0];
          const c = info.content;
          return v.url.includes('/video-page') && Math.abs(v.bounds.x) <= 1 && Math.abs(v.bounds.y) <= 1
            && Math.abs(v.bounds.width - Math.round(c.width)) <= 2 && Math.abs(v.bounds.height - Math.round(c.height)) <= 2
            ? { v, info } : null;
        }, 'the full-screen pane video fills the whole screen: the window goes full screen and the only visible view fills the whole window content area', 8000, 150);
        const slotFull = await slotInfo();
        const chrome = await chromeInfo();
        assert.ok(chrome.titlebar && chrome.toolbar, 'the Satrine title bar and toolbar are still in the window UI');
        // The renderer lays out in fractional CSS pixels (for example 1707.11 wide in a 1707 px view), so allow 2 px.
        const covers = (r) => fullView.v.bounds.x <= r.left + 2 && fullView.v.bounds.y <= r.top + 2 && fullView.v.bounds.x + fullView.v.bounds.width >= r.right - 2 && fullView.v.bounds.y + fullView.v.bounds.height >= r.bottom - 2;
        assert.ok(covers(chrome.titlebar) && covers(chrome.toolbar), `the full-screen video covers the Satrine title bar and toolbar (video ${fullView.v.bounds.width}x${fullView.v.bounds.height}, toolbar bottom ${Math.round(chrome.toolbar.bottom)})`);
        assert.ok(fullView.v.bounds.height > Math.round(slotFull.height) && fullView.v.bounds.y < Math.round(slotFull.y), 'the full-screen video is taller than the page area and starts above it, over the toolbar');
        await waitFor(async () => { const slot = await slotInfo(); return !slot.divider ? slot : null; }, 'the divider hides while a pane is in full screen', 4000, 120);
        await app.evaluate(({ webContents }) => {
          const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
          if (!wc) return false;
          wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
          wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
          return true;
        });
        const splitBack = await waitFor(async () => {
          const s = await getState();
          const el = await pageHtmlFullscreen();
          const info = await mainWindowInfo();
          return s.sideBySide && !s.sideBySide.fullscreenId && !el && info && !info.full ? s : null;
        }, 'Escape leaves full screen, returns the window to normal and comes back to the split', 8000, 150);
        assert.equal(splitBack.sideBySide.leftId, leftId, 'the split keeps the same left tab after full screen');
        assert.equal(splitBack.sideBySide.rightId, newRightId, 'the split keeps the same right tab after full screen');
        await waitFor(async () => {
          const info = await mainWindowInfo();
          return info && !info.full && Math.abs(info.bounds.width - winBeforeVideo.bounds.width) <= 2 && Math.abs(info.bounds.height - winBeforeVideo.bounds.height) <= 2 ? info : null;
        }, `the window returns to its standard size after the pane video full screen (before ${winBeforeVideo.bounds.width}x${winBeforeVideo.bounds.height})`, 5000, 120);
        const views4 = await waitFor(async () => { const list = (await viewInfo()).filter((v) => v.visible); return list.length === 2 ? list : null; }, 'both panes are visible again after full screen', 4000, 120);
        const left4 = views4.find((v) => v.url.includes('/tab-page?n=left'));
        const right4 = views4.find((v) => v.url.includes('/video-page'));
        assert.ok(left4 && right4, 'the left page and the video page come back side by side');
        assert.ok(Math.abs(left4.bounds.width - right4.bounds.width) <= 1 && left4.bounds.x < right4.bounds.x, 'both panes return to equal halves after full screen');
        const chromeBack = await chromeInfo();
        assert.ok(chromeBack.toolbar && left4.bounds.y >= chromeBack.toolbar.bottom - 2 && right4.bounds.y >= chromeBack.toolbar.bottom - 2, 'the Satrine toolbar shows again above the split panes after Escape');
        await waitFor(async () => { const slot = await slotInfo(); return slot.divider ? slot : null; }, 'the divider shows again after full screen', 4000, 120);

        // Switching to a tab outside the split ends Side By Side.
        await page.evaluate(() => window.satrine.createTab({ active: true }));
        const extra = await waitFor(async () => { const s = await getState(); const tab = s.tabs.find((t) => t.id === s.activeTabId); return tab && tab.newTab && !tab.loading && s.tabs.length === 4 ? s : null; }, 'a normal new tab opens', 8000, 150);
        assert.equal(extra.sideBySide, null, 'opening a normal new tab ends Side By Side');
      } finally {
        await restorePageMenu().catch(() => {});
      }
      // Leave one clean New Tab for the closing steps.
      const cleanId = (await getState()).activeTabId;
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), cleanId);
      await waitFor(async () => { const s = await getState(); return s.tabs.length === 1 && s.tabs[0].id === cleanId && s.sideBySide === null ? s : null; }, 'Side By Side leaves one clean New Tab', 10000, 150);
    });

    await step('Escape leaves full screen and returns the window to the normal size', async () => {
      const videoUrl = `http://127.0.0.1:${port}/video-page`;
      const mainWindow = () => app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => { try { return !x.isDestroyed() && x.webContents.getURL().includes('index.html'); } catch (_) { return false; } });
        return w ? { full: w.isFullScreen(), bounds: w.getBounds(), maximized: w.isMaximized(), content: w.getContentBounds() } : null;
      });
      const { viewInfo } = createSideBySideHelpers({ app, page, waitFor });
      const slotRect = () => page.evaluate(() => {
        const r = document.getElementById('page-slot').getBoundingClientRect();
        const toolbar = document.getElementById('toolbar');
        const tb = toolbar ? toolbar.getBoundingClientRect() : null;
        return { x: r.left, y: r.top, width: r.width, height: r.height, toolbarBottom: tb ? tb.bottom : 0 };
      });
      const setFull = (flag) => app.evaluate(({ BrowserWindow }, full) => {
        const w = BrowserWindow.getAllWindows().find((x) => { try { return !x.isDestroyed() && x.webContents.getURL().includes('index.html'); } catch (_) { return false; } });
        if (!w) return false;
        w.show(); w.focus(); w.setFullScreen(Boolean(full));
        return true;
      }, flag);
      const pageEscape = (part) => app.evaluate(({ webContents }, needle) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes(needle); } catch (_) { return false; } });
        if (!wc) return false;
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
        return true;
      }, part);
      const htmlFullscreen = () => app.evaluate(async ({ webContents }) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
        if (!wc) return null;
        try { return await wc.executeJavaScript('document.fullscreenElement ? document.fullscreenElement.tagName : null'); } catch (_) { return null; }
      });
      const sizeBack = (after, before) => Math.abs(after.bounds.width - before.bounds.width) <= 2 && Math.abs(after.bounds.height - before.bounds.height) <= 2;
      const before = await mainWindow();
      assert.ok(before, 'the Satrine window is open');
      assert.equal(before.full, false, 'the window starts in the standard size');

      // 1. Full-screen window (F11 / View > Toggle Full Screen): Escape in the web page returns it to normal.
      await navigate(videoUrl, { expect: '/video-page' });
      await waitForTabText('/video-page', (text) => text.includes('Video page'), 'the video test page loads');
      assert.equal(await setFull(true), true, 'the window is asked to enter full screen');
      const full1 = await waitFor(async () => { const info = await mainWindow(); return info && info.full ? info : null; }, 'the window enters full screen', 8000, 150);
      assert.ok(full1.bounds.width >= before.bounds.width && full1.bounds.height >= before.bounds.height, 'the full-screen window fills the screen');
      assert.equal(await pageEscape('/video-page'), true, 'Escape is sent to the page');
      const normal1 = await waitFor(async () => { const info = await mainWindow(); return info && !info.full ? info : null; }, 'Escape returns the full-screen window to the standard size', 8000, 150);
      assert.ok(sizeBack(normal1, before), `the window returns to its standard size (before ${before.bounds.width}x${before.bounds.height}, after ${normal1.bounds.width}x${normal1.bounds.height})`);

      // 2. HTML5 video full screen (like a video player): Escape leaves the video full screen and the window returns to normal.
      const playRect = await app.evaluate(({ webContents, BrowserWindow }) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
        if (!wc) return null;
        const bw = BrowserWindow.fromWebContents(wc);
        if (bw) { try { bw.show(); bw.focus(); } catch (_) { /* ignore */ } }
        try { wc.focus(); } catch (_) { /* ignore */ }
        return wc.executeJavaScript("(() => { const r = document.getElementById('play').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
      });
      assert.ok(playRect && playRect.x > 0 && playRect.y > 0, 'the Play button position is known');
      await app.evaluate(({ webContents }, pos) => {
        const wc = webContents.getAllWebContents().find((w) => { try { return !w.isDestroyed() && w.getURL().includes('/video-page'); } catch (_) { return false; } });
        if (!wc) return false;
        wc.sendInputEvent({ type: 'mouseDown', x: Math.round(pos.x), y: Math.round(pos.y), button: 'left', clickCount: 1 });
        wc.sendInputEvent({ type: 'mouseUp', x: Math.round(pos.x), y: Math.round(pos.y), button: 'left', clickCount: 1 });
        return true;
      }, playRect);
      const htmlFull = await waitFor(async () => {
        const info = await mainWindow();
        const el = await htmlFullscreen();
        if (!info || !info.full || !el) return null;
        const shown = (await viewInfo()).filter((v) => v.visible);
        const v = shown.find((x) => x.url.includes('/video-page'));
        const c = info.content;
        if (shown.length !== 1 || !v) return null;
        const fills = Math.abs(v.bounds.x) <= 1 && Math.abs(v.bounds.y) <= 1
          && Math.abs(v.bounds.width - Math.round(c.width)) <= 2 && Math.abs(v.bounds.height - Math.round(c.height)) <= 2;
        return fills ? { info, el, view: v } : null;
      }, 'a web video enters full screen: the window goes full screen and the only visible view fills the whole window content area', 8000, 150);
      assert.ok(htmlFull.el, 'the page is in HTML5 full screen');
      const slotInFull = await slotRect();
      assert.ok(slotInFull.y > 0 && htmlFull.view.bounds.y === 0 && htmlFull.view.bounds.height > Math.round(slotInFull.height), `the full-screen video covers the Satrine toolbar and fills the whole screen (video ${htmlFull.view.bounds.width}x${htmlFull.view.bounds.height} at 0,0; page area ${Math.round(slotInFull.width)}x${Math.round(slotInFull.height)} at y=${Math.round(slotInFull.y)})`);
      assert.equal(await pageEscape('/video-page'), true, 'Escape is sent to the full-screen video page');
      const normal2 = await waitFor(async () => {
        const info = await mainWindow();
        const el = await htmlFullscreen();
        return info && !info.full && !el ? info : null;
      }, 'Escape leaves the video full screen and returns the window to the standard size', 8000, 150);
      assert.ok(sizeBack(normal2, before), 'the window returns to its standard size after video full screen');
      const backInPage = await waitFor(async () => {
        const shown = (await viewInfo()).filter((v) => v.visible);
        const v = shown.find((x) => x.url.includes('/video-page'));
        if (!v || shown.length !== 1) return null;
        const r = await slotRect();
        return Math.abs(v.bounds.x - Math.round(r.x)) <= 2 && Math.abs(v.bounds.y - Math.round(r.y)) <= 2
          && Math.abs(v.bounds.width - Math.round(r.width)) <= 2 && Math.abs(v.bounds.height - Math.round(r.height)) <= 2
          ? { v, r } : null;
      }, 'after Escape the page fills the page area below the Satrine toolbar again', 5000, 120);
      assert.ok(backInPage.r.toolbarBottom > 0 && backInPage.v.bounds.y >= backInPage.r.toolbarBottom - 2, `the Satrine toolbar is visible again above the page after Escape (page top ${backInPage.v.bounds.y}, toolbar bottom ${Math.round(backInPage.r.toolbarBottom)})`);
      await pageEscape('/video-page');
      await sleep(400);
      const stillNormal = await mainWindow();
      assert.equal(stillNormal.full, false, 'a further Escape keeps the normal window');
      assert.ok(sizeBack(stillNormal, before), 'the window size stays the same');

      // 3. Full-screen window with focus on the toolbar or address bar: Escape in the window UI also returns it to normal.
      assert.equal(await setFull(true), true, 'the window is asked to enter full screen again');
      await waitFor(async () => { const info = await mainWindow(); return info && info.full ? info : null; }, 'the window enters full screen again', 8000, 150);
      const escInUi = await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => { try { return !x.isDestroyed() && x.webContents.getURL().includes('index.html'); } catch (_) { return false; } });
        if (!w) return false;
        w.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        w.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
        return true;
      });
      assert.equal(escInUi, true, 'Escape is sent to the window UI');
      const normal3 = await waitFor(async () => { const info = await mainWindow(); return info && !info.full ? info : null; }, 'Escape in the toolbar returns the full-screen window to the standard size', 8000, 150);
      assert.ok(sizeBack(normal3, before), 'the window returns to its standard size from the toolbar Escape');

      // Leave one clean New Tab for the closing step.
      await page.evaluate(() => window.satrine.createTab({ active: true }));
      const clean = await waitFor(async () => { const s = await getState(); const tab = s.tabs.find((t) => t.id === s.activeTabId); return tab && tab.newTab && !tab.loading ? s : null; }, 'a clean New Tab opens', 8000, 150);
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), clean.activeTabId);
      await waitFor(async () => { const s = await getState(); return s.tabs.length === 1 && s.tabs[0].id === clean.activeTabId && s.tabs[0].newTab ? s : null; }, 'the full screen test leaves one clean New Tab', 10000, 150);
    });

    await step('Back up my Satrine and Restore brings back bookmarks, favorites, history, notes, reminders and settings', async () => {
      // The app writes the backup with fs.promises.writeFile, so the file can exist for a moment
      // before the write ends. Wait until the complete JSON file can be read.
      const readBackupFile = (filePath, description) => waitFor(async () => {
        try {
          const raw = fs.readFileSync(filePath, 'utf8');
          const data = JSON.parse(raw);
          return data && data.kind === 'satrine-backup' ? { raw, data } : null;
        } catch (_) { return null; }
      }, description, 10000, 100);
      const backupPath = path.join(TEST_ROOT, 'satrine-backup.json');
      const backupUrl = `http://127.0.0.1:${port}/page?backup=1`;
      // Data and settings to back up.
      assert.equal((await page.evaluate(() => window.satrine.addBookmark('https://favorite.example/', 'Backup Favorite', 'Bookmarks Bar', { onHome: true }))).ok, true, 'the favorite bookmark is added before the backup');
      assert.equal((await page.evaluate(() => window.satrine.addBookmark('https://plain.example/page', 'Backup Plain', 'Bookmarks Bar', { onHome: false }))).ok, true, 'the plain bookmark is added before the backup');
      await navigate(backupUrl, { expect: '/page?backup=1' });
      await waitFor(async () => (await getState()).history.some((h) => h.url === backupUrl), 'the backup page is in history');
      const noteAdd = await page.evaluate(() => window.satrine.notesSave({ title: 'Backup note', body: 'Text saved in the backup', url: 'https://favorite.example/', pageTitle: 'Backup Favorite' }));
      assert.equal(noteAdd.ok, true, 'the note is saved before the backup');
      const remAdd = await page.evaluate(() => window.satrine.remindersSave({ text: 'Backup reminder', url: 'https://reminder.example/page' }));
      assert.equal(remAdd.ok, true, 'the reminder is saved before the backup');
      await page.evaluate(() => window.satrine.setSetting('homepage', 'https://home-backup.example/'));
      await page.evaluate(() => window.satrine.setSetting('searchEngine', 'bing'));
      await page.evaluate(() => window.satrine.setSetting('textSize', 'large'));
      await waitFor(async () => { const s = await getState(); return s.settings.homepage === 'https://home-backup.example/' && s.settings.searchEngine === 'bing' && s.settings.textSize === 'large'; }, 'the settings change before the backup');
      const before = await getState();
      const favId = (before.bookmarks.find((b) => b.url === 'https://favorite.example/') || {}).id;
      const plainId = (before.bookmarks.find((b) => b.url === 'https://plain.example/page') || {}).id;
      const backupHistory = before.history.find((h) => h.url === backupUrl) || {};
      assert.ok(favId && plainId && backupHistory.id, 'the test data is ready for the backup');

      // Back up from Settings > About Satrine.
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #settings-search', { timeout: 8000 });
      await page.click('#modal-root [data-settings-cat="about"]');
      await page.waitForSelector('#settings-section-backup', { timeout: 5000 });
      const backupCard = await page.locator('#settings-section-backup').innerText();
      assert.match(backupCard, /Back up my Satrine/, 'Settings shows Back up my Satrine');
      assert.match(backupCard, /Restore my Satrine/, 'Settings shows Restore my Satrine');
      assert.match(backupCard, /Saved passwords are never in this file/, 'Settings says saved passwords are kept out of the backup');
      await page.fill('#settings-search', 'Back up my Satrine');
      await waitFor(async () => (await page.locator('#modal-root .setting-row:visible', { hasText: 'Back up my Satrine' }).count()) >= 1, 'settings search finds the backup row');
      await page.click('#modal-root [data-action="clear-settings-search"]');
      await page.click('#modal-root [data-settings-cat="about"]');
      // The Open Password Vault button opens the Password Vault dialog for its own backup.
      await page.click('#modal-root [data-action="open-vault-backup"]');
      await page.waitForSelector('#modal-root #vault-new-pass, #modal-root #vault-unlock-pass', { timeout: 8000 });
      await closeAnyModal();
      await clickMenuItem('Settings');
      await page.waitForSelector('#modal-root:not([hidden]) #settings-search', { timeout: 8000 });
      await page.click('#modal-root [data-settings-cat="about"]');
      await installDialogStub({ savePath: backupPath });
      await page.click('#modal-root [data-action="backup-create"]');
      const backupFile = await readBackupFile(backupPath, 'the Satrine backup file is written');
      await waitFor(async () => /Satrine backup saved/i.test(await page.locator('#toast').innerText()), 'the backup result is reported');
      await restoreDialogs();
      const backupRaw = backupFile.raw;
      const backupData = backupFile.data;
      assert.equal(backupData.kind, 'satrine-backup');
      assert.equal(backupData.vaultIncluded, false);
      assert.equal(backupData.passwords, undefined, 'the Satrine backup has no password vault data');
      assert.ok(!backupRaw.includes('Local-Login-Pass-2026!') && !backupRaw.includes('Master-Pass-2026!'), 'no saved password is in the Satrine backup file');
      assert.equal(backupData.bookmarks.some((b) => b.url === 'https://favorite.example/' && b.onHome === true), true, 'the backup holds the favorite bookmark');
      assert.equal(backupData.bookmarks.some((b) => b.url === 'https://plain.example/page'), true, 'the backup holds the plain bookmark');
      assert.equal(backupData.history.some((h) => h.url === backupUrl), true, 'the backup holds the history visit');
      assert.equal(backupData.notes.some((n) => n.title === 'Backup note'), true, 'the backup holds the note');
      assert.equal(backupData.reminders.some((r) => r.text === 'Backup reminder'), true, 'the backup holds the reminder');
      assert.equal(backupData.settings.homepage, 'https://home-backup.example/');
      assert.equal(backupData.settings.searchEngine, 'bing');
      assert.equal(backupData.settings.extensionPaths, undefined, 'machine-only settings stay out of the backup');
      assert.equal(backupData.settings.torEnabled, undefined, 'the Tor route choice stays out of the backup');
      assert.equal(backupData.settings.themeBackground, undefined, 'the theme image setting stays out of the backup');

      // The Help menu offers the same backup: Back up my Satrine... saves a second file.
      const menuBackupPath = path.join(TEST_ROOT, 'satrine-backup-menu.json');
      await installDialogStub({ savePath: menuBackupPath });
      await clickMenuItem('Back up my Satrine...');
      const menuBackupFile = await readBackupFile(menuBackupPath, 'the Help menu backup file is written');
      const menuBackup = menuBackupFile.data;
      assert.equal(menuBackup.kind, 'satrine-backup');
      assert.equal(menuBackup.vaultIncluded, false);
      assert.equal(menuBackup.bookmarks.some((b) => b.url === 'https://favorite.example/' && b.onHome === true), true, 'the Help menu backup holds the favorite bookmark');
      await restoreDialogs();

      // Change and delete data after the backup, and add data that must stay after the restore.
      await page.evaluate((id) => window.satrine.removeBookmark(id), favId);
      await page.evaluate((id) => window.satrine.removeBookmark(id), plainId);
      await page.evaluate((id) => window.satrine.removeHistory(id), backupHistory.id);
      await page.evaluate((id) => window.satrine.notesRemove(id), noteAdd.note.id);
      await page.evaluate((id) => window.satrine.remindersAction(id, 'remove'), remAdd.reminder.id);
      await page.evaluate(() => window.satrine.setSetting('homepage', 'https://home-after.example/'));
      await page.evaluate(() => window.satrine.setSetting('searchEngine', 'duckduckgo'));
      await page.evaluate(() => window.satrine.setSetting('textSize', 'normal'));
      assert.equal((await page.evaluate(() => window.satrine.addBookmark('https://later.example/', 'Added After Backup', 'Bookmarks Bar', { onHome: false }))).ok, true, 'a bookmark is added after the backup');
      assert.equal((await page.evaluate(() => window.satrine.notesSave({ title: 'After backup note', body: 'Keep me too' }))).ok, true, 'a note is added after the backup');
      await waitFor(async () => {
        const s = await getState();
        return !s.bookmarks.some((b) => b.url === 'https://favorite.example/') && !s.bookmarks.some((b) => b.url === 'https://plain.example/page') && !s.history.some((h) => h.url === backupUrl) && s.settings.homepage === 'https://home-after.example/' && s.settings.searchEngine === 'duckduckgo';
      }, 'the data is removed or changed after the backup');

      // Cancel keeps the current data.
      await page.click('#modal-root [data-settings-cat="about"]');
      await installDialogStub({ openPath: backupPath, messageBoxResponse: 1 });
      await page.click('#modal-root [data-action="backup-restore"]');
      await waitFor(async () => (await readDialogCalls()).some((c) => c.title === 'Restore my Satrine?'), 'the restore question is shown', 10000);
      const confirmCall = (await readDialogCalls()).find((c) => c.title === 'Restore my Satrine?');
      assert.match(confirmCall.detail, /bookmarks and homepage favorites, history, notes and reminders/i, 'the restore question lists what is restored');
      assert.match(confirmCall.detail, /Saved passwords are not changed/i, 'the restore question says saved passwords are separate');
      await sleep(400);
      assert.equal((await getState()).settings.homepage, 'https://home-after.example/', 'Cancel leaves the current data unchanged');
      await restoreDialogs();

      // Restore for real.
      await installDialogStub({ openPath: backupPath, messageBoxResponse: 0 });
      await page.click('#modal-root [data-action="backup-restore"]');
      await waitFor(async () => {
        const s = await getState();
        const fav = s.bookmarks.find((b) => b.url === 'https://favorite.example/');
        const plain = s.bookmarks.find((b) => b.url === 'https://plain.example/page');
        return Boolean(fav && fav.onHome === true && plain && s.bookmarks.some((b) => b.url === 'https://later.example/') && s.settings.homepage === 'https://home-backup.example/' && s.settings.searchEngine === 'bing' && s.settings.textSize === 'large' && s.history.some((h) => h.url === backupUrl));
      }, 'Restore my Satrine brings back the backup data and settings', 15000, 150);
      await waitFor(async () => /Restored 2 bookmarks \(1 homepage favorite\), 1 history visit, 1 note, 1 reminder and 3 settings\./i.test(await page.locator('#toast').innerText()), 'the restore result lists what came back (only changed settings are counted)', 10000, 150);
      const restoredState = await getState();
      assert.equal(restoredState.bookmarks.filter((b) => b.url === 'https://favorite.example/').length, 1, 'the restored favorite appears once');
      assert.equal(restoredState.bookmarks.some((b) => b.title === 'Added After Backup'), true, 'bookmarks added after the backup stay');
      assert.equal(restoredState.history.filter((h) => h.url === backupUrl).length, 1, 'the restored history visit appears once');
      const restoredNotes = await page.evaluate(() => window.satrine.notesList());
      assert.ok(restoredNotes.notes.some((n) => n.title === 'Backup note' && n.body === 'Text saved in the backup'), 'the deleted note is restored');
      assert.ok(restoredNotes.notes.some((n) => n.title === 'After backup note'), 'the note added after the backup stays');
      const restoredReminders = await page.evaluate(() => window.satrine.remindersList());
      assert.ok(restoredReminders.reminders.some((r) => r.text === 'Backup reminder' && r.host === 'reminder.example'), 'the deleted reminder is restored');
      const bookmarksDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'bookmarks.json'), 'utf8'));
      assert.ok(Array.isArray(bookmarksDisk) && bookmarksDisk.some((b) => b.url === 'https://favorite.example/' && b.onHome === true), 'the restored favorite is saved to disk');
      const notesDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'notes.json'), 'utf8'));
      assert.ok(Array.isArray(notesDisk) && notesDisk.some((n) => n.title === 'Backup note'), 'the restored note is saved to disk');
      const remindersDisk = JSON.parse(fs.readFileSync(path.join(USER_DATA, 'reminders.json'), 'utf8'));
      assert.ok(Array.isArray(remindersDisk) && remindersDisk.some((r) => r.text === 'Backup reminder'), 'the restored reminder is saved to disk');
      await restoreDialogs();

      // Restoring the same backup again adds nothing twice.
      await installDialogStub({ openPath: backupPath, messageBoxResponse: 0 });
      await page.click('#modal-root [data-action="backup-restore"]');
      await waitFor(async () => /Restored 0 bookmarks \(0 homepage favorites\), 0 history visits, 0 notes, 0 reminders and 0 settings\./i.test(await page.locator('#toast').innerText()), 'restoring the same backup again adds nothing twice', 10000, 150);
      assert.equal((await getState()).bookmarks.filter((b) => b.url === 'https://favorite.example/').length, 1, 'no duplicate favorite after a second restore');
      await restoreDialogs();

      // The Help menu also restores: change one setting, then use Help > Restore my Satrine...
      await page.evaluate(() => window.satrine.setSetting('homepage', 'https://menu-help.example/'));
      await waitFor(async () => (await getState()).settings.homepage === 'https://menu-help.example/', 'a setting changes before the Help menu restore');
      await installDialogStub({ openPath: backupPath, messageBoxResponse: 0 });
      await clickMenuItem('Restore my Satrine...');
      await waitFor(async () => (await getState()).settings.homepage === 'https://home-backup.example/', 'Help > Restore my Satrine... restores the setting', 10000, 150);
      await waitFor(async () => /Restored 0 bookmarks \(0 homepage favorites\), 0 history visits, 0 notes, 0 reminders and 1 setting\./i.test(await page.locator('#toast').innerText()), 'the Help menu restore result is reported', 10000, 150);
      assert.equal((await readDialogCalls()).some((c) => c.title === 'Restore my Satrine?'), true, 'the Help menu restore asks before changing data');
      await restoreDialogs();
      await closeAnyModal();

      // Leave one clean New Tab for the closing step.
      await page.evaluate(() => window.satrine.createTab({ active: true }));
      const cleanTab = await waitFor(async () => { const s = await getState(); const tab = s.tabs.find((t) => t.id === s.activeTabId); return tab && tab.newTab && !tab.loading ? s : null; }, 'a clean New Tab opens', 8000, 150);
      await page.evaluate((id) => window.satrine.tabAction('close-others', id), cleanTab.activeTabId);
      await waitFor(async () => { const s = await getState(); return s.tabs.length === 1 && s.tabs[0].id === cleanTab.activeTabId && s.tabs[0].newTab ? s : null; }, 'the backup test leaves one clean New Tab', 10000, 150);
    });

    await step('Closing the last tab closes Satrine', async () => {
      // Close every tab with the real X button. The last click must close the window and exit the app.
      const closed = new Promise((resolve) => app.once('close', resolve));
      for (let guard = 0; guard < 40; guard += 1) {
        const st = await getState().catch(() => null);
        if (!st || !Array.isArray(st.tabs) || st.tabs.length === 0) break;
        const target = st.tabs.find((t) => t.id === st.activeTabId) || st.tabs[0];
        try {
          await page.click(`.tab-close[data-close-tab="${target.id}"]`, { timeout: 3000 });
        } catch (err) {
          // The last click closes the window, so the page may be gone before click() returns.
          // If the tab is still there, the click failed for another reason: report it instead of hiding it.
          const stillOpen = await getState().catch(() => null);
          if (stillOpen && stillOpen.tabs.some((t) => t.id === target.id)) {
            throw new Error(`could not click the close button for tab ${target.id}: ${String(err.message).split('\n')[0]}`);
          }
          break;
        }
        await sleep(150);
      }
      const timeout = sleep(20000).then(() => { throw new Error('Satrine did not close after the last tab was closed'); });
      await Promise.race([closed, timeout]);
      appClosed = true;
    });

    await page.screenshot({ path: path.join(TEST_ROOT, 'final-ui.png') }).catch(() => {});
    console.log(`\nALL ${results.length} E2E CHECKS PASSED`);
    if (consoleErrors.length) {
      console.log(`UI console messages (${consoleErrors.length}):`);
      for (const line of consoleErrors.slice(0, 15)) console.log(`  ${line}`);
    }
  } catch (err) {
    console.error(`\nE2E FAILED: ${err.message}`);
    if (consoleErrors.length) {
      console.error('UI console messages:');
      for (const line of consoleErrors.slice(0, 20)) console.error(`  ${line}`);
    }
    try {
      const logFile = path.join(USER_DATA, 'satrine.log');
      if (fs.existsSync(logFile)) {
        console.error('--- satrine.log (tail) ---');
        console.error(fs.readFileSync(logFile, 'utf8').split(/\r?\n/).slice(-45).join('\n'));
      }
    } catch (_) { /* ignore */ }
    try {
      if (page) await page.screenshot({ path: path.join(TEST_ROOT, 'failure-ui.png') });
    } catch (_) { /* ignore */ }
    console.error(`Test artifacts kept at: ${TEST_ROOT}`);
    process.exitCode = 1;
  } finally {
    try { if (app && !appClosed) await app.close(); } catch (_) { /* ignore */ }
    try {
      await new Promise((resolve) => {
        let finished = false;
        const finish = () => { if (!finished) { finished = true; resolve(); } };
        try { torrentSeeder.destroy(finish); } catch (_) { finish(); }
        setTimeout(finish, 2500);
      });
    } catch (_) { /* ignore */ }
    try {
      await new Promise((resolve) => {
        let finished = false;
        const finish = () => { if (!finished) { finished = true; resolve(); } };
        try { tracker.close(finish); } catch (_) { finish(); }
        setTimeout(finish, 2500);
      });
    } catch (_) { /* ignore */ }
    await new Promise((resolve) => server.close(resolve));
    if (!process.exitCode) {
      try { fs.rmSync(TEST_ROOT, { recursive: true, force: true }); } catch (_) { /* ignore */ }
      if (E2E_PORTABLE) {
        // Keep the portable folder clean after a passing test run.
        try { fs.rmSync(USER_DATA, { recursive: true, force: true }); } catch (_) { /* ignore */ }
        try { fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
      }
    }
  }
}

await main();
