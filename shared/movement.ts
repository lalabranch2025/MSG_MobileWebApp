import { insideGround, PLAYER_RADIUS, RECTANGULAR_OBSTACLES, TREE_TRUNKS } from './northEnd.js';
import type { StadiumLayout } from './stadiums.js';

export const MOVE_SPEED = 4.2;
export const SPRINT_SPEED = 7.2;

export function groundHeight(x: number, z: number, layout?: StadiumLayout) {
  return layout?.groundHeight?.(x, z) ?? 0;
}

export function canStepBetween(x: number, z: number, nextX: number, nextZ: number, layout?: StadiumLayout) {
  return isWalkable(nextX, nextZ, layout)
    && Math.abs(groundHeight(nextX, nextZ, layout) - groundHeight(x, z, layout)) <= 0.36;
}

export function isWalkable(x: number, z: number, layout?: StadiumLayout): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !(layout?.insideGround ?? insideGround)(x, z)) return false;
  if (layout?.walkableAt && !layout.walkableAt(x, z)) return false;
  for (const [ox, oz, halfWidth, halfDepth] of layout?.obstacles ?? RECTANGULAR_OBSTACLES) {
    if (Math.abs(x - ox) < halfWidth + PLAYER_RADIUS && Math.abs(z - oz) < halfDepth + PLAYER_RADIUS) return false;
  }
  return (layout?.treeTrunks ?? TREE_TRUNKS).every(([tx, tz, radius]) => Math.hypot(x - tx, z - tz) >= radius + PLAYER_RADIUS);
}

export function moveWithinWorld(x: number, z: number, dx: number, dz: number, layout?: StadiumLayout) {
  // Substeps also keep low-frame-rate sprinting from skipping narrow stair treads or chairs.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  let nextX = x, nextZ = z;
  for (let step = 0; step < steps; step++) {
    const candidateX = nextX + dx / steps;
    if (canStepBetween(nextX, nextZ, candidateX, nextZ, layout)) nextX = candidateX;
    const candidateZ = nextZ + dz / steps;
    if (canStepBetween(nextX, nextZ, nextX, candidateZ, layout)) nextZ = candidateZ;
  }
  return { x: nextX, z: nextZ };
}
