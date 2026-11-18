import { devices, expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
const SEATS = getStadium('anfield').layout.seats

function readCamera(canvas: Locator) {
  return canvas.evaluate(el => {
    const { cameraX, cameraY, cameraZ } = (el as HTMLElement).dataset
    return { x: Number(cameraX), y: Number(cameraY), z: Number(cameraZ) }
  })
}

async function enterTerrace(page: Page, nickname: string) {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  const canvas = page.locator('.world-layer canvas')
  await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
  return canvas
}

function readActor(label: Locator) {
  return label.evaluate(el => {
    const { x, z } = (el as HTMLElement).dataset
    return { x: Number(x), z: Number(z) }
  })
}

async function pointOn(element: Locator, across = 0.5, down = 0.5) {
  const box = await element.boundingBox()
  if (!box) throw new Error('터치할 요소의 위치를 찾을 수 없습니다.')
  return { x: box.x + box.width * across, y: box.y + box.height * down }
}

test('마우스 드래그로 아바타 주위를 둘러보고 놓은 시점을 유지한다', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill('시점팬')
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  const canvas = page.locator('.world-layer canvas')
  const actor = page.locator('[data-self="true"]')
  await expect(canvas).toHaveAttribute('data-camera-kind', 'perspective')
  await expect(actor).toHaveAttribute('data-yaw', /\d/)
  const pose = () => actor.evaluate(el => ['data-x', 'data-z', 'data-yaw'].map(key => el.getAttribute(key)))
  const originalPose = await pose()
  const originalCamera = await readCamera(canvas)
  const bounds = await canvas.boundingBox()
  if (!bounds) throw new Error('3D 화면을 찾을 수 없습니다.')
  const x = bounds.x + bounds.width * 0.45
  const y = bounds.y + bounds.height * 0.55

  await page.mouse.move(x, y)
  await page.mouse.down({ button: 'left' })
  try {
    await page.mouse.move(x + 100, y, { steps: 6 })
    await expect.poll(async () => {
      const current = await readCamera(canvas)
      return Math.hypot(current.x - originalCamera.x, current.z - originalCamera.z)
    }).toBeGreaterThan(0.3)
    const horizontal = await readCamera(canvas)
    await page.mouse.move(x + 100, y + 60, { steps: 6 })
    await expect.poll(async () => Math.abs((await readCamera(canvas)).y - horizontal.y)).toBeGreaterThan(0.1)
  } finally { await page.mouse.up({ button: 'left' }) }

  // Allow easing to finish, then move far enough that a stuck drag would be obvious.
  const distance = (a: typeof originalCamera, b: typeof originalCamera) => Math.hypot(a.x-b.x, a.y-b.y, a.z-b.z)
  await expect.poll(async () => {
    const start = await readCamera(canvas)
    await page.waitForTimeout(250)
    return distance(start, await readCamera(canvas))
  }).toBeLessThan(0.025)
  const released = await readCamera(canvas)
  expect(distance(originalCamera, released)).toBeGreaterThan(0.3)
  await page.mouse.move(x - 140, y - 70, { steps: 8 })

  await page.getByRole('button', { name: '채팅', exact: true }).click()
  const chat = page.getByRole('textbox', { name: '채팅 메시지' })
  await chat.fill('응원석 시점 확인')
  await page.getByRole('button', { name: '채팅 닫기', exact: true }).click()
  await page.getByRole('button', { name: '집중 보기', exact: true }).click()
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 80, y + 35, { steps: 5 })
  await page.mouse.up()
  await page.getByRole('button', { name: '응원석으로', exact: true }).click()
  await expect(page.locator('[data-view="world"]')).toBeVisible()
  // The DOM projection updates around 10 Hz. Observe after at least one follow frame.
  await page.waitForTimeout(350)
  expect(distance(released, await readCamera(canvas))).toBeLessThan(0.06)
  expect(await pose()).toEqual(originalPose)

  // W follows the selected horizontal view even as the mascot turns to walk.
  const ax = Number(originalPose[0]), az = Number(originalPose[1])
  const vx = ax - released.x, vz = az - released.z
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => {
      const [px,pz] = await pose()
      return ((Number(px) - ax) * vx + (Number(pz) - az) * vz) / Math.hypot(vx,vz)
    }).toBeGreaterThan(0.4)
  } finally { await page.keyboard.up('KeyW') }

  const toggle = page.getByRole('button', { name: '카메라 시점 전환' })
  await toggle.click()
  await expect(canvas).toHaveAttribute('data-camera-mode','overview')
  await toggle.click()
  await expect(canvas).toHaveAttribute('data-camera-mode','follow')
})

test('터널에서 상하로 크게 드래그해도 카메라는 지붕 아래와 바닥 위에 머문다', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill('터널팬')
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const canvas = page.locator('.world-layer canvas')
  await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('터널 화면을 찾을 수 없습니다.')
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  try {
    await page.mouse.move(x, y + 235, { steps: 8 })
    await expect.poll(async () => (await readCamera(canvas)).y).toBeGreaterThan(3.6)
    expect((await readCamera(canvas)).y).toBeLessThan(4.2)
    await page.mouse.move(x, y - 215, { steps: 8 })
    await expect.poll(async () => (await readCamera(canvas)).y).toBeLessThan(1.6)
    expect((await readCamera(canvas)).y).toBeGreaterThan(0.3)
  } finally { await page.mouse.up() }
})

