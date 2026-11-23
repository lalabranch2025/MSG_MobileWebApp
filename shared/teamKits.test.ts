import { describe, expect, it } from 'vitest';
import { CLUBS } from './clubs.js';
import { KITLESS_CLUBS, TEAM_KITS, neutralKit, teamKit } from './teamKits.js';

const REGIONS = ['shirt', 'sleeves', 'sidePanel', 'collar', 'collarTrim', 'cuff', 'cuffTrim', 'shorts', 'shortsTrim',
  'socks', 'sockBand', 'number', 'cap'] as const;

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

describe('team kits', () => {
  it('cover every club with valid colours', () => {
    expect(KITLESS_CLUBS).toEqual([]);
    for (const club of CLUBS) {
      const kit = TEAM_KITS[club.id];
      expect(kit.clubId).toBe(club.id);
      for (const region of REGIONS) expect(kit[region], `${club.id}.${region}`).toMatch(/^#[0-9a-f]{6}$/);
      expect(['crew', 'polo']).toContain(kit.collarStyle);
    }
  });

  it('keep the back number readable on the shirt', () => {
    for (const kit of Object.values(TEAM_KITS)) {
      const [light, dark] = [luminance(kit.number), luminance(kit.shirt)].sort((a, b) => b - a);
      expect((light + 0.05) / (dark + 0.05), kit.clubId).toBeGreaterThanOrEqual(3);
    }
  });

  it('fall back to the jersey colour without a team', () => {
    expect(teamKit(undefined, '#507cac')).toEqual(neutralKit('#507cac'));
    expect(teamKit('unknown-club', '#507cac').shirt).toBe('#507cac');
    expect(teamKit('tottenham', '#507cac').shirt).toBe('#f5f5f0');
  });
});
