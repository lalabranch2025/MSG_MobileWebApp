import { useEffect, useState } from 'react';
import { BufferAttribute, BufferGeometry, Color } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KIT_REGIONS, neutralKit, type TeamKit } from '../../../shared/teamKits';
import { DEFAULT_FUR, FUR_COLOURS, LOOK_REGIONS, type Fur, type Hat } from '../../../shared/avatarLook';
import { loadModelGeometries } from '../world/modelGeometry';
import { LOOK_REGION } from './avatarFur';

/**
 * The Blender bear (assets/blender/avatars/bear.py) painted in a team kit. Parts stay in
 * their joint's space so Avatar.tsx poses them exactly like the built-in bear: body from
 * the floor, arm from the shoulder pivot, thigh from the hip, calf from the knee.
 */
export const BEAR_MODEL = '/models/avatars/bear.glb';
const MESHES = ['bear_body', 'bear_polo', 'bear_arm', 'bear_thigh', 'bear_calf', 'bear_hat_cap', 'bear_hat_beanie', 'bear_hat_bucket'] as const;

export interface AvatarParts { body: BufferGeometry; arm: BufferGeometry; thigh: BufferGeometry; calf: BufferGeometry }
export type BearFile = Record<(typeof MESHES)[number], BufferGeometry>;

/**
 * Copy of `source` whose tagged vertices take their region's colour: kit regions from the
 * team kit, then the look regions (fur, muzzle) from the player's fur colour.
 */
export function paintRegions(source: BufferGeometry, kit: TeamKit, fur: Fur = DEFAULT_FUR) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', source.getAttribute('position'));
  geometry.setAttribute('normal', source.getAttribute('normal'));
  if (source.index) geometry.setIndex(source.index);
  const region = source.getAttribute('_region');
  const base = source.getAttribute('color');
  const look = FUR_COLOURS[fur];
  const colours = [...KIT_REGIONS.map(name => kit[name]), ...LOOK_REGIONS.map(name => look[name])].map(hex => new Color(hex));
  const values = new Float32Array(region.count * 3);
  // 1 = fur, 2 = muzzle (look regions follow the kit regions), else 0: see avatarFur.ts.
  const looks = new Float32Array(region.count);
  for (let i = 0; i < region.count; i++) {
    const index = Math.round(region.getX(i)) - 1;
    const look = index - KIT_REGIONS.length + 1;
    looks[i] = look >= 1 && look <= LOOK_REGIONS.length ? look : 0;
    const colour = colours[index];
    values[i * 3] = colour ? colour.r : base.getX(i);
    values[i * 3 + 1] = colour ? colour.g : base.getY(i);
    values[i * 3 + 2] = colour ? colour.b : base.getZ(i);
  }
  geometry.setAttribute('color', new BufferAttribute(values, 3));
  geometry.setAttribute(LOOK_REGION, new BufferAttribute(looks, 1));
  geometry.boundingSphere = source.boundingSphere;
  return geometry;
}

// Painted parts per kit and fur; a room holds a handful of each, so they are kept for reuse.
const painted = new Map<string, AvatarParts>();

export function bearParts(file: BearFile, kit: TeamKit, fur: Fur = DEFAULT_FUR): AvatarParts {
  const key = (kit.clubId || 'neutral:' + kit.shirt) + ':' + fur;
  let parts = painted.get(key);
  if (!parts) {
    const body = paintRegions(file.bear_body, kit, fur);
    parts = {
      body: kit.collarStyle === 'polo' ? mergeGeometries([body, paintRegions(file.bear_polo, kit, fur)])! : body,
      arm: paintRegions(file.bear_arm, kit, fur),
      thigh: paintRegions(file.bear_thigh, kit, fur),
      calf: paintRegions(file.bear_calf, kit, fur),
    };
    painted.set(key, parts);
  }
  return parts;
}

export type WornHat = Exclude<Hat, 'none'>;
/** Main and accent colours of a hat: the supported club's prop colours, as for the scarf. */
export interface HatColours { prop: string; trim: string }
const paintedHats = new Map<string, BufferGeometry>();

/** A hat in the body's space, its "cap" region in the main colour and "number" in the accent. */
export function bearHat(file: BearFile, hat: WornHat, colours: HatColours) {
  const key = hat + ':' + colours.prop + ':' + colours.trim;
  let geometry = paintedHats.get(key);
  if (!geometry) {
    geometry = paintRegions(file[`bear_hat_${hat}`], { ...neutralKit(colours.prop), cap: colours.prop, number: colours.trim });
    paintedHats.set(key, geometry);
  }
  return geometry;
}

let loaded: BearFile | null = null;

/** The bear model file once loaded; null before that or if it fails (keep the built-in bear). */
export function useBearFile(): BearFile | null {
  const [file, setFile] = useState<BearFile | null>(loaded);
  useEffect(() => {
    if (file) return;
    let live = true;
    loadModelGeometries(BEAR_MODEL, MESHES).then(meshes => {
      loaded = meshes as BearFile;
      if (live) setFile(loaded);
    }, error => console.warn('[model] keeping built-in bear:', error));
    return () => { live = false; };
  }, [file]);
  return file;
}
