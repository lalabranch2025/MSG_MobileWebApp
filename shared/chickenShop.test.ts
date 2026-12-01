import { describe, expect, it } from 'vitest';
import { CART_FRONT, CHICKEN_SHOP, CHICKEN_SHOP_LAYOUT, COUNTER_FRONT, MERCH_CART } from './chickenShop.js';
import { canStepBetween, isWalkable } from './movement.js';
import { SCOOTER_RIDE } from './venueOrders.js';

const layout = CHICKEN_SHOP_LAYOUT;
const part = (id: string) => CHICKEN_SHOP.furniture.find(item => item.id === id)!;
const zone = (label: string) => CHICKEN_SHOP.zones.find(item => item.label === label)!;

describe('chicken shop order spots', () => {
  it('names the strip in front of the counter and the ground in front of the cart, both walkable', () => {
    const cart = zone(CART_FRONT);
    // The aisle between the table rows leads to the counter; a guest can stand a full step back from it.
    for (const [label, x, z] of [[COUNTER_FRONT, 5.3, -4.5], [COUNTER_FRONT, 4.6, -4.5],
      [CART_FRONT, (cart.minX + cart.maxX) / 2, (cart.minZ + cart.maxZ) / 2]] as const) {
      expect(isWalkable(x, z, layout), label).toBe(true);
      expect(layout.locationAt!(x, z)).toBe(label);
    }
    // Beside a table the table's own name still wins.
    expect(layout.locationAt!(4.6, -2)).toBe('6번 테이블');
  });

  it('stands the cart in the alley as a solid, clear of the door, the tables and the scooters', () => {
    const cart = part(MERCH_CART), { door, outdoor } = CHICKEN_SHOP;
    expect(isWalkable(cart.x, cart.z, layout)).toBe(false);
    expect(cart.z - cart.depth / 2).toBeGreaterThan(outdoor!.area.minZ);
    // Nobody walking straight out of the door meets it.
    expect(cart.x - cart.width / 2).toBeGreaterThan(door.x + door.width / 2 - 0.1);
    for (const other of CHICKEN_SHOP.furniture.filter(item => item.id.startsWith('bike-')))
      expect(other.x - other.width / 2 - (cart.x + cart.width / 2)).toBeGreaterThan(0.8);
    // A departing scooter's lane passes behind it.
    expect(SCOOTER_RIDE.laneZ - (cart.z + cart.depth / 2)).toBeGreaterThan(0.9);
  });

  it('leaves the walk along the shop front and the way to the cart open', () => {
    const cart = part(MERCH_CART), front = zone(CART_FRONT);
    const lines = [[-10.5, 1.2, 11, 1.2], [CHICKEN_SHOP.door.x, -1, CHICKEN_SHOP.door.x, 1.3], [CHICKEN_SHOP.door.x, 1.3, cart.x, (front.minZ + front.maxZ) / 2]];
    for (const [fromX, fromZ, toX, toZ] of lines) {
      const steps = Math.ceil(Math.hypot(toX - fromX, toZ - fromZ) / 0.1);
      for (let step = 0; step < steps; step++) {
        const a = step / steps, b = (step + 1) / steps;
        expect(canStepBetween(fromX + (toX - fromX) * a, fromZ + (toZ - fromZ) * a, fromX + (toX - fromX) * b, fromZ + (toZ - fromZ) * b, layout),
          [fromX, fromZ, toX, toZ].join(' ')).toBe(true);
      }
    }
  });
});
