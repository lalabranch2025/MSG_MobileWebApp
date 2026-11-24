/**
 * Writes a stadium's shared layout as JSON so Blender scripts can model on top of the same
 * coordinates the game walks on (three.js space, metres).
 *
 *   npm run export:layout -- anfield [more ids]     -> .cache/layout/<id>.json
 *
 * Everything plain in StadiumLayout is kept (new footprint lists appear automatically);
 * functions and lookup maps are dropped, and terrace wedges are added as corner points.
 * assets/blender/sv_assets.py `load_layout` turns the file into reference objects.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAYABLE_STADIUMS, getStadium } from '../shared/stadiums.ts';
import { terracePoint } from '../shared/terraces.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ids = process.argv.slice(2);
const known = PLAYABLE_STADIUMS.map(stadium => stadium.id);
if (!ids.length) throw new Error(`Name a stadium: ${known.join(', ')}`);
for (const id of ids) if (!known.includes(id)) throw new Error(`Unknown stadium "${id}". Known: ${known.join(', ')}`);

const round = value => Math.round(value * 1000) / 1000;
function plain(value) {
  if (typeof value === 'number') return round(value);
  if (typeof value === 'function' || value instanceof Map) return undefined;
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      const converted = plain(item);
      if (converted !== undefined) out[key] = converted;
    }
    return out;
  }
  return value;
}

for (const id of ids) {
  const stadium = getStadium(id);
  const { layout } = stadium;
  // Each terrace is a wedge under its steps: the front tread rising to the last row's tread,
  // so chairs (CHAIR.seatHeight above each tread) stay visible above it.
  const terraceWedges = (layout.terraces ?? []).map(terrace => {
    const depth = terrace.rows * terrace.rowDepth, top = 0.08 + (terrace.rows - 1) * terrace.rise;
    const corner = (u, d) => { const p = terracePoint(terrace, u, d); return [round(p.x), round(p.z)]; };
    return { id: terrace.id, floorY: 0.08, topY: round(top),
      front: [corner(-terrace.width / 2, 0), corner(terrace.width / 2, 0)],
      back: [corner(-terrace.width / 2, depth), corner(terrace.width / 2, depth)] };
  });
  const data = { stadium: id, name: stadium.name, units: 'metres, three.js axes (y up)',
    layout: plain(layout), terraceWedges };
  const file = resolve(root, '.cache/layout', id + '.json');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data) + '\n', 'utf8');
  console.log(`${id}: ${layout.seats.length} seats, ${terraceWedges.length} terraces -> ${file}`);
}
