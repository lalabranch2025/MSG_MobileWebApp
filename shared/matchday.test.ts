import { describe, expect, it } from 'vitest';
import { fanKitForStadium, fanPropsFor } from './matchday.js';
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
