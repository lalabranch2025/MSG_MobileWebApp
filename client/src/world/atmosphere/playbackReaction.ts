export interface PlaybackReactionState { time: number; advancedAt: number; suppressedUntil: number }
export interface PlaybackSample { time: number; readyState: number; paused: boolean; seeking: boolean }
export function createPlaybackReactionState(): PlaybackReactionState {
  return { time: -1, advancedAt: -Infinity, suppressedUntil: -Infinity };
}

/** A goal cue follows moving decoded playback, never wall-clock match timing. */
export function playbackCanReact(state: PlaybackReactionState, sample: PlaybackSample, now: number): boolean {
  const jump = sample.time - state.time;
  const unavailable = sample.paused || sample.seeking || sample.readyState < 3;
  if (unavailable || (state.time >= 0 && (jump < -0.05 || jump > 0.75))) {
    state.advancedAt = -Infinity;
    state.suppressedUntil = now + 0.35;
  } else if (state.time >= 0 && jump > 0.001) state.advancedAt = now;
  state.time = sample.time;
  return !unavailable && now >= state.suppressedUntil && now - state.advancedAt < 0.3;
}
