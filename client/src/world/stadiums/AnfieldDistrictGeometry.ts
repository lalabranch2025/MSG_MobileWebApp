import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler,
  Matrix4, Quaternion, Shape, ShapeGeometry, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ANFIELD_DISTRICT, districtCanopy, type DistrictSolid } from '../../../../shared/anfieldDistrict';
import type { StadiumLayout } from '../../../../shared/stadiums';

export const DISTRICT_COLORS = {
  brick: '#8f4b3c', slate: '#344a58', water: '#416b7c', stone: '#d2c4a2',
  amber: '#efbd70', red: '#bc2639', iron: '#263b46', paving: '#8c9290',
};

// All architecture, the river and warm windowpanes use three static batches.
function batch() {
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4(), quaternion = new Quaternion(), euler = new Euler();
  const position = new Vector3(), scale = new Vector3(1, 1, 1);
  function add(source: BufferGeometry, color: string, x: number, y: number, z: number,
    rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (geometry !== source) source.dispose();
    geometry.deleteAttribute('uv');
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = rgb.r; colors[i + 1] = rgb.g; colors[i + 2] = rgb.b;
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    matrix.compose(position.set(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), scale);
    geometry.applyMatrix4(matrix);
    parts.push(geometry);
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number,
    color: string, rx = 0, ry = 0, rz = 0) => add(new BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  function beam(a: number[], b: number[], radius: number, color: string) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const direction = end.clone().sub(start), middle = start.add(end).multiplyScalar(0.5);
    const source = new CylinderGeometry(radius, radius, direction.length(), 6);
    source.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
    add(source, color, middle.x, middle.y, middle.z);
  }
  function finish() {
    const result = mergeGeometries(parts)!;
    parts.forEach(part => part.dispose());
    result.computeBoundingSphere();
    return result;
  }
  return { add, box, beam, finish };
}
type Batch = ReturnType<typeof batch>;

interface Block { minX: number; maxX: number; minZ: number; maxZ: number; height: number }
const toBlock = ({ x, z, width, depth, height }: Omit<DistrictSolid, 'id'>): Block =>
  ({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2, height });

/**
 * Brick stadium blocks that wrap the near stands and flank the extended tunnel.
 * Each exposed wall is dressed only above whatever hides it (another block, the
 * tunnel walls or a stand's lower tier), so no window is buried or doubled.
 */
