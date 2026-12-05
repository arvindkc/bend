// Builds the Chrome Web Store images into store/images/:
//   screenshot-1..5.png  1280x800 (the store's preferred screenshot size)
//   promo-small.png      440x280  (small promo tile, required)
//   promo-marquee.png    1400x560 (marquee promo tile, optional)
// It first captures fresh sidebar shots at 2x with scripts/screenshots.mjs, then lays them out.
// Run: node scripts/store-assets.mjs [--reuse=/dir/with/2x/shots]
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'store/images');
mkdirSync(out, { recursive: true });

const reuse = process.argv.find((a) => a.startsWith('--reuse='))?.slice(8);
const shots = reuse || mkdtempSync(join(tmpdir(), 'bend-shots-'));
if (!reuse) execFileSync(process.execPath, [join(root, 'scripts/screenshots.mjs'), shots, '--scale=2'], { stdio: 'inherit' });

const img = (name) => `data:image/png;base64,${readFileSync(join(shots, `${name}.png`)).toString('base64')}`;
const icon = `data:image/svg+xml;base64,${readFileSync(join(root, 'src/icons/icon.svg')).toString('base64')}`;

const css = `
  * { box-sizing: border-box; margin: 0; }
  body { font-family: Inter, system-ui, sans-serif; -webkit-font-smoothing: antialiased; overflow: hidden; }
  .canvas { position: relative; width: 1280px; height: 800px; display: flex; align-items: center; padding: 0 0 0 80px;
    background: radial-gradient(1200px 700px at 85% 20%, #efe7ff 0%, #f7f3fb 45%, #fbf7f4 100%); color: #1d1730; }
  .canvas.dark { background: radial-gradient(1200px 700px at 85% 20%, #3a2a5c 0%, #1f1830 50%, #15111f 100%); color: #f3efff; }
  .copy { width: 400px; flex: none; }
  .brand { display: flex; align-items: center; gap: 12px; font-weight: 600; font-size: 20px; margin-bottom: 36px; opacity: .85; }
  .brand img { width: 36px; height: 36px; }
  h1 { font-family: 'Inter Display', Inter, system-ui, sans-serif; font-size: 52px; line-height: 1.06; letter-spacing: -0.025em; font-weight: 700; }
  h1 em { font-style: normal; background: linear-gradient(90deg, #7c5cf0, #e0679c); -webkit-background-clip: text; color: transparent; }
  p.sub { font-size: 21px; line-height: 1.5; margin-top: 22px; opacity: .72; }
  ul { list-style: none; padding: 0; margin-top: 30px; display: grid; gap: 12px; font-size: 17px; opacity: .8; }
  li::before { content: ''; display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 12px; vertical-align: 2px;
    background: linear-gradient(135deg, #8b6cf6, #e0679c); }
  .win { position: absolute; right: 48px; top: 56px; width: 700px; height: 688px; border-radius: 16px; overflow: hidden;
    background: #fff; box-shadow: 0 30px 80px rgba(60, 30, 110, .22), 0 0 0 1px rgba(60, 30, 110, .08); display: flex; flex-direction: column; }
  .dark .win { background: #1c1828; box-shadow: 0 30px 80px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.08); }
  .bar { height: 44px; flex: none; display: flex; align-items: center; gap: 8px; padding: 0 16px; background: #ece8f2; border-bottom: 1px solid #e0dbe8; }
  .dark .bar { background: #26212f; border-color: #332c40; }
  .dot { width: 12px; height: 12px; border-radius: 50%; background: #d9d3e2; }
  .dark .dot { background: #3d3549; }
  .omni { margin-left: 18px; flex: 1; height: 26px; border-radius: 13px; background: #fff; display: flex; align-items: center; padding: 0 14px;
    font-size: 13px; color: #6b6478; }
  .dark .omni { background: #1a1622; color: #a59fb3; }
  .body { flex: 1; display: flex; min-height: 0; }
  .side { flex: none; height: 100%; display: block; border-right: 1px solid #e6e1ec; }
  .dark .side { border-color: #302a3c; }
  .page { flex: 1; padding: 40px 36px; display: grid; gap: 16px; align-content: start; }
  .sk { height: 14px; border-radius: 7px; background: #f0edf4; }
  .dark .sk { background: #26212f; }
  .sk.h { height: 30px; width: 70%; background: #e8e3ef; margin-bottom: 10px; }
  .dark .sk.h { background: #2e2839; }
  .sk.card { height: 150px; border-radius: 14px; margin: 10px 0; }
  .float { position: absolute; border-radius: 14px; overflow: hidden; box-shadow: 0 24px 60px rgba(60, 30, 110, .28), 0 0 0 1px rgba(60,30,110,.1); }
`;

