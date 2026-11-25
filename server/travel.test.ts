import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientToServerEvents, JoinRequest, Player, Pose, ServerToClientEvents, TravelTarget, WatchRoom } from '../shared/protocol.js';
import { getStadium } from '../shared/stadiums.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
type Point = { x: number; z: number };
const door = getStadium('emirates').layout.cityDistrict!.pubDoor.door;

// Guests walk from the tunnel to the city's pub door, so these take several seconds each.
describe('going to the pub and back with the party', { timeout: 60_000 }, () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  const sockets: Client[] = [];

  beforeEach(async () => {
    lounge = createLounge({});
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
    const state = { players: [] as Player[], notices: [] as string[], travelled: [] as [string, TravelTarget][], room: undefined as WatchRoom | undefined,
      joins: [] as { self: Player; key: string; watch: WatchRoom }[] };
    socket.on('players', players => { state.players = players; });
    socket.on('notice', notice => state.notices.push(notice));
    socket.on('travelled', (traveller, to) => state.travelled.push([traveller.nickname, to]));
    socket.on('roomUpdated', room => { state.room = room; });
    socket.on('joined', (self, key, watch) => { state.joins.push({ self, key, watch }); state.room = watch; });
    const joined = new Promise<{ self: Player; key: string; watch: WatchRoom }>(resolve =>
      socket.once('joined', (self, key, watch) => resolve({ self, key, watch })));
    socket.connect();
    socket.emit('join', { nickname, ...extra });
    const result = await joined;
    return { socket, state, ...result, at: { x: result.self.x, z: result.self.z } };
  }
  type Guest = Awaited<ReturnType<typeof enter>>;
  const me = (guest: Guest) => guest.state.players.find(player => player.participantId === guest.self.participantId);

  // Sprint in short legal steps, as a client would, until the server has the guest there.
  async function walk(guest: Guest, points: Point[]) {
    for (const point of points) {
      const steps = Math.ceil(Math.hypot(point.x - guest.at.x, point.z - guest.at.z) / 0.6);
      for (let step = 1; step <= steps; step++) {
        const pose: Pose = step === steps ? { ...point, yaw: 0 }
          : { x: guest.at.x + (point.x - guest.at.x) * step / steps, z: guest.at.z + (point.z - guest.at.z) * step / steps, yaw: 0 };
        guest.socket.emit('move', { ...pose, sprinting: true });
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      guest.at = point;
    }
    await vi.waitFor(() => expect(me(guest)).toMatchObject(guest.at));
  }
  async function travel(guest: Guest, to: TravelTarget) {
    const before = guest.state.joins.length;
    guest.socket.emit('travel', to);
    await vi.waitFor(() => expect(guest.state.joins.length).toBe(before + 1));
    const arrived = guest.state.joins.at(-1)!;
    guest.at = { x: arrived.self.x, z: arrived.self.z };
    return arrived;
  }
  const toSquare = [{ x: 2.45, z: 30 }, { x: door.x - 0.6, z: door.z }];

  it('takes the party from the city pub door to a paired pub room and marches back, keeping everyone’s ID', async () => {
    const host = await enter('경기장팬', { stadiumId: 'emirates' });
    const friend = await enter('따라가기', { roomId: host.watch.id });
    const stadiumRoom = host.watch;
    // Only at the door, until someone from the party is inside.
    host.socket.emit('travel', 'pub');
    friend.socket.emit('travel', 'pub');
    await vi.waitFor(() => expect(host.state.notices).toContain('도시 광장의 The Corner Flag 문 앞에서 들어갈 수 있어요.'));
    await vi.waitFor(() => expect(friend.state.notices).toContain('도시 광장의 The Corner Flag 문 앞에서 들어갈 수 있어요.'));
    await walk(host, toSquare);
    const pub = await travel(host, 'pub');
    expect(pub.watch).toMatchObject({ stadiumId: 'corner-flag', matchId: stadiumRoom.matchId, startedAt: stadiumRoom.startedAt,
      stadiumRoomId: stadiumRoom.id, hostParticipantId: host.self.participantId });
    expect(pub.self).toMatchObject({ participantId: host.self.participantId, nickname: '경기장팬', color: host.self.color, seatId: null, carry: null });
    expect(pub.key).not.toBe(host.key);
    // The rest of the party is told and gets the pairing.
    await vi.waitFor(() => expect(friend.state.travelled).toEqual([['경기장팬', 'pub']]));
    expect(friend.state.room?.pubRoomId).toBe(pub.watch.id);
    await vi.waitFor(() => expect(friend.state.players.map(player => player.participantId)).toEqual([friend.self.participantId]));
    // The friend follows from the tunnel, straight into the same pub room.
    // A latecomer by the stadium invitation is offered to follow the party into the pub.
    const late = await enter('늦게온친구', { roomId: stadiumRoom.id });
    await vi.waitFor(() => expect(late.state.travelled).toEqual([['경기장팬', 'pub']]));
    late.socket.disconnect();
    const followed = await travel(friend, 'pub');
    expect(followed.watch.id).toBe(pub.watch.id);
    expect(followed.self.participantId).toBe(friend.self.participantId);
    await vi.waitFor(() => expect(host.state.players.map(player => player.participantId).sort())
      .toEqual([host.self.participantId, friend.self.participantId].sort()));
    // In the pub: march back only from the street, unless the party is already there.
    host.socket.emit('travel', 'stadium');
    await vi.waitFor(() => expect(host.state.notices).toContain('펍 밖 거리로 나가서 경기장으로 행진할 수 있어요.'));
    await walk(host, [{ x: 0, z: -1 }, { x: 0, z: 1.6 }]);
    const back = await travel(host, 'stadium');
    expect(back.watch.id).toBe(stadiumRoom.id);
    expect(back.self.participantId).toBe(host.self.participantId);
    expect(Math.hypot(back.self.x - door.x, back.self.z - door.z)).toBeLessThan(2.5);
    expect(back.self.yaw).toBeCloseTo(door.yaw, 9);
    await vi.waitFor(() => expect(friend.state.travelled.at(-1)).toEqual(['경기장팬', 'stadium']));
    const home = await travel(friend, 'stadium');
    expect(home.watch.id).toBe(stadiumRoom.id);
    expect(home.self.participantId).toBe(friend.self.participantId);
    await vi.waitFor(() => expect(host.state.players).toHaveLength(2));
  });

  it('marches a pub party from the lobby to a new room at the match’s stadium, leaving pub items behind', async () => {
    const host = await enter('펍에서출발', { stadiumId: 'corner-flag', matchId: 'anfield-demo' });
    await walk(host, [{ x: 0, z: -5.3 }]);
    host.socket.emit('barOrder', 'lemonade');
    await vi.waitFor(() => expect(me(host)?.carry).toBe('lemonade'));
    await walk(host, [{ x: 0, z: -1 }, { x: 0, z: 1.6 }]);
    const stadium = await travel(host, 'stadium');
    expect(stadium.watch).toMatchObject({ stadiumId: 'anfield', matchId: 'anfield-demo', startedAt: host.watch.startedAt,
      pubRoomId: host.watch.id, hostParticipantId: host.self.participantId, visibility: 'private' });
    expect(stadium.self.participantId).toBe(host.self.participantId);
    expect(stadium.self.carry).toBeUndefined();
    // The new stadium room is a normal room: a friend's invitation opens it.
    expect(await (await fetch(address + '/api/rooms/' + stadium.watch.id)).json()).toMatchObject({ stadiumId: 'anfield', pubRoomId: host.watch.id });
  });

  it('ignores travel where there is no pub door or pub street', async () => {
    const fan = await enter('치킨집', { stadiumId: 'chicken-shop' });
    fan.socket.emit('travel', 'pub');
    fan.socket.emit('travel', 'stadium');
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(fan.state.joins).toHaveLength(1);
    expect(fan.state.notices).toEqual([]);
  });
});
