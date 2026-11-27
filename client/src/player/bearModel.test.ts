import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { describe, expect, it } from 'vitest';
import { KIT_REGIONS, TEAM_KITS } from '../../../shared/teamKits';
import { FUR_COLOURS, LOOK_REGIONS } from '../../../shared/avatarLook';
import { paintRegions } from './bearModel';

// The committed bear is what players download: check its parts, region tags and budget.
const file = fileURLToPath(new URL('../../public/models/avatars/bear.glb', import.meta.url));
const blenderRegions = fileURLToPath(new URL('../../../assets/blender/sv_avatar.py', import.meta.url));

async function readBear() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(file);
  const parts: Record<string, { triangles: number; regions: Set<number>; minY: number; maxY: number; maxX: number }> = {};
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const primitive: Primitive = mesh.listPrimitives()[0];
    const position = primitive.getAttribute('POSITION')!, region = primitive.getAttribute('_REGION');
    expect(region, mesh.getName() + ' _REGION').not.toBeNull();
    const matrix = node.getWorldMatrix(), values: number[] = [];
    let minY = Infinity, maxY = -Infinity, maxX = 0;
    for (let i = 0; i < position.getCount(); i++) {
      const [x, y, z] = position.getElement(i, values);
      const wx = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
      const wy = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
      minY = Math.min(minY, wy); maxY = Math.max(maxY, wy); maxX = Math.max(maxX, Math.abs(wx));
    }
    const regions = new Set<number>();
    for (let i = 0; i < region!.getCount(); i++) regions.add(region!.getScalar(i));
    parts[mesh.getName()] = { triangles: (primitive.getIndices()?.getCount() ?? position.getCount()) / 3, regions, minY, maxY, maxX };
  }
  return parts;
}
const tag = (name: (typeof KIT_REGIONS)[number]) => KIT_REGIONS.indexOf(name) + 1;
const lookTag = (name: (typeof LOOK_REGIONS)[number]) => KIT_REGIONS.length + LOOK_REGIONS.indexOf(name) + 1;

