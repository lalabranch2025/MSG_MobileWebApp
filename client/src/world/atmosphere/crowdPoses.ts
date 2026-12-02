import { mixedHash } from '../../../../shared/stadiumAtmosphere';
import type { FanLook } from './crowdOutfits';
import type { MatchReaction } from './matchReaction';

/**
 * Phase 3 motion for nearby fans. Angles follow the crew rig: positive arm/thigh
 * pitch swings forward, positive arm roll lifts away from the body, positive knee
 * bends back, positive lean tips forward, `drop` lowers the hips and `forward`
 * steps the fan out of the seat when standing.
 */
export interface FanPose {
  drop: number; lean: number; twist: number; headYaw: number; headPitch: number;
  armP: [number, number]; armR: [number, number]; thighP: [number, number]; knee: [number, number];
  lift: number; forward: number;
  show: { phone?: boolean; cup?: boolean; heldScarf?: boolean; pennant?: boolean };
}
export type Idle = 'watch' | 'lean' | 'crossed' | 'clap' | 'phone' | 'drink' | 'talk';
export type Group = 'default' | 'elder' | 'suit' | 'kid' | 'ultra' | 'away';
export type Reaction = 'jump' | 'hug' | 'film' | 'twirl' | 'clapStand' | 'kidJump' | 'despair';

/** Filming the goal on a phone is part of the concept; set false to drop it. */
export const FILMING_REACTION = true;

const IDLE_WEIGHTS: Readonly<Record<Group, Readonly<Partial<Record<Idle, number>>>>> = {
  default: { watch: 50, lean: 12, clap: 8, talk: 12, phone: 6, drink: 6, crossed: 6 },
  elder: { watch: 50, crossed: 35, clap: 10, talk: 5 },
  suit: { watch: 40, phone: 25, drink: 15, talk: 15, crossed: 5 },
  kid: { watch: 40, talk: 20, clap: 25, drink: 15 },
  ultra: { watch: 40, clap: 30, lean: 10, talk: 20 },
  away: { watch: 45, crossed: 20, talk: 20, lean: 10, phone: 5 },
};

export function poseGroup(look: FanLook): Group {
  if (look.away) return 'away';
  if (look.outfit === 'elder' || look.outfit === 'suit' || look.outfit === 'kid') return look.outfit;
  return look.outfit === 'scarf' ? 'ultra' : 'default';
}

export function poseReaction(look: FanLook, seed: number): Reaction {
  if (look.away) return 'despair';
  switch (look.outfit) {
    case 'scarf': return 'twirl';
    case 'elder': case 'suit': return 'clapStand';
    case 'kid': return 'kidJump';
    case 'puffer': return seed < 0.5 ? 'hug' : 'jump';
    case 'hoodie': return FILMING_REACTION ? 'film' : 'jump';
    default: return 'jump';
  }
}

/** Next idle behaviour, a stable choice per fan and per 6-14 s episode. */
export function nextIdle(id: string, group: Group, episode: number): { idle: Idle; seconds: number } {
  const weights = IDLE_WEIGHTS[group];
  const total = Object.values(weights).reduce((sum, value) => sum + (value ?? 0), 0);
  let roll = mixedHash(id, 900 + episode) * total;
  for (const [idle, weight] of Object.entries(weights) as Array<[Idle, number]>) if ((roll -= weight) < 0)
    return { idle, seconds: 6 + mixedHash(id, 1900 + episode) * 8 };
  return { idle: 'watch', seconds: 8 };
}

export function seatedPose(): FanPose {
  return { drop: 0.245, lean: 0.05, twist: 0, headYaw: 0, headPitch: 0, armP: [0.55, 0.55], armR: [0.05, 0.05],
    thighP: [1.5, 1.5], knee: [1.5, 1.5], lift: 0, forward: 0, show: {} };
}
function standUp(p: FanPose) { p.drop = 0; p.thighP = [0, 0]; p.knee = [0, 0]; p.forward = 0.28; p.lean = 0; }

export interface PoseInput {
  group: Group; reaction: Reaction; idle: Idle; seed: number; side: 1 | -1;
  /** Current match moment and seconds since it began (after this fan's own delay is applied by the caller). */
  moment: MatchReaction; since: number; time: number; quiet: boolean; celebration: 'scarf' | 'flag';
}

