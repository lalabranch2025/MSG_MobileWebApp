/**
 * Isolated production benchmark. One real browser + stationary Socket.IO guests;
 * no position overrides, private app hooks, microphone, or performance promises.
 * Run after building the requested --app-dir, with no other GPU tests running.
 */
import { chromium } from '@playwright/test';
import { io } from 'socket.io-client';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { createServer } from 'node:net';
import { cpus, platform } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const options = {};
for (let index = 2; index < process.argv.length; index++) {
  const key = process.argv[index];
  if (key === '--help') {
    console.log('node scripts/benchmark-matchday.mjs --label NAME [--app-dir DIR] [--quality auto|low] [--seconds 15] [--counts 1,6,20] [--stadiums anfield,old-trafford,tottenham,emirates] [--devices pc,mobile] [--port 4324] [--chrome PATH] [--furs same|mixed] [--hats none|mixed]');
    process.exit(0);
  }
  if (!key.startsWith('--') || !process.argv[index + 1] || process.argv[index + 1].startsWith('--')) throw new Error('Expected --option value: ' + key);
  options[key.slice(2)] = process.argv[++index];
}
const supported = new Set(['app-dir', 'label', 'quality', 'seconds', 'counts', 'stadiums', 'devices', 'port', 'chrome', 'furs', 'hats']);
for (const key of Object.keys(options)) if (!supported.has(key)) throw new Error('Unknown option: --' + key);
const label = options.label;
if (!label || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(label)) throw new Error('--label must start with a letter/number and use letters, numbers, dots, underscores or hyphens.');
const appDir = resolve(options['app-dir'] || root);
const quality = options.quality || 'auto';
const seconds = Number(options.seconds || 15);
const counts = (options.counts || '1,6,20').split(',').map(Number);
const stadiums = (options.stadiums || 'anfield,old-trafford').split(',');
const devices = (options.devices || 'pc').split(',');
const port = Number(options.port || 4324);
// mixed: bots cycle through the six locker fur colours (one avatar batch per kit and fur).
const furs = options.furs || 'same';
const FUR_CYCLE = ['honey', 'cocoa', 'cream', 'grey', 'chocolate', 'cinnamon'];
if (!['same', 'mixed'].includes(furs)) throw new Error('--furs must be same or mixed.');
// mixed: bots cycle through no hat and the three locker hats (one hat batch per style and club).
const hats = options.hats || 'none';
const HAT_CYCLE = ['none', 'cap', 'beanie', 'bucket'];
if (!['none', 'mixed'].includes(hats)) throw new Error('--hats must be none or mixed.');
if (!['auto', 'low'].includes(quality)) throw new Error('--quality must be auto or low.');
if (!Number.isFinite(seconds) || seconds < 5 || seconds > 120) throw new Error('--seconds must be between 5 and 120.');
if (counts.some(value => !Number.isInteger(value) || value < 1 || value > 100)) throw new Error('--counts must contain integers from 1 to 100.');
const STADIUM_IDS = ['anfield', 'old-trafford', 'tottenham', 'emirates'];
if (stadiums.some(value => !STADIUM_IDS.includes(value))) throw new Error('--stadiums supports ' + STADIUM_IDS.join(',') + '.');
if (devices.some(value => !['pc', 'mobile'].includes(value))) throw new Error('--devices supports pc,mobile.');
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid --port.');
const chrome = options.chrome || process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const output = resolve(root, '.cache/matchday-performance', label);
const url = 'http://127.0.0.1:' + port;
const serverEntry = resolve(appDir, 'dist/server/src/start.js');
await access(serverEntry);
await access(chrome);
const clientIndex = await readFile(resolve(appDir, 'client/dist/index.html'));
await mkdir(output, { recursive: true });

