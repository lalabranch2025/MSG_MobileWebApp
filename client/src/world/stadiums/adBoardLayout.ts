import type { CityDistrict } from '../../../../shared/cityDistrict';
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

/**
 * Plaza billboard: an LED panel high on the square-facing (west) side of the first building
 * right of the square, above its shop sign (3.8 m) and below its roof. The stand-back wall
 * behind that building is hidden by it, and the left wall holds the fan-zone screen.
 * It is a flat fascia on an existing wall, so walking and camera collision are unchanged.
 */
export const PLAZA_BILLBOARD = { height: 1.85, depth: 0.22, endInset: 1, roofClear: 0.9 } as const;

export interface BillboardModule extends AdModule { base: number; height: number; buildingId: string }

export function plazaBillboard(district: CityDistrict): BillboardModule | null {
  const { height, depth, endInset, roofClear } = PLAZA_BILLBOARD;
  const building = [...district.buildings].filter(b => b.x > district.square.x)
    .sort((a, b) => (a.z - a.depth / 2) - (b.z - b.depth / 2))[0];
  if (!building || building.height < height + roofClear + 4.5) return null;
  // `x, z` is the bottom front edge; the housing reaches `depth` back to the wall. Facing -x.
  return { x: building.x - building.width / 2 - depth, z: building.z, yaw: -Math.PI / 2,
    length: building.depth - endInset * 2, base: building.height - roofClear - height, height, buildingId: building.id };
}

/**
 * Camera carpets: flat ads on the grass behind each goal line, beside the goal, painted in
 * perspective so that from one viewpoint they look like boards standing on the goal line.
 * The viewpoint is a real seat: the top row of the main (left) stand on the halfway line,
 * in line with the touchline broadcast cameras. Elsewhere they read as stretched floor art.
 * They are flat, so walking and camera collision are unchanged.
 */
export const CAMERA_CARPET = {
  /** Strip between the goal line and the boards (2.85 m) the carpet may cover. */
  lineGap: 0.15, depth: 2.3,
  /** Carpet height: 2 cm above the walk surface behind the goal lines (0.04 m), against z-fighting. */
  lift: 0.06,
  /** Clearance from the goal post at the bottom edge, and for the whole footprint. */
  postGap: 1, postClear: 0.3,
  /** Seated eye height above the seat. */
  eye: 1.2,
  /** Width : height of the apparent board, the same as an LED tile. */
  aspect: 8,
} as const;

export interface Point3 { x: number; y: number; z: number }

export interface CarpetModule {
  goal: 'near' | 'far';
  side: -1 | 1;
  /** Ground corners in uv order: bottom-left, bottom-right, top-right, top-left of the apparent board. */
  corners: readonly [Point3, Point3, Point3, Point3];
  /**
   * Projective weight per corner (1 on the goal line, s at the far edge). The shader divides
   * the interpolated uv·q by q, which is exactly the floor-to-board homography.
   */
  q: readonly [number, number, number, number];
  /** Apparent board width and height seen from the viewpoint. */
  length: number;
  height: number;
}

export interface CarpetTerrace { x: number; z: number; yaw: number; rows: number; rise: number; rowDepth: number }

/** The seat the carpets are painted for: top row of the main (left) stand, on the halfway line. */
export function carpetViewpoint(field: StadiumField, mainStand: CarpetTerrace): Point3 {
  const d = (mainStand.rows - 0.5) * mainStand.rowDepth;
  const back = { x: mainStand.x + Math.sin(mainStand.yaw) * d, z: mainStand.z + Math.cos(mainStand.yaw) * d };
  return { x: back.x, y: 0.08 + (mainStand.rows - 1) * mainStand.rise + CAMERA_CARPET.eye, z: field.centerZ };
}

export function cameraCarpets(field: StadiumField, goalWidth: number, view: Point3): CarpetModule[] {
  const { lineGap, depth, lift, postGap, postClear, aspect } = CAMERA_CARPET;
  const carpets: CarpetModule[] = [];
  for (const goal of ['near', 'far'] as const) {
    const dir = goal === 'near' ? 1 : -1;
    const z0 = (goal === 'near' ? field.nearZ : field.farZ) + dir * lineGap;
    // Ground ray scale from the goal line to the strip's back edge, seen from the viewpoint.
    const s = 1 + depth / Math.abs(z0 - view.z);
    const height = (view.y - lift) * (1 - 1 / s);
    const length = height * aspect;
    // Looking along +z the viewer's right is -x, looking along -z it is +x.
    const right = -Math.sign(z0 - view.z);
    const far = (x: number) => view.x + s * (x - view.x);
    for (const side of [-1, 1] as const) {
      const post = field.centerX + side * goalWidth / 2;
      let low: number;
      if (side < 0) {
        // Both the bottom and the projected top edge keep clear of the post.
        const inner = Math.min(post - postGap, view.x + (post - postClear - view.x) / s);
        low = inner - length;
      } else {
        low = Math.max(post + postGap, view.x + (post + postClear - view.x) / s);
      }
      const high = low + length;
      const [leftX, rightX] = right > 0 ? [low, high] : [high, low];
      const corners: CarpetModule['corners'] = [
        { x: leftX, y: lift, z: z0 }, { x: rightX, y: lift, z: z0 },
        { x: far(rightX), y: lift, z: z0 + dir * depth }, { x: far(leftX), y: lift, z: z0 + dir * depth },
      ];
      carpets.push({ goal, side, corners, q: [1, 1, s, s], length, height });
    }
  }
  return carpets;
}

/** Where a floor point appears on the apparent board, seen from the viewpoint (uv in 0..1). */
export function carpetUv(carpet: CarpetModule, view: Point3, point: Point3) {
  const [bottomLeft, bottomRight] = carpet.corners;
  const t = (bottomLeft.z - view.z) / (point.z - view.z);
  const q = { x: view.x + t * (point.x - view.x), y: view.y + t * (point.y - view.y) };
  return { u: (q.x - bottomLeft.x) / (bottomRight.x - bottomLeft.x), v: (q.y - bottomLeft.y) / carpet.height };
}
