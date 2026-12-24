# SATRINE Advanced Mode — Development Tracker

Project: Satrine Browser 1.0.0 (Satrine Web Browser) — Advanced Mode expansion, 15 features in
three releases, unified in the SATRINE Advanced Control Center.

Date: December 22, 2026. Engine: Electron 45.8.2, Chromium 156.0.8078.159, Node 22 (Electron
runtime). Platform: Windows x64.

The existing source was backed up before any change (full project backup folder outside the
working tree, plus the build16 source snapshot). No existing feature, mode or file was removed.
All changes are new files plus small, additive hooks in `main.js`, `preload.js`,
`app/renderer.js`, `app/index.html` and `app/tab-preload.js`.

## Shared Architecture

| Item | Detail |
| --- | --- |
| Main process module | `lib/adv-main.js` — `createAdvanced(ctx)`; one IPC channel `adv:call` with trusted-sender check; state file `advanced.json` in the user data folder (atomic write: temp file + rename); events to the renderer with `sendCommand('adv-event', { section })`. |
| Pure logic libraries | `lib/adv-release1.js` (53 exports), `lib/adv-release2.js` (44 exports), `lib/adv-release3.js` (34 exports). No Electron imports, unit-tested. |
| Renderer | `app/advanced.js` (core: styles, action/change/input dispatch, palette, sidebar, MultiView bar, shortcuts, gestures), `app/advanced-r1.js`, `app/advanced-r2.js`, `app/advanced-r3.js` (panels registered in `window.SatrineAdvRegistry`), `app/advanced.css`. |
| Hooks | `main.js`: advanced module creation, permission handlers, `webRequest` hooks (tracker, headers, requests, redirects, errors), container session setup, layout, tab events, menu item, shortcuts, popup blocking, extension filter. `preload.js`: `advCall`. `app/renderer.js`: `window.SatrineUI` bridge and `SatrineAdvanced.attach/render/onCommand/onBrowserState`. `app/tab-preload.js`: display style layer, consent banner detection and clicks, media snapshot and commands, sync scroll relay. |
| Media floating window | `app/media-float.html`, `app/media-float-preload.js`, `app/media-float.js` (sandboxed BrowserWindow with strict CSP and a two-function bridge). |
| Tests | `test/advanced.test.mjs` (unit and source checks), `test/advanced-e2e.mjs` (end-to-end in the real Electron app, local HTTP server, works with the dev app and with a packaged exe through `SATRINE_E2E_EXE`). Existing `test/unit.test.mjs` and `test/e2e.mjs` kept. |
| Dependencies | None added. Uses existing Electron APIs and the existing project dependencies only. |
| Modes | Advanced UI is active only in Advanced Mode. Easy Mode and Standard Mode keep their existing interface. Advanced settings stay in `advanced.json` while another mode is active. |

---

## Release 1 — Core Advanced Features

Milestone status: **Complete** — unit tests, end-to-end tests and Release 1 build verified.

### 01. SATRINE Site Control Center

- Implementation status: Done.
- Files: `lib/adv-release1.js` (site rules, presets, permission evaluation, history), `lib/adv-main.js` (site methods, `decidePermission`, permission history), `app/advanced-r1.js` (panel and actions), `app/advanced.css`, `main.js` (permission handlers call `advanced.decidePermission`), `app/advanced.js` (registration), `app/index.html`.
- Dependencies: Electron `session.setPermissionRequestHandler` and `setPermissionCheckHandler`; existing Permission Guardian keys (`ctx.companion.permissionKeys`); React-free DOM panel.
- Tests required: presets and custom permissions; camera, microphone, location, notifications, clipboard, MIDI, downloads, screen; permission history; reset; search; persistence.
- Known limitations: Electron has no editable per-site permission store, so Satrine keeps and enforces its own rules; screen sharing always asks; clipboard permission names depend on the Electron version; private tabs always deny.
- Completion status: Verified (unit + E2E: preset change, single permission change, history entry, reset, persistence).

### 02. SATRINE Tracker Intelligence

