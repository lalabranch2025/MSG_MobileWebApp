import { SCARF_RAISE_DURATION_MS } from '../../../shared/matchday';

/** The same half-second lift and release on the fan's and storyteller's clocks. */
export function scarfLift(raisedAt: number | undefined, now: number) {
  if (raisedAt === undefined) return 0;
  const elapsed = now - raisedAt;
  const t = Math.max(0, Math.min(1, elapsed / 500, (SCARF_RAISE_DURATION_MS - elapsed) / 500));
  return t * t * (3 - 2 * t);
}
