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
| Phase 2 | Operators, filters, typo correction, prefix matching, suggestions, language detection, SafeSearch, spam heuristics, ranking explanations, result views (Web, Documents, News, Developer, Academic), evaluation metrics, freshness | **Built and tested** (semantic vectors, region filters and saved searches are not built — see section 12) |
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
        USER_DATA_DIR/search/pages.json (+ .bak)   and   state.json
```

| File | Role |
| --- | --- |
| `lib/search/text.js` | Normalization, stop words, light stemming, language detection (stop-word profiles), Levenshtein distance, 64-bit SimHash, HTML escaping, highlight and snippet builder |
| `lib/search/urls.js` | URL normalization (tracking parameters, default ports, fragments, duplicate slashes), crawl-trap rejection, file type and host classification, crawl priority classes |
| `lib/search/robots.js` | robots.txt parser: groups by user-agent, `Allow`/`Disallow` with `*` and `$`, longest-match rule, `Crawl-delay`, `Sitemap` |
| `lib/search/html.js` | HTML extraction: title, description, headings, visible text (no scripts, styles, noscript), links, images, canonical, meta robots, Open Graph/JSON-LD types, publication date, JavaScript-only detection, sitemap parsing |
| `lib/search/query.js` | Query cleaning, operators, OR alternatives, date bounds, operator description |
| `lib/search/rank.js` | Inverted index (`TextIndex`) with weighted term frequencies and BM25, vocabulary, spam signals, adult classification, quality factor |
| `lib/search/engine.js` | Crawler, queue, host policies, retry, scheduler, storage, search, suggestions, ranking evaluation, dashboard status |
| `lib/satine.js` | Results page and result merge (own index + built-in directory + bookmarks + history) |
| `main.js` | Engine lifecycle, `satine://` protocol handler, privileged IPC channels |
| `preload.js` | `window.satrine.satine*` bridge for the browser UI |
| `app/renderer.js`, `app/styles.css` | Settings row and "Satine index and crawler" dashboard |

No new npm dependencies were added. The engine uses only Node built-ins (`http`, `https`, `zlib`, `crypto`, `fs`).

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

* **Inverted index**: `TextIndex` maps stemmed tokens to postings (`url → weighted term frequency`). Fields: title ×4, headings ×2.5, description ×2, URL ×1.5, body ×1. For long pages, term frequency uses BM25 length normalization (k1 = 1.2, b = 0.75).
* **Indexed data**: full text, title, description, headings, links, host, language, category, file type, publish/update/crawl dates, content hash, SimHash, canonical, spam signals, adult flag, metadata-only flag, inbound link counts (internal and host-level).
* **Metadata-only documents**: PDF/DOC/DOCX/XLS/XLSX/PPT/PPTX are recorded from HTTP metadata (title from file name, type, URL, date) without downloading full text; they are labelled `metadata only` in results and counted in index health.
* **Freshness**: pages carry `publishedAt` (if known), `updatedAt` (when the content changed) and `crawledAt`.
* **Durability**: `pages.json` is written atomically (temp file + rename). Before the first overwrite of an existing file, a copy is kept as `pages.json.bak`. If `pages.json` is corrupt on load, the engine restores from the backup, keeps the damaged file as `pages.json.corrupt-<timestamp>` and sets `recoveredFromBackup` (shown as a warning in the dashboard). A corrupt `state.json` is ignored without losing indexed pages.
* **Schema versioning**: `ENGINE_VERSION` (currently 1) is stored in both files; unknown fields are ignored, so future migrations can add fields or rebuild from stored pages.
* **Distinction**: the dashboard and the Satine page show indexed pages (in `pages.json`), discovered URLs (`seen` map incl. queued/skipped/failed), and the queue separately. Queued or skipped pages are never shown as indexed.

## 5. Ranking (Satine's own algorithm)

For each result the engine computes:

```
score = BM25(fields) × qualityFactor × spamMultiplier
      + 1.5 × coverage                (share of query words that matched)
      + phraseBoost                   (title +6, description/headings +3, text +2, URL +1)
      + freshness                     (0.7 × e^(-ageDays / 150), from publish or update date)
      + linkScore                     (0.35 × log2(1 + inLinks) + 0.12 × log2(1 + hostInLinks), capped)
      + operator bonuses              (intitle +0.4 each, inurl +0.3 each)
```

