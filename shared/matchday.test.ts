import { describe, expect, it } from 'vitest';
import { CHEER_TOOLS, EQUIPMENT_LABELS, equipmentForStadium, fanKitForStadium, fanPropsFor, isCheerTool } from './matchday.js';
import { TEAM_KITS } from './teamKits.js';

describe('fanPropsFor', () => {
  it('colours props by the supported club, not the stadium', () => {
    expect(fanPropsFor('tottenham', 'anfield')).toMatchObject(fanKitForStadium('tottenham'));
    expect(fanPropsFor('liverpool', 'tottenham')).toMatchObject(fanKitForStadium('anfield'));
    expect(fanPropsFor('liverpool', 'anfield').prop).not.toBe(fanPropsFor('tottenham', 'anfield').prop);
  });

  it('keeps the stadium colours for fans without a team', () => {
    expect(fanPropsFor(null, 'tottenham')).toMatchObject(fanKitForStadium('tottenham'));
    expect(fanPropsFor('unknown-club', 'anfield')).toMatchObject(fanKitForStadium('anfield'));
  });

  it('gives every kit club a prop colour with a different trim', () => {
    for (const club of Object.keys(TEAM_KITS)) {
      const props = fanPropsFor(club, 'anfield');
      expect(props.prop).toMatch(/^#[0-9a-f]{6}$/i);
      expect(props.trim).not.toBe(props.prop);
    }
  });
});

describe('equipmentForStadium', () => {
  const stadiums = ['anfield', 'old-trafford', 'emirates', 'tottenham'];

  it('offers the club props first, then the four cheering tools at every matchday stadium', () => {
    expect(equipmentForStadium('anfield')).toEqual(['scarf', ...CHEER_TOOLS]);
    expect(equipmentForStadium('old-trafford')).toEqual(['flag-stripes', 'flag-checks', 'flag-diagonal', ...CHEER_TOOLS]);
    for (const stadium of stadiums) {
      const offered = equipmentForStadium(stadium);
      expect(offered.slice(-CHEER_TOOLS.length), stadium).toEqual([...CHEER_TOOLS]);
      expect(offered.filter(isCheerTool)).toHaveLength(CHEER_TOOLS.length);
      expect(new Set(offered).size).toBe(offered.length);
    }
  });

  it('gives no props in the indoor venues', () => {
    expect(equipmentForStadium('chicken-shop')).toEqual([]);
    expect(equipmentForStadium('corner-flag')).toEqual([]);
  });

  it('names every tool and tells tools from club props', () => {
    for (const tool of CHEER_TOOLS) expect(EQUIPMENT_LABELS[tool]).toMatch(/\S/);
    expect(isCheerTool('taegeukgi')).toBe(true);
    expect(isCheerTool('scarf')).toBe(false);
    expect(isCheerTool(null)).toBe(false);
  });
});
