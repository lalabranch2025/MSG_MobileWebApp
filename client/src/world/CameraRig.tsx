import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { Box3, MathUtils, OrthographicCamera, PerspectiveCamera, Ray, Vector3 } from 'three';
import { BENCHES, BOARD, CHEER_STANDS, KIOSK, STAND, TREES, TUNNEL } from '../../../shared/movement';
import type { Pose } from '../../../shared/protocol';
import { useMouseOrbit } from './useMouseOrbit';

const overviewOffset = new Vector3(13, 17, 22);
const armLength = Math.hypot(4.1, 0.73);
const defaultElevation = Math.atan2(0.73, 4.1);
const sensitivity = 0.006; // radians per CSS pixel, independent of render resolution
const boardCenter = new Vector3(BOARD.x, BOARD.centerY, BOARD.z + 0.27);

// Test a handful of camera-height obstructions, independent of the art mesh's triangle count.
function obstacle(x: number, z: number, width: number, depth: number, height: number, pad = 0.15) {
  return new Box3(
    new Vector3(x - width / 2 - pad, 0, z - depth / 2 - pad),
    new Vector3(x + width / 2 + pad, height + pad, z + depth / 2 + pad),
  );
}
const wallCenter = TUNNEL.width / 2 - TUNNEL.wall / 2;
const wallZ = (TUNNEL.frontZ + TUNNEL.backZ) / 2;
const wallDepth = TUNNEL.backZ - TUNNEL.frontZ;
const obstructions = [
  obstacle(TUNNEL.x - wallCenter, wallZ, TUNNEL.wall, wallDepth, TUNNEL.ceiling, 0.20),
  obstacle(TUNNEL.x + wallCenter, wallZ, TUNNEL.wall, wallDepth, TUNNEL.ceiling, 0.20),
  new Box3(
    new Vector3(TUNNEL.x - TUNNEL.width / 2 - 0.15, TUNNEL.ceiling - 0.16, TUNNEL.frontZ - 0.15),
    new Vector3(TUNNEL.x + TUNNEL.width / 2 + 0.15, TUNNEL.ceiling + 0.65, TUNNEL.backZ + 0.15),
  ),
  ...CHEER_STANDS.map(s => obstacle(s.x, s.z, s.width, s.depth, 1.5)),
  ...BENCHES.map(([x, z]) => obstacle(x, z, 1.85, 0.65, 0.97)),
  obstacle(KIOSK.x, KIOSK.z, KIOSK.width, KIOSK.depth + 0.75, 2.9),
  obstacle(STAND.x, STAND.z, STAND.width, STAND.depth, 2.05),
  obstacle(BOARD.x, BOARD.z, BOARD.width + 0.25, 0.55, BOARD.centerY + BOARD.height / 2),
  ...TREES.map(([x, z, scale]) => obstacle(x, z, scale * 1.25, scale * 1.25, scale * 3.2)),
];

