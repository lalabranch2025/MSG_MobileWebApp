import { BoxGeometry } from 'three';
import type { IndoorSpec, VenueFurniture } from '../../../../shared/venues';
import { geometryBatch } from './batch';

type Batch = ReturnType<typeof geometryBatch>;
const STREET = {
  road: '#33363b', flag: '#a9a59b', joint: '#8c887f', kerb: '#c3bfb5', yellow: '#e2b52b', green: '#1f4a3a', greenDark: '#163628',
  gold: '#c9a045', brick: '#8a4a36', brickDark: '#6e3a2b', sash: '#efe9dc', lit: '#f3d08c', unlit: '#2a3446', iron: '#1b1d20',
  red: '#c8102e', lamp: '#ffe2a8', navy: '#1f2f4a', stone: '#d8d2c2',
};

// Sash windows on a facade at `z` facing `dir` (+1 south, -1 north); a fixed pattern picks the lit ones.
function sashWindows(solid: Batch, glow: Batch, z: number, dir: 1 | -1, xs: readonly number[], ys: readonly number[], seed: number) {
  ys.forEach((y, row) => xs.forEach((x, column) => {
    solid.box(x, y, z + dir * 0.02, 1.0, 1.5, 0.04, STREET.sash);
    glow.box(x, y, z + dir * 0.045, 0.84, 1.34, 0.02, (row * 3 + column + seed) % 4 === 0 ? STREET.lit : STREET.unlit);
    solid.box(x, y, z + dir * 0.06, 0.84, 0.04, 0.02, STREET.sash);
    solid.box(x, y - 0.8, z + dir * 0.08, 1.15, 0.08, 0.14, STREET.stone);
  }));
}

/**
 * The street outside the pub. `solid`/`glow` stay visible in the cutaway overview (pavement,
 * road, A-board frame, postbox, lamps and the west neighbour); `near*` parts sit between the
 * overview camera and the room (the pub front, the east neighbour and the houses opposite).
 */
