import { describe, expect, it } from 'vitest';
import { CHICKEN_SHOP } from './chickenShop.js';
import { getClub } from './clubs.js';
import { getMatch } from './match.js';
import { isMatchdayStadium } from './matchday.js';
import { isWalkable, moveWithinWorld, SPRINT_SPEED } from './movement.js';
import { PLAYER_RADIUS } from './northEnd.js';
import { isSeatReachable, nearestAvailableSeat } from './seats.js';
import { getStadium, PLAYABLE_STADIUMS, STADIUM_BY_ID, VENUES } from './stadiums.js';
import { tableFootprint, VENUE_MATCH_IDS } from './venues.js';
import { VOICE_FULL_DISTANCE, voiceGain } from './voice.js';

type Point = { x: number; z: number };
const venue = getStadium('chicken-shop');
const layout = venue.layout;
const { room, door } = CHICKEN_SHOP;
const alley = CHICKEN_SHOP.outdoor!.area;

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

// Aisles authored for the grey-box layout: the door aisle, the cross aisle between
// the two rows, the strip in front of the screen and the lanes along the walls.
const doorAisleX = door.x, crossZ = -4.5, screenFrontZ = -9.2, westX = -7.4, eastX = 5.2;
const beside = (table: Point) => ({ x: table.x + 1.2, z: table.z });

describe('indoor venue registry', () => {
  it('keeps the four club stadiums as the playable stadium list and lists the chicken shop separately', () => {
    expect(PLAYABLE_STADIUMS.map(stadium => stadium.id)).toEqual(['anfield', 'tottenham', 'old-trafford', 'emirates']);
    expect(PLAYABLE_STADIUMS.every(stadium => stadium.kind === 'stadium' && stadium.clubId)).toBe(true);
    expect(VENUES.map(stadium => stadium.id)).toEqual(['chicken-shop', 'corner-flag']);
    expect(STADIUM_BY_ID.get('chicken-shop')).toBe(venue);
    expect(venue).toMatchObject({ kind: 'venue', name: '새벽치킨' });
    expect(venue.clubId).toBeUndefined();
    expect(getClub(venue.clubId).id).toBe('forest-demo');
    expect(isMatchdayStadium(venue.id)).toBe(false);
  });

  it('defaults to one of the selectable club demo matches, each of which exists', () => {
    expect(VENUE_MATCH_IDS).toContain(venue.matchId);
    for (const id of VENUE_MATCH_IDS) {
      const match = getMatch(id);
      expect(match.id).toBe(id);
      expect(PLAYABLE_STADIUMS.map(stadium => stadium.id)).toContain(match.stadiumId);
    }
  });
});

