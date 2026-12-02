import { cityDistrictArea } from './cityDistrict.js';
import { MEMORY_SPOT } from './matchdayPlaces.js';
import { terraceAt } from './terraces.js';
import type { StadiumLayout } from './stadiums.js';

/**
 * Behaviour events shared by the browser (GTM dataLayer) and the server log.
 * Scope and purpose live in docs/ANALYTICS.md: where fans spend time and which
 * cheer and social actions they use. Chat text, voice, nicknames and exact
 * coordinates are never part of an event.
 */
export const ANALYTICS_EVENTS = [
  'stadium_select', 'room_join', 'room_leave', 'zone_enter', 'zone_exit',
  'chat_send', 'emote', 'jump', 'seat_sit', 'seat_stand', 'equip', 'team_select',
  'snack_take', 'snack_give', 'ritual', 'phase_change', 'voice_on', 'voice_off', 'locker_open', 'locker_save', 'look_select',
  // Square food truck and merchandise stall: opening the order, each step reached, the hand-off.
  'stall_open', 'stall_step', 'stall_handoff',
  // Matchday hub: going straight to a square place instead of walking there.
  'teleport',
  // Halftime 박터트리기 (server): joining a side, and each participant's part in a finished round.
  'bak_join', 'bak_round',
] as const;
export type AnalyticsEvent = typeof ANALYTICS_EVENTS[number];
export type AnalyticsParams = Record<string, string | number | boolean | undefined>;

export const ZONES = [
  'pitch', 'stands', 'tunnel', 'photo-spot', 'meet-spot', 'cheer-zone', 'memory-spot',
  'district-approach', 'district-square', 'district-left', 'district-right', 'district-waterfront', 'ground',
] as const;
export type Zone = typeof ZONES[number];

const within = (x: number, z: number, spot: { x: number; z: number }, radius: number) =>
  Math.hypot(x - spot.x, z - spot.z) <= radius;

/**
 * Coarse area for a position. Small named spots are checked before the larger
 * areas that contain them, so a fan at the photo spot is not counted as the deck.
 */
export function zoneAt(layout: StadiumLayout, x: number, z: number): Zone {
  const district = layout.cityDistrict;
  if (district) {
    if (within(x, z, MEMORY_SPOT, 2.5)) return 'memory-spot';
    const area = cityDistrictArea(district, x, z);
    if (area) return `district-${area}`;
  }
  if (layout.terraces && terraceAt(layout.terraces, x, z)) return 'stands';
  if (layout.insideTunnel(x, z)) return 'tunnel';
  if (layout.plaza && within(x, z, layout.plaza.photo, layout.plaza.photo.radius)) return 'photo-spot';
  if (layout.plaza && within(x, z, layout.plaza.meet, layout.plaza.meet.radius)) return 'meet-spot';
  if (layout.inCheerZone(x, z)) return 'cheer-zone';
  const field = layout.field;
  if (field && Math.abs(x - field.centerX) <= field.width / 2 && Math.abs(z - field.centerZ) <= field.length / 2) return 'pitch';
  return 'ground';
}

/** A new area must hold this long before it counts, so walking along a border does not flood the log. */
export const ZONE_SETTLE_MS = 1000;

export type ZoneChange = { type: 'enter'; zone: Zone } | { type: 'exit'; zone: Zone; dwellMs: number };

/**
 * Turns sampled positions into enter/exit pairs with dwell time. Dwell ends when the
 * fan first reached the next area, not when that area was confirmed.
 */
export class ZoneTracker {
  private current: Zone | null = null;
  private since = 0;
  private pending: Zone | null = null;
  private pendingSince = 0;

  get zone() { return this.current; }

  update(zone: Zone, at: number): ZoneChange[] {
    if (this.current === null) {
      this.current = zone;
      this.since = at;
      return [{ type: 'enter', zone }];
    }
    if (zone === this.current) { this.pending = null; return []; }
    if (zone !== this.pending) { this.pending = zone; this.pendingSince = at; }
    return at - this.pendingSince >= ZONE_SETTLE_MS ? this.confirmPending() : [];
  }

  /** Closes the open visit, e.g. when the fan leaves the room or the tab is closed. */
  flush(at: number): ZoneChange[] {
    const changes = this.pending !== null && at - this.pendingSince >= ZONE_SETTLE_MS ? this.confirmPending() : [];
    if (this.current !== null) changes.push({ type: 'exit', zone: this.current, dwellMs: Math.max(0, Math.round(at - this.since)) });
    this.current = null;
    this.pending = null;
    return changes;
  }

  private confirmPending(): ZoneChange[] {
    const from = this.current!, to = this.pending!;
    const changes: ZoneChange[] = [
      { type: 'exit', zone: from, dwellMs: Math.max(0, Math.round(this.pendingSince - this.since)) },
      { type: 'enter', zone: to },
    ];
    this.current = to;
    this.since = this.pendingSince;
    this.pending = null;
    return changes;
  }
}
