import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { createStadiumCrew } from '../../../../shared/stadiumCrew';
import { isWalkable, moveWithinWorld } from '../../../../shared/movement';
import { terraceLocal } from '../../../../shared/terraces';
import { AD_BOARD, adBoardModules, PLAZA_BILLBOARD, plazaBillboard, UPPER_BAND, upperBandModules } from './adBoardLayout';
import { AD_CREATIVES } from './adCreatives';
import { FASCIA, getUpperTierFascia } from './decorativeStands';

describe.each(['anfield', 'tottenham', 'old-trafford', 'emirates'])('%s pitch-side ad boards', id => {
  const { layout } = getStadium(id);
  const field = layout.field!;
  const modules = adBoardModules(field);
  const half = field.width / 2;

  it('rings the pitch outside the goal nets and the crew, inside the stand fronts', () => {
    expect(modules.length).toBeGreaterThan(30);
    for (const module of modules) {
      const side = Math.abs(Math.sin(module.yaw)) > 0.5;
      const fromLine = side ? Math.abs(module.x - field.centerX) - half
        : module.z < field.centerZ ? field.farZ - module.z : module.z - field.nearZ;
      expect(fromLine).toBeCloseTo(AD_BOARD.offset, 6);
      // Goal nets reach 2 m behind the line; stands begin 5 m out.
      expect(fromLine).toBeGreaterThan(2.5);
      expect(fromLine + AD_BOARD.depth + AD_BOARD.height * Math.sin(AD_BOARD.tilt)).toBeLessThan(3.6);
    }
    // Crew keep their real places: cameras and ball kids in front, stewards behind the boards.
    for (const station of createStadiumCrew(layout).stations) {
      for (const module of modules) {
        const side = Math.abs(Math.sin(module.yaw)) > 0.5;
        const across = side ? Math.abs(station.x - module.x) : Math.abs(station.z - module.z);
        const along = side ? Math.abs(station.z - module.z) : Math.abs(station.x - module.x);
        if (along < module.length / 2 + 0.4) expect(across, station.id).toBeGreaterThan(0.25);
      }
    }
  });

  it('never blocks a walker: every board line is crossed without a stop', () => {
    for (const module of modules) {
      expect(isWalkable(module.x, module.z, layout)).toBe(true);
      const inward = { x: Math.sin(module.yaw), z: Math.cos(module.yaw) };
      // Walk 1.5 m from the stand side across the board, avoiding the goal mouths.
      const along = Math.abs(Math.sin(module.yaw)) > 0.5 ? { x: 0, z: 0 } : { x: module.x > field.centerX ? 1.5 : -1.5, z: 0 };
      const start = { x: module.x + along.x - inward.x * 0.6, z: module.z - inward.z * 0.6 };
      if (!isWalkable(start.x, start.z, layout) || Math.abs(start.x - field.centerX) < 6) continue;
      // Behind the boards beside halfway the dugouts are solid; there the bench, not the board, stops a walker.
      const target = { x: start.x + inward.x * 1.5, z: start.z + inward.z * 1.5 };
      if ((layout.dugouts ?? []).some(dugout => Math.abs(target.x - dugout.x) < dugout.width / 2 + 0.4
        && Math.abs(target.z - dugout.z) < dugout.depth / 2 + 0.4)) continue;
      const end = moveWithinWorld(start.x, start.z, inward.x * 1.5, inward.z * 1.5, layout);
      expect(Math.hypot(end.x - start.x - inward.x * 1.5, end.z - start.z - inward.z * 1.5)).toBeLessThan(1e-6);
    }
  });
});

