// Writes _data/badge_sizes.json: each store badge's width and height at the 56px display height,
// so the <img> tags can declare both (no layout shift). Run after adding or changing a badge:
//   node scripts/badge-sizes.mjs          (tests/static/assets.test.mjs fails when it is out of date)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'assets/img/badges');
const HEIGHT = 56;

export function badgeSizes() {
  const out = {};
  for (const f of fs.readdirSync(dir).sort()) {
    const buf = fs.readFileSync(path.join(dir, f));
    let w, h;
    if (f.endsWith('.png')) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
    else if (f.endsWith('.svg')) {
      const head = buf.toString('utf8', 0, 600);
      const vb = head.match(/viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"/);
      const wh = [head.match(/\swidth="([\d.]+)"/), head.match(/\sheight="([\d.]+)"/)];
      if (vb) { w = Number(vb[1]); h = Number(vb[2]); } else if (wh[0] && wh[1]) { w = Number(wh[0][1]); h = Number(wh[1][1]); }
    }
    if (!w || !h) throw new Error(`Cannot read the size of ${f}`);
    out[f] = { width: Math.round((w / h) * HEIGHT), height: HEIGHT };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.writeFileSync(path.join(root, '_data/badge_sizes.json'), JSON.stringify(badgeSizes(), null, 1) + '\n');
  console.log('Wrote _data/badge_sizes.json');
}
