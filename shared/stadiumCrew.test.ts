import { describe, expect, it } from 'vitest';
import { canStepBetween, isWalkable } from './movement.js';
import { createStadiumCrew, crewBudget, vendorPoint } from './stadiumCrew.js';
import { getStadium } from './stadiums.js';
import { isTerraceAisle } from './terraces.js';

const CLUB_STADIUMS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];

describe.each(CLUB_STADIUMS)('%s matchday crew', id => {
  const stadium = getStadium(id), layout = stadium.layout, field = layout.field!;
  const plan = createStadiumCrew(layout);

  it('derives the same crew roster from shared field, goal and terrace data', () => {
    const roles = plan.stations.reduce<Record<string, number>>((counts, station) =>
      ({ ...counts, [station.role]: (counts[station.role] ?? 0) + 1 }), {});
    expect(roles).toEqual({ steward: 10, photographer: 6, camera: 4, ballkid: 6 });
    expect(plan.vendors).toHaveLength(4);
    expect(crewBudget(plan, false)).toEqual({ stations: 26, vendors: 4 });
    expect(crewBudget(plan, true)).toEqual({ stations: 12, vendors: 2 });
    expect(new Set([...plan.stations.map(s => s.id), ...plan.vendors.map(v => v.id)]).size)
      .toBe(plan.stations.length + plan.vendors.length);
  });

  it('keeps stations on the apron, off the pitch and outside both goal nets', () => {
    for (const station of plan.stations) {
      expect(isWalkable(station.x, station.z, layout), station.id).toBe(true);
      const onPitch = Math.abs(station.x - field.centerX) <= field.width / 2
        && station.z <= field.nearZ && station.z >= field.farZ;
      expect(onPitch, station.id).toBe(false);
      for (const goal of layout.goals!) {
        const behind = (station.z - goal.z) * goal.direction;
        const inNet = Math.abs(station.x - goal.x) <= goal.width / 2 + 0.6 && behind >= -0.6 && behind <= goal.depth + 0.6;
        expect(inNet, `${station.id} near ${goal.id} goal`).toBe(false);
      }
      for (const other of plan.stations) if (other !== station)
        expect(Math.hypot(other.x - station.x, other.z - station.z), `${station.id}/${other.id}`).toBeGreaterThan(1.5);
    }
  });

  it('leaves every arrival spot clear so nobody spawns inside a crew member', () => {
    const spawns = [
      ...Array.from({ length: 24 }, (_, index) => layout.spawnPosition(index)),
      ...Array.from({ length: layout.terraceSpawnCount }, (_, index) => layout.terraceSpawn(index)),
    ];
    for (const station of plan.stations) for (const spawn of spawns)
      expect(Math.hypot(spawn.x - station.x, spawn.z - station.z), station.id).toBeGreaterThan(3);
  });

  it('points stewards at the stands during play and at the pitch after the whistle', () => {
    for (const steward of plan.stations.filter(station => station.role === 'steward')) {
      const toPitch = { x: field.centerX - steward.x, z: field.centerZ - steward.z };
      const during = Math.sin(steward.yaw) * toPitch.x + Math.cos(steward.yaw) * toPitch.z;
      const after = Math.sin(steward.postYaw) * toPitch.x + Math.cos(steward.postYaw) * toPitch.z;
      expect(during, steward.id).toBeLessThan(0);
      expect(after, steward.id).toBeGreaterThan(0);
    }
  });

  it('walks vendors only along open stair aisles that real players can climb', () => {
    for (const route of plan.vendors) {
      const terrace = layout.terraces!.find(item => item.id === route.terraceId)!;
      expect(isTerraceAisle(terrace, route.u), route.id).toBe(true);
      expect(route.to).toBeGreaterThan(route.from + 5);
      for (const stop of route.stops) expect(stop > route.from && stop < route.to, route.id).toBe(true);
      let previous = vendorPoint(route, layout.terraces!, route.from);
      for (let depth = route.from + 0.05; depth <= route.to; depth += 0.05) {
        const next = vendorPoint(route, layout.terraces!, depth);
        expect(canStepBetween(previous.x, previous.z, next.x, next.z, layout), `${route.id} at ${depth.toFixed(2)}`).toBe(true);
        previous = next;
      }
    }
  });
});

it('has no crew where a stadium has no pitch or stands', () => {
  expect(createStadiumCrew(getStadium('north-end').layout)).toEqual({ stations: [], vendors: [] });
});
