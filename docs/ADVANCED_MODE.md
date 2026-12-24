# SATRINE Advanced Mode — Feature Guide

SATRINE Advanced Mode adds 15 tools to Satrine Browser 1.0.0. They are grouped in three releases
and share one interface: the **SATRINE Advanced Control Center**.

- Open it with the shield button on the toolbar, the **Control Center** button in the
  bottom-left corner of the New Tab homepage (shown in Advanced Mode only; it is removed in
  Standard and Easy Mode), the **Advanced** menu item, or the configurable shortcut **Open
  Advanced Control Center** (default `Ctrl+Shift+E`).
- The Control Center has ten categories: Privacy and Security, Tab and Workspace Management,
  Customization, Performance, Website Data, Network Diagnostics, Productivity, Media, Extensions
  and Session Management.
- It has a searchable feature directory, a customizable dashboard (favorite and hidden tools),
  quick actions, feature status indicators, recent activity and notifications. Every category,
  card and control works with the keyboard and has a tooltip or accessible label.
- The universal command palette opens with `Ctrl+Shift+P`.
- **Settings → Satrine Features** lists every feature Satrine provides with a short note, in
  five groups: browsing modes (3), browsing and everyday tools (15), Satrine Companion and
  ease-of-use tools (23), privacy and security (9) and the 15 Advanced Mode tools. Each Advanced
  tool has an **Open** button that works in Advanced Mode; in Standard or Easy Mode a warning
  says that Advanced Mode is off (it also shows in Quiet Browsing Mode). The settings search box
  finds features by word.

Easy Mode and Standard Mode are not changed. Advanced panels open only in Advanced Mode, and
leaving Advanced Mode closes an open panel and stops a live MultiView layout. Switching modes
never deletes settings, bookmarks, sessions, profiles or saved MultiView layouts; the advanced
settings stay in `advanced.json` in the Satrine user data folder and are used again when
Advanced Mode is turned on.

All advanced features work locally. SATRINE sends no browsing data to external services for
them, and the tracker list, permission history, session vault and reports stay on this computer.

---

## Release 1 — Core Advanced Features

### 01. SATRINE Site Control Center

Manage settings for each website from one searchable dashboard (`Advanced → Site Control Center`).

- Permission controls: camera, microphone, location, notifications, clipboard, MIDI, automatic
  downloads, other permissions, and screen sharing. Screen sharing always asks, also for Trusted
  sites.
- Presets: **Trusted**, **Standard**, **Restricted** and **Custom**. A Custom site has one choice
  (Allow, Ask, Block) for each permission.
- Site privacy: cookie-consent rule (Ask, Reject optional, Necessary only, Accept optional) and
  HTTPS-only mode. Site security: HTTPS-only, automatic download permission. Site accessibility
  and preferences: free-text notes per website.
- Permission history: the most recent permission decisions (allowed, blocked or asked, the source
  preset, and the host). The history is limited to 200 entries.
- Reset: reset one website to its defaults or remove its rule.
- Rules are enforced in the Electron permission handlers (`setPermissionRequestHandler` and
  `setPermissionCheckHandler`) each time a page asks for a permission. A change applies to the next
  request; the panel shows the effective result ("Now effective: Blocked/Allowed/Ask").

Limitations: Chromium stores no per-site permission grants that an Electron app can edit directly,
so SATRINE keeps its own per-site rules and applies them in the engine handlers. Screen sharing
keeps asking by design. Clipboard access depends on the permission names the installed Electron
version sends; unknown names fall under "Other".

### 02. SATRINE Tracker Intelligence

Shows and controls third-party requests for each website (`Advanced → Tracker Intelligence`).

- Known tracker detection with a built-in list of advertising, analytics, social and other
  tracking domains (for example Google Analytics, DoubleClick, Facebook, Criteo, Taboola, Adobe
  and Amazon ad systems). The list is built into the app; no list is downloaded.
- Third-party request identification: a request is third-party when its registrable site differs
  from the page site.
- Blocked and allowed request reporting per website, with the request address, category, reason
  and counts; a visual connection report shows every recorded request of the selected site.
- Per-site controls: pause protection for one website (temporarily turn protection off) and a
  per-site allowlist of trackers that this website may load.
