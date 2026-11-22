import { describe, expect, it } from 'vitest';
import { createPlaybackReactionState, playbackCanReact } from './playbackReaction';

describe('crowd playback reactions', () => {
  const sample = { time: 30, readyState: 4, paused: false, seeking: false };
  it('waits for decoded playback to move and clears a stalled reaction', () => {
    const state = createPlaybackReactionState();
    expect(playbackCanReact(state, sample, 0)).toBe(false);
    expect(playbackCanReact(state, { ...sample, time: 30.1 }, 0.1)).toBe(true);
    expect(playbackCanReact(state, { ...sample, time: 30.1 }, 0.45)).toBe(false);
  });
  it('does not react during pause, buffering or a seek across the goal', () => {
    for (const changed of [{ paused: true }, { readyState: 2 }, { seeking: true }]) {
      const state = createPlaybackReactionState();
      playbackCanReact(state, sample, 0);
      expect(playbackCanReact(state, { ...sample, time: 30.1, ...changed }, 0.1)).toBe(false);
    }
    const state = createPlaybackReactionState();
    playbackCanReact(state, sample, 0);
    expect(playbackCanReact(state, { ...sample, time: 38 }, 0.1)).toBe(false);
    expect(playbackCanReact(state, { ...sample, time: 38.1 }, 0.2)).toBe(false);
    expect(playbackCanReact(state, { ...sample, time: 38.4 }, 0.5)).toBe(true);
  });
});
