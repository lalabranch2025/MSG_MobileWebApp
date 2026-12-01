import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Html } from '@react-three/drei/web/Html.js';
import { DoubleSide, type BufferGeometry } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { FOOD_TRUCK, MERCH_STALL, plazaStallNear, type PlazaStallId } from '../../../../shared/plazaStalls';
import { fanKitForStadium } from '../../../../shared/matchday';
import type { Player } from '../../../../shared/protocol';
import { loadModelGeometries } from '../modelGeometry';
import { BOARD_X, BUS_FRONT_SIGN, BUS_MENU, BUS_SIGN, buildFoodTruck, buildMarketStall, busSignArt, stallBoardArt, stallFasciaArt, truckMenuArt,
  truckRearArt, truckSideArt, truckSignArt, VAN_AWNING } from './plazaStallGeometry';

/** The red double-decker food bus (assets/blender/props/food_truck.py): body and unlit lamps. */
const FOOD_BUS_MODEL = '/models/props/food_truck.glb';
const FOOD_BUS_MESHES = ['prop_food_truck', 'prop_food_truck_glow'] as const;

/** The bus geometry once loaded; null before that or if it fails, while the code-built van stands in. */
function useFoodBus() {
  const [bus, setBus] = useState<{ solid: BufferGeometry; glow: BufferGeometry } | null>(null);
  useEffect(() => {
    let live = true;
    loadModelGeometries(FOOD_BUS_MODEL, FOOD_BUS_MESHES).then(meshes => {
      if (live) setBus({ solid: meshes.prop_food_truck, glow: meshes.prop_food_truck_glow });
    }, error => console.warn('[model] keeping the built-in van:', error));
    return () => { live = false; };
  }, []);
  return bus;
}

/**
 * The square's Coupang Eats food truck and merchandise stall (footprints in
 * shared/plazaStalls.ts). A click on either, from within reach of its counter, opens its
 * order window; the E key and the on-screen button do the same from WatchStage.
 */
