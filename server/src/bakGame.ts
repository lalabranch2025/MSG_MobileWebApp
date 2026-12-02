import {
  BAK_COOLDOWN_MS, BAK_COUNTDOWN_MS, BAK_FREE_TIME_MS, BAK_LATE_START_MS, BAK_NPC_PACE, BAK_NPC_THROW_MS, BAK_RESULT_MS,
  BAK_ROUND_MS, BAK_SIDES, BAK_TARGET_AVERAGE, BAK_THROW_HISTORY, bakAim, bakAverage, bakHit, bakSideOf, bakThrowTime,
  emptyBakState, inBakZone, isBakSide, type BakSide, type BakState, type BakThrow,
} from '../../shared/bakGame.js';
import type { Player } from '../../shared/protocol.js';
import type { StadiumField } from '../../shared/stadiums.js';

/** A notice for the guest, or true when the shared state changed (and should be sent to the room). */
type Result = string | boolean;

/** One participant's part in a finished round, for the server's analytics log. */
export interface BakRoundSummary {
  round: number;
  winner: BakSide | null;
  reason: 'target' | 'time';
  /** Sides played by the virtual participant. */
  npcSides: BakSide[];
  players: { participantId: string; side: BakSide; hits: number; throws: number }[];
}

export interface BakGameOptions {
  random?: () => number;
  onRoundEnd?: (summary: BakRoundSummary) => void;
  /**
   * Whether a joined fan is in the room right now. A fan who dropped out keeps their place
   * while their session can still be restored, but does not count as their side's player
   * when a round starts (so the side still gets a virtual participant).
   */
  present?: (participantId: string) => boolean;
}

/**
 * The 박터트리기 state of one stadium room. Halftime opens it; any other phase closes it and
 * drops the round in progress without a result. Rounds repeat while anyone has joined:
 * countdown → play → result → countdown. Positions are checked against the room's own field.
 */
export class BakGame {
  state: BakState;
  /** Set when throws changed the state between two ticks; the room sends it on its next tick. */
  private dirty = false;
  private seq = 0;
  private random: () => number;

  constructor(private field: StadiumField, home: string, away: string, private options: BakGameOptions = {}) {
    this.state = emptyBakState(home, away);
    this.random = options.random ?? Math.random;
  }

  /** Halftime opens the game for a fresh set of joins; leaving halftime closes it. */
  setOpen(open: boolean, now: number): boolean {
    const { home, away } = this.state.teams;
    if (open) {
      if (this.state.status !== 'closed') return false;
      this.state = { ...emptyBakState(home.clubId, away.clubId), status: 'waiting', opensAt: now + BAK_FREE_TIME_MS };
      return true;
    }
    if (this.state.status === 'closed') return false;
    this.state = emptyBakState(home.clubId, away.clubId);
    return true;
  }

  /**
   * The side a guest plays for: their supported club when it is one of this match's clubs,
   * otherwise the side they asked for (the caller then sets their team to it).
   */
  sideFor(player: Player, requested: unknown): BakSide | undefined {
    return bakSideOf(this.state, player.team) ?? (isBakSide(requested) ? requested : undefined);
  }

  join(player: Player, side: BakSide | undefined, now: number): Result {
    const state = this.state;
    if (state.status === 'closed') return '박터트리기는 하프타임에 열려요.';
    if (!side) return '응원할 팀을 골라 참가해 주세요.';
    const current = state.joined[player.participantId];
    if (current?.side === side) return false;
    // A fan joining mid-round starts with the needle at an edge, like everyone at the start.
    state.joined[player.participantId] = { side, readyAt: state.status === 'playing' ? now : state.startsAt ?? now };
    if (state.status === 'waiting') this.startCountdown(now);
    return true;
  }

  /** Leaving the game (or the room): this round's throws still count for the side. */
  leave(participantId: string): boolean {
    const state = this.state;
    if (!state.joined[participantId]) return false;
    delete state.joined[participantId];
    if (state.status === 'countdown' && !Object.keys(state.joined).length) {
      state.status = 'waiting';
      delete state.startsAt;
    }
    return true;
  }

  /** A guest who now supports another club no longer plays for the side they joined. */
  teamChanged(player: Player): boolean {
    const joined = this.state.joined[player.participantId];
    if (!joined || bakSideOf(this.state, player.team) === joined.side) return false;
    return this.leave(player.participantId);
  }

