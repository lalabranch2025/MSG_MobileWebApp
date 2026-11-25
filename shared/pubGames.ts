/**
 * Pub activities (phase 6). Everything here is free and virtual: no prizes, currency or
 * rankings, and no alcohol. The server owns the state; screens draw what it sends.
 */
export const PUB_ITEMS = ['cola', 'lemonade', 'tea', 'fish-chips', 'pie'] as const;
export type PubItem = (typeof PUB_ITEMS)[number];
export const PUB_ITEM_LABELS: Readonly<Record<PubItem, string>> = {
  cola: '콜라', lemonade: '레모네이드', tea: '홍차', 'fish-chips': '피시앤칩스', pie: '파이',
};
export const PUB_ITEM_OBJECT: Readonly<Record<PubItem, string>> = {
  cola: '콜라를', lemonade: '레모네이드를', tea: '홍차를', 'fish-chips': '피시앤칩스를', pie: '파이를',
};
/** Orders at the bar are taken within this distance of the bar's footprint, or from a bar stool. */
export const BAR_REACH = 1.2;

/** One round: the buyer hands the same item to everyone sitting at their table. */
export interface PubRound { tableId: string; buyer: string; item: PubItem; at: number; served: string[] }
export const ROUND_HISTORY = 30;

/** Questions and options only; the server keeps the answers and reveals each after it closes. */
export interface QuizQuestion { id: string; text: string; options: readonly [string, string, string, string] }
export const QUIZ_QUESTIONS: readonly QuizQuestion[] = [
  { id: 'founded', text: '프리미어리그가 출범한 해는?', options: ['1888년', '1966년', '1992년', '2000년'] },
  { id: 'clubs', text: '프리미어리그 한 시즌에 참가하는 팀 수는?', options: ['18팀', '20팀', '22팀', '24팀'] },
  { id: 'games', text: '프리미어리그에서 한 팀이 한 시즌에 치르는 리그 경기 수는?', options: ['34경기', '36경기', '38경기', '42경기'] },
  { id: 'points', text: '프리미어리그에서 이기면 받는 승점은?', options: ['1점', '2점', '3점', '4점'] },
  { id: 'relegation', text: '시즌이 끝나면 프리미어리그에서 강등되는 팀 수는?', options: ['1팀', '2팀', '3팀', '4팀'] },
  { id: 'invincibles', text: '아스널이 리그 무패 우승을 한 시즌은?', options: ['1997-98', '2003-04', '2011-12', '2019-20'] },
  { id: 'anfield', text: '리버풀의 홈 구장은?', options: ['올드 트래퍼드', '에미레이츠 스타디움', '안필드', '구디슨 파크'] },
  { id: 'old-trafford', text: '맨체스터 유나이티드의 홈 구장은?', options: ['안필드', '올드 트래퍼드', '에티하드 스타디움', '빌라 파크'] },
  { id: 'emirates', text: '아스널의 홈 구장은?', options: ['에미레이츠 스타디움', '스탬퍼드 브리지', '화이트 하트 레인', '런던 스타디움'] },
  { id: 'derby', text: '북런던 더비는 어느 두 팀의 경기인가?', options: ['첼시와 풀럼', '아스널과 토트넘', '웨스트햄과 밀월', '리버풀과 에버턴'] },
];
export const QUIZ_LENGTH = 5;
export const QUIZ_QUESTION_MS = 15_000;
export const QUIZ_REVEAL_MS = 4_000;
export interface QuizState {
  startedAt: number;
  /** Indexes into QUIZ_QUESTIONS, in play order. */
  questions: number[];
  current: number;
  phase: 'question' | 'reveal' | 'done';
  phaseEndsAt: number;
  /** Each team's (table's) choice per question; null until it answers. */
  answers: Record<string, (number | null)[]>;
  /** Correct choices, filled in as each question closes. */
  revealed: (number | null)[];
  scores: Record<string, number>;
}

/** Darts: two players, three darts each, alternating. The aim swings left and right. */
export const DARTS_PER_PLAYER = 3;
export const DARTS_AIM_PERIOD_MS = 1600;
export const DARTS_PAUSE_MS = 700;
export function dartsAim(sinceTurnStart: number) {
  return Math.sin(2 * Math.PI * sinceTurnStart / DARTS_AIM_PERIOD_MS);
}
/** Score rings by distance from the centre of the swing: bull, outer bull, then wider bands. */
export function dartsScore(offset: number) {
  const away = Math.abs(offset);
  return away < 0.06 ? 50 : away < 0.16 ? 25 : away < 0.35 ? 20 : away < 0.6 ? 10 : 5;
}
export interface DartsThrow { participantId: string; offset: number; score: number; at: number }
export interface DartsState {
  players: string[];
  /** When the current thrower's aim started swinging; undefined while waiting for a second player. */
  turnStartedAt?: number;
  throws: DartsThrow[];
  finishedAt?: number;
  /** The higher total, or null for a tie or a game stopped when a player left. */
  winner?: string | null;
  stopped?: boolean;
}
export function dartsThrower(state: DartsState) {
  return state.players.length === 2 && state.finishedAt === undefined ? state.players[state.throws.length % 2] : undefined;
}
export function dartsTotals(state: DartsState) {
  return state.players.map(id => state.throws.filter(entry => entry.participantId === id).reduce((sum, entry) => sum + entry.score, 0));
}

/** Club scarves fans hang on the ceiling beams: one per guest, kept while the room lasts. */
export const SCARF_CLUBS = ['liverpool', 'tottenham', 'manchester-united', 'arsenal'] as const;
export type ScarfClub = (typeof SCARF_CLUBS)[number];
export interface ScarfHang { participantId: string; clubId: ScarfClub; slot: number; at: number }

export interface PubState { rounds: PubRound[]; quiz: QuizState | null; darts: DartsState | null; scarves: ScarfHang[] }
export const emptyPubState = (): PubState => ({ rounds: [], quiz: null, darts: null, scarves: [] });
