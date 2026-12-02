import { BufferGeometry, Vector3 } from 'three';
import { BAK_RIG } from '../../../shared/bakGame';

/**
 * The teammate's 박터트리기 model (docs/BAK-GAME.md, "팀원 모델과의 약속"). Turn this on in the
 * same change that adds the GLB: until then the stands use the placeholder shapes and never
 * request the file. client/src/world/bakModel.test.ts fails when the switch and the file disagree.
 */
export const BAK_MODEL_READY = false;
export const BAK_MODEL_URL = '/models/props/bak.glb';
export const BAK_MESHES = ['bak_pole', 'bak_shell_left', 'bak_shell_right', 'bak_beanbag'] as const;
export type BakMeshes = Record<(typeof BAK_MESHES)[number], BufferGeometry>;

/**
 * Model space: every part is built in place around the ground point under the 박's centre
 * (+y up, the throwers in front on +z). The two halves hinge at the top of the 박.
 */
export const BAK_HINGE = new Vector3(0, BAK_RIG.height + BAK_RIG.radius, 0);

/**
 * Ready-to-draw parts: the halves moved so the hinge is their origin (the stand swings them
 * about it), the bean bag centred so it spins about its middle, the pole as built.
 */
export function prepareBakMeshes(meshes: Record<string, BufferGeometry>): BakMeshes {
  // A part exported without normals would draw black under the stadium lights; shade it from its faces instead.
  const lit = (geometry: BufferGeometry) => { if (!geometry.getAttribute('normal')) geometry.computeVertexNormals(); return geometry; };
  const shell = (name: 'bak_shell_left' | 'bak_shell_right') => lit(meshes[name].clone().translate(-BAK_HINGE.x, -BAK_HINGE.y, -BAK_HINGE.z));
  const bag = lit(meshes.bak_beanbag.clone());
  bag.computeBoundingBox();
  const centre = bag.boundingBox!.getCenter(new Vector3());
  bag.translate(-centre.x, -centre.y, -centre.z);
  return { bak_pole: lit(meshes.bak_pole.clone()), bak_shell_left: shell('bak_shell_left'), bak_shell_right: shell('bak_shell_right'), bak_beanbag: bag };
}
