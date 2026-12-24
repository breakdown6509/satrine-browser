// SATRINE Advanced Mode unit tests: pure logic of all 15 features plus source-level wiring checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const R1 = require('../lib/adv-release1.js');
const R2 = require('../lib/adv-release2.js');
const R3 = require('../lib/adv-release3.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const APP_FILES = ['app/advanced.js', 'app/advanced-r1.js', 'app/advanced-r2.js', 'app/advanced-r3.js'];
const ALL_TOOLS = ['sites', 'trackers', 'tabs', 'bookmarks', 'cookies', 'extensions', 'interface', 'performance', 'containers', 'display', 'multiview', 'sessions', 'commands', 'media', 'connection'];

// ---------------------------------------------------------------------------
// Release 1
// ---------------------------------------------------------------------------
test('R1 host helpers normalize addresses and find registrable sites', () => {
  assert.equal(R1.cleanHost('HTTPS://WWW.Example.com:8443/path'), 'example.com', 'scheme, port, path and leading www are removed');
  assert.equal(R1.cleanHost('Sub.Example.COM.'), 'sub.example.com');
  assert.equal(R1.cleanHost('example.com.'), 'example.com');
  assert.equal(R1.cleanHost('not a host'), '');
  assert.equal(R1.hostFromUrl('https://sub.example.co.uk/a'), 'sub.example.co.uk');
  assert.equal(R1.siteOfHost('a.b.example.co.uk'), 'example.co.uk');
  assert.equal(R1.siteOfHost('sub.example.com'), 'example.com');
  assert.equal(R1.isThirdParty('news.example.com', 'ads.example.com'), false);
  assert.equal(R1.isThirdParty('news.example.com', 'tracker.other.test'), true);
});

test('R1 site rules clean fields and keep only valid permissions', () => {
  const rule = R1.cleanSiteRule({ preset: 'bogus', permissions: { camera: 'allow', microphone: 'maybe', evil: 'allow' }, notes: 'x'.repeat(400), consent: 'reject', httpsOnly: true, autoDownload: false });
  assert.equal(rule.preset, 'standard');
  assert.deepEqual(rule.permissions, { camera: 'allow' });
  assert.equal(rule.notes.length, 300);
  assert.equal(rule.consent, 'reject');
  assert.equal(rule.httpsOnly, true);
  assert.equal(rule.autoDownload, false);
  assert.equal(R1.SITE_PRESET_KEYS.length, 4);
  assert.equal(R1.cleanSiteMap({ 'Example.com': { preset: 'trusted' } })['example.com'].preset, 'trusted');
});

test('R1 permission evaluation follows presets, guardian rules and screen sharing', () => {
  assert.equal(R1.evaluateSitePermission({ preset: 'trusted' }, 'camera'), 'allow');
  assert.equal(R1.evaluateSitePermission({ preset: 'trusted' }, 'screen'), 'ask');
  assert.equal(R1.evaluateSitePermission({ preset: 'restricted' }, 'camera'), 'block');
  assert.equal(R1.evaluateSitePermission({ preset: 'custom', permissions: { camera: 'allow' } }, 'camera'), 'allow');
  assert.equal(R1.evaluateSitePermission({ preset: 'custom', permissions: { camera: 'allow' } }, 'microphone'), 'block');
  assert.equal(R1.evaluateSitePermission({ preset: 'standard', guardianRules: { microphone: 'allow' } }, 'microphone'), 'allow');
  assert.equal(R1.evaluateSitePermission({ preset: 'standard', guardianRules: {} }, 'microphone'), 'block');
  assert.equal(R1.evaluateSitePermission({ preset: 'trusted' }, 'nonsense'), 'block');
  const map = R1.effectivePermissionMap({ preset: 'restricted' });
  assert.equal(Object.keys(map).length, R1.SITE_PERMISSION_KEYS.length);
  assert.ok(Object.values(map).every((v) => ['allow', 'block', 'ask'].includes(v)));
});

test('R1 permission history keeps the newest entries in one shape and is bounded', () => {
  let list = [];
  for (let i = 0; i < 320; i += 1) list = R1.pushPermissionHistory(list, { at: i, host: 'example.com', permission: 'camera', label: 'Camera', decision: i % 2 ? 'allowed' : 'blocked', source: 'standard' });
  assert.equal(list.length, R1.PERMISSION_HISTORY_LIMIT);
  assert.equal(list[0].at, 319);
  assert.equal(list[0].host, 'example.com');
  assert.equal(list[0].label, 'Camera');
  assert.equal(list[0].decision, 'allowed');
  assert.equal(list[0].source, 'standard');
  const legacy = R1.pushPermissionHistory([], { host: 'a.test', permission: 'microphone', decision: 'allow' });
  assert.equal(legacy[0].decision, 'allowed');
  assert.equal(legacy[0].label, 'microphone');
});

test('R1 tracker classification uses built-in list and custom allowlist/blocklist from saved settings', () => {
  const builtin = R1.classifyRequest('https://www.google-analytics.com/collect?v=1', {});
  assert.equal(builtin.tracker, true);
  assert.equal(builtin.matchedBy, 'builtin');
  assert.equal(R1.classifyRequest('https://cdn.example.com/app.js', {}).tracker, false);
  const customBlock = R1.classifyRequest('http://localhost:8080/pixel.gif', { blocklist: ['localhost'] });
  assert.equal(customBlock.tracker, true);
  assert.equal(customBlock.matchedBy, 'custom-block');
  assert.equal(R1.classifyRequest('http://localhost:8080/pixel.gif', { block: ['localhost'] }).matchedBy, 'custom-block', 'short key names still work');
  const allowWins = R1.classifyRequest('https://www.google-analytics.com/collect', { allowlist: ['google-analytics.com'] });
  assert.equal(allowWins.matchedBy, 'custom-allow');
  assert.equal(R1.classifyRequest('https://sub.tracker.test/x', { blocklist: ['tracker.test/ads'] }).tracker, false, 'path rules match only that path');
  assert.equal(R1.classifyRequest('https://sub.tracker.test/ads/banner.js', { blocklist: ['tracker.test/ads'] }).tracker, true);
  assert.equal(R1.builtinTrackerMatch('https://example.com/'), null);
});

test('R1 decideTracker respects protection, per-site pause, allowlists and lists', () => {
  const url = 'https://www.google-analytics.com/analytics.js';
  assert.equal(R1.decideTracker({ rawUrl: url, pageHost: 'news.test', protectionOn: true }).block, true);
  assert.equal(R1.decideTracker({ rawUrl: url, pageHost: 'news.test', protectionOn: false }).reason, 'protection-off');
  assert.equal(R1.decideTracker({ rawUrl: url, pageHost: 'news.test', site: { trackerOff: true } }).block, false);
  assert.equal(R1.decideTracker({ rawUrl: url, pageHost: 'news.test', site: { trackerAllow: ['google-analytics.com'] } }).reason, 'site-allow');
  const custom = R1.decideTracker({ rawUrl: 'https://cdn.site.test/t.js', pageHost: 'news.test', config: { blocklist: ['cdn.site.test'] } });
  assert.equal(custom.block, true);
  assert.equal(custom.reason, 'custom-block');
  const allow = R1.decideTracker({ rawUrl: 'https://cdn.site.test/t.js', pageHost: 'news.test', config: { blocklist: ['cdn.site.test'], allowlist: ['cdn.site.test'] } });
  assert.equal(allow.block, false, 'an explicit allowlist entry overrides the blocklist');
  const allowBuiltin = R1.decideTracker({ rawUrl: url, pageHost: 'news.test', config: { allowlist: ['google-analytics.com'] } });
  assert.equal(allowBuiltin.block, false);
  assert.equal(allowBuiltin.reason, 'allow-list');
  const summary = R1.summarizeTrackerEvents([{ action: 'blocked', thirdParty: true, category: 'analytics', page: 'a.test' }, { action: 'allowed', category: 'advertising' }]);
  assert.equal(summary.blocked, 1); assert.equal(summary.allowed, 1); assert.equal(summary.thirdParty, 1);
});

test('R1 tab helpers find duplicates, filter tabs and suggest groups by site', () => {
  assert.equal(R1.normalizeTabColor('GREEN'), 'green');
  assert.equal(R1.normalizeTabColor('magenta'), '');
  assert.equal(R1.cleanTabName('  My   tab  '), 'My tab');
  assert.equal(R1.tabUrlKey('https://a.test/x#top'), R1.tabUrlKey('https://a.test/x'), 'fragments are ignored');
  assert.equal(R1.tabUrlKey('https://a.test/x?utm_source=news&a=1'), R1.tabUrlKey('https://a.test/x?a=1'), 'campaign parameters are ignored');
  assert.notEqual(R1.tabUrlKey('https://a.test/x?page=1'), R1.tabUrlKey('https://a.test/x?page=2'), 'other parameters are kept');
  const tabs = [
    { id: 't1', title: 'One', url: 'https://a.test/x', host: 'a.test' },
    { id: 't2', title: 'Two', url: 'https://a.test/x#part', host: 'a.test' },
    { id: 't3', title: 'Three', url: 'https://b.test/y', host: 'b.test' },
    { id: 't4', title: 'Four', url: 'https://a.test/z', host: 'a.test' },
  ];
  const dups = R1.findDuplicateTabs(tabs);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].tabs.length, 2);
  assert.equal(R1.filterTabs(tabs, { query: 'three' }).length, 1);
  assert.equal(R1.filterTabs(tabs, { domain: 'a.test' }).length, 3);
  const groups = R1.suggestDomainGroups(tabs.filter((t) => t.id !== 't2'));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].domain, 'a.test');
  assert.equal(groups[0].name, 'a');
  assert.deepEqual(groups[0].tabs, ['t1', 't4']);
});

