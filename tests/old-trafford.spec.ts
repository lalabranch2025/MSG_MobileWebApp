import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { actorPosition, lookAt, walkToPoint } from './world-helpers'

const centreX = 2.45
const screenshots = resolve('.cache/old-trafford')

async function enter(page: Page, name: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (invite) {
    await expect(page.locator('.invite-stadium')).toHaveText('올드 트래퍼드')
    await expect(page.locator('input[name="stadium"]')).toHaveCount(0)
  } else {
    await page.getByRole('radio', { name: /올드 트래퍼드.*맨체스터 유나이티드/ }).check()
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('올드 트래퍼드')
  await expect(page.locator('.fixture-line h2')).toHaveText('맨체스터 유나이티드 vs 리버풀')
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveAttribute('data-z', /\d/)
  await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', 'old-trafford')
  await expect(page.locator('video')).toHaveAttribute('src', '/media/old-trafford-demo.mp4')
  await expect(page.locator('video')).toHaveAttribute('aria-label', '맨체스터 유나이티드 대 리버풀 데모 축구 경기')
  return actor
}

async function firstPerson(page: Page) {
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
}

async function samePosition(local: Locator, remote: Locator) {
  await expect.poll(async () => {
    const a = await actorPosition(local), b = await actorPosition(remote)
    return Math.hypot(a.x - b.x, a.z - b.z)
  }).toBeLessThan(0.35)
}

async function screenshot(page: Page, filename: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, filename) })
}

test('올드 트래퍼드: 초대한 두 팬이 창고 거리와 운하를 왕복하며 같은 경기를 본다', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '맨유도시산책팬')
    const invite = page.url()
    const participant = await actor.getAttribute('data-player-id')
    await firstPerson(page)
    const companion = await enter(friend, '맨유동행팬', invite)
    await firstPerson(friend)
    const remote = friend.locator('[data-self="false"]').filter({ hasText: '맨유도시산책팬' })
    await expect(remote).toHaveAttribute('data-z', /\d/)
    const video = page.locator('video')
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    const frames = await video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)

    await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('맨체스터 광장 연결로')
    await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('맨체스터 팬 광장')
    await samePosition(actor, remote)
    await walkToPoint(friend, companion, { x: centreX, z: 20 }, true)
    await walkToPoint(friend, companion, { x: centreX + 0.7, z: 39.5 }, true)
    await samePosition(companion, page.locator('[data-self="false"]'))

    await page.bringToFront()
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    await expect(actor).toBeInViewport()
    await screenshot(page, 'desktop-overview.png')
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
    await page.getByRole('button', { name: '채팅', exact: true }).click()
    await page.getByRole('textbox', { name: '채팅 메시지' }).fill('운하를 보고 올드 트래퍼드로 돌아가요.')
    await page.getByRole('button', { name: '전송', exact: true }).click()
    await friend.getByRole('button', { name: '채팅', exact: true }).click()
    await expect(friend.getByRole('log', { name: '채팅 기록' })
      .getByText('운하를 보고 올드 트래퍼드로 돌아가요.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '채팅 닫기', exact: true }).click()
    await friend.getByRole('button', { name: '채팅 닫기', exact: true }).click()

    // The same shared footprint that draws the shop must stop an actual walker.
    await walkToPoint(page, actor, { x: -16, z: 36 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('창고 상점 거리')
    await lookAt(page, { x: -23, y: Number(await page.locator('canvas').getAttribute('data-camera-y')), z: 36 })
    await page.keyboard.down('KeyW')
    try {
      await expect.poll(async () => (await actorPosition(actor)).x).toBeLessThan(-17.3)
      await page.waitForTimeout(500)
      const stopped = await actorPosition(actor)
      expect(stopped.x).toBeGreaterThan(-18)
      await page.waitForTimeout(500)
      expect(Math.abs((await actorPosition(actor)).x - stopped.x)).toBeLessThan(0.03)
    } finally { await page.keyboard.up('KeyW') }
    await samePosition(actor, remote)
    await walkToPoint(page, actor, { x: 16, z: 40 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('레코드 골목')
    await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
    await walkToPoint(page, actor, { x: centreX, z: 63 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('캐슬필드 운하 산책로')
    await lookAt(page, { x: centreX, y: 8, z: 95 })
    await screenshot(page, 'desktop-canal.png')

    // The canal edge remains solid even when the player sprints into it.
    await lookAt(page, { x: centreX, y: Number(await page.locator('canvas').getAttribute('data-camera-y')), z: 90 })
    await page.keyboard.down('ShiftLeft')
    await page.keyboard.down('KeyW')
    try {
      await expect.poll(async () => (await actorPosition(actor)).z).toBeGreaterThan(64)
      await page.waitForTimeout(500)
      const stopped = await actorPosition(actor)
      expect(stopped.z).toBeLessThan(65)
      await page.waitForTimeout(500)
      expect(Math.abs((await actorPosition(actor)).z - stopped.z)).toBeLessThan(0.03)
    } finally {
      await page.keyboard.up('KeyW')
      await page.keyboard.up('ShiftLeft')
    }
    await samePosition(actor, remote)
    await walkToPoint(page, actor, { x: centreX, z: 27 }, true)
    await walkToPoint(page, actor, { x: centreX, z: 10 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('선수 입장 터널')
    await walkToPoint(page, actor, { x: centreX, z: 0 }, true)
    await samePosition(actor, remote)
    expect(page.url()).toBe(invite)
    await expect(actor).toHaveAttribute('data-player-id', participant!)
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    await screenshot(page, 'stadium.png')
    await expect(video).toHaveCount(1)
    await expect.poll(() => video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(frames)
    await page.getByRole('button', { name: '집중 보기', exact: true }).click()
    await expect(page.locator('[data-view="focus"]')).toBeVisible()
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused && !v.error)).toBe(true)
    await friend.getByRole('button', { name: '나가기', exact: true }).click()
    await expect(page.locator('[data-self="false"]')).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('올드 트래퍼드: 모바일 터치 스틱으로 맨체스터 광장과 운하를 방문한다', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const errors: string[] = []
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '맨유모바일팬')
    const invite = page.url()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const video = page.locator('video')
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    const frames = await video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)
    await page.getByRole('button', { name: '달리기', exact: true }).tap()
    const session = await context.newCDPSession(page)
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    async function holdStick(yOffset: number, target: number, increasing: boolean) {
      await stick.scrollIntoViewIfNeeded()
      const box = (await stick.boundingBox())!
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + yOffset }] })
      try {
        const coordinate = expect.poll(async () => (await actorPosition(actor)).z, { timeout: 30_000, intervals: [50, 100] })
        if (increasing) await coordinate.toBeGreaterThan(target)
        else await coordinate.toBeLessThan(target)
      } finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
      await page.waitForTimeout(200)
    }
    try {
      await holdStick(28, 39, true)
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('맨체스터 팬 광장')
      await screenshot(page, 'mobile-plaza.png')
      await holdStick(-28, 61, true)
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('캐슬필드 운하 산책로')
      await screenshot(page, 'mobile-canal.png')
      await holdStick(28, 10.8, false)
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('선수 입장 터널')
      expect(page.url()).toBe(invite)
      await page.getByRole('button', { name: '집중 보기', exact: true }).tap()
      await expect.poll(() => video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(frames)
      await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused && !v.error)).toBe(true)
      expect(errors).toEqual([])
    } finally { await session.detach() }
  } finally { await context.close() }
})
