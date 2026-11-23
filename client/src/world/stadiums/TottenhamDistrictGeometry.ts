import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler,
  Matrix4, Quaternion, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TOTTENHAM_DISTRICT } from '../../../../shared/tottenhamDistrict';
import { districtCanopy, type DistrictSolid } from '../../../../shared/cityDistrict';

const colors = {
  stock: '#cdb68a', darkStock: '#b49d6e', red: '#984632', stone: '#d6cbb2', slate: '#3b434a',
  iron: '#1f2b27', green: '#23483b', navy: '#132257', paving: '#a39f97', river: '#43616b',
  marsh: '#55684c', tile: '#2c6a4d', gold: '#c9a55a', pylon: '#8b959a',
};

// Separate static batches keep the district to three material passes, plus its signs.
function batch() {
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4(), rotation = new Quaternion(), euler = new Euler();
  const position = new Vector3(), unit = new Vector3(1, 1, 1);
  function add(source: BufferGeometry, color: string, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (source !== geometry) source.dispose();
    geometry.deleteAttribute('uv');
    const rgb = new Color(color), attribute = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < attribute.length; i += 3) {
      attribute[i] = rgb.r; attribute[i + 1] = rgb.g; attribute[i + 2] = rgb.b;
    }
    geometry.setAttribute('color', new BufferAttribute(attribute, 3));
    matrix.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(rx, ry, rz)), unit);
    geometry.applyMatrix4(matrix); parts.push(geometry);
  }
  function box(x: number, y: number, z: number, width: number, height: number, depth: number,
    color: string, rx = 0, ry = 0, rz = 0) {
    add(new BoxGeometry(width, height, depth), color, x, y, z, rx, ry, rz);
  }
  function beam(start: number[], end: number[], radius: number, color: string) {
    const a = new Vector3(...start), b = new Vector3(...end), delta = b.clone().sub(a);
    const center = a.add(b).multiplyScalar(0.5);
    const geometry = new CylinderGeometry(radius, radius, delta.length(), 5);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
    add(geometry, color, center.x, center.y, center.z);
  }
  function finish() {
    const geometry = mergeGeometries(parts)!;
    parts.forEach(part => part.dispose()); geometry.computeBoundingSphere();
    return geometry;
  }
  return { add, box, beam, finish };
}

function archedWindow(width: number, height: number) {
  const shape = new Shape(), radius = width / 2;
  shape.moveTo(-radius, -height / 2); shape.lineTo(radius, -height / 2);
  shape.lineTo(radius, height / 2 - radius);
  shape.absarc(0, height / 2 - radius, radius, 0, Math.PI, false);
  shape.closePath();
  return new ShapeGeometry(shape);
}

function triangle(width: number, height: number) {
  const shape = new Shape();
  shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(0, height); shape.closePath();
  return new ShapeGeometry(shape);
}

/** Shopfront paint per building: club navy, glazed bakery tiles, market maroon and a theatre blue. */
const SHOPFRONTS: Record<string, string> = {
  'spurs-store': colors.navy, bakery: colors.tile, 'market-hall': '#5b2a26', 'arts-hall': '#2f3f52',
};

