import { atmosphereHash, type AtmospherePhase } from '../../../../shared/stadiumAtmosphere';
import type { CrewRole } from '../../../../shared/stadiumCrew';

/**
 * Short greetings from pitch-side crew, like metaverse NPCs that speak when you come
 * close. Shown only on this screen (crew are local visuals, never synced), one speaker at
 * a time. Lines are fixed per role and match phase; no alcohol, no sales promises.
 */
export type SpeakingRole = Extract<CrewRole, 'steward' | 'vendor'>;
export const SPEAKING_ROLES: readonly SpeakingRole[] = ['steward', 'vendor'];
export const CREW_SPEECH = {
  /** Metres from the viewer's avatar at which a crew member starts talking. */
  range: 3,
  /** How long a bubble stays up. */
  seconds: 4,
  /** A member who has spoken waits this long before speaking again. */
  cooldown: 20,
  /** Members fading out (walked into, or blocking the view) do not start talking. */
  minFade: 0.9,
  /** How fast a speaker turns to face the viewer and back afterwards, radians per second. */
  turnSpeed: 4,
} as const;

export const CREW_LINES: Readonly<Record<SpeakingRole, Readonly<Record<AtmospherePhase, readonly string[]>>>> = {
  steward: {
    pre: ['즐거운 관람 되세요!', '좌석 번호를 확인해 주세요', '킥오프까지 조금 남았어요'],
    live: ['통로는 비워 주세요', '경기 중에는 자리에서 응원해 주세요', '즐거운 관람 되세요!'],
    halftime: ['후반전도 함께해요!', '통로는 비워 주세요'],
    post: ['출구는 이쪽입니다', '오늘도 응원 고마워요!', '천천히 나가세요'],
  },
  vendor: {
    pre: ['따뜻한 음료 있어요!', '파이 하나 어떠세요?', '킥오프 전에 간식 챙기세요!'],
    live: ['따뜻한 음료 있어요!', '파이 하나 어떠세요?'],
    halftime: ['하프타임 간식 어떠세요?', '따뜻한 음료 있어요!'],
    post: ['오늘도 고마웠어요!', '조심히 들어가세요!'],
  },
};

export function isSpeakingRole(role: CrewRole): role is SpeakingRole {
  return (SPEAKING_ROLES as readonly CrewRole[]).includes(role);
}

/** A stable line for this member's n-th greeting, so a repeat visit hears a different one. */
export function crewLine(role: SpeakingRole, phase: AtmospherePhase, memberId: string, count: number) {
  const lines = CREW_LINES[role][phase];
  return lines[Math.floor(atmosphereHash(memberId + ':' + count, 5310) * lines.length) % lines.length];
}

export interface SpeechCandidate { index: number; role: CrewRole; distance: number; fade: number }
export interface CrewSpeechState {
  /** Member index currently speaking, or -1. */
  speaker: number; text: string; until: number;
  /** Time each member may speak again, and how many times it has spoken. */
  readyAt: Map<number, number>; spoken: Map<number, number>;
}
export function createCrewSpeechState(): CrewSpeechState {
  return { speaker: -1, text: '', until: 0, readyAt: new Map(), spoken: new Map() };
}

/**
 * Advances the single bubble. The current bubble ends early if its speaker fades or the
 * viewer turns quiet; otherwise the nearest eligible member in range starts a new one.
 * Returns true when the shown bubble changed.
 */
export function stepCrewSpeech(state: CrewSpeechState, candidates: readonly SpeechCandidate[], now: number,
  { quiet, phase, idOf }: { quiet: boolean; phase: AtmospherePhase; idOf: (index: number) => string }) {
  const before = state.speaker;
  let started = false;
  if (state.speaker >= 0) {
    const current = candidates.find(candidate => candidate.index === state.speaker);
    if (quiet || now >= state.until || !current || current.fade < CREW_SPEECH.minFade) state.speaker = -1;
  }
  if (state.speaker < 0 && !quiet) {
    let best: SpeechCandidate | null = null;
    for (const candidate of candidates) {
      if (!isSpeakingRole(candidate.role) || candidate.distance > CREW_SPEECH.range || candidate.fade < CREW_SPEECH.minFade) continue;
      if (now < (state.readyAt.get(candidate.index) ?? -Infinity)) continue;
      if (!best || candidate.distance < best.distance) best = candidate;
    }
    if (best) {
      const count = state.spoken.get(best.index) ?? 0;
      state.speaker = best.index; state.until = now + CREW_SPEECH.seconds;
      state.text = crewLine(best.role as SpeakingRole, phase, idOf(best.index), count);
      state.spoken.set(best.index, count + 1);
      state.readyAt.set(best.index, now + CREW_SPEECH.cooldown);
      started = true;
    }
  }
  return started || state.speaker !== before;
}

/** Turns `current` toward `target` by at most `maxStep` radians along the shorter way round. */
export function turnToward(current: number, target: number, maxStep: number) {
  const difference = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return Math.abs(difference) <= maxStep ? target : current + Math.sign(difference) * maxStep;
}

