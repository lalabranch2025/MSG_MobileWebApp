import { BufferGeometry, InstancedBufferAttribute, MeshLambertMaterial } from 'three';

/**
 * Screen-door fade for instanced NPCs. Each instance carries `instanceFade`
 * (1 = solid, 0 = gone); fragments under an ordered 4x4 threshold are discarded.
 * The material stays opaque, so thousands of fans need no sorting and no extra
 * draw calls, and a person never pops in or out in a single frame.
 */
export function createFadeMaterial(palette = false) {
  // Lambert matches the former rough (0.95), non-metallic standard material without
  // its specular term, which is the cheaper shader for thousands of small figures.
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceFade;\nvarying float vInstanceFade;' + (palette ? PALETTE_PARS : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceFade = instanceFade;');
    if (palette) shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>' + PALETTE_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vInstanceFade;
float sportverseBayer(vec2 pixel) {
  const float matrix[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  ivec2 cell = ivec2(mod(pixel, 4.0));
  return (matrix[cell.x + cell.y * 4] + 0.5) / 16.0;
}`)
      .replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (vInstanceFade < 0.999 && vInstanceFade <= sportverseBayer(gl_FragCoord.xy)) discard;');
  };
  material.customProgramCacheKey = () => palette ? 'sportverse-instance-fade-palette' : 'sportverse-instance-fade';
  return material;
}

/**
 * Per-person colours: each fan carries twelve sRGB colours packed as 0xRRGGBB floats
 * (exact below 2^24) in three vec4 attributes, chosen by the vertex's `crowdSlot`
 * and darkened by its `crowdShade`.
 */
const PALETTE_PARS = `
attribute float crowdSlot;
attribute vec4 crowdPaletteA;
attribute vec4 crowdPaletteB;
attribute vec4 crowdPaletteC;
attribute float crowdShade;
vec3 sportverseUnpack(float packed) {
  float r = floor(packed / 65536.0);
  float g = floor((packed - r * 65536.0) / 256.0);
  return vec3(r, g, packed - r * 65536.0 - g * 256.0) / 255.0;
}
vec3 sportverseLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }`;
const PALETTE_VERTEX = `
if (crowdSlot > -0.5) {
  float packedColour = crowdSlot < 0.5 ? crowdPaletteA.x : crowdSlot < 1.5 ? crowdPaletteA.y : crowdSlot < 2.5 ? crowdPaletteA.z
    : crowdSlot < 3.5 ? crowdPaletteA.w : crowdSlot < 4.5 ? crowdPaletteB.x : crowdSlot < 5.5 ? crowdPaletteB.y
    : crowdSlot < 6.5 ? crowdPaletteB.z : crowdSlot < 7.5 ? crowdPaletteB.w : crowdSlot < 8.5 ? crowdPaletteC.x
    : crowdSlot < 9.5 ? crowdPaletteC.y : crowdSlot < 10.5 ? crowdPaletteC.z : crowdPaletteC.w;
  vColor.xyz = sportverseLinear(sportverseUnpack(packedColour)) * crowdShade;
}`;

/** Instanced palette attributes for a crowd geometry drawn with `createFadeMaterial(true)`. */
export function addPaletteAttributes(geometry: BufferGeometry, capacity: number) {
  const a = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4);
  const b = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4);
  const c = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity) * 4), 4);
  geometry.setAttribute('crowdPaletteA', a); geometry.setAttribute('crowdPaletteB', b); geometry.setAttribute('crowdPaletteC', c);
  return [a, b, c] as const;
}

/** Every geometry drawn with the fade material must carry its own per-instance values. */
export function addFadeAttribute(geometry: BufferGeometry, capacity: number) {
  const attribute = new InstancedBufferAttribute(new Float32Array(Math.max(1, capacity)).fill(1), 1);
  geometry.setAttribute('instanceFade', attribute);
  return attribute;
}

/** Moves a fade value toward its target at a fixed rate so changes take `seconds`. */
export function stepFade(current: number, target: number, delta: number, seconds = 0.6) {
  const step = delta / seconds;
  return current < target ? Math.min(target, current + step) : Math.max(target, current - step);
}