function json(name, value) { return writeFile(resolve(output, name), JSON.stringify(value, null, 2) + '\n', 'utf8'); }
function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}
async function requireUnusedPort() {
  await new Promise((resolvePromise, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(port, '127.0.0.1', () => probe.close(error => error ? reject(error) : resolvePromise()));
  });
}
function healthy() {
  return new Promise(resolvePromise => {
    const request = get(url + '/health', response => { response.resume(); resolvePromise(response.statusCode === 200); });
    request.setTimeout(1000, () => request.destroy());
    request.on('error', () => resolvePromise(false));
  });
}
function instrument() {
  const state = { active: false, frames: [], samples: [], longTasks: [], last: 0, previousVideoTime: null, videoAdvanced: 0 };
  window.__matchdayBenchmark = state;
  if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
    new PerformanceObserver(list => {
      if (state.active) for (const entry of list.getEntries()) state.longTasks.push({ start: entry.startTime, duration: entry.duration });
    }).observe({ type: 'longtask', buffered: false });
  }
  function frame(now) {
    if (state.active && state.last) state.frames.push(now - state.last);
    state.last = now;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(() => {
    if (!state.active) return;
    const canvas = document.querySelector('canvas'), video = document.querySelector('video');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (video && state.previousVideoTime !== null) {
      let advance = video.currentTime - state.previousVideoTime;
      if (Number.isFinite(video.duration) && video.duration > 0) {
        if (advance < -video.duration / 2) advance += video.duration;
        else if (advance > video.duration / 2) advance -= video.duration;
      }
      state.videoAdvanced += advance;
    }
    state.previousVideoTime = video?.currentTime ?? null;
    state.samples.push({ time: performance.now(), drawCalls: Number(canvas.dataset.drawCalls), triangles: Number(canvas.dataset.triangles),
      appFrameMs: Number(canvas.dataset.frameMs), dpr: canvas.width / rect.width,
      crowdQuality: canvas.dataset.crowdQuality ?? 'unavailable', crowdNear: Number(canvas.dataset.crowdNear ?? 0), crowdFar: Number(canvas.dataset.crowdFar ?? 0),
      participantLabels: document.querySelectorAll('[data-self]').length,
      viewport: { width: innerWidth, height: innerHeight, scrollY, canvas: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } },
      video: video ? { time: video.currentTime, paused: video.paused, readyState: video.readyState, error: video.error?.message ?? null } : null });
  }, 500);
}
function readState() {
  const canvas = document.querySelector('canvas'), video = document.querySelector('video'), self = document.querySelector('[data-self="true"]');
  if (!canvas) throw new Error('No game canvas.');
  const rect = canvas.getBoundingClientRect();
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) throw new Error('No WebGL context.');
  const extension = gl.getExtension('WEBGL_debug_renderer_info');
  const videoQuality = video?.getVideoPlaybackQuality?.();
  return { url: location.href, canvas: { width: canvas.width, height: canvas.height, ...canvas.dataset },
    viewport: { width: innerWidth, height: innerHeight, scrollY, canvas: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height } },
    renderer: gl.getParameter(extension ? extension.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    vendor: gl.getParameter(extension ? extension.UNMASKED_VENDOR_WEBGL : gl.VENDOR),
    dpr: canvas.width / rect.width, participantLabels: document.querySelectorAll('[data-self]').length,
    pose: self ? { x: Number(self.dataset.x), y: Number(self.dataset.y), z: Number(self.dataset.z), seat: self.dataset.seatId } : null,
    video: video ? { time: video.currentTime, duration: video.duration, paused: video.paused, readyState: video.readyState,
      error: video.error?.message ?? null, totalFrames: videoQuality?.totalVideoFrames, droppedFrames: videoQuality?.droppedVideoFrames } : null };
}
function requireVisibleViewport(viewport, initial) {
  const rect = viewport.canvas;
  if (!(rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.top >= -1 && rect.right <= viewport.width + 1 && rect.bottom <= viewport.height + 1)) {
    throw new Error('Canvas is clipped: ' + JSON.stringify(viewport));
  }
  if (initial && ['left', 'top', 'width', 'height'].some(key => Math.abs(rect[key] - initial.canvas[key]) > 1)) {
    throw new Error('Canvas bounds changed during timing: ' + JSON.stringify({ initial, viewport }));
  }
}

let server, browser, serverLog, serverFailure;
let cleaning;
const allSockets = new Set();
async function cleanup() {
  if (cleaning) return cleaning;
  cleaning = (async () => {
    for (const socket of allSockets) { socket.disconnect(); allSockets.delete(socket); }
    await browser?.close().catch(() => {});
    if (server && server.exitCode === null && server.signalCode === null) {
      const ended = new Promise(resolvePromise => server.once('exit', resolvePromise));
      server.kill('SIGTERM');
      await Promise.race([ended, delay(5000)]);
      if (server.exitCode === null && server.signalCode === null) { server.kill('SIGKILL'); await ended; }
    }
    await serverLog?.close();
  })();
  return cleaning;
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void cleanup().finally(() => process.exit(130)));

