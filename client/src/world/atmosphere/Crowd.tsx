import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { getMatch } from '../../../../shared/match';
import { ATMOSPHERE_BUDGETS, atmosphereHash, type AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { createStaticCrowdGeometry, getDecorativeCrowdPoints, type DecorativeCrowdPoint } from '../stadiums/decorativeStands';
import { createFanGeometry, instanceTransform, noNpcRaycast } from './npcGeometry';
import { createPlaybackReactionState, playbackCanReact } from './playbackReaction';

interface CrowdPoint extends DecorativeCrowdPoint { seatId?: string }
interface Props {
  stadium: StadiumDefinition; players: readonly Player[]; selfId: string | null;
  video: HTMLVideoElement | null; phase: AtmospherePhase; low: boolean; quiet: boolean;
  ritualAt?: number; serverNow?: () => number;
}

export default function Crowd({ stadium, players, selfId, video, phase, low, quiet, ritualAt, serverNow }: Props) {
  const seated = useMemo(() => createFanGeometry(true), []);
  const celebration = stadium.id === 'old-trafford' ? 'flag' : 'scarf';
  const cheering = useMemo(() => createFanGeometry(true, '#b33241', true, false, celebration), [celebration]);
  const distant = useMemo(() => createFanGeometry(true, '#b33241', false, true), []);
  const distantCheering = useMemo(() => createFanGeometry(true, '#b33241', true, true, celebration), [celebration]);
  const staticCrowd = useMemo(() => createStaticCrowdGeometry(stadium), [stadium]);
  const points = useMemo(() => {
    const seats: CrowdPoint[] = stadium.layout.seats.filter(seat => seat.terraceId).map(seat => ({
      id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? seat.y - 0.48, z: seat.z, yaw: seat.yaw,
    }));
    const all: CrowdPoint[] = [...seats, ...getDecorativeCrowdPoints(stadium)];
    return { seats, far: all.sort((a, b) => atmosphereHash(a.id, 32) - atmosphereHash(b.id, 32)) };
  }, [stadium]);
  const meshes = useRef<Array<InstancedMesh | null>>([]);
  const root = useRef<Group>(null!);
  const transform = useMemo(instanceTransform, []);
  const selection = useRef<{ near: CrowdPoint[]; far: CrowdPoint[] }>({ near: [], far: [] });
  const timing = useRef({ selection: 1, animation: 1, raised: false });
  const playbackState = useRef(createPlaybackReactionState());
  const budget = ATMOSPHERE_BUDGETS[low ? 'low' : 'base'];
  useEffect(() => () => { seated.dispose(); distant.dispose(); }, [seated, distant]);
  useEffect(() => () => { cheering.dispose(); distantCheering.dispose(); }, [cheering, distantCheering]);
  useEffect(() => () => staticCrowd.dispose(), [staticCrowd]);
  useEffect(() => { playbackState.current = createPlaybackReactionState(); }, [video]);
  useEffect(() => {
    for (const mesh of meshes.current) if (mesh) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.count = 0;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i,
        new Color().setRGB(0.76 + i % 4 * 0.08, 0.76 + i % 3 * 0.09, 0.76 + i % 3 * 0.08));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    timing.current.selection = 1;
  }, [stadium]);
  useFrame(({ clock }, delta) => {
    const timer = timing.current;
    timer.selection += Math.min(delta, 0.2); timer.animation += Math.min(delta, 0.2);
    if (timer.selection >= 0.25) {
      timer.selection = 0;
      const self = players.find(player => player.id === selfId);
      const occupied = new Set(players.flatMap(player => player.seatId ? [player.seatId] : []));
      const people = players.map(player => ({ ...player, floor: stadium.layout.groundHeight?.(player.x, player.z) ?? 0 }));
      // These are visual masks, never reservations. All actual seats remain selectable.
      const clear = (point: CrowdPoint) => !point.seatId || (!occupied.has(point.seatId)
        && !people.some(player => Math.abs(player.floor - point.y) < 2
          && Math.hypot(player.x - point.x, player.z - point.z) < (player.id === selfId ? 2.8 : 1.65)));
      const near = self ? points.seats.filter(point => Math.hypot(point.x - self.x, point.z - self.z) < 15 && clear(point))
        .sort((a, b) => Math.hypot(a.x - self.x, a.z - self.z) - Math.hypot(b.x - self.x, b.z - self.z)).slice(0, budget.near) : [];
      const nearIds = new Set(near.map(point => point.id));
      const far: CrowdPoint[] = [];
      for (const point of points.far) {
        if (far.length >= budget.far) break;
        if (!nearIds.has(point.id) && clear(point)
          && (!self || !point.seatId || Math.hypot(point.x - self.x, point.z - self.z) >= 15)) far.push(point);
      }
      selection.current = { near, far };
      root.current.userData.nearCount = near.length; root.current.userData.farCount = far.length;
      root.current.userData.occupiedSeatsExcluded = occupied.size;
    }
    const match = getMatch(stadium.matchId);
    const playback = video?.currentTime ?? -100;
    const sinceGoal = playback % match.duration - match.goalAt;
    const ready = video ? playbackCanReact(playbackState.current, { time: playback, readyState: video.readyState,
      paused: video.paused, seeking: video.seeking }, clock.elapsedTime) : false;
    const goal = !quiet && phase === 'live' && match.demo && match.id === stadium.matchId && ready
      && sinceGoal >= 0 && sinceGoal < 4;
    const ritualElapsed = ritualAt !== undefined && serverNow ? serverNow() - ritualAt : Infinity;
    const ritual = !quiet && ritualElapsed >= 0 && ritualElapsed < 6000;
    const raised = !!goal || ritual;
    if (timer.animation < (low ? 0.2 : 0.1) && raised === timer.raised) return;
    timer.animation = 0; timer.raised = raised;
    root.current.userData.reaction = ritual ? `entrance-${celebration}` : goal ? 'playback-goal' : 'ambient';
    for (let layer = 0; layer < 2; layer++) {
      const group = layer === 0 ? selection.current.near : selection.current.far;
      const normal = meshes.current[layer * 2], excited = meshes.current[layer * 2 + 1];
      if (!normal || !excited) continue;
      normal.count = raised ? 0 : group.length; excited.count = raised ? group.length : 0;
      const mesh = raised ? excited : normal;
      for (let i = 0; i < group.length; i++) {
        const point = group[i];
        const amount = raised ? 0.045 : phase === 'live' ? 0.008 : 0.013;
        const sway = !quiet && (!low || layer === 0) ? Math.sin(clock.elapsedTime * (raised ? 5 : 1.4) + i * 2.7) * amount : 0;
        mesh.setMatrixAt(i, transform(point.x, point.y + Math.max(0, sway), point.z, point.yaw, 0.96, 0.96 + sway));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return <group ref={root} name="stadium-crowd" userData={{ virtual: true, reservesSeats: false, phase, quality: low ? 'low' : 'base' }}>
    <mesh geometry={staticCrowd} raycast={noNpcRaycast} name="distant-crowd-silhouettes">
      <meshStandardMaterial vertexColors side={DoubleSide} roughness={1}/>
    </mesh>
    {[0, 1, 2, 3].map(index => <instancedMesh key={index} ref={mesh => { meshes.current[index] = mesh; }}
      args={[index < 2 ? index % 2 ? cheering : seated : index % 2 ? distantCheering : distant,
        undefined, index < 2 ? ATMOSPHERE_BUDGETS.base.near : ATMOSPHERE_BUDGETS.base.far]}
      name={index < 2 ? 'near-crowd' : 'far-crowd'} frustumCulled={false} raycast={noNpcRaycast}>
      <meshStandardMaterial vertexColors roughness={0.95}/>
    </instancedMesh>)}
  </group>;
}
