import { getClub } from '../../../../shared/clubs';
import { PUB_BEAM_Z } from '../../../../shared/pub';
import type { IndoorSpec, VenueFurniture } from '../../../../shared/venues';
import { geometryBatch } from './batch';

export const PUB_COLORS = {
  green: '#1f4a3a', greenDark: '#163628', wood: '#4a2c1a', woodDark: '#2e1b10', brass: '#c9a045', cream: '#e9dfc6',
  leather: '#28503f', brick: '#7a3b2a', stone: '#8d8577', soot: '#1c1714', ember: '#ff8a3c', lamp: '#ffd9a0', glass: '#f2d9a6',
};

// Club scarves on the beams: the four implemented clubs and a neutral one, in stripes.
const SCARVES: readonly (readonly string[])[] = [
  [getClub('liverpool').color, '#f4f1ea'], [getClub('tottenham').color, getClub('tottenham').accent],
  [getClub('manchester-united').color, '#1a1a1a', '#f4f1ea'], [getClub('arsenal').color, getClub('arsenal').accent],
  ['#1f4a3a', '#c9a045'],
];

/**
 * Static pub interior. `solid`/`glow` stay in the cutaway overview; `cut*` parts hang on the
 * walls and ceiling that hide there (east and south walls, beams, scarves, lamps).
 */