export default function PlazaStalls({ stadiumId, players, selfId, onInteract, labelLayer }: {
  stadiumId: string; players: readonly Player[]; selfId: string | null;
  onInteract?: (stall: PlazaStallId) => void; labelLayer: RefObject<HTMLDivElement>;
}) {
  const colours = useMemo(() => { const kit = fanKitForStadium(stadiumId); return { main: kit.prop, trim: kit.trim }; }, [stadiumId]);
  const bus = useFoodBus();
  const truck = useMemo(buildFoodTruck, []);
  const stall = useMemo(() => buildMarketStall(colours), [colours]);
  const art = useMemo(() => ({ side: truckSideArt(), rear: truckRearArt(), menu: truckMenuArt(), sign: truckSignArt(), bus: busSignArt(),
    fascia: stallFasciaArt(colours), board: stallBoardArt() }), [colours]);
  useEffect(() => () => { truck.solid.dispose(); truck.glow.dispose(); }, [truck]);
  useEffect(() => () => { stall.solid.dispose(); stall.glow.dispose(); }, [stall]);
  useEffect(() => () => Object.values(art).forEach(texture => texture.dispose()), [art]);
  const self = players.find(player => player.id === selfId);
  const near = self && !self.seatId ? plazaStallNear(self.x, self.z)?.id : undefined;
  const open = (id: PlazaStallId) => (event: ThreeEvent<MouseEvent>) => {
    const player = players.find(item => item.id === selfId);
    if (!player || plazaStallNear(player.x, player.z)?.id !== id) return;
    event.stopPropagation(); onInteract?.(id);
  };
  const label = (id: PlazaStallId, text: string, y: number) =>
    <Html portal={labelLayer} center position={[0, y, 0]} zIndexRange={[2, 1]} style={{ pointerEvents: 'none' }}>
      <span className="matchday-place-label" data-plaza-stall={id} data-near={near === id}>{text}{near === id ? ' · E' : ''}</span>
    </Html>;
  return <group name="plaza-stalls">
    <group name="eats-food-truck" position={[FOOD_TRUCK.x, 0, FOOD_TRUCK.z]} onClick={open('truck')} userData={{ model: bus ? 'bus' : 'van' }}>
      {/* Separate keys: React must not reuse the van's meshes for the bus, or a mesh that had a geometry
          prop drops the plane geometry its new child attaches (the side sign came out empty). */}
      {bus ? <group key="bus" name="eats-food-bus" rotation-y={FOOD_TRUCK.facing === 1 ? 0 : Math.PI}>
        {/* The bus is modelled nose +z with its counter on +x. Flipping it end for end turns the nose to
            the stadium and keeps the counter on the walk side; the lettering stays outside the flip. */}
        <group scale-z={-1}>
          {/* Double-sided: the model leaves out faces it treats as hidden, such as the front of the destination blind. */}
          <mesh geometry={bus.solid}><meshStandardMaterial vertexColors roughness={0.6} metalness={0.05} side={DoubleSide}/></mesh>
          <mesh geometry={bus.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
        </group>
        {/* Coupang Eats on the gold-framed side board, the destination blind over the cab and a menu beside
            the board (model-space places in plazaStallGeometry.ts; z is negated like the flipped model). */}
        <mesh name="eats-side-sign" position={[BUS_SIGN.x, BUS_SIGN.y, -BUS_SIGN.z]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[BUS_SIGN.width, BUS_SIGN.height]}/><meshBasicMaterial map={art.bus} toneMapped={false}/>
        </mesh>
        <mesh name="eats-front-sign" position={[0, BUS_FRONT_SIGN.y, -BUS_FRONT_SIGN.z]} rotation-y={Math.PI}>
          <planeGeometry args={[BUS_FRONT_SIGN.width, BUS_FRONT_SIGN.height]}/><meshBasicMaterial map={art.sign} toneMapped={false}/>
        </mesh>
        <mesh name="eats-menu" position={[BUS_MENU.x, BUS_MENU.y, -BUS_MENU.z]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[BUS_MENU.width, BUS_MENU.height]}/><meshBasicMaterial map={art.menu} toneMapped={false}/>
        </mesh>
      </group> : <group key="van" name="eats-food-van" rotation-y={FOOD_TRUCK.facing === 1 ? Math.PI : 0}>
        {/* Until the bus loads: the code-built van, modelled with its hatch on -x and turned half round. */}
        {/* A little self-light keeps the white van white under the square's night lighting. */}
        <mesh geometry={truck.solid}><meshStandardMaterial vertexColors roughness={0.62} metalness={0.08} emissive="#aebfd0" emissiveIntensity={0.16}/></mesh>
        <mesh geometry={truck.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
        {/* Lettering: the side away from the walk, the tail, and the menu by the hatch. */}
        <mesh position={[1.106, 2.02, -0.75]} rotation-y={Math.PI / 2}><planeGeometry args={[3.5, 1.31]}/><meshBasicMaterial map={art.side} toneMapped={false}/></mesh>
        <mesh position={[0, 1.95, -2.706]} rotation-y={Math.PI}><planeGeometry args={[1.9, 1.9]}/><meshBasicMaterial map={art.rear} toneMapped={false}/></mesh>
        <mesh position={[-1.106, 1.9, 0.92]} rotation-y={-Math.PI / 2}><planeGeometry args={[0.5, 0.67]}/><meshBasicMaterial map={art.menu} toneMapped={false}/></mesh>
        <mesh name="eats-roof-sign" position={[-1.04, 3.31, VAN_AWNING.z]} rotation-y={-Math.PI / 2}><planeGeometry args={[2.62, 0.51]}/><meshBasicMaterial map={art.sign} toneMapped={false}/></mesh>
        <mesh name="eats-nose-plate" position={[0, 1.44, 2.706]}><planeGeometry args={[1.5, 0.293]}/><meshBasicMaterial map={art.sign} toneMapped={false}/></mesh>
      </group>}
      {label('truck', FOOD_TRUCK.label, 4.3)}
    </group>
    {/* The stall is modelled counter-forward (+z); a quarter turn faces it across the walk. */}
    <group name="merch-market-stall" position={[MERCH_STALL.x, 0, MERCH_STALL.z]} rotation-y={MERCH_STALL.facing * Math.PI / 2} onClick={open('stall')}>
      <mesh geometry={stall.solid}><meshStandardMaterial vertexColors roughness={0.9} side={DoubleSide}/></mesh>
      <mesh geometry={stall.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      <mesh position={[0, 2.5, 1.37]}><planeGeometry args={[2.7, 0.5]}/><meshBasicMaterial map={art.fascia} toneMapped={false} side={DoubleSide}/></mesh>
      <mesh position={[BOARD_X, 0.43, 1.412]} rotation-x={-0.2}><planeGeometry args={[0.46, 0.64]}/><meshBasicMaterial map={art.board} toneMapped={false}/></mesh>
      {label('stall', MERCH_STALL.label, 4.2)}
    </group>
  </group>;
}
