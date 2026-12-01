import { expect, test, type Page } from '@playwright/test'
import { lookAt, walkToPoint } from './world-helpers'

async function enterGallery(page: Page, name: string, position: { x: number; z: number }, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const self = page.locator('[data-self="true"]')
  await expect(self).toHaveAttribute('data-z', /\d/)
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  for (const waypoint of [{ x: 2.45, z: 20 }, { x: 2.45, z: 38 }, position]) {
    await walkToPoint(page, self, waypoint, true)
  }
  await lookAt(page, { x: 16, y: 1.4, z: 54 })
  return self
}

test('갤러리에서 이야기를 듣고 NPC와 든 스카프가 동행에게도 보이고 원래 소품으로 돌아간다', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(150_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
  try {
    const host = await enterGallery(page, '이야기손님', { x: 13.2, z: 53.8 })
    const friend = await other.newPage()
    await enterGallery(friend, '갤러리동행', { x: 11.5, z: 50.6 }, page.url())
    const hostOnPeer = friend.locator('[data-self="false"]').filter({ hasText: '이야기손님' })
    const originalEquipment = await host.getAttribute('data-equipment')
    await page.bringToFront()
    await expect(page.getByRole('button', { name: /스카프 이야기 듣기/ })).toBeVisible()
    await page.keyboard.press('e')
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: /왜.*스카프/ }).click()
    const raise = dialog.getByRole('button', { name: '함께 스카프 들기', exact: true })
    await expect(raise).toBeVisible()
    await dialog.screenshot({ path: info.outputPath('gallery-story.png') })
    await raise.click()
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('canvas')).toHaveAttribute('data-gallery-scarf-raised', 'true')
    await expect(page.getByRole('button', { name: /스카프 이야기 듣기/ })).toHaveCount(0)
    await expect(hostOnPeer).toHaveAttribute('data-scarf-raised', 'true')
    await expect(friend.locator('canvas')).toHaveAttribute('data-gallery-scarf-raised', 'true')
    await expect(hostOnPeer).toHaveAttribute('data-arms-raised', 'true')
    await page.locator('.world-card').screenshot({ path: info.outputPath('gallery-first-person.png') })
    await friend.locator('.world-card').screenshot({ path: info.outputPath('gallery-together.png') })
    await expect(hostOnPeer).toHaveAttribute('data-scarf-raised', 'false')
    await expect(page.locator('canvas')).toHaveAttribute('data-gallery-scarf-raised', 'false')
    expect(await hostOnPeer.getAttribute('data-equipment')).toBe(originalEquipment)
    expect(await host.getAttribute('data-equipment')).toBe(originalEquipment)

    // Try again with a scarf already worn. The borrowed scarf must not replace the equipped one.
    await page.getByRole('button', { name: /스카프 이야기 듣기/ }).click()
    await dialog.getByRole('button', { name: '팬 제작소 이용하기' }).click()
    await dialog.getByRole('button', { name: /^응원 스카프/ }).click()
    await expect(hostOnPeer).toHaveAttribute('data-equipment', 'scarf')
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: /스카프 이야기 듣기/ }).click()
    await dialog.getByRole('button', { name: /왜.*스카프/ }).click()
    await raise.click()
    await expect(hostOnPeer).toHaveAttribute('data-scarf-raised', 'true')
    await expect(hostOnPeer).toHaveAttribute('data-scarf-raised', 'false')
    await expect(hostOnPeer).toHaveAttribute('data-equipment', 'scarf')
  } finally {
    await other.close()
  }
})
