// Downloads the map files (stars.bin, stars-ids.json, stars-labels.json) from the "data-latest"
// GitHub Release into public/data/, checking their SHA-256 checksums. Used by the Vercel build.
//
//   DATA_RELEASE_URL=https://github.com/<you>/<repo>/releases/download/data-latest \
//     node scripts/fetch-map-data.mjs
//
// If DATA_RELEASE_URL isn't set (local development), it does nothing: `make data` provides them.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const FILES = ['stars.bin', 'stars-ids.json', 'stars-labels.json'];
const base = (process.env.DATA_RELEASE_URL ?? '').replace(/\/$/, '');

if (!base) {
  console.log('DATA_RELEASE_URL not set: skipping map data download (local development).');
  process.exit(0);
}

async function get(name) {
  const response = await fetch(`${base}/${name}`, { redirect: 'follow' });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const sums = Object.fromEntries(
  (await get('SHA256SUMS'))
    .toString()
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/).reverse()),
);

await mkdir('public/data', { recursive: true });
for (const name of FILES) {
  const data = await get(name);
  const actual = createHash('sha256').update(data).digest('hex');
  if (actual !== sums[name]) throw new Error(`${name}: checksum mismatch`);
  await writeFile(`public/data/${name}`, data);
  console.log(`${name}: ${(data.length / 1024).toFixed(0)} KB ✓`);
}
