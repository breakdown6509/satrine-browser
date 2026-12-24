# Satine Search Engine — Independent Search in Satrine

Satine is Satrine's own search engine. Its crawler, index, ranking, query processing, results page and
administration dashboard run inside the Satrine desktop browser and belong to Satrine. Satine never
calls Google, Bing, Yahoo, DuckDuckGo, Brave, Startpage, Ecosia or any other search provider, never
proxies their results and never shows third-party results as Satine results.

This document is the technical and product reference for the engine, including what is built, what is
measured, what is not built yet, and the exact infrastructure needed for each later phase.

## 1. Status at a glance

| Phase | Scope | Status |
| --- | --- | --- |
| Phase 1 | Own crawler, URL discovery, robots.txt, sitemaps, HTML extraction, duplicate detection, own inverted index, BM25 retrieval, own ranking, search page, admin dashboard | **Built and tested** |
| Phase 2 | Operators, filters, typo correction, prefix matching, suggestions, language detection, SafeSearch, spam heuristics, ranking explanations, result views (Web, Documents, News, Developer, Academic), evaluation metrics, freshness, SQLite page index, built-in synonyms, word-closeness and title ranking, index health panel | **Built and tested** (semantic vectors, region filters, saved searches and user-edited synonyms are not built — see section 12) |
| Phase 3 | Image, video, shopping, local, jobs search, full news features, document text extraction | **Not built** |
| Phase 4 | AI answers and research modes on top of the Satine index | **Not built** (the existing keyless Satrine AI helper is separate and does not use the index) |
| Phase 5 | Distributed crawling, index replication, caching, hosted API platform, load testing | **Not built** |
| Phase 6 | Production release at global scale | **Not built** |

The honest scope of this release: a working, independent search engine for a **local index on one
computer**. It crawls the websites the user chooses, stores them in its own index and ranks them with
its own algorithm. It is not a copy of the web and does not claim to be.

## 2. Architecture

```
                 +---------------------------------------------------------------+
 satine://search |  lib/satine.js  (results page, no scripts, no external assets)  |
                 |    merge: own index 1.0 > bookmark 0.95 > directory 0.9 >    |
                 |           history 0.85                                        |
                 +-----------------------------+---------------------------------+
                                               | engine.search(query, filters)
 user seeds  +-------------------------+       v
 (dashboard) |  lib/search/engine.js   |  SearchEngine
             |  crawler + queue + host  |----+-- lib/search/robots.js   robots.txt parser
             |  policies + scheduler    |    +-- lib/search/html.js     HTML/meta/JSON-LD/sitemap extraction
             +------------+------------+    +-- lib/search/urls.js     URL normalization, traps, priority classes
                          |                 +-- lib/search/query.js    operators, OR groups, date bounds
                          | rawFetch (Node http/https)  +-- lib/search/rank.js   TextIndex (BM25), quality/spam/adult signals
                          v                 +-- lib/search/text.js     tokenizer, stemmer, language, SimHash, snippets
             public websites that allow crawling
                          |
                          v
        USER_DATA_DIR/search/index.sqlite (+ .bak)   and   state.json
```

| File | Role |
| --- | --- |
| `lib/search/text.js` | Normalization, stop words, light stemming, language detection (stop-word profiles), Levenshtein distance, 64-bit SimHash, HTML escaping, highlight and snippet builder |
| `lib/search/urls.js` | URL normalization (tracking parameters, default ports, fragments, duplicate slashes), crawl-trap rejection, file type and host classification, crawl priority classes |
| `lib/search/robots.js` | robots.txt parser: groups by user-agent, `Allow`/`Disallow` with `*` and `$`, longest-match rule, `Crawl-delay`, `Sitemap` |
| `lib/search/html.js` | HTML extraction: title, description, headings, visible text (no scripts, styles, noscript), links, images, canonical, meta robots, Open Graph/JSON-LD types, publication date, JavaScript-only detection, sitemap parsing |
| `lib/search/query.js` | Query cleaning, operators, OR alternatives, date bounds, operator description |
| `lib/search/rank.js` | Inverted index (`TextIndex`) with weighted term frequencies and BM25 (weighted stems for synonyms), vocabulary, postings count, spam signals, adult classification, quality factor |
| `lib/search/synonyms.js` | Built-in synonym list: 32 groups with 84 common English words, links in both directions |
| `lib/search/storage.js` | SQLite page store on Node's built-in `node:sqlite` (`DatabaseSync`): `pages` and `meta` tables, backup copy, integrity check, restore from backup, bulk import for the old JSON file |
| `lib/search/engine.js` | Crawler, queue, host policies, retry, scheduler, page storage in SQLite, migration from `pages.json`, synonym expansion, ranking boosts, index health, search, suggestions, ranking evaluation, dashboard status |
| `lib/satine.js` | Results page and result merge (own index + built-in directory + bookmarks + history) |
| `main.js` | Engine lifecycle, `satine://` protocol handler, privileged IPC channels |
| `preload.js` | `window.satrine.satine*` bridge for the browser UI |
| `app/renderer.js`, `app/styles.css` | Settings row and "Satine index and crawler" dashboard |

No new npm dependencies were added. The engine uses only Node built-ins (`http`, `https`, `crypto`, `fs`, `path` and `node:sqlite` for the page database). `node:sqlite` is part of Node 22.13+ and Electron 45 ships Node 24, so no native module or WASM file is needed.

## 3. Crawler

