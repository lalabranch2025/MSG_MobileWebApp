import { FOOD_TRUCK, MERCH_STALL } from './plazaStalls.js';

/**
 * The people of the city squares. Each one lives a small loop: walk to a place, spend a
 * while there doing what people do there, walk on. Presentation only, like the rest of the
 * atmosphere: they never become room players and never block a fan's way.
 *
 * A person's whole loop is a function of their own clock, so drawing needs no memory beyond
 * that clock: the scene advances it (slower while a fan stands in the way) and asks where the
 * person is. Paths are polylines with their corners cut, walked with a gentle start and stop.
 */
export type PlazaActivity = 'queue' | 'browse' | 'chat' | 'rail' | 'window' | 'phone';
export interface PlazaPoint { x: number; z: number }
export interface PlazaStop extends PlazaPoint {
  activity: PlazaActivity;
  /** What the person looks at while here. */
  face: PlazaPoint;
  seconds: number;
  /** Corners on the way from this stop to the next one. */
  via?: readonly PlazaPoint[];
}
export interface PlazaPerson {
  id: string;
  /** Walking speed in metres a second; people differ a little. */
  speed: number;
  stops: readonly PlazaStop[];
  /** Metres to the walker's right of the authored corners, so two friends walk side by side. */
  beside?: number;
  /** The friend this person keeps pace with: each walk takes exactly as long as the friend's. */
  with?: string;
}

/** Seconds a walker takes to reach full speed and to slow down again. */
const EASE = 0.7;

/** Cuts every corner of an open path twice (Chaikin), keeping both ends where they are. */
export function smoothPath(points: readonly PlazaPoint[]): PlazaPoint[] {
  let path = points.map(point => ({ x: point.x, z: point.z }));
  for (let round = 0; round < 2 && path.length > 2; round++) {
    const next: PlazaPoint[] = [path[0]];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      if (i > 0) next.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
      if (i < path.length - 2) next.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
    }
    next.push(path[path.length - 1]);
    path = next;
  }
  return path;
}

interface Leg { path: PlazaPoint[]; lengths: number[]; length: number; speed: number; walkSeconds: number; stop: PlazaStop; startsAt: number }
export interface PlazaTimeline { person: PlazaPerson; legs: Leg[]; seconds: number }

/** The corners between two stops, moved sideways for a companion. */
function corners(from: PlazaStop, to: PlazaStop, beside: number): PlazaPoint[] {
  const via = from.via ?? [], all = [from, ...via, to];
  return all.map((point, index) => {
    if (!beside || index === 0 || index === all.length - 1) return { x: point.x, z: point.z };
    const before = all[index - 1], after = all[index + 1];
    const dx = after.x - before.x, dz = after.z - before.z, length = Math.hypot(dx, dz) || 1;
    // The walker's right-hand side when heading along (dx, dz), in this world's x/z.
    return { x: point.x - dz / length * beside, z: point.z + dx / length * beside };
  });
}

/**
 * Lays a person's loop out in time: stay at each stop, then walk to the next. With a `friend`
 * (same number of stops and the same stays), each walk is stretched to the friend's time, so
 * the outside of a bend is walked a little faster and the two never drift apart.
 */
export function plazaTimeline(person: PlazaPerson, friend?: PlazaTimeline): PlazaTimeline {
  let clock = 0;
  const legs = person.stops.map((stop, index) => {
    const path = smoothPath(corners(stop, person.stops[(index + 1) % person.stops.length], person.beside ?? 0));
    const lengths = path.slice(1).map((point, i) => Math.hypot(point.x - path[i].x, point.z - path[i].z));
    const length = lengths.reduce((sum, value) => sum + value, 0);
    // A trapezoid of speed: the eased ends cost one extra EASE of time in total.
    const own = length / person.speed + Math.min(EASE, length / person.speed);
    const walkSeconds = friend?.legs[index]?.walkSeconds ?? own;
    const speed = walkSeconds > 2 * EASE ? length / (walkSeconds - EASE) : person.speed;
    const leg = { path, lengths, length, speed, walkSeconds, stop, startsAt: clock };
    clock += stop.seconds + walkSeconds;
    return leg;
  });
  return { person, legs, seconds: clock };
}

/** Distance covered `t` seconds into a walk of `length` metres at `speed`, easing in and out. */
function walked(t: number, length: number, speed: number, seconds: number) {
  const ease = seconds - length / speed;
  if (ease <= 0) return Math.min(length, t * speed);
  const peak = length / (seconds - ease);
  if (t < ease) return peak * t * t / (2 * ease);
  if (t > seconds - ease) { const left = seconds - t; return length - peak * left * left / (2 * ease); }
  return peak * (t - ease / 2);
}