- Implementation status: Done.
- Files: `lib/adv-release1.js` (built-in tracker list, `classifyRequest`, `decideTracker`, `summarizeTrackerEvents`), `lib/adv-main.js` (`trackerDecision`, request recording, site allowlist, pause, config, statistics), `main.js` (`onBeforeRequest` calls `advanced.trackerDecision`), `app/advanced-r1.js`.
- Dependencies: Electron `webRequest.onBeforeRequest` on the normal and container sessions; existing global `blockTrackers` setting.
- Tests required: built-in and custom detection; custom blocklist and allowlist (domain and path); per-site pause and allowlist; third-party detection; blocked/allowed reporting; statistics; loopback requests never cancelled.
- Known limitations: list-based blocking, not a full filter engine (no EasyList syntax, no cosmetic filtering); it does not claim all trackers are blocked; loopback requests are recorded as allowed with reason `loopback`; private tabs are not recorded.
- Completion status: Verified (unit + E2E: custom blocklist, third-party request report, allowlist override, site pause, statistics).

### 03. SATRINE Tab Command

- Implementation status: Done.
- Files: `lib/adv-release1.js` (tab colors, name cleaning, URL key, duplicate detection, tab filter, domain grouping), `lib/adv-main.js` (`tabRename`, `tabColor`, `tabHibernate`, `tabWake`, `tabMove`, `tabAutoGroup`, `tabDuplicates`, `tabCloseDuplicates`, `tabOpenInContainer`, `tabSaveGroupAsSession`), `app/advanced-r1.js` (Tab Command panel), `app/advanced.js` (vertical tab sidebar, drag reorder), `app/advanced.css`.
- Dependencies: existing tab list, tab groups, `WebContents` load/URL state; existing renderer tab strip and tab context menu.
- Tests required: rename, color, pin/unpin, hibernate and wake, duplicate detection and closing after confirmation, auto grouping by website, vertical tabs on/off, sidebar search, tab filters, reopen closed, save to Session Vault, tab strip keeps title on hibernate.
- Known limitations: single-window browser, so moving tabs between windows is not available (groups, sidebar and Session Vault are the supported alternatives); hibernation unloads the page and waking reloads it (form text is lost); groups are one level deep in the sidebar.
- Completion status: Verified (unit + E2E: rename, color, hibernate/wake with title kept, search, duplicates, auto groups, vertical tabs sidebar, filters).

### 04. SATRINE Bookmark Intelligence

- Implementation status: Done.
- Files: `lib/adv-release1.js` (bookmark metadata, tags, collections rules, duplicates, sorting, HTML export, backup format, import validation), `lib/adv-main.js` (bookmark methods, link check, page content search, backup file), `app/advanced-r1.js`.
- Dependencies: existing bookmark store (`ctx.bookmarks`), Electron `net`/`fetch` for link check and page text search, existing HTML bookmark parser.
- Tests required: metadata, tags, description, icon; search; smart collections; duplicates; bulk edit; sorting; link check; import/export HTML and backup; backup file; page content search.
- Known limitations: page content search cannot see logged-in or script-rendered pages; link check may be refused by servers (reported as could not be checked); one local backup file is kept.
- Completion status: Verified (unit + E2E: metadata, tags, description, icon, search, bulk edit, smart collection, duplicates, broken-link detection, pasted import, backup file, export, sort).

### 05. SATRINE Cookie Control

- Implementation status: Done.
- Files: `lib/adv-release1.js` (consent rules, auth-cookie detection, cookie split, outcome text, consent history), `lib/adv-main.js` (consent rules, scan, apply, click, cookies list, clear cookies and site data, history), `app/tab-preload.js` (banner detection, button click, consent mode), `app/advanced-r1.js`.
- Dependencies: Electron `session.cookies` and `session.clearStorageData`; preload-to-tab messaging.
- Tests required: banner detection; manual reject; automatic necessary-only; site rule on/off; consent history; cookie list separates sign-in cookies; clear optional cookies keeps sign-in cookies; no automatic optional accept.
- Known limitations: banner detection is a DOM heuristic (cross-origin iframes, shadow roots, native dialogs and late banners may not be found); outcome messages report only what really happened; HttpOnly cookies are handled only through the Electron session cookie API.
- Completion status: Verified (unit + E2E: banner detected, real reject button clicked in page, banner closed, automatic necessary-only on reload, site rule saved/removed, sign-in cookie kept when clearing non-sign-in cookies).

---

## Release 2 — Customization and Performance

Milestone status: **Complete** — tested with Release 1 integration, Release 2 build verified.

### 06. SATRINE Extension Permissions

