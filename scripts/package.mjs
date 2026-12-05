// Builds dist/bend-<version>.zip, the file you upload to the Chrome Web Store.
// Pure Node (no `zip` binary needed), so it works the same on macOS, Windows and Linux.
// It checks the manifest first and refuses to build if something the store would reject is off.
// Run: npm run package
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

// ---- Checks -------------------------------------------------------------------------------
const problems = [];
const need = (ok, msg) => { if (!ok) problems.push(msg); };
need(manifest.manifest_version === 3, 'manifest_version must be 3');
need(/^\d+(\.\d+){0,3}$/.test(manifest.version), `version "${manifest.version}" must be 1-4 dot-separated numbers`);
need(manifest.version === pkg.version, `manifest version ${manifest.version} and package.json version ${pkg.version} differ`);
need(manifest.name && manifest.name.length <= 75, 'name must be 1-75 characters');
need(manifest.description && manifest.description.length <= 132, `description is ${manifest.description?.length} characters (max 132)`);
for (const size of ['16', '32', '48', '128']) need(manifest.icons?.[size], `icons.${size} is missing`);

// Every file the manifest points at must exist.
const referenced = [
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
  manifest.side_panel?.default_path,
  manifest.background?.service_worker,
].filter(Boolean);
for (const f of referenced) need(existsSync(join(root, f)), `manifest points at ${f}, which doesn't exist`);

// Every extension-relative import/src/href inside the shipped HTML and JS must resolve too.
const SHIP_DIRS = ['src'];
const SKIP = [/\.DS_Store$/, /^src\/icons\/icon\.svg$/, /\.map$/, /(^|\/)\./];
const files = ['manifest.json', 'LICENSE'];
const walk = (dir) => {
  for (const name of readdirSync(join(root, dir)).sort()) {
    const rel = `${dir}/${name}`;
    if (SKIP.some((re) => re.test(rel))) continue;
    if (statSync(join(root, rel)).isDirectory()) walk(rel); else files.push(rel);
  }
};
SHIP_DIRS.forEach(walk);

const shipped = new Set(files);
for (const f of files.filter((f) => /\.(js|html)$/.test(f))) {
  const text = readFileSync(join(root, f), 'utf8');
  const refs = [...text.matchAll(/(?:from\s+|import\s*\(\s*|src=|href=)['"](\.{1,2}\/[^'"?#]+|[\w-]+\.(?:js|css|html|png|svg))['"]/g)].map((m) => m[1]);
  for (const ref of refs) {
    const target = decodeURIComponent(new URL(ref, `file:///${f}`).pathname.slice(1));
    need(shipped.has(target), `${f} references ${ref}, which isn't in the package`);
  }
  // Manifest V3 doesn't allow remotely hosted code; catch an accidental <script src="https://…">.
  need(!/<script[^>]+src=["']https?:/i.test(text), `${f} loads a remote script`);
  need(!/import\s*\(?\s*['"]https?:/.test(text), `${f} imports remote code`);
}

if (problems.length) {
  console.error('Not packaging, fix these first:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}

// ---- Zip ------------------------------------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

// Fixed timestamp (2020-01-01 00:00) so the same sources give a byte-identical ZIP.
const DOS_TIME = 0, DOS_DATE = ((2020 - 1980) << 9) | (1 << 5) | 1;
const locals = [], centrals = [];
let offset = 0;
for (const f of files) {
  const data = readFileSync(join(root, f));
  const deflated = deflateRawSync(data, { level: 9 });
  const store = deflated.length >= data.length;
  const body = store ? data : deflated;
  const name = Buffer.from(f.split(sep).join('/'), 'utf8');
  const crc = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(store ? 0 : 8, 8); local.writeUInt16LE(DOS_TIME, 10); local.writeUInt16LE(DOS_DATE, 12);
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
  locals.push(local, name, body);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(0x0314, 4); central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(store ? 0 : 8, 10); central.writeUInt16LE(DOS_TIME, 12);
  central.writeUInt16LE(DOS_DATE, 14); central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE((0o100644 << 16) >>> 0, 38); central.writeUInt32LE(offset, 42);
  centrals.push(central, name);

  offset += local.length + name.length + body.length;
}
const centralSize = centrals.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);

mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', `bend-${manifest.version}.zip`);
const zip = Buffer.concat([...locals, ...centrals, end]);
writeFileSync(out, zip);
console.log(`Wrote ${relative(process.cwd(), out) || out}: ${files.length} files, ${(zip.length / 1024).toFixed(1)} KB`);