* `qualityFactor` = 0.85 + 0.15 × min(1, wordCount / 120): real pages rank above stubs.
* `spamMultiplier` = 0.35 + 0.65 × 0.75^(number of spam signals).
* **Spam signals**: spam words in the title, keyword stuffing (top word share > 16% of ≥ 80 words), misleading clickbait title, very long title, too many links for the text, few outbound hosts with many links. Pages with signals are labelled in results ("Quality warning") and in the dashboard.
* **Adult classification (SafeSearch)**: title, description or URL word lists. SafeSearch On (default) hides these pages; the `safe=0` filter link (or `safesearch:false` in the search call) shows them. It is a word-list heuristic, not a classifier.
* **User weights**: no paid placement, no advertising, no boosted sites. The only fixed weights are the source weights on the results page (index 1.0, bookmark 0.95, directory 0.9, history 0.85) when the own index has hits; each source is first normalized to its best hit.
* **Explanations**: every own-index result lists why it ranked: matched fields, exact phrase, freshness date, links from indexed pages, corrected spelling, spam warning.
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
* **Synonyms**: a small static list is not used yet; prefix and stemming cover word forms (stories/story, running/run, programming/program).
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
* **Crawler**: websites to crawl, Start crawl (or Continue crawl when a saved queue exists; the button also continues a saved queue with an empty address box), Stop crawler, Recrawl due pages, Refresh, automatic recrawl toggle, crawl limits (pages per run, link depth, pages per website, websites per crawl, queue limit, delay between requests) with Save limits.
* **Test ranking**: run any query against the index; shows result count, time, spelling correction, score, highlighted snippet, explanation and spam warnings; suggestions while typing; "Open in Satine" opens the full results page in a new tab.
* **Indexed pages**: newest 100 pages with category, language, word count and metadata flag; Recrawl and Remove per page (Remove asks for confirmation and removes the page, its queue entries and marks it removed).
* **Crawl history**: last 12 entries (newest first) with time, status, URL and note.
* **Ranking signals and index health**: the exact signal list and counts (vocabulary, average words, spam-flagged, adult pages, metadata-only, duplicates).
* **Clear index**: removes all indexed pages, the queue and crawl history after a confirmation; settings, bookmarks, browser history and the built-in directory are not touched.

`status()` fields back every number. While a crawl runs the dashboard refreshes every 0.9 s. Nothing in the dashboard is reachable from web content: all IPC channels check `isTrustedSender(event)` (main frame of the Satrine UI file only).

## 9. Data files, configuration and privacy

Location: `path.join(USER_DATA_DIR, 'search')`

* Windows installer: `%APPDATA%\Satrine\search\`
* Portable: `<PortableRoot>\SatrineData\search\`
* Tests and custom setups: `SATRINE_USER_DATA` environment variable.

| File | Content |
| --- | --- |
| `pages.json` | Indexed pages (full documents and metadata) |
| `pages.json.bak` | Backup copy taken before the first overwrite |
| `state.json` | Configuration, crawl queue, seen URLs with states, crawl history, statistics, host policies |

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
| `satineStatus()` | `satine:status` | `{ ok, running, queue, workers, indexed, discovered, crawled, failed, skipped, changed, robotsBlocked, noindexSkipped, needsJs, duplicates, domains, hostsCrawled, storageBytes, lastCrawlAt, lastRunMs, pagesPerMinute, bytesCrawled, runs, lastError, recoveredFromBackup, config, quality, rankingSignals, pages, pageCount, history, hosts }` |
| `satineCrawl(urls)` | `satine:crawl` | `{ ok, running, queue, added, rejected }` |
| `satineStop()` | `satine:stop` | `{ ok, stopping, running }` |
| `satineRecrawlDue()` | `satine:recrawlDue` | `{ ok, queued, running }` |
| `satineRecrawlPage(url)` | `satine:recrawlPage` | `{ ok, queued }` or `{ ok:false, error }` |
| `satineRemovePage(url)` | `satine:removePage` | `{ ok, removed, indexed }` |
| `satineClearIndex(forgetSeen)` | `satine:clearIndex` | `{ ok, indexed: 0 }` |
| `satineSetConfig(patch)` | `satine:setConfig` | `{ ok, config }` |
| `satineSearch(query, { category, time, safesearch, limit })` | `satine:search` | `{ ok, query, operators, results, total, didYouMean, correctedFrom, related, tookMs, indexedPages, empty }` |
| `satineSuggest(prefix)` | `satine:suggest` | `{ ok, suggestions }` |

Each result: `{ url, title, host, breadcrumb, description, snippet, snippetHtml, date, updatedAt, crawledAt, category, fileType, lang, wordCount, metadataOnly, score, matched, spam, explanation, source, badge }`.

Protocol URLs: `satine://search/` (also `?q=`, `cat=web|docs|news|dev|academic`, `time=any|day|week|month|year`, `safe=0`).

Module API (`lib/search/engine.js`): `new SearchEngine({ dir, config, allowLoopback, logger, fetchImpl, now })` with `addSeeds`, `start({urls})`, `stop`, `status`, `search`, `suggest`, `evaluate(judgments)`, `recrawlDue`, `enqueueRecrawl`, `deletePage`, `clearIndex`, `setConfig`, `schedulerStart`, `schedulerStop`, `recover` via load.

## 11. Search quality evaluation

`engine.evaluate([{ query, relevant: [urls] }])` returns `{ queries, precisionAt10, mrr, ndcgAt10, avgMs, details }` where each detail has `{ query, precisionAt10, mrr, ndcgAt10, ms, hits, top }`.

Measured in `test/search-engine.test.mjs` on the local test website (4 judged queries, 1 relevant page each): MRR 1.0, NDCG@10 1.0, P@10 0.1 (one relevant page per query; P@10 divides by 10).

The evaluation function is available to the unit tests and to code; there is **no Search Quality dashboard screen** in this release (see section 12). The dashboard test box shows real per-query results, scores and explanations, which is the manual quality check.

