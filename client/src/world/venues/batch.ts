import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Collects vertex-coloured static parts into one geometry, so a venue costs a few draw calls. */
export function geometryBatch() {
  const parts: BufferGeometry[] = [];
  const matrix = new Matrix4(), rotation = new Quaternion(), euler = new Euler();
  const position = new Vector3(), unit = new Vector3(1, 1, 1);
  function add(source: BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const geometry = source.index ? source.toNonIndexed() : source;
    if (source !== geometry) source.dispose();
    geometry.deleteAttribute('uv');
    const rgb = new Color(color), values = new Float32Array(geometry.getAttribute('position').count * 3);
    for (let i = 0; i < values.length; i += 3) { values[i] = rgb.r; values[i + 1] = rgb.g; values[i + 2] = rgb.b; }
    geometry.setAttribute('color', new BufferAttribute(values, 3));
    matrix.compose(position.set(x, y, z), rotation.setFromEuler(euler.set(rx, ry, rz)), unit);
    geometry.applyMatrix4(matrix); parts.push(geometry);
  }
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string, ry = 0) {
    add(new BoxGeometry(width, height, depth), color, x, y, z, 0, ry);
  }
  function cylinder(x: number, y: number, z: number, radius: number, height: number, color: string, rx = 0, rz = 0) {
    add(new CylinderGeometry(radius, radius, height, 12), color, x, y, z, rx, 0, rz);
  }
  function finish() {
    const geometry = parts.length ? mergeGeometries(parts)! : new BufferGeometry();
    parts.forEach(part => part.dispose()); geometry.computeBoundingSphere();
    return geometry;
  }
  return { add, box, cylinder, finish };
}
