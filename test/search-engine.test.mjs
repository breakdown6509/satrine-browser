// Satine Search engine tests: text helpers, URL rules, robots.txt, HTML extraction, sitemaps,
// query operators, a real crawl of a local test website, ranking, typo correction, filters,
// persistence and recovery, recrawl, removal and ranking evaluation.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../lib/search/text.js');
const U = require('../lib/search/urls.js');
const R = require('../lib/search/robots.js');
const H = require('../lib/search/html.js');
const Q = require('../lib/search/query.js');
const { SearchEngine, SCHEMA_VERSION } = require('../lib/search/engine.js');
const SN = require('../lib/search/synonyms.js');
const { buildHealth } = require('../lib/search/health.js');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const tempDirs = [];
function makeDir(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `satine-search-${tag}-`));
  tempDirs.push(dir);
  return dir;
}
const engines = [];
const engineOf = (opts) => { const e = new SearchEngine(opts); engines.push(e); return e; };
test.after(() => {
  for (const e of engines) { try { e.close(); } catch (_) { /* ignore */ } }
  for (const dir of tempDirs) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* ignore */ } }
});

async function waitCrawl(engine, timeout = 30000) {
  const started = Date.now();
  while (engine._running) {
    if (Date.now() - started > timeout) throw new Error('Crawl did not finish in time');
    await sleep(25);
  }
  if (engine._runPromise) await engine._runPromise;
}

// --------------------------------------------------------------------------- test website

function pageText(topic, extra = '') {
  return `${topic} ${extra} This page explains the topic in clear words for readers who want to learn more. `
    + 'It covers the basics, useful examples and common questions. Readers can follow the steps and try them alone. '
    + 'The page is part of a small test website used to check that the Satine crawler, index and ranking work.';
}

function htmlPage({ title = '', head = '', body = '', lang = '' } = {}) {
  return `<!doctype html><html${lang ? ` lang="${lang}"` : ''}><head><meta charset="utf-8"><title>${title}</title>${head}</head><body>${body}</body></html>`;
}

const hits = new Map();
const hitTimes = new Map();
const flaky = { count: 0 };
let ORIGIN = '';
let server = null;
let changedBody = 'First version of the changing page about rivers, mountains and quiet forests.';
const published = new Date(Date.now() - 3 * 86400000).toISOString();

const pythonBody = `<h1>Python Guide</h1><p>${pageText('Python programming', 'Python is a popular programming language. This Python guide shows how to write clean Python code and use Python lists. The Python language runs on many computers.')}</p><p><a href="/guide/robots">Robots guide</a> <a href="/linked">Aquarium page</a></p>`;
const pythonHtml = htmlPage({ title: 'Python Guide: Learn Python Programming', head: '<meta name="description" content="A friendly Python guide for beginners who want to learn Python programming.">', body: pythonBody });

function route(pathname) {
  switch (pathname) {
    case '/robots.txt':
      return [200, 'text/plain', `User-agent: *\nDisallow: /private/\nAllow: /private/public-note\nCrawl-delay: 0\nSitemap: ${ORIGIN}/sitemap.xml\n`];
    case '/sitemap.xml':
      return [200, 'application/xml', `<?xml version="1.0"?><urlset><url><loc>${ORIGIN}/guide/sitemap-page</loc></url><url><loc>${ORIGIN}/private/vault</loc></url></urlset>`];
    case '/':
      return [200, 'text/html', htmlPage({
        title: 'Saturn Test Site',
        head: '<meta name="description" content="A small test website for the Satine search engine.">',
        body: `<h1>Welcome to the Saturn Test Site</h1><p>${pageText('Astronomy and aquariums', 'This test website talks about astronomy, aquariums and gardening.')}</p>
          <nav><a href="/guide/python">Python guide</a> <a href="/guide/robots">Robots guide</a> <a href="/old">Old guide address</a>
          <a href="/dup">Duplicated guide</a> <a href="/noindex">Hidden page</a> <a href="/js-app">App page</a> <a href="/broken">Broken page</a>
          <a href="/spam">Cheap watches</a> <a href="/article/space">Space article</a> <a href="/docs/manual.pdf">Manual PDF</a>
          <a href="/flaky">Flaky page</a> <a href="/private/secret">Secret</a> <a href="/private/public-note">Public note</a>
          <a href="/es/receta">Receta</a> <a href="/adult">After hours</a> <a href="/changed">Changing page</a> <a href="/linked">Linked page</a>
          <a href="https://example.invalid/external">External site</a> <a href="/guide/python#team">Team section</a></nav>
          <script>var hidden = "scriptwordsshouldneverbeindexed";</script>`,
      })];
    case '/guide/python':
      return [200, 'text/html', pythonHtml];
    case '/dup':
      return [200, 'text/html', pythonHtml];
    case '/guide/robots':
      return [200, 'text/html', htmlPage({ title: 'Robots Guide for Web Crawlers', body: `<h1>Robots Guide</h1><p>${pageText('Web crawlers', 'A crawler reads the robots.txt rules before it fetches pages. A polite crawler waits between requests.')}</p>` })];
    case '/linked':
      return [200, 'text/html', htmlPage({ title: 'Aquarium Care for Beginners', body: `<h1>Aquarium care</h1><p>${pageText('Aquarium fish care', 'An aquarium needs clean water, the right food and a calm place for fish.')} See also <a href="/guide/python">Python guide</a>.</p>` })];
    case '/old':
      return [302, 'text/html', '', { Location: '/guide/python' }];
    case '/noindex':
      return [200, 'text/html', htmlPage({ title: 'Hidden Page', head: '<meta name="robots" content="noindex, nofollow">', body: '<p>This page asks search engines not to index it. Hidden text about zebras.</p>' })];
    case '/js-app':
      return [200, 'text/html', htmlPage({ title: 'JavaScript App', body: '<div id="root"></div><noscript>You need to enable JavaScript to run this app.</noscript><script src="/bundle-1.js"></script><script src="/bundle-2.js"></script>' })];
    case '/broken':
      return [404, 'text/html', htmlPage({ title: 'Not found', body: '<p>Not found</p>' })];
    case '/flaky':
      flaky.count += 1;
      if (flaky.count < 3) return [503, 'text/plain', 'Busy, try again soon'];
      return [200, 'text/html', htmlPage({ title: 'Flaky Page Recovered', body: `<p>${pageText('Flaky page recovered', 'The flaky server answered after the crawler tried again.')}</p>` })];
    case '/spam':
      return [200, 'text/html', htmlPage({ title: 'Casino Watches Cheap Watches Casino', body: `<p>${'casino watches cheap watches casino watches cheap '.repeat(24)}</p>` })];
    case '/article/space':
      return [200, 'text/html', htmlPage({
        title: 'Space Telescope Finds New Exoplanet',
        head: `<meta property="article:published_time" content="${published}"><script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"Space Telescope Finds New Exoplanet"}</script>`,
        body: `<article><h1>New exoplanet found</h1><p>${pageText('Space telescope exoplanet discovery', 'A space telescope found a new exoplanet near a distant star. Astronomers will study the exoplanet atmosphere next.')}</p></article>`,
      })];
    case '/docs/manual.pdf':
      return [200, 'application/pdf', '%PDF-1.4 test document without readable text'];
    case '/es/receta':
      return [200, 'text/html', htmlPage({ title: 'Receta de paella valenciana', lang: 'es', body: '<p>La receta de la paella valenciana es para los amigos y las familias. Con el arroz y los ingredientes del mercado, una comida en la casa es la mejor. Para la paella se necesita tiempo y una buena sartén. La receta está en esta página para todos.</p>' })];
    case '/adult':
      return [200, 'text/html', htmlPage({ title: 'After Hours Porn Videos', body: `<p>${pageText('After hours porn videos collection', 'Adult content page used only for the SafeSearch test.')}</p>` })];
    case '/changed':
      return [200, 'text/html', htmlPage({ title: 'Changing Page About Rivers', body: `<p>${changedBody} ${pageText('Rivers and mountains')}</p>` })];
    case '/private/public-note':
      return [200, 'text/html', htmlPage({ title: 'Public Note In A Private Folder', body: `<p>${pageText('Public note', 'This page is allowed by the longer Allow rule in robots.txt.')}</p>` })];
    case '/private/secret':
      return [200, 'text/html', htmlPage({ title: 'Secret Page', body: '<p>Secret text that must never be fetched or indexed.</p>' })];
    case '/private/vault':
      return [200, 'text/html', htmlPage({ title: 'Vault Page', body: '<p>Vault text that must never be fetched or indexed.</p>' })];
    case '/guide/sitemap-page':
      return [200, 'text/html', htmlPage({ title: 'Sitemap Discovery Page', body: `<p>${pageText('Sitemap discovery', 'This page was found through the sitemap file, not through a link.')}</p>` })];
    case '/delay-a':
      return [200, 'text/html', htmlPage({ title: 'Rivers And Valleys', body: '<p>Rivers flow through green valleys and carry fresh water to the wide sea. Farmers use river water for their fields in summer.</p>' })];
    case '/delay-b':
      return [200, 'text/html', htmlPage({ title: 'Baking Bread At Home', body: '<p>Baking bread at home needs flour, warm water, yeast and a hot oven. Fresh bread smells wonderful in the morning kitchen.</p>' })];
    case '/delay-c':
      return [200, 'text/html', htmlPage({ title: 'Stars In The Night Sky', body: '<p>Stars shine at night above the quiet hills. Small telescopes help people watch bright planets and distant moons.</p>' })];
    case '/limit':
      return [200, 'text/html', htmlPage({ title: 'Limit Root', body: `<p>${pageText('Limit test root')}</p><a href="/limit/a">A</a> <a href="/limit/b">B</a> <a href="/limit/c">C</a> <a href="/limit/d">D</a>` })];
    case '/limit/a': case '/limit/b': case '/limit/c': case '/limit/d':
      return [200, 'text/html', htmlPage({ title: `Limit sub page ${pathname.slice(-1)}`, body: `<p>${pageText('Limit test sub page')}</p>` })];
    default:
      return null;
  }
}

test.before(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const pathname = u.pathname;
    hits.set(pathname, (hits.get(pathname) || 0) + 1);
    if (pathname !== '/robots.txt' && pathname !== '/sitemap.xml') {
      if (!hitTimes.has(pathname)) hitTimes.set(pathname, []);
      hitTimes.get(pathname).push(Date.now());
    }
    const found = route(pathname);
    if (!found) { res.writeHead(404, { 'content-type': 'text/html' }); res.end(htmlPage({ title: 'Not found', body: '<p>Not found</p>' })); return; }
    const [status, type, body, extra] = found;
    res.writeHead(status, { 'content-type': type, ...(extra || {}) });
    res.end(body);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  ORIGIN = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); });

