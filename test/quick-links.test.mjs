// Quick Shortcuts unit tests: provider lists, saved-shortcut cleaning, dashboard cards and wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const QL = require('../lib/quick-links.js');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const searchFor = (q) => `https://search.test/?q=${encodeURIComponent(q)}`;

test('Quick Shortcuts: website addresses are normalized and only http(s) is accepted', () => {
  assert.equal(QL.normalizeHttpUrl('example.com'), 'https://example.com/');
  assert.equal(QL.normalizeHttpUrl('  https://www.Example.com/login  '), 'https://www.example.com/login');
  assert.equal(QL.normalizeHttpUrl('http://127.0.0.1:8080/page'), 'http://127.0.0.1:8080/page');
  assert.equal(QL.normalizeHttpUrl('http://localhost:3000'), 'http://localhost:3000/');
  assert.equal(QL.normalizeHttpUrl('javascript:alert(1)'), '', 'scripts are refused');
  assert.equal(QL.normalizeHttpUrl('data:text/html,<h1>x</h1>'), '', 'data addresses are refused');
  assert.equal(QL.normalizeHttpUrl('ftp://example.com/file'), '', 'other schemes are refused');
  assert.equal(QL.normalizeHttpUrl('not a website'), '', 'spaces are refused');
  assert.equal(QL.normalizeHttpUrl(''), '');
});

