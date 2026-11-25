import type { Player } from '../../shared/protocol.js';
import { PUB_SCARF_SLOTS } from '../../shared/pub.js';
import {
  BAR_REACH, DARTS_PAUSE_MS, DARTS_PER_PLAYER, dartsAim, dartsScore, dartsThrower, dartsTotals, emptyPubState, PUB_ITEMS,
  QUIZ_LENGTH, QUIZ_QUESTION_MS, QUIZ_QUESTIONS, QUIZ_REVEAL_MS, ROUND_HISTORY, SCARF_CLUBS, type PubItem, type PubState,
} from '../../shared/pubGames.js';
import type { StadiumLayout } from '../../shared/stadiums.js';
import { tableFootprint } from '../../shared/venues.js';

/** Correct options by question ID; kept on the server and revealed as each question closes. */
export const QUIZ_ANSWERS: Readonly<Record<string, number>> = {
  founded: 2, clubs: 1, games: 2, points: 2, relegation: 2, invincibles: 1, anfield: 2, 'old-trafford': 1, emirates: 0, derby: 1,
};

/** A notice for the guest, or true when the shared state changed (and should be sent to the room). */
type Result = string | boolean;

/**
 * The pub's shared activities for one room. Every method validates the guest's place
 * (bar, table, oche) against the room's own layout; nothing here trusts the client.
 */
export class PubGames {
  state: PubState = emptyPubState();
  constructor(private layout: StadiumLayout, private random: () => number = Math.random) {}

  private tableOf(player: Player) {
    const tableId = player.seatId ? this.layout.seatById.get(player.seatId)?.tableId : undefined;
    return tableId ? this.layout.indoor!.tables.find(table => table.id === tableId) : undefined;
  }

  barOrder(player: Player, item: unknown): Result {
    if (!PUB_ITEMS.includes(item as PubItem)) return '메뉴판에서 다시 골라 주세요.';
    const bar = this.layout.indoor!.tables.find(table => table.mingle);
    if (!bar) return false;
    const atBar = this.tableOf(player)?.id === bar.id;
    const footprint = tableFootprint(bar);
    const gap = Math.hypot(Math.max(0, Math.abs(player.x - bar.x) - footprint.width / 2), Math.max(0, Math.abs(player.z - bar.z) - footprint.depth / 2));
    if (!atBar && (player.seatId || gap > BAR_REACH)) return '바 앞으로 가서 주문해 주세요.';
    player.carry = item as PubItem;
    return true;
  }

  /** Everyone sitting at the buyer's table (not the bar) gets the same item. */
  buyRound(player: Player, item: unknown, players: Iterable<Player>, now: number): Result {
    if (!PUB_ITEMS.includes(item as PubItem)) return '메뉴판에서 다시 골라 주세요.';
    const table = this.tableOf(player);
    if (!table || table.mingle) return '테이블이나 부스에 앉아서 일행에게 한 잔씩 살 수 있어요.';
    const party = [...players].filter(other => this.tableOf(other)?.id === table.id);
    for (const other of party) other.carry = item as PubItem;
    this.state.rounds = [...this.state.rounds, { tableId: table.id, buyer: player.participantId, item: item as PubItem, at: now,
      served: party.map(other => other.participantId) }].slice(-ROUND_HISTORY);
    return true;
  }

  quizStart(isHost: boolean, now: number): Result {
    if (!isHost) return '모임을 만든 팬이 하프타임 퀴즈를 시작할 수 있어요.';
    if (this.state.quiz && this.state.quiz.phase !== 'done') return '퀴즈가 이미 진행 중이에요.';
    const order = QUIZ_QUESTIONS.map((_, index) => index).sort(() => this.random() - 0.5).slice(0, QUIZ_LENGTH);
    this.state.quiz = { startedAt: now, questions: order, current: 0, phase: 'question', phaseEndsAt: now + QUIZ_QUESTION_MS,
      answers: {}, revealed: order.map(() => null), scores: {} };
    return true;
  }

  /** A seated guest picks (or changes) their table's answer while the question is open. */
  quizAnswer(player: Player, question: unknown, choice: unknown): Result {
    const quiz = this.state.quiz;
    if (!quiz || quiz.phase !== 'question' || question !== quiz.current) return false;
    if (typeof choice !== 'number' || !Number.isInteger(choice) || choice < 0 || choice > 3) return false;
    const table = this.tableOf(player);
    if (!table) return '자리에 앉으면 그 테이블 팀으로 답할 수 있어요.';
    const answers = quiz.answers[table.id] ?? quiz.questions.map(() => null);
    if (answers[quiz.current] === choice) return false;
    answers[quiz.current] = choice;
    quiz.answers[table.id] = answers;
    return true;
  }

