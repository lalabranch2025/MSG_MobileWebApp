import { useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, SRGBColorSpace } from 'three';
import { MANCHESTER_DISTRICT } from '../../../../shared/manchesterDistrict';
import { buildManchesterDistrict } from './ManchesterDistrictGeometry';

function texture(paint: (context: CanvasRenderingContext2D) => void, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace; result.anisotropy = 4;
  return result;
}

function sign(title: string, subtitle: string, background = '#293b3e') {
  return texture(ctx => {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 1024, 256);
    ctx.fillStyle = '#c7a764'; ctx.fillRect(0, 0, 1024, 9); ctx.fillRect(0, 247, 1024, 9);
    ctx.fillStyle = '#eee4c7'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 77px Arial, sans-serif'; ctx.fillText(title, 512, 103, 960);
    ctx.fillStyle = '#d0bf93'; ctx.font = '500 31px Arial, "Malgun Gothic", sans-serif';
    ctx.fillText(subtitle, 512, 192, 960);
  });
}

function beeMedallion() {
  return texture(ctx => {
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.translate(512, 495);
    ctx.strokeStyle = '#c9aa63'; ctx.fillStyle = '#c9aa63'; ctx.lineWidth = 16;
    // The worker bee is a city emblem, drawn as an original flat paving motif.
    for (const side of [-1, 1]) {
      ctx.save(); ctx.scale(side, 1);
      ctx.beginPath(); ctx.ellipse(130, -98, 104, 174, 0.52, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(147, 61, 85, 118, 1.03, 0, Math.PI * 2); ctx.stroke();
      for (let leg = 0; leg < 3; leg++) {
        ctx.beginPath(); ctx.moveTo(70, -50 + leg * 75);
        ctx.lineTo(153, -10 + leg * 74); ctx.lineTo(207, -49 + leg * 108); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(34, -178); ctx.lineTo(78, -242); ctx.lineTo(119, -258); ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.ellipse(0, 35, 90, 180, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, 35, 90, 180, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#2b3c3c';
    for (const y of [-85, -10, 67, 144]) ctx.fillRect(-100, y, 200, 37);
    ctx.restore();
    ctx.fillStyle = '#c9aa63'; ctx.beginPath(); ctx.arc(0, -153, 64, 0, Math.PI * 2); ctx.fill();
    ctx.font = '800 52px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('MANCHESTER', 0, 334);
  }, 1024);
}

export default function ManchesterDistrict() {
  const geometry = useMemo(buildManchesterDistrict, []);
  const art = useMemo(() => ({
    'united-store': sign('UNITED STORE', '맨체스터 유나이티드 · 클럽 스토어', '#7c292b'),
    'record-shop': sign('NORTHERN RECORDS', '맨체스터 · 레코드 거리'),
    'canal-cafe': sign('CANAL CAFÉ', '운하 옆 카페', '#4c5a46'),
    'warehouse-gallery': sign('WAREHOUSE GALLERY', '산업 창고 갤러리'),
    entry: sign('CITY WALK', '뒤돌아 맨체스터 광장으로   ↓'),
    city: sign('MANCHESTER', '운하 광장   ↑'),
    return: sign('OLD TRAFFORD', '경기장으로   ↑', '#7c292b'),
    canal: sign('CASTLEFIELD CANAL', '캐슬필드 운하 산책로'),
    bridge: sign('CASTLEFIELD', 'MANCHESTER'),
    bee: beeMedallion(),
  }), []);
  useEffect(() => () => {
    Object.values(geometry).forEach(item => item.dispose());
    Object.values(art).forEach(item => item.dispose());
  }, [geometry, art]);
  const cx = MANCHESTER_DISTRICT.square.x;
  return <group name="manchester-city-district">
    <mesh name="manchester-district-architecture" geometry={geometry.architecture} onClick={event => event.stopPropagation()}>
      <meshStandardMaterial vertexColors roughness={0.94} flatShading side={DoubleSide}/>
    </mesh>
    <mesh name="manchester-district-windows" geometry={geometry.windows}>
      <meshBasicMaterial vertexColors toneMapped={false} side={DoubleSide}/>
    </mesh>
    <mesh name="castlefield-canal" geometry={geometry.water}>
      <meshStandardMaterial vertexColors roughness={0.5} metalness={0.12}/>
    </mesh>
    {MANCHESTER_DISTRICT.buildings.map(building => {
      const facing = building.x < cx ? 1 : -1;
      return <mesh key={building.id} name={`${building.id}-sign`}
        position={[building.x + facing * (building.width / 2 + 0.16), 3.8, building.z]}
        rotation-y={facing * Math.PI / 2}>
        <planeGeometry args={[Math.min(building.depth - 1.4, 10.8), 1.08]}/>
        <meshBasicMaterial map={art[building.id as keyof typeof art]} toneMapped={false}/>
      </mesh>;
    })}
    <mesh name="manchester-city-entry-sign" position={[5.32, 2.35, 8.1]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[3.1, 0.78]}/><meshBasicMaterial map={art.entry} toneMapped={false}/>
    </mesh>
    <mesh name="manchester-wayfinding" position={[cx, 0.085, 18.3]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.city} toneMapped={false}/>
    </mesh>
    <mesh name="old-trafford-return-wayfinding" position={[cx, 0.085, 26.8]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.return} toneMapped={false}/>
    </mesh>
    <mesh name="manchester-worker-bee" position={[cx, 0.112, 48.3]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[8.35, 8.35]}/>
      <meshBasicMaterial map={art.bee} transparent depthWrite={false} toneMapped={false}/>
    </mesh>
    <mesh name="castlefield-quay-sign" position={[cx, 0.63, 64.88]} rotation-y={Math.PI}>
      <planeGeometry args={[5.3, 0.75]}/><meshBasicMaterial map={art.canal} toneMapped={false}/>
    </mesh>
    <mesh name="castlefield-viaduct-sign" position={[cx, 11.3, 83.75]} rotation-y={Math.PI}>
      <planeGeometry args={[10.5, 1.15]}/><meshBasicMaterial map={art.bridge} toneMapped={false}/>
    </mesh>
  </group>;
}
