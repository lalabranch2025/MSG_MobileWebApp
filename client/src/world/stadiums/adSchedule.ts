import type { MatchdayPhase } from '../../../../shared/matchday';
import type { AdCampaign } from './adCampaigns';

/** Ad surfaces, in shader order. Each keeps its own rotation; a new surface adds a name here. */
export const AD_SLOTS = ['pitch', 'upper', 'plaza', 'floor'] as const;
export type AdSlot = (typeof AD_SLOTS)[number];

export const AD_SLOT_MS = 10_000, AD_ROLL_MS = 600, GOAL_HOLD_SECONDS = 8;
/** One rotation is this many slots (200 s); shares are honoured exactly in steps of 1/20. */
export const PLAYLIST_LENGTH = 20;
/** The kick-off takeover lasts at least this long, then ends on the next slot boundary. */
export const TAKEOVER_MS = 12_000;

function eligible(campaign: AdCampaign, slot: AdSlot, stadiumId: string) {
  return (!campaign.slots || campaign.slots.includes(slot)) && (!campaign.stadiums || campaign.stadiums.includes(stadiumId));
}

/**
 * The rotation for one surface, stadium and phase, as creative ids. Each campaign gets whole
 * slots in proportion to its share, placed at evenly spaced points around the loop and then
 * merged in order, so a campaign is spread out (also across the wrap-around) rather than
 * bunched. Fully deterministic: every visitor computes the same list.
 */
export function adPlaylist(campaigns: readonly AdCampaign[], slot: AdSlot, stadiumId: string, phase: MatchdayPhase): string[] {
  const weighted = campaigns.filter(campaign => eligible(campaign, slot, stadiumId))
    .map(campaign => ({ creative: campaign.creative, weight: campaign.phaseShare?.[phase] ?? campaign.share }))
    .filter(entry => entry.weight > 0);
  const sum = weighted.reduce((total, entry) => total + entry.weight, 0);
  const marks = weighted.flatMap((entry, order) => {
    const units = Math.max(1, Math.round(entry.weight / sum * PLAYLIST_LENGTH));
    // A small per-campaign phase keeps campaigns of equal size from landing on the same points.
    const phaseShift = (order + 0.5) / (weighted.length + 1);
    return Array.from({ length: units }, (_, index) => ({ creative: entry.creative, at: (index + phaseShift) / units, order }));
  }).sort((a, b) => a.at - b.at || a.order - b.order);
  // Rounding can leave the loop a slot long or short; walk the merged order to fill exactly.
  return marks.length ? Array.from({ length: PLAYLIST_LENGTH }, (_, index) =>
    marks[Math.floor(index * marks.length / PLAYLIST_LENGTH)].creative) : [];
}

/**
 * How far along its loop another surface starts, so that at no moment does it show the same
 * creative as the reference surface. Picks the smallest such shift (deterministic, so the same
 * everywhere); if none exists, half the loop.
 */
export function surfaceOffset(reference: readonly string[], other: readonly string[]) {
  const length = Math.min(reference.length, other.length);
  for (let shift = 1; shift < length; shift++) {
    if (reference.every((id, index) => id !== other[(index + shift) % other.length])) return shift;
  }
  return Math.floor(length / 2);
}

export function takeoverCreative(campaigns: readonly AdCampaign[], stadiumId: string) {
  return campaigns.find(campaign => campaign.kickoffTakeover && eligible(campaign, 'pitch', stadiumId))?.creative ?? null;
}

export interface AdScheduleInput {
  nowMs: number;
  playlist: readonly number[];
  /** Where this surface starts in its loop (see surfaceOffset); 0 for the reference surface. */
  offset: number;
  /** Atlas rows for the takeover creative and the goal screen. */
  takeoverRow: number | null;
  goalRow: number;
  phase: MatchdayPhase;
  /** Server time the room entered its current phase. */
  phaseChangedAt?: number;
  /** The room video's clock, or null while it is not playing. */
  matchSeconds: number | null;
  match: { goalAt: number; duration: number };
}

export interface AdFrame { current: number; next: number; progress: number; goal: boolean; takeover: boolean }

/**
 * What one surface shows now. Priority: the demo goal (on the room's video clock), then the
 * kick-off takeover (on the room's phase change), then the shared rotation on the server
 * clock, so in a room every surface of a kind shows the same advert at the same moment.
 * New adverts drop in from above over AD_ROLL_MS.
 */
export function adSchedule(input: AdScheduleInput): AdFrame {
  const { nowMs, offset, playlist, takeoverRow, goalRow, match } = input;
  if (input.matchSeconds !== null) {
    const clock = ((input.matchSeconds % match.duration) + match.duration) % match.duration;
    if (clock >= match.goalAt && clock < match.goalAt + GOAL_HOLD_SECONDS) {
      return { current: goalRow, next: goalRow, progress: 1, goal: true, takeover: false };
    }
  }
  const length = playlist.length;
  const rowAt = (slotIndex: number) => length
    ? playlist[(((slotIndex + offset) % length) + length) % length] : goalRow;
  const slotIndex = Math.floor(nowMs / AD_SLOT_MS);
  const roll = (since: number) => Math.min(1, Math.max(0, since) / AD_ROLL_MS);

  const start = input.phaseChangedAt;
  if (input.phase === 'live' && takeoverRow !== null && start !== undefined) {
    // Ends on the first slot boundary after TAKEOVER_MS, so the rotation resumes with a normal roll.
    const end = Math.ceil((start + TAKEOVER_MS) / AD_SLOT_MS) * AD_SLOT_MS;
    if (nowMs >= start && nowMs < end) {
      return { current: rowAt(Math.floor(start / AD_SLOT_MS)), next: takeoverRow, progress: roll(nowMs - start),
        goal: false, takeover: true };
    }
    if (nowMs >= end && slotIndex * AD_SLOT_MS === end) {
      return { current: takeoverRow, next: rowAt(slotIndex), progress: roll(nowMs - end), goal: false, takeover: false };
    }
  }
  return { current: rowAt(slotIndex - 1), next: rowAt(slotIndex), progress: roll(nowMs - slotIndex * AD_SLOT_MS),
    goal: false, takeover: false };
}