function stadiumEntrance(solid: Batch, light: Batch, layout: StadiumLayout) {
  const blocks = (layout.entranceBuildings ?? []).map(toBlock);
  if (!blocks.length) return;
  const c = DISTRICT_COLORS, t = layout.tunnel;
  const occluders = [...blocks,
    toBlock({ x: t.x, z: (t.frontZ + t.backZ) / 2, width: t.width, depth: t.backZ - t.frontZ, height: t.ceiling }),
    ...(layout.terraces ?? []).filter(terrace => terrace.yaw === 0).map(terrace => toBlock({
      x: terrace.x, z: terrace.z + terrace.rows * terrace.rowDepth / 2, width: terrace.width,
      depth: terrace.rows * terrace.rowDepth, height: 0.08 + (terrace.rows - 1) * terrace.rise,
    }))];
  // Paving under the whole entrance fills the deck's cut corners beside the blocks.
  const minX = Math.min(...blocks.map(b => b.minX)), maxX = Math.max(...blocks.map(b => b.maxX));
  const minZ = Math.min(...blocks.map(b => b.minZ)), maxZ = Math.max(...blocks.map(b => b.maxZ));
  solid.box((minX + maxX) / 2, -0.05, (minZ + maxZ) / 2, maxX - minX, 0.1, maxZ - minZ, '#b7b2a5');

  type Axis = 'x' | 'z';
  type Face = { axis: Axis; at: number; normal: number; from: number; to: number; height: number };
  const faces: Face[] = blocks.flatMap(b => [
    { axis: 'z' as const, at: b.maxZ, normal: 1, from: b.minX, to: b.maxX, height: b.height },
    { axis: 'z' as const, at: b.minZ, normal: -1, from: b.minX, to: b.maxX, height: b.height },
    { axis: 'x' as const, at: b.maxX, normal: 1, from: b.minZ, to: b.maxZ, height: b.height },
    { axis: 'x' as const, at: b.minX, normal: -1, from: b.minZ, to: b.maxZ, height: b.height },
  ]);
  const span = (b: Block, axis: Axis) => axis === 'z' ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
  const plane = (b: Block, axis: Axis, normal: number) =>
    axis === 'z' ? (normal > 0 ? b.minZ : b.maxZ) : (normal > 0 ? b.minX : b.maxX);
  // Split each wall where a neighbour starts or stops, then merge equal runs along one plane.
  const runs: (Face & { cover: number })[] = [];
  for (const face of faces) {
    const touching = occluders.filter(o => Math.abs(plane(o, face.axis, face.normal) - face.at) < 0.01);
    const cuts = [face.from, face.to, ...touching.flatMap(o => span(o, face.axis))]
      .filter(v => v >= face.from && v <= face.to).sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] - cuts[i] < 0.05) continue;
      const middle = (cuts[i] + cuts[i + 1]) / 2;
      const cover = Math.max(0, ...touching.filter(o => {
        const [a, b] = span(o, face.axis);
        return middle > a && middle < b;
      }).map(o => o.height));
      if (cover >= face.height - 0.05) continue;
      const previous = runs.find(run => run.axis === face.axis && run.normal === face.normal
        && Math.abs(run.at - face.at) < 0.01 && run.height === face.height && run.cover === cover
        && Math.abs(run.to - cuts[i]) < 0.01);
      if (previous) previous.to = cuts[i + 1];
      else runs.push({ ...face, from: cuts[i], to: cuts[i + 1], cover });
    }
  }
  for (const run of runs) {
    const { axis, at, normal, from, to, height: h, cover } = run;
    const tall = h > 6, plaza = axis === 'z' && normal > 0;
    // Boxes sit 1 cm into the wall; only z-facing trims return round the corners.
    const put = (target: Batch, along: number, y: number, width: number, height: number, out: number, color: string) => {
      const offset = at + normal * (out / 2 - 0.01);
      if (axis === 'z') target.box(along, y, offset, width, height, out, color);
      else target.box(offset, y, along, out, height, width, color);
    };
    const band = (y: number, height: number, out: number, color: string) => {
      if (y - height / 2 < cover) return;
      const ext = axis === 'z' ? out : 0;
      put(solid, (from + to) / 2, y, to - from + ext * 2, height, out, color);
    };
    band(h + 0.04, 0.2, 0.14, '#cfc2a3');
    band(tall ? h - 0.7 : h - 0.45, tall ? 0.5 : 0.35, 0.1, c.red);
    if (tall) band(4.35, 0.22, 0.08, c.stone);
    if (cover === 0) band(0.28, 0.56, 0.06, '#9a9285');
    const length = to - from, bays = Math.max(1, Math.round(length / 4.4)), bay = length / bays;
    const pierTop = tall ? h - 0.95 : h - 0.62, pierBottom = Math.max(cover, 0.56);
    for (let i = 0; i < bays; i++) {
      const middle = from + (i + 0.5) * bay;
      if (cover === 0 && bay > 2.4) {
        // Turnstile doors face the square in club red; the pitch side has dark frames.
        const width = Math.min(2.3, bay - 1.1), height = tall ? 2.9 : 2.3, y = 0.56 + height / 2;
        put(solid, middle, y, width, height, 0.07, plaza ? c.red : c.iron);
        put(light, middle, y + 0.05, width - 0.26, height - 0.24, 0.1, plaza ? '#d7ad76' : '#c39a66');
        put(solid, middle, y, 0.07, height - 0.2, 0.13, c.iron);
      }
      // One window row per 3.6 m floor above the ground storey, each clear of the cornice.
      for (let y = 6.35; tall && bay > 2.6 && y + 1.15 < h - 1; y += 3.6) {
        if (y - 1.27 < cover) continue;
        const width = Math.min(1.8, bay - 1.3);
        put(solid, middle, y, width, 2.3, 0.06, c.iron);
        put(light, middle, y, width - 0.22, 2.08, 0.09, y > 9 ? '#9d8a68' : '#a9875d');
        put(solid, middle, y, width - 0.1, 0.07, 0.12, c.slate);
        put(solid, middle, y, 0.07, 2.2, 0.12, c.slate);
        put(solid, middle, y - 1.27, width + 0.3, 0.14, 0.18, c.stone);
      }
      if (i > 0 && pierTop - pierBottom > 0.5) {
        put(solid, from + i * bay, (pierTop + pierBottom) / 2, 0.42, pierTop - pierBottom, 0.1, '#8b5749');
      }
    }
  }
  for (const b of blocks) {
    const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
    const width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
    solid.box(x, b.height / 2, z, width, b.height, depth, '#7b4a40');
    solid.box(x, b.height + 0.01, z, width - 0.3, 0.03, depth - 0.3, '#4b5359');
    // Rooftop plant and roof lights read as a working building from the overview camera.
    const long = Math.max(width, depth), units = Math.floor(long / 11);
    for (let i = 0; i < units; i++) {
      const along = -long / 2 + (i + 0.5) * long / units;
      const ux = width >= depth ? x + along : x, uz = width >= depth ? z : z + along;
      if (b.height > 6) {
        solid.box(ux, b.height + 0.55, uz, 1.8, 1.1, 1.2, '#79878b');
        solid.box(ux, b.height + 1.12, uz, 1.6, 0.05, 1.0, '#566468');
      } else {
        solid.box(ux, b.height + 0.2, uz, 2.4, 0.4, 3.2, '#5d676c');
        light.box(ux, b.height + 0.41, uz, 2.1, 0.03, 2.9, '#8fa3a8');
      }
    }
  }
}

