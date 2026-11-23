import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { getDecorativeCrowdPoints } from '../stadiums/decorativeStands';
import {
  CREW_HIDE_DISTANCE, CREW_REAPPEAR_DISTANCE, SEAT_REAPPEAR_DISTANCE, blocksView, chooseDetailed, holdCrew, holdSeat,
  nearestPerson, populateCrowd, type CrowdSlot,
} from './npcVisibility';

describe('stable crowd population', () => {
  const stadium = getStadium('anfield'), seed = getStadiumAtmosphere('anfield')!.seed;
  const seats: CrowdSlot[] = stadium.layout.seats.map(seat => ({ id: seat.id, seatId: seat.id, x: seat.x, y: seat.floorY ?? 0, z: seat.z, yaw: seat.yaw }));
  const all = [...seats, ...getDecorativeCrowdPoints(stadium)] as CrowdSlot[];

  it('fills a fixed share of seats that does not depend on the viewer', () => {
    const base = populateCrowd(all, seed, false), again = populateCrowd(all, seed, false);
    expect(base.map(point => point.id)).toEqual(again.map(point => point.id));
    const seated = base.filter(point => point.seatId).length / seats.length;
    expect(seated).toBeGreaterThan(0.45); expect(seated).toBeLessThan(0.55);
  });

  it('keeps every saver-profile fan in the default crowd so switching quality only removes people', () => {
    const base = new Set(populateCrowd(all, seed, false).map(point => point.id));
    const low = populateCrowd(all, seed, true);
    expect(low.length).toBeGreaterThan(0);
    expect(low.every(point => base.has(point.id))).toBe(true);
  });

  it('only changes detail with distance: detailed fans are always drawn from the populated set', () => {
    const points = populateCrowd(all, seed, false), candidates = points.map((_, index) => index);
    for (const viewer of [{ x: -40, z: -60 }, { x: 2, z: -1 }, { x: 45, z: -70 }]) {
      const detailed = chooseDetailed(points, candidates, viewer, new Set(), 160);
      expect(detailed.length).toBeLessThanOrEqual(160);
      expect(detailed.every(index => candidates.includes(index))).toBe(true);
    }
  });
});

describe('seat hold', () => {
  it('empties only the occupied seat and leaves its neighbours seated', () => {
    const people = [{ x: 0, z: 0, floor: 1 }];
    const neighbour = { x: 0.92, z: 0, y: 1 };
    expect(holdSeat(false, true, 0)).toBe(true);
    expect(holdSeat(false, false, nearestPerson(neighbour, people))).toBe(false);
  });

  it('keeps a vacated seat empty until people are far enough away, then releases it', () => {
    let held = holdSeat(false, true, 0);
    held = holdSeat(held, false, 1);
    expect(held).toBe(true);
    held = holdSeat(held, false, SEAT_REAPPEAR_DISTANCE - 0.1);
    expect(held).toBe(true);
    held = holdSeat(held, false, SEAT_REAPPEAR_DISTANCE);
    expect(held).toBe(false);
  });

  it('ignores people on a different tier when measuring distance', () => {
    expect(nearestPerson({ x: 0, z: 0, y: 6 }, [{ x: 0.5, z: 0, floor: 0 }])).toBe(Infinity);
  });
});

describe('crew hold', () => {
  it('fades crew only on contact and waits for people to move on', () => {
    expect(holdCrew(false, CREW_HIDE_DISTANCE + 0.1)).toBe(false);
    expect(holdCrew(false, CREW_HIDE_DISTANCE - 0.1)).toBe(true);
    expect(holdCrew(true, CREW_REAPPEAR_DISTANCE - 0.1)).toBe(true);
    expect(holdCrew(true, CREW_REAPPEAR_DISTANCE)).toBe(false);
  });
});

describe('view blocking', () => {
  const eye = { x: 0, y: 1.6, z: 0 };
  it('fades the head directly between the third-person camera and the avatar', () => {
    const camera = { x: 0, y: 2.9, z: 3.2 };
    expect(blocksView({ x: 0, y: 2.2, z: 1.8 }, camera, eye, false)).toBe(true);
    expect(blocksView({ x: 0.92, y: 2.2, z: 1.8 }, camera, eye, false)).toBe(false);
  });
  it('keeps seated neighbours visible in first person', () => {
    expect(blocksView({ x: 0.92, y: 1.5, z: 0 }, eye, eye, false)).toBe(false);
    expect(blocksView({ x: -0.92, y: 1.5, z: 0.1 }, eye, eye, false)).toBe(false);
  });
  it('uses a wider radius to release than to hide', () => {
    const camera = { x: 0, y: 2.9, z: 3.2 }, edge = { x: 0.5, y: 2.2, z: 1.8 };
    expect(blocksView(edge, camera, eye, false)).toBe(false);
    expect(blocksView(edge, camera, eye, true)).toBe(true);
  });
});

describe('detail hysteresis', () => {
  const points = [{ x: 15.5, z: 0 }];
  it('does not promote a fan beyond the enter radius but keeps one already detailed', () => {
    expect(chooseDetailed(points, [0], { x: 0, z: 0 }, new Set(), 10)).toEqual([]);
    expect(chooseDetailed(points, [0], { x: 0, z: 0 }, new Set([0]), 10)).toEqual([0]);
  });
});
