import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientToServerEvents, JoinRequest, Player, Pose, ServerToClientEvents, WatchRoom } from '../shared/protocol.js';
import { isSeatReachable, nearestAvailableSeat } from '../shared/seats.js';
import { getStadium } from '../shared/stadiums.js';
import { ORDER_RETENTION_MS, type TableOrder } from '../shared/venueOrders.js';
import { createLounge } from './src/lounge.js';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
const layout = getStadium('chicken-shop').layout;

describe('chicken shop table orders', () => {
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
    const state = { players: [] as Player[], notices: [] as string[], tables: undefined as TableOrder[] | undefined, tableEvents: 0 };
    socket.on('players', players => { state.players = players; });
    socket.on('notice', notice => state.notices.push(notice));
    socket.on('tables', orders => { state.tables = orders; state.tableEvents++; });
    const joined = new Promise<{ self: Player; key: string; watch: WatchRoom }>(resolve =>
      socket.once('joined', (self, key, watch) => resolve({ self, key, watch })));
    socket.connect();
    socket.emit('join', { nickname, direct: true, ...extra });
    return { socket, state, ...await joined };
  }
  type Guest = Awaited<ReturnType<typeof enter>>;
  async function sit(guest: Guest, seatId: string) {
    const sat = new Promise<Pose>(resolve => guest.socket.once('corrected', resolve));
    guest.socket.emit('sit', seatId);
    await sat;
  }
  // Two friends at the table nearest the direct-entry aisle.
  async function party() {
    const host = await enter('주문팬', { stadiumId: 'chicken-shop' });
    const friend = await enter('같이먹기', { roomId: host.watch.id });
    const first = nearestAvailableSeat(host.self.x, host.self.z, new Set(), layout.seats)!;
    const second = layout.seats.find(seat => seat.tableId === first.tableId && seat.id !== first.id
      && isSeatReachable(seat, friend.self.x, friend.self.z))!;
    expect(second).toBeDefined();
    await sit(host, first.id);
    await sit(friend, second.id);
    return { host, friend, tableId: first.tableId! };
  }

  it('lets a seated guest order for the table, shares it with the room and rejects others', async () => {
    const { host, friend, tableId } = await party();
    const stranger = await enter('지나가던팬', { roomId: host.watch.id });
    await vi.waitFor(() => expect(stranger.state.tables).toEqual([]));
    stranger.socket.emit('tableOrder', 'fried');
    await vi.waitFor(() => expect(stranger.state.notices).toContain('테이블 의자에 앉아 벨을 눌러 주문해 주세요.'));
    host.socket.emit('tableOrder', 'boneless' as never);
    await vi.waitFor(() => expect(host.state.notices).toContain('메뉴판에서 다시 골라 주세요.'));
    host.socket.emit('tableOrder', 'yangnyeom');
    for (const view of [host, friend, stranger]) {
      await vi.waitFor(() => expect(view.state.tables).toEqual([
        expect.objectContaining({ tableId, menu: 'yangnyeom', orderedBy: host.self.participantId, eats: [] }),
      ]));
    }
    // Nicknames never ride along with the order.
    expect(JSON.stringify(friend.state.tables)).not.toContain('주문팬');
    // The invitation preview API knows nothing about orders.
    expect(await (await fetch(address + '/api/rooms/' + host.watch.id)).json()).toEqual(host.watch);
  });

  it('records each mock delivery order once and clears them when the table changes its menu', async () => {
    const { host, friend, tableId } = await party();
    friend.socket.emit('eatsOrder');
    await vi.waitFor(() => expect(friend.state.notices).toContain('먼저 테이블 벨로 메뉴를 정해 주세요.'));
    host.socket.emit('tableOrder', 'half');
    await vi.waitFor(() => expect(friend.state.tables?.[0]?.menu).toBe('half'));
    friend.socket.emit('eatsOrder');
    host.socket.emit('eatsOrder');
    await vi.waitFor(() => expect(host.state.tables?.[0]?.eats.map(entry => entry.participantId).sort())
      .toEqual([host.self.participantId, friend.self.participantId].sort()));
    friend.socket.emit('eatsOrder');
    await vi.waitFor(() => expect(friend.state.notices).toContain('이미 같은 메뉴를 시켰어요. (모의 주문)'));
    expect(host.state.tables?.[0]?.eats).toHaveLength(2);
    friend.socket.emit('tableOrder', 'pa');
    await vi.waitFor(() => expect(host.state.tables).toEqual([
      expect.objectContaining({ tableId, menu: 'pa', orderedBy: friend.self.participantId, eats: [] }),
    ]));
  });

  it('keeps the order across a reconnect and clears it five minutes after the table empties', async () => {
    const { host, friend, tableId } = await party();
    host.socket.emit('tableOrder', 'fried');
    await vi.waitFor(() => expect(friend.state.tables?.[0]?.menu).toBe('fried'));
    host.socket.disconnect();
    const back = await enter('주문팬', { roomId: host.watch.id, resumeKey: host.key });
    expect(back.self.participantId).toBe(host.self.participantId);
    await vi.waitFor(() => expect(back.state.tables).toEqual([expect.objectContaining({ tableId, menu: 'fried' })]));
    // Everyone stands up: the food stays for the retention time, then the table is cleared.
    friend.socket.emit('stand');
    await vi.waitFor(() => expect(back.state.players.some(player => player.seatId)).toBe(false));
    await new Promise(resolve => setTimeout(resolve, 250));
    elapsed += ORDER_RETENTION_MS - 5_000;
    await new Promise(resolve => setTimeout(resolve, 250));
    expect(back.state.tables).toHaveLength(1);
    elapsed += 10_000;
    await vi.waitFor(() => expect(back.state.tables).toEqual([]));
  });

  it('hands a take-away chicken box over the counter, and no other snack indoors', async () => {
    const { host, friend } = await party();
    host.socket.emit('snackTake', 'popcorn');
    host.socket.emit('snackTake', 'chicken');
    await vi.waitFor(() => expect(friend.state.players.find(player => player.id === host.self.id)?.snack).toBe('chicken'));
    const pub = await enter('펍손님', { stadiumId: 'corner-flag' });
    pub.socket.emit('snackTake', 'chicken');
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(pub.state.players.find(player => player.id === pub.self.id)?.snack ?? null).toBeNull();
  });

  it('ignores orders in stadium rooms and at the pub, which has no table bell', async () => {
    for (const stadiumId of ['anfield', 'corner-flag']) {
      const fan = await enter('주문없는곳', { stadiumId });
      const seat = nearestAvailableSeat(fan.self.x, fan.self.z, new Set(), getStadium(stadiumId).layout.seats)!;
      await sit(fan, seat.id);
      fan.socket.emit('tableOrder', 'fried');
      fan.socket.emit('eatsOrder');
      await new Promise(resolve => setTimeout(resolve, 300));
      expect(fan.state.tableEvents, stadiumId).toBe(0);
      expect(fan.state.notices, stadiumId).toEqual([]);
    }
  });
});
