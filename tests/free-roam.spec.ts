import { expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { lookAt, walkToPoint } from './world-helpers'

async function pose(actor: Locator) {
  return actor.evaluate(el => ({
    x: Number((el as HTMLElement).dataset.x),
    z: Number((el as HTMLElement).dataset.z),
  }))
}

async function walkForwardTo(page: Page, actor: Locator, z: number, timeout = 20_000) {
  await page.bringToFront()
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => (await pose(actor)).z, { timeout, intervals: [50, 100] }).toBeLessThan(z)
  } finally { await page.keyboard.up('KeyW') }
}

for (const stadiumId of ['anfield', 'tottenham']) {
  test(`${stadiumId}: 터널에서 피치 중앙 전광판 아래와 반대편 끝까지 걸으며 같은 위치를 공유한다`, async ({ page, browser, baseURL }, info) => {
    const stadium = getStadium(stadiumId)
    const field = stadium.layout.field!
    const peerContext = await browser.newContext({ baseURL })
    const errors: string[] = []
    try {
      const peer = await peerContext.newPage()
      for (const tab of [page, peer]) tab.on('pageerror', error => errors.push(error.message))
      await page.goto('/')
      await page.locator(`input[name="stadium"][value="${stadiumId}"]`).check()
      await page.getByLabel('닉네임', { exact: true }).fill('피치산책팬')
      await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
      const self = page.locator('[data-self="true"]')
      const canvas = page.locator('canvas')
      await expect(self).toHaveAttribute('data-z', /\d/)
      await expect(canvas).toHaveAttribute('data-board-visible', 'true')
      await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')

      await peer.goto(page.url())
      await peer.getByLabel('닉네임', { exact: true }).fill('동행관람팬')
      await peer.getByRole('button', { name: '라운지 입장', exact: true }).click()
      const remote = peer.locator('[data-self="false"]').filter({ hasText: '피치산책팬' })
      await expect(remote).toHaveAttribute('data-z', /\d/)
      const video = page.locator('video')
      await expect.poll(() => video.evaluate(el => el.readyState >= 2 && !el.paused)).toBe(true)
      const framesBefore = await video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)

      // The former fan-deck boundary was z=-8.1. Cross it through the real entrance.
      await walkToPoint(page, self, { x: field.centerX, z: -5 })
      await walkToPoint(page, self, { x: field.centerX + 5, z: -5 })
      await walkToPoint(page, self, { x: field.centerX + 5, z: field.nearZ - 3 })
      await walkToPoint(page, self, { x: field.centerX, z: field.nearZ - 3 })
      await lookAt(page, { x: field.centerX, y: Number(await canvas.getAttribute('data-camera-y')), z: field.centerZ })
      await expect.poll(async () => (await pose(remote)).z).toBeLessThan(field.nearZ - 2)
      expect(Math.abs((await pose(self)).x - field.centerX)).toBeLessThan(1)

      // Walk along the centre of the pitch and underneath the elevated screen.
      await walkForwardTo(page, self, field.centerZ)
      expect(Math.abs((await pose(self)).x - field.centerX)).toBeLessThan(1)
      expect(Number(await canvas.getAttribute('data-camera-y'))).toBeLessThan(3)
      await expect.poll(async () => Math.abs((await pose(remote)).z - (await pose(self)).z)).toBeLessThan(0.35)
      await walkForwardTo(page, self, field.centerZ - stadium.layout.board.depth! / 2 - 2)

      // The centre aisle now continues through the far stand to its back guardrail.
      const edge = stadium.layout.worldLimits.minZ
      const here = await pose(self)
      await walkToPoint(page, self, { x: field.centerX + 5, z: here.z })
      await walkToPoint(page, self, { x: field.centerX + 5, z: field.farZ - 3 })
      await walkToPoint(page, self, { x: field.centerX, z: field.farZ - 3 })
      await lookAt(page, { x: field.centerX, y: Number(await canvas.getAttribute('data-camera-y')), z: edge })
      await walkForwardTo(page, self, edge + 0.6)
      await page.keyboard.down('KeyW')
      try {
        await page.waitForTimeout(600)
        const stopped = await pose(self)
        // The rendered pose is reported to three decimals; compare the boundary
        // at the same precision instead of failing on -144.87 vs -144.8699999.
        expect(stopped.z).toBeGreaterThanOrEqual(Number((edge + 0.33).toFixed(3)))
        expect(stopped.z).toBeLessThan(edge + 0.5)
        await page.waitForTimeout(500)
        expect(Math.abs((await pose(self)).z - stopped.z)).toBeLessThan(0.025)
      } finally { await page.keyboard.up('KeyW') }
      await expect.poll(async () => Math.abs((await pose(remote)).z - (await pose(self)).z)).toBeLessThan(0.35)

      // Turn around and tilt up to see the rear face from the opposite end of the pitch.
      const bounds = await canvas.boundingBox()
      if (!bounds) throw new Error('경기장 화면을 찾을 수 없습니다.')
      const x = bounds.x + bounds.width * 0.15, y = bounds.y + bounds.height * 0.55
      await page.mouse.move(x, y)
      await page.mouse.down()
      try { await page.mouse.move(x + Math.PI / 0.006, y - 40, { steps: 8 }) }
      finally { await page.mouse.up() }
      await expect(canvas).toHaveAttribute('data-board-visible', 'true')
      await expect.poll(() => video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(framesBefore)
      expect(await video.evaluate(el => el.error)).toBeNull()
      await page.locator('.world-card').screenshot({ path: info.outputPath(stadiumId + '-far-end-screen.png') })
      expect(errors).toEqual([])
      await peer.getByRole('button', { name: '나가기', exact: true }).click()
      await page.getByRole('button', { name: '나가기', exact: true }).click()
    } finally { await peerContext.close() }
  })
}