function browser(shot, { dark = false, url = 'developer.chrome.com/docs/side-panel', crop = 1 } = {}) {
  // The shot is 340x780 CSS px; the window body is 644px tall, so show it at 644/780 * 340 wide.
  const h = 644, w = Math.round((h / (780 * crop)) * 340);
  return `<div class="win"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span>
    <span class="omni">${url}</span></div>
    <div class="body"><div class="side" style="width:${w}px;height:${h}px;background:url(${img(shot)}) top left/${w}px auto no-repeat"></div>
    <div class="page"><div class="sk h"></div><div class="sk" style="width:92%"></div><div class="sk" style="width:85%"></div>
    <div class="sk" style="width:60%"></div><div class="sk card"></div><div class="sk" style="width:90%"></div><div class="sk" style="width:78%"></div>
    <div class="sk" style="width:84%"></div><div class="sk" style="width:40%"></div></div></div></div>`;
}

function slide({ title, sub, bullets = [], shot, dark = false, extra = '' }) {
  return `<div class="canvas ${dark ? 'dark' : ''}"><div class="copy">
    <div class="brand"><img src="${icon}">Bend</div><h1>${title}</h1><p class="sub">${sub}</p>
    ${bullets.length ? `<ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul>` : ''}</div>
    ${browser(shot, { dark })}${extra}</div>`;
}

const slides = [
  slide({ title: 'A calm <em>vertical sidebar</em> for Chrome', shot: 'sidebar-light',
    sub: 'Favorites, pinned folders and Spaces you keep. Everything else lives in Today.',
    bullets: ['Lives in Chrome’s side panel', 'Works with the tabs you already have', 'No account, no servers'] }),
  slide({ title: '<em>Tidy</em> your tabs in one click', shot: 'tidy-light',
    sub: 'Bend groups Today tabs by site and shared topic, right on your device.',
    bullets: ['Undo anytime', 'Save a group as a pinned folder', 'Idle tabs archive themselves after 24h'] }),
  slide({ title: 'Find <em>anything</em> with the command bar', shot: 'command-bar-light',
    sub: 'Open tabs, pinned pages and the archive, all from Ctrl/⌘ K or Alt Shift K anywhere.',
    bullets: ['Opens URLs and searches', 'Split view on Chrome 155+', 'History search if you allow it'] }),
  slide({ title: 'Spaces for <em>every context</em>', shot: 'sidebar-dark', dark: true,
    sub: 'Each Space has its own icon, colour, pinned items and Today list. Light and dark included.',
    bullets: ['Switch with Ctrl/Alt 1–9', 'Drag tabs between Spaces', 'Favorites shared across Spaces'] }),
  slide({ title: 'Yours, and <em>only yours</em>', shot: 'settings-light',
    sub: 'Everything stays in your browser. Choose when tabs archive, export your data, and go.',
    bullets: ['No analytics or tracking', 'Export and import as JSON', 'Uninstall and it’s all gone'] }),
];

const tileBg = 'radial-gradient(900px 500px at 90% 0%, #e9ddff 0%, #f6f0fb 50%, #fbf6f3 100%)';
const promoSmall = `<div style="width:440px;height:280px;display:flex;flex-direction:column;justify-content:center;padding:0 40px;
  background:${tileBg};color:#1d1730">
  <div style="display:flex;align-items:center;gap:16px"><img src="${icon}" style="width:64px;height:64px;filter:drop-shadow(0 8px 16px rgba(124,92,240,.3))">
  <div style="font-family:'Inter Display',Inter;font-weight:700;font-size:48px;letter-spacing:-.02em">Bend</div></div>
  <div style="font-size:22px;line-height:1.35;margin-top:18px;font-weight:500;color:#4a4160">A calm vertical sidebar<br>for Chrome</div></div>`;

const marquee = `<div style="position:relative;width:1400px;height:560px;overflow:hidden;display:flex;align-items:center;padding:0 96px;
  background:${tileBg};color:#1d1730">
  <div style="width:560px"><div style="display:flex;align-items:center;gap:20px"><img src="${icon}" style="width:84px;height:84px;filter:drop-shadow(0 10px 20px rgba(124,92,240,.3))">
  <div style="font-family:'Inter Display',Inter;font-weight:700;font-size:64px;letter-spacing:-.02em">Bend</div></div>
  <div style="font-family:'Inter Display',Inter;font-size:40px;line-height:1.15;margin-top:26px;font-weight:600;letter-spacing:-.015em">A calm vertical sidebar for Chrome</div>
  <div style="font-size:21px;line-height:1.5;margin-top:18px;color:#4a4160">Favorites, folders, Spaces and Today tabs that tidy and archive themselves.</div></div>
  <div class="float" style="right:330px;top:56px;width:300px;height:688px;transform:rotate(-4deg)"><img src="${img('sidebar-light')}" style="width:300px"></div>
  <div class="float" style="right:60px;top:40px;width:300px;height:688px;transform:rotate(3deg)"><img src="${img('sidebar-dark')}" style="width:300px"></div></div>`;

const browserInst = await chromium.launch();
const page = await browserInst.newPage({ deviceScaleFactor: 1 });
async function render(html, w, h, file) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<!doctype html><html><head><style>${css}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, file), clip: { x: 0, y: 0, width: w, height: h } });
  console.log('wrote', join('store/images', file));
}
for (const [i, html] of slides.entries()) await render(html, 1280, 800, `screenshot-${i + 1}.png`);
await render(promoSmall, 440, 280, 'promo-small.png');
await render(marquee, 1400, 560, 'promo-marquee.png');
await browserInst.close();
