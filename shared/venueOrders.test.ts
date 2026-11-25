import { describe, expect, it } from 'vitest';
import { CHICKEN_SHOP } from './chickenShop.js';
import { getStadium } from './stadiums.js';
import { tableFootprint } from './venues.js';
import { CHICKEN_MENU_LABELS, CHICKEN_MENU_OBJECT, CHICKEN_MENUS, SCOOTER_RIDE, scooterDepartures, scooterPose, toastProgress,
  TOAST_SECONDS, type TableOrder } from './venueOrders.js';

const layout = getStadium('chicken-shop').layout;
const bikes = ['bike-1', 'bike-2'].map(id => CHICKEN_SHOP.furniture.find(item => item.id === id)!);

describe('venue orders', () => {
  it('names every menu with its particle', () => {
    for (const menu of CHICKEN_MENUS) expect(CHICKEN_MENU_OBJECT[menu].startsWith(CHICKEN_MENU_LABELS[menu])).toBe(true);
  });

  it('toasts for three seconds of playback after the goal only', () => {
    expect(toastProgress(-0.01)).toBeNull();
    expect(toastProgress(0)).toBe(0);
    expect(toastProgress(1.5)).toBeCloseTo(0.5);
    expect(toastProgress(TOAST_SECONDS)).toBeNull();
  });

  it('rides each scooter out along the south lane without crossing furniture, the 야장 tables or the other scooter', () => {
    const solids = [
      ...CHICKEN_SHOP.furniture.map(item => ({ id: item.id, x: item.x, z: item.z, hx: item.width / 2, hz: item.depth / 2 })),
      ...CHICKEN_SHOP.tables.map(tableFootprint).map(item => ({ id: 'table', x: item.x, z: item.z, hx: item.width / 2, hz: item.depth / 2 })),
    ];
    for (const bike of bikes) {
      const others = solids.filter(item => item.id !== bike.id);
      for (let t = 0; t < SCOOTER_RIDE.turn + SCOOTER_RIDE.drive; t += 0.05) {
        const pose = scooterPose(bike, t);
        expect(pose.visible && pose.riding).toBe(true);
        // The scooter model is 1.68 m long (tyres) and 0.62 m wide (handlebar); take its turned bounds.
        const sin = Math.abs(Math.sin(pose.rotation)), cos = Math.abs(Math.cos(pose.rotation));
        const hx = 0.84 * sin + 0.31 * cos, hz = 0.84 * cos + 0.31 * sin;
        for (const item of others) {
          const clear = Math.abs(pose.x - item.x) >= hx + item.hx || Math.abs(pose.z - item.z) >= hz + item.hz;
          expect(clear, `${bike.id} at ${t.toFixed(2)}s hits ${item.id}`).toBe(true);
        }
      }
      // It leaves past the alley's west end, out of sight, and is parked again later.
      const gone = scooterPose(bike, SCOOTER_RIDE.turn + SCOOTER_RIDE.drive + 0.1);
      expect(gone.visible).toBe(false);
      expect(gone.x).toBeLessThan(CHICKEN_SHOP.outdoor!.area.minX - 2);
      expect(scooterPose(bike, SCOOTER_RIDE.away)).toMatchObject({ x: bike.x, z: bike.z, rotation: 0, visible: true, riding: false });
      expect(scooterPose(bike, -1)).toMatchObject({ x: bike.x, z: bike.z, visible: true });
    }
    expect(layout.worldLimits.minX).toBeGreaterThan(SCOOTER_RIDE.exitX);
  });

  it('sends the scooters out in turn, one per mock order', () => {
    const order = (tableId: string, ats: number[]): TableOrder => ({ tableId, menu: 'fried', orderedBy: 'p', orderedAt: 0,
      eats: ats.map((at, index) => ({ participantId: 'p' + index, at })) });
    expect(scooterDepartures([], 2)).toEqual([undefined, undefined]);
    expect(scooterDepartures([order('t1', [10])], 2)).toEqual([10, undefined]);
    expect(scooterDepartures([order('t1', [10, 30]), order('t2', [20])], 2)).toEqual([30, 20]);
  });
});
