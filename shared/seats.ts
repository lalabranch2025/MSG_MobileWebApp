import { BENCHES, CHEER_STANDS, STAND } from './northEnd.js';
import type { Pose } from './protocol.js';

export interface Seat extends Pose {
  id: string;
  y: number; // Height at the centre of the chair's cushion in world coordinates.
  label: string;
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

export function isSeatReachable(seat: Seat, x: number, z: number) {
  return Math.hypot(x - seat.x, z - seat.z) <= reach;
}

export function nearestAvailableSeat(x: number, z: number, occupied: ReadonlySet<string>, seats: readonly Seat[] = SEATS) {
  let nearest: Seat | undefined;
  let minDistance = Infinity;
  for (const seat of seats) {
    if (occupied.has(seat.id)) continue;
    const distance = Math.hypot(x - seat.x, z - seat.z);
    if (distance <= reach && distance < minDistance) {
      nearest = seat;
      minDistance = distance;
    }
  }
  return nearest;
}