- Global protection switch, custom blocklist and custom allowlist. Entries can be a domain
  (`ads.example.com`) or a domain with a path (`example.com/ads`). An allowlist entry wins over
  the blocklist and the built-in list.
- Privacy statistics: blocked, allowed, third-party and per-category totals. Clear statistics.

Limitations: this is a list-based blocker that uses Electron's `webRequest` API on the normal and
container sessions. It is not a full filter engine (EasyList syntax and cosmetic filtering are not
supported), so SATRINE does not claim that all trackers are blocked. Requests to loopback
addresses (`localhost`, `127.0.0.1`) are never cancelled; they are recorded as allowed with the
reason `loopback`. Requests inside private tabs are not recorded.

### 03. SATRINE Tab Command

Tab management panel and vertical tab sidebar (`Advanced → Tab Command`).

- Horizontal tabs (the normal tab strip) and vertical tabs: toggle the vertical sidebar with its
  own search box, collapse button, grouped sections and duplicate indicator.
- Tab groups: nested groups with collapsible headers in the sidebar, automatic grouping by
  website ("Group tabs by website"), and pinning.
- Tab search and filters: search by title or address, filter by website, and show only
  duplicates, hibernating or pinned tabs.
- Rename a tab and give it one of ten tab colors.
- Hibernation: a sleeping tab leaves memory (its page is unloaded), keeps its address, title and
  position in the tab strip, and shows a "Hibernating" marker. Open or wake it to reload the
  page. Pinned, private and audible tabs are never hibernated automatically.
- Duplicate detection: lists groups of open tabs with the same address (fragments ignored) and
  closes the extra copies after confirmation.
- Reopen closed tabs; save the current tab or group to the Session Vault.
- Move a tab up or down in the tab order; the tab strip and the sidebar support drag-and-drop.

Limitations: Satrine is a single-window browser, so **moving tabs between windows is not
available**; use tab groups, the vertical sidebar and Session Vault instead. Waking a hibernated
tab reloads the page from its address, so text typed into forms on that page is lost and history
navigation starts again from that page. Groups are one level deep in the sidebar.

### 04. SATRINE Bookmark Intelligence

Bookmark tools on top of the existing bookmark store (`Advanced → Bookmark Intelligence`).

- Metadata per bookmark: tags, a description, a custom icon letter and last-visited time.
- Search bookmarks by title, address, tags, folder and description; sort by title, date added,
  address, folder or last visit.
- Duplicate detection with one-click removal. Bulk edit: add or remove tags and move the selected
  bookmarks to a folder or delete them.
- Smart collections with configurable rules: folder, website domain, tag, words in the title,
  visited or not visited, added within the last N days, and not visited for N days. Collections
  update automatically from their rules.
- Page content search: fetch a page and search its text for a phrase (see the limitation below).
- Broken-link check: contacts each bookmark and marks HTTP errors, unreachable hosts and timeouts.
- Import and export: import HTML bookmark files (Netscape format) or pasted HTML; import and
  export a JSON backup with tags, descriptions, icons and collections. Bookmark backup now and
  restore the last backup. The export remains compatible with standard HTML bookmark files.

Limitations: page content search downloads the page with a plain request. It cannot see pages
behind a login, pages that need JavaScript to show their content, or pages blocked by the site;
it saves the found text snippet only in the panel, not on disk. The broken-link check sends a
HEAD request (GET if HEAD is refused) per bookmark and can take time for large collections; some
sites refuse non-browser requests and are reported as "could not be checked" rather than broken.
The backup is stored as `bookmarks-backup.json` in the Satrine user data folder; one backup is
kept.

### 05. SATRINE Cookie Control

Cookie-consent help and cookie data management (`Advanced → Cookie Control`).

- Cookie-consent banner detection in the active tab: the panel looks for typical banner buttons
  (Accept all, Reject all, Allow necessary only, Save preferences, Close) and shows what it found.
- Consent rules: global rule and per-website rules — Ask each time, Reject optional cookies
  automatically, Allow necessary cookies only automatically, Accept optional cookies
  automatically. The default is **Ask**: SATRINE never accepts optional cookies automatically
  unless you choose the Accept rule.
- Manual controls: Accept optional, Reject optional, click the detected button, or apply the
  detected banner again. The result message is built from what actually happened: the clicked
  button, whether the banner is gone, and which cookies appeared. SATRINE does not report a
  change that did not happen.
