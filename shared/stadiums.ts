import {
  BENCHES, BOARD, CHEER_STANDS, CHEER_ZONE, KIOSK, PLAYER_RADIUS, RECTANGULAR_OBSTACLES,
  STAND, TREES, TREE_TRUNKS, TUNNEL, WORLD_LIMITS, inCheerZone, insideGround, insideTunnel, spawnPosition,
} from './northEnd.js';
import { SEATS, SEAT_BY_ID, type Seat } from './seats.js';
import { createGoals, goalObstacles, type StadiumGoal } from './goals.js';
import type { Pose } from './protocol.js';
import { ANFIELD_DISTRICT } from './anfieldDistrict.js';
import { FAN_TABLE } from './matchdayPlaces.js';
import { MANCHESTER_DISTRICT } from './manchesterDistrict.js';
import { LONDON_DISTRICT } from './londonDistrict.js';
import { insideCityDistrict, type CityDistrict } from './cityDistrict.js';
import type { IndoorSpec, VenueOverview } from './venues.js';
import { CHICKEN_SHOP_LAYOUT } from './chickenShop.js';
import { PUB_LAYOUT } from './pub.js';
import { createTerraces, terraceAt, terraceHeight, terraceLocal, terracePoint, terraceSeats, terraceWalkable, type Terrace, type TerraceStyle } from './terraces.js';

type Footprint = { x: number; z: number; width: number; depth: number };
type Point = Pick<Pose, 'x' | 'z'>;

export type StadiumBoard = typeof BOARD & {
  depth?: number;
  mount?: 'suspended';
  undersideClearance?: number;
  supportInset?: number;
  supportWidth?: number;
};

export interface StadiumPlaza {
  photo: { x: number; z: number; radius: number };
  meet: { x: number; z: number; radius: number };
}

export interface StadiumField {
  centerX: number;
  centerZ: number;
  nearZ: number;
  farZ: number;
  width: number;
  length: number;
  apron: number;
}

export interface StadiumLayout {
  tunnel: typeof TUNNEL;
  gatePosts?: readonly Footprint[];
  board: StadiumBoard;
  plaza?: StadiumPlaza;
  cityDistrict?: CityDistrict;
  field?: StadiumField;
  goals?: readonly StadiumGoal[];
  walkBoundary?: readonly Point[];
  terraces?: readonly Terrace[];
  groundHeight?: (x: number, z: number) => number;
  walkableAt?: (x: number, z: number) => boolean;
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
  /** Indoor venues only: the authored room that also drives camera walls and the cutaway. */
  indoor?: IndoorSpec;
  /** Orthographic framing that replaces the pitch-based stadium overview. */
  overview?: VenueOverview;
  /** A place name shown in the world card, checked before the stadium labels. */
  locationAt?: (x: number, z: number) => string | undefined;
}

