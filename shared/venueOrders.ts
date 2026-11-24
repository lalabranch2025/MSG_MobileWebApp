/**
 * Venue table orders (phase 4). In-shop chicken is a free virtual prop; the Coupang Eats
 * group order is a mock flow that never places a real order, payment or delivery.
 */
export const CHICKEN_MENUS = ['fried', 'yangnyeom', 'half', 'pa'] as const;
export type ChickenMenu = (typeof CHICKEN_MENUS)[number];
export const CHICKEN_MENU_LABELS: Readonly<Record<ChickenMenu, string>> = {
  fried: '후라이드', yangnyeom: '양념', half: '반반', pa: '파닭',
};
/** The label with its object particle, for notices such as "○○님이 양념을 시켰어요". */
export const CHICKEN_MENU_OBJECT: Readonly<Record<ChickenMenu, string>> = {
  fried: '후라이드를', yangnyeom: '양념을', half: '반반을', pa: '파닭을',
};

/** One participant's mock order of the table's menu to their own address. */
export interface EatsOrder { participantId: string; at: number }
export interface TableOrder {
  tableId: string;
  menu: ChickenMenu;
  /** Participant ID, not a nickname; screens look the name up in the room's players. */
  orderedBy: string;
  orderedAt: number;
  eats: EatsOrder[];
}

/** Orders per guest: four in three seconds. */
export const ORDER_RATE = { count: 4, windowMs: 3000 } as const;
/** An order stays this long after the last person leaves its table, like a resumable session. */
export const ORDER_RETENTION_MS = 5 * 60_000;

/** The demo goal reaction lasts three seconds of real video playback. */
export const TOAST_SECONDS = 3;
export function toastProgress(sinceGoal: number): number | null {
  return sinceGoal >= 0 && sinceGoal < TOAST_SECONDS ? sinceGoal / TOAST_SECONDS : null;
}

/**
 * A departing delivery scooter, parked nose-out toward the lane: it pulls forward onto the
 * alley's south lane while turning west, rides past the parked car and leaves the scene,
 * then is back at its spot a while later. `rotation` turns the scooter model (front toward
 * +z) about y; -π/2 faces west. The small westward drift keeps the turning tail clear of
 * the neighbouring scooter (checked in the shared tests).
 */
export const SCOOTER_RIDE = { turn: 1.0, drive: 4.2, away: 25, laneZ: 5.65, exitX: -15, drift: -0.1 } as const;
export function scooterPose(spot: { x: number; z: number }, seconds: number) {
  const { turn, drive, away, laneZ, exitX, drift } = SCOOTER_RIDE;
  if (!(seconds >= 0) || seconds >= away) return { x: spot.x, z: spot.z, rotation: 0, visible: true, riding: false };
  if (seconds < turn) {
    const t = seconds / turn, ease = t * t * (3 - 2 * t);
    return { x: spot.x + drift * ease, z: spot.z + (laneZ - spot.z) * ease, rotation: -Math.PI / 2 * ease, visible: true, riding: true };
  }
  const start = spot.x + drift;
  if (seconds < turn + drive) {
    const t = (seconds - turn) / drive;
    return { x: start + (exitX - start) * t * t, z: laneZ, rotation: -Math.PI / 2, visible: true, riding: true };
  }
  return { x: exitX, z: laneZ, rotation: -Math.PI / 2, visible: false, riding: false };
}

/** The latest departure for each parked scooter: the n-th mock order takes scooter n mod count. */
export function scooterDepartures(orders: readonly TableOrder[], scooters: number): (number | undefined)[] {
  const all = orders.flatMap(order => order.eats.map(entry => entry.at)).sort((a, b) => a - b);
  const latest: (number | undefined)[] = Array.from({ length: scooters }, () => undefined);
  all.forEach((at, index) => { latest[index % scooters] = at; });
  return latest;
}
