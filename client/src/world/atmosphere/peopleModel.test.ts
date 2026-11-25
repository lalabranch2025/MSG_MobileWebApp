import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Box3, BufferAttribute, BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { CREW_ROLES } from '../../../../shared/stadiumCrew';
import { getDecorativeCrowdPoints } from '../stadiums/decorativeStands';
import { createCrewArm, createCrewProp, createCrewShin, createCrewThigh, createCrewTorso, ROLE_PROP } from './crewGeometry';
import { crowdTeams, dressFan, SLOT } from './crowdOutfits';
import { createRigPartGeometry, PAIRED, RIG_PART_KEYS, RIG_PARTS, rigPartsFor } from './crowdRigParts';
import { createFanGeometry } from './npcGeometry';
import { PEOPLE_HEAD_SCALE, PEOPLE_MESHES, prepareCrowdAttributes, type PeopleMesh } from './peopleModel';
import type { CrowdSlot } from './npcVisibility';

// The committed file is what players download: check its parts against the code models they replace.
const file = fileURLToPath(new URL('../../../public/models/people/matchday.glb', import.meta.url));

async function readPeople() {
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const document = await io.read(file);
  const meshes: Record<string, BufferGeometry> = {};
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    expect(node.getWorldMatrix(), mesh.getName()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const primitive = mesh.listPrimitives()[0], geometry = new BufferGeometry();
    const copy = (name: string, size: number, semantic: string) => {
      const accessor = primitive.getAttribute(semantic);
      if (!accessor) return;
      const values = new Float32Array(accessor.getCount() * size), element: number[] = [];
      for (let i = 0; i < accessor.getCount(); i++) accessor.getElement(i, element).slice(0, size).forEach((v, c) => { values[i * size + c] = v; });
      geometry.setAttribute(name, new BufferAttribute(values, size));
    };
    copy('position', 3, 'POSITION'); copy('color', 3, 'COLOR_0'); copy('_slot', 1, '_SLOT');
    geometry.setIndex(new BufferAttribute(Uint32Array.from(primitive.getIndices()!.getArray()!), 1));
    meshes[mesh.getName()] = prepareCrowdAttributes(geometry);
  }
  return meshes as Record<PeopleMesh, BufferGeometry>;
}
const triangles = (geometry: BufferGeometry) => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;
const box = (geometry: BufferGeometry) => new Box3().setFromBufferAttribute(geometry.getAttribute('position') as BufferAttribute);

interface FrameSlack {
  /** Allowed difference on every side, in metres. */
  tolerance?: number;
  /** Extra room below: the torso's hips, the head's neck and the thigh's knee cap hang under their joints. */
  below?: number;
  /** Extra room outwards on every other side: the crew torso carries the bigger head. */
  grow?: number;
}

/** Each side of the Blender part stays within the slack of the code part it replaces. */
function expectSameFrame(name: string, model: BufferGeometry, code: BufferGeometry, { tolerance = 0.06, below = 0, grow = 0 }: FrameSlack = {}) {
  const a = box(model), b = box(code);
  for (const axis of ['x', 'y', 'z'] as const) {
    const lower = b.min[axis] - a.min[axis], upper = a.max[axis] - b.max[axis];
    expect(Math.abs(lower) <= tolerance || (lower > 0 && lower <= tolerance + (axis === 'y' ? below : grow)), `${name} min ${axis} (${lower.toFixed(3)})`).toBe(true);
    expect(Math.abs(upper) <= tolerance || (upper > 0 && upper <= tolerance + grow), `${name} max ${axis} (${upper.toFixed(3)})`).toBe(true);
  }
}

