import { describe, expect, it } from 'vitest';
import { isWalkable } from '../../../../shared/movement';
import { getStadium } from '../../../../shared/stadiums';
import { CHAIR, terraceAt } from '../../../../shared/terraces';
import { crowdDensity, crowdSection } from '../atmosphere/crowdOutfits';
import { SECTION_DENSITY } from '../atmosphere/crowdOutfits';
import {
  cornerBowlFloor, cornerBowlPoint, createCornerStandGeometry, getCornerBowls, getCornerCameraObstructions,
  getCornerFloorAt, getCornerSeats,
} from './cornerStands';
import { getCornerScreens, getDecorativeCornerEdges, getDecorativeRoofs } from './decorativeStands';

const CLUBS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];

describe.each(CLUBS)('%s lower corner seating', id => {
  const stadium = getStadium(id), layout = stadium.layout, field = layout.field!;
  const bowls = getCornerBowls(stadium), seats = getCornerSeats(stadium);

  it('fills all four corners between the side and end stands', () => {
    expect(bowls.map(bowl => bowl.id).sort()).toEqual(['far-left', 'far-right', 'near-left', 'near-right']);
    for (const bowl of bowls) expect(seats.filter(seat => seat.bowl === bowl.id).length, bowl.id).toBeGreaterThan(150);
    expect(new Set(seats.map(seat => seat.id)).size).toBe(seats.length);
  });

  it('meets both neighbouring stands row for row, at their heights', () => {
    for (const bowl of bowls) {
      const side = layout.terraces!.find(terrace => terrace.id === (bowl.side < 0 ? 'left' : 'right'))!;
      const row = bowl.firstRow + 2;
      // At angle 0 the row front lies on the side stand's row front, level with its tread.
      const start = cornerBowlPoint(bowl, 0, row);
      expect(Math.abs(start.x - side.x)).toBeCloseTo(row * side.rowDepth, 5);
      expect(cornerBowlFloor(bowl, 0, row)).toBeCloseTo(0.08 + row * side.rise, 5);
      // A quarter turn round, the same row front lies on the end stand's row front.
      const end = layout.terraces!.find(terrace => terrace.id === (bowl.end === 'far' ? 'far' : bowl.side < 0 ? 'near-left' : 'near-right'))!;
      const finish = cornerBowlPoint(bowl, Math.PI / 2, row);
      expect(Math.abs(finish.z - end.z)).toBeCloseTo(row * end.rowDepth, 5);
      expect(cornerBowlFloor(bowl, Math.PI / 2, row)).toBeCloseTo(0.08 + row * end.rise, 5);
    }
  });

  it('is scenery outside the walking area, clear of every walkable stand and chair', () => {
    for (const seat of seats) {
      expect(isWalkable(seat.x, seat.z, layout), seat.id).toBe(false);
      expect(terraceAt(layout.terraces!, seat.x, seat.z), seat.id).toBeUndefined();
    }
    for (const chair of layout.seats) for (const seat of seats) {
      if (Math.abs(chair.x - seat.x) > 2 || Math.abs(chair.z - seat.z) > 2) continue;
      expect(Math.hypot(chair.x - seat.x, chair.z - seat.z), `${seat.id} / ${chair.id}`).toBeGreaterThan(CHAIR.halfWidth * 2);
    }
  });

  it('spaces chairs along each row without overlaps and stands them on the rows', () => {
    const floorAt = getCornerFloorAt(stadium);
    for (const bowl of bowls) for (let row = 0; row < 40; row++) {
      const line = seats.filter(seat => seat.bowl === bowl.id && seat.row === row);
      for (const [index, seat] of line.entries()) {
        const next = line[index + 1];
        if (next) expect(Math.hypot(next.x - seat.x, next.z - seat.z), seat.id).toBeGreaterThan(CHAIR.halfWidth * 2 + 0.2);
        expect(floorAt(seat.x, seat.z), seat.id).toBeCloseTo(seat.y, 1);
      }
    }
  });

  it('keeps the entrance end clear of the gate and city, and the far end inside the upper corner', () => {
    for (const seat of seats.filter(seat => seat.bowl.startsWith('near-'))) expect(seat.z, seat.id).toBeLessThan(22);
    const edges = getDecorativeCornerEdges(stadium);
    for (const seat of seats.filter(seat => seat.bowl.startsWith('far-'))) {
      const edge = edges.get(seat.bowl)!;
      expect(((seat.x - edge.x) / edge.radiusX) ** 2 + ((seat.z - edge.z) / edge.radiusZ) ** 2, seat.id).toBeLessThan(1);
    }
  });

  it('faces every chair toward the pitch side of its row', () => {
    for (const seat of seats) {
      const toPitch = Math.atan2(field.centerX - seat.x, field.centerZ - seat.z);
      expect(Math.cos(seat.yaw - toPitch), seat.id).toBeGreaterThan(0.3);
    }
  });

  it('fills the corners like the stands next to them, with the home end packed', () => {
    for (const seat of seats) {
      const point = { ...seat };
      expect(crowdSection(point, stadium)).toBe(seat.bowl.startsWith('far-') ? 'home' : 'general');
      expect(crowdDensity(point, stadium)).toBe(SECTION_DENSITY[seat.bowl.startsWith('far-') ? 'home' : 'general']);
    }
  });

  it('builds one mesh and camera blocks that cover the seating', () => {
    const geometry = createCornerStandGeometry(stadium, { tread: '#aaaaaa', riser: '#aaaaaa', wall: '#888888', aisle: '#c5c0b2', edge: '#e5debf' });
    try {
      // Treads, risers, nosing, walls and stair blocks stay a small share of the stadium.
      expect(geometry.getAttribute('position').count / 3).toBeLessThan(12_000);
      expect(geometry.getAttribute('color').count).toBe(geometry.getAttribute('position').count);
    } finally { geometry.dispose(); }
    const boxes = getCornerCameraObstructions(stadium);
    for (const seat of seats) {
      const covered = boxes.some(box => Math.abs(seat.x - box.x) <= box.width / 2 + 0.01 && Math.abs(seat.z - box.z) <= box.depth / 2 + 0.01
        && seat.y <= box.y + box.height / 2);
      expect(covered, seat.id).toBe(true);
    }
  });
});

describe('Tottenham corner screens', () => {
  const stadium = getStadium('tottenham'), field = stadium.layout.field!;

  it('hangs a big screen over each South Stand corner, facing the pitch below the roof', () => {
    const screens = getCornerScreens(stadium);
    expect(screens).toHaveLength(2);
    const roof = Math.min(...getDecorativeRoofs(stadium).map(item => item.y));
    for (const screen of screens) {
      expect(screen.z).toBeLessThan(field.farZ - 15);
      expect(Math.abs(screen.x - field.centerX)).toBeGreaterThan(field.width / 2 + 10);
      expect(screen.y + screen.height / 2).toBeLessThan(roof - 1);
      expect(screen.width / screen.height).toBeCloseTo(16 / 9, 1);
      const toPitch = Math.atan2(field.centerX - screen.x, field.centerZ - screen.z);
      expect(Math.cos(screen.yaw - toPitch)).toBeCloseTo(1, 5);
    }
    expect(screens[0].x + screens[1].x).toBeCloseTo(field.centerX * 2, 5);
  });

  it('stays at Tottenham, the only enclosed bowl', () => {
    for (const id of ['anfield', 'old-trafford', 'emirates']) expect(getCornerScreens(getStadium(id))).toEqual([]);
  });
});
