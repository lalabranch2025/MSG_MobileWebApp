import { Matrix4, type Camera, type OrthographicCamera, type PerspectiveCamera } from 'three'

/** CSS pixel size of the player while it sits on a jumbotron face (720p keeps the stream sharp). */
export const SCREEN_PIXELS = { width: 1280, height: 720 } as const

export interface ScreenLayerHandle {
  /** Clips the projected player to the stage. */
  view: HTMLDivElement
  /** Carries the camera projection, like CSS3DRenderer's camera element. */
  camera: HTMLDivElement
  /** The player itself, placed on the face. */
  frame: HTMLDivElement
}

const epsilon = (value: number) => Math.abs(value) < 1e-10 ? 0 : value

function cameraMatrix({ elements: e }: Matrix4) {
  return `matrix3d(${[e[0], -e[1], e[2], e[3], e[4], -e[5], e[6], e[7], e[8], -e[9], e[10], e[11], e[12], -e[13], e[14], e[15]].map(epsilon).join(',')})`
}

function objectMatrix({ elements: e }: Matrix4) {
  return `translate(-50%,-50%)matrix3d(${[e[0], e[1], e[2], e[3], -e[4], -e[5], -e[6], -e[7], e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15]].map(epsilon).join(',')})`
}

const placed = new Matrix4(), scale = new Matrix4()

/**
 * Projects the DOM player onto a plane mesh with the same maths as three's CSS3DRenderer,
 * for both the orthographic overview and the perspective follow camera. The WebGL canvas
 * sits above this layer and is cut open only where the face is visible, so avatars and
 * structures in front of the screen still hide the picture.
 */
export function placeScreen(layer: ScreenLayerHandle, camera: Camera, width: number, height: number,
  faceMatrix: Matrix4, faceWidth: number, faceHeight: number) {
  const ortho = (camera as OrthographicCamera).isOrthographicCamera
  if (!ortho && !(camera as PerspectiveCamera).isPerspectiveCamera) return
  const halfWidth = width / 2, halfHeight = height / 2
  const fov = camera.projectionMatrix.elements[5] * halfHeight
  let projection: string
  if (ortho) {
    const { left, right, top, bottom } = camera as OrthographicCamera
    projection = `scale(${fov})translate(${epsilon(-(right + left) / 2)}px,${epsilon((top + bottom) / 2)}px)`
  } else {
    projection = `perspective(${fov}px)translateZ(${fov}px)`
  }
  layer.camera.style.width = width + 'px'
  layer.camera.style.height = height + 'px'
  layer.camera.style.transform = projection + cameraMatrix(camera.matrixWorldInverse) + `translate(${halfWidth}px,${halfHeight}px)`
  placed.copy(faceMatrix).multiply(scale.makeScale(faceWidth / SCREEN_PIXELS.width, faceHeight / SCREEN_PIXELS.height, 1))
  layer.frame.style.transform = objectMatrix(placed)
}
