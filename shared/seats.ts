import { BENCHES, CHEER_STANDS, STAND } from './northEnd.js';
import type { Pose } from './protocol.js';
import { SpatialGrid } from './spatialGrid.js';

export interface Seat extends Pose {
  id: string;
  y: number; // Height at the centre of the chair's cushion in world coordinates.
  label: string;
  floorY?: number;
  terraceId?: string;
  row?: number;
  column?: number;
  /** Indoor venues group chairs by table; one table is one conversation group. */
  tableId?: string;
  /**
   * Ground the chair is reached from, when a wall splits the place (a venue's room and
   * its alley). Someone outside it cannot take the chair through the wall.
   */
  reachArea?: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const SEATS: Seat[] = [];

for (const [bank, stand] of CHEER_STANDS.entries()) {
  const team = bank === 0 ? '포레스트' : '코랄';
  const depth = stand.depth / 3;
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      SEATS.push({
        id: `terrace-${bank}-${row}-${column}`, label: `${team} 응원석 ${row + 1}열 ${column + 1}번`,
        x: stand.x + (column - 1) * 0.55, z: stand.z - stand.depth / 2 + depth * (row + 0.5),
        y: 0.61 + row * 0.28, yaw: Math.PI,
      });
    }
  }
}
for (let row = 0; row < 3; row++) {
  for (let column = 0; column < 10; column++) {
    SEATS.push({
      id: `grandstand-${row}-${column}`, label: `관중석 ${row + 1}열 ${column + 1}번`,
      x: STAND.x + (column - 4.5) * 0.64 + (column < 5 ? -0.12 : 0.12),
      z: STAND.z + 1.04 - row * 0.98, y: 0.66 + row * 0.39, yaw: 0,
    });
  }
}
for (const [bench, [x, z]] of BENCHES.entries()) {
  for (let side = 0; side < 2; side++) {
    SEATS.push({
      id: `bench-${bench}-${side}`, label: `벤치 ${bench + 1} · ${side + 1}번`,
      x: x + (side - 0.5) * 0.87, z, y: 0.575, yaw: 0,
    });
  }
}
export const SEAT_BY_ID = new Map(SEATS.map(seat => [seat.id, seat]));

const reach = 3.6;
// Stadium layouts keep their seat arrays and coordinates fixed for their lifetime.
const seatGrids = new WeakMap<readonly Seat[], SpatialGrid<Seat>>();

export function isSeatReachable(seat: Seat, x: number, z: number, floorY = 0) {
  const area = seat.reachArea;
  return Math.hypot(x - seat.x, z - seat.z) <= reach
    && (seat.floorY === undefined || Math.abs(seat.floorY - floorY) <= 0.36)
    && (!area || (x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ));
}

export function nearestAvailableSeat(x: number, z: number, occupied: ReadonlySet<string>, seats: readonly Seat[] = SEATS, floorY = 0) {
  let grid = seatGrids.get(seats);
  if (!grid) { grid = new SpatialGrid(seats); seatGrids.set(seats, grid); }
  let nearest: Seat | undefined;
  let minDistance = Infinity;
  let nearestIndex = Infinity;
  grid.forEachNearby(x, z, reach, (seat, index) => {
    if (occupied.has(seat.id)) return;
    const distance = Math.hypot(x - seat.x, z - seat.z);
    if (isSeatReachable(seat, x, z, floorY)
        && (distance < minDistance || (distance === minDistance && index < nearestIndex))) {
      nearest = seat;
      minDistance = distance;
      nearestIndex = index;
    }
  });
  return nearest;
}
