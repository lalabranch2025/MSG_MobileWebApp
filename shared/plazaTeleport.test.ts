import { describe, expect, it } from 'vitest';
import { MEMORY_SPOT, PHOTO_GROUP_RADIUS } from './matchdayPlaces.js';
import { isWalkable } from './movement.js';
import { getPlazaStall, isPlazaStallId, plazaStallNear } from './plazaStalls.js';
import { isPlazaPlace, PLAZA_PLACES, plazaArrival, type PlazaPlace } from './plazaTeleport.js';
import type { Pose } from './protocol.js';
import { getStadiumAtmosphere, PLAZA_STAFF_REACH } from './stadiumAtmosphere.js';
import { getStadium } from './stadiums.js';

const CITY_STADIUMS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];
const STAFF = { food: 'food', shop: 'shop', workshop: 'club' } as const;

/** What the hub checks before it opens a place (MatchdayHub's inReach). */
function usable(stadiumId: string, place: PlazaPlace, at: Pose) {
  if (isPlazaStallId(place)) return plazaStallNear(at.x, at.z)?.id === place;
  if (place === 'memory') return Math.hypot(at.x - MEMORY_SPOT.x, at.z - MEMORY_SPOT.z) <= PHOTO_GROUP_RADIUS;
  const staff = getStadiumAtmosphere(stadiumId)!.staff.find(item => item.role === STAFF[place])!;
  return Math.hypot(at.x - staff.x, at.z - staff.z) <= PLAZA_STAFF_REACH;
}

/** The point a fan should be looking at on arrival. */
function lookedAt(stadiumId: string, place: PlazaPlace) {
  if (isPlazaStallId(place)) return getPlazaStall(place);
  if (place === 'memory') return undefined;
  return getStadiumAtmosphere(stadiumId)!.staff.find(item => item.role === STAFF[place])!;
}

describe.each(CITY_STADIUMS)('%s hub places', id => {
  const { layout } = getStadium(id);

  it.each(PLAZA_PLACES)('%s: arrives on open ground, in reach and facing it', place => {
    const arrival = plazaArrival(id, place, layout)!;
    expect(arrival).toBeDefined();
    expect(isWalkable(arrival.x, arrival.z, layout)).toBe(true);
    expect(usable(id, place, arrival)).toBe(true);
    const target = lookedAt(id, place);
    if (target) {
      const toward = Math.atan2(target.x - arrival.x, target.z - arrival.z);
      expect(Math.abs(Math.atan2(Math.sin(toward - arrival.yaw), Math.cos(toward - arrival.yaw)))).toBeLessThan(0.6);
    }
  });

  it.each(PLAZA_PLACES)('%s: a party of five arrives side by side, all in reach', place => {
    const party: Pose[] = [];
    for (let fan = 0; fan < 5; fan++) party.push(plazaArrival(id, place, layout, party)!);
    for (const [index, fan] of party.entries()) {
      expect(usable(id, place, fan), `fan ${index}`).toBe(true);
      for (const other of party.slice(index + 1)) expect(Math.hypot(fan.x - other.x, fan.z - other.z)).toBeGreaterThanOrEqual(0.7);
    }
  });
});

describe('hub place names', () => {
  it('accepts only the card places', () => {
    for (const place of PLAZA_PLACES) expect(isPlazaPlace(place)).toBe(true);
    for (const value of ['guide', 'ritual', 'photographer', 'pitch', '', 3, null, { x: 0, z: 0 }]) expect(isPlazaPlace(value)).toBe(false);
  });

  it('has nowhere to go without a city square', () => {
    for (const id of ['north-end', 'corner-flag']) expect(plazaArrival(id, 'truck', getStadium(id).layout)).toBeUndefined();
  });
});