async function joinBot(roomId, stadium, index, stats) {
  const socket = io(url, { autoConnect: false, reconnection: false, transports: ['websocket'], timeout: 10000 });
  allSockets.add(socket);
  if (index === 0) socket.on('players', players => { stats.rosterPackets++; stats.maxRoster = Math.max(stats.maxRoster, players.length); });
  socket.on('corrected', () => stats.corrections++);
  const player = await new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error('Bot join timeout: ' + index)), 10000);
    const fail = error => { clearTimeout(timer); reject(error); };
    socket.once('connect_error', fail);
    socket.once('roomExpired', () => fail(new Error('Bot room expired.')));
    socket.once('joined', (joined, _key, room) => {
      clearTimeout(timer);
      if (room.id !== roomId || room.stadiumId !== stadium || ![joined.x, joined.z, joined.yaw].every(Number.isFinite)) {
        reject(new Error('Bot received unexpected room or spawn.')); return;
      }
      resolvePromise(joined);
    });
    socket.once('connect', () => socket.emit('join', { nickname: '측정팬' + (index + 1), roomId, direct: true,
      look: { fur: furs === 'mixed' ? FUR_CYCLE[(index + 1) % FUR_CYCLE.length] : 'honey',
        hat: hats === 'mixed' ? HAT_CYCLE[(index + 1) % HAT_CYCLE.length] : 'none' } }));
    socket.connect();
  });
  return { socket, initialPose: { x: player.x, z: player.z, yaw: player.yaw } };
}

async function benchmark(stadium, device, count) {
  const mobile = device === 'mobile';
  const context = await browser.newContext({ viewport: { width: mobile ? 390 : 1440, height: mobile ? 844 : 900 }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  await page.addInitScript(instrument);
  const errors = [], consoleErrors = [], bots = [];
  const botStats = { rosterPackets: 0, maxRoster: count === 1 ? 1 : 0, corrections: 0, movementHz: 0, voiceEnabled: false };
  const name = `${stadium}-${device}-${count}-${quality}`;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.locator(`input[name="stadium"][value="${stadium}"]`).check();
    const privateChoice = page.getByRole('radio', { name: '친구와 초대방', exact: true });
    if (await privateChoice.count()) await privateChoice.check();
    await page.getByLabel('닉네임', { exact: true }).fill('성능관람팬');
    const enter = page.getByRole('button', { name: '바로 관람', exact: true });
    await enter.click();
    await page.locator('[data-self="true"]').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelector('canvas')?.dataset.cameraMode === 'follow');
    await page.waitForFunction(() => {
      const video = document.querySelector('video');
      return video && video.readyState >= 2 && !video.paused && !video.error;
    });
    const roomId = new URL(page.url()).searchParams.get('room');
    if (!roomId) throw new Error('No room ID after UI entry.');
    for (let index = 0; index < count - 1; index++) bots.push(await joinBot(roomId, stadium, index, botStats));
    await page.waitForFunction(expected => document.querySelectorAll('[data-self]').length === expected, count);
    const qualityControl = page.getByLabel('군중 표현', { exact: true });
    const hasQualityControl = Boolean(await qualityControl.count());
    if (hasQualityControl) await qualityControl.selectOption(quality);
    else if (quality === 'low') throw new Error('This build has no crowd-quality control; use --quality auto for the baseline.');
    // Locator interactions can scroll the long entry/sidebar. Align using the DOM only.
    await page.locator('canvas').evaluate(canvas => window.scrollTo({ left: 0, top: Math.max(0, scrollY + canvas.getBoundingClientRect().top - 24), behavior: 'instant' }));
    await page.waitForFunction(() => { const r = document.querySelector('canvas')?.getBoundingClientRect(); return r && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; });
    await page.waitForTimeout(5000);
    const before = await page.evaluate(readState);
    requireVisibleViewport(before.viewport);
    if (quality === 'low' && before.canvas.crowdQuality !== 'low') throw new Error('Requested low quality was not applied.');
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    const initialMetrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value]));
    await page.evaluate(() => {
      const b = window.__matchdayBenchmark;
      b.frames = []; b.samples = []; b.longTasks = []; b.last = 0; b.videoAdvanced = 0;
      b.previousVideoTime = document.querySelector('video')?.currentTime ?? null; b.active = true;
    });
    const started = performance.now();
    await page.waitForTimeout(seconds * 1000);
    const measured = await page.evaluate(() => { window.__matchdayBenchmark.active = false; return window.__matchdayBenchmark; });
    const elapsedSeconds = (performance.now() - started) / 1000;
    const after = await page.evaluate(readState);
    const finalMetrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(item => [item.name, item.value]));
    requireVisibleViewport(after.viewport, before.viewport);
    for (const sample of measured.samples) requireVisibleViewport(sample.viewport, before.viewport);
    const frames = measured.frames, samples = measured.samples;
    if (frames.length < 10 || samples.length < 2) throw new Error('Insufficient frame/sample data.');
    const mean = frames.reduce((sum, value) => sum + value, 0) / frames.length;
    const valid = !errors.length && !consoleErrors.length && measured.videoAdvanced >= seconds * 0.75
      && [before, after, ...samples].every(state => state.participantLabels === count && state.video && !state.video.paused && !state.video.error)
      && bots.every(bot => bot.socket.connected) && samples.every(sample => Number.isFinite(sample.drawCalls) && Number.isFinite(sample.triangles));
    const result = { name, label, appDir, stadium, device, mobileEmulation: mobile, participants: count, browserParticipants: 1,
      requestedQuality: quality, hasQualityControl, requestedDpr: 1, voiceEnabled: false, scenario: 'stationary-direct-entry-v1', warmupSeconds: 5,
      requestedSeconds: seconds, elapsedSeconds, valid, before, after,
      frameMs: { mean, p50: percentile(frames, .5), p95: percentile(frames, .95), p99: percentile(frames, .99), max: Math.max(...frames), frames: frames.length, fps: 1000 / mean },
      videoAdvancedSeconds: measured.videoAdvanced, videoFrames: (after.video?.totalFrames ?? 0) - (before.video?.totalFrames ?? 0),
      videoDroppedFrames: (after.video?.droppedFrames ?? 0) - (before.video?.droppedFrames ?? 0),
      render: { maxDrawCalls: Math.max(...samples.map(sample => sample.drawCalls)), maxTriangles: Math.max(...samples.map(sample => sample.triangles)),
        minDpr: Math.min(...samples.map(sample => sample.dpr)), maxDpr: Math.max(...samples.map(sample => sample.dpr)),
        observedCrowdQuality: [...new Set(samples.map(sample => sample.crowdQuality))], samples },
      browserTimingDelta: Object.fromEntries(Object.entries(finalMetrics).filter(([key]) => key.endsWith('Duration')).map(([key, value]) => [key, value - (initialMetrics[key] ?? 0)])),
      longTasks: { count: measured.longTasks.length, totalMs: measured.longTasks.reduce((sum, entry) => sum + entry.duration, 0), entries: measured.longTasks },
      bots: { ...botStats, initialPoses: bots.map(bot => bot.initialPose) }, errors, consoleErrors, rawFrameMs: frames };
    await json(name + '.json', result);
    // Screenshot work must never be included in timing.
    await page.screenshot({ path: resolve(output, name + '.png') });
    console.log(JSON.stringify({ case: name, valid, fps: result.frameMs.fps, p95Ms: result.frameMs.p95, drawCalls: result.render.maxDrawCalls,
      dpr: [result.render.minDpr, result.render.maxDpr], videoAdvanced: result.videoAdvancedSeconds, renderer: before.renderer, errors: errors.length + consoleErrors.length }));
    return result;
  } catch (error) {
    await json(name + '-failure.json', { name, error: String(error), errors, consoleErrors });
    await page.screenshot({ path: resolve(output, name + '-failed.png') }).catch(() => {});
    throw error;
  } finally {
    for (const bot of bots) { bot.socket.emit('leave'); bot.socket.disconnect(); allSockets.delete(bot.socket); }
    await context.close();
  }
}

