import { venueLayout, type IndoorSpec, type VenueTable } from './venues.js';

// Table centres: columns 4.5 m and rows 5.0 m apart keep the nearest chairs of
// different tables at least 3.5 m apart (voice gain 0.25 or less), while every
// chair at one table stays within the 2 m full-volume radius.
const columns = [-5.2, -0.7, 3.8];
const rows = [-7.0, -2.0];
const tables: VenueTable[] = rows.flatMap((z, row) => columns.map((x, column) => {
  const number = row * columns.length + column + 1;
  return { id: `t${number}`, label: `${number}번 테이블`, x, z, seats: 4 as const };
}));

/** Grey-box chicken shop for the shared venue foundation; art arrives in later steps. */
export const CHICKEN_SHOP: IndoorSpec = {
  room: { minX: -8, maxX: 8, minZ: -10, maxZ: 0 },
  wall: 0.2,
  ceilingY: 3.0,
  // The door opens onto the aisle between the second and third table columns.
  door: { x: 1.55, width: 1.6, height: 2.3 },
  screen: { x: 0, width: 4.27, height: 2.4, centerY: 1.75 },
  sideScreens: [{ x: -7.85, z: -4.5, yaw: Math.PI / 2, width: 1.6, height: 0.9, y: 1.9 }],
  furniture: [
    // The counter's front is the service top; the owner stands between it and the fryer line.
    { id: 'counter', label: '카운터', x: 6.8, z: -5.75, width: 2, depth: 5.5, height: 1.05 },
    { id: 'fridge', label: '음료 냉장고', x: 7.25, z: -9.35, width: 1.1, depth: 0.8, height: 2.0 },
    { id: 'aircon', label: '스탠드 에어컨', x: 7.55, z: -0.5, width: 0.5, depth: 0.45, height: 1.85 },
  ],
  tables,
  zones: [
    { label: '메인 화면 앞', minX: -8, maxX: 8, minZ: -10, maxZ: -8.6 },
    { label: '카운터 앞', minX: 5.2, maxX: 5.8, minZ: -8.5, maxZ: -3 },
  ],
  directArea: { minX: -3.6, maxX: -2.4, minZ: -8, maxZ: -4 },
  defaultLabel: '치킨집 홀',
  cameraArm: 0.65,
};

export const CHICKEN_SHOP_LAYOUT = venueLayout(CHICKEN_SHOP);
