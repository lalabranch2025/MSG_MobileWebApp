import { PLAYER_RADIUS } from './northEnd.js';
import type { Seat } from './seats.js';
import type { StadiumDefinition, StadiumLayout } from './stadiums.js';

/**
 * Indoor watch venues (chicken shop, pub). Coordinates follow the stadiums:
 * the main screen hangs on the north wall (minimum z) facing +z, and the
 * door is in the south wall (z = room.maxZ). A normal entry starts just inside
 * the door, facing the screen.
 */
export interface VenueRect { minX: number; maxX: number; minZ: number; maxZ: number }
export interface VenueFurniture { id: string; label: string; x: number; z: number; width: number; depth: number; height: number }
/** A chair relative to its table's centre. Without `yaw` it faces the table centre. */
export interface VenueChair { x: number; z: number; yaw?: number }
/**
 * Indoor chairs turn toward the main screen; outdoor talk tables keep chairs facing the table.
 * Bars, booths and high tables give their own `chairs`, heights and blocking `footprint`.
 */
export interface VenueTable {
  id: string; label: string; x: number; z: number; seats: 2 | 4 | 6; facing?: 'screen' | 'table';
  /** Chairs replacing the two default rows; `seats` then only names the table size. */
  chairs?: readonly VenueChair[];
  /** Table-top height (default 0.75) and size (default the width for `seats` × 0.8). */
  height?: number;
  top?: { width: number; depth: number };
  /** Seat cushion height; stools sit higher than chairs (default 0.48). */
  seatY?: number;
  /** The blocking area of the table and its chairs (default: top + 0.4 wide, 2.2 deep). */
  footprint?: { width: number; depth: number };
  /** How the scene draws its seats. */
  style?: 'chair' | 'stool' | 'bench';
  /** Bar stools mingle: they are not one closed conversation group like a table. */
  mingle?: boolean;
}
/**
 * Open ground outside the south door, such as the chicken shop's alley. The venue sits in
 * a building `buildingHeight` tall; the camera stays out of its upper floors.
 */
export interface VenueOutdoor { area: VenueRect; label: string; buildingHeight: number }
export interface VenueZone extends VenueRect { label: string }
export interface VenueSideScreen { x: number; z: number; yaw: number; width: number; height: number; y: number }
export interface IndoorSpec {
  /** Inner faces of the four walls. */
  room: VenueRect;
  wall: number;
  ceilingY: number;
  door: { x: number; width: number; height: number };
  screen: { x: number; width: number; height: number; centerY: number };
  sideScreens: readonly VenueSideScreen[];
  furniture: readonly VenueFurniture[];
  tables: readonly VenueTable[];
  /** Named areas; tables and the door take precedence. */
  zones: readonly VenueZone[];
  /** Open floor beside the first tables where "바로 관람" places guests. */
  directArea: VenueRect;
  defaultLabel: string;
  /** Chase-camera arm as a share of the stadium arm; small rooms need a shorter one. */
  cameraArm?: number;
  /** Seated guests can order food for their table (the chicken shop's bell). */
  tableOrders?: boolean;
  /** Bar orders, rounds, the halftime quiz, darts and scarves (the pub; see pubGames.ts). */
  pubGames?: boolean;
  /**
   * Whether people can walk through the door. The camera never passes through the
   * doorway, so a chase camera stays on the avatar's side of the wall.
   */
  doorOpen?: boolean;
  outdoor?: VenueOutdoor;
}
export interface VenueOverview {
  focus: { x: number; y: number; z: number };
  offset: { x: number; y: number; z: number };
  width: number;
  height: number;
}

/** Every venue may show any club demo match; the room creator chooses one. */
export const VENUE_MATCH_IDS = ['anfield-demo', 'tottenham-demo', 'old-trafford-demo', 'emirates-demo'] as const;

/** Matches a new room at this place may show. A stadium always shows its own home demo. */
export function selectableMatchIds(stadium: StadiumDefinition): readonly string[] {
  return stadium.kind === 'venue' ? VENUE_MATCH_IDS : [stadium.matchId];
}

