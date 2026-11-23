import { BufferGeometry, InstancedBufferAttribute, MeshLambertMaterial } from 'three';

/**
 * Screen-door fade for instanced NPCs. Each instance carries `instanceFade`
 * (1 = solid, 0 = gone); fragments under an ordered 4x4 threshold are discarded.
 * The material stays opaque, so thousands of fans need no sorting and no extra
 * draw calls, and a person never pops in or out in a single frame.
 */
export function createFadeMaterial() {
  // Lambert matches the former rough (0.95), non-metallic standard material without
  // its specular term, which is the cheaper shader for thousands of small figures.
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceFade;\nvarying float vInstanceFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceFade = instanceFade;');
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
  material.customProgramCacheKey = () => 'sportverse-instance-fade';
  return material;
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
