/**
 * Floor height the camera follows. Walking up a stand's stairs changes the ground by a whole
 * tread (about 0.2 m) every few frames; feeding that straight into the camera made the view
 * jump on every step. This eases toward the ground with a critically damped spring, so the
 * camera climbs at the stairs' average slope with continuous speed and never overshoots.
 * Jumps larger than a stair step (spawning, sitting, standing up, reconnecting) snap instead.
 */
export interface FloorFollower { y: number; velocity: number }

/** Lag, in seconds, behind a steady climb. Longer than one tread at sprint speed (~0.06 s). */
export const FLOOR_SMOOTH_TIME = 0.1;
/** Ground changes larger than this are moves, not steps, and are taken at once. */
export const FLOOR_SNAP_DISTANCE = 1.2;

export function followFloor(state: FloorFollower, ground: number, dt: number, smoothTime = FLOOR_SMOOTH_TIME) {
  if (!Number.isFinite(state.y) || Math.abs(ground - state.y) > FLOOR_SNAP_DISTANCE) {
    state.y = ground;
    state.velocity = 0;
    return ground;
  }
  if (dt <= 0) return state.y;
  // Critically damped spring (the form used by game engines' SmoothDamp). A long frame
  // (tab switch) counts as 0.1 s so the spring cannot overshoot.
  const step = Math.min(dt, 0.1);
  const omega = 2 / smoothTime;
  const x = omega * step;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = state.y - ground;
  const pull = (state.velocity + omega * change) * step;
  let next = ground + (change + pull) * decay;
  state.velocity = (state.velocity - omega * pull) * decay;
  // Never pass the ground it is heading for.
  if ((ground - state.y > 0) === (next > ground)) {
    next = ground;
    state.velocity = 0;
  }
  state.y = next;
  return next;
}
