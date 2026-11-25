import type { Seat } from '../../../../shared/seats';
import type { Terrace } from '../../../../shared/terraces';

/** 5×7 seat-pixel glyphs; rows run top to bottom as seen from the pitch. */
const GLYPHS: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
};
const GLYPH_ROWS = 7;

export interface SeatMosaic {
  terraceId: string;
  /** One or more lines of capitals and spaces, top line first. */
  lines: readonly string[];
  /** Seat row of the top pixel row; row 0 is the front row. */
  topRow: number;
  /** Seat columns per glyph column, fractional allowed; a seat row is about twice as tall as a column is wide. */
  scaleX?: number;
  /** Empty glyph columns between letters, and the width of a space. */
  letterGap?: number;
  wordGap?: number;
}

/**
 * Lettering painted in white chairs, after the real stands: "L F C" on the Kop,
 * "STRETFORD END" and "MANCHESTER / UNITED" at Old Trafford. Only chair colours
 * change, so seat IDs, positions and the server's occupancy rules are untouched.
 */
export const SEAT_MOSAICS: Readonly<Record<string, readonly SeatMosaic[]>> = {
  anfield: [{ terraceId: 'far', lines: ['L F C'], topRow: 10, scaleX: 2, letterGap: 1, wordGap: 4 }],
  'old-trafford': [
    { terraceId: 'far', lines: ['STRETFORD END'], topRow: 10, wordGap: 4 },
    { terraceId: 'left', lines: ['MANCHESTER', 'UNITED'], topRow: 15, scaleX: 1.5 },
  ],
};

/** Pixel columns of one line, before horizontal scaling. */
function linePixels(text: string, letterGap: number, wordGap: number): string[] {
  const rows = Array.from({ length: GLYPH_ROWS }, () => '');
  const words = text.split(' ').filter(Boolean);
  words.forEach((word, wordIndex) => {
    [...word].forEach((letter, letterIndex) => {
      const glyph = GLYPHS[letter];
      if (!glyph) throw new Error(`No seat glyph for "${letter}"`);
      for (let row = 0; row < GLYPH_ROWS; row++) {
        rows[row] += (letterIndex ? '0'.repeat(letterGap) : '') + glyph[row];
      }
    });
    if (wordIndex < words.length - 1) for (let row = 0; row < GLYPH_ROWS; row++) rows[row] += '0'.repeat(wordGap);
  });
  return rows;
}

/**
 * Seat indices drawn in the secondary colour. Text is laid out over the chairs that
 * exist, skipping aisle columns, so a stair splits a letter as it does in real stands
 * without losing any of its pixels. Columns are counted from the pitch viewer's left.
 */
export function seatMosaicIndices(stadiumId: string, seats: readonly Seat[], terraces: readonly Terrace[]): Set<number> {
  const marked = new Set<number>();
  for (const mosaic of SEAT_MOSAICS[stadiumId] ?? []) {
    const terrace = terraces.find(value => value.id === mosaic.terraceId);
    if (!terrace) continue;
    const chairColumns = Array.from({ length: terrace.columns }, (_, column) => column)
      .filter(column => !terrace.aisleColumns.includes(column))
      // Local columns run right-to-left for someone on the pitch facing the stand.
      .reverse();
    const scaleX = mosaic.scaleX ?? 1;
    const pixels = new Map<string, boolean>();
    mosaic.lines.forEach((text, line) => {
      const rows = linePixels(text, mosaic.letterGap ?? 1, mosaic.wordGap ?? 3);
      const width = Math.round(rows[0].length * scaleX);
      if (width > chairColumns.length) throw new Error(`"${text}" needs ${width} chairs on ${terrace.id}`);
      const start = Math.floor((chairColumns.length - width) / 2);
      const top = mosaic.topRow - line * (GLYPH_ROWS + 1);
      if (top - GLYPH_ROWS + 1 < 0 || top >= terrace.rows) throw new Error(`"${text}" does not fit the rows of ${terrace.id}`);
      for (let row = 0; row < GLYPH_ROWS; row++) {
        for (let x = 0; x < width; x++) {
          if (rows[row][Math.min(rows[row].length - 1, Math.floor(x / scaleX))] === '1') pixels.set(`${top - row}:${chairColumns[start + x]}`, true);
        }
      }
    });
    for (const [index, seat] of seats.entries()) {
      if (seat.terraceId === terrace.id && pixels.has(`${seat.row}:${seat.column}`)) marked.add(index);
    }
  }
  return marked;
}

export function hasSeatMosaic(stadiumId: string, terraceId: string | undefined): boolean {
  return (SEAT_MOSAICS[stadiumId] ?? []).some(mosaic => mosaic.terraceId === terraceId);
}
