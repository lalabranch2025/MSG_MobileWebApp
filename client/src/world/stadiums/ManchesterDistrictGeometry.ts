import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler,
  ExtrudeGeometry, Matrix4, Quaternion, Shape, ShapeGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MANCHESTER_DISTRICT } from '../../../../shared/manchesterDistrict';
import { districtCanopy, type DistrictSolid } from '../../../../shared/cityDistrict';

const colors = {
  brick: '#9a5039', soot: '#34403f', iron: '#293b3e', brass: '#c6a45e',
  stone: '#a59e87', paving: '#777f7b', red: '#b62c32', canal: '#354f50',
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

export function buildManchesterDistrict() {
  const architecture = batch(), windows = batch(), canal = batch();
  const c = colors;
  const { approach, square, buildings, barriers } = MANCHESTER_DISTRICT;
  const cx = square.x;

  // Overlapping entrance slabs meet at ground level without depth-buffer flicker.
  for (const area of [approach, square]) {
    architecture.box(area.x, (area === square ? 0.046 : 0.044) - 0.2, area.z,
      area.width, 0.4, area.depth, c.paving);
  }
  architecture.box(cx, 0.053, 43.5, 8.6, 0.014, 36.8, '#8e9287');
  architecture.box(cx, 0.06, 62.9, 63.6, 0.014, 3.8, '#a39d86');
  architecture.box(cx, 0.057, 48.3, 62.6, 0.014, 3.7, '#8b8f82');
  // Old goods-yard track lines are flush inlays, never an obstacle to movement.
  for (const offset of [-1.9, 1.9]) {
    architecture.box(cx + offset, 0.071, 40.2, 0.12, 0.015, 27.8, c.iron);
    architecture.box(cx + offset + 0.15, 0.07, 40.2, 0.045, 0.014, 27.8, '#c2b997');
  }
  for (let z = 26.5; z < 64; z += 1.8) {
    architecture.box(cx, 0.062, z, 63.5, 0.012, 0.028, '#626e6b');
  }
  for (let row = 0; row < 10; row++) {
    for (let x = -27; x < 33; x += 3.6) {
      architecture.box(x + (row % 2) * 1.8, 0.064, 27 + row * 3.6,
        0.025, 0.012, 3.6, '#687370');
    }
  }
  for (const side of [-1, 1]) {
    if (!MANCHESTER_DISTRICT.enclosedApproach) architecture.box(approach.x + side * 2.05, 0.06, 20, 0.15, 0.02, 13.8, c.brass);
  }
  architecture.add(new CylinderGeometry(4.6, 4.6, 0.016, 48), '#2b3c3c', cx, 0.076, 48.3);
  architecture.add(new CylinderGeometry(4.38, 4.38, 0.016, 48), '#b59857', cx, 0.086, 48.3);
  architecture.add(new CylinderGeometry(4.21, 4.21, 0.016, 48), '#2b3c3c', cx, 0.096, 48.3);

  for (const rail of barriers) {
    const alongX = rail.width > rail.depth, span = alongX ? rail.width : rail.depth;
    architecture.box(rail.x, 0.15, rail.z, rail.width, 0.3, rail.depth, '#6d746a');
    architecture.box(rail.x, rail.height - 0.06, rail.z, rail.width, 0.12, rail.depth, c.iron);
    architecture.box(rail.x, 0.58, rail.z, rail.width, 0.07, rail.depth, c.iron);
    const count = Math.ceil(span / 1.45);
    for (let index = 0; index <= count; index++) {
      const offset = -span / 2 + index * span / count;
      architecture.box(rail.x + (alongX ? offset : 0), rail.height / 2,
        rail.z + (alongX ? 0 : offset), 0.14, rail.height, 0.14, c.iron);
    }
  }

  function mill(building: DistrictSolid, index: number) {
    const { x, z, width, depth, height } = building;
    const facing = x < cx ? 1 : -1, front = x + facing * width / 2;
    const wallHeight = height - 0.9;
    const brick = index % 2 ? '#814735' : c.brick;
    architecture.box(x, wallHeight / 2 + 0.04, z, width, wallHeight, depth, brick);
    architecture.box(x, 0.3, z, width + 0.04, 0.5, depth + 0.04, '#665e51');
    architecture.box(x, wallHeight, z, width + 0.3, 0.2, depth + 0.25, c.soot);
    // Repeated north-light roof ridges give the mills a factory profile.
    const ridges = Math.max(3, Math.floor(depth / 3.7)), step = depth / ridges;
    for (let i = 0; i < ridges; i++) {
      const ridgeZ = z - depth / 2 + i * step + 0.4;
      architecture.box(x, wallHeight + 0.49, ridgeZ + step * 0.43,
        width - 0.2, 0.12, Math.hypot(step - 0.4, 0.85), c.soot, Math.atan2(0.85, step - 0.4));
      windows.box(x, wallHeight + 0.42, ridgeZ + 0.05, width - 0.45, 0.74, 0.07, '#718e88');
      for (const side of [-1, 1]) {
        architecture.box(x + side * (width / 2 - 0.12), wallHeight + 0.42, ridgeZ + 0.05,
          0.18, 0.86, 0.16, c.iron);
      }
    }
    architecture.box(front + facing * 0.07, 3.6, z, 0.16, 0.2, depth, '#bb956a');
    architecture.box(front + facing * 0.08, wallHeight - 0.15, z, 0.18, 0.25, depth + 0.16, '#c7ac80');
    for (let y = 0.6; y < wallHeight - 0.4; y += 0.4) {
      architecture.box(front + facing * 0.012, y, z, 0.025, 0.02, depth, '#6e392e');
    }
    const bays = Math.max(3, Math.floor(depth / 3.2));
    for (let bay = 0; bay < bays; bay++) {
      const u = z - depth / 2 + (bay + 0.5) * depth / bays;
      const openingWidth = depth / bays - 0.55;
      architecture.box(front + facing * 0.04, 1.7, u, 0.08, 2.55, openingWidth, c.iron);
      windows.box(front + facing * 0.09, 1.7, u, 0.024, 2.27, openingWidth - 0.24, '#c8a064');
      architecture.box(front + facing * 0.13, 1.7, u, 0.06, 2.38, 0.1, c.iron);
      architecture.box(front + facing * 0.13, 1.12, u, 0.06, 0.1, openingWidth, c.iron);
      architecture.box(front + facing * 0.09, wallHeight / 2, u + depth / bays / 2 - 0.08,
        0.18, wallHeight, 0.22, '#b27654');
      const y = Math.min(5.35, wallHeight - 1.05);
      architecture.add(archedWindow(1.9, 1.95), '#c5a272', front + facing * 0.12, y, u,
        0, facing * Math.PI / 2);
      architecture.add(archedWindow(1.63, 1.7), c.iron, front + facing * 0.15, y - 0.025, u,
        0, facing * Math.PI / 2);
      windows.add(archedWindow(1.4, 1.47), '#8f9d8c', front + facing * 0.18, y - 0.04, u,
        0, facing * Math.PI / 2);
      architecture.box(front + facing * 0.22, y - 0.12, u, 0.055, 1.5, 0.08, c.iron);
      architecture.box(front + facing * 0.22, y - 0.04, u, 0.055, 0.07, 1.52, c.iron);
      architecture.box(front + facing * 0.18, y - 1.05, u, 0.28, 0.18, 2.1, c.stone);
      if (building.id === 'record-shop') {
        // Vinyl discs are shallow window displays, not interactable shop interiors.
        architecture.add(new CylinderGeometry(0.47, 0.47, 0.04, 24), '#263638',
          front + facing * 0.15, 2.12, u - 0.6, 0, 0, Math.PI / 2);
        windows.add(new CylinderGeometry(0.17, 0.17, 0.06, 16), bay % 2 ? '#dba84d' : '#b95945',
          front + facing * 0.18, 2.12, u - 0.6, 0, 0, Math.PI / 2);
      }
    }
    for (const side of [-1, 1]) {
      const sideZ = z + side * (depth / 2 + 0.03);
      for (let column = 0; column < 3; column++) {
        const windowX = x - 3 + column * 3;
        for (const y of [2.1, Math.min(5.35, wallHeight - 1.05)]) {
          architecture.add(archedWindow(1.8, 1.95), '#b9956b', windowX, y, sideZ,
            0, side < 0 ? Math.PI : 0);
          windows.add(archedWindow(1.5, 1.64), '#9da087', windowX, y - 0.03, sideZ + side * 0.035,
            0, side < 0 ? Math.PI : 0);
          architecture.box(windowX, y - 0.04, sideZ + side * 0.07, 0.075, 1.7, 0.05, c.iron);
        }
      }
    }
    const canopy = districtCanopy(building, cx);
    architecture.box(canopy.x, canopy.y, canopy.z, canopy.width, canopy.height, canopy.depth,
      building.id === 'united-store' ? c.red : c.iron, 0, 0, canopy.roll);
    for (const side of [-1, 1]) {
      const lampZ = z + side * (depth / 2 - 0.5);
      architecture.box(front + facing * 0.1, 3.98, lampZ, 0.14, 0.7, 0.18, c.iron);
      windows.box(front + facing * 0.19, 3.98, lampZ, 0.1, 0.36, 0.27, '#e1b465');
    }
  }
  buildings.forEach(mill);

  // A narrow industrial canal has a visible opposite towpath, unlike Liverpool's broad river.
  canal.box(cx, -0.48, 71.5, 164, 0.18, 13, c.canal);
  architecture.box(cx, -0.2, 100, 164, 0.7, 44, '#74776a');
  architecture.box(cx, 0.16, 78.1, 164, 0.9, 0.7, '#8a775c');
  architecture.box(cx, 0.24, 80.8, 164, 0.06, 4.7, '#b3aa8d');
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 18; column++) {
      canal.box(cx - 77 + column * 8.7 + Math.sin(column + row) * 1.1, -0.38,
        66.5 + row * 2.4, 2.2 + column % 4, 0.013, 0.05, row % 2 ? '#526a63' : '#64776a');
    }
  }
  // Long, low canal boat: visually different from the Mersey ferry.
  architecture.box(-10, -0.05, 71.1, 13.4, 0.78, 2.3, '#582c2d');
  architecture.box(-10.5, 0.77, 71.1, 10.4, 1.15, 2.05, '#57685b');
  architecture.box(-10.5, 1.4, 71.1, 10.7, 0.18, 2.23, '#d5c29a');
  architecture.box(-10.5, 0.38, 69.97, 10.5, 0.14, 0.06, '#ba934f');
  for (let i = 0; i < 6; i++) {
    windows.box(-14.5 + i * 1.65, 0.9, 70.04, 0.82, 0.53, 0.055, '#b5bd9c');
  }

  // Open arches are actual geometry, so the distant warehouses remain visible through them.
  const bridgeZ = 84, archBase = 3.55, archRadius = 5.8, archPitch = 14;
  for (let index = 0; index < 8; index++) {
    const x = cx + (index - 3.5) * archPitch;
    const span = new Shape();
    span.moveTo(-7, 0); span.lineTo(-7, 12.15); span.lineTo(7, 12.15); span.lineTo(7, 0);
    span.lineTo(archRadius, 0); span.lineTo(archRadius, archBase);
    span.absarc(0, archBase, archRadius, 0, Math.PI, false);
    span.lineTo(-archRadius, 0); span.closePath();
    architecture.add(new ExtrudeGeometry(span, { depth: 4.4, bevelEnabled: false, curveSegments: 18 }),
      index % 2 ? '#92533b' : '#9c5a3e', x, 0.12, bridgeZ);
    const ring = new Shape(), outer = archRadius + 0.33;
    ring.moveTo(-outer, archBase); ring.absarc(0, archBase, outer, Math.PI, 0, true);
    ring.lineTo(archRadius, archBase); ring.absarc(0, archBase, archRadius, 0, Math.PI, false);
    ring.closePath();
    architecture.add(new ExtrudeGeometry(ring, { depth: 0.18, bevelEnabled: false, curveSegments: 18 }),
      '#bd9270', x, 0.12, bridgeZ - 0.18);
    architecture.box(x, 11.5, bridgeZ - 0.08, 14, 0.16, 0.3, '#724b39');
    architecture.box(x, 12.35, bridgeZ + 2.2, 14, 0.4, 4.8, '#5a6159');
    for (const side of [-1, 1]) {
      for (let y = 0.8; y < 4; y += 0.6) {
        architecture.box(x + side * 6.4, y, bridgeZ - 0.08, 1.15, 0.06, 0.22, '#bd9270');
      }
      architecture.box(x + side * 6.8, 13.35, bridgeZ + 2.2, 0.26, 2, 0.26, c.iron);
    }
  }
  // A second, lighter Warren truss gives Castlefield its layered railway skyline.
  const bridgeLeft = cx - 56, bridgeRight = cx + 56;
  for (const z of [84.3, 88.1]) {
    architecture.box(cx, 13.05, z, 112.4, 0.32, 0.3, c.iron);
    architecture.box(cx, 16.2, z, 112.4, 0.32, 0.3, c.iron);
    for (let x = bridgeLeft; x < bridgeRight; x += 7) {
      architecture.beam([x, 13.08, z], [x + 3.5, 16.2, z], 0.13, '#3f5351');
      architecture.beam([x + 3.5, 16.2, z], [x + 7, 13.08, z], 0.13, '#3f5351');
    }
  }
  for (let x = bridgeLeft; x <= bridgeRight; x += 7) {
    architecture.beam([x, 16.2, 84.3], [x, 16.2, 88.1], 0.12, c.iron);
  }
  // Distant mills, a chimney and a few contemporary towers sit beyond the canal and railway.
  for (let i = 0; i < 7; i++) {
    const x = cx - 57 + i * 18.4, h = 10 + i % 3 * 3.3;
    const z = 107 + (i % 2) * 4;
    architecture.box(x, h / 2, z, 15.2, h, 13, i % 2 ? '#80503d' : '#9d6245');
    architecture.box(x, h + 0.2, z, 15.6, 0.5, 13.4, '#43514c');
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        windows.box(x - 5.7 + col * 2.85, 1.7 + row * 2.2, z - 6.55, 1.3, 1.5, 0.06, '#96987a');
      }
    }
  }
  architecture.add(new CylinderGeometry(1.25, 1.7, 29, 12), '#89513b', -43, 14.5, 104);
  architecture.add(new CylinderGeometry(1.55, 1.55, 0.85, 12), '#4e4e42', -43, 29, 104);
  for (let i = 0; i < 3; i++) {
    const x = 47 + i * 10, h = 25 + i % 2 * 12, z = 116;
    architecture.box(x, h / 2, z, 7.5, h, 8, '#556866');
    for (let y = 2; y < h; y += 2.1) {
      windows.box(x, y, z - 4.04, 7.1, 0.3, 0.045, '#879893');
    }
  }
  return { architecture: architecture.finish(), windows: windows.finish(), water: canal.finish() };
}
