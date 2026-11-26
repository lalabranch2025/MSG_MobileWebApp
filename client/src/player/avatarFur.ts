import { BufferGeometry, Color, InstancedBufferAttribute, MeshStandardMaterial } from 'three';
import { DEFAULT_FUR, FUR_COLOURS, type Fur } from '../../../shared/avatarLook';

/**
 * Fur colour per instance, so fans in one kit share one batch whatever their fur.
 *
 * Avatar geometry marks each vertex in a `lookRegion` attribute (0 = keep its colour,
 * 1 = fur, 2 = muzzle). A batch's mesh gives every instance a `furColor` and a
 * `muzzleColor`, and the material swaps them in for the marked vertices. Colours are
 * linear, like the painted vertex colours (three.js Color converts from sRGB hex).
 */
export const LOOK_REGION = 'lookRegion';
export const LOOK_REGION_FUR = 1;
export const LOOK_REGION_MUZZLE = 2;

const INJECT_DECLARATIONS = '#include <common>\nattribute float lookRegion;\nattribute vec3 furColor;\nattribute vec3 muzzleColor;';
const INJECT_COLOUR = '#include <color_vertex>\n#ifdef USE_INSTANCING\n\tif ( lookRegion > 0.5 ) vColor.rgb = lookRegion < 1.5 ? furColor : muzzleColor;\n#endif';

/** The standard vertex shader with the per-instance fur swap added (pure, for tests). */
export function withFurColours(vertexShader: string) {
  if (!vertexShader.includes('#include <common>') || !vertexShader.includes('#include <color_vertex>')) {
    throw new Error('avatar fur shader: expected three.js chunks are missing');
  }
  return vertexShader.replace('#include <common>', INJECT_DECLARATIONS).replace('#include <color_vertex>', INJECT_COLOUR);
}

/** Material for batched avatar parts; the same look as avatarMaterial plus the fur swap. */
export const avatarFurMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
avatarFurMaterial.onBeforeCompile = shader => { shader.vertexShader = withFurColours(shader.vertexShader); };
avatarFurMaterial.customProgramCacheKey = () => 'avatar-fur';

const linear = (hex: string) => new Color(hex).toArray() as [number, number, number];
const FUR_LINEAR = Object.fromEntries(Object.entries(FUR_COLOURS).map(([fur, { fur: base, muzzle }]) =>
  [fur, { fur: linear(base), muzzle: linear(muzzle) }])) as Record<Fur, { fur: [number, number, number]; muzzle: [number, number, number] }>;

/**
 * A view of shared part geometry for one batch mesh: the same vertex buffers plus this
 * batch's per-instance fur and muzzle colours (honey until written).
 */
export function furView(source: BufferGeometry, instances: number) {
  const view = new BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) view.setAttribute(name, attribute);
  if (source.index) view.setIndex(source.index);
  view.boundingSphere = source.boundingSphere;
  view.boundingBox = source.boundingBox;
  const honey = FUR_LINEAR[DEFAULT_FUR];
  for (const [name, colour] of [['furColor', honey.fur], ['muzzleColor', honey.muzzle]] as const) {
    const values = new Float32Array(instances * 3);
    for (let i = 0; i < instances; i++) values.set(colour, i * 3);
    view.setAttribute(name, new InstancedBufferAttribute(values, 3));
  }
  return view;
}

/** Writes each avatar's fur into its instances (`perAvatar` instances per avatar, e.g. two arms). */
export function writeFurs(view: BufferGeometry, furs: readonly Fur[], perAvatar: number) {
  const fur = view.getAttribute('furColor') as InstancedBufferAttribute;
  const muzzle = view.getAttribute('muzzleColor') as InstancedBufferAttribute;
  furs.forEach((name, avatar) => {
    const colours = FUR_LINEAR[name] ?? FUR_LINEAR[DEFAULT_FUR];
    for (let i = 0; i < perAvatar; i++) {
      const instance = avatar * perAvatar + i;
      if (instance >= fur.count) return;
      (fur.array as Float32Array).set(colours.fur, instance * 3);
      (muzzle.array as Float32Array).set(colours.muzzle, instance * 3);
    }
  });
  fur.needsUpdate = true;
  muzzle.needsUpdate = true;
}
