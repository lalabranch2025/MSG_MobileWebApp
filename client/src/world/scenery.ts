import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BENCHES, BOARD, KIOSK, STAND, TREES } from '../../../shared/northEnd';

const halfTurn = Math.PI / 2;
const white = '#fff9df';
const dark = '#303f50';
const coral = '#f07548';
const blue = '#648ba8';

// Bake the buildings, trees and field into one colored mesh. Only avatars move.
export function buildScenery() {
  const parts: THREE.BufferGeometry[] = [];
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const position = new THREE.Vector3();
  const unit = new THREE.Vector3(1, 1, 1);
  function add(geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    const result = geometry.index ? geometry.toNonIndexed() : geometry;
    if (result !== geometry) geometry.dispose();
    result.deleteAttribute('uv');
    const rgb = new THREE.Color(color);
    const colors = new Float32Array(result.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = rgb.r;
      colors[i + 1] = rgb.g;
      colors[i + 2] = rgb.b;
    }
    result.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    matrix.compose(position.set(x, y, z), quaternion.setFromEuler(euler.set(rx, ry, rz)), unit);
    result.applyMatrix4(matrix);
    parts.push(result);
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, rx = 0, ry = 0, rz = 0) {
    add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  function pole(x: number, y: number, z: number, top: number, bottom: number, h: number, color: string, sides = 8) {
    add(new THREE.CylinderGeometry(top, bottom, h, sides), color, x, y, z);
  }
  function beam(a: number[], b: number[], width: number, color: string) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const delta = end.clone().sub(start);
    const mid = start.add(end).multiplyScalar(0.5);
    const geometry = new THREE.CylinderGeometry(width, width, delta.length(), 6);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
    add(geometry, color, mid.x, mid.y, mid.z);
  }
  function disc(x: number, y: number, z: number, width: number, depth: number, color: string) {
    const g = new THREE.CylinderGeometry(1, 1, 0.015, 22);
    g.scale(width, 1, depth);
    add(g, color, x, y, z);
  }
  function platform(w: number, d: number, y: number, height: number, cut: number, color: string) {
    const a = w / 2, b = d / 2;
    const outline = new THREE.Shape();
    outline.moveTo(-a + cut, -b);
    outline.lineTo(a - cut, -b);
    outline.lineTo(a, -b + cut);
    outline.lineTo(a, b - cut);
    outline.lineTo(a - cut, b);
    outline.lineTo(-a + cut, b);
    outline.lineTo(-a, b - cut);
    outline.lineTo(-a, -b + cut);
    outline.closePath();
    const g = new THREE.ExtrudeGeometry(outline, { depth: height, bevelEnabled: false, curveSegments: 1 });
    add(g, color, 0, y, 0, -halfTurn);
  }
  platform(23.66, 17.66, -0.93, 0.19, 2.05, '#a28c73');
  platform(24, 18, -0.74, 0.55, 2.08, '#caa27d');
  platform(24, 18, -0.19, 0.18, 2.08, '#e4cf9e');
  platform(23.92, 17.92, -0.01, 0.075, 2.08, '#91bd78');

  // A sandstone concourse joins the two stands, the field and the kiosk.
  box(-0.15, 0.075, 4.4, 19.8, 0.04, 1.36, '#e5d1aa');
  box(3.45, 0.076, -0.38, 4.65, 0.044, 9.75, '#e7d5b4');
  box(3.47, 0.082, -4.55, 10.35, 0.045, 1.28, '#e7d5b4');
  box(-5.65, 0.086, -3.55, 9.42, 0.04, 0.84, '#dbc9a7');
  for (let x = -9.8; x < 9.6; x += 1.7) {
    if (x < 1.12 || x > 5.8) box(x, 0.099, 4.4, 0.025, 0.01, 1.36, '#cbb895');
  }
  for (let z = -3.7; z <= 3.5; z += 1.63) box(3.45, 0.103, z, 4.65, 0.01, 0.019, '#d2c4a6');
  box(0.04, 0.08, -1.1, 0.75, 0.04, 5.6, '#bcce96');
  for (const z of [-2.95, -1.55, -0.15, 1.25]) box(0.04, 0.107, z, 0.49, 0.05, 0.63, '#eee2c3', 0, 0.05);

  const fx = -6.27, fz = -0.85, fw = 7.0, fd = 4.5;
  box(fx, 0.09, fz, fw + 0.8, 0.06, fd + 0.76, '#6aa16b');
  for (let i = 0; i < 8; i++) box(fx - fw / 2 + (i + 0.5) * fw / 8, 0.13, fz, fw / 8, 0.025, fd, i % 2 ? '#72af73' : '#88bd7c');
  const lineY = 0.153;
  const stripe = (x: number, z: number, w: number, d: number) => box(x, lineY, z, w, 0.015, d, '#fffce8');
  for (const sign of [-1, 1]) {
    stripe(fx, fz + sign * fd / 2, fw + 0.06, 0.06);
    stripe(fx + sign * fw / 2, fz, 0.06, fd);
    stripe(fx + sign * (fw / 2 - 1.02), fz, 0.055, 2.14);
    for (const side of [-1, 1]) stripe(fx + sign * (fw / 2 - 0.51), fz + side * 1.07, 1.04, 0.054);
    const gx = fx + sign * fw / 2;
    for (const side of [-1, 1]) {
      box(gx, 0.62, fz + side * 0.73, 0.095, 0.94, 0.085, white);
      beam([gx, 1.05, fz + side * 0.73], [gx + sign * 0.46, 0.16, fz + side * 0.73], 0.034, white);
    }
    box(gx, 1.07, fz, 0.11, 0.092, 1.55, white);
    box(gx + sign * 0.46, 0.19, fz, 0.07, 0.05, 1.48, white);
    for (let strand = -0.54; strand <= 0.55; strand += 0.18) {
      beam([gx, 1.02, fz + strand], [gx + sign * 0.46, 0.19, fz + strand], 0.013, white);
    }
    for (let h = 1; h < 4; h++) box(gx + sign * h * 0.115, 1.04 - h * 0.213, fz, 0.035, 0.024, 1.46, white);
  }
  stripe(fx, fz, 0.055, fd);
  add(new THREE.RingGeometry(0.73, 0.795, 40), white, fx, 0.166, fz, -halfTurn);
  disc(fx, 0.163, fz, 0.095, 0.095, white);
  const ballX = fx + 1.13, ballZ = fz + 0.71;
  add(new THREE.IcosahedronGeometry(0.185, 1), '#faf8e9', ballX, 0.325, ballZ);
  for (const [ax, ay, az] of [[0.14, 0.075, 0.055], [0, 0.155, -0.065], [-0.055, 0.03, 0.15]]) {
    add(new THREE.IcosahedronGeometry(0.061, 0), dark, ballX + ax, 0.325 + ay, ballZ + az);
  }

  // Individual bucket seats and aisle markings make the venue recognizable at overview scale.
  const s = STAND;
  box(s.x, 0.2, s.z, s.width + 0.22, 0.28, s.depth + 0.2, '#a7a9a1');
  for (let row = 0; row < 3; row++) {
    const y = 0.25 + row * 0.39;
    const z = s.z + 1.04 - row * 0.98;
    box(s.x, 0.14 + y / 2, z, s.width, y, 1.01, '#d6d5be');
    box(s.x, 0.16 + y, z + 0.43, s.width, 0.10, 0.12, '#9babb0');
    for (let j = 0; j < 10; j++) {
      const x = s.x + (j - 4.5) * 0.64 + (j < 5 ? -0.12 : 0.12);
      box(x, 0.34 + y, z, 0.55, 0.14, 0.54, coral);
      box(x, 0.53 + y, z - 0.225, 0.55, 0.39, 0.115, (j + row) % 4 === 0 ? '#ffbb74' : '#fa8c5d', -0.09);
    }
  }
  for (const side of [-1, 1]) {
    const x = s.x + side * (s.width / 2 - 0.02);
    for (const [z, y] of [[s.z + 1.22, 0.62], [s.z - 1.2, 1.53]]) pole(x, y, z, 0.045, 0.045, 0.98, blue);
    beam([x, 1.1, s.z + 1.22], [x, 2.02, s.z - 1.2], 0.053, '#eef0d8');
  }
  box(s.x, 1.94, s.z - 1.29, s.width + 0.08, 0.085, 0.11, white);
  for (let x = -3; x <= 3; x += 1.5) pole(s.x + x, 1.53, s.z - 1.29, 0.044, 0.044, 0.84, blue);

  const b = BOARD;
  for (const side of [-1, 1]) {
    const x = b.x + side * 2.13;
    box(x, 0.17, b.z, 0.78, 0.21, 0.81, '#c3c5a7');
    box(x, 1.65, b.z, 0.27, 3, 0.32, '#59717e');
  }
  box(b.x, b.centerY, b.z, b.width + 0.21, b.height + 0.21, 0.52, '#15263d');
  box(b.x, b.centerY + b.height / 2 + 0.12, b.z, b.width + 0.31, 0.12, 0.63, '#55647d');
  box(b.x, b.centerY - b.height / 2 - 0.12, b.z, b.width + 0.18, 0.07, 0.58, '#366aa5');
  for (const [i, x] of [6.5, 7.87].entries()) {
    box(x, 0.16, -6.9, 0.34, 0.19, 0.36, '#d5ceac');
    pole(x, 2.12, -6.9, 0.045, 0.067, 4.03, white);
    pole(x, 4.15, -6.9, 0.09, 0.10, 0.13, '#ffcc72');
    box(x + 0.43, 3.71, -6.9, 0.89, 0.55, 0.055, i ? '#6a9fba' : coral, 0.03, -0.13);
    box(x + 0.99, 3.66, -6.85, 0.40, 0.5, 0.05, i ? '#5b8fab' : '#df7952', -0.09, 0.13);
  }

  const k = KIOSK;
  box(k.x, 0.17, k.z, k.width + 0.28, 0.21, k.depth + 0.31, '#d2b59b');
  box(k.x, 1.14, k.z, k.width, 1.82, k.depth, '#e0b786');
  box(k.x, 1.25, k.z + 1.09, 2.55, 1.01, 0.045, '#4d645e');
  box(k.x, 0.83, k.z + 1.13, 2.76, 0.13, 0.38, '#fff0cd');
  box(k.x, 1.32, k.z + 1.13, 0.074, 0.89, 0.065, white);
  box(k.x + 1.59, 1.12, k.z - 0.22, 0.055, 1.51, 0.79, '#a98868');
  box(k.x, 2.1, k.z, 3.43, 0.15, 2.44, '#ebd4ad');
  for (let n = 0; n < 9; n++) {
    const x = k.x - 1.64 + n * 0.41, color = n % 2 ? '#ffedcb' : '#e9865f';
    box(x, 1.94, k.z + 1.25, 0.413, 0.105, 0.97, color, 0.22);
    box(x, 1.77, k.z + 1.71, 0.413, 0.21, 0.075, color);
  }
  box(k.x, 2.44, k.z + 0.12, 2.58, 0.66, 0.15, '#425966');
  for (const [x, z] of BENCHES) {
    for (const foot of [-0.62, 0.62]) {
      box(x + foot, 0.31, z, 0.15, 0.47, 0.54, '#648283');
      box(x + foot, 0.62, z - 0.22, 0.10, 0.70, 0.11, '#648283');
    }
    for (let slat = 0; slat < 3; slat++) box(x, 0.52, z - 0.17 + slat * 0.165, 1.85, 0.11, 0.14, '#de985e');
    box(x, 0.85, z - 0.24, 1.85, 0.29, 0.10, '#edb073', -0.08);
  }
  function floodlight(x: number, z: number) {
    box(x, 0.19, z, 0.47, 0.24, 0.48, '#bcc2ab');
    pole(x, 2.21, z, 0.074, 0.13, 4.15, '#809199');
    box(x, 4.31, z, 1.18, 0.53, 0.24, '#536974', -0.15);
    for (const offset of [-0.39, 0, 0.39]) box(x + offset, 4.31, z + 0.14, 0.29, 0.31, 0.06, '#fff0bf', -0.15);
  }
  floodlight(-10.48, -3.3);
  floodlight(9.86, 0.05);
  TREES.forEach(([x, z, scale], i) => {
    disc(x + 0.18 * scale, 0.077, z + 0.08, 0.88 * scale, 0.68 * scale, '#81aa70');
    pole(x, 0.85 * scale, z, 0.17 * scale, 0.25 * scale, 1.65 * scale, '#947650', 6);
    const clusters = [[0, 2.26, 0, 1.05], [-0.41, 1.97, 0.13, 0.71], [0.41, 2.06, -0.12, 0.74]];
    clusters.forEach(([cx, cy, cz, size], j) => {
      const g = new THREE.IcosahedronGeometry(size * scale, 0);
      g.scale(1.05, 1.23, 1.0);
      add(g, ['#669b61', '#82b46b', '#74a760', '#87b474'][(i + j) % 4], x + cx * scale, cy * scale, z + cz * scale, 0.12, i * 1.35 + j);
    });
  });
  for (const [x, z] of [[-7.8, 7.3], [-9.3,-7.48], [10,-5.4], [7.75,7.35], [6.55,-7.76]]) {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.IcosahedronGeometry(0.32 + (i % 2) * 0.07, 0);
      g.scale(1.18, 0.76, 0.93);
      add(g, i === 1 ? '#87ac69' : '#76a465', x + i * 0.38, 0.28, z + Math.sin(i) * 0.12, 0, i);
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  return merged;
}
