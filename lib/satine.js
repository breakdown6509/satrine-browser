'use strict';

const { normalizeText, stem } = require('./search/text.js');
const { paletteFor, logoTintTables } = require('./theme-color.js');

// The static filter default in the generated Satine page (Satrine Dark), before the browser sends the theme.
const LOGO_TINT_DEFAULTS = logoTintTables(paletteFor('space', ''));

/*
 * Satine is Satrine's own search engine.
 *
 * It does NOT call DuckDuckGo, Google, Bing, Brave, Startpage or any other search engine.
 * It searches:
 *   1. the Satine web index built by the Satine crawler on this computer (lib/search/engine.js),
 *   2. a built-in, hand-curated directory of useful sites (SITE_INDEX below), and
 *   3. the user's local bookmarks and history.
 *
 * The crawled index is small and local. The directory is a short list of useful sites, not a
 * copy of the whole web. Nothing here is a result from another search provider.
 */

const SATINE_SCHEME = 'satine';
const SATINE_SEARCH_URL = 'satine://search/';

// [title, url, description, keywords, category, featured]
const RAW_INDEX = [
  // Privacy and security
  ['Tor Project — Tor Check', 'https://check.torproject.org/', 'Check whether your connection is using Tor and see the exit relay IP address.', 'tor check anonymity exit ip test privacy connection', 'Privacy', true],
  ['Tor Project', 'https://www.torproject.org/', 'Official Tor Project site. Learn how Tor works and download Tor Browser.', 'tor onion anonymity privacy network download browser', 'Privacy', true],
  ['Tor Support', 'https://support.torproject.org/', 'Help guides and frequently asked questions for Tor Browser and the Tor network.', 'tor help support faq guide manual bridge', 'Privacy', false],
  ['Electronic Frontier Foundation', 'https://www.eff.org/', 'Digital rights, privacy, free expression and security news and guides.', 'eff privacy rights security digital freedom', 'Privacy', false],
  ['Privacy Guides', 'https://www.privacyguides.org/', 'Community guides for private and secure tools, services and habits.', 'privacy security tools guide vpn encrypted recommendations', 'Privacy', true],
  ['Have I Been Pwned', 'https://haveibeenpwned.com/', 'Check whether an email address or password appeared in a known data breach.', 'breach password email leak hacked security pwned', 'Security', true],
  ['VirusTotal', 'https://www.virustotal.com/', 'Check files, web addresses and domains against many security scanners.', 'virus malware scan url file security scanner', 'Security', false],
  ['SSL Labs Server Test', 'https://www.ssllabs.com/ssltest/', 'Test a website HTTPS certificate and TLS configuration.', 'ssl tls https certificate test security server', 'Security', false],

  // Reference and learning
  ['Wikipedia', 'https://www.wikipedia.org/', 'Free encyclopedia articles on history, science, people, places and more.', 'wikipedia encyclopedia reference facts research knowledge', 'Reference', true],
  ['Encyclopaedia Britannica', 'https://www.britannica.com/', 'General knowledge encyclopedia with articles, biographies and history.', 'encyclopedia britannica reference knowledge history', 'Reference', false],
  ['Merriam-Webster Dictionary', 'https://www.merriam-webster.com/', 'Dictionary definitions, meanings, pronunciation and word games.', 'dictionary definition word meaning spelling thesaurus', 'Reference', false],
  ['WolframAlpha', 'https://www.wolframalpha.com/', 'Computational answers for math, science, units, dates and data.', 'calculator math science computation units convert solver', 'Reference', true],
  ['Internet Archive', 'https://archive.org/', 'Library of books, films, software, music and saved web pages.', 'archive library books movies software wayback history', 'Reference', true],
  ['wikiHow', 'https://www.wikihow.com/', 'Step-by-step how-to guides for everyday tasks.', 'how to guide steps instructions diy help', 'Reference', false],
  ['Khan Academy', 'https://www.khanacademy.org/', 'Free lessons and practice in math, science, economics and more.', 'learn courses math science free education lessons', 'Learning', true],
  ['OpenStax', 'https://openstax.org/', 'Free, peer-reviewed college textbooks.', 'textbooks college free education university courses', 'Learning', false],
  ['Project Gutenberg', 'https://www.gutenberg.org/', 'Free classic books and ebooks in the public domain.', 'ebooks books classic literature free read', 'Learning', false],
  ['Coursera', 'https://www.coursera.org/', 'Online courses and certificates from universities and companies.', 'courses online learning certificates university education', 'Learning', false],
  ['MIT OpenCourseWare', 'https://ocw.mit.edu/', 'Free lecture notes, exams and videos from MIT courses.', 'mit courses lectures free education engineering science', 'Learning', false],
  ['Duolingo', 'https://www.duolingo.com/', 'Learn languages with short lessons and games.', 'language learn spanish french german japanese lessons', 'Learning', false],

  // Development and technology
  ['MDN Web Docs', 'https://developer.mozilla.org/', 'Documentation for HTML, CSS, JavaScript, Web APIs and browser compatibility.', 'mdn web docs html css javascript api reference developer', 'Development', true],
  ['Python Documentation', 'https://docs.python.org/3/', 'Official Python language tutorial, library reference and documentation.', 'python docs documentation learn programming tutorial reference language', 'Development', true],
  ['Stack Overflow', 'https://stackoverflow.com/', 'Questions and answers for programming problems and developer tools.', 'programming code questions answers developer help error', 'Development', false],
  ['GitHub', 'https://github.com/', 'Code hosting, open source repositories, issues and collaboration.', 'github code git repositories open source developer projects', 'Development', true],
  ['GitLab', 'https://gitlab.com/', 'DevOps platform with code hosting, CI/CD and project planning.', 'gitlab git code repositories devops ci cd', 'Development', false],
  ['Node.js Documentation', 'https://nodejs.org/docs/latest/api/', 'Official Node.js API documentation for JavaScript on the server.', 'nodejs node js docs api javascript server backend', 'Development', false],
  ['Electron Documentation', 'https://www.electronjs.org/docs/latest/', 'Guides and API reference for building desktop apps with Electron.', 'electron docs desktop apps javascript chromium api', 'Development', false],
  ['React Documentation', 'https://react.dev/', 'Official React guides and reference for building user interfaces.', 'react docs javascript ui frontend components hooks', 'Development', false],
  ['TypeScript Documentation', 'https://www.typescriptlang.org/docs/', 'Official TypeScript handbook and reference.', 'typescript docs types javascript handbook', 'Development', false],
  ['Docker Docs', 'https://docs.docker.com/', 'Guides and reference for Docker containers and images.', 'docker containers docs devops images compose', 'Development', false],
  ['Kubernetes Documentation', 'https://kubernetes.io/docs/', 'Official Kubernetes concepts, tasks and API reference.', 'kubernetes k8s containers docs cloud devops', 'Development', false],
  ['Microsoft Learn', 'https://learn.microsoft.com/', 'Documentation and training for Windows, Azure, .NET and Microsoft products.', 'microsoft windows azure dotnet docs learn training', 'Development', false],
  ['freeCodeCamp', 'https://www.freecodecamp.org/', 'Free coding lessons, projects and certifications for beginners.', 'learn coding programming free courses web development python', 'Development', false],
  ['Can I use', 'https://caniuse.com/', 'Browser support tables for HTML, CSS and JavaScript features.', 'browser support compatibility html css javascript caniuse', 'Development', false],
  ['npm', 'https://www.npmjs.com/', 'Registry of JavaScript packages for Node.js and web projects.', 'npm node packages javascript registry modules', 'Development', false],
  ['PyPI', 'https://pypi.org/', 'Python Package Index for finding and publishing Python packages.', 'python packages pypi pip libraries modules', 'Development', false],
  ['W3Schools', 'https://www.w3schools.com/', 'Beginner tutorials and references for web technologies.', 'html css javascript tutorials web learn coding reference', 'Development', false],

  // AI and data
  ['Hugging Face', 'https://huggingface.co/', 'Models, datasets and tools for machine learning and AI.', 'ai machine learning models datasets huggingface nlp', 'AI and Data', true],
  ['Ollama', 'https://ollama.com/', 'Run open large language models locally on your own computer.', 'ollama local ai llm models run offline', 'AI and Data', true],
  ['PyTorch', 'https://pytorch.org/', 'Open source machine learning framework for Python.', 'pytorch ai deep learning machine learning python framework', 'AI and Data', false],
  ['TensorFlow', 'https://www.tensorflow.org/', 'Open source platform for machine learning.', 'tensorflow ai machine learning deep learning framework', 'AI and Data', false],
  ['arXiv', 'https://arxiv.org/', 'Open access research papers in physics, mathematics, computer science and AI.', 'research papers science ai computer science preprints arxiv', 'AI and Data', false],
  ['Kaggle', 'https://www.kaggle.com/', 'Datasets, notebooks and competitions for data science and machine learning.', 'data science datasets competitions machine learning kaggle', 'AI and Data', false],
  ['Papers with Code', 'https://paperswithcode.com/', 'Machine learning papers linked to code and benchmarks.', 'ai research papers code benchmarks machine learning', 'AI and Data', false],

  // News
  ['BBC News', 'https://www.bbc.com/news', 'World news, business, technology, science and culture from the BBC.', 'news world business technology science bbc headlines', 'News', true],
  ['Reuters', 'https://www.reuters.com/', 'Breaking news and business, markets and world reporting.', 'news business markets world reuters headlines', 'News', false],
  ['AP News', 'https://apnews.com/', 'Independent reporting on world, national, business and technology news.', 'news world politics business ap headlines', 'News', false],
  ['NPR', 'https://www.npr.org/', 'News, culture, music and podcasts from US public radio.', 'news culture music radio podcasts npr', 'News', false],
  ['The Guardian', 'https://www.theguardian.com/', 'World news, opinion, culture, sport and environment.', 'news world opinion culture sport environment guardian', 'News', false],
  ['Al Jazeera', 'https://www.aljazeera.com/', 'News from the Middle East and around the world.', 'news world middle east aljazeera headlines', 'News', false],
  ['Hacker News', 'https://news.ycombinator.com/', 'Technology, startup and programming discussions from the community.', 'tech technology startups programming news hacker news', 'News', true],

  // Everyday tools
  ['OpenStreetMap', 'https://www.openstreetmap.org/', 'Free editable world map built by a community.', 'maps map directions location street openstreetmap', 'Tools', true],
  ['National Weather Service', 'https://www.weather.gov/', 'Official US weather forecasts, alerts and radar.', 'weather forecast radar alerts rain snow temperature us', 'Tools', false],
  ['The Weather Channel', 'https://weather.com/', 'Weather forecasts, maps and severe weather news worldwide.', 'weather forecast temperature rain snow storm radar', 'Tools', false],
  ['DeepL Translator', 'https://www.deepl.com/translator', 'Translate text and documents between many languages.', 'translate translator language french spanish german japanese deepl', 'Tools', false],
  ['XE Currency Converter', 'https://www.xe.com/currencyconverter/', 'Convert currencies with live exchange rates.', 'currency exchange rate convert money forex xe', 'Tools', false],
  ['Time and Date', 'https://www.timeanddate.com/', 'World clock, time zones, calendars and countdown tools.', 'time date timezone clock calendar countdown', 'Tools', false],
  ['Speedtest by Ookla', 'https://www.speedtest.net/', 'Measure internet download, upload and latency.', 'internet speed test bandwidth ping download upload', 'Tools', false],
  ['Calculator.net', 'https://www.calculator.net/', 'Free calculators for math, finance, health and science.', 'calculator math finance percentage loan health', 'Tools', false],
  ['Wise', 'https://wise.com/', 'International money transfers and multi-currency accounts.', 'money transfer currency exchange international wise', 'Tools', false],

  // Shopping
  ['Amazon', 'https://www.amazon.com/', 'Online shopping for products, books, electronics and more.', 'shopping store products books electronics amazon buy', 'Shopping', true],
  ['eBay', 'https://www.ebay.com/', 'Online marketplace for new and used items and auctions.', 'shopping marketplace auction buy sell ebay used', 'Shopping', false],
  ['Etsy', 'https://www.etsy.com/', 'Marketplace for handmade, vintage and craft items.', 'shopping handmade crafts vintage gifts etsy', 'Shopping', false],
  ['Walmart', 'https://www.walmart.com/', 'Online shopping for groceries, home, electronics and more.', 'shopping store groceries home electronics walmart', 'Shopping', false],
  ['Best Buy', 'https://www.bestbuy.com/', 'Electronics, computers, phones and appliances.', 'shopping electronics computers laptops phones best buy', 'Shopping', false],

  // Social and media
  ['Reddit', 'https://www.reddit.com/', 'Communities and discussions on almost every topic.', 'reddit community forum discussions social questions', 'Social and Media', true],
  ['YouTube', 'https://www.youtube.com/', 'Videos, music, tutorials, news and live streams.', 'youtube video videos music tutorials watch live', 'Social and Media', true],
  ['X', 'https://x.com/', 'Short posts, news and conversations from around the world.', 'x twitter social posts news microblogging', 'Social and Media', false],
  ['Facebook', 'https://www.facebook.com/', 'Social network for friends, groups, pages and events.', 'facebook social friends groups network', 'Social and Media', false],
  ['Instagram', 'https://www.instagram.com/', 'Photo and short video sharing from friends and creators.', 'instagram photos videos social reels', 'Social and Media', false],
  ['LinkedIn', 'https://www.linkedin.com/', 'Professional networking, jobs and company pages.', 'linkedin jobs career professional network business', 'Social and Media', true],
  ['Discord', 'https://discord.com/', 'Voice, video and text chat for communities and friends.', 'discord chat voice communities gaming friends', 'Social and Media', false],
  ['WhatsApp', 'https://www.whatsapp.com/', 'Messaging and calling app for phones and desktop.', 'whatsapp messaging chat calls phone', 'Social and Media', false],
  ['Telegram', 'https://telegram.org/', 'Fast cloud messaging and group chat app.', 'telegram messaging chat groups channels', 'Social and Media', false],
  ['Twitch', 'https://www.twitch.tv/', 'Live streaming for gaming, music, talk shows and more.', 'twitch live stream gaming videos creators', 'Social and Media', false],
  ['TikTok', 'https://www.tiktok.com/', 'Short-form videos, trends and creators.', 'tiktok short videos social trends', 'Social and Media', false],
  ['Pinterest', 'https://www.pinterest.com/', 'Ideas and inspiration for projects, recipes, style and home.', 'pinterest ideas inspiration recipes home style diy', 'Social and Media', false],
  ['Spotify', 'https://open.spotify.com/', 'Music, podcasts and audiobooks.', 'spotify music podcasts songs playlists audio', 'Social and Media', false],
  ['Netflix', 'https://www.netflix.com/', 'Streaming movies, series and documentaries.', 'netflix movies series streaming films watch tv', 'Social and Media', false],
  ['IMDb', 'https://www.imdb.com/', 'Movie, TV show and actor information, ratings and reviews.', 'movies tv shows ratings reviews actors imdb film', 'Entertainment', true],
  ['Rotten Tomatoes', 'https://www.rottentomatoes.com/', 'Movie and TV reviews, ratings and trailers.', 'movies tv reviews ratings trailers film', 'Entertainment', false],
  ['Steam', 'https://store.steampowered.com/', 'Online store for PC games and community features.', 'steam games pc gaming store download', 'Entertainment', true],
  ['Chess.com', 'https://www.chess.com/', 'Play chess online, learn and solve puzzles.', 'chess play games puzzles learn online', 'Entertainment', false],

  // Email
  ['Gmail', 'https://mail.google.com/', 'Google email service.', 'gmail email mail inbox google', 'Email', true],
  ['Outlook', 'https://outlook.live.com/mail/', 'Microsoft email and calendar service.', 'outlook email mail calendar microsoft hotmail inbox', 'Email', false],
  ['Proton Mail', 'https://proton.me/mail', 'Encrypted email service with a privacy focus.', 'proton email encrypted privacy mail secure inbox', 'Email', false],

  // Government and health
  ['USA.gov', 'https://www.usa.gov/', 'US government services, benefits and agency information.', 'government usa services benefits agencies taxes', 'Government', false],
  ['IRS', 'https://www.irs.gov/', 'US tax forms, filing information and refund status.', 'taxes irs tax forms refund filing government us', 'Government', false],
  ['CDC', 'https://www.cdc.gov/', 'US public health information, diseases and prevention.', 'health cdc disease prevention vaccine public health', 'Health', false],
  ['World Health Organization', 'https://www.who.int/', 'Global public health information and guidance.', 'health who world health disease global', 'Health', false],
  ['NIH', 'https://www.nih.gov/', 'US National Institutes of Health research and health information.', 'health nih medical research clinical trials', 'Health', false],
  ['NHS', 'https://www.nhs.uk/', 'UK health information, symptoms and services.', 'health nhs uk symptoms treatment doctor', 'Health', false],
  ['GOV.UK', 'https://www.gov.uk/', 'UK government services and information.', 'government uk visas taxes benefits services', 'Government', false],
  ['MedlinePlus', 'https://medlineplus.gov/', 'Health information from the US National Library of Medicine.', 'health medical drugs diseases tests medlineplus', 'Health', false],
  ['Mayo Clinic', 'https://www.mayoclinic.org/', 'Health information, symptoms, tests and treatments.', 'health symptoms treatment disease doctor mayo clinic', 'Health', false],

  // Food and travel
  ['Allrecipes', 'https://www.allrecipes.com/', 'Recipes, cooking ideas and meal inspiration.', 'recipes cooking food meals dinner easy recipes', 'Food and Travel', true],
  ['Serious Eats', 'https://www.seriouseats.com/', 'Recipes, cooking techniques and food science.', 'recipes cooking food techniques kitchen', 'Food and Travel', false],
  ['Tripadvisor', 'https://www.tripadvisor.com/', 'Travel reviews for hotels, restaurants and things to do.', 'travel hotels restaurants reviews tourism trip planning', 'Food and Travel', false],
  ['Booking.com', 'https://www.booking.com/', 'Book hotels, apartments and other stays.', 'hotels travel booking stays accommodation', 'Food and Travel', false],
  ['Airbnb', 'https://www.airbnb.com/', 'Book unique stays and experiences.', 'travel stays hotels accommodation airbnb', 'Food and Travel', false],
  ['Expedia', 'https://www.expedia.com/', 'Book flights, hotels, cars and packages.', 'travel flights hotels cars booking expedia', 'Food and Travel', false],
  ['Kayak', 'https://www.kayak.com/', 'Search and compare flights, hotels and rental cars.', 'travel flights hotels cars compare kayak', 'Food and Travel', false],

  // Jobs and money
  ['Indeed', 'https://www.indeed.com/', 'Job search, company reviews and salary information.', 'jobs job search careers employment hiring indeed', 'Jobs and Money', true],
  ['Glassdoor', 'https://www.glassdoor.com/', 'Jobs, salaries, company reviews and interviews.', 'jobs salaries reviews companies careers glassdoor', 'Jobs and Money', false],
  ['Investopedia', 'https://www.investopedia.com/', 'Investing, personal finance and financial terms.', 'investing finance money stocks terms dictionary investopedia', 'Jobs and Money', false],
  ['NerdWallet', 'https://www.nerdwallet.com/', 'Credit cards, loans, banking and financial advice.', 'finance credit cards loans banking money nerdwallet', 'Jobs and Money', false],
  ['Bankrate', 'https://www.bankrate.com/', 'Compare mortgage, loan, savings and credit card rates.', 'finance rates mortgage savings loans credit bankrate', 'Jobs and Money', false],
  ['CoinMarketCap', 'https://coinmarketcap.com/', 'Cryptocurrency prices, charts and market data.', 'crypto bitcoin ethereum prices market coinmarketcap', 'Jobs and Money', false],

  // Software and downloads
  ['7-Zip', 'https://www.7-zip.org/', 'Free file archiver for ZIP, 7z and other formats.', '7zip archive zip extract compress file software download', 'Software', false],
  ['VLC media player', 'https://www.videolan.org/vlc/', 'Free media player for most video and audio formats.', 'vlc media player video audio software download', 'Software', true],
  ['LibreOffice', 'https://www.libreoffice.org/', 'Free office suite for documents, spreadsheets and slides.', 'libreoffice office documents spreadsheets slides software download', 'Software', false],
  ['Mozilla Firefox', 'https://www.mozilla.org/firefox/', 'Free web browser from Mozilla.', 'firefox browser mozilla web software download', 'Software', false],
  ['Brave Browser', 'https://brave.com/', 'Web browser with built-in ad and tracker blocking.', 'brave browser privacy adblock software download', 'Software', false],
  ['VeraCrypt', 'https://www.veracrypt.fr/', 'Free disk and file encryption software.', 'veracrypt encryption disk file security software download', 'Software', false],
  ['Thunderbird', 'https://www.thunderbird.net/', 'Free email, calendar and chat app from Mozilla.', 'thunderbird email client calendar mozilla software download', 'Software', false],
];

