import type { ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Seat } from '../../../shared/seats';

export type SeatModel = 'chair' | 'stool' | 'bench';

// Every model has a back 0.2 m behind the seat centre, where clicks (and tests) aim.
function seatGeometry(model: SeatModel, seatY: number) {
  const parts = model === 'stool' ? [
    new BoxGeometry(0.42, 0.07, 0.42).translate(0, -0.02, 0),
    new BoxGeometry(0.42, 0.3, 0.06).translate(0, 0.17, -0.19),
    new BoxGeometry(0.06, seatY - 0.05, 0.06).translate(0, -(seatY + 0.05) / 2, 0),
    new BoxGeometry(0.34, 0.03, 0.34).translate(0, 0.3 - seatY, 0),
    new BoxGeometry(0.36, 0.03, 0.36).translate(0, 0.015 - seatY, 0),
  ] : model === 'bench' ? [
    // A booth or garden bench segment: cushion, tall back and a front panel to the floor.
    new BoxGeometry(0.8, 0.1, 0.5).translate(0, -0.03, 0),
    new BoxGeometry(0.8, 0.62, 0.1).translate(0, 0.29, -0.22),
    new BoxGeometry(0.8, seatY - 0.08, 0.06).translate(0, -(seatY + 0.08) / 2, 0.2),
  ] : [
    new BoxGeometry(0.62, 0.09, 0.46).translate(0, -0.025, 0),
    new BoxGeometry(0.62, 0.46, 0.075).translate(0, 0.23, -0.20),
    new BoxGeometry(0.08, 0.42, 0.08).translate(0, -0.26, 0),
  ];
  const merged = mergeGeometries(parts)!;
  parts.forEach(part => part.dispose());
  return merged;
}

/**
 * One instanced chair per shared seat. The instance index is the seat index, so
 * a clicked chair has the same identity on every client. Stadium bowls and
 * indoor venues share this model; tests aim at its back, 0.2 m behind the seat.
 * Venues may draw stools and bench segments instead (`model`, all at one seat height).
 */
export default function SeatInstances({ seats, colorAt, onSit, name = 'stadium-seats', model = 'chair' }: {
  seats: readonly Seat[];
  colorAt: (seat: Seat, index: number) => string;
  onSit?: (id: string) => void;
  name?: string;
  model?: SeatModel;
}) {
  const mesh = useRef<InstancedMesh>(null!);
  const seatY = seats[0]?.y ?? 0.48;
  const geometry = useMemo(() => seatGeometry(model, seatY), [model, seatY]);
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
