/**
 * The right arm's underhand toss for 박터트리기, as its pitch (Avatar's rotation.x, where a
 * negative angle swings the hand forward). A short wind-up back, the forward swing that lets
 * the bag go (world/BakRigs.tsx starts the bag THROW_RELEASE_S into it), then the arm settles.
 * Null outside the swing, so the walking pose takes over again.
 */
export const THROW_SWING_S = 0.6;
/** When the bag leaves the hand, in seconds from the start of the swing. */
export const THROW_RELEASE_S = 0.18;
const WIND_UP_S = 0.12, RELEASE_END_S = 0.3, BACK = 0.9, FORWARD = -1.9;
const ease = (k: number) => k * k * (3 - 2 * k);

export function throwSwing(since: number): number | null {
  if (!(since >= 0) || since >= THROW_SWING_S) return null;
  if (since < WIND_UP_S) return BACK * ease(since / WIND_UP_S);
  if (since < RELEASE_END_S) return BACK + (FORWARD - BACK) * ease((since - WIND_UP_S) / (RELEASE_END_S - WIND_UP_S));
  return FORWARD * (1 - ease((since - RELEASE_END_S) / (THROW_SWING_S - RELEASE_END_S)));
}
