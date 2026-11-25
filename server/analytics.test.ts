import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { zoneAt } from '../shared/analytics.js';
import type { ClientToServerEvents, Player, ServerToClientEvents } from '../shared/protocol.js';
import { getStadium } from '../shared/stadiums.js';
import { analyticsFromEnv, stdoutAnalytics, type ServerAnalyticsEvent } from './src/analytics.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('server analytics log', () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  let elapsed: number;
  const events: ServerAnalyticsEvent[] = [];
  const sockets: Client[] = [];

  beforeEach(async () => {
    elapsed = 0;
    events.length = 0;
    const start = Date.now();
    lounge = createLounge({ now: () => start + elapsed, analytics: event => events.push(event) });
    await new Promise<void>(resolve => lounge.http.listen(0, '127.0.0.1', resolve));
    address = 'http://127.0.0.1:' + (lounge.http.address() as AddressInfo).port;
  });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.disconnect();
    await lounge.close();
  });

  async function enter(nickname: string, stadiumId: string, roomId?: string) {
    const socket: Client = connect(address, { forceNew: true, reconnection: false, transports: ['websocket'] });
    sockets.push(socket);
    const joined = new Promise<Player>(resolve => socket.once('joined', self => resolve(self)));
    socket.emit('join', { nickname, stadiumId, roomId, direct: true });
    return { socket, self: await joined };
  }

  const settle = async (count: number) => expect.poll(() => events.length).toBeGreaterThanOrEqual(count);

  it('records accepted actions and the dwell of a visit without names or chat text', async () => {
    const host = await enter('기록확인팬', 'anfield');
    const zone = zoneAt(getStadium('anfield').layout, host.self.x, host.self.z);
    host.socket.emit('chat', '비밀 응원 문구');
    host.socket.emit('emote', 'cheer');
    host.socket.emit('emote', 'dance' as never);
    await settle(4);
    elapsed = 7000;
    host.socket.emit('leave');
    await settle(6);

    expect(events.map(event => event.event)).toEqual(['room_join', 'zone_enter', 'chat_send', 'emote', 'zone_exit', 'room_leave']);
    const [join, enterZone, , emote, exitZone, leave] = events;
    expect(join).toMatchObject({ stadium_id: 'anfield', created: true, invited: false, returning: false, direct: true,
      visibility: 'private', mood: 'chat', access: 'sports-pass' });
    expect(join.room_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(join.participant_id).toBe(host.self.participantId);
    expect(enterZone).toMatchObject({ zone });
    expect(emote).toMatchObject({ emote: 'cheer' });
    expect(exitZone).toMatchObject({ zone, dwell_ms: 7000 });
    expect(leave).toMatchObject({ session_ms: 7000, reason: 'leave' });
    const logged = JSON.stringify(events);
    expect(logged).not.toContain('기록확인팬');
    expect(logged).not.toContain('비밀 응원 문구');
    expect(logged).not.toMatch(/"(x|z|yaw|nickname|text)"/);
  });

  it('marks an invited friend and a dropped connection', async () => {
    const host = await enter('방장', 'tottenham');
    const friend = await enter('친구', 'tottenham', events[0].room_id);
    await settle(4);
    expect(events.filter(event => event.event === 'room_join').map(event => event.invited)).toEqual([false, true]);
    friend.socket.disconnect();
    await expect.poll(() => events.some(event => event.event === 'room_leave' && event.reason === 'disconnect')).toBe(true);
    expect(events.at(-1)?.participant_id).toBe(friend.self.participantId);
    expect(host.socket.connected).toBe(true);
  });

  it('keeps the room working when the log sink throws', async () => {
    await lounge.close();
    lounge = createLounge({ analytics: () => { throw new Error('disk full'); } });
    await new Promise<void>(resolve => lounge.http.listen(0, '127.0.0.1', resolve));
    address = 'http://127.0.0.1:' + (lounge.http.address() as AddressInfo).port;
    const fan = await enter('계속팬', 'anfield');
    const message = new Promise<string>(resolve => fan.socket.once('message', item => resolve(item.text)));
    fan.socket.emit('chat', '그래도 보내져요');
    await expect(message).resolves.toBe('그래도 보내져요');
  });

  it('writes JSON lines only when ANALYTICS_LOG=stdout', () => {
    const lines: string[] = [];
    stdoutAnalytics(line => lines.push(line))({ event: 'jump', at: 1, room_id: 'r', stadium_id: 'anfield', participant_id: 'p' });
    expect(lines).toEqual(['{"type":"analytics","event":"jump","at":1,"room_id":"r","stadium_id":"anfield","participant_id":"p"}\n']);
    expect(analyticsFromEnv('stdout')).toBeTypeOf('function');
    expect(analyticsFromEnv(' STDOUT ')).toBeTypeOf('function');
    expect(analyticsFromEnv(undefined)).toBeUndefined();
    expect(analyticsFromEnv('1')).toBeUndefined();
  });
});
