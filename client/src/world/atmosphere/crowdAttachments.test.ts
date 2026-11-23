import { describe, expect, it } from 'vitest';
import { createAttachmentGeometry, FAR_ATTACHMENTS, HATS, NEAR_ATTACHMENTS } from './crowdAttachments';
import { createFanGeometry } from './npcGeometry';

describe('crowd attachments', () => {
  const base = createFanGeometry(true);
  base.computeBoundingBox();

  it('carry colour slots and shades like the base fan, so one palette material draws them all', () => {
    expect(base.getAttribute('crowdSlot')).toBeDefined();
    expect(base.getAttribute('crowdShade')).toBeDefined();
    for (const key of [...NEAR_ATTACHMENTS, ...FAR_ATTACHMENTS]) {
      const geometry = createAttachmentGeometry(key);
      expect(Object.keys(geometry.attributes).sort(), key).toEqual(['color', 'crowdShade', 'crowdSlot', 'normal', 'position']);
      expect(geometry.index, key).not.toBeNull();
      expect(geometry.index!.count / 3, key).toBeLessThanOrEqual(60);
    }
  });

  it('puts every hat on top of the head and keeps attachments within the seated fan', () => {
    for (const key of [...HATS, 'farHat' as const]) {
      const hat = createAttachmentGeometry(key); hat.computeBoundingBox();
      expect(hat.boundingBox!.max.y, key).toBeGreaterThan(base.boundingBox!.max.y);
      expect(hat.boundingBox!.min.y, key).toBeGreaterThan(1.25);
    }
    for (const key of NEAR_ATTACHMENTS) {
      const part = createAttachmentGeometry(key); part.computeBoundingBox();
      expect(part.boundingBox!.min.y, key).toBeGreaterThan(0.5);
      expect(Math.abs(part.boundingBox!.min.x), key).toBeLessThan(0.3);
    }
  });
});
