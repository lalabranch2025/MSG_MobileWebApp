import { useEffect, useMemo } from 'react';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Quaternion, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { DistrictSolid } from '../../../../shared/cityDistrict';
import type { StadiumLayout } from '../../../../shared/stadiums';

/** Each stadium dresses the same entrance blocks in its own materials. */
export interface EntranceFacade {
  body: string; pier: string; plinth: string; coping: string; course: string;
  /** Cornice band and the square-side door frames. */
  accent: string;
  frame: string; mullion: string;
  /** Lit glass: doors facing the square, doors facing the pitch, and the upper floors. */
  doorGlass: string; innerGlass: string; windowGlass: string; highGlass: string;
  roof: string; plant: string; rooflight: string;
}

// The deck paving colour, used under the entrance to fill the deck's cut corners.
const PAVING = '#b7b2a5';

// Two static batches: lit glass is unlit, so the windows read at night without real lights.
function batch() {
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4(), rotation = new Quaternion(), position = new Vector3(), unit = new Vector3(1, 1, 1);
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string) {
    const source = new BoxGeometry(width, height, depth), geometry = source.toNonIndexed();
    source.dispose(); geometry.deleteAttribute('uv');
    const rgb = new Color(color), colors = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = rgb.r; colors[i + 1] = rgb.g; colors[i + 2] = rgb.b; }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.applyMatrix4(matrix.compose(position.set(x, y, z), rotation, unit));
    parts.push(geometry);
  }
  function finish() {
    const result = parts.length ? mergeGeometries(parts)! : new BufferGeometry();
    parts.forEach(part => part.dispose());
    result.computeBoundingSphere();
    return result;
  }
  return { box, finish };
}
type Batch = ReturnType<typeof batch>;

interface Block { minX: number; maxX: number; minZ: number; maxZ: number; height: number }
const toBlock = ({ x, z, width, depth, height }: Omit<DistrictSolid, 'id'>): Block =>
  ({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2, height });

/**
 * Stadium blocks that wrap the near stands and flank the tunnel. Each exposed wall
 * is dressed only above whatever hides it (another block, a tunnel wall or a stand's
 * lower tier), so no window is buried or doubled.
 */
