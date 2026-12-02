import { describe, expect, it } from 'vitest';
import {
  BAK_AIM_PERIOD_MS, BAK_CLOCK_LEAD_MS, BAK_HIT_WINDOW, BAK_LATENCY_ALLOWANCE_MS, BAK_RIG, bakAim, bakArrival, bakAverage, bakHit,
  bakRigs, bakSideOf, bakThrowTime, emptyBakState, inBakZone,
} from './bakGame.js';
import { isMatchdayStadium } from './matchday.js';
import { isWalkable } from './movement.js';
import { STADIUMS } from './stadiums.js';

const matchdayStadiums = STADIUMS.filter(stadium => isMatchdayStadium(stadium.id));

describe('박터트리기 rules', () => {
  it('starts the needle at an edge and passes the middle a quarter period later', () => {
    expect(bakAim(0)).toBeCloseTo(1);
    expect(bakAim(BAK_AIM_PERIOD_MS / 4)).toBeCloseTo(0);
    expect(bakAim(BAK_AIM_PERIOD_MS / 2)).toBeCloseTo(-1);
    expect(bakHit(bakAim(0))).toBe(false);
    expect(bakHit(bakAim(BAK_AIM_PERIOD_MS / 4))).toBe(true);
    expect(bakHit(BAK_HIT_WINDOW)).toBe(true);
    expect(bakHit(-BAK_HIT_WINDOW - 0.01)).toBe(false);
  });

  it('judges a throw at the pressed moment only within the latency allowance', () => {
    const received = 100_000;
    expect(bakThrowTime(received - 200, received)).toBe(received - 200);
    expect(bakThrowTime(received - BAK_LATENCY_ALLOWANCE_MS, received)).toBe(received - BAK_LATENCY_ALLOWANCE_MS);
    expect(bakThrowTime(received - BAK_LATENCY_ALLOWANCE_MS - 1, received)).toBe(received);
    expect(bakThrowTime(received + BAK_CLOCK_LEAD_MS, received)).toBe(received);
    expect(bakThrowTime(received + BAK_CLOCK_LEAD_MS + 1, received)).toBe(received);
    expect(bakThrowTime('soon', received)).toBe(received);
    expect(bakThrowTime(Number.NaN, received)).toBe(received);
  });

  it('averages hits per thrower, counting a virtual participant as one', () => {
    const state = emptyBakState('liverpool', 'tottenham');
    expect(bakAverage(state, 'home')).toBe(0);
    state.scores = { a: { side: 'home', hits: 6, throws: 9 }, b: { side: 'home', hits: 3, throws: 8 }, c: { side: 'away', hits: 4, throws: 4 } };
    state.teams.away.npc = { pace: 10, hits: 2, throws: 5, nextThrowAt: 0 };
    expect(bakAverage(state, 'home')).toBe(4.5);
    expect(bakAverage(state, 'away')).toBe(3);
    expect(bakSideOf(state, 'tottenham')).toBe('away');
    expect(bakSideOf(state, 'arsenal')).toBeUndefined();
    expect(bakSideOf(state, null)).toBeUndefined();
  });
});

describe.each(matchdayStadiums.map(stadium => [stadium.id, stadium] as const))('박 rigs at %s', (_, stadium) => {
  const layout = stadium.layout, field = layout.field!;
  const rigs = bakRigs(field);

  it('stand on the pitch clear of the centre circle and the near penalty area', () => {
    for (const rig of Object.values(rigs)) {
      expect(Math.abs(rig.x - field.centerX) + BAK_RIG.zoneHalfWidth).toBeLessThan(field.width / 2);
      expect(Math.hypot(rig.x - field.centerX, rig.z - field.centerZ)).toBeGreaterThan(9.15 + 1);
      // The near penalty area runs 16.5 m out from the near goal line; the whole throwing area stays beyond it.
      expect(rig.lineZ + BAK_RIG.zoneDepth).toBeLessThan(field.nearZ - 16.5);
      expect(isWalkable(rig.x, rig.z, layout)).toBe(true);
    }
    expect(rigs.away.x - rigs.home.x).toBeGreaterThan(2 * BAK_RIG.zoneHalfWidth);
  });

  it('gives joiners walkable spots inside their own throwing area, side by side', () => {
    const placed: { x: number; z: number }[] = [];
    for (let i = 0; i < 15; i++) {
      const spot = bakArrival(layout, 'home', placed)!;
      expect(inBakZone(field, 'home', spot.x, spot.z)).toBe(true);
      expect(inBakZone(field, 'away', spot.x, spot.z)).toBe(false);
      expect(isWalkable(spot.x, spot.z, layout)).toBe(true);
      expect(placed.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) >= 0.7)).toBe(true);
      expect(spot.yaw).toBeCloseTo(Math.PI);
      placed.push(spot);
    }
    // A full line still gives a spot (the first one) rather than none.
    expect(bakArrival(layout, 'home', placed)).toEqual(bakArrival(layout, 'home'));
  });
});