- Implementation status: Done.
- Files: `lib/adv-release2.js` (permission risk table, extension permission info, category cleaning, broad-permission warnings), `lib/adv-main.js` (extension list, enable/disable, reload, category, remove; manifest reading), `main.js` (extension filter `advanced.isExtensionDisabled`), `app/advanced-r2.js`.
- Dependencies: Electron `session.extensions` / `session.loadExtension` and `session.removeExtension` through the existing extension manager context `ctx.extensions`.
- Tests required: installed list; manifest permission display and risk; broad warnings; enable/disable with error reporting; reload error path; category; unknown extension rejected.
- Known limitations: Electron does not support per-extension site access lists, temporary runtime host permissions, extension update status or per-extension metrics, and runs one browser profile; unpacked local extensions have no store update check.
- Completion status: Verified (unit + E2E: list renders, unsupported action rejected cleanly, search box filter).

### 07. SATRINE Interface Architect

- Implementation status: Done.
- Files: `lib/adv-release2.js` (default UI config, toolbar order, essential controls, shortcut cleaning and reserved list, gesture map, layouts, undo helper, state limits), `lib/adv-main.js` (UI save, layouts save/load/delete, restore defaults, export/import), `app/advanced-r2.js` (panel, shortcut recording, live preview), `app/advanced.js` (`applyUiToDom`, shortcuts, mouse gestures, MultiView bar and sidebar rendering), `app/advanced.css`, `main.js` (menu shortcut `CmdOrCtrl+Alt+P`; app menu config).
- Dependencies: existing toolbar buttons, existing themes and accent color mechanism, existing tab context menu.
- Tests required: toolbar show/hide and order; undo; spacing; accent; sidebar and panel toggles; save/load layout; restore defaults; shortcut recording, rejection of reserved combinations, conflict detection, trigger; gesture enable, mapping, right-drag; config export/import.
- Known limitations: toolbar customization covers existing Satrine toolbar buttons (no new buttons); context-menu customization hides or shows tab menu items only (essential new tab, close, reopen items are fixed); mouse gestures are off until the user enables them.
- Completion status: Verified (unit + E2E: hide button and toolbar update, undo, spacing, accent apply/clear, sidebar panel toggle, saved layout and load, restore defaults, shortcut record and trigger, clear, gesture enable, map, right-drag new tab, disable).

### 08. SATRINE Performance Profiles

- Implementation status: Done.
- Files: `lib/adv-release2.js` (profiles, preference cleaning, process sample builder, history, recommendations, hibernation rule), `lib/adv-main.js` (sampling timer, `perfSampleNow`, `perfSetPrefs`, `perfProfile`, `perfHibernateBackground`, `perfClearHistory`, auto hibernation timer), `app/advanced-r2.js`.
- Dependencies: Electron `app.getAppMetrics()` and process metrics, existing hibernate/wake tab functions.
- Tests required: live sample values; profile switch; thresholds saved and restored; manual sample; history; recommendations from real sample; auto hibernate only when enabled and never for active, pinned, private, audible, hibernating or pane tabs; confirmation before hibernating.
- Known limitations: no per-extension resource reporting (Electron does not expose it); CPU percent can exceed 100 on multi-core; memory is working set and GPU/utility are grouped as other; no improvement claim without measurement.
- Completion status: Verified (unit + E2E: real memory sample, per-tab list, profile switching, threshold save and restore, manual sample refreshes measurements).

### 09. SATRINE Smart Containers

- Implementation status: Done.
- Files: `lib/adv-release2.js` (presets, container cleaning, partition names, domain matching), `lib/adv-main.js` (container CRUD, clear data, open in container, `setupContainerSession`, domain rule routing in `onTabNavigated`, permission preset handling in `decidePermission`), `main.js` (create tab in container session, `onTabNavigated` call, container session setup), `app/advanced-r2.js`, `app/advanced-r1.js` (container bookmark note).
- Dependencies: Electron `session.fromPartition` with persistent (`persist:satrine-container-<id>`) and in-memory (`satrine-container-<id>`) partitions; existing tab creation and navigation.
- Tests required: preset list; partition naming; cookie and login isolation between container and normal session; two accounts on the same site; domain rule routing; temporary container in memory; clear data; delete; permission presets.
- Known limitations: one app profile (settings, bookmarks, extensions and download folder are shared); a domain belongs to one container rule; temporary containers are cleared at exit.
- Completion status: Verified (unit + E2E: create with preset, permission, color, domain; container tab cookie isolation from the normal session; different sign-in cookies for the same website in both sessions; domain rule routes a normal tab to the container; temporary preset uses in-memory partition; delete; clear data).

### 10. SATRINE Universal Display

