import { useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, SRGBColorSpace } from 'three';
import { LONDON_DISTRICT } from '../../../../shared/londonDistrict';
import { buildLondonDistrict } from './LondonDistrictGeometry';

function texture(paint: (context: CanvasRenderingContext2D) => void, width = 1024, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace; result.anisotropy = 4;
  return result;
}

// Painted fascia boards: gold lettering with a thin gilt border, as on London shopfronts.
function sign(title: string, subtitle: string, background = '#1f2b2a') {
  return texture(ctx => {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#d2b06a'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, 996, 228);
    ctx.fillStyle = '#f1e2b5'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 74px Georgia, "Times New Roman", serif'; ctx.fillText(title, 512, 104, 940);
    ctx.fillStyle = '#e0cfa2'; ctx.font = '500 31px Arial, "Malgun Gothic", sans-serif';
    ctx.fillText(subtitle, 512, 190, 940);
  });
}

// Original poster artwork; titles are invented for this demo and refer to no real production.
function poster(title: string, line: string, background: string, accent: string, motif: number) {
  return texture(ctx => {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 768);
    ctx.fillStyle = accent;
    if (motif === 0) for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(256, 300, 220 - i * 36, 0, Math.PI * 2); ctx.lineWidth = 14; ctx.strokeStyle = i % 2 ? '#f4efe3' : accent; ctx.stroke(); }
    if (motif === 1) for (let i = 0; i < 9; i++) ctx.fillRect(40 + i * 50, 120 + (i % 3) * 40, 26, 340 - (i % 4) * 50);
    if (motif === 2) { ctx.beginPath(); ctx.moveTo(256, 90); ctx.lineTo(450, 470); ctx.lineTo(62, 470); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4efe3'; ctx.beginPath(); ctx.arc(256, 360, 70, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#f4efe3'; ctx.textAlign = 'center';
    ctx.font = '800 56px Georgia, serif'; ctx.fillText(title, 256, 590, 470);
    ctx.font = '500 28px Arial, "Malgun Gothic", sans-serif'; ctx.fillText(line, 256, 650, 470);
    ctx.font = '700 22px Arial, sans-serif'; ctx.fillText('ISLINGTON · TONIGHT', 256, 714);
  }, 512, 768);
}

function bladeSign() {
  return texture(ctx => {
    ctx.fillStyle = '#5d1e2a'; ctx.fillRect(0, 0, 256, 1024);
    ctx.strokeStyle = '#d2b06a'; ctx.lineWidth = 10; ctx.strokeRect(12, 12, 232, 1000);
    ctx.fillStyle = '#ffe3a1'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 112px Georgia, serif';
    [...'THEATRE'].forEach((letter, index) => ctx.fillText(letter, 128, 110 + index * 132));
  }, 256, 1024);
}

