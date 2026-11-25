import type { StadiumField } from '../../../../shared/stadiums';
import { terracePoint, type Terrace } from '../../../../shared/terraces';

/**
 * Pitch-side LED boards, in real touchline order: photographers and ball kids (1.4–1.6 m),
 * broadcast cameras (2.2–2.4 m), the boards, then stewards (3.6 m) and the stands (5 m).
 * Boards are scenery only. They are not walking or camera obstacles; the board shader opens
 * a gap around anyone passing through, so every route between pitch and stands stays free.
 */
export const AD_BOARD = {
  offset: 2.85, base: 0.04, height: 0.9, depth: 0.22,
  /** Backward lean of the face, away from the pitch. */
  tilt: 0.17,
  module: 6, gap: 0.08,
  /** Runs stop this far past the pitch corners, leaving the corner diagonals open. */
  cornerClear: 1.5,
} as const;

/** One board module: centre of its bottom front edge, facing direction and length. */
export interface AdModule { x: number; z: number; yaw: number; length: number }

export function adBoardModules(field: StadiumField): AdModule[] {
  const { offset, module, gap, cornerClear } = AD_BOARD;
  const cx = field.centerX, half = field.width / 2;
  const modules: AdModule[] = [];
  // `yaw` turns the board's +z face toward the pitch.
  function run(from: number, to: number, fixed: number, alongX: boolean, yaw: number) {
    const length = to - from, count = Math.max(1, Math.round(length / module));
    const size = (length - (count - 1) * gap) / count;
    for (let index = 0; index < count; index++) {
      const along = from + size / 2 + index * (size + gap);
      modules.push({ x: alongX ? along : fixed, z: alongX ? fixed : along, yaw, length: size });
    }
  }
  run(field.farZ - cornerClear, field.nearZ + cornerClear, cx - half - offset, false, Math.PI / 2);
  run(field.farZ - cornerClear, field.nearZ + cornerClear, cx + half + offset, false, -Math.PI / 2);
  run(cx - half - cornerClear, cx + half + cornerClear, field.farZ - offset, true, 0);
  run(cx - half - cornerClear, cx + half + cornerClear, field.nearZ + offset, true, Math.PI);
  return modules;
}

/**
 * Upper-tier LED ribbon on the front of each decorative upper tier (Anfield, Old Trafford,
 * Emirates; Tottenham keeps its single tier). Out of reach of walkers, so no pass-through gap.
 * The LED face sits just proud of the fascia's pitch side, inside its dark housing.
 */
export const UPPER_BAND = {
  /** LED face, relative to the tier's walkway level. */
  bottom: -0.86, top: 0.06,
  module: 7, gap: 0.06, endInset: 0.3,
  /** Distance in front of the fascia face; seen from 30–80 m, so wider than the pitch boards' 5 mm. */
  proud: 0.02,
} as const;

export interface FasciaSpan { terrace: Terrace; section: string; d: number; top: number; width: number; depth: number }

/** A flat upper-band panel: centre of its bottom edge, facing direction and length. */
export interface BandModule { x: number; y: number; z: number; yaw: number; length: number; height: number; section: string }

export function upperBandModules(fascia: readonly FasciaSpan[]): BandModule[] {
  const { bottom, top, module, gap, endInset, proud } = UPPER_BAND;
  return fascia.flatMap(span => {
    const length = span.width - endInset * 2, count = Math.max(1, Math.round(length / module));
    const size = (length - (count - 1) * gap) / count, front = span.d - span.depth / 2 - proud;
    return Array.from({ length: count }, (_, index) => {
      const u = endInset - span.width / 2 + size / 2 + index * (size + gap);
      const p = terracePoint(span.terrace, u, front);
      // `yaw` turns the panel's +z face toward the pitch, which lies toward smaller d.
      return { x: p.x, y: span.top + bottom, z: p.z, yaw: span.terrace.yaw + Math.PI, length: size,
        height: top - bottom, section: span.section };
    });
  });
}
