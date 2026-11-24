import type { StadiumDefinition } from '../../../../shared/stadiums';
import type { AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import { getMatch } from '../../../../shared/match';
import { playbackCanReact, type PlaybackReactionState } from './playbackReaction';

export type MatchReaction = 'ambient' | 'goal' | 'ritual';

export interface MatchReactionInput {
  stadium: StadiumDefinition; video: HTMLVideoElement | null; phase: AtmospherePhase; quiet: boolean;
  ritualAt?: number; serverNow?: () => number; now: number;
}

/**
 * Crowd and crew react to the decoded video position (never wall-clock match
 * time), so a stalled or seeking player never shows the goal early.
 */
export function readMatchReaction(state: PlaybackReactionState, input: MatchReactionInput): MatchReaction {
  const { stadium, video, phase, quiet, ritualAt, serverNow, now } = input;
  const match = getMatch(stadium.matchId);
  const playback = video?.currentTime ?? -100;
  const sinceGoal = playback % match.duration - match.goalAt;
  const ready = video ? playbackCanReact(state, { time: playback, readyState: video.readyState,
    paused: video.paused, seeking: video.seeking }, now) : false;
  const ritualElapsed = ritualAt !== undefined && serverNow ? serverNow() - ritualAt : Infinity;
  if (!quiet && ritualElapsed >= 0 && ritualElapsed < 6000) return 'ritual';
  const goal = !quiet && phase === 'live' && match.demo && match.id === stadium.matchId && ready
    && sinceGoal >= 0 && sinceGoal < 4;
  return goal ? 'goal' : 'ambient';
}
