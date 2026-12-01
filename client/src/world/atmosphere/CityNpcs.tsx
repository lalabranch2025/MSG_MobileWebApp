import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei/web/Html.js';
import type { Group } from 'three';
import type { Player } from '../../../../shared/protocol';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import type { StadiumAtmosphereConfig, AtmospherePhase, StaffRole, StaffSpec } from '../../../../shared/stadiumAtmosphere';
import { atmosphereHash, PLAZA_STAFF_REACH } from '../../../../shared/stadiumAtmosphere';
import { PLAZA_PEOPLE, plazaMoment, plazaTimelines } from '../../../../shared/plazaPeople';
import { STALL_VENDOR } from '../../../../shared/plazaStalls';
import { crowdTeams, dressFan, type FanLook } from './crowdOutfits';
import { blendPose, type FanPose } from './crowdPoses';
import { createFadeMaterial, stepFade } from './ditherFade';
import { noNpcRaycast } from './npcGeometry';
import type { PeopleFile } from './peopleModel';
import { PlazaPeopleRig } from './plazaPeopleRig';
import { clappingPose, plazaPose, staffPose, standingPose } from './plazaPoses';
import { answerPlazaCheer, type PlazaClap } from './plazaCheer';
import { scarfLift } from '../../player/scarfLift';
import type { Destination } from '../../matchday/MatchdayHub';

interface Props {
  config: StadiumAtmosphereConfig; stadium: StadiumDefinition; people: PeopleFile | null; players: readonly Player[]; selfId: string | null;
  phase: AtmospherePhase; low: boolean; quiet: boolean; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
  serverNow?: () => number; destination?: Destination;
  photographerPosing?: boolean;
}
const staffColors: Record<StaffRole, string> = { guide: '#3c9b9c', food: '#d0a24f', shop: '#ae3441', club: '#647fb1', photographer: '#7e985b' };
/** The square's paving, where the people's feet stand. */
const GROUND = 0.08;
/** People drawn in the saver setting. */
const SAVER = [0, 3, 6, 9];
/** How fast walkers go and how quickly stays pass in each phase: the square is calmer during play. */
const TEMPO: Record<AtmospherePhase, { walk: number; stay: number }> = {
  pre: { walk: 1, stay: 1 }, live: { walk: 0.85, stay: 0.45 }, halftime: { walk: 1, stay: 0.8 }, post: { walk: 1.12, stay: 1.3 },
};
const STAFF_SIGHT = 6, STAFF_GREETING = 4.5, WAVE_SECONDS = 2.2;

const packed = (hex: string) => parseInt(hex.slice(1), 16);
/** Staff wear their role's colour, the one on their marker: a guide's jacket, a seller's top, a storyteller's coat. */
function staffLook(role: StaffRole, scarf: readonly [string, string], index: number): FanLook {
  const colour = staffColors[role], skin = ['#d4a17d', '#b9835f', '#e2b796', '#c69473'][index % 4], hair = ['#443c38', '#2a2522', '#6a4a35', '#8d8880'][index % 4];
  const outfit = role === 'guide' ? 'puffer' : role === 'club' ? 'elder' : 'homeKit';
  const attachments = role === 'guide' ? ['puffer', 'cap'] as const : role === 'club' ? ['coat', 'flatCap'] as const
    : role === 'shop' ? ['scarf'] as const : ['cap'] as const;
  return { section: 'general', outfit, away: false, attachments, width: 1, height: 1,
    palette: [colour, '#f4f1e8', colour, '#252c36', '#171a1f', skin, hair, scarf[0], role === 'club' ? '#5a5248' : colour, colour, scarf[0], scarf[1]].map(packed) };
}

/** The market stall's vendor: tweed cap and a green coat, at the table rather than at a marked post. */
function vendorLook(scarf: readonly [string, string]): FanLook {
  return { section: 'general', outfit: 'elder', away: false, attachments: ['coat', 'scarf', 'flatCap'], width: 1.04, height: 0.99,
    palette: ['#5f6f4c', '#efe3c8', '#5f6f4c', '#33415c', '#3a2a1e', '#d9a57f', '#8d8880', scarf[0], '#5a5248', '#5a5248', scarf[0], scarf[1]].map(packed) };
}

