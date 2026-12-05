// Shared helpers for end-to-end tests: a local web server that pretends to be many sites, and a
// Chromium with Bend loaded. The panel page is opened in its own window and pointed at the main
// browser window with ?windowId=, which is exactly what the side panel sees.
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
export const EXT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const COLORS = ['#7c5cf0', '#e0679c', '#2f9e6e', '#e8833a', '#3b82f6', '#d94848', '#0ea5a4', '#a855f7', '#f59e0b'];

function favicon(host) {
  const name = host.replace(/^www\./, '');
  const sum = [...name].reduce((n, c) => n + c.charCodeAt(0), 0);
  const color = COLORS[sum % COLORS.length];
  const letter = name.charAt(0).toUpperCase();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="${color}"/><text x="16" y="22.5" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
}

/** An HTTPS server (self-signed) that answers for every host, so HSTS-preloaded sites work too. */
export async function startServer() {
  const dir = mkdtempSync(join(tmpdir(), 'bend-cert-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost',
    '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });
  const server = createServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    const url = new URL(req.url, 'https://x');
    if (url.pathname === '/favicon.svg' || url.pathname === '/favicon.ico') {
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'max-age=3600' });
      return res.end(favicon(host));
    }
    const title = (url.searchParams.get('t') || `${host}${url.pathname}`).replace(/</g, '&lt;');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>${title}</title><link rel="icon" href="/favicon.svg" type="image/svg+xml"><h1 style="font-family:system-ui">${title}</h1>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port };
}

export async function launch({ port, colorScheme = 'light', scale = 1 } = {}) {
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'bend-')), {
    channel: 'chromium',
    headless: true,
    colorScheme,
    deviceScaleFactor: scale,
    ignoreHTTPSErrors: true,
    args: [
      '--ignore-certificate-errors',
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-proxy-server',
      `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
    ],
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = sw.url().split('/')[2];
  // Close the welcome tab opened on install, if it beat us here.
  await new Promise((r) => setTimeout(r, 500));
  const winId = await sw.evaluate(async () => {
    const win = await chrome.windows.getLastFocused();
    // Start from a single blank tab so tests see only what they open.
    const tabs = await chrome.tabs.query({ windowId: win.id });
    const keep = tabs[0];
    await chrome.tabs.update(keep.id, { url: 'about:blank' });
    await chrome.tabs.remove(tabs.slice(1).map((t) => t.id)).catch(() => {});
    for (const w of await chrome.windows.getAll()) if (w.id !== win.id) await chrome.windows.remove(w.id).catch(() => {});
    return win.id;
  });
  await new Promise((r) => setTimeout(r, 300));
  return { ctx, sw, extId, winId };
}

/** Open the panel UI in a separate popup window, bound to the main window. */
export async function openPanel({ ctx, sw, extId, winId }, { width = 340, height = 780 } = {}) {
  const pagePromise = ctx.waitForEvent('page');
  await sw.evaluate(({ url, width, height }) => chrome.windows.create({ url, type: 'popup', width, height }), {
    url: `chrome-extension://${extId}/src/sidepanel/index.html?windowId=${winId}`, width, height,
  });
  const panel = await pagePromise;
  await panel.setViewportSize({ width, height });
  await panel.waitForSelector('.scroll');
  return panel;
}

/** Open tabs in the main window via the extension (the way a user would). */
export async function openTabs({ sw, winId }, urls) {
  const ids = [];
  for (const url of urls) {
    ids.push(await sw.evaluate(async ({ url, winId }) => (await chrome.tabs.create({ url, windowId: winId, active: false })).id, { url, winId }));
  }
  await sw.evaluate(async (ids) => {
    for (let i = 0; i < 50; i++) {
      const tabs = await Promise.all(ids.map((id) => chrome.tabs.get(id)));
      if (tabs.every((t) => t.status === 'complete')) return;
      await new Promise((r) => setTimeout(r, 100));
    }
  }, ids);
  return ids;
}

export function state(sw) {
  return sw.evaluate(async () => {
    const [{ state }, { session }] = await Promise.all([chrome.storage.local.get('state'), chrome.storage.session.get('session')]);
    return { local: state, session };
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
