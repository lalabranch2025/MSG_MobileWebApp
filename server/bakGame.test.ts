import { describe, expect, it } from 'vitest';
import {
  BAK_AIM_PERIOD_MS, BAK_COOLDOWN_MS, BAK_COUNTDOWN_MS, BAK_LATE_START_MS, BAK_NPC_PACE, BAK_RESULT_MS, BAK_ROUND_MS,
  bakArrival, bakAverage, type BakSide,
} from '../shared/bakGame.js';
import type { Player } from '../shared/protocol.js';
import { getStadium } from '../shared/stadiums.js';
import { BakGame, type BakRoundSummary } from './src/bakGame.js';

const layout = getStadium('anfield').layout;
const field = layout.field!;
const MIDDLE = BAK_AIM_PERIOD_MS / 4;

/** A standing fan on their side's line (or wherever `at` puts them). */
function fan(participantId: string, team: string | null, side: BakSide = 'home', at?: { x: number; z: number }): Player {
  const spot = at ?? bakArrival(layout, side)!;
  return { id: 'socket-' + participantId, participantId, nickname: participantId, x: spot.x, z: spot.z, yaw: Math.PI,
    jumpAt: null, seatId: null, color: '#fff', emote: null, emoteAt: 0, team };
}

function game(options: { random?: () => number; present?: (id: string) => boolean } = {}) {
  const rounds: BakRoundSummary[] = [];
  const bak = new BakGame(field, 'liverpool', 'tottenham', { ...options, onRoundEnd: summary => rounds.push(summary) });
  return { bak, rounds };
}

/** Open at `t`, join the given fans and run the countdown; returns the round's start time. */
function startRound(bak: BakGame, fans: [Player, BakSide | undefined][], t = 1_000) {
  bak.setOpen(true, t);
  for (const [player, side] of fans) expect(bak.join(player, side ?? bak.sideFor(player, undefined), t)).toBe(true);
  expect(bak.state.status).toBe('countdown');
  expect(bak.tick(t + BAK_COUNTDOWN_MS)).toBe(true);
  expect(bak.state.status).toBe('playing');
  return t + BAK_COUNTDOWN_MS;
}

