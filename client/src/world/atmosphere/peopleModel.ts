import { useEffect, useState } from 'react';
import { BufferAttribute, type BufferGeometry } from 'three';
import { loadModelGeometries } from '../modelGeometry';

/**
 * Phase 4: the Blender matchday people (assets/blender/people/matchday_people.py).
 * One file holds every crew part, every nearby-fan rig part and the distant fans, each in
 * the joint frame the code models use, so poses, placement and fades are unchanged.
 * Before the file arrives, or if it fails, callers keep their code-built geometry.
 */
export const PEOPLE_MODEL = '/models/people/matchday.glb';
/** Head-frame parts are this many times the code head (HEAD in matchday_people.py), about four heads tall like the bear avatars' big heads. */
export const PEOPLE_HEAD_SCALE = 1.45;
const CREW_ROLES = ['steward', 'photographer', 'camera', 'ballkid', 'vendor'] as const;
export const PEOPLE_MESHES = [
  ...CREW_ROLES.flatMap(role => [`crew_torso_${role}`, `crew_arm_${role}`]),
  'crew_thigh', 'crew_shin', 'crew_prop_camera', 'crew_prop_tripod', 'crew_prop_ball', 'crew_prop_tray',
  'crowd_torso', 'crowd_head', 'crowd_arm', 'crowd_thigh', 'crowd_shin', 'crowd_puffer', 'crowd_hood', 'crowd_coat',
  'crowd_coatLap', 'crowd_suit', 'crowd_scarf', 'crowd_beanie', 'crowd_cap', 'crowd_flatCap', 'crowd_bucket',
  'crowd_phone', 'crowd_cup', 'crowd_heldScarf', 'crowd_pennant',
  'fan_far_rest', 'fan_far_cheer_scarf', 'fan_far_cheer_flag',
] as const;
export type PeopleMesh = (typeof PEOPLE_MESHES)[number];
export type PeopleFile = Readonly<Record<PeopleMesh, BufferGeometry>>;

/**
 * Crowd meshes store their colour slot in `_slot` and the slot's shade in the vertex
 * colour's grey; the palette shader reads them as `crowdSlot` and `crowdShade`.
 */
export function prepareCrowdAttributes(geometry: BufferGeometry) {
  const slot = geometry.getAttribute('_slot');
  if (!slot) return geometry;
  const colour = geometry.getAttribute('color'), shade = new Float32Array(slot.count);
  for (let i = 0; i < slot.count; i++) shade[i] = Math.round(slot.getX(i)) >= 0 ? colour.getX(i) : 1;
  geometry.setAttribute('crowdSlot', new BufferAttribute(Float32Array.from(slot.array as ArrayLike<number>, Math.round), 1));
  geometry.setAttribute('crowdShade', new BufferAttribute(shade, 1));
  geometry.deleteAttribute('_slot');
  return geometry;
}

/** A copy the caller owns: instanced fade and palette attributes are added per mesh. */
export function peoplePart(file: PeopleFile, name: PeopleMesh): BufferGeometry {
  return file[name].clone();
}

let loaded: PeopleFile | null = null;

/** The people file once loaded; null before that or if it fails (keep the code models). */
export function usePeopleFile(): PeopleFile | null {
  const [file, setFile] = useState<PeopleFile | null>(loaded);
  useEffect(() => {
    if (file) return;
    let live = true;
    loadModelGeometries(PEOPLE_MODEL, PEOPLE_MESHES).then(meshes => {
      if (!loaded) {
        for (const name of PEOPLE_MESHES) prepareCrowdAttributes(meshes[name]);
        loaded = meshes as unknown as PeopleFile;
      }
      if (live) setFile(loaded);
    }, error => console.warn('[model] keeping built-in matchday people:', error));
    return () => { live = false; };
  }, [file]);
  return file;
}
