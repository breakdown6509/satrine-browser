# Satrine — Testing Report

Date: December 24, 2026
Build under test: Satrine Browser 1.5.0 (Windows x64), Electron 45.8.2, Chromium 156.0.8078.159.
The last change is the Google sign-in bar: on Google OAuth sign-in pages ("Continue with
Google" for another website) a bar above the page says Google sign-in does not work in this
browser and offers **Open in Chrome** and **Open in Edge** buttons that open the page where
sign-in began in that browser (section 1ap). It was checked on the development app only: unit
tests 137 of 137 and the new `npm run test:google-signin` check 21 of 21. The installer was
not rebuilt, so the installed app does not have this bar yet. Before it came the Google
sign-in page fix: Google's sign-in pages are left unmodified (no
scripted page values) and out of ad blocking, so the account chooser on GitHub's "Continue with
Google" can advance (section 1ao), with a rebuilt installer, portable zip and standalone exe and
the new installer checked and left installed. Before it came the Yahoo Mail ad blocking
exception: ad blocking is skipped on Yahoo Mail pages so the message view displays (section
1an). Before it came the Advanced Control Center tool tab bar: all 15 tool tabs now sit in
wrapped rows so every tool is visible
without sideways scrolling, each tab tooltip explains the tool, a help line under the tabs shows
the explanation for the tab under the mouse or with keyboard focus, and the tabs, help line and
header explanation have readable Light-theme colors (section 1al). Before it came the
portable-mode wording of the update download toast in `app/renderer.js` (section 1ah), and before
that the Side By Side main-process module refactor, the full-screen video change, the new
Advanced Mode Side By Side step and the shared Side By Side test helpers (sections 1y-1ab).
After them, the unit tests, all 47 end-to-end checks and all 22 Advanced Mode steps passed on the
development app, and the packaged app was rebuilt with `npm run dist`, `npm run portable`,
`npm run standalone` and the clean zip (section 1ac). On that build,
`dist/win-unpacked/Satrine Browser.exe` passed the 22-step Advanced Mode suite and all 47
end-to-end checks, and the standalone smoke test passed on the single-file exe. The installer
default-folder check passed on the installer (section 1ad). The other packaged end-to-end scripts
(Quick Shortcuts, Satine, Welcome, Remember Me and New Tab overflow) passed on
`dist/win-unpacked/Satrine Browser.exe` (section 1ae). The installer, portable zip and standalone
build were then built again from the same source (section 1af): the app inside is byte-identical,
the standalone smoke test passed on the new single-file exe, the portable folder passed all 47
end-to-end checks after the portable update-install check in the test was corrected, and the
`win-unpacked` packaged app passed all 47 end-to-end checks again (section 1af). The installer
default-folder check was not rerun on the second build. After that, the portable-mode wording of
the download toast was fixed in `app/renderer.js` and the installer, portable zip and standalone
exe were built again (section 1ah): the unit tests passed (136 of 136), the standalone smoke test
passed on the new single-file exe, and the new portable folder and `win-unpacked` exe each passed
all 47 end-to-end checks. The installer default-folder check then ran on the section 1ah
installer and passed (38 of 38 checks, section 1ai), and that build stays installed for the
current user. Next, the full end-to-end suite passed on the development app with the changed
test and renderer wording (all 47 checks, section 1aj); this covers the development branch of
the update step's download toast check. After that, the 22-step Advanced Mode suite passed on
the development app after the toast fix (section 1ak), so the suite covers the current renderer
source. Then the tool tab bar changed (section 1al): all 15 tools now sit in wrapped rows with an
explanation on each tab, a help line under the tabs that follows the mouse and keyboard focus,
and Light-theme colors for the tabs, help line and header explanation. The unit tests passed
(136 of 136), the development app passed all 22 Advanced Mode steps and all 47 end-to-end
checks, and the installer, clean zip, portable zip and standalone exe were built again. On the
new build the `win-unpacked` exe passed the 22-step Advanced Mode suite and all 47 end-to-end
checks, the portable folder passed all 47 checks, and the standalone smoke test passed. The
installer default-folder check could not run on that build because the installed Satrine
Browser was open on the desktop; the installed copy is the first build of section 1al (38 of 38
checks, earlier in the same section). After that, the homepage **Control Center** button moved
from above the logo to the bottom-left corner of the New Tab page and stays Advanced Mode only
(section 1am): the unit tests passed (136 of 136), the development app passed all 22 Advanced
Mode steps and all 47 end-to-end checks, and the installer, clean zip, portable zip and
standalone exe were built again. On the new build the `win-unpacked` exe passed the 22-step
Advanced Mode suite and all 47 end-to-end checks, the New Tab overflow check passed, the
portable folder passed all 47 checks, the standalone smoke test passed, and the installer
default-folder check passed (38 of 38 checks) and installed the new build, which now stays
installed for the current user.
After that, Yahoo Mail was left out of ad blocking so its messages display (section 1an): the
unit tests passed (136 of 136), the `win-unpacked` packaged exe passed the 22-step Advanced Mode
suite and all 47 end-to-end checks, and the installer, clean zip, portable zip and standalone exe
were built again. The standalone smoke test passed on the new single-file exe (53 s), and the
installer default-folder check passed (38 of 38 checks) and installed the new build, which now
stays installed for the current user with the Yahoo Mail fix.

## 1. Results

| Suite | Command | What it covers | Result |
| --- | --- | --- | --- |
| Unit tests | `npm run test:unit` | 137 tests (75 existing + 28 Advanced Mode + 13 Quick Shortcuts + 15 Satine search engine + 6 ad blocking) | **137 passed, 0 failed** (rerun on the development source after the section 1ap changes and its audit follow-up, and again after the documentation edits; earlier 136 of 136 after sections 1ab, 1ah, 1al, 1am, 1an and 1ao) |
| Satine search engine unit and crawl tests | `node --test test/search-engine.test.mjs` | 15 tests: text, URLs, robots.txt, HTML and sitemap parsing, operators, a real crawl of a local test website, ranking, typo correction, SafeSearch, filters, persistence and backup recovery, recrawl, limits, evaluation metrics, merge weights and results page, robots.txt on redirects, withdrawn-page removal, robots.txt re-read, saved-queue resume | **15 passed, 0 failed** |
| Advanced Mode unit and source tests | `node --test test/advanced.test.mjs` | 28 tests for the 15 features, wiring, security and documentation | **28 passed, 0 failed** |
| Quick Shortcuts unit and wiring tests | `node --test test/quick-links.test.mjs` | 13 tests for provider lists, saved shortcuts, renaming and wiring | **13 passed, 0 failed** |
| Ad blocking unit and source tests | `node --test test/adblock.test.mjs` | 6 tests: bundled free filter lists, resources and licenses; cancelling ad and tracking requests with normal sites kept; Yahoo Mail cosmetic filters and scriptlets; engine cache and corrupt cache; list refresh (new rules, unchanged lists, network failure, invalid lists, restart); wiring and version. The   Yahoo Mail ad blocking exception (`isYahooMailUrl` host checks, `shouldSkipAdblock` and the request, page-rule IPC and DOM observer wiring) is checked inside the request-matching and wiring tests (section 1an), and the `isGoogleSignInUrl(rawUrl) ||` skip for Google sign-in hosts is checked there too (section 1ao) | **6 passed, 0 failed** (rerun December 23, 2026 after section 1ao and its documentation edits) |
| Yahoo Mail ad blocking exception | `node --test test/adblock.test.mjs`; live development-app probe of `https://mail.yahoo.com/` and `https://www.yahoo.com/`; packaged checks below | Unit checks of `isYahooMailUrl`, `shouldSkipAdblock` and the wiring, a live check that Yahoo Mail loads with no scriptlet and no ad matching while `www.yahoo.com` still gets scriptlets and blocked ads, and the packaged Advanced Mode and end-to-end suites on the new build | **See section 1an**: unit 136 of 136; `win-unpacked` Advanced Mode 22 of 22, exit 0; `win-unpacked` end-to-end 47 of 47, exit 0; standalone smoke test passed; installer 38 of 38 and installed the new build |
| Google sign-in bar | `npm run test:unit`; `npm run test:google-signin` on the real GitHub login page, the real Google OAuth page and a plain Google sign-in page in the development app | Bar shows only on Google OAuth sign-in pages, with the message and Chrome / Edge buttons; a button asks main to open the GitHub page where sign-in began; plain Google sign-in page has no bar and still shows the email field; the test log replaces starting a real browser; unit checks of the classifier, bar model, browser discovery, open function and wiring | **See section 1ap**: unit 137 of 137; `google-signin` 21 of 21 checks, exit 0; development app only (installer not rebuilt) |
| Google sign-in page fix | `npm run test:unit`; live development-app probe of GitHub "Continue with Google" landing on `accounts.google.com`; packaged checks below | `navigator.userAgent` is a native getter with Electron's own user agent (the same string `wc.getUserAgent()` returns), the preload redefines no page value on sign-in hosts, and `accounts.google.com/generate_204` loads instead of being cancelled by ad blocking; unit checks of the preload, identity payload and ad-block skip wiring | **See section 1ao**: unit 136 of 136; `win-unpacked` Advanced Mode 22 of 22, exit 0; `win-unpacked` end-to-end 47 of 47, exit 0; standalone smoke test passed; installer passed and installed the new build |
| Existing unit tests | `node --test test/unit.test.mjs` | 74 tests (includes the Remember Me session cookie store, the 3 Side By Side helper, wiring and main-module tests with full-screen Escape and the 3 backup and restore, vault backup and wiring tests) | **74 passed, 0 failed** (rerun after section 1ab on the development source) |
| Quick Shortcuts end-to-end (dev) | `npm run test:quick-links` | 10 steps: My Email / My Bank provider setup, sign-in, editor, personal shortcuts, settings, restart, listed provider (Gmail) with automatic sign-in detection | **ALL 10 STEPS PASSED** (development app on the final 1.5.0 source) |
| Quick Shortcuts end-to-end (packaged) | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:quick-links` | same 10 steps in the packaged build | **ALL 10 STEPS PASSED** on the rebuilt 1.5.0 build (`dist/win-unpacked/Satrine Browser.exe`, section 1ae, exit 0; restart step 2,864 ms, listed Gmail provider step 3,083 ms). Earlier: passed on the previous 1.5.0 build of 03:07 |
| Advanced Mode end-to-end (dev) | `npm run test:advanced` | 22 steps: 15 features, Control Center (all 15 tool tabs visible at once with explanation tooltips, a help line that follows hover and keyboard focus, Light-theme contrast, and a 980 × 720 window layout check), modes (the homepage Control Center button floats in the bottom-left corner in Advanced Mode only and is removed in Standard and Easy Mode), Satrine Features settings section, restart, and starting Side By Side from the page menu while MultiView is active | **ALL 22 STEPS PASSED** on the development app with the new tool tab checks and the bottom-left homepage button check (help line, Light-theme contrast, 980 × 720 window, homepage button corner; December 23, 2026, exit 0; timings in sections 1al and 1am). Earlier: passed after the renderer toast fix (section 1ak) and before it (sections 1ab and 1ag) |
| Advanced Mode end-to-end (packaged) | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:advanced` | the same steps in the packaged build | **ALL 22 STEPS PASSED** on the rebuilt 1.5.0 build with the new tool tab checks and the bottom-left homepage button check (help line, Light-theme contrast, 980 × 720 window, homepage button corner; `dist/win-unpacked/Satrine Browser.exe`, exit 0; timings in sections 1al and 1am). Earlier: passed on the rebuilt 1.5.0 build before the tool tab change (section 1ac); 21 of 21 steps passed before the 22nd step was added |
| End-to-end | `npm run test:e2e` | 47 browser checks in the real app (now with axe-core accessibility checks on the Welcome page, New Tab, Settings, Help & Support and the Advanced Control Center; **Back up my Satrine** and **Restore my Satrine** and the password-protected Password Vault backup; Side By Side and full-screen Escape (an HTML5 full-screen video fills the whole screen over the hidden toolbar and Escape brings the toolbar and the split back); ad blocking with the free filter lists, hidden ad spaces and its Settings switch; the homepage Control Center button in the bottom-left corner of the New Tab page (Advanced Mode only, hidden in Standard and Easy Mode); the automatic update check, update bar and **Update Satrine** flow with a signed loopback feed; the original Satrine logo on the default theme and **Restore to default**; plus the flagged popup, risky popup content, dialog keyboard focus, vault breach-check and one-time code, slogan and tagline, pinned and grouped tabs, and Explain it checks) | **ALL 47 E2E CHECKS PASSED** on the development app (section 1ab, exit 0) and on the rebuilt packaged build in `dist/win-unpacked/Satrine Browser.exe` (section 1ac, exit 0). Earlier: the previous 1.5.0 build (before sections 1y and 1aa) passed 47/47 in the development app and in `dist/win-unpacked/Satrine Browser.exe`; after section 1aa the two Side by Side steps passed in a focused run while the full suite stopped on external AI errors and unrelated flakes (details in section 1aa); section 1ab passed 47/47 again on the development app. The portable folder passed 47/47 in portable mode (`SATRINE_E2E_PORTABLE=1`, section 1af, exit 0) and the new `win-unpacked` exe passed 47/47 again (section 1af, exit 0). After the portable update-toast wording fix and rebuild, the portable folder and the `win-unpacked` exe each passed 47/47 again (section 1ah, exit 0); after the portable test change and the toast fix, the development app passed 47/47 again (section 1aj, exit 0), which covers the development branch of the download toast check. After the tool tab change, the development app, the new `win-unpacked` exe and the new portable folder each passed 47/47 again (section 1al, exit 0), with the new tab layout checks in the axe-core step. After the homepage Control Center button moved to the bottom-left corner, the development app, the `win-unpacked` exe and the portable folder each passed all 47 checks again on the new build (section 1am, exit 0), with the new corner and bottom-left position checks; the portable run needed one retry after the test helper was corrected. |
| Update prompt and public update feed | E2E step 39 (`npm run test:e2e`) with a signed loopback feed; `npm run publish:update`; public feed check | Automatic startup check, update bar with **Update Satrine** and **Later**, one-click download + SHA-256 check + install step, **Check for updates automatically** switch, refused unsigned / changed / wrong-fingerprint updates; signed manifest published to the public feed | **See section 1r**: public feed verified with the embedded Satrine key (version 1.1.0, installer size and SHA-256 match the local build, download HTTP 200); step 39 passed in the development app and in `dist/win-unpacked/Satrine Browser.exe`; in portable mode there is no in-place install, and the Settings panel, update bar and download toast say to run the downloaded installer by hand (sections 1af, 1ah and 1aj) |
| Accessibility spot check (screen readers) | UIA tree dumps (PowerShell UIAutomation), portable NVDA 2026.3.3 debug speech log, Windows Narrator run | Main dialogs and New Tab: control names, roles and focused element for the first-run card, Settings, Help & Support, Password Vault, History, Bookmarks, Downloads, What Just Happened and New Tab; NVDA speech log and Narrator run | **See section 1q**: UIA structure correct for every checked dialog and New Tab; NVDA spoke the Settings dialog and switch, Bookmarks dialog and Help & Support; Narrator ran with the first-run card, Settings and Help & Support focused; capture limits are listed in section 1q |
| Satine search engine end-to-end (dev) | `npm run test:satine` | 9 steps: dashboard empty state, real local crawl (robots.txt, sitemap, PDF metadata), test ranking, typo correction, filters, suggestions, results page views, remove/recrawl, restart, clear index | **ALL 9 STEPS PASSED** (development app on the final 1.5.0 source) |
| Satine search engine end-to-end (packaged) | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:satine` | same 9 steps in the packaged build | **ALL 9 STEPS PASSED** on the rebuilt 1.5.0 build (`dist/win-unpacked/Satrine Browser.exe`, section 1ae, exit 0; results page step 1,104 ms, restart step 2,913 ms). Earlier: passed on the previous 1.5.0 build of 03:07 |
| Welcome launch paths end-to-end (dev) | `npm run test:welcome` | 5 steps over three launches: first run launched with a link opens the link and skips Welcome; first normal launch shows Welcome once; the Welcome page **Bring your data** step imports bookmarks and history from Chrome, Edge, Firefox and Opera fixtures and saved passwords (Chrome, Edge, Firefox) only after the consent box is ticked (before the vault lock is set up), and lists a settings-only profile as Empty; Start browsing turns Welcome into a New Tab when it is the only tab; second normal launch skips Welcome | **ALL 5 STEPS PASSED** (development app on the final 1.5.0 source) |
| Welcome launch paths end-to-end (packaged) | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:welcome` | same 5 steps in the packaged build | **ALL 5 STEPS PASSED** on the rebuilt 1.5.0 build (`dist/win-unpacked/Satrine Browser.exe`, section 1ae, exit 0; link launch step 3,549 ms, import step 2,418 ms). Earlier: passed on the previous 1.5.0 build of 03:07 |
| Remember Me restart end-to-end (dev) | `npm run test:remember` | 3 steps over three app starts with a local HTTP server only: Remember Me on saves untrusted and trusted session cookies while running and keeps them, with the same attributes, across a forced exit and restart; turning Remember Me off keeps cookies until the next start and saves encrypted session cookies; the next start removes the untrusted session cookie while the trusted site stays signed in and the persistent cookie is kept | **ALL 3 STEPS PASSED** (development app on the final 1.5.0 source) |
| Remember Me restart end-to-end (packaged) | `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:remember` | same 3 steps in the packaged build | **ALL 3 STEPS PASSED** on the rebuilt 1.5.0 build (`dist/win-unpacked/Satrine Browser.exe`, section 1ae, exit 0; first step 5,413 ms). Earlier: passed on the previous 1.5.0 build of 03:07 |
| New Tab overflow check | `node test/newtab-overflow.mjs` (packaged: `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" node test/newtab-overflow.mjs`) | Real history titles on the New Tab page: long names end inside the card with an ellipsis, 120-character cap, HTML-looking title stays text, tooltip, long download name wraps, focus clearance, side-by-side and 560 px one-column layout | **25 of 25 checks passed** on the rebuilt `dist/win-unpacked/Satrine Browser.exe` (section 1am, `NEWTAB_OVERFLOW_FAILS=0`, exit 0; 25 PASS lines, no FAIL; window reported as packaged build, wide and 560 px layouts checked). Earlier: passed on the rebuilt `dist/win-unpacked/Satrine Browser.exe` (section 1ae, `NEWTAB_OVERFLOW_FAILS=0`, exit 0; window reported as packaged build, wide and 560 px layouts checked) and on the previous 1.5.0 build of 03:07 |
| Standalone smoke | `npm run test:standalone` | Standalone exe copy, launch, folders, Tor, link, registry, second instance, cleanup | **STANDALONE SMOKE TEST PASSED** on the rebuilt `dist/Satrine-Standalone-1.5.0-win-x64.exe` (section 1ao, SHA-256 `b114bd48f68c8b6ddbdf65e17cb2638ac27419f60ded8ddadd61e3b091e4d033`, exit 0, 53 s, 23:28:15-23:29:08; Tor connected on 127.0.0.1:19050, link opened, default-browser registration pointed to the copied exe, second launch handed off and exited, registry restored and temp folder removed; passed on the first attempt). Earlier: section 1an (`64e3869e…c461`, exit 0, 53 s, first attempt); section 1am (`fb09bd0f2f053e2e87400fecd709f5dbbacd303be5cabfab245051f2c36d8b29`, exit 0, 51 s, first attempt); passed on the section 1al final build (SHA-256 `f8da1aba…46f1`, 1 min 27 s, first attempt on that build; the first build of section 1al took one failed attempt at the second launch with wrapper exit code 2147483651 and then passed on retry, SHA-256 `30c74d13…0c6f`); section 1ah (`bf51b862…e14b`), the section 1af second build (`e5edfa2a…b725`), the first rebuild (section 1ac) and the previous 1.5.0 build of 03:07 |
| Installer | silent install → checks → launch → silent uninstall (temporary folder); `npm run test:installer`: default per-user folder install → checks → Start Menu shortcut launch → close with the app kept installed | See section 4 | **Passed** on the section 1ao installer (December 23, 2026, 23:29:08-23:29:45 local, 37 s: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit 0; installer SHA-256 `1d244a0959727b2ec3220c3c97f1c7bcb4d6d661f884d597f0522ce782af7e6a`; installed `app.asar` SHA-256 `c696e26bf29b31341ecea7fd08efaa07b1e3f8e374d8bedfae06f6803657e5a0` equals the built asar and replaced the section 1an build's `60309448…20`; installed over the section 1an copy and left installed, so the installed app now holds the Google sign-in page fix). Earlier: section 1an installer (December 23, 2026, 22:43:15-22:43:54 local, 39 s, installed `60309448…20` over `66ca0d59…010b`, left installed, so the installed app held the Yahoo Mail fix). Earlier: section 1am installer (December 23, 2026, section 1am: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit 0, 39 s; installer SHA-256 `78a574d0013fe6dd555f13785b6c24f45eefdb416b40f41d74748cabf83111e3`; installed `app.asar` SHA-256 `66ca0d59f54584bad0e23f08d5767e0a4ea8c11a913292b0f0d5db8104d9010b` equals the built asar and replaced the section 1al build's `e524445f…b115`; installed exe SHA-256 `1a44e160…fd82`; ProductVersion 1.5.0.0, DisplayVersion 1.5.0; installed over the earlier copy and left installed, so the installed app now holds the tool tabs, help line, Light-theme fix and bottom-left Control Center button). Earlier: **not run on the section 1al final build** because the installed app was open on the desktop (installer `cc165e61…9b5d` was built but not installed then); passed on the first build of the section 1al installer (section 1al: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit 0; installer SHA-256 `d3e2dad9323cb25e1762c8ecfe0816a573f5533b4e9965e1692eba7708d4f3eb`; installed `app.asar` SHA-256 `80f377a74bbd6dfa709d943119c7b6bad3566cb4ab176b8b1984a70212154d70` equals that build's asar and replaced `354b5232…439e`; installed exe SHA-256 `cc957d53…9d95`; ProductVersion 1.5.0.0, DisplayVersion 1.5.0; installed over the section 1ai copy and left installed). Earlier: section 1ai passed 38 checks on the section 1ah installer (SHA-256 `6b2e891b…c283d3`, installed `354b5232…439e`); section 1ad passed 38 checks on the first rebuilt installer (SHA-256 `c0f06421…4a44`, installed `2a06b9b6…780f`); the check was skipped in the section 1af rebuild step (same `app.asar`). Earlier: 38 checks passed on the previous 1.5.0 build of 03:07 |

## 1a. Advanced Mode test results (SATRINE, December 22, 2026)

### Advanced Mode unit and source tests (`node --test test/advanced.test.mjs`, 28 tests, 28 passed)

Pure logic of the 15 features (site rules and permission evaluation, tracker classification, tab,
bookmark and cookie helpers, extension permission risk, interface and layout rules, performance
profiles and hibernation rules, container partitions, display CSS, MultiView geometry and saved
layouts, session export and import, command search, media helpers, connection report) plus source
checks: all 15 panels and 10 categories exist, every static advanced button, select and input has a
handler, every action called from the renderer exists in the main process, the Advanced Mode files
avoid placeholders, `eval`, raw HTML injection and remote code, the floating window uses a
locked-down preload with a Content-Security-Policy, and the documentation covers all 15 features
and their limitations.

### Advanced Mode end-to-end test (`npm run test:advanced`, development app: 22 of 22 steps passed)

Run in the real Electron app with a temporary profile and a local HTTP test server only (no
internet). No renderer error was logged during the run.

| # | Step | Result |
| --- | --- | --- |
| 1 | First-run setup completes in Advanced Mode and the toolbar button is visible | PASS |
| 2 | Routing is switched to direct for local tests (Tor and VPN off) | PASS |
| 3 | Control Center opens and every one of the 15 tool panels renders without errors | PASS |
| 4 | Site Control Center: presets, single permission change, history and reset are saved | PASS |
| 5 | Tracker Intelligence: custom blocklist, third-party request report, allowlist and site pause | PASS |
| 6 | Tab Command: rename, color, hibernate and wake, duplicates, auto groups, vertical tabs and search | PASS |
| 7 | Bookmark Intelligence: metadata, tags, smart collection, bulk edit, duplicates, link check, import and backup | PASS |
| 8 | Cookie Control: banner detection, manual reject, necessary-only rule, cookie list keeps sign-in cookies | PASS |
| 9 | Extension Permissions: installed list, unsupported action rejected cleanly, reload error path | PASS |
| 10 | Interface Architect: live toolbar toggle, undo, spacing, accent, sidebar panel, layouts, shortcut recording and mouse gesture | PASS |
| 11 | Performance Profiles: live sample, profile switching, thresholds, sampling and history | PASS |
| 12 | Smart Containers: real partition isolation, cookie separation, domain rule routing, temporary container and clearing | PASS |
| 13 | Universal Display: preset applies CSS to the real page, exclusion removes it, reset restores original look | PASS |
| 14 | MultiView: 4 panes with real view bounds, resize, swap, sync scroll, save, restore and delete layout | PASS |
| 15 | Side By Side from the page menu while MultiView is active: MultiView turns off and the split fills the page area | PASS |
| 16 | Session Vault: save, folder, move, search, selective restore, export/import with privacy warning, backup, rename and delete | PASS |
| 17 | Quick Commands: palette search, keyboard navigation, alias, custom command sequence, destructive confirmation and recents | PASS |
| 18 | Media Studio: real audio element controls, media shortcuts, floating remote with remembered size and position return | PASS |
| 19 | Connection Inspector: HTTP report with DNS, requests, summary, trust notice and clean error paths | PASS |
| 20 | Modes: Easy and Standard hide advanced UI without deleting advanced data; returning to Advanced keeps it | PASS |
| 21 | Settings: the Satrine Features section lists all features with information and opens an Advanced tool | PASS |
| 22 | Restart: advanced data persists in advanced.json and the UI works again | PASS |

Notes on the end-to-end run:

- The container domain rule is tested with the loopback name `qa.localhost`. Chromium resolves
  `*.localhost` to 127.0.0.1, so the same local test server answers it, and the rule moves the new
  tab into the container partition. (`127.0.0.2` was tried first but the test runner environment
  forces every Node listener to 127.0.0.1 only, so the page could not load.)
- Step 15 uses two local test pages (`/split-left` “Split Left Page” and `/split-right` “Split
  Right Page”). It starts MultiView from its Advanced tool with the 2 side-by-side layout, puts
  those two tabs in its two panes, closes the panel and right-clicks the left pane page. The
  captured page menu must offer **Side By Side → Put “Split Right Page” on the Right** (and no
  **Stop Side by Side**). Clicking it must turn MultiView off (`multi.active === false` and the
  MultiView bar hides) and lay out both pages in equal halves of the page area with the divider
  in the 6 px gap (the same layout checks as the E2E Side By Side step). The two test tabs are
  closed at the end of the step.
- Step 18 sets the floating remote window to 430 × 196 at (120, 140) on this 225 % scaled display
  and allows a 2 px difference, because Windows rounds DIP window bounds by a pixel at that scale.
  The app applies the stored bounds again after creating the window so they do not grow on reopen.
- Step 21 checks the Satrine Features section: 66 rows in five groups (3 browsing modes, 15
  browsing and everyday tools, 23 Satrine Companion and ease-of-use tools, 10 privacy and security
  features, 15 Advanced tools), 15 **Open** buttons, category switching, the settings search
  filter, opening Media Studio from the settings list, and the warning that Advanced Mode is off
  in Standard Mode (the toast text is asserted, and it is asserted again with Quiet Browsing Mode
  on, where info and success toasts are hidden).

### Defects found by the Advanced Mode end-to-end run and fixed

1. **Control Center cards and labels:** a quick action button used the same `data-adv-tool`
   attribute as the panel marker, so the test helper could match a button instead of the panel;
   the test now uses `.modal-card[data-adv-tool="..."]`.
2. **Tool tab bar scroll reset:** a redraw of an open panel (for example a performance sample)
   rebuilt the tab bar at scroll position 0, so a click aimed at a tab that had been scrolled into
   view could land on another tab. The modal renderer now keeps the tab bar scroll position for
   the same panel and scrolls the active tab into view when another tool opens. Later the tab bar
   became a wrapped grid with no sideways scrolling, and that scroll code was removed (section
   1al).
3. **Typed words lost on a background redraw:** a browser state update re-renders `render()` and
   replaced the open panel, erasing words typed in unfocused fields. `renderModal({ keepDrafts })`
   now snapshots and restores edited fields (and `render()` passes `keepDrafts` for Advanced
   panels), so performance samples no longer clear a half-filled form.
4. **Saved MultiView layouts restored as 2 panes:** `multiSaveLayout` stored the layout object
   instead of the layout id, so the saved four-pane layout fell back to the default 2-pane layout
   on restore. Fixed and covered by a new unit test (now 28).
5. **Quick Commands palette focus:** the palette input was focused with a 30 ms timer, so fast
   typing could land outside the input. The input is focused at once, and the end-to-end helper
   waits for focus before typing.
6. **Floating media window bounds on scaled displays:** the stored bounds are applied again after
   the window is created, so the remembered size and position stay exact instead of growing a few
   pixels per reopen.

### Changes from the final review

1. **Satrine Features list completed (42 → 65 rows):** the first version grouped the Satrine
   Companion and ease-of-use features into one "Welcome, help and recovery" row. The final list
   has its own group, **Companion and ease-of-use tools**, with one row each for My Notes, Website
   Reminders, Check This Website, Translate This Page, Read This Page to Me, Permission Guardian,
   Privacy Checkup, Family & Friends, Learn As You Browse, Scam Alert Translator, Where Was I?,
   Printable Help Center, Talk to Satrine (voice), Satrine Simple Download Center, Satrine Daily
   Dashboard, My Favorite Websites, Explain it, custom homepage and default browser, Big Button
   Mode, Quiet Browsing Mode, Accidental click protection, first-time onboarding and Helpful
   suggestions from my habits.
2. **Off-mode message in Quiet Browsing Mode:** the message shown when **Open** is clicked while
   Advanced Mode is off was an `info` toast, which Quiet Browsing Mode hides. It is now a
   `warning` toast, so the message always shows; the end-to-end test asserts it in both cases.
3. **Session import folder lookup:** `parseSessionImport` now carries the exported folder name
   with each cleaned session, so the importer no longer parses the whole export text again for
   every session. Behavior is unchanged (the session export/import and restart steps pass).

Test-only corrections in the same run: the session export check now looks at export fields
(website addresses are kept as they are), the destructive-command check compares the cookie set
before and after Cancel instead of an old cookie value, and the restart step makes one website
permission change before restarting so there is a permission history entry to persist.

Unit tests cover: URL handling and referrer policy, search engines (Satine default plus
DuckDuckGo, Google, Bing, **Yahoo**, Brave Search, Startpage, Ecosia), password vault and tools,
Satine search, torrents, tracker, bookmark parsers, AI fallback, Windows Hello, help assistant,
Safe Browsing, Family Assist, Rescue, assist tools, breach check, undo history, VPN
installer/config logic, Companion helpers (notes, reminders, site report, permissions, speech
chunks, lessons, family links, translate prompt), **update manifest signature and rules**
(embedded Ed25519 key, valid signature accepted, tampered version/URL/SHA-256/size/release
notes/publish date rejected, other key rejected, unsigned rejected, plain HTTP rejected except
loopback test feeds, bad versions and oversized files rejected, version compare, fixed field order
of the signed payload), and **settings center / updater wiring** (16 categories, search box,
Updates panel, update IPC channels and preload API, date-range history ranges, portable-build
install message, old-installer cleanup pattern, setup-window launch, first-run logo and privacy
note, crash-recovery event, release scripts present), and **tab tools** (Rescue snapshot keeps
pinned tabs and tab groups, pins never stay in a group, unused/invalid groups are removed; wiring
of pin/unpin, tab groups, duplicate, reopen closed and close others in main, preload, renderer,
menus and the `Ctrl+Shift+T` shortcut), and **Explain it** (text cleaning capped at 600 characters, plain-language prompt with a simpler variant, the offline word list for 61 common terms with prototype-safe lookup and single-phrase matching, the default-on boolean setting and its label and sanitize handling, the Easy Mode and toggle gate, page-sender guards, the context-menu items for a word under the pointer and for selected text, the in-page button script, the dialog and the bridge wiring), and **homepage logo tint** (13 table values per color channel stay between 0 and 1 and end in white, the same palette gives the same tint, warm and custom accent colors differ, the static New Tab filter defaults match Satrine Dark, light and high-contrast rules, and the theme payload and New Tab preload wiring), and **Google sign-in compatibility** (Chrome's GREASE brand, version and order match real Chrome for major versions 150–161 including 156, the default hint headers are the three low-entropy ones and high-entropy hints such as `Sec-CH-UA-Full-Version-List`, `Sec-CH-UA-Arch` and `Sec-CH-UA-Form-Factors` are added only for `Accept-CH` tokens, sign-in hosts on `accounts.google.com` and `accounts.youtube.com` get Electron's own user agent and skip the Chrome-only hints and tracking headers, subresources of sign-in pages keep Electron's identity, the webContents user agent switches at main-frame navigation and redirects for tabs and popups, one preload argument carries the user agent, brand list and sign-in hosts so the preload does not repeat the host list, the preload skips fingerprint shielding on sign-in hosts, and high-entropy hints use real camelCase result names), and **app icon** (the icon scripts draw only the emblem on a transparent square with no tile and no wording; `icon.png` is decoded pixel by pixel: transparent corners and top edge, an opaque center, and a centered emblem 476–496 px wide on the 512 px canvas that is wider than tall; `icon.ico` holds PNG images at 16, 24, 32, 48, 64, 128 and 256 px; `favicon.png` has a transparent background with the emblem).

The release signing tool was also tried by hand: `node scripts/make-update-manifest.cjs` signed a
manifest for `dist/Install Satrine.exe` with `keys/satrine-update-private.pem`;
`verifyUpdateManifest` accepted it with the embedded key, and the same manifest with changed
release notes was rejected ("The update signature is not valid").

## 1b. Quick Shortcuts test results (SATRINE, December 22, 2026)

### Quick Shortcuts unit and wiring tests (`node --test test/quick-links.test.mjs`, 13 tests, 13 passed)

Address cleaning (https added, only http(s) accepted, scripts and data addresses refused), the
provider lists (10 email providers and 46 banks; every entry has a unique id, a name and an
https address; Gmail, Outlook, Chase and Barclays are present; a bank is not an email provider),
the bank sign-in pages (ING opens mijn.ing.nl/login, Deutsche Bank opens meine.deutsche-bank.de,
Société Générale opens its Espace Client page, and a chosen bank always opens its own page), the
default cards (My Email and My Bank show Add and open the setup flow, My Bank is no longer a web
search, Family and Friends opens its dialog, Shopping/News/Weather use the chosen search engine,
My Calendar keeps its link), provider choices (a chosen provider becomes the shortcut link and
its hint changes to “Signed in to …” or “Sign in to …”), checking saved choices (a known provider
always uses its own address, unknown provider ids and unsafe addresses are dropped, Help is never
replaced, a custom provider needs a name), edited built-in shortcuts, renaming a built-in
shortcut without a website address (a renamed Weather shortcut keeps its search, a renamed
Family and Friends shortcut keeps its dialog, an empty change is dropped), personal shortcuts
(cleaning, cap at 20, order kept, repeated ids replaced), hidden shortcuts (Help cannot be hidden,
personal shortcuts come last), the sign-in cookie check (Gmail session cookies match, anonymous
cookies do not, Proton AUTH-/REFRESH- prefixes match, Zoho and banks are not auto-checked) and
source wiring (main IPC handlers and routes, preload API, editor and dialog actions in the
renderer, Add badge and Edit shortcuts button in the tab preload, styles, and a check that the
library never calls the network or handles passwords).

### Quick Shortcuts end-to-end test (`npm run test:quick-links`, development app: 10 of 10 steps passed)

Run in the real Electron app in Standard Mode with a temporary profile and a local HTTP test
server only (no internet). No renderer error was logged during the run.

| # | Step | Result |
| --- | --- | --- |
| 1 | First-run setup completes in Standard Mode | PASS |
| 2 | Routing is switched to direct for local tests (Tor and VPN off) | PASS |
| 3 | Dashboard: My Email and My Bank show an Add button and open the provider list (filter box, Other entry, 10 email providers, Gmail cookie check, Cancel) | PASS |
| 4 | My Email: Add, Other email provider, refused bad input, sign-in page opens in a new tab, dashboard tile becomes a link, I have signed in, Done, hint becomes Signed in | PASS |
| 5 | My Bank: bank list, listed bank (Chase) shows its real address without opening a site, Other bank sign-in page, connected, Done | PASS |
| 6 | Manage shortcuts: add, refused unsafe address and missing name, second shortcut, edit, move down and up, hide and show News, edit and reset Shopping, rename News without a website address (keeps its search) and reset it, remove with confirmation | PASS |
| 7 | Dashboard shows the saved shortcuts: email and bank links with signed-in hints, personal shortcut tile, Shopping is a search link again after Reset, My Bank is not a search | PASS |
| 8 | Settings → Quick shortcuts opens the editor; Restore default shortcuts resets everything; the dashboard shows Add again | PASS |
| 9 | Restart: shortcut choices and sign-in state are saved in settings.json and the dashboard works again; a tampered provider id is dropped | PASS |
| 10 | Listed email provider: Gmail opens its real sign-in page and connects by itself when the sign-in cookie is found | PASS |

Repeat runs on the final source and the final build:

- Development app after the fixes from the final audit (this section): 10 of 10 steps passed
  (`EXIT=0`).
- Packaged final build (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): 10 of 10
  steps passed (`EXIT=0`). The packaged Advanced Mode end-to-end test also passed 21 of 21 steps
  on the same build, and the 41-check end-to-end suite passed all 41 checks on the development
  app built from the same final source.

Notes on the end-to-end run:

- The sign-in pages of the “Other” flows are local pages (`/login`, `/bank-login`). In step 3 the
  test profile has no Google or Outlook cookies, so `quickCheckSignIn('gmail')` returns
  `checkable: true, signedIn: false`; an unknown provider returns `checkable: false`. Choosing a
  listed bank (Chase) is checked up to the confirm dialog: the real address is shown and no
  website opens yet. The test does not open real bank websites.
- Step 10 chooses the listed provider Gmail and checks that the real address
  `https://mail.google.com/` opens in a new tab. The test then adds a test cookie named `SID`
  for `mail.google.com` to the test profile (`persist:satrine`): the open dialog must switch to
  “My Email is connected to Gmail” by itself (no click on **I have signed in**) within 12 s, and
  the dashboard tile must read “Signed in to Gmail”. The cookie is removed again and the check
  must then report signed out. The Gmail page itself cannot load without internet in the test
  environment; only the tab address is checked.
- The provider lists come through the real preload API (`quickProviders`), the sign-in tab is
  opened by the main process (`quickOpenSignIn`), and the Dashboard is read from the real New
  Tab page in the running app.

### Defects found by the Quick Shortcuts run and fixed

1. **Provider filter showed no message when nothing matched:** typing a word with no matching
   provider hid every entry but left no hint. A “No name matches. Use “Other” to type your own
   address.” note now appears and disappears as the filter changes.
2. **Legacy 41-check test stopped on an ambiguous settings row:** the Satrine Features list rows
   added earlier used the class `setting-row feature-row`, so existing settings locators such as
   **Default browser** and **Free VPN** matched two rows in the Settings dialog. Feature rows now
   use only the `feature-row` class with the same look, and the settings search filter handles
   both kinds of row. A focused check confirmed 65 feature rows, 15 Open buttons, one “Default
   browser” row, one “Free VPN” row, working feature filtering in the Features category and in
   All settings, the no-match message, and the new Quick shortcuts setting found by search in
   All settings.
3. **Family and Friends and Help actions from the New Tab:** the dashboard sends the action name
   with the request; the main process now maps `open-family-connect` as well as `family`.

Test-only corrections in the same run: waits for the dashboard to redraw after a saved choice;
Shopping is checked for a real search address (the default Satine engine uses `satine://`).

### Fixes from the final audit

An independent audit of this work (scores: spec 8, design 6, correctness 8, quality 6) named
three user-facing gaps and three smaller ones. All were fixed and checked:

1. **Listed provider and automatic connection had no automated test.** Step 10 now covers the
   Gmail tile flow end to end: real address in a new tab, saved `signedIn: false` until the
   cookie appears, then automatic connection and the “Signed in to Gmail” tile.
2. **Three bank entries opened corporate home pages.** ING now opens `https://mijn.ing.nl/login`,
   Deutsche Bank `https://meine.deutsche-bank.de/` and Société Générale
   `https://particuliers.sg.fr/com/icd-web/cbo/index.html` (sign-in pages confirmed by web
   search on December 22, 2026). Unit tests check these three addresses.
3. **Editing a search or dialog shortcut forced a website address.** A built-in shortcut can now
   be renamed with the address left empty and keeps its search or dialog; the editor shows a
   hint about this and the address field placeholder says so. Unit and end-to-end tests cover a
   renamed News shortcut that still searches.
4. **Name limit differed (30 in the editor, 40 in the library).** The editor field now allows
   40 characters, like the library and the provider dialog.
5. **Stale hints in the shared card list.** The hints in `lib/assist-tools.js` (`Open webmail`,
   `Find online banking`, `Stay in touch`) now match the new behavior and the card builder no
   longer copies an unused hint from it.
6. **`test:quick-links` was not part of `npm test`.** `npm test` now runs the unit tests, the
   41-check suite, the Advanced Mode test and the Quick Shortcuts test.

Not changed (documented limits): banks cannot confirm a sign-in by themselves (no reliable
cookie names; **I have signed in** confirms it), the saved signed-in state is not re-checked
after the dialog closes (now stated in the README, release notes and section 6), the Quick
Shortcuts UI stays inside `app/renderer.js`, and the URL/name cleaning rules exist in both the
library and the renderer because the renderer cannot load Node modules.

## 1c. Satine Search Engine test results (SATRINE, December 22, 2026)

Satine is now an independent search engine: own crawler, own index, own ranking. Phase 1 is built and
real Phase 2 items are built; Phases 3–6 are documented as not built in `docs/SEARCH_ENGINE.md`.

### Unit and crawl tests (`node --test test/search-engine.test.mjs`, 15 tests, 15 passed)

| Test | What it proves |
| --- | --- |
| Text helpers | Tokenizing, stemming (`running` → `run`, `programming` → `program`), language detection (en/es, `lang` hint), edit distance, SimHash distance, HTML escaping, highlighted snippets |
| URL rules | Normalization, tracking parameters removed, crawl-trap rejection (binary files, passwords, too many parameters, repeated segments, long digit runs), file types, priority classes, page categories |
| robots.txt | Agent groups (named crawler group wins over `*`), longest-match Allow, wildcards with `$`, crawl-delay, sitemaps, empty file allows all |
| HTML extraction | Title, description, canonical, `noindex`/`nofollow`, headings, text without scripts/styles/comments, links (nofollow flag), JSON-LD type and date, dates before 1990 ignored, JavaScript-only detection |
| Sitemap parsing | `urlset` (entity-decoded, normalized) and `sitemapindex` |
| Query parser | `"phrase"`, `-exclude`, `+require`, `OR` groups (each keeps its own filters), `site:`, `-site:`, `filetype:`, `intitle:`, `inurl:`, `before:`/`after:` (whole named day), `lang:`, unknown `x:y` stays text, length cap |
| Real crawl of a local website | 13 pages indexed from a local HTTP server: robots.txt blocks `/private/` (never requested, even from the sitemap; longer Allow rule wins), sitemap page found, 302 redirect, exact duplicate skipped via hash, near-duplicate detection, `noindex` skipped, JavaScript-only page skipped, 404 recorded as failed, 503 page retried three times then indexed, PDF indexed as metadata only, category `news` from JSON-LD, language `es`, adult flag, spam signals, link counts, maxHosts limit, real and consistent statistics, second crawl counted as unchanged |
| Search, ranking and filters | Indexed page ranked first, highlighted snippet, explanation lines, breadcrumb, exact phrase, exclude/require, site and exclude-site, filetype, intitle, inurl, lang, date range, OR merge, categories (docs/news/dev), time filter, SafeSearch hides/shows the adult page, typo correction with `didYouMean` and explanation, word prefixes, prefix on several words, spam page found but labelled and ranked down, no-result and empty query, injection-safe text, related searches, evaluation metrics (MRR 1.0, NDCG@10 1.0 on 4 judged local queries) |
| Persistence and recovery | `pages.json` + `state.json` written, reload gives the same index and search results, `.bak` backup created before overwrite, corrupt `pages.json` recovered from the backup (damaged file kept as `pages.json.corrupt-*`), corrupt `state.json` ignored |
| Recrawl, remove, clear | Changed page detected and re-indexed (`changedCount`, new `updatedAt`, old text gone from the phrase index), unchanged recrawl counted, remove page removes it from search and marks it removed, scheduler queues old pages only, settings saved and clamped, clear index empties memory and disk |
| Crawler limits | Per-host page cap, depth 0 indexes only the seed and expands no sitemap, requests to one website spaced by the configured delay (measured gaps ≥ 60 ms for a 90 ms delay), loopback crawling can be switched off |
| Merge weights and results page | With own-index hits: indexed page first (`Indexed page` badge), bookmark (0.95) above directory (0.9), directory keeps `Satine Index`; category/time views show only indexed pages; without engine the classic order is unchanged; page has no scripts, one image, tabs/filters links that keep the query, highlights and explanations, typo link, honest empty states |
| No foreign engine | Every file in `lib/search` has no public search engine address and requires no browser or HTML scraping library. `urls.js` has a classification list of host names (news, docs, academic, government, …) for page categories; `scholar.google.com` is there only as an academic label and is never contacted for search |
| Robots.txt on redirects, withdrawal, robots re-read, 403, queue resume (audit fixes) | A same-website and a cross-website 302 to `/private/secret` (disallowed) are never fetched, the target is recorded as `robots` and is not indexed; a page that turns `noindex` on recrawl leaves the index, search no longer finds it and history shows `removed`; the address can be added again as a seed; after `robotsTtlMs` a new `Disallow: /` robots.txt is read on recrawl and removes the old page without fetching it; a robots.txt with HTTP 403 blocks the whole website (page never fetched); a crawl stopped with one page still queued saves the queue and a new engine instance continues it to completion with no new seeds |

### Crawl performance measured in the tests

- Local test crawl: 13 indexed pages in about 4.6 s, including robots.txt, sitemap, a 404 and a 503 retry
  with two back-off waits (0.5 s and 1.0 s) and no artificial crawl delay.
- Synthetic benchmark (500 pages × about 250 words, temp folder, Node 24, Windows): index build
  155.6 ms, `pages.json` 988.2 KB; 150 searches over 15 query shapes (scoring, snippet, explanation)
  averaged 2.33 ms; a repeated single query averaged 1.01 ms; the slowest first search took 60.3 ms
  (JavaScript warm-up). The synthetic text has a tiny vocabulary, so real pages are slower.
- `engine.evaluate()` on 4 judged queries on the local test website: MRR 1.0, NDCG@10 1.0, P@10 0.1
  (one relevant page per query; P@10 divides by 10). These numbers are from a controlled local test
  site only and are not a comparison with any other search engine.

### End-to-end tests (`npm run test:satine`)

Development app: **9 of 9 steps passed**, no renderer console errors. Packaged build: **9 of 9 steps
passed** (see section 3 for the build). Steps:

1. First-run setup completes in Standard Mode.
2. Routing switches to direct (Tor and VPN off) for the local test server.
3. Settings has exactly one `.setting-row` containing "Search engine" (the original row), one
   **Open Satine Dashboard** button, and opens the dashboard with a real empty index (0 indexed
   pages, no page rows, no crawl requests).
4. Crawl limits saved (50 ms delay), local website added and crawled: 5 pages indexed, robots.txt
   blocks 2 private URLs that are never requested, sitemap page indexed, News category from JSON-LD,
   PDF metadata-only, storage and crawl time real, dashboard lists the indexed pages and never lists
   a private page as indexed; crawl history records the robots.txt skip.
5. Dashboard test search: top hit is the crawled guide with highlighted snippet and explanation;
   `pyhton guide` is spelled as `python guide`; `filetype:pdf manual` finds the PDF; suggestions
   `saturn`/`telescope` come from indexed words; a no-match query says so honestly.
6. **Open in Satine** opens the results page: no scripts, one image, form action `satine://search/`,
   first result is the crawled guide with the `Indexed page` badge, highlighted snippet and "Why
   this result"; five view tabs with links that keep the query; News view shows only the indexed
   article with its date; Documents view finds the PDF; `pyhton guide` shows "Did you mean …?" and
   still puts the indexed guide first; Academic view explains that it shows indexed pages only.
7. Remove the sitemap page (confirmation shown, page gone from search), recrawl the guide page
   (queue and history honest).
8. Restart: `search/pages.json` holds every indexed page, `search/state.json` keeps the crawl
   limits; after relaunch the index, search results and first `Indexed page` result are the same.
9. Clear index: confirmation, 0 indexed pages, queue 0, empty dashboard state, empty `pages.json`,
   and the built-in directory search (`tor check` → `Tor Project — Tor Check`, `Satine Index`) still works.

### Defects found by the Satine tests and fixed

1. **Stemming of doubled consonants:** `running` became `runn` and `programming` became `programm`.
   The stemmer now removes the doubled consonant (`run`, `program`).
2. **Typos ignored when another word matched:** `pyhton guide` returned only pages matching
   `guide` and no suggestion. The engine now corrects unknown words even when other words match,
   as long as the corrected query scores at least as well, and keeps operators and filters.
3. **Depth 0 still expanded sitemaps:** sitemaps now follow the depth limit.
4. **Engine started before the user data folder existed:** `main.js` read `USER_DATA_DIR` at module
   load; the engine folder is now created lazily when the engine starts.
5. **Suggestions hidden after a test search:** typing a new test query now clears the old result so
   suggestions show again.
6. **Near-duplicate test pages:** the test server's first delay pages were near-identical and were
   correctly skipped as near-duplicates; the test pages now have distinct content.
7. **SafeSearch test query matched the home page:** "after hours" appears in a link text on the test
   home page; the SafeSearch test now uses words that exist only on the adult test page.
8. **Audit fixes (independent audit of this work):** (a) redirect hops (same website and other
   websites) and sitemap fetches called the raw fetch without the robots.txt, crawl-delay or
   `maxHosts` checks; every hop now goes through the host policy and a blocked redirect target is
   never requested; (b) a recrawl that ended in `noindex`, `robots`, duplicate, canonical, empty,
   needs-JS, unsupported, too-big, 404/410 or redirect left the old copy in the index; the old copy
   is now removed and history shows `removed`; (c) robots.txt was cached for the whole session;
   it is now read again after `robotsTtlMs` (default 30 minutes); (d) a robots.txt answer of HTTP
   401/403 was treated as allow-all; it now blocks the whole website; (e) a stopped or interrupted
   crawl queue had no way to continue; it now continues on the next app start and with the
   dashboard's **Continue crawl** button (also with an empty address box); (f) a skipped or removed
   address was refused when added as a seed again; it is now accepted. `lib/satine.js` also uses
   the engine's `normalizeText`/`stem` instead of its own copies.

### Limits of the Satine search engine (stated, not hidden)

- Local index only: the JSON file + in-memory index is practical up to about 20,000–50,000 pages on
  a desktop. It is not a global web index.
- PDF/Office documents are indexed from metadata only; image, video, shopping, local, jobs and
  AI-answer search are not built yet; no JavaScript rendering (pages are detected and skipped).
- Crawler traffic uses a direct HTTP(S) connection, not Tor or the VPN.
- The ranking evaluation uses a small controlled local test site, not a public benchmark and not a
  comparison with other engines.
- The dashboard and the results page were checked by the automated E2E and unit tests; they were
  not reviewed by a visual designer in this pass.
- No Search Quality dashboard screen (`evaluate()` is library and unit-test only), no admin
  passcode (the dashboard is a main-window modal; every `satine:*` IPC channel checks
  `isTrustedSender`, so web content cannot call it), no queue-contents or domain-policy editor,
  and address-bar suggestions do not use the Satine index yet (index suggestions appear in the
  dashboard test box).

## 1d. New Tab "Recently Visited" overflow fix (December 22, 2026)

Report: a long "Recently Visited" name on the New Tab page ran out of its card and across the
"My Downloads" card (screenshot from the user).

Cause: `.dash-card` (a grid item) and the implicit column of `.dash-list` (a grid) were allowed to
grow to the width of the longest line, and the `a` links were inline boxes with `white-space:
nowrap`, so `text-overflow: ellipsis` had no box to clip to.

Change (`app/newtab.html`, `app/tab-preload.js`):
- `.dash-card` gets `min-width: 0; overflow: hidden;`.
- `.dash-list` uses `grid-template-columns: minmax(0, 1fr); min-width: 0;`, its `li` gets
  `min-width: 0;`, and its links are `display: block; max-width: 100%; min-width: 0;` with the
  existing single-line ellipsis. Long names now end with "…" at the card edge.
- Long unbroken words wrap inside cards: `overflow-wrap: anywhere` on `.dash-note`,
  `.dash-quick-label`, `.dash-quick-hint`; `.dash-download-name` is capped at `max-width: 100%`;
  `.dash-quick` cards can shrink (`min-width: 0`).
- Each "Recently Visited" link gets a `title` attribute, so hovering shows the full name that the
  New Tab receives (the dashboard caps a recent title at 120 characters in `main.js`).
- Regression test: `test/newtab-overflow.mjs` (Playwright + Electron; `test/` is not packed into
  the app) seeds `history.json` and `settings.json` in a temporary data folder and checks the real
  New Tab dashboard. Run it with `node test/newtab-overflow.mjs`, or with
  `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"` for the packaged build (optional
  `SHOT_PNG=<file.png>` saves a screenshot).

Checks on the changed source and the rebuilt installer:
- `node test/newtab-overflow.mjs`: six real history entries feed the real `#dash-recent-card` (the
  user's screenshot titles, a 143-character name with a long no-space part, and
  `<img src=x onerror=...>` as a title); a 116-character file name is added to the real
  `#dash-downloads-card` with its own classes. **29 of 29 checks passed** on the dev app and
  **29 of 29** on `dist/win-unpacked/Satrine Browser.exe`:
  - wide window (1365 px): every name starts and ends inside the card (worst overhang 0.0 px), the
    4 long names are cut with an ellipsis (`scrollWidth > clientWidth`, computed `text-overflow:
    ellipsis`, `white-space: nowrap`, `overflow: hidden`), titles are at most 120 characters, the
    cards do not overlap, the page has no horizontal overflow;
  - the HTML-looking title is shown as plain text (no `img`, `b` or `script` inside the card, no
    script ran); each name's `title` attribute equals its text;
  - the long download file name wraps onto more than one line inside My Downloads;
  - every button and name inside the cards keeps at least 18.9 px from the clip edge, so the new
    `overflow: hidden` does not cut focus outlines;
  - real 560 px device emulation (545 px inner viewport): the cards stack in one column, every name
    still ends inside the card (2 long names show the ellipsis), no page overflow;
  - the `SHOT_PNG` screenshots of both runs were looked at: names end with "…" inside Recently
    Visited and the My Downloads card is untouched.
- `npm run test:unit`: 123 of 123 passed.
- `npm run test:e2e`: ALL 41 E2E CHECKS PASSED on the development app (covers the New Tab dashboard,
  themes, background image, private New Tab and the rest of the browser).
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check:
  1,687 files, 0 content failures, and the packed `app/newtab.html` / `app/tab-preload.js` contain
  the new rules (section 3). Installer check: 21 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke
  test passed; clean zip rebuilt and verified.
- The Satine and Advanced Mode end-to-end suites were not repeated on this CSS-only rebuild; their
  last passing runs on the Satine Search build are recorded in sections 1 and 1c. No JavaScript
  logic changed except the `title` attribute on recently visited links.

## 1e. Welcome page launch paths end-to-end test (December 22, 2026)

New test: `test/welcome-e2e.mjs` (`npm run test:welcome`; `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"` runs the same steps against a packaged build). `test/` is not packed into the app. The test uses only a local HTTP server on `127.0.0.1`, one temporary data folder and three app launches:

1. **First run launched with a link skips Welcome.** The first launch gets a local link as a command-line argument (dev: `electron . <link>`, packaged: `Satrine Browser.exe <link>`). The app opens one tab with the link, shows the local page title and body, is active, is not a New Tab, no Welcome tab or Welcome webContents exists, and `welcomeSeen` stays `false`. The first-run setup dialog appears (because it is a first run) and is skipped with **Skip for now**; the link tab stays open and active and `firstRunComplete` is saved.
2. **First normal launch shows Welcome once.** The next launch has no link. Welcome opens as the active tab next to a New Tab, `welcomeSeen` is `true` in state and in `settings.json`, the real Welcome heading (`A Better Way to Browse.`) is loaded, and no first-run dialog appears.
3. **Start browsing turns Welcome into a New Tab when it is the only tab.** The New Tab behind Welcome is closed with its tab strip close button, so Welcome is the only tab. **Start browsing** is clicked on the real Welcome page. The same tab id stays open and becomes a New Tab (`about:newtab`, `newTab: true`), one tab remains, no Welcome webContents remains, and the real New Tab dashboard loads in that tab.
4. **Second normal launch skips Welcome.** Another launch with no link opens only one New Tab (`about:newtab`), no Welcome tab or webContents, `welcomeSeen` stays `true`, and the New Tab dashboard loads.

Results on this build:
- `npm run test:welcome`: **4 of 4 steps passed** on the development app (no renderer console errors) and **4 of 4 steps passed** on `dist/win-unpacked/Satrine Browser.exe`.
- `npm run test:unit`: 123 of 123 passed.
- `npm run test:e2e`: ALL 41 E2E CHECKS PASSED on the development app (the existing Welcome checks still pass).
- Packaged suites on `dist/win-unpacked/Satrine Browser.exe`: Satine search engine 9 of 9 steps, Advanced Mode 21 of 21 steps, New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`).
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check: 1,687 files, 0 content failures. The asar is byte-identical to the New Tab fix build (`aaaf9ec1…94c7`): `electron-builder` packs a reduced `package.json` without `scripts` (only `name`, `productName`, `version`, `description`, `main`, `author`, `license`, `dependencies`), and `test/` is not packed, so the new `test:welcome` script and the new test file do not change the app package. The installer and standalone exe were rebuilt with the same asar (installer 137,876,991 bytes, standalone exe 120,759,500 bytes). Installer check: 22 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `3e3079c2…6c87`, 137,878,658 bytes).

## 1f. Popup safety and dialog focus E2E checks (December 22, 2026)

New assertions in the 41-check E2E script (`test/e2e.mjs`). They run inside existing steps, so the check count stays 41.

- **Risky popups (step 24, Satrine Safe Browsing).** New local test pages `/popup-safety-opener` and `/popup-nav` on the test server (the existing `/fake-support` page is reused for the scam popup):
  1. *Flagged popup from a normal tab:* clicking a button that calls `window.open('https://paypal-secure-login.tk/account', '_blank', 'width=400,height=300,popup=1')` opens no popup window and no tab; the active tab stays on `/popup-safety-opener`; the state shows `safety.kind = 'phishing'` and `stage = 'before'`; the safety card shows `not the real PayPal`, `paypal.com`, **Go back to safety** and **Continue anyway**; **Go back to safety** clears the warning.
  2. *Popup moves to a flagged address:* a local child-window popup `/popup-nav` opens (1 popup window); its button sets `location.href` to the flagged address. The popup closes (0 windows), no window loads the flagged address, no tab is added, the opener tab shows the before-load phishing warning, the activity log has a `popup-blocked` entry with the reason and blocked address, and **Go back to safety** clears it.
  3. *Risky popup content caught after load:* a popup opens `/fake-support`, a local page with fake-support scam text (virus warning and a support phone number). The after-load content check closes the popup window and reopens the URL in one normal tab; that tab shows `safety.kind = 'fake-support'` with `stage = 'after'`, the safety card text (`fake support scam`, `phone number`, `Do not call any phone number`), and **Go back to safety** / **Continue anyway**. **Go back to safety** turns the reopened tab into New Tab; closing that tab leaves the opener tab active (tab count back to before).
  4. *Blank popup with written scam content:* a popup opens `about:blank`; the test writes fake-support text into it. The delayed popup content check closes the popup window (0 windows), a warning toast names the closed popup and the fake support scam, no tab opens, and the opener tab stays active and unchanged.
- **Dialog keyboard focus (step 18, Easy Mode, accessibility settings and Help & Support).** In Standard Mode, the test focuses the toolbar Bookmarks button and presses Enter: the dialog marks itself as a modal `dialog`, takes focus, focuses its search box, wraps Shift+Tab from the first control to the last and Tab from the last control to the first, and keeps focus inside on 20 Tabs and a Shift+Tab. After typing `http://127.0.0.1/keep-focus` into the add-bookmark address field and selecting characters 7–18, a background setting change (`showBookmarksBar` off, then on) rebuilds the dialog twice; the test checks that the dialog card and the field are replaced by new elements and that the field keeps focus, the typed text and the selection both times. Focusing the Tor toolbar button outside the open dialog and pressing Tab moves focus back inside. Escape closes the dialog and returns focus to the Bookmarks toolbar button; reopening it from the keyboard and clicking the dialog header Close button also returns focus to that button. Opening the Downloads dialog from its toolbar button with Enter and pressing Escape returns focus to the Downloads toolbar button.

Results on this source (no app code changed; only the test and docs changed):
- `npm run test:e2e`: ALL 41 E2E CHECKS PASSED on the development app; the Easy Mode step with the new focus checks passed in 3413 ms and the Safe Browsing step with the new popup checks passed in 6163 ms. Two earlier dev runs stopped at unrelated external-network steps (Free VPN WARP traffic; HTTP example.com upgrade on the Tor check) before reaching the changed steps; the next run passed 41 of 41.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED; the same two steps passed (3277 ms and 6860 ms).
- `npm run test:unit`: 123 of 123 passed.
- No app code, `package.json` or build files changed, so `dist/` artifacts and `app.asar` are unchanged from the Welcome launch paths build (section 3); the packaged exe that ran above is that build. The portable run, installer check, standalone smoke test and clean zip were not repeated because no application file changed.

## 1g. Remember Me restart check and session cookie carry-over (December 22, 2026)

Chromium ends session cookies when the app closes, even with Remember Me on. So a trusted website was signed out after a restart. This build keeps session cookies across app starts as Remember Me describes.

What changed:
- `lib/remember-session.js` (new): validates session-cookie records, builds `cookies.set()` options for host-only and domain cookies, and `RememberSessionStore` saves and loads them in `remember-session.json` with Electron `safeStorage` (no plain-text fallback; plain or broken files are ignored; at most 500 cookies; records are de-duplicated by domain, name, path and host-only/domain kind).
- `main.js`: session cookies of the normal session are saved 250 ms after any cookie change (`cookies.on('changed')`) and on quit (`before-quit`, with a 1.5 s guard), so a crash or forced exit cannot bring back a cookie that was removed or rotated. On start they are restored before the first window loads. When Remember Me is off, `untrustedSessionCookies()` then removes untrusted session cookies, and the kept cookies are written back; trusted session cookies and persistent cookies stay. **Clear site** and **Clear all cookies** also update the saved file at once.
- `test/unit.test.mjs`: one new test (124 unit tests in total) covers record validation, host-only and domain restore details, the 500-cookie cap, the encrypted round trip, no plain-text fallback, and rejection of plain and broken files.
- `test/remember-e2e.mjs` (`npm run test:remember`, also in `npm test`): three app starts with a local HTTP server only and 3 steps:
  1. *Remember Me on saves and restores session cookies across a forced restart:* real HTTP `Set-Cookie` headers create `trusted_session` (session cookie on `localhost`), `untrusted_session` (session cookie on `127.0.0.1`) and `untrusted_saved` (24-hour persistent cookie on `127.0.0.1`). The test waits for `remember-session.json` while the app is still running, then exits the app with `app.exit(0)` (which skips `before-quit`), so only the save made after the cookie change can be used. After relaunch all three cookies are back with the same values and the same `HttpOnly`, `SameSite=Lax`, non-secure and host-only attributes, and `/whoami` reports **Signed in** on both hosts (with the saved cookie present on the untrusted host).
  2. *Turning Remember Me off:* in the second start, both websites are listed in the Remember Me dialog, `localhost` is marked **Trusted**, and the Remember Me switch is turned off with its warning accepted. `settings.json` has `rememberMe: false` and `trustedSites` includes `localhost`. All three cookies are still present until the restart and both hosts still report **Signed in**. After closing the app, `remember-session.json` exists with `"scheme":"safe"` and contains no cookie name or value as plain text.
  3. *On the next app start:* Remember Me is still off and `localhost` is still trusted. Only `trusted_session` (session cookie on `localhost`) and `untrusted_saved` (persistent cookie on `127.0.0.1`) remain; `untrusted_session` is gone. `/whoami` on `127.0.0.1` reports **Signed out** with the saved cookie still present, and `/whoami` on `localhost` reports **Signed in**.

Results on this build:
- `npm run test:remember` (development app): **3 of 3 steps passed**, no renderer console errors.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:remember` (packaged build): **3 of 3 steps passed**, no renderer console errors.
- `npm run test:unit`: 124 of 124 passed.
- Legacy 41-check E2E (`npm run test:e2e`): ALL 41 E2E CHECKS PASSED on the development app and on `dist/win-unpacked/Satrine Browser.exe`.
- Packaged suites on `dist/win-unpacked/Satrine Browser.exe`: Welcome launch paths 4 of 4 steps, Satine search engine 9 of 9 steps, Advanced Mode 21 of 21 steps, New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`).
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check: 1,688 files, 0 content failures; `lib/remember-session.js` and the `main.js` session cookie hooks are packed, `test/` is not packed, and the packed `package.json` has no scripts.
- Installer check: 30 PASS, 0 FAIL, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed (`npm run test:standalone`, exit code 0); clean zip rebuilt and verified with `python scripts/make-clean-zip.py` (section 3).

## 1h. Vault breach-check caveat text (December 22, 2026)

The Password Vault breach-check results now say plainly that a breach check does not prove a password is completely safe, including when a breach is found.

What changed:
- `app/renderer.js`: `renderVaultBreachBox()` builds the result advice from one shared `BREACH_CHECK_CAVEAT` constant (`A breach check does not prove a password is completely safe.`). When a breach is found, the results say the password should be changed on that website, that Satrine does not change it, the caveat sentence, and that the known breach list is not complete. A clean result says no saved password was found in the known breach list and repeats the caveat sentence.
- `test/e2e.mjs`: the vault breach step now asserts that the results say a breach check does not prove a password is completely safe when a breach is found, and that the results tell the user to change the breached password.
- `README.md`: item 30 and the Satrine Vault additions bullet describe the caveat text.
- `docs/RELEASE_NOTES.md`, `releases/release-1` and `releases/release-2`: updated for the rebuilt installer.

The earlier source test already matched `/does not prove a password is completely safe/i` because the old breached text said "No password check is complete, so this does not prove a password is completely safe." The new wording names the breach check directly as requested.

Results on this build:
- `npm run test:e2e` (development app, final source after the shared constant change): ALL 41 E2E CHECKS PASSED; the vault breach step passed (20752 ms) with the new assertions. One earlier dev run stopped at step 20 (Torrents) with a Tor reconnect timeout before it reached the vault step; the next run passed 41 of 41.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED; the vault breach step passed (20986 ms) with the new assertions.
- `npm run test:remember` on the development app and on `dist/win-unpacked/Satrine Browser.exe`: 3 of 3 steps each.
- Packaged suites on `dist/win-unpacked/Satrine Browser.exe`: Welcome launch paths 4 of 4 steps, Satine search engine 9 of 9 steps, Advanced Mode 21 of 21 steps, New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`).
- `npm run test:unit`: 124 of 124 passed.
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check: 1,688 files, 0 content failures; `app/renderer.js` inside the asar contains `const BREACH_CHECK_CAVEAT`, `breachAdvice` and `A breach check does not prove a password is completely safe.`, and the old `No password check is complete` phrase is gone; the Remember Me hooks are still packed, `test/` is not packed, and the packed `package.json` has no scripts.
- Installer check: 30 PASS, 0 FAIL (`INSTALL_CHECK_FAILS=0`). Installed to a fresh temporary folder: installer and installed `app.asar` hashes matched, version info, shortcuts and uninstall entry checked, launch with log check and clean close, then silent uninstall with folder, shortcuts and registry entry removed (section 4).
- Standalone smoke test: passed (`npm run test:standalone`, exit code 0).
- Clean zip rebuilt and verified with `python scripts/make-clean-zip.py` (section 3).

## 1i. Title-bar and built-in page logo theme (December 22, 2026)

The Satrine logo in the title bar and on the built-in pages now follows the active theme and custom
accent color in the same way as the New Tab emblem.

What changed:
- `app/index.html` and `app/styles.css`: the title bar `.brand-mark` uses the shared SVG tint filter `#satrine-logo-tint` (with the Satrine Dark defaults before the theme arrives); the light theme and high-contrast rules keep that filter with their own drop-shadow.
- `app/renderer.js`: `paintLogoTint(palette)` sets the filter table values from `logoFilterFor(palette, highContrast)`. The theme and accent help text now says the Satrine logo follows the theme instead of keeping its own colors.
- `lib/theme-color.js`: `logoFilterFor(palette, highContrast)` is the single owner of the logo tint colors (the active palette, or the yellow contrast palette when high contrast is on). `main.js` uses it for `logoFilter` and `logoFilterContrast` in `themePayload()`, and `app/renderer.js` uses it for the title bar.
- `app/tab-preload.js`: `applyLogoTint(theme)` replaces `applyNewTabLogo` and updates `#satrine-logo-tint` on every built-in page (New Tab, Welcome, Torrents, Satine), using `logoFilterContrast` when high contrast is on; the old plain `--logo-*` variable block for the other built-in pages is removed.
- `app/welcome.html`, `app/torrents.html` and `lib/satine.js`: each page has the shared `#satrine-logo-tint` filter, its `.logo` or `.planet` image is painted through `url(#satrine-logo-tint)` with a drop-shadow, light theme and high-contrast rules are added, and the unused `--logo-*` variables are removed. The generated Satine page builds its default filter table from `lib/theme-color.js` (`LOGO_TINT_DEFAULTS`). `app/newtab.html` keeps the same filter; its comment now calls it the New Tab emblem tint.
- Unchanged on purpose: the first-run lockup (`satrine-logo.png`, which includes the wordmark) and the Satrine AI welcome orb keep the original artwork; they are not title-bar or built-in page logos.
- `README.md` and `docs/RELEASE_NOTES.md`: describe the logo theme on the title bar, Welcome, Torrents and Satine pages.

Tests:
- `test/unit.test.mjs`: the brand test now checks all five tint surfaces (title bar in `app/index.html` and `app/styles.css`, New Tab, Welcome, Torrents and the generated Satine page) for the filter markup, the Satrine Dark default table values, the `filter: url(#satrine-logo-tint) drop-shadow` rule, the light and high-contrast rules and the removed `--logo-*` variables. It also checks `logoFilterFor`, the theme payload, the title bar `paintLogoTint` helper and the tab preload `applyLogoTint`.
- `test/e2e.mjs` (theme step): checks the title bar filter table values and computed filter after the dark-lift pick, the live color wheel pick, the violet Settings pick, Warm Amber, Satrine Light, the restored theme and accent, and high contrast on and off. Under the violet custom accent it opens an extra tab to `satrine://welcome/`, `satrine://torrents/` and `satine://search/?q=logo` and checks each page's logo image, loaded state, filter table values and computed filter. On the Satine page it also checks Satrine Light, the saved theme again and the yellow high-contrast colors, then turns high contrast off. The step count stays 41.

Results on this build:
- `npm run test:unit`: 124 of 124 passed.
- `npm run test:e2e` (development app, final source after the audit fixes): ALL 41 E2E CHECKS PASSED; the theme step passed (3757 ms). Two earlier dev attempts stopped on unrelated external AI failures (a translation answer that stayed "Translate This Page", then a Satine AI rate-limit reply); the next run passed 41 of 41.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED; the theme step passed (3450 ms).
- Packaged suites on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Welcome launch paths 4 of 4 steps, Satine search engine 9 of 9 steps, Advanced Mode 21 of 21 steps, New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`).
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check: 1,688 files, 0 content failures. Inside the asar, `app/renderer.js` has `logoFilterFor`, `function paintLogoTint(palette)` and `const tint = logoFilterFor(palette, highContrast);`; `lib/theme-color.js` has `function logoFilterFor(palette, highContrast)`; `main.js` has `logoFilter: logoFilterFor(palette, false)` and `logoFilterContrast: logoFilterFor(palette, true)`; `app/tab-preload.js` has `applyLogoTint` and no `applyNewTabLogo` or `--logo-` variable writes; `app/index.html`, `app/newtab.html`, `app/welcome.html`, `app/torrents.html`, `lib/satine.js` and `app/styles.css` contain the tint filter markup and rules; `test/` is not packed and the packed `package.json` has no scripts.
- Installer check: 30 PASS, 0 FAIL (`INSTALL_CHECK_FAILS=0`). Installed to a fresh temporary folder: installer and installed `app.asar` hashes matched, version info, shortcuts and uninstall entry checked, launch with log check and clean close, then silent uninstall with folder, shortcuts and registry entry removed (section 4).
- Standalone smoke test: passed (`npm run test:standalone`, exit code 0).
- Clean zip rebuilt and verified with `python scripts/make-clean-zip.py` (section 3).

Audit: one audit pass found that the rebuild and docs were pending, that the high-contrast logo rule had two owners, that the Satine generator repeated the default table by hand, that the `app/newtab.html` comment was stale and that the Welcome/Torrents/Satine light and high-contrast branches were not exercised in the app. Fixed before the rebuild: the shared `logoFilterFor` helper in `lib/theme-color.js` is used by `main.js` and `app/renderer.js`; the generated Satine page builds its default table from `lib/theme-color.js`; the New Tab comment was updated; and the E2E theme step now also checks Satrine Light and high contrast on the open Satine page. Then the app was rebuilt and validated as above.

## 1j. New brand line on Welcome and New Tab (December 22, 2026)

The old supporting copy ("A cleaner, calmer browser with privacy tools that are easy to use." and "Just open Satrine and enjoy a better way to browse.") and the old "Meet Satrine." tagline are replaced by the single brand line **Meet Satrine! it's Your internet, your way.** (capital "Y" and lowercase "it's" as given).

What changed:
- `app/newtab.html`: the `.tag-copy` paragraph under the slogan now reads exactly `Meet Satrine! it's Your internet, your way.`
- `app/welcome.html`: the hero now shows one `.tagline` paragraph with the new line instead of the old tagline and two `.lede` lines (the now-unused `.lede` and `.lede-close` CSS rules were removed); the closing `.closing-lead` under "A Better Way to Browse." also shows the new line.
- `welcome.html` (static entry stub): the tagline paragraph shows the new line and the two old paragraphs are gone.
- `README.md`: the top blockquote and the brand-copy paragraph name the new line; E2E item 1 describes the updated check.
- `docs/RELEASE_NOTES.md`: a top highlight bullet describes the new brand line.
- `test/e2e.mjs`: the first-launch step uses one `BRAND_LINE` constant, checks the new line on the Welcome page and static entry, checks the exact New Tab `.tag-copy` text, and asserts that the old supporting copy, old closing copy and old "Meet Satrine." tagline are gone from the Welcome page, New Tab (exact copy) and static entry.

Unchanged: the slogan "A Better Way to Browse." and **Meet Satrine!** in the rest of the app; the Settings About box, first-run card, `package.json` description and `docs/MOCK_RUN_README.txt` never had the old supporting copy and keep their current wording.

Results on this build:
- `npm run test:unit`: 124 of 124 passed.
- `npm run test:e2e` (development app, final source after the audit fixes): ALL 41 E2E CHECKS PASSED; the Welcome step passed (3116 ms) with the new copy checks and updated static-stub assertions.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED; the Welcome step passed (2432 ms) with the new copy checks and the updated static-stub assertions.
- Packaged suites on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Welcome launch paths 4 of 4 steps, Satine search engine 9 of 9 steps, Advanced Mode 21 of 21 steps, New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`).
- Visual check of the packaged build with `webContents.capturePage()` screenshots (viewed before cleanup): the Welcome hero shows "A Better Way to Browse." with the single blue line "Meet Satrine! it's Your internet, your way." directly above the buttons, with clean spacing after the old lede lines were removed; the Welcome closing box shows the same line under its heading with the note and keys below; the New Tab top shows the logo, "Satrine", "A Better Way to Browse." and the new line under it above the search box. The first-run setup card was dismissed before the captures.
- `npm run dist && npm run portable && npm run standalone`: exit code 0. `app.asar` content check: 1,688 files, 0 copy failures; inside the asar `app/newtab.html` has `<p class="tag-copy">Meet Satrine! it's Your internet, your way.</p>`, `app/welcome.html` has the new line twice (hero and closing) with no old copy and no `.lede` CSS, the title-bar and built-in page logo tint is still packed, `test/` is not packed and the packed `package.json` has no scripts.
- Installer check: 30 PASS, 0 FAIL (`INSTALL_CHECK_FAILS=0`). Installed to a fresh temporary folder: installer and installed `app.asar` hashes matched, version info, shortcuts and uninstall entry checked, launch with log check and clean close, then silent uninstall with folder, shortcuts and registry entry removed (section 4).
- Standalone smoke test: passed (`npm run test:standalone`, exit code 0).
- Clean zip rebuilt and verified with `python scripts/make-clean-zip.py` (section 3).

Audit: one audit pass found that the rebuild, docs and release copies were pending, that the static stub did not assert the old closing sentence was gone, that the E2E step repeated the new line three times, and that the shortened Welcome hero had not been viewed. Fixed before the rebuild: the missing static-stub assertions were added, the E2E step uses one `BRAND_LINE` constant, and the Welcome and New Tab pages were captured and viewed from the packaged build. Then the app was rebuilt and validated as above.

## 1k. Installer check in the default per-user folder (December 22, 2026)

The installer check so far installed to a temporary folder (`/D=<temp>\satrine-ic-<id>\app`), so it did not test the folder a normal per-user install uses. A second installer check now covers the default per-user folder. Run it with `npm run test:installer` (`node test/installer-default-check.mjs`).

What the check does:
- Stops with a clear message if a Satrine Browser process is running, if an installed-folder Satrine, Tor or VPN engine is still running, or if port 19050 (Satrine's Tor port) is in use.
- Runs `dist\Install Satrine.exe /S` with no `/D` switch, so the installer picks its default per-user folder, `%LOCALAPPDATA%\Programs\Satrine Browser`.
- Checks the installed files (`Satrine Browser.exe`, `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled `resources\vendor\tor\tor\tor.exe` and `resources\vendor\vpn\usque.exe`), the installed `resources\app.asar` SHA-256 against `dist\win-unpacked\resources\app.asar`, the new brand line in the installed asar on New Tab (exact `.tag-copy` line) and Welcome (twice: hero and closing), and the installed exe version info (ProductName, FileDescription, CompanyName, ProductVersion, FileVersion).
- Reads the real shortcut folders through Windows (`[Environment]::GetFolderPath('Desktop')` and `'Programs'`), so a redirected Desktop is covered. Checks that the Desktop and Start Menu `Satrine Browser.lnk` shortcuts exist and that their target, working folder and icon use the installed `Satrine Browser.exe` in the default folder.
- Checks the uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862` (DisplayName, DisplayVersion, Publisher, UninstallString, QuietUninstallString, DisplayIcon) and the `InstallLocation` value under `HKCU\Software\366049d3-243e-55d5-9e55-261339bf8862`.
- Launches the installed app through the Start Menu shortcut with a temporary `SATRINE_USER_DATA` folder. Checks that the running processes come from the installed `Satrine Browser.exe`, that the app stays running after 11 s with a main window, that `satrine.log` has the startup line and `Satine engine ready: 0 indexed page(s), 0 in queue.` with no error line, and that the Windows Default apps registration and open command point at the installed exe.
- Closes the window through `CloseMainWindow()`, checks that no installed Satrine, Tor or VPN process stayed, and removes the temporary data folder.
- Leaves the new build installed in the default folder for the current user (an older copy in that folder is replaced in place).

Result on the new brand line build (`npm run test:installer`, exit code 0): `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`. Run from a clean state (no prior default-folder install): "Before install: folder does not exist"; the installer exited with code 0 in silent mode and placed the app at `%LOCALAPPDATA%\Programs\Satrine Browser`. Installer SHA-256 `2b3ada3e160247066af5b3ffe64a8aa704a9a7ad5073db3b270dd240b95b52e6`; installed `resources\app.asar` SHA-256 `ea3b0e6f8aaad77466c9de072703e9b8c98bfffb252ca494419f68296efbbea5` (equal to the built asar). Shortcuts were found at `%USERPROFILE%\OneDrive\Desktop\Satrine Browser.lnk` (the redirected Desktop) and `%USERPROFILE%\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Satrine Browser.lnk`; both target the installed exe with working folder `%LOCALAPPDATA%\Programs\Satrine Browser` and icon `...\Satrine Browser.exe,0`. The installed app registered itself for Windows Default apps (open command `"%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe" "%1"`), closed cleanly and left no process. A second run over the existing default-folder copy also passed 38 of 38 (in-place install). A silent uninstall of that copy (`Uninstall Satrine Browser.exe /currentuser /S`) removed the folder, both shortcuts and both registry keys, and `npm run test:installer` run again from that clean state passed 38 of 38 and left the new build installed.

The check script `test/installer-default-check.mjs`, the `test:installer` script and the direct `@electron/asar` devDependency in `package.json` and `package-lock.json` are not packed into the app (`test/`, package.json scripts and devDependencies are excluded), so the build artifacts and their hashes did not change; no rebuild was done.

## 1l. Vault breach check clean-result end-to-end check (December 22, 2026)

The vault breach-check end-to-end step covered the result when a breach is found (section 1h) but not the clean result, so the clean result text and its caveat sentence were untested. The step now checks both results.

What changed:
- `test/e2e.mjs`: in step 30 (now "Vault password form checks, breach check, clipboard clearing and inactivity auto-lock work"), after the breached-result assertions the leaked login ("Local Test Login") is edited through the vault dialog to a clean password (`Local-Login-Pass-2026-New!`). The new password has a different SHA-1 prefix, so the app's prefix cache (`breachCache` in `main.js`) does not return the old breached answer: **Check again** requests the new prefix and the local `/range/` stub gives its normal zero answer. The other five logins keep the clean zero answers saved from the first check, so the second check ends with 0 of 6 found in a breach. The stub itself is unchanged.
- The clean-result assertions check: the header **Breach check finished: 0 of 6 saved passwords found in known data breaches.**; the clean advice sentence exactly (**No saved password was found in the known breach list. A breach check does not prove a password is completely safe.** — the clean result text and its caveat sentence in one exact match); the clean result style (`.breach-box.clean`, absent on the breached result); all six breach rows show **Not found in breach** with no breach count; no breached-password advice text; and no password text in the result.
- The clipboard-copy check in the same step now expects the edited password.
- `README.md`: item 30 and the Satrine Vault additions bullet describe the clean result and its caveat. `docs/TESTING.md` section 1 table, section 3 and this section record the check.
- No app code changed: the clean branch of `renderVaultBreachBox()` from section 1h already existed. Only `test/e2e.mjs` and documentation changed, so the build artifacts and their hashes did not change and no rebuild was done (`test/` is not packed).

Limit: five of the six clean answers come from the app's prefix cache filled by the first check; only the edited login's prefix is requested fresh from the stub. The clean result branch is exercised end to end, but a vault where every password is clean on the first check is not a separate scenario.

Results on the new brand line build:
- `npm run test:e2e` (development app, final test file): ALL 41 E2E CHECKS PASSED, exit code 0; the vault breach step passed (19802 ms) with the clean-result assertions. (One earlier run stopped at the same step before the case fix: the Edit form title is drawn in uppercase ("EDIT LOGIN"), so the case-sensitive wait for "Edit login" timed out; the wait now matches without case.)
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build, final test file): ALL 41 E2E CHECKS PASSED, exit code 0; the vault breach step passed (20099 ms) with the clean-result assertions.
- The other packaged checks and the installer check were not repeated: no app code or build file changed.

## 1m. Password Vault form password check: single-password breach check, weak and reused warnings (December 22, 2026)

The Password Vault only warned about weak and reused passwords after a login was saved (the check box and pills) and only checked saved passwords for known breaches. Now the Add/Edit login form and the Generate button check the password before it is saved, so the user sees a warning first. A warning never blocks saving.

What changed:
- `lib/vault-tools.js`: new `reuseInfo(entries, password, excludeId)` helper. It returns `{ reused, others }`. The edited login itself is skipped (`excludeId`), so editing a login does not count its own saved password as reuse.
- `main.js`: new `vaultCheckPassword(password)` and `vault:checkPassword` handler, with the shared `breachRangeFetcher()` moved out of `vaultBreachCheck()`. It makes the same Pwned Passwords range request with k-anonymity (only the first 5 characters of a SHA-1 hash leave the computer), uses the same `breachCache` prefix cache and the same 20 s timeout, requires the unlocked vault, accepts 1 to 1,000 characters and saves nothing.
- `preload.js`: `vaultCheckPassword(password)` on the narrow bridge (`vault:checkPassword`).
- `app/renderer.js`: the Add/Edit login form has a `#pw-check` box above the Save button (`role="status"`, `aria-live="polite"`). When the password changes, or when the form is drawn with a prefilled Edit password, it shows at once:
  - weak: **Weak password (Weak). It is shorter than 12 characters. It is a common password that attackers try first.** (label and reasons from `VT.passwordStrength`), or **Password strength: Strong.** with "Satrine found no weak-password signs.";
  - reused: **Reused password. 2 other saved logins use this same password.** or "Another saved login uses this same password." (from `VT.reuseInfo`), or **Not reused. No other saved login uses this password.**;
  - breach (600 ms after typing stops; at once after **Generate**): "Checking this password for known data breaches...", then **Found in known data breaches (N times). Choose a different password for this website.** with the caveat sentence, or **Not found in the known breach list.** with the caveat sentence, or "Could not check this password for known data breaches." with the error text. Every answer shows the `BREACH_CHECK_CAVEAT` sentence and a note that only the first 5 characters of a one-way SHA-1 hash leave the computer and that the login can still be saved.
  - A sequence counter and the current field value discard stale answers. Clearing the password clears the box. A redraw of the dialog only redraws the box for a check that is already waiting, running or answered for the same password, so a redraw does not drop the answer or send the range request a second time. Clearing the add-login draft (Edit, Cancel, a successful save, Lock, closing the dialog and auto-lock all call `resetVaultDraft()`) also resets the check.
- `app/styles.css`: `.pw-check`, `.pw-check-line` (ok, weak, muted), `.pw-check-note`, plus light-theme and high-contrast rules.
- `test/unit.test.mjs`: `reuseInfo` checks (add and edit cases, empty password, null list) and `passwordStrength` checks for `password123` and `Local-Login-Pass-2026-New!`.
- `test/e2e.mjs`: step 30 is now "Vault password form checks, breach check, clipboard clearing and inactivity auto-lock work" and adds these checks after the vault unlocks with six saved logins:
  - Add login form, `password123`: **Weak password (Weak)** with both reasons, **Reused password. 2 other saved logins use this same password.**, the clean breach result with the caveat sentence, the privacy note, no password text, and the six saved logins stay unchanged.
  - Add login form, `Local-Login-Pass-2026!`: **Found in known data breaches (7 times). Choose a different password for this website. A breach check does not prove a password is completely safe.**, strong (not weak), also flagged as **Reused password. Another saved login uses this same password.** because "Local Test Login" already has that password, and no password text.
  - Add login form, `Error-Test-Pass-2026!` (the stub answers its `BA7C7` prefix with HTTP 500): **Could not check this password for known data breaches. The breach check could not finish. Check your connection and try again.**, and the weak (**Password strength: Strong.**) and reused (**Not reused.**) checks still show; no password text.
  - **Generate**: a long random password, then **Password strength: Strong.**, **Not reused.** and **Not found in the known breach list.** with the caveat sentence, no weak or reused lines and no generated password text. Clearing the field clears the box.
  - Edit login form ("Gmail", saved `password123`): the prefilled saved password shows **Weak password (Weak)** with the reasons and **Reused password. Another saved login uses this same password.** (Shop also uses `password123`), no password text; **Cancel** returns to an empty Add login form with an empty check and an empty password field.
  - Edit login form ("Local Test Login"): the prefilled saved password is checked at once and shows **Found in known data breaches (7 times).**; after typing `Local-Login-Pass-2026-New!` the form shows **Password strength: Strong.**, **Not reused.**, **Not found in the known breach list.** with the caveat sentence, no weak or reused line and no password text, before **Update login** is clicked.
  - Later E2E additions (1.5.0 suite, 47 checks): **Generate** in the Edit login form fills a long password and checks it at once (**Password strength: Strong.**, **Not reused.**, **Not found in the known breach list.** with the caveat sentence, no weak or reused lines, no generated password text, and **Cancel** still clears the form); **Update login** saves the Gmail login while its weak and reused warnings show (**Saved login updated.**, still six saved logins, and the saved row still shows its warning pill), so a warning never blocks saving.
- `README.md`: Password Vault row in the feature table, the Satrine Vault additions bullet and item 30 describe the form check. `docs/RELEASE_NOTES.md` and this document record it.

Limits: the single-password breach check shares the prefix cache with the bulk check (`breachCache` in `main.js`), so a 5-character prefix already requested in this app session is answered from memory. The error line is tested with the local stub answering one test prefix with HTTP 500, not with a real network failure. No request is sent until 600 ms after the last typed change. The check box has light-theme, high-contrast and dark CSS rules but was not photographed in every theme.

Results on this build:
- `npm run test:unit`: 124 of 124 tests pass, exit code 0 (includes the new `reuseInfo` and strength checks).
- `npm run test:e2e` (development app): ALL 41 E2E CHECKS PASSED, exit code 0; the vault step passed (22782 ms) with the new form check assertions.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED, exit code 0; the vault step passed (22830 ms). One packaged run on this build stopped at step 6 with an example.com page-load timeout through Tor; the retry passed all 41 checks.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; the new build stays installed in the default per-user folder.
- `npm run test:standalone`: STANDALONE SMOKE TEST PASSED.
- Packaged build extra suites (with `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): Remember Me 3 of 3 steps, Welcome 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps and the New Tab overflow check (`NEWTAB_OVERFLOW_FAILS=0`), all exit code 0.

## 1n. Welcome page Bring your data import step (December 22, 2026)

New users saw the Welcome page first, but the browser importer was only in the Bookmarks menu. The Welcome page now starts with a **Bring your data** step that imports bookmarks and history from other browsers on this computer, with saved passwords behind a clear consent box.

What changed:
- `main.js`: the bodies of the `browsers:scan` and `bookmarks:import` handlers moved into `scanBrowserProfiles()` and `importBrowserProfiles({ sourceIds, includeSettings, includePasswords })`, so the menu importer and the Welcome step share one read-only scan and import path. New handlers `welcome:importScan` and `welcome:importRun` accept calls only from the Welcome tab (`welcomeTabForSender`). `welcome:importRun` never imports profile settings and imports saved passwords only when the page sends both `includePasswords: true` and `consent: true`.
- `app/tab-preload.js`: the narrow `window.satrineWelcome` bridge (Welcome page only) gains `importScan()` and `importRun({ sourceIds, includePasswords, consent })`.
- `app/welcome.html`: new `#bring` section after the hero ("Step 1 · Bring your data", title "Bring your bookmarks and history"), added to the page links. The card (`#welcome-import`) has a status line, the profile list, the consent checkbox `#welcome-import-passwords` labelled **Also import saved passwords.** ("Tick this box to give Satrine consent to read the saved passwords stored by the selected browsers on this computer and add them to your Password Vault. They are encrypted on this computer and never sent to Satrine or anyone else. Leave this box empty to import only bookmarks and history."), the buttons **Import bookmarks and history** and **Scan again**, a result line and a note. The closing copy now points to this step. New `.bring-*` styles plus a narrow-width rule; colors use the page theme variables (dark and `html.theme-light`).
- `app/welcome.js`: when the page opens it scans for profiles, lists each with the browser name, profile name and counts ("2 bookmarks · 2 history · 1 saved password"), selects every readable profile, and labels the button **Import bookmarks and history from N profiles**. The list is built with DOM nodes and `textContent`. With the consent box empty the request sends `includePasswords: false, consent: false`. Ticking the box changes the label to **Import bookmarks, history and saved passwords from N profiles** and sends `includePasswords: true, consent: true`. The result line reports bookmarks, history, duplicates removed and profiles, and, only when the box was ticked, saved passwords added, already in the vault, or not readable (each shown on its own). Every scan, including **Scan again** after a failure, shows "Checking this computer for other browsers..." and locks the controls. A rescan keeps the user's ticks for profiles that are still found, selects new profiles, keeps the consent choice the user made, and clears the old result line. In a static preview outside Satrine the step is disabled with a note.
- `test/welcome-e2e.mjs`: now 5 steps. New step 3 writes five fixture profiles under `SATRINE_SCAN_LOCALAPPDATA` / `SATRINE_SCAN_APPDATA`: Chrome (2 bookmarks, 2 history entries and one saved password: `welcome-user`, `Welcome-Imported-Pass-2026!` for `welcome-login.example`), Microsoft Edge under `Microsoft\Edge\User Data` (2 bookmarks, 2 history entries and one saved password: `edge-user`, `Welcome-Edge-Pass-2026!` for `edge-login.example`), both encrypted the way Chromium browsers do on Windows (AES-256-GCM with a key wrapped by Windows DPAPI for the current user), Firefox (`welcome.default-release`: 2 bookmarks, 2 history entries and one saved password in `key4.db` + `logins.json`: `firefox-user`, `Welcome-Firefox-Pass-2026!` for `welcome-firefox-login.example`), Opera in the Roaming `Opera Software\Opera Stable` folder (2 bookmarks and 2 history entries) and Chromium with only a `Preferences` file (settings only). No vault lock exists when the step starts, as on a real first run; the test reads `passwords.json` on disk for the encrypted entries and sets the Password Vault lock up only after the consent import. Then checks (widened to five fixture profiles, a Firefox saved password and the no-lock order on December 23, 2026):
  - the Welcome page lists five profiles: Chrome (`Welcome Chrome`, 2 bookmarks · 2 history · 1 saved password), Edge (`Welcome Edge`, 2 bookmarks · 2 history · 1 saved password), Firefox (`welcome-default`, 2 bookmarks · 2 history · 1 saved password), Opera (`Default`, 2 bookmarks · 2 history) and a settings-only Chromium profile (`Default`, **Empty**, not ticked, box disabled, no settings count). The four usable profiles are ticked; the consent box is empty by default and shows the consent text; the button reads **Import bookmarks and history from 4 profiles**;
  - the first click (consent box empty) reports **Imported 8 bookmarks and 8 history entries from 4 profiles.**, does not mention passwords, adds the 8 bookmarks (with the `Google Chrome / Bookmarks Bar / Reading` and `Microsoft Edge / Bookmarks Bar / Favorites` folders) and 8 history entries to the browser state, changes none of the settings (homepage, bookmarks bar, ask where to save, download folder), and `passwords.json` holds no entries;
  - ticking the consent box changes the button to **Import bookmarks, history and saved passwords from 4 profiles**; the second click reports **Imported 0 bookmarks · 8 duplicate bookmarks removed from 4 profiles · 3 saved passwords added to your Password Vault.**, adds no duplicate bookmarks, and `passwords.json` holds three entries encrypted with Windows secure storage with no plain-text password in the file; the vault lock is then set up, and the unlocked vault holds exactly three entries: `welcome-login.example` (`welcome-user`, `Welcome-Imported-Pass-2026!`), `edge-login.example` (`edge-user`, `Welcome-Edge-Pass-2026!`) and `welcome-firefox-login.example` (`firefox-user`, `Welcome-Firefox-Pass-2026!` from Firefox `logins.json` + `key4.db`);
  - a repeat import with the consent box still ticked reports **Imported 0 bookmarks · 8 duplicate bookmarks removed from 4 profiles · 3 saved passwords were already in your Password Vault.** and adds no second vault entry;
  - unticking Firefox changes the button to **Import bookmarks, history and saved passwords from 3 profiles**; **Scan again** keeps Chrome, Edge and Opera ticked, Firefox unticked and the consent choice, clears the old result and lists all four profiles again; ticking Firefox again restores **Import bookmarks, history and saved passwords from 4 profiles**;
  - with the fixture folders moved away, **Scan again** shows **No other browser profiles were found on this computer. Open another browser at least once to create its profile, or import later in Bookmarks → Import bookmarks.**, hides the list, disables the import button and hides the old result; after the folders return, **Scan again** lists all four profiles again, all ticked.
- `README.md` (feature table, Welcome page section, Import bookmarks section, file list and test list), `docs/RELEASE_NOTES.md` and this document record the step.

Limits: the scan reads the fixture folders through `SATRINE_SCAN_LOCALAPPDATA` and `SATRINE_SCAN_APPDATA`; no real installed browser profile was imported in this test. The scan counts saved-password rows in the other browsers' profile files before consent (as the scan in **Bookmarks → Import bookmarks** does); no saved password is decrypted or imported until the consent box is ticked. The import failure line ("Could not import browser data.") and unreadable-profile rows are not exercised by the E2E. The test sets up a vault lock on its own test profile and unlocks it only to read the list. The new card has dark and light theme rules and inherits the high-contrast page style, but it was not photographed. The Welcome step does not import profile settings (use **Bookmarks → Import bookmarks** for that).

Results on the December 22, 2026 build:
- `npm run test:unit`: 124 of 124 tests pass, exit code 0.
- `npm run test:welcome` (development app): 5 of 5 steps passed, exit code 0; the new import step passed (1757 ms), no renderer console errors.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:welcome` (packaged build): 5 of 5 steps passed, exit code 0; the new import step passed (2070 ms), no renderer console errors.
- `npm run test:e2e` (development app): ALL 41 E2E CHECKS PASSED, exit code 0 (Welcome page first-launch step 2759 ms, Browser profile import step 374 ms, vault form step 23459 ms).
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED, exit code 0 (Welcome page first-launch step 2706 ms, Browser profile import step 261 ms). One packaged run on this build stopped at the "Satrine Companion: Read This Page to Me, Translate This Page, Learn As You Browse and Family & Friends work" step because the translation through the free AI service did not finish; the retry passed all 41 checks.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; the installed `app.asar` SHA-256 matches this build (`45e20365…02d99e13`).
- `npm run test:standalone`: STANDALONE SMOKE TEST PASSED.
- Packaged build extra suites (with `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps (all exit code 0) and the New Tab overflow check (`NEWTAB_OVERFLOW_FAILS=0`, exit code 0).

### Follow-up (December 23, 2026): settings-only profile, import report count, Firefox saved password and import before the vault lock

An audit pass on the December 23 check (four browser fixtures, import before the vault lock) named a behavior gap: the Welcome step never imports profile settings (`welcome:importRun` passes `includeSettings: false`), but `app/welcome.js` still counted `settings` in `hasData()` and `countsText()`. A profile with only a `Preferences` file was listed with a settings count, ticked, counted in "from N profiles", and the import then reported 0 items. The same pass noted that `importBrowserProfiles()` returned `profiles: ids.length` (requested ids) instead of the profiles that were found and imported, and that Firefox saved passwords were only unit-tested, not exercised on the Welcome path.

What changed:
- `app/welcome.js`: `hasData()` and `countsText()` now count bookmarks, history and saved passwords only (not settings). A settings-only profile is listed with **Empty**, is not ticked and its checkbox is disabled.
- `main.js`: `importBrowserProfiles()` returns `profiles: profileSources.length` (the scanned profiles that were collected, including after the rescan fallback), not `ids.length`.
- `test/welcome-e2e.mjs`: step 3 now writes five fixture profiles: Chrome, Edge (both with a Windows DPAPI-encrypted saved password), Firefox (with a saved password in `key4.db` + `logins.json`), Opera and a settings-only Chromium profile (`Preferences` only). It checks: the five rows and their counts; the settings-only Chromium row shows **Empty**, is unticked and disabled and shows no settings count; the first import (consent box empty) imports 8 bookmarks and 8 history entries from 4 profiles, leaves homepage, bookmarks bar, ask-where-to-save and download folder unchanged, and writes no `passwords.json` entries; the consent import reports 3 saved passwords, writes 3 Windows-encrypted entries to `passwords.json` with no plain-text password, and sets the Password Vault lock up afterwards; unlocking shows the Chrome, Edge and Firefox logins with their user names and decrypted passwords; a repeat import skips the 3 saved passwords; unticking and re-ticking Firefox, Scan again and the empty-scan restore keep the settings-only profile unticked and disabled.
- `README.md`, `docs/RELEASE_NOTES.md` and this section record the follow-up. No other product file changed.

Results on the final 1.5.0 build after this follow-up:
- `npm run test:unit`: 135 of 135 tests pass, exit code 0.
- `npm run test:welcome` (development app): 5 of 5 steps passed, exit code 0; the import step passed in 2334 ms, no renderer console errors.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:welcome` (packaged build): 5 of 5 steps passed, exit code 0; the import step passed in 2307 ms, no renderer console errors.
- `npm run test:e2e` (development app): ALL 47 E2E CHECKS PASSED, exit code 0 (Welcome page first-launch step 2362 ms, Browser profile import step 305 ms, Torrent step 17748 ms, vault saves step 6936 ms, vault form step 33515 ms, backup step 2531 ms).
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 47 E2E CHECKS PASSED, exit code 0 on the first attempt (Welcome page first-launch step 2959 ms, Browser profile import step 325 ms, Torrent step 20273 ms, vault saves step 6550 ms, vault form step 34567 ms, backup step 2454 ms).
- Packaged extra suites (`SATRINE_E2E_EXE` set): Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10, New Tab overflow passed (`NEWTAB_OVERFLOW_FAILS=0`); Welcome suite 5/5 above; standalone smoke `STANDALONE SMOKE TEST PASSED`.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; the installed `app.asar` SHA-256 `180ff3d5…` equals the build asar.

## 1o. Password Vault one-time code (TOTP) storage and autofill (December 22, 2026)

Saved logins in the Password Vault could keep only a password, so a website that asks for a 6-digit authenticator code after the password still had to be typed by hand. A saved login can now keep a one-time code (TOTP) key too. Satrine makes the code the same way it makes the codes for the vault's own 2FA lock (`generateTotp` in `lib/vault-lock.js`: SHA-1, 6 digits, 30 seconds).

What changed:
- `lib/vault-lock.js`: new `normalizeTotpSecret(input)` accepts a Base32 setup key (spaces, dashes and lower-case letters are accepted) or an `otpauth://totp/...` link and returns a clean Base32 key; it refuses empty, short (under 10 bytes), long (over 64 bytes) or non-Base32 keys, HOTP links, links without a secret, other digits (not 6), other periods (not 30), other hash algorithms (not SHA1) and Steam Guard (`encoder=steam`) links. New `totpCodeState(secret, timeMs)` returns `{ code, secondsRemaining, period }`.
- `lib/passwords.js`: each entry has an optional `totpSecret` record encrypted with Electron `safeStorage` (DPAPI) like the password. `save({ ..., totp })` validates and encrypts a new key; a missing `totp` keeps the saved key (so a password change or a website "Update saved password" keeps it), an empty value removes it. `list()` returns `totp: Boolean(...)` (true only when the key decrypts) and never the key. New `totpSecretFor(id)` decrypts the key for the main process only.
- `main.js`: `vault:save` passes `totp`; new `vault:totpCode` handler returns the current code for a login only while the vault is unlocked. It deliberately does not count as vault activity, so the 1-second code refresh in the open vault window cannot stop inactivity auto-lock. `passwords:forPage` and `passwords:fillActive` add the current code (`vaultTotpForEntry`) to the credentials they send for the matching host under the same rules as passwords (normal tabs only, https or loopback only, no flagged domain, no safety warning, `passwordManagement` on). The export warning now says that one-time codes are not included in the export.
- `preload.js`: `vaultTotpCode(id)`.
- `app/tab-preload.js`: autofill finds a one-time code field only among visible text-entry inputs (`text`, `tel`, `number`, `email`, `search`): an `autocomplete="one-time-code"` field, or a field whose name, id, placeholder, aria-label or autocomplete mentions one-time code, OTP, TOTP, 2FA, MFA, authenticator, verification code or auth code. Card security code fields and checkboxes are never treated as one-time code fields. The code goes into the password's own form first, otherwise into the only code field on the page, and only into an empty field. The saved-login chooser, the Forgotten Password Assistant fill, a second sign-in step that asks only for a code, and a page that already filled the password (only when the user name matches the one saved login with a code key) all fill the current code.
- `app/renderer.js` and `app/styles.css`: the Add/Edit login form has a **One-time code key (optional)** password field (empty and hidden when editing; placeholder says that an empty field keeps the current key). When the edited login has a code, a note says **One-time code on** with a **Remove the one-time code from this login** checkbox. The tick is kept in `vaultTotpRemove` across dialog redraws (an async Windows Hello status check that finishes while the form is open redrew the form and cleared the tick; the E2E check caught this and the tick now survives the redraw). Each login row with a code shows a **One-time code** pill, the current 6-digit code, **New code in N s** and **Copy code**; the code is copied through the sensitive clipboard helper that clears it automatically. A 1-second timer refreshes the shown digits while the unlocked vault window is open without rebuilding the dialog.
- `test/unit.test.mjs`: new assertions for `normalizeTotpSecret` (Base32 with spaces, `otpauth://` link, every refused form), `totpCodeState` (RFC 6238 vector time and step boundary) and the PasswordStore TOTP path (encrypted at rest, never returned by `save` or `list`, kept on password update, removed by an empty value, invalid key refused); the form-draft source check now includes the one-time code key field, the remove tick state and the stricter code field detector.
- `test/e2e.mjs`: `/login-otp` local page (email, password, `autocomplete="one-time-code"` code field and a **Security code** card field), `/login-otp?step=2` code-only second step (no autocomplete hint, only name/label/placeholder) and `/login-otp?prefilled=1` (user name and password already filled). Step 30 (still "Vault password form checks, breach check, clipboard clearing and inactivity auto-lock work") adds these checks after the clipboard-copy check:
  - Edit "Local Test Login": the form has a one-time code key field that is empty and never shows a saved key; `not a valid key!` is refused with the key rules message, adds no login and saves nothing; a valid Base32 key (`JBSWY3DPEHPK3PXP`) is saved.
  - The row shows **One-time code**, the current 6-digit code (equal to `generateTotp(secret)` for the saved key) and **New code in N s**; `passwords.json` contains neither the Base32 key nor an `otpauth://` link, and the stored `totpSecret` uses the `safe` scheme.
  - **Copy code** puts the current code on the clipboard and the clipboard is cleared automatically.
  - After the vault window is closed (locking the vault), opening the normal sign-in page shows the account chooser; Enter fills alice's user name, password and one-time code, and the **Security code** field stays empty.
  - The code-only second step gets the current code automatically with no chooser; the page with a prefilled password and matching user name gets only the code, with no chooser.
  - A private tab on the same sign-in page gets no user name, no password, no code and no chooser.
  - After unlocking again, the code shows again; clearing the code on the open page and using the Forgotten Password Assistant's **Autofill login** for alice fills the current code (`passwords:fillActive`).
  - Editing the site name keeps the saved key; pasting an `otpauth://totp/...` link replaces the key and makes the same code; ticking **Remove the one-time code from this login** and saving removes the code from the row and sets `totpSecret` to `null` on disk (the list still has six logins, so the reset step is unchanged).
  - The inactivity auto-lock check then runs unchanged and passes, which shows that the 1-second code refresh did not keep the unlocked vault alive.

Limits: the local page is served over loopback HTTP; no real website was used. Code refresh after 30 seconds on an already filled page is not waited for in the E2E; the test accepts the current or previous 30-second step for a shown or filled code so a step boundary cannot fail it. TOTP keys are not exported or imported, and the vault lock's own 2FA and the saved-login codes share the generator but not the stored keys.

Defect found by the E2E run and fixed: the first Edit-login run failed at the removal check because the ticked **Remove the one-time code** box was cleared by a dialog redraw from the async `vaultHelloStatus` check before the save click; the choice is now kept in `vaultTotpRemove` and the row/tick survive the redraw. The audit before the final build also led to: restricting the code field detector to text-entry inputs and dropping card security code hints, scoping the field to the password's form, filling the code beside a prefilled password only when the user name matches, refusing `encoder=steam` links, treating an unreadable stored key as no code, and one shared `vaultTotpForEntry` helper in `main.js`.

Results on this build:
- `npm run test:unit`: 124 of 124 tests pass, exit code 0.
- `npm run test:e2e` (development app, final source after the audit fixes): ALL 41 E2E CHECKS PASSED, exit code 0 (vault form step 34847 ms). One intermediate run on the earlier audit-fix draft stopped at the unrelated Satrine Rescue step ("previous session tab is restored" timed out) and the next run passed.

- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED, exit code 0 (vault form step 34502 ms).
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:welcome`: 5 of 5 steps passed, exit code 0; `npm run test:welcome` (development app): 5 of 5 steps passed, exit code 0.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0; installed `app.asar` SHA-256 matches this build (`a52fd730…69358c83f6`).
- `npm run test:standalone`: STANDALONE SMOKE TEST PASSED, exit code 0.
- Packaged build extra suites (with `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps (all exit code 0) and the New Tab overflow check (PASSED, `NEWTAB_OVERFLOW_FAILS=0`).

## 1p. New slogan and tagline (December 22, 2026)

The slogan "A Better Way to Browse." is replaced by **Designed for the Way You Browse.**, and the tagline "Meet Satrine! it's Your internet, your way." is replaced by **Meet Satrine. Your browser. Your way.** Both lines keep the owner's words; the spelling ("Satrine"), the punctuation and the sentence capitalization are corrected, so each phrase is a proper sentence.

What changed:
- `app/welcome.html`: the hero heading (`h1`) and the closing heading (`#start-title`) read `Designed for the Way You Browse.`; the hero `.tagline` and the closing `.closing-lead` read `Meet Satrine. Your browser. Your way.`
- `app/newtab.html`: the `.tag` line reads `Designed for the Way You Browse.` and the `.tag-copy` line reads `Meet Satrine. Your browser. Your way.`
- `welcome.html` (static entry stub): the heading and tagline show the new lines.
- `app/renderer.js`: the first-run setup card brand line and the Settings About box show `Designed for the Way You Browse.` (the About box keeps the version in front: `1.0.0 · Designed for the Way You Browse.`).
- `main.js` and `package.json`: the default-browser registration description and the package description start with `Designed for the Way You Browse.`; the rest of each sentence is unchanged.
- `docs/MOCK_RUN_README.txt`: the clean-zip README line reads `"Designed for the Way You Browse."` (the file details at the bottom of that file are not changed by this build).
- `test/e2e.mjs` (first-launch step): one `SLOGAN` constant and one `BRAND_LINE` constant hold the new lines. The step checks the Welcome heading equals the new slogan, the slogan shows twice on Welcome (hero and closing), the tagline shows on Welcome, the New Tab `.tag` and `.tag-copy` equal the new lines, the static `welcome.html` holds both new lines, the first-run card and the Settings About box show the new slogan, and the old slogan, old tagline and old supporting copy are gone from the Welcome page, the static entry, the New Tab page and the Settings About box.
- `test/welcome-e2e.mjs`: the first normal launch checks the real Welcome heading equals `Designed for the Way You Browse.` and the hero tagline equals `Meet Satrine. Your browser. Your way.`; this runs against both the development app and, with `SATRINE_E2E_EXE`, the packaged build.
- `test/installer-default-check.mjs`: the `BRAND_LINE` constant holds the new tagline and a `SLOGAN` constant holds the new slogan; the installed `app.asar` check now requires the new slogan and tagline on New Tab, the new slogan twice plus the new tagline twice on Welcome, and the old slogan and old tagline absent from both files. The check count stays at 38.
- `README.md` and `docs/RELEASE_NOTES.md`: the slogan and tagline lines, the brand wording and the test description are updated; the release notes header and a new first highlight bullet record the change.

Spelling check (exact text in the app and tests): `Designed for the Way You Browse.` and `Meet Satrine. Your browser. Your way.` No other product name changed: `Satine` (the search engine), `SATRINE` (the logo wordmark) and `Satrine Browser` stay as before.

Results on this build:
- `npm run test:unit`: 124 of 124 tests pass, exit code 0.
- `npm run test:e2e` (development app, final source and final test file): ALL 41 E2E CHECKS PASSED, exit code 0 (Welcome page first-launch step 2855 ms, including the new slogan and tagline checks on Welcome, New Tab, static entry, first-run card and Settings About box, and the old wording absent).
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 41 E2E CHECKS PASSED, exit code 0 (Welcome page step 2744 ms; vault form step 35331 ms). The first packaged run stopped at the known Companion "Translate This Page" free-AI step. The next run stopped at the existing "My Notes, Website Reminders and Permission Guardian" step: the test typed `Check the account page` before the reminders list finished loading and the load's redraw replaced the field (the screenshot showed the empty box with "Type what you want to remember."). The test now waits for "Loading your notes..." and "Loading your reminders..." to clear before it types (test-only change, no app code), and the next run passed all 41 checks.
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:welcome`: 5 of 5 steps passed, exit code 0 (the first normal launch now checks the Welcome heading `Designed for the Way You Browse.` and the hero tagline `Meet Satrine. Your browser. Your way.`); `npm run test:welcome` (development app): 5 of 5 steps passed, exit code 0.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0; the installed `app.asar` SHA-256 matches this build (`687856d7…0d057d98d`) and holds the new slogan and tagline with the old ones absent.
- `npm run test:standalone`: STANDALONE SMOKE TEST PASSED, exit code 0.
- Packaged build extra suites (with `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps (all exit code 0) and the New Tab overflow check (PASSED, `NEWTAB_OVERFLOW_FAILS=0`).
- Builds: `npm run dist`, `npm run portable`, `npm run standalone` and `python scripts/make-clean-zip.py` all exit code 0; hashes in section 3. The clean zip holds one `Install Satrine.exe` (SHA-256 `2b1ef5f9…ba02c6856`) and one CRLF `README.txt` (2,176 bytes, 55 CRLF pairs, no bare LF; the slogan line reads `"Designed for the Way You Browse."`).

## 1q. Axe-core accessibility checks and screen-reader checks (December 22, 2026)

What changed:
- `package.json` and `package-lock.json`: `axe-core` 4.14.1 is a new devDependency. It is not packed: the built `app.asar` has no `axe-core` files.
- `app/index.html`: `#modal-root` is a plain hidden container (it no longer has `role="dialog"`, `aria-modal` or `aria-label`); `#toolbar` is `role="navigation" aria-label="Main toolbar"`; `#bookmarks-bar` is `role="navigation"`; `#tabs` is `role="group" aria-label="Open tabs"`; the Tor button starts as `aria-label="Tor shield: Tor"` with its dot marked `aria-hidden`.
- `app/renderer.js`: `renderModalContent()` gives the `.modal-card` `role="dialog"` and `aria-modal="true"` and names it with `aria-labelledby` pointing at the visible `.modal-head h2` (id `modal-title`) and describes it with `aria-describedby` pointing at the visible `.modal-head p` (id `modal-subtitle`); a card without a heading keeps its own `aria-label` or gets the modal type words. The safety warning keeps its own `role="alertdialog"`. The Tor button label now includes the visible state (`Tor shield: Tor On`, `Tor shield: Tor 45%`, `Tor shield: Tor Off`, `Tor shield: Tor Error`). Settings switch rows (`toggleRow`) use a real `<label for="setting-…">` for the visible title and `aria-describedby` for the help text. Each tab is a `button.tab-main` (`aria-current="true"` on the active tab) with the **Close tab** button beside it, inside the labelled group; the tab favicon letter and icons are `aria-hidden`.
- `app/newtab.html`: the Appearance / Themes button no longer has a different `aria-label`; its name is its visible text "Appearance / Themes".
- `app/advanced-r1.js`, `app/advanced.js`, `app/advanced.css`: each Advanced Control Center tool card holds two sibling buttons (`.adv-tool-main` named by its visible title, description and status, and `.adv-fav` with `aria-label="Pin …"`/`"Unpin …"` and an `aria-hidden` star glyph) instead of a `role="button"` card wrapping the pin button; the Advanced tools bar is `role="group" aria-label="Advanced tools"` with `aria-current="true"` on the active tool.
- `app/styles.css`: `.tab-main` button reset and focus ring, pointer cursor on the switch title labels, and card button styles in `app/advanced.css`.
- `test/e2e.mjs`: new step 2, **Welcome, New Tab, Settings, Help and Advanced Control Center pass axe-core accessibility checks** (the suite now has 42 checks). It evaluates `axe-core` (`require('axe-core').source`, because the pages' CSP blocks injected script tags) in the New Tab page, the Welcome page and the main window with Settings, Help & Support and the Advanced Control Center open, and fails on any violation with the rule ids and target nodes. It also checks the dialog names, descriptions and focus, the High contrast switch label, the Tor button name and the tab strip markup, and switches back to Standard Mode after the Advanced Control Center check.
- `README.md` and `docs/RELEASE_NOTES.md`: the test counts, the accessibility paragraph and the release highlights record the checks and fixes.

Axe results: before the fixes, axe 4.14.1 on the main window with Settings or Help open reported `aria-dialog-name` (serious, 1: the unnamed `.modal-card` inside the second `role="dialog"` root), `label-content-name-mismatch` (serious, 1: `#tor-button`), `label` (critical, 20: the Settings switches), `nested-interactive` (serious, 2: the `.tab` element with the close button inside) and `region` (moderate, 2: `#address-input`, `#bookmarks-bar`); on New Tab it reported `label-content-name-mismatch` (serious, 1: `#newtab-themes-button`). The Advanced Control Center reported `nested-interactive` (15 tool cards), `label-content-name-mismatch` (12 cards) and `aria-required-children` (`.adv-tabs`). After the fixes: 0 violations on Welcome, New Tab, Settings, Help & Support, the first-run card, the Advanced Control Center and the Tabs tool page.

Screen-reader checks (main dialogs):
- Windows UI Automation tree dumps (PowerShell `UIAutomationClient`, with the app started with `--force-renderer-accessibility`): on New Tab the tree shows the group "Open tabs" with the buttons "New Tab" and "Close tab", the navigation landmark "Main toolbar" with "Tor shield: Tor 67%" and the other named buttons, the navigation landmark "Bookmarks bar", and the New Tab document ("Designed for the Way You Browse.", "Meet Satrine. Your browser. Your way.", the "Search Satine" edit). Every checked dialog is one `ControlType.Window` element named by its visible title, holds its visible title and subtitle text and named controls, and the focused element on opening is the dialog or its search box: "Welcome to Satrine" (first-run card, focused), "Settings" (focused; switches read as `CheckBox "High contrast colors"`, `"Reduce motion"`, `"Readable font"` and so on; search edit "Search settings"; category toggle buttons), "Help & Support" (focused; help cards named by title and description), "Password Vault" (focused), "History" (dialog; focus in edit "Search history"), "Bookmarks" (dialog; focus in edit "Search bookmarks"), "Downloads" (focused) and "What Just Happened?" (focused).
- NVDA (portable 2026.3.3 in a temp folder, `--disable-addons --log-level=10`, speech read from the NVDA debug log; the desktop was in use during the runs, so only some short foreground bursts could bring the app to the front): the log shows NVDA speaking "Satrine Browser window ... document ... main landmark ... Welcome to Satrine heading level 2 ... Choose how you want the browser to work for you", the Settings dialog ("dialog", "Settings", "heading level 2 Settings", "Find any option with search or a category", "button Close", "Search settings edit ...", "Settings categories grouping toggle button pressed All settings" and the category toggle buttons), a Settings switch ("Settings dialog Find any option with search or a category | High contrast colors check box not checked Use pure black backgrounds, bright white text and yellow focus rings in the browser window. Web pages keep their own colors."), the Bookmarks dialog ("Bookmarks dialog 0 bookmarks · stored only on this computer | Search bookmarks edit") and Help & Support ("dialog | What just happened? ... button | Help & Support heading level 2 Help & Support | Plain answers and one step at a time."). NVDA speech was not captured for the first-run card, Password Vault, History, Downloads or What Just Happened because the user's own typing kept the foreground window during those bursts; their structure is covered by the UIA dumps above.
- Windows Narrator (started with `Start-Process C:\Windows\System32\Narrator.exe`, stopped with its Insert+Esc exit command): Narrator ran while the Satrine window was in front with the first-run card, Settings and Help & Support focused; the UIA focused element during the run was `Window "Welcome to Satrine"`, `Window "Settings"` and `Window "Help & Support"`. Narrator's spoken audio was not recorded, so its exact spoken words were not checked; the UIA tree it reads is the one dumped above.

Limits: narration audio could not be recorded (no speech capture), so the checks rely on the UIA tree, the focused element and NVDA's own speech log; the NVDA foreground bursts were cut short by the user's activity, so only Settings, Bookmarks and Help & Support have logged NVDA speech; axe-core checks the built-in pages and the main dialogs listed above, not third-party web pages, popups opened by websites or native Windows dialogs. Automated checks do not replace testing with a real screen-reader user.

Results on this build:
- `npm run test:unit`: 124 of 124 tests pass, exit code 0.
- `npm run test:e2e` (development app, final source and final test file): ALL 42 E2E CHECKS PASSED, exit code 0 (axe-core step 5336 ms; vault form step 35964 ms).
- `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e` (packaged build): ALL 42 E2E CHECKS PASSED, exit code 0 (axe-core step 5186 ms; vault form step 35083 ms).
- `npm run test:welcome` (development app): Welcome E2E 5/5 steps passed, exit code 0; packaged build: Welcome E2E 5/5 steps passed, exit code 0.
- `npm run test:installer`: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0; installed `app.asar` SHA-256 `efb23400…d6685b91` matches this build.
- `npm run test:standalone`: STANDALONE SMOKE TEST PASSED, exit code 0.
- Packaged build extra suites (with `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"`): Remember Me 3/3 steps, Satine 9/9 steps, Advanced Mode 21/21 steps, Quick Shortcuts 10/10 steps (all exit code 0) and the New Tab overflow check (PASSED, `NEWTAB_OVERFLOW_FAILS=0`).
- Builds: `npm run dist`, `npm run portable`, `npm run standalone` and `python scripts/make-clean-zip.py` all exit code 0; hashes in section 3. The clean zip holds one `Install Satrine.exe` (SHA-256 `b3d545ba…8bbfdbd1e`) and one CRLF `README.txt` (2,176 bytes, 55 CRLF pairs, no bare LF; the slogan line reads `"Designed for the Way You Browse."`).

## 1r. Update prompt and signed update feed (December 22, 2026)

Satrine 1.1.0 adds an automatic update check and an update bar with an **Update Satrine** button.

- **Automatic check (`main.js`):** `startAutoUpdateChecks()` runs `runAutoUpdateCheck()` 6 s after the window is ready (env `SATRINE_UPDATE_AUTOCHECK_MS`, minimum 500 ms) and then every 6 h (env `SATRINE_UPDATE_AUTOCHECK_INTERVAL_MS`, minimum 60 s). The check reads and verifies the signed manifest only; it never downloads or installs without a click. It is skipped when `SATRINE_DISABLE_AUTO_UPDATE=1`, when **Check for updates automatically** is off (`settings.autoUpdateCheck === false`), when no feed is configured, while an update is being checked, downloaded, installed or is already downloaded, and while an update is already offered for download (or its download failed and can be retried): a periodic check never replaces or drops the update that the bar is offering. A unit source check covers the skip (`runAutoUpdateCheck` has `if (pendingUpdate) return;`). Turning the switch on again runs a check after 1.2 s. The automatic check result is logged (`Automatic update check: Satrine <version> is ready. The update bar offers Update Satrine.` or `... is the newest version.`).
- **Update bar (`#update-banner`):** a `role="region"` named "Satrine update" at the top of the window, above the page. It appears when an update is available, downloading, downloaded or installing, or when a download failed and can be retried. It reads **"Satrine <version> is ready."**, shows the message, the signed release notes ("What is new: ...") and the buttons **Update Satrine** and **Later**. **Update Satrine** downloads the installer, checks its size and SHA-256 against the signed feed, and then starts the install step (`api.updateInstall()`). In the installed app that closes Satrine and opens Satrine Setup; in a development run the install step is refused ("Updates can only be installed from the installed version of Satrine.") and the bar shows that message with **Try install again**. **Later** hides the bar for that version in this session; a newer version shows it again. A download with wrong bytes shows the security-check error and **Try update again**. Progress updates in place (one redraw per percent), and a polite live region announces the bar when it appears. Actions: `update-now` and `dismiss-update-banner`.
- **Setting:** Settings → Updates has a new switch **Check for updates automatically** (`setting-autoUpdateCheck`, saved as `autoUpdateCheck`, on by default; also in the unit-tested setting lists).
- **Public feed:** the default feed is `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json` (`DEFAULT_UPDATE_FEED_URL` in `lib/updater.js`). `SATRINE_UPDATE_FEED` overrides it. The feed is signed with the Satrine update key (`keys/satrine-update-private.pem`; the public key is embedded in `lib/updater.js`).
- **Publishing (`scripts/publish-update.mjs`, `npm run publish:update`):** builds the signed manifest for the version in `package.json`, creates the GitHub release `v<version>` in `breakdown6509/satrine-updates`, uploads `Install-Satrine-<version>.exe` as a release asset, commits `update-manifest.json` to the `main` branch, then fetches the public feed and checks its signature and the download address (HTTP 200, size). It uses `GITHUB_TOKEN` or the GitHub sign-in in Git Credential Manager. Guards: `--version` must equal the `package.json` version, and the script refuses to publish a version that the public feed already offers (or an older one); `--force` publishes the same version again after a rebuild. Both refusals were run against the live feed (wrong version and 1.1.0, which the feed already offers) and stopped before any upload or commit.
- **Published 1.1.0 feed (checked with the embedded key):** feed version 1.1.0, installer `Install-Satrine-1.1.0.exe`, size 139,531,200 bytes, SHA-256 `f4be5a55d87da8d7529619dca3d9357e1474867a2e7a6e87810bfc695bf061ef` (same as `dist/Install Satrine.exe`), download address `https://github.com/breakdown6509/satrine-updates/releases/download/v1.1.0/Install-Satrine-1.1.0.exe` answered HTTP 200 with content length 139,531,200 (`FEED_CHECK_PASSED`). Release page: `https://github.com/breakdown6509/satrine-updates/releases/tag/v1.1.0`.

E2E step 39 ("Settings search, categories and signed updates work") with a signed loopback feed and `SATRINE_UPDATE_AUTOCHECK_MS=1500`:
- before any click: the automatic check finds 9.9.8, Settings shows it, the switch is on, and the bar says "Satrine 9.9.8 is ready." with the signed notes and an **Update Satrine** button;
- **Later** hides the bar; an unsigned feed is refused with no version and no bar; a changed manifest fails the signature check; a signed 9.9.9 shows the bar again;
- **Update Satrine** with wrong bytes (same size) fails the security check, the file is deleted, and the bar shows the error and **Try update again**;
- Settings **Download update** with the signed bytes downloads and verifies (file saved, SHA-256 matches, progress 100%, Install offered);
- the bar then shows the verified update with **Install update**: in the packaged app the E2E checks that state and does not click it (the click closes Satrine and starts Satrine Setup); in the development run the E2E clicks the bar button, the install step is refused with the development-only message, and the bar keeps **Try install again**;
- a feed with the installed version reports up to date and hides the bar; the automatic-check switch saves off and on, and turning it on checks the feed again;
- the axe-core step (step 2) runs with the bar visible at startup; no violations.

Results: `npm run test:e2e` step 39 passed in the development app (`2108 ms`, axe-core step `5545 ms`) and in `dist/win-unpacked/Satrine Browser.exe` (`2016 ms`, axe-core step `4925 ms`); both runs printed `ALL 42 E2E CHECKS PASSED`. `npm run test:unit`: 124 passed, 0 failed. The other E2E suites (Welcome, Remember Me, Satine, Advanced Mode, Quick Shortcuts) set `SATRINE_DISABLE_AUTO_UPDATE=1` so the public feed is not contacted during their runs.

## 1s. Restore to default and original Satrine logo on the default theme (December 23, 2026)

Satrine 1.2.0 adds **Restore to default** and shows the original purple, blue and orange Satrine artwork on the default theme.

Audit pass on the first 1.2.0 build (fixed before the final build): (1) Restore to default now keeps
personal quick items (`quickShortcuts`, `quickLinks`, `familyLinks`, `learnedLessons`) in addition
to the earlier kept keys, and the help text lists them; (2) the restore loop no longer records one
undo entry and one appearance activity row per changed key and no longer saves, messages tabs or
broadcasts per key: `applySettingValue` has a `batch` option and the restore ends with one save,
one theme update and one broadcast; (3) keyboard focus moves to **Yes, restore defaults** when the
confirm appears and returns to **Restore to default** on Cancel and after the restore; (4) E2E step
42 now uploads a theme background image, adds a Quick Link and a Quick Shortcut, and checks the
focus, the removed background file and the kept quick items. The first 1.2.0 build had been
published to the feed; the rebuilt installer replaced it under the same version (1.2.0) with
`--force` and the feed was checked again.

- **Original logo rule (`lib/theme-color.js`):** `logoOriginalFor(themeId, customAccent, highContrast)` returns `true` only when the theme is the default `space` (Satrine Dark), no custom accent color is set (blank and missing accent values count as none) and high contrast is off. `themePayload()` in `main.js` adds `logoOriginal` from this helper.
- **Title bar (`app/renderer.js`, `app/styles.css`):** `paintAccent()` toggles `body.logo-original` from the same rule (a live preview accent counts as a custom accent). The rule `body.logo-original .brand-mark` replaces `url(#satrine-logo-tint)` with the plain drop shadow, so `app/brand/satrine-mark.png` shows its original purple, blue and orange colors, the same as `build/icon.png` (desktop/app icon) and the Satrine AI orb.
- **Built-in pages (`app/tab-preload.js`, `app/newtab.html`, `app/welcome.html`, `app/torrents.html`, `lib/satine.js`):** `applyLogoTint()` toggles `html.logo-original` from `theme.logoOriginal` (high contrast always keeps the yellow tint); the `html.logo-original .logo` (New Tab, Welcome) and `html.logo-original .planet` (Torrents, Satine results) rules switch the tint filter off and keep the drop shadow.
- **Restore to default (`main.js`):** `restoreDefaultSettings()` puts every key in `DEFAULT_SETTINGS` back to its default through `applySettingValue(key, fallback, { record: false, batch: true })`. Kept: `firstRunComplete`, `welcomeSeen`, `voicePermissionGranted`, `extensionPaths`, `trustedSites`, `torEnabled`, `vpnEnabled`, `quickShortcuts`, `quickLinks`, `familyLinks` and `learnedLessons`. The uploaded `theme-background.img` is removed and the three `themeBackground*` settings are cleared. The `batch` option in `applySettingValue` skips the per-key settings save, tab messages, native theme update and broadcast; the restore loop adds no per-key undo entries or appearance activity rows and ends with one `settingsStore.set`, `applyNativeThemeChrome()`, `sendThemeToTabs()`, `applyTextSizeToAllTabs()`, `sendExplainConfigToTabs()` and `broadcast()`. The reply carries the restored settings and theme payload. IPC: `app:restoreDefaults` (trusted sender only; `preload.js` exposes `restoreDefaults()`).
- **Settings UI (`app/renderer.js`):** the Appearance card has a new **Restore to default** row (danger button `data-action="restore-default"`).   A click swaps it to **Yes, restore defaults** and **Cancel** with a confirmation note (`restoreDefaultsConfirm`; reset when the Settings dialog opens) and moves keyboard focus to **Yes, restore defaults** (`focusRestoreDefaultButton`); Cancel keeps the settings and returns focus to **Restore to default**. Confirm calls `api.restoreDefaults()`, updates the local state from the reply, repaints the theme, shows the toast "Theme and settings were restored to their default values.", re-renders the open Settings dialog and returns focus to **Restore to default**. The Theme, Custom accent color and Color wheel help texts now say that the default Satrine Dark theme with no custom color shows the original purple, blue and orange artwork.
- **Tests:** unit checks for `logoOriginalFor`, the `logo-original` rules on all five surfaces, the payload/preload/renderer wiring and the restore function (124 tests); E2E step 11 now checks the original artwork at the start of the theme check and when the theme returns to Satrine Dark, and E2E step 42 (new) checks Restore to default end to end.

Results (final build after the audit fixes): `npm run test:unit`: 124 passed, 0 failed. `npm run test:e2e` development app: ALL 43 E2E CHECKS PASSED (theme step 11 `3460 ms`, new Restore to default step 42 `721 ms`, axe-core step `5355 ms`); packaged app (`dist/win-unpacked/Satrine Browser.exe`): ALL 43 E2E CHECKS PASSED (theme step 11 `3504 ms`, new Restore to default step 42 `721 ms`, axe-core step `4942 ms`), packaged extra suites: Welcome 5/5, Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10, New Tab overflow passed (`NEWTAB_OVERFLOW_FAILS=0`); standalone smoke test passed (`dist/Satrine-Standalone-1.2.0-win-x64.exe`, `STANDALONE SMOKE TEST PASSED`); installer default-folder check 38 of 38 (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, installed asar SHA-256 `84cf011a…` matches the build, ProductVersion 1.2.0.0, DisplayVersion 1.2.0), see section 3 for the build. Published update feed (checked with the embedded key): version 1.2.0 (published 2026-12-23T01:13:42.734Z), installer `Install-Satrine-1.2.0.exe`, 139,532,650 bytes, SHA-256 `bca5d11a…5d7203a0e`, byte-identical to `dist/update-manifest.json`; the download address `https://github.com/breakdown6509/satrine-updates/releases/download/v1.2.0/Install-Satrine-1.2.0.exe` answered HTTP 206 with content range `bytes 0-0/139532650`; release page `https://github.com/breakdown6509/satrine-updates/releases/tag/v1.2.0`. The feed was first published with the pre-audit build (139,532,509 bytes, SHA-256 `6783492b…908d696e1`), then replaced under the same version with `--force` after the audit fixes. In both publishes the script's own raw-feed check ran before the CDN showed the new commit and printed a retry note; the feed was checked again a few seconds later and the signature, version and size checks passed. The first development run stopped at step 18 (Free VPN) because the first draft of the new help text contained the words "Free VPN" and the existing test finds the Free VPN setting row by that text; the help text was reworded ("Tor and VPN route choices") and the full suite passed.

## 1t. Free ad blocking with bundled filter lists (December 23, 2026)

> Later change (section 1an): Yahoo Mail is now left out of ad blocking so its message view
displays. The Yahoo Mail cosmetic selectors and scriptlets described below stay in the bundled
lists but are no longer applied to Yahoo Mail pages, and the signed-in inbox was later addressed
by that exception (still not checked with a Yahoo account).

Satrine 1.3.0 adds **Block ads on websites** (on by default, Settings → Privacy & Security), a free ad
blocker powered by the Ghostery adblocker engine (MPL-2.0) and 15 bundled free filter lists:
EasyList, EasyPrivacy and 13 uBlock Origin lists (2020 to 2026, GPLv3 / CC BY-SA 3.0), plus uBlock
Origin scriptlet resources and the full GPLv3 and CC BY-SA 3.0 license texts
(`lib/adblocker-assets/LICENSES.md`). Peter Lowe's server list is not bundled because its
redistribution terms are not clearly stated; Ghostery's EasyList and EasyPrivacy copies comment out
rules that duplicate that list, and `restorePeterLoweRules()` in `lib/adblocker.js` turns those 473
rules (288 in EasyPrivacy, 185 in EasyList) back into active filters when the bundled or refreshed
lists are loaded (audit fix, see below).

- **Free and offline:** the engine and lists need no account, key or payment. The lists are inside
  the app (`lib/adblocker-assets/`, 19 files, 6,258,574 bytes), so the first start blocks ads
  without a network connection. The compiled engine is cached in the data folder (`adblock-engine.bin`, about
  6.9 MB) and later starts load it in a few milliseconds. Lists refresh through the active privacy
  route (Tor or Free VPN) 25 s after start and every 6 h when older than 4 days; a failed or
  invalid download keeps the current lists.
- **What it does:** network matches (ads, ad frames, tracking pixels, analytics) are cancelled in
  `onBeforeRequest` and counted in `stats.adsBlocked`; cosmetic rules hide ad spaces (for example
  Yahoo Mail `[data-test-id="right-rail-ad"]`, `a[data-test-id="search-ad"]`, Yahoo `#adsStream`,
  `[class^="adDisplay"]`) and uBlock Origin scriptlets run in the page. Main-frame navigations and
  `satrine://` pages are never blocked, loopback addresses are skipped, and the built-in tracker
  list still runs first. Redirect rules are cancelled like other blocked requests because Electron
  cancels `data:` URL redirects.
- **Switch and counts:** turning the switch off or on reloads open web pages at once. About Satrine
  shows `N ads` next to trackers in **Blocked this session**; Privacy Checkup shows the ads blocked
  count and the switch state. Restore to default and Rescue turn ad blocking back on. The Settings
  help text names the free filter lists and avoids the word "Yahoo", so the existing "yahoo"
  Settings search check still shows only its two matching sections.
- **Unit tests:** `node --test test/adblock.test.mjs`: 6 passed, 0 failed (the exact set of 15
  bundled lists, resources, license texts and `LICENSES.md`; restored dedupe rules; request matching
  including Taboola, Scorecard Research, 2o7.net and a 2026 uBlock rule, with normal sites kept;
  Yahoo Mail cosmetic selectors and scriptlets; engine cache and corrupt cache; list refresh with a
  mock fetch — new rules, same lists, network failure, invalid lists, restart; wiring and version).
  `npm run test:unit`: 130 passed, 0 failed.
- **End-to-end test (step 9 of 44):** a local `demo.localhost` fixture page starts two ad requests
  (`https://ads.yahoo.com/ads/banner_300x250.jpg` and `https://geo.yahoo.com/p?ads=1`) after the
  page load event and has `[class^="adDisplay-module"]`, `#yahoo_ads`,
  `.advertisement.leaderboard` and normal content. Checks: `adsBlocked` rises by 2, the three ad
  slots are hidden (`display: none`) while normal content stays visible, both probes report
  `error`, the Settings switch off saves and reloads the open page, the ad slots are visible again
  and `adsBlocked` does not rise, the switch on saves and reloads the page, `adsBlocked` rises by
  2 again and the ad slots are hidden again. The step passed in the development run in 2.4 s. The
  first draft started the probes before the page load event; a slow ad probe through Tor then
  delayed the page load and the step took 32 s. The probes now start on `load`.
- **Real Yahoo sites (one-off check with the development app, not part of the test suite):**
  - `https://www.yahoo.com/` loaded real page content (title "Yahoo | Mail, Weather, Search,
    Politics, News, Finance, Sports & Videos", page text, not an error page); `adsBlocked` rose to
    2 and 2 trackers were blocked; 9 of 15 page elements with ad-like names or classes were hidden
    (`display: none`, `visibility: hidden` or `opacity: 0`). Yahoo answered direct connections
    with HTTP 429 and Tor timed out on some attempts, so this is a spot check.
  - `https://mail.yahoo.com/` (logged-out Yahoo Mail start page): `adsBlocked` rose by 2 and
    `trackersBlocked` by 1. **Defect found and fixed:** the first load through Tor was stopped by
    Satrine Safe Browsing with "This page says it is Gmail, but the address is different" because
    the Yahoo Mail page text mentions Gmail. `brandClaim()` in `lib/safe-browsing.js` now skips
    the brand-claim check when the page is on an official domain of a trusted brand
    (`mail.yahoo.com` is under `yahoo.com`). A unit check in `test/unit.test.mjs` covers both the
    Yahoo Mail page and a page on another address that claims a brand. After the fix, the direct
    check loaded the page (title "Yahoo Mail | Email with smart features and top-notch security",
    no safety warning). The same direct check was repeated with the final source after the audit
    fixes and gave the same result (see Final results below).
  - The logged-out Yahoo Mail start page has no signed-in inbox ad slots. The Yahoo Mail cosmetic
    selectors (`[data-test-id="right-rail-ad"]`, `a[data-test-id="search-ad"]`) and scriptlets are
    checked with the bundled lists in `test/adblock.test.mjs`. A signed-in inbox was not checked.
- **Audit fixes (after the first 1.3.0 build):** an independent review of the first build found
  these gaps; all were fixed before the final build:
  - Added the missing uBlock `filters-2025.txt` (168,728 bytes) and `filters-2026.txt` (74,533 bytes)
    lists from the same Ghostery asset source (13 to 15 lists).
  - Restored the 473 EasyList / EasyPrivacy rules (464 domains, for example `taboola.com`,
    `scorecardresearch.com` and `2o7.net`) that Ghostery had commented out as duplicates of the
    non-bundled Peter Lowe list. `test/adblock.test.mjs` checks that `cdn.taboola.com`,
    `sb.scorecardresearch.com`, `example.2o7.net` and a rule from the 2026 list (`gurusmac.org`)
    are now blocked.
  - Added `GPL-3.0.txt` and `CC-BY-SA-3.0.txt` and rewrote `LICENSES.md` (dedupe note, list table,
    no claim that every list is free to redistribute without conditions).
  - The two page-rule IPC handlers in `main.js` now answer only when the sender frame URL is an
    http(s) page, and `refreshAdblockLists()` skips the run while an enabled Tor or VPN route is not
    ready, without recording a failed attempt.
  - README: the 44-step suite is described as running on the packaged exe (the portable folder is
    checked separately as described in the Portable build section).
  - `test/adblock.test.mjs` now checks the exact set of 15 lists and the new blocked requests.
- **Limits:** filter lists cannot remove ads that a site serves from the same address as its own
  content or ads inside a signed-in app that bypasses the normal request handler; such ads stay
  unless a filter list covers them. The Safe Browsing page check is a heuristic, not a guarantee.
- **Final results (final 1.3.0 build after the audit fixes):** `npm run test:unit`: 130 passed,
  0 failed. `npm run test:e2e`: ALL 44 E2E CHECKS PASSED in the development app (ad blocking step
  2410 ms, AI step 1769 ms, first attempt) and ALL 44 E2E CHECKS PASSED in
  `dist/win-unpacked/Satrine Browser.exe` (ad blocking step 2395 ms, AI step 3371 ms, first
  attempt). Packaged extra suites on `dist/win-unpacked/Satrine Browser.exe`: Welcome 5/5,
  Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10, New Tab overflow
  PASSED (`NEWTAB_OVERFLOW_FAILS=0`). Standalone smoke: `STANDALONE SMOKE TEST PASSED`
  (`dist/Satrine-Standalone-1.3.0-win-x64.exe`). Installer default-folder check: 38 of 38
  (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, section 4). Published feed: version 1.3.0
  (section 3). Build artifacts and hashes: section 3. Real-site recheck with the final source
  (logged-out `https://mail.yahoo.com/` over the direct route, Tor and VPN off): the page loaded
  (title "Yahoo Mail | Email with smart features and top-notch security", `safety: null`),
  `adsBlocked` 2, `trackersBlocked` 1, `styleCount` 2 (two cosmetic style sheets were injected
  after the sender frame check was added); the logged-out start page shows no ad-like elements
  (`adLikeTotal` 0), and a signed-in inbox was not checked.

## 1u. Side By Side and full-screen Escape (December 23, 2026)

> Later change (section 1aa): an HTML5 full-screen video (a video player's own full-screen button)
> now fills the whole screen and hides the Satrine toolbar; `Esc` brings the toolbar back and
> returns to the split. The page-area wording below describes the original 1.4.0 behavior.

Satrine 1.4.0 adds **Side By Side** and makes **Escape leave full screen**.

- **Side By Side:** the page context menu (outside a link, selected text or a text box) has a
  **Side By Side** submenu: **Stop Side by Side** (only while a split is active), **Open a New Tab
  on the Right**, and **Put “<title>” on the Right** for every other open non-hibernated tab of the
  same kind (normal tabs pair with normal tabs and private tabs with private tabs; up to 40; a
  mixed pair is refused with a short notice). The tab you right-clicked goes to the left pane and
  the chosen tab (or a new tab with the cursor in the address bar) goes to the right pane. `sideBySideRects()` in `lib/side-by-side.js`
  splits the page area into two equal halves with a 6 pixel gap (odd widths differ by at most one
  pixel); the gap holds the `#side-divider` element from `app/index.html` / `app/styles.css`.
  `state.sideBySide` (`{leftId, rightId, fullscreenId}`) is added to the window snapshot and the
  renderer shows the divider only while a split exists, no pane is in HTML5 full screen
  (`fullscreenId`) and no overlay is open.
- **Behaviour:** both pages stay loaded and visible, so videos in both panes keep playing. A focus
  in a pane (`wc.on('focus')`) makes that pane's tab active, so the toolbar, address bar and tab
  strip follow it. If a page in a pane enters HTML5 full screen (a video player's own full-screen
  button), `sideBySideFullscreenId()` returns that tab, the pane's view fills the whole page area
  while the other pane hides, and the divider hides; the `enter-html-full-screen` /
  `leave-html-full-screen` handlers re-apply the layout and broadcast, so leaving full screen
  (Escape or the player's button) brings back the equal split and the divider. The split ends on
  **Stop Side by Side**, closing either pane, activating a tab outside the split, a new foreground
  tab (a normal New Tab or a link that opens in a new tab), hibernation or destruction of a pane,
  and when Advanced Mode MultiView is active (`startSideBySide()` calls `advanced.stopMultiView()` first,
  and the `ctx.onMultiViewActive` hook clears Side By Side when MultiView starts; `applyLayout()`
  lays out the split before `advanced.applyLayout()`).
- **Full-screen Escape:** `handleFullscreenEscape` is attached to every tab `webContents` and to
  `win.webContents` (`before-input-event`). On an Escape key press while `win.isFullScreen()` is
  true, it calls `win.setFullScreen(false)` and keeps the earlier window bounds. It does nothing
  while any tab is in HTML5 full screen (`enter-html-full-screen` / `leave-html-full-screen` track
  `tab.htmlFullscreen`), so Chromium leaves video full screen itself and Windows returns the window
  to its standard size.
- **Files:** new `lib/side-by-side.js` (4,405 bytes: `sideBySideRects`, `cleanPaneTitle`,
  `sideBySideCandidates`, `sideBySideMenuItemLabel`, `normalizeSplit`, `splitSideForTab`,
  `splitPartnerId`); `main.js` (split state, layout, focus, context menu submenu, new right tab
  flow, pane HTML5 full-screen layout, `handleFullscreenEscape`); `lib/adv-main.js` (`isMultiViewActive()`, `stopMultiView()`,
  `onMultiViewActive` hook in `multiSet`); `app/index.html`, `app/styles.css`, `app/renderer.js`
  (divider). `package.json` and `package-lock.json` are version 1.4.0; `test/adblock.test.mjs`
  checks the new version.
- **Unit tests:** `test/unit.test.mjs` adds 2 tests (70 in that file): the layout helper (even and
  odd widths, gap, zero gap, rounding, tiny and empty areas), title trimming and truncation with
  fallback to the site host or "Tab", the candidate list from a Map and an array (current tab,
  hibernated tabs and tabs of the other privacy kind left out; a private page is offered only
  private tabs), the submenu label and the split state helpers; and wiring checks for the menu
  labels, layout order, focus, split-ending branches, private pairing refusal, pane HTML5
  full-screen layout and layout re-apply, MultiView hook, full-screen Escape handlers, divider
  element and styles. `node --test test/unit.test.mjs`: 70 passed,
  0 failed. `npm run test:unit`: 132 passed, 0 failed.
- **End-to-end tests (steps 44 and 45 of 46):** `npm run test:e2e`: ALL 46 E2E CHECKS PASSED in
  the development app (Side By Side step 2543 ms, Escape step 1350 ms, ad blocking step 2377 ms,
  AI step 2145 ms, first attempt) and ALL 46 E2E CHECKS PASSED in
  `dist/win-unpacked/Satrine Browser.exe` on the second run (Side By Side 2602 ms, Escape
  1194 ms, ad blocking 2383 ms, AI step 2165 ms, first attempt; the first run stopped at the
  existing Companion Website Reminders check with `#modal-root .reminder-item` not found and an
  `ERR_FAILED` line for `newtab.html` in `satrine.log`, and passed on retry). The first
  development run of step 44 failed once at the new address bar check because the check read the
  address bar before the renderer had redrawn after the pane focus; it now waits for the address
  bar value and later runs pass. The full step descriptions are in section 2.
- **Audit fixes (after the first 1.4.0 build):** an independent review found three gaps that
  mattered; all were fixed before the final build: HTML5 full screen from a Side By Side pane now
  gives that pane the whole page area while it is full screen (the other pane and the divider
  hide) and restores the split on Escape; private tabs pair only with private tabs and normal
  tabs only with normal tabs; and the docs now say that any new foreground tab ends the split,
  tell users to right-click outside the YouTube player to reach Satrine's page menu, give the
  real `sideBySideCandidates(tabs, currentId)` signature and describe the Escape handling
  correctly. The build was rebuilt, retested and republished under the same version with
  `--force`.
- **Probes before the test steps:** two temporary Playwright Electron probes (not stored in the
  repository) checked the same paths first: real right-clicks on local pages, real focus changes,
  a real mouse click on a button that calls `requestFullscreen()`, one Escape leaving HTML5 full
  screen and restoring the earlier window bounds (1382x882), and Escape from the page and from the
  window UI.
- **Packaged extra suites on `dist/win-unpacked/Satrine Browser.exe`:** Welcome 5/5, Remember Me
  3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10, New Tab overflow PASSED
  (`NEWTAB_OVERFLOW_FAILS=0`), all on the final 1.4.0 build; standalone smoke
  `STANDALONE SMOKE TEST PASSED` (`dist/Satrine-Standalone-1.4.0-win-x64.exe`); installer
  default-folder check 38 of 38 (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, section 4).
- **Limits (not tested here):** real YouTube pages were not used in the tests: two tabs with local
  `127.0.0.1` pages (one with a Play button that calls `requestFullscreen()`) stand in for two
  video pages, so real YouTube playback, sound from two videos and YouTube's own player were not
  checked by the test suite. Real YouTube was checked separately with a temporary probe
  (section 1x). On YouTube the player shows its own right-click menu, so Satrine's
  page menu (with **Side By Side**) is reached by right-clicking the page outside the player; the
  README and release notes say so. The two panes are separate Chromium page views in one window;
  moving a tab between the panes by drag and drop is not part of this feature. Escape leaving full
  screen runs on `before-input-event`, so it acts before page key handlers and the page still
  receives the key.

## 1v. Back up my Satrine, Restore my Satrine and the Password Vault backup (December 23, 2026)

Satrine 1.5.0 adds **Back up my Satrine** and **Restore my Satrine** for bookmarks, favorites,
history, notes, reminders and settings, and a separate password-protected Password Vault backup.

- **Back up my Satrine:** **Settings → About Satrine** has a new **Back up and restore** section
  (`#settings-section-backup`, same `About Satrine` category, so the 16 category buttons are
  unchanged) with **Back up my Satrine**, **Restore my Satrine** and **Open Password Vault**; the
  **Help** menu has **Back up my Satrine...** and **Restore my Satrine...**. `createSatrineBackup()`
  in `main.js` builds the file with `buildBackup()` and saves it with `dialog.showSaveDialog`
  (default `Documents\satrine-backup-YYYY-MM-DD.json`, mode 0600). The file
  (`app: 'Satrine Browser'`, `kind: 'satrine-backup'`, `version: 1`, `exportedAt`, `appVersion`,
  `vaultIncluded: false`, `counts` and the data) holds the bookmarks (each with its `onHome`
  favorite flag), history, notes, reminders and settings. It has no passwords field and no
  Password Vault files. `SETTINGS_SKIP_KEYS` keeps machine-only settings out: `firstRunComplete`,
  `welcomeSeen`, `voicePermissionGranted`, `extensionPaths`, `trustedSites`, `torEnabled`,
  `vpnEnabled`, `themeBackground`, `themeBackgroundName`, `themeBackgroundVersion`, `downloadDir`
  and `torrentSaveDir`.
- **Restore my Satrine:** `restoreSatrineBackupFromFile()` reads the picked file (up to 25 MB),
  `parseBackup()` checks the app, kind, version and shape (plain messages for a file that is not a
  Satrine backup, is damaged, is empty or has a different version), and a confirmation box shows
  the backup date, what the file holds and that saved passwords are not changed. After the user
  confirms, `applySatrineBackup()` merges with `mergeBookmarksForRestore()` (adds missing
  bookmarks, restores homepage favorite flags, keeps bookmarks added later), `mergeHistoryForRestore()`
  (adds missing visits, newest first, cap 5,000, no duplicates), `mergeNotesForRestore()` and
  `mergeRemindersForRestore()` (skip existing ids and same content, restored reminders can show
  again), then applies the backup's settings in default order with
  `pickRestorableSettings()` + `sanitizeSettingValue()` + one batched `applySettingValue(..., { record: false, batch: true })`
  pass, one `settingsStore.set(settings)`, one theme/text/explain update and one `broadcast()` (the
  **Restore to default** pattern). The result toast lists what came back (for example `Restored 2
  bookmarks (1 homepage favorite), 1 history visit, 1 note, 1 reminder and 3 settings.`); the
  settings count includes only the settings whose value changed. Restoring the same backup again
  adds nothing twice; **Cancel** changes nothing.
- **Password Vault backup:** in the unlocked vault, **Back up vault...** and **Restore vault
  backup...** open small forms in the dialog (`#vault-backup-pass`, `#vault-backup-confirm`).
  `vault:backupExport` and `vault:backupImport` in `main.js` require the unlocked vault
  (`requireVaultUnlocked`) and take the decrypted logins from `passwordStore.listForBackup()`
  (one-time code keys included as secrets; the normal `list()` still returns a boolean).
  `encryptVaultBackup()` in `lib/satrine-backup.js` locks the logins in a `vault-backup` envelope
  (`cipher: 'aes-256-gcm'`, `kdf: 'scrypt'`, N=16384, r=8, p=1, 16-byte salt, 12-byte IV, GCM tag,
  base64 ciphertext, additional authenticated data `satrine-vault-backup:vault-backup:1`); the
  default file is `Documents\satrine-vault-backup-YYYY-MM-DD.vault`. A backup password of at least
  8 characters, typed twice, is required. `decryptVaultBackup()` checks the envelope and the bounds
  of the scrypt parameters (only the values Satrine writes are accepted, N=16384, r=8, p=1, key
  length 32, so a crafted file cannot make scrypt use huge memory or time) and refuses a wrong
  password or a changed file with the same plain message; a plain export file or other file is
  refused as "not a Satrine vault backup".
  `planVaultRestore()` adds missing logins and updates a login with the same website and user name
  only when its password, one-time code key, site name or category changed (other logins stay);
  the restore result toast (shown once, by the main process) reports added, updated, already up
  to date and failed counts and the vault list refreshes. Cancel closes the vault backup form.
  The typed backup passwords stay in the form when a background status update redraws the dialog and
  after a short-password or mismatch error (`vaultBackupDraft` in `app/renderer.js`); they are
  cleared when the form closes, cancels or saves.
  The existing plain **Export file...** / **Import file...** are unchanged.
- **Files:** new `lib/satrine-backup.js` (22,073 bytes at first; 22,221 bytes after the audit pass); `lib/passwords.js` adds `listForBackup()`;
  `main.js` adds `getBackupLib()`, `createSatrineBackup()`, `applySatrineBackup()`,
  `restoreSatrineBackupFromFile()`, the `backup:create`, `backup:restore`, `vault:backupExport`,
  `vault:backupImport` handlers and two Help menu items; `preload.js` adds `backupCreate`,
  `backupRestore`, `vaultBackupExport`, `vaultBackupImport`; `app/renderer.js` adds the Settings
  section, `runSatrineBackupAction()`, `backupVaultFromModal()`, `restoreVaultBackupFromModal()`,
  the vault toolbar buttons and forms; `package.json` / `package-lock.json` are version 1.5.0 and
  `test/adblock.test.mjs` checks the new version.
- **Unit tests:** `test/unit.test.mjs` adds 3 tests (73 in that file; `npm run test:unit`: 135
  passed, 0 failed): (1) the backup and restore round trip: `buildBackup()` counts and skipped
  settings, JSON text → `parseBackup()` (and rejects for not JSON, wrong app, wrong kind, other
  version, damaged arrays and an empty backup), merges into a changed profile (removed favorite
  re-added with `onHome: true`, a changed favorite flag put back, bookmark added later kept,
  deleted history visit restored with duplicates skipped and newest-first order, deleted note and
  reminder restored with ids kept and a restored reminder able to show again, repeat merges add
  nothing, safe settings applied in default order); (2) the vault backup: encryption output hides
  passwords, websites, user names and one-time code keys, the right password returns the entries
  exactly, a wrong password and a one-byte change are refused, a plain export and a damaged
  envelope are refused, a short password is refused, `planVaultRestore()` adds/keeps/updates
  (including a changed one-time code key and a changed site name or category), scrypt parameters
  other than the ones Satrine writes are refused, and a round trip through `PasswordStore` (fake
  safeStorage) keeps the password, category and one-time code key with `listForBackup()` while
  `list()` still hides the key; (3) wiring checks for the handlers, menu items, preload calls,
  Settings buttons, vault buttons and the plain-language note that saved passwords are kept out.
- **End-to-end tests:** the Password Vault step (step 21, now also the vault backup round trip)
  passes in 6616 ms (development app) and 6751 ms (`dist/win-unpacked/Satrine Browser.exe`); the
  vault backup form checks typed backup passwords stay in the form after the mismatch error, and
  the form check step (step 32) also covers **Generate** in the Edit form and saving a login while
  weak and reused warnings show (36884 ms in the development app, 32566 ms in the packaged app).
  New step 46: **Back up my Satrine and Restore brings back bookmarks, favorites, history, notes,
  reminders and settings** — passed in 2625 ms in the development app and 2622 ms in the packaged
  app: adds a favorite bookmark, a plain bookmark, a history visit on a
  local page, a note, a reminder and three setting changes; opens Settings → About Satrine and
  checks the backup card text and that the settings search finds the row, and clicks **Open
  Password Vault** to check that the Password Vault dialog opens (setup form for the erased
  vault), then reopens Settings; saves the backup with a
  mocked save dialog and checks the file (`kind`, `vaultIncluded: false`, no `passwords` field and
  no saved password text, the favorite with `onHome: true`, plain bookmark, history visit, note,
  reminder, settings, and that `extensionPaths`, `torEnabled` and `themeBackground` are absent);
  saves a second backup through **Help → Back up my Satrine...** and checks it holds the favorite
  and keeps the vault out; removes both bookmarks, the history visit, the note and the reminder, changes the three settings
  and adds a bookmark and a note after the backup; clicks **Restore my Satrine** and cancels in
  the confirm box (data unchanged; the box text names what is restored and that saved passwords
  are not changed); restores for real and checks the restored state and toast (`Restored 2
  bookmarks (1 homepage favorite), 1 history visit, 1 note, 1 reminder and 3 settings.`), that the favorite
  appears once, the later bookmark and note stay, the restored note and reminder come from
  `notesList` / `remindersList`, and that `bookmarks.json`, `notes.json` and `reminders.json` on
  disk hold the restored items; restores the same file again and checks the toast reports 0
  bookmarks, 0 history visits, 0 notes, 0 reminders and 0 settings with no duplicate favorite;
  changes the homepage and uses **Help → Restore my Satrine...** and checks the homepage comes
  back, the confirm box is titled `Restore my Satrine?` and the toast reports 0 bookmarks, 0
  history visits, 0 notes, 0 reminders and 1 setting. Closing the last tab is now step 47. Final
  runs on the rebuilt artifacts (with the form-draft fix in `app/renderer.js` and the test
  additions): **ALL 47 E2E CHECKS PASSED** in the development app (AI step 2198 ms, Side By Side
  2588 ms, Escape 1197 ms) and **ALL 47 E2E CHECKS PASSED** in
  `dist/win-unpacked/Satrine Browser.exe` (AI step 2582 ms, Side By Side 2771 ms, Escape 1189 ms).
  The packaged suite passed on its second attempt: the first run stopped at step 18 with
  `Timed out after 90000ms waiting for Tor check after reconnect` (the external
  `check.torproject.org` API through Tor answered too slowly; the app log showed Tor connected
  again), and the rerun passed all 47 checks with no code change.
- **Packaged extra suites on `dist/win-unpacked/Satrine Browser.exe`:** Welcome 5/5, Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10 and the New Tab overflow check PASSED (`NEWTAB_OVERFLOW_FAILS=0`), all on the final 1.5.0 build. Standalone smoke `STANDALONE SMOKE TEST PASSED` (`dist/Satrine-Standalone-1.5.0-win-x64.exe`). The installer default-folder check passed 38 of 38 on the first try (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, section 4).
- **Limits (not tested here):** the tests use mocked native save/open dialogs and a temp folder
  for the backup files, not clicks in Windows' real file picker; a backup was not restored on a
  second computer or Windows user account (the same merge code runs and the file holds no machine
  paths); Documents folder sync (OneDrive) was not tested; the vault backup was not tried with a
  Windows Hello-only unlock or a hardware authenticator; restored settings were checked on the
  running app, not after a restart.

## 1w. Final Easy Mode and Advanced Mode review (December 23, 2026)

A final check of the Easy Mode and Advanced Mode features, plus a **Control Center** button on
the New Tab homepage that is shown in Advanced Mode only. Details are in `docs/PROJECT_AUDIT.md`
section 17 and `docs/RELEASE_NOTES.md`.

- **Changed files:** `app/newtab.html` (bar and button markup and CSS; search box `autofocus`
  removed), `app/tab-preload.js` (button binding; search box focus with `preventScroll`),
  `main.js` (`newtab:action` `advanced` sends `open-advanced`; stop a live MultiView layout when
  leaving Advanced Mode), `app/advanced.js` (close an open Advanced panel whenever Advanced Mode
  is off; dead `lastMode` removed), `test/e2e.mjs`, `test/advanced-e2e.mjs`, `README.md`,
  `docs/ADVANCED_MODE.md`, `docs/RELEASE_NOTES.md`, `docs/PROJECT_AUDIT.md`,
  `docs/MOCK_RUN_README.txt`.
- **New checks in `test/e2e.mjs`:** Easy Mode New Tab (button in the page but hidden, label
  `Control Center`, homepage at the top with `scrollY` 0, search box focused); Advanced Mode
  (button visible with tooltip and accessible name, near the top of the page, `scrollY` 0,
  search box focused, a click opens `data-adv-tool="center"` with 15 tool tabs); Standard Mode
  (button hidden). The suite keeps 47 checks because the new assertions sit inside the existing
  Easy Mode, Advanced Mode and Standard Mode steps.
- **New checks in `test/advanced-e2e.mjs` Modes step:** New Tab button visible in Advanced Mode,
  a click opens the Control Center with 15 tools, hidden in Easy and Standard Mode, shown again
  in Advanced Mode; with MultiView active and the panel left open, Easy Mode hides the panel
  (`modalVisible() === 0`) and stops MultiView (`S.multi.active` false); Standard Mode keeps
  MultiView stopped; Advanced Mode shows the button again, and MultiView starts and stops again.
  The suite keeps 21 steps.
- **Results on the final source:** `npm run test:unit` 135/135 (5 files); dev `npm run test:e2e`
  `ALL 47 E2E CHECKS PASSED` (third run: the first run stopped at step 22 with a torrent timeout,
  the second run passed); dev `npm run test:advanced` `21/21 steps passed` (third run, after the
  panel-close fix). In the packaged build (`dist/win-unpacked/Satrine Browser.exe`) all seven
  suites passed in one chain: Welcome 5/5, Remember Me 3/3, Quick Shortcuts 10/10, Satine 9/9,
  `node test/newtab-overflow.mjs` PASSED (`NEWTAB_OVERFLOW_FAILS=0`), Advanced `21/21 steps
  passed`, E2E `ALL 47 E2E CHECKS PASSED`. The standalone smoke test printed `STANDALONE SMOKE
  TEST PASSED`; the installer check printed `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`.
- **Look and manual limits:** the button was looked at in screenshots of the three modes at the
  default window size; other window sizes, interface scales, high contrast and a screen reader
  reading of the new button were not checked. A mode change in a second window while MultiView
  is live in another window was not tested.

## 1x. Real YouTube Side By Side check (December 23, 2026)

A real-network check of Side By Side with two YouTube watch pages playing at the same time. It
used a temporary Playwright Electron probe (not stored in the repository; the development app and
`dist/win-unpacked/Satrine Browser.exe`). Profile: returning user with Tor and Free VPN off
(direct route), ad blocking and tracker blocking at their defaults. Videos: Big Buck Bunny 60fps
4K (Blender, `aqz-KE-bpKQ`) in the left tab and Rick Astley - Never Gonna Give You Up (4K
Remaster, `dQw4w9WgXcQ`) in the right tab, each loaded with the address bar. Both pages started
playing by themselves. Side By Side was started with a real right-click on the left page's outer
margin (outside the player) and the submenu entry **Put “Rick Astley - Never Gonna Give You Up
(Offici…” on the Right**. The pre-roll ad on the right video was still playing when the split
started in both runs: in the development run it ran to its end while the probe waited for that
video, and in the packaged run the player's Skip button was clicked. Both video elements were
unmuted and set to 35% volume to keep the test quiet on this computer, then watched for 5 s.

- **Two videos at the same time (development app, 53 of 53 checks passed):** the panes were
  687x754 at x=0 and x=693 in the 1380x754 page area, with the divider between them. Both videos
  were playing (paused false, ended false, not muted, volume 0.35). Over the 5 s sample the left
  video went from 23.20 s to 28.74 s and the right video from 2.15 s to 7.69 s; decoded audio bytes
  rose on both (377,856 to 464,010 and 39,632 to 128,518); `webContents.isCurrentlyAudible()` was
  true for both tabs in the first sample and in the last sample; both pages reported
  `visibilityState` `visible`. Starting the second video did not pause the first.
- **YouTube's own full-screen button (right pane and left pane):** real mouse click on
  `.ytp-fullscreen-button` ("Full screen (f)"). The window went full screen (1707x960 on this
  computer), the clicked pane grew to the whole page area (bounds 0,128 1707x832, equal to the
  `#page-slot` rect), the other pane hid and the divider hid; YouTube entered its own full screen
  (`document.fullscreenElement` set, player class `ytp-fullscreen`, button title "Exit full
  screen (f)"). The YouTube player filled the page area (1707x832, at 0,0); the 16:9 video kept its
  shape, centered, filling the height (1479x832, 114 px black bars each side). The Satrine toolbar
  stays at the top of the full-screen window (128 px); no app code hides it on
  `enter-html-full-screen`, so a single tab behaves the same way (step 45 checks the window full
  screen and Escape there, not the toolbar). While a pane was full screen both videos kept playing
  with sound (right pane full screen: 11.71 to 14.73 s; hidden left pane: 32.78 to 35.80 s; left pane
  full screen: 42.63 to 45.67 s; hidden right pane: 21.58 to 24.61 s; all audible).
- **Escape back to the split (after full screen from either pane):** one Escape key sent to the
  full-screen pane left YouTube full screen and returned the window to its standard size
  (1382x882 at 163,15). The same two tabs stayed in the split: both panes were visible again in
  equal halves (687 wide at x=0 and x=693, 6 px gap, full height), the divider showed again, and
  both videos were still playing (audible true, paused false).
- **Packaged build (`dist/win-unpacked/Satrine Browser.exe`):** the same 53 checks passed in one
  run. In the packaged run before it, the Big Buck Bunny tab showed YouTube's own error screen
  ("Something went wrong. Refresh or try again later.") about 43 s into the video while its pane
  was full screen and stopped playing (that run: 50 of 53; the three failed checks were about that
  video's sound and playback after the error). The next packaged run passed all 53 at the same
  point, so this was a YouTube playback error, not a Side By Side layout or sound fault.
- **Limits of this check:** sound was checked from the video and player state (not muted, volume,
  decoded audio bytes, `isCurrentlyAudible()`, time advancing); nobody listened on this computer
  and no audio device was measured. YouTube over Tor or the Free VPN, signed-in YouTube accounts,
  other window sizes and interface scales were not checked. No application code changed for this
  check: the layout, menu and Escape code paths from section 1u passed as built. Section 1aa later
  changed the full-screen layout on purpose: an HTML5 full-screen video now fills the whole screen
  above the hidden Satrine toolbar instead of the page area below it; the probe in this section was
  not rerun after that change.

## 1y. Side By Side main-process module refactor (December 23, 2026)

> Later change (section 1aa): `refresh(tabId)` was removed from the module and the HTML5 full-screen
> page layout moved into `main.js` `applyLayout()` (before the split layout); the module now only
> reports the full-screen pane in `snapshot()`. The module description below is the state after
> this refactor.

The Side By Side main-process logic moved out of `main.js` into `lib/side-by-side-main.js`, the
unused helper exports in `lib/side-by-side.js` were removed, and MultiView no longer runs an extra
layout pass when Side By Side starts. No behavior change was intended.

- **Files:** new `lib/side-by-side-main.js` (7,762 bytes: `createSideBySide(ctx)` with the split
  state and `snapshot()`, `clear()`, `stop()`, `start()`, `openNewTabBeside()`, `buildMenuItem()`,
  `applyBounds()`, `refresh()`, `isPane()`, `onTabCreated()`, `onTabActivated()` and
  `onTabClosed()`); `main.js` (8,323 to 8,188 lines, 378,727 bytes, CRLF) creates the module once
  after `contentLayout` and calls it from `snapshot()`, `applyLayout()`, `activateTab()`, the page
  `focus` handler, the HTML5 full-screen handlers, `createTab()`, `closeTab()`, the page context
  menu and the `onMultiViewActive` hook; `handleFullscreenEscape()` and `tab.htmlFullscreen` stay
  in `main.js`. `lib/side-by-side.js` (3,953 bytes) exports only `SIDE_BY_SIDE_GAP`,
  `sideBySideRects`, `sideBySideCandidates`, `sideBySideMenuItemLabel` and `splitSideForTab`;
  `SIDE_BY_SIDE_TITLE_MAX`, `SIDE_BY_SIDE_MENU_LIMIT`, `cleanPaneTitle` and `normalizeSplit` stay
  private (the private `cleanPaneTitle(title, url)` no longer takes the unused `max` argument;
  the 46 character limit is `SIDE_BY_SIDE_TITLE_MAX`) and the unused `splitPartnerId` helper was
  deleted. `lib/adv-main.js` (135,559 bytes):
  `stopMultiView({ relayout = true } = {})`; the mode switch in `applySettingValue()` still calls
  `advanced.stopMultiView()` without arguments, and the MultiView stop in Side By Side `start()`
  passes `{ relayout: false }`.
- **Duplicate layout removed:** before, `startSideBySide()` called `advanced.stopMultiView()`
  (which called `applyLayout()` and `broadcast()`), then set the split and called `applyLayout()`
  and `broadcast()` again. Now MultiView turns off, saves and emits `multi` without the layout and
  broadcast, and the split does its single layout and broadcast.
- **Unit tests (`npm run test:unit`):** 136 of 136 passed (5 files; 135 before). `test/unit.test.mjs`
  changes: the helper test checks the export surface, title cleaning, ellipsis and fallbacks
  through `sideBySideCandidates()` and `sideBySideMenuItemLabel()`, and the split-side rules
  through `splitSideForTab()`; the wiring test now reads `lib/side-by-side-main.js` and
  `lib/side-by-side.js` and checks that the old inline functions are gone from `main.js`; the new
  test "Side By Side main module owns the split state, pane layout, submenu and MultiView handoff"
  drives `createSideBySide()` with a fake context (92 assertions: start, refusals, same pair,
  pane layout, HTML5 full screen, overlay, MultiView handoff with one layout pass, the MultiView
  guard, the split-ending rules, submenu entries and clicks, and a new tab beside with
  private/container carry-over).
- **End-to-end checks (development app, `electron .`):** `npm run test:e2e`: ALL 47 E2E CHECKS
  PASSED, including step 44 "Side By Side shows two pages next to each other in equal halves"
  (2,760 ms) and step 45 "Escape leaves full screen and returns the window to the normal size"
  (1,185 ms). `npm run test:advanced`: 21/21 steps passed, including the MultiView step
  ("MultiView: 4 panes with real view bounds, resize, swap, sync scroll, save, restore and delete
  layout", 10,891 ms) and the Modes step (MultiView stops when leaving Advanced Mode, 1,179 ms).
- **Not checked:** the packaged artifacts in `dist` (`dist/win-unpacked/Satrine Browser.exe`,
  installer, zip, portable and single-file builds) were built before this refactor and were not
  rebuilt or rerun for it at that point, so they still had the old `main.js` without
  `lib/side-by-side-main.js`. Later rebuild (section 1ac): the packaged app was rebuilt from the
  final source with `lib/side-by-side-main.js`, and the packaged end-to-end and Advanced Mode
  suites passed against it. The real-network YouTube probe from section 1x was not rerun (no
  layout or behavior change was intended; step 44 covers the same paths on local pages). Starting
  Side By Side while MultiView is active was covered at that point only by the new unit test with
  a fake advanced context and by the wiring checks, not by an end-to-end step; section 1z adds
  that end-to-end step (step 15 of `npm run test:advanced`) and it passed on the development app.

## 1z. Advanced Mode Side By Side step while MultiView is active (December 23, 2026)

`test/advanced-e2e.mjs` has a new step 15: "Side By Side from the page menu while MultiView is
active: MultiView turns off and the split fills the page area". No application code changed.

- **Test server:** two local pages were added to `names`: `/split-left` (“Split Left Page”) and
  `/split-right` (“Split Right Page”), so the two tabs and the submenu label are unique in the
  shared test profile.
- **The step:** opens the two pages, starts MultiView from its Advanced tool with the 2
  side-by-side layout and picks the two pages for panes 1 and 2, closes the panel, checks
  `multi.active === true`, and checks that both MultiView pane views are visible at their pane
  positions. It patches `Menu.buildFromTemplate` for the run (the same way as the E2E Side By
  Side step), right-clicks the left pane page, checks that the page menu has **Side By Side →
  Put “Split Right Page” on the Right** and no **Stop Side by Side**, and clicks it. Then it
  checks: `state.sideBySide` has the two tabs as `leftId` and `rightId` with
  `fullscreenId: null`; the right-clicked page stays the active tab; `advState().multi.active` is
  false and the `#adv-multibar` bar is hidden; the divider shows; both views are visible with
  equal widths and heights, fill the page area height and edges, and sit 6 px apart; both pages
  stay loaded. It then closes the two test tabs and checks that `sideBySide` is null and the
  split test tabs are gone. `finally` restores `Menu.buildFromTemplate` and repeats the tab
  close only as a fallback when a check failed.
- **Run (`npm run test:advanced`, development app):** two runs passed **ALL 22 STEPS** (22/22,
  `EXIT=0`, no renderer errors): the first before the small audit fixes (new step 2,370 ms) and
  the final one on the final test source (new step 15: 2,331 ms; MultiView step 14: 10,714 ms;
  Modes step 20: 1,225 ms). Steps 16–22 are the earlier steps 15–21 with their numbers moved by
  one.
- **Not checked:** the packaged build (`dist/win-unpacked/Satrine Browser.exe`) was not rerun for
  this step at that point, because the packaged artifacts predated the main-process refactor in
  section 1y; the development app ran the full 22-step suite. Later rerun (section 1ac): after
  the rebuild the full 22-step suite passed against `dist/win-unpacked/Satrine Browser.exe` (new
  step 2,292 ms, MultiView step 10,645 ms, Modes step 1,151 ms, exit 0).

## 1aa. HTML5 full-screen video fills the whole screen and hides the Satrine toolbar (December 23, 2026)

> Later reruns: section 1ab passed the complete 47-check `npm run test:e2e` on the development app
> (step 44 2,706 ms, step 45 1,224 ms) and section 1ac passed it on the rebuilt packaged build
> (`dist/win-unpacked/Satrine Browser.exe`, step 44 2,567 ms, step 45 1,218 ms). The "did not
> complete" notes below describe the runs on the day of this change, before the free AI providers
> answered again.

When a page enters HTML5 full screen (a video player's own full-screen button), its view now fills
the whole window content area at (0, 0) with the window's width and height. The window goes full
screen (Chromium/Electron), so the video fills the whole screen and covers the Satrine title bar
and toolbar. Before this change the title bar and toolbar stayed at the top of the full-screen
window (128 px) and the page used the area below them.

- **Behavior (one owner):** `main.js` tracks HTML5 full screen per tab (`tab.htmlFullscreen`, from
  `enter-html-full-screen` / `leave-html-full-screen`). `applyLayout()` first checks
  `htmlFullscreenTab()`: when a tab is in HTML5 full screen, `applyHtmlFullscreenLayout(tab)` gives
  its view `{ x: 0, y: 0, width, height }` from `win.getContentBounds()` (visible unless an overlay
  is open) and hides every other tab view. This runs before the Side By Side layout, MultiView and
  the normal layout, and the split and MultiView states stay, so leaving full screen restores the
  split (equal halves with the divider), MultiView or the single tab. In Side By Side the divider
  stays hidden while `sideBySide.fullscreenId` is set; `fullscreenId()` in
  `lib/side-by-side-main.js` only feeds `snapshot()`, and the module keeps the equal split bounds
  while a pane is in full screen. `handleFullscreenEscape` uses `htmlFullscreenTab()` instead of
  its own loop. On `enter-html-full-screen` / `leave-html-full-screen` the handlers set
  `tab.htmlFullscreen`, call `applyLayout()` and `broadcast()`. Window resizes (including the
  window going full screen and coming back) re-run `applyLayout()`, so the full-screen view
  follows the window. Escape is unchanged: Chromium leaves HTML5 full screen and the window's full
  screen on the first Escape (`handleFullscreenEscape` ignores Escape while a tab is in HTML5 full
  screen), and `leave-html-full-screen` re-applies the split, MultiView or normal layout, so the
  toolbar is visible again. F11 / **View → Toggle Full Screen** without HTML5 full screen is
  unchanged. The renderer DOM (`#titlebar`, `#toolbar`, `#page-slot`) is not changed; the page view
  is laid over the whole window while a page is in HTML5 full screen.
- **Files:** `main.js` (8,188 to 8,223 lines, 380,203 bytes, CRLF): new `htmlFullscreenTab()` and
  `applyHtmlFullscreenLayout(tab)` before `applyLayout()`, the full-screen check first in
  `applyLayout()` (before `sideBySide.applyBounds()`, `advanced.applyLayout()` and the normal
  layout), the `enter-html-full-screen` / `leave-html-full-screen` handlers (`applyLayout();
  broadcast();`), and `handleFullscreenEscape` uses `htmlFullscreenTab()`. `lib/side-by-side-main.js`
  (226 to 207 lines, 7,087 bytes): the full-screen pane branch and `refresh(tabId)` were removed;
  `fullscreenId()` stays for `snapshot()` and `applyBounds()` lays out the equal panes. This
  supersedes the `refresh(tabId)` and full-screen pane rules described in sections 1y and 19.
  `app/renderer.js` unchanged. `test/unit.test.mjs`, `test/e2e.mjs`, `README.md`,
  `docs/TESTING.md` and `docs/PROJECT_AUDIT.md` updated; sections 1u, 1x, 1y and 18 keep their
  original wording with a note that points here.
- **Unit tests (`npm run test:unit`):** 136 of 136 passed (74 in `test/unit.test.mjs`), rerun
  after the single-owner refactor. The wiring test checks the new handlers, `htmlFullscreenTab()` /
  `applyHtmlFullscreenLayout()`, the full-screen check first in `applyLayout()` (before the split),
  the `win.getContentBounds()` rule, `handleFullscreenEscape` using the helper, and that the module
  no longer has `refresh(tabId)` or `getContentBounds`. The `createSideBySide` test checks that a
  pane with `htmlFullscreen` set is reported as `fullscreenId` in `snapshot()` while `applyBounds()`
  keeps the equal split bounds (`{ x: 0, y: 100, width: 497, height: 600 }` and
  `{ x: 503, y: 100, width: 497, height: 600 }`); the full-window layout itself is in `main.js`.
- **End-to-end steps (updated):** step 44 records the window bounds before the pane video goes full
  screen, then checks that the window is full screen, only one view is visible and it is the video
  page at (0, 0) with the window content width and height, and that its rectangle covers the
  `#titlebar` and `#toolbar` rectangles from the renderer (2 px tolerance for fractional CSS
  pixels: 1707 against 1707.11) and is taller than the page area. After one Escape it waits up to
  5 s for the window to return within 2 px of its earlier size, then checks that both panes are
  visible again in equal halves below the toolbar rectangle, the split keeps the same tabs and the
  divider shows. Step 45 checks that the single video page fills the whole window content area at
  (0, 0) above the toolbar while full screen, and after Escape fills the page slot below the
  visible toolbar again, with the window back to its standard size.
- **Runs (development app, final source):**
  - `npm run test:e2e` did not complete in this session: both full runs stopped at step 10
    ("Satrine AI answers through Tor without an API key") because all three free AI providers
    refused requests (Kilo Gateway HTTP 403, OVHcloud rate limited, Pollinations HTTP 403). The
    suite stops at the first failure, before step 44. Three further runs with only that live AI
    step left out stopped at different unrelated existing checks (search engine switch in step 6,
    the Vault backup step, the Companion Website Reminders step) that pass in other runs; none of
    them touches full screen or layout.
  - Because of that, the two updated steps were run on the development app in a focused copy of
    `test/e2e.mjs` with the same test harness and the exact step code, a first-time setup step
    before them (finish the first-run card, leave one clean New Tab) and the later steps left out:
    **ALL 3 E2E CHECKS PASSED**, exit 0 (first-time setup 1,138 ms, Side By Side 2,381 ms, Escape
    1,181 ms; the run after the single-owner refactor of the app code).
  - The first focused run of step 44 failed on the new title bar/toolbar coverage check: the view
    was 1707 px wide and the renderer's toolbar rectangle is 1707.11 CSS px wide (fractional
    layout width); the check now allows 2 px. The next focused run passed.
  - Separate temporary Playwright probes on the development app confirmed all three layouts.
    Single tab (no split): the view was visible at `{ x: 0, y: 0, width: 1707, height: 960 }` while
    the window was full screen at 1707x960, and back at `{ x: 0, y: 128, width: 1380, height: 754 }`
    after Escape with the window at 1382x882 at 163,15. Side By Side right pane (started from the
    real page menu): the same full-screen view as the only visible view, covering the title bar
    and toolbar rectangles, with the divider hidden; a screen capture taken during full screen
    showed only the video page, with no Satrine title bar, tabs, toolbar, bookmarks bar, other pane
    or divider (only an unrelated desktop notification at the bottom right). One Escape returned
    the window to 1382x882 at 163,15, the toolbar was visible again, and both panes came back in
    equal halves (687 wide at x=0 and x=693) with the divider between them. MultiView (2 panes,
    started with `multiSet` `2v`): while the video pane was full screen the window was 1707x960,
    only the video view was visible at `{ x: 0, y: 0, width: 1707, height: 960 }`, it covered the
    title bar and toolbar and MultiView stayed active (a screen capture showed only the video
    page); after Escape the window was 1382x882 again, MultiView was still active and both panes
    were back at `{ x: 0, y: 128, width: 688, height: 754 }` and `{ x: 692, y: 128, width: 688,
    height: 754 }`, below the toolbar.
  - `npm run test:advanced`: **22/22 steps passed**, exit 0 (MultiView step 10,800 ms; Side By
    Side from the page menu while MultiView is active 2,309 ms; Modes step 1,229 ms).
- **Not checked:** at that point the packaged build (`dist/win-unpacked/Satrine Browser.exe` and
  the installer, zip, portable and single-file builds) predated this change and was not rebuilt
  or rerun (later rebuild: section 1ac). The real-network YouTube probe from section 1x was not
  rerun (its full-screen numbers describe the 1.4.0 behavior). HTML5 full screen inside a
  MultiView pane was checked by a temporary probe, not by an end-to-end step. The complete
  47-check suite did not pass in one run on that day because of the external AI failure and the
  unrelated flakes above.

## 1ab. Shared Side By Side E2E helpers (December 23, 2026)

The page-menu and layout helpers that the Side By Side steps of `test/e2e.mjs` (step 44) and
`test/advanced-e2e.mjs` (step 15) each had their own copy of now live in one shared file. No
application code changed; only test files, `README.md` and documentation. Later cleanup (section
1ag): `resetPageMenu()` was merged into `rightClickPage()`, the submenu helpers were simplified
and renamed to `sideBySideSubmenu()` / `clickSubmenu(needle)` (same checks), unused captured-menu
fields were dropped, and the helper now returns 8 functions. The checks are unchanged.

- **New file (`test/side-by-side-helpers.mjs`):** `createSideBySideHelpers({ app, page, waitFor })`
  returns:
  - `viewInfo()`: the main window's child views as `{ url, visible, bounds }` (the window UI URL
    must contain `/app/index.html`), and `slotInfo()`: the `#page-slot` rectangle and whether
    `#side-divider` is shown.
  - `waitForSplitLayout(leftPart, rightPart)`: wait for the divider and the two visible page views
    that match the URL parts, then check equal pane widths and heights, the page area edges and
    the 6 pixel gap.
  - `capturePageMenu()`, `resetPageMenu()`, `restorePageMenu()`: one `Menu.buildFromTemplate`
    wrapper that records the page context menu on `globalThis.__sxsPageMenu` (a template with a
    Back, Reload or Side By Side entry) and still builds the real menu, so Electron validates it;
    reset clears the recorded menu before the next right-click; restore puts the original builder
    back and drops the recorded menu.
  - `rightClickPage(part, { x = 600, y = 300 } = {})`: focus the window and the page whose URL
    contains `part` and send a real right-click (`mouseDown` and `mouseUp`); `menuSubmenu(topLabel)`
    waits for the recorded menu and returns the submenu entries of its `topLabel` entry;
    `clickSubmenu(topLabel, needle)` clicks the submenu entry under `topLabel` whose label contains
    `needle`.
- **`test/e2e.mjs`:** step 44 uses the shared helpers (right-click at the default 600,300;
  `waitForSplitLayout` for the pane layout checks) and drops its local copies; step 45 uses the
  shared `viewInfo` and keeps its own full-screen Escape helpers, which no other file uses.
- **`test/advanced-e2e.mjs`:** step 15 uses the same helpers with the right-click at 120,120 and
  `waitForSplitLayout('/split-left', '/split-right')`, drops its local copies and its own
  `Menu.buildFromTemplate` patch, and restores the menu in `finally`. The shared capture still
  builds the real menu with the original builder, so the Advanced step also lets Electron validate
  the menu.
- **Checks (development app, final source):**
  - `npm run test:advanced`: **22/22 steps passed**, exit 0 (MultiView step 10,739 ms; Side By
    Side from the page menu while MultiView is active 2,218 ms; Modes step 1,192 ms; rerun after
    the final step cleanup, which moved the shared layout checks into `waitForSplitLayout`).
  - `npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (AI step 2,993 ms, Vault step
    6,798 ms, Side by Side step 2,706 ms, Escape step 1,224 ms, backup step 2,575 ms). The live
    AI step answered again on this run.
  - `npm run test:unit`: 136 of 136 passed (74 in `test/unit.test.mjs`).
  - After the final step cleanup (`waitForSplitLayout` in the shared helper), the two Side By Side
    steps passed in a focused 3-check run of the copied step code, exit 0 (Side by Side 2,679 ms,
    Escape 1,208 ms).
- **Not checked:** after this final step cleanup the full 47-check `npm run test:e2e` and the
  packaged build were not rerun (the packaged run in section 1ac used the earlier step code with
  the same checks); the real-network YouTube probe from section 1x was not rerun (no application
  code changed).

## 1ac. Packaged rebuild with the Side By Side module refactor, full-screen change and 22-step suite (December 23, 2026)

The packaged app in `dist` was rebuilt from the final source (after sections 1y-1ab), and the
Advanced Mode and main end-to-end suites were rerun against the packaged build. No application
source changed; only build artifacts and documentation.

- **Builds (all exit 0):** `npm run dist`, `npm run portable`, `npm run standalone` and
  `python scripts/make-clean-zip.py` (zip check passed). Signing was skipped (no certificate is
  configured, as before).
- **Artifacts (December 23, 2026, 13:19-13:25 local time):**
  - `dist/win-unpacked/resources/app.asar`: 63,415,048 bytes, SHA-256
    `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f`; the portable folder has
    the same asar.
  - `dist/Install Satrine.exe`: 140,909,533 bytes, SHA-256
    `c0f064210de124663ab62dd77673be1367e159ebf90693144b9f8b8c74444a44`.
  - `dist/Satrine-Browser-1.5.0.zip`: 140,901,196 bytes, SHA-256
    `417b6088342d0f16e98db09d08e1da2ac793e7e0623d601fbc1a7ee7f855c898`;
    `dist/Satrine-Portable-1.5.0-win-x64.zip`: 184,099,048 bytes, SHA-256
    `3a62742e8a36973e6adc7175bdb6a8a4b2cb664feeeb986c7991e91a725bbd48`;
    `dist/Satrine-Standalone-1.5.0-win-x64.exe`: 123,407,505 bytes, SHA-256
    `e72ca3e9248baa2e6b4b56972f84cc689d942bf09b8da0753cb8e9c3b9623ee5`.
- **Content check (`app.asar`, 2,367 entries, no `test/` files):** `main.js`,
  `lib/side-by-side-main.js`, `preload.js` and `app/renderer.js` inside match the source files
  byte for byte. `main.js` contains `htmlFullscreenTab` and `require('./lib/side-by-side-main')`;
  `lib/side-by-side-main.js` (7,087 bytes) contains `fullscreenId` and no `refresh(` helper.
- **Packaged Advanced Mode end-to-end** (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe"
  npm run test:advanced`): **22/22 steps passed**, exit 0 (MultiView step 10,645 ms, Side By Side
  from the page menu 2,292 ms, Modes 1,151 ms).
- **Packaged end-to-end** (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run
  test:e2e`): **ALL 47 E2E CHECKS PASSED**, exit 0 (AI step 2,581 ms, Vault step 6,733 ms,
  Restore to default 756 ms, Side by Side step 2,567 ms, Escape step 1,218 ms, backup step
  2,641 ms).
- **Standalone smoke test (`npm run test:standalone`):** **STANDALONE SMOKE TEST PASSED**, exit 0,
  on the rebuilt `dist/Satrine-Standalone-1.5.0-win-x64.exe` (Tor connected, link opened, the
  default browser pointed to the copied exe, the second launch handed off and exited, the registry
  was restored and the temp folder was removed).
- **Not checked on the rebuilt artifacts:** the real-network YouTube probe from section 1x. The
  earlier results for the other suites in the section 1 table describe the previous 1.5.0 build
  (03:07). The installer default-folder check and the other packaged end-to-end scripts were run
  afterwards and passed (sections 1ad and 1ae); the portable folder end-to-end run passed later
  on the second build (section 1af).

## 1ad. Installer default-folder check on the rebuilt 1.5.0 installer (December 23, 2026)

`npm run test:installer` ran on the rebuilt `dist/Install Satrine.exe` (140,909,533 bytes,
SHA-256 `c0f064210de124663ab62dd77673be1367e159ebf90693144b9f8b8c74444a44`) after the packaged
runs in section 1ac. No application source or test files changed in this step.

- **Result:** exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  `INSTALLER DEFAULT FOLDER CHECK PASSED`. The build stays installed for the current user at
  `%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe`.
- **Install:** `Install Satrine.exe /S` with no `/D` switch installed over the earlier 1.5.0 build
  in the default per-user folder (installed `app.asar` SHA-256 was
  `8109ee11b78929002e695f30a5b21cbc0d846f37317546d82b34019e150a7449` before and
  `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f` after, equal to the built
  asar).
- **Checks that passed (38):** installed files and bundled Tor and VPN engines; installed
  `app.asar` hash equals the built asar; New Tab and Welcome slogan and brand line copy; exe
  version info (ProductName and FileDescription `Satrine Browser`, CompanyName `Satrine`,
  ProductVersion `1.5.0.0`, FileVersion `1.5.0`); Desktop and Start Menu shortcuts (target,
  working folder, icon); uninstall entry (DisplayName, DisplayVersion `1.5.0`, Publisher,
  UninstallString, QuietUninstallString, DisplayIcon) and the install registry `InstallLocation`;
  launch through the Start Menu shortcut with a temporary data folder (stays running after 11 s
  with a main window, log has `Starting Satrine Browser 1.5.0` and `Satine engine ready: 0
  indexed page(s), 0 in queue.`, no error line); Windows Default apps registration and open
  command; clean close (`CloseMainWindow`) with no installed Satrine, Tor or VPN process left;
  temporary data folder removed.
- **Later:** the section 1ah rebuild installed over this copy; the default folder now holds that
  build's `app.asar` (`354b5232…439e`, section 1ai).

## 1ae. Other packaged end-to-end scripts on the rebuilt 1.5.0 build (December 23, 2026)

After the installer check in section 1ad, the other packaged end-to-end scripts ran against the
rebuilt `dist/win-unpacked/Satrine Browser.exe` with `SATRINE_E2E_EXE` set. All five passed with
exit 0, and no application source or test files changed.

- **Quick Shortcuts** (`npm run test:quick-links`): **10/10 steps passed**, 19 s (first-run step
  427 ms, manage shortcuts 3,351 ms, restart 2,864 ms, listed Gmail provider with automatic
  sign-in detection 3,083 ms).
- **Satine search engine** (`npm run test:satine`): **9/9 steps passed**, 11 s (local crawl
  1,007 ms, dashboard test search 364 ms, results page 1,104 ms, restart 2,913 ms, clear index
  496 ms).
- **Welcome launch paths** (`npm run test:welcome`): **5/5 steps passed**, 13 s over three
  launches (link launch skips Welcome 3,549 ms; first normal launch shows Welcome once 916 ms;
  bookmark, history and consented saved-password import 2,418 ms; Start browsing turns Welcome
  into a New Tab 1,867 ms; second normal launch skips Welcome 2,297 ms).
- **Remember Me restart** (`npm run test:remember`): **3/3 steps passed**, 11 s over three app
  starts (session cookies kept across a forced restart 5,413 ms; Remember Me off keeps cookies
  until the next start 1,766 ms; next start removes untrusted session cookies and keeps the
  trusted site 2,432 ms).
- **New Tab overflow** (`node test/newtab-overflow.mjs`): **25 of 25 checks passed**, 3 s
  (`NEWTAB_OVERFLOW_FAILS=0`, `window: packaged build`; the current script reports 25 checks, while
  earlier sections record 29 of 29 for older builds). At 1365 px and 560 px the
  real history names stay inside the Recently Visited card (worst overhang 0.0 px), long names
  use an ellipsis and the 120-character cap, cards do not overlap, the page has no horizontal
  overflow, an HTML-looking title stays text, tooltips match, the long download name wraps,
  focus stays at least 18.9 px from the clip edge, and the cards sit side by side at 1365 px and
  stack in one column at 560 px.
- **Not checked:** the real-network YouTube probe from section 1x. The portable folder
  end-to-end run passed later on the second build (section 1af). The earlier results for these
  five scripts in the section 1 table describe the previous 1.5.0 build (03:07).

## 1af. Second packaged rebuild; standalone smoke and portable folder end-to-end checks (December 23, 2026)

The installer, portable zip and standalone exe were built again from the current source (the app
source files were last changed at 12:58, before the first rebuild in section 1ac). No application
source changed; `test/e2e.mjs` changed only to handle portable mode in the update step (below).
The app inside the new build is byte-identical to the first rebuild.

- **Builds (all exit 0, 14:15:59-14:22:19 local time):** `npm run dist`,
  `python scripts/make-clean-zip.py`, `npm run portable`, `npm run standalone`. Signing was
  skipped (no certificate is configured).
- **Artifacts:**
  - `dist/win-unpacked/resources/app.asar` and the portable folder's `app.asar`: 63,415,048
    bytes, SHA-256 `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f` (same as
    section 1ac).
  - `dist/Install Satrine.exe`: 140,909,599 bytes, SHA-256
    `f5460ba35d2458bc0cbaac35fe62a4430683ffa59cc8968bd3ae8edffe700eef`.
  - `dist/Satrine-Browser-1.5.0.zip`: 140,901,258 bytes, SHA-256
    `1d8b5c515a3b1c56b4883f5cdc2b719dfafce8862543624e8db9dacda0bd1c0c` (holds this installer and
    `README.txt`).
  - `dist/Satrine-Portable-1.5.0-win-x64.zip`: 184,099,048 bytes, SHA-256
    `e882e55bd4cf2de32c4a4806bdc504635c1f9c4206da4c71a954bf15ebd97316` (371 entries, zip
    integrity check passed, holds the same `app.asar` and `portable.flag`, no data folders).
  - `dist/Satrine-Standalone-1.5.0-win-x64.exe`: 123,407,505 bytes, SHA-256
    `e5edfa2abe99eadd2db526bf1b111f5ff138f9f601965c342b4314712bbab725`.
  - `dist/win-unpacked/Satrine Browser.exe` and the portable folder exe: 250,990,080 bytes,
    SHA-256 `057ed9092eb9abb0770fc782c17b4d760dea3664c74c0732a9b1691b92b33459`.
- **Content check (`app.asar`, 2,367 entries, no `test/` files):** `main.js`,
  `lib/side-by-side-main.js`, `preload.js` and `app/renderer.js` inside match the source files
  byte for byte; `main.js` contains `htmlFullscreenTab` and `require('./lib/side-by-side-main')`;
  `lib/side-by-side-main.js` (7,087 bytes) contains `fullscreenId`.
- **Standalone smoke test (`npm run test:standalone`):** **STANDALONE SMOKE TEST PASSED**, exit 0,
  on the new `dist/Satrine-Standalone-1.5.0-win-x64.exe` (source exe copied to a temp folder;
  `SatrineData`, `Downloads` and `tor-data` created next to it; Tor connected on
  127.0.0.1:19050; the link opened in a tab; default-browser registration pointed to the copied
  exe; a second launch handed its link to the first window and exited; the app closed, the
  registry was restored and the temp folder was removed).
- **Portable folder end-to-end:** `SATRINE_E2E_EXE="dist/Satrine-Portable-1.5.0-win-x64/Satrine Browser.exe"`
  `SATRINE_E2E_PORTABLE=1 npm run test:e2e`.
  - **First run: failed** (exit 1) at step 40, "Settings search, categories and signed updates
    work": after the signed update download passed its security check, the test expected a
    Settings Install update button (`Install is offered only after the security check passes`),
    but portable mode deliberately cannot install in place. The Settings panel and the update
    bar say "Automatic install is not available in portable mode" and offer no Install button
    (also stated in `README.md`).
  - **Test fix (`test/e2e.mjs` only, no app code):** in portable mode the test now checks that
    Settings and the update bar explain how to run the downloaded installer by hand, that there
    is no Settings Install button and no bar Install button, and that `installSupported` is
    false. The packaged and development branches were left as they were; the packaged branch
    passed in the run below.
  - **Second run: ALL 47 E2E CHECKS PASSED**, exit 0 (4 min 8 s; update step 2,704 ms, Side By
    Side 2,910 ms, Escape 1,218 ms, backup and restore 2,960 ms). The test removed `SatrineData`
    and `Downloads` from the portable folder after the pass; `portable.flag` stays.
- **Packaged end-to-end** (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e`):
  **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 53 s; update step 4,634 ms, Side By Side 3,278 ms,
  Escape 1,465 ms, backup and restore 3,645 ms) on the new `win-unpacked` exe, so the packaged
  branch of the changed step is verified too. A first attempt stopped before step 1 with
  `electron.launch: Timeout 60000ms exceeded` (the app log showed a slow first start of the new
  exe); the retry above passed all 47 checks.
- **Known wording issue (not changed then):** in portable mode, the toast after the Settings
  Download update button still said "Update downloaded and checked. You can install it now."
  (`app/renderer.js` line 3063), while the panel and bar say install is not available in portable
  mode. App code was not changed in this rebuild; the portable test checked the panel and bar
  text. Fixed later in section 1ah (the toast now uses the portable wording, and the test checks
  it).
- **Not checked on the second build:** the installer default-folder check was not rerun on the
  new installer (same `app.asar`; the section 1ad app stays installed), the other packaged
  scripts from sections 1ae and 25 were not rerun (same `app.asar`), the development branch of
  the changed step was not rerun on the development app, and the real-network YouTube probe from
  section 1x was not rerun. **Later:** the section 1ah rebuild replaced this copy in the default
  folder (installed `app.asar` is now `354b5232…439e`, section 1ai), and the development app
  full end-to-end suite passed later with the changed step (section 1aj).

## 1ag. Side By Side helper cleanup (December 23, 2026)

Review of `test/side-by-side-helpers.mjs` from section 1ab: the helper was simplified and no
application code changed. Both Side By Side steps keep every check they had before.

- **Helper (`test/side-by-side-helpers.mjs`, 6,985 bytes, 117 lines; was 7,319 bytes, 119 lines):**
  - `resetPageMenu()` was cut. `rightClickPage()` now clears the recorded page menu itself before
    it sends the right-click, which is the same order the steps used before.
  - The unused `globalThis.__sxsBuiltMenu` handle was dropped. The real menu is still built with
    the original `Menu.buildFromTemplate`, so Electron still validates the template.
  - The captured menu keeps only the item labels and the submenu entries' labels and click
    handlers; the never-read `type` fields and top-level `click` handlers were dropped.
    `viewInfo` no longer repeats its default values in the catch blocks.
  - `menuSubmenu()` was renamed to `sideBySideSubmenu()` and, with `clickSubmenu(needle)`, reads
    and clicks the **Side By Side** submenu directly. Every caller used that entry, so the extra
    label argument was removed.
  - `rightClickPage(part, x = 600, y = 300)` takes the click coordinates directly (the MultiView
    step still right-clicks at 120,120).
  - The helper returns 8 functions (was 9): `viewInfo`, `slotInfo`, `waitForSplitLayout`,
    `capturePageMenu`, `restorePageMenu`, `rightClickPage`, `sideBySideSubmenu`, `clickSubmenu`.
- **Callers:** `test/e2e.mjs` step 44 drops three `resetPageMenu()` calls, uses
  `sideBySideSubmenu()` and drops the label arguments; `test/advanced-e2e.mjs` step 15 uses
  `sideBySideSubmenu()`, drops the label arguments and passes 120, 120 directly. Step 45 still
  uses the shared `viewInfo`. The assertion and wait counts are unchanged: step 44 has 28
  assertions and 19 waits, step 15 has 9 assertions and 9 waits, and `waitForSplitLayout` keeps
  all 8 layout assertions.
- **Same checks:** step 44 still checks the page menu entries (Open a New Tab on the Right, the
  other tab by title, no Stop before a split), the split state and active tab, the shared layout
  checks (equal pane widths and heights, page area edges, 6 pixel gap), the visible divider and
  both loaded pages, focus in the right pane and the address bar, Stop Side by Side and the single
  page filling the page area, Open a New Tab on the Right (focus, navigation, equal halves), the
  HTML5 full-screen video covering the title bar and toolbar, the hidden divider, Escape and the
  restored split, a normal new tab ending the split, and the clean New Tab. Step 15 still checks
  the MultiView pane positions, the page menu entries, split state (`leftId`, `rightId`,
  `fullscreenId: null`), the active tab, MultiView off with its bar hidden, the shared layout
  checks, both loaded pages, and the tab close cleanup. Sections 1z and 1aa list these checks in
  full.
- **Runs (development app, final source):**
  - `npm run test:advanced`: **22/22 steps passed**, exit 0 (step 15 2,484 ms, MultiView step
    11,003 ms, Modes step 1,229 ms).
  - `npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (step 44 2,593 ms, step 45
    1,224 ms; the live AI step passed in 2,979 ms).
  - `npm run test:unit`: 136 of 136 passed.
- **Not checked:** the packaged build was not rerun after this test-only cleanup (section 1af ran
  the same steps with the earlier helper and the same checks); the real-network YouTube probe was
  not rerun.

## 1ah. Portable update toast fix and rebuild (December 23, 2026)

In portable mode, the toast after the Settings **Download update** button still said "Update
downloaded and checked. You can install it now." although in-place install is not available. The
wording was fixed in `app/renderer.js`, the test now checks the toast, and the installer,
portable zip and standalone exe were rebuilt from the changed source.

- **App fix (`app/renderer.js` only):** two constants near the update state, `UPDATE_TOAST_NORMAL`
  ("Update downloaded and checked. You can install it now.") and `UPDATE_TOAST_PORTABLE` ("Update
  downloaded and checked. Automatic install is not available in portable mode; run the downloaded
  installer yourself."). In `runUpdateAction('update-download')` the success toast uses
  `UPDATE_TOAST_PORTABLE` when `state.updates.installSupported === false` and `UPDATE_TOAST_NORMAL`
  otherwise. The update-bar download path uses the same `UPDATE_TOAST_PORTABLE` constant; its
  portable text is unchanged. `app/renderer.js` keeps CRLF line endings.
- **Test (`test/e2e.mjs` step 40, "Settings search, categories and signed updates work"):** waits
  for the download result toast after the Settings Download update button and checks it. Portable
  mode: the toast matches the portable text and does not contain "You can install it now.".
  Packaged and development runs: the toast is exactly "Update downloaded and checked. You can
  install it now.". Step 40 now has 54 `assert.` checks and 19 `waitFor` calls (was 50 and 18): 1
  wait and 1 assertion are common, 2 assertions run only in portable mode and 1 only in packaged
  and development mode.
- **Builds (all exit 0, 15:20:54-15:27:15 local time):** `npm run dist` (47 s),
  `python scripts/make-clean-zip.py` (3 s), `npm run portable` (35 s), `npm run standalone`
  (296 s). Signing was skipped (no certificate is configured).
- **Artifacts (changed from section 1af):**
  - `dist/win-unpacked/resources/app.asar` and the portable folder's `app.asar`: 63,415,302
    bytes, SHA-256 `354b523248de357d1329ac4eb7e61c4b30be4467cad2c68ae09f54ed1cad439e` (was
    63,415,048 bytes, `2a06b9b6…780f`).
  - `dist/Install Satrine.exe`: 140,909,753 bytes, SHA-256
    `6b2e891bae10cff007684f198474b3a08ad127d8f31dbda54f4a3df78ac283d3` (was 140,909,599 bytes,
    `f5460ba3…700eef`).
  - `dist/Satrine-Browser-1.5.0.zip`: 140,901,440 bytes, SHA-256
    `2513660f68616cacfdc5804692e07887d72dc2fc922fe07f62e1600f9dd7a419`; holds this installer
    (hash inside matches `dist/Install Satrine.exe`) and `README.txt`.
  - `dist/Satrine-Portable-1.5.0-win-x64.zip`: 184,099,284 bytes, SHA-256
    `69c218f0fffdd4f4537f8eebda6d6065164351de64bf02deffdc4f95041263a3` (371 entries, zip
    integrity check passed, holds the same `app.asar` and `portable.flag`, no data folders).
  - `dist/Satrine-Standalone-1.5.0-win-x64.exe`: 123,418,874 bytes, SHA-256
    `bf51b8625667647bba8522648ec8a276a704a329986f52ff1d9de7c99606e14b` (was 123,407,505 bytes,
    `e5edfa2a…b725`).
  - `dist/win-unpacked/Satrine Browser.exe` and the portable folder exe: 250,990,080 bytes,
    SHA-256 `35b7e387710d429195a5a3dffdce8f5e33767077d035aa4697e43116d3a034bf` (was
    `057ed909…3459`).
- **Content check (`app.asar`, 2,367 entries, no `test/` files):** `app/renderer.js` (505,526
  bytes), `main.js`, `preload.js` and `lib/side-by-side-main.js` inside match the source files
  byte for byte; the packaged renderer holds `UPDATE_TOAST_PORTABLE` and no direct old toast
  literal.
- **Unit tests (`npm run test:unit`):** 136 of 136 passed, exit 0.
- **Portable folder end-to-end:** `SATRINE_E2E_EXE="dist/Satrine-Portable-1.5.0-win-x64/Satrine Browser.exe"`
  `SATRINE_E2E_PORTABLE=1 npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 36 s;
  update step 2,262 ms, Side By Side 2,976 ms, Escape 1,201 ms, backup and restore 2,491 ms). The
  update step passed with the new toast checks; the test removed `SatrineData` and `Downloads`
  from the portable folder after the pass; `portable.flag` stays.
- **Standalone smoke test (`npm run test:standalone`):** **STANDALONE SMOKE TEST PASSED**,
  exit 0, 53 s, on the new `dist/Satrine-Standalone-1.5.0-win-x64.exe` (source exe copied to a
  temp folder; `SatrineData`, `Downloads` and `tor-data` created next to it; Tor connected on
  127.0.0.1:19050; the link opened in a tab; default-browser registration pointed to the copied
  exe; a second launch handed its link to the first window and exited; the app closed, the
  registry was restored and the temp folder was removed).
- **Packaged end-to-end (`SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e`):**
  **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 35 s; update step 2,296 ms, Side By Side 2,639 ms,
  Escape 1,202 ms, backup and restore 2,629 ms). This checks the non-portable toast text.
- **Not checked in this step:** the installer default-folder check and the development app
  end-to-end suite were run later (sections 1ai and 1aj); the other packaged scripts from
  sections 1ae and 25 were not rerun, the development app Advanced Mode suite was not rerun
  after the renderer toast fix (run later, section 1ak), and the real-network YouTube probe from
  section 1x was not rerun.

## 1ai. Installer default-folder check on the portable-toast installer (December 23, 2026)

The requested installer SHA-256 `f5460ba3…700eef` was the second build from section 1af. The
rebuild for the portable update toast fix (section 1ah) replaced `dist/Install Satrine.exe` with
SHA-256 `6b2e891b…c283d3` (140,909,753 bytes), and no copy of the section 1af installer remained.
The check therefore ran on the current `dist/Install Satrine.exe` (the section 1ah build). No
application source or test files changed in this step.

- **Command:** `npm run test:installer` (default per-user folder check).
- **Installer:** `dist/Install Satrine.exe`, 140,909,753 bytes, SHA-256
  `6b2e891bae10cff007684f198474b3a08ad127d8f31dbda54f4a3df78ac283d3`; built `app.asar` SHA-256
  `354b523248de357d1329ac4eb7e61c4b30be4467cad2c68ae09f54ed1cad439e` (section 1ah).
- **Result:** exit 0 (53 s; 15:46:26-15:47:19 local time), `INSTALL_CHECK_PASS=38`,
  `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`. The build stays installed for
  the current user at `%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe`.
- **Install:** `Install Satrine.exe /S` with no `/D` switch installed over the section 1ad copy in
  the default per-user folder. Installed `resources\app.asar` SHA-256 was
  `2a06b9b69072761ad4086424e8522d8a125fd000cb2adaaee178e0f85a23780f` before and
  `354b523248de357d1329ac4eb7e61c4b30be4467cad2c68ae09f54ed1cad439e` after, equal to the built
  asar. After the run the installed `Satrine Browser.exe` SHA-256 was
  `35b7e387710d429195a5a3dffdce8f5e33767077d035aa4697e43116d3a034bf`, the section 1ah exe.
- **Checks that passed (38):** installed files and bundled Tor and VPN engines; installed
  `app.asar` hash equals the built asar; New Tab and Welcome slogan and brand line copy; exe
  version info (ProductName and FileDescription `Satrine Browser`, CompanyName `Satrine`,
  ProductVersion `1.5.0.0`, FileVersion `1.5.0`); Desktop and Start Menu shortcuts (target,
  working folder, icon); uninstall entry (DisplayName, DisplayVersion `1.5.0`, Publisher,
  UninstallString, QuietUninstallString, DisplayIcon) and the install registry `InstallLocation`;
  launch through the Start Menu shortcut with a temporary data folder (stays running after 11 s
  with a main window, log has `Starting Satrine Browser 1.5.0` and `Satine engine ready: 0
  indexed page(s), 0 in queue.`, no error line); Windows Default apps registration and open
  command; clean close (`CloseMainWindow`) with no installed Satrine, Tor or VPN process left;
  temporary data folder removed.
- **Not checked:** the section 1af installer itself (replaced; the check could not be run on it),
  the other packaged scripts from sections 1ae and 25, the development app end-to-end suite (run
  later in section 1aj), the development app Advanced Mode suite (run later in section 1ak), and
  the real-network YouTube probe from section 1x.

## 1aj. Development app end-to-end run after the portable and toast changes (December 23, 2026)

The portable update-install check change (section 1af) and the download toast fix (section 1ah)
changed step 40 for non-portable runs. The full suite ran on the development app
(`npm run test:e2e`, with no `SATRINE_E2E_EXE` and no `SATRINE_E2E_PORTABLE`), so step 40 ran its
development branch. No application source or test files changed in this step.

- **Result:** **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 50 s; 15:52:12-15:56:02 local time).
- **Development branch of step 40 ("Settings search, categories and signed updates work"):**
  passed in 2,440 ms. After the Settings **Download update** button, the test checks that the
  download toast is exactly "Update downloaded and checked. You can install it now.", that
  Settings offers Install, and that the update bar shows the verified update. A click on the
  bar's update button tries the install step, is refused ("only be installed from the installed
  version") and the bar keeps **Try install again**.
- **Other step timings:** Side By Side 2,988 ms, Escape 1,424 ms, backup and restore 2,985 ms.
  The live AI step passed in 2,586 ms on the first attempt.
- **Not checked:** the development app Advanced Mode suite (`npm run test:advanced`) was last
  run before the renderer toast fix (section 1ag) and was not rerun here (run later, section
  1ak); the other packaged scripts from sections 1ae and 25 and the real-network YouTube probe
  from section 1x were not rerun.

## 1ak. Development app Advanced Mode suite run after the toast fix (December 23, 2026)

The download toast fix (section 1ah) changed `app/renderer.js`. The Advanced Mode suite
(`npm run test:advanced`, with no `SATRINE_E2E_EXE`) then ran on the development app, so all 22
steps cover the current source after the toast fix. No application source or test files changed
in this step.

- **Result:** **Advanced E2E: 22/22 steps passed**, exit 0 (2 min 0 s; 18:17:49-18:19:49 local
  time), with no renderer errors logged.
- **Step timings:** First-run setup 746 ms, routing to direct 356 ms, Control Center and the 15
  tool panels 3,311 ms, Site Control Center 1,761 ms, Tracker Intelligence 33,051 ms (the longest
  step), Tab Command 6,465 ms, Bookmark Intelligence 5,687 ms, Cookie Control 5,729 ms, Extension
  Permissions 729 ms, Interface Architect 6,506 ms, Performance Profiles 1,026 ms, Smart
  Containers 4,728 ms, Universal Display 2,392 ms, MultiView 11,034 ms, Side By Side from the
  page menu while MultiView is active 2,356 ms, Session Vault 5,593 ms, Quick Commands 6,007 ms,
  Media Studio 6,535 ms, Connection Inspector 2,257 ms, Modes 1,240 ms, Satrine Features settings
  section 4,617 ms, restart and data persistence 3,943 ms.
- **Clean-up:** the test removed its temporary `satrine-adv-e2e-*` folder after the pass, and no
  Satrine process was left running.
- **Not checked:** the packaged build was not rerun with the Advanced Mode suite after the toast
  fix (the packaged Advanced Mode suite last ran on the section 1ac build, before the toast fix;
  the section 1ah rebuild ran the end-to-end suite, which checks the packaged toast text, and the
  standalone smoke test); the other packaged scripts from sections 1ae and 25 and the real-network
  YouTube probe from section 1x were not rerun. **Later:** the packaged Advanced Mode suite ran
  on the rebuilt section 1al build, which includes the toast fix and the tool tab change
  (section 1al).

## 1al. Advanced Control Center tool tabs: all 15 tools visible (December 23, 2026)

The tool tab bar at the top of the Advanced Control Center and every tool panel used to be one
horizontal line with `overflow-x: auto`, so tools 06–15 needed sideways scrolling. The bar is now
a wrapping grid of tabs, so all 15 tools are on screen at once, every tab has a tooltip that
explains what the tool does, and a help line under the tabs shows the same explanation for the
tab under the mouse or with keyboard focus. The tabs, help line and panel header explanation
also have their own readable light colors in the Light theme.

- **App change:**
  - `app/advanced.css`: `.adv-tabs` is a grid (`repeat(auto-fill, minmax(176px, 1fr))`) with
    wrapped rows and no `overflow-x`. Tabs are tiles with a number badge (`.adv-tab-no`), a name
    (`.adv-tab-name`, with ellipsis protection), a hover and focus-visible style, and the same
    accent highlight for the active tool.
  - `app/advanced.js` (`frame()`): each tab shows its number and name in two spans. Its `title`
    tooltip is "NN Tool name — explanation" and uses the same description as the panel header
    (for example "01 Site Control Center — Website permissions, privacy, security and
    accessibility settings for each website."). A help line (`#adv-tab-help`, `.adv-tab-help`)
    sits under the tabs and starts with "Point to or focus a tool tab to see what that tool
    does." `updateTabHelp()` replaces that text with "NN Tool name: explanation" for the tool
    tab that has keyboard focus, or else the one under the mouse, and the listeners for
    `mouseover`, `mouseout`, `focusin` and `focusout` in `attach()` keep it current.
  - `app/advanced.css` (Light theme): `body[data-theme="light"]:not(.high-contrast)` rules give
    the tab strip, tab buttons, number badges, active tab, help line and panel header title and
    explanation dark-on-light colors (inactive tab `#1b3050` on `#f4f8fb`, active tab `#0b3355` on
    `#d9ecfb`, numbers `#8a4b00` and `#0b4a7a`, header explanation `#526579`, help line `#3d5568`
    on `#f2f6f9`).
  - `app/renderer.js`: removed the code that saved and restored the tab bar's horizontal scroll
    position on redraws (the bar no longer scrolls sideways). `app/renderer.js` keeps CRLF line
    endings.
- **Audit fixes (same change):** an audit of the first version of this change found three gaps,
  all fixed before the final build: (1) in the Light theme the white dialog card showed the dark
  tab tiles with low contrast (inactive tabs 1.82:1, active tab 1.17:1), fixed by the Light theme
  rules above; (2) the explanations were hover-only (tooltip), fixed by the help line that also
  follows keyboard focus; (3) the layout checks ran only at the 1380 px window, fixed by a
  980 × 720 window check in step 3. The rest of the tool panel body (cards, sections, hints)
  keeps its earlier colors in the Light theme and was not changed.
- **Tests:**
  - `test/advanced-e2e.mjs`: new `tabBarInfo` and `tabContrast` helpers and more checks in
    step 3. On the Control Center and on each of the 15 tool panels the step checks that the tab
    bar has no sideways overflow (`scrollWidth <= clientWidth`, computed `overflow-x: visible`),
    the tabs wrap into rows, all 15 tabs stay inside the bar, dialog and window, every tab has a
    clickable size, no tab name is cut off, exactly one tab is marked current, the panel header
    names the open tool, and each tab tooltip equals the panel header explanation. The step also
    checks the help line: default hint text, hover on the Tracker Intelligence tab shows "02
    Tracker Intelligence: " with its explanation, keyboard focus on the Cookie Control tab shows
    "05 Cookie Control: " with its explanation, and after blur and moving the mouse away the
    hint returns. In the Light theme the step checks the WCAG contrast (at least 4.5:1, from the
    computed colors over the real backgrounds) of the inactive tab, the current tab, both number
    badges, the panel header explanation and the help line, then restores the theme. In a
    980 × 720 window it checks that all 15 tabs remain, there is no sideways overflow, all tabs
    stay inside the bar and window, no name is cut off and the tabs wrap into more rows than at
    1380 px, then restores the window bounds.
  - `test/e2e.mjs` (axe-core step): checks that the 15 Advanced tool tabs fit the bar without
    sideways scrolling, stay inside the bar, and each has an explanation tooltip.
  - `test/advanced.test.mjs`: static checks for the grid rule (no `overflow-x: auto` or
    `scroll`), the tooltip text, the number and name spans, the help line wiring and the Light
    theme rules. The test count stays 136.
- **Layout measured on the development app (from screenshots):** at the 1380 px window, the wide
  Control Center dialog shows 6 columns × 3 rows with 177 px wide tabs and the tool panels show 5
  columns × 3 rows (185 px tabs); at the 980 px window, 4 columns × 4 rows (220 px tabs). No tab
  name is cut off at either width and there is no sideways scroll. In the Light theme the white
  dialog card showed the tabs as light tiles with dark navy text, a blue-bordered light blue
  current tab, amber numbers and a blue-gray help line; the Control Center home showed the hint
  "Point to or focus a tool tab to see what that tool does." under the tabs, and a tool panel
  showed its tool's explanation in the help line.
- **Results on the development app (final source):**
  - `npm run test:unit`: 136 of 136 passed, exit 0.
  - `npm run test:advanced`: **22/22 steps passed**, exit 0 (2 min 0 s; 19:30:43-19:32:43 local
    time; Control Center and the 15 tool panels step 4,602 ms, MultiView 10,879 ms, Side By Side
    from the page menu while MultiView is active 2,257 ms, Modes 1,194 ms, Tracker Intelligence
    33,128 ms, restart 3,655 ms). Earlier runs on this change: the first version passed 22/22 in
    3 min 18 s (18:38:03-18:41:21, step 3,395 ms) after one failed attempt on a missing `name`
    field in the new test helper; then, with the audit fixes, one attempt failed because the
    help line kept the hovered tab while another tab had keyboard focus (focus now wins in
    `updateTabHelp`), and the rerun passed.
  - `npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (4 min 16 s; 19:33:04-19:37:20;
    axe-core step with the new tab checks 5,570 ms, Tor 8 ms, the live AI step 2,161 ms, update
    step 2,615 ms, Side by Side 3,053 ms, Escape 1,417 ms, backup and restore 2,997 ms).
- **Builds (all exit 0, 19:37:51-19:45:39 local time, the final build with the audit fixes):**
  `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable`, `npm run standalone`.
  Signing was skipped (no certificate is configured). The first build of this change ran
  18:46:15-18:53:40.
- **Artifacts (changed from the first build of this section; in parentheses the first build's
  values):**
  - `dist/win-unpacked/resources/app.asar` and the portable folder's `app.asar`: 63,417,371
    bytes, SHA-256 `e524445fb2c7e221480e7f3ee7c4272880b8b3f02469888e359dc0bad932b115` (first
    build 63,414,891 bytes, `80f377a7…4d70`; before this change 63,415,302 bytes,
    `354b5232…439e`).
  - `dist/Install Satrine.exe`: 140,909,833 bytes, SHA-256
    `cc165e61faed410a3c83b5f10eb492b10fc0a528a4f8676b4d48075d104d9b5d` (first build 140,909,665
    bytes, `d3e2dad9…f3eb`).
  - `dist/Satrine-Browser-1.5.0.zip`: 140,901,478 bytes, SHA-256
    `351f0d207bcd591639327dccb219b839cdb7ebff5ff823fdf656f218dce69117`; holds this installer
    (SHA-256 inside matches `dist/Install Satrine.exe`) and `README.txt`.
  - `dist/Satrine-Portable-1.5.0-win-x64.zip`: 184,100,165 bytes, SHA-256
    `d9a568115bfb1639c24d94e686e9bed7a9f9ad7a475d647b186c8b585e72faf4` (371 entries, zip
    integrity check passed, holds `portable.flag`, no data folders).
  - `dist/Satrine-Standalone-1.5.0-win-x64.exe`: 123,396,015 bytes, SHA-256
    `f8da1aba0bdfec138ed9a5135a71bf82479413539d32827560533cbde22646f1` (first build 123,403,845
    bytes, `30c74d13…0c6f`).
  - `dist/win-unpacked/Satrine Browser.exe` and the portable folder exe: 250,990,080 bytes,
    SHA-256 `da471dd3cc45440f1269e3357f177620e7fdcd01bb4ffb9de950bdbd52818f8e` (first build
    `cc957d53…9d95`).
- **Content check (`app.asar`, 2,367 entries, no `test/` files):** `app/advanced.js` (64,016
  bytes), `app/advanced.css` (22,029 bytes), `app/renderer.js` (504,115 bytes), `main.js`,
  `preload.js`, `app/advanced-r1.js` and `lib/side-by-side-main.js` inside match the source files
  byte for byte. The packaged CSS holds the grid tab rule with no `overflow-x` on `.adv-tabs`,
  the `.adv-tab-help` rule and the Light theme rules for the tabs and the help line; the packaged
  `advanced.js` holds the tab tooltip, the number and name spans, `#adv-tab-help`, `updateTabHelp`
  and the focus-before-hover order; the packaged renderer no longer holds the tab scroll code.
- **Packaged checks on the new build:**
  - `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:advanced`:
    **22/22 steps passed**, exit 0 (2 min 5 s; 19:45:39-19:47:44; step 4,695 ms, MultiView
    11,103 ms, Side By Side from the page menu while MultiView is active 2,271 ms, Modes
    1,196 ms, Tracker Intelligence 33,010 ms, restart 3,700 ms).
  - `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e`: **ALL 47 E2E
    CHECKS PASSED**, exit 0 (3 min 11 s; 19:47:44-19:50:55; axe-core step 6,021 ms, Tor 8 ms, the
    live AI step 2,214 ms, update step 2,698 ms, Side by Side 3,123 ms, Escape 1,451 ms, backup
    and restore 3,103 ms).
  - `npm run test:standalone`: **STANDALONE SMOKE TEST PASSED**, exit 0, 1 min 27 s
    (19:55:31-19:56:58), on the new `dist/Satrine-Standalone-1.5.0-win-x64.exe` (source exe copied
    to a temp folder; `SatrineData`, `Downloads` and `tor-data` created next to it; Tor connected
    on 127.0.0.1:19050; the link opened in a tab; default-browser registration pointed to the
    copied exe; a second launch handed its link to the first window and exited; the app closed,
    the registry was restored and the temp folder was removed). The first attempt on this final
    build passed.
  - Portable folder end-to-end:
    `SATRINE_E2E_EXE="dist/Satrine-Portable-1.5.0-win-x64/Satrine Browser.exe"`
    `SATRINE_E2E_PORTABLE=1 npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 58 s;
    19:51:14-19:55:12; axe-core step with the new tab checks 6,136 ms, Tor 6 ms, the live AI
    step 2,196 ms, update step 2,417 ms, Side by Side 3,225 ms, Escape 1,417 ms, backup and
    restore 3,100 ms); the first attempt on this final build passed, and the test removed
    `SatrineData` and `Downloads` from the portable folder after the pass (`portable.flag`
    stays). On the first build of this change the portable folder passed on the third attempt
    (the first timed out after 120 s waiting for Tor, the second stopped on the external free-AI
    translation step).
  - `npm run test:installer`: **not run on this final build.** The check started at 19:56:59
    and stopped at once with "Close Satrine Browser before this check (6 process(es) are
    running)": the installed Satrine Browser was open on the desktop — the user started it from
    Explorer at 19:43:02 and opened more tabs at 19:44:44 and 19:50:38 — and the running app was
    left alone. The installed copy therefore stays the first build of this section: installer
    `d3e2dad9…f3eb`, installed `app.asar` `80f377a7…4d70`, installed exe `cc957d53…9d95`, 38 of
    38 checks passed at 19:03:08-19:03:48. The new installer `dist/Install Satrine.exe`
    (`cc165e61…9b5d`) is built but not installed yet; close Satrine and run
    `npm run test:installer` to install it over the current copy and check it.
- **Not checked:** the installer default-folder check did not run on the final build (the
  installed app was open; see above), so the installed copy is the earlier build of this
  section; the other packaged scripts from sections 1ae and 25 (Quick Shortcuts, Satine,
  Welcome, Remember Me and New Tab overflow) were not rerun on this build, and the real-network
  YouTube probe from section 1x was not rerun. **Later:** the installer check ran on the section
  1am build (it includes the audit fixes and the homepage button move) and installed it, so the
  installed copy is no longer the first build of this section (section 1am).

## 1am. Homepage Control Center button moved to the bottom-left corner (December 23, 2026)

> Later change (section 1an): the installer check on the new build with the Yahoo Mail ad
> blocking exception ran and replaced the installed copy, so the installed app is now the
> section 1an build.

The **Control Center** button on the New Tab homepage (Advanced Mode only) used to sit above the
Satrine logo at the top of the page, right-aligned. It now floats in the bottom-left corner of
the New Tab page, opposite the **Appearance / Themes** button in the bottom-right corner. It is
still shown only in Advanced Mode: in Standard Mode and Easy Mode the button is removed from the
page (no box, not in the tab order, and a click on the hidden element does nothing).

- **App change (`app/newtab.html`):**
  - `.adv-home-bar` is now `position: fixed; left: 20px; bottom: 18px; z-index: 5` (was a
    right-aligned bar above the logo); `html.mode-advanced .adv-home-bar { display: flex; }` is
    unchanged, and in every other mode the bar stays `display: none`. A `@media (max-width:
    640px)` rule mirrors the Themes button with `left: 12px; bottom: 12px`. The main window is
    at least 960 px wide, so the 20 px offsets apply there; the 12 px rule applies when the New
    Tab page sits in a narrower Side by Side pane (measured below). MultiView panes never hold
    a New Tab page because they take web tabs only (`isHttpTab` accepts http and https URLs).
  - The `.adv-home-bar` markup moved out of `<main class="shell">` to the end of the page, next
    to `#newtab-themes-button`, so it is a floating corner control like the Themes button. The
    ids, classes, label ("Control Center"), tooltip and accessible name stay the same;
    `app/tab-preload.js` and `main.js` are unchanged.
  - No other app file changed. The rest of the page, the toolbar shield button, the
    **Advanced** menu and the `Ctrl+Shift+E` shortcut work as before.
- **Tests:**
  - `test/e2e.mjs` (Easy Mode, accessibility settings and Help & Support step): the homepage
    button check reads the button box and the Themes button box from the New Tab view with the
    largest viewport (`newTabWideEval`; hidden or inactive New Tab views can come first in the
    webContents list). In Advanced Mode it checks that the bar is `position: fixed`, the button
    is within 40 px of the left and bottom edges, sits in the bottom-left quarter, and does not
    overlap the Themes button; the Easy Mode and Standard Mode checks still require the button
    to be hidden.
  - `test/advanced-e2e.mjs` (Modes step): the homepage button check adds the same left/bottom
    edge and bottom-left corner checks, and `homeButton()` now prefers a New Tab view with a
    non-zero width.
  - `test/advanced.test.mjs`: static checks for the new `.adv-home-bar` fixed rule, the
    `html.mode-advanced .adv-home-bar` rule, and the markup position between `</main>` and
    `#newtab-themes-button`. The test count stays 136.
- **Checked by hand on the development app (screenshots and probes):** in Advanced Mode at the
  1380 × 882 window the button is 152 × 40 px at x = 20 with an 18 px gap below it; the Themes
  button ends on the same bottom line at the right edge. The button opens the Control Center
  (`data-adv-tool="center"`, 15 tool tabs). In Standard Mode and Easy Mode the button has no box
  (0 × 0), cannot take keyboard focus, and a scripted click on it opens no panel. Switching back
  to Advanced Mode brings the button back in the corner. A New Tab screenshot shows the
  bottom-left pill next to the bottom-right Appearance / Themes pill.
  A Side by Side split at the smallest window (962 × 602, content 961 × 601; "Open a New Tab
  on the Right" from the page menu) gives a 478 × 473 px New Tab pane. In that pane the 640 px
  rule applies (bar left 12 px, bottom 12 px; Themes right 12 px, bottom 12 px): with default
  text the Control Center pill is 143 × 38 px at [12..155] and the Themes pill is 178 × 36 px
  at [273..451], a 118 px gap. With large text the gap is 71 px, with extra-large text 38 px,
  and 34 px with high contrast and extra-large text (50 px tall pills). No overlap in any of
  these cases.
- **Results on the development app:**
  - `npm run test:unit`: 136 of 136 passed, exit 0.
  - `npm run test:advanced`: **22/22 steps passed**, exit 0 (2 min 4 s; 20:13:37-20:15:41 local
    time; Modes step 1,277 ms, Control Center and the 15 tool panels step 4,986 ms, MultiView
    10,908 ms, restart 4,057 ms).
  - `npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 32 s; 20:49:37-20:53:09,
    final test code with `newTabWideEval`; axe-core step 5,408 ms, Tor 1,873 ms, the live AI
    step 2,600 ms, Easy Mode and modes step 4,015 ms, update step 2,296 ms, Side by Side
    2,871 ms, Escape 1,223 ms, backup and restore 2,687 ms). An earlier run with the first
    version of the homepage button check also passed all 47 checks (3 min 56 s;
    20:16:44-20:20:40). Earlier attempts in this section: the first attempt stopped at the
    external free-AI step (all free AI services were rate-limited or returned HTTP 403), the
    attempt after the first test helper change stopped at the Tor step (timed out after 90 s
    waiting for the Tor check page), and one run was cut short when the test machine restarted
    (its leftover app processes and temp folder were removed).
- **Builds (all exit 0, 20:21:11-20:27:50 local time):** `npm run dist`, `python
  scripts/make-clean-zip.py`, `npm run portable`, `npm run standalone`. Signing was skipped (no
  certificate is configured).
- **Artifacts (changed from the section 1al final build):**
  - `dist/win-unpacked/resources/app.asar` and the portable folder's `app.asar`: 63,417,667
    bytes, SHA-256 `66ca0d59f54584bad0e23f08d5767e0a4ea8c11a913292b0f0d5db8104d9010b` (was
    63,417,371 bytes, `e524445f…b115`).
  - `dist/Install Satrine.exe`: 140,909,885 bytes, SHA-256
    `78a574d0013fe6dd555f13785b6c24f45eefdb416b40f41d74748cabf83111e3` (was 140,909,833 bytes,
    `cc165e61…9b5d`).
  - `dist/Satrine-Browser-1.5.0.zip`: 140,901,488 bytes, SHA-256
    `211db46e578eeab9a8c450b8197ee4ff0c807cae7d21193908384ff50eaa05e5`; holds this installer
    (SHA-256 inside matches `dist/Install Satrine.exe`) and `README.txt`.
  - `dist/Satrine-Portable-1.5.0-win-x64.zip`: 184,100,241 bytes, SHA-256
    `7c1d5bfe3490869b882fd584117a5892ac29aee2f9e462eef573f53183f2a9c2` (371 entries, zip
    integrity check passed, holds `portable.flag`, no data folders).
  - `dist/Satrine-Standalone-1.5.0-win-x64.exe`: 123,420,511 bytes, SHA-256
    `fb09bd0f2f053e2e87400fecd709f5dbbacd303be5cabfab245051f2c36d8b29` (was 123,396,015 bytes,
    `f8da1aba…46f1`).
  - `dist/win-unpacked/Satrine Browser.exe` and the portable folder exe: 250,990,080 bytes,
    SHA-256 `1a44e160a4a7f0df6abf4c029ac8ca993d64fd79c38b7fe8e0d807a2d2f7fd82` (was
    `da471dd3…8f8e`).
- **Content check (`app.asar`, 2,367 entries, no `test/` files):** `app/newtab.html` (34,343
  bytes), `app/advanced.js` (64,016 bytes), `app/advanced.css` (22,029 bytes), `app/renderer.js`
  (504,115 bytes), `main.js`, `preload.js`, `app/advanced-r1.js` and `lib/side-by-side-main.js`
  inside match the source files byte for byte. The packaged `newtab.html` holds the fixed
  bottom-left `.adv-home-bar` rule, the `html.mode-advanced` show rule, the button markup between
  `</main>` and `#newtab-themes-button`, and no old right-aligned bar rule; the packaged
  `app/tab-preload.js` still binds `newtab-advanced-button`. The tool tab help line, the Light
  theme rules and the grid tab rule from section 1al are still inside.
- **Packaged checks on the new build:**
  - `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:advanced`:
    **22/22 steps passed**, exit 0 (2 min 2 s; 20:27:50-20:29:51; Modes step 1,197 ms, Control
    Center and the 15 tool panels step 4,591 ms, MultiView 10,610 ms, restart 3,688 ms).
  - `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" npm run test:e2e`: **ALL 47 E2E
    CHECKS PASSED**, exit 0 (3 min 8 s; 20:42:38-20:45:47, with the `newTabWideEval` test;
    axe-core step 5,674 ms, Tor 7 ms, the live AI step 2,986 ms, Easy Mode and modes step
    4,250 ms, update step 2,252 ms, Side by Side 3,224 ms, Escape 1,492 ms, backup and restore
    3,168 ms). The first packaged run (20:29:52-20:33:03, 3 min 11 s) also passed all 47 checks
    with the first version of the homepage button check.
  - New Tab overflow check on the packaged exe:
    `SATRINE_E2E_EXE="dist/win-unpacked/Satrine Browser.exe" node test/newtab-overflow.mjs`:
    **PASSED** (`NEWTAB_OVERFLOW_FAILS=0`, exit 0; 25 PASS lines, no FAIL; the 560 px layout,
    long history titles and the long download name stay inside their cards).
  - `npm run test:standalone`: **STANDALONE SMOKE TEST PASSED**, exit 0, 51 s
    (20:35:47-20:36:38), on the new `dist/Satrine-Standalone-1.5.0-win-x64.exe`
    (`fb09bd0f…8b29`); the first attempt passed.
  - `npm run test:installer`: exit 0 (39 s; 20:36:39-20:37:18), `INSTALL_CHECK_PASS=38`,
    `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`. The installed
    `resources\app.asar` SHA-256 equals the built asar (`66ca0d59…010b`, 63,417,667 bytes) and
    replaced the section 1al build's `e524445f…b115`; installed exe SHA-256 `1a44e160…fd82`;
    ProductVersion 1.5.0.0, DisplayVersion 1.5.0. The new build stays installed for the current
    user at `%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe`, so the
    installed app now has the section 1al tool tabs, help line and Light-theme fix and this
    bottom-left Control Center button (the section 1al final build had not been installed
    because the app was open during that check).
  - Portable folder end-to-end:
    `SATRINE_E2E_EXE="dist/Satrine-Portable-1.5.0-win-x64/Satrine Browser.exe"`
    `SATRINE_E2E_PORTABLE=1 npm run test:e2e`: **ALL 47 E2E CHECKS PASSED**, exit 0 (3 min 16 s;
    20:39:02-20:42:19; axe-core step 5,885 ms, Tor 8 ms, the live AI step 2,167 ms, Easy Mode
    and modes step 4,615 ms, update step 2,492 ms, Side by Side 2,612 ms, Escape 1,374 ms,
    backup and restore 2,812 ms). The first portable attempt (20:33:27-20:35:44) failed on the
    new corner assertion ("the Control Center button sits in the bottom-left corner, not at the
    top"): the test had read a hidden 0 × 0 New Tab view instead of the visible page, so
    `newTabWideEval` was added and the check passed in the packaged and portable builds; the
    failed run left `SatrineData` and `Downloads` in the portable folder and they were removed.
    The passing test removed them again; `portable.flag` stays.
- **Not checked:** the Quick Shortcuts, Satine, Welcome and Remember Me packaged scripts were
  not rerun on this build, and the real-network YouTube probe from section 1x was not rerun.
  The narrow-pane layout was measured on the development build only (not on the packaged
  builds) and not in a pane narrower than 478 px, because the smallest window gives 477-478 px
  panes and MultiView panes never show the New Tab page. A separate layout probe of
  `app/newtab.html` shows that the two pills start to overlap below about 360 px at default
  text size and below about 410-435 px at the largest text sizes (344 px: 16 px overlap;
  420 px with extra-large text: 20 px overlap), widths that no app layout currently reaches.

## 1an. Yahoo Mail is left out of ad blocking so messages display (December 23, 2026)

Reported problem: after signing in to Yahoo Mail in Satrine, clicking a message left the reading
pane blank and the email did not show. Cause: ad blockers that filter Yahoo Mail can hide its
message view. Yahoo's help page "Fix problems with Yahoo websites due to ad blocking software"
says ad blockers can hide messages in Yahoo Mail, and uBlock Origin users report the same blank
message body until the blocker is turned off for Yahoo Mail. Satrine's free ad blocker (on by
default) ran the EasyList, EasyPrivacy and uBlock Origin rules on `mail.yahoo.com`. The signed-in
inbox was never checked when the ad blocker was added (section 1t said so).

- **App change (`lib/adblocker.js`, `main.js`):** `isYahooMailUrl(url)` in `lib/adblocker.js`
  matches Yahoo Mail hosts: `mail.yahoo.com`, its subdomains and Yahoo Mail sites in other
  countries (`mail.yahoo.co.jp`, `mail.yahoo.com.au`, `mail.yahoo.co.uk`, `mail.yahoo.fr` and the
  like). It does not match `www.yahoo.com`, `search.yahoo.com`, `notmail.yahoo.com` or lookalike
  hosts. Ad blocking is now skipped on Yahoo Mail, as if the visitor had paused the blocker on
  that site:
  - `onBeforeRequest` in `main.js` does not call `adblocker.matchDetails` when the request
    address, its referrer or the current page of the tab or popup that owns the request
    (`details.webContentsId` → `requestPageUrl(details)`) is a Yahoo Mail URL. The owning page
    check is the audit fix: the first version looked only at the request address and referrer,
    so a request from a Yahoo Mail message frame with no referrer (for example `geo.yahoo.com`)
    could still be blocked. The check runs through `shouldSkipAdblock(url, referrer, pageUrl)`
    in `lib/adblocker.js`.
  - The two page-rule IPC handlers in `main.js` ignore Yahoo Mail frames (`inject-cosmetic-
    filters` returns without a reply and `is-mutation-observer-enabled` returns false), so no
    cosmetic style and no page scriptlet runs on Yahoo Mail. `handleCosmeticInjection` in
    `lib/adblocker.js` repeats the check.
  - `isYahooMailUrl` also accepts a trailing dot in the host. Other Yahoo sites keep ad
    blocking, Satrine's own tracker list still runs in every tab, and the ads blocked counter
    does not rise on Yahoo Mail. There is no settings change.
- **Tests:** `test/adblock.test.mjs` checks `isYahooMailUrl` (true for `mail.yahoo.com`, a
  folders URL, a message URL, `a.mail.yahoo.com`, `mail.yahoo.com./`, `mail.yahoo.co.jp`,
  `mail.yahoo.com.au`, `mail.yahoo.co.uk` and `mail.yahoo.fr`; false for `www.yahoo.com`,
  `search.yahoo.com`, `notmail.yahoo.com`, `mail.yahoo.example`,
  `mail.yahoo.com.evil.example`, `example.com/mail.yahoo.com`, an empty string, bad text and
  null), `shouldSkipAdblock` (address, referrer, owning-page URL when there is no referrer, and a
  normal page that is still matched) and the wiring above. The test count stays 6 in that file
  and 136 in `npm run test:unit`.
- **Live check (development app, direct route, Tor and VPN off):** the logged-out
  `https://mail.yahoo.com/` page loaded (title "Yahoo Mail | Email with smart features and
  top-notch security", page text 2,898 characters); `window.scriptletGlobals` was undefined
  (no scriptlet ran), `adsBlocked` rose by 0 and `trackersBlocked` by 1 (Satrine's own tracker
  blocking still works there). `https://www.yahoo.com/` loaded (title "Yahoo | Mail, Weather,
  Search, Politics, News, Finance, Sports & Videos"), `window.scriptletGlobals` was an object
  (scriptlets ran) and `adsBlocked` rose by 16, so ad blocking still works on other Yahoo sites.
- **Results on the development app:** `npm run test:unit` 136 of 136 (December 23, 2026, 6 s;
  run after the audit fix and again after the documentation edits).
- **Builds:** `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable` and
  `npm run standalone` all exited 0 (December 23, 2026, 22:29:32-22:36:24 local time, after the
  audit fix; an earlier build of the first version at 22:07-22:16 was replaced). New hashes:
  `app.asar` 63,419,975 bytes `60309448…20` (was `66ca0d59…010b`), `Install Satrine.exe`
  140,910,401 bytes `d03e4ab4…de34`
  (`d03e4ab4b26ccfe39f6661f50e8c98e32ac4b32f3d929872ad0246133d1bde34`),
  clean zip 140,902,030 bytes `c39b9aca…6fc8`, portable zip 184,101,007 bytes `3b947ab5…1b73`,
  standalone exe 123,410,843 bytes `64e3869e…c461`, `win-unpacked` exe 250,990,080 bytes
  `ecb47c68…065c`.
- **Checks on the new build (`docs/TESTING.md` section 1an):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0 (22:36:41-22:38:42, Modes step 1,063 ms); `win-unpacked` end-to-end all
  47 checks, exit 0 (22:38:42-22:42:03, ad blocking step 2,414 ms, axe-core step 5,172 ms);
  standalone smoke test passed, exit 0 (22:42:12-22:43:05, 53 s, first attempt passed); installer
  default-folder check 38 of 38, exit 0 (22:43:15-22:43:54, 39 s: `INSTALL_CHECK_PASS=38`,
  `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; installed `app.asar`
  `60309448…20` equals the built asar and replaced the section 1am build's `66ca0d59…010b`;
  ProductVersion 1.5.0.0, DisplayVersion 1.5.0; installed over the section 1am copy and left
  installed, so the installed app now holds the Yahoo Mail fix).
- **Not checked:** a signed-in Yahoo Mail inbox and message view (no Yahoo account is available
  in the test environment), so the fix was not tried on the signed-in page. The user should
  confirm that clicking a message now shows the email. The Quick Shortcuts, Satine, Welcome and
  Remember Me packaged scripts were not rerun on this build either.
- **Docs:** `README.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` header, section 1 table and
  this section, `docs/PROJECT_AUDIT.md` sections 14 and 34, and the
  `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 1ao. Google sign-in page left unmodified and out of ad blocking (December 23, 2026)

Reported problem: in Satrine, on GitHub the user pressed **Continue with Google**. The Google page
listed their Google account (name and Gmail address), but clicking that account entry did
nothing at all (no loading mark, no message, the page stayed the same). The same sign-in works
in Chrome and Edge on the same computer. It was a normal tab, with Tor and Free VPN off.

- **What was found on the sign-in page (development app, GitHub "Continue with Google"):**
  Satrine left two marks on `accounts.google.com` that Chrome does not have:
  1. `app/tab-preload.js` redefined `navigator.userAgent` with a script getter
     (`() => electronUserAgent`; `Function.prototype.toString` showed that text), while
     `main.js` already sets Electron's own user agent on the webContents
     (`wc.getUserAgent()` returned the same string). The native getter already returned the
     Electron user agent; the scripted getter was a page-world modification (a tamper signal).
  2. The ad blocker cancelled `https://accounts.google.com/generate_204?...`
     (`/generate_204?$image` from EasyList), Google's network check on the sign-in page.
- **App change (`app/tab-preload.js`, `main.js`):**
  - `app/tab-preload.js` no longer redefines any page value on Google sign-in hosts
    (`if (!googleSignInHost) { ... }` around the whole shielding block); the `electronUserAgent`
    variable is removed. The page keeps the native `navigator.userAgent` getter, which returns
    the Electron user agent that `main.js` sets natively on the webContents and in the request
    headers; client hints, timezone, WebGL and WebRTC stay Chromium's native values.
  - `main.js` `preloadIdentityArguments()` no longer sends `electronUserAgent` in the
    `--satrine-identity` payload (nothing reads it now; the payload keeps the Chrome brand list
    and the sign-in host list).
  - `onBeforeRequest` in `main.js` skips ad matching for requests to Google sign-in hosts
    (`isGoogleSignInUrl(rawUrl) || getAdblockerLib().shouldSkipAdblock(...)`), so
    `accounts.google.com/generate_204` gets its normal `204` answer. Other sites keep ad
    blocking; `www.yahoo.com` and Yahoo Mail behavior from section 1an is unchanged.
- **Tests:** `test/unit.test.mjs` checks that `main.js` does not pass `electronUserAgent` to the
  preload, that the preload never redefines `navigator.userAgent`, and that the shielding block
  runs only when `!googleSignInHost`; `test/adblock.test.mjs` checks the
  `isGoogleSignInUrl(rawUrl) ||` skip wiring. Test counts stay 6 in `test/adblock.test.mjs` and
  136 in `npm run test:unit`.
- **Live check (development app, remote debugging attached):** reached `accounts.google.com`
  from `https://github.com/login` with a real mouse click on **Continue with Google**.
  `navigator.userAgent` = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36
  (KHTML, like Gecko) SatrineBrowser/1.5.0 Chrome/156.0.8078.159 Electron/45.8.2 Safari/537.36`,
  the descriptor getter is `function get userAgent() { [native code] }`, and `wc.getUserAgent()`
  returns the same string. `GET https://accounts.google.com/generate_204` completed with `204`
  (before the change it ended with `ERR_BLOCKED_BY_CLIENT`); the GitHub `collector.github.com`
  and `api.github.com/_private/browser/stats` pings are still blocked by ad blocking. Clicking
  **Next** with a made-up address still reaches Google's `/v3/signin/rejected` page in this
  probe, as in section "Google sign-in compatibility" above, because Playwright's launch adds
  remote debugging (`navigator.webdriver` was `true`); that is the test harness, not the app.
- **Not checked:** a signed-in Google account chooser, selecting an account and returning to
  GitHub (no Google account credentials are available in the test environment). The root cause
  is inferred: the change removes Satrine's page-world and network marks on the sign-in page,
  and the user should try GitHub **Continue with Google** again.
- **Audit:** `freebuff-auditor` (SPEC 4, DESIGN 5, CORRECTNESS 5, QUALITY 7) named the same
  generate_204 block as the next candidate and asked for delivery; that skip was added in the
  same change before the rebuild.

- **Results on the development app:** `npm run test:unit` 136 of 136 (December 23, 2026, 6 s;
  run after the changes and again after the documentation edits).
- **Builds:** `npm run dist`, `python scripts/make-clean-zip.py`, `npm run portable` and
  `npm run standalone` all exited 0 (December 23, 2026, 23:15:52-23:22:17 local time). New
  hashes: `app.asar` 63,420,064 bytes `c696e26b…e5a0` (was `60309448…20`), `Install Satrine.exe`
  140,910,431 bytes `1d244a09…7e6a`
  (`1d244a0959727b2ec3220c3c97f1c7bcb4d6d661f884d597f0522ce782af7e6a`), clean zip 140,902,028
  bytes `9d8241d5…a98a`, portable zip 184,101,129 bytes `503d57a1…ea2b`, standalone exe
  123,426,706 bytes `b114bd48…d033`, `win-unpacked` exe 250,990,080 bytes `99dc3ac0…5f7d`. The
  asar holds 2,367 entries with no test, docs or temporary files, and its `main.js`,
  `app/tab-preload.js` and `lib/adblocker.js` match the source by SHA-256.
- **Checks on the new build (`docs/TESTING.md` section 1ao):** `win-unpacked` Advanced Mode
  22 of 22 steps, exit 0 (23:22:31-23:24:33, Modes step 1,102 ms); `win-unpacked` end-to-end all
  47 checks, exit 0 (23:24:33-23:27:53, ad blocking step 2,415 ms, axe-core step 5,062 ms);
  standalone smoke test passed, exit 0 (23:28:15-23:29:08, 53 s, first attempt passed); installer
  default-folder check 38 of 38, exit 0 (23:29:08-23:29:45, 37 s: `INSTALL_CHECK_PASS=38`,
  `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`; installed `app.asar`
  `c696e26b…e5a0` equals the built asar and replaced the section 1an build's `60309448…20`;
  installed over the section 1an copy and left installed, so the installed app now holds this
  change).
- **Docs:** `README.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` header, section 1 table, the
  Google sign-in history notes and this section, `docs/PROJECT_AUDIT.md` sections 14, 34 and 35,
  and the `docs/ADVANCED_DEVELOPMENT_TRACKER.md` rows are updated.

## 1ap. Google sign-in bar on Google OAuth sign-in pages (December 24, 2026)

Follow-up to section 1ao. Google sign-in still does not complete inside Satrine (Electron), so the
user asked for a bar on those pages that says so and offers a button to open the page in Chrome or
Edge. Plain Google sign-in pages must keep working.

- **What changed:**
  - New `lib/google-signin-bar.js` (no Electron imports): `isGoogleOAuthSignInUrl` (https only,
    host exactly `accounts.google.com`, no user info; true for `/o/oauth2/auth`,
    `/o/oauth2/v2/auth`, `/signin/oauth...`, a `flowName` / `flow` that starts with `GeneralOAuth`,
    or a `continue` / `continue_url` value that points to one of those), `signInStartPage` (the
    last https page outside Google's sign-in hosts), `googleSignInBar` (bar model with the target
    page and the installed browsers, or `null` on other pages), `browserCandidatePaths` (usual
    Chrome and Edge paths on Windows, macOS and Linux, plus `SATRINE_CHROME_PATH` /
    `SATRINE_EDGE_PATH`), `installedBrowsers` and `openInInstalledBrowser` (refuses a browser that
    is no longer installed, then starts an installed Chrome or Edge detached with the https target
    page; `SATRINE_OPEN_BROWSER_LOG` writes the request to a file instead of starting a browser,
    for tests).
  - `main.js`: `googleSignInBarForTab` adds `googleSignInBar` to each public tab; `did-navigate`
    remembers `tab.signInStartUrl` (last https page on a host other than the sign-in hosts and
    Google), and a Google sign-in link opened in a new tab (`target="_blank"`) takes the opener
    page as its start page; IPC `googleSignIn:openInBrowser` checks the sender, reads the active
    tab's bar and opens the browser. `preload.js` exposes `googleOpenInBrowser`.
  - `app/index.html`, `app/styles.css`, `app/renderer.js`: `#google-signin-banner` above the page
    shows "Google sign-in does not work in this browser." and "Open the sign-in page in Chrome or
    Edge to continue." with **Open in Chrome** / **Open in Edge** buttons (only for installed
    browsers; a message when neither is found) and a toast after the click. Light-theme and
    high-contrast styles are included.
- **Behavior:** the bar shows only on Google OAuth sign-in pages, for example the page reached from
  GitHub's **Continue with Google**. GitHub's link goes to
  `https://github.com/sessions/social/google/initiate?...` and then to
  `accounts.google.com/o/oauth2/v2/auth`; the bar's button opens the GitHub page where sign-in
  began in Chrome or Edge, so the sign-in starts again in that browser with a fresh state (opening
  the Google address directly would break the site's OAuth state). When the tab opened the Google
  page directly, the button opens the current Google page. Plain Google sign-in pages (Gmail,
  Google account login, `flowName=GlifWebSignIn` without an OAuth target) have no bar and are
  unchanged.
- **Tests:**
  - `test/unit.test.mjs`: one new test (137 unit tests in `npm run test:unit`, 75 in that file)
    covers 6 OAuth pages and 12 pages that must not show the bar (including plain sign-in pages,
    http, user info and a look-alike host), the bar model fallbacks, Windows / macOS browser paths,
    installed-browser discovery and overrides, the open function (only Chrome or Edge, only https,
    a browser that is no longer installed is refused, detached start, test log) and the wiring in
    `main.js`, `preload.js`, `app/renderer.js`, `app/index.html` and `app/styles.css`.
  - New `test/google-signin-bar-e2e.mjs` (`npm run test:google-signin`), 21 checks in one run of
    the development app, exit 0 (December 24, 2026, 00:20 local time):
    1. `https://github.com/login` loads with no bar; the real **Continue with Google** link is
       clicked; the tab moves to `accounts.google.com/o/oauth2/v2/auth`.
    2. The active tab reports the bar with target
       `https://github.com/sessions/social/google/initiate?return_to=&disable_signup=false`; the bar
       is visible with the message, the Chrome / Edge hint and only **Open in Chrome** and
       **Open in Edge** buttons; clicking **Open in Chrome** logs
       `{"browser":"chrome","name":"Chrome","url":"https://github.com/sessions/social/google/initiate?return_to=&disable_signup=false"}`
       and the toast "Opened the sign-in page in Chrome." (the test log replaces a real browser
       start).
    3. `https://accounts.google.com/v3/signin/identifier?continue=...&flowName=GlifWebSignIn`
       loads as "Sign in - Google Accounts" with no bar, not the "browser may not be secure" block
       page, and the email field is present.
    4. A new tab opened on a Google OAuth address with an invalid client shows the bar with the
       current Google page as the target; the button is present and logs that Google address.
  - A screenshot of the development app on the OAuth page showed the bar under the bookmarks bar:
    shield icon, bold message, hint text, and the two blue buttons on the right.
- **Limits:** the bar is in normal tabs. A Google sign-in page inside a separate popup window
  (a site that opens Google in its own small window) has no Satrine bar. When the tab opened the
  Google page directly, the button opens the current Google address in Chrome or Edge; that page
  can fail because the site's sign-in request started in Satrine, so the site's own sign-in button
  is the reliable path.
- **Audit:** `freebuff-auditor` (SPEC 6, DESIGN 5, CORRECTNESS 6, QUALITY 7) named the new-tab
  opener page, the spawn check, the check count, a `package.json` copyright escape from a JSON
  rewrite and the stale browser cache. All were fixed in the same change (opener page passed to a
  new tab, `existsSync` check before start, 21 of 21 checks run without a skipped block, literal
  `©` restored, no cache). The popup window and the install/build were left as listed above.
- **Not checked:** a signed-in Google account choosing an account and returning to GitHub (no
  Google account credentials); a real Chrome or Edge window opening (the test writes the request to
  a log file instead of starting a browser); the installer, `win-unpacked`, portable zip and
  standalone exe (not rebuilt for this change), so the installed app and the download files do not
  have the bar yet.

## 1aq. Phase 1 of 1.6.0: tab search, tab sleep, vertical tabs, restore bar and Tor circuit (December 24, 2026)

Start of 1.6.0 (version bumped to 1.6.0 in `package.json`). New `lib/tab-extras.js` holds the tab
sleep rule (`sleepCandidates`, 1 hour idle, skips the active, private, pinned, sleeping, audio and
non-web tabs), the last-session summary and the tab search filter. `main.js`: new settings
`verticalTabs` and `tabSleepEnabled`; each tab records `lastActiveAt`; the sweep every 30 seconds
puts idle tabs to sleep through `advanced.hibernateTab`; View menu switch for Vertical Tabs;
Tabs menu item Search Tabs… (`Ctrl+Shift+K`); tab menu item New Tor circuit for this site (calls
`TorManager.newCircuit`, `SIGNAL NEWNYM` over a cookie-protected control port on 127.0.0.1:19051,
then reloads the tab); IPC `session:restoreLast` and `session:dismissLast`. `preload.js` exposes
both. `app/index.html`, `app/renderer.js`, `app/styles.css`: tab search button and box, restore bar
with Restore last session and Start fresh, vertical strip styles (page area shifts right by
220 px), Settings switches.

- **Unit:** `npm run test:unit` 139 of 139 (2 new tests: 10 sleep cases, last-session summary and
  limits, tab search and wrap-around, Tor control command text and start arguments, wiring).
- **E2E (development app):** `npm run test:phase1`, 22 of 22 checks, exit 0: restore bar shown
  with 2 tabs at start and cleared by Start fresh; tab search opened by the button, filtered
  "alpha" and "beta" to one tab, no-match message, Enter switched tab, Escape closed it; vertical
  tabs moved the strip to x=0, 220 px wide, page area from x=0 to x=220, all tabs in one column,
  switch off restored the top strip; `tabSleepEnabled` saved.
- **Not checked:** a live Tor circuit change (Tor was off in the test; no network route change was
  observed) and a real 1-hour wait for tab sleep (the rule is unit-tested; the sweep runs every
  30 seconds). No installer or build was made; the installed app stays at 1.5.0 until the 1.6.0
  build at the end of the plan.

## 1ar. Updates from GitHub releases (December 24, 2026)

Start of 1.6.0, still before the 1.6.0 build. The default update source changed from the empty
`breakdown6509/satrine-updates` feed (which answered HTTP 404 in Settings) to the public GitHub
releases of `breakdown6509/satrine-browser`.

- **`lib/updater.js`:** `GITHUB_UPDATE_REPO`, `GITHUB_RELEASES_URL`
  (`https://api.github.com/repos/breakdown6509/satrine-browser/releases?per_page=30`),
  `GITHUB_RELEASE_DOWNLOAD_PREFIX`, `GITHUB_MANIFEST_ASSET`; `isGithubAssetUrl`,
  `githubAssetSha256`, `parseGithubRelease`, `selectGithubUpdate`, `manifestFromGithubRelease`.
  Drafts, prereleases and non-version tags are skipped. The newest newer release must carry
  `Install-Satrine-<version>.exe` (or `Install Satrine.exe`) on a Satrine GitHub release URL;
  download addresses on other hosts, plain HTTP, sizes over 700 MB, and files with no digest
  and no signed list are refused. `DEFAULT_UPDATE_FEED_URL` is removed.
- **`main.js`:** `fetchGithubManifest()` reads the releases list with the GitHub API headers,
  gives plain messages for 403/429 (rate limit), 404 and other codes, and for each release uses
  the signed `update-manifest.json` asset when present (its Ed25519 signature, version, download
  address, size and fingerprint must match the GitHub release) or the GitHub SHA-256 digest.
  Downloads in GitHub mode must be Satrine GitHub release files. `checkAndInstallUpdate()`
  (IPC `update:checkAndInstall`) checks, downloads, checks size and SHA-256, then starts the
  installer. A custom `SATRINE_UPDATE_FEED` keeps the separate check, download and install
  steps for the old signed-feed tests. `SATRINE_UPDATE_GITHUB_API` replaces the releases
  address for local tests only.
- **`app/renderer.js` / `preload.js`:** the Settings Check for updates button calls
  `updateCheckAndInstall`; Settings texts now name the GitHub releases; the update bar's
  Update Satrine button is unchanged (download, check, install).
- **`scripts/publish-update.mjs`:** defaults to `breakdown6509/satrine-browser`, refuses an
  existing release tag unless `--force`, uploads `Install-Satrine-<version>.exe` and the signed
  `update-manifest.json` as release assets, and checks both uploaded files.
- **Checks:**
  - `npm run test:unit`: 140 of 140 (new test: GitHub release selection, signed manifest asset,
    name fallback, wrong host/HTTP/oversize/no-digest/no-installer refusals, digest parsing,
    wiring).
  - `npm run test:update`: 26 of 26, exit 0, development app against a local mock GitHub API.
    Startup check finds release 9.9.8 and shows the bar; Check for updates in Settings
    downloads and verifies the installer from one click, then the install step reports the
    development limit; a signed manifest asset is fetched and checked; a wrong fingerprint, a
    bad signature, a missing digest/signed list and a 403 answer are refused with plain
    messages; an older release reports up to date and hides the bar.
  - Real GitHub check (development app, no test overrides): `{"status":"uptodate",
    "latestVersion":"1.6.0","source":"github","configured":true,"error":"","checkedAt":true}`
    (GitHub's newest release is v1.5.1; the development app is 1.6.0).
  - `npm run test:phase1` after this change: 22 of 22 pass (no regression in the browser UI).
  - `test/update-github-e2e.mjs` runs on the development app only: it uses a fake installer, so a
    packaged exe is refused on purpose. All update network calls share one 15 second limit
    (`withUpdateTimeout`).
- **Not checked:** a full install and restart from a real published 1.6.0+ GitHub release (no
  newer release exists yet; the install step cannot run from the development app), and
  `publish:update` against GitHub (it would publish a release; not run now). The installed
  1.5.1 copy still checks the old feed address, so it needs one manual install of 1.6.0.


## 1as. Update 404 fix: public legacy feed and published 1.6.0 release (December 24, 2026)

Start of 1.6.0 Phase 2 session. Installed Satrine 1.5.0/1.5.1 copies showed an HTTP 404 error
when the user clicked Check for updates.

- **Cause:** 1.5.x copies read the fixed address
  `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`
  (`DEFAULT_UPDATE_FEED_URL` in their `lib/updater.js`). The GitHub repository
  `breakdown6509/satrine-updates` was **private** and held only `README.md` (no manifest), so
  GitHub answered 404 to every copy without a GitHub token. The 1.6.0 code already reads GitHub
  releases, but no 1.6.0 release existed, so there was nothing to install and old copies could
  not find a newer version. The installed copy in `%LOCALAPPDATA%\Programs\Satrine Browser`
  is 1.5.0 (log line "Starting Satrine Browser 1.5.0"); the 1.6.0 build only ran from
  `dist/win-unpacked`.
- **Changes (commit `26e9ed5`, then `3522e5f` after the audit):** `lib/updater.js` adds
  `LEGACY_UPDATE_FEED_REPO`, `LEGACY_UPDATE_FEED_BRANCH`, `legacyFeedRawUrl()` (the exact old
  feed address) and `cleanReleaseNotes()` (LF line endings, trimmed, max 2000 characters).
  `scripts/publish-update.mjs` now, after the GitHub release upload, commits the same signed
  `update-manifest.json` to `breakdown6509/satrine-updates` in a helper `publishLegacyFeed()`
  (creates the repository if missing, checks the committed file through the contents API,
  makes the repository public if it is private, then checks the raw address; a stale raw CDN
  copy after a re-publish warns for up to 5 minutes). It reads multi-line notes from
  `--notes-file` and updates name/body when `--force` replaces an existing release;
  `--no-legacy` skips the legacy step. Tests: `test/unit.test.mjs` has 141 tests (new legacy
  feed + notes tests; the old "publish no longer commits to the empty feed" check is
  replaced). `README.md` and `CHANGELOG.md` note the fix and the 1.6.0 release.
- **Audit note:** the first publish used `--notes "..."`; `npm run` on Windows cut the
  multi-line value after the first line, so the release body and manifest notes were only
  "Satrine 1.6.0." The audit named this as the top gap. Fixed with `--notes-file` and
  `--force`; the release was replaced on the same tag with the full notes.
- **Published 1.6.0 release (unsigned, built from commit `26e9ed5`):**
  `https://github.com/breakdown6509/satrine-browser/releases/tag/v1.6.0`, installer
  `Install-Satrine-1.6.0.exe` (140,918,268 bytes, SHA-256
  `17b1d51b01bba70a2d58ee579576a3958bdda66ac379d5019f4f014f32e7d575`), signed
  `update-manifest.json` asset (publishedAt `2026-12-24T07:02:35.830Z`, 6 lines of notes).
  `node scripts/publish-update.mjs --force --notes-file dist/notes-1.6.0.txt` exited 0: updated
  the release name/body, replaced the installer and manifest assets, verified the uploaded
  manifest and installer address, committed `update-manifest.json` to
  `breakdown6509/satrine-updates@main`, verified the committed file and the raw address.
- **Live checks (no GitHub token, like the app):**
  - `GET https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`
    answers HTTP 200 with the same manifest as the release asset. The manifest verifies with
    the public key embedded in 1.5.0 and in 1.6.0, version 1.6.0, notes include the 404 fix;
    1.5.0's `compareVersions('1.6.0', '1.5.0')` is +1 (update offered).
  - The installer address in the manifest answers HTTP 200 with the manifest size; the local
    installer SHA-256 and size match the manifest and the GitHub asset digest.
  - `GET https://api.github.com/repos/breakdown6509/satrine-browser/releases?per_page=30` answers
    HTTP 200. `selectGithubUpdate(releases, '1.5.0')` and `'1.5.1'` pick release 1.6.0 with
    its signed `update-manifest.json` asset; `'1.6.0'` reports up to date.
  - The release page body (6 lines) includes the 404 fix and the 1.6.0 features; `private:
    false`, default branch `main` for the feed repository.
- **Checks:** `npm run test:unit`: 141 of 141, exit 0. `npm run test:update`: 26 of 26, exit 0.
  `npm run test:phase1`: 22 of 22, exit 0. `node --check` passed on `lib/updater.js`,
  `scripts/publish-update.mjs` and `test/unit.test.mjs`.
- **Not checked:** a real install from the 1.5.0 updater on this PC was not clicked (it would
  replace the installed app and close it); the check used 1.5.0's own `lib/updater.js` against
  the live feed and installer instead. The installer is not code-signed (same as 1.5.x), so
  Windows SmartScreen may warn. The portable, standalone and zip files for 1.6.0 were not
  built; only the installer is on the v1.6.0 release. The 1.6.0 release contains Phase 1 and
  the updater work; Phase 2 (translator, reader, Satine dashboard) is not included yet.

## 1at. Bookmarks bar overflow menu » (December 24, 2026)

Start of 1.6.0 Phase 2 session. The user asked for a Chrome-style arrow at the right end of the
bookmarks bar that shows the bookmarks that do not fit.

- **Changes:** new `lib/bookmark-overflow.js` (`bookmarkOverflowMenuItems`: keeps only http and
  https addresses, cleans titles, cuts labels at 90 characters, drops bad or oversized icons,
  caps the menu at 160 items = the 160 chips the bar can show). `main.js` adds
  `showBookmarkOverflowMenu()` and IPC `bookmarks:overflowMenu`: a native Electron menu
  (`Menu.popup` under the arrow) with a 32 px PNG letter icon per bookmark; a click sends
  `open-bookmark-url` with `newTab` when Ctrl (or Cmd) is held; the IPC promise resolves in the
  popup `callback`, so the arrow keeps `aria-expanded="true"` until the menu closes.
  `preload.js` exposes `bookmarkOverflowMenu`. `app/renderer.js`: `.bm-track` holds the chips,
  `.bm-actions` holds the new `»` (`.bm-more`, icon `chevrons-right`) and the manage button;
  `layoutBookmarkOverflow()` measures the chips and hides those that do not fit
  (`.bm-chip-hidden`), reads the real chip gap from the track style, and runs on render, window
  resize and a `ResizeObserver` on the bar; every hidden bookmark goes to the menu (no cut in
  the renderer); the command `open-bookmark-url` opens the picked bookmark with `api.go` (same
  rules as a normal chip click). `app/styles.css`: no horizontal scroll on the bar, arrow and
  hidden-chip styles, 36x36 px arrow and manage button in Easy Mode, light theme color for both.
  `app/index.html`: new `i-chevrons-right` symbol. `package.json`: `npm run
  test:bookmark-overflow`. Unit test (142 total), E2E `test/bookmark-overflow-e2e.mjs`, README,
  CHANGELOG, this section and PROJECT_AUDIT section 41.
- **Audit note:** one audit pass found three measured gaps, all fixed: the arrow stayed 26x26 px
  in Easy Mode next to the 36x36 px manage button; `aria-expanded` returned to false at once
  because `Menu.popup` does not wait for the menu to close; and the 80-item cut in the renderer
  plus the 80-item cap in the helper could drop hidden bookmarks while the label still counted
  them. The audit also asked for a new-tab path from the menu (Ctrl+click added) and better
  light-theme contrast (light color added).
- **Unit:** `npm run test:unit` 142 of 142, exit 0 (new test: invalid addresses dropped, empty
  title uses the address, label cut at 90, PNG-only icon and size cap, 160-item cap, explicit
  limit, no renderer cut, Ctrl+click path, popup callback, style gap, Easy Mode and light theme
  rules, wiring of main, preload, renderer, CSS and the icon).
- **E2E (development app):** `npm run test:bookmark-overflow`, 26 of 26 checks, exit 0. At 980 px
  with 12 long bookmarks: the `»` button is 26x26 px, left of the manage button, label
  "More bookmarks (7 not shown)", 5 chips shown and 7 hidden in bar order, the last chip sits
  inside the track, and the bar scrollWidth 980 equals clientWidth 980. A patched
  `Menu.buildFromTemplate` in the test captures the native menu: 7 items with the hidden
  bookmark labels in bar order, every item has a click handler and a non-empty letter icon, and
  the popup is placed under the arrow at (916, 126). The arrow has `aria-expanded="true"` while
  the menu is open and goes back to `"false"` after the popup callback (menu closed). Clicking
  the first item opened `http://127.0.0.1:<port>/site-7` in the active tab; Ctrl+click on the
  item opened a new tab (2 tabs). With 2 bookmarks the arrow hides and both chips show. Adding
  10 short bookmarks: at 980 px 10 are shown and 2 hidden; in Easy Mode the arrow and manage
  button are both 36x36 px and the chips still fit with no horizontal scroll; at 1380 px all 12
  fit and the arrow hides.
- **Visual check:** a screenshot of the bar at 980 px shows the `»` arrow between the last chip
  and the sliders (manage) button; the bar is one row with no scrollbar.
- **Not checked:** clicking the native OS menu with a real mouse (the E2E test replaces the
  popup with a capture, then runs the captured item's click handler; the menu itself is the
  standard Electron native menu used by the tab menu); a real screen reader reading the new
  arrow label (the aria-label is set and checked in the DOM); themes other than light and the
  default dark theme were not checked for the arrow; middle-click in the native menu (Windows
  native menus only report Ctrl/Shift/Alt modifiers; chips still support middle-click).

## 1au. Satine search: SQLite index, synonyms, better ranking and index health panel (December 24, 2026)

Start of 1.6.0 Phase 2 session 2. The user asked to improve Satine search: move the index from JSON
to a database, add synonyms and better ranking, and add an index health panel to the dashboard.

- **Storage moved from JSON to SQLite:** new `lib/search/storage.js` (`PageDatabase`) uses Node's
  built-in `node:sqlite` (`DatabaseSync`; works in Node 24 and in Electron 45, which ships Node
  24.24; no new npm package, no WASM). `index.sqlite` has a `pages` table (columns for url, title,
  host, content hash, dates, word count, file type, category, language, spam count and `data` for
  the full document JSON, with indexes on host, hash, crawled time and category) and a `meta` table
  (schema version 2, created and saved time, `legacy_import_done`). Pages are written one
  transaction at a time when they are indexed, changed, removed or cleared; `_savePages()`
  (whole-file JSON rewrite) is gone. `SearchEngine` opens the database synchronously on start,
  reads all pages, keeps the in-memory inverted index as before, and has `close()` (called by the
  app quit handler and by the test cleanup). Backup copy `index.sqlite.bak` is made before the
  first change of a filled database in a session. A damaged file is kept as
  `index.sqlite.corrupt-<time>`, the backup is restored and `recoveredFromBackup` is set; a corrupt
  backup gives a fresh database and an error in the health panel. `storageBytes()` counts
  `index.sqlite`, `index.sqlite.bak` and `state.json`.
- **Old JSON import (hardened after audit):** runs only on a first-run database (or a retry after
  a failed import), guarded by the `meta` flag `legacy_import_done`, so a stray `pages.json` can
  never bring cleared pages back. Valid pages are imported in one transaction and only then is
  `pages.json` renamed `pages.json.migrated`; if the import fails, `pages.json` is kept and
  `lastError` says so. A damaged `pages.json` falls back to `pages.json.bak` (damaged file copied
  to `pages.json.corrupt-<time>`, `recoveredFromBackup` set, note shown in the health panel); a
  damaged file with no usable backup is kept as `pages.json.corrupt-<time>` and the index starts
  empty. `pages.json.bak` is never changed.
- **Database open (hardened after audit):** the SQLite driver is loaded before any file is
  touched. If `node:sqlite` is missing, `open()` returns false with `driverMissing`, no copy is
  made and `index.sqlite` stays in place; the health panel shows Problem found with the reason,
  Recovery is a failed check and `_dbWrite` records "not saved" in `lastError`. The app and the
  unit tests close engines through `close()`, so Windows file handles do not block temp folder
  cleanup.
- **Synonyms:** new `lib/search/synonyms.js`: 32 groups with 84 words, both directions, no stop
  words, each word in one group only (for example car → automobile, vehicle; cheap → affordable,
  inexpensive, budget; fast → quick, rapid, speedy; fix → repair, mend; moon → satellite).
  `_synonymWords` looks up a typed word as written and as its stem, so word forms work (buying →
  buy → purchase; bikes → bike → bicycle). `_scoreSub` searches synonym stems with weight 0.45
  (typed words stay at 1), `_termKnown` accepts a known synonym so typo correction does not
  change a valid related word, results get `synonymsUsed`, and each result explanation says
  "Found with related words: car → automobile". A page that already contains the typed word gets
  no related-words line and no synonym bonus for that word (truthful explanations).
- **Better ranking:** `rank.js` `TextIndex.search(stems, weights)` supports weighted stems and has
  `postingCount()` for the health panel. Ranking additions in `_scoreSub`: coverage is
  2.2 × share + 0.4 when all typed words match; synonym matches add up to 1.0; title and heading
  matches add 0.55 and 0.25 × share; the 40 best candidates get a word-closeness bonus from the
  smallest window of stems that holds all typed words in title, headings, description and the
  first 6000 characters of text (window 24 words, up to 0.9 for adjacent words). New explanation
  lines: related words, title matches, words close together. `RANKING_SIGNALS` lists 11 signals
  now. `spamSignals` no longer marks metadata-only documents (PDF/Office) as "very little text"
  because their text is not extracted by design.
- **Index health panel:** the status rules and wording moved to the pure builder
  `lib/search/health.js` (`buildHealth(input)`, no disk or crawler access, tested directly).
  `SearchEngine.indexHealth()` collects the numbers, caches only the integrity check (full
  `PRAGMA integrity_check` when idle and the index changed, fast `PRAGMA quick_check` at most
  every 10 s while a crawl runs) and calls the builder; counts, queue, discovered URLs and crawler
  state are fresh on every call. Statuses: `healthy` (Healthy: database open, integrity ok, rows
  read, no recovery needed), `attention` (Needs attention: recovered from backup or unreadable
  rows), `empty` (Empty index), `unhealthy` (Problem found: database not open or integrity
  failed). Spam signals and pages due for a recrawl are advisory: the row shows Check but the
  headline stays Healthy; a missing backup copy is OK until the next change to a filled index.
  12 checks: Database file, Database integrity, Indexed pages, Stored rows, Search terms,
  Vocabulary, Synonym groups, Spam signals, Pages due for a fresh crawl, Backup copy, Recovery,
  Crawler. `status()` includes `health` and `database`. Dashboard (`app/renderer.js`,
  `app/styles.css`): the panel sits under the Dashboard tiles (status pill, pages/database/size/
  time line, rows with dot, label, OK/Check/Problem badge and detail, `role="region"` with label
  "Index health"; no live region because the 0.9 s poll redraws it), the Ranking signals card is
  separate, the recovered-from-backup warning names `index.sqlite.bak`, the test result meta
  shows related words, and light-theme color rules were added for the health badges.
- **Unit tests:** `npm run test:unit` 148 of 148, exit 0. `test/search-engine.test.mjs` now 21
  tests: the persistence test inspects `index.sqlite` with `DatabaseSync` (tables, rows,
  schema_version, columns, stored JSON without internal fields), reload, health checks and
  backup/corrupt-file recovery; old JSON import and `.migrated` rename; a corrupt `pages.json`
  with a valid `pages.json.bak`; a stray `pages.json` after Clear index; a missing `node:sqlite`
  (stubbed `Module._load`) leaving the database file untouched and health reporting Problem found;
  the synonym list (unique words, no stop words, both directions, 84 words); synonym ranking,
  word closeness, title match boost, health checks, counts and database row match; pure
  `buildHealth()` status rules (advisory spam/due notes, missing backup OK, single fresh page
  Healthy, unreadable rows and recovery → Needs attention, failed integrity or closed database →
  Problem found, empty index); word forms (buying → purchase), truthful related-words lines, and
  fresh health after `addSeeds`. All engines are closed in `test.after` before temp folders are
  removed.
- **Satine E2E:** `npm run test:satine` 9 of 9 steps, exit 0. New checks: empty dashboard shows the
  Index health panel with status `empty`, "SQLite database index.sqlite", `PRAGMA integrity_check:
  ok`, synonym groups and "for example car → automobile"; after the crawl the panel shows status
  `healthy` (the short test page's spam note shows a CHECK badge on the spam row only) with real
  page/term counts, `index.sqlite.bak exists` and the backup check OK; the dashboard test search
  for `satellite` shows "related words: satellite → moon", finds the moon pages and explains the
  synonym; before restart the test reads `index.sqlite` directly (row count equals indexed pages,
  no `pages.json`) and checks `index.sqlite.bak`; after restart status reports SQLite, intact
  health, `healthy` and real counts; after Clear index the `pages` table has 0 rows, the backup
  stays and the health panel shows `empty`.
- **Benchmark (real, this release):** 500 synthetic pages × ~255 words, one SQLite write per page:
  build 2.44 s (~5 ms per page), `index.sqlite` 2,166,784 bytes = 2.07 MB in the panel's binary
  units (about 4.2 KB per page), `.bak` 36 KB, search average 5.74 ms over 60 searches (12 query
  shapes × 5 rounds), worst 47.7 ms, `PRAGMA integrity_check` 3 ms, health `healthy`. Docs:
  `docs/SEARCH_ENGINE.md` sections 1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 15, 16, 17 updated.
- **Audit note:** one audit pass; fixed the upgrade/data-safety gaps (missing SQLite driver no
  longer copies/removes the database; old JSON import uses `.bak`, runs only on a first-run or
  retried import, keeps the source on a failed import; stray JSON cannot undo Clear index;
  closed-database writes report "not saved"; migration/health/queue probes now have tests), the
  health semantics gaps (spam/due notes stay advisory, missing first backup is OK, counts and
  queue refresh on every call, integrity cache separated), and the quality points (pure
  `health.js` builder, word-form synonyms, truthful related-words lines, `close()` wired into app
  exit and test cleanup, light-theme badge colors, `role="region"`, benchmark units).
- **Visual check:** screenshots of the real dev app modal: empty index health panel (pill
  "Empty index", 12 checks, "CHECK" badge on Indexed pages), crawled healthy panel (pill
  "Healthy", real counts, "index.sqlite.bak exists"), and the `satellite` test search showing
  "related words: satellite → moon" in the result meta and in each explanation. Layout is one row
  per check with aligned badges; nothing overlaps.
- **Not checked:** a real screen reader reading the panel (region label and text are in the DOM);
  the light-theme badge colors were added from the theme palette but not viewed on screen; power
  cut during a database write (SQLite transactions protect against app crashes; not tested by
  killing the process mid-write); indexes larger than the 500-page synthetic benchmark; Node 22 on
  the GitHub Actions runner (local runs use Node 24.22 and Electron 45 Node 24.24; the Actions run
  for the pushed commit is checked after the push).

## 1av. Release Satrine 1.6.1: bookmarks bar arrow and new Satine search for installed copies (December 24, 2026)

Start of 1.6.0 Phase 2 session 2. The user asked: "Build and publish the next Satrine update so
installed copies get the new bookmarks bar arrow, and confirm the update check finds it. also
make sure to update all github information and files to the latest".

- **What is in the update:** the bookmarks bar overflow arrow » (commit `d668401`, section 1at)
  and the Satine search changes (commit `979cf45`, section 1au). The published 1.6.0 release was
  built from `26e9ed5` before both, so installed 1.6.0 copies did not have them. The next version
  is **1.6.1**.
- **Version bump (commit `d01f306`):** `package.json` and both top-level fields of
  `package-lock.json` 1.6.0 → 1.6.1; `test/adblock.test.mjs` checks `pkg.version === '1.6.1'`.
  Unit tests after the bump: 148 of 148, exit 0.
- **Docs and GitHub files updated in `d01f306`:** `docs/RELEASE_NOTES.md` (new 1.6.1 section),
  `CHANGELOG.md` (1.6.1 section and 1.6.0 marked released), `README.md` (download table with the
  four 1.6.1 files, code-signing wording, release-notes link, legacy-feed wording),
  `docs/index.html` (the GitHub Pages site: hero button, "Download Satrine 1.6.1", four download
  cards, "What's new in 1.6.1", change log entries 1.6.1 and 1.6.0, Satine feature card,
  downloads note), `docs/MOCK_RUN_README.txt` (1.6.1, current notes, new installer size and
  SHA-256, used inside the clean zip).
- **Build (from `d01f306`, exit 0):** `npm run dist && npm run portable && npm run standalone`
  (electron-builder 26.18.0, Electron 45.8.2, unsigned: the log shows "no code signing
  certificate configured, signing is skipped" for every file), then
  `python scripts/make-clean-zip.py` (two top-level files, CRC test clean, README with CRLF).
  The packaged `dist/win-unpacked/resources/app.asar` reports version 1.6.1 and holds
  `lib/bookmark-overflow.js`, `lib/search/health.js`, `storage.js`, `synonyms.js` and `engine.js`.

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,930,456 | `1a9d1041f650479f5ecae58a9a03b7e9b9a0ab3a6421aa04242e64863a4e4e8b` |
| `dist/Satrine-Portable-1.6.1-win-x64.zip` | 184,128,364 | `13dc52f425b0b284618e8adde1293635a2477ba9dd6cf925a205b4edd95716d4` |
| `dist/Satrine-Standalone-1.6.1-win-x64.exe` | 123,437,286 | `7d8eb54d9bc3cbe4586ae0e73465c550e7cb8d60ea114b94419e32165e988be9` |
| `dist/Satrine-Browser-1.6.1.zip` | 140,922,170 | `c0554d66ace7a58086e2d45366644a2cd39d1882ad14f8dd43d60e4274569763` |
| `dist/win-unpacked/resources/app.asar` | 63,521,425 | `46f3fe908537e5f55fd8e295761ae14b59d89910dffb812f7a179f7035b9e434` |

- **Published release:** `node scripts/publish-update.mjs --notes-file dist/notes-1.6.1.txt`
  exited 0 from `d01f306`. It signed the manifest, created GitHub release **v1.6.1** (id
  495825202, name "Satrine 1.6.1", published 2026-12-24T08:26:08Z), uploaded
  `Install-Satrine-1.6.1.exe` and `update-manifest.json`, verified the uploaded manifest and the
  installer address, committed the signed manifest to `breakdown6509/satrine-updates@main` and
  verified the raw legacy feed. Manifest: version 1.6.1, size 140,930,456, SHA-256 `1a9d1041…`,
  publishedAt 2026-12-24T08:26:07.261Z, notes 8 lines (from `--notes-file`, so multi-line notes
  were kept). Then the other three build files were uploaded to the same release with the
  GitHub release-assets API (HTTP 201 each). The release now holds 5 uploaded assets:
  `Install-Satrine-1.6.1.exe`, `update-manifest.json`, `Satrine-Portable-1.6.1-win-x64.zip`,
  `Satrine-Standalone-1.6.1-win-x64.exe` and `Satrine-Browser-1.6.1.zip`; GitHub's sha256
  digests of the four binaries equal the local SHA-256 values in the table above.
- **Standalone smoke test:** `npm run test:standalone` passed (exit 0): data folders next to
  the copied exe, Tor connected on 127.0.0.1:19050, link opened on first launch, default-browser
  registration pointed to the copied exe, second launch handed its link to the first window, app
  closed, registry restored and temp folder removed.
- **Live update checks (no GitHub token, like the installed app; the committed
  `node scripts/check-update.mjs` exits 0 with 29 PASS lines at release time):**
  - `GET https://api.github.com/repos/breakdown6509/satrine-browser/releases?per_page=30`
    answers HTTP 200. `selectGithubUpdate(releases, '1.6.0')`, `'1.5.0'` and `'1.5.1'` pick
    release 1.6.1 with the signed `update-manifest.json` asset; `'1.6.1'` reports up to date.
  - The installer asset address is
    `https://github.com/breakdown6509/satrine-browser/releases/download/v1.6.1/Install-Satrine-1.6.1.exe`;
    its GitHub size and SHA-256 digest match the local installer.
  - The release manifest asset and the legacy feed
    `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`
    both verify with the embedded Satrine key, version 1.6.1, same size and SHA-256; the
    manifest address is a Satrine GitHub release asset; the release page body equals the signed
    notes and names the bookmarks bar arrow and Satine search; the latest release is v1.6.1
    "Satrine 1.6.1".
  - HEAD requests for all four binaries answer HTTP 200 with the right content length.
- **Installed 1.6.0 copy check (exit 0, 6 checks; a one-off Playwright check with a temporary
  data folder and no mock API):** the
  installed `%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe` (version 1.6.0) was
  started with a temporary data folder, Tor and VPN off, `SATRINE_UPDATE_AUTOCHECK_MS=2000`,
  and no mock API or feed override. Its automatic check reached GitHub and set status
  `available`, latestVersion `1.6.1`, source `github`; the update bar showed "Satrine 1.6.1 is
  ready." with Update Satrine and Later, and the notes named the bookmarks bar arrow. The log
  line was "Automatic update check: Satrine 1.6.1 is ready. The update bar offers Update
  Satrine." No installer was downloaded by the automatic check (`updates` folder empty). The
  temporary folder was removed and the app closed.
- **GitHub information updated:** repository description now names the Satine search engine
  (local SQLite index, synonyms, Index health panel) and tab tools; homepage stays
  `https://breakdown6509.github.io/satrine-browser/`; topics set to `browser`, `electron`,
  `privacy`, `tor`, `vpn`, `adblocker`, `search-engine`, `satine`, `windows`,
  `password-manager`; GitHub Projects turned off (wiki already off, issues on). The legacy feed
  repository `breakdown6509/satrine-updates` stays public with its description and the 1.6.1
  manifest.
- **GitHub Pages live check:** https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.6.1", "What's new in 1.6.1", "Version 1.6.1", the arrow and Index health panel
  text, and 1.6.1 download links; the only remaining "1.5.1" text is the historical change log
  entry. Range requests to all five release files answer HTTP 206.
- **Regression checks:** `npm run test:unit` 148 of 148; `npm run test:update` 26 of 26 (local
  mock GitHub API, exit 0); `npm run test:standalone` passed (above).
- **Audit follow-up:** one audit pass found the release sound and named small doc and cleanup
  items; fixed in the follow-up commit: the GitHub Pages button name ("Check for updates",
  not "Click for updates"), the stale "1.6.0 build scripts" wording in `docs/CODE_SIGNING.md`,
  the two mentions of one-off temp scripts in this section, and the session's log files in
  `dist/`. The live checks above were added as the committed `scripts/check-update.mjs` so they
  can be run again with `node scripts/check-update.mjs` (no token, reads only).
- **Not checked:** clicking **Update Satrine** in the installed 1.6.0 copy was not pressed (it
  would download the 141 MB installer and replace the installed app); the download and install
  path is covered by `npm run test:update` and the live installer HEAD/size/digest checks. The
  portable folder and clean zip were not started on a clean PC (portable is the same
  `win-unpacked` content; the standalone exe passed its smoke test). Code signing is still not
  configured, so SmartScreen may warn. The `test:installer` default-folder test was not run
  because it installs over the user's installed copy; that copy stayed at 1.6.0 and shows the
  update bar instead.

## 1aw. Desktop update to 1.6.2: updates always install over the installed desktop copy (December 24, 2026)

- **Request:** update the desktop Satrine Browser to the latest version and make sure that whenever
  updates are applied they apply to the desktop version.
- **Implementation (commit `68f076f`):** `lib/updater.js` adds and exports
  `updateInstallerArgs(installedDir)`: it returns `/currentuser /D=<folder>` when the folder is a
  plain `X:\...` path without cmd.exe syntax characters (`" & | % < > ^` etc. are rejected),
  and `/currentuser` otherwise. `/D` is always last and not quoted (NSIS rule), and
  `/currentuser` keeps the per-user install without admin rights. `main.js` adds
  `installedDesktopDir()` (returns the folder of the running exe when
  `Uninstall Satrine Browser.exe` sits next to it, else `''`); `installUpdate()` gets the folder
  and the arguments, logs `Update target folder: ... [/currentuser /D=...]`, and starts Setup as
  `start "" "<installer>" <args>`. An installed copy therefore pins its own desktop folder even
  if the install registry entry is missing; an unpacked build (`dist/win-unpacked`) passes no
  `/D`, so Setup updates the existing desktop install (or creates it in the default per-user
  folder); portable and single-file builds still return the manual-install message before this
  point. `app/renderer.js`: the update bar says "Setup installs the update over this Satrine
  copy (the Desktop version)." (the asserted phrase "Click Install update to close Satrine and
  open Satrine Setup" stays) and Settings says Install update "always installs over the
  installed desktop copy (the Desktop version) in the same folder".
- **Tests:** `test/unit.test.mjs` has a new test for `updateInstallerArgs` (desktop folder,
  parentheses, empty and null, relative and unsafe folders rejected, `/D` last and unquoted) and
  the `main.js` / `app/renderer.js` wiring; the existing launcher assertion was updated for
  `${installerArgs}`. Total 149 unit tests, all pass, exit 0.
- **Version bump:** `package.json` and both top-level fields of `package-lock.json` 1.6.1 →
  1.6.2; `test/adblock.test.mjs` checks `pkg.version === '1.6.2'`.
- **Docs updated in `68f076f`:** `docs/RELEASE_NOTES.md` (1.6.2 section), `CHANGELOG.md` (1.6.2
  section), `README.md` (1.6.2 download table and links, update wording, tests count),
  `docs/index.html` (hero link, "Download Satrine 1.6.2", four download cards, "What's new in
  1.6.2", change log 1.6.2), `docs/MOCK_RUN_README.txt` (1.6.2 notes and installer hash, used
  inside the clean zip).
- **Build (from `68f076f`, `npm run dist && npm run portable && npm run standalone`, exit 0):**
  electron-builder 26.18.0, Electron 45.8.2, unsigned (no code signing certificate configured),
  then `python scripts/make-clean-zip.py` (two top-level files, CRC test clean, README with
  CRLF). The packaged `dist/win-unpacked/resources/app.asar` reports version 1.6.2 and holds
  `updateInstallerArgs`, `installedDesktopDir()` and the launcher with `${installerArgs}`.

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,930,899 | `49a12558fd98d65511b896fd4aecbe04d59d8b5a21a94df098ee6ac6f5fa7d4c` |
| `dist/Satrine-Portable-1.6.2-win-x64.zip` | 184,129,158 | `787886b7382a9fea0600eaf37269fa988d97338da9947075f7ec31fdaec6c43a` |
| `dist/Satrine-Standalone-1.6.2-win-x64.exe` | 123,414,754 | `4003678e333d780becf5fe37d49d521782ceb3b055e62dfbcd23b367490cb9ce` |
| `dist/Satrine-Browser-1.6.2.zip` | 140,922,691 | `284b1569bc388baa7525c8da61d74719c001b93acbd7c3e8abb2d740a5b1fe30` |
| `dist/win-unpacked/resources/app.asar` | 63,523,585 | `26dcbdcb9b69df677b317c9983c8712be19763abcf6e69476e671b65f8d1a468` |

- **Published release:** `node scripts/publish-update.mjs --notes-file dist/notes-1.6.2.txt`
  created GitHub release **v1.6.2** (id 495857952, name "Satrine 1.6.2", published
  2026-12-24T08:58:34Z), uploaded `Install-Satrine-1.6.2.exe` and `update-manifest.json`,
  verified the uploaded manifest (signed, version 1.6.2) and the installer address, and committed
  the signed manifest to `breakdown6509/satrine-updates@main`. Manifest: version 1.6.2, size
  140,930,899, SHA-256 `49a12558…`, publishedAt 2026-12-24T08:58:33.392Z, notes from
  `--notes-file` (694 characters). The script then exited 1: its immediate read-back of the
  committed legacy file got the previous manifest from GitHub's contents API (the commit itself
  succeeded). A direct check right after showed the contents API and the raw feed
  `https://raw.githubusercontent.com/breakdown6509/satrine-updates/main/update-manifest.json`
  serving the 1.6.2 manifest byte for byte (1,105 bytes, SHA-256
  `3a94e6de819fb5ed1eb859f47b6ff90679ddb9ac2aa664d7b5eaea4dc87795fc`), and
  `verifyUpdateManifest` accepts it (version 1.6.2, installer SHA-256). The follow-up commit
  retries the read-back up to 6 times, 2 s apart, with a unit assertion. The other three build
  files were uploaded to release 495857952 with the release-assets API (HTTP 201 each). The
  release now holds 5 uploaded assets; GitHub's sha256 digests of the four binaries equal the
  local SHA-256 values above.
- **Live update checks (no GitHub token):** `node scripts/check-update.mjs` exits 0 with 29 PASS
  lines: releases list, `selectGithubUpdate` for 1.6.1 / 1.6.0 / 1.5.x picks v1.6.2, 1.6.2 is up
  to date, installer address size and digest match, release manifest and legacy feed verify
  (version 1.6.2, same size and SHA-256), release body equals the signed notes, all four binaries
  answer HEAD 200 with the right length.
- **Desktop copy updated through the real in-app update:** the installed 1.6.1 copy found the
  release live and updated itself; its log (`%APPDATA%\Satrine\satrine.log`) shows:
  `08:58:48 Starting Satrine Browser 1.6.1`, `08:58:55 Automatic update check: Satrine 1.6.2 is
  ready. The update bar offers Update Satrine.`, `08:59:00 Starting verified update installer
  Install-Satrine-1.6.2.exe (version 1.6.2)`, `08:59:01 Satrine exited.`, then
  `09:01:32 Starting Satrine Browser 1.6.2` and `09:01:38 Automatic update check: Satrine 1.6.2
  is the newest version.` The downloaded installer in `%APPDATA%\Satrine\updates` is 140,930,899
  bytes, the same size as the local 1.6.2 installer. The installed copy now runs 1.6.2 (see the
  checks below), so the desktop version is the latest published version.
- **Installed desktop copy checks (after the update):**
  - `resources/app.asar` SHA-256 `26dcbdcb…` equals `dist/win-unpacked/resources/app.asar`; exe
    FileVersion 1.6.2, ProductVersion 1.6.2.0; registry `DisplayVersion` 1.6.2, `InstallLocation`
    `C:\Users\Twist\AppData\Local\Programs\Satrine Browser`, `KeepShortcuts` true.
  - Desktop `C:\Users\Twist\OneDrive\Desktop\Satrine Browser.lnk` and the Start Menu
    shortcut both target `C:\Users\Twist\AppData\Local\Programs\Satrine Browser\Satrine
    Browser.exe` with that folder as the working folder.
  - Installed-asar check (one-off script, 9 of 9 PASS): installed package version 1.6.2, asar
    hash equals the build, `Uninstall Satrine Browser.exe` sits next to the exe, the installed
    `lib/updater.js` exports `updateInstallerArgs` and returns
    `/currentuser /D=C:\Users\Twist\AppData\Local\Programs\Satrine Browser` for the install
    folder, and the installed `main.js` and `app/renderer.js` hold the desktop-target wiring and
    the new wording.
  - Installed-copy live check (one-off Playwright check, exit 0 on its up-to-date branch;
    temporary data folder, Tor and VPN off, no mock API): the installed exe reports version
    1.6.2 and update status `uptodate`, latestVersion 1.6.2, currentVersion 1.6.2, source
    `github`; the automatic check downloaded nothing. (The planned "installed 1.6.1 sees 1.6.2"
    variant was overtaken by the real update above, whose 08:58:55 log line is the same result.)
- **`npm run test:update`:** 26 of 26, exit 0.
- **`npm run test:installer`:** ran after the user's Satrine window closed, exit 0,
  `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, "INSTALLER DEFAULT FOLDER CHECK PASSED":
  silent default-folder install of 1.6.2; files, app.asar hash, exe version, Desktop and Start
  Menu shortcuts, uninstall entry, launch through the Start Menu shortcut with a temporary data
  folder ("Starting Satrine Browser 1.6.2") and clean close all passed.
- **Real installer with the updater's new arguments (exit 0, 21 of 21 PASS):** a one-off check
  ran the real `dist/Install Satrine.exe` through the same cmd chain as `main.js` (`cmd.exe /c`
  with `start "" "<installer>" /S <args>`, `/D` last and unquoted):
  - `/S /currentuser /D=C:\Users\Twist\AppData\Local\Temp\satrine-dcheck\Satrine Browser`
    while the registry still pointed at the Desktop folder installed 1.6.2 into the pinned temp
    folder (asar hash, FileVersion 1.6.2, DisplayVersion 1.6.2, InstallLocation = temp folder,
    KeepShortcuts, both shortcuts target the temp exe). `/D` therefore wins over the registry
    folder.
  - Silent uninstall of that temp copy (`Uninstall Satrine Browser.exe /S /currentuser`) removed
    the registry entry, the temp exe, both shortcuts and the temp folder.
  - `/S /currentuser /D=C:\Users\Twist\AppData\Local\Programs\Satrine Browser` (the
    updater's exact target for the desktop copy) restored 1.6.2 in the desktop install folder:
    asar hash equals the build, FileVersion 1.6.2, DisplayVersion 1.6.2, InstallLocation =
    desktop folder, KeepShortcuts true, Desktop and Start Menu shortcuts target the desktop exe.
  - Launch check after the restore (temporary data folder, no mock API): the desktop copy starts
    as 1.6.2, update status `uptodate` (latest 1.6.2, source `github`), startup log line
    "Starting Satrine Browser 1.6.2", no error line, clean close.
- **Non-ASCII install folders:** `updateInstallerArgs` allows only ASCII letters, digits, spaces
  and `._-\()` in the folder. A folder like `C:\Users\José\...` gets `/currentuser` only, so
  Setup uses the registry folder (`InstallLocation`) or the default per-user folder, which is
  the same desktop copy; only the "registry entry missing" pin is skipped.
- **GitHub Pages live check:** https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.6.2", "What's new in 1.6.2", "Version 1.6.2", the 1.6.2 download links and
  "Updates always apply to the Desktop version"; the 7 remaining "1.6.1" mentions are the
  historical feature labels and the 1.6.1 change log entry.
- **CI flake fixed:** the GitHub Actions "Unit tests" runs for `68f076f` (run 51550611700) and
  `cbd29b5` (run 51552224332) failed test 68 "Satine saves an interrupted crawl queue and
  continues it after a restart" in `test/search-engine.test.mjs` (`the page that was not fetched
  yet stays in the saved queue`, 0 !== 1). The test used `defaultDelayMs: 120`, so on a loaded
  CI machine the first local fetch
  took longer than the host delay and the second queued page started at once, before the
  test's 10 ms poll called `stop()`; nothing was lost (the second page was indexed). The test
  now uses `defaultDelayMs: 1500` with a comment, so the stop always lands while the second
  page waits for the host delay and stays in the saved queue. The search-engine file passed 3
  runs in a row (21 of 21 each) and `npm run test:unit` passed 149 of 149 in the follow-up
  commit; CI passed for `a4c59e5` (run 51552867785).
- **Audit follow-up:** one audit pass confirmed the desktop copy is 1.6.2 with the
  update-target hardening and named these gaps, fixed in the follow-up commit: the `/D`
  installer path was not yet run (now covered above by the real installer check, 21 checks),
  `test:installer` was skipped while the user's window was open (now run, 38 of 38), the notes
  character count (694, not 695), the second failing CI run (`68f076f`, run 51550611700) added
  to the CI flake note, the `scripts/check-update.mjs` example version (1.6.2), and this
  non-ASCII folder note. The audit's optional refactor (merging `installedDesktopDir` and
  `updateInstallerArgs`) and widening the regex to non-ASCII folders were not taken: they would
  change the shipped 1.6.2 code and need another release.
- **Not checked:** clicking Install update in the installed 1.6.2 copy (there is no newer
  version yet); clicking through the graphical assisted Setup wizard with `/currentuser
  /D=<folder>` (the real installer was run with those exact arguments through the same cmd
  `start` chain in silent mode, and the electron-builder 26.18.0 templates show how the assisted
  pages read the same switches); the portable folder and clean zip on a clean PC; code signing
  (still not configured, SmartScreen may warn).

## 1ax. Bookmark website icons and release 1.6.3 (December 24, 2026)

- **Request:** "also add the official website icons to the bookmarks if available instead of the
  Letter".
- **Implementation (commit `15d9954`):**
  - `lib/bookmark-icons.js` (new, pure helpers): `iconOrigin` (http/https origin only;
    javascript:, file:, data: and bad URLs give no origin), `parseIconLinks` (`<link rel="icon">`
    and `shortcut icon` links first, then `apple-touch-icon` / `precomposed`, relative links
    resolved against the page address, inline `data:image` icons checked, `mask-icon`,
    stylesheets, preload and unsafe links ignored, at most 4 candidates), `dataUrlForIcon` (byte
    sniffing and canonical base64 data URL for PNG, JPEG, GIF, ICO, WebP, BMP and a sanitized
    static SVG: no script, event handlers, foreignObject, external href/use, `url(...)`, style
    imports, doctype entities; max 64 KB, SVG max 24 KB, page HTML max 250 KB), `sanitizeIconDataUrl`
    (re-checks stored data URLs and rewrites the real image type) and `cleanIconCache` (drops bad
    origins and bad data, misses only for origins without an icon, newest 400 entries).
  - `main.js`: constants `BOOKMARK_ICONS_FILE` (`bookmark-icons.json` in the data folder), TTLs
    30 days for icons and 24 h for misses, 250 origins per run, concurrency 3. A dedicated
    in-memory session `session.fromPartition('satrine-bookmark-icons', { cache: false })` with the
    normal user agent and denied permissions is added to `proxySessions()`, so icon requests
    follow Tor, Free VPN or direct. `applyProxy()` calls `scheduleBookmarkIcons(600)`, so icons
    load only when `activeRouteReady()` (after Tor is ready); `saveBookmarks()` resets
    `lastSentCollections.icons = -1` and schedules a run. Fetch order per origin: GET `<origin>/`
    HTML (credentials omitted, no-store, 7–8 s timeouts, 250 KB limit) → first valid icon link,
    else GET `<origin>/favicon.ico`. No third-party icon host is contacted; responses are read
    with a byte cap. State carries `bookmarkIcons` (origin → data URL) only when `iconsRev`
    changes; dashboard favorites get `iconImage`; cache loads at startup and is saved after each
    run. Log line: `Bookmark icons: N website icon(s) loaded, M not available.`
  - `app/renderer.js`: `bookmarkIconForUrl()` and `bookmarkBadgeHtml()` pick the website icon
    first, else the custom bookmark letters (dialog) or the colored site letter. The bar, the
    Bookmarks dialog, and the overflow menu use it. The native menu needs PNG data URLs, so
    `bookmarkFaviconPng()` draws the icon on a 32×32 canvas (cached) and `bookmarkMenuIcon()`
    falls back to `bookmarkLetterIcon()`. `app/styles.css`: `.bm-letter.has-favicon` (17×17 px)
    and `.row-favicon.has-favicon` (28×28 px) keep the badge size with a white tile and inset
    border so dark icons stay visible; the image is `object-fit: contain`.
  - `app/tab-preload.js` and `app/newtab.html`: homepage favorites (My Favorite Websites) show the
    icon image in `.dash-fav-icon.has-icon` (white tile, 7 px inner radius; Easy Mode padding 9 px)
    and keep the letter badge when there is no icon. History and tab badges are unchanged.
- **Tests:**
  - `test/unit.test.mjs`: 2 new tests (icon helpers; main, renderer, CSS, newtab and preload
    wiring, and no third-party icon host). The bookmark overflow wiring assertion follows
    `bookmarkOverflowItems.map(async (b) => {`. Version check in `test/adblock.test.mjs` is
    1.6.3. Total 151 unit tests, 151 pass, exit 0.
  - `test/bookmark-overflow-e2e.mjs` now serves a 16×16 PNG at `/official-icon.png` with
    `<link rel="icon">` on the first local website, and a second local website on another port
    with no icon. New checks: the icon is fetched as a PNG data URL; all 12 bar chips show the
    icon (0 letters) at 17×17 px and the image is loaded; every More menu item uses a 32×32 PNG
    native icon; a second website without an icon keeps the `N` letter (state has no icon for it,
    the existing 12 keep theirs); `bookmark-icons.json` holds the icon and a miss for the other
    origin; the More menu with mixed icons lists hidden bookmarks with PNG icons; the Bookmarks
    dialog shows 12 icons (28×28 px, loaded) and 2 `N` letters; homepage favorites show the icon
    image for the icon site and the `N` letter for the plain site. 41 checks in total.
    `npm run test:bookmark-overflow` on the dev app: 41 of 41 pass, exit 0.
  - Packaged build (`SATRINE_E2E_EXE=dist/win-unpacked/Satrine Browser.exe`): 41 of 41 pass.
  - Installed desktop copy (`SATRINE_E2E_EXE=C:\Users\Twist\AppData\Local\Programs\Satrine
    Browser\Satrine Browser.exe`, temporary data folder): 41 of 41 pass. The first try timed out
    because a packaged/installed build lists the new tab view before the browser UI window, so
    `app.firstWindow()` returned the new tab page; the test now waits for the page whose URL holds
    `app/index.html` (follow-up commit).
  - `npm run test:e2e`: 47 of 47 pass; `npm run test:update`: 26 of 26 pass.
  - Visual check: temporary screenshots (deleted) of the dev app with three local icon designs
    and one plain site showed the icons in the bar and the dialog, the white tiles, and the
    homepage favorites card with three icons and one `P` letter tile.
- **Version bump:** `package.json` and both top-level fields of `package-lock.json` 1.6.2 → 1.6.3;
  `test/adblock.test.mjs` checks `pkg.version === '1.6.3'`.
- **Docs updated in `15d9954`:** `CHANGELOG.md`, `docs/RELEASE_NOTES.md` (1.6.3 section),
  `README.md` (1.6.3 links, bookmark icons feature, data folder, security wording about tab and
  history letters, tests count), `docs/index.html` (hero, download cards, "What's new in 1.6.3",
  change log 1.6.3), `docs/SEARCH_ENGINE.md` (151 tests), `docs/MOCK_RUN_README.txt` (1.6.3 notes
  and installer hash, used inside the clean zip).
- **Build (from `15d9954`, `npm run dist && npm run portable && npm run standalone`, exit 0):**
  electron-builder 26.18.0, Electron 45.8.2, unsigned. `python scripts/make-clean-zip.py`: two
  top-level files, CRC clean, README with CRLF (5,164 bytes, 98 CRLF ends). The packaged
  `app.asar` reports version 1.6.3 and holds `lib/bookmark-icons.js`, the `satrine-bookmark-icons`
  session in `main.js`, `bookmarkBadgeHtml` in `app/renderer.js` and `fav.iconImage` in
  `app/tab-preload.js`.

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,935,926 | `806a7c126e2af3f8492380aa4636866c033d2b88f92887041db9a4d745043f3d` |
| `dist/Satrine-Portable-1.6.3-win-x64.zip` | 184,135,510 | `8b3cb619ae6511297b0c64c3756e688f5fab41a81fa689644f004ae88bb02eb3` |
| `dist/Satrine-Standalone-1.6.3-win-x64.exe` | 123,433,566 | `976106f13679c27eb6fc5188ceab2a05af3fba873133396b306e4ea295ccde3c` |
| `dist/Satrine-Browser-1.6.3.zip` | 140,928,126 | `bccb262a34ea80cf3afd84b8eb292cdb7dac0bf52a81949e64bd7ec26d90d434` |
| `dist/win-unpacked/resources/app.asar` | 63,546,064 | `4e166c48e3c9c1f1aba64696ba7902c56d60c29351e0744e1b7e42e97252a160` |

- **Published release:** `node scripts/publish-update.mjs --notes-file dist/notes-1.6.3.txt`
  exited 0, created GitHub release **v1.6.3** (id 495932976), uploaded the installer
  (`Install-Satrine-1.6.3.exe`, 140,935,926 bytes) and `update-manifest.json` (1,591 bytes,
  SHA-256 `8a47b29a37b92c12946f436387846316acdfdf03b277838b9d2ea27180c63e11`), verified the
  uploaded manifest and installer address, and committed the signed manifest to
  `breakdown6509/satrine-updates@main`; the legacy feed read-back verified on the first try
  (notes 1,176 characters). The other three files were uploaded with the release-assets API (HTTP
  201 each): `Satrine-Portable-1.6.3-win-x64.zip`, `Satrine-Standalone-1.6.3-win-x64.exe`,
  `Satrine-Browser-1.6.3.zip`. The release now holds 5 assets; GitHub's sha256 digests of the four
  binaries equal the local SHA-256 values above.
- **Live update checks (no GitHub token):** the first `node scripts/check-update.mjs` right after
  the uploads exited 1 with 15 failures because GitHub's unauthenticated releases list did not yet
  show the three new assets (the release lookup a moment later showed all 5). The rerun exited 0
  with 29 PASS lines: releases list, `selectGithubUpdate` picks v1.6.3 for 1.6.2 / 1.5.x, 1.6.3
  is up to date, installer address, release manifest and legacy feed verify (version 1.6.3), the
  release body equals the signed notes, and all four binaries answer HEAD 200 with matching
  length, digest and size.
- **`npm run test:installer`:** exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  "INSTALLER DEFAULT FOLDER CHECK PASSED": silent default-folder install of 1.6.3 over the 1.6.2
  desktop copy; files, app.asar hash, exe version, registry, Desktop and Start Menu shortcuts,
  uninstall entry, launch through the Start Menu shortcut with a temporary data folder and clean
  close all passed.
- **Installed desktop copy (after `test:installer`):** installed `resources/app.asar` SHA-256
  `4e166c48…` equals `dist/win-unpacked/resources/app.asar`; exe FileVersion 1.6.3,
  ProductVersion 1.6.3.0; uninstall entry `DisplayVersion` 1.6.3, `UninstallString` runs the
  installed uninstaller with `/currentuser`; install registry `InstallLocation`
  `C:\Users\Twist\AppData\Local\Programs\Satrine Browser`, `KeepShortcuts` true; Desktop
  (`C:\Users\Twist\OneDrive\Desktop\Satrine Browser.lnk`) and Start Menu shortcuts target the
  installed exe. The installed asar reports version 1.6.3 and holds `lib/bookmark-icons.js`,
  `bookmarkBadgeHtml` and the icon session. The installed-exe `bookmark-overflow-e2e` run (above)
  passed 41 of 41 with a temporary data folder; no Satrine process was left running, and the real
  user data folder was not changed.
- **GitHub Pages live check:** https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.6.3", "What's new in 1.6.3", "Version 1.6.3", the 1.6.3 download links and "Bookmark
  website icons" (14 mentions of 1.6.3; the remaining 1.6.2 mentions are the historical label and
  change log entry). GitHub Actions "Unit tests" passed for `15d9954` (run 51562139547) and the
  Pages deployment succeeded (run 51562137254).
- **Not checked:** icons from real Internet websites (the icon tests use local HTTP test
  websites), icon fetching through a live Tor or Free VPN connection (the code only schedules a
  run after the route is ready and uses the shared proxy session list), HTTPS icon downloads on
  the real web, and a Windows cold start after installing. Code signing is still not configured,
  so SmartScreen may warn.

## 1ay. Bookmark icon fixes and release 1.6.4 (December 24, 2026)

- **Request:** follow-up from the audit of 1.6.3 (the bookmark website icons requested as "also
  add the official website icons to the bookmarks if available instead of the Letter").
- **Issues fixed (commit `00f8aab`):**
  - **AVIF:** `fetchIconBytes` asked for `image/avif`, which `dataUrlForIcon` cannot check, so a
    site choosing AVIF lost its icon. The Accept header is now
    `image/webp,image/apng,image/svg+xml,image/png,image/*;q=0.8,*/*;q=0.5`.
  - **Blank tile:** a file with a valid image signature but undecodable content was accepted and
    shown as an empty white tile. `app/renderer.js` now stores `data-icon-letter` (and
    `data-icon-custom`) on the badge and a capture-phase `error` listener replaces a failed image
    with the letter (custom style kept); `app/tab-preload.js` adds an `error` listener on the
    homepage favorite image that restores the letter text.
  - **LAN/localhost requests:** a public website could point a declared icon link (or a redirect)
    at localhost, the router or the LAN from the main process. `lib/bookmark-icons.js` adds
    `isPrivateHost()` (localhost, `.localhost`, `.local`, `.internal`, `.home.arpa`, loopback,
    10/8, 172.16/12, 192.168/16, 169.254/16, 100.64/10, 0/8, 224+, ::1, ::, fc00::/7, fe80::/10,
    ::ffff:a.b.c.d) and `iconTargetAllowed(origin, targetUrl)` (only the bookmark origin itself or
    a public http(s) host). `fetchIconBytes` checks it before every icon request. The icon session
    registers `webRequest.onBeforeRequest`, which cancels requests to private hosts unless the
    request origin is in `allowedPrivateIconOrigins`; a worker adds the bookmark origin to that set
    only while a local bookmarked site is fetched, so local test sites work and public sites
    cannot reach local addresses (redirects included).
  - **Misses:** timeouts, offline starts, 5xx, 429, 408 and network errors are no longer saved as a
    24-hour miss. `fetchIconBytes` returns `{ dataUrl, miss, transient }`; 404, 410, 204, an
    oversized icon file and a 200 answer that is not a usable image are `miss`, server errors and
    exceptions are `transient`. `fetchBookmarkIcon` returns `{ dataUrl, miss }` (miss only when
    `/favicon.ico` is a clear miss and nothing was transient) and tries `/favicon.ico` also when
    declared icons fail. Bodies are cancelled on rejected Content-Length and on non-HTML root
    answers.
  - **Write storm:** the worker called `saveBookmarkIcons()` (sync write + rename) and
    `broadcast()` for every loaded icon. It now marks the cache dirty and flushes at most every
    700 ms plus once in `finally` (save, broadcast only when icons loaded); a batch reschedules
    only when it started full (`queue.length >= 250`) and pending origins remain, so transient
    failures do not loop.
  - **Cache consistency:** `cleanIconCache(raw, options)` now takes `{ origins, now, iconTtlMs,
    missTtlMs }`, caps and sorts misses too; `saveBookmarkIcons()` uses it with the bookmarked
    origins and both TTLs and stores the cleaned result back in memory, so expired icons also
    leave memory and the 400-entry cap applies everywhere. `parseIconLinks` honors a `<base href>`
    in the page (http/https only).
- **Tests:**
  - `test/unit.test.mjs`: 152 tests, 152 pass, exit 0. New test covers `isPrivateHost` true and
    false tables, `iconTargetAllowed` (same origin, public CDN, localhost/LAN/file/data rejected,
    local site own port allowed, other local port rejected), `<base href>`, `cleanIconCache`
    options (allowed origins, icon and miss TTLs, newest first), the Accept header without AVIF,
    miss/transient rules, the `runFull` reschedule rule, no per-icon save/broadcast in the worker
    and the oversized-file miss.
  - `test/bookmark-overflow-e2e.mjs`: 47 checks (41 plus 6). New local servers: one with only
    `/favicon.ico` (returns the same PNG bytes) and one with a broken `/broken.png` (PNG signature
    plus junk). New checks: `/favicon.ico` is used when the page names no icon; its bookmark shows
    the loaded icon in the bar; the broken icon falls back to the `B` letter in the bar; the
    Bookmarks dialog shows the `/favicon.ico` icon and the `B` letter for the broken icon; after
    closing the app, closing all local servers and starting again with the same data folder, the
    cached icons load from `bookmark-icons.json` with the same data URL, 13 icons show in the bar
    (`12 + 1`; the broken icon falls back to `B`) and `0` new requests reach the icon server.
  - Dev app: 47 of 47 pass; packaged `dist/win-unpacked/Satrine Browser.exe`: 47 of 47 pass;
    installed 1.6.4 desktop copy with a temporary data folder: 47 of 47 pass.
  - `npm run test:update`: 26 of 26 pass. `npm run test:e2e`: 47 of 47 pass (one earlier run of
    this check exited 1; its log was removed before it was read, so the failing step is unknown
    and the rerun passed all 47 checks).
- **Version bump:** 1.6.3 → 1.6.4 in `package.json`, both top-level `package-lock.json` fields and
  `test/adblock.test.mjs`.
- **Docs updated in `00f8aab`:** `CHANGELOG.md` and `docs/RELEASE_NOTES.md` (1.6.4 section; the
  1.6.3 notes now say "active route" instead of "Tor" and "no usable icon" for `/favicon.ico`),
  `README.md` (1.6.4 links, icon feature note, tests 152 and 47), `docs/index.html` (hero,
  download cards, "What's new in 1.6.4", change log 1.6.4), `docs/SEARCH_ENGINE.md` (152 tests),
  `docs/MOCK_RUN_README.txt` (1.6.4 notes and installer hash, used inside the clean zip).
- **Build (from `00f8aab`, exit 0, electron-builder 26.18.0, Electron 45.8.2, unsigned):**
  `python scripts/make-clean-zip.py` made `Satrine-Browser-1.6.4.zip` (two top-level files, CRC
  clean, README 5,274 bytes, 100 CRLF ends). The packaged `app.asar` reports version 1.6.4 and
  holds `iconTargetAllowed`, the Accept header without AVIF, the icon `webRequest` handler, the
  batched flush, the renderer error fallback and the preload image error listener.

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,937,701 | `a80a69ced5fc6d79cf44e405f9040a5c68811eb02bc9638f00eb2eb4e418bff4` |
| `dist/Satrine-Portable-1.6.4-win-x64.zip` | 184,137,396 | `f070e30444883f80ed8efdf8c8cb95122145337a1b40aa4b64c52b3aead31be5` |
| `dist/Satrine-Standalone-1.6.4-win-x64.exe` | 123,453,994 | `d07e55063431624a914673f6b67d451253686cae52560d626a9f671fe68eb591` |
| `dist/Satrine-Browser-1.6.4.zip` | 140,929,967 | `995ab7b68489699c02aa2267b031a7773a7d184c853e338627c29149e8849131` |
| `dist/win-unpacked/resources/app.asar` | 63,553,079 | `7d6fa5dedc6ba1b9eb59258663a24e14d79d5b4a96c1761a4b16e797037ea6e6` |

- **Published release:** `node scripts/publish-update.mjs --notes-file dist/notes-1.6.4.txt`
  exited 0, created GitHub release **v1.6.4** (id 495972401), uploaded
  `Install-Satrine-1.6.4.exe` (140,937,701 bytes) and `update-manifest.json` (2,312 bytes,
  SHA-256 `dd1337db21dd7684f1ea8a94ac4fb8d1f7946d112f41b7016635872c3492cc28`), verified the
  uploaded manifest (signed, version 1.6.4) and installer address, and committed the signed
  manifest to `breakdown6509/satrine-updates@main`; the legacy feed read-back verified on the
  first try (notes 1,887 characters). The other three files were uploaded with the release-assets
  API (HTTP 201 each). The release holds 5 assets; GitHub's sha256 digests of the four binaries
  equal the local SHA-256 values above.
- **Live update checks (no GitHub token):** as with 1.6.3, the first `check-update.mjs` run right
  after the uploads exited 1 with 15 failures because GitHub's unauthenticated releases list had
  not yet shown the three new assets; the rerun about 12 s later exited 0 with 29 PASS lines.
- **`npm run test:installer`:** exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  "INSTALLER DEFAULT FOLDER CHECK PASSED": silent default-folder install of 1.6.4 over the 1.6.3
  desktop copy, including launch through the Start Menu shortcut with a temporary data folder.
- **Installed desktop copy (after `test:installer`):** installed `resources/app.asar` SHA-256
  `7d6fa5de…` equals `dist/win-unpacked/resources/app.asar`; exe FileVersion 1.6.4,
  ProductVersion 1.6.4.0; uninstall `DisplayVersion` 1.6.4 with `/currentuser`; install registry
  `InstallLocation` `C:\Users\Twist\AppData\Local\Programs\Satrine Browser`,
  `KeepShortcuts` true; Desktop and Start Menu shortcuts target the installed exe. The installed
  asar reports version 1.6.4 with `iconTargetAllowed`, the icon `webRequest` handler and the
  renderer letter fallback. The installed-exe bookmark-overflow e2e run passed 47 of 47; no
  Satrine process was left running.
- **Real user data observation (not caused by these checks):** the real data folder
  `%APPDATA%\Satrine` holds a `bookmark-icons.json` with 84 icon origins and 34 misses, written
  at 10:20:09Z during a Satrine 1.6.3 session in the app log (start 10:19:30Z, exit 10:20:09Z,
  route settings of the user). The file has real website origins (for example
  `https://www.mozilla.org`, `https://accounts.google.com`), so the icon fetch accepted real
  icons on the real network route. The 1.6.3 log has no `Bookmark icons:` summary line (that run
  saved per icon and the app closed at 10:20:09Z), which is consistent with the batching and
  final-flush change in 1.6.4. All icon e2e checks ran with temporary data folders and did not
  change the real bookmarks or settings.
- **GitHub Pages live check:** https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.6.4", "What's new in 1.6.4", "Version 1.6.4" and the four 1.6.4 download links (15
  mentions of 1.6.4; remaining 1.6.3 mentions are the feature label and change log entry). GitHub
  Actions "Unit tests" passed for `00f8aab` (runs 51568126971 and 51568110887); the Pages
  deployment succeeded (run 51568109013); "Unit tests" also passed for `478b75a` (run 51563675868).
- **Not checked:** icons from real Internet websites in the installed 1.6.4 copy (the installed
  e2e uses local HTTP test servers; the real-data observation above comes from the user's own
  1.6.3 run), live Tor / Free VPN icon fetches in a controlled test, HTTPS icon downloads in the
  e2e, a direct test that a public page linking to a LAN address is cancelled by the session
  `webRequest` rule (covered by `isPrivateHost` / `iconTargetAllowed` unit tests and wiring
  assertions only), and code signing.

## 1az. Import Successful message and release 1.6.5 (December 24, 2026)

- **Request:** "also when importing bookmarks make it display 'Import Successful' once importing
  is done only if it is successful".
- **Implementation (`a4863ae`, follow-up `a874de7`):** the Import bookmarks dialog keeps
  `importState.result` (the detail text), sets it only in the `res.ok` branch of
  `importSelected()` (other browser profiles) and `importHtml()` (bookmarks file), clears it when
  a scan, a profile import or a file import starts and on every failure branch (including a
  failed or canceled file dialog), and renders it as a green banner (`class="import-result ok"`,
  `role="status"`, `aria-live="polite"`, title `Import Successful` plus the escaped detail) at
  the top of the modal body. On finish the dialog resets `modal._scrollTop = 0`, so a dialog
  that was scrolled down scrolls back to the top and shows the banner; the success toast says
  `Import Successful — <detail>` (the old detail text is unchanged after the dash). In `main.js`,
  a profile import with no readable profile now returns `{ ok: false, error: 'None of the
  selected browser profiles could be read. Scan again and retry.' }` instead of a zero-profile
  success. The Welcome page `runImport()` success result has a `strong.bring-result-title` line
  "Import Successful" above a `span.bring-result-detail` line with the counts (error path
  unchanged). Advanced Mode `bm-import-file` and `bm-import-text` say `Import Successful —
  Imported: N new, M updated.` in the toast on success, store the detail in
  `C.st.bmImportResult`, clear it before a new import, and render an inline
  `#adv-bm-import-status` line (`Import Successful` pill plus the escaped detail) in the
  bookmarks panel, which also shows in Quiet Browsing Mode (errors always show there; errors and
  a canceled file dialog never show `Import Successful`). Dark and light theme rules were added
  for `.import-result` in `app/styles.css` and for the Welcome title/detail lines in
  `app/welcome.html`. Version 1.6.5 in `package.json`, both top-level `package-lock.json` fields
  and `test/adblock.test.mjs`; release docs, GitHub Pages, SEARCH_ENGINE counts, MOCK_RUN_README
  and the clean-zip README updated; built the four files, published release v1.6.5 (id
  496001513) with all five assets and updated the legacy feed.
- **Tests updated:** `test/e2e.mjs` import step checks that no `.import-result` banner exists
  before the import, shrinks the window to 1000×600, scrolls the dialog body to the bottom and
  asserts it is scrolled (`scrollTop > 0`), imports, and checks that the toast and the dialog
  banner say "Import Successful" with the counts, that the banner is inside the visible dialog
  body and that `scrollTop` is back at 0, then restores the window and checks the repeat import
  banner and toast also say "Import Successful"; `test/welcome-e2e.mjs` reads the title and
  detail elements for the first import, the consent import and the repeat import and asserts the
  title is "Import Successful"; `test/advanced-e2e.mjs` asserts the toast `Import Successful —
  Imported: N new, M updated.` and the inline `#adv-bm-import-status` line; `test/unit.test.mjs`
  adds a wiring test (Import Successful is set after the `res.ok` check and cleared on failure in
  both dialog imports, rendered in the banner, the two scroll resets, the zero-profile error in
  `main.js`, the Welcome success path after the error return, both Advanced Mode ok-branch
  messages with the inline status line cleared before a new import, and the dark/light CSS).
- **Checks:** unit 153 of 153; `npm run test:e2e` 47 of 47 on the dev app (after the scroll
  assertion was added; one earlier run failed because the 900×620 dialog body was not scrollable
  at the e2e window size, fixed by shrinking to the app's 1000×600 minimum) and 47 of 47 on the
  installed 1.6.5 desktop copy with a temporary data folder; `npm run test:welcome` 5 of 5 steps;
  `npm run test:advanced` 22 of 22 steps; `npm run test:update` 26 of 26 (no update code
  changed). The dev app was launched with a fake Chrome profile folder
  (`SATRINE_SCAN_LOCALAPPDATA`) and a temporary data folder at the start of the work; after the
  import the dialog showed the green "Import Successful / Imported 2 bookmarks from 1 profile"
  banner at the top and the toast "Import Successful — Imported 2 bookmarks from 1 profile"; the
  screenshot was viewed and the temporary folder was removed.
- **Audit follow-up:** one audit pass scored spec 8, design 5, correctness 6, quality 6 and
  named: the banner could be scrolled out of view after an import; Advanced Mode has no visible
  success in Quiet Browsing Mode (toast suppressed); zero readable profiles still returned
  `ok: true`; duplicated success blocks and a constant `title` in the dialog state; a brittle
  static unit test; and doc slips (a middle-dot example, "keeps the result in view", 30 vs 29
  PASS lines). Fixed in `a874de7`: dialog scroll reset to the top when the result shows (plus
  the e2e scroll/in-view check), inline Advanced Mode status line (plus e2e check), zero-profile
  error in `main.js` (plus unit assertion), dialog state keeps only the detail string, and the
  doc wording was corrected. Kept as they are: the static wiring unit test (beside the runtime
  e2e checks), and the dialog banner being re-created by `innerHTML` (the persistent banner and
  the toast still show the message).
- **Build (from `a874de7`, exit 0, electron-builder 26.18.0, Electron 45.8.2, unsigned):**
  `python scripts/make-clean-zip.py` made `Satrine-Browser-1.6.5.zip` (two top-level files, CRC
  clean, README CRLF line ends). The packaged `app.asar` reports version 1.6.5 and holds the
  dialog banner markup, the two scroll resets, the Welcome title element, both Advanced Mode
  toasts and `adv-bm-import-status`, and the zero-profile error in `main.js`.

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,938,024 | `07527ace02ab6cbd7a1b26ee784aef95cbd78c5ac54b7964a0025b0413aea72f` |
| `dist/Satrine-Portable-1.6.5-win-x64.zip` | 184,137,968 | `6033ca9d7098dac1e5f95ad2a8b38109d2fc471cac3a05654665a3f0057a2462` |
| `dist/Satrine-Standalone-1.6.5-win-x64.exe` | 123,438,016 | `bf07171773b90c303ae0621616072c862edda2e7213979a3022a198394e04412` |
| `dist/Satrine-Browser-1.6.5.zip` | 140,930,356 | `dae5f685c8bac7b24011838f5bdc4702f8064f5e60dfe765ee0261253af0ec80` |
| `dist/win-unpacked/resources/app.asar` | 63,555,627 | `36fc6060df889b3dbddcb024f57b01a98183e419a2fdc70fb4c4cefbca551060` |

- **Published release:** `node scripts/publish-update.mjs --notes-file dist/notes-1.6.5.txt`
  exited 0 from `a4863ae`, created GitHub release **v1.6.5** (id 496001513), uploaded the
  installer and `update-manifest.json`, and committed the signed manifest to
  `breakdown6509/satrine-updates@main`. After the audit fixes, `publish-update.mjs --force`
  replaced `Install-Satrine-1.6.5.exe` (140,938,024 bytes) and `update-manifest.json`
  (2,362 bytes), removed the old manifest/installer assets, and committed the new signed
  manifest; the release notes were replaced (notes 1,924 characters; legacy feed read-back
  verified). The three other old assets (ids 934037097, 934033432, 934036086) were deleted and
  the new files uploaded with the release-assets API (HTTP 201 each). The release holds 5
  assets; GitHub's sha256 digests of the four binaries equal the local SHA-256 values above.
- **Live update checks (no GitHub token):** `node scripts/check-update.mjs` on the first run
  after the uploads exited 0 with 29 PASS check lines plus the summary line "ALL LIVE UPDATE
  CHECKS FOR SATRINE 1.6.5 PASSED".
- **`npm run test:installer`:** exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`,
  "INSTALLER DEFAULT FOLDER CHECK PASSED": silent default-folder install of 1.6.5 over the 1.6.4
  desktop copy, including launch through the Start Menu shortcut with a temporary data folder.
- **Installed desktop copy (after `test:installer`):** installed `resources/app.asar` SHA-256
  `36fc6060…` equals `dist/win-unpacked/resources/app.asar`; exe FileVersion 1.6.5,
  ProductVersion 1.6.5.0; uninstall `DisplayVersion` 1.6.5 (key
  `...\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`); the installed asar reports version
  1.6.5 with the two dialog scroll resets, the Advanced Mode status line and the zero-profile
  error. The installed-exe `npm run test:e2e` run passed 47 of 47, including the import step's
  no-banner-before, "Import Successful" banner/toast, scrolled-back-to-top and banner-in-view
  checks. No Satrine process was left running.
- **GitHub Pages live check:** https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.6.5", "What's new in 1.6.5", "Version 1.6.5" and the four 1.6.5 download links (19
  mentions of 1.6.5; remaining 1.6.4 mentions are feature labels and change log entries). GitHub
  Actions "Unit tests" passed for `a4863ae` (runs 51572377886 and 51572352060) and for `a874de7`
  (run 51577375283); the Pages deployments succeeded (runs 51572350140 and 51577372769).
- **Not checked:** Import Successful in the installed copy by a manual click-through (the
  installed-exe run is automated, with a temporary data folder); the Welcome page and Advanced
  Mode results were checked by the dev-app e2e runs, not by a screenshot; the native file dialog
  failure and cancel paths are covered by code wiring assertions (the cancel path shows no
  toast, as before); code signing.

## 1ba. Code review bug fixes and release 1.6.6 (December 24, 2026)

- **Request:** "code review and bug fix and fix any errors you find."
- **Review:** nine read-only review subagents covered `main.js` (2), `app/renderer.js` (2), `lib/`
  core and feature modules, the Advanced Mode brain and panel, the built-in pages and tab
  preload, and `scripts/`. Each fix was confirmed by reading the code and with small `node -e`
  probes. Three review items were left as known limits: mouse gestures do not reach page
  content (needs a preload → main → renderer forwarding design), `make-portable` PowerShell
  interpolation, and the update manifest text-size check after load. All three were fixed in
  1.6.7 (section 1bb).
- **Fixes:**
  - Safe Browsing (`lib/safe-browsing.js`): per-brand ownership (`BRAND_ALIASES`, shared
    hosting excluded from company domains, regional ccTLD list) keeps google.co.uk,
    amazon.de, ebay.co.uk, paypal.me, someone.github.io and AWS hosts quiet while paypal.xyz,
    google.tk, paypa1.com, paypal.github.io and paypal.s3.amazonaws.com stay `danger`; the
    `@` trick check reads the authority only; a page title that is only the brand or the
    brand plus a sign-in word is a brand claim, news titles are not.
  - Bookmark icons, URLs and backup: `isPrivateHost` decodes IPv4-mapped IPv6
    (`[::ffff:7f00:1]`); `policyReferer` returns null on HTTPS→HTTP;
    `mergeBookmarksForRestore` compares cleaned URLs; `validateBookmarkImport` keeps bookmark
    ids so tags and notes apply.
  - Satine and search: `extractPage` does not read `data-href`/`data-name`; a query with only
    an exclusion is not empty; `importDocs` calls `_beforeWrite` before the transaction; the
    dashboard poll keeps typed limits (`cfgDraft`) and shows action messages even when the
    status did not change (`shownMessage`).
  - Tabs, containers, privacy, Tor: tab sleep and Advanced hibernation skip Side By Side and
    MultiView panes (and refuse a visible pane); changing a container between saved and
    temporary asks first, clears the old session and closes its tabs while keeping one normal
    tab open (also container delete); a second private tab awaits `privateSessionReady`;
    `TorManager.start()` uses `runId` so `stop()` during start wins; `app:clearData` awaits
    `saveRememberSessionCookies()`.
  - `main.js`: `openTorrentFolder` awaits `shell.openPath`; a resumed download returns to
    `progressing`; the update download aborts after 60 s without data; clicking the active
    theme keeps `themeAccent`; the search engine error names all engines; `themePayload`
    carries `appVersion`.
  - Advanced Mode: link check result uses `reachable` (not `ok`); `call()` checks own methods;
    site permission preset and container type changes keep their promises; blocked requests
    are recorded as `blocked`; layout replace uses one `incomingLayout`; bookmark import meta
    applies to the new ids; the status shows the real app version and container limit 30; the
    performance hint names Side By Side.
  - Vault and passwords: a failed `persist()` rolls back memory in `PasswordStore.save` and
    `VaultLock.confirmTotpSetup`/`disableTotp`.
  - UI: Import bookmarks and Welcome source checkboxes disable while busy or unreadable; star
    `aria-label`; Rescue load error; translate language change clears the old result; Quick
    Setup guards after awaits; AI helpers stop when the AI panel is closed; a failed setting
    save redraws the modal; the floating media remote refreshes after a command and on
    visibility change; Welcome closing card background, version placeholder and theme count
    (14).
  - Scripts: `publish-update.mjs` uses one notes text and requires a reported installer size;
    `make-clean-zip.py` requires the README first line to name the version; `build-signed.mjs`
    reports `StatusMessage` and treats an untrusted-signature `UnknownError` as a failure.
- **Tests added:** five tests in `test/unit.test.mjs` (Safe Browsing official sites and
  lookalike cases; icon guard, referrer, version order, search parsing, backup URL; failed
  vault save rollback; app wiring for torrent folders, downloads, private tabs, update
  timeout, hibernation, UI guards and scripts; Satine `shownMessage` and container confirmation
  are in the wiring test) and one in `test/advanced.test.mjs` (backup import keeps bookmark
  ids and meta). `npm run test:unit`: 158 of 158. `test/advanced-e2e.mjs` parks the test pointer
  at the top-left corner before it reads the default help line, because the real mouse pointer
  can rest over a tool tab when the Control Center opens.
- **Audit:** one audit pass scored spec 7, design 5, correctness 6, quality 7 and named three
  items, all fixed before the baseline build: (1) the new brand alias/TLD rules were too
  broad (paypal.xyz, paypal.github.io, paypal.s3.amazonaws.com and a bare "PayPal" title
  were missed) — replaced by per-brand ownership, shared-hosting exclusion, a regional TLD
  list and a narrow title rule, with those cases added to the test; (2) Satine dashboard
  actions gave no visible message when the status was unchanged — `shownMessage` now forces
  the redraw; (3) switching or deleting a container could close the last tab and quit the app
  — `cont-edit-save` asks first and `containerUpdate`/`containerDelete` open a normal tab
  before closing the last one. The audit also noted that visible-pane IDs have two owners and
  the version string is copied in `app/welcome.html`; these were left as is.
- **Checks:** unit 158 of 158 (after the version bump); `npm run test:e2e` 47 of 47 on the dev
  app and 47 of 47 on the installed 1.6.6 copy; `npm run test:advanced` 22 of 22;
  `npm run test:satine` 9 of 9; `npm run test:welcome` 5 of 5 (run before the last Safe
  Browsing and Satine dashboard edits); `node --check` on the changed JS files; Python AST
  parse of `scripts/make-clean-zip.py`; probes of the Safe Browsing cases against the real
  module. `npm run test:installer`: exit 0, `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`
  (installed 1.6.6 over the 1.6.5 desktop copy). Installed `resources/app.asar` SHA-256
  `e103c80e…` equals `dist/win-unpacked/resources/app.asar`; exe FileVersion 1.6.6; uninstall
  `DisplayVersion` 1.6.6. No Satrine process was left running.
- **Release:** version 1.6.6 in `package.json`, `package-lock.json` and
  `test/adblock.test.mjs`; built `npm run dist`, `npm run portable`, `npm run standalone`
  (`BUILD_EXIT=0`); `python scripts/make-clean-zip.py` passed its checks; GitHub release
  **v1.6.6** (id 496535988): `publish-update.mjs --force` replaced `Install-Satrine-1.6.6.exe`
  and `update-manifest.json` (the release had first been created with the old 1.6.5 installer
  in `dist/` by an accidental `--help` run of the publish script; that asset was replaced
  before any check), committed and verified the legacy manifest; the three other assets were
  uploaded with the release-assets API. All five assets are present and GitHub's sha256
  digests of the four binaries equal the local SHA-256 values below.
- **Live update checks (no GitHub token):** `node scripts/check-update.mjs` exited 0 with 29
  PASS lines and "ALL LIVE UPDATE CHECKS FOR SATRINE 1.6.6 PASSED".

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,941,710 | `8a656eae671cfbbb122308eeda3fc702e008150e13e46885cf68b243728e5902` |
| `dist/Satrine-Portable-1.6.6-win-x64.zip` | 184,142,880 | `c8e3fbc90161b801f98231c5eaca5ef286839d0e2ebf96c1bc5468b3a21b37ea` |
| `dist/Satrine-Standalone-1.6.6-win-x64.exe` | 123,448,451 | `7ba01867cf6b57221c64ea6f3039735a5228bc2c974d57308a666da962661b93` |
| `dist/Satrine-Browser-1.6.6.zip` | 140,934,334 | `85747f56860e9f25c5fce0b9fe063426700d8f35d44c1d466762f2b0159449bf` |
| `dist/win-unpacked/resources/app.asar` | 63,572,429 | `e103c80eb822d994559dacea723491a15661c45af21df7cfb6cb18f06367a933` |

- **GitHub Actions and Pages:** "Unit tests" run 51656320145 passed for `a3bbb6c`; "pages
  build and deployment" run 51656317938 succeeded; https://breakdown6509.github.io/satrine-browser/
  shows "Download Satrine 1.6.6", "What's new in 1.6.6" and "Version 1.6.6" (19 mentions of
  1.6.6).
- **Not checked:** manual click-through of the UI changes in the installed copy (automated e2e
  runs only; no screenshot was viewed); the mouse-position-free help-line check on an installed
  build; the container temporary-switch confirmation by a live click (wiring assertion only);
  code signing.

## 2. End-to-end coverage (47 checks)

The E2E script runs the real browser against a local test server, a local WebTorrent seeder and
a local signed update feed, then prints each step as it passes. Steps 1 and 3–47 cover the
existing browser: Welcome page, Tor, default browser registration and prompt, Satine search,
search engine change (now with Yahoo in the option list), normal tabs/address bar/HTTPS-Only/Tor
exit (fingerprint values, the reduced Chrome user agent and matching User-Agent Client Hints
brands, order and full version), cookies and tracker blocking, ad blocking with the free filter
lists (step 9: two ad requests cancelled and counted, base, id and class ad slots hidden while
normal content stays visible, ad image probes fail, the Settings switch off reloads the page and
shows the ads again with no new blocked ads, and the switch on blocks and hides them again),
Satrine AI, bookmarks/history/find/settings, themes and
branding, private tabs, downloads, PDF viewer, profile import, torrents, Easy Mode/accessibility/
Help, Password Vault, extension loading, Remember Me, Family Assist, Safe Browsing, theme gallery
and warm theme, Reading Comfort, vault breach check, voice commands, download center, and more.
Step 20 also checks dialog keyboard focus from toolbar buttons across redraws and focus restore, and
step 26 also checks flagged popups and risky popup content caught after load (section 1f).
The Remember Me next-start behavior is checked by the separate three-start test `npm run test:remember`
(section 1g).

Step 2 is new: **Welcome, New Tab, Settings, Help and Advanced Control Center pass axe-core accessibility checks** (passed in 5.3 s in the final dev run):
1. Runs axe-core 4.14.1 inside the New Tab page (its CSP blocks injected script tags, so the source is evaluated directly) and checks the result has no violations.
2. Opens Welcome from the Help menu, runs axe-core on the Welcome page and checks there are no violations; **Start browsing** closes Welcome again.
3. Opens Settings and runs axe-core on the whole browser window; no violations. Also checks the dialog is one `role="dialog"` named by its visible title "Settings" and described by its visible subtitle, the modal root is not a second dialog, keyboard focus starts inside the dialog, the High contrast switch is named by its visible title and described by its help text, the Tor shield button name includes its visible state, and the tab strip is a labelled group with separate **New Tab** and **Close tab** buttons and `aria-current` on the active tab.
4. Opens Help & Support, runs axe-core; no violations; checks the dialog name "Help & Support", subtitle, single dialog and focus.
5. Switches to Advanced Mode in Settings, opens the Advanced Control Center, runs axe-core; no violations; checks the dialog name "Advanced Control Center", that each tool card has its own open and pin buttons with no button nested in another button, and that the Advanced tools bar is a labelled group. Switches back to Standard Mode and checks it is applied.

Step 39 is new: **Settings search, categories and signed updates work** (passed in 2.0 s on the packaged app, 2.1 s on the development app):
1. Opens Settings and checks that the search box and all 16 category buttons exist.
2. Checks the engine list includes Google, Bing, DuckDuckGo and Yahoo.
3. Types search words: matching rows stay, other rows hide; a nonsense word shows the "No
   settings match" message; Clear restores every row.
4. Clicks the Passwords and Updates category buttons and checks that only that area shows, with
   the current version pill.
5. Checks the automatic startup check (it ran without a click, `SATRINE_UPDATE_AUTOCHECK_MS=1500`):
   the signed 9.9.8 feed is shown, **Check for updates automatically** is on, and the update bar
   at the top of the window says "Satrine 9.9.8 is ready." with the signed notes and an
   **Update Satrine** button; **Later** hides the bar for that version.
6. Runs the local update feed through these cases:
   - unsigned manifest → refused ("not signed"), no Download button, no version, no bar;
   - manifest changed after signing → refused ("signature is not valid"), version not shown;
   - correctly signed manifest for 9.9.9 → version shown, Download offered, Install not yet shown,
     the bar appears again for the newer version;
   - **Update Satrine** with installer bytes of the same size but different content (wrong SHA-256)
     → download refused ("failed its security check"), file deleted, Install not shown, "Try
     download again" in Settings, and the bar shows the error with **Try update again**;
   - Settings **Download update** with the correct bytes → download completes (progress 100%),
     SHA-256 of the saved file matches, Install offered, the download toast says "Update
     downloaded and checked. You can install it now.", and the bar shows the verified update
     with **Install update**. In portable mode (section 1af; toast wording fixed in section 1ah)
     there is no Install button: the Settings panel, the update bar and the download toast say
     that automatic install is not available in portable mode and that the downloaded installer
     must be run by hand. In the packaged app the bar states the install step and the click is
     not made (it would close Satrine and start Setup); in the development run the bar click
     tries the install step, is refused ("only be installed from the installed version") and the
     bar keeps **Try install again**;
   - feed offering the installed version → "newest version" (up to date) and the bar hides;
   - **Check for updates automatically** off and on again saves its value; turning it on checks
     the feed again.
7. Opens History, clears **Last hour** (only visits from the last hour are removed; the old
   imported fixture visits stay), then Undo restores the history count.

Step 40 is new: **Tabs can be pinned, grouped, duplicated, reopened and closed** (passed in
5.0 s on the packaged app):
1. Duplicate Tab opens the copy right after the original.
2. A pinned tab moves to the start of the strip, shows a pin mark, has no close button and says
   "Pinned tab" in its title; two pinned tabs sit together first; a pinned tab refuses a group;
   Unpin moves the tab back to the front of the normal tabs and restores the close button.
3. A group is created from a tab (named, colored pill in the strip), a second tab joins at the
   end of the same pill, the group is renamed and recolored (pill color and title change), one
   tab leaves while the group stays, and Ungroup all removes the pill.
4. **Tabs → Add Tab to New Group…** opens the dialog; a name and yellow color are saved; clicking
   the group label opens the edit dialog with the saved name; an empty name is refused; the new
   name is saved; **Ungroup all tabs** in the dialog removes the group.
5. **Close other tabs** leaves only the kept tab. The **Tabs** menu now enables only the tools
   that fit the active tab: Pin enabled; Unpin, Remove from Group, Close Other Tabs and Close Tabs
   to the Right disabled; Reopen Closed Tab enabled.
6. **Reopen Closed Tab** brings back the last closed tab, then the next older one; the
   **Tabs → Reopen Closed Tab** menu item brings back one more, and because that tab was pinned
   when it closed, it returns pinned (first in the strip, pin mark, no close button).
7. **Tabs → Duplicate Tab** copies the pinned tab right after it and keeps it pinned. **Tabs →
   Unpin Tab** unpins the active copy and leaves the original pinned tab pinned; **Pin Tab** and
   **Unpin Tab** work from the application menu and the menu switches its enabled items each time.
8. The test cleans up to one fresh unpinned New Tab with no group pill, so step 47 can close the
   last tab.

Step 41 is new: **Explain it in Easy Mode explains highlighted and right-clicked words and follows
its toggle** (passed in 4.1 s in the final dev run and 4.0 s on the final packaged app):
1. Opens `/explain-page` (a local page with "The CPU needs replacing soon.", "router" and a long
   paragraph) and Settings: the **Explain it** row sits in Easy Mode and is on by default. Turns
   Satrine AI off for this check so the built-in plain-words list answers at once, then switches
   to Easy Mode.
2. Highlights "CPU" and dispatches a mouse-up: the in-page **Explain it** button appears inside
   the visible page next to the selection (at least 40 px tall) with the accessible label "Explain
   this in simple words". A real mouse click on the button (the button ignores scripted clicks)
   hides it and opens the Explain it dialog with the picked word, the offline plain-words answer
   for CPU ("central processing unit", "brain") and the **Built-in plain-words answer (offline,
   not AI)** source line.
3. **Explain it simpler** asks again and shows the shorter answer ("CPU means central processing
   unit.").
4. A selection over 600 characters shows no button.
5. Right-click checks (the test captures page menu templates without opening a native popup and
   builds the real menu so Electron validates the template): right-clicking the word "router" with
   no selection offers **Explain “router” in Simple Words**; the item opens the dialog with the
   router answer. Right-clicking the accented word "café" with Satrine AI off offers **Explain
   “café” in Simple Words** and opens an error dialog that says Satrine AI help is turned off,
   with no Try again button and no Easy Mode text. Right-clicking highlighted "CPU" offers
   **Explain it in Simple Words** (with Copy still there) and opens the dialog with the selected text.
6. The **Explain it** toggle in Settings is switched off through the UI: no button appears on a
   highlight and the page menu has no Explain item (the normal Back/Forward/Reload page menu
   stays). The toggle is turned back on, then Standard Mode is restored: the button and the menu
   item stay hidden. Finally the defaults (AI on, Explain it on, Standard Mode) return and one
   clean New Tab is left for step 47.

The Explain it step uses the built-in word list with Satrine AI off, so it does not depend on the
free AI services. The AI path (prompt, `task: 'explain'`, forced simple-language mode, only the
picked words sent with `useContext: false`) is covered by unit checks and was also tried by hand in
the dev app: selecting "The CPU needs replacing soon." in Easy Mode with Tor connected and AI on
returned "CPU means Central Processing Unit. It is the brain of the computer that runs programs and
does the thinking. This sentence means that part is getting old or broken and should be replaced
soon." from Kilo Gateway. That try was made before the AI request was changed to send only the
picked words; the changed request shape is covered by the unit check and code review, not by a
second live AI try.

Step 42 is new: **Restore to default resets the theme and settings and brings the original Satrine logo back** (passed in 0.6 s in the development app):
1. On the clean New Tab left by step 42, uploads a test PNG as the theme background (mocked file dialog), saves a Quick Link (`shopping` → `https://example.com/shop`) and a Quick Shortcut (`My Link`), then turns on Warm Amber, a violet custom accent (`#a78bfa`), Easy Mode, Large text, tracker blocking off, the bookmarks bar off and the homepage `https://example.com/`: the theme payload reports `logoOriginal: false` and the title bar and New Tab logos are painted through `satrine-logo-tint`.
2. Opens Settings and clicks **Restore to default**: the row swaps to **Yes, restore defaults** and **Cancel** with the question "Restore the theme and settings to their default values now?" and keyboard focus is on **Yes, restore defaults**. **Cancel** keeps the Warm Amber theme and returns focus to **Restore to default**.
3. Confirms **Yes, restore defaults**: theme `space`, empty `themeAccent`, Standard mode, normal text size, tracker blocking and the bookmarks bar back on, empty homepage, cleared theme background settings and `logoOriginal: true`; `theme-background.img` is deleted from the data folder; bookmarks, history, the first-run marker, the Quick Link, the Quick Shortcut, automatic update checks (on) and the single open tab stay; the open Settings dialog shows Satrine Dark again.
4. Closes Settings: the title bar and New Tab logos show the original artwork (`brand/satrine-mark.png` loaded, `logo-original` class set, no `satrine-logo-tint` or `url(` in the computed filter, drop shadow kept) and the filter differs from the tinted filter captured before the restore.

Step 44 is new: **Side By Side shows two pages next to each other in equal halves** (passed in 2.5 s in the development app and 2.6 s in the packaged app before the section 1aa update; new timings are in section 1aa):
1. Opens `/tab-page?n=left` in the clean New Tab, opens a second tab and loads `/tab-page?n=right`. Right-clicks the left page (the test captures the page menu template and builds the real menu, so Electron validates it): the **Side By Side** submenu has **Open a New Tab on the Right** and **Put “Tab page right” on the Right**, and no **Stop Side by Side** before a split exists.
2. Clicks **Put “Tab page right” on the Right**: `sideBySide` is `{leftId, rightId}`, the right-clicked page stays active, both page views are visible in equal widths (within 1 px), the same height as the page area, the left pane starts at the left edge, the right pane ends at the right edge, the 6 px gap holds the visible `#side-divider`, and both pages are still loaded. A focus (click) in the right pane makes its tab active and the address bar shows the right pane address.
3. Right-clicks the right pane: the submenu offers **Stop Side by Side**; clicking it clears the split, hides the divider and makes the right page view fill the whole page area again.
4. Right-clicks the left page again and clicks **Open a New Tab on the Right**: a third tab opens as the active tab in the right pane, the address bar takes keyboard focus, and after `go('/tab-page?n=second')` both panes are visible in equal halves (page 1 on the left, the second page on the right) with the left page still loaded.
5. Navigates the right pane to `/video-page` and clicks its Play button with a real mouse event (`sendInputEvent`): `sideBySide.fullscreenId` is the right tab, the page enters HTML5 full screen, the window goes full screen, only that pane is visible, its view fills the whole window content area at 0,0 (the whole screen, taller than the page area, covering the title bar and toolbar rectangles), and the divider hides. One Escape on that page leaves HTML5 full screen, returns the window to its standard size (within 2 px of the bounds before) and returns to the split: `fullscreenId` is null, both panes are visible again in equal halves (page 1 and the video page) below the visible toolbar, the split keeps the same two tabs, and the divider shows again.
6. Opens a normal New Tab: the split ends (`sideBySide: null`). Closes the other tabs and leaves one clean New Tab for step 45.

Step 45 is new: **Escape leaves full screen and returns the window to the normal size** (passed in 1.4 s in the development app and 1.2 s in the packaged app before the section 1aa update; new timings are in section 1aa):
1. Navigates the clean New Tab to `/video-page` (a local page with a Play button that calls `requestFullscreen()`). Records the window bounds, sets the window full screen through the BrowserWindow API (the state F11 toggles), waits until `isFullScreen()` is true and the window is larger, sends Escape to the page `webContents`: the window leaves full screen and its bounds return to the earlier size (within 2 px).
2. Clicks the Play button with a real mouse event (`sendInputEvent`): the page enters HTML5 full screen (`document.fullscreenElement` is `HTML`) and the window goes full screen; the only visible view is the video page, filling the whole window content area at 0,0 (the whole screen, over the toolbar, taller than the page area). One Escape returns `document.fullscreenElement` to `null`, leaves full screen, restores the earlier bounds and puts the page back in the page area below the visible Satrine toolbar. A further Escape keeps the normal window and the same size.
3. Enters full screen again and sends Escape to the window UI (`win.webContents`): the window leaves full screen and its bounds return to the earlier size.
4. Opens a clean New Tab and closes the other tabs, so one clean New Tab is left for the last step.

Step 46 is new: **Back up my Satrine and Restore brings back bookmarks, favorites, history, notes, reminders and settings** (passed in 2.5 s in the development app and 2.5 s in the packaged app):
1. Adds a favorite bookmark (`https://favorite.example/`, `onHome: true`), a plain bookmark, a history visit on `/page?backup=1`, a note, a reminder and three setting changes (homepage, search engine Bing, text size Large).
2. Opens Settings and clicks the **About Satrine** category: the **Back up and restore** section shows **Back up my Satrine**, **Restore my Satrine** and the note that saved passwords are never in the file; searching `Back up my Satrine` finds the row. Clicks **Open Password Vault**: the Password Vault dialog opens (setup form, because the vault was erased earlier); closes it and opens Settings again.
3. Clicks **Back up my Satrine** with a mocked save dialog: the JSON file is written with `kind: 'satrine-backup'`, `vaultIncluded: false`, no `passwords` field and no saved password text, the favorite bookmark with `onHome: true`, the plain bookmark, history visit, note, reminder and settings, and without `extensionPaths`, `torEnabled` or `themeBackground`. Then uses **Help → Back up my Satrine...** with a mocked save dialog and checks the second backup file holds the favorite bookmark and keeps the vault out.
4. Removes both bookmarks, the history visit, the note and the reminder, changes the three settings, and adds a new bookmark and note after the backup.
5. Clicks **Restore my Satrine** with a mocked open dialog and answers Cancel: the question names the backup contents and says saved passwords are not changed; the current data stays.
6. Restores for real: the state and the toast show `Restored 2 bookmarks (1 homepage favorite), 1 history visit, 1 note, 1 reminder and 3 settings.` (only changed settings are counted); the favorite appears once; the bookmark and note added after the backup stay; the note and reminder lists return the restored items; `bookmarks.json`, `notes.json` and `reminders.json` on disk hold them.
7. Restores the same file again: the toast reports 0 bookmarks, 0 history visits, 0 notes, 0 reminders and 0 settings, with no duplicate favorite. Changes the homepage to `https://menu-help.example/` and uses **Help → Restore my Satrine...** with a mocked open dialog and confirm box: the homepage returns to `https://home-backup.example/`, the confirm box is titled `Restore my Satrine?` and the toast reports `Restored 0 bookmarks (0 homepage favorites), 0 history visits, 0 notes, 0 reminders and 1 setting.` Closes Settings and leaves one clean New Tab for step 47.

Step 47: closing the last tab closes the window and exits Satrine.

The E2E run uses a throwaway Ed25519 key pair for the update feed through
`SATRINE_UPDATE_FEED` (loopback HTTP) and `SATRINE_UPDATE_PUBLIC_KEY`. The embedded Satrine
public key is checked separately in the unit tests (see section 1).

Note on test runs: earlier runs from source (dev mode) hit known external free-AI rate limits
("All free AI services are busy or rate-limited", HTTP 403 from the free keyless providers). Two
real issues found by those runs were fixed before the final build: the E2E check of the hidden
passwords switch (it is styled as a slider, so the test now checks the visible row) and the
download-fingerprint test payload (same size, different bytes). One timing flake in the favorite
edit step pointed to a real bug: a background state update could rebuild the Bookmarks dialog and
reset fields that were not focused. The edit form now keeps what is already typed. The first
packaged run of that build passed all 39 checks on the first attempt.

After the final review, the update install path was changed: release notes and the publish date
are now part of the signed update list; **Install update** closes Satrine and opens the normal
Satrine Setup window instead of starting a silent installer; portable and single-file builds show
that automatic install is not available; older downloaded installers are removed when a new one
is downloaded; and a failed installer start keeps the verified file so Install update can be tried
again. The source was rebuilt and every check was run again on that build (63 unit tests, all 39
E2E checks on the packaged app, the standalone smoke test, and the silent install / launch /
uninstall check in section 4). The manual checks in sections 5 and 6 on the previous build (settings
probe with no update feed, forced renderer crash recovery, asar hash check) were re-checked on that
build where the result depends on files that changed: the asar and the installed copy match.

After the tab tools were added (pin/unpin tabs, tab groups, duplicate tab, reopen closed tab with
`Ctrl+Shift+T`, close other tabs), a dev-mode run failed once in the new step because the test
counted the tabs inside the group pill before the renderer had redrawn it (the screenshot showed
the pill with both tabs). The test now waits for each redraw before it checks the tab strip. The
final dev run and the final packaged run passed all 40 checks; the source was rebuilt and the
standalone smoke test and the silent install / uninstall check were run again on the final
artifacts (64 unit tests, 40 E2E checks, standalone smoke test, installer check with 0 failures).

After an audit of the tab tools, five points were fixed: a normal quit now saves tab groups with
the session (before, only tabs were written, so groups were lost on every normal quit); a closed
tab keeps its pinned state and group, so Reopen Closed Tab and Rescue's restore-closed bring it
back pinned or in its group when that state is still valid; the Tabs menu enables only the tools
that fit the active tab and shares its close handlers with the tab context menu; the group dialog
shows "This tab group no longer exists" if the group is removed while the dialog is open instead
of turning into a new-group dialog; and a color swatch keeps keyboard focus after the dialog
redraws. The end-to-end step also checks the Tabs menu enabled states and that a reopened pinned
tab and its duplicate stay pinned. The source was rebuilt again and the unit tests, the packaged
end-to-end run, the standalone smoke test and the installer check were run on the final artifacts
(see sections 1, 3 and 4). One dev-mode retry in this pass failed on external services (Tor check
timeout, then a free-AI translation rate limit) and passed on the next run.

After Explain it was added (Easy Mode only: an **Explain it** button above highlighted text,
right-click menu items for a word or a selection, an offline plain-words answer for 61 common
terms, an AI answer when Satrine AI is on, and an on/off toggle in Settings), the first builds
passed the dev and packaged runs. Then an audit of the feature led to these fixes: an AI answer
now sends only the picked words (`useContext: false`) instead of also attaching the page title,
address and 7,000 characters of page text; right-click word lookup understands words in any
language, not only English letters; popup pages get `enabled: false` from `explain:state`, so
they no longer show a button that did nothing; the dialog sequence number is no longer reset on
open, so a late answer for a closed dialog cannot land in a new one; the in-page button ignores
scripted clicks (`isTrusted`) and needs a real mouse click; runs of three or more double quotes
in the picked text are changed to single quotes so they cannot close the prompt fence, and the
prompt says the fenced text is data, not instructions; when Satrine AI is off and the word is not
in the built-in list, the dialog shows the real message with no Try again button and no Easy Mode
note; repairing settings now updates the in-page button state in open tabs; two grammar slips in
the offline answers were fixed and the ambiguous `passcode` alias now maps only to password; and
the new E2E step now clicks the button with a real mouse click, right-clicks the accented word
"café" to check Unicode lookup and the AI-off error dialog, and had a wrong whitespace regex in a
test helper fixed. In this pass one dev run failed in the translation step on the external free-AI
rate limit; the next run passed and the new step passed in 4.1 s. The source was rebuilt; the
packaged run passed all 41 checks on the first try (new step in 4.0 s); the standalone smoke test
passed; and the installer check passed all 27 checks with `INSTALL_CHECK_FAILS=0` (67 unit tests,
41 E2E checks). A real-AI try by hand in the dev app (Easy Mode, Tor connected, AI on, highlighted
sentence) returned an AI explanation from Kilo Gateway; it was made before the request was changed
to send only the picked words, so a live AI answer with the final request shape was not repeated
(unit checks and the packaged E2E cover the request and the offline path).

After the homepage fix request (the Satrine icon on the New Tab page must match and change with
the theme), the emblem on New Tab now keeps the same artwork (`brand/satrine-mark.png`) and takes
the colors of the active theme or custom accent color through an SVG filter
(`#satrine-logo-tint` in `app/newtab.html`). `lib/theme-color.js` turns the five theme logo colors
into filter table values, `themePayload()` sends them as `logoFilter` and `logoFilterContrast`,
and `app/tab-preload.js` (`applyNewTabLogo`) writes them into the filter on every theme or color
change; high contrast mode uses the yellow contrast colors, light theme gets a softer shadow, and
the static values in the HTML are the Satrine Dark defaults for the moment before the browser
sends the theme. The theme step in the E2E script now checks the tint values on the visible New
Tab after a dark-lifted color pick, a live color wheel pick, a Settings pick, and after switching
to Warm Amber and Satrine Light and back to the saved theme and accent. Spot checks by hand in
the dev app with screenshots showed the blue logo in Satrine Dark and Satrine Light, amber in
Warm Amber, yellow in High Contrast and in the high-contrast option, and green with a custom
`#00ff00` accent. An audit pass confirmed the feature in the real app for the system theme,
extreme custom colors, a private New Tab and several open New Tabs. Its worthwhile clean-up
points were then fixed: the unused `--logo-*` variables were removed from the New Tab page (the
preload only sets them for the other built-in pages), the remaining "fixed logo" wording in
`README.md` and a comment in `app/renderer.js` were corrected, and the E2E theme step now also
checks that the logo is painted through the `satrine-logo-tint` filter and that the
high-contrast accessibility option switches the logo to the yellow contrast colors and back.
The final dev run and the final packaged run passed all 41 checks on the first try (theme step
in 1.8 s in dev and 1.8 s on the packaged app; Explain it step in 4.1 s and 4.3 s). The source
was rebuilt; the standalone smoke test passed; and the installer check passed all 27 checks with
`INSTALL_CHECK_FAILS=0` (67 unit tests, 41 E2E checks). The unit tests now also cover the tint
table values, the static New Tab defaults, the removed New Tab logo variables and the theme
payload and preload wiring.

After the sign-in fix request (Google showed "This browser or app may not be secure" on YouTube
sign-in), the cause was found: the browser sent a Chrome user agent and Chrome User-Agent Client
Hints while the page's own signals (Electron build, client hints that did not match real Chrome,
UTC timezone, software WebGL string, removed WebRTC) did not agree. Google accepts Electron's own
user agent on its sign-in hosts, so `accounts.google.com` and `accounts.youtube.com` now use
`app.userAgentFallback` everywhere: `main.js` sets it in the `User-Agent` header for requests to
those hosts, switches the whole webContents user agent when a tab or popup (or a redirect)
navigates onto them (`applyBrowserIdentity`, set back to the Chrome user agent on other sites),
and passes the Chrome brand list and the sign-in host list to the preload in one
`--satrine-identity` argument. The preload skips fingerprint shielding on those hosts, so the
page, its frames and their requests all report Electron's identity and Chromium's native client
hints, timezone, graphics and WebRTC values. Section 1ao later removed the preload's scripted
`navigator.userAgent` override on those hosts too; the native getter now returns the user agent
that `main.js` sets on the webContents. Other
websites keep the Chrome-style identity. `lib/user-agent.js` builds Chrome's real GREASE brand,
version and order for the bundled Chromium version (checked against measured desktop Chrome
values for major versions 150–161). `main.js` sends the reduced `Chrome/<major>.0.0.0` user agent
and, like desktop Chrome, only the low-entropy hints (`Sec-CH-UA`, `-Mobile`, `-Platform`) unless
a site asks for more with an `Accept-CH` response header (remembered per origin for each
session); the preload returns real camelCase names from `getHighEntropyValues` (the old lowercase
lookup dropped `fullVersionList`). By-hand probes of the real app without remote debugging
(`navigator.webdriver` false, fresh profile per run) showed the standard "Sign in to continue to
YouTube" page (`flowName=WebLiteSignIn`); the top page, the `accounts.google.com/_/bscframe`
frame and the `accounts.youtube.com/accounts/CheckConnection` frame all reported Electron's user
agent and the native `Not:A-Brand 8, Chromium 156` brands. A made-up address then got the normal
"Couldn't find this account" answer (not the rejection page) in a normal tab, a private tab, a
sign-in popup opened from YouTube (`window.opener` kept) and with the Tor shield connected
(`Tor connected on 127.0.0.1:19050`). On `https://httpbin.org/headers` the first load sent the
reduced Chrome user agent, the three low-entropy hints, DNT and Sec-GPC and no other
`Sec-CH-UA-*` headers; after an `Accept-CH` response asked for `Sec-CH-UA-Arch`,
`Sec-CH-UA-Form-Factors`, `Sec-CH-UA-Full-Version-List` and `Sec-CH-UA-Platform-Version`, the
next request carried exactly those four extra hints. Remote-debugging probes that set
`navigator.webdriver` to true still got the rejection page after the email step, which matches
the difference between the test harness and a normal launch. A full sign-in with a real Google
account (password, 2FA) was not performed, because no account credentials were used; the checks
stop at Google's normal account-lookup answer, and a "Sign in with Google" button inside a
third-party page was not tested. The dev E2E and packaged E2E runs passed all 41 checks, the
standalone smoke test passed, and the installer check passed all 27 checks with
`INSTALL_CHECK_FAILS=0` (67 unit tests, 41 E2E checks). The unit tests now cover the brand list
for major versions 150–161, low-entropy default headers and `Accept-CH` opt-in hints, the reduced
user agent, the sign-in host header path, request identity for subresources of sign-in pages,
the webContents identity switch at navigation and redirects, the single preload argument and the
skipped fingerprint shielding.

After the desktop icon request (make the icon without the blue background, just the emblem,
replace the desktop icon, same size as the Chrome and Edge icons, no "Satrine Browser" wording),
both icon generators now draw only the planet emblem on a transparent square with the same fill
value (`ART_WIDTH_RATIO = 0.953` in `scripts/make-icon.cjs`, `ICON_FILL = 0.953` in
`scripts/make-brand-assets.py`): the artwork is trimmed to its visible pixels (a page script in
`make-icon.cjs`, `app_icon()` in the Python script) and scaled so the emblem spans 487 px of the
512 px canvas width (95%), as wide as the icons extracted from `chrome.exe` and `msedge.exe` on
this machine (about 30 px of 32 px; the Satrine emblem is 24 px tall at 32 px because the
artwork itself is wider than tall). The small-size brightness filter and the navy tile code
(`rounded_tile`) are removed, so both scripts draw the same icon for `build/icon.png`,
`build/icon.ico` and the favicon files. Measured on the new files: `build/icon.png` visible
emblem 487 x 373 px, centered (255.5, 256.0), transparent corners and edges, 11 px of clear
space at the alpha edge on each side; `icon.ico` carries PNG images at 16, 24, 32, 48, 64, 128
and 256 px, and its 32 px frame is 30 x 24 px with a transparent corner and top row;
`favicon.png` is 64 px with a 60 x 46 px emblem on a transparent background. Before the change
the emblem was 384 px wide on the 512 px navy tile (75%). Re-running
`python scripts/make-brand-assets.py` kept
`satrine-mark.png`, `satrine-logo.png` and `satrine-square.png` byte for byte and changed only
the icon and favicon files. Icons extracted with `System.Drawing.Icon.ExtractAssociatedIcon`
from `dist/win-unpacked/Satrine Browser.exe`, `dist/Install Satrine.exe`,
`dist/Satrine-Standalone-1.0.0-win-x64.exe` and the installed
`%LOCALAPPDATA%\Programs\Satrine Browser\Satrine Browser.exe` are 32 x 32 with a transparent
corner and the emblem (no navy background); `build/icon.ico` is compiled into the executables,
while `app/brand/favicon.ico` and `favicon.png` inside `app.asar` match the new files by SHA-256.
The unit test decodes `build/icon.png`, `favicon.png` and the 32 px and 16 px frames of
`icon.ico` pixel by pixel (transparent corners and top edge, opaque center, centered emblem
476–496 px wide and wider than tall, 32 px emblem 30 px across, 7 ICO sizes with matching
embedded PNG dimensions) and 67 unit tests pass. The packaged E2E run passed all 41 checks on
the first try, the standalone smoke test passed, and the installer check passed all 27 checks with
`INSTALL_CHECK_FAILS=0` (67 unit tests, 41 E2E checks) and put the new build in the default
install folder with the Desktop shortcut pointing at it. The Desktop screenshot after
`ie4uinit.exe -show` shows the Satrine Browser shortcut with the new transparent emblem icon
next to the Google Chrome icon, at about the same width.

After the code review request (review the code, fix errors, review again, then make the installer and
check that it installs on Windows), six read-only reviewers covered `main.js` (both halves),
`preload.js` and `app/renderer.js`, every `lib/` module, `app/tab-preload.js` and the built-in
pages, and the build and installer setup. Every finding was checked against the code before it was
fixed. The confirmed defects that were fixed: (1) the Install update helper used `timeout /t 2`
with ignored stdin and unquoted `cmd.exe` arguments, so the installer never started; it now waits
with `ping -n 3 127.0.0.1 >nul` and passes `windowsVerbatimArguments: true`; (2) `applyProxy()` now
calls `flushPendingNavigations()`, so tabs held while a route was connecting load when Satrine
switches to Direct; (3) `restartTorService()` from the off state now delegates to
`setTorEnabled(true)` (pauses torrents, stops the Free VPN, blocks traffic) and both callers await
it; (4) turning the Free VPN on and Retry VPN now set `vpnReady = false` and call `applyProxy()`
before `startVpn()`; (5) dialog buttons with `data-action="open-settings"` (Help, Rescue, Reading
Comfort, Privacy Checkup, Learn) now open Settings; (6) **Select all profiles** in Import uses the
same importable rule as the list (history, settings and password-only profiles included);
(7) a new Password Vault login keeps its whole typed form (website, site name, user name, password and category) when the dialog redraws: the draft is stored in `vaultDraft` and updated from the dialog's `input` and `change` events, and a save, lock or close clears it (the first attempt read the values from the old DOM before the redraw, so the saved login stayed in the form; the end-to-end vault step caught this and passed after the change);
(8) `isLoopbackHost` in `lib/url-utils.js` and `isLoopback` in `lib/safe-browsing.js` accept only a
real `127.x.x.x` address, so `127.example.com` is no longer treated as local; (9) `resolveInput('[::1]:3000')`
returns `http://[::1]:3000/`; (10) CSV password import keeps a password that contains a line break
(quote-aware `splitCsvRecords`); (11) out-of-range numeric entities in bookmark HTML are dropped
instead of throwing; (12) `explainError` ignores prototype keys such as `constructor`; (13) a
non-finite Satine `limit` falls back to 24; (14) `tor-manager.js` schedules a retry after a failed
spawn (`child.pid == null`); (15) the New Tab dashboard skips a rebuild when its data JSON did not
change; (16) the Help quick card sends its action once (removed the duplicate delegated click
listener); (17) the Explain it button stays hidden for `el.isContentEditable` (includes
`contenteditable="plaintext-only"`); (18) the saved-login chooser returns true/false and can be
shown again after a failure; (19) `prepack`, `predist` and `prestandalone` run `npm run icon` first
and `build/` is no longer in `.gitignore`, so the icon files exist for packaging; the README also
notes that the uninstaller removes the chosen install folder, so the default or a new empty folder
should be used. New assertions in the existing unit tests cover each fix (the count stays 67; the
`npm run test:unit` run passes 67 of 67). Re-running the review on the edited code found no
remaining errors: `node --check` passes for every JS/CJS/MJS file, the unit tests pass 67/67,
the packaged E2E run on build 15 passed all 41 checks on the first try, the standalone smoke test
passed, the installer check passed all 27 checks with `INSTALL_CHECK_FAILS=0`, and the package
contents check passed all 27 markers with `ASAR_CONTENT_FAILS=0` (1,666 files, nothing leaked).

A separate audit pass over build 15 then named five more points, all fixed in build 16:
(1) Retry Tor while Tor is already on now calls `torManager.stop()` (it clears a reused Tor
process, the restart timer and the status) and waits up to 3 seconds for the SOCKS port to close
before it starts Tor again, instead of editing the manager's fields by hand; (2) the whole
add-login form (website, site name, user name, password and category) is kept in `vaultDraft`,
updated from the dialog's `input` and `change` events, so a background redraw cannot lose typed
text and a save, lock or close clears it (the first try read the old form values right before a
redraw, which left the saved login in the form; the end-to-end vault step failed on that and
passed after the change); (3) `applyProxy()` wraps the held-tab release in a try/catch, so a
navigation error cannot reject the proxy change; (4) the saved-login chooser keeps one Escape key
listener and removes it when the chooser closes; (5) the importable-profile rule is one helper
(`importSourceHasData`) used by the list, the default selection and Select all. The source passed
the 41-check end-to-end run in dev mode, then the app was rebuilt as build 16 and checked again:
`node --check` passes for every file, the unit tests pass 67/67, the packaged end-to-end run
passed all 41 checks (one retry: the first run stopped at the Satrine AI step on a free-AI rate
limit, a known external flake), the standalone smoke test passed, the installer check passed all
27 checks with `INSTALL_CHECK_FAILS=0`, and the package contents check passed all 28 markers with
`ASAR_CONTENT_FAILS=0` (1,666 files, nothing leaked). The installer check uses silent installs;
the pages of the Satrine Setup wizard were not clicked (see section 5).

## 3. Final build artifacts

Final Easy Mode and Advanced Mode review build (final), built with `npm run dist && npm run portable && npm run standalone` (exit code 0) from the final source (version 1.5.0: Back up my Satrine and Restore my Satrine for bookmarks, favorites, history, notes, reminders and settings; password-protected Password Vault backup and restore; **Control Center** button on the New Tab homepage in Advanced Mode only; New Tab opens at the top with the search box focused; leaving Advanced Mode closes an open Advanced panel and stops a live MultiView layout):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,908,538 | `315b369b9e94bbe5193476851a94434b117fab0a970e0b44c74f8be6cab6dbe2` |
| `dist/Satrine-Portable-1.5.0-win-x64.zip` | 184,097,694 | `48f2997cd02a771a71c5976c072303971cb1a33b4341ce041ee2ac375addecd7` |
| `dist/Satrine-Standalone-1.5.0-win-x64.exe` | 123,423,552 | `e530b17eae416e4649697f87d214b321657aacc8229d271c53ae490e5ca5da12` |
| `dist/win-unpacked/resources/app.asar` | 63,411,804 | `8109ee11b78929002e695f30a5b21cbc0d846f37317546d82b34019e150a7449` |
| `dist/Satrine-Browser-1.5.0.zip` | 140,900,230 | `6d75f7fc846661448dcb08a5a9d4f54ee9212f233279baf7b71ba3c97365c7ae` |

These artifacts come after the Side By Side and full-screen Escape build (next entry) and add Back
up my Satrine, Restore my Satrine and the Password Vault backup (section 1v). App code changed:
`main.js`, `preload.js`, `app/renderer.js`, `lib/passwords.js`, `package.json`, `package-lock.json`;
new file: `lib/satrine-backup.js`; `test/e2e.mjs` adds vault backup checks inside step 21 and new
step 46 (47 checks in total, closing the last tab is step 47), `test/unit.test.mjs` adds 3 tests
(73 in that file, 135 in `npm run test:unit`), and `test/adblock.test.mjs` checks the new version
number. An audit pass after the first 1.5.0 build changed `lib/satrine-backup.js` (only the scrypt
parameters Satrine writes are accepted, vault restore also updates a changed site name or
category), `main.js` (the restore toast counts only settings whose value changed),
`app/renderer.js` (Cancel closes the vault backup form; the vault toast comes from the main
process only), `test/unit.test.mjs` and `test/e2e.mjs`; the artifacts and checks in this section
come from the rebuild of that final source. A later follow-up on the same source changed
`app/renderer.js` only (the vault backup and restore forms keep typed passwords in
`vaultBackupDraft` across dialog redraws), `test/e2e.mjs` only (Edit-form **Generate** and
save-with-warnings checks, the mismatch typing-preserved assertion, and step 46 backup-file reads
that retry until the JSON is complete) and docs; the artifacts, hashes and feed below come from
the rebuild after those changes. The last follow-up changed `app/welcome.js` (the Welcome page
**Bring your data** step no longer counts profile settings, so a settings-only profile is listed
as **Empty**, unticked and disabled), `main.js` (`importBrowserProfiles()` reports
`profileSources.length`), `test/welcome-e2e.mjs` (section 1n follow-up: five fixture profiles, a
Firefox saved password, the settings-only profile and import before the vault lock) and docs; the
artifacts, hashes and feed below come from the rebuild after that follow-up. The last follow-up
(the build in this section) changed `app/newtab.html` (Advanced Mode only homepage Control Center bar
and button; removed the search box `autofocus` attribute), `app/tab-preload.js` (button binding;
search box focus with `preventScroll`), `main.js` (`newtab:action` `advanced` sends
`open-advanced`; stop a live MultiView layout when leaving Advanced Mode), `app/advanced.js`
(close an open Advanced panel whenever Advanced Mode is off; removed the dead `lastMode`
variable), `test/e2e.mjs`, `test/advanced-e2e.mjs`, `README.md`, `docs/ADVANCED_MODE.md`,
`docs/RELEASE_NOTES.md`, `docs/PROJECT_AUDIT.md` and `docs/MOCK_RUN_README.txt`; `app.asar` still
has 2,366 entries. The artifacts, hashes, feed, zip and installer check in this section come from
the rebuild after the homepage Control Center follow-up.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 2,366 entries
(1,864 files and 502 folders): 31 under `app/` (29 files, 2 folders), 68 under `lib/` (65 files,
3 folders, including the new `lib/satrine-backup.js`, the 19 `lib/adblocker-assets/` files and the
7 `lib/search/` files), 2,263 under `node_modules/` (1,766 files, 497 folders), and 7 root entries
(`main.js`, `package.json`, `preload.js`, `welcome.html` and the folder entries for `app/`, `lib/`
and `node_modules/`). There are no `test/`, `scripts/`, `keys/`, `docs/` or `build/` entries. Inside
the asar, `package.json` is version 1.5.0; `lib/satrine-backup.js` (22,221 bytes) holds
`encryptVaultBackup` and `decryptVaultBackup`; `main.js` holds the `backup:create`,
`backup:restore`, `vault:backupExport` and `vault:backupImport` handlers and the Help menu items;
`app/renderer.js` holds `data-action="backup-create"`, `data-action="vault-backup-open"`,
`data-action="vault-backup-save"`, `vaultBackupDraft` and `resetVaultBackupDraft`;
`preload.js` holds `backupCreate` and `vaultBackupImport`; `lib/passwords.js` holds
`listForBackup()`. The update private key is not inside the asar: no PEM key line is present in
`main.js` or `lib/satrine-backup.js`, and `satrine-update-private` does not appear in `main.js`.
The homepage Control Center build adds these markers in the asar: `app/newtab.html` holds
`id="newtab-advanced-button"` and `html.mode-advanced .adv-home-bar` and no `autofocus`;
`app/tab-preload.js` holds `newtab-advanced-button` and `preventScroll: true`; `main.js` holds
`advanced: 'open-advanced'` and `advanced.stopMultiView()`; `app/advanced.js` holds
`if (!adv && openPanel` and no `lastMode`.

Clean mock-run zip: `python scripts/make-clean-zip.py` rebuilt `dist/Satrine-Browser-1.5.0.zip`
(140,900,230 bytes, SHA-256 `6d75f7fc846661448dcb08a5a9d4f54ee9212f233279baf7b71ba3c97365c7ae`):
one `Install Satrine.exe` of 140,908,538 bytes with SHA-256
`315b369b9e94bbe5193476851a94434b117fab0a970e0b44c74f8be6cab6dbe2`, one CRLF `README.txt` (4,593
bytes, 86 CRLF line ends, no bare LF; the title reads `Satrine Browser 1.5.0 - Mock Release` and it
notes Back up my Satrine, Restore my Satrine, the vault backup, the Advanced Mode only homepage
Control Center button, Side By Side, full-screen Escape and the free ad blocker), CRC test clean.

Public feed check (with the embedded Satrine public key): the first `node scripts/publish-update.mjs` run created release `v1.5.0` (published 2026-12-23T05:09:54.538Z; release id 494044470). After the rebuild of the final source with this follow-up, `node scripts/publish-update.mjs --force` again replaced the asset on the same release and committed a new signed manifest (published 2026-12-23T07:20:28.990Z). The verified manifest for version 1.5.0 has installer size 140,908,537 bytes and SHA-256 `84b9353abe10be94a0c3cd59d4e5033cfa65e1ffa7fb8ba73f1c157470619d09`, byte-identical to `dist/update-manifest.json`; the download address `https://github.com/breakdown6509/satrine-updates/releases/download/v1.5.0/Install-Satrine-1.5.0.exe` answered HTTP 206 with content range `bytes 0-0/140908537`. Release page: `https://github.com/breakdown6509/satrine-updates/releases/tag/v1.5.0`. The publish script's own raw-feed check exited 1 again because the plain `main` raw URL had not updated yet; at check time the `refs/heads/main` URL returned the new manifest with a valid signature, byte-identical to the local manifest, while the plain `main` URL still served the earlier 1.5.0 build (140,908,234 bytes, SHA-256 `1af1c284…`, published 06:43:44Z), the same lag seen before. Previous release: v1.4.0 (installer 140,900,282 bytes, SHA-256 `1f4530ad…`). The rebuild after the
homepage Control Center follow-up ran `node scripts/publish-update.mjs --force` again: the first
run sealed a manifest whose notes were cut at 2,000 characters, so a second `--force` run replaced
the asset again (asset id 926736667 removed) and committed a new signed manifest with the shorter
notes (1,833 characters; published 2026-12-23T08:23:43.050Z). The verified manifest for version
1.5.0 has installer size 140,908,538 bytes and SHA-256
`315b369b9e94bbe5193476851a94434b117fab0a970e0b44c74f8be6cab6dbe2`. The publish script exited 1
again because its own raw-feed check ran before the CDN updated; at check time both the
`refs/heads/main` URL and the plain `main` URL returned the new manifest (HTTP 200) with a valid
signature (`verifyUpdateManifest` ok) and byte-identical to `dist/update-manifest.json`. The
download address answered HTTP 206 with content range `bytes 0-0/140908538`; the release page
answered HTTP 200 and the release asset size is 140,908,538 bytes.

### Previous build (Side By Side and full-screen Escape, final 1.4.0 build)

Side By Side and full-screen Escape build (final), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (version 1.4.0: Side By Side from the page right-click menu
with equal halves, pane focus, Stop Side by Side and a new right tab; Escape leaves full screen
and returns the window to its standard size):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,900,282 | `1f4530adeef9fabf118675a49425f75a37740c60ab22d04c896edd7af4cfa3e6` |
| `dist/Satrine-Portable-1.4.0-win-x64.zip` | 184,087,114 | `02d6d32cc59ee4dfcc030c6a1cddd5a2ceb2b05d59c1026bcd8f5126c73f75f5` |
| `dist/Satrine-Standalone-1.4.0-win-x64.exe` | 123,402,039 | `0b7a77c82bd07626541738b24e333e7cce9272425e2f5c93dfeebffa2f0e4442` |
| `dist/win-unpacked/resources/app.asar` | 63,365,175 | `0de56648b9193d98b582cf18dd0be5004cefd980aee515ed22a90c36461506e9` |
| `dist/Satrine-Browser-1.4.0.zip` | 140,891,768 | `f864c816ee221622c89c7ee9d29edcd362fc7b3767d40a0c5b262d2cd09d45c4` |

These artifacts come after the ad blocking build (next entry) and add Side By Side and full-screen
Escape (section 1u), with pane HTML5 full screen and the private tab pairing rule. App code changed: `main.js`, `lib/adv-main.js`, `app/index.html`,
`app/styles.css`, `app/renderer.js`, `package.json`, `package-lock.json`; new file:
`lib/side-by-side.js`; `test/e2e.mjs` adds steps 44 and 45 (46 checks in total),
`test/unit.test.mjs` adds 2 tests (70 in that file, 132 in `npm run test:unit`), and
`test/adblock.test.mjs` checks the new version number.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 2,365 entries
(1,863 files and 502 folders): 30 under `app/` (29 files), 66 under `lib/` (64 files, including the
new `lib/side-by-side.js`, the 19 `lib/adblocker-assets/` files and the `lib/search/` files),
2,262 under `node_modules/`, and 7 root entries (`main.js`, `package.json`, `preload.js`,
`welcome.html` and the folder entries for `app/`, `lib/` and `node_modules/`). There are no
`test/`, `scripts/`, `keys/`, `docs/` or `build/` entries. Inside the asar, `package.json` is
version 1.4.0; `lib/side-by-side.js` (4,405 bytes) holds `sideBySideRects()`; `main.js` holds
`handleFullscreenEscape`, `sideBySideFullscreenId()`, the `Side By Side` menu label,
`Stop Side by Side` and `Open a New Tab on the Right`; `app/renderer.js` and `app/index.html` hold the `side-divider`
element; `lib/adv-main.js` holds `isMultiViewActive()` and `stopMultiView()`; the 19 files in
`lib/adblocker-assets/` are unchanged. The update private key is not inside the asar: no PEM key
line is present outside `node_modules`, and `satrine-update-private` appears only in the comment in
`lib/updater.js`.

Clean mock-run zip: `python scripts/make-clean-zip.py` rebuilt `dist/Satrine-Browser-1.4.0.zip`
(140,891,768 bytes, SHA-256 `f864c816ee221622c89c7ee9d29edcd362fc7b3767d40a0c5b262d2cd09d45c4`):
one `Install Satrine.exe` of 140,900,282 bytes with SHA-256
`1f4530adeef9fabf118675a49425f75a37740c60ab22d04c896edd7af4cfa3e6`, one CRLF `README.txt` (3,693
bytes, 74 CRLF line ends, no bare LF; the title reads `Satrine Browser 1.4.0 - Mock Release` and it
notes Side By Side, full-screen Escape and the free ad blocker), CRC test clean.

Public feed check (with the embedded Satrine public key): the first `node scripts/publish-update.mjs`
run created release `v1.4.0`. After the audit pass added pane HTML5 full screen in the split and
the private/normal pairing rule, `node scripts/publish-update.mjs --force` replaced the build
under the same release `v1.4.0` (the old `Install-Satrine-1.4.0.exe` asset was removed and
uploaded again, and `update-manifest.json` was committed to
`breakdown6509/satrine-updates@main`, published 2026-12-23T04:31:43.124Z). The verified manifest
for version 1.4.0 has installer size 140,900,282 bytes and SHA-256
`1f4530adeef9fabf118675a49425f75a37740c60ab22d04c896edd7af4cfa3e6`, byte-identical to
`dist/update-manifest.json`; the download address
`https://github.com/breakdown6509/satrine-updates/releases/download/v1.4.0/Install-Satrine-1.4.0.exe`
answered HTTP 206 with content range `bytes 0-0/140900282`. Release page:
`https://github.com/breakdown6509/satrine-updates/releases/tag/v1.4.0`. The publish script's own
raw-feed check exited 1 both times before the plain raw URL showed the new commit; checks a short
time later with the `refs/heads/main` URL and with the plain URL both returned the new manifest
with a valid signature. The first 1.4.0 build (published 2026-12-23T03:44:55.783Z, installer
140,899,805 bytes, SHA-256 `7a903ee6…`) was replaced this way because the audit fixes changed the
installer.

### Previous build (ad blocking, final 1.3.0 build)

Ad blocking build (final, after the audit fixes), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (version 1.3.0: the free ad blocker with 15 bundled filter
lists, the Settings switch, counts and restore wiring, the Yahoo Mail Safe Browsing fix, and the
audit fixes in section 1t and section 14: uBlock 2025 and 2026 lists, restored EasyList/EasyPrivacy
dedupe rules, license texts, IPC sender frame checks and the route-ready refresh guard):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 140,896,875 | `0dd92790d3780077e541ed67602251c54331056d5a376bc8ef09b000f7cfff60` |
| `dist/Satrine-Portable-1.3.0-win-x64.zip` | 184,083,283 | `015a3ff621342f8efa679ce8a953ed063fbb50d3c455da3b4406f2ba977498b8` |
| `dist/Satrine-Standalone-1.3.0-win-x64.exe` | 123,397,768 | `ada3938d744e51f18440b312e2d0dc84838be157a6738ebd3579dab6303e3c25` |
| `dist/win-unpacked/resources/app.asar` | 63,350,474 | `5c2f3ed79d7a08872877ce3debf02174b2a37b45121b686125d2c312ebda11a6` |
| `dist/Satrine-Browser-1.3.0.zip` | 140,887,949 | `956a5af00d2a73967de885e314cba4fc3daa9d754e24d0a642795839ddf36dac` |

These artifacts come after the restore to default build (next entry) and add the changes in
section 1t and the ad blocking parts of section 14 in `docs/PROJECT_AUDIT.md`, including the audit
fixes. App code changed: `main.js`, `app/renderer.js`, `lib/adblocker.js`,
`lib/safe-browsing.js`, `package.json`, `package-lock.json`; new files: `lib/adblocker.js`,
`lib/adblocker-assets/` (19 files: 15 filter lists, `ublock-origin-resources.json`, `LICENSES.md`,
`GPL-3.0.txt`, `CC-BY-SA-3.0.txt`) and `test/adblock.test.mjs`; `test/e2e.mjs` adds the ad
blocking step (44 checks in total), `test/unit.test.mjs` adds the Safe Browsing checks, and
`test/adblock.test.mjs` runs in `npm run test:unit` (130 tests).

Package contents check of this build (`@electron/asar` listing): `app.asar` has 2,364 files (30 in
`app/`, 65 in `lib/`, 2,262 in `node_modules`), with no `test/`, `scripts/`, `keys/`, `docs/` or
`build/` entries. Inside the asar, `package.json` is version 1.3.0; `lib/adblocker.js` and the 19
files in `lib/adblocker-assets/` (15 filter lists including `ublock-origin-filters-2025.txt` and
`ublock-origin-filters-2026.txt`, `ublock-origin-resources.json`, `LICENSES.md`, `GPL-3.0.txt`,
`CC-BY-SA-3.0.txt`) are present; `lib/adblocker.js` holds `restorePeterLoweRules()`; `main.js`
holds `createAdblocker(`, `adblocker.matchDetails(details)`, `startAdblockListUpdates()`, the two
`senderFrame.url` http(s) checks and `the privacy route is not ready yet`; `app/renderer.js` holds
the `blockAds` switch; `lib/safe-browsing.js` holds the brand-domain skip; and
`@ghostery/adblocker-electron-preload` is in `node_modules` (the 2026 list is 74,533 bytes and
holds `||gurusmac.org^$all`; `GPL-3.0.txt` is 35,149 bytes and `CC-BY-SA-3.0.txt` is 22,240
bytes). The update private key is not inside the asar: no PEM key line is present outside
`node_modules`, and `satrine-update-private` appears only in the comment in `lib/updater.js`.
A direct engine probe with the rebuilt `lib/adblocker.js` reported `listCount: 15`, an engine
cache of 6,913,569 bytes, blocked requests for `cdn.taboola.com`, `trc.taboola.com`,
`sb.scorecardresearch.com`, `example.2o7.net`, `ss.33across.com` and `gurusmac.org`, and an
allowed first-party `https://mail.yahoo.com/app.js`.

Clean mock-run zip: `python scripts/make-clean-zip.py` rebuilt `dist/Satrine-Browser-1.3.0.zip`
(140,887,949 bytes, SHA-256 `956a5af00d2a73967de885e314cba4fc3daa9d754e24d0a642795839ddf36dac`):
one `Install Satrine.exe` of 140,896,875 bytes with SHA-256
`0dd92790d3780077e541ed67602251c54331056d5a376bc8ef09b000f7cfff60`, one CRLF `README.txt` (3,135
bytes, 67 CRLF line ends, no bare LF; the title reads `Satrine Browser 1.3.0 - Mock Release` and it
notes the free ad blocker), CRC test clean.

Public feed check (with the embedded Satrine public key): `node scripts/publish-update.mjs --force`
replaced the pre-audit build under the same release `v1.3.0` (the existing release was reused, the
old `Install-Satrine-1.3.0.exe` asset was removed and uploaded again, and `update-manifest.json`
was committed to `breakdown6509/satrine-updates@main`, published 2026-12-23T03:05:17.404Z). The
verified manifest for version 1.3.0 has installer size 140,896,875 bytes and SHA-256
`0dd92790d3780077e541ed67602251c54331056d5a376bc8ef09b000f7cfff60`, byte-identical to
`dist/update-manifest.json`; the download address
`https://github.com/breakdown6509/satrine-updates/releases/download/v1.3.0/Install-Satrine-1.3.0.exe`
answered HTTP 206 with content range `bytes 0-0/140896875`. Release page:
`https://github.com/breakdown6509/satrine-updates/releases/tag/v1.3.0`. The publish script's own
raw-feed check exited 1 before the plain raw URL showed the new commit; a check a short time later
with the `refs/heads/main` URL and with the plain URL both returned the new manifest with a valid
signature. The first publish (pre-audit build, 140,826,885 bytes, SHA-256 `26967f4b…`, published
2026-12-23T02:33:13.454Z) was replaced this way because the audit fixes changed the installer.

### Previous build (restore to default, original logo and audit fixes)

Restore to default build (final, after the audit fixes), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (version 1.2.0: the original logo artwork on the default theme,
the Restore to default button and the audit fixes in section 1s, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 139,532,650 | `bca5d11a64766b6407208b40d8790f5180bd34fda90f5e1094a5fe95d7203a0e` |
| `dist/Satrine-Portable-1.2.0-win-x64.zip` | 181,323,212 | `a86a4972bd875a0ba34f0d205d46ee008ece24465afe0955c7e606e6b6ee0be2` |
| `dist/Satrine-Standalone-1.2.0-win-x64.exe` | 121,637,978 | `a892cbf561d1ab571e1651f3c339b30a702d9a9f2196a42ac9082f42ed75e0af` |
| `dist/win-unpacked/resources/app.asar` | 54,023,422 | `84cf011af9bdacdbd80b59da43f9e5fd08075f6e9e575a27160f367bdacae965` |
| `dist/Satrine-Browser-1.2.0.zip` | 139,523,408 | `49efb1d8e014db0f6b775efbbf47b01624aed53728a0d8ad6aa79b05233883bb` |

These artifacts come after the update prompt build (next entry) and add the changes in section 1s.
App code changed: `lib/theme-color.js`, `main.js`, `preload.js`, `app/renderer.js`,
`app/tab-preload.js`, `app/styles.css`, `app/index.html`, `app/newtab.html`, `app/welcome.html`,
`app/torrents.html` and `lib/satine.js`; `test/e2e.mjs` adds step 42 and updates step 11;
`test/unit.test.mjs` adds the helper, CSS, wiring and restore checks (still 124 tests in the unit
run); `package.json` and `package-lock.json` are version 1.2.0; `README.md`,
`docs/RELEASE_NOTES.md`, `docs/TESTING.md`, `docs/PROJECT_AUDIT.md`, `docs/MOCK_RUN_README.txt` and
the `releases/release-1` and `releases/release-2` checkpoints changed.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,963 files (30 in
`app/`, 44 in `lib/`, 1,882 in `node_modules`), the same file count as the previous build, with no
`test/`, `scripts/`, `keys/`, `docs/` or `build/` entries. Inside the asar, `package.json` is
version 1.2.0; `main.js` holds `logoOriginalFor`, the `app:restoreDefaults` handler, the `batch`
option of `applySettingValue` and the extended `RESTORE_KEEP_KEYS` list; `preload.js` exposes
`restoreDefaults()`; `app/renderer.js` holds the Restore to default button and
`focusRestoreDefaultButton`; `lib/theme-color.js` exports `logoOriginalFor`. The update private key is not inside the asar: the
PEM key line and `PRIVATE KEY-----` are absent (the only `PRIVATE KEY` text is a bundled
`node_modules` parser string, and `satrine-update-private` appears only in a comment in
`lib/updater.js` that names the key file).

Clean mock-run zip: `python scripts/make-clean-zip.py` rebuilt `dist/Satrine-Browser-1.2.0.zip`
(139,523,408 bytes, SHA-256 `49efb1d8e014db0f6b775efbbf47b01624aed53728a0d8ad6aa79b05233883bb`):
one `Install Satrine.exe` of 139,532,650 bytes with SHA-256 `bca5d11a…5d7203a0e`, one CRLF
`README.txt` (2,712 bytes, 62 CRLF line ends, no bare LF; the title reads `Satrine Browser 1.2.0 -
Mock Release` and it notes Restore to default and the original logo), CRC test clean.

Public feed check (with the embedded Satrine public key): `DEFAULT_UPDATE_FEED_URL` returned a
manifest signed for version 1.2.0, byte-identical to `dist/update-manifest.json`; its installer
address `https://github.com/breakdown6509/satrine-updates/releases/download/v1.2.0/Install-Satrine-1.2.0.exe`
answered HTTP 206 with content range `bytes 0-0/139532650`, equal to the size and SHA-256 above.

### Previous build (update prompt build)

Update prompt build (final), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the axe-core accessibility build plus the automatic update
check, update bar, automatic-check setting, default public feed, publish script and the version
1.1.0 bump, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 139,531,200 | `f4be5a55d87da8d7529619dca3d9357e1474867a2e7a6e87810bfc695bf061ef` |
| `dist/Satrine-Portable-1.1.0-win-x64.zip` | 181,320,733 | `9b39a49390e3b0c93ca3160637d51b5226994b8f4ad5ee46a5de312ed18cd50f` |
| `dist/Satrine-Standalone-1.1.0-win-x64.exe` | 121,638,630 | `e78e5fa9ed7a34da3b7ebab237ee403a781435ffc345e3b50963979a7b12b7ef` |
| `dist/win-unpacked/resources/app.asar` | 54,013,842 | `e8b86da2552caee81430a80bc1090c9f819a669afa62bef54207654f65a730ec` |
| `dist/Satrine-Browser-1.1.0.zip` | 139,521,893 | `d945c4cfb63d730d7386c70be15a4710f0ea9735c651aa76ae33d1b526276998` |

These artifacts come after the axe-core accessibility build (next entry) and add the update prompt feature in section 1r. App code changed: `main.js`, `app/renderer.js`, `app/index.html`, `app/styles.css` and `lib/updater.js`; `scripts/publish-update.mjs` is new; `scripts/make-clean-zip.py` now takes the version from `package.json`; `package.json` and `package-lock.json` are version 1.1.0 and add the script `publish:update`; `test/e2e.mjs` extends step 39 (now with the automatic check, the update bar and the Update Satrine flow; the other E2E suites set `SATRINE_DISABLE_AUTO_UPDATE=1`) and `test/unit.test.mjs` adds the feed and source checks (124 tests); `README.md`, `docs/RELEASE_NOTES.md`, `docs/TESTING.md` and `docs/MOCK_RUN_README.txt` changed. Results: `npm run test:unit` 124 of 124; `npm run test:e2e` on the development app ALL 42 E2E CHECKS PASSED (step 39 2.1 s, axe-core step 5.5 s) and on `dist/win-unpacked/Satrine Browser.exe` ALL 42 E2E CHECKS PASSED (step 39 2.0 s, axe-core step 4.9 s); installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, installed asar `e8b86da2…f65a730ec` matches; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `d945c4cfb63d730d7386c70be15a4710f0ea9735c651aa76ae33d1b526276998`, 139,521,893 bytes; one `Install Satrine.exe` of 139,531,200 bytes with SHA-256 `f4be5a55…bf061ef`, one CRLF `README.txt`, 2,352 bytes (1,112 bytes in the zip), 57 CRLF line ends, no bare LF; the README title reads `Satrine Browser 1.1.0 - Mock Release` and it notes the update prompt). Packaged extra suites: Welcome 5/5 (development app 5/5 too), Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10 and New Tab overflow `NEWTAB_OVERFLOW_FAILS=0`.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,963 files (30 in `app/`, 44 in `lib/`, 1,882 in `node_modules`), the same file count as the previous build plus the new guard in `main.js`, with no `axe-core`, test, scripts or keys files inside. Inside the asar, `package.json` is version 1.1.0; `lib/updater.js` holds the public feed address (`DEFAULT_UPDATE_FEED_URL`); `main.js` has `startAutoUpdateChecks`, `runAutoUpdateCheck`, the `autoUpdateCheck` setting, the check that skips a downloaded update and `if (pendingUpdate) return;` (a periodic check never replaces or drops an update that is already offered); `app/renderer.js` has `renderUpdateBanner`, the **Update Satrine** / **Later** actions (`data-action="update-now"`, `dismiss-update-banner`) and the `autoUpdateCheck` switch; `app/index.html` contains `<div id="update-banner" class="update-banner" role="region" aria-label="Satrine update" hidden></div>`; `app/styles.css` has the banner rules; no private key text is packed. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`e8b86da2…f65a730ec`).

Public feed check (with the embedded Satrine public key): `DEFAULT_UPDATE_FEED_URL` answered with a manifest signed for version 1.1.0; its installer address `https://github.com/breakdown6509/satrine-updates/releases/download/v1.1.0/Install-Satrine-1.1.0.exe` answered HTTP 200 with content length 139,531,200, and the SHA-256 and size equal the local `dist/Install Satrine.exe` (`FEED_CHECK_PASSED`). Release page: `https://github.com/breakdown6509/satrine-updates/releases/tag/v1.1.0`.

### Previous build (axe-core accessibility build)

Axe-core accessibility build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the new slogan and tagline build plus the axe-core accessibility checks and fixes in section 1q, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 139,528,252 | `b3d545ba8bfc8fb26ea7c1caf873f4d058ddfe572695a074041a0028bbfdbd1e` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 181,316,752 | `4e4080fa279d7e8386521be58db2b0b869d10e6829e943a04dae50d7e63141b4` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 121,643,268 | `294bb7a1c8db1a661da16ef1f72d8b2fa623be7debcf29fa75e8bb6c587c1c6b` |
| `dist/win-unpacked/resources/app.asar` | 53,995,869 | `efb23400094d3e0064dad1ee7af5422926a95e57ec234825910a5817d6685b91` |
| `dist/Satrine-Browser-1.0.0.zip` | 139,518,954 | `62824079e496ea25eb108f35873145323500879b24059e80bc79a3a35ee67e97` |

These artifacts come after the new slogan and tagline build (section 1p) and add the axe-core accessibility checks and the accessibility fixes in section 1q, with the audit follow-ups (the Advanced Control Center tool cards, tools bar and the `newtab-themes-button` name also pass axe; the stale tab comment in `app/styles.css` is corrected). App code changed: `app/index.html`, `app/renderer.js`, `app/styles.css`, `app/newtab.html`, `app/advanced.js`, `app/advanced-r1.js` and `app/advanced.css`; `package.json` and `package-lock.json` add `axe-core` 4.14.1 as a devDependency (not packed); `test/e2e.mjs` adds the axe-core step (now 42 checks); `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app (ALL 42 E2E CHECKS PASSED, axe-core step 5336 ms) and on `dist/win-unpacked/Satrine Browser.exe` (ALL 42 E2E CHECKS PASSED, axe-core step 5186 ms); `npm run test:welcome` on the packaged build and on the development app (5 of 5 steps each); installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`, installed asar `efb23400…d6685b91` matches; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `62824079e496ea25eb108f35873145323500879b24059e80bc79a3a35ee67e97`, 139,518,954 bytes; one `Install Satrine.exe` of 139,528,252 bytes with SHA-256 `b3d545ba…8bbfdbd1e`, one CRLF `README.txt`, 2,176 bytes, 55 CRLF pairs, no bare LF; the README slogan line reads `"Designed for the Way You Browse."`). Packaged extra suites: Remember Me 3/3, Satine 9/9, Advanced Mode 21/21, Quick Shortcuts 10/10 and New Tab overflow `NEWTAB_OVERFLOW_FAILS=0`.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,963 files (1,883 in `node_modules`, including 275 files from optional packages such as `bare-addon-resolve`, `bare-host-parser`, `bufferutil` and `utf-8-validate` installed by the fresh `npm install`) with no test files and no `axe-core` files inside. Inside the asar, `app/renderer.js` contains `titleEl.id = 'modal-title'`, `Tor shield: ${torText}`, `class="tab-main"` and `<label class="name" for="setting-${key}">` and no `role="tablist"`; `app/advanced-r1.js` contains `class="adv-tool-main"` and no `class="adv-tool-card" role="button"`; `app/advanced.js` contains `class="adv-tabs" role="group"`; `app/newtab.html` contains `id="newtab-themes-button"` with no `aria-label="Appearance and themes"`; `app/index.html` contains `<div id="modal-root" hidden></div>`, `id="toolbar" role="navigation"` and `id="tabs" role="group"`. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`efb23400…d6685b91`).

### Previous build (new slogan and tagline build)

New slogan and tagline build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Password Vault one-time code build plus the new slogan and tagline in section 1p, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,886,436 | `2b1ef5f951fd66d5f47b07a7743819fb0c7374130f78c14e16e2e6bba02c6856` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,349,429 | `895b6130a27ba95b990dd615cb9747a1842e8664eecf4d4ce434f7a3067f6cb2` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,759,443 | `6967c141ffc09d5ee6494b2dd97af626990cc20705da0e9f7c6d51a01d4e29b1` |
| `dist/win-unpacked/resources/app.asar` | 53,778,427 | `687856d79c9cfb3c3d77260daa563e00eee544a844c750926f9176b0d057d98d` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,888,260 | `924c7e4d5018eaf13bcae3f50e6e4d6d4ad547d05a95334315809132bb713aecc3` |

These artifacts come after the Password Vault one-time code build (section 1o) and change the slogan to `Designed for the Way You Browse.` and the tagline to `Meet Satrine. Your browser. Your way.` (section 1p), with the audit follow-ups (the Welcome test also checks the hero tagline, the installer check also checks that the old slogan and tagline are absent from New Tab and Welcome, a short wording fix in section 1p and the release notes, and one renamed variable in the E2E check). App code changed: `app/welcome.html`, `app/newtab.html`, `welcome.html` (static entry), `app/renderer.js` (first-run setup card and Settings About box), `main.js` (default-browser registration description), `package.json` (description) and `docs/MOCK_RUN_README.txt` (clean-zip README slogan line); `test/e2e.mjs`, `test/welcome-e2e.mjs` and `test/installer-default-check.mjs` changed; `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app (ALL 41 E2E CHECKS PASSED, Welcome step 2855 ms) and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED, Welcome step 2744 ms; two earlier packaged runs stopped at the known Companion "Translate This Page" free-AI flake and at a test timing race in the reminders dialog, fixed by waiting for the list to load, and the next run passed); `npm run test:welcome` on the packaged build and on the development app (5 of 5 steps each, including the new hero tagline check); installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`, installed asar `687856d7…0d057d98d` matches and holds the new wording; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `924c7e4d5018eaf13bcae3f50e6e4d4ad547d05a95334315809132bb713aecc3`, 137,888,260 bytes; one `Install Satrine.exe` of 137,886,436 bytes with SHA-256 `2b1ef5f9…ba02c6856`, one CRLF `README.txt`, 2,176 bytes, 55 CRLF pairs, no bare LF, CRC clean, `Checks passed`). On `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps and the New Tab overflow check (PASSED, `NEWTAB_OVERFLOW_FAILS=0`), all exit code 0. `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files with no test files inside. Inside the asar, `app/welcome.html` holds `Designed for the Way You Browse.` twice and `Meet Satrine. Your browser. Your way.` twice with no old slogan or old tagline; `app/newtab.html` holds `<p class="tag">Designed for the Way You Browse.</p>` and `<p class="tag-copy">Meet Satrine. Your browser. Your way.</p>` with no old wording; `welcome.html` holds the new heading and tagline; `app/renderer.js` holds the new slogan in the first-run card (`<strong>SATRINE</strong><span>Designed for the Way You Browse.</span>`) and in the Settings About box (` · Designed for the Way You Browse.</div>`) with no old slogan; `main.js` holds `Satrine Browser - Designed for the Way You Browse. Private browser`; `package.json` holds a description that starts `Designed for the Way You Browse. Meet Satrine`. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`687856d7…0d057d98d`).

### Previous build (Password Vault one-time code build)

Password Vault one-time code (TOTP) build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Welcome page Bring your data import step build plus Password Vault one-time code storage, display, copy and autofill in section 1o, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,886,375 | `eb37a0c8c5ba211669c25fe13db18c6e625c35e4bbcc60adf644dc051f118e0b` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,349,401 | `d97860455780ef24930b6dd3a3eee298bf27331a894a2de707f35b92f95b94e3` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,752,338 | `ccc6747ff65e44c453f95626487a4e55e7c99d868f0823b2a9e1424f11f10196` |
| `dist/win-unpacked/resources/app.asar` | 53,778,379 | `a52fd730a6af671f06482b1a9764f77ac984640cce23683e16800b69358c83f6` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,888,153 | `aa409f7200b4028575b02933f26572863d038d50cd597b00e259663fe03ec34f` |

These artifacts come after the Welcome page Bring your data import step build (section 1n) and add Password Vault one-time code (TOTP) storage and autofill (section 1o), with the audit fixes (stricter text-entry code field detection without card security code hints, the code field scoped to the password's form, code fill beside a prefilled password only when the user name matches, `encoder=steam` links refused, an unreadable stored key treated as no code, one `vaultTotpForEntry` helper in `main.js`, and the remove tick kept across a vault dialog redraw). App code changed: `lib/vault-lock.js` (`normalizeTotpSecret`, `totpCodeState`), `lib/passwords.js` (encrypted `totpSecret`, `totpSecretFor`, `totp` flag in `save` and `list`), `main.js` (`vault:totpCode`, `vaultTotpForEntry`, code in `passwords:forPage` and `passwords:fillActive`, export warning text), `preload.js` (`vaultTotpCode`), `app/tab-preload.js` (one-time code field detection and fill), `app/renderer.js` and `app/styles.css` (key field, remove tick, code row, refresh timer, copy code); `test/unit.test.mjs` and `test/e2e.mjs` changed; `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. On this build: `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app (ALL 41 E2E CHECKS PASSED, vault form step 34847 ms) and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED, vault form step 34502 ms); `npm run test:welcome` on the packaged build and on the development app (5 of 5 steps each, including the Bring your data import step); installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`, installed asar `a52fd730…69358c83f6` matches; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `aa409f7200b4028575b02933f26572863d038d50cd597b00e259663fe03ec34f`, 137,888,153 bytes; one `Install Satrine.exe` of 137,886,375 bytes with SHA-256 `eb37a0c8…1f118e0b`, one CRLF `README.txt`, 2,167 bytes, 55 CRLF pairs, no bare LF, CRC clean, `Checks passed`). On `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps and the New Tab overflow check (PASSED, `NEWTAB_OVERFLOW_FAILS=0`), all exit code 0. `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files with no test files inside. `main.js` inside the asar contains `ipcMain.handle('vault:totpCode'`, `function vaultTotpForEntry(entry)` and `totp: vaultTotpForEntry(entry)`; `preload.js` contains `vaultTotpCode:`; `app/renderer.js` contains `id="pw-totp"`, `let vaultTotpRemove = false;` and `data-pw-copy-totp`; `app/tab-preload.js` contains `const otpField = (input) => {` and `typedUser !== String(withCode[0].username`; `lib/vault-lock.js` contains `function normalizeTotpSecret(input)` and `function totpCodeState(`; `lib/passwords.js` contains `totpSecretFor(id)` and `totp: Boolean(item.totpSecret && this.decrypt(item.totpSecret))`. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`a52fd730…69358c83f6`).

### Previous build (Welcome page Bring your data import step build)

Welcome page Bring your data import step build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Password Vault form password check build plus the Welcome page Bring your data import step in section 1n, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,883,473 | `600d70d0cbf68ef596b99727f0afb67526166b2022709c1f5baf611b5ca45777` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,345,701 | `6d54691977cf74f4ad656139b78c66cbbc322443daa7e0f1631534220df6379f` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,761,545 | `c77eabae7b818d6b86285128b186187b2a3056b16fecc41e1c4266b3254ce17c` |
| `dist/win-unpacked/resources/app.asar` | 53,764,257 | `aac96ee67d3d7f29bbe210694162da211bdc578c030b80d42bc2d5e697631676` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,885,058 | `c39db2383741b7054b20a5161783c3988c29e673496c491c8c48176dbdcb3201` |

These artifacts come after the Password Vault form password check build (section 1m) and add the Welcome page Bring your data import step (section 1n), with the audit fixes to `app/welcome.js` (Scan again shows a fresh status and locks the controls, a rescan keeps the user's profile ticks and consent choice, and the result line shows saved passwords added, already in the vault and not readable independently). App code changed: `main.js` (`scanBrowserProfiles()`, `importBrowserProfiles()`, `welcome:importScan` and `welcome:importRun` handlers), `app/tab-preload.js` (`satrineWelcome.importScan` and `importRun`), `app/welcome.html` (Bring your data section, consent box and styles) and `app/welcome.js` (scan, profile list, consent label and result text); `test/welcome-e2e.mjs` now has 5 steps; `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. On this build: `npm run test:unit` (124 of 124); `npm run test:welcome` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (5 of 5 steps each, including the new Bring your data import step: 1757 ms on the development app, 2070 ms on the packaged build); `npm run test:e2e` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each; one packaged run stopped at the Companion Translate This Page step because the translation through the free AI service did not finish, the retry passed); on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps and the New Tab overflow check (PASSED, 0 fails). Installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`, installed asar matches; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `c39db2383741b7054b20a5161783c3988c29e673496c491c8c48176dbdcb3201`, 137,885,058 bytes; one `Install Satrine.exe` SHA-256 `600d70d0…5ca45777` and one CRLF `README.txt`, 2,167 bytes, 55 CRLF pairs, no bare LF, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files. `main.js` inside the asar contains `async function scanBrowserProfiles()`, `async function importBrowserProfiles(`, `ipcMain.handle('welcome:importScan'`, `ipcMain.handle('welcome:importRun'` and `payload.includePasswords === true && payload.consent === true`; `app/tab-preload.js` contains `importScan: () => ipcRenderer.invoke('welcome:importScan')` and `importRun: (payload = {}) => ipcRenderer.invoke('welcome:importRun'`; `app/welcome.html` contains `id="bring"`, `Bring your bookmarks and history`, `Also import saved passwords.` and `data-welcome-import-passwords`; `app/welcome.js` contains `async function runImport()`, `bridge.importRun({ sourceIds: ids, includePasswords: withPasswords, consent: withPasswords })`, `Every scan, including Scan again after a failure` and `A rescan keeps the user`. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`aac96ee6…97631676`).

### Previous build (Password Vault form password check build)

Vault password form check build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the new brand line build plus the Password Vault Add/Edit login form and generator password checks in section 1m, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,881,327 | `c9f7724c84e52f585c5d86a545965fed2685a4096fbbde246e84e0de56c19aa2` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,342,047 | `a029298da4a93a786e35efc9e8e8e0d9e09fae82294b2934d8dcb18bf15342f6` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,763,760 | `1ca733a374f44c982549cef202571fb45b6e42d88b32edf61816139752f7f7cd` |
| `dist/win-unpacked/resources/app.asar` | 53,749,413 | `1a64dddc4f9b8350d3211bccfc77f68763c56966ef1066a424258d37031fd2c5` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,882,846 | `d55e9a2e92d65b3bde5fbafa04a3e1514a703d6c5825ce499c2b515c5befcefe` |

These artifacts come after the new brand line build (section 1j, with the test-only vault breach-check clean-result E2E check from section 1l) and add the Password Vault form password check (section 1m). App code changed: `lib/vault-tools.js` (new `reuseInfo`), `main.js` (`breachRangeFetcher()`, `vaultCheckPassword()`, `vault:checkPassword` handler), `preload.js` (`vaultCheckPassword`), `app/renderer.js` (form check markup, state and hooks in the Add/Edit login form and Generate) and `app/styles.css` (check box, light and high-contrast rules); `test/unit.test.mjs` and `test/e2e.mjs` have the new checks; `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. On this build: `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each, including the new vault form checks in step 30); on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Welcome 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps, Quick Shortcuts 10 of 10 steps and the New Tab overflow check (PASSED, 0 fails). Installer check: default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `d55e9a2e92d65b3bde5fbafa04a3e1514a703d6c5825ce499c2b515c5befcefe`, 137,882,846 bytes; one `Install Satrine.exe` SHA-256 `c9f7724c…56c19aa2` and one CRLF `README.txt`, 2,167 bytes, 55 CRLF pairs, no bare LF, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files. `app/renderer.js` inside the asar contains `function passwordFormCheckMarkup(pw)`, `data-pw-check="weak"`, `data-pw-check="reused"`, `data-pw-check="breach"`, `passwordFormChanged({ immediate: true })` and `resetPasswordFormCheck()` inside `resetVaultDraft`; `main.js` contains `ipcMain.handle('vault:checkPassword'` and `async function vaultCheckPassword(password)`; `preload.js` contains `vaultCheckPassword: (password) => ipcRenderer.invoke`; `lib/vault-tools.js` contains `function reuseInfo(entries, password, excludeId = null)`. The asar in `dist/win-unpacked` and in the portable folder have the same SHA-256 (`1a64dddc…31fd2c5`).

### Previous build (new brand line build)

New brand line build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the title-bar and built-in page logo theme build plus the new "Meet Satrine! it's Your internet, your way." copy on the Welcome page, New Tab page and static entry, with the updated tests and docs):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,879,728 | `2b3ada3e160247066af5b3ffe64a8aa704a9a7ad5073db3b270dd240b95b52e6` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,339,907 | `104f918520f2fe1340e44866797d112ba014f81e1a11e5e010abdc8dc63714b3` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,768,967 | `e515ffc767c94b3376774db7ab3ad86241a6ba83c8ba98b2ab0276d01fd7c2c2` |
| `dist/win-unpacked/resources/app.asar` | 53,739,686 | `ea3b0e6f8aaad77466c9de072703e9b8c98bfffb252ca494419f68296efbbea5` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,881,302 | `374885fb7ba916966d8647ecd868e1d2eeeb552c31821bce5fbc77c496b712f5` |

These artifacts come after the new brand line work (section 1j) on top of the title-bar and built-in page logo theme build (section 1i), the vault breach-check caveat build (section 1h), the Remember Me restart build (section 1g), the Welcome launch paths build (section 1e), the New Tab fix build (section 1d) and the Satine search engine work (section 1c). App code changed: `app/newtab.html`, `app/welcome.html` (new brand line, old supporting copy and `.lede` rules removed) and `welcome.html` (static entry stub); `test/e2e.mjs` has the new copy checks and absence assertions; `README.md`, `docs/RELEASE_NOTES.md` and `docs/TESTING.md` changed. On this build: `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each, including the new brand line checks in the Welcome step); on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Welcome 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps and the New Tab overflow check (PASSED, 0 fails). Installer checks: temporary-folder check 30 checks and default per-user folder check 38 checks (`npm run test:installer`, section 1k), `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `374885fb…c496b712f5`, 137,881,302 bytes; one `Install Satrine.exe` SHA-256 `2b3ada3e…b95b52e6` and one CRLF `README.txt`, 2,167 bytes, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256. The default-folder installer check (`test/installer-default-check.mjs` and the `test:installer` script in `package.json`, section 1k) was added after this build; `test/` and package.json scripts are not packed into the app, so the artifacts and hashes in this section did not change and no rebuild was done. The vault breach-check clean-result E2E check (`test/e2e.mjs`, section 1l) was added after this build too: `npm run test:e2e` passed all 41 checks on the development app and on `dist/win-unpacked/Satrine Browser.exe`; no app code changed, so the artifacts and hashes did not change and no rebuild was done.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files. Inside the asar, `app/newtab.html` contains `<p class="tag-copy">Meet Satrine! it's Your internet, your way.</p>`, and `app/welcome.html` contains the new line twice (hero `.tagline` and closing `.closing-lead`) with no old supporting copy, no old closing copy, no old "Meet Satrine." tagline and no `.lede` CSS; the theme logo tint is still packed (`app/tab-preload.js` `applyLogoTint`, `app/index.html` `<filter id="satrine-logo-tint"`); `test/` is not inside the asar and the packed `package.json` has no `scripts` (`ASAR_COPY_FAILS=0`).

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for this build): one top-level `Install Satrine.exe` (SHA-256 `2b3ada3e…b95b52e6`) and one `README.txt` (plain text, CRLF line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both stored with Deflate compression. `python scripts/make-clean-zip.py` checked the entries, the CRC test, the README line endings and the installer size (`Checks passed: only the two top-level files, CRC test clean, README line endings CRLF.`).

### Previous build (title-bar and built-in page logo theme build)

Title-bar and built-in page logo theme build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the vault breach-check caveat build plus the shared logo tint filter for the title bar, Welcome, Torrents and Satine pages, the `logoFilterFor` helper and the updated tests):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,879,987 | `6025709de66c98dc75550d6d3c833cedfa48f341c7880d5fe43d225ae0f60ba0` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,340,079 | `07f524587b8495c629de1d238ba1b926ec8a86a15c0757e1eb156ec6f9560839` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,753,343 | `967e7216fac46becbe8d23bd5b94cb6d1daff66049fd619f792e13e866f1ac7d` |
| `dist/win-unpacked/resources/app.asar` | 53,740,228 | `71b217e164db6cb2595fda7f204e546b9a45a6c121118849253f67050af3d2b8` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,881,546 | `014bd26230ad0c1a7a380533ebc82ff8ceea70c3e4ee5cf88a55eb40d198483a` |

These artifacts come after the title-bar and built-in page logo theme work (section 1i) on top of the vault breach-check caveat build (section 1h), the Remember Me restart build (section 1g), the Welcome launch paths build (section 1e), the New Tab fix build (section 1d) and the Satine search engine work (section 1c). App code changed: `lib/theme-color.js` (new `logoFilterFor`), `main.js` (theme payload uses `logoFilterFor`), `app/renderer.js` (`paintLogoTint` and updated help text), `app/tab-preload.js` (`applyLogoTint` replaces `applyNewTabLogo`), `app/index.html` and `app/styles.css` (title bar filter and light/high-contrast rules), `app/welcome.html`, `app/torrents.html`, `lib/satine.js` (built-in page filters, light/high-contrast rules and default Satine table from the shared helper) and `app/newtab.html` (comment); `test/unit.test.mjs` and `test/e2e.mjs` have the new checks; documentation changed. On this build: `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each, including the title bar and built-in page logo checks in the theme step); on `dist/win-unpacked/Satrine Browser.exe`: Remember Me 3 of 3 steps, Welcome 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps and the New Tab overflow check (PASSED, 0 fails). Installer check: 30 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `014bd262…d198483a`, 137,881,546 bytes; one `Install Satrine.exe` SHA-256 `6025709d…e0f60ba0` and one CRLF `README.txt`, 2,167 bytes, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files. `app/renderer.js` inside the asar contains `const { normalizeAccent, paletteFor, logoFilterFor } = window.SatrineThemeColor;`, `function paintLogoTint(palette)`, `const tint = logoFilterFor(palette, highContrast);` and `paintLogoTint(palette);`, and the old `The Satrine logo keeps its own colors` phrase is gone. `lib/theme-color.js` contains `function logoFilterFor(palette, highContrast)` and exports `logoFilterFor`; `main.js` contains `logoFilter: logoFilterFor(palette, false)`, `logoFilterContrast: logoFilterFor(palette, true)` and the Remember Me hooks (`restoreRememberSessionCookies`, `saveRememberSessionCookies`, `scheduleRememberSessionSave`, `rememberCookiesSaved`); `app/tab-preload.js` contains `applyLogoTint` and no `applyNewTabLogo` or `--logo-` variable writes; `app/index.html`, `app/newtab.html`, `app/welcome.html`, `app/torrents.html`, `lib/satine.js` and `app/styles.css` contain the `#satrine-logo-tint` filter markup and `url(#satrine-logo-tint)` rules; `lib/satine.js` contains `LOGO_TINT_DEFAULTS`. `test/` is not inside the asar and the packed `package.json` has no `scripts` (`ASAR_CONTENT_FAILS=0`).

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for this build): one top-level `Install Satrine.exe` (SHA-256 `6025709d…e0f60ba0`) and one `README.txt` (plain text, CRLF line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both stored with Deflate compression. `python scripts/make-clean-zip.py` checked the entries, the CRC test, the README line endings and the installer size (`Checks passed: only the two top-level files, CRC test clean, README line endings CRLF.`).

### Previous build (vault breach-check caveat build)

Vault breach-check caveat build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Remember Me restart build plus the breach-check caveat text and shared `BREACH_CHECK_CAVEAT` constant):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,879,399 | `5594e2b673d1d9c97fca394c4ed0aa576fe368f658b95b9cf803c1532bf200be` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,338,099 | `ebc3da1650560ae442071ce53003be0d58066eae9f9b592bce448acd25262868` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,754,280 | `ad7857d73961844d662c518ec6665d910b011236d9a2a80726adf87efec911cf` |
| `dist/win-unpacked/resources/app.asar` | 53,734,570 | `27724651db6fccbe7e83cbc1a0e73a6d92d035238457a9a3dc2fb430fe9db1f3` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,881,008 | `81ad1f0684445ecb26fbc02ac2a92e790b19062d300ed42eceb6fa7f3c6c8d30` |

These artifacts come after the vault breach-check caveat work (section 1h) on top of the Remember Me restart build (section 1g), the Welcome launch paths build (section 1e), the New Tab fix build (section 1d) and the Satine search engine work (section 1c). App code changed: `app/renderer.js` only (`renderVaultBreachBox()` now uses the shared `BREACH_CHECK_CAVEAT` constant in the breached and clean result texts); `test/e2e.mjs` has the new caveat assertion; documentation changed. On this build: `npm run test:unit` (124 of 124); `npm run test:e2e` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each, including the vault breach step with the new assertion); `npm run test:remember` on the development app and packaged (3 of 3 steps each); on `dist/win-unpacked/Satrine Browser.exe`: Welcome launch paths 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps and the New Tab overflow check (PASSED, 0 fails). Installer check: 30 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `81ad1f0684445ecb26fbc02ac2a92e790b19062d300ed42eceb6fa7f3c6c8d30`, 137,881,008 bytes; one `Install Satrine.exe` SHA-256 `5594e2b6…f200be` and one CRLF `README.txt`, 2,167 bytes, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files. `app/renderer.js` inside the asar contains `const BREACH_CHECK_CAVEAT`, `breachAdvice` and `A breach check does not prove a password is completely safe.`; the old `No password check is complete` phrase is gone. `lib/remember-session.js` contains `class RememberSessionStore` and `normalizeRecords`, and `main.js` inside the asar contains `restoreRememberSessionCookies`, `saveRememberSessionCookies`, `scheduleRememberSessionSave`, `normalSession.cookies.on('changed'` and `rememberCookiesSaved`. `test/` is not inside the asar and the packed `package.json` has no `scripts` (`ASAR_CONTENT_FAILS=0`).

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for this build): one top-level `Install Satrine.exe` (SHA-256 `5594e2b6…f200be`) and one `README.txt` (plain text, CRLF line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both stored with Deflate compression. `python scripts/make-clean-zip.py` checked the entries, the CRC test, the README line endings and the installer size (`Checks passed: only the two top-level files, CRC test clean, README line endings CRLF.`).

### Previous build (Remember Me restart build)

Remember Me restart build, built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Welcome launch paths build plus Remember Me session cookie carry-over with change-time saving and the Remember Me restart test):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,879,302 | `47fc45c313fbef583319a90721bf90925afcdd7ae34b008fdb9b5d64a87b4b1a` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,337,978 | `7aad067a77fec47eace8198d2c0923322d867db74184368f1707ad8da258d65f` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,750,400 | `3987809e41b4c9b75eb7d58c5219b77d5250df94f2acb0d475236b663d8adc4f` |
| `dist/win-unpacked/resources/app.asar` | 53,734,386 | `48285d29e346d86c56bcd6f05f4db08902719b86da5494d3566060f52bbef1bf` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,880,866 | `bc4c8e1760bfd45a3eb96974b954e33bcbaa17274e7e1151257a2131269efb42` |

These artifacts come after the Remember Me restart work (section 1g) on top of the Welcome launch paths build (section 1e), the New Tab fix build (section 1d) and the Satine search engine work (section 1c). App code changed: `main.js` and the new `lib/remember-session.js`; `package.json` adds the `test:remember` script and puts it in `npm test`; `test/remember-e2e.mjs` is new, `test/unit.test.mjs` has one new test, and documentation changed. On this build: `npm run test:unit` (124 of 124); `npm run test:remember` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (3 of 3 steps each); the legacy 41-check E2E on the development app and on `dist/win-unpacked/Satrine Browser.exe` (ALL 41 E2E CHECKS PASSED each); on `dist/win-unpacked/Satrine Browser.exe`: Welcome launch paths 4 of 4 steps, Satine 9 of 9 steps, Advanced Mode 21 of 21 steps and the New Tab overflow check (PASSED, 0 fails). Installer check: 30 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `bc4c8e1760bfd45a3eb96974b954e33bcbaa17274e7e1151257a2131269efb42`, 137,880,866 bytes; one `Install Satrine.exe` SHA-256 `47fc45c3…7b4b1a` and one CRLF `README.txt`, 2,167 bytes, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,688 files (+1: `lib/remember-session.js`). `lib/remember-session.js` contains `class RememberSessionStore` and `normalizeRecords`, and `main.js` inside the asar contains `restoreRememberSessionCookies`, `saveRememberSessionCookies`, `scheduleRememberSessionSave`, `normalSession.cookies.on('changed'` and `rememberCookiesSaved` (the startup restore, cookie-change save and quit save hooks). `test/` is not inside the asar and the packed `package.json` has no `scripts` (`ASAR_CONTENT_FAILS=0`).

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for this build): one top-level `Install Satrine.exe` (SHA-256 `47fc45c3…7b4b1a`) and one `README.txt` (plain text, CRLF line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both stored with Deflate compression. `python scripts/make-clean-zip.py` checked the entries, the CRC test, the README line endings and the installer size (`Checks passed: only the two top-level files, CRC test clean, README line endings CRLF.`).

### Previous build (Welcome launch paths build)

Welcome page launch paths build (final), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the New Tab overflow fix plus the Welcome launch paths test):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,876,991 | `3fb575e0bdb22ae5a4cbed972623ef762fb0abf7e6fb3be17e105da715c97870` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,335,970 | `626ffd6e38fea5f99df0ce319e868bfbb31a5e2179f8f289505cc5388c0cf261` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,759,500 | `382ffd372c4c6a3c2ddee6624a6645057e60ae7d862ebf1234a402a96b87b066` |
| `dist/win-unpacked/resources/app.asar` | 53,725,897 | `aaaf9ec1a855c252cda95ef54df10bcc8740061fdb2112fc3a3a99e3fdd394c7` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,878,658 | `3e3079c25d0444fb087c650afa67a0ed49c1e8465d6cc87bed1aaedac8136c87` |

These artifacts come after the Welcome launch paths end-to-end test (section 1e) on top of the New Tab fix build (section 1d) and the Satine search engine work (section 1c). Only `package.json` (the new `test:welcome` script and its place in `npm test`), `test/welcome-e2e.mjs` and documentation changed; no app code changed, so `app.asar` is byte-identical to the New Tab fix build (`aaaf9ec1…94c7`, 1,687 files, `ASAR_CONTENT_FAILS=0`; `electron-builder` packs a reduced `package.json` without `scripts` and `test/` is not packed). On this build: `npm run test:unit` (123 of 123), the legacy 41-check E2E on the development app (ALL 41 E2E CHECKS PASSED), `npm run test:welcome` on the development app and on `dist/win-unpacked/Satrine Browser.exe` (4 of 4 steps each), and on `dist/win-unpacked/Satrine Browser.exe`: Satine 9 of 9, Advanced Mode 21 of 21 and the New Tab overflow check (PASSED, 0 fails). Installer check: 22 checks, `INSTALL_CHECK_FAILS=0`; standalone smoke test passed; clean zip rebuilt with `python scripts/make-clean-zip.py` (SHA-256 `3e3079c25d0444fb087c650afa67a0ed49c1e8465d6cc87bed1aaedac8136c87`, 137,878,658 bytes; one `Install Satrine.exe` SHA-256 `3fb575e0…97870` and one CRLF `README.txt`, 2,167 bytes, CRC clean). `releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the same SHA-256.

### Previous build (New Tab fix build)

New Tab text-overflow fix build (final), built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the final source (the Satine Search build plus the New Tab overflow fix):

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,877,057 | `14c25312851f2624794c9178d38015adf64ac0020c0b9b3dd592202d5dcfae62` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,335,970 | `e6237f18b20ada6b50a72fbaa2020f3ea431caf04d6592a77478801d20d515a5` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,759,502 | `fe5e603589216fd47d4d4ba4d21abb253baf7801e15eb13e051cc3b0ca10043c` |
| `dist/win-unpacked/resources/app.asar` | 53,725,897 | `aaaf9ec1a855c252cda95ef54df10bcc8740061fdb2112fc3a3a99e3fdd394c7` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,878,742 | `8b2ae30573cd7b21d11d512d598ecc3de8401fbb571fb3d0792e25d24c3aab77` |

These are the artifacts after the New Tab "Recently Visited" overflow fix (section 1d) on top of
the Satine independent search engine work and its audit fixes (section 1c and
`docs/SEARCH_ENGINE.md`). On this build: `npm run test:unit` (123 of 123), the legacy 41-check E2E
on the development app, the New Tab overflow check (`node test/newtab-overflow.mjs`) on the development
app and on the packaged build (29 of 29 each, screenshots viewed), the asar content check, the installer check (21 checks,
`INSTALL_CHECK_FAILS=0`), the standalone smoke test and the clean zip were run and passed. The
Satine E2E, Advanced Mode E2E and the packaged Satine / Advanced runs were last repeated on the
Satine Search build directly before this fix (the engine code did not change).
`releases/release-1` and `releases/release-2` hold this installer; their `README.txt` names the
same SHA-256.

Package contents check of this build (`@electron/asar` listing): `app.asar` has 1,687
files; inside are `lib/search/{engine,text,urls,robots,html,query,rank}.js` (7 files), the
Advanced Mode files, Quick Shortcuts, `main.js`, `preload.js`, `app/renderer.js`, `app/tab-preload.js`,
`app/newtab.html` and `app/styles.css`; `keys/`, `scripts/`, `docs/`, `test/` and `build/` are not
inside and no Markdown file is outside `node_modules` (`ASAR_CONTENT_FAILS=0`). `app/newtab.html`
inside the asar has the card and list constraints (`.dash-card` with `min-width: 0; overflow:
hidden;`, `.dash-list` with `grid-template-columns: minmax(0, 1fr); … min-width: 0;`, `.dash-list a`
with `display: block; max-width: 100%; min-width: 0;`) and `app/tab-preload.js` sets
`a.title = item.title || item.url;`. `app/renderer.js` inside the asar contains
`renderSatineAdminModal`, `open-satine-admin`, `satine-admin-modal`, `satine-test`, `satine-crawl`,
`satine-clear-index`, `setting-searchEngine`, `class="feature-row"` and `renderQuickShortcutsModal`,
and no `setting-row feature-row`; `preload.js` has `satineStatus`, `satineCrawl`, `satineSearch`,
`satineSuggest` and `satineClearIndex`; `main.js` has `require('./lib/search/engine')`,
`ipcMain.handle('satine:status'`, `ipcMain.handle('satine:search'`, `ipcMain.handle('satine:clearIndex'`,
`initSatineEngine()`, the `safe` protocol parameter and the queue resume call `engine.start().catch`;
`lib/satine.js` has `Indexed page`, `CATEGORY_VIEWS`, `INDEX_WEIGHT` and `Why this result`.

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for this build): one
top-level `Install Satrine.exe` (SHA-256 `14c25312…fae62`) and one `README.txt` (plain text, CRLF
line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both
stored with Deflate compression. No folders, dotfiles, project sources, docs, keys or build files
are inside. `zipfile.testzip()` returns `None` (no bad entry).

Rebuild the zip after a new build with `python scripts/make-clean-zip.py` (standard library only).
Run on this build, it made the same bytes: SHA-256 `8b2ae30573cd7b21d11d512d598ecc3de8401fbb571fb3d0792e25d24c3aab77`,
137,878,742 bytes. The script checks the entries, the CRC test, the README line endings and the
installer size itself, prints the SHA-256, and replaces the old zip only when those checks pass.

### Previous build (Advanced Mode)

Built with `npm run dist && npm run portable && npm run standalone`
(exit code 0) from the source before the Quick Shortcuts work:

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` | 137,829,743 | `971667bc90b8f40ffebf837ccb585edb4625045fa3e4bc76267946850cce6a3f` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` | 179,280,719 | `c9891264f770e73dbc15420061b95ab7bda095db10ea437b8fc85a0f8bba5574` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` | 120,715,600 | `92134ffd3f95d330ee74e6b2262c85b8a5e75a2673a42138d17cba700f79b455` |
| `dist/win-unpacked/resources/app.asar` | 53,510,991 | `b94ffde9403b5467c081ac1299421e6144268412766b5f6baa4a24d806b5af0a` |
| `dist/Satrine-Browser-1.0.0.zip` | 137,831,261 | `e8b87eacd48ea9cd876699896351ae8a8de7422f65477241e8ead1cb363c4a06` |

These are the artifacts after the final review changes (section 1a, "Changes from the final review"):
the complete 65-row Satrine Features list, the off-mode warning toast and the session import folder
lookup. The `app.asar` of this build contains `Companion and ease-of-use tools`, `Permission
Guardian`, `Scam Alert Translator` and the `'warning'` off-mode message; the packaged end-to-end
run, the installer check, the standalone smoke test and the clean zip were repeated on this
build.

Package contents check of the Advanced Mode build (`@electron/asar` listing): `app.asar` has
1,678 files (1,666 before, plus the 12 Advanced Mode files); inside are `lib/adv-main.js`,
`lib/adv-release1.js`, `lib/adv-release2.js`, `lib/adv-release3.js`, `app/advanced.js`,
`app/advanced-r1.js`, `app/advanced-r2.js`, `app/advanced-r3.js`, `app/advanced.css`,
`app/media-float.html`, `app/media-float-preload.js` and `app/media-float.js`; `keys/`,
`scripts/`, `docs/` and `test/` are not inside. `app/renderer.js` inside the asar contains the
Satrine Features section (`settings-section-features`, `satrineFeaturesHtml`, `Satrine Features`,
`Companion and ease-of-use tools`, `feature-row`), and `app/advanced.js` contains the Control
Center and panel helpers (`openTool`, `featureList`, `adv-tabs`) and the `'warning'` off-mode
message. `lib/adv-main.js` inside the asar has the session import folder fix (no `JSON.parse` of
the export text inside the loop).

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`, rebuilt for the Advanced Mode build): one
top-level `Install Satrine.exe` (SHA-256 `971667bc…6a3f`) and one `README.txt` (plain text, CRLF
line endings, 2,167 bytes, 55 CRLF pairs, no bare LF; text from `docs/MOCK_RUN_README.txt`), both
stored with Deflate compression. No folders, dotfiles, project sources, docs, keys or build files
are inside. `zipfile.testzip()` returns `None` (no bad entry).

### Previous build (before Advanced Mode)

The table and package check below belong to the earlier build 16 and are kept for history:

| File | Size (bytes) | SHA-256 |
| --- | --- | --- |
| `dist/Install Satrine.exe` (build 16) | 137,795,598 | `bc9acd511ad2282e0718896c4c2281f5507a874928aa455209ecc9c73bb993d3` |
| `dist/Satrine-Portable-1.0.0-win-x64.zip` (build 16) | 179,143,534 | `d571d2f76cf3fbc42a115cf046aa1f0e3087ada8a9d5338683d92a15360e4b2c` |
| `dist/Satrine-Standalone-1.0.0-win-x64.exe` (build 16) | 120,602,419 | `267d38cabfec6adeba9a60de9f6fcc25b9087ab7bca49aa95ee20a707309d50d` |
| `dist/win-unpacked/resources/app.asar` (build 16) | 52,977,510 | `27b34f3f63d6b9189cb1d576e057d0cb584e806270ae975d17c148517b28c805` |
| `dist/Satrine-Browser-1.0.0.zip` (build 16) | 137,797,629 | `69faf401082a4cafcffd4732c7f2efb71b7c8cb3ed0e0c7a460d37685a97fe3c` |

Package contents check (`@electron/asar` listing): `app.asar` has 1,666 files; `lib/updater.js`,
`lib/explain.js` and `lib/user-agent.js` are inside; `keys/`, `scripts/`, `docs/` and `test/` are not inside; `app/renderer.js` inside the asar
contains the update panel (`id="update-row"`), the tab group dialog (`function renderTabGroupModal`) and the Explain it dialog (`function renderExplainModal`, `toggleRow('explainIt', 'Explain it'`);
`main.js` contains the tab tools (`function setTabPinned`, `function duplicateTab`,
`function reopenClosedTab`, `function closedTabOptions`, `function syncTabMenu`, the `CmdOrCtrl+Shift+T`
accelerator and the quit-time `saveSessionBeforeClose()` call) and Explain it (`function explainItActive`,
`function handleExplainIt`, `function pageWordAtPoint`, the `explain:state`, `explain:request` and `explain:ask` IPC channels, `explainIt: true` and `explainIt: 'Explain it'`);
Explain it sends only the picked words (`{ useContext: false, task: 'explain' }`), the in-page button ignores scripted clicks (`if (!event.isTrusted) return;`),
right-click word lookup uses Unicode classes (`\p{L}`), the dialog note says `Satrine sent only the words above`, popup pages get `enabled: false` from `explain:state`, and `lib/explain.js` replaces triple quotes in the prompt fence, uses `glossaryIndex` and has the `passcode` and grammar changes;
the New Tab homepage logo is tinted by the active theme (`lib/theme-color.js` `function logoTintTables`, `main.js` `logoFilter: logoTintTables(palette)` and `logoFilterContrast`, `app/newtab.html` `<filter id="satrine-logo-tint"` with `feColorMatrix` and `feComponentTransfer`, `.logo {` with `url(#satrine-logo-tint)` and the light and high-contrast drop-shadow rules, and
`app/tab-preload.js` `applyNewTabLogo`); the New Tab page carries no unused `--logo-*` color
variables and `app/tab-preload.js` sets `--logo-light` (and the other plain logo variables) only
outside New Tab (`if (pageKind !== 'newtab') {`);
the Google sign-in fix is inside (`lib/user-agent.js` `function chromeBrandList`, `chromeHintHeaders` and `HIGH_ENTROPY_HINTS`;
`main.js` `const GOOGLE_SIGNIN_HOSTS`, `isGoogleSignInUrl(rawUrl)`, `applyBrowserIdentity(wc, rawUrl)`, `app.on('web-contents-created'`, `setRequestHeader(headers, 'User-Agent', ua)`, `const electronRequest = signInUrl`, `function onHeadersReceived(details, callback, acceptedHints)`, `--satrine-identity=`, `additionalArguments: preloadIdentityArguments()` and the reduced `Chrome/${CHROME_MAJOR_VERSION}.0.0.0` user agent;
`app/tab-preload.js` `googleSignInHost`, `--satrine-identity=`, the skipped fingerprint-shielding
`if (!googleSignInHost)` branch (the old user agent override is removed, section 1ao),
`fullversionlist: ['fullVersionList', fullVersionList]` and no sign-in host names of its own;
`app/renderer.js` and `app/welcome.html` carry the sign-in note for Google pages);
the new transparent favicons are inside (`app/brand/favicon.ico` and `app/brand/favicon.png`
match the project files by SHA-256; `build/icon.ico` is not packed in the asar because it is
compiled into `Satrine Browser.exe`, the installer and the standalone exe);
`app/tab-preload.js` contains the in-page button (`satrine-explain-host`, `data-satrine-explain`, `explain:request`),
`preload.js` exposes `explainIt`, `app/styles.css` has the Explain it dialog styles, `app/index.html` contains the pin
icon (`id="i-pin"`), and `app/welcome.html` has the updated tab, Explain it and limits text.
The code review fixes are inside the asar as well: `main.js` has the `ping -n 3` launcher with
`windowsVerbatimArguments: true`, the `try { flushPendingNavigations(); } catch` guard in
`applyProxy()`, the delegated `restartTorService()` that uses `await torManager.stop()` and waits
for `portIsOpen`, and the `await applyProxy()` calls before `startVpn()`; `lib/url-utils.js`
and `lib/safe-browsing.js` have the strict `127.x.x.x` loopback pattern; `lib/vault-tools.js` has
`splitCsvRecords`; `lib/tor-manager.js` retries after a failed spawn; `app/renderer.js` has the
`open-settings` action, the `importSourceHasData` helper and the `vaultDraft` /
`syncVaultDraftField` add-login draft; `app/tab-preload.js` has the `lastDashboardJson` skip, no
duplicate Help listener, the `isContentEditable` guard, the chooser retry and
`chooserKeyHandler`.

Clean mock-run zip (`dist/Satrine-Browser-1.0.0.zip`): one top-level `Install Satrine.exe` (the
build 16 installer, SHA-256 `bc9acd51…93d3`) and one `README.txt` (plain text, CRLF line endings,
2,167 bytes; the text is kept in `docs/MOCK_RUN_README.txt`), both stored with Deflate
compression. No folders, dotfiles, project sources, docs, keys or build files are inside.
`zipfile.testzip()` passes, and a PowerShell `Expand-Archive` extraction shows exactly those two
files with the same installer hash. The installer is already compressed inside (NSIS), so the zip
is 137,797,629 bytes, about the same size as the installer.

Standalone smoke test output (summary): data folders exist next to the exe (`SatrineData`,
`Downloads`, `tor-data`); Tor connected on `127.0.0.1:19050`; the link passed on first launch
opened in a tab; registration pointed at the exe; a second launch exited and opened its link in
the first window; the app closed, the registry was restored and the temp folder was removed.

## 4. Installer check

The installer checks below cover the rebuilt 1.5.0 build (sections 1ad and 1ai), the final Easy Mode and Advanced Mode review build and the earlier builds. The temporary-folder check (an earlier run recorded below, with no stored script) installs silently to a temporary folder, then checks, launches, and uninstalls silently. The default per-user folder check is stored as a script (`npm run test:installer`, section 1k): it installs silently to `%LOCALAPPDATA%\Programs\Satrine Browser`, checks the installed app and shortcuts, launches the installed app through the Start Menu shortcut, closes it, and leaves the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`).

The temporary-folder check:

- `Install Satrine.exe /S /D=<temp>\satrine-install16\test` → exit code 0; program files,
  `locales`, `resources`, the uninstaller and the bundled Tor and VPN files
  (`resources\vendor\tor\tor\tor.exe`, `resources\vendor\vpn\usque.exe`) are extracted.
- Installed `resources\app.asar` SHA-256 = `27b34f3f…c805` — identical to the asar of the build
  that passed all 41 E2E checks.
- `Satrine Browser.exe` version info: Product name `Satrine Browser`, Company `Satrine`,
  ProductVersion `1.0.0.0` (FileVersion `1.0.0`).
- Desktop shortcut (`Satrine Browser.lnk`) and Start Menu shortcut both target the installed
  `Satrine Browser.exe`.
- `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall` entry: `Satrine Browser | 1.0.0 |
  Satrine | "<install dir>\Uninstall Satrine Browser.exe" /currentuser`.
- Launched the installed app with a temporary data folder: process alive, `satrine.log` shows
  `Starting Satrine Browser 1.0.0 (Electron 45.8.2, Chromium 156.0.8078.159)`; the Windows
  Default apps registration exists (`HKCU\Software\RegisteredApplications` value `Satrine` →
  `Software\Clients\StartMenuInternet\Satrine\Capabilities`, and the open command points to the
  installed exe; the `Registered Satrine in Windows Default apps.` log line is written when the
  registration changes); the window closed cleanly on request and no process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install
  folder removed, both shortcuts removed, uninstall registry entry removed (0 left).
- The temporary data folder used for the launch check was deleted.
- After that check, the new `dist/Install Satrine.exe` was installed silently to the default
  per-user folder (`%LOCALAPPDATA%\Programs\Satrine Browser`) so the installed app, the Desktop and
  Start Menu shortcuts and the uninstall entry use the new build. `resources\app.asar` in the
  installed folder matches the hash above, both shortcuts target the installed
  `Satrine Browser.exe`, and no Satrine process stayed open. The installer check printed
  `INSTALL_CHECK_FAILS=0` (27 checks: 20 in the temporary-folder install, launch and uninstall
  part, and 7 in the final default-folder install part).

### Rebuilt 1.5.0 installer check with the portable update toast fix (current build)

`dist/Install Satrine.exe` (SHA-256 `6b2e891b…c283d3`, section 1ah): passed 38 of 38 checks
(`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, exit 0), installed over the section 1ad copy,
and stayed installed; full result in section 1ai.

### Rebuilt 1.5.0 installer check with the Side By Side module refactor and full-screen change (first rebuild)

First rebuilt 1.5.0 installer (`dist/Install Satrine.exe`, SHA-256 `c0f06421…4a44`): passed 38 of
38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, exit 0) and stayed installed; full
result in section 1ad.

### Final Easy Mode and Advanced Mode review build installer check (previous build)

`npm run test:installer` on the final 1.5.0 build after the homepage Control Center follow-up
(`dist/Install Satrine.exe`, 140,908,538 bytes, SHA-256
`315b369b9e94bbe5193476851a94434b117fab0a970e0b44c74f8be6cab6dbe2`):

- Silent install to the default per-user folder (`%LOCALAPPDATA%\Programs\Satrine Browser`) worked
  over the earlier installed 1.5.0 build (old asar `180ff3d5…`); the installed
  `resources\app.asar` SHA-256 is `8109ee11b78929002e695f30a5b21cbc0d846f37317546d82b34019e150a7449`,
  equal to the build asar.
- `Satrine Browser.exe` version info: ProductVersion `1.5.0.0`, FileVersion `1.5.0`; uninstall
  entry: DisplayName `Satrine Browser`, DisplayVersion `1.5.0`, Publisher `Satrine`, uninstaller
  strings and icon correct.
- Desktop and Start Menu shortcuts target the installed `Satrine Browser.exe` with the default
  install folder as working folder and the installed icon.
- The installed app launched through the Start Menu shortcut, the log shows `Starting Satrine
  Browser 1.5.0` and the Satine engine line with no error line, and the window closed cleanly on
  request with no installed Satrine, Tor or VPN process left.
- Result: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`
  (`INSTALLER_EXIT=0`). The build stays installed for the current user.

### Back up my Satrine and Restore build installer check (previous build)

`npm run test:installer` on the final 1.5.0 build (`dist/Install Satrine.exe`, 140,908,537 bytes,
SHA-256 `84b9353abe10be94a0c3cd59d4e5033cfa65e1ffa7fb8ba73f1c157470619d09`):

- Silent install to the default per-user folder (`%LOCALAPPDATA%\Programs\Satrine Browser`) worked
  over the earlier installed 1.5.0 build (old asar `ca949ed1…`); the installed
  `resources\app.asar` SHA-256 is `180ff3d59abd5191b62d06f6c762090c02e478cd7ac5ed2ee1a1b7874653a946`,
  equal to the build asar.
- `Satrine Browser.exe` version info: ProductVersion `1.5.0.0`, FileVersion `1.5.0`; uninstall
  entry: DisplayName `Satrine Browser`, DisplayVersion `1.5.0`, Publisher `Satrine`, uninstaller
  strings and icon correct.
- Desktop and Start Menu shortcuts target the installed `Satrine Browser.exe` with the default
  install folder as working folder and the installed icon.
- The installed app launched through the Start Menu shortcut, the log shows `Starting Satrine
  Browser 1.5.0` and the Satine engine line with no error line, and the window closed cleanly on
  request with no installed Satrine, Tor or VPN process left.
- Result: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`
  (`INSTALLER_EXIT=0`). The build stays installed for the current user. A first try in the
  extra-suite chain (of the first 1.5.0 build) stopped before installing because 5 processes of
  an earlier packaged-app launch were still open; the final run above was made after those
  processes closed.

### Side By Side and full-screen Escape build installer check (previous build)

`npm run test:installer` on the final 1.4.0 build (`dist/Install Satrine.exe`, 140,900,282 bytes,
SHA-256 `1f4530adeef9fabf118675a49425f75a37740c60ab22d04c896edd7af4cfa3e6`):

- Silent install to the default per-user folder (`%LOCALAPPDATA%\Programs\Satrine Browser`) worked
  over the earlier 1.4.0 build (old asar `7800d53e…`; the first 1.4.0 build before the pane full-screen fix); the installed `resources\app.asar` SHA-256
  is `0de56648b9193d98b582cf18dd0be5004cefd980aee515ed22a90c36461506e9`, equal to the build asar.
- `Satrine Browser.exe` version info: ProductVersion `1.4.0.0`, FileVersion `1.4.0`; uninstall
  entry: DisplayName `Satrine Browser`, DisplayVersion `1.4.0`, Publisher `Satrine`, uninstaller
  strings and icon correct.
- Desktop and Start Menu shortcuts target the installed `Satrine Browser.exe` with the default
  install folder as working folder and the installed icon.
- The installed app launched through the Start Menu shortcut and the window closed cleanly on
  request.
- Result: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`
  (`INSTALLER_EXIT=0`). The build stays installed for the current user.

### Ad blocking build installer check (previous build)

`npm run test:installer` on the final 1.3.0 build after the audit fixes (`dist/Install Satrine.exe`,
140,896,875 bytes, SHA-256 `0dd92790d3780077e541ed67602251c54331056d5a376bc8ef09b000f7cfff60`):

- Silent install to the default per-user folder (`%LOCALAPPDATA%\Programs\Satrine Browser`) worked
  over the earlier 1.3.0 install (old asar `c3d449fd…`); the installed `resources\app.asar` SHA-256
  is `5c2f3ed79d7a08872877ce3debf02174b2a37b45121b686125d2c312ebda11a6`, equal to the build asar.
- `Satrine Browser.exe` version info: ProductVersion `1.3.0.0`, FileVersion `1.3.0`; uninstall
  entry: DisplayName `Satrine Browser`, DisplayVersion `1.3.0`, Publisher `Satrine`, uninstaller
  strings and icon correct.
- Desktop and Start Menu shortcuts target the installed `Satrine Browser.exe` with the default
  install folder as working folder and the installed icon.
- The installed app launched through the Start Menu shortcut and the window closed cleanly on
  request.
- Result: `INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`
  (`INSTALLER_EXIT=0`). The build stays installed for the current user.

### Restore to default build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `bca5d11a64766b6407208b40d8790f5180bd34fda90f5e1094a5fe95d7203a0e`) silently over the earlier install in `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). The installed exe version info reads ProductVersion 1.2.0.0 and FileVersion 1.2.0, the uninstall entry reads DisplayVersion "1.2.0", and the app log contains "Starting Satrine Browser 1.2.0". Installed `resources\app.asar` SHA-256 = `84cf011af9bdacdbd80b59da43f9e5fd08075f6e9e575a27160f367bdacae965`, identical to the built asar that passed the packaged E2E checks. No Satrine, Tor or VPN process was running before the check.

### Update prompt build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `f4be5a55d87da8d7529619dca3d9357e1474867a2e7a6e87810bfc695bf061ef`) silently over the earlier install in `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). The installed exe version info reads ProductVersion 1.1.0.0 and FileVersion 1.1.0, the uninstall entry reads DisplayVersion "1.1.0", and the app log contains "Starting Satrine Browser 1.1.0". Installed `resources\app.asar` SHA-256 = `e8b86da2552caee81430a80bc1090c9f819a669afa62bef54207654f65a730ec`, identical to the built asar that passed the packaged E2E checks. No Satrine, Tor or VPN process was running before the check.

### Axe-core accessibility build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `b3d545ba8bfc8fb26ea7c1caf873f4d058ddfe572695a074041a0028bbfdbd1e`) silently into `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). Installed `resources\app.asar` SHA-256 = `efb23400094d3e0064dad1ee7af5422926a95e57ec234825910a5817d6685b91`, identical to the built asar that passed the packaged E2E checks; the installed asar also holds the new slogan and tagline on New Tab and Welcome with the old wording absent. No Satrine, Tor or VPN process was running before the check.

### New slogan and tagline build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `2b1ef5f951fd66d5f47b07a7743819fb0c7374130f78c14e16e2e6bba02c6856`) silently into `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). Installed `resources\app.asar` SHA-256 = `687856d79c9cfb3c3d77260daa563e00eee544a844c750926f9176b0d057d98d`, identical to the built asar that passed the packaged E2E checks (`PASS installed resources\app.asar SHA-256 equals the built app.asar`). The check also confirmed the new slogan and tagline inside the installed asar on New Tab and Welcome, with the old slogan and tagline absent. No Satrine, Tor or VPN process was running before the check.

### Password Vault one-time code build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `eb37a0c8c5ba211669c25fe13db18c6e625c35e4bbcc60adf644dc051f118e0b`) silently into `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). Installed `resources\app.asar` SHA-256 = `a52fd730a6af671f06482b1a9764f77ac984640cce23683e16800b69358c83f6`, identical to the built asar that passed the packaged E2E checks (`PASS installed resources\app.asar SHA-256 equals the built app.asar`). No Satrine, Tor or VPN process was running before the check.

### Welcome page import step build installer check (previous build)

Default per-user folder check on this build (`npm run test:installer`, section 1k): installed `dist/Install Satrine.exe` (SHA-256 `600d70d0cbf68ef596b99727f0afb67526166b2022709c1f5baf611b5ca45777`) silently into `%LOCALAPPDATA%\Programs\Satrine Browser`, checked files, version, shortcuts and the uninstall entry, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed. It passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). Installed `resources\app.asar` SHA-256 = `aac96ee67d3d7f29bbe210694162da211bdc578c030b80d42bc2d5e697631676`, identical to the built asar that passed the 41-check E2E (development app and packaged build), Welcome 5 of 5 steps (development app and packaged build), Remember Me 3 of 3, Satine 9 of 9, Advanced Mode 21 of 21, Quick Shortcuts 10 of 10 and the New Tab overflow check. The standalone smoke test passed on this build (`npm run test:standalone`, exit code 0). The earlier temporary-folder installer check below was not repeated on this build.

### New brand line build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (new brand line build) to a temporary folder, checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 30 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`, `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installer SHA-256 = `2b3ada3e160247066af5b3ffe64a8aa704a9a7ad5073db3b270dd240b95b52e6`; installed `resources\app.asar` SHA-256 = `ea3b0e6f8aaad77466c9de072703e9b8c98bfffb252ca494419f68296efbbea5` — identical to the built asar that passed the legacy 41-check E2E on the packaged build (including the new brand line checks), the Remember Me restart check (3 of 3, packaged), Welcome (4 of 4), Satine (9 of 9), Advanced Mode (21 of 21) and the New Tab overflow check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`, FileVersion `1.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`: DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command points at the installed uninstaller.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log` contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`, with no startup error; the window closed cleanly on request and no installed process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder. The separate default per-user folder check (`npm run test:installer`, section 1k) installed the same final installer into `%LOCALAPPDATA%\Programs\Satrine Browser` with no `/D` switch, verified the installed app, both shortcuts and the uninstall entry there, launched the installed app through the Start Menu shortcut, closed it cleanly and left the new build installed; it passed 38 of 38 checks (`INSTALL_CHECK_PASS=38`, `INSTALL_CHECK_FAILS=0`, `INSTALLER DEFAULT FOLDER CHECK PASSED`, exit code 0). The standalone smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to the exe (`SatrineData`, `Downloads`, `tor-data`) exist, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe, a second launch handed its link to the first window, and the app closed with the registry restored and the temp folder removed.

### Title-bar and built-in page logo theme build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (title-bar and built-in page logo theme build) to a temporary folder, checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 30 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`, `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installer SHA-256 = `6025709de66c98dc75550d6d3c833cedfa48f341c7880d5fe43d225ae0f60ba0`; installed `resources\app.asar` SHA-256 = `71b217e164db6cb2595fda7f204e546b9a45a6c121118849253f67050af3d2b8` — identical to the built asar that passed the legacy 41-check E2E on the packaged build (including the title bar and built-in page logo checks), the Remember Me restart check (3 of 3, packaged), Welcome (4 of 4), Satine (9 of 9), Advanced Mode (21 of 21) and the New Tab overflow check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`, FileVersion `1.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`: DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command points at the installed uninstaller.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log` contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`, with no startup error; the window closed cleanly on request and no installed process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder (`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that. The standalone smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to the exe (`SatrineData`, `Downloads`, `tor-data`) exist, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe, a second launch handed its link to the first window, and the app closed with the registry restored and the temp folder removed.

### Vault breach-check caveat build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (vault breach-check caveat build) to a temporary folder,
checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 30 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`, `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installer SHA-256 = `5594e2b673d1…f200be`; installed `resources\app.asar` SHA-256 = `27724651db6fccbe7e83cbc1a0e73a6d92d035238457a9a3dc2fb430fe9db1f3` — identical to the built asar that passed the legacy 41-check E2E on the packaged build (including the new breach caveat assertion), the Remember Me restart check (3 of 3, packaged), Welcome (4 of 4), Satine (9 of 9), Advanced Mode (21 of 21) and the New Tab overflow check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`, FileVersion `1.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`: DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command points at the installed uninstaller.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log` contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`, with no startup error; the window closed cleanly on request and no installed process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder (`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that. The standalone smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to the exe (`SatrineData`, `Downloads`, `tor-data`) exist, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe, a second launch handed its link to the first window, and the app closed with the registry restored and the temp folder removed.

### Remember Me restart build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (Remember Me restart build) to a temporary folder,
checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 30 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`, `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installer SHA-256 = `47fc45c313fb…7b4b1a`; installed `resources\app.asar` SHA-256 = `48285d29e346d86c56bcd6f05f4db08902719b86da5494d3566060f52bbef1bf` — identical to the built asar that passed the Remember Me restart check (3 of 3, dev and packaged), the legacy 41-check E2E, Welcome (4 of 4), Satine (9 of 9), Advanced Mode (21 of 21) and the New Tab overflow check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`, FileVersion `1.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`: DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command points at the installed uninstaller.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log` contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`, with no startup error; the window closed cleanly on request and no installed process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder (`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that. The standalone smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to the exe, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe, a second launch handed its link to the first window, and the app closed with the registry restored and the temp folder removed.

### Welcome launch paths build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (Welcome launch paths build) to a temporary folder,
checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 22 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`,
  `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor
  (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installed `resources\app.asar` SHA-256 = `aaaf9ec1a855…94c7` — identical to the asar of the
  packaged build that passed the Welcome launch paths test (4 of 4), Satine (9 of 9), Advanced
  Mode (21 of 21) and the New Tab overflow check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the
  installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`:
  DisplayName `Satrine Browser`, DisplayVersion `1.0.0`.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log`
  contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`,
  with no Satine engine or startup error; the process tree closed on request and no Satrine process
  stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder
  removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder
(`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that. The standalone
smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to
the exe, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe,
a second launch handed its link to the first window, and the app closed with the registry restored
and the temp folder removed.

### New Tab fix build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` (New Tab fix build) to a temporary folder,
checks, launch, then silent uninstall (`INSTALL_CHECK_FAILS=0`, 21 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-<id>\app` (a fresh temporary folder each run) → exit code 0; installed `Satrine Browser.exe`,
  `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor
  (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installed `resources\app.asar` SHA-256 = `aaaf9ec1a855…94c7` — identical to the asar of the
  packaged build that passed the New Tab overflow check (29 of 29) and the asar content check.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the
  installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`:
  DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command
  `"<install dir>\Uninstall Satrine Browser.exe" /currentuser`.
- Launch of the installed app with a temporary data folder: process alive after 11 s, `satrine.log`
  contains `Starting Satrine Browser 1.0.0` and `Satine engine ready: 0 indexed page(s), 0 in queue.`,
  with no Satine engine or startup error; the process tree closed on request and no Satrine process
  stayed. (The engine creates `search\pages.json` and `search\state.json` lazily at the first crawl or
  setting change, so a clean first launch has no search files yet.)
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install folder
  removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder
(`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that. The standalone
smoke test was repeated on this build (`npm run test:standalone`, exit code 0): data folders next to
the exe, Tor connected on `127.0.0.1:19050`, the link opened in a tab, registration pointed at the exe,
a second launch handed its link to the first window, and the app closed with the registry restored
and the temp folder removed.

### Advanced Mode build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` to a temporary folder, checks, launch,
then silent uninstall (`INSTALL_CHECK_FAILS=0`, 23 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-0af4f542\app` → exit code 0; installed `Satrine Browser.exe`,
  `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor
  (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installed `resources\app.asar` SHA-256 = `b94ffde9403b…b5af0a` — identical to the asar of the
  packaged build that passed all 21 Advanced Mode end-to-end steps.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the
  installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`:
  DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command
  `"<install dir>\Uninstall Satrine Browser.exe" /currentuser`.
- Launch of the installed app with a temporary data folder: process alive after 9 s, `satrine.log`
  contains `Starting Satrine Browser 1.0.0`; the process tree closed on request and no Satrine
  process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install
  folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder
(`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that.

### Quick Shortcuts build installer check (previous build)

Silent install of the final `dist/Install Satrine.exe` to a temporary folder, checks, launch,
then silent uninstall (`INSTALL_CHECK_FAILS=0`, 23 checks, every one PASS):

- `/S /D=<temp>\satrine-ic-67d3ecaa\app` → exit code 0; installed `Satrine Browser.exe`,
  `Uninstall Satrine Browser.exe`, `resources\app.asar`, bundled Tor
  (`resources\vendor\tor\tor\tor.exe`) and VPN (`resources\vendor\vpn\usque.exe`) are all there.
- Installed `resources\app.asar` SHA-256 = `d277b818c82b…141e` — identical to the asar of the
  packaged build that passed the 10-step Quick Shortcuts end-to-end test.
- Version info: Product name `Satrine Browser`, ProductVersion `1.0.0.0`.
- Desktop and Start Menu shortcuts (`Satrine Browser.lnk`) were created and both target the
  installed exe.
- Uninstall entry `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\366049d3-243e-55d5-9e55-261339bf8862`:
  DisplayName `Satrine Browser`, DisplayVersion `1.0.0`, uninstall command
  `"<install dir>\Uninstall Satrine Browser.exe" /currentuser`.
- Launch of the installed app with a temporary data folder: process alive after 9 s, `satrine.log`
  contains `Starting Satrine Browser 1.0.0`; the process tree closed on request and no Satrine
  process stayed.
- Silent uninstall (`Uninstall Satrine Browser.exe /S /currentuser`) → exit code 0; install
  folder removed, both shortcuts removed, uninstall registry entry removed.

This check used a temporary folder and did not replace a copy installed in the default folder
(`%LOCALAPPDATA%\Programs\Satrine Browser`); run `dist/Install Satrine.exe` for that.

The standalone smoke test was repeated on this build (`npm run test:standalone`, exit code 0):
data folders next to the exe, Tor connected on `127.0.0.1:19050`, the link opened in a tab,
registration pointed at the exe, a second launch handed its link to the first window, and the app
closed with the registry restored and the temp folder removed.

## 5. Manual checks and known automation limits

These cannot be fully automated on this machine and must be checked by hand on a real desktop
when releasing:

- Windows Hello one-tap unlock (needs a PIN/biometric device).
- Live Windows speech recognition with a real microphone (the E2E run injects a fixed transcript).
- Real Cloudflare WARP connectivity (the E2E run checks the VPN status and settings UI, not a
  different public IP through WARP).
- Clicking through the pages of the Satrine Setup wizard in `Install Satrine.exe` (Next, Choose
  folder, Install, Finish). The installer check runs the real installer silently (`/S`), so the
  wizard pages themselves were not clicked.
- Clicking **Update Satrine** through the install step in the installed app: the E2E run clicks
  **Update Satrine** in the update bar with the signed stub installer. In a development run the
  download and security check pass and the install step is refused. In the packaged run the E2E
  run stops at the verified update with **Install update** in the bar and does not click it,
  because that closes the app and starts the real Satrine Setup wizard with the stub file (the
  automatic install path in `main.js` is covered by unit and source checks only). The wizard
  itself is the real `Install Satrine.exe`, tested silently in section 4. Automatic install is
  also not available in portable and single-file builds (Satrine shows a message instead).
- Visual review of every screen in light and dark themes at each text size. Spot checks were made
  with screenshots (Settings dialog with categories and the Updates panel in dark theme, first-run
  card, etc.); not every combination is photographed.
- Screen-reader checks with recorded speech: Narrator and NVDA were run as spot checks on this
  desktop (section 1q); Narrator's spoken audio was not recorded, and NVDA speech was captured
  only for part of the dialogs. Repeat them with a real screen-reader user and a listening pass
  before release.
- Long-running memory leak soak test (not performed; no leak was seen in the test runs, but this
  is not a soak measurement).
- Advanced Mode: Picture-in-Picture opens a real Chromium window that the test run does not
  inspect (the audio test checks that PiP is disabled for audio only); media in DRM-protected or
  canvas-based players is not detected; MultiView synchronized scrolling is best effort (checked
  on the local tall test pages); the floating media window bounds are checked with a 2 px
  tolerance because of Windows display scaling; real HTTPS certificate and public DNS results are
  not part of the local run (the Connection Inspector step checks the HTTP report, the DNS
  section and the error paths on the local server).

## 6. Not tested / known gaps

- The public update feed offers Satrine 1.1.0, the same version as this build, so the real feed
  was checked from Node with the embedded key (valid signature, version 1.1.0, installer address
  HTTP 200, size 139,531,200 and SHA-256 equal to the local installer). The "update available"
  prompt from the real public feed was not observed in the installed app, because that needs a
  newer published version; that path is covered by E2E step 39 with a signed loopback feed and a
  test key. An empty `SATRINE_UPDATE_FEED` now falls back to the public feed (`process.env.SATRINE_UPDATE_FEED || DEFAULT_UPDATE_FEED_URL`), so the `unconfigured` branch (no feed address at all) is kept in `main.js` for builds launched with an empty address, but it was not exercised in this build and has no automated test.
- The update bar and the automatic check were not tested against the public feed over a fresh
  install of 1.1.0 with network capture: the installer check launches the installed 1.1.0 app for
  11 s, which is enough for the 6 s automatic check to run, but the check script only asserts
  startup, version and clean close. The automatic-check interval (6 h) was not waited out; the
  restart-on-toggle path was checked in E2E step 39.
- Crash recovery: a real renderer kill was not part of the automated E2E script. It was tested by
  hand on the packaged build: `webContents.forcefullyCrashRenderer()` ended the UI renderer, the
  window reloaded in place within about 1.5 s, the open tabs were kept, and the activity log
gained an `app-recovered` entry (log line `UI renderer gone: crashed`). A GPU process crash or
  driver reset was not reproduced.
- Portable and single-file builds were not driven through a full update download; the install
  message they show is covered by unit assertions and code review.
- The signed update list has no expiry or rollback counter (anti-replay), so a feed could offer an
  older manifest whose version is still newer than the installed one; that limit is documented in
  `docs/PROJECT_AUDIT.md`.
- Accessibility conformance was not audited by a specialist (see README).
- Screen-reader checks (section 1q): Narrator's spoken audio was not recorded, and NVDA speech was captured from its debug log only for the Settings dialog and switch, the Bookmarks dialog and Help & Support; the other main dialogs were checked through the Windows UIA tree. Third-party web pages, popups opened by websites and native Windows dialogs were not checked with screen readers or axe-core.
- Satine search engine: crawling was tested against local HTTP test websites only, not against the
  live web (robots.txt, redirects, 404/503 retry, sitemap, PDF metadata, JS-only detection and
  duplicate handling are covered by the local server). Real-world sites with huge pages, unusual
  encodings, very large sitemaps or aggressive crawl-delay values are not part of the automated
  tests. Semantic/vector search, synonym lists, region filters, saved searches, AI answers, a
  hosted API and distributed crawling are not built (see `docs/SEARCH_ENGINE.md` section 12).
  The index is stored as JSON, so very large indexes (beyond about 50,000 pages) were not tested.
- The update feed was not served over real HTTPS in tests (a local loopback HTTP feed is used
  with a test key). The HTTPS requirement itself is covered by unit tests (`http://` feed and
  installer URLs rejected except loopback test feeds).
- Quick Shortcuts: the signed-in state is saved with the shortcut when the user confirms or
  when the cookie check succeeds; Satrine does not check cookies again when the dialog is closed
  or when the shortcut is used, so a user who signs out later still sees “Signed in to …” on the
  tile (the tile opens the provider page, which asks for a sign-in again).
- Quick Shortcuts: the provider sign-in pages are never opened against the real internet in the
  tests. The automatic sign-in cookie check is unit-tested and run against a profile without
  provider cookies (it returns `checkable: true, signedIn: false`); a real sign-in on Gmail,
  Outlook.com, Yahoo Mail, iCloud Mail or Proton Mail was not observed in an automated run, and
  the cookie names of those providers can change (then only **I have signed in** works). Bank
  sign-in is always confirmed by the user, so Satrine cannot verify that a bank sign-in really
  happened. The bank and email lists are starting points and do not contain every provider; use
  **Other** for a provider that is not listed, and check that the opened page is the real
  website of your bank.

## 1bb. Follow-up fixes for the three 1.6.6 known limits and release 1.6.7 (December 24, 2026)

- **Request:** "Fix the three items left as known limits from the 1.6.6 code review: mouse
  gestures not reaching page content, the make-portable PowerShell interpolation, and the
  update manifest text-size check after load. Add unit tests where possible and report what
  you changed and checked."
- **Fixes:**
  - Mouse gestures on web pages: `app/tab-preload.js` (section 5, top-level http(s) preload)
    listens for right-button `mousedown`/`mousemove`/`mouseup`/`contextmenu`/`blur` and sends
    `adv:gesture` (`start`/`end`/`cancel`, x, y) over IPC. `lib/adv-main.js` checks that the
    sender is a tab, that Advanced Mode is on and that `R2.activeUiConfig(S.ui)` has
    `gesturesEnabled` and at least one action, then forwards `adv-gesture` with the tab id to
    the browser UI. `app/advanced.js` moved the gesture logic into `onGestureStart(x, y)` /
    `onGestureEnd(x, y)`, used by the window mouse handlers and by the `adv-gesture` command.
    A drag of 70 px or more hides the page context menu for 700 ms; a plain right-click keeps
    it. Main pushes the on/off flag (`adv-gesture-mode`) on `dom-ready`, after a layout change
    (`emit('ui')`) and after a mode change (`applySettingValue` in `main.js`), so the preload
    neither sends gestures nor hides the menu while gestures are off. A gesture end older than
    30 s (tab changed mid-drag) is ignored. Known limit: a drag that starts inside a
    cross-origin iframe (no preload in subframes) keeps the iframe's menu and runs no action;
    written in `docs/ADVANCED_MODE.md` (gesture section and Known Limitations Summary).
  - Portable build PowerShell: `scripts/make-portable.mjs` now runs a fixed `-Command` text,
    `Add-Type -AssemblyName System.IO.Compression.FileSystem;
    [System.IO.Compression.ZipFile]::CreateFromDirectory($env:SATRINE_PORTABLE_SRC,
    $env:SATRINE_PORTABLE_ZIP, [System.IO.Compression.CompressionLevel]::Optimal, $true)`, with
    both paths in environment variables. The first version of this fix used
    `Compress-Archive -LiteralPath`; the first CI run showed that on the GitHub runner
    `powershell.exe` loaded the PowerShell 7 Archive module from `PSModulePath` and created an
    incomplete zip (189 bytes, no file entry) while exiting 0, so the fixed command now calls
    .NET `ZipFile.CreateFromDirectory` directly (the fourth argument keeps the same top-level
    folder that `Compress-Archive` made) and does not depend on any module folder. The helper
    is exported as `portableZipPowerShell`; the script runs `main()` only when it is started
    directly (`isMain`, Windows letter case ignored).
  - Update answer size limit: new `lib/limited-response.js` (`readLimitedResponse`) holds the
    bounded reader moved out of `main.js`: a `Content-Length` over the limit is refused before
    reading and the body cancelled, a streamed body is cancelled when the total passes the
    limit (then the reader is released), and a body without a stream is checked after its
    buffer is read. A too-large answer throws an error with code `TOO_LARGE`. `main.js`
    `readUpdateText(res, maxBytes, tooLargeMessage)` uses it for the feed manifest
    (`MAX_MANIFEST_BYTES`), the GitHub releases list (`UPDATE_RELEASES_MAX_BYTES`) and the
    signed manifest (`MAX_MANIFEST_BYTES`); no `.text()` remains on those answers. Bookmark
    icon reads use the same reader and the same `TOO_LARGE` check.
- **Unit tests:** three new tests in `test/unit.test.mjs` (161 total):
  `follow-up fixes: update answers are read with a byte limit before parsing` (real
  `Response`/`ReadableStream`: OK, over limit with code `TOO_LARGE`, declared size refused
  before reading with body cancelled, stream cancelled after 3 pulls of 31 chunks, buffer
  fallback, plus source checks that the three update reads use `readUpdateText` and no
  `.text()`); `follow-up fixes: portable zip fallback passes folder names to PowerShell as
  data, not code` (helper args/env, fixed command text, `isMain` guard, and on Windows a real
  PowerShell zip of a folder path with `$`, backticks, quotes, brackets, `&` and `;`, then
  .NET `ZipFile.ExtractToDirectory` with the helper's own environment and a check of the
  top-level folder, path and content); `follow-up fixes: mouse gestures reach web pages
  through the preload, main and the interface` (source wiring of all three layers, the
  `adv-gesture-mode` push, mode/layout gates and the 30 s stale-end check).
  `test/advanced.test.mjs` adds `'adv:gesture'` to its preload wiring check.
- **Advanced Mode e2e:** a new step, `Mouse gestures: a right-drag on web page content opens
  a new tab only when gestures are on`, turns gestures on (down = new tab), opens
  `page2?gesture=1`, sends a right-button drag with `webContents.sendInputEvent`
  (`mouseDown` at 220,220 to `mouseUp` at 224,340), and expects one new tab; turns gestures
  off, sends the same drag, and expects no new tab (the native page menu is closed with
  `Menu.closePopup`). `npm run test:advanced`: 23 of 23 steps (new step 3,482 ms).
- **Probes:** a temporary script on the dev app (same right-drag, `window.__cm` listener)
  showed gestures on: tabs 2 to 3 and `contextmenu` `defaultPrevented` true; gestures off:
  tabs 3 to 3 and `defaultPrevented` false. A real PowerShell zip/unzip probe and the unit
  test's real PowerShell run both passed with metacharacters in both paths.
- **Checks:** `npm run test:unit` 161 of 161 (one earlier run had the unrelated Firefox
  password fixture test fail once; it passed on the rerun and in later full runs);
  `npm run test:e2e` 47 of 47 on the dev app and 47 of 47 on the installed 1.6.7 copy;
  `npm run test:advanced` 23 of 23; `npm run test:update` (GitHub update e2e) all checks
  passed; `npm run test:installer` 38 of 38 (`INSTALL_CHECK_FAILS=0`);
  `node scripts/check-update.mjs` 29 PASS lines and "ALL LIVE UPDATE CHECKS FOR SATRINE 1.6.7
  PASSED"; build `(npm run dist && npm run portable && npm run standalone)` exit 0. Installed
  desktop copy: `resources/app.asar` SHA-256 `0cbd23c0…` equals `dist/win-unpacked`; exe
  FileVersion 1.6.7, ProductVersion 1.6.7.0; registry `DisplayVersion` 1.6.7. No Satrine,
  Tor or VPN process was left running.
- **Audit:** one audit pass scored spec 8, design 6, correctness 8, quality 6. Fixes from it:
  a real page-gesture step in `test/advanced-e2e.mjs`; `gestureModeEnabled()` now uses
  `R2.activeUiConfig(S.ui)`; the bounded reader sets error code `TOO_LARGE` and `main.js`
  checks it; `isMain` in `make-portable.mjs` ignores letter case on Windows; a stale gesture
  end older than 30 s is ignored; the cross-origin iframe limitation is documented. Left as
  is: the gesture flag is pushed from three places (page load, layout change, mode change),
  the forwarded tab id is not used in the interface, and the unit gesture test stays a
  wiring check because the e2e step now covers the behaviour.
- **Release:** version 1.6.7 in `package.json`, `package-lock.json`, `app/welcome.html`
  (`data-satrine-version` ×2) and `test/adblock.test.mjs`; docs updated (`CHANGELOG.md`,
  `README.md`, `docs/RELEASE_NOTES.md`, `docs/index.html`, `docs/SEARCH_ENGINE.md`,
  `docs/MOCK_RUN_README.txt`, `docs/ADVANCED_MODE.md`). `publish-update.mjs --file "dist/Install
  Satrine.exe" --version 1.6.7 --notes-file dist/notes-1.6.7.txt` signed the manifest and
  created release **v1.6.7** (id 496585450) with the installer and `update-manifest.json`,
  then committed the signed legacy manifest to `breakdown6509/satrine-updates@main`
  (verified signed, version 1.6.7). The portable zip, standalone exe and clean zip were
  uploaded afterwards; the release has five assets and each GitHub `sha256` digest equals the
  local file.

| File | Size (bytes) | SHA-256 |
| --- | ---: | --- |
| `dist/Install Satrine.exe` | 140,942,599 | `ff3c77df8b41897766a1225caf76714644010d68c864ce6cedb34334e275f574` |
| `dist/Satrine-Portable-1.6.7-win-x64.zip` | 184,144,708 | `37095ad8907d18e5568b9d0462beee042fee233c188a308a82c5f16c3a909db9` |
| `dist/Satrine-Standalone-1.6.7-win-x64.exe` | 123,447,360 | `99d9c0140aa7ddd7a67d8927e8aba663064b0532c16d6be9dfd75f4a8a7406f1` |
| `dist/Satrine-Browser-1.6.7.zip` | 140,935,373 | `35c6b457515f9a3057fa712834e315dcc65c1cac98eea73882b6ec096e96a9f0` |
| `dist/win-unpacked/resources/app.asar` | 63,578,986 | `0cbd23c0463e7097e5fcb5468de9d5048ec7bd6670372e1f5601f8a41bd95d16` |

- **GitHub Actions and Pages:** the first "Unit tests" run on the release commit failed two
  new tests: source checks in the bookmark icon and gesture tests read CRLF files from the
  Windows checkout without normalizing line ends (fixed in `test/unit.test.mjs`), and the
  PowerShell unzip check on the runner failed because `PSModulePath` pointed `powershell.exe`
  at the PowerShell 7 Archive module (`Expand-Archive` error, exit code 0) and
  `Compress-Archive` made a 189-byte zip without the file. The fallback command now uses .NET
  `ZipFile.CreateFromDirectory` and the test extracts with `ZipFile.ExtractToDirectory`;
  commit `fe60653` passed "Unit tests" run 51666008691 and "pages build and deployment" run
  51666006420 (the docs commit that records these runs follows). Live
  https://breakdown6509.github.io/satrine-browser/ shows "Download Satrine 1.6.7", "What's
  new in 1.6.7" and "Version 1.6.7" with 19 mentions of 1.6.7 and four v1.6.7 download links.
- **Not checked:** manual UI click-through and screenshots (the page-gesture step and the
  probe drive a real Electron window with synthetic input); page gestures on the installed
  1.6.7 copy (the gesture e2e step ran on the dev app; the installed copy ran the 47-check
  e2e suite); a right-drag that starts inside a cross-origin iframe (documented limit); the
  portable zip fallback inside a real portable build on this computer (the build used the
  normal zip tool; the fallback was run directly with PowerShell in the probe and unit
  test); code signing.

## 1cc. Follow-up items (1.7.0) — December 24, 2026

Built and checked on December 24, 2026 (release v1.7.0, release id 496653328).

### Checks run

| Check | Result |
| --- | --- |
| `npm run test:unit` | 166 / 166 pass (five new tests: custom search engine, update rollback protection/expiry/beta, beta prerelease + portable release files, crash-restore snapshots, 1.7 wiring) |
| `npm run test:update` | 26 / 26 pass (the mock signed manifest now carries `sequence`, `expiresAt` and `signatureV2`) |
| `npm run test:e2e` (dev app) | 47 / 47 pass (the search engine step now saves a custom search and checks the http refusal and the address bar placeholder) |
| `npm run test:advanced` | 23 / 23 steps pass |
| Crash-restore probe (dev app) | on a local test page with two fields and a tall body: typed text and scroll 1800 came back after `forcefullyCrashRenderer()` and Reload |
| `npm run test:packaged` (packaged `dist/win-unpacked`) | 7 / 7 checks pass (starts packaged, version 1.7.0, Stable channel, local page DOM runs) |
| `npm run test:installer` and installed e2e | **not run:** the installed Satrine Browser (1.6.7) was open on the user's desktop, and the installer check refuses to run while it is open. The user's app was not closed. |
| `node scripts/check-update.mjs` | all live update checks for 1.7.0 pass (installer, portable zip, standalone exe, clean zip: HEAD size and GitHub SHA-256 digest match the local `dist` files) |
| Live manifest check | `update-manifest.json` on the v1.7.0 release and on the legacy feed: version 1.7.0, `sequence` 1798149760, `expiresAt` 2027-12-24T22:02:40.724Z, `signature` and `signatureV2` present, signed `assets.portable` (184,152,928) and `assets.standalone` (123,461,796); `verifyUpdateManifest(..., { requireReplayProtection: true })` passes |

### What the 1.7.0 checks cover

- **Custom search:** `cleanCustomSearch` (https only, `%s` in path or query but not the host,
  name limit 30, address limit 500), encoded `%s` replacement, fallback to Satine when invalid,
  `resolveInput` with a custom engine; e2e saves a name and https address, checks the http
  refusal, the engine list entry and the address bar placeholder.
- **Rollback protection:** v1-only lists are still accepted by old code paths; with
  `requireReplayProtection` a missing or changed `signatureV2`, an expired `expiresAt` or a
  changed sequence is refused; `checkUpdateReplay` refuses an older sequence, an older offered
  version and an expired list, keeps separate highest versions for Stable and Beta, and treats a
  list that offers the installed version as "not an offer" (no guard change).
- **Beta channel:** `selectGithubUpdate` skips prereleases unless `allowPrerelease` is set;
  `updateChannel` setting default `stable`; publish tool `--prerelease`.
- **Portable/standalone files:** signed `assets.portable` / `assets.standalone` inside
  `signatureV2`; an http file is dropped; GitHub release list reads
  `Satrine-Portable-<version>-win-x64.zip` and `Satrine-Standalone-<version>-win-x64.exe`;
  `updateAsset()` picks the file for the running build; `update:openFolder`.
- **Gesture trail:** source checks for the SVG trail overlay and its removal; the existing
  Advanced Mode page-gesture e2e step still passes (23/23).
- **Crash restore:** snapshot limits and page matching; preload skips passwords and other input
  types; main keeps the snapshot per tab in memory, sets `pendingRestore` on
  `render-process-gone`, sends it back once on `dom-ready`, and clears it on navigation to a
  different page.
- **Packaged smoke test:** `test/packaged-smoke.mjs` launches the packaged exe with Playwright,
  checks `app.isPackaged`, version, Stable default channel and a local page; CI job
  `packaged` in `.github/workflows/test.yml`.

### Not checked or not done

- **Code signing:** not done; needs a certificate and the `WIN_CSC_LINK` /
  `WIN_CSC_KEY_PASSWORD` secrets. The `Signed installer` workflow was not run (no secrets).
- **Multiple windows:** not done.
- **Cross-origin iframe gestures:** still a documented limit.
- **Gesture trail appearance:** the trail is checked by source tests and the gesture step, not
  by a screenshot or a visual review.
- **CI:** the new `packaged` job result is recorded after the push.


### 1.7.0 build and release (December 24, 2026)

Build command: `(npm run dist && npm run portable && npm run standalone)` (exit 0). No code-signing
certificate was set; electron-builder reported "no code signing certificate configured, signing is
skipped" for the installer and the packaged exe.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `dist/Install Satrine.exe` | 140,949,318 | `997355420ae108eaf68c8f72e425f9573c8151bfd3e2ae8322acccf9ec066f83` |
| `dist/Satrine-Portable-1.7.0-win-x64.zip` | 184,152,928 | `74b9c129925a5d79a69300af3a18fb6005f6bd33e946a56728f56b25187e9ac6` |
| `dist/Satrine-Standalone-1.7.0-win-x64.exe` | 123,461,796 | `a3773632d7f358338b29dab495701c85796713d762aa21b12021afa96d546dcd` |
| `dist/Satrine-Browser-1.7.0.zip` | 140,942,463 | `3ae70d68acfb22b0b32d59d7a7987073a047b808a98a18089bbb7ad9e15f9432` |
| `dist/win-unpacked/resources/app.asar` | 63,611,910 | `648465ca90abb69dbe54dcd0177c78d67c787e905269152c53a27702363d9d64` |

- **Publish tool:** `node scripts/publish-update.mjs --file "dist/Install Satrine.exe" --version
  1.7.0 --notes-file dist/notes-1.7.0.txt --portable dist/Satrine-Portable-1.7.0-win-x64.zip
  --standalone dist/Satrine-Standalone-1.7.0-win-x64.exe`. It created the GitHub release v1.7.0,
  uploaded the installer, the portable zip, the standalone exe and the signed manifest (in that
  order, each file size checked), verified the uploaded manifest and the HEAD size of all three
  files, and committed the manifest to the legacy feed `breakdown6509/satrine-updates@main`.
- **Clean zip:** `python scripts/make-clean-zip.py` made `Satrine-Browser-1.7.0.zip` (two
  top-level files, README.txt with CRLF line ends, CRC test clean) and it was uploaded to the same
  release. The release now has five assets: `Install-Satrine-1.7.0.exe`,
  `Satrine-Portable-1.7.0-win-x64.zip`, `Satrine-Standalone-1.7.0-win-x64.exe`,
  `Satrine-Browser-1.7.0.zip` and `update-manifest.json`.
- **Packaged smoke test:** `npm run test:packaged` ran against this build's
  `dist/win-unpacked/Satrine Browser.exe`: 7 / 7 checks passed (window with address bar,
  `app.isPackaged`, version 1.7.0, app state version, default Stable channel, local page loads,
  page DOM runs).
- **Not run:** `npm run test:installer` and the installed-copy e2e run could not start: the
  installed 1.6.7 copy was open on the user's desktop (started from Explorer at 4:45 PM), and
  `test/installer-default-check.mjs` refuses to run while Satrine Browser is open. The app was
  not closed. So the in-place update of the installed desktop copy to 1.7.0 was not exercised on
  this computer; the live release files and digests it uses were checked with
  `scripts/check-update.mjs`.
- **Git commit and CI:** commit `6087186` ("Release 1.7.0: custom search, safer and portable
  updates, crash restore, beta channel") pushed to `main`. "Unit tests" run 51675650624 passed:
  job `unit` (159738447889) success and the new `packaged` job (159738448292) success on
  windows-latest (`npm run pack` then `npm run test:packaged`). "pages build and deployment" run
  51675648896 success. Live https://breakdown6509.github.io/satrine-browser/ shows "Download
  Satrine 1.7.0", "What's new in 1.7.0" and "Version 1.7.0" with 20 mentions of 1.7.0 and no
  1.6.7 text.
- **Not checked:** the portable e2e branch (`SATRINE_E2E_PORTABLE=1`) against the new portable
  zip, portable/standalone download through the real GitHub release in a running portable app, a
  visual check of the gesture trail, a real beta release publish, and the signed-build workflow
  (no secrets).
