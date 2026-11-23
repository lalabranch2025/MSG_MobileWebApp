import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, type Matrix4, type Mesh } from 'three';

/**
 * Loads one mesh from a Blender-built GLB (docs/ASSET-PIPELINE.md) as plain float
 * geometry in the model's own space, ready for an InstancedMesh. Decoding (meshopt,
 * quantized attributes) and the node transform are baked in, so callers can treat it
 * like a hand-built BufferGeometry. Results are shared per URL and mesh name.
 */
const cache = new Map<string, Promise<BufferGeometry>>();

export function loadModelGeometry(url: string, meshName: string) {
  const key = url + '#' + meshName;
  let pending = cache.get(key);
  if (!pending) {
    pending = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]);
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
      gltf.scene.updateMatrixWorld(true);
      const mesh = gltf.scene.getObjectByName(meshName) as Mesh | undefined;
      if (!mesh?.isMesh) throw new Error(`${url}: mesh "${meshName}" not found`);
      return bake(mesh.geometry, mesh.matrixWorld);
    })();
    // A failed request may succeed later (e.g. after reconnecting), so do not cache it.
    pending.catch(() => cache.delete(key));
    cache.set(key, pending);
  }
  return pending;
}

function bake(source: BufferGeometry, matrix: Matrix4) {
  const geometry = new BufferGeometry();
  // Copy through getX/Y/Z so normalized integer attributes become real values; keep RGB only.
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3]] as const) {
    const attribute = source.getAttribute(name);
    if (!attribute) continue;
    const values = new Float32Array(attribute.count * size);
    for (let i = 0; i < attribute.count; i++) {
      values[i * size] = attribute.getX(i);
      values[i * size + 1] = attribute.getY(i);
      values[i * size + 2] = attribute.getZ(i);
    }
    geometry.setAttribute(name, new BufferAttribute(values, size));
  }
  if (source.index) geometry.setIndex(new BufferAttribute(Uint32Array.from(source.index.array), 1));
  geometry.applyMatrix4(matrix);
  geometry.computeBoundingSphere();
  return geometry;
}

export type ModelSource = 'blender' | 'code';

/**
 * Returns the model geometry once loaded, and `fallback` before that or if loading fails,
 * so the scene never waits on (or breaks because of) an optional model file.
 */
export function useModelGeometry(url: string, meshName: string, fallback: BufferGeometry) {
  const [model, setModel] = useState<BufferGeometry | null>(null);
  useEffect(() => {
    let live = true;
    loadModelGeometry(url, meshName).then(geometry => { if (live) setModel(geometry); },
      error => console.warn('[model] keeping built-in geometry:', error));
    return () => { live = false; };
  }, [url, meshName]);
  return { geometry: model ?? fallback, source: (model ? 'blender' : 'code') as ModelSource };
}