test('R1 bookmark metadata, collections, duplicates, sorting, export and import work', () => {
  assert.deepEqual(R1.cleanTags('Work, work,  #news , , x'), ['work', 'news', 'x']);
  const meta = R1.cleanBookmarkMeta({ tags: ['Read'], description: 'A note', customIcon: 'AB', lastVisitedAt: 5 });
  assert.deepEqual(meta.tags, ['read']);
  assert.equal(meta.description, 'A note');
  assert.equal(meta.customIcon, 'AB');
  const now = Date.UTC(2026, 5, 1);
  const rule = R1.cleanCollection({ name: 'Local', rule: { domain: '127.0.0.1', tag: 'read' } });
  assert.equal(rule.rule.domain, '127.0.0.1');
  const bm = { id: 'b1', title: 'Alpha', url: 'http://127.0.0.1:9/page1', folder: 'Bar', createdAt: now - 86400000 };
  assert.equal(R1.collectionMatches(bm, meta, rule.rule, now), true);
  assert.equal(R1.collectionMatches(bm, { tags: [] }, rule.rule, now), false);
  assert.equal(R1.collectionMatches(bm, { tags: [] }, R1.cleanCollection({ rule: { visited: 'no' } }).rule, now), true, 'never visited matches "not visited"');
  assert.equal(R1.collectionMatches(bm, meta, R1.cleanCollection({ rule: { visited: 'no' } }).rule, now), false, 'a visited bookmark does not match "not visited"');
  assert.equal(R1.collectionMatches(bm, meta, R1.cleanCollection({ rule: { visited: 'yes' } }).rule, now), true);
  const dups = R1.findDuplicateBookmarks([bm, { id: 'b2', title: 'Copy', url: 'http://127.0.0.1:9/page1#x' }, { id: 'b3', title: 'Other', url: 'http://other.test/' }]);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].bookmarks.length, 2);
  const sorted = R1.sortBookmarks([{ id: 'x', title: 'zeta', url: 'https://z.test/' }, { id: 'y', title: 'Alpha', url: 'https://a.test/' }], {}, 'title');
  assert.equal(sorted[0].id, 'y');
  const html = R1.buildBookmarkExportHtml([bm], { b1: { tags: ['read'], description: 'Note' } });
  assert.match(html, /NETSCAPE-Bookmark-file-1/);
  assert.match(html, /HREF="http:\/\/127\.0\.0\.1:9\/page1"/);
  assert.match(html, /TAGS="read"/);
  const backup = R1.buildBookmarkBackup([bm], { b1: meta }, [rule], now);
  assert.equal(backup.kind, 'satrine-bookmarks');
  const parsed = R1.validateBookmarkImport(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.bookmarks[0].url, bm.url);
  assert.equal(R1.validateBookmarkImport('not json').ok, false);
  assert.equal(R1.validateBookmarkImport('{"bookmarks":[]}').ok, true);
  assert.equal(R1.validateBookmarkImport({}).ok, false);
});

test('R1 cookie consent helpers keep auth cookies apart and describe outcomes honestly', () => {
  assert.equal(R1.cleanConsentRule('allow'), 'allow');
  assert.equal(R1.cleanConsentRule('whatever'), 'ask');
  assert.equal(R1.isAuthLikeCookie({ name: 'sid' }), true);
  assert.equal(R1.isAuthLikeCookie({ name: 'connect.sid' }), true);
  assert.equal(R1.isAuthLikeCookie({ name: 'theme' }), false);
  const split = R1.splitCookies([{ name: 'sid' }, { name: 'session_id' }, { name: 'theme' }, { name: 'lang' }]);
  assert.equal(split.auth.length, 2);
  assert.equal(split.other.length, 2);
  assert.match(R1.consentOutcomeText('reject', { ok: true, clicked: 'Reject all', bannerGone: true }), /Clicked “Reject all”\. The banner closed\./);
  assert.match(R1.consentOutcomeText('reject', { ok: false }), /Nothing changed\./);
  assert.match(R1.consentOutcomeText('accept', { ok: false, clicked: 'X' }), /still visible/);
  let hist = [];
  hist = R1.pushConsentHistory(hist, { host: 'Example.com', choice: 'reject', clicked: 'Reject all', ok: true, source: 'automatic', outcome: 'Clicked' });
  assert.equal(hist[0].host, 'example.com');
  assert.equal(hist[0].choice, 'reject');
  assert.equal(hist[0].source, 'automatic');
  assert.equal(hist[0].clicked, 'Reject all');
  assert.equal(hist[0].ok, true);
  for (let i = 0; i < 230; i += 1) hist = R1.pushConsentHistory(hist, { host: 'a.test', choice: 'ask', ok: false });
  assert.equal(hist.length, 200);
});

