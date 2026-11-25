import { describe, expect, it } from 'vitest';
import { FLOOR_SNAP_DISTANCE, followFloor } from './followFloor';

/** Ground of a stair aisle: one 0.205 m tread every 0.45 m, walked at 4.2 m/s. */
function climb(frames: number, dt: number, speed = 4.2) {
  const state = { y: Number.NaN, velocity: 0 };
  const heights: number[] = [];
  for (let frame = 0; frame < frames; frame++) {
    const ground = Math.floor(frame * dt * speed / 0.45) * 0.205;
    heights.push(followFloor(state, ground, dt));
  }
  return heights;
}

describe('followFloor', () => {
  it('climbs stair treads without per-step jumps', () => {
    const heights = climb(120, 1 / 60);
    const steps = heights.slice(1).map((y, index) => y - heights[index]);
    // Raw treads rise 0.205 m in one frame; the camera floor moves a small slice each frame.
    expect(Math.max(...steps)).toBeLessThan(0.06);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    // It keeps up with the stairs: within a tread and a half of the real floor.
    const ground = Math.floor(119 / 60 * 4.2 / 0.45) * 0.205;
    expect(ground - heights.at(-1)!).toBeLessThan(0.31);
  });

  it('settles on a landing without overshooting', () => {
    const state = { y: 0, velocity: 0 };
    let highest = 0;
    for (let frame = 0; frame < 90; frame++) highest = Math.max(highest, followFloor(state, 0.82, 1 / 60));
    expect(highest).toBeLessThanOrEqual(0.82);
    expect(state.y).toBeCloseTo(0.82, 3);
  });

  it('snaps on the first frame and for moves larger than a step', () => {
    const state = { y: Number.NaN, velocity: 0 };
    expect(followFloor(state, 3.1, 1 / 60)).toBe(3.1);
    expect(followFloor(state, 3.1 - FLOOR_SNAP_DISTANCE - 0.5, 1 / 60)).toBe(3.1 - FLOOR_SNAP_DISTANCE - 0.5);
  });

  it('stays put on a paused frame and stays smooth at low frame rates', () => {
    const state = { y: 0, velocity: 0 };
    expect(followFloor(state, 0.2, 0)).toBe(0);
    const heights = climb(40, 1 / 20);
    expect(heights.every(Number.isFinite)).toBe(true);
    const steps = heights.slice(1).map((y, index) => y - heights[index]);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
  });
});
