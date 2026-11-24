import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import { Server } from 'socket.io';
import { isWalkable, canStepBetween, groundHeight, MOVE_SPEED, SPRINT_SPEED } from '../../shared/movement.js';
import { isSeatReachable } from '../../shared/seats.js';
import { getStadium, STADIUM_BY_ID, type StadiumLayout } from '../../shared/stadiums.js';
import {
  JUMP_DURATION_MS, CHAT_MAX, EMOTES, NICKNAME_MAX, type ClientToServerEvents, type JoinRequest, type Player,
  type Pose, type ServerToClientEvents, type WatchRoom,
} from '../../shared/protocol.js';
import { createHttpServer } from './http.js';
import { createIceServers, RoomVoice } from './voice.js';
import { selectableMatchIds } from '../../shared/venues.js';
import { voiceHeight } from '../../shared/voice.js';
import { RoomFootball } from '../../shared/football.js';
import { CHICKEN_MENUS, ORDER_RATE, ORDER_RETENTION_MS, type TableOrder } from '../../shared/venueOrders.js';
import { PubGames } from './pubGames.js';
import { DEMO_ACCESS, MATCHDAY_MOODS, MATCHDAY_PHASES, PUBLIC_ROOM_CAPACITY, RITUAL_DURATION_MS,
  ROOM_VISIBILITIES, SNACK_GIFT_DISTANCE, SNACKS, equipmentForStadium, isMatchdayStadium } from '../../shared/matchday.js';

const jerseys = ['#2a9778', '#e17458', '#507cac', '#b98740', '#966bb2', '#358d99'];
const maxCredit = MOVE_SPEED * 0.45;

// Keep each window bounded, including when a guest submits invalid input repeatedly.
function withinRate(count: number, windowMs: number) {
  const times: number[] = [];
  return () => {
    const now = performance.now();
    while (times.length && times[0] <= now - windowMs) times.shift();
    if (times.length >= count) return false;
    times.push(now);
    return true;
  };
}

function cleanText(raw: unknown, limit: number) {
  if (typeof raw !== 'string' || raw.length > limit * 4) return null;
  const text = raw.normalize('NFC').trim();
  if (!text || [...text].length > limit || /[\p{Cc}\u200B\u202A-\u202E\u2066-\u2069\uFEFF]/u.test(text)) return null;
  return text;
}

function allowedOrigin(request: IncomingMessage, origins: Set<string>) {
  const origin = request.headers.origin;
  // Same-origin polling may omit Origin. Native clients may omit it as well.
  if (!origin) return true;
  if (origins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.origin === origin && ['http:', 'https:'].includes(url.protocol)
      && url.host === request.headers.host?.toLowerCase();
  } catch {
    return false;
  }
}

function validPath(from: Pose, to: Pose, distance: number, layout: StadiumLayout) {
  const steps = Math.max(1, Math.ceil(distance / 0.1));
  let previous = { x: from.x, z: from.z };
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const next = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
    if (!canStepBetween(previous.x, previous.z, next.x, next.z, layout)) return false;
    previous = next;
  }
  return true;
}

const retentionMs = 5 * 60_000;

interface RoomState {
  info: WatchRoom;
  layout: StadiumLayout;
  voice: RoomVoice;
  players: Map<string, Player>;
  sessions: Map<string, { player: Player; restoreUntil: number }>;
  emptyUntil: number;
  nextSlot: number;
  dirty: boolean;
  football?: RoomFootball;
  ballSentAt: number;
  ballRevision: number;
  ballImportant: number;
  /** Venue table orders by table ID, and when each ordered table last became empty. */
  orders: Map<string, TableOrder>;
  emptyTables: Map<string, number>;
  /** The pub's rounds, quiz, darts and scarves (venues with pubGames only). */
  pub?: PubGames;
}

/** Players sitting at a venue table right now: the table's party. */
function tableParty(room: RoomState, tableId: string) {
  return [...room.players.values()].filter(player => player.seatId && room.layout.seatById.get(player.seatId)?.tableId === tableId);
}

