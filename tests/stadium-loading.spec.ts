import { expect, test } from '@playwright/test'

for (const stadium of [
  { id: 'tottenham', name: '토트넘', module: 'Tottenham' },
  { id: 'old-trafford', name: '맨유', module: 'OldTrafford' },
  { id: 'emirates', name: '아스널', module: 'Emirates' },
  { id: 'chicken-shop', name: '치킨집', module: 'ChickenShop' },
  { id: 'corner-flag', name: '펍', module: 'Pub' },
]) test(`${stadium.name} 초대와 새로고침에서는 해당 구장의 장면만 불러온다`, async ({ page: host, browser, baseURL }) => {
  await host.goto('/')
  await host.locator(`input[name="stadium"][value="${stadium.id}"]`).check()
  await host.getByLabel('닉네임', { exact: true }).fill(stadium.name + '호스트')
  await host.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(host.locator('[data-self="true"]')).toHaveText(stadium.name + '호스트')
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
    await expect(world).toHaveAttribute('data-stadium-id', stadium.id)
    await friend.getByLabel('닉네임', { exact: true }).fill(stadium.name + '친구')
    await friend.getByRole('button', { name: '바로 관람', exact: true }).click()
    await expect(friend.locator('[data-self="true"]')).toHaveText(stadium.name + '친구')

    async function checkLoadedStadium() {
      const loaded = await friend.evaluate(() => performance.getEntriesByType('resource')
        .map(entry => new URL(entry.name).pathname)
        .filter(url => new RegExp('/(Anfield|Tottenham|OldTrafford|Emirates|ChickenShop|Pub|LegacyLounge)-[^/]+[.]js$').test(url)))
      expect(loaded.filter(url => url.includes('/' + stadium.module + '-'))).toHaveLength(1)
      expect(loaded.filter(url => !url.includes('/' + stadium.module + '-'))).toHaveLength(0)
    }
    await checkLoadedStadium()
    await friend.reload()
    await expect(friend.locator('[data-self="true"]')).toHaveText(stadium.name + '친구')
    await expect(world).toHaveAttribute('data-stadium-id', stadium.id)
    await checkLoadedStadium()
  } finally {
    releaseLookup()
    await friendContext.close()
  }
})
