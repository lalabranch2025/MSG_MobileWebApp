import { useEffect, useState } from 'react';
import { MeshStandardMaterial, type BufferGeometry } from 'three';
import type { CheerTool } from '../../../shared/matchday';
import { loadModelGeometry } from '../world/modelGeometry';

/**
 * The four cheering tools (docs/ASSET-PIPELINE.md) a fan can carry from the club store or the
 * entry locker. Each model stands on its handle end at the origin with the front toward +z;
 * the colours are in the vertices, so every club sees the same tool.
 */
export const CHEER_TOOL_MODELS: Readonly<Record<CheerTool, { url: string; mesh: string }>> = {
  'chicken-lightstick': { url: '/models/props/chicken_lightstick.glb', mesh: 'prop_chicken_lightstick' },
  'ball-horn': { url: '/models/props/soccer_horn.glb', mesh: 'prop_soccer_horn' },
  'hand-clapper': { url: '/models/props/hand_clapper.glb', mesh: 'prop_hand_clapper' },
  taegeukgi: { url: '/models/props/taegeukgi.glb', mesh: 'prop_taegeukgi' },
};

/** The 0.47-0.66 m models at their own size: about a third of the 1.82 m bear, so they read from afar. */
export const CHEER_TOOL_SCALE = 1;

/**
 * Where the handle end sits in body space, and how far the tool leans out (rad about z). The
 * right paw (bear.py PAW_C, 0.205 m down the arm from the shoulder at x 0.302, y 0.99) hangs at
 * about (0.34, 0.79) and rises to about (0.43, 1.15) when the arm goes up to cheer. The bear's
 * belly and head reach x 0.46, so the handle passes in front of the paw and the tool leans out
 * past them instead of hiding behind the body or the head.
 */
export const HELD_GRIP = { x: 0.45, y: 0.62, z: 0.2, lean: -0.22 } as const;
export const RAISED_GRIP = { x: 0.53, y: 1.06, z: 0.16, lean: -0.38 } as const;

/** How each tool moves while cheering: a side swing (rad, per second) and a small hop for the horn. */
export const CHEER_MOTION: Readonly<Record<CheerTool, { swing: number; speed: number; hop: number }>> = {
  'chicken-lightstick': { swing: 0.35, speed: 5, hop: 0 },
  'ball-horn': { swing: 0.08, speed: 7, hop: 0.04 },
  'hand-clapper': { swing: 0.25, speed: 14, hop: 0 },
  taegeukgi: { swing: 0.2, speed: 4, hop: 0 },
};

/** Stand-in colours (head, handle) drawn until a model file arrives, or if it cannot be read. */
export const CODE_TOOL_COLOURS: Readonly<Record<CheerTool, readonly [string, string]>> = {
  'chicken-lightstick': ['#e9ba3b', '#c42525'],
  'ball-horn': ['#f7f7f8', '#2b4cb7'],
  'hand-clapper': ['#e1c11f', '#a81f1f'],
  taegeukgi: ['#f8f8f9', '#29292b'],
};

/** One material for every tool: the colours are in the vertices. */
export const cheerToolMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

/**
 * The chosen tool's geometry once its file is in, or null before that, if it fails, or with no
 * tool: callers draw the code stand-in meanwhile. Each file is fetched once (modelGeometry.ts).
 */
export function useCheerToolModel(tool: CheerTool | null) {
  const [loaded, setLoaded] = useState<{ tool: CheerTool; geometry: BufferGeometry } | null>(null);
  useEffect(() => {
    if (!tool) return;
    let live = true;
    const { url, mesh } = CHEER_TOOL_MODELS[tool];
    loadModelGeometry(url, mesh).then(geometry => { if (live) setLoaded({ tool, geometry }); },
      error => console.warn('[model] keeping the built-in cheering tool:', error));
    return () => { live = false; };
  }, [tool]);
  return tool && loaded?.tool === tool ? loaded.geometry : null;
}
