import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BAK_AIM_PERIOD_MS, BAK_COUNTDOWN_MS, BAK_RIG, BAK_ROUND_MS, bakPoles, bakRigs, inBakZone, type BakState } from '../shared/bakGame.js';
import type { ClientToServerEvents, JoinRequest, Player, Pose, ServerToClientEvents, WatchRoom } from '../shared/protocol.js';
import { getStadium } from '../shared/stadiums.js';
import type { ServerAnalyticsEvent } from './src/analytics.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
const field = getStadium('anfield').layout.field!;

describe('박터트리기 in a stadium room', { timeout: 30_000 }, () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  let elapsed: number;
  let logged: ServerAnalyticsEvent[];
  const sockets: Client[] = [];
  const serverNow = () => Date.now() + elapsed;

  beforeEach(async () => {
    elapsed = 0;
    logged = [];
    lounge = createLounge({ now: serverNow, analytics: event => logged.push(event) });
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
    const state = { players: [] as Player[], notices: [] as string[], bak: undefined as BakState | undefined, corrected: [] as Pose[] };
    socket.on('players', players => { state.players = players; });
    socket.on('notice', notice => state.notices.push(notice));
    socket.on('bak', bak => { state.bak = bak; });
    socket.on('corrected', pose => state.corrected.push(pose));
    const joined = new Promise<{ self: Player; watch: WatchRoom }>(resolve => socket.once('joined', (self, _, watch) => resolve({ self, watch })));
    socket.connect();
    socket.emit('join', { nickname, ...extra });
    return { socket, state, ...await joined };
  }
  type Guest = Awaited<ReturnType<typeof enter>>;
  const me = (guest: Guest) => guest.state.players.find(player => player.id === guest.self.id);
  /** Move the server clock so it reads `at` (plus a little network time) when the next event arrives. */
  const clockTo = (at: number) => { elapsed += at + 20 - serverNow(); };
  /** Sprint in short legal steps, as a client would, until the server has the guest there. */
  async function walk(guest: Guest, to: { x: number; z: number }) {
    const from = { x: me(guest)!.x, z: me(guest)!.z };
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.6));
    for (let step = 1; step <= steps; step++) {
      guest.socket.emit('move', { x: from.x + (to.x - from.x) * step / steps, z: from.z + (to.z - from.z) * step / steps, yaw: Math.PI, sprinting: true });
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    await vi.waitFor(() => expect(me(guest)).toMatchObject(to));
  }

  it('opens at halftime, puts each side on its line, judges throws and logs the round', async () => {
    const host = await enter('홈팬', { stadiumId: 'anfield', direct: true });
    const guest = await enter('중립팬', { roomId: host.watch.id, team: null, direct: true });
    await vi.waitFor(() => expect(guest.state.bak?.status).toBe('closed'));
    host.socket.emit('bakJoin');
    await vi.waitFor(() => expect(host.state.notices).toContain('박터트리기는 하프타임에 열려요.'));

    host.socket.emit('matchdayPhase', 'halftime');
    await vi.waitFor(() => expect(guest.state.bak?.status).toBe('waiting'));
    host.socket.emit('bakJoin');
    await vi.waitFor(() => expect(guest.state.bak?.status).toBe('countdown'));
    // The host supports Liverpool (the home side by default) and lands on the home line.
    await vi.waitFor(() => expect(me(host)).toBeDefined());
    await vi.waitFor(() => expect(inBakZone(field, 'home', me(host)!.x, me(host)!.z)).toBe(true));
    expect(host.state.corrected.at(-1)?.yaw).toBeCloseTo(Math.PI);

    // A fan with no team must pick one; picking also dresses them in that club's kit.
    guest.socket.emit('bakJoin');
    await vi.waitFor(() => expect(guest.state.notices).toContain('응원할 팀을 골라 참가해 주세요.'));
    guest.socket.emit('bakJoin', 'away');
    await vi.waitFor(() => expect(host.state.bak?.joined).toMatchObject({ [guest.self.participantId]: { side: 'away' } }));
    await vi.waitFor(() => expect(me(guest)?.team).toBe('tottenham'));
    await vi.waitFor(() => expect(inBakZone(field, 'away', me(guest)!.x, me(guest)!.z)).toBe(true));
    expect(logged.filter(event => event.event === 'bak_join').map(event => event.side).sort()).toEqual(['away', 'home']);

    elapsed += BAK_COUNTDOWN_MS;
    await vi.waitFor(() => expect(host.state.bak?.status).toBe('playing'));
    const bak = host.state.bak!;
    expect(bak.teams.home.npc).toBeNull();
    expect(bak.teams.away.npc).toBeNull();
    const start = bak.startsAt!;

    // Pressed with the needle in the middle: a hit, seen the same on both screens.
    clockTo(start + BAK_AIM_PERIOD_MS / 4);
    host.socket.emit('bakThrow', start + BAK_AIM_PERIOD_MS / 4);
    await vi.waitFor(() => expect(guest.state.bak?.scores[host.self.participantId]).toEqual({ side: 'home', hits: 1, throws: 1 }));
    // Pressed at the far edge: a miss.
    clockTo(start + BAK_AIM_PERIOD_MS / 2);
    guest.socket.emit('bakThrow', start + BAK_AIM_PERIOD_MS / 2);
    await vi.waitFor(() => expect(host.state.bak?.scores[guest.self.participantId]).toEqual({ side: 'away', hits: 0, throws: 1 }));
    expect(host.state.bak!.throws.map(entry => [entry.participantId, entry.hit]))
      .toEqual([[host.self.participantId, true], [guest.self.participantId, false]]);

    // Time runs out: the higher average wins, and each participant's part is logged.
    elapsed += BAK_ROUND_MS;
    await vi.waitFor(() => expect(guest.state.bak?.status).toBe('result'));
    expect(guest.state.bak!.result).toMatchObject({ winner: 'home', reason: 'time', rewarded: [host.self.participantId] });
    const rounds = logged.filter(event => event.event === 'bak_round');
    expect(rounds.map(event => [event.participant_id, event.outcome, event.hits, event.vs_npc]).sort()).toEqual([
      [guest.self.participantId, 'lose', 0, false], [host.self.participantId, 'win', 1, false]].sort());

    // Back to the second half: the game closes for everyone.
    host.socket.emit('matchdayPhase', 'live');
    await vi.waitFor(() => expect(guest.state.bak).toMatchObject({ status: 'closed', joined: {} }));
  });

  it('keeps a fan’s place through a dropped connection but not after leaving', async () => {
    const host = await enter('홈팬', { stadiumId: 'anfield', direct: true });
    host.socket.emit('matchdayPhase', 'halftime');
    await vi.waitFor(() => expect(host.state.bak?.status).toBe('waiting'));
    const friend = await enter('친구', { roomId: host.watch.id, direct: true });
    friend.socket.emit('bakJoin');
    await vi.waitFor(() => expect(host.state.bak?.joined[friend.self.participantId]).toBeDefined());
    friend.socket.disconnect();
    await vi.waitFor(() => expect(host.state.players).toHaveLength(1));
    expect(host.state.bak!.joined[friend.self.participantId]).toBeDefined();

    host.socket.emit('bakJoin');
    await vi.waitFor(() => expect(host.state.bak?.joined[host.self.participantId]).toBeDefined());
    host.socket.emit('bakLeave');
    await vi.waitFor(() => expect(host.state.bak?.joined[host.self.participantId]).toBeUndefined());
  });

  it('puts the 박 poles in the way only at halftime and steps a fan off a base when they go up', async () => {
    const host = await enter('홈팬', { stadiumId: 'anfield', direct: true });
    host.socket.emit('matchdayPhase', 'halftime');
    await vi.waitFor(() => expect(host.state.bak?.status).toBe('waiting'));
    host.socket.emit('bakJoin');
    await vi.waitFor(() => expect(inBakZone(field, 'home', me(host)!.x, me(host)!.z)).toBe(true));
    const rig = bakRigs(field).home, pole = bakPoles(field)[0];
    expect(pole.side).toBe('home');
    // Under the 박 is open ground; the pole's base behind it is not.
    await walk(host, { x: rig.x, z: rig.z + 0.4 });
    const corrections = host.state.corrected.length;
    host.socket.emit('move', { x: pole.x, z: pole.z + 0.2, yaw: Math.PI, sprinting: true });
    await vi.waitFor(() => expect(host.state.corrected.length).toBeGreaterThan(corrections));
    await new Promise(resolve => setTimeout(resolve, 150));
    expect(me(host)).toMatchObject({ x: rig.x, z: rig.z + 0.4 });

    // In the second half the stands are gone and the spot is open ground again.
    host.socket.emit('matchdayPhase', 'live');
    await vi.waitFor(() => expect(host.state.bak?.status).toBe('closed'));
    await walk(host, { x: pole.x, z: pole.z });
    // Halftime again: the pole goes up where the fan stands, so the fan is stepped in front of it.
    host.socket.emit('matchdayPhase', 'halftime');
    await vi.waitFor(() => expect(me(host)?.z).toBeCloseTo(pole.z + BAK_RIG.poleBack + 0.8));
    expect(host.state.corrected.at(-1)).toMatchObject({ x: pole.x, z: pole.z + BAK_RIG.poleBack + 0.8 });
  });
});
