import type { StadiumDefinition } from '../../../../shared/stadiums';
import type { AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { getMatch } from '../../../../shared/match';
import { playbackCanReact, type PlaybackReactionState } from './playbackReaction';

export type MatchReaction = 'ambient' | 'goal' | 'ritual' | 'applause';

/** How long the whole stadium applauds a halftime 박터트리기 winner (from the 박 opening). */
export const APPLAUSE_MS = 4500;

export interface MatchReactionInput {
  stadium: StadiumDefinition; video: HTMLVideoElement | null; phase: AtmospherePhase; quiet: boolean;
  ritualAt?: number; serverNow?: () => number; now: number;
  /** Server time a 박 opened at halftime: home and away fans alike stand and applaud. */
  applauseAt?: number;
}

/**
 * Crowd and crew react to the decoded video position (never wall-clock match
 * time), so a stalled or seeking player never shows the goal early.
 */
export function readMatchReaction(state: PlaybackReactionState, input: MatchReactionInput): MatchReaction {
  const { stadium, video, phase, quiet, ritualAt, serverNow, now, applauseAt } = input;
  const match = getMatch(stadium.matchId);
  const playback = video?.currentTime ?? -100;
  const sinceGoal = playback % match.duration - match.goalAt;
  const ready = video ? playbackCanReact(state, { time: playback, readyState: video.readyState,
    paused: video.paused, seeking: video.seeking }, now) : false;
  const ritualElapsed = ritualAt !== undefined && serverNow ? serverNow() - ritualAt : Infinity;
  if (!quiet && ritualElapsed >= 0 && ritualElapsed < 6000) return 'ritual';
  const applauseElapsed = applauseAt !== undefined && serverNow ? serverNow() - applauseAt : Infinity;
  if (!quiet && applauseElapsed >= 0 && applauseElapsed < APPLAUSE_MS) return 'applause';
  const goal = !quiet && phase === 'live' && match.demo && match.id === stadium.matchId && ready
    && sinceGoal >= 0 && sinceGoal < 4;
  return goal ? 'goal' : 'ambient';
}
