import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { actorPosition, chairOnScreen, lookAt, walkToPoint } from './world-helpers'

const venue = getStadium('corner-flag')
const layout = venue.layout
const spec = layout.indoor!
const screenshots = resolve('.cache/pub')

async function enter(page: Page, name: string, invite?: string) {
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
async function turnCamera(page: Page, radians: number) {
  const box = (await page.locator('canvas').boundingBox())!
  const total = radians / 0.006, portions = Math.ceil(Math.abs(total) / (box.width * 0.3))
  const x = box.x + box.width / 2, y = box.y + box.height * 0.42
  for (let i = 0; i < portions; i++) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    try { await page.mouse.move(x - total / portions, y, { steps: 3 }) } finally { await page.mouse.up() }
  }
}

async function screenshot(page: Page, filename: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, filename) })
}

async function cameraInside(page: Page) {
  const canvas = page.locator('canvas')
  const [x, y, z] = await Promise.all(['data-camera-x', 'data-camera-y', 'data-camera-z'].map(async name => Number(await canvas.getAttribute(name))))
  const { room, ceilingY } = spec
  return x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ && y > 0.3 && y < ceilingY
}

// Walk in first person to a point beside a table and click its nearest free chair.
async function sitAt(page: Page, actor: Locator, tableId: string, from: { x: number; z: number }, route: { x: number; z: number }[] = []) {
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  for (const point of [...route, from]) await walkToPoint(page, actor, point)
  const here = await actorPosition(actor)
  const seat = layout.seats.filter(chair => chair.tableId === tableId)
    .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0]
  await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
  const target = await chairOnScreen(page, seat)
  await page.mouse.click(target.x, target.y)
  await expect(actor).toHaveAttribute('data-seat-id', seat.id)
  await expect(page.locator('.world-card > .preview-tag')).toHaveText(seat.label)
  return seat
}

test('펍: 로비에서 고른 경기를 보며 바 스툴과 부스에 나눠 앉고, 다트 구역은 막히며, 거리로 나간다', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friendPage = await other.newPage()
    for (const tab of [page, friendPage]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '펍손님')
    const friend = await enter(friendPage, '부스친구', page.url())
    await expect(page.locator('.world-card > .preview-tag')).toHaveText(spec.defaultLabel)
    // Only the pub scene module loads for the invited friend.
    const loaded = await friendPage.evaluate(() => performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname)
      .filter(url => /\/(Anfield|Tottenham|OldTrafford|Emirates|ChickenShop|Pub|LegacyLounge)-[^/]+[.]js$/.test(url)))
    expect(loaded.filter(url => url.includes('/Pub-'))).toHaveLength(1)
    expect(loaded.filter(url => !url.includes('/Pub-'))).toHaveLength(0)
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
    await expect.poll(() => cameraInside(page)).toBe(true)
    await expect.poll(() => page.locator('video').evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    await screenshot(page, 'pub-entry.png')

    // The host takes a bar stool from the cross aisle; the friend takes a seat in the south booth.
    const stool = await sitAt(page, actor, 'bar', { x: 0, z: -5.3 })
    expect(stool.y).toBe(0.78)
    await lookAt(page, { x: layout.board.x, y: layout.board.centerY, z: layout.board.z })
    await expect(page.locator('canvas')).toHaveAttribute('data-board-visible', 'true')
    await screenshot(page, 'pub-bar-first-person.png')
    const benchSeat = await sitAt(friendPage, friend, 'b2', { x: -6.2, z: -4.2 }, [{ x: -0.4, z: -4.2 }])
    await expect(page.locator('[data-self="false"]').filter({ hasText: '부스친구' })).toHaveAttribute('data-seat-id', benchSeat.id)
    await expect(friendPage.locator('[data-self="false"]').filter({ hasText: '펍손님' })).toHaveAttribute('data-seat-id', stool.id)
    // A booth seat is a bench across from its partner; the pub has no table bell.
    await expect(friendPage.getByRole('button', { name: '주문', exact: true })).toHaveCount(0)
    await friendPage.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    await expect.poll(() => cameraInside(friendPage)).toBe(true)
    await screenshot(friendPage, 'pub-booth-third-person.png')

    await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    await expect(page.locator('canvas')).toHaveAttribute('data-board-visible', 'true')
    await expect(actor).toBeInViewport()
    await screenshot(page, 'pub-overview.png')

    // The friend stands, walks to the oche and cannot step into the darts lane.
    await friendPage.getByRole('button', { name: '일어서기', exact: true }).click()
    await expect(friend).not.toHaveAttribute('data-seat-id', benchSeat.id)
    await friendPage.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    const lane = spec.furniture.find(item => item.id === 'darts-lane')!
    for (const point of [{ x: -5.6, z: -5.3 }, { x: 5.2, z: -5.3 }, { x: 5.9, z: lane.z }]) await walkToPoint(friendPage, friend, point)
    await expect(friendPage.locator('.world-card > .preview-tag')).toHaveText('다트 앞')
    await lookAt(friendPage, { x: spec.room.maxX, y: 1.6, z: lane.z })
    await friendPage.keyboard.down('KeyW')
    await friendPage.waitForTimeout(1500)
    await friendPage.keyboard.up('KeyW')
    await expect.poll(async () => (await actorPosition(friend)).x).toBeLessThanOrEqual(lane.x - lane.width / 2 - 0.32)
    await screenshot(friendPage, 'pub-darts.png')

    // Out through the door to the street, then look back at the pub front.
    for (const point of [{ x: 5.2, z: -5.3 }, { x: 0, z: -5.3 }, { x: 0, z: 1.6 }]) await walkToPoint(friendPage, friend, point)
    await expect(friendPage.locator('.world-card > .preview-tag')).toHaveText(spec.outdoor!.label)
    await friendPage.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    await turnCamera(friendPage, Math.PI)
    await friendPage.waitForTimeout(600)
    await screenshot(friendPage, 'pub-street-front.png')
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('펍: 390px 화면에서 펍과 경기를 고르고 터치 스틱으로 바 앞까지 걷는다', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const errors: string[] = []
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '펍모바일')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const session = await context.newCDPSession(page)
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    await stick.scrollIntoViewIfNeeded()
    const box = (await stick.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    // Forward from the door runs straight up the aisle to the island bar.
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 28 }] })
    try {
      await expect.poll(async () => (await actorPosition(actor)).z, { timeout: 30_000, intervals: [50, 100] }).toBeLessThan(-5.2)
    } finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('바')
    await expect.poll(() => cameraInside(page)).toBe(true)
    await screenshot(page, 'pub-mobile-bar.png')
    await session.detach()
    expect(errors).toEqual([])
  } finally { await context.close() }
})
