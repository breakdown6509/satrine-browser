'use strict';

// robots.txt parser and matcher for the Satine crawler.
// Rules follow the common robots exclusion standard: groups of User-agent lines with Allow and
// Disallow rules, '*' wildcards and a trailing '$', Crawl-delay and Sitemap lines.
// When a group names Satrine's crawler, that group is used; otherwise the '*' group applies.
// The longest matching rule wins; a tie goes to Allow.

const CRAWLER_TOKEN = 'satrinesearchbot';

function compilePattern(pattern) {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const re = body.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${re}${anchored ? '$' : ''}`);
}

/**
 * Parse robots.txt text and return the rules for one crawler agent.
 * @returns {{ rules: Array<{allow: boolean, pattern: string, re: RegExp, length: number}>, crawlDelay: number|null, sitemaps: string[] }}
 */
function parseRobots(text, agent = CRAWLER_TOKEN) {
  const token = String(agent || CRAWLER_TOKEN).toLowerCase();
  const lines = String(text == null ? '' : text).split(/\r?\n/);
  const groups = [];
  const sitemaps = [];
  let current = null;
  let lastWasAgent = false;
  for (let raw of lines) {
    const line = raw.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'sitemap') {
      if (/^https?:\/\//i.test(value)) sitemaps.push(value);
      continue;
    }
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    if (!current) continue;
    lastWasAgent = false;
    if (key === 'allow' || key === 'disallow') {
      if (!value) continue;
      current.rules.push({ allow: key === 'allow', pattern: value });
    } else if (key === 'crawl-delay') {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0) current.crawlDelay = Math.min(60, seconds);
    }
  }
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && a.length > 1 && (a.includes(token) || token.includes(a))));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes('*'));
  const rules = [];
  let crawlDelay = null;
  for (const g of chosen) {
    for (const r of g.rules) {
      rules.push({ allow: r.allow, pattern: r.pattern, re: compilePattern(r.pattern), length: r.pattern.length });
    }
    if (g.crawlDelay != null && (crawlDelay == null || g.crawlDelay > crawlDelay)) crawlDelay = g.crawlDelay;
  }
  return { rules, crawlDelay, sitemaps: [...new Set(sitemaps)] };
}

/** True when the crawler may fetch the URL (path + query) under the parsed robots rules. */
function isAllowed(parsed, urlOrPath) {
  if (!parsed || !Array.isArray(parsed.rules) || !parsed.rules.length) return true;
  let target = String(urlOrPath || '/');
  if (/^https?:\/\//i.test(target)) {
    try {
      const u = new URL(target);
      target = `${u.pathname || '/'}${u.search || ''}`;
    } catch (_) { /* keep as is */ }
  }
  let best = null;
  for (const rule of parsed.rules) {
    if (!rule.re.test(target)) continue;
    if (!best || rule.length > best.length || (rule.length === best.length && rule.allow && !best.allow)) best = rule;
  }
  return best ? best.allow : true;
}

/** Convenience: check a URL against robots.txt text for the Satrine crawler. */
function robotsAllows(text, url, agent = CRAWLER_TOKEN) {
  return isAllowed(parseRobots(text, agent), url);
}

module.exports = { CRAWLER_TOKEN, compilePattern, parseRobots, isAllowed, robotsAllows };
