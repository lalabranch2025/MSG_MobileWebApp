import { devices, expect, test, type Page } from '@playwright/test'

// Guests start on the home side of the room's match; choosing a team dresses the Blender
// bear in that club's kit for everyone in the room. Without the model file the built-in
// bear is used and team choice still works.
async function enter(page: Page, name: string, invitation = '/') {
  await page.goto(invitation)
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
}
const picker = (page: Page) => page.locator('.team-picker')

test('응원 팀을 고르면 같은 방의 다른 팬에게도 그 팀 유니폼 곰이 보인다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const friend = await other.newPage()
    const model = page.waitForResponse(response => response.url().endsWith('/models/avatars/bear.glb') && response.ok())
    await enter(page, '홈팬')
    await model
    await enter(friend, '원정팬', page.url())
    await expect(page.locator('canvas')).toHaveAttribute('data-avatar-model', 'blender')
    await expect(friend.locator('canvas')).toHaveAttribute('data-avatar-model', 'blender')
    await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-team', 'liverpool')
    await expect(picker(page).getByRole('button', { name: '리버풀' })).toHaveAttribute('aria-pressed', 'true')

    await picker(friend).getByRole('button', { name: '토트넘' }).tap()
    await expect(friend.locator('[data-self="true"]')).toHaveAttribute('data-team', 'tottenham')
    await expect(page.locator('[data-self="false"]').filter({ hasText: '원정팬' })).toHaveAttribute('data-team', 'tottenham')
    await expect(friend.locator('[data-self="false"]').filter({ hasText: '홈팬' })).toHaveAttribute('data-team', 'liverpool')

    await picker(friend).getByRole('button', { name: '팀 없음' }).tap()
    await expect(page.locator('[data-self="false"]').filter({ hasText: '원정팬' })).toHaveAttribute('data-team', '')
  } finally {
    await other.close()
  }
})

test('곰 모형을 받지 못해도 기본 곰으로 응원 팀을 바꿀 수 있다', async ({ page }) => {
  await page.route('**/models/avatars/bear.glb', route => route.abort())
  const warned = page.waitForEvent('console', message => message.type() === 'warning' && message.text().includes('built-in bear'))
  await enter(page, '대체곰')
  await warned
  await expect(page.locator('canvas')).toHaveAttribute('data-avatar-model', 'code')
  await picker(page).getByRole('button', { name: '토트넘' }).click()
  await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-team', 'tottenham')
})
