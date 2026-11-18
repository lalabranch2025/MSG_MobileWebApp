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
      expect(isWalkable(layout.board.x, layout.board.z, layout)).toBe(false);
      expect(isWalkable(2.45, -6.22, layout)).toBe(true);
      expect(isWalkable(-2.77, -0.85, layout)).toBe(true);
      expect(isWalkable(0, -15, layout)).toBe(false);
      const wallX = layout.tunnel.x - (layout.tunnel.width - layout.tunnel.wall) / 2;
      expect(layout.insideTunnel(layout.tunnel.x, layout.tunnel.frontZ - 0.1)).toBe(false);
      expect(isWalkable(wallX, layout.tunnel.frontZ - 0.5, layout)).toBe(true);
      expect(isWalkable(wallX, layout.tunnel.frontZ + 0.5, layout)).toBe(false);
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