- Consent history: time, host, choice, clicked button, result and source (automatic or manual).
- Detected cookies for the active website, split into sign-in cookies (names such as `sid`,
  `session`, `token`, `auth`, `jwt`, `csrftoken`) and other cookies, with a consent dashboard of
  per-site choices.
- Selective clearing: clear optional (non-sign-in) cookies, clear all cookies for the site, or
  clear site data (cookies, cache, local storage and similar). Clear optional cookies keeps
  sign-in cookies unless you choose "all cookies".

Limitations: banner detection is heuristic and works on pages that show their consent banner in
the page DOM. Banners inside a cross-origin iframe or a shadow root, native dialogs, or sites that
load the banner only after a delay may not be found; SATRINE then reports that no banner was
found and makes no change. Automatic rejection runs when the page finishes loading and when the
tab reports the banner. Satrine cannot see or change cookies marked HttpOnly in page scripts; it
lists and clears them through Electron's session cookie API.

---

## Release 2 — Customization and Performance

### 06. SATRINE Extension Permissions

Installed extension list with permission details (`Advanced → Extension Permissions`).

- Lists every installed extension with its version, description and category.
- Shows the permissions and host access that the extension declares in its manifest, each with a
  risk level. Broad permissions (`<all_urls>`, `debugger`, `cookies`, `webRequest`, `proxy`,
  `nativeMessaging`, management and history permissions) get a visible warning.
- Enable and disable an extension (it is unloaded from or loaded into the session and reported
  if Electron refuses), reload it, assign a category (privacy, productivity, developer, other)
  and remove it after confirmation.
- Extension error reporting: an extension that fails to load is listed with its error.

Limitations: Electron's extension API does not support per-extension site access lists,
temporary runtime host permissions, extension update status, or per-extension resource metrics,
and it runs a single browser profile. SATRINE therefore cannot offer those controls; it shows
the real manifest permissions instead. Extensions are unpacked local extensions; there is no
add-on store update check. Enabling or disabling applies to the current session immediately where
Electron allows it and is kept for the next start.

### 07. SATRINE Interface Architect

A visual interface builder with live preview (`Advanced → Interface Architect`).

- Toolbar customization: show or hide toolbar buttons and change their order (up/down or
  drag-and-drop). Essential navigation and recovery controls (back, forward, reload, address bar,
  new tab, menu) cannot be hidden or removed.
- Sidebar and panel options: sidebar on/off and width, bookmarks bar, MultiView bar, vertical tab
  sidebar, tab context-menu items.
- Interface spacing: Normal, Compact or Comfortable.
- Custom theme preset and custom accent color, applied to the whole window immediately. The
  existing 14 themes stay available in Settings.
- Keyboard shortcuts: pick an action and record a new key combination (Esc cancels). Reserved
  combinations (such as Ctrl+T, Ctrl+W, Alt+F4) and combinations already used by another action
  are rejected with a message.
- Mouse gestures: optional (off by default). In Advanced Mode, with gestures on, hold the
  right mouse button on a page (or in the browser window), drag left, right, up, down,
  down-right or down-left and release; each direction has an action (back, forward, reload,
  new tab, close tab, duplicate tab, scroll top, scroll bottom, etc.). A plain right-click keeps
  the page menu. Gestures work on the top-level page; a drag that starts inside a cross-origin
  iframe (embedded video, map) keeps the iframe's menu and runs no action. Gestures stay off
  when the layout has them off.
- Custom layouts: save the current configuration as a named layout, switch between saved
  layouts, delete a layout, undo the last change, and restore the defaults. Layouts are limited
  to ten, including the default layout.
- Configuration import and export: text and file export/import in a versioned JSON format.

Limitations: the toolbar layout covers the existing Satrine toolbar buttons; Interface Architect
does not add new toolbar buttons. Context-menu customization is limited to hiding tab menu items.
Interface changes apply to Satrine windows only.

### 08. SATRINE Performance Profiles

Profiles: **Low Resource**, **Balanced** and **Maximum Performance**
(`Advanced → Performance Profiles`).

- CPU and memory monitoring: memory use (working set) and CPU use are read from Electron's
  process metrics every sampling interval (10 seconds by default) and are also available with
  "Sample now". The default warning levels are 2048 MB of memory and 80% CPU.
