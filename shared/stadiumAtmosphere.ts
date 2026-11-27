/** Presentation data only: these people never become room players or reserve seats. */
export type AtmospherePhase = 'pre' | 'live' | 'halftime' | 'post';
export type AtmosphereQuality = 'auto' | 'low';
export type StaffRole = 'guide' | 'food' | 'shop' | 'club';
export interface AtmospherePoint { x: number; z: number }
export interface StaffSpec extends AtmospherePoint {
  id: string; role: StaffRole; label: string; yaw: number;
}
export interface WalkerRoute {
  id: string; points: readonly AtmospherePoint[]; count: number; speed: number;
}
export interface VisualStandSpec {
  terraceId: string;
  /** Includes the unchanged, walkable lower tier. One means a continuous rake. */
  tierCount: 1 | 2 | 3 | 4;
  addedRows: readonly number[];
  roofY: number;
  compact?: boolean;
  /** Height gained per added 1.4 m row; 0.78 (about 29 degrees) unless a steeper real rake is drawn. */
  rowRise?: number;
}
export interface StadiumAtmosphereConfig {
  seed: number;
  staff: readonly StaffSpec[];
  routes: readonly WalkerRoute[];
  gatherings: readonly AtmospherePoint[];
  visualStands: readonly VisualStandSpec[];
  /**
   * An enclosed bowl: the far corners climb to the top rows of the stands either side and
   * the stand backs rise to the roof, so no sky shows between the seating and the roof.
   */
  enclosed?: boolean;
}
/**
 * `near` is how many of the closest fans are drawn with full detail; all other
 * populated seats use the distant model (see CROWD_DENSITY in the client).
 */
export interface AtmosphereBudget { staff: number; walkers: number; near: number }
/** Initial scene budgets, not a claim about the frame rate of any device. */
export const ATMOSPHERE_BUDGETS: Readonly<Record<'base' | 'low', AtmosphereBudget>> = {
  base: { staff: 4, walkers: 12, near: 160 },
  low: { staff: 4, walkers: 4, near: 48 },
};

const staff: readonly StaffSpec[] = [
  { id: 'gate-guide', role: 'guide', label: '광장 안내 NPC', x: 7, z: 28.5, yaw: Math.PI },
  { id: 'club-store-staff', role: 'shop', label: '클럽 스토어 NPC', x: -16, z: 36, yaw: Math.PI / 2 },
  { id: 'cafe-staff', role: 'food', label: '카페 안내 NPC', x: -16, z: 54, yaw: Math.PI / 2 },
  { id: 'club-guide', role: 'club', label: '구단 이야기 NPC', x: 16, z: 54, yaw: -Math.PI / 2 },
];
// Keep the entire narrow entrance approach clear. These loops stay in the plaza,
// outside shops, canopies and rails; shared movement tests check their segments.
const routes: readonly WalkerRoute[] = [-1, 1].flatMap(side => [0, 1, 2].map(lane => {
  const x = side < 0 ? [-14, -7.8, -4.8][lane] : 10 + lane * 2.6;
  return { id: `plaza-${side}-${lane}`, count: 2, speed: 0.65 + lane * 0.09,
    points: [{ x, z: 31 + lane }, { x, z: 60 - lane },
      { x: x + 1.1, z: 60 - lane }, { x: x + 1.1, z: 31 + lane }] };
}));
const gatherings = [{ x: -14, z: 43 }, { x: -14, z: 58 }, { x: 15, z: 58 }, { x: 15, z: 46.5 }];

const configs: Readonly<Record<string, StadiumAtmosphereConfig>> = {
  anfield: { seed: 1892, staff, routes, gatherings, visualStands: [
    { terraceId: 'far', tierCount: 1, addedRows: [8], roofY: 24 },
    { terraceId: 'left', tierCount: 3, addedRows: [5, 5], roofY: 35 },
    { terraceId: 'right', tierCount: 2, addedRows: [7], roofY: 25 },
    { terraceId: 'near-left', tierCount: 2, addedRows: [7], roofY: 22, compact: true },
    { terraceId: 'near-right', tierCount: 2, addedRows: [7], roofY: 22, compact: true },
  ] },
  'old-trafford': { seed: 1910, staff, routes, gatherings, visualStands: [
    { terraceId: 'far', tierCount: 2, addedRows: [7], roofY: 28 },
    { terraceId: 'left', tierCount: 3, addedRows: [5, 5], roofY: 35 },
    { terraceId: 'right', tierCount: 1, addedRows: [7], roofY: 23 },
    { terraceId: 'near-left', tierCount: 2, addedRows: [7], roofY: 22, compact: true },
    { terraceId: 'near-right', tierCount: 2, addedRows: [7], roofY: 22, compact: true },
  ] },
  // A closed bowl after the real stadium: the single-tier South Stand climbs at 34 degrees to
  // about 34 m, the East and West Stands rise in four tiers (two small premium tiers) to about
  // 33.8 m, and the far corners close up to the same height under one continuous roof.
  tottenham: { seed: 1882, staff, routes, gatherings, enclosed: true, visualStands: [
    { terraceId: 'far', tierCount: 1, addedRows: [16], roofY: 37, rowRise: 0.95 },
    { terraceId: 'left', tierCount: 4, addedRows: [6, 3, 8], roofY: 36, rowRise: 0.9 },
    { terraceId: 'right', tierCount: 4, addedRows: [6, 3, 8], roofY: 36, rowRise: 0.9 },
    { terraceId: 'near-left', tierCount: 2, addedRows: [7], roofY: 36, compact: true },
    { terraceId: 'near-right', tierCount: 2, addedRows: [7], roofY: 36, compact: true },
  ] },
  // An even three-tier bowl under one ring roof; the Clock End stays lower above the entrance.
  emirates: { seed: 1886, staff, routes, gatherings, visualStands: [
    { terraceId: 'far', tierCount: 3, addedRows: [5, 5], roofY: 32 },
    { terraceId: 'left', tierCount: 3, addedRows: [5, 5], roofY: 32 },
    { terraceId: 'right', tierCount: 3, addedRows: [5, 5], roofY: 32 },
    { terraceId: 'near-left', tierCount: 2, addedRows: [7], roofY: 26, compact: true },
    { terraceId: 'near-right', tierCount: 2, addedRows: [7], roofY: 26, compact: true },
  ] },
};

export function getStadiumAtmosphere(stadiumId: string): StadiumAtmosphereConfig | undefined {
  return configs[stadiumId];
}

/** Stable visual variation shared by clients, without adding a network identity. */
export function atmosphereHash(value: string, seed = 0): number {
  let hash = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619) >>> 0;
  return hash / 4294967296;
}

/**
 * `atmosphereHash` with a MurmurHash3 finaliser. Seat ids differ only in their last
 * digits, which FNV alone spreads unevenly across a small block; use this where a
 * share of a 100-seat area must come out close to its target.
 */
export function mixedHash(value: string, seed = 0): number {
  let h = Math.floor(atmosphereHash(value, seed) * 4294967296) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
