import { describe, expect, it } from 'vitest';
import { chosenLook, DEFAULT_LOOK, FUR_COLOURS, FURS, isFur, lookOf } from './avatarLook.js';

describe('bear look', () => {
  it('offers six distinct fur colours with the honey bear first', () => {
    expect(FURS).toHaveLength(6);
    expect(FURS[0]).toBe('honey');
    expect(FUR_COLOURS.honey).toMatchObject({ fur: '#c99565', muzzle: '#f3d2a6' });
    expect(new Set(FURS.map(fur => FUR_COLOURS[fur].fur)).size).toBe(6);
    expect(new Set(FURS.map(fur => FUR_COLOURS[fur].label)).size).toBe(6);
  });

  it('keeps a known fur and replaces anything else with the default', () => {
    expect(chosenLook({ fur: 'cocoa' })).toEqual({ fur: 'cocoa' });
    expect(chosenLook({ fur: 'pink' })).toEqual(DEFAULT_LOOK);
    expect(chosenLook('cocoa')).toEqual(DEFAULT_LOOK);
    expect(chosenLook(undefined)).toEqual(DEFAULT_LOOK);
    expect(isFur('grey')).toBe(true);
    expect(isFur('constructor')).toBe(false);
    expect(lookOf({})).toEqual(DEFAULT_LOOK);
    expect(lookOf({ look: { fur: 'cream' } })).toEqual({ fur: 'cream' });
  });
});
