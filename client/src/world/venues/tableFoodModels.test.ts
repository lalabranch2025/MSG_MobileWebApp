import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { CHICKEN_SHOP } from '../../../../shared/chickenShop';
import { tableDepth, tableWidth } from '../../../../shared/venues';
import { CHICKEN_SHOP_CUSTOMERS } from './customers';
import { BOTTLE_MODEL, BOTTLE_SCALE, NPC_BOTTLE, NPC_TRAY_Z, ORDER_BOTTLE, ORDER_TRAY_Z, TRAY_MODELS, TRAY_SCALE, ciderColours } from './tableFoodModels';

// The committed GLBs are what players download; check them, at the scales the tables use,
// against the table tops so a rebuilt tray or bottle cannot hang off a table or into a glass.
const registry = JSON.parse(await readFile(fileURLToPath(new URL('../../../../assets/blender/assets.json', import.meta.url)), 'utf8'));
const publicFile = (url: string) => fileURLToPath(new URL(`../../../public${url}`, import.meta.url));

async function readModel(url: string, meshName: string, scale: number) {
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
    const [x, y, z] = p;
    for (let axis = 0; axis < 3; axis++) {
      const value = (matrix[axis] * x + matrix[4 + axis] * y + matrix[8 + axis] * z + matrix[12 + axis]) * scale;
      min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
    }
  }
  const triangles = (primitive.getIndices()?.getCount() ?? position.getCount()) / 3;
  return { min, max, triangles, colors: !!primitive.getAttribute('COLOR_0') };
}

const indoorTables = CHICKEN_SHOP.tables;
// Food sits on the top's north half; check it against the half-width and half-depth.
const onTop = (x: number, z: number, table: (typeof indoorTables)[number]) =>
  Math.abs(x) <= tableWidth(table) / 2 && Math.abs(z) <= tableDepth(table) / 2;

describe('chicken-shop table food models', () => {
  it.each(Object.entries(TRAY_MODELS))('%s tray fits where the code box was, on every table', async (name, { url, mesh }) => {
    const { min, max, triangles, colors } = await readModel(url, mesh, TRAY_SCALE);
    // The code box was 0.38 x 0.07 x 0.26 m with pieces up to 0.13 m; the tray may be a little deeper.
    expect(max[0] - min[0]).toBeLessThanOrEqual(0.4);
    expect(max[2] - min[2]).toBeLessThanOrEqual(0.3);
    expect(max[1]).toBeLessThanOrEqual(0.13);
    // It stands on the table top, not in it or above it.
    expect(Math.abs(min[1])).toBeLessThan(0.005);
    for (const table of indoorTables) {
      expect(onTop(min[0], ORDER_TRAY_Z + min[2], table) && onTop(max[0], ORDER_TRAY_Z + max[2], table), table.id).toBe(true);
    }
    expect(triangles).toBeLessThanOrEqual(registry[name === 'half' ? 'banban_chicken' : `${name}_chicken`].maxTriangles);
    expect(colors).toBe(true);
  });

  it('keeps the bottles on the table and clear of the tray', async () => {
    const tray = await readModel(TRAY_MODELS.fried.url, TRAY_MODELS.fried.mesh, TRAY_SCALE);
    const { min, max, triangles, colors } = await readModel(BOTTLE_MODEL.url, BOTTLE_MODEL.mesh, BOTTLE_SCALE);
    const radius = Math.max(-min[0], max[0], -min[2], max[2]);
    // About the code bottle's 0.30 m and 0.05 m radius.
    expect(max[1]).toBeGreaterThan(0.28);
    expect(max[1]).toBeLessThan(0.32);
    expect(radius).toBeLessThanOrEqual(0.05);
    expect(Math.abs(min[1])).toBeLessThan(0.005);
    for (const table of indoorTables) {
      expect(onTop(ORDER_BOTTLE.x + radius, ORDER_BOTTLE.z - radius, table), table.id).toBe(true);
    }
    // Beside the tray, on both sides.
    expect(ORDER_BOTTLE.x - radius).toBeGreaterThan(tray.max[0]);
    expect(-ORDER_BOTTLE.x + radius).toBeLessThan(tray.min[0]);
    expect(triangles).toBeLessThanOrEqual(registry.cola_bottle.maxTriangles);
    expect(colors).toBe(true);
  });

  it('fits the customer tables, which keep the tray north and the cola at the east end', async () => {
    const tray = await readModel(TRAY_MODELS.half.url, TRAY_MODELS.half.mesh, TRAY_SCALE);
    const bottle = await readModel(BOTTLE_MODEL.url, BOTTLE_MODEL.mesh, BOTTLE_SCALE);
    const radius = Math.max(-bottle.min[0], bottle.max[0]);
    for (const table of indoorTables.filter(item => CHICKEN_SHOP_CUSTOMERS[item.id])) {
      expect(onTop(tray.max[0], NPC_TRAY_Z + tray.min[2], table), table.id).toBe(true);
      expect(onTop(NPC_BOTTLE.x + radius, NPC_BOTTLE.z + radius, table), table.id).toBe(true);
    }
  });
});

describe('cider bottle colours', () => {
  // The cola model's palette (assets/blender/props/cola_bottle.py), linear RGB.
  const palette = [[0.016, 0.004, 0.002], [0.028, 0.007, 0.003], [0.5, 0.009, 0.009], [0.56, 0.011, 0.01],
    [0.94, 0.94, 0.93], [0.76, 0.84, 0.88]];
  const cola = new BufferGeometry();
  cola.setAttribute('position', new BufferAttribute(new Float32Array(palette.length * 3), 3));
  cola.setAttribute('color', new BufferAttribute(new Float32Array(palette.flat()), 3));

  it('turns the cola pale green and the red label and cap green', () => {
    const colour = ciderColours(cola).getAttribute('color');
    const rgb = (i: number) => [colour.getX(i), colour.getY(i), colour.getZ(i)];
    for (const i of [0, 1, 2, 3]) {
      const [r, g, b] = rgb(i);
      expect(g, `colour ${i}`).toBeGreaterThan(r);
      expect(g, `colour ${i}`).toBeGreaterThan(b);
    }
    // The liquid is light; the label stays a strong green.
    expect(rgb(0)[1]).toBeGreaterThan(0.5);
    expect(rgb(2)[1]).toBeLessThan(0.35);
    // White ribbons and clear plastic do not change, and the cola geometry is left alone.
    expect(rgb(4)).toEqual([0.94, 0.94, 0.93].map(value => Math.fround(value)));
    expect(rgb(5)).toEqual([0.76, 0.84, 0.88].map(value => Math.fround(value)));
    expect(cola.getAttribute('color').getX(2)).toBeCloseTo(0.5);
  });
});
