import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import { Server } from 'socket.io';
import { isWalkable, canStepBetween, groundHeight, MOVE_SPEED, SPRINT_SPEED } from '../../shared/movement.js';
import { isSeatReachable } from '../../shared/seats.js';
import { getStadium, STADIUM_BY_ID, type StadiumDefinition, type StadiumLayout } from '../../shared/stadiums.js';
import { nearPubDoor } from '../../shared/cityDistrict.js';
import { getStadiumAtmosphere, PLAZA_STAFF_REACH } from '../../shared/stadiumAtmosphere.js';
import { isPlazaPlace, plazaArrival } from '../../shared/plazaTeleport.js';
import { getMatch } from '../../shared/match.js';
import {
  JUMP_DURATION_MS, CHAT_MAX, EMOTES, NICKNAME_MAX, type ClientToServerEvents, type JoinRequest, type Player,
  type Pose, type ServerToClientEvents, type TravelTarget, type WatchRoom,
} from '../../shared/protocol.js';
import { createHttpServer } from './http.js';
import { createIceServers, RoomVoice } from './voice.js';
import { selectableMatchIds } from '../../shared/venues.js';
import { voiceHeight } from '../../shared/voice.js';
import { chosenEquipment, chosenTeam } from '../../shared/avatarChoice.js';
import { chosenLook, isFur, isHat, lookOf } from '../../shared/avatarLook.js';
import { RoomFootball } from '../../shared/football.js';
import { CHICKEN_MENUS, ORDER_RATE, ORDER_RETENTION_MS, type TableOrder } from '../../shared/venueOrders.js';
import { PubGames } from './pubGames.js';
import { BakGame, type BakRoundSummary } from './bakGame.js';
import { BAK_RIG, bakArrival, bakBallSpot, bakEscape, bakLayout, bakPoles, inBakZone } from '../../shared/bakGame.js';
import { DEMO_ACCESS, MATCHDAY_MOODS, MATCHDAY_PHASES, PUBLIC_ROOM_CAPACITY, RITUAL_DURATION_MS,
  ROOM_VISIBILITIES, SCARF_RAISE_DURATION_MS, SNACK_GIFT_DISTANCE, SNACKS, equipmentForStadium, isMatchdayStadium } from '../../shared/matchday.js';
import { ZoneTracker, zoneAt, type AnalyticsEvent, type AnalyticsParams } from '../../shared/analytics.js';
import type { AnalyticsSink } from './analytics.js';

const jerseys = ['#2a9778', '#e17458', '#507cac', '#b98740', '#966bb2', '#358d99'];

/** Clubs a guest can support in a room: the home and away sides of its match. */
function roomTeams(info: WatchRoom) {
  const match = getMatch(info.matchId);
  return [match.homeClubId, match.awayClubId];
}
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
  /** Halftime 박터트리기 (matchday stadium rooms only). */
  bak?: BakGame;
}