// --------------------------------------------------------------------------- helper tests

test('Satine text helpers: tokenize, stem, language, typos, fingerprints and snippets', () => {
  assert.deepEqual(T.tokenize('The Quick Brown Foxes are Running!'), ['quick', 'brown', 'fox', 'run']);
  assert.equal(T.stem('stories'), 'story');
  assert.equal(T.stem('programming'), 'program');
  assert.equal(T.stem('calling'), 'call');
  assert.equal(T.stem('stopped'), 'stop');
  assert.equal(T.detectLanguage('This is a guide for the reader and it is part of the page with more words in it.', ''), 'en');
  assert.equal(T.detectLanguage('La receta de la paella es para los amigos y las familias con el arroz de la casa.', ''), 'es');
  assert.equal(T.detectLanguage('short text', ''), '');
  assert.equal(T.detectLanguage('whatever words here', 'fr-CA'), 'fr');
  assert.equal(T.editDistance('pyhton', 'python', 2), 2);
  assert.equal(T.editDistance('python', 'python', 0), 0);
  assert.ok(T.editDistance('abcdef', 'ghijkl', 2) > 2, 'far words are cut at the limit');
  const a = T.simhash(T.tokenize('the quick brown fox jumps over the lazy dog again and again'));
  const b = T.simhash(T.tokenize('the quick brown fox jumps over the lazy dog again and again'));
  const c = T.simhash(T.tokenize('completely different words about oceans, ships and sailing boats'));
  assert.equal(T.hammingHex(a, b), 0);
  assert.ok(T.hammingHex(a, c) > 6);
  const snip = T.makeSnippet('Gardening is fun. An aquarium needs clean water and the right food for fish.', ['aquarium'], []);
  assert.match(snip.html, /<mark>aquarium<\/mark>/);
  assert.equal(T.escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
});

test('Satine URL rules: normalization, tracking parameters, crawl traps, file types and priority', () => {
  assert.equal(U.normalizeUrl('HTTPS://Example.COM:443/a//b/?utm_source=x&b=2&a=1#part'), 'https://example.com/a/b?a=1&b=2');
  assert.equal(U.normalizeUrl('example.com/path'), '', 'a bare host needs a scheme first');
  assert.equal(U.normalizeUrl('http://example.com/page?phpsessid=abc'), 'http://example.com/page');
  assert.equal(U.normalizeUrl('javascript:alert(1)'), '');
  assert.equal(U.normalizeUrl('file:///C:/Windows/win.ini'), '');
  assert.equal(U.normalizeUrl('http://user:pass@example.com/'), '', 'addresses with a password are refused');
  assert.equal(U.normalizeUrl('https://example.com/photo.jpg'), '', 'binary files are not crawled as pages');
  assert.equal(U.normalizeUrl('https://example.com/shop?p=1&p=2&q=3&r=4&s=5&t=6&u=7&v=8&w=9&x=10&y=11&z=12&zz=13'), '', 'too many query parameters');
  assert.equal(U.normalizeUrl('https://example.com/a/a/a/a'), '', 'repeated path segments are a crawl trap');
  assert.equal(U.normalizeUrl('https://example.com/calendar/20260101120000'), '', 'long digit runs are a crawl trap');
  assert.equal(U.normalizeUrl('relative/page.html', 'https://example.com/docs/index.html'), 'https://example.com/docs/relative/page.html');
  assert.equal(U.fileTypeOf('https://example.com/files/Manual.PDF'), 'pdf');
  assert.equal(U.isDocFileType('docx'), true);
  assert.equal(U.priorityOf('https://www.bbc.com/news/story').className, 'news');
  assert.equal(U.priorityOf('https://www.nasa.gov/missions').className, 'gov');
  assert.equal(U.priorityOf('https://web.mit.edu/course').className, 'edu');
  assert.equal(U.priorityOf('https://docs.python.org/3/').className, 'docs');
  assert.equal(U.priorityOf('https://en.wikipedia.org/wiki/Saturn').className, 'reference');
  assert.equal(U.priorityOf('https://shop.example.com/store/item').className, 'business');
  assert.equal(U.priorityOf('https://example.com/about').className, 'general');
  assert.equal(U.priorityOf('https://www.bbc.com/news/story').rank > U.priorityOf('https://example.com/about').rank, true, 'news ranks above general pages');
  assert.equal(U.classifyPage({ url: 'https://example.com/files/report.pdf', fileType: 'pdf' }), 'docs');
  assert.equal(U.classifyPage({ url: 'https://www.bbc.com/news/story' }), 'news');
  assert.equal(U.classifyPage({ url: 'https://web.mit.edu/course' }), 'academic');
  assert.equal(U.classifyPage({ url: 'https://docs.python.org/3/' }), 'dev');
  assert.equal(U.classifyPage({ url: 'https://example.com/x', schemaTypes: ['NewsArticle'] }), 'news');
  assert.equal(U.hostMatches('docs.example.com', 'example.com'), true);
  assert.equal(U.hostMatches('notexample.com', 'example.com'), false);
});

test('Satine robots.txt: groups, longest match, wildcards, crawl-delay and sitemaps', () => {
  const text = [
    'User-agent: *', 'Disallow: /private/', 'Allow: /private/ok', 'Disallow: /*.zip$', 'Crawl-delay: 2', 'Sitemap: https://example.com/sitemap.xml',
    '', 'User-agent: SatrineSearchBot', 'Disallow: /bot-only/', 'Crawl-delay: 5',
  ].join('\n');
  assert.equal(R.robotsAllows(text, 'https://example.com/page'), true);
  assert.equal(R.robotsAllows(text, 'https://example.com/private/x'), true, 'the named crawler group wins over the * group');
  assert.equal(R.robotsAllows(text, 'https://example.com/bot-only/x'), false);
  const parsed = R.parseRobots(text, 'satrinesearchbot');
  assert.equal(parsed.crawlDelay, 5);
  assert.deepEqual(parsed.sitemaps, ['https://example.com/sitemap.xml']);
  const star = R.parseRobots(text, 'otherbot');
  assert.equal(R.isAllowed(star, '/private/x'), false);
  assert.equal(R.isAllowed(star, '/private/ok/page'), true, 'the longer Allow rule wins');
  assert.equal(R.isAllowed(star, '/files/a.zip'), false, 'wildcard and end anchor match');
  assert.equal(R.isAllowed(star, '/files/a.zip.txt'), true);
  assert.equal(star.crawlDelay, 2);
  assert.equal(R.isAllowed(R.parseRobots(''), '/anything'), true, 'no robots file means all pages are allowed');
  assert.equal(R.isAllowed(R.parseRobots('User-agent: *\nDisallow:'), '/anything'), true);
});

test('Satine HTML extraction: title, meta, canonical, noindex, links, dates, JSON-LD and JavaScript pages', () => {
  const html = `<!doctype html><html lang="en-GB"><head><title>  Saturn &amp; Moons  </title>
    <meta name="description" content="Facts about Saturn and its moons.">
    <meta name="robots" content="noindex, nofollow">
    <link rel="canonical" href="https://example.com/canonical-page">
    <meta property="article:published_time" content="2026-11-01T10:00:00Z">
    <style>.x { color: red; }</style><script>var secret = "never visible";</script></head>
    <body><h1>Saturn</h1><h2>Moons</h2><p>Saturn has many moons. Titan is the largest moon of Saturn.</p>
    <a href="/other?a=1&amp;b=2">Other page</a><a href="javascript:alert(1)">Bad</a><a href="/nofollow" rel="nofollow">No follow</a>
    <img src="/a.png" alt="Saturn"><!-- a comment about comments --></body></html>`;
  const page = H.extractPage(html, 'https://example.com/planets/saturn');
  assert.equal(page.title, 'Saturn & Moons');
  assert.equal(page.description, 'Facts about Saturn and its moons.');
  assert.equal(page.lang, 'en');
  assert.equal(page.noindex, true);
  assert.equal(page.nofollow, true);
  assert.equal(page.canonical, 'https://example.com/canonical-page');
  assert.deepEqual(page.headings, ['Saturn', 'Moons']);
  assert.match(page.text, /Titan is the largest moon/);
  assert.ok(!page.text.includes('never visible'), 'script text is not indexed');
  assert.ok(!page.text.includes('color: red'), 'style text is not indexed');
  assert.ok(!page.text.includes('a comment about comments'));
  assert.deepEqual(page.links.map((l) => l.url), ['https://example.com/other?a=1&b=2', 'https://example.com/nofollow']);
  assert.equal(page.links[1].nofollow, true);
  assert.equal(page.images, 1);
  assert.equal(new Date(page.publishedAt).toISOString().slice(0, 10), '2026-11-01');
  assert.equal(H.parseDate('1985-01-01'), 0, 'dates before 1990 are ignored');
  assert.equal(H.parseDate('not a date'), 0);

  const news = H.extractPage('<script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-10-05T08:00:00Z"}</script><p>' + 'News text here. '.repeat(12) + '</p>', 'https://example.com/n/1');
  assert.deepEqual(news.schemaTypes, ['NewsArticle']);
  assert.equal(new Date(news.publishedAt).toISOString().slice(0, 10), '2026-10-05');

  const js = H.extractPage('<div id="root"></div><noscript>You need JavaScript</noscript><script src="/a.js"></script>', 'https://example.com/app');
  assert.equal(js.jsRequired, true);
  assert.equal(H.extractPage('<p>Hello world, this is a normal short page with enough text to read.</p>', 'https://example.com/s').jsRequired, false);
});

test('Satine sitemap parsing: urlset and sitemap index', () => {
  const set = H.parseSitemap(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url><loc>https://example.com/a</loc><lastmod>2026-01-01</lastmod></url>
    <url><loc> https://example.com/b?utm_source=x&amp;x=1 </loc></url></urlset>`);
  assert.equal(set.type, 'urlset');
  assert.deepEqual(set.urls.map((u) => u.loc), ['https://example.com/a', 'https://example.com/b?x=1']);
  assert.equal(set.urls[0].lastmod, '2026-01-01');
  const index = H.parseSitemap('<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap><sitemap><loc>https://example.com/s2.xml</loc></sitemap></sitemapindex>');
  assert.equal(index.type, 'index');
  assert.deepEqual(index.sitemaps, ['https://example.com/s1.xml', 'https://example.com/s2.xml']);
});

test('Satine query parser: every documented operator', () => {
  const q = Q.parseQuery('"exact phrase" python -java +tutorial site:docs.python.org -site:bad.example filetype:pdf intitle:guide inurl:learn before:2026-06-01 after:2025-01-01 lang:en');
  assert.equal(q.alternativesCount, 1);
  assert.equal(q.raw.includes('"exact phrase"'), true);
  const a = q.alternatives[0];
  assert.deepEqual(a.phrases, ['exact phrase']);
  assert.ok(a.terms.includes('python'));
  assert.ok(a.terms.includes('tutorial'));
  assert.equal(a.terms.includes('java'), false, 'an excluded word is not a plain search word');
  assert.ok(a.required.includes('tutorial'));
  assert.deepEqual(a.excluded, ['java']);
  assert.deepEqual(a.site, ['docs.python.org']);
  assert.deepEqual(a.excludeSites, ['bad.example']);
  assert.deepEqual(a.filetype, ['pdf']);
  assert.deepEqual(a.intitle, ['guide']);
  assert.deepEqual(a.inurl, ['learn']);
  assert.equal(a.lang, 'en');
  assert.equal(a.after, Date.UTC(2025, 0, 1));
  assert.equal(a.before, Date.UTC(2026, 5, 1, 23, 59, 59, 999), 'before: includes the whole named day');
  assert.equal(Q.dateBound('2025', 'after'), Date.UTC(2025, 0, 1));
  assert.equal(Q.dateBound('2025-03', 'before'), Date.UTC(2025, 3, 1) - 1);
  assert.equal(Q.dateBound('bad', 'after'), 0);
  assert.ok(q.operators.includes('site') && q.operators.includes('filetype') && q.operators.includes('intitle') && q.operators.includes('inurl') && q.operators.includes('lang') && q.operators.includes('phrase'));
  const or = Q.parseQuery('python OR rust');
  assert.equal(or.alternativesCount, 2, 'OR splits the query in two groups');
  assert.deepEqual(or.alternatives[0].terms, ['python']);
  assert.deepEqual(or.alternatives[1].terms, ['rust']);
  assert.ok(or.operators.includes('OR'));
  const siteOr = Q.parseQuery('python site:example.com OR rust site:other.example');
  assert.deepEqual(siteOr.alternatives[0].site, ['example.com']);
  assert.deepEqual(siteOr.alternatives[1].site, ['other.example']);
  assert.equal(Q.parseQuery('   ').isEmpty, true);
  assert.equal(Q.parseQuery('site:example.com').isEmpty, false, 'a site filter alone is a valid query');
  assert.equal(Q.parseQuery('time 10:30').alternatives[0].terms.includes('time'), true, 'a colon that is not an operator stays text');
  assert.deepEqual(Q.parseQuery('time 10:30').operators, []);
  assert.equal(Q.parseQuery('"unclosed phrase').alternatives[0].terms.includes('unclosed'), true);
  assert.equal(Q.parseQuery('x'.repeat(400)).raw.length, Q.MAX_QUERY_LENGTH);
  const desc = Q.describeQuery(Q.parseQuery('python site:example.com before:2026-01-01'));
  assert.ok(desc.some((d) => d.includes('only on example.com')));
  assert.ok(desc.some((d) => d.includes('before 2026-01-01')));
});

// --------------------------------------------------------------------------- crawl + index

test('Satine crawler crawls a real local website: robots.txt, sitemap, links, redirects, duplicates and errors', async () => {
  const dir = makeDir('crawl');
  const engine = engineOf({ dir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxPagesPerHost: 50, maxHosts: 1, maxDepth: 3, recrawlIntervalMinutes: 30 } });
  const added = engine.addSeeds([`${ORIGIN}/`, 'not a url', 'ftp://example.com/file', `${ORIGIN}/photo.jpg`]);
  assert.equal(added.added, 1);
  assert.equal(added.rejected.length, 3, 'bad addresses, non-web schemes and binary files are refused');
  const started = engine.start();
  assert.equal(started.running, true);
  await waitCrawl(engine);

  const docs = engine.docs;
  const has = (p) => docs.has(`${ORIGIN}${p}`);
  for (const p of ['/', '/guide/python', '/guide/robots', '/linked', '/article/space', '/spam', '/es/receta', '/adult', '/changed', '/private/public-note', '/guide/sitemap-page', '/docs/manual.pdf', '/flaky']) {
    assert.equal(has(p), true, `${p} should be indexed`);
  }
  // robots.txt: private pages are never fetched, even when a sitemap or link points at them.
  assert.equal(hits.get('/private/secret') || 0, 0, 'a disallowed linked page is never requested');
  assert.equal(hits.get('/private/vault') || 0, 0, 'a disallowed sitemap page is never requested');
  assert.equal(engine.seen.get(`${ORIGIN}/private/secret`).reason, 'robots');
  assert.equal(engine.stats.robotsBlocked >= 2, true);
  // noindex, JavaScript-only pages, duplicates and redirects.
  assert.equal(has('/noindex'), false);
  assert.equal(engine.seen.get(`${ORIGIN}/noindex`).reason, 'noindex');
  assert.equal(has('/js-app'), false);
  assert.equal(engine.seen.get(`${ORIGIN}/js-app`).reason, 'needs-js');
  assert.equal(has('/dup'), false, 'exact duplicate content is not indexed twice');
  assert.equal(engine.seen.get(`${ORIGIN}/dup`).reason, 'duplicate');
  assert.equal(engine.seen.get(`${ORIGIN}/old`).state, 'redirect');
  assert.equal(engine.seen.get(`${ORIGIN}/old`).note, `Redirects to ${ORIGIN}/guide/python`);
  assert.equal(engine.seen.get(`${ORIGIN}/broken`).state, 'failed');
  assert.match(engine.seen.get(`${ORIGIN}/broken`).note, /HTTP 404/);
  assert.equal(has('/broken'), false);
  assert.equal(has('/flaky'), true, 'a 503 page is retried and indexed when it recovers');
  assert.equal(flaky.count, 3, 'the crawler tried the flaky page three times');
  assert.equal(engine.seen.get('https://example.invalid/external'), undefined, 'external websites are skipped when maxHosts is reached');
  // Document, language, category and spam fields.
  const pdf = docs.get(`${ORIGIN}/docs/manual.pdf`);
  assert.equal(pdf.fileType, 'pdf');
  assert.equal(pdf.metadataOnly, true);
  assert.equal(pdf.category, 'docs');
  assert.match(pdf.title, /PDF document/);
  assert.equal(docs.get(`${ORIGIN}/es/receta`).lang, 'es');
  assert.equal(docs.get(`${ORIGIN}/article/space`).category, 'news');
  assert.equal(docs.get(`${ORIGIN}/guide/python`).category, 'general');
  assert.ok(docs.get(`${ORIGIN}/spam`).spam.length >= 1, 'spam signals are recorded');
  assert.equal(docs.get(`${ORIGIN}/adult`).adult, true);
  assert.ok(docs.get(`${ORIGIN}/guide/python`).inLinks >= 1 || docs.get(`${ORIGIN}/guide/python`).hostInLinks >= 1, 'link counts are computed');
  // Crawl statistics are real and consistent.
  const st = engine.status();
  assert.equal(st.running, false);
  assert.equal(st.queue, 0);
  assert.equal(st.indexed, docs.size);
  assert.equal(st.discovered, engine.seen.size);
  assert.equal(st.domains, 1);
  assert.equal(st.failed >= 1, true);
  assert.equal(st.skipped >= 5, true);
  assert.ok(st.crawled >= docs.size);
  assert.ok(st.storageBytes > 0);
  assert.ok(st.lastCrawlAt > 0);
  assert.ok(st.history.length > 0);
  assert.ok(st.pages.some((p) => p.url === `${ORIGIN}/guide/python`));
  assert.equal(st.pages.every((p) => typeof p.wordCount === 'number'), true);
  assert.equal(st.rankingSignals.length >= 5, true);
  assert.equal(st.config.maxHosts, 1);
  assert.equal(st.workers.every((w) => w.state === 'idle'), true);
  assert.ok(st.quality.vocabulary > 20);

  // A second crawl of the same seed changes nothing and is recorded as unchanged.
  engine.config.maxPagesPerRun = 0; // keep the queue for a manual step: not used here
  engine.config.maxPagesPerRun = 80;
  engine._enqueue(`${ORIGIN}/guide/python`, { depth: 0, source: 'recrawl', force: true });
  engine.start();
  await waitCrawl(engine);
  assert.ok((docs.get(`${ORIGIN}/guide/python`).unchangedCount || 0) >= 1, 'unchanged pages are noticed');
});

test('Satine search: ranking, operators, filters, typo correction, SafeSearch and explanations', async () => {
  const dir = makeDir('search');
  const engine = engineOf({ dir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxPagesPerHost: 50, maxHosts: 1, maxDepth: 3 } });
  engine.addSeeds([`${ORIGIN}/`]);
  engine.start();
  await waitCrawl(engine);
  const urls = (res) => res.results.map((r) => r.url);
  const day = 86400000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);

  const py = engine.search('python guide');
  assert.equal(py.results[0].url, `${ORIGIN}/guide/python`);
  assert.equal(py.results[0].badge, 'Indexed page');
  assert.equal(py.results[0].source, 'Indexed page');
  assert.match(py.results[0].snippetHtml, /<mark>Python<\/mark>|py<mark>/i);
  assert.ok(py.results[0].explanation.some((line) => /title|headings|page text|address/.test(line)));
  assert.equal(py.results[0].breadcrumb[0], '127.0.0.1');
  assert.ok(py.tookMs >= 0 && typeof py.tookMs === 'number');
  assert.equal(py.indexedPages, engine.docs.size);

  // Exact phrase.
  const phrase = engine.search('"popular programming language"');
  assert.deepEqual(urls(phrase), [`${ORIGIN}/guide/python`]);
  assert.ok(phrase.results[0].explanation.some((l) => l.includes('exact phrase')));
  assert.equal(engine.search('"phrase that is not on any page"').total, 0);

  // Exclude, require, site and exclude-site.
  assert.equal(urls(engine.search('python -programming')).includes(`${ORIGIN}/guide/python`), false);
  assert.ok(urls(engine.search('guide +robots')).includes(`${ORIGIN}/guide/robots`));
  assert.ok(urls(engine.search(`python site:127.0.0.1`)).includes(`${ORIGIN}/guide/python`));
  assert.equal(engine.search(`python -site:127.0.0.1`).total, 0);
  assert.equal(engine.search('python site:nasa.gov').total, 0);

  // File type, title, address and language filters.
  assert.deepEqual(urls(engine.search('filetype:pdf manual')), [`${ORIGIN}/docs/manual.pdf`]);
  assert.ok(urls(engine.search('intitle:exoplanet')).includes(`${ORIGIN}/article/space`));
  assert.ok(urls(engine.search('inurl:receta')).includes(`${ORIGIN}/es/receta`));
  assert.ok(urls(engine.search('lang:es receta paella')).includes(`${ORIGIN}/es/receta`));
  assert.equal(urls(engine.search('lang:de receta paella')).includes(`${ORIGIN}/es/receta`), false);

  // Dates.
  assert.ok(urls(engine.search(`telescope after:${iso(Date.now() - 10 * day)}`)).includes(`${ORIGIN}/article/space`));
  assert.equal(engine.search(`telescope before:${iso(Date.now() - 20 * day)}`).total, 0);

  // OR groups.
  const orRes = engine.search('aquarium OR exoplanet');
  assert.ok(urls(orRes).includes(`${ORIGIN}/linked`));
  assert.ok(urls(orRes).includes(`${ORIGIN}/article/space`));

  // Categories (all from the same index).
  assert.equal(engine.search('python', { category: 'docs' }).total, 0);
  assert.deepEqual(urls(engine.search('manual', { category: 'docs' })), [`${ORIGIN}/docs/manual.pdf`]);
  assert.ok(urls(engine.search('telescope', { category: 'news' })).includes(`${ORIGIN}/article/space`));
  assert.equal(engine.search('telescope', { category: 'dev' }).total, 0);

  // Time filter and SafeSearch.
  assert.ok(urls(engine.search('telescope', { time: 'week' })).includes(`${ORIGIN}/article/space`));
  assert.equal(engine.search('telescope', { time: 'day' }).total, 0, 'the article is three days old');
  assert.equal(engine.search('porn videos collection').total, 0, 'SafeSearch hides adult pages by default');
  assert.ok(urls(engine.search('porn videos collection', { safesearch: false })).includes(`${ORIGIN}/adult`));

  // Typo correction and word prefixes.
  const typo = engine.search('pyhton guide');
  assert.equal(typo.results[0].url, `${ORIGIN}/guide/python`);
  assert.match(typo.didYouMean, /python/);
  assert.equal(typo.correctedFrom, 'pyhton guide');
  assert.ok(typo.results[0].explanation.some((l) => l.includes('corrected spelling')));
  assert.ok(urls(engine.search('telesco')).includes(`${ORIGIN}/article/space`), 'a word prefix finds the page');
  assert.ok(urls(engine.search('aquar fish')).includes(`${ORIGIN}/linked`), 'prefixes on several words work');

  // Spam pages can still be found, but are ranked down and labelled.
  const spam = engine.search('casino watches');
  assert.equal(spam.results[0].url, `${ORIGIN}/spam`);
  assert.ok(spam.results[0].spam.length >= 1);
  assert.ok(spam.results[0].explanation.some((l) => l.includes('Quality warning')));

  // No results, empty query, injection-safe raw text and related searches.
  const none = engine.search('zzzznonexistentword');
  assert.equal(none.total, 0);
  assert.equal(none.didYouMean, '');
  assert.equal(engine.search('').empty, true);
  const inj = engine.search('<script>alert(1)</script> python');
  assert.equal(inj.results.every((r) => !r.title.includes('<script>')), true);
  const space = engine.search('exoplanet telescope');
  assert.ok(Array.isArray(space.related));
  assert.ok(space.results[0].snippet.length > 0);
  assert.equal(space.results[0].date > 0, true);

  // Ranking evaluation helper.
  const report = engine.evaluate([
    { query: 'python guide', relevant: [`${ORIGIN}/guide/python`] },
    { query: 'aquarium fish care', relevant: [`${ORIGIN}/linked`] },
    { query: 'space telescope exoplanet', relevant: [`${ORIGIN}/article/space`] },
    { query: 'flaky page recovered', relevant: [`${ORIGIN}/flaky`] },
  ]);
  assert.equal(report.queries, 4);
  assert.ok(report.mrr >= 0.99, `mean reciprocal rank ${report.mrr}`);
  assert.ok(report.ndcgAt10 >= 0.95, `ndcg ${report.ndcgAt10}`);
  assert.ok(report.precisionAt10 >= 0.099, `precision at 10 ${report.precisionAt10}`);
  assert.equal(report.details.every((d) => d.hits >= 1), true, 'every test query finds a judged page');
  assert.equal(report.details.every((d) => d.top.length >= 1 && d.ms >= 0), true);
  assert.ok(report.avgMs >= 0);
  assert.equal(report.details.length, 4);
});

