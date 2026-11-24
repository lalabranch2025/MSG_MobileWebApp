import { useCallback, useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, RepeatWrapping, SRGBColorSpace } from 'three';
import type { LoungeProps } from '../Lounge';
import SeatInstances, { type SeatModel } from '../SeatInstances';
import VenueShell, { HideInCutaway, type VenueColors } from './VenueShell';
import WallScreens, { type ScreenPlacement } from './WallScreen';
import VenueNpcs from './VenueNpcs';
import { PUB_CUSTOMERS } from './customers';
import { buildPubDecor, PUB_COLORS } from './PubGeometry';
import { buildPubStreet } from './PubStreetGeometry';
import { PUB } from '../../../../shared/pub';
import type { Seat } from '../../../../shared/seats';
import { tableDepth, tableHeight, tableWidth, type VenueTable } from '../../../../shared/venues';

const colors: VenueColors = { floor: '#4a1a1f', wall: '#2c4a3c', ceiling: PUB_COLORS.cream, trim: PUB_COLORS.woodDark, light: '#fff4dc' };
const noPlayers: never[] = [];
const FONT = 'Arial, "Malgun Gothic", sans-serif';

function canvasTexture(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

// A deep red pub carpet with a gold diamond repeat.
function carpet() {
  const texture = canvasTexture(256, 256, c => {
    c.fillStyle = '#5a1c22'; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = '#b8873a'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(128, 20); c.lineTo(236, 128); c.lineTo(128, 236); c.lineTo(20, 128); c.closePath(); c.stroke();
    c.fillStyle = '#2b4a3a'; c.beginPath(); c.arc(128, 128, 26, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b8873a'; for (const [x, y] of [[0, 0], [256, 0], [0, 256], [256, 256]]) { c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.fill(); }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set((PUB.room.maxX - PUB.room.minX) / 1.5, (PUB.room.maxZ - PUB.room.minZ) / 1.5);
  return texture;
}

function dartboard() {
  return canvasTexture(256, 256, c => {
    const cx = 128, cy = 128;
    c.fillStyle = '#111'; c.beginPath(); c.arc(cx, cy, 126, 0, Math.PI * 2); c.fill();
    for (let i = 0; i < 20; i++) {
      const a0 = (i - 0.5) * Math.PI / 10 - Math.PI / 2, a1 = a0 + Math.PI / 10;
      for (const [r0, r1, odd, even] of [[96, 104, '#1f7a3a', '#b3261e'], [20, 96, '#f1e6c8', '#1a1a1a'], [56, 62, '#1f7a3a', '#b3261e']] as const) {
        c.fillStyle = i % 2 ? odd : even;
        c.beginPath(); c.arc(cx, cy, r1, a0, a1); c.arc(cx, cy, r0, a1, a0, true); c.closePath(); c.fill();
      }
    }
    c.fillStyle = '#1f7a3a'; c.beginPath(); c.arc(cx, cy, 12, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#b3261e'; c.beginPath(); c.arc(cx, cy, 5, 0, Math.PI * 2); c.fill();
  });
}

// Chalk boards: the pub's message for the Coupang Play demo, never a claim of a real broadcast.
function chalkboard(lines: readonly [string, number, string][], width = 512, height = 384) {
  return canvasTexture(width, height, c => {
    c.fillStyle = '#1f2a26'; c.fillRect(0, 0, width, height);
    c.strokeStyle = '#6b4a2f'; c.lineWidth = 18; c.strokeRect(9, 9, width - 18, height - 18);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    let y = 0;
    const total = lines.reduce((sum, [, size]) => sum + size * 1.35, 0);
    y = (height - total) / 2;
    for (const [text, size, color] of lines) {
      y += size * 0.675; c.fillStyle = color; c.font = `700 ${size}px ${FONT}`; c.fillText(text, width / 2, y, width - 60); y += size * 0.675;
    }
  });
}

function signBoard(text: string, { width = 1024, height = 128, background, color, size = 76 }: { width?: number; height?: number; background: string; color: string; size?: number }) {
  return canvasTexture(width, height, c => {
    c.fillStyle = background; c.fillRect(0, 0, width, height);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 ${size}px Georgia, "Times New Roman", ${FONT}`; c.fillStyle = color; c.fillText(text, width / 2, height / 2 + 4, width - 40);
  });
}

// The hanging sign: a corner flag on a green field with the name below.
function hangingSign() {
  return canvasTexture(256, 288, c => {
    c.fillStyle = '#1f4a3a'; c.fillRect(0, 0, 256, 288);
    c.strokeStyle = '#c9a045'; c.lineWidth = 10; c.strokeRect(5, 5, 246, 278);
    c.fillStyle = '#e9dfc6'; c.fillRect(70, 40, 8, 150);
    c.fillStyle = '#d9a82b'; c.beginPath(); c.moveTo(78, 42); c.lineTo(178, 72); c.lineTo(78, 102); c.closePath(); c.fill();
    c.strokeStyle = '#e9dfc6'; c.lineWidth = 4; c.beginPath(); c.arc(78, 190, 60, -Math.PI / 2, 0); c.stroke();
    c.fillStyle = '#c9a045'; c.textAlign = 'center'; c.font = `700 30px Georgia, ${FONT}`;
    c.fillText('THE CORNER', 128, 228); c.fillText('FLAG', 128, 262);
  });
}

const STYLE_MODEL: Record<NonNullable<VenueTable['style']>, SeatModel> = { chair: 'chair', stool: 'stool', bench: 'bench' };

export default function Pub({ stadium, match, video, inRoom, onSit, previewSeat, players }: LoungeProps) {
  const { layout } = stadium;
  const spec = layout.indoor ?? PUB;
  const { room, wall } = spec;
  const front = room.maxZ + wall;
  const decor = useMemo(() => buildPubDecor(spec), [spec]);
  const street = useMemo(() => buildPubStreet(spec), [spec]);
  const art = useMemo(() => ({
    carpet: carpet(), darts: dartboard(), hanging: hangingSign(),
    board: chalkboard([['THE CORNER FLAG', 40, '#f4e9c8'], ['영국 펍에서도 못 보는', 34, '#ffffff'], ['토요일 3시 경기,', 34, '#ffffff'],
      ['여기선 생중계', 40, '#ffd36e'], ['쿠팡플레이 시연 · 실제 중계 아님', 22, '#b9c9c0']]),
    aBoard: chalkboard([['LIVE', 64, '#ffd36e'], ['FOOTBALL', 56, '#ffffff'], ['TODAY', 56, '#ffffff'], ['오늘 경기 생중계', 34, '#b9e3c8']], 256, 384),
    fascia: signBoard('THE CORNER FLAG', { background: '#1f4a3a', color: '#d9b45a', size: 84 }),
    shop: signBoard('CORNER SHOP', { width: 768, background: '#1f2f4a', color: '#f4f6f8', size: 72 }),
  }), []);
  useEffect(() => () => {
    Object.values(decor).forEach(item => item.dispose()); Object.values(street).forEach(item => item.dispose());
    Object.values(art).forEach(item => item.dispose());
  }, [decor, street, art]);
  const visibleScreens = useMemo<ScreenPlacement[]>(() => [
    { x: layout.board.x, y: layout.board.centerY, z: layout.board.z + 0.02, yaw: 0, width: layout.board.width, height: layout.board.height },
    ...spec.sideScreens.filter(screen => screen.x < 0).map(screen => ({ ...screen })),
  ], [layout.board, spec.sideScreens]);
  // The TV over the fireplace hangs on the east wall, which hides in the cutaway.
  const wallScreens = useMemo<ScreenPlacement[]>(() => spec.sideScreens.filter(screen => screen.x >= 0).map(screen => ({ ...screen })), [spec.sideScreens]);
  const tableOf = useCallback((seat: Seat) => spec.tables.find(table => table.id === seat.tableId), [spec.tables]);
  // Seat models by table style; one instanced mesh each (instance order is the seat order within).
  const seatGroups = useMemo(() => (['chair', 'stool', 'bench'] as const).map(style => ({
    style, seats: layout.seats.filter(seat => (tableOf(seat)?.style ?? 'chair') === style),
  })).filter(group => group.seats.length), [layout.seats, tableOf]);
  const seatColor = useCallback((seat: Seat) => {
    const table = tableOf(seat);
    return table?.style === 'stool' ? '#6b2f22' : table?.style === 'bench' ? (seat.z > room.maxZ ? '#8a6a46' : PUB_COLORS.leather) : '#5a3a26';
  }, [tableOf, room.maxZ]);
  const part = (id: string) => spec.furniture.find(item => item.id === id);
  const bar = spec.tables.find(table => table.id === 'bar');
  const lane = part('darts-lane'), fire = part('fireplace'), aBoard = part('a-board'), west = part('shop-w');
  const doorLeft = spec.door.x - spec.door.width / 2;
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, venue: true }}>
    {/* Warm lamps over the bar and each side, the fire's glow, and a street lamp outside the door. */}
    <pointLight position={[0, spec.ceilingY - 0.5, -7.5]} color="#ffd9a0" intensity={12} distance={14}/>
    <pointLight position={[-5.5, spec.ceilingY - 0.4, -6]} color="#ffe0b3" intensity={8} distance={12}/>
    <pointLight position={[5.5, spec.ceilingY - 0.4, -3]} color="#ffe0b3" intensity={8} distance={12}/>
    {fire && <pointLight position={[fire.x - 0.8, 0.6, fire.z]} color="#ff9a4a" intensity={3} distance={5}/>}
    <pointLight position={[2.9, 4.0, 4.85]} color="#ffe2b0" intensity={18} distance={14} decay={1.6}/>
    <group onClick={onSit ? event => event.stopPropagation() : undefined}>
      <VenueShell spec={spec} colors={colors}/>
      <mesh name="pub-carpet" position={[(room.minX + room.maxX) / 2, 0.003, (room.minZ + room.maxZ) / 2]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[room.maxX - room.minX, room.maxZ - room.minZ]}/><meshStandardMaterial map={art.carpet} roughness={1}/>
      </mesh>
      <mesh name="pub-decor" geometry={decor.solid}><meshStandardMaterial vertexColors roughness={0.8}/></mesh>
      <mesh name="pub-glow" geometry={decor.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      <mesh name="pub-street" geometry={street.solid}><meshStandardMaterial vertexColors roughness={0.9}/></mesh>
      <mesh name="pub-street-glow" geometry={street.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      {aBoard && <mesh name="pub-a-board" position={[aBoard.x, aBoard.height / 2, aBoard.z + 0.15]} rotation-x={-0.18}>
        <planeGeometry args={[0.52, 0.8]}/><meshBasicMaterial map={art.aBoard} toneMapped={false}/>
      </mesh>}
      {west && <mesh name="pub-corner-shop-sign" position={[west.x, 2.75, front + 0.095]}>
        <planeGeometry args={[west.width - 0.3, 0.48]}/><meshBasicMaterial map={art.shop} toneMapped={false}/>
      </mesh>}
      <HideInCutaway>
        <mesh geometry={decor.cutSolid}><meshStandardMaterial vertexColors roughness={0.8}/></mesh>
        <mesh geometry={decor.cutGlow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
        <mesh geometry={street.nearSolid}><meshStandardMaterial vertexColors roughness={0.9}/></mesh>
        <mesh geometry={street.nearGlow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
        {lane && <mesh name="pub-dartboard" position={[room.maxX - 0.09, 1.73, lane.z]} rotation-y={-Math.PI / 2}>
          <circleGeometry args={[0.23, 40]}/><meshStandardMaterial map={art.darts} roughness={0.9}/>
        </mesh>}
        <mesh name="pub-chalkboard" position={[room.maxX - 0.05, 1.7, -4.4]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[1.5, 1.125]}/><meshBasicMaterial map={art.board} toneMapped={false}/>
        </mesh>
        <mesh name="pub-fascia" position={[0, 3.15, front + 0.085]}>
          <planeGeometry args={[7.5, 0.5]}/><meshBasicMaterial map={art.fascia} toneMapped={false}/>
        </mesh>
        <mesh name="pub-hanging-sign" position={[doorLeft - 0.9, 2.7, front + 0.75]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[0.72, 0.81]}/><meshBasicMaterial map={art.hanging} toneMapped={false} side={DoubleSide}/>
        </mesh>
        <WallScreens screens={wallScreens} video={video} inRoom={inRoom} title={stadium.name} subtitle={`${match.homeKo} vs ${match.awayKo}`}/>
      </HideInCutaway>
      {spec.tables.filter(table => table !== bar).map(table => {
        const width = tableWidth(table), depth = tableDepth(table), height = tableHeight(table);
        const outside = table.z > room.maxZ;
        const wood = outside ? '#8a6a46' : PUB_COLORS.wood;
        return <group key={table.id} name={`venue-table-${table.id}`} position={[table.x, 0, table.z]}>
          <mesh position-y={height - 0.03}><boxGeometry args={[width, 0.06, depth]}/><meshStandardMaterial color={wood} roughness={0.6}/></mesh>
          {outside
            // A picnic table: A-frame legs at each end.
            ? [-1, 1].flatMap(sx => [-1, 1].map(sz => <mesh key={`${sx}${sz}`} position={[sx * (width / 2 - 0.12), (height - 0.06) / 2, sz * 0.25]} rotation-x={sz * 0.35}>
              <boxGeometry args={[0.06, height, 0.06]}/><meshStandardMaterial color={wood}/>
            </mesh>))
            : <>
              <mesh position-y={(height - 0.06) / 2}><boxGeometry args={[0.1, height - 0.06, 0.1]}/><meshStandardMaterial color={PUB_COLORS.woodDark}/></mesh>
              <mesh position-y={0.02}><boxGeometry args={[0.5, 0.04, 0.5]}/><meshStandardMaterial color={PUB_COLORS.woodDark}/></mesh>
            </>}
        </group>;
      })}
    </group>
    {seatGroups.map(group => <SeatInstances key={group.style} seats={group.seats} colorAt={seatColor} onSit={onSit}
      name={`venue-seats-${group.style}`} model={STYLE_MODEL[group.style]}/>)}
    {bar && <VenueNpcs seats={layout.seats} seatById={layout.seatById} players={players ?? noPlayers} tables={spec.tables}
      owner={{ x: bar.x - 1.45, z: bar.z, yaw: 0 }} customers={PUB_CUSTOMERS} ownerLabel="바텐더 · NPC" ownerStyle="waistcoat" food="pub"/>}
    <WallScreens screens={visibleScreens} video={video} inRoom={inRoom} title={stadium.name} subtitle={`${match.homeKo} vs ${match.awayKo}`}/>
    {previewSeat && <mesh raycast={() => {}} position={[previewSeat.x, previewSeat.y + 0.018, previewSeat.z]} rotation-x={-Math.PI / 2} rotation-z={-previewSeat.yaw}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]}/><meshBasicMaterial color="#b3f6fa" toneMapped={false}/>
    </mesh>}
  </group>;
}
