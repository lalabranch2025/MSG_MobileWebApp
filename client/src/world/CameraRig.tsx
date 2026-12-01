import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Box3, MathUtils, OrthographicCamera, PerspectiveCamera, Ray, Vector3 } from 'three';
import type { StadiumDefinition, StadiumLayout } from '../../../shared/stadiums';
import type { Pose } from '../../../shared/protocol';
import type { Seat } from '../../../shared/seats';
import { groundHeight } from '../../../shared/movement';
import { SpatialGrid } from '../../../shared/spatialGrid';
import { goalObstacles, PITCH_SURFACE_Y } from '../../../shared/goals';
import { districtCanopy, insideCityDistrict } from '../../../shared/cityDistrict';
import { avatarEyeY } from '../player/Avatar';
import { usePointerLook } from './usePointerLook';
import { followFloor } from './followFloor';
import { getCornerCameraObstructions } from './stadiums/cornerStands';
import { getDecorativeCameraObstructions } from './stadiums/decorativeStands';
import { tunnelGateSign } from './stadiums/tunnelSign';
import { PLAZA_STALLS, truckAwningBounds } from '../../../shared/plazaStalls';
import { tableDepth, tableHeight, tableWidth } from '../../../shared/venues';

const armLength = Math.hypot(4.1, 0.73);
const defaultElevation = Math.atan2(0.73, 4.1);
const sensitivity = 0.006; // radians per CSS pixel, independent of render resolution
const minZoom = 0.55, maxZoom = 2.2;

// Test a handful of camera-height obstructions, independent of the art mesh's triangle count.
function awningBox() {
  const box = truckAwningBounds();
  return new Box3(new Vector3(box.minX - 0.15, box.minY, box.minZ - 0.15), new Vector3(box.maxX + 0.15, box.maxY + 0.15, box.maxZ + 0.15));
}
function obstacle(x: number, z: number, width: number, depth: number, height: number, pad = 0.15) {
  return new Box3(
    new Vector3(x - width / 2 - pad, 0, z - depth / 2 - pad),
    new Vector3(x + width / 2 + pad, height + pad, z + depth / 2 + pad),
  );
}
// Aim at the outward-facing screen nearest the viewer, rather than through the cube.
function screenCenter(layout: StadiumLayout, x: number, z: number, target: Vector3) {
  const board = layout.board;
  target.set(board.x, board.centerY, board.z);
  if (!board.depth) return target.setZ(board.z + 0.27);
  const dx = x - board.x, dz = z - board.z;
  if (Math.abs(dx) > Math.abs(dz)) target.x += Math.sign(dx) * (board.width / 2 + 0.27);
  else target.z += (Math.sign(dz) || 1) * (board.depth / 2 + 0.27);
  return target;
}
// Indoor venues: walls with the south door, the lintel, the ceiling and furniture.
// Tables block only up to their top, so the camera can pass over them.
function indoorObstacles(layout: StadiumLayout) {
  const { room, wall, ceilingY, door, furniture, tables } = layout.indoor!;
  const pad = 0.15, board = layout.board;
  const block = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number) =>
    new Box3(new Vector3(minX - pad, minY, minZ - pad), new Vector3(maxX + pad, maxY, maxZ + pad));
  const doorLeft = door.x - door.width / 2, doorRight = door.x + door.width / 2;
  const left = room.minX - wall, right = room.maxX + wall;
  return [
    block(left, 0, room.minZ - wall, right, ceilingY, room.minZ),
    block(left, 0, room.minZ, room.minX, ceilingY, room.maxZ),
    block(room.maxX, 0, room.minZ, right, ceilingY, room.maxZ),
    block(left, 0, room.maxZ, doorLeft, ceilingY, room.maxZ + wall),
    block(doorRight, 0, room.maxZ, right, ceilingY, room.maxZ + wall),
    block(doorLeft, door.height, room.maxZ, doorRight, ceilingY, room.maxZ + wall),
    // The camera never passes the doorway, open or shut, so a chase camera stays on the
    // avatar's side of the wall; walkers still cross an open door.
    block(doorLeft, 0, room.maxZ + wall / 2 - 0.02, doorRight, door.height, room.maxZ + wall / 2 + 0.02),
    // Outside, the shop front continues up through the building's upper floors.
    ...(layout.indoor!.outdoor ? [block(left, ceilingY, room.maxZ, right, layout.indoor!.outdoor.buildingHeight, room.maxZ + wall)] : []),
    new Box3(new Vector3(left, ceilingY - pad, room.minZ - wall), new Vector3(right, ceilingY + 0.5, room.maxZ + wall)),
    ...furniture.map(item => obstacle(item.x, item.z, item.width, item.depth, item.height)),
    ...tables.map(table => obstacle(table.x, table.z, tableWidth(table), tableDepth(table), tableHeight(table), 0.06)),
    obstacle(board.x, board.z, board.width + 0.25, 0.55, board.centerY + board.height / 2),
  ];
}

