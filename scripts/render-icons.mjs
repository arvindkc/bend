// Renders src/icons/icon.svg to the PNG sizes Chrome needs. Run: node scripts/render-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const svg = readFileSync(new URL('../src/icons/icon.svg', import.meta.url), 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [16, 32, 48, 128]) {
  // Chrome Web Store guideline: the 128px icon is 96px of artwork with 16px of transparent padding.
  const pad = size === 128 ? 16 : 0, art = size - pad * 2;
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;padding:${pad}px;background:transparent;line-height:0">${svg.replace('<svg ', `<svg width="${art}" height="${art}" `)}</body></html>`);
  await page.screenshot({ path: fileURLToPath(new URL(`../src/icons/icon${size}.png`, import.meta.url)), omitBackground: true });
}
await browser.close();
