import { isWalkable } from './movement.js';
import type { Pose } from './protocol.js';
import type { StadiumField, StadiumLayout } from './stadiums.js';

/**
 * 박터트리기: the halftime team game of the stadium rooms (docs/BAK-GAME.md).
 * Fans of the room match's two clubs throw bean bags at their own club's 박. A throw hits
 * when it is released while the swinging needle is near the middle. The first side whose
 * hits per participant reach BAK_TARGET_AVERAGE wins; otherwise the higher average wins when
 * the round ends. The server owns every hit, score and result; clients only draw them.
 */

export const BAK_SIDES = ['home', 'away'] as const;
export type BakSide = (typeof BAK_SIDES)[number];
export const isBakSide = (value: unknown): value is BakSide => value === 'home' || value === 'away';

export const BAK_ROUND_MS = 60_000;
export const BAK_COUNTDOWN_MS = 10_000;
export const BAK_RESULT_MS = 8_000;
export const BAK_TARGET_AVERAGE = 10;
/** A fan who has not thrown yet cannot start in the last part of a round (it would only drag the average). */
export const BAK_LATE_START_MS = 15_000;
/**
 * The plan leaves the first minutes of halftime free (orders, chat). Demos switch phases by
 * hand, so the game opens as soon as halftime begins; raise this for a real broadcast.
 */
export const BAK_FREE_TIME_MS = 0;

/** After each throw the needle restarts at an edge, so pressing as soon as possible never hits. */
export const BAK_COOLDOWN_MS = 1_500;
export const BAK_AIM_PERIOD_MS = 1_200;
/** |needle| at or below this is a hit: about 0.16 s around each pass through the middle. */
export const BAK_HIT_WINDOW = 0.4;
/**
 * Throws carry the moment the fan pressed, in server time (clients already keep a clock
 * offset). The server accepts a moment up to this long before it received the throw, so a
 * slow phone is judged on what it showed; anything older, or in the future, uses receipt time.
 */
export const BAK_LATENCY_ALLOWANCE_MS = 300;
/** Clock estimates can run slightly ahead of the server; such a moment counts as receipt time. */
export const BAK_CLOCK_LEAD_MS = 50;

/** A side with nobody joined at the start of a round gets one virtual participant. */
export const BAK_NPC_PACE = { min: 8, max: 12 } as const;
export const BAK_NPC_THROW_MS = 1_500;
export const BAK_THROW_HISTORY = 40;

/** Needle position in [-1, 1], `sinceReady` ms after the thrower became ready. It starts at +1. */
export function bakAim(sinceReady: number) {
  return Math.cos(2 * Math.PI * sinceReady / BAK_AIM_PERIOD_MS);
}
export const bakHit = (offset: number) => Math.abs(offset) <= BAK_HIT_WINDOW;

/** The judged moment of a throw: the claimed press time when it is plausible, else receipt time. */
export function bakThrowTime(claimed: unknown, receivedAt: number) {
  if (typeof claimed !== 'number' || !Number.isFinite(claimed)) return receivedAt;
  if (claimed < receivedAt - BAK_LATENCY_ALLOWANCE_MS || claimed > receivedAt + BAK_CLOCK_LEAD_MS) return receivedAt;
  return Math.min(claimed, receivedAt);
}

export type BakStatus = 'closed' | 'waiting' | 'countdown' | 'playing' | 'result';

export interface BakThrow {
  seq: number;
  /** Null for the virtual participant. */
  participantId: string | null;
  side: BakSide;
  hit: boolean;
  /** Needle position when thrown, rounded; lets a client say how close a miss was. */
  offset: number;
  at: number;
}
export interface BakJoined { side: BakSide; readyAt: number }
export interface BakScore { side: BakSide; hits: number; throws: number }
export interface BakNpc { pace: number; hits: number; throws: number; nextThrowAt: number }
export interface BakTeam { clubId: string; npc: BakNpc | null }
export interface BakResult {
  winner: BakSide | null;
  reason: 'target' | 'time';
  at: number;
  /** Winning side's participants with at least one hit: they get the (demo) coupon card. */
  rewarded: string[];
}
export interface BakState {
  status: BakStatus;
  /** Counts played rounds in this halftime; the current or last one. */
  round: number;
  /** The game can start a countdown from this moment (halftime start + BAK_FREE_TIME_MS). */
  opensAt?: number;
  /** Countdown: when play begins. Playing: when it began. */
  startsAt?: number;
  /** Playing: the scheduled end. Result: when the next countdown (or waiting) begins. */
  endsAt?: number;
  /** Fans who pressed join this halftime, by participant ID. */
  joined: Record<string, BakJoined>;
  /** This round's throwers: only they count in their side's average. */
  scores: Record<string, BakScore>;
  teams: Record<BakSide, BakTeam>;
  throws: BakThrow[];
  result: BakResult | null;
}

export function emptyBakState(home: string, away: string): BakState {
  return { status: 'closed', round: 0, joined: {}, scores: {}, teams: { home: { clubId: home, npc: null }, away: { clubId: away, npc: null } },
    throws: [], result: null };
}

/** Hits per participant (the virtual participant counts as one); 0 before anyone has thrown. */
export function bakAverage(state: BakState, side: BakSide) {
  const npc = state.teams[side].npc;
  let people = npc ? 1 : 0, hits = npc?.hits ?? 0;
  for (const score of Object.values(state.scores)) {
    if (score.side !== side) continue;
    people++;
    hits += score.hits;
  }
  return people ? hits / people : 0;
}

