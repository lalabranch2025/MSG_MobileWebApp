import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
const { board: BOARD, cheerZone: CHEER_ZONE, tunnel: TUNNEL } = getStadium('anfield').layout

async function enter(page: Page, name: string, url = '/') {
  await page.goto(url)
  await joinFromPreview(page, name)
}

async function joinFromPreview(page: Page, name: string) {
  await page.getByRole('textbox', { name: '닉네임', exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(avatar(page, name)).toHaveAttribute('data-self', 'true')
}

function avatar(page: Page, name: string) {
  // These labels are projected by the 3D avatars and carry their interpolated world positions.
  return page.locator('[data-player-id]').filter({ hasText: name })
}

async function position(label: Locator) {
  await expect(label).toHaveAttribute('data-x', /-?\d+\.\d+/)
  return label.evaluate(el => [
    Number(el.getAttribute('data-x')), Number(el.getAttribute('data-z')),
  ])
}

async function expectMovement(label: Locator, start: number[]) {
  await expect.poll(async () => {
    const [x, z] = await position(label)
    return Math.hypot(x - start[0], z - start[1])
  }, { timeout: 15_000 }).toBeGreaterThan(0.4)
}

async function expectCameraBehind(page: Page) {
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-camera-kind', 'perspective')
  await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
  // Use the camera's world position and the drawn mascot's heading, not the input direction.
  await expect.poll(() => page.evaluate(() => {
    const camera = document.querySelector('canvas')!.dataset
    const actor = document.querySelector<HTMLElement>('[data-self="true"]')!.dataset
    const dx = Number(camera.cameraX) - Number(actor.x)
    const dz = Number(camera.cameraZ) - Number(actor.z)
    return -(dx * Math.sin(Number(actor.yaw)) + dz * Math.cos(Number(actor.yaw)))
  })).toBeGreaterThan(0.6)
}

async function walkThroughTunnel(page: Page, name: string) {
  await page.bringToFront()
  const label = avatar(page, name)
  const [startX, startZ] = await position(label)
  expect(Math.abs(startX - TUNNEL.x)).toBeLessThan(TUNNEL.width / 2)
  expect(startZ).toBeGreaterThan(TUNNEL.frontZ)
  expect(startZ).toBeLessThan(TUNNEL.backZ)
  const initialCameraZ = Number(await page.locator('canvas').getAttribute('data-camera-z'))
  await page.keyboard.down('KeyW')
  try {
    await page.waitForFunction(target => {
      const actor = document.querySelector<HTMLElement>('[data-self="true"]')
      return actor && Number(actor.dataset.z) <= target
    }, CHEER_ZONE.z + 0.5, { timeout: 30_000 })
  } finally { await page.keyboard.up('KeyW') }
  const [x, z] = await position(label)
  expect(Math.abs(x - CHEER_ZONE.x)).toBeLessThanOrEqual(CHEER_ZONE.halfWidth)
  expect(Math.abs(z - CHEER_ZONE.z)).toBeLessThanOrEqual(CHEER_ZONE.halfDepth)
  const yaw = Number(await label.getAttribute('data-yaw'))
  const towardX = BOARD.x - x, towardZ = BOARD.z - z
  const facing = (Math.sin(yaw) * towardX + Math.cos(yaw) * towardZ) / Math.hypot(towardX, towardZ)
  expect(facing).toBeGreaterThan(0.65)
  await expectCameraBehind(page)
  const canvas = page.locator('canvas')
  await expect.poll(async () => Number(await canvas.getAttribute('data-camera-z'))).toBeLessThan(initialCameraZ - 2)
  await expect(canvas).toHaveAttribute('data-board-visible', 'true')
}

test('두 팬이 선수 터널에서 응원석까지 걸어가 전광판을 보며 함께 응원한다', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(180_000)
  const peerContext = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  try {
    const peer = await peerContext.newPage()
    await page.goto('/')
    await page.getByRole('button', { name: '카메라 시점 전환' }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'preview-detail')
    await joinFromPreview(page, '입장팬')
    await expectCameraBehind(page)
    await enter(peer, '동행팬', page.url())
    await expectCameraBehind(peer)
    await page.screenshot({ path: info.outputPath('tunnel-entry.png') })
    await walkThroughTunnel(page, '입장팬')
    await walkThroughTunnel(peer, '동행팬')

    const tabs = [page, peer]
    for (const tab of tabs) {
      const peerLabel = tab.locator('[data-self="false"]')
      await expect.poll(async () => Math.abs((await position(peerLabel))[1] - CHEER_ZONE.z)).toBeLessThanOrEqual(CHEER_ZONE.halfDepth)
      for (const name of ['입장팬', '동행팬']) await expect(avatar(tab, name)).toBeInViewport()
    }
    const cheers = tabs.map(tab => tab.getByRole('button', { name: '응원하기', exact: true }))
    await Promise.all(cheers.map(button => button.click({ trial: true })))
    await Promise.all(cheers.map(button => button.click({ force: true })))
    // Sample both views together: each world must render both simultaneous animations.
    await expect.poll(() => Promise.all(tabs.map(tab =>
      tab.locator('[data-player-id][data-emote="cheer"][data-arms-raised="true"]').count()
    )), { intervals: [50, 100] }).toEqual([2, 2])
    await page.screenshot({ path: info.outputPath('terrace-cheer.png') })
  } finally { await peerContext.close() }
})

test('두 브라우저에서 이동, 채팅, 응원, 퇴장을 공유한다', async ({ page, browser, baseURL }, info) => {
  const second = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const peer = await second.newPage()
    for (const tab of [page, peer]) {
      tab.on('pageerror', error => errors.push(error.message))
      tab.on('console', message => {
        if (message.type() === 'error') errors.push(message.text())
      })
    }
    await page.goto('/')
    await expect(page.getByRole('button', { name: '라운지 입장', exact: true })).toBeEnabled()
    await expect(page.locator('canvas')).toBeVisible()
    await page.screenshot({ path: info.outputPath('lounge-preview.png') })
    await page.getByRole('button', { name: '이용 가이드' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await page.getByLabel('닉네임', { exact: true }).fill('초록팬')
    await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
    await expect(avatar(page, '초록팬')).toBeVisible()
    await enter(peer, '산호팬', page.url())
    await expect(avatar(page, '산호팬')).toBeVisible()
    const remote = avatar(peer, '초록팬')
    await expect(remote).toHaveAttribute('data-self', 'false')
    await expect(remote).toBeVisible()
    const start = await position(remote)
    await page.bringToFront()
    await page.keyboard.down('KeyD')
    try { await expectMovement(remote, start) }
    finally { await page.keyboard.up('KeyD') }
    await expect.poll(async () => Math.sin(Number(await avatar(page, '초록팬').getAttribute('data-yaw')))).toBeGreaterThan(0.8)
    await expectCameraBehind(page)

    const message = '<b>같이 응원해요!</b>'
    await page.getByRole('button', { name: '채팅', exact: true }).click()
    await page.getByRole('textbox', { name: '채팅 메시지' }).fill(message)
    await page.getByRole('button', { name: '전송' }).click()
    await peer.getByRole('button', { name: '채팅', exact: true }).click()
    const log = peer.getByRole('log', { name: '채팅 기록' })
    await expect(log.getByText(message, { exact: true })).toBeVisible()
    await expect(log.getByText('초록팬', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '채팅 닫기', exact: true }).click()
    await peer.getByRole('button', { name: '채팅 닫기', exact: true }).click()
    await page.getByRole('button', { name: '응원하기' }).click()
    await expect(remote).toHaveAttribute('data-emote', 'cheer')
    await page.screenshot({ path: info.outputPath('lounge-joined.png') })
    await peer.getByRole('button', { name: '나가기' }).click()
    await expect(avatar(page, '산호팬')).toHaveCount(0)
    await expect(page.locator('[data-player-id]')).toHaveCount(1)
    expect(errors).toEqual([])
  } finally { await second.close() }
})

test('연결을 잃으면 새 세션으로 자동 입장하고 이전 아바타를 제거한다', async ({ page, browser, baseURL }) => {
  const peerContext = await browser.newContext({ baseURL })
  try {
    let disconnect: (() => Promise<void>) | undefined
    const socketRoute = (url: URL) => url.pathname === '/socket.io/'
    // For later connections, use Playwright's default forwarding of messages and closes.
    await page.routeWebSocket(socketRoute, client => {
      const server = client.connectToServer()
      if (disconnect) return
      client.onMessage(message => {
        server.send(message)
        if (message === '5') disconnect = async () => {
          await server.close({ code: 4001, reason: 'network interruption' })
          await client.close({ code: 4001, reason: 'network interruption' })
        }
      })
    })
    await enter(page, '재접속팬')
    const peer = await peerContext.newPage()
    await enter(peer, '관중', page.url())
    const visible = avatar(peer, '재접속팬')
    await expect(visible).toBeVisible()
    const before = await visible.getAttribute('data-player-id')
    expect(before).toBeTruthy()
    await expect.poll(() => Boolean(disconnect)).toBe(true)
    await disconnect!()
    await expect.poll(async () => {
      const label = avatar(page, '재접속팬')
      return await label.count() === 1 && await label.getAttribute('data-player-id') !== before
    }, { timeout: 20_000 }).toBe(true)
    await expect(visible).toHaveCount(1)
    await expect(visible).not.toHaveAttribute('data-player-id', before!)
    await expect(peer.locator('[data-player-id]')).toHaveCount(2)
    await page.close()
    // A closed tab can leave a half-open TCP connection until the Engine.IO heartbeat expires.
    await expect(visible).toHaveCount(0, { timeout: 50_000 })
  } finally { await peerContext.close() }
})

test('모바일 터치 조작과 채팅 및 감정 표현을 다른 브라우저에서 확인한다', async ({ page: peer, browser, baseURL }, info) => {
  const mobileContext = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    await enter(peer, '응원단')
    const mobile = await mobileContext.newPage()
    await enter(mobile, '터치팬', peer.url())
    await expect(avatar(mobile, '응원단')).toBeVisible()
    const remote = avatar(peer, '터치팬')
    const start = await position(remote)
    await expect(mobile.getByRole('group', { name: '이동 스틱', exact: true })).toBeVisible()
    await mobile.getByRole('button', { name: '조작 설정', exact: true }).tap()
    await mobile.getByLabel(/^이동 방식/).selectOption('buttons')
    await mobile.getByLabel(/^이동 패드 위치/).selectOption('right')
    await mobile.getByRole('button', { name: '가이드 닫기', exact: true }).tap()
    await expect(mobile.getByRole('group', { name: '이동 스틱', exact: true })).toHaveCount(0)
    const right = mobile.getByRole('button', { name: '오른쪽으로 이동' })
    await right.scrollIntoViewIfNeeded()
    const box = await right.boundingBox()
    if (!box) throw new Error('터치 이동 버튼 위치를 찾을 수 없습니다.')
    expect(box.x).toBeGreaterThan((await mobile.locator('canvas').boundingBox())!.width / 2)
    const session = await mobileContext.newCDPSession(mobile)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
    try { await expectMovement(remote, start) }
    finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await session.detach() }
    await mobile.getByRole('button', { name: '채팅', exact: true }).tap()
    await mobile.getByRole('textbox', { name: '채팅 메시지' }).fill('모바일에서 왔어요.')
    await mobile.getByRole('button', { name: '전송' }).tap()
    await peer.getByRole('button', { name: '채팅', exact: true }).click()
    await expect(peer.getByRole('log').getByText('모바일에서 왔어요.', { exact: true })).toBeVisible()
    await mobile.getByRole('button', { name: '채팅 닫기', exact: true }).tap()
    await mobile.getByRole('button', { name: '감정 표현', exact: true }).tap()
    await mobile.getByRole('button', { name: '하트', exact: true }).tap()
    await expect(remote).toHaveAttribute('data-emote', 'heart')
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await mobile.screenshot({ path: info.outputPath('lounge-mobile.png'), fullPage: true })
  } finally { await mobileContext.close() }
})