// ---------------------------------------------------------------------------
// Release 2
// ---------------------------------------------------------------------------
test('R2 extension permissions explain real manifest permissions and warn about broad access', () => {
  assert.equal(R2.extPermissionInfo('cookies').risk, 'high');
  assert.equal(R2.extPermissionInfo('<all_urls>').risk, 'high');
  assert.equal(R2.extPermissionInfo('storage').risk, 'low');
  assert.equal(R2.extPermissionInfo('https://example.com/*').host, true);
  const row = R2.classifyExtension({ name: 'Test Ext', manifest_version: 3, permissions: ['cookies', 'storage'], host_permissions: ['<all_urls>'] }, 'C:/ext/test');
  assert.equal(row.risk, 'high');
  assert.ok(row.warnings.some((w) => /all your data on all websites/.test(w)));
  assert.ok(row.warnings.some((w) => /powerful permissions: cookies/.test(w)));
  const narrow = R2.classifyExtension({ name: 'Narrow', manifest_version: 3, permissions: ['storage'], host_permissions: ['https://example.com/*'] }, 'C:/ext/narrow');
  assert.equal(narrow.risk, 'low');
  const mv2 = R2.classifyExtension({ name: 'Old', manifest_version: 2, permissions: ['storage'] }, 'C:/ext/old');
  assert.ok(mv2.warnings.some((w) => /Manifest V2/.test(w)));
  const built = R2.buildExtensionRow({ path: 'C:/ext/test', manifest: { name: 'Test Ext', version: '1.2', permissions: ['cookies'] }, loaded: true, loadedInfo: { id: 'abc', name: 'Test Ext' }, error: '', state: 'enabled', category: 'privacy' });
  assert.equal(built.name, 'Test Ext');
  assert.equal(built.enabled, true);
  assert.equal(built.category, 'privacy');
  assert.ok(Array.isArray(built.permissions) && built.permissions.length >= 1);
});

test('R2 interface configuration protects essential controls and validates shortcuts', () => {
  const def = R2.defaultUiConfig();
  assert.ok(def.toolbarOrder.includes('advanced-button'));
  assert.equal(def.gesturesEnabled, false, 'mouse gestures are off until the user turns them on');
  assert.equal(def.shortcuts['open-palette'], 'Ctrl+Shift+P');
  const dirty = R2.cleanUiConfig({ toolbarOrder: ['advanced-button', 'advanced-button', 'evil'], hiddenTools: ['bookmarks-button', 'evil'], spacing: 'weird', sidebar: { width: 9999 }, shortcuts: { 'open-tabs': 'Ctrl+T', 'open-media': 'alt+shift+m', 'nope': 'Ctrl+Alt+Q' }, gestures: { down: 'new-tab', left: 'rm -rf' }, gesturesEnabled: true });
  assert.ok(dirty.toolbarOrder.includes('bookmarks-button'), 'missing toolbar buttons are added back');
  assert.ok(!dirty.toolbarOrder.includes('evil'));
  assert.deepEqual(dirty.hiddenTools, ['bookmarks-button']);
  assert.equal(dirty.spacing, 'normal');
  assert.equal(dirty.sidebar.width, 360);
  assert.equal(dirty.shortcuts['open-tabs'], undefined, 'reserved browser shortcuts are rejected');
  assert.equal(dirty.shortcuts['open-media'], 'Alt+Shift+M');
  assert.equal(dirty.shortcuts.nope, undefined);
  assert.equal(dirty.gestures.down, 'new-tab');
  assert.equal(dirty.gestures.left, '');
  assert.equal(dirty.gesturesEnabled, true);
  assert.equal(R2.isReservedChord('Ctrl+W'), true);
  assert.equal(R2.cleanChord('shift+ctrl+e'), 'Ctrl+Shift+E');
  assert.equal(R2.cleanChord('Ctrl+Alt+Shift+X'), 'Ctrl+Alt+Shift+X');
  for (const id of ['new-tab', 'close', 'reopen']) assert.ok(R2.UI_TAB_MENU_ITEMS.some((i) => i.id === id), `tab menu keeps ${id}`);
  assert.ok(R2.GESTURE_ACTIONS['new-tab'] && R2.GESTURE_ACTIONS['scroll-top'] && R2.GESTURE_ACTIONS['scroll-bottom']);
  const undo = R2.pushUndo(['a', 'b'], 'c', 2);
  assert.deepEqual(undo, ['c', 'a']);
});

test('R2 UI state keeps layouts valid, deduplicates ids and limits the count', () => {
  const st = R2.cleanUiState({ activeLayoutId: 'missing', layouts: [{ id: 'default', name: 'Default' }, { id: 'default', name: 'Copy' }, { id: 'qa', name: 'QA', config: { spacing: 'compact' } }] });
  assert.equal(st.layouts.length, 2);
  assert.equal(st.activeLayoutId, 'default');
  assert.equal(R2.activeUiConfig({ activeLayoutId: 'qa', layouts: st.layouts }).spacing, 'compact');
  const many = R2.cleanUiState({ layouts: Array.from({ length: 15 }, (_v, i) => ({ id: `l${i}`, name: `L${i}` })) });
  assert.equal(many.layouts.length, 10);
});

test('R2 performance preferences, sampling, recommendations and hibernation rules', () => {
  const prefs = R2.cleanPerfPrefs({ profile: 'low' });
  assert.equal(prefs.profile, 'low');
  assert.equal(prefs.idleMinutes, 5);
  assert.equal(prefs.sampleSeconds, 30);
  assert.equal(R2.cleanPerfPrefs({ memoryWarnMB: 1, cpuWarnPercent: 1000 }).memoryWarnMB, 256);
  assert.deepEqual(Object.keys(R2.PERF_PROFILES), ['low', 'balanced', 'max']);
  const sample = R2.buildPerfSample([
    { pid: 10, type: 'Tab', memory: { workingSetSize: 204800 }, cpu: { percentCPUUsage: 12.34 } },
    { pid: 20, type: 'Browser', memory: { workingSetSize: 102400 }, cpu: { percentCPUUsage: 1.2 } },
  ], { t1: 10 }, [{ id: 't1', title: 'Alpha', url: 'https://a.test/' }, { id: 't2', title: 'Beta', url: 'https://b.test/' }], 1000);
  assert.equal(sample.totalMB, 300);
  assert.equal(sample.cpu, 13.5);
  assert.equal(sample.tabMB, 200);
  assert.equal(sample.otherMB, 100);
  assert.equal(sample.tabs.length, 2);
  assert.equal(sample.tabs[0].mb, 200);
  assert.equal(sample.tabs[1].mb, null);
  const recs = R2.perfRecommendations(sample, { memoryWarnMB: 100, cpuWarnPercent: 5 });
  assert.ok(Array.isArray(recs) && recs.length >= 1);
  const hist = R2.pushPerfHistory([], sample, 2);
  assert.equal(hist.length, 1);
  assert.ok(R2.pushPerfHistory(hist, { ...sample, at: 2000 }, 2).length === 2);
  const now = 1000000;
  const idleTab = { id: 't1', url: 'https://a.test/', lastActiveAt: now - 3600000, pinned: false, private: false, audible: false, hibernated: false };
  const opts = (extra = {}) => ({ activeId: 'other', idleMs: 5 * 60000, now, ...extra });
  assert.equal(R2.canHibernate(idleTab, opts()), true, 'an idle background tab can hibernate');
  assert.equal(R2.canHibernate(idleTab, opts({ activeId: 't1' })), false, 'the active tab never hibernates');
  assert.equal(R2.canHibernate({ ...idleTab, pinned: true }, opts()), false, 'pinned tabs never hibernate');
  assert.equal(R2.canHibernate({ ...idleTab, private: true }, opts()), false, 'private tabs never hibernate');
  assert.equal(R2.canHibernate({ ...idleTab, audible: true }, opts()), false, 'audible tabs never hibernate');
  assert.equal(R2.canHibernate({ ...idleTab, hibernated: true }, opts()), false, 'hibernated tabs are skipped');
  assert.equal(R2.canHibernate(idleTab, opts({ idleMs: 120 * 60000 })), false, 'not idle long enough');
  assert.equal(R2.canHibernate({ ...idleTab, url: 'about:newtab' }, opts()), false, 'internal pages never hibernate');
  assert.equal(R2.canHibernate({ ...idleTab, lastActiveAt: now - 60000 }, opts()), false, 'recent activity blocks hibernation');
});

