import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Euler,
  Matrix4, Quaternion, Shape, ShapeGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LONDON_DISTRICT } from '../../../../shared/londonDistrict';
import { districtCanopy, type DistrictSolid } from '../../../../shared/cityDistrict';

const colors = {
  brick: '#a27a56', darkBrick: '#8a6447', stucco: '#ebe4d4', sash: '#f2eee3', iron: '#1f2427',
  slate: '#3c444b', stone: '#c6bda9', paving: '#aaa497', granite: '#8b8d8a', river: '#4a6672',
  red: '#b0141d', gold: '#c9a55a', sandstone: '#c7b28a',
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
    const geometry = new CylinderGeometry(radius, radius, delta.length(), 6);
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

/** Shopfront colours per bay; the passage reads as several small independent shops. */
const SHOPFRONTS: Record<string, readonly string[]> = {
  'arsenal-store': ['#a3121b'],
  'vintage-passage': ['#2f5a46', '#283b56', '#6c2330', '#a5782c'],
  'tea-room': ['#6f8f86'],
  theatre: ['#5d1e2a'],
};

export function buildLondonDistrict() {
  const architecture = batch(), windows = batch(), water = batch();
  const c = colors;
  const { approach, square, buildings, barriers } = LONDON_DISTRICT;
  const cx = square.x;

  // York-stone slabs with a granite spine; all inlays are flush with the walking surface.
  for (const area of [approach, square]) {
    architecture.box(area.x, (area === square ? 0.046 : 0.044) - 0.2, area.z,
      area.width, 0.4, area.depth, c.paving);
  }
  architecture.box(cx, 0.053, 44, 4.6, 0.014, 37.6, '#8f9190');
  architecture.box(cx, 0.06, 63, 63.6, 0.014, 3.6, c.stone);
  for (let z = 26.4; z < 64.5; z += 2.2) architecture.box(cx, 0.062, z, 63.5, 0.012, 0.03, '#8f8a7f');
  for (let row = 0; row < 17; row++) {
    for (let x = -28; x < 34; x += 3) {
      architecture.box(x + (row % 2) * 1.5, 0.064, 27.5 + row * 2.2, 0.03, 0.012, 2.2, '#8f8a7f');
    }
  }
  for (const side of [-1, 1]) {
    if (!LONDON_DISTRICT.enclosedApproach) architecture.box(approach.x + side * 2.05, 0.06, 20, 0.15, 0.02, 13.8, c.granite);
    architecture.box(cx + side * 2.35, 0.065, 44, 0.12, 0.014, 37.6, '#d7d1c1');
  }
  architecture.add(new CylinderGeometry(4.7, 4.7, 0.016, 48), c.iron, cx, 0.076, 45);
  architecture.add(new CylinderGeometry(4.45, 4.45, 0.016, 48), c.stone, cx, 0.086, 45);

  // Black London railings: stone kerb, two rails and spear-topped posts.
  for (const rail of barriers) {
    const alongX = rail.width > rail.depth, span = alongX ? rail.width : rail.depth;
    architecture.box(rail.x, 0.16, rail.z, rail.width + (alongX ? 0 : 0.14), 0.32, rail.depth + (alongX ? 0.14 : 0), '#a29e94');
    architecture.box(rail.x, rail.height - 0.08, rail.z, rail.width, 0.07, rail.depth, c.iron);
    architecture.box(rail.x, 0.48, rail.z, rail.width, 0.06, rail.depth, c.iron);
    const count = Math.ceil(span / 0.36);
    for (let index = 0; index <= count; index++) {
      const offset = -span / 2 + index * span / count;
      const x = rail.x + (alongX ? offset : 0), z = rail.z + (alongX ? 0 : offset);
      architecture.box(x, rail.height / 2 + 0.1, z, 0.035, rail.height - 0.2, 0.035, c.iron);
      if (index % 2 === 0) architecture.add(new ConeGeometry(0.045, 0.16, 4), c.iron, x, rail.height + 0.06, z);
    }
  }

  function sash(front: number, facing: number, y: number, u: number, width: number, height: number, sideZ?: number) {
    // u runs along the facade; sideZ places the window on a gable wall instead.
    const onSide = sideZ !== undefined;
    const at = (depth: number) => onSide ? [u, y, sideZ! + facing * depth] : [front + facing * depth, y, u];
    const size = (w: number, h: number, d: number) => onSide ? [w, h, d] : [d, h, w];
    const frame = at(0.04), glass = at(0.07), bars = at(0.1);
    architecture.box(frame[0], frame[1], frame[2], ...size(width + 0.22, height + 0.22, 0.08) as [number, number, number], c.sash);
    windows.box(glass[0], glass[1], glass[2], ...size(width, height, 0.03) as [number, number, number], '#6f7f86');
    for (const offset of [-width / 6, width / 6]) {
      const p = onSide ? [bars[0] + offset, bars[1], bars[2]] : [bars[0], bars[1], bars[2] + offset];
      architecture.box(p[0], p[1], p[2], ...size(0.04, height, 0.03) as [number, number, number], c.sash);
    }
    for (const offset of [-height / 6, 0, height / 6]) {
      architecture.box(bars[0], bars[1] + offset, bars[2], ...size(width, offset === 0 ? 0.07 : 0.035, 0.03) as [number, number, number], c.sash);
    }
    const sill = at(0.12);
    architecture.box(sill[0], y - height / 2 - 0.12, sill[2], ...size(width + 0.36, 0.1, 0.22) as [number, number, number], c.stone);
  }

  function terrace(building: DistrictSolid) {
    const { x, z, width, depth, height, id } = building;
    const facing = x < cx ? 1 : -1, front = x + facing * width / 2;
    const theatre = id === 'theatre';
    const brick = theatre ? '#8e3b2e' : id === 'tea-room' ? c.darkBrick : c.brick;
    const shopTop = 3.1;
    // Stucco ground floor, brick upper storeys, cornice and parapet.
    architecture.box(x, shopTop / 2 + 0.02, z, width, shopTop, depth, c.stucco);
    architecture.box(x, (height - shopTop) / 2 + shopTop, z, width - 0.04, height - shopTop, depth - 0.04, brick);
    architecture.box(x, 0.18, z, width + 0.06, 0.36, depth + 0.06, '#77746c');
    architecture.box(x, 4.48, z, width + 0.3, 0.16, depth + 0.3, c.stucco);
    architecture.box(x, height - 0.85, z, width + 0.34, 0.22, depth + 0.34, c.stucco);
    architecture.box(x, height - 0.05, z, width + 0.12, 0.12, depth + 0.12, c.stone);
    architecture.box(x - facing * 0.4, height + 0.32, z, width - 1.8, 0.64, depth - 1.1, c.slate);
    // Chimney stacks sit on the party walls, each with a row of clay pots.
    for (const side of [-1, 1]) {
      const stackZ = z + side * (depth / 2 - 0.6);
      architecture.box(x - facing * 1.2, height + 0.75, stackZ, 2.4, 1.5, 0.9, brick);
      architecture.box(x - facing * 1.2, height + 1.55, stackZ, 2.55, 0.12, 1.02, c.stone);
      for (let pot = 0; pot < 3; pot++) {
        architecture.add(new CylinderGeometry(0.13, 0.17, 0.5, 8), '#b0623d', x - facing * (1.95 - pot * 0.75), height + 1.86, stackZ);
      }
    }

    const shops = SHOPFRONTS[id] ?? ['#33433f'];
    const bays = Math.max(3, Math.floor(depth / 2.7));
    for (let bay = 0; bay < bays; bay++) {
      const u = z - depth / 2 + (bay + 0.5) * depth / bays, span = depth / bays;
      const shop = shops[Math.floor(bay / bays * shops.length)];
      // Painted timber shopfront with a stall riser, display glass and a door in the middle bay.
      architecture.box(front + facing * 0.06, 1.55, u, 0.12, 2.9, span - 0.18, shop);
      const door = bay === Math.floor(bays / 2);
      if (door) windows.box(front + facing * 0.13, 1.2, u, 0.03, 2.2, Math.min(1.2, span - 0.8), '#2b2f33');
      else {
        windows.box(front + facing * 0.13, 1.75, u, 0.03, 1.9, span - 0.6, theatre ? '#d9b36a' : '#c9b083');
        architecture.box(front + facing * 0.16, 1.75, u, 0.03, 1.9, 0.05, shop);
        architecture.box(front + facing * 0.16, 2.25, u, 0.03, 0.05, span - 0.6, shop);
      }
      architecture.box(front + facing * 0.15, 0.4, u, 0.06, 0.55, span - 0.5, shop);
      architecture.box(front + facing * 0.12, 1.6, u - span / 2 + 0.08, 0.2, 3.0, 0.2, c.stucco);
      if (id === 'vintage-passage' && !door) {
        // Shallow window displays: lamps, a chair and stacked cases. No interiors.
        windows.add(new ConeGeometry(0.22, 0.3, 10), '#e8c070', front + facing * 0.24, 2.0, u - 0.4);
        architecture.box(front + facing * 0.24, 1.2, u + 0.3, 0.3, 0.5, 0.4, '#5d4330');
        architecture.box(front + facing * 0.24, 1.55, u + 0.3, 0.32, 0.18, 0.5, '#7e6a4e');
      }
      if (id === 'tea-room' && !door) {
        // Tiered cake stands read as an afternoon-tea window display.
        for (const [level, radius] of [[1.3, 0.24], [1.6, 0.18], [1.9, 0.12]] as const) {
          windows.add(new CylinderGeometry(radius, radius, 0.03, 14), '#f3ece0', front + facing * 0.26, level, u);
        }
        architecture.box(front + facing * 0.26, 1.6, u, 0.03, 0.66, 0.03, c.gold);
      }

      // Upper storeys: Georgian six-over-six sashes, with iron balconettes on the first floor.
      if (theatre) {
        const y = 6.05;
        architecture.add(archedWindow(1.7, 2.6), c.stone, front + facing * 0.05, y, u, 0, facing * Math.PI / 2);
        windows.add(archedWindow(1.4, 2.3), '#d5ad62', front + facing * 0.08, y - 0.05, u, 0, facing * Math.PI / 2);
      } else {
        sash(front, facing, 5.6, u, 1.15, 1.95);
        architecture.box(front + facing * 0.28, 4.75, u, 0.04, 0.6, 1.45, c.iron);
        architecture.box(front + facing * 0.28, 5.04, u, 0.08, 0.05, 1.5, c.iron);
        if (height > 8.5) sash(front, facing, 7.6, u, 1.05, 1.45);
      }
    }
    for (const side of [-1, 1]) {
      const sideZ = z + side * depth / 2;
      for (let column = 0; column < 3; column++) {
        const windowX = x - 3 + column * 3;
        sash(front, side, 5.6, windowX, 1.05, 1.8, sideZ);
        if (height > 8.5) sash(front, side, 7.6, windowX, 0.95, 1.35, sideZ);
      }
    }
    const canopy = districtCanopy(building, cx);
    architecture.box(canopy.x, canopy.y, canopy.z, canopy.width, canopy.height, canopy.depth,
      shops[0], 0, 0, canopy.roll);
    if (theatre) {
      // A row of marquee bulbs along the canopy edge and a vertical blade sign bracket.
      for (let bulb = 0; bulb < 22; bulb++) {
        windows.box(canopy.x + facing * 0.62, canopy.y - 0.12, canopy.z - canopy.depth / 2 + 0.2 + bulb * (canopy.depth - 0.4) / 21,
          0.12, 0.12, 0.12, '#ffe3a1');
      }
      architecture.box(front + facing * 1.0, 8.12, z - depth / 2 + 0.9, 1.8, 0.1, 0.1, c.iron);
    }
    for (const side of [-1, 1]) {
      // Lamp brackets with hanging baskets flank each shopfront.
      const lampZ = z + side * (depth / 2 - 0.45);
      architecture.box(front + facing * 0.35, 4.05, lampZ, 0.7, 0.06, 0.06, c.iron);
      windows.box(front + facing * 0.68, 3.75, lampZ, 0.22, 0.34, 0.22, '#f0cf86');
      architecture.add(new CylinderGeometry(0.3, 0.2, 0.32, 10), '#3d6b3a', front + facing * 0.35, 3.45, lampZ);
    }
  }
  buildings.forEach(terrace);

  // Victorian lamps line the embankment just beyond the waterfront rail,
  // leaving the central view from the promenade to the river open.
  for (const x of [-27, -18, -9, 14, 23, 32]) {
    architecture.add(new CylinderGeometry(0.11, 0.16, 4.2, 8), c.iron, x, 2.1, 65.45);
    architecture.add(new CylinderGeometry(0.22, 0.22, 0.25, 8), c.iron, x, 0.12, 65.45);
    windows.box(x, 4.45, 65.45, 0.36, 0.5, 0.36, '#f4d892');
    architecture.add(new ConeGeometry(0.3, 0.3, 4), c.iron, x, 4.85, 65.45, 0, Math.PI / 4);
  }

  // The Thames: a broad river with an embankment wall on each bank.
  water.box(cx, -0.48, 96, 230, 0.18, 60, c.river);
  for (let row = 0; row < 8; row++) {
    for (let column = 0; column < 22; column++) {
      water.box(cx - 105 + column * 10 + Math.sin(column * 1.7 + row) * 1.4, -0.38, 69 + row * 7,
        2.4 + column % 3, 0.012, 0.06, row % 2 ? '#5f7b85' : '#6f8a90');
    }
  }
  architecture.box(cx, -0.3, 66.1, 230, 1.0, 0.9, c.granite);
  architecture.box(cx, -0.15, 140, 230, 1.6, 26, '#7f817b');
  architecture.box(cx, 0.35, 126.6, 230, 1.4, 0.9, c.granite);
  architecture.box(cx, 0.68, 131, 230, 0.06, 7, '#4d5052');
  // A red double-decker crossing in front of the far bank's buildings.
  const busX = -8, busZ = 131.6;
  architecture.box(busX, 2.55, busZ, 10.6, 3.9, 2.5, '#c3161c');
  architecture.box(busX, 4.52, busZ, 10.4, 0.1, 2.4, '#e9e4dc');
  for (const level of [1.95, 3.7]) {
    windows.box(busX, level, busZ - 1.27, 9.6, 0.85, 0.04, '#303a42');
  }
  for (const wheelX of [busX - 3.6, busX + 3.4]) {
    architecture.add(new CylinderGeometry(0.55, 0.55, 2.6, 12), '#1c1d1f', wheelX, 1.25, busZ, Math.PI / 2);
  }
  // A small white river boat on the near half of the river.
  architecture.box(16, -0.1, 84, 12, 0.9, 3.2, '#e7e4dc');
  architecture.box(15.2, 0.75, 84, 8.2, 1.0, 2.7, '#f4f2ec');
  architecture.box(15.2, 1.32, 84, 8.6, 0.12, 2.9, '#28343c');
  for (let i = 0; i < 6; i++) windows.box(11.9 + i * 1.32, 0.8, 82.63, 0.8, 0.5, 0.04, '#6f8790');

  // An original Gothic riverside palace and clock tower, simplified and not a survey model.
  const palaceZ = 146, palaceFront = palaceZ - 6;
  for (let i = 0; i < 8; i++) {
    const x = cx - 12 + i * 9, h = 15 + (i % 3 === 1 ? 4 : 0);
    architecture.box(x, h / 2, palaceZ, 9.2, h, 12, c.sandstone);
    architecture.box(x, h + 0.9, palaceZ, 8.6, 1.8, 11.4, '#5a6368', 0, 0, 0);
    for (let col = 0; col < 4; col++) {
      for (let level = 0; level < 3; level++) {
        windows.box(x - 3.2 + col * 2.15, 3 + level * 4.2, palaceFront - 0.03, 0.9, 2.6, 0.06, '#7d8580');
      }
    }
    for (const side of [-1, 1]) {
      architecture.box(x + side * 4.5, h / 2 + 1, palaceFront - 0.2, 0.55, h + 2, 0.55, '#d4c19a');
      architecture.add(new ConeGeometry(0.5, 2.4, 4), '#d4c19a', x + side * 4.5, h + 3.2, palaceFront - 0.2, 0, Math.PI / 4);
    }
  }
  const towerX = cx + 63, towerZ = palaceZ - 2;
  architecture.box(towerX, 22, towerZ, 8, 44, 8, c.sandstone);
  for (const side of [-1, 1]) for (const along of [-1, 1]) {
    architecture.box(towerX + side * 3.9, 23, towerZ + along * 3.9, 0.8, 46, 0.8, '#d6c49f');
  }
  for (let level = 4; level < 42; level += 3.2) {
    windows.box(towerX, level, towerZ - 4.03, 1.1, 2.1, 0.06, '#7f877f');
  }
  architecture.box(towerX, 50, towerZ, 9.6, 12, 9.6, '#cdb98f');
  for (const [dx, dz] of [[0, -4.83], [0, 4.83], [-4.83, 0], [4.83, 0]] as const) {
    // Clock discs face outward on all four sides of the belfry stage.
    const alongX = dx !== 0;
    windows.add(new CylinderGeometry(3.2, 3.2, 0.08, 36), '#f2e4b8', towerX + dx, 50, towerZ + dz,
      alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
    architecture.add(new TorusGeometry(3.25, 0.18, 4, 36), c.gold, towerX + dx, 50, towerZ + dz, 0, alongX ? Math.PI / 2 : 0);
  }
  architecture.box(towerX, 58.5, towerZ, 8.4, 5, 8.4, '#c2ae84');
  for (const side of [-1, 1]) windows.box(towerX + side * 4.23, 58.5, towerZ, 0.06, 3.4, 1.4, '#3f4a4f');
  windows.box(towerX, 58.5, towerZ - 4.23, 1.4, 3.4, 0.06, '#3f4a4f');
  architecture.add(new ConeGeometry(6.4, 13, 4), '#4d5a5f', towerX, 67.5, towerZ, 0, Math.PI / 4);
  architecture.add(new ConeGeometry(1.4, 9, 4), c.gold, towerX, 77.5, towerZ, 0, Math.PI / 4);
  for (const side of [-1, 1]) for (const along of [-1, 1]) {
    architecture.add(new ConeGeometry(0.6, 4.2, 4), '#d6c49f', towerX + side * 4.2, 63, towerZ + along * 4.2, 0, Math.PI / 4);
  }

  // An observation wheel on the far bank, with spokes, capsules and an A-frame support.
  const hub = [cx - 55, 40, 134];
  architecture.add(new TorusGeometry(34, 0.55, 6, 72), '#e9eef0', hub[0], hub[1], hub[2]);
  architecture.add(new TorusGeometry(32.6, 0.3, 4, 72), '#d1dade', hub[0], hub[1], hub[2]);
  architecture.add(new CylinderGeometry(1.6, 1.6, 2.4, 16), '#c9d3d7', hub[0], hub[1], hub[2], Math.PI / 2);
  for (let spoke = 0; spoke < 32; spoke++) {
    const angle = spoke / 32 * Math.PI * 2;
    const rim = [hub[0] + Math.cos(angle) * 33.3, hub[1] + Math.sin(angle) * 33.3, hub[2]];
    architecture.beam(hub, rim, 0.06, '#dfe6e8');
    windows.add(new CylinderGeometry(0.95, 0.95, 2.6, 10), '#a9c6d3', rim[0] + Math.cos(angle) * 1.25,
      rim[1] + Math.sin(angle) * 1.25, hub[2] - 1.1, Math.PI / 2);
  }
  for (const side of [-1, 1]) {
    architecture.beam([hub[0] + side * 0.8, hub[1], hub[2] + 1.3], [hub[0] + side * 7, 0, hub[2] + 16], 0.6, '#e1e7e9');
  }

  // Distant City towers fill the skyline on the right without competing with the clock tower.
  for (const [x, z, w, h] of [[cx + 84, 172, 12, 46], [cx + 98, 184, 10, 62], [cx + 116, 170, 14, 38], [cx - 104, 176, 12, 34]] as const) {
    architecture.box(x, h / 2, z, w, h, w, '#7c8d97');
    for (let y = 2; y < h - 1; y += 2.4) windows.box(x, y, z - w / 2 - 0.03, w - 0.8, 0.35, 0.05, '#a7bcc6');
  }
  architecture.add(new CylinderGeometry(5.5, 8, 52, 18), '#6f8794', cx + 92, 26, 160);
  architecture.add(new ConeGeometry(5.5, 9, 18), '#6f8794', cx + 92, 56.5, 160);
  architecture.add(new ConeGeometry(11, 96, 4), '#8ea4b1', cx + 132, 48, 196, 0, Math.PI / 4);
  return { architecture: architecture.finish(), windows: windows.finish(), water: water.finish() };
}