describe('Blender matchday people', () => {
  it('has every part the game loads', async () => {
    const meshes = await readPeople();
    expect(Object.keys(meshes).sort()).toEqual([...PEOPLE_MESHES].sort());
  });

  it('keeps every crew and nearby-fan part in the joint frame of its code model', async () => {
    const meshes = await readPeople();
    for (const role of CREW_ROLES) {
      expectSameFrame(`torso ${role}`, meshes[`crew_torso_${role}`], createCrewTorso(role), { below: 0.07, grow: 0.17 });
      expectSameFrame(`arm ${role}`, meshes[`crew_arm_${role}`], createCrewArm(role));
    }
    expectSameFrame('crew thigh', meshes.crew_thigh, createCrewThigh(), { below: 0.02 });
    expectSameFrame('crew shin', meshes.crew_shin, createCrewShin());
    for (const prop of ['camera', 'tripod', 'ball', 'tray'] as const) expectSameFrame(prop, meshes[`crew_prop_${prop}`], createCrewProp(prop));
    for (const key of RIG_PART_KEYS) {
      // Head-frame parts are drawn PEOPLE_HEAD_SCALE times the code head about the neck joint.
      const code = createRigPartGeometry(key);
      if (RIG_PARTS[key].frame === 'head') code.scale(PEOPLE_HEAD_SCALE, PEOPLE_HEAD_SCALE, PEOPLE_HEAD_SCALE);
      // The code torso's chest band stands 5 cm proud; the Blender trim follows the chest.
      expectSameFrame(key, meshes[`crowd_${key}`], code, key === 'torso' ? { tolerance: 0.065, below: 0.07 }
        : key === 'head' ? { below: 0.1 } : {});
    }
    expectSameFrame('far rest', meshes.fan_far_rest, createFanGeometry(true, '#b33241', false, true));
    expectSameFrame('far scarf', meshes.fan_far_cheer_scarf, createFanGeometry(true, '#b33241', true, true, 'scarf'));
    expectSameFrame('far flag', meshes.fan_far_cheer_flag, createFanGeometry(true, '#b33241', true, true, 'flag'));
  });

  it('colours crowd parts from the per-fan palette slots and crew parts from fixed colours', async () => {
    const meshes = await readPeople();
    const slots = (name: PeopleMesh) => new Set(Array.from(meshes[name].getAttribute('crowdSlot')?.array ?? []));
    const slotValues = new Set<number>([-1, ...Object.values(SLOT)]);
    for (const name of PEOPLE_MESHES) {
      const crowd = !name.startsWith('crew_');
      expect(!!meshes[name].getAttribute('crowdSlot'), name).toBe(crowd);
      if (!crowd) continue;
      for (const value of slots(name)) expect(slotValues.has(value), `${name} slot ${value}`).toBe(true);
      const shade = meshes[name].getAttribute('crowdShade');
      for (let i = 0; i < shade.count; i++) expect(shade.getX(i)).toBeGreaterThan(0.5);
    }
    expect([...slots('crowd_torso')].sort()).toEqual([SLOT.shirt, SLOT.accent, SLOT.trousers].sort());
    // Eyes keep their fixed ink colour (-1).
    expect([...slots('crowd_head')].sort()).toEqual([-1, SLOT.skin, SLOT.hair].sort());
    expect([...slots('crowd_arm')].sort()).toEqual([SLOT.sleeve, SLOT.skin].sort());
    expect([...slots('crowd_shin')].sort()).toEqual([SLOT.trousers, SLOT.shoes].sort());
    expect([...slots('fan_far_rest')].sort()).toEqual([SLOT.shirt, SLOT.trousers, SLOT.skin].sort());
  });

  it('stays within the per-person triangle budgets', async () => {
    const meshes = await readPeople();
    // Distant fans are repeated thousands of times.
    expect(triangles(meshes.fan_far_rest)).toBeLessThanOrEqual(40);
    expect(triangles(meshes.fan_far_cheer_scarf)).toBeLessThanOrEqual(96);
    expect(triangles(meshes.fan_far_cheer_flag)).toBeLessThanOrEqual(96);
    for (const role of CREW_ROLES) {
      const prop = ROLE_PROP[role];
      const crew = triangles(meshes[`crew_torso_${role}`]) + 2 * (triangles(meshes[`crew_arm_${role}`])
        + triangles(meshes.crew_thigh) + triangles(meshes.crew_shin)) + (prop ? triangles(meshes[`crew_prop_${prop}`]) : 0);
      expect(crew, role).toBeLessThanOrEqual(1500);
    }
    // Every nearby fan the four grounds dress, with all of its parts (hidden props included).
    let worst = 0;
    for (const id of ['anfield', 'old-trafford', 'emirates', 'tottenham']) {
      const stadium = getStadium(id), seed = getStadiumAtmosphere(id)!.seed, teams = crowdTeams(stadium);
      const celebration = id === 'old-trafford' ? 'flag' : 'scarf';
      const points: CrowdSlot[] = [...stadium.layout.seats.filter(seat => seat.terraceId)
        .map(seat => ({ id: seat.id, seatId: seat.id, x: seat.x, y: 0, z: seat.z, yaw: seat.yaw })), ...getDecorativeCrowdPoints(stadium)];
      for (const point of points) {
        const parts = rigPartsFor(dressFan(point, stadium, teams, seed), celebration);
        worst = Math.max(worst, parts.reduce((sum, key) => sum + triangles(meshes[`crowd_${key}`]) * (PAIRED.has(key) ? 2 : 1), 0));
      }
    }
    expect(worst).toBeLessThanOrEqual(600);
  });
});
