import { describe, expect, it } from 'vitest';
import { CLUB_HISTORY_OPENERS, clubHistory, clubHistoryPoint } from './clubHistory.js';
import { MATCHDAY_PHASES, isMatchdayStadium } from './matchday.js';
import { isWalkable } from './movement.js';
import { STADIUMS, getStadium } from './stadiums.js';

const HOME_GROUNDS = STADIUMS.filter(stadium => isMatchdayStadium(stadium.id)).map(stadium => stadium.id);

describe.each(HOME_GROUNDS)('%s club history', id => {
  const chapters = clubHistory(id);
  const { layout } = getStadium(id);

  it('tells the beginning, the ground, its best day and a day to remember, in that order', () => {
    expect(chapters.map(chapter => chapter.kind)).toEqual(['origin', 'ground', 'glory', 'memory']);
  });

  it('keeps each chapter short enough to read on a phone at night', () => {
    for (const chapter of chapters) {
      expect(chapter.title.length).toBeGreaterThan(0);
      expect(chapter.text.length).toBeLessThanOrEqual(170);
      expect(chapter.text.split(/(?<=[.?!])\s/).length).toBeLessThanOrEqual(4);
    }
  });

  it('points at its ground from a spot a fan can walk to', () => {
    const looks = chapters.flatMap(chapter => chapter.look ? [chapter.look] : []);
    expect(looks.length).toBeGreaterThan(0);
    for (const look of looks) {
      const point = clubHistoryPoint(layout, look.place);
      expect(isWalkable(point.x, point.z, layout), `${look.label} at ${point.x}, ${point.z}`).toBe(true);
      expect(look.bubble.length).toBeLessThanOrEqual(30);
    }
  });

  it('tells a remembrance quietly, with nowhere to send the fan', () => {
    for (const chapter of chapters.filter(chapter => chapter.solemn)) expect(chapter.look).toBeUndefined();
  });
});

describe('club history', () => {
  it('has a story for every home ground with a fan square and none elsewhere', () => {
    expect(HOME_GROUNDS).toEqual(expect.arrayContaining(['anfield', 'tottenham', 'old-trafford', 'emirates']));
    expect(clubHistory('chicken-shop')).toEqual([]);
    expect(clubHistory('north-end')).toEqual([]);
  });

  it('remembers Hillsborough and Munich at the grounds of those clubs', () => {
    expect(clubHistory('anfield').find(chapter => chapter.solemn)?.text).toContain('힐스버러');
    expect(clubHistory('old-trafford').find(chapter => chapter.solemn)?.text).toContain('뮌헨');
  });

  it('stands behind the far goal line for a home end and on the pitch for the Emirates clock', () => {
    for (const id of ['anfield', 'old-trafford', 'tottenham']) {
      const { layout } = getStadium(id);
      expect(clubHistory(id).find(chapter => chapter.look)?.look?.place).toBe('home-end');
      expect(clubHistoryPoint(layout, 'home-end').z).toBeLessThan(layout.field!.farZ);
    }
    const emirates = getStadium('emirates').layout;
    const clock = clubHistoryPoint(emirates, 'clock-end');
    expect(clock.z).toBeLessThan(emirates.field!.nearZ);
    expect(clock.z).toBeGreaterThan(emirates.field!.farZ);
  });

  it('has an opening line for every matchday phase', () => {
    for (const phase of MATCHDAY_PHASES) expect(CLUB_HISTORY_OPENERS[phase]).toBeTruthy();
  });
});
