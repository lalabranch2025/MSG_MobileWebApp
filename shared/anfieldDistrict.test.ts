import { describe, expect, it } from 'vitest';
import { ANFIELD_DISTRICT } from './anfieldDistrict.js';
import { MANCHESTER_DISTRICT } from './manchesterDistrict.js';
import { LONDON_DISTRICT } from './londonDistrict.js';
import { groundHeight, isWalkable, moveWithinWorld, SPRINT_SPEED } from './movement.js';
import { getStadium, LEGACY_LAYOUT, type StadiumLayout } from './stadiums.js';
import { spawnPosition } from './northEnd.js';

type Point = { x: number; z: number };
const anfield = getStadium('anfield').layout;

function walkRoute(start: Point, points: Point[], layout: StadiumLayout) {
  let position = { ...start }, largestError = 0;
  for (const point of points) {
    const steps = Math.max(1, Math.ceil(Math.hypot(point.x - position.x, point.z - position.z) / (SPRINT_SPEED / 60)));
    const dx = (point.x - position.x) / steps, dz = (point.z - position.z) / steps;
    for (let step = 0; step < steps; step++) {
      const next = moveWithinWorld(position.x, position.z, dx, dz, layout);
      largestError = Math.max(largestError, Math.hypot(next.x - position.x - dx, next.z - position.z - dz));
      position = next;
    }
  }
  expect(largestError).toBeLessThan(1e-7);
  expect(position.x).toBeCloseTo(points.at(-1)!.x, 7);
  expect(position.z).toBeCloseTo(points.at(-1)!.z, 7);
  return position;
}

describe.each([
  { stadiumId: 'anfield', district: ANFIELD_DISTRICT },
  { stadiumId: 'old-trafford', district: MANCHESTER_DISTRICT },
  { stadiumId: 'emirates', district: LONDON_DISTRICT },
])('$stadiumId city district', ({ stadiumId, district }) => {
  const layout = getStadium(stadiumId).layout;
  it('lets every existing tunnel spawn walk to both streets and the waterfront, then back into the stadium', () => {
    for (let slot = 0; slot < 24; slot++) {
      const start = layout.spawnPosition(slot);
      expect(start).toEqual(spawnPosition(slot));
      expect(layout.insideTunnel(start.x, start.z)).toBe(true);
      const finish = walkRoute(start, [
        { x: 2.45, z: start.z }, { x: 2.45, z: 28 },
        { x: -16, z: 28 }, { x: -16, z: 36 }, { x: -16, z: 47 },
        { x: 17, z: 47 }, { x: 17, z: 37 }, { x: 17, z: 62 },
        { x: -16, z: 62 }, { x: 2.45, z: 62 }, { x: 2.45, z: -5 },
      ], layout);
      expect(groundHeight(finish.x, finish.z, layout)).toBe(0);
    }
  });

  it('keeps buildings solid even when a long movement crosses their full footprint', () => {
    for (const building of district.buildings) {
      const direction = Math.sign(building.x - district.square.x);
      expect(isWalkable(building.x, building.z, layout)).toBe(false);
      const stopped = moveWithinWorld(district.square.x, building.z, direction * 50, 0, layout);
      expect(direction * (stopped.x - building.x)).toBeLessThan(-building.width / 2);
      expect(isWalkable(stopped.x, stopped.z, layout)).toBe(true);
      const again = moveWithinWorld(stopped.x, stopped.z, direction * SPRINT_SPEED, 0, layout);
      expect(Math.abs(again.x - stopped.x)).toBeLessThan(0.11);
    }
  });

  it('stops at visible walls and rails instead of entering water or the stand backs', () => {
    // An enclosed approach is bounded by the extended tunnel's inner wall faces.
    const inner = layout.tunnel.width / 2 - layout.tunnel.wall;
    const [entryLeft, entryRight] = district.enclosedApproach
      ? [layout.tunnel.x - inner, layout.tunnel.x + inner] : [-0.1, 5];
    const approaches = [
      { x: 2.45, z: 62, dx: 0, dz: 50, axis: 'z' as const, limit: 65, direction: 1 },
      { x: 2.45, z: 47, dx: 50, dz: 0, axis: 'x' as const, limit: 34.45, direction: 1 },
      { x: 2.45, z: 47, dx: -50, dz: 0, axis: 'x' as const, limit: -29.55, direction: -1 },
      { x: -10, z: 27, dx: 0, dz: -20, axis: 'z' as const, limit: 25, direction: -1 },
      { x: 10, z: 27, dx: 0, dz: -20, axis: 'z' as const, limit: 25, direction: -1 },
      { x: 2.45, z: 20, dx: 20, dz: 0, axis: 'x' as const, limit: entryRight, direction: 1 },
      { x: 2.45, z: 20, dx: -20, dz: 0, axis: 'x' as const, limit: entryLeft, direction: -1 },
    ];
    for (const route of approaches) {
      const stopped = moveWithinWorld(route.x, route.z, route.dx, route.dz, layout);
      expect(route.direction * (stopped[route.axis] - route.limit)).toBeLessThan(-0.3);
      expect(isWalkable(stopped.x, stopped.z, layout)).toBe(true);
    }
    for (const point of [{ x: 2.45, z: 66 }, { x: -30, z: 47 }, { x: 35, z: 47 }, { x: 9, z: 20 }]) {
      expect(isWalkable(point.x, point.z, layout)).toBe(false);
    }
  });

  it('uses the selected city district while keeping direct admission inside the stadium', () => {
    expect(layout.cityDistrict).toBe(district);
    expect(layout.worldLimits.maxZ).toBe(65);
    for (let slot = 0; slot < layout.terraceSpawnCount; slot++) {
      const point = layout.terraceSpawn(slot);
      expect(point.z).toBeLessThan(layout.tunnel.frontZ);
      expect(isWalkable(point.x, point.z, layout)).toBe(true);
    }
  });
});