- Implementation status: Done.
- Files: `lib/adv-release2.js` (display config and rule cleaning, global and site rules, exclusions, presets, CSS generation, zoom), `lib/adv-main.js` (`displayRuleFor`, `displaySet`, `displaySetSite`, `displayExclusion`, `displayResetAll`, `sendDisplayToAll`, `sendDisplayToTab`), `app/tab-preload.js` (`adv-display` style layer, `satrine-adv-display` element), `app/advanced-r2.js`.
- Dependencies: Electron `webContents.send`, `webContents.setZoomFactor`; tab preload style injection.
- Tests required: presets; global and per-site rules; exclusion list; font, size, zoom, letter and line spacing, contrast, reading layout, colors; immediate off and restore; CSS injected into real page and removed on exclusion/reset.
- Known limitations: dark mode is a best-effort CSS filter layer (dark images, canvas, shadow DOM and strict styles can look imperfect); built-in pages, PDF files, the floating window and error pages are not changed; page scripts can override fonts they set inline.
- Completion status: Verified (unit + E2E: Night Reading preset sets dark mode and enabled; style element injected in the live page; exclusion removes it; removing exclusion restores it; reset turns everything off and the page returns to its original look).

---

## Release 3 — Professional Power Tools

Milestone status: **Complete** — tested with Release 1 and Release 2, final build verified.

### 11. SATRINE MultiView

- Implementation status: Done.
- Files: `lib/adv-release3.js` (layouts 2v, 2h, 3, 4; gap; ratio cleaning; rect computation; swap; pane ids), `lib/adv-main.js` (multi state, `multiSet`, saved layouts, restore, delete, open in pane, native pane bounds, scroll sync state), `main.js` (`applyLayout` and hidden panes when an overlay is open, `layout:set`), `app/advanced.js` (MultiView bar, pane drag and sync scroll chart), `app/advanced-r3.js` (panel, pane menu, chip drag swap, sidebar tab drop), `app/tab-preload.js` (scroll relay).
- Dependencies: Electron `WebContentsView` (native child views) with main-window content bounds; existing tab web contents.
- Tests required: all four layouts; pane count and non-overlapping rects; native view bounds match pane rects; ratio presets and steps; swap by pane menu and chip drag; tab drop from sidebar; sync scroll; save, restore and delete layout; resource use (no extra hidden tabs); panes hidden while a modal is open.
- Known limitations: panes reuse existing normal tabs (no extra hidden tabs); native panes hide while a Satrine modal is open; synchronized scrolling is best effort; dragging tabs from the sidebar into panes needs the vertical sidebar; the configurable shortcut opens MultiView.
- Completion status: Verified (unit + E2E: four panes active, native view bounds match computed rects, 30/70 resize, pane swap, sync scroll, layout save, stop, restore, delete, stop).

### 12. SATRINE Session Vault

- Implementation status: Done.
- Files: `lib/adv-release3.js` (session item and tab cleaning, folders, search, export sanitizing, import parsing, backup list helper), `lib/adv-main.js` (save current window, save, update, delete, folders, restore, restore selected, closed windows and tabs recovery, export/import text and file, backups with atomic-free JSON writes), `app/advanced-r3.js`.
- Dependencies: existing closed-tab and closed-window records from the renderer/main window; existing tab creation; Electron `dialog` for file export/import.
- Tests required: save current window with names, colors, groups and containers; description; folders; search; restore whole session; restore selected tabs; closed tabs and windows recovery; export with privacy warning and no passwords or cookies; import; automatic and manual backups; rename and delete.
- Known limitations: restored tabs reload from the address (history, scroll and form data are not saved); single window sessions; private tabs are excluded; exports contain addresses and titles (warned in the UI); backups are local files in the user data folder.
- Completion status: Verified (unit + E2E: save, folder, move, empty search, matching search, expand and selective restore of one tab, export text with warning and no secrets, modified import, delete, backup file written, rename).

### 13. SATRINE Quick Commands

- Implementation status: Done.
- Files: `lib/adv-release3.js` (query normalization, fuzzy score, command filtering, aliases, custom commands, recent list, sequence label), `lib/adv-main.js` (`commandsSave`, `commandsRecent`), `app/advanced.js` (palette, command table, aliases and custom sequences, destructive confirmations, keyboard navigation, shortcut map), `app/advanced-r3.js` (Quick Commands panel).
- Dependencies: advanced state (tabs, bookmarks, history, downloads, sessions, containers, workspaces, extensions), renderer modal and tab APIs, Interface Architect shortcut map.
- Tests required: default `Ctrl+Shift+P`; fuzzy search over tools, tabs, bookmarks, history, downloads, sessions, workspaces, extensions, commands; aliases; custom command sequences; recent commands; keyboard navigation; destructive confirmation with cancel; configurable shortcuts.
- Known limitations: built-in commands and sequences of built-in commands only (no shell commands, scripts or free-text web searches); "Switch profile" explains that Satrine has one profile and opens Smart Containers.
- Completion status: Verified (unit + E2E: alias add, custom sequence add, palette shortcut, fuzzy search and keyboard navigation, alias run, custom sequence run, destructive confirmation with cancel leaving cookies intact, Escape closes, recent commands listed and recorded).

