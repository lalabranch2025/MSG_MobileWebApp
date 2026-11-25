import { describe, expect, it } from 'vitest';
import type { Player } from '../../../../shared/protocol';
import { getStadium } from '../../../../shared/stadiums';
import { CHICKEN_SHOP_CUSTOMERS, customerSpots, visibleCustomers } from './customers';

const layout = getStadium('chicken-shop').layout;
const spots = customerSpots(layout.seats, CHICKEN_SHOP_CUSTOMERS);
const player = (id: string, x: number, z: number, seatId: string | null = null): Player => ({
  id, participantId: id, nickname: id, x, z, yaw: 0, seatId, jumpAt: null, color: '#fff', emote: null, emoteAt: 0,
});

describe('chicken shop customers', () => {
  it('places seven customers on real chairs at tables away from the door aisle and direct entry', () => {
    expect(spots).toHaveLength(7);
    expect(new Set(spots.map(spot => spot.seatId)).size).toBe(7);
    expect([...new Set(spots.map(spot => spot.tableId))].sort()).toEqual(['t3', 't4', 't6']);
    for (const spot of spots) expect(layout.seatById.get(spot.seatId)?.tableId).toBe(spot.tableId);
    const direct = layout.terraceSpawn(0);
    for (const spot of spots) {
      const seat = layout.seatById.get(spot.seatId)!;
      expect(Math.hypot(seat.x - direct.x, seat.z - direct.z)).toBeGreaterThan(2);
    }
  });

  it('shows everyone in an empty shop and keeps customers when fans sit at other tables', () => {
    expect(visibleCustomers(spots, [], layout.seatById)).toHaveLength(7);
    const t5 = layout.seats.find(seat => seat.tableId === 't5')!;
    expect(visibleCustomers(spots, [player('a', t5.x, t5.z, t5.id)], layout.seatById)).toHaveLength(7);
  });

  it('clears a whole table when a fan sits there, even in a chair no customer used', () => {
    const free = layout.seats.find(seat => seat.tableId === 't3' && !spots.some(spot => spot.seatId === seat.id))!;
    const visible = visibleCustomers(spots, [player('a', free.x, free.z, free.id)], layout.seatById);
    expect(visible.some(spot => spot.tableId === 't3')).toBe(false);
    expect(visible).toHaveLength(4);
  });

  it('keeps customers away from a table whose fans stood up but left their order', () => {
    const visible = visibleCustomers(spots, [], layout.seatById, 1.0, new Set(['t4']));
    expect(visible.some(spot => spot.tableId === 't4')).toBe(false);
    expect(visible).toHaveLength(7 - CHICKEN_SHOP_CUSTOMERS.t4.length);
  });

  it('hides only the customer beside a standing fan', () => {
    const target = layout.seatById.get(spots.find(spot => spot.tableId === 't6')!.seatId)!;
    const visible = visibleCustomers(spots, [player('a', target.x + 0.5, target.z + 0.5)], layout.seatById);
    expect(visible).toHaveLength(6);
    expect(visible.some(spot => spot.seatId === target.id)).toBe(false);
  });
});
