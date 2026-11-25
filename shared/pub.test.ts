import { describe, expect, it } from 'vitest';
import { isMatchdayStadium } from './matchday.js';
import { isWalkable, moveWithinWorld, SPRINT_SPEED } from './movement.js';
import { PLAYER_RADIUS } from './northEnd.js';
import { PUB } from './pub.js';
import { isSeatReachable, nearestAvailableSeat } from './seats.js';
import { getStadium } from './stadiums.js';
import { VENUE_MATCH_IDS } from './venues.js';
import { VOICE_FULL_DISTANCE, voiceGain } from './voice.js';

type Point = { x: number; z: number };
const venue = getStadium('corner-flag');
const layout = venue.layout;
const { room, door } = PUB;
const street = PUB.outdoor!.area;
const part = (id: string) => PUB.furniture.find(item => item.id === id)!;
const table = (id: string) => PUB.tables.find(item => item.id === id)!;

function walkRoute(start: Point, points: Point[]) {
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
  return position;
}

// Aisles: the door aisle, the cross aisle south of the bar, the lanes beside the booths and
// along the east wall, the strip in front of the screen, and the pavement outside.
const crossZ = -5.3, westX = -6.2, eastX = 5.6, screenFrontZ = -11, pavementZ = 1.6;
// Where a guest stands to take each table's chairs.
const approach: Record<string, Point> = {
  b1: { x: westX, z: -9.3 }, b2: { x: westX, z: -4.2 }, bar: { x: 0, z: crossZ }, high: { x: eastX, z: -3.2 },
  t1: { x: -1.2, z: -1.9 }, t2: { x: 1.2, z: -1.9 }, g1: { x: -5.9, z: 3.3 }, g2: { x: -1.4, z: 3.3 }, g3: { x: 6.8, z: 3.3 },
};