export function buildStadiumEntrance(layout: StadiumLayout, style: EntranceFacade) {
  const solid = batch(), light = batch();
  const blocks = (layout.entranceBuildings ?? []).map(toBlock);
  const t = layout.tunnel, length = t.backZ - t.frontZ;
  const occluders = [...blocks,
    // The tunnel is hollow: only its two walls hide the podium sides.
    ...[-1, 1].map(side => toBlock({ x: t.x + side * (t.width - t.wall) / 2, z: t.frontZ + length / 2,
      width: t.wall, depth: length, height: t.ceiling })),
    ...(layout.terraces ?? []).filter(terrace => terrace.yaw === 0).map(terrace => toBlock({
      x: terrace.x, z: terrace.z + terrace.rows * terrace.rowDepth / 2, width: terrace.width,
      depth: terrace.rows * terrace.rowDepth, height: 0.08 + (terrace.rows - 1) * terrace.rise,
    }))];
  if (blocks.length) {
    const minX = Math.min(...blocks.map(b => b.minX)), maxX = Math.max(...blocks.map(b => b.maxX));
    const minZ = Math.min(...blocks.map(b => b.minZ)), maxZ = Math.max(...blocks.map(b => b.maxZ));
    solid.box((minX + maxX) / 2, -0.05, (minZ + maxZ) / 2, maxX - minX, 0.1, maxZ - minZ, PAVING);
  }

  type Axis = 'x' | 'z';
  type Face = { axis: Axis; at: number; normal: number; from: number; to: number; height: number };
  const faces: Face[] = blocks.flatMap(b => [
    { axis: 'z' as const, at: b.maxZ, normal: 1, from: b.minX, to: b.maxX, height: b.height },
    { axis: 'z' as const, at: b.minZ, normal: -1, from: b.minX, to: b.maxX, height: b.height },
    { axis: 'x' as const, at: b.maxX, normal: 1, from: b.minZ, to: b.maxZ, height: b.height },
    { axis: 'x' as const, at: b.minX, normal: -1, from: b.minZ, to: b.maxZ, height: b.height },
  ]);
  const span = (b: Block, axis: Axis) => axis === 'z' ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
  const plane = (b: Block, axis: Axis, normal: number) =>
    axis === 'z' ? (normal > 0 ? b.minZ : b.maxZ) : (normal > 0 ? b.minX : b.maxX);
  // Split each wall where a neighbour starts or stops, then merge equal runs along one plane.
  const runs: (Face & { cover: number })[] = [];
  for (const face of faces) {
    const touching = occluders.filter(o => Math.abs(plane(o, face.axis, face.normal) - face.at) < 0.01);
    const cuts = [face.from, face.to, ...touching.flatMap(o => span(o, face.axis))]
      .filter(v => v >= face.from && v <= face.to).sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      if (cuts[i + 1] - cuts[i] < 0.05) continue;
      const middle = (cuts[i] + cuts[i + 1]) / 2;
      const cover = Math.max(0, ...touching.filter(o => {
        const [a, b] = span(o, face.axis);
        return middle > a && middle < b;
      }).map(o => o.height));
      if (cover >= face.height - 0.05) continue;
      const previous = runs.find(run => run.axis === face.axis && run.normal === face.normal
        && Math.abs(run.at - face.at) < 0.01 && run.height === face.height && run.cover === cover
        && Math.abs(run.to - cuts[i]) < 0.01);
      if (previous) previous.to = cuts[i + 1];
      else runs.push({ ...face, from: cuts[i], to: cuts[i + 1], cover });
    }
  }
  for (const run of runs) {
    const { axis, at, normal, from, to, height: h, cover } = run;
    const tall = h > 6, square = axis === 'z' && normal > 0;
    // Boxes sit 1 cm into the wall; only z-facing trims return round the corners.
    const put = (target: Batch, along: number, y: number, width: number, height: number, out: number, color: string) => {
      const offset = at + normal * (out / 2 - 0.01);
      if (axis === 'z') target.box(along, y, offset, width, height, out, color);
      else target.box(offset, y, along, out, height, width, color);
    };
    const band = (y: number, height: number, out: number, color: string) => {
      if (y - height / 2 < cover) return;
      const ext = axis === 'z' ? out : 0;
      put(solid, (from + to) / 2, y, to - from + ext * 2, height, out, color);
    };
    band(h + 0.04, 0.2, 0.14, style.coping);
    band(tall ? h - 0.7 : h - 0.45, tall ? 0.5 : 0.35, 0.1, style.accent);
    if (tall) band(4.35, 0.22, 0.08, style.course);
    if (cover === 0) band(0.28, 0.56, 0.06, style.plinth);
    const length = to - from, bays = Math.max(1, Math.round(length / 4.4)), bay = length / bays;
    const pierTop = tall ? h - 0.95 : h - 0.62, pierBottom = Math.max(cover, 0.56);
    for (let i = 0; i < bays; i++) {
      const middle = from + (i + 0.5) * bay;
      if (cover === 0 && bay > 2.4) {
        // Turnstile doors face the square in the club colour; the other sides have dark frames.
        const width = Math.min(2.3, bay - 1.1), height = Math.min(tall ? 2.9 : 2.3, h - 1.4), y = 0.56 + height / 2;
        put(solid, middle, y, width, height, 0.07, square ? style.accent : style.frame);
        put(light, middle, y + 0.05, width - 0.26, height - 0.24, 0.1, square ? style.doorGlass : style.innerGlass);
        put(solid, middle, y, 0.07, height - 0.2, 0.13, style.frame);
      }
      // One window row per 3.6 m floor above the ground storey, each clear of the cornice.
      for (let y = 6.35; tall && bay > 2.6 && y + 1.15 < h - 1; y += 3.6) {
        if (y - 1.27 < cover) continue;
        const width = Math.min(1.8, bay - 1.3);
        put(solid, middle, y, width, 2.3, 0.06, style.frame);
        put(light, middle, y, width - 0.22, 2.08, 0.09, y > 9 ? style.highGlass : style.windowGlass);
        put(solid, middle, y, width - 0.1, 0.07, 0.12, style.mullion);
        put(solid, middle, y, 0.07, 2.2, 0.12, style.mullion);
        put(solid, middle, y - 1.27, width + 0.3, 0.14, 0.18, style.course);
      }
      if (i > 0 && pierTop - pierBottom > 0.5) {
        put(solid, from + i * bay, (pierTop + pierBottom) / 2, 0.42, pierTop - pierBottom, 0.1, style.pier);
      }
    }
  }
  for (const b of blocks) {
    const x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
    const width = b.maxX - b.minX, depth = b.maxZ - b.minZ;
    solid.box(x, b.height / 2, z, width, b.height, depth, style.body);
    solid.box(x, b.height + 0.01, z, width - 0.3, 0.03, depth - 0.3, style.roof);
    // Rooftop plant and roof lights read as a working building from the overview camera.
    const long = Math.max(width, depth), units = Math.floor(long / 11);
    for (let i = 0; i < units; i++) {
      const along = -long / 2 + (i + 0.5) * long / units;
      const ux = width >= depth ? x + along : x, uz = width >= depth ? z : z + along;
      if (b.height > 6) {
        solid.box(ux, b.height + 0.55, uz, 1.8, 1.1, 1.2, style.plant);
        solid.box(ux, b.height + 1.12, uz, 1.6, 0.05, 1.0, style.roof);
      } else {
        solid.box(ux, b.height + 0.2, uz, 2.4, 0.4, 3.2, style.plant);
        light.box(ux, b.height + 0.41, uz, 2.1, 0.03, 2.9, style.rooflight);
      }
    }
  }
  return { walls: solid.finish(), glass: light.finish() };
}

export default function StadiumEntrance({ layout, facade }: { layout: StadiumLayout; facade: EntranceFacade }) {
  const geometry = useMemo(() => buildStadiumEntrance(layout, facade), [layout, facade]);
  useEffect(() => () => { geometry.walls.dispose(); geometry.glass.dispose(); }, [geometry]);
  return <group name="stadium-entrance-buildings">
    <mesh name="stadium-entrance-walls" geometry={geometry.walls} onClick={event => event.stopPropagation()}>
      <meshStandardMaterial vertexColors roughness={0.9} flatShading side={DoubleSide}/>
    </mesh>
    <mesh name="stadium-entrance-glass" geometry={geometry.glass}>
      <meshBasicMaterial vertexColors toneMapped={false}/>
    </mesh>
  </group>;
}