export function CameraRig({ pose, joined, resetView, watching, orbitHeading }: {
  pose: RefObject<Pose>; joined: boolean; resetView: number; watching: boolean; orbitHeading: RefObject<number | null>;
}) {
  const initialToggle = useRef(resetView);
  const alternate = (resetView - initialToggle.current) % 2 !== 0;
  const follow = joined && !alternate;
  const closePreview = !joined && alternate;
  const mode = follow ? 'follow' : closePreview ? 'preview-detail' : 'overview';
  const invalidate = useThree(s => s.invalidate);
  const get = useThree(s => s.get);
  const set = useThree(s => s.set);
  const canvas = useThree(s => s.gl.domElement);
  const rig = useRef({
    mode: '', heading: Math.PI, elevation: defaultElevation, distance: armLength, lastSample: -Infinity,
    target: new Vector3(), hit: new Vector3(), projected: new Vector3(), ray: new Ray(),
  });
  // Returning from the overview restores automatic chase. Focus viewing keeps the chosen angle.
  useLayoutEffect(() => {
    orbitHeading.current = null;
    rig.current.elevation = defaultElevation;
    return () => { orbitHeading.current = null; };
  }, [follow, orbitHeading]);
  useMouseOrbit(canvas, follow && !watching, (dx, dy) => {
    const rigState = rig.current;
    const heading = (orbitHeading.current ?? rigState.heading) - dx * sensitivity;
    orbitHeading.current = Math.atan2(Math.sin(heading), Math.cos(heading));
    rigState.elevation = MathUtils.clamp(rigState.elevation + dy * sensitivity, -0.28, 1.04);
  });
  useLayoutEffect(() => {
    if (!follow) return;
    const { camera: overview, size } = get();
    const chase = new PerspectiveCamera(58, size.width / size.height, 0.06, 140);
    set({ camera: chase });
    return () => { set({ camera: overview }); };
  }, [follow, get, set]);
  useEffect(() => { invalidate(); }, [mode, invalidate]);

  useFrame(({ camera, size, gl, clock }, dt) => {
    const state = rig.current;
    const switched = state.mode !== mode;
    const blend = switched ? 1 : 1 - Math.exp(-8 * dt);
    const target = state.target;
    if (follow && camera instanceof PerspectiveCamera) {
      // Preserve the full broadcast frame on narrow touch screens as well as desktop.
      const aspect = size.width / Math.max(1, size.height);
      const fov = Math.max(58, MathUtils.radToDeg(2 * Math.atan(0.64 / aspect)));
      if (camera.aspect !== aspect || Math.abs(camera.fov - fov) > 0.01) {
        camera.aspect = aspect;
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      const player = pose.current;
      if (orbitHeading.current === null) {
        const angle = player.yaw - state.heading;
        state.heading += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
      } else {
        state.heading = orbitHeading.current;
      }
      const forwardX = Math.sin(state.heading), forwardZ = Math.cos(state.heading);
      const anchor = state.ray.origin.set(player.x, 1.69, player.z);
      const horizontal = Math.cos(state.elevation);
      const behind = state.ray.direction.set(-forwardX * horizontal, Math.sin(state.elevation), -forwardZ * horizontal);
      let clearance = armLength;
      for (const bounds of obstructions) {
        if (bounds.containsPoint(anchor)) { clearance = 0; break; }
        if (state.ray.intersectBox(bounds, state.hit)) {
          clearance = Math.min(clearance, Math.max(0, anchor.distanceTo(state.hit) - 0.05));
        }
      }
      // Pull in immediately before a wall. When space opens, extend the arm gradually.
      state.distance = Math.min(clearance, MathUtils.lerp(state.distance, clearance, blend));
      const d = state.distance;
      const compressed = 1 - MathUtils.smoothstep(d, 0.28, armLength);
      camera.position.copy(anchor).addScaledVector(behind, d);
      // Leave headroom under the tunnel ceiling when the shortened arm lifts the view.
      const lift = Math.min(1.14 * compressed, Math.max(0, 2.83 - camera.position.y));
      camera.position.y += lift;
      const ahead = 1.55 * (1 - compressed);
      target.set(player.x + forwardX * ahead, 2.72 - 1.63 * compressed, player.z + forwardZ * ahead);
      camera.lookAt(target);
    } else if (!follow && camera instanceof OrthographicCamera) {
      const focusX = closePreview ? TUNNEL.x : 0.55;
      const focusZ = closePreview ? 4.15 : 1.55;
      target.x = MathUtils.lerp(target.x, focusX, blend);
      target.y = MathUtils.lerp(target.y, 0.68, blend);
      target.z = MathUtils.lerp(target.z, focusZ, blend);
      camera.position.copy(target).add(overviewOffset);
      camera.lookAt(target);
      // The canvas may have been resized or taken fullscreen using the chase camera.
      if (switched) {
        camera.left = -size.width / 2; camera.right = size.width / 2;
        camera.top = size.height / 2; camera.bottom = -size.height / 2;
      }
      const zoom = Math.min(size.width / (closePreview ? 20.5 : 31.8), size.height / (closePreview ? 14.8 : 21.8));
      camera.zoom = MathUtils.lerp(camera.zoom, zoom, blend);
      camera.updateProjectionMatrix();
      if (Math.abs(camera.zoom - zoom) + Math.abs(target.x - focusX) + Math.abs(target.z - focusZ) > 0.005) invalidate();
    } else {
      return;
    }
    state.mode = mode;
    if (switched || clock.elapsedTime - state.lastSample > 0.1) {
      camera.updateMatrixWorld();
      const board = state.projected.copy(boardCenter).project(camera);
      const data = gl.domElement.dataset;
      data.cameraMode = mode;
      data.cameraKind = follow ? 'perspective' : 'orthographic';
      data.cameraX = camera.position.x.toFixed(3);
      data.cameraY = camera.position.y.toFixed(3);
      data.cameraZ = camera.position.z.toFixed(3);
      data.boardX = board.x.toFixed(3);
      data.boardY = board.y.toFixed(3);
      data.boardVisible = String(Math.abs(board.x) <= 1 && Math.abs(board.y) <= 1 && Math.abs(board.z) <= 1);
      state.lastSample = clock.elapsedTime;
    }
  }, -1);

  return null;
}