export const TABLE_HEIGHT = 0.75;
const CHAIR_Z = 0.75;
const SEAT_Y = 0.48;
const CHAIR_X: Record<VenueTable['seats'], readonly number[]> = { 2: [0], 4: [-0.45, 0.45], 6: [-0.9, 0, 0.9] };

export function tableWidth(table: VenueTable) {
  return table.top?.width ?? (table.seats === 2 ? 0.7 : table.seats === 4 ? 1.2 : 2.1);
}
export function tableDepth(table: VenueTable) { return table.top?.depth ?? 0.8; }
export function tableHeight(table: VenueTable) { return table.height ?? TABLE_HEIGHT; }

/** The table and its chairs block walking as one footprint, so nobody is wedged between chairs. */
export function tableFootprint(table: VenueTable) {
  return { x: table.x, z: table.z, width: table.footprint?.width ?? tableWidth(table) + 0.4,
    depth: table.footprint?.depth ?? CHAIR_Z * 2 + 0.7 };
}

function tableSeats(table: VenueTable, screen: { x: number; z: number }): Seat[] {
  const y = table.seatY ?? SEAT_Y;
  const seat = (index: number, x: number, z: number, yaw: number) => ({ id: `venue-${table.id}-${index}`,
    label: `${table.label} ${index + 1}번 자리`, tableId: table.id, x, z, y, floorY: 0, yaw });
  if (table.chairs) return table.chairs.map((chair, index) => {
    const x = table.x + chair.x, z = table.z + chair.z;
    return seat(index, x, z, chair.yaw ?? Math.atan2(-chair.x, -chair.z));
  });
  return [-1, 1].flatMap(side => CHAIR_X[table.seats].map(offset => ({ side, offset })))
    .map(({ side, offset }, index) => {
      const x = table.x + offset, z = table.z + side * CHAIR_Z;
      // Chairs are turned toward the main screen, as fans do in a sports bar;
      // outdoor talk tables keep each chair facing across the table.
      const yaw = table.facing === 'table' ? (side < 0 ? 0 : Math.PI) : Math.atan2(screen.x - x, screen.z - z);
      return seat(index, x, z, yaw);
    });
}

const inside = (rect: VenueRect, x: number, z: number) =>
  x >= rect.minX && x <= rect.maxX && z >= rect.minZ && z <= rect.maxZ;

