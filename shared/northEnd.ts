// North End's authored layout is shared by the renderer, model generator and server.
export const PLAYER_RADIUS = 0.33;
export const TUNNEL = { x: 2.45, width: 6.2, frontZ: 4.4, backZ: 13.4, wall: 0.22, ceiling: 4.2 };
export const WORLD_LIMITS = { minX: -11.1, maxX: 11.1, minZ: -8.1, maxZ: TUNNEL.backZ - PLAYER_RADIUS };
export const CHEER_STANDS = [
  { x: -0.95, z: 0.5, width: 2, depth: 2.6 },
  { x: 5.85, z: 0.5, width: 2, depth: 2.6 },
] as const;
export const CHEER_ZONE = { x: TUNNEL.x, z: 0, halfWidth: 2.25, halfDepth: 1.4 };
export const TREES = [
  [-10.6, -6.5, 1.12], [-8.4, -7.3, 0.84], [9.6, -6.2, 1.12],
  [10.2, -4.4, 0.78], [-10.6, 4.6, 1.1], [-9.3, 6.9, 0.74],
  [7.0, 7.1, 0.86], [9.5, 6.4, 1.09],
] as const;
export const STAND = { x: -5.95, z: -5.32, width: 7.2, depth: 3.05 };
export const KIOSK = { x: 8.05, z: 3.04, width: 3.15, depth: 2.15 };
export const BOARD = { x: 2.45, z: -6.22, width: 8.32, centerY: 5.05, height: 4.68 };
export const BENCHES = [[-4.9, 6.45], [8.35, -1.65]] as const;

// Ground footprints use centre x/z and half-width/depth. The last six are the
// goal frames, flagpoles and floodlights drawn in scenery.ts.
const tunnelWallX = (TUNNEL.width - TUNNEL.wall) / 2;
const tunnelMidZ = (TUNNEL.frontZ + TUNNEL.backZ) / 2;
export const RECTANGULAR_OBSTACLES = [
  ...[-1, 1].map(side => [TUNNEL.x + side * tunnelWallX, tunnelMidZ, TUNNEL.wall / 2, tunnelMidZ - TUNNEL.frontZ]),
  ...CHEER_STANDS.map(s => [s.x, s.z, s.width / 2, s.depth / 2]),
  [STAND.x, STAND.z, STAND.width / 2, STAND.depth / 2],
  [KIOSK.x, KIOSK.z, KIOSK.width / 2 + 0.12, KIOSK.depth / 2 + 0.15],
  [BOARD.x, BOARD.z, BOARD.width / 2, 0.42],
  ...BENCHES.map(([x, z]) => [x, z, 0.91, 0.32]),
  [-9.77, -0.85, 0.14, 0.89], [-2.77, -0.85, 0.14, 0.89],
  [6.5, -6.9, 0.18, 0.18], [7.87, -6.9, 0.18, 0.18],
  [-10.48, -3.3, 0.23, 0.23], [9.86, 0.05, 0.23, 0.23],
];
export const TREE_TRUNKS = TREES.map(([x, z, scale]) => [x, z, 0.4 * scale] as const);

export function inCheerZone(x: number, z: number) {
  return Math.abs(x - CHEER_ZONE.x) <= CHEER_ZONE.halfWidth
    && Math.abs(z - CHEER_ZONE.z) <= CHEER_ZONE.halfDepth;
}

export function insideTunnel(x: number, z: number) {
  return Math.abs(x - TUNNEL.x) <= TUNNEL.width / 2 - TUNNEL.wall - PLAYER_RADIUS
    && z >= TUNNEL.frontZ && z <= WORLD_LIMITS.maxZ;
}

export function insideGround(x: number, z: number) {
  const { minX, maxX, minZ, maxZ } = WORLD_LIMITS;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
  const onPlaza = z <= 8.1 && Math.abs(x) + Math.abs(z) <= 18.35;
  return onPlaza || insideTunnel(x, z);
}

const spawnLanes = [-0.65, 0.65, -1.85, 1.85];
export function spawnPosition(index: number) {
  const slot = Math.abs(index % 24);
  return { x: TUNNEL.x + spawnLanes[slot % spawnLanes.length], z: 8.3 + Math.floor(slot / spawnLanes.length) * 0.83 };
}