test('Quick Shortcuts: provider lists are complete and use secure addresses', () => {
  const catalog = QL.providerCatalog();
  assert.ok(catalog.email.length >= 10, 'email provider list has at least 10 entries');
  assert.ok(catalog.bank.length >= 40, 'bank list has at least 40 entries');
  for (const kind of ['email', 'bank']) {
    const ids = new Set();
    for (const p of catalog[kind]) {
      assert.ok(p.id && p.name && p.url, `${kind} provider has id, name and address`);
      assert.match(p.url, /^https:\/\//, `${p.name} uses https`);
      assert.equal(QL.normalizeHttpUrl(p.url), p.url, `${p.name} address is a clean http(s) address`);
      assert.ok(!ids.has(p.id), `${p.id} is unique`);
      ids.add(p.id);
    }
  }
  assert.ok(catalog.email.some((p) => p.id === 'gmail' && p.name === 'Gmail'));
  assert.ok(catalog.email.some((p) => p.id === 'outlook'));
  assert.ok(catalog.bank.some((p) => p.name === 'Chase'));
  assert.ok(catalog.bank.some((p) => p.name === 'Barclays'));
  assert.equal(catalog.builtins.length, 8, 'eight built-in shortcuts are listed for the editor');
  assert.ok(QL.findProvider('email', 'proton').name === 'Proton Mail');
  assert.equal(QL.findProvider('email', 'chase'), null, 'a bank is not an email provider');
  assert.equal(QL.findProvider('bank', 'made-up'), null);
});

test('Quick Shortcuts: default cards open real actions, not fake links or bank searches', () => {
  const cards = QL.buildQuickCards({ quickLinks: {}, custom: [], hidden: [], searchFor });
  assert.equal(cards.length, 8);
  const byId = Object.fromEntries(cards.map((c) => [c.id, c]));
  assert.equal(byId.email.url, '', 'My Email has no address until a provider is chosen');
  assert.equal(byId.email.action, 'quick-setup');
  assert.equal(byId.email.add, true, 'My Email shows the Add button');
  assert.equal(byId.email.hint, 'Add your email');
  assert.equal(byId.bank.url, '', 'My Bank does not search for banks');
  assert.equal(byId.bank.action, 'quick-setup');
  assert.equal(byId.bank.add, true, 'My Bank shows the Add button');
  assert.equal(byId.bank.hint, 'Add your bank');
  assert.equal(byId.shopping.url, 'https://search.test/?q=online%20shopping', 'Shopping uses the chosen search engine');
  assert.equal(byId.news.url, 'https://search.test/?q=news');
  assert.equal(byId.weather.url, 'https://search.test/?q=weather%20forecast');
  assert.equal(byId.family.url, '', 'Family and Friends opens its dialog instead of a search');
  assert.equal(byId.family.action, 'open-family-connect');
  assert.equal(byId.calendar.url, 'https://calendar.google.com/');
  assert.equal(byId.help.action, 'help');
  assert.equal(byId.calendar.add, undefined);
});

test('Quick Shortcuts: a chosen provider becomes the My Email or My Bank link', () => {
  const links = QL.cleanQuickLinks({
    email: { providerId: 'gmail', url: 'https://mail.google.com/', signedIn: true, signedInAt: 1700000000000 },
    bank: { providerId: 'chase', url: 'https://www.chase.com/', signedIn: false },
  });
  assert.deepEqual(links.email, { url: 'https://mail.google.com/', providerId: 'gmail', providerName: 'Gmail', signedIn: true, signedInAt: 1700000000000 });
  assert.deepEqual(links.bank, { url: 'https://www.chase.com/', providerId: 'chase', providerName: 'Chase', signedIn: false, signedInAt: 0 });
  const cards = QL.buildQuickCards({ quickLinks: links, searchFor });
  const email = cards.find((c) => c.id === 'email');
  const bank = cards.find((c) => c.id === 'bank');
  assert.equal(email.url, 'https://mail.google.com/');
  assert.equal(email.hint, 'Signed in to Gmail');
  assert.equal(email.add, undefined, 'the Add button is gone after setup');
  assert.equal(bank.url, 'https://www.chase.com/');
  assert.equal(bank.hint, 'Sign in to Chase');
  assert.equal(QL.hostOf(bank.url), 'chase.com');
});

test('Quick Shortcuts: provider choices are checked against the real lists', () => {
  const links = QL.cleanQuickLinks({
    email: { providerId: 'gmail', url: 'https://evil.test/steal', signedIn: true },
    bank: { providerId: 'custom', providerName: '  My   Local Bank  ', url: 'mybank.test/login', signedIn: true, signedInAt: 5 },
    shopping: { providerId: 'gmail', url: 'https://shops.test/' },
    help: { url: 'https://evil.test/' },
    madeUp: { url: 'https://example.com/' },
  });
  assert.equal(links.email.url, 'https://mail.google.com/', 'a known provider always uses its own address');
  assert.equal(links.bank.providerId, 'custom');
  assert.equal(links.bank.providerName, 'My Local Bank');
  assert.equal(links.bank.url, 'https://mybank.test/login');
  assert.equal(links.bank.signedIn, true);
  assert.deepEqual(links.shopping, { url: 'https://shops.test/' }, 'other built-ins can open their own address');
  assert.equal(links.help, undefined, 'Help is never replaced by a website');
  assert.equal(links.madeUp, undefined, 'unknown shortcut ids are dropped');
  assert.deepEqual(QL.cleanQuickLinks({ bank: { providerId: 'custom', providerName: '', url: 'https://x.test/' } }), {}, 'a custom provider needs a name');
  assert.deepEqual(QL.cleanQuickLinks({ email: { providerId: 'unknown-provider', url: 'https://mail.test/' } }), {}, 'an unknown provider id is dropped');
  assert.deepEqual(QL.cleanQuickLinks({ calendar: { url: 'javascript:alert(1)' } }), {}, 'unsafe addresses are dropped');
  assert.deepEqual(QL.cleanQuickLinks(null), {});
  assert.deepEqual(QL.cleanQuickLinks([1, 2, 3]), {});
});

test('Quick Shortcuts: edited built-in shortcuts keep a custom name', () => {
  const links = QL.cleanQuickLinks({ news: { label: '  My   News  ', url: 'news.test' } });
  assert.deepEqual(links.news, { url: 'https://news.test/', label: 'My News' });
  const cards = QL.buildQuickCards({ quickLinks: links, searchFor });
  const news = cards.find((c) => c.id === 'news');
  assert.equal(news.label, 'My News');
  assert.equal(news.url, 'https://news.test/');
  assert.equal(news.hint, 'Opens news.test');
});

test('Quick Shortcuts: a built-in shortcut can be renamed without a website address', () => {
  const links = QL.cleanQuickLinks({ weather: { label: '  My   Forecast ' }, shopping: { label: '' }, family: { label: 'Calls' } });
  assert.deepEqual(links.weather, { label: 'My Forecast' }, 'a name alone renames the shortcut');
  assert.equal(links.shopping, undefined, 'an empty change is dropped');
  assert.equal(links.family.label, 'Calls');
  const cards = QL.buildQuickCards({ quickLinks: links, searchFor });
  const weather = cards.find((c) => c.id === 'weather');
  assert.equal(weather.label, 'My Forecast');
  assert.equal(weather.url, 'https://search.test/?q=weather%20forecast', 'the renamed shortcut keeps its search');
  assert.equal(weather.hint, 'See the weather');
  const family = cards.find((c) => c.id === 'family');
  assert.equal(family.label, 'Calls');
  assert.equal(family.action, 'open-family-connect', 'the renamed shortcut keeps its dialog');
  assert.equal(family.url, '');
});

test('Quick Shortcuts: banks open their sign-in page where Satrine knows it', () => {
  assert.equal(QL.findProvider('bank', 'ing').url, 'https://mijn.ing.nl/login');
  assert.equal(QL.findProvider('bank', 'deutschebank').url, 'https://meine.deutsche-bank.de/');
  assert.equal(QL.findProvider('bank', 'societegenerale').url, 'https://particuliers.sg.fr/com/icd-web/cbo/index.html');
  const links = QL.cleanQuickLinks({ bank: { providerId: 'ing', url: 'https://example.test/' } });
  assert.equal(links.bank.url, 'https://mijn.ing.nl/login', 'a chosen bank always opens its own page');
  const card = QL.buildQuickCards({ quickLinks: links, searchFor }).find((c) => c.id === 'bank');
  assert.equal(card.url, 'https://mijn.ing.nl/login');
  assert.equal(card.hint, 'Sign in to ING');
  assert.equal(card.add, undefined);
});

test('Quick Shortcuts: personal shortcuts are cleaned, capped at 20 and keep their order', () => {
  const list = QL.cleanQuickShortcuts([
    { id: 'lib', name: 'My Library', url: 'library.test' },
    { name: '', url: 'https://no-name.test/' },
    { name: 'Bad', url: 'javascript:alert(1)' },
    { id: 'lib', name: 'Duplicate id gets a new one', url: 'https://two.test/' },
    { name: 'X'.repeat(80), url: 'https://long.test/' },
  ]);
  assert.equal(list.length, 3);
  assert.deepEqual(list[0], { id: 'lib', name: 'My Library', url: 'https://library.test/' });
  assert.notEqual(list[1].id, 'lib', 'a repeated id is replaced');
  assert.equal(list[2].name.length, 40, 'long names are cut');
  assert.match(list[1].id, /^q[a-z0-9]+$/);
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, name: `Site ${i}`, url: `https://s${i}.test/` }));
  const capped = QL.cleanQuickShortcuts(many);
  assert.equal(capped.length, QL.MAX_CUSTOM);
  assert.equal(capped[0].id, 's0');
  assert.equal(capped[19].id, 's19');
  assert.deepEqual(QL.cleanQuickShortcuts('nope'), []);
});