/** Whose 박 a club's supporter throws at in this room, or undefined for another club or none. */
export function bakSideOf(state: BakState, clubId: string | null | undefined): BakSide | undefined {
  if (!clubId) return undefined;
  return BAK_SIDES.find(side => state.teams[side].clubId === clubId);
}

/**
 * Where the two 박 stand: on the near half of the pitch, between the centre circle (9.15 m)
 * and the penalty area, so the shared football's kick-off spot stays clear. Home is on the
 * left of the throwers. Throwers stand behind a line BAK_RIG.line metres in front, toward the
 * near (tunnel) end, and face the 박 (−z).
 */
export const BAK_RIG = {
  offsetX: 6, offsetZ: 16, line: 4, zoneHalfWidth: 3, zoneDepth: 3.5,
  /** The 박 hangs from an arm: its centre is this high, and the pole stands this far behind it. */
  height: 2.5, radius: 0.6, poleBack: 0.5, poleHeight: 3.2,
  /** Half size of the pole's base, solid for walkers and the football while the game is out. */
  baseHalf: 0.3,
} as const;
export interface BakRig { side: BakSide; x: number; z: number; lineZ: number }

export function bakRigs(field: StadiumField): Record<BakSide, BakRig> {
  const z = field.centerZ + BAK_RIG.offsetZ, lineZ = z + BAK_RIG.line;
  return {
    home: { side: 'home', x: field.centerX - BAK_RIG.offsetX, z, lineZ },
    away: { side: 'away', x: field.centerX + BAK_RIG.offsetX, z, lineZ },
  };
}

/** Where each side's pole stands: behind its 박, away from the throwers. */
export function bakPoles(field: StadiumField) {
  return BAK_SIDES.map(side => {
    const rig = bakRigs(field)[side];
    return { side, x: rig.x, z: rig.z - BAK_RIG.poleBack };
  });
}

const halftimeLayouts = new WeakMap<StadiumLayout, StadiumLayout>();
/**
 * The layout walkers use while the 박 stands are out (halftime in a stadium room): the
 * same ground plus the two pole bases as obstacles. The client predicts with it and the
 * server validates moves with it, so both stop at the same place.
 */
export function bakLayout(layout: StadiumLayout): StadiumLayout {
  if (!layout.field) return layout;
  let variant = halftimeLayouts.get(layout);
  if (!variant) {
    const bases = bakPoles(layout.field).map(pole => [pole.x, pole.z, BAK_RIG.baseHalf, BAK_RIG.baseHalf]);
    variant = { ...layout, obstacles: [...layout.obstacles, ...bases] };
    halftimeLayouts.set(layout, variant);
  }
  return variant;
}

/**
 * A walker standing where a pole appears when halftime starts is moved just in front of
 * its 박 (toward the throwers), so nobody is left stuck inside the base. Undefined: not in the way.
 */
export function bakEscape(layout: StadiumLayout, x: number, z: number): Pose | undefined {
  if (!layout.field || isWalkable(x, z, bakLayout(layout)) || !isWalkable(x, z, layout)) return undefined;
  const pole = bakPoles(layout.field).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
  return { x: pole.x, z: pole.z + BAK_RIG.poleBack + 0.8, yaw: BAK_THROW_YAW };
}

/** Where the football waits while the 박 stands are out: the far half, clear of both lines. */
export function bakBallSpot(field: StadiumField) {
  return { x: field.centerX, z: field.centerZ - BAK_RIG.offsetZ };
}

/** The throwing area of a side: the line's width, from just in front of it to a few rows behind. */
export function inBakZone(field: StadiumField, side: BakSide, x: number, z: number) {
  const rig = bakRigs(field)[side];
  return Math.abs(x - rig.x) <= BAK_RIG.zoneHalfWidth && z >= rig.lineZ - 0.3 && z <= rig.lineZ + BAK_RIG.zoneDepth;
}

// Three rows of five behind the line, side by side like the square's arrivals. The spot
// straight in front of the 박 is taken last: there the fan's own avatar and name tag hide it
// from the camera behind them.
const COLUMNS = [0.9, -0.9, 1.8, -1.8, 0];
const ROWS = [0.6, 1.6, 2.6];
const PERSONAL_SPACE = 0.7;
/** Facing −z, toward the 박 (yaw is atan2(dx, dz)). */
export const BAK_THROW_YAW = Math.PI;

/** A free spot on the side's line for a fan who joins, beside anyone already there. */
export function bakArrival(layout: StadiumLayout, side: BakSide, others: Iterable<{ x: number; z: number }> = []): Pose | undefined {
  if (!layout.field) return undefined;
  const rig = bakRigs(layout.field)[side];
  const crowd = [...others];
  const spots = ROWS.flatMap(row => COLUMNS.map(column => ({ x: rig.x + column, z: rig.lineZ + row, yaw: BAK_THROW_YAW })))
    .filter(spot => isWalkable(spot.x, spot.z, layout));
  return spots.find(spot => crowd.every(other => Math.hypot(other.x - spot.x, other.z - spot.z) >= PERSONAL_SPACE)) ?? spots[0];
}
