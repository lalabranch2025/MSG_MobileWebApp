export const MOVE_SPEED = 4.2;
export const WORLD_LIMITS = { minX: -11.1, maxX: 11.1, minZ: -8.1, maxZ: 8.1 };

// The scene and the server use the same footprints, including room for the avatar.
export const TREES = [
  [-10.6, -6.5, 1.12], [-8.4, -7.3, 0.84], [9.6, -6.2, 1.12],
  [10.2, -4.4, 0.78], [-10.6, 4.6, 1.1], [-9.3, 6.9, 0.74],
  [6.0, 7.1, 0.86], [9.5, 6.4, 1.09],
] as const;

export const STAND = { x: -5.95, z: -5.32, width: 7.2, depth: 3.05 };
export const KIOSK = { x: 8.05, z: 3.04, width: 3.15, depth: 2.15 };
export const BOARD = { x: 2.45, z: -6.22, width: 6.0 };
export const BENCHES = [[-4.9, 6.45], [2.2, 6.45], [8.35, -1.65]] as const;

const radius = 0.33;
const footprints = [
  [STAND.x, STAND.z, STAND.width / 2, STAND.depth / 2],
  [KIOSK.x, KIOSK.z, KIOSK.width / 2 + 0.12, KIOSK.depth / 2 + 0.15],
  [BOARD.x, BOARD.z, BOARD.width / 2, 0.42],
  ...BENCHES.map(([x, z]) => [x, z, 0.91, 0.32]),
  [-9.77, -0.85, 0.14, 0.89], [-1.73, -0.85, 0.14, 0.89],
  [6.5, -6.9, 0.18, 0.18], [7.87, -6.9, 0.18, 0.18],
  [-10.48, -3.3, 0.23, 0.23], [9.86, 0.05, 0.23, 0.23],
];

export function isWalkable(x: number, z: number): boolean {
  const { minX, maxX, minZ, maxZ } = WORLD_LIMITS;
  if (!Number.isFinite(x) || !Number.isFinite(z) ||
      x < minX || x > maxX || z < minZ || z > maxZ ||
      Math.abs(x) + Math.abs(z) > 18.35) return false;
  for (const [ox, oz, halfWidth, halfDepth] of footprints) {
    if (Math.abs(x - ox) < halfWidth + radius && Math.abs(z - oz) < halfDepth + radius) return false;
  }
  return TREES.every(([tx, tz, scale]) => Math.hypot(x - tx, z - tz) >= 0.4 * scale + radius);
}

export function moveWithinWorld(x: number, z: number, dx: number, dz: number) {
  // Test one axis at a time so a diagonal input slides along benches and walls.
  const nextX = isWalkable(x + dx, z) ? x + dx : x;
  const nextZ = isWalkable(nextX, z + dz) ? z + dz : z;
  return { x: nextX, z: nextZ };
}

export function spawnPosition(index: number) {
  const slot = Math.abs(index % 24);
  return { x: 0.7 + (slot % 6) * 0.86, z: 1.68 + Math.floor(slot / 6) * 0.86 };
}
