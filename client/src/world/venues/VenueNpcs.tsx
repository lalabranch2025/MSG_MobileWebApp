import { useEffect, useMemo } from 'react';
import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { Seat } from '../../../../shared/seats';
import { tableHeight, type VenueTable } from '../../../../shared/venues';
import { createFanGeometry, noNpcRaycast } from '../atmosphere/npcGeometry';
import { CHICKEN_SHOP_CUSTOMERS, CUSTOMER_SHIRTS, customerSpots, visibleCustomers } from './customers';
import { BOTTLE_SCALE, NPC_BOTTLE, NPC_TRAY_Z, NPC_TRAYS, TRAY_SCALE, tableFoodMaterial, useTableFoodModels } from './tableFoodModels';

function nameTag(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 160;
  const c = canvas.getContext('2d')!;
  c.fillStyle = 'rgba(20, 28, 38, 0.86)';
  c.beginPath(); c.roundRect(8, 24, 496, 112, 56); c.fill();
  c.fillStyle = '#ffd68a'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '700 60px Arial, "Malgun Gothic", sans-serif'; c.fillText(text, 256, 82, 460);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * Venue NPCs: the owner or bartender at work and customers at a few tables.
 * They are scenery only: no raycasts, no player entries and no chair reservations.
 * Customers' food and soft drinks sit on their tables and leave with them.
 */
export default function VenueNpcs({ seats, seatById, players, tables, owner, reservedTables, cheering = false,
  customers = CHICKEN_SHOP_CUSTOMERS, ownerLabel = '사장님 · NPC', ownerStyle = 'apron', food = 'chicken' }: {
  seats: readonly Seat[]; seatById: ReadonlyMap<string, Seat>; players: readonly Player[];
  tables: readonly VenueTable[]; owner: { x: number; z: number; yaw: number };
  /** Chair indexes per table where customers sit (see customers.ts). */
  customers?: Readonly<Record<string, readonly number[]>>;
  ownerLabel?: string;
  /** A white apron and cap (chicken shop) or a white shirt and dark waistcoat (pub). */
  ownerStyle?: 'apron' | 'waistcoat';
  /** Chicken and cola, or a pub plate of chips with soft drinks. */
  food?: 'chicken' | 'pub';
  /** Tables with a fans' order; customers stay away while the food is there. */
  reservedTables?: ReadonlySet<string>;
  /** Customers raise their arms while the video shows the goal. */
  cheering?: boolean;
}) {
  // Both poses are built once; a goal only swaps which one each customer uses.
  const poses = useMemo(() => [false, true].map(raised => CUSTOMER_SHIRTS.map(shirt => createFanGeometry(true, shirt, raised))), []);
  const geometries = poses[cheering ? 1 : 0];
  const ownerGeometry = useMemo(() => createFanGeometry(false, '#efece4'), []);
  const material = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), []);
  const tag = useMemo(() => nameTag(ownerLabel), [ownerLabel]);
  // The chicken shop's trays and cola come from Blender models once loaded; the pub skips the download.
  const foodModels = useTableFoodModels(food === 'chicken');
  useEffect(() => () => {
    poses.flat().forEach(geometry => geometry.dispose()); ownerGeometry.dispose(); material.dispose(); tag.dispose();
  }, [poses, ownerGeometry, material, tag]);
  const spots = useMemo(() => customerSpots(seats, customers), [seats, customers]);
  const visible = useMemo(() => visibleCustomers(spots, players, seatById, 1.0, reservedTables), [spots, players, seatById, reservedTables]);
  const servedTables = useMemo(() => tables.filter(table => visible.some(spot => spot.tableId === table.id)), [tables, visible]);
  return <group name="venue-npcs" userData={{ virtual: true, reservesSeats: false, customers: visible.length, cheering }}>
    {visible.map(spot => {
      const seat = seatById.get(spot.seatId)!;
      return <mesh key={spot.seatId} name="venue-customer" geometry={geometries[CUSTOMER_SHIRTS.indexOf(spot.shirt as typeof CUSTOMER_SHIRTS[number])]}
        // The seated model sits at chair height; stools lift it by the difference.
        material={material} position={[seat.x, (seat.floorY ?? 0) + seat.y - 0.48, seat.z]} rotation-y={seat.yaw} raycast={noNpcRaycast}/>;
    })}
    {food === 'pub' && servedTables.map(table => <group key={table.id} name="venue-customer-table" position={[table.x, tableHeight(table), table.z]}>
      {/* A shared plate of chips and two soft drinks (lemonade and cola); no alcohol. */}
      <mesh position={[0, 0.01, 0]} raycast={noNpcRaycast}><cylinderGeometry args={[0.16, 0.16, 0.02, 16]}/><meshStandardMaterial color="#f1efe8"/></mesh>
      {[-0.06, 0, 0.06].map((dx, i) => <mesh key={i} position={[dx, 0.04, (i - 1) * 0.05]} rotation-y={i} raycast={noNpcRaycast}>
        <boxGeometry args={[0.12, 0.03, 0.03]}/><meshStandardMaterial color="#e0b45a"/>
      </mesh>)}
      {[['#f3eecb', -0.3], ['#4a2413', 0.3]].map(([color, dx]) => <mesh key={String(dx)} position={[Number(dx), 0.07, 0.12]} raycast={noNpcRaycast}>
        <cylinderGeometry args={[0.04, 0.035, 0.14, 12]}/><meshStandardMaterial color={String(color)} transparent opacity={0.85}/>
      </mesh>)}
    </group>)}
    {food === 'chicken' && servedTables.map(table => {
      // The napkin holder and radish cup stay in the middle; food and cola take the north half.
      const tray = foodModels?.trays[NPC_TRAYS[tables.indexOf(table) % NPC_TRAYS.length]];
      return <group key={table.id} name="venue-customer-table" position={[table.x, tableHeight(table), table.z]}>
        {foodModels && tray ? <>
          <mesh geometry={tray} material={tableFoodMaterial} position-z={NPC_TRAY_Z} scale={TRAY_SCALE} raycast={noNpcRaycast}/>
          <mesh geometry={foodModels.cola} material={tableFoodMaterial} position={[NPC_BOTTLE.x, 0, NPC_BOTTLE.z]} scale={BOTTLE_SCALE} raycast={noNpcRaycast}/>
        </> : <>
          <mesh position={[0, 0.04, NPC_TRAY_Z]} raycast={noNpcRaycast}><boxGeometry args={[0.36, 0.08, 0.3]}/><meshStandardMaterial color="#e2c38c"/></mesh>
          {[-0.08, 0, 0.08].map((dx, i) => <mesh key={i} position={[dx, 0.1, NPC_TRAY_Z + (i - 1) * 0.06]} raycast={noNpcRaycast}>
            <boxGeometry args={[0.09, 0.06, 0.08]}/><meshStandardMaterial color={i === 1 ? '#8b3a1c' : '#b06a2c'}/>
          </mesh>)}
          <mesh position={[NPC_BOTTLE.x, 0.13, NPC_BOTTLE.z]} raycast={noNpcRaycast}><cylinderGeometry args={[0.04, 0.04, 0.26, 10]}/><meshStandardMaterial color="#9b1c1c"/></mesh>
        </>}
        {[-0.35, 0.3].map(dx => <mesh key={dx} position={[dx, 0.05, 0.22]} raycast={noNpcRaycast}>
          <cylinderGeometry args={[0.035, 0.03, 0.1, 10]}/><meshStandardMaterial color="#c9e2ec" transparent opacity={0.7}/>
        </mesh>)}
      </group>;
    })}
    <group name="venue-owner" position={[owner.x, 0, owner.z]} rotation-y={owner.yaw}>
      <mesh geometry={ownerGeometry} material={material} raycast={noNpcRaycast}/>
      {ownerStyle === 'apron' ? <>
        <mesh position={[0, 0.85, 0.14]} raycast={noNpcRaycast}><boxGeometry args={[0.4, 0.62, 0.02]}/><meshStandardMaterial color="#f7f5ef"/></mesh>
        <mesh position={[0, 1.6, -0.01]} raycast={noNpcRaycast}><boxGeometry args={[0.3, 0.05, 0.27]}/><meshStandardMaterial color="#f7f5ef"/></mesh>
      </> : [-1, 1].map(side => <mesh key={side} position={[side * 0.12, 1.08, 0.13]} raycast={noNpcRaycast}>
        <boxGeometry args={[0.16, 0.42, 0.02]}/><meshStandardMaterial color="#2a2f36"/>
      </mesh>)}
      <sprite position={[0, 2.05, 0]} scale={[0.95, 0.3, 1]} raycast={noNpcRaycast}>
        <spriteMaterial map={tag} depthWrite={false} toneMapped={false}/>
      </sprite>
    </group>
  </group>;
}
