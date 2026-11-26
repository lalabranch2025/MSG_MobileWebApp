import { describe, expect, it } from 'vitest';
import { chosenEquipment, chosenTeam } from './avatarChoice.js';

describe('entry locker choices', () => {
  const teams = ['liverpool', 'tottenham'];

  it('keeps a team from this match or no team, and otherwise wears the home side', () => {
    expect(chosenTeam('tottenham', teams)).toBe('tottenham');
    expect(chosenTeam(null, teams)).toBeNull();
    expect(chosenTeam(undefined, teams)).toBe('liverpool');
    expect(chosenTeam('arsenal', teams)).toBe('liverpool');
    expect(chosenTeam(42, teams)).toBe('liverpool');
  });

  it('keeps only a prop the stadium offers', () => {
    expect(chosenEquipment('scarf', 'anfield')).toBe('scarf');
    expect(chosenEquipment('flag-checks', 'anfield')).toBeNull();
    expect(chosenEquipment('flag-checks', 'old-trafford')).toBe('flag-checks');
    expect(chosenEquipment('scarf', 'corner-flag')).toBeNull();
    expect(chosenEquipment(undefined, 'anfield')).toBeNull();
    expect(chosenEquipment({}, 'anfield')).toBeNull();
  });
});
