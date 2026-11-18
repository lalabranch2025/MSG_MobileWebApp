import { describe, expect, it } from 'vitest';
import { canStepBetween, groundHeight, isWalkable, moveWithinWorld } from './movement.js';
import { CHEER_STANDS, CHEER_ZONE, TUNNEL, inCheerZone, insideTunnel, spawnPosition } from './northEnd.js';
import { PLAYABLE_STADIUMS } from './stadiums.js';
import { isSeatReachable, nearestAvailableSeat } from './seats.js';
import { terracePoint } from './terraces.js';

describe('stadium walkout', () => {
  it('shares legal movement, unique seats and relocated screen collisions across club stadiums', () => {
    for (const stadium of PLAYABLE_STADIUMS) {
      const layout = stadium.layout;
      expect(layout.seats.length).toBeGreaterThan(3000);
      expect(new Set(layout.seats.map(seat => seat.id)).size).toBe(layout.seats.length);
      expect(new Set(layout.seats.map(seat => seat.label)).size).toBe(layout.seats.length);
      const first = layout.terraceSpawn(0), second = layout.terraceSpawn(1);
      expect(isWalkable(first.x, first.z, layout)).toBe(true);
      expect(isWalkable(second.x, second.z, layout)).toBe(true);
      expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeLessThan(2);
      const firstSeat = nearestAvailableSeat(first.x, first.z, new Set(), layout.seats)!;
      const secondSeat = nearestAvailableSeat(second.x, second.z, new Set([firstSeat.id]), layout.seats)!;
      expect(Math.hypot(firstSeat.x - secondSeat.x, firstSeat.z - secondSeat.z)).toBeLessThan(2);
      expect(layout.seats.filter(seat => isSeatReachable(seat, first.x, first.z)).length).toBeGreaterThan(1);
      expect(isWalkable(layout.board.x, layout.board.z, layout)).toBe(true);
      expect(isWalkable(2.45, -6.22, layout)).toBe(true);
      expect(isWalkable(-2.77, -0.85, layout)).toBe(true);
      expect(isWalkable(0, -15, layout)).toBe(true);
      const wallX = layout.tunnel.x - (layout.tunnel.width - layout.tunnel.wall) / 2;
      expect(layout.insideTunnel(layout.tunnel.x, layout.tunnel.frontZ - 0.1)).toBe(false);
      expect(isWalkable(wallX, layout.tunnel.frontZ - 0.8, layout)).toBe(true);
      expect(isWalkable(wallX, layout.tunnel.frontZ + 0.5, layout)).toBe(false);
      expect(layout.gatePosts).toHaveLength(2);
      for (const post of layout.gatePosts!) {
        expect(isWalkable(post.x, post.z - post.depth / 2, layout)).toBe(false);
        expect(isWalkable(post.x, post.z, layout)).toBe(false);
      }
      const direct = Array.from({ length: layout.terraceSpawnCount }, (_, slot) => layout.terraceSpawn(slot));
      expect(direct).toHaveLength(20);
      for (const [index, point] of direct.entries()) {
        expect(isWalkable(point.x, point.z, layout)).toBe(true);
        expect(point.z).toBeLessThan(layout.tunnel.frontZ);
        for (const other of direct.slice(index + 1)) {
          expect(Math.hypot(point.x - other.x, point.z - other.z)).toBeGreaterThanOrEqual(0.78);
        }
      }
      for (let slot = 0; slot < 24; slot++) {
        const spawn = layout.spawnPosition(slot);
        expect(isWalkable(spawn.x, spawn.z, layout)).toBe(true);
        expect(layout.insideTunnel(spawn.x, spawn.z)).toBe(true);
        let current = spawn;
        while (current.z > layout.cheerZone.z) {
          const next = moveWithinWorld(current.x, current.z, 0, -0.1, layout);
          expect(next.z).toBeLessThan(current.z);
          current = next;
        }
        expect(layout.inCheerZone(current.x, current.z)).toBe(true);
      }
    }
  });
  it('opens continuous routes below the suspended screen and former posts while blocking goalposts and exterior boundaries', () => {
    for (const stadium of PLAYABLE_STADIUMS) {
      const { layout } = stadium;
      const { field, board, worldLimits: bounds } = layout;
      expect(field).toBeDefined();
      const f = field!;
      for (const point of layout.walkBoundary!) expect(layout.insideGround(point.x, point.z)).toBe(true);
      expect(board.x).toBe(f.centerX);
      expect(board.z).toBe(f.centerZ);
      expect(board.width / board.height).toBeCloseTo(16 / 9);
      expect(board.mount).toBe('suspended');
      expect(board.centerY - board.height / 2).toBeGreaterThan(2);
      let position = { x: f.centerX, z: layout.spawnPosition(0).z };
      const walk = (x: number, z: number) => {
        const steps = Math.ceil(Math.hypot(x - position.x, z - position.z) / 0.1);
        const dx = (x - position.x) / steps, dz = (z - position.z) / steps;
        for (let step = 0; step < steps; step++) {
          const next = moveWithinWorld(position.x, position.z, dx, dz, layout);
          expect(next.x).toBeCloseTo(position.x + dx, 8);
          expect(next.z).toBeCloseTo(position.z + dz, 8);
          position = next;
        }
      };
      walk(f.centerX, -5);
      walk(f.centerX + 5, -5);
      walk(f.centerX + 5, f.nearZ - 3);
      walk(f.centerX, f.nearZ - 3);
      walk(f.centerX, f.centerZ);
      const left = f.centerX - f.width / 2 - 3, right = f.centerX + f.width / 2 + 3, back = f.farZ - 3;
      walk(left, f.centerZ);
      walk(left, back);
      walk(right, back);
      walk(right, f.centerZ);
      walk(f.centerX, f.centerZ);
      expect(isWalkable(bounds.minX - 0.01, f.centerZ, layout)).toBe(false);
      expect(isWalkable(bounds.maxX + 0.01, f.centerZ, layout)).toBe(false);
      expect(isWalkable(f.centerX, bounds.minZ - 0.01, layout)).toBe(false);
      expect(isWalkable(bounds.maxX + 1, 2.01, layout)).toBe(false);
      for (const xSide of [-1, 1]) {
        for (const zSide of [-1, 1]) {
          const x = board.x + xSide * 19;
          const z = board.z + zSide * 19;
          expect(isWalkable(x, z, layout)).toBe(true);
          expect(isWalkable(x + 1, z, layout)).toBe(true);
          const through = moveWithinWorld(x - 1, z, 2, 0, layout);
          expect(through.x).toBeCloseTo(x + 1, 6);
        }
        for (const z of [f.nearZ, f.farZ]) {
          expect(isWalkable(f.centerX + xSide * 3.66, z, layout)).toBe(false);
        }
      }
    }
  });
  it('keeps the photo and meeting markings level, traversable and outside the central entrance lane', () => {
    for (const { layout } of PLAYABLE_STADIUMS) {
      expect(layout.plaza).toBeDefined();
      for (const zone of Object.values(layout.plaza!)) {
        expect(Math.abs(zone.x - layout.tunnel.x) - zone.radius).toBeGreaterThan(2);
        for (let direction = 0; direction < 12; direction++) {
          const angle = direction * Math.PI / 6;
          const x = zone.x + Math.cos(angle) * zone.radius;
          const z = zone.z + Math.sin(angle) * zone.radius;
          expect(isWalkable(x, z, layout)).toBe(true);
          expect(groundHeight(x, z, layout)).toBe(0);
          const next = moveWithinWorld(x, z, zone.x - x, zone.z - z, layout);
          expect(next.x).toBeCloseTo(zone.x, 6);
          expect(next.z).toBeCloseTo(zone.z, 6);
        }
      }
      for (const offset of [-2, 0, 2]) {
        const route = moveWithinWorld(layout.tunnel.x + offset, layout.tunnel.frontZ - 0.8,
          0, -9 - layout.tunnel.frontZ + 0.8, layout);
        expect(route.z).toBeCloseTo(-9, 6);
      }
    }
  });
  it('connects all five stands by stairs, keeps row aisles open and prevents falls through side walls', () => {
    for (const { layout } of PLAYABLE_STADIUMS) {
      expect(layout.terraces).toHaveLength(5);
      expect(layout.cheerStands).toEqual([]);
      expect(layout.benches).toEqual([]);
      for (const terrace of layout.terraces!) {
        let current = terracePoint(terrace, 0, -0.2);
        const walkTo = (u: number, d: number) => {
          const target = terracePoint(terrace, u, d);
          const steps = Math.ceil(Math.hypot(target.x - current.x, target.z - current.z) / 0.08);
          const dx = (target.x - current.x) / steps, dz = (target.z - current.z) / steps;
          let maximumStepError = 0;
          for (let index = 0; index < steps; index++) {
            const next = moveWithinWorld(current.x, current.z, dx, dz, layout);
            maximumStepError = Math.max(maximumStepError,
              Math.abs(next.x - current.x - dx), Math.abs(next.z - current.z - dz));
            current = next;
          }
          // Check every sampled step without creating an assertion object for each axis.
          expect(maximumStepError).toBeLessThan(0.0000005);
          expect(Math.hypot(current.x - target.x, current.z - target.z)).toBeLessThan(0.000001);
        };
        for (let row = 0; row < terrace.rows; row++) {
          walkTo(0, row * terrace.rowDepth + 0.3);
          const seat = layout.seats.find(candidate => candidate.terraceId === terrace.id && candidate.row === row)!;
          const u = (seat.column! - (terrace.columns - 1) / 2) * terrace.columnSpacing;
          walkTo(u, row * terrace.rowDepth + 0.3);
          expect(groundHeight(current.x, current.z, layout)).toBeCloseTo(seat.floorY!, 6);
          expect(isSeatReachable(seat, current.x, current.z, groundHeight(current.x, current.z, layout))).toBe(true);
          expect(isWalkable(seat.x, seat.z, layout)).toBe(false);
          walkTo(0, row * terrace.rowDepth + 0.3);
        }
        walkTo(0, terrace.rows * terrace.rowDepth - 0.4);
        const beyond = terracePoint(terrace, 0, terrace.rows * terrace.rowDepth + 0.1);
        expect(canStepBetween(current.x, current.z, beyond.x, beyond.z, layout)).toBe(false);
        walkTo(0, -0.2);
        expect(groundHeight(current.x, current.z, layout)).toBe(0);
        const highEdge = terracePoint(terrace, terrace.width / 2, 5 * terrace.rowDepth);
        expect(isWalkable(highEdge.x, highEdge.z, layout)).toBe(false);
      }
    }
  });

  it('only reaches seats on the same tier and leaves a usable approach for every chair', () => {
    for (const { layout } of PLAYABLE_STADIUMS) {
      for (const seat of layout.seats) {
        const terrace = layout.terraces!.find(candidate => candidate.id === seat.terraceId)!;
        const u = (seat.column! - (terrace.columns - 1) / 2) * terrace.columnSpacing;
        const approach = terracePoint(terrace, u, seat.row! * terrace.rowDepth + 0.3);
        const floor = groundHeight(approach.x, approach.z, layout);
        expect(isWalkable(approach.x, approach.z, layout)).toBe(true);
        expect(isSeatReachable(seat, approach.x, approach.z, floor)).toBe(true);
        expect(isSeatReachable(seat, approach.x, approach.z, floor - terrace.rise)).toBe(false);
      }
    }
  });

  it('gives every tunnel spawn a continuous walk into the cheering bay', () => {
    const slots = Array.from({ length: 24 }, (_, index) => spawnPosition(index));
    expect(new Set(slots.map(p => p.x + ',' + p.z)).size).toBe(slots.length);
    for (const point of slots) {
      expect(insideTunnel(point.x, point.z)).toBe(true);
      expect(isWalkable(point.x, point.z)).toBe(true);
      let current = point;
      while (current.z > CHEER_ZONE.z) {
        const next = moveWithinWorld(current.x, current.z, 0, -0.1);
        expect(next.z).toBeLessThan(current.z);
        current = next;
      }
      expect(inCheerZone(current.x, current.z)).toBe(true);
    }
  });

  it('blocks tunnel walls, the end of the platform and both seat banks', () => {
    for (const side of [-1, 1]) {
      const wallX = TUNNEL.x + side * (TUNNEL.width - TUNNEL.wall) / 2;
      expect(isWalkable(wallX, TUNNEL.frontZ + 0.5)).toBe(false);
      expect(isWalkable(wallX + side, TUNNEL.backZ - 1)).toBe(false);
    }
    expect(isWalkable(TUNNEL.x, TUNNEL.backZ)).toBe(false);
    for (const stand of CHEER_STANDS) expect(isWalkable(stand.x, stand.z)).toBe(false);
  });
});
