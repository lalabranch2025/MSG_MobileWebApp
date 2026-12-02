import { expect, test, type Page } from '@playwright/test'
import { clubHistory } from '../shared/clubHistory'
import { lookAt, walkToPoint } from './world-helpers'

/** Enter a home ground and stand by the storyteller at the gallery, looking at them. */
async function meetStoryteller(page: Page, stadium: string, name: string) {
  await page.goto('/')
  await page.locator(`input[name="stadium"][value="${stadium}"]`).check()
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const self = page.locator('[data-self="true"]')
  await expect(self).toHaveAttribute('data-z', /\d/)
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  for (const waypoint of [{ x: 2.45, z: 20 }, { x: 2.45, z: 38 }, { x: 13.2, z: 53.8 }]) {
    await walkToPoint(page, self, waypoint, true)
  }
  await lookAt(page, { x: 16, y: 1.4, z: 54 })
  const talk = page.getByRole('button', { name: /구단 이야기 듣기/ })
  await expect(talk).toBeVisible()
  await page.keyboard.press('e')
  const dialog = page.getByRole('dialog', { name: '구단 이야기 NPC' })
  await expect(dialog).toBeVisible()
  return { dialog, talk }
}

test('구단 이야기 NPC가 안필드 역사를 네 장으로 들려주고, 콥 스탠드를 가리킨 뒤 스카프로 이어진다', async ({ page }, info) => {
  test.setTimeout(150_000)
  const chapters = clubHistory('anfield')
  const { dialog, talk } = await meetStoryteller(page, 'anfield', '이야기듣는팬')
  await expect(dialog).toContainText('킥오프 전에 옛날이야기')
  await dialog.getByRole('button', { name: /우리 구단 이야기 들려주세요/ }).click()
  const step = dialog.locator('.club-history-step')
  await expect(step).toHaveText('구단 이야기 1/4 · 시작')
  await expect(dialog.locator('#club-history-text')).toHaveText(chapters[0].text)
  await expect(dialog.getByRole('button', { name: /보러 가기/ })).toHaveCount(0)
  await dialog.getByRole('button', { name: '다음 이야기', exact: true }).click()
  await expect(step).toHaveText('구단 이야기 2/4 · 이 구장')
  await dialog.screenshot({ path: info.outputPath('club-history-ground.png') })

  // Looking at the place closes the story, leaves a marker and the storyteller points at it.
  await dialog.getByRole('button', { name: /보러 가기/ }).click()
  await expect(dialog).not.toBeVisible()
  const hub = page.getByRole('region', { name: '경기일 팬 광장', exact: true })
  await expect(hub.getByRole('status')).toContainText('콥 스탠드')
  await expect(page.locator('.matchday-place-label').filter({ hasText: '콥 스탠드 ↓' })).toHaveCount(1)
  await expect(page.locator('canvas')).toHaveAttribute('data-pointing-role', 'club')
  await expect(page.locator('.world-card .avatar-speech').filter({ hasText: '콥 스탠드예요' })).toBeVisible()
  await page.locator('.world-card').screenshot({ path: info.outputPath('club-history-pointing.png') })
  await expect(page.locator('canvas')).toHaveAttribute('data-pointing-role', '', { timeout: 8_000 })

  // Coming back picks up where the story stopped.
  await talk.click()
  const resume = dialog.getByRole('button', { name: /이야기 이어서 듣기/ })
  await expect(resume).toContainText('2/4 · 이 구장')
  await resume.click()
  await dialog.getByRole('button', { name: '다음 이야기', exact: true }).click()
  await expect(step).toHaveText('구단 이야기 3/4 · 가장 빛난 날')
  await dialog.getByRole('button', { name: '다음 이야기', exact: true }).click()
  await expect(step).toHaveText('구단 이야기 4/4 · 기억하는 날')
  await expect(dialog.locator('#club-history-text')).toHaveClass(/club-history-solemn/)
  await expect(dialog.locator('#club-history-text')).toContainText('힐스버러')
  await expect(dialog.getByRole('button', { name: /보러 가기/ })).toHaveCount(0)
  await dialog.screenshot({ path: info.outputPath('club-history-memory.png') })
  await dialog.getByRole('button', { name: '그래서 스카프를 들어요', exact: true }).click()
  await expect(dialog).toContainText('그래서 저는 오늘도 이 스카프를 들어요')
  await dialog.getByRole('button', { name: '함께 스카프 들기', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('canvas')).toHaveAttribute('data-gallery-scarf-raised', 'true')

  // A finished story starts again from the beginning.
  await expect(page.locator('canvas')).toHaveAttribute('data-gallery-scarf-raised', 'false')
  await talk.click()
  await expect(dialog.getByRole('button', { name: /우리 구단 이야기 들려주세요/ })).toBeVisible()
})

test('토트넘의 구단 이야기 NPC는 토트넘 이야기를 하고 사우스 스탠드를 가리킨다', async ({ page }) => {
  test.setTimeout(120_000)
  const { dialog } = await meetStoryteller(page, 'tottenham', '스퍼스이야기')
  await dialog.getByRole('button', { name: /우리 구단 이야기 들려주세요/ }).click()
  await expect(dialog.locator('#club-history-text')).toContainText('1882년')
  await dialog.getByRole('button', { name: '다음 이야기', exact: true }).click()
  await dialog.getByRole('button', { name: /보러 가기/ }).click()
  await expect(page.locator('.matchday-place-label').filter({ hasText: '사우스 스탠드 ↓' })).toHaveCount(1)
  await expect(page.locator('canvas')).toHaveAttribute('data-pointing-role', 'club')
})
