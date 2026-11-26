import { BoxGeometry, BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEFAULT_FUR, FUR_COLOURS, type Fur } from '../../../shared/avatarLook';
import { LOOK_REGION, LOOK_REGION_FUR, LOOK_REGION_MUZZLE } from './avatarFur';

type Point = [number, number, number];
type Part = { at: Point; size: Point; color: string; square?: boolean };
const sphere = new SphereGeometry(1, 12, 9);
const cube = new BoxGeometry(1, 1, 1);
const ink = '#373a39', ivory = '#fff6de';

// Bake only parts that move together. Vertex colours preserve the original
// palette while each torso/limb needs one draw call instead of one per part.
// `looks` marks parts of a colour as fur or muzzle for the batched fur swap (avatarFur.ts).
function mergeParts(parts: Part[], looks: Record<string, number> = {}) {
  const transformed = parts.map(part => {
    const geometry = (part.square ? cube : sphere).clone();
    geometry.scale(...part.size).translate(...part.at);
    const color = new Color(part.color);
    const count = geometry.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = color.r; colors[i + 1] = color.g; colors[i + 2] = color.b;
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setAttribute(LOOK_REGION, new BufferAttribute(new Float32Array(count).fill(looks[part.color] ?? 0), 1));
    return geometry;
  });
  const geometry = mergeGeometries(transformed)!;
  for (const part of transformed) part.dispose();
  geometry.computeBoundingSphere();
  return geometry;
}

export const avatarMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
const calf = mergeParts([
  { at: [0, -0.026, 0], size: [0.101, 0.113, 0.096], color: ivory },
  { at: [0, -0.159, 0.048], size: [0.127, 0.093, 0.182], color: '#485d62' },
]);
const palette = new Map<string, { body: BufferGeometry; arm: BufferGeometry; thigh: BufferGeometry; calf: BufferGeometry }>();

// The server assigns a fixed jersey palette. Geometry is shared across players
// and reconnects, just like the original shared sphere/cube and materials.
export function avatarGeometry(jersey: string, furId: Fur = DEFAULT_FUR) {
  const key = jersey + ':' + furId;
  let geometry = palette.get(key);
  if (geometry) return geometry;
  const { fur, muzzle } = FUR_COLOURS[furId];
  const body: Part[] = [
    { at: [0, 0.84, 0], size: [0.356, 0.371, 0.251], color: jersey },
    { at: [0, 1.088, 0], size: [0.24, 0.084, 0.17], color: ivory },
    { at: [0, 0.584, 0], size: [0.307, 0.18, 0.216], color: '#394955' },
    { at: [0.08, 0.867, 0.219], size: [0.048, 0.135, 0.026], color: ivory, square: true },
    { at: [0.048, 0.927, 0.219], size: [0.102, 0.035, 0.026], color: ivory, square: true },
    { at: [0, 1.39, 0.035], size: [0.432, 0.39, 0.345], color: fur },
    { at: [0, 1.3, 0.293], size: [0.223, 0.148, 0.132], color: muzzle },
    { at: [0, 1.352, 0.414], size: [0.078, 0.048, 0.034], color: ink },
  ];
  for (const side of [-1, 1]) body.push(
    { at: [side * 0.316, 1.675, 0.01], size: [0.143, 0.146, 0.111], color: fur },
    { at: [side * 0.327, 1.686, 0.092], size: [0.075, 0.073, 0.04], color: muzzle },
    { at: [side * 0.165, 1.462, 0.344], size: [0.039, 0.049, 0.025], color: ink },
  );
  geometry = { body: mergeParts(body, { [fur]: LOOK_REGION_FUR, [muzzle]: LOOK_REGION_MUZZLE }), arm: mergeParts([
    { at: [0, -0.07, 0], size: [0.115, 0.147, 0.13], color: jersey },
    { at: [0, -0.203, 0.007], size: [0.099, 0.117, 0.102], color: fur },
  ], { [fur]: LOOK_REGION_FUR }), thigh: mergeParts([{ at: [0, -0.112, 0], size: [0.093, 0.14, 0.09], color: fur }], { [fur]: LOOK_REGION_FUR }), calf };
  palette.set(key, geometry);
  return geometry;
}

const codeHats = new Map<string, BufferGeometry>();

/** Simple hats for the built-in bear (used only when the Blender model cannot load). */
export function codeHat(hat: 'cap' | 'beanie' | 'bucket', colours: { prop: string; trim: string }) {
  const key = hat + ':' + colours.prop + ':' + colours.trim;
  let geometry = codeHats.get(key);
  if (geometry) return geometry;
  const { prop, trim } = colours;
  const parts: Part[] = hat === 'cap' ? [
    { at: [0, 1.62, 0.035], size: [0.38, 0.2, 0.32], color: prop },
    { at: [0, 1.6, 0.36], size: [0.24, 0.02, 0.16], color: prop },
    { at: [0, 1.81, 0.035], size: [0.04, 0.025, 0.04], color: trim },
  ] : hat === 'beanie' ? [
    { at: [0, 1.58, 0.035], size: [0.42, 0.25, 0.36], color: prop },
    { at: [0, 1.57, 0.035], size: [0.44, 0.06, 0.38], color: trim },
    { at: [0, 1.84, 0.035], size: [0.085, 0.08, 0.085], color: trim },
  ] : [
    { at: [0, 1.63, 0.035], size: [0.38, 0.2, 0.32], color: prop },
    { at: [0, 1.6, 0.035], size: [0.6, 0.02, 0.52], color: prop },
    { at: [0, 1.66, 0.035], size: [0.4, 0.04, 0.34], color: trim },
  ];
  geometry = mergeParts(parts);
  codeHats.set(key, geometry);
  return geometry;
}
