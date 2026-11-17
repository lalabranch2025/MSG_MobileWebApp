import { insideGround, PLAYER_RADIUS, RECTANGULAR_OBSTACLES, TREE_TRUNKS } from './northEnd.js';

export const MOVE_SPEED = 4.2;

export function isWalkable(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !insideGround(x, z)) return false;
  for (const [ox, oz, halfWidth, halfDepth] of RECTANGULAR_OBSTACLES) {
    if (Math.abs(x - ox) < halfWidth + PLAYER_RADIUS && Math.abs(z - oz) < halfDepth + PLAYER_RADIUS) return false;
  }
  return TREE_TRUNKS.every(([tx, tz, radius]) => Math.hypot(x - tx, z - tz) >= radius + PLAYER_RADIUS);
}

export function moveWithinWorld(x: number, z: number, dx: number, dz: number) {
  // Test one axis at a time so a diagonal input slides along benches and walls.
  const nextX = isWalkable(x + dx, z) ? x + dx : x;
  const nextZ = isWalkable(nextX, z + dz) ? z + dz : z;
  return { x: nextX, z: nextZ };
}
