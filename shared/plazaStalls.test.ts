import { describe, expect, it } from 'vitest';
import { FOOD_TRUCK, MERCH_STALL, PLAZA_STALLS, STALL_REACH, plazaStallNear, stallCounter } from './plazaStalls.js';
import { MEMORY_SPOT } from './matchdayPlaces.js';
import { PLAYER_RADIUS } from './northEnd.js';
import { canStepBetween, isWalkable } from './movement.js';
import { getStadium } from './stadiums.js';
import { getStadiumAtmosphere } from './stadiumAtmosphere.js';
import { PLAZA_PEOPLE } from './plazaPeople.js';

const CITY_STADIUMS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];
interface Box { x: number; z: number; width: number; depth: number }
const overlaps = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2;

describe.each(CITY_STADIUMS)('%s square stalls', id => {
  const { layout } = getStadium(id), district = layout.cityDistrict!;

  it('stand inside the square, clear of buildings, the pub and the photo spot', () => {
    const { square } = district;
    for (const stall of PLAZA_STALLS) {
      expect(Math.abs(stall.x - square.x) + stall.width / 2).toBeLessThan(square.width / 2);
      expect(Math.abs(stall.z - square.z) + stall.depth / 2).toBeLessThan(square.depth / 2);
      for (const solid of [...district.buildings, district.pubDoor]) expect(overlaps(stall, solid), stall.id).toBe(false);
      expect(Math.hypot(stall.x - MEMORY_SPOT.x, stall.z - MEMORY_SPOT.z)).toBeGreaterThan(10);
    }
    expect(overlaps(FOOD_TRUCK, MERCH_STALL)).toBe(false);
  });

  it('block walking through them but leave each counter and the walk between them open', () => {
    for (const stall of PLAZA_STALLS) {
      expect(isWalkable(stall.x, stall.z, layout), stall.id).toBe(false);
      const counter = stallCounter(stall);
      expect(isWalkable(counter.x, counter.z, layout), stall.id).toBe(true);
    }
    // Straight out of the tunnel to the waterfront, on the centre line and at both tunnel edges.
    const reach = layout.tunnel.width / 2 - layout.tunnel.wall - PLAYER_RADIUS;
    for (const x of [layout.tunnel.x - reach, layout.tunnel.x, layout.tunnel.x + reach]) {
      for (let z = 24; z < 58; z += 0.1) expect(canStepBetween(x, z, x, z + 0.1, layout), `x ${x} z ${z}`).toBe(true);
    }
  });

  it('leave open the straight lines fans already walk across the square', () => {
    const c = layout.tunnel.x, door = district.pubDoor.door;
    const lines: [number, number, number, number][] = [
      // Tunnel mouth to the pub door, as in the travel tests.
      [c, 30, door.x - 0.6, door.z], [c, 30, door.x - 7, door.z],
      // Centre of the square to the shop fronts and across between them.
      [c, 40, -16, 36], [-16, 36, 16, 40], [c, 40, 16, 40], [c, 36, -16, 36], [c, 36, -16, 54],
      // Along the right-hand fronts to the gate guide.
      [16, 54, 16, 28.5], [16, 28.5, 7, 28.5],
    ];
    for (const [fromX, fromZ, toX, toZ] of lines) {
      const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.1);
      for (let step = 0; step < steps; step++) {
        const a = step / steps, b = (step + 1) / steps;
        expect(canStepBetween(fromX + (toX - fromX) * a, fromZ + (toZ - fromZ) * a, fromX + (toX - fromX) * b, fromZ + (toZ - fromZ) * b, layout),
          [fromX, fromZ, toX, toZ].join(' ')).toBe(true);
      }
    }
  });

  it('keep clear of staff and of the corners passers-by walk round', () => {
    const config = getStadiumAtmosphere(id)!;
    const points = [...config.staff, ...PLAZA_PEOPLE.flatMap(person => person.stops.flatMap(stop => [stop, ...stop.via ?? []]))];
    for (const stall of PLAZA_STALLS) for (const point of points) {
      const clear = Math.abs(point.x - stall.x) >= stall.width / 2 + 0.5 || Math.abs(point.z - stall.z) >= stall.depth / 2 + 0.5;
      expect(clear, `${stall.id} at ${point.x},${point.z}`).toBe(true);
    }
  });
});

describe('ordering reach', () => {
  it('finds the stall whose counter the fan stands at, and none from the middle of the square', () => {
    for (const stall of PLAZA_STALLS) {
      const counter = stallCounter(stall);
      expect(plazaStallNear(counter.x, counter.z)?.id).toBe(stall.id);
      expect(plazaStallNear(counter.x + stall.facing * (STALL_REACH + 0.1), counter.z)?.id).not.toBe(stall.id);
    }
    expect(plazaStallNear(2.45, 50)).toBeUndefined();
  });

  it('offers the pitch a fan walks past down the middle of the walk, but nothing from behind a pitch', () => {
    const { tunnel } = getStadium('anfield').layout;
    expect(plazaStallNear(tunnel.x, MERCH_STALL.z - 1.5)?.id).toBe('stall');
    expect(plazaStallNear(tunnel.x, FOOD_TRUCK.z + 2.5)?.id).toBe('truck');
    expect(plazaStallNear(FOOD_TRUCK.x - FOOD_TRUCK.width / 2 - 0.5, FOOD_TRUCK.z)).toBeUndefined();
    expect(plazaStallNear(MERCH_STALL.x + MERCH_STALL.width / 2 + 1, MERCH_STALL.z)).toBeUndefined();
  });

  it('faces both counters onto the walk from the tunnel, on opposite sides', () => {
    const { tunnel } = getStadium('anfield').layout;
    expect(FOOD_TRUCK.x).toBeLessThan(tunnel.x);
    expect(FOOD_TRUCK.facing).toBe(1);
    expect(MERCH_STALL.x).toBeGreaterThan(tunnel.x);
    expect(MERCH_STALL.facing).toBe(-1);
    // The two fronts stand the same distance from the centre line, a walk as wide as the tunnel.
    const truckFront = FOOD_TRUCK.x + FOOD_TRUCK.width / 2, stallFront = MERCH_STALL.x - MERCH_STALL.width / 2;
    expect(tunnel.x - truckFront).toBeCloseTo(stallFront - tunnel.x);
    expect(stallFront - truckFront).toBeGreaterThanOrEqual(tunnel.width);
  });
});