describe('chicken shop layout', () => {
  it('walks from every entry position through each aisle to the screen and back', () => {
    for (let slot = 0; slot < 24; slot++) {
      const start = layout.spawnPosition(slot);
      expect(isWalkable(start.x, start.z, layout)).toBe(true);
      expect(start.z).toBeLessThan(room.maxZ);
      const finish = walkRoute(start, [
        { x: doorAisleX, z: start.z }, { x: doorAisleX, z: crossZ },
        { x: westX, z: crossZ }, { x: westX, z: screenFrontZ },
        { x: eastX, z: screenFrontZ }, { x: eastX, z: crossZ },
        { x: doorAisleX, z: crossZ }, { x: doorAisleX, z: start.z }, start,
      ]);
      expect(finish.x).toBeCloseTo(start.x, 7);
      expect(finish.z).toBeCloseTo(start.z, 7);
    }
  });

  it('stops at the walls and lets walkers through the open door into the alley', () => {
    const limits = [
      { from: { x: doorAisleX, z: screenFrontZ }, dx: 0, dz: -5, check: (p: Point) => p.z >= room.minZ + PLAYER_RADIUS - 1e-9 },
      { from: { x: westX, z: crossZ }, dx: -5, dz: 0, check: (p: Point) => p.x >= room.minX + PLAYER_RADIUS - 1e-9 },
      { from: { x: eastX, z: screenFrontZ }, dx: 5, dz: 0, check: (p: Point) => p.x <= room.maxX - PLAYER_RADIUS + 1e-9 },
      { from: { x: westX, z: -0.6 }, dx: 0, dz: 5, check: (p: Point) => p.z <= room.maxZ - PLAYER_RADIUS + 1e-9 },
      { from: { x: doorAisleX, z: -1 }, dx: 0, dz: 9, check: (p: Point) => p.z <= alley.maxZ - PLAYER_RADIUS + 1e-9 && p.z > alley.maxZ - 0.5 },
    ];
    for (const { from, dx, dz, check } of limits) {
      expect(isWalkable(from.x, from.z, layout)).toBe(true);
      const stopped = moveWithinWorld(from.x, from.z, dx, dz, layout);
      expect(check(stopped)).toBe(true);
      expect(isWalkable(stopped.x, stopped.z, layout)).toBe(true);
    }
    // The door is open onto the alley; the jambs and the rest of the wall still block.
    expect(CHICKEN_SHOP.doorOpen).toBe(true);
    for (let z = room.maxZ - 0.5; z <= alley.minZ + 0.6; z += 0.05) expect(isWalkable(door.x, z, layout), String(z)).toBe(true);
    expect(layout.insideTunnel(door.x, room.maxZ - 0.3)).toBe(true);
    for (const jamb of [door.x - door.width / 2, door.x + door.width / 2]) {
      expect(isWalkable(jamb, room.maxZ, layout)).toBe(false);
    }
    expect(isWalkable(door.x - 2, room.maxZ + CHICKEN_SHOP.wall / 2, layout)).toBe(false);
  });

  it('walks every entry position out to the alley tables, the store front and the scooters, then back inside', () => {
    for (let slot = 0; slot < 8; slot++) {
      const start = layout.spawnPosition(slot);
      walkRoute(start, [
        { x: doorAisleX, z: start.z }, { x: doorAisleX, z: 1.2 },
        { x: -10.5, z: 1.2 }, { x: -10.5, z: 5.4 }, { x: 3.4, z: 5.4 }, { x: 3.4, z: 1.2 },
        { x: 9.6, z: 1.2 }, { x: 9.6, z: 4.4 }, { x: 9.6, z: 1.2 },
        { x: doorAisleX, z: 1.2 }, { x: doorAisleX, z: start.z }, start,
      ]);
    }
  });

  it('keeps the alley edges, the villa side, the scooters and the pole solid', () => {
    const edges = [
      { from: { x: 0, z: 2 }, dx: 0, dz: 9, check: (p: Point) => p.z <= alley.maxZ - PLAYER_RADIUS + 1e-9 },
      { from: { x: -10.5, z: 1.2 }, dx: -9, dz: 0, check: (p: Point) => p.x >= alley.minX + PLAYER_RADIUS - 1e-9 },
      { from: { x: 9.6, z: 0.6 }, dx: 9, dz: 0, check: (p: Point) => p.x <= alley.maxX - PLAYER_RADIUS + 1e-9 },
      { from: { x: -10.5, z: 1.2 }, dx: 0, dz: -5, check: (p: Point) => p.z >= alley.minZ + PLAYER_RADIUS - 1e-9 },
    ];
    for (const { from, dx, dz, check } of edges) {
      const stopped = moveWithinWorld(from.x, from.z, dx, dz, layout);
      expect(check(stopped)).toBe(true);
    }
    // Approach the first scooter and the pole from the open alley on their west side.
    for (const [id, fromX] of [['bike-1', 3.6], ['pole', 9.6]] as const) {
      const item = CHICKEN_SHOP.furniture.find(part => part.id === id)!;
      const stopped = moveWithinWorld(fromX, item.z, 9, 0, layout);
      expect(stopped.x, id).toBeLessThanOrEqual(item.x - item.width / 2 - PLAYER_RADIUS + 1e-9);
      expect(stopped.x, id).toBeGreaterThan(item.x - item.width / 2 - PLAYER_RADIUS - 0.11);
    }
    for (const id of ['bike-1', 'bike-2', 'pole']) {
      const item = CHICKEN_SHOP.furniture.find(part => part.id === id)!;
      expect(isWalkable(item.x, item.z, layout), id).toBe(false);
    }
    expect(isWalkable(0, 9, layout)).toBe(false);
  });

  it('keeps every table footprint and the counter solid, even across a long movement', () => {
    for (const table of CHICKEN_SHOP.tables) {
      const footprint = tableFootprint(table);
      expect(isWalkable(table.x, table.z, layout)).toBe(false);
      const side = beside(table);
      expect(isWalkable(side.x, side.z, layout)).toBe(true);
      const stopped = moveWithinWorld(side.x, side.z, -6, 0, layout);
      expect(stopped.x).toBeGreaterThanOrEqual(table.x + footprint.width / 2 + PLAYER_RADIUS - 1e-9);
    }
    for (const item of CHICKEN_SHOP.furniture) expect(isWalkable(item.x, item.z, layout), item.id).toBe(false);
    const counter = CHICKEN_SHOP.furniture.find(item => item.id === 'counter')!;
    expect(isWalkable(counter.x, counter.z, layout)).toBe(false);
    const stopped = moveWithinWorld(eastX, counter.z, 5, 0, layout);
    expect(stopped.x).toBeLessThanOrEqual(counter.x - counter.width / 2 - PLAYER_RADIUS + 1e-9);
  });

  it('groups chairs by table so a table is one full-volume conversation and neighbours stay quiet', () => {
    expect(layout.seats).toHaveLength(32);
    expect(new Set(layout.seats.map(seat => seat.id)).size).toBe(32);
    expect(new Set(layout.seats.map(seat => seat.label)).size).toBe(32);
    expect(layout.seats.every(seat => seat.tableId && seat.floorY === 0 && seat.y === 0.48)).toBe(true);
    let nearestOther = Infinity;
    for (const seat of layout.seats) {
      for (const other of layout.seats) {
        if (other === seat) continue;
        const distance = Math.hypot(seat.x - other.x, seat.z - other.z);
        if (other.tableId === seat.tableId) expect(distance).toBeLessThanOrEqual(VOICE_FULL_DISTANCE);
        else nearestOther = Math.min(nearestOther, distance);
      }
      // Indoor chairs turn toward the main screen; alley chairs face across their table.
      const table = CHICKEN_SHOP.tables.find(item => item.id === seat.tableId)!;
      const wanted = table.facing === 'table' ? (seat.z < table.z ? 0 : Math.PI)
        : Math.atan2(layout.board.x - seat.x, layout.board.z - seat.z);
      expect(Math.abs(Math.atan2(Math.sin(seat.yaw - wanted), Math.cos(seat.yaw - wanted))), seat.id).toBeLessThan(1e-9);
    }
    expect(nearestOther).toBeGreaterThanOrEqual(3.5);
    expect(voiceGain(nearestOther)).toBeLessThanOrEqual(0.25);
  });

  it('never offers a chair through the south wall', () => {
    const { room, door } = CHICKEN_SHOP;
    // Just outside the door, the nearest chairs are indoor ones behind the wall: none is offered.
    const outside = { x: door.x, z: alley.minZ + 1.4 };
    expect(layout.seats.some(seat => seat.z < room.maxZ && Math.hypot(seat.x - outside.x, seat.z - outside.z) < 3.6)).toBe(true);
    expect(nearestAvailableSeat(outside.x, outside.z, new Set(), layout.seats)).toBeUndefined();
    // Just inside, the alley chairs are close but out of reach; standing beside them, they are offered.
    const inside = { x: -2.5, z: room.maxZ - 0.5 };
    expect(nearestAvailableSeat(inside.x, inside.z, new Set(), layout.seats)?.z).toBeLessThan(room.maxZ);
    const alleySeat = layout.seats.find(seat => seat.tableId === 'y2')!;
    expect(isSeatReachable(alleySeat, inside.x, inside.z)).toBe(false);
    expect(isSeatReachable(alleySeat, -2.5, alley.minZ + 1.2)).toBe(true);
  });

  it('finds a chair at the table beside the aisle and seats direct guests near the first tables', () => {
    for (const table of CHICKEN_SHOP.tables) {
      const side = beside(table);
      const seat = nearestAvailableSeat(side.x, side.z, new Set(), layout.seats)!;
      expect(seat.tableId).toBe(table.id);
      const taken = new Set(layout.seats.filter(chair => chair.tableId === table.id).slice(0, 3).map(chair => chair.id));
      expect(nearestAvailableSeat(side.x, side.z, taken, layout.seats)?.tableId).toBe(table.id);
    }
    const direct = Array.from({ length: layout.terraceSpawnCount }, (_, slot) => layout.terraceSpawn(slot));
    expect(direct).toHaveLength(12);
    for (const [index, point] of direct.entries()) {
      expect(isWalkable(point.x, point.z, layout)).toBe(true);
      expect(layout.seats.some(seat => isSeatReachable(seat, point.x, point.z))).toBe(true);
      for (const other of direct.slice(index + 1)) {
        expect(Math.hypot(point.x - other.x, point.z - other.z)).toBeGreaterThanOrEqual(0.78);
      }
    }
  });

  it('names the door, each table, the screen front, the counter and the hall', () => {
    expect(layout.locationAt?.(door.x, room.maxZ - 0.4)).toBe('출입문');
    for (const table of CHICKEN_SHOP.tables) {
      const side = beside(table);
      expect(layout.locationAt?.(side.x, side.z)).toBe(table.label);
    }
    expect(layout.locationAt?.(0, screenFrontZ)).toBe('메인 화면 앞');
    expect(layout.locationAt?.(5.5, -5)).toBe('카운터 앞');
    expect(layout.locationAt?.(westX, crossZ)).toBe('치킨집 홀');
    expect(layout.locationAt?.(doorAisleX, 1.4)).toBe('새벽치킨 앞 골목');
    expect(layout.locationAt?.(-10, 1.2)).toBe('편의점 앞');
    expect(layout.locationAt?.(8, 2)).toBe('새벽치킨 앞 골목');
    expect(layout.locationAt?.(9.5, 2.7)).toBe('굿즈 노점 앞');
  });

  it('places the wall screen inside the room, under the ceiling and facing the tables', () => {
    const { board } = layout;
    expect(board.depth).toBeUndefined();
    expect(board.z).toBeGreaterThan(room.minZ);
    expect(board.centerY + board.height / 2).toBeLessThan(CHICKEN_SHOP.ceilingY);
    expect(board.centerY - board.height / 2).toBeGreaterThan(0);
    expect(Math.abs(board.x) + board.width / 2).toBeLessThan(room.maxX);
    // The overview frames the room together with the alley.
    expect(layout.overview?.focus).toMatchObject({ x: 0, z: (room.minZ - CHICKEN_SHOP.wall + alley.maxZ) / 2 });
  });
});
