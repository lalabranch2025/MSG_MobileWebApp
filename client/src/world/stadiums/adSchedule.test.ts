import { describe, expect, it } from 'vitest';
import { MATCHDAY_PHASES } from '../../../../shared/matchday';
import { AD_CAMPAIGNS, LOCAL_SHARE, type AdCampaign } from './adCampaigns';
import { AD_CREATIVES } from './adCreatives';
import { AD_ROLL_MS, AD_SLOT_MS, AD_SLOTS, adPlaylist, adSchedule, GOAL_HOLD_SECONDS, PLAYLIST_LENGTH, surfaceOffset,
  takeoverCreative, TAKEOVER_MS, type AdScheduleInput } from './adSchedule';

const STADIUMS = ['anfield', 'tottenham', 'old-trafford', 'emirates'];
const count = (list: readonly string[], ids: readonly string[]) => list.filter(id => ids.includes(id)).length;

describe('campaign plan', () => {
  it('only names creatives that exist, each once, with every stadium and phase adding up to the whole rotation', () => {
    const creatives = new Set(AD_CREATIVES.map(creative => creative.id));
    for (const campaign of AD_CAMPAIGNS) expect(creatives.has(campaign.creative), campaign.id).toBe(true);
    expect(new Set(AD_CAMPAIGNS.map(campaign => campaign.id)).size).toBe(AD_CAMPAIGNS.length);
    // Every creative is used by some campaign.
    expect(new Set(AD_CAMPAIGNS.map(campaign => campaign.creative))).toEqual(creatives);
    for (const stadiumId of STADIUMS) for (const phase of MATCHDAY_PHASES) {
      const total = AD_CAMPAIGNS.filter(campaign => !campaign.stadiums || campaign.stadiums.includes(stadiumId))
        .reduce((sum, campaign) => sum + (campaign.phaseShare?.[phase] ?? campaign.share), 0);
      expect(total, `${stadiumId} ${phase}`).toBeCloseTo(1, 9);
    }
  });

  it.each(STADIUMS)('shows two local brands at %s, a fifth of every rotation, and none from other cities', stadiumId => {
    const local = AD_CAMPAIGNS.filter(campaign => campaign.stadiums);
    const mine = local.filter(campaign => campaign.stadiums!.includes(stadiumId)).map(campaign => campaign.creative);
    const others = local.filter(campaign => !campaign.stadiums!.includes(stadiumId)).map(campaign => campaign.creative);
    expect(mine).toHaveLength(2);
    expect(others).toHaveLength(6);
    for (const slot of AD_SLOTS) for (const phase of MATCHDAY_PHASES) {
      const playlist = adPlaylist(AD_CAMPAIGNS, slot, stadiumId, phase);
      for (const creative of mine) expect(count(playlist, [creative]), `${creative} ${slot} ${phase}`).toBe(LOCAL_SHARE * PLAYLIST_LENGTH);
      expect(count(playlist, others), `${slot} ${phase}`).toBe(0);
    }
  });

  it.each(STADIUMS)('gives Coupang Play exactly a quarter of every surface and phase at %s', stadiumId => {
    for (const slot of AD_SLOTS) for (const phase of MATCHDAY_PHASES) {
      const playlist = adPlaylist(AD_CAMPAIGNS, slot, stadiumId, phase);
      expect(playlist).toHaveLength(PLAYLIST_LENGTH);
      expect(count(playlist, ['coupang-play', 'coupang-play-watch']), `${slot} ${phase}`).toBe(PLAYLIST_LENGTH / 4);
    }
  });

  it('leads with "watch together" before kick-off and the café at half-time', () => {
    const pre = adPlaylist(AD_CAMPAIGNS, 'pitch', 'anfield', 'pre');
    const halftime = adPlaylist(AD_CAMPAIGNS, 'pitch', 'anfield', 'halftime');
    expect(count(pre, ['coupang-play-watch'])).toBe(3);
    expect(count(halftime, ['daily-roast'])).toBe(4);
    expect(count(adPlaylist(AD_CAMPAIGNS, 'pitch', 'anfield', 'live'), ['daily-roast'])).toBe(2);
  });

  it('spreads each campaign through the loop instead of repeating it back to back', () => {
    for (const stadiumId of STADIUMS) for (const phase of MATCHDAY_PHASES) {
      const playlist = adPlaylist(AD_CAMPAIGNS, 'pitch', stadiumId, phase);
      playlist.forEach((id, index) => expect(playlist[(index + 1) % playlist.length], `${stadiumId} ${phase} ${index}`).not.toBe(id));
    }
  });

  it('honours surface, stadium and phase limits', () => {
    const campaigns: AdCampaign[] = [
      { id: 'everywhere', creative: 'sportverse', share: 1 },
      { id: 'upper-only', creative: 'tempo-run', share: 1, slots: ['upper'] },
      { id: 'anfield-only', creative: 'kickwave', share: 1, stadiums: ['anfield'] },
      { id: 'not-at-halftime', creative: 'respect', share: 1, phaseShare: { halftime: 0 } },
    ];
    expect(new Set(adPlaylist(campaigns, 'pitch', 'emirates', 'live'))).toEqual(new Set(['sportverse', 'respect']));
    expect(new Set(adPlaylist(campaigns, 'upper', 'anfield', 'halftime'))).toEqual(new Set(['sportverse', 'tempo-run', 'kickwave']));
    expect(adPlaylist([], 'pitch', 'anfield', 'live')).toEqual([]);
  });

  it('takes over kick-off with Coupang Play', () => {
    expect(takeoverCreative(AD_CAMPAIGNS, 'tottenham')).toBe('coupang-play');
  });
});

