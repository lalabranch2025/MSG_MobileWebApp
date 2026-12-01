import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, DoubleSide, Group, SRGBColorSpace } from 'three';
import type { LoungeProps } from '../Lounge';
import SeatInstances from '../SeatInstances';
import VenueShell, { HideInCutaway, type VenueColors } from './VenueShell';
import WallScreens, { type ScreenPlacement } from './WallScreen';
import VenueNpcs from './VenueNpcs';
import { buildChickenShopDecor, CHICKEN_SHOP_COLORS } from './ChickenShopGeometry';
import { buildChickenAlley, buildScooter } from './ChickenAlleyGeometry';
import TableFood from './TableFood';
import { CHICKEN_SHOP, MERCH_CART } from '../../../../shared/chickenShop';
import { fanPropsFor } from '../../../../shared/matchday';
import { buildStreetStall, streetStallPriceArt, streetStallSignArt } from './StreetStallGeometry';
import { createFanGeometry, noNpcRaycast } from '../atmosphere/npcGeometry';
import { TABLE_HEIGHT, tableWidth, type VenueFurniture } from '../../../../shared/venues';
import { scooterDepartures, scooterPose, type TableOrder } from '../../../../shared/venueOrders';

const colors: VenueColors = { floor: '#a99475', wall: CHICKEN_SHOP_COLORS.cream, ceiling: '#ece7dc', trim: CHICKEN_SHOP_COLORS.woodDark, light: '#fffaf0' };
const noPlayers: never[] = [];
const noOrders: readonly TableOrder[] = [];

/**
 * The alley's delivery scooters. Each mock Coupang Eats order sends the next one riding
 * off along the lane (shared SCOOTER_RIDE, timed by the room clock); it is back later.
 */
