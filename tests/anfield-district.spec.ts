import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { actorPosition, lookAt, walkToPoint } from './world-helpers'

const screenshots = resolve('.cache/anfield-district')
const centreX = 2.45

async function enter(page: Page, name: string, url = '/', stadium = 'anfield') {
  await page.goto(url)
  const choice = page.locator(`input[name="stadium"][value="${stadium}"]`)
  if (await choice.count()) await choice.check()
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveAttribute('data-z', /\d/)
  await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', stadium)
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

async function screenshot(page: Page, file: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, file) })
}

test('안필드: 두 팬이 도시 광장과 수변을 왕복하며 충돌·채팅·같은 경기를 유지한다', async ({ page, browser, baseURL }) => {
  test.setTimeout(180_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '도시산책팬')
    const invite = page.url()
    await firstPerson(page)
    const companion = await enter(friend, '수변동행팬', invite)
    await firstPerson(friend)
    const remote = friend.locator('[data-self="false"]').filter({ hasText: '도시산책팬' })
    const video = page.locator('video')
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    const framesBefore = await video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)
    const participant = await actor.getAttribute('data-player-id')

    // Reach the new district through the original tunnel, without setting any world state.
    await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('리버풀 광장 연결로')
    await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('리버풀 팬 광장')
    await samePosition(actor, remote)
    await walkToPoint(friend, companion, { x: centreX, z: 20 }, true)
    await walkToPoint(friend, companion, { x: centreX + 0.7, z: 39.5 }, true)
    await samePosition(companion, page.locator('[data-self="false"]'))

    await page.bringToFront()
    await lookAt(page, { x: centreX, y: 12, z: 95 })
    await screenshot(page, 'desktop-plaza.png')
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    // The city view fits the new plaza instead of leaving us off screen behind the stadium.
    await expect(actor).toBeInViewport()
    await screenshot(page, 'desktop-overview.png')
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
    await page.getByRole('button', { name: '채팅', exact: true }).click()
    await page.getByRole('textbox', { name: '채팅 메시지' }).fill('수변까지 함께 걸어가요.')
    await page.getByRole('button', { name: '전송', exact: true }).click()
    await friend.getByRole('button', { name: '채팅', exact: true }).click()
    await expect(friend.getByRole('log', { name: '채팅 기록' }).getByText('수변까지 함께 걸어가요.', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '채팅 닫기', exact: true }).click()
    await friend.getByRole('button', { name: '채팅 닫기', exact: true }).click()

    // The music building is solid: walking towards it stops at its visible frontage.
    await walkToPoint(page, actor, { x: 16, z: 40 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('음악 골목')
    await lookAt(page, { x: 24, y: Number(await page.locator('canvas').getAttribute('data-camera-y')), z: 40 })
    await page.keyboard.down('KeyW')
    try {
      await expect.poll(async () => (await actorPosition(actor)).x).toBeGreaterThan(18.3)
      await page.waitForTimeout(500)
      const stopped = await actorPosition(actor)
      expect(stopped.x).toBeLessThan(19)
      await page.waitForTimeout(500)
      expect(Math.abs((await actorPosition(actor)).x - stopped.x)).toBeLessThan(0.03)
    } finally { await page.keyboard.up('KeyW') }
    await samePosition(actor, remote)
    // walkToPoint may correct an overshoot in the opposite direction, so arriving
    // at a coordinate alone does not establish the avatar's final heading.
    // Make one measured westward walk and verify its heading before enabling the
    // chase camera: its uncompressed arm must then point into the wall behind us.
    const wallPose = await actorPosition(actor)
    await lookAt(page, { x: wallPose.x - 8, y: Number(await page.locator('canvas').getAttribute('data-camera-y')), z: wallPose.z })
    await page.keyboard.down('KeyW')
    try {
      await expect.poll(async () => wallPose.x - (await actorPosition(actor)).x,
        { timeout: 5_000, intervals: [30, 50] }).toBeGreaterThan(0.75)
    } finally { await page.keyboard.up('KeyW') }
    await expect.poll(async () => Math.sin(Number(await actor.getAttribute('data-yaw')))).toBeLessThan(-0.99)
    expect(wallPose.x - (await actorPosition(actor)).x).toBeLessThan(2)
    await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    const camera = page.locator('canvas')
    await expect(camera).toHaveAttribute('data-camera-mode', 'follow')
    await expect.poll(async () => Number(await camera.getAttribute('data-camera-x'))).toBeLessThan(19)
    await expect.poll(async () => {
      const body = await actorPosition(actor)
      return Number(await camera.getAttribute('data-camera-x')) - body.x
    }).toBeGreaterThan(0.1)
    const bounds = (await camera.boundingBox())!
    const x = bounds.x + bounds.width * 0.5, y = bounds.y + bounds.height * 0.42
    await page.mouse.move(x, y)
    await page.mouse.down()
    try { await page.mouse.move(x + 40, y, { steps: 5 }) }
    finally { await page.mouse.up() }
    await expect.poll(async () => {
      const cx = Number(await camera.getAttribute('data-camera-x'))
      const cz = Number(await camera.getAttribute('data-camera-z'))
      return cx >= 19 && cx <= 29 && cz >= 29 && cz <= 45
    }).toBe(false)
    await screenshot(page, 'desktop-building-camera.png')
    await firstPerson(page)
    await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
    await walkToPoint(page, actor, { x: centreX, z: 63 }, true)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('머지강 수변 산책로')
    await lookAt(page, { x: centreX, y: 9, z: 95 })
    await screenshot(page, 'desktop-waterfront.png')

    // The quay rail prevents falling into the decorative water, including while sprinting.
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
    expect(page.url()).toBe(invite)
    await expect(actor).toHaveAttribute('data-player-id', participant!)
    await samePosition(actor, remote)
    await expect(video).toHaveCount(1)
    await expect.poll(() => video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(framesBefore)
    await page.getByRole('button', { name: '집중 보기', exact: true }).click()
    await expect(page.locator('[data-view="focus"]')).toBeVisible()
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused && !v.error)).toBe(true)
    await friend.getByRole('button', { name: '나가기', exact: true }).click()
    await expect(page.locator('[data-self="false"]')).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('안필드: 모바일 스틱으로 뒤편 광장과 수변에 도착하고 관람으로 돌아온다', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const errors: string[] = []
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '모바일도시팬')
    const video = page.locator('video')
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    const frames = await video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)
    await page.getByRole('button', { name: '달리기', exact: true }).tap()
    const session = await context.newCDPSession(page)
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    async function holdStick(yOffset: number, target: number, direction: 'above' | 'below') {
      await stick.scrollIntoViewIfNeeded()
      const box = (await stick.boundingBox())!
      const x = box.x + box.width / 2, y = box.y + box.height / 2
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + yOffset }] })
      try {
        const coordinate = expect.poll(async () => (await actorPosition(actor)).z, { timeout: 30_000, intervals: [50, 100] })
        if (direction === 'above') await coordinate.toBeGreaterThan(target)
        else await coordinate.toBeLessThan(target)
      } finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
      await page.waitForTimeout(200)
    }
    try {
      // Initial view faces the pitch. Hold backwards until the camera has followed the turn.
      await holdStick(28, 39, 'above')
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('리버풀 팬 광장')
      await screenshot(page, 'mobile-plaza.png')
      // The next gesture uses the view towards the city, so forwards continues to the quay.
      await holdStick(-28, 61, 'above')
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('머지강 수변 산책로')
      await screenshot(page, 'mobile-waterfront.png')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await holdStick(28, 10.8, 'below')
      await expect(page.locator('.world-card > .preview-tag')).toHaveText('선수 입장 터널')
      await page.getByRole('button', { name: '집중 보기', exact: true }).tap()
      await expect.poll(() => video.evaluate(v => v.getVideoPlaybackQuality().totalVideoFrames)).toBeGreaterThan(frames)
      await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused && !v.error)).toBe(true)
      expect(errors).toEqual([])
    } finally { await session.detach() }
  } finally { await context.close() }
})

test('토트넘: 터널을 지나 하이 로드 광장과 리 밸리 수변을 걷고 경기장으로 돌아온다', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const actor = await enter(page, '하이로드팬', '/', 'tottenham')
  await firstPerson(page)
  const tag = page.locator('.world-card > .preview-tag')
  await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
  await expect(tag).toHaveText('토트넘 광장 연결로')
  await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
  await expect(tag).toHaveText('하이 로드 팬 광장')
  await walkToPoint(page, actor, { x: -16, z: 36 }, true)
  await expect(tag).toHaveText('하이 로드 상점가')
  await walkToPoint(page, actor, { x: 16, z: 40 }, true)
  await expect(tag).toHaveText('그린 마켓 골목')
  await walkToPoint(page, actor, { x: centreX, z: 40 }, true)
  await walkToPoint(page, actor, { x: centreX, z: 63 }, true)
  await expect(tag).toHaveText('리 밸리 수변 산책로')
  await screenshot(page, 'tottenham-lee-valley.png')
  await walkToPoint(page, actor, { x: centreX, z: 27 }, true)
  await walkToPoint(page, actor, { x: centreX, z: 10 }, true)
  await expect(tag).toHaveText('선수 입장 터널')
  expect(errors).toEqual([])
})
