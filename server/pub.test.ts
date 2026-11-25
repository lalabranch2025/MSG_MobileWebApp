import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientToServerEvents, JoinRequest, Player, Pose, ServerToClientEvents, WatchRoom } from '../shared/protocol.js';
import { PUB_SCARF_SLOTS } from '../shared/pub.js';
import { dartsScore, DARTS_PAUSE_MS, QUIZ_QUESTION_MS, QUIZ_QUESTIONS, QUIZ_REVEAL_MS, type PubState } from '../shared/pubGames.js';
import { isSeatReachable } from '../shared/seats.js';
import { getStadium } from '../shared/stadiums.js';
import { createLounge } from './src/lounge.js';
import { QUIZ_ANSWERS } from './src/pubGames.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
type Point = { x: number; z: number };
const layout = getStadium('corner-flag').layout;

// Guests walk between the bar, booths and the oche, so these take a few seconds each.
describe('pub rounds, quiz, darts and scarves', { timeout: 40_000 }, () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  let elapsed: number;
  const sockets: Client[] = [];

  beforeEach(async () => {
    elapsed = 0;
    lounge = createLounge({ now: () => Date.now() + elapsed });
    await new Promise<void>(resolve => lounge.http.listen(0, '127.0.0.1', resolve));
    address = 'http://127.0.0.1:' + (lounge.http.address() as AddressInfo).port;
  });
  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.disconnect();
    await lounge.close();
  });

  async function enter(nickname: string, extra: Partial<JoinRequest> = {}) {
    const socket: Client = connect(address, { autoConnect: false, forceNew: true, reconnection: false,
      transports: ['websocket'], extraHeaders: { Origin: address } });
    sockets.push(socket);
    const state = { players: [] as Player[], notices: [] as string[], pub: undefined as PubState | undefined, pubEvents: 0 };
    socket.on('players', players => { state.players = players; });
    socket.on('notice', notice => state.notices.push(notice));
    socket.on('pub', pub => { state.pub = pub; state.pubEvents++; });
    const joined = new Promise<{ self: Player; key: string; watch: WatchRoom }>(resolve =>
      socket.once('joined', (self, key, watch) => resolve({ self, key, watch })));
    socket.connect();
    socket.emit('join', { nickname, direct: true, ...extra });
    return { socket, state, ...await joined };
  }
  type Guest = Awaited<ReturnType<typeof enter>>;
  const me = (guest: Guest) => guest.state.players.find(player => player.id === guest.self.id);

  // Sprint in short legal steps, as a client would, until the server has the guest there.
  async function walk(guest: Guest, points: Point[]) {
    let at = { x: guest.self.x, z: guest.self.z };
    for (const point of points) {
      const steps = Math.ceil(Math.hypot(point.x - at.x, point.z - at.z) / 0.6);
      for (let step = 1; step <= steps; step++) {
        const pose: Pose = step === steps ? { ...point, yaw: 0 } : { x: at.x + (point.x - at.x) * step / steps, z: at.z + (point.z - at.z) * step / steps, yaw: 0 };
        guest.socket.emit('move', { ...pose, sprinting: true });
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      at = point;
    }
    await vi.waitFor(() => expect(me(guest)).toMatchObject(at));
    guest.self = { ...guest.self, ...at };
  }
  async function sit(guest: Guest, tableId: string) {
    const taken = new Set(guest.state.players.flatMap(player => player.seatId ? [player.seatId] : []));
    const seat = layout.seats.filter(chair => chair.tableId === tableId && !taken.has(chair.id) && isSeatReachable(chair, guest.self.x, guest.self.z))
      .sort((a, b) => Math.hypot(a.x - guest.self.x, a.z - guest.self.z) - Math.hypot(b.x - guest.self.x, b.z - guest.self.z))[0];
    expect(seat, tableId).toBeDefined();
    const sat = new Promise<Pose>(resolve => guest.socket.once('corrected', resolve));
    guest.socket.emit('sit', seat.id);
    await sat;
    await vi.waitFor(() => expect(me(guest)?.seatId).toBe(seat.id));
    return seat;
  }
  const tick = () => new Promise(resolve => setTimeout(resolve, 250));

  it('serves at the bar only, and a round to everyone at the buyer’s table but not the bar', async () => {
    const host = await enter('바손님', { stadiumId: 'corner-flag' });
    const friend = await enter('부스친구', { roomId: host.watch.id });
    const stool = await enter('바스툴', { roomId: host.watch.id });
    await vi.waitFor(() => expect(host.state.pub).toEqual({ rounds: [], quiz: null, darts: null, scarves: [] }));
    expect(me(host)?.carry).toBeNull();
    friend.socket.emit('barOrder', 'tea');
    await walk(host, [{ x: 0, z: -9.8 }]);
    host.socket.emit('barOrder', 'beer' as never);
    await vi.waitFor(() => expect(host.state.notices).toContain('메뉴판에서 다시 골라 주세요.'));
    host.socket.emit('barOrder', 'lemonade');
    await vi.waitFor(() => expect(friend.state.players.find(player => player.id === host.self.id)?.carry).toBe('lemonade'));
    await walk(friend, [{ x: -6.2, z: -10.4 }]);
    friend.socket.emit('barOrder', 'tea');
    await vi.waitFor(() => expect(friend.state.notices).toContain('바 앞으로 가서 주문해 주세요.'));
    // Booth b1 for the host and friend, a bar stool for the third guest.
    await walk(host, [{ x: -6.2, z: -10.4 }]);
    await sit(host, 'b1');
    await sit(friend, 'b1');
    await walk(stool, [{ x: 0, z: -9.6 }]);
    await sit(stool, 'bar');
    stool.socket.emit('barOrder', 'tea');
    await vi.waitFor(() => expect(me(stool)?.carry).toBe('tea'));
    stool.socket.emit('buyRound', 'cola');
    await vi.waitFor(() => expect(stool.state.notices).toContain('테이블이나 부스에 앉아서 일행에게 한 잔씩 살 수 있어요.'));
    friend.socket.emit('buyRound', 'cola');
    for (const view of [host, friend, stool]) {
      await vi.waitFor(() => expect(view.state.pub?.rounds).toEqual([expect.objectContaining({
        tableId: 'b1', buyer: friend.self.participantId, item: 'cola',
      })]));
    }
    expect(new Set(stool.state.pub!.rounds[0].served)).toEqual(new Set([host.self.participantId, friend.self.participantId]));
    await vi.waitFor(() => expect(stool.state.players.find(player => player.id === host.self.id)?.carry).toBe('cola'));
    expect(stool.state.players.find(player => player.id === friend.self.id)?.carry).toBe('cola');
    expect(me(stool)?.carry).toBe('tea');
  });

  it('lets only the host start the quiz and scores each table team on the shared board', async () => {
    const host = await enter('퀴즈방장', { stadiumId: 'corner-flag' });
    const friend = await enter('퀴즈친구', { roomId: host.watch.id });
    const stander = await enter('서있는팬', { roomId: host.watch.id });
    friend.socket.emit('quizStart');
    await vi.waitFor(() => expect(friend.state.notices).toContain('모임을 만든 팬이 하프타임 퀴즈를 시작할 수 있어요.'));
    await walk(host, [{ x: -6.2, z: -10.4 }]);
    await sit(host, 'b1');
    await walk(friend, [{ x: 0, z: -9.6 }]);
    await sit(friend, 'bar');
    host.socket.emit('quizStart');
    await vi.waitFor(() => expect(friend.state.pub?.quiz).toMatchObject({ current: 0, phase: 'question' }));
    const quiz = friend.state.pub!.quiz!;
    expect(quiz.questions).toHaveLength(5);
    expect(new Set(quiz.questions).size).toBe(5);
    expect(quiz.revealed).toEqual([null, null, null, null, null]);
    const correct = (index: number) => QUIZ_ANSWERS[QUIZ_QUESTIONS[quiz.questions[index]].id];
    stander.socket.emit('quizAnswer', 0, 1);
    await vi.waitFor(() => expect(stander.state.notices).toContain('자리에 앉으면 그 테이블 팀으로 답할 수 있어요.'));
    host.socket.emit('quizAnswer', 0, (correct(0) + 1) % 4);
    host.socket.emit('quizAnswer', 0, correct(0));
    friend.socket.emit('quizAnswer', 0, (correct(0) + 1) % 4);
    await vi.waitFor(() => expect(stander.state.pub?.quiz?.answers).toEqual({ b1: [correct(0), null, null, null, null], bar: [(correct(0) + 1) % 4, null, null, null, null] }));
    // The answer of question 0 is sent only once the question closes.
    elapsed += QUIZ_QUESTION_MS;
    for (const view of [host, friend, stander]) {
      await vi.waitFor(() => expect(view.state.pub?.quiz).toMatchObject({ phase: 'reveal', scores: { b1: 1, bar: 0 } }));
    }
    expect(stander.state.pub!.quiz!.revealed[0]).toBe(correct(0));
    host.socket.emit('quizAnswer', 0, 0);
    elapsed += QUIZ_REVEAL_MS;
    await vi.waitFor(() => expect(host.state.pub?.quiz).toMatchObject({ current: 1, phase: 'question' }));
    host.socket.emit('quizStart');
    await vi.waitFor(() => expect(host.state.notices).toContain('퀴즈가 이미 진행 중이에요.'));
    for (let question = 1; question < 5; question++) {
      host.socket.emit('quizAnswer', question, correct(question));
      await tick();
      elapsed += QUIZ_QUESTION_MS; await tick();
      elapsed += QUIZ_REVEAL_MS; await tick();
    }
    await vi.waitFor(() => expect(stander.state.pub?.quiz).toMatchObject({ phase: 'done', scores: { b1: 5, bar: 0 } }));
    expect(stander.state.pub!.quiz!.revealed).toEqual([0, 1, 2, 3, 4].map(correct));
    // The final board stays until the host starts another quiz.
    host.socket.emit('quizStart');
    await vi.waitFor(() => expect(stander.state.pub?.quiz).toMatchObject({ phase: 'question', current: 0, scores: {} }));
  });

  it('plays darts for two at the oche in turns, judges each throw on the server and keeps the result', async () => {
    const first = await enter('다트1', { stadiumId: 'corner-flag' });
    const second = await enter('다트2', { roomId: first.watch.id });
    const third = await enter('구경꾼', { roomId: first.watch.id });
    first.socket.emit('dartsJoin');
    await vi.waitFor(() => expect(first.state.notices).toContain('다트 앞(오체 선 뒤)에 서서 참가해 주세요.'));
    await walk(first, [{ x: 4.0, z: -10.3 }, { x: 5.9, z: -9.0 }]);
    await walk(second, [{ x: 4.0, z: -10.3 }, { x: 5.9, z: -9.6 }]);
    await walk(third, [{ x: 4.0, z: -10.3 }, { x: 5.4, z: -9.3 }]);
    first.socket.emit('dartsJoin');
    await vi.waitFor(() => expect(third.state.pub?.darts).toEqual({ players: [first.self.participantId], throws: [] }));
    second.socket.emit('dartsJoin');
    await vi.waitFor(() => expect(third.state.pub?.darts?.players).toEqual([first.self.participantId, second.self.participantId]));
    third.socket.emit('dartsJoin');
    await vi.waitFor(() => expect(third.state.notices).toContain('지금은 두 사람이 다트를 하고 있어요.'));
    // Throws before the aim starts, or out of turn, are ignored.
    first.socket.emit('dartsThrow');
    second.socket.emit('dartsThrow');
    await tick();
    expect(third.state.pub?.darts?.throws).toEqual([]);
    elapsed += 1500;
    for (let index = 0; index < 6; index++) {
      const thrower = index % 2 ? second : first;
      thrower.socket.emit('dartsThrow');
      await vi.waitFor(() => expect(third.state.pub?.darts?.throws).toHaveLength(index + 1));
      elapsed += DARTS_PAUSE_MS + 37 * index;
    }
    const darts = third.state.pub!.darts!;
    expect(darts.throws.map(entry => entry.participantId)).toEqual([0, 1, 0, 1, 0, 1].map(i => darts.players[i]));
    for (const entry of darts.throws) expect(entry.score).toBe(dartsScore(entry.offset));
    const totals = darts.players.map(id => darts.throws.filter(entry => entry.participantId === id).reduce((sum, entry) => sum + entry.score, 0));
    expect(darts.finishedAt).toBeDefined();
    expect(darts.winner).toBe(totals[0] === totals[1] ? null : darts.players[totals[0] > totals[1] ? 0 : 1]);
    // A new game replaces the result; a player leaving the room stops a running game.
    first.socket.emit('dartsJoin'); second.socket.emit('dartsJoin');
    await vi.waitFor(() => expect(third.state.pub?.darts).toMatchObject({ throws: [], players: [first.self.participantId, second.self.participantId] }));
    second.socket.disconnect();
    await vi.waitFor(() => expect(third.state.pub?.darts).toMatchObject({ stopped: true, winner: null }));
  });

  it('hangs one scarf per guest on the nearest free beam slot and keeps scarves and rounds across a reconnect', async () => {
    const host = await enter('스카프팬', { stadiumId: 'corner-flag' });
    const friend = await enter('스카프친구', { roomId: host.watch.id });
    host.socket.emit('scarfHang', 'chelsea');
    await vi.waitFor(() => expect(host.state.notices).toContain('구단을 다시 골라 주세요.'));
    const nearest = (guest: Guest) => PUB_SCARF_SLOTS.map((slot, index) => ({ index, d: Math.hypot(slot.x - guest.self.x, slot.z - guest.self.z) }))
      .sort((a, b) => a.d - b.d).map(slot => slot.index);
    host.socket.emit('scarfHang', 'arsenal');
    await vi.waitFor(() => expect(friend.state.pub?.scarves).toEqual([expect.objectContaining({ participantId: host.self.participantId, clubId: 'arsenal', slot: nearest(host)[0] })]));
    host.socket.emit('scarfHang', 'liverpool');
    await vi.waitFor(() => expect(friend.state.pub?.scarves).toEqual([expect.objectContaining({ clubId: 'liverpool', slot: nearest(host)[0] })]));
    friend.self = { ...friend.self, x: host.self.x, z: host.self.z };
    await walk(friend, [{ x: host.self.x, z: host.self.z + 0.8 }]);
    friend.socket.emit('scarfHang', 'tottenham');
    await vi.waitFor(() => expect(host.state.pub?.scarves).toHaveLength(2));
    const slots = host.state.pub!.scarves.map(entry => entry.slot);
    expect(new Set(slots).size).toBe(2);
    await walk(host, [{ x: 0, z: -9.8 }]);
    host.socket.emit('barOrder', 'pie');
    await vi.waitFor(() => expect(me(host)?.carry).toBe('pie'));
    host.socket.disconnect();
    const back = await enter('스카프팬', { roomId: host.watch.id, resumeKey: host.key });
    await vi.waitFor(() => expect(back.state.pub?.scarves).toHaveLength(2));
    expect(back.self.carry).toBe('pie');
  });

  it('ignores pub events in the chicken shop and the stadiums', async () => {
    for (const stadiumId of ['chicken-shop', 'anfield']) {
      const fan = await enter('펍아님', { stadiumId });
      for (const event of ['quizStart', 'dartsJoin', 'dartsThrow', 'dartsLeave'] as const) fan.socket.emit(event);
      fan.socket.emit('barOrder', 'cola');
      fan.socket.emit('buyRound', 'cola');
      fan.socket.emit('scarfHang', 'arsenal');
      await tick();
      expect(fan.state.pubEvents, stadiumId).toBe(0);
      expect(fan.state.notices, stadiumId).toEqual([]);
      expect(me(fan)?.carry, stadiumId).toBeUndefined();
    }
  });
});
