import { expect, type Locator, type Page } from '@playwright/test'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { Seat } from '../shared/seats'

export async function actorPosition(actor: Locator) {
  return actor.evaluate(el => ({
    x: Number((el as HTMLElement).dataset.x), y: Number((el as HTMLElement).dataset.y),
    z: Number((el as HTMLElement).dataset.z),
  }))
}

export async function cameraFor(page: Page) {
  const canvas = page.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('경기장 캔버스를 찾을 수 없습니다.')
  const measured = await canvas.evaluate(el => ({
    x: Number(el.dataset.cameraX), y: Number(el.dataset.cameraY), z: Number(el.dataset.cameraZ),
    fov: Number(el.dataset.cameraFov), quaternion: el.dataset.cameraQuaternion?.split(',').map(Number),
  }))
  expect(measured.quaternion).toHaveLength(4)
  const camera = new PerspectiveCamera(measured.fov, box.width / box.height, 0.06, 550)
  camera.position.set(measured.x, measured.y, measured.z)
  camera.quaternion.fromArray(measured.quaternion!)
  camera.updateMatrixWorld()
  return { box, camera }
}

// Use only actual pointer input. Camera diagnostics measure rendered state; they never set it.
export async function lookAt(page: Page, target: { x: number; y: number; z: number }) {
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
  const { camera, box } = await cameraFor(page)
  const direction = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
  const wanted = new Vector3(target.x, target.y, target.z).sub(camera.position).normalize()
  const yaw = Math.atan2(wanted.x, wanted.z) - Math.atan2(direction.x, direction.z)
  const dx = -Math.atan2(Math.sin(yaw), Math.cos(yaw)) / 0.006
  const dy = -(Math.asin(wanted.y) - Math.asin(direction.y)) / 0.006
  if (Math.hypot(dx, dy) < 3) return
  const portions = Math.max(1, Math.ceil(Math.abs(dx) / (box.width * 0.3)), Math.ceil(Math.abs(dy) / (box.height * 0.22)))
  const x = box.x + box.width * 0.5, y = box.y + box.height * 0.42
  for (let i = 0; i < portions; i++) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    try { await page.mouse.move(x + dx / portions, y + dy / portions, { steps: 3 }) }
    finally { await page.mouse.up() }
  }
  await expect.poll(async () => {
    const measured = await page.locator('canvas').getAttribute('data-camera-quaternion')
    const actual = new Vector3(0, 0, -1).applyQuaternion(new Quaternion().fromArray(measured!.split(',').map(Number)))
    return actual.dot(wanted)
  }).toBeGreaterThan(0.999)
}

export async function chairOnScreen(page: Page, seat: Seat) {
  const { camera, box } = await cameraFor(page)
  const ndc = new Vector3(seat.x - Math.sin(seat.yaw) * 0.20, seat.y + 0.20,
    seat.z - Math.cos(seat.yaw) * 0.20).project(camera)
  const x = box.x + (ndc.x + 1) * box.width / 2, y = box.y + (1 - ndc.y) * box.height / 2
  expect(await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.tagName, { x, y })).toBe('CANVAS')
  return { x, y }
}