These numbers come from a controlled local test site and show that the ranking works; they are **not** a comparison with Google, Bing or DuckDuckGo, and no such claim is made.

### Performance measurements (real, this release)

| Measurement | Result |
| --- | --- |
| Unit test suite (`npm run test:unit`, includes a real crawl of a 13-page local site) | 123 tests, 123 passed |
| Local test crawl (13 indexed pages, robots.txt, sitemap, retry with backoff) | ~4.6 s (includes 2 retry waits of 0.5 s and 1.0 s) |
| Synthetic index benchmark (500 pages × ~250 words, temp folder, Node 24, Windows) | build 155.6 ms, `pages.json` 988.2 KB |
| Search latency on the synthetic index (15 query shapes × 10 rounds, includes scoring, snippet, explanation) | average 2.33 ms; repeated single query 1.01 ms/query; worst first search 60.3 ms (JIT warm-up) |
| Satine E2E (`npm run test:satine`, real app, local site of 5 pages) | 9/9 steps, crawl + index + search + views + restart + clear |

The synthetic benchmark has a small vocabulary and is optimistic for real text. The practical local
limit of the JSON + in-memory index is about **20,000–50,000 pages** on a typical desktop (search
stays fast; saving `pages.json` after each crawl batch takes longer as the file grows to tens of MB).

## 12. What is not built (and what it needs)

| Feature | State | Needed to build it |
| --- | --- | --- |
| Semantic vector search, entity recognition, synonym lists | Not built | Embedding model, vector store (local: sqlite-vec/FAISS; hosted: Qdrant/pgvector); ranking fusion |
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
| Up to 50k pages | This desktop engine (JSON + memory), one machine | $0 (runs on the user's PC) |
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

* `test/search-engine.test.mjs` — 15 tests: text helpers, URL rules/traps, robots.txt, HTML and
  sitemap parsing, every operator, a real crawl of a local HTTP site (robots.txt, sitemap, redirects,
  duplicates, noindex, JS-only pages, PDF metadata, 404, 503 retry recovery, spam, adult, language,
  change detection, recrawl, delete, clear, persistence, backup recovery from a corrupt JSON file,
  per-host/depth/delay limits, evaluation metrics, merge weights, results page, robots.txt on
  redirects (same and other website), removal of withdrawn pages on recrawl, robots.txt re-read
  after its TTL, protected robots.txt (403), a stopped crawl queue that continues after a restart,
  and a source scan confirming no public search engine is used for search in `lib/search` —
  `urls.js` has a classification list of host names (news, docs, academic, government, …) for page
  categories; `scholar.google.com` appears there only as a label for academic pages and is never
  contacted by Satine for search).
* `test/satine-e2e.mjs` — 9 steps against the real app (dev or packaged): first run, settings row,
  dashboard empty state, real local crawl, test search with highlight/explanation/typo/filter/
  suggestion, results page views and typo link, remove + recrawl, restart persistence, clear index.
* Existing suites (`test/unit.test.mjs`, `test/advanced.test.mjs`, `test/quick-links.test.mjs`,
  `test/advanced-e2e.mjs`, `test/e2e.mjs`) still pass; see `docs/TESTING.md` for counts and hashes.

## 16. Configuration example and commands

```powershell
# development
npm start                      # run the app from source
npm run test:unit              # 123 unit tests (includes search-engine.test.mjs)
npm run test:satine            # 9-step Satine E2E against the dev app
$env:SATRINE_E2E_EXE = "C:\path\to\win-unpacked\Satrine Browser.exe"; npm run test:satine   # packaged build
npm run dist                   # NSIS installer
npm run portable               # unpacked portable folder
npm run standalone             # single-file portable exe
```

Dashboard crawl example: open Settings → Satine index and crawler → Open Satine Dashboard → type
`https://docs.python.org/3/` in "Websites to crawl" → Start crawl.

Query examples: `saturn rings guide`, `"popular programming language"`, `python -java`,
`filetype:pdf manual`, `site:docs.python.org asyncio`, `intitle:release`, `inurl:tutorial`,
`after:2026-01-01 telescope`, `lang:es receta`, `pyhton guide` (typo correction), `satine://search/?q=telescope&cat=news`.

## 17. Roadmap (next milestones)

1. **Phase 2 completion**: saved searches and alerts (local store), region filter, synonym list, a forms-only advanced search builder, JavaScript rendering option off by default.
2. **Phase 3 categories**: media/document metadata indexes on the same crawler (images from `og:image` with source/licence labels, video page metadata, RSS/news feeds), document text extraction in a sandboxed worker, scholarly metadata via open APIs under their terms.
3. **Phase 4 AI**: retrieval-augmented answers that quote indexed passages with clickable citations, "not enough indexed data" answers when coverage is low, optional user-configured model provider.
4. **Phase 5 scale and platform**: HTTP search API with keys/quotas, distributed crawling queue, sharded index storage, replication and backups, monitoring, load tests.
5. **Phase 6 release**: default engine settings, Easy/Standard/Advanced mode polish, security and privacy review, accessibility audit, installer validation.
