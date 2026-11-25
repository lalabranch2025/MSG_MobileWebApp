import { describe, expect, it } from 'vitest';
import { getStadium } from '../../../../shared/stadiums';
import { SEAT_MOSAICS, seatMosaicIndices } from './seatMosaic';

describe('seat mosaics', () => {
  for (const stadiumId of Object.keys(SEAT_MOSAICS)) {
    it(`fits the ${stadiumId} lettering on existing chairs`, () => {
      const { layout } = getStadium(stadiumId);
      const marked = seatMosaicIndices(stadiumId, layout.seats, layout.terraces ?? []);
      expect(marked.size).toBeGreaterThan(40);
      // Every marked chair belongs to a lettered stand; nothing else changes colour.
      const stands = new Set(SEAT_MOSAICS[stadiumId].map(mosaic => mosaic.terraceId));
      for (const index of marked) expect(stands.has(layout.seats[index].terraceId!)).toBe(true);
    });
  }

  it('spells STRETFORD END across the Stretford End from the pitch viewer\'s left', () => {
    const { layout } = getStadium('old-trafford');
    const marked = seatMosaicIndices('old-trafford', layout.seats, layout.terraces ?? []);
    const far = layout.terraces!.find(terrace => terrace.id === 'far')!;
    // The S starts with its top bar on the viewer's left, which is the high local column side.
    const topRow = [...marked].map(index => layout.seats[index]).filter(seat => seat.terraceId === 'far' && seat.row === 10);
    const columns = topRow.map(seat => seat.column!);
    expect(Math.max(...columns)).toBeGreaterThan(far.columns / 2 + 30);
    expect(Math.min(...columns)).toBeLessThan(far.columns / 2 - 30);
  });

  it('leaves stadiums without lettering untouched', () => {
    const { layout } = getStadium('tottenham');
    expect(seatMosaicIndices('tottenham', layout.seats, layout.terraces ?? []).size).toBe(0);
  });
});
