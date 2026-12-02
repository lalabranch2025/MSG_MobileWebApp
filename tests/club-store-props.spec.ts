import { expect, test, type Page } from '@playwright/test'
import { getStadiumAtmosphere } from '../shared/stadiumAtmosphere'
import { lookAt, walkToPoint } from './world-helpers'

const centreX = 2.45
const hub = (page: Page) => page.getByRole('region', { name: '경기일 팬 광장', exact: true })
const self = (page: Page) => page.locator('[data-self="true"]')
const peer = (page: Page, nickname: string) => page.locator('[data-self="false"]').filter({ hasText: nickname })

async function enter(page: Page, nickname: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(self(page)).toHaveAttribute('data-z', /\d/)
  await expect(hub(page)).toBeVisible()
  return self(page)
}

test('소품 없이 들어온 팬이 클럽 스토어 NPC에게 E로 응원도구를 고르고, 동행도 그 소품을 본다', async ({ page, browser, baseURL }, info) => {
  const other = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    // No locker visit: the fan walks in with free hands, and the plaza panel says where to get a prop.
    const actor = await enter(page, '빈손팬')
    await expect(actor).toHaveAttribute('data-equipment', '')
    await expect(hub(page)).toContainText('소품 없음 · 클럽 스토어 NPC에게서 고를 수 있어요')
    await enter(friend, '동행팬', page.url())

    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
    await walkToPoint(page, actor, { x: centreX, z: 36 }, true)
    const store = getStadiumAtmosphere('anfield')!.staff.find(npc => npc.role === 'shop')!
    await walkToPoint(page, actor, { x: store.x + 2.6, z: store.z }, true)
    await lookAt(page, { x: store.x, y: 1.45, z: store.z })
    const talk = page.locator('.seat-action button[data-npc="shop"]')
    await expect(talk).toContainText('소품 고르기')
    await expect(talk).toContainText('클럽 스토어 NPC')
    await page.keyboard.press('e')

    const dialog = page.getByRole('dialog', { name: '클럽 스토어', exact: true })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('빈손으로 오셨네요')
    await expect(dialog.getByRole('group', { name: '팀 소품' }).getByRole('button')).toHaveText([/^응원 스카프/])
    const tools = dialog.getByRole('group', { name: '응원도구' }).getByRole('button')
    await expect(tools).toHaveText([/^치킨 응원봉/, /^축구공 나팔/, /^손바닥 짝짝이/, /^태극기/])
    await dialog.screenshot({ path: info.outputPath('club-store-empty.png') })

    await tools.filter({ hasText: '치킨 응원봉' }).click()
    await expect(actor).toHaveAttribute('data-equipment', 'chicken-lightstick')
    await expect(dialog).toContainText('지금 치킨 응원봉을 들고 계시네요')
    await expect(peer(friend, '빈손팬')).toHaveAttribute('data-equipment', 'chicken-lightstick')
    // Both screens draw the Blender model, not the code stand-in.
    await expect(page.locator('canvas').first()).toHaveAttribute('data-cheer-tool', 'blender')
    await expect(friend.locator('canvas').first()).toHaveAttribute('data-cheer-tool', 'blender')

    // Another tool replaces it; the greeting follows the particle of the new name.
    await tools.filter({ hasText: '태극기' }).click()
    await expect(actor).toHaveAttribute('data-equipment', 'taegeukgi')
    await expect(dialog).toContainText('지금 태극기를 들고 계시네요')
    await page.getByRole('button', { name: '팬 광장 닫기', exact: true }).click()
    await expect(dialog).not.toBeVisible()
    await expect(hub(page)).toContainText('착용 중 · 태극기')

    // The choice survives a reload, like a prop picked in the locker.
    await page.reload()
    await expect(self(page)).toHaveAttribute('data-equipment', 'taegeukgi')
    await page.locator('.world-card').screenshot({ path: info.outputPath('club-store-after.png') })
    expect(errors).toEqual([])
  } finally {
    await other.close()
  }
})
