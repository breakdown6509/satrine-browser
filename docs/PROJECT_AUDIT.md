# Satrine — Project Audit

Date: December 22, 2026
Product: **SATRINE — Designed for the Way You Browse.** (version 1.5.0)

This audit was written after inspecting the whole project directory, as requested in section 15
of the master prompt. It records what the project is, what already worked, what was missing or
broken, what was changed, and what remains a documented limitation.

## 1. Project facts

| Question | Answer |
| --- | --- |
| Programming language | JavaScript. CommonJS in the main process and in `lib/`; plain browser JavaScript in `app/renderer.js`, `app/tab-preload.js` and the built-in pages; HTML and CSS for the interface. |
| Browser engine | Chromium through **Electron 45.8.2**. Each tab is a `WebContentsView` in one `BrowserWindow`. |
| Application framework | Electron (main process + preload + renderer). No front-end framework: the window is drawn with DOM templates in `app/renderer.js`. |
| Build system | electron-builder 26 (NSIS installer, portable folder, single-file portable exe) with small Node scripts in `scripts/`. |
| Test tools | Node test runner (`test/unit.test.mjs`, `test/advanced.test.mjs`), Playwright `_electron` (`test/e2e.mjs`, `test/advanced-e2e.mjs`), standalone smoke script (`test/standalone-smoke.mjs`). |
| Local data | `%APPDATA%\Satrine` (or `SatrineData` next to the exe in portable mode). |

## 2. Dependencies

Runtime dependencies (`package.json`):

| Package | Purpose |
| --- | --- |
| `sql.js` | Reads Chrome/Edge/Brave/Chromium history and bookmarks SQLite files during import. |
| `tar` | Extracts the pinned Tor Expert Bundle during setup. |
| `webtorrent` | Built-in torrent downloader. |

Development dependencies: `electron`, `electron-builder`, `playwright-core`.

Bundled third-party programs that are not npm packages: the Tor Expert Bundle
(pinned version and SHA-256 in `lib/tor-install.js`) and the `usque` Free VPN engine
(pinned version and SHA-256 in `lib/vpn-install.js`). Their files and licenses are not changed.

No new dependency was added for the rebrand or for the new update system. The update system uses
only Node `crypto`/`fs` and Electron `net`.

## 3. Existing features found and preserved

Tabs (new, close, duplicate, pin, tab groups, reopen closed, close others/right, context menu), private tabs with an in-memory
session, address bar and New Tab search, the built-in **Satine** search engine, Tor shield
(SOCKS5), Free VPN (Cloudflare WARP through `usque`), HTTPS-Only mode, tracker blocking, tracking
parameter stripping, referrer policy, fingerprint shielding, WebRTC blocking, Google and YouTube
sign-in compatibility (sign-in hosts get Electron's real browser identity and real Chromium client
hints for the page, its frames and their requests; other sites get desktop Chrome's reduced user
agent and real GREASE brand list, with high-entropy client hints only after `Accept-CH`), permission guardian,
Satrine AI (keyless providers plus offline fallback and Simple Help), Password Vault (safeStorage,
master password, optional 2FA, Windows Hello one-tap unlock, autofill, breach check), Forgotten
Password Assistant, bookmarks bar and bookmark manager, import from Chrome/Edge/Firefox/HTML,
history, downloads and download center, built-in PDF viewer, torrent downloader with legal sources
only, Satrine Safe Browsing warnings, Remember Me sessions, Satrine Rescue, Family Assist,
Companion tools (notes, reminders, Permission Guardian, Privacy Checkup, Check This Website,
Read This Page to Me, Translate This Page, Learn As You Browse, Family & Friends), Scam Alert
Translator, Where Was I?, printable guides, Reading Comfort, Easy/Standard/Advanced mode,
Explain it (Easy Mode only: highlight button and right-click word/selection explained by Satrine AI
or by a built-in offline plain-words list, with its own on/off toggle),
14 themes with custom accent color and background image (the New Tab Satrine emblem takes the colors
of the active theme, the high-contrast option or a custom accent color), unpacked extensions, default browser
registration, voice commands, What Just Happened? activity log with Undo, first-run setup,
Welcome page, portable and single-file builds.

All of these were kept. Their unit and end-to-end tests still run and pass.

## 4. Gaps found against the master prompt

| Area | What was found | What was done |
| --- | --- | --- |
| Downloads (open, show location, remove record, dangerous-download warning) | Already implemented: **Open File**, **Show in Folder**, **Try Again**, **Remove from List**, file path in each row, and safety warnings/holds for risky downloads. | Verified only; end-to-end step 32 still passes. |
| Settings center (categories + search) | Settings was one flat scrolling list with no search and no categories. | Rebuilt into 16 category buttons (All settings, General, Appearance, Easy Mode, Accessibility, Privacy & Security, Search Engine, AI Assistant, Bookmarks, Downloads, Passwords, Extensions, Notifications, Startup Behavior, Updates, About Satrine) with a live search box that filters setting rows as you type. Every existing control keeps its ID and handler; no decorative settings were added. |
| Search engines (Yahoo) | Satine (default), DuckDuckGo, Google, Bing, Brave Search, Startpage and Ecosia existed; Yahoo was missing. | Added **Yahoo** (`https://search.yahoo.com/search?p=`) to `lib/url-utils.js`, so it appears in Settings, first-run setup, New Tab and the address bar. |
| Application updates | No update system existed. | Added a real update system: `lib/updater.js` (Ed25519 signature check over version, URL, size, SHA-256, release notes and publish date; HTTPS rule; version/size checks), update state and IPC in `main.js` (`update:check`, `update:download`, `update:install`, `update:getState`), a Settings → Updates panel (current version, available version, status, download progress bar, buttons), release tools `scripts/make-update-key.cjs` and `scripts/make-update-manifest.cjs`. An unsigned, changed or wrong-fingerprint update is refused. Install update closes Satrine and opens the normal Satrine Setup window (steps, progress bar, finish page); portable/single-file builds are told that automatic install is not available. Older downloaded installers are cleaned up when a new download starts, and a failed start keeps the verified file so Install update can be tried again. |
| History | Clear all existed; no clear by date. | History dialog now has a **Clear** range selector (All time, Last hour, Last 24 hours, Last 7 days, Last 4 weeks) wired to `app:clearData` with Undo support. |
| Crash handling | A crashed page was handled (error page, activity record); a crashed browser window (UI renderer) was only written to the log. | A crashed window now records an `app-recovered` activity event and reloads itself in place; tabs, bookmarks, settings and downloads live in the main process and stay intact. |
| First-run experience | Mode, text size, spacing, interface size, theme, search engine, AI/accessibility toggles existed; the Satrine logo and an explicit privacy explanation were missing. | Added the Satrine logo, the tagline and a privacy explanation block. All steps stay skippable. |
| Tab tools (pinned tabs, tab groups, duplicate, reopen closed, close others) | Duplicate tab, Close Other Tabs and Close Tabs to the Right existed in the tab context menu; a closed tab could only come back from Undo or Satrine Rescue; there were no pinned tabs and no tab groups. | Added **pin / unpin** (pinned tabs stay first in the strip, show a pin mark, have no close button and cannot join a group), **tab groups** (named, colored groups drawn as a pill in the tab strip; create, add, rename, recolor, remove and ungroup from the tab context menu, the **Tabs** menu and the group label; saved with the session and restored by Satrine Rescue), **Duplicate Tab** (copy opens right after the original, same group or pinned state), **Reopen Closed Tab** (`Ctrl+Shift+T`, in the **Tabs** menu and tab context menu; last closed first, private tabs never come back) and **Close Other Tabs** as direct tab actions. The tab tools live in `main.js` (IPC `tabs:action` and the menus) and the group dialog lives in `app/renderer.js`. The **Tabs** menu enables only the tools that fit the active tab, a normal quit saves pinned tabs and groups with the session (`saveSessionBeforeClose`), and a reopened tab returns pinned or in its group when that state is still valid. |
| Documentation | README existed; project audit, release notes and testing report were missing. | Added `docs/PROJECT_AUDIT.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md`; README updated with the settings center, updates, history-by-date, tab tools and limitations. |
| Branding | Old Saturnex name, icons, text and colors. | Renamed and recolored in place (previous work): appId `com.satrine.browser`, exe `Satrine Browser.exe`, installer `Install Satrine.exe`, Deep Navy / Satrine Blue palette, new logo, icon, favicon and SVG files built from the supplied logo picture. |

## 5. Problems found while working and how they were fixed

- Settings rows that sat in the "Experience & accessibility" section but belong to other
  categories were moved into their own sections (AI Assistant, Passwords, Notifications, General,
  Bookmarks, Startup Behavior, Privacy and Security).
- The README test description, unit test engine list and end-to-end engine list were updated for
  Yahoo and for the new end-to-end step.
- Bookmark edit form: if a background state update rebuilt the Bookmarks dialog while a favorite
  was being edited, fields that were not focused could be replaced by the saved values and the
  typed words were lost. The edit form now reads the values already in the form before it is
  rebuilt, so typed names, addresses, folders and icons stay.
- Explain it: the in-page button script first checked for `document.documentElement` at preload
  time, when the DOM root does not exist yet, so the button never appeared. It now checks only the
  document and adds the button to the DOM when the user selects text. The page IPC handlers use
  the same `pageForSenderEvent` guard as the password autofill handlers, and only real top-level
  web tabs can open the explanation dialog.
- Code review fixes (before the first installer build): the update installer helper used
  `timeout /t 2` with ignored stdin and unquoted cmd arguments, so the installer never started;
  Retry Tor from off skipped the normal Tor switch and could leave the Free VPN stuck; turning the
  Free VPN on did not apply the blocking proxy first; `applyProxy()` did not release tabs that were
  held waiting when a route switched to Direct; the loopback test treated any host name starting
  with `127.` as local in `lib/url-utils.js` and `lib/safe-browsing.js`; `resolveInput('[::1]:3000')`
  used HTTPS; CSV import dropped passwords with line breaks; an out-of-range HTML entity stopped
  bookmark import; `explainError` returned no text for prototype keys; a non-finite Satine limit
  gave zero results; Tor did not retry after a spawn error; Settings buttons in dialogs had no
  click handler; Select all profiles ignored history/settings/password-only profiles; a new vault
  login lost its category on redraw; the New Tab dashboard redrew on every state push; the Help
  shortcut sent its action twice; the Explain it button appeared in `contenteditable`
  `plaintext-only` fields; the saved-login chooser could stay blocked after a failure; and
  `build/icon.ico` was required for packaging while `build/` was ignored. All are fixed and
  covered by unit assertions (67 unit tests still pass). After the audit pass, the remaining edges
  were fixed too: Retry Tor while Tor is on now goes through `torManager.stop()` (clears a reused
  process and waits for the SOCKS port before starting again), the whole add-login form (website,
  site name, user name, password and category) is kept across a vault dialog redraw, the
  saved-login chooser keeps one key listener, `applyProxy()` wraps the held-tab release in a
  try/catch so a navigation error cannot reject the proxy change, and the importable-profile rule
  is one helper (`importSourceHasData`) used by the list, the default selection and Select all.
- Earlier rebrand fixes (from the previous work session): light-theme contrast on Welcome,
  Torrents and Satine pages, native window caption colors for light and dark themes, password
  chooser colors, hard-coded colors replaced with theme variables.

## 6. Build instructions

```bash
npm install                 # installs packages and runs scripts/setup.mjs (downloads and verifies Tor and usque)
npm run test:unit           # 95 unit tests (67 existing + 28 Advanced Mode)
npm start                   # open Satrine from source
npm run test:advanced       # Advanced Mode end-to-end run against the app from source (22 steps)
npm run test:e2e            # full end-to-end run against the app from source (about 10 minutes)
npm run dist                # Windows installer: dist/Install Satrine.exe and dist/win-unpacked/
SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e   # same E2E checks against the packaged app
npm run portable            # portable folder + dist/Satrine-Portable-1.5.0-win-x64.zip
npm run standalone          # dist/Satrine-Standalone-1.5.0-win-x64.exe
npm run publish:update -- --notes "What is new."   # sign and publish the update feed for the package.json version
npm run test:standalone     # smoke test for the standalone exe
```

## 7. Packaging and installer configuration

From the `build` block in `package.json`:

- `appId`: `com.satrine.browser`; `productName`: `Satrine Browser`; copyright: `Copyright © 2026 Satrine`.
- Files allowlist: `main.js`, `preload.js`, `app/**`, `lib/**`, `welcome.html`, `package.json`.
  `test/`, `scripts/`, `build/`, `dist/`, `keys/` and `docs/` are **not** packed into the app.
- Extra resources: `vendor/tor/tor/tor.exe` and `vendor/vpn/usque.exe` (+ its `LICENSE.md`).
- Installer (NSIS): `Install Satrine.exe`, per user (`perMachine: false`), no elevation, install
  folder can be changed, desktop and Start Menu shortcuts, uninstall entry `Satrine Browser`,
  user data kept on uninstall (`deleteAppDataOnUninstall: false`).
- Portable: `Satrine-Portable-1.5.0-win-x64` folder and zip with `portable.flag` (data in
  `SatrineData`, downloads in `Downloads` next to the exe).
- Standalone: `Satrine-Standalone-1.5.0-win-x64.exe`, single file, runs as the current user.

## 8. Known limitations (documented, not hidden)

- **Public signed update feed and update prompt.** Satrine reads
  `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`
  (`DEFAULT_UPDATE_FEED_URL` in `lib/updater.js`; repository `breakdown6509/satrine-updates`,
  public). It checks the feed automatically a few seconds after start and every 6 hours, and shows
  an update bar with **Update Satrine** and **Later** when a newer signed version is offered.
  `npm run publish:update` signs the manifest, uploads `Install-Satrine-<version>.exe` to the
  GitHub release `v<version>` and commits the manifest. `SATRINE_UPDATE_FEED` overrides the feed
  (for tests or a local feed); with no feed the Updates panel says no update source is
  configured. The feed offers the current version.
- **Update installation needs an installed copy.** The Install button is refused in unpacked
  source runs (`app.isPackaged` is false) and in portable / single-file builds, where Satrine says
  that automatic install is not available and the user replaces the portable app by hand with the
  downloaded `Install-Satrine-<version>.exe` or the new portable build. For an installed copy,
  Install update checks the SHA-256 again, closes Satrine, and a short helper opens the normal
  Satrine Setup window (no `/S` switch), which shows the installer steps, progress bar and finish
  page. Installation progress is shown by Setup, not inside the browser window. If Setup cannot
  start, the verified file stays and Install update can be tried again.