describe('The Corner Flag pub', () => {
  it('is a venue with the club demo matches and no table orders or matchday hub', () => {
    expect(venue).toMatchObject({ kind: 'venue', name: 'The Corner Flag', tagline: '런던 동네 펍 · 집관 장소' });
    expect(VENUE_MATCH_IDS).toContain(venue.matchId);
    expect(isMatchdayStadium(venue.id)).toBe(false);
    expect(PUB.tableOrders).toBeFalsy();
    expect(layout.indoor).toBe(PUB);
  });

  it('seats 40 in booths, at the bar, the high table, two tables and the garden; each table is one conversation', () => {
    expect(layout.seats).toHaveLength(40);
    expect(new Set(layout.seats.map(seat => seat.id)).size).toBe(40);
    expect(new Set(layout.seats.map(seat => seat.label)).size).toBe(40);
    const count = (id: string) => layout.seats.filter(seat => seat.tableId === id).length;
    expect(['b1', 'b2', 'bar', 'high', 't1', 't2', 'g1', 'g2', 'g3'].map(count)).toEqual([4, 4, 8, 4, 4, 4, 4, 4, 4]);
    let nearestOther = Infinity;
    for (const seat of layout.seats) {
      const own = table(seat.tableId!);
      for (const other of layout.seats) {
        if (other === seat) continue;
        const distance = Math.hypot(seat.x - other.x, seat.z - other.z);
        if (other.tableId === seat.tableId) { if (!own.mingle) expect(distance, seat.id).toBeLessThanOrEqual(VOICE_FULL_DISTANCE); }
        else if (!(own.mingle && table(other.tableId!).mingle)) nearestOther = Math.min(nearestOther, distance);
      }
    }
    expect(nearestOther).toBeGreaterThanOrEqual(3.5);
    expect(voiceGain(nearestOther)).toBeLessThanOrEqual(0.25);
  });

  it('sets stools high, faces the front tables to the screen and every other seat into its table', () => {
    for (const seat of layout.seats) {
      const own = table(seat.tableId!);
      expect(seat.y, seat.id).toBe(own.style === 'stool' ? 0.78 : 0.48);
      const wanted = own.id === 't1' || own.id === 't2'
        ? Math.atan2(layout.board.x - seat.x, layout.board.z - seat.z)
        // Booth benches, bar stools and garden benches face straight across; high-table stools face its centre.
        : own.id === 'high' ? Math.atan2(own.x - seat.x, own.z - seat.z) : seat.z < own.z ? 0 : Math.PI;
      expect(Math.abs(Math.atan2(Math.sin(seat.yaw - wanted), Math.cos(seat.yaw - wanted))), seat.id).toBeLessThan(1e-9);
    }
  });

  it('walks from every entry position around the bar, the booths, the darts and the fireplace, out to the street and back', () => {
    for (let slot = 0; slot < 8; slot++) {
      const start = layout.spawnPosition(slot);
      expect(isWalkable(start.x, start.z, layout)).toBe(true);
      const finish = walkRoute(start, [
        { x: door.x, z: start.z }, { x: door.x, z: crossZ }, { x: westX, z: crossZ }, { x: westX, z: screenFrontZ },
        { x: eastX, z: screenFrontZ }, { x: eastX, z: crossZ }, { x: door.x, z: crossZ }, { x: door.x, z: start.z },
        { x: door.x, z: pavementZ }, { x: street.minX + 0.4, z: pavementZ }, { x: street.minX + 0.4, z: street.maxZ - 0.4 },
        { x: street.minX + 0.4, z: pavementZ }, { x: street.maxX - 0.4, z: pavementZ }, { x: street.maxX - 0.4, z: street.maxZ - 0.4 },
        { x: street.maxX - 0.4, z: pavementZ }, { x: door.x, z: pavementZ }, { x: door.x, z: start.z }, start,
      ]);
      expect(finish.x).toBeCloseTo(start.x, 7);
      expect(finish.z).toBeCloseTo(start.z, 7);
    }
    for (let slot = 0; slot < layout.terraceSpawnCount; slot++) {
      const point = layout.terraceSpawn(slot);
      expect(isWalkable(point.x, point.z, layout)).toBe(true);
      expect(layout.seats.some(seat => isSeatReachable(seat, point.x, point.z))).toBe(true);
    }
  });

  it('keeps the bar, booths, darts lane, fireplace, street furniture and walls solid', () => {
    for (const point of [{ x: 0, z: -7.5 }, { x: -7.9, z: -9.3 }, { x: -7.9, z: -4.2 }, { x: 7.8, z: -9.2 }, { x: 8.6, z: -6.4 },
      { x: 7.0, z: -3.2 }, part('postbox'), part('a-board'), part('lamp-w'), { x: 0, z: 7 }, { x: door.x - 2, z: room.maxZ + 0.1 }]) {
      expect(isWalkable(point.x, point.z, layout), JSON.stringify(point)).toBe(false);
    }
    // Nobody steps into the darts lane: walking east toward the board stops at the oche.
    const lane = part('darts-lane');
    const stopped = moveWithinWorld(5.0, lane.z, 6, 0, layout);
    expect(stopped.x).toBeLessThanOrEqual(lane.x - lane.width / 2 - PLAYER_RADIUS + 1e-9);
    expect(stopped.x).toBeGreaterThan(lane.x - lane.width / 2 - PLAYER_RADIUS - 0.11);
    const edges: [Point, number, number, (p: Point) => boolean][] = [
      [{ x: 0, z: -11 }, 0, -5, p => p.z >= room.minZ + PLAYER_RADIUS - 1e-9],
      [{ x: 0, z: pavementZ }, 0, 9, p => p.z <= street.maxZ - PLAYER_RADIUS + 1e-9],
      [{ x: 4, z: pavementZ }, 9, 0, p => p.x <= street.maxX - PLAYER_RADIUS + 1e-9],
    ];
    for (const [from, dx, dz, check] of edges) expect(check(moveWithinWorld(from.x, from.z, dx, dz, layout))).toBe(true);
  });

  it('offers each table its own chairs from the aisle beside it, never through the wall', () => {
    for (const item of PUB.tables) {
      const point = approach[item.id];
      expect(isWalkable(point.x, point.z, layout), item.id).toBe(true);
      expect(nearestAvailableSeat(point.x, point.z, new Set(), layout.seats)?.tableId, item.id).toBe(item.id);
    }
    // The bar's north stools are taken from the screen side.
    expect(nearestAvailableSeat(0, -9.7, new Set(), layout.seats)?.id).toMatch(/^venue-bar-[0-3]$/);
    // Just outside the door, the indoor tables behind the wall are not offered; the garden's are.
    const outside = { x: door.x, z: street.minZ + 0.5 };
    expect(layout.seats.some(seat => seat.z < room.maxZ && Math.hypot(seat.x - outside.x, seat.z - outside.z) < 3.6)).toBe(true);
    expect(nearestAvailableSeat(outside.x, outside.z, new Set(), layout.seats)?.tableId).toMatch(/^g/);
  });

  it('names the screen front, darts, fireplace, bar, booths, garden, street and door', () => {
    expect(layout.locationAt?.(0, -11.2)).toBe('대형 스크린 앞');
    expect(layout.locationAt?.(5.9, -9.2)).toBe('다트 앞');
    expect(layout.locationAt?.(7.4, -6.4)).toBe('벽난로 앞');
    expect(layout.locationAt?.(0, crossZ)).toBe('바');
    expect(layout.locationAt?.(-6.4, -9.3)).toBe('1번 부스');
    expect(layout.locationAt?.(-5, -7)).toBe('펍 홀');
    expect(layout.locationAt?.(door.x, room.maxZ - 0.3)).toBe('출입문');
    expect(layout.locationAt?.(-5, 1.2)).toBe('펍 정원');
    expect(layout.locationAt?.(4, 1.2)).toBe('펍 앞 거리');
  });
});
