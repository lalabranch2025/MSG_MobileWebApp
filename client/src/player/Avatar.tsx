import { Html } from '@react-three/drei/web/Html.js';
import { useFrame } from '@react-three/fiber';
import { memo, useContext, useLayoutEffect, useRef, type RefObject } from 'react';
import { Group, MathUtils, type Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { JUMP_DURATION_MS, type ChatMessage, type Player, type Pose } from '../../../shared/protocol';
import { type Seat } from '../../../shared/seats';
import type { StadiumLayout } from '../../../shared/stadiums';
import { groundHeight, MOVE_SPEED } from '../../../shared/movement';
import { TELEPORT_SNAP_DISTANCE } from '../../../shared/plazaTeleport';
import { AvatarBatchContext, writeAvatar, type Part } from './avatarBatches';
import './chatBubble.css';
import { FanAccessories, HeldScarf } from './FanAccessories';
import { scarfLift } from './scarfLift';
import { lookOf } from '../../../shared/avatarLook';
import type { FanKit } from '../../../shared/matchday';
import { throwSwing } from './throwSwing';

const EXPRESSIONS = { wave: '👋', cheer: '🙌', heart: '💚' };
const SIDES = [-1, 1] as const;
const labelHeight = 2.1;
const eyeOffset = 1.462;

// Position changes still project through Html's frame loop. Only label content
// changes need to update its separate React DOM root.
const AvatarLabel = memo(function AvatarLabel({ playerId, participantId, nickname, expression, seatId, team, self, hidden,
  bubble, labelLayer, label, bubbleAnchor }: {
  playerId: string; participantId: string; nickname: string; expression: Player['emote']; seatId?: string; team: string; self: boolean; hidden: boolean;
  bubble?: ChatMessage; labelLayer: RefObject<HTMLDivElement>;
  label: RefObject<HTMLSpanElement | null>; bubbleAnchor: RefObject<HTMLDivElement | null>;
}) {
  return <Html portal={labelLayer} center position={[0, labelHeight, 0]} zIndexRange={[3, 1]} style={{ pointerEvents: 'none', userSelect: 'none' }}>
    <div ref={bubbleAnchor} className="avatar-label-anchor" hidden={hidden}>
      <span ref={label} data-player-id={playerId} data-participant-id={participantId} data-self={self} data-emote={expression ?? ''} data-seat-id={seatId} data-team={team}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', border: '1px solid #ffffff98',
          background: self ? '#163b34ed' : '#fffaf0ee', color: self ? '#fffbee' : '#25463e',
          padding: '2px 7px', borderRadius: 10, font: '600 10px/1.45 system-ui, sans-serif', boxShadow: '0 1px 3px #233e3622' }}>
        {expression && <span aria-label={expression} style={{ fontSize: 14 }}>{EXPRESSIONS[expression]}</span>}
        {nickname}
      </span>
      {bubble && <div className="avatar-speech" aria-hidden="true">
        <span className="avatar-speech-text">{bubble.text}</span>
      </div>}
    </div>
  </Html>;
});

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

/** Pose a real avatar for one still frame, then put its mesh and instance slots back. */
export type PortraitPose = (pose?: Pose) => () => void;