function cameraObstacles(layout: StadiumLayout) {
  if (layout.indoor) return { stands: [], obstructions: indoorObstacles(layout) };
  const { tunnel: TUNNEL, board: BOARD, cheerStands: CHEER_STANDS, kiosk: KIOSK,
    stand: STAND, trees: TREES, benches: BENCHES, seats: SEATS } = layout;
  const wallCenter = TUNNEL.width / 2 - TUNNEL.wall / 2;
  const wallZ = (TUNNEL.frontZ + TUNNEL.backZ) / 2;
  const wallDepth = TUNNEL.backZ - TUNNEL.frontZ;
  // A seated viewer is inside the stand footprint. Check the actual rows at their
  // individual heights rather than trapping the camera inside one tall bounding box.
  const stands = (layout.terraces ? [] : [...CHEER_STANDS.map(s => ({ ...s, height: 1.5 })), { ...STAND, height: 2.05 }]).filter(s => s.width > 0 && s.depth > 0).map(s => {
    const inside = (p: Seat) => Math.abs(p.x - s.x) < s.width / 2 && Math.abs(p.z - s.z) < s.depth / 2;
    const rows = new Map<number, number>();
    for (const seat of SEATS.filter(inside)) rows.set(seat.z, seat.y);
    return {
      inside, block: obstacle(s.x, s.z, s.width, s.depth, s.height),
      rows: [...rows].map(([z, y]) => obstacle(s.x, z, s.width, s.depth / rows.size, y + 0.39, 0.1)),
    };
  });
  const screenPad = BOARD.mount === 'suspended' ? 2.65 : 0.4;
  const screenTopPad = BOARD.mount === 'suspended' ? 1.8 : 0.3;
  const screen = BOARD.depth ? [
    new Box3(
      new Vector3(BOARD.x - BOARD.width / 2 - screenPad, (BOARD.undersideClearance ?? BOARD.centerY - BOARD.height / 2) - 0.3, BOARD.z - BOARD.depth / 2 - screenPad),
      new Vector3(BOARD.x + BOARD.width / 2 + screenPad, BOARD.centerY + BOARD.height / 2 + screenTopPad, BOARD.z + BOARD.depth / 2 + screenPad),
    ),
    ...(BOARD.mount === 'suspended' ? [] : [-1, 1].flatMap(sx => [-1, 1].map(sz => obstacle(
      BOARD.x + sx * (BOARD.width / 2 - (BOARD.supportInset ?? 1)),
      BOARD.z + sz * (BOARD.depth! / 2 - (BOARD.supportInset ?? 1)),
      BOARD.supportWidth ?? 0.9, BOARD.supportWidth ?? 0.9, BOARD.centerY - BOARD.height / 2,
    )))),
  ] : [obstacle(BOARD.x, BOARD.z, BOARD.width + 0.25, 0.55, BOARD.centerY + BOARD.height / 2)];
  const field = layout.field;
  const bowl = field && !layout.terraces ? [
    obstacle(field.centerX, field.farZ - 5, field.width + 16, 1, 42),
    ...[-1, 1].map(side => obstacle(field.centerX + side * (field.width / 2 + 5), field.centerZ,
      1, field.length + 10, 42)),
    ...[-1, 1].map(side => obstacle(field.centerX + side * 27, 4, 27, 1, 18)),
  ] : [];
  const obstructions = [
    obstacle(TUNNEL.x - wallCenter, wallZ, TUNNEL.wall, wallDepth, TUNNEL.ceiling, 0.20),
    obstacle(TUNNEL.x + wallCenter, wallZ, TUNNEL.wall, wallDepth, TUNNEL.ceiling, 0.20),
    ...(layout.gatePosts ?? []).map(post => obstacle(post.x, post.z, post.width, post.depth, 4.3, 0.20)),
    new Box3(
      new Vector3(TUNNEL.x - TUNNEL.width / 2 - 0.15, TUNNEL.ceiling - 0.16, TUNNEL.frontZ - 0.15),
      new Vector3(TUNNEL.x + TUNNEL.width / 2 + 0.15, TUNNEL.ceiling + 0.65, TUNNEL.backZ + 0.15),
    ),
    // Club grounds hang the tunnel sign's header board under the ceiling at the pitch end.
    ...(layout.field ? [tunnelGateSign(layout).board].map(board => new Box3(
      new Vector3(board.x - board.width / 2 - 0.15, board.bottom - 0.16, board.z - board.depth / 2 - 0.15),
      new Vector3(board.x + board.width / 2 + 0.15, TUNNEL.ceiling, board.z + board.depth / 2 + 0.15),
    )) : []),
    ...BENCHES.map(([x, z]) => obstacle(x, z, 1.85, 0.65, 0.97)),
    obstacle(KIOSK.x, KIOSK.z, KIOSK.width, KIOSK.depth + 0.75, 2.9),
    ...[...layout.cityDistrict?.buildings ?? [], ...layout.cityDistrict?.barriers ?? [], ...layout.entranceBuildings ?? [],
      ...layout.cityDistrict ? [layout.cityDistrict.pubDoor] : []]
      .map(part => obstacle(part.x, part.z, part.width, part.depth, part.height)),
    ...(layout.cityDistrict?.buildings ?? []).map(building => {
      const canopy = districtCanopy(building, layout.cityDistrict!.square.x);
      const sine = Math.abs(Math.sin(canopy.roll)), cosine = Math.abs(Math.cos(canopy.roll));
      const halfX = (canopy.width * cosine + canopy.height * sine) / 2 + 0.12;
      const halfY = (canopy.width * sine + canopy.height * cosine) / 2 + 0.12;
      return new Box3(
        new Vector3(canopy.x - halfX, canopy.y - halfY, canopy.z - canopy.depth / 2 - 0.12),
        new Vector3(canopy.x + halfX, canopy.y + halfY, canopy.z + canopy.depth / 2 + 0.12),
      );
    }),
    ...screen, ...bowl,
    ...(layout.goals ?? []).flatMap(goal => [
      ...goalObstacles(goal).map(([x, z, hw, hd]) => obstacle(x, z, hw * 2, hd * 2, goal.height + PITCH_SURFACE_Y + 0.12, 0.06)),
      new Box3(new Vector3(goal.x - goal.width / 2 - 0.12, goal.height + PITCH_SURFACE_Y - 0.12, Math.min(goal.z, goal.z + goal.direction * goal.depth) - 0.06),
        new Vector3(goal.x + goal.width / 2 + 0.12, goal.height + PITCH_SURFACE_Y + 0.18, Math.max(goal.z, goal.z + goal.direction * goal.depth) + 0.06)),
    ]),
    ...TREES.map(([x, z, scale]) => obstacle(x, z, scale * 1.25, scale * 1.25, scale * 3.2)),
  ];
  return { stands, obstructions };
}

