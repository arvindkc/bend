// Builds dist/bend-<version>.zip for the Chrome Web Store (only what the extension needs).
import { readFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const { version } = JSON.parse(readFileSync('manifest.json', 'utf8'));
mkdirSync('dist', { recursive: true });
const out = `dist/bend-${version}.zip`;
rmSync(out, { force: true });
execFileSync('zip', ['-r', '-X', out, 'manifest.json', 'src', 'LICENSE', '-x', '*.DS_Store', 'src/icons/icon.svg'], { stdio: 'inherit' });
console.log(`Wrote ${out}`);