* **Discovery**: user seeds (dashboard), links in crawled HTML pages, `Sitemap:` entries in robots.txt, `/sitemap.xml` fallback, sitemap indexes (depth 1, at most 3 child sitemaps per host and 100 URLs per host from sitemaps).
* **robots.txt**: fetched per origin before any page of that origin, parsed for the `SatrineSearchBot` group first and `*` otherwise. A disallowed URL is recorded as `skipped` with reason `robots` and is never requested. Crawl-delay is honored. Longest-match Allow rules win (for example `Allow: /private/notes` overrides `Disallow: /private/`). A copy is used for `robotsTtlMs` (default 30 minutes) and is then read again, so a changed robots.txt takes effect without an app restart. HTTP 401 or 403 for robots.txt puts the whole website off limits. **Redirect targets obey the same rules**: every hop of a redirect chain (same website or another website) is checked against that website's robots.txt, crawl delay and the `maxHosts` limit before it is fetched, and sitemap files are not fetched when robots.txt disallows them.
* **Politeness**: one request at a time per origin; the next request to the same origin starts after `max(defaultDelayMs, Crawl-delay × 1000)`. Two workers by default handle different origins in parallel.
* **Limits**: `maxDepth` (3), `maxPagesPerHost` (50), `maxPagesPerRun` (40), `maxHosts` (25), `maxQueue` (4000), `maxPageBytes` (2 MB), at most 5 redirects. All are configurable in the dashboard; values are clamped to safe ranges.
* **Loop and trap protection**: duplicate URLs are never queued twice; binary files and non-web schemes are refused; URLs with passwords, more than 12 query parameters, more than 8 repeated path segments, long digit runs (calendars, counters, sessions), `utm_*`/`fbclid`/`gclid`/`sessionid` parameters and tracking fragments are normalized or rejected.
* **Requests**: `User-Agent: SatrineSearchBot/1.0 (Satine search engine; local desktop index)`, `Accept` prefers HTML, `Accept-Encoding: gzip, deflate, br`. The crawler only uses public HTTP(S), follows standard redirects, and **never** submits forms, solves CAPTCHAs, uses logins, cookies from the browser profile, paywall workarounds or other access controls.
* **Extraction**: title, meta description, headings, visible text, links (`nofollow` recorded), canonical URL, `meta robots`, JSON-LD `@type` values, publish date (`article:published_time`, JSON-LD `datePublished`, `<time>`), `lang`.
* **Page outcomes** (stored per URL with a reason, shown in crawl history): `indexed`, `changed`, `unchanged`, `redirect` (with target), `failed` (HTTP error or network error, with retry count), `skipped` with reason `robots`, `noindex`, `needs-js`, `duplicate`, `near-duplicate`, `canonical`, `unsupported`, `too-big`, `empty`, `removed`. **Withdrawal:** when a page that is already indexed is crawled again and now ends in `robots`, `noindex`, `duplicate`, `near-duplicate`, `canonical`, `needs-js`, `empty`, `unsupported`, `too-big`, HTTP 404/410, or a redirect, the old copy is removed from the index and the history records `removed` with the cause. A skipped or removed address can be added as a seed again later.
* **Duplicates**: SHA-1 of normalized title + headings + text catches exact duplicates; SimHash (64 bit) with Hamming distance ≤ 3 catches near duplicates; a canonical URL that points to another indexed URL marks the page as `canonical` instead of a duplicate.
* **JavaScript-only pages**: pages whose visible text is tiny, that have a `<noscript>` warning and scripts are skipped as `needs-js` and counted. No headless browser rendering is used (Phase 3 item).
* **Retries**: network errors and HTTP 429/502/503/504 are retried up to 2 times with growing delay (0.5 s, 1.0 s) before a failure is recorded.
* **Change detection**: a recrawl compares the text hash. Changed pages are re-indexed, `changedCount` increases, `updatedAt` moves, and links are recomputed; unchanged pages only update `crawledAt`/`unchangedCount`.
* **Recrawl scheduling**: every indexed page has a priority class and interval; `recrawlDue()` (dashboard "Recrawl due pages" and the automatic scheduler every 30 minutes while Satrine runs) queues pages whose interval has passed || a page can be recrawled or removed individually.
* **Interrupted crawls**: the queue is saved in `state.json` after every page batch and when a crawl stops. If Satrine closes or the crawl is stopped with pages still queued, the next app start continues the queue automatically (robots.txt and delays apply again); the dashboard also shows a "Continue crawl" button for a saved queue.
* **Priority classes** (higher rank is crawled first): news 7 (6 h), government 6 (7 days), education 6 (7 days), documentation 5 (7 days), reference 5 (7 days), general 4 (14 days), business 3 (21 days), newly discovered = general with lower depth.

## 4. Index

