import { describe, expect, it } from 'vitest';
import { ANALYTICS_EVENTS, ZONE_SETTLE_MS, ZoneTracker, zoneAt } from './analytics.js';
import { FAN_MEETING, MEMORY_SPOT } from './matchdayPlaces.js';
import { CHEER_ZONE } from './northEnd.js';
import { getStadium, STADIUMS } from './stadiums.js';
import { terracePoint } from './terraces.js';

describe('analytics zones', () => {
  it('names each part of a club stadium and its city square', () => {
    const { layout } = getStadium('anfield');
    const field = layout.field!, plaza = layout.plaza!, square = layout.cityDistrict!.square;
    const stand = layout.terraces![0];
    expect(zoneAt(layout, field.centerX, field.centerZ)).toBe('pitch');
    const seat = terracePoint(stand, 0, stand.rowDepth * 1.5);
    expect(zoneAt(layout, seat.x, seat.z)).toBe('stands');
    expect(zoneAt(layout, layout.tunnel.x, 9)).toBe('tunnel');
    expect(zoneAt(layout, plaza.photo.x, plaza.photo.z)).toBe('photo-spot');
    expect(zoneAt(layout, plaza.meet.x, plaza.meet.z)).toBe('meet-spot');
    expect(zoneAt(layout, layout.cheerZone.x - 4, layout.cheerZone.z)).toBe('cheer-zone');
    expect(zoneAt(layout, layout.tunnel.x, 20)).toBe('district-approach');
    expect(zoneAt(layout, square.x, square.z)).toBe('district-square');
    expect(zoneAt(layout, square.x - 25, square.z)).toBe('district-left');
    expect(zoneAt(layout, square.x + 25, square.z)).toBe('district-right');
    expect(zoneAt(layout, square.x - 10, square.z + square.depth / 2 - 2)).toBe('district-waterfront');
    expect(zoneAt(layout, FAN_MEETING.x, FAN_MEETING.z)).toBe('fan-table');
    expect(zoneAt(layout, MEMORY_SPOT.x, MEMORY_SPOT.z)).toBe('memory-spot');
  });

  it('gives every spawn position a zone and keeps the legacy North End coarse', () => {
    for (const { layout } of STADIUMS) {
      for (let slot = 0; slot < 6; slot++) {
        const spawn = layout.spawnPosition(slot), terrace = layout.terraceSpawn(slot);
        expect(zoneAt(layout, spawn.x, spawn.z)).toBeTypeOf('string');
        expect(zoneAt(layout, terrace.x, terrace.z)).toBeTypeOf('string');
      }
    }
    const legacy = getStadium('north-end').layout;
    expect(zoneAt(legacy, CHEER_ZONE.x, CHEER_ZONE.z)).toBe('cheer-zone');
    expect(zoneAt(legacy, legacy.worldLimits.minX + 0.5, legacy.worldLimits.minZ + 0.5)).toBe('ground');
  });

  it('keeps event names within GA4 limits', () => {
    for (const name of ANALYTICS_EVENTS) expect(name).toMatch(/^[a-z][a-z_]{0,39}$/);
  });
});

describe('ZoneTracker', () => {
  it('enters on the first sample and ignores a short step across a border', () => {
    const zones = new ZoneTracker();
    expect(zones.update('tunnel', 0)).toEqual([{ type: 'enter', zone: 'tunnel' }]);
    expect(zones.update('pitch', 1000)).toEqual([]);
    expect(zones.update('tunnel', 1000 + ZONE_SETTLE_MS - 1)).toEqual([]);
    expect(zones.update('pitch', 5000)).toEqual([]);
    expect(zones.zone).toBe('tunnel');
  });

  it('ends the dwell when the fan first reached the next area', () => {
    const zones = new ZoneTracker();
    zones.update('tunnel', 0);
    zones.update('pitch', 4000);
    expect(zones.update('pitch', 4000 + ZONE_SETTLE_MS)).toEqual([
      { type: 'exit', zone: 'tunnel', dwellMs: 4000 }, { type: 'enter', zone: 'pitch' },
    ]);
    expect(zones.flush(10_000)).toEqual([{ type: 'exit', zone: 'pitch', dwellMs: 6000 }]);
    expect(zones.zone).toBeNull();
    expect(zones.flush(11_000)).toEqual([]);
  });

  it('confirms a settled area on flush even when no later sample arrived', () => {
    const zones = new ZoneTracker();
    zones.update('stands', 0);
    zones.update('cheer-zone', 2000);
    expect(zones.flush(9000)).toEqual([
      { type: 'exit', zone: 'stands', dwellMs: 2000 }, { type: 'enter', zone: 'cheer-zone' },
      { type: 'exit', zone: 'cheer-zone', dwellMs: 7000 },
    ]);
  });
});
