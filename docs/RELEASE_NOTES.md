# Satrine 1.7.0 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.7.0 works on the follow-up list from the 1.6.x review. Six items are in this release;
code signing needs a purchased certificate, and multiple windows are still not done (see the end
of these notes). This installer is not code-signed (same as 1.6.7).

## Highlights

- **Custom search engine:** pick **Custom search** in Settings > Search engine, save a name and
  an `https://` address with `%s` where the search words go, and address bar searches use your
  own site. For example `https://example.com/search?q=%s`. An http address is refused. Until a
  valid address is saved, Custom search falls back to Satine.
- **Safer updates:** the signed update list now has a publish sequence number and an expiry date
  (one year), covered by a second signature. Satrine refuses an expired list and refuses an older
  list that was already replaced (replay). Older Satrine copies still read the same list, because
  the original fields and signature are unchanged.
- **Updates for portable and standalone builds:** the update list now carries the portable zip
  and the standalone exe. A portable or standalone copy downloads its own file, checks its size
  and SHA-256, and offers **Open updates folder** so you can replace the file yourself. The
  installed desktop copy keeps installing in place.
- **Gesture trail:** a blue line and dot follow the pointer while you draw a mouse gesture in
  Advanced Mode, so you can see the direction before you release the button.
- **Crash restore:** when a page process stops, Satrine remembers the scroll position and the
  text you typed in form fields on that page (passwords are never kept). After you reload the
  tab, both come back once. This data stays in memory and is never written to disk.
- **Beta update channel:** Settings > Updates now has **Update channel**: Stable (default, full
  releases only) or Beta (test releases too, such as 1.8.0-beta.1).
- **Packaged build smoke test in CI:** every push now also builds the unpacked app and launches
  the packaged exe with Playwright. This catches packaging problems that a source launch cannot
  show.

## What changed

- `lib/url-utils.js`, `main.js`, `app/renderer.js`: custom search engine support
  (`cleanCustomSearch`, `getSearchEngine`/`searchEngineConfig`/`buildSearchUrl` with a
  custom descriptor, `customSearchName` and `customSearchUrl` settings, two Settings rows with
  a check that refuses an address without `https://` and `%s`).
- `lib/updater.js`: `UPDATE_SIGNATURE_CONTEXT_V2` (`satrine-update-v2`),
  `signUpdateManifestV2`, `canonicalUpdatePayloadV2` (v1 payload, sequence, expiry and
  optional portable/standalone files), `checkUpdateReplay` (expiry, sequence and version
  guard per channel), `isPrereleaseVersion`, `cleanManifestAssets`; `parseGithubRelease` and
  `selectGithubUpdate` accept prereleases only on the Beta channel and read the portable and
  standalone release files. `verifyUpdateManifest` still accepts a v1-only list unless
  `requireReplayProtection` is set; Satrine 1.7.0 sets it, with an expiry check.
- `main.js`: `UPDATE_GUARD_FILE` (`update-guard.json` in the data folder), `updateChannel()`,
  `updateBuildKind()`, `updateAsset()` (the installer, or the portable/standalone file for
  those builds), `update:openFolder` IPC, page-state snapshot IPC for crash restore, and
  restore on `dom-ready` after `render-process-gone`.
- `app/tab-preload.js`: gesture trail SVG overlay (removed on release, cancel and blur) and
  the crash-restore snapshot/restore code (text, search, email, url, tel and number inputs and
  textareas; passwords, checkboxes and files are never sent).
- `lib/page-state.js` (new): limits and checks for page-state snapshots (40 fields, 500
  characters per value, http/https pages only) and `samePageUrl`.
- `preload.js`, `app/renderer.js`: `updateOpenFolder` bridge; update bar and Settings text for
  portable downloads with **Open updates folder**; Update channel selector; custom search fields.
- `scripts/publish-update.mjs`: writes `sequence`, `expiresAt`, `signatureV2`, optional
  `assets` (with `--portable` / `--standalone`) and `--prerelease`.
- `test/packaged-smoke.mjs` (new), `package.json` (`test:packaged`), `.github/workflows/test.yml`
  (new `packaged` job), `.github/workflows/signed-build.yml` (new, runs when the signing
  secrets exist).
- **Not in this release:**
  - **Code signing:** needs a purchased certificate (or a cloud signing account) and its two
    secrets. All build and check tooling is ready (see `docs/CODE_SIGNING.md`).
  - **Multiple windows:** Satrine still has one browser window. A real second window needs the
    per-window state (tabs, active tab, views, shortcuts, update bar) moved out of module
    globals in `main.js`, which was too large to do safely in this change.
  - **Mouse gestures in cross-origin iframes:** the page preload runs only in the top frame
    (Electron setting `nodeIntegrationInSubFrames` is off), so a right-drag that starts inside
    a cross-origin iframe keeps the iframe's menu.
- **Downloads:** the GitHub release `v1.7.0` holds the installer
  (`Install-Satrine-1.7.0.exe`), the portable zip, the standalone exe, the clean zip and the
  signed `update-manifest.json` (with `signatureV2`, sequence, expiry and the portable and
  standalone files). Installed 1.5.x copies find 1.7.0 on the public legacy feed; 1.6.0 and
  newer copies find it on the GitHub releases check. The installer is not code-signed.
- **Tests:** 166 unit tests (five new), end-to-end 47 checks, Advanced Mode e2e 23 steps, GitHub
  update e2e 26 checks, the packaged smoke test (`npm run test:packaged`), and the installer
  default-folder check.

---

# Satrine 1.6.7 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.7 fixes the three items that were left as known limits in the 1.6.6 code review.
It has no new features. This installer is not code-signed (same as 1.6.6).

## Highlights

- **Mouse gestures on web pages:** in Advanced Mode, with mouse gestures turned on, hold the
  right mouse button on a page, drag in a direction, then release. The gesture runs the action
  from your gesture map (for example down opens a new tab). A plain right-click still opens the
  page menu. Gestures stay off in Easy and Standard Mode and when the layout has them off; a
  right-drag with gestures off does nothing and keeps the page menu. Gestures apply to the top
  level page; a drag that starts inside a cross-origin iframe (for example an embedded video or
  map) keeps the iframe's own menu and runs no action.
- **Portable build zip fallback:** when the portable build falls back to PowerShell to make the
  zip, the two folder paths now go in environment variables and the PowerShell command text is
  fixed. Folder names with $, backticks, quotes, brackets, & or ; no longer break the build or
  run as code. The fixed command calls .NET `ZipFile.CreateFromDirectory` directly (same
  top-level folder as `Compress-Archive`), so a PowerShell 7 module folder in `PSModulePath`
  cannot make Windows PowerShell create an incomplete zip while reporting success.
- **Update answers are size-limited while reading:** update information from the public feed,
  the GitHub release list and the signed manifest is read with a byte limit before the text is
  parsed. An answer that declares or streams more than the limit is refused and its body is
  cancelled at once, so a very large or endless answer cannot fill memory.

## What changed

- `lib/limited-response.js` (new): shared bounded response reader. `main.js` uses it through
  `readUpdateText` for the feed manifest, the GitHub releases list and the signed manifest, and
  for bookmark icons. A too-large answer carries error code `TOO_LARGE`.
- `scripts/make-portable.mjs`: the PowerShell fallback is a fixed `-Command` text that calls
  .NET `ZipFile.CreateFromDirectory` with `SATRINE_PORTABLE_SRC` and `SATRINE_PORTABLE_ZIP`.
  The script only builds when it is started
  directly (Windows letter case ignored), so tests can import its helper.
- `app/tab-preload.js`, `lib/adv-main.js`, `app/advanced.js`: the top-level http(s) preload
  sends right-button drags (`adv:gesture`) to main; main checks that the sender is a tab, that
  Advanced Mode is on and that the active layout has mouse gestures on with at least one
  action, then forwards the event as an `adv-gesture` command; the interface runs the same
  gesture handlers as before. Main pushes the gesture on/off flag to tabs on page load, after a
  layout change and after a mode change. A drag hides the page context menu for 700 ms.
- **All 1.6.6 features and fixes are included:** the code review bug fixes, and the earlier
  bookmark, search and tab tools.
