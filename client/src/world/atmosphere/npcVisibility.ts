import { mixedHash } from '../../../../shared/stadiumAtmosphere';

/**
 * Visibility rules for presentation-only NPCs. A fan belongs to a fixed seat and
 * exists regardless of where the viewer stands; distance only changes its detail.
 * People never pop in as a viewer walks, and only the one seat a real user takes
 * is vacated.
 */

export interface CrowdSlot { id: string; x: number; y: number; z: number; yaw: number; seatId?: string }
export interface Placed { x: number; z: number; floor: number }
export interface Vec3 { x: number; y: number; z: number }

/** Share of each kind of point that holds a fan. Saver fans are a subset of default fans. */
export const CROWD_DENSITY = {
  base: { seat: 0.5, upper: 0.15 },
  low: { seat: 0.2, upper: 0.06 },
} as const;

/**
 * `density` gives the default-profile share for a point (by seating area); the saver
 * profile keeps the same hash order at 40%, so it only ever removes people.
 */
export function populateCrowd<T extends CrowdSlot>(points: readonly T[], seed: number, low: boolean,
  density?: (point: T) => number): T[] {
  const fixed = CROWD_DENSITY[low ? 'low' : 'base'], ratio = low ? CROWD_DENSITY.low.seat / CROWD_DENSITY.base.seat : 1;
  return points.filter(point => mixedHash(point.id, seed + 77)
    < (density ? density(point) * ratio : point.seatId ? fixed.seat : fixed.upper));
}

/** After a user leaves a seat, its fan waits until nobody is this close before fading back. */
export const SEAT_REAPPEAR_DISTANCE = 6;
/** Crew fade out only when a person actually walks into them, and return once people move on. */
export const CREW_HIDE_DISTANCE = 0.8;
export const CREW_REAPPEAR_DISTANCE = 3;

export function nearestPerson(point: { x: number; z: number; y: number }, people: readonly Placed[], height = 3) {
  let nearest = Infinity;
  for (const person of people) if (Math.abs(person.floor - point.y) < height)
    nearest = Math.min(nearest, Math.hypot(person.x - point.x, person.z - point.z));
  return nearest;
}

/**
 * Seat hold: true while the fan must stay hidden. Only the occupied seat is held;
 * neighbours stay visible. A vacated seat is released once people are far enough
 * away that the fan does not appear inside someone who just stood up.
 */
export function holdSeat(held: boolean, occupied: boolean, nearest: number) {
  if (occupied) return true;
  return held && nearest < SEAT_REAPPEAR_DISTANCE;
}

export function holdCrew(held: boolean, nearest: number) {
  return held ? nearest < CREW_REAPPEAR_DISTANCE : nearest < CREW_HIDE_DISTANCE;
}

export function segmentDistance(a: Vec3, b: Vec3, p: Vec3) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const length = abx * abx + aby * aby + abz * abz;
  const t = length < 1e-8 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / length));
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

/**
 * A head blocking the third-person view of one's own avatar, or sitting on the
 * lens, is faded out of that viewer's screen only. Seated neighbours 0.92 m to
 * the side stay visible in first person.
 */
export function blocksView(head: Vec3, camera: Vec3, eye: Vec3 | null, wasBlocking: boolean) {
  const lens = wasBlocking ? 0.75 : 0.5, line = wasBlocking ? 0.6 : 0.4;
  const dx = head.x - camera.x, dy = head.y - camera.y, dz = head.z - camera.z;
  if (dx * dx + dy * dy + dz * dz < lens * lens) return true;
  return !!eye && segmentDistance(camera, eye, head) < line && Math.hypot(head.x - eye.x, head.z - eye.z) > 0.45;
}

/**
 * Chooses the fans drawn with full detail. Entering needs `enter` metres and leaving
 * needs `exit`, so a fan near the boundary does not flicker between models.
 */
export function chooseDetailed(points: readonly { x: number; z: number }[], candidates: readonly number[],
  viewer: { x: number; z: number } | null, previous: ReadonlySet<number>, budget: number, enter = 14, exit = 17) {
  if (!viewer) return [];
  const near: Array<[number, number]> = [];
  for (const index of candidates) {
    const point = points[index];
    const distance = Math.hypot(point.x - viewer.x, point.z - viewer.z);
    if (distance < (previous.has(index) ? exit : enter)) near.push([index, distance]);
  }
  return near.sort((a, b) => a[1] - b[1]).slice(0, budget).map(([index]) => index);
}