describe.each(['anfield', 'old-trafford', 'emirates'])('%s upper-tier LED ribbon', id => {
  const stadium = getStadium(id);
  const fascia = getUpperTierFascia(stadium);
  const modules = upperBandModules(fascia);
  const field = stadium.layout.field!;

  it('covers the front of every upper tier, inside its housing and facing the pitch', () => {
    expect(fascia.length).toBeGreaterThanOrEqual(4);
    for (const span of fascia) {
      const panels = modules.filter(module => module.section === span.section);
      expect(panels.length, span.section).toBeGreaterThan(0);
      const covered = panels.reduce((sum, panel) => sum + panel.length, 0);
      expect(covered / span.width, span.section).toBeGreaterThan(0.95);
      for (const panel of panels) {
        const local = terraceLocal(span.terrace, panel.x, panel.z);
        // Just proud of the fascia's pitch side and within its height.
        expect(span.d - span.depth / 2 - local.d).toBeCloseTo(UPPER_BAND.proud, 6);
        expect(panel.y).toBeGreaterThan(span.top - FASCIA.below);
        expect(panel.y + panel.height).toBeLessThan(span.top + FASCIA.above);
        expect(Math.abs(local.u) + panel.length / 2).toBeLessThan(span.width / 2);
        // The face normal points toward the pitch centre.
        const toPitch = { x: field.centerX - panel.x, z: field.centerZ - panel.z };
        expect(Math.sin(panel.yaw) * toPitch.x + Math.cos(panel.yaw) * toPitch.z).toBeGreaterThan(0);
      }
    }
  });

  it('hangs above head height, out of reach of anyone walking below', () => {
    for (const module of modules) expect(module.y).toBeGreaterThan(2.2);
  });
});

it('Tottenham keeps its single tier and roof, so it has no upper ribbon', () => {
  expect(getUpperTierFascia(getStadium('tottenham'))).toEqual([]);
});

it('rotates the Coupang Play creatives with the others', () => {
  const ids = AD_CREATIVES.map(creative => creative.id);
  expect(ids).toContain('coupang-play');
  expect(ids).toContain('coupang-play-watch');
  expect(new Set(ids).size).toBe(ids.length);
});

describe.each(['anfield', 'tottenham', 'old-trafford', 'emirates'])('%s plaza billboard', id => {
  const { layout } = getStadium(id);
  const district = layout.cityDistrict!;
  const billboard = plazaBillboard(district)!;
  const building = district.buildings.find(b => b.id === billboard.buildingId)!;
  const square = district.square;

  it('hangs on the square-facing wall of the first building right of the gate, above its sign and below its roof', () => {
    expect(billboard).not.toBeNull();
    expect(building.x).toBeGreaterThan(square.x);
    expect(billboard.x + PLAZA_BILLBOARD.depth).toBeCloseTo(building.x - building.width / 2, 6);
    expect(Math.abs(billboard.z - building.z) + billboard.length / 2).toBeLessThan(building.depth / 2);
    // Shop signs run 3.8 ± 0.54 m; the panel clears them and the roof.
    expect(billboard.base).toBeGreaterThan(4.34 + 1);
    expect(billboard.base + billboard.height).toBeLessThan(building.height);
    // Faces -x, toward the middle of the square and the gate.
    expect(Math.sin(billboard.yaw)).toBeCloseTo(-1, 6);
    expect(billboard.x).toBeGreaterThan(square.x);
  });

  it('is seen across the square: no building stands between it and the square centre or the gate', () => {
    const others = district.buildings.filter(b => b.id !== building.id);
    for (const from of [{ x: square.x, z: square.z }, { x: 2.45, z: 26 }]) {
      for (let t = 0.02; t < 1; t += 0.02) {
        const x = from.x + (billboard.x - from.x) * t, z = from.z + (billboard.z - from.z) * t;
        for (const b of others) {
          const inside = Math.abs(x - b.x) < b.width / 2 && Math.abs(z - b.z) < b.depth / 2;
          expect(inside, `${b.id} at ${t.toFixed(2)}`).toBe(false);
        }
      }
    }
  });

  it('adds nothing to walking: the wall in front of the billboard is still walkable up to the building', () => {
    expect(isWalkable(billboard.x - 0.6, billboard.z, layout)).toBe(true);
  });
});