test('3D 화면에서만 휠로 거리를 조절하고 채팅과 집중 보기에서는 거리를 유지한다', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill('줌팬')
  await page.getByRole('button', { name:'바로 관람', exact:true }).click()
  const canvas = page.locator('.world-layer canvas')
  await expect(canvas).toHaveAttribute('data-camera-kind', 'perspective')
  const distance = () => canvas.evaluate(el => {
    const camera = (el as HTMLCanvasElement).dataset
    const player = document.querySelector<HTMLElement>('[data-self="true"]')!.dataset
    return Math.hypot(Number(camera.cameraX) - Number(player.x), Number(camera.cameraZ) - Number(player.z))
  })
  await expect.poll(distance).toBeGreaterThan(3)
  const original = await distance()
  const rect = await canvas.boundingBox()
  if (!rect) throw new Error('3D 화면을 찾을 수 없습니다.')
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  const scrollBefore = await page.evaluate(() => window.scrollY)
  await page.mouse.wheel(0, -2000)
  await expect.poll(distance).toBeLessThan(original * 0.47)
  expect(await distance()).toBeGreaterThan(original * 0.44)
  await page.mouse.wheel(0, 3000)
  await expect.poll(distance).toBeGreaterThan(original * 1.79)
  expect(await distance()).toBeLessThan(original * 1.85)
  const far = await distance()
  await page.mouse.wheel(0, 3000)
  await page.waitForTimeout(350)
  expect(Math.abs(await distance() - far)).toBeLessThan(0.15)
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore)

  await page.getByRole('button', { name:'채팅', exact:true }).click()
  await page.getByRole('log').hover()
  await page.mouse.wheel(0, -500)
  await page.getByRole('button', { name:'채팅 닫기', exact:true }).click()
  await page.getByRole('button', { name:'집중 보기', exact:true }).click()
  await page.getByRole('button', { name:'관람 조작 표시' }).hover()
  await page.mouse.wheel(0, -500)
  await page.getByRole('button', { name:'응원석으로', exact:true }).click()
  await page.waitForTimeout(350)
  expect(Math.abs(await distance() - far)).toBeLessThan(0.15)
})

test('모바일에서 화면을 눌러 둘러보고, 이동 중에도 다른 손가락으로 시점을 돌린다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    const canvas = await enterTerrace(page, '터치시점팬')
    const actor = page.locator('[data-self="true"]')
    await expect(actor).toHaveAttribute('data-x', /\d/)
    await canvas.scrollIntoViewIfNeeded()
    const start = await pointOn(canvas, 0.57, 0.34)
    expect(await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.tagName, start)).toBe('CANVAS')
    const originalScroll = await page.evaluate(() => window.scrollY)
    const origin = await readActor(actor)
    const initial = await readCamera(canvas)
    const session = await phone.newCDPSession(page)
    const look = { ...start, id: 2 }
    const horizontal = { ...look, x: look.x + 58 }
    const diagonal = { ...horizontal, y: look.y + 33 }
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [look] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [horizontal] })
    await expect.poll(async () => {
      const now = await readCamera(canvas)
      return Math.hypot(now.x - initial.x, now.z - initial.z)
    }).toBeGreaterThan(0.3)
    const afterPan = await readCamera(canvas)
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [diagonal] })
    await expect.poll(async () => Math.abs((await readCamera(canvas)).y - afterPan.y)).toBeGreaterThan(0.15)
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    const released = await readCamera(canvas)
    await page.waitForTimeout(350)
    const settled = await readCamera(canvas)
    expect(Math.hypot(settled.x - released.x, settled.y - released.y, settled.z - released.z)).toBeLessThan(0.1)
    expect(await readActor(actor)).toEqual(origin)
    expect(await page.evaluate(() => window.scrollY)).toBe(originalScroll)

    // Hold the stick forwards. The second contact on the world must still be able to look.
    const centre = { ...await pointOn(page.getByRole('group', { name: '이동 스틱', exact: true })), id: 1 }
    const pad = { ...centre, y: centre.y - 26 }
    const beforeHeading = Math.atan2(origin.x - settled.x, origin.z - settled.z)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pad] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pad, look] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pad, horizontal] })
    await expect.poll(async () => {
      const player = await readActor(actor)
      return Math.hypot(player.x - origin.x, player.z - origin.z)
    }).toBeGreaterThan(0.25)
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(async () => {
      const player = await readActor(actor)
      const cam = await readCamera(canvas)
      const angle = Math.atan2(player.x - cam.x, player.z - cam.z) - beforeHeading
      return Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)))
    }).toBeGreaterThan(0.17)

    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).tap()
    await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
    const boardY = () => canvas.getAttribute('data-board-y').then(Number)
    const beforeTilt = await boardY()
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [look] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...look, y: look.y + 30 }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(async () => Math.abs(await boardY() - beforeTilt)).toBeGreaterThan(0.12)
    await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).tap()
    await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
    await session.detach()
  } finally { await phone.close() }
})

