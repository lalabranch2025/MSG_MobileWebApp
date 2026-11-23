import { useFrame } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import { DoubleSide, Group, OrthographicCamera } from 'three';
import type { IndoorSpec } from '../../../../shared/venues';

export interface VenueColors { floor: string; wall: string; ceiling: string; trim: string; light: string }

function Slab({ x, y, z, width, height, depth, color }: {
  x: number; y: number; z: number; width: number; height: number; depth: number; color: string;
}) {
  return <mesh position={[x, y, z]}>
    <boxGeometry args={[width, height, depth]}/><meshStandardMaterial color={color} roughness={0.9}/>
  </mesh>;
}

/**
 * Floor, four walls with the south door, and a ceiling with light panels.
 * The orthographic overview and preview look down from +x/+z, so the ceiling
 * and those two walls hide there; the chase and first-person views see all of them.
 */
/** Children hide while an orthographic (cutaway) camera is active, like the near walls. */
export function HideInCutaway({ children }: { children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(({ camera }) => { if (group.current) group.current.visible = !(camera instanceof OrthographicCamera); });
  return <group ref={group}>{children}</group>;
}

export default function VenueShell({ spec, colors }: { spec: IndoorSpec; colors: VenueColors }) {
  const { room, wall, ceilingY, door } = spec;
  const cut = useRef<Group[]>([]);
  useFrame(({ camera }) => {
    const open = camera instanceof OrthographicCamera;
    for (const part of cut.current) if (part) part.visible = !open;
  });
  const width = room.maxX - room.minX, depth = room.maxZ - room.minZ;
  const cx = (room.minX + room.maxX) / 2, cz = (room.minZ + room.maxZ) / 2;
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  const outerMinX = room.minX - wall, outerMaxX = room.maxX + wall;
  const southZ = room.maxZ + wall / 2;
  const register = (index: number) => (group: Group | null) => { if (group) cut.current[index] = group; };
  return <group name="venue-shell">
    <Slab x={cx} y={-0.05} z={cz + wall / 2} width={width + wall * 2} height={0.1} depth={depth + wall * 3} color={colors.floor}/>
    <group name="venue-wall-north">
      <Slab x={cx} y={ceilingY / 2} z={room.minZ - wall / 2} width={width + wall * 2} height={ceilingY} depth={wall} color={colors.wall}/>
    </group>
    <group name="venue-wall-west">
      <Slab x={room.minX - wall / 2} y={ceilingY / 2} z={cz} width={wall} height={ceilingY} depth={depth} color={colors.wall}/>
    </group>
    <group name="venue-wall-east" ref={register(0)}>
      <Slab x={room.maxX + wall / 2} y={ceilingY / 2} z={cz} width={wall} height={ceilingY} depth={depth} color={colors.wall}/>
    </group>
    <group name="venue-wall-south" ref={register(1)}>
      <Slab x={(outerMinX + doorLeft) / 2} y={ceilingY / 2} z={southZ} width={doorLeft - outerMinX} height={ceilingY} depth={wall} color={colors.wall}/>
      <Slab x={(doorRight + outerMaxX) / 2} y={ceilingY / 2} z={southZ} width={outerMaxX - doorRight} height={ceilingY} depth={wall} color={colors.wall}/>
      <Slab x={door.x} y={(door.height + ceilingY) / 2} z={southZ} width={door.width} height={ceilingY - door.height} depth={wall} color={colors.wall}/>
      <Slab x={door.x} y={door.height + 0.04} z={southZ} width={door.width + 0.16} height={0.08} depth={wall + 0.06} color={colors.trim}/>
      {!spec.doorOpen && <group name="venue-door">
        {[-1, 1].map(side => <Slab key={side} x={door.x + side * (door.width / 2 - 0.04)} y={door.height / 2} z={southZ} width={0.08} height={door.height} depth={0.06} color={colors.trim}/>)}
        <Slab x={door.x} y={1.0} z={southZ} width={door.width - 0.08} height={0.06} depth={0.06} color={colors.trim}/>
        <mesh position={[door.x, door.height / 2, southZ]}>
          <planeGeometry args={[door.width - 0.08, door.height]}/>
          <meshStandardMaterial color="#9fb6c2" transparent opacity={0.35} depthWrite={false} side={DoubleSide}/>
        </mesh>
      </group>}
    </group>
    <group name="venue-ceiling" ref={register(2)}>
      <Slab x={cx} y={ceilingY + 0.05} z={cz} width={width + wall * 2} height={0.1} depth={depth + wall * 2} color={colors.ceiling}/>
      {[-1, 0, 1].flatMap(column => [0.3, 0.7].map(row => <mesh key={`${column}-${row}`}
        position={[cx + column * width / 3.2, ceilingY - 0.01, room.minZ + depth * row]} rotation-x={Math.PI / 2}>
        <planeGeometry args={[1.4, 0.4]}/><meshBasicMaterial color={colors.light} toneMapped={false}/>
      </mesh>))}
    </group>
    {/* A skirting line makes the wall base readable in the grey-box stage. */}
    {[room.minX + 0.01, room.maxX - 0.01].map(x => <Slab key={x} x={x} y={0.06} z={cz} width={0.02} height={0.12} depth={depth} color={colors.trim}/>)}
    <Slab x={cx} y={0.06} z={room.minZ + 0.01} width={width} height={0.12} depth={0.02} color={colors.trim}/>
  </group>;
}
