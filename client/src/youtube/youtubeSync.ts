import { matchDrift } from '../useMatchPlayback'

/** Seconds into a looping clip that the room clock points at. */
export function youTubeTarget(serverNow: number, startedAt: number, duration: number) {
  return (Math.max(0, serverNow - startedAt) / 1000) % duration
}

// The embedded player only offers 0.25x speed steps, so drift is corrected by seeking.
// A seek plus rebuffer landed ~1.25 s late in the local preview (0.35 s lead → 0.9 s behind),
// hence the lead; the cooldown stops a slow network from chaining seeks.
export const SEEK_THRESHOLD = 1.0
export const SEEK_COOLDOWN_MS = 4000
export const SEEK_LEAD = 1.0

export function youTubeCorrection(target: number, current: number, duration: number, msSinceSeek: number): number | null {
  if (!(duration > 0)) return null
  if (Math.abs(matchDrift(target, current, duration)) <= SEEK_THRESHOLD || msSinceSeek < SEEK_COOLDOWN_MS) return null
  return (target + SEEK_LEAD) % duration
}

/**
 * Chooses which jumbotron face carries the live player: the one turned most toward the viewer.
 * `scores` are the dot products of each face normal with the direction to the viewer. A face
 * must beat the current one by `margin`, so standing between two faces does not flicker.
 */
export function pickFace(scores: readonly number[], current: number, margin = 0.08): number {
  let best = -1, bestScore = 0
  scores.forEach((score, index) => { if (score > bestScore) { best = index; bestScore = score } })
  if (best === -1) return -1
  if (current >= 0 && current !== best && scores[current] > 0 && bestScore - scores[current] < margin) return current
  return best
}
