import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Seat } from '../../../shared/seats';

/**
 * One instanced chair per shared seat. The instance index is the seat index, so
 * a clicked chair has the same identity on every client. Stadium bowls and
 * indoor venues share this model; tests aim at its back, 0.2 m behind the seat.
 */
export default function SeatInstances({ seats, colorAt, onSit, name = 'stadium-seats' }: {
  seats: readonly Seat[];
  colorAt: (seat: Seat, index: number) => string;
  onSit?: (id: string) => void;
  name?: string;
}) {
  const mesh = useRef<InstancedMesh>(null!);
  const geometry = useMemo(() => {
    const cushion = new BoxGeometry(0.62, 0.09, 0.46).translate(0, -0.025, 0);
    const back = new BoxGeometry(0.62, 0.46, 0.075).translate(0, 0.23, -0.20);
    const support = new BoxGeometry(0.08, 0.42, 0.08).translate(0, -0.26, 0);
    const merged = mergeGeometries([cushion, back, support])!;
    cushion.dispose(); back.dispose(); support.dispose();
    return merged;
  }, []);
  useLayoutEffect(() => {
    const matrix = new Matrix4(), rotation = new Quaternion(), axis = new Vector3(0, 1, 0);
    const position = new Vector3(), scale = new Vector3(1, 1, 1), color = new Color();
    for (const [index, seat] of seats.entries()) {
      matrix.compose(position.set(seat.x, seat.y, seat.z), rotation.setFromAxisAngle(axis, seat.yaw), scale);
      mesh.current.setMatrixAt(index, matrix);
      mesh.current.setColorAt(index, color.set(colorAt(seat, index)));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [seats, colorAt]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  function pickChair(event: ThreeEvent<MouseEvent>) {
    if (!onSit || event.delta >= 3 || event.button !== 0 || event.instanceId === undefined
      || event.intersections[0]?.object !== event.object) return;
    const seat = seats[event.instanceId];
    if (seat) { event.stopPropagation(); onSit(seat.id); }
  }
  return <instancedMesh name={name} ref={mesh} args={[geometry, undefined, seats.length]} onClick={onSit ? pickChair : undefined}>
    <meshStandardMaterial roughness={0.88}/>
  </instancedMesh>;
}
