import { TUNNEL } from './northEnd.js';

export interface DistrictFootprint { x: number; z: number; width: number; depth: number }
export interface DistrictSolid extends DistrictFootprint { id: string; height: number }
/**
 * The Corner Flag's front, between the two right-hand buildings of every district square.
 * Its door faces the square; a guest standing at `door` can go on into the pub room.
 */
export interface PubDoor extends DistrictSolid { door: { x: number; z: number; yaw: number } }
export const PUB_DOOR_REACH = 2.5;
export const PUB_DOOR_LABEL = 'The Corner Flag 앞';

export interface CityDistrict {
  approach: DistrictFootprint;
  square: DistrictFootprint;
  buildings: readonly DistrictSolid[];
  pubDoor: PubDoor;
  barriers: readonly DistrictSolid[];
  labels: { approach: string; square: string; waterfront: string; left: string; right: string };
  /**
   * The stadium tunnel runs on to the square and its buildings close the gap
   * between the stands and the square, so the approach and front rails are omitted.
   */
  enclosedApproach?: boolean;
}

/** Shared footprints keep the rendered floor/rails and authoritative movement aligned. */
export function createCityDistrict(buildings: readonly DistrictSolid[], labels: CityDistrict['labels'],
  { enclosedApproach = false } = {}): CityDistrict {
  // Begin inside the old tunnel boundary (13.07), leaving no seam in the exit.
  const approach = { x: TUNNEL.x, z: 20, width: 5.1, depth: 14.6 };
  const square = { x: TUNNEL.x, z: 45, width: 64, depth: 40 };
  const left = square.x - square.width / 2, right = square.x + square.width / 2;
  const front = square.z - square.depth / 2, back = square.z + square.depth / 2;
  const entryLeft = approach.x - approach.width / 2, entryRight = approach.x + approach.width / 2;
  const railWidth = 0.18, height = 1.1;
  const entry: DistrictSolid[] = enclosedApproach ? [] : [
    { id: 'approach-left', x: entryLeft, z: (TUNNEL.backZ + front) / 2,
      width: railWidth, depth: front - TUNNEL.backZ, height },
    { id: 'approach-right', x: entryRight, z: (TUNNEL.backZ + front) / 2,
      width: railWidth, depth: front - TUNNEL.backZ, height },
    { id: 'square-front-left', x: (left + entryLeft) / 2, z: front,
      width: entryLeft - left, depth: railWidth, height },
    { id: 'square-front-right', x: (right + entryRight) / 2, z: front,
      width: right - entryRight, depth: railWidth, height },
  ];
  // Every district keeps its right-hand buildings at z 29–45 and 50–60; the pub fills the gap.
  const pub = { id: 'corner-flag-front', x: square.x + 21.55, z: 47.5, width: 10, depth: 4.6, height: 7.5 };
  const pubDoor: PubDoor = { ...pub, door: { x: pub.x - pub.width / 2 - 0.8, z: pub.z, yaw: -Math.PI / 2 } };
  return { approach, square, buildings, labels, enclosedApproach, pubDoor, barriers: [
    ...entry,
    { id: 'square-left', x: left, z: square.z, width: railWidth, depth: square.depth, height },
    { id: 'square-right', x: right, z: square.z, width: railWidth, depth: square.depth, height },
    { id: 'waterfront', x: square.x, z: back, width: square.width, depth: railWidth, height },
  ] };
}

/** Canopies obstruct the camera, while pedestrians can pass underneath. */
export function districtCanopy(building: DistrictSolid, centerX = TUNNEL.x) {
  const facing = building.x < centerX ? 1 : -1;
  return { x: building.x + facing * (building.width / 2 + 0.65), y: 3.15, z: building.z,
    width: 1.3, height: 0.14, depth: building.depth - 0.85, roll: -facing * 0.14 };
}

export function insideCityDistrict(district: CityDistrict, x: number, z: number) {
  return [district.approach, district.square].some(area =>
    Math.abs(x - area.x) <= area.width / 2 && Math.abs(z - area.z) <= area.depth / 2);
}

export function nearPubDoor(district: CityDistrict, x: number, z: number) {
  return Math.hypot(x - district.pubDoor.door.x, z - district.pubDoor.door.z) <= PUB_DOOR_REACH;
}

export type CityDistrictArea = keyof CityDistrict['labels'];

/** Stable area id for analytics; the on-screen label comes from the same split. */
export function cityDistrictArea(district: CityDistrict, x: number, z: number): CityDistrictArea | undefined {
  if (!insideCityDistrict(district, x, z)) return undefined;
  const { square } = district;
  if (z < square.z - square.depth / 2) return 'approach';
  if (z >= square.z + square.depth / 2 - 6) return 'waterfront';
  if (x < -14) return 'left';
  if (x > 14) return 'right';
  return 'square';
}

// On screen the pub door is named first; analytics keeps the area it stands in (the right side).
export function cityDistrictLocation(district: CityDistrict, x: number, z: number): string | undefined {
  if (!insideCityDistrict(district, x, z)) return undefined;
  if (nearPubDoor(district, x, z)) return PUB_DOOR_LABEL;
  const area = cityDistrictArea(district, x, z);
  return area && district.labels[area];
}