export interface PlazaMoment extends PlazaPoint {
  /** Heading as a rotation about y: 0 looks toward +z. */
  yaw: number;
  /** What the person is doing now; 'walk' between stops. */
  activity: PlazaActivity | 'walk';
  /** 0 standing, 1 at full walking speed. */
  pace: number;
  /** Metres walked on the current leg, which drives the stride. */
  stride: number;
  /** Seconds into the current stop; 0 while walking. */
  stayed: number;
}

/** Where a person is and what they are doing at `clock` seconds of their own time. */
export function plazaMoment(timeline: PlazaTimeline, clock: number): PlazaMoment {
  const time = ((clock % timeline.seconds) + timeline.seconds) % timeline.seconds;
  let leg = timeline.legs[0];
  for (const candidate of timeline.legs) if (candidate.startsAt <= time) leg = candidate;
  const { stop } = leg, since = time - leg.startsAt;
  if (since < stop.seconds || leg.length < 0.01) {
    return { x: stop.x, z: stop.z, yaw: Math.atan2(stop.face.x - stop.x, stop.face.z - stop.z), activity: stop.activity, pace: 0, stride: 0, stayed: since };
  }
  const t = since - stop.seconds, { speed } = leg;
  const distance = walked(t, leg.length, speed, leg.walkSeconds);
  const step = 0.05, pace = Math.min(1, Math.abs(walked(Math.min(leg.walkSeconds, t + step), leg.length, speed, leg.walkSeconds) - distance) / step / speed);
  let remaining = distance, index = 0;
  while (index < leg.lengths.length - 1 && remaining > leg.lengths[index]) remaining -= leg.lengths[index++];
  const from = leg.path[index], to = leg.path[index + 1], share = Math.min(1, remaining / Math.max(leg.lengths[index], 0.001));
  return { x: from.x + (to.x - from.x) * share, z: from.z + (to.z - from.z) * share, yaw: Math.atan2(to.x - from.x, to.z - from.z),
    activity: 'walk', pace, stride: distance, stayed: 0 };
}

/** Timelines for a cast, in the cast's order; friends are laid out after the person they follow. */
export function plazaTimelines(people: readonly PlazaPerson[] = PLAZA_PEOPLE): PlazaTimeline[] {
  const built = new Map<string, PlazaTimeline>();
  for (const person of people) if (!person.with) built.set(person.id, plazaTimeline(person));
  for (const person of people) if (person.with) built.set(person.id, plazaTimeline(person, built.get(person.with)));
  return people.map(person => built.get(person.id)!);
}

// Places. The truck's hatch and the stall's table face the walk out of the tunnel; customers
// stand along them, to one side of where a fan orders (the middle of each counter).
const truckFront = FOOD_TRUCK.x + FOOD_TRUCK.facing * (FOOD_TRUCK.width / 2 + 1.05);
const stallFront = MERCH_STALL.x + MERCH_STALL.facing * (MERCH_STALL.width / 2 + 0.95);
const atTruck = (z: number, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x: truckFront, z, face: { x: FOOD_TRUCK.x, z }, activity: 'queue', seconds, via });
const atStall = (z: number, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x: stallFront, z, face: { x: MERCH_STALL.x, z }, activity: 'browse', seconds, via });
/** Leaning on the waterfront rail (z 65), looking out over the water. */
const atRail = (x: number, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x, z: 64.15, face: { x, z: 80 }, activity: 'rail', seconds, via });
/** In front of a shop window on the left (x -18) or right (x 19) side of the square. */
const atWindow = (side: -1 | 1, z: number, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x: side < 0 ? -16.3 : 17.3, z, face: { x: side * 30, z }, activity: 'window', seconds, via });
const chatting = (x: number, z: number, centre: PlazaPoint, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x, z, face: centre, activity: 'chat', seconds, via });
const onPhone = (x: number, z: number, face: PlazaPoint, seconds: number, via?: readonly PlazaPoint[]): PlazaStop =>
  ({ x, z, face, activity: 'phone', seconds, via });

const leftGroup = { x: -9, z: 45.2 }, rightGroup = { x: 11.2, z: 52 }, riverGroup = { x: -2.2, z: 58.2 };

/**
 * Twelve people. In the saver setting only every third one is drawn (indices 0, 3, 6, 9),
 * so those four cover the truck, the stall, a strolling pair's lead and a chat on the right.
 * Corners keep to the open paving: clear of the two pitches, the shop canopies' posts, the
 * pub door and the straight line from the tunnel to the waterfront, which they only cross.
 */
