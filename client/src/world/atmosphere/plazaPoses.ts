import type { PlazaMoment } from '../../../../shared/plazaPeople';
import type { FanPose } from './crowdPoses';
import { clapClosure } from './plazaCheer';

/**
 * Poses for the people of the city squares, on the same joints as the seated crowd (see
 * crowdPoses.ts for the sign of each angle). Walking is driven by the metres walked, so feet
 * keep time with the ground at any speed; standing poses depend on what the stop is about.
 */
export function standingPose(): FanPose {
  return { drop: 0, lean: 0.02, twist: 0, headYaw: 0, headPitch: 0, armP: [0.04, 0.04], armR: [0.07, 0.07],
    thighP: [0, 0], knee: [0, 0], lift: 0, forward: 0, show: {} };
}

/** Metres covered by one full gait cycle (two steps). */
export const STRIDE = 1.35;

export function clappingPose(elapsedMs: number): FanPose {
  const pose = standingPose(), close = clapClosure(elapsedMs);
  pose.armP = [1.45, 1.45];
  pose.armR = [0.17 - 0.9 * close, 0.17 - 0.9 * close];
  pose.lift = 0.025 * close;
  return pose;
}

export function plazaPose(moment: Pick<PlazaMoment, 'activity' | 'pace' | 'stride'>, seed: number, time: number, quiet: boolean): FanPose {
  const p = standingPose(), s = seed * 6.283, t = quiet ? 0 : time;
  if (moment.activity === 'walk') {
    const a = moment.pace, phase = moment.stride / STRIDE * 6.283 + s, swing = Math.sin(phase), pass = Math.cos(phase);
    p.thighP = [0.52 * swing * a, -0.52 * swing * a];
    // A knee bends as its leg passes under the body on the way forward.
    p.knee = [0.9 * Math.max(0, pass) * a, 0.9 * Math.max(0, -pass) * a];
    p.armP = [-0.42 * swing * a + 0.04, 0.42 * swing * a + 0.04];
    p.lean = 0.02 + 0.05 * a; p.twist = 0.07 * swing * a;
    // Highest with the legs together, lowest at full stride.
    p.lift = 0.02 * a * Math.cos(phase * 2);
    p.headYaw = 0.14 * Math.sin(t * 0.4 + s);
    return p;
  }
  const side = seed < 0.5 ? 0 : 1;
  switch (moment.activity) {
    case 'queue':
      // Reading the menu above the hatch, pointing at it now and then.
      p.twist = 0.05 * Math.sin(t * 0.5 + s); p.headPitch = -0.18; p.headYaw = 0.12 * Math.sin(t * 0.3 + s);
      if (!quiet && Math.sin(t * 0.9 + s) > 0.75) { p.armP[1] = 1.35; p.armR[1] = -0.1; }
      break;
    case 'browse':
      // Bent over the table, one hand turning things over.
      p.lean = 0.2; p.headPitch = 0.32; p.headYaw = 0.25 * Math.sin(t * 0.6 + s);
      p.armP = [0.35, 0.78 + 0.22 * Math.sin(t * 1.3 + s)]; p.armR = [0.02, -0.08];
      break;
    case 'chat':
      p.headYaw = 0.2 * Math.sin(t * 0.7 + s); p.headPitch = 0.05 * Math.sin(t * 3 + s); p.twist = 0.06 * Math.sin(t * 0.5 + s);
      if (!quiet && Math.sin(t * 0.8 + s) > 0.35) { p.armP[side] = 1.0 + 0.18 * Math.sin(t * 6 + s); p.armR[side] = -0.12; }
      break;
    case 'rail': {
      // Forearms on the rail, looking along the water; half of them hold a cup.
      p.lean = 0.3; p.armP = [1.0, 1.0]; p.armR = [-0.1, -0.1]; p.headPitch = -0.12; p.headYaw = 0.35 * Math.sin(t * 0.25 + s);
      if (seed > 0.5) { p.show.cup = true; if (!quiet && Math.sin(t * 0.7 + s) > 0.8) { p.armP[1] = 2.0; p.armR[1] = -0.3; p.lean = 0.18; } }
      break;
    }
    case 'window':
      p.headYaw = 0.4 * Math.sin(t * 0.35 + s); p.headPitch = -0.05 + 0.1 * Math.sin(t * 0.2 + s); p.lean = -0.02;
      if (seed < 0.5) { p.armP = [0.95, 0.95]; p.armR = [-0.62, -0.62]; }
      break;
    case 'phone':
      p.armP = [0.3, 1.25]; p.armR = [0.05, -0.22]; p.headPitch = 0.5; p.show.phone = true;
      // Looking up to see who is coming.
      if (!quiet && Math.sin(t * 0.4 + s) > 0.85) { p.headPitch = 0; p.headYaw = 0.5; }
      break;
  }
  return p;
}

/** A member of staff at their post: hands at rest, and a wave for a fan who has just come up. */
export function staffPose(role: string, seed: number, time: number, waving: boolean, quiet: boolean): FanPose {
  const p = standingPose(), s = seed * 6.283, t = quiet ? 0 : time;
  p.headYaw = 0.3 * Math.sin(t * 0.3 + s); p.twist = 0.04 * Math.sin(t * 0.45 + s);
  // Guides stand with hands behind the back, sellers with them folded in front; the market
  // vendor keeps straightening the stock on the table.
  if (role === 'guide') { p.armP = [-0.22, -0.22]; p.armR = [-0.12, -0.12]; }
  else if (role === 'vendor') { p.lean = 0.12; p.headPitch = 0.22; p.armP = [0.7 + 0.2 * Math.sin(t * 1.1 + s), 0.75 + 0.2 * Math.sin(t * 0.8 + s + 2)]; p.armR = [-0.05, -0.05]; }
  else { p.armP = [0.55, 0.55]; p.armR = [-0.42, -0.42]; }
  if (waving) { p.lean = 0.02; p.headPitch = 0; p.armP[1] = 2.75; p.armR[1] = 0.25 + 0.3 * Math.sin(time * 9); p.headYaw = 0; }
  return p;
}
