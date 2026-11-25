import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { CHAIR } from '../../../../shared/terraces';

// The committed GLB is what players download; check it against the walking collision so a
// rebuilt chair cannot poke into the aisle, float above the tread or blow the budget.
const registry = JSON.parse(await readFile(fileURLToPath(new URL('../../../../assets/blender/assets.json', import.meta.url)), 'utf8'));
const seatFile = fileURLToPath(new URL('../../../public/models/props/seat.glb', import.meta.url));

async function readSeat() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(seatFile);
  const node = document.getRoot().listNodes().find(item => item.getMesh()?.getName() === 'prop_seat');
  expect(node, 'prop_seat node').toBeDefined();
  const matrix = node!.getWorldMatrix();
  const primitive = node!.getMesh()!.listPrimitives()[0];
  const position = primitive.getAttribute('POSITION')!;
  const points: number[][] = [];
  for (let i = 0, p: number[] = []; i < position.getCount(); i++) {
    position.getElement(i, p);
    const [x, y, z] = p;
    points.push([0, 1, 2].map(axis => matrix[axis] * x + matrix[4 + axis] * y + matrix[8 + axis] * z + matrix[12 + axis]));
  }
  const triangles = (primitive.getIndices()?.getCount() ?? position.getCount()) / 3;
  return { points, triangles, colors: !!primitive.getAttribute('COLOR_0') };
}

describe('Blender chair model', () => {
  it('fits the chair collision footprint and stands on the tread', async () => {
    const { points } = await readSeat();
    const min = [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis])));
    const max = [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis])));
    expect(Math.max(-min[0], max[0])).toBeLessThanOrEqual(CHAIR.halfWidth + 1e-4);
    expect(Math.max(-min[2], max[2])).toBeLessThanOrEqual(CHAIR.halfDepth + 1e-4);
    expect(min[1]).toBeCloseTo(-CHAIR.seatHeight, 2);
    // The backrest is behind the seat point and the shell stays at chair height.
    expect(max[1]).toBeLessThanOrEqual(0.55);
    expect(min[2]).toBeLessThan(-0.15);
  });

  it('keeps a seat surface at the datum and stays within its budget', async () => {
    const { points, triangles, colors } = await readSeat();
    expect(points.some(([, y, z]) => Math.abs(y - 0.02) < 1e-3 && z > 0.1)).toBe(true);
    expect(triangles).toBeLessThanOrEqual(registry.seat.maxTriangles);
    expect(colors).toBe(true);
  });
});
