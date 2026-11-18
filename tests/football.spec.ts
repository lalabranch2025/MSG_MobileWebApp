import { expect, test, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { actorPosition, lookAt, walkToPoint } from './world-helpers'

async function enter(page: Page, name: string) {
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-z', /\d/)
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
  await expect(page.locator('canvas')).toHaveAttribute('data-ball-phase', 'playing')
}

async function ballAt(page: Page) {
  return page.locator('canvas').evaluate(el => ({ x: Number(el.dataset.ballX), z: Number(el.dataset.ballZ) }))
}

for (const stadiumId of ['anfield', 'tottenham']) {
  test(`${stadiumId}: 공을 함께 몰아 골을 넣고 골대 효과와 중앙 복귀를 보며 라인 아웃도 복귀한다`, async ({ page, browser, baseURL }, info) => {
    const { layout } = getStadium(stadiumId), f = layout.field!
    const other = await browser.newContext({ baseURL }), errors: string[] = []
    try {
      const friend = await other.newPage()
      for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
      await page.goto('/')
      await page.locator(`input[value="${stadiumId}"]`).check()
      await enter(page, '공놀이팬')
      await friend.goto(page.url()); await enter(friend, '관람친구')
      const actor = page.locator('[data-self="true"]'), canvas = page.locator('canvas')
      const controls = page.getByRole('region', { name: '공동관람 화면' }).getByRole('button'), count = await controls.count()
      const video = page.locator('video'), start = await video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)
      await walkToPoint(page, actor, { x: f.centerX, z: -5 }, true)
      // Back net is visible and solid; the player must go around the goal.
      await lookAt(page, { x: f.centerX, z: f.nearZ, y: Number(await canvas.getAttribute('data-camera-y')) })
      await page.keyboard.down('KeyW')
      try { await page.waitForTimeout(1900) } finally { await page.keyboard.up('KeyW') }
      const blocked = await actorPosition(actor)
      expect(blocked.z).toBeGreaterThan(f.nearZ + 2.3)
      await page.keyboard.down('KeyW')
      try { await page.waitForTimeout(250) } finally { await page.keyboard.up('KeyW') }
      expect(Math.abs((await actorPosition(actor)).z - blocked.z)).toBeLessThan(0.15)
      await page.locator('.world-card').screenshot({ path: info.outputPath(stadiumId + '-goal-net.png') })
      await walkToPoint(page, actor, { x: f.centerX + 5, z: blocked.z }, true)
      await walkToPoint(page, actor, { x: f.centerX + 5, z: f.centerZ + 1.3 }, true)
      await walkToPoint(page, actor, { x: f.centerX, z: f.centerZ + 1.3 })
      await lookAt(page, { x: f.centerX, z: f.farZ, y: Number(await canvas.getAttribute('data-camera-y')) })
      await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW')
      try { await expect(canvas).toHaveAttribute('data-ball-phase', 'goal', { timeout: 20_000 }) }
      finally { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft') }
      await expect(friend.locator('canvas')).toHaveAttribute('data-ball-phase', 'goal')
      await expect(canvas).toHaveAttribute('data-goal-far', 'visible')
      await expect(friend.locator('canvas')).toHaveAttribute('data-goal-far', 'hidden')
      await lookAt(page, { x: f.centerX, z: f.farZ, y: 1.6 })
      await page.locator('.world-card').screenshot({ path: info.outputPath(stadiumId + '-goal-scored.png') })
      await expect(canvas).toHaveAttribute('data-ball-reset', '1')
      await expect(friend.locator('canvas')).toHaveAttribute('data-ball-reset', '1')
      expect(await ballAt(page)).toEqual({ x: f.centerX, z: f.centerZ })
      expect(await ballAt(friend)).toEqual(await ballAt(page))
      // Approach from the left without touching the central ball, then drive it over a touchline.
      const here = await actorPosition(actor)
      await walkToPoint(page, actor, { x: f.centerX - 2, z: here.z }, true)
      await walkToPoint(page, actor, { x: f.centerX - 2, z: f.centerZ }, true)
      await walkToPoint(page, actor, { x: f.centerX - 0.9, z: f.centerZ })
      await lookAt(page, { x: f.centerX + f.width, z: f.centerZ, y: Number(await canvas.getAttribute('data-camera-y')) })
      await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW')
      try { await expect(canvas).toHaveAttribute('data-ball-phase', 'out', { timeout: 15_000 }) }
      finally { await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft') }
      await expect(friend.locator('canvas')).toHaveAttribute('data-ball-phase', 'out')
      await expect(canvas).toHaveAttribute('data-ball-reset', '2')
      expect(await ballAt(page)).toEqual({ x: f.centerX, z: f.centerZ })
      await friend.reload()
      await expect(friend.locator('canvas')).toHaveAttribute('data-ball-reset', '2')
      expect(await ballAt(friend)).toEqual(await ballAt(page))
      await expect(controls).toHaveCount(count)
      expect(await video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(start)
      expect(errors).toEqual([])
    } finally { await other.close() }
  })
}

test('모바일 스틱 접촉으로 공을 굴리며 새 버튼 없이 함께 본다', async ({ browser, baseURL }, info) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  try {
    const page = await context.newPage(), { field: f } = getStadium('anfield').layout
    await page.goto('/'); await enter(page, '모바일공놀이')
    const actor = page.locator('[data-self="true"]'), canvas = page.locator('canvas')
    await walkToPoint(page, actor, { x: f!.centerX, z: -5 }, true)
    await walkToPoint(page, actor, { x: f!.centerX + 5, z: -5 }, true)
    await walkToPoint(page, actor, { x: f!.centerX + 5, z: f!.centerZ + 1 }, true)
    await walkToPoint(page, actor, { x: f!.centerX, z: f!.centerZ + 1 })
    await lookAt(page, { x: f!.centerX, y: 0.25, z: f!.centerZ - 1 })
    await page.locator('.world-card').screenshot({ path: info.outputPath('mobile-ball-before.png') })
    await lookAt(page, { x: f!.centerX, y: Number(await canvas.getAttribute('data-camera-y')), z: f!.farZ })
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    await stick.scrollIntoViewIfNeeded()
    const bounds = (await stick.boundingBox())!, x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2
    const cdp = await context.newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 26 }] })
    try { await expect.poll(async () => (await ballAt(page)).z).toBeLessThan(f!.centerZ - 2) }
    finally { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach() }
    await expect(canvas).toHaveAttribute('data-ball-phase', 'playing')
    await page.locator('.world-card').screenshot({ path: info.outputPath('mobile-ball-rolling.png') })
  } finally { await context.close() }
})