const SITE_INDEX = RAW_INDEX.map(([title, url, description, keywords, category, featured]) => ({
  title, url, description, keywords, category, featured: Boolean(featured),
}));

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'can', 'do', 'does', 'find', 'for', 'from',
  'how', 'i', 'in', 'is', 'it', 'me', 'my', 'near', 'of', 'on', 'or', 'search', 'show', 'tell',
  'that', 'the', 'this', 'to', 'top', 'was', 'what', 'when', 'where', 'which', 'who', 'why',
  'will', 'with', 'you', 'your', 'about', 'best',
]);

const POPULAR_QUERIES = ['Tor check', 'Python docs', 'Weather', 'News', 'AI', 'Recipes', 'Jobs', 'Maps'];

// Result-type views. Every view uses the same Satine index with a category filter.
const CATEGORY_VIEWS = [['web', 'Web'], ['docs', 'Documents'], ['news', 'News'], ['dev', 'Developer'], ['academic', 'Academic']];
const TIME_VIEWS = [['any', 'Any time'], ['day', 'Past day'], ['week', 'Past week'], ['month', 'Past month'], ['year', 'Past year']];
// Fixed source weights used when the crawled index has hits for the query.
const INDEX_WEIGHT = { engine: 1.0, bookmark: 0.95, directory: 0.9, history: 0.85 };

