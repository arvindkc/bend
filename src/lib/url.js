// URL helpers. Pure functions, safe to import from the service worker, the panel and Node tests.

const TWO_LEVEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'co.kr', 'co.in', 'firm.in', 'net.in', 'org.in',
  'com.br', 'com.cn', 'com.hk', 'com.sg', 'com.tw', 'com.mx', 'com.ar', 'com.tr', 'co.za',
  'github.io', 'gitlab.io', 'vercel.app', 'netlify.app', 'pages.dev', 'herokuapp.com',
  'blogspot.com', 'substack.com', 'medium.com', 'notion.site', 'web.app', 'firebaseapp.com',
]);

// Friendly names for well-known sites. Anything not listed is derived from the domain.
const SITE_NAMES = {
  'github.com': 'GitHub', 'gitlab.com': 'GitLab', 'google.com': 'Google', 'youtube.com': 'YouTube',
  'stackoverflow.com': 'Stack Overflow', 'stackexchange.com': 'Stack Exchange', 'reddit.com': 'Reddit',
  'news.ycombinator.com': 'Hacker News', 'ycombinator.com': 'Y Combinator', 'twitter.com': 'X', 'x.com': 'X',
  'linkedin.com': 'LinkedIn', 'facebook.com': 'Facebook', 'instagram.com': 'Instagram',
  'wikipedia.org': 'Wikipedia', 'amazon.com': 'Amazon', 'figma.com': 'Figma', 'notion.so': 'Notion',
  'slack.com': 'Slack', 'atlassian.net': 'Atlassian', 'linear.app': 'Linear', 'vercel.com': 'Vercel',
  'docs.google.com': 'Google Docs', 'drive.google.com': 'Google Drive', 'mail.google.com': 'Gmail',
  'calendar.google.com': 'Google Calendar', 'meet.google.com': 'Google Meet', 'maps.google.com': 'Google Maps',
  'developer.mozilla.org': 'MDN', 'developer.chrome.com': 'Chrome Developers', 'npmjs.com': 'npm',
  'medium.com': 'Medium', 'substack.com': 'Substack', 'nytimes.com': 'New York Times', 'bbc.co.uk': 'BBC',
  'bbc.com': 'BBC', 'theverge.com': 'The Verge', 'netflix.com': 'Netflix', 'spotify.com': 'Spotify',
  'airbnb.com': 'Airbnb', 'booking.com': 'Booking.com', 'claude.ai': 'Claude', 'chatgpt.com': 'ChatGPT',
  'openai.com': 'OpenAI', 'anthropic.com': 'Anthropic', 'apple.com': 'Apple', 'microsoft.com': 'Microsoft',
  'office.com': 'Microsoft 365', 'dropbox.com': 'Dropbox', 'trello.com': 'Trello', 'asana.com': 'Asana',
};

// Hosts where the sub-domain is the meaningful "app" (e.g. docs.google.com vs mail.google.com).
const APP_HOST_PARENTS = new Set(['google.com', 'atlassian.net', 'microsoft.com', 'office.com', 'apple.com']);

export function parseUrl(url) {
  try { return new URL(url); } catch { return null; }
}

export function isWebUrl(url) {
  const u = parseUrl(url);
  return !!u && (u.protocol === 'http:' || u.protocol === 'https:');
}

/** True for URLs that are not worth archiving or remembering (blank and new-tab pages). */
export function isBlankUrl(url) {
  if (!url) return true;
  return /^(about:blank|chrome:\/\/newtab|chrome-search:\/\/|edge:\/\/newtab|chrome:\/\/new-tab-page)/i.test(url);
}

export function hostname(url) {
  const u = parseUrl(url);
  if (!u) return '';
  return u.hostname.replace(/^www\./, '');
}

/** Registrable domain, e.g. "docs.github.com" -> "github.com", "a.b.co.uk" -> "b.co.uk". */
export function registrableDomain(url) {
  const host = hostname(url);
  if (!host) return '';
  if (/^[\d.]+$/.test(host) || host.includes(':') || !host.includes('.')) return host;
  const parts = host.split('.');
  const lastTwo = parts.slice(-2).join('.');
  if (TWO_LEVEL_SUFFIXES.has(lastTwo) && parts.length >= 3) return parts.slice(-3).join('.');
  return lastTwo;
}

/** The key Tidy groups by: usually the registrable domain, but app sub-domains stay apart. */
export function siteKey(url) {
  const u = parseUrl(url);
  if (!u) return '';
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return u.protocol.replace(':', '');
  const host = hostname(url);
  const reg = registrableDomain(url);
  if (APP_HOST_PARENTS.has(reg) && host !== reg) return host;
  if (SITE_NAMES[host]) return host;
  return reg;
}

export function siteName(urlOrKey) {
  const key = urlOrKey.includes('/') ? siteKey(urlOrKey) : urlOrKey;
  if (!key) return 'Other';
  if (SITE_NAMES[key]) return SITE_NAMES[key];
  if (key === 'chrome' || key === 'chrome-extension') return 'Browser';
  if (key === 'file') return 'Files';
  const label = key.split('.')[0];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Display form for the address pill: host + path, no protocol, no trailing slash. */
export function displayUrl(url) {
  const u = parseUrl(url);
  if (!u) return url || '';
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return url;
  const path = u.pathname === '/' ? '' : u.pathname;
  return hostname(url) + path + (u.search || '');
}

/** Compare URLs ignoring protocol, "www.", trailing slash and hash. */
export function sameDestination(a, b) {
  return normalizeForCompare(a) === normalizeForCompare(b);
}

export function normalizeForCompare(url) {
  const u = parseUrl(url);
  if (!u) return url || '';
  const path = u.pathname.replace(/\/+$/, '');
  return `${hostname(url)}${path}${u.search}`;
}

/** Turn what someone typed in the command bar into a URL, or null if it reads like a search. */
export function toUrl(input) {
  const text = (input || '').trim();
  if (!text || /\s/.test(text)) return null;
  if (/^(https?|chrome|chrome-extension|file|about|edge):/i.test(text)) return text;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(text)) return `http://${text}`;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/.*)?$/.test(text)) return `http://${text}`;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(text)) return `https://${text}`;
  return null;
}

export function faviconUrl(pageUrl, size = 32, runtimeId = globalThis.chrome?.runtime?.id) {
  if (!runtimeId || !pageUrl) return '';
  const u = new URL(`chrome-extension://${runtimeId}/_favicon/`);
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', String(size));
  return u.toString();
}