- Per-tab resource reporting: each open tab is matched to its renderer process and shown with
  its memory in MB.
- Performance history: the latest samples (total MB, CPU percent, tabs, time) are kept in the
  state file; clear the history when you want.
- Memory and CPU warning levels, idle minutes and automatic hibernation are adjustable.
  Profiles set these values: Low Resource samples every 30 seconds and turns on automatic
  hibernation of tabs idle for 5 minutes; Balanced samples every 10 seconds with a 30 minute
  idle limit and automatic hibernation off; Maximum Performance keeps automatic hibernation off
  and samples every 10 seconds.
- Resource warnings and safe recommendations are generated from the latest real sample (for
  example a tab using a lot of memory, or memory above your warning level). No improvement is
  claimed or shown without a measurement.
- Background tab management: hibernate idle background tabs from the panel. The panel lists the
  candidate tabs first and waits for confirmation; automatic hibernation follows the same rule
  and never touches the active, pinned, private, hibernating or audible tabs. It runs only while
  the profile has automatic hibernation enabled.

Limitations: CPU percentages are Chromium process metrics and can be above 100 on multi-core
computers; memory is the working set, not private bytes. GPU and utility processes are grouped
as "other". Electron exposes no per-extension resource usage, so extension resource reporting is
not available. The metrics are point-in-time values and depend on what the pages are doing.

### 09. SATRINE Smart Containers

Genuine browsing isolation with separate Electron session partitions (`Advanced → Smart Containers`).

- Presets: Personal, Business, Work, Research, Shopping, Testing and Temporary. Each container
  has a name, a color, a permission preset (Trusted, Standard or Restricted) and optional
  domain rules.
- Separate cookies, website storage and login sessions: every container uses its own session
  partition (`persist:satrine-container-<id>` for normal containers, `satrine-container-<id>` in
  memory for Temporary containers, which are cleared at exit). Cookies and logins from one
  container cannot be seen by another. Two containers can be signed in to the same website with
  different accounts at the same time.
- Open a container on the active tab, or open a new tab in a container. Each tab shows its
  container.
- Domain rules: when a normal tab opens a website that matches a container's domain rule, the tab
  is moved into that container's session and reloaded there.
- Container-specific bookmarks: bookmark metadata can note the container.
- Clear data for one container (cookies, storage and cache) and delete a container; deleting
  clears its data.
- Temporary containers can be removed with all their data; in-memory containers leave nothing on
  disk.

Limitations: Satrine runs one browser profile; containers isolate website data and logins, but
they share the app's settings, bookmarks, extensions and download folder. A domain belongs to one
container's rule. A container with the Restricted preset blocks all page permissions in that
container and a container with the Trusted preset allows them (screen sharing still asks); a
container with the Standard preset uses the website's own rules in Site Control Center. Private
tabs always deny page permissions. Signing in to the same site in two containers needs two tabs,
one in each container.

### 10. SATRINE Universal Display

Display and readability controls for every website (`Advanced → Universal Display`).

- Global mode: Dark, Light or Off (original appearance). Per-website rules override the global
  mode; an exclusion list keeps chosen websites untouched.
- Presets: Standard, Comfortable, High Contrast, Night Reading and Custom.
- Controls: custom font (system or named font family), font size, page zoom, letter spacing,
  line spacing, high contrast, reading layout (column width and background), text and background
  color adjustments, and a per-website restore.
- Immediate controls: "Turn off everywhere" (all display changes off), "Restore original
  appearance" (reset rules), and a per-site reset.
- The rules are applied by a small style layer in each tab; it is removed at once when the rule
  is off or the site is excluded.

Limitations: dark mode is a best-effort CSS filter/inversion layer, not a native renderer dark
mode, so some pages with dark images, canvas content, shadow DOM or strict styles can look
imperfect or keep light areas. Built-in pages, PDF files, the media floating window and browser
error pages are not changed. Saved rules are sent at once to open tabs and to tabs loaded later;
a page that replaces its own styles after loading can override fonts it sets inline.

---

## Release 3 — Professional Power Tools

### 11. SATRINE MultiView

Several pages side by side in one window (`Advanced → MultiView`, or the MultiView bar).

