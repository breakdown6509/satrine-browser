Satrine Browser 1.7.0 - Mock Release
====================================

Thank you for trying this mock release of Satrine Browser.
"Designed for the Way You Browse."

What is in this zip
-------------------
- Install Satrine.exe  - the Satrine Browser installer for Windows (64-bit)
- README.txt           - this file

How to install
--------------
1. Open "Install Satrine.exe".
2. If Windows shows "Windows protected your PC", choose "More info", then
   "Run anyway". The installer is not code-signed yet.
3. Follow the Satrine Setup steps. Keep the default folder or choose a new
   empty folder.
4. When setup finishes, open Satrine Browser from the Desktop or the Start
   Menu. The first start can take a few seconds while the Tor connection
   starts.

What the installer does
-----------------------
- Installs Satrine for your Windows user only. It does not need
  administrator rights.
- Installs to %LOCALAPPDATA%\Programs\Satrine Browser by default and lets
  you change the folder.
- Adds a Desktop shortcut and a Start Menu shortcut named "Satrine Browser".
- Includes the Tor and Free VPN engines, so Satrine does not download them
  on first run.
- Adds an uninstaller to Windows Settings > Apps.

System needed
-------------
- Windows 10 or Windows 11, 64-bit.
- About 400 MB of free disk space.
- An internet connection for websites, Tor and the Free VPN.

How to uninstall
----------------
Open Windows Settings > Apps > Installed apps, find "Satrine Browser", and
choose Uninstall. The uninstaller removes the install folder, so keep the
default folder or use a new empty folder when you install. Your bookmarks,
history and settings in %APPDATA%\Satrine stay on the computer.

Notes
-----
- Satrine 1.7.0 checks the public GitHub releases when it starts and every 6
  hours. When a newer version is ready, a bar at the top of the window shows
  the Update Satrine button. Settings > Updates > Check for updates downloads,
  checks and starts the installer at once. Every update installs over the
  installed desktop copy (the Desktop version) in the same folder and keeps
  your data.
- New in 1.7.0: a custom search engine (Settings > Search engine: your own
  https address with %s), safer updates (signed publish sequence and expiry,
  older lists refused), updates for portable and standalone builds with an
  Open updates folder button, a blue trail while you draw a mouse gesture,
  crash restore of scroll position and typed form text (never passwords), a
  Stable/Beta update channel, and a packaged build smoke test in CI.
- Follow-up fixes in 1.6.7: mouse gestures now work on web page content in
  Advanced Mode (hold the right mouse button on a page, drag in a direction,
  then release). A plain right-click still opens the page menu. The portable
  build zip fallback passes folder names to PowerShell as data, so $,
  backticks, quotes, brackets and & in the project path no longer break it.
  Update information from the feed and GitHub is read with a byte limit before
  the text is parsed.
- Code review fixes in 1.6.6: Safe Browsing no longer warns on official brand
  sites with country endings (google.co.uk, amazon.de, paypal.me), e-mail
  addresses in links, or news titles that start with a brand name, while real
  copies (paypal.xyz, paypa1.com, paypal.github.io, paypal.s3.amazonaws.com)
  still get the danger warning. A Satine query with only an exclusion now runs,
  and the dashboard keeps typed limits while it refreshes. Tabs in Side By Side
  or MultiView are never put to sleep or hibernated. Changing a container
  between saved and temporary asks first, clears the old session and keeps one
  normal tab open. Import source checkboxes disable during an import, failed
  vault saves roll back in memory, and an update download stops after 60
  seconds without data.
- Bookmark website icons: bookmarks show the website's own icon (favicon) instead
  of a letter when the site has one, in the bookmarks bar, the Bookmarks dialog,
  the » More bookmarks menu and the My Favorite Websites card on the homepage.
  Satrine asks the bookmarked website itself for its icon (no cookies, no
  third-party icon service), through the same Tor, Free VPN or direct route as
  the tabs. A website without an icon, or a damaged icon file, keeps its letter
  badge. Public websites cannot send the icon lookup to localhost or the local
  network.
- Import bookmarks: when an import from other browsers or a file finishes and
  worked, Satrine shows "Import Successful" with the counts in the Import
  bookmarks dialog, the Welcome page and Advanced Mode. It is never shown
  before an import finishes or when an import fails or is canceled.
- Bookmarks bar overflow: when bookmarks do not fit in the bar, a » arrow
  appears before the manage button, like Chrome. Click it for a menu of the
  bookmarks that are not shown; pick one to open it in the current tab, or
  Ctrl+click it to open a new tab.
- Satine search keeps its page index in a SQLite database (index.sqlite). An
  old pages.json index is imported once, and a backup copy index.sqlite.bak
  protects the index. Search uses 32 built-in synonym groups and word forms
  (for example buying → purchase), ranks pages higher when your words are
  close together or in the title and headings, and explains these signals.
  The Satine dashboard has a new Index health panel with 12 real checks.
- Tab tools: Ctrl+Shift+K opens tab search. View > Vertical Tabs puts the tab
  strip on the left. Settings > General has "Sleep tabs after 1 hour unused".
  A bar at start offers Restore last session after a run with web tabs open.
  The tab menu has New Tor circuit for this site when the Tor shield is on.
- Right-click a page and choose Side By Side to show two tabs next to each
  other in equal halves. Put "<tab>" on the Right picks another open tab,
  Open a New Tab on the Right opens an empty right half, and Stop Side By
  Side returns to one page. In full screen mode, press Esc to return the
  window to its standard size.
- Settings > About Satrine has Back up my Satrine and Restore my Satrine.
  Back up my Satrine saves one file with your bookmarks and favorite
  websites, history, notes, reminders and settings. Saved passwords are
  never in this file. The unlocked Password Vault has its own backup with a
  backup password (.vault file).
- Satrine has a free ad blocker (Settings > Privacy & Security > Block ads on
  websites, on by default), built-in Tor shield, free Cloudflare WARP VPN,
  Password Vault, Satrine AI, and 14 themes. Settings > Appearance has
  Restore to default.
- In Advanced Mode only, the New Tab homepage has a Control Center button at
  the bottom-left corner. It opens the Advanced Control Center with all 15
  tools. Easy Mode and Standard Mode do not show the button.
- Some features use free external services (Satrine AI, Free VPN) that can
  be slow or busy at times.
- The Password Vault, Tor and the Free VPN work only inside Satrine. They
  do not cover other apps on the computer.
- File details for Install Satrine.exe:
  Size:    140,949,318 bytes
  SHA-256: 997355420ae108eaf68c8f72e425f9573c8151bfd3e2ae8322acccf9ec066f83
