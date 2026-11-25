import type { MatchdayPhase } from '../../../../shared/matchday';
import { AD_SLOT_MS, type AdSlot } from './adSchedule';

/** Sample every this often; each viewable sample adds this much time. */
export const EXPOSURE_SAMPLE_MS = 500;
/** The probe target: small enough to read back cheaply, large enough for a 0.1 % threshold. */
export const PROBE_SIZE = { width: 160, height: 90 } as const;
/** A surface is viewable when it covers at least this share of the screen, unoccluded. */
export const VIEWABLE_SHARE = 0.001;
/** Viewable time a creative needs within one rotation slot to count one viewable impression. */
export const IMPRESSION_MS = 1000;

/** One probe reading for one surface. `creative` is what that surface shows at the sample. */
export interface ExposureReading {
  slot: AdSlot;
  creative: string;
  /** Unoccluded probe pixels on the LED face. */
  pixels: number;
  takeover: boolean;
}

export interface ExposureContext { stadiumId: string; phase: MatchdayPhase }

/** What may leave the ledger: no participant, position, view direction or chat. */
export interface AdViewableEvent { slot: AdSlot; creative: string; stadiumId: string; phase: MatchdayPhase; takeover: boolean }

export interface ExposureRow {
  slot: AdSlot;
  creative: string;
  viewableMs: number;
  impressions: number;
  /** Mean screen share over viewable samples. */
  meanShare: number;
}

interface Totals { viewableMs: number; impressions: number; shareSum: number; samples: number }

/**
 * In-memory exposure ledger for this tab. It keeps totals per surface and creative only;
 * `record` is the single hook where a viewable impression could later be sent on.
 */
export class AdExposureLedger {
  private totals = new Map<string, Totals & { slot: AdSlot; creative: string }>();
  /** Viewable time in the current rotation slot, per surface + creative + slot index. */
  private window = new Map<string, number>();
  private counted = new Set<string>();
  private listeners = new Set<() => void>();
  version = 0;

  constructor(private readonly record: (event: AdViewableEvent) => void = () => {}) {}

  sample(nowMs: number, readings: readonly ExposureReading[], context: ExposureContext,
    screenPixels = PROBE_SIZE.width * PROBE_SIZE.height, stepMs = EXPOSURE_SAMPLE_MS) {
    const slotIndex = Math.floor(nowMs / AD_SLOT_MS);
    let changed = false;
    for (const reading of readings) {
      const share = reading.pixels / screenPixels;
      if (share < VIEWABLE_SHARE) continue;
      const key = `${reading.slot}|${reading.creative}`;
      const total = this.totals.get(key) ?? { slot: reading.slot, creative: reading.creative, viewableMs: 0, impressions: 0, shareSum: 0, samples: 0 };
      total.viewableMs += stepMs; total.shareSum += share; total.samples += 1;
      this.totals.set(key, total);
      changed = true;
      const windowKey = `${key}|${slotIndex}`;
      const seen = (this.window.get(windowKey) ?? 0) + stepMs;
      this.window.set(windowKey, seen);
      if (seen >= IMPRESSION_MS && !this.counted.has(windowKey)) {
        this.counted.add(windowKey);
        total.impressions += 1;
        this.record({ slot: reading.slot, creative: reading.creative, takeover: reading.takeover, ...context });
      }
    }
    // Only the current and previous rotation slots can still change.
    for (const windowKey of this.window.keys()) {
      if (Number(windowKey.slice(windowKey.lastIndexOf('|') + 1)) < slotIndex - 1) {
        this.window.delete(windowKey); this.counted.delete(windowKey);
      }
    }
    if (changed) { this.version += 1; this.listeners.forEach(listener => listener()); }
  }

  rows(): ExposureRow[] {
    return [...this.totals.values()].map(total => ({ slot: total.slot, creative: total.creative,
      viewableMs: total.viewableMs, impressions: total.impressions, meanShare: total.samples ? total.shareSum / total.samples : 0 }))
      .sort((a, b) => b.viewableMs - a.viewableMs || a.slot.localeCompare(b.slot) || a.creative.localeCompare(b.creative));
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  reset() {
    this.totals.clear(); this.window.clear(); this.counted.clear();
    this.version += 1; this.listeners.forEach(listener => listener());
  }
}

/** Share of voice: each creative's viewable time over all viewable time, across surfaces. */
export function shareOfVoice(rows: readonly ExposureRow[]) {
  const total = rows.reduce((sum, row) => sum + row.viewableMs, 0);
  const byCreative = new Map<string, number>();
  for (const row of rows) byCreative.set(row.creative, (byCreative.get(row.creative) ?? 0) + row.viewableMs);
  return [...byCreative].map(([creative, ms]) => ({ creative, ms, share: total ? ms / total : 0 }))
    .sort((a, b) => b.ms - a.ms);
}

/** Viewable time per surface, to compare where adverts are actually seen. */
export function surfaceTotals(rows: readonly ExposureRow[]) {
  const bySlot = new Map<AdSlot, number>();
  for (const row of rows) bySlot.set(row.slot, (bySlot.get(row.slot) ?? 0) + row.viewableMs);
  return bySlot;
}

/** Red-channel step between surface ids in the probe (well apart from rounding noise). */
export const SURFACE_ID_STEP = 60;

/** Counts probe pixels per surface from an RGBA read-back: red channel = surface index + 1. */
export function countSurfacePixels(rgba: Uint8Array, surfaces: number) {
  const counts = new Array<number>(surfaces).fill(0);
  for (let index = 0; index < rgba.length; index += 4) {
    const id = Math.round(rgba[index] / SURFACE_ID_STEP) - 1;
    if (id >= 0 && id < surfaces) counts[id] += 1;
  }
  return counts;
}

/** The tab's shared ledger: the board probe writes to it, the report panel reads it. */
export const adExposureLedger = new AdExposureLedger();
