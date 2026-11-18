import { Html } from '@react-three/drei/web/Html.js';
import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';
import { BoxGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { JUMP_DURATION_MS, type ChatMessage, type Player, type Pose } from '../../../shared/protocol';
import { type Seat } from '../../../shared/seats';
import type { StadiumLayout } from '../../../shared/stadiums';
import { groundHeight, MOVE_SPEED } from '../../../shared/movement';
import './chatBubble.css';

const sphere = new SphereGeometry(1, 12, 9);
const cube = new BoxGeometry(1, 1, 1);
const palette = new Map<string, MeshStandardMaterial>();
function material(color: string) {
  if (!palette.has(color)) palette.set(color, new MeshStandardMaterial({ color, roughness: 0.93 }));
  return palette.get(color)!;
}
type Point = [number, number, number];
function Part({ at, size, color, square = false }: { at: Point; size: Point; color: string; square?: boolean }) {
  return <mesh geometry={square ? cube : sphere} material={material(color)} position={at} scale={size} castShadow />;
}

const EXPRESSIONS = { wave: '👋', cheer: '🙌', heart: '💚' };
const labelHeight = 2.1;
const eyeOffset = 1.462;

// The bottom of the shorts is 0.40m above the model origin.
function modelBaseY(seat?: Seat, floorY = 0) { return seat ? seat.y - 0.40 : floorY + 0.13; }
function jumpHeight(jumpAt: number | null, serverNow: () => number) {
  if (jumpAt === null) return 0;
  const phase = MathUtils.clamp((serverNow() - jumpAt) / JUMP_DURATION_MS, 0, 1);
  return 4 * 0.85 * phase * (1 - phase);
}
export function avatarEyeY(seat: Seat | undefined, jumpAt: number | null, serverNow: () => number, floorY = 0) {
  return modelBaseY(seat, floorY) + eyeOffset + (seat ? 0 : jumpHeight(jumpAt, serverNow));
}

export function Avatar({ layout, seat, player, bubble, localPose, labelLayer, serverNow, hidden = false }: {
  layout: StadiumLayout;
  serverNow: () => number; player: Player; seat?: Seat; bubble?: ChatMessage; localPose?: RefObject<Pose>; labelLayer: RefObject<HTMLDivElement>;
  hidden?: boolean;
}) {
  const root = useRef<Group>(null!);
  const body = useRef<Group>(null!);
  const leftArm = useRef<Group>(null!);
  const rightArm = useRef<Group>(null!);
  const leftFoot = useRef<Group>(null!);
  const rightFoot = useRef<Group>(null!);
  const leftKnee = useRef<Group>(null!);
  const rightKnee = useRef<Group>(null!);
  const groundShadow = useRef<Mesh>(null!);
  const label = useRef<HTMLSpanElement>(null);
  const bubbleAnchor = useRef<HTMLDivElement>(null);
  const screenPosition = useRef(new Vector3());
  const rootY = modelBaseY(seat, groundHeight(player.x, player.z, layout));
  const initial = useRef({ x: player.x, y: rootY, z: player.z, yaw: player.yaw });
  const animation = useRef({ gait: 0, walk: 0, sit: seat ? 1 : 0, labelledAt: -Infinity });
  // The server expires expressions for everyone, even if device clocks differ.
  const expression = player.emote;
  useFrame(({ clock, camera, size }, dt) => {
    const target = seat ?? localPose?.current ?? player;
    const g = root.current;
    const anim = animation.current;
    anim.sit = MathUtils.damp(anim.sit, seat ? 1 : 0, 15, dt);
    const dx = target.x - g.position.x;
    const dz = target.z - g.position.z;
    const alpha = localPose && !seat && anim.sit < 0.01 ? 1 : 1 - Math.exp(-14 * dt);
    g.position.x += dx * alpha;
    g.position.z += dz * alpha;
    const floorY = groundHeight(g.position.x, g.position.z, layout);
    const baseY = modelBaseY(seat, floorY);
    const rise = seat ? 0 : jumpHeight(player.jumpAt, serverNow);
    g.position.y = rise > 0 ? baseY + rise : MathUtils.damp(g.position.y, baseY, 22, dt);
    groundShadow.current.position.y = floorY + 0.145 - g.position.y;
    const angle = target.yaw - body.current.rotation.y;
    body.current.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 19);
    const speed = Math.hypot(dx, dz) * alpha / Math.max(0.001, dt);
    anim.walk = MathUtils.damp(anim.walk, Math.min(speed / 3.4, 1), 13, dt);
    anim.gait += dt * 12 * MathUtils.clamp(speed / MOVE_SPEED, 1, 1.75);
    const stride = Math.sin(anim.gait) * anim.walk * (1 - anim.sit);
    const t = clock.elapsedTime;
    const hop = expression === 'cheer' ? Math.abs(Math.sin(t * 9)) * 0.18 : 0;
    body.current.position.y = Math.abs(stride) * 0.065 + hop * (1 - anim.sit);
    // Thighs swing forward, then the knees fold so the shoes hang over the seat edge.
    const bend = anim.sit * 1.5;
    leftFoot.current.rotation.x = stride * 0.6 - bend;
    rightFoot.current.rotation.x = -stride * 0.6 - bend;
    leftFoot.current.position.z = rightFoot.current.position.z = anim.sit * 0.065;
    leftKnee.current.rotation.x = rightKnee.current.rotation.x = bend;
    leftArm.current.rotation.x = -stride * 0.48 - anim.sit * 0.42;
    rightArm.current.rotation.x = stride * 0.48 - anim.sit * 0.42;
    leftArm.current.rotation.z = expression === 'cheer' ? -2.5 : -0.19;
    rightArm.current.rotation.z = expression === 'wave' ? 2.5 + Math.sin(t * 13) * 0.45 : expression === 'cheer' ? 2.5 : 0.19;
    // Data on the projected nameplate describes the actual drawn mesh for browser checks.
    if (label.current && t - anim.labelledAt > 0.08) {
      label.current.dataset.y = g.position.y.toFixed(3);
      label.current.dataset.x = g.position.x.toFixed(3);
      label.current.dataset.z = g.position.z.toFixed(3);
      label.current.dataset.yaw = body.current.rotation.y.toFixed(3);
      label.current.dataset.armsRaised = String(leftArm.current.rotation.z < -2 && rightArm.current.rotation.z > 2);
      anim.labelledAt = t;
    }
    if (bubble && bubbleAnchor.current) {
      const projected = screenPosition.current.copy(g.position);
      projected.y += labelHeight;
      projected.project(camera);
      const x = (projected.x + 1) * size.width / 2;
      const y = (1 - projected.y) * size.height / 2;
      const anchor = bubbleAnchor.current;
      anchor.dataset.offscreen = String(x < 0 || x > size.width || y < 0 || y > size.height);
      anchor.dataset.below = String(y < 85);
      anchor.style.setProperty('--bubble-left-limit', (8 - x).toFixed(1) + 'px');
      anchor.style.setProperty('--bubble-right-space', (size.width - x - 8).toFixed(1) + 'px');
    }
  });
  const fur = '#c99565', muzzle = '#f3d2a6', ink = '#373a39', ivory = '#fff6de';
  return <group ref={root} visible={!hidden} position={[initial.current.x, initial.current.y, initial.current.z]} dispose={null}>
    <mesh ref={groundShadow} visible={!seat} rotation-x={-Math.PI / 2} position-y={0.015} scale={[0.38, 0.25, 1]}>
      <circleGeometry args={[1, 16]} />
      <meshBasicMaterial color="#101b2d" transparent opacity={0.43} depthWrite={false} />
    </mesh>
    <group ref={body} rotation-y={initial.current.yaw}>
      <Part at={[0, 0.84, 0]} size={[0.356, 0.371, 0.251]} color={player.color} />
      <Part at={[0, 1.088, 0]} size={[0.24, 0.084, 0.17]} color={ivory} />
      <Part at={[0, 0.584, 0]} size={[0.307, 0.18, 0.216]} color="#394955" />
      <Part at={[0.08, 0.867, 0.219]} size={[0.048, 0.135, 0.026]} color={ivory} square />
      <Part at={[0.048, 0.927, 0.219]} size={[0.102, 0.035, 0.026]} color={ivory} square />
      <Part at={[0, 1.39, 0.035]} size={[0.432, 0.39, 0.345]} color={fur} />
      <Part at={[0, 1.3, 0.293]} size={[0.223, 0.148, 0.132]} color={muzzle} />
      <Part at={[0, 1.352, 0.414]} size={[0.078, 0.048, 0.034]} color={ink} />
      {([-1, 1] as const).map(side => <group key={side}>
        <Part at={[side * 0.316, 1.675, 0.01]} size={[0.143, 0.146, 0.111]} color={fur} />
        <Part at={[side * 0.327, 1.686, 0.092]} size={[0.075, 0.073, 0.04]} color={muzzle} />
        <Part at={[side * 0.165, eyeOffset, 0.344]} size={[0.039, 0.049, 0.025]} color={ink} />
        <group ref={side < 0 ? leftArm : rightArm} position={[side * 0.302, 0.99, 0]}>
          <Part at={[0, -0.07, 0]} size={[0.115, 0.147, 0.13]} color={player.color} />
          <Part at={[0, -0.203, 0.007]} size={[0.099, 0.117, 0.102]} color={fur} />
        </group>
        <group ref={side < 0 ? leftFoot : rightFoot} position={[side * 0.145, 0.47, 0]}>
          <Part at={[0, -0.112, 0]} size={[0.093, 0.14, 0.09]} color={fur} />
          <group ref={side < 0 ? leftKnee : rightKnee} position={[0, -0.205, 0]}>
            <Part at={[0, -0.026, 0]} size={[0.101, 0.113, 0.096]} color={ivory} />
            <Part at={[0, -0.159, 0.048]} size={[0.127, 0.093, 0.182]} color="#485d62" />
          </group>
        </group>
      </group>)}
    </group>
    <Html portal={labelLayer} center position={[0, labelHeight, 0]} zIndexRange={[3, 1]} style={{ pointerEvents: 'none', userSelect: 'none' }}>
      <div ref={bubbleAnchor} className="avatar-label-anchor" hidden={hidden}>
        <span ref={label} data-player-id={player.id} data-self={!!localPose} data-emote={expression ?? ''} data-seat-id={seat?.id}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', border: '1px solid #ffffff98',
            background: localPose ? '#163b34ed' : '#fffaf0ee', color: localPose ? '#fffbee' : '#25463e',
            padding: '2px 7px', borderRadius: 10, font: '600 10px/1.45 system-ui, sans-serif', boxShadow: '0 1px 3px #233e3622' }}>
          {expression && <span aria-label={expression} style={{ fontSize: 14 }}>{EXPRESSIONS[expression]}</span>}
          {player.nickname}
        </span>
        {bubble && <div className="avatar-speech" aria-hidden="true">
          <span className="avatar-speech-text">{bubble.text}</span>
        </div>}
      </div>
    </Html>
  </group>;
}
