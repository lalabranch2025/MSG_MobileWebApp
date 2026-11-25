import { describe, expect, it } from 'vitest';
import { AdExposureLedger, countSurfacePixels, EXPOSURE_SAMPLE_MS, IMPRESSION_MS, PROBE_SIZE, shareOfVoice,
  SURFACE_ID_STEP, surfaceTotals, VIEWABLE_SHARE, type AdViewableEvent, type ExposureReading } from './adExposure';
import { AD_SLOT_MS } from './adSchedule';

const SCREEN = PROBE_SIZE.width * PROBE_SIZE.height;
const visible = Math.ceil(VIEWABLE_SHARE * SCREEN);
const context = { stadiumId: 'anfield', phase: 'live' as const };
const reading = (slot: ExposureReading['slot'], creative: string, pixels: number, takeover = false): ExposureReading =>
  ({ slot, creative, pixels, takeover });

describe('exposure ledger', () => {
  it('adds viewable time only above the screen-share threshold', () => {
    const ledger = new AdExposureLedger();
    ledger.sample(0, [reading('pitch', 'sportverse', visible), reading('upper', 'kickwave', visible - 1)], context);
    expect(ledger.rows()).toEqual([{ slot: 'pitch', creative: 'sportverse', viewableMs: EXPOSURE_SAMPLE_MS, impressions: 0,
      meanShare: visible / SCREEN }]);
  });

  it('counts one viewable impression per creative per rotation slot after a second in view', () => {
    const events: AdViewableEvent[] = [];
    const ledger = new AdExposureLedger(event => events.push(event));
    const steps = IMPRESSION_MS / EXPOSURE_SAMPLE_MS;
    for (let step = 0; step < steps * 4; step++) {
      ledger.sample(step * EXPOSURE_SAMPLE_MS, [reading('plaza', 'coupang-play', 400, true)], context);
    }
    expect(ledger.rows()[0]).toMatchObject({ impressions: 1, viewableMs: steps * 4 * EXPOSURE_SAMPLE_MS });
    expect(events).toEqual([{ slot: 'plaza', creative: 'coupang-play', takeover: true, stadiumId: 'anfield', phase: 'live' }]);
    // The next rotation slot is a new chance.
    ledger.sample(AD_SLOT_MS, [reading('plaza', 'coupang-play', 400)], context);
    ledger.sample(AD_SLOT_MS + EXPOSURE_SAMPLE_MS, [reading('plaza', 'coupang-play', 400)], context);
    expect(ledger.rows()[0].impressions).toBe(2);
  });

  it('does not count a glimpse shorter than a second', () => {
    const ledger = new AdExposureLedger();
    ledger.sample(0, [reading('pitch', 'respect', 300)], context);
    ledger.sample(AD_SLOT_MS, [reading('pitch', 'respect', 300)], context);
    expect(ledger.rows()[0]).toMatchObject({ impressions: 0, viewableMs: 2 * EXPOSURE_SAMPLE_MS });
  });

  it('notifies the report and resets', () => {
    const ledger = new AdExposureLedger();
    let calls = 0;
    const stop = ledger.subscribe(() => { calls += 1; });
    ledger.sample(0, [reading('pitch', 'tempo-run', 0)], context);
    expect(calls).toBe(0);
    ledger.sample(0, [reading('pitch', 'tempo-run', 500)], context);
    ledger.reset();
    expect(calls).toBe(2);
    expect(ledger.rows()).toEqual([]);
    stop();
    ledger.sample(0, [reading('pitch', 'tempo-run', 500)], context);
    expect(calls).toBe(2);
  });

  it('summarises share of voice across surfaces and time per surface', () => {
    const ledger = new AdExposureLedger();
    ledger.sample(0, [reading('pitch', 'coupang-play', 500), reading('upper', 'sportverse', 500), reading('plaza', 'coupang-play-watch', 500)], context);
    ledger.sample(500, [reading('pitch', 'kickwave', 500)], context);
    const rows = ledger.rows();
    const voice = Object.fromEntries(shareOfVoice(rows).map(entry => [entry.creative, entry.share]));
    expect(voice['coupang-play'] + voice['coupang-play-watch']).toBeCloseTo(0.5, 9);
    expect(surfaceTotals(rows).get('pitch')).toBe(2 * EXPOSURE_SAMPLE_MS);
  });
});

describe('probe pixels', () => {
  it('reads the surface id from the red channel and ignores the background and housings', () => {
    const rgba = new Uint8Array([
      SURFACE_ID_STEP, 0, 0, 255, SURFACE_ID_STEP * 2, 0, 0, 255, SURFACE_ID_STEP * 3, 0, 0, 255,
      SURFACE_ID_STEP * 3, 0, 0, 255, 0, 0, 0, 255, 16, 29, 50, 255,
    ]);
    expect(countSurfacePixels(rgba, 3)).toEqual([1, 1, 2]);
  });
});