export function buildPubStreet(spec: IndoorSpec) {
  const solid = geometryBatch(), glow = geometryBatch(), nearSolid = geometryBatch(), nearGlow = geometryBatch();
  const s = STREET;
  const { room, wall, door, outdoor } = spec;
  const front = room.maxZ + wall, area = outdoor!.area, top = outdoor!.buildingHeight;
  const part = (id: string) => spec.furniture.find(item => item.id === id) as VenueFurniture;
  const houses = part('houses');
  const kerbZ = area.maxZ + 0.1, face = houses.z - houses.depth / 2, farKerbZ = face - 1.5;

  // Flagstone pavement (the walkable street ends at its kerb, marked by bollards), the 6 m road
  // with double yellow lines, and the far pavement in front of the houses.
  solid.box(0, -0.06, (front + face) / 2 + 1, 50, 0.1, face - front + 4, s.road);
  solid.box(0, 0.002, (front + kerbZ) / 2, 50, 0.004, kerbZ - front, s.flag);
  for (let x = -24; x <= 24; x += 0.9) solid.box(x, 0.0045, (front + kerbZ) / 2, 0.02, 0.002, kerbZ - front, s.joint);
  for (let z = front + 0.9; z < kerbZ; z += 0.9) solid.box(0, 0.0045, z, 50, 0.002, 0.02, s.joint);
  solid.box(0, 0.005, kerbZ, 50, 0.01, 0.14, s.kerb);
  for (let x = -23.2; x <= 23.2; x += 1.6) {
    solid.cylinder(x, 0.45, kerbZ, 0.07, 0.9, s.iron);
    solid.cylinder(x, 0.92, kerbZ, 0.09, 0.06, s.iron);
  }
  for (const z of [kerbZ + 0.2, kerbZ + 0.32]) solid.box(0, 0.004, z, 50, 0.004, 0.06, s.yellow);
  nearSolid.box(0, 0.002, (farKerbZ + face) / 2, 50, 0.004, face - farKerbZ, s.flag);
  nearSolid.box(0, 0.005, farKerbZ, 50, 0.01, 0.14, s.kerb);

  // A-board (its chalk face is a texture in the scene), a red pillar box and two lamps.
  const board = part('a-board');
  for (const side of [-1, 1]) {
    solid.add(new BoxGeometry(board.width, board.height, 0.04), s.iron, board.x, board.height / 2, board.z + side * 0.12, side * 0.18);
  }
  const box = part('postbox');
  solid.cylinder(box.x, 0.06, box.z, 0.27, 0.12, s.iron);
  solid.cylinder(box.x, 0.7, box.z, 0.24, 1.15, s.red);
  solid.cylinder(box.x, 1.33, box.z, 0.27, 0.12, s.red);
  solid.cylinder(box.x, 1.42, box.z, 0.18, 0.08, s.red);
  solid.box(box.x, 1.0, box.z + 0.235, 0.22, 0.03, 0.02, '#111');
  for (const id of ['lamp-w', 'lamp-e']) {
    const lamp = part(id);
    solid.cylinder(lamp.x, 0.25, lamp.z, 0.14, 0.5, s.iron);
    solid.cylinder(lamp.x, 2.2, lamp.z, 0.06, 4.0, s.iron);
    solid.box(lamp.x, 3.9, lamp.z, 0.6, 0.05, 0.05, s.iron);
    solid.box(lamp.x, 4.25, lamp.z, 0.36, 0.06, 0.36, s.iron);
    glow.box(lamp.x, 4.0, lamp.z, 0.3, 0.42, 0.3, s.lamp);
    solid.box(lamp.x, 4.32, lamp.z, 0.2, 0.1, 0.2, s.iron);
  }

  // West neighbour: a corner shop, lit, with its sign drawn in the scene.
  const west = part('shop-w');
  solid.box(west.x, west.height / 2, west.z, west.width, west.height, west.depth, s.brick);
  solid.box(west.x, 1.25, front + 0.01, west.width - 0.6, 2.1, 0.02, '#2b2f36');
  glow.box(west.x, 1.35, front + 0.03, west.width - 0.8, 1.8, 0.02, '#e7f0f2');
  solid.box(west.x, 2.75, front + 0.05, west.width - 0.2, 0.55, 0.08, s.navy);
  sashWindows(solid, glow, front, 1, [west.x - 0.9, west.x + 0.9], [4.6, 6.7], 1);

  // The pub front: green frontage, gold-trimmed fascia, windows lit from inside, the door frame,
  // hanging baskets, and brick upper floors with sash windows.
  const outerMinX = room.minX - wall, outerMaxX = room.maxX + wall, outerW = outerMaxX - outerMinX;
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  nearSolid.box(0, (spec.ceilingY + 0.11 + top) / 2, (room.minZ + room.maxZ) / 2, outerW, top - spec.ceilingY - 0.11, room.maxZ - room.minZ + wall * 2, s.brick);
  nearSolid.box(0, 3.15, front + 0.04, outerW, 0.6, 0.08, s.green);
  nearSolid.box(0, 2.84, front + 0.09, outerW, 0.04, 0.06, s.gold);
  nearSolid.box(0, 3.47, front + 0.09, outerW + 0.1, 0.06, 0.12, s.greenDark);
  for (const [from, to] of [[outerMinX, doorLeft], [doorRight, outerMaxX]]) {
    nearSolid.box((from + to) / 2, 0.62, front + 0.03, to - from, 1.24, 0.06, s.green);
    for (let x = from + 1.8; x < to - 1.0; x += 2.6) {
      nearSolid.box(x, 2.0, front + 0.02, 2.1, 1.6, 0.04, s.greenDark);
      nearGlow.box(x, 2.0, front + 0.045, 1.84, 1.34, 0.02, '#f4cf8a');
      for (const dx of [-0.46, 0, 0.46]) nearSolid.box(x + dx, 2.0, front + 0.06, 0.04, 1.34, 0.02, s.greenDark);
      nearSolid.box(x, 2.0, front + 0.06, 1.84, 0.04, 0.02, s.greenDark);
    }
    for (const x of [from + 0.12, to - 0.12]) nearSolid.box(x, 1.45, front + 0.07, 0.24, 2.9, 0.1, s.greenDark);
  }
  nearSolid.box(door.x, door.height + 0.25, front + 0.04, door.width + 0.3, 0.5, 0.06, s.greenDark);
  nearGlow.box(door.x, door.height + 0.25, front + 0.075, door.width - 0.1, 0.32, 0.02, '#f4cf8a');
  for (const x of [-6.2, -3.4, 3.4, 6.2]) {
    nearSolid.box(x, 2.95, front + 0.3, 0.02, 0.35, 0.02, s.iron);
    nearSolid.box(x, 2.6, front + 0.3, 0.46, 0.34, 0.46, '#3f6b33');
    for (const [dx, dz, color] of [[-0.15, 0.2, '#d94f8a'], [0.12, 0.22, '#f4f1ea'], [0.2, -0.05, '#8a5ad9'], [-0.2, -0.1, '#e8c13c']] as const) {
      nearSolid.box(x + dx, 2.5, front + 0.3 + dz, 0.1, 0.1, 0.1, color);
    }
  }
  // The hanging sign's bracket over the corner by the door; the sign itself is a texture.
  nearSolid.box(doorLeft - 0.9, 3.2, front + 0.45, 0.04, 0.04, 0.9, s.iron);
  sashWindows(nearSolid, nearGlow, front, 1, [-6.6, -3.3, 0, 3.3, 6.6], [4.9, 6.8], 0);
  nearSolid.box(0, top + 0.15, front - 0.2, outerW + 0.2, 0.3, 0.4, s.stone);

  // East neighbour: a narrow brick house; across the road, a terrace of brick houses with
  // white sash windows, painted doors, front steps, railings and chimneys.
  const east = part('shop-e');
  nearSolid.box(east.x, east.height / 2, east.z, east.width, east.height, east.depth, s.brickDark);
  nearSolid.box(east.x - 0.6, 1.1, front + 0.03, 1.0, 2.2, 0.06, '#24425e');
  sashWindows(nearSolid, nearGlow, front, 1, [east.x + 0.9], [1.6], 3);
  sashWindows(nearSolid, nearGlow, front, 1, [east.x - 0.9, east.x + 0.9], [4.6, 6.7], 2);
  nearSolid.box(houses.x, houses.height / 2, houses.z + 0.2, houses.width, houses.height, houses.depth - 0.4, s.brick);
  const doors = ['#b3261e', '#1f2f4a', '#1f4a3a', '#d9a82b', '#2b2b2b'];
  for (let i = 0, x = houses.x - houses.width / 2 + 2; x < houses.x + houses.width / 2 - 1; x += 4, i++) {
    nearSolid.box(x - 1.0, 1.15, face + 0.18, 1.0, 2.1, 0.06, doors[i % doors.length]);
    nearSolid.box(x - 1.0, 0.1, face - 0.2, 1.3, 0.2, 0.6, s.stone);
    sashWindows(nearSolid, nearGlow, face + 0.2, -1, [x + 0.7], [1.6], i);
    sashWindows(nearSolid, nearGlow, face + 0.2, -1, [x - 1.0, x + 0.7], [4.3, 6.9], i + 1);
    nearSolid.box(x + 1.0, houses.height + 0.6, houses.z + 1.5, 0.8, 1.2, 0.6, s.brickDark);
  }
  nearSolid.box(houses.x, 0.5, face - 0.45, houses.width, 0.04, 0.04, s.iron);
  for (let x = houses.x - houses.width / 2 + 0.25; x < houses.x + houses.width / 2; x += 0.25) nearSolid.box(x, 0.48, face - 0.45, 0.02, 0.96, 0.02, s.iron);
  nearSolid.box(houses.x, houses.height - 0.2, face + 0.15, houses.width, 0.25, 0.1, s.sash);

  return { solid: solid.finish(), glow: glow.finish(), nearSolid: nearSolid.finish(), nearGlow: nearGlow.finish() };
}
