import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { canStepBetween, isWalkable } from '../../../../shared/movement';
import { createDecorativeStands, getDecorativeRoofs } from '../stadiums/decorativeStands';

const TIERS: Record<string, { far: number; left: number; right: number }> = {
  anfield: { far: 1, left: 3, right: 2 },
  'old-trafford': { far: 2, left: 3, right: 1 },
  emirates: { far: 3, left: 3, right: 3 },
};

describe.each([...Object.keys(TIERS), 'tottenham'])('%s atmosphere boundaries', id => {
  it('keeps staff, walking loops and stationary groups clear of authored obstacles', () => {
    const stadium = getStadium(id), config = getStadiumAtmosphere(id)!;
    for (const staff of config.staff) expect(isWalkable(staff.x, staff.z, stadium.layout), staff.id).toBe(true);
    for (const route of config.routes) for (let i = 0; i < route.points.length; i++) {
      const a = route.points[i], b = route.points[(i + 1) % route.points.length];
      let previous = a;
      for (let j = 1; j <= 150; j++) {
        const next = { x: a.x + (b.x - a.x) * j / 150, z: a.z + (b.z - a.z) * j / 150 };
        expect(canStepBetween(previous.x, previous.z, next.x, next.z, stadium.layout), route.id).toBe(true);
        previous = next;
      }
    }
    for (let i = 0; i < 12; i++) {
      const p = config.gatherings[i % 4];
      expect(isWalkable(p.x + (Math.floor(i / 4) - 1) * 0.7, p.z + (i % 2 ? 0.4 : -0.4), stadium.layout)).toBe(true);
    }
  });
  it.runIf(id in TIERS)('preserves every playable seat and keeps decorative extension out of the city and gate', () => {
    const stadium = getStadium(id), before = stadium.layout.seats.map(seat => ({ ...seat }));
    const extension = createDecorativeStands(stadium);
    try {
      expect(stadium.layout.seats).toEqual(before);
      expect(extension.tierCounts).toMatchObject(TIERS[id]);
      extension.geometry.computeBoundingBox();
      expect(extension.geometry.boundingBox!.max.z).toBeLessThanOrEqual(22.00001);
      for (const roof of getDecorativeRoofs(stadium).filter(roof => roof.terraceId.startsWith('near')))
        expect(roof.z + roof.depth / 2).toBeLessThanOrEqual(22.00001);
      for (const p of extension.crowdPoints.filter(point => point.z > 0))
        expect(Math.abs(p.x - stadium.layout.tunnel.x)).toBeGreaterThan(10);
      expect(extension.crowdPoints.every(p => !stadium.layout.seatById.has(p.id))).toBe(true);
    } finally { extension.geometry.dispose(); }
  });
});

describe('tottenham crowd without decorative tiers', () => {
  it('keeps its own roof and stands: no added rows, roofs, corners or silhouettes', () => {
    const stadium = getStadium('tottenham');
    expect(getStadiumAtmosphere('tottenham')!.visualStands).toEqual([]);
    const extension = createDecorativeStands(stadium);
    try {
      expect(getDecorativeRoofs(stadium)).toEqual([]);
      expect(extension.crowdPoints).toEqual([]);
      expect(extension.cameraObstructions).toEqual([]);
      expect(extension.geometry.getAttribute('position')).toBeUndefined();
    } finally { extension.geometry.dispose(); }
  });
});