export interface StadiumDefinition {
  id: string;
  name: string;
  /** Stadiums are club home grounds; venues are neutral indoor watch places. */
  kind: 'stadium' | 'venue';
  /** One line for the lobby and page header. Stadiums fall back to the home club. */
  tagline?: string;
  clubId?: string;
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

function clubLayout(style: TerraceStyle, length: number, width: number): StadiumLayout {
  const tunnel = { ...TUNNEL, frontZ: 6.4 };
  const field: StadiumField = {
    centerX: tunnel.x, centerZ: -14 - length / 2, nearZ: -14, farZ: -14 - length,
    width, length, apron: 5.5,
  };
  const board: StadiumBoard = { x: field.centerX, z: field.centerZ, width: 40, height: 22.5, centerY: 20.25,
    depth: 40, mount: 'suspended', undersideClearance: 6 };
  // Floor inlays reuse the removed stand/bench areas and leave the central entry lane open.
  const plaza: StadiumPlaza = {
    photo: { x: -5.95, z: -5.32, radius: 3 },
    meet: { x: 8.35, z: -1.65, radius: 1.8 },
  };
  const groundLimits = { minX: field.centerX - width / 2 - field.apron,
    maxX: field.centerX + width / 2 + field.apron, minZ: field.farZ - field.apron, maxZ: WORLD_LIMITS.maxZ };
  const terraces = createTerraces(field.centerX, field.nearZ, field.farZ, width, length, style === 'tottenham', style);
  const corners = terraces.flatMap(terrace => [-1, 1].flatMap(side => [0, terrace.rows * terrace.rowDepth]
    .map(d => terracePoint(terrace, side * terrace.width / 2, d))));
  const worldLimits = { minX: Math.min(groundLimits.minX, ...corners.map(p => p.x)),
    maxX: Math.max(groundLimits.maxX, ...corners.map(p => p.x)),
    minZ: Math.min(groundLimits.minZ, ...corners.map(p => p.z)),
    maxZ: Math.max(groundLimits.maxZ, ...corners.map(p => p.z)) };
  const apronEndZ = 4, deckBackZ = 8.1, deckCornerSum = 18.35;
  const tunnelHalfWidth = tunnel.width / 2 - tunnel.wall - PLAYER_RADIUS;
  // The visible perimeter uses this same field/deck/tunnel outline; there is no interior fence.
  const walkBoundary = [
    { x: groundLimits.minX, z: groundLimits.minZ }, { x: groundLimits.maxX, z: groundLimits.minZ },
    { x: groundLimits.maxX, z: apronEndZ }, { x: WORLD_LIMITS.maxX, z: apronEndZ },
    { x: WORLD_LIMITS.maxX, z: deckCornerSum - WORLD_LIMITS.maxX }, { x: deckCornerSum - deckBackZ, z: deckBackZ },
    { x: tunnel.x + tunnelHalfWidth, z: deckBackZ }, { x: tunnel.x + tunnelHalfWidth, z: groundLimits.maxZ },
    { x: tunnel.x - tunnelHalfWidth, z: groundLimits.maxZ }, { x: tunnel.x - tunnelHalfWidth, z: deckBackZ },
    { x: deckBackZ - deckCornerSum, z: deckBackZ }, { x: WORLD_LIMITS.minX, z: deckCornerSum + WORLD_LIMITS.minX },
    { x: WORLD_LIMITS.minX, z: apronEndZ }, { x: groundLimits.minX, z: apronEndZ },
  ];
  const wallX = (tunnel.width - tunnel.wall) / 2;
  const wallMidZ = (tunnel.frontZ + tunnel.backZ) / 2;
  const gatePosts = [-1, 1].map(side => ({
    x: tunnel.x + side * wallX, z: tunnel.frontZ - 0.05, width: 0.48, depth: 0.65,
  }));
  const tunnelWalls = [-1, 1].map(side => [
    tunnel.x + side * wallX, wallMidZ, tunnel.wall / 2, wallMidZ - tunnel.frontZ,
  ]);
  const insideClubTunnel = (x: number, z: number) =>
    Math.abs(x - tunnel.x) <= tunnelHalfWidth
      && z >= tunnel.frontZ && z <= WORLD_LIMITS.maxZ;
  const insideClubGround = (x: number, z: number) => {
    if (terraceAt(terraces, x, z)) return true;
    const { minX, maxX, minZ, maxZ } = groundLimits;
    if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
    // The full-width front apron connects the original fan deck to every side of the pitch.
    const onField = z <= apronEndZ;
    const onDeck = x >= WORLD_LIMITS.minX && x <= WORLD_LIMITS.maxX
      && z <= deckBackZ && Math.abs(x) + Math.abs(z) <= deckCornerSum;
    return onField || onDeck || insideClubTunnel(x, z);
  };
  const goals = createGoals(field.centerX, field.nearZ, field.farZ);
  const seats = terraceSeats(terraces);
  const firstStand = terraces.find(terrace => terrace.id === 'near-left')!;
  // The first friends share one side of the stair aisle so nearest-seat admission
  // keeps their chairs adjacent and their proximity conversation at full volume.
  const terraceSpawn = (index: number): Point => {
    const slot = Math.abs(index % 20);
    return terracePoint(firstStand, [-2.1, -1.26, -2.94, -0.42, 0.42][slot % 5], -0.5 - Math.floor(slot / 5) * 0.84);
  };
  const groundHeight = (x: number, z: number) => {
    const terrace = terraceAt(terraces, x, z);
    if (!terrace) return 0;
    const { u, d } = terraceLocal(terrace, x, z);
    return terraceHeight(terrace, u, d);
  };
  const walkableAt = (x: number, z: number) => {
    const terrace = terraceAt(terraces, x, z);
    return !terrace || terraceWalkable(terrace, x, z, PLAYER_RADIUS);
  };
  const cheerZone = { x: 1.75, z: 0.7, halfWidth: 7.5, halfDepth: 3.7 };
  return {
    ...LEGACY_LAYOUT, board, plaza, field, goals, worldLimits, walkBoundary, tunnel, gatePosts, terraces, groundHeight, walkableAt,
    cheerStands: [], benches: [], seats, seatById: new Map(seats.map(seat => [seat.id, seat])),
    insideGround: insideClubGround, insideTunnel: insideClubTunnel,
    trees: [], treeTrunks: [],
    // The centre-hung screen has no ground supports; all plaza markings are flush with the paving.
    obstacles: [...tunnelWalls, ...gatePosts.map(post => [post.x, post.z, post.width / 2, post.depth / 2]),
      [KIOSK.x, KIOSK.z, KIOSK.width / 2 + 0.12, KIOSK.depth / 2 + 0.15], ...goals.flatMap(goalObstacles)],
    terraceSpawn, terraceSpawnCount: 20, cheerZone,
    inCheerZone: (x, z) => Math.abs(x - cheerZone.x) <= cheerZone.halfWidth && Math.abs(z - cheerZone.z) <= cheerZone.halfDepth,
  };
}

function withCityDistrict(layout: StadiumLayout, district: CityDistrict): StadiumLayout {
  const { square } = district;
  return {
    ...layout,
    cityDistrict: district,
    worldLimits: { ...layout.worldLimits, maxZ: square.z + square.depth / 2 },
    insideGround: (x, z) => layout.insideGround(x, z) || insideCityDistrict(district, x, z),
    obstacles: [...layout.obstacles, [FAN_TABLE.x, FAN_TABLE.z, FAN_TABLE.width / 2, FAN_TABLE.depth / 2], ...[...district.buildings, ...district.barriers]
      .map(item => [item.x, item.z, item.width / 2, item.depth / 2])],
  };
}

export const STADIUMS: readonly StadiumDefinition[] = [
  { id: 'north-end', kind: 'stadium', name: '야간 응원석', clubId: 'forest-demo', matchId: 'north-end-derby',
    pitch: { length: 12, width: 8 }, layout: LEGACY_LAYOUT },
  { id: 'anfield', kind: 'stadium', name: '안필드', clubId: 'liverpool', matchId: 'anfield-demo',
    pitch: { length: 101, width: 68 }, layout: withCityDistrict(clubLayout('anfield', 101, 68), ANFIELD_DISTRICT) },
  { id: 'tottenham', kind: 'stadium', name: '토트넘 홋스퍼 스타디움', clubId: 'tottenham', matchId: 'tottenham-demo',
    pitch: { length: 105, width: 68 }, layout: clubLayout('tottenham', 105, 68) },
  { id: 'old-trafford', kind: 'stadium', name: '올드 트래퍼드', clubId: 'manchester-united', matchId: 'old-trafford-demo',
    pitch: { length: 105, width: 68 }, layout: withCityDistrict(clubLayout('old-trafford', 105, 68), MANCHESTER_DISTRICT) },
  { id: 'emirates', kind: 'stadium', name: '에미레이츠 스타디움', clubId: 'arsenal', matchId: 'emirates-demo',
    pitch: { length: 105, width: 68 }, layout: withCityDistrict(clubLayout('emirates', 105, 68), LONDON_DISTRICT) },
  // Venues have no pitch; the footprint records the room so stadium-only code never reads a zero size.
  { id: 'chicken-shop', kind: 'venue', name: '새벽치킨', tagline: '서울 골목 치킨집 · 집관 장소', matchId: 'anfield-demo',
    pitch: { length: 10, width: 16 }, layout: CHICKEN_SHOP_LAYOUT },
  // Working name; check for an identical real pub before any public use.
  { id: 'corner-flag', kind: 'venue', name: 'The Corner Flag', tagline: '런던 동네 펍 · 집관 장소', matchId: 'emirates-demo',
    pitch: { length: 12, width: 18 }, layout: PUB_LAYOUT },
];

export const STADIUM_BY_ID = new Map(STADIUMS.map(stadium => [stadium.id, stadium]));
export const PLAYABLE_STADIUMS = STADIUMS.filter(stadium => stadium.kind === 'stadium' && stadium.id !== 'north-end');
export const VENUES = STADIUMS.filter(stadium => stadium.kind === 'venue');

export function getStadium(id?: string): StadiumDefinition {
  return STADIUM_BY_ID.get(id ?? 'north-end') ?? STADIUMS[0];
}

export { PLAYER_RADIUS };
