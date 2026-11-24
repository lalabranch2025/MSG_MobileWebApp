import { expect, test, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { chairOnScreen, lookAt } from './world-helpers'

// Blender-built chairs (assets/blender) replace the built-in boxes once the GLB loads.
// Either way the instanced chairs keep their seat identity, so sitting must work.
const SEAT = getStadium('anfield').layout.seatById.get('bowl-near-left-0-12')!

async function enter(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
}

async function sit(page: Page) {
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await lookAt(page, { x: SEAT.x, y: SEAT.y + 0.2, z: SEAT.z })
  const target = await chairOnScreen(page, SEAT)
  await page.mouse.click(target.x, target.y)
  await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-seat-id', SEAT.id)
}

test('Blender 의자 모형을 불러와 그 의자에 앉는다', async ({ page }) => {
  const model = page.waitForResponse(response => response.url().endsWith('/models/props/seat.glb') && response.ok())
  await enter(page, '모형팬')
  await model
  await expect(page.locator('canvas')).toHaveAttribute('data-seat-model', 'blender')
  await sit(page)
})

test('의자 모형을 받지 못해도 기본 의자로 앉는다', async ({ page }) => {
  await page.route('**/models/props/seat.glb', route => route.abort())
  const warned = page.waitForEvent('console', message => message.type() === 'warning' && message.text().includes('[model]'))
  await enter(page, '대체팬')
  await warned
  await expect(page.locator('canvas')).toHaveAttribute('data-seat-model', 'code')
  await sit(page)
})
