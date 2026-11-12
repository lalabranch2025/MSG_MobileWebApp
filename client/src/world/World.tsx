import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { MathUtils, NoToneMapping, OrthographicCamera, PCFShadowMap, Vector3 } from 'three';
import { MOVE_SPEED, moveWithinWorld } from '../../../shared/movement';
import type { Player, Pose } from '../../../shared/protocol';
import { Avatar } from './Avatar';
import Lounge from './Lounge';

interface WorldProps {
  players: Player[];
  selfId: string | null;
  onMove: (pose: Pose) => void;
  input: RefObject<{ x: number; z: number }>;
  resetView: number;
  correction?: (Pose & { sequence: number }) | null;
  onReady?: () => void;
}

const cameraOffset = new Vector3(13, 17, 22);
const horizontalLength = Math.hypot(cameraOffset.x, cameraOffset.z);
const cameraSin = cameraOffset.x / horizontalLength;
const cameraCos = cameraOffset.z / horizontalLength;
const controls = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (!!target.closest('input, textarea, select, [role="textbox"]') || target.isContentEditable);
}

function Scene({ players, selfId, onMove, input, resetView, correction, onReady, labelLayer }:
  WorldProps & { labelLayer: RefObject<HTMLDivElement> }) {
  const keys = useRef(new Set<string>());
  const pose = useRef<Pose>({ x: 0, z: 0, yaw: 0 });
  const lastSend = useRef(0);
  const dirty = useRef(false);
  const initialCamera = useRef(true);
  const cameraTarget = useRef(new Vector3());
  const ready = useRef(false);
  const self = players.find(p => p.id === selfId);
  const selfSpawn = useRef(self);
  selfSpawn.current = self;
  const { camera: rawCamera, size, invalidate } = useThree();
  const camera = rawCamera as OrthographicCamera;
  useEffect(() => { invalidate(); }, [resetView, invalidate]);

  // New server sessions may reuse a nickname with a different id or spawn.
  useLayoutEffect(() => {
    const spawn = selfSpawn.current;
    if (spawn) pose.current = { x: spawn.x, z: spawn.z, yaw: spawn.yaw };
    keys.current.clear();
    dirty.current = false;
    lastSend.current = 0;
  }, [self?.id]);
  useLayoutEffect(() => {
    if (correction && selfId) {
      pose.current = { x: correction.x, z: correction.z, yaw: correction.yaw };
      dirty.current = false;
    }
  }, [correction, selfId]);

  useEffect(() => {
    if (!selfId) return;
    const clear = () => keys.current.clear();
    function down(e: KeyboardEvent) {
      if (!controls.has(e.code) || e.altKey || e.metaKey || e.ctrlKey || isTyping(e.target) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      keys.current.add(e.code);
    }
    function up(e: KeyboardEvent) { keys.current.delete(e.code); }
    function focus(e: FocusEvent) { if (isTyping(e.target)) clear(); }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    document.addEventListener('focusin', focus);
    document.addEventListener('visibilitychange', clear);
    return () => {
      clear();
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('visibilitychange', clear);
    };
  }, [selfId]);

  useFrame((_, delta) => {
    if (self) {
      const pressed = keys.current;
      const axis = (a: string, b: string) => Number(pressed.has(a) || pressed.has(b));
      const x = axis('KeyD', 'ArrowRight') - axis('KeyA', 'ArrowLeft') + (input.current?.x || 0);
      const z = axis('KeyS', 'ArrowDown') - axis('KeyW', 'ArrowUp') + (input.current?.z || 0);
      const length = Math.hypot(x, z);
      if (length > 0.04) {
        const dx = (x * cameraCos + z * cameraSin) / Math.max(1, length);
        const dz = (z * cameraCos - x * cameraSin) / Math.max(1, length);
        const distance = MOVE_SPEED * Math.min(delta, 0.09);
        const next = moveWithinWorld(pose.current.x, pose.current.z, dx * distance, dz * distance);
        const yaw = Math.atan2(dx, dz);
        dirty.current ||= next.x !== pose.current.x || next.z !== pose.current.z || yaw !== pose.current.yaw;
        pose.current = { ...next, yaw };
      }
      const now = performance.now();
      if (dirty.current && now - lastSend.current >= 100) {
        onMove({ ...pose.current });
        dirty.current = false;
        lastSend.current = now;
      }
    }
    const alternate = Boolean(resetView % 2);
    const follow = !!self && !alternate;
    const closePreview = !self && alternate;
    const focusX = follow ? pose.current.x : closePreview ? -2.7 : 0;
    const focusZ = follow ? pose.current.z : closePreview ? -2.2 : -0.25;
    const focusY = follow ? 0.78 : 0.58;
    const blend = initialCamera.current ? 1 : 1 - Math.exp(-5.4 * delta);
    const target = cameraTarget.current;
    target.x = MathUtils.lerp(target.x, focusX, blend);
    target.y = MathUtils.lerp(target.y, focusY, blend);
    target.z = MathUtils.lerp(target.z, focusZ, blend);
    camera.position.copy(target).add(cameraOffset);
    camera.lookAt(target);
    const width = follow ? 13.1 : closePreview ? 18.4 : 28.5;
    const height = follow ? 9.5 : closePreview ? 12.7 : 19.2;
    const desiredZoom = Math.min(size.width / width, size.height / height);
    const zoom = MathUtils.lerp(camera.zoom, desiredZoom, blend);
    if (Math.abs(camera.zoom - zoom) > 0.0001) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    if (!self && (Math.abs(zoom - desiredZoom) > 0.005 ||
        Math.abs(target.x - focusX) + Math.abs(target.y - focusY) + Math.abs(target.z - focusZ) > 0.005)) invalidate();
    initialCamera.current = false;
    if (!ready.current) { ready.current = true; onReady?.(); }
  }, -1);

  return <>
    <color attach="background" args={['#c4dfea']} />
    <hemisphereLight args={['#fff9ef', '#d6e2d8', 1.72]} />
    <directionalLight position={[-13, 22, 11]} intensity={2.02} color="#fff4df" castShadow
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-17} shadow-camera-right={17}
      shadow-camera-top={16} shadow-camera-bottom={-16} shadow-normalBias={0.035} shadow-bias={-0.0002} />
    <Lounge />
    {players.map(player => <Avatar key={player.id} player={player} labelLayer={labelLayer}
      localPose={player.id === selfId ? pose : undefined} />)}
  </>;
}

function GraphicsError() {
  return <p role="alert" style={{ padding: 24, color: '#20463e', background: '#e8f0e6' }}>
    이 브라우저에서 3D 화면을 열 수 없습니다. 브라우저의 그래픽 가속을 켠 뒤 새로고침해 주세요.
  </p>;
}
class GraphicsBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <GraphicsError /> : this.props.children; }
}

export default function World(props: WorldProps) {
  // Guests already in the room may mount before Fiber connects its event target.
  const labelLayer = useRef<HTMLDivElement>(null!);
  return <div ref={labelLayer} aria-label="스포츠 라운지 3D 월드" style={{ width: '100%', height: '100%', position: 'relative', background: '#c4dfea' }}>
    <GraphicsBoundary>
      <Canvas orthographic camera={{ position: [13, 17, 22], zoom: 24, near: 0.1, far: 130 }}
        frameloop={props.players.length ? 'always' : 'demand'} dpr={[1, 1.5]} shadows={{ type: PCFShadowMap }}
        gl={{ antialias: true, alpha: false, toneMapping: NoToneMapping }}
        fallback={<GraphicsError />}>
        <Scene {...props} labelLayer={labelLayer} />
      </Canvas>
    </GraphicsBoundary>
  </div>;
}
