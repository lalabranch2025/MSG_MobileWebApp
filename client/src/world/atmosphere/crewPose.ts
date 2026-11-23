import type { CrewRole } from '../../../../shared/stadiumCrew';
import type { AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import type { MatchReaction } from './matchReaction';

/**
 * Joint angles in radians. Positive arm/thigh pitch swings forward, positive arm
 * roll lifts away from the body, positive knee bends backwards, positive lean
 * tips the torso forward and `drop` lowers the hips. Blender keyframes can later
 * be sampled into the same fields.
 */
export interface CrewPose {
  drop: number; lean: number; twist: number;
  armPitch: [number, number]; armRoll: [number, number];
  thighPitch: [number, number]; knee: [number, number];
  /** Pan of a tripod camera relative to the operator. */
  pan: number;
  /** Extra hip lift for small jumps, independent of the ground height. */
  lift: number;
}

export interface CrewPoseInput {
  role: CrewRole; phase: AtmospherePhase; reaction: MatchReaction; quiet: boolean;
  time: number; seed: number;
  /** Vendors only: metres walked (drives the stride) and whether they are walking now. */
  walked?: number; walking?: boolean;
  /** Vendors only: -1/1 turns toward one side of the aisle while serving. */
  serving?: number;
}

export function restPose(): CrewPose {
  return { drop: 0, lean: 0, twist: 0, armPitch: [0.05, 0.05], armRoll: [0.04, 0.04],
    thighPitch: [0, 0], knee: [0, 0], pan: 0, lift: 0 };
}

export function crewPose({ role, phase, reaction, quiet, time, seed, walked = 0, walking = false, serving = 0 }: CrewPoseInput): CrewPose {
  const pose = restPose();
  const t = quiet ? 0 : time, offset = seed * 6.28;
  const cheering = reaction !== 'ambient' && !quiet;
  if (role === 'steward') {
    // Hands behind the back, slowly scanning the stand they face.
    pose.armPitch = [-0.24, -0.24]; pose.armRoll = [-0.1, -0.1];
    pose.twist = 0.32 * Math.sin(t * 0.23 + offset);
    if (phase === 'post') { pose.armPitch = [0.05, 0.05]; pose.armRoll = [0.06, 0.06]; pose.twist *= 0.4; }
  } else if (role === 'photographer') {
    if (cheering || phase === 'pre' || phase === 'post') {
      // Standing to follow the celebration with the lens raised.
      pose.armPitch = [2.2, 2.2]; pose.armRoll = [-0.32, -0.32];
      pose.twist = cheering ? 0.28 * Math.sin(t * 1.6 + offset) : 0.12 * Math.sin(t * 0.3 + offset);
    } else {
      // Kneeling on the right knee behind the goal line.
      pose.drop = 0.36; pose.lean = 0.18;
      pose.thighPitch = [-0.1, 1.45]; pose.knee = [1.57, 1.45];
      pose.armPitch = [2.0, 2.0]; pose.armRoll = [-0.3, -0.3];
      pose.twist = 0.1 * Math.sin(t * 0.4 + offset);
    }
  } else if (role === 'camera') {
    pose.lean = 0.1; pose.armPitch = [1.75, 1.75]; pose.armRoll = [-0.22, -0.22];
    pose.pan = 0.4 * Math.sin(t * 0.16 + offset) + (cheering ? 0.3 * Math.sin(t * 1.1 + offset) : 0);
    pose.twist = 0.55 * pose.pan;
  } else if (role === 'ballkid') {
    pose.lean = 0.06; pose.armPitch = [0.05, 0.12]; pose.armRoll = [0.06, 0.3];
    pose.drop = 0.012 * (1 + Math.sin(t * 1.3 + offset));
    if (cheering) {
      // The ball stays tucked under the right arm; the free arm waves.
      pose.armPitch[0] = 2.75; pose.armRoll[0] = 0.25 + 0.3 * Math.sin(t * 6 + offset);
      pose.lift = 0.06 * Math.abs(Math.sin(t * 5 + offset));
    }
  } else {
    // Tray vendor: both hands under the tray.
    pose.armPitch = [0.94, 0.94]; pose.armRoll = [-0.04, -0.04];
    if (walking) {
      const stride = walked / 1.3 * Math.PI * 2;
      pose.thighPitch = [0.42 * Math.sin(stride), -0.42 * Math.sin(stride)];
      pose.knee = [0.55 * Math.max(0, -Math.sin(stride)), 0.55 * Math.max(0, Math.sin(stride))];
      pose.drop = 0.02 * Math.abs(Math.cos(stride));
      pose.lean = 0.08;
    } else pose.twist = 0.75 * serving;
  }
  return pose;
}
