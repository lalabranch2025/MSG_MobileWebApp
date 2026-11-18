import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { Vector3 } from 'three';
import type { Player, Pose } from '../../../shared/protocol';
import type { Seat } from '../../../shared/seats';
import type { StadiumLayout } from '../../../shared/stadiums';
import { groundHeight } from '../../../shared/movement';

const compassLabels = ['앞', '오른쪽 앞', '오른쪽', '오른쪽 뒤', '뒤', '왼쪽 뒤', '왼쪽', '왼쪽 앞'];
const screenLabels = ['화면 위', '화면 오른쪽 위', '화면 오른쪽', '화면 오른쪽 아래', '화면 아래', '화면 왼쪽 아래', '화면 왼쪽', '화면 왼쪽 위'];

// Only the requested friend gets a marker. It shares the nameplates' DOM layer
// so that a marker at the edge of the screen never intercepts a look gesture.
export function FriendDirection({ layout, seat, player, pose, labelLayer }: {
  layout: StadiumLayout;
  seat?: Seat; player: Player; pose: RefObject<Pose>; labelLayer: RefObject<HTMLDivElement>;
}) {
  const marker = useRef<HTMLDivElement | null>(null);
  const point = useRef(new Vector3());
  const forward = useRef(new Vector3());

  useLayoutEffect(() => {
    const el = document.createElement('div');
    el.className = 'friend-direction';
    el.dataset.locatedPlayer = player.id;
    el.setAttribute('role', 'img');
    const name = document.createElement('span');
    name.textContent = player.nickname;
    el.appendChild(name);
    labelLayer.current.appendChild(el);
    marker.current = el;
    return () => { marker.current = null; el.remove(); };
  }, [player.id, player.nickname, labelLayer]);

  useFrame(({ camera, size }) => {
    const el = marker.current;
    if (!el) return;
    camera.updateMatrixWorld();
    const target = point.current.set(player.x, (seat ? seat.y - 0.40 : groundHeight(player.x, player.z, layout) + 0.13) + 2.1, player.z);
    target.project(camera);
    const x = (target.x + 1) * size.width / 2;
    const y = (1 - target.y) * size.height / 2;
    const inFront = target.z >= -1 && target.z <= 1;
    const inView = inFront && x >= 12 && x <= size.width - 12 && y >= 28 && y <= size.height - 8;
    let u = x, v = y - 20, angle = Math.PI, direction = '화면 안';
    if (!inView) {
      // Ground-plane bearings remain meaningful for points behind the camera,
      // where a perspective projection would flip the left and right edges.
      if (inFront) {
        angle = Math.atan2(x - size.width / 2, size.height / 2 - y);
      } else {
        const heading = camera.getWorldDirection(forward.current);
        const dx = player.x - pose.current.x, dz = player.z - pose.current.z;
        const right = -heading.z * dx + heading.x * dz;
        const ahead = heading.x * dx + heading.z * dz;
        angle = Math.atan2(right, ahead);
      }
      u = (1 + Math.sin(angle)) * size.width / 2;
      v = (1 - Math.cos(angle)) * size.height / 2;
      const compass = Math.round(angle / (Math.PI / 4));
      direction = (inFront ? screenLabels : compassLabels)[(compass + 8) % 8];
    }
    if (el.dataset.inView !== String(inView)) el.dataset.inView = String(inView);
    el.style.setProperty('--friend-x', u.toFixed(1) + 'px');
    el.style.setProperty('--friend-y', v.toFixed(1) + 'px');
    el.style.setProperty('--friend-angle', angle.toFixed(3) + 'rad');
    const label = player.nickname + ' 방향 · ' + direction;
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
  });
  return null;
}
