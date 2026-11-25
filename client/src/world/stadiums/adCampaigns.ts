import type { MatchdayPhase } from '../../../../shared/matchday';
import type { AdSlot } from './adSchedule';

/**
 * Which creative runs where, how often and when. `share` is the fraction of a surface's
 * rotation in any phase; `phaseShare` overrides it for one matchday phase (0 removes the
 * campaign from that phase). Shares are relative weights: they need not add up to 1.
 */
export interface AdCampaign {
  id: string;
  /** An `AD_CREATIVES` id. */
  creative: string;
  share: number;
  phaseShare?: Partial<Record<MatchdayPhase, number>>;
  /** Limit to some surfaces or stadiums; omitted means everywhere. */
  slots?: readonly AdSlot[];
  stadiums?: readonly string[];
  /** Fills every surface for a few seconds when the room's match goes live. */
  kickoffTakeover?: boolean;
}

/** Two invented local brands per stadium city, shown only at that stadium. */
const LOCAL_BRANDS: Readonly<Record<string, readonly [string, string]>> = {
  anfield: ['dockline-bakery', 'mersey-cycle'],
  tottenham: ['high-road-grocer', 'lea-valley-gym'],
  'old-trafford': ['northern-loom', 'redbrick-radio'],
  emirates: ['islington-books', 'angel-noodle-bar'],
};
export const LOCAL_SHARE = 0.1;

/**
 * At every stadium and phase the shares add up to 1 (in twentieths). Coupang Play holds a
 * quarter (two creatives) and the stadium's two local brands a fifth; the shared brands split
 * the rest. Before kick-off "watch together" and MATCHDAY PASS lead, half-time leans toward
 * the café and full time toward RESPECT.
 */
export const AD_CAMPAIGNS: readonly AdCampaign[] = [
  { id: 'coupang-play-epl', creative: 'coupang-play', share: 0.15, phaseShare: { pre: 0.1 }, kickoffTakeover: true },
  { id: 'coupang-play-together', creative: 'coupang-play-watch', share: 0.1, phaseShare: { pre: 0.15 } },
  { id: 'sportverse', creative: 'sportverse', share: 0.1, phaseShare: { post: 0.05 } },
  { id: 'kickwave', creative: 'kickwave', share: 0.05, phaseShare: { halftime: 0 } },
  { id: 'daily-roast', creative: 'daily-roast', share: 0.1, phaseShare: { halftime: 0.2 } },
  { id: 'respect', creative: 'respect', share: 0.05, phaseShare: { post: 0.15 } },
  { id: 'matchday-pass', creative: 'matchday-pass', share: 0.1, phaseShare: { pre: 0.15, post: 0.05 } },
  { id: 'tempo-run', creative: 'tempo-run', share: 0.05, phaseShare: { halftime: 0 } },
  { id: 'terrace-bank', creative: 'terrace-bank', share: 0.1, phaseShare: { pre: 0.05 } },
  ...Object.entries(LOCAL_BRANDS).flatMap(([stadiumId, creatives]) => creatives.map(creative =>
    ({ id: `local-${creative}`, creative, share: LOCAL_SHARE, stadiums: [stadiumId] }))),
];
