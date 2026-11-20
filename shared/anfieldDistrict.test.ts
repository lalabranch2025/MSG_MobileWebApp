import { describe, expect, it } from 'vitest';
import { ANFIELD_DISTRICT } from './anfieldDistrict.js';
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

describe('Anfield city district', () => {
  it('lets every existing tunnel spawn walk to both streets and the waterfront, then back into the stadium', () => {
    for (let slot = 0; slot < 24; slot++) {
      const start = anfield.spawnPosition(slot);
      expect(start).toEqual(spawnPosition(slot));
      expect(anfield.insideTunnel(start.x, start.z)).toBe(true);
      const finish = walkRoute(start, [
        { x: 2.45, z: start.z }, { x: 2.45, z: 28 },
        { x: -16, z: 28 }, { x: -16, z: 36 }, { x: -16, z: 47 },
        { x: 17, z: 47 }, { x: 17, z: 37 }, { x: 17, z: 62 },
        { x: -16, z: 62 }, { x: 2.45, z: 62 }, { x: 2.45, z: -5 },
      ], anfield);
      expect(groundHeight(finish.x, finish.z, anfield)).toBe(0);
    }
  });

  it('keeps buildings solid even when a long movement crosses their full footprint', () => {
    for (const building of ANFIELD_DISTRICT.buildings) {
      const direction = Math.sign(building.x - ANFIELD_DISTRICT.square.x);
      expect(isWalkable(building.x, building.z, anfield)).toBe(false);
      const stopped = moveWithinWorld(ANFIELD_DISTRICT.square.x, building.z, direction * 50, 0, anfield);
      expect(direction * (stopped.x - building.x)).toBeLessThan(-building.width / 2);
      expect(isWalkable(stopped.x, stopped.z, anfield)).toBe(true);
      const again = moveWithinWorld(stopped.x, stopped.z, direction * SPRINT_SPEED, 0, anfield);
      expect(Math.abs(again.x - stopped.x)).toBeLessThan(0.11);
    }
  });

  it('stops at visible waterfront, side and front rails instead of entering water or the stand backs', () => {
    const approaches = [
      { x: 2.45, z: 62, dx: 0, dz: 50, axis: 'z' as const, limit: 65, direction: 1 },
      { x: 2.45, z: 47, dx: 50, dz: 0, axis: 'x' as const, limit: 34.45, direction: 1 },
      { x: 2.45, z: 47, dx: -50, dz: 0, axis: 'x' as const, limit: -29.55, direction: -1 },
      { x: -10, z: 27, dx: 0, dz: -20, axis: 'z' as const, limit: 25, direction: -1 },
      { x: 10, z: 27, dx: 0, dz: -20, axis: 'z' as const, limit: 25, direction: -1 },
      { x: 2.45, z: 20, dx: 20, dz: 0, axis: 'x' as const, limit: 5, direction: 1 },
      { x: 2.45, z: 20, dx: -20, dz: 0, axis: 'x' as const, limit: -0.1, direction: -1 },
    ];
    for (const route of approaches) {
      const stopped = moveWithinWorld(route.x, route.z, route.dx, route.dz, anfield);
      expect(route.direction * (stopped[route.axis] - route.limit)).toBeLessThan(-0.3);
      expect(isWalkable(stopped.x, stopped.z, anfield)).toBe(true);
    }
    for (const point of [{ x: 2.45, z: 66 }, { x: -30, z: 47 }, { x: 35, z: 47 }, { x: 9, z: 20 }]) {
      expect(isWalkable(point.x, point.z, anfield)).toBe(false);
    }
  });

  it('only expands Anfield and leaves other grounds, direct admission and all seat identities intact', () => {
    const tottenham = getStadium('tottenham').layout;
    expect(anfield.cityDistrict).toBe(ANFIELD_DISTRICT);
    expect(tottenham.cityDistrict).toBeUndefined();
    expect(LEGACY_LAYOUT.cityDistrict).toBeUndefined();
    expect(getStadium('north-end').layout).toBe(LEGACY_LAYOUT);
    expect(anfield.worldLimits.maxZ).toBe(65);
    expect(tottenham.worldLimits.maxZ).toBe(22);
    expect(anfield.seats).toHaveLength(4351);
    expect(tottenham.seats).toHaveLength(4782);
    for (const layout of [tottenham, LEGACY_LAYOUT]) {
      for (const point of [{ x: 2.45, z: 20 }, { x: 2.45, z: 45 }, { x: 2.45, z: 62 }]) {
        expect(isWalkable(point.x, point.z, layout)).toBe(false);
      }
    }
    for (let slot = 0; slot < anfield.terraceSpawnCount; slot++) {
      const point = anfield.terraceSpawn(slot);
      expect(point.z).toBeLessThan(anfield.tunnel.frontZ);
      expect(isWalkable(point.x, point.z, anfield)).toBe(true);
    }
  });

});