* **Inverted index**: `TextIndex` maps stemmed tokens to postings (`url → weighted term frequency`). Fields: title ×4, headings ×2.5, description ×2, URL ×1.5, body ×1. For long pages, term frequency uses BM25 length normalization (k1 = 1.2, b = 0.75). The inverted index lives in memory and is rebuilt from the stored pages when Satrine starts; each search change updates both.
* **Page database (SQLite)**: indexed pages are stored in `index.sqlite` (tables `pages` and `meta`, schema version 2) through Node's built-in `node:sqlite` (`DatabaseSync`). `pages` has one row per page: `url` (primary key), `title`, `host`, `content_hash`, `crawled_at`, `updated_at`, `published_at`, `word_count`, `file_type`, `category`, `lang`, `spam_count` and `data` (the full document as JSON). Indexes exist on `host`, `content_hash`, `crawled_at` and `category`. `meta` holds `schema_version`, `created_at` and `saved_at`. Each crawled or changed page is written as its own transaction as soon as it is indexed; there is no whole-file JSON rewrite any more. `PRAGMA synchronous = NORMAL` keeps the file crash-safe; a power cut can lose the last few saved pages, which a recrawl fetches again.
* **Indexed data**: full text, title, description, headings, links, host, language, category, file type, publish/update/crawl dates, content hash, SimHash, canonical, spam signals, adult flag, metadata-only flag, inbound link counts (internal and host-level).
* **Metadata-only documents**: PDF/DOC/DOCX/XLS/XLSX/PPT/PPTX are recorded from HTTP metadata (title from file name, type, URL, date) without downloading full text; they are labelled `metadata only` in results and counted in index health. They do not get the "very little text" spam signal because their text is not extracted by design.
* **Freshness**: pages carry `publishedAt` (if known), `updatedAt` (when the content changed) and `crawledAt`.
* **Durability and recovery**: the SQLite driver is loaded before any file is touched, so a build without `node:sqlite` never copies or removes an existing `index.sqlite` (the health panel then shows Problem found with the real reason and unsaved changes are reported in `lastError`). Before the first change of a filled database in a session, a copy is kept as `index.sqlite.bak` (SQLite copies are consistent between transactions). On load the engine runs `PRAGMA quick_check`; if `index.sqlite` is damaged it is kept as `index.sqlite.corrupt-<timestamp>`, the backup copy is restored, and `recoveredFromBackup` is set (shown as a warning in the dashboard and in the health panel). If the backup is damaged too, a fresh database is created after the damaged file is copied aside. A corrupt `state.json` is ignored without losing indexed pages.
* **Migration from `pages.json`**: the import runs only on a first-run database (no `index.sqlite` before this start) or as a retry after a failed import; the `meta` flag `legacy_import_done` stops it from ever running against an existing or cleared database, so a stray old JSON file cannot bring cleared pages back. An existing `pages.json` is read, its pages are imported in one SQLite transaction and, only after a successful import, the old file is renamed to `pages.json.migrated`. If the import fails, `pages.json` is kept and the next start tries again. If `pages.json` is damaged, `pages.json.bak` is used instead (the damaged file is copied to `pages.json.corrupt-<timestamp>`, the import sets `recoveredFromBackup`, and the damaged original is moved to `pages.json.migrated`). A damaged `pages.json` with no usable backup is kept as `pages.json.corrupt-<timestamp>` and the index starts empty. `pages.json.bak` is never modified. No new `pages.json` is written.
* **Schema versioning**: `ENGINE_VERSION` (currently 1) is kept in `state.json` and `SCHEMA_VERSION` (currently 2) in the `meta` table; unknown fields in stored documents are ignored, so future migrations can add columns or rebuild from the stored pages.
* **Distinction**: the dashboard and the Satine page show indexed pages (rows in `index.sqlite`), discovered URLs (`seen` map incl. queued/skipped/failed), and the queue separately. Queued or skipped pages are never shown as indexed.

## 5. Ranking (Satine's own algorithm)

For each result the engine computes:

```
score = BM25(fields) × qualityFactor × spamMultiplier      (typed words weight 1, synonyms weight 0.45)
      + 2.2 × coverage + 0.4 (when all query words matched)
      + synonymBoost                  (0.3 per matched synonym, capped at 1.0)
      + titleBoost                    (0.55 × share of query words in the title)
      + headingBoost                  (0.25 × share of query words in the headings)
      + proximityBoost                (up to 0.9 when all query words sit close together; window 24 words)
      + phraseBoost                   (title +6, description/headings +3, text +2, URL +1)
      + freshness                     (0.7 × e^(-ageDays / 150), from publish or update date)
      + linkScore                     (0.35 × log2(1 + inLinks) + 0.12 × log2(1 + hostInLinks), capped)
      + operator bonuses              (intitle +0.4 each, inurl +0.3 each)
```