function normalizeCategory(value) {
  return CATEGORY_VIEWS.some(([id]) => id === value) ? value : 'web';
}

function normalizeTime(value) {
  return TIME_VIEWS.some(([id]) => id === value) ? value : 'any';
}

// normalizeText and stem come from the search engine's text module, so directory search and
// index search stem words in the same way.
function tokenize(value) {
  return normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token))
    .map(stem);
}

function tokenHit(queryToken, fieldTokens) {
  for (const fieldToken of fieldTokens) {
    if (fieldToken === queryToken) return true;
    if (queryToken.length >= 3 && fieldToken.startsWith(queryToken)) return true;
    if (fieldToken.length >= 3 && queryToken.startsWith(fieldToken)) return true;
  }
  return false;
}

const SITE_DOCS = SITE_INDEX.map((site, index) => {
  let host = '';
  let pathText = '';
  try {
    const u = new URL(site.url);
    host = u.hostname;
    pathText = u.pathname.replace(/[\/_-]+/g, ' ');
  } catch (_) { /* keep empty */ }
  return {
    ...site,
    index,
    titleTokens: tokenize(site.title),
    keywordTokens: tokenize(site.keywords),
    descTokens: tokenize(site.description),
    urlTokens: tokenize(`${host} ${pathText}`),
    categoryTokens: tokenize(site.category),
    titleNorm: normalizeText(site.title),
    keywordNorm: normalizeText(site.keywords),
    descNorm: normalizeText(site.description),
    urlNorm: normalizeText(`${host} ${pathText}`),
  };
});

