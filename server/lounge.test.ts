import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_MAX, NICKNAME_MAX } from '../shared/protocol.js';
import type { ChatMessage, ClientToServerEvents, Emote, Player, Pose, ServerToClientEvents } from '../shared/protocol.js';
import { isWalkable } from '../shared/movement.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('real lounge sockets', () => {
  let lounge: ReturnType<typeof createLounge>;
  let address: string;
  const sockets: Client[] = [];

  beforeEach(async () => {
    lounge = createLounge({ clientOrigins: ['https://club.example'] });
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

  async function enter(nickname: string) {
    const socket = makeClient();
    const room = { players: [] as Player[], messages: [] as ChatMessage[], notices: [] as string[] };
    socket.on('players', players => { room.players = players; });
    socket.on('message', message => room.messages.push(message));
    socket.on('notice', text => room.notices.push(text));
    const joined = new Promise<Player>(resolve => socket.once('joined', resolve));
    socket.connect();
    socket.emit('join', nickname);
    return { socket, room, self: await joined };
  }

  it('serves health and sends an initial roster to a spectator', async () => {
    const health = await fetch(address + '/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok' });
    const alice = await enter('초록');
    const observer = makeClient('https://club.example');
    const first = new Promise<Player[]>(resolve => observer.once('players', resolve));
    observer.connect();
    expect((await first).map(player => player.id)).toEqual([alice.self.id]);
  });

  it('syncs joins, movement, a text message, an emote, leave and disconnect', async () => {
    const alice = await enter('  초록  ');
    const bob = await enter('주황');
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
    bob.socket.emit('join', '다시온팬');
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
    socket.emit('join', nickname);
    expect(await notice).toBeTruthy();
    const joined = new Promise<Player>(resolve => socket.once('joined', resolve));
    socket.emit('join', '팬');
    expect((await joined).nickname).toBe('팬');
  });

  it('keeps the server pose when a destination is impossible', async () => {
    const alice = await enter('수비');
    const bob = await enter('관중');
    const correction = new Promise<Pose>(resolve => alice.socket.once('corrected', resolve));
    alice.socket.emit('move', { x: alice.self.x + 40, z: alice.self.z, yaw: 0 });
    expect(await correction).toMatchObject({ x: alice.self.x, z: alice.self.z });
    await vi.waitFor(() => expect(bob.room.players.find(player => player.id === alice.self.id))
      .toMatchObject({ x: alice.self.x, z: alice.self.z }));
  });

  it('replaces a half-open connection without duplicating its avatar', async () => {
    const first = makeClient();
    const key = new Promise<string>(resolve => first.once('joined', (_player, resumeKey) => resolve(resumeKey)));
    first.connect().emit('join', '복귀팬');
    const resumeKey = await key;
    const peer = await enter('관중');
    const next = makeClient();
    const joined = new Promise<Player>(resolve => next.once('joined', resolve));
    next.connect().emit('join', '복귀팬', resumeKey);
    const fresh = await joined;
    await vi.waitFor(() => {
      expect(peer.room.players.map(p => p.id).sort()).toEqual([peer.self.id, fresh.id].sort());
      expect(first.connected).toBe(false);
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
    const bob = await enter('관중');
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
    const bob = await enter('관중');
    alice.socket.emit('chat', 'x'.repeat(CHAT_MAX + 1));
    await vi.waitFor(() => expect(alice.room.notices).toHaveLength(1));
    alice.socket.emit('chat', '응원합니다');
    await vi.waitFor(() => expect(bob.room.messages.map(msg => msg.text)).toEqual(['응원합니다']));
  });

  it('limits a burst of chat messages', async () => {
    const alice = await enter('팬');
    const bob = await enter('관중');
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
});