test('Satine index lives in a SQLite database: saves, reloads, backs up and recovers from a corrupt file', async () => {
  const dir = makeDir('store');
  const first = engineOf({ dir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxHosts: 1, maxDepth: 2 } });
  first.addSeeds([`${ORIGIN}/guide/python`]);
  first.start();
  await waitCrawl(first);
  const count = first.docs.size;
  assert.ok(count >= 2);
  const dbFile = path.join(dir, 'index.sqlite');
  assert.equal(fs.existsSync(dbFile), true, 'the pages are stored in index.sqlite');
  assert.equal(fs.existsSync(path.join(dir, 'pages.json')), false, 'no pages.json is written any more');
  assert.equal(fs.existsSync(path.join(dir, 'state.json')), true);
  assert.equal(fs.existsSync(`${dbFile}.bak`), true, 'a backup copy is kept before the database is changed again');
  // Inspect the database directly with Node's SQLite driver.
  const raw = new DatabaseSync(dbFile);
  const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
  assert.ok(tables.includes('pages') && tables.includes('meta'), 'the database has pages and meta tables');
  const rows = raw.prepare('SELECT COUNT(*) AS n FROM pages').get();
  assert.equal(Number(rows.n), count, 'one row per indexed page');
  const meta = raw.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get();
  assert.equal(Number(meta.value), SCHEMA_VERSION);
  const sample = JSON.parse(raw.prepare('SELECT data FROM pages WHERE url = ?').get(`${ORIGIN}/guide/python`).data);
  assert.equal(sample.title, 'Python Guide: Learn Python Programming');
  assert.equal(sample._fields, undefined, 'internal helper fields are not stored');
  assert.equal(raw.prepare('SELECT title, host, content_hash FROM pages WHERE url = ?').get(`${ORIGIN}/guide/python`).host, '127.0.0.1');
  raw.close();
  // Reload.
  const second = engineOf({ dir });
  assert.equal(second.docs.size, count);
  assert.equal(second.search('python guide').results[0].url, `${ORIGIN}/guide/python`, 'search works after a reload');
  assert.ok(second.status().storageBytes > 0);
  const health = second.status().health;
  assert.equal(health.status, 'healthy');
  assert.equal(health.database.engine, 'sqlite');
  assert.equal(health.database.integrity, 'ok');
  assert.ok(Array.isArray(health.checks) && health.checks.some((c) => c.id === 'database' && c.status === 'ok' && /SQLite database index\.sqlite/.test(c.detail)));
  assert.ok(health.checks.some((c) => c.id === 'integrity' && c.status === 'ok' && /PRAGMA integrity_check: ok/.test(c.detail)));
  // The first change of a filled database makes the backup copy, then clear the index.
  const cleared = second.clearIndex();
  assert.equal(cleared.indexed, 0);
  assert.equal(fs.existsSync(`${dbFile}.bak`), true);
  const backupDb = new DatabaseSync(`${dbFile}.bak`);
  assert.equal(Number(backupDb.prepare('SELECT COUNT(*) AS n FROM pages').get().n), count, 'the backup copy holds the pages before the change');
  backupDb.close();
  // A corrupt database file is kept and the backup copy is restored.
  fs.writeFileSync(dbFile, 'this is not a sqlite database', 'utf8');
  const third = engineOf({ dir });
  assert.equal(third.recoveredFromBackup, true);
  assert.equal(third.docs.size, count);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('index.sqlite.corrupt-')), 'the corrupt file is kept for inspection');
  assert.equal(third.status().health.database.recoveredFromBackup, true);
  assert.ok(third.status().health.checks.some((c) => c.id === 'recovery' && c.status === 'warn'));
  assert.equal(third.search('python guide').results[0].url, `${ORIGIN}/guide/python`);
  // A state file that is not valid JSON does not stop the engine.
  fs.writeFileSync(path.join(dir, 'state.json'), 'broken', 'utf8');
  const fourth = engineOf({ dir });
  assert.equal(fourth.docs.size, count);
  assert.equal(fourth.queue.length, 0);
});

