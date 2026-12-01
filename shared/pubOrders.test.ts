import { describe, expect, it } from 'vitest';
import { isWalkable } from './movement.js';
import { MERCH_SHELF, PUB, PUB_LAYOUT, SHELF_FRONT } from './pub.js';
import { tableFootprint } from './venues.js';

describe('pub merchandise shelf', () => {
  const shelf = PUB.furniture.find(item => item.id === MERCH_SHELF)!, front = PUB.zones.find(zone => zone.label === SHELF_FRONT)!;

  it('stands against the south wall as a solid, clear of the door and the tables', () => {
    expect(isWalkable(shelf.x, shelf.z, PUB_LAYOUT)).toBe(false);
    expect(shelf.z + shelf.depth / 2).toBeLessThanOrEqual(PUB.room.maxZ);
    expect(shelf.x - shelf.width / 2).toBeGreaterThan(PUB.door.x + PUB.door.width / 2 + 1);
    for (const table of PUB.tables) {
      const area = tableFootprint(table);
      const apart = Math.abs(area.x - shelf.x) >= (area.width + shelf.width) / 2 + 0.6 || Math.abs(area.z - shelf.z) >= (area.depth + shelf.depth) / 2 + 0.6;
      expect(apart, table.id).toBe(true);
    }
  });

  it('names the walkable ground in front of it', () => {
    for (const x of [front.minX + 0.1, (front.minX + front.maxX) / 2, front.maxX - 0.1]) {
      const z = (front.minZ + front.maxZ) / 2;
      expect(isWalkable(x, z, PUB_LAYOUT)).toBe(true);
      expect(PUB_LAYOUT.locationAt!(x, z)).toBe(SHELF_FRONT);
    }
  });
});