### 14. SATRINE Media Studio

- Implementation status: Done.
- Files: `lib/adv-release3.js` (speed steps, time format, media preferences cleaning, session cleaning), `lib/adv-main.js` (media session registry, `mediaCommand` play/pause/seek/rate/mute/volume/PiP/subtitles, `mediaPrefsSet`, floating remote open/close/bounds persistence, `mediaReturnTab`), `app/tab-preload.js` (media element tracking, snapshot, command execution, subtitles, persistent audio flag, auto PiP on tab switch), `app/advanced-r3.js`, `app/advanced.js` (media keyboard shortcuts), `app/media-float.html`, `app/media-float-preload.js`, `app/media-float.js`, `main.js` (floating window bounds hook).
- Dependencies: HTML media element API and Media Session metadata in the tab preload; Electron BrowserWindow for the floating remote; Electron `executeJavaScript` for Picture-in-Picture.
- Tests required: session detection with title, artist, duration; play/pause, seek, rate, mute on the real element; PiP disabled for audio only; media shortcuts; floating window open, resize, remember and restore bounds, close; preferences; Go to tab; auto PiP best effort; subtitles where supported.
- Known limitations: Chromium owns the Picture-in-Picture window; DRM and some sites block PiP, rate or seek; subtitles only for text tracks the page exposes; media in closed shadow roots, canvas players or cross-origin frames without the media session API cannot be detected; keyboard shortcuts need window focus.
- Completion status: Verified (unit + E2E: audio detected with media session metadata, real element pause/play/rate/mute/seek, PiP disabled for audio, Ctrl+Alt+Space toggles, floating window opens, resized bounds remembered after close and reopen, preferences saved, Go to tab activates the tab and closes the panel).

### 15. SATRINE Connection Inspector

- Implementation status: Done.
- Files: `lib/adv-release3.js` (certificate status, request summary, report builder, report file name, text report), `lib/adv-main.js` (request log per tab from `onBeforeRequest`, `onCompleted`, `onErrorOccurred`, `onBeforeRedirect`; direct TLS probe and DNS lookup; `connReport`, `connExport`), `main.js` (request record hooks), `app/advanced-r3.js`.
- Dependencies: Node `tls` and `dns` for the direct probes; Electron `webRequest` events; Electron `dialog` for report export.
- Tests required: HTTP and HTTPS report; certificate fields and validity; DNS results; redirects; request list, third-party connections, failed requests, timing; trust notice text; unknown tab rejected; import/export of the report; probes do not go through Tor or VPN (noted in every report).
- Known limitations: TLS and DNS checks are direct from the computer (not through Tor or VPN); the request list covers requests observed by Electron `webRequest` for the tab while capture is on (bounded; no WebSocket or WebRTC); certificate details are the leaf certificate and validity from the TLS probe.
- Completion status: Verified (unit + E2E: report rendered with requests seen, blocked, average time, host, DNS results, `/page1`, third-party section and trust notice; unknown tab rejected).

---

## Stage 4 — Unified Control Center

- Implementation status: Done — `app/advanced.js` (categories, tool list, search directory, favorites and hidden tools dashboard, quick actions, status indicators, recent activity, notifications, keyboard access, tooltips, responsive CSS, wrapped tool tab grid with an explanation tooltip on every tab and a help line under the tabs that follows hover and keyboard focus), `app/advanced.css` (Light-theme colors for the tabs, help line and header explanation), `app/advanced-r1.js` (center panel).
- Tests: 10 categories listed; 15 tool tabs open real panels; all 15 tabs visible at once in wrapped rows with no sideways scroll and an explanation tooltip on each tab; help line hint, hover and keyboard-focus explanations; Light-theme contrast of tabs, numbers, header explanation and help line at least 4.5:1; 980 × 720 window keeps all 15 tabs with no sideways scroll (December 23, 2026); search finds tools; favorites/hidden saved; no panel draw errors (E2E steps 3 and unit checks); the homepage **Control Center** button floats in the bottom-left corner of the New Tab page, shows in Advanced Mode only and is removed in Standard and Easy Mode (E2E Modes step; December 23, 2026).
- Completion status: Verified.