test('Satine imports the old pages.json index into SQLite once and keeps the old file as .migrated', async () => {
  const sourceDir = makeDir('legacy-src');
  const source = engineOf({ dir: sourceDir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxHosts: 1, maxDepth: 1 } });
  source.addSeeds([`${ORIGIN}/guide/python`]);
  source.start();
  await waitCrawl(source);
  const docs = [...source.docs.values()].map((doc) => { const out = { ...doc }; for (const k of Object.keys(out)) if (k.startsWith('_')) delete out[k]; return out; });
  const legacyDir = makeDir('legacy');
  fs.writeFileSync(path.join(legacyDir, 'pages.json'), JSON.stringify({ version: 1, savedAt: Date.now(), pages: docs }), 'utf8');
  fs.writeFileSync(path.join(legacyDir, 'pages.json.bak'), JSON.stringify({ version: 1, pages: docs.slice(0, 1) }), 'utf8');
  const engine = engineOf({ dir: legacyDir });
  assert.equal(engine.docs.size, docs.length, 'all old JSON pages are loaded');
  assert.equal(engine.migratedFromJson, true);
  assert.equal(fs.existsSync(path.join(legacyDir, 'index.sqlite')), true, 'a SQLite database is created');
  assert.equal(fs.existsSync(path.join(legacyDir, 'pages.json')), false, 'the old pages.json is renamed');
  assert.equal(fs.existsSync(path.join(legacyDir, 'pages.json.migrated')), true, 'the old file is kept as pages.json.migrated');
  assert.equal(engine.search('python guide').results[0].url, `${ORIGIN}/guide/python`);
  const db = new DatabaseSync(path.join(legacyDir, 'index.sqlite'));
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM pages').get().n), docs.length);
  db.close();
  const health = engine.indexHealth();
  assert.ok(health.database.migratedFromJson && health.checks.some((c) => c.id === 'database' && /imported from the old pages\.json file/.test(c.detail)));
  // A second start reads SQLite, not the old file, and makes a backup before the first change.
  const again = engineOf({ dir: legacyDir });
  assert.equal(again.docs.size, docs.length);
  assert.equal(again.migratedFromJson, false, 'the import happens only once');
  again.deletePage(`${ORIGIN}/guide/python`);
  assert.equal(fs.existsSync(path.join(legacyDir, 'index.sqlite.bak')), true, 'the first change after the import makes a backup');
  // A corrupt old pages.json does not stop start-up and is kept as a .corrupt copy.
  const badDir = makeDir('legacy-bad');
  fs.writeFileSync(path.join(badDir, 'pages.json'), '{ broken json', 'utf8');
  const fresh = engineOf({ dir: badDir });
  assert.equal(fresh.docs.size, 0);
  assert.ok(fs.readdirSync(badDir).some((f) => f.startsWith('pages.json.corrupt-')));
  assert.equal(fs.existsSync(path.join(badDir, 'pages.json')), true, 'a damaged old file with no backup is left in place');
  assert.equal(fresh.indexHealth().status, 'empty');
});

