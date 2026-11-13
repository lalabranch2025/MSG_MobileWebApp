import { expect, test, type Locator } from '@playwright/test'

function readCamera(canvas: Locator) {
  return canvas.evaluate(el => {
    const { cameraX, cameraY, cameraZ } = (el as HTMLElement).dataset
    return { x: Number(cameraX), y: Number(cameraY), z: Number(cameraZ) }
  })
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
