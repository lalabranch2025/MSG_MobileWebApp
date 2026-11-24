import { BufferAttribute, Color, Euler, Matrix4, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CrewRole } from '../../../../shared/stadiumCrew';
import { colouredBox } from './npcGeometry';
import { peoplePart, type PeopleFile } from './peopleModel';

/**
 * Rig contract for the matchday crew. Each body part is a rigid mesh whose origin
 * is its joint, so a pose is a handful of joint angles and every part stays an
 * InstancedMesh. A later Blender model keeps these part names and pivots
 * (torso origin at the hips, arm at the shoulder, thigh at the hip, shin at the
 * knee) and replaces only the geometry. Each factory takes the Blender people file
 * (peopleModel.ts) when it has loaded and falls back to the code model.
 */
export const CREW_RIG = {
  hipY: 0.745,
  hipX: 0.12,
  shoulderX: 0.29,
  /** Shoulder height above the hip joint. */
  shoulderY: 0.425,
  thigh: 0.34,
  /** Tripod pan pivot in front of a camera operator. */
  tripodZ: 0.6,
} as const;

export type CrewProp = 'camera' | 'tripod' | 'ball' | 'tray';
export const ROLE_PROP: Readonly<Record<CrewRole, CrewProp | null>> = {
  steward: null, photographer: 'camera', camera: 'tripod', ballkid: 'ball', vendor: 'tray',
};

type V3 = readonly [number, number, number];
interface Part { at: V3; size: V3; color: string; sphere?: boolean; rotation?: V3 }

const SKIN = '#d4a17d', HAIR = '#443c38', TROUSERS = '#252c36', SHOE = '#171a1f';

function build(parts: readonly Part[]) {
  const matrix = new Matrix4(), rotation = new Quaternion(), euler = new Euler();
  const geometries = parts.map(part => {
    // Indexed parts share corner vertices, like the crowd fans.
    const geometry = part.sphere ? new SphereGeometry(0.5, 10, 7) : colouredBox(1, 1, 1, part.color);
    if (part.sphere) {
      geometry.deleteAttribute('uv');
      const color = new Color(part.color), values = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < values.length; i += 3) { values[i] = color.r; values[i + 1] = color.g; values[i + 2] = color.b; }
      geometry.setAttribute('color', new BufferAttribute(values, 3));
    }
    rotation.setFromEuler(euler.set(...(part.rotation ?? [0, 0, 0])));
    return geometry.applyMatrix4(matrix.compose(new Vector3(...part.at), rotation, new Vector3(...part.size)));
  });
  const merged = mergeGeometries(geometries)!;
  geometries.forEach(geometry => geometry.dispose());
  merged.computeBoundingSphere();
  return merged;
}

const LOOK: Readonly<Record<CrewRole, { sleeve: string; torso: Part[] }>> = {
  // Hi-vis tabard with reflective bands over a dark jacket.
  steward: { sleeve: '#27313f', torso: [
    { at: [0, 0.245, 0], size: [0.43, 0.49, 0.25], color: '#27313f' },
    { at: [0, 0.25, 0], size: [0.45, 0.43, 0.27], color: '#d3df3b' },
    { at: [0, 0.13, 0], size: [0.455, 0.035, 0.275], color: '#e8ebe4' },
    { at: [0, 0.31, 0], size: [0.455, 0.035, 0.275], color: '#e8ebe4' },
    { at: [0, 0.83, -0.015], size: [0.29, 0.07, 0.26], color: HAIR },
  ] },
  // Numbered pitch-side bib and a dark cap.
  photographer: { sleeve: '#3b4048', torso: [
    { at: [0, 0.245, 0], size: [0.43, 0.49, 0.25], color: '#3b4048' },
    { at: [0, 0.25, 0], size: [0.44, 0.42, 0.27], color: '#e5822e' },
    { at: [0, 0.29, 0.138], size: [0.15, 0.11, 0.01], color: '#f3eee3' },
    { at: [0, 0.835, 0], size: [0.29, 0.08, 0.27], color: '#1c2026' },
    { at: [0, 0.8, 0.17], size: [0.22, 0.025, 0.13], color: '#1c2026' },
  ] },
  // All-black broadcast kit with a headset.
  camera: { sleeve: '#22262c', torso: [
    { at: [0, 0.245, 0], size: [0.43, 0.49, 0.25], color: '#22262c' },
    { at: [0, 0.83, -0.015], size: [0.29, 0.07, 0.26], color: HAIR },
    { at: [0, 0.86, 0], size: [0.31, 0.035, 0.06], color: '#15181c' },
    { at: [-0.15, 0.7, 0], size: [0.05, 0.11, 0.11], color: '#15181c' },
    { at: [0.15, 0.7, 0], size: [0.05, 0.11, 0.11], color: '#15181c' },
  ] },
  // Club tracksuit with white side stripes.
  ballkid: { sleeve: '#2f4766', torso: [
    { at: [0, 0.245, 0], size: [0.43, 0.49, 0.25], color: '#2f4766' },
    { at: [-0.218, 0.245, 0], size: [0.012, 0.47, 0.05], color: '#e8ecef' },
    { at: [0.218, 0.245, 0], size: [0.012, 0.47, 0.05], color: '#e8ecef' },
    { at: [0, 0.47, 0], size: [0.3, 0.05, 0.27], color: '#e8ecef' },
    { at: [0, 0.83, -0.015], size: [0.29, 0.07, 0.26], color: HAIR },
  ] },
  // White shirt, red apron and a paper cap.
  vendor: { sleeve: '#ece5d6', torso: [
    { at: [0, 0.245, 0], size: [0.43, 0.49, 0.25], color: '#ece5d6' },
    { at: [0, 0.18, 0.13], size: [0.38, 0.4, 0.02], color: '#b6463b' },
    { at: [0, 0.85, 0], size: [0.28, 0.08, 0.25], color: '#f4f1e8' },
    { at: [0, 0.82, 0], size: [0.285, 0.03, 0.255], color: '#b6463b' },
  ] },
};

