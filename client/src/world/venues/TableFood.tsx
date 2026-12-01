import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, Group, SRGBColorSpace, Sprite } from 'three';
import type { MatchDefinition } from '../../../../shared/match';
import type { Player } from '../../../../shared/protocol';
import type { Seat } from '../../../../shared/seats';
import { TABLE_HEIGHT, type VenueTable } from '../../../../shared/venues';
import { toastProgress, type ChickenMenu, type TableOrder } from '../../../../shared/venueOrders';
import { noNpcRaycast } from '../atmosphere/npcGeometry';
import { createPlaybackReactionState, playbackCanReact } from '../atmosphere/playbackReaction';
import { BOTTLE_SCALE, ORDER_BOTTLE, ORDER_TRAY_Z, TRAY_SCALE, tableFoodMaterial, trayFor, useTableFoodModels } from './tableFoodModels';

// Fried pieces per menu: golden, glazed red, half and half, golden with scallions.
const PIECES: Record<ChickenMenu, readonly string[]> = {
  fried: ['#c8862e', '#b8752a', '#d29640'], yangnyeom: ['#9c2f1a', '#8a2614', '#a8391f'],
  half: ['#c8862e', '#9c2f1a', '#d29640'], pa: ['#c8862e', '#b8752a', '#d29640'],
};
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function toastLabel() {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.fillStyle = 'rgba(20, 28, 38, 0.88)'; c.beginPath(); c.roundRect(8, 14, 240, 100, 50); c.fill();
  c.fillStyle = '#ffe3a3'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '800 64px Arial, "Malgun Gothic", sans-serif'; c.fillText('짠!', 128, 68);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A glass in front of a seated fan; it rises to meet the others over the table at a goal. */
interface Glass { key: string; rest: [number, number, number]; meet: [number, number, number] }

/**
 * Ordered food on venue tables: a chicken box in the middle, soft-drink bottles and a glass
 * in front of each seated fan. When the match video really reaches the goal, the glasses of
 * each ordered table rise and clink above it with a "짠!" label (see toastProgress).
 */
export default function TableFood({ tables, orders, players, seatById, video, match, onToast }: {
  tables: readonly VenueTable[]; orders: readonly TableOrder[]; players: readonly Player[];
  seatById: ReadonlyMap<string, Seat>; video: HTMLVideoElement | null; match: MatchDefinition;
  onToast?: (toasting: boolean) => void;
}) {
  const label = useMemo(toastLabel, []);
  useEffect(() => () => label.dispose(), [label]);
  // Blender trays and bottles once loaded; the code-built box and bottles until then.
  const models = useTableFoodModels();
  const served = useMemo(() => orders.flatMap(order => {
    const table = tables.find(item => item.id === order.tableId);
    if (!table) return [];
    const glasses: Glass[] = players.flatMap(player => {
      const seat = player.seatId ? seatById.get(player.seatId) : undefined;
      if (!seat || seat.tableId !== table.id) return [];
      const side = Math.sign(seat.z - table.z) || 1, dx = seat.x - table.x;
      return [{ key: seat.id, rest: [dx, 0.07, side * 0.28], meet: [dx * 0.18, 1.32 - TABLE_HEIGHT, side * 0.06] }];
    });
    return [{ order, table, glasses }];
  }), [orders, tables, players, seatById]);
  const glassRefs = useRef(new Map<string, Group>());
  const labelRefs = useRef(new Map<string, Sprite>());
  const playback = useRef(createPlaybackReactionState());
  const toasting = useRef(false);
  useFrame(({ clock }) => {
    let progress: number | null = null;
    if (video && match.demo) {
      const ready = playbackCanReact(playback.current, { time: video.currentTime, readyState: video.readyState,
        paused: video.paused, seeking: video.seeking }, clock.elapsedTime);
      if (ready) progress = toastProgress(video.currentTime % match.duration - match.goalAt);
    }
    const on = progress !== null;
    if (on !== toasting.current) { toasting.current = on; onToast?.(on); }
    const p = progress ?? 0;
    // Rise, clink with a little bounce, then settle back on the table.
    const lift = on ? smooth(0, 0.22, p) * (1 - smooth(0.8, 1, p)) : 0;
    const bounce = on && p > 0.22 && p < 0.8 ? Math.sin((p - 0.22) * 42) * 0.012 : 0;
    for (const { table, glasses } of served) {
      for (const glass of glasses) {
        const group = glassRefs.current.get(table.id + glass.key);
        if (!group) continue;
        group.position.set(glass.rest[0] + (glass.meet[0] - glass.rest[0]) * lift,
          glass.rest[1] + (glass.meet[1] - glass.rest[1]) * lift + bounce, glass.rest[2] + (glass.meet[2] - glass.rest[2]) * lift);
        group.rotation.z = (glass.rest[0] < 0 ? -1 : 1) * 0.35 * lift;
      }
      const sprite = labelRefs.current.get(table.id);
      if (sprite) sprite.visible = on && glasses.length > 0;
    }
  });
  return <group name="venue-table-food" userData={{ orders: served.length, models: models ? 'blender' : 'code' }}>
    {served.map(({ order, table, glasses }) => <group key={table.id} name={`venue-order-${table.id}`} position={[table.x, TABLE_HEIGHT, table.z]}
      userData={{ menu: order.menu }}>
      {models ? <>
        {/* The menu's paper tray; the napkin holder and radish stay at the centre. 파닭 is the fried tray with scallions on top. */}
        <group position={[0, 0, ORDER_TRAY_Z]}>
          <mesh name="venue-chicken-tray" geometry={models.trays[trayFor(order.menu)]} material={tableFoodMaterial} scale={TRAY_SCALE} raycast={noNpcRaycast}/>
          {order.menu === 'pa' && [[-0.08, -0.03], [0.01, 0.03], [0.09, -0.01], [-0.02, -0.06]].map(([x, z], i) =>
            <mesh key={i} position={[x, 0.112, z]} rotation-y={x * 7 + i} raycast={noNpcRaycast}>
              <boxGeometry args={[0.13, 0.008, 0.014]}/><meshStandardMaterial color="#6fae3c"/>
            </mesh>)}
        </group>
        {/* Soft drinks only: the cola bottle and the same bottle in cider green (no alcohol, decision A). */}
        {[models.cola, models.cider].map((bottle, i) => <mesh key={i} name="venue-soft-drink" geometry={bottle} material={tableFoodMaterial}
          position={[(i ? 1 : -1) * ORDER_BOTTLE.x, 0, ORDER_BOTTLE.z]} rotation-y={i * 2.4} scale={BOTTLE_SCALE} raycast={noNpcRaycast}/>)}
      </> : <>
        {/* An open kraft box with three pieces; the napkin holder and radish stay at the centre. */}
        <group position={[0, 0, ORDER_TRAY_Z]}>
          <mesh position-y={0.035} raycast={noNpcRaycast}><boxGeometry args={[0.38, 0.07, 0.26]}/><meshStandardMaterial color="#e2c38c" roughness={0.9}/></mesh>
          <mesh position={[0, 0.09, -0.13]} rotation-x={-0.5} raycast={noNpcRaycast}><boxGeometry args={[0.38, 0.14, 0.01]}/><meshStandardMaterial color="#d9b97e" roughness={0.9}/></mesh>
          <mesh position={[0, 0.071, 0.132]} raycast={noNpcRaycast}><boxGeometry args={[0.38, 0.02, 0.005]}/><meshStandardMaterial color="#c0392b"/></mesh>
          {PIECES[order.menu].map((color, i) => <mesh key={i} position={[(i - 1) * 0.1, 0.095, (i % 2 ? 0.04 : -0.03)]} rotation-y={i * 0.7} raycast={noNpcRaycast}>
            <boxGeometry args={[0.1, 0.06, 0.08]}/><meshStandardMaterial color={color} roughness={order.menu === 'yangnyeom' ? 0.45 : 0.8}/>
          </mesh>)}
          {order.menu === 'pa' && [-0.08, 0.02, 0.1].map(x => <mesh key={x} position={[x, 0.13, 0]} rotation-y={x * 6} raycast={noNpcRaycast}>
            <boxGeometry args={[0.12, 0.008, 0.012]}/><meshStandardMaterial color="#6fae3c"/>
          </mesh>)}
        </group>
        {/* Soft drinks only: a cola and a cider bottle (no alcohol, decision A). */}
        {[['#3a1d12', '#c0392b', -ORDER_BOTTLE.x], ['#bfe3c9', '#2e8b57', ORDER_BOTTLE.x]].map(([body, cap, x]) => <group key={String(x)} position={[Number(x), 0, ORDER_BOTTLE.z]}>
          <mesh position-y={0.13} raycast={noNpcRaycast}><cylinderGeometry args={[0.045, 0.05, 0.26, 12]}/><meshStandardMaterial color={String(body)} roughness={0.3}/></mesh>
          <mesh position-y={0.28} raycast={noNpcRaycast}><cylinderGeometry args={[0.018, 0.022, 0.05, 8]}/><meshStandardMaterial color={String(cap)}/></mesh>
        </group>)}
      </>}
      {glasses.map(glass => <group key={glass.key} ref={group => { if (group) glassRefs.current.set(table.id + glass.key, group); else glassRefs.current.delete(table.id + glass.key); }}
        position={glass.rest}>
        <mesh raycast={noNpcRaycast}><cylinderGeometry args={[0.035, 0.03, 0.11, 12]}/><meshStandardMaterial color="#d8edf3" transparent opacity={0.55}/></mesh>
        <mesh position-y={-0.012} raycast={noNpcRaycast}><cylinderGeometry args={[0.031, 0.028, 0.075, 12]}/><meshStandardMaterial color="#4a2413"/></mesh>
      </group>)}
      <sprite ref={sprite => { if (sprite) labelRefs.current.set(table.id, sprite); else labelRefs.current.delete(table.id); }}
        visible={false} position={[0, 1.95 - TABLE_HEIGHT, 0]} scale={[0.6, 0.3, 1]} raycast={noNpcRaycast}>
        <spriteMaterial map={label} toneMapped={false} depthTest={false}/>
      </sprite>
    </group>)}
  </group>;
}
