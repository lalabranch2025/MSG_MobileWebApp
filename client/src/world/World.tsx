import { Canvas, useFrame } from '@react-three/fiber';
import { Component, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { NoToneMapping, Vector3 } from 'three';
import { MOVE_SPEED, moveWithinWorld } from '../../../shared/movement';
import { SEAT_BY_ID } from '../../../shared/seats';
import type { Player, Pose } from '../../../shared/protocol';
import { Avatar } from './Avatar';
import { CameraRig } from './CameraRig';
import Lounge from './Lounge';

interface WorldProps {
  video: HTMLVideoElement | null;
  watching: boolean;
  serverNow: () => number;
  players: Player[];
  selfId: string | null;
  onMove: (pose: Pose) => void;
  onSit: (seatId: string) => void;
  input: RefObject<{ x: number; z: number }>;
  resetView: number;
  correction?: (Pose & { sequence: number }) | null;
  onReady?: () => void;
}

const controls = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']);
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (!!target.closest('input, textarea, select, [role="textbox"]') || target.isContentEditable);
}

function Scene({ players, selfId, onMove, onSit, input, resetView, correction, onReady, labelLayer, video, watching, serverNow }:
  WorldProps & { labelLayer: RefObject<HTMLDivElement> }) {
  const keys = useRef(new Set<string>());
  const pose = useRef<Pose>({ x: 0, z: 0, yaw: 0 });
  const orbitHeading = useRef<number | null>(null);
  const lastSend = useRef(0);
  const dirty = useRef(false);
  const movementBasis = useRef({ active: false, rightX: 1, rightZ: 0, view: new Vector3() });
  const ready = useRef(false);
  const frameBudget = useRef({ seconds: 0, frames: 0 });
  const self = players.find(p => p.id === selfId);
  const seat = self?.seatId ? SEAT_BY_ID.get(self.seatId) : undefined;
  const selfSpawn = useRef(self);
  selfSpawn.current = self;

  // Seating, standing and reconnecting all start from an authoritative pose.
  useLayoutEffect(() => {
    const spawn = selfSpawn.current;
    if (spawn) pose.current = { x: spawn.x, z: spawn.z, yaw: spawn.yaw };
    keys.current.clear();
    orbitHeading.current = null;
    movementBasis.current.active = false;
    dirty.current = false;
    lastSend.current = 0;
  }, [self?.id, self?.seatId]);
  useLayoutEffect(() => {
    if (correction && selfId) {
      pose.current = { x: correction.x, z: correction.z, yaw: correction.yaw };
      dirty.current = false;
    }
  }, [correction, selfId]);

  useEffect(() => {
    if (!selfId || watching || seat) return;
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
  }, [selfId, watching, seat]);

  useFrame(({ camera, viewport, setDpr }, delta) => {
    // Give slower GPUs headroom for video decoding while keeping UI and text at native resolution.
    if (self && !watching && !document.hidden && delta < 1) {
      const sample = frameBudget.current;
      sample.seconds += delta;
      sample.frames++;
      if (sample.seconds >= 2) {
        const frameMs = 1000 * sample.seconds / sample.frames;
        const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (frameMs > 42 && viewport.dpr > 0.75) setDpr(Math.max(0.75, viewport.dpr - 0.25));
        if (frameMs < 18 && viewport.dpr < maxDpr) setDpr(Math.min(maxDpr, viewport.dpr + 0.25));
        sample.seconds = 0;
        sample.frames = 0;
      }
    }
    if (self && !watching && !seat) {
      const pressed = keys.current;
      const axis = (a: string, b: string) => Number(pressed.has(a) || pressed.has(b));
      const x = axis('KeyD', 'ArrowRight') - axis('KeyA', 'ArrowLeft') + (input.current?.x || 0);
      const z = axis('KeyS', 'ArrowDown') - axis('KeyW', 'ArrowUp') + (input.current?.z || 0);
      const length = Math.hypot(x, z);
      const basis = movementBasis.current;
      if (length > 0.04) {
        // A held arrow stays on its original screen-relative course while the camera
        // rotates behind the player. A new gesture uses the new view.
        if (orbitHeading.current !== null) {
          // While freely looking around, a held movement key follows the player's view.
          basis.rightX = -Math.cos(orbitHeading.current);
          basis.rightZ = Math.sin(orbitHeading.current);
          basis.active = true;
        } else if (!basis.active) {
          const view = camera.getWorldDirection(basis.view);
          const horizontal = Math.hypot(view.x, view.z);
          if (horizontal > 0.001) {
            basis.rightX = -view.z / horizontal;
            basis.rightZ = view.x / horizontal;
          }
          basis.active = true;
        }
        const dx = (x * basis.rightX - z * basis.rightZ) / Math.max(1, length);
        const dz = (x * basis.rightZ + z * basis.rightX) / Math.max(1, length);
        const distance = MOVE_SPEED * Math.min(delta, 0.09);
        const next = moveWithinWorld(pose.current.x, pose.current.z, dx * distance, dz * distance);
        const yaw = Math.atan2(dx, dz);
        dirty.current ||= next.x !== pose.current.x || next.z !== pose.current.z || yaw !== pose.current.yaw;
        pose.current = { ...next, yaw };
      } else {
        basis.active = false;
      }
      const now = performance.now();
      if (dirty.current && now - lastSend.current >= 100) {
        onMove({ ...pose.current });
        dirty.current = false;
        lastSend.current = now;
      }
    }
    if (!ready.current) { ready.current = true; onReady?.(); }
  }, -2);

  return <>
    <CameraRig key={self?.id ?? 'preview'} pose={pose} joined={!!self} resetView={resetView}
      watching={watching} orbitHeading={orbitHeading} seat={seat} />
    <color attach="background" args={['#101d32']} />
    <fog attach="fog" args={['#152941', 29, 78]} />
    <hemisphereLight args={['#c7dbff', '#788ba5', 1.04]} />
    <directionalLight position={[-13, 22, 11]} intensity={1.25} color="#d3e3ff" />
    <directionalLight position={[2, 5, -9]} intensity={0.6} color="#85b3ff" />
    <Lounge video={video} inRoom={!!self} onSit={self && !watching && !seat ? onSit : undefined} />
    {players.map(player => <Avatar key={player.id} player={player} serverNow={serverNow} labelLayer={labelLayer}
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
  return <div ref={labelLayer} aria-label="스포츠 라운지 3D 월드" style={{ width: '100%', height: '100%', position: 'relative', background: '#101d32' }}>
    <GraphicsBoundary>
      <Canvas orthographic camera={{ position: [13, 17, 22], zoom: 24, near: 0.1, far: 130 }}
        frameloop={props.watching ? 'never' : props.players.length ? 'always' : 'demand'} dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: false, toneMapping: NoToneMapping }}
        fallback={<GraphicsError />}>
        <Scene {...props} labelLayer={labelLayer} />
      </Canvas>
    </GraphicsBoundary>
  </div>;
}