export function CameraRig({ pose, joined, overview, firstPerson, watching, orbitHeading, seat, jumpAt, serverNow,
  touchSensitivity, boardLookRequest, stadium }: {
  pose: RefObject<Pose>; joined: boolean; overview: boolean; firstPerson: boolean; watching: boolean;
  orbitHeading: RefObject<number | null>; seat?: Seat; jumpAt: number | null; serverNow: () => number;
  touchSensitivity: number; boardLookRequest: number; stadium: StadiumDefinition;
}) {
  const layout = stadium.layout;
  const legacy = stadium.id === 'north-end';
  const { stands, obstructions } = useMemo(() => cameraObstacles(layout), [layout]);
  // Lower corner seating is solid for the camera too, but not part of the overview framing.
  const cornerObstructions = useMemo(() => getCornerCameraObstructions(stadium).map(part => new Box3(
    new Vector3(part.x - part.width / 2, part.y - part.height / 2, part.z - part.depth / 2),
    new Vector3(part.x + part.width / 2, part.y + part.height / 2, part.z + part.depth / 2),
  )), [stadium]);
  const decorativeObstructions = useMemo(() => getDecorativeCameraObstructions(stadium).map(part => new Box3(
    new Vector3(part.x - part.width / 2, part.y - part.height / 2, part.z - part.depth / 2),
    new Vector3(part.x + part.width / 2, part.y + part.height / 2, part.z + part.depth / 2),
  )), [stadium]);
  const visualBounds = useMemo(() => {
    if (!decorativeObstructions.length || !layout.field) return null;
    const bounds = new Box3(
      new Vector3(layout.worldLimits.minX, 0, layout.worldLimits.minZ),
      new Vector3(layout.worldLimits.maxX, 1, 22),
    );
    for (const box of decorativeObstructions) bounds.union(box);
    const corners = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].map(z => new Vector3(
      x < 0 ? bounds.min.x : bounds.max.x, y < 0 ? bounds.min.y : bounds.max.y, z < 0 ? bounds.min.z : bounds.max.z,
    ))));
    return { center: bounds.getCenter(new Vector3()), corners };
  }, [layout, decorativeObstructions]);
  // A venue overview frames the whole room, walls included, from its own offset.
  const venueBounds = useMemo(() => {
    if (!layout.indoor || !layout.overview) return null;
    // World limits cover the room and any outdoor area such as the chicken shop's alley.
    const { ceilingY } = layout.indoor, { focus, offset } = layout.overview, limits = layout.worldLimits;
    const corners = [limits.minX, limits.maxX].flatMap(x => [0, ceilingY].flatMap(y =>
      [limits.minZ, limits.maxZ].map(z => new Vector3(x, y, z))));
    return { center: new Vector3(focus.x, focus.y, focus.z), offset: new Vector3(offset.x, offset.y, offset.z), corners };
  }, [layout]);
  const chairBacks = useMemo(() => new SpatialGrid(layout.terraces || layout.indoor ? layout.seats.map(chair => {
    const sideways = Math.abs(Math.sin(chair.yaw)) > 0.5;
    const x = chair.x - Math.sin(chair.yaw) * 0.20;
    const z = chair.z - Math.cos(chair.yaw) * 0.20;
    const width = sideways ? 0.15 : 0.70, depth = sideways ? 0.70 : 0.15;
    return { x, z, bounds: new Box3(
      new Vector3(x - width / 2, chair.y - 0.08, z - depth / 2),
      new Vector3(x + width / 2, chair.y + 0.52, z + depth / 2),
    ) };
  }) : []), [layout]);
  const boardCenter = useMemo(() => screenCenter(layout, seat?.x ?? layout.tunnel.x,
    seat?.z ?? layout.tunnel.frontZ, new Vector3()), [layout, seat]);
  const overviewOffset = useMemo(() => legacy ? new Vector3(13, 17, 22) : new Vector3(100, 118, 142), [legacy]);
  const follow = joined && !overview;
  const eyes = follow && firstPerson;
  const closePreview = !joined && overview;
  const mode = eyes ? 'first-person' : follow ? 'follow' : closePreview ? 'preview-detail' : 'overview';
  const invalidate = useThree(s => s.invalidate);
  const get = useThree(s => s.get);
  const set = useThree(s => s.set);
  const canvas = useThree(s => s.gl.domElement);
  const barriers = useMemo(() => [
    ...obstructions,
    ...decorativeObstructions,
    ...cornerObstructions,
    ...(layout.cityDistrict ? [
      // Canopy edges and bunting reach a little past each footprint; the truck's awning is overhead only.
      ...PLAZA_STALLS.map(stall => obstacle(stall.x, stall.z, stall.width, stall.depth, stall.height + 0.3, 0.35)),
      awningBox()] : []),
    ...stands.flatMap(stand => seat && stand.inside(seat) ? stand.rows : [stand.block]),
  ], [seat, stands, obstructions, decorativeObstructions, cornerObstructions, layout.cityDistrict]);
  const rig = useRef({
    mode: '', heading: Math.PI, pitch: 0, elevation: defaultElevation, distance: armLength, lastSample: -Infinity,
    desiredZoom: 1, zoom: 1, boardDistance: 0, floor: { y: Number.NaN, velocity: 0 },
    target: new Vector3(), hit: new Vector3(), projected: new Vector3(), ray: new Ray(),
  });
  // Returning to third person restores the chase camera. Focus viewing keeps the chosen angle.
  useLayoutEffect(() => {
    orbitHeading.current = null;
    rig.current.elevation = defaultElevation;
    rig.current.pitch = 0;
    rig.current.boardDistance = 0;
    return () => { orbitHeading.current = null; };
  }, [follow, eyes, orbitHeading]);
  useLayoutEffect(() => { rig.current.boardDistance = 0; }, [seat]);
  const lastBoardLook = useRef(boardLookRequest);
  useLayoutEffect(() => {
    if (lastBoardLook.current === boardLookRequest) return;
    lastBoardLook.current = boardLookRequest;
    if (!seat || !follow || watching) return;
    const dx = boardCenter.x - seat.x, dz = boardCenter.z - seat.z;
    const distance = Math.hypot(dx, dz);
    orbitHeading.current = Math.atan2(dx, dz);
    if (eyes) {
      rig.current.pitch = Math.atan2(boardCenter.y - avatarEyeY(seat, null, serverNow), distance);
    } else {
      rig.current.elevation = defaultElevation;
      rig.current.boardDistance = distance;
    }
  }, [boardLookRequest, seat, follow, watching, eyes, orbitHeading, serverNow, boardCenter]);
  usePointerLook(canvas, follow && !watching, (dx, dy, pointerType) => {
    const rigState = rig.current;
    const rate = sensitivity * (pointerType === 'touch' ? touchSensitivity : 1);
    const heading = (orbitHeading.current ?? rigState.heading) - dx * rate;
    orbitHeading.current = Math.atan2(Math.sin(heading), Math.cos(heading));
    if (eyes) rigState.pitch = MathUtils.clamp(rigState.pitch - dy * rate, -1.35, 1.35);
    else rigState.elevation = MathUtils.clamp(rigState.elevation + dy * rate, -0.28, 1.04);
  });
  useEffect(() => {
    if (watching) return;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.deltaY === 0) return;
      event.preventDefault();
      if (eyes) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
      const pixels = MathUtils.clamp(event.deltaY * unit, -800, 800);
      const state = rig.current;
      state.desiredZoom = MathUtils.clamp(state.desiredZoom * Math.exp(-pixels * 0.002), minZoom, maxZoom);
      invalidate();
    }
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => canvas.removeEventListener('wheel', wheel);
  }, [canvas, watching, eyes, invalidate]);
  useLayoutEffect(() => {
    if (!follow) return;
    const { camera: overview, size } = get();
    const chase = new PerspectiveCamera(58, size.width / size.height, 0.06, legacy ? 140 : 550);
    set({ camera: chase });
    return () => { set({ camera: overview }); };
  }, [follow, get, set, legacy]);
  useEffect(() => { invalidate(); }, [mode, invalidate]);

  useFrame(({ camera, size, gl, clock }, dt) => {
    const state = rig.current;
    const switched = state.mode !== mode;
    const blend = switched ? 1 : 1 - Math.exp(-8 * dt);
    const target = state.target;
    state.zoom = MathUtils.lerp(state.zoom, state.desiredZoom, blend);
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
      // Stair treads raise the ground a step at a time; the camera climbs their average slope.
      if (switched) state.floor.y = Number.NaN;
      const floorY = followFloor(state.floor, groundHeight(player.x, player.z, layout), dt);
      // Strafing and backing up move the avatar without turning its first-person view.
      if (eyes && orbitHeading.current === null) {
        orbitHeading.current = switched && state.mode === 'follow' ? state.heading : player.yaw;
      }
      if (orbitHeading.current === null) {
        const angle = player.yaw - state.heading;
        state.heading += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
      } else {
        state.heading = orbitHeading.current;
      }
      const forwardX = Math.sin(state.heading), forwardZ = Math.cos(state.heading);
      if (eyes) {
        camera.position.set(player.x, avatarEyeY(seat, jumpAt, serverNow, floorY), player.z);
        const horizontal = Math.cos(state.pitch);
        target.set(forwardX * horizontal, Math.sin(state.pitch), forwardZ * horizontal).add(camera.position);
      } else {
        const seatOffset = seat ? seat.y - 0.53 : floorY;
        const anchor = state.ray.origin.set(player.x, 1.69 + seatOffset, player.z);
        const horizontal = Math.cos(state.elevation);
        const behind = state.ray.direction.set(-forwardX * horizontal, Math.sin(state.elevation), -forwardZ * horizontal);
        const requestedDistance = armLength * (layout.indoor?.cameraArm ?? 1) / state.zoom;
        let clearance = behind.y < 0 ? (anchor.y - 0.35) / -behind.y : Infinity;
        for (const bounds of barriers) {
          if (bounds.containsPoint(anchor)) { clearance = 0; break; }
          if (state.ray.intersectBox(bounds, state.hit)) {
            clearance = Math.min(clearance, Math.max(0, anchor.distanceTo(state.hit) - 0.05));
          }
        }
        // Higher rows can put a chair back directly in the chase camera's path.
        // Query nearby cells before the original distance and ray tests.
        const reachSquared = (requestedDistance + 1) ** 2;
        chairBacks.forEachNearby(player.x, player.z, requestedDistance + 1, chair => {
          if ((chair.x - player.x) ** 2 + (chair.z - player.z) ** 2 > reachSquared) return;
          if (state.ray.intersectBox(chair.bounds, state.hit)) {
            clearance = Math.min(clearance, Math.max(0, anchor.distanceTo(state.hit) - 0.12));
          }
        });
        // Follow the actual treads instead of treating a walkable stand as a tall wall.
        // Sampling also stops the camera from dipping through a higher row behind us.
        if (layout.terraces) {
          for (let d = 0.12; d <= Math.min(requestedDistance, clearance); d += 0.12) {
            state.hit.copy(anchor).addScaledVector(behind, d);
            if (state.hit.y < groundHeight(state.hit.x, state.hit.z, layout) + 0.28) {
              clearance = Math.max(0, d - 0.12);
              break;
            }
          }
        }
        // Pull in immediately before a wall. When space opens, extend the arm gradually.
        state.distance = Math.min(clearance, MathUtils.lerp(state.distance, Math.min(requestedDistance, clearance), blend));
        const d = state.distance;
        const compressed = 1 - MathUtils.smoothstep(Math.min(clearance, requestedDistance) / requestedDistance, 0.28 / armLength, 1);
        camera.position.copy(anchor).addScaledVector(behind, d);
        // Leave headroom under the tunnel ceiling when the shortened arm lifts the view.
        const lift = Math.min(1.14 * compressed, Math.max(0, 2.83 + seatOffset - camera.position.y));
        camera.position.y += lift;
        // The board becomes the orbit's reference point. A subsequent drag offsets it
        // normally, and the same collision-safe camera arm remains behind the avatar.
        // Indoors the look point sits lower, so the view shows the room rather than the ceiling.
        const ahead = state.boardDistance || 1.55 * (1 - compressed);
        const targetY = state.boardDistance
          ? boardCenter.y - Math.tan(state.elevation - defaultElevation) * ahead
          : (layout.indoor ? 2.05 : 2.72) + seatOffset - 1.63 * compressed;
        target.set(player.x + forwardX * ahead, targetY, player.z + forwardZ * ahead);
      }
      camera.lookAt(target);
    } else if (!follow && camera instanceof OrthographicCamera) {
      // The overview follows the district being explored; the stadium view stays
      // unchanged for spectators and the original entry/preview flow.
      const district = joined && pose.current.z > layout.tunnel.backZ
        && layout.cityDistrict && insideCityDistrict(layout.cityDistrict, pose.current.x, pose.current.z) ? layout.cityDistrict : undefined;
      // Venues always frame their room; stadiums keep the district, preview and bowl views.
      const venue = venueBounds;
      const fitVisual = venue ?? (!district && !closePreview ? visualBounds : null);
      const focusX = fitVisual ? fitVisual.center.x : closePreview ? layout.tunnel.x : legacy ? 0.55 : layout.tunnel.x;
      const focusZ = district ? district.square.z + 5 : fitVisual ? fitVisual.center.z : closePreview ? 4.15 : legacy ? 1.55 : -15 - stadium.pitch.length / 2;
      target.x = MathUtils.lerp(target.x, focusX, blend);
      target.y = MathUtils.lerp(target.y, district ? 5 : fitVisual ? fitVisual.center.y : legacy || closePreview ? 0.68 : 8, blend);
      target.z = MathUtils.lerp(target.z, focusZ, blend);
      camera.position.copy(target).add(venue ? venue.offset : district ? state.hit.set(70, 88, 95) : closePreview ? state.hit.set(13, 17, 22) : overviewOffset);
      camera.lookAt(target);
      // The canvas may have been resized or taken fullscreen using the chase camera.
      if (switched) {
        camera.left = -size.width / 2; camera.right = size.width / 2;
        camera.top = size.height / 2; camera.bottom = -size.height / 2;
      }
      let width = district ? 113 : closePreview ? 20.5 : legacy ? 31.8 : stadium.pitch.width + 120;
      let height = district ? 102 : closePreview ? 14.8 : legacy ? 21.8 : stadium.pitch.length + 75;
      // Decorative tiers extend beyond walking bounds. Fit their projected corners,
      // without enlarging the area in which a player is allowed to walk.
      if (fitVisual) {
        const inverse = camera.quaternion.clone().invert();
        let extentX = 0, extentY = 0;
        for (const corner of fitVisual.corners) {
          state.projected.copy(corner).sub(target).applyQuaternion(inverse);
          extentX = Math.max(extentX, Math.abs(state.projected.x));
          extentY = Math.max(extentY, Math.abs(state.projected.y));
        }
        const margin = venue ? 2 : 12;
        width = extentX * 2 + margin; height = extentY * 2 + margin;
      }
      const zoom = state.zoom * Math.min(size.width / width, size.height / height);
      camera.zoom = MathUtils.lerp(camera.zoom, zoom, blend);
      camera.updateProjectionMatrix();
      if (Math.abs(camera.zoom - zoom) + Math.abs(target.x - focusX) + Math.abs(target.z - focusZ) + Math.abs(state.zoom - state.desiredZoom) > 0.005) invalidate();
    } else {
      return;
    }
    state.mode = mode;
    if (switched || clock.elapsedTime - state.lastSample > 0.1) {
      camera.updateMatrixWorld();
      const board = screenCenter(layout, camera.position.x, camera.position.z, state.projected).project(camera);
      const data = gl.domElement.dataset;
      data.cameraMode = mode;
      data.cameraKind = follow ? 'perspective' : 'orthographic';
      data.cameraX = camera.position.x.toFixed(3);
      data.cameraY = camera.position.y.toFixed(3);
      data.cameraZ = camera.position.z.toFixed(3);
      data.cameraQuaternion = camera.quaternion.toArray().map(value => value.toFixed(6)).join(',');
      data.cameraFov = camera instanceof PerspectiveCamera ? String(camera.fov) : '';
      data.boardX = board.x.toFixed(3);
      data.boardY = board.y.toFixed(3);
      data.boardVisible = String(Math.abs(board.x) <= 1 && Math.abs(board.y) <= 1 && Math.abs(board.z) <= 1);
      state.lastSample = clock.elapsedTime;
    }
  }, -1);

  return null;
}
