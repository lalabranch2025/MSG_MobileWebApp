import {
  BENCHES, BOARD, CHEER_STANDS, CHEER_ZONE, KIOSK, PLAYER_RADIUS, RECTANGULAR_OBSTACLES,
  STAND, TREES, TREE_TRUNKS, TUNNEL, WORLD_LIMITS, inCheerZone, insideGround, insideTunnel, spawnPosition,
} from './northEnd.js';
import { SEATS, SEAT_BY_ID, type Seat } from './seats.js';
import type { Pose } from './protocol.js';

type Footprint = { x: number; z: number; width: number; depth: number };
type Point = Pick<Pose, 'x' | 'z'>;

export interface StadiumLayout {
  tunnel: typeof TUNNEL;
  board: typeof BOARD;
  cheerStands: readonly Footprint[];
  stand: Footprint;
  kiosk: Footprint;
  benches: readonly (readonly [number, number])[];
  trees: readonly (readonly [number, number, number])[];
  worldLimits: typeof WORLD_LIMITS;
  cheerZone: typeof CHEER_ZONE;
  obstacles: readonly (readonly number[])[];
  treeTrunks: readonly (readonly [number, number, number])[];
  seats: readonly Seat[];
  seatById: ReadonlyMap<string, Seat>;
  spawnPosition: (index: number) => Point;
  terraceSpawnCount: number;
  terraceSpawn: (index: number) => Point;
  insideGround: (x: number, z: number) => boolean;
  insideTunnel: (x: number, z: number) => boolean;
  inCheerZone: (x: number, z: number) => boolean;
}

export interface StadiumDefinition {
  id: string;
  name: string;
  clubId: string;
  matchId: string;
  pitch: { length: number; width: number };
  layout: StadiumLayout;
}

function legacyTerraceSpawn(index: number): Point {
  const offsets = [-0.65, 0.65, -1.75, 1.75];
  const rows = [0, 0.95, -0.95];
  const slot = Math.abs(index % 12);
  return { x: CHEER_ZONE.x + offsets[slot % 4], z: CHEER_ZONE.z + rows[Math.floor(slot / 4)] };
}

export const LEGACY_LAYOUT: StadiumLayout = {
  tunnel: TUNNEL, board: BOARD, cheerStands: CHEER_STANDS, stand: STAND, kiosk: KIOSK,
  benches: BENCHES, trees: TREES, worldLimits: WORLD_LIMITS, cheerZone: CHEER_ZONE,
  obstacles: RECTANGULAR_OBSTACLES, treeTrunks: TREE_TRUNKS, seats: SEATS, seatById: SEAT_BY_ID,
  spawnPosition, terraceSpawnCount: 12, terraceSpawn: legacyTerraceSpawn, insideGround, insideTunnel, inCheerZone,
};

function clubLayout(homeName: string): StadiumLayout {
  const board = { ...BOARD, x: 7.7 };
  const tunnel = { ...TUNNEL, frontZ: 6.4 };
  const wallX = (tunnel.width - tunnel.wall) / 2;
  const wallMidZ = (tunnel.frontZ + tunnel.backZ) / 2;
  const tunnelWalls = [-1, 1].map(side => [
    tunnel.x + side * wallX, wallMidZ, tunnel.wall / 2, wallMidZ - tunnel.frontZ,
  ]);
  const insideClubTunnel = (x: number, z: number) =>
    Math.abs(x - tunnel.x) <= tunnel.width / 2 - tunnel.wall - PLAYER_RADIUS
      && z >= tunnel.frontZ && z <= WORLD_LIMITS.maxZ;
  const insideClubGround = (x: number, z: number) => {
    const { minX, maxX, minZ, maxZ } = WORLD_LIMITS;
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    return (z <= 8.1 && Math.abs(x) + Math.abs(z) <= 18.35) || insideClubTunnel(x, z);
  };
  const seats = SEATS.map(seat => ({
    ...seat,
    label: seat.label.replace('포레스트', homeName + ' A').replace('코랄', homeName + ' B'),
    yaw: Math.atan2(board.x - seat.x, board.z - seat.z),
  }));
  // Keep the first arrivals within speaking distance behind the same seat bank.
  // The deck's geometry is shared with server collision; distant stadium scenery is outside it.
  const terraceSpawn = (index: number): Point => {
    const slot = Math.abs(index % 20);
    return { x: CHEER_STANDS[0].x + [-0.42, 0.42, -1.26, 1.26, -2.1][slot % 5], z: 2.75 + Math.floor(slot / 5) * 0.84 };
  };
  const cheerZone = { x: 1.75, z: 0.7, halfWidth: 7.5, halfDepth: 3.7 };
  return {
    ...LEGACY_LAYOUT, board, tunnel, seats, seatById: new Map(seats.map(seat => [seat.id, seat])),
    insideGround: insideClubGround, insideTunnel: insideClubTunnel,
    trees: [], treeTrunks: [],
    obstacles: [...tunnelWalls, ...RECTANGULAR_OBSTACLES.slice(2, -6)].map(obstacle => obstacle[0] === BOARD.x && obstacle[1] === BOARD.z
      ? [board.x, board.z, board.width / 2, 0.42] : obstacle),
    terraceSpawn, terraceSpawnCount: 20, cheerZone,
    inCheerZone: (x, z) => Math.abs(x - cheerZone.x) <= cheerZone.halfWidth && Math.abs(z - cheerZone.z) <= cheerZone.halfDepth,
  };
}

export const STADIUMS: readonly StadiumDefinition[] = [
  { id: 'north-end', name: '야간 응원석', clubId: 'forest-demo', matchId: 'north-end-derby',
    pitch: { length: 12, width: 8 }, layout: LEGACY_LAYOUT },
  { id: 'anfield', name: '안필드', clubId: 'liverpool', matchId: 'anfield-demo',
    pitch: { length: 101, width: 68 }, layout: clubLayout('리버풀') },
  { id: 'tottenham', name: '토트넘 홋스퍼 스타디움', clubId: 'tottenham', matchId: 'tottenham-demo',
    pitch: { length: 105, width: 68 }, layout: clubLayout('토트넘') },
];

export const STADIUM_BY_ID = new Map(STADIUMS.map(stadium => [stadium.id, stadium]));
export const PLAYABLE_STADIUMS = STADIUMS.filter(stadium => stadium.id !== 'north-end');

export function getStadium(id?: string): StadiumDefinition {
  return STADIUM_BY_ID.get(id ?? 'north-end') ?? STADIUMS[0];
}

export { PLAYER_RADIUS };
