import { describe, expect, it } from 'vitest';
import { colouredBox, createFanGeometry } from './npcGeometry';
import { createCrewTorso } from './crewGeometry';

describe('NPC geometry cost', () => {
  it('shares box corners and drops only the hidden downward face when asked', () => {
    const closed = colouredBox(1, 1, 1, '#ffffff'), open = colouredBox(1, 1, 1, '#ffffff', true);
    expect(closed.index!.count).toBe(36);
    expect(open.index!.count).toBe(30);
    expect(closed.getAttribute('position').count).toBe(24);
    const normals = closed.getAttribute('normal');
    const kept = Array.from(open.index!.array).map(i => normals.getY(i));
    expect(kept.some(y => y < -0.5)).toBe(false);
    expect(kept.some(y => y > 0.5)).toBe(true);
  });

  it('draws a distant seated fan with 30 triangles over 72 shared vertices', () => {
    const distant = createFanGeometry(true, '#b33241', false, true);
    expect(distant.index!.count / 3).toBe(30);
    expect(distant.getAttribute('position').count).toBe(72);
    expect(distant.getAttribute('color').count).toBe(72);
  });

  it('keeps crew parts indexed so they merge with the same attribute layout', () => {
    const torso = createCrewTorso('steward');
    expect(torso.index).not.toBeNull();
    expect(Object.keys(torso.attributes).sort()).toEqual(['color', 'normal', 'position']);
  });
});
