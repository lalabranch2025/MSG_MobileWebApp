import { CylinderGeometry, Quaternion, Vector3 } from 'three';
import type { IndoorSpec, VenueFurniture } from '../../../../shared/venues';
import { geometryBatch } from './batch';

type Batch = ReturnType<typeof geometryBatch>;

const ALLEY_COLORS = {
  asphalt: '#3a3d42', curb: '#8d8a84', line: '#d8d4c6', iron: '#25282c', concrete: '#9a9890',
  scooter: '#dfe3e6', delivery: '#c8342b', tyre: '#1b1c1e', lamp: '#ffe7b0',
  shopUpper: '#c9b9a3', band: '#1f1a17', wood: '#6e4a32', red: '#b3261e', lit: '#f3d08c', unlit: '#2a3446',
  store: '#d9d5cc', storeGlass: '#e9f7f4', storeBand: '#178c84', laundry: '#cfc8ba', shutter: '#8b9096',
  brick: '#a65a43', brickDark: '#8a4434',
};

function beam(batch: Batch, start: number[], end: number[], radius: number, color: string) {
  const a = new Vector3(...start), b = new Vector3(...end), delta = b.clone().sub(a);
  const center = a.add(b).multiplyScalar(0.5);
  const geometry = new CylinderGeometry(radius, radius, delta.length(), 5);
  geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
  batch.add(geometry, color, center.x, center.y, center.z);
}

// Windows on a facade at `z` facing `dir` (+1 south, -1 north); a fixed pattern picks the lit ones.
function facadeWindows(solid: Batch, glow: Batch, z: number, dir: 1 | -1, xs: readonly number[], ys: readonly number[], seed: number) {
  ys.forEach((y, row) => xs.forEach((x, column) => {
    solid.box(x, y, z + dir * 0.01, 1.5, 1.2, 0.04, '#3d3a37');
    glow.box(x, y, z + dir * 0.035, 1.3, 1.0, 0.02, (row + column + seed) % 3 === 0 ? ALLEY_COLORS.lit : ALLEY_COLORS.unlit);
  }));
}

/**
 * One delivery scooter at the origin, nose toward +z (parked nose-out to the lane).
 * It is a separate mesh because a mock delivery order sends it riding off (SCOOTER_RIDE).
 */
export function buildScooter() {
  const solid = geometryBatch(), glow = geometryBatch(), c = ALLEY_COLORS;
  solid.box(0, 0.45, 0, 0.32, 0.35, 1.3, c.scooter);
  solid.box(0, 0.72, -0.15, 0.3, 0.1, 0.55, '#1e1f22');
  solid.box(0, 0.75, 0.55, 0.36, 0.6, 0.18, c.scooter);
  solid.box(0, 1.06, 0.6, 0.62, 0.04, 0.04, c.iron);
  glow.box(0, 0.86, 0.66, 0.14, 0.08, 0.02, '#fff3c4');
  glow.box(0, 0.62, -0.66, 0.12, 0.05, 0.02, '#e0332b');
  for (const end of [-1, 1]) solid.cylinder(0, 0.22, end * 0.62, 0.22, 0.1, c.tyre, 0, Math.PI / 2);
  // Delivery top box behind the seat: plain red with a white band, no brand.
  solid.box(0, 1.0, -0.45, 0.48, 0.42, 0.45, c.delivery);
  solid.box(0, 1.0, -0.45, 0.49, 0.06, 0.46, '#f2f0ea');
  return { solid: solid.finish(), glow: glow.finish() };
}

/**
 * The alley outside the chicken shop. `solid`/`glow` stay visible in the cutaway
 * overview; `near*` parts (the shop's upper floors and front, the laundry and the
 * villas across the alley) sit between the overview camera and the room, so they
 * hide with the near walls there.
 */
