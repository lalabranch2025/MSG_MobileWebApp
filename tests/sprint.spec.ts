import { devices, expect, test, type Locator, type Page } from '@playwright/test'

async function position(actor: Locator) {
  return actor.evaluate(el => ({ x: Number((el as HTMLElement).dataset.x), z: Number((el as HTMLElement).dataset.z) }))
}

async function enter(page: Page, nickname: string) {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveAttribute('data-z', /\d/)
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
  return actor
}

test('Shift를 누르는 동안 더 빠르게 달리고 놓으면 걷는 속도로 돌아온다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  try {
    const actor = await enter(page, '달리기팬')
    const friend = await other.newPage()
    await friend.goto(page.url())
    await friend.getByLabel('닉네임', { exact: true }).fill('속도관찰팬')
    await friend.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const remote = friend.locator('[data-self="false"]').filter({ hasText: '달리기팬' })
    await expect(remote).toHaveAttribute('data-z', /\d/)
    await page.bringToFront()
    async function sample(shift = false) {
      const start = await position(actor)
      if (shift) await page.keyboard.down('ShiftLeft')
      await page.keyboard.down('KeyW')
      try { await page.waitForTimeout(750) }
      finally {
        await page.keyboard.up('KeyW')
        if (shift) await page.keyboard.up('ShiftLeft')
      }
      await page.waitForTimeout(250)
      const end = await position(actor)
      await expect.poll(async () => Math.abs((await position(remote)).z - end.z)).toBeLessThan(0.3)
      return Math.hypot(end.x - start.x, end.z - start.z)
    }
    const walking = await sample()
    const sprinting = await sample(true)
    const released = await sample()
    expect(sprinting).toBeGreaterThan(walking * 1.45)
    expect(sprinting).toBeLessThan(walking * 2.1)
    expect(released).toBeGreaterThan(walking * 0.8)
    expect(released).toBeLessThan(walking * 1.2)
    const stopped = await position(actor)
    await page.waitForTimeout(300)
    expect(await position(actor)).toEqual(stopped)
  } finally { await other.close() }
})

test('모바일 달리기 버튼과 스틱을 함께 쓰고 터치를 취소하거나 채팅을 열면 입력이 멈춘다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    const actor = await enter(page, '모바일달리기팬')
    const sprint = page.getByRole('button', { name: '달리기', exact: true })
    await expect(sprint).toHaveAttribute('aria-pressed', 'false')
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    await stick.scrollIntoViewIfNeeded()
    const session = await phone.newCDPSession(page)
    async function sample() {
      const box = await stick.boundingBox()
      if (!box) throw new Error('이동 스틱을 찾을 수 없습니다.')
      const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 }
      const start = await position(actor)
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...centre, y: centre.y - 27 }] })
      try { await page.waitForTimeout(750) }
      finally { await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }) }
      await page.waitForTimeout(250)
      const end = await position(actor)
      await page.waitForTimeout(200)
      expect(await position(actor)).toEqual(end)
      return Math.hypot(end.x - start.x, end.z - start.z)
    }
    const walking = await sample()
    await sprint.tap()
    await expect(sprint).toHaveAttribute('aria-pressed', 'true')
    const running = await sample()
    expect(running).toBeGreaterThan(walking * 1.45)
    await page.getByRole('button', { name: '채팅', exact: true }).tap()
    const stopped = await position(actor)
    await page.getByRole('textbox', { name: '채팅 메시지' }).fill('WASD로 채팅 중에는 이동하지 않아요')
    await page.keyboard.press('Shift+W')
    expect(await position(actor)).toEqual(stopped)
    await page.getByRole('button', { name: '채팅 닫기', exact: true }).tap()
    await expect(sprint).toHaveAttribute('aria-pressed', 'false')
    await session.detach()
  } finally { await phone.close() }
})
