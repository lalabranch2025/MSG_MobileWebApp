import { expect, test } from '@playwright/test'

test('토트넘 초대와 새로고침에서는 해당 구장의 장면만 불러온다', async ({ page: host, browser, baseURL }) => {
  await host.goto('/')
  await host.getByRole('radio', { name: /토트넘 홋스퍼 스타디움/ }).check()
  await host.getByLabel('닉네임', { exact: true }).fill('토트넘호스트')
  await host.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(host.locator('[data-self="true"]')).toHaveText('토트넘호스트')
  const friendContext = await browser.newContext({ baseURL })
  let releaseLookup: () => void = () => {}
  try {
    const friend = await friendContext.newPage()
    const lookupGate = new Promise<void>(resolve => { releaseLookup = resolve })
    await friend.route('**/api/rooms/*', async route => {
      await lookupGate
      await route.continue()
    })
    await friend.goto(host.url())
    const world = friend.getByLabel('스포츠 라운지 3D 월드', { exact: true })
    await expect(friend.getByText('초대받은 구장을 확인하는 중…', { exact: true })).toBeVisible()
    await expect(world).toHaveCount(0)
    releaseLookup()
    await expect(world).toHaveAttribute('data-stadium-id', 'tottenham')
    await friend.getByLabel('닉네임', { exact: true }).fill('토트넘친구')
    await friend.getByRole('button', { name: '바로 관람', exact: true }).click()
    await expect(friend.locator('[data-self="true"]')).toHaveText('토트넘친구')

    async function checkLoadedStadium() {
      const loaded = await friend.evaluate(() => performance.getEntriesByType('resource')
        .map(entry => new URL(entry.name).pathname)
        .filter(url => new RegExp('/(Anfield|Tottenham|LegacyLounge)-[^/]+[.]js$').test(url)))
      expect(loaded.filter(url => url.includes('/Tottenham-'))).toHaveLength(1)
      expect(loaded.filter(url => url.includes('/Anfield-') || url.includes('/LegacyLounge-'))).toHaveLength(0)
    }
    await checkLoadedStadium()
    await friend.reload()
    await expect(friend.locator('[data-self="true"]')).toHaveText('토트넘친구')
    await expect(world).toHaveAttribute('data-stadium-id', 'tottenham')
    await checkLoadedStadium()
  } finally {
    releaseLookup()
    await friendContext.close()
  }
})
