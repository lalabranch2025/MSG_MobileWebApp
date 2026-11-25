import { expect, test, type Page } from '@playwright/test'

type Pushed = Record<string, unknown>
const pushed = (page: Page) => page.evaluate(() =>
  ((window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [])
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && 'event' in item)
    .map(item => ({ ...item })))
const named = (items: Pushed[], event: string) => items.filter(item => item.event === event)

test('입장·구역·응원·퇴장이 dataLayer에 쌓이고 닉네임은 남지 않는다', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill('데이터확인팬')
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText('데이터확인팬')

  await expect.poll(async () => named(await pushed(page), 'room_join')).toHaveLength(1)
  const [join] = named(await pushed(page), 'room_join')
  expect(join).toMatchObject({ stadium_id: 'anfield', invited: false, returning: false })
  const [entered] = named(await pushed(page), 'zone_enter')
  expect(entered?.zone).toEqual(expect.any(String))

  await page.getByRole('button', { name: '응원하기', exact: true }).click()
  await expect.poll(async () => named(await pushed(page), 'emote')).toEqual([expect.objectContaining({ emote: 'cheer', stadium_id: 'anfield' })])

  await page.waitForTimeout(600)
  await page.getByRole('button', { name: '나가기', exact: true }).click()
  await expect(page.getByLabel('닉네임', { exact: true })).toBeVisible()
  const items = await pushed(page)
  const exits = named(items, 'zone_exit'), leaves = named(items, 'room_leave')
  expect(exits.at(-1)).toMatchObject({ stadium_id: 'anfield' })
  expect(exits.at(-1)?.dwell_ms).toBeGreaterThan(500)
  expect(leaves).toHaveLength(1)
  expect(leaves[0].session_ms).toBeGreaterThan(500)
  expect(JSON.stringify(items)).not.toContain('데이터확인팬')
  // No container id is built in, so Tag Manager never loads and nothing leaves the page.
  await expect(page.locator('script[src*="googletagmanager"]')).toHaveCount(0)
})