describe('Blender bear model', () => {
  it('has every part with kit regions tagged in their places', async () => {
    const parts = await readBear();
    expect(Object.keys(parts).sort()).toEqual(['bear_arm', 'bear_body', 'bear_calf', 'bear_hat_beanie', 'bear_hat_bucket', 'bear_hat_cap', 'bear_polo', 'bear_thigh']);
    for (const { regions } of Object.values(parts)) {
      for (const value of regions) expect(Number.isInteger(value) && value >= 0 && value <= KIT_REGIONS.length + LOOK_REGIONS.length).toBe(true);
    }
    const has = (part: string, names: (typeof KIT_REGIONS)[number][]) =>
      expect([...parts[part].regions].sort()).toEqual(expect.arrayContaining(names.map(tag)));
    has('bear_body', ['shirt', 'sidePanel', 'collar', 'collarTrim', 'shorts', 'shortsTrim', 'number']);
    has('bear_polo', ['collar', 'collarTrim']);
    has('bear_arm', ['sleeves', 'cuff', 'cuffTrim']);
    has('bear_calf', ['socks', 'sockBand']);
    expect(parts.bear_body.regions.has(0)).toBe(true); // eyes and nose keep their colours
    // Fur and muzzle are painted from the player's fur colour on every part that shows them.
    for (const part of ['bear_body', 'bear_arm']) {
      expect(parts[part].regions.has(lookTag('fur')), part).toBe(true);
      expect(parts[part].regions.has(lookTag('muzzle')), part).toBe(true);
    }
    expect(parts.bear_thigh.regions.has(lookTag('fur'))).toBe(true);
    // Hats are painted in the club's prop colours: "cap" main, "number" accent, nothing fixed.
    for (const hat of ['bear_hat_cap', 'bear_hat_beanie', 'bear_hat_bucket']) {
      expect([...parts[hat].regions].sort((a, b) => a - b), hat).toEqual([tag('number'), tag('cap')]);
      // Sits on the head (top 1.775 m) and leaves room under the 2.1 m nameplate.
      expect(parts[hat].minY, hat).toBeGreaterThan(1.45);
      expect(parts[hat].maxY, hat).toBeLessThan(1.95);
    }
  });

  it('keeps the game joints and stays within the per-avatar budget', async () => {
    const parts = await readBear();
    // Avatar.tsx places the shorts' bottom 0.40 m above the model origin.
    expect(parts.bear_body.minY).toBeCloseTo(0.41, 1);
    expect(parts.bear_arm.maxY).toBeLessThan(0.1);
    expect(parts.bear_arm.minY).toBeGreaterThan(-0.35);
    expect(parts.bear_calf.minY).toBeGreaterThan(-0.27);
    const limbs = 2 * (parts.bear_arm.triangles + parts.bear_thigh.triangles + parts.bear_calf.triangles);
    const hat = Math.max(parts.bear_hat_cap.triangles, parts.bear_hat_beanie.triangles, parts.bear_hat_bucket.triangles);
    expect(parts.bear_body.triangles + parts.bear_polo.triangles + limbs + hat).toBeLessThanOrEqual(5500);
  });

  it('uses the same region order as the Blender scripts', async () => {
    const source = await readFile(blenderRegions, 'utf8');
    const list = /KIT_REGIONS = \(([^)]*)\)/s.exec(source)![1];
    expect([...list.matchAll(/"(\w+)"/g)].map(match => match[1])).toEqual([...KIT_REGIONS]);
    const look = /LOOK_REGIONS = \(([^)]*)\)/s.exec(source)![1];
    expect([...look.matchAll(/"(\w+)"/g)].map(match => match[1])).toEqual([...LOOK_REGIONS]);
  });

  it('paints tagged vertices in the kit and keeps the rest', () => {
    const source = new BufferGeometry();
    source.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    source.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
    source.setAttribute('color', new BufferAttribute(new Float32Array([0.5, 0.25, 0.1, 1, 1, 1, 1, 1, 1]), 3));
    source.setAttribute('_region', new BufferAttribute(new Float32Array([0, tag('shirt'), tag('number')]), 1));
    const kit = TEAM_KITS.tottenham;
    const painted = paintRegions(source, kit).getAttribute('color');
    [0.5, 0.25, 0.1].forEach((value, c) => expect(painted.getComponent(0, c)).toBeCloseTo(value, 6));
    const shirt = new Color(kit.shirt), number = new Color(kit.number);
    expect(painted.getX(1)).toBeCloseTo(shirt.r, 5);
    expect(painted.getZ(2)).toBeCloseTo(number.b, 5);
  });

  it('paints fur and muzzle from the chosen fur colour, honey by default', () => {
    const source = new BufferGeometry();
    source.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    source.setAttribute('normal', new BufferAttribute(new Float32Array(6), 3));
    source.setAttribute('color', new BufferAttribute(new Float32Array(6).fill(1), 3));
    source.setAttribute('_region', new BufferAttribute(new Float32Array([lookTag('fur'), lookTag('muzzle')]), 1));
    const honey = paintRegions(source, TEAM_KITS.liverpool).getAttribute('color');
    expect(honey.getX(0)).toBeCloseTo(new Color(FUR_COLOURS.honey.fur).r, 5);
    const cocoa = paintRegions(source, TEAM_KITS.liverpool, 'cocoa').getAttribute('color');
    expect(cocoa.getX(0)).toBeCloseTo(new Color(FUR_COLOURS.cocoa.fur).r, 5);
    expect(cocoa.getY(1)).toBeCloseTo(new Color(FUR_COLOURS.cocoa.muzzle).g, 5);
    // Batched avatars swap these per instance, so the vertices say which is which.
    expect(Array.from(paintRegions(source, TEAM_KITS.liverpool).getAttribute('lookRegion').array)).toEqual([1, 2]);
  });
});