function Scooters({ spots, orders, serverNow }: { spots: readonly VenueFurniture[]; orders: readonly TableOrder[]; serverNow?: () => number }) {
  const model = useMemo(buildScooter, []);
  useEffect(() => () => { model.solid.dispose(); model.glow.dispose(); }, [model]);
  const departures = useMemo(() => scooterDepartures(orders, spots.length), [orders, spots.length]);
  const groups = useRef<(Group | null)[]>([]);
  useFrame(() => {
    spots.forEach((spot, index) => {
      const group = groups.current[index], at = departures[index];
      if (!group) return;
      const pose = scooterPose(spot, at === undefined || !serverNow ? -1 : (serverNow() - at) / 1000);
      group.position.set(pose.x, 0, pose.z); group.rotation.y = pose.rotation; group.visible = pose.visible;
      group.userData.riding = pose.riding;
    });
  });
  return <group name="chicken-alley-scooters">
    {spots.map((spot, index) => <group key={spot.id} name={`chicken-alley-${spot.id}`} position={[spot.x, 0, spot.z]}
      ref={group => { groups.current[index] = group; }}>
      <mesh geometry={model.solid}><meshStandardMaterial vertexColors roughness={0.7}/></mesh>
      <mesh geometry={model.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
    </group>)}
  </group>;
}

function canvasTexture(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4;
  return texture;
}

// Soft drinks only: the venues show no alcohol (decision A in the venue plan).
const MENU: ReadonlyArray<[string, string]> = [['후라이드', '19,000'], ['양념', '20,000'], ['반반', '20,000'], ['파닭', '22,000'], ['콜라·사이다', '2,000']];

function menuBoard() {
  return canvasTexture(1024, 192, c => {
    c.fillStyle = '#2c2117'; c.fillRect(0, 0, 1024, 192);
    c.strokeStyle = '#d9a441'; c.lineWidth = 6; c.strokeRect(8, 8, 1008, 176);
    c.fillStyle = '#ffd68a'; c.textBaseline = 'middle';
    c.font = '800 46px Arial, "Malgun Gothic", sans-serif'; c.fillText('새벽치킨', 34, 60);
    c.fillStyle = '#e9dcc0'; c.font = '500 24px Arial, "Malgun Gothic", sans-serif'; c.fillText('경기 끝날 때까지 영업', 36, 130);
    MENU.forEach(([name, price], index) => {
      const x = 300 + (index % 3) * 240, y = index < 3 ? 64 : 132;
      c.fillStyle = '#fff4df'; c.font = '700 32px Arial, "Malgun Gothic", sans-serif'; c.fillText(name, x, y);
      // Prices follow each name's measured width, so longer names never run into them.
      const priceX = x + Math.max(120, c.measureText(name).width + 14);
      c.fillStyle = '#ffcf6e'; c.font = '600 26px Arial, sans-serif'; c.fillText(price, priceX, y);
    });
  });
}

function matchPoster() {
  return canvasTexture(512, 720, c => {
    c.fillStyle = '#14324a'; c.fillRect(0, 0, 512, 720);
    c.fillStyle = '#1f6f4a'; c.fillRect(40, 200, 432, 260);
    c.strokeStyle = '#e8f1e9'; c.lineWidth = 6; c.strokeRect(40, 200, 432, 260);
    c.beginPath(); c.arc(256, 330, 52, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(256, 200); c.lineTo(256, 460); c.stroke();
    c.fillStyle = '#ffd68a'; c.textAlign = 'center';
    c.font = '800 70px Arial, "Malgun Gothic", sans-serif'; c.fillText('새벽 EPL', 256, 120);
    c.fillStyle = '#f4f1ea'; c.font = '600 36px Arial, "Malgun Gothic", sans-serif'; c.fillText('같이 보면 더 맛있다', 256, 545);
    c.font = '500 26px Arial, "Malgun Gothic", sans-serif'; c.fillText('단체석 · 조용히 보기 환영', 256, 610);
  });
}

// Invented regulars' notes; no real names. Phase 4 lets guests pin their own matchday photo here.
const NOTES = ['또 올게요!', '닭다리는 양보', '새벽 4시 극장골', '우리 테이블 승리 요정', '다음 경기도 여기서', '반반 무많이'];

function regularsWall() {
  return canvasTexture(1024, 480, c => {
    c.fillStyle = '#b48a5a'; c.fillRect(0, 0, 1024, 480);
    for (let i = 0; i < 400; i++) { c.fillStyle = i % 2 ? '#a57b4c' : '#c39a69'; c.fillRect((i * 97) % 1024, (i * 53) % 480, 6, 4); }
    c.strokeStyle = '#6b4a32'; c.lineWidth = 14; c.strokeRect(7, 7, 1010, 466);
    c.fillStyle = '#3b2a1c'; c.font = '800 40px Arial, "Malgun Gothic", sans-serif'; c.textAlign = 'center'; c.fillText('단골 벽', 512, 52);
    const tones = ['#fff3a8', '#ffd0dc', '#cfe8ff', '#d8f5c8'];
    NOTES.forEach((note, index) => {
      const x = 60 + (index % 3) * 320, y = 90 + Math.floor(index / 3) * 180;
      c.save(); c.translate(x + 120, y + 70); c.rotate(((index % 3) - 1) * 0.06);
      if (index % 2) {
        c.fillStyle = '#f7f7f2'; c.fillRect(-110, -70, 220, 150); c.fillStyle = '#44607c'; c.fillRect(-96, -58, 192, 100);
        c.fillStyle = '#333'; c.font = '500 22px Arial, "Malgun Gothic", sans-serif'; c.fillText(note, 0, 66);
      } else {
        c.fillStyle = tones[index % tones.length]; c.fillRect(-110, -60, 220, 130);
        c.fillStyle = '#333'; c.font = '600 28px Arial, "Malgun Gothic", sans-serif'; c.fillText(note, 0, 10);
      }
      c.fillStyle = '#c0392b'; c.beginPath(); c.arc(0, -56, 9, 0, Math.PI * 2); c.fill();
      c.restore();
    });
  });
}

/** Shop-front lettering; generic names only, no real brands. */
function signBoard(text: string, { width = 1024, height = 128, background, color, glow, size = 78 }: {
  width?: number; height?: number; background: string; color: string; glow?: string; size?: number;
}) {
  return canvasTexture(width, height, c => {
    c.fillStyle = background; c.fillRect(0, 0, width, height);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 ${size}px Arial, "Malgun Gothic", sans-serif`;
    if (glow) { c.shadowColor = glow; c.shadowBlur = 24; }
    c.fillStyle = color; c.fillText(text, width / 2, height / 2 + 4);
  });
}

export default function ChickenShop({ stadium, match, video, inRoom, onSit, previewSeat, players, tableOrders, serverNow }: LoungeProps) {
  const { layout } = stadium;
  const spec = layout.indoor ?? CHICKEN_SHOP;
  const decor = useMemo(() => buildChickenShopDecor(spec), [spec]);
  const alley = useMemo(() => spec.outdoor ? buildChickenAlley(spec) : undefined, [spec]);
  const art = useMemo(() => ({ menu: menuBoard(), poster: matchPoster(), regulars: regularsWall(),
    shopSign: signBoard('새벽치킨', { background: '#1f1a17', color: '#ffe3a3', glow: '#ff9d2e', size: 92 }),
    liveSign: signBoard('새벽까지 축구 생중계', { width: 768, background: '#1f1a17', color: '#9fe7ff', glow: '#3cc7ff', size: 54 }),
    takeoutSign: signBoard('포장 · 배달', { width: 512, background: '#1f1a17', color: '#fff4df', size: 60 }),
    storeSign: signBoard('24시 편의점', { width: 768, background: '#178c84', color: '#ffffff', size: 70 }),
    laundrySign: signBoard('세탁소', { width: 768, background: '#2d5a8a', color: '#f4f6f8', size: 72 }) }), []);
  useEffect(() => () => {
    Object.values(decor).forEach(item => item.dispose()); Object.values(alley ?? {}).forEach(item => item.dispose());
    Object.values(art).forEach(item => item.dispose());
  }, [decor, alley, art]);
  const screens = useMemo<ScreenPlacement[]>(() => [
    { x: layout.board.x, y: layout.board.centerY, z: layout.board.z + 0.02, yaw: 0,
      width: layout.board.width, height: layout.board.height },
    ...spec.sideScreens.map(screen => ({ ...screen })),
  ], [layout.board, spec.sideScreens]);
  const { room } = spec;
  // Alley (야장) chairs are red plastic stools; indoor chairs are wood.
  const outdoorAt = useCallback((z: number) => z > room.maxZ, [room.maxZ]);
  const seatColor = useCallback((seat: { z: number }) => outdoorAt(seat.z) ? '#c8342b' : '#7b4a2e', [outdoorAt]);
  const counter = spec.furniture.find(item => item.id === 'counter')!;
  const part = (id: string) => spec.furniture.find(item => item.id === id);
  const store = part('store'), laundry = part('laundry'), pole = part('pole');
  const scooters = useMemo(() => spec.furniture.filter(item => item.id.startsWith('bike-')), [spec.furniture]);
  // The street vendor's merchandise stall at the alley's dead end, selling the colours of the
  // home side of the match on the screens, with the vendor behind the counter.
  const cart = part(MERCH_CART);
  const market = useMemo(() => {
    const kit = fanPropsFor(match.homeClubId, stadium.id), colours = { main: kit.prop, trim: kit.trim };
    return { ...buildStreetStall(colours), sign: streetStallSignArt(), prices: streetStallPriceArt(), vendor: createFanGeometry(false, '#3f5f8a') };
  }, [match.homeClubId, stadium.id]);
  useEffect(() => () => Object.values(market).forEach(item => item.dispose()), [market]);
  const orders = tableOrders ?? noOrders;
  const reservedTables = useMemo(() => new Set(orders.map(order => order.tableId)), [orders]);
  // Customer NPCs cheer with the fans' toast; the toast itself follows real video playback.
  const [cheering, setCheering] = useState(false);
  const front = room.maxZ + spec.wall;
  return <group name={stadium.id} userData={{ stadiumId: stadium.id, venue: true }}>
    {/* Warm interior light; the stadium sky lights stay for the shared scene. */}
    <pointLight position={[-3.5, spec.ceilingY - 0.3, -5]} color="#ffe0b3" intensity={9} distance={14}/>
    <pointLight position={[3.5, spec.ceilingY - 0.3, -5]} color="#ffe0b3" intensity={9} distance={14}/>
    {/* Structural meshes stop clicks so a wall never seats someone in a chair behind it. */}
    <group onClick={onSit ? event => event.stopPropagation() : undefined}>
      <VenueShell spec={spec} colors={colors}/>
      <mesh name="chicken-shop-decor" geometry={decor.solid}><meshStandardMaterial vertexColors roughness={0.85}/></mesh>
      <mesh name="chicken-shop-glow" geometry={decor.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      <HideInCutaway>
        <mesh geometry={decor.cutSolid}><meshStandardMaterial vertexColors roughness={0.85}/></mesh>
        <mesh geometry={decor.cutGlow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      </HideInCutaway>
      {/* The menu hangs from the ceiling above the counter front, clear of the fryer hood. */}
      <group name="chicken-shop-menu" position={[counter.x - counter.width / 2 - 0.05, 2.5, counter.z]} rotation-y={-Math.PI / 2}>
        <mesh><planeGeometry args={[4.6, 0.86]}/><meshBasicMaterial map={art.menu} toneMapped={false} side={DoubleSide}/></mesh>
        {[-1.9, 1.9].map(x => <mesh key={x} position={[x, (spec.ceilingY - 2.5) / 2 + 0.43, 0]}>
          <boxGeometry args={[0.02, spec.ceilingY - 2.93, 0.02]}/><meshStandardMaterial color="#2c2f33"/>
        </mesh>)}
      </group>
      <mesh name="chicken-shop-poster" position={[room.minX + 0.03, 1.75, -7.4]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[0.9, 1.26]}/><meshBasicMaterial map={art.poster} toneMapped={false}/>
      </mesh>
      <mesh name="chicken-shop-regulars-wall" position={[room.minX + 0.04, 1.65, -1.75]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[2.6, 1.22]}/><meshBasicMaterial map={art.regulars} toneMapped={false} side={DoubleSide}/>
      </mesh>
      {spec.tables.map(table => {
        const width = tableWidth(table);
        // Indoor tables are stainless; the alley's folding tables are red plastic on four legs.
        if (outdoorAt(table.z)) return <group key={table.id} name={`venue-table-${table.id}`} position={[table.x, 0, table.z]}>
          <mesh position-y={TABLE_HEIGHT - 0.025}><boxGeometry args={[width, 0.05, 0.8]}/><meshStandardMaterial color="#d23a2f" roughness={0.6}/></mesh>
          {[-1, 1].flatMap(sx => [-1, 1].map(sz => <mesh key={`${sx}${sz}`} position={[sx * (width / 2 - 0.08), (TABLE_HEIGHT - 0.05) / 2, sz * 0.32]}>
            <boxGeometry args={[0.05, TABLE_HEIGHT - 0.05, 0.05]}/><meshStandardMaterial color="#b0302a" roughness={0.6}/>
          </mesh>))}
        </group>;
        return <group key={table.id} name={`venue-table-${table.id}`} position={[table.x, 0, table.z]}>
          <mesh position-y={TABLE_HEIGHT - 0.03}><boxGeometry args={[width, 0.06, 0.8]}/><meshStandardMaterial color="#c3c9cc" roughness={0.35} metalness={0.45}/></mesh>
          <mesh position-y={(TABLE_HEIGHT - 0.06) / 2}><boxGeometry args={[0.1, TABLE_HEIGHT - 0.06, 0.1]}/><meshStandardMaterial color="#2c2f33"/></mesh>
          <mesh position-y={0.02}><boxGeometry args={[0.6, 0.04, 0.5]}/><meshStandardMaterial color="#2c2f33"/></mesh>
        </group>;
      })}
      {alley && <group name="chicken-shop-alley">
        <mesh name="chicken-alley" geometry={alley.solid}><meshStandardMaterial vertexColors roughness={0.9}/></mesh>
        <mesh name="chicken-alley-glow" geometry={alley.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
        {store && <mesh name="chicken-alley-store-sign" position={[store.x, 2.8, front + 0.095]}>
          <planeGeometry args={[store.width - 0.3, 0.5]}/><meshBasicMaterial map={art.storeSign} toneMapped={false}/>
        </mesh>}
        {/* The shop front, the laundry and the villas sit between the overview camera and the room. */}
        <HideInCutaway>
          <mesh geometry={alley.nearSolid}><meshStandardMaterial vertexColors roughness={0.9}/></mesh>
          <mesh geometry={alley.nearGlow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
          {/* The name sits over the door, so it reads from the doorway too. */}
          <mesh name="chicken-alley-shop-sign" position={[spec.door.x, 2.75, front + 0.065]}>
            <planeGeometry args={[6.0, 0.7]}/><meshBasicMaterial map={art.shopSign} toneMapped={false}/>
          </mesh>
          <mesh name="chicken-alley-live-sign" position={[-5.2, 2.75, front + 0.065]}>
            <planeGeometry args={[4.8, 0.6]}/><meshBasicMaterial map={art.liveSign} toneMapped={false}/>
          </mesh>
          <mesh name="chicken-alley-takeout-sign" position={[6.45, 2.75, front + 0.065]}>
            <planeGeometry args={[2.6, 0.6]}/><meshBasicMaterial map={art.takeoutSign} toneMapped={false}/>
          </mesh>
          {laundry && <mesh name="chicken-alley-laundry-sign" position={[laundry.x, 2.8, front + 0.095]}>
            <planeGeometry args={[laundry.width - 0.3, 0.46]}/><meshBasicMaterial map={art.laundrySign} toneMapped={false}/>
          </mesh>}
        </HideInCutaway>
        {/* Modelled counter-forward (+z); a quarter turn faces it west, down the alley. */}
        {cart && <group name="chicken-alley-merch-stall" position={[cart.x, 0, cart.z]} rotation-y={-Math.PI / 2}>
          <mesh geometry={market.solid}><meshStandardMaterial vertexColors roughness={0.85} side={DoubleSide}/></mesh>
          <mesh geometry={market.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
          <mesh position={[0, 2.42, 1.17]}><planeGeometry args={[2.5, 0.55]}/><meshBasicMaterial map={market.sign} toneMapped={false}/></mesh>
          <mesh position={[-1.05, 0.98, 0.72]} rotation-x={-0.25}><planeGeometry args={[0.6, 0.3]}/><meshBasicMaterial map={market.prices} toneMapped={false} side={DoubleSide}/></mesh>
          <mesh geometry={market.vendor} position={[0.35, 0, -0.35]} raycast={noNpcRaycast}><meshStandardMaterial vertexColors roughness={0.95}/></mesh>
          <pointLight position={[0, 1.7, 0.6]} color="#ffd9a0" intensity={5} distance={6}/>
        </group>}
        {/* Night lights: a street lamp on the pole and the convenience store's bright front. */}
        {pole && <pointLight position={[pole.x - 1.0, 5.8, pole.z - 0.3]} color="#ffe2b0" intensity={26} distance={16} decay={1.6}/>}
        {store && <pointLight position={[store.x + 0.6, 2.2, front + 1.6]} color="#dffcf6" intensity={8} distance={8}/>}
      </group>}
    </group>
    <SeatInstances seats={layout.seats} colorAt={seatColor} onSit={onSit} name="venue-seats"/>
    <VenueNpcs seats={layout.seats} seatById={layout.seatById} players={players ?? noPlayers} tables={spec.tables}
      owner={{ x: counter.x - 0.15, z: counter.z + 0.6, yaw: -Math.PI / 2 }} reservedTables={reservedTables} cheering={cheering}/>
    <TableFood tables={spec.tables} orders={orders} players={players ?? noPlayers} seatById={layout.seatById}
      video={video} match={match} onToast={setCheering}/>
    {alley && <Scooters spots={scooters} orders={orders} serverNow={serverNow}/>}
    <WallScreens screens={screens} video={video} inRoom={inRoom} title={stadium.name} subtitle={`${match.homeKo} vs ${match.awayKo}`}/>
    {previewSeat && <mesh raycast={() => {}} position={[previewSeat.x, previewSeat.y + 0.018, previewSeat.z]} rotation-x={-Math.PI / 2} rotation-z={-previewSeat.yaw}>
      <ringGeometry args={[0.33, 0.39, 4, 1, Math.PI / 4]}/><meshBasicMaterial color="#b3f6fa" toneMapped={false}/>
    </mesh>}
  </group>;
}
