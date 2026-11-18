import { expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { actorPosition, lookAt } from './world-helpers'

async function walkTo(page: Page, actor: Locator, target: { x: number; z: number }) {
  const start = await actorPosition(actor)
  const distance = Math.hypot(target.x - start.x, target.z - start.z)
  if (distance < 0.25) return
  const eye = Number(await page.locator('canvas').getAttribute('data-camera-y'))
  await lookAt(page, { ...target, y: eye })
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => {
      const now = await actorPosition(actor)
      return ((now.x - start.x) * (target.x - start.x) + (now.z - start.z) * (target.z - start.z)) / distance
    }, { intervals: [30, 50], timeout: 15_000 }).toBeGreaterThan(distance - 0.25)
  } finally { await page.keyboard.up('KeyW') }
  await expect.poll(async () => {
    const current = await actorPosition(actor)
    return Math.hypot(current.x - target.x, current.z - target.z)
  }).toBeLessThan(0.6)
}

for (const stadiumId of ['anfield', 'tottenham']) {
  test(`${stadiumId}: 포토존과 친구 만남 광장을 지나도 메뉴나 이동 장애물이 늘지 않는다`, async ({ page, browser, baseURL }, info) => {
    const { layout } = getStadium(stadiumId)
    const { photo, meet } = layout.plaza!
    const other = await browser.newContext({ baseURL })
    const errors: string[] = []
    try {
      page.on('pageerror', error => errors.push(error.message))
      await page.goto('/')
      await page.locator(`input[name="stadium"][value="${stadiumId}"]`).check()
      await page.getByLabel('닉네임', { exact: true }).fill('광장산책팬')
      await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
      const actor = page.locator('[data-self="true"]')
      await expect(actor).toHaveAttribute('data-z', /\d/)
      await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      const canvas = page.locator('canvas')
      await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
      const video = page.locator('video')
      await expect.poll(() => video.evaluate(el => el.readyState >= 2 && !el.paused)).toBe(true)
      await expect(video).toHaveCount(1)
      const frameCount = await video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)
      const controls = page.getByRole('region', { name: '공동관람 화면' }).getByRole('button')
      const initialControlCount = await controls.count()
      const tag = page.locator('.world-card > .preview-tag')

      await walkTo(page, actor, { x: layout.tunnel.x, z: photo.z })
      await walkTo(page, actor, photo)
      await expect(tag).toHaveText('클럽 문양 포토존')
      await expect(controls).toHaveCount(initialControlCount)
      await expect.poll(async () => (await actorPosition(actor)).y).toBeCloseTo(0.13, 2)
      await lookAt(page, { x: photo.x, y: 0.05, z: photo.z - 2.3 })
      await page.locator('.world-card').screenshot({ path: info.outputPath(stadiumId + '-photo-zone.png') })

      await walkTo(page, actor, { x: meet.x, z: photo.z })
      await walkTo(page, actor, meet)
      await expect(tag).toHaveText('친구 만남 광장')
      await expect(controls).toHaveCount(initialControlCount)
      const friend = await other.newPage()
      await friend.goto(page.url())
      await friend.getByLabel('닉네임', { exact: true }).fill('약속장소친구')
      await friend.getByRole('button', { name: '라운지 입장', exact: true }).click()
      const friendActor = friend.locator('[data-self="true"]')
      await expect(friendActor).toHaveAttribute('data-z', /\d/)
      await friend.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      await expect(friend.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
      await walkTo(friend, friendActor, { x: layout.tunnel.x, z: meet.z })
      await walkTo(friend, friendActor, { x: meet.x - 1, z: meet.z })
      await expect(friend.locator('.world-card > .preview-tag')).toHaveText('친구 만남 광장')
      const remote = page.locator('[data-self="false"]').filter({ hasText: '약속장소친구' })
      await expect.poll(async () => {
        const a = await actorPosition(actor), b = await actorPosition(remote)
        return Math.hypot(a.x - b.x, a.z - b.z)
      }).toBeLessThan(1.8)
      await page.bringToFront()
      await walkTo(page, actor, { x: layout.tunnel.x + 5, z: meet.z })
      await walkTo(page, actor, { x: layout.tunnel.x + 5, z: layout.field!.nearZ - 1 })
      await walkTo(page, actor, { x: layout.tunnel.x, z: layout.field!.nearZ - 1 })
      await expect(tag).toHaveText('피치 자유 관람')
      await expect.poll(() => video.evaluate(el => el.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(frameCount)
      expect(await video.evaluate(el => el.error)).toBeNull()
      expect(errors).toEqual([])
    } finally { await other.close() }
  })
}
