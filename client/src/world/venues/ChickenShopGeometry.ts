import { BoxGeometry, TorusGeometry } from 'three';
import type { IndoorSpec } from '../../../../shared/venues';
import { TABLE_HEIGHT } from '../../../../shared/venues';
import { geometryBatch } from './batch';

export const CHICKEN_SHOP_COLORS = {
  tileA: '#cdb89a', tileB: '#bda585', wood: '#6e4a32', woodDark: '#4a3122', cream: '#e7dcc6',
  steel: '#c5cbce', steelDark: '#8f979c', tileWhite: '#e8ebe7', grout: '#b9bdb9', red: '#b3261e',
  oil: '#5a3a14', box: '#e2c38c', night: '#1b2c47', glass: '#d6ecf6', dark: '#24282e',
};

/**
 * Static decor for the chicken shop: tiled floor, wainscot, the counter's
 * fryer line, a drinks fridge, a stand air conditioner, wall fans and night
 * windows. Collision comes from the shared layout; these meshes only draw it.
 * `glow` holds unlit parts (screens, fridge light, windows) for a basic material.
 * `cut*` parts sit on the south and east walls and hide with them in the cutaway overview.
 */
export function buildChickenShopDecor(spec: IndoorSpec) {
  const solid = geometryBatch(), glow = geometryBatch(), cutSolid = geometryBatch(), cutGlow = geometryBatch();
  const c = CHICKEN_SHOP_COLORS;
  const { room, door } = spec;

  // Two-tone 1 m terrazzo-like tiles, laid just above the shell floor to avoid flicker.
  for (let x = room.minX; x < room.maxX; x++) {
    for (let z = room.minZ; z < room.maxZ; z++) {
      solid.box(x + 0.5, 0.004, z + 0.5, 0.985, 0.008, 0.985, (x + z) % 2 ? c.tileA : c.tileB);
    }
  }

  // Wood wainscot to 1 m with a darker rail; the south run leaves the door clear.
  const wainscot = (x: number, z: number, width: number, depth: number, target = solid) => {
    target.box(x, 0.5, z, width, 1.0, depth, c.wood);
    target.box(x, 1.02, z, width + (depth < width ? 0 : 0.04), 0.05, depth + (depth < width ? 0.04 : 0), c.woodDark);
  };
  wainscot(room.minX + 0.015, (room.minZ + room.maxZ) / 2, 0.03, room.maxZ - room.minZ);
  wainscot((room.minX + room.maxX) / 2, room.minZ + 0.015, room.maxX - room.minX, 0.03);
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  wainscot((room.minX + doorLeft) / 2, room.maxZ - 0.015, doorLeft - room.minX, 0.03, cutSolid);
  wainscot((doorRight + room.maxX) / 2, room.maxZ - 0.015, room.maxX - doorRight, 0.03, cutSolid);
  wainscot(room.maxX - 0.015, -1.45, 0.03, 2.9, cutSolid);
  for (let z = room.minZ + 0.6; z < room.maxZ; z += 0.6) solid.box(room.minX + 0.035, 0.5, z, 0.012, 0.94, 0.03, c.woodDark);
  for (let x = room.minX + 0.6; x < room.maxX; x += 0.6) solid.box(x, 0.5, room.minZ + 0.035, 0.03, 0.94, 0.012, c.woodDark);

  // A dark feature wall and speakers frame the main screen.
  // Sits just in front of the wainscot so the two faces never share a plane.
  solid.box(spec.screen.x, 1.5, room.minZ + 0.045, spec.screen.width + 1.3, 2.9, 0.02, c.dark);
  for (const side of [-1, 1]) {
    solid.box(spec.screen.x + side * (spec.screen.width / 2 + 0.45), 2.45, room.minZ + 0.14, 0.3, 0.45, 0.22, '#15181c');
  }

  // Counter: wood front with a red stripe and steel top, an aisle for the owner, then the fryer line.
  const counter = spec.furniture.find(item => item.id === 'counter')!;
  const front = counter.x - counter.width / 2, back = counter.x + counter.width / 2;
  const zMin = counter.z - counter.depth / 2, zMax = counter.z + counter.depth / 2;
  solid.box(front + 0.25, 0.5, counter.z, 0.5, 1.0, counter.depth, c.wood);
  solid.box(front - 0.005, 0.82, counter.z, 0.02, 0.12, counter.depth, c.red);
  solid.box(front + 0.27, 1.03, counter.z, 0.62, 0.05, counter.depth + 0.06, c.steel);
  solid.box(front + 0.3, 1.16, zMin + 1.6, 0.32, 0.2, 0.36, '#2a2e33');
  glow.box(front + 0.13, 1.2, zMin + 1.6, 0.01, 0.13, 0.26, '#7fd1ff');
  solid.box(back - 0.4, 0.45, counter.z, 0.8, 0.9, counter.depth - 0.4, c.steel);
  for (const z of [zMin + 1.3, zMin + 2.1]) {
    solid.box(back - 0.4, 0.905, z, 0.55, 0.02, 0.62, c.oil);
    solid.box(back - 0.4, 0.97, z, 0.42, 0.12, 0.5, c.steelDark);
    solid.box(back - 0.72, 1.0, z, 0.24, 0.03, 0.04, '#222');
  }
  for (let i = 0; i < 4; i++) solid.box(back - 0.45, 0.96 + i * 0.09, zMax - 1.0, 0.35, 0.08, 0.35, c.box);
  solid.box(back - 0.45, 2.35, zMin + 1.7, 0.9, 0.5, 2.2, c.steel);
  solid.box(back - 0.2, 2.8, zMin + 1.7, 0.4, 0.4, 0.5, c.steelDark);
  // White tiled backsplash behind the kitchen line.
  cutSolid.box(room.maxX - 0.01, 1.55, counter.z, 0.02, 1.0, counter.depth, c.tileWhite);
  for (let y = 1.1; y < 2.05; y += 0.25) cutSolid.box(room.maxX - 0.021, y, counter.z, 0.004, 0.012, counter.depth, c.grout);
  for (let z = zMin; z <= zMax; z += 0.5) cutSolid.box(room.maxX - 0.021, 1.55, z, 0.004, 1.0, 0.012, c.grout);

  // Open-front drinks fridge: soft interior light with rows of bottles (soft drinks only).
  const fridge = spec.furniture.find(item => item.id === 'fridge')!;
  const fx = fridge.x, fz = fridge.z, fw = fridge.width, fd = fridge.depth, fh = fridge.height;
  const open = fz + fd / 2;
  for (const side of [-1, 1]) solid.box(fx + side * (fw / 2 - 0.03), fh / 2, fz, 0.06, fh, fd, '#e9ecee');
  solid.box(fx, fh - 0.08, fz, fw, 0.16, fd, c.red);
  solid.box(fx, 0.08, fz, fw, 0.16, fd, '#e9ecee');
  glow.box(fx, fh / 2, fz - fd / 2 + 0.04, fw - 0.12, fh - 0.3, 0.02, c.glass);
  const bottles = ['#9b1c1c', '#2f8a3c', '#e08a1e', '#c6d9e8'];
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = 0.3 + shelf * 0.42;
    solid.box(fx, y - 0.02, fz, fw - 0.12, 0.02, fd - 0.1, '#b8c0c4');
    for (let i = 0; i < 6; i++) {
      solid.cylinder(fx - fw / 2 + 0.17 + i * 0.155, y + 0.12, open - 0.22, 0.045, 0.24, bottles[(i + shelf) % bottles.length]);
    }
  }
  solid.box(fx, 1.0, open + 0.01, fw, 0.04, 0.02, '#9aa3a8');

  // Stand air conditioner in the south-east corner, facing the hall.
  const aircon = spec.furniture.find(item => item.id === 'aircon')!;
  solid.box(aircon.x, aircon.height / 2, aircon.z, aircon.width, aircon.height, aircon.depth, '#f2f2ef');
  for (let i = 0; i < 6; i++) solid.box(aircon.x - aircon.width / 2 - 0.004, 1.35 + i * 0.06, aircon.z, 0.01, 0.02, aircon.depth - 0.1, '#9ea4a8');
  glow.box(aircon.x - aircon.width / 2 - 0.006, 1.05, aircon.z, 0.01, 0.06, 0.16, '#79d6ff');

  // Wall fans high on the north wall.
  for (const x of [room.minX + 0.9, room.maxX - 2.2]) {
    solid.box(x, 2.55, room.minZ + 0.06, 0.12, 0.2, 0.12, '#d8dbdb');
    solid.cylinder(x, 2.55, room.minZ + 0.24, 0.07, 0.2, '#d8dbdb', Math.PI / 2);
    solid.add(new TorusGeometry(0.26, 0.012, 4, 24), '#c9cccc', x, 2.55, room.minZ + 0.36);
    for (let blade = 0; blade < 3; blade++) {
      solid.add(new BoxGeometry(0.06, 0.42, 0.01), '#9fb4c4', x, 2.55, room.minZ + 0.36, 0, 0, blade * Math.PI / 3);
    }
  }

  // Night windows in the south wall, with a frame and a dark blue sky beyond.
  for (const x of [room.minX + 3, room.maxX - 3.4]) {
    cutGlow.box(x, 1.65, room.maxZ - 0.012, 2.0, 1.1, 0.01, c.night);
    cutSolid.box(x, 1.65, room.maxZ - 0.02, 2.1, 0.06, 0.03, c.woodDark);
    for (const y of [1.08, 2.22]) cutSolid.box(x, y, room.maxZ - 0.02, 2.1, 0.06, 0.04, c.woodDark);
    for (const dx of [-1.02, 0, 1.02]) cutSolid.box(x + dx, 1.65, room.maxZ - 0.02, 0.06, 1.2, 0.03, c.woodDark);
  }

  // Every table gets a napkin holder and a cup of pickled radish.
  for (const table of spec.tables) {
    solid.box(table.x - 0.15, TABLE_HEIGHT + 0.05, table.z, 0.14, 0.1, 0.07, c.steel);
    solid.cylinder(table.x + 0.18, TABLE_HEIGHT + 0.035, table.z, 0.06, 0.07, '#f4f1e8');
  }
  return { solid: solid.finish(), glow: glow.finish(), cutSolid: cutSolid.finish(), cutGlow: cutGlow.finish() };
}