## Stage 5 — Mode Compatibility

- Implementation status: Done.
- Tests: Easy and Standard hide the advanced button and MultiView bar; containers, sessions, aliases, custom commands and layouts remain and come back in Advanced Mode; restart keeps advanced.json data (E2E mode and restart steps).
- Completion status: Verified.

## Stage 6 — Security and Performance

- Implementation status: Done.
- Measures: trusted-sender check on every advanced IPC call and tab report channel; input cleaning and length limits in the libraries; HTML escaping for every dynamic value; atomic advanced.json writes; session exports sanitized (no passwords, cookies, form data); CSP and sandboxed two-function bridge for the floating media window; no remote code, no `eval`, no external services; lists are bounded (history 200, activity, request log, sessions, layouts 10, containers limit); panels re-render from real state; event listeners bound once; advanced modules only act in Advanced Mode.
- Tests: static checks in `test/advanced.test.mjs` (no placeholders, no eval, no raw innerHTML variables, no remote request URLs, no network APIs in the renderer, floating window CSP); `siteSet` invalid input and unknown action rejected in E2E.
- Completion status: Verified.

## Stage 7 — Final Quality Assurance

| Check | Command | Result |
| --- | --- | --- |
| Unit and source tests | `npm run test:unit` | 137 of 137 passed (December 24, 2026, rerun after section 1ap and again after the documentation edits; 75 existing + 28 Advanced Mode + 13 Quick Shortcuts + 15 Satine search engine + 6 ad blocking; the tests also check the Yahoo Mail exception, the Google sign-in page fix and the Google sign-in bar). |
| Google sign-in bar | `npm run test:unit`; `npm run test:google-signin` on the real GitHub login page, Google OAuth page and plain Google sign-in page (development app) | Added December 24, 2026 (`docs/TESTING.md` section 1ap): bar on Google OAuth sign-in pages with "Google sign-in does not work in this browser." and **Open in Chrome** / **Open in Edge** buttons that open the GitHub page where sign-in began; plain Google sign-in pages keep working with no bar; unit 137 of 137; `google-signin` 21 of 21 checks, exit 0. Development app only: no installer or build was made. A signed-in Google account return and a real Chrome or Edge start were not checked. |
| Google sign-in page fix | `npm run test:unit`; live development-app probe of GitHub "Continue with Google" landing on `accounts.google.com`; packaged checks below | Added December 23, 2026 (`docs/TESTING.md` section 1ao): the preload no longer redefines `navigator.userAgent` on Google sign-in hosts (`navigator.userAgent` is a native getter returning the Electron user agent that `main.js` sets on the webContents), `main.js` no longer passes `electronUserAgent` in the preload identity payload, and requests to `accounts.google.com` / `accounts.youtube.com` skip ad matching so `generate_204` returns `204`; `win-unpacked` Advanced Mode 22 of 22, end-to-end 47 of 47, standalone smoke passed (53 s), installer 38 of 38 and installed the new build. A signed-in Google account chooser and the return to GitHub were not checked (no Google account available). |
| Yahoo Mail ad blocking exception | `node --test test/adblock.test.mjs`; live development-app probe of `https://mail.yahoo.com/` and `https://www.yahoo.com/`; packaged checks below | Added December 23, 2026 (`docs/TESTING.md` section 1an): `isYahooMailUrl`, `shouldSkipAdblock` and skip wiring in the request-matching and wiring tests (6 of 6 ad blocking tests, 136 of 136 unit tests); live check: logged-out `mail.yahoo.com` loaded with `window.scriptletGlobals` undefined, `adsBlocked` +0 and `trackersBlocked` +1, while `www.yahoo.com` had `window.scriptletGlobals` as an object and `adsBlocked` +16; `win-unpacked` Advanced Mode 22 of 22, end-to-end 47 of 47, standalone smoke passed (53 s), installer 38 of 38 and installed the new build. A signed-in Yahoo Mail inbox and message view were not checked (no Yahoo account available). |
| Satine search engine unit tests | `node --test test/search-engine.test.mjs` | 15 of 15 passed (includes a real crawl of a local test website, robots.txt on redirects, removal of withdrawn pages, robots.txt re-read, protected robots.txt and saved-queue resume). |
| Satine search engine E2E | `npm run test:satine` | 9 of 9 steps passed on the rebuilt packaged build (December 23, 2026, exit 0; `docs/TESTING.md` section 1ae) and on the dev app. |
| Advanced unit tests | `node --test test/advanced.test.mjs` | 28 of 28 passed (December 23, 2026; includes the tool tab grid, number/name, tooltip, help line and Light-theme rule checks). |
| Quick Shortcuts unit and wiring tests | `node --test test/quick-links.test.mjs` | 13 of 13 passed. |
| Existing unit tests | `node --test test/unit.test.mjs` | 75 of 75 passed (December 24, 2026, including the Google sign-in bar test). |
| Advanced E2E (dev) | `npm run test:advanced` | 22 of 22 steps passed on the development app with the new tool tab checks and the bottom-left homepage Control Center button check (December 23, 2026, exit 0, 2 min 4 s, no renderer errors; `docs/TESTING.md` sections 1al and 1am; includes all 15 tool tabs visible with explanation tooltips, the help line hint/hover/focus checks, Light-theme contrast, the 980 × 720 window layout check, the homepage button in the bottom-left corner (hidden in Standard and Easy Mode), and the Side By Side from the page menu while MultiView is active step added in section 1z of `docs/TESTING.md`). Earlier: passed with the audit fixes in 2 min 0 s (section 1al); on the first build of the change 3 min 18 s (step 3,395 ms); passed after the renderer toast fix (section 1ak). |
| Existing E2E | `npm run test:e2e` | 47 of 47 checks passed on the development app and on the rebuilt packaged builds (December 23, 2026; `docs/TESTING.md` sections 1ab, 1ac, 1af, 1ag, 1ah and 1aj, including the new `win-unpacked` exe after the portable-mode test fix, the new portable folder and `win-unpacked` exe after the portable update-toast wording fix and rebuild, and the development app again after the portable test change and toast fix, which covers the development branch of the update step); after the tool tab change, the development app, the new `win-unpacked` exe and the new portable folder each passed 47 of 47 again on the final build with the audit fixes (section 1al, exit 0); after the homepage Control Center button moved to the bottom-left corner, the development app, the `win-unpacked` exe and the portable folder each passed 47 of 47 again on the new build (section 1am, exit 0, with the new corner and bottom-left position checks; the portable run needed one retry after the test helper was corrected); earlier: 41 of 41 on the previous build (build 16). |
| Packaged E2E | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:advanced` | 22 of 22 steps passed on the final packaged build with the new tool tab checks and the bottom-left homepage button check (help line, Light-theme contrast, 980 × 720 window, homepage button corner; December 23, 2026, exit 0, 2 min 2 s), see `docs/TESTING.md` sections 1al and 1am. Earlier: 22 of 22 on the section 1al final build (2 min 5 s); 22 of 22 on the first build of the change (2 min 2 s); section 1ac; 21 of 21 before the 22nd step was added. |
| Standalone smoke | `npm run test:standalone` | STANDALONE SMOKE TEST PASSED on the final rebuilt 1.5.0 build (December 23, 2026, exit 0, 51 s, first attempt passed; `docs/TESTING.md` section 1am, SHA-256 `fb09bd0f…8b29`; earlier section 1al `f8da1aba…46f1`, exit 0, 1 min 27 s, first attempt passed on that build; on the first build of the change one attempt failed at the second launch with wrapper exit code 2147483651, SHA-256 `30c74d13…0c6f`, and the retry passed; earlier section 1ah `bf51b862…e14b`, section 1af second build `e5edfa2a…b725`, and section 1ac). |
| Portable folder E2E | `SATRINE_E2E_EXE="dist/Satrine-Portable-1.5.0-win-x64/Satrine Browser.exe" SATRINE_E2E_PORTABLE=1 npm run test:e2e` | 47 of 47 checks passed on the final rebuilt portable build (December 23, 2026, exit 0, 3 min 16 s, after one retry: the first attempt on the section 1am build failed on the new corner assertion because the test read a hidden 0 × 0 New Tab view, fixed with `newTabWideEval` in `test/e2e.mjs`, and the leftover data folders were removed; `docs/TESTING.md` section 1am, with the new corner and bottom-left position checks). Earlier: 47 of 47 on the section 1al build (exit 0, 3 min 58 s, first attempt passed; `docs/TESTING.md` section 1al, with the new tool tab checks in the axe-core step; on the first build of the change the first attempt timed out waiting for Tor, the second stopped on the external free-AI translation step and the third passed; earlier sections 1af and 1ah). |
| Installer | `npm run test:installer` | Passed on the section 1am installer (December 23, 2026, exit 0, 39 s: 38 checks, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; installer SHA-256 `78a574d0…11e3`, installed `app.asar` `66ca0d59…010b` matched the built asar and replaced the section 1al build's `e524445f…b115`; ProductVersion 1.5.0.0, DisplayVersion 1.5.0; installed over the earlier copy and left installed, so the installed app now holds the tool tabs, help line, Light-theme fix and bottom-left Control Center button; see `docs/TESTING.md` section 1am). Earlier: passed on the first installer of the tool tab change (December 23, 2026, exit 0: 38 checks, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; installer SHA-256 `d3e2dad9…f3eb`, installed `app.asar` `80f377a7…4d70` matched that build's asar and replaced `354b5232…439e`; left installed); **not run on the section 1al final build** (the check refused to start because the installed Satrine Browser was open on the desktop; installer `cc165e61…9b5d` was built then and was replaced by the section 1am build); see `docs/TESTING.md` section 1al and earlier sections 1ad and 1ai. Earlier: section 1ai passed on the section 1ah installer (`6b2e891b…c283d3`); section 1ad passed on the first rebuilt installer (`c0f06421…4a44`). |
| Other packaged E2E scripts | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"` with `npm run test:quick-links`, `npm run test:welcome`, `npm run test:remember` and `node test/newtab-overflow.mjs` | New Tab overflow check passed on the section 1am build (December 23, 2026, 25 PASS, 0 FAIL, `NEWTAB_OVERFLOW_FAILS=0`, exit 0; `docs/TESTING.md` section 1am); the other scripts were not rerun on that build. Earlier: Quick Shortcuts 10/10, Welcome 5/5, Remember Me 3/3 and New Tab overflow passed on the rebuilt 1.5.0 build (December 23, 2026, exit 0); see `docs/TESTING.md` section 1ae. |