export function targetPose({ group, reaction, idle, seed, side, moment, since, time, quiet, celebration }: PoseInput): FanPose {
  const p = seatedPose(), s = seed * 6.283, t = quiet ? 0 : time;
  if (moment === 'goal' && since >= 0) {
    switch (reaction) {
      case 'despair': p.armP = [2.55, 2.55]; p.armR = [-0.95, -0.95]; p.headPitch = 0.35; p.lean = 0.25; return p;
      case 'clapStand': { standUp(p); const k = 0.14 * Math.abs(Math.sin(t * 9 + s)); p.armP = [1.25, 1.25]; p.armR = [-0.3 - k, -0.3 - k]; return p; }
      case 'film': standUp(p); p.armP = [0.3, 2.2]; p.armR = [0.05, -0.25]; p.headPitch = -0.1; p.show.phone = true; return p;
      case 'twirl': standUp(p); p.armP = [0.4, 2.95]; p.armR = [0.1, 0.25 + 0.5 * Math.sin(t * 7 + s)];
        p.lift = 0.05 * Math.abs(Math.sin(t * 6 + s)); if (celebration === 'flag') p.show.pennant = true; return p;
      case 'hug': standUp(p); p.armP = [1.5, 1.5]; p.armR = [side * 1.1 + 0.1, -side * 1.1 + 0.1]; p.twist = 0.35 * side; p.lean = 0.15; return p;
      case 'kidJump': standUp(p); p.armP = [2.9, 2.9]; p.armR = [0.3, 0.3]; p.lift = 0.22 * Math.abs(Math.sin(t * 7 + s)); return p;
      default: { standUp(p); const wave = 0.28 + 0.12 * Math.sin(t * 8 + s); p.armP = [2.85, 2.85]; p.armR = [wave, wave];
        p.lift = 0.14 * Math.abs(Math.sin(t * 6.5 + s)); return p; }
    }
  }
  // A halftime 박터트리기 winner: the whole ground, away fans too, stands and applauds.
  if (moment === 'applause' && since >= 0) {
    standUp(p);
    const k = 0.14 * Math.abs(Math.sin(t * 9 + s));
    p.armP = [1.25, 1.25]; p.armR = [-0.3 - k, -0.3 - k];
    return p;
  }
  // The home entrance ritual: scarves (or Old Trafford pennants) up, everyone else applauds. Away fans sit it out.
  if (moment === 'ritual' && since >= 0 && group !== 'away') {
    if (group === 'ultra') {
      standUp(p);
      if (celebration === 'flag') { p.armP = [0.4, 2.9]; p.armR = [0.1, 0.3 * Math.sin(t * 4 + s)]; p.show.pennant = true; }
      else { p.armP = [2.95, 2.95]; p.armR = [0.32, 0.32]; p.show.heldScarf = true; }
      return p;
    }
    const k = 0.12 * Math.abs(Math.sin(t * 7 + s)); p.armP = [1.2, 1.2]; p.armR = [-0.3 - k, -0.3 - k]; return p;
  }
  if (quiet) return p;
  switch (idle) {
    case 'lean': p.lean = 0.38; p.armP = [0.95, 0.95]; p.armR = [-0.12, -0.12]; p.headPitch = -0.25; break;
    case 'crossed': p.armP = [0.95, 0.95]; p.armR = [-0.62, -0.62]; p.lean = -0.02; break;
    case 'clap': { const k = 0.14 * Math.abs(Math.sin(t * 8.5 + s)); p.armP = [1.15, 1.15]; p.armR = [-0.28 - k, -0.28 - k]; break; }
    case 'phone': p.armP = [0.6, 1.25]; p.armR = [0.05, -0.22]; p.headPitch = 0.5; p.show.phone = true; break;
    case 'drink': { const sip = Math.max(0, Math.sin(t * 0.9 + s)) > 0.7; p.armP = [0.55, sip ? 2.05 : 1.0]; p.armR = [0.05, sip ? -0.35 : -0.05]; p.show.cup = true; break; }
    case 'talk': p.headYaw = 0.75 * side; p.twist = 0.18 * side; if (Math.sin(t * 2.3 + s) > 0.6) p.armP[side > 0 ? 1 : 0] = 1.0; break;
    default: p.headYaw = 0.12 * Math.sin(t * 0.3 + s); p.headPitch = -0.06;
  }
  return p;
}

/** Eases the drawn pose toward the target; props switch immediately with the target. */
export function blendPose(current: FanPose, target: FanPose, amount: number) {
  for (const key of ['drop', 'lean', 'twist', 'headYaw', 'headPitch', 'lift', 'forward'] as const)
    current[key] += (target[key] - current[key]) * amount;
  for (const key of ['armP', 'armR', 'thighP', 'knee'] as const)
    for (let i = 0; i < 2; i++) current[key][i] += (target[key][i] - current[key][i]) * amount;
  current.show = target.show;
}

/**
 * Seconds before a fan reacts: a personal 0-0.35 s plus a ripple that starts at
 * the home end (`distance` 0) and reaches the far side of the bowl (1) 0.25 s later.
 */
export function reactionDelay(id: string, distance: number) {
  return mixedHash(id, 2300) * 0.35 + Math.max(0, Math.min(1, distance)) * 0.25;
}
