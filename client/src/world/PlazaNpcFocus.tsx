import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import type { StaffSpec } from '../../../shared/stadiumAtmosphere';
import type { Pose } from '../../../shared/protocol';

/** An orbiting camera can see over the avatar's shoulder, so check the bearing from the avatar as well as the picture. */
export function PlazaNpcFocus({ npc, player, onChange }: {
  npc: StaffSpec; player: Pose; onChange: (npc: StaffSpec | null) => void;
}) {
  const visible = useRef<StaffSpec | null>(null);
  const scratch = useRef(new Vector3());
  useEffect(() => () => {
    if (visible.current) { visible.current = null; onChange(null); }
  }, [onChange]);
  useFrame(({ camera }) => {
    const point = scratch.current;
    const dx = npc.x - player.x, dz = npc.z - player.z;
    camera.getWorldDirection(point);
    const facing = point.x * dx + point.z * dz > 0.75 * Math.hypot(dx, dz) * Math.hypot(point.x, point.z);
    let next: StaffSpec | null = null;
    if (facing) {
      // Accept a look at the face or torso, even at arm's length on a narrow screen.
      point.set(npc.x, 1.8, npc.z).project(camera);
      const headY = point.y;
      point.set(npc.x, 0.95, npc.z).project(camera);
      if (point.z >= -1 && point.z <= 1 && Math.abs(point.x) <= 0.5 && headY >= -0.7 && point.y <= 0.7) next = npc;
    }
    if (next !== visible.current) { visible.current = next; onChange(next); }
  });
  return null;
}