## Stage 8 — Deliverables

| Deliverable | Location |
| --- | --- |
| Updated source project | the Satrine Browser repository (see the repository URL on GitHub) |
| Original backup | preserved outside the working tree |
| Release 1 build | `releases/release-1/` (installer checkpoint of the final integrated build, with `README.txt`) |
| Release 2 build | `releases/release-2/` (installer checkpoint of the final integrated build, with `README.txt`) |
| Final Release 3 build (installer, portable, standalone) | `dist/Install Satrine.exe`, `dist/Satrine-Portable-1.0.0-win-x64.zip`, `dist/Satrine-Standalone-1.0.0-win-x64.exe` |
| Clean mock-run archive (`Install Satrine.exe` + `README.txt` only) | `dist/Satrine-Browser-1.0.0.zip` |
| Feature documentation | `docs/ADVANCED_MODE.md`, `docs/SEARCH_ENGINE.md` |
| Development tracker | `docs/ADVANCED_DEVELOPMENT_TRACKER.md` |
| Testing report | `docs/TESTING.md` |
| Release notes | `docs/RELEASE_NOTES.md`, `README.md` |
| Setup instructions | `README.md` |

## Stage 9 — Satine Independent Search Engine (Phase 1 + real Phase 2)

| Item | Status | Where |
| --- | --- | --- |
| Crawler (robots.txt, sitemaps, links, retries, delay, traps, priority, recrawl, change detection, history) | Done, tested | `lib/search/engine.js`, `robots.js`, `html.js`, `urls.js` |
| Own inverted index (BM25), duplicates/near-duplicates, backup and recovery | Done, tested | `lib/search/rank.js`, `engine.js` |
| Own ranking with explanations, spam signals, SafeSearch, freshness | Done, tested | `lib/search/rank.js`, `engine.js` |
| Operators, OR groups, filters, typo correction, prefix, suggestions, language detection, views | Done, tested | `lib/search/query.js`, `engine.js`, `lib/satine.js` |
| Results page merge (index 1.0, bookmark 0.95, directory 0.9, history 0.85), no scripts | Done, tested | `lib/satine.js` |
| Dashboard (real stats, crawl, limits, test ranking, pages, history, clear) | Done, tested | `app/renderer.js`, `main.js`, `preload.js` |
| Ranking evaluation metrics | Done, tested on a local test site | `engine.evaluate()` |
| Phase 3 categories (image, video, shopping, local, jobs, full documents), Phase 4 AI answers, Phase 5 distributed scale and hosted API | Not built; requirements documented | `docs/SEARCH_ENGINE.md` sections 12–13, 17 |
| Tests | 15 unit tests + 9 E2E steps passing; 123 unit tests in total | `test/search-engine.test.mjs`, `test/satine-e2e.mjs` |
