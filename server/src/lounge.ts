import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { performance } from 'node:perf_hooks';
import { Server } from 'socket.io';
import { isWalkable, MOVE_SPEED, spawnPosition } from '../../shared/movement.js';
import {
  CHAT_MAX, EMOTES, NICKNAME_MAX, type ClientToServerEvents, type Player,
  type Pose, type ServerToClientEvents,
} from '../../shared/protocol.js';
import { createHttpServer } from './http.js';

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

function validPath(from: Pose, to: Pose, distance: number) {
  const steps = Math.max(1, Math.ceil(distance / 0.1));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isWalkable(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t)) return false;
  }
  return true;
}

export function createLounge(options: { clientOrigins?: string[] } = {}) {
  const http = createHttpServer();
  const origins = new Set(options.clientOrigins ?? []);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    allowRequest: (request, done) => done(null, allowedOrigin(request, origins)),
    cors: { origin: origins.size ? [...origins] : false },
    maxHttpBufferSize: 8_192,
    serveClient: false,
  });
  const players = new Map<string, Player>();
  // Only the owning tab receives this key. Rejoin can replace a half-open socket
  // immediately instead of displaying two avatars until its heartbeat times out.
  const owners = new Map<string, string>();
  let dirty = false;
  let nextSlot = 0;
  // Batch movement from all clients; a quiet room sends no periodic snapshots.
  const timer = setInterval(() => {
    for (const p of players.values()) {
      if (p.emote && Date.now() - p.emoteAt >= 3000) { p.emote = null; dirty = true; }
    }
    if (dirty) { io.emit('players', [...players.values()]); dirty = false; }
  }, 100);
  timer.unref();

  io.on('connection', socket => {
    const canJoin = withinRate(4, 3000);
    const canChat = withinRate(3, 1000);
    const canEmote = withinRate(2, 1000);
    const canMove = withinRate(24, 1000);
    const canNotify = withinRate(3, 1000);
    let credit = maxCredit;
    let lastMove = performance.now();
    let ownKey: string | undefined;
    const notice = (message: string) => { if (canNotify()) socket.emit('notice', message); };
    const leave = () => {
      if (players.delete(socket.id)) dirty = true;
      if (ownKey) owners.delete(ownKey);
      ownKey = undefined;
      void socket.leave('lounge');
    };
    socket.emit('players', [...players.values()]);
    socket.on('join', (raw, resumeKey) => {
      if (!canJoin()) { socket.emit('notice', '잠시 후 다시 입장해 주세요.'); return; }
      const nickname = cleanText(raw, NICKNAME_MAX);
      if (!nickname || /[<>]/u.test(nickname)) {
        socket.emit('notice', '닉네임은 1~16자로 입력하고 꺾쇠와 제어 문자는 빼 주세요.');
        return;
      }
      const current = players.get(socket.id);
      if (current && ownKey) { socket.emit('joined', current, ownKey); return; }
      const previous = typeof resumeKey === 'string' ? owners.get(resumeKey) : undefined;
      if (previous) io.sockets.sockets.get(previous)?.disconnect(true);
      const slot = nextSlot++;
      const player: Player = {
        id: socket.id, nickname, ...spawnPosition(slot), yaw: Math.PI,
        color: jerseys[slot % jerseys.length], emote: null, emoteAt: 0,
      };
      players.set(socket.id, player);
      ownKey = randomUUID();
      owners.set(ownKey, socket.id);
      credit = maxCredit;
      lastMove = performance.now();
      void socket.join('lounge');
      socket.emit('joined', player, ownKey);
      dirty = true;
    });
    socket.on('leave', leave);
    socket.on('disconnect', leave);
    socket.on('move', pose => {
      const player = players.get(socket.id);
      if (!player || !canMove()) return;
      const correct = () => socket.emit('corrected', { x: player.x, z: player.z, yaw: player.yaw });
      if (!pose || !Number.isFinite(pose.x) || !Number.isFinite(pose.z) || !Number.isFinite(pose.yaw)) {
        correct(); return;
      }
      // Distance credit absorbs short network bursts while limiting sustained speed.
      const now = performance.now();
      credit = Math.min(maxCredit, credit + MOVE_SPEED * (now - lastMove) / 1000);
      lastMove = now;
      const distance = Math.hypot(pose.x - player.x, pose.z - player.z);
      if (distance > credit || !validPath(player, pose, distance)) { correct(); return; }
      credit -= distance;
      player.x = pose.x;
      player.z = pose.z;
      player.yaw = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
      dirty = true;
    });
    socket.on('chat', raw => {
      const player = players.get(socket.id);
      if (!player) return;
      if (!canChat()) { notice('메시지를 너무 빠르게 보냈어요. 잠시 후 다시 보내 주세요.'); return; }
      const text = cleanText(raw, CHAT_MAX);
      if (!text) { notice('메시지는 1~240자로 입력해 주세요.'); return; }
      io.to('lounge').emit('message', {
        id: randomUUID(), playerId: player.id, nickname: player.nickname, text, at: Date.now(),
      });
    });
    socket.on('emote', emote => {
      const player = players.get(socket.id);
      if (!player || !canEmote() || !EMOTES.includes(emote)) return;
      player.emote = emote;
      player.emoteAt = Date.now();
      dirty = true;
    });
  });
  return {
    http, io,
    close: () => new Promise<void>(resolve => { clearInterval(timer); io.close(() => resolve()); }),
  };
}
