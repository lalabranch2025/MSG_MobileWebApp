import { devices, expect, test, type Page } from '@playwright/test'
import { groundHeight } from '../shared/movement'
import { getStadium } from '../shared/stadiums'

test('같은 방에서 PC 스페이스바와 모바일 점프 버튼의 이륙과 착지를 서로 본다', async ({ page, browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], baseURL })
  try {
    const mobile = await phone.newPage()
    async function enter(view: Page, url: string, name: string) {
      await view.goto(url)
      await view.getByLabel('닉네임', { exact: true }).fill(name)
      await view.getByRole('button', { name: '바로 관람', exact: true }).click()
      await expect(view.locator('[data-self="true"]')).toHaveText(name)
    }
    await enter(page, '/', '데스크톱팬')
    await enter(mobile, page.url(), '모바일팬')
    await expect(page.locator('[data-self="false"]')).toHaveText('모바일팬')
    async function observe(view: Page, name: string) {
      const avatar = view.locator('[data-player-id]').filter({ hasText: name })
      const height = async () => {
        const pose = await avatar.evaluate(el => ({
          x: Number((el as HTMLElement).dataset.x), y: Number((el as HTMLElement).dataset.y),
          z: Number((el as HTMLElement).dataset.z),
        }))
        // The moving fan can cross onto a terrace tread during the jump.
        return pose.y - groundHeight(pose.x, pose.z, getStadium('anfield').layout)
      }
      await expect.poll(height, { intervals: [25], timeout: 3000 }).toBeGreaterThan(0.45)
      await expect.poll(height).toBeCloseTo(0.13, 2)
    }
    await page.locator('canvas').click({ position: { x: 140, y: 100 } })
    await Promise.all([observe(page, '데스크톱팬'), observe(mobile, '데스크톱팬'), page.keyboard.press('Space')])
    const stick = mobile.getByRole('group', { name: '이동 스틱', exact: true })
    await stick.scrollIntoViewIfNeeded()
    const stickBox = await stick.boundingBox()
    const jumpBox = await mobile.getByRole('button', { name: '점프', exact: true }).boundingBox()
    if (!stickBox || !jumpBox) throw new Error('모바일 이동 스틱과 점프 버튼을 찾을 수 없습니다.')
    const moving = { x: stickBox.x + stickBox.width * 0.7, y: stickBox.y + stickBox.height / 2, id: 1 }
    const jumping = { x: jumpBox.x + jumpBox.width / 2, y: jumpBox.y + jumpBox.height / 2, id: 2 }
    const session = await phone.newCDPSession(mobile)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [moving] })
    try {
      await Promise.all([
        observe(page, '모바일팬'), observe(mobile, '모바일팬'),
        session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [moving, jumping] }),
      ])
    } finally {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await session.detach()
    }
  } finally { await phone.close() }
})
