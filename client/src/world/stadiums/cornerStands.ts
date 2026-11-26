import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { CHAIR, terracePoint } from '../../../../shared/terraces';
import { getDecorativeCornerEdges, type DecorativeCornerEdge, type DecorativeCrowdPoint, type DecorativeObstacle } from './decorativeStands';

/**
 * Lower corner seating. At the real grounds the lower tier wraps round each corner
 * (Tottenham's bowl, Old Trafford's quadrants, the Emirates' continuous lower tier),
 * so the gap between each side stand and end stand is filled with curved rows that
 * carry the side stand's rake on one edge and the end stand's on the other.
 *
 * Each corner is centred on the inner corner of the gap. Row `k` lies on a quarter
 * ellipse whose radii are the side stand's and end stand's row-`k` fronts, so the
 * rows meet both neighbours flush and at the same heights. The corners are visual
 * only: they sit outside the walking boundary and create no selectable chairs.
 */
export interface CornerBowl {
  /** `${end}-${sideId}`, e.g. `far-left`. */
  id: string;
  end: 'far' | 'near';
  x: number; z: number; side: number; direction: number;
  /** Radius of row k's front along x (side stand) and z (end stand): offset + k * depth. */
  sideOffset: number; endOffset: number; depth: number;
  sideRise: number; endRise: number;
  sideRows: number; endRows: number;
  firstRow: number;
  /** The decorative corner above, whose first riser closes the back of these rows. */
  limit?: DecorativeCornerEdge;
}

export interface CornerSeat extends DecorativeCrowdPoint { row: number; bowl: string }

const SEGMENTS = 16;
/** Stair aisles at a third and two thirds of the way round, as radial vomitory stairs. */
const AISLES = [1 / 3, 2 / 3];
const AISLE_WIDTH = 1.1;
const SEAT_SPACING = 0.92;
/** Seat point within a row, as on the walkable terraces (1.25 m of a 1.8 m row). */
const SEAT_DEPTH = 1.25 / 1.8;
const QUARTER = Math.PI / 2;

const cache = new WeakMap<StadiumDefinition, readonly CornerBowl[]>();

/** The four lower corner bowls of a club stadium; empty for venues and the legacy lounge. */
export function getCornerBowls(stadium: StadiumDefinition): readonly CornerBowl[] {
  const cached = cache.get(stadium);
  if (cached) return cached;
  const { field, terraces } = stadium.layout, bowls: CornerBowl[] = [];
  const edges = getDecorativeCornerEdges(stadium);
  const find = (id: string) => terraces?.find(terrace => terrace.id === id);
  if (field) for (const end of ['far', 'near'] as const) for (const side of [-1, 1]) {
    const sideId = side < 0 ? 'left' : 'right';
    const sideStand = find(sideId), endStand = find(end === 'far' ? 'far' : side < 0 ? 'near-left' : 'near-right');
    if (!sideStand || !endStand) continue;
    const direction = end === 'far' ? -1 : 1, cx = field.centerX;
    // The side stand's end and front line, and the end stand's front and outer end.
    const sideEnds = [-1, 1].map(u => terracePoint(sideStand, u * sideStand.width / 2, 0));
    const sideEnd = sideEnds.reduce((best, p) => (p.z - best.z) * direction > 0 ? p : best);
    const endEnds = [-1, 1].map(u => terracePoint(endStand, u * endStand.width / 2, 0));
    const endOuter = endEnds.reduce((best, p) => (p.x - best.x) * side > 0 ? p : best);
    const sideFront = Math.abs(sideEnd.x - cx), endReach = Math.abs(endOuter.x - cx);
    const x = cx + side * Math.max(sideFront, endReach), z = sideEnd.z;
    const sideOffset = sideFront - Math.abs(x - cx), endOffset = Math.abs(endOuter.z - z);
    const depth = sideStand.rowDepth;
    bowls.push({ id: `${end}-${sideId}`, end, x, z, side, direction, sideOffset, endOffset, depth,
      sideRise: sideStand.rise, endRise: endStand.rise, sideRows: sideStand.rows, endRows: endStand.rows,
      firstRow: Math.max(0, Math.ceil((0.25 - sideOffset) / depth)),
      // At the far end the upper corner starts behind the lower stands, so its first riser is the
      // back wall. At the entrance end it overhangs like the compact upper tiers: rows run beneath it.
      limit: end === 'far' ? edges.get(`${end}-${sideId}`) : undefined });
  }
  cache.set(stadium, bowls);
  return bowls;
}

