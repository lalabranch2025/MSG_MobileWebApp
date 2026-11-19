import { io } from 'socket.io-client';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';

const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, i, all) =>
  value.startsWith('--') ? [...pairs, [value.slice(2), all[i + 1]]] : pairs, []));
const appDir = resolve(args['app-dir'] || '.');
const { getStadium } = await import(pathToFileURL(resolve(appDir, 'dist/shared/stadiums.js')).href);
const { moveWithinWorld } = await import(pathToFileURL(resolve(appDir, 'dist/shared/movement.js')).href);
const layout = getStadium(args.stadium).layout;
const count = Number(args.count || 0);
const bots = [];
const stats = { sent: 0, corrected: 0, rosterPackets: 0, rosterBytes: 0, maxRoster: 0 };
const started = process.hrtime.bigint();
const cpu = process.cpuUsage();
for (let index = 0; index < count; index++) {
  const socket = io(args.url, { autoConnect: false, reconnection: false, transports: ['websocket'] });
  const bot = { socket, pose: null, phase: index % 20 };
  socket.on('corrected', pose => { bot.pose = pose; stats.corrected++; });
  if (index === 0) socket.on('players', roster => {
    stats.rosterPackets++; stats.rosterBytes += Buffer.byteLength(JSON.stringify(roster));
    stats.maxRoster = Math.max(stats.maxRoster, roster.length);
  });
  await new Promise((yes, no) => {
    const timer = setTimeout(() => no(new Error('Bot join timed out')), 10_000);
    socket.once('joined', player => { clearTimeout(timer); bot.pose = player; yes(); });
    socket.once('connect_error', error => { clearTimeout(timer); no(error); });
    socket.once('connect', () => socket.emit('join', { nickname: '측정봇' + index, roomId: args.room, direct: true }));
    socket.connect();
  });
  bots.push(bot);
}
let ticks = 0;
const timer = setInterval(() => {
  ticks++;
  for (const bot of bots) {
    const direction = ((ticks + bot.phase) % 20) < 10 ? 1 : -1;
    const next = moveWithinWorld(bot.pose.x, bot.pose.z, 0, direction * 0.10, layout);
    bot.pose = { ...next, yaw: direction > 0 ? 0 : Math.PI };
    bot.socket.emit('move', bot.pose); stats.sent++;
  }
}, 100);
console.log(JSON.stringify({ ready: true, count, stadium: args.stadium, cadenceHz: 10, voice: false }));
let stopped = false;
function stop() {
  if (stopped) return; stopped = true; clearInterval(timer);
  for (const { socket } of bots) { socket.emit('leave'); socket.disconnect(); }
  console.log(JSON.stringify({ ...stats, ticks, durationSeconds: Number(process.hrtime.bigint() - started) / 1e9, cpuMicroseconds: process.cpuUsage(cpu) }));
  process.exit(0);
}
createInterface({ input: process.stdin }).on('line', stop);
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
