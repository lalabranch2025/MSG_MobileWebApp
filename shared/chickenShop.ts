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
// Red plastic tables in the alley for talking. They sit 4.5 m apart and more than
// 3.5 m from the nearest indoor chair, so each one is its own conversation.
const alleyTables: VenueTable[] = [
  { id: 'y1', label: '야장 1번 테이블', x: -7.0, z: 3.4, seats: 4, facing: 'table' },
  { id: 'y2', label: '야장 2번 테이블', x: -2.5, z: 3.4, seats: 4, facing: 'table' },
];

export const MERCH_CART = 'merch-cart';
/** Where a standing guest can order: at the counter (food to take away or deliver) and at the cart (merchandise). */
export const COUNTER_FRONT = '카운터 앞', CART_FRONT = '굿즈 리어카 앞';

/** The chicken shop and its alley. Neighbouring buildings are solids outside the walkable ground. */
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
    // Alley: delivery scooters parked nose-out toward the lane, 1.5 m apart so either can
    // pull away (see SCOOTER_RIDE), a utility pole and the dead-end wall.
    // The merchandise cart stands out in the alley to the right of the door, its table toward
    // the lit shop front (a small copy of the stadium squares' market stall). The walk along
    // the shop front (z 1.2) and the scooters' lane (z 5.65) pass either side of it.
    { id: MERCH_CART, label: '굿즈 리어카', x: 3.45, z: 3.35, width: 2.3, depth: 1.7, height: 2.2 },
    { id: 'bike-1', label: '배달 오토바이', x: 6.25, z: 4.4, width: 0.7, depth: 1.8, height: 1.25 },
    { id: 'bike-2', label: '배달 오토바이', x: 7.75, z: 4.4, width: 0.7, depth: 1.8, height: 1.25 },
    { id: 'pole', label: '전봇대', x: 10.6, z: 5.6, width: 0.4, depth: 0.4, height: 9 },
    { id: 'end-wall', label: '막다른 담', x: 12.35, z: 3.2, width: 0.3, depth: 6, height: 2.2 },
    { id: 'parked-car', label: '주차된 차', x: -12.9, z: 3.2, width: 1.8, depth: 4.2, height: 1.5 },
    // Neighbours: the convenience store and laundry beside the shop, and villas across the alley.
    { id: 'store', label: '편의점', x: -10.2, z: -4.9, width: 4, depth: 10.2, height: 9 },
    { id: 'laundry', label: '세탁소', x: 10.2, z: -4.9, width: 4, depth: 10.2, height: 9 },
    { id: 'villa', label: '맞은편 빌라', x: 0, z: 9.9, width: 28, depth: 7.2, height: 10 },
  ],
  tables: [...tables, ...alleyTables],
  zones: [
    { label: '메인 화면 앞', minX: -8, maxX: 8, minZ: -10, maxZ: -8.6 },
    // Tables keep their own names up to 0.6 m from their chairs, so this is the strip along the
    // counter plus the aisle between the two table rows.
    { label: COUNTER_FRONT, minX: 4.4, maxX: 5.8, minZ: -8.5, maxZ: -3 },
    { label: CART_FRONT, minX: 2.2, maxX: 4.7, minZ: 0.9, maxZ: 2.3 },
    { label: '편의점 앞', minX: -12, maxX: -8.2, minZ: 0.2, maxZ: 2.6 },
  ],
  directArea: { minX: -3.6, maxX: -2.4, minZ: -8, maxZ: -4 },
  defaultLabel: '치킨집 홀',
  cameraArm: 0.65,
  tableOrders: true,
  // The door opens onto a 6 m alley in front of the shop.
  doorOpen: true,
  outdoor: { area: { minX: -12, maxX: 12, minZ: 0.2, maxZ: 6.2 }, label: '새벽치킨 앞 골목', buildingHeight: 9 },
};

export const CHICKEN_SHOP_LAYOUT = venueLayout(CHICKEN_SHOP);