describe('박터트리기 game', () => {
  it('is closed outside halftime and asks a fan without a match club to pick a side', () => {
    const { bak } = game();
    const neutral = fan('n', null);
    expect(bak.join(fan('h', 'liverpool'), 'home', 0)).toBe('박터트리기는 하프타임에 열려요.');
    expect(bak.setOpen(true, 0)).toBe(true);
    expect(bak.setOpen(true, 5)).toBe(false);
    expect(bak.state).toMatchObject({ status: 'waiting', opensAt: 0 });
    expect(bak.join(neutral, bak.sideFor(neutral, undefined), 0)).toBe('응원할 팀을 골라 참가해 주세요.');
    expect(bak.sideFor(neutral, 'away')).toBe('away');
    // A supporter plays for their club whatever side they ask for.
    expect(bak.sideFor(fan('s', 'tottenham'), 'home')).toBe('away');
    expect(bak.join(neutral, 'away', 0)).toBe(true);
    expect(bak.join(neutral, 'away', 0)).toBe(false);
    expect(bak.state).toMatchObject({ status: 'countdown', startsAt: BAK_COUNTDOWN_MS, joined: { n: { side: 'away' } } });
  });

  it('fills an empty side with one virtual participant whose pace stays in range', () => {
    const { bak } = game({ random: () => 1 });
    const start = startRound(bak, [[fan('h', 'liverpool'), 'home']]);
    expect(bak.state.round).toBe(1);
    expect(bak.state.teams.home.npc).toBeNull();
    expect(bak.state.teams.away.npc).toMatchObject({ pace: BAK_NPC_PACE.max, hits: 0 });
    bak.tick(start + BAK_ROUND_MS / 2);
    const npc = bak.state.teams.away.npc!;
    expect(npc.hits).toBe(Math.floor(BAK_NPC_PACE.max / 2));
    expect(npc.throws).toBeGreaterThan(npc.hits);
    expect(bak.state.throws.filter(entry => entry.participantId === null).length).toBe(npc.throws);
    expect(bakAverage(bak.state, 'away')).toBe(npc.hits);
  });

  it('hits in the middle of the swing, waits out the cooldown and wins at an average of ten', () => {
    const { bak, rounds } = game({ random: () => 0 });
    const home = fan('h', 'liverpool');
    const start = startRound(bak, [[home, 'home']]);
    expect(bak.throw(home, start, start)).toBe(true);
    expect(bak.state.scores.h).toEqual({ side: 'home', hits: 0, throws: 1 });
    // Pressing again before the cooldown ends is ignored.
    expect(bak.throw(home, start + BAK_COOLDOWN_MS - 1, start + BAK_COOLDOWN_MS - 1)).toBe(false);
    let ready = start + BAK_COOLDOWN_MS;
    for (let hit = 1; hit <= 10; hit++) {
      expect(bak.throw(home, ready + MIDDLE, ready + MIDDLE + 120)).toBe(true);
      expect(bak.state.scores.h.hits).toBe(hit);
      ready = ready + MIDDLE + BAK_COOLDOWN_MS;
    }
    expect(bak.state.status).toBe('result');
    expect(bak.state.result).toMatchObject({ winner: 'home', reason: 'target', rewarded: ['h'] });
    expect(rounds).toEqual([{ round: 1, winner: 'home', reason: 'target', npcSides: ['away'],
      players: [{ participantId: 'h', side: 'home', hits: 10, throws: 11 }] }]);
    // Throws after the end are not counted.
    expect(bak.throw(home, ready + MIDDLE, ready + MIDDLE)).toBe(false);
    // The fan is still joined, so the next countdown follows the result.
    const resultEnd = bak.state.endsAt!;
    expect(bak.tick(resultEnd)).toBe(true);
    expect(bak.state).toMatchObject({ status: 'countdown', startsAt: resultEnd + BAK_COUNTDOWN_MS, result: null });
    bak.tick(resultEnd + BAK_COUNTDOWN_MS);
    expect(bak.state).toMatchObject({ status: 'playing', round: 2, scores: {} });
  });

  it('accepts only throws from the side’s line, standing', () => {
    const { bak } = game();
    const home = fan('h', 'liverpool');
    const start = startRound(bak, [[home, 'home']]);
    const awayLine = bakArrival(layout, 'away')!;
    Object.assign(home, { x: awayLine.x, z: awayLine.z });
    expect(bak.throw(home, start + MIDDLE, start + MIDDLE)).toBe('우리 팀 던지는 줄로 돌아가 주세요.');
    Object.assign(home, bakArrival(layout, 'home'), { seatId: 'seat-1' });
    expect(bak.throw(home, start + MIDDLE, start + MIDDLE)).toBe('우리 팀 던지는 줄로 돌아가 주세요.');
    home.seatId = null;
    expect(bak.throw(fan('x', 'liverpool'), start + MIDDLE, start + MIDDLE)).toBe('먼저 박터트리기에 참가해 주세요.');
    expect(bak.throw(home, start + MIDDLE, start + MIDDLE)).toBe(true);
  });

  it('judges a slow phone by the moment it pressed, within the allowance', () => {
    const { bak } = game();
    const home = fan('h', 'liverpool');
    const start = startRound(bak, [[home, 'home']]);
    // Pressed in the middle, received 250 ms later: still a hit.
    expect(bak.throw(home, start + MIDDLE, start + MIDDLE + 250)).toBe(true);
    expect(bak.state.scores.h.hits).toBe(1);
    // A claimed moment far in the past is judged at receipt instead (here an edge: a miss).
    const ready = start + MIDDLE + BAK_COOLDOWN_MS;
    expect(bak.throw(home, ready + MIDDLE, ready + BAK_AIM_PERIOD_MS)).toBe(true);
    expect(bak.state.scores.h).toEqual({ side: 'home', hits: 1, throws: 2 });
  });

  it('lets nobody start throwing in the last seconds, and keeps the throws of a fan who left', () => {
    const { bak } = game();
    const home = fan('h', 'liverpool'), late = fan('l', 'liverpool', 'home', bakArrival(layout, 'home', [fan('h', 'liverpool')])!);
    const away = fan('a', 'tottenham', 'away');
    const start = startRound(bak, [[home, 'home'], [away, 'away']]);
    expect(bak.state.teams.home.npc).toBeNull();
    expect(bak.state.teams.away.npc).toBeNull();
    expect(bak.throw(home, start + MIDDLE, start + MIDDLE)).toBe(true);
    const cutoff = start + BAK_ROUND_MS - BAK_LATE_START_MS;
    expect(bak.join(late, 'home', cutoff - 5_000)).toBe(true);
    expect(bak.throw(late, cutoff + 1, cutoff + 1)).toBe('이번 판은 곧 끝나요. 다음 판에 함께해요.');
    expect(bak.leave('h')).toBe(true);
    expect(bak.state.joined.h).toBeUndefined();
    expect(bak.state.scores.h.hits).toBe(1);
    expect(bakAverage(bak.state, 'home')).toBe(1);
  });

  it('ends on time with the higher average winning, or a draw on equal averages', () => {
    const winner = game();
    const home = fan('h', 'liverpool'), away = fan('a', 'tottenham', 'away');
    let start = startRound(winner.bak, [[home, 'home'], [away, 'away']]);
    winner.bak.throw(home, start + MIDDLE, start + MIDDLE);
    winner.bak.throw(away, start, start);
    winner.bak.tick(start + BAK_ROUND_MS - 1);
    expect(winner.bak.state.status).toBe('playing');
    winner.bak.tick(start + BAK_ROUND_MS);
    expect(winner.bak.state.result).toMatchObject({ winner: 'home', reason: 'time', rewarded: ['h'] });
    expect(winner.rounds[0]).toMatchObject({ winner: 'home', reason: 'time', npcSides: [] });

    const draw = game();
    start = startRound(draw.bak, [[fan('h', 'liverpool'), 'home'], [fan('a', 'tottenham', 'away'), 'away']]);
    draw.bak.tick(start + BAK_ROUND_MS);
    expect(draw.bak.state.result).toMatchObject({ winner: null, reason: 'time', rewarded: [] });
    // Nobody left joined: after the result the game waits for the next join.
    draw.bak.leave('h');
    draw.bak.leave('a');
    draw.bak.tick(start + BAK_ROUND_MS + BAK_RESULT_MS);
    expect(draw.bak.state).toMatchObject({ status: 'waiting', result: null });
  });

  it('drops the round in play without a result when halftime ends', () => {
    const { bak, rounds } = game();
    const home = fan('h', 'liverpool');
    const start = startRound(bak, [[home, 'home']]);
    bak.throw(home, start + MIDDLE, start + MIDDLE);
    expect(bak.setOpen(false, start + 5_000)).toBe(true);
    expect(bak.state).toMatchObject({ status: 'closed', joined: {}, scores: {}, result: null });
    expect(bak.setOpen(false, start + 6_000)).toBe(false);
    expect(rounds).toEqual([]);
    expect(bak.throw(home, start + 7_000, start + 7_000)).toBe(false);
  });

  it('gives a side whose only joiner dropped out a virtual participant, and drops a fan who changes club', () => {
    const away = fan('a', 'tottenham', 'away');
    const { bak } = game({ present: participantId => participantId !== 'gone' });
    startRound(bak, [[fan('gone', 'liverpool'), 'home'], [away, 'away']]);
    expect(bak.state.teams.home.npc).not.toBeNull();
    expect(bak.state.teams.away.npc).toBeNull();
    away.team = 'liverpool';
    expect(bak.teamChanged(away)).toBe(true);
    expect(bak.state.joined.a).toBeUndefined();
    expect(bak.teamChanged(away)).toBe(false);
  });

  it('cancels a countdown when everyone leaves', () => {
    const { bak } = game();
    bak.setOpen(true, 0);
    bak.join(fan('h', 'liverpool'), 'home', 0);
    expect(bak.leave('h')).toBe(true);
    expect(bak.state.status).toBe('waiting');
    expect(bak.tick(BAK_COUNTDOWN_MS)).toBe(false);
    expect(bak.state.status).toBe('waiting');
  });
});
