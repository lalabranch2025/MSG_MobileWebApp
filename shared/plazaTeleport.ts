import { MEMORY_SPOT, PLAZA_PHOTOGRAPHER } from './matchdayPlaces.js';
import { isWalkable } from './movement.js';
import { getPlazaStall, isPlazaStallId, stallCounter } from './plazaStalls.js';
import type { Pose } from './protocol.js';
import { getStadiumAtmosphere, type StaffRole } from './stadiumAtmosphere.js';
import type { StadiumLayout } from './stadiums.js';

/**
 * The square's places on the matchday hub cards. A fan can go straight to one instead of
 * walking: the client names the place and the server picks the spot, so nobody can jump to
 * an arbitrary coordinate (ordinary moves stay speed-checked in the server's `move`).
 */
export const PLAZA_PLACES = ['truck', 'stall', 'food', 'shop', 'workshop', 'memory'] as const;
export type PlazaPlace = (typeof PLAZA_PLACES)[number];
export const isPlazaPlace = (value: unknown): value is PlazaPlace =>
  typeof value === 'string' && (PLAZA_PLACES as readonly string[]).includes(value);

/** A guest drawn this far from their reported position has jumped; others see them appear there, not slide. */
export const TELEPORT_SNAP_DISTANCE = 5;

// Staff are met face to face this far in front of them, well inside PLAZA_STAFF_REACH (4 m).
const STAFF_STAND_OFF = 1.8;
// Arrivals side by side, so a party that goes together does not stand inside one another.
const SIDE_STEPS = [0, 0.9, -0.9, 1.8, -1.8];
const PERSONAL_SPACE = 0.7;
const STAFF_FOR: Partial<Record<PlazaPlace, StaffRole>> = { food: 'food', shop: 'shop', workshop: 'club' };

/** The spot in front of a place and the heading that faces it. */
function placeFront(stadiumId: string, place: PlazaPlace): Pose | undefined {
  if (isPlazaStallId(place)) {
    const stall = getPlazaStall(place);
    // Stand at the counter looking across it (facing 1 = counter on +x, so look toward -x).
    return { ...stallCounter(stall), yaw: Math.atan2(-stall.facing, 0) };
  }
  if (place === 'memory') {
    return { x: MEMORY_SPOT.x, z: MEMORY_SPOT.z, yaw: Math.atan2(PLAZA_PHOTOGRAPHER.x - MEMORY_SPOT.x, PLAZA_PHOTOGRAPHER.z - MEMORY_SPOT.z) };
  }
  const staff = getStadiumAtmosphere(stadiumId)?.staff.find(item => item.role === STAFF_FOR[place]);
  if (!staff) return undefined;
  return { x: staff.x + Math.sin(staff.yaw) * STAFF_STAND_OFF, z: staff.z + Math.cos(staff.yaw) * STAFF_STAND_OFF,
    yaw: Math.atan2(-Math.sin(staff.yaw), -Math.cos(staff.yaw)) };
}

/**
 * Where a fan arrives at `place`: in front of it, beside anyone already standing there.
 * Undefined when the stadium has no square or no walkable spot is left.
 */
export function plazaArrival(stadiumId: string, place: PlazaPlace, layout: StadiumLayout,
  others: Iterable<{ x: number; z: number }> = []): Pose | undefined {
  const front = placeFront(stadiumId, place);
  if (!front || !layout.cityDistrict) return undefined;
  const crowd = [...others];
  // Sideways relative to the heading: (cos, -sin) is perpendicular to (sin, cos).
  const sideX = Math.cos(front.yaw), sideZ = -Math.sin(front.yaw);
  const spots = SIDE_STEPS.map(step => ({ x: front.x + sideX * step, z: front.z + sideZ * step, yaw: front.yaw }))
    .filter(spot => isWalkable(spot.x, spot.z, layout));
  return spots.find(spot => crowd.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) >= PERSONAL_SPACE)) ?? spots[0];
}
