import { MathUtils, PerspectiveCamera, type Camera, type Scene, type WebGLRenderer } from 'three';
import type { Player, Pose } from '../../../shared/protocol';
import { MEMORY_SPOT, PHOTO_GROUP_RADIUS } from '../../../shared/matchdayPlaces';
import type { PortraitPose } from '../player/Avatar';
import type { WaterfrontPhoto } from '../matchday/photographer';

// Match the photograph window of the printable ticket on desktop and portrait phones.
const WIDTH = 1040, HEIGHT = 585;

/** The front row stands beside the quay sign, facing the photographer with water behind them. */
export function frameWaterfrontParty(count: number, quayX: number) {
  const columns = Math.min(count, Math.max(6, Math.ceil(Math.sqrt(count * 2))));
  const rows = Math.ceil(count / columns), spacing = 1.08;
  const right = MEMORY_SPOT.x + (columns - 1) * spacing;
  const centre = (MEMORY_SPOT.x + right) / 2;
  const cameraX = 0.7 * centre + 0.3 * quayX;
  const camera = new PerspectiveCamera(42, WIDTH / HEIGHT, 0.1, 550);
  const slope = Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const frontZ = MEMORY_SPOT.z + 1.2 - (rows - 1) * 1.35;
  // Keep both ends of the 5.3m rail sign and each bear's silhouette within the frame.
  const distance = Math.max(4.3, (right + 0.85 - cameraX) / slope,
    (cameraX - quayX + 3) / slope - (64.88 - frontZ));
  camera.position.set(cameraX, 1.6 + (rows - 1) * 1.25, frontZ - distance);
  camera.lookAt(cameraX, 1.35, frontZ + (rows - 1) * 0.65);
  camera.updateMatrixWorld();
  const poses: Pose[] = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns), inRow = Math.min(columns, count - row * columns);
    const x = centre + (index % columns - (inRow - 1) / 2) * spacing + (row % 2) * spacing / 2;
    const z = frontZ + row * 1.35;
    return { x, z, yaw: Math.atan2(camera.position.x - x, camera.position.z - z) };
  });
  return { camera, poses };
}

export async function photographWaterfront(gl: WebGLRenderer, scene: Scene, originalCamera: Camera,
  players: readonly Player[], self: Player, group: boolean, quayX: number, avatarPoses: Map<string, PortraitPose>,
): Promise<WaterfrontPhoto | null> {
  const inPhotoArea = (player: Player) => Math.hypot(player.x - MEMORY_SPOT.x, player.z - MEMORY_SPOT.z) <= PHOTO_GROUP_RADIUS;
  if (!inPhotoArea(self)) return null;
  const party = [self, ...players.filter(player => group && player.id !== self.id && inPhotoArea(player))];
  if (!party.every(player => avatarPoses.has(player.id))) return null;
  const { camera, poses } = frameWaterfrontParty(party.length, quayX);
  const places = new Map(party.map((player, index) => [player.id, poses[index]]));
  const print = document.createElement('canvas');
  print.width = WIDTH; print.height = HEIGHT;
  const context = print.getContext('2d');
  if (!context || gl.getContext().isContextLost()) return null;
  const restore: Array<() => void> = [];
  try {
    for (const [id, poseAvatar] of avatarPoses) restore.push(poseAvatar(places.get(id)));
    for (const name of ['city-npcs', 'matchday-place-markers']) {
      const object = scene.getObjectByName(name);
      if (!object) continue;
      const visible = object.visible;
      object.visible = false;
      restore.push(() => { object.visible = visible; });
    }
    // The framebuffer maps the photo camera's full projection to the existing canvas. Copying
    // it into a 16:9 print gives that projection its native aspect, even on a tall phone.
    gl.render(scene, camera);
    context.drawImage(gl.domElement, 0, 0, WIDTH, HEIGHT);
  } catch {
    return null;
  } finally {
    for (const reset of restore.reverse()) reset();
    gl.render(scene, originalCamera);
  }
  const photo = await new Promise<Blob | null>(resolve => print.toBlob(resolve, 'image/png'));
  const participants = party.map(({ participantId, nickname }) => ({ participantId, nickname }));
  return photo && { photo, participants };
}
