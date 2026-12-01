import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { FOOD_TRUCK, TRUCK_AWNING } from '../../../../shared/plazaStalls';
import { BUS_FRONT_SIGN, BUS_MENU, BUS_SIGN } from './plazaStallGeometry';

// The committed GLB is what players download; check it, in its own space (nose +z, counter +x),
// against the square's walking footprint, the camera's awning box and the lettering planes.
const registry = JSON.parse(await readFile(fileURLToPath(new URL('../../../../assets/blender/assets.json', import.meta.url)), 'utf8'));
const busFile = fileURLToPath(new URL('../../../public/models/props/food_truck.glb', import.meta.url));

async function readBus() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(busFile);
  const meshes: Record<string, { points: number[][]; faces: number[][][]; triangles: number; colors: boolean }> = {};
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const matrix = node.getWorldMatrix(), primitive = mesh.listPrimitives()[0], position = primitive.getAttribute('POSITION')!;
    const points: number[][] = [];
    for (let i = 0, p: number[] = []; i < position.getCount(); i++) {
      position.getElement(i, p);
      const [x, y, z] = p;
      points.push([0, 1, 2].map(axis => matrix[axis] * x + matrix[4 + axis] * y + matrix[8 + axis] * z + matrix[12 + axis]));
    }
    const index = primitive.getIndices()?.getArray() ?? Array.from(points.keys());
    const faces: number[][][] = [];
    for (let i = 0; i < index.length; i += 3) faces.push([points[index[i]], points[index[i + 1]], points[index[i + 2]]]);
    meshes[mesh.getName()] = { points, faces, triangles: faces.length, colors: !!primitive.getAttribute('COLOR_0') };
  }
  return meshes;
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Distance along `dir` to the nearest triangle (Möller–Trumbore, both faces), or null within a metre. */
function nearestHit(faces: number[][][], origin: number[], dir: number[]) {
  let best: number | null = null;
  for (const [a, b, c] of faces) {
    const e1 = sub(b, a), e2 = sub(c, a), p = cross(dir, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(origin, a), u = dot(s, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1), v = dot(dir, q) / det;
    if (v < 0 || u + v > 1) continue;
    const t = dot(e2, q) / det;
    if (t > 1e-6 && t < 1 && (best === null || t < best)) best = t;
  }
  return best;
}

const half = { x: FOOD_TRUCK.width / 2, z: FOOD_TRUCK.depth / 2 };
const awning = { minZ: TRUCK_AWNING.z - TRUCK_AWNING.length / 2, maxZ: TRUCK_AWNING.z + TRUCK_AWNING.length / 2,
  minY: TRUCK_AWNING.hingeY - 0.3, maxY: TRUCK_AWNING.hingeY + 0.1, maxX: half.x + TRUCK_AWNING.reach };

describe('Blender food bus model', () => {
  it('has both meshes within budget, coloured by vertex', async () => {
    const meshes = await readBus();
    expect(Object.keys(meshes).sort()).toEqual(['prop_food_truck', 'prop_food_truck_glow']);
    const triangles = Object.values(meshes).reduce((sum, mesh) => sum + mesh.triangles, 0);
    expect(triangles).toBeLessThanOrEqual(registry.food_truck.maxTriangles);
    for (const mesh of Object.values(meshes)) expect(mesh.colors).toBe(true);
  });

  it('fits the walking footprint, with only the counter ledge and the awning reaching over the walk', async () => {
    const points = Object.values(await readBus()).flatMap(mesh => mesh.points);
    for (const [x, y, z] of points) {
      expect(Math.abs(z), `z ${z}`).toBeLessThanOrEqual(half.z);
      expect(y, `y ${y}`).toBeGreaterThanOrEqual(-1e-3);
      expect(y, `y ${y}`).toBeLessThanOrEqual(FOOD_TRUCK.height);
      expect(x, `x ${x}`).toBeGreaterThanOrEqual(-half.x);
      if (x <= half.x + 1e-3) continue;
      // Over the walk: the steel counter ledge and the boxes, bag and cups on it, or the awning inside the camera's box.
      const ledge = y > 0.9 && y < 1.45 && x <= half.x + 0.25;
      const underAwning = x <= awning.maxX && y >= awning.minY && y <= awning.maxY && z >= awning.minZ && z <= awning.maxZ;
      expect(ledge || underAwning, `${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`).toBe(true);
    }
  });

  it('leaves the side board blank and keeps each lettering plane on a panel with nothing in front', async () => {
    const { points, faces } = (await readBus()).prop_food_truck;
    // The modelled KICK-OFF CHICKEN letters sat at x 1.192 on the board; none remain.
    expect(points.filter(([x, y]) => x > 1.188 && x < BUS_SIGN.x && y > 2.5 && y < 3.2)).toEqual([]);
    // Rays from nine points on each plane: backwards they meet the panel within 2 cm, forwards nothing.
    const planes = [
      { name: 'side', normal: [1, 0, 0], at: (u: number, v: number) => [BUS_SIGN.x, BUS_SIGN.y + v * BUS_SIGN.height, BUS_SIGN.z + u * BUS_SIGN.width] },
      { name: 'front', normal: [0, 0, 1], at: (u: number, v: number) => [u * BUS_FRONT_SIGN.width, BUS_FRONT_SIGN.y + v * BUS_FRONT_SIGN.height, BUS_FRONT_SIGN.z] },
      { name: 'menu', normal: [1, 0, 0], at: (u: number, v: number) => [BUS_MENU.x, BUS_MENU.y + v * BUS_MENU.height, BUS_MENU.z + u * BUS_MENU.width] },
    ];
    for (const { name, normal, at } of planes) for (const u of [-0.45, 0, 0.45]) for (const v of [-0.4, 0, 0.4]) {
      const origin = at(u, v);
      const behind = nearestHit(faces, origin, normal.map(value => -value));
      expect(behind, `${name} ${u} ${v} behind`).not.toBeNull();
      expect(behind!, `${name} ${u} ${v} behind`).toBeLessThanOrEqual(0.02);
      expect(nearestHit(faces, origin, normal), `${name} ${u} ${v} in front`).toBeNull();
    }
  });
});