export function buildPubDecor(spec: IndoorSpec) {
  const solid = geometryBatch(), glow = geometryBatch(), cutSolid = geometryBatch(), cutGlow = geometryBatch();
  const c = PUB_COLORS;
  const { room, wall, ceilingY, door } = spec;
  const part = (id: string) => spec.furniture.find(item => item.id === id) as VenueFurniture;
  const width = room.maxX - room.minX, depth = room.maxZ - room.minZ;
  const cx = (room.minX + room.maxX) / 2, cz = (room.minZ + room.maxZ) / 2;
  const dado = 1.1;

  // Dark wood panelling to dado height with a brass rail, on all four walls (south around the door).
  solid.box(cx, dado / 2, room.minZ + 0.03, width, dado, 0.06, c.wood);
  solid.box(cx, dado + 0.02, room.minZ + 0.06, width, 0.05, 0.06, c.brass);
  solid.box(room.minX + 0.03, dado / 2, cz, 0.06, dado, depth, c.wood);
  solid.box(room.minX + 0.06, dado + 0.02, cz, 0.06, 0.05, depth, c.brass);
  cutSolid.box(room.maxX - 0.03, dado / 2, cz, 0.06, dado, depth, c.wood);
  cutSolid.box(room.maxX - 0.06, dado + 0.02, cz, 0.06, 0.05, depth, c.brass);
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  for (const [from, to] of [[room.minX, doorLeft], [doorRight, room.maxX]]) {
    cutSolid.box((from + to) / 2, dado / 2, room.maxZ - 0.03, to - from, dado, 0.06, c.wood);
    // Big pub windows with small panes glowing warm from the street lamps.
    for (let x = from + 1.6; x < to - 1.2; x += 2.6) {
      cutSolid.box(x, 2.0, room.maxZ - 0.02, 2.0, 1.5, 0.04, c.woodDark);
      cutGlow.box(x, 2.0, room.maxZ - 0.05, 1.84, 1.34, 0.02, '#3a4a5e');
      for (const dx of [-0.46, 0, 0.46]) cutSolid.box(x + dx, 2.0, room.maxZ - 0.065, 0.04, 1.34, 0.02, c.woodDark);
      cutSolid.box(x, 2.0, room.maxZ - 0.065, 1.84, 0.04, 0.02, c.woodDark);
    }
  }

  // The big screen sits in a dark wood surround with speakers; framed prints on the west wall.
  const screen = spec.screen;
  solid.box(screen.x, screen.centerY, room.minZ + 0.04, screen.width + 0.5, screen.height + 0.4, 0.05, c.woodDark);
  for (const side of [-1, 1]) solid.box(screen.x + side * (screen.width / 2 + 0.6), screen.centerY, room.minZ + 0.12, 0.4, 0.8, 0.22, '#15181c');
  for (const z of [-11.2, -1.6]) {
    solid.box(room.minX + 0.04, 2.1, z, 0.04, 0.9, 0.7, c.brass);
    solid.box(room.minX + 0.07, 2.1, z, 0.03, 0.78, 0.58, z < -6 ? '#2f4f6a' : '#6a4a2f');
  }

  // Ceiling beams across the room with scarves hanging from them; brass pendant lamps.
  for (const [i, z] of PUB_BEAM_Z.entries()) {
    cutSolid.box(cx, ceilingY - 0.12, z, width, 0.24, 0.3, c.woodDark);
    for (let x = room.minX + 1.4 + (i % 2) * 1.6, j = 0; x < room.maxX - 1; x += 3.4, j++) {
      // One short hanging tail (four bands) with a pale fringe, kept above the screen's sight line.
      const stripes = SCARVES[(i + j) % SCARVES.length], bands = 4;
      for (let k = 0; k < bands; k++) cutSolid.box(x, ceilingY - 0.3 - k * 0.12, z + 0.16, 0.22, 0.12, 0.02, stripes[k % stripes.length]);
      cutSolid.box(x, ceilingY - 0.38 - (bands - 0.5) * 0.12, z + 0.16, 0.22, 0.04, 0.025, '#f4f1ea');
    }
  }

  // Island bar: two counters and end caps around the bartender's well, a top, a brass foot rail,
  // three tap towers (fixtures only) and pendant lamps hung high, clear of the view to the screen.
  const bar = spec.tables.find(item => item.id === 'bar')!;
  const barW = bar.top!.width, barD = bar.top!.depth, barH = bar.height!;
  for (const side of [-1, 1]) {
    solid.box(bar.x, (barH - 0.06) / 2, bar.z + side * (barD / 2 - 0.3), barW, barH - 0.06, 0.6, c.wood);
    solid.box(bar.x, barH - 0.03, bar.z + side * (barD / 2 - 0.28), barW + 0.1, 0.06, 0.72, c.woodDark);
    solid.box(bar.x, 0.2, bar.z + side * (barD / 2 + 0.12), barW - 0.2, 0.04, 0.04, c.brass);
    for (let x = -barW / 2 + 0.4; x < barW / 2; x += 0.6) solid.box(bar.x + x, (barH - 0.06) / 2, bar.z + side * (barD / 2 + 0.005), 0.04, barH - 0.2, 0.02, c.woodDark);
  }
  for (const side of [-1, 1]) {
    solid.box(bar.x + side * (barW / 2 - 0.25), (barH - 0.06) / 2, bar.z, 0.5, barH - 0.06, barD - 1.2, c.wood);
    solid.box(bar.x + side * (barW / 2 - 0.25), barH - 0.03, bar.z, 0.56, 0.06, barD - 1.1, c.woodDark);
  }
  // Tap towers on the south counter, handles toward the bartender's well (fixtures only).
  for (const x of [-0.7, 0, 0.7]) {
    solid.box(bar.x + x, barH + 0.22, bar.z + 0.45, 0.12, 0.44, 0.12, '#b8bcc0');
    for (const dx of [-0.03, 0.03]) solid.box(bar.x + x + dx, barH + 0.38, bar.z + 0.36, 0.02, 0.1, 0.06, '#1b1b1b');
  }
  for (const x of [-1.2, 0, 1.2]) {
    cutSolid.cylinder(bar.x + x, ceilingY - 0.42, bar.z, 0.012, 0.36, c.brass);
    cutSolid.cylinder(bar.x + x, ceilingY - 0.62, bar.z, 0.13, 0.06, c.brass);
    cutGlow.cylinder(bar.x + x, ceilingY - 0.68, bar.z, 0.1, 0.06, c.lamp);
  }

  // Booth partitions: green leather backs with a wooden cap and end post.
  for (const item of spec.furniture.filter(entry => entry.id.startsWith('booth-'))) {
    solid.box(item.x, item.height / 2, item.z, item.width, item.height, item.depth, c.leather);
    solid.box(item.x, item.height + 0.03, item.z, item.width + 0.04, 0.06, item.depth + 0.06, c.woodDark);
    solid.box(item.x + item.width / 2 - 0.05, item.height / 2, item.z, 0.1, item.height + 0.06, item.depth + 0.04, c.woodDark);
  }
  // Wall lamps above each booth on the west wall.
  for (const table of spec.tables.filter(entry => entry.style === 'bench' && entry.z < room.maxZ)) {
    solid.box(room.minX + 0.06, 1.9, table.z, 0.06, 0.2, 0.12, c.brass);
    glow.box(room.minX + 0.14, 2.02, table.z, 0.14, 0.18, 0.16, c.lamp);
  }

  // Dartboard corner: cabinet doors, a chalk scoreboard, the brass oche and a rope barrier.
  const lane = part('darts-lane');
  cutSolid.box(room.maxX - 0.05, 1.73, lane.z, 0.06, 0.9, 1.5, c.woodDark);
  cutSolid.box(room.maxX - 0.04, 1.6, lane.z + 1.15, 0.04, 0.8, 0.6, '#1d2a24');
  const oche = lane.x - lane.width / 2;
  solid.box(oche, 0.006, lane.z, 0.05, 0.012, lane.depth, c.brass);
  for (const z of [lane.z - lane.depth / 2, lane.z + lane.depth / 2]) {
    for (const x of [oche + 0.05, room.maxX - 0.3]) {
      solid.cylinder(x, 0.45, z, 0.03, 0.9, c.brass);
      solid.cylinder(x, 0.02, z, 0.12, 0.04, c.woodDark);
    }
    solid.box((oche + room.maxX - 0.25) / 2, 0.84, z, room.maxX - 0.3 - oche, 0.03, 0.03, '#7a1f24');
  }

  // Fireplace: stone surround, mantel, dark firebox with embers; the chimney breast is on the wall.
  const fire = part('fireplace');
  const front = fire.x - fire.width / 2;
  for (const side of [-1, 1]) solid.box(fire.x, fire.height / 2, fire.z + side * (fire.depth / 2 - 0.2), fire.width, fire.height, 0.4, c.stone);
  solid.box(fire.x, fire.height - 0.15, fire.z, fire.width, 0.3, fire.depth, c.stone);
  // The firebox is set back so the embers glow inside the opening.
  solid.box(fire.x + 0.15, (fire.height - 0.3) / 2, fire.z, fire.width - 0.3, fire.height - 0.3, fire.depth - 0.8, c.soot);
  solid.box(front + 0.05, fire.height + 0.04, fire.z, 0.3, 0.08, fire.depth + 0.3, c.woodDark);
  solid.box(front - 0.15, 0.03, fire.z, 0.4, 0.06, fire.depth + 0.2, c.stone);
  for (const dz of [-0.3, 0, 0.3]) glow.box(front + 0.22, 0.12, fire.z + dz, 0.16, 0.1, 0.2, c.ember);
  glow.box(front + 0.24, 0.3, fire.z, 0.1, 0.25, 0.5, '#ffb347');
  cutSolid.box(room.maxX - 0.2, (fire.height + 0.08 + ceilingY) / 2, fire.z, 0.4, ceilingY - fire.height - 0.08, fire.depth, c.brick);

  return { solid: solid.finish(), glow: glow.finish(), cutSolid: cutSolid.finish(), cutGlow: cutGlow.finish() };
}