// A paving medallion naming the city and the stadium's postcode district.
function medallion() {
  return texture(ctx => {
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.translate(512, 512);
    ctx.strokeStyle = '#2d3133'; ctx.fillStyle = '#2d3133'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(0, 0, 430, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 300, 0, Math.PI * 2); ctx.stroke();
    for (let point = 0; point < 8; point++) {
      const angle = point * Math.PI / 4, long = point % 2 === 0 ? 290 : 190;
      ctx.save(); ctx.rotate(angle);
      ctx.fillStyle = point % 2 === 0 ? '#9b1b22' : '#2d3133';
      ctx.beginPath(); ctx.moveTo(0, -long); ctx.lineTo(42, 0); ctx.lineTo(-42, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#2d3133'; ctx.font = '800 74px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('LONDON', 0, -365); ctx.fillText('N5', 0, 368);
  }, 1024, 1024);
}

export default function LondonDistrict() {
  const geometry = useMemo(buildLondonDistrict, []);
  const art = useMemo(() => ({
    'arsenal-store': sign('ARSENAL STORE', '아스널 · 클럽 스토어', '#8e1018'),
    'vintage-passage': sign('ANGEL VINTAGE', '빈티지 · 골동품 패시지', '#244636'),
    'tea-room': sign('UPPER STREET TEA', '애프터눈 티 · 파이 앤 매시', '#45615b'),
    theatre: sign('ISLINGTON THEATRE', '오늘의 공연 · 포스터 갤러리', '#5d1e2a'),
    entry: sign('CITY WALK', '뒤돌아 런던 광장으로   ↓', '#1f2b2a'),
    city: sign('LONDON', '이슬링턴 광장   ↑', '#1f2b2a'),
    return: sign('EMIRATES', '경기장으로   ↑', '#8e1018'),
    thames: sign('THAMES EMBANKMENT', '템스강 수변 산책로', '#1f2b2a'),
    blade: bladeSign(),
    medallion: medallion(),
    posters: [
      poster('RED NIGHT', '북런던의 하룻밤', '#7d1622', '#e6b34d', 0),
      poster('ANGEL JAZZ', '재즈 · 매주 금요일', '#203a4f', '#d9a441', 1),
      poster('THE CANAL', '새 연극 · 초연', '#31463a', '#c45a3c', 2),
    ],
  }), []);
  useEffect(() => () => {
    Object.values(geometry).forEach(item => item.dispose());
    Object.values(art).flat().forEach(item => item.dispose());
  }, [geometry, art]);
  const cx = LONDON_DISTRICT.square.x;
  const theatre = LONDON_DISTRICT.buildings.find(building => building.id === 'theatre')!;
  const theatreFront = theatre.x - theatre.width / 2;
  // Posters fill the two display windows either side of the theatre's central door.
  const bay = theatre.depth / 3;
  const posterZ = [0, 2].flatMap(index => [-0.65, 0.65].map(offset => theatre.z - theatre.depth / 2 + (index + 0.5) * bay + offset));
  return <group name="london-city-district">
    <mesh name="london-district-architecture" geometry={geometry.architecture} onClick={event => event.stopPropagation()}>
      <meshStandardMaterial vertexColors roughness={0.92} flatShading side={DoubleSide}/>
    </mesh>
    <mesh name="london-district-windows" geometry={geometry.windows}>
      <meshBasicMaterial vertexColors toneMapped={false} side={DoubleSide}/>
    </mesh>
    <mesh name="thames" geometry={geometry.water}>
      <meshStandardMaterial vertexColors roughness={0.45} metalness={0.15}/>
    </mesh>
    {LONDON_DISTRICT.buildings.map(building => {
      const facing = building.x < cx ? 1 : -1;
      return <mesh key={building.id} name={`${building.id}-sign`}
        position={[building.x + facing * (building.width / 2 + 0.16), 3.8, building.z]}
        rotation-y={facing * Math.PI / 2}>
        <planeGeometry args={[Math.min(building.depth - 1.4, 10.8), 1.08]}/>
        <meshBasicMaterial map={art[building.id as keyof typeof art] as CanvasTexture} toneMapped={false}/>
      </mesh>;
    })}
    {posterZ.map((z, index) => <mesh key={index} name={`theatre-poster-${index}`}
      position={[theatreFront - 0.22, 1.75, z]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[1.05, 1.58]}/><meshBasicMaterial map={art.posters[index % art.posters.length]} toneMapped={false}/>
    </mesh>)}
    <mesh name="theatre-blade-sign" position={[theatreFront - 1.6, 6.2, theatre.z - theatre.depth / 2 + 0.9]}>
      <planeGeometry args={[0.95, 3.7]}/><meshBasicMaterial map={art.blade} toneMapped={false} side={DoubleSide}/>
    </mesh>
    <mesh name="london-city-entry-sign" position={[5.32, 2.35, 8.1]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[3.1, 0.78]}/><meshBasicMaterial map={art.entry} toneMapped={false}/>
    </mesh>
    <mesh name="london-wayfinding" position={[cx, 0.085, 18.3]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.city} toneMapped={false}/>
    </mesh>
    <mesh name="emirates-return-wayfinding" position={[cx, 0.085, 26.8]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.return} toneMapped={false}/>
    </mesh>
    <mesh name="london-n5-medallion" position={[cx, 0.1, 45]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[8.6, 8.6]}/>
      <meshBasicMaterial map={art.medallion} transparent depthWrite={false} toneMapped={false}/>
    </mesh>
    <mesh name="thames-embankment-sign" position={[cx, 0.63, 64.88]} rotation-y={Math.PI}>
      <planeGeometry args={[5.3, 0.75]}/><meshBasicMaterial map={art.thames} toneMapped={false}/>
    </mesh>
  </group>;
}
