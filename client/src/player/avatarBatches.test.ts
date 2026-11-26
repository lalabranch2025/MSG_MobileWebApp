import { describe, expect, it } from 'vitest';
import { batchCapacity, kitKey, planAvatarBatches } from './avatarBatches';
import { TEAM_KITS, neutralKit } from '../../../shared/teamKits';

describe('avatar batches', () => {
  it('groups fans by kit in arrival order with stable slots and one shadow each', () => {
    const plan = planAvatarBatches([
      { id: 'a', batch: 'liverpool' }, { id: 'b', batch: 'tottenham' },
      { id: 'c', batch: 'liverpool' }, { id: 'd', batch: 'liverpool' },
    ]);
    expect([...plan.sizes]).toEqual([['liverpool', 3], ['tottenham', 1]]);
    expect(plan.slots.get('c')).toEqual({ batch: 'liverpool', index: 1, shadow: 2 });
    expect(plan.slots.get('b')).toEqual({ batch: 'tottenham', index: 0, shadow: 1 });
  });

  it('gives hat wearers a slot in their hat batch and leaves the bare-headed out', () => {
    const plan = planAvatarBatches([
      { id: 'a', batch: 'liverpool', hat: 'cap:red' }, { id: 'b', batch: 'liverpool', hat: null },
      { id: 'c', batch: 'tottenham', hat: 'cap:red' }, { id: 'd', batch: 'liverpool', hat: 'beanie:red' },
    ]);
    expect([...plan.hatSizes]).toEqual([['cap:red', 2], ['beanie:red', 1]]);
    expect(plan.slots.get('c')?.hat).toEqual({ batch: 'cap:red', index: 1 });
    expect(plan.slots.get('b')?.hat).toBeUndefined();
    expect(plan.slots.get('d')).toEqual({ batch: 'liverpool', index: 2, shadow: 3, hat: { batch: 'beanie:red', index: 0 } });
  });

  it('keys kits by club, and neutral kits by shirt colour', () => {
    expect(kitKey(TEAM_KITS.arsenal)).toBe('arsenal');
    expect(kitKey(neutralKit('#507cac'))).not.toBe(kitKey(neutralKit('#2a9778')));
  });

  it('grows capacity in steps so arrivals rarely recreate meshes', () => {
    expect([1, 4, 5, 8, 9, 20].map(batchCapacity)).toEqual([4, 4, 8, 8, 16, 32]);
  });
});