function scoreSite(doc, tokens, phrase) {
  let score = 0;
  let matched = 0;
  for (const token of tokens) {
    let hit = false;
    if (tokenHit(token, doc.titleTokens)) { score += 9; hit = true; }
    if (tokenHit(token, doc.keywordTokens)) { score += 6; hit = true; }
    if (tokenHit(token, doc.descTokens)) { score += 3; hit = true; }
    if (tokenHit(token, doc.urlTokens)) { score += 5; hit = true; }
    if (tokenHit(token, doc.categoryTokens)) { score += 1; hit = true; }
    if (hit) matched += 1;
  }
  if (!matched) return 0;
  const coverage = matched / tokens.length;
  score *= 0.55 + 0.45 * coverage;
  score += coverage * 6;
  if (phrase.length >= 2) {
    if (doc.titleNorm.includes(phrase)) score += 12;
    if (doc.keywordNorm.includes(phrase)) score += 7;
  }
  return score;
}

function scoreUserItem(item, tokens, phrase) {
  let score = 0;
  let matched = 0;
  for (const token of tokens) {
    let hit = false;
    if (tokenHit(token, item.titleTokens)) { score += item.kind === 'bookmark' ? 11 : 8; hit = true; }
    if (tokenHit(token, item.urlTokens)) { score += item.kind === 'bookmark' ? 6 : 5; hit = true; }
    if (item.folderTokens.length && tokenHit(token, item.folderTokens)) { score += 2; hit = true; }
    if (hit) matched += 1;
  }
  if (!matched) return 0;
  const coverage = matched / tokens.length;
  score *= 0.55 + 0.45 * coverage;
  score += coverage * (item.kind === 'bookmark' ? 5 : 3);
  if (phrase.length >= 2) {
    if (item.titleNorm.includes(phrase)) score += 10;
    if (item.urlNorm.includes(phrase)) score += 4;
  }
  return score;
}

function prettyUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    return `${u.hostname}${path}${u.search}`;
  } catch (_) {
    return String(url || '');
  }
}

function directVisitResult(query) {
  const text = String(query || '').trim();
  if (!text || /\s/.test(text)) return null;
  if (!/^(?:https?:\/\/)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}(?::\d+)?(?:\/.*)?$/i.test(text)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return {
      title: `Open ${u.hostname.replace(/^www\./, '')}`,
      url: u.toString(),
      description: 'Open this web address directly.',
      source: 'Direct',
      category: 'Direct',
      score: 1000,
    };
  } catch (_) {
    return null;
  }
}

