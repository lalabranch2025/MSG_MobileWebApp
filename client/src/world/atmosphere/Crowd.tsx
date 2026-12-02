import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { ATMOSPHERE_BUDGETS, getStadiumAtmosphere, type AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { getCornerSeats } from '../stadiums/cornerStands';
import { createStaticCrowdGeometry, getDecorativeCrowdPoints } from '../stadiums/decorativeStands';
import { createAttachmentGeometry, FAR_ATTACHMENTS } from './crowdAttachments';
import { crowdDensity, crowdTeams, dressFan } from './crowdOutfits';
import { reactionDelay } from './crowdPoses';
import { addFadeAttribute, addPaletteAttributes, createFadeMaterial, stepFade } from './ditherFade';
import { readMatchReaction, type MatchReaction } from './matchReaction';
import { NearCrowdRig } from './nearCrowdRig';
import { blocksView, chooseDetailed, holdSeat, nearestPerson, populateCrowd, type CrowdSlot, type Placed } from './npcVisibility';
import { createFanGeometry, instanceTransform, noNpcRaycast } from './npcGeometry';
import { peoplePart, usePeopleFile } from './peopleModel';
import { createPlaybackReactionState } from './playbackReaction';

interface Props {
  stadium: StadiumDefinition; players: readonly Player[]; selfId: string | null;
  video: HTMLVideoElement | null; phase: AtmospherePhase; low: boolean; quiet: boolean;
  ritualAt?: number; serverNow?: () => number; applauseAt?: number;
}

const NEAR = 0, FAR = 1, NONE = 255;
/** Seated fan head height above the floor point of its seat. */
const HEAD_Y = 1.2;
/** Thigh height of the seated model; scaled fans are lifted so they still sit on the chair. */
const SEAT_PIVOT = 0.45;
/** The longest per-fan reaction delay, so distant fans keep updating until the last one has moved. */
const MAX_DELAY = 0.6;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/**
 * Nearby fans (up to 160) are jointed rigs with idle behaviours and their own goal
 * reactions; every other populated seat uses the baked distant model, which stands
 * up to cheer with a small per-fan delay.
 */
export default function Crowd({ stadium, players, selfId, video, phase, low, quiet, ritualAt, serverNow, applauseAt }: Props) {
  const seed = getStadiumAtmosphere(stadium.id)?.seed ?? 0;
  const celebration = stadium.id === 'old-trafford' ? 'flag' : 'scarf';
  // Every populated point keeps its fan for the whole visit; only detail changes with distance.
  const crowd = useMemo(() => {
    const seats: CrowdSlot[] = stadium.layout.seats.filter(seat => seat.terraceId).map(seat => ({
      id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? seat.y - 0.48, z: seat.z, yaw: seat.yaw,
    }));
    // Seating areas set how full each block is: the home end is packed, the away block is its own colour.
    const density = (point: CrowdSlot) => crowdDensity(point, stadium);
    const points = populateCrowd<CrowdSlot>([...seats, ...getCornerSeats(stadium), ...getDecorativeCrowdPoints(stadium)], seed, false, density);
    const lowIds = new Set(populateCrowd(points, seed, true, density).map(point => point.id));
    const all = points.map((_, index) => index);
    const teams = crowdTeams(stadium);
    const looks = points.map(point => dressFan(point, stadium, teams, seed));
    // Reactions ripple out from the home end (the `far` stand) towards the entrance.
    const field = stadium.layout.field;
    const distance = points.map(point => field ? (point.z - (field.farZ - 20)) / (field.length + 40) : 0.5);
    return { points, base: all, low: all.filter(index => lowIds.has(points[index].id)), looks,
      delay: points.map((point, index) => reactionDelay(point.id, distance[index])), distance,
      seatIndex: new Map(points.flatMap((point, index) => point.seatId ? [[point.seatId, index] as const] : [])) };
  }, [stadium, seed]);
  const nearCapacity = ATMOSPHERE_BUDGETS.base.near, farCapacity = Math.max(1, crowd.points.length);
  // Code models until the Blender people file arrives (or for good if it fails).
  const people = usePeopleFile();
  const geometry = useMemo(() => people
    ? [peoplePart(people, 'fan_far_rest'), peoplePart(people, celebration === 'flag' ? 'fan_far_cheer_flag' : 'fan_far_cheer_scarf')]
    : [createFanGeometry(true, '#b33241', false, true), createFanGeometry(true, '#b33241', true, true, celebration)], [celebration, people]);
  const fades = useMemo(() => geometry.map(item => addFadeAttribute(item, farCapacity)), [geometry, farCapacity]);
  const palettes = useMemo(() => geometry.map(item => addPaletteAttributes(item, farCapacity)), [geometry, farCapacity]);
  const material = useMemo(() => createFadeMaterial(true), []);
  const staticMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 }), []);
  const staticCrowd = useMemo(() => createStaticCrowdGeometry(stadium), [stadium]);
  const rig = useMemo(() => new NearCrowdRig(material, nearCapacity, people), [material, nearCapacity, people]);
  useEffect(() => () => geometry.forEach(item => item.dispose()), [geometry]);
  useEffect(() => () => { material.dispose(); staticMaterial.dispose(); }, [material, staticMaterial]);
  useEffect(() => () => staticCrowd.dispose(), [staticCrowd]);
  useEffect(() => () => rig.dispose(), [rig]);
  // Distant fans keep the hat block from phase 2; nearby fans wear their attachments as rig parts.
  const attachments = useMemo(() => FAR_ATTACHMENTS.map(key => {
    const capacity = Math.max(1, crowd.looks.filter(look => look.attachments.includes(key)).length);
    const item = createAttachmentGeometry(key);
    return { key, capacity, geometry: item, fade: addFadeAttribute(item, capacity), palette: addPaletteAttributes(item, capacity),
      list: [] as number[], slotOf: new Int32Array(crowd.points.length).fill(-1), mesh: null as InstancedMesh | null };
  }), [crowd]);
  const attachmentByKey = useMemo(() => new Map(attachments.map(item => [item.key, item])), [attachments]);
  useEffect(() => () => attachments.forEach(item => item.geometry.dispose()), [attachments]);

  const meshes = useRef<Array<InstancedMesh | null>>([]);
  const root = useRef<Group>(null!);
  // A stable object: an inline prop would replace userData on every re-render and drop the counts written below.
  const info = useMemo<Record<string, unknown>>(() => ({ virtual: true, reservesSeats: false }), []);
  info.phase = phase; info.quality = low ? 'low' : 'base';
  const transform = useMemo(instanceTransform, []);
  const playbackState = useRef(createPlaybackReactionState());
  const state = useMemo(() => {
    const count = crowd.points.length;
    return {
      fade: new Float32Array(count).fill(1), held: new Uint8Array(count), blocking: new Uint8Array(count),
      layer: new Uint8Array(count).fill(NONE), slot: new Int32Array(count).fill(-1),
      near: [] as number[], far: [] as number[], detailed: new Set<number>(), heldSet: new Set<number>(), blockingSet: new Set<number>(),
      changing: new Set<number>(), people: [] as Placed[], occupied: 0,
      selection: 1, animation: 1, layoutDirty: true, quality: '',
      moment: 'ambient' as MatchReaction, momentAt: -Infinity, momentEnd: -Infinity,
      head: new Vector3(), eye: new Vector3(), camera: new Vector3(),
    };
  }, [crowd]);
  useEffect(() => { playbackState.current = createPlaybackReactionState(); }, [video]);
  useEffect(() => {
    for (const mesh of [...meshes.current, ...attachments.map(item => item.mesh)]) if (mesh) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage); mesh.count = 0;
    }
    // New meshes start empty; force the next selection to fill them.
    state.quality = ''; state.selection = 1;
  }, [crowd, geometry, state, attachments, rig]);

  function writeFade(index: number) {
    const layer = state.layer[index];
    if (layer === NONE) return;
    if (layer === NEAR) { rig.writeFade(index, state.fade[index]); return; }
    fades[0].setX(state.slot[index], state.fade[index]);
    fades[1].setX(state.slot[index], state.fade[index]);
    for (const key of crowd.looks[index].attachments) {
      const item = attachmentByKey.get(key), slot = item?.slotOf[index] ?? -1;
      if (item && slot >= 0) item.fade.setX(slot, state.fade[index]);
    }
  }

  useFrame(({ clock, camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.2), budget = ATMOSPHERE_BUDGETS[low ? 'low' : 'base'], now = clock.elapsedTime;
    state.selection += delta; state.animation += delta;
    const self = players.find(player => player.id === selfId);
    if (state.selection >= 0.25) {
      state.selection = 0;
      state.people = players.map(player => ({ x: player.x, z: player.z, floor: stadium.layout.groundHeight?.(player.x, player.z) ?? 0 }));
      const occupied = new Set<number>();
      for (const player of players) {
        const index = player.seatId ? crowd.seatIndex.get(player.seatId) : undefined;
        if (index !== undefined) occupied.add(index);
      }
      state.occupied = occupied.size;
      // Only the taken seat empties. Its fan returns once nobody is near enough to see it reappear.
      for (const index of new Set([...occupied, ...state.heldSet])) {
        const held = holdSeat(!!state.held[index], occupied.has(index),
          occupied.has(index) ? 0 : nearestPerson(crowd.points[index], state.people));
        state.held[index] = held ? 1 : 0;
        if (held) state.heldSet.add(index); else state.heldSet.delete(index);
        state.changing.add(index);
      }
      const quality = low ? 'low' : 'base';
      const candidates = low ? crowd.low : crowd.base;
      const detailed = chooseDetailed(crowd.points, candidates, self ?? null, state.detailed, budget.near);
      const same = quality === state.quality && detailed.length === state.detailed.size && detailed.every(index => state.detailed.has(index));
      if (!same) {
        state.quality = quality;
        state.detailed = new Set(detailed);
        state.near = detailed;
        state.far = candidates.filter(index => !state.detailed.has(index));
        state.layer.fill(NONE); state.slot.fill(-1);
        state.near.forEach((index, slot) => { state.layer[index] = NEAR; state.slot[index] = slot; });
        state.far.forEach((index, slot) => { state.layer[index] = FAR; state.slot[index] = slot; });
        rig.setFans(state.near.map(index => ({ index, point: crowd.points[index], look: crowd.looks[index], distance: crowd.distance[index] })),
          state.fade, celebration);
        // Each distant fan's twelve colours follow it into its slot.
        for (const [a, b, c] of palettes) {
          state.far.forEach((index, slot) => {
            const colours = crowd.looks[index].palette;
            a.setXYZW(slot, colours[0], colours[1], colours[2], colours[3]);
            b.setXYZW(slot, colours[4], colours[5], colours[6], colours[7]);
            c.setXYZW(slot, colours[8], colours[9], colours[10], colours[11]);
          });
          a.needsUpdate = true; b.needsUpdate = true; c.needsUpdate = true;
        }
        for (const item of attachments) {
          item.slotOf.fill(-1);
          item.list = state.far.filter(index => crowd.looks[index].attachments.includes(item.key));
          const [a, b, c] = item.palette;
          item.list.forEach((index, slot) => {
            const colours = crowd.looks[index].palette;
            item.slotOf[index] = slot;
            a.setXYZW(slot, colours[0], colours[1], colours[2], colours[3]);
            b.setXYZW(slot, colours[4], colours[5], colours[6], colours[7]);
            c.setXYZW(slot, colours[8], colours[9], colours[10], colours[11]);
          });
          a.needsUpdate = true; b.needsUpdate = true; c.needsUpdate = true;
          if (item.mesh) item.mesh.count = item.list.length;
        }
        for (const index of state.far) writeFade(index);
        state.layoutDirty = true;
      }
      root.current.userData.nearCount = state.near.length; root.current.userData.farCount = state.far.length;
      root.current.userData.populated = candidates.length;
      root.current.userData.occupiedSeatsExcluded = state.occupied;
      root.current.userData.heldSeats = state.heldSet.size;
      root.current.userData.awayFans = candidates.reduce((sum, index) => sum + (crowd.looks[index].away ? 1 : 0), 0);
      root.current.userData.rigFans = rig.count;
    }

    // Heads between the third-person camera and one's own avatar fade on this screen only.
    if (self) {
      const seat = self.seatId ? stadium.layout.seatById.get(self.seatId) : undefined;
      const floor = stadium.layout.groundHeight?.(self.x, self.z) ?? 0;
      state.eye.set(self.x, (seat ? seat.y - 0.4 : floor + 0.13) + 1.46, self.z);
    }
    state.camera.copy(camera.position);
    for (const index of state.near) {
      const point = crowd.points[index];
      const blocking = !!self && blocksView(state.head.set(point.x, point.y + HEAD_Y, point.z), state.camera, state.eye, !!state.blocking[index]);
      if (blocking !== !!state.blocking[index]) {
        state.blocking[index] = blocking ? 1 : 0; state.changing.add(index);
        if (blocking) state.blockingSet.add(index); else state.blockingSet.delete(index);
      }
    }
    for (const index of state.blockingSet) if (state.layer[index] !== NEAR) {
      state.blocking[index] = 0; state.blockingSet.delete(index); state.changing.add(index);
    }
    let fadeDirty = false;
    for (const index of state.changing) {
      const target = state.held[index] || state.blocking[index] ? 0 : 1;
      state.fade[index] = stepFade(state.fade[index], target, delta);
      writeFade(index); fadeDirty = true;
      if (state.fade[index] === target) state.changing.delete(index);
    }
    if (fadeDirty) { for (const fade of fades) fade.needsUpdate = true; for (const item of attachments) item.fade.needsUpdate = true; }

    const reaction = readMatchReaction(playbackState.current, { stadium, video, phase, quiet, ritualAt, serverNow, now, applauseAt });
    if (reaction !== state.moment) {
      if (reaction !== 'ambient') state.momentAt = now; else state.momentEnd = now;
      state.moment = reaction;
    }
    root.current.userData.reaction = reaction === 'ritual' ? `entrance-${celebration}` : reaction === 'goal' ? 'playback-goal'
      : reaction === 'applause' ? 'bak-applause' : 'ambient';
    rig.update(delta, now, { moment: state.moment, startedAt: state.momentAt, quiet, celebration });

    // Distant fans: static at rest; during a celebration (and just after it) they stand up and sit down
    // one by one with their own delay. Away supporters never join the home celebration, but they do
    // applaud a halftime 박터트리기 winner with everyone else.
    const animating = state.moment !== 'ambient' || now - state.momentEnd < MAX_DELAY;
    const tick = state.animation >= (low ? 0.2 : 0.1);
    if (!state.layoutDirty && !(animating && tick)) return;
    if (tick) state.animation = 0;
    state.layoutDirty = false;
    const normal = meshes.current[0], excited = meshes.current[1];
    if (!normal || !excited) return;
    const list = state.far;
    normal.count = list.length; excited.count = animating ? list.length : 0;
    const raisedFor = now - state.momentAt, loweredFor = now - state.momentEnd;
    for (let slot = 0; slot < list.length; slot++) {
      const index = list[slot], point = crowd.points[index], look = crowd.looks[index], delay = crowd.delay[index];
      const cheering = (state.moment === 'applause' || !look.away) && (state.moment !== 'ambient' ? raisedFor > delay
        : loweredFor < delay && state.momentEnd - state.momentAt > delay);
      const sway = cheering && !quiet ? Math.sin(now * 5 + slot * 2.7) * 0.045 : 0;
      const matrix = transform(point.x, point.y + Math.max(0, sway) + SEAT_PIVOT * (1 - look.height), point.z, point.yaw,
        0.96 * look.width, (0.96 + sway) * look.height, 0.96 * look.width);
      (cheering ? excited : normal).setMatrixAt(slot, matrix);
      if (animating) (cheering ? normal : excited).setMatrixAt(slot, HIDDEN);
      // The hat block sits on the head, which does not move between the two baked poses.
      for (const key of look.attachments) {
        const item = attachmentByKey.get(key), attached = item?.slotOf[index] ?? -1;
        if (item?.mesh && attached >= 0) item.mesh.setMatrixAt(attached, matrix);
      }
    }
    normal.instanceMatrix.needsUpdate = true; excited.instanceMatrix.needsUpdate = true;
    for (const item of attachments) if (item.mesh) item.mesh.instanceMatrix.needsUpdate = true;
  });
  return <group ref={root} name="stadium-crowd" userData={info}>
    {/* Grounds without decorative tiers (Tottenham) have no distant silhouettes to draw. */}
    {staticCrowd.getAttribute('position').count > 0 &&
      <mesh geometry={staticCrowd} material={staticMaterial} raycast={noNpcRaycast} name="distant-crowd-silhouettes"/>}
    <primitive object={rig.group}/>
    {geometry.map((item, index) => <instancedMesh key={`${stadium.id}-${index}`} ref={mesh => { meshes.current[index] = mesh; }}
      args={[item, material, farCapacity]} name="far-crowd" frustumCulled={false} raycast={noNpcRaycast}/>)}
    {attachments.map(item => <instancedMesh key={`${stadium.id}-${item.key}`} ref={mesh => { item.mesh = mesh; }}
      args={[item.geometry, material, item.capacity]} name={`crowd-${item.key}`} frustumCulled={false} raycast={noNpcRaycast}/>)}
  </group>;
}
