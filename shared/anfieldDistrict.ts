import { TUNNEL } from './northEnd.js';

/** Shared footprints keep the Anfield city floor, visible rails and movement in agreement. */
export interface DistrictFootprint {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface DistrictSolid extends DistrictFootprint {
  id: string;
  height: number;
}

export interface AnfieldDistrict {
  approach: DistrictFootprint;
  square: DistrictFootprint;
  buildings: readonly DistrictSolid[];
  barriers: readonly DistrictSolid[];
}

const approach = { x: 2.45, z: 20, width: 5.1, depth: 14.6 };
const square = { x: 2.45, z: 45, width: 64, depth: 40 };
const left = square.x - square.width / 2, right = square.x + square.width / 2;
const front = square.z - square.depth / 2, back = square.z + square.depth / 2;
const entryLeft = approach.x - approach.width / 2, entryRight = approach.x + approach.width / 2;
const railWidth = 0.18, railHeight = 1.1;
const tunnelBack = TUNNEL.backZ;

export const ANFIELD_DISTRICT: AnfieldDistrict = {
  // The overlap starts before the old tunnel boundary (13.07), so no seam stops walkers.
  approach,
  square,
  buildings: [
    { id: 'club-store', x: -23, z: 36, width: 10, depth: 14, height: 8.4 },
    { id: 'music-hall', x: 24, z: 37, width: 10, depth: 16, height: 9 },
    { id: 'dock-cafe', x: -23, z: 55, width: 10, depth: 10, height: 6.8 },
    { id: 'gallery', x: 24, z: 55, width: 10, depth: 10, height: 6.8 },
  ],
  barriers: [
    { id: 'approach-left', x: entryLeft, z: (tunnelBack + front) / 2,
      width: railWidth, depth: front - tunnelBack, height: railHeight },
    { id: 'approach-right', x: entryRight, z: (tunnelBack + front) / 2,
      width: railWidth, depth: front - tunnelBack, height: railHeight },
    { id: 'square-front-left', x: (left + entryLeft) / 2, z: front,
      width: entryLeft - left, depth: railWidth, height: railHeight },
    { id: 'square-front-right', x: (right + entryRight) / 2, z: front,
      width: right - entryRight, depth: railWidth, height: railHeight },
    { id: 'square-left', x: left, z: square.z, width: railWidth, depth: square.depth, height: railHeight },
    { id: 'square-right', x: right, z: square.z, width: railWidth, depth: square.depth, height: railHeight },
    { id: 'waterfront', x: square.x, z: back, width: square.width, depth: railWidth, height: railHeight },
  ],
};

/** Overhead canopies are camera obstructions; pedestrians can walk underneath. */
export function districtCanopy(building: DistrictSolid) {
  const facing = building.x < ANFIELD_DISTRICT.square.x ? 1 : -1;
  return {
    x: building.x + facing * (building.width / 2 + 0.65), y: 3.15, z: building.z,
    width: 1.3, height: 0.14, depth: building.depth - 0.85, roll: -facing * 0.14,
  };
}

function contains(area: DistrictFootprint, x: number, z: number) {
  return Math.abs(x - area.x) <= area.width / 2 && Math.abs(z - area.z) <= area.depth / 2;
}

export function insideAnfieldDistrict(x: number, z: number) {
  return contains(approach, x, z) || contains(square, x, z);
}

export function anfieldDistrictLocation(x: number, z: number): string | undefined {
  if (!insideAnfieldDistrict(x, z)) return undefined;
  if (z < front) return '리버풀 광장 연결로';
  if (z >= back - 6) return '머지강 수변 산책로';
  if (x < -14) return '도크 상점 거리';
  if (x > 14) return '음악 골목';
  return '리버풀 팬 광장';
}