test('Satine synonym list: groups are clean, have no stop words and work in both directions', () => {
  const groups = SN.synonymGroups();
  assert.ok(groups.length >= 25, `enough synonym groups (${groups.length})`);
  const seen = new Map();
  for (const group of groups) {
    assert.ok(Array.isArray(group) && group.length >= 2, 'every group has at least two words');
    for (const word of group) {
      assert.equal(word, word.toLowerCase().trim());
      assert.match(word, /^[a-z]{2,}$/);
      assert.equal(T.STOP_WORDS.has(word), false, `${word} is not a stop word`);
      assert.equal(seen.has(word), false, `${word} appears in only one group`);
      seen.set(word, group);
    }
  }
  assert.ok(SN.synonymsFor('car').includes('automobile'));
  assert.ok(SN.synonymsFor('AUTOMOBILE').includes('car'));
  assert.ok(SN.synonymsFor('  Fast ').includes('quick'));
  assert.deepEqual(SN.synonymsFor('zzzznone'), []);
  assert.deepEqual(SN.synonymsFor(''), []);
  assert.equal(SN.synonymWordCount(), seen.size);
  assert.ok(SN.synonymWordCount() > 60);
});

test('Satine synonyms, word closeness and title matches improve ranking; index health reports real state', () => {
  const dir = makeDir('rank2');
  const T0 = 1766000000000;
  const engine = engineOf({ dir, now: () => T0 });
  let seq = 0;
  const add = (over) => {
    seq += 1;
    const doc = engine._buildDoc({
      url: `https://example.test/${over.slug || `p${seq}`}`, title: over.title || '', description: over.description || '',
      headings: over.headings || [], text: over.text || '', lang: 'en', fileType: 'html', contentType: 'text/html',
      schemaTypes: [], publishedAt: 0, canonical: '', links: [], redirectedFrom: '', jsVersion: false,
    });
    doc.crawledAt = T0;
    doc.updatedAt = T0;
    doc.publishedAt = 0;
    doc.wordCount = 120; // keep the quality factor equal so the test compares the ranking signals only
    if (!over.spam) doc.spam = []; // the short test pages are clean; only the spam page keeps its signals
    engine._indexDoc(doc);
    return doc;
  };
  const filler = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda omicron sigma tau upsilon omega north south east west river stone cloud paper window garden lantern compass meadow harbor';
  const carFiller = 'repair engine wheel brake garage driver road journey manual handbook motor paint polish mirror buckle seat belt oil filter battery';
  add({ slug: 'automobile', title: 'Automobile Buying Guide', description: 'How to choose an automobile', text: `An automobile is a motor vehicle for a family. ${filler}. An automobile needs care.` });
  add({ slug: 'car-repair', title: 'Car Repair Handbook', description: 'Fix a car at home', text: `A car needs care and a car needs repair. ${carFiller}.` });
  add({ slug: 'barn-close', title: 'Garden Notes', description: 'Short notes from the garden', text: `red barn ${filler}.` });
  add({ slug: 'barn-far', title: 'Garden Notes', description: 'Short notes from the garden', text: `red ${filler} barn.` });
  add({ slug: 'title-match', title: 'Quantum Mechanics Explained', description: 'A clear lesson', text: `quantum mechanics ${filler}.` });
  add({ slug: 'body-only', title: 'Science Notes', description: 'A clear lesson', text: `quantum mechanics ${filler}.` });

  const urls = (res) => res.results.map((r) => r.url);

  // Synonyms: the exact word ranks first, the synonym match still appears and says why.
  const auto = engine.search('automobile');
  assert.equal(auto.results[0].url, 'https://example.test/automobile');
  assert.ok(urls(auto).includes('https://example.test/car-repair'), 'a page about a car is found by the word automobile');
  const carEntry = auto.results.find((r) => r.url === 'https://example.test/car-repair');
  assert.ok(carEntry.explanation.some((l) => l.includes('related words') && l.includes('automobile \u2192 car')), 'the result explains the synonym');
  assert.ok(Array.isArray(auto.synonymsUsed) && auto.synonymsUsed.includes('automobile \u2192 car'), 'the search reports the synonyms used');
  const car = engine.search('car');
  assert.equal(car.results[0].url, 'https://example.test/car-repair');
  assert.ok(urls(car).includes('https://example.test/automobile'), 'the synonym works in both directions');
  const autoEntry = car.results.find((r) => r.url === 'https://example.test/automobile');
  assert.ok(autoEntry.explanation.some((l) => l.includes('car \u2192 automobile')));
  assert.ok(autoEntry.score < car.results[0].score, 'a synonym match scores lower than the typed word');

  // Word closeness: the same words next to each other beat the same words far apart.
  const red = engine.search('red barn');
  assert.equal(red.results[0].url, 'https://example.test/barn-close');
  assert.ok(red.results[0].explanation.some((l) => l.includes('close together')), 'the result explains the word closeness');
  const far = red.results.find((r) => r.url === 'https://example.test/barn-far');
  assert.ok(far && red.results[0].score > far.score, 'words close together rank higher than the same words far apart');

  // Title match: the same words in the title rank higher than in the body only.
  const quantum = engine.search('quantum mechanics');
  assert.equal(quantum.results[0].url, 'https://example.test/title-match');
  assert.ok(quantum.results[0].explanation.some((l) => l.includes('in the title')), 'the result explains the title match');
  const bodyOnly = quantum.results.find((r) => r.url === 'https://example.test/body-only');
  assert.ok(bodyOnly && quantum.results[0].score > bodyOnly.score);

  // Index health: healthy after real writes, with real counts and an intact database.
  const health = engine.indexHealth();
  assert.equal(health.ok, true);
  assert.equal(health.status, 'healthy');
  assert.equal(health.label, 'Healthy');
  const ids = health.checks.map((c) => c.id);
  for (const id of ['database', 'integrity', 'pages', 'rows', 'terms', 'vocabulary', 'synonyms', 'spam', 'due', 'backup', 'recovery', 'crawler']) {
    assert.ok(ids.includes(id), `health has the ${id} check`);
  }
  assert.equal(health.checks.every((c) => c.status === 'ok'), true, `all checks ok: ${health.checks.filter((c) => c.status !== 'ok').map((c) => `${c.id}: ${c.detail}`).join('; ')}`);
  assert.equal(health.database.engine, 'sqlite');
  assert.equal(health.database.file, 'index.sqlite');
  assert.equal(health.database.integrity, 'ok');
  assert.equal(health.database.backupExists, true, 'a backup copy exists after the writes');
  assert.equal(health.database.migratedFromJson, false);
  assert.equal(health.counts.pages, engine.docs.size);
  assert.ok(health.counts.terms > 20 && health.counts.postings >= health.counts.terms);
  assert.ok(health.counts.vocabulary > 20);
  assert.ok(health.counts.synonymGroups >= 25 && health.counts.synonymWords > 60);
  assert.equal(health.counts.spamFlagged, 0);
  assert.equal(engine.status().health.status, 'healthy');
  assert.equal(engine.status().database.engine, 'sqlite');
  assert.equal(engine.status().database.file, 'index.sqlite');
  assert.equal(engine.status().quality.terms, health.counts.terms);
  assert.equal(engine.status().quality.postings, health.counts.postings);
  assert.ok(engine.status().rankingSignals.some((s) => /synonym/i.test(s)) && engine.status().rankingSignals.some((s) => /closeness/i.test(s)));
  const db = new DatabaseSync(path.join(dir, 'index.sqlite'));
  assert.equal(Number(db.prepare('SELECT COUNT(*) AS n FROM pages').get().n), engine.docs.size, 'the health counts match the database rows');
  db.close();

  // A spam page lowers the health status to "Needs attention" with a warning on the spam check.
  add({ slug: 'casino', title: 'Casino Watches Cheap Watches Casino', description: 'Casino deals', text: 'casino watches cheap watches casino deals today', spam: true });
  const noted = engine.indexHealth();
  assert.equal(noted.status, 'healthy', 'spam signals are a content note and do not change the headline');
  assert.equal(noted.label, 'Healthy');
  assert.equal(noted.ok, true);
  assert.equal(noted.checks.find((c) => c.id === 'spam').status, 'warn');
  assert.match(noted.checks.find((c) => c.id === 'spam').detail, /carry spam signals and rank lower/);
  assert.ok(noted.counts.spamFlagged >= 1);
});

test('Satine health rules: content notes stay advisory, real problems change the headline', () => {
  const base = {
    now: 1766000000000, running: false, queue: 0, seenCount: 2, pages: 2, terms: 10, postings: 25, vocabulary: 12,
    synonymGroups: 32, synonymWords: 84, spamFlagged: 0, adults: 0, due: 0, recrawlIntervalMinutes: 30, badRows: 0,
    dbOpen: true, openError: '', integrity: { ok: true, detail: 'ok', ms: 1, mode: 'integrity_check' },
    stats: { file: 'index.sqlite', bytes: 40960, dataBytes: 2000, schemaVersion: 2, backupExists: true, backupBytes: 36864, lastSavedAt: 1 },
    migratedFromJson: false, recoveredFromBackup: false, recoveryNote: '',
  };
  const healthy = buildHealth(base);
  assert.equal(healthy.status, 'healthy');
  assert.equal(healthy.label, 'Healthy');
  assert.equal(healthy.ok, true);
  assert.equal(healthy.checks.length, 12);
  assert.equal(healthy.checks.every((c) => c.status === 'ok'), true);
  // One fresh page without a backup copy yet is still Healthy; spam and recrawl-due are notes only.
  const notes = buildHealth({ ...base, pages: 1, spamFlagged: 1, due: 1, stats: { ...base.stats, backupExists: false, backupBytes: 0 } });
  assert.equal(notes.status, 'healthy');
  assert.equal(notes.label, 'Healthy');
  assert.equal(notes.checks.find((c) => c.id === 'spam').status, 'warn');
  assert.equal(notes.checks.find((c) => c.id === 'due').status, 'warn');
  assert.equal(notes.checks.find((c) => c.id === 'backup').status, 'ok');
  assert.match(notes.checks.find((c) => c.id === 'backup').detail, /No backup copy yet/);
  // Unreadable rows and a recovery from backup ask for attention; a failed integrity check is a problem.
  assert.equal(buildHealth({ ...base, badRows: 1 }).status, 'attention');
  assert.equal(buildHealth({ ...base, recoveredFromBackup: true, recoveryNote: 'restored' }).status, 'attention');
  assert.match(buildHealth({ ...base, recoveredFromBackup: true }).checks.find((c) => c.id === 'recovery').detail, /restored .*backup|backup copy/);
  const broken = buildHealth({ ...base, integrity: { ok: false, detail: 'page 1 is damaged', ms: 1, mode: 'integrity_check' } });
  assert.equal(broken.status, 'unhealthy');
  assert.equal(broken.label, 'Problem found');
  assert.equal(broken.ok, false);
  assert.equal(broken.checks.find((c) => c.id === 'integrity').status, 'bad');
  // The empty index is its own state, even with the empty-page note.
  const empty = buildHealth({ ...base, pages: 0, terms: 0, postings: 0, vocabulary: 0, seenCount: 0, stats: { ...base.stats, backupExists: false, backupBytes: 0 } });
  assert.equal(empty.status, 'empty');
  assert.equal(empty.label, 'Empty index');
  assert.equal(empty.ok, true);
  assert.equal(empty.checks.find((c) => c.id === 'pages').status, 'warn');
  // Database not open: problem found, recovery is a failed check with the reason.
  const closed = buildHealth({ ...base, dbOpen: false, openError: 'SQLite is not available', integrity: { ok: false, detail: 'not open', ms: 0, mode: 'integrity_check' } });
  assert.equal(closed.status, 'unhealthy');
  assert.equal(closed.checks.find((c) => c.id === 'database').status, 'bad');
  assert.match(closed.checks.find((c) => c.id === 'database').detail, /SQLite is not available/);
  assert.equal(closed.checks.find((c) => c.id === 'recovery').status, 'bad');
  assert.equal(closed.checks.find((c) => c.id === 'integrity').status, 'bad');
  // Queue and crawler text follow the values on every call (no stale cache).
  const queued = buildHealth({ ...base, queue: 3, seenCount: 5, running: true });
  assert.match(queued.checks.find((c) => c.id === 'crawler').detail, /running with 3 address/);
  assert.match(queued.checks.find((c) => c.id === 'pages').detail, /5 address\(es\) discovered and 3 in the crawl queue/);
  assert.equal(buildHealth({ ...base, queue: 4, seenCount: 6 }).checks.find((c) => c.id === 'crawler').detail, 'Crawler is idle; 4 address(es) in the queue');
});

