import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, type Matrix4, type Mesh } from 'three';

/**
 * Loads meshes from a Blender-built GLB (docs/ASSET-PIPELINE.md) as plain float geometry
 * in each mesh's own space, ready for (Instanced)Mesh. Decoding (meshopt, quantized
 * attributes) and the node transform are baked in, so callers can treat the result like
 * a hand-built BufferGeometry. Files are fetched once per URL.
 */
const files = new Map<string, Promise<Record<string, BufferGeometry>>>();

export function loadModelGeometries(url: string, meshNames: readonly string[]) {
  let pending = files.get(url);
  if (!pending) {
    pending = (async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import('three/addons/loaders/GLTFLoader.js'),
        import('three/addons/libs/meshopt_decoder.module.js'),
      ]);
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
      gltf.scene.updateMatrixWorld(true);
      const meshes: Record<string, BufferGeometry> = {};
      gltf.scene.traverse(object => {
        const mesh = object as Mesh;
        if (mesh.isMesh) meshes[mesh.name] = bake(mesh.geometry, mesh.matrixWorld);
      });
      return meshes;
    })();
    // A failed request may succeed later (e.g. after reconnecting), so do not cache it.
    pending.catch(() => files.delete(url));
    files.set(url, pending);
  }
  return pending.then(meshes => {
    const missing = meshNames.filter(name => !meshes[name]);
    if (missing.length) throw new Error(`${url}: mesh ${missing.map(name => `"${name}"`).join(', ')} not found`);
    return meshes;
  });
}

export function loadModelGeometry(url: string, meshName: string) {
  return loadModelGeometries(url, [meshName]).then(meshes => meshes[meshName]);
}

// Attributes kept from model files; colour drops alpha, _region tags kit regions, _slot crowd colour slots.
const KEPT = [['position', 3], ['normal', 3], ['color', 3], ['_region', 1], ['_slot', 1]] as const;

function bake(source: BufferGeometry, matrix: Matrix4) {
  const geometry = new BufferGeometry();
  // Copy through getComponent so normalized integer attributes become real values.
  for (const [name, size] of KEPT) {
    const attribute = source.getAttribute(name);
    if (!attribute) continue;
    const values = new Float32Array(attribute.count * size);
    for (let i = 0; i < attribute.count; i++) {
      for (let c = 0; c < size; c++) values[i * size + c] = attribute.getComponent(i, c);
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