test('R2 containers use real persistent or in-memory partitions and match domains', () => {
  assert.ok(['personal', 'business', 'work', 'research', 'shopping', 'testing', 'temporary'].every((p) => R2.CONTAINER_PRESETS[p]));
  const c = R2.cleanContainer({ name: 'Work', preset: 'work', domains: ['Example.com', 'sub.example.com', 'bad domain', 'example.com'], color: 'purple' }, []);
  assert.equal(c.name, 'Work');
  assert.equal(c.preset, 'work');
  assert.deepEqual(c.domains, ['example.com', 'sub.example.com']);
  assert.equal(c.temporary, false);
  assert.match(R2.containerPartition(c), /^persist:satrine-container-c-/);
  const temp = R2.cleanContainer({ name: 'Temp', preset: 'temporary' }, [c.id]);
  assert.equal(temp.temporary, true);
  assert.ok(!R2.containerPartition(temp).startsWith('persist:'));
  assert.notEqual(temp.id, c.id, 'colliding ids get a new id');
  const again = R2.cleanContainer({ id: c.id, name: 'Dup', preset: 'personal' }, [c.id]);
  assert.notEqual(again.id, c.id);
  const list = [temp, c];
  assert.equal(R2.matchContainerForHost(list, 'sub.example.com').id, c.id);
  assert.equal(R2.matchContainerForHost(list, 'example.com').id, c.id);
  assert.equal(R2.matchContainerForHost(list, 'notexample.com'), null);
  const persisted = R2.cleanContainer({ id: 'same', name: 'Saved', preset: 'personal', domains: ['same.test'] }, []);
  const temporarySame = R2.cleanContainer({ id: 'same', name: 'Temp', preset: 'temporary', domains: ['same.test'] }, []);
  assert.equal(R2.matchContainerForHost([temporarySame, persisted], 'same.test').id, 'same', 'saved container wins over temporary');
});