test('Satine synonyms cover word forms, explanations stay truthful, and health follows queue changes', () => {
  const dir = makeDir('forms');
  const T0 = 1766000000000;
  const engine = engineOf({ dir, now: () => T0 });
  const add = (slug, title, text) => {
    const doc = engine._buildDoc({ url: `https://example.test/${slug}`, title, description: '', headings: [], text, lang: 'en', fileType: 'html', contentType: 'text/html', schemaTypes: [], publishedAt: 0, canonical: '', links: [] });
    doc.crawledAt = T0; doc.updatedAt = T0; doc.publishedAt = 0; doc.wordCount = 120; doc.spam = [];
    engine._indexDoc(doc);
  };
  add('shop', 'Shop Notes', 'You can purchase a new bicycle at the shop this week with a small budget and quick delivery to your home.');
  add('both', 'Car Notes', 'A car and an automobile are the same vehicle; this car page names both words and the vehicle again for readers.');
  add('only', 'Vehicle Notes', 'An automobile needs care and this vehicle page never says the other common word for it anywhere in the text at all.');
  // Word forms: "buying" and "bikes" find the page that says purchase and bicycle.
  const buying = engine.search('buying bikes');
  assert.ok(buying.results.some((r) => r.url === 'https://example.test/shop'), 'word forms expand to synonyms');
  const shop = buying.results.find((r) => r.url === 'https://example.test/shop');
  assert.ok(shop.explanation.some((l) => l.includes('related words') && l.includes('buying \u2192 purchase')), 'the explanation names the word form and synonym');
  // A page that already has the typed word must not claim it matched only through a synonym.
  const car = engine.search('car');
  const both = car.results.find((r) => r.url === 'https://example.test/both');
  assert.ok(both && !both.explanation.some((l) => l.includes('related words')), 'no related-words line when the page has the typed word');
  const only = car.results.find((r) => r.url === 'https://example.test/only');
  assert.ok(only && only.explanation.some((l) => l.includes('car \u2192 automobile')), 'a page without the typed word explains the synonym');
  assert.equal(car.synonymsUsed.includes('car \u2192 automobile'), true);
  // A single write has no backup copy yet and is still Healthy; queue changes show at once.
  const one = engineOf({ dir: makeDir('fresh-one'), now: () => T0 });
  one.addSeeds(['https://example.test/queued-page']);
  const freshDoc = one._buildDoc({ url: 'https://example.test/one', title: 'One Page', description: '', headings: [], text: `${pageText('Telescopes and stars')}`, lang: 'en', fileType: 'html', contentType: 'text/html', schemaTypes: [], publishedAt: 0, canonical: '', links: [] });
  freshDoc.crawledAt = T0; freshDoc.updatedAt = T0; freshDoc.publishedAt = 0; freshDoc.wordCount = 120; freshDoc.spam = [];
  one._indexDoc(freshDoc);
  const h1 = one.indexHealth();
  assert.equal(h1.status, 'healthy', 'one page without a backup copy yet is still Healthy');
  assert.equal(h1.checks.find((c) => c.id === 'backup').status, 'ok');
  assert.match(h1.checks.find((c) => c.id === 'backup').detail, /No backup copy yet/);
  assert.match(h1.checks.find((c) => c.id === 'crawler').detail, /1 address\(es\) in the queue/);
  assert.match(h1.checks.find((c) => c.id === 'pages').detail, /1 address\(es\) discovered and 1 in the crawl queue/);
  one.addSeeds(['https://example.test/second']);
  const h2 = one.indexHealth();
  assert.match(h2.checks.find((c) => c.id === 'crawler').detail, /2 address\(es\) in the queue/, 'health is not stale after addSeeds');
  assert.match(h2.checks.find((c) => c.id === 'pages').detail, /2 address\(es\) discovered and 2 in the crawl queue/);
  one._dbWrite('upsert', freshDoc);
  assert.equal(fs.existsSync(path.join(one.dir, 'index.sqlite.bak')), true, 'the second write makes the backup copy');
  assert.equal(one.indexHealth().checks.find((c) => c.id === 'backup').status, 'ok');
  assert.match(one.indexHealth().checks.find((c) => c.id === 'backup').detail, /index\.sqlite\.bak exists/);
});

test('Satine migration uses pages.json.bak, ignores stray JSON after clear, and keeps the database when SQLite is missing', async () => {
  const srcDir = makeDir('edge-src');
  const src = engineOf({ dir: srcDir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxHosts: 1, maxDepth: 1 } });
  src.addSeeds([`${ORIGIN}/linked`]);
  src.start();
  await waitCrawl(src);
  const docs = [...src.docs.values()].map((doc) => { const out = { ...doc }; for (const k of Object.keys(out)) if (k.startsWith('_')) delete out[k]; return out; });
  assert.ok(docs.length >= 1);
  // 1. Corrupt pages.json with a valid pages.json.bak: import from the backup.
  const bakDir = makeDir('legacy-corrupt-bak');
  fs.writeFileSync(path.join(bakDir, 'pages.json'), '{ not json at all', 'utf8');
  fs.writeFileSync(path.join(bakDir, 'pages.json.bak'), JSON.stringify({ version: 1, pages: docs }), 'utf8');
  const fromBak = engineOf({ dir: bakDir });
  assert.equal(fromBak.docs.size, docs.length, 'the backup old file is imported');
  assert.equal(fromBak.migratedFromJson, true);
  assert.equal(fromBak.recoveredFromBackup, true);
  assert.match(fromBak.recoveryNote, /pages\.json\.bak/);
  assert.ok(fs.readdirSync(bakDir).some((f) => f.startsWith('pages.json.corrupt-')));
  assert.equal(fs.existsSync(path.join(bakDir, 'pages.json')), false, 'the damaged old file is moved aside');
  assert.equal(fs.existsSync(path.join(bakDir, 'pages.json.bak')), true, 'the backup old file stays');
  assert.ok(fromBak.indexHealth().checks.some((c) => c.id === 'recovery' && c.status === 'warn'));
  // 2. A cleared index does not import a stray pages.json on the next start.
  const strayDir = makeDir('legacy-stray');
  fs.writeFileSync(path.join(strayDir, 'pages.json'), JSON.stringify({ version: 1, pages: docs }), 'utf8');
  const first = engineOf({ dir: strayDir });
  assert.equal(first.docs.size, docs.length);
  first.clearIndex({ forgetSeen: true });
  assert.equal(first.docs.size, 0);
  fs.writeFileSync(path.join(strayDir, 'pages.json'), JSON.stringify({ version: 1, pages: docs }), 'utf8');
  const afterClear = engineOf({ dir: strayDir });
  assert.equal(afterClear.docs.size, 0, 'a stray pages.json is not imported into an existing cleared database');
  assert.equal(afterClear.migratedFromJson, false);
  // 3. Without node:sqlite the database file is left untouched and health reports the real problem.
  const dbDir = makeDir('no-driver');
  const good = engineOf({ dir: dbDir });
  const goodDoc = good._buildDoc({ url: 'https://example.test/keep', title: 'Keep Me', description: '', headings: [], text: `${pageText('Keep this page')}`, lang: 'en', fileType: 'html', contentType: 'text/html', schemaTypes: [], publishedAt: 0, canonical: '', links: [] });
  goodDoc.crawledAt = Date.now(); goodDoc.updatedAt = Date.now(); goodDoc.publishedAt = 0; goodDoc.wordCount = 120; goodDoc.spam = [];
  good._indexDoc(goodDoc);
  good.close();
  const dbPath = path.join(dbDir, 'index.sqlite');
  const sizeBefore = fs.statSync(dbPath).size;
  const originalLoad = Module._load;
  Module._load = function patchedLoad(request) {
    if (request === 'node:sqlite') throw new Error('node:sqlite is missing in this test');
    return originalLoad.apply(this, arguments);
  };
  let blocked;
  try {
    blocked = engineOf({ dir: dbDir });
  } finally {
    Module._load = originalLoad;
  }
  assert.equal(fs.existsSync(dbPath), true, 'the database file is not copied away or removed when the driver is missing');
  assert.equal(fs.statSync(dbPath).size, sizeBefore);
  assert.equal(fs.readdirSync(dbDir).some((f) => f.includes('.corrupt-')), false, 'no corrupt copy is made for a missing driver');
  assert.equal(blocked.db.driverMissing, true);
  const bh = blocked.status().health;
  assert.equal(bh.status, 'unhealthy');
  assert.equal(bh.checks.find((c) => c.id === 'database').status, 'bad');
  assert.match(bh.checks.find((c) => c.id === 'database').detail, /node:sqlite is missing/);
  assert.equal(bh.checks.find((c) => c.id === 'recovery').status, 'bad', 'recovery tells the truth when the database is not open');
  blocked._dbWrite('upsert', goodDoc);
  assert.match(blocked.lastError, /not saved/);
  // Once the driver is available again the same file opens with its page.
  const reopened = engineOf({ dir: dbDir });
  assert.equal(reopened.docs.size, 1);
  assert.equal(reopened.indexHealth().status, 'healthy');
});

