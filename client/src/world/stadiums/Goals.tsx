import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group,
  Mesh, MeshBasicMaterial, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PITCH_SURFACE_Y, type StadiumGoal } from '../../../../shared/goals';
import type { BallSnapshot } from '../../../../shared/protocol';

function frameGeometry(goal: StadiumGoal) {
  const parts: BufferGeometry[] = [], half = goal.width / 2 + goal.postRadius, height = goal.height + goal.postRadius;
  function tube(a: number[], b: number[], radius: number) {
    const from = new Vector3(...a), to = new Vector3(...b), delta = to.clone().sub(from);
    const geometry = new CylinderGeometry(radius, radius, delta.length(), 16);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
    geometry.translate(...from.add(to).multiplyScalar(0.5).toArray());
    parts.push(geometry);
  }
  for (const side of [-1, 1]) {
    tube([side * half, 0, 0], [side * half, height, 0], goal.postRadius);
    tube([side * half, height, 0], [side * half, height - 0.12, goal.depth], 0.028);
    tube([side * half, 0, goal.depth], [side * half, height - 0.12, goal.depth], 0.028);
    tube([side * half, 0.025, 0], [side * half, 0.025, goal.depth], 0.025);
    parts.push(new BoxGeometry(0.19, 0.055, 0.23).translate(side * half, 0.025, goal.depth));
  }
  tube([-half, height, 0], [half, height, 0], goal.postRadius);
  tube([-half, height - 0.12, goal.depth], [half, height - 0.12, goal.depth], 0.028);
  tube([-half, 0.025, goal.depth], [half, 0.025, goal.depth], 0.025);
  const geometry = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  return geometry;
}

function netGeometry(goal: StadiumGoal) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const half = goal.width / 2 + goal.postRadius, top = goal.height + goal.postRadius;
  function sheet(width: number, height: number, point: (u: number, v: number) => number[]) {
    const start = positions.length / 3, columns = Math.ceil(width / 0.3), rows = Math.ceil(height / 0.3);
    for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
      const u = column / columns, v = row / rows;
      positions.push(...point(u, v)); uv.push(u * width / 0.12, v * height / 0.12);
      if (row < rows && column < columns) {
        const a = start + row * (columns + 1) + column, b = a + columns + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  sheet(half * 2, top - 0.12, (u, v) => [(u - 0.5) * half * 2, v * (top - 0.12), goal.depth + 0.015 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)]);
  for (const side of [-1, 1]) sheet(goal.depth, top, (u, v) => [side * half, v * (top - u * 0.12), u * goal.depth]);
  sheet(half * 2, goal.depth, (u, v) => [(u - 0.5) * half * 2,
    top - v * 0.12 - 0.07 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), v * goal.depth]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function textures() {
  const grid = document.createElement('canvas'); grid.width = grid.height = 128;
  const c = grid.getContext('2d')!;
  c.strokeStyle = '#e1e9df'; c.lineWidth = 8; c.strokeRect(0, 0, 128, 128);
  const net = new CanvasTexture(grid); net.wrapS = net.wrapT = RepeatWrapping; net.anisotropy = 4; net.colorSpace = SRGBColorSpace;
  const label = document.createElement('canvas'); label.width = 512; label.height = 128;
  const t = label.getContext('2d')!;
  t.font = '900 96px Arial'; t.textAlign = 'center'; t.textBaseline = 'middle';
  t.strokeStyle = '#172a32'; t.lineWidth = 10; t.strokeText('GOAL', 256, 68);
  t.fillStyle = '#f5e5a7'; t.fillText('GOAL', 256, 68);
  const goal = new CanvasTexture(label); goal.colorSpace = SRGBColorSpace;
  return { net, goal };
}

function Goal({ goal, ball, serverNow, maps }: { goal: StadiumGoal; ball: RefObject<BallSnapshot | null>;
  serverNow: () => number; maps: ReturnType<typeof textures> }) {
  const frame = useMemo(() => frameGeometry(goal), [goal]);
  const net = useMemo(() => netGeometry(goal), [goal]);
  const netMesh = useRef<Mesh>(null!), effect = useRef<Group>(null!), material = useRef<MeshBasicMaterial>(null!);
  const position = useMemo(() => new Vector3(goal.x, PITCH_SURFACE_Y + goal.height + 0.7, goal.z), [goal]);
  useEffect(() => () => { frame.dispose(); net.dispose(); }, [frame, net]);
  useFrame(({ camera, gl }) => {
    const state = ball.current, remaining = state?.resetAt ? state.resetAt - serverNow() : 0;
    const active = state?.phase === 'goal' && state.goalId === goal.id && remaining > 0;
    const distance = camera.position.distanceTo(position), opacity = Math.min(1, Math.max(0, (25 - distance) / 10));
    effect.current.visible = Boolean(active && opacity > 0);
    effect.current.quaternion.copy(camera.quaternion);
    material.current.opacity = opacity * Math.min(1, remaining / 250);
    netMesh.current.scale.z = active ? 1 + Math.sin((2000 - remaining) * 0.025) * 0.012 * remaining / 2000 : 1;
    gl.domElement.dataset['goal' + (goal.id === 'near' ? 'Near' : 'Far')] = effect.current.visible ? 'visible' : 'hidden';
  });
  return <>
    <group name={'goal-' + goal.id} position={[goal.x, PITCH_SURFACE_Y, goal.z]} rotation-y={goal.direction === 1 ? 0 : Math.PI}>
      <mesh geometry={frame} onClick={event => event.stopPropagation()}><meshStandardMaterial color="#f3f3ed" roughness={0.38} metalness={0.15}/></mesh>
      <mesh ref={netMesh} geometry={net} onClick={event => event.stopPropagation()}>
        <meshStandardMaterial map={maps.net} transparent alphaTest={0.015} depthWrite={false} forceSinglePass side={DoubleSide} roughness={1}/>
      </mesh>
    </group>
    <group ref={effect} position={position} visible={false}>
      <mesh raycast={() => {}}><planeGeometry args={[2.1, 0.525]}/>
        <meshBasicMaterial ref={material} map={maps.goal} transparent depthWrite={false} toneMapped={false}/></mesh>
    </group>
  </>;
}

export default function Goals({ goals, ball, serverNow }: { goals: readonly StadiumGoal[]; ball: RefObject<BallSnapshot | null>; serverNow: () => number }) {
  const maps = useMemo(textures, []);
  useEffect(() => () => { maps.net.dispose(); maps.goal.dispose(); }, [maps]);
  return <>{goals.map(goal => <Goal key={goal.id} goal={goal} ball={ball} serverNow={serverNow} maps={maps}/>)}</>;
}