function toUserDocs(bookmarks, history) {
  const docs = [];
  for (const b of Array.isArray(bookmarks) ? bookmarks : []) {
    if (!b || typeof b.url !== 'string' || !/^https?:\/\//i.test(b.url)) continue;
    const title = b.title || b.url;
    docs.push({
      kind: 'bookmark',
      title,
      url: b.url,
      description: b.folder ? `Bookmark · ${b.folder}` : 'Bookmark',
      source: 'Bookmark',
      category: 'Bookmark',
      titleTokens: tokenize(title),
      urlTokens: tokenize(`${b.url} ${prettyUrl(b.url)}`),
      folderTokens: tokenize(b.folder || ''),
      titleNorm: normalizeText(title),
      urlNorm: normalizeText(`${b.url} ${prettyUrl(b.url)}`),
    });
  }
  for (const h of Array.isArray(history) ? history : []) {
    if (!h || typeof h.url !== 'string' || !/^https?:\/\//i.test(h.url)) continue;
    const title = h.title || h.url;
    let when = '';
    if (h.visitedAt) {
      try { when = new Date(h.visitedAt).toISOString().slice(0, 10); } catch (_) { /* ignore */ }
    }
    docs.push({
      kind: 'history',
      title,
      url: h.url,
      description: when ? `Visited ${when}` : 'Visited page',
      source: 'History',
      category: 'History',
      titleTokens: tokenize(title),
      urlTokens: tokenize(`${h.url} ${prettyUrl(h.url)}`),
      folderTokens: [],
      titleNorm: normalizeText(title),
      urlNorm: normalizeText(`${h.url} ${prettyUrl(h.url)}`),
    });
  }
  return docs;
}

/**
 * Search the Satine web index (when an engine is supplied), the built-in Satine directory and
 * the user's local bookmarks and history. No network request is made here.
 */
function searchSatine({ query = '', bookmarks = [], history = [], limit = 24, engine = null, category = 'web', time = 'any', safesearch = true } = {}) {
  const cleanQuery = String(query == null ? '' : query).replace(/\s+/g, ' ').trim().slice(0, 200);
  const phrase = normalizeText(cleanQuery);
  const cat = normalizeCategory(category);
  const timeRange = normalizeTime(time);
  const safe = safesearch !== false;

  if (!cleanQuery) {
    const featured = SITE_DOCS.filter((d) => d.featured).slice(0, 12).map((d) => ({
      title: d.title, url: d.url, description: d.description, source: 'Satine Index', category: d.category, score: 1,
    }));
    return { query: '', results: featured, total: featured.length, emptyQuery: true, cat, timeRange, safe, engineInfo: null, indexedOnly: false };
  }

  let tokens = tokenize(cleanQuery);
  if (!tokens.length) tokens = [stem(phrase)];

  // 1. Satine's own crawled web index. It runs the query through the Satine engine, which applies
  //    its own operators, typo correction, SafeSearch, filters and ranking.
  let engineRes = null;
  if (engine && typeof engine.search === 'function') {
    try { engineRes = engine.search(cleanQuery, { limit: 24, category: cat, time: timeRange, safesearch: safe }); } catch (_) { engineRes = null; }
  }
  const engineItems = [];
  if (engineRes && Array.isArray(engineRes.results)) {
    for (const r of engineRes.results) {
      engineItems.push({
        kind: 'engine', title: r.title || r.url, url: r.url,
        description: r.snippet || r.description || '', source: 'Indexed page', badge: r.badge || 'Indexed page',
        category: r.category || 'general', score: Number(r.score) || 0, engine: r,
      });
    }
  }

  // Category and time views show indexed pages only: the built-in directory and local bookmarks
  // are not part of the crawled web index and have no category or date information.
  const indexedOnly = cat !== 'web' || timeRange !== 'any';

  // 2. Built-in directory of useful sites.
  const dirItems = [];
  if (!indexedOnly) {
    for (const doc of SITE_DOCS) {
      const score = scoreSite(doc, tokens, phrase);
      if (score > 0) {
        dirItems.push({
          kind: 'directory', title: doc.title, url: doc.url, description: doc.description,
          source: 'Satine Index', category: doc.category, score,
        });
      }
    }
  }

  // 3. The user's local bookmarks and history.
  const userItems = [];
  if (!indexedOnly) {
    for (const doc of toUserDocs(bookmarks, history)) {
      const score = scoreUserItem(doc, tokens, phrase);
      if (score > 0) {
        userItems.push({
          kind: doc.kind, title: doc.title, url: doc.url, description: doc.description,
          source: doc.source, category: doc.category, score,
        });
      }
    }
  }

  let all;
  if (engineItems.length) {
    // When the crawled index has hits, each source is normalised to its best hit and then
    // weighted (index 1.0, bookmark 0.95, directory 0.9, history 0.85) so all results compare fairly.
    const weighted = [];
    const addWeighted = (items, sourceKey) => {
      let max = 0;
      for (const item of items) if (item.score > max) max = item.score;
      if (!max) return;
      for (const item of items) weighted.push({ ...item, score: (item.score / max) * INDEX_WEIGHT[sourceKey] * 100 });
    };
    addWeighted(engineItems, 'engine');
    addWeighted(dirItems, 'directory');
    addWeighted(userItems.filter((item) => item.kind === 'bookmark'), 'bookmark');
    addWeighted(userItems.filter((item) => item.kind === 'history'), 'history');
    const best = new Map();
    const direct = directVisitResult(cleanQuery);
    if (direct) best.set(direct.url, { ...direct, kind: 'direct' });
    for (const item of weighted) {
      const previous = best.get(item.url);
      if (!previous || item.score > previous.score) best.set(item.url, item);
    }
    all = [...best.values()];
  } else {
    const best = new Map();
    const consider = (result) => {
      const previous = best.get(result.url);
      if (!previous || result.score > previous.score) best.set(result.url, result);
    };
    const direct = directVisitResult(cleanQuery);
    if (direct) consider(direct);
    for (const item of [...dirItems, ...userItems]) consider(item);
    all = [...best.values()];
  }

  all.sort((a, b) => (b.score - a.score) || a.title.localeCompare(b.title));
  const limitNumber = Number(limit);
  const maxResults = Number.isFinite(limitNumber) ? Math.max(1, Math.floor(limitNumber)) : 24;
  let engineInfo = null;
  if (engineRes) {
    engineInfo = {
      indexedPages: Number(engineRes.indexedPages) || 0, tookMs: Number(engineRes.tookMs) || 0,
      didYouMean: engineRes.didYouMean || '', correctedFrom: engineRes.correctedFrom || '',
      related: Array.isArray(engineRes.related) ? engineRes.related : [], total: Number(engineRes.total) || 0,
    };
  }
  return {
    query: cleanQuery,
    results: all.slice(0, maxResults),
    total: all.length,
    emptyQuery: false,
    cat, timeRange, safe, indexedOnly, engineInfo,
    engineResults: engineItems.length,
  };
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function safeHref(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.toString();
  } catch (_) { /* ignore */ }
  return '#';
}

const PAGE_STYLE = `
  :root { color-scheme: dark; --amber:#55b6ee; --amber2:#8fd0f5; --amber-ink:#0b1b2b; --accent-rgb:85, 182, 238; --ink:#f4f7fa; --muted:#aab8c5; --line:#303e4d; --panel:#1a2631; }
  * { box-sizing: border-box; }
  html, body { margin:0; min-height:100%; }
  body {
    font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color:var(--ink); line-height:1.55;
    background:
      radial-gradient(1000px 560px at 50% -12%, rgba(49,139,203,.30), transparent 65%),
      radial-gradient(700px 460px at 92% 98%, rgba(107,184,232,.10), transparent 65%),
      radial-gradient(620px 420px at 4% 94%, rgba(16,42,67,.13), transparent 65%),
      #11181f;
    padding: 26px 22px 40px;
  }
  a { color: inherit; }
  .wrap { width: min(900px, 100%); margin: 0 auto; }
  .brandbar { display:flex; align-items:center; gap:10px; margin-bottom:22px; }
  .brand { display:inline-flex; align-items:center; gap:9px; text-decoration:none; font-weight:750; font-size:18px; letter-spacing:.2px; }
  .planet { width:64px; height:auto; position:relative; flex:none; display:block; filter: url(#satrine-logo-tint) drop-shadow(0 6px 14px rgba(2, 6, 16, .45)); }
  html.high-contrast .planet { filter: url(#satrine-logo-tint) drop-shadow(0 0 2px rgba(255, 255, 255, .6)); }
  /* Default Satrine Dark theme with no custom accent: the original purple, blue and orange artwork shows (no tint filter). */
  html.logo-original .planet { filter: drop-shadow(0 6px 14px rgba(2, 6, 16, .45)); }
  .by { color:#8493a1; font-size:12px; margin-left:2px; }
  .tag { margin-left:auto; color:#8493a1; font-size:11.5px; border:1px solid #324150; background:rgba(15,26,47,.7); border-radius:99px; padding:4px 10px; white-space:nowrap; }
  form.search { display:flex; align-items:center; gap:8px; height:54px; padding:0 8px 0 18px; background:rgba(16,25,46,.9); border:1px solid #394a5a; border-radius:17px; box-shadow:0 16px 44px rgba(0,0,0,.32); }
  form.search:focus-within { border-color:rgba(var(--accent-rgb),.72); box-shadow:0 16px 44px rgba(0,0,0,.32), 0 0 0 4px rgba(var(--accent-rgb),.10); }
  form.search svg { width:19px; height:19px; flex:none; color:#95a5b4; stroke:currentColor; fill:none; stroke-width:1.9; stroke-linecap:round; }
  form.search input { flex:1; min-width:0; height:100%; background:transparent; border:0; outline:0; color:#f4f7fa; font:inherit; font-size:15.5px; }
  form.search input::placeholder { color:#768694; }
  form.search button { height:38px; padding:0 20px; border:0; border-radius:11px; cursor:pointer; font:inherit; font-size:13.5px; font-weight:750; color:var(--amber-ink); background:linear-gradient(135deg,var(--accent-soft,#9dd7f7),var(--accent-strong,#3a9fdd)); box-shadow:0 6px 16px rgba(var(--accent-rgb),.22); }
  form.search button:hover { filter:brightness(1.07); }
  .chips { display:flex; flex-wrap:wrap; gap:7px; margin:13px 2px 0; align-items:center; }
  .chips .label { color:#788997; font-size:12px; margin-right:2px; }
  .chips a { text-decoration:none; font-size:12px; color:#cfd9e1; padding:4px 10px; border-radius:99px; background:rgba(16,27,49,.8); border:1px solid #324150; }
  .chips a:hover { color:var(--amber2); border-color:rgba(var(--accent-rgb),.55); background:#233240; }
  .summary { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin:20px 2px 10px; color:#93a3b1; font-size:12.5px; }
  .summary b { color:#d9e4f7; font-weight:650; }
  .own { display:flex; gap:10px; align-items:flex-start; padding:11px 13px; margin:0 0 16px; border-radius:11px; background:rgba(61,220,151,.06); border:1px solid rgba(61,220,151,.20); color:#b9d9cf; font-size:12px; line-height:1.5; }
  .own .dot { width:8px; height:8px; border-radius:50%; background:#3ddc97; margin-top:5px; flex:none; box-shadow:0 0 0 3px rgba(61,220,151,.13); }
  .own strong { color:#d7f5e9; }
  .results { display:flex; flex-direction:column; gap:10px; }
  .result { display:block; text-decoration:none; padding:14px 16px 13px; border-radius:13px; background:rgba(14,24,44,.80); border:1px solid #2c3b49; transition:border-color .12s ease, background .12s ease, transform .12s ease; }
  .result:hover { border-color:rgba(var(--accent-rgb),.55); background:rgba(18,30,54,.92); transform:translateY(-1px); }
  .r-top { display:flex; align-items:center; gap:9px; flex-wrap:wrap; }
  .r-title { color:#f1f6ff; font-size:15.5px; font-weight:650; letter-spacing:.1px; }
  .result:hover .r-title { color:#ffe0ae; }
  .badge { font-size:10px; font-weight:750; text-transform:uppercase; letter-spacing:.55px; padding:2px 7px; border-radius:99px; white-space:nowrap; }
  .badge.index { color:#a9ecd0; background:rgba(61,220,151,.10); border:1px solid rgba(61,220,151,.24); }
  .badge.bookmark { color:var(--amber2); background:rgba(var(--accent-rgb),.10); border:1px solid rgba(var(--accent-rgb),.26); }
  .badge.history { color:#c3cfd8; background:rgba(120,145,185,.12); border:1px solid rgba(140,160,195,.24); }
  .badge.direct { color:#cac6ff; background:rgba(140,132,255,.14); border:1px solid rgba(140,132,255,.30); }
  .r-url { margin-top:3px; color:#7fae90; font-size:12px; overflow-wrap:anywhere; }
  .r-desc { margin-top:5px; color:#9dacba; font-size:13px; line-height:1.5; }
  .empty { text-align:center; padding:36px 20px 30px; border:1px solid #2c3b49; border-radius:14px; background:rgba(12,21,39,.72); }
  .empty .icon { width:46px; height:46px; margin:0 auto 12px; border-radius:13px; display:grid; place-items:center; background:#1d2a36; border:1px solid #314151; color:#96a8b8; font-size:22px; }
  .empty h2 { margin:0 0 6px; font-size:16px; font-weight:650; color:#e7eefb; }
  .empty p { margin:0 auto 7px; max-width:560px; color:#95a4b2; font-size:13px; }
  .empty ul { margin:12px auto 0; padding:0; list-style:none; max-width:560px; text-align:left; color:#a3b2c0; font-size:12.5px; }
  .empty li { margin:5px 0; padding-left:18px; position:relative; }
  .empty li::before { content:"›"; position:absolute; left:4px; color:var(--amber); font-weight:700; }
  .foot { margin-top:24px; padding-top:14px; border-top:1px solid #253340; color:#748390; font-size:11.5px; line-height:1.6; }
  .foot b { color:#a3b2c0; font-weight:600; }
  @media (max-width:560px) { body { padding:18px 14px 30px; } .tag { display:none; } form.search { height:50px; padding-left:14px; } form.search button { padding:0 14px; } }

  /* ---------- Satrine Light (html.theme-light) ---------- */
  html.theme-light { color-scheme: light; --ink:#102A43; --muted:#526579; --line:#D5DFE8; --panel:#FFFFFF; }
  html.theme-light body { background:#F8FAFC; color:#102A43; }
  html.theme-light .by, html.theme-light .chips .label, html.theme-light .result:hover .r-title { color:#318BCB; }
  html.theme-light .tag { color:#526579; border-color:#D5DFE8; background:#FFFFFF; }
  html.theme-light .planet { filter: url(#satrine-logo-tint) drop-shadow(0 5px 12px rgba(16, 42, 67, .20)); }
  html.theme-light form.search { background:#FFFFFF; border-color:#C3D2DE; box-shadow:0 10px 30px rgba(16,42,67,.10); }
  html.theme-light form.search input { color:#102A43; }
  html.theme-light form.search input::placeholder { color:#6B7D8F; }
  html.theme-light .chips a { color:#33475B; background:#FFFFFF; border-color:#D5DFE8; }
  html.theme-light .chips a:hover { color:#318BCB; background:#EEF6FB; }
  html.theme-light .summary { color:#526579; }
  html.theme-light .summary b, html.theme-light .r-title, html.theme-light .empty h2 { color:#102A43; }
  html.theme-light .result { background:#FFFFFF; border-color:#D5DFE8; }
  html.theme-light .result:hover { background:#F1F6FA; border-color:#318BCB; }
  html.theme-light .r-desc, html.theme-light .empty p, html.theme-light .empty ul, html.theme-light .empty li { color:#526579; }
  html.theme-light .r-url { color:#1F7A55; }
  html.theme-light .empty { background:#FFFFFF; border-color:#D5DFE8; }
  html.theme-light .empty .icon { background:#EEF6FB; border-color:#D5DFE8; color:#318BCB; }
  html.theme-light .foot { border-top-color:#D5DFE8; color:#6B7D8F; }
  html.theme-light .foot b { color:#33475B; }
  html.theme-light .own { background:#ECF8F2; border-color:#B7E2CE; color:#1F5A45; }
  html.theme-light .own strong { color:#123F2F; }
  html.theme-light .own .dot { box-shadow: none; }
  html.theme-light .badge.history { color:#526579; background:#EEF3F7; border-color:#D5DFE8; }
  html.theme-light .badge.direct { color:#4A3FC0; }
  html.theme-light .badge.index { color:#157A52; }

  /* ---------- Result views, filters and rank explanations ---------- */
  .tabs { display:flex; flex-wrap:wrap; gap:6px; margin:14px 2px 0; }
  .tabs .tab { text-decoration:none; font-size:12.5px; font-weight:650; color:#b9c7d4; padding:6px 13px; border-radius:99px; border:1px solid #324150; background:rgba(16,27,49,.8); }
  .tabs .tab:hover { color:var(--amber2); border-color:rgba(var(--accent-rgb),.55); }
  .tabs .tab.active { color:var(--amber-ink); background:linear-gradient(135deg,var(--accent-soft,#9dd7f7),var(--accent-strong,#3a9fdd)); border-color:transparent; }
  .filters { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin:10px 2px 0; font-size:12px; color:#788997; }
  .filters .label { color:#788997; }
  .filters .chip { text-decoration:none; color:#cfd9e1; padding:3px 9px; border-radius:99px; background:rgba(16,27,49,.8); border:1px solid #324150; }
  .filters .chip:hover { color:var(--amber2); border-color:rgba(var(--accent-rgb),.55); }
  .filters .chip.on { color:var(--amber2); border-color:rgba(var(--accent-rgb),.6); background:#223447; }
  .filters .sep { width:10px; }
  .didyou { margin:14px 2px 0; padding:10px 13px; border-radius:11px; background:rgba(var(--accent-rgb),.08); border:1px solid rgba(var(--accent-rgb),.26); color:#cfe2f2; font-size:13px; }
  .didyou a { color:var(--amber2); font-weight:700; }
  .r-meta { margin-top:4px; color:#8496a6; font-size:11.5px; letter-spacing:.2px; }
  .r-warn { margin-top:6px; color:#ffc98a; font-size:12px; }
  .r-why { margin-top:5px; color:#7f95a8; font-size:11.5px; line-height:1.5; }
  .r-why b { color:#9fb3c4; font-weight:600; }
  .r-desc mark { background:rgba(var(--accent-rgb),.28); color:#eaf6ff; border-radius:3px; padding:0 2px; }
  html.theme-light .tabs .tab { color:#33475B; background:#FFFFFF; border-color:#D5DFE8; }
  html.theme-light .tabs .tab:hover { color:#318BCB; }
  html.theme-light .tabs .tab.active { color:#FFFFFF; background:#318BCB; border-color:#318BCB; }
  html.theme-light .filters, html.theme-light .filters .label { color:#526579; }
  html.theme-light .filters .chip { color:#33475B; background:#FFFFFF; border-color:#D5DFE8; }
  html.theme-light .filters .chip.on { color:#1B6FA8; border-color:#318BCB; background:#EEF6FB; }
  html.theme-light .didyou { background:#EEF6FB; border-color:#BBD9EC; color:#1B3A57; }
  html.theme-light .didyou a { color:#1B6FA8; }
  html.theme-light .r-meta, html.theme-light .r-why { color:#5B6E80; }
  html.theme-light .r-why b { color:#33475B; }
  html.theme-light .r-warn { color:#9A5B00; }
  html.theme-light .r-desc mark { background:#FDE8A8; color:#3A2C00; }
`;

function resultCardHtml(result) {
  const source = result.badge || result.source;
  const sourceClass = source === 'Bookmark' ? 'bookmark'
    : source === 'History' ? 'history'
      : source === 'Direct' ? 'direct' : 'index';
  const eng = result.engine || null;
  const descHtml = eng && eng.snippetHtml ? eng.snippetHtml : escapeHtml(result.description || '');
  const meta = [];
  if (eng) {
    if (eng.category && eng.category !== 'general') meta.push(eng.category);
    if (eng.fileType && eng.fileType !== 'html') meta.push(String(eng.fileType).toUpperCase());
    if (eng.date) {
      try { meta.push(new Date(eng.date).toISOString().slice(0, 10)); } catch (_) { /* ignore a bad date */ }
    }
    if (eng.lang) meta.push(String(eng.lang).toUpperCase());
    if (eng.metadataOnly) meta.push('metadata only');
  }
  const metaHtml = meta.length ? `<div class="r-meta">${escapeHtml(meta.join(' · '))}</div>` : '';
  const warn = eng && Array.isArray(eng.spam) && eng.spam.length
    ? `<div class="r-warn">Quality warning: ${escapeHtml(eng.spam.join('; '))}. This page is ranked lower.</div>` : '';
  const why = eng && Array.isArray(eng.explanation) && eng.explanation.length
    ? `<div class="r-why"><b>Why this result:</b> ${escapeHtml(eng.explanation.join(' · '))}</div>` : '';
  return `<a class="result" href="${escapeHtml(safeHref(result.url))}">
    <div class="r-top"><span class="r-title">${escapeHtml(result.title)}</span><span class="badge ${sourceClass}">${escapeHtml(source)}</span></div>
    <div class="r-url">${escapeHtml(prettyUrl(result.url))}</div>
    ${metaHtml}
    <div class="r-desc">${descHtml}</div>${warn}${why}
  </a>`;
}

/** Build the full Satine results page. This page has no scripts and no external resources. */
function renderSatinePage({ query = '', bookmarks = [], history = [], engine = null, category = 'web', time = 'any', safesearch = true } = {}) {
  const started = Date.now();
  const search = searchSatine({ query, bookmarks, history, engine, category, time, safesearch });
  const elapsed = Math.max(1, Date.now() - started);
  const cleanQuery = search.query;
  let engineStatus = null;
  if (engine && typeof engine.status === 'function') {
    try { engineStatus = engine.status(); } catch (_) { engineStatus = null; }
  }
  const indexedCount = engineStatus ? Number(engineStatus.indexed) || 0 : 0;
  const siteCount = engineStatus ? Number(engineStatus.domains) || 0 : 0;

  // Build a Satine URL that keeps the current query, view, time filter and SafeSearch choice.
  const pageUrl = (extra = {}) => {
    const parts = [];
    const add = (key, value) => parts.push(`${key}=${encodeURIComponent(value)}`);
    const q = extra.q !== undefined ? extra.q : cleanQuery;
    if (q) add('q', q);
    const c = extra.cat !== undefined ? extra.cat : search.cat;
    if (c && c !== 'web') add('cat', c);
    const t = extra.time !== undefined ? extra.time : search.timeRange;
    if (t && t !== 'any') add('time', t);
    const safe = extra.safe !== undefined ? extra.safe : search.safe;
    if (safe === false) add('safe', '0');
    return `${SATINE_SEARCH_URL}${parts.length ? `?${parts.join('&')}` : ''}`;
  };

  const chips = POPULAR_QUERIES.map((q) =>
    `<a href="${SATINE_SEARCH_URL}?q=${encodeURIComponent(q)}">${escapeHtml(q)}</a>`).join('');

  const tabsHtml = engineStatus
    ? `<div class="tabs" role="navigation" aria-label="Result types">${CATEGORY_VIEWS.map(([id, label]) => `<a class="tab${search.cat === id ? ' active' : ''}" href="${escapeHtml(pageUrl({ cat: id }))}"${search.cat === id ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</div>`
    : '';
  const filtersHtml = (engineStatus && cleanQuery)
    ? `<div class="filters"><span class="label">Time:</span>${TIME_VIEWS.map(([id, label]) => `<a class="chip${search.timeRange === id ? ' on' : ''}" href="${escapeHtml(pageUrl({ time: id }))}">${label}</a>`).join('')}<span class="sep"></span><span class="label">SafeSearch:</span><a class="chip${search.safe ? ' on' : ''}" href="${escapeHtml(pageUrl({ safe: true }))}">On</a><a class="chip${!search.safe ? ' on' : ''}" href="${escapeHtml(pageUrl({ safe: false }))}">Off</a></div>`
    : '';

  const info = search.engineInfo;
  const didYouMean = info && info.didYouMean
    ? `<div class="didyou">Did you mean <a href="${escapeHtml(pageUrl({ q: info.didYouMean }))}">${escapeHtml(info.didYouMean)}</a>? Showing results for “${escapeHtml(info.didYouMean)}”. You typed “${escapeHtml(info.correctedFrom || cleanQuery)}”.</div>`
    : '';
  const related = info && info.related.length
    ? `<div class="chips"><span class="label">Related:</span>${info.related.map((q) => `<a href="${escapeHtml(pageUrl({ q }))}">${escapeHtml(q)}</a>`).join('')}</div>`
    : '';

  let summary;
  if (search.emptyQuery) {
    summary = `<b>Explore Satine</b> · a few useful places from the built-in directory${engineStatus ? ` · ${indexedCount} indexed page${indexedCount === 1 ? '' : 's'} on this computer` : ''}`;
  } else {
    const viewLabel = search.cat === 'web' ? '' : ` in ${escapeHtml((CATEGORY_VIEWS.find(([id]) => id === search.cat) || ['', ''])[1])}`;
    const ranked = info ? ` · ranked by Satine in ${info.tookMs} ms · ${info.indexedPages} indexed page${info.indexedPages === 1 ? '' : 's'} searched` : '';
    summary = `<b>${search.total} result${search.total === 1 ? '' : 's'}</b>${viewLabel} for “${escapeHtml(cleanQuery)}” in ${elapsed} ms${ranked}`;
  }

  let bodyHtml;
  if (search.results.length) {
    bodyHtml = `<div class="results">${search.results.map(resultCardHtml).join('')}</div>`;
  } else if (search.indexedOnly) {
    bodyHtml = `<div class="empty">
      <div class="icon">?</div>
      <h2>No indexed pages for “${escapeHtml(cleanQuery)}” in this view</h2>
      <p>This view shows only pages that the Satine crawler has found and indexed on this computer. ${indexedCount ? `The Satine index holds ${indexedCount} page${indexedCount === 1 ? '' : 's'} so far.` : 'The Satine index is empty right now.'} The built-in directory and your bookmarks are not part of the crawled index.</p>
      <ul>
        <li>Open Settings, find the Satine index and crawler section, then open the Satine Dashboard to add a website and start a crawl.</li>
        <li>Choose the Web tab to search the built-in directory and your bookmarks at the same time.</li>
        <li>Try fewer words, or a different time filter.</li>
      </ul>
    </div>`;
  } else {
    bodyHtml = `<div class="empty">
      <div class="icon">?</div>
      <h2>No results for “${escapeHtml(cleanQuery)}” in Satine</h2>
      <p>Satine searches the pages its own crawler has indexed on this computer (${indexedCount} page${indexedCount === 1 ? '' : 's'}), a built-in directory of useful sites, and your local bookmarks and history. It does not forward your query to a public search engine, so its coverage is limited.</p>
      <ul>
        <li>Try fewer or different words, such as “Python docs” or “weather”.</li>
        <li>Grow the index: open Settings → Satine index and crawler → Satine Dashboard and add websites you trust to crawl.</li>
        <li>Type a full web address in the address bar, such as example.com, to visit a site directly.</li>
        <li>Bookmark useful pages. Satine searches your bookmarks and history too.</li>
      </ul>
    </div>`;
  }

  const ownText = `<strong>Satine never asks another search engine.</strong> Results come from the Satine web index on this computer (${indexedCount} indexed page${indexedCount === 1 ? '' : 's'} from ${siteCount} website${siteCount === 1 ? '' : 's'}), a built-in directory of useful sites, and this browser's local bookmarks and history. No query is sent to DuckDuckGo, Google, Bing or any other public engine.`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${cleanQuery ? `${escapeHtml(cleanQuery)} — Satine` : 'Satine Search'}</title>
  <style>${PAGE_STYLE}</style>
</head>
<body>
  <!-- Satine emblem tint: the Satrine mark takes the colors of the active theme or custom accent.
       The browser updates these table values when the theme or accent changes; the values below are
       the Satrine Dark defaults.
       -->
  <svg width="0" height="0" aria-hidden="true" focusable="false" style="position: absolute; width: 0; height: 0; overflow: hidden">
    <defs>
      <filter id="satrine-logo-tint" color-interpolation-filters="sRGB">
        <feColorMatrix type="saturate" values="0"/>
        <feComponentTransfer>
          <feFuncR type="table" tableValues="${LOGO_TINT_DEFAULTS.r}"/>
          <feFuncG type="table" tableValues="${LOGO_TINT_DEFAULTS.g}"/>
          <feFuncB type="table" tableValues="${LOGO_TINT_DEFAULTS.b}"/>
        </feComponentTransfer>
      </filter>
    </defs>
  </svg>
  <main class="wrap">
    <div class="brandbar">
      <a class="brand" href="${SATINE_SEARCH_URL}"><img class="planet" src="/brand/satrine-mark.png" alt="" aria-hidden="true" draggable="false">Satine</a>
      <span class="by">Satrine's own search engine</span>
      <span class="tag">Own index · No public search engine</span>
    </div>

    <form class="search" action="${SATINE_SEARCH_URL}" method="get" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input type="text" name="q" value="${escapeHtml(cleanQuery)}" placeholder="Search Satine's own index..." aria-label="Search Satine" autocomplete="off" spellcheck="false" autofocus>
      <button type="submit">Search</button>
    </form>

    <div class="chips"><span class="label">Try:</span>${chips}</div>
    ${tabsHtml}
    ${filtersHtml}

    <div class="summary">${summary}</div>
    <div class="own"><span class="dot"></span><div>${ownText}</div></div>
    ${didYouMean}
    ${related || didYouMean ? '<div style="height:12px"></div>' : ''}

    ${bodyHtml}

    <div class="foot"><b>How Satine works:</b> Satine's own crawler found and stored the pages in the Satine web index on this computer, and Satine's own ranking puts the best pages first. Results also include a built-in directory of useful sites and your local bookmarks and history. The index is small (${indexedCount} page${indexedCount === 1 ? '' : 's'}); it is not a copy of the web, so some searches return no results. Operators: <b>"exact phrase"</b>, <b>-word</b>, <b>+word</b>, <b>OR</b>, <b>site:</b>, <b>filetype:</b>, <b>intitle:</b>, <b>inurl:</b>, <b>before:</b>, <b>after:</b>, <b>lang:</b>. Searches in normal tabs are saved to local history; private tab searches are not saved. <b>No public search engine is contacted.</b> Need results from the wider web? Open Settings and choose another search engine.</div>
  </main>
</body>
</html>`;
}

/** True for a Satine search URL created by this app. */
function isSatineUrl(value) {
  try {
    return new URL(value).protocol === 'satine:';
  } catch (_) {
    return false;
  }
}

module.exports = {
  SATINE_SCHEME,
  SATINE_SEARCH_URL,
  POPULAR_QUERIES,
  SITE_INDEX,
  normalizeText,
  tokenize,
  stem,
  searchSatine,
  renderSatinePage,
  prettyUrl,
  isSatineUrl,
  CATEGORY_VIEWS,
  TIME_VIEWS,
  INDEX_WEIGHT,
};