test('Satine recrawl detects changed pages; remove, queue and clear work', async () => {
  const dir = makeDir('maint');
  const engine = engineOf({ dir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxHosts: 1, maxDepth: 1 } });
  engine.addSeeds([`${ORIGIN}/changed`, `${ORIGIN}/linked`]);
  engine.start();
  await waitCrawl(engine);
  const page = engine.docs.get(`${ORIGIN}/changed`);
  assert.match(page.text, /First version of the changing page/);
  const firstUpdated = page.updatedAt;
  await sleep(15);
  changedBody = 'Second version of the changing page about wide oceans, deep lakes and tall mountains.';
  const before = engine.status().changed;
  const queued = engine.enqueueRecrawl(`${ORIGIN}/changed`);
  assert.equal(queued.ok, true);
  await waitCrawl(engine);
  const after = engine.docs.get(`${ORIGIN}/changed`);
  assert.match(after.text, /Second version of the changing page/);
  assert.equal(after.changedCount, 1);
  assert.ok(after.updatedAt > firstUpdated, 'the update time moves when the page changes');
  assert.equal(engine.status().changed, before + 1);
  assert.equal(engine.search('wide oceans deep lakes').results[0].url, `${ORIGIN}/changed`);
  assert.equal(engine.search('"First version of the changing page"').results.some((r) => r.url === `${ORIGIN}/changed`), false, 'old text is gone from the index');
  // Recrawl of an unchanged page records "unchanged".
  engine.enqueueRecrawl(`${ORIGIN}/changed`);
  await waitCrawl(engine);
  assert.equal(engine.docs.get(`${ORIGIN}/changed`).unchangedCount, 1);
  assert.equal(engine.enqueueRecrawl(`${ORIGIN}/not-indexed`).ok, false);
  // Remove one page.
  const removed = engine.deletePage(`${ORIGIN}/linked`);
  assert.equal(removed.ok, true);
  assert.equal(engine.docs.has(`${ORIGIN}/linked`), false);
  assert.equal(engine.search('aquarium fish care').results.some((r) => r.url === `${ORIGIN}/linked`), false);
  assert.equal(engine.deletePage(`${ORIGIN}/linked`).ok, false, 'removing twice reports an error');
  assert.equal(engine.seen.get(`${ORIGIN}/linked`).state, 'removed');
  // Recrawl-due scheduling.
  engine.config.autoRecrawl = true;
  assert.equal(engine._schedulerTick(), 0, 'nothing is due right after a crawl');
  engine.docs.get(`${ORIGIN}/changed`).crawledAt = Date.now() - 40 * 86400000;
  assert.equal(engine._schedulerTick() >= 1, true, 'an old page becomes due');
  await waitCrawl(engine);
  assert.equal(engine.docs.has(`${ORIGIN}/changed`), true);
  // Settings are saved and validated.
  const saved = engine.setConfig({ maxPagesPerRun: 7, maxDepth: 99, autoRecrawl: false });
  assert.equal(saved.config.maxPagesPerRun, 7);
  assert.equal(saved.config.maxDepth, 8, 'limits are clamped');
  assert.equal(engineOf({ dir }).config.autoRecrawl, false);
  // Clear the index.
  const cleared = engine.clearIndex({ forgetSeen: true });
  assert.equal(cleared.indexed, 0);
  assert.equal(engine.docs.size, 0);
  assert.equal(engine.queue.length, 0);
  assert.equal(engineOf({ dir }).docs.size, 0);
});

test('Satine crawler limits: per-host page cap, depth limit, maxHosts and polite delay', async () => {
  // Per-host cap: a page with four links may add only one more address of the same site.
  const capDir = makeDir('cap');
  const capped = engineOf({ dir: capDir, config: { defaultDelayMs: 0, maxPagesPerRun: 50, maxPagesPerHost: 2, maxHosts: 1, maxDepth: 3 } });
  capped.addSeeds([`${ORIGIN}/limit`]);
  capped.start();
  await waitCrawl(capped);
  assert.equal(capped.seen.size <= 2, true, `per-host cap respected (seen ${capped.seen.size})`);
  assert.equal(capped.docs.size <= 2, true);

  // Depth limit 0: only the seed itself is indexed (no links, no sitemap expansion).
  const depthDir = makeDir('depth');
  const shallow = engineOf({ dir: depthDir, config: { defaultDelayMs: 0, maxPagesPerRun: 50, maxPagesPerHost: 50, maxHosts: 1, maxDepth: 0 } });
  shallow.addSeeds([`${ORIGIN}/limit`]);
  shallow.start();
  await waitCrawl(shallow);
  assert.deepEqual([...shallow.docs.keys()], [`${ORIGIN}/limit`]);

  // Polite delay: requests to the same website wait for the configured delay.
  const delayDir = makeDir('delay');
  const slow = engineOf({ dir: delayDir, config: { defaultDelayMs: 90, maxPagesPerRun: 50, maxPagesPerHost: 50, maxHosts: 1, maxDepth: 0 } });
  for (const p of ['/delay-a', '/delay-b', '/delay-c']) hitTimes.delete(p);
  slow.addSeeds([`${ORIGIN}/delay-a`, `${ORIGIN}/delay-b`, `${ORIGIN}/delay-c`]);
  slow.start();
  await waitCrawl(slow);
  assert.equal(slow.docs.size, 3);
  const stamps = ['/delay-a', '/delay-b', '/delay-c'].map((p) => (hitTimes.get(p) || [0])[0]).sort((a, b) => a - b);
  const gaps = [stamps[1] - stamps[0], stamps[2] - stamps[1]];
  assert.ok(gaps.every((g) => g >= 60), `requests to one website are spaced out (gaps ${gaps.join(', ')} ms)`);

  // Loopback crawling can be switched off.
  const offDir = makeDir('off');
  const noLocal = engineOf({ dir: offDir, allowLoopback: false });
  assert.equal(noLocal.addSeeds([`${ORIGIN}/`]).added, 0);
  assert.equal(noLocal.start().running, false);
});

test('Satine page merges the own index with the directory, bookmarks and history by fixed source weights', async () => {
  const dir = makeDir('merge');
  const engine = engineOf({ dir, config: { defaultDelayMs: 0, maxPagesPerRun: 80, maxHosts: 1, maxDepth: 2 } });
  engine.addSeeds([`${ORIGIN}/guide/python`, `${ORIGIN}/article/space`]);
  engine.start();
  await waitCrawl(engine);
  const S = require('../lib/satine.js');
  const bookmarks = [{ title: 'Python Guide Bookmark', url: 'https://bookmark.example/python-guide', folder: 'Code' }];
  const res = S.searchSatine({ query: 'python guide', bookmarks, engine });
  const first = res.results[0];
  assert.equal(first.url, `${ORIGIN}/guide/python`, 'an indexed page from the own index ranks first');
  assert.equal(first.badge, 'Indexed page');
  assert.equal(first.source, 'Indexed page');
  assert.ok(first.engine && Array.isArray(first.engine.explanation) && first.engine.explanation.length > 0);
  assert.match(first.engine.snippetHtml, /<mark>/);
  const order = (needle) => res.results.findIndex((r) => r.url.includes(needle));
  const engineIdx = order('/guide/python');
  const bookmarkIdx = order('bookmark.example');
  const dirIdx = order('docs.python.org');
  assert.ok(bookmarkIdx > engineIdx && bookmarkIdx < dirIdx, 'bookmark (0.95) ranks above directory (0.9) and below the own index (1.0)');
  assert.equal(res.results[dirIdx].source, 'Satine Index', 'directory entries keep the Satine Index badge');
  assert.equal(res.engineResults >= 1, true);
  // Category and time views show indexed pages only.
  const docsView = S.searchSatine({ query: 'python guide', bookmarks, engine, category: 'docs' });
  assert.equal(docsView.results.every((r) => r.source === 'Indexed page'), true, 'a category view holds only indexed pages');
  assert.equal(docsView.indexedOnly, true);
  assert.equal(docsView.results.some((r) => r.url === 'https://docs.python.org/3/'), false);
  const timeView = S.searchSatine({ query: 'guide python', bookmarks, engine, time: 'year' });
  assert.equal(timeView.results.every((r) => r.source === 'Indexed page'), true);
  const newsView = S.searchSatine({ query: 'telescope exoplanet', engine, category: 'news' });
  assert.equal(newsView.results[0].url, `${ORIGIN}/article/space`);
  // Without an engine (or with an empty index) the classic Satine behaviour is unchanged.
  const legacy = S.searchSatine({ query: 'python guide' });
  assert.equal(legacy.results[0].url, 'https://docs.python.org/3/', 'without the engine the classic directory ranking still puts Python Documentation first');
  assert.equal(legacy.engineInfo, null);
  const legacyWithBookmark = S.searchSatine({ query: 'python guide', bookmarks });
  assert.equal(legacyWithBookmark.results[0].source, 'Bookmark', 'a matching bookmark still ranks first without the engine');
  const emptyEngine = engineOf({ dir: makeDir('empty') });
  const legacy2 = S.searchSatine({ query: 'tor check', engine: emptyEngine });
  assert.equal(legacy2.results[0].url, 'https://check.torproject.org/');
  assert.equal(legacy2.results[0].source, 'Satine Index');
  assert.equal(legacy2.engineInfo.indexedPages, 0);

  // The results page: tabs, filters, weighted result cards and explanations, with no scripts.
  const html = S.renderSatinePage({ query: 'python guide', bookmarks, engine });
  assert.ok(!/<script/i.test(html), 'page with the engine has no scripts');
  assert.equal((html.match(/<img\b/g) || []).length, 1, 'page still has exactly one image');
  assert.ok(html.includes('class="tabs"'));
  assert.ok(html.includes('cat=news') && html.includes('cat=docs') && html.includes('q=python%20guide'), 'view links keep the query');
  assert.ok(html.includes('Indexed page') && html.includes('Satine Index') && html.includes('Bookmark'));
  assert.ok(html.includes('Why this result:') && html.includes('<mark>'));
  assert.ok(html.includes('class="filters"') && html.includes('safe=0') && html.includes('time=week'));
  assert.ok(engine.docs.size >= 2);
  assert.ok(html.includes(`${engine.docs.size} indexed page`), 'the page states the real indexed page count');
  assert.match(html, /never asks another search engine/);
  assert.ok(!/duckduckgo\.com|google\.com\/search|bing\.com\/search/i.test(html));
  const newsHtml = S.renderSatinePage({ query: 'telescope exoplanet', engine, category: 'news' });
  assert.ok(newsHtml.includes('Telescope') || newsHtml.includes('exoplanet'));
  assert.ok(newsHtml.includes('Space Telescope Finds New Exoplanet'));
  assert.ok(newsHtml.includes('class="tab active"') && newsHtml.includes('cat=news'));
  assert.ok(!newsHtml.includes('docs.python.org'), 'the News view does not show directory entries');
  const academicHtml = S.renderSatinePage({ query: 'anything', engine, category: 'academic' });
  assert.ok(academicHtml.includes('No indexed pages for'));
  const typoHtml = S.renderSatinePage({ query: 'pyhton guide', engine });
  assert.ok(typoHtml.includes('Did you mean') && typoHtml.includes('>python guide<'));
  const emptyPages = S.renderSatinePage({ query: 'anything', engine: engineOf({ dir: makeDir('emptypage') }), category: 'docs' });
  assert.ok(emptyPages.includes('The Satine index is empty right now'));
});

