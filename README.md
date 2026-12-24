# Satrine Browser

> **Designed for the Way You Browse.**
> **Meet Satrine. Your browser. Your way.**

Satrine is a desktop web browser for Windows 10/11 (64-bit), built with Electron. It has privacy
tools, its own search engine, a free AI helper and the usual browser features in one app. No
account is needed for Tor, the Free VPN or Satrine AI.

## Download

- **Project page:** https://breakdown6509.github.io/satrine-browser/
- **All downloads:** https://github.com/breakdown6509/satrine-browser/releases
- **Change log:** [CHANGELOG.md](CHANGELOG.md) · **Release notes:** [docs/RELEASE_NOTES.md](docs/RELEASE_NOTES.md)

Satrine 1.7.0 update: [Install-Satrine-1.7.0.exe](https://github.com/breakdown6509/satrine-browser/releases/download/v1.7.0/Install-Satrine-1.7.0.exe).
Installed copies (1.5.x and newer) find this update with Check for updates. Earlier files stay on
their release pages.

| File | What it is |
| --- | --- |
| [Install-Satrine-1.7.0.exe](https://github.com/breakdown6509/satrine-browser/releases/download/v1.7.0/Install-Satrine-1.7.0.exe) | Windows installer (current user, no admin rights) |
| [Satrine-Portable-1.7.0-win-x64.zip](https://github.com/breakdown6509/satrine-browser/releases/download/v1.7.0/Satrine-Portable-1.7.0-win-x64.zip) | Portable build: unzip and run `Satrine Browser.exe` |
| [Satrine-Standalone-1.7.0-win-x64.exe](https://github.com/breakdown6509/satrine-browser/releases/download/v1.7.0/Satrine-Standalone-1.7.0-win-x64.exe) | Single-file app, no install |
| [Satrine-Browser-1.7.0.zip](https://github.com/breakdown6509/satrine-browser/releases/download/v1.7.0/Satrine-Browser-1.7.0.zip) | Clean zip with `Install Satrine.exe` and `README.txt` |

- Use the **installer** or the **portable folder** for daily use. Both open in about 0.5 seconds
  (warm) or about 2 seconds on a cold start.
- The **standalone exe** unpacks itself on every launch. It needs about 11 to 13 seconds before the
  app starts.
- The 1.7.0 files above are not code-signed. Windows SmartScreen may warn you. Choose **More info
  → Run anyway** if you trust the file and got it from the links above. Satrine's build scripts
  can sign the installer: see [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
- Portable mode keeps data in `SatrineData` and downloads in `Downloads` next to the exe. Nothing
  goes to `%APPDATA%`.

## Start from source

```bash
npm install    # installs Electron and downloads + checks Tor and the Free VPN engine
npm start      # opens Satrine from source
npm test       # 166 unit tests + 47 end-to-end + 23 Advanced Mode + 10 Quick Shortcuts tests
npm run test:packaged  # packaged smoke test (needs npm run pack first)
npm run dist       # builds dist/Install Satrine.exe
npm run dist:signed    # same, with code signing (needs CSC_LINK and CSC_KEY_PASSWORD)
npm run verify:signature # checks the Authenticode signatures of the built files
npm run portable   # builds the portable folder and zip in dist/
npm run standalone # builds the single-file app in dist/
npm run test:google-signin # Google sign-in bar check on the real GitHub and Google pages
npm run test:phase1       # tab search, vertical tabs and restore-last-session check (22 checks, dev app)
npm run test:bookmark-overflow # bookmarks bar overflow and website icon check (47 checks, dev app)
npm run test:update       # GitHub releases update check with a local mock GitHub API (26 checks, dev app)
node scripts/check-update.mjs # live check of the published release, signed manifest and 1.5.x feed (no token)
```

`npm install` runs `scripts/setup.mjs`. It downloads the Tor Expert Bundle and the `usque` Free VPN
engine, checks both SHA-256 hashes and puts them in `vendor/tor/` and `vendor/vpn/`. If an engine is
missing at start, the app runs the same checked setup again.

## What Satrine has

- **Browsing:** tabs with pin, groups and colors; Side By Side (two tabs next to each other);
  `F11` full screen with `Esc` to return; private tabs; bookmarks bar and manager; history;
  downloads; find in page; zoom; PDF viewer; unpacked extensions; bookmark, history and password
  import from other browsers (a finished, successful bookmark import shows **Import Successful**
  with the counts; the dialog scrolls the result into view, and Advanced Mode keeps an inline
  Import Successful line in the bookmarks panel).
- **Privacy:** free **Tor shield** and free **Free VPN** (Cloudflare WARP), both for browser
  traffic only; full **ad blocking** (EasyList, EasyPrivacy and uBlock Origin lists) and tracker
  blocking; HTTPS-Only mode; fingerprint shielding; camera, microphone, location, notification,
  clipboard, MIDI and screen-capture requests are denied; clear browsing data by date; Remember
  Me cookie controls.
- **Search:** **Satine**, Satrine's own search engine with its own small index, bookmarks and
  history, is the default. DuckDuckGo, Google, Bing, Yahoo, Brave Search, Startpage and Ecosia can
  be picked in Settings. Important: the Satine page index is a local SQLite database
  (`index.sqlite`); an old `pages.json` index is imported once. A built-in synonym list widens
  searches (for example car → automobile), ranking boosts pages where your words are close
  together or in the title, and the Satine dashboard has an **Index health** panel.
- **Satrine AI:** a free side panel with no API key. It explains or summarizes the current page,
  has a local fallback, and **Simple Help** answers common questions offline.
- **Torrents:** a built-in downloader with legal sources. Torrents are blocked while the Tor
  shield is on.
- **Security:** **Password Vault** (Windows DPAPI encryption, master password, Windows Hello
  one-tap unlock, one-time codes, weak and reused password checks, import/export, Forgotten
  Password Assistant); **Satrine Safe Browsing** warnings; **Satrine Rescue**; local **Satrine
  Family Assist**; **Back up my Satrine** and **Restore my Satrine**; automatic updates from the
  Satrine Browser GitHub releases.
- **Look and feel:** 14 themes, custom accent color, background image, light and high contrast
  styles; **Easy, Standard and Advanced Modes**; text size, interface scaling and reduced motion;
  a Welcome page and first-time setup card.
- **Tab tools (1.6.0 and newer):** **Search Tabs…** (`Ctrl+Shift+K`) filters open tabs by name or
  address and switches to the picked one. **View → Vertical Tabs** (also a Settings switch) moves
  the tab strip to a 220 px side strip on the left. **Sleep tabs after 1 hour unused** (Settings →
  General, off by default) puts background tabs to sleep to free memory; they reload on click.
  When the last run closed with web tabs open, a bar at start offers **Restore last session** or
  **Start fresh**. A tab's right-click menu has **New Tor circuit for this site** when the Tor
  shield is connected: it asks Tor for a fresh circuit and reloads the site.
- **Bookmarks bar overflow:** when more bookmarks exist than fit in the bar, a **»** arrow appears
  at the right end, left of the manage button, like Chrome. Click it to open a menu of the
  bookmarks that are not shown; pick one to open it in the current tab, or Ctrl+click it to open
  a new tab. The arrow hides again when every bookmark fits, and the bar recalculates when the
  window changes size.
- **Bookmark website icons (1.6.3, improved in 1.6.4):** bookmarks show the website's own icon
  (favicon) instead of a colored letter when the site has one: in the bookmarks bar, the
  Bookmarks dialog, the » More bookmarks menu and the My Favorite Websites card on the homepage.
  Satrine fetches the icon from the bookmarked website itself (the page's icon link, then
  `/favicon.ico`) through the same Tor, Free VPN or direct route as the tabs, with no cookies and
  no third-party icon service; icons are cached in `bookmark-icons.json` for 30 days. A website
  without an icon, or an icon file that cannot be drawn, keeps the letter badge. Public websites
  cannot point the icon lookup at localhost or the local network.
- **Quick shortcuts:** the New Tab dashboard shows clock, weather, favorites, recent pages,
  downloads and shortcuts. **My Email** and **My Bank** show an **Add** button that opens a list of
  email provider or bank choices, and you can add your own shortcuts in **Settings → Appearance →
  Home dashboard → Edit shortcuts**.
- **Advanced Mode:** 15 extra tools in the **SATRINE Advanced Control Center** (site rules,
  tracker reports, vertical tabs, bookmark tags, cookie control, extension permissions,
  performance profiles, containers, display options, MultiView, session vault, quick commands,
  media controls, connection report and more). See [docs/ADVANCED_MODE.md](docs/ADVANCED_MODE.md).

## Important notes

- **Tor is not a VPN.** The Tor shield and the Free VPN only cover this browser, not other apps.
  If both are on, Tor has priority. Satrine is not a fork of Tor Browser and has only partial
  anti-fingerprinting protection. See [Security and limits](#security-and-limits).
- **Google sign-in:** Google can reject sign-in inside Satrine. On a Google OAuth page ("Continue
  with Google" for another site) a bar says Google sign-in does not work in this browser and
  offers **Open in Chrome** and **Open in Edge** buttons that open the page where sign-in began.
  Plain Google sign-in pages (Gmail, Google account login) show no bar and work as usual.
- **Satine's index is small.** If a search misses, pick another search engine in Settings.
- **Satrine AI and translation** use free third-party services. Those services can be busy or
  rate-limited, and your text goes to them.
- **The Password Vault lock** protects viewing inside Satrine. It is not a separate Windows
  account.
- **Windows only.** There is no Chrome Web Store; load unpacked extensions only.
- **Portable mode:** keep the `resources` folder next to the exe. It holds the Tor and Free VPN
  engines. Remove `portable.flag` (or the exe and its data folders) to undo portable mode.

## Security and limits

- Web pages run sandboxed with Node.js disabled. Web pages get no IPC API, and the browser UI has
  a strict Content-Security-Policy and cannot navigate.
- Camera, microphone, geolocation, notifications, MIDI and screen capture are denied. Tabs and
  history use letter badges, not page favicons. Bookmark icons are fetched directly from the
  bookmarked website itself (no cookies, no third-party icon service); only clean image files
  are accepted and shown.
- **Sign in to Google and YouTube:** other sites see desktop Chrome values. On
  `accounts.google.com` and `accounts.youtube.com` the page uses Electron's own user agent and
  native Chromium values, and ad blocking is off, because Google rejects a browser that claims to
  be Chrome while other signals disagree. Other sites keep the Chrome identity and ad blocking.
- Saved passwords and one-time code keys are stored with Windows DPAPI (`safeStorage`). If secure
  storage is not available, Satrine refuses to save passwords. The vault never syncs or goes
  through Tor or AI requests.
- Torrent peer traffic never goes through Tor or the Free VPN. Torrents are refused while the Tor
  shield is on, and the Torrents page warns that peers can see your IP address when Tor is off.
- These protections cover this browser only. Windows, other apps and your network are outside
  them. Full details are in [docs/PROJECT_AUDIT.md](docs/PROJECT_AUDIT.md) and
  [docs/TESTING.md](docs/TESTING.md).

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+T` / `Ctrl+Shift+N` | New tab / new private tab |
| `Ctrl+W` / `Ctrl+Shift+T` | Close tab / reopen the last closed tab |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous tab |
| `Ctrl+L` / `Ctrl+F` | Address bar / find in page |
| `Ctrl+R` / `Ctrl+Shift+R` | Reload / reload without cache |
| `Ctrl+H` / `Ctrl+J` / `Ctrl+Shift+O` | History / downloads / bookmarks |
| `Ctrl+Shift+D` / `Ctrl+Shift+K` | Open Torrents / search open tabs |
| `Alt+Left` / `Alt+Right` / `Alt+Home` | Back / forward / homepage |
| `Ctrl+Plus` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `F11` | Full screen (`Esc` returns to the normal window) |
| `Alt+A` / `Alt+S` | Satrine AI / Settings |
| `Ctrl+O` / `Ctrl+Q` | Open PDF file / quit |

Right-click a tab for pin, duplicate, group and color options. Right-click a page and choose
**Side By Side** to put two tabs next to each other.

## Data, build and test

- **Data folder:** `%APPDATA%\Satrine` (`settings.json`, `bookmarks.json`, `bookmark-icons.json`,
  history, passwords, logs, Tor and VPN data). Portable builds use `SatrineData` next to the exe.
- **Build output:** `dist/` (installer, portable folder and zip, standalone exe, `win-unpacked`,
  clean zip). Run `npm run pack` for only `dist/win-unpacked`, and `npm run icon` to rebuild the
  app icon. **Code signing:** `npm run dist:signed` signs the build with `CSC_LINK` and
  `CSC_KEY_PASSWORD` (or a local `.signing.env` file) and then checks the signatures. How to get a
  certificate and where to put it: [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).
- **Tests:** `npm test` runs 166 unit tests, 47 end-to-end checks, 23 Advanced Mode steps and 10
  Quick Shortcuts steps. `npm run test:satine` runs 9 steps of the Satine dashboard, crawl,
  index health panel, synonyms, search and restart. `npm run test:google-signin` runs 21 checks
  of the Google sign-in bar, `npm run test:phase1` runs 22 checks of tab search, vertical tabs and
  the restore bar, `npm run test:bookmark-overflow` runs 47 checks of the bookmarks bar arrow,
  menu and website icons (with the `/favicon.ico` fallback, a broken icon file, the letter
  fallback and cached icons after a restart), and `npm run test:update` runs 26 checks of the
  GitHub releases update check. `npm run pack` then `npm run test:packaged` launches the
  unpacked packaged app (`dist/win-unpacked/Satrine Browser.exe`) with Playwright and checks that
  it starts packaged, reports the version, defaults to the Stable update channel and opens a local page.
- **Updates:** Satrine 1.6.0 and newer read the public GitHub releases of
  `breakdown6509/satrine-browser`. Check for updates in Settings downloads and starts the
  installer at once when a newer release is uploaded. Install update always installs over the
  installed desktop copy (the Desktop version) in the same folder, with `/currentuser` and the
  installed folder passed to Satrine Setup. `npm run publish:update` uploads the
  installer and the signed `update-manifest.json` to the new release, and also commits the
  manifest to the public legacy feed `breakdown6509/satrine-updates`, which installed 1.5.x
  copies read.
  `npm run test:standalone` and `npm run test:installer` check the built files. Set
  `SATRINE_E2E_EXE` to a packaged exe to test a build. Full results and hashes are in
  [docs/TESTING.md](docs/TESTING.md). GitHub Actions runs `npm run test:unit` on every push
  (`.github/workflows/test.yml`).
- **Main files:** `main.js` (tabs, sessions, proxy, menus), `preload.js` and `app/tab-preload.js`
  (narrow bridges), `app/` (browser UI and built-in pages), `lib/` (pure logic), `test/`,
  `scripts/`, `docs/`.

## Troubleshooting

- **Tor does not connect:** open Settings → Privacy & Security, read the status, then use Retry.
  Check `%APPDATA%\Satrine\tor.log`. If the download failed, run `npm run setup` again.
- **Free VPN does not connect:** turn Tor off, read the status in Settings → Privacy & Security,
  and use Retry. Check `vpn.log`. Delete `vpn\config.json` to register again.
- **Torrents page says torrents are disabled:** the Tor shield is on. BitTorrent peers do not go
  through Tor or the Free VPN, so torrents are blocked to avoid an IP leak.
- **Satrine AI says all services are busy:** the free routes are rate-limited. Wait the shown
  seconds or use Simple Help.
- **A site fails under HTTPS-Only:** some old sites have no HTTPS. Turn HTTPS-Only off in Settings
  only if you trust the site.
- **A Google sign-in page shows the bar:** use **Open in Chrome** or **Open in Edge** to finish
  sign-in there, then continue in Satrine.
- **Welcome page did not open again:** open **Help → Welcome to Satrine** or turn on **Settings →
  Startup Behavior → Open Welcome Page**.

## More documents

- [docs/SEARCH_ENGINE.md](docs/SEARCH_ENGINE.md) — Satine search engine: crawler, index, ranking,
  dashboard and limits.
- [docs/ADVANCED_MODE.md](docs/ADVANCED_MODE.md) — Advanced Mode: all 15 features and limits.
- [docs/ADVANCED_DEVELOPMENT_TRACKER.md](docs/ADVANCED_DEVELOPMENT_TRACKER.md) — development
  tracker: status, files, tests and limits.
- [docs/PROJECT_AUDIT.md](docs/PROJECT_AUDIT.md) — project audit, gaps, build notes and limits.
- [docs/RELEASE_NOTES.md](docs/RELEASE_NOTES.md) — Satrine 1.7.0 release notes.
- [docs/TESTING.md](docs/TESTING.md) — test report, build hashes and manual-check list.

## License and credits

Satrine is MIT licensed ([LICENSE](LICENSE)). It uses Electron and Chromium, the Tor Expert Bundle,
Cloudflare WARP through the open-source `usque` engine, the Ghostery adblocker (MPL-2.0),
EasyList, EasyPrivacy and uBlock Origin filter lists (GPLv3 / CC BY-SA), and MIT-licensed theme
palettes (Nord, Dracula, Gruvbox, Catppuccin, Rosé Pine, Tokyo Night, Solarized). Full notes are in
`lib/adblocker-assets/LICENSES.md` and the release notes.
