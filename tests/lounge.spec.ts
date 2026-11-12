import { devices, expect, test, type Locator, type Page } from '@playwright/test'

async function enter(page: Page, name: string) {
  await page.goto('/')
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

test('두 브라우저에서 이동, 채팅, 응원, 퇴장을 공유한다', async ({ page, browser, baseURL }, info) => {
  const second = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const peer = await second.newPage()
    for (const tab of [page, peer]) tab.on('pageerror', error => errors.push(error.message))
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
    await enter(peer, '산호팬')
    await expect(avatar(page, '산호팬')).toBeVisible()
    const remote = avatar(peer, '초록팬')
    await expect(remote).toHaveAttribute('data-self', 'false')
    await expect(remote).toBeVisible()
    const start = await position(remote)
    await page.bringToFront()
    await page.keyboard.down('KeyD')
    try { await expectMovement(remote, start) }
    finally { await page.keyboard.up('KeyD') }

    const message = '<b>같이 응원해요!</b>'
    await page.getByRole('textbox', { name: '채팅 메시지' }).fill(message)
    await page.getByRole('button', { name: '전송' }).click()
    const log = peer.getByRole('log', { name: '채팅 기록' })
    await expect(log.getByText(message, { exact: true })).toBeVisible()
    await expect(log.getByText('초록팬', { exact: true })).toBeVisible()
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
    // Observe Socket.IO's real transport upgrade and interrupt its open connection.
    await page.routeWebSocket(url => url.pathname === '/socket.io/', client => {
      const server = client.connectToServer()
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
    await enter(peer, '관중')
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
    await expect(visible).toHaveCount(0)
  } finally { await peerContext.close() }
})

test('모바일 터치 조작과 채팅 및 감정 표현을 다른 브라우저에서 확인한다', async ({ page: peer, browser, baseURL }, info) => {
  const mobileContext = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    await enter(peer, '응원단')
    const mobile = await mobileContext.newPage()
    await enter(mobile, '터치팬')
    await expect(avatar(mobile, '응원단')).toBeVisible()
    const remote = avatar(peer, '터치팬')
    const start = await position(remote)
    const right = mobile.getByRole('button', { name: '오른쪽으로 이동' })
    await right.scrollIntoViewIfNeeded()
    const box = await right.boundingBox()
    if (!box) throw new Error('터치 이동 버튼 위치를 찾을 수 없습니다.')
    const session = await mobileContext.newCDPSession(mobile)
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
    try { await expectMovement(remote, start) }
    finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await session.detach() }
    await mobile.getByRole('textbox', { name: '채팅 메시지' }).fill('모바일에서 왔어요.')
    await mobile.getByRole('button', { name: '전송' }).tap()
    await expect(peer.getByRole('log').getByText('모바일에서 왔어요.', { exact: true })).toBeVisible()
    await mobile.getByRole('button', { name: '하트', exact: true }).tap()
    await expect(remote).toHaveAttribute('data-emote', 'heart')
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await mobile.screenshot({ path: info.outputPath('lounge-mobile.png'), fullPage: true })
  } finally { await mobileContext.close() }
})
