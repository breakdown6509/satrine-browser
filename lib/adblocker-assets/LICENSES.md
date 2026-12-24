# Bundled ad blocking filter lists and licenses

Satrine blocks ads with the free, open-source Ghostery adblocker library
(`@ghostery/adblocker-electron` and `@ghostery/adblocker`, version 2.20.3, Mozilla Public
License 2.0 / MPL-2.0, https://github.com/ghostery/adblocker). The library is not modified.

The filter lists in this folder are free public lists copied from Ghostery's adblocker assets
(https://github.com/ghostery/adblocker/tree/master/packages/adblocker/assets), which republish
the EasyList and uBlock Origin lists in a merged, deduplicated form. Ghostery's EasyList and
EasyPrivacy copies comment out rules that duplicate Peter Lowe's server list (`! [dup] from
peter-lowe/serverlist.txt`). Satrine does not bundle that list because its redistribution terms
are not clearly stated; `restorePeterLoweRules()` in `lib/adblocker.js` turns those commented
rules into active filters again when the lists are loaded or refreshed, so the missing list does
not remove any EasyList or EasyPrivacy rules. Rules that duplicate another bundled list stay
deduplicated.

| File | List | Source | License |
| --- | --- | --- | --- |
| `easylist-easylist.txt` | EasyList | https://easylist.to/ | GPLv3 or later / CC BY-SA 3.0 or later |
| `easylist-easyprivacy.txt` | EasyPrivacy | https://easylist.to/ | GPLv3 or later / CC BY-SA 3.0 or later |
| `ublock-origin-badware.txt` | uBlock filters - Badware risks | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-filters-2020.txt` to `-2026.txt` | uBlock filters - 2020 to 2026 | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-filters.txt` | uBlock filters | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-quick-fixes.txt` | uBlock filters - Quick fixes | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-resource-abuse.txt` | uBlock filters - Resource abuse | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-unbreak.txt` | uBlock filters - Unbreak | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-privacy.txt` | uBlock filters - Privacy | https://github.com/uBlockOrigin/uAssets | GPLv3 |
| `ublock-origin-resources.json` | uBlock Origin scriptlet and redirect resources | https://github.com/uBlockOrigin/uAssets | GPLv3 |

That is 15 filter lists (EasyList, EasyPrivacy and 13 uBlock Origin lists) plus the scriptlet
resources.

## Attribution and license terms

- **EasyList and EasyPrivacy:** "The EasyList authors (https://easylist.to/)". License:
  https://easylist.to/pages/licence.html — GNU General Public License v3 or later, or Creative
  Commons Attribution-ShareAlike 3.0 Unported (dual license). The full license texts are in
  `GPL-3.0.txt` and `CC-BY-SA-3.0.txt` in this folder.
- **uBlock Origin lists and resources:** Copyright uBlock Origin contributors, GNU General
  Public License v3, https://github.com/uBlockOrigin/uAssets/blob/master/LICENSE. The GPLv3 text
  is in `GPL-3.0.txt` in this folder.
- **Ghostery adblocker library and preload script:** Mozilla Public License 2.0,
  https://github.com/ghostery/adblocker/blob/master/LICENSE.

The filter lists are free to use, copy, share and modify under these licenses; the GPLv3 and
CC BY-SA terms require that derivative works keep the same license and attribution. Satrine
copies the list files unchanged (apart from restoring the commented Peter Lowe duplicate rules
when loading them) and does not sell them. EasyList and uBlock Origin lists are updated
regularly; Satrine refreshes them from the source URLs in `lib/adblocker.js` and keeps the
bundled copies as an offline fallback.
