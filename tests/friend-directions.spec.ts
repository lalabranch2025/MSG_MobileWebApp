import { devices, expect, test, type Page } from '@playwright/test'

async function join(page: Page, url: string, entry: string) {
  await page.goto(url)
  await page.getByLabel('닉네임', { exact: true }).fill('같은팬')
  await page.getByRole('button', { name: entry, exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toBeVisible()
}

test('모바일 참가자 목록에서 선택한 친구의 방향을 잠시 보여 주고 관람이나 퇴장 시 해제한다', async ({ page: friend, browser, baseURL }) => {
  const mobile = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await mobile.newPage()
    await join(page, '/', '바로 관람')
    await join(friend, page.url(), '라운지 입장')
    const locate = page.getByRole('button', { name: '같은팬 방향 찾기', exact: true })
    const marker = page.locator('.friend-direction')
    const self = page.locator('[data-self="true"]')
    const peer = page.locator('[data-self="false"]')
    await expect(locate).toHaveCount(1)
    await expect(marker).toHaveCount(0)
    await expect(peer).toHaveCount(1)
    const id = await peer.getAttribute('data-player-id')
    const position = () => self.evaluate(el => [el.getAttribute('data-x'), el.getAttribute('data-z')])
    const before = await position()

    // The friend is in the entry tunnel behind the fan facing the pitch.
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).tap()
    await locate.tap()
    await expect(marker).toBeVisible()
    await expect(marker).toHaveAttribute('data-located-player', id!)
    await expect(marker).toHaveAttribute('aria-label', /^같은팬 방향 · /)
    await expect(marker).toHaveAttribute('data-in-view', 'false')
    await expect(marker).toHaveCSS('pointer-events', 'none')
    await expect(marker).toBeInViewport()
    expect(await position()).toEqual(before)
    await expect(marker).toHaveCount(0, { timeout: 11000 })

    await locate.tap()
    await expect(marker).toBeVisible()
    await page.getByRole('button', { name: '집중 보기', exact: true }).tap()
    await expect(marker).toHaveCount(0)
    await expect(locate).toHaveCount(0)
    await page.getByRole('button', { name: '응원석으로', exact: true }).tap()
    await expect(marker).toHaveCount(0)

    await locate.tap()
    await expect(marker).toBeVisible()
    await friend.getByRole('button', { name: '나가기', exact: true }).click()
    await expect(locate).toHaveCount(0)
    await expect(marker).toHaveCount(0)
  } finally { await mobile.close() }
})
