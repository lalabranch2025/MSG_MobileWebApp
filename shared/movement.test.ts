import { describe, expect, it } from 'vitest';
import { isWalkable, moveWithinWorld } from './movement.js';
import { CHEER_STANDS, CHEER_ZONE, TUNNEL, inCheerZone, insideTunnel, spawnPosition } from './northEnd.js';

describe('stadium walkout', () => {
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
