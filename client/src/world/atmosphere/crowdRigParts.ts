import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AttachmentKey } from './crowdAttachments';
import { SLOT } from './crowdOutfits';
import { colouredBox } from './npcGeometry';
import { peoplePart, type PeopleFile } from './peopleModel';

/**
 * Phase 3: nearby fans are drawn as jointed parts on the crew rig instead of a
 * baked seated mesh. Each part is authored in its joint's frame (see CREW_RIG):
 * torso at the hips, head at the neck (0.49 m above the hips), arms at the
 * shoulders, thighs at the hips and shins at the knees. Seated, the hips sit
 * 0.5 m above the floor, so a torso coordinate equals the baked model's height
 * minus 0.5 m and a head coordinate equals it minus 0.99 m.
 */
export type RigFrame = 'torsoW' | 'torso' | 'head' | 'arm' | 'armR' | 'thigh' | 'shin' | 'lap';
export type RigPartKey = 'torso' | 'head' | 'arm' | 'thigh' | 'shin'
  | 'puffer' | 'hood' | 'coat' | 'coatLap' | 'suit' | 'scarf' | 'beanie' | 'cap' | 'flatCap' | 'bucket'
  | 'phone' | 'cup' | 'heldScarf' | 'pennant';

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number, slot: number, tone?: number, open?: boolean, fixed?: string];
interface RigPart { frame: RigFrame; boxes: readonly Box[] }

export const RIG_PARTS: Readonly<Record<RigPartKey, RigPart>> = {
  torso: { frame: 'torsoW', boxes: [
    [0, 0.245, 0, 0.43, 0.49, 0.25, SLOT.shirt, 1, true],
    [0, 0.44, 0.15, 0.45, 0.075, 0.055, SLOT.accent, 1, true],
  ] },
  head: { frame: 'head', boxes: [
    [0, 0.19, 0.01, 0.27, 0.29, 0.25, SLOT.skin, 1, true],
    [0, 0.34, -0.015, 0.29, 0.07, 0.26, SLOT.hair, 1, true],
  ] },
  arm: { frame: 'arm', boxes: [
    [0, -0.215, 0, 0.12, 0.43, 0.14, SLOT.sleeve],
    [0, -0.43, 0.005, 0.115, 0.12, 0.13, SLOT.skin],
  ] },
  thigh: { frame: 'thigh', boxes: [[0, -0.17, 0, 0.17, 0.34, 0.2, SLOT.trousers]] },
  shin: { frame: 'shin', boxes: [
    [0, -0.165, 0, 0.165, 0.33, 0.19, SLOT.trousers],
    [0, -0.34, 0.035, 0.19, 0.13, 0.3, SLOT.shoes, 1, true],
  ] },
  puffer: { frame: 'torsoW', boxes: [
    [0, 0.26, 0, 0.48, 0.5, 0.37, SLOT.shirt, 1, true],
    [0, 0.15, 0, 0.485, 0.025, 0.375, SLOT.shirt, 0.62],
    [0, 0.36, 0, 0.485, 0.025, 0.375, SLOT.shirt, 0.62],
    [0, 0.25, 0.188, 0.085, 0.44, 0.012, SLOT.accent],
    [0, 0.5, 0, 0.34, 0.07, 0.3, SLOT.shirt, 0.85, true],
  ] },
  hood: { frame: 'torsoW', boxes: [[0, 0.52, -0.15, 0.3, 0.17, 0.1, SLOT.shirt, 0.9]] },
  coat: { frame: 'torsoW', boxes: [[0, 0.5, 0, 0.35, 0.11, 0.3, SLOT.shirt, 0.82, true]] },
  // The coat front lies along the thighs: over the lap when seated, hanging when standing.
  coatLap: { frame: 'lap', boxes: [[0, -0.17, 0.125, 0.45, 0.37, 0.045, SLOT.shirt, 0.92]] },
  suit: { frame: 'torsoW', boxes: [
    [0, 0.485, 0.07, 0.2, 0.06, 0.14, -1, 1, false, '#f3f1ec'],
    [0, 0.33, 0.128, 0.05, 0.26, 0.012, SLOT.club],
  ] },
  scarf: { frame: 'torsoW', boxes: [
    [0, 0.5, 0, 0.35, 0.08, 0.3, SLOT.scarf, 1, true],
    [0.09, 0.32, 0.138, 0.09, 0.3, 0.03, SLOT.scarf],
    [0.09, 0.24, 0.155, 0.093, 0.05, 0.01, SLOT.scarfAccent],
  ] },
  beanie: { frame: 'head', boxes: [
    [0, 0.38, 0, 0.3, 0.13, 0.28, SLOT.hat, 1, true],
    [0, 0.325, 0, 0.31, 0.05, 0.29, SLOT.hatAccent, 1, true],
  ] },
  cap: { frame: 'head', boxes: [
    [0, 0.365, 0, 0.29, 0.07, 0.27, SLOT.hat, 1, true],
    [0, 0.34, 0.17, 0.22, 0.025, 0.12, SLOT.hat, 0.8],
  ] },
  flatCap: { frame: 'head', boxes: [[0, 0.36, 0.02, 0.3, 0.06, 0.31, SLOT.hat, 1, true]] },
  bucket: { frame: 'head', boxes: [
    [0, 0.375, 0, 0.34, 0.09, 0.33, SLOT.hat, 1, true],
    [0, 0.345, 0, 0.345, 0.025, 0.335, SLOT.hatAccent, 1, true],
  ] },
  phone: { frame: 'armR', boxes: [[0, -0.5, 0.07, 0.075, 0.15, 0.02, -1, 1, false, '#17191d']] },
  cup: { frame: 'armR', boxes: [
    [0, -0.47, 0.08, 0.085, 0.13, 0.085, -1, 1, false, '#f2efe6'],
    [0, -0.4, 0.08, 0.09, 0.015, 0.09, SLOT.club],
  ] },
  // Held overhead with both hands at kickoff and during celebrations.
  heldScarf: { frame: 'torso', boxes: [
    [0, 1.08, 0.12, 0.98, 0.12, 0.05, SLOT.scarf],
    [0, 1.08, 0.148, 0.22, 0.125, 0.01, SLOT.scarfAccent],
  ] },
  // Old Trafford's small two-colour pennant, held in the right hand.
  pennant: { frame: 'armR', boxes: [
    [0, -0.85, 0, 0.03, 0.95, 0.03, -1, 1, false, '#ddd3bc'],
    [0, -1.15, 0.14, 0.02, 0.3, 0.24, SLOT.club],
    [0, -1.15, 0.38, 0.02, 0.3, 0.24, SLOT.scarfAccent],
  ] },
};
export const RIG_PART_KEYS = Object.keys(RIG_PARTS) as RigPartKey[];
/** Parts drawn on both sides of the body. */
export const PAIRED: ReadonlySet<RigPartKey> = new Set(['arm', 'thigh', 'shin']);