/** What walkers collide with: at halftime a stadium room's 박 stands are out on the pitch. */
function walkingLayout(room: RoomState) {
  return room.bak && room.info.phase === 'halftime' ? bakLayout(room.layout) : room.layout;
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
  /** Receives accepted actions; unset records nothing. */
  analytics?: AnalyticsSink;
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
        if (session.restoreUntil > time) continue;
        room.sessions.delete(key);
        // A fan who dropped out of 박터트리기 keeps their place only while they could still return.
        if (room.bak?.leave(session.player.participantId)) io.to(id).emit('bak', room.bak.state);
      }
      for (const p of room.players.values()) {
        if (p.emote && time - p.emoteAt >= 3000) { p.emote = null; room.dirty = true; }
        if (p.scarfRaisedAt !== undefined && time - p.scarfRaisedAt >= SCARF_RAISE_DURATION_MS) {
          delete p.scarfRaisedAt;
          room.dirty = true;
        }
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
      if (room.bak?.tick(time)) io.to(id).emit('bak', room.bak.state);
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

  /** A new room for a stadium or venue; paired rooms copy the match clock of the room they came from. */
  function createRoom(stadium: StadiumDefinition, info: WatchRoom): RoomState {
    if (isMatchdayStadium(stadium.id) && !info.visibility) Object.assign(info, { visibility: 'private', mood: 'chat', phase: 'pre', phaseChangedAt: now() });
    const created: RoomState = { info, layout: stadium.layout, voice: new RoomVoice(io, iceServers, player => voiceHeight(player, stadium.layout)), players: new Map(),
      sessions: new Map(), nextSlot: 0, emptyUntil: Infinity, dirty: false,
      football: stadium.layout.field ? new RoomFootball(stadium.layout, now()) : undefined,
      ballSentAt: 0, ballRevision: -1, ballImportant: -1, orders: new Map(), emptyTables: new Map(),
      pub: stadium.layout.indoor?.pubGames ? new PubGames(stadium.layout) : undefined };
    if (isMatchdayStadium(stadium.id) && stadium.layout.field) {
      const [home, away] = roomTeams(info);
      created.bak = new BakGame(stadium.layout.field, home, away, {
        onRoundEnd: summary => recordRound(created, summary),
        present: participantId => [...created.players.values()].some(player => player.participantId === participantId),
      });
      created.bak.setOpen(info.phase === 'halftime', now());
    }
    rooms.set(info.id, created);
    return created;
  }
  /**
   * Halftime puts the two 박 stands on the pitch: the football bounces off their poles and is
   * moved to the far half if it is on the near one, and anyone standing on a pole's base is
   * stepped in front of it. Any other phase takes them away again.
   */
  function setBakOut(room: RoomState, out: boolean) {
    const field = room.layout.field;
    if (!room.bak || !field) return;
    room.football?.setPosts(out ? bakPoles(field).map(pole => ({ x: pole.x, z: pole.z, radius: BAK_RIG.baseHalf })) : []);
    if (!out) return;
    const ball = room.football;
    if (ball && ball.state.z > field.centerZ) ball.park(bakBallSpot(field), now(), room.players.values());
    for (const player of room.players.values()) {
      const escape = player.seatId ? undefined : bakEscape(room.layout, player.x, player.z);
      if (!escape) continue;
      Object.assign(player, escape);
      io.to(player.id).emit('corrected', escape);
      room.dirty = true;
    }
  }
  /** Room-level analytics for a participant who may not be the socket handling the event. */
  function recordFor(room: RoomState, participantId: string, event: AnalyticsEvent, params: AnalyticsParams = {}) {
    if (!options.analytics) return;
    try {
      options.analytics({ ...params, event, at: now(), room_id: room.info.id, stadium_id: room.info.stadiumId, participant_id: participantId });
    } catch { /* Logging must never interrupt the room. */ }
  }
  /** One line per participant of a finished 박터트리기 round. */
  function recordRound(room: RoomState, summary: BakRoundSummary) {
    for (const player of summary.players) {
      const opponent = player.side === 'home' ? 'away' : 'home';
      recordFor(room, player.participantId, 'bak_round', { round: summary.round, side: player.side, hits: player.hits,
        throws: player.throws, outcome: summary.winner === null ? 'draw' : summary.winner === player.side ? 'win' : 'lose',
        reason: summary.reason, vs_npc: summary.npcSides.includes(opponent), participants: summary.players.length });
    }
  }
  const liveRoom = (id: string | undefined) => {
    const found = id ? rooms.get(id) : undefined;
    return found && found.emptyUntil > now() ? found : undefined;
  };
  // The pub's match decides the stadium a party marches to; only stadiums with a city have the pub door.
  const stadiumForMatch = (matchId: string) => [...STADIUM_BY_ID.values()]
    .find(stadium => stadium.kind === 'stadium' && stadium.matchId === matchId && stadium.layout.cityDistrict);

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
    // A refused try (not at the door yet) and the real move fit in one window; a burst does not.
    const canTravel = withinRate(3, 3000);
    // Two hub jumps in a row (a place, then a change of mind) are fine; a stream of them is not.
    const canTeleport = withinRate(2, 3000);
    let credit = maxCredit;
    let lastMove = performance.now();
    let lastAcceptedMove = lastMove;
    let ownKey: string | undefined;
    let room: RoomState | undefined;
    // This legal, server-validated pose also becomes the restore position after disconnect.
    let standingPose: Pose | null = null;
    const canClock = withinRate(8, 1000);
    const canChangeTeam = withinRate(4, 2000);
    const canChangeLook = withinRate(4, 2000);
    // Joining or leaving 박터트리기; throws also wait out a cooldown that the game checks.
    const canBak = withinRate(6, 2000);
    const canThrow = withinRate(4, 1000);
    const notice = (message: string) => { if (canNotify()) socket.emit('notice', message); };
    // A visit is one socket's stay in a room; a resumed session starts a new one marked returning.
    const zones = new ZoneTracker();
    let visitStart = 0;
    const record = (event: AnalyticsEvent, params: AnalyticsParams = {}) => {
      const player = room?.players.get(socket.id);
      if (!options.analytics || !room || !player) return;
      try {
        options.analytics({ ...params, event, at: now(), room_id: room.info.id, stadium_id: room.info.stadiumId,
          participant_id: player.participantId });
      } catch { /* Logging must never interrupt the room. */ }
    };
    const recordZones = (at: number, flush = false) => {
      const player = room?.players.get(socket.id);
      if (!options.analytics || !room || !player) return;
      const changes = flush ? zones.flush(at) : zones.update(zoneAt(room.layout, player.x, player.z), at);
      for (const change of changes) {
        if (change.type === 'enter') record('zone_enter', { zone: change.zone });
        else record('zone_exit', { zone: change.zone, dwell_ms: change.dwellMs });
      }
    };
    const leave = (canRestore: boolean) => {
      if (!room || !ownKey) return;
      recordZones(now(), true);
      record('room_leave', { session_ms: Math.max(0, now() - visitStart), reason: canRestore ? 'disconnect' : 'leave' });
      // A darts player who leaves stops the game for both; the rest of the pub state stays.
      const leaving = room.players.get(socket.id);
      if (leaving && room.pub?.dartsLeave(leaving.participantId, now())) io.to(room.info.id).emit('pub', room.pub.state);
      // Leaving for good ends their 박터트리기 place; a dropped connection keeps it until the session expires.
      if (leaving && !canRestore && room.bak?.leave(leaving.participantId)) io.to(room.info.id).emit('bak', room.bak.state);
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
      let created = false;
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
        room = createRoom(stadium, info);
        created = true;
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
        player = { ...returning, id: socket.id, jumpAt: null, emote: null, emoteAt: 0, scarfRaisedAt: undefined };
      } else {
        const slot = room.nextSlot++;
        const start = request.direct === true ? terraceSpawn(room, slot) : room.layout.spawnPosition(slot);
        const yaw = request.direct && room.info.stadiumId !== 'north-end'
          ? Math.atan2(room.layout.board.x - start.x, room.layout.board.z - start.z) : Math.PI;
        // New guests wear the team picked in the entry locker, or the home side by default;
        // the slot colour remains for the participant list and for guests who choose no team.
        player = { id: socket.id, participantId: randomUUID(), nickname, ...start, yaw, jumpAt: null, seatId: null,
          color: jerseys[slot % jerseys.length], emote: null, emoteAt: 0, team: chosenTeam(request.team, roomTeams(room.info)),
          look: chosenLook(request.look) };
        if (isMatchdayStadium(room.info.stadiumId)) Object.assign(player, {
          equipment: chosenEquipment(request.equipment, room.info.stadiumId), snack: null, access: request.access ?? 'sports-pass',
        });
        if (room.pub) player.carry = null;
      }
      admit(room, player, returning && request.resumeKey ? request.resumeKey : randomUUID());
      visitStart = now();
      record('room_join', { created, returning: returning !== undefined, invited: request.roomId !== undefined,
        direct: request.direct === true, visibility: room.info.visibility, mood: room.info.mood, access: player.access });
      recordZones(visitStart);
      // A guest arriving by invitation after the party moved on is offered to follow it.
      const paired = liveRoom(room.pub ? room.info.stadiumRoomId : room.info.pubRoomId);
      const ahead = paired ? [...paired.players.values()][0] : undefined;
      if (ahead) socket.emit('travelled', { participantId: ahead.participantId, nickname: ahead.nickname }, room.pub ? 'stadium' : 'pub');
    });
    // Seat the guest in `target` (a new admission, a resumed session or a move between paired rooms).
    function admit(target: RoomState, player: Player, key: string) {
      room = target;
      // A restored standing position may lie on a 박 pole that went up while the guest was away.
      const escape = !player.seatId && target.bak && target.info.phase === 'halftime' ? bakEscape(target.layout, player.x, player.z) : undefined;
      if (escape) Object.assign(player, escape);
      // Matchday rooms and the pub (its halftime quiz) remember who created the room.
      if ((isMatchdayStadium(target.info.stadiumId) || target.pub) && !target.info.hostParticipantId) {
        target.info.hostParticipantId = player.participantId;
      }
      target.players.set(socket.id, player);
      ownKey = key;
      target.sessions.set(ownKey, { player, restoreUntil: Infinity });
      target.emptyUntil = Infinity;
      credit = maxCredit;
      lastMove = performance.now();
      lastAcceptedMove = lastMove;
      void socket.join(target.info.id);
      socket.emit('joined', player, ownKey, target.info, now());
      socket.emit('players', [...target.players.values()]);
      if (target.football) socket.emit('ball', target.football.snapshot(target.info.id, now()));
      if (target.layout.indoor?.tableOrders) socket.emit('tables', [...target.orders.values()]);
      if (target.pub) socket.emit('pub', target.pub.state);
      if (target.bak) socket.emit('bak', target.bak.state);
      target.dirty = true;
    }
    /** Put a guest somewhere the server chose (a hub place, a 박 line), standing. */
    function placeAt(target: RoomState, player: Player, arrival: Pose) {
      standingPose = null;
      Object.assign(player, arrival, { seatId: null });
      target.voice.updatePosition(player, target.players);
      socket.emit('corrected', arrival);
      // Walking resumes from the arrival with a fresh allowance, as after standing up.
      credit = maxCredit;
      lastMove = performance.now();
      lastAcceptedMove = lastMove;
      target.dirty = true;
    }
    /**
     * Go to the paired pub (from a stadium city's pub door) or march back to the stadium
     * (from the pub's street). Once someone from the party is in the paired room, the rest
     * may follow from wherever they are. The participant ID, name and colour carry over.
     */
    socket.on('travel', (to: TravelTarget) => {
      const player = room?.players.get(socket.id);
      if (!room || !player || (to !== 'pub' && to !== 'stadium') || !canTravel()) return;
      const from = room;
      const district = from.layout.cityDistrict;
      const linked = liveRoom(to === 'pub' ? from.info.pubRoomId : from.info.stadiumRoomId);
      const following = Boolean(linked?.players.size);
      let destination: StadiumDefinition | undefined;
      if (to === 'pub') {
        if (!district) return;
        if (!following && (player.seatId || !nearPubDoor(district, player.x, player.z))) {
          notice('도시 광장의 The Corner Flag 문 앞에서 들어갈 수 있어요.'); return;
        }
        destination = STADIUM_BY_ID.get('corner-flag');
      } else {
        if (!from.pub) return;
        const indoor = from.layout.indoor!;
        const outside = player.z > indoor.room.maxZ + indoor.wall;
        if (!following && (player.seatId || !outside)) { notice('펍 밖 거리로 나가서 경기장으로 행진할 수 있어요.'); return; }
        destination = stadiumForMatch(from.info.matchId);
      }
      if (!destination) return;
      let target = linked;
      if (!target) {
        if (options.maxRooms !== undefined && liveRoomCount() >= options.maxRooms) {
          notice('지금은 새 관람방을 열 수 없어요. 잠시 후 다시 시도해 주세요.'); return;
        }
        // The paired room shows the same match from the same moment, with the same host.
        target = createRoom(destination, { id: randomUUID(), stadiumId: destination.id, matchId: from.info.matchId,
          startedAt: from.info.startedAt, hostParticipantId: from.info.hostParticipantId });
      }
      if (target.info.visibility === 'public' && target.players.size >= PUBLIC_ROOM_CAPACITY) {
        notice('그 모임은 6명이 모두 모였어요.'); return;
      }
      if (to === 'pub') { from.info.pubRoomId = target.info.id; target.info.stadiumRoomId = from.info.id; }
      else { from.info.stadiumRoomId = target.info.id; target.info.pubRoomId = from.info.id; }
      // Arrive standing: inside the pub door, or in front of the city's pub door facing the square.
      const slot = target.nextSlot++;
      const door = target.layout.cityDistrict?.pubDoor.door;
      const arrival = door
        ? { x: door.x - Math.floor((slot % 8) / 4) * 0.8, z: door.z + ((slot % 4) - 1.5) * 0.8, yaw: door.yaw }
        : { ...target.layout.spawnPosition(slot), yaw: Math.PI };
      const moved: Player = { ...player, ...arrival, seatId: null, jumpAt: null, emote: null, emoteAt: 0, scarfRaisedAt: undefined,
        carry: target.pub ? player.carry ?? null : undefined };
      const traveller = { participantId: player.participantId, nickname: player.nickname };
      leave(false);
      standingPose = null;
      io.to(from.info.id).emit('roomUpdated', from.info);
      io.to(from.info.id).emit('travelled', traveller, to);
      admit(target, moved, randomUUID());
      visitStart = now();
      record('room_join', { created: !linked, returning: false, invited: false, direct: false, travelled: to,
        visibility: target.info.visibility, mood: target.info.mood, access: moved.access });
      recordZones(visitStart);
      io.to(target.info.id).emit('roomUpdated', target.info);
    });
    /**
     * Matchday hub: go straight to one of the square's places. Only the place is sent; the
     * spot comes from shared/plazaTeleport.ts. A seated fan stands up as part of the jump.
     */
    socket.on('teleport', place => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId)) return;
      if (!isPlazaPlace(place)) { notice('광장 안내 카드에서 장소를 다시 골라 주세요.'); return; }
      if (!canTeleport()) { notice('잠시 후 다시 이동해 주세요.'); return; }
      const others = [...room.players.values()].filter(other => other.id !== player.id);
      const arrival = plazaArrival(room.info.stadiumId, place, room.layout, others);
      if (!arrival) { notice('지금은 그곳으로 바로 갈 수 없어요. 걸어서 가 주세요.'); return; }
      placeAt(room, player, arrival);
      record('teleport', { target: place });
      recordZones(now());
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
      record(enabled ? 'voice_on' : 'voice_off');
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
      record('jump');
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
      record('seat_sit');
      recordZones(now());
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
      record('seat_stand');
      recordZones(now());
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
      if (distance > credit || !validPath(player, pose, distance, walkingLayout(room))) { correct(); return; }
      credit -= distance;
      room.football?.touch(player, player, pose, (moveTime - lastAcceptedMove) / 1000, speed, now());
      lastAcceptedMove = moveTime;
      player.x = pose.x;
      player.z = pose.z;
      player.yaw = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
      room.voice.updatePosition(player, room.players);
      room.dirty = true;
      recordZones(now());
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
      record('chat_send');
    });
    socket.on('emote', emote => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !canEmote() || !EMOTES.includes(emote)) return;
      player.emote = emote;
      player.emoteAt = now();
      room.dirty = true;
      record('emote', { emote });
    });
    socket.on('equip', equipment => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !isMatchdayStadium(room.info.stadiumId) || !canMatchday()) return;
      if (equipment !== null && !equipmentForStadium(room.info.stadiumId).includes(equipment)) {
        notice('이 구장의 팀 소품에서 다시 선택해 주세요.'); return;
      }
      player.equipment = equipment;
      room.dirty = true;
      record('equip', { item: equipment ?? 'none' });
    });
    socket.on('team', clubId => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !canChangeTeam()) return;
      if (clubId !== null && !roomTeams(room.info).includes(clubId)) {
        notice('이 경기의 두 팀 중에서 응원 팀을 골라 주세요.'); return;
      }
      player.team = clubId;
      room.dirty = true;
      record('team_select', { club_id: clubId ?? 'none' });
      if (room.bak?.teamChanged(player)) io.to(room.info.id).emit('bak', room.bak.state);
    });
    socket.on('look', look => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !canChangeLook()) return;
      // Each part sent must be known; a part left out keeps its current value.
      const known = look && typeof look === 'object' && (look.fur !== undefined || look.hat !== undefined)
        && (look.fur === undefined || isFur(look.fur)) && (look.hat === undefined || isHat(look.hat));
      if (!known) { notice('털색과 모자 목록에서 다시 골라 주세요.'); return; }
      const current = lookOf(player);
      player.look = { fur: look.fur ?? current.fur, hat: look.hat ?? current.hat };
      room.dirty = true;
      record('look_select', { ...player.look });
    });
    socket.on('snackTake', snack => {
      const player = room?.players.get(socket.id);
      // The chicken shop hands a take-away box over its counter; other snacks belong to the stadium squares.
      const takeAway = snack === 'chicken' && Boolean(room?.layout.indoor?.tableOrders);
      if (!room || !player || !(isMatchdayStadium(room.info.stadiumId) || takeAway) || !canMatchday()) return;
      if (!SNACKS.includes(snack)) { notice('가상 간식 메뉴에서 선택해 주세요.'); return; }
      player.snack = snack;
      room.dirty = true;
      record('snack_take', { snack });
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
      record('snack_give', { snack: friend.snack });
    });
    socket.on('raiseScarf', () => {
      const player = room?.players.get(socket.id);
      if (!room || !player || !canMatchday()) return;
      const gallery = getStadiumAtmosphere(room.info.stadiumId)?.staff.find(staff => staff.role === 'club');
      if (!gallery) return;
      if (Math.hypot(player.x - gallery.x, player.z - gallery.z) > PLAZA_STAFF_REACH) {
        notice('구단 이야기 NPC에게 조금 더 가까이 가 주세요.'); return;
      }
      const at = now();
      if (player.scarfRaisedAt !== undefined && at - player.scarfRaisedAt < SCARF_RAISE_DURATION_MS) return;
      player.scarfRaisedAt = at;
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
      const ongoing = room.info.ritualAt !== undefined && at - room.info.ritualAt < RITUAL_DURATION_MS;
      record('ritual', { started: !ongoing });
      if (ongoing) return;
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
      record('phase_change', { phase });
      // Presentation phases never change the shared video clock or fabricate a live feed.
      io.to(room.info.id).emit('roomUpdated', room.info);
      // 박터트리기 belongs to halftime: it opens there and any other phase drops the round in play.
      if (room.bak?.setOpen(phase === 'halftime', now())) {
        setBakOut(room, phase === 'halftime');
        io.to(room.info.id).emit('bak', room.bak.state);
      }
    });
    /**
     * 박터트리기: joining puts the fan on a free spot of their side's line (unless already in
     * that throwing area). A fan who supports neither club picks a side and wears its kit.
     */
    socket.on('bakJoin', requested => {
      const player = room?.players.get(socket.id);
      if (!room?.bak || !player || !canBak()) return;
      const side = room.bak.sideFor(player, requested);
      const result = room.bak.join(player, side, now());
      if (typeof result === 'string' || !side) { notice(typeof result === 'string' ? result : '응원할 팀을 골라 참가해 주세요.'); return; }
      const clubId = room.bak.state.teams[side].clubId;
      if (player.team !== clubId) {
        player.team = clubId;
        room.dirty = true;
        record('team_select', { club_id: clubId });
      }
      if (result) {
        io.to(room.info.id).emit('bak', room.bak.state);
        record('bak_join', { side });
      }
      if (!player.seatId && inBakZone(room.layout.field!, side, player.x, player.z)) return;
      const others = [...room.players.values()].filter(other => other.id !== player.id);
      const arrival = bakArrival(room.layout, side, others);
      if (!arrival) return;
      placeAt(room, player, arrival);
      recordZones(now());
    });
    socket.on('bakThrow', at => {
      const player = room?.players.get(socket.id);
      if (!room?.bak || !player || !canThrow()) return;
      // Accepted throws are sent with the room's next tick; only refusals answer at once.
      const result = room.bak.throw(player, at, now());
      if (typeof result === 'string') notice(result);
    });
    socket.on('bakLeave', () => {
      const player = room?.players.get(socket.id);
      if (!room?.bak || !player || !canBak()) return;
      if (room.bak.leave(player.participantId)) io.to(room.info.id).emit('bak', room.bak.state);
    });
  });
  return {
    http, io,
    close: () => new Promise<void>(resolve => { clearInterval(timer); clearInterval(physicsTimer); io.close(() => resolve()); }),
  };
}
