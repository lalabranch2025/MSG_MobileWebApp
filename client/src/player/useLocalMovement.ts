import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { Vector3, type Camera } from 'three';
import { MOVE_SPEED, SPRINT_SPEED, moveWithinWorld } from '../../../shared/movement';
import type { StadiumLayout } from '../../../shared/stadiums';
import type { MoveRequest, Player, Pose } from '../../../shared/protocol';

interface LocalMovementOptions {
  layout: StadiumLayout;
  self: Player | undefined;
  selfId: string | null;
  enabled: boolean;
  input: RefObject<{ x: number; z: number }>;
  sprint: RefObject<boolean>;
  correction?: Pose | null;
  onMove: (pose: MoveRequest) => void;
}

const controls = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (!!target.closest('input, textarea, select, [role="textbox"]') || target.isContentEditable);
}

export function useLocalMovement({ layout, self, selfId, enabled, input, sprint, correction, onMove }: LocalMovementOptions) {
  const keys = useRef(new Set<string>());
  const pose = useRef<Pose>({ x: 0, z: 0, yaw: 0 });
  const orbitHeading = useRef<number | null>(null);
  const lastSend = useRef(0);
  const dirty = useRef(false);
  const movementBasis = useRef({ active: false, rightX: 1, rightZ: 0, view: new Vector3() });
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
    if (!selfId || !enabled) return;
    const clear = () => keys.current.clear();
    function down(e: KeyboardEvent) {
      if (!controls.has(e.code) || e.altKey || e.metaKey || e.ctrlKey || isTyping(e.target) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();
      keys.current.add(e.code);
    }
    function up(e: KeyboardEvent) { keys.current.delete(e.code); }
    function focus(e: FocusEvent) {
      if (isTyping(e.target) || (e.target instanceof Element && e.target.closest('dialog[open], [role="dialog"][aria-modal="true"]'))) clear();
    }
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
  }, [selfId, enabled]);

  function updateMovement(camera: Camera, delta: number) {
    if (!self || !enabled) return;
    const pressed = keys.current;
    const axis = (a: string, b: string) => Number(pressed.has(a) || pressed.has(b));
    const x = axis('KeyD', 'ArrowRight') - axis('KeyA', 'ArrowLeft') + (input.current?.x || 0);
    const z = axis('KeyS', 'ArrowDown') - axis('KeyW', 'ArrowUp') + (input.current?.z || 0);
    const length = Math.hypot(x, z);
    const sprinting = sprint.current || pressed.has('ShiftLeft') || pressed.has('ShiftRight');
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
      const distance = (sprinting ? SPRINT_SPEED : MOVE_SPEED) * Math.min(delta, 0.09);
      const next = moveWithinWorld(pose.current.x, pose.current.z, dx * distance, dz * distance, layout);
      const yaw = Math.atan2(dx, dz);
      dirty.current ||= next.x !== pose.current.x || next.z !== pose.current.z || yaw !== pose.current.yaw;
      pose.current = { ...next, yaw };
    } else {
      basis.active = false;
    }
    const now = performance.now();
    if (dirty.current && now - lastSend.current >= 100) {
      onMove({ ...pose.current, sprinting });
      dirty.current = false;
      lastSend.current = now;
    }
  }

  return { pose, orbitHeading, updateMovement };
}