/** Attachments of the baked model that become rig parts; the child's larger head is a head-frame scale instead. */
export const RIG_ATTACHMENT: Partial<Record<AttachmentKey, RigPartKey[]>> = {
  puffer: ['puffer'], hood: ['hood'], coat: ['coat', 'coatLap'], suit: ['suit'], scarf: ['scarf'],
  beanie: ['beanie'], cap: ['cap'], flatCap: ['flatCap'], bucket: ['bucket'],
};

/** Parts one nearby fan is drawn with; phone, cup and the held scarf or pennant hide until a pose shows them. */
export function rigPartsFor(look: { outfit: string; attachments: readonly AttachmentKey[] }, celebration: 'scarf' | 'flag'): RigPartKey[] {
  const keys: RigPartKey[] = ['torso', 'head', 'arm', 'thigh', 'shin', 'phone', 'cup',
    ...look.attachments.flatMap(key => RIG_ATTACHMENT[key] ?? [])];
  if (look.outfit === 'scarf') keys.push(celebration === 'flag' ? 'pennant' : 'heldScarf');
  return keys;
}

/** The Blender part (`crowd_<key>`, same frame and slots) once loaded, otherwise the boxes above. */
export function createRigPartGeometry(key: RigPartKey, file?: PeopleFile | null): BufferGeometry {
  if (file) return peoplePart(file, `crowd_${key}`);
  const parts = RIG_PARTS[key].boxes.map(([x, y, z, w, h, d, slot, tone = 1, open = false, fixed]) =>
    colouredBox(w, h, d, fixed ?? '#ffffff', open, slot, tone).translate(x, y, z));
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}