- Layouts: two pages vertical (side by side), two pages horizontal (top and bottom), three pages
  (one top row and two below) and four pages (grid). Panes are native views that cover the
  content area; open the MultiView tool or a modal to pause them and return to normal browsing,
  then the panes come back.
- Adjustable sizes: split presets (30/70, 40/60, 50/50, 60/40, 70/30 for the first split;
  35/65, 50/50, 65/35 for the second split) and the MultiView bar −/+ buttons (5% steps) keep
  the split ratios between 15% and 85%.
- Page assignment: choose a tab for each pane from its menu, open a pane's tab as a normal tab,
  or drag a tab from the vertical tab sidebar onto a pane to show it there.
- Independent scrolling in each pane. Optional synchronized scrolling sends the scroll position
  as a percentage to the other panes.
- Panel swapping: drag a pane's numbered chip onto another pane's chip, or choose in one pane a
  tab that is already shown in another pane; the two panes swap. Focus a pane to make it the
  active tab for the toolbar and address bar.
- Save layouts (name, layout type, split ratios and the pages in each pane), restore or delete
  them. Saved layouts also appear in the Session Vault as workspaces ("Save current window" also
  records a MultiView layout when MultiView is active).
- Resource use: panes share the tabs' own web contents; only the tabs you place in panes are
  loaded, and hidden panes (when a modal is open) are detached from the layout and resized to
  zero instead of loading extra pages.

Limitations: a pane shows a tab that exists in the normal tab strip; MultiView does not create
extra hidden tabs. Pane contents are native child views, so Satrine modals and menus hide the
panes while they are open. Synchronized scrolling is a best-effort relay (a page that does not
scroll stays in place). Dragging tabs from the sidebar into panes needs the vertical tab sidebar.
The configurable shortcut opens MultiView ("Open MultiView" in Interface Architect); the
MultiView bar and panel handle layout and pane changes.

### 12. SATRINE Session Vault

Save, organize and restore browsing sessions (`Advanced → Session Vault`).

- Save the current window: all tabs with names, colors, groups, container and the active tab.
  Add a name and a description (optional).
- Folders: create folders, move a session into a folder, delete a folder.
- Search saved sessions by name, description and website.
- Restore a whole session, restore only selected tabs (tick them in the session), restore one
  closed window, or reopen recently closed tabs. Closed tabs and closed windows are recorded from
  the live window.
- Export and import: text and file JSON export/import of the vault (sessions and folders), with a
  warning that exported files contain addresses and browsing information. Exports never include
  passwords, authentication cookies, form data or tokens; only addresses, titles, tab names,
  colors, groups, containers and descriptions leave the browser.
- Automatic local backups: the vault writes a local backup (Satrine user data folder) when
  sessions are saved, before a delete, before an import, before a restore, on request, and once
  a day while sessions exist. The newest six backups are kept; restore any of them from the
  panel.
- Creation dates and update dates are shown for every session.

Limitations: a restored tab loads its page again from the address; back/forward history, scroll
position and form entries are not saved. Satrine is a single-window browser, so a session holds
one window. Private tabs are not included in saved sessions or exports. Backups are local files in
the user data folder and are protected only by your Windows account.

### 13. SATRINE Quick Commands

Universal command palette (`Ctrl+Shift+P`, or `Advanced → Quick Commands`).

- Search in one place: browser settings, open tabs, bookmarks, history, downloads, saved sessions
  and folders, containers, workspaces (saved windows and MultiView layouts), extensions,
  advanced tools and browser commands.
- Fuzzy search; press Up or Down to move, Enter to run, Esc to close.
- Aliases: give a command a short alias and run it from the palette by typing the alias.
- Custom commands: build a command sequence from steps (open a tool, open a page, etc.), name it
  and run it from the palette.
- With an empty search box the palette lists the available commands with your recent commands
  ranked first; the recent list updates as you use commands.
- Command shortcuts: every palette action can have its own shortcut in Interface Architect
  (including "Open Quick Commands").
- Destructive commands (close tabs, clear data, delete sessions or containers, restore a backup,
  etc.) ask for confirmation in the palette before they run.

Limitations: the palette lists commands that exist in Satrine; it does not run shell commands,
web searches typed as text, or arbitrary scripts. Custom commands are sequences of built-in
palette actions. The default shortcut is `Ctrl+Shift+P`; if you change it, the new combination is
used.

