import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei/web/Html.js';
import { Color, DynamicDrawUsage, Group, InstancedMesh } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumAtmosphereConfig, AtmospherePhase, StaffRole, StaffSpec, WalkerRoute } from '../../../../shared/stadiumAtmosphere';
import { atmosphereHash } from '../../../../shared/stadiumAtmosphere';
import { createFanGeometry, instanceTransform, noNpcRaycast } from './npcGeometry';

interface Props {
  config: StadiumAtmosphereConfig; shirt: string; players: readonly Player[]; selfId: string | null;
  phase: AtmospherePhase; low: boolean; quiet: boolean; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
}
const staffColors: Record<StaffRole, string> = { guide: '#3c9b9c', food: '#d0a24f', shop: '#ae3441', club: '#647fb1' };
function Staff({ spec, players, selfId, onInteract, quiet, labelLayer }: {
  spec: StaffSpec; players: readonly Player[]; selfId: string | null; quiet: boolean; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
}) {
  const geometry = useMemo(() => createFanGeometry(false, staffColors[spec.role]), [spec.role]);
  const root = useRef<Group>(null!);
  const self = players.find(player => player.id === selfId);
  const showLabel = self && Math.hypot(self.x - spec.x, self.z - spec.z) <= 6;
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ clock }) => {
    if (!quiet) root.current.rotation.y = spec.yaw + Math.sin(clock.elapsedTime * 0.45 + spec.x) * 0.055;
  });
  return <group ref={root} name={`npc-${spec.id}`} position={[spec.x, 0.08, spec.z]} rotation-y={spec.yaw}
    userData={{ npc: true, role: spec.role, label: spec.label, participant: false }}>
    <mesh geometry={geometry} onClick={event => {
      const self = players.find(player => player.id === selfId);
      if (!self || Math.hypot(self.x - spec.x, self.z - spec.z) > 4) return;
      event.stopPropagation(); onInteract?.(spec.role);
    }}><meshStandardMaterial vertexColors roughness={0.9}/></mesh>
    <mesh position={[0, 1.93, 0]} raycast={noNpcRaycast}>
      <octahedronGeometry args={[0.15, 0]}/><meshBasicMaterial color={staffColors[spec.role]}/>
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={0.01} raycast={noNpcRaycast}>
      <ringGeometry args={[0.48, 0.55, 24]}/><meshBasicMaterial color={staffColors[spec.role]} transparent opacity={0.6}/>
    </mesh>
    {showLabel && <Html portal={labelLayer} center position={[0, 2.3, 0]} zIndexRange={[2, 1]} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
      <span data-npc-role={spec.role} style={{ color: '#e9eadc', background: '#1c3436ed', border: '1px solid #729a92',
        borderRadius: 8, padding: '4px 7px', font: '600 10px/1.4 system-ui', boxShadow: '0 2px 5px #142c3266' }}>{spec.label}</span>
    </Html>}
  </group>;
}

export function walkerPoint(route: WalkerRoute, distance: number) {
  const lengths = route.points.map((point, i) => {
    const next = route.points[(i + 1) % route.points.length];
    return Math.hypot(next.x - point.x, next.z - point.z);
  });
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let remaining = ((distance % total) + total) % total;
  for (let i = 0; i < route.points.length; i++) {
    if (remaining > lengths[i]) { remaining -= lengths[i]; continue; }
    const from = route.points[i], to = route.points[(i + 1) % route.points.length];
    const fraction = remaining / Math.max(lengths[i], 0.001);
    return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction,
      yaw: Math.atan2(to.x - from.x, to.z - from.z) };
  }
  return { ...route.points[0], yaw: 0 };
}

export default function CityNpcs({ config, shirt, players, selfId, phase, low, quiet, onInteract, labelLayer }: Props) {
  const geometry = useMemo(() => createFanGeometry(false, shirt), [shirt]);
  const walkers = useRef<InstancedMesh>(null!);
  const transform = useMemo(instanceTransform, []);
  const routes = useMemo(() => config.routes.flatMap(route => Array.from({ length: route.count }, (_, i) => ({
    route, distance: atmosphereHash(`${route.id}-${i}`, config.seed) * 90, offset: i * 1.6,
  }))), [config]);
  const elapsed = useRef(0);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => {
    const mesh = walkers.current;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    routes.forEach((route, i) => {
      mesh.setColorAt(i, new Color().setHSL(0.01, i % 4 === 0 ? 0.10 : 0.26, 0.69 + i % 3 * 0.1));
      const p = walkerPoint(route.route, route.distance);
      mesh.setMatrixAt(i, transform(p.x, 0.08, p.z, p.yaw));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [routes, transform]);
  useFrame(({ clock }, delta) => {
    elapsed.current += Math.min(delta, 0.2);
    if (elapsed.current < (low ? 0.16 : 0.08)) return;
    const dt = elapsed.current; elapsed.current = 0;
    const count = low ? 4 : 12;
    const pace = phase === 'live' ? 0.65 : phase === 'post' ? 1.1 : 1;
    for (let i = 0; i < routes.length; i++) {
      const walker = routes[i];
      // Spread the low-quality sample across both sides of the square.
      const visible = !low || [0, 3, 6, 9].includes(i);
      const moving = !quiet && (phase === 'live' ? i % 3 === 0 : phase === 'halftime' ? i % 3 !== 1 : true);
      const socialPause = Math.floor(clock.elapsedTime / 6 + i) % 4 === 0;
      const next = walkerPoint(walker.route, walker.distance + dt * walker.route.speed * pace);
      const blocked = players.some(player => Math.hypot(player.x - next.x, player.z - next.z) < 1.1);
      if (moving && !blocked && !socialPause) walker.distance += dt * walker.route.speed * pace;
      const gathering = config.gatherings[i % config.gatherings.length];
      const point = moving ? walkerPoint(walker.route, walker.distance) : {
        x: gathering.x + (Math.floor(i / 4) - 1) * 0.7, z: gathering.z + (i % 2 ? 0.4 : -0.4), yaw: i % 2 ? Math.PI : 0,
      };
      const overlapsPlayer = players.some(player => Math.hypot(player.x - point.x, player.z - point.z) < 0.8);
      walkers.current.setMatrixAt(i, transform(point.x, 0.08 + (!moving || blocked || socialPause ? 0 : Math.sin(clock.elapsedTime * 5 + i) * 0.018),
        point.z, point.yaw, visible && !overlapsPlayer ? 1 : 0));
    }
    walkers.current.instanceMatrix.needsUpdate = true;
    walkers.current.userData.visibleCount = count;
    walkers.current.userData.activity = quiet ? 'quiet-groups' : phase === 'live' ? 'gathering' : phase === 'halftime' ? 'cafe-break' : phase === 'post' ? 'leaving' : 'arriving';
  });
  return <group name="city-npcs" userData={{ staffCount: 4, walkerCount: low ? 4 : 12, phase, virtual: true }}>
    {config.staff.map(spec => <Staff key={spec.id} spec={spec} players={players} selfId={selfId} quiet={quiet}
      onInteract={onInteract} labelLayer={labelLayer}/>)}
    <instancedMesh ref={walkers} args={[geometry, undefined, routes.length]} frustumCulled={false} raycast={noNpcRaycast}
      name="ambient-walkers" userData={{ participant: false }}>
      <meshStandardMaterial vertexColors roughness={0.95}/>
    </instancedMesh>
  </group>;
}
