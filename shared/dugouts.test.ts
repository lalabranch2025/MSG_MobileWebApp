import { describe, expect, it } from 'vitest';
import { canStepBetween, isWalkable } from './movement.js';
import { createStadiumCrew } from './stadiumCrew.js';
import { DUGOUT, PLAYABLE_STADIUMS, getStadium } from './stadiums.js';
import { terracePoint } from './terraces.js';

const SIDE: Record<string, -1 | 1> = { anfield: -1, tottenham: -1, emirates: -1, 'old-trafford': 1 };

describe.each(PLAYABLE_STADIUMS.map(stadium => stadium.id))('%s dugouts', id => {
  const { layout } = getStadium(id);
  const field = layout.field!, dugouts = layout.dugouts!;
  const touchline = field.centerX + SIDE[id] * field.width / 2;

  it('puts a home and an away bench either side of halfway on the real touchline', () => {
    expect(dugouts.map(dugout => dugout.id)).toEqual(['home', 'away']);
    for (const dugout of dugouts) {
      expect(dugout.side).toBe(SIDE[id]);
      // Between the boards and the stand, and blocking walkers at its centre.
      expect(Math.abs(dugout.x - touchline)).toBeCloseTo((DUGOUT.front + DUGOUT.back) / 2, 6);
      expect(isWalkable(dugout.x, dugout.z, layout)).toBe(false);
    }
    expect(dugouts[0].z).toBeLessThan(field.centerZ);
    expect(dugouts[1].z).toBeGreaterThan(field.centerZ);
  });

  it('keeps the touchline apron and the stand centre stair open', () => {
    // Walk the whole touchline 1.5 m outside the line: the boards are pass-through.
    const x = touchline + SIDE[id] * 1.5;
    for (let z = field.farZ + 1; z < field.nearZ - 1; z += 0.5) expect(canStepBetween(x, z, x, z + 0.5, layout), `${z}`).toBe(true);
    // From the apron at halfway straight into the stand's central stair.
    const stand = layout.terraces!.find(terrace => terrace.id === (SIDE[id] < 0 ? 'left' : 'right'))!;
    const stair = terracePoint(stand, 0, 0.4);
    for (let t = 0; t < 1; t += 0.05) {
      const a = { x: x + (stair.x - x) * t, z: field.centerZ + (stair.z - field.centerZ) * t };
      const b = { x: x + (stair.x - x) * (t + 0.05), z: field.centerZ + (stair.z - field.centerZ) * (t + 0.05) };
      expect(canStepBetween(a.x, a.z, b.x, b.z, layout), `${t}`).toBe(true);
    }
  });

  it('leaves every pitch-side crew station outside the benches', () => {
    for (const station of createStadiumCrew(layout).stations) {
      for (const dugout of dugouts) {
        const clear = Math.abs(station.x - dugout.x) > dugout.width / 2 + 0.3 || Math.abs(station.z - dugout.z) > dugout.depth / 2 + 0.3;
        expect(clear, station.id).toBe(true);
      }
    }
  });
});
