import { useEffect, useMemo, type RefObject } from 'react';
import { Html } from '@react-three/drei/web/Html.js';
import { DoubleSide } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { FOOD_TRUCK, MERCH_STALL, plazaStallNear, TRUCK_AWNING, type PlazaStallId } from '../../../../shared/plazaStalls';
import { fanKitForStadium } from '../../../../shared/matchday';
import type { Player } from '../../../../shared/protocol';
import { BOARD_X, buildFoodTruck, buildMarketStall, stallBoardArt, stallFasciaArt, truckMenuArt, truckRearArt, truckSideArt, truckSignArt } from './plazaStallGeometry';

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
  const truck = useMemo(buildFoodTruck, []);
  const stall = useMemo(() => buildMarketStall(colours), [colours]);
  const art = useMemo(() => ({ side: truckSideArt(), rear: truckRearArt(), menu: truckMenuArt(), sign: truckSignArt(),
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
    {/* The truck is modelled with its hatch on -x; half a turn puts the hatch on the +x side. */}
    <group name="eats-food-truck" position={[FOOD_TRUCK.x, 0, FOOD_TRUCK.z]} rotation-y={FOOD_TRUCK.facing === 1 ? Math.PI : 0} onClick={open('truck')}>
      {/* A little self-light keeps the white van white under the square's night lighting. */}
      <mesh geometry={truck.solid}><meshStandardMaterial vertexColors roughness={0.62} metalness={0.08} emissive="#aebfd0" emissiveIntensity={0.16}/></mesh>
      <mesh geometry={truck.glow}><meshBasicMaterial vertexColors toneMapped={false}/></mesh>
      {/* Lettering: the side away from the walk, the tail, and the menu by the hatch. */}
      <mesh position={[1.106, 2.02, -0.75]} rotation-y={Math.PI / 2}><planeGeometry args={[3.5, 1.31]}/><meshBasicMaterial map={art.side} toneMapped={false}/></mesh>
      <mesh position={[0, 1.95, -2.706]} rotation-y={Math.PI}><planeGeometry args={[1.9, 1.9]}/><meshBasicMaterial map={art.rear} toneMapped={false}/></mesh>
      <mesh position={[-1.106, 1.9, 0.92]} rotation-y={-Math.PI / 2}><planeGeometry args={[0.5, 0.67]}/><meshBasicMaterial map={art.menu} toneMapped={false}/></mesh>
      <mesh name="eats-roof-sign" position={[-1.04, 3.31, TRUCK_AWNING.z]} rotation-y={-Math.PI / 2}><planeGeometry args={[2.62, 0.51]}/><meshBasicMaterial map={art.sign} toneMapped={false}/></mesh>
      <mesh name="eats-nose-plate" position={[0, 1.44, 2.706]}><planeGeometry args={[1.5, 0.293]}/><meshBasicMaterial map={art.sign} toneMapped={false}/></mesh>
      {label('truck', FOOD_TRUCK.label, 4.1)}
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