### 14. SATRINE Media Studio

One place to see and control playing media (`Advanced → Media Studio`).

- Active media session manager: lists audio and video elements on open pages with the title,
  site, tab, play state, time, duration, volume and playback rate.
- Controls: play/pause, seek back or forward 15 seconds, seek by position, playback speed (0.5×
  to 3×), mute and volume. Controls go to the real media element on the page, so a site's own
  limits still apply.
- Picture-in-Picture on the original page (where the site and browser allow it), and "Go to tab"
  to return to the original video tab (also from the floating window).
- Floating media remote: a small always-on-top window with play/pause, seek, speed, mute, volume,
  Picture-in-Picture and "Go to tab". The window is resizable and draggable, and remembers its
  size and position. You can turn always-on-top off and turn remembering off.
- Media keyboard shortcuts: `Ctrl+Alt+Space` play/pause, `Ctrl+Alt+Left` and `Ctrl+Alt+Right`
  seek 15 seconds, `Ctrl+Alt+M` mute. They work while the browser window has focus.
- Automatic picture-in-picture preference: when enabled, a new video that starts playing goes to
  Picture-in-Picture automatically where the site allows it.
- Media session information: title, artist/album when the page provides them.

Limitations: Chromium owns the Picture-in-Picture window, its position and its style; Satrine
cannot move or brand that window, and the floating remote is a separate Satrine window that
controls the same media element. Picture-in-Picture needs a page video element and site
permission; some sites and DRM-protected players block it or block programmatic speed and seek
changes. Subtitles: text tracks that the page exposes can be switched on and off from the panel;
subtitle styling and subtitles burned into the video cannot be changed. Media inside closed
shadow roots, canvas players or cross-origin frames without the media session API cannot be
detected. The media keyboard shortcuts work while the Satrine window has focus; when the browser
is in the background, use the floating remote.

### 15. SATRINE Connection Inspector

Connection and request details for a website (`Advanced → Connection Inspector`).

- Website connection report for the active tab: address, site, HTTPS on/off, and the certificate
  information (subject, issuer, validity dates, days left, SHA-256 fingerprint) read from a
  direct TLS connection to port 443.
- Distinguishes "valid HTTPS connection" from "website trustworthiness": a valid certificate
  only proves the connection to that server is encrypted and the certificate is valid; it says
  nothing about whether the site is honest or safe.
- Requests: the requests observed for the tab (method, status, type, host and path, time,
  blocked, tracker, third-party, redirect, error), failed request identification, third-party
  connections, timing and totals.
- Redirect identification: redirects recorded for the tab, with the from/to addresses and HTTP
  status.
- Connection errors and TLS/DNS findings: valid, expired or not-yet-valid certificate, plain
  HTTP, DNS results (IPv4 and IPv6 addresses) and resolution errors.
- Diagnostic report export: **Export JSON** and **Export text report**.
- **Run connection report** reads the TLS certificate and DNS results and lists the requests
  recorded for the tab since it opened the page. Reload the tab first to collect its requests,
  redirects and errors from the start.

Limitations: the request list comes from Electron's `webRequest` events for the tab while the
inspector is capturing (bounded to the most recent entries); WebSocket, WebRTC and requests made
before capture started are not included. TLS and DNS checks are made **directly from this
computer and not through the active Tor or VPN route**, so the certificate and addresses shown
describe the direct connection; the note is printed in every report. The TLS probe checks the
leaf certificate chain validation of the operating system against the host name; it does not
show the full chain or Certificate Transparency details. A website behind a proxy, Tor or a VPN
can present a different certificate or address than the report shows.

---

## Unified Control Center

- All 15 tools open from the Control Center cards, the category list, the search box, the
  Advanced menu, the command palette or the **Control Center** button in the bottom-left corner
  of the New Tab homepage (Advanced Mode only; removed in Standard and Easy Mode). Every card
  opens the real tool panel.
- Tool tabs: the Control Center and every tool panel show all 15 tools at once in a wrapping
  grid of tabs (six columns on the wide Control Center, five on a tool panel, four in the
  narrowest window; never a sideways scroll). Each tab shows its number and name, and its
  tooltip gives the same explanation as the panel header, so every tool says what it does
  before you open it. A help line under the tabs shows the same explanation for the tab under
  the mouse or with keyboard focus. The tab strip, help line and header explanation have their
  own dark-on-light colors in the Light theme.