- **No automatic rollback.** To go back, run the earlier `Install Satrine.exe` again. Settings,
  bookmarks, history and saved passwords stay. Downloaded verified installers are kept in
  `<data folder>\updates\`.
- **Update feed trust model.** The Ed25519 public key is embedded in `lib/updater.js`. The matching
  private key is in `keys/satrine-update-private.pem` on this machine only; `keys/` is excluded
  from the app package and listed in `.gitignore`. Keep the private key secret and move it out of
  the working folder after releasing. If the key pair is replaced, older builds reject new
  manifests, so keep the same pair for released versions. `SATRINE_UPDATE_PUBLIC_KEY` and loopback
  HTTP feeds exist for local testing only. The signed manifest has no expiry or rollback counter
  (anti-replay): a feed could serve an older signed manifest whose version is still newer than the
  installed one. The SHA-256 fingerprint is the main protection against a swapped installer.
- **Explain it works only in Easy Mode on web pages.** It needs a highlight or a right-click on an
  http/https page, and the **Explain it** setting must be on. The in-page button and the dialog
  ignore scripted clicks and need a real user click. Right-click word lookup understands words in
  any language, not only English letters. An AI answer sends only the picked words (up to 600
  characters) to the free AI service through the active Tor or Free VPN route; the page title,
  address and body text are not sent. If Satrine AI is off or cannot be reached, only the 61
  built-in common words and phrases are explained, and the answer is labelled as offline and not AI.
- **Custom search engine URL templates are not supported.** The engine list is fixed: Satine
  (built in, default), DuckDuckGo, Google, Bing, Yahoo, Brave Search, Startpage and Ecosia.
- **Crash recovery is reload-based.** A crashed window reloads in place and a crashed page shows
  the error page; exact in-page state (form text, scroll position) is not restored, and no crash
  report is uploaded anywhere.
- **No backup of the pre-rename tree was kept.** The Saturnex → Satrine rename was done in place
  in the same folder, which has no git history. Make a backup copy before any future structural
  change.
- Out of scope for this version: vertical tabs, account sync, separate profiles, Chrome Web Store
  extension installs, PWA install, remote Family Assist, mobile version.
- Hardware-dependent features (Windows Hello, live Windows speech recognition, real Cloudflare WARP
  connectivity, running the update installer end to end from a feed) cannot be fully checked by
  the automated tests on this machine; see `docs/TESTING.md`.

## 9. Signing key handling

- Public key: `UPDATE_PUBLIC_KEY_PEM` in `lib/updater.js` (copied from `keys/satrine-update-public.pem`).
- Private key: `keys/satrine-update-private.pem`, generated with `node scripts/make-update-key.cjs`.
- Never pack, upload or commit `keys/`. Move it to a safe location after releasing a version.
- Sign a manifest with `node scripts/make-update-manifest.cjs --file "dist/Install Satrine.exe" --version <x.y.z> --url <https installer url> --notes "<what is new>"`.

## 10. SATRINE Advanced Mode (added December 22, 2026)

- **What was added:** the SATRINE Advanced Control Center and 15 tools in three releases (Site
  Control Center, Tracker Intelligence, Tab Command, Bookmark Intelligence, Cookie Control;
  Extension Permissions, Interface Architect, Performance Profiles, Smart Containers, Universal
  Display; MultiView, Session Vault, Quick Commands, Media Studio, Connection Inspector), plus a
  **Satrine Features** section in Settings that lists every feature with a short note (65 rows in
  five groups: browsing modes, browsing and everyday tools, Satrine Companion and ease-of-use
  tools, privacy and security, and the 15 Advanced tools) and opens each Advanced tool. Easy Mode
  and Standard Mode keep their interface and data.
- **Code:** `lib/adv-main.js` (main-process module with one `adv:call` IPC channel and
  `advanced.json`), `lib/adv-release1.js`, `lib/adv-release2.js`, `lib/adv-release3.js` (pure
  logic with unit tests), `app/advanced.js`, `app/advanced-r1.js`, `app/advanced-r2.js`,
  `app/advanced-r3.js`, `app/advanced.css` (renderer), `app/media-float.html`,
  `app/media-float.js`, `app/media-float-preload.js` (floating media remote), and small hooks in
  `main.js`, `preload.js`, `app/index.html`, `app/renderer.js`, `app/styles.css` and
  `app/tab-preload.js`.
- **Security:** trusted-sender check on every advanced IPC call; advanced tab messages only from
  the main frame of a known tab; HTML escaping for every dynamic value; input cleaning and length
  limits; atomic `advanced.json` writes; the floating window has a locked-down preload with two
  functions and a Content-Security-Policy; no remote code and no external services; session
  exports carry addresses and titles only (no passwords, cookies, form data or headers).
- **Tests:** `test/advanced.test.mjs` (28 tests) and `test/advanced-e2e.mjs` (22 steps in the
  real app; also runs against the packaged app with `SATRINE_E2E_EXE`). Results are in
  `docs/TESTING.md`; feature notes and limits are in `docs/ADVANCED_MODE.md`.
- **Documented limits:** which engine features are unavailable and what Satrine does instead
  (for example editable per-site permission stores, full filter-engine rules, native dark mode,
  controllable Picture-in-Picture windows, TLS/DNS probes through Tor or the VPN) is listed per
  feature in `docs/ADVANCED_MODE.md`.

## 11. Quick Shortcuts customization (added December 22, 2026)

- **What was added:** the Quick Shortcuts on the New Tab / Easy Mode dashboard are now editable.
  **My Email** and **My Bank** have an **Add** flow with a provider list (10 email providers, 46
  banks, and an "Other" option with a typed name and address), a real sign-in page opened in a
  new tab, and a saved connection (`quickLinks`). Other built-in shortcuts can be edited, reset
  or hidden, up to 20 personal shortcuts can be added, reordered and removed, and **Restore
  default shortcuts** resets everything. The editor opens from Settings → Appearance → Home
  dashboard → **Edit shortcuts** or from the **Edit shortcuts** button on the dashboard.
- **Code:** `lib/quick-links.js` (provider catalog, URL cleaning, sign-in cookie check, dashboard
  cards), `app/quick-links` UI in `app/renderer.js` (Quick shortcuts editor and provider/sign-in
  dialog), `app/tab-preload.js` + `app/newtab.html` (Add badge, Edit shortcuts button), `preload.js`
  (`quickProviders`, `quickOpenSignIn`, `quickCheckSignIn`) and `main.js` (IPC handlers, settings
  keys `quickLinks`, `quickShortcuts`, `quickHidden`, `newtab:action` routes).
- **Security and honesty:** passwords never pass through Satrine; sign-in always happens on the
  provider's own page. Provider choices are checked against the built-in lists (a saved provider
  always uses its own address; unknown ids are dropped). Only http(s) addresses are accepted.
  Automatic sign-in detection uses only the known sign-in cookie names of Gmail, Outlook.com,
  Yahoo Mail, iCloud Mail and Proton Mail; banks and other sites are confirmed by the user.
- **Renaming built-in shortcuts:** Leave the website address empty when you edit a built-in
  shortcut and only the name changes; the shortcut keeps its search or dialog. With an address
  the shortcut opens that website.
- **Tests:** `test/quick-links.test.mjs` (13 unit and wiring tests) and
  `test/quick-links-e2e.mjs` (10 end-to-end steps; also runs on the packaged exe with
  `SATRINE_E2E_EXE`, and is part of `npm test`). The last step uses the listed provider Gmail:
  the real address opens in a new tab and a test sign-in cookie makes the dialog connect without
  a click. Results are in `docs/TESTING.md`.
- **Limits:** the bank and email lists are starting points; some banks or providers are not
  listed (use **Other**). Provider addresses can change over time (three bank entries open the
  known sign-in pages of ING, Deutsche Bank and Société Générale; the other banks open their
  official website). The signed-in state is saved with the shortcut and not checked again after
  the dialog closes. The automatic sign-in check can stop working if a provider renames its
  cookies; **I have signed in** always works.

## 12. Satine independent search engine (added December 22, 2026)

- **What was added:** Satine is now an independent search engine owned by Satrine. Phase 1 is built
  and tested: own crawler (seeds, links, robots.txt, sitemaps, redirects, retries, crawl delay,
  trap protection, priority classes, recrawl scheduler, change detection, crawl history), own
  inverted index with BM25, duplicate/near-duplicate detection (SHA-1 + SimHash), own ranking with
  explanations, `satine://search/` merge with the existing directory/bookmarks/history, and a
  private dashboard. Real Phase 2 items are built too: operators, OR groups, filters, typo
  correction, prefix matching, suggestions, language detection, SafeSearch, spam signals, result
  views, freshness and ranking evaluation metrics. Phases 3–6 (media/shopping/local/jobs search,
  AI answers, hosted API, distributed scale) are documented as not built, with the infrastructure
  each one needs.
