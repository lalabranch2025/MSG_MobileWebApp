import { venueLayout, type IndoorSpec, type VenueChair, type VenueFurniture, type VenueTable } from './venues.js';

/**
 * 「The Corner Flag」 (working name), a Victorian corner pub in London: an 18 × 12 m bar room
 * with the big screen on the north wall and the door to the street in the south wall.
 * Tables and booths are each one conversation group: their chairs sit within 2 m of each
 * other and at least 3.5 m from any other group's chairs. The island bar's stools mingle.
 * Taps and the bar are fixtures only; nothing alcoholic is shown or served (decision A).
 */
const room = { minX: -9, maxX: 9, minZ: -12, maxZ: 0 };
/** Ceiling beams across the room, north to south. */
export const PUB_BEAM_Z = [0, 1, 2, 3, 4].map(index => room.minZ + 1.5 + index * 2.4);
export const PUB_CEILING_Y = 3.4;
/**
 * Where fans hang their scarves: the north face of every beam but the one nearest the
 * screen (it would cover the picture's top), five along each.
 */
export const PUB_SCARF_SLOTS = PUB_BEAM_Z.slice(1).flatMap(z => [-6.6, -3.3, 0, 3.3, 6.6].map(x => ({ x, z: z - 0.16 })));

// Booths against the west wall: a bench on each side, two people per bench, facing each other.
function booth(id: string, label: string, z: number): VenueTable {
  const chairs: VenueChair[] = [-1, 1].flatMap(side => [-0.3, 0.5].map(x => ({ x, z: side * 0.75, yaw: side < 0 ? 0 : Math.PI })));
  return { id, label, x: -7.9, z, seats: 4, chairs, style: 'bench', top: { width: 2.0, depth: 0.7 },
    footprint: { width: 2.2, depth: 2.3 } };
}
const boothWalls = (id: string, z: number): VenueFurniture[] => [-1, 1].map(side => ({
  id: `${id}-${side < 0 ? 'n' : 's'}`, label: '부스 칸막이', x: -7.9, z: z + side * 1.15, width: 2.2, depth: 0.12, height: 1.35,
}));
// Island bar: stools along both long sides, facing the counter.
const barStools: VenueChair[] = [-1, 1].flatMap(side => [-1.35, -0.45, 0.45, 1.35].map(x => ({ x, z: side * 1.3, yaw: side < 0 ? 0 : Math.PI })));
const highStools: VenueChair[] = [[-0.6, 0], [0.6, 0], [0, -0.6], [0, 0.6]].map(([x, z]) => ({ x, z }));

const tables: VenueTable[] = [
  booth('b1', '1번 부스', -9.3),
  booth('b2', '2번 부스', -4.2),
  { id: 'bar', label: '바', x: 0, z: -7.5, seats: 6, chairs: barStools, style: 'stool', mingle: true,
    top: { width: 4.0, depth: 1.8 }, height: 1.1, seatY: 0.78, footprint: { width: 4.4, depth: 3.3 } },
  { id: 'high', label: '하이 테이블', x: 7.0, z: -3.2, seats: 4, chairs: highStools, style: 'stool',
    top: { width: 0.8, depth: 0.8 }, height: 1.05, seatY: 0.78, footprint: { width: 1.9, depth: 1.9 } },
  { id: 't1', label: '1번 테이블', x: -2.4, z: -1.9, seats: 4 },
  { id: 't2', label: '2번 테이블', x: 2.4, z: -1.9, seats: 4 },
  // The pub garden on the pavement: wooden picnic tables with benches.
  ...[['g1', -7.1], ['g2', -2.6], ['g3', 5.6]].map(([id, x], index): VenueTable => ({
    id: String(id), label: `정원 ${index + 1}번 테이블`, x: Number(x), z: 3.3, seats: 4, facing: 'table', style: 'bench' })),
];

export const MERCH_SHELF = 'merch-shelf';
/** Where a standing guest can buy merchandise. Food is ordered from the bar (BAR_REACH in pubGames.ts). */
export const SHELF_FRONT = '굿즈 선반 앞';

export const PUB: IndoorSpec = {
  room,
  wall: 0.2,
  ceilingY: PUB_CEILING_Y,
  door: { x: 0, width: 1.8, height: 2.4 },
  // 16:9 under the beams; the fireplace and the west wall carry two smaller TVs.
  screen: { x: 0, width: 4.98, height: 2.8, centerY: 1.9 },
  sideScreens: [
    { x: -8.85, z: -6.75, yaw: Math.PI / 2, width: 1.6, height: 0.9, y: 2.35 },
    { x: 8.85, z: -6.4, yaw: -Math.PI / 2, width: 1.4, height: 0.79, y: 2.45 },
  ],
  furniture: [
    ...boothWalls('booth-1', -9.3), ...boothWalls('booth-2', -4.2),
    // Nobody walks between the oche and the dartboard on the east wall.
    { id: 'darts-lane', label: '다트 구역', x: 7.8, z: -9.2, width: 2.4, depth: 1.4, height: 0.9 },
    { id: 'fireplace', label: '벽난로', x: 8.6, z: -6.4, width: 0.8, depth: 2.0, height: 1.3 },
    // Club merchandise on a shelf against the south wall, east of the door.
    { id: MERCH_SHELF, label: '굿즈 선반', x: 6.5, z: -0.35, width: 2.2, depth: 0.5, height: 2.0 },
    // Street: an A-board, a red pillar box and two lamps on the pavement, which ends at the kerb
    // (bollards); terraced houses across the 6 m road and shops either side close the scene.
    { id: 'a-board', label: '칠판 간판', x: 1.65, z: 0.75, width: 0.6, depth: 0.5, height: 1.0 },
    { id: 'postbox', label: '빨간 우체통', x: 3.3, z: 0.75, width: 0.5, depth: 0.5, height: 1.5 },
    { id: 'lamp-w', label: '가로등', x: -4.6, z: 4.85, width: 0.3, depth: 0.3, height: 4.5 },
    { id: 'lamp-e', label: '가로등', x: 2.9, z: 4.85, width: 0.3, depth: 0.3, height: 4.5 },
    { id: 'shop-w', label: '옆 가게', x: -11.2, z: -6.0, width: 4, depth: 12.4, height: 8 },
    { id: 'shop-e', label: '옆 가게', x: 11.2, z: -6.0, width: 4, depth: 12.4, height: 8 },
    { id: 'houses', label: '맞은편 테라스 하우스', x: 0, z: 16.6, width: 34, depth: 7.2, height: 9 },
  ],
  tables,
  zones: [
    { label: '대형 스크린 앞', minX: -6.8, maxX: 9, minZ: -12, maxZ: -10.4 },
    { label: '다트 앞', minX: 5.2, maxX: 6.6, minZ: -10, maxZ: -8.4 },
    { label: '벽난로 앞', minX: 6.6, maxX: 8.2, minZ: -7.6, maxZ: -5.2 },
    { label: SHELF_FRONT, minX: 5.3, maxX: 7.7, minZ: -1.6, maxZ: -0.9 },
    { label: '펍 정원', minX: -9.5, maxX: -0.9, minZ: 0.2, maxZ: 5.2 },
  ],
  directArea: { minX: -3, maxX: 3, minZ: -11, maxZ: -10.2 },
  defaultLabel: '펍 홀',
  cameraArm: 0.75,
  pubGames: true,
  doorOpen: true,
  outdoor: { area: { minX: -9.5, maxX: 9.5, minZ: 0.2, maxZ: 5.2 }, label: '펍 앞 거리', buildingHeight: 8 },
};

export const PUB_LAYOUT = venueLayout(PUB);
