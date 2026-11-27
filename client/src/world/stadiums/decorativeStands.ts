import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { atmosphereHash, getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { terracePoint, type Terrace } from '../../../../shared/terraces';

export interface DecorativeCrowdPoint { id: string; x: number; y: number; z: number; yaw: number }
export interface DecorativeObstacle { x: number; y: number; z: number; width: number; height: number; depth: number }
interface Row { terrace: Terrace; d: number; y: number; width: number; depth: number; section: string }
interface CornerRow {
  id: string; x: number; z: number; side: number; direction: number;
  radiusX: number; radiusZ: number; widthX: number; widthZ: number; sideY: number; endY: number;
}
export interface DecorativeRoof extends DecorativeObstacle { terraceId: string; yaw: number; localWidth: number; localDepth: number }

/** Far corner rows of an enclosed bowl: enough to reach the depth of four-tier side stands. */
const ENCLOSED_CORNER_ROWS = 10;

function description(stadium: StadiumDefinition) {
  const config = getStadiumAtmosphere(stadium.id);
  const rows: Row[] = [], roofs: DecorativeRoof[] = [], fascia: Row[] = [], corners: CornerRow[] = [];
  for (const spec of config?.visualStands ?? []) {
    const terrace = stadium.layout.terraces?.find(t => t.id === spec.terraceId);
    if (!terrace) continue;
    const lowerDepth = terrace.rows * terrace.rowDepth;
    const lowerTop = 0.08 + (terrace.rows - 1) * terrace.rise;
    const depth = spec.compact ? 1.3 : 1.4, rise = spec.rowRise ?? 0.78;
    let start = spec.compact ? lowerDepth - spec.addedRows[0] * depth - 0.25 : lowerDepth + 0.35;
    let base = lowerTop + (spec.tierCount === 1 ? terrace.rise : spec.compact ? 4.5 : 2.9);
    for (const [tier, count] of spec.addedRows.entries()) {
      const section = `${terrace.id}-${tier}`;
      if (spec.tierCount > 1) fascia.push({ terrace, d: start - 0.12, y: base, width: terrace.width - 0.8, depth: 0.22, section });
      for (let row = 0; row < count; row++) rows.push({ terrace, d: start + (row + 0.5) * depth,
        y: base + row * rise, width: terrace.width - 0.8, depth, section });
      start += count * depth + 1.25;
      base += (count - 1) * rise + 3.5;
    }
    const outer = spec.compact ? lowerDepth : start - 0.8;
    const roofDepth = spec.compact ? 22 : outer + 4;
    const roofCenter = spec.compact ? lowerDepth - roofDepth / 2 : outer / 2;
    const p = terracePoint(terrace, 0, roofCenter);
    const width = terrace.width + 2.5;
    const sideways = Math.abs(Math.sin(terrace.yaw)) > 0.5;
    roofs.push({ terraceId: terrace.id, x: p.x, y: spec.roofY, z: p.z,
      width: sideways ? roofDepth : width, depth: sideways ? width : roofDepth,
      height: 0.65, yaw: terrace.yaw, localWidth: width, localDepth: roofDepth });
  }
  const field = stadium.layout.field;
  // Top seat level of each decorative stand, which a tall enclosed corner climbs to.
  const topRow = (terraceId: string) => Math.max(...rows.filter(row => row.terrace.id === terraceId).map(row => row.y));
  if (config?.visualStands.length && field) for (const side of [-1, 1]) for (const end of ['far', 'near'] as const) {
    const sideId = side < 0 ? 'left' : 'right', endId = end === 'far' ? 'far' : 'near-left';
    const sideTerrace = stadium.layout.terraces!.find(t => t.id === sideId)!;
    const endTerrace = stadium.layout.terraces!.find(t => t.id === endId)!;
    const sideSpec = config.visualStands.find(s => s.terraceId === sideId)!;
    const endSpec = config.visualStands.find(s => s.terraceId === endId)!;
    const sideTop = 0.08 + (sideTerrace.rows - 1) * sideTerrace.rise;
    const endTop = 0.08 + (endTerrace.rows - 1) * endTerrace.rise;
    const sideStart = sideTop + (sideSpec.tierCount === 1 ? sideTerrace.rise : 2.9);
    const endStart = endTop + (endSpec.compact ? 4.5 : endSpec.tierCount === 1 ? endTerrace.rise : 2.9);
    // Near corners keep six rows so they still stop short of the gate and city (z <= 21.5).
    const count = end === 'far' && config.enclosed ? ENCLOSED_CORNER_ROWS : 6, tall = count > 6;
    for (let row = 0; row < count; row++) corners.push({ id: `corner-${sideId}-${end}-${row}`,
      x: field.centerX + side * (field.width / 2 + 6.5), z: end === 'far' ? field.farZ - 4 : field.nearZ + 4,
      side, direction: end === 'far' ? -1 : 1,
      radiusX: sideTerrace.rows * sideTerrace.rowDepth + 0.35 + row * 2.6,
      radiusZ: end === 'far' ? endTerrace.rows * endTerrace.rowDepth + 0.35 + row * 1.7 : 22.5 + row * 1.5,
      widthX: 2.6, widthZ: end === 'far' ? 1.7 : 1.5,
      sideY: tall ? sideStart + (topRow(sideId) - sideStart) * row / (count - 1)
        : sideStart + row * (sideSpec.tierCount >= 3 ? 2.1 : 0.78),
      endY: tall ? endStart + (topRow(endId) - endStart) * row / (count - 1) : endStart + row * 0.78,
    });
  }
  return { rows, roofs, fascia, corners };
}

function cornerPoint(row: CornerRow, angle: number, outer = 0) {
  return { x: row.x + row.side * Math.cos(angle) * (row.radiusX + outer * row.widthX),
    z: row.z + row.direction * Math.sin(angle) * (row.radiusZ + outer * row.widthZ),
    y: row.sideY + (row.endY - row.sideY) * angle / (Math.PI / 2) };
}

function backWallShade(stadiumId: string) {
  return stadiumId === 'old-trafford' ? '#667780' : stadiumId === 'emirates' ? '#a7b0b5'
    : stadiumId === 'tottenham' ? '#b4bcc2' : '#825a53';
}

/**
 * Decorative seating colours. Tottenham's seats are all navy, so its rows, corners and
 * corner risers read as navy seating; the other grounds keep concrete rows, red corners
 * and risers in the back-wall colour.
 */
function seatingShades(stadiumId: string) {
  return stadiumId === 'tottenham'
    ? { row: '#33435b', corner: '#3a4a62', riser: '#28354a' }
    : { row: '#8f9697', corner: '#8b6866', riser: backWallShade(stadiumId) };
}

/** Distant silhouettes wear the home colours: navy and white at Tottenham, red elsewhere. */
function silhouetteShirts(stadiumId: string): readonly string[] {
  return stadiumId === 'tottenham' ? ['#d6c8ac', '#1f2b44', '#5c6b80', '#eef1f3'] : ['#d6c8ac', '#303d50', '#792733', '#bd3d45'];
}

function backWalls(stadium: StadiumDefinition, rows: readonly Row[]) {
  const config = getStadiumAtmosphere(stadium.id);
  return (config?.visualStands ?? []).flatMap(spec => {
    const row = rows.filter(value => value.terrace.id === spec.terraceId).at(-1);
    if (!row) return [];
    const t = row.terrace, d = spec.compact ? t.rows * t.rowDepth - 0.08 : row.d + row.depth / 2 - 0.08;
    const bottom = spec.compact ? 0.08 + (t.rows - 1) * t.rise + 1.8 : 0.04;
    const top = config?.enclosed && !spec.compact ? spec.roofY - 0.4 : row.y + 1.35, point = terracePoint(t, 0, d);
    const sideways = Math.abs(Math.sin(t.yaw)) > 0.5;
    // Above the top row of an enclosed bowl, the wall's pitch side is in the roof's shade.
    const shaded = top > row.y + 1.35 ? { ...terracePoint(t, 0, d - 0.1), bottom: row.y + 0.5 } : undefined;
    return [{ ...point, y: (bottom + top) / 2, width: sideways ? 0.16 : row.width,
      depth: sideways ? row.width : 0.16, height: top - bottom, yaw: t.yaw, span: row.width, top, shaded }];
  });
}

function cornerObstructions(corners: readonly CornerRow[]): DecorativeObstacle[] {
  const groups = new Map<string, CornerRow[]>();
  for (const row of corners) {
    const key = row.id.replace(/-\d+$/, '');
    groups.set(key, [...groups.get(key) ?? [], row]);
  }
  return [...groups.values()].flatMap(rows => Array.from({ length: 6 }, (_, segment) => {
    const a = segment / 6 * Math.PI / 2, b = (segment + 1) / 6 * Math.PI / 2;
    const points = rows.flatMap(row => [cornerPoint(row, a), cornerPoint(row, a, 1), cornerPoint(row, b), cornerPoint(row, b, 1)]);
    const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
    // The corner is a closed supported volume, including its curved rear wall.
    const minY = 0.04, maxY = Math.max(...points.map(p => p.y)) + 0.15;
    const minZ = Math.min(...points.map(p => p.z)), maxZ = Math.max(...points.map(p => p.z));
    return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2,
      width: maxX - minX, height: maxY - minY, depth: maxZ - minZ };
  }));
}

