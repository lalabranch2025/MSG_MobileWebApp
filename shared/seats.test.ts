import { describe, expect, it } from 'vitest';
import { groundHeight } from './movement.js';
import { isSeatReachable, nearestAvailableSeat, type Seat } from './seats.js';
import { STADIUMS } from './stadiums.js';

function linearNearest(x: number, z: number, occupied: ReadonlySet<string>, seats: readonly Seat[], floorY = 0) {
  let nearest: Seat | undefined;
  let minDistance = Infinity;
  for (const seat of seats) {
    if (occupied.has(seat.id)) continue;
    const distance = Math.hypot(x - seat.x, z - seat.z);
    if (isSeatReachable(seat, x, z, floorY) && distance < minDistance) {
      nearest = seat;
      minDistance = distance;
    }
  }
  return nearest;
}

const makeSeat = (id: string, x: number, z: number, floorY?: number): Seat =>
  ({ id, label: id, x, z, y: 0.48 + (floorY ?? 0), yaw: 0, floorY });

describe('indexed nearest seats', () => {
  it('preserves input order for ties across cells and applies occupancy and height checks', () => {
    const first = makeSeat('first', 1, 0, 0), second = makeSeat('second', -1, 0, 0);
    const upstairs = makeSeat('upstairs', 0, 0, 0.37);
    const seats = [first, second, upstairs];
    expect(nearestAvailableSeat(0, 0, new Set(), seats)).toBe(first);
    expect(nearestAvailableSeat(0, 0, new Set(['first']), seats)).toBe(second);
    expect(nearestAvailableSeat(0, 0, new Set(['first', 'second']), seats)).toBeUndefined();
    expect(nearestAvailableSeat(0, 0, new Set(), seats, 0.37)).toBe(upstairs);
  });

  it('includes the reach boundary and preserves empty and non-finite query results', () => {
    const seats = [makeSeat('edge', -4, -4, 0.36), makeSeat('outside', 4, 4)];
    expect(nearestAvailableSeat(-7.6, -4, new Set(), seats)).toBe(seats[0]);
    expect(nearestAvailableSeat(-7.60001, -4, new Set(), seats)).toBeUndefined();
    expect(nearestAvailableSeat(0, 0, new Set(), [])).toBeUndefined();
    for (const x of [NaN, Infinity, -Infinity]) expect(nearestAvailableSeat(x, 0, new Set(), seats)).toBeUndefined();
  });

  it('matches the original linear search across every stadium, layers and occupied seats', () => {
    for (const { layout } of STADIUMS) {
      const { seats, worldLimits: bounds } = layout;
      const occupied = new Set(seats.filter((_, i) => i % 4 === 0).map(seat => seat.id));
      const empty = new Set<string>();
      const mismatches: string[] = [];
      for (let i = 0; i < 640; i++) {
        const seat = seats[(i * 47) % seats.length];
        const aroundSeat = i % 4 !== 0;
        const x = aroundSeat ? seat.x + ((i % 13) - 6) * 0.6 : bounds.minX + (bounds.maxX - bounds.minX) * ((i * 71 % 641) / 640);
        const z = aroundSeat ? seat.z + ((i % 11) - 5) * 0.72 : bounds.minZ + (bounds.maxZ - bounds.minZ) * ((i * 43 % 641) / 640);
        const floorY = i % 3 === 0 ? seat.floorY ?? 0 : groundHeight(x, z, layout);
        const taken = i % 2 ? occupied : empty;
        const actual = nearestAvailableSeat(x, z, taken, seats, floorY);
        const expected = linearNearest(x, z, taken, seats, floorY);
        if (actual !== expected) mismatches.push(`${i}: ${actual?.id} / ${expected?.id}`);
      }
      expect(mismatches).toEqual([]);
    }
  });
});
