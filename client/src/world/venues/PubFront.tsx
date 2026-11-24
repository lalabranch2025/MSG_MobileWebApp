import { useEffect, useMemo } from 'react';
import { DoubleSide } from 'three';
import type { PubDoor } from '../../../../shared/cityDistrict';
import { geometryBatch } from './batch';
import { hangingSign, signBoard } from './pubArt';

const C = { green: '#1f4a3a', greenDark: '#163628', gold: '#c9a045', brick: '#8a4a36', sash: '#efe9dc', glow: '#f4cf8a',
  unlit: '#2a3446', iron: '#1b1d20', stone: '#d8d2c2' };

/**
 * The Corner Flag's front in a stadium city square, between the two right-hand buildings.
 * It faces the square (−x); its door is where guests go on into the paired pub room.
 */
function buildFront(pub: PubDoor) {
  const solid = geometryBatch(), glow = geometryBatch();
  const face = pub.x - pub.width / 2, z = pub.z, half = pub.depth / 2;
  solid.box(pub.x, pub.height / 2, z, pub.width, pub.height, pub.depth, C.brick);
  // Ground floor: green frontage, gold-lined fascia, a lit door and two windows.
  solid.box(face - 0.04, 1.7, z, 0.08, 3.4, pub.depth, C.green);
  solid.box(face - 0.09, 3.1, z, 0.08, 0.6, pub.depth + 0.1, C.greenDark);
  solid.box(face - 0.13, 2.78, z, 0.04, 0.04, pub.depth, C.gold);
  solid.box(face - 0.1, 2.45 / 2 + 0.05, z, 0.06, 2.5, 1.5, C.greenDark);
  glow.box(face - 0.14, 1.2, z, 0.02, 2.3, 1.2, C.glow);
  for (const side of [-1, 1]) {
    const wz = z + side * (half - 1.0);
    solid.box(face - 0.1, 1.85, wz, 0.05, 1.5, 1.35, C.greenDark);
    glow.box(face - 0.13, 1.85, wz, 0.02, 1.3, 1.15, C.glow);
    solid.box(face - 0.14, 1.85, wz, 0.02, 1.3, 0.04, C.greenDark);
    // Hanging baskets under the fascia.
    solid.box(face - 0.45, 2.55, wz, 0.42, 0.32, 0.42, '#3f6b33');
    for (const [dy, dz, color] of [[-0.1, 0.12, '#d94f8a'], [-0.08, -0.14, '#f4f1ea'], [0.0, 0.0, '#8a5ad9']] as const) {
      solid.box(face - 0.6, 2.55 + dy, wz + dz, 0.1, 0.1, 0.1, color);
    }
    solid.box(face - 0.45, 2.85, wz, 0.02, 0.3, 0.02, C.iron);
  }
  // Upper floor sash windows and the cornice.
  for (const y of [4.6, 6.4]) for (const side of [-1, 1]) {
    const wz = z + side * 1.1;
    solid.box(face - 0.02, y, wz, 0.04, 1.4, 0.95, C.sash);
    glow.box(face - 0.045, y, wz, 0.02, 1.25, 0.8, (y > 5 ? side > 0 : side < 0) ? C.glow : C.unlit);
  }
  solid.box(face - 0.15, pub.height + 0.1, z, 0.3, 0.2, pub.depth + 0.2, C.stone);
  // The bracket for the hanging sign, out over the square.
  solid.box(face - 0.55, 3.75, z - half + 0.5, 1.1, 0.05, 0.05, C.iron);
  return { solid: solid.finish(), glow: glow.finish() };
}

export default function PubFront({ pub }: { pub: PubDoor }) {
  const geometry = useMemo(() => buildFront(pub), [pub]);
  const art = useMemo(() => ({ fascia: signBoard('THE CORNER FLAG', { background: C.green, color: '#d9b45a', size: 84 }), hanging: hangingSign() }), []);
  useEffect(() => () => { geometry.solid.dispose(); geometry.glow.dispose(); art.fascia.dispose(); art.hanging.dispose(); }, [geometry, art]);
  const face = pub.x - pub.width / 2;
  return <group name="corner-flag-front">
    <mesh geometry={geometry.solid}><meshStandardMaterial vertexColors roughness={0.85}/></mesh>
    <mesh geometry={geometry.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
    <mesh name="corner-flag-fascia" position={[face - 0.135, 3.1, pub.z]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[pub.depth - 0.3, 0.46]}/><meshBasicMaterial map={art.fascia} toneMapped={false}/>
    </mesh>
    <mesh name="corner-flag-hanging-sign" position={[face - 0.85, 3.2, pub.z - pub.depth / 2 + 0.5]}>
      <planeGeometry args={[0.7, 0.79]}/><meshBasicMaterial map={art.hanging} toneMapped={false} side={DoubleSide}/>
    </mesh>
  </group>;
}