test('모바일 스틱을 살짝 밀면 천천히 대각선으로 걷고 손을 떼거나 터치가 취소되면 멈춘다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    // Compare speeds in the unobstructed tunnel aisle, away from the seat bank.
    await page.goto('/')
    await page.getByLabel('닉네임', { exact: true }).fill('스틱팬')
    await page.getByRole('button', { name: '라운지 입장', exact: true }).tap()
    const canvas = page.locator('.world-layer canvas')
    await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).tap()
    await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
    const actor = page.locator('[data-self="true"]')
    await expect(actor).toHaveAttribute('data-x', /\d/)
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    const heading = Number(await actor.getAttribute('data-yaw'))
    await stick.scrollIntoViewIfNeeded()
    const centre = await pointOn(stick)
    const session = await phone.newCDPSession(page)
    async function walk(pixels: number, release: 'touchEnd' | 'touchCancel') {
      const start = await readActor(actor)
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] })
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: centre.x + pixels, y: centre.y - pixels }] })
      try { await page.waitForTimeout(600) }
      finally { await session.send('Input.dispatchTouchEvent', { type: release, touchPoints: [] }) }
      // Avatar labels expose the actual pose at ~10 Hz.
      await page.waitForTimeout(200)
      const stopped = await readActor(actor)
      await page.waitForTimeout(200)
      expect(await readActor(actor)).toEqual(stopped)
      const dx = stopped.x - start.x, dz = stopped.z - start.z
      expect(dx * Math.sin(heading) + dz * Math.cos(heading)).toBeGreaterThan(0.12)
      expect(-dx * Math.cos(heading) + dz * Math.sin(heading)).toBeGreaterThan(0.12)
      return Math.hypot(stopped.x - start.x, stopped.z - start.z)
    }
    const gentle = await walk(6, 'touchEnd')
    const full = await walk(23, 'touchCancel')
    expect(full).toBeGreaterThan(gentle * 2)
    await session.detach()
  } finally { await phone.close() }
})

test('1인칭에서는 눈높이에서 둘러보고 착석하며 전경과 3인칭으로 돌아올 수 있다', async ({ page }) => {
  const canvas = await enterTerrace(page, '눈높이팬')
  const self = page.locator('[data-self="true"]')
  await expect(self).toHaveAttribute('data-x', /\d/)
  const origin = await readActor(self)
  const toFirst = page.getByRole('button', { name: '1인칭으로 전환', exact: true })
  const toThird = page.getByRole('button', { name: '3인칭으로 전환', exact: true })
  const overview = page.getByRole('button', { name: '카메라 시점 전환', exact: true })
  await toFirst.click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
  await expect(self).toBeHidden()
  const eye = await readCamera(canvas)
  expect(Math.hypot(eye.x - origin.x, eye.z - origin.z)).toBeLessThan(0.45)
  expect(eye.y).toBeGreaterThan(1.2)
  expect(eye.y).toBeLessThan(2.1)

  // The screen projection must move even though the first-person eye stays at the avatar.
  const boardX = () => canvas.getAttribute('data-board-x').then(Number)
  const before = await boardX()
  const start = await pointOn(canvas)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 80, start.y, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => Math.abs(await boardX() - before)).toBeGreaterThan(0.15)
  const turned = await readCamera(canvas)
  expect(Math.hypot(turned.x - eye.x, turned.z - eye.z)).toBeLessThan(0.2)
  await page.keyboard.down('KeyW')
  try {
    await expect.poll(async () => (await readCamera(canvas)).x - turned.x).toBeGreaterThan(0.12)
  } finally { await page.keyboard.up('KeyW') }
  expect((await readCamera(canvas)).z).toBeLessThan(turned.z)

  await page.getByRole('button', { name: '앉기', exact: true }).click()
  await expect(page.getByRole('button', { name: '일어서기', exact: true })).toBeVisible()
  // The final movement update can change the nearest chair before the click.
  // The first-person camera must follow the seat actually confirmed by the server.
  await expect(self).toHaveAttribute('data-seat-id', /.+/)
  const seatId = await self.getAttribute('data-seat-id')
  const seat = SEATS.find(item => item.id === seatId)
  if (!seat) throw new Error('착석한 좌석을 찾을 수 없습니다.')
  await expect.poll(async () => {
    const position = await readCamera(canvas)
    return Math.hypot(position.x - seat.x, position.z - seat.z)
  }).toBeLessThan(0.45)
  expect((await readCamera(canvas)).y).toBeGreaterThan(seat.y)
  await overview.click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
  await expect(self).toBeVisible()
  await overview.click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'first-person')
  await expect(self).toBeHidden()
  await toThird.click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
  await expect(self).toBeVisible()
  await expect(self).toHaveAttribute('data-seat-id', seat.id)
})
