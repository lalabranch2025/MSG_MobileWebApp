import { expect, test } from '@playwright/test'
import { Vector3 } from 'three'
import { getStadium } from '../shared/stadiums'
import { tunnelGateSign } from '../client/src/world/stadiums/tunnelSign'
import { cameraFor, lookAt, walkToPoint } from './world-helpers'

// The sign's lettering colour (ClubStadium textures.gate), drawn unlit and without tone mapping.
const CREAM = [0xff, 0xf4, 0xdb]

// The tunnel sign used to sit above the ceiling, where the roof hid it. Look up at it from
// inside the tunnel and count lettering pixels where it should be. The material draws front
// faces only, so a sign turned to face the pitch (mirrored from here) would show nothing.
test('네 구장 터널 안에서 출구 위 글자판이 읽힌다', async ({ page }) => {
  test.setTimeout(180_000)
  for (const stadiumId of ['anfield', 'tottenham', 'old-trafford', 'emirates']) {
    const { layout } = getStadium(stadiumId)
    const sign = tunnelGateSign(layout).sign
    await page.goto('/')
    await page.locator(`input[name="stadium"][value="${stadiumId}"]`).check()
    await page.getByLabel('닉네임', { exact: true }).fill('터널팬')
    await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const actor = page.locator('[data-self="true"]')
    await expect(actor).toHaveAttribute('data-z', /\d/)
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await walkToPoint(page, actor, { x: layout.tunnel.x, z: layout.tunnel.frontZ + 2.4 })
    await lookAt(page, sign)
    const { camera, box } = await cameraFor(page)
    const corners = [-1, 1].flatMap(sx => [-1, 1].map(sy => new Vector3(
      sign.x + sx * sign.width * 0.4, sign.y + sy * sign.height * 0.4, sign.z).project(camera)))
    const xs = corners.map(p => box.x + (p.x + 1) * box.width / 2), ys = corners.map(p => box.y + (1 - p.y) * box.height / 2)
    const clip = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
    expect(clip.width).toBeGreaterThan(200)
    const shot = (await page.screenshot({ clip })).toString('base64')
    const lettering = await page.evaluate(async ({ shot, cream }) => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + shot
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let matches = 0
      for (let i = 0; i < data.length; i += 4) {
        if (cream.every((value, channel) => Math.abs(data[i + channel] - value) < 20)) matches++
      }
      return matches / (data.length / 4)
    }, { shot, cream: CREAM })
    expect(lettering, stadiumId).toBeGreaterThan(0.05)
  }
})