/** The shortest turn from one heading to another, taken at up to `step` radians. */
function turn(from: number, to: number, step: number) {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-step, Math.min(step, delta));
}

/** A staff member's marker, name and click target; the body is drawn by the people rig. */
function StaffPost({ spec, players, selfId, onInteract, labelLayer, directions, speech, movingPost }: {
  spec: StaffSpec; players: readonly Player[]; selfId: string | null; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
  directions?: string; speech?: RefObject<HTMLDivElement | null>;
  movingPost?: RefObject<Group | null>;
}) {
  const self = players.find(player => player.id === selfId);
  const showLabel = self && Math.hypot(self.x - spec.x, self.z - spec.z) <= 6;
  return <group ref={movingPost} name={`npc-${spec.id}`} position={[spec.x, GROUND, spec.z]}
    userData={{ npc: true, role: spec.role, label: spec.label, participant: false }}>
    <mesh position-y={0.95} onClick={event => {
      if (!self || Math.hypot(self.x - spec.x, self.z - spec.z) > PLAZA_STAFF_REACH) return;
      event.stopPropagation(); onInteract?.(spec.role);
    }}><boxGeometry args={[0.7, 1.9, 0.6]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/></mesh>
    <mesh position={[0, 2.18, 0]} raycast={noNpcRaycast}>
      <octahedronGeometry args={[0.13, 0]}/><meshBasicMaterial color={staffColors[spec.role]}/>
    </mesh>
    <mesh rotation-x={-Math.PI / 2} position-y={0.01} raycast={noNpcRaycast}>
      <ringGeometry args={[0.48, 0.55, 24]}/><meshBasicMaterial color={staffColors[spec.role]} transparent opacity={0.6}/>
    </mesh>
    {showLabel && <Html portal={labelLayer} center position={[0, 2.5, 0]} zIndexRange={[2, 1]} style={{ pointerEvents: 'none', whiteSpace: 'nowrap' }}>
      <div className="avatar-label-anchor" data-below="true"><span data-npc-role={spec.role} style={{ color: '#e9eadc', background: '#1c3436ed', border: '1px solid #729a92',
        borderRadius: 8, padding: '4px 7px', font: '600 10px/1.4 system-ui', boxShadow: '0 2px 5px #142c3266' }}>{spec.label}</span>
        {directions && <div ref={speech} hidden className="avatar-speech" style={{ whiteSpace: 'normal' }}>{directions}</div>}
      </div>
    </Html>}
  </group>;
}

/**
 * The people of a city square: twelve passers-by living the loops in shared/plazaPeople.ts
 * and the staff at their posts. All are jointed figures in varied clothes, like the nearby
 * crowd. Passers-by wait when a fan stands in their way and fade out rather than overlap one;
 * staff greet approaching fans and take part in the plaza activities.
 */
export default function CityNpcs({ config, stadium, people, players, selfId, phase, low, quiet, onInteract, labelLayer, destination, photographerPosing, serverNow = Date.now }: Props) {
  // The gate guide gives directions; the storyteller points at what a chapter is about.
  const pointer = destination?.pointedBy ?? 'guide';
  const pointerSpeech = useRef<HTMLDivElement>(null);
  const photographerPost = useRef<Group>(null);
  const photographerStep = useRef(0);
  const timelines = useMemo(() => plazaTimelines(PLAZA_PEOPLE), []);
  // Marked plaza staff, followed by the stall vendor.
  const posts = useMemo(() => [...config.staff.map(spec => ({ id: spec.id, role: spec.role as string, x: spec.x, z: spec.z, yaw: spec.yaw })),
    { id: 'stall-vendor', role: 'vendor', ...STALL_VENDOR }], [config]);
  const looks = useMemo(() => {
    const teams = crowdTeams(stadium);
    return [
      ...PLAZA_PEOPLE.map(person => dressFan({ id: `plaza-${person.id}`, x: 0, y: 0, z: 0, yaw: 0 }, stadium, teams, config.seed)),
      ...config.staff.map((spec, index) => staffLook(spec.role, teams.home.scarf, index)),
      vendorLook(teams.home.scarf),
    ];
  }, [config, stadium]);
  const material = useMemo(() => createFadeMaterial(true), []);
  const rig = useMemo(() => {
    const storyteller = config.staff.findIndex(post => post.role === 'club');
    return new PlazaPeopleRig(material, looks, people, storyteller < 0 ? undefined : PLAZA_PEOPLE.length + storyteller);
  }, [material, looks, people, config]);
  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => () => material.dispose(), [material]);
  // Everyone starts somewhere along their own loop, so the square is already busy on arrival.
  const state = useMemo(() => ({
    walkers: timelines.map((timeline, index) => {
      const seed = atmosphereHash(timeline.person.id, config.seed), clock = seed * timeline.seconds;
      const moment = plazaMoment(timeline, clock);
      const companion = timelines.findIndex(other => other.person.with === timeline.person.id || other.person.id === timeline.person.with);
      return { seed, clock, moment, companion, clap: undefined as PlazaClap | undefined,
        yaw: moment.yaw, pose: standingPose() as FanPose, fade: SAVER.includes(index) ? 1 : 0 };
    }),
    staff: posts.map(spec => ({ seed: atmosphereHash(spec.id, config.seed), yaw: spec.yaw, pose: standingPose() as FanPose, near: false, waveUntil: 0 })),
    previousPlayers: [] as readonly Player[], elapsed: 1,
  }), [timelines, posts, config]);
  useFrame(({ clock, gl }, delta) => {
    state.elapsed += Math.min(delta, 0.2);
    if (state.elapsed < (low ? 1 / 15 : 1 / 30)) return;
    const dt = state.elapsed, time = clock.elapsedTime, ease = 1 - Math.exp(-dt * 9), tempo = TEMPO[phase];
    state.elapsed = 0;
    const pointing = Boolean(destination?.guidePointedAt && Date.now() - destination.guidePointedAt < 5000);
    const now = serverNow();
    let lift = 0;
    let scarfPartner: Player | undefined;
    for (const player of players) {
      const amount = scarfLift(player.scarfRaisedAt, now);
      if (amount > lift) { lift = amount; scarfPartner = player; }
      if (!quiet && player.emote === 'cheer' && players !== state.previousPlayers &&
        state.previousPlayers.find(previous => previous.id === player.id)?.emoteAt !== player.emoteAt) {
        answerPlazaCheer(state.walkers, player, player.emoteAt, now, low ? SAVER : undefined);
      }
    }
    state.previousPlayers = players;
    if (pointerSpeech.current) pointerSpeech.current.hidden = !pointing;
    let walking = 0, clapping = 0;
    state.walkers.forEach((walker, index) => {
      const timeline = timelines[index];
      const drawn = !low || SAVER.includes(index);
      if (walker.clap && (!drawn || quiet || now >= walker.clap.endsAt)) walker.clap = undefined;
      const clap = walker.clap;
      const friendClap = state.walkers[walker.companion]?.clap;
      const waiting = Boolean(clap || (friendClap && !quiet && now < friendClap.endsAt));
      let moment = walker.moment;
      const moving = moment.activity === 'walk';
      // A walker waits for a fan standing where the next half second would take them.
      const ahead = moving ? plazaMoment(timeline, walker.clock + 0.5) : moment;
      const blocked = moving && players.some(player => Math.hypot(player.x - ahead.x, player.z - ahead.z) < 0.9);
      // In a quiet room nobody sets off; a walk already begun is finished.
      const rate = blocked || waiting ? 0 : moving ? tempo.walk : quiet ? 0 : tempo.stay;
      walker.clock += dt * rate;
      if (rate) walker.moment = moment = plazaMoment(timeline, walker.clock);
      if (blocked || waiting) moment = { ...moment, pace: 0 };
      else if (moment.activity === 'walk') walking++;
      const yaw = clap ? Math.atan2(clap.face.x - moment.x, clap.face.z - moment.z) : moment.yaw;
      walker.yaw = turn(walker.yaw, yaw, dt * (moving || clap ? 5.5 : 3.5));
      const answering = clap && now >= clap.startsAt;
      const pose = answering ? clappingPose(now - clap.startsAt) : plazaPose(moment, walker.seed, time, quiet);
      blendPose(walker.pose, pose, answering ? 1 - Math.exp(-dt * 22) : ease);
      const shown = drawn && !players.some(player => Math.hypot(player.x - moment.x, player.z - moment.z) < 0.75);
      if (answering && shown) clapping++;
      walker.fade = stepFade(walker.fade, shown ? 1 : 0, dt, 0.35);
      rig.set(index, moment.x, GROUND, moment.z, walker.yaw, walker.pose, walker.fade);
    });
    posts.forEach((spec, index) => {
      const member = state.staff[index];
      let nearest: Player | undefined, distance = STAFF_SIGHT;
      for (const player of players) {
        const d = Math.hypot(player.x - spec.x, player.z - spec.z);
        if (d < distance) { nearest = player; distance = d; }
      }
      // One wave as a fan comes within greeting distance, not again until they have left.
      const near = distance < STAFF_GREETING;
      if (near && !member.near && !quiet) member.waveUntil = time + WAVE_SECONDS;
      member.near = near;
      const pointAt = spec.role === pointer && pointing ? destination : undefined;
      const photographer = spec.role === 'photographer';
      const subject = photographer && photographerPosing ? players.find(player => player.id === selfId) : undefined;
      const facing = pointAt ?? subject ?? (spec.role === 'club' ? scarfPartner : undefined) ?? (quiet ? undefined : nearest);
      const wanted = facing ? Math.atan2(facing.x - spec.x, facing.z - spec.z) : spec.yaw;
      member.yaw = turn(member.yaw, wanted, dt * 3);
      // The vendor looks up from the table while a fan is at the stall.
      const role = spec.role === 'vendor' && near && !quiet ? 'shop' : spec.role;
      const raising = spec.role === 'club' ? lift : 0;
      const pose = staffPose(role, member.seed, time, time < member.waveUntil && !pointAt && !raising, quiet);
      if (photographer) {
        pose.show.phone = true;
        pose.armP = subject ? [1.9, 2.1] : [0.26, 1.15];
        pose.armR = subject ? [-0.52, -0.35] : [0.06, -0.22];
        pose.headPitch = subject ? 0 : 0.22;
      }
      if (pointAt) {
        pose.headYaw = 0; pose.armP[1] = Math.PI / 2; pose.armR[1] = 0.08;
      }
      if (raising) {
        const pitch = 1.15 + 1.84 * raising;
        pose.armP = [pitch, pitch]; pose.armR = [0.35, 0.35]; pose.show.heldScarf = true;
      }
      blendPose(member.pose, pose, ease);
      let x = spec.x, z = spec.z;
      if (photographer) {
        // Step back to frame the fan while lifting the phone. Keep the label on the moving body.
        photographerStep.current += ((subject ? 0.95 : 0) - photographerStep.current) * (1 - Math.exp(-dt * 3));
        const distance = photographerStep.current;
        x -= Math.sin(member.yaw) * distance;
        z -= Math.cos(member.yaw) * distance;
        photographerPost.current?.position.set(x, GROUND, z);
      }
      rig.set(timelines.length + index, x, GROUND, z, member.yaw, member.pose, 1, raising);
    });
    rig.commit();
    const data = gl.domElement.dataset;
    if (data.plazaClapping !== String(clapping)) data.plazaClapping = String(clapping);
    if (data.galleryScarfRaised !== String(lift > 0)) data.galleryScarfRaised = String(lift > 0);
    if (data.guidePointing !== String(pointing)) data.guidePointing = String(pointing);
    const pointingRole = pointing ? pointer : '';
    if ((data.pointingRole ?? '') !== pointingRole) data.pointingRole = pointingRole;
    rig.group.userData.visibleCount = low ? SAVER.length : timelines.length;
    rig.group.userData.walking = walking;
    rig.group.userData.activity = quiet ? 'quiet-groups' : phase === 'live' ? 'gathering' : phase === 'halftime' ? 'cafe-break' : phase === 'post' ? 'leaving' : 'arriving';
  });
  return <group name="city-npcs" userData={{ staffCount: config.staff.length, walkerCount: low ? SAVER.length : timelines.length, phase, virtual: true }}>
    {config.staff.map(spec => <StaffPost key={spec.id} spec={spec} players={players} selfId={selfId} onInteract={onInteract} labelLayer={labelLayer}
      directions={spec.role === pointer ? destination?.directions : undefined} speech={pointerSpeech}
      movingPost={spec.role === 'photographer' ? photographerPost : undefined}/>)}
    <primitive object={rig.group}/>
  </group>;
}
