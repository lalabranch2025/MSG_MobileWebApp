import { devices, expect, test, type Page } from '@playwright/test'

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
      const height = async () => Number(await avatar.getAttribute('data-y'))
      await expect.poll(height, { intervals: [25], timeout: 3000 }).toBeGreaterThan(0.45)
      await expect.poll(height).toBeCloseTo(0.13, 2)
    }
    await page.locator('canvas').click({ position: { x: 140, y: 100 } })
    await Promise.all([observe(page, '데스크톱팬'), observe(mobile, '데스크톱팬'), page.keyboard.press('Space')])
    await Promise.all([observe(page, '모바일팬'), observe(mobile, '모바일팬'), mobile.getByRole('button', { name: '점프', exact: true }).tap()])
  } finally { await phone.close() }
})