function terraceSpawn(room: RoomState, slot: number) {
  // Direct admission places guests in the aisle beside the first arrivals.
  const positions = Array.from({ length: room.layout.terraceSpawnCount },
    (_, index) => room.layout.terraceSpawn(index)).filter(p => isWalkable(p.x, p.z, room.layout));
  return positions.find(p => ![...room.players.values()].some(other => Math.hypot(other.x - p.x, other.z - p.z) < 0.78))
    ?? positions[slot % positions.length];
}

export interface LoungeOptions {
  clientOrigins?: string[];
  now?: () => number;
  /** Hosted single-instance limits. Leaving them unset keeps local development unlimited. */
  maxRooms?: number;
  maxPlayers?: number;
}

export function createLounge(options: LoungeOptions = {}) {
  const iceServers = createIceServers();
  const rooms = new Map<string, RoomState>();
  const now = options.now ?? Date.now;
  const liveRoomCount = () => [...rooms.values()].filter(room => room.emptyUntil > now()).length;
  const playerCount = () => [...rooms.values()].reduce((total, room) => total + room.players.size, 0);
  // Replacing a still-connected session swaps one avatar for another, so it never adds a guest.
  const replacesLiveSession = (request: JoinRequest) => {
    const target = request.roomId === undefined ? undefined : rooms.get(request.roomId);
    const saved = target && request.resumeKey ? target.sessions.get(request.resumeKey) : undefined;
    return saved !== undefined && target!.players.has(saved.player.id);
  };
  const http = createHttpServer(id => {
    const room = rooms.get(id);
    return room && room.emptyUntil > now() ? room.info : undefined;
  }, stadiumId => [...rooms.values()]
    .filter(room => room.info.visibility === 'public' && room.emptyUntil > now() && room.players.size > 0
      && (stadiumId === undefined || room.info.stadiumId === stadiumId))
    .map(room => ({ ...room.info, participantCount: room.players.size, capacity: PUBLIC_ROOM_CAPACITY })));
  const origins = new Set(options.clientOrigins ?? []);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    allowRequest: (request, done) => done(null, allowedOrigin(request, origins)),
    cors: { origin: origins.size ? [...origins] : false },
    maxHttpBufferSize: 8_192,
    serveClient: false,
  });
  // The room clock survives brief disconnects; an expired invitation never creates a new room.
  const timer = setInterval(() => {
    const time = now();
    for (const [id, room] of rooms) {
      if (room.emptyUntil <= time) { rooms.delete(id); continue; }
      for (const [key, session] of room.sessions) {
        if (session.restoreUntil <= time) room.sessions.delete(key);
      }
      for (const p of room.players.values()) {
        if (p.emote && time - p.emoteAt >= 3000) { p.emote = null; room.dirty = true; }
      }
      // An ordered table keeps its food while anyone sits there, and for a while after it empties.
      let ordersChanged = false;
      for (const tableId of room.orders.keys()) {
        if (tableParty(room, tableId).length) { room.emptyTables.delete(tableId); continue; }
        const since = room.emptyTables.get(tableId);
        if (since === undefined) room.emptyTables.set(tableId, time);
        else if (time - since >= ORDER_RETENTION_MS) { room.orders.delete(tableId); room.emptyTables.delete(tableId); ordersChanged = true; }
      }
      if (ordersChanged) io.to(id).emit('tables', [...room.orders.values()]);
      if (room.pub?.tick(time)) io.to(id).emit('pub', room.pub.state);
      if (room.dirty) {
        io.to(id).emit('players', [...room.players.values()]);
        room.dirty = false;
      }
    }
  }, 100);
  timer.unref();

  let lastPhysics = performance.now(), accumulator = 0;
  const physicsTimer = setInterval(() => {
    const tick = performance.now(), time = now();
    accumulator += Math.min(0.25, (tick - lastPhysics) / 1000);
    lastPhysics = tick;
    while (accumulator >= 1 / 60) {
      accumulator -= 1 / 60;
      for (const room of rooms.values()) room.football?.step(1 / 60, time, room.players.values());
    }
    for (const [id, room] of rooms) {
      const ball = room.football;
      if (!ball || !room.players.size || ball.revision === room.ballRevision) continue;
      if (ball.importantRevision !== room.ballImportant || tick - room.ballSentAt >= 50) {
        io.to(id).emit('ball', ball.snapshot(id, time));
        room.ballSentAt = tick; room.ballRevision = ball.revision; room.ballImportant = ball.importantRevision;
      }
    }
  }, 1000 / 60);
  physicsTimer.unref();

  io.on('connection', socket => {
    const canJoin = withinRate(4, 3000);
    const canChat = withinRate(3, 1000);
    const canEmote = withinRate(2, 1000);
    const canMove = withinRate(24, 1000);
    const canChangeSeat = withinRate(8, 1000);
    const canNotify = withinRate(3, 1000);
    const canEnableVoice = withinRate(6, 3000);
    const canSignal = withinRate(256, 1000);
    const canMatchday = withinRate(12, 3000);
    const canChangePhase = withinRate(4, 1000);
    const canOrder = withinRate(ORDER_RATE.count, ORDER_RATE.windowMs);
    const canPub = withinRate(10, 3000);
    let credit = maxCredit;
    let lastMove = performance.now();
    let lastAcceptedMove = lastMove;
    let ownKey: string | undefined;
    let room: RoomState | undefined;
    // This legal, server-validated pose also becomes the restore position after disconnect.
    let standingPose: Pose | null = null;
    const canClock = withinRate(8, 1000);
    const notice = (message: string) => { if (canNotify()) socket.emit('notice', message); };
    const leave = (canRestore: boolean) => {
      if (!room || !ownKey) return;
      // A darts player who leaves stops the game for both; the rest of the pub state stays.
      const leaving = room.players.get(socket.id);
      if (leaving && room.pub?.dartsLeave(leaving.participantId, now())) io.to(room.info.id).emit('pub', room.pub.state);
      room.voice.disable(socket.id);
      const session = room.sessions.get(ownKey);
      if (standingPose && session) Object.assign(session.player, standingPose, { seatId: null });
      standingPose = null;
      room.players.delete(socket.id);
      room.football?.forget(socket.id);
      if (canRestore && session) session.restoreUntil = now() + retentionMs;
      else room.sessions.delete(ownKey);
      if (room.players.size === 0) room.emptyUntil = now() + retentionMs;
      room.dirty = true;
      void socket.leave(room.info.id);
      room = undefined;
      ownKey = undefined;
    };
    socket.on('clock', reply => {
      if (typeof reply === 'function' && canClock()) reply(now());
    });
    socket.on('join', request => {
      if (!canJoin()) { socket.emit('notice', '잠시 후 다시 입장해 주세요.'); return; }
      const nickname = cleanText(request?.nickname, NICKNAME_MAX);
      if (!nickname || /[<>]/u.test(nickname)) {
        socket.emit('notice', '닉네임은 1~16자로 입력하고 꺾쇠와 제어 문자는 빼 주세요.');
        return;
      }
      if ((request.visibility !== undefined && !ROOM_VISIBILITIES.includes(request.visibility))
        || (request.mood !== undefined && !MATCHDAY_MOODS.includes(request.mood))
        || (request.access !== undefined && !DEMO_ACCESS.includes(request.access))) {
        socket.emit('notice', '모임 성향과 데모 관람권을 다시 선택해 주세요.');
        return;
      }
      const current = room?.players.get(socket.id);
      if (current && ownKey && room) { socket.emit('joined', current, ownKey, room.info, now()); return; }
      // Checked before any room exists, so a refused guest never leaves an empty room behind.
      if (options.maxPlayers !== undefined && playerCount() >= options.maxPlayers && !replacesLiveSession(request)) {
        socket.emit('notice', '지금은 접속 인원이 가득 찼어요. 잠시 후 다시 입장해 주세요.');
        return;
      }
      if (request.roomId !== undefined) {
        const invited = rooms.get(request.roomId);
        if (!invited || invited.emptyUntil <= now()) { socket.emit('roomExpired'); return; }
        room = invited;
      } else {
        if (request.stadiumId !== undefined && !STADIUM_BY_ID.has(request.stadiumId)) {
          socket.emit('notice', '선택한 구장을 찾을 수 없습니다. 다른 구장을 선택해 주세요.');
          return;
        }
        const stadium = getStadium(request.stadiumId);
        if (request.visibility === 'public' && !isMatchdayStadium(stadium.id)) {
          socket.emit('notice', '공개 모임은 안필드·올드 트래퍼드·에미레이츠에서 이용할 수 있어요.');
          return;
        }
        // Empty rooms still count during their five-minute retention, which bounds memory too.
        if (options.maxRooms !== undefined && liveRoomCount() >= options.maxRooms) {
          socket.emit('notice', '지금은 새 관람방을 열 수 없어요. 받은 초대 링크로 입장하거나 잠시 후 다시 시도해 주세요.');
          return;
        }
        // The creator fixes the match with the room; it never changes for later guests.
        const matchId = request.matchId ?? stadium.matchId;
        if (typeof matchId !== 'string' || !selectableMatchIds(stadium).includes(matchId)) {
          socket.emit('notice', stadium.kind === 'venue'
            ? '이 장소에서 볼 수 있는 데모 경기 중에서 다시 골라 주세요.'
            : '경기장에서는 그 구장의 데모 경기만 볼 수 있어요.');
          return;
        }
        const info: WatchRoom = { id: randomUUID(), stadiumId: stadium.id, matchId, startedAt: now() };
        if (isMatchdayStadium(stadium.id)) Object.assign(info, {
          visibility: request.visibility ?? 'private', mood: request.mood ?? 'chat', phase: 'pre', phaseChangedAt: now(),
        });
        room = { info, layout: stadium.layout, voice: new RoomVoice(io, iceServers, player => voiceHeight(player, stadium.layout)), players: new Map(),
          sessions: new Map(), nextSlot: 0, emptyUntil: Infinity, dirty: false,
          football: stadium.layout.field ? new RoomFootball(stadium.layout, now()) : undefined,
          ballSentAt: 0, ballRevision: -1, ballImportant: -1, orders: new Map(), emptyTables: new Map(),
          pub: stadium.layout.indoor?.pubGames ? new PubGames(stadium.layout) : undefined };
        rooms.set(info.id, room);
      }
      const saved = request.resumeKey ? room.sessions.get(request.resumeKey) : undefined;
      const returning = saved && saved.restoreUntil > now() ? saved.player : undefined;
      // A live session replacement does not consume an extra place; all other admissions
      // check the same synchronous count so concurrent requests cannot overfill a table.
      const replacing = returning && room.players.has(returning.id) ? 1 : 0;
      if (room.info.visibility === 'public' && room.players.size - replacing >= PUBLIC_ROOM_CAPACITY) {
        room = undefined;
        socket.emit('notice', '이 공개 모임은 6명이 모두 모였어요. 다른 모임을 선택해 주세요.');
        return;
      }
      let player: Player;
      if (returning) {
        io.sockets.sockets.get(returning.id)?.disconnect(true);
        player = { ...returning, id: socket.id, jumpAt: null, emote: null, emoteAt: 0 };
      } else {
        const slot = room.nextSlot++;
        const start = request.direct === true ? terraceSpawn(room, slot) : room.layout.spawnPosition(slot);
        const yaw = request.direct && room.info.stadiumId !== 'north-end'
          ? Math.atan2(room.layout.board.x - start.x, room.layout.board.z - start.z) : Math.PI;
        player = { id: socket.id, participantId: randomUUID(), nickname, ...start, yaw, jumpAt: null, seatId: null,
          color: jerseys[slot % jerseys.length], emote: null, emoteAt: 0 };
        if (isMatchdayStadium(room.info.stadiumId)) Object.assign(player, {
          equipment: null, snack: null, access: request.access ?? 'sports-pass',
        });
        if (room.pub) player.carry = null;
      }
      // Matchday rooms and the pub (its halftime quiz) remember who created the room.
      if ((isMatchdayStadium(room.info.stadiumId) || room.pub) && !room.info.hostParticipantId) {
        room.info.hostParticipantId = player.participantId;
      }
      room.players.set(socket.id, player);
      ownKey = returning && request.resumeKey ? request.resumeKey : randomUUID();
      room.sessions.set(ownKey, { player, restoreUntil: Infinity });
      room.emptyUntil = Infinity;
      credit = maxCredit;
      lastMove = performance.now();
      lastAcceptedMove = lastMove;
      void socket.join(room.info.id);
      socket.emit('joined', player, ownKey, room.info, now());
      socket.emit('players', [...room.players.values()]);
      if (room.football) socket.emit('ball', room.football.snapshot(room.info.id, now()));
      if (room.layout.indoor?.tableOrders) socket.emit('tables', [...room.orders.values()]);
      if (room.pub) socket.emit('pub', room.pub.state);
      room.dirty = true;
    });
    socket.on('leave', () => leave(false));
    socket.on('disconnect', () => leave(true));
    socket.on('voiceSet', (enabled, ack) => {
      const player = room?.players.get(socket.id);
      const accepted = Boolean(room && player && typeof enabled === 'boolean' && (!enabled || canEnableVoice()));
      if (typeof ack === 'function') ack(accepted);
      if (!accepted || !room || !player) return;
      if (enabled) room.voice.enable(player, room.players);
      else room.voice.disable(player.id);
    });
    socket.on('voiceSignal', (pairId, signal) => {
      if (room && typeof pairId === 'string' && pairId.length === 36 && canSignal()) {
        room.voice.relay(socket.id, pairId, signal);
      }
    });
    socket.on('jump', () => {
      const player = room?.players.get(socket.id);
      const at = now();
      if (!room || !player || player.seatId ||
          (player.jumpAt !== null && at - player.jumpAt < JUMP_DURATION_MS)) return;
      player.jumpAt = at;
      io.to(room.info.id).emit('jumped', player.id, at);
    });
    socket.on('sit', id => {
      const player = room?.players.get(socket.id);
      if (!room || !player || player.seatId || !canChangeSeat()) return;
      if (player.jumpAt !== null && now() - player.jumpAt < JUMP_DURATION_MS) return;
      const seat = room.layout.seatById.get(id);
      if (!seat || !isSeatReachable(seat, player.x, player.z, groundHeight(player.x, player.z, room.layout))) {
        notice('의자에 조금 더 가까이 가 주세요.');
        return;
      }
      // Check and assign synchronously, before the next socket event can claim this chair.
      for (const occupant of room.players.values()) {
        if (occupant.seatId === seat.id) { notice('다른 팬이 먼저 앉았어요.'); return; }
      }
      standingPose = { x: player.x, z: player.z, yaw: player.yaw };
      const pose = { x: seat.x, z: seat.z, yaw: seat.yaw };
      Object.assign(player, pose, { seatId: seat.id });
      room.voice.updatePosition(player, room.players);
      socket.emit('corrected', pose);
      room.dirty = true;
    });
    socket.on('stand', () => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !standingPose || !canChangeSeat()) return;
      Object.assign(player, standingPose, { seatId: null });
      room.voice.updatePosition(player, room.players);
      socket.emit('corrected', standingPose);
      standingPose = null;
      credit = maxCredit;
      lastMove = performance.now();
      room.dirty = true;
    });
    socket.on('move', pose => {
      const player = room?.players.get(socket.id);
      if (!room || !player || player.seatId || !canMove()) return;
      const correct = () => socket.emit('corrected', { x: player.x, z: player.z, yaw: player.yaw });
      if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z) || !Number.isFinite(pose.yaw)
          || (pose.sprinting !== undefined && typeof pose.sprinting !== 'boolean')) {
        correct(); return;
      }
      // Distance credit absorbs short network bursts while limiting sustained speed.
      const moveTime = performance.now();
      const speed = pose.sprinting ? SPRINT_SPEED : MOVE_SPEED;
      credit = Math.min(speed * 0.45, credit + speed * (moveTime - lastMove) / 1000);
      lastMove = moveTime;
      const distance = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (distance > credit || !validPath(player, pose, distance, room.layout)) { correct(); return; }
      credit -= distance;
      room.football?.touch(player, player, pose, (moveTime - lastAcceptedMove) / 1000, speed, now());
      lastAcceptedMove = moveTime;
      player.x = pose.x;
      player.z = pose.z;
      player.yaw = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
      room.voice.updatePosition(player, room.players);
      room.dirty = true;
    });
    socket.on('chat', raw => {
      const player = room?.players.get(socket.id);
      if (!room || !player) return;
      if (!canChat()) { notice('메시지를 너무 빠르게 보냈어요. 잠시 후 다시 보내 주세요.'); return; }
      const text = cleanText(raw, CHAT_MAX);
      if (!text) { notice('메시지는 1~240자로 입력해 주세요.'); return; }
      io.to(room.info.id).emit('message', {
        id: randomUUID(), playerId: player.id, nickname: player.nickname, text, at: now(),
      });
    });
    socket.on('emote', emote => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !canEmote() || !EMOTES.includes(emote)) return;
      player.emote = emote;
      player.emoteAt = now();
      room.dirty = true;
    });
    socket.on('equip', equipment => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canMatchday()) return;
      if (equipment !== null && !equipmentForStadium(room.info.stadiumId).includes(equipment)) {
        notice('이 구장의 팀 소품에서 다시 선택해 주세요.'); return;
      }
      player.equipment = equipment;
      room.dirty = true;
    });
    socket.on('snackTake', snack => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canMatchday()) return;
      if (!SNACKS.includes(snack)) { notice('가상 간식 메뉴에서 선택해 주세요.'); return; }
      player.snack = snack;
      room.dirty = true;
    });
    socket.on('snackGive', participantId => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canMatchday()) return;
      if (typeof participantId !== 'string' || participantId.length > 64 || !player.snack) {
        notice('먼저 가상 간식을 받아 주세요.'); return;
      }
      const friend = [...room.players.values()].find(other => other.participantId === participantId);
      if (!friend || friend.id === player.id) { notice('같은 모임의 다른 팬에게 건넬 수 있어요.'); return; }
      const distance = Math.hypot(player.x - friend.x, player.z - friend.z,
        voiceHeight(player, room.layout) - voiceHeight(friend, room.layout));
      if (distance > SNACK_GIFT_DISTANCE) { notice('간식을 건넬 팬에게 조금 더 가까이 가 주세요.'); return; }
      if (friend.snack) { notice('그 팬은 이미 간식을 들고 있어요.'); return; }
      // Transfer one shared prop atomically; a repeated event cannot duplicate the gift.
      friend.snack = player.snack;
      player.snack = null;
      room.dirty = true;
    });
    socket.on('ritual', () => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canMatchday()) return;
      const at = now();
      player.emote = 'cheer';
      player.emoteAt = at;
      room.dirty = true;
      // Fans may join an ongoing ritual without restarting the crowd's shared sequence.
      if (room.info.ritualAt !== undefined && at - room.info.ritualAt < RITUAL_DURATION_MS) return;
      room.info.ritualAt = at;
      io.to(room.info.id).emit('roomUpdated', room.info);
    });
    // The table of the chair this guest sits on, for venue orders; undefined elsewhere.
    const orderingTable = (player: Player) => {
      if (!room?.layout.indoor) return undefined;
      const tableId = player.seatId ? room.layout.seatById.get(player.seatId)?.tableId : undefined;
      if (!tableId) notice('테이블 의자에 앉아 벨을 눌러 주문해 주세요.');
      return tableId;
    };
    socket.on('tableOrder', menu => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !room.layout.indoor?.tableOrders || !canOrder()) return;
      const tableId = orderingTable(player);
      if (!tableId) return;
      if (!CHICKEN_MENUS.includes(menu)) { notice('메뉴판에서 다시 골라 주세요.'); return; }
      const current = room.orders.get(tableId);
      if (current?.menu === menu) return;
      // A new menu replaces the table's order; mock delivery orders were for the old menu.
      room.orders.set(tableId, { tableId, menu, orderedBy: player.participantId, orderedAt: now(), eats: [] });
      room.emptyTables.delete(tableId);
      io.to(room.info.id).emit('tables', [...room.orders.values()]);
    });
    socket.on('eatsOrder', () => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !room.layout.indoor?.tableOrders || !canOrder()) return;
      const tableId = orderingTable(player);
      if (!tableId) return;
      const order = room.orders.get(tableId);
      if (!order) { notice('먼저 테이블 벨로 메뉴를 정해 주세요.'); return; }
      if (order.eats.some(entry => entry.participantId === player.participantId)) { notice('이미 같은 메뉴를 시켰어요. (모의 주문)'); return; }
      const chairs = room.layout.seats.filter(seat => seat.tableId === tableId).length;
      if (order.eats.length >= chairs) return;
      order.eats.push({ participantId: player.participantId, at: now() });
      io.to(room.info.id).emit('tables', [...room.orders.values()]);
    });
    // Pub activities: a string result is a notice for this guest; true means the shared state changed.
    const pubAction = (act: (pub: PubGames, player: Player) => string | boolean) => {
      const player = room?.players.get(socket.id);
      if (!room?.pub || !player || !canPub()) return;
      const result = act(room.pub, player);
      if (typeof result === 'string') { notice(result); return; }
      if (!result) return;
      io.to(room.info.id).emit('pub', room.pub.state);
      room.dirty = true;
    };
    socket.on('barOrder', item => pubAction((pub, player) => pub.barOrder(player, item)));
    socket.on('buyRound', item => pubAction((pub, player) => pub.buyRound(player, item, room!.players.values(), now())));
    socket.on('quizStart', () => pubAction((pub, player) => pub.quizStart(player.participantId === room!.info.hostParticipantId, now())));
    socket.on('quizAnswer', (question, choice) => pubAction((pub, player) => pub.quizAnswer(player, question, choice)));
    socket.on('dartsJoin', () => pubAction((pub, player) => pub.dartsJoin(player, now())));
    socket.on('dartsThrow', () => pubAction((pub, player) => pub.dartsThrow(player, now())));
    socket.on('dartsLeave', () => pubAction((pub, player) => pub.dartsLeave(player.participantId, now())));
    socket.on('scarfHang', clubId => pubAction((pub, player) => pub.scarfHang(player, clubId, now())));
    socket.on('matchdayPhase', phase => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canChangePhase()) return;
      if (player.participantId !== room.info.hostParticipantId) { notice('모임을 만든 팬만 시연 단계를 바꿀 수 있어요.'); return; }
      if (!MATCHDAY_PHASES.includes(phase)) { notice('경기일 시연 단계를 다시 선택해 주세요.'); return; }
      if (room.info.phase === phase) return;
      room.info.phase = phase;
      room.info.phaseChangedAt = now();
      // Presentation phases never change the shared video clock or fabricate a live feed.
      io.to(room.info.id).emit('roomUpdated', room.info);
    });
  });
  return {
    http, io,
    close: () => new Promise<void>(resolve => { clearInterval(timer); clearInterval(physicsTimer); io.close(() => resolve()); }),
  };
}
