import { expect, test, type Page } from '@playwright/test'
import { walkToPoint } from './world-helpers'
import { enter, screenshot } from './pub-helpers'

const panel = (page: Page) => page.getByRole('region', { name: '펍 활동' })
const order = (page: Page) => page.locator('dialog.stall-order')
const step = (page: Page) => order(page).getByTestId('stall-order-step')

test('펍: 바에서 집으로 음식을 주문해 같은 메뉴를 받아 들고, 굿즈 선반에서 산 머플러가 천장 보에 걸린다', async ({ page }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const actor = await enter(page, '펍주문손님')
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()

  // The bar: within reach of it the stage offers the order window on its food tab.
  await walkToPoint(page, actor, { x: 0, z: -5.3 })
  await page.locator('.stall-button[data-stall="truck"]').click()
  await expect(step(page)).toContainText('The Corner Flag · 쿠팡이츠 배달 · 1/5 매장')
  await expect(order(page).getByRole('tab', { name: '음식 주문', exact: true })).toHaveAttribute('aria-selected', 'true')
  // Nothing alcoholic is on the pub's menu either.
  await expect(order(page)).not.toContainText(/맥주|에일|라거|파인트/)
  await order(page).getByRole('button', { name: /^피시앤칩스/ }).click()
  await order(page).getByRole('checkbox', { name: /머시 피/ }).check()
  await order(page).getByRole('button', { name: '다음 · ₩18,000', exact: true }).click()
  await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await expect(actor).toHaveAttribute('data-carry', '')
  await order(page).getByRole('button', { name: '쿠팡이츠에서 결제하기 →', exact: true }).click()
  await expect(order(page).getByRole('status')).toContainText('피시앤칩스를 받아 들었어요')
  await expect(actor).toHaveAttribute('data-carry', 'fish-chips')
  await order(page).getByRole('button', { name: '돌아가기', exact: true }).click()

  // The merchandise shelf by the door opens the same window on its merchandise tab (E sits on the stools nearby).
  await walkToPoint(page, actor, { x: 5.2, z: -5.3 })
  await walkToPoint(page, actor, { x: 5.2, z: -1.3 })
  await walkToPoint(page, actor, { x: 6.5, z: -1.25 })
  await page.locator('.stall-button[data-stall="stall"]').click()
  await expect(step(page)).toContainText(/굿즈 · 쿠팡 로켓배송 · 1\/5 스토어/)
  await expect(order(page).getByRole('button', { name: /홈 유니폼/ })).toBeVisible()
  await expect(order(page).getByRole('button', { name: /엠블럼 볼캡/ })).toBeVisible()
  await order(page).getByRole('button', { name: /응원 머플러/ }).click()
  await expect(order(page)).toContainText('펍 천장 보에도 걸려요')
  await order(page).getByRole('button', { name: '다음 · ₩25,000', exact: true }).click()
  await order(page).getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await order(page).getByRole('button', { name: '쿠팡에서 결제하기 →', exact: true }).click()
  await expect(order(page).getByRole('status')).toContainText('천장 보에 걸렸어요')
  await order(page).getByRole('button', { name: '돌아가기', exact: true }).click()
  await page.getByRole('button', { name: '펍', exact: true }).click()
  await expect(panel(page).getByTestId('pub-scarves')).toContainText('천장 보에 걸린 팬 스카프 1개 · 내 스카프')

  // The pub panel reaches both services from anywhere in the room.
  const shop = panel(page).getByRole('region', { name: '주문과 구매' })
  await shop.getByRole('button', { name: '굿즈 보기', exact: true }).click()
  await expect(order(page).getByRole('tab', { name: '굿즈 구매', exact: true })).toHaveAttribute('aria-selected', 'true')
  await order(page).getByRole('tab', { name: '음식 주문', exact: true }).click()
  await expect(order(page).getByRole('button', { name: /^미트 파이/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(order(page)).toHaveCount(0)
  await page.getByRole('button', { name: '펍 패널 닫기' }).click()
  await page.waitForTimeout(600)
  await screenshot(page, 'merch-shelf.png')
  expect(errors).toEqual([])
})