describe('schedule on the shared clocks', () => {
  const playlist = [0, 1, 2, 3];
  const base: AdScheduleInput = { nowMs: 0, offset: 0, playlist, takeoverRow: 9, goalRow: 10, phase: 'live',
    phaseChangedAt: undefined, matchSeconds: null, match: { goalAt: 30, duration: 60 } };
  const at = (input: Partial<AdScheduleInput>) => adSchedule({ ...base, ...input });

  it('shows everyone the same advert at the same server time and rolls in the next one', () => {
    const now = 7 * AD_SLOT_MS + 100;
    expect(at({ nowMs: now })).toEqual(at({ nowMs: now }));
    expect(at({ nowMs: now })).toMatchObject({ current: 2, next: 3, goal: false, takeover: false });
    expect(at({ nowMs: now }).progress).toBeCloseTo(100 / AD_ROLL_MS, 6);
    expect(at({ nowMs: 7 * AD_SLOT_MS + AD_ROLL_MS + 1 }).progress).toBe(1);
  });

  it('never shows the same advert on the pitch-side boards and the upper ribbon at once', () => {
    for (const stadiumId of STADIUMS) for (const phase of MATCHDAY_PHASES) {
      const pitch = adPlaylist(AD_CAMPAIGNS, 'pitch', stadiumId, phase), upper = adPlaylist(AD_CAMPAIGNS, 'upper', stadiumId, phase);
      const offset = surfaceOffset(pitch, upper);
      for (let index = 0; index < PLAYLIST_LENGTH; index++) {
        expect(pitch[index], `${stadiumId} ${phase} ${index}`).not.toBe(upper[(index + offset) % PLAYLIST_LENGTH]);
      }
    }
    const rows = Array.from({ length: PLAYLIST_LENGTH }, (_, index) => index);
    expect(at({ playlist: rows, offset: 7, nowMs: 3 * AD_SLOT_MS + 5000 }).next).toBe(10);
    expect(surfaceOffset(['a', 'a'], ['a', 'a'])).toBe(1);
  });

  it('switches to the goal screen after the demo goal, then back to the rotation', () => {
    expect(at({ matchSeconds: 30.2 })).toEqual({ current: 10, next: 10, progress: 1, goal: true, takeover: false });
    expect(at({ matchSeconds: 60 + 30 + GOAL_HOLD_SECONDS - 0.1 }).goal).toBe(true);
    expect(at({ matchSeconds: 30 + GOAL_HOLD_SECONDS }).goal).toBe(false);
    expect(at({ matchSeconds: 29.9 }).goal).toBe(false);
  });

  it('rolls the takeover in at kick-off, holds it, then rolls the rotation back in on a slot boundary', () => {
    const start = 4 * AD_SLOT_MS + 3000, end = Math.ceil((start + TAKEOVER_MS) / AD_SLOT_MS) * AD_SLOT_MS;
    const first = at({ phaseChangedAt: start, nowMs: start + 300 });
    expect(first).toMatchObject({ current: 0, next: 9, takeover: true });
    expect(first.progress).toBeCloseTo(300 / AD_ROLL_MS, 6);
    expect(at({ phaseChangedAt: start, nowMs: end - 1 })).toMatchObject({ next: 9, progress: 1, takeover: true });
    expect(end - start).toBeGreaterThanOrEqual(TAKEOVER_MS);
    const back = at({ phaseChangedAt: start, nowMs: end + 100 });
    expect(back).toMatchObject({ current: 9, next: (end / AD_SLOT_MS) % 4, takeover: false });
    expect(at({ phaseChangedAt: start, nowMs: end + AD_SLOT_MS + 1 }).current).toBe((end / AD_SLOT_MS) % 4);
  });

  it('keeps the goal screen above the takeover, and skips the takeover outside live play', () => {
    expect(at({ phaseChangedAt: 0, nowMs: 1000, matchSeconds: 31 }).goal).toBe(true);
    expect(at({ phase: 'halftime', phaseChangedAt: 0, nowMs: 1000 }).takeover).toBe(false);
    expect(at({ takeoverRow: null, phaseChangedAt: 0, nowMs: 1000 }).takeover).toBe(false);
  });
});