/** Plan position on row coordinate `k` (k = n is row n's front) at `angle` from the side stand. */
export function cornerBowlPoint(bowl: CornerBowl, angle: number, k: number) {
  return { x: bowl.x + bowl.side * Math.cos(angle) * (bowl.sideOffset + k * bowl.depth),
    z: bowl.z + bowl.direction * Math.sin(angle) * (bowl.endOffset + k * bowl.depth) };
}

/** Floor of a row: the side stand's rake at angle 0, the end stand's at a quarter turn. */
export function cornerBowlFloor(bowl: CornerBowl, angle: number, row: number) {
  return 0.08 + row * (bowl.sideRise + (bowl.endRise - bowl.sideRise) * angle / QUARTER);
}

/**
 * Rows stop at the depth of the stands either side (the count blends between them) and
 * inside the decorative corner's first riser, which then closes them off.
 */
function rowAt(bowl: CornerBowl, row: number, angle: number) {
  if (row < bowl.firstRow) return false;
  const count = bowl.sideRows + (bowl.endRows - bowl.sideRows) * angle / QUARTER;
  if (row + 0.5 > count) return false;
  // Never past the back lines of the two stands, so the entrance end stays clear of the gate.
  const outer = cornerBowlPoint(bowl, angle, row + 1);
  if (Math.abs(outer.x - bowl.x) > bowl.sideOffset + bowl.sideRows * bowl.depth + 1e-6
    || Math.abs(outer.z - bowl.z) > bowl.endOffset + bowl.endRows * bowl.depth + 1e-6) return false;
  if (!bowl.limit) return true;
  const limit = bowl.limit;
  return ((outer.x - limit.x) / (limit.radiusX - 0.25)) ** 2 + ((outer.z - limit.z) / (limit.radiusZ - 0.25)) ** 2 <= 1;
}

/** A row is drawn over a whole segment, so steps in the back edge follow segment lines. */
function rowInSegment(bowl: CornerBowl, row: number, segment: number) {
  if (segment < 0 || segment >= SEGMENTS) return false;
  return rowAt(bowl, row, segment / SEGMENTS * QUARTER) && rowAt(bowl, row, (segment + 1) / SEGMENTS * QUARTER);
}

function lastRow(bowl: CornerBowl) {
  return Math.max(bowl.sideRows, bowl.endRows) - 1;
}

/**
 * Floor of the lower corner seating under a plan point, if there is a row there, so that
 * the walls of an overhanging upper corner can stand on the rows instead of the ground.
 */
export function getCornerFloorAt(stadium: StadiumDefinition): (x: number, z: number) => number | undefined {
  const bowls = getCornerBowls(stadium);
  return (x, z) => {
    for (const bowl of bowls) {
      const u = (x - bowl.x) * bowl.side, v = (z - bowl.z) * bowl.direction;
      if (u < -1e-6 || v < -1e-6) continue;
      // Row coordinate k puts the point on row k's ellipse; the ellipse grows with k.
      const radii = (k: number) => [bowl.sideOffset + k * bowl.depth, bowl.endOffset + k * bowl.depth];
      const outside = (k: number) => { const [rx, rz] = radii(k); return (u / rx) ** 2 + (v / rz) ** 2 > 1; };
      let low = bowl.firstRow, high = lastRow(bowl) + 1;
      if (!outside(low) || outside(high)) continue;
      for (let step = 0; step < 32; step++) { const mid = (low + high) / 2; if (outside(mid)) low = mid; else high = mid; }
      const k = (low + high) / 2, [rx, rz] = radii(k), angle = Math.atan2(v / rz, u / rx);
      const row = Math.floor(k), segment = Math.min(SEGMENTS - 1, Math.floor(angle / QUARTER * SEGMENTS));
      if (rowInSegment(bowl, row, segment)) return cornerBowlFloor(bowl, angle, row);
    }
    return undefined;
  };
}

/** Arc length along row coordinate `k`, sampled finely enough for 0.92 m seat spacing. */
function arc(bowl: CornerBowl, k: number) {
  const samples = 240, angles = [0], lengths = [0];
  let previous = cornerBowlPoint(bowl, 0, k);
  for (let step = 1; step <= samples; step++) {
    const angle = step / samples * QUARTER, point = cornerBowlPoint(bowl, angle, k);
    angles.push(angle); lengths.push(lengths[step - 1] + Math.hypot(point.x - previous.x, point.z - previous.z));
    previous = point;
  }
  const angleAt = (length: number) => {
    const index = Math.max(1, lengths.findIndex(value => value >= length));
    const span = lengths[index] - lengths[index - 1] || 1;
    return angles[index - 1] + (angles[index] - angles[index - 1]) * (length - lengths[index - 1]) / span;
  };
  return { total: lengths[samples], angleAt, lengthAt: (angle: number) => lengths[Math.round(angle / QUARTER * samples)] };
}