test('Satine engine never uses another search engine and its library files do not call one', () => {
  const dir = path.resolve('lib/search');
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.js')) continue;
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.ok(!/duckduckgo\.com|html\.duckduckgo|google\.com\/search|bing\.com\/search|search\.brave\.com|startpage\.com\/sp|yandex\.|api\.search/i.test(src), `${file} has no public search engine address`);
    assert.ok(!/require\(['"](?:electron|request|axios|got|cheerio|puppeteer|playwright)/.test(src), `${file} uses no browser or HTML scraping library`);
  }
});

// --------------------------------------------------------------------------- robots on redirects, eviction, resume

test('Satine obeys robots.txt on redirects, evicts withdrawn pages and re-reads robots.txt', async () => {
  const state = { robotsMode: 'normal', flipMode: 'normal' };
  const pageHits = new Map();
  const flipBody = `<h1>Flipped Page</h1><p>Xylophones and quartz crystals fill the workshop of the clock maker. Every morning the craftsman tunes each bar by hand, checks the wooden box and writes the test notes in a small blue book. Visitors who ask about the workshop learn how the bars are cut, polished and hung on a simple frame.</p>`;
  const keepBody = `<h1>Keep Page</h1><p>Harbour ferries leave the pier at sunrise and cross the bay in twenty minutes. Passengers buy warm bread from the kiosk, watch gulls follow the wake and count the lighthouses along the rocky shore. The crew posts the daily timetable beside the ticket window and answers questions about the evening route.</p>`;
  const secretBody = `<h1>Private Secret</h1><p>Hidden notes about secret tunnels below the old library stay out of the index because robots.txt disallows this path. Nobody may fetch or store these private words.</p>`;
  const otherOrigin = { value: '' };
  const routes = (pathname) => {
    if (pathname === '/robots.txt') {
      if (state.robotsMode === 'deny') return [200, 'text/plain', 'User-agent: *\nDisallow: /\n'];
      return [200, 'text/plain', 'User-agent: *\nDisallow: /private/\nAllow: /\n'];
    }
    if (pathname === '/go-private') return [302, 'text/plain', '', '/private/secret'];
    if (pathname === '/ext-private') return [302, 'text/plain', '', `${otherOrigin.value}/private/secret`];
    if (pathname === '/private/secret') return [200, 'text/html', htmlPage({ title: 'Private Secret', body: secretBody })];
    if (pathname === '/flip') {
      const head = state.flipMode === 'noindex' ? '<meta name="robots" content="noindex">' : '';
      return [200, 'text/html', htmlPage({ title: 'Flipped Page', head, body: flipBody })];
    }
    if (pathname === '/keep') return [200, 'text/html', htmlPage({ title: 'Keep Page', body: keepBody })];
    return [404, 'text/plain', 'not found'];
  };
  const softServer = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    pageHits.set(pathname, (pageHits.get(pathname) || 0) + 1);
    const [status, type, body, location] = routes(pathname);
    res.writeHead(status, { 'content-type': type, ...(location ? { location } : {}) });
    res.end(body);
  });
  await new Promise((resolve) => softServer.listen(0, '127.0.0.1', resolve));
  const port = softServer.address().port;
  const localOrigin = `http://127.0.0.1:${port}`;
  otherOrigin.value = `http://localhost:${port}`;
  try {
    // Same-origin and cross-origin redirects to a disallowed path are never fetched or indexed.
    const engine = engineOf({ dir: makeDir('robots-redirect'), config: { defaultDelayMs: 0, maxPagesPerRun: 60, maxPagesPerHost: 50, maxHosts: 2, maxDepth: 1, robotsTtlMs: 60000 } });
    engine.addSeeds([`${localOrigin}/go-private`, `${localOrigin}/ext-private`, `${localOrigin}/flip`, `${localOrigin}/keep`]);
    engine.start();
    await waitCrawl(engine);
    assert.equal(pageHits.get('/private/secret') || 0, 0, 'a redirect never bypasses robots.txt');
    assert.equal(engine.docs.has(`${localOrigin}/private/secret`), false);
    assert.equal(engine.docs.has(`${otherOrigin.value}/private/secret`), false);
    assert.equal(engine.seen.get(`${localOrigin}/private/secret`).reason, 'robots');
    assert.equal(engine.seen.get(`${otherOrigin.value}/private/secret`).reason, 'robots');
    assert.equal(engine.docs.has(`${localOrigin}/flip`), true);
    assert.equal(engine.docs.has(`${localOrigin}/keep`), true);
    assert.equal(engine.search('xylophones quartz').results.some((r) => r.url === `${localOrigin}/flip`), true);
    // A page that changes to noindex leaves the index when it is crawled again.
    state.flipMode = 'noindex';
    assert.equal(engine.enqueueRecrawl(`${localOrigin}/flip`).ok, true);
    await waitCrawl(engine);
    assert.equal(engine.docs.has(`${localOrigin}/flip`), false, 'noindex removes the page from the index');
    assert.equal(engine.seen.get(`${localOrigin}/flip`).reason, 'noindex');
    assert.equal(engine.search('xylophones quartz').results.some((r) => r.url === `${localOrigin}/flip`), false);
    assert.ok(engine.history.some((h) => h.status === 'removed' && h.url === `${localOrigin}/flip`), 'the history shows the removal');
    assert.equal(engine.docs.has(`${localOrigin}/keep`), true, 'other pages stay indexed');
    // The address can be added again as a seed after the page allows indexing once more.
    state.flipMode = 'normal';
    const again = engine.addSeeds([`${localOrigin}/flip`]);
    assert.equal(again.added, 1);
    engine.start();
    await waitCrawl(engine);
    assert.equal(engine.docs.has(`${localOrigin}/flip`), true);

    // A new robots.txt is read when the cached copy is older than robotsTtlMs; a now-blocked page is removed.
    pageHits.clear();
    state.robotsMode = 'normal';
    const engine2 = engineOf({ dir: makeDir('robots-ttl'), config: { defaultDelayMs: 0, maxPagesPerRun: 20, maxPagesPerHost: 50, maxHosts: 1, maxDepth: 0, robotsTtlMs: 50 } });
    engine2.addSeeds([`${localOrigin}/keep`]);
    engine2.start();
    await waitCrawl(engine2);
    assert.equal(engine2.docs.has(`${localOrigin}/keep`), true);
    assert.equal(pageHits.get('/keep'), 1);
    state.robotsMode = 'deny';
    await sleep(90);
    assert.equal(engine2.enqueueRecrawl(`${localOrigin}/keep`).ok, true);
    await waitCrawl(engine2);
    assert.equal(engine2.docs.has(`${localOrigin}/keep`), false, 'a page blocked by a new robots.txt leaves the index');
    assert.equal(engine2.seen.get(`${localOrigin}/keep`).reason, 'robots');
    assert.equal(pageHits.get('/keep'), 1, 'the blocked page is not fetched again');
    state.robotsMode = 'normal';
  } finally {
    await new Promise((resolve) => softServer.close(resolve));
  }

  // A protected robots.txt (HTTP 403) puts the whole website off limits.
  const blockedHits = new Map();
  const forbidServer = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    blockedHits.set(pathname, (blockedHits.get(pathname) || 0) + 1);
    if (pathname === '/robots.txt') { res.writeHead(403, { 'content-type': 'text/plain' }); res.end('Forbidden'); return; }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(htmlPage({ title: 'Open Page', body: '<p>This text must never be fetched because robots.txt is protected on this website.</p>' }));
  });
  await new Promise((resolve) => forbidServer.listen(0, '127.0.0.1', resolve));
  const forbidOrigin = `http://127.0.0.1:${forbidServer.address().port}`;
  try {
    const engine3 = engineOf({ dir: makeDir('robots-403'), config: { defaultDelayMs: 0, maxPagesPerRun: 10, maxHosts: 1, maxDepth: 0 } });
    engine3.addSeeds([`${forbidOrigin}/page`]);
    engine3.start();
    await waitCrawl(engine3);
    assert.equal(blockedHits.get('/page') || 0, 0, 'a protected robots.txt blocks the whole website');
    assert.equal(engine3.docs.size, 0);
    assert.equal(engine3.seen.get(`${forbidOrigin}/page`).reason, 'robots');
    assert.ok(/403/.test(engine3.hosts.get(forbidOrigin).robotsStatus));
  } finally {
    await new Promise((resolve) => forbidServer.close(resolve));
  }
});

test('Satine saves an interrupted crawl queue and continues it after a restart', async () => {
  const dir = makeDir('resume');
  // The host delay must outlast the first fetch even on a slow CI machine: stop() has to land while
  // the second queued page is still waiting for the host delay, so that page stays in the saved
  // queue. A 120 ms delay let a slow first fetch use up the window and the second page started at
  // once, which made this test flake under load.
  const first = engineOf({ dir, config: { defaultDelayMs: 1500, maxPagesPerRun: 20, maxHosts: 1, maxDepth: 0, maxConcurrency: 1 } });
  first.addSeeds([`${ORIGIN}/`, `${ORIGIN}/linked`]);
  first.start();
  const t0 = Date.now();
  while (first.docs.size < 1 && Date.now() - t0 < 5000) await sleep(10);
  first.stop();
  await waitCrawl(first);
  assert.equal(first.queue.length, 1, 'the page that was not fetched yet stays in the saved queue');
  assert.equal(first.docs.size, 1);
  const second = engineOf({ dir });
  assert.equal(second.queue.length, 1, 'the saved queue loads with the engine');
  const resumed = second.start();
  assert.equal(resumed.running, true);
  assert.equal(resumed.added, 0);
  await waitCrawl(second);
  assert.equal(second.queue.length, 0);
  assert.equal(second.docs.size, 2, 'the queued page is fetched after the restart');
});