export const PLAZA_PEOPLE: readonly PlazaPerson[] = [
  { id: 'chicken-regular', speed: 1.25, stops: [
    atTruck(FOOD_TRUCK.z + 1.35, 18, [{ x: 0.9, z: 36.6 }, { x: -3.5, z: 44 }, { x: -4.2, z: 60 }]),
    atRail(-4.4, 16, [{ x: -11, z: 62.4 }, { x: -13.6, z: 52 }]),
    atWindow(-1, 40.6, 7, [{ x: -13.6, z: 37.6 }, { x: -4.6, z: 37.4 }, { x: 0.9, z: 36.4 }]),
  ] },
  { id: 'left-chat-a', speed: 1.1, stops: [
    chatting(-9.75, 45.4, leftGroup, 26, [{ x: -11.8, z: 50 }, { x: -13.4, z: 56 }]),
    atWindow(-1, 56.4, 8, [{ x: -13.2, z: 57.4 }, { x: -11.6, z: 49 }]),
  ] },
  { id: 'left-chat-b', speed: 1.18, stops: [
    chatting(-8.3, 45.6, leftGroup, 31, [{ x: -6.4, z: 40.4 }, { x: -4.4, z: 37.6 }, { x: 0.9, z: 36.6 }]),
    atTruck(FOOD_TRUCK.z + 2.4, 15, [{ x: 1.0, z: 36.8 }, { x: -4.6, z: 38.2 }, { x: -6.8, z: 42 }]),
  ] },
  { id: 'merch-browser', speed: 1.2, stops: [
    atStall(MERCH_STALL.z + 1.1, 17, [{ x: 4.4, z: 35.4 }, { x: 9.6, z: 38.2 }, { x: 14.2, z: 39.6 }]),
    atWindow(1, 41, 8, [{ x: 14.4, z: 44 }, { x: 13.8, z: 60.6 }]),
    atRail(12.2, 14, [{ x: 10.4, z: 60.4 }, { x: 9.2, z: 42 }, { x: 4.5, z: 35.6 }]),
  ] },
  { id: 'stroll-pair-a', speed: 1.02, stops: [
    atRail(-12.6, 15, [{ x: -13.4, z: 60 }, { x: -13.4, z: 43 }, { x: -13.6, z: 34.6 }]),
    atWindow(-1, 33.0, 8, [{ x: -13.2, z: 37.8 }, { x: 13.4, z: 38.4 }]),
    atWindow(1, 34.4, 8, [{ x: 14.2, z: 38 }, { x: 14, z: 60.2 }, { x: 8, z: 62.4 }, { x: -9, z: 62.4 }]),
  ] },
  { id: 'stroll-pair-b', speed: 1.02, beside: 0.75, with: 'stroll-pair-a', stops: [
    atRail(-11.75, 15, [{ x: -13.4, z: 60 }, { x: -13.4, z: 43 }, { x: -13.6, z: 34.6 }]),
    atWindow(-1, 33.9, 8, [{ x: -13.2, z: 37.8 }, { x: 13.4, z: 38.4 }]),
    atWindow(1, 35.3, 8, [{ x: 14.2, z: 38 }, { x: 14, z: 60.2 }, { x: 8, z: 62.4 }, { x: -9, z: 62.4 }]),
  ] },
  { id: 'right-chat-a', speed: 1.15, stops: [
    chatting(10.5, 51.8, rightGroup, 28, [{ x: 13.6, z: 54.4 }]),
    atWindow(1, 56.6, 9, [{ x: 13.8, z: 55 }]),
  ] },
  { id: 'right-chat-b', speed: 1.1, stops: [
    chatting(11.9, 52.3, rightGroup, 34, [{ x: 10.2, z: 46 }, { x: 9.4, z: 39 }, { x: 4.6, z: 34.8 }]),
    atStall(MERCH_STALL.z - 1.0, 15, [{ x: 4.5, z: 35 }, { x: 9.6, z: 40 }, { x: 11, z: 47 }]),
  ] },
  { id: 'phone-waiter', speed: 1.3, stops: [
    onPhone(5.6, 46.4, { x: 2.45, z: 30 }, 13, [{ x: 7, z: 55 }]),
    atRail(5.4, 11, [{ x: 0.4, z: 62.6 }, { x: -1.4, z: 59.8 }]),
    chatting(-1.5, 58.5, riverGroup, 17, [{ x: 2.4, z: 53 }]),
  ] },
  { id: 'right-chat-c', speed: 1.2, stops: [
    chatting(11.3, 51.15, rightGroup, 22, [{ x: 12, z: 58 }]),
    atRail(19.6, 13, [{ x: 14.4, z: 62 }, { x: 13.4, z: 55.6 }]),
  ] },
  { id: 'river-chat', speed: 1.08, stops: [
    chatting(-2.9, 57.9, riverGroup, 24, [{ x: -6, z: 61.6 }]),
    atRail(-8.2, 12, [{ x: -6.4, z: 61.8 }]),
  ] },
  { id: 'window-shopper', speed: 1.12, stops: [
    atWindow(-1, 52.2, 9, [{ x: -13.8, z: 48 }]),
    atWindow(-1, 38.6, 8, [{ x: -13.4, z: 40.6 }, { x: -6.5, z: 41 }, { x: -6, z: 52 }]),
    onPhone(-6.6, 54.4, { x: -16, z: 54 }, 12, [{ x: -11, z: 54.6 }]),
  ] },
];