export function createCrewTorso(role: CrewRole, file?: PeopleFile | null) {
  if (file) return peoplePart(file, `crew_torso_${role}`);
  return build([...LOOK[role].torso, { at: [0, 0.675, 0.01], size: [0.27, 0.29, 0.25], color: SKIN }]);
}

/** One arm, hanging from the shoulder; the left and right arms share it. */
export function createCrewArm(role: CrewRole, file?: PeopleFile | null) {
  if (file) return peoplePart(file, `crew_arm_${role}`);
  return build([
    { at: [0, -0.215, 0], size: [0.12, 0.43, 0.14], color: LOOK[role].sleeve },
    { at: [0, -0.43, 0.005], size: [0.115, 0.12, 0.13], color: SKIN },
  ]);
}

export function createCrewThigh(file?: PeopleFile | null) {
  if (file) return peoplePart(file, 'crew_thigh');
  return build([{ at: [0, -0.17, 0], size: [0.17, 0.34, 0.2], color: TROUSERS }]);
}

export function createCrewShin(file?: PeopleFile | null) {
  if (file) return peoplePart(file, 'crew_shin');
  return build([
    { at: [0, -0.165, 0], size: [0.165, 0.33, 0.19], color: TROUSERS },
    { at: [0, -0.34, 0.035], size: [0.19, 0.13, 0.3], color: SHOE },
  ]);
}

const tray: Part[] = [{ at: [0, 0.2, 0.36], size: [0.5, 0.035, 0.32], color: '#7a5434' }];
for (const [i, x] of [-0.17, 0, 0.17].entries()) for (const z of [0.28, 0.43]) {
  const pie = (i + (z > 0.3 ? 1 : 0)) % 3 === 0;
  tray.push({ at: [x, pie ? 0.235 : 0.27, z], size: pie ? [0.11, 0.035, 0.11] : [0.075, 0.1, 0.075], color: pie ? '#d9a75c' : '#f3efe4' });
  if (!pie) tray.push({ at: [x, 0.325, z], size: [0.08, 0.015, 0.08], color: '#b6463b' });
}

/** Props are authored in the frame they follow: torso for hand-held items, tripod pivot for the broadcast camera. */
export function createCrewProp(prop: CrewProp, file?: PeopleFile | null) {
  if (file) return peoplePart(file, `crew_prop_${prop}`);
  if (prop === 'camera') return build([
    { at: [0, 0.63, 0.4], size: [0.17, 0.13, 0.11], color: '#17191c' },
    { at: [0, 0.62, 0.6], size: [0.1, 0.1, 0.32], color: '#e6e2d8' },
    { at: [0, 0.62, 0.78], size: [0.12, 0.12, 0.05], color: '#2b2f35' },
  ]);
  if (prop === 'tripod') return build([
    { at: [0, 0.58, -0.1], size: [0.035, 1.18, 0.035], color: '#2a2d31', rotation: [-0.2, 0, 0] },
    { at: [-0.1, 0.58, 0.06], size: [0.035, 1.18, 0.035], color: '#2a2d31', rotation: [0.12, 0, 0.18] },
    { at: [0.1, 0.58, 0.06], size: [0.035, 1.18, 0.035], color: '#2a2d31', rotation: [0.12, 0, -0.18] },
    { at: [0, 1.18, 0], size: [0.14, 0.08, 0.14], color: '#2a2d31' },
    { at: [0, 1.33, 0.02], size: [0.26, 0.24, 0.48], color: '#1b1e22' },
    { at: [0, 1.33, 0.33], size: [0.15, 0.15, 0.18], color: '#2d3238' },
    { at: [-0.17, 1.38, -0.15], size: [0.08, 0.09, 0.12], color: '#1b1e22' },
    { at: [0, 1.47, 0.02], size: [0.05, 0.04, 0.3], color: '#b6463b' },
  ]);
  if (prop === 'ball') return build([{ at: [0.32, 0.1, 0.06], size: [0.22, 0.22, 0.22], color: '#f1f1ec', sphere: true }]);
  return build(tray);
}