export function buildChickenAlley(spec: IndoorSpec) {
  const solid = geometryBatch(), glow = geometryBatch(), nearSolid = geometryBatch(), nearGlow = geometryBatch();
  const c = ALLEY_COLORS;
  const { room, wall, door, outdoor } = spec;
  const front = room.maxZ + wall;
  const area = outdoor!.area, top = outdoor!.buildingHeight;
  const part = (id: string) => spec.furniture.find(item => item.id === id) as VenueFurniture;

  // Asphalt, a paved strip along the shop fronts, an edge line and a manhole, all flush.
  solid.box(0, -0.06, front + 5.9, 40, 0.1, 11.8, c.asphalt);
  solid.box(0, 0.002, front + 0.4, area.maxX - area.minX, 0.004, 0.8, c.curb);
  solid.box(0, 0.004, area.maxZ - 0.3, area.maxX - area.minX, 0.004, 0.1, c.line);
  solid.cylinder(3.5, 0.005, 3.8, 0.35, 0.01, c.iron);


  // Utility pole with a crossarm, transformer, street lamp and sagging wires.
  const pole = part('pole');
  solid.cylinder(pole.x, 4.5, pole.z, 0.16, 9, c.concrete);
  solid.box(pole.x, 8.3, pole.z, 1.8, 0.12, 0.12, c.concrete);
  solid.cylinder(pole.x + 0.35, 7.4, pole.z, 0.28, 0.7, '#7d8186');
  solid.box(pole.x - 0.5, 6.2, pole.z - 0.3, 1.0, 0.06, 0.06, c.iron);
  solid.box(pole.x - 1.0, 6.15, pole.z - 0.3, 0.4, 0.1, 0.22, c.iron);
  glow.box(pole.x - 1.0, 6.09, pole.z - 0.3, 0.32, 0.02, 0.16, c.lamp);
  // Wires end on buildings that hide in the cutaway, so they hide with them.
  for (const [x, y, z] of [[room.maxX + wall, 8.9, front], [-6, 8.7, area.maxZ + 0.7], [area.minX, 8.6, front + 0.4]]) {
    beam(nearSolid, [pole.x - 0.8, 8.35, pole.z], [x, y, z], 0.015, '#1d1f22');
  }

  // Convenience store beside the shop: bright glass front and a teal sign band (text drawn in the scene).
  const store = part('store');
  solid.box(store.x, store.height / 2, store.z, store.width, store.height, store.depth, c.store);
  glow.box(store.x, 1.3, front + 0.01, store.width - 0.6, 2.2, 0.02, c.storeGlass);
  for (let i = 0; i <= 4; i++) solid.box(store.x - (store.width - 0.6) / 2 + i * (store.width - 0.6) / 4, 1.3, front + 0.03, 0.05, 2.2, 0.03, '#5d6064');
  for (const y of [0.55, 1.05, 1.55]) {
    for (let i = 0; i < 9; i++) solid.box(store.x - 1.5 + i * 0.37, y, front + 0.025, 0.22, 0.14, 0.02, ['#d9534f', '#f0ad4e', '#5bc0de', '#5cb85c'][(i + Math.round(y * 2)) % 4]);
  }
  solid.box(store.x, 2.8, front + 0.05, store.width - 0.2, 0.55, 0.08, c.storeBand);
  facadeWindows(solid, glow, front, 1, [store.x - 1, store.x + 1], [4.6, 7.5], 1);

  // Dead-end wall to the east and a parked car to the west close the alley's ends.
  const endWall = part('end-wall');
  solid.box(endWall.x, endWall.height / 2, endWall.z, endWall.width, endWall.height, endWall.depth, '#b9b4a8');
  const car = part('parked-car');
  solid.box(car.x, 0.55, car.z, car.width, 0.65, car.depth, '#5b6b7a');
  solid.box(car.x, 1.15, car.z - 0.2, car.width - 0.15, 0.55, 2.2, '#2b3640');
  for (const dz of [-1.35, 1.35]) for (const dx of [-0.85, 0.85]) solid.cylinder(car.x + dx, 0.32, car.z + dz, 0.32, 0.2, c.tyre, 0, Math.PI / 2);
  for (const dx of [-0.65, 0.65]) glow.box(car.x + dx, 0.7, car.z + car.depth / 2 + 0.01, 0.25, 0.1, 0.02, '#c9302c');

  // The shop's upper floors and front: a dark sign band, a skirt, warm windows and an awning.
  // The upper block starts just above the ceiling slab (top at ceilingY + 0.1), clear of its faces.
  const outerWidth = room.maxX - room.minX + wall * 2;
  nearSolid.box(0, (spec.ceilingY + 0.11 + top) / 2, (room.minZ + room.maxZ) / 2, outerWidth, top - spec.ceilingY - 0.11, room.maxZ - room.minZ + wall * 2, c.shopUpper);
  facadeWindows(nearSolid, nearGlow, front, 1, [-6, -2, 2, 6], [4.6, 7.5], 0);
  for (const x of [-3.6, 4.4]) nearSolid.box(x, 3.7, front + 0.25, 0.8, 0.6, 0.35, '#c7c9c6');
  nearSolid.box(0, 2.75, front + 0.03, outerWidth, 0.78, 0.06, c.band);
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  for (const [from, to] of [[room.minX - wall, doorLeft], [doorRight, room.maxX + wall]]) {
    nearSolid.box((from + to) / 2, 0.45, front + 0.015, to - from, 0.9, 0.03, c.wood);
  }
  for (const x of [room.minX + 3, room.maxX - 3.4]) {
    nearSolid.box(x, 1.65, front + 0.01, 2.1, 1.2, 0.02, '#3b2b23');
    nearGlow.box(x, 1.65, front + 0.03, 2.0, 1.1, 0.02, '#f6d39a');
  }
  // Door frame and a red stripe under the sign band, both flush: a chase camera rests
  // against this wall just outside the door, so nothing may stick out into the alley.
  for (const side of [-1, 1]) nearSolid.box(door.x + side * (door.width / 2 + 0.04), door.height / 2, front + 0.03, 0.08, door.height, 0.06, c.band);
  nearSolid.box(0, 2.33, front + 0.02, outerWidth, 0.06, 0.04, c.red);

  // Laundry to the east with its shutter down for the night.
  const laundry = part('laundry');
  nearSolid.box(laundry.x, laundry.height / 2, laundry.z, laundry.width, laundry.height, laundry.depth, c.laundry);
  nearSolid.box(laundry.x, 1.25, front + 0.015, laundry.width - 0.6, 2.5, 0.03, c.shutter);
  for (let y = 0.1; y < 2.5; y += 0.12) nearSolid.box(laundry.x, y, front + 0.035, laundry.width - 0.6, 0.02, 0.01, '#71767c');
  nearSolid.box(laundry.x, 2.8, front + 0.05, laundry.width - 0.2, 0.5, 0.08, '#2d5a8a');
  facadeWindows(nearSolid, nearGlow, front, 1, [laundry.x - 1, laundry.x + 1], [4.6, 7.5], 2);

  // Brick villas across the alley behind a low wall, with balconies and a few lit windows.
  // The fence stands on the furniture's front edge; the building face is 0.6 behind it and faces north.
  const villa = part('villa');
  const villaFront = villa.z - villa.depth / 2, villaFace = villaFront + 0.6;
  nearSolid.box(villa.x, 0.65, villaFront + 0.1, villa.width, 1.3, 0.2, c.brickDark);
  nearSolid.box(villa.x, 5.0, (villaFace + villa.z + villa.depth / 2) / 2, villa.width, 10, villa.z + villa.depth / 2 - villaFace, c.brick);
  const villaXs = Array.from({ length: 8 }, (_, i) => villa.x - villa.width / 2 + 1.75 + i * 3.5);
  facadeWindows(nearSolid, nearGlow, villaFace, -1, villaXs, [2.4, 5.2, 8.0], 1);
  for (const y of [4.3, 7.1]) nearSolid.box(villa.x, y, villaFace - 0.15, villa.width, 0.08, 0.3, c.iron);

  return { solid: solid.finish(), glow: glow.finish(), nearSolid: nearSolid.finish(), nearGlow: nearGlow.finish() };
}
