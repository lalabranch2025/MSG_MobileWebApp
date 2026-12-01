import { expect, test, type Locator, type Page } from '@playwright/test'
import { PLAZA_PHOTOGRAPHER } from '../shared/matchdayPlaces'
import { actorPosition, lookAt, walkToPoint } from './world-helpers'

async function enter(page: Page, name: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) {
    await page.locator('input[name="stadium"][value="anfield"]').check()
    // The photographer must show the first-person subject's own kit and hat in the print.
    await page.locator('.my-bear').getByRole('button', { name: '꾸미기' }).click()
    const locker = page.locator('dialog.avatar-locker[open]')
    await locker.locator('.locker-item').filter({ hasText: /^토트넘/ }).click()
    await locker.getByRole('tab', { name: '모자' }).click()
    await locker.locator('.locker-item').filter({ hasText: /^비니/ }).click()
    await locker.getByRole('button', { name: '완료' }).click()
  }
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveAttribute('data-z', /\d/)
  await page.getByRole('button', { name: '1인칭으로 전환' }).click()
  return actor
}

async function toWaterfront(page: Page, actor: Locator, x: number) {
  for (const target of [{ x: 2.45, z: 20 }, { x: 2.45, z: 40 }, { x, z: 61 }]) {
    await walkToPoint(page, actor, target, true)
  }
  await lookAt(page, { ...PLAZA_PHOTOGRAPHER, y: 1.5 })
}

test('수변 사진사가 1인칭 팬의 독사진과 동행 사진을 찍어 실제 기념 관람권으로 남긴다', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(180_000)
  const companion = await browser.newContext({ baseURL })
  try {
    const actor = await enter(page, '사진을부탁한팬')
    const friend = await companion.newPage()
    const other = await enter(friend, '같이찍은팬', page.url())
    await toWaterfront(page, actor, 4.2)
    const request = page.getByRole('button', { name: /사진 부탁하기/ })
    await expect(request).toBeVisible()
    await page.keyboard.press('e')
    const talk = page.getByRole('dialog', { name: '수변 사진사' })
    const together = talk.getByRole('button', { name: '동행과 찍기' })
    await expect(together).toBeDisabled()
    await talk.getByRole('button', { name: '혼자 찍기' }).click()
    const countdown = page.getByLabel('촬영 카운트다운', { exact: true })
    await expect(countdown).toBeVisible()
    await page.getByRole('button', { name: '촬영 취소' }).click()
    await expect(countdown).toHaveCount(0)
    await expect(request).toBeVisible()

    await toWaterfront(friend, other, 6)
    await page.bringToFront()
    const before = await actorPosition(actor)
    await request.click()
    await talk.getByRole('button', { name: '혼자 찍기' }).click()
    const preview = page.getByRole('img', { name: '수변 사진사가 찍은 사진' })
    await expect(preview).toBeVisible()
    await expect(page.locator('.memory-people')).toContainText('사진을부탁한팬')
    await expect(page.locator('.memory-people')).not.toContainText('같이찍은팬')
    await preview.screenshot({ path: info.outputPath('waterfront-solo.png') })
    await page.getByRole('button', { name: '다시 찍기' }).click()
    await expect(together).toBeEnabled()
    await together.click()
    await expect(countdown).toBeVisible()
    await expect(countdown.locator('strong')).toHaveText('2')
    await page.locator('.world-card').screenshot({ path: info.outputPath('waterfront-countdown.png') })
    await expect(preview).toBeVisible()
    await preview.screenshot({ path: info.outputPath('waterfront-group.png') })
    await expect(page.locator('.memory-people')).toContainText('같이찍은팬')
    await page.getByRole('button', { name: '이 사진으로 관람권 만들기' }).click()
    const ticket = page.getByRole('img', { name: /안필드.*경기일 사진 포함/ })
    await expect(ticket).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: '이 브라우저에 보관했어요' })).toBeVisible()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'PNG로 내려받기' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.png$/)
    await file.saveAs(info.outputPath('waterfront-ticket.png'))
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
    expect(await actorPosition(actor)).toEqual(before)
  } finally { await companion.close() }
})
