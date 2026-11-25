import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { actorPosition, chairOnScreen, lookAt, walkToPoint } from './world-helpers'

// Shared by the pub map and pub activity scenarios.
export const venue = getStadium('corner-flag')
export const layout = venue.layout
export const spec = layout.indoor!
const screenshots = resolve('.cache/pub')

export async function enter(page: Page, name: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) {
    await page.getByRole('radio', { name: /The Corner Flag/ }).check()
    await page.getByRole('radio', { name: /아스널 vs 토트넘/ }).check()
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(venue.name)
  await expect(page.locator('.venue')).toHaveText(venue.tagline!)
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveText(name)
  await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', venue.id)
  await expect(page.locator('video')).toHaveAttribute('src', '/media/emirates-demo.mp4')
  return actor
}

// Swing the chase camera with a real mouse drag (0.006 rad per pixel).
export async function turnCamera(page: Page, radians: number) {
  const box = (await page.locator('canvas').boundingBox())!
  const total = radians / 0.006, portions = Math.ceil(Math.abs(total) / (box.width * 0.3))
  const x = box.x + box.width / 2, y = box.y + box.height * 0.42
  for (let i = 0; i < portions; i++) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    try { await page.mouse.move(x - total / portions, y, { steps: 3 }) } finally { await page.mouse.up() }
  }
}

export async function screenshot(page: Page, filename: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, filename) })
}

export async function cameraInside(page: Page) {
  const canvas = page.locator('canvas')
  const [x, y, z] = await Promise.all(['data-camera-x', 'data-camera-y', 'data-camera-z'].map(async name => Number(await canvas.getAttribute(name))))
  const { room, ceilingY } = spec
  return x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ && y > 0.3 && y < ceilingY
}

// Walk in first person to a point beside a table and click its nearest free chair.
export async function sitAt(page: Page, actor: Locator, tableId: string, from: { x: number; z: number }, route: { x: number; z: number }[] = [], taken: string[] = []) {
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  for (const point of [...route, from]) await walkToPoint(page, actor, point)
  const here = await actorPosition(actor)
  const seat = layout.seats.filter(chair => chair.tableId === tableId && !taken.includes(chair.id))
    .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0]
  await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
  const target = await chairOnScreen(page, seat)
  await page.mouse.click(target.x, target.y)
  await expect(actor).toHaveAttribute('data-seat-id', seat.id)
  await expect(page.locator('.world-card > .preview-tag')).toHaveText(seat.label)
  return seat
}