- **Downloads:** the GitHub release `v1.6.7` holds the installer (`Install-Satrine-1.6.7.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.7 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 161 unit tests (three new), Advanced Mode e2e 23 steps (one new page-gesture
  step), end-to-end 47 checks, GitHub update e2e 26 checks, and the installer default-folder
  check (updates the installed desktop copy in place and leaves 1.6.7 installed).

---

# Satrine 1.6.6 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.6 fixes bugs found in a full code review of the browser. It has no new features.
This installer is not code-signed (same as 1.6.5).

## Highlights

- **Safe Browsing, fewer false alarms and the same protection:** official brand websites with
  country endings (google.co.uk, amazon.de, ebay.co.uk, paypal.me), e-mail addresses in a link
  or search address and news titles that start with a brand name no longer show a false
  warning. Real copies (paypal.xyz, google.tk, paypa1.com, paypal.github.io,
  paypal.s3.amazonaws.com) still get the danger warning, and a page title that is only the
  brand name or the brand name plus a sign-in word still warns.
- **Satine search and dashboard:** a query with only an exclusion (-site:example.com or -spam)
  now runs; a crawled page's data-href and data-name values are not read as href or name; the
  dashboard keeps text typed in the crawl limits while it refreshes and always shows its action
  messages (for example "Nothing new to crawl.").
- **Tabs, containers and privacy:** tabs shown in Side By Side or MultiView are never put to
  sleep or hibernated; changing a container between saved and temporary asks first, clears the
  old session and closes its tabs in that container, and keeps one normal tab open so the
  window does not close (also when a container is deleted); a second private tab waits for the
  private proxy route; turning Tor off during start stops the start; clearing cookies updates
  the saved Remember Me file; no referrer is sent from HTTPS to HTTP; the bookmark icon fetch
  refuses IPv4-mapped loopback and private addresses; a resumed download shows as progressing;
  Open folder for a torrent reports an error when the folder cannot open.
- **Updates, settings and vault:** prerelease versions sort correctly; an update download
  stops after 60 seconds without data; clicking the active theme keeps the custom accent; a
  failed settings save redraws the dialog; failed password vault and 2FA saves roll back in
  memory; Quick Setup and Satrine AI helpers stop when their panel closes; a translation
  language change clears the old result; Advanced Mode shows the real version and container
  limit (30); bookmark backup import keeps tags and notes; restore matches bookmarks by cleaned
  URL; the Welcome page closing card background, version and theme count are correct.
- **All 1.6.5 features are included:** the Import Successful bookmark import message (dialog,
  Welcome page and Advanced Mode), the 1.6.4 bookmark website icon fixes, the 1.6.3 bookmark
  icons, the 1.6.2 desktop-target updates, the bookmarks bar overflow arrow », Satine search in
  a SQLite database and the 1.6.0 tab tools.
- **Downloads:** the GitHub release `v1.6.6` holds the installer (`Install-Satrine-1.6.6.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.6 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 158 unit tests, `npm run test:e2e` 47 checks, Welcome page e2e 5 steps, Advanced
  Mode e2e 22 steps, Satine e2e 9 steps, `npm run test:update` 26 checks, and the installer
  default-folder check (updates the installed desktop copy in place and leaves 1.6.6
  installed).

---

# Satrine 1.6.5 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.5 shows a clear **Import Successful** message when a bookmark import finishes and
worked. This installer is not code-signed (same as 1.6.4).

## Highlights

- **Import Successful:** after a bookmark import completes and worked, Satrine shows **Import
  Successful** with the counts (for example "Import Successful — Imported 4 bookmarks and 4
  history entries from 2 profiles"). It appears in the Import bookmarks dialog (other browser
  profiles and files), the Welcome page Bring your data step and the Advanced Mode bookmark
  import (file or pasted text), and in a toast.
- **Only when it worked:** the message is set after the import has finished and only when the
  import succeeded. It is cleared when a new import or scan starts, when an import fails, and
  when the file dialog is canceled. The dialog scrolls back to the top so the result banner is
  in view and keeps it there until then; Advanced Mode keeps an inline Import Successful status
  line in the bookmarks panel, so the message also shows in Quiet Browsing Mode (errors always
  show).
- **All 1.6.4 features are included:** the improved bookmark website icons (letter fallback for
  damaged icons, no lost AVIF icons, no localhost or LAN icon lookups from public sites, batched
  icon saves, cache reuse after restart), the 1.6.3 bookmark website icons, the 1.6.2
  desktop-target updates, the bookmarks bar overflow arrow », Satine search in a SQLite database
  and the 1.6.0 tab tools.
- **Downloads:** the GitHub release `v1.6.5` holds the installer (`Install-Satrine-1.6.5.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.5 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 153 unit tests, `npm run test:bookmark-overflow` 47 checks, `npm run test:e2e` 47
  checks (the import step checks that Import Successful appears only after the import and not
  before), Welcome page e2e 5 steps, Advanced Mode e2e 22 steps, `npm run test:update` 26 checks,
  and the installer default-folder check (updates the installed desktop copy in place and leaves
  1.6.5 installed).

---

# Satrine 1.6.4 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.4 makes the bookmark website icons from 1.6.3 more robust: icons load for more
websites, a damaged icon file falls back to the letter badge, and icon fetching stays private and
smooth with large bookmark lists. This installer is not code-signed (same as 1.6.3).

## Highlights

- **No more lost or empty icons:** Satrine now asks websites only for image types it can check
  (WebP, APNG, SVG, PNG and other images), so a site that would answer with AVIF no longer loses
  its icon. If an icon file is damaged and cannot be drawn, the bookmark shows its letter badge
  again in the bar, the Bookmarks dialog and homepage favorites instead of an empty tile.
- **Private icon fetching:** a public website cannot make the icon lookup contact localhost, your
  router or the local network through an icon link or a redirect. A local address is used only
  when it is the bookmarked website itself. As before, icons come from the bookmarked website
  itself, with no cookies, no third-party icon service, and through the same Tor, Free VPN or
  direct route as the tabs, only after the active route is ready.
- **Steadier cache and faster updates:** icons are saved and sent to the window in small groups
  instead of one cache write and one state message per icon. Timeouts, offline starts and server
  errors are no longer remembered as "no icon" for 24 hours; only a clear no-icon answer is. A run
  that reaches its 250-site limit continues at once; other failed sites wait for the next start or
  bookmark change. Memory and disk use one cache cleaner (bookmarked sites only, 30-day icon
  limit, 24-hour miss limit, at most 400 entries), and relative icon links honor `<base href>`.
- **All 1.6.3 features are included:** bookmark website icons in the bar, Bookmarks dialog, »
  More bookmarks menu and My Favorite Websites card; the 1.6.2 desktop-target updates; the
  bookmarks bar overflow arrow »; Satine search in a SQLite database with the Index health panel;
  and the 1.6.0 tab tools.
- **Downloads:** the GitHub release `v1.6.4` holds the installer (`Install-Satrine-1.6.4.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.4 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 152 unit tests, `npm run test:bookmark-overflow` 47 checks (website icons, the
  `/favicon.ico` fallback, a broken icon file falling back to the letter, the letter fallback for
  a site without an icon, and cached icons after a restart with the websites offline), `npm run
  test:update` 26 checks, and the installer default-folder check (updates the installed desktop
  copy in place and leaves 1.6.4 installed).

---

# Satrine 1.6.3 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.3 shows the website's own icon (favicon) on bookmarks instead of a colored letter
when the website has one. The icon comes from the bookmarked website itself, with no third-party
icon service. This installer is not code-signed (same as 1.6.2).

## Highlights

- **Bookmark website icons:** bookmarks in the bar, the Bookmarks dialog, the » More bookmarks
  menu and the My Favorite Websites card on the homepage show the website icon when the site has
  one. Satrine reads the icon links in the website's page (icon, shortcut icon and
  apple-touch-icon, including inline images) and tries `/favicon.ico` when the page names no
  usable icon. A website without an icon keeps the colored letter badge; a custom bookmark letter
  shows too when there is no icon. History and tab badges stay letters.
- **Private by design:** Satrine asks the bookmarked website itself for the icon. It uses no
  third-party icon service, sends no cookies, and fetches icons through the same Tor, Free VPN or
  direct route as the tabs, only after the active route is ready. Only clean image files are accepted (PNG,
  JPEG, GIF, ICO, WebP, BMP and static SVG without scripts or external links, up to 64 KB).
- **Saved icons:** icons are kept in `bookmark-icons.json` in the Satrine data folder for 30 days;
  a website without an icon is asked again at most once a day. Old icons for removed bookmarks are
  cleaned out.
- **All 1.6.2 features are included:** updates install over the installed desktop copy (the
  Desktop version) with `/currentuser /D=<folder>`, the bookmarks bar overflow arrow », Satine
  search in a SQLite database with the Index health panel, and the 1.6.0 tab tools.
- **Downloads:** the GitHub release `v1.6.3` holds the installer (`Install-Satrine-1.6.3.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.3 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 151 unit tests (new tests cover the icon helpers and the app wiring),
  `npm run test:bookmark-overflow` 41 checks (website icons in the bar, menu, dialog and homepage,
  plus the letter fallback for a site without an icon), `npm run test:update` 26 checks, and the
  installer default-folder check (updates the installed desktop copy in place and leaves 1.6.3
  installed).

---

# Satrine 1.6.2 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.2 makes every update install over the installed desktop copy. When you click Update
Satrine or Settings → Updates → Check for updates, Satrine closes and opens Satrine Setup with
the current-user switch and the folder of the installed copy, so the new version replaces the
Satrine you open from the Desktop shortcut. This installer is not code-signed (same as 1.6.1).

## Highlights

- **Updates always apply to the installed desktop copy:** Install update starts Satrine Setup
  with `/currentuser` and `/D=<folder>` (the folder of the installed Satrine copy; `/D` is last
  and unquoted, as NSIS requires). Setup installs the new version in place over the Desktop
  version in the same folder, keeps your settings, bookmarks, history and saved passwords, and
  keeps the Desktop and Start Menu shortcuts pointing at it. An installed copy pins its own
  folder; an unpacked build passes no folder, so Setup updates the existing desktop install
  (or creates it in the default per-user folder `%LOCALAPPDATA%\Programs\Satrine Browser`).
  Portable and single-file builds still show the manual-install message.
- **Clear wording:** the update bar now says that Setup installs the update over this Satrine
  copy (the Desktop version), and Settings → Updates explains that Install update always
  installs over the installed desktop copy in the same folder.
- **All 1.6.1 features are included:** bookmarks bar overflow arrow », Satine search in a SQLite
  database (one-time import of an old `pages.json`, backup copy, recovery), 32 synonym groups and
  word forms, better ranking with explanations, the Index health panel in the dashboard, and
  the 1.6.0 tab tools (tab search, vertical tabs, tab sleep, restore last session, new Tor
  circuit for this site).
- **Downloads:** the GitHub release `v1.6.2` holds the installer (`Install-Satrine-1.6.2.exe`),
  the portable zip, the standalone exe, the clean zip and the signed `update-manifest.json`.
  Installed 1.5.x copies find 1.6.2 on the public legacy feed; 1.6.0 and newer copies find it on
  the GitHub releases check. The installer is not code-signed.
- **Tests:** 149 unit tests (a new test covers the installer arguments and the desktop target),
  `npm run test:update` 26 checks, and the installer default-folder check (updates the installed
  desktop copy in place and leaves 1.6.2 installed).

---

# Satrine 1.6.1 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.1 is the first download with the bookmarks bar overflow arrow and the new Satine
search. Installed Satrine 1.6.0 copies find 1.6.1 on the GitHub releases update check; installed
1.5.x copies find it on the public update feed. This installer is not code-signed (same as 1.6.0).

## Highlights

- **Bookmarks bar overflow arrow »:** when bookmarks do not fit in the bar, a **»** arrow appears
  before the manage button, like Chrome. Click it for a menu of the bookmarks that are not shown;
  pick one to open it in the current tab, or Ctrl+click it to open a new tab. The bar recalculates
  when bookmarks change or the window resizes, and the arrow hides when every bookmark fits. The
  bar no longer scrolls sideways.
- **Satine search in a SQLite database:** the page index moved from `pages.json` to
  `index.sqlite` (tables `pages` and `meta`, built on Node's own SQLite, no new dependency). An
  old `pages.json` index is imported once (a damaged `pages.json` falls back to `pages.json.bak`)
  and kept as `pages.json.migrated`; no new `pages.json` is written. A backup copy
  (`index.sqlite.bak`) is made before the first change of a filled database, and a damaged
  database is restored from it. If `node:sqlite` is missing, existing index files stay untouched
  and the health panel shows the reason.
- **Synonyms and better ranking:** search uses 32 built-in synonym groups with 84 words (for
  example car → automobile, moon → satellite), also for word forms like buying → purchase. Pages
  rank higher when your words are close together or in the title and headings, a page found
  through a related word says "Found with related words: car → automobile", and a page that
  already has the word you typed gets no such line. Word closeness, title matches and related
  words are explained on each result.
- **Index health panel:** the Satine dashboard has a new **Index health** panel with 12 real
  checks: database file, database integrity, indexed pages, stored rows, search terms,
  vocabulary, synonym groups, spam signals, pages due for a fresh crawl, backup copy, recovery
  and crawler. Spam signals and pages due for a recrawl show a Check badge without changing the
  Healthy headline.
- **Also fixed:** metadata-only documents (PDF and Office files) no longer get the "very little
  text" spam signal. Pages are saved one transaction at a time in `index.sqlite`.
- **All 1.6.0 features are included:** tab search (`Ctrl+Shift+K`), vertical tabs, tab sleep,
  restore last session bar, new Tor circuit for this site, and updates from GitHub releases.
- **Downloads:** the GitHub release `v1.6.1` holds the installer (`Install-Satrine-1.6.1.exe`),
  the portable zip, the standalone exe and the clean zip. Satrine 1.6.1 and newer read the public
  GitHub releases of `breakdown6509/satrine-browser`; copies 1.5.x read the public feed
  `breakdown6509/satrine-updates`.
- **Tests:** 148 unit tests (21 in `test/search-engine.test.mjs`), `npm run test:satine` 9 steps,
  `npm run test:bookmark-overflow` 26 checks, `npm run test:update` 26 checks.

---

# Satrine 1.6.0 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.6.0 adds the first part of the 1.6.0 plan and fixes app updates. Installed 1.5.x
copies now find 1.6.0 on the update feed and install it from the GitHub release.

## Highlights

- **Updates from GitHub releases:** Settings → Updates → Check for updates reads the public
  releases of `breakdown6509/satrine-browser`, downloads the new installer, checks its size and
  SHA-256 (from the signed `update-manifest.json` on the release, or the GitHub digest), and
  starts the installer in one click. Automatic checks at start and every 6 hours show the
  update bar. The old update check gave HTTP 404; that feed is public again for 1.5.x copies.
- **Tab search:** `Ctrl+Shift+K` or the title bar button opens a search box that filters open
  tabs by name or address; Enter switches to the highlighted tab.
- **Vertical tabs:** View → Vertical Tabs (or Settings → General) puts open tabs in a 220 px
  strip on the left side.
- **Tab sleep:** Settings → General → "Sleep tabs after 1 hour unused" (off by default) puts
  background web tabs to sleep after 1 hour; they wake on click.
- **Restore last session:** if the last run closed with web tabs open, a bar at start offers
  Restore last session or Start fresh.
- **New Tor circuit for this site:** the tab menu asks Tor for a fresh circuit (SIGNAL NEWNYM)
  and reloads the site when the Tor shield is connected.
- **Code signing (build):** `npm run dist:signed` signs the installer with `CSC_LINK` and
  `CSC_KEY_PASSWORD` and checks the result; `npm run verify:signature` checks the files only.
  See `docs/CODE_SIGNING.md`. The 1.6.0 installer on the Releases page is not code-signed.

---

# Satrine 1.5.1 — Release Notes

Release date: December 24, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.5.1 adds the **Google sign-in bar** to the download files and has all the 1.5.0 features
below. Installed Satrine 1.5.0 copies see the update bar and can update to 1.5.1.

## Highlights

- **Google sign-in bar:** on a Google OAuth sign-in page ("Continue with Google" for another
  website) a bar above the page says "Google sign-in does not work in this browser." and "Open the
  sign-in page in Chrome or Edge to continue." It has **Open in Chrome** and **Open in Edge**
  buttons that open the page where sign-in began (for example GitHub's login page) in that
  browser. Plain Google sign-in pages (Gmail, Google account login) show no bar and work as usual.
- **Docs:** the README is shorter and easier to read, and `docs/PROJECT_AUDIT.md` no longer shows
  a local folder path or old version numbers.
- **All 1.5.0 features:** everything in 1.5.0 is in 1.5.1 too. The 1.5.0 notes follow below.

---

# Satrine 1.5.0 — Release Notes

Release date: December 23, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.5.0 adds **Back up my Satrine** and **Restore my Satrine** for bookmarks, favorite
websites, history, notes, reminders and settings. The Password Vault stays out of that file and
gets its own password-protected backup and restore. Satrine 1.4.0 added Side By Side and
full-screen Escape; 1.3.0 added the free ad blocker.

## Highlights

- **Back up my Satrine:** open Settings → About Satrine (the new **Back up and restore** section)
or Help → Back up my Satrine... and click **Back up my Satrine**. Satrine asks where to save the
backup (default `satrine-backup-YYYY-MM-DD.json` in Documents) and writes one JSON file with your
bookmarks (each keeps its homepage favorite flag), history, notes, reminders and settings. A toast
shows what was saved (for example `Satrine backup saved: 12 bookmarks (3 homepage favorites), 60
history visits, 2 notes, 1 reminder and 27 settings in satrine-backup-2026-12-23.json.`).
- **Restore my Satrine:** click **Restore my Satrine** in the same place (or Help → Restore my
Satrine...), pick a backup file and confirm the question, which shows the backup date, what the
file holds and that saved passwords are not changed. Satrine adds the bookmarks, homepage
favorites, history visits, notes and reminders that are not on this computer yet, applies the
valid settings saved in the backup and shows the result in a toast (for example `Restored 2
bookmarks (1 homepage favorite), 1 history visit, 1 note, 1 reminder and 3 settings.`); the
settings count includes only the settings whose value changed. Items already on this computer
stay, so restoring the same backup twice adds nothing twice. A file that
is not a Satrine backup, is damaged or comes from a different version is refused with a plain
message.
- **Kept out of the Satrine backup:** no saved passwords or Password Vault files (`passwords.json`,
`vault-lock.json`, `hello-unlock.json`) are ever in the Satrine backup, and machine-only settings
keep their local values: added extension folders (`extensionPaths`), the theme background image
settings, the download and torrent folders, the Tor and Free VPN route choices, Remember Me
trusted websites (`trustedSites`) and first-run markers (`firstRunComplete`, `welcomeSeen`,
`voicePermissionGranted`).
- **Password Vault backup (its own password-protected export):** in the unlocked Password Vault,
**Back up vault...** asks for a backup password (at least 8 characters, typed twice) and saves your
logins, categories and one-time code keys in their own `.vault` file (default
`satrine-vault-backup-YYYY-MM-DD.vault` in Documents). The file is encrypted with AES-256-GCM with
a key derived from the backup password by scrypt (N=16384, r=8, p=1); no website, user name or
password is readable in it. **Restore vault backup...** asks for the backup password and adds the
logins from the file to the vault; a login with the same website and user name is updated when
its password, one-time code key, site name or category changed, and other saved logins stay. A
wrong password or a changed file is refused with a plain message (only the scrypt parameters
Satrine writes are accepted from a backup file). If the two backup passwords differ or one is
too short, the form shows why and keeps what you typed. The vault backup and restore need the vault
to be unlocked. The existing plain **Export file...** / **Import file...** stay as they are.
- **Files:** new `lib/satrine-backup.js` (backup build, parse and merge helpers; AES-256-GCM and
scrypt vault backup encryption; merge plan for vault logins). `lib/passwords.js` adds
`listForBackup()` (decrypted logins with one-time code keys for the vault backup only). `main.js`
adds `createSatrineBackup()`, `applySatrineBackup()`, `restoreSatrineBackupFromFile()`, the
`backup:create`, `backup:restore`, `vault:backupExport` and `vault:backupImport` handlers and two
Help menu items. `preload.js` exposes `backupCreate`, `backupRestore`, `vaultBackupExport` and
`vaultBackupImport`. `app/renderer.js` adds the **Back up and restore** section in Settings →
About Satrine and the **Back up vault...** / **Restore vault backup...** forms in the Password
Vault.
- **Tests:** `test/unit.test.mjs` adds 3 tests (now 73 in that file, 137 in `npm run test:unit`):
the backup and restore round trip (bookmarks, favorite flags, history, notes, reminders,
settings, skipped settings, rejects and repeatable merges), the vault backup encryption round trip
(right password, wrong password, changed file, plain export refused, short password refused,
merge plan and a round trip through the Password Vault store with a one-time code key), and
wiring checks. The E2E check for the Add/Edit login form and the generator also covers **Generate**
in the Edit form and saving a login while weak and reused warnings show; the vault backup form
check confirms the typed backup passwords stay in the form after a mismatch error. `test/e2e.mjs` adds vault backup and restore checks inside the Password Vault step
(locked vault backup file, deleted login restored only with the right password) and a new step 46:
Back up my Satrine and Restore (backup file contents, Open Password Vault button, Help menu backup
and restore, removed data and changed settings restored, data added later kept, cancel leaves data
unchanged, a second restore adds nothing and reports 0 settings). The suite now has 47 checks;
closing the last tab is step 47.
- **Update feed:** the feed published with this build offers version 1.5.0 (installer
`Install-Satrine-1.5.0.exe`). Older Satrine installations offer **Update Satrine** when the public
feed is reachable.

### Final Easy Mode and Advanced Mode review (same 1.5.0 build)

- **Google sign-in page unmodified (later, in 1.5.0):** on `accounts.google.com` and
  `accounts.youtube.com` the page preload no longer redefines `navigator.userAgent` (main sets
  Electron's own user agent on the webContents, so the native getter returns the same string as
  the request headers), and those two hosts are left out of ad blocking. This targets GitHub's
  **Continue with Google** account chooser, where clicking the listed Google account did nothing.
  Other sites keep the Chrome identity and ad blocking (`docs/TESTING.md` section 1ao).
- **Google sign-in bar (later, in 1.5.0):** on Google OAuth sign-in pages (the "Continue with
  Google" page for another website) a bar above the page says Google sign-in does not work in
  this browser and offers **Open in Chrome** and **Open in Edge** buttons. A button opens the
  page where sign-in began (for example GitHub's login page) in that browser, or the current
  Google page when there is no earlier page; only an installed Chrome or Edge is offered and
  only https pages open. Plain Google sign-in pages (Gmail, Google account login) show no bar
  and keep working (`docs/TESTING.md` section 1ap).
- **Yahoo Mail messages display (later, in 1.5.0):** ad blocking is now left off on Yahoo Mail
  pages (`mail.yahoo.com` and Yahoo Mail sites in other countries), because the filter lists can
  hide Yahoo Mail's message view: after sign-in, clicking a message left the reading pane blank.
  Network rules, cosmetic rules and page scriptlets are skipped on Yahoo Mail, as if the blocker
  were paused there; other Yahoo sites (for example `www.yahoo.com`) still get ad blocking, and
  Satrine's own tracker blocking still runs (`docs/TESTING.md` section 1an).
- **Control Center on the homepage (Advanced Mode only):** the New Tab homepage now has a
  **Control Center** button above the logo, right-aligned (later, in 1.5.0, the button moved to
  the bottom-left corner of the homepage; `docs/TESTING.md` section 1am). It opens the Advanced
  Control Center with all 15 tools. Easy Mode and Standard Mode never show the button, and the
  main process refuses the request while Advanced Mode is off.
- **New Tab opens at the top:** the homepage no longer jumps to the bottom while the dashboard
  cards load; the search box takes keyboard focus without scrolling.
- **Leaving Advanced Mode:** an open Advanced panel closes at once and a live MultiView layout
  stops. Saved MultiView layouts and all other advanced data stay.
- **Checks:** the E2E suite (47 checks) checks the homepage button hidden in Easy and Standard
  Mode, visible in Advanced Mode, opening all 15 tools, the page staying at the top, and the
  search box focus; the Advanced Mode suite (22 steps) checks the button, the panel close and
  MultiView stop in the Modes step. Unit tests stay at 137.

---

# Satrine 1.4.0 — Release Notes

Release date: December 23, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.4.0 adds **Side By Side** (two pages next to each other in equal halves, from the page
right-click menu) and makes **Escape leave full screen** and return the window to its standard size.
Satrine 1.3.0 added the free ad blocker.

## Highlights

- **Side By Side:** right-click a page (outside a link, selected text or a text box) and choose
  **Side By Side**. The submenu has **Put “<tab title>” on the Right** for every other open tab
  (hibernated tabs are left out; normal tabs pair with normal tabs and private tabs with private
  tabs) and **Open a New Tab on the Right**. The page you right-clicked stays on the left and the
  chosen tab (or a new tab with the cursor in the address bar) opens on the right. Both pages fill
  the page area in equal halves (within one pixel on odd widths) with a 6 pixel gap holding a thin
  divider in the accent color. Use it for two videos at the same time: open one video in each tab,
  right-click the first page and pick the second tab. On YouTube, right-click the page outside the
  video player (for example the title, the area beside the video or the empty space below it),
  because the player itself shows YouTube's own right-click menu.
- **Playback and focus:** both pages stay loaded and visible, so videos in both panes keep playing
  with their sound. Clicking in a pane makes its tab the active tab, so the toolbar, address bar and
  tab strip follow the pane you are using. The split follows window resizes and full screen. If a
  video player's own full-screen button is pressed inside a pane, that pane fills the whole page
  area while it is full screen, the divider hides, and `Esc` returns to the equal split.
- **Ending the split:** **Stop Side by Side** (in the same submenu while a split is active) returns
  to one full-width page. The split also ends when you close either pane, switch to a tab outside
  the split, open a new foreground tab (a normal New Tab or a link that opens in a new tab), when
  one of the panes is hibernated or discarded, or when Advanced Mode MultiView starts. MultiView
  ignores Side By Side and clears it when it becomes active.
- **Escape leaves full screen:** in a full-screen window (`F11` or **View → Toggle Full Screen**),
  `Esc` returns the window to its standard size and restores its earlier bounds. This works when
  focus is in the web page and when focus is in the toolbar or address bar. If a page is in HTML5
  full screen (for example a video player's full-screen button), Chromium handles the first `Esc`
  itself: the video leaves full screen and the window returns to its standard size; a further `Esc`
  in the normal window changes nothing. If a dialog is open in the window UI, `Esc` still closes the
  dialog as before. Inside HTML5 full screen Satrine leaves `Esc` to the page.
- **Files:** new `lib/side-by-side.js` (equal-half page layout with rounding, pane titles, other-tab
  candidates, submenu labels and split state checks). `main.js` adds the split state, layout,
  pane-focus activation, the context menu submenu, the new-tab-in-right-pane flow and
  `handleFullscreenEscape` on every tab page and on the window UI. `lib/adv-main.js` adds
  `isMultiViewActive()` and `stopMultiView()` and calls a new `onMultiViewActive` hook when MultiView
  starts. `app/index.html`, `app/styles.css` and `app/renderer.js` add the divider between the panes
  in the page area.
- **Tests:** `test/unit.test.mjs` adds 2 tests (now 70 in that file, 132 in `npm run test:unit`):
  the layout, titles, candidate list, submenu label and split state helpers, and wiring checks for
  the context menu, layout order, focus, MultiView hook and full-screen Escape. `test/e2e.mjs` adds
  two checks (the suite now has 46): Side By Side (submenu labels, equal panes and gap with the
  divider, pane focus activation and address bar, Stop Side by Side, a new right tab with the
  address bar and a second page loaded beside the first, HTML5 full screen from a pane filling
  the page area and returning to the split on Escape, and ending the split with a normal New Tab)
  and Escape leaving full screen (from the page, from HTML5 full screen and from the toolbar).
- **Audit pass (first 1.4.0 build replaced under the same version):** an independent review
  found that HTML5 full screen from a split pane kept the pane at half width, that private and
  normal tabs could be paired, and three doc inaccuracies; all were fixed. A pane that goes full
  screen now fills the whole page area while it is full screen and `Esc` returns to the split;
  private tabs pair only with private tabs; the docs say that any new foreground tab ends the
  split and that on YouTube the page menu is reached by right-clicking outside the video player.
  The build was tested and published again under the same version.
- **Update feed:** the feed published with this build offers version 1.4.0 (installer
  `Install-Satrine-1.4.0.exe`). Older Satrine installations offer **Update Satrine** when the public
  feed is reachable.

---

# Satrine 1.3.0 — Release Notes

Release date: December 23, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.3.0 adds a **full free ad blocker** that removes ads on Yahoo Mail and other websites.
Satrine 1.2.0 added **Restore to default** and brought the original Satrine artwork back on the default
theme.

## Highlights

- **Ad blocking (on by default):** Settings → Privacy & Security has a new **Block ads on websites**
  switch. It uses the free, open-source Ghostery adblocker engine (`@ghostery/adblocker-electron`
  2.20.3, Mozilla Public License 2.0, no account, key or paid tier) with 15 free public filter lists:
  EasyList and EasyPrivacy (GPLv3 / CC BY-SA 3.0, "The EasyList authors (https://easylist.to/)"), and
  the uBlock Origin lists Badware risks, 2020, 2021, 2022, 2023, 2024, 2025, 2026, uBlock filters,
  Quick fixes, Resource abuse, Unbreak and Privacy (GPLv3), plus uBlock Origin's scriptlet and redirect
  resources. The same lists power uBlock Origin and Ghostery. All licenses are recorded in
  `lib/adblocker-assets/LICENSES.md`, with the full GPLv3 and CC BY-SA 3.0 texts in the same folder.
  Peter Lowe's server list is not bundled because its redistribution terms are not clearly stated.
  Ghostery's EasyList and EasyPrivacy copies comment out rules that duplicate that list; Satrine
  restores those rules when it loads or refreshes the lists, so no EasyList or EasyPrivacy rule is
  lost.
- **What it blocks:** ad scripts, banners, ad frames, tracking pixels and analytics requests (for
  example `ads.yahoo.com`, `geo.yahoo.com`, Google Ads and Google Analytics) are cancelled in the main
  request handler before they leave the browser, in normal, private and Smart Container tabs. Page
  rules hide ad spaces on websites (Yahoo Mail's right rail and search ads, Yahoo's `#adsStream`, and
  many generic ad slots) and run safe uBlock Origin scriptlets on the page (for example `json-prune`
  for Yahoo Mail offers). Page navigations and the built-in Satrine pages are never blocked, and
  local/loopback addresses are not touched. The existing tracker blocking still runs first, so domains
  on the built-in tracker list stay counted as trackers. Redirect rules that replace tracking stubs
  are cancelled like other blocked requests (Electron cancels `data:` URL redirects, so no redirect is
  used). Ad blocking works together with Tor and the Free VPN, and the kill switch still cancels
  traffic when no privacy route is ready.
- **Yahoo Mail Safe Browsing fix:** Satrine Safe Browsing compared page words with trusted brand
  names. Yahoo Mail pages can mention a Gmail account, so `https://mail.yahoo.com/` could open the
  warning "This page says it is Gmail, but the address is different". `brandClaim()` in
  `lib/safe-browsing.js` now skips this check when the page is on an official domain of a trusted
  brand (for example `yahoo.com`). Pages on other addresses that claim a brand are still flagged.
  Unit test added in `test/unit.test.mjs`.
- **Settings, counts and restore:** the switch is on by default. Turning it off or on reloads open
  web pages at once so ad spaces return or hide again. Settings → About Satrine shows "N ads · M
  trackers · …" in **Blocked this session**, and the Privacy Checkup card shows the ads blocked and
  whether ad blocking is on or off. **Restore to default** and **Reset privacy and homepage settings**
  (Satrine Rescue) turn ad blocking back on.
- **Offline lists and automatic updates:** the 15 lists and resources are bundled in
  `lib/adblocker-assets/` (about 6.2 MB) so ads are blocked on the first start without a network
  connection. The compiled engine is cached in the Satrine data folder (`adblock-engine.bin`, about
  6.9 MB, with `adblock-lists.json` info), so later starts load it in a few milliseconds instead of
  parsing the lists again. When a privacy route is connected, Satrine refreshes the lists from
  Ghostery's public list files through the active Tor or Free VPN route 25 seconds after start and
  checks again every 6 hours; lists older than 4 days are replaced only after the new engine is
  built successfully. A failed or invalid download keeps the current lists. Lists are not fetched
  while ad blocking is off or while an enabled Tor or VPN route is still connecting, so turning ad
  blocking on during startup does not count as a failed update.
- **Files and dependencies:** new `lib/adblocker.js` (engine load, cache, refresh, request matching
  and page rule handling), `lib/adblocker-assets/` (15 filter lists, `ublock-origin-resources.json`,
  `LICENSES.md`, `GPL-3.0.txt` and `CC-BY-SA-3.0.txt`), and direct dependencies
  `@ghostery/adblocker-electron` and `@ghostery/adblocker-electron-preload` 2.20.3. Ghostery's
  sandboxed preload script is registered on every tab session (normal, private and containers); two
  IPC channels serve page rules for http(s) pages only and check that the sender frame and the page
  address are http(s) pages.
- **Tests:** new `test/adblock.test.mjs` (6 tests) runs in `npm run test:unit` (now 130 tests): the
  exact set of 15 free lists, resources and license texts, cancelling ad and tracking requests
  (Yahoo, Google, Taboola, Scorecard Research, 2o7.net and a 2026 uBlock rule) while keeping normal
  sites, restored dedupe rules, Yahoo Mail cosmetic filters and scriptlets, the engine cache, list
  refresh with a mock fetch (new rules, same lists, network failure, invalid lists, restart), and
  wiring checks. `test/e2e.mjs` adds an
  ad-blocking step right after the local tracker step (the suite now has 44 checks): on a local
  `demo.localhost` page two ad requests are cancelled and counted, the base, id and class ad slots are
  hidden while normal content stays visible, the Settings switch turns ad blocking off, the open page
  reloads and the ad spaces return with no new blocked ads, and switching it on again reloads the page
  and blocks and hides the ads again. The Advanced Mode test now counts the new **Ad blocking**
  feature row in the Satrine Features section (66 rows; its 15 tool buttons are unchanged).
- **Audit pass (first 1.3.0 build replaced under the same version):** an independent review found
  filter gaps and hardening items; all were fixed and the build was tested and published again.
  Added the missing uBlock 2025 and 2026 lists (13 to 15 lists); restored 473 EasyList and
  EasyPrivacy rules (464 domains, for example `taboola.com`, `scorecardresearch.com` and `2o7.net`)
  that Ghostery had disabled as duplicates of the non-bundled Peter Lowe list; added the GPLv3 and
  CC BY-SA 3.0 texts and a dedupe note to the license file; added sender frame URL checks to the two
  page-rule IPC handlers; list refresh now waits for a ready Tor or VPN route; the README no longer
  says the 44-step suite runs on the portable folder (it runs on the packaged exe).
- **Update feed:** the feed published with this build offers version 1.3.0 (installer
  `Install-Satrine-1.3.0.exe`). Older Satrine installations offer **Update Satrine** when the public
  feed is reachable.

---

# Satrine 1.2.0 — Release Notes

Release date: December 23, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.2.0 adds **Restore to default** and brings the original Satrine artwork back on the default
theme. Satrine 1.1.0 added the update prompt and signed update feed.

## Highlights

- **Restore to default (Settings → Appearance):** a new **Restore to default** button at the bottom of the
  Appearance settings card puts the theme and every other Satrine setting back to its default value:
  Satrine Dark theme, no custom accent color, no theme background image, Standard mode, normal text
  size, normal interface scale, default privacy, search engine, AI, accessibility, notifications and
  update settings (automatic update checks on, and so on).
  A confirmation step asks first. **Restore to default** swaps to **Yes, restore defaults** and
  **Cancel**, and keyboard focus moves to the confirm button; Cancel keeps the current settings and
  returns focus, and Yes, restore defaults applies them at once without a restart. The Settings
  dialog and the title bar update straight away. The restore runs as one batch: no per-setting undo
  entries or appearance activity rows are added.
  Bookmarks, history, saved passwords, open tabs, downloads, added extensions, Remember Me trusted
  websites, personal Quick Shortcuts and Quick Links, Family & Friends links, learned lessons, the
  onboarding and Welcome markers, the microphone permission and the Tor / Free VPN route choices
  stay as they are.
- **Original Satrine logo on the default theme:** when the theme is the default Satrine Dark theme with
  no custom accent color and high contrast is off, the Satrine logo in the title bar and on the New
  Tab, Welcome, Torrents and Satine results pages shows its original purple, blue and orange colors,
  the same as the desktop icon and the app icon. The tint filter is switched off on those surfaces,
  so the artwork is shown as drawn (only the drop shadow stays). Other themes, custom accent colors
  and the high-contrast accessibility option still tint the logo with the active theme colors, and
  changing the theme or accent updates the logo at once on open pages. Restoring the default theme
  with **Restore to default**, or choosing Satrine Dark again and clearing the custom accent, brings
  the original artwork back.
- **Help text:** the Theme, Custom accent color and Color wheel descriptions now say that the default
  Satrine Dark theme with no custom color shows the original purple, blue and orange logo artwork.
- **Tests:** `test/e2e.mjs` adds step 42, **Restore to default resets the theme and settings and brings
  the original Satrine logo back** (the suite now has 43 checks), and the theme step (step 11) now
  checks the original artwork on the default theme and when the theme returns to Satrine Dark. Step
  42 also uploads a theme background image, adds a Quick Link and a Quick Shortcut, checks the
  confirm-button focus, and checks that the restore removes the background image and keeps the
  quick items. `test/unit.test.mjs` adds checks for `logoOriginalFor`, the `logo-original` rules on
  all five logo surfaces and the Restore to default wiring (still 124 tests).
- **Update feed:** the feed published with this build offers version 1.2.0 (installer
  `Install-Satrine-1.2.0.exe`). Satrine 1.1.0 and older installations offer **Update Satrine** when
  the public feed is reachable.

---

# Satrine 1.1.0 — Release Notes

Release date: December 22, 2026
**SATRINE — Designed for the Way You Browse.**

Satrine 1.1.0 adds update prompts. Satrine 1.0.0 was the first release under the Satrine name: it is
the former Saturnex browser, renamed and rebuilt from the supplied Satrine logo picture.

## Highlights

- **Update prompt (Update Satrine):** Satrine now checks the public signed update feed automatically a few seconds after it starts and then every 6 hours. When the feed offers a newer version, a bar at the top of the window says **"Satrine <version> is ready."** with the signed release notes and two buttons: **Update Satrine** and **Later**. **Update Satrine** downloads the installer, checks its size and SHA-256 fingerprint against the signed feed, closes Satrine and opens Satrine Setup; **Later** hides the bar for that version. Settings → Updates has a new **Check for updates automatically** switch (on by default), and a manual **Check for updates** that finds a newer version shows the same bar. The feed is published with `npm run publish:update` (`scripts/publish-update.mjs`): it signs `update-manifest.json` with the Satrine update key, uploads `Install-Satrine-<version>.exe` to the GitHub release `v<version>` and commits the signed manifest to the public `breakdown6509/satrine-updates` repository; the app reads `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`. The package version is now 1.1.0. The end-to-end updates step starts the app against a signed loopback feed with a short automatic-check delay, checks that the update bar and the **Update Satrine** button appear without any click, that **Later** hides the bar for that version and a newer version shows it again, that wrong bytes are refused with a retry button, and that **Update Satrine** downloads and verifies the installer and then tries the install step. Details are in `docs/TESTING.md` section 1r.
- **Accessibility: axe-core checks and screen-reader fixes:** the end-to-end suite (`npm run test:e2e`, now 42 checks) runs axe-core inside the real app on the Welcome page, New Tab, Settings, Help & Support and the Advanced Control Center and fails on any violation. What the checks found is fixed: each dialog is one dialog named by its visible title and described by its visible subtitle (the old inner dialog had no name and the modal root was a second unnamed dialog); every Settings switch is named by its visible title and described by its help text; the Tor shield button includes its visible state (`Tor On`, `Tor 45%`, `Tor Off`) in its accessible name; tabs are a labelled group of separate tab and **Close tab** buttons with `aria-current` on the active tab instead of a tab role wrapping the close button; the toolbar and the bookmarks bar are labelled landmarks; the New Tab **Appearance / Themes** button is named by its visible text; Advanced Control Center tool cards hold separate open and pin buttons, and its tools bar is a labelled group. The main dialogs were also checked with Windows Narrator and NVDA (portable 2026.3.3): UIA tree dumps for the first-run card, Settings, Help & Support, Password Vault, History, Bookmarks, Downloads and What Just Happened, NVDA speech-log captures of the Settings dialog and switch, Bookmarks dialog and Help & Support, and a Narrator run with the first-run card, Settings and Help & Support in front. Details and capture limits are in `docs/TESTING.md` section 1q.
- **New slogan and tagline:** the slogan is now "Designed for the Way You Browse." (it replaced "A Better Way to Browse.") and the tagline is now "Meet Satrine. Your browser. Your way." (it replaced "Meet Satrine! it's Your internet, your way."). The slogan appears on the Welcome page (hero and closing), the New Tab page, the static welcome entry, the first-run setup card and the Settings About box; the tagline appears on the Welcome page, the New Tab page and the static welcome entry. The package description and the default-browser registration use the new slogan too. The first-launch E2E step checks the new wording on the Welcome page, New Tab page, static entry, first-run card and Settings About box and checks that the old slogan and tagline are gone; the Welcome test checks the new Welcome heading and hero tagline, and the installer check checks the new wording and the absence of the old slogan and tagline inside the installed app.asar.
- **Password Vault one-time codes (TOTP):** saved logins can now keep a one-time code key (a Base32 setup key or an `otpauth://totp/...` link) next to the password. The key is encrypted with Windows `safeStorage` like the password and is never shown again in the form or returned by the vault list. The unlocked vault shows the current 6-digit code and a countdown in the login row with a **Copy code** button (cleared from the clipboard automatically), made with the same SHA-1, 6-digit, 30-second generator as the vault's own 2FA lock. Autofill fills the code into the sign-in page's one-time code field on the matching website on normal tabs, sign-in popups and the Forgotten Password Assistant, including a second sign-in step that asks only for the code (when exactly one saved login for that website has a key) and a page that already filled the password (only when the user name matches). Card security code fields are never treated as one-time code fields, private tabs never get the code, and export files do not include the keys. The Vault E2E step covers the whole path (see `docs/TESTING.md` section 1o).
- **Welcome page import step:** the Welcome page now starts with a **Bring your data** step, so new users do not have to find the importer in the menu. It scans this computer for other browser profiles and imports their bookmarks and history in one click. Saved passwords stay behind a clear consent box (**Also import saved passwords.**), which is empty by default. With the box empty, no saved password is read or imported. With the box ticked, the saved passwords go into the Password Vault and the result line reports them. The main process imports passwords only when the Welcome page sends both the ticked consent box and the saved-passwords choice. `npm run test:welcome` now has 5 steps, including the import step (Chrome, Edge, Firefox and Opera profiles, plus a settings-only profile that is listed as **Empty** and not offered; Chrome and Edge have a real Windows DPAPI-encrypted saved password and Firefox has one in its `logins.json` + `key4.db`): no password imports without consent, the vault holds the decrypted logins after consent, also when the consent import runs before the vault lock is set up, and the import never changes profile settings.
- **Password Vault form password check:** the Add/Edit login form and the Generate button now check the password before it is saved. A weak password shows **Weak password** with the reasons; a password used on another saved login shows **Reused password**; and a single-password breach check (only the first 5 characters of a SHA-1 hash leave the computer, the answer is not saved) shows **Found in known data breaches (N times)** or **Not found in the known breach list** with the caveat sentence. Warnings never block saving. The step 30 E2E checks and new unit tests cover typing, Generate and the Edit login form.
- **Old welcome copy removed:** the Welcome page, New Tab page and static welcome entry no longer show "A cleaner, calmer browser with privacy tools that are easy to use." or "Just open Satrine and enjoy a better way to browse." One tagline now sits under the slogan (see the slogan and tagline bullet above). The first-launch E2E step checks that the old copy is gone.
- **Title bar and built-in page logos follow the theme:** the Satrine logo in the title bar and on the Welcome, Torrents and Satine results pages now uses the same SVG tint filter as the New Tab emblem (`#satrine-logo-tint`), so it takes the colors of the active theme, the high-contrast option and any custom accent color picked with the color wheel. `app/renderer.js` paints the title bar filter, `app/tab-preload.js` (`applyLogoTint`) updates the filter on every built-in page, and `lib/theme-color.js` (`logoFilterFor`) picks the theme or yellow high-contrast colors in one place. The theme E2E step checks the title bar tint through accent, preset and high-contrast changes and checks the Welcome, Torrents and Satine logos under a custom accent, Satrine Light and high contrast.
- **Vault breach-check caveat text:** the Password Vault breach-check results now say plainly that a breach check does not prove a password is completely safe, both when a breach is found and when none is found. When a breach is found, the results also say to change that password. The vault breach step in `test/e2e.mjs` now asserts this wording.
- **Remember Me across app starts:** session cookies for normal tabs are now saved encrypted on exit and restored on the next start, so trusted websites stay signed in when Remember Me is off while untrusted session cookies are removed. New `npm run test:remember` (three app starts) and a new unit test cover this.
- **Popup safety and dialog focus E2E checks:** `test/e2e.mjs` (`npm run test:e2e`) now also checks that a flagged popup shows the safety warning, a popup whose loaded content looks like a fake support scam is caught after load and reopened in a warned tab, and dialogs keep keyboard focus inside across redraws and restore it to the control that opened them.
- **Welcome page launch tests:** `test/welcome-e2e.mjs` (`npm run test:welcome`, also with `SATRINE_E2E_EXE` for a packaged build) covers the remaining Welcome page launch paths in the real app: a first run launched with a link opens the link and skips Welcome, the first normal launch shows Welcome once, **Start browsing** turns Welcome into a New Tab when it is the only tab, and a second normal launch skips Welcome.
- **New Tab fix:** long "Recently Visited" names now end with "…" inside their card and no longer
  run across the "My Downloads" card. Long download file names wrap inside their card. Hovering a
  recently visited name shows the name the card holds (recent titles are capped at 120 characters).
  The regression test is `test/newtab-overflow.mjs`.
- **Independent SATINE search engine (Phase 1 + real Phase 2):** Satine now has its own crawler,
  own full-text index (inverted index with BM25), own ranking with explanations, typo correction,
  prefix matching, suggestions, search operators, filters, result views (Web, Documents, News,
  Developer, Academic), SafeSearch, spam signals and language detection. The private **Satine index
  and crawler** dashboard (Settings → Search engine section → **Open Satine Dashboard**) shows real
  crawl statistics, starts and stops crawls, edits crawl limits, tests ranking, recrawls or removes
  pages and clears the index. Data stays on this computer in `%APPDATA%\Satrine\search`
  (`SatrineData\search` in portable mode). No other search engine is called and no third-party
  results are shown. Robots.txt is obeyed on every redirect hop and on sitemap fetches; a page that
  becomes `noindex`, robots-blocked, a duplicate or is gone is removed from the index on its next
  crawl; robots.txt is read again after 30 minutes (a 401/403 robots.txt blocks the whole site).
  An interrupted crawl queue continues on the next start or with **Continue crawl**. Not built yet:
  image, video, shopping, local, jobs and AI-answer search, a Search Quality dashboard screen, an
  admin passcode, a hosted API and distributed scale — see [docs/SEARCH_ENGINE.md](docs/SEARCH_ENGINE.md).
- **New identity:** Satrine logo (planet emblem and wordmark), app icon, installer icon, favicon,
  PNG and SVG brand files, and Deep Navy (`#102A43`) / Satrine Blue (`#318BCB`) colors across the
  window, built-in pages, Welcome page, Torrents, Satine results and dialogs.
- **14 themes**, including **Satrine Dark** (default), **Satrine Light**, **Match Windows**
  (follows the Windows light/dark setting, including the window caption buttons), Warm Amber and
  more; custom accent color and background image still work.
- **Homepage logo follows the theme:** the Satrine emblem on the New Tab page keeps its artwork
  but takes the colors of the active theme or custom accent color. It turns amber for Warm Amber,
  violet for Amethyst, yellow for High Contrast and the high-contrast option, blue for the blue
  themes, and follows any color picked with the color wheel, on open New Tabs too. The same tint
  now applies to the title bar logo and the Welcome, Torrents and Satine results page logos.
- **Desktop icon: just the emblem, no tile:** the app, taskbar, installer and favicon icons now
  show only the Satrine planet emblem on a transparent background. The blue background tile is
  gone, and the icon has no "Satrine Browser" wording. The emblem is bigger: it is cut to its
  visible pixels and is as wide as the Google Chrome and Microsoft Edge icons on the desktop and
  taskbar, while it keeps its own wider-than-tall shape. The Windows icon file keeps all sizes
  from 16 to 256 px.
- **Google and YouTube sign-in fixed:** Google showed "This browser or app may not be secure"
  because Satrine claimed to be Google Chrome while other browser signals (User-Agent Client
  Hints, fingerprint shielding) said Chromium/Electron. Sign-in pages on `accounts.google.com`
  and `accounts.youtube.com` now get Electron's own user agent for the tab or popup, its frames
  and their requests, and keep the real Chromium client hints, timezone, graphics and WebRTC
  values, while other sites keep the Chrome-style identity. User-Agent Client Hints now carry
  Chrome's real GREASE brand, version and order for the bundled Chromium version, send only the
  low-entropy hints unless a site asks for more with `Accept-CH`, and the user agent uses
  Chrome's reduced `Chrome/<major>.0.0.0` form. The email step of YouTube sign-in gets Google's
  normal answer (not the rejection page) in normal tabs, private tabs and sign-in popups, with
  the Tor shield on or off.
- **Settings center:** search box plus 16 categories — All settings, General, Appearance,
  Easy Mode, Accessibility, Privacy & Security, Search Engine, AI Assistant, Bookmarks, Downloads,
  Passwords, Extensions, Notifications, Startup Behavior, Updates, About Satrine. Every row is a
  working control.
- **Yahoo search** added to the engine list: Satine (built in, default), DuckDuckGo, Google, Bing,
  Yahoo, Brave Search, Startpage, Ecosia. Change it at any time in Settings → Search Engine or
  during first-run setup.
- **Application updates (Settings → Updates):** shows the current version and the version offered
  by a signed update feed, downloads the installer with progress, verifies the Ed25519 signature of
  the update list (version, address, size, release notes, date) plus the size and SHA-256
  fingerprint of the installer, and only then offers **Install update**. Unsigned, changed or
  wrong-fingerprint updates are refused. Install update closes Satrine and opens the Satrine Setup
  window, which shows its steps, progress bar and finish page. Older downloaded installers are
  removed when a new one is downloaded. Portable and single-file builds do not install updates in
  place; Satrine tells the user to use the downloaded installer or new portable build.
- **Tab tools:** pin tabs (pinned tabs stay first in the strip, show a pin mark and have no close
  button), tab groups with a name and color (create, add, rename, recolor, remove and ungroup from
  the tab context menu, the **Tabs** menu or the group label), duplicate tab, reopen closed tab
  (`Ctrl+Shift+T`, also in the **Tabs** menu and tab context menu) and close other tabs. Pinned tabs
  and groups are saved with the session so Satrine Rescue restores them.
- **Explain it (Easy Mode only):** highlight a word or short sentence (up to 600 characters) on a
  webpage and a small **Explain it** button appears next to the text; click it to read a
  plain-language explanation in a large-text dialog with **Explain it simpler**. Right-click a
  highlighted phrase for **Explain it in Simple Words**, or right-click a single word for
  **Explain “word” in Simple Words** (words in any language work). Satrine AI answers in
  simple-language mode, and only the picked words are sent to the AI service, never the page text.
  When AI is off or
  busy, a built-in offline list of 61 common computer and web words answers instead and is labelled
  as not AI. The **Explain it** toggle in Settings → Easy Mode and accessibility (on by default)
  hides the button and the right-click item when off. Standard and Advanced Mode never show it.
- **Clear history by date:** History dialog has a range selector (All time, Last hour,
  Last 24 hours, Last 7 days, Last 4 weeks) with Undo.
- **First-run setup:** shows the Satrine logo, the tagline and a short privacy explanation next to
  the existing Easy Mode, theme, search engine and optional AI choices. Every step is skippable.
- **Crash handling:** a crashed browser window now records an activity event and reloads in place;
  a crashed page keeps its error page and reload path.
- **Documentation:** README, this release note, `docs/PROJECT_AUDIT.md` and `docs/TESTING.md`.

## SATRINE Advanced Mode (Advanced Control Center)

- **Advanced Mode** sits next to Easy Mode and Standard Mode. The **SATRINE Advanced Control
  Center** opens from the shield button on the toolbar, the **Advanced** menu, `Ctrl+Shift+E` or
  Quick Commands (`Ctrl+Shift+P`). It has 10 categories, a searchable tool list, favorite and
  hidden tools, quick actions, status indicators and recent activity. Easy and Standard Mode keep
  their interface, and switching modes never deletes advanced data (`advanced.json`).
- **15 tools in three releases:** Release 1 — Site Control Center, Tracker Intelligence, Tab
  Command, Bookmark Intelligence, Cookie Control; Release 2 — Extension Permissions, Interface
  Architect, Performance Profiles, Smart Containers, Universal Display; Release 3 — MultiView,
  Session Vault, Quick Commands, Media Studio, Connection Inspector. Each tool uses real browser
  engine APIs; the full list, controls and limits are in `docs/ADVANCED_MODE.md`.
- **Settings → Satrine Features:** a new settings category lists every Satrine feature with a
  short note in five groups: the three browsing modes, 15 browsing and everyday tools, 23
  Satrine Companion and ease-of-use tools (My Notes, Website Reminders, Check This Website,
  Translate This Page, Read This Page to Me, Permission Guardian, Privacy Checkup, Family &
  Friends, Learn As You Browse, Scam Alert Translator, Where Was I?, Printable Help Center, Talk
  to Satrine, Simple Download Center, Daily Dashboard, My Favorite Websites, Explain it, custom
  homepage and default browser, Big Button Mode, Quiet Browsing Mode, Accidental click
  protection, first-time onboarding and habit suggestions), 9 privacy and security features and
  the 15 Advanced Mode tools — 65 rows in all. Each Advanced tool has an **Open** button (in
  Standard or Easy Mode a warning says that Advanced Mode is off, also with Quiet Browsing Mode
  on), the settings search box filters the rows, and the list uses the same style as the rest of
  Settings.
- **Robustness fixes found by the Advanced Mode test run:** the tool tab bar keeps its scroll
  position on redraws and scrolls the active tool into view (later, in 1.5.0, the tab bar became
  a wrapped grid of all 15 tools with no sideways scrolling and that scroll code was removed);
  typed words survive a background
  state update; saved MultiView layouts restore with their real pane count; the Quick Commands
  palette takes focus at once; the floating media window keeps its remembered size and position
  on scaled displays.
- **Tests:** 28 Advanced Mode unit and source tests (95 unit tests in total) and a 21-step
  end-to-end run over all 15 features, the modes, the Satrine Features settings section and a
  restart; see `docs/TESTING.md`.

## Quick Shortcuts: My Email, My Bank and your own links

- **Add your email and bank:** on New Tab and Easy Mode home, **My Email** and **My Bank** show an
  **Add** button until they are set up. Clicking the tile opens the SATRINE provider list in the
  main window: 10 email providers (Gmail, Outlook.com, Yahoo Mail, iCloud Mail, Proton Mail, Zoho
  Mail, GMX, AOL Mail, Fastmail, Tuta Mail) and 46 banks from the United States, the United
  Kingdom, Canada, Australia, India and Europe, each with **Other email provider…** / **Other
  bank…** for any name and sign-in address. A search box filters the list.
- **Sign in and connect:** pick a provider, press **Open sign-in page**, and Satrine opens that
  provider's own page in a new tab. Sign in there as usual and press **I have signed in**: the
  shortcut is then connected to that provider and opens it from now on. Satrine never sees or
  stores your password. For Gmail, Outlook.com, Yahoo Mail, iCloud Mail and Proton Mail, Satrine
  also checks for the provider's sign-in cookie every 2 seconds and marks the shortcut **Signed
  in** by itself. For banks and other websites **I have signed in** confirms the sign-in.
  The saved signed-in state is not checked again after the dialog closes; the tile always opens
  the provider page, which asks for a sign-in when needed.
- **No more dead or wrong shortcuts:** My Email no longer sits on a fixed Gmail address, and My
  Bank no longer searches the web for banks. **Family and Friends** opens its dialog.
- **Edit and customize:** **Settings → Appearance → Home dashboard → Edit shortcuts** (or the new
  **Edit shortcuts** button on the dashboard) opens the Quick shortcuts editor. Change or remove
  My Email / My Bank providers, edit, reset or hide the other built-in shortcuts (Shopping,
  Family and Friends, News, Weather, My Calendar), add up to 20 personal shortcuts with your own
  name and website address, move them up or down, remove them, and **Restore default shortcuts**.
  To rename a built-in shortcut, leave the website address empty: it keeps its search or dialog
  (for example a renamed News shortcut still searches for news). Adding an address opens a
  website instead. Choices are saved in `settings.json` (`quickLinks`, `quickShortcuts`,
  `quickHidden`) and checked again on every load.
- **Bank sign-in pages:** ING opens `mijn.ing.nl/login`, Deutsche Bank opens
  `meine.deutsche-bank.de` and Société Générale opens its Espace Client sign-in page directly.
  The other banks open their official website, which carries the sign-in link.
- **Satrine Features and tests:** `lib/quick-links.js` with 13 unit tests, a 10-step Quick
  Shortcuts end-to-end test (`npm run test:quick-links`, now also part of `npm test`) and the
  Satrine Features entry for the Daily Dashboard mention the shortcut setup. The last end-to-end
  step chooses Gmail, checks that `https://mail.google.com/` opens in a new tab, and checks that
  the dialog connects by itself when a Gmail sign-in cookie is present. See `docs/TESTING.md`.

## Code review fixes

- **Install update opens the installer again:** the helper that starts the downloaded installer after
  Satrine closes now waits with `ping` (the old `timeout` command fails without a console) and
  passes its command to `cmd.exe` unchanged, so spaces in the path no longer break quoting. The
  Satrine Setup window opens after Satrine exits.
- **Retry Tor and Free VPN:** Retry Tor from the off state now uses the normal Tor switch, so it
  pauses torrents, stops the Free VPN and blocks external traffic until Tor is ready. When Tor is
  already on, Retry Tor stops the Tor manager properly (including a reused Tor process) and waits
  for the SOCKS port before it starts Tor again. Turning the Free VPN on or retrying it blocks
  external traffic until it connects. Tabs that were held while a privacy route was connecting now
  load at once when Satrine switches to Direct, and a navigation error cannot reject the proxy
  change.
- **Local address check:** only a real `127.x.x.x` address counts as loopback. A host name such as
  `127.example.com` no longer skips the privacy route, tracker blocking or Safe Browsing warnings,
  and never gets password autofill over plain HTTP. `[::1]` addresses open over `http://` like
  other local addresses.
- **Password Vault:** CSV import keeps a password that contains a line break. A new login keeps its
  whole typed form (website, site name, user name, password and category) when a background update
  redraws the vault dialog. Saved logins can keep an encrypted one-time code (TOTP) key, show and
  copy the current 6-digit code, and autofill it on the matching normal sign-in page (not in
  private tabs).
- **Vault dialog redraws:** an async check (Windows Hello) that finishes while the vault dialog is
  open can redraw the Edit login form; the remove-one-time-code tick is now kept across that redraw
  like the typed form fields.
- **Import and dialog buttons:** **Select all profiles** in Import now includes profiles that have
  only history, settings or passwords. **Settings** buttons inside Help, Rescue, Reading Comfort,
  Privacy Checkup and Learn open Settings.
- **Rescue, Satine and bookmarks:** error codes such as `constructor` no longer break the error
  explanation, a bad Satine result limit falls back to 24, an out-of-range HTML character code no
  longer stops a bookmarks import, and Tor restarts after a failed start.
- **New Tab, Explain it and autofill:** the New Tab dashboard does not redraw when its data did not
  change, so focus and clicks stay. The Help shortcut sends its action once. The Explain it button
  stays hidden in all editable fields, and the saved-login chooser can open again after a failure
  and keeps one Escape key listener.
- **Build:** `prepack`, `predist` and `prestandalone` regenerate `build/icon.ico` first, and
  `build/` is no longer ignored, so packaging works from a clean checkout.

## Downloads (files in `dist/`)

| File | What it is |
| --- | --- |
| `Install Satrine.exe` | Windows installer (per user, no admin rights needed). Installs Satrine Browser with Desktop and Start Menu shortcuts and an uninstall entry. |
| `Satrine-Portable-1.0.0-win-x64.zip` (and folder) | Portable build: unzip, run `Satrine Browser.exe`. Data stays in `SatrineData`, downloads in `Downloads` next to the exe. |
| `Satrine-Standalone-1.0.0-win-x64.exe` | Single-file standalone app. No install; data and downloads stay in folders next to the exe. |
| `Satrine-Browser-1.0.0.zip` | Clean mock-run zip for testers: only `Install Satrine.exe` and `README.txt` at the top level, with no project files or folders. Rebuild it after a new build with `python scripts/make-clean-zip.py`. |

Brand files: `app/brand/` (PNG logos, horizontal and square logos, SVGs, favicon) and `build/`
(`icon.ico`, `icon.png`).

## Upgrade and rollback

- Install 1.0.0 over an older Satrine build with `Install Satrine.exe`; your data in
  `%APPDATA%\Satrine` stays.
- To roll back, run the earlier `Install Satrine.exe` again. Settings, bookmarks, history and
  saved passwords are kept.
- Future updates can be delivered from your own signed feed: see README → Application updates and
  `scripts/make-update-manifest.cjs`.

## Known limitations

- Satine's own web index is local and small: it holds only pages that the user's crawler fetched
  on this computer (practically up to about 20,000–50,000 pages). It is not a web-wide index.
  PDF/Office documents are indexed from metadata only; image, video, shopping, local, jobs and
  AI-answer search are not built yet. Crawler traffic uses a direct connection (not Tor or the VPN).
  There is no Search Quality dashboard screen (`evaluate()` is library and test only) and no admin
  passcode (the dashboard is a main-window modal guarded by IPC sender checks). See
  `docs/SEARCH_ENGINE.md` for details, limits and infrastructure needs.
- No update server is hosted for this build, so Settings → Updates reports that no update source
  is configured until `SATRINE_UPDATE_FEED` points to a signed feed.
- No automatic rollback; to go back to an earlier version, run that version's `Install Satrine.exe`.
- Automatic install of updates is for installed copies only (portable and single-file builds are
  updated by hand).
- Installation progress is shown by the Satrine Setup window, not inside the browser window.
- Custom search engine URL templates are not supported (fixed engine list).
- Account sync is not included.
- Windows-specific extras that need hardware (Windows Hello, live speech recognition, real
  Cloudflare WARP connectivity) are left for manual checking; see `docs/TESTING.md`.

## Checksums and test results

See `docs/TESTING.md` for build hashes and the full test report.
