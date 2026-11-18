import { devices, expect, test, type Page } from '@playwright/test'
import { PerspectiveCamera, Vector3 } from 'three'
import type { Seat } from '../shared/seats'
import { getStadium } from '../shared/stadiums'

const SEAT_BY_ID = getStadium('anfield').layout.seatById

async function directEntry(page: Page, name: string, invitation = '/') {
  await page.goto(invitation)
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
}

// Project the real rotated chair using the camera's measured orientation.
// Its heading can differ from the avatar after orbiting or collision compression.
async function chairOnScreen(page: Page, seat: Seat) {
  const canvas = page.locator('canvas')
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('경기장 캔버스를 찾을 수 없습니다.')
  const position = await canvas.evaluate(el => ({
    x: Number(el.dataset.cameraX), y: Number(el.dataset.cameraY), z: Number(el.dataset.cameraZ),
    fov: Number(el.dataset.cameraFov),
    quaternion: el.dataset.cameraQuaternion?.split(',').map(Number),
  }))
  expect(position.quaternion).toHaveLength(4)
  const camera = new PerspectiveCamera(position.fov, box.width / box.height, 0.06, 550)
  camera.position.set(position.x, position.y, position.z)
  camera.quaternion.fromArray(position.quaternion!)
  camera.updateMatrixWorld()
  const ndc = new Vector3(seat.x - Math.sin(seat.yaw) * 0.20, seat.y + 0.20,
    seat.z - Math.cos(seat.yaw) * 0.20).project(camera)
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
    // The rear row is visible from this entrance; forward rows are behind its backrests.
    const seat = SEAT_BY_ID.get('terrace-0-2-2')!
    const { x, y } = await chairOnScreen(page, seat)
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 35, y)
    await page.mouse.move(x, y)
    await page.mouse.up()
    // Give the server time to broadcast a seat change if dragging generated a click.
    await page.waitForTimeout(300)
    await expect(self).not.toHaveAttribute('data-seat-id', /.+/)
    const target = await chairOnScreen(page, seat)
    await page.mouse.click(target.x, target.y)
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
    const otherSeat = SEAT_BY_ID.get('terrace-0-2-1')!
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

test('표시된 빈 의자에 앉아 3인칭과 1인칭에서 전광판을 바라보고 다시 둘러본다', async ({ page }) => {
  await directEntry(page, '좌석안내팬')
  const self = page.locator('[data-self="true"]')
  const world = page.getByLabel('스포츠 라운지 3D 월드', { exact: true })
  const canvas = world.locator('canvas')
  const sit = page.getByRole('button', { name: '앉기', exact: true })
  await expect(world).toHaveAttribute('data-preview-seat', /.+/)
  const previewId = await world.getAttribute('data-preview-seat')
  const seat = SEAT_BY_ID.get(previewId!)!
  await expect(sit).toHaveAttribute('title', seat.label)
  const aim = page.getByRole('button', { name: '전광판 바라보기', exact: true })
  await expect(aim).toBeHidden()
  await sit.click()
  await expect(self).toHaveAttribute('data-seat-id', seat.id)
  await expect(world).not.toHaveAttribute('data-preview-seat', /.+/)
  const boardError = () => canvas.evaluate(el => Math.hypot(Number(el.dataset.boardX), Number(el.dataset.boardY)))
  for (const mode of ['follow', 'first-person']) {
    if (mode === 'first-person') await page.getByRole('button', { name: '1인칭으로 전환' }).click()
    await aim.click()
    await expect(canvas).toHaveAttribute('data-camera-mode', mode)
    await expect(canvas).toHaveAttribute('data-board-visible', 'true')
    await expect.poll(boardError).toBeLessThan(0.02)
    const box = await canvas.boundingBox()
    if (!box) throw new Error('경기장 캔버스를 찾을 수 없습니다.')
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 48, y + 22, { steps: 4 })
    await page.mouse.up()
    await expect.poll(boardError).toBeGreaterThan(0.1)
    await expect(self).toHaveAttribute('data-seat-id', seat.id)
  }
  await page.getByRole('button', { name: '일어서기', exact: true }).click()
  await expect(aim).toBeHidden()
  await expect(world).toHaveAttribute('data-preview-seat', /.+/)
})

test('터치 시점 감도가 같은 거리의 손가락 드래그에만 적용된다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    await directEntry(page, '감도확인팬')
    await page.getByRole('button', { name: '앉기', exact: true }).tap()
    await page.getByRole('button', { name: '1인칭으로 전환' }).tap()
    const canvas = page.locator('canvas')
    await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
    const session = await phone.newCDPSession(page)
    const boardX = () => canvas.evaluate(el => Math.abs(Number(el.dataset.boardX)))
    async function pan(input: 'touch' | 'mouse') {
      await page.getByRole('button', { name: '전광판 바라보기', exact: true }).tap()
      await expect.poll(boardX).toBeLessThan(0.02)
      await canvas.scrollIntoViewIfNeeded()
      const box = await canvas.boundingBox()
      if (!box) throw new Error('경기장 캔버스를 찾을 수 없습니다.')
      const x = Math.round(box.x + box.width * 0.5), y = Math.round(box.y + box.height * 0.45)
      expect(await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.tagName, { x, y })).toBe('CANVAS')
      if (input === 'touch') {
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 35, y, id: 1 }] })
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      } else {
        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 35, y)
        await page.mouse.up()
      }
      await expect.poll(boardX).toBeGreaterThan(0.05)
      return boardX()
    }
    async function sample(sensitivity: string) {
      await page.getByRole('button', { name: '조작 설정', exact: true }).tap()
      await page.getByLabel('터치 시점 감도').selectOption(sensitivity)
      await page.getByRole('button', { name: '가이드 닫기' }).tap()
      return { touch: await pan('touch'), mouse: await pan('mouse') }
    }
    const low = await sample('0.65')
    const high = await sample('1.5')
    expect(high.touch).toBeGreaterThan(low.touch * 1.8)
    expect(high.mouse).toBeCloseTo(low.mouse, 2)
  } finally { await phone.close() }
})
