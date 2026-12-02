import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { APPLAUSE_MS, readMatchReaction } from './matchReaction';
import { createPlaybackReactionState } from './playbackReaction';

const stadium = getStadium('anfield');
const at = (serverTime: number, extra: { applauseAt?: number; ritualAt?: number; quiet?: boolean } = {}) =>
  readMatchReaction(createPlaybackReactionState(), { stadium, video: null, phase: 'halftime', quiet: false, now: 0,
    serverNow: () => serverTime, ...extra });

describe('match reaction', () => {
  it('applauds a 박터트리기 winner for a few seconds from the moment the 박 opens', () => {
    expect(at(10_000)).toBe('ambient');
    expect(at(9_999, { applauseAt: 10_000 })).toBe('ambient');
    expect(at(10_000, { applauseAt: 10_000 })).toBe('applause');
    expect(at(10_000 + APPLAUSE_MS - 1, { applauseAt: 10_000 })).toBe('applause');
    expect(at(10_000 + APPLAUSE_MS, { applauseAt: 10_000 })).toBe('ambient');
  });

  it('keeps quiet viewing still and lets the entrance ritual go first', () => {
    expect(at(10_500, { applauseAt: 10_000, quiet: true })).toBe('ambient');
    expect(at(10_500, { applauseAt: 10_000, ritualAt: 10_200 })).toBe('ritual');
  });
});
