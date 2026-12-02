import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei/web/Html.js';
import { Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { atmosphereHash, type AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { CREW_ROLES, createStadiumCrew, vendorPoint, type CrewRole } from '../../../../shared/stadiumCrew';
import { CREW_RIG, ROLE_PROP, createCrewArm, createCrewProp, createCrewShin, createCrewThigh, createCrewTorso, type CrewProp } from './crewGeometry';
import { crewPose } from './crewPose';
import { CREW_SPEECH, createCrewSpeechState, isSpeakingRole, stepCrewSpeech, turnToward, type SpeechCandidate } from './crewSpeech';
import '../../player/chatBubble.css';
import { addFadeAttribute, createFadeMaterial, stepFade } from './ditherFade';
import { readMatchReaction } from './matchReaction';
import { blocksView, holdCrew, nearestPerson, type Placed } from './npcVisibility';
import { noNpcRaycast } from './npcGeometry';
import { usePeopleFile } from './peopleModel';
import { createPlaybackReactionState } from './playbackReaction';

interface Props {
  stadium: StadiumDefinition; players: readonly Player[]; selfId: string | null; video: HTMLVideoElement | null;
  phase: AtmospherePhase; low: boolean; quiet: boolean; ritualAt?: number; serverNow?: () => number; applauseAt?: number;
  labelLayer?: RefObject<HTMLDivElement>;
}

interface Member {
  id: string; role: CrewRole; low: boolean; seed: number; scale: number;
  /** Slot of this member inside its role's torso/arm/prop meshes. */
  slot: number;
  x: number; z: number; yaw: number; postYaw: number;
  vendor?: { index: number; depth: number; direction: 1 | -1; pauseUntil: number; walked: number; serving: number };
  fade: number; held: boolean; blocking: boolean;
  /** Body yaw on screen; turns smoothly toward the viewer while speaking and back afterwards. */
  facing?: number;
}

const PROPS: readonly CrewProp[] = ['camera', 'tripod', 'ball', 'tray'];
const VENDOR_SPEED = { live: 0.5, other: 0.72 } as const;

export default function StadiumCrew({ stadium, players, selfId, video, phase, low, quiet, ritualAt, serverNow, labelLayer, applauseAt }: Props) {
  const layout = stadium.layout;
  const plan = useMemo(() => createStadiumCrew(layout), [layout]);
  const members = useMemo(() => {
    const slots = new Map<CrewRole, number>();
    const next = (role: CrewRole) => { const slot = slots.get(role) ?? 0; slots.set(role, slot + 1); return slot; };
    const list: Member[] = plan.stations.map(station => ({ ...station, seed: atmosphereHash(station.id, 4410),
      scale: station.role === 'ballkid' ? 0.84 : 1, slot: next(station.role), fade: 1, held: false, blocking: false }));
    plan.vendors.forEach((route, index) => {
      const seed = atmosphereHash(route.id, 4410), depth = route.from + seed * (route.to - route.from);
      list.push({ id: route.id, role: 'vendor', low: route.low, seed, scale: 1, slot: next('vendor'), x: 0, z: 0, yaw: 0, postYaw: 0,
        vendor: { index, depth, direction: seed < 0.5 ? 1 : -1, pauseUntil: 0, walked: 0, serving: 1 },
        fade: 1, held: false, blocking: false });
    });
    return list;
  }, [plan]);
  const counts = useMemo(() => Object.fromEntries(CREW_ROLES.map(role =>
    [role, members.filter(member => member.role === role).length])) as Record<CrewRole, number>, [members]);

  const material = useMemo(() => createFadeMaterial(), []);
  // Code models until the Blender people file arrives (or for good if it fails).
  const people = usePeopleFile();
  const geometry = useMemo(() => ({
    torso: Object.fromEntries(CREW_ROLES.map(role => [role, createCrewTorso(role, people)])) as Record<CrewRole, ReturnType<typeof createCrewTorso>>,
    arm: Object.fromEntries(CREW_ROLES.map(role => [role, createCrewArm(role, people)])) as Record<CrewRole, ReturnType<typeof createCrewArm>>,
    thigh: createCrewThigh(people), shin: createCrewShin(people),
    prop: Object.fromEntries(PROPS.map(prop => [prop, createCrewProp(prop, people)])) as Record<CrewProp, ReturnType<typeof createCrewProp>>,
  }), [people]);
  // Each mesh owns its geometry, so each also owns its per-instance fade values.
  const fades = useMemo(() => ({
    torso: Object.fromEntries(CREW_ROLES.map(role => [role, addFadeAttribute(geometry.torso[role], counts[role])])) as Record<CrewRole, InstancedBufferAttribute>,
    arm: Object.fromEntries(CREW_ROLES.map(role => [role, addFadeAttribute(geometry.arm[role], counts[role] * 2)])) as Record<CrewRole, InstancedBufferAttribute>,
    thigh: addFadeAttribute(geometry.thigh, members.length * 2), shin: addFadeAttribute(geometry.shin, members.length * 2),
    prop: Object.fromEntries(PROPS.map(prop => [prop, addFadeAttribute(geometry.prop[prop],
      members.filter(member => ROLE_PROP[member.role] === prop).length)])) as Record<CrewProp, InstancedBufferAttribute>,
  }), [geometry, counts, members]);
  useEffect(() => () => {
    material.dispose();
    for (const role of CREW_ROLES) { geometry.torso[role].dispose(); geometry.arm[role].dispose(); }
    for (const prop of PROPS) geometry.prop[prop].dispose();
    geometry.thigh.dispose(); geometry.shin.dispose();
  }, [material, geometry]);

  const torsoMeshes = useRef<Partial<Record<CrewRole, InstancedMesh | null>>>({});
  const armMeshes = useRef<Partial<Record<CrewRole, InstancedMesh | null>>>({});
  const propMeshes = useRef<Partial<Record<CrewProp, InstancedMesh | null>>>({});
  const thighMesh = useRef<InstancedMesh>(null!), shinMesh = useRef<InstancedMesh>(null!);
  const root = useRef<Group>(null!);
  // Stable userData so per-frame values survive re-renders caused by player updates.
  const info = useMemo<Record<string, unknown>>(() => ({ virtual: true, participant: false, reservesSeats: false }), []);
  info.crewCount = members.filter(member => !low || member.low).length; info.roles = counts;
  const reactionState = useRef(createPlaybackReactionState());
  // One greeting bubble at a time from a nearby steward or vendor (this screen only).
  const speech = useMemo(createCrewSpeechState, []);
  const [bubble, setBubble] = useState<{ text: string; role: CrewRole; id: string } | null>(null);
  const bubbleAnchor = useRef<Group>(null);
  const scratch = useMemo(() => ({
    root: new Matrix4(), pelvis: new Matrix4(), torso: new Matrix4(), joint: new Matrix4(), limb: new Matrix4(),
    child: new Matrix4(), rotation: new Matrix4(), quaternion: new Quaternion(), position: new Vector3(), scale: new Vector3(),
    up: new Vector3(0, 1, 0), people: [] as Placed[], peopleAt: -1,
    head: new Vector3(), eye: new Vector3(), camera: new Vector3(),
  }), []);

  useEffect(() => {
    const all = [...Object.values(torsoMeshes.current), ...Object.values(armMeshes.current), ...Object.values(propMeshes.current),
      thighMesh.current, shinMesh.current];
    for (const mesh of all) if (mesh) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      for (let i = 0; i < mesh.count; i++) {
        const shade = 0.9 + atmosphereHash(`${mesh.name}-${i}`, 7) * 0.12;
        mesh.setColorAt(i, new Color(shade, shade, shade));
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    // Swapping to the Blender parts makes new meshes; upload their fades on the next frame.
    tick.current.fadesDirty = true;
  }, [members, geometry]);
  useEffect(() => { reactionState.current = createPlaybackReactionState(); }, [video]);

  const tick = useRef({ elapsed: 1, fadesDirty: true });
  useFrame(({ clock, camera }, rawDelta) => {
    // Crew motion is slow; 60 updates a second look the same on a 120 Hz screen with half the buffer uploads.
    tick.current.elapsed += Math.min(rawDelta, 0.2);
    if (tick.current.elapsed < 1 / 60) return;
    const delta = Math.min(tick.current.elapsed, 0.2), time = clock.elapsedTime, s = scratch;
    tick.current.elapsed = 0;
    const reaction = readMatchReaction(reactionState.current, { stadium, video, phase, quiet, ritualAt, serverNow, now: time, applauseAt });
    // Positions only change at the server's 10 Hz cadence; recompute floors at most that often.
    if (time - s.peopleAt > 0.1) {
      s.peopleAt = time;
      s.people = players.map(player => ({ x: player.x, z: player.z, floor: layout.groundHeight?.(player.x, player.z) ?? 0 }));
    }
    const self = players.find(player => player.id === selfId);
    const selfSeat = self?.seatId ? layout.seatById.get(self.seatId) : undefined;
    const eye = self ? s.eye.set(self.x, (selfSeat ? selfSeat.y - 0.4 : (layout.groundHeight?.(self.x, self.z) ?? 0) + 0.13) + 1.46, self.z) : null;
    s.camera.copy(camera.position);
    const terraces = layout.terraces ?? [];
    let visible = 0;
    const candidates: SpeechCandidate[] = [];
    for (const [index, member] of members.entries()) {
      const active = !low || member.low;
      let x = member.x, z = member.z, yaw = phase === 'post' ? member.postYaw : member.yaw;
      let walking = false;
      const vendor = member.vendor;
      if (vendor) {
        const route = plan.vendors[vendor.index];
        // A vendor stops on the stairs while greeting someone.
        if (time >= vendor.pauseUntil && !quiet && active && index !== speech.speaker) {
          const speed = phase === 'live' ? VENDOR_SPEED.live : VENDOR_SPEED.other;
          const nextDepth = Math.min(route.to, Math.max(route.from, vendor.depth + vendor.direction * speed * delta));
          const ahead = vendorPoint(route, terraces, nextDepth + vendor.direction * 0.6);
          // Wait politely instead of walking through someone on the stairs.
          const blocked = s.people.some(person => Math.hypot(person.x - ahead.x, person.z - ahead.z) < 0.9);
          if (!blocked) {
            const stop = route.stops.find(depth => (depth - vendor.depth) * vendor.direction > 0
              && (depth - nextDepth) * vendor.direction <= 0);
            vendor.walked += Math.abs(nextDepth - vendor.depth);
            vendor.depth = nextDepth; walking = true;
            if (stop !== undefined) {
              vendor.pauseUntil = time + (phase === 'live' ? 5 : 2.6) + member.seed;
              vendor.serving = Math.round(vendor.depth * 10) % 2 ? 1 : -1;
            }
            if (vendor.depth >= route.to || vendor.depth <= route.from) {
              vendor.direction = vendor.direction > 0 ? -1 : 1; vendor.pauseUntil = time + 1.2;
            }
          }
        }
        const point = vendorPoint(route, terraces, vendor.depth);
        x = point.x; z = point.z; yaw = vendor.direction > 0 ? point.upYaw : point.downYaw;
      }
      // The speaker turns to face the viewer, then back to its post.
      const speaking = index === speech.speaker && self;
      const wanted = speaking ? Math.atan2(self.x - x, self.z - z) : yaw;
      member.facing = member.facing === undefined ? wanted : turnToward(member.facing, wanted, CREW_SPEECH.turnSpeed * delta);
      yaw = member.facing;
      const ground = layout.groundHeight?.(x, z) ?? 0;
      const pose = crewPose({ role: member.role, phase, reaction, quiet, time, seed: member.seed,
        walked: vendor?.walked, walking, serving: vendor?.serving });
      // Real users always win: crew fade away when walked into, then wait until people move on.
      member.held = holdCrew(member.held, nearestPerson({ x, z, y: ground }, s.people, 1.5));
      s.head.set(x, ground + (CREW_RIG.hipY - pose.drop + 0.68) * member.scale, z);
      member.blocking = blocksView(s.head, s.camera, eye, member.blocking);
      const fade = stepFade(member.fade, active && !member.held && !member.blocking ? 1 : 0, delta);
      if (fade !== member.fade) { member.fade = fade; tick.current.fadesDirty = true; }
      if (member.fade > 0) visible++;
      if (self && active && isSpeakingRole(member.role)) {
        candidates.push({ index, role: member.role, distance: Math.hypot(self.x - x, self.z - z), fade: member.fade });
        // Above the hat, like a player's speech bubble.
        if (index === speech.speaker) bubbleAnchor.current?.position.set(x, ground + (CREW_RIG.hipY - pose.drop + 1.15) * member.scale, z);
      }

      // Root → pelvis → torso/arms, pelvis → thighs → shins. Every part is one instance.
      s.quaternion.setFromAxisAngle(s.up, yaw);
      s.root.compose(s.position.set(x, ground + pose.lift, z), s.quaternion, s.scale.setScalar(active ? member.scale : 0));
      s.pelvis.multiplyMatrices(s.root, s.joint.makeTranslation(0, CREW_RIG.hipY - pose.drop, 0));
      s.torso.multiplyMatrices(s.pelvis, s.rotation.makeRotationY(pose.twist)).multiply(s.joint.makeRotationX(pose.lean));
      const torsoMesh = torsoMeshes.current[member.role]!, armMesh = armMeshes.current[member.role]!;
      torsoMesh.setMatrixAt(member.slot, s.torso);
      fades.torso[member.role].setX(member.slot, member.fade);
      for (let side = 0; side < 2; side++) {
        const sign = side ? 1 : -1;
        s.limb.multiplyMatrices(s.torso, s.joint.makeTranslation(sign * CREW_RIG.shoulderX, CREW_RIG.shoulderY, 0))
          .multiply(s.rotation.makeRotationX(-pose.armPitch[side])).multiply(s.joint.makeRotationZ(sign * pose.armRoll[side]));
        armMesh.setMatrixAt(member.slot * 2 + side, s.limb);
        fades.arm[member.role].setX(member.slot * 2 + side, member.fade);
        s.limb.multiplyMatrices(s.pelvis, s.joint.makeTranslation(sign * CREW_RIG.hipX, 0, 0))
          .multiply(s.rotation.makeRotationX(-pose.thighPitch[side]));
        thighMesh.current.setMatrixAt(index * 2 + side, s.limb);
        s.child.multiplyMatrices(s.limb, s.joint.makeTranslation(0, -CREW_RIG.thigh, 0)).multiply(s.rotation.makeRotationX(pose.knee[side]));
        shinMesh.current.setMatrixAt(index * 2 + side, s.child);
        fades.thigh.setX(index * 2 + side, member.fade); fades.shin.setX(index * 2 + side, member.fade);
      }
      const prop = ROLE_PROP[member.role];
      if (prop) {
        const mesh = propMeshes.current[prop]!;
        if (prop === 'tripod') s.limb.multiplyMatrices(s.root, s.joint.makeTranslation(0, 0, CREW_RIG.tripodZ)).multiply(s.rotation.makeRotationY(pose.pan));
        else s.limb.copy(s.torso);
        mesh.setMatrixAt(member.slot, s.limb);
        fades.prop[prop].setX(member.slot, member.fade);
      }
    }
    const all = [...Object.values(torsoMeshes.current), ...Object.values(armMeshes.current), ...Object.values(propMeshes.current),
      thighMesh.current, shinMesh.current];
    for (const mesh of all) if (mesh) {
      mesh.instanceMatrix.needsUpdate = true;
      if (tick.current.fadesDirty) mesh.geometry.getAttribute('instanceFade').needsUpdate = true;
    }
    tick.current.fadesDirty = false;
    if (stepCrewSpeech(speech, candidates, time, { quiet, phase, idOf: index => members[index].id })) {
      const speaker = members[speech.speaker];
      setBubble(speaker ? { text: speech.text, role: speaker.role, id: speaker.id } : null);
    }
    root.current.userData.visibleCount = visible;
    root.current.userData.reaction = reaction;
  });

  const instanced = (key: string, name: string, args: ConstructorParameters<typeof InstancedMesh>[0], count: number,
    ref: (mesh: InstancedMesh | null) => void) => count > 0 && <instancedMesh key={key} ref={ref} name={name}
      args={[args, material, count]} frustumCulled={false} raycast={noNpcRaycast}/>;
  return <group ref={root} name="stadium-crew" userData={info}>
    {CREW_ROLES.map(role => instanced(`torso-${role}`, `crew-${role}-torso`, geometry.torso[role], counts[role],
      mesh => { torsoMeshes.current[role] = mesh; }))}
    {CREW_ROLES.map(role => instanced(`arm-${role}`, `crew-${role}-arm`, geometry.arm[role], counts[role] * 2,
      mesh => { armMeshes.current[role] = mesh; }))}
    {instanced('thigh', 'crew-thigh', geometry.thigh, members.length * 2, mesh => { if (mesh) thighMesh.current = mesh; })}
    {instanced('shin', 'crew-shin', geometry.shin, members.length * 2, mesh => { if (mesh) shinMesh.current = mesh; })}
    {PROPS.map(prop => instanced(`prop-${prop}`, `crew-prop-${prop}`, geometry.prop[prop],
      members.filter(member => ROLE_PROP[member.role] === prop).length, mesh => { propMeshes.current[prop] = mesh; }))}
    <group ref={bubbleAnchor} name="crew-speech-anchor">
      {bubble && labelLayer && <Html portal={labelLayer} center zIndexRange={[3, 1]} style={{ pointerEvents: 'none', userSelect: 'none' }}>
        <div className="avatar-label-anchor">
          <div className="avatar-speech" data-crew-speech={bubble.role} data-crew-id={bubble.id}>
            <span className="avatar-speech-text">{bubble.text}</span>
          </div>
        </div>
      </Html>}
    </group>
  </group>;
}