const results = [];
try {
  await requireUnusedPort();
  serverLog = await open(resolve(output, 'server.log'), 'w');
  server = spawn(process.execPath, [serverEntry], { cwd: appDir, env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), CLIENT_ORIGIN: '' },
    stdio: ['ignore', serverLog.fd, serverLog.fd], windowsHide: true });
  server.once('error', error => { serverFailure = error; });
  let ready = false;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (serverFailure) throw serverFailure;
    if (server.exitCode !== null) throw new Error('Owned server exited before becoming ready. See server.log.');
    if (await healthy()) { ready = true; break; }
    await delay(100);
  }
  if (!ready) throw new Error('Owned server health check timed out.');
  browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--enable-unsafe-swiftshader'] });
  const environment = { label, appDir, url, chromeVersion: browser.version(), chromePath: chrome, node: process.version,
    platform: platform(), logicalProcessors: cpus().length, devices, counts, stadiums, quality, seconds, createdAt: new Date().toISOString(),
    buildIndexSha256: createHash('sha256').update(clientIndex).digest('hex'),
    method: 'Production build; one headless browser with stationary Socket.IO guests. Voice off. No movement or touch workload. Mobile, when selected, is desktop viewport emulation, not physical mobile hardware.' };
  try { const cdp = await browser.newBrowserCDPSession(); environment.gpu = (await cdp.send('SystemInfo.getInfo')).gpu; await cdp.detach(); }
  catch (error) { environment.gpuError = String(error); }
  await json('environment.json', environment);
  for (const stadium of stadiums) for (const device of devices) for (const count of counts) results.push(await benchmark(stadium, device, count));
  if (results.some(result => !result.valid)) process.exitCode = 1;
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await json('summary.json', results);
  await cleanup();
}