/**
 * Front faces of the decorative upper tiers, where the LED ribbon hangs. `d` is the fascia
 * centre in terrace depth (the pitch lies toward smaller d); `top` is the tier's walkway level.
 */
export interface UpperTierFascia { terrace: Terrace; section: string; d: number; top: number; width: number; depth: number }
export const FASCIA = { below: 0.925, above: 0.125, depth: 0.25 } as const;

export function getUpperTierFascia(stadium: StadiumDefinition): readonly UpperTierFascia[] {
  return description(stadium).fascia.map(row => ({ terrace: row.terrace, section: row.section,
    d: row.d, top: row.y, width: row.width, depth: FASCIA.depth }));
}

export function getDecorativeRoofs(stadium: StadiumDefinition): readonly DecorativeRoof[] {
  return description(stadium).roofs;
}

/** Inner arc of a decorative corner: its first riser, which stands on the ground. */
export interface DecorativeCornerEdge { x: number; z: number; radiusX: number; radiusZ: number }

/** Keyed `${end}-${sideId}`, e.g. `far-left`; lower corner seating stops inside these arcs. */
export function getDecorativeCornerEdges(stadium: StadiumDefinition): ReadonlyMap<string, DecorativeCornerEdge> {
  const edges = new Map<string, DecorativeCornerEdge>();
  for (const row of description(stadium).corners) {
    const [, sideId, end, index] = row.id.split('-');
    if (index === '0') edges.set(`${end}-${sideId}`, { x: row.x, z: row.z, radiusX: row.radiusX, radiusZ: row.radiusZ });
  }
  return edges;
}

