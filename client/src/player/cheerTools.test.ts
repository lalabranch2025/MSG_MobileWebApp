import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { describe, expect, it } from 'vitest';
import { CHEER_TOOLS } from '../../../shared/matchday';
import { CHEER_MOTION, CHEER_TOOL_MODELS, CHEER_TOOL_SCALE, CODE_TOOL_COLOURS, HELD_GRIP, RAISED_GRIP } from './cheerTools';

// The committed GLBs are what players download; check them at the size the paw holds them.
const registry = JSON.parse(await readFile(fileURLToPath(new URL('../../../assets/blender/assets.json', import.meta.url)), 'utf8'));
const publicFile = (url: string) => fileURLToPath(new URL(`../../public${url}`, import.meta.url));

async function readModel(url: string, meshName: string) {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(publicFile(url));
  const node = document.getRoot().listNodes().find(item => item.getMesh()?.getName() === meshName);
  expect(node, `${meshName} node`).toBeDefined();
  const matrix = node!.getWorldMatrix();
  const primitive = node!.getMesh()!.listPrimitives()[0];
  const position = primitive.getAttribute('POSITION')!;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0, p: number[] = []; i < position.getCount(); i++) {
    position.getElement(i, p);
    for (let axis = 0; axis < 3; axis++) {
      const value = (matrix[axis] * p[0] + matrix[4 + axis] * p[1] + matrix[8 + axis] * p[2] + matrix[12 + axis]) * CHEER_TOOL_SCALE;
      min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
    }
  }
  const triangles = (primitive.getIndices()?.getCount() ?? position.getCount()) / 3;
  return { min, max, triangles, colors: !!primitive.getAttribute('COLOR_0') };
}

// The right paw as Avatar.tsx poses it: shoulder (0.302, 0.99), paw centre 0.205 m down the arm
// (bear.py PAW_C), the arm turned 0.19 rad out at rest and 2.5 rad up while cheering.
const paw = (roll: number) => ({ x: 0.302 + 0.205 * Math.sin(roll), y: 0.99 - 0.205 * Math.cos(roll) });

describe('cheering tools in the paw', () => {
  it('covers every tool with a model, a motion and stand-in colours', () => {
    expect(Object.keys(CHEER_TOOL_MODELS).sort()).toEqual([...CHEER_TOOLS].sort());
    expect(Object.keys(CHEER_MOTION).sort()).toEqual([...CHEER_TOOLS].sort());
    expect(Object.keys(CODE_TOOL_COLOURS).sort()).toEqual([...CHEER_TOOLS].sort());
  });

  it.each(Object.entries(CHEER_TOOL_MODELS))('%s stands on its handle and fits a bear paw', async (_, { url, mesh }) => {
    const { min, max, triangles, colors } = await readModel(url, mesh);
    const assetName = url.split('/').pop()!.replace('.glb', '');
    // The handle end is the origin, so the grip offsets put it in the paw.
    expect(Math.abs(min[1])).toBeLessThan(0.005);
    // About a third of the 1.82 m bear, as the lean below assumes.
    const height = max[1];
    expect(height).toBeGreaterThan(0.45);
    expect(height).toBeLessThan(0.7);
    // Narrow enough to hold beside the body: the flag reaches out about 0.45 m, the rest are under 0.3 m wide.
    expect(max[0] - min[0]).toBeLessThan(0.5);
    expect(max[2] - min[2]).toBeLessThan(0.15);
    expect(triangles).toBeLessThanOrEqual(registry[assetName].maxTriangles);
    expect(colors).toBe(true);
  });

  it('puts the handle in the paw when hanging and when raised to cheer', () => {
    for (const [grip, at] of [[HELD_GRIP, paw(0.19)], [RAISED_GRIP, paw(2.5)]] as const) {
      // The handle passes just in front of the paw (radius 0.1 m, centre z 0.007).
      expect(Math.abs(grip.x - at.x)).toBeLessThan(0.12);
      expect(grip.z - 0.007).toBeGreaterThan(0.1);
      expect(grip.z - 0.007).toBeLessThan(0.25);
      // The paw closes on the lower handle, a little above its end.
      expect(at.y - grip.y).toBeGreaterThan(0.03);
      expect(at.y - grip.y).toBeLessThan(0.2);
      // Leaning out, even the shortest tool's top clears the 0.46 m belly and head.
      expect(grip.lean).toBeLessThan(0);
      expect(grip.x + 0.45 * Math.sin(-grip.lean)).toBeGreaterThan(0.46);
    }
    // Clear of the ground at rest, and raised well above that for cheering.
    expect(HELD_GRIP.y).toBeGreaterThan(0.4);
    expect(RAISED_GRIP.y - HELD_GRIP.y).toBeGreaterThan(0.3);
  });
});