/** Chairs face across their curved row, toward the pitch side of the arc. */
function facing(bowl: CornerBowl, angle: number, k: number) {
  const radiusX = bowl.sideOffset + k * bowl.depth, radiusZ = bowl.endOffset + k * bowl.depth;
  return Math.atan2(-bowl.side * Math.cos(angle) / radiusX, -bowl.direction * Math.sin(angle) / radiusZ);
}

const seatCache = new WeakMap<StadiumDefinition, readonly CornerSeat[]>();

/** Chair points (floor height, like crowd slots), skipping aisles and the stands' edge rails. */
export function getCornerSeats(stadium: StadiumDefinition): readonly CornerSeat[] {
  const cached = seatCache.get(stadium);
  if (cached) return cached;
  const seats: CornerSeat[] = [];
  for (const bowl of getCornerBowls(stadium)) {
    for (let row = bowl.firstRow; row <= lastRow(bowl); row++) {
      const k = row + SEAT_DEPTH, path = arc(bowl, k);
      const aisles = AISLES.map(fraction => path.lengthAt(fraction * QUARTER));
      for (let n = 0, length = 0.55; length <= path.total - 0.55; n++, length += SEAT_SPACING) {
        if (aisles.some(aisle => Math.abs(length - aisle) < AISLE_WIDTH / 2 + CHAIR.halfWidth)) continue;
        const before = Math.floor(path.angleAt(Math.max(0, length - 0.45)) / QUARTER * SEGMENTS);
        const after = Math.floor(path.angleAt(Math.min(path.total, length + 0.45)) / QUARTER * SEGMENTS - 1e-9);
        if (!rowInSegment(bowl, row, before) || !rowInSegment(bowl, row, after)) continue;
        const angle = path.angleAt(length), point = cornerBowlPoint(bowl, angle, k);
        seats.push({ id: `corner-low-${bowl.id}-${row}-${n}`, bowl: bowl.id, row, ...point,
          y: cornerBowlFloor(bowl, angle, row), yaw: facing(bowl, angle, k) });
      }
    }
  }
  seatCache.set(stadium, seats);
  return seats;
}

/** Solid stepped volumes for the chase camera: every two rows in quarter-segment groups. */
export function getCornerCameraObstructions(stadium: StadiumDefinition): readonly DecorativeObstacle[] {
  const boxes: DecorativeObstacle[] = [];
  for (const bowl of getCornerBowls(stadium)) {
    for (let group = 0; group < SEGMENTS; group += 4) for (let first = bowl.firstRow; first <= lastRow(bowl); first += 2) {
      const xs: number[] = [], zs: number[] = [];
      let top = 0;
      for (let row = first; row < first + 2; row++) for (let segment = group; segment < group + 4; segment++) {
        if (!rowInSegment(bowl, row, segment)) continue;
        for (const angle of [segment, segment + 1].map(value => value / SEGMENTS * QUARTER)) for (const k of [row, row + 1]) {
          const point = cornerBowlPoint(bowl, angle, k);
          xs.push(point.x); zs.push(point.z); top = Math.max(top, cornerBowlFloor(bowl, angle, row));
        }
      }
      if (!xs.length) continue;
      const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
      boxes.push({ x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, y: (0.04 + top + 0.15) / 2,
        width: maxX - minX, depth: maxZ - minZ, height: top + 0.15 - 0.04 });
    }
  }
  return boxes;
}

export interface CornerColors { tread: string; riser: string; wall: string; aisle: string; edge: string }

