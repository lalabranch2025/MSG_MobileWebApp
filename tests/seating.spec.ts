import { devices, expect, test, type Page } from '@playwright/test'
import { PerspectiveCamera, Vector3 } from 'three'
import { SEAT_BY_ID, type Seat } from '../shared/seats'

async function directEntry(page: Page, name: string, invitation = '/') {
  await page.goto(invitation)
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
}

// Project a chair in the initial follow view so the test clicks its rendered mesh.
async function chairOnScreen(page: Page, seat: Seat) {
  const canvas = page.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('경기장 캔버스를 찾을 수 없습니다.')
  const position = await canvas.evaluate(el => ({
    x: Number(el.dataset.cameraX), y: Number(el.dataset.cameraY), z: Number(el.dataset.cameraZ),
  }))
  const camera = new PerspectiveCamera(58, box.width / box.height, 0.06, 140)
  camera.position.set(position.x, position.y, position.z)
  const actor = page.locator('[data-self="true"]')
  camera.lookAt(Number(await actor.getAttribute('data-x')), 2.72, Number(await actor.getAttribute('data-z')) - 1.55)
  camera.updateMatrixWorld()
  const ndc = new Vector3(seat.x, seat.y + 0.31, seat.z + 0.18).project(camera)
  const x = box.x + (ndc.x + 1) * box.width / 2
  const y = box.y + (1 - ndc.y) * box.height / 2
  expect(await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.tagName, { x, y })).toBe('CANVAS')
  return { x, y }
}

test('지정한 의자에 앉아 응원하고 서로의 착석과 일어서기를 본다', async ({ page, browser, baseURL }, info) => {
  const other = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const friend = await other.newPage()
    await directEntry(page, '의자팬')
    await directEntry(friend, '옆자리팬', page.url())
    const self = page.locator('[data-self="true"]')
    const remote = friend.locator('[data-self="false"]').filter({ hasText: '의자팬' })
    const initial = await self.getAttribute('data-x')
    const seat = SEAT_BY_ID.get('terrace-0-0-2')!
    const { x, y } = await chairOnScreen(page, seat)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 35, y)
    await page.mouse.move(x, y)
    await page.mouse.up()
    // Give the server time to broadcast a seat change if dragging generated a click.
    await page.waitForTimeout(300)
    await expect(self).not.toHaveAttribute('data-seat-id', /.+/)
    await page.mouse.click(x, y)
    await expect(self).toHaveAttribute('data-seat-id', seat.id)
    await expect(remote).toHaveAttribute('data-seat-id', seat.id)
    await expect.poll(async () => Number(await self.getAttribute('data-x'))).toBeCloseTo(seat.x, 2)
    await page.keyboard.down('KeyW')
    try { await page.waitForTimeout(400) } finally { await page.keyboard.up('KeyW') }
    await expect.poll(async () => Number(await self.getAttribute('data-z'))).toBeCloseTo(seat.z, 2)
    await friend.getByRole('button', { name: '앉기', exact: true }).tap()
    const friendAvatar = friend.locator('[data-self="true"]')
    await expect(friendAvatar).toHaveAttribute('data-seat-id', /.+/)
    expect(await friendAvatar.getAttribute('data-seat-id')).not.toBe(seat.id)
    await page.getByRole('button', { name: '응원하기', exact: true }).click()
    await expect(remote).toHaveAttribute('data-arms-raised', 'true')
    await expect(remote).toHaveAttribute('data-seat-id', seat.id)
    await page.getByRole('button', { name: '집중 보기', exact: true }).click()
    await page.getByRole('button', { name: '응원석으로', exact: true }).click()
    await expect(self).toHaveAttribute('data-seat-id', seat.id)
    await page.screenshot({ path: info.outputPath('seated-fans.png') })
    const canvas = page.locator('canvas')
    const cameraZ = async () => Number(await canvas.getAttribute('data-camera-z'))
    const originalZ = await cameraZ()
    await canvas.hover()
    await page.mouse.wheel(0, -240)
    await expect.poll(cameraZ).toBeLessThan(originalZ - 0.3)
    await friend.getByRole('button', { name: '일어서기', exact: true }).tap()
    await expect(friendAvatar).not.toHaveAttribute('data-seat-id', /.+/)
    // Landscape fullscreen leaves the chair clear of the portrait touch controls.
    await friend.setViewportSize({ width: 915, height: 412 })
    await friend.getByRole('button', { name: '전체 화면', exact: true }).tap()
    await expect(friend.locator('.world-card')).toHaveClass(/expanded/)
    const otherSeat = SEAT_BY_ID.get('terrace-1-0-0')!
    const chair = await chairOnScreen(friend, otherSeat)
    await friend.touchscreen.tap(chair.x, chair.y)
    await expect(friendAvatar).toHaveAttribute('data-seat-id', otherSeat.id)
    await page.keyboard.press('e')
    await expect(self).not.toHaveAttribute('data-seat-id', /.+/)
    await expect(remote).not.toHaveAttribute('data-seat-id', /.+/)
    await expect.poll(async () => Number(await self.getAttribute('data-x'))).toBeCloseTo(Number(initial), 2)
    await page.keyboard.press('e')
    await expect(self).toHaveAttribute('data-seat-id', /.+/)
  } finally { await other.close() }
})