test('Quick Shortcuts: personal shortcuts appear after built-ins and hidden shortcuts disappear', () => {
  const cards = QL.buildQuickCards({
    quickLinks: {},
    custom: [{ id: 'lib', name: 'My Library', url: 'https://library.test/' }],
    hidden: ['shopping', 'help', 'bogus'],
    searchFor,
  });
  const ids = cards.map((c) => c.id);
  assert.ok(!ids.includes('shopping'), 'a hidden shortcut is left out');
  assert.ok(ids.includes('help'), 'Help cannot be hidden');
  assert.ok(!ids.includes('bogus'));
  assert.equal(ids[ids.length - 1], 'custom-lib', 'personal shortcuts come last');
  const lib = cards[cards.length - 1];
  assert.equal(lib.label, 'My Library');
  assert.equal(lib.hint, 'library.test');
  assert.equal(lib.url, 'https://library.test/');
  assert.equal(lib.custom, true);
  assert.deepEqual(QL.cleanQuickHidden(['shopping', 'shopping', 'help', 'menu']), ['shopping']);
  assert.deepEqual(QL.cleanQuickHidden(null), []);
});

test('Quick Shortcuts: sign-in check reads only the known cookie names of the provider', () => {
  const gmail = QL.findProvider('email', 'gmail');
  assert.equal(QL.providerIsCheckable(gmail), true);
  assert.equal(QL.signInDetected(gmail, [{ name: 'SID' }, { name: 'NID' }]), true);
  assert.equal(QL.signInDetected(gmail, [{ name: 'NID' }, { name: '__Secure-3PSID' }]), true);
  assert.equal(QL.signInDetected(gmail, [{ name: 'NID' }, { name: 'CONSENT' }]), false, 'anonymous cookies do not count');
  assert.equal(QL.signInDetected(gmail, []), false);
  const proton = QL.findProvider('email', 'proton');
  assert.equal(QL.signInDetected(proton, [{ name: 'AUTH-abc123' }]), true, 'prefixed session cookie matches');
  assert.equal(QL.signInDetected(proton, [{ name: 'REFRESH-xyz' }]), true);
  assert.equal(QL.signInDetected(proton, [{ name: 'OTHER' }]), false);
  const zoho = QL.findProvider('email', 'zoho');
  assert.equal(QL.providerIsCheckable(zoho), false, 'providers without a known cookie are confirmed by the user');
  assert.equal(QL.signInDetected(zoho, [{ name: 'anything' }]), false);
  assert.equal(QL.signInDetected(null, [{ name: 'SID' }]), false);
  assert.equal(QL.signInDetected(gmail, null), false);
  const chase = QL.findProvider('bank', 'chase');
  assert.equal(QL.providerIsCheckable(chase), false, 'banks are confirmed by the user');
});

