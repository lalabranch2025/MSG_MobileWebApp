import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { BAK_RIG } from '../../../shared/bakGame';
import { BAK_HINGE, BAK_MESHES, BAK_MODEL_READY } from './bakModel';

/**
 * The 박 model contract (docs/BAK-GAME.md, "팀원 모델과의 약속"). Until the teammate's GLB is
 * committed only the switch check runs; once it is, every part is checked against the walking
 * collision, the hinge and the budget, so a rebuilt model cannot drift from what the code expects.
 */
const file = fileURLToPath(new URL('../../public/models/props/bak.glb', import.meta.url));
const present = existsSync(file);
const registry = JSON.parse(await readFile(fileURLToPath(new URL('../../../assets/blender/assets.json', import.meta.url)), 'utf8'));

async function readParts() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(file);
  const parts: Record<string, { points: number[][]; triangles: number; colours: boolean }> = {};
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const matrix = node.getWorldMatrix(), points: number[][] = [];
    let triangles = 0, colours = true;
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION')!;
      for (let i = 0, p: number[] = []; i < position.getCount(); i++) {
        position.getElement(i, p);
        const [x, y, z] = p;
        points.push([0, 1, 2].map(axis => matrix[axis] * x + matrix[4 + axis] * y + matrix[8 + axis] * z + matrix[12 + axis]));
      }
      triangles += (primitive.getIndices()?.getCount() ?? position.getCount()) / 3;
      colours &&= Boolean(primitive.getAttribute('COLOR_0'));
    }
    // The browser's GLTFLoader names each drawn mesh after its node, so the contract is on node names.
    parts[node.getName()] = { points, triangles, colours };
  }
  return parts;
}
const bounds = (points: number[][]) => ({
  min: [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis]))),
  max: [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis]))),
});

describe('박 model switch', () => {
  it('is on exactly when the model file is committed', () => {
    expect(BAK_MODEL_READY, BAK_MODEL_READY ? 'bak.glb is missing' : 'bak.glb exists: turn BAK_MODEL_READY on').toBe(present);
  });
});

describe.skipIf(!present)('teammate 박 model', () => {
  it('has every part, is registered and stays within budget, with vertex colours', async () => {
    const parts = await readParts();
    for (const name of BAK_MESHES) {
      expect(parts[name], name).toBeDefined();
      expect(parts[name].colours, `${name} vertex colours`).toBe(true);
    }
    expect(registry.bak?.meshes).toEqual(expect.arrayContaining([...BAK_MESHES]));
    const triangles = Object.values(parts).reduce((sum, part) => sum + part.triangles, 0);
    expect(triangles).toBeLessThanOrEqual(registry.bak.maxTriangles);
    expect(triangles).toBeLessThanOrEqual(2000);
  });

  it('stands the pole on its collision base behind the 박', async () => {
    const { bak_pole: pole } = await readParts();
    const { min, max } = bounds(pole.points);
    expect(min[1]).toBeGreaterThanOrEqual(-0.01);
    expect(max[1]).toBeLessThanOrEqual(BAK_RIG.poleHeight + 0.2);
    // Whatever touches the ground fits inside the base walkers collide with.
    for (const [x, y, z] of pole.points.filter(([, y]) => y < 0.3)) {
      expect(Math.abs(x), 'base x').toBeLessThanOrEqual(BAK_RIG.baseHalf + 0.02);
      expect(Math.abs(z + BAK_RIG.poleBack), 'base z').toBeLessThanOrEqual(BAK_RIG.baseHalf + 0.02);
      expect(y).toBeGreaterThanOrEqual(-0.01);
    }
  });

  it('splits the 박 into a left and a right half that hang from the hinge', async () => {
    const parts = await readParts();
    const centre = [0, BAK_RIG.height, 0];
    for (const [name, side] of [['bak_shell_left', -1], ['bak_shell_right', 1]] as const) {
      const { points } = parts[name];
      const { min, max } = bounds(points);
      // Each half stays on its own side of the split (x = 0) and inside the 박's size.
      if (side < 0) expect(max[0]).toBeLessThanOrEqual(0.02); else expect(min[0]).toBeGreaterThanOrEqual(-0.02);
      expect(Math.abs(max[1] - BAK_HINGE.y), `${name} top at the hinge`).toBeLessThanOrEqual(0.12);
      for (const point of points) expect(Math.hypot(...point.map((value, axis) => value - centre[axis]))).toBeLessThanOrEqual(BAK_RIG.radius + 0.15);
    }
  });

  it('keeps the bean bag hand-sized', async () => {
    const { bak_beanbag: bag } = await readParts();
    const { min, max } = bounds(bag.points);
    for (let axis = 0; axis < 3; axis++) expect(max[axis] - min[axis]).toBeLessThanOrEqual(0.2);
    expect(bag.triangles).toBeLessThanOrEqual(80);
  });
});