- Dashboard: mark tools as favorites to pin them at the top and hide tools you do not use.
- Status indicators show the current state of each tool from real state (for example tracker
  protection on/off, active containers, saved sessions, dark mode on/off).
- Recent activity lists the last advanced actions and notifications (consent results, container
  routing, hijacked downloads, popup blocking, permission decisions).
- Keyboard: Tab moves through all controls, Enter or Space activates buttons, arrow keys work in
  the palette, Esc closes the open panel, and focus returns to the previous element.
- Responsive layout: panels adapt to the window width, and toolbars wrap when the window is
  narrow.

## Data and Security

- Advanced state is stored in `advanced.json` in the user data folder with atomic writes (a
  temporary file is renamed over the old file). The file holds site rules, tracker statistics,
  bookmark metadata, consent history, extension categories, interface layouts, performance
  preferences, containers, display rules, MultiView layouts, sessions, command settings, media
  preferences and connection capture settings.
- Every advanced IPC call is checked to come from the main Satrine window. All inputs are
  validated and cleaned before saving (length limits, allowed values, HTML escaping before
  display).
- Session exports and interface exports contain no passwords, cookies or tokens. No credentials
  or API keys are stored in the source.
- The floating media window uses a sandboxed preload with a two-function bridge and a strict
  Content Security Policy.

## Known Limitations Summary

| Area | Limitation and safe alternative |
| --- | --- |
| Permissions | Electron has no editable per-site permission store; Satrine keeps its own rules and applies them in the engine handlers. |
| Trackers | List-based blocking, not a full filter engine; loopback requests are never cancelled; private tabs are not recorded. |
| Tabs | Single window: no moving tabs between windows; use groups, sidebar and Session Vault. Hibernation reloads the page on wake. |
| Bookmarks | Page content search cannot see logged-in or script-rendered pages; link check may be refused by some servers. |
| Cookies | Banner detection is heuristic (DOM banners only); automatic actions report only what really happened. |
| Extensions | Electron does not support per-extension site access, temporary permissions, update status or resource metrics. |
| Interface | Toolbar changes cover existing buttons; tab context menu items can be hidden or shown. |
| Performance | No per-extension metrics; CPU and memory are point-in-time process metrics. |
| Containers | One app profile; containers isolate website data and logins, not settings or bookmarks. |
| Display | Dark mode is a CSS filter layer (best effort); built-in pages, PDFs and error pages are excluded. |
| MultiView | Panes reuse existing tabs; native panes hide while a modal is open; sync scroll is a best-effort relay. |
| Sessions | Tabs reload from their address; history, scroll position and form data are not saved; private tabs are excluded. |
| Quick Commands | Built-in actions and sequences of them only; no shell commands or scripts. |
| Media | Picture-in-Picture window is owned by Chromium; DRM and page restrictions apply; shortcuts need window focus. |
| Connection Inspector | TLS/DNS probes are direct (not through Tor or VPN); WebSocket/WebRTC traffic is not listed. |
| Crash restore | Scroll position and typed form text (never passwords) come back once after a stopped page process and a reload; the snapshot stays in memory for that tab only. |
| Mouse gestures | Top-level page only: a right-drag that starts inside a cross-origin iframe keeps the iframe's menu and runs no action; gestures are off in Easy and Standard Mode and when the layout has them off. A blue trail shows the drag while the button is held. |

## Build and Test References

- Automated tests: `npm run test:advanced` (end-to-end, 23 steps, real Electron app; also runs
  against the packaged app with `SATRINE_E2E_EXE`) and `npm run test:unit` (unit and source
  checks, includes the 28 tests in `test/advanced.test.mjs`). Results are in `docs/TESTING.md`.
- Release builds: `releases/release-1/`, `releases/release-2/`, `releases/release-3/`.
- Final build: `dist/Install Satrine.exe`, `dist/Satrine-Portable-1.0.0-win-x64.zip`,
  `dist/Satrine-Standalone-1.0.0-win-x64.exe`.
- Development tracker: `docs/ADVANCED_DEVELOPMENT_TRACKER.md`.
