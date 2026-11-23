import { useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, SRGBColorSpace } from 'three';
import { ANFIELD_DISTRICT } from '../../../../shared/anfieldDistrict';
import type { StadiumLayout } from '../../../../shared/stadiums';
import { buildAnfieldDistrict } from './AnfieldDistrictGeometry';

function signTexture(title: string, subtitle: string, background: string, serif = true) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background; ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#cbb998'; ctx.lineWidth = 3;
  ctx.strokeRect(13, 13, 998, 230);
  ctx.fillStyle = '#f4e9d0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = serif ? '700 76px Georgia, serif' : '700 76px Arial, sans-serif';
  ctx.fillText(title, 512, 102, 950);
  ctx.font = '500 32px Arial, "Malgun Gothic", sans-serif';
  ctx.fillStyle = '#d4c7aa'; ctx.fillText(subtitle, 512, 192, 950);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

export default function AnfieldDistrict({ layout }: { layout: StadiumLayout }) {
  const geometry = useMemo(() => buildAnfieldDistrict(layout), [layout]);
  const signs = useMemo(() => ({
    'club-store': signTexture('CLUB STORE', '리버풀 · 클럽 스토어', '#792b31', false),
    'music-hall': signTexture('MERSEY MUSIC', '리버풀의 음악 골목', '#284449'),
    'dock-cafe': signTexture('DOCK CAFÉ', '도크 카페', '#314c4e'),
    gallery: signTexture('THE DOCK GALLERY', '수변 갤러리', '#344a58'),
    city: signTexture('LIVERPOOL', '수변 광장   ↑', '#344a58'),
    entry: signTexture('CITY WALK', '뒤돌아 리버풀 광장으로   ↓', '#344a58', false),
    return: signTexture('ANFIELD', '경기장으로   ↑', '#792b31', false),
    river: signTexture('RIVER MERSEY', '머지강 수변 산책로', '#344a58'),
  }), []);
  useEffect(() => () => {
    Object.values(geometry).forEach(item => item.dispose());
    Object.values(signs).forEach(texture => texture.dispose());
  }, [geometry, signs]);
  return <group name="anfield-city-district">
    <mesh name="liverpool-district-architecture" geometry={geometry.architecture} onClick={event => event.stopPropagation()}>
      <meshStandardMaterial vertexColors roughness={0.92} flatShading side={DoubleSide}/>
    </mesh>
    <mesh name="liverpool-district-windows" geometry={geometry.windows}>
      <meshBasicMaterial vertexColors toneMapped={false}/>
    </mesh>
    <mesh name="mersey-river" geometry={geometry.water}>
      <meshStandardMaterial vertexColors roughness={0.48} metalness={0.18}/>
    </mesh>
    {ANFIELD_DISTRICT.buildings.map(building => {
      const facing = building.x < ANFIELD_DISTRICT.square.x ? 1 : -1;
      const texture = signs[building.id as keyof typeof signs];
      return <mesh key={building.id} name={`${building.id}-sign`}
        position={[building.x + facing * (building.width / 2 + 0.16), 3.8, building.z]}
        rotation-y={facing * Math.PI / 2}>
        <planeGeometry args={[Math.min(building.depth - 1.4, 10.8), 1.08]}/>
        <meshBasicMaterial map={texture} toneMapped={false}/>
      </mesh>;
    })}
    {/* Flat route lettering gives both directions without adding another obstacle. */}
    <mesh name="city-walk-entry-sign" position={[5.32, 2.35, 8.1]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[3.1, 0.78]}/><meshBasicMaterial map={signs.entry} toneMapped={false}/>
    </mesh>
    <mesh name="liverpool-wayfinding" position={[ANFIELD_DISTRICT.approach.x, 0.085, 18.3]}
      rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={signs.city} toneMapped={false}/>
    </mesh>
    <mesh name="anfield-return-wayfinding" position={[ANFIELD_DISTRICT.approach.x, 0.085, 26.8]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={signs.return} toneMapped={false}/>
    </mesh>
    <mesh name="mersey-quay-sign" position={[ANFIELD_DISTRICT.square.x, 0.63, 64.88]} rotation-y={Math.PI}>
      <planeGeometry args={[5.3, 0.75]}/><meshBasicMaterial map={signs.river} toneMapped={false}/>
    </mesh>
  </group>;
}
