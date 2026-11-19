import { describe, expect, it } from 'vitest';
import { Box3, Ray, Vector3 } from 'three';
import { SpatialGrid } from './spatialGrid.js';
import { PLAYABLE_STADIUMS } from './stadiums.js';

describe('spatial grid broad phase', () => {
  it('retains points on negative cell and radius boundaries without duplicates', () => {
    const points = [{ x: 4, z: 0 }, { x: -4, z: 0 }, { x: 0, z: -4 }, { x: 0, z: 4 }, { x: 80, z: 80 }];
    const grid = new SpatialGrid(points);
    const indices: number[] = [];
    const visited = grid.forEachNearby(0, 0, 4, (point, index) => {
      if (Math.hypot(point.x, point.z) <= 4) indices.push(index);
    });
    expect(indices.sort()).toEqual([0, 1, 2, 3]);
    expect(visited).toBe(4);
    expect(grid.forEachNearby(200, 200, 2, () => {})).toBe(0);
    expect(grid.forEachNearby(NaN, 0, 1, () => {})).toBe(0);
    expect(grid.forEachNearby(0, 0, -1, () => {})).toBe(0);
    expect(new SpatialGrid([]).forEachNearby(0, 0, 4, () => {})).toBe(0);
  });

  it('preserves camera clearance through actual chair backs at all zoom ranges', () => {
    for (const { layout } of PLAYABLE_STADIUMS) {
      const chairs = layout.seats.map(seat => {
        const sideways = Math.abs(Math.sin(seat.yaw)) > 0.5;
        const x = seat.x - Math.sin(seat.yaw) * 0.20, z = seat.z - Math.cos(seat.yaw) * 0.20;
        const width = sideways ? 0.15 : 0.70, depth = sideways ? 0.70 : 0.15;
        return { x, z, bounds: new Box3(new Vector3(x - width / 2, seat.y - 0.08, z - depth / 2),
          new Vector3(x + width / 2, seat.y + 0.52, z + depth / 2)) };
      });
      const grid = new SpatialGrid(chairs);
      const hit = new Vector3();
      let candidates = 0, exhaustive = 0, mismatches = 0;
      for (let i = 0; i < 120; i++) {
        const seat = layout.seats[i * 37 % layout.seats.length];
        for (const zoom of [0.55, 1, 2.2]) {
          const reach = Math.hypot(4.1, 0.73) / zoom + 1;
          const x = seat.x + Math.sin(i) * 0.4, z = seat.z + Math.cos(i) * 0.4;
          const anchor = new Vector3(x, seat.y + 0.65, z);
          const ray = new Ray(anchor, new Vector3(Math.sin(i), 0.08, Math.cos(i)).normalize());
          let expected = Infinity, actual = Infinity;
          const clearance = (chair: typeof chairs[number]) => {
            if ((chair.x - x) ** 2 + (chair.z - z) ** 2 > reach ** 2 || !ray.intersectBox(chair.bounds, hit)) return Infinity;
            return Math.max(0, anchor.distanceTo(hit) - 0.12);
          };
          for (const chair of chairs) expected = Math.min(expected, clearance(chair));
          candidates += grid.forEachNearby(x, z, reach, chair => { actual = Math.min(actual, clearance(chair)); });
          exhaustive += chairs.length;
          if (actual !== expected) mismatches++;
        }
      }
      expect(mismatches).toBe(0);
      expect(candidates / exhaustive).toBeLessThan(0.08);
    }
  });
});
