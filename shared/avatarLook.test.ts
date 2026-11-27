import { describe, expect, it } from 'vitest';
import { chosenLook, DEFAULT_LOOK, FUR_COLOURS, FURS, HAT_LABELS, HATS, isFur, isHat, lookOf } from './avatarLook.js';

describe('bear look', () => {
  it('offers six distinct fur colours with the honey bear first', () => {
    expect(FURS).toHaveLength(6);
    expect(FURS[0]).toBe('honey');
    expect(FUR_COLOURS.honey).toMatchObject({ fur: '#c99565', muzzle: '#f3d2a6' });
    expect(new Set(FURS.map(fur => FUR_COLOURS[fur].fur)).size).toBe(6);
    expect(new Set(FURS.map(fur => FUR_COLOURS[fur].label)).size).toBe(6);
  });

  it('keeps a known fur and replaces anything else with the default', () => {
    expect(chosenLook({ fur: 'cocoa' })).toEqual({ fur: 'cocoa', hat: 'none' });
    expect(chosenLook({ fur: 'cocoa', hat: 'beanie' })).toEqual({ fur: 'cocoa', hat: 'beanie' });
    expect(chosenLook({ fur: 'pink', hat: 'crown' })).toEqual(DEFAULT_LOOK);
    expect(chosenLook('cocoa')).toEqual(DEFAULT_LOOK);
    expect(chosenLook(undefined)).toEqual(DEFAULT_LOOK);
    expect(isFur('grey')).toBe(true);
    expect(isFur('constructor')).toBe(false);
    expect(lookOf({})).toEqual(DEFAULT_LOOK);
    expect(lookOf({ look: { fur: 'cream' } })).toEqual({ fur: 'cream', hat: 'none' });
  });

  it('offers no hat first and three hats with their own names', () => {
    expect(HATS).toEqual(['none', 'cap', 'beanie', 'bucket']);
    expect(new Set(HATS.map(hat => HAT_LABELS[hat])).size).toBe(4);
    expect(isHat('bucket')).toBe(true);
    expect(isHat('toString')).toBe(false);
  });
});
