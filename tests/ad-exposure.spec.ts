import { expect, test, type Page } from '@playwright/test'

// Ad exposure is measured in this tab only; the report appears with ?adReport=1.
async function exposure(page: Page) {
  return JSON.parse(await page.locator('canvas').getAttribute('data-ad-exposure') ?? '{}') as
    { pixels?: Record<string, number>; rows?: [string, string, number, number][] }
}

test('관중석에서 보이는 광고판만 가시 노출로 집계하고 리포트에 지면별로 보여 준다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const sent: string[] = []
  // Code chunks load as usual; no request may carry measurements out of the tab.
  page.on('request', request => {
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/assets/') && /exposure|analytics|collect|ad_viewable/i.test(url.href)) sent.push(url.href)
  })
  await page.goto('/?adReport=1')
  await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill('광고노출팬')
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toBeVisible()

  // From the entrance-side seats the pitch-side boards and the upper ribbon are in view; the plaza is not.
  await expect.poll(async () => (await exposure(page)).pixels?.pitch ?? 0).toBeGreaterThan(15)
  const snapshot = await exposure(page)
  expect(snapshot.pixels!.plaza).toBe(0)
  await expect.poll(async () => (await exposure(page)).rows?.some(([slot, , ms, impressions]) =>
    slot === 'pitch' && ms >= 1000 && impressions >= 1) ?? false, { timeout: 20_000 }).toBe(true)

  const report = page.getByLabel('광고 노출 리포트')
  await expect(report.getByRole('row').filter({ hasText: '피치 사이드' }).first()).toBeVisible()
  await expect(report.getByTestId('ad-report-coupang-share')).toHaveText(/%$/)
  await report.getByRole('button', { name: '초기화', exact: true }).click()
  await expect(report.getByText('아직 화면에 보인 광고가 없어요.')).toBeVisible()

  // The focus view hides the 3D scene: nothing more is counted while it is open.
  await page.getByRole('button', { name: '집중 보기', exact: true }).click()
  await page.waitForTimeout(2500)
  await expect(report.getByText('아직 화면에 보인 광고가 없어요.')).toBeVisible()
  expect(sent).toEqual([])
  expect(errors).toEqual([])
})

test('리포트는 주소에 adReport를 붙였을 때만 나타난다', async ({ page }) => {
  await page.goto('/')
  await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill('광고노출팬')
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toBeVisible()
  await expect.poll(async () => (await exposure(page)).pixels?.pitch ?? 0).toBeGreaterThan(15)
  await expect(page.getByLabel('광고 노출 리포트')).toHaveCount(0)
})
