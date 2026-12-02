import { useEffect, useState } from 'react';
import { BufferAttribute, MeshStandardMaterial, type BufferGeometry } from 'three';
import type { ChickenMenu } from '../../../../shared/venueOrders';
import { loadModelGeometry } from '../modelGeometry';

/**
 * Blender models for the food on chicken-shop tables (docs/ASSET-PIPELINE.md): a paper tray
 * per chicken menu and a 1.5 L PET bottle. The scales below fit them to the room the
 * code-built kraft box and bottles take on a table; tableFoodModels.test.ts checks the
 * committed files against these numbers and the table tops in shared/venues.ts.
 */
export const TRAY_MODELS = {
  fried: { url: '/models/props/fried_chicken.glb', mesh: 'prop_fried_chicken' },
  yangnyeom: { url: '/models/props/yangnyeom_chicken.glb', mesh: 'prop_yangnyeom_chicken' },
  half: { url: '/models/props/banban_chicken.glb', mesh: 'prop_banban_chicken' },
} as const;
export type TrayModel = keyof typeof TRAY_MODELS;
export const BOTTLE_MODEL = { url: '/models/props/cola_bottle.glb', mesh: 'prop_cola_bottle' } as const;

/** 파닭 has no tray of its own: the fried tray with scallions laid on top (see TableFood). */
export const trayFor = (menu: ChickenMenu): TrayModel => (menu === 'pa' ? 'fried' : menu);

/** The 0.50 m trays shrink to the 0.38 m code box; the 0.38 m bottle to the 0.30 m code bottle. */
export const TRAY_SCALE = 0.76;
export const BOTTLE_SCALE = 0.8;
/** Where an ordered table puts its food, from the table centre (the napkins and radish keep the middle). */
export const ORDER_TRAY_Z = -0.245;
export const ORDER_BOTTLE = { x: 0.27, z: -0.3 } as const;
/** A customer table: the tray on the north half and one cola toward the east end. */
export const NPC_TRAY_Z = -0.18;
export const NPC_BOTTLE = { x: 0.42, z: 0.15 } as const;
/** NPC tables take turns between the three trays so the room is not all one menu. */
export const NPC_TRAYS: readonly TrayModel[] = ['half', 'fried', 'yangnyeom'];

/** One material for every tray and bottle: the colours are in the vertices. */
export const tableFoodMaterial = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });

// The code cider bottle's colours (#bfe3c9 body, #2e8b57 cap) in linear RGB, like vertex colours.
const CIDER_LIQUID = [0.52, 0.77, 0.58] as const;
const CIDER_GREEN = [0.027, 0.258, 0.093] as const;

/**
 * A cider bottle from the cola model: the dark cola turns pale green and the red label and
 * cap turn green. White ribbons and the clear neck keep their colours.
 */
export function ciderColours(cola: BufferGeometry) {
  const cider = cola.clone();
  const colour = cider.getAttribute('color');
  if (!colour) return cider;
  const values = new Float32Array(colour.count * 3);
  for (let i = 0; i < colour.count; i++) {
    const r = colour.getX(i), g = colour.getY(i), b = colour.getZ(i);
    let out: readonly number[] = [r, g, b];
    // Cola is near black (r 0.010-0.028); keep its light-to-dark shading.
    if (Math.max(r, g, b) < 0.05) out = CIDER_LIQUID.map(value => value * (0.8 + r * 8));
    // Label and cap reds (r 0.36-0.62, g and b near zero) keep their brightness as green.
    else if (r > 0.25 && g < 0.05 && b < 0.05) out = CIDER_GREEN.map(value => value * Math.min(1.2, r / 0.5));
    values.set(out, i * 3);
  }
  cider.setAttribute('color', new BufferAttribute(values, 3));
  return cider;
}

export interface TableFoodModels { trays: Record<TrayModel, BufferGeometry>; cola: BufferGeometry; cider: BufferGeometry }

let pending: Promise<TableFoodModels> | null = null;
function loadTableFoodModels() {
  if (!pending) {
    pending = Promise.all([
      ...Object.values(TRAY_MODELS).map(({ url, mesh }) => loadModelGeometry(url, mesh)),
      loadModelGeometry(BOTTLE_MODEL.url, BOTTLE_MODEL.mesh),
    ]).then(([fried, yangnyeom, half, cola]) => ({ trays: { fried, yangnyeom, half }, cola, cider: ciderColours(cola) }));
    // A failed request may succeed on the next visit, so it is not kept.
    pending.catch(() => { pending = null; });
  }
  return pending;
}

/**
 * The table food models once all four files are in, or null before that or if one fails:
 * callers keep drawing the code-built food until then. `enabled` false skips the download.
 */
export function useTableFoodModels(enabled = true) {
  const [models, setModels] = useState<TableFoodModels | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    loadTableFoodModels().then(loaded => { if (live) setModels(loaded); },
      error => console.warn('[model] keeping built-in table food:', error));
    return () => { live = false; };
  }, [enabled]);
  return enabled ? models : null;
}
