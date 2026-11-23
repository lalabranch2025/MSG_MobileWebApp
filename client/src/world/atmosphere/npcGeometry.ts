import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLOT } from './crowdOutfits';

/**
 * An indexed box (24 shared vertices instead of 36) with a flat vertex colour.
 * `open` drops the downward face where a part rests on a seat, the floor or
 * another part, so thousands of instanced fans skip triangles nobody can see.
 */
export function colouredBox(width: number, height: number, depth: number, shade: string, open = false, slot?: number, tone = 1) {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.deleteAttribute('uv');
  // BoxGeometry faces are +x, -x, +y, -y, +z, -z with six indices each.
  if (open) geometry.setIndex(Array.from(geometry.index!.array).filter((_, i) => i < 18 || i >= 24));
  geometry.clearGroups();
  const color = new Color(shade), values = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < values.length; i += 3) { values[i] = color.r; values[i + 1] = color.g; values[i + 2] = color.b; }
  geometry.setAttribute('color', new BufferAttribute(values, 3));
  // Crowd fans recolour each slot per person in the shader; -1 keeps this vertex colour.
  // `crowdShade` darkens a slot colour for seams and brims without spending another slot.
  if (slot !== undefined) {
    geometry.setAttribute('crowdSlot', new BufferAttribute(new Float32Array(values.length / 3).fill(slot), 1));
    geometry.setAttribute('crowdShade', new BufferAttribute(new Float32Array(values.length / 3).fill(tone), 1));
  }
  return geometry;
}

/** One low-poly mesh per fan, with no per-limb frame callbacks or DOM label. */
export function createFanGeometry(seated = false, shirt = '#b33241', raised = false, distant = false,
  celebration: 'scarf' | 'flag' = 'scarf', scarf = '#f1dfbf') {
  const parts: BufferGeometry[] = [];
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, shade: string, open = false, slot = -1) {
    parts.push(colouredBox(width, height, depth, shade, open, slot).translate(x, y, z));
  }
  const bodyY = seated ? 0.75 : 0.99;
  box(0, bodyY, 0, 0.43, 0.49, 0.25, shirt, true, SLOT.shirt);
  box(0, bodyY + 0.43, 0.01, 0.27, 0.29, 0.25, '#d4a17d', true, SLOT.skin);
  if (!distant) {
    box(0, bodyY + 0.58, -0.015, 0.29, 0.07, 0.26, '#443c38', true, SLOT.hair);
    box(0, bodyY + 0.19, 0.15, 0.45, 0.075, 0.055, '#e4d5ba', true, SLOT.accent);
  }
  if (distant) box(0, 0.29, 0.17, 0.36, 0.47, 0.43, '#273646', true, SLOT.trousers);
  for (const side of [-1, 1]) {
    if (!distant || raised) box(side * 0.29, bodyY + (raised ? 0.3 : -0.04), seated ? 0.09 : 0, 0.12, raised ? 0.52 : 0.43, 0.14, shirt, false, SLOT.sleeve);
    if (!distant) box(side * 0.29, bodyY + (raised ? 0.61 : -0.25), seated ? 0.09 : 0, 0.115, 0.12, 0.13, '#d4a17d', false, SLOT.skin);
    if (distant) continue;
    if (seated) {
      box(side * 0.12, 0.47, 0.14, 0.17, 0.18, 0.47, '#273646', true, SLOT.trousers);
      box(side * 0.12, 0.26, 0.31, 0.16, 0.35, 0.17, '#273646', false, SLOT.trousers);
      box(side * 0.12, 0.075, 0.36, 0.18, 0.12, 0.28, '#222b35', true, SLOT.shoes);
    } else {
      box(side * 0.12, 0.42, 0, 0.17, 0.65, 0.2, '#273646', true, SLOT.trousers);
      box(side * 0.12, 0.075, 0.035, 0.19, 0.13, 0.3, '#222b35', true, SLOT.shoes);
    }
  }
  if (raised && celebration === 'flag') {
    // A small hand-held pennant keeps United's ritual distinct at both detail levels.
    box(0.29, bodyY + 0.66, 0.1, 0.035, 0.72, 0.035, '#ddd3bc');
    box(0.47, bodyY + 0.89, 0.1, 0.35, 0.24, 0.035, '#b62435', false, SLOT.club);
    box(0.47, bodyY + 0.89, 0.122, 0.10, 0.13, 0.015, '#ead395', false, SLOT.accent);
  } else if (raised) box(0, bodyY + 0.65, 0.1, 0.83, 0.11, 0.08, scarf, false, SLOT.accent);
  const result = mergeGeometries(parts)!; parts.forEach(part => part.dispose());
  result.computeBoundingSphere(); return result;
}

export const noNpcRaycast = () => undefined;
export function instanceTransform() {
  const matrix = new Matrix4(), rotation = new Quaternion(), position = new Vector3(), scale = new Vector3();
  const axis = new Vector3(0, 1, 0);
  return (x: number, y: number, z: number, yaw: number, size = 1, height = size, depth = size) =>
    matrix.compose(position.set(x, y, z), rotation.setFromAxisAngle(axis, yaw), scale.set(size, height, depth));
}
