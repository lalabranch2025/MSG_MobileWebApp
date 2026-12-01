import { expect, test, type Locator, type Page } from '@playwright/test'
import { FOOD_TRUCK, MERCH_STALL, stallCounter } from '../shared/plazaStalls'
import { walkToPoint } from './world-helpers'

const centreX = 2.45
const hub = (page: Page) => page.getByRole('region', { name: '경기일 팬 광장', exact: true })
const self = (page: Page) => page.locator('[data-self="true"]')
const peer = (page: Page, nickname: string) => page.locator('[data-self="false"]').filter({ hasText: nickname })
const order = (page: Page) => page.locator('dialog.stall-order')
const step = (page: Page) => page.getByTestId('stall-order-step')

async function enter(page: Page, nickname: string, stadium = 'anfield', invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator(`input[name="stadium"][value="${stadium}"]`).check()
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(self(page)).toHaveAttribute('data-z', /\d/)
  await expect(hub(page)).toBeVisible()
  return self(page)
}

/** Out of the tunnel to a metre or so in front of a counter. */
async function toCounter(page: Page, actor: Locator, stall: typeof FOOD_TRUCK) {
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
  await walkToPoint(page, actor, stallCounter(stall))
}

test('푸드트럭: 다가가 E로 열고 다섯 단계를 거쳐 쿠팡이츠로 넘기면 치킨 상자를 든다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '치킨주문팬')
    await enter(friend, '같이먹을팬', 'anfield', page.url())
    await expect(peer(friend, '치킨주문팬')).toHaveCount(1)

    // Walking from the tunnel, the hub only points the way; the order window opens at the counter.
    await hub(page).getByRole('button', { name: '걸어서 가기', exact: true }).click()
    await hub(page).getByRole('button', { name: /쿠팡이츠 푸드트럭/ }).click()
    await expect(order(page)).toHaveCount(0)
    await expect(hub(page).getByRole('status')).toContainText('쿠팡이츠 푸드트럭')

    await toCounter(page, actor, FOOD_TRUCK)
    await expect(page.locator('.stall-button[data-stall="truck"]')).toBeVisible()
    await page.locator('canvas').click({ position: { x: 20, y: 20 } })
    await page.keyboard.press('e')
    await expect(order(page)).toBeVisible()
    await expect(step(page)).toContainText('1/5 매장')
    // The square serves no alcohol.
    await expect(order(page)).not.toContainText(/맥주|치맥/)

    await order(page).getByRole('button', { name: /골든골 반반/ }).click()
    await expect(step(page)).toContainText('2/5 메뉴 선택')
    await order(page).getByRole('checkbox', { name: /감자튀김/ }).check()
    await order(page).getByRole('button', { name: '수량 늘리기', exact: true }).click()
    await expect(order(page).getByRole('button', { name: '다음 · ₩48,000', exact: true })).toBeVisible()
    // Going back and choosing again starts the options afresh.
    await order(page).getByRole('button', { name: '이전 단계', exact: true }).click()
    await expect(step(page)).toContainText('1/5 매장')
    await order(page).getByRole('button', { name: /골든골 반반/ }).click()
    await order(page).getByRole('button', { name: '다음 · ₩21,000', exact: true }).click()

    await expect(step(page)).toContainText('3/5 배달 시간')
    await expect(order(page).getByRole('button', { name: /킥오프에 맞춰 도착/ })).toHaveAttribute('aria-pressed', 'true')
    await order(page).getByRole('switch', { name: '응원 친구와 함께 주문', exact: true }).click()
    await expect(order(page)).toContainText('같은 방 친구 1명과 나눠 내요 · 1인 ₩10,500')
    await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()

    await expect(step(page)).toContainText('4/5 주문 확인')
    await expect(order(page).locator('.stall-total')).toContainText('₩21,000')
    await expect(order(page)).toContainText('실제 주문·결제·배송은 일어나지 않고')
    await expect(actor).toHaveAttribute('data-snack', '')
    await order(page).getByRole('button', { name: '쿠팡이츠에서 결제하기 →', exact: true }).click()

    await expect(step(page)).toContainText('5/5 주문 완료')
    await expect(order(page)).toContainText('쿠팡이츠로 주문을 넘겼어요')
    await expect(actor).toHaveAttribute('data-snack', 'chicken')
    await expect(peer(friend, '치킨주문팬')).toHaveAttribute('data-snack', 'chicken')
    await expect(order(page).getByRole('button', { name: '이전 단계', exact: true })).toHaveCount(0)
    await order(page).getByRole('button', { name: '광장으로 돌아가기', exact: true }).click()
    await expect(order(page)).toHaveCount(0)
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('굿즈 가판대: 실물 주문을 쿠팡으로 넘기면 아바타가 같은 굿즈를 바로 착용한다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const actor = await enter(page, '굿즈구경팬')
  await toCounter(page, actor, MERCH_STALL)
  await page.locator('.stall-button[data-stall="stall"]').click()
  await expect(order(page)).toBeVisible()
  await expect(step(page)).toContainText('리버풀 굿즈 · 쿠팡 로켓배송 · 1/5 스토어')
  // Anfield's fans wear scarves, so its stall sells a muffler and no flag.
  await expect(order(page).getByRole('button', { name: /응원 머플러/ })).toBeVisible()
  await expect(order(page).getByRole('button', { name: /응원 깃발/ })).toHaveCount(0)

  // A shirt with the fan's own name: letters and digits are cleaned as they are typed.
  await order(page).getByRole('button', { name: /홈 유니폼/ }).click()
  await order(page).getByRole('group', { name: '사이즈', exact: true }).getByRole('button', { name: 'XL', exact: true }).click()
  await order(page).getByRole('group', { name: '마킹', exact: true }).getByRole('button', { name: '내 이름', exact: true }).click()
  await order(page).getByLabel('마킹 이름', { exact: true }).fill('kim<7>민재')
  await order(page).getByLabel('마킹 번호', { exact: true }).pressSequentially('1x2')
  await expect(order(page).getByLabel('마킹 이름', { exact: true })).toHaveValue('KIM')
  await expect(order(page).getByLabel('마킹 번호', { exact: true })).toHaveValue('12')
  await expect(order(page).getByRole('img', { name: '등 마킹 KIM 12', exact: true })).toBeVisible()
  await order(page).getByRole('button', { name: '다음 · ₩104,000', exact: true }).click()
  await expect(order(page).getByRole('button', { name: /로켓배송/ })).toHaveAttribute('aria-pressed', 'true')
  await order(page).getByRole('switch', { name: '응원 친구에게 선물하기', exact: true }).click()
  await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await expect(order(page)).toContainText('XL · KIM 12')
  await expect(order(page)).toContainText('응원 친구 (선물)')
  await expect(order(page).locator('.stall-total')).toContainText('₩104,000')
  // Leaving before the hand-off changes nothing on the avatar.
  await page.keyboard.press('Escape')
  await expect(order(page)).toHaveCount(0)
  await expect(actor).toHaveAttribute('data-hat', 'none')

  // A cap: the hand-off puts the matching cap on the bear at once.
  await page.locator('.stall-button[data-stall="stall"]').click()
  await expect(step(page)).toContainText('1/5 스토어')
  await order(page).getByRole('button', { name: /엠블럼 볼캡/ }).click()
  await order(page).getByRole('button', { name: '다음 · ₩32,000', exact: true }).click()
  await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await order(page).getByRole('button', { name: '쿠팡에서 결제하기 →', exact: true }).click()
  await expect(order(page)).toContainText('쿠팡으로 주문을 넘겼어요')
  await expect(order(page).getByRole('status')).toContainText('응원 캡을 착용했어요')
  await expect(actor).toHaveAttribute('data-hat', 'cap')
  await order(page).getByRole('button', { name: '광장으로 돌아가기', exact: true }).click()

  // A muffler becomes the scarf the fan wears into the ground.
  await page.locator('.stall-button[data-stall="stall"]').click()
  await order(page).getByRole('button', { name: /응원 머플러/ }).click()
  await order(page).getByRole('button', { name: '다음 · ₩25,000', exact: true }).click()
  await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await order(page).getByRole('button', { name: '쿠팡에서 결제하기 →', exact: true }).click()
  await expect(actor).toHaveAttribute('data-equipment', 'scarf')
  expect(errors).toEqual([])
})