export function Avatar({ layout, seat, player, bubble, localPose, labelLayer, serverNow, hidden = false, kit, portraitPoses, throws }: {
  layout: StadiumLayout;
  serverNow: () => number; player: Player; seat?: Seat; bubble?: ChatMessage; localPose?: RefObject<Pose>; labelLayer: RefObject<HTMLDivElement>;
  hidden?: boolean; kit?: Pick<FanKit, 'prop' | 'trim'>; portraitPoses?: Map<string, PortraitPose>;
  /** 박터트리기: when each participant's latest throw reached this screen (performance.now()). */
  throws?: RefObject<Map<string, number>>;
}) {
  const root = useRef<Group>(null!);
  const body = useRef<Group>(null!);
  const leftArm = useRef<Group>(null!);
  const rightArm = useRef<Group>(null!);
  const leftFoot = useRef<Group>(null!);
  const rightFoot = useRef<Group>(null!);
  const leftKnee = useRef<Group>(null!);
  const rightKnee = useRef<Group>(null!);
  const groundShadow = useRef<Group>(null!);
  const accessories = useRef<Group>(null!);
  const heldScarf = useRef<Group>(null);
  const batches = useContext(AvatarBatchContext);
  const joints = useRef<Record<Part, Matrix4[]> | null>(null);
  const label = useRef<HTMLSpanElement>(null);
  const bubbleAnchor = useRef<HTMLDivElement>(null);
  const screenPosition = useRef(new Vector3());
  const rootY = modelBaseY(seat, groundHeight(player.x, player.z, layout));
  const initial = useRef({ x: player.x, y: rootY, z: player.z, yaw: player.yaw });
  const animation = useRef({ gait: 0, walk: 0, sit: seat ? 1 : 0, lastLift: 0, labelledAt: -Infinity });
  // The server expires expressions for everyone, even if device clocks differ.
  const expression = player.emote;
  useLayoutEffect(() => {
    if (!portraitPoses) return;
    portraitPoses.set(player.id, pose => {
      const avatar = root.current, torso = body.current;
      const position = avatar.position.clone(), yaw = torso.rotation.y, visible = avatar.visible;
      if (pose && (!joints.current || !batches?.slots.has(player.id))) throw new Error('아바타를 준비하는 중이에요.');
      const draw = (show: boolean) => {
        avatar.visible = show;
        avatar.updateMatrixWorld(true);
        writeAvatar(batches, player.id, show ? joints.current : null, show && !seat ? groundShadow.current.matrixWorld : null);
      };
      if (pose) {
        avatar.position.set(pose.x, modelBaseY(undefined, groundHeight(pose.x, pose.z, layout)), pose.z);
        torso.rotation.y = pose.yaw;
      }
      draw(Boolean(pose));
      return () => {
        avatar.position.copy(position);
        torso.rotation.y = yaw;
        draw(visible);
      };
    });
    return () => { portraitPoses.delete(player.id); };
  }, [portraitPoses, player.id, batches, layout, seat]);
  useFrame(({ clock, camera, size }, dt) => {
    const target = seat ?? localPose?.current ?? player;
    const g = root.current;
    const anim = animation.current;
    anim.sit = MathUtils.damp(anim.sit, seat ? 1 : 0, 15, dt);
    const dx = target.x - g.position.x;
    const dz = target.z - g.position.z;
    // A guest who went straight to a hub place appears there instead of gliding across the square.
    const jumped = Math.hypot(dx, dz) > TELEPORT_SNAP_DISTANCE;
    const alpha = jumped || (localPose && !seat && anim.sit < 0.01) ? 1 : 1 - Math.exp(-14 * dt);
    g.position.x += dx * alpha;
    g.position.z += dz * alpha;
    const floorY = groundHeight(g.position.x, g.position.z, layout);
    const baseY = modelBaseY(seat, floorY);
    const rise = seat ? 0 : jumpHeight(player.jumpAt, serverNow);
    g.position.y = rise > 0 ? baseY + rise : jumped ? baseY : MathUtils.damp(g.position.y, baseY, 22, dt);
    groundShadow.current.position.y = floorY + 0.145 - g.position.y;
    const angle = target.yaw - body.current.rotation.y;
    body.current.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 19);
    const speed = jumped ? 0 : Math.hypot(dx, dz) * alpha / Math.max(0.001, dt);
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
    // A bean bag toss takes over the right arm for a moment (player/throwSwing.ts).
    const thrownAt = throws?.current?.get(player.participantId);
    const swing = thrownAt === undefined ? null : throwSwing((performance.now() - thrownAt) / 1000);
    if (swing !== null) { rightArm.current.rotation.x = swing; rightArm.current.rotation.z = 0.19; }
    const lift = player.scarfRaisedAt === undefined ? 0 : scarfLift(player.scarfRaisedAt, serverNow());
    const cloth = heldScarf.current;
    if (lift || anim.lastLift) {
      for (const sign of SIDES) {
        const arm = sign === -1 ? leftArm.current : rightArm.current;
        arm.position.set(sign * (0.302 + 0.05 * lift), 0.99 + 0.19 * lift, 0.17 * lift);
        arm.scale.y = 1 + 0.65 * lift;
        arm.rotation.z = MathUtils.lerp(arm.rotation.z, sign * 2.8, lift);
        arm.rotation.x *= 1 - lift;
      }
      accessories.current.visible = !lift;
    }
    anim.lastLift = lift;
    if (cloth) {
      cloth.visible = lift > 0;
      if (hidden && camera instanceof PerspectiveCamera) {
        // A first-person fan still sees both ends along the top of the view. The
        // small camera-space prop leaves the storyteller visible in the middle.
        const depth = 0.72;
        const halfHeight = depth * Math.tan(MathUtils.degToRad(camera.fov * 0.5));
        cloth.position.set(0, halfHeight * (-1.25 + 2.13 * lift), -depth).applyMatrix4(camera.matrixWorld);
        cloth.quaternion.copy(camera.quaternion);
        cloth.scale.setScalar(Math.min(halfHeight * camera.aspect * 1.3, halfHeight * 1.5));
      } else {
        cloth.position.set(0, 1.06 + 0.8 * lift, 0.36 - 0.17 * lift);
        cloth.scale.set(0.75 + 0.25 * lift, 0.65 + 0.35 * lift, 1);
      }
    }
    // Data on the projected nameplate describes the actual drawn mesh for browser checks.
    if (label.current && t - anim.labelledAt > 0.08) {
      label.current.dataset.y = g.position.y.toFixed(3);
      label.current.dataset.x = g.position.x.toFixed(3);
      label.current.dataset.z = g.position.z.toFixed(3);
      label.current.dataset.yaw = body.current.rotation.y.toFixed(3);
      label.current.dataset.armsRaised = String(leftArm.current.rotation.z < -2 && rightArm.current.rotation.z > 2);
      label.current.dataset.throwing = String(swing !== null);
      label.current.dataset.scarfRaised = String(Boolean(cloth?.visible));
      label.current.dataset.equipment = player.equipment ?? '';
      label.current.dataset.snack = player.snack ?? '';
      label.current.dataset.fur = lookOf(player).fur;
      label.current.dataset.hat = lookOf(player).hat;
      label.current.dataset.carry = player.carry ?? '';
      anim.labelledAt = t;
    }
    // Drawn by the room's avatar batches (avatarBatches.tsx): hand over this frame's joints.
    g.updateMatrixWorld(true);
    joints.current ??= { body: [body.current.matrixWorld], arm: [leftArm.current.matrixWorld, rightArm.current.matrixWorld],
      thigh: [leftFoot.current.matrixWorld, rightFoot.current.matrixWorld], calf: [leftKnee.current.matrixWorld, rightKnee.current.matrixWorld] };
    writeAvatar(batches, player.id, hidden ? null : joints.current, hidden || seat ? null : groundShadow.current.matrixWorld);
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
  // Joint groups only: the kit-coloured body, arms, thighs and calves (and the ground
  // shadow) are drawn from their world matrices by the room's avatar batches.
  const scarf = player.scarfRaisedAt !== undefined && <group name="gallery-scarf" ref={heldScarf} visible={false}><HeldScarf kit={kit}/></group>;
  return <><group ref={root} visible={!hidden} position={[initial.current.x, initial.current.y, initial.current.z]} dispose={null}>
    <group ref={groundShadow} rotation-x={-Math.PI / 2} position-y={0.015} scale={[0.38, 0.25, 1]}/>
    <group ref={body} rotation-y={initial.current.yaw}>
      <group ref={accessories}><FanAccessories player={player} kit={kit}/></group>
      {!hidden && scarf}
      {SIDES.map(side => <group key={side}>
        <group ref={side < 0 ? leftArm : rightArm} position={[side * 0.302, 0.99, 0]}/>
        <group ref={side < 0 ? leftFoot : rightFoot} position={[side * 0.145, 0.47, 0]}>
          <group ref={side < 0 ? leftKnee : rightKnee} position={[0, -0.205, 0]}/>
        </group>
      </group>)}
    </group>
    <AvatarLabel playerId={player.id} participantId={player.participantId} nickname={player.nickname} expression={expression} seatId={seat?.id} team={player.team ?? ''}
      self={!!localPose} hidden={hidden} bubble={bubble} labelLayer={labelLayer} label={label} bubbleAnchor={bubbleAnchor}/>
  </group>{hidden && scarf}</>;
}
