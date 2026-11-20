import { expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { terracePoint } from '../shared/terraces'
import { actorPosition, chairOnScreen, lookAt } from './world-helpers'

async function walkTo(page: Page, actor: Locator, target: { x: number; z: number }) {
  const start = await actorPosition(actor)
  const length = Math.hypot(target.x - start.x, target.z - start.z)
  if (length < 0.3) return
  const eye = Number(await page.locator('canvas').getAttribute('data-camera-y'))
  await lookAt(page, { ...target, y: eye })
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => {
      const current = await actorPosition(actor)
      return ((current.x - start.x) * (target.x - start.x) + (current.z - start.z) * (target.z - start.z)) / length
    }, { intervals: [30, 50], timeout: 15_000 }).toBeGreaterThan(length - 0.35)
  } finally { await page.keyboard.up('KeyW') }
  await page.waitForTimeout(220)
  const end = await actorPosition(actor)
  expect(Math.hypot(end.x - target.x, end.z - target.z)).toBeLessThan(0.7)
}

for (const stadiumId of ['anfield', 'tottenham']) {
  test(`${stadiumId}: 관중석 계단을 오르고 고른 좌석에서 관람한 뒤 같은 높이의 통로로 돌아온다`, async ({ page, browser, baseURL }, info) => {
    const layout = getStadium(stadiumId).layout
    const terrace = layout.terraces!.find(item => item.id === 'near-left')!
    const column = Math.floor((terrace.columns - 1) / 2) - 2
    const row = 6
    const seat = layout.seatById.get(`bowl-${terrace.id}-${row}-${column}`)!
    const other = await browser.newContext({ baseURL })
    const errors: string[] = []
    try {
      page.on('pageerror', error => errors.push(error.message))
      await page.goto('/')
      await page.locator(`input[name="stadium"][value="${stadiumId}"]`).check()
      await page.getByLabel('닉네임', { exact: true }).fill('관중석산책팬')
      await page.getByRole('button', { name: '바로 관람', exact: true }).click()
      const actor = page.locator('[data-self="true"]')
      await expect(actor).toHaveAttribute('data-z', /\d/)
      const friend = await other.newPage()
      await friend.goto(page.url())
      await friend.getByLabel('닉네임', { exact: true }).fill('계단관찰팬')
      await friend.getByRole('button', { name: '바로 관람', exact: true }).click()
      const remote = friend.locator('[data-self="false"]').filter({ hasText: '관중석산책팬' })
      await expect(remote).toHaveAttribute('data-y', /\d/)
      await page.bringToFront()
      await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      const canvas = page.locator('canvas')
      await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
      const centreColumn = Math.floor((terrace.columns - 1) / 2)
      const aisle = (centreColumn - (terrace.columns - 1) / 2) * terrace.columnSpacing
      await walkTo(page, actor, terracePoint(terrace, aisle, -0.4))
      await walkTo(page, actor, terracePoint(terrace, aisle, row * terrace.rowDepth + 0.45))
      const standing = await actorPosition(actor)
      expect(standing.y).toBeGreaterThan(4.8)
      await expect.poll(async () => Math.abs((await actorPosition(remote)).y - standing.y)).toBeLessThan(0.2)
      expect(Number(await canvas.getAttribute('data-camera-y'))).toBeGreaterThan(standing.y + 1.3)
      await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
      const chair = await chairOnScreen(page, seat)
      await page.mouse.click(chair.x, chair.y)
      await expect(actor).toHaveAttribute('data-seat-id', seat.id)
      await expect(remote).toHaveAttribute('data-seat-id', seat.id)
      await expect.poll(async () => (await actorPosition(actor)).y).toBeCloseTo(seat.y - 0.4, 2)
      await page.getByRole('button', { name: '전광판 바라보기', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-board-visible', 'true')
      await expect.poll(() => canvas.evaluate(el => Math.hypot(Number(el.dataset.boardX), Number(el.dataset.boardY)))).toBeLessThan(0.02)
      await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
      await page.getByRole('button', { name: '전광판 바라보기', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
      await expect(canvas).toHaveAttribute('data-board-visible', 'true')
      const cameraPosition = () => canvas.evaluate(el => ({
        x: Number(el.dataset.cameraX), y: Number(el.dataset.cameraY), z: Number(el.dataset.cameraZ),
      }))
      // A screen can project into the frustum even while a seat back fills the image.
      // Check the settled eye against every real, rotated chair back, not the screen flag alone.
      await expect.poll(async () => {
        const before = await cameraPosition()
        await page.waitForTimeout(220)
        const after = await cameraPosition()
        return Math.hypot(after.x - before.x, after.y - before.y, after.z - before.z)
      }).toBeLessThan(0.02)
      const eye = await cameraPosition()
      const enclosingBacks = layout.seats.filter(chair => {
        const sine = Math.sin(chair.yaw), cosine = Math.cos(chair.yaw)
        const dx = eye.x - (chair.x - sine * 0.20), dz = eye.z - (chair.z - cosine * 0.20)
        const across = cosine * dx - sine * dz, depth = sine * dx + cosine * dz
        return Math.abs(across) <= 0.62 / 2 && Math.abs(depth) <= 0.075 / 2
          && eye.y >= chair.y && eye.y <= chair.y + 0.46
      }).map(chair => chair.id)
      expect(enclosingBacks, '카메라가 관중석 등받이 내부에 있으면 안 됩니다.').toEqual([])
      await page.locator('.world-card').screenshot({ path: info.outputPath(stadiumId + '-upper-row-seat.png') })
      // These upper rows extend behind the gate in Z, but still belong to the
      // stadium. Their overview must keep the match screen in view.
      await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
      await expect(canvas).toHaveAttribute('data-board-visible', 'true')
      await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
      const video = page.locator('video')
      const frames = await video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)
      await expect.poll(() => video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(frames)
      await page.getByRole('button', { name: '일어서기', exact: true }).click()
      await expect(actor).not.toHaveAttribute('data-seat-id', /.+/)
      await expect(remote).not.toHaveAttribute('data-seat-id', /.+/)
      await expect.poll(async () => {
        const current = await actorPosition(actor)
        return Math.hypot(current.x - standing.x, current.y - standing.y, current.z - standing.z)
      }).toBeLessThan(0.25)
      await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
      await walkTo(page, actor, terracePoint(terrace, aisle, -0.6))
      await expect.poll(async () => (await actorPosition(actor)).y).toBeLessThan(0.3)
      expect(errors).toEqual([])
    } finally { await other.close() }
  })
}
