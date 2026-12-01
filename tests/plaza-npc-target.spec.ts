import { expect, test } from '@playwright/test'
import { MERCH_STALL } from '../shared/plazaStalls'
import { getStadiumAtmosphere } from '../shared/stadiumAtmosphere'
import { lookAt, walkToPoint } from './world-helpers'

test('같은 자리에서 안내원을 보면 E로 길을 묻고, 가판대를 보면 굿즈를 구경한다', async ({ page }, info) => {
  await page.goto('/')
  await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill('광장길찾기')
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveAttribute('data-z', /\d/)
  await page.getByRole('button', { name: '1인칭으로 전환' }).click()
  await walkToPoint(page, actor, { x: 2.45, z: 20 }, true)
  const guide = getStadiumAtmosphere('anfield')!.staff.find(npc => npc.role === 'guide')!
  // Guide and merchandise counter are both in reach of this spot. Only the camera turns.
  await walkToPoint(page, actor, { x: 4.25, z: 27.6 })
  await lookAt(page, { ...guide, y: 1.45 })
  const talk = page.getByRole('button', { name: /길 물어보기/ })
  const stall = page.locator('.stall-button[data-stall="stall"]')
  await expect(talk).toBeVisible()
  await expect(stall).toHaveCount(0)
  await page.keyboard.press('e')
  const guideDialog = page.getByRole('dialog', { name: '광장 안내원' })
  await expect(guideDialog).toBeVisible()
  await guideDialog.getByRole('button', { name: '광장을 둘러보고 싶어요' }).click()
  await expect(guideDialog).not.toBeVisible()
  const hub = page.getByRole('region', { name: '경기일 팬 광장', exact: true })
  await expect(hub.getByRole('status')).toContainText('구단 이야기 NPC')
  await expect(page.locator('.matchday-place-label').filter({ hasText: '구단 이야기 NPC ↓' })).toHaveCount(1)
  await expect(page.locator('canvas')).toHaveAttribute('data-guide-pointing', 'true')
  const speech = page.locator('.world-card .avatar-speech')
  await expect(speech.filter({ hasText: '파란 옷' })).toBeVisible()
  await page.locator('.world-card').screenshot({ path: info.outputPath('guide-directions.png') })

  await talk.click()
  await guideDialog.getByRole('button', { name: '경기장으로 가고 싶어요' }).click()
  await expect(guideDialog).not.toBeVisible()
  await expect(hub.getByRole('status')).toContainText('경기장 입구')
  await expect(page.locator('.matchday-place-label').filter({ hasText: '경기장 입구 ↓' })).toHaveCount(1)
  await expect(speech.filter({ hasText: '터널로 들어가세요' })).toBeVisible()

  await lookAt(page, { ...MERCH_STALL, y: 1.45 })
  await expect(talk).toHaveCount(0)
  await expect(stall).toBeVisible()
  await page.keyboard.press('e')
  await expect(page.getByTestId('stall-order-step')).toContainText('1/5 스토어')
})
