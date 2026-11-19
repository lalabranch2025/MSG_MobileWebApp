// Run on an otherwise idle machine: node --import tsx scripts/benchmark-spatial.mjs
// This compares isolated queries, not browser frame time or end-user latency.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { Box3, Ray, Vector3 } from 'three';
import { groundHeight } from '../shared/movement.ts';
import { nearestAvailableSeat, isSeatReachable } from '../shared/seats.ts';
import { SpatialGrid } from '../shared/spatialGrid.ts';
import { PLAYABLE_STADIUMS } from '../shared/stadiums.ts';

const queryCount = Number(process.argv[2] ?? 1000), rounds = Number(process.argv[3] ?? 5);
if (!Number.isInteger(queryCount) || queryCount < 1 || !Number.isInteger(rounds) || rounds < 1) {
  throw new Error('Expected positive query and round counts');
}

function linearNearest(q, seats, occupied) {
  let nearest, minDistance = Infinity;
  for (const seat of seats) {
    if (occupied.has(seat.id)) continue;
    const distance = Math.hypot(q.x - seat.x, q.z - seat.z);
    if (isSeatReachable(seat, q.x, q.z, q.floorY) && distance < minDistance) {
      nearest = seat; minDistance = distance;
    }
  }
  return nearest;
}

function compare(queries, reference, indexed) {
  const expected = queries.map(reference);
  assert.deepEqual(queries.map(indexed), expected);
  // Warm both implementations before timing, then alternate their order.
  queries.forEach(reference); queries.forEach(indexed);
  const samples = { linear: [], indexed: [] };
  let checksum = 0;
  const run = (name, fn) => {
    let sum = 0;
    const start = performance.now();
    for (const q of queries) sum += fn(q);
    const elapsed = performance.now() - start;
    samples[name].push(elapsed);
    checksum += sum;
  };
  for (let round = 0; round < rounds; round++) {
    if (round % 2) { run('indexed', indexed); run('linear', reference); }
    else { run('linear', reference); run('indexed', indexed); }
  }
  const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const linearMs = median(samples.linear), indexedMs = median(samples.indexed);
  return { identicalResults: true, checksum, linearMedianMs: linearMs, indexedMedianMs: indexedMs,
    linearUsPerQuery: linearMs * 1000 / queries.length, indexedUsPerQuery: indexedMs * 1000 / queries.length,
    speedup: linearMs / indexedMs, samplesMs: samples };
}

const results = [];
for (const stadium of PLAYABLE_STADIUMS) {
  const { layout } = stadium, { seats, worldLimits: bounds } = layout;
  const occupied = new Set(seats.filter((_, i) => i % 4 === 0).map(seat => seat.id));
  const seatNumber = new Map(seats.map((seat, i) => [seat, i + 1]));
  const queries = Array.from({ length: queryCount }, (_, i) => {
    const seat = seats[i * 47 % seats.length], near = i % 4 !== 0;
    const x = near ? seat.x + ((i % 13) - 6) * 0.6 : bounds.minX + (bounds.maxX - bounds.minX) * (i * 71 % 997) / 996;
    const z = near ? seat.z + ((i % 11) - 5) * 0.72 : bounds.minZ + (bounds.maxZ - bounds.minZ) * (i * 43 % 997) / 996;
    const floorY = groundHeight(x, z, layout), distance = Math.hypot(4.1, 0.73) / [0.55, 1, 2.2][i % 3];
    const anchor = new Vector3(x, floorY + 1.69, z);
    return { x, z, floorY, radius: distance + 1, ray: new Ray(anchor, new Vector3(Math.sin(i), 0.08, Math.cos(i)).normalize()) };
  });
  const buildStarted = performance.now();
  const seatGrid = new SpatialGrid(seats);
  const chairs = seats.map(seat => {
    const sideways = Math.abs(Math.sin(seat.yaw)) > 0.5;
    const x = seat.x - Math.sin(seat.yaw) * 0.20, z = seat.z - Math.cos(seat.yaw) * 0.20;
    const width = sideways ? 0.15 : 0.70, depth = sideways ? 0.70 : 0.15;
    return { x, z, bounds: new Box3(new Vector3(x - width / 2, seat.y - 0.08, z - depth / 2),
      new Vector3(x + width / 2, seat.y + 0.52, z + depth / 2)) };
  });
  const chairGrid = new SpatialGrid(chairs);
  const indexesAndBoundsBuildMs = performance.now() - buildStarted;
  const seatsResult = compare(queries,
    q => seatNumber.get(linearNearest(q, seats, occupied)) ?? 0,
    q => seatNumber.get(nearestAvailableSeat(q.x, q.z, occupied, seats, q.floorY)) ?? 0);
  const hit = new Vector3();
  const chairDistance = (q, chair) => {
    if ((chair.x - q.x) ** 2 + (chair.z - q.z) ** 2 > q.radius ** 2 || !q.ray.intersectBox(chair.bounds, hit)) return Infinity;
    return Math.max(0, q.ray.origin.distanceTo(hit) - 0.12);
  };
  const cameraResult = compare(queries,
    q => {
      let clearance = Infinity;
      for (const chair of chairs) clearance = Math.min(clearance, chairDistance(q, chair));
      return Number.isFinite(clearance) ? clearance : -1;
    },
    q => {
      let clearance = Infinity;
      chairGrid.forEachNearby(q.x, q.z, q.radius, chair => { clearance = Math.min(clearance, chairDistance(q, chair)); });
      return Number.isFinite(clearance) ? clearance : -1;
    });
  let seatCandidates = 0, cameraCandidates = 0;
  for (const q of queries) {
    seatCandidates += seatGrid.forEachNearby(q.x, q.z, 3.6, () => {});
    cameraCandidates += chairGrid.forEachNearby(q.x, q.z, q.radius, () => {});
  }
  results.push({ stadium: stadium.id, seats: seats.length, queries: queryCount, rounds, indexesAndBoundsBuildMs,
    nearestSeat: { ...seatsResult, averageCandidates: seatCandidates / queryCount },
    camera: { ...cameraResult, averageCandidates: cameraCandidates / queryCount } });
}
console.log(JSON.stringify({ kind: 'isolated-spatial-query-microbenchmark', node: process.version, results }, null, 2));
