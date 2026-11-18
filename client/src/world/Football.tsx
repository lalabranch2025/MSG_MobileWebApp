import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, Mesh, Vector3 } from 'three';
import { BALL_RADIUS } from '../../../shared/football';
import { PITCH_SURFACE_Y } from '../../../shared/goals';
import type { BallSnapshot } from '../../../shared/protocol';

// Twelve black pentagons and twenty white hexagons, without a downloaded model.
function footballGeometry() {
  const ico = new IcosahedronGeometry(1, 0), attribute = ico.getAttribute('position');
  const vertices: Vector3[] = [], faces: number[][] = [], neighbours = new Map<number, Set<number>>();
  const indexFor = (v: Vector3) => {
    const found = vertices.findIndex(p => p.distanceToSquared(v) < 1e-8);
    if (found >= 0) return found; vertices.push(v); return vertices.length - 1;
  };
  for (let i = 0; i < attribute.count; i += 3) {
    const face = [0, 1, 2].map(n => indexFor(new Vector3().fromBufferAttribute(attribute, i + n)));
    faces.push(face);
    for (const a of face) for (const b of face) if (a !== b) {
      if (!neighbours.has(a)) neighbours.set(a, new Set()); neighbours.get(a)!.add(b);
    }
  }
  ico.dispose();
  const points: number[] = [], colors: number[] = [];
  function panel(corners: Vector3[], color: string) {
    const center = corners.reduce((sum, v) => sum.add(v), new Vector3()).normalize().multiplyScalar(BALL_RADIUS);
    const rgb = new Color(color);
    if (corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0])).dot(center) < 0) corners.reverse();
    for (let i = 0; i < corners.length; i++) {
      for (const v of [center, corners[i], corners[(i + 1) % corners.length]]) { points.push(...v.toArray()); colors.push(rgb.r, rgb.g, rgb.b); }
    }
  }
  const cut = (a: number, b: number) => vertices[a].clone().multiplyScalar(2).add(vertices[b]).normalize().multiplyScalar(BALL_RADIUS);
  for (const [a, b, c] of faces) panel([cut(a, b), cut(b, a), cut(b, c), cut(c, b), cut(c, a), cut(a, c)], '#f7f6e9');
  for (const [a, around] of neighbours) {
    const normal = vertices[a], u = cut(a, [...around][0]).normalize().sub(normal).normalize(), v = normal.clone().cross(u).normalize();
    const corners = [...around].map(b => cut(a, b));
    corners.sort((p, q) => Math.atan2(p.dot(v), p.dot(u)) - Math.atan2(q.dot(v), q.dot(u)));
    panel(corners, '#15212c');
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

export default function Football({ ball, serverNow }: { ball: RefObject<BallSnapshot | null>; serverNow: () => number }) {
  const root = useRef<Group>(null!), mesh = useRef<Mesh>(null!);
  const geometry = useMemo(footballGeometry, []), history = useRef<BallSnapshot[]>([]);
  const rollAxis = useMemo(() => new Vector3(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(({ gl }) => {
    const snapshot = ball.current;
    root.current.visible = Boolean(snapshot);
    if (!snapshot) { history.current = []; delete gl.domElement.dataset.ballPhase; return; }
    const records = history.current, previous = records.at(-1);
    let snap = false;
    if (!previous || previous.roomId !== snapshot.roomId || previous.resetId !== snapshot.resetId || snapshot.serverTime - previous.serverTime > 400) {
      records.length = 0; records.push(snapshot); snap = true; mesh.current.rotation.set(0, 0, 0);
    } else if (previous.sequence !== snapshot.sequence) { records.push(snapshot); if (records.length > 8) records.shift(); }
    const target = serverNow() - 80;
    let x = snapshot.x, z = snapshot.z;
    if (!snap && snapshot.phase === 'playing') {
      const next = records.findIndex(item => item.serverTime >= target);
      if (next > 0) {
        const a = records[next - 1], b = records[next], t = (target - a.serverTime) / Math.max(1, b.serverTime - a.serverTime);
        x = a.x + (b.x - a.x) * t; z = a.z + (b.z - a.z) * t;
      } else if (next === 0) { x = records[0].x; z = records[0].z; }
      else {
        const dt = Math.min(0.08, Math.max(0, (target - snapshot.serverTime) / 1000));
        x += snapshot.vx * dt; z += snapshot.vz * dt;
      }
    }
    const dx = x - root.current.position.x, dz = z - root.current.position.z, distance = Math.hypot(dx, dz);
    if (!snap && distance > 1e-5 && distance < 2) mesh.current.rotateOnWorldAxis(rollAxis.set(dz, 0, -dx).normalize(), distance / BALL_RADIUS);
    root.current.position.set(x, PITCH_SURFACE_Y, z);
    const data = gl.domElement.dataset;
    data.ballX = x.toFixed(4); data.ballZ = z.toFixed(4); data.ballPhase = snapshot.phase;
    data.ballReset = String(snapshot.resetId); data.ballSequence = String(snapshot.sequence);
  });
  return <group ref={root} name="shared-football" visible={false}>
    <mesh rotation-x={-Math.PI / 2} position-y={0.014} raycast={() => {}}>
      <circleGeometry args={[BALL_RADIUS * 1.15, 24]}/><meshBasicMaterial color="#172923" transparent opacity={0.25} depthWrite={false}/>
    </mesh>
    <mesh ref={mesh} geometry={geometry} position-y={BALL_RADIUS} raycast={() => {}}>
      <meshStandardMaterial vertexColors roughness={0.72}/>
    </mesh>
  </group>;
}