* **Synonyms**: 32 built-in groups (84 words) in `lib/search/synonyms.js`, used in both directions (for example car → automobile, vehicle; cheap → affordable, inexpensive, budget; fix → repair, mend; moon → satellite). Plurals and verb forms work too: a typed word is looked up as written and as its stem (buying → buy → purchase, bikes → bike → bicycle). A synonym stem is searched with weight 0.45, so a page with the word the reader typed ranks above a page that only has a related word. A page found through a synonym says "Found with related words: car → automobile" in its explanation, and the search result carries `synonymsUsed`. A page that already contains the typed word gets no related-words line and no synonym bonus for that word, so explanations stay truthful.
* **Word closeness**: after the first scoring pass, the 40 best candidates get a proximity bonus: the smallest window of stems that holds every query word is found in the title, headings, description and first 6000 characters of text. Words next to each other (window 2) add about 0.86; words more than 24 words apart add nothing. The explanation says "Your words appear close together on the page".
* **Title and heading matches**: query words that appear in the page title or headings add a bonus on top of the BM25 field weights; when all query words are in the title the explanation says so.
* **Coverage**: pages that contain more of the query words rank higher, and matching all query words adds a small extra bonus.
* `qualityFactor` = 1.08 for 250+ words, 1 for 80+, 0.9 for 40+, 0.75 below 40 words; metadata-only documents get 0.7. Real pages rank above stubs.
* `spamMultiplier` = max(0.3, 1 − 0.25 × number of spam signals).
* **Spam signals**: spam words in the title or address, keyword stuffing (top word share > 16% of ≥ 80 words), repeated words in the title, very long title, too many links for its text, very little text (HTML pages only, not metadata-only documents), unusual domain name. Pages with signals are labelled in results ("Quality warning") and counted in the health panel.
* **Adult classification (SafeSearch)**: title, description or URL word lists. SafeSearch On (default) hides these pages; the `safe=0` filter link (or `safesearch:false` in the search call) shows them. It is a word-list heuristic, not a classifier.
* **User weights**: no paid placement, no advertising, no boosted sites. The only fixed weights are the source weights on the results page (index 1.0, bookmark 0.95, directory 0.9, history 0.85) when the own index has hits; each source is first normalized to its best hit.
* **Explanations**: every own-index result lists why it ranked: matched fields, exact phrase, related words (synonyms), title matches, word closeness, freshness date, links from indexed pages, corrected spelling, spam warning.
* **Not yet in ranking**: semantic vectors, entity graphs, geographic relevance, malware/phishing lookup of result URLs (the browser's existing Safe Browsing-style checks still apply to visited pages), cloaking detection, paid-link detection.

## 6. Query processing

Supported syntax (all parsed in `lib/search/query.js`, no scripts needed on the results page):

| Syntax | Meaning |
| --- | --- |
| `"exact phrase"` | The phrase must appear in title, description, text or URL |
| `-word` | Exclude pages containing the word |
| `+word` | The word is required |
| `OR` (or `\|`) | Alternative groups: `python OR rust` |
| `site:example.com` | Only this domain and its subdomains |
| `-site:example.com` | Exclude this domain |
| `filetype:pdf` | Only this file type (html, pdf, doc, docx, xls, xlsx, ppt, pptx, txt, csv, epub) |
| `intitle:word` | Word must appear in the title |
| `inurl:word` | Word must appear in the URL |
| `before:2026-06-01`, `after:2025-01-01` | Date range (inclusive day; also accepts YYYY or YYYY-MM) |
| `lang:es` | Page language |

* **OR groups**: each OR-separated group is scored separately and merged; scores of the same page add.
* **Typo correction**: an unknown word of 4+ letters is compared with indexed words (edit distance ≤ 1 for 4-letter words, ≤ 2 for 5+ letters). If a correction exists with results at least as good as the original, Satine searches the corrected words and shows "Did you mean …?" with a link. Corrections never change operators or filters.
* **Prefix matching**: an unknown word part of 3+ letters matches indexed words that start with it (up to 8 expansions per word).
* **Suggestions**: `suggest(prefix)` returns up to 8 words from the vocabulary that start with the last typed word; shown in the dashboard test box while typing.
* **Related searches**: frequent title words from the top 5 results that are not in the query.
* **Synonyms**: a built-in static list of 32 groups (84 words) expands each typed word to related words at weight 0.45 (see section 5); prefix and stemming still cover word forms (stories/story, running/run, programming/program). The list is not edited in the UI.
* **Language detection**: stop-word profiles for en, es, fr, de, it, pt, nl, sv, da, no, fi, pl, tr, ru, cs, ro, hu, id, vi and a `lang` attribute hint; only confident results are kept.
* **URL safety**: the results page is static HTML with a strict CSP, no scripts, escaped text and only `http(s)` links. Operator output is escaped, so query injection is not possible.

## 7. Results page (`satine://search/`)

`satine://search/?q=…&cat=…&time=…&safe=0` is built by `lib/satine.js` with **no JavaScript** and no external assets (one local brand image). It keeps the existing Satrine visual identity in dark and light themes.

* **Merged sources**: direct address (1000), own index results (weight 1.0), bookmarks (0.95), built-in directory "Satine Index" (0.9), history (0.85). Without own-index hits the original Satine order is unchanged.
* **Badges**: `Indexed page` for crawled pages, `Satine Index` for the built-in directory, `Bookmark`, `History`, `Direct`.
* **Result cards**: title, URL, highlighted snippet (`<mark>`), meta line (category, file type, date, language, "metadata only"), quality warning, "Why this result".
* **Views**: Web, Documents, News, Developer, Academic. These tabs filter the own index by category; the directory, bookmarks and history are not shown there (they are not crawled pages) and the page says so.
* **Filters**: time (any, day, week, month, year) and SafeSearch On/Off, all as plain links that keep the query.
* **States**: empty index, empty category view, no results, typo suggestion, related searches. Every empty state explains what Satine searched and how to grow the index.
* **Privacy**: the page does not load remote images or fonts; searches in normal tabs are stored in local history (existing browser behaviour), private tab searches are not saved; the engine does not log queries.

## 8. Administration dashboard

Settings → **Satine index and crawler** → **Open Satine Dashboard** (the row avoids the words "Search engine" so the original Search engine row stays the only one for automated tests).

The dashboard is a renderer modal (`satine-admin`) available only in Satrine's own main window. It shows real values from `status()` and has no sample numbers:

* **Dashboard tiles**: indexed pages, discovered URLs, queue, crawled, failures, skipped, robots.txt blocked, need JavaScript, duplicate skipped, domains, pages changed, crawl speed (pages/min), last successful crawl, storage used, crawler state, workers (busy of total) and worker list.
* **Index health panel**: built by the pure function `buildHealth()` in `lib/search/health.js` from numbers the engine collects. It shows a status pill (Healthy, Needs attention, Empty index, Problem found; `role="region"` with the label "Index health"), a summary line (pages, SQLite database name and size, time of the check) and 12 checks, each with a colored dot, OK/Check/Problem badge and a plain-words detail: Database file, Database integrity (`PRAGMA integrity_check` when idle, `PRAGMA quick_check` while a crawl runs), Indexed pages, Stored rows, Search terms (terms and word positions in the inverted index), Vocabulary, Synonym groups, Spam signals, Pages due for a fresh crawl, Backup copy, Recovery and Crawler. Status rules: **Healthy** when the database is open, integrity is ok, all rows loaded and no recovery is needed; **Needs attention** for a recovery from backup or unreadable stored rows; **Empty index** when there are no pages; **Problem found** when the database cannot be opened or integrity fails. Spam signals and pages due for a recrawl (and the empty-index note) are advisory: their row shows Check but the headline stays Healthy; a missing backup copy is not a warning because Satine writes `index.sqlite.bak` before the next change to a filled index. Counts, queue, discovered URLs and crawler state are read fresh on every call (no stale cache); only the integrity check is cached (full check after the index changes while idle, fast `quick_check` at most every 10 s while a crawl runs).
* **Crawler**: websites to crawl, Start crawl (or Continue crawl when a saved queue exists; the button also continues a saved queue with an empty address box), Stop crawler, Recrawl due pages, Refresh, automatic recrawl toggle, crawl limits (pages per run, link depth, pages per website, websites per crawl, queue limit, delay between requests) with Save limits.
* **Test ranking**: run any query against the index; shows result count, time, spelling correction, related words (synonyms used, for example `satellite → moon`), score, highlighted snippet, explanation and spam warnings; suggestions while typing; "Open in Satine" opens the full results page in a new tab.
* **Indexed pages**: newest 100 pages with category, language, word count and metadata flag; Recrawl and Remove per page (Remove asks for confirmation and removes the page, its queue entries and marks it removed).
* **Crawl history**: last 12 entries (newest first) with time, status, URL and note.
* **Ranking signals**: the exact signal list (BM25, phrases, synonyms, word closeness, title and heading matches, coverage, freshness, links, quality, spam, filters) and index counts (average words, spam-flagged, adult pages, metadata-only, duplicates, search terms).
* **Clear index**: removes all indexed pages, the queue and crawl history after a confirmation; settings, bookmarks, browser history and the built-in directory are not touched.

`status()` fields back every number. While a crawl runs the dashboard refreshes every 0.9 s. Nothing in the dashboard is reachable from web content: all IPC channels check `isTrustedSender(event)` (main frame of the Satrine UI file only).

## 9. Data files, configuration and privacy

Location: `path.join(USER_DATA_DIR, 'search')`

* Windows installer: `%APPDATA%\Satrine\search\`
* Portable: `<PortableRoot>\SatrineData\search\`
* Tests and custom setups: `SATRINE_USER_DATA` environment variable.

| File | Content |
| --- | --- |
| `index.sqlite` | SQLite database with the indexed pages (`pages` table, full documents and metadata) and `meta` (schema version, created and saved time) |
| `index.sqlite.bak` | Backup copy taken before the first change of a filled database in each session |
| `index.sqlite.corrupt-<time>` | Damaged database kept for inspection when a load failed |
| `state.json` | Configuration, crawl queue, seen URLs with states, crawl history, statistics, host policies |
| `pages.json.migrated` | Old JSON page index, kept after its one-time import into `index.sqlite` (new installs do not have this file) |

Default configuration (`DEFAULT_CONFIG` in `lib/search/engine.js`):

```json
{
  "autoRecrawl": true,
  "maxDepth": 3,
  "maxPagesPerHost": 50,
  "maxPagesPerRun": 40,
  "maxHosts": 25,
  "maxQueue": 4000,
  "maxConcurrency": 2,
  "defaultDelayMs": 800,
  "recrawlIntervalMinutes": 30,
  "maxPageBytes": 2097152,
  "robotsTtlMs": 1800000
}
```

`robotsTtlMs` is how long a robots.txt copy is used before it is read again (default 30 minutes; allowed range 50 ms to 24 hours). It is set in the `state.json` config; the dashboard form does not show it.

Privacy facts:

* All index data stays on this computer in the folder above. Nothing is uploaded or synced.
* The engine does not store search queries, does not build user profiles and has no analytics.
* Network requests go only to the websites the user adds (and the pages linked from them, robots.txt and sitemaps on those websites).
* The crawler does not use browser cookies or logins and does not send a referrer.
* Private browsing tabs and normal tabs read the same local index; searches are not written to `search/`.
* Deleting the `search` folder (or Clear index) removes all engine data. Removing one page is done in the dashboard; site owners can also block the crawler with `robots.txt` (`User-agent: SatrineSearchBot` or `*`), which is honored on the next fetch and for new crawls.
* Bypassing anonymity: Satrine's Tor/VPN routes apply to browsing tabs; crawler traffic is a direct HTTP(S) request from this computer and does not use Tor or the VPN. This is stated so users do not expect anonymity for crawl requests.

## 10. API reference (local, privileged)

The engine is a library inside the app. The public developer HTTP API (keys, quotas, versioning) is a Phase 5 item; none is exposed on the network today.

Renderer IPC (`window.satrine`, all channels verified with `isTrustedSender`):

| Method | Channel | Returns |
| --- | --- | --- |
| `satineStatus()` | `satine:status` | `{ ok, running, queue, workers, indexed, discovered, crawled, failed, skipped, changed, robotsBlocked, noindexSkipped, needsJs, duplicates, domains, hostsCrawled, storageBytes, lastCrawlAt, lastRunMs, pagesPerMinute, bytesCrawled, runs, lastError, recoveredFromBackup, config, database, health, quality, rankingSignals, pages, pageCount, history, hosts }` |
| `satineCrawl(urls)` | `satine:crawl` | `{ ok, running, queue, added, rejected }` |
| `satineStop()` | `satine:stop` | `{ ok, stopping, running }` |
| `satineRecrawlDue()` | `satine:recrawlDue` | `{ ok, queued, running }` |
| `satineRecrawlPage(url)` | `satine:recrawlPage` | `{ ok, queued }` or `{ ok:false, error }` |
| `satineRemovePage(url)` | `satine:removePage` | `{ ok, removed, indexed }` |
| `satineClearIndex(forgetSeen)` | `satine:clearIndex` | `{ ok, indexed: 0 }` |
| `satineSetConfig(patch)` | `satine:setConfig` | `{ ok, config }` |
| `satineSearch(query, { category, time, safesearch, limit })` | `satine:search` | `{ ok, query, operators, results, total, didYouMean, correctedFrom, related, synonymsUsed, tookMs, indexedPages, empty }` |
| `satineSuggest(prefix)` | `satine:suggest` | `{ ok, suggestions }` |

Each result: `{ url, title, host, breadcrumb, description, snippet, snippetHtml, date, updatedAt, crawledAt, category, fileType, lang, wordCount, metadataOnly, score, matched, spam, explanation, source, badge }`. `health` in the status has `{ ok, status, label, checks: [{ id, label, status, detail }], database: { engine, file, bytes, schemaVersion, integrity, integrityMode, lastSavedAt, backupExists, backupBytes, migratedFromJson, recoveredFromBackup }, counts: { pages, terms, postings, vocabulary, synonymGroups, synonymWords, spamFlagged, adults, due }, generatedAt, tookMs }`..

Protocol URLs: `satine://search/` (also `?q=`, `cat=web|docs|news|dev|academic`, `time=any|day|week|month|year`, `safe=0`).

Module API (`lib/search/engine.js`): `new SearchEngine({ dir, config, allowLoopback, logger, fetchImpl, now })` with `addSeeds`, `start({urls})`, `stop`, `status`, `search`, `suggest`, `evaluate(judgments)`, `recrawlDue`, `enqueueRecrawl`, `deletePage`, `clearIndex`, `setConfig`, `indexHealth()`, `storageBytes()`, `close()`. `lib/search/storage.js` exports `PageDatabase`, `SCHEMA_VERSION`, `DB_FILE`; `lib/search/synonyms.js` exports `SYNONYM_GROUPS`, `synonymsFor(word)`, `synonymGroups()`, `synonymWordCount()`.

## 11. Search quality evaluation

`engine.evaluate([{ query, relevant: [urls] }])` returns `{ queries, precisionAt10, mrr, ndcgAt10, avgMs, details }` where each detail has `{ query, precisionAt10, mrr, ndcgAt10, ms, hits, top }`.

Measured in `test/search-engine.test.mjs` on the local test website (4 judged queries, 1 relevant page each): the test requires MRR ≥ 0.99, NDCG@10 ≥ 0.95 and P@10 ≥ 0.099; P@10 divides by 10 because each query has one relevant page.

The evaluation function is available to the unit tests and to code; there is **no Search Quality dashboard screen** in this release (see section 12). The dashboard test box shows real per-query results, scores and explanations, which is the manual quality check.

These numbers come from a controlled local test site and show that the ranking works; they are **not** a comparison with Google, Bing or DuckDuckGo, and no such claim is made.

### Performance measurements (real, this release)

| Measurement | Result |
| --- | --- |
| Unit test suite (`npm run test:unit`, includes a real crawl of a 13-page local site) | 158 tests, 158 passed |
| Search engine tests (`test/search-engine.test.mjs`) | 21 tests, 21 passed |
| Local test crawl (13 indexed pages, robots.txt, sitemap, retry with backoff) | ~4.7 s (includes 2 retry waits of 0.5 s and 1.0 s) |
| Synthetic index benchmark (500 pages × ~255 words, one SQLite write per page, temp folder, Node 24, Windows) | build 2.44 s (includes 500 committed SQLite transactions, about 5 ms per page), `index.sqlite` 2.07 MB (2,166,784 bytes: about 2.0 MB of page JSON plus table indexes), `.bak` 36 KB after the next write |
| Search latency on the synthetic index (12 query shapes × 5 rounds = 60 searches, includes scoring, synonym expansion, proximity pass, snippet, explanation) | average 5.74 ms; worst 47.7 ms (first searches, JIT warm-up) |
| SQLite `PRAGMA integrity_check` on the 500-page benchmark database | 3 ms |
| Satine E2E (`npm run test:satine`, real app, local site of 5 pages) | 9/9 steps: empty dashboard + health panel, crawl, synonym test search, results page, remove/recrawl, restart persistence from SQLite, clear index |

The synthetic benchmark has a small vocabulary and is optimistic for real text. The crawler is
network-bound (polite delay 800 ms per request by default), so a 5 ms database write per page is
not the limit. Searches run against the in-memory inverted index, so query time grows with the
number of matching pages, not with the size of the file. The practical local limit is the memory
for the in-memory index (about **20,000–50,000 pages** on a typical desktop), not the save time
any more: the database is written page by page, and 500 synthetic pages take 2.07 MB
(2,166,784 bytes; about 4.2 KB per page; real pages with more words and longer addresses use more).

## 12. What is not built (and what it needs)

| Feature | State | Needed to build it |
| --- | --- | --- |
| Semantic vector search, entity recognition, user-editable synonym lists | Not built (a built-in list of 32 static synonym groups is used — section 5) | Embedding model, vector store (local: sqlite-vec/FAISS; hosted: Qdrant/pgvector); ranking fusion; a synonym editor and store |
| Region filters, geographic relevance | Not built | IP/geo database or user-selected region, page location metadata |
| Saved searches, search alerts, collections, search-within-results | Not built | Indexed page snippets per query and a local store; UI on the Satine page needs a small script or a forms-only design (CSP change) |
| Advanced search builder UI | Partial | The page documents operators; a builder form needs a script or accordion links |
| Image / video search | Not built | Media discovery (og:image, video sitemaps), thumbnails and licensing metadata, visual similarity; large object storage + CDN and a separate index |
| Shopping / local / jobs search | Not built | Licensed merchant feeds, maps/POI datasets, job feeds; never fabricated |
| Academic search | Not built | Open-access metadata sources (Crossref, OpenAlex, arXiv APIs under their terms), DOI handling |
| Full document text (PDF/DOCX/XLSX/PPTX) | Metadata only | Safe text extractors (pdf parsing, Office XML), sandboxed parsing, larger index |
| AI answers, deep research, citations | Not built | A language-model provider and a retrieval layer that returns passages from the Satine index with source URLs; the Satine index must stay the source of truth |
| Malware/phishing result warnings | Not built for result URLs | A blocklist or reputation service (local list or licensed feed) |
| Distributed crawling, replication, hosted API platform | Not built | See section 13 |
| JavaScript rendering | Not built (detected and skipped) | Headless renderer workers; heavy CPU/memory, should run on servers, not on the desktop |
| Search Quality dashboard (P@10, MRR, NDCG per query in the UI) | Not built; `evaluate()` exists in the library and is checked by unit tests only | A judged query set stored with the app, an Evaluate button in the dashboard and a results table; more judged queries are needed for meaningful numbers |
| Admin sign-in / passcode for the dashboard | Not built; the dashboard is a main-window modal and every `satine:*` channel checks `isTrustedSender` (main frame of the Satrine UI only), so web pages cannot call it. Any person at the unlocked desktop can open Settings | A passcode or OS credential check stored with a salted hash, lock-out delay, and a session timer |
| Dashboard views for queue contents, domain policies, ranking-weight sliders, spam review list, CPU / memory / network / uptime graphs | Not built (dashboard shows queue size, counts and the last errors only) | Queue list and per-domain policy editor in `status()`; ranking weights are constants in `lib/search/rank.js` and `engine.js` — moving them to config needs validation and a re-rank test; system metrics need `process.getCPUUsage()` / `process.memoryUsage()` sampling and a small history buffer |
| Address-bar suggestions from the Satine index | Not built (address-bar suggestions use the existing bookmark/history logic; index suggestions appear only in the dashboard test box) | A debounced `satine:suggest` call in the address-bar path and a merged suggestion list, plus a setting to switch it off |

## 13. Scaling path and infrastructure requirements

A desktop computer cannot run a global-scale search engine. Satine is built so the same index format
and ranking logic can grow into a hosted service when needed.

| Index size | Practical setup (estimate) | Rough monthly cost (cloud, USD, estimates only) |
| --- | --- | --- |
| Up to 50k pages | This desktop engine (SQLite + memory), one machine | $0 (runs on the user's PC) |
| 1M pages | 2–4 crawler workers (each 4 vCPU/8 GB), object storage for raw HTML, one managed OpenSearch/Elasticsearch node (3× 8 GB RAM) or custom shards, one API node (2 vCPU/4 GB) | $300–900 |
| 100M pages | 20–50 crawler workers across many domains, queue service (e.g. NATS/RabbitMQ), 6–12 index nodes with replication, blob storage for documents (10–30 TB raw), CDN for results/images, monitoring | $8,000–25,000 |
| 1B+ pages | Hundreds of workers, sharded index clusters, dedicated ranking service, caching tier, multiple regions | $100,000+ |

Components to build for hosted scale: distributed frontier/queue with per-host politeness, content
extraction service, sharded indexing pipeline (OpenSearch is acceptable because Satrine would still
own the crawler, dataset and ranking configuration), ranking service, cache layer, rate limiting,
monitoring, backups and disaster recovery. None of these are deployed or required for this release.

Deployment of this release: no backend server is needed. The engine ships inside the Windows app
(`npm run dist`, `npm run portable`, `npm run standalone`) and works offline against websites that
allow crawling.

## 14. Legal, sources and removal

* No third-party search index, API or result feed is used. The built-in directory (`SITE_INDEX` in
  `lib/satine.js`) is a hand-written list of useful websites (title, URL, short description), not
  search results from another engine.
* The crawler fetches public pages only, honors robots.txt and crawl delays, identifies itself with a
  `SatrineSearchBot` user agent, and does not bypass logins, paywalls, CAPTCHAs or other access
  controls. It stores extracted text and metadata on the user's computer for personal search.
* Copyright and database rights: the index is built from pages the user chooses to crawl; the user
  must crawl only content they may access and use this way. Satine shows snippets with source links
  and does not republish full pages.
* Removal and correction: remove a single page in the dashboard (Indexed pages → Remove), remove
  everything with Clear index, or delete the `search` folder. Site owners can block the crawler with
  `robots.txt` (`User-agent: SatrineSearchBot` or `*`); when a recrawl finds a page blocked by
  robots.txt, marked `noindex`, redirected, returned as 404/410 or now a duplicate, the old copy is
  removed from the index. There is no remote index of other users to correct.
* No prices, reviews, ratings, citations or business hours are generated anywhere in the engine.

## 15. Testing

* `test/search-engine.test.mjs` — 21 tests: text helpers, URL rules/traps, robots.txt, HTML and
  sitemap parsing, every operator, a real crawl of a local HTTP site (robots.txt, sitemap, redirects,
  duplicates, noindex, JS-only pages, PDF metadata, 404, 503 retry recovery, spam, adult, language,
  change detection, recrawl, delete, clear, SQLite persistence, backup recovery from a corrupt
  database file, legacy `pages.json` import and `.migrated` rename, corrupt old JSON with a valid
  `pages.json.bak`, a stray `pages.json` after Clear index, missing `node:sqlite` leaving the
  database untouched, synonym list rules, synonym ranking and explanation, word forms (buying →
  purchase), truthful related-words lines, word closeness, title match boost, index health checks,
  pure `buildHealth()` status rules (advisory notes vs recovery/integrity), fresh health after
  `addSeeds`, single-page health without a backup, per-host/depth/delay limits, evaluation metrics,
  merge weights, results page, robots.txt on redirects (same and other website), removal of
  withdrawn pages on recrawl, robots.txt re-read after its TTL, protected robots.txt (403), a
  stopped crawl queue that continues after a restart, and a source scan confirming no public search
  engine is used for search in `lib/search` — `urls.js` has a classification list of host names
  (news, docs, academic, government, …) for page categories; `scholar.google.com` appears there
  only as a label for academic pages and is never contacted by Satine for search.
* `test/satine-e2e.mjs` — 9 steps against the real app (dev or packaged): first run, settings row,
  dashboard empty state with the Index health panel and synonym groups, real local crawl, health
  panel after the crawl (Healthy, database, integrity, backup; the short test page's spam note shows
  a Check badge on its own row), test search with highlight/explanation/typo/synonym/filter/
  suggestion, results page views and typo link, remove + recrawl, restart persistence checked
  directly in `index.sqlite` (no `pages.json`), clear index and empty health panel.
* Existing suites (`test/unit.test.mjs`, `test/advanced.test.mjs`, `test/quick-links.test.mjs`,
  `test/advanced-e2e.mjs`, `test/e2e.mjs`) still pass; see `docs/TESTING.md` for counts.

## 16. Configuration example and commands

```powershell
# development
npm start                      # run the app from source
npm run test:unit              # 166 unit tests (includes search-engine.test.mjs)
npm run test:satine            # 9-step Satine E2E against the dev app
$env:SATRINE_E2E_EXE = "C:\path\to\win-unpacked\Satrine Browser.exe"; npm run test:satine   # packaged build
npm run dist                   # NSIS installer
npm run portable               # unpacked portable folder
npm run standalone             # single-file portable exe
```

Custom search engine (1.7.0): Settings → Search engine → save **Custom search name** and
**Custom search address** (an `https://` address with `%s` where the search words go, for
example `https://example.com/search?q=%s`), then pick **Custom search**. An http address is
refused; an invalid saved address falls back to Satine. Satine, the seven public engines and the
custom engine are described in `lib/url-utils.js` (`cleanCustomSearch`, `buildSearchUrl`).

Dashboard crawl example: open Settings → Satine index and crawler → Open Satine Dashboard → type
`https://docs.python.org/3/` in "Websites to crawl" → Start crawl.

Query examples: `saturn rings guide`, `"popular programming language"`, `python -java`,
`filetype:pdf manual`, `site:docs.python.org asyncio`, `intitle:release`, `inurl:tutorial`,
`after:2026-01-01 telescope`, `lang:es receta`, `pyhton guide` (typo correction), `satine://search/?q=telescope&cat=news`.

## 17. Roadmap (next milestones)

1. **Phase 2 completion**: saved searches and alerts (local store), region filter, user-editable synonym list on top of the built-in groups, a forms-only advanced search builder, JavaScript rendering option off by default.
2. **Phase 3 categories**: media/document metadata indexes on the same crawler (images from `og:image` with source/licence labels, video page metadata, RSS/news feeds), document text extraction in a sandboxed worker, scholarly metadata via open APIs under their terms.
3. **Phase 4 AI**: retrieval-augmented answers that quote indexed passages with clickable citations, "not enough indexed data" answers when coverage is low, optional user-configured model provider.
4. **Phase 5 scale and platform**: HTTP search API with keys/quotas, distributed crawling queue, sharded index storage, replication and backups, monitoring, load tests.
5. **Phase 6 release**: default engine settings, Easy/Standard/Advanced mode polish, security and privacy review, accessibility audit, installer validation.