describe.each([
  { stadiumId: 'anfield', district: ANFIELD_DISTRICT },
  { stadiumId: 'old-trafford', district: MANCHESTER_DISTRICT },
  { stadiumId: 'emirates', district: LONDON_DISTRICT },
])('$stadiumId entrance buildings', ({ stadiumId, district }) => {
  const layout = getStadium(stadiumId).layout;
  const front = district.square.z - district.square.depth / 2;

  it('carries the tunnel on to the square and replaces the open approach rails', () => {
    expect(district.enclosedApproach).toBe(true);
    expect(layout.tunnel.backZ).toBe(front);
    expect(district.barriers.map(barrier => barrier.id)).not.toContain('approach-left');
    // The whole covered approach stays one tunnel-wide walkway.
    for (let z = 13; z <= 25; z += 0.5) {
      expect(isWalkable(layout.tunnel.x - 2.5, z, layout)).toBe(true);
      expect(isWalkable(layout.tunnel.x + 2.5, z, layout)).toBe(true);
    }
  });

  it('fills the ground between the stands and the square without taking walkable space', () => {
    expectSolidEntrance(layout, front);
    // The square's front edge and the deck's back edge remain open up to the walls.
    for (const x of [-25, -8, -3, 8, 13, 30]) expect(isWalkable(x, front + 0.4, layout)).toBe(true);
  });
});

function expectSolidEntrance(layout: StadiumLayout, front: number) {
  const buildings = layout.entranceBuildings!;
  expect(buildings.length).toBeGreaterThan(0);
  for (const building of buildings) {
    expect(isWalkable(building.x, building.z, layout)).toBe(false);
    // From the square, the deck, the apron and the tunnel a walker stops at the wall, not inside it.
    const sides = [
      { from: { x: building.x, z: front + 2 }, dz: -10, wall: building.z + building.depth / 2 },
      { from: { x: building.x, z: 6.5 }, dz: 10, wall: building.z - building.depth / 2 },
      { from: { x: building.x, z: 11 }, dz: 10, wall: building.z - building.depth / 2 },
      { from: { x: building.x, z: 2 }, dz: 10, wall: building.z - building.depth / 2 },
    ];
    for (const { from, dz, wall } of sides) {
      if (!isWalkable(from.x, from.z, layout) || Math.abs(wall - from.z) > 3) continue;
      const stopped = moveWithinWorld(from.x, from.z, 0, dz, layout);
      expect(Math.abs(stopped.z - wall)).toBeGreaterThanOrEqual(0.33 - 1e-6);
    }
  }
  for (const x of [-9, -3, 8, 10]) expect(isWalkable(x, 7.75, layout)).toBe(true);
}

describe('Tottenham entrance buildings', () => {
  const tottenham = getStadium('tottenham').layout;

  it('closes the ground behind the stands and the dead-end tunnel without moving its boundary', () => {
    expect(tottenham.tunnel.backZ).toBe(13.4);
    expect(tottenham.entranceBuildings!.map(building => building.id)).toContain('tunnel-end');
    expectSolidEntrance(tottenham, 25);
    // The tunnel still stops walkers where it always did.
    expect(isWalkable(tottenham.tunnel.x, 12.7, tottenham)).toBe(true);
    expect(moveWithinWorld(tottenham.tunnel.x, 12, 0, 5, tottenham).z).toBeLessThanOrEqual(tottenham.worldLimits.maxZ);
  });
});

describe('existing grounds outside the city expansion', () => {
  it('preserves Tottenham and North End boundaries and the existing seat identities', () => {
    const tottenham = getStadium('tottenham').layout;
    expect(anfield.cityDistrict).toBe(ANFIELD_DISTRICT);
    expect(tottenham.cityDistrict).toBeUndefined();
    expect(LEGACY_LAYOUT.cityDistrict).toBeUndefined();
    expect(getStadium('north-end').layout).toBe(LEGACY_LAYOUT);
    expect(anfield.worldLimits.maxZ).toBe(65);
    expect(tottenham.worldLimits.maxZ).toBe(22);
    expect(anfield.seats).toHaveLength(4351);
    expect(tottenham.seats).toHaveLength(4782);
    expect(getStadium('old-trafford').layout.seats).toHaveLength(4378);
    expect(getStadium('emirates').layout.seats).toHaveLength(4765);
    for (const layout of [tottenham, LEGACY_LAYOUT]) {
      for (const point of [{ x: 2.45, z: 20 }, { x: 2.45, z: 45 }, { x: 2.45, z: 62 }]) {
        expect(isWalkable(point.x, point.z, layout)).toBe(false);
      }
    }
  });
});