/** A big screen standing over a far corner's seating, facing the pitch centre. */
export interface CornerScreen { x: number; y: number; z: number; yaw: number; width: number; height: number }

/**
 * An enclosed bowl (Tottenham) carries a big screen over each far corner, as the real South
 * Stand does at both its ends. Each stands on the middle row of the corner, half way round,
 * set 1.5 m toward the pitch so the flat screen clears the curved rows either side of it.
 */
export function getCornerScreens(stadium: StadiumDefinition): readonly CornerScreen[] {
  const field = stadium.layout.field;
  if (!field || !getStadiumAtmosphere(stadium.id)?.enclosed) return [];
  const { corners } = description(stadium);
  return ['left', 'right'].flatMap(sideId => {
    const rows = corners.filter(row => row.id.startsWith(`corner-${sideId}-far-`));
    if (!rows.length) return [];
    const p = cornerPoint(rows[Math.floor(rows.length / 2)], Math.PI / 4), width = 15, height = 8.4;
    const yaw = Math.atan2(field.centerX - p.x, field.centerZ - p.z);
    return [{ x: p.x + Math.sin(yaw) * 1.5, y: p.y + 1.2 + height / 2, z: p.z + Math.cos(yaw) * 1.5, yaw, width, height }];
  });
}

/** New geometry is visual only. Camera obstructions are separate from walking collision. */
export function getDecorativeCameraObstructions(stadium: StadiumDefinition): readonly DecorativeObstacle[] {
  const { rows, roofs, fascia, corners } = description(stadium);
  return [...roofs, ...backWalls(stadium, rows), ...cornerObstructions(corners), ...fascia.map(row => {
    const p = terracePoint(row.terrace, 0, row.d);
    const sideways = Math.abs(Math.sin(row.terrace.yaw)) > 0.5;
    return { x: p.x, y: row.y - 0.45, z: p.z, width: sideways ? 0.4 : row.width,
      height: 1.1, depth: sideways ? row.width : 0.4 };
  }), ...rows.map(row => {
    const p = terracePoint(row.terrace, 0, row.d);
    const sideways = Math.abs(Math.sin(row.terrace.yaw)) > 0.5;
    return { x: p.x, y: row.y - 0.25, z: p.z, width: sideways ? row.depth : row.width,
      height: 0.5, depth: sideways ? row.width : row.depth };
  })];
}

