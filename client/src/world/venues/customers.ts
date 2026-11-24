import type { Player } from '../../../../shared/protocol';
import type { Seat } from '../../../../shared/seats';

/** A presentation-only customer. It never reserves a chair; a real fan always takes priority. */
export interface CustomerSpot { seatId: string; tableId: string; shirt: string }

/**
 * Chair indexes per table: 0 and 1 face the table from the north side, 2 and 3
 * from the south. Tables 3, 4 and 6 sit away from the door aisle and the
 * direct-entry area, so newcomers find empty tables first.
 */
export const CHICKEN_SHOP_CUSTOMERS: Readonly<Record<string, readonly number[]>> = { t3: [0, 1, 3], t4: [0, 2], t6: [1, 3] };
/** Pub regulars: two in the north booth facing each other, two at the high table. */
export const PUB_CUSTOMERS: Readonly<Record<string, readonly number[]>> = { b1: [0, 2], high: [1, 3] };
export const CUSTOMER_SHIRTS = ['#3f5f8a', '#c46a2f', '#5c7d4a', '#8a3b52', '#d9d4c7', '#2f3a48'] as const;

export function customerSpots(seats: readonly Seat[], plan: Readonly<Record<string, readonly number[]>>): CustomerSpot[] {
  let next = 0;
  return Object.entries(plan).flatMap(([tableId, indexes]) => {
    const chairs = seats.filter(seat => seat.tableId === tableId);
    return indexes.flatMap(index => chairs[index]
      ? [{ seatId: chairs[index].id, tableId, shirt: CUSTOMER_SHIRTS[next++ % CUSTOMER_SHIRTS.length] }] : []);
  });
}

/**
 * A table where any real fan sits loses all its customers, so friends never share
 * a table with strangers; a standing fan beside a chair hides only that customer.
 * A table with a fans' order (`reservedTables`) stays theirs while the food is there.
 */
export function visibleCustomers(spots: readonly CustomerSpot[], players: readonly Player[],
  seatById: ReadonlyMap<string, Seat>, clearance = 1.0, reservedTables: ReadonlySet<string> = new Set()): CustomerSpot[] {
  const takenTables = new Set<string>(reservedTables);
  for (const player of players) {
    const tableId = player.seatId ? seatById.get(player.seatId)?.tableId : undefined;
    if (tableId) takenTables.add(tableId);
  }
  return spots.filter(spot => {
    if (takenTables.has(spot.tableId)) return false;
    const seat = seatById.get(spot.seatId);
    return Boolean(seat) && !players.some(player => !player.seatId
      && Math.hypot(player.x - seat!.x, player.z - seat!.z) < clearance);
  });
}
