import { useEffect, useMemo } from 'react';
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DUGOUT, type StadiumDugout } from '../../../../shared/stadiums';

/**
 * The two team benches beside halfway, as at the real grounds: a dark shell with two rows of
 * padded seats (home in club colour, away grey) under a clear curved-look canopy. All solid
 * parts share one vertex-coloured mesh and both canopies one translucent mesh. Walkers and
 * the camera already treat each footprint as an obstacle (`layout.obstacles`).
 */
export default function Dugouts({ dugouts, homeColor }: { dugouts: readonly StadiumDugout[]; homeColor: string }) {
  const { solid, canopy } = useMemo(() => {
    const solids: BufferGeometry[] = [], panes: BufferGeometry[] = [];
    function part(target: BufferGeometry[], color: string, x: number, y: number, z: number, w: number, h: number, d: number, tilt = 0, side = 1) {
      const source = new BoxGeometry(w, h, d);
      const geometry = source.toNonIndexed(); source.dispose();
      geometry.deleteAttribute('uv');
      if (tilt) geometry.rotateZ(tilt * side);
      geometry.translate(x, y, z);
      const rgb = new Color(color), colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) { colors[i] = rgb.r; colors[i + 1] = rgb.g; colors[i + 2] = rgb.b; }
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      target.push(geometry);
    }
    for (const dugout of dugouts) {
      // Local axes: `across` runs from the pitch (front) to the stand (back); `along` follows the touchline.
      const s = dugout.side, front = dugout.x - s * dugout.width / 2, back = dugout.x + s * dugout.width / 2;
      const length = dugout.depth, h = DUGOUT.height;
      const at = (across: number) => front + s * across;
      const seat = dugout.id === 'home' ? homeColor : '#5d6670';
      part(solids, '#2a3038', dugout.x, 0.05, dugout.z, dugout.width, 0.1, length);
      part(solids, '#1d232b', back - s * 0.06, h / 2, dugout.z, 0.12, h, length);
      // Clear end panels, like the canopy, so the sloping roof needs no matching cut.
      for (const end of [-1, 1]) part(panes, '#d7e9f2', dugout.x, h / 2 + 0.05, dugout.z + end * (length / 2 - 0.05), dugout.width, h - 0.1, 0.05);
      // Two rows of seats, the back row raised on a step.
      const count = Math.floor((length - 0.4) / 0.56);
      for (const [row, across, base] of [[0, 0.42, 0], [1, 1.0, 0.25]] as const) {
        if (row) part(solids, '#2a3038', at(across + 0.05), base / 2 + 0.05, dugout.z, 0.5, base, length - 0.2);
        for (let index = 0; index < count; index++) {
          const z = dugout.z + (index - (count - 1) / 2) * 0.56;
          part(solids, seat, at(across), base + 0.42, z, 0.46, 0.12, 0.48);
          part(solids, seat, at(across + 0.2), base + 0.72, z, 0.08, 0.5, 0.48);
        }
      }
      // A clear canopy sloping down toward the pitch, with a white leading edge.
      const slope = Math.atan2(h - 1.25, dugout.width);
      part(panes, '#d7e9f2', dugout.x, (h + 1.25) / 2, dugout.z, dugout.width + 0.1, 0.03, length, slope, s);
      part(solids, '#e9eeee', front, 1.24, dugout.z, 0.06, 0.06, length);
    }
    const merge = (parts: BufferGeometry[]) => {
      const merged = parts.length ? mergeGeometries(parts)! : new BufferGeometry();
      parts.forEach(geometry => geometry.dispose());
      merged.computeBoundingSphere();
      return merged;
    };
    return { solid: merge(solids), canopy: merge(panes) };
  }, [dugouts, homeColor]);
  useEffect(() => () => { solid.dispose(); canopy.dispose(); }, [solid, canopy]);
  return <group name="dugouts">
    <mesh geometry={solid}><meshStandardMaterial vertexColors roughness={0.8}/></mesh>
    <mesh geometry={canopy} renderOrder={2}>
      <meshStandardMaterial vertexColors transparent opacity={0.35} depthWrite={false} side={DoubleSide} roughness={0.15}/>
    </mesh>
  </group>;
}
