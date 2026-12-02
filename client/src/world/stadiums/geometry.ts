import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler,
  Matrix4, Quaternion, Shape, ShapeGeometry, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { StadiumDefinition } from '../../../../shared/stadiums';
import { getStadiumAtmosphere } from '../../../../shared/stadiumAtmosphere';
import { createCornerStandGeometry, getCornerFloorAt } from './cornerStands';
import { createDecorativeStands, getDecorativeRoofs, type DecorativeRoof } from './decorativeStands';
import type { EntranceFacade } from './StadiumEntrance';
import { tunnelGateSign } from './tunnelSign';

export interface StadiumTheme {
  modern: boolean;
  variant?: 'old-trafford' | 'emirates';
  primary: string;
  secondary: string;
  wall: string;
  club: string;
  stand: string;
  entrance: string;
  /** Materials for the buildings that close the entrance end, where the layout has them. */
  facade?: EntranceFacade;
}

// Static architectural parts share a vertex-colour material and one draw call.
export function buildStadium(stadium: StadiumDefinition, theme: StadiumTheme) {
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4(), rotation = new Quaternion(), euler = new Euler();
  const position = new Vector3(), unit = new Vector3(1, 1, 1);
  function add(source: BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (source !== geometry) source.dispose();
    geometry.deleteAttribute('uv');
    const rgb = new Color(color);
    const colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = rgb.r; colors[i + 1] = rgb.g; colors[i + 2] = rgb.b; }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    matrix.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(rx, ry, rz)), unit);
    geometry.applyMatrix4(matrix);
    parts.push(geometry);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, rx = 0, ry = 0) {
    add(new BoxGeometry(w, h, d), color, x, y, z, rx, ry);
  }
  function beam(a: number[], b: number[], radius: number, color: string) {
    const start = new Vector3(...a), end = new Vector3(...b);
    const direction = end.clone().sub(start), midpoint = start.add(end).multiplyScalar(0.5);
    const geometry = new CylinderGeometry(radius, radius, direction.length(), 6);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()));
    add(geometry, color, midpoint.x, midpoint.y, midpoint.z);
  }
  const { layout, pitch } = stadium;
  const united = theme.variant === 'old-trafford', emirates = theme.variant === 'emirates';
  const field = layout.field;
  const cx = field?.centerX ?? layout.tunnel.x, near = field?.nearZ ?? -14;
  const far = field?.farZ ?? near - pitch.length, cz = field?.centerZ ?? (near + far) / 2;
  const halfWidth = pitch.width / 2, concrete = united ? '#969da1' : emirates ? '#c3c8ca' : theme.modern ? '#aebbc7' : '#a99b91';
  const steel = '#586579', chalk = '#edf3dc';

  // The pitch and the front apron share the deck's ground level, with no step to trap walkers.
  box(cx, -0.35, cz, pitch.width + 15, 0.7, pitch.length + 14, '#446d55');
  if (layout.walkBoundary) {
    const ground = new Shape();
    for (const [index, point] of layout.walkBoundary.entries()) {
      if (index === 0) ground.moveTo(point.x, -point.z);
      else ground.lineTo(point.x, -point.z);
    }
    ground.closePath();
    add(new ShapeGeometry(ground), '#b7b2a5', 0, 0.04, 0, -Math.PI / 2);
  }
  // Grass runs on past the lines to just inside the pitch-side boards, then artificial turf
  // reaches the stand fronts (3.7 m, where the concrete walkways begin). Both sit just above
  // the walking ground and below the mown stripes.
  if (field) {
    box(cx, 0.041, cz, pitch.width + 7.4, 0.008, pitch.length + 7.4, '#3b6650');
    box(cx, 0.043, cz, pitch.width + 5.4, 0.008, pitch.length + 5.4, '#4b865f');
  }
  for (let stripe = 0; stripe < 14; stripe++) {
    box(cx, 0.0525, far + (stripe + 0.5) * pitch.length / 14, pitch.width, 0.025, pitch.length / 14,
      stripe % 2 ? '#467e5c' : '#538e66');
  }
  const line = (x: number, z: number, width: number, depth: number) => box(x, 0.076, z, width, 0.018, depth, chalk);
  line(cx, cz, pitch.width, 0.13);
  for (const side of [-1, 1]) {
    line(cx + side * halfWidth, cz, 0.13, pitch.length);
    const end = side < 0 ? far : near, direction = side < 0 ? 1 : -1;
    line(cx, end, pitch.width, 0.13);
    for (const [width, depth] of [[40.32, 16.5], [18.32, 5.5]]) {
      line(cx, end + direction * depth, width, 0.13);
      for (const flank of [-1, 1]) line(cx + flank * width / 2, end + direction * depth / 2, 0.13, depth);
    }
  }
  for (let step = 0; step < 64; step++) {
    const a = step / 64 * Math.PI * 2, b = (step + 1) / 64 * Math.PI * 2;
    beam([cx + Math.cos(a) * 9.15, 0.075, cz + Math.sin(a) * 9.15],
      [cx + Math.cos(b) * 9.15, 0.075, cz + Math.sin(b) * 9.15], 0.035, chalk);
  }
  /** A chalk arc of `radius` around (x, z) from angle `from` to `to` (radians, x = cos, z = sin). */
  function arc(x: number, z: number, radius: number, from: number, to: number, steps: number) {
    for (let step = 0; step < steps; step++) {
      const a = from + (to - from) * step / steps, b = from + (to - from) * (step + 1) / steps;
      beam([x + Math.cos(a) * radius, 0.075, z + Math.sin(a) * radius],
        [x + Math.cos(b) * radius, 0.075, z + Math.sin(b) * radius], 0.035, chalk);
    }
  }
  const spot = (x: number, z: number) => add(new CylinderGeometry(0.15, 0.15, 0.018, 16), chalk, x, 0.076, z);
  spot(cx, cz);
  for (const side of [-1, 1]) {
    const end = side < 0 ? far : near, direction = side < 0 ? 1 : -1;
    // Penalty mark 11 m out; its 9.15 m arc shows only beyond the 16.5 m box (about 53 degrees each way).
    const penaltyZ = end + direction * 11, open = Math.acos(5.5 / 9.15);
    spot(cx, penaltyZ);
    arc(cx, penaltyZ, 9.15, direction * Math.PI / 2 - open, direction * Math.PI / 2 + open, 16);
    for (const flank of [-1, 1]) {
      // A 1 m quarter circle inside each corner, and a 1.5 m flag post on the corner itself.
      const x = cx + flank * halfWidth;
      const inward = Math.atan2(direction, -flank);
      arc(x, end, 1, inward - Math.PI / 4, inward + Math.PI / 4, 6);
      beam([x, 0.05, end], [x, 1.55, end], 0.022, '#f2f2ee');
      // A light flag with a club-colour edge reads against the crowd behind it.
      box(x - flank * 0.21, 1.38, end, 0.4, 0.28, 0.012, theme.secondary);
      box(x - flank * 0.39, 1.38, end, 0.06, 0.28, 0.016, theme.primary);
    }
  }
  // Technical areas: 1 m beyond each dugout's ends and up to 1 m from the touchline.
  for (const dugout of layout.dugouts ?? []) {
    const inner = cx + dugout.side * (halfWidth + 1), outer = dugout.x - dugout.side * dugout.width / 2;
    const zMin = dugout.z - dugout.depth / 2 - 1, zMax = dugout.z + dugout.depth / 2 + 1;
    line(inner, (zMin + zMax) / 2, 0.1, zMax - zMin);
    for (const z of [zMin, zMax]) line((inner + outer) / 2, z, Math.abs(outer - inner), 0.1);
  }

  // Shared row and aisle coordinates keep visible stair treads under the server-authoritative feet.
  for (const terrace of layout.terraces ?? []) {
    const { x, z, yaw, width, rows, rise, rowDepth, columns, columnSpacing, aisleColumns } = terrace;
    const sine = Math.sin(yaw), cosine = Math.cos(yaw);
    const point = (u: number, d: number, y: number) => [x + cosine * u + sine * d, y, z - sine * u + cosine * d];
    function tread(u: number, d: number, w: number, depth: number, top: number, color: string) {
      const p = point(u, d, (top - 0.10) / 2);
      box(p[0], p[1], p[2], w, top + 0.10, depth, color, 0, yaw);
    }
    function edge(u: number, d: number, w: number, top: number, depth = 0.035) {
      const p = point(u, d, top + 0.012);
      box(p[0], p[1], p[2], w, 0.018, depth, '#e5debf', 0, yaw);
    }
    const bands: Array<{ min: number; max: number }> = [];
    for (const column of aisleColumns) {
      const center = (column - (columns - 1) / 2) * columnSpacing;
      const min = Math.max(-width / 2, center - columnSpacing / 2);
      const max = Math.min(width / 2, center + columnSpacing / 2);
      const previous = bands[bands.length - 1];
      if (previous && min <= previous.max + 0.001) previous.max = max;
      else bands.push({ min, max });
    }
    // A flat front walkway leads directly into every staircase, with painted entry chevrons.
    tread(0, -0.65, width, 1.3, 0.04, concrete);
    for (const band of bands) {
      const middle = (band.min + band.max) / 2;
      for (const side of [-1, 1]) beam(point(middle + side * 0.30, -0.95, 0.058), point(middle, -0.55, 0.058), 0.028, '#f3e8b8');
    }
    for (let row = 0; row < rows; row++) {
      const floor = 0.08 + row * rise;
      let start = -width / 2;
      for (const band of [...bands, { min: width / 2, max: width / 2 }]) {
        if (band.min > start + 0.01) {
          const middle = (start + band.min) / 2, span = band.min - start;
          tread(middle, (row + 0.5) * rowDepth, span, rowDepth, floor, concrete);
          edge(middle, row * rowDepth + 0.03, span, floor);
        }
        start = band.max;
      }
      for (const band of bands) {
        for (let step = 0; step < 4; step++) {
          const top = floor + step * rise / 4;
          const stepDepth = rowDepth / 4;
          const middle = (band.min + band.max) / 2;
          tread(middle, row * rowDepth + (step + 0.5) * stepDepth, band.max - band.min, stepDepth, top, '#c5c0b2');
          edge(middle, row * rowDepth + step * stepDepth + 0.025, band.max - band.min, top);
        }
      }
    }
    const depth = rows * rowDepth, top = 0.08 + (rows - 0.25) * rise;
    // Side and rear rails describe real boundaries, while every front entrance remains open.
    for (const side of [-1, 1]) {
      for (let row = 0; row < rows; row++) {
        const d = row * rowDepth, y = 0.08 + row * rise;
        beam(point(side * width / 2, d, y + 1), point(side * width / 2, d + rowDepth, y + rise + 1), 0.04, steel);
        if (row % 2 === 0) beam(point(side * width / 2, d, y), point(side * width / 2, d, y + 1), 0.045, steel);
      }
    }
    beam(point(-width / 2, depth, top + 1), point(width / 2, depth, top + 1), 0.045, steel);
    for (let u = -width / 2; u <= width / 2; u += 2) beam(point(u, depth, top), point(u, depth, top + 1), 0.045, steel);
  }
  // The lower tier continues round every corner in the same concrete, between the stands.
  if (layout.terraces?.length) {
    parts.push(createCornerStandGeometry(stadium, { tread: concrete, riser: concrete,
      wall: '#' + new Color(concrete).multiplyScalar(0.8).getHexString(), aisle: '#c5c0b2', edge: '#e5debf' }));
  }
  /**
   * One continuous ring roof with translucent panels, white tubular ribs and two
   * primary trusses. It is visual only: nothing reaches the walkable bowl, and the
   * section above the entrance stays open so the gate and city remain in view.
   */
  function ringRoof() {
    const segments = 160, exponent = 0.25, entryHalf = 13.5;
    const inner = { x: halfWidth + 4, far: pitch.length / 2 + 4, near: pitch.length / 2 + 4 };
    const outer = { x: halfWidth + 52, far: pitch.length / 2 + 51.5, near: 21.4 - cz };
    function ringPoint(angle: number, fraction: number) {
      const cosine = Math.cos(angle), sine = Math.sin(angle);
      const radiusX = inner.x + (outer.x - inner.x) * fraction;
      const radiusZ = sine > 0 ? inner.near + (outer.near - inner.near) * fraction
        : inner.far + (outer.far - inner.far) * fraction;
      // Lower over the Clock End, with a gentle wave that dips at every corner.
      const dip = sine > 0 ? 5.2 * Math.pow(sine, 6) : 0;
      return [cx + Math.sign(cosine) * Math.pow(Math.abs(cosine), exponent) * radiusX,
        31 - dip + Math.cos(angle * 4) + fraction * 1.6,
        cz + Math.sign(sine) * Math.pow(Math.abs(sine), exponent) * radiusZ];
    }
    // Above the entrance the ring is pinned to a straight edge at the gap, so the
    // Clock End roof keeps its full depth right up to the opening.
    function clipped(angle: number, fraction: number) {
      const point = ringPoint(angle, fraction);
      if (Math.sin(angle) <= 0 || Math.abs(point[0] - cx) >= entryHalf) return point;
      const side = Math.sign(Math.cos(angle));
      return side === 0 ? undefined : [cx + side * entryHalf, point[1], point[2]];
    }
    const panels: number[] = [], glass: number[] = [];
    const bands = [0, 0.14, 0.55, 1];
    for (let segment = 0; segment < segments; segment++) {
      const a = segment / segments * Math.PI * 2, b = (segment + 1) / segments * Math.PI * 2;
      for (let band = 0; band < bands.length - 1; band++) {
        const p0 = clipped(a, bands[band]), p1 = clipped(a, bands[band + 1]);
        const q0 = clipped(b, bands[band]), q1 = clipped(b, bands[band + 1]);
        if (!p0 || !p1 || !q0 || !q1) continue;
        (band === 0 ? glass : panels).push(...p0, ...q1, ...p1, ...p0, ...q0, ...q1);
      }
      const start = clipped(a, 0), end = clipped(b, 0);
      if (start && end) beam(start, end, 0.18, '#f4f6f4');
      const outerStart = clipped(a, 1), outerEnd = clipped(b, 1);
      if (outerStart && outerEnd) beam(outerStart, outerEnd, 0.16, '#e7ecea');
      if (segment % 4 === 0 && start && outerStart) {
        const middle = clipped(a, 0.55)!;
        beam(start, [middle[0], middle[1] + 1.6, middle[2]], 0.12, '#f4f6f4');
        beam([middle[0], middle[1] + 1.6, middle[2]], outerStart, 0.12, '#f4f6f4');
        beam(start, outerStart, 0.1, '#dfe6e6');
      }
    }
    for (const [vertices, color] of [[panels, '#cfd9de'], [glass, '#93adbb']] as const) {
      const roof = new BufferGeometry();
      roof.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
      roof.computeVertexNormals();
      add(roof, color, 0, 0, 0);
    }
    // Two primary trusses run the length of the bowl above the side roofs.
    const farEnd = cz - 92, nearEnd = 8;
    for (const flank of [-1, 1]) {
      const x = cx + flank * 58, top = 37.5, bottom = 34;
      for (const offset of [-1.6, 1.6]) beam([x + offset, bottom, farEnd], [x + offset, bottom, nearEnd], 0.22, '#f1f4f2');
      beam([x, top, farEnd], [x, top, nearEnd], 0.26, '#f1f4f2');
      for (let z = farEnd; z < nearEnd - 0.1; z += 6) {
        const next = Math.min(nearEnd, z + 6);
        for (const offset of [-1.6, 1.6]) {
          beam([x + offset, bottom, z], [x, top, next], 0.1, '#e3e9e8');
          beam([x + offset, bottom, next], [x, top, next], 0.1, '#e3e9e8');
        }
      }
    }
    // The Clock End fascia carries the club name and the clock above the pitch.
    for (const flank of [-1, 1]) {
      box(cx + flank * 27, 24.3, -9.85, 26, 2.4, 0.3, theme.primary);
    }
  }

  const whiteSteel = '#eef1ee', roofTop = united ? '#9ba1a5' : '#697780';
  /**
   * Anfield and Old Trafford carry their roof steel on top, as white trusses seen
   * against the sky: rafters at every bay, chords along the length and diagonal lacing.
   * Anfield's three-tier Main Stand gets the tall single truss its roof hangs from.
   */
  function exposedTrussRoof(roof: DecorativeRoof) {
    const cosine = Math.cos(roof.yaw), sine = Math.sin(roof.yaw);
    const p = (u: number, d: number, y: number) => [roof.x + cosine * u + sine * d, y, roof.z - sine * u + cosine * d];
    box(roof.x, roof.y, roof.z, roof.localWidth, roof.height, roof.localDepth, roofTop, 0, roof.yaw);
    const front = p(0, -roof.localDepth / 2 + 0.1, roof.y - 0.45);
    box(front[0], front[1], front[2], roof.localWidth, 0.85, 0.25, '#c3cbc8', 0, roof.yaw);
    const mainStand = !united && roof.terraceId === 'left';
    const rise = mainStand ? 6.5 : united ? 3.6 : 2.6, radius = united || mainStand ? 0.11 : 0.09;
    const bays = Math.ceil(roof.localWidth / 8), base = roof.y + roof.height / 2;
    const rafters = Array.from({ length: bays + 1 }, (_, bay) => {
      const u = -roof.localWidth / 2 + bay * roof.localWidth / bays;
      return { front: p(u, -roof.localDepth / 2 + 0.4, base), peak: p(u, roof.localDepth * (mainStand ? 0.12 : 0.22), base + rise),
        back: p(u, roof.localDepth / 2 - 0.4, base) };
    });
    // Cantilevers are entirely above the bowl, never ground-level pillars.
    for (const [bay, rafter] of rafters.entries()) {
      beam(rafter.front, rafter.peak, radius, whiteSteel);
      beam(rafter.peak, rafter.back, radius, whiteSteel);
      if (united) beam(rafter.front, rafter.back, radius * 0.8, whiteSteel);
      const next = rafters[bay + 1];
      if (!next) continue;
      beam(rafter.peak, next.peak, radius * 1.3, whiteSteel);
      beam(rafter.front, next.front, radius, whiteSteel);
      beam(rafter.back, next.back, radius, whiteSteel);
      beam(bay % 2 ? rafter.peak : next.peak, bay % 2 ? next.front : rafter.front, radius * 0.7, whiteSteel);
      beam(bay % 2 ? rafter.peak : next.peak, bay % 2 ? next.back : rafter.back, radius * 0.7, whiteSteel);
    }
  }
  /**
   * Closes the gaps between the separate stand roofs over the curved corner stands, as
   * Old Trafford's quadrants and Anfield's corner infills do. Each corner is a squared
   * quarter-ellipse that slopes from the side roof's height to the end roof's height,
   * sitting just above both roof tops where they overlap. Visual only.
   */
  function cornerRoofs() {
    if (!field) return;
    const roofOf = (id: string) => decorativeRoofs.find(roof => roof.terraceId === id);
    for (const flank of [-1, 1]) {
      const side = roofOf(flank < 0 ? 'left' : 'right');
      if (!side) continue;
      for (const end of ['far', 'near'] as const) {
        const endRoof = roofOf(end === 'far' ? 'far' : flank < 0 ? 'near-left' : 'near-right');
        if (!endRoof) continue;
        const cornerX = cx + flank * (halfWidth + 6.5), cornerZ = end === 'far' ? far - 4 : near + 4;
        const direction = end === 'far' ? -1 : 1;
        const sideOuter = flank < 0 ? side.x - side.width / 2 : side.x + side.width / 2;
        const endOuter = end === 'far' ? endRoof.z - endRoof.depth / 2 : endRoof.z + endRoof.depth / 2;
        const radiusX = Math.abs(sideOuter - cornerX), radiusZ = Math.abs(endOuter - cornerZ);
        const sideY = side.y + side.height / 2 + 0.02, endY = endRoof.y + endRoof.height / 2 + 0.02;
        const steps = 12, rim: number[][] = [];
        for (let step = 0; step <= steps; step++) {
          const angle = step / steps * Math.PI / 2;
          const along = Math.pow(Math.cos(angle), 0.45), across = Math.pow(Math.sin(angle), 0.45);
          rim.push([cornerX + flank * along * radiusX, sideY + (endY - sideY) * step / steps, cornerZ + direction * across * radiusZ]);
        }
        const centre = [cornerX, Math.max(sideY, endY), cornerZ];
        const vertices: number[] = [];
        for (let step = 0; step < steps; step++) {
          vertices.push(...centre, ...rim[step], ...rim[step + 1]);
          if (step % 3 === 0) beam([centre[0], centre[1] + 0.3, centre[2]], [rim[step][0], rim[step][1] + 0.3, rim[step][2]], 0.09, whiteSteel);
          beam(rim[step], rim[step + 1], 0.1, whiteSteel);
        }
        const surface = new BufferGeometry();
        surface.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
        surface.computeVertexNormals();
        add(surface, roofTop, 0, 0, 0);
      }
    }
  }

  /**
   * Tottenham's continuous rounded roof. As at the real stadium, a glazed inner ring lets
   * light reach the pitch and white radial ribs run from the inner edge across the opaque
   * outer roof. With the enclosed decorative bowl, its height and outer edge follow the
   * stand roofs (decorative roof boxes are layout data only here); otherwise it keeps the
   * original low roof raised over the South Stand.
   */
  function continuousRoof() {
    const roofOf = (id: string) => decorativeRoofs.find(roof => roof.terraceId === id);
    const left = roofOf('left'), right = roofOf('right'), farRoof = roofOf('far');
    const nearRoof = roofOf('near-left') ?? roofOf('near-right');
    const sideY = left?.y ?? 25, endY = farRoof?.y ?? 35;
    // Outer radii reach just past the backs of the stands and corners; a squarer curve
    // (exponent 0.5) covers the tall corners that a rounder one would leave open.
    const outerX = left && right ? Math.max(cx - (left.x - left.width / 2), right.x + right.width / 2 - cx) + 1.5 : halfWidth + 33;
    const outerFar = farRoof ? cz - (farRoof.z - farRoof.depth / 2) + 1.5 : pitch.length / 2 + 35;
    const outerNear = nearRoof ? nearRoof.z + nearRoof.depth / 2 - cz : pitch.length / 2 + 35;
    const exponent = tiers ? 0.5 : 0.65;
    const glass: number[] = [], solid: number[] = [];
    const segments = 96, glassEdge = 0.32;
    function roofPoint(angle: number, fraction: number) {
      const cosine = Math.cos(angle), sine = Math.sin(angle);
      const radiusX = halfWidth + 4 + (outerX - halfWidth - 4) * fraction;
      const radiusZ = pitch.length / 2 + 4 + ((sine > 0 ? outerNear : outerFar) - pitch.length / 2 - 4) * fraction;
      return [cx + Math.sign(cosine) * Math.pow(Math.abs(cosine), exponent) * radiusX,
        sideY + Math.max(0, -sine) * (endY - sideY) + fraction * 1.1,
        cz + Math.sign(sine) * Math.pow(Math.abs(sine), exponent) * radiusZ];
    }

    for (let segment = 0; segment < segments; segment++) {
      const a = segment / segments * Math.PI * 2, b = (segment + 1) / segments * Math.PI * 2;
      for (const [from, to, target] of [[0, glassEdge, glass], [glassEdge, 1, solid]] as const) {
        const innerA = roofPoint(a, from), outerA = roofPoint(a, to);
        const innerB = roofPoint(b, from), outerB = roofPoint(b, to);
        target.push(...innerA, ...outerB, ...outerA, ...innerA, ...innerB, ...outerB);
      }
      beam(roofPoint(a, 0), roofPoint(b, 0), 0.16, '#f0f4f2');
      beam(roofPoint(a, glassEdge), roofPoint(b, glassEdge), 0.12, '#e4ecee');
      if (segment % 2 === 0) {
        // Each rib arches slightly above the roof skin, highest over the glass edge.
        const lift = (fraction: number) => {
          const point = roofPoint(a, fraction);
          return [point[0], point[1] + 0.25 + Math.sin(fraction * Math.PI) * 0.9, point[2]];
        };
        for (const [from, to] of [[0, glassEdge], [glassEdge, 0.66], [0.66, 1]]) beam(lift(from), lift(to), 0.1, '#f3f6f4');
      }
    }
    for (const [vertices, color] of [[glass, '#a9c6d3'], [solid, '#9fb0bf']] as const) {
      const roof = new BufferGeometry();
      roof.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
      roof.computeVertexNormals();
      add(roof, color, 0, 0, 0);
    }
  }

  const atmosphere = getStadiumAtmosphere(stadium.id);
  const tiers = !!atmosphere?.visualStands.length;
  const decorativeRoofs = tiers ? getDecorativeRoofs(stadium) : [];
  const farRoofY = decorativeRoofs.find(roof => roof.terraceId === 'far')?.y ?? (united ? 27 : theme.modern ? 35 : 23);

  if (tiers) {
    // Keep the lower authored bowl intact. Only the visual tiers and their roofs
    // grow; near-side floors and roofs finish at z=22, leaving the city open.
    const addition = createDecorativeStands(stadium, getCornerFloorAt(stadium));
    parts.push(addition.geometry);
    if (emirates) ringRoof();
    else if (theme.modern) continuousRoof();
    else {
      for (const roof of decorativeRoofs) exposedTrussRoof(roof);
      cornerRoofs();
    }
  } else if (united) {
    // Separate rectangular cantilever roofs and visible steel webs distinguish Old Trafford.
    // All trusses stay above the seating bowl; they add no supports in walking routes.
    const roof = '#9ba1a5', edge = '#cbd0d0', truss = '#d7dbd7';
    box(cx, farRoofY, far - 17, pitch.width + 30, 0.65, 31, roof);
    box(cx, farRoofY - 0.4, far - 1.6, pitch.width + 30, 0.9, 0.32, edge);
    box(cx - halfWidth - 20, 31, cz, 34, 0.7, pitch.length + 31, roof);
    box(cx - halfWidth - 3.1, 30.5, cz, 0.32, 1.0, pitch.length + 31, edge);
    box(cx + halfWidth + 16, 23, cz, 27, 0.65, pitch.length + 31, roof);
    box(cx + halfWidth + 2.6, 22.5, cz, 0.32, 1.0, pitch.length + 31, edge);
    for (const flank of [-1, 1]) {
      box(cx + flank * 28, 22, 15, 31, 0.65, 26, roof);
      box(cx + flank * 28, 20.8, 1.9, 30, 1.8, 0.35, theme.primary);
    }
    function cantilever(inner: number[], outer: number[]) {
      const point = (fraction: number, upper: boolean) => [
        inner[0] + (outer[0] - inner[0]) * fraction,
        inner[1] + (upper ? 0.35 + fraction * 3.8 : -0.5),
        inner[2] + (outer[2] - inner[2]) * fraction,
      ];
      for (let part = 0; part <= 4; part++) {
        const t = part / 4;
        beam(point(t, false), point(t, true), 0.09, truss);
        if (part === 4) continue;
        const next = (part + 1) / 4;
        beam(point(t, false), point(next, false), 0.14, truss);
        beam(point(t, true), point(next, true), 0.14, truss);
        beam(point(t, part % 2 === 0), point(next, part % 2 !== 0), 0.09, truss);
      }
    }
    for (let bay = 0; bay <= 10; bay++) {
      const x = cx - halfWidth - 10 + bay * (pitch.width + 20) / 10;
      cantilever([x, farRoofY, far - 1.7], [x, farRoofY, far - 32.3]);
    }
    for (let bay = 0; bay <= 9; bay++) {
      const z = far - 10 + bay * (pitch.length + 20) / 9;
      cantilever([cx - halfWidth - 3.2, 31, z], [cx - halfWidth - 36.7, 31, z]);
      cantilever([cx + halfWidth + 2.7, 23, z], [cx + halfWidth + 29.3, 23, z]);
    }
    for (const flank of [-1, 1]) {
      for (let bay = 0; bay < 4; bay++) {
        const x = cx + flank * 28 - 13 + bay * 8.67;
        cantilever([x, 22, 2.1], [x, 22, 27.8]);
      }
    }
  } else if (theme.modern) {
    continuousRoof();
  } else {
    box(cx, farRoofY, far - 17, pitch.width + 27, 0.65, 31, '#5a6271', -0.035);
    box(cx - halfWidth - 19, 28, cz, 32, 0.7, pitch.length + 25, '#778088', 0, 0);
    box(cx + halfWidth + 15, 21, cz, 25, 0.55, pitch.length + 20, '#646e77');
    for (const flank of [-1, 1]) {
      box(cx + flank * 28, 18.7, 15, 31, 0.55, 26, '#68747e');
    }
    for (let column = 0; column < 9; column++) {
      const x = cx - 38 + column * 9.5;
      beam([x, farRoofY, far - 2], [x, farRoofY + 3, far - 19], 0.16, '#a5acaf');
      beam([x, farRoofY + 3, far - 19], [x, farRoofY, far - 32], 0.16, '#a5acaf');
    }
  }

  // Roof-mounted light strips give the far bowl depth without expensive real lights.
  for (const flank of [-1, 1]) {
    for (let bay = 0; bay < 10; bay++) {
      const z = far + 4 + bay * pitch.length / 10;
      const raisedRoof = decorativeRoofs.find(roof => roof.terraceId === (flank < 0 ? 'left' : 'right'));
      box(cx + flank * (halfWidth + 5), raisedRoof ? raisedRoof.y - 1 : united ? flank < 0 ? 30 : 22 : theme.modern ? 25 : flank < 0 ? 27 : 20, z, 0.4, 0.3, 4.1, '#e4edda');
    }
  }
  box(cx, farRoofY - 2, far - 4, 35, 1.8, 0.6, theme.primary);
  const t = layout.tunnel, k = layout.kiosk;
  if (!layout.walkBoundary) box(cx, -0.06, 0, 25, 0.2, 19, '#b7b2a5');
  box(t.x, 0, (t.frontZ + t.backZ) / 2, t.width, 0.13, t.backZ - t.frontZ, '#b3ada1');
  const wallX = (t.width - t.wall) / 2;
  const gatePostColor = united ? '#aab0b3' : theme.modern ? '#dce4e7' : '#8e5345';
  for (const side of [-1, 1]) {
    const x = t.x + side * wallX, midZ = (t.frontZ + t.backZ) / 2;
    box(x, t.ceiling / 2, midZ, t.wall, t.ceiling, t.backZ - t.frontZ, theme.wall);
    box(x - side * 0.12, 0.9, midZ, 0.04, 1.25, t.backZ - t.frontZ, theme.primary);
    if (!theme.modern && !united) {
      for (let row = 0; row < 12; row++) {
        box(x - side * 0.121, 1.6 + row * 0.19, midZ, 0.012, 0.012, t.backZ - t.frontZ, '#aa7a67');
      }
    }
    const gatePost = layout.gatePosts?.[side < 0 ? 0 : 1];
    box(gatePost?.x ?? x, 2.15, gatePost?.z ?? t.frontZ - 0.05, gatePost?.width ?? 0.48,
      4.3, gatePost?.depth ?? 0.65, gatePostColor);
  }
  box(t.x, t.ceiling + 0.12, (t.frontZ + t.backZ) / 2, t.width + 0.4, 0.24, t.backZ - t.frontZ, theme.modern ? '#dce4e7' : '#5b626e');
  box(t.x, 4.45, t.frontZ, t.width + 0.5, 0.65, 0.4, theme.primary);
  // The header board under the ceiling that carries the club's tunnel sign (ClubStadium).
  const header = tunnelGateSign(layout).board;
  box(header.x, header.y, header.z, header.width, header.height, header.depth, theme.primary);
  // The original short tunnel keeps its three strips; a longer one gets one about every 3 m.
  const tunnelLength = t.backZ - t.frontZ, lightCount = Math.round(tunnelLength / 3);
  const lights = tunnelLength > 10 ? Array.from({ length: lightCount }, (_, i) => (i + 0.5) / lightCount) : [0.2, 0.5, 0.8];
  for (const fraction of lights) {
    box(t.x, t.ceiling - 0.03, t.frontZ + tunnelLength * fraction, 3.8, 0.04, 0.16, '#f6e9c9');
  }
  if (layout.cityDistrict?.enclosedApproach) {
    // The tunnel opens on to the square: a second gateway, and red roof edges that
    // mark the covered entrance along its whole length from above.
    box(t.x, 4.45, t.backZ, t.width + 0.5, 0.65, 0.4, theme.primary);
    for (const side of [-1, 1]) {
      box(t.x + side * (t.width / 2 + 0.2), t.ceiling + 0.12, (t.frontZ + t.backZ) / 2, 0.16, 0.42, tunnelLength, theme.primary);
      // Flush with the inner wall face, so the square-side gateway narrows nothing.
      box(t.x + side * (wallX + 0.07), 2.15, t.backZ - 0.22, 0.36, 4.3, 0.55, gatePostColor);
    }
  }

  box(k.x, 1.03, k.z, k.width, 2.06, k.depth, theme.wall);
  box(k.x, 2.1, k.z, k.width + 0.35, 0.18, k.depth + 0.4, theme.primary);
  box(k.x, 1.15, k.z + k.depth / 2 + 0.01, k.width - 0.5, 0.8, 0.05, '#1e2c3a');
  box(k.x, 0.74, k.z + k.depth / 2 + 0.13, k.width - 0.4, 0.1, 0.35, '#e0d7c5');
  box(k.x, 2.47, k.z + 0.1, 2.8, 0.58, 0.16, theme.primary);

  // Trace the shared walking boundary, leaving the route from the fan deck to the pitch open.
  const limits = layout.worldLimits;
  function rail(a: number[], end: number[]) {
    beam([a[0], 0.96, a[1]], [end[0], 0.96, end[1]], 0.045, steel);
    const span = Math.hypot(end[0] - a[0], end[1] - a[1]), posts = Math.ceil(span / 1.4);
    for (let i = 0; i <= posts; i++) {
      const x = a[0] + (end[0] - a[0]) * i / posts, z = a[1] + (end[1] - a[1]) * i / posts;
      box(x, 0.5, z, 0.065, 1, 0.065, steel);
    }
  }
  if (layout.walkBoundary && !layout.terraces?.length) {
    const boundary = layout.walkBoundary;
    for (const [index, point] of boundary.entries()) {
      const end = boundary[(index + 1) % boundary.length];
      // The authored tunnel walls already mark these narrow sections.
      if (point.x === end.x && point.z >= t.frontZ && end.z >= t.frontZ) continue;
      const a = [point.x, point.z], b = [end.x, end.z];
      if (point.z === end.z && point.z < limits.maxZ && point.z > t.frontZ) {
        for (const p of [a, b]) {
          if (Math.abs(p[0] - t.x) < t.width / 2) p[0] = t.x + Math.sign(p[0] - t.x) * t.width / 2;
        }
      }
      rail(a, b);
    }
  } else if (!layout.terraces?.length) {
    rail([limits.minX, -7], [limits.minX, 6.8]);
    rail([limits.maxX, -7], [limits.maxX, 6.8]);
    rail([limits.minX + 1, limits.minZ], [limits.maxX - 1, limits.minZ]);
    for (const side of [-1, 1]) rail([side < 0 ? limits.minX : limits.maxX, 6.8], [t.x + side * t.width / 2, 8.1]);
  }

  if (theme.modern && !theme.variant) {
    const gold = '#d5b466', symbolY = farRoofY + 1.8, symbolZ = far - 7;
    add(new SphereGeometry(0.8, 12, 8), gold, cx, symbolY, symbolZ);
    const bird = new Shape();
    bird.moveTo(-0.1, 0.5); bird.lineTo(-0.4, 1.45); bird.lineTo(-1.3, 2.3);
    bird.lineTo(-2.0, 3.6); bird.lineTo(-0.9, 3.05); bird.lineTo(-1.35, 4.15);
    bird.lineTo(-0.25, 3.25); bird.lineTo(0.35, 3.2); bird.lineTo(0.7, 4.25);
    bird.lineTo(0.65, 4.85); bird.lineTo(0.95, 5.15); bird.lineTo(1.35, 4.9);
    bird.lineTo(1.9, 4.7); bird.lineTo(1.3, 4.45); bird.lineTo(1.15, 3.2);
    bird.lineTo(0.85, 2.0); bird.lineTo(0.25, 1.25); bird.lineTo(0.30, 0.5); bird.closePath();
    add(new ShapeGeometry(bird), gold, cx, symbolY, symbolZ);
  }

  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  geometry.computeBoundingSphere();
  return { geometry, far, farRoofY, cx, cz };
}
