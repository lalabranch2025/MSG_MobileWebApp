import { useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, SRGBColorSpace } from 'three';
import { TOTTENHAM_DISTRICT } from '../../../../shared/tottenhamDistrict';
import { buildTottenhamDistrict } from './TottenhamDistrictGeometry';

function texture(paint: (context: CanvasRenderingContext2D) => void, width = 1024, height = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace; result.anisotropy = 4;
  return result;
}

// High-street fascia boards: cream serif lettering inside a thin gilt border.
function sign(title: string, subtitle: string, background: string) {
  return texture(ctx => {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#d2b06a'; ctx.lineWidth = 8; ctx.strokeRect(14, 14, 996, 228);
    ctx.fillStyle = '#f4ecd8'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 74px Georgia, "Times New Roman", serif'; ctx.fillText(title, 512, 104, 940);
    ctx.fillStyle = '#dccfae'; ctx.font = '500 31px Arial, "Malgun Gothic", sans-serif';
    ctx.fillText(subtitle, 512, 190, 940);
  });
}

// A paving medallion naming the area and its postcode district.
function medallion() {
  return texture(ctx => {
    ctx.clearRect(0, 0, 1024, 1024);
    ctx.translate(512, 512);
    ctx.strokeStyle = '#132257'; ctx.lineWidth = 16;
    ctx.beginPath(); ctx.arc(0, 0, 430, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 300, 0, Math.PI * 2); ctx.stroke();
    for (let point = 0; point < 8; point++) {
      const long = point % 2 === 0 ? 280 : 170;
      ctx.save(); ctx.rotate(point * Math.PI / 4);
      ctx.fillStyle = point % 2 === 0 ? '#132257' : '#8d9bb0';
      ctx.beginPath(); ctx.moveTo(0, -long); ctx.lineTo(34, 0); ctx.lineTo(0, 30); ctx.lineTo(-34, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e9e6dc'; ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#132257'; ctx.font = '800 72px Georgia, serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('TOTTENHAM', 0, -365); ctx.fillText('N17', 0, 368);
  }, 1024, 1024);
}

export default function TottenhamDistrict() {
  const geometry = useMemo(buildTottenhamDistrict, []);
  const art = useMemo(() => ({
    'spurs-store': sign('SPURS STORE', '토트넘 홋스퍼 · 클럽 스토어', '#132257'),
    'market-hall': sign('HIGH ROAD MARKET', '하이 로드 · 실내 시장', '#5b2a26'),
    bakery: sign('TOTTENHAM CAKE', '토트넘 케이크 · 동네 빵집', '#244f3c'),
    'arts-hall': sign('GREEN ARTS HALL', '토트넘 그린 · 지역 공연장', '#2f3f52'),
    entry: sign('CITY WALK', '뒤돌아 토트넘 광장으로   ↓', '#132257'),
    city: sign('TOTTENHAM', '하이 로드 광장   ↑', '#132257'),
    return: sign('TOTTENHAM HOTSPUR', '경기장으로   ↑', '#132257'),
    river: sign('RIVER LEA', '리 밸리 수변 산책로', '#244f3c'),
    medallion: medallion(),
  }), []);
  useEffect(() => () => {
    Object.values(geometry).forEach(item => item.dispose());
    Object.values(art).forEach(item => item.dispose());
  }, [geometry, art]);
  const cx = TOTTENHAM_DISTRICT.square.x;
  return <group name="tottenham-city-district">
    <mesh name="tottenham-district-architecture" geometry={geometry.architecture} onClick={event => event.stopPropagation()}>
      <meshStandardMaterial vertexColors roughness={0.92} flatShading side={DoubleSide}/>
    </mesh>
    <mesh name="tottenham-district-windows" geometry={geometry.windows}>
      <meshBasicMaterial vertexColors toneMapped={false} side={DoubleSide}/>
    </mesh>
    <mesh name="lee-valley-water" geometry={geometry.water}>
      <meshStandardMaterial vertexColors roughness={0.45} metalness={0.15}/>
    </mesh>
    {TOTTENHAM_DISTRICT.buildings.map(building => {
      const facing = building.x < cx ? 1 : -1;
      return <mesh key={building.id} name={`${building.id}-sign`}
        position={[building.x + facing * (building.width / 2 + 0.16), 3.8, building.z]}
        rotation-y={facing * Math.PI / 2}>
        <planeGeometry args={[Math.min(building.depth - 1.4, 10.8), 1.08]}/>
        <meshBasicMaterial map={art[building.id as keyof typeof art]} toneMapped={false}/>
      </mesh>;
    })}
    <mesh name="tottenham-city-entry-sign" position={[5.32, 2.35, 8.1]} rotation-y={-Math.PI / 2}>
      <planeGeometry args={[3.1, 0.78]}/><meshBasicMaterial map={art.entry} toneMapped={false}/>
    </mesh>
    <mesh name="tottenham-wayfinding" position={[cx, 0.085, 18.3]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.city} toneMapped={false}/>
    </mesh>
    <mesh name="tottenham-return-wayfinding" position={[cx, 0.085, 26.8]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[3.8, 0.95]}/><meshBasicMaterial map={art.return} toneMapped={false}/>
    </mesh>
    <mesh name="tottenham-n17-medallion" position={[cx, 0.1, 45]} rotation={[-Math.PI / 2, 0, Math.PI]}>
      <planeGeometry args={[8.6, 8.6]}/>
      <meshBasicMaterial map={art.medallion} transparent depthWrite={false} toneMapped={false}/>
    </mesh>
    <mesh name="river-lea-sign" position={[cx, 0.63, 64.88]} rotation-y={Math.PI}>
      <planeGeometry args={[5.3, 0.75]}/><meshBasicMaterial map={art.river} toneMapped={false}/>
    </mesh>
  </group>;
}