/** One merged vertex-coloured mesh with treads, risers, stair aisles and closing walls. */
export function createCornerStandGeometry(stadium: StadiumDefinition, colors: CornerColors): BufferGeometry {
  const vertices: number[] = [], shades: number[] = [], parts: BufferGeometry[] = [];
  type P = { x: number; y: number; z: number };
  function quad(points: readonly P[], hex: string) {
    const color = new Color(hex);
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const p = points[index]; vertices.push(p.x, p.y, p.z); shades.push(color.r, color.g, color.b);
    }
  }
  const transform = new Matrix4(), rotation = new Quaternion(), euler = new Euler(), unit = new Vector3(1, 1, 1);
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, yaw: number, hex: string) {
    const source = new BoxGeometry(width, height, depth), part = source.toNonIndexed();
    source.dispose(); part.deleteAttribute('uv');
    const color = new Color(hex), values = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < values.length; i += 3) { values[i] = color.r; values[i + 1] = color.g; values[i + 2] = color.b; }
    part.setAttribute('color', new BufferAttribute(values, 3));
    part.applyMatrix4(transform.compose(new Vector3(x, y, z), rotation.setFromEuler(euler.set(0, yaw, 0)), unit));
    parts.push(part);
  }
  const ground = 0.04;
  for (const bowl of getCornerBowls(stadium)) {
    const at = (segment: number, k: number, y: number) => ({ ...cornerBowlPoint(bowl, segment / SEGMENTS * QUARTER, k), y });
    const floor = (segment: number, row: number) => cornerBowlFloor(bowl, segment / SEGMENTS * QUARTER, row);
    // A flat apron fills the small lens in front of the first row.
    for (let segment = 0; segment < SEGMENTS; segment++) {
      const centre = { x: bowl.x, y: ground + 0.005, z: bowl.z };
      quad([centre, at(segment, bowl.firstRow, ground + 0.005), at(segment + 1, bowl.firstRow, ground + 0.005), centre], colors.tread);
    }
    for (let row = bowl.firstRow; row <= lastRow(bowl); row++) for (let segment = 0; segment < SEGMENTS; segment++) {
      if (!rowInSegment(bowl, row, segment)) continue;
      const a = segment, b = segment + 1, ya = floor(a, row), yb = floor(b, row);
      quad([at(a, row, ya), at(a, row + 1, ya), at(b, row + 1, yb), at(b, row, yb)], colors.tread);
      // Painted nosing along each row's front lip, as on the walkable terraces.
      const lip = row + 0.035 / bowl.depth;
      quad([at(a, row, ya + 0.012), at(a, lip, ya + 0.012), at(b, lip, yb + 0.012), at(b, row, yb + 0.012)], colors.edge);
      // The riser climbs from the row in front, or from the ground for the first row.
      const front = rowInSegment(bowl, row - 1, segment);
      quad([at(a, row, ya), at(b, row, yb), at(b, row, front ? floor(b, row - 1) : ground),
        at(a, row, front ? floor(a, row - 1) : ground)], colors.riser);
      // Where the rows stop, the stepped back and any side steps close down to the ground.
      if (!rowInSegment(bowl, row + 1, segment)) {
        quad([at(a, row + 1, ya), at(a, row + 1, ground), at(b, row + 1, ground), at(b, row + 1, yb)], colors.wall);
      }
      for (const [edge, neighbour] of [[a, segment - 1], [b, segment + 1]] as const) {
        if (neighbour < 0 || neighbour >= SEGMENTS || rowInSegment(bowl, row, neighbour)) continue;
        const y = floor(edge, row);
        quad([at(edge, row, y), at(edge, row + 1, y), at(edge, row + 1, ground), at(edge, row, ground)], colors.wall);
      }
    }
    // Stair aisles: a lighter strip with a half step in the back of every row.
    for (const fraction of AISLES) {
      const angle = fraction * QUARTER, segment = Math.min(SEGMENTS - 1, Math.floor(fraction * SEGMENTS));
      for (let row = bowl.firstRow; row <= lastRow(bowl); row++) {
        if (!rowInSegment(bowl, row, segment)) continue;
        const inner = cornerBowlPoint(bowl, angle, row), outer = cornerBowlPoint(bowl, angle, row + 1);
        const length = Math.hypot(outer.x - inner.x, outer.z - inner.z), yaw = Math.atan2(outer.x - inner.x, outer.z - inner.z);
        const y = cornerBowlFloor(bowl, angle, row), rise = cornerBowlFloor(bowl, angle, row + 1) - y;
        box((inner.x + outer.x) / 2, y + 0.008, (inner.z + outer.z) / 2, AISLE_WIDTH, 0.016, length, yaw, colors.aisle);
        const step = { x: inner.x + (outer.x - inner.x) * 0.75, z: inner.z + (outer.z - inner.z) * 0.75 };
        box(step.x, y + rise / 4, step.z, AISLE_WIDTH, rise / 2, length / 2, yaw, colors.aisle);
      }
    }
  }
  const surface = new BufferGeometry();
  surface.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  surface.setAttribute('color', new BufferAttribute(new Float32Array(shades), 3));
  surface.computeVertexNormals();
  const geometry = mergeGeometries([surface, ...parts])!;
  [surface, ...parts].forEach(part => part.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

