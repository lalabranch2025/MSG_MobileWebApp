import { describe, expect, it } from 'vitest';
import { cityDistrictLocation, nearPubDoor, PUB_DOOR_LABEL, PUB_DOOR_REACH } from './cityDistrict.js';
import { isWalkable, moveWithinWorld } from './movement.js';
import { PLAYER_RADIUS } from './northEnd.js';
import { PLAZA_PEOPLE } from './plazaPeople.js';
import { getStadiumAtmosphere } from './stadiumAtmosphere.js';
import { STADIUM_BY_ID } from './stadiums.js';

const cities = [...STADIUM_BY_ID.values()].filter(stadium => stadium.layout.cityDistrict);
const overlaps = (a: { x: number; z: number; width: number; depth: number }, b: { x: number; z: number; width: number; depth: number }) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && Math.abs(a.z - b.z) < (a.depth + b.depth) / 2;

describe('the pub door in every stadium city', () => {
  it('stands in all four club cities', () => {
    expect(cities.map(stadium => stadium.id).sort()).toEqual(['anfield', 'emirates', 'old-trafford', 'tottenham']);
  });

  for (const stadium of cities) {
    const layout = stadium.layout, district = layout.cityDistrict!, pub = district.pubDoor, door = pub.door;
    it(`${stadium.id}: fits the gap between the right-hand buildings, clear of rails, staff and walkers`, () => {
      for (const solid of [...district.buildings, ...district.barriers]) expect(overlaps(pub, solid), JSON.stringify(solid)).toBe(false);
      const square = district.square;
      expect(pub.x + pub.width / 2).toBeLessThan(square.x + square.width / 2);
      const atmosphere = getStadiumAtmosphere(stadium.id);
      for (const person of atmosphere?.staff ?? []) expect(Math.hypot(person.x - door.x, person.z - door.z), person.id).toBeGreaterThan(PUB_DOOR_REACH);
      for (const walker of PLAZA_PEOPLE) for (const stop of walker.stops) for (const point of [stop, ...stop.via ?? []]) {
        expect(point.x < pub.x - pub.width / 2 - 1 || Math.abs(point.z - pub.z) > pub.depth / 2 + 1, walker.id).toBe(true);
      }
    });

    it(`${stadium.id}: is reached on foot from the square, blocks walkers at its front and names the spot`, () => {
      expect(isWalkable(door.x, door.z, layout)).toBe(true);
      expect(isWalkable(pub.x, pub.z, layout)).toBe(false);
      const stopped = moveWithinWorld(district.square.x, pub.z, 40, 0, layout);
      expect(stopped.x).toBeLessThanOrEqual(pub.x - pub.width / 2 - PLAYER_RADIUS + 1e-9);
      expect(stopped.x).toBeGreaterThan(pub.x - pub.width / 2 - PLAYER_RADIUS - 0.11);
      expect(nearPubDoor(district, stopped.x, stopped.z)).toBe(true);
      expect(cityDistrictLocation(district, door.x, door.z)).toBe(PUB_DOOR_LABEL);
      expect(cityDistrictLocation(district, door.x - PUB_DOOR_REACH - 0.5, door.z)).not.toBe(PUB_DOOR_LABEL);
      // Arrivals from the pub stand in front of the door, on open ground.
      for (let slot = 0; slot < 8; slot++) {
        const x = door.x - Math.floor(slot / 4) * 0.8, z = door.z + ((slot % 4) - 1.5) * 0.8;
        expect(isWalkable(x, z, layout), `${slot}`).toBe(true);
        expect(nearPubDoor(district, x, z)).toBe(true);
      }
    });
  }
});