test('R2 display rules: presets, website rules, exclusions and CSS generation', () => {
  assert.ok(R2.DISPLAY_PRESETS.night && R2.DISPLAY_PRESETS['high-contrast'] && R2.DISPLAY_PRESETS.comfortable && R2.DISPLAY_PRESETS.standard && R2.DISPLAY_PRESETS.custom);
  const neutral = R2.cleanDisplayConfig({});
  assert.equal(R2.ruleIsNeutral(neutral.rule), true);
  assert.equal(R2.displayCss(neutral.rule), '');
  assert.equal(R2.effectiveDisplayRule(neutral, 'example.com'), null);
  const night = R2.cleanDisplayRule(R2.DISPLAY_PRESETS.night.rule);
  assert.equal(R2.ruleIsNeutral(night), false);
  const css = R2.displayCss(night);
  assert.match(css, /invert\(1\) hue-rotate\(180deg\)/);
  assert.match(css, /max-width: 74ch/);
  assert.match(css, /Georgia/);
  const cfg = R2.cleanDisplayConfig({ enabled: true, rule: night, sites: { 'example.com': { mode: 'light', background: 'default' } }, exclusions: ['bank.test'] });
  assert.equal(R2.effectiveDisplayRule(cfg, 'example.com').mode, 'light', 'site rule wins');
  assert.equal(R2.effectiveDisplayRule(cfg, 'bank.test'), null, 'exclusion removes the global rule');
  assert.equal(R2.effectiveDisplayRule(cfg, 'other.test').mode, 'dark', 'global rule applies elsewhere');
  assert.equal(R2.effectiveDisplayRule(R2.cleanDisplayConfig({ enabled: false, rule: night }), 'other.test'), null);
  const hc = R2.cleanDisplayRule(R2.DISPLAY_PRESETS['high-contrast'].rule);
  assert.match(R2.displayCss(hc), /#ffd400/);
  assert.equal(R2.cleanDisplayRule({ fontSize: 9999, zoom: 1, mode: 'weird' }).fontSize, 140);
  assert.equal(R2.cleanDisplayRule({ zoom: 1 }).zoom, 50);
  assert.equal(R2.cleanDisplayRule({ mode: 'weird' }).mode, 'off');
});

// ---------------------------------------------------------------------------
// Release 3
// ---------------------------------------------------------------------------
test('R3 MultiView rects cover the area for all four layouts without overlap', () => {
  assert.deepEqual(Object.keys(R3.MULTIVIEW_LAYOUTS).sort(), ['2h', '2v', '3', '4']);
  const area = { x: 10, y: 20, width: 1000, height: 600 };
  for (const layout of Object.keys(R3.MULTIVIEW_LAYOUTS)) {
    const rects = R3.computeMultiRects(area, layout, [0.5, 0.5]);
    assert.equal(rects.length, R3.MULTIVIEW_LAYOUTS[layout].panes, `${layout} has the right pane count`);
    const total = rects.reduce((sum, r) => sum + r.width * r.height, 0);
    assert.ok(total > 0 && total < area.width * area.height, `${layout} panes use real space with gaps`);
    for (const r of rects) { assert.ok(r.width > 10 && r.height > 10); assert.ok(r.x >= area.x && r.y >= area.y && r.x + r.width <= area.x + area.width + 1 && r.y + r.height <= area.y + area.height + 1); }
    for (let i = 0; i < rects.length; i += 1) for (let j = i + 1; j < rects.length; j += 1) {
      const a = rects[i]; const b = rects[j];
      const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      assert.equal(overlap, false, `${layout}: panes ${i} and ${j} do not overlap`);
    }
  }
  const left = R3.computeMultiRects(area, '2v', [0.3, 0.5]);
  assert.ok(left[0].width < left[1].width, 'ratio 0.3 makes the left pane narrower');
  assert.deepEqual(R3.cleanRatios([5, -1]), [0.85, 0.15], 'out-of-range ratios are clamped and normalized');
  assert.deepEqual(R3.cleanRatios(null), [0.5, 0.5]);
  assert.deepEqual(R3.swapPanes(['a', 'b', 'c', 'd'], 0, 2), ['c', 'b', 'a', 'd']);
  assert.deepEqual(R3.swapPanes(['a', 'b'], 0, 9), ['a', 'b']);
  const multi = R3.cleanMultiState({ layout: '3', panes: ['t1', 't2', 't3', 't4'], active: true });
  assert.equal(multi.layout, '3');
  assert.deepEqual(R3.multiPaneIds(multi), ['t1', 't2', 't3']);
  assert.equal(multi.syncScroll, false);
});

test('R3 saved MultiView layouts keep their layout id and pages through save, clean and restore', () => {
  const src = read('lib/adv-main.js');
  const save = src.slice(src.indexOf('async multiSaveLayout('), src.indexOf('async multiRestoreLayout('));
  assert.match(save, /savedLayouts = \[\{ id, name: cleanText\(name, 50\), layout: layout\.layout, entries, ratios/, 'multiSaveLayout stores the layout id string, not the layout object');
  const cleaned = R3.cleanMultiState({ savedLayouts: [{ id: 'mv-qa', name: 'QA Grid', layout: '4', ratios: [0.4, 0.6], entries: [{ url: 'http://127.0.0.1/page1', title: 'One' }, { url: 'http://127.0.0.1/page2', title: 'Two' }, { url: 'http://127.0.0.1/page3', title: 'Three' }, { url: 'http://127.0.0.1/page4', title: 'Four' }] }] });
  assert.equal(cleaned.savedLayouts.length, 1);
  assert.equal(cleaned.savedLayouts[0].layout, '4', 'a saved four-pane layout keeps its layout');
  assert.equal(cleaned.savedLayouts[0].entries.length, 4, 'all pane pages are kept');
  const restore = src.slice(src.indexOf('async multiRestoreLayout('), src.indexOf('async multiDeleteLayout('));
  assert.match(restore, /MULTIVIEW_LAYOUTS\[saved\.layout\]\.panes/, 'restore uses the saved layout pane count');
});

test('R3 session export removes private fields, import validates format, search and folders work', () => {
  const now = Date.UTC(2026, 6, 1);
  const items = [{ id: 's1', name: 'Research', description: 'Reading list', folderId: 'f1', createdAt: now, tabs: [{ url: 'https://a.test/page', title: 'A', pinned: true, group: 'g', cookie: 'secret', password: 'nope' }, { url: 'javascript:alert(1)', title: 'bad' }] }];
  const exp = R3.sanitizeSessionExport(items, now);
  assert.equal(exp.format, 'satrine-session-export');
  assert.equal(exp.sessions.length, 1);
  assert.equal(exp.sessions[0].tabs.length, 1, 'non-web pages are dropped');
  assert.equal(exp.sessions[0].tabs[0].cookie, undefined, 'cookies are never exported');
  assert.equal(exp.sessions[0].tabs[0].password, undefined, 'passwords are never exported');
  assert.match(exp.warning, /does not include passwords/i);
  assert.match(exp.warning, /private/i);
  const text = JSON.stringify(exp);
  const imp = R3.parseSessionImport(text, now);
  assert.equal(imp.ok, true);
  assert.equal(imp.sessions[0].name, 'Research');
  assert.equal(imp.sessions[0].tabs[0].url, 'https://a.test/page');
  assert.equal(R3.parseSessionImport('{oops').ok, false);
  assert.equal(R3.parseSessionImport('{"format":"other","sessions":[]}').ok, false);
  assert.equal(R3.parseSessionImport({ format: 'satrine-session-export', sessions: [{ name: 'Empty', tabs: [] }] }).ok, false);
  let list = R3.cleanSessionItem({ id: 's1', name: 'Research', folderId: 'f1', tabs: [{ url: 'https://a.test/x', title: 'X' }] }, []);
  assert.equal(list.id, 's1');
  assert.equal(R3.cleanSessionItem({ id: 's1', name: 'Dup', tabs: [{ url: 'https://b.test/' }] }, ['s1']).id === 's1', false);
  const folder = R3.cleanSessionFolder({ id: 'f1', name: 'Work' }, []);
  assert.equal(R3.searchSessions([list], 'a.test', [folder]).length, 1);
  assert.equal(R3.searchSessions([list], 'work', [folder]).length, 1);
  assert.equal(R3.searchSessions([list], 'nothing', [folder]).length, 0);
  assert.equal(R3.sessionBackups([1, 2, 3, 4, 5, 6, 7], 5).length, 5);
  assert.equal(R3.SESSION_TAB_LIMIT >= 100, true);
});

test('R3 command helpers: fuzzy search, aliases, custom sequences and recent list', () => {
  const items = [
    { id: 'open-tabs', title: 'Open Tab Command', subtitle: '', keywords: ['tabs', 'vertical'] },
    { id: 'open-trackers', title: 'Open Tracker Intelligence', subtitle: '', keywords: ['privacy'] },
    { id: 'new-tab', title: 'New tab', subtitle: '', keywords: ['open'] },
  ];
  assert.ok(R3.fuzzyScore('otc', 'Open Tab Command') > 0);
  assert.equal(R3.fuzzyScore('zzzz', 'Open Tab Command'), 0);
  assert.equal(R3.normalizeCommandQuery('  Open   Tabs '), 'open tabs');
  assert.equal(R3.filterCommands('trakr', items)[0].id, 'open-trackers', 'subsequence fuzzy search finds the tool');
  assert.equal(R3.filterCommands('', items).length, 3);
  assert.equal(R3.filterCommands('qqqqqq', items).length, 0);
  assert.deepEqual(R3.cleanAliases({ ' QA ': 'tool:media', '': 'x', bad: '' }), { qa: 'tool:media' });
  const customs = R3.cleanCustomCommands([{ name: 'Morning', description: 'Two steps', sequence: ['tool:media', 'open-trackers', ''] }, { name: 'Empty', sequence: [] }, { name: 'Long', sequence: Array.from({ length: 20 }, (_v, i) => `step-${i}`) }]);
  assert.equal(customs.length, 2);
  assert.equal(customs[0].sequence.length, 2);
  assert.equal(customs[1].sequence.length, 12);
  assert.equal(R3.sequenceLabel(['a', 'b'], (id) => id.toUpperCase()), 'A → B');
  let recent = [];
  for (const id of ['a', 'b', 'c', 'a']) recent = R3.pushRecentCommand(recent, id);
  assert.deepEqual(recent, ['a', 'c', 'b']);
  assert.equal(R3.cleanRecentCommands(['x', 'x', '', null]).length, 1);
});

test('R3 media helpers: speed steps, time format, prefs and session cleaning', () => {
  assert.equal(R3.stepMediaSpeed(1, 1), 1.25);
  assert.equal(R3.stepMediaSpeed(1, -1), 0.75);
  assert.equal(R3.stepMediaSpeed(0.25, -1), 0.25);
  assert.equal(R3.stepMediaSpeed(3, 1), 3);
  assert.equal(R3.formatMediaTime(0), '0:00');
  assert.equal(R3.formatMediaTime(75), '1:15');
  assert.equal(R3.formatMediaTime(3725), '1:02:05');
  const prefs = R3.cleanMediaPrefs({ defaultSpeed: 9, windowBounds: { x: 1, y: 2, width: 10, height: 10 } });
  assert.equal(prefs.defaultSpeed, 1);
  assert.deepEqual(prefs.windowBounds, { x: 1, y: 2, width: 240, height: 160 });
  assert.equal(prefs.rememberBounds, true);
  assert.equal(R3.cleanMediaPrefs({ defaultSpeed: 1.5, rememberBounds: false, keepFloatingOnTop: false, autoPip: true }).autoPip, true);
  const sess = R3.cleanMediaSession({ tabId: 't1', title: 'Clip', site: 'https://www.Example.com/x', volume: 5, rate: 99, subtitles: ['English', 'Deutsch'], artwork: 'javascript:alert(1)' });
  assert.equal(sess.volume, 1);
  assert.equal(sess.rate, 4);
  assert.deepEqual(sess.subtitles, ['English', 'Deutsch']);
  assert.equal(sess.artwork, '');
});

test('R3 connection report covers certificate states, third parties, failures, redirects and text export', () => {
  const now = Date.UTC(2026, 6, 1);
  const day = 86400000;
  const cert = { subject: 'CN=example.com', issuer: 'CN=Test CA', validFrom: new Date(now - 10 * day).toISOString(), validTo: new Date(now + 30 * day).toISOString(), fingerprint256: 'AA:BB' };
  assert.equal(R3.certStatus(cert, now).state, 'valid');
  assert.equal(R3.certStatus(cert, now).daysLeft, 30);
  assert.equal(R3.certStatus(cert, now + 40 * day).state, 'expired');
  assert.equal(R3.certStatus({ ...cert, validFrom: new Date(now + day).toISOString(), validTo: new Date(now + 10 * day).toISOString() }, now).state, 'not-yet-valid');
  assert.equal(R3.certStatus(null, now).state, 'unknown');
  const requests = [
    { url: 'https://example.com/', host: 'example.com', type: 'mainFrame', method: 'GET', status: 200, durationMs: 100 },
    { url: 'https://cdn.other.test/a.js', host: 'cdn.other.test', type: 'script', method: 'GET', status: 200, durationMs: 40 },
    { url: 'https://ads.tracker.test/p.gif', host: 'ads.tracker.test', type: 'image', method: 'GET', status: 0, blocked: true, error: 'net::ERR_BLOCKED_BY_CLIENT', durationMs: 1 },
    { url: 'https://cdn.other.test/missing.js', host: 'cdn.other.test', type: 'script', method: 'GET', status: 404, error: 'HTTP 404', durationMs: 20 },
    { url: 'http://example.com/old', host: 'example.com', type: 'mainFrame', method: 'GET', status: 301, redirectTo: 'https://example.com/new', durationMs: 5 },
  ];
  const report = R3.buildConnectionReport({ url: 'https://example.com/', pageHost: 'example.com', title: 'Example', https: true, tls: { protocol: 'TLSv1.3', cipher: 'AES' }, certificate: cert, dns: { addresses: [{ address: '93.184.216.34', family: 4 }] }, requests, probeNote: 'probe note', requestNote: 'request note' }, now);
  assert.equal(report.format, 'satrine-connection-report');
  assert.equal(report.https, true);
  assert.equal(report.summary.total, 5);
  assert.equal(report.summary.blocked, 1);
  assert.equal(report.summary.failed, 1, 'blocked requests are not counted as failures');
  assert.equal(report.summary.averageMs, 33);
  assert.equal(report.thirdParty.length, 2);
  assert.equal(report.thirdParty[0].host, 'cdn.other.test');
  assert.equal(report.thirdParty[0].count, 2);
  assert.equal(report.redirects.length, 1);
  assert.equal(report.redirects[0].to, 'https://example.com/new');
  assert.equal(report.certificateStatus.state, 'valid');
  assert.match(report.note, /does not prove that the website is honest, safe or official/);
  assert.match(report.requests[0].type, /Page/);
  const text = R3.reportToText(report);
  assert.match(text, /SATRINE CONNECTION REPORT/);
  assert.match(text, /HTTPS \(encrypted\)/);
  assert.match(text, /TLS: TLSv1\.3/);
  assert.match(text, /Certificate for: CN=example\.com/);
  assert.match(text, /Third-party connections: cdn\.other\.test \(2\)/);
  assert.match(text, /does not prove that the website is honest/);
  const plain = R3.reportToText(R3.buildConnectionReport({ url: 'http://local.test/', pageHost: 'local.test', https: false, dns: { addresses: [], error: 'lookup failed' }, requests: [] }));
  assert.match(plain, /Not HTTPS/);
  assert.match(plain, /no certificate to show/);
  assert.match(plain, /lookup failed/);
  assert.match(R3.reportFileName('https://www.Example.com/x', now), /^satrine-connection-report-example\.com-\d{8}-\d{4}\.json$/);
  assert.equal(R3.buildConnectionReport({ requests: Array.from({ length: 450 }, () => ({ url: 'https://x.test/' })) }).limitNote, 'Only the first 400 requests are included.');
});

// ---------------------------------------------------------------------------
// Wiring and source checks
// ---------------------------------------------------------------------------
test('All 15 advanced tools register a renderer panel and the Control Center has 10 categories', () => {
  const core = read('app/advanced.js');
  const all = APP_FILES.map((f) => read(f)).join('\n');
  assert.ok(core.includes("const CATEGORIES = ["), 'categories exist');
  for (const label of ['Privacy and Security', 'Tab and Workspace Management', 'Customization', 'Performance', 'Website Data', 'Network Diagnostics', 'Productivity', 'Media', 'Extensions', 'Session Management']) {
    assert.ok(core.includes(`label: '${label}'`), `category ${label}`);
  }
  for (const id of ALL_TOOLS) {
    assert.ok(new RegExp(`id: '${id}'`).test(core), `tool ${id} registered in the core list`);
    assert.ok(new RegExp(`R\\.render\\.${id} = `).test(all), `panel ${id} has a renderer`);
  }
  assert.ok(core.includes('(registry.init || [])') || core.includes('for (const fn of registry.init'), 'panel modules receive their context');
  assert.ok(core.includes("getElementById('advanced-button')") && core.includes('openTool(\'center\')'), 'toolbar button opens the Control Center');
  assert.equal(R2.defaultUiConfig().shortcuts['open-palette'], 'Ctrl+Shift+P', 'Quick Commands default shortcut is Ctrl+Shift+P');
  assert.equal(R2.defaultUiState().layouts[0].config.shortcuts['open-palette'], 'Ctrl+Shift+P', 'the default layout carries the shortcut');
  assert.ok(read('app/advanced-r3.js').includes('Ctrl + Shift + P'), 'the Quick Commands panel shows the default shortcut');
  assert.ok(core.includes("'open-palette': () => openPalette()") && core.includes('runShortcutAction'), 'the palette is in the shortcut action map');
  // Tool tabs: all 15 tools fit on screen in wrapped rows (no sideways scrolling) and each tab
  // tooltip explains the tool.
  const advCss = read('app/advanced.css');
  const tabsRule = (advCss.match(/\.adv-tabs\s*\{[^}]*\}/) || [''])[0];
  assert.match(tabsRule, /display:\s*grid/, 'the tool tab bar lays out the 15 tools in a grid');
  assert.match(tabsRule, /auto-fill/, 'the tool tab bar wraps the 15 tools into rows');
  assert.ok(!/overflow-x:\s*(auto|scroll)/.test(tabsRule), 'the tool tab bar does not scroll sideways');
  assert.ok(core.includes('const tip = `${x.no} ${x.title} — ${x.desc}`;'), 'each tool tab builds a tooltip with the tool description');
  assert.ok(core.includes('class="adv-tab-no"') && core.includes('class="adv-tab-name"'), 'each tool tab shows its number and name');
  assert.ok(core.includes('title="${attr(tip)}"'), 'the tool tab tooltip is escaped and shown on hover');
  assert.ok(core.includes('id="adv-tab-help"') && core.includes('updateTabHelp') && core.includes("'mouseover', 'mouseout', 'focusin', 'focusout'"), 'a help line shows what the hovered or focused tool does');
  assert.match(advCss, /body\[data-theme="light"\]:not\(\.high-contrast\) \.adv-tabs button \{/, 'the Light theme gives the tool tabs a readable light style');
  assert.match(advCss, /body\[data-theme="light"\]:not\(\.high-contrast\) \.adv-head-titles p \{/, 'the Light theme keeps the header explanation readable');
});

test('Every static advanced button, select and input has a handler (no dead controls)', () => {
  const files = APP_FILES;
  const def = { action: new Set(), change: new Set(), input: new Set() };
  const used = { action: new Set(), change: new Set(), input: new Set() };
  for (const f of files) {
    const text = read(f);
    for (const m of text.matchAll(/R\.(actions|changes|inputs)\['([^']+)'\]\s*=/g)) {
      const kind = m[1] === 'actions' ? 'action' : (m[1] === 'changes' ? 'change' : 'input');
      def[kind].add(m[2]);
    }
    if (f.endsWith('advanced.js')) {
      const grab = (name) => { const i = text.indexOf(`const ${name} = {`); if (i < 0) return ''; const j = text.indexOf('\n  };', i); return text.slice(i, j); };
      for (const m of grab('coreActions').matchAll(/'([a-z0-9-]+)':/g)) def.action.add(m[1]);
      for (const m of grab('coreChanges').matchAll(/'([a-z0-9-]+)':/g)) def.change.add(m[1]);
      for (const m of grab('coreInputs').matchAll(/'([a-z0-9-]+)':/g)) def.input.add(m[1]);
    }
    for (const m of text.matchAll(/data-adv-action="([a-zA-Z0-9-]+)"/g)) used.action.add(m[1]);
    for (const m of text.matchAll(/data-adv-change="([a-zA-Z0-9-]+)"/g)) used.change.add(m[1]);
    for (const m of text.matchAll(/data-adv-input="([a-zA-Z0-9-]+)"/g)) used.input.add(m[1]);
    for (const m of text.matchAll(/btn\((?:`[^`]*`|'[^']*'|"[^"]*")\s*,\s*'([^']+)'/g)) used.action.add(m[1]);
    for (const m of text.matchAll(/seg\([^\n]*?,\s*'([^']+)',\s*\{/g)) used.action.add(m[1]);
  }
  // Dynamic names built in core (palette list etc.) are covered by coreActions.
  used.action.delete('palette-run');
  for (const kind of ['action', 'change', 'input']) {
    const missing = [...used[kind]].filter((name) => !def[kind].has(name));
    assert.deepEqual(missing, [], `every ${kind} in the advanced UI has a handler: ${missing.join(', ')}`);
  }
  assert.ok(def.action.size > 150, 'the advanced UI has real handlers (not a mock)');
  assert.ok(used.action.size > 100);
});

test('Every advanced action called from the renderer exists in the main process table', () => {
  const main = read('lib/adv-main.js');
  const block = main.slice(main.indexOf('const methods = {'), main.indexOf('async function call(method, payload)'));
  const methods = new Set([...block.matchAll(/^    (?:async )?([a-zA-Z0-9_]+)\(/gm)].map((m) => m[1]));
  const called = new Set();
  for (const f of [...APP_FILES, 'app/media-float.js']) {
    const text = read(f);
    for (const m of text.matchAll(/(?:C\.call|C\.api\.advCall|api\.advCall|call)\(\s*'([a-zA-Z0-9_]+)'/g)) called.add(m[1]);
  }
  called.add('state'); called.add('mediaState'); called.add('mediaCmd');
  const missing = [...called].filter((name) => !methods.has(name));
  assert.deepEqual(missing, [], `renderer calls only real main-process methods: ${missing.join(', ')}`);
  assert.ok(methods.has('sitePermission') && methods.has('tabHibernate') && methods.has('containerCreate') && methods.has('multiSet') && methods.has('sessionRestore') && methods.has('mediaCmd') && methods.has('connReport'));
  assert.ok(main.includes("ipcMain.handle('adv:call'"), 'single validated advanced IPC entry');
  assert.ok(/isTrustedSender\(event\)/.test(main.slice(main.indexOf("ipcMain.handle('adv:call'") - 40, main.indexOf("ipcMain.handle('adv:call'") + 160)), 'advanced IPC checks the sender');
  assert.ok(main.includes('renameSync') && main.includes('.tmp'), 'advanced.json is written to a temp file and renamed');
  assert.ok(main.includes("ipcMain.on('adv:float-cmd'"), 'floating remote commands are handled');
  assert.ok(/action === 'return'/.test(main), 'floating remote can return to the original tab');
  assert.ok(main.includes('async pageScroll('), 'scroll gestures use the pageScroll method');
});

test('Source wiring: main.js, preload.js, index.html and renderer.js integrate Advanced Mode without removing existing features', () => {
  const main = read('main.js');
  const preload = read('preload.js');
  const html = read('app/index.html');
  const renderer = read('app/renderer.js');
  const tabPreload = read('app/tab-preload.js');
  for (const needle of [
    "require('./lib/adv-main')", 'createAdvanced(', 'advanced.init()', 'advanced.shutdown()', 'advanced.sessions()', 'advanced.decidePermission', 'advanced.trackerDecision', 'advanced.httpsOnlyOverride',
    'advanced.onBeforeSendHeaders', 'advanced.onWillDownload', 'advanced.onRequestCompleted', 'advanced.onRequestError', 'advanced.onRequestRedirect', 'advanced.attachTab', 'advanced.applyLayout',
    'advanced.onTabActivated', 'advanced.popupBlocked', 'advanced.filterTabMenu', 'advanced.isExtensionDisabled', 'advanced.applyLayout',
    "label: 'Advanced'", "accelerator: 'CmdOrCtrl+Alt+P'", "accelerator: 'CmdOrCtrl+Shift+P'",
  ]) assert.ok(main.includes(needle), `main.js contains ${needle}`);
  assert.ok(!/Password Vault[\s\S]{0,160}CmdOrCtrl\+Shift\+P'/.test(main), 'Password Vault no longer uses Ctrl+Shift+P');
  assert.ok(main.includes('sendCommand,') || main.includes('sendCommand:'), 'main gives the advanced module a way to notify the renderer');
  assert.ok(read('lib/adv-main.js').includes("sendCommand('adv-event'"), 'the advanced module sends adv-event notifications');
  assert.ok(renderer.includes('SatrineAdvanced.onCommand'), 'the renderer forwards browser commands to Advanced Mode');
  assert.ok(read('app/advanced.js').includes("payload.command === 'adv-event'"), 'the advanced core handles adv-event notifications');
  assert.ok(preload.includes('advCall:'), 'preload exposes advCall');
  assert.ok(preload.includes("ipcRenderer.invoke('adv:call'"), 'preload advCall uses the advanced IPC channel');
  const cssIdx = html.indexOf('advanced.css');
  const r1Idx = html.indexOf('advanced-r1.js');
  const r2Idx = html.indexOf('advanced-r2.js');
  const r3Idx = html.indexOf('advanced-r3.js');
  const coreIdx = html.indexOf('src="advanced.js"');
  const rIdx = html.indexOf('src="renderer.js"');
  assert.ok(cssIdx > 0 && r1Idx > 0 && r2Idx > 0 && r3Idx > 0 && coreIdx > 0 && rIdx > 0, 'index.html loads the advanced styles, panels and core');
  assert.ok(r1Idx < r2Idx && r2Idx < r3Idx && r3Idx < coreIdx && coreIdx < rIdx, 'scripts load in order: panels, core, renderer');
  assert.ok(html.includes('id="advanced-button"') && html.includes('id="easy-bar"'), 'advanced button is added and the Easy bar is kept');
  const newtab = read('app/newtab.html');
  assert.ok(newtab.includes('.adv-home-bar { display: none; position: fixed; left: 20px; bottom: 18px; z-index: 5; }'), 'the homepage Control Center bar floats in the bottom-left corner');
  assert.ok(newtab.includes('html.mode-advanced .adv-home-bar { display: flex; }'), 'the homepage Control Center button shows in Advanced Mode only');
  const newtabAdvIdx = newtab.indexOf('id="newtab-advanced-button"');
  assert.ok(newtabAdvIdx > newtab.indexOf('</main>') && newtabAdvIdx < newtab.indexOf('id="newtab-themes-button"'), 'the homepage Control Center button sits with the floating corner controls, not in the page content');
  for (const needle of ['window.SatrineUI', 'SatrineAdvanced.attach', 'SatrineAdvanced.render', "modal.type.indexOf('adv-') === 0", 'SatrineAdvanced.onCommand', 'SatrineAdvanced.onBrowserState']) {
    assert.ok(renderer.includes(needle), `renderer.js contains ${needle}`);
  }
  for (const needle of ["'adv-display'", "'adv-consent-mode'", "'adv-consent-apply'", "'adv:media-cmd'", "'adv-scroll-apply'", "'adv:consent-detected'", "'adv:media-state'", "'adv:gesture'", "'adv-scroll-msg'", 'satrine-adv-display']) {
    assert.ok(tabPreload.includes(needle), `tab-preload.js contains ${needle}`);
  }
});

test('Advanced Mode files avoid placeholders, remote code and unsafe HTML injection', () => {
  const files = [...APP_FILES, 'lib/adv-release1.js', 'lib/adv-release2.js', 'lib/adv-release3.js', 'lib/adv-main.js', 'app/media-float.js', 'app/media-float-preload.js', 'app/advanced.css', 'app/media-float.html'];
  for (const f of files) {
    const text = read(f);
    assert.ok(!/\bFIXME\b|coming soon|not implemented yet|lorem ipsum|dummy data|fake stats|under construction/i.test(text), `${f} has no placeholder text`);
    assert.ok(!/\beval\s*\(|new Function\s*\(/.test(text), `${f} does not evaluate strings as code`);
    assert.ok(!/dangerouslySetInnerHTML|insertAdjacentHTML|outerHTML\s*=/.test(text), `${f} does not inject raw HTML through DOM sinks`);
    const rawVars = (text.match(/innerHTML\s*=\s*[A-Za-z_$][\w$]*\s*;/g) || []).filter((m) => !/paletteListHtml/.test(m));
    assert.deepEqual(rawVars, [], `${f} does not inject raw variables with innerHTML`);
  }
  for (const f of APP_FILES) {
    const text = read(f);
    assert.ok(!/https?:\/\/(?!127\.0\.0\.1|localhost|www\.w3\.org|example|\$\{)/.test(text), `${f} makes no remote requests`);
    assert.ok(!/\bfetch\s*\(|XMLHttpRequest|WebSocket\s*\(/.test(text), `${f} does not use network APIs directly`);
  }
  const core = read('app/advanced.js');
  assert.ok(core.includes("const h = (value) => String(value == null ? '' : value).replace(/[&<>\"']/g"), 'the shared HTML escape helper is defined');
  assert.ok(core.includes('const attr = (value) => h(value)'), 'attributes use the same escape helper');
  assert.ok(read('app/advanced.css').includes('.adv-card') && read('app/advanced.css').includes('@media'), 'advanced styles exist and include responsive rules');
});

test('Media floating window uses a locked-down preload with only the needed bridge', () => {
  const preload = read('app/media-float-preload.js');
  const html = read('app/media-float.html');
  const js = read('app/media-float.js');
  assert.ok(preload.includes("exposeInMainWorld('satrineFloat'"), 'bridge is exposed');
  assert.ok(preload.includes('adv:float-cmd') && preload.includes('adv:float-state'), 'bridge has state and commands');
  assert.ok(!/require\s*\(/.test(js) && !/ipcRenderer/.test(js), 'the floating window page has no direct Node access');
  assert.ok(html.includes('src="media-float.js"'), 'floating page loads its script');
  assert.ok(/preload:\s*FLOAT_PRELOAD/.test(read('lib/adv-main.js')) && preload.includes("exposeInMainWorld('satrineFloat'"), 'the main process attaches the floating preload');
  assert.ok(html.includes('Content-Security-Policy'), 'floating page has a content security policy');
});

test('Documentation exists for Advanced Mode with the 15 features and limitations', () => {
  const docPath = path.join(ROOT, 'docs', 'ADVANCED_MODE.md');
  assert.ok(fs.existsSync(docPath), 'docs/ADVANCED_MODE.md exists');
  const doc = fs.readFileSync(docPath, 'utf8');
  for (const name of ['Site Control Center', 'Tracker Intelligence', 'Tab Command', 'Bookmark Intelligence', 'Cookie Control', 'Extension Permissions', 'Interface Architect', 'Performance Profiles', 'Smart Containers', 'Universal Display', 'MultiView', 'Session Vault', 'Quick Commands', 'Media Studio', 'Connection Inspector']) {
    assert.ok(doc.includes(name), `ADVANCED_MODE.md documents ${name}`);
  }
  assert.match(doc, /limitation/i);
  const tracker = path.join(ROOT, 'docs', 'ADVANCED_DEVELOPMENT_TRACKER.md');
  assert.ok(fs.existsSync(tracker), 'docs/ADVANCED_DEVELOPMENT_TRACKER.md exists');
  const tr = fs.readFileSync(tracker, 'utf8');
  assert.match(tr, /Release 1/); assert.match(tr, /Release 2/); assert.match(tr, /Release 3/);
  assert.match(tr, /limitation/i);
});

test('code review fixes: bookmark backup import keeps tag and note keys for the imported bookmarks', () => {
  const parsed = R1.validateBookmarkImport(JSON.stringify({
    kind: 'satrine-bookmarks',
    bookmarks: [{ id: 'b-orig', url: 'https://example.com/a', title: 'A', folder: 'Bar' }],
    meta: { 'b-orig': { tags: ['read'], description: 'A note', lastVisitedAt: 1234 } },
  }));
  assert.equal(parsed.ok, true);
  assert.equal(parsed.bookmarks[0].id, 'b-orig', 'the backup id is kept so its meta can be found');
  assert.deepEqual(parsed.meta['b-orig'].tags, ['read']);
});