export function venueLayout(spec: IndoorSpec): StadiumLayout {
  const { room, door, wall } = spec;
  const screenZ = room.minZ + 0.06;
  const screen = { x: spec.screen.x, z: screenZ };
  // With an outdoor area the south wall splits the place at its middle, doorway included:
  // indoor chairs are taken from inside, alley chairs from outside.
  const split = room.maxZ + wall / 2;
  const indoorReach = { minX: room.minX, maxX: room.maxX, minZ: room.minZ, maxZ: split };
  const outdoorReach = spec.outdoor && { ...spec.outdoor.area, minZ: split };
  const seats = spec.tables.flatMap(table => tableSeats(table, screen)).map(seat => !outdoorReach ? seat
    : { ...seat, reachArea: seat.z > room.maxZ ? outdoorReach : indoorReach });
  // Walls are the edge of the walkable floor, inset by the avatar radius.
  const floor = { minX: room.minX + PLAYER_RADIUS, maxX: room.maxX - PLAYER_RADIUS,
    minZ: room.minZ + PLAYER_RADIUS, maxZ: room.maxZ - PLAYER_RADIUS };
  // The door leaf sits in the middle of the wall; a shut door leaves only its recess walkable.
  // An open door overlaps the outdoor ground, so walkers cross the wall without a gap.
  const outdoor = spec.outdoor?.area;
  const doorEnd = !spec.doorOpen ? room.maxZ + wall / 2 - PLAYER_RADIUS
    : outdoor ? outdoor.minZ + PLAYER_RADIUS + 0.05 : room.maxZ + wall / 2;
  const doorway = { minX: door.x - door.width / 2 + PLAYER_RADIUS, maxX: door.x + door.width / 2 - PLAYER_RADIUS,
    minZ: floor.maxZ, maxZ: doorEnd };
  const outside = outdoor && { minX: outdoor.minX + PLAYER_RADIUS, maxX: outdoor.maxX - PLAYER_RADIUS,
    minZ: outdoor.minZ + PLAYER_RADIUS, maxZ: outdoor.maxZ - PLAYER_RADIUS };
  // The room and its outdoor area together, for limits and the overview frame.
  const bounds = { minX: Math.min(room.minX - wall, outdoor?.minX ?? Infinity), maxX: Math.max(room.maxX + wall, outdoor?.maxX ?? -Infinity),
    minZ: room.minZ - wall, maxZ: Math.max(room.maxZ + wall, outdoor?.maxZ ?? -Infinity) };
  const insideTunnel = (x: number, z: number) =>
    Math.abs(x - door.x) <= door.width / 2 && z >= room.maxZ - 0.8 && z <= room.maxZ + wall;
  const lanes = [-0.4, 0.4];
  const spawnPosition = (index: number) => {
    const slot = Math.abs(index % 8);
    // Start a few steps inside so the chase camera has room behind the avatar.
    return { x: door.x + lanes[slot % 2], z: room.maxZ - 2 - Math.floor(slot / 2) * 0.8 };
  };
  const area = spec.directArea;
  const columns = Math.max(1, Math.floor((area.maxX - area.minX) / 1.2) + 1);
  const direct = Array.from({ length: 12 }, (_, slot) => ({
    x: area.minX + (slot % columns) * 1.2, z: area.minZ + Math.floor(slot / columns) * 0.8,
  }));
  const tableAt = (x: number, z: number) => spec.tables.find(table => {
    const footprint = tableFootprint(table);
    return Math.abs(x - table.x) <= footprint.width / 2 + 0.6 && Math.abs(z - table.z) <= footprint.depth / 2 + 0.6;
  });
  const zero = { x: screen.x, z: screen.z, width: 0, depth: 0 };
  return {
    tunnel: { x: door.x, width: door.width, frontZ: room.maxZ, backZ: room.maxZ + wall, wall, ceiling: door.height },
    board: { x: screen.x, z: screenZ, width: spec.screen.width, height: spec.screen.height, centerY: spec.screen.centerY },
    cheerStands: [], stand: zero, kiosk: zero, benches: [], trees: [], treeTrunks: [],
    worldLimits: bounds,
    cheerZone: { x: screen.x, z: screen.z, halfWidth: 0, halfDepth: 0 },
    obstacles: [
      ...spec.furniture.map(item => [item.x, item.z, item.width / 2, item.depth / 2]),
      ...spec.tables.map(tableFootprint).map(item => [item.x, item.z, item.width / 2, item.depth / 2]),
    ],
    seats, seatById: new Map(seats.map(seat => [seat.id, seat])),
    spawnPosition, terraceSpawnCount: direct.length, terraceSpawn: index => direct[Math.abs(index % direct.length)],
    insideGround: (x, z) => inside(floor, x, z) || inside(doorway, x, z) || Boolean(outside && inside(outside, x, z)),
    insideTunnel, inCheerZone: () => false,
    indoor: spec,
    overview: {
      focus: { x: (bounds.minX + bounds.maxX) / 2, y: 1.2, z: (bounds.minZ + bounds.maxZ) / 2 },
      offset: { x: 13, y: 17, z: 22 },
      width: bounds.maxX - bounds.minX + 8, height: bounds.maxZ - bounds.minZ + 8,
    },
    locationAt: (x, z) => {
      if (insideTunnel(x, z)) return '출입문';
      const table = tableAt(x, z);
      if (table) return table.label;
      const zone = spec.zones.find(item => inside(item, x, z));
      if (zone) return zone.label;
      return spec.outdoor && z > room.maxZ ? spec.outdoor.label : spec.defaultLabel;
    },
  };
}