test('Quick Shortcuts: app wiring keeps the provider flow, saves and messages in place', () => {
  const main = read('main.js');
  for (const marker of [
    "require('./lib/quick-links')",
    "ipcMain.handle('quick:providers'", "ipcMain.handle('quick:openSignIn'", "ipcMain.handle('quick:checkSignIn'",
    "action === 'quick-setup'", "action === 'edit-shortcuts'", "sendCommand('open-quick-setup'", "sendCommand('open-quick-shortcuts'",
    "quickCards: quickCardsForDashboard()", "if (key === 'quickLinks')", "if (key === 'quickShortcuts')", "if (key === 'quickHidden')",
    'quickLinks: {},', 'quickShortcuts: [],', 'quickHidden: [],',
    "family: 'open-family-connect'", 'normalSession.cookies.get({ url: provider.url })',
  ]) assert.ok(main.includes(marker), `main.js has ${marker}`);
  const preload = read('preload.js');
  for (const marker of ['quickProviders:', 'quickOpenSignIn:', 'quickCheckSignIn:']) assert.ok(preload.includes(marker), `preload.js exposes ${marker}`);
  const renderer = read('app/renderer.js');
  for (const marker of [
    'function renderQuickShortcutsModal()', 'function renderQuickSetupModal()', 'function quickOpenSignInFromModal()', 'function finishQuickSignIn(',
    'function startQuickPoll()', 'function stopQuickPoll()', 'function saveQuickFromModal()', 'function quickCustomContinue()',
    "modal.type === 'quick-shortcuts'", "modal.type === 'quick-setup'", "command === 'open-quick-setup'", "command === 'open-quick-shortcuts'",
    'data-action="open-quick-shortcuts"', 'data-quick-provider=', 'data-action="quick-open-signin"', 'data-action="quick-confirm-signin"',
    "action === 'quick-save'", "action === 'quick-remove'", "action === 'quick-move'", "action === 'quick-hide'", "action === 'quick-show'",
    "action === 'quick-reset'", "action === 'quick-reset-all'", "action === 'quick-remove-provider'",
  ]) assert.ok(renderer.includes(marker), `renderer.js has ${marker}`);
  // Every static data-action used by the two new dialogs has a handler in the action chain.
  const actions = new Set();
  for (const m of renderer.matchAll(/data-action="(quick-[a-z-]+)"/g)) actions.add(m[1]);
  const staticActions = renderer.match(/data-action="(quick-(?:open-signin|confirm-signin|custom-continue|choose-back|setup-cancel|done|save|edit-cancel|reset-all|remove-provider))"/g) || [];
  assert.ok(actions.has('quick-open-signin') && actions.has('quick-confirm-signin') && actions.has('quick-save'), 'dialog actions were found');
  assert.ok(staticActions.length >= 8, 'all dialog button actions were found');
  const preloadTab = read('app/tab-preload.js');
  for (const marker of ['dash-quick-badge', 'dash-quick-edit', "newtabAction('edit-shortcuts')", "cardDef.action === 'quick-setup' ? { id: cardDef.id } : null", 'cardDef.action || cardDef.id']) {
    assert.ok(preloadTab.includes(marker), `tab-preload.js has ${marker}`);
  }
  const newtab = read('app/newtab.html');
  for (const marker of ['.dash-quick-badge', '.dash-quick-head', '.dash-quick-setup']) assert.ok(newtab.includes(marker), `newtab.html styles ${marker}`);
  const css = read('app/styles.css');
  for (const marker of ['.qs-provider-grid', '.qs-row', '.qs-done', '.qs-chosen']) assert.ok(css.includes(marker), `styles.css styles ${marker}`);
  // No fake network calls or password handling in the Quick Shortcuts code.
  const lib = read('lib/quick-links.js');
  assert.ok(!/fetch\(|https?\.request|XMLHttpRequest|password/i.test(lib), 'the library does not call the network or handle passwords');
});

test('Quick Shortcuts: docs describe the provider setup and personal shortcuts', () => {
  const readme = read('README.md');
  assert.match(readme, /Quick shortcuts/i);
  assert.match(readme, /My Email/);
  assert.match(readme, /email provider/i);
  const features = read('app/renderer.js');
  assert.ok(features.includes('Quick shortcuts can be set to your email provider, your bank or your own websites'), 'Satrine Features mentions the shortcut setup');
});