  /** Close and open questions on time; true when the state changed. */
  tick(now: number): boolean {
    const quiz = this.state.quiz;
    if (!quiz || quiz.phase === 'done' || now < quiz.phaseEndsAt) return false;
    if (quiz.phase === 'question') {
      const correct = QUIZ_ANSWERS[QUIZ_QUESTIONS[quiz.questions[quiz.current]].id];
      quiz.revealed[quiz.current] = correct;
      for (const [tableId, answers] of Object.entries(quiz.answers)) {
        quiz.scores[tableId] = (quiz.scores[tableId] ?? 0) + (answers[quiz.current] === correct ? 1 : 0);
      }
      quiz.phase = 'reveal';
      quiz.phaseEndsAt = now + QUIZ_REVEAL_MS;
    } else if (quiz.current + 1 < quiz.questions.length) {
      quiz.current++;
      quiz.phase = 'question';
      quiz.phaseEndsAt = now + QUIZ_QUESTION_MS;
    } else {
      quiz.phase = 'done';
    }
    return true;
  }

  dartsJoin(player: Player, now: number): Result {
    if (player.seatId || this.layout.locationAt?.(player.x, player.z) !== '다트 앞') return '다트 앞(오체 선 뒤)에 서서 참가해 주세요.';
    const darts = this.state.darts;
    if (darts && darts.finishedAt === undefined) {
      if (darts.players.includes(player.participantId)) return false;
      if (darts.players.length >= 2) return '지금은 두 사람이 다트를 하고 있어요.';
      darts.players.push(player.participantId);
      darts.turnStartedAt = now + 1500;
      return true;
    }
    this.state.darts = { players: [player.participantId], throws: [] };
    return true;
  }

  dartsThrow(player: Player, now: number): Result {
    const darts = this.state.darts;
    if (!darts || dartsThrower(darts) !== player.participantId || darts.turnStartedAt === undefined) return false;
    if (now < darts.turnStartedAt) return false;
    const offset = dartsAim(now - darts.turnStartedAt);
    darts.throws.push({ participantId: player.participantId, offset, score: dartsScore(offset), at: now });
    if (darts.throws.length >= DARTS_PER_PLAYER * 2) {
      const [first, second] = dartsTotals(darts);
      darts.finishedAt = now;
      darts.winner = first === second ? null : darts.players[first > second ? 0 : 1];
      darts.turnStartedAt = undefined;
    } else darts.turnStartedAt = now + DARTS_PAUSE_MS;
    return true;
  }

  /** A player who leaves the oche or the room stops a running game; a waiting one just leaves. */
  dartsLeave(participantId: string, now: number): boolean {
    const darts = this.state.darts;
    if (!darts || darts.finishedAt !== undefined || !darts.players.includes(participantId)) return false;
    if (darts.players.length < 2) { this.state.darts = null; return true; }
    Object.assign(darts, { finishedAt: now, winner: null, stopped: true, turnStartedAt: undefined });
    return true;
  }

  /** Hang (or move) the guest's scarf on the nearest free beam slot; one scarf each. */
  scarfHang(player: Player, clubId: unknown, now: number): Result {
    if (!SCARF_CLUBS.includes(clubId as (typeof SCARF_CLUBS)[number])) return '구단을 다시 골라 주세요.';
    const room = this.layout.indoor!.room;
    if (player.x < room.minX || player.x > room.maxX || player.z < room.minZ || player.z > room.maxZ) return '펍 안에서 천장 보에 걸 수 있어요.';
    const others = this.state.scarves.filter(entry => entry.participantId !== player.participantId);
    const taken = new Set(others.map(entry => entry.slot));
    const free = PUB_SCARF_SLOTS.map((slot, index) => ({ index, distance: Math.hypot(slot.x - player.x, slot.z - player.z) }))
      .filter(slot => !taken.has(slot.index)).sort((a, b) => a.distance - b.distance)[0];
    if (!free) return '천장 보가 스카프로 가득 찼어요.';
    this.state.scarves = [...others, { participantId: player.participantId, clubId: clubId as (typeof SCARF_CLUBS)[number], slot: free.index, at: now }];
    return true;
  }
}
