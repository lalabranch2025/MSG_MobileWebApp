import { devices, expect, test, type Page } from '@playwright/test'

// The bear locker (client/src/player/AvatarLocker.tsx): a guest dresses the bear before
// entering, the room sees that look from the first frame, the choice is remembered in this
// browser, and the same window changes the look from inside the room.
const locker = (page: Page) => page.locator('dialog.avatar-locker[open]')
const item = (page: Page, name: RegExp) => locker(page).locator('.locker-item').filter({ hasText: name })

async function open(page: Page, from: 'entry' | 'room') {
  const button = from === 'entry' ? page.locator('.my-bear').getByRole('button', { name: '꾸미기' })
    : page.locator('.team-picker').getByRole('button', { name: '꾸미기' })
  await button.click()
  await expect(locker(page)).toBeVisible()
  await expect(locker(page).locator('.locker-stage canvas')).toBeVisible()
}

test('입장 전에 고른 응원 팀과 소품으로 입장하고, 다음 방문과 관람방 안에서도 같은 창을 쓴다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.goto('/')
    const card = page.locator('.my-bear')
    await expect(card).toContainText('리버풀 유니폼 · 소품 없음')

    // Closing without 완료 keeps the previous look.
    await open(page, 'entry')
    await item(page, /^토트넘/).click()
    await page.keyboard.press('Escape')
    await expect(locker(page)).toHaveCount(0)
    await expect(card).toHaveAttribute('data-team', 'liverpool')

    await open(page, 'entry')
    await item(page, /^토트넘/).click()
    await expect(item(page, /^토트넘/)).toHaveAttribute('aria-pressed', 'true')
    await locker(page).getByRole('tab', { name: '털색' }).click()
    await item(page, /^코코아/).click()
    await locker(page).getByRole('tab', { name: '모자' }).click()
    await item(page, /^비니/).click()
    await expect(locker(page).locator('.locker-stage')).toBeVisible()
    await locker(page).getByRole('tab', { name: '소품' }).click()
    await item(page, /응원 스카프/).click()
    await locker(page).getByRole('button', { name: '완료' }).click()
    await expect(card).toContainText('토트넘 유니폼 · 비니 · 응원 스카프 · 코코아 털')

    // Remembered in this browser for the next visit.
    await page.reload()
    await expect(page.locator('.my-bear')).toHaveAttribute('data-team', 'tottenham')
    await expect(page.locator('.my-bear')).toHaveAttribute('data-equipment', 'scarf')
    await expect(page.locator('.my-bear')).toHaveAttribute('data-fur', 'cocoa')
    await expect(page.locator('.my-bear')).toHaveAttribute('data-hat', 'beanie')

    await page.getByLabel('닉네임', { exact: true }).fill('꾸미곰')
    await page.getByRole('button', { name: '바로 관람', exact: true }).click()
    const self = page.locator('[data-self="true"]')
    await expect(self).toHaveText('꾸미곰')
    await expect(self).toHaveAttribute('data-team', 'tottenham')
    await expect(self).toHaveAttribute('data-equipment', 'scarf')
    await expect(self).toHaveAttribute('data-fur', 'cocoa')
    await expect(self).toHaveAttribute('data-hat', 'beanie')

    // A friend on a fresh device sees the look from the start and has the default look.
    const friend = await other.newPage()
    await friend.goto(page.url())
    await expect(friend.locator('.my-bear')).toContainText('리버풀 유니폼 · 소품 없음 · 꿀색 털')
    await friend.getByLabel('닉네임', { exact: true }).fill('친구곰')
    await friend.getByRole('button', { name: '바로 관람', exact: true }).tap()
    const seen = friend.locator('[data-self="false"]').filter({ hasText: '꾸미곰' })
    await expect(seen).toHaveAttribute('data-team', 'tottenham')
    await expect(seen).toHaveAttribute('data-equipment', 'scarf')
    await expect(seen).toHaveAttribute('data-fur', 'cocoa')
    await expect(seen).toHaveAttribute('data-hat', 'beanie')

    // The same window inside the room changes the look for everyone and is remembered.
    await open(page, 'room')
    await expect(item(page, /^토트넘/)).toHaveAttribute('aria-pressed', 'true')
    await item(page, /^팀 없음/).click()
    await locker(page).getByRole('tab', { name: '털색' }).click()
    await item(page, /^크림/).click()
    await locker(page).getByRole('tab', { name: '모자' }).click()
    await item(page, /^모자 없음/).click()
    await locker(page).getByRole('tab', { name: '소품' }).click()
    await item(page, /빈손/).click()
    await locker(page).getByRole('button', { name: '완료' }).click()
    await expect(seen).toHaveAttribute('data-team', '')
    await expect(seen).toHaveAttribute('data-equipment', '')
    await expect(seen).toHaveAttribute('data-fur', 'cream')
    await expect(seen).toHaveAttribute('data-hat', 'none')
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sportverse.avatar.v1') ?? 'null')))
      .toEqual({ team: null, fur: 'cream', hat: 'none', equipment: { anfield: null } })
    expect(errors).toEqual([])
  } finally {
    await other.close()
  }
})

test('휴대폰에서 꾸미기 창이 화면 안에 들어오고 랜덤은 응원 팀을 바꾸지 않는다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    await page.goto('/')
    await open(page, 'entry')
    const box = await locker(page).boundingBox()
    const viewport = page.viewportSize()!
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
    await expect(locker(page).getByRole('button', { name: '완료' })).toBeInViewport()
    // Random always changes the fur (never to the same colour) and keeps the team.
    await locker(page).getByRole('button', { name: '랜덤' }).tap()
    await locker(page).getByRole('button', { name: '완료' }).tap()
    await expect(page.locator('.my-bear')).toHaveAttribute('data-team', 'liverpool')
    await expect(page.locator('.my-bear')).not.toHaveAttribute('data-fur', 'honey')
    await expect(page.locator('.my-bear')).not.toHaveAttribute('data-hat', 'none')
  } finally {
    await phone.close()
  }
})
