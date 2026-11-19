import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { io } from 'socket.io-client';

const execute = promisify(execFile);
const image = process.argv[2] || 'sportverse:local';
const containerName = `sportverse-smoke-${process.pid}-${randomUUID().slice(0, 8)}`;
const sockets = [];
let containerId;
let address;

async function docker(...args) {
  const { stdout } = await execute('docker', args, { timeout: 60_000, maxBuffer: 2 * 1024 * 1024 });
  return stdout.trim();
}

async function until(check, label, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await check()) return;
    await delay(100);
  }
  throw new Error(`Timed out: ${label}`);
}

async function request(path, options = {}) {
  return fetch(new URL(path, address), { ...options, signal: AbortSignal.timeout(5_000) });
}

function nextEvent(socket, event, timeout = 10_000) {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      socket.off(event, received);
      socket.off('connect_error', failed);
    };
    const received = (...args) => { cleanup(); resolve(args); };
    const failed = error => { cleanup(); reject(error); };
    const timer = setTimeout(() => failed(new Error(`Timed out: ${event}`)), timeout);
    socket.once(event, received);
    socket.once('connect_error', failed);
  });
}

async function enter(nickname, transport, roomId, resumeKey) {
  const socket = io(address, {
    autoConnect: false, forceNew: true, reconnection: false,
    transports: [transport], extraHeaders: { Origin: address }, timeout: 5_000,
  });
  sockets.push(socket);
  const client = { socket, players: [] };
  socket.on('players', players => { client.players = players; });
  const joined = nextEvent(socket, 'joined');
  socket.connect();
  socket.emit('join', { nickname, stadiumId: 'anfield', roomId, resumeKey });
  const [player, key, room] = await joined;
  return Object.assign(client, { player, key, room });
}

async function chat(sender, recipient, text) {
  const received = Promise.all([
    nextEvent(sender.socket, 'message'), nextEvent(recipient.socket, 'message'),
  ]);
  sender.socket.emit('chat', text);
  for (const [message] of await received) {
    assert.equal(message.text, text);
    assert.equal(message.playerId, sender.player.id);
  }
}

try {
  containerId = await docker('run', '--detach', '--name', containerName,
    '--publish', '127.0.0.1::3001', image);
  assert.match(containerId, /^[a-f0-9]{64}$/);
  const port = await docker('port', containerId, '3001/tcp');
  assert.match(port, /^127\.0\.0\.1:\d+$/);
  address = `http://${port}`;
  assert.equal(await docker('inspect', '--format', '{{.Config.User}}', containerId), 'node');
  await until(async () => {
    try { return (await request('/health')).ok; } catch { return false; }
  }, 'HTTP health');
  assert.deepEqual(await (await request('/health')).json(), { status: 'ok' });
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const html = await page.text();
  const script = html.match(/<script\b[^>]*\bsrc="([^"]+\.js)"/);
  assert.ok(script, 'Built HTML must reference a JavaScript bundle');
  assert.ok(script[1].startsWith('/assets/'), 'Bundle must use the container origin');
  const bundle = await request(script[1]);
  assert.equal(bundle.status, 200);
  assert.match(bundle.headers.get('content-type'), /javascript/);
  assert.ok((await bundle.arrayBuffer()).byteLength > 0);
  for (const stadium of ['anfield', 'tottenham']) {
    const video = await request(`/media/${stadium}-demo.mp4`, { headers: { Range: 'bytes=0-1023' } });
    assert.equal(video.status, 206);
    assert.match(video.headers.get('content-type'), /video\/mp4/);
    assert.match(video.headers.get('content-range'), /^bytes 0-1023\/\d+$/);
    assert.equal((await video.arrayBuffer()).byteLength, 1024);
  }
  const host = await enter('도커검사A', 'websocket');
  const guest = await enter('도커검사B', 'polling', host.room.id);
  assert.equal(host.room.stadiumId, 'anfield');
  assert.deepEqual(guest.room, host.room);
  assert.deepEqual(await (await request(`/api/rooms/${host.room.id}`)).json(), host.room);
  await until(() => host.players.length === 2 && guest.players.length === 2, 'two participants');
  await chat(host, guest, '컨테이너에서 함께 관람');
  await chat(guest, host, '응답 확인');
  guest.socket.disconnect();
  await until(() => host.players.length === 1, 'guest disconnect');
  const returned = await enter('도커검사B', 'websocket', host.room.id, guest.key);
  assert.equal(returned.player.participantId, guest.player.participantId);
  assert.notEqual(returned.player.id, guest.player.id);
  assert.equal(returned.key, guest.key);
  assert.deepEqual(returned.room, host.room);
  await until(() => host.players.length === 2 && returned.players.length === 2, 'resumed participant');
  assert.equal(new Set(host.players.map(player => player.participantId)).size, 2);
  await chat(returned, host, '재접속 확인');
  await until(async () => await docker('inspect', '--format', '{{.State.Health.Status}}', containerId) === 'healthy',
    'Docker healthcheck', 45_000);
  const disconnected = Promise.all([nextEvent(host.socket, 'disconnect'), nextEvent(returned.socket, 'disconnect')]);
  await Promise.all([docker('stop', '--time', '10', containerId), disconnected]);
  const state = JSON.parse(await docker('inspect', '--format', '{{json .State}}', containerId));
  assert.equal(state.Status, 'exited');
  assert.equal(state.ExitCode, 0);
  assert.equal(state.OOMKilled, false);
  console.log(JSON.stringify({ image, result: 'passed', checks: [
    'non-root', 'health', 'html-and-js', 'video-range', 'websocket-and-polling',
    'two-participants', 'bidirectional-chat', 'resume-identity', 'docker-healthcheck', 'sigterm-exit',
  ] }, null, 2));
} catch (error) {
  if (containerId && /^[a-f0-9]{64}$/.test(containerId)) {
    try { console.error(await docker('logs', '--tail', '30', containerId)); } catch { /* Preserve the original failure. */ }
  }
  console.error(error);
  process.exitCode = 1;
} finally {
  for (const socket of sockets) socket.disconnect();
  if (containerId && /^[a-f0-9]{64}$/.test(containerId)) {
    await docker('rm', '--force', containerId);
  }
}
