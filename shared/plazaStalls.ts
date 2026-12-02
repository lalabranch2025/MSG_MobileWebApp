import { TUNNEL } from './northEnd.js';

/**
 * The two market pitches in every city square: a Coupang Eats food truck and a merchandise
 * stall. They flank the walk out of the stadium tunnel, so every fan who comes out to the
 * square, or goes back in for kick-off, passes between them. The straight lines fans already
 * walk stay open: the centre line to the waterfront, the tunnel mouth to the pub door, and the
 * crossings between the shop fronts (checked in plazaStalls.test.ts).
 *
 * `width` (x) and `depth` (z) are the world-axis footprint shared by walking collision, the
 * camera and the drawn model. `facing` is the side the counter is on: 1 looks toward +x.
 * Both counters stand 3.15 m from the tunnel's centre line, a walk as wide as the tunnel, and
 * both pitches stay clear of the walker loops (x -4.8/-3.7 on the left, 10/11.1 on the right).
 */
export const PLAZA_STALL_IDS = ['truck', 'stall'] as const;
export type PlazaStallId = (typeof PLAZA_STALL_IDS)[number];
export interface PlazaStall {
  id: PlazaStallId; label: string;
  x: number; z: number; width: number; depth: number; height: number; facing: 1 | -1;
}

/**
 * A red double-decker food bus (assets/blender/props/food_truck.py) parked nose toward the
 * stadium, its serving counter on the side toward the walk. The footprint is the body and
 * wheels; the counter ledge and the awning reach out over the walk (TRUCK_AWNING).
 */
export const FOOD_TRUCK: PlazaStall = { id: 'truck', label: '쿠팡이츠 푸드트럭',
  x: TUNNEL.x - 4.4, z: 31.6, width: 2.5, depth: 5.5, height: 3.75, facing: 1 };
/** A market stall across the walk from the truck. */
export const MERCH_STALL: PlazaStall = { id: 'stall', label: '굿즈 가판대',
  x: TUNNEL.x + 4.35, z: 30.9, width: 2.4, depth: 3.2, height: 3, facing: -1 };

export const PLAZA_STALLS: readonly PlazaStall[] = [FOOD_TRUCK, MERCH_STALL];

/** Where the stall's vendor stands, behind the table, and the heading that faces the counter. */
export const STALL_VENDOR = { x: MERCH_STALL.x - MERCH_STALL.facing * 0.25, z: MERCH_STALL.z - MERCH_STALL.facing * 0.25,
  yaw: MERCH_STALL.facing * Math.PI / 2 } as const;

/**
 * The bus's flat awning over the counter, in the model's own space (nose toward +z; the scene
 * flips the model end for end so the nose faces the stadium and the counter the walk): along
 * the body side at `hingeY`, `length` along z centred on `z`, reaching `reach` out past the
 * footprint at `tilt` radians below level, with its valance and string lights hanging below.
 * The camera stays out of it (truckAwningBounds).
 */
export const TRUCK_AWNING = { z: -0.35, length: 3.3, reach: 0.74, tilt: 0, hingeY: 2.04 } as const;
/** World-space bounds of the awning, for the camera. */
export function truckAwningBounds() {
  const { z, length, reach, tilt, hingeY } = TRUCK_AWNING, { facing } = FOOD_TRUCK;
  const side = FOOD_TRUCK.x + facing * FOOD_TRUCK.width / 2, lip = side + facing * Math.cos(tilt) * reach;
  const centreZ = FOOD_TRUCK.z - facing * z;
  return { minX: Math.min(side, lip), maxX: Math.max(side, lip), minY: hingeY - Math.sin(tilt) * reach - 0.3, maxY: hingeY + 0.1,
    minZ: centreZ - length / 2, maxZ: centreZ + length / 2 };
}
export const getPlazaStall = (id: PlazaStallId) => (id === 'truck' ? FOOD_TRUCK : MERCH_STALL);
export const isPlazaStallId = (value: unknown): value is PlazaStallId =>
  typeof value === 'string' && (PLAZA_STALL_IDS as readonly string[]).includes(value);

/** How far in front of the counter a fan can order: the width of the walk between the two pitches. */
export const STALL_REACH = 3.4;

/** Where a customer stands: one metre out from the middle of the counter. */
export function stallCounter(stall: PlazaStall) {
  return { x: stall.x + stall.facing * (stall.width / 2 + 1), z: stall.z };
}

/** Distance to a pitch's counter side, along its whole front; Infinity from beside or behind it. */
export function stallDistance(stall: PlazaStall, x: number, z: number) {
  const out = stall.facing * (x - stall.x) - stall.width / 2;
  return out < 0 ? Infinity : Math.hypot(out, Math.max(0, Math.abs(z - stall.z) - stall.depth / 2));
}

/** The pitch whose counter is within reach; the nearer one when both are. */
export function plazaStallNear(x: number, z: number): PlazaStall | undefined {
  let best: PlazaStall | undefined, bestDistance = STALL_REACH;
  for (const stall of PLAZA_STALLS) {
    const distance = stallDistance(stall, x, z);
    if (distance <= bestDistance) { best = stall; bestDistance = distance; }
  }
  return best;
}