- **Code:** `lib/search/{text,urls,robots,html,query,rank,engine}.js` (no new npm dependencies; Node
  built-ins only), `lib/satine.js` (merge weights and results page views/filters/explanations),
  `main.js` (engine lifecycle, `satine:status|crawl|stop|recrawlDue|recrawlPage|removePage|clearIndex|setConfig|search|suggest`
  IPC channels, protocol handler params `cat`, `time`, `safe`, startup and shutdown), `preload.js`
  (`window.satrine.satine*`), `app/renderer.js` + `app/styles.css` (Settings row "Satine index and
  crawler" and the `satine-admin` modal), `test/search-engine.test.mjs` (15 tests) and
  `test/satine-e2e.mjs` (9 steps).
- **Independence:** no public search engine is used for search: `lib/search` has no search URL,
  API call, index or proxy to another engine (a unit test scans the folder for engine hostnames and
  scraping libraries). `urls.js` has a classification list of host names for page categories; it
  includes `scholar.google.com` only as a label for academic pages, which Satine never contacts for
  search. The built-in directory
  is a hand-written list of websites and keeps its `Satine Index` badge; crawled pages carry
  `Indexed page`.
- **Security and honesty:** every IPC channel checks `isTrustedSender`; the results page has no
  scripts, a strict CSP, escaped text and only http(s) links; the crawler honors robots.txt,
  crawl delays and identifies itself as `SatrineSearchBot`; it never uses browser cookies, logins,
  CAPTCHAs or paywall workarounds. The dashboard shows only real values from `status()` and no
  sample pages or numbers. Add/Remove/Clear require explicit user action; tests confirm that
  robots-blocked URLs are never in the index and that HTML data cannot call admin channels.
- **Tests:** `npm run test:unit` 123 of 123 (15 new search engine tests), `npm run test:satine`
  9 of 9 steps (dev app and packaged build), existing unit suites and the legacy 41-check E2E still
  pass. Results and artifact hashes are in `docs/TESTING.md`; details are in `docs/SEARCH_ENGINE.md`.
- **Audit follow-up (same day):** an independent audit of this work found that redirect hops and
  sitemap fetches skipped the robots.txt check, that a recrawl ending in a skip left the old copy in
  the index, that robots.txt stayed cached for the whole session, that a 401/403 robots.txt allowed
  crawling, and that a saved crawl queue had no resume button. All five are fixed and covered by two
  new tests (15 in total): every redirect hop and sitemap fetch now passes robots.txt, crawl-delay
  and `maxHosts`; a page that becomes `noindex`/robots-blocked/duplicate/gone is removed from the
  index on its next crawl; robots.txt is re-read after `robotsTtlMs` (default 30 minutes); a 401/403
  robots.txt blocks the whole website; and an interrupted queue continues on the next start and via
  the dashboard's "Continue crawl" button.
- **Limits:** local index only (practical range ~20,000–50,000 pages on a desktop JSON index);
  PDF/Office files are metadata-only; no JavaScript rendering (pages are detected and skipped);
  no semantic vectors, synonym lists, region filters, saved searches or alerts; crawler traffic
  does not use Tor/VPN; no hosted API; no Search Quality dashboard screen (`evaluate()` is library
  and unit-test only), no admin passcode (the dashboard is a main-window modal that only the
  Satrine UI frame can open through `isTrustedSender`-checked channels), and address-bar
  suggestions do not use the index yet. The ranking was measured on a controlled local test site
  only and is not compared with other search engines.
## 13. Restore to default and original logo on the default theme (added December 23, 2026)

- **Restore to default (Settings → Appearance):** a new button at the bottom of the Appearance card
  calls `app:restoreDefaults` (`main.js` → `restoreDefaultSettings()`). Every key in
  `DEFAULT_SETTINGS` is put back to its default value through the normal setting path
  (`applySettingValue(key, fallback, { record: true })`), except `firstRunComplete`, `welcomeSeen`,
  `voicePermissionGranted`, `extensionPaths`, `trustedSites`, `torEnabled` and `vpnEnabled`, which
  are kept, and the uploaded theme background file (`theme-background.img`), which is removed.
  The renderer asks for confirmation first (**Yes, restore defaults** / **Cancel**), moves keyboard
  focus to the confirm button, and returns it to **Restore to default** on Cancel. Bookmarks,
  history, saved passwords, open tabs, downloads, added extensions, trusted websites, personal
  Quick Shortcuts / Quick Links, Family & Friends links, learned lessons and onboarding stay. The
  loop runs as one batch (`applySettingValue(key, fallback, { record: false, batch: true })`): no
  per-key undo entries or appearance activity rows, one settings save, one theme update and one
  broadcast at the end (`settingsStore.set`, `applyNativeThemeChrome()`, `sendThemeToTabs()`,
  `applyTextSizeToAllTabs()`, `sendExplainConfigToTabs()`, `broadcast()`). `preload.js` exposes
  `restoreDefaults()`.
- **Original logo on the default theme:** `lib/theme-color.js` adds `logoOriginalFor(themeId,
  customAccent, highContrast)` (true only for `space` with no normalizable custom accent and high
  contrast off). `themePayload()` adds `logoOriginal`. The title bar toggles `body.logo-original`
  (`app/renderer.js` → `paintAccent`) and the built-in pages toggle `html.logo-original`
  (`app/tab-preload.js` → `applyLogoTint`); CSS in `app/styles.css`, `app/newtab.html`,
  `app/welcome.html`, `app/torrents.html` and `lib/satine.js` replaces the tint filter with the
  plain drop shadow on that class, so `app/brand/satrine-mark.png` shows its original purple, blue
  and orange artwork, the same as `build/icon.png` (desktop/app icon). Other themes, custom accents
  and high contrast keep the tint filter.
- **Tests and docs:** `test/e2e.mjs` adds step 42 (Restore to default, 43 checks in total) and
  updates step 11; step 42 uploads a theme background image, sets a Quick Link and a Quick
  Shortcut, checks confirm-button focus, and checks that the restore removes `theme-background.img`
  and keeps the quick items. `test/unit.test.mjs` adds helper, CSS, payload, preload, renderer,
  batch-restore and keep-list source checks (124 tests).

## 14. Free ad blocking with bundled filter lists (added December 23, 2026)

> Later change (section 34): Yahoo Mail is now left out of ad blocking so its message view
displays. Text below describes the original behavior, when the Yahoo Mail cosmetic
selectors and scriptlets were active and the signed-in inbox was not checked.
>
> Later change (section 35): requests to Google sign-in hosts (`accounts.google.com`,
> `accounts.youtube.com`) now skip ad matching too, so the filter lists no longer cancel the
> sign-in page's `generate_204` network check. Other sites, including other Google sites, are
> unchanged.

- **Engine and lists:** `package.json` adds `@ghostery/adblocker-electron` and
  `@ghostery/adblocker-electron-preload` 2.20.3 (the free, open-source Ghostery adblocker, MPL-2.0,
  no account or key). `lib/adblocker-assets/` bundles 15 free public filter lists: EasyList and
  EasyPrivacy, plus 13 uBlock Origin lists (Badware risks, filters-2020 … filters-2026, filters,
  Quick fixes, Resource abuse, Privacy, Unbreak), `ublock-origin-resources.json` (scriptlet and
  redirect resources), `LICENSES.md` (GPLv3 / CC BY-SA 3.0 with "The EasyList authors
  (https://easylist.to/)"; uBlock Origin lists GPLv3; notes that the EasyList and EasyPrivacy files
  are Ghostery's deduplicated copies) and the full license texts `GPL-3.0.txt` and
  `CC-BY-SA-3.0.txt`. Peter Lowe's server list is left out because its redistribution terms are not
  clearly stated. Ghostery's EasyList and EasyPrivacy copies comment out rules that duplicate that
  list (`! [dup] from peter-lowe/serverlist.txt`); `restorePeterLoweRules()` in `lib/adblocker.js`
  turns those 473 commented rules (288 in EasyPrivacy, 185 in EasyList) back into active filters
  when the bundled or refreshed lists are loaded, so the missing list removes no EasyList or
  EasyPrivacy rule.
- **Module (`lib/adblocker.js`):** `createAdblocker({ userDataDir, assetDir, log, now })` builds the
  engine with `ElectronBlocker.parse(...)` (network, cosmetic, exception and generic cosmetic
  filters on; extended selectors and CSP filters off), applies the uBlock Origin scriptlet
  resources with `updateResources()`, caches `adblock-engine.bin` and `adblock-lists.json` in the
  user data folder (the cache is ignored when missing, corrupt or built from other bundled lists),
  and returns `ready`, `engine`, `info()`, `shouldRefresh()`, `refresh(fetchText)`,
  `matchDetails(details)` and `handleCosmeticInjection(event, url, msg)`. `refresh()` validates
  every list text and the resources JSON before it replaces the engine and the cache; a failed
  fetch or invalid list keeps the current lists. Lists refresh when they are older than 4 days
  (with a 1-hour wait after a failed attempt).
- **Request path (`main.js`):** `DEFAULT_SETTINGS.blockAds` is `true`. In `onBeforeRequest`, after
  the loopback early return, the kill switch and the non-http early return, the advanced tracker
  check runs first (`stats.trackersBlocked`) and then the adblock engine (`adblocker.matchDetails`,
  `stats.adsBlocked += 1`, request cancelled). Redirect matches are cancelled like other blocked
  requests because Electron cancels `data:` URL redirects. Main-frame navigations and `satrine://`
  pages are never blocked. The engine is created and awaited before the normal session setup.
  `setupPrivacySession` registers the Ghostery preload script for every tab session; the two IPC
  handlers (`@ghostery/adblocker/inject-cosmetic-filters`, skipped when `blockAds` is false; and
  `@ghostery/adblocker/is-mutation-observer-enabled`) are registered once in `whenReady` and both
  answer only when the sender frame URL is an http(s) page. `startAdblockListUpdates()` refreshes
  lists through the active privacy route (`normalSession.fetch`, first check 25 s after start, then
  every 6 h) and stops on quit. `refreshAdblockLists()` skips the run (without recording a failed
  attempt) while an enabled Tor or VPN route is not ready yet, so the enable-time refresh at 1.5 s
  after the switch is turned on does not delay the next scheduled check.
  `applySettingValue` reloads open http(s) tabs when `blockAds` changes; Rescue
  (`reset-privacy`) and Restore to default include `blockAds`.
- **Renderer (`app/renderer.js`):** Settings → Privacy & Security has the **Block ads on websites**
  switch (on by default; help names the free EasyList, EasyPrivacy and uBlock Origin lists, and
  avoids the word "Yahoo" so the existing settings search check keeps its two matching sections).
  The Features card lists **Ad blocking**, About shows ads blocked next to trackers in **Blocked
  this session**, and Privacy Checkup shows the ads blocked count and the switch state.
- **Safe Browsing fix found by the real-site check (`lib/safe-browsing.js`):** `brandClaim()` now
  returns `null` when the page host is an official domain of a brand in `BRANDS`, so
  `https://mail.yahoo.com/` is no longer stopped by the "This page says it is Gmail, but the address
  is different" warning (its page text mentions a Gmail account). Pages on other addresses that
  claim a brand are still flagged; `test/unit.test.mjs` checks both cases.
- **Audit fixes (after the first build with ad blocking):** added the missing uBlock
  `filters-2025.txt` and
  `filters-2026.txt` lists (13 to 15 lists); restored the rules disabled as duplicates of the
  non-bundled Peter Lowe list (464 domains, for example `cdn.taboola.com`, `sb.scorecardresearch.com`
  and `2o7.net`); added `GPL-3.0.txt`, `CC-BY-SA-3.0.txt` and the dedupe note to `LICENSES.md`;
  added sender frame http(s) checks to the two page-rule IPC handlers; made list refresh wait for a
  ready Tor or VPN route; corrected the README wording about the portable folder. The build was
  rebuilt, retested and republished under the same version with `--force`.
- **Tests and docs:** `test/adblock.test.mjs` (6 tests) checks the exact set of 15 bundled lists,
  license files and license texts, restored dedupe rules, request matching (ads blocked, including
  Taboola, Scorecard Research, 2o7.net and a 2026 uBlock rule; normal sites kept), Yahoo Mail
  cosmetic selectors and scriptlets,
  the engine cache and corrupt cache handling, list refresh and the wiring above; it runs in
  `npm run test:unit` (130 tests). `test/e2e.mjs` adds the ad blocking step after the local tracker
  step (44 checks in total) with a local `demo.localhost` fixture: two ad requests are cancelled
  and counted, the base/id/class ad slots are hidden while normal content stays visible, the ad
  image probes fail, the Settings switch off reloads the page and shows the ads again with no new
  blocked ads, and the switch on reloads the page and blocks and hides them again.
  `test/advanced-e2e.mjs` now expects 66 feature rows in the Satrine Features section (65 before
  the new **Ad blocking** row); the 15 Advanced tool Open buttons are unchanged.

## 15. Side By Side and full-screen Escape (added December 23, 2026)

> Note: the Side By Side main-process code described in this section moved from `main.js` to
> `lib/side-by-side-main.js`, the unused helper exports were removed and the MultiView stop no
> longer runs an extra layout pass (section 19). Section 21 later changed HTML5 full screen: a
> full-screen video now fills the whole window and covers the Satrine title bar and toolbar
> instead of the page area below them.

- **Helpers (`lib/side-by-side.js`):** pure functions with no Electron or DOM access:
  `sideBySideRects(area, gap)` returns `{left, right}` equal halves of the page area with a 6 pixel
  gap (widths differ by at most one pixel on odd widths; the gap shrinks on very narrow areas so
  each pane keeps at least one pixel; empty or missing areas give zero-size bounds);
  `cleanPaneTitle(title, url, max)` trims and collapses spaces, shortens long titles with an
  ellipsis (46 characters for the menu), and falls back to the site host or "Tab" when the title is
  empty or "Loading..." with no usable address; `sideBySideCandidates(tabs, currentId)`
  lists the other awake tabs of the same kind (Map or array input; hibernated tabs, the current tab
  and tabs of the other privacy kind are left out; at most `SIDE_BY_SIDE_MENU_LIMIT`, 40) as
  `{id, title}`; `sideBySideMenuItemLabel(title)` gives `Put “<title>” on the Right`;
  `normalizeSplit`, `splitSideForTab` and `splitPartnerId` validate and query the `{leftId, rightId}`
  split state (a tab cannot be split with itself).
- **Window and layout (`main.js`):** `let sideBySide = null` holds the split. `applyLayout()` lays
  out the split first with `applySideBySideBounds()` (`tab.view.setBounds` and `setVisible` for the
  two panes; all other tab views are hidden) and returns `true`; otherwise `advanced.applyLayout()`
  runs as before. When a pane is missing, hibernated or its `webContents` is destroyed, or MultiView
  is active, the split is cleared and the normal layout continues; when an overlay is open the panes
  stay hidden. While a pane is in HTML5 full screen (a video player's full-screen button),
  `sideBySideFullscreenId()` returns that tab, its view fills the whole page area and every other
  tab view is hidden; `enter-html-full-screen` / `leave-html-full-screen` re-apply the layout and
  broadcast, so leaving full screen brings the equal split and the divider back. `snapshot()`
  sends `sideBySide: {leftId, rightId, fullscreenId}` or `null`. `startSideBySide(leftId,
  rightId)` refuses a missing, equal, hibernated or mixed private/normal pair (with a short
  notice), stops Advanced Mode MultiView when it is active (`advanced.stopMultiView()`), makes the
  right-clicked (left) tab active, applies the layout and broadcasts. `clearSideBySide()` and
  `stopSideBySide()` reset the split, restore the normal layout and broadcast.
  `openNewTabBeside(tab)` creates a new tab with `sideBySideWith: tab.id` (same private flag or
  container as the left tab, active, in the right pane) and then focuses the window UI and sends
  `focus-address` so the cursor is in the address bar. The split ends when: a tab outside the split
  becomes active (`activateTab`), either pane closes (`closeTab`), a new foreground tab is created
  (`createTab` with `active: true`: a normal New Tab or a link that opens in a new tab), a pane is
  hibernated or discarded (its `webContents` is destroyed), or MultiView becomes active
  (`ctx.onMultiViewActive`). A focus in a pane's `webContents` (`wc.on('focus')`)
  activates that pane's tab. Both panes stay loaded and visible, so media keeps playing in each
  pane.
- **Context menu (`main.js`):** in the page block of `showPageContextMenu` (outside links, selected
  text and editable fields) `buildSideBySideMenuItem(tab)` adds a **Side By Side** submenu between
  separators: **Stop Side by Side** (only when the tab is in the split), **Open a New Tab on the
  Right**, a separator, and **Put “<title>” on the Right** for each candidate from
  `sideBySideCandidates`. Choosing a candidate calls `startSideBySide(tab.id, otherId)`; the new
  tab choice calls `openNewTabBeside(tab)`.
- **Divider (`app/index.html`, `app/styles.css`, `app/renderer.js`):** `<div id="side-divider"
  hidden aria-hidden="true"></div>` sits in `#page-slot`; the styles place it in the 6 pixel gap
  (centered at 50% of the page area, 2 pixel accent line in `rgba(var(--accent-rgb), .6)`, white in
  high contrast). `syncLayout()` unhides it only when `state.sideBySide` is set, `sideBySide.fullscreenId` is empty
  and no overlay is open, so it lines up with the gap between the two page views and hides while a
  pane is in full screen.
- **Advanced Mode (`lib/adv-main.js`):** adds `isMultiViewActive()` and `stopMultiView()` (clears
  `S.multi.active`, saves, emits `multi`, re-applies layout and broadcasts) and calls the new
  `ctx.onMultiViewActive()` hook from `multiSet` when MultiView becomes active, so Side By Side and
  MultiView never fight over the page area.
- **Full-screen Escape (`main.js`):** `handleFullscreenEscape(_event, input)` runs on
  `before-input-event` for every tab `webContents` and for `win.webContents`. When the window is
  full screen, the input is an Escape key down, and no tab is in HTML5 full screen
  (`tab.htmlFullscreen`, tracked with `enter-html-full-screen` / `leave-html-full-screen`), it calls
  `win.setFullScreen(false)`, which returns the window to its standard size with the earlier bounds.
  It never calls `preventDefault()`, so dialogs and pages still receive Escape. HTML5 video full
  screen is left to Chromium, which exits video full screen on the first Escape and returns the
  window to normal.
- **Tests and docs:** `test/unit.test.mjs` adds 2 tests (70 in that file, 132 in
  `npm run test:unit`) for the helpers (including the private/normal pairing rule) and the wiring
  (including the pane full-screen layout). `test/e2e.mjs` adds steps 44 and 45 (46 checks): Side By
  Side (submenu labels, equal panes with the 6 pixel gap and visible divider, pane focus and
  address bar, Stop Side by Side, a new right tab with the address bar and a second page loaded
  beside the first, HTML5 full screen from the right pane filling the page area and returning to
  the split on Escape, and ending the split with a normal New Tab) and Escape leaving full screen
  (from a page, from HTML5 full screen with a real click, and from the toolbar). Tests pass
  in the development app and in `dist/win-unpacked/Satrine Browser.exe`; new unit count, E2E
  count, artifacts, clean zip, feed, installer check and the packaged extra suites are in
  `docs/TESTING.md` sections 1, 1u, 3 and 4; README, `docs/RELEASE_NOTES.md` and
  `docs/MOCK_RUN_README.txt` describe the
  new features.
- **Audit fixes (after the first build with Side By Side):** an independent review of the first build found
  that HTML5 full screen from a split pane left the pane at half width (fixed with
  `sideBySideFullscreenId()` and the full-bounds branch in `applySideBySideBounds()`, plus the
  `enter-html-full-screen` / `leave-html-full-screen` layout re-apply, `fullscreenId` in the state
  snapshot, the divider rule and the step 44 check); that private and normal tabs could be paired
  (fixed in `sideBySideCandidates()` and `startSideBySide()`); and doc inaccuracies (split ending
  on any new foreground tab, reaching the page menu on YouTube, the `sideBySideCandidates`
  signature and the Escape order). The build was rebuilt, retested and republished under the same
  version with `--force`.
- **Known limits:** the automated E2E check uses local loopback pages, not real YouTube; real
  YouTube was checked separately (section 18). Side By Side is two panes in one window (no
  drag-and-drop between panes, and each pane keeps the normal tab tools).

## 16. Back up my Satrine, Restore my Satrine and the Password Vault backup (added December 23, 2026)

Satrine 1.5.0 adds a one-file backup and restore for the user's own data and a separate,
password-protected Password Vault backup.

- **Scope:** **Back up my Satrine** and **Restore my Satrine** cover bookmarks (each bookmark keeps
  its `onHome` homepage favorite flag), history, notes (`notes.json`), reminders (`reminders.json`)
  and settings. The Password Vault is deliberately not in that file; it has its own **Back up
  vault...** / **Restore vault backup...** in the unlocked vault, locked with a backup password the
  user chooses.
- **Data out:** `lib/satrine-backup.js` builds the `satrine-backup` JSON envelope (`app`, `kind`,
  `version: 1`, `exportedAt`, `appVersion`, `vaultIncluded: false`, `counts`, lists and settings).
  `SETTINGS_SKIP_KEYS` (plus any `themeBackground*` key) keeps machine-only settings out:
  `firstRunComplete`, `welcomeSeen`, `voicePermissionGranted`, `extensionPaths`, `trustedSites`,
  `torEnabled`, `vpnEnabled`, `themeBackground`, `themeBackgroundName`, `themeBackgroundVersion`,
  `downloadDir`, `torrentSaveDir`. There is no passwords field and no vault file is ever read by
  `createSatrineBackup()`.
- **Restore behaviour:** `restoreSatrineBackupFromFile()` caps the file at 25 MB, validates it with
  `parseBackup()` (plain messages for wrong app, kind, version, damaged shape or empty file) and
  asks for confirmation with a native box that shows the backup date, what the file holds and that
  saved passwords are not changed. The merge never deletes: `mergeBookmarksForRestore()` adds
  missing bookmarks and restores favorite flags, `mergeHistoryForRestore()` adds missing visits
  newest first with a 5,000 cap, `mergeNotesForRestore()` / `mergeRemindersForRestore()` skip
  existing ids and identical content, and `applySatrineBackup()` applies only valid values through
  `pickRestorableSettings()` + `sanitizeSettingValue()` + one batched
  `applySettingValue(..., { record: false, batch: true })` pass, then saves once, applies
  theme/text/explain updates and broadcasts once (same pattern as `restoreDefaultSettings()`).
  The result toast lists what came back and counts only the settings whose value changed, so a
  second restore of the same file reports 0 settings. Repeating the same restore adds nothing twice.
- **Vault backup crypto:** `encryptVaultBackup()` takes the decrypted logins from the new
  `PasswordStore.listForBackup()` (password and one-time code key included; the normal `list()`
  still returns only a boolean) and writes a `vault-backup` envelope: AES-256-GCM with a 32-byte
  key from `crypto.scryptSync(password, salt, 32, { N: 16384, r: 8, p: 1 })`, 16-byte random salt,
  12-byte random IV, GCM authentication tag, authenticated additional data
  `satrine-vault-backup:vault-backup:1`. The plaintext is `{ entries }` with only `site`, `host`,
  `username`, `password`, `category` and `totp`. The backup password must be at least 8
  characters and typed twice in the dialog; the default file is
  `Documents\satrine-vault-backup-YYYY-MM-DD.vault` (mode 0600).
- **Vault restore:** `vault:backupExport` and `vault:backupImport` require the unlocked vault
  (`requireVaultUnlocked`) and a trusted sender; the import caps the file at 5 MB,
  `decryptVaultBackup()` validates the envelope before deriving the key and accepts only the
  scrypt parameters Satrine writes (N=16384, r=8, p=1, key length 32), so a crafted file cannot
  make scrypt use huge memory or CPU time; a wrong password or a changed ciphertext or tag fails the GCM check and
  returns the plain message "That password cannot open this vault backup." A plain export or a
  Satrine backup is refused as "not a Satrine vault backup". `planVaultRestore()` adds missing
  logins and updates a login with the same host and user name only when its password, one-time
  code key, site name or category changed; other logins stay. The existing plain **Export file...** / **Import file...**
  are unchanged, so plain CSV/JSON export is still available with its warning.
- **UI:** Settings → About Satrine has a **Back up and restore** section
  (`#settings-section-backup`, same `about` category, so the 16 category buttons and the existing
  settings-search checks are unchanged) with **Back up my Satrine**, **Restore my Satrine** and
  **Open Password Vault**; the Help menu has the same two backup items. The unlocked vault toolbar
  has **Back up vault...** and **Restore vault backup...** with inline forms; client-side checks
  reject a short or mismatched backup password before the file dialog, and server errors appear in
  the dialog's `.form-error` block. The typed backup passwords stay in the form when a background
  status update redraws the dialog and after a short-password or mismatch error
  (`vaultBackupDraft`), and are cleared when the form closes, cancels or saves. Cancel closes the
  vault backup form and keeps the vault as it was. Results are shown as toasts that list counts;
  the vault backup and restore toasts come from the main process only (one toast per action).
- **Tests and docs:** `test/unit.test.mjs` adds 3 tests (73 in that file, 135 in
  `npm run test:unit`): the backup/restore round trip including skipped settings and repeat
  merges, the vault backup round trip (hidden plaintext, right password, wrong password, one-byte
  tamper, wrong file kinds, short password, merge plan, PasswordStore round trip with a one-time
  code key, changed site name or category, other scrypt parameters refused), and wiring checks.
  `test/e2e.mjs` adds vault backup checks inside step 21 (short and
  mismatched password rejected, locked file hides logins, plain export refused, deleted login
  restored only with the right password) and a new step 46 (backup file contents, Open Password
  Vault button, Help menu backup and restore, removed data and changed settings restored, later
  data kept, Cancel changes nothing, second restore adds nothing and reports 0 settings); the
  suite has 47 checks (closing the last tab is step 47). Tests pass in the
  development app and in `dist/win-unpacked/Satrine Browser.exe` (the packaged suite passed on a
  rerun after a step 18 external Tor check timeout); unit tests
  135/135; packaged extra suites (Welcome 5/5, Remember Me 3/3, Satine 9/9, Advanced 21/21, Quick
  Shortcuts 10/10, New Tab overflow passed), standalone smoke passed and the installer check 38/38
  are in `docs/TESTING.md` sections 1, 1v, 3 and 4. Version 1.5.0 in `package.json` /
  `package-lock.json`; README, `docs/RELEASE_NOTES.md` and `docs/MOCK_RUN_README.txt` describe the
  feature. Feed v1.5.0 rebuilt with `--force` and verified with the embedded key (published
  2026-12-23T07:20:28.990Z, installer 140,908,537 bytes, SHA-256 `84b9353a…`). The final artifacts
  were rebuilt and re-checked after the follow-up fixes below (unit 135/135, dev and packaged E2E
  47/47, packaged extras, standalone smoke, installer check 38/38, clean zip 140,900,160 bytes,
  SHA-256 `8490cf49…`).
- **Audit pass:** an audit after the first 1.5.0 build named the scrypt cost accepted from a
  crafted backup file as the main gap; the fixes above (scrypt parameters fixed to the exported
  values, changed-only settings count, vault restore of site name and category, one vault toast,
  Cancel closing the form) were applied, unit tests (135/135), dev and packaged E2E (47/47),
  packaged extras, standalone smoke, installer check (38/38), the build, clean zip and feed were
  repeated, and the stale test counts and step numbers in README and docs were corrected.
- **Welcome page Bring your data check (first-run browser import):** the Welcome page step from section 1n of `docs/TESTING.md` was already in the source and the 1.5.0 build. An audit pass on the December 23 check named two gaps, both fixed: a profile with only settings was listed, ticked and counted in "from N profiles" in the Welcome step even though the step never imports settings (`app/welcome.js` now counts bookmarks, history and saved passwords only, so such a profile shows **Empty**, stays unticked and its checkbox is disabled), and `importBrowserProfiles()` reported the requested id count instead of the profiles found (`main.js` now returns `profileSources.length`). `test/welcome-e2e.mjs` step 3 now uses five fixture profiles (Chrome, Edge, Firefox and Opera with data, plus a settings-only Chromium profile), covers saved passwords from Chrome and Edge (Windows DPAPI) and Firefox (`key4.db` + `logins.json`), checks that settings stay unchanged, and follows the real first-run order: the consent import runs before any vault lock exists, writes three encrypted logins to `passwords.json`, and the lock is set up afterwards.  Results: unit tests 135/135; dev and packaged E2E 47/47 on the first attempt; Welcome E2E 5/5 in the development app and in the packaged build (import step 2334 ms and 2307 ms); packaged extras (Remember Me 3/3, Satine 9/9, Advanced 21/21, Quick Shortcuts 10/10, New Tab overflow) and standalone smoke passed; installer check 38/38 with the installed asar equal to the build asar; artifacts rebuilt (installer 140,908,537 bytes, SHA-256 `84b9353a…`), clean zip rebuilt (140,900,160 bytes, SHA-256 `8490cf49…`) and the v1.5.0 feed replaced with `--force` and verified (published 2026-12-23T07:20:28.990Z).
- **Follow-up fixes (inline check E2E and backup form):** the E2E check for the Add/Edit login form
  and the generator now also covers **Generate** in the Edit form and saving a login while weak and
  reused warnings show (a warning never blocks saving). The vault backup and restore forms keep
  typed passwords across dialog redraws (`vaultBackupDraft` in `app/renderer.js`), so a late
  background status update (for example `refreshVaultHello()` after `loadVaultStatus()`) no longer
  clears a half-typed backup password; the E2E asserts the typed values stay after the mismatch
  error. Step 46's backup-file reads wait for complete JSON after the app's async file write.
- **Known limits:** the tests use mocked native file dialogs; restoration on a second computer or
  Windows account, OneDrive-synced Documents folders, a Windows Hello-only vault unlock and
  restored settings after a restart were not checked by automation. The vault backup password is
  independent of the master password (the user may choose the same one); forgetting the backup
  password means the `.vault` file cannot be opened.


## 17. Final Easy Mode and Advanced Mode review and homepage Control Center button (added December 23, 2026)

A final review of the Easy Mode and Advanced Mode features, plus a Control Center button on the
New Tab homepage that is shown in Advanced Mode only.

- **Homepage button:** `app/newtab.html` adds `.adv-home-bar` / `#newtab-advanced-button`
  ("Control Center") above the logo (later the button moved to the bottom-left corner of the
  homepage; section 33). CSS shows the bar only under `html.mode-advanced`, the class
  the preload sets from `a11y.experienceMode`; in Easy and Standard Mode the bar is
  `display: none`, so the button is hidden and not keyboard reachable. `app/tab-preload.js` binds
  the click (only when `mode-advanced` is present) and sends `newtab:action` `advanced`.
  `main.js` maps `advanced` to the `open-advanced` command after `showMain()`, and
  `app/advanced.js` `openTool('center')` opens the Control Center with all 15 tools (it refuses
  when Advanced Mode is off). Style follows the theme, high contrast, reduced motion and
  interface scaling rules.
- **New Tab scroll and focus fix:** the search input's HTML `autofocus` attribute scrolled the
  homepage to the bottom on some loads while the dashboard cards appeared (also present in the
  previous build). The attribute is removed and the preload focuses the search input with
  `focus({ preventScroll: true })`, so New Tab opens at the top with the search box ready.
- **Leaving Advanced Mode:** `main.js` `applySettingValue()` stops a live MultiView layout
  (`advanced.stopMultiView()`) when `experienceMode` changes away from `advanced`; saved MultiView
  layouts stay. `app/advanced.js` now closes any open `adv-*` panel whenever Advanced Mode is off
  (the old `lastMode` check was bypassed by the MutationObserver, so an open panel could stay
  open in Easy or Standard Mode). The dead `lastMode` variable was removed.
- **Docs:** `README.md` now lists the real eight Easy Mode bar buttons (Back, Forward, Home,
  Refresh, Search, Bookmarks, Downloads, Help), removes the wrong `Ctrl+Alt+P` shortcut from the
  how-to-open list, and lists the homepage Control Center button; `docs/ADVANCED_MODE.md` lists
  the homepage button and the mode-switch behaviour.
- **Tests:** `test/e2e.mjs` Easy Mode New Tab check (button element present, hidden, label,
  `scrollY` 0, search box focused) and Advanced Mode checks (button visible with label, tooltip
  and accessible name, near the top, `scrollY` 0, search focused; click opens
  `data-adv-tool="center"` with 15 tabs; hidden again in Standard Mode). `test/advanced-e2e.mjs`
  Modes step: New Tab button visible in Advanced, clicks open the Control Center with 15 tools,
  hidden in Easy and Standard, hidden again in Advanced; MultiView started and the panel left
  open, then Easy Mode closes the panel and stops MultiView; Standard keeps MultiView stopped;
  MultiView starts again in Advanced.
- **Results:** unit 135/135, dev E2E 47/47, dev Advanced 21/21, packaged suites and installer
  check on the rebuilt 1.5.0 artifacts (see `docs/TESTING.md`).

## 18. Real YouTube Side By Side check (added December 23, 2026)

The Side By Side feature (section 15) was checked with two real YouTube watch pages playing at
the same time in a temporary Playwright probe (details and numbers: `docs/TESTING.md` section 1x).

> Later change (section 21): an HTML5 full-screen video (a video player's own full-screen button)
> now fills the whole screen and hides the Satrine toolbar; `Esc` brings the toolbar back and
> returns to the split. The page-area and 128 px toolbar wording below describes the checked build
> before that change.

- **Setup:** direct route (Tor and Free VPN off), default ad and tracker blocking; Big Buck Bunny
  60fps 4K in the left tab and Rick Astley - Never Gonna Give You Up (4K Remaster) in the right
  tab; Side By Side started from a real right-click on the page (outside the player) and the
  submenu entry for the second tab. Both videos were unmuted at 35% volume.
- **Videos at the same time:** both videos kept playing in the split with sound: time advanced on
  both during the sample, decoded audio bytes rose, neither was muted, and
  `webContents.isCurrentlyAudible()` was true for both tabs. Starting the second video did not
  pause the first.
- **Player full-screen button:** clicking YouTube's own full-screen button in either pane made the
  window full screen and gave the clicked pane the whole page area (equal to the page slot), hid
  the other pane and the divider, and put YouTube into its own full screen; the YouTube player
  filled the page area and the 16:9 video stayed centered in its shape. Both videos kept playing
  with sound while one pane was full screen (including the hidden pane).
- **Escape:** one Escape returned from full screen to the same split: equal halves, divider shown,
  window back to its standard size, both videos still playing with sound.
- **Results:** 53 of 53 checks passed on the development app and, on a second run, on
  `dist/win-unpacked/Satrine Browser.exe`. The first packaged run stopped on YouTube's own error
  screen ("Something went wrong. Refresh or try again later.") at about 43 s on one video; the
  next run passed at the same point.
- **Limits:** sound was checked from player state and `isCurrentlyAudible()`, not by listening.
  During full screen the Satrine toolbar stays at the top of the full-screen window (128 px) and
  the pane fills the page area below it, as in a single tab; a 16:9 video is centered with black
  side bars in the wider area. YouTube over Tor or the Free VPN, signed-in accounts, other window
  sizes and interface scales were not checked. No application code changed for this check.

## 19. Side By Side main-process module refactor (added December 23, 2026)

> Later change (section 21): `refresh(tabId)` was removed and the HTML5 full-screen page layout moved
> into `main.js` `applyLayout()` (before the split layout); the split module now only reports the
> full-screen pane in `snapshot()`. The module description below is the state after this refactor.

The Side By Side main-process logic moved out of `main.js` into `lib/side-by-side-main.js`
without behavior changes.

- **New module (`lib/side-by-side-main.js`):** `createSideBySide(ctx)` holds the
  `{leftId, rightId}` split state and returns the actions `main.js` calls: `snapshot()`,
  `clear()`, `stop()`, `start(leftId, rightId)`, `openNewTabBeside(tab)`, `buildMenuItem(tab)`
  (the **Side By Side** page context submenu), `applyBounds()`, `refresh(tabId)`, `isPane(id)`,
  `onTabCreated()`, `onTabActivated(id)` and `onTabClosed(id)`. The pane bounds, the HTML5
  full-screen pane rule, the overlay rule, the MultiView guard, the refusal notices, the submenu
  labels and the log lines are unchanged from section 15. `main.js` keeps the thin calls
  (`sideBySide.snapshot()`, `sideBySide.applyBounds()` in `applyLayout()`,
  `sideBySide.buildMenuItem(tab)`, `sideBySide.refresh(tab.id)` on the HTML5 full-screen
  events, the `focus` handler, `createTab`, `closeTab`, `activateTab` and the
  `onMultiViewActive` hook) and still owns `handleFullscreenEscape` and `tab.htmlFullscreen`.
- **Unused helper exports removed (`lib/side-by-side.js`):** only `SIDE_BY_SIDE_GAP`,
  `sideBySideRects`, `sideBySideCandidates`, `sideBySideMenuItemLabel` and `splitSideForTab`
  are exported now. `SIDE_BY_SIDE_TITLE_MAX`, `SIDE_BY_SIDE_MENU_LIMIT`, `cleanPaneTitle` and
  `normalizeSplit` stay private to the file, the private `cleanPaneTitle(title, url)` no longer
  takes the unused `max` argument, and the unused `splitPartnerId` helper was deleted.
- **Duplicate layout work with MultiView:** `stopMultiView` in `lib/adv-main.js` now takes
  `{ relayout = true } = {}`. The mode-switch call in `applySettingValue` is unchanged
  (`advanced.stopMultiView()` still lays out and broadcasts). When Side By Side starts while
  MultiView is active, `start()` calls `advanced.stopMultiView({ relayout: false })`: MultiView
  turns off and emits its `multi` event, then the split sets itself and runs its one
  `applyLayout()` and `broadcast()` pass. Before, the MultiView stop ran a normal layout and a
  broadcast in between, so the page area was laid out twice and an intermediate state (MultiView
  off, no split) was broadcast before the split layout.
- **Tests and docs:** `test/unit.test.mjs` updates the Side By Side helper test (export surface,
  plus the title rules through the exported helpers), updates the wiring test for the new module
  and the removed inline functions, and adds a `createSideBySide` test with a fake context
  (start, refusals, same-pair activation, pane layout, HTML5 full screen, overlay, the MultiView
  handoff with one layout pass, the MultiView guard, the split-ending rules, the submenu entries
  and clicks, and a new tab beside with private/container carry-over). Unit tests: 136 of 136.
  End-to-end and Advanced results are in `docs/TESTING.md` section 1y. The packaged artifacts in
  `dist` were built before this refactor and were not rebuilt for it at that point; the end-to-end
  checks ran against the development app. Later rebuild: section 23.

## 20. Advanced Mode Side By Side step while MultiView is active (added December 23, 2026)

`test/advanced-e2e.mjs` now has a step 15 that starts MultiView, starts Side By Side from the page
context menu, and checks that MultiView is off and the split is laid out. No application code
changed.

- **Test server:** `/split-left` (“Split Left Page”) and `/split-right` (“Split Right Page”) were
  added to the local `names` map so the two tabs and their submenu labels are unique.
- **Step 15 ("Side By Side from the page menu while MultiView is active: MultiView turns off and
  the split fills the page area"):** opens the two pages, starts MultiView from the MultiView tool
  with the `2v` layout, sets pane 1 and pane 2 to the two new tabs through the pane selectors,
  closes the panel, checks MultiView is active, and checks that both MultiView pane views are
  visible at their pane positions. It patches `Menu.buildFromTemplate` (the same approach as the
  E2E Side By Side step), right-clicks the left pane page, checks that the **Side By Side**
  submenu has **Put “Split Right Page” on the Right** and no **Stop Side by Side**, and clicks
  that entry. It then checks `state.sideBySide` (`leftId`, `rightId`, `fullscreenId: null`), the
  active tab, `advState().multi.active === false`, the hidden `#adv-multibar`, the divider, two
  visible views with equal widths and heights that fill the page area and sit 6 px apart, and
  both loaded pages. It closes the two test tabs and checks that `sideBySide` is null and the
  split test tabs are gone; `finally` restores the menu builder and repeats the tab close only
  as a fallback when a check failed.
- **Results:** `npm run test:advanced` (development app): two runs passed 22/22 steps,
  `EXIT=0`, no renderer errors (new step 2,370 ms on the first run and 2,331 ms on the final
  run after a small teardown and precondition check were added; final run MultiView step
  10,714 ms, Modes step 1,225 ms).
- **Docs:** `docs/TESTING.md` section 1z and the section 1 results and 1a tables, the README test
  list and commands, `docs/ADVANCED_MODE.md` and `docs/ADVANCED_DEVELOPMENT_TRACKER.md` show the
  new 22-step count. The packaged build in `dist` predated the section 19 refactor and was not
  rerun for this step at that point; later rebuild: section 23.

## 21. HTML5 full-screen video fills the whole screen and hides the Satrine toolbar (added December 23, 2026)

A page in HTML5 full screen (a video player's own full-screen button) now fills the whole window and
covers the Satrine title bar and toolbar, in a single tab, a Side By Side pane and a MultiView
pane; one Escape returns the window to its standard size, brings the toolbar back and restores the
normal layout or the split. Before this change the title bar and toolbar stayed visible at the top
of the full-screen window and the page used the area below them (section 15 and the 128 px note in
section 18).

- **Window and layout (`main.js`, one owner):** new `htmlFullscreenTab()` (the tab with
  `tab.htmlFullscreen` whose `webContents` is alive) and `applyHtmlFullscreenLayout(tab)` (its view
  gets `{ x: 0, y: 0, width, height }` from `win.getContentBounds()`, visible unless an overlay is
  open; every other tab view is hidden). `applyLayout()` now runs: the full-screen tab check
  first, then `sideBySide.applyBounds()`, then `advanced.applyLayout()`, then the normal
  active-tab layout. The full-screen page view therefore covers the whole window in a single tab,
  a Side By Side pane and a MultiView pane, and the split and MultiView states stay, so leaving
  full screen restores the split, MultiView or the single tab. `enter-html-full-screen` /
  `leave-html-full-screen` set `tab.htmlFullscreen`, call `applyLayout()` and `broadcast()`. The
  window resize handler (also fired when the window goes full screen and comes back) re-runs
  `applyLayout()`. `handleFullscreenEscape` now uses `htmlFullscreenTab()` instead of its own loop
  (it still ignores Escape while a tab is in HTML5 full screen, so Chromium's own exit runs and
  returns the window to normal). `main.js` is 8,223 lines (380,203 bytes, CRLF).
- **Side By Side module (`lib/side-by-side-main.js`):** the full-screen pane branch and
  `refresh(tabId)` were removed. `fullscreenId()` stays and only feeds `snapshot()` (the renderer
  hides `#side-divider` while it is set); `applyBounds()` always lays out the equal panes and
  keeps the split state while a pane is in full screen. The file is 207 lines (7,087 bytes).
- **Renderer (`app/renderer.js`):** no change; `#titlebar`, `#toolbar` and `#page-slot` keep their
  layout and the page view is drawn over the whole window while a page is in HTML5 full screen.
- **Tests and docs:** `test/unit.test.mjs` (136 of 136 in `npm run test:unit`; 74 in that file)
  updates the wiring test (new handlers, `htmlFullscreenTab()` / `applyHtmlFullscreenLayout()`,
  the full-screen check first in `applyLayout()`, `handleFullscreenEscape` using the helper, and
  the module no longer having `refresh` or `getContentBounds`) and the `createSideBySide` test (a
  pane with `htmlFullscreen` set is reported as `fullscreenId` in `snapshot()` while
  `applyBounds()` keeps the equal split bounds). `test/e2e.mjs` steps 44 and 45 now check the
  window full screen and the view filling the whole window content area at (0, 0), covering the
  title bar and toolbar
  rectangles (2 px tolerance for fractional CSS pixels), and after Escape the standard window size,
  the visible toolbar and the restored split (step 44) or page area below the toolbar (step 45).
  Results, the screen-capture check and limits are in `docs/TESTING.md` section 1aa: the updated
  steps 44 and 45 passed on the development app in a focused copy of the suite after the
  single-owner refactor (3 of 3 checks; 2,381 ms and 1,181 ms; exit 0); temporary probes on the
  development app also checked a single tab, a Side By Side pane and a MultiView pane (started
  with `multiSet` `2v`) in full screen with screen captures; `npm run test:advanced` passed 22 of
  22 (MultiView 10,800 ms, Side By Side from the page menu 2,309 ms, Modes 1,229 ms); the complete
  `npm run test:e2e` did not complete in that session because the live AI step failed on external
  provider refusals (HTTP 403 / rate limit) and three runs without that step stopped at different
  unrelated existing checks. The packaged builds in `dist` predated this change and were not
  rebuilt or rerun at that point; later rebuild: section 23. `README.md` describes the new
  full-screen behavior, and sections 1u, 1x and 1y of `docs/TESTING.md` and sections 15, 18 and
  19 of this file carry a note that points to the change.

## 22. Shared Side By Side E2E helpers (added December 23, 2026)

The page-menu and layout test helpers that the Side By Side steps of `test/e2e.mjs` (step 44) and
`test/advanced-e2e.mjs` (step 15) had each copied now live in one shared file. No application code
changed. Later cleanup (section 27): `resetPageMenu()` was merged into `rightClickPage()`, the
submenu helpers were simplified and renamed to `sideBySideSubmenu()` / `clickSubmenu(needle)`
(same checks), unused captured-menu fields were dropped, and the helper now returns 8 functions;
the checks are unchanged.

- **New file (`test/side-by-side-helpers.mjs`):** `createSideBySideHelpers({ app, page, waitFor })`
  returns `viewInfo()` (main-window child views as `{ url, visible, bounds }`), `slotInfo()`
  (`#page-slot` rectangle and divider state), `waitForSplitLayout(leftPart, rightPart)` (wait for
  the divider and two visible views, then check equal halves of the page area), `capturePageMenu()`,
  `resetPageMenu()`, `restorePageMenu()` (one `Menu.buildFromTemplate` wrapper that records the
  page context menu on `globalThis.__sxsPageMenu` and still builds the real menu so Electron
  validates it), `rightClickPage(part, { x = 600, y = 300 } = {})` (focus plus a real right-click),
  `menuSubmenu(top)` and `clickSubmenu(top, needle)`.
- **Test files:** `test/e2e.mjs` step 44 (layout checks through `waitForSplitLayout`) and step
  45's `viewInfo` use the shared helpers (step 45 keeps its own full-screen Escape helpers).
  `test/advanced-e2e.mjs` step 15 uses the same helpers with the right-click at 120,120, drops its
  local copies and its own menu patch, and restores the menu in `finally`.
- **Results (`docs/TESTING.md` section 1ab):** `npm run test:advanced` passed 22 of 22 steps
  (MultiView 10,739 ms, Side by Side from the page menu 2,218 ms, Modes 1,192 ms; exit 0);
  `npm run test:e2e` passed all 47 checks (exit 0); `npm run test:unit` passed 136 of 136. The
  packaged build was rebuilt and rerun later (testing: `docs/TESTING.md` section 1ac; audit:
  section 23). `README.md` lists the new helper file.

## 23. Packaged rebuild with sections 19-22 and packaged end-to-end runs (added December 23, 2026)

The packaged outputs in `dist` were rebuilt from the final source (the Side By Side main-process
module refactor in section 19, the full-screen video change in section 21, the 22-step Advanced
test suite from section 20 and the shared end-to-end test helpers from section 22), and the
end-to-end suites were rerun against the packaged build. No application source changed.

- **Builds:** `npm run dist`, `npm run portable`, `npm run standalone` and
  `python scripts/make-clean-zip.py` all exited 0 (December 23, 2026, 13:19-13:25 local time).
  `dist/win-unpacked/resources/app.asar` is 63,415,048 bytes with SHA-256
  `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f` (same in the portable
  folder); `docs/TESTING.md` section 1ac lists all rebuilt artifacts with sizes and hashes.
- **Content check:** `docs/TESTING.md` section 1ac has the asar entry count and the matching
  source files, full-screen and `lib/side-by-side-main` checks.
- **Packaged runs (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`):**
  `npm run test:advanced` passed 22 of 22 steps (exit 0); `npm run test:e2e` passed all 47 checks
  (exit 0); `npm run test:standalone` passed on the rebuilt standalone exe (exit 0). Key timings
  are in `docs/TESTING.md` section 1ac. Afterwards the installer default-folder check passed
  (38/38, section 24) and the other packaged end-to-end scripts passed (Quick Shortcuts 10/10,
  Satine 9/9, Welcome 5/5, Remember Me 3/3, New Tab overflow; section 25).
- **Not rerun on the new build:** the portable folder end-to-end run (later passed on the second
  build; section 26) and the real-network YouTube probe. The section 1 table in
  `docs/TESTING.md` marks the older packaged results as belonging to the previous 1.5.0 build
  (03:07).

## 24. Installer default-folder check on the rebuilt 1.5.0 installer (added December 23, 2026)

`npm run test:installer` ran on the rebuilt `dist/Install Satrine.exe` (SHA-256
`c0f064210de124663ab62dd77673be1367e159ebf90693144b9f8b8c74444a44`). It installed over the earlier
1.5.0 build in the default per-user folder `%LOCALAPPDATA%\Programs\Satrine Browser` and left the
rebuilt build installed for the current user. No application source or test files changed in this
step.

- **Result:** exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  `INSTALLER DEFAULT FOLDER CHECK PASSED`. The installed `resources\app.asar` SHA-256 is
  `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f`, equal to the built asar
  (the previous installed asar was `8109ee11…`).
- **Checks:** 38 of 38 passed (installed files and engines, asar hash, version info, shortcuts,
  uninstall entry, launch through the Start Menu shortcut, clean close and temp folder removal);
  the full list is in `docs/TESTING.md` section 1ad.
- **Docs:** `docs/TESTING.md` section 1ad, the section 1 results table and section 4 record the
  run; the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` installer row is updated.

## 25. Other packaged end-to-end scripts on the rebuilt 1.5.0 build (added December 23, 2026)

With `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`, the remaining packaged end-to-end
scripts ran after the installer check and all passed with exit 0. No application source or test
files changed.

- **Quick Shortcuts** (`npm run test:quick-links`): 10 of 10 steps (19 s).
- **Satine search engine** (`npm run test:satine`): 9 of 9 steps (11 s).
- **Welcome launch paths** (`npm run test:welcome`): 5 of 5 steps over three launches (13 s).
- **Remember Me restart** (`npm run test:remember`): 3 of 3 steps over three app starts (11 s).
- **New Tab overflow** (`node test/newtab-overflow.mjs`): 25 of 25 checks passed,
  `NEWTAB_OVERFLOW_FAILS=0`, window reported as the packaged build (3 s).
- **Not checked:** the portable folder end-to-end run (later passed on the second build; section
  26) and the real-network YouTube probe. `docs/TESTING.md` section 1ae has the step timings and
  details; the section 1 table and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 26. Second packaged rebuild, standalone smoke and portable folder end-to-end (added December 23, 2026)

The installer, portable zip and standalone exe were built again from the same source as section
23 (the full-screen video and Side By Side code were already in the first rebuild; the app.asar
is byte-identical, SHA-256 `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f`).
The first build's hashes are in section 23; the new hashes, sizes and the asar content check are
in `docs/TESTING.md` section 1af (`Install Satrine.exe` SHA-256 `f5460ba3…0eef`, portable zip
`e882e55b…7316`, standalone exe `e5edfa2a…b725`).

- **Builds:** `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable` and
  `npm run standalone` all exited 0 (December 23, 2026, 14:15:59-14:22:19 local time).
- **Standalone smoke test (`npm run test:standalone`):** STANDALONE SMOKE TEST PASSED, exit 0,
  on the new standalone exe.
- **Portable folder end-to-end (`SATRINE_E2E_PORTABLE=1`):** the first run failed at step 40
  because the test expected a Settings Install update button in portable mode. Portable mode
  intentionally blocks in-place install and tells the user to run the downloaded installer by
  hand (`README.md`); `test/e2e.mjs` was changed to check that portable message and the missing
  buttons (app code unchanged). The second run passed all 47 checks, exit 0 (4 min 8 s), and
  the test removed the portable data folders.
- **Packaged end-to-end (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e`):**
  passed all 47 checks, exit 0, on the new win-unpacked exe (3 min 53 s); a first attempt stopped
  before step 1 with an `electron.launch` 60 s timeout and the retry passed. The packaged branch
  of the changed update step is verified.
- **Known wording issue (not changed then):** in portable mode the toast after the Settings
  Download update button said "Update downloaded and checked. You can install it now."
  (`app/renderer.js` line 3063) although in-place install is unavailable; app code was not
  changed in this rebuild. Fixed later in section 28.
- **Not checked on the second build:** the installer default-folder check (not rerun on the new
  installer; same asar; section 24 covers the first rebuild), the other packaged scripts from
  sections 25 and 1ae (same asar), the development branch of the changed update step, and the
  real-network YouTube probe. **Later:** the section 29 run installed the section 28 build over
  this copy.
- **Docs:** `docs/TESTING.md` sections 1af, 1ac, 1ae, the header and the section 1 table record
  the run; the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 27. Side By Side helper cleanup (added December 23, 2026)

`test/side-by-side-helpers.mjs` was reviewed and simplified without changing what the two Side
By Side steps check. No application code changed.

- **Helper:** `resetPageMenu()` was cut (now `rightClickPage()` clears the recorded menu itself),
  the unused built-menu handle and the never-read captured-menu fields were dropped,
  `menuSubmenu()` was renamed to `sideBySideSubmenu()` and, with `clickSubmenu(needle)`, targets
  the Side By Side submenu directly (the label argument was removed from both steps' calls), and
  `rightClickPage(part, x, y)` takes coordinates directly. The helper returns 8 functions instead
  of 9 and is 6,985 bytes (117 lines; was 7,319 bytes, 119 lines).
- **Checks:** `test/e2e.mjs` step 44 and `test/advanced-e2e.mjs` step 15 keep the same assertions
  and waits as before (28 + 9 assertions; 19 + 9 waits); `waitForSplitLayout` keeps its 8 layout
  assertions. `docs/TESTING.md` section 1ag lists the checks and results.
- **Results (`docs/TESTING.md` section 1ag):** `npm run test:advanced` passed 22 of 22 steps
  (step 15 2,484 ms; exit 0); `npm run test:e2e` passed all 47 checks (exit 0; step 44 2,593 ms,
  step 45 1,224 ms); `npm run test:unit` passed 136 of 136.
- **Not checked:** the packaged build was not rerun after this test-only cleanup (section 26 ran
  the same steps with the earlier helper); the real-network YouTube probe was not rerun.

## 28. Portable update toast fix, rebuild and packaged checks (added December 23, 2026)

In portable mode, the toast after the Settings Download update button said "Update downloaded
and checked. You can install it now." although in-place install is unavailable. The wording was
fixed in `app/renderer.js`, the test and docs were updated, and the installer, portable zip and
standalone exe were rebuilt (`docs/TESTING.md` section 1ah).

- **App fix (`app/renderer.js` only):** `UPDATE_TOAST_NORMAL` ("Update downloaded and checked. You
  can install it now.") and `UPDATE_TOAST_PORTABLE` ("Update downloaded and checked. Automatic
  install is not available in portable mode; run the downloaded installer yourself.").
  `runUpdateAction('update-download')` uses `UPDATE_TOAST_PORTABLE` when
  `state.updates.installSupported === false`; the update-bar download path uses the same constant
  (its portable text is unchanged).
- **Test (`test/e2e.mjs` step 40):** after the Settings Download update button, the test waits for
  the download toast. Portable mode checks the portable text and that "You can install it now."
  is absent; packaged and development runs check the exact old text. Step 40 has 54 assertions
  and 19 waits (was 50 and 18).
- **Builds:** `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable` and
  `npm run standalone` all exited 0 (December 23, 2026, 15:20:54-15:27:15 local time). The app
  inside changed: `app.asar` 63,415,302 bytes, SHA-256 `354b5232…439e` (was 63,415,048 bytes,
  `2a06b9b6…780f`). New hashes: `Install Satrine.exe` `6b2e891b…c283d3`, clean zip
  `2513660f…a419`, portable zip `69c218f0…63a3`, standalone exe `bf51b862…e14b`, win-unpacked
  and portable exe `35b7e387…34bf`. Sizes, full hashes and the asar content check are in
  `docs/TESTING.md` section 1ah.
- **Results (`docs/TESTING.md` section 1ah):** `npm run test:unit` passed 136 of 136;
  the portable folder passed all 47 end-to-end checks, exit 0 (3 min 36 s); the standalone smoke
  test passed on the new standalone exe, exit 0 (53 s); the `win-unpacked` packaged app passed
  all 47 end-to-end checks, exit 0 (3 min 35 s, which checks the non-portable toast text).
- **Not checked in this step:** the installer default-folder check and the development app
  end-to-end suite were run later (sections 29 and 30), the other packaged scripts from sections
  25 and 1ae were not rerun, the development app Advanced Mode suite was not rerun after the
  renderer toast fix (run later, section 31), and the real-network YouTube probe was not rerun.
- **Docs:** `docs/TESTING.md` sections 1ah, 1af, the header, the section 1 table and section 2
  step 39 are updated; the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 29. Installer default-folder check on the portable-toast installer (added December 23, 2026)

The requested installer SHA-256 `f5460ba3…700eef` was the second build from section 26 (section
1af of `docs/TESTING.md`). The rebuild for the portable update toast fix (section 28) replaced
`dist/Install Satrine.exe` with SHA-256 `6b2e891b…c283d3` (140,909,753 bytes), and no copy of the
section 26 installer remained. The check ran on the current `dist/Install Satrine.exe` (the
section 28 build). No application source or test files changed in this step.

- **Result:** `npm run test:installer` exited 0 (53 s) with `INSTALL_CHECK_PASS=38`,
  `INSTALL_CHECK_FAILS=0` and `INSTALLER DEFAULT FOLDER CHECK PASSED`; the build stays installed
  for the current user at `%LOCALAPPDATA%\Programs\Satrine Browser`.
- **Install:** silent `/S` with no `/D` switch installed over the section 24 copy. Installed
  `resources\app.asar` SHA-256 changed from `2a06b9b6…780f` to `354b5232…439e`, equal to the
  built asar (section 28); the installed `Satrine Browser.exe` SHA-256 is `35b7e387…34bf`.
- **Checks:** 38 of 38 passed (installed files and engines, asar hash, version info, shortcuts,
  uninstall entry, launch through the Start Menu shortcut, clean close and temp folder removal);
  the full list is in `docs/TESTING.md` section 1ai.
- **Not checked:** the section 26 installer itself (replaced), the other packaged scripts from
  sections 25 and 1ae, the development app end-to-end suite (run later in section 30), the
  development app Advanced Mode suite (run later in section 31), and the real-network YouTube
  probe.
- **Docs:** `docs/TESTING.md` sections 1ai, 1ah, 1ad, 4, the header and the section 1 table record
  the run; the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` installer row is updated.

## 30. Development app end-to-end run after the portable and toast changes (added December 23, 2026)

The portable update-install check change (section 1af of `docs/TESTING.md`, section 26 above) and
the download toast fix (section 28) changed step 40 for non-portable runs. The full end-to-end
suite ran on the development app (`npm run test:e2e`, with no `SATRINE_E2E_EXE` and no
`SATRINE_E2E_PORTABLE`), so step 40 ran its development branch. No application source or test
files changed in this step.

- **Result:** `npm run test:e2e` passed all 47 checks, exit 0 (3 min 50 s; update step 2,440 ms,
  Side By Side 2,988 ms, Escape 1,424 ms, backup and restore 2,985 ms; the live AI step passed in
  2,586 ms on the first attempt).
- **Development branch of step 40:** checks that the download toast is exactly "Update downloaded
  and checked. You can install it now.", that Settings offers Install, and that the update bar
  click tries the install step, is refused ("only be installed from the installed version") and
  keeps **Try install again**.
- **Not checked:** the development app Advanced Mode suite was last run before the renderer
  toast fix (section 27) and was not rerun here (run later, section 31); the other packaged
  scripts from sections 25 and 1ae and the real-network YouTube probe were not rerun.
- **Docs:** `docs/TESTING.md` section 1aj, 1ah, the header and the section 1 table record the run;
  the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` Existing E2E row is updated.

## 31. Development app Advanced Mode suite after the toast fix (added December 23, 2026)

The download toast fix (section 28) changed `app/renderer.js`. The 22-step Advanced Mode suite
then ran on the development app (`npm run test:advanced`, with no `SATRINE_E2E_EXE`), so it
covers the current source after the toast fix (`docs/TESTING.md` section 1ak). No application
source or test files changed in this step.

- **Result:** 22 of 22 steps passed, exit 0 (2 min 0 s; 18:17:49-18:19:49 local time), with no
  renderer errors logged.
- **Step timings:** MultiView 11,034 ms, Side By Side from the page menu while MultiView is
  active 2,356 ms, Modes 1,240 ms, Tracker Intelligence 33,051 ms (the longest step); the full
  list is in `docs/TESTING.md` section 1ak.
- **Not checked:** the packaged build was not rerun with the Advanced Mode suite after the toast
  fix (the packaged Advanced Mode suite last ran on the section 1ac build, before the toast fix;
  the section 28 rebuild ran the end-to-end suite, which checks the packaged toast text); the
  other packaged scripts from sections 25 and 1ae and the real-network YouTube probe were not
  rerun. **Later:** the packaged Advanced Mode suite ran on the rebuilt section 32 build, which
  includes the toast fix and the tool tab change (section 32).
- **Docs:** `docs/TESTING.md` section 1ak, 1ah, 1ai, 1aj, the header and the section 1 table
  record the run; the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` Advanced E2E (dev) row is updated.

## 32. Advanced Control Center tool tabs: all 15 tools visible (added December 23, 2026)

The tool tab bar at the top of the Advanced Control Center and every tool panel was one
horizontal scrolling line, so tools 06–15 needed sideways scrolling. The bar is now a wrapped
grid of tabs: all 15 tools are visible at once, each tab shows its number and name, each tab
tooltip gives the same explanation as the panel header, and a help line under the tabs shows the
explanation for the tab under the mouse or with keyboard focus. The tabs, help line and header
explanation also have readable light colors in the Light theme (`docs/TESTING.md` section 1al).

- **App change:** `app/advanced.css` (`.adv-tabs` is a `repeat(auto-fill, minmax(176px, 1fr))`
  grid with wrapped rows and no `overflow-x`; tile style, number badge, focus ring and active
  highlight; `.adv-tab-help` line; `body[data-theme="light"]:not(.high-contrast)` rules for the
  tabs, numbers, help line and header title and explanation); `app/advanced.js` `frame()`
  (number and name spans plus a `title` tooltip "NN Tool name — explanation" and the
  `#adv-tab-help` line), `updateTabHelp()` (follows keyboard focus first, then hover, then the
  hint) and listeners in `attach()`; `app/renderer.js` (removed the tab bar scroll save/restore
  code; CRLF line endings kept).
- **Audit fixes (same change):** an audit of the first version found that the tabs were
  unreadable in the Light theme (inactive 1.82:1, active 1.17:1), that the explanations were
  hover-only, and that the layout was checked only at 1380 px. All three were fixed: Light theme
  rules, the help line that follows hover and keyboard focus, and a 980 × 720 window check. The
  rest of the tool panel body keeps its earlier colors in the Light theme and was not changed.
- **Tests:** `test/advanced-e2e.mjs` step 3 checks on the Control Center and on each of the 15
  tool panels that the tab bar has no sideways overflow, the tabs wrap into rows, all 15 tabs
  stay inside the bar, dialog and window, no name is cut off, exactly one tab is current, and
  every tab tooltip equals the panel header explanation; it also checks the help line hint, the
  hover explanation for Tracker Intelligence, the keyboard-focus explanation for Cookie Control
  and the return to the hint, the Light theme contrast (at least 4.5:1 for tabs, numbers, header
  explanation and help line) and a 980 × 720 window layout; `test/e2e.mjs` axe-core step adds
  the same fit, inside and tooltip checks; `test/advanced.test.mjs` adds static checks for the
  grid rule, the tooltip text, the number and name spans, the help line wiring and the Light
  theme rules (test count stays 136).
- **Layout (development app, screenshots):** at the 1380 px window the wide Control Center card
  shows 6 columns × 3 rows (177 px tabs) and the tool panels 5 columns × 3 rows (185 px tabs);
  at the 980 px window 4 columns × 4 rows (220 px tabs); no sideways scroll and no cut names at
  either width. Light theme screenshots show light tiles with dark navy text and a readable help
  line.
- **Results on the development app (final source):** `npm run test:unit` 136 of 136;
  `npm run test:advanced` 22 of 22 steps, exit 0 (2 min 0 s; step 4,602 ms; an earlier attempt
  with the audit fixes failed because hover beat keyboard focus in the help line, fixed, rerun
  passed; the first version's run failed once on a missing field in the new test helper);
  `npm run test:e2e` all 47 checks, exit 0 (axe-core step 5,570 ms, update step 2,615 ms).
- **Builds (final build with the audit fixes):** `npm run dist`, `python
  scripts/make-clean-zip.py`, `npm run portable` and `npm run standalone` all exited 0
  (December 23, 2026, 19:37:51-19:45:39 local time). New hashes: `app.asar` 63,417,371 bytes
  `e524445f…b115` (first build of this section `80f377a7…4d70`, before it `354b5232…439e`),
  `Install Satrine.exe` 140,909,833 bytes `cc165e61…9b5d`, clean zip 140,901,478 bytes
  `351f0d20…9117`, portable zip 184,100,165 bytes `d9a56811…faf4`, standalone exe 123,396,015
  bytes `f8da1aba…46f1`, win-unpacked and portable exe 250,990,080 bytes `da471dd3…8f8e`. The
  asar (2,367 entries, no test files) matches the changed source files byte for byte.
- **Checks on the new build (`docs/TESTING.md` section 1al):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0; `win-unpacked` end-to-end all 47 checks, exit 0; portable folder
  end-to-end all 47 checks, exit 0 (first attempt passed); standalone smoke test passed, exit 0
  (1 min 27 s, first attempt passed). The installer default-folder check did not run on the
  final build: it refused to start because the installed Satrine Browser was open on the
  desktop (the user was using it), so the installed copy is the first build of this section
  (`80f377a7…4d70`, 38 of 38 checks passed there) and the new installer `cc165e61…9b5d` still
  had to be installed and checked with `npm run test:installer` after Satrine is closed.
  **Later:** the installer check on the section 1am build installed the newer build, which also
  includes these fixes (section 33).
- **Not checked:** the installer default-folder check on the final build; the other packaged
  scripts from sections 25 and 1ae (Quick Shortcuts, Satine, Welcome, Remember Me, New Tab
  overflow) were not rerun on this build, and the real-network YouTube probe was not rerun.
- **Docs:** `README.md`, `docs/ADVANCED_MODE.md`, `docs/TESTING.md` header, section 1 table and
  section 1al (with a note in section 1a), `docs/RELEASE_NOTES.md` (note on the earlier scroll
  code), and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 33. Homepage Control Center button in the bottom-left corner (added December 23, 2026)

The **Control Center** button on the New Tab homepage (Advanced Mode only) used to sit above the
Satrine logo at the top of the page, right-aligned. It now floats in the bottom-left corner of
the New Tab page, opposite the **Appearance / Themes** button in the bottom-right corner, and it
is still shown only in Advanced Mode: in Standard Mode and Easy Mode it is removed from the
page, not reachable by keyboard, and a click on it does nothing (`docs/TESTING.md` section 1am).

- **App change (`app/newtab.html` only):** `.adv-home-bar` is `display: none; position: fixed;
  left: 20px; bottom: 18px; z-index: 5` and `html.mode-advanced .adv-home-bar { display: flex; }`
  shows it in Advanced Mode only (unchanged rule; a `@media (max-width: 640px)` rule adds
  `left: 12px; bottom: 12px`). The markup moved out of `<main class="shell">` to the end of the
  page, next to `#newtab-themes-button`; ids, label, tooltip, accessible name and the preload
  click handler are unchanged. No other app file changed.
- **Tests:** `test/e2e.mjs` reads the button and Themes button boxes from the New Tab view with
  the largest viewport (`newTabWideEval`, because hidden or inactive New Tab views can come
  first) and checks `position: fixed`, the left and bottom edges (within 40 px), the bottom-left
  quarter and no overlap with the Themes button; Easy and Standard Mode still require the
  button hidden. `test/advanced-e2e.mjs` adds the same corner checks in the Modes step and
  prefers a New Tab view with a non-zero width. `test/advanced.test.mjs` adds static checks for
  the fixed corner rule, the Advanced-only rule and the markup position (test count stays 136).
- **Checked by hand (development app, screenshots and probes):** at 1380 × 882 the button is
  152 × 40 px at x = 20 with an 18 px bottom gap; the Themes button ends on the same bottom line
  at the right edge; the button opens the Control Center with 15 tool tabs. In Standard and
  Easy Mode the button is 0 × 0, cannot be focused and a scripted click opens no panel; back in
  Advanced Mode it returns in the corner. In a Side by Side split at the smallest window
  (962 × 602) the 478 px New Tab pane uses the 12 px offsets: the Control Center pill ends at
  155 px and the Themes pill starts at 273 px (gap 118 px; 34 px with high contrast and
  extra-large text), with no overlap. MultiView panes never hold a New Tab page (web tabs
  only).
- **Results on the development app:** `npm run test:unit` 136 of 136; `npm run test:advanced`
  22 of 22 steps, exit 0 (Modes step 1,277 ms); `npm run test:e2e` all 47 checks, exit 0 (3 min
  32 s; Easy Mode and modes step 4,015 ms) after earlier attempts stopped on the external free
  AI services (rate-limited or HTTP 403) and on the external Tor check page, and one run was cut
  short by a test machine restart.
- **Builds:** `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable` and
  `npm run standalone` all exited 0 (December 23, 2026, 20:21:11-20:27:50 local time). New
  hashes: `app.asar` 63,417,667 bytes `66ca0d59…010b` (was `e524445f…b115`),
  `Install Satrine.exe` 140,909,885 bytes `78a574d0…11e3`, clean zip `211db46e…05e5`, portable
  zip 184,100,241 bytes `7c1d5bfe…a9c2`, standalone exe 123,420,511 bytes `fb09bd0f…8b29`,
  win-unpacked and portable exe 250,990,080 bytes `1a44e160…fd82`. The asar (2,367 entries, no
  test files) matches the changed source files byte for byte, including `app/newtab.html`.
- **Checks on the new build (`docs/TESTING.md` section 1am):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0; `win-unpacked` end-to-end all 47 checks, exit 0 (twice, before and
  after the test helper change); New Tab overflow check passed (25 PASS, 0 FAIL); portable
  folder end-to-end all 47 checks, exit 0 (first attempt failed on the new corner assertion
  because the test read a hidden 0 × 0 New Tab view; fixed with `newTabWideEval`, rerun passed,
  and the leftovers of the failed run were removed); standalone smoke test passed, exit 0
  (51 s); installer default-folder check 38 of 38, exit 0, installed `app.asar` equals the
  built asar (`66ca0d59…010b`) and the new build stays installed, so the installed app now has
  the section 1al fixes and this change.
- **Not checked:** the Quick Shortcuts, Satine, Welcome and Remember Me packaged scripts were
  not rerun on this build, and the real-network YouTube probe was not rerun. The narrow-pane
  layout was measured on the development build only (not on the packaged builds), and not in
  a pane narrower than 478 px: the pills would overlap below about 360 px at default text size
  (about 410-435 px with the largest text), which no app layout currently reaches.
- **Docs:** `README.md`, `docs/ADVANCED_MODE.md`, `docs/RELEASE_NOTES.md` (note on the earlier
  position above the logo), `docs/TESTING.md` header, section 1 table, sections 1al and 1am, this
  section, the section 17 note, and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 34. Yahoo Mail is left out of ad blocking (added December 23, 2026)

> Later change (section 35): Google sign-in hosts are also left out of ad blocking, and the
> preload no longer redefines `navigator.userAgent` on those hosts. The Yahoo Mail exception
> below is unchanged.

The user reported that after signing in to Yahoo Mail in Satrine and clicking a message, the
screen stayed blank and the email did not show. Yahoo's help page "Fix problems with Yahoo
websites due to ad blocking software" says ad blockers can hide messages in Yahoo Mail, and
uBlock Origin users report the same blank message body until the blocker is paused for Yahoo
Mail. Satrine's free ad blocker (on by default, section 14) filtered
`mail.yahoo.com` with the EasyList, EasyPrivacy and uBlock Origin lists; the signed-in inbox was
never checked. Satrine now pauses ad blocking on Yahoo Mail so the message view works
(`docs/TESTING.md` section 1an).

- **App change (`lib/adblocker.js`, `main.js`):** new pure helper `isYahooMailUrl(url)` (in
  `lib/adblocker.js`, exported on the module and on the ad blocker object) matches
  `mail.yahoo.com`, its subdomains and Yahoo Mail hosts in other countries
  (`/^mail\.yahoo\.(?:[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/i`; a trailing dot is accepted).
  It returns false for `www.yahoo.com`, `search.yahoo.com`, `notmail.yahoo.com`,
  `mail.yahoo.example`, `mail.yahoo.com.evil.example` and bad input. `shouldSkipAdblock(url,
  referrer, pageUrl)` in the same file returns true when any of the three is a Yahoo Mail URL.
  `onBeforeRequest` skips `adblocker.matchDetails` when `shouldSkipAdblock(rawUrl,
  details.referrer, requestPageUrl(details))` is true; `requestPageUrl` reads the current page
  of the tab or popup that owns the request (`webContents.fromId(details.webContentsId)`). The
  owning page check is the audit fix: the first version looked only at `rawUrl` and
  `details.referrer`, so a request from a Yahoo Mail message frame with no referrer (for
  example `geo.yahoo.com`) could still be blocked. The
  `@ghostery/adblocker/inject-cosmetic-filters` handler returns early and
  `@ghostery/adblocker/is-mutation-observer-enabled` returns false for Yahoo Mail frames;
  `handleCosmeticInjection` repeats the skip. Network rules, cosmetic styles and page scriptlets
  are all off on Yahoo Mail, like pausing the blocker for that site. Other Yahoo sites keep ad
  blocking, Satrine's own tracker blocking is unchanged, and the Settings switch and help text
  did not change. `main.js` now also destructures `webContents` from Electron.
- **Tests:** `test/adblock.test.mjs` extends the request-matching test with `isYahooMailUrl`
  host checks (including the trailing-dot host) and `shouldSkipAdblock` cases (address, referrer,
  owning page with no referrer, and a normal page that is still matched), and the wiring test
  with static checks for the skip points (test count stays 6 in that file and 136 in
  `npm run test:unit`).
- **Live check (development app, direct route, Tor and VPN off):** logged-out
  `https://mail.yahoo.com/` loaded (title "Yahoo Mail | Email with smart features and top-notch
  security", 2,898 characters of page text, `window.scriptletGlobals` undefined, `adsBlocked`
  +0, `trackersBlocked` +1); `https://www.yahoo.com/` loaded with `window.scriptletGlobals` an
  object and `adsBlocked` +16, so ad blocking still works on other Yahoo sites.
- **Results on the development app:** `npm run test:unit` 136 of 136 (December 23, 2026; run
  after the audit fix and again after the documentation edits).
- **Builds (December 23, 2026, 22:29:32-22:36:24 local, after the audit fix; an earlier build
  of the first version at 22:07-22:16 was replaced):** `npm run dist`,
  `python scripts/make-clean-zip.py`, `npm run portable` and `npm run standalone` all exited 0.
  Hashes: `app.asar` 63,419,975 bytes `60309448…20` (was `66ca0d59…010b`), installer
  `Install Satrine.exe` 140,910,401 bytes `d03e4ab4…de34`, clean zip 140,902,030 bytes
  `c39b9aca…6fc8`, portable zip 184,101,007 bytes `3b947ab5…1b73`, standalone exe 123,410,843
  bytes `64e3869e…c461`, `win-unpacked` exe 250,990,080 bytes `ecb47c68…065c`.
- **Checks on the new build (`docs/TESTING.md` section 1an):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0 (22:36:41-22:38:42, Modes step 1,063 ms); `win-unpacked` end-to-end all
  47 checks, exit 0 (22:38:42-22:42:03, ad blocking step 2,414 ms, axe-core step 5,172 ms);
  standalone smoke test passed, exit 0 (22:42:12-22:43:05, 53 s); installer default-folder check
  38 of 38, exit 0 (22:43:15-22:43:54, 39 s: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  `INSTALLER DEFAULT FOLDER CHECK PASSED`; installed `app.asar` `60309448…20` equals the built
  asar and replaced the section 1am build's `66ca0d59…010b`; ProductVersion 1.5.0.0,
  DisplayVersion 1.5.0; installed over the section 1am copy and left installed, so the installed
  app now holds the Yahoo Mail fix).
- **Not checked:** a signed-in Yahoo Mail inbox and message view (no Yahoo account in the test
  environment); the user should confirm that clicking a message now shows the email. The Quick
  Shortcuts, Satine, Welcome and Remember Me packaged scripts were not rerun on this build.
- **Docs:** `README.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` header, section 1 table and
  section 1an, section 14 note, this section, and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md`
  rows are updated.

## 35. Google sign-in page: native identity only, out of ad blocking (December 23, 2026)

The user reported that on GitHub, after **Continue with Google**, the Google page listed their
account (name and Gmail address) but clicking that account entry did nothing at all: no loading
mark, no message, the page stayed the same. The same sign-in works in Chrome and Edge on the
same computer. It was a normal tab, with Tor and Free VPN off.

- **Cause (inferred):** Chrome works with the same account, so the difference is in Satrine's
  presentation of `accounts.google.com`. Two Satrine marks were found on that page and removed:
  1. `app/tab-preload.js` redefined `Navigator.prototype.userAgent` with a script getter
     (`() => electronUserAgent`), while `main.js` already sets Electron's own user agent
     natively on the webContents (`wc.getUserAgent()` returned the same string). The native
     getter already returned the Electron user agent; the scripted getter was a page-world
     modification that page scripts and bot checks can detect. Google's risk check can drop a
     click without a message when it distrusts the browser.
  2. The ad blocker cancelled `https://accounts.google.com/generate_204?...`
     (`/generate_204?$image` from EasyList), Google's own network check on the sign-in page.
- **App change (`app/tab-preload.js`, `main.js`):**
  - `app/tab-preload.js`: the shielding block now runs only when `!googleSignInHost`; on Google
    sign-in hosts no page value is redefined and the `electronUserAgent` variable is removed.
    `navigator.userAgent` keeps its native getter and returns the Electron user agent that
    `main.js` sets on the webContents and in the request headers; client hints, timezone, WebGL
    and WebRTC stay Chromium's native values. No host names were added to the preload (the
    host list still comes from main in the `--satrine-identity` argument).
  - `main.js`: `preloadIdentityArguments()` no longer adds `electronUserAgent` to the
    `--satrine-identity` payload. `onBeforeRequest` now skips ad matching when
    `isGoogleSignInUrl(rawUrl)` is true, in addition to the Yahoo Mail check
    (`shouldSkipAdblock`). Other sites keep ad blocking; Satrine's tracker blocking is
    unchanged; the Settings switch and help text did not change.
- **Tests:** `test/unit.test.mjs` checks that `main.js` does not pass `electronUserAgent` to
  the preload, that the preload never redefines `navigator.userAgent`, and that the shielding
  block is guarded by `if (!googleSignInHost)`. `test/adblock.test.mjs` checks the
  `const skipAdblock = isGoogleSignInUrl(rawUrl) || getAdblockerLib().shouldSkipAdblock(...)`
  wiring. Counts stay 6 tests in `test/adblock.test.mjs` and 136 in `npm run test:unit`.
- **Live check (development app, Playwright with remote debugging attached):** reached
  `accounts.google.com` from `https://github.com/login` through a real mouse click on **Continue
  with Google**. `navigator.userAgent` =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)
  SatrineBrowser/1.5.0 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36`; the descriptor getter
  is `function get userAgent() { [native code] }`; `wc.getUserAgent()` returns the same string.
  `https://accounts.google.com/generate_204` completed with `204` (before the change it ended
  with `ERR_BLOCKED_BY_CLIENT`); the GitHub `collector.github.com/github/collect` and
  `api.github.com/_private/browser/stats` pings are still blocked. No Node or Electron globals
  were visible to the page. In this probe, sending a made-up address through **Next** still
  reaches Google's `/v3/signin/rejected` page, as before this change, because the harness sets
  `navigator.webdriver` to true (remote debugging); the app itself does not.
- **Results on the development app:** `npm run test:unit` 136 of 136 (December 23, 2026).
- **Builds (December 23, 2026, 23:15:52-23:22:17 local):** `npm run dist`,
  `python scripts/make-clean-zip.py`, `npm run portable` and `npm run standalone` all exited 0.
  Hashes: `app.asar` 63,420,064 bytes `c696e26b…e5a0` (was `60309448…20`), installer
  `Install Satrine.exe` 140,910,431 bytes `1d244a09…7e6a`, clean zip 140,902,028 bytes
  `9d8241d5…a98a`, portable zip 184,101,129 bytes `503d57a1…ea2b`, standalone exe 123,426,706
  bytes `b114bd48…d033`, `win-unpacked` exe 250,990,080 bytes `99dc3ac0…5f7d`. The asar holds
  2,367 entries with no test, docs or temporary files, and its `main.js`, `app/tab-preload.js`
  and `lib/adblocker.js` match the source by SHA-256.
- **Checks on the new build (`docs/TESTING.md` section 1ao):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0 (23:22:31-23:24:33, Modes step 1,102 ms); `win-unpacked` end-to-end all
  47 checks, exit 0 (23:24:33-23:27:53, ad blocking step 2,415 ms, axe-core step 5,062 ms);
  standalone smoke test passed, exit 0 (23:28:15-23:29:08, 53 s); installer default-folder check
  38 of 38, exit 0 (23:29:08-23:29:45, 37 s: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  `INSTALLER DEFAULT FOLDER CHECK PASSED`; installed `app.asar` `c696e26b…e5a0` equals the built
  asar and replaced the section 1an build's `60309448…20`; installed over the section 1an copy
  and left installed, so the installed app now holds this change).
- **Audit:** `freebuff-auditor` scored SPEC 4, DESIGN 5, CORRECTNESS 5, QUALITY 7 and named the
  `generate_204` cancellation as the next candidate; that skip was added in the same change.
- **Not checked:** a signed-in Google account chooser, selecting an account and returning to
  GitHub (no Google account credentials in the test environment). The user should try GitHub
  **Continue with Google** again in the installed app and report the result. If it still fails,
  the next step is a new diagnostic (for example, whether the page address changes at click
  time in the installed app).
- **Docs:** `README.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` header, section 1 table, the
  Google sign-in history notes and section 1ao, section 14 note, the section 34 note and this
  section, and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 36. Google sign-in bar on Google OAuth sign-in pages (added December 24, 2026)

- **Request:** add a bar on Google sign-in pages in Satrine that says Google sign-in does not work
  in this browser and offers a button to open the page in Chrome or Edge; keep plain Google
  sign-in pages working; add a test.
- **Implementation:** new `lib/google-signin-bar.js` (classifier for Google OAuth sign-in pages,
  start-page picker, bar model, browser discovery and safe open function); `main.js` remembers the
  last https page outside Google sign-in hosts per tab, adds `googleSignInBar` to public tabs and
  handles `googleSignIn:openInBrowser` after a sender check; `preload.js`, `app/index.html`,
  `app/styles.css` and `app/renderer.js` draw and wire the bar with Chrome and Edge buttons.
  Plain Google sign-in pages show no bar.
- **Checks (`docs/TESTING.md` section 1ap):** unit tests 137 of 137 (new test covers classifier,
  bar model, browser paths, open function and wiring); new `npm run test:google-signin` 21 of 21
  checks in the development app on the real GitHub login page, the real Google OAuth page and a
  plain Google sign-in page, exit 0; screenshot of the bar checked.
- **Not checked:** a signed-in Google account completing sign-in and returning to GitHub; a real
  Chrome or Edge window start (the test writes a log line instead); no installer or build was
  made, so the installed app and the release files do not have the bar yet.
- **Docs:** `README.md`, `CHANGELOG.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` header, section
  1 table and section 1ap, and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 37. Phase 1 of 1.6.0: tab search, tab sleep, vertical tabs, restore bar, Tor circuit (December 24, 2026)

- **Request:** start build 1.6.0 with tab search and tab sleep, vertical tabs and a restore last
  session bar, and New Tor circuit for this site.
- **Implementation:** `lib/tab-extras.js` (sleep rule, last session summary, tab search filter);
  `main.js` settings, last-active time, sleep sweep through the hibernation code, menu items,
  session IPC and `newTorCircuitForTab`; `TorManager.newCircuit` over the Tor control port;
  `preload.js`, `app/index.html`, `app/renderer.js`, `app/styles.css` for the search box, restore
  bar and side tab strip; Settings switches.
- **Checks:** unit 139 of 139; `npm run test:phase1` 22 of 22 in the development app.
- **Not checked:** a real Tor route change and a real 1-hour sleep wait; no build yet.

## 38. Windows code signing support (December 24, 2026)

- **Request:** prepare the Windows build for code signing with `CSC_LINK` and
  `CSC_KEY_PASSWORD`, and say how to get and provide a certificate.
- **Implementation:** `scripts/build-signed.mjs` reads `.signing.env` (or the environment),
  checks both values, runs `npm run dist` with them, then checks the Authenticode signatures with
  PowerShell. `dist:signed` and `verify:signature` scripts. `.gitignore` excludes `.signing.env`
  and certificate files. `docs/CODE_SIGNING.md` gives the certificate routes, current prices and
  limits, and the ways to set the values.
- **Checks:** missing values give a clear error; the full signed build was tried with a
  self-signed test certificate. A public certificate was not available, so `Valid` status was not
  seen.

## 39. Updates from GitHub releases (December 24, 2026)

- **Request:** Settings update check failed with 403/404 (old feed repo is empty). Make Satrine
  check the Satrine Browser GitHub releases for updates and install a new release automatically
  from GitHub.
- **Implementation:** `lib/updater.js` GitHub release parsing and selection;
  `main.js` GitHub releases fetch, signed manifest asset check, digest fallback, 403/429
  messages, `checkAndInstallUpdate`; `preload.js` and `app/renderer.js` Settings check-and-install
  and new texts; `scripts/publish-update.mjs` uploads installer and signed manifest to the
  GitHub release; unit test, `test/update-github-e2e.mjs` (`npm run test:update`), docs.
- **Checks:** unit 140 of 140; GitHub update E2E 26 of 26; live GitHub check in the dev app
  returned up to date with source github.
- **Not checked:** full install from a real newer GitHub release; `publish:update` live run.

## 40. Update 404 fix: legacy feed made public and 1.6.0 release published (December 24, 2026)

- **Request:** "still gettin error 404 when tryin to update satrine fix this do whatever needs
  to be done to make the updates work 100%".
- **Cause:** `breakdown6509/satrine-updates` was a private repository with no
  `update-manifest.json`, so the 1.5.x feed address answered HTTP 404. No 1.6.0 GitHub release
  existed either.
- **Fix:** `lib/updater.js` legacy feed helpers and `cleanReleaseNotes()`;
  `scripts/publish-update.mjs` publishes the signed manifest to the legacy feed too
  (`publishLegacyFeed`: creates the repository if missing, verifies the committed file, makes
  the repository public, checks the raw address), reads multi-line notes with `--notes-file`
  and updates release notes on `--force`; unit tests; docs. Published the 1.6.0 release
  (unsigned installer + signed manifest) and committed the manifest to the public legacy feed.
- **Audit:** one audit pass; top gap was that the first publish lost the multi-line notes
  (`npm run` on Windows cut `--notes` after the first line). Fixed and republished with
  `--force --notes-file`; also added the contents-API check, repo-public order and helper.
- **Checks:** unit 141 of 141; live feed, release, manifest notes, asset digest and installer
  checks without a token; `npm run test:update` 26 of 26; `npm run test:phase1` 22 of 22;
  GitHub Actions Unit tests run for the final pushed commit.
- **Not checked:** clicking the installer from the installed 1.5.0 copy (would replace the
  installed app); code signing; Phase 2 features (not part of this release).

## 41. Bookmarks bar overflow arrow » (December 24, 2026)

- **Request:** add an extend arrow to the bookmarks bar, like Chrome, that shows the bookmarks
  that are not listed in the bar.
- **Implementation:** `lib/bookmark-overflow.js` (menu item cleaning and 160-item limit);
  `main.js` native overflow menu (`bookmarks:overflowMenu`, letter icons, popup under the arrow,
  Ctrl+click new-tab flag, result resolved on menu close, `open-bookmark-url` command);
  `preload.js` bridge; `app/renderer.js` fit measuring (`layoutBookmarkOverflow`, ResizeObserver,
  hidden chips, letter icon canvas, style gap); `app/styles.css` and `app/index.html` (arrow
  icon, no horizontal scroll, Easy Mode size, light theme color); tests (unit 142 total, new
  `test/bookmark-overflow-e2e.mjs`, `npm run test:bookmark-overflow`, 26 checks); README,
  CHANGELOG, docs.
- **Audit:** one audit pass; fixed Easy Mode arrow size, `aria-expanded` held until the native
  menu closes, single 160-item cap with every hidden bookmark sent, Ctrl+click new tab, light
  theme arrow color.
- **Checks:** unit 142 of 142; bookmark overflow E2E 26 of 26; `npm run test:phase1` 22 of 22
  (regression); screenshot of the bar at 980 px; `node --check` on changed JS; GitHub Actions
  Unit tests for the pushed commit.
- **Not checked:** clicking the native OS menu with a real mouse (captured template and click
  handler used instead; the menu is the standard Electron native menu used by the tab menu);
  themes other than light and the default dark theme were not checked for the arrow; middle-click
  in the native menu.

## 42. Satine search: SQLite index, synonyms, better ranking and index health panel (December 24, 2026)

- **Request:** improve Satine search: move the index from JSON to a database, add synonyms and
  better ranking, and add an index health panel to the dashboard.
- **Implementation:** new `lib/search/storage.js` (`PageDatabase` on Node's built-in `node:sqlite`:
  `pages` and `meta` tables, per-page transactions, driver loaded before any file is touched,
  backup before first change, integrity check, corrupt-file recovery, backup restore, bulk import
  with `legacy_import_done` flag); new `lib/search/synonyms.js` (32 groups, 84 words, both
  directions, word forms through the stemmer); new `lib/search/health.js` (pure `buildHealth()`
  with 12 checks, advisory spam/due notes, status rules, `fmtBytes`); `lib/search/rank.js` weighted
  BM25 search, `postingCount()`, metadata-only spam fix; `lib/search/engine.js` SQLite
  load/save/clear, `pages.json` first-run import with `.bak` fallback and `.migrated` rename,
  `close()`, synonym expansion with `synonymsUsed`, truthful related-words lines,
  coverage/title/heading/synonym/word-closeness boosts and explanation lines, cached integrity
  check, fresh `indexHealth()` with `status().health`/`database`; `main.js` closes the engine and
  database on quit; `app/renderer.js` Index health panel (`role="region"`), Ranking signals card,
  related-words meta, recovered warning text; `app/styles.css` health panel styles with light-theme
  badge colors; tests (unit 148 total, `test/search-engine.test.mjs` 21, updated
  `test/satine-e2e.mjs` 9 steps with health panel, synonym search and direct SQLite checks; engines
  closed in test cleanup); `docs/SEARCH_ENGINE.md`, README, CHANGELOG, docs/TESTING.md section 1au.
- **Audit:** one audit pass; fixed the upgrade and data-safety gaps (missing `node:sqlite` leaves
  the database untouched and health says Problem found; old JSON import falls back to
  `pages.json.bak`, only runs on a first-run/retried import, and renames only after a successful
  import; a stray `pages.json` cannot restore cleared pages; closed-database writes report "not
  saved"; driver-missing, corrupt-JSON-with-backup, stray-JSON and failed-import paths have unit
  tests), health semantics (spam and recrawl-due are advisory notes; a missing first backup is
  OK; queue/seen/running are never stale; integrity cached separately), ranking notes (word forms
  work, related-words lines only when the typed word is absent), quality (`close()` used on app
  exit and in tests, pure `health.js`, light-theme colors, benchmark units corrected to 2.07 MB /
  4.2 KB per page, stale "JSON + memory" wording fixed).
- **Checks:** unit 148 of 148; search engine tests 21 of 21; `npm run test:satine` 9 of 9 steps;
  benchmark 500 synthetic pages (2.44 s build, 2,166,784 byte database = 2.07 MB, 5.74 ms average
  search, 3 ms integrity check); screenshots of the dashboard (empty panel, healthy panel, synonym
  result); `node --check` on changed JS; GitHub Actions Unit tests for the pushed commit.
- **Not checked:** real screen reader output, the light-theme panel colors on screen, a power cut
  during a database write, indexes larger than the 500-page synthetic benchmark, and Node 22 vs
  Node 24 behaviour of `node:sqlite` beyond the GitHub Actions unit run.

## 43. Release Satrine 1.6.1: update for installed copies and latest GitHub information (December 24, 2026)

- **Request:** build and publish the next Satrine update so installed copies get the new
  bookmarks bar arrow, confirm the update check finds it, and update all GitHub information and
  files to the latest.
- **Implementation:** version 1.6.1 in `package.json`, `package-lock.json` and
  `test/adblock.test.mjs`; updated `docs/RELEASE_NOTES.md`, `CHANGELOG.md`, `README.md`,
  `docs/index.html` (GitHub Pages download links, What's new, change log 1.6.1 and 1.6.0,
  feature card, update note), `docs/MOCK_RUN_README.txt` (1.6.1 notes and installer hash);
  built installer, portable zip, standalone exe and clean zip from commit `d01f306`; published
  GitHub release v1.6.1 with the four build files and the signed `update-manifest.json`, and
  updated the public legacy feed `breakdown6509/satrine-updates`; updated the GitHub repository
  description, homepage, topics and project settings; docs (TESTING 1av).
- **Checks:** unit 148 of 148; `npm run test:update` 26 of 26; `npm run test:standalone`
  passed; live no-token checks 31 of 31 (GitHub releases list, signed release manifest, legacy
  feed, asset sizes/digests/HEAD); installed 1.6.0 copy live check 6 of 6 (status available,
  version 1.6.1, update bar "Satrine 1.6.1 is ready."); GitHub Pages live page shows 1.6.1;
  GitHub Actions Unit tests for the pushed commits.
- **Audit:** one audit pass confirmed the release sound (5 assets with matching digests, signed
  manifest, legacy feed, installed 1.6.0 update bar, Pages live). Fixed the named gaps: GitHub
  Pages button name ("Check for updates"), `docs/CODE_SIGNING.md` version wording, the two
  references to one-off temp scripts (replaced by the committed live checker
  `scripts/check-update.mjs`, 29 PASS lines, exit 0), and removed the session's temp logs and
  scripts from `dist/`.
- **Not checked:** clicking Update Satrine in the installed 1.6.0 copy (would replace the
  installed app); starting the portable folder and clean zip; code signing; `test:installer`
  (installs over the user's copy).

## 44. Desktop update to 1.6.2 and updates always install over the desktop copy (December 24, 2026)

- **Request:** update the desktop Satrine browser to the latest version and make sure that
  whenever updates are applied they apply to the desktop version.
- **Implementation (commit `68f076f`):** `lib/updater.js` adds `updateInstallerArgs()`
  (`/currentuser /D=<folder>`, `/D` last and unquoted, unsafe folders rejected);
  `main.js` adds `installedDesktopDir()` and passes the installed folder to the launcher; the
  update bar and Settings say that the update installs over the installed desktop copy (the
  Desktop version). Version 1.6.2 in `package.json`, `package-lock.json` and
  `test/adblock.test.mjs`; release docs, GitHub Pages site and clean-zip README updated; built
  the four files, published GitHub release v1.6.2 with all five assets and the signed manifest,
  and updated the public legacy feed. Follow-up commit retries the legacy feed read-back in
  `scripts/publish-update.mjs` and updates TESTING 1aw.
- **Checks:** unit 149 of 149 (the search-engine resume test now uses a 1500 ms host delay after
  it flaked twice on CI, runs 51550611700 and 51552224332); `npm run test:update` 26 of 26; live
  no-token checks 29 of 29; the real installed 1.6.1 copy found 1.6.2 live and installed it (log
  lines in 1aw); `npm run test:installer` 38 of 38 after the user's window closed; the real
  installer with the updater's exact switches through the cmd `start` chain 21 of 21 (silent
  `/currentuser /D=<temp folder>` installed into the pinned temp folder over the registry value;
  silent uninstall cleaned it; `/currentuser /D=<desktop folder>` restored the desktop copy);
  installed copy now 1.6.2 with app.asar hash equal to the build, exe FileVersion 1.6.2,
  registry DisplayVersion 1.6.2, both shortcuts targeting the installed exe; the restored copy
  starts as 1.6.2 and reports `uptodate`; installed-asar check 9 of 9 (returns `/currentuser
  /D=C:\Users\Twist\AppData\Local\Programs\Satrine Browser`); GitHub Pages live page shows
  1.6.2; GitHub Actions "Unit tests" passed for `a4c59e5` (run 51552867785).
- **Audit:** one audit pass confirmed the desktop copy is 1.6.2 with the update-target hardening
  and found the `/D` installer path was not yet run on the real installer (closed with the
  21-check run above), `test:installer` was skipped (now 38 of 38), the notes character count
  (694, not 695), the second failing CI run in the flake note, the `check-update.mjs` example
  version and the non-ASCII folder fallback note. All fixed in the follow-up commit; the
  optional helper merge and non-ASCII regex widening were left out because they would change the
  shipped 1.6.2 code and need another release.
- **Not checked:** clicking Install update in 1.6.2 (no newer release), clicking through the
  graphical assisted Setup wizard with `/currentuser /D=<folder>` (the switches were run on the
  real installer in silent mode and come from the electron-builder templates), portable and
  clean zip on a clean PC, code signing.

## 45. Bookmark website icons and release 1.6.3 (December 24, 2026)

- **Request:** "also add the official website icons to the bookmarks if available instead of the
  Letter".
- **Implementation (commit `15d9954`):** new `lib/bookmark-icons.js` (origin key, icon link
  parser, image byte checks and SVG sanitizing, data URL check, cache cleanup) and a main-process
  fetcher in `main.js` that asks the bookmarked website itself for its icon (`<link rel="icon">`
  or apple-touch links in the page, then `/favicon.ico`) through a dedicated in-memory session
  that follows Tor, Free VPN or direct, with no cookies, no third-party icon service, byte limits
  and a 30-day cache in `bookmark-icons.json`. The bar, Bookmarks dialog and More menu use the
  icon in place of the letter; the native menu gets a 32×32 PNG converted on a canvas; homepage
  favorites show `iconImage`; a website without an icon keeps the letter badge. Version 1.6.3 in
  `package.json`, `package-lock.json` and `test/adblock.test.mjs`; release docs, GitHub Pages site
  and clean-zip README updated; built the four files, published release v1.6.3 (id 495932976)
  with all five assets and updated the legacy feed.
- **Checks:** unit 151 of 151; `npm run test:bookmark-overflow` 41 of 41 on the dev app, the
  packaged `win-unpacked` exe and the installed 1.6.3 desktop copy; `npm run test:e2e` 47 of 47;
  `npm run test:update` 26 of 26; live no-token update checks 29 of 29; `npm run test:installer`
  38 of 38 (installed 1.6.3 over the desktop copy, asar hash equals the build, FileVersion 1.6.3,
  registry and shortcuts correct); installed copy e2e shows the local website icon in the bar,
  menu, dialog and homepage and the letter fallback; GitHub Pages live page shows 1.6.3; GitHub
  Actions "Unit tests" passed for `15d9954` (run 51562139547).
- **Audit:** the single 1.6.3 audit pass scored spec 8, design 5, correctness 6, quality 6 and
  named real gaps: a signature-valid corrupt image shows a blank tile, AVIF is requested but not
  accepted, public websites can send icon fetches to LAN/localhost addresses, every loaded icon
  writes the cache and broadcasts the full map, timeouts are saved as 24-hour misses, cache
  pruning is duplicated with different rules, `<base href>` is ignored, `/favicon.ico`, broken
  icons and cache reuse after restart were untested, and two release-note phrases were wrong.
  The fixes landed in release 1.6.4 (commit `00f8aab`, section 46).
- **Not checked:** icons from real Internet websites, live Tor / Free VPN icon fetches, HTTPS
  icon downloads, code signing.

## 46. Bookmark icon fixes and release 1.6.4 (December 24, 2026)

- **Request:** follow-up from the 1.6.3 audit of the bookmark website icons (user request: "also
  add the official website icons to the bookmarks if available instead of the Letter").
- **Implementation (commit `00f8aab`):** removed AVIF from the icon Accept header; broken icon
  images now fall back to the letter badge in the renderer and homepage favorites; added
  `isPrivateHost()` / `iconTargetAllowed()` and a `webRequest.onBeforeRequest` guard on the icon
  session so public websites cannot make icon fetches (links or redirects) reach localhost or the
  LAN while a local bookmarked site can still use its own icon; only clear no-icon answers are
  saved as misses (timeouts, 5xx, 429, 408 and network errors are not); icons are saved and
  broadcast in small batches (700 ms flush plus final flush) instead of once per icon; a batch
  reschedules only after hitting the 250-site limit; memory and disk share `cleanIconCache` with
  the bookmarked origins and both TTLs (and the 400-entry cap applies to misses too);
  `parseIconLinks` honors `<base href>`; response bodies are cancelled on rejected size or
  non-HTML answers. Version 1.6.4 in `package.json`, `package-lock.json` and
  `test/adblock.test.mjs`; release docs, GitHub Pages and clean-zip README updated; built the four
  files, published release v1.6.4 (id 495972401) with all five assets and updated the legacy feed.
- **Checks:** unit 152 of 152; `npm run test:bookmark-overflow` 47 of 47 on the dev app, the
  packaged `win-unpacked` exe and the installed 1.6.4 desktop copy (new: `/favicon.ico` fallback,
  broken icon letter fallback in bar and dialog, icons loaded from cache after a restart with all
  local servers closed and 0 new requests); `npm run test:e2e` 47 of 47 (one earlier run exited 1
  without a kept log; the rerun passed); `npm run test:update` 26 of 26; live no-token update
  checks 29 of 29; `npm run test:installer` 38 of 38; installed 1.6.4 asar hash equals the build,
  exe FileVersion 1.6.4, registry and shortcuts correct; GitHub Pages live page shows 1.6.4;
  GitHub Actions "Unit tests" passed for `00f8aab` (runs 51568126971 and 51568110887) and Pages
  deployment succeeded (run 51568109013).
- **Audit:** the single 1.6.3 audit pass scored spec 8, design 5, correctness 6, quality 6 and
  named: corrupt icon blank tile, AVIF mismatch, LAN/localhost requests from public pages,
  per-icon cache write and broadcast, transient failures saved as 24-hour misses, duplicated
  cache pruning, ignored `<base href>`, missing `/favicon.ico` / broken icon / restart-cache tests,
  and two wording slips in the 1.6.3 release notes. All are fixed in 1.6.4 or covered by tests,
  except the design nit of keeping the feature inside `main.js` and `app/renderer.js` (no split
  into a new object, to keep the change small) and a UI hint that a custom letter has no effect
  when a website icon exists.
- **Not checked:** real Internet icons in the installed 1.6.4 copy, live Tor / Free VPN icon
  fetches in a controlled test, HTTPS icon downloads, a direct e2e check of the session LAN block
  (unit tests and wiring only), code signing.

## 47. Import Successful message and release 1.6.5 (December 24, 2026)

- **Request:** "also when importing bookmarks make it display 'Import Successful' once importing
  is done only if it is successful".
- **Implementation (`a4863ae`, follow-up `a874de7`):** the Import bookmarks dialog stores the
  success detail in `importState.result` only when the profile import (`importSelected()`) or the
  file import (`importHtml()`) returns `ok`, clears it when a scan or import starts and on
  failure or cancel, shows a green `role="status"` `.import-result` banner at the top of the
  modal body, and resets the dialog scroll to the top on finish so the banner is in view; the
  success toasts say `Import Successful — <detail>`. A selection with no readable profile now
  returns an error from `main.js`. The Welcome page success result shows a
  `strong.bring-result-title` "Import Successful" line above the detail line. Advanced Mode
  `bm-import-file` and `bm-import-text` say `Import Successful — Imported: N new, M updated.` in
  the toast on success and keep an inline `#adv-bm-import-status` line in the bookmarks panel
  (visible also in Quiet Browsing Mode). Dark and light styles added. Version 1.6.5 in
  `package.json`, `package-lock.json` and `test/adblock.test.mjs`; release docs, GitHub Pages and
  clean-zip README updated; built the four files, published release v1.6.5 (id 496001513) with
  all five assets and updated the legacy feed.
- **Checks:** unit 153 of 153 (new wiring test for the success-only placement in all three UIs,
  the scroll resets, the zero-profile error, the Advanced Mode status line and the dark/light
  CSS); `npm run test:e2e` 47 of 47 on the dev app and 47 of 47 on the installed 1.6.5 copy
  (import step: no banner before the import, banner and toast with "Import Successful" after
  the first and repeat imports, and a 1000×600 scrolled-dialog check that the banner is in view
  with `scrollTop` back at 0); `npm run test:welcome` 5 of 5 steps (title and detail of the
  three Welcome import results); `npm run test:advanced` 22 of 22 steps (toast and inline
  status line say Import Successful); dev-app screenshot with a fake Chrome profile viewed
  (banner and toast both show "Import Successful"); live no-token update checks passed (29 PASS
  check lines plus the summary); `npm run test:installer` 38 of 38; installed 1.6.5 asar hash
  `36fc6060…` equals the build, exe FileVersion 1.6.5, registry `DisplayVersion` 1.6.5;
  GitHub Pages live page shows 1.6.5 (19 mentions); GitHub Actions "Unit tests" passed for
  `a4863ae` (runs 51572377886 and 51572352060) and `a874de7` (run 51577375283); Pages
  deployments succeeded (runs 51572350140 and 51577372769). The release files were replaced
  after the follow-up (`publish-update.mjs --force`, the other three assets deleted and
  re-uploaded; GitHub digests equal the local hashes).
- **Audit:** the single audit pass scored spec 8, design 5, correctness 6, quality 6 and named:
  the result banner could be scrolled out of view, Advanced Mode shows nothing in Quiet Browsing
  Mode, zero readable profiles still counted as success, duplicated success blocks and a
  constant `title` in the dialog state, the static unit test, and three doc slips. All are fixed
  in `a874de7` or the docs except keeping the static wiring test (beside runtime e2e checks) and
  the dialog banner re-created by `innerHTML` (persistent banner and toast still show it).
- **Not checked:** a manual click-through in the installed copy, a screenshot of the Welcome and
  Advanced Mode results, the native file-dialog cancel path in an e2e run (wiring assertion
  only), code signing.

## 48. Code review bug fixes and release 1.6.6 (December 24, 2026)

- **Request:** "code review and bug fix and fix any errors you find."
- **Implementation:** nine read-only review subagents and direct `node -e` probes produced the
  fix set across `lib/` (`safe-browsing.js`, `bookmark-icons.js`, `satrine-backup.js`,
  `search/html.js`, `search/query.js`, `search/storage.js`, `updater.js`, `url-utils.js`,
  `tor-manager.js`, `adv-main.js`, `adv-release1.js`, `vault-lock.js`, `passwords.js`),
  `main.js`, `app/` (`renderer.js`, `advanced.js`, `advanced-r1.js`, `advanced-r2.js`,
  `tab-preload.js`, `welcome.js`, `welcome.html`) and `scripts/` (`publish-update.mjs`,
  `make-clean-zip.py`, `build-signed.mjs`). Section 1ba in `docs/TESTING.md` lists each fix.
  Three review findings were left as known limits: mouse gestures not reaching page content,
  `make-portable` PowerShell interpolation, and the update manifest text-size check after
  load (all three fixed in 1.6.7, section 49). In `app/advanced.js`, the duplicate-tab command now stores `ctx.st.dupResult` and
  `chordFromEvent` validates its key like `cleanChord`.
- **Checks:** unit 158 of 158 (five new tests in `test/unit.test.mjs`, one in
  `test/advanced.test.mjs`); `npm run test:e2e` 47 of 47 on the dev app and 47 of 47 on the
  installed 1.6.6 copy; `npm run test:advanced` 22 of 22; `npm run test:satine` 9 of 9;
  `npm run test:welcome` 5 of 5; `npm run test:installer` 38 of 38 (`INSTALL_CHECK_FAILS=0`);
  `node scripts/check-update.mjs` 29 PASS lines and "ALL LIVE UPDATE CHECKS FOR SATRINE 1.6.6
  PASSED"; installed `app.asar` SHA-256 `e103c80e…` equals the build, exe FileVersion 1.6.6,
  registry `DisplayVersion` 1.6.6; GitHub release **v1.6.6** (id 496535988) holds five assets
  whose GitHub sha256 digests equal the local hashes; legacy feed updated and verified.
- **Audit:** the single audit pass scored spec 7, design 5, correctness 6, quality 7 and named:
  (1) the Safe Browsing alias/TLD exemption was too broad and let paypal.xyz, paypal.github.io,
  paypal.s3.amazonaws.com and a bare "PayPal" title pass; (2) Satine dashboard actions lost
  their message when the status signature did not change; (3) switching or deleting a container
  could close the last tab and quit the app without a question. All three are fixed
  (per-brand ownership with shared-hosting exclusion and a regional TLD list plus a narrow
  title rule; `shownMessage` in the redraw check; `confirmAsk` in `cont-edit-save` and a
  normal-tab guard in `containerUpdate` and `containerDelete`). The audit's smaller design
  notes (two owners for visible-pane IDs, the copied version string in `welcome.html`) were
  left as is. A test-side fix parks the Playwright pointer in the corner before it reads the
  default Advanced help line, because the real mouse pointer can hover a tool tab when the
  dialog opens.
- **Release:** `publish-update.mjs --force` replaced the installer and manifest of release
  v1.6.6 (a first accidental `--help` run had created the release from the old 1.6.5 installer
  in `dist/`; the asset was replaced before any release check), committed the signed legacy
  manifest, and the portable zip, standalone exe and clean zip were uploaded afterwards.
- **GitHub Actions and Pages:** "Unit tests" run 51656320145 and "pages build and deployment"
  run 51656317938 succeeded for `a3bbb6c`; the live Pages page
  https://breakdown6509.github.io/satrine-browser/ shows "Download Satrine 1.6.6", "What's new
  in 1.6.6" and "Version 1.6.6" (19 mentions of 1.6.6).
- **Not checked:** manual UI click-through and screenshots (automated e2e runs only), the
  native file-dialog paths, live Tor/Free VPN routing, code signing.

## 49. Follow-up fixes for the three 1.6.6 known limits and release 1.6.7 (December 24, 2026)

- **Request:** "Fix the three items left as known limits from the 1.6.6 code review: mouse
  gestures not reaching page content, the make-portable PowerShell interpolation, and the
  update manifest text-size check after load. Add unit tests where possible and report what
  you changed and checked."
- **Implementation:** `lib/limited-response.js` (new shared bounded response reader with error
  code `TOO_LARGE`) used by `main.js` `readUpdateText` for the feed manifest, the GitHub
  releases list and the signed manifest, and for bookmark icons; `scripts/make-portable.mjs`
  runs a fixed PowerShell `-Command` that calls .NET `ZipFile.CreateFromDirectory` with
  `SATRINE_PORTABLE_SRC`/`SATRINE_PORTABLE_ZIP` environment variables (no module dependency),
  exports `portableZipPowerShell` and runs `main()` only when started
  directly (Windows letter case ignored); `app/tab-preload.js` section 5 captures right-button
  drags on top-level http(s) pages and sends `adv:gesture`; `lib/adv-main.js` gates them on
  tab sender, Advanced Mode, `R2.activeUiConfig(S.ui)` gestures on with at least one action,
  forwards `adv-gesture`, and pushes `adv-gesture-mode` on `dom-ready`, `emit('ui')` and mode
  change; `app/advanced.js` shares `onGestureStart`/`onGestureEnd` between window and page
  gestures and ignores a stale end older than 30 s. Section 1bb in `docs/TESTING.md` lists
  each change. `docs/ADVANCED_MODE.md` documents the cross-origin iframe limit.
- **Tests:** `test/unit.test.mjs` adds three tests (bounded update answers, portable
  PowerShell helper with a real zip/unzip of a folder name with metacharacters, gesture
  wiring); `test/advanced.test.mjs` adds the `adv:gesture` needle; `test/advanced-e2e.mjs`
  adds a real page right-drag step (gestures on opens a new tab, gestures off does not).
- **Checks:** unit 161 of 161; Advanced Mode e2e 23 of 23; end-to-end 47 of 47 on the dev app
  and 47 of 47 on the installed 1.6.7 copy; GitHub update e2e all checks passed; installer
  default-folder check 38 of 38; `node scripts/check-update.mjs` 29 PASS lines and "ALL LIVE
  UPDATE CHECKS FOR SATRINE 1.6.7 PASSED"; installed `app.asar` SHA-256 `0cbd23c0…` equals
  the build; exe FileVersion and registry `DisplayVersion` 1.6.7. A temporary probe confirmed
  the page gesture on the dev app (tabs 2 to 3, page `contextmenu` prevented) and that
  gestures off leave the menu alone (no new tab, `contextmenu` not prevented).
- **Audit:** the single audit pass scored spec 8, design 6, correctness 8, quality 6 and named:
  the gesture unit test was source text only (a real e2e step was added), duplicate layout
  lookup (now `R2.activeUiConfig`), bare error-string matching (now error code `TOO_LARGE`),
  case-sensitive `isMain` on Windows (now lower-cased on win32), a stale renderer gesture
  (now expires after 30 s), cross-origin iframes get no gesture (documented limit) and the
  stale "known limit" sentences in `docs/TESTING.md` and `docs/PROJECT_AUDIT.md` (this
  section and the note below update them). The push from three places, the unused forwarded
  tab id and the wiring-only unit gesture test were left as is.
- **Release:** version 1.6.7; `publish-update.mjs` created release **v1.6.7** (id 496585450)
  with the installer and signed `update-manifest.json`, committed the signed legacy manifest
  to `breakdown6509/satrine-updates@main` (verified), and the portable zip, standalone exe
  and clean zip were uploaded afterwards (five assets, GitHub `sha256` digests equal the
  local hashes; table in `docs/TESTING.md` section 1bb).
- **Known limits after this change:** mouse gestures need the top-level page (a drag that
  starts inside a cross-origin iframe keeps the iframe's menu and runs no action); gestures
  stay off in Easy and Standard Mode and when the layout has them off.
- **GitHub Actions and Pages:** "Unit tests" run 51666008691 and "pages build and deployment"
  run 51666006420 succeeded for `fe60653` (the first run on `8d28a33` failed two new tests:
  CRLF reads in source checks, and a PowerShell 7 module in `PSModulePath` that made
  `Compress-Archive` write an incomplete zip with exit code 0; both fixed). The live Pages page
  https://breakdown6509.github.io/satrine-browser/ shows "Download Satrine 1.6.7", "What's new
  in 1.6.7" and "Version 1.6.7" with 19 mentions of 1.6.7 and four v1.6.7 download links.
- **Not checked:** manual UI click-through and screenshots; page gestures on the installed
  1.6.7 copy; the portable zip PowerShell fallback inside a full portable build on this
  computer (the fallback ran directly with PowerShell in the probe and unit test); code
  signing.

## 1cc. Follow-up items (1.7.0) — December 24, 2026

The 1.6.x review listed eight follow-ups. This section records what 1.7.0 does for each one.

| # | Item | State in 1.7.0 |
| --- | --- | --- |
| 1 | Code-sign installer and builds | **Tooling ready, certificate missing.** `scripts/build-signed.mjs`, `docs/CODE_SIGNING.md` and the new `.github/workflows/signed-build.yml` (runs `npm run dist:signed` when `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets exist) are in place. The installer is not signed until a certificate is bought and the secrets are added. |
| 2 | Update feed anti-replay, expiry, remember highest version | **Done.** Signed `sequence` + `expiresAt` + `signatureV2` (v1 kept for older copies); main requires v2, refuses expired lists and replays through `update-guard.json` (highest sequence and offered version per channel). |
| 3 | Portable / single-file update flow | **Done.** Signed `assets.portable` / `assets.standalone` files, build-aware `updateAsset()`, portable downloads checked by size and SHA-256, **Open updates folder** in the update bar and Settings. |
| 4 | Multiple windows | **Not done.** Still one browser window; needs per-window state moved out of module globals in `main.js`. |
| 5 | Custom search engine address templates | **Done.** `https://` address with `%s`, name and address settings, Settings UI with refusal of bad addresses, fallback to Satine. |
| 6 | Finish mouse gestures | **Partly done.** Trail overlay in the page preload (blue line and dot, removed on release/cancel/blur) and the existing page gesture path. Cross-origin iframe gestures stay a limit because the preload runs only in the top frame. |
| 7 | Restore page state after crash | **Done.** In-memory scroll + typed form text snapshot per tab (never passwords), restored once on reload after `render-process-gone`. Verified with a crash probe on the dev app. |
| 8 | CI packaged smoke test + opt-in beta channel | **Done.** `test/packaged-smoke.mjs`, npm script `test:packaged`, CI job `packaged`; `updateChannel` setting (`stable` default, `beta` offers prereleases), publish `--prerelease`. |

New files: `lib/page-state.js`, `test/packaged-smoke.mjs`, `.github/workflows/signed-build.yml`.