export function buildAnfieldDistrict(layout?: StadiumLayout) {
  const solid = batch(), light = batch(), river = batch();
  const { approach, square, buildings, barriers } = ANFIELD_DISTRICT;
  const c = DISTRICT_COLORS;
  const cx = square.x;

  // The new paving meets the original tunnel floor at the same visible height.
  for (const area of [approach, square]) {
    // Tiny depth offsets prevent the deliberately overlapping connecting floors from flickering.
    solid.box(area.x, (area === square ? 0.046 : 0.044) - 0.2, area.z, area.width, 0.4, area.depth, c.paving);
  }
  solid.box(cx, 0.047, 44, 6.2, 0.014, 38, '#b5b3a8');
  solid.box(cx, 0.05, 62.8, 63.6, 0.02, 4, c.stone);
  solid.box(cx, 0.05, 47.5, 62.5, 0.02, 3, '#b5b3a8');
  for (const x of [-15.6, 16.6]) solid.box(x, 0.05, 44, 3, 0.02, 37, '#a9a99e');
  // Large joints read from the chase camera without drawing a texture per paving slab.
  for (let z = 27; z < 62; z += 3) {
    solid.box(cx, 0.06, z, 63.4, 0.012, 0.035, '#777f7e');
  }
  for (let x = -28; x < 34; x += 3) {
    solid.box(x, 0.06, 45, 0.035, 0.012, 39.6, '#777f7e');
  }
  for (const side of [-1, 1]) {
    // An enclosed approach is the tunnel floor; its kerbs would sit exactly on that surface.
    if (!ANFIELD_DISTRICT.enclosedApproach) solid.box(approach.x + side * 2.06, 0.055, 20, 0.16, 0.02, 13.8, c.stone);
    solid.box(cx + side * 3.5, 0.06, 43.5, 0.12, 0.02, 35, c.stone);
  }
  const flat = (points: number[][], x: number, z: number, color: string, height = 0.075) => {
    const shape = new Shape();
    points.forEach(([px, pz], i) => i ? shape.lineTo(px, -pz) : shape.moveTo(px, -pz));
    shape.closePath();
    solid.add(new ShapeGeometry(shape), color, x, height, z, -Math.PI / 2);
  };
  flat([[-0.22, -0.9], [0.22, -0.9], [0.22, 0.35], [0.7, 0.35], [0, 1.15], [-0.7, 0.35], [-0.22, 0.35]], cx, 21.4, c.stone);
  const compass: number[][] = [];
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8, radius = i % 2 ? 1.15 : i % 4 ? 2.8 : 3.8;
    compass.push([Math.sin(angle) * radius, Math.cos(angle) * radius]);
  }
  solid.add(new CylinderGeometry(4.2, 4.2, 0.02, 48), c.slate, cx, 0.076, 47.5);
  flat(compass, cx, 47.5, c.stone, 0.09);
  solid.add(new CylinderGeometry(0.33, 0.33, 0.02, 20), c.red, cx, 0.1, 47.5);

  // Rails are rendered from exactly the solids that stop avatars and cameras.
  for (const rail of barriers) {
    const horizontal = rail.width > rail.depth;
    const span = horizontal ? rail.width : rail.depth;
    solid.box(rail.x, 0.1, rail.z, rail.width, 0.2, rail.depth, '#727d7d');
    solid.box(rail.x, rail.height - 0.06, rail.z, rail.width, 0.12, rail.depth, c.iron);
    solid.box(rail.x, 0.54, rail.z, rail.width, 0.055, rail.depth * (horizontal ? 0.55 : 1), c.iron);
    const count = Math.ceil(span / 1.4);
    for (let i = 0; i <= count; i++) {
      const offset = -span / 2 + i * span / count;
      solid.box(rail.x + (horizontal ? offset : 0), rail.height / 2, rail.z + (horizontal ? 0 : offset),
        0.13, rail.height, 0.13, c.iron);
    }
  }

  function warehouse(building: DistrictSolid, index: number) {
    const { x, z, width, depth, height } = building;
    const facing = x < cx ? 1 : -1;
    const front = x + facing * width / 2;
    const wall = height - 1.45;
    const brick = index % 2 ? '#87483f' : c.brick;
    solid.box(x, wall / 2 + 0.04, z, width, wall, depth, brick);
    solid.box(x, 0.3, z, width + 0.05, 0.5, depth + 0.05, '#626d70');
    // Pitched slate roofs keep the dock houses distinct from simple flat boxes.
    const run = width / 2 + 0.32, pitch = Math.atan2(1.45, run);
    for (const side of [-1, 1]) {
      solid.box(x + side * run / 2, wall + 0.75, z, Math.hypot(run, 1.45), 0.18, depth + 0.55,
        c.slate, 0, 0, -side * pitch);
    }
    solid.box(x, height + 0.02, z, 0.22, 0.2, depth + 0.55, '#253b47');
    solid.box(front + facing * 0.08, wall - 0.22, z, 0.18, 0.3, depth + 0.25, c.stone);
    solid.box(front + facing * 0.07, 3.7, z, 0.16, 0.2, depth, '#b58b6b');
    // Rusticated corners and horizontal brick courses give scale at ground level.
    for (let y = 0.7; y < wall - 0.3; y += 0.48) {
      solid.box(front + facing * 0.014, y, z, 0.028, 0.025, depth, '#693d36');
    }
    for (const end of [-1, 1]) {
      solid.box(front + facing * 0.09, wall / 2, z + end * (depth / 2 - 0.22), 0.18, wall, 0.42, '#ad7860');
      solid.box(x, 3.7, z + end * (depth / 2 + 0.025), width, 0.2, 0.05, '#b58b6b');
      for (const offset of [-2.6, 0, 2.6]) {
        solid.box(x + offset, 5.1, z + end * (depth / 2 + 0.035), 1.5, 1.7, 0.06, c.iron);
        light.box(x + offset, 5.1, z + end * (depth / 2 + 0.071), 1.25, 1.42, 0.018, index % 2 ? '#b68f62' : '#d7ad76');
        solid.box(x + offset, 5.1, z + end * (depth / 2 + 0.09), 0.07, 1.5, 0.04, c.slate);
      }
    }
    const bays = Math.max(3, Math.floor(depth / 3.3));
    for (let bay = 0; bay < bays; bay++) {
      const center = z - depth / 2 + (bay + 0.5) * depth / bays;
      const bayWidth = depth / bays - 0.55;
      // The door and windows sit on the solid building facade: no unusable interior is suggested.
      solid.box(front + facing * 0.045, 1.72, center, 0.09, 2.65, bayWidth, c.iron);
      light.box(front + facing * 0.1, 1.77, center, 0.018, 2.35, bayWidth - 0.24, '#d1a166');
      solid.box(front + facing * 0.12, 1.65, center, 0.06, 2.55, 0.08, c.slate);
      solid.box(front + facing * 0.12, 1.35, center, 0.06, 0.1, bayWidth - 0.1, c.slate);
      solid.box(front + facing * 0.16, 0.43, center, 0.16, 0.3, bayWidth + 0.05, c.stone);
      if (wall > 5.8) {
        solid.box(front + facing * 0.06, 5.15, center, 0.1, 1.85, 1.65, c.iron);
        light.box(front + facing * 0.12, 5.15, center, 0.022, 1.57, 1.38, '#a9875d');
        solid.box(front + facing * 0.15, 5.15, center, 0.06, 1.7, 0.075, c.slate);
        solid.box(front + facing * 0.15, 5.15, center, 0.06, 0.075, 1.5, c.slate);
        solid.box(front + facing * 0.18, 4.18, center, 0.3, 0.16, 1.9, c.stone);
      }
      solid.box(front + facing * 0.1, wall / 2, center + depth / bays / 2 - 0.08, 0.2, wall, 0.18, '#ad7860');
    }
    const canopy = districtCanopy(building);
    solid.box(canopy.x, canopy.y, canopy.z, canopy.width, canopy.height, canopy.depth,
      building.id === 'club-store' ? c.red : '#314c4e', 0, 0, canopy.roll);
    // Wall lamps sit above reach and inside the shared footprint's camera margin.
    for (const end of [-1, 1]) {
      const lampZ = z + end * (depth / 2 - 0.6);
      solid.box(front + facing * 0.12, 3.9, lampZ, 0.16, 0.8, 0.18, c.iron);
      light.box(front + facing * 0.21, 3.95, lampZ, 0.12, 0.44, 0.3, c.amber);
    }
    // Small chimneys share the roof geometry and add a recognisable dock silhouette.
    solid.box(x - facing * 2.2, wall + 1.15, z - depth / 2 + 1.3, 0.8, 1.9, 0.85, brick);
    solid.box(x - facing * 2.2, wall + 2.12, z - depth / 2 + 1.3, 1.0, 0.18, 1.0, c.stone);
  }
  buildings.forEach(warehouse);
  if (layout) stadiumEntrance(solid, light, layout);

  // The river and city silhouette are scenery beyond the protected quay, not extra walkable land.
  river.box(cx, -0.48, 92, 190, 0.18, 54, c.water);
  for (let row = 0; row < 18; row++) {
    for (let column = 0; column < 11; column++) {
      const x = cx - 88 + column * 17 + Math.sin(row * 2.1 + column) * 3;
      const z = 67 + row * 2.7;
      river.box(x, -0.38, z, 3.4 + (column % 4) * 1.4, 0.012, 0.07,
        row % 3 ? '#537a87' : '#789099');
    }
  }
  solid.box(cx, -0.15, 107, 160, 0.7, 26, '#787e78');
  solid.box(cx, 0.7, 93.7, 160, 1.3, 0.5, '#b4aa91');
  // A compact Mersey ferry, entirely beyond the water barrier.
  solid.box(-13, -0.12, 78, 9, 0.85, 2.9, '#263e4c');
  solid.box(-13, 0.38, 78, 8.3, 0.27, 2.65, '#e3d8b9');
  solid.box(-13.7, 1.0, 78, 5.8, 1.1, 2.15, '#c5c8bb');
  solid.box(-13.7, 1.64, 78, 6.2, 0.18, 2.5, c.slate);
  solid.box(-13.8, 2.1, 78, 0.6, 0.85, 0.7, '#c38b45');
  for (let i = 0; i < 5; i++) {
    light.box(-15.9 + i * 1.03, 1.1, 76.915, 0.68, 0.45, 0.035, '#718e98');
  }

  // An original, simplified twin-clock-tower silhouette inspired by Liverpool's waterfront.
  const landmarkZ = 102, frontZ = 95.9;
  solid.box(cx, 8.7, landmarkZ, 32, 17.4, 12, c.stone);
  solid.box(cx, 1.0, landmarkZ, 33.4, 2, 12.6, '#b8ad93');
  for (const y of [3, 8.6, 14.6, 17.3]) solid.box(cx, y, landmarkZ, 33, 0.45, 12.6, '#e0d4b5');
  solid.box(cx, 17.9, landmarkZ, 30.6, 0.8, 11, '#b4b59e');
  for (let column = -6; column <= 6; column++) {
    const x = cx + column * 2.25;
    solid.box(x, 9.2, frontZ, 0.27, 12.5, 0.32, '#e4d7b7');
    for (const y of [5, 7.1, 10.6, 12.7, 15.8]) {
      solid.box(x + 0.68, y, frontZ - 0.02, 1.05, 1.45, 0.15, '#627579');
      light.box(x + 0.68, y, frontZ - 0.11, 0.8, 1.2, 0.025, y > 14 ? '#bca97b' : '#75878a');
    }
  }
  for (const side of [-1, 1]) {
    const x = cx + side * 10.1;
    solid.box(x, 22.1, landmarkZ, 6.8, 8.6, 8.2, '#d8caaa');
    solid.box(x, 18.4, landmarkZ, 7.7, 0.65, 9.2, '#ece0bd');
    solid.box(x, 26.7, landmarkZ, 7.5, 0.6, 9, '#dfd2ae');
    solid.box(x, 27.2, landmarkZ, 5.7, 0.6, 7, '#7a9691');
    solid.add(new SphereGeometry(2.75, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#6c8d88', x, 27.5, landmarkZ);
    solid.add(new CylinderGeometry(0.12, 0.3, 2.2, 8), '#6a817b', x, 30.1, landmarkZ);
    const clockZ = landmarkZ - 4.16;
    solid.add(new CylinderGeometry(1.78, 1.78, 0.11, 32), c.slate, x, 23.5, clockZ, Math.PI / 2);
    light.add(new CylinderGeometry(1.52, 1.52, 0.12, 32), '#e2d5ae', x, 23.5, clockZ - 0.07, Math.PI / 2);
    for (let tick = 0; tick < 12; tick++) {
      const angle = tick * Math.PI / 6;
      solid.box(x + Math.sin(angle) * 1.27, 23.5 + Math.cos(angle) * 1.27, clockZ - 0.15,
        0.09, 0.23, 0.06, c.slate, 0, 0, -angle);
    }
    solid.beam([x, 23.5, clockZ - 0.18], [x - 0.62, 24.18, clockZ - 0.18], 0.07, c.slate);
    solid.beam([x, 23.5, clockZ - 0.18], [x + 0.82, 23.84, clockZ - 0.18], 0.06, c.slate);
    const bird = new Shape();
    bird.moveTo(-0.18, 0); bird.lineTo(-0.5, 0.55); bird.lineTo(-1.45, 1.08);
    bird.lineTo(-0.88, 1.13); bird.lineTo(-1.2, 1.7); bird.lineTo(-0.34, 1.22);
    bird.lineTo(0.05, 1.47); bird.lineTo(0.18, 2.15); bird.lineTo(0.52, 2.4);
    bird.lineTo(1.08, 2.23); bird.lineTo(0.48, 2.03); bird.lineTo(0.52, 1.2);
    bird.lineTo(0.25, 0.6); bird.lineTo(0.17, 0); bird.closePath();
    solid.add(new ShapeGeometry(bird), '#80968a', x, 31.1, landmarkZ);
  }
  for (const side of [-1, 1]) {
    for (let index = 0; index < 4; index++) {
      const x = cx + side * (25 + index * 11.5), h = 7 + (index % 3) * 2.7;
      solid.box(x, h / 2, 104 + (index % 2) * 4, 10.7, h, 14, index % 2 ? '#888779' : '#a08e78');
      solid.box(x, h + 0.3, 104 + (index % 2) * 4, 11.1, 0.6, 14.5, '#455a60');
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 3; row++) {
          light.box(x - 3.6 + col * 2.4, 1.5 + row * 2.2, 96.94 + (index % 2) * 4, 1.1, 1.35, 0.06, '#9e9e87');
        }
      }
    }
  }
  return { architecture: solid.finish(), windows: light.finish(), water: river.finish() };
}
