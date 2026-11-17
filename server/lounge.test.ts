import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_MAX, NICKNAME_MAX } from '../shared/protocol.js';
import type { ChatMessage, ClientToServerEvents, Emote, JoinRequest, Player, Pose, ServerToClientEvents, WatchRoom } from '../shared/protocol.js';
import type { VoicePeer, VoiceSignal } from '../shared/voice.js';
import { isWalkable } from '../shared/movement.js';
import { inCheerZone } from '../shared/northEnd.js';
import { isSeatReachable, nearestAvailableSeat, SEAT_BY_ID } from '../shared/seats.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('real lounge sockets', () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  const sockets: Client[] = [];
  let elapsed: number;

  beforeEach(async () => {
    elapsed = 0;
    lounge = createLounge({ clientOrigins: ['https://club.example'], now: () => Date.now() + elapsed });
    await new Promise<void>((resolve) => lounge.http.listen(0, '127.0.0.1', resolve));
    address = 'http://127.0.0.1:' + (lounge.http.address() as AddressInfo).port;
  });

  afterEach(async () => {
    for (const socket of sockets.splice(0)) socket.disconnect();
    await lounge.close();
  });

  function makeClient(origin = address): Client {
    const socket: Client = connect(address, {
      autoConnect: false, forceNew: true, reconnection: false, transports: ['websocket'],
      extraHeaders: { Origin: origin },
    });
    sockets.push(socket);
    return socket;
  }

  async function enter(nickname: string, roomId?: string, extra: Partial<JoinRequest> = {}) {
    const socket = makeClient();
    const room = { players: [] as Player[], messages: [] as ChatMessage[], notices: [] as string[] };
    socket.on('players', players => { room.players = players; });
    socket.on('message', message => room.messages.push(message));
    socket.on('notice', text => room.notices.push(text));
    const joined = new Promise<{ self: Player; key: string; watch: WatchRoom }>(resolve =>
      socket.once('joined', (self, key, watch) => resolve({ self, key, watch })));
    socket.connect();
    socket.emit('join', { nickname, roomId, ...extra });
    return { socket, room, ...await joined };
  }

  function observeVoice(socket: Client) {
    const peers: VoicePeer[] = [];
    const closed: string[] = [];
    const signals: VoiceSignal[] = [];
    socket.on('voicePeer', peer => peers.push(peer));
    socket.on('voicePeerLeft', id => closed.push(id));
    socket.on('voiceSignal', (_id, signal) => signals.push(signal));
    return { peers, closed, signals };
  }

  function setVoice(socket: Client, enabled: boolean) {
    return new Promise<boolean>(resolve => socket.emit('voiceSet', enabled, resolve));
  }

  it('pairs only nearby opted-in room members and relays validated signals to the paired socket', async () => {
    const host = await enter('터널호스트');
    const friend = await enter('터널친구', host.watch.id);
    const distant = await enter('응원석', host.watch.id, { direct: true });
    const outsider = await enter('다른방');
    const observer = makeClient();
    await new Promise<void>(resolve => observer.once('connect', resolve).connect());
    const hostLog = observeVoice(host.socket);
    const friendLog = observeVoice(friend.socket);
    const farLog = observeVoice(distant.socket);
    const outsideLog = observeVoice(outsider.socket);
    expect(await setVoice(observer, true)).toBe(false);
    for (const socket of [host.socket, distant.socket, outsider.socket]) expect(await setVoice(socket, true)).toBe(true);
    expect(hostLog.peers).toHaveLength(0);
    expect(await setVoice(friend.socket, true)).toBe(true);
    await vi.waitFor(() => {
      expect(friendLog.peers).toHaveLength(1);
      expect(hostLog.peers).toHaveLength(1);
    });
    const id = friendLog.peers[0].pairId;
    expect(hostLog.peers).toMatchObject([{ pairId: id, playerId: friend.self.id, initiator: false }]);
    expect(friendLog.peers).toMatchObject([{ pairId: id, playerId: host.self.id, initiator: true }]);
    const offer = { type: 'offer', sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n' } as const;
    const answer = { ...offer, type: 'answer' } as const;
    const ice = { type: 'candidate', candidate: { candidate: 'candidate:1 1 UDP 1 127.0.0.1 12345 typ host', sdpMid: '0' } } as const;
    for (const unpaired of [distant.socket, outsider.socket]) {
      unpaired.emit('voiceSignal', id, ice);
      await new Promise(resolve => unpaired.emit('clock', resolve));
    }
    friend.socket.emit('voiceSignal', id, { type: 'offer', sdp: offer.sdp + 'm=video 9 UDP/TLS/RTP/SAVPF 96\r\n' });
    friend.socket.emit('voiceSignal', id, { type: 'candidate', candidate: { candidate: 'not an ICE candidate' } });
    friend.socket.emit('voiceSignal', id, answer);
    host.socket.emit('voiceSignal', id, offer);
    friend.socket.emit('voiceSignal', id, offer);
    host.socket.emit('voiceSignal', id, answer);
    host.socket.emit('voiceSignal', id, ice);
    await vi.waitFor(() => {
      expect(hostLog.signals).toEqual([offer]);
      expect(friendLog.signals).toEqual([answer, ice]);
    });
    expect(farLog).toEqual({ peers: [], closed: [], signals: [] });
    expect(outsideLog).toEqual({ peers: [], closed: [], signals: [] });
  });

  it('tears down voice at the four-unit boundary and requires new consent after reconnect', async () => {
    const host = await enter('가까운팬');
    const friend = await enter('걸어가는팬', host.watch.id);
    const hostLog = observeVoice(host.socket);
    const friendLog = observeVoice(friend.socket);
    await setVoice(host.socket, true);
    await setVoice(friend.socket, true);
    await vi.waitFor(() => expect(friendLog.peers).toHaveLength(1));
    const first = friendLog.peers[0].pairId;
    // A bad move is corrected without modifying either peer, then both walk within their travel credit.
    const rejected = new Promise<Pose>(resolve => friend.socket.once('corrected', resolve));
    friend.socket.emit('move', { ...friend.self, x: 20 });
    await rejected;
    expect(friendLog.closed).toEqual([]);
    const leftX = 0.45;
    host.socket.emit('move', { ...host.self, x: leftX });
    friend.socket.emit('move', { ...friend.self, x: leftX + 4 });
    await vi.waitFor(() => {
      expect(friendLog.closed).toEqual([first]);
      expect(hostLog.closed).toEqual([first]);
    });
    friend.socket.emit('move', { ...friend.self, x: leftX + 3.9 });
    await vi.waitFor(() => expect(friendLog.peers).toHaveLength(2));
    const second = friendLog.peers[1].pairId;
    expect(second).not.toBe(first);
    const ice = { type: 'candidate', candidate: { candidate: '', sdpMid: '0' } } as const;
    friend.socket.emit('voiceSignal', first, ice);
    friend.socket.emit('voiceSignal', second, ice);
    await vi.waitFor(() => expect(hostLog.signals).toEqual([ice]));
    friend.socket.disconnect();
    await vi.waitFor(() => expect(hostLog.closed).toEqual([first, second]));
    const returned = await enter('다시', host.watch.id, { resumeKey: friend.key });
    expect(hostLog.peers).toHaveLength(2);
    await setVoice(returned.socket, true);
    await vi.waitFor(() => expect(hostLog.peers).toHaveLength(3));
    await setVoice(returned.socket, false);
    await vi.waitFor(() => expect(hostLog.closed).toHaveLength(3));
    await setVoice(returned.socket, true);
    await vi.waitFor(() => expect(hostLog.peers).toHaveLength(4));
    returned.socket.emit('leave');
    await vi.waitFor(() => expect(hostLog.closed).toHaveLength(4));
  });

  it('recomputes voice peers when sitting or standing moves a player across the radius', async () => {
    const host = await enter('직행', undefined, { direct: true });
    const friend = await enter('근처', host.watch.id, { direct: true });
    const log = observeVoice(friend.socket);
    await setVoice(host.socket, true);
    await setVoice(friend.socket, true);
    await vi.waitFor(() => expect(log.peers).toHaveLength(1));
    host.socket.emit('sit', 'terrace-0-1-0');
    await vi.waitFor(() => expect(log.closed).toEqual([log.peers[0].pairId]));
    host.socket.emit('stand');
    await vi.waitFor(() => expect(log.peers).toHaveLength(2));
  });

  it('keeps a public identity on resume and distinguishes guests with the same nickname', async () => {
    const host = await enter('팬');
    const friend = await enter('팬', host.watch.id);
    const id = friend.self.participantId;
    expect(id).toBeTruthy();
    expect(id).not.toBe(friend.key);
    expect(id).not.toBe(host.self.participantId);
    friend.socket.disconnect();
    const returned = await enter('팬', host.watch.id, { resumeKey: friend.key });
    expect(returned.self.id).not.toBe(friend.self.id);
    expect(returned.self.participantId).toBe(id);
    await vi.waitFor(() => expect(host.room.players.map(p => p.participantId).sort()).toEqual(
      [id, host.self.participantId].sort()));
  });

  it('serves health and sends no private roster to a spectator', async () => {
    const health = await fetch(address + '/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });
    const alice = await enter('초록');
    const observer = makeClient('https://club.example');
    const rosters: Player[][] = [];
    observer.on('players', players => rosters.push(players));
    await new Promise<void>(resolve => observer.once('connect', resolve).connect());
    const bob = await enter('동행', alice.watch.id);
    await vi.waitFor(() => expect(bob.room.players).toHaveLength(2));
    expect(rosters).toEqual([]);
  });

  it('syncs joins, movement, a text message, an emote, leave and disconnect', async () => {
    const alice = await enter('  초록  ');
    const bob = await enter('주황', alice.watch.id);
    expect(alice.self.nickname).toBe('초록');
    await vi.waitFor(() => {
      expect(alice.room.players).toHaveLength(2);
      expect(bob.room.players).toHaveLength(2);
    });
    const pose = { x: alice.self.x + 0.12, z: alice.self.z, yaw: 0.5 };
    alice.socket.emit('move', pose);
    await vi.waitFor(() => {
      const remote = bob.room.players.find(player => player.id === alice.self.id);
      expect(remote?.x).toBeCloseTo(pose.x);
      expect(remote?.yaw).toBeCloseTo(pose.yaw);
    });
    alice.socket.emit('chat', '좋은 경기! <b>응원</b>');
    alice.socket.emit('emote', 'cheer');
    await vi.waitFor(() => {
      expect(bob.room.messages).toContainEqual(expect.objectContaining({
        nickname: '초록', playerId: alice.self.id, text: '좋은 경기! <b>응원</b>',
      }));
      expect(bob.room.players.find(player => player.id === alice.self.id)?.emote).toBe('cheer');
    });
    bob.socket.emit('leave');
    await vi.waitFor(() => expect(alice.room.players.map(p => p.id)).toEqual([alice.self.id]));
    const rejoined = new Promise<Player>(resolve => bob.socket.once('joined', resolve));
    bob.socket.emit('join', { nickname: '다시온팬', roomId: alice.watch.id });
    await rejoined;
    await vi.waitFor(() => expect(alice.room.players).toHaveLength(2));
    alice.socket.disconnect();
    await vi.waitFor(() => expect(bob.room.players.map(p => p.nickname)).toEqual(['다시온팬']));
  });

  it.each([
    ['empty', ''], ['long', 'x'.repeat(NICKNAME_MAX + 1)], ['markup', '<fan>'], ['control character', '팬\u0001'],
  ])('rejects a %s nickname and allows a retry on the same socket', async (_label, nickname) => {
    const socket = makeClient();
    socket.connect();
    const notice = new Promise<string>(resolve => socket.once('notice', resolve));
    socket.emit('join', { nickname });
    expect(await notice).toBeTruthy();
    const joined = new Promise<Player>(resolve => socket.once('joined', resolve));
    socket.emit('join', { nickname: '팬' });
    expect((await joined).nickname).toBe('팬');
  });

  it('keeps the server pose when a destination is impossible', async () => {
    const alice = await enter('수비');
    const bob = await enter('관중', alice.watch.id);
    const correction = new Promise<Pose>(resolve => alice.socket.once('corrected', resolve));
    alice.socket.emit('move', { x: alice.self.x + 40, z: alice.self.z, yaw: 0 });
    expect(await correction).toMatchObject({ x: alice.self.x, z: alice.self.z });
    await vi.waitFor(() => expect(bob.room.players.find(player => player.id === alice.self.id))
      .toMatchObject({ x: alice.self.x, z: alice.self.z }));
  });

  it('replaces a half-open connection without duplicating its avatar', async () => {
    const first = await enter('복귀팬');
    const peer = await enter('관중', first.watch.id);
    const next = await enter('복귀팬', first.watch.id, { resumeKey: first.key });
    await vi.waitFor(() => {
      expect(peer.room.players.map(p => p.id).sort()).toEqual([peer.self.id, next.self.id].sort());
      expect(first.socket.connected).toBe(false);
    });
  });

  it('enforces travel speed even when the destination is walkable', async () => {
    const alice = await enter('수비');
    const target = { x: alice.self.x + 3, z: alice.self.z, yaw: 0 };
    expect(isWalkable(target.x, target.z)).toBe(true);
    const correction = new Promise<Pose>(resolve => alice.socket.once('corrected', resolve));
    alice.socket.emit('move', target);
    expect(await correction).toMatchObject({ x: alice.self.x, z: alice.self.z });
  });

  it('drops unsupported emotes before broadcasting player state', async () => {
    const alice = await enter('팬');
    const bob = await enter('관중', alice.watch.id);
    // Simulate input arriving from a client without the project's TypeScript types.
    alice.socket.emit('emote', 'unsupported' as Emote);
    alice.socket.emit('move', { x: alice.self.x, z: alice.self.z, yaw: 1 });
    await vi.waitFor(() => {
      const remote = bob.room.players.find(player => player.id === alice.self.id);
      expect(remote).toMatchObject({ emote: null, yaw: 1 });
    });
  });

  it('enforces the chat size limit', async () => {
    const alice = await enter('팬');
    const bob = await enter('관중', alice.watch.id);
    alice.socket.emit('chat', 'x'.repeat(CHAT_MAX + 1));
    await vi.waitFor(() => expect(alice.room.notices).toHaveLength(1));
    alice.socket.emit('chat', '응원합니다');
    await vi.waitFor(() => expect(bob.room.messages.map(msg => msg.text)).toEqual(['응원합니다']));
  });

  it('limits a burst of chat messages', async () => {
    const alice = await enter('팬');
    const bob = await enter('관중', alice.watch.id);
    for (const message of ['하나', '둘', '셋', '넷']) alice.socket.emit('chat', message);
    await vi.waitFor(() => {
      expect(alice.room.notices.length).toBeGreaterThan(0);
      expect(bob.room.messages.map(msg => msg.text)).toEqual(['하나', '둘', '셋']);
    });
  });

  it('denies an unlisted browser origin at the WebSocket handshake', async () => {
    const socket = makeClient('https://elsewhere.example');
    const denied = new Promise<Error>(resolve => socket.once('connect_error', resolve));
    socket.connect();
    expect(await denied).toBeInstanceOf(Error);
    expect(socket.connected).toBe(false);
  });

  it('keeps concurrent rooms and direct-view seats isolated', async () => {
    const home = await enter('방장', undefined, { direct: true });
    const other = await enter('다른방');
    const friend = await enter('친구', home.watch.id, { direct: true });
    expect(other.watch.id).not.toBe(home.watch.id);
    expect(friend.watch).toEqual(home.watch);
    for (const p of [home.self, friend.self]) {
      expect(inCheerZone(p.x, p.z) && isWalkable(p.x, p.z)).toBe(true);
    }
    expect(home.self.x).not.toBe(friend.self.x);
    home.socket.emit('chat', '우리 방에만');
    home.socket.emit('emote', 'cheer');
    other.socket.emit('emote', 'heart');
    await vi.waitFor(() => {
      expect(friend.room.messages.map(m => m.text)).toEqual(['우리 방에만']);
      expect(friend.room.players.find(p => p.id === home.self.id)?.emote).toBe('cheer');
      expect(other.room.players).toHaveLength(1);
      expect(other.room.players[0].emote).toBe('heart');
    });
    expect(other.room.messages).toEqual([]);
    expect(friend.room.players.some(p => p.id === other.self.id)).toBe(false);
  });

  it('restores the original clock and last validated pose after a disconnect', async () => {
    const first = await enter('귀환', undefined, { direct: true });
    const target = { x: first.self.x + 0.3, z: first.self.z, yaw: 0.55 };
    first.socket.emit('move', target);
    await vi.waitFor(() => expect(first.room.players[0]).toMatchObject(target));
    first.socket.disconnect();
    elapsed += 20_000;
    const returning = await enter('귀환', first.watch.id, { resumeKey: first.key });
    expect(returning.watch).toEqual(first.watch);
    expect(returning.self).toMatchObject({ ...target, color: first.self.color });
    const now = await new Promise<number>(resolve => returning.socket.emit('clock', resolve));
    expect(now - returning.watch.startedAt).toBeGreaterThanOrEqual(20_000);
  });

  it('allows one occupant per chair in a room and allows the same chair in another room', async () => {
    const host = await enter('하나', undefined, { direct: true });
    const friend = await enter('둘', host.watch.id, { direct: true });
    const other = await enter('별도방', undefined, { direct: true });
    const seat = nearestAvailableSeat(host.self.x, host.self.z, new Set())!;
    expect(isSeatReachable(seat, friend.self.x, friend.self.z)).toBe(true);
    host.socket.emit('sit', seat.id);
    friend.socket.emit('sit', seat.id);
    other.socket.emit('sit', seat.id);
    await vi.waitFor(() => {
      expect(host.room.players.filter(p => p.seatId === seat.id)).toHaveLength(1);
      expect(friend.room.players.filter(p => p.seatId === seat.id)).toHaveLength(1);
      expect(other.room.players).toHaveLength(1);
      expect(other.room.players[0]).toMatchObject({ id: other.self.id, seatId: seat.id });
      expect([...host.room.notices, ...friend.room.notices]).toHaveLength(1);
    });
    const sitter = host.room.players.find(p => p.seatId === seat.id)!.id === host.self.id ? host : friend;
    const waiter = sitter === host ? friend : host;
    sitter.socket.emit('move', { x: sitter.self.x, z: sitter.self.z, yaw: 0 });
    sitter.socket.emit('emote', 'cheer');
    await vi.waitFor(() => expect(waiter.room.players.find(p => p.id === sitter.self.id))
      .toMatchObject({ x: seat.x, z: seat.z, yaw: seat.yaw, seatId: seat.id, emote: 'cheer' }));
    sitter.socket.emit('stand');
    await vi.waitFor(() => expect(waiter.room.players.find(p => p.id === sitter.self.id))
      .toMatchObject({ x: sitter.self.x, z: sitter.self.z, yaw: sitter.self.yaw, seatId: null }));
    waiter.socket.emit('sit', seat.id);
    await vi.waitFor(() => expect(sitter.room.players.find(p => p.id === waiter.self.id)?.seatId).toBe(seat.id));
  });

  it('releases seated players on disconnect and leaves their stand-up pose for a resumed session', async () => {
    const host = await enter('첫손님', undefined, { direct: true });
    const friend = await enter('다음손님', host.watch.id, { direct: true });
    const seat = nearestAvailableSeat(host.self.x, host.self.z, new Set())!;
    host.socket.emit('sit', seat.id);
    await vi.waitFor(() => expect(friend.room.players.find(p => p.id === host.self.id)?.seatId).toBe(seat.id));
    host.socket.disconnect();
    await vi.waitFor(() => expect(friend.room.players).toHaveLength(1));
    friend.socket.emit('sit', seat.id);
    await vi.waitFor(() => expect(friend.room.players[0].seatId).toBe(seat.id));
    const returning = await enter('복구', host.watch.id, { resumeKey: host.key });
    expect(returning.self).toMatchObject({ nickname: host.self.nickname, x: host.self.x, z: host.self.z, seatId: null });
    friend.socket.emit('leave');
    await vi.waitFor(() => expect(returning.room.players).toHaveLength(1));
    returning.socket.emit('sit', seat.id);
    await vi.waitFor(() => expect(returning.room.players[0].seatId).toBe(seat.id));
    const resumed = await enter('다시복귀', host.watch.id, { resumeKey: returning.key });
    expect(resumed.self).toMatchObject({ x: host.self.x, z: host.self.z, seatId: null });
  });

  it('rejects unknown and distant seats without moving the player', async () => {
    const first = await enter('터널팬');
    const distant = SEAT_BY_ID.get('grandstand-0-0')!;
    expect(isSeatReachable(distant, first.self.x, first.self.z)).toBe(false);
    for (const id of ['없는자리', distant.id]) {
      const rejected = new Promise<string>(resolve => first.socket.once('notice', resolve));
      first.socket.emit('sit', id);
      expect(await rejected).toBeTruthy();
    }
    first.socket.emit('emote', 'wave');
    await vi.waitFor(() => expect(first.room.players[0]).toMatchObject({ ...first.self, emote: 'wave',
      emoteAt: expect.any(Number), seatId: null }));
  });

  it('retains an empty room for five minutes and rejects expired or unknown invitations', async () => {
    const host = await enter('첫관람');
    // A successful clock ACK on the same socket acts as an ordered leave barrier.
    host.socket.emit('leave');
    await new Promise<number>(resolve => host.socket.emit('clock', resolve));
    elapsed += 299_000;
    const guest = await enter('늦은친구', host.watch.id);
    expect(guest.watch.startedAt).toBe(host.watch.startedAt);
    guest.socket.emit('leave');
    await new Promise<number>(resolve => guest.socket.emit('clock', resolve));
    elapsed += 300_001;
    for (const roomId of [host.watch.id, '없는초대']) {
      const visitor = makeClient();
      const expired = new Promise<void>(resolve => visitor.once('roomExpired', resolve));
      visitor.connect().emit('join', { nickname: '방문자', roomId });
      await expired;
    }
  });
});
