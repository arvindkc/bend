// Builds a realistic sidebar and captures screenshots into docs/screenshots/.
// Run: node scripts/screenshots.mjs [outDir] [--scale=2]
import { startServer, launch, openPanel, openTabs, sleep } from '../tests/e2e/harness.js';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const scale = Number(args.find((a) => a.startsWith('--scale='))?.slice(8) || 1);
const out = args.find((a) => !a.startsWith('--')) || fileURLToPath(new URL('../docs/screenshots/', import.meta.url));
mkdirSync(out, { recursive: true });
const { server, port } = await startServer();

for (const scheme of ['light', 'dark']) {
  const env = await launch({ port, colorScheme: scheme, scale });
  const { sw, winId } = env;
  const u = (host, path, t) => `https://${host}${path}?t=${encodeURIComponent(t)}`;
  const favs = await openTabs(env, [u('mail.google.com', '/', 'Inbox (3)'), u('calendar.google.com', '/', 'Calendar'), u('github.com', '/', 'GitHub'), u('figma.com', '/', 'Figma'), u('linear.app', '/', 'Linear')]);
  const pins = await openTabs(env, [u('notion.so', '/roadmap', 'Q1 Roadmap'), u('docs.google.com', '/d/1', 'Launch plan'), u('vercel.com', '/dash', 'Vercel Dashboard')]);
  const today = await openTabs(env, [
    u('github.com', '/bend/pulls', 'Pull requests · bend'), u('github.com', '/bend/issues/12', 'Sidebar drag and drop · Issue #12'),
    u('www.booking.com', '/kyoto', 'Hotels in Kyoto'), u('www.tripadvisor.com', '/kyoto-ramen', 'Best ramen in Kyoto'),
    u('developer.chrome.com', '/docs/side-panel', 'chrome.sidePanel API'), u('stackoverflow.com', '/q/1', 'How do I drag rows in a list?'),
    u('www.youtube.com', '/watch', 'Lo-fi beats to code to'),
  ]);
  await sw.evaluate(async ({ favs, pins, winId }) => {
    const d = (a) => globalThis.__bend.enqueue(() => globalThis.__bend.dispatch(a, winId));
    for (const id of favs) await d({ type: 'pinTab', tabId: id, container: 'favorites' });
    const folder = (await d({ type: 'createFolder', title: 'Launch', index: 99 })).result;
    await d({ type: 'pinTab', tabId: pins[0], index: 0 });
    await d({ type: 'pinTab', tabId: pins[1], container: `folder:${folder}` });
    await d({ type: 'pinTab', tabId: pins[2], container: `folder:${folder}` });
    const st = globalThis.__bend.state.local;
    const nodeId = st.spaces[0].children[0];
    await d({ type: 'renameNode', nodeId, title: 'Roadmap' });
    await d({ type: 'updateSpace', spaceId: st.spaces[0].id, name: 'Work', icon: '💼', color: 'violet' });
    await d({ type: 'createSpace', name: 'Personal', icon: '🌱', color: 'green' });
    await d({ type: 'createSpace', name: 'Side project', icon: '🧪', color: 'orange' });
    await d({ type: 'switchSpace', spaceId: st.spaces[0].id });
    await d({ type: 'updateSettings', patch: { sideHintDismissed: true, toggleHintDismissed: true } });
  }, { favs, pins, winId });
  await sw.evaluate(async ({ id }) => {
    await chrome.tabs.update(id, { active: true });
    const blanks = await chrome.tabs.query({ url: 'about:blank' });
    await chrome.tabs.remove(blanks.map((t) => t.id)).catch(() => {});
  }, { id: today[4] });
  const panel = await openPanel(env);
  await sleep(800);
  await panel.screenshot({ path: `${out}/sidebar-${scheme}.png` });
  if (scheme === 'light') {
    await panel.click('button:has-text("Tidy")');
    await sleep(700);
    // Hide the "Tidied into…" toast so it doesn't sit on top of the later shots.
    await panel.addStyleTag({ content: '.toasts{display:none!important}' });
    await panel.locator('.row.tab', { hasText: 'How do I drag' }).hover();
    await panel.screenshot({ path: `${out}/tidy-${scheme}.png` });
    await panel.keyboard.press('Control+K');
    await panel.keyboard.type('kyo');
    await sleep(300);
    await panel.screenshot({ path: `${out}/command-bar-${scheme}.png` });
    await panel.keyboard.press('Escape');
    await panel.click('button[aria-label="Settings"]');
    await sleep(400);
    await panel.screenshot({ path: `${out}/settings-${scheme}.png` });
    await panel.keyboard.press('Escape');
    await panel.click('.row.tab >> nth=0', { button: 'right' });
    await sleep(200);
    await panel.screenshot({ path: `${out}/menu-${scheme}.png` });
  }
  await env.ctx.close();
}
server.close();
console.log('saved to', out);