export function getDecorativeCrowdPoints(stadium: StadiumDefinition): readonly DecorativeCrowdPoint[] {
  const points: DecorativeCrowdPoint[] = [];
  const { rows, corners } = description(stadium);
  for (const [index, row] of rows.entries()) {
    const count = Math.floor(row.width / 0.88);
    for (let column = 0; column < count; column++) {
      // Dark aisles break up the crowd and preserve a recognisable stadium rake.
      if (column % 22 === 0 || column % 22 === 1) continue;
      const p = terracePoint(row.terrace, (column - (count - 1) / 2) * 0.88, row.d);
      points.push({ id: `decor-${row.section}-${index}-${column}`, ...p, y: row.y,
        yaw: row.terrace.yaw + Math.PI });
    }
  }
  for (const row of corners) {
    const count = Math.floor((row.radiusX + row.radiusZ) * Math.PI / 4 / 0.9);
    for (let column = 1; column < count; column++) {
      if (column % 16 < 2) continue;
      const angle = column / count * Math.PI / 2;
      const p = cornerPoint(row, angle, 0.5), field = stadium.layout.field!;
      points.push({ id: `${row.id}-${column}`, ...p, yaw: Math.atan2(field.centerX - p.x, field.centerZ - p.z) });
    }
  }
  return points;
}

/**
 * A single merged, vertex-coloured extension; no selectable chairs are created. `floorAt`
 * gives the lower corner seating's height under a point; corner walls stand on it there.
 */
