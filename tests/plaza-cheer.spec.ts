import { expect, test } from '@playwright/test'
import { lookAt, walkToPoint } from './world-helpers'

test('광장에서 응원하면 가까운 팬이 박수로 답하고 조용한 관람에서는 일상을 이어간다', async ({ page }, info) => {
  await page.goto('/')
  await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill('응원산책팬')
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const self = page.locator('[data-self="true"]'), canvas = page.locator('canvas')
  await expect(self).toHaveAttribute('data-z', /\d/)
  await page.getByRole('button', { name: '1인칭으로 전환' }).click()
  for (const point of [{ x: 2.45, z: 20 }, { x: 2.45, z: 38 }, { x: 12.1, z: 54.8 }]) {
    await walkToPoint(page, self, point, true)
  }
  await lookAt(page, { x: 10.7, y: 1.35, z: 51.6 })
  const cheer = page.getByRole('button', { name: '응원하기', exact: true })
  await cheer.click()
  await expect(canvas).toHaveAttribute('data-plaza-clapping', /^[1-9]/)
  await page.locator('.world-card').screenshot({ path: info.outputPath('plaza-clap.png') })
  await expect(canvas).toHaveAttribute('data-plaza-clapping', '0')
  await expect(self).toHaveAttribute('data-emote', '')

  await page.getByRole('checkbox', { name: '조용한 관람' }).check()
  await cheer.click()
  await expect(self).toHaveAttribute('data-emote', 'cheer')
  // Observe the entire response window; an immediate zero alone precedes even a normal clap.
  const peak = await canvas.evaluate(async element => {
    const stop = performance.now() + 2500
    let max = 0
    while (performance.now() < stop) {
      max = Math.max(max, Number(element.dataset.plazaClapping))
      await new Promise(requestAnimationFrame)
    }
    return max
  })
  expect(peak).toBe(0)
})
