import { expect, test, type Page } from '@playwright/test'
import { FOOD_TRUCK, MERCH_STALL, stallCounter } from '../shared/plazaStalls'
import { actorPosition } from './world-helpers'

const hub = (page: Page) => page.getByRole('region', { name: '경기일 팬 광장', exact: true })
const self = (page: Page) => page.locator('[data-self="true"]')
const peer = (page: Page, nickname: string) => page.locator('[data-self="false"]').filter({ hasText: nickname })
const order = (page: Page) => page.locator('dialog.stall-order')

async function enter(page: Page, nickname: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(self(page)).toHaveAttribute('data-z', /\d/)
  await expect(hub(page)).toBeVisible()
  return self(page)
}

test('바로 가기: 카드를 누르면 푸드트럭 앞에서 주문 창이 열리고, 동행 화면에는 미끄러지지 않고 나타난다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '바로가기팬')
    await enter(friend, '지켜보는팬', page.url())
    const watched = peer(friend, '바로가기팬')
    const counter = stallCounter(FOOD_TRUCK)

    // Going straight is the default; the card says so.
    await expect(hub(page).getByRole('button', { name: '바로 가기', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const card = hub(page).getByRole('button', { name: /쿠팡이츠 푸드트럭/ })
    await expect(card).toContainText('바로 가기')

    // The friend's screen stays in front and draws the traveller before the jump; the
    // nameplate carries the drawn position once a frame has been rendered.
    await friend.bringToFront()
    await expect(watched).toHaveCount(1)
    await expect(watched).toHaveAttribute('data-x', /\d/)
    const start = await actorPosition(watched)
    // Every position the friend's screen draws for the traveller over the next 2.5 seconds.
    const drawn = friend.evaluate(async () => {
      const points: { x: number; z: number }[] = []
      const until = performance.now() + 2500
      while (performance.now() < until) {
        const label = [...document.querySelectorAll<HTMLElement>('[data-self="false"]')].find(el => el.textContent?.includes('바로가기팬'))
        if (label?.dataset.x) points.push({ x: Number(label.dataset.x), z: Number(label.dataset.z) })
        await new Promise(resolve => setTimeout(resolve, 15))
      }
      return points
    })
    await card.click()
    const points = await drawn
    expect(points.length).toBeGreaterThan(50)

    await page.bringToFront()
    await expect(order(page)).toBeVisible()
    await expect(page.getByTestId('stall-order-step')).toContainText('1/5 매장')
    await expect.poll(async () => {
      const p = await actorPosition(actor); return Math.hypot(p.x - counter.x, p.z - counter.z)
    }).toBeLessThan(1)

    const end = points.at(-1)!
    expect(Math.hypot(end.x - counter.x, end.z - counter.z)).toBeLessThan(1)
    // Either still at the start or already at the counter: never somewhere along the way.
    for (const point of points) {
      const fromStart = Math.hypot(point.x - start.x, point.z - start.z), fromEnd = Math.hypot(point.x - end.x, point.z - end.z)
      expect(Math.min(fromStart, fromEnd), JSON.stringify(point)).toBeLessThan(1)
    }

    // Choosing to walk brings the old guidance back, and the choice stays after a reload.
    await order(page).getByRole('button', { name: '주문 창 닫기', exact: true }).click()
    await expect(order(page)).toHaveCount(0)
    await hub(page).getByRole('button', { name: '걸어서 가기', exact: true }).click()
    const stall = hub(page).getByRole('button', { name: /굿즈 가판대/ })
    await expect(stall).toContainText('위치 안내')
    const before = await actorPosition(actor)
    await stall.click()
    await expect(hub(page).getByRole('status')).toContainText('굿즈 가판대')
    await expect(order(page)).toHaveCount(0)
    await page.waitForTimeout(500)
    const after = await actorPosition(actor)
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.3)
    expect(Math.hypot(after.x - stallCounter(MERCH_STALL).x, after.z - stallCounter(MERCH_STALL).z)).toBeGreaterThan(3)
    await page.reload()
    await expect(hub(page).getByRole('button', { name: '걸어서 가기', exact: true })).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  } finally {
    await other.close()
  }
})
