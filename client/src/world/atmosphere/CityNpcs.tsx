import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei/web/Html.js';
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
import { plazaPose, staffPose, standingPose } from './plazaPoses';
import { scarfLift } from '../../player/scarfLift';
import type { Destination } from '../../matchday/MatchdayHub';

interface Props {
  config: StadiumAtmosphereConfig; stadium: StadiumDefinition; people: PeopleFile | null; players: readonly Player[]; selfId: string | null;
  phase: AtmospherePhase; low: boolean; quiet: boolean; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
  serverNow?: () => number; destination?: Destination;
}
const staffColors: Record<StaffRole, string> = { guide: '#3c9b9c', food: '#d0a24f', shop: '#ae3441', club: '#647fb1' };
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
function StaffPost({ spec, players, selfId, onInteract, labelLayer, directions, speech }: {
  spec: StaffSpec; players: readonly Player[]; selfId: string | null; onInteract?: (role: StaffRole) => void;
  labelLayer?: RefObject<HTMLDivElement>;
  directions?: string; speech?: RefObject<HTMLDivElement | null>;
}) {
  const self = players.find(player => player.id === selfId);
  const showLabel = self && Math.hypot(self.x - spec.x, self.z - spec.z) <= 6;
  return <group name={`npc-${spec.id}`} position={[spec.x, GROUND, spec.z]}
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
 * and four staff at their posts. All are jointed figures in varied clothes, like the nearby
 * crowd. Passers-by wait when a fan stands in their way and fade out rather than overlap one;
 * staff turn to a fan who comes near and wave once.
 */
export default function CityNpcs({ config, stadium, people, players, selfId, phase, low, quiet, onInteract, labelLayer, destination, serverNow = Date.now }: Props) {
  const guideSpeech = useRef<HTMLDivElement>(null);
  const timelines = useMemo(() => plazaTimelines(PLAZA_PEOPLE), []);
  // Everyone who keeps a post: the four marked staff, then the stall's vendor.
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
      return { seed, clock, yaw: plazaMoment(timeline, clock).yaw, pose: standingPose() as FanPose, fade: SAVER.includes(index) ? 1 : 0 };
    }),
    staff: posts.map(spec => ({ seed: atmosphereHash(spec.id, config.seed), yaw: spec.yaw, pose: standingPose() as FanPose, near: false, waveUntil: 0 })),
    elapsed: 1,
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
    }
    if (guideSpeech.current) guideSpeech.current.hidden = !pointing;
    let walking = 0;
    state.walkers.forEach((walker, index) => {
      const timeline = timelines[index];
      let moment = plazaMoment(timeline, walker.clock);
      const moving = moment.activity === 'walk';
      // A walker waits for a fan standing where the next half second would take them.
      const ahead = moving ? plazaMoment(timeline, walker.clock + 0.5) : moment;
      const blocked = moving && players.some(player => Math.hypot(player.x - ahead.x, player.z - ahead.z) < 0.9);
      // In a quiet room nobody sets off; a walk already begun is finished.
      const rate = blocked ? 0 : moving ? tempo.walk : quiet ? 0 : tempo.stay;
      walker.clock += dt * rate;
      if (rate) moment = plazaMoment(timeline, walker.clock);
      if (blocked) moment = { ...moment, pace: 0 };
      else if (moment.activity === 'walk') walking++;
      walker.yaw = turn(walker.yaw, moment.yaw, dt * (moving ? 5.5 : 3.5));
      blendPose(walker.pose, plazaPose(moment, walker.seed, time, quiet), ease);
      const shown = (!low || SAVER.includes(index)) && !players.some(player => Math.hypot(player.x - moment.x, player.z - moment.z) < 0.75);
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
      const pointAt = spec.role === 'guide' && pointing ? destination : undefined;
      const facing = pointAt ?? (spec.role === 'club' ? scarfPartner : undefined) ?? (quiet ? undefined : nearest);
      const wanted = facing ? Math.atan2(facing.x - spec.x, facing.z - spec.z) : spec.yaw;
      member.yaw = turn(member.yaw, wanted, dt * 3);
      // The vendor looks up from the table while a fan is at the stall.
      const role = spec.role === 'vendor' && near && !quiet ? 'shop' : spec.role;
      const raising = spec.role === 'club' ? lift : 0;
      const pose = staffPose(role, member.seed, time, time < member.waveUntil && !pointAt && !raising, quiet);
      if (pointAt) {
        pose.headYaw = 0; pose.armP[1] = Math.PI / 2; pose.armR[1] = 0.08;
      }
      if (raising) {
        const pitch = 1.15 + 1.84 * raising;
        pose.armP = [pitch, pitch]; pose.armR = [0.35, 0.35]; pose.show.heldScarf = true;
      }
      blendPose(member.pose, pose, ease);
      rig.set(timelines.length + index, spec.x, GROUND, spec.z, member.yaw, member.pose, 1, raising);
    });
    rig.commit();
    const data = gl.domElement.dataset;
    if (data.galleryScarfRaised !== String(lift > 0)) data.galleryScarfRaised = String(lift > 0);
    if (data.guidePointing !== String(pointing)) data.guidePointing = String(pointing);
    rig.group.userData.visibleCount = low ? SAVER.length : timelines.length;
    rig.group.userData.walking = walking;
    rig.group.userData.activity = quiet ? 'quiet-groups' : phase === 'live' ? 'gathering' : phase === 'halftime' ? 'cafe-break' : phase === 'post' ? 'leaving' : 'arriving';
  });
  return <group name="city-npcs" userData={{ staffCount: config.staff.length, walkerCount: low ? SAVER.length : timelines.length, phase, virtual: true }}>
    {config.staff.map(spec => <StaffPost key={spec.id} spec={spec} players={players} selfId={selfId} onInteract={onInteract} labelLayer={labelLayer}
      directions={spec.role === 'guide' ? destination?.directions : undefined} speech={guideSpeech}/>)}
    <primitive object={rig.group}/>
  </group>;
}
