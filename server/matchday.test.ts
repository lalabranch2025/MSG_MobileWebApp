import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientToServerEvents, JoinRequest, Player, Pose, PublicRoomSummary, ServerToClientEvents, WatchRoom } from '../shared/protocol.js';
import { PUBLIC_ROOM_CAPACITY } from '../shared/matchday.js';
import { plazaStallNear } from '../shared/plazaStalls.js';
import { nearestAvailableSeat } from '../shared/seats.js';
import { getStadiumAtmosphere, PLAZA_STAFF_REACH } from '../shared/stadiumAtmosphere.js';
import { getStadium } from '../shared/stadiums.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
type JoinResult = { kind: 'joined'; self: Player; key: string; watch: WatchRoom } | { kind: 'rejected'; reason: string };

describe('matchday rooms and shared props', () => {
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

  function attempt(nickname: string, extra: Partial<JoinRequest> = {}) {
    const socket: Client = connect(address, { autoConnect: false, forceNew: true, reconnection: false,
      transports: ['websocket'], extraHeaders: { Origin: address } });
    sockets.push(socket);
    const state = { players: [] as Player[], notices: [] as string[], updates: [] as WatchRoom[] };
    socket.on('players', players => { state.players = players; });
    socket.on('notice', notice => state.notices.push(notice));
    socket.on('roomUpdated', room => state.updates.push(room));
    const result = new Promise<JoinResult>(resolve => {
      socket.once('joined', (self, key, watch) => resolve({ kind: 'joined', self, key, watch }));
      socket.once('notice', reason => resolve({ kind: 'rejected', reason }));
      socket.once('roomExpired', () => resolve({ kind: 'rejected', reason: 'expired' }));
      socket.once('connect_error', error => resolve({ kind: 'rejected', reason: error.message }));
    });
    socket.connect();
    socket.emit('join', { nickname, ...extra });
    return { socket, state, result };
  }
  async function enter(nickname: string, extra: Partial<JoinRequest> = {}) {
    const pending = attempt(nickname, extra);
    const joined = await pending.result;
    if (joined.kind !== 'joined') throw new Error(joined.reason);
    return { ...pending, ...joined };
  }
  async function publicRooms(stadiumId?: string): Promise<PublicRoomSummary[]> {
    const response = await fetch(address + '/api/public-rooms' + (stadiumId ? '?stadiumId=' + stadiumId : ''));
    expect(response.headers.get('cache-control')).toBe('no-store');
    return response.json();
  }

  it('lists only occupied public city rooms with actual counts and keeps private invitations usable', async () => {
    const publicHost = await enter('공개팬', { stadiumId: 'anfield', visibility: 'public', mood: 'quiet', access: 'match-ticket' });
    const privateHost = await enter('친구방', { stadiumId: 'anfield' });
    const unitedHost = await enter('맨유팬', { stadiumId: 'old-trafford', visibility: 'public', mood: 'cheer' });
    const guest = await enter('합류', { roomId: publicHost.watch.id });
    const all = await publicRooms();
    expect(all.map(room => room.id).sort()).toEqual([publicHost.watch.id, unitedHost.watch.id].sort());
    expect(await publicRooms('anfield')).toEqual([{ ...publicHost.watch, participantCount: 2, capacity: 6 }]);
    expect(publicHost.self.access).toBe('match-ticket');
    expect(privateHost.watch.visibility).toBe('private');
    expect(await (await fetch(address + '/api/rooms/' + privateHost.watch.id)).json()).toEqual(privateHost.watch);
    const head = await fetch(address + '/api/public-rooms?stadiumId=anfield', { method: 'HEAD' });
    expect(head.status).toBe(200); expect(await head.text()).toBe('');
    expect((await fetch(address + '/api/public-rooms?stadiumId=tottenham')).status).toBe(200);
    expect((await fetch(address + '/api/public-rooms?stadiumId=north-end')).status).toBe(400);
    guest.socket.disconnect(); publicHost.socket.disconnect();
    await vi.waitFor(async () => expect(await publicRooms('anfield')).toEqual([]));
  });

  it('arbitrates concurrent admissions at six and allows a live session replacement without an extra seat', async () => {
    const host = await enter('개설', { stadiumId: 'anfield', visibility: 'public', mood: 'chat' });
    for (let index = 0; index < PUBLIC_ROOM_CAPACITY - 2; index++) await enter('팬' + index, { roomId: host.watch.id });
    const requests = [attempt('마지막1', { roomId: host.watch.id }), attempt('마지막2', { roomId: host.watch.id })];
    const results = await Promise.all(requests.map(request => request.result));
    expect(results.filter(result => result.kind === 'joined')).toHaveLength(1);
    expect(results.filter(result => result.kind === 'rejected')).toHaveLength(1);
    await vi.waitFor(() => expect(host.state.players).toHaveLength(6));
    expect((await publicRooms('anfield'))[0]).toMatchObject({ participantCount: 6, capacity: 6 });
    const replacement = await enter('다시연결', { roomId: host.watch.id, resumeKey: host.key });
    expect(replacement.self.participantId).toBe(host.self.participantId);
    await vi.waitFor(() => expect(replacement.state.players).toHaveLength(6));
    expect(host.socket.connected).toBe(false);
  });

  it('restricts phase changes to the creating participant and broadcasts without resetting the video clock', async () => {
    const host = await enter('진행자', { stadiumId: 'anfield', visibility: 'public' });
    const guest = await enter('참가자', { roomId: host.watch.id });
    expect(host.watch).toMatchObject({ hostParticipantId: host.self.participantId, phase: 'pre' });
    guest.socket.emit('matchdayPhase', 'post');
    await vi.waitFor(() => expect(guest.state.notices.at(-1)).toContain('만든 팬'));
    expect(host.state.updates).toHaveLength(0);
    host.socket.emit('matchdayPhase', 'live');
    await vi.waitFor(() => expect(guest.state.updates.at(-1)).toMatchObject({ phase: 'live', startedAt: host.watch.startedAt }));
    host.socket.disconnect();
    const restored = await enter('진행자복귀', { roomId: host.watch.id, resumeKey: host.key });
    restored.socket.emit('matchdayPhase', 'halftime');
    await vi.waitFor(() => expect(guest.state.updates.at(-1)?.phase).toBe('halftime'));
    expect(restored.self.participantId).toBe(host.self.participantId);
  });

  it('validates club equipment and preserves props and mock access when reconnecting', async () => {
    const host = await enter('리버풀팬', { stadiumId: 'anfield', access: 'match-ticket' });
    host.socket.emit('equip', 'flag-checks');
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('소품'));
    host.socket.emit('equip', 'scarf');
    host.socket.emit('snackTake', 'popcorn');
    await vi.waitFor(() => expect(host.state.players[0]).toMatchObject({ equipment: 'scarf', snack: 'popcorn', access: 'match-ticket' }));
    host.socket.disconnect();
    const restored = await enter('복귀', { roomId: host.watch.id, resumeKey: host.key, access: 'sports-pass' });
    expect(restored.self).toMatchObject({ participantId: host.self.participantId, equipment: 'scarf', snack: 'popcorn', access: 'match-ticket' });
    const united = await enter('맨유팬', { stadiumId: 'old-trafford' });
    united.socket.emit('equip', 'flag-diagonal');
    await vi.waitFor(() => expect(united.state.players[0]?.equipment).toBe('flag-diagonal'));
    const arsenal = await enter('아스널팬', { stadiumId: 'emirates' });
    arsenal.socket.emit('equip', 'flag-checks');
    await vi.waitFor(() => expect(arsenal.state.notices.at(-1)).toContain('소품'));
    arsenal.socket.emit('equip', 'flag-stripes');
    await vi.waitFor(() => expect(arsenal.state.players[0]?.equipment).toBe('flag-stripes'));
    const spurs = await enter('토트넘팬', { stadiumId: 'tottenham' });
    spurs.socket.emit('equip', 'flag-diagonal');
    await vi.waitFor(() => expect(spurs.state.notices.at(-1)).toContain('소품'));
    spurs.socket.emit('equip', 'scarf');
    await vi.waitFor(() => expect(spurs.state.players[0]?.equipment).toBe('scarf'));
    restored.socket.emit('equip', null);
    await vi.waitFor(() => expect(restored.state.players[0]?.equipment).toBeNull());
    // The cheering tools are offered at every matchday stadium, and survive a reconnect like club props.
    spurs.socket.emit('equip', 'taegeukgi');
    await vi.waitFor(() => expect(spurs.state.players[0]?.equipment).toBe('taegeukgi'));
    united.socket.emit('equip', 'chicken-lightstick');
    await vi.waitFor(() => expect(united.state.players[0]?.equipment).toBe('chicken-lightstick'));
    host.socket.disconnect();
    const back = await enter('응원봉복귀', { roomId: host.watch.id, resumeKey: host.key });
    back.socket.emit('equip', 'ball-horn');
    await vi.waitFor(() => expect(back.state.players.find(player => player.participantId === host.self.participantId)?.equipment).toBe('ball-horn'));
    const resumed = await enter('나팔복귀', { roomId: host.watch.id, resumeKey: host.key });
    expect(resumed.self.equipment).toBe('ball-horn');
  });

  it('starts guests on the home side and lets them support either match team or none', async () => {
    const host = await enter('홈팬', { stadiumId: 'anfield' });
    expect(host.self.team).toBe('liverpool');
    const friend = await enter('원정팬', { roomId: host.watch.id });
    expect(friend.self.team).toBe('liverpool');
    const teamOf = (state: { players: Player[] }) => state.players.find(player => player.id === friend.self.id)?.team;
    friend.socket.emit('team', 'tottenham');
    await vi.waitFor(() => expect(teamOf(host.state)).toBe('tottenham'));
    friend.socket.emit('team', 'arsenal');
    await vi.waitFor(() => expect(friend.state.notices.at(-1)).toContain('응원 팀'));
    expect(teamOf(friend.state)).toBe('tottenham');
    friend.socket.emit('team', null);
    await vi.waitFor(() => expect(teamOf(host.state)).toBeNull());
    friend.socket.disconnect();
    const restored = await enter('복귀', { roomId: host.watch.id, resumeKey: friend.key });
    expect(restored.self.team).toBeNull();
    // Every stadium offers its own match's sides, including the non-matchday ground.
    expect((await enter('토트넘팬', { stadiumId: 'tottenham' })).self.team).toBe('tottenham');
    expect((await enter('아스널팬', { stadiumId: 'emirates' })).self.team).toBe('arsenal');
  });

  it('dresses new guests in the team and prop chosen in the entry locker', async () => {
    const host = await enter('원정곰', { stadiumId: 'anfield', team: 'tottenham', equipment: 'scarf' });
    expect(host.self).toMatchObject({ team: 'tottenham', equipment: 'scarf' });
    const neutral = await enter('중립곰', { roomId: host.watch.id, team: null });
    expect(neutral.self).toMatchObject({ team: null, equipment: null });
    await vi.waitFor(() => expect(neutral.state.players.find(player => player.id === host.self.id))
      .toMatchObject({ team: 'tottenham', equipment: 'scarf' }));
    // A club outside this match or a prop this stadium does not offer falls back quietly.
    const stray = await enter('딴팀곰', { roomId: host.watch.id, team: 'arsenal', equipment: 'flag-checks' });
    expect(stray.self).toMatchObject({ team: 'liverpool', equipment: null });
    expect(stray.state.notices).toEqual([]);
    // A reconnect keeps the room's saved look rather than the entry choice.
    host.socket.disconnect();
    const restored = await enter('복귀곰', { roomId: host.watch.id, resumeKey: host.key, team: null, equipment: null });
    expect(restored.self).toMatchObject({ participantId: host.self.participantId, team: 'tottenham', equipment: 'scarf' });
    // A venue has no props but still takes the team.
    const pub = await enter('펍곰', { stadiumId: 'corner-flag', team: null, equipment: 'scarf' });
    expect(pub.self.team).toBeNull();
    expect(pub.self.equipment).toBeUndefined();
  });

  it('wears the chosen fur colour and hat from entry and lets the bear change them in the room', async () => {
    const cocoa = await enter('코코아곰', { stadiumId: 'anfield', look: { fur: 'cocoa', hat: 'beanie' } });
    expect(cocoa.self.look).toEqual({ fur: 'cocoa', hat: 'beanie' });
    const plain = await enter('기본곰', { roomId: cocoa.watch.id });
    expect(plain.self.look).toEqual({ fur: 'honey', hat: 'none' });
    const odd = await enter('이상한곰', { roomId: cocoa.watch.id, look: { fur: 'pink', hat: 'crown' } as never });
    expect(odd.self.look).toEqual({ fur: 'honey', hat: 'none' });
    const lookOfCocoa = (state: { players: Player[] }) => state.players.find(player => player.id === cocoa.self.id)?.look;
    cocoa.socket.emit('look', { fur: 'cream', hat: 'bucket' });
    await vi.waitFor(() => expect(lookOfCocoa(plain.state)).toEqual({ fur: 'cream', hat: 'bucket' }));
    cocoa.socket.emit('look', { fur: 'pink', hat: 'cap' } as never);
    await vi.waitFor(() => expect(cocoa.state.notices.at(-1)).toContain('털색'));
    cocoa.socket.emit('look', {});
    await vi.waitFor(() => expect(cocoa.state.notices.filter(text => text.includes('모자')).length).toBe(2));
    expect(lookOfCocoa(plain.state)).toEqual({ fur: 'cream', hat: 'bucket' });
    // One part alone changes only that part (older clients send the fur only).
    cocoa.socket.emit('look', { fur: 'grey' });
    await vi.waitFor(() => expect(lookOfCocoa(plain.state)).toEqual({ fur: 'grey', hat: 'bucket' }));
    // Four changes per two seconds: wait out the window before the next one.
    await new Promise(resolve => setTimeout(resolve, 2100));
    cocoa.socket.emit('look', { hat: 'cap' });
    await vi.waitFor(() => expect(lookOfCocoa(plain.state)).toEqual({ fur: 'grey', hat: 'cap' }));
    cocoa.socket.disconnect();
    const restored = await enter('복귀곰', { roomId: cocoa.watch.id, resumeKey: cocoa.key, look: { fur: 'honey', hat: 'none' } });
    expect(restored.self.look).toEqual({ fur: 'grey', hat: 'cap' });
    // Venues dress the bear too.
    expect((await enter('펍곰', { stadiumId: 'corner-flag', look: { fur: 'chocolate', hat: 'cap' } })).self.look)
      .toEqual({ fur: 'chocolate', hat: 'cap' });
  });

  it('lets a fan carry the food truck\'s chicken box and hand it on like any snack, and rejects unknown snacks', async () => {
    const host = await enter('치킨팬', { stadiumId: 'anfield' });
    const friend = await enter('받는팬', { roomId: host.watch.id });
    host.socket.emit('snackTake', 'beer' as never);
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('가상 간식 메뉴'));
    host.socket.emit('snackTake', 'chicken');
    await vi.waitFor(() => expect(friend.state.players.find(player => player.id === host.self.id)?.snack).toBe('chicken'));
    host.socket.emit('snackGive', friend.self.participantId);
    await vi.waitFor(() => {
      expect(host.state.players.find(player => player.id === friend.self.id)?.snack).toBe('chicken');
      expect(host.state.players.find(player => player.id === host.self.id)?.snack).toBeNull();
    });
  });

  it('transfers a snack only to a nearby empty-handed participant in the same room', async () => {
    const host = await enter('주는팬', { stadiumId: 'anfield' });
    const friend = await enter('받는팬', { roomId: host.watch.id });
    const separate = await enter('다른방', { stadiumId: 'anfield' });
    const distant = await enter('관중석팬', { roomId: host.watch.id, direct: true });
    host.socket.emit('snackTake', 'drink');
    await vi.waitFor(() => expect(host.state.players.find(player => player.id === host.self.id)?.snack).toBe('drink'));
    host.socket.emit('snackGive', separate.self.participantId);
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('같은 모임'));
    host.socket.emit('snackGive', distant.self.participantId);
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('가까이'));
    friend.socket.emit('snackTake', 'popcorn');
    await vi.waitFor(() => expect(host.state.players.find(player => player.id === friend.self.id)?.snack).toBe('popcorn'));
    host.socket.emit('snackGive', friend.self.participantId);
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('이미'));
    // Rejections leave the giver's original drink available for another nearby friend.
    const empty = await enter('빈손친구', { roomId: host.watch.id });
    host.socket.emit('snackGive', empty.self.participantId);
    await vi.waitFor(() => {
      expect(empty.state.players.find(player => player.id === host.self.id)?.snack).toBeNull();
      expect(empty.state.players.find(player => player.id === empty.self.id)?.snack).toBe('drink');
    });
    host.socket.emit('snackGive', friend.self.participantId);
    await new Promise<number>(resolve => host.socket.emit('clock', resolve));
    expect(host.state.players.find(player => player.id === host.self.id)?.snack).toBeNull();
    expect(separate.state.players[0]?.snack).toBeNull();
    expect(distant.state.players.find(player => player.id === distant.self.id)?.snack).toBeNull();
  });

  it('takes a fan straight to a hub place, then lets them walk on from there', async () => {
    const host = await enter('바로가기팬', { stadiumId: 'anfield' });
    const friend = await enter('동행', { roomId: host.watch.id });
    const arrived = new Promise<Pose>(resolve => host.socket.once('corrected', resolve));
    host.socket.emit('teleport', 'truck');
    const truck = await arrived;
    expect(plazaStallNear(truck.x, truck.z)?.id).toBe('truck');
    await vi.waitFor(() => expect(friend.state.players.find(p => p.id === host.self.id)).toMatchObject({ x: truck.x, z: truck.z }));
    // The usual speed check carries on from the new spot: a short step is accepted, not pulled back.
    const corrections: Pose[] = [];
    host.socket.on('corrected', pose => corrections.push(pose));
    host.socket.emit('move', { x: truck.x + 0.3, z: truck.z, yaw: truck.yaw });
    await vi.waitFor(() => expect(friend.state.players.find(p => p.id === host.self.id)?.x).toBeCloseTo(truck.x + 0.3));
    expect(corrections).toEqual([]);
    // A friend going to the same counter lands beside the first fan, not inside them.
    const beside = new Promise<Pose>(resolve => friend.socket.once('corrected', resolve));
    friend.socket.emit('teleport', 'truck');
    const second = await beside;
    expect(plazaStallNear(second.x, second.z)?.id).toBe('truck');
    expect(Math.hypot(second.x - truck.x - 0.3, second.z - truck.z)).toBeGreaterThanOrEqual(0.7);
  });

  it('only goes to card places, a few times at once, and stands a seated fan up on the way', async () => {
    const host = await enter('검사팬', { stadiumId: 'anfield', direct: true });
    const before = { x: host.self.x, z: host.self.z };
    for (const place of ['pitch', 'guide', { x: 0, z: 0 }]) {
      host.socket.emit('teleport', place as never);
      await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('다시 골라'));
      host.state.notices.length = 0;
    }
    await new Promise<number>(resolve => host.socket.emit('clock', resolve));
    expect(host.state.players[0]).toMatchObject(before);

    const { layout } = getStadium('anfield');
    const seat = nearestAvailableSeat(host.self.x, host.self.z, new Set(), layout.seats)!;
    const sat = new Promise<Pose>(resolve => host.socket.once('corrected', resolve));
    host.socket.emit('sit', seat.id);
    await sat;
    await vi.waitFor(() => expect(host.state.players[0]?.seatId).toBe(seat.id));
    await new Promise(resolve => setTimeout(resolve, 3100));
    const arrived = new Promise<Pose>(resolve => host.socket.once('corrected', resolve));
    host.socket.emit('teleport', 'food');
    const cafe = await arrived;
    const staff = getStadiumAtmosphere('anfield')!.staff.find(item => item.role === 'food')!;
    expect(Math.hypot(cafe.x - staff.x, cafe.z - staff.z)).toBeLessThanOrEqual(PLAZA_STAFF_REACH);
    await vi.waitFor(() => expect(host.state.players[0]).toMatchObject({ seatId: null, x: cafe.x, z: cafe.z }));
    // A second jump right away is fine; a third in the same moment waits.
    host.socket.emit('teleport', 'memory');
    host.socket.emit('teleport', 'shop');
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('잠시 후'));

    // Rooms without a square (the old North End, the pub) ignore the request.
    const legacy = await enter('기존팬', { stadiumId: 'north-end' });
    const corrections: Pose[] = [];
    legacy.socket.on('corrected', pose => corrections.push(pose));
    legacy.socket.emit('teleport', 'truck');
    await new Promise<number>(resolve => legacy.socket.emit('clock', resolve));
    expect(corrections).toEqual([]);
    expect(legacy.state.players[0]).toMatchObject({ x: legacy.self.x, z: legacy.self.z });
  }, 15000);

  it('keeps a scarf request at the tunnel from triggering the gallery gesture', async () => {
    const host = await enter('입구팬', { stadiumId: 'anfield', equipment: 'scarf' });
    const friend = await enter('동행', { roomId: host.watch.id });
    host.socket.emit('raiseScarf');
    await vi.waitFor(() => expect(host.state.notices.at(-1)).toContain('가까이'));
    await vi.waitFor(() => expect(friend.state.players).toHaveLength(2));
    const actor = friend.state.players.find(p => p.id === host.self.id);
    expect(actor?.equipment).toBe('scarf');
    expect(actor?.scarfRaisedAt).toBeUndefined();
  });

  it('lets both fans join one short ritual without restarting it and leaves legacy rooms unchanged', async () => {
    const host = await enter('홈팬', { stadiumId: 'old-trafford' });
    const friend = await enter('동행', { roomId: host.watch.id });
    friend.socket.emit('ritual');
    await vi.waitFor(() => expect(host.state.updates.at(-1)?.ritualAt).toBeTypeOf('number'));
    const first = host.state.updates.at(-1)!.ritualAt;
    host.socket.emit('ritual');
    await vi.waitFor(() => {
      for (const view of [host.state, friend.state]) {
        expect(view.players.filter(player => player.emote === 'cheer').map(player => player.participantId).sort())
          .toEqual([host.self.participantId, friend.self.participantId].sort());
      }
    });
    expect(host.state.updates).toHaveLength(1);
    expect(friend.state.updates).toHaveLength(1);
    const metadata = await (await fetch(address + '/api/rooms/' + host.watch.id)).json();
    expect(metadata.ritualAt).toBe(first);
    elapsed += 7000;
    host.socket.emit('ritual');
    await vi.waitFor(() => expect(friend.state.updates.at(-1)!.ritualAt!).toBeGreaterThan(first!));
    const legacy = await enter('기존팬', { stadiumId: 'north-end' });
    legacy.socket.emit('equip', 'scarf'); legacy.socket.emit('snackTake', 'drink'); legacy.socket.emit('ritual');
    await new Promise<number>(resolve => legacy.socket.emit('clock', resolve));
    expect(legacy.watch.phase).toBeUndefined();
    expect(legacy.state.players[0]?.equipment).toBeUndefined();
    expect(legacy.state.updates).toEqual([]);
    const denied = await attempt('잘못된공개', { stadiumId: 'north-end', visibility: 'public' }).result;
    expect(denied.kind).toBe('rejected');
  });
});
