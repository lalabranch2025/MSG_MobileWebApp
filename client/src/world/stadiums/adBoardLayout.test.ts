import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { createStadiumCrew } from '../../../../shared/stadiumCrew';
import { isWalkable, moveWithinWorld } from '../../../../shared/movement';
import { AD_BOARD, AD_ROLL_MS, AD_SLOT_MS, adBoardModules, adFrame, GOAL_HOLD_SECONDS } from './adBoardLayout';

describe.each(['anfield', 'tottenham', 'old-trafford', 'emirates'])('%s pitch-side ad boards', id => {
  const { layout } = getStadium(id);
  const field = layout.field!;
  const modules = adBoardModules(field);
  const half = field.width / 2;

  it('rings the pitch outside the goal nets and the crew, inside the stand fronts', () => {
    expect(modules.length).toBeGreaterThan(30);
    for (const module of modules) {
      const side = Math.abs(Math.sin(module.yaw)) > 0.5;
      const fromLine = side ? Math.abs(module.x - field.centerX) - half
        : module.z < field.centerZ ? field.farZ - module.z : module.z - field.nearZ;
      expect(fromLine).toBeCloseTo(AD_BOARD.offset, 6);
      // Goal nets reach 2 m behind the line; stands begin 5 m out.
      expect(fromLine).toBeGreaterThan(2.5);
      expect(fromLine + AD_BOARD.depth + AD_BOARD.height * Math.sin(AD_BOARD.tilt)).toBeLessThan(3.6);
    }
    // Crew keep their real places: cameras and ball kids in front, stewards behind the boards.
    for (const station of createStadiumCrew(layout).stations) {
      for (const module of modules) {
        const side = Math.abs(Math.sin(module.yaw)) > 0.5;
        const across = side ? Math.abs(station.x - module.x) : Math.abs(station.z - module.z);
        const along = side ? Math.abs(station.z - module.z) : Math.abs(station.x - module.x);
        if (along < module.length / 2 + 0.4) expect(across, station.id).toBeGreaterThan(0.25);
      }
    }
  });

  it('never blocks a walker: every board line is crossed without a stop', () => {
    for (const module of modules) {
      expect(isWalkable(module.x, module.z, layout)).toBe(true);
      const inward = { x: Math.sin(module.yaw), z: Math.cos(module.yaw) };
      // Walk 1.5 m from the stand side across the board, avoiding the goal mouths.
      const along = Math.abs(Math.sin(module.yaw)) > 0.5 ? { x: 0, z: 0 } : { x: module.x > field.centerX ? 1.5 : -1.5, z: 0 };
      const start = { x: module.x + along.x - inward.x * 0.6, z: module.z - inward.z * 0.6 };
      if (!isWalkable(start.x, start.z, layout) || Math.abs(start.x - field.centerX) < 6) continue;
      const end = moveWithinWorld(start.x, start.z, inward.x * 1.5, inward.z * 1.5, layout);
      expect(Math.hypot(end.x - start.x - inward.x * 1.5, end.z - start.z - inward.z * 1.5)).toBeLessThan(1e-6);
    }
  });
});

describe('ad rotation', () => {
  const match = { goalAt: 30, duration: 60 };

  it('shows the same advert to everyone at the same shared time and rolls to the next', () => {
    const at = 7 * AD_SLOT_MS + 100;
    expect(adFrame(at, null, match, 7)).toEqual(adFrame(at, null, match, 7));
    expect(adFrame(at, null, match, 7)).toMatchObject({ current: 6, next: 0, goal: false });
    expect(adFrame(at, null, match, 7).progress).toBeCloseTo(100 / AD_ROLL_MS, 6);
    expect(adFrame(7 * AD_SLOT_MS + AD_ROLL_MS + 1, null, match, 7).progress).toBe(1);
  });

  it('switches every board to the goal row after the demo goal, then back to the rotation', () => {
    expect(adFrame(0, 30.2, match, 7)).toEqual({ current: 7, next: 7, progress: 1, goal: true });
    expect(adFrame(0, 60 + 30 + GOAL_HOLD_SECONDS - 0.1, match, 7).goal).toBe(true);
    expect(adFrame(0, 30 + GOAL_HOLD_SECONDS, match, 7).goal).toBe(false);
    expect(adFrame(0, 29.9, match, 7).goal).toBe(false);
  });
});