export function createDecorativeStands(stadium: StadiumDefinition, floorAt?: (x: number, z: number) => number | undefined) {
  const config = getStadiumAtmosphere(stadium.id);
  const { rows, fascia, corners } = description(stadium);
  const shades = seatingShades(stadium.id);
  const parts: BufferGeometry[] = [];
  const transform = new Matrix4(), rotation = new Quaternion(), euler = new Euler();
  const unit = new Vector3(1, 1, 1), position = new Vector3();
  function box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, shade: string) {
    const source = new BoxGeometry(w, h, d), part = source.toNonIndexed();
    source.dispose(); part.deleteAttribute('uv');
    const color = new Color(shade), colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = color.r; colors[i + 1] = color.g; colors[i + 2] = color.b; }
    part.setAttribute('color', new BufferAttribute(colors, 3));
    transform.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(0, yaw, 0)), unit);
    part.applyMatrix4(transform); parts.push(part);
  }
  for (const row of rows) {
    const p = terracePoint(row.terrace, 0, row.d);
    box(p.x, row.y - 0.23, p.z, row.width, 0.46, row.depth + 0.02, row.terrace.yaw, shades.row);
    const edge = terracePoint(row.terrace, 0, row.d - row.depth / 2 + 0.05);
    box(edge.x, row.y + 0.025, edge.z, row.width, 0.05, 0.08, row.terrace.yaw, '#d1c9aa');
  }
  for (const row of fascia) {
    const p = terracePoint(row.terrace, 0, row.d);
    // Dark LED housing; the ribbon itself is drawn by AdBoards on the pitch-facing side.
    box(p.x, row.y - 0.4, p.z, row.width, FASCIA.below + FASCIA.above, FASCIA.depth, row.terrace.yaw, '#1a1d23');
    box(p.x, row.y + 0.25, p.z, row.width, 0.08, 0.2, row.terrace.yaw, '#c2c9c4');
  }
  for (const wall of backWalls(stadium, rows)) {
    box(wall.x, wall.y, wall.z, wall.span, wall.height, 0.16, wall.yaw, backWallShade(stadium.id));
    if (wall.shaded) box(wall.shaded.x, (wall.shaded.bottom + wall.top) / 2, wall.shaded.z, wall.span,
      wall.top - wall.shaded.bottom, 0.04, wall.yaw, '#1f2735');
  }
  // Elliptical wedges meet the unequal side/end rakes. Near corners terminate
  // at z=21.5, so neither the entrance nor the new city gains a walking surface.
  for (const row of corners) {
    const vertices: number[] = [], colors: number[] = [];
    const shade = new Color(shades.corner);
    const riserShade = new Color(shades.riser), wallShade = new Color(backWallShade(stadium.id));
    const rowIndex = Number(row.id.slice(row.id.lastIndexOf('-') + 1));
    const section = row.id.slice(0, row.id.lastIndexOf('-'));
    const previous = corners.find(candidate => candidate.id === `${section}-${rowIndex - 1}`);
    const outermost = !corners.some(candidate => candidate.id === `${section}-${rowIndex + 1}`);
    function quad(points: readonly { x: number; y: number; z: number }[], color: Color) {
      for (const index of [0, 1, 2, 0, 2, 3]) {
        const p = points[index]; vertices.push(p.x, p.y, p.z); colors.push(color.r, color.g, color.b);
      }
    }
    const base = (p: { x: number; y: number; z: number }) => ({ ...p, y: Math.max(0.04, floorAt?.(p.x, p.z) ?? 0.04) });
    // Over lower corner seats the corner overhangs like a compact upper tier: its front is a
    // fascia-deep face and its ends stay open, so the rows below run on underneath.
    const overSeats = (...points: { x: number; z: number }[]) => points.some(p => floorAt?.(p.x, p.z) !== undefined);
    const fascia = (p: { x: number; y: number; z: number }) => overSeats(p)
      ? { ...p, y: Math.max(base(p).y, p.y - FASCIA.below - FASCIA.above) } : base(p);
    for (let segment = 0; segment < 12; segment++) {
      const a = segment / 12 * Math.PI / 2, b = (segment + 1) / 12 * Math.PI / 2;
      const points = [cornerPoint(row, a), cornerPoint(row, a, 1), cornerPoint(row, b, 1), cornerPoint(row, b)];
      quad(points, shade);
      // Close each vertical step at the unchanged inner arc. The first riser
      // reaches the ground; subsequent ones meet the previous row precisely.
      quad([points[0], points[3],
        previous ? { ...points[3], y: cornerPoint(previous, b).y } : fascia(points[3]),
        previous ? { ...points[0], y: cornerPoint(previous, a).y } : fascia(points[0])], riserShade);
      if (outermost) {
        quad([points[1], base(points[1]), base(points[2]), points[2]], wallShade);
      }
      // Ends join the straight stands as solid stepped supports, rather than
      // leaving a view through the undersides of the curved seating ribbons.
      if (segment === 0 && !overSeats(points[0], points[1])) quad([points[0], base(points[0]), base(points[1]), points[1]], wallShade);
      if (segment === 11 && !overSeats(points[2], points[3])) quad([points[3], points[2], base(points[2]), base(points[3])], wallShade);
    }
    const part = new BufferGeometry();
    part.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
    part.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    part.computeVertexNormals(); parts.push(part);
  }
  const geometry = parts.length ? mergeGeometries(parts)! : new BufferGeometry();
  parts.forEach(part => part.dispose()); geometry.computeBoundingSphere();
  return { geometry, crowdPoints: getDecorativeCrowdPoints(stadium),
    cameraObstructions: getDecorativeCameraObstructions(stadium),
    tierCounts: Object.fromEntries((config?.visualStands ?? []).map(spec => [spec.terraceId, spec.tierCount])) };
}

/** Dense distant silhouettes are scenery, not individual actors or fake viewers. */
export function createStaticCrowdGeometry(stadium: StadiumDefinition): BufferGeometry {
  const points = getDecorativeCrowdPoints(stadium), config = getStadiumAtmosphere(stadium.id);
  const shirts = silhouetteShirts(stadium.id);
  const vertices: number[] = [], colors: number[] = [], normals: number[] = [];
  for (const point of points) {
    const variation = atmosphereHash(point.id, config?.seed);
    const shirt = new Color(shirts[variation < 0.12 ? 0 : variation < 0.28 ? 1 : variation < 0.5 ? 2 : 3]);
    const skin = new Color(variation < 0.5 ? '#b88768' : '#d5aa82');
    const c = Math.cos(point.yaw), s = Math.sin(point.yaw);
    function quad(width: number, bottom: number, height: number, color: Color) {
      const corners = [[-width / 2, bottom], [width / 2, bottom], [width / 2, bottom + height], [-width / 2, bottom + height]];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        vertices.push(point.x + c * corners[i][0], point.y + corners[i][1], point.z - s * corners[i][0] + 0.10);
        colors.push(color.r, color.g, color.b); normals.push(s, 0, c);
      }
    }
    quad(0.47, 0.40, 0.57, shirt); quad(0.23, 0.96, 0.23, skin);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeBoundingSphere();
  return geometry;
}