  throw(player: Player, claimedAt: unknown, now: number): Result {
    const state = this.state;
    if (state.status !== 'playing') return false;
    const joined = state.joined[player.participantId];
    if (!joined) return '먼저 박터트리기에 참가해 주세요.';
    if (player.seatId || !inBakZone(this.field, joined.side, player.x, player.z)) return '우리 팀 던지는 줄로 돌아가 주세요.';
    const at = bakThrowTime(claimedAt, now);
    // Too early: still recovering from the last throw (a client never shows a throw this soon).
    if (at < joined.readyAt || at > state.endsAt!) return false;
    const score = state.scores[player.participantId];
    if (!score && at > state.endsAt! - BAK_LATE_START_MS) return '이번 판은 곧 끝나요. 다음 판에 함께해요.';
    const offset = bakAim(at - joined.readyAt), hit = bakHit(offset);
    const entry = score ?? (state.scores[player.participantId] = { side: joined.side, hits: 0, throws: 0 });
    entry.throws++;
    if (hit) entry.hits++;
    joined.readyAt = at + BAK_COOLDOWN_MS;
    this.record({ participantId: player.participantId, side: joined.side, hit, offset, at });
    if (bakAverage(state, joined.side) >= BAK_TARGET_AVERAGE) this.finish('target', joined.side, now);
    // Throws are batched: the room's next tick (every 100 ms) sends them together.
    this.dirty = true;
    return true;
  }

  /** Advance the timeline; true when the state changed and should be sent to the room. */
  tick(now: number): boolean {
    const state = this.state;
    let changed = this.dirty;
    this.dirty = false;
    if (state.status === 'countdown' && now >= state.startsAt!) {
      this.start(now);
      changed = true;
    }
    if (state.status === 'playing') {
      changed = this.npcThrows(now) || changed;
      const leader = BAK_SIDES.find(side => bakAverage(state, side) >= BAK_TARGET_AVERAGE);
      if (leader) { this.finish('target', leader, now); changed = true; }
      else if (now >= state.endsAt!) {
        const home = bakAverage(state, 'home'), away = bakAverage(state, 'away');
        this.finish('time', home === away ? null : home > away ? 'home' : 'away', now);
        changed = true;
      }
    } else if (state.status === 'result' && now >= state.endsAt!) {
      state.result = null;
      if (Object.keys(state.joined).length) this.startCountdown(now);
      else { state.status = 'waiting'; delete state.startsAt; delete state.endsAt; }
      changed = true;
    } else if (state.status === 'waiting' && Object.keys(state.joined).length && now >= (state.opensAt ?? now)) {
      this.startCountdown(now);
      changed = true;
    }
    return changed;
  }

  private startCountdown(now: number) {
    const state = this.state;
    // The free minutes at the start of halftime delay the first countdown only.
    if (now < (state.opensAt ?? now)) return;
    state.status = 'countdown';
    state.startsAt = now + BAK_COUNTDOWN_MS;
    delete state.endsAt;
  }

  private start(now: number) {
    const state = this.state;
    const present = this.options.present ?? (() => true);
    const sides = new Set(Object.entries(state.joined).filter(([participantId]) => present(participantId)).map(([, joined]) => joined.side));
    if (!sides.size) { state.status = 'waiting'; delete state.startsAt; return; }
    state.status = 'playing';
    state.round++;
    state.startsAt = now;
    state.endsAt = now + BAK_ROUND_MS;
    state.scores = {};
    state.throws = [];
    state.result = null;
    for (const joined of Object.values(state.joined)) joined.readyAt = now;
    // A side nobody joined gets one virtual participant with this round's pace.
    for (const side of BAK_SIDES) {
      state.teams[side].npc = sides.has(side) ? null : {
        pace: BAK_NPC_PACE.min + this.random() * (BAK_NPC_PACE.max - BAK_NPC_PACE.min), hits: 0, throws: 0,
        nextThrowAt: now + BAK_NPC_THROW_MS,
      };
    }
  }

  /** The virtual participant throws on a steady beat; a throw hits whenever its pace is ahead of its hits. */
  private npcThrows(now: number) {
    const state = this.state;
    let changed = false;
    for (const side of BAK_SIDES) {
      const npc = state.teams[side].npc;
      while (npc && npc.nextThrowAt <= Math.min(now, state.endsAt!)) {
        const at = npc.nextThrowAt;
        const hit = Math.floor(npc.pace * (at - state.startsAt!) / BAK_ROUND_MS) > npc.hits;
        npc.throws++;
        if (hit) npc.hits++;
        this.record({ participantId: null, side, hit, offset: hit ? 0 : 1, at });
        npc.nextThrowAt += BAK_NPC_THROW_MS;
        changed = true;
      }
    }
    return changed;
  }

  private record(entry: Omit<BakThrow, 'seq'>) {
    const state = this.state;
    state.throws = [...state.throws, { ...entry, offset: Math.round(entry.offset * 100) / 100, seq: ++this.seq }].slice(-BAK_THROW_HISTORY);
  }

  private finish(reason: 'target' | 'time', winner: BakSide | null, now: number) {
    const state = this.state;
    const rewarded = winner === null ? [] : Object.entries(state.scores)
      .filter(([, score]) => score.side === winner && score.hits > 0).map(([participantId]) => participantId);
    state.status = 'result';
    state.result = { winner, reason, at: now, rewarded };
    state.endsAt = now + BAK_RESULT_MS;
    this.options.onRoundEnd?.({
      round: state.round, winner, reason,
      npcSides: BAK_SIDES.filter(side => state.teams[side].npc),
      players: Object.entries(state.scores).map(([participantId, score]) => ({ participantId, ...score })),
    });
  }
}
