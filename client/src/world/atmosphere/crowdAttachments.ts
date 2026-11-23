import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLOT } from './crowdOutfits';
import { colouredBox } from './npcGeometry';

/**
 * Phase 2 silhouettes. Each attachment is drawn over the existing seated fan with
 * the fan's own instance matrix, palette and fade, so one InstancedMesh per
 * attachment covers every fan wearing it. Coordinates match `createFanGeometry`
 * (seated body centre 0.75 m, head centre 1.18 m, head top 1.325 m). The body and
 * head do not move between the resting and cheering models, so attachments work
 * in both poses.
 */
export type AttachmentKey = 'puffer' | 'hood' | 'coat' | 'suit' | 'scarf' | 'beanie' | 'cap' | 'flatCap' | 'bucket' | 'kidHead' | 'farHat';
export const NEAR_ATTACHMENTS: readonly AttachmentKey[] = ['puffer', 'hood', 'coat', 'suit', 'scarf', 'beanie', 'cap', 'flatCap', 'bucket', 'kidHead'];
export const FAR_ATTACHMENTS: readonly AttachmentKey[] = ['farHat'];
export const HATS: readonly AttachmentKey[] = ['beanie', 'cap', 'flatCap', 'bucket'];

type Box = readonly [x: number, y: number, z: number, w: number, h: number, d: number, slot: number, tone?: number, open?: boolean];
const FIXED_WHITE = '#f3f1ec';

const PARTS: Readonly<Record<AttachmentKey, readonly Box[]>> = {
  // A thicker shell with two quilting seams and an open zip that shows the shirt (accent) underneath.
  // Deep enough (front at 0.185 m) to cover the base model's chest band, so only the zip shows the shirt.
  puffer: [
    [0, 0.76, 0, 0.48, 0.5, 0.37, SLOT.shirt, 1, true],
    [0, 0.65, 0, 0.485, 0.025, 0.375, SLOT.shirt, 0.62],
    [0, 0.86, 0, 0.485, 0.025, 0.375, SLOT.shirt, 0.62],
    [0, 0.75, 0.188, 0.085, 0.44, 0.012, SLOT.accent],
    [0, 1.0, 0, 0.34, 0.07, 0.3, SLOT.shirt, 0.85, true],
  ],
  hood: [[0, 1.02, -0.15, 0.3, 0.17, 0.1, SLOT.shirt, 0.9]],
  // Turned-up collar and a coat front falling over the lap.
  coat: [
    [0, 1.0, 0, 0.35, 0.11, 0.3, SLOT.shirt, 0.82, true],
    [0, 0.585, 0.17, 0.45, 0.045, 0.37, SLOT.shirt, 0.92],
  ],
  suit: [
    [0, 0.985, 0.07, 0.2, 0.06, 0.14, -1],
    [0, 0.83, 0.128, 0.05, 0.26, 0.012, SLOT.club],
  ],
  scarf: [
    [0, 1.0, 0, 0.35, 0.08, 0.3, SLOT.scarf, 1, true],
    [0.09, 0.82, 0.138, 0.09, 0.3, 0.03, SLOT.scarf],
    [0.09, 0.74, 0.155, 0.093, 0.05, 0.01, SLOT.scarfAccent],
  ],
  beanie: [
    [0, 1.37, 0, 0.3, 0.13, 0.28, SLOT.hat, 1, true],
    [0, 1.315, 0, 0.31, 0.05, 0.29, SLOT.hatAccent, 1, true],
  ],
  cap: [
    [0, 1.355, 0, 0.29, 0.07, 0.27, SLOT.hat, 1, true],
    [0, 1.33, 0.17, 0.22, 0.025, 0.12, SLOT.hat, 0.8],
  ],
  flatCap: [[0, 1.35, 0.02, 0.3, 0.06, 0.31, SLOT.hat, 1, true]],
  bucket: [
    [0, 1.365, 0, 0.34, 0.09, 0.33, SLOT.hat, 1, true],
    [0, 1.335, 0, 0.345, 0.025, 0.335, SLOT.hatAccent, 1, true],
  ],
  // Children have a larger head in proportion to their 0.72-scale body.
  kidHead: [
    [0, 1.19, 0.01, 0.32, 0.34, 0.29, SLOT.skin, 1, true],
    [0, 1.38, -0.015, 0.34, 0.05, 0.3, SLOT.hair, 1, true],
  ],
  // Distant fans keep only the hat's height above the head.
  farHat: [[0, 1.37, 0, 0.29, 0.1, 0.27, SLOT.hat, 1, true]],
};

export function createAttachmentGeometry(key: AttachmentKey): BufferGeometry {
  const parts = PARTS[key].map(([x, y, z, w, h, d, slot, tone = 1, open = false]) =>
    colouredBox(w, h, d, slot < 0 ? FIXED_WHITE : '#ffffff', open, slot, tone).translate(x, y, z));
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}