export function buildTottenhamDistrict() {
  const architecture = batch(), windows = batch(), water = batch();
  const c = colors;
  const { approach, square, buildings, barriers } = TOTTENHAM_DISTRICT;
  const cx = square.x;

  // Grey slabs with a red-brick spine down the high street; every inlay is flush with the walking surface.
  for (const area of [approach, square]) {
    architecture.box(area.x, (area === square ? 0.046 : 0.044) - 0.2, area.z, area.width, 0.4, area.depth, c.paving);
  }
  architecture.box(cx, 0.053, 44, 4.2, 0.014, 37.6, '#8d5a4a');
  for (let z = 25.6; z < 63; z += 0.6) architecture.box(cx, 0.061, z, 4.2, 0.008, 0.03, '#77493c');
  for (const side of [-1, 1]) architecture.box(cx + side * 2.2, 0.065, 44, 0.16, 0.014, 37.6, c.stone);
  architecture.box(cx, 0.06, 63, 63.6, 0.014, 3.6, c.stone);
  for (let z = 26.4; z < 61.5; z += 2.4) architecture.box(cx, 0.062, z, 63.5, 0.012, 0.03, '#8c877e');
  for (let x = -28.5; x < 34; x += 3) architecture.box(x, 0.062, 44, 0.03, 0.012, 37.6, '#8c877e');
  architecture.add(new CylinderGeometry(4.7, 4.7, 0.016, 48), c.navy, cx, 0.076, 45);
  architecture.add(new CylinderGeometry(4.45, 4.45, 0.016, 48), '#e9e6dc', cx, 0.086, 45);

  // Green-painted iron railings with a stone kerb, two rails and ball-topped posts.
  for (const rail of barriers) {
    const alongX = rail.width > rail.depth, span = alongX ? rail.width : rail.depth;
    architecture.box(rail.x, 0.16, rail.z, rail.width + (alongX ? 0 : 0.14), 0.32, rail.depth + (alongX ? 0.14 : 0), '#a29e94');
    architecture.box(rail.x, rail.height - 0.08, rail.z, rail.width, 0.07, rail.depth, c.green);
    architecture.box(rail.x, 0.5, rail.z, rail.width, 0.06, rail.depth, c.green);
    const count = Math.ceil(span / 0.4);
    for (let index = 0; index <= count; index++) {
      const offset = -span / 2 + index * span / count;
      const x = rail.x + (alongX ? offset : 0), z = rail.z + (alongX ? 0 : offset);
      architecture.box(x, rail.height / 2 + 0.1, z, 0.04, rail.height - 0.2, 0.04, c.green);
      if (index % 3 === 0) {
        architecture.box(x, rail.height / 2 + 0.1, z, 0.09, rail.height - 0.1, 0.09, c.green);
        architecture.add(new SphereGeometry(0.08, 8, 6), c.gold, x, rail.height + 0.08, z);
      }
    }
  }

  function highStreet(building: DistrictSolid) {
    const { x, z, width, depth, height, id } = building;
    const facing = x < cx ? 1 : -1, front = x + facing * width / 2;
    const market = id === 'market-hall', hall = id === 'arts-hall', bakery = id === 'bakery', store = id === 'spurs-store';
    const shop = SHOPFRONTS[id] ?? c.navy;
    const rise = 1.5, wall = height - rise;
    const brick = market || hall ? c.red : bakery ? c.darkStock : c.stock;
    const trim = market || hall ? c.stone : c.red;
    // London stock brick (red for the civic buildings), with a slate roof whose ridge runs along the street.
    architecture.box(x, wall / 2 + 0.02, z, width, wall, depth, brick);
    architecture.box(x, 0.18, z, width + 0.06, 0.36, depth + 0.06, '#77746c');
    architecture.box(x, 4.5, z, width + 0.12, 0.16, depth + 0.12, trim);
    architecture.box(x, wall - 0.12, z, width + 0.3, 0.24, depth + 0.3, c.stone);
    const run = width / 2 + 0.3, pitch = Math.atan2(rise, run);
    for (const side of [-1, 1]) {
      architecture.box(x + side * run / 2, wall + rise / 2, z, Math.hypot(run, rise), 0.16, depth + 0.4, c.slate, 0, 0, -side * pitch);
      architecture.add(triangle(run * 2, rise), brick, x, wall, z + side * depth / 2, 0, side < 0 ? Math.PI : 0);
    }
    architecture.box(x, height + 0.03, z, 0.22, 0.16, depth + 0.4, '#2a3237');
    for (const side of [-1, 1]) {
      // Chimney stacks on the party walls, each with a row of clay pots.
      const stackZ = z + side * (depth / 2 - 0.7);
      architecture.box(x, height + 0.55, stackZ, 2.2, 1.7, 0.8, brick);
      architecture.box(x, height + 1.45, stackZ, 2.35, 0.12, 0.92, c.stone);
      for (let pot = 0; pot < 3; pot++) {
        architecture.add(new CylinderGeometry(0.12, 0.16, 0.45, 8), '#b0623d', x - 0.7 + pot * 0.7, height + 1.72, stackZ);
      }
    }

    // Ground floor: painted shopfronts with display glass and a central door; arches for the market.
    const bays = Math.max(3, Math.floor(depth / 2.7));
    for (let bay = 0; bay < bays; bay++) {
      const u = z - depth / 2 + (bay + 0.5) * depth / bays, span = depth / bays;
      const door = bay === Math.floor(bays / 2);
      if (market) {
        architecture.add(archedWindow(span - 0.5, 2.9), c.stone, front + facing * 0.03, 1.55, u, 0, facing * Math.PI / 2);
        windows.add(archedWindow(span - 0.9, 2.6), door ? '#e6c27f' : '#d9b06a', front + facing * 0.06, 1.5, u, 0, facing * Math.PI / 2);
        // Produce crates stand just inside the arches.
        if (!door) for (const [offset, tone] of [[-0.45, '#a8432f'], [0.45, '#d29a3c']] as const) {
          architecture.box(front + facing * 0.2, 0.55, u + offset, 0.3, 0.32, 0.7, tone);
        }
        continue;
      }
      architecture.box(front + facing * 0.06, 1.55, u, 0.12, 2.9, span - 0.18, shop);
      if (door) windows.box(front + facing * 0.13, 1.2, u, 0.03, 2.2, Math.min(1.2, span - 0.8), '#2b2f33');
      else {
        windows.box(front + facing * 0.13, 1.75, u, 0.03, 1.9, span - 0.6, '#d2b27a');
        architecture.box(front + facing * 0.16, 1.75, u, 0.03, 1.9, 0.05, shop);
      }
      architecture.box(front + facing * 0.15, 0.4, u, 0.06, 0.55, span - 0.5, shop);
      architecture.box(front + facing * 0.12, 1.6, u - span / 2 + 0.08, 0.2, 3.0, 0.2, c.stone);
      if (bakery) {
        // Glazed tile courses on the green shopfront; trays of pink-iced Tottenham cake in the window.
        for (let level = 0.3; level < 2.9; level += 0.4) {
          architecture.box(front + facing * 0.125, level, u, 0.02, 0.025, span - 0.2, '#cfe1d4');
        }
        if (!door) for (const [level, offsets] of [[1.25, [-0.5, -0.17, 0.17, 0.5]], [1.75, [-0.34, 0, 0.34]]] as const) {
          architecture.box(front + facing * 0.26, level - 0.05, u, 0.34, 0.03, 1.2, '#d8d2c4');
          for (const offset of offsets) {
            architecture.box(front + facing * 0.26, level + 0.05, u + offset, 0.26, 0.14, 0.26, '#e8c58a');
            windows.box(front + facing * 0.26, level + 0.14, u + offset, 0.27, 0.05, 0.27, '#f08db7');
          }
        }
      }
      if (store && !door) {
        // White home shirts on display in the club store's windows.
        for (const offset of [-0.42, 0.42]) {
          architecture.box(front + facing * 0.24, 1.8, u + offset, 0.05, 0.72, 0.5, '#f3f5f7');
          architecture.box(front + facing * 0.24, 2.05, u + offset, 0.05, 0.22, 0.9, '#f3f5f7');
          architecture.box(front + facing * 0.26, 2.12, u + offset, 0.02, 0.06, 0.18, c.navy);
        }
      }
      if (hall && !door) {
        architecture.box(front + facing * 0.2, 1.75, u, 0.03, 1.4, 0.95, '#c9b37c');
      }
    }
    // Fascia board behind the sign, with a moulded cornice above it.
    architecture.box(front + facing * 0.08, 3.8, z, 0.14, 1.2, depth - 0.9, shop);
    architecture.box(front + facing * 0.14, 4.42, z, 0.22, 0.12, depth - 0.7, c.stone);

    // First floor: Victorian canted bays on the shops, tall arched windows on the civic halls.
    const upper = Math.max(2, Math.floor(depth / 3.4));
    for (let index = 0; index < upper; index++) {
      const u = z - depth / 2 + (index + 0.5) * depth / upper;
      if (market || hall) {
        architecture.add(archedWindow(1.45, 2.1), c.stone, front + facing * 0.03, 5.75, u, 0, facing * Math.PI / 2);
        windows.add(archedWindow(1.15, 1.85), '#cfa766', front + facing * 0.06, 5.72, u, 0, facing * Math.PI / 2);
        continue;
      }
      architecture.box(front + facing * 0.3, 5.65, u, 0.6, 1.7, 1.9, c.stone);
      windows.box(front + facing * 0.61, 5.7, u, 0.03, 1.3, 1.25, '#c7a56c');
      for (const side of [-1, 1]) windows.box(front + facing * 0.33, 5.7, u + side * 0.96, 0.36, 1.3, 0.03, '#b99a66');
      architecture.box(front + facing * 0.62, 5.7, u, 0.04, 1.3, 0.05, c.stone);
      architecture.box(front + facing * 0.33, 6.58, u, 0.72, 0.12, 2.04, c.slate);
      architecture.box(front + facing * 0.33, 4.76, u, 0.72, 0.1, 2.04, c.stone);
    }
    // Dormers on the street-side slope of the shops' roofs.
    if (!market && !hall) {
      const across = run * 0.45, roofY = wall + rise * (1 - across / run);
      for (let index = 0; index < upper; index++) {
        const u = z - depth / 2 + (index + 0.5) * depth / upper;
        architecture.box(x + facing * across, roofY + 0.35, u, 1.0, 1.2, 1.3, brick);
        architecture.box(x + facing * across, roofY + 1.0, u, 1.15, 0.12, 1.45, c.slate);
        windows.box(x + facing * (across + 0.51), roofY + 0.4, u, 0.03, 0.7, 0.75, '#b39b6c');
      }
    }
    for (const side of [-1, 1]) {
      // Two sash windows on each gable wall.
      for (const along of [-2, 2]) {
        const sideZ = z + side * (depth / 2 + 0.02);
        architecture.box(x + along, 5.7, sideZ, 1.15, 1.6, 0.05, c.stone);
        windows.box(x + along, 5.7, sideZ + side * 0.02, 0.95, 1.4, 0.03, '#a98f63');
      }
    }
    if (market) {
      // A clock turret astride the ridge, its face turned to the square.
      architecture.box(x, (wall + height + 2.6) / 2, z, 2.4, height + 2.6 - wall, 2.4, c.red);
      architecture.box(x, height + 2.66, z, 2.7, 0.14, 2.7, c.stone);
      windows.add(new CylinderGeometry(0.82, 0.82, 0.06, 28), '#f1e6c6', x + facing * 1.22, height + 1.3, z, 0, 0, Math.PI / 2);
      architecture.add(new TorusGeometry(0.86, 0.07, 4, 28), c.gold, x + facing * 1.24, height + 1.3, z, 0, Math.PI / 2, 0);
      architecture.box(x + facing * 1.26, height + 1.5, z, 0.03, 0.55, 0.06, '#1b1d1e');
      architecture.box(x + facing * 1.26, height + 1.3, z + 0.18, 0.03, 0.06, 0.4, '#1b1d1e');
      architecture.add(new ConeGeometry(1.95, 2.2, 4), c.slate, x, height + 3.83, z, 0, Math.PI / 4);
      architecture.add(new CylinderGeometry(0.04, 0.04, 1.1, 6), c.gold, x, height + 5.4, z);
    }
    if (hall) {
      // A stone pediment and lit oculus crown the arts hall's front.
      architecture.add(triangle(depth - 1.2, 1.8), c.stone, front + facing * 0.06, wall, z, 0, facing * Math.PI / 2);
      windows.add(new CylinderGeometry(0.42, 0.42, 0.05, 20), '#e3c27f', front + facing * 0.1, wall + 0.7, z, 0, 0, Math.PI / 2);
    }
    const canopy = districtCanopy(building, cx);
    architecture.box(canopy.x, canopy.y, canopy.z, canopy.width, canopy.height, canopy.depth, shop, 0, 0, canopy.roll);
    for (const side of [-1, 1]) {
      // Wall lanterns flank each shopfront above head height.
      const lampZ = z + side * (depth / 2 - 0.45);
      architecture.box(front + facing * 0.35, 4.05, lampZ, 0.7, 0.06, 0.06, c.iron);
      windows.box(front + facing * 0.68, 3.75, lampZ, 0.24, 0.36, 0.24, '#f0cf86');
      architecture.add(new ConeGeometry(0.22, 0.2, 4), c.iron, front + facing * 0.68, 4.03, lampZ, 0, Math.PI / 4);
    }
  }
  buildings.forEach(highStreet);

  // Green lamp posts line the towpath just beyond the waterfront rail, leaving the central view open.
  for (const x of [-27, -18, -9, 14, 23, 32]) {
    architecture.add(new CylinderGeometry(0.1, 0.15, 4, 8), c.green, x, 2, 65.45);
    architecture.add(new CylinderGeometry(0.22, 0.22, 0.25, 8), c.green, x, 0.12, 65.45);
    windows.box(x, 4.25, 65.45, 0.36, 0.48, 0.36, '#f4d892');
    architecture.add(new ConeGeometry(0.3, 0.3, 4), c.green, x, 4.64, 65.45, 0, Math.PI / 4);
  }

  // The Lee Valley: a wide reservoir reach with a towpath edge on the near bank.
  water.box(cx, -0.48, 97, 230, 0.18, 62, c.river);
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 22; column++) {
      water.box(cx - 105 + column * 10 + Math.sin(column * 1.3 + row) * 1.6, -0.38, 70 + row * 7,
        2.2 + column % 3, 0.012, 0.06, row % 2 ? '#5b7880' : '#6c878d');
    }
  }
  architecture.box(cx, -0.3, 66.1, 230, 1.0, 0.9, '#9c958a');

  // Moored narrowboats along the near bank, kept clear of the central view.
  function narrowboat(bx: number, bz: number, hull: string, cabin: string, trim: string) {
    architecture.box(bx, -0.15, bz, 15, 0.75, 2.1, hull);
    architecture.box(bx, 0.27, bz, 15.1, 0.09, 2.16, trim);
    architecture.box(bx - 0.8, 0.78, bz, 11, 0.95, 1.85, cabin);
    architecture.box(bx - 0.8, 1.29, bz, 11.2, 0.08, 1.95, '#2a2f33');
    for (let i = 0; i < 6; i++) windows.box(bx - 5.4 + i * 1.8, 0.82, bz - 0.94, 0.7, 0.36, 0.04, '#e3c286');
    architecture.box(bx - 0.8, 0.5, bz - 0.94, 11, 0.07, 0.04, trim);
    architecture.add(new CylinderGeometry(0.08, 0.08, 0.55, 8), '#1d2124', bx + 3.4, 1.58, bz);
    architecture.box(bx + 7.1, 0.24, bz, 0.9, 0.4, 1.7, cabin);
  }
  narrowboat(-25, 69.6, '#1f3a2e', '#2f5e45', '#c9a24c');
  narrowboat(30, 69.6, '#2a2440', '#7a2531', '#d9b65a');
  narrowboat(46, 72.6, '#1c2c3c', '#2c4f6e', '#e0c06a');

  // The far bank: marsh and reed beds below a line of lattice pylons.
  architecture.box(cx, -0.15, 142, 230, 1.6, 28, c.marsh);
  architecture.box(cx, 0.35, 128.6, 230, 1.4, 0.9, '#7a7f72');
  for (let i = 0; i < 46; i++) {
    const rx = cx - 112 + i * 5 + Math.sin(i * 2.3) * 1.5;
    architecture.box(rx, 1.45, 129.4 + (i % 3) * 0.5, 1.4 + (i % 4) * 0.4, 0.9 + (i % 3) * 0.3, 0.5, i % 2 ? '#8b8c5b' : '#7a7d50');
  }
  const pylons = [cx - 108, cx - 62, cx + 66, cx + 112].map(px => [px, 168] as const);
  const arms = [0.66, 0.8, 0.93];
  function pylon(px: number, pz: number, h: number) {
    const base = 3.4, top = 0.8;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      architecture.beam([px + sx * base, 0.5, pz + sz * base], [px + sx * top, h, pz + sz * top], 0.13, c.pylon);
    }
    for (let level = 0; level < 5; level++) {
      const t0 = level / 5, t1 = (level + 1) / 5, w0 = base + (top - base) * t0, w1 = base + (top - base) * t1;
      for (const sz of [-1, 1]) {
        architecture.beam([px - w0, 0.5 + t0 * h, pz + sz * w0], [px + w1, 0.5 + t1 * h, pz + sz * w1], 0.06, c.pylon);
        architecture.beam([px + w0, 0.5 + t0 * h, pz + sz * w0], [px - w1, 0.5 + t1 * h, pz + sz * w1], 0.06, c.pylon);
      }
    }
    arms.forEach((level, index) => architecture.box(px, h * level, pz, [10, 13, 8][index], 0.35, 0.5, c.pylon));
    architecture.add(new ConeGeometry(0.9, 2.4, 4), c.pylon, px, h + 1.2, pz, 0, Math.PI / 4);
  }
  pylons.forEach(([px, pz]) => pylon(px, pz, 40));
  // Cables run from pylon to pylon, high above the manor, and out of view at both ends.
  for (let i = 0; i <= pylons.length; i++) {
    const from = pylons[i - 1]?.[0] ?? cx - 170, to = pylons[i]?.[0] ?? cx + 170;
    arms.forEach((level, index) => {
      for (const side of [-1, 1]) {
        const reach = [10, 13, 8][index] / 2 - 0.3;
        architecture.beam([from + side * reach, 40 * level - 0.6, 168], [to + side * reach, 40 * level - 0.6, 168], 0.04, '#5b6266');
      }
    });
  }

  // An original Tudor manor with a bell cupola and a round brick tower, simplified and not a survey model.
  const manorZ = 150, manorFront = manorZ - 6;
  architecture.box(cx, 6.5, manorZ, 32, 13, 12, '#984c3a');
  architecture.box(cx, 0.8, manorZ, 33.2, 1.6, 12.6, '#8a7f70');
  for (const y of [4.6, 9.2]) architecture.box(cx, y, manorZ, 32.3, 0.3, 12.3, c.stone);
  for (let merlon = 0; merlon < 16; merlon++) {
    architecture.box(cx - 15.2 + merlon * 2.03, 13.45, manorFront + 0.2, 1.0, 0.9, 0.5, '#984c3a');
  }
  for (const side of [-1, 1]) {
    architecture.box(cx + side * 16, 6.6, manorFront - 0.1, 1.0, 13.2, 1.0, c.stone);
    architecture.box(cx + side * 13, 15.2, manorZ, 4.6, 4.4, 9, '#8f4636');
    architecture.add(triangle(4.6, 2.4), '#8f4636', cx + side * 13, 17.4, manorFront + 1.48);
  }
  for (let column = 0; column < 10; column++) {
    for (let level = 0; level < 3; level++) {
      if (column === 4 || column === 5) continue;
      windows.box(cx - 14 + column * 3.1, 2.8 + level * 4.1, manorFront - 0.04, 1.2, 2.0, 0.06, level === 2 ? '#c8a462' : '#d9b56d');
    }
  }
  // Central porch tower and white bell cupola with a clock facing the square.
  architecture.box(cx, 8.5, manorFront - 0.8, 5.2, 17, 3.6, '#a04f3c');
  windows.add(archedWindow(1.5, 2.6), '#e2c17c', cx, 2.6, manorFront - 2.63, 0, Math.PI);
  windows.add(new CylinderGeometry(1.25, 1.25, 0.08, 28), '#f3e8c8', cx, 13.6, manorFront - 2.64, Math.PI / 2);
  architecture.add(new TorusGeometry(1.3, 0.1, 4, 28), c.gold, cx, 13.6, manorFront - 2.66);
  architecture.add(new CylinderGeometry(1.5, 1.6, 2.6, 8), '#efece4', cx, 18.3, manorFront - 0.8);
  architecture.add(new SphereGeometry(1.55, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#47616b', cx, 19.6, manorFront - 0.8);
  architecture.add(new CylinderGeometry(0.05, 0.05, 1.6, 6), c.gold, cx, 21.9, manorFront - 0.8);
  const towerX = cx - 27;
  architecture.add(new CylinderGeometry(3.4, 3.7, 15, 18), '#954a37', towerX, 7.5, manorZ - 1);
  for (let merlon = 0; merlon < 12; merlon++) {
    const angle = merlon / 12 * Math.PI * 2;
    architecture.box(towerX + Math.cos(angle) * 3.2, 15.4, manorZ - 1 + Math.sin(angle) * 3.2, 0.9, 0.9, 0.9, '#954a37', 0, -angle);
  }
  for (const y of [4, 8, 12]) windows.box(towerX, y, manorZ - 4.68, 0.4, 1.4, 0.05, '#cfa966');
  for (const [tx, tz, scale] of [[cx - 40, 152, 1.2], [cx + 22, 154, 1], [cx + 30, 148, 1.3], [cx - 14, 158, 0.9], [cx + 62, 158, 1.1]] as const) {
    architecture.add(new CylinderGeometry(0.4 * scale, 0.5 * scale, 4 * scale, 8), '#4b3a2c', tx, 2 * scale, tz);
    architecture.add(new SphereGeometry(3.2 * scale, 10, 8), '#3d5a3c', tx, 6.2 * scale, tz);
  }

  // A brick beam-engine house beside the river, with its tall chimney.
  const engineX = cx + 48, engineZ = 150;
  architecture.box(engineX, 5, engineZ, 10, 10, 12, '#8e4a37');
  architecture.box(engineX, 10.2, engineZ, 10.6, 0.4, 12.6, c.stone);
  architecture.add(triangle(10.6, 2.6), '#8e4a37', engineX, 10.4, engineZ - 6.02);
  for (const side of [-1, 1]) {
    architecture.box(engineX + side * 2.65, 11.7, engineZ, Math.hypot(5.3, 2.6), 0.2, 12.8, c.slate, 0, 0, -side * Math.atan2(2.6, 5.3));
  }
  for (const offset of [-3, 0, 3]) {
    architecture.add(archedWindow(1.6, 4.2), c.stone, engineX + offset, 5, engineZ - 6.03, 0, Math.PI);
    windows.add(archedWindow(1.3, 3.9), '#cf9f5c', engineX + offset, 4.95, engineZ - 6.06, 0, Math.PI);
  }
  const chimneyX = engineX + 7.5;
  architecture.box(chimneyX, 13, engineZ + 2, 2.2, 26, 2.2, '#86432f');
  architecture.box(chimneyX, 26.3, engineZ + 2, 2.7, 0.6, 2.7, c.stone);
  architecture.box(chimneyX, 1, engineZ + 2, 3.2, 2, 3.2, '#7a3c2c');

  // A distant cluster of City towers on the right of the skyline.
  for (const [x, z, w, h] of [[cx + 92, 196, 12, 44], [cx + 106, 206, 10, 58], [cx + 122, 194, 13, 36], [cx - 112, 200, 12, 32]] as const) {
    architecture.box(x, h / 2, z, w, h, w, '#7c8d97');
    for (let y = 2; y < h - 1; y += 2.4) windows.box(x, y, z - w / 2 - 0.03, w - 0.8, 0.35, 0.05, '#a7bcc6');
  }
  architecture.add(new ConeGeometry(9, 84, 4), '#8ea4b1', cx + 138, 42, 214, 0, Math.PI / 4);
  return { architecture: architecture.finish(), windows: windows.finish(), water: water.finish() };
}
