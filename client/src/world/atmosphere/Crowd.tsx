import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { ATMOSPHERE_BUDGETS, getStadiumAtmosphere, type AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { createStaticCrowdGeometry, getDecorativeCrowdPoints } from '../stadiums/decorativeStands';
import { createAttachmentGeometry, FAR_ATTACHMENTS, NEAR_ATTACHMENTS } from './crowdAttachments';
import { crowdDensity, crowdTeams, dressFan } from './crowdOutfits';
import { addFadeAttribute, addPaletteAttributes, createFadeMaterial, stepFade } from './ditherFade';
import { readMatchReaction } from './matchReaction';
import { blocksView, chooseDetailed, holdSeat, nearestPerson, populateCrowd, type CrowdSlot, type Placed } from './npcVisibility';
import { createFanGeometry, instanceTransform, noNpcRaycast } from './npcGeometry';
import { createPlaybackReactionState } from './playbackReaction';

interface Props {
  stadium: StadiumDefinition; players: readonly Player[]; selfId: string | null;
  video: HTMLVideoElement | null; phase: AtmospherePhase; low: boolean; quiet: boolean;
  ritualAt?: number; serverNow?: () => number;
}

const NEAR = 0, FAR = 1, NONE = 255;
/** Seated fan head height above the floor point of its seat. */
const HEAD_Y = 1.2;
/** Thigh height of the seated model; scaled fans are lifted so they still sit on the chair. */
const SEAT_PIVOT = 0.45;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

export default function Crowd({ stadium, players, selfId, video, phase, low, quiet, ritualAt, serverNow }: Props) {
  const seed = getStadiumAtmosphere(stadium.id)?.seed ?? 0;
  const celebration = stadium.id === 'old-trafford' ? 'flag' : 'scarf';
  // Every populated point keeps its fan for the whole visit; only detail changes with distance.
  const crowd = useMemo(() => {
    const seats: CrowdSlot[] = stadium.layout.seats.filter(seat => seat.terraceId).map(seat => ({
      id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? seat.y - 0.48, z: seat.z, yaw: seat.yaw,
    }));
    // Seating areas set how full each block is: the home end is packed, the away block is its own colour.
    const density = (point: CrowdSlot) => crowdDensity(point, stadium);
    const points = populateCrowd<CrowdSlot>([...seats, ...getDecorativeCrowdPoints(stadium)], seed, false, density);
    const lowIds = new Set(populateCrowd(points, seed, true, density).map(point => point.id));
    const all = points.map((_, index) => index);
    const teams = crowdTeams(stadium);
    const looks = points.map(point => dressFan(point, stadium, teams, seed));
    return { points, base: all, low: all.filter(index => lowIds.has(points[index].id)), looks,
      seatIndex: new Map(points.flatMap((point, index) => point.seatId ? [[point.seatId, index] as const] : [])) };
  }, [stadium, seed]);
  const nearCapacity = ATMOSPHERE_BUDGETS.base.near, farCapacity = Math.max(1, crowd.points.length);
  const geometry = useMemo(() => {
    const seated = createFanGeometry(true), cheering = createFanGeometry(true, '#b33241', true, false, celebration);
    const distant = createFanGeometry(true, '#b33241', false, true), distantCheering = createFanGeometry(true, '#b33241', true, true, celebration);
    return [seated, cheering, distant, distantCheering];
  }, [celebration]);
  const fades = useMemo(() => geometry.map((item, index) => addFadeAttribute(item, index < 2 ? nearCapacity : farCapacity)),
    [geometry, nearCapacity, farCapacity]);
  const palettes = useMemo(() => geometry.map((item, index) => addPaletteAttributes(item, index < 2 ? nearCapacity : farCapacity)),
    [geometry, nearCapacity, farCapacity]);
  const material = useMemo(() => createFadeMaterial(true), []);
  const staticMaterial = useMemo(() => new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 1 }), []);
  const staticCrowd = useMemo(() => createStaticCrowdGeometry(stadium), [stadium]);
  useEffect(() => () => geometry.forEach(item => item.dispose()), [geometry]);
  useEffect(() => () => { material.dispose(); staticMaterial.dispose(); }, [material, staticMaterial]);
  useEffect(() => () => staticCrowd.dispose(), [staticCrowd]);
  // Phase 2 silhouettes: one InstancedMesh per attachment, drawn with the wearer's matrix, palette and fade.
  const attachments = useMemo(() => [...NEAR_ATTACHMENTS, ...FAR_ATTACHMENTS].map(key => {
    const near = NEAR_ATTACHMENTS.includes(key);
    const capacity = near ? nearCapacity : Math.max(1, crowd.looks.filter(look => look.attachments.includes(key)).length);
    const geometry = createAttachmentGeometry(key);
    return { key, near, capacity, geometry, fade: addFadeAttribute(geometry, capacity), palette: addPaletteAttributes(geometry, capacity),
      list: [] as number[], slotOf: new Int32Array(crowd.points.length).fill(-1), mesh: null as InstancedMesh | null };
  }), [crowd, nearCapacity]);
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
      awayIn: [false, false],
      changing: new Set<number>(), people: [] as Placed[], occupied: 0,
      selection: 1, animation: 1, raised: false, layoutDirty: true, quality: '',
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
  }, [crowd, geometry, state, attachments]);

  function writeFade(index: number) {
    const layer = state.layer[index];
    if (layer === NONE) return;
    fades[layer * 2].setX(state.slot[index], state.fade[index]);
    fades[layer * 2 + 1].setX(state.slot[index], state.fade[index]);
    for (const key of crowd.looks[index].attachments) {
      const item = attachmentByKey.get(key)!, slot = item.slotOf[index];
      if (slot >= 0) item.fade.setX(slot, state.fade[index]);
    }
  }

  useFrame(({ clock, camera }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.2), budget = ATMOSPHERE_BUDGETS[low ? 'low' : 'base'];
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
        // Each fan's eight colours follow it into whichever layer and slot it now uses.
        for (const [layer, list] of [state.near, state.far].entries()) {
          state.awayIn[layer] = list.some(index => crowd.looks[index].away);
          for (let pair = 0; pair < 2; pair++) {
            const [a, b] = palettes[layer * 2 + pair];
            for (let slot = 0; slot < list.length; slot++) {
              const colours = crowd.looks[list[slot]].palette;
              a.setXYZW(slot, colours[0], colours[1], colours[2], colours[3]);
              b.setXYZW(slot, colours[4], colours[5], colours[6], colours[7]);
            }
            a.needsUpdate = true; b.needsUpdate = true;
          }
        }
        // Attachments follow their wearer into the near or far layer.
        for (const item of attachments) {
          item.slotOf.fill(-1);
          item.list = (item.near ? state.near : state.far).filter(index => crowd.looks[index].attachments.includes(item.key));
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
        for (const index of [...state.near, ...state.far]) writeFade(index);
        state.layoutDirty = true;
      }
      root.current.userData.nearCount = state.near.length; root.current.userData.farCount = state.far.length;
      root.current.userData.populated = candidates.length;
      root.current.userData.occupiedSeatsExcluded = state.occupied;
      root.current.userData.heldSeats = state.heldSet.size;
      root.current.userData.awayFans = candidates.reduce((sum, index) => sum + (crowd.looks[index].away ? 1 : 0), 0);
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

    const reaction = readMatchReaction(playbackState.current, { stadium, video, phase, quiet, ritualAt, serverNow, now: clock.elapsedTime });
    const raised = reaction !== 'ambient';
    const tick = state.animation >= (low ? 0.2 : 0.1);
    if (!tick && raised === state.raised && !state.layoutDirty) return;
    if (tick) state.animation = 0;
    // Distant fans are static at rest; they move only while the stand celebrates.
    const farChanged = state.layoutDirty || raised !== state.raised || (raised && tick);
    state.raised = raised; state.layoutDirty = false;
    root.current.userData.reaction = reaction === 'ritual' ? `entrance-${celebration}` : reaction === 'goal' ? 'playback-goal' : 'ambient';
    for (let layer = 0; layer < 2; layer++) {
      if (layer === FAR && !farChanged) continue;
      const list = layer === NEAR ? state.near : state.far;
      const normal = meshes.current[layer * 2], excited = meshes.current[layer * 2 + 1];
      if (!normal || !excited) continue;
      // Away supporters do not join the home goal or the home entrance ritual. When a layer
      // holds both, each fan is drawn in one of the two meshes and hidden in the other.
      const split = raised && state.awayIn[layer];
      normal.count = raised && !split ? 0 : list.length; excited.count = raised ? list.length : 0;
      for (let slot = 0; slot < list.length; slot++) {
        const point = crowd.points[list[slot]], look = crowd.looks[list[slot]];
        const cheering = raised && !look.away;
        const amount = cheering ? 0.045 : phase === 'live' ? 0.008 : 0.013;
        const sway = !quiet && (layer === NEAR || cheering) ? Math.sin(clock.elapsedTime * (cheering ? 5 : 1.4) + slot * 2.7) * amount : 0;
        const matrix = transform(point.x, point.y + Math.max(0, sway) + SEAT_PIVOT * (1 - look.height), point.z, point.yaw,
          0.96 * look.width, (0.96 + sway) * look.height, 0.96 * look.width);
        (cheering ? excited : normal).setMatrixAt(slot, matrix);
        if (split) (cheering ? normal : excited).setMatrixAt(slot, HIDDEN);
        // Body and head sit in the same place in both poses, so attachments use the same matrix.
        for (const key of look.attachments) {
          const item = attachmentByKey.get(key)!, attached = item.slotOf[list[slot]];
          if (attached >= 0 && item.mesh) item.mesh.setMatrixAt(attached, matrix);
        }
      }
      normal.instanceMatrix.needsUpdate = true; excited.instanceMatrix.needsUpdate = true;
      for (const item of attachments) if (item.near === (layer === NEAR) && item.mesh) item.mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return <group ref={root} name="stadium-crowd" userData={info}>
    {/* Grounds without decorative tiers (Tottenham) have no distant silhouettes to draw. */}
    {staticCrowd.getAttribute('position').count > 0 &&
      <mesh geometry={staticCrowd} material={staticMaterial} raycast={noNpcRaycast} name="distant-crowd-silhouettes"/>}
    {geometry.map((item, index) => <instancedMesh key={`${stadium.id}-${index}`} ref={mesh => { meshes.current[index] = mesh; }}
      args={[item, material, index < 2 ? nearCapacity : farCapacity]}
      name={index < 2 ? 'near-crowd' : 'far-crowd'} frustumCulled={false} raycast={noNpcRaycast}/>)}
    {attachments.map(item => <instancedMesh key={`${stadium.id}-${item.key}`} ref={mesh => { item.mesh = mesh; }}
      args={[item.geometry, material, item.capacity]} name={`crowd-${item.key}`} frustumCulled={false} raycast={noNpcRaycast}/>)}
  </group>;
}

