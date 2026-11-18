import { describe, expect, it } from 'vitest';
import { isWalkable, moveWithinWorld } from './movement.js';
import { CHEER_STANDS, CHEER_ZONE, TUNNEL, inCheerZone, insideTunnel, spawnPosition } from './northEnd.js';
import { PLAYABLE_STADIUMS } from './stadiums.js';
import { isSeatReachable } from './seats.js';

describe('stadium walkout', () => {
  it('shares legal movement, unique seats and relocated screen collisions across club stadiums', () => {
    for (const stadium of PLAYABLE_STADIUMS) {
      const layout = stadium.layout;
      expect(layout.seats).toHaveLength(52);
      expect(new Set(layout.seats.map(seat => seat.id)).size).toBe(52);
      expect(new Set(layout.seats.map(seat => seat.label)).size).toBe(52);
      const first = layout.terraceSpawn(0), second = layout.terraceSpawn(1);
      expect(isWalkable(first.x, first.z, layout)).toBe(true);
      expect(isWalkable(second.x, second.z, layout)).toBe(true);
      expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeLessThan(2);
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
  it('opens continuous routes across the field and below the suspended screen while blocking supports and stands', () => {
    for (const stadium of PLAYABLE_STADIUMS) {
      const { layout } = stadium;
      const { field, board, worldLimits: bounds } = layout;
      expect(field).toBeDefined();
      const f = field!;
      for (const point of layout.walkBoundary!) expect(layout.insideGround(point.x, point.z)).toBe(true);
      expect(board.x).toBe(f.centerX);
      expect(board.z).toBe(f.centerZ);
      expect(board.width / board.height).toBeCloseTo(16 / 9);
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
      walk(f.centerX, f.centerZ);
      walk(bounds.minX + 0.5, f.centerZ);
      walk(bounds.minX + 0.5, bounds.minZ + 0.5);
      walk(bounds.maxX - 0.5, bounds.minZ + 0.5);
      walk(bounds.maxX - 0.5, f.centerZ);
      walk(f.centerX, f.centerZ);
      expect(isWalkable(bounds.minX - 0.01, f.centerZ, layout)).toBe(false);
      expect(isWalkable(bounds.maxX + 0.01, f.centerZ, layout)).toBe(false);
      expect(isWalkable(f.centerX, bounds.minZ - 0.01, layout)).toBe(false);
      expect(isWalkable(bounds.maxX - 1, 2.01, layout)).toBe(false);
      for (const xSide of [-1, 1]) {
        for (const zSide of [-1, 1]) {
          const x = board.x + xSide * (board.width / 2 - board.supportInset!);
          const z = board.z + zSide * (board.depth! / 2 - board.supportInset!);
          expect(isWalkable(x, z, layout)).toBe(false);
          expect(isWalkable(x + 1, z, layout)).toBe(true);
        }
        for (const z of [f.nearZ, f.farZ]) {
          expect(isWalkable(f.centerX + xSide * 3.66, z, layout)).toBe(false);
        }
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
