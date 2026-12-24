# Satrine Browser — Change log

All versions of Satrine Browser for Windows. The full notes for each version are in
[docs/RELEASE_NOTES.md](docs/RELEASE_NOTES.md). Downloads are on the
[Releases page](https://github.com/breakdown6509/satrine-browser/releases).

## 1.7.0 — December 24, 2026

- **Custom search engine:** Settings > Search engine has new **Custom search name** and **Custom
  search address** fields. The address must start with `https://` and hold `%s` where the
  search words go (for example `https://example.com/search?q=%s`). An http or other address is
  refused with a message, and an invalid saved address falls back to Satine. Every `%s` is
  replaced with the encoded search words.
- **Update rollback protection and expiry:** the signed update list now carries a publish
  `sequence` number and an `expiresAt` date, signed by a second Ed25519 signature
  (`signatureV2`). The v1 fields and signature are unchanged, so older Satrine copies still
  accept the same list. Satrine 1.7.0 requires the v2 signature, refuses an expired list,
  remembers the highest sequence and offered version per channel in `update-guard.json`, and
  refuses a replayed older list. A list that only offers the installed version reports "up to
  date" and does not change the remembered values.
- **Portable and single-file updates:** the signed list (and the GitHub release check) can carry
  `Satrine-Portable-...-win-x64.zip` and `Satrine-Standalone-...-win-x64.exe` files.
  Portable and standalone builds download the file that matches their build (size and SHA-256
  checked) and the update bar and Settings show **Open updates folder** instead of an install
  button. The installed desktop copy still installs in place.
- **Mouse gesture trail:** during a right-button gesture drag in Advanced Mode, a blue trail and
  dot follow the pointer, and they are removed when the drag ends. Gestures still apply to the
  top-level page only; a drag that starts inside a cross-origin iframe keeps the iframe's menu.
- **Crash restore:** each tab keeps its last scroll position and typed form text (never
  passwords) in memory only. After a page process stops (`renderer-gone`) and the tab is
  reloaded, the scroll position and typed text are put back once.
- **Beta update channel:** Settings > Updates has an **Update channel** selector (Stable or
  Beta). Stable skips prereleases; Beta also offers prereleases such as `1.8.0-beta.1`. The
  publish tool takes `--prerelease` for beta releases, and `--portable` / `--standalone`
  to sign those files into the list.
- **Packaged build smoke test:** `npm run test:packaged` launches
  `dist/win-unpacked/Satrine Browser.exe` with Playwright and checks that it starts packaged,
  reports the package version, defaults to the Stable channel and opens a local web page. CI
  runs it in a new `packaged` job.
- **Code signing (not finished):** the new workflow `.github/workflows/signed-build.yml` builds
  with `npm run dist:signed` when the `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` secrets are
  set. Buying the certificate and adding the secrets is still required; 1.7.0 is not code-signed.
- **Multiple windows (not done):** Satrine still runs in one browser window. A second window
  needs a refactor of the single-window globals in `main.js` and was not started.
- **Tests:** 166 unit tests (five new), end-to-end 47 checks (the search engine step now saves a
  custom search), Advanced Mode e2e 23 steps, GitHub update e2e 26 checks, and the packaged
  smoke test.

## 1.6.7 — December 24, 2026

- **Follow-up fixes from the 1.6.6 code review:** mouse gestures now reach web page content in
  Advanced Mode. Hold the right mouse button on a page, drag in a direction, then release. A
  plain right-click keeps the page menu, and a right-drag with gestures off does nothing. The
  portable build zip fallback passes folder names to PowerShell in environment variables, so
  `$`, backticks, quotes, brackets and `&` in the project path no longer break it. Update
  information from the feed, the GitHub release list and the signed manifest is read with a
  byte limit before the text is parsed, and a too-large answer is cancelled at once.
- **Tests:** 161 unit tests (three new tests for these fixes), and a new Advanced Mode e2e step
  that right-drags on a local web page with gestures on and off (23 steps).

## 1.6.6 — December 24, 2026

- **Code review bug fixes:** Safe Browsing no longer warns on official brand sites with country
  endings (google.co.uk, amazon.de, paypal.me), e-mail addresses in links, and news titles that
  start with a brand name, while real copies (paypal.xyz, paypa1.com, paypal.github.io,
  paypal.s3.amazonaws.com) stay dangerous. A Satine query with only an exclusion
  (-site:example.com) now runs; data-href/data-name are not read as href/name; the Satine
  dashboard keeps typed limits while it refreshes and always shows action messages. Tabs in
  Side By Side and MultiView panes are never slept or hibernated. Changing a container between
  saved and temporary asks first, clears the old session and keeps one normal tab open (also on
  container delete). A second private tab waits for the proxy route; turning Tor off during
  start cancels the start; clearing cookies updates the Remember Me cookie file; no referrer
  on an HTTPS to HTTP link; the bookmark icon fetch refuses IPv4-mapped private addresses;
  resumed downloads return to progressing; Open folder reports errors. An update download stops
  after 60 s without data; prerelease versions sort correctly; clicking the active theme keeps
  the custom accent. Failed vault and 2FA saves roll back in memory. Import source checkboxes
  disable during an import; a failed settings save redraws the dialog; a translation language
  change clears the old result; Quick Setup and AI helpers stop when their panel closes;
  Advanced Mode shows the real version and container limit (30); bookmark backup import keeps
  tags and notes.
- **Release files:** the GitHub release `v1.6.6` holds the installer, portable zip, standalone
  exe and clean zip. Installed 1.5.x copies find 1.6.6 on the public legacy feed; installed
  1.6.0 and newer copies find it with Check for updates. The installer is not code-signed.
- Tests: 158 unit tests, `npm run test:e2e` (47 checks), Welcome page e2e (5 steps), Advanced
  Mode e2e (22 steps), Satine e2e (9 steps), `npm run test:update` (26 checks).

## 1.6.5 — December 24, 2026

- **"Import Successful" after a bookmark import:** when a bookmark import finishes and worked,
  Satrine shows **Import Successful** with the result details. This covers the Import bookmarks
  dialog (other browser profiles and files), the Welcome page Bring your data step and the
  Advanced Mode bookmark import (file or pasted text). The dialog scrolls back to the top so the
  banner is in view, and keeps it until the next import, scan or close; Advanced Mode keeps an
  inline Import Successful status line in the bookmarks panel (also in Quiet Browsing Mode). The
  toast also says Import Successful. The message is never shown before an import finishes, or
  when an import fails or is canceled (a selection with no readable profile is an error).
- **Release files:** the GitHub release `v1.6.5` holds the installer, portable zip, standalone
  exe and clean zip. Installed 1.5.x copies find 1.6.5 on the public legacy feed; installed 1.6.0
  and newer copies find it with Check for updates. The installer is not code-signed.
- Tests: 153 unit tests, `npm run test:bookmark-overflow` (47 checks), `npm run test:e2e` (47
  checks; the import step checks Import Successful in the dialog and the toast), Welcome page
  e2e (5 steps), Advanced Mode e2e (22 steps), `npm run test:update` (26 checks).

## 1.6.4 — December 24, 2026

- **Bookmark website icons, fixed and faster:** an icon that a website offers only as AVIF, or
  picks by content negotiation, no longer gets lost; Satrine asks only for image types it can
  check. An icon file that cannot be drawn now falls back to the letter badge in the bar, the
  Bookmarks dialog and homepage favorites instead of leaving an empty tile. Icons are saved and
  sent to the window in small groups, not once per icon, so large bookmark lists stay smooth.
- **Safer and steadier icon fetching:** a public website can no longer make icon fetching contact
  localhost, your router or the local network through an icon link or a redirect; a local address
  is used only when it is the bookmarked website itself. Timeouts, offline starts and server
  errors are not remembered as "no icon" for 24 hours; only a clear no-icon answer is. A run that
  reaches its 250-site limit continues at once, other failed sites wait for the next start or
  bookmark change. Memory and disk share one cache cleaner (bookmarked sites only, 30-day icon
  limit, 24-hour miss limit, at most 400 entries). Relative icon links honor `<base href>`.
- **Release files:** the GitHub release `v1.6.4` holds the installer, portable zip, standalone
  exe and clean zip. Installed 1.5.x copies find 1.6.4 on the public legacy feed; installed 1.6.0
  and newer copies find it with Check for updates. The installer is not code-signed.
- Tests: 152 unit tests, `npm run test:bookmark-overflow` (47 checks: adds the `/favicon.ico`
  fallback, the broken icon letter fallback and cache reuse after a restart), `npm run
  test:update` (26 checks), installer default-folder check.

## 1.6.3 — December 24, 2026

- **Bookmark website icons:** bookmarks now show the website's own icon (favicon) instead of the
  colored letter when the site has one: in the bookmarks bar, the Bookmarks dialog, the » More
  bookmarks menu and the My Favorite Websites card on the homepage. Satrine asks the bookmarked
  website itself for its icon (the icon link in the page, then `/favicon.ico`); it uses no
  third-party icon service, sends no cookies and follows the same Tor, Free VPN or direct route
  as your tabs. Only clean PNG, JPEG, GIF, ICO, WebP, BMP and static SVG images up to 64 KB are
  used. Icons are saved in `bookmark-icons.json` for 30 days; a website without an icon is asked
  again at most once a day and keeps its letter badge. Custom bookmark letters still show when
  the website has no icon. History and tab badges stay letters.
- **Release files:** the GitHub release `v1.6.3` holds the installer, portable zip, standalone
  exe and clean zip. Installed 1.5.x copies find 1.6.3 on the public legacy feed; installed 1.6.0
  and newer copies find it with Check for updates. The installer is not code-signed.
- Tests: 151 unit tests, `npm run test:bookmark-overflow` (41 checks), `npm run test:update`
  (26 checks), installer default-folder check.

## 1.6.2 — December 24, 2026

- **Updates always install over the desktop copy:** Install update now starts Satrine Setup with
  `/currentuser` and `/D=<folder>` (the folder of the installed Satrine copy; `/D` is last and
  unquoted, as NSIS requires). Every update installs in place over the Desktop version in the
  same folder and keeps settings, bookmarks, history and saved passwords, and the Desktop and
  Start Menu shortcuts stay on that copy. An unpacked build passes no folder, so Setup updates
  the existing desktop install (or creates it in the default per-user folder); portable and
  single-file builds still do not auto-install. The update bar and Settings now say that the
  update installs over the installed desktop copy (the Desktop version).
- **Release files:** the GitHub release `v1.6.2` holds the installer, portable zip, standalone
  exe and clean zip. Installed 1.5.x copies find 1.6.2 on the public legacy feed; installed 1.6.0
  and 1.6.1 copies find it with Check for updates. The installer is not code-signed.
- Tests: 149 unit tests, `npm run test:update` (26 checks), installer default-folder check.

## 1.6.1 — December 24, 2026

- **Bookmarks bar overflow menu:** when bookmarks do not fit in the bar, a **»** arrow appears
  before the manage button, like Chrome. Click it for a menu of the bookmarks that are not shown;
  pick one to open it in the current tab, or Ctrl+click it to open a new tab. The bar recalculates
  when bookmarks change or the window resizes, and the arrow hides when every bookmark fits. The
  bar no longer scrolls sideways.
- **Satine search improvements:** the page index moved from `pages.json` to a SQLite database
  (`index.sqlite`, built on Node's own SQLite, no new dependency). An old `pages.json` index is
  imported once (a damaged `pages.json` falls back to `pages.json.bak`) and kept as
  `pages.json.migrated`; no new `pages.json` is written. A backup copy (`index.sqlite.bak`) is
  made before the first change of a filled database, and a damaged database is restored from it.
  Search uses 32 built-in synonym groups (for example car → automobile), also for word forms like
  buying → purchase; pages rank higher when your words are close together or in the title and
  headings, and each result explains these signals. The Satine dashboard has a new **Index
  health** panel with real checks: database file and integrity, indexed pages, stored rows,
  search terms, vocabulary, synonym groups, spam signals, pages due for a recrawl, backup copy,
  recovery and crawler state. Spam signals and pages due for a recrawl show a Check badge without
  changing the Healthy headline. Metadata-only documents (PDF and Office files) no longer get the
  "very little text" spam warning.
- **Release files:** the GitHub release `v1.6.1` holds the installer, the portable zip, the
  standalone exe and the clean zip. Installed 1.6.0 copies find 1.6.1 on the GitHub releases
  update check; installed 1.5.x copies find it on the public legacy update feed. The installer is
  not code-signed (same as 1.6.0).
- Tests: 148 unit tests, `npm run test:satine` (9 steps), `npm run test:bookmark-overflow`
  (26 checks), `npm run test:update` (26 checks).

## 1.6.0 — December 24, 2026

- **Tab search:** Ctrl+Shift+K or the title bar button opens a search box that filters open tabs by
  name or address; Enter switches to the highlighted tab.
- **Vertical tabs:** View → Vertical Tabs (or Settings → General) puts open tabs in a 220 px strip
  on the left side.
- **Tab sleep:** Settings → General → "Sleep tabs after 1 hour unused" (off by default) puts
  background web tabs to sleep after 1 hour; they wake on click. Pinned, private and audio tabs
  stay awake.
- **Restore last session:** if the last run closed with web tabs open, a bar at start offers
  Restore last session or Start fresh.
- **New Tor circuit for this site:** the tab menu asks Tor for a fresh circuit (SIGNAL NEWNYM) and
  reloads the site when the Tor shield is connected.
- **Updates now come from GitHub releases:** Settings → Updates → Check for updates reads the
  public releases of `breakdown6509/satrine-browser` on GitHub. When a newer release with
  `Install-Satrine-<version>.exe` is uploaded, Satrine downloads it, checks its size and
  SHA-256 (from the release's signed `update-manifest.json` when present, or the GitHub
  digest), and starts the installer at once. Automatic checks at start and every 6 hours
  still only show the update bar. GitHub rate-limit answers (403) get a plain message.
  `npm run publish:update` uploads the installer and the signed manifest to the GitHub release.
- **Update 404 fixed for installed 1.5.x copies:** copies 1.5.0 and 1.5.1 read the old feed at
  `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`.
  That GitHub repository was private and had no manifest, so GitHub answered HTTP 404. The
  repository is public again with the signed manifest, and `npm run publish:update` also commits
  the manifest to that feed (and makes the repository public if it is private). Installed 1.5.x
  copies find the newest release on the legacy feed; 1.6.0 and newer use the GitHub releases
  list.
- **Code signing (build):** `npm run dist:signed` signs the installer with `CSC_LINK` and
  `CSC_KEY_PASSWORD` (or a local `.signing.env` file) and checks the result; `npm run
  verify:signature` checks the files only. See `docs/CODE_SIGNING.md`.

## 1.5.1 — December 24, 2026

- **Google sign-in bar:** on Google OAuth sign-in pages ("Continue with Google" for another
  website) a bar above the page says Google sign-in does not work in this browser and offers
  **Open in Chrome** and **Open in Edge** buttons. A button opens the page where sign-in began
  (for example GitHub's login page) in that browser. Plain Google sign-in pages show no bar and
  keep working. The 1.5.0 download files were built before this bar; 1.5.1 is the first download
  with it, and installed 1.5.0 copies show the update bar.
- **Docs:** shorter README, and public docs without local folder paths or old version numbers.

## 1.5.0 — December 23, 2026

- **Back up my Satrine:** Settings → About Satrine (also the Help menu) saves one JSON file with
  bookmarks (including homepage favorites), history, notes, reminders and settings. Saved
  passwords are never in this file.
- **Restore my Satrine:** restores a backup file. Missing bookmarks, favorite flags, history
  visits, notes and reminders come back, the saved settings are applied, and items added after
  the backup stay. A bad or foreign file is refused with a plain message.
- **Password Vault backup:** the unlocked vault gets **Back up vault...** and **Restore vault
  backup...**. The `.vault` file is locked with a backup password you choose (AES-256-GCM with a
  scrypt key). A wrong password or a changed file is refused.
- **Control Center button on the homepage (Advanced Mode):** a Control Center button at the
  bottom-left of the New Tab homepage opens the Advanced Control Center with all 15 tools. Easy
  and Standard Mode never show it.
- **New Tab opens at the top:** the homepage no longer jumps to the bottom while the dashboard
  cards load; the search box takes keyboard focus.
- **Leaving Advanced Mode:** an open Advanced panel closes at once and a live MultiView layout
  stops. Saved layouts and advanced data stay.
- **Google sign-in page left unmodified:** on `accounts.google.com` and `accounts.youtube.com`
  the page preload no longer redefines `navigator.userAgent`, and those hosts are left out of ad
  blocking. Other sites keep the Chrome-style identity and ad blocking.
- **Yahoo Mail messages display:** ad blocking is left off on Yahoo Mail pages so the message
  view is not hidden. Other Yahoo sites still get ad blocking.
- **Google sign-in bar:** on Google OAuth sign-in pages ("Continue with Google" for another website) a bar says Google sign-in does not work in this browser and offers **Open in Chrome** and **Open in Edge** buttons. A button opens the page where sign-in began in that browser. Plain Google sign-in pages show no bar and keep working.
- **Tests:** 137 unit tests, 47 end-to-end checks, 22 Advanced Mode end-to-end steps and 21 Google sign-in bar checks (`npm run test:google-signin`).

## 1.4.0 — December 23, 2026

- **Side By Side:** right-click a page and choose **Side By Side** to show two tabs next to each
  other in equal halves of the page area. Use **Put “<tab title>” on the Right** or **Open a New
  Tab on the Right**, and **Stop Side by Side** to return to one page. Both pages keep playing
  audio and video.
- **Escape leaves full screen:** `Esc` returns a full-screen window to its standard size and
  restores its earlier bounds.
- **Tests:** unit tests now 132; 46 end-to-end checks.

## 1.3.0 — December 23, 2026

- **Free ad blocker (on by default):** powered by the open-source Ghostery adblocker engine with
  15 free public filter lists (EasyList, EasyPrivacy and 13 uBlock Origin lists). It cancels ad,
  analytics and tracking requests, hides ad spaces on pages and runs safe page scriptlets. On by
  default in Settings → Privacy & Security → **Block ads on websites**, with an ads blocked
  count. Lists are bundled for offline use and refresh automatically.

## 1.2.0 — December 23, 2026

- **Restore to default:** Settings → Appearance → **Restore to default** puts the theme and every
  other Satrine setting back to its default value after a confirmation step. Bookmarks, history,
  saved passwords, open tabs, downloads and other personal data stay.
- **Original Satrine artwork on the default theme:** the Satrine logo shows its original purple,
  blue and orange colors on the default Satrine Dark theme with no custom accent color.
- **Tests:** 124 unit tests; 43 end-to-end checks.

## 1.1.0 — December 22, 2026

- **Update prompt (Update Satrine):** Satrine checks a public signed update feed at start and
  every 6 hours. When a newer version is ready, a bar shows the signed release notes with
  **Update Satrine** and **Later**. The installer is checked against the signed SHA-256
  fingerprint before it runs.
- **Password Vault one-time codes (TOTP):** saved logins can keep a one-time code key. The vault
  shows the current 6-digit code with a countdown and **Copy code**, and autofill fills the code
  on the matching sign-in page.
- **Welcome page “Bring your data” step:** imports bookmarks and history from other browsers on
  this computer. Saved passwords import only after you tick the consent box.
- **Password check in the vault form:** weak, reused and known-breach passwords are reported with
  plain warnings. Warnings never block saving.
- **Accessibility:** axe-core checks run inside the real app, and screen-reader fixes for
  dialogs, switches, tabs and toolbars.
- **Satine search engine:** own crawler, own full-text index with BM25 ranking, typo correction,
  suggestions, search operators, filters, result views, SafeSearch and a private Satine index
  dashboard. Data stays on this computer.
- **New identity:** Satrine logo, app icon, installer icon and Deep Navy / Satrine Blue colors.
  14 themes.
- **Remember Me across app starts:** trusted websites stay signed in when Remember Me is off.
- **Tests:** 42 end-to-end checks at release; 5 Welcome checks; new Remember Me test.

## 1.0.0 — December 22, 2026

- First release under the Satrine name (the former Saturnex browser, renamed and rebuilt with the
  Satrine logo).
- Windows desktop browser built with Electron: tab strip with pinned tabs and tab groups, private
  tabs, address bar with built-in **Satine** search, free built-in **Tor** shield, free built-in
  **Cloudflare WARP VPN**, tracker blocking, HTTPS-Only mode, anti-fingerprinting, **Satrine AI**
  side panel (free, no API key), bookmark manager, built-in **Password Vault** with Windows Hello
  one-tap unlock and a Forgotten Password Assistant, **Satrine Safe Browsing**, **Satrine
  Rescue**, **Family Assist**, **AI Simple Help**, built-in torrent downloader, bookmark and
  history import from other browsers, built-in PDF viewer, extension loading,
  portable and single-file standalone builds, and Easy, Standard and Advanced Modes.

## Downloads

| File | What it is |
| --- | --- |
| `Install-Satrine-1.5.0.exe` | Windows installer for the current user (no admin rights needed) |
| `Satrine-Portable-1.5.0-win-x64.zip` | Portable build: unzip, run `Satrine Browser.exe` |
| `Satrine-Standalone-1.5.0-win-x64.exe` | Single-file standalone app, no install |
| `Satrine-Browser-1.5.0.zip` | Clean zip with `Install Satrine.exe` and `README.txt` |
