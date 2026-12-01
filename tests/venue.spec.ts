import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { actorPosition, chairOnScreen, lookAt, walkToPoint } from './world-helpers'

const venue = getStadium('chicken-shop')
const layout = venue.layout
const screenshots = resolve('.cache/venue')

// A host picks the chicken shop and a match in the lobby; friends follow the invite link.
async function enter(page: Page, name: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (invite) {
    await expect(page.locator('.invite-stadium')).toHaveText(venue.name)
    await expect(page.locator('input[name="stadium"]')).toHaveCount(0)
    await expect(page.locator('input[name="match"]')).toHaveCount(0)
  } else {
    await expect(page.locator('input[name="match"]')).toHaveCount(0)
    await page.getByRole('radio', { name: /새벽치킨/ }).check()
    await page.getByRole('radio', { name: /아스널 vs 토트넘/ }).check()
  }
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(venue.name)
  await expect(page.locator('.venue')).toHaveText(venue.tagline!)
  await expect(page.locator('.fixture-line h2')).toHaveText('아스널 vs 토트넘')
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = page.locator('[data-self="true"]')
  await expect(actor).toHaveText(name)
  await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', venue.id)
  await expect(page.locator('video')).toHaveAttribute('src', '/media/emirates-demo.mp4')
  return actor
}

// Camera diagnostics are measured from the rendered camera, never set by the test.
async function expectCameraInsideRoom(page: Page) {
  const { room, ceilingY } = layout.indoor!
  await expect.poll(async () => {
    const canvas = page.locator('canvas')
    const [x, y, z] = await Promise.all(['data-camera-x', 'data-camera-y', 'data-camera-z']
      .map(async name => Number(await canvas.getAttribute(name))))
    return x > room.minX && x < room.maxX && z > room.minZ && z < room.maxZ && y > 0.3 && y < ceilingY
  }).toBe(true)
}

// Swing the chase camera half a turn with a real mouse drag (0.006 rad per pixel).
async function turnCamera(page: Page, radians: number) {
  const box = (await page.locator('canvas').boundingBox())!
  const total = radians / 0.006, portions = Math.ceil(Math.abs(total) / (box.width * 0.3))
  const x = box.x + box.width / 2, y = box.y + box.height * 0.42
  for (let i = 0; i < portions; i++) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    try { await page.mouse.move(x - total / portions, y, { steps: 3 }) } finally { await page.mouse.up() }
  }
}

async function screenshot(page: Page, filename: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, filename) })
}

test('치킨집: 로비에서 고른 경기를 초대한 친구와 벽 화면으로 보고 같은 테이블 의자를 나눠 앉는다', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    const actor = await enter(page, '치킨집팬')
    const invite = page.url()
    const companion = await enter(friend, '치킨집동행', invite)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText(venue.layout.indoor!.defaultLabel)
    const remote = friend.locator('[data-self="false"]').filter({ hasText: '치킨집팬' })
    await expect(remote).toHaveAttribute('data-z', /\d/)
    const start = await actorPosition(actor)
    expect(layout.insideTunnel(start.x, start.z)).toBe(false)
    expect(Math.abs(start.x - layout.indoor!.door.x)).toBeLessThan(0.5)
    expect(start.z).toBeLessThan(layout.indoor!.room.maxZ - 1.5)
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
    await expectCameraInsideRoom(page)
    await turnCamera(page, Math.PI)
    await expectCameraInsideRoom(page)
    await screenshot(page, 'third-person-toward-door.png')
    await turnCamera(page, -Math.PI)

    // Only the chicken shop scene module is loaded for the invited room. The host's lobby may
    // already have started the default stadium's preview before the place was picked, so check the friend.
    const loaded = await friend.evaluate(() => performance.getEntriesByType('resource')
      .map(entry => new URL(entry.name).pathname)
      .filter(url => /\/(Anfield|Tottenham|OldTrafford|Emirates|ChickenShop|Pub|LegacyLounge)-[^/]+[.]js$/.test(url)))
    expect(loaded.filter(url => url.includes('/ChickenShop-'))).toHaveLength(1)
    expect(loaded.filter(url => !url.includes('/ChickenShop-'))).toHaveLength(0)

    const video = page.locator('video')
    await expect(video).toHaveAttribute('src', '/media/emirates-demo.mp4')
    await expect.poll(() => video.evaluate(v => v.readyState >= 2 && !v.paused)).toBe(true)
    await screenshot(page, 'third-person-entry.png')

    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
    await lookAt(page, { x: layout.board.x, y: layout.board.centerY, z: layout.board.z })
    await expect(page.locator('canvas')).toHaveAttribute('data-board-visible', 'true')
    await screenshot(page, 'first-person-screen.png')

    // Walk down the door aisle to table 5 and sit in its nearest chair.
    const aisle = { x: venue.layout.indoor!.door.x, z: -2 }
    await walkToPoint(page, actor, aisle)
    const here = await actorPosition(actor)
    const seat = layout.seats.filter(chair => chair.tableId === 't5')
      .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0]
    await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
    const target = await chairOnScreen(page, seat)
    await page.mouse.click(target.x, target.y)
    await expect(actor).toHaveAttribute('data-seat-id', seat.id)
    await expect(remote).toHaveAttribute('data-seat-id', seat.id)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText(seat.label)

    // The friend walks over and sits at the same table: one conversation group.
    await friend.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await walkToPoint(friend, companion, aisle)
    const near = await actorPosition(companion)
    const second = layout.seats.filter(chair => chair.tableId === 't5' && chair.id !== seat.id)
      .sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0]
    await lookAt(friend, { x: second.x, y: second.y + 0.2, z: second.z })
    const spot = await chairOnScreen(friend, second)
    await friend.mouse.click(spot.x, spot.y)
    await expect(companion).toHaveAttribute('data-seat-id', second.id)
    await expect(page.locator('[data-self="false"]').filter({ hasText: '치킨집동행' })).toHaveAttribute('data-seat-id', second.id)

    await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
    await expectCameraInsideRoom(page)
    await screenshot(page, 'third-person-seated.png')
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    // The cutaway overview frames the room and keeps the wall screen in view.
    await expect(page.locator('canvas')).toHaveAttribute('data-board-visible', 'true')
    await expect(actor).toBeInViewport()
    await screenshot(page, 'overview.png')
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('치킨집: 열린 문으로 골목에 나가 간판을 보고 야장 테이블에 앉는다', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const { room, wall, door, outdoor } = layout.indoor!
  const actor = await enter(page, '야장손님')
  const canvas = page.locator('canvas')
  // Walk through the open door; the chase camera follows outside but never through the wall.
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  const street = { x: door.x, z: room.maxZ + 1.4 }
  await walkToPoint(page, actor, street)
  await expect(page.locator('.world-card > .preview-tag')).toHaveText(outdoor!.label)
  await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'follow')
  const cameraOutside = async () => {
    const [x, y, z] = await Promise.all(['data-camera-x', 'data-camera-y', 'data-camera-z']
      .map(async name => Number(await canvas.getAttribute(name))))
    return z > room.maxZ + wall && y > 0.3 && x > outdoor!.area.minX && x < outdoor!.area.maxX
  }
  await expect.poll(cameraOutside).toBe(true)
  await screenshot(page, 'alley-third-person.png')
  // Turn back to the shop front: its sign, windows and the convenience store are lit.
  await turnCamera(page, Math.PI)
  await expect.poll(cameraOutside).toBe(true)
  await screenshot(page, 'alley-shop-front.png')

  // Sit on a red stool at 야장 table 2; the chairs face across the table, not the screen.
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  const table = layout.indoor!.tables.find(item => item.id === 'y2')!
  await walkToPoint(page, actor, { x: table.x, z: table.z - 1.8 })
  const here = await actorPosition(actor)
  const seat = layout.seats.filter(chair => chair.tableId === 'y2')
    .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0]
  expect(seat.yaw).toBe(0)
  await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
  const target = await chairOnScreen(page, seat)
  await page.mouse.click(target.x, target.y)
  await expect(actor).toHaveAttribute('data-seat-id', seat.id)
  await expect(page.locator('.world-card > .preview-tag')).toHaveText(seat.label)
  await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
  await expect.poll(cameraOutside).toBe(true)
  await screenshot(page, 'alley-seated.png')
  // The overview frames the room and the alley together; the near buildings hide in the cutaway.
  await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
  await expect(canvas).toHaveAttribute('data-camera-mode', 'overview')
  await expect(canvas).toHaveAttribute('data-board-visible', 'true')
  await expect(actor).toBeInViewport()
  await screenshot(page, 'alley-overview.png')
  expect(errors).toEqual([])
})

// Walk down the door aisle in first person and click the nearest free chair of a table.
async function sitAtTable(page: Page, actor: ReturnType<Page['locator']>, tableId: string, taken: string[] = []) {
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await walkToPoint(page, actor, { x: layout.indoor!.door.x, z: -2 })
  const here = await actorPosition(actor)
  const seat = layout.seats.filter(chair => chair.tableId === tableId && !taken.includes(chair.id))
    .sort((a, b) => Math.hypot(a.x - here.x, a.z - here.z) - Math.hypot(b.x - here.x, b.z - here.z))[0]
  await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
  const target = await chairOnScreen(page, seat)
  await page.mouse.click(target.x, target.y)
  await expect(actor).toHaveAttribute('data-seat-id', seat.id)
  await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
  return seat
}

test('치킨집: 계산대에서 포장 주문한 치킨 상자를 들고, 골목 노점에서 산 응원 캡을 바로 쓴다', async ({ page }) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const { door } = layout.indoor!
  const actor = await enter(page, '포장손님')
  const order = page.locator('dialog.stall-order'), step = order.getByTestId('stall-order-step')
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  // The counter: along the aisle between the table rows to the strip in front of it.
  await walkToPoint(page, actor, { x: door.x, z: -4.5 })
  await walkToPoint(page, actor, { x: 5.0, z: -4.5 })
  await page.locator('.stall-button[data-stall="truck"]').click()
  await expect(step).toContainText('새벽치킨 · 쿠팡이츠 배달 · 1/5 매장')
  await expect(order.getByRole('tab', { name: '음식 주문', exact: true })).toHaveAttribute('aria-selected', 'true')
  await expect(order).not.toContainText(/맥주|치맥/)
  await order.getByRole('button', { name: /^파닭/ }).click()
  await order.getByRole('button', { name: '다음 · ₩21,000', exact: true }).click()
  // Nobody shares a counter order unless friends are in the room.
  await expect(order.getByRole('switch', { name: '응원 친구와 함께 주문', exact: true })).toBeDisabled()
  await order.getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await order.getByRole('button', { name: '쿠팡이츠에서 결제하기 →', exact: true }).click()
  await expect(order.getByRole('status')).toContainText('치킨 상자를 들었어요')
  await expect(actor).toHaveAttribute('data-snack', 'chicken')
  await order.getByRole('button', { name: '돌아가기', exact: true }).click()

  // Out of the door and along the shop front to the street stall at the alley's end; E opens the same window on its merchandise tab.
  await walkToPoint(page, actor, { x: door.x, z: -4.5 })
  await walkToPoint(page, actor, { x: door.x, z: 1.3 })
  await walkToPoint(page, actor, { x: 9.4, z: 1.3 })
  await walkToPoint(page, actor, { x: 9.5, z: 2.7 })
  await expect(page.locator('.stall-button[data-stall="stall"]')).toBeVisible()
  await page.keyboard.press('e')
  await expect(step).toContainText('아스널 굿즈 · 쿠팡 로켓배송 · 1/5 스토어')
  // Indoors a fan can wear the kit and the cap, so those are what the cart sells.
  await expect(order.getByRole('button', { name: /홈 유니폼/ })).toBeVisible()
  await expect(order.getByRole('button', { name: /응원 머플러/ })).toHaveCount(0)
  await order.getByRole('tab', { name: '음식 주문', exact: true }).click()
  await expect(order.getByRole('button', { name: /^후라이드/ })).toBeVisible()
  await order.getByRole('tab', { name: '굿즈 구매', exact: true }).click()
  await order.getByRole('button', { name: /엠블럼 볼캡/ }).click()
  await order.getByRole('button', { name: '다음 · ₩32,000', exact: true }).click()
  await order.getByRole('button', { name: '주문 확인하기', exact: true }).click()
  await expect(actor).toHaveAttribute('data-hat', 'none')
  await order.getByRole('button', { name: '쿠팡에서 결제하기 →', exact: true }).click()
  await expect(order.getByRole('status')).toContainText('응원 캡을 착용했어요')
  await expect(actor).toHaveAttribute('data-hat', 'cap')
  await order.getByRole('button', { name: '돌아가기', exact: true }).click()
  await walkToPoint(page, actor, { x: 6.6, z: 2.4 })
  await lookAt(page, { x: 11.2, y: 1.3, z: 2.7 })
  await page.waitForTimeout(800)
  await screenshot(page, 'merch-stall.png')
  expect(errors).toEqual([])
})

test('치킨집: 같은 테이블 일행이 벨로 주문하고 쿠팡이츠 모의 주문으로 오토바이가 출발하며 골 순간 짠을 한다', async ({ page, browser, baseURL }) => {
  test.setTimeout(200_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friendPage = await other.newPage()
    for (const tab of [page, friendPage]) tab.on('pageerror', error => errors.push(error.message))
    const host = await enter(page, '치킨집팬')
    const friend = await enter(friendPage, '같이먹기', page.url())
    const first = await sitAtTable(page, host, 't5')
    await sitAtTable(friendPage, friend, 't5', [first.id])
    // Seated at a table, both get the bell; nobody standing has one.
    await expect(page.getByRole('button', { name: '주문', exact: true })).toBeVisible()

    // The host rings the bell for 양념; the friend at the same table is told and sees the same order.
    await page.getByRole('button', { name: '주문', exact: true }).click()
    const panel = page.getByRole('region', { name: '5번 테이블 주문' })
    await expect(panel.getByTestId('table-order-status')).toHaveText('아직 주문 전이에요.')
    await panel.getByRole('button', { name: /^양념/ }).click()
    await expect(panel.getByTestId('table-order-status')).toHaveText('우리 테이블: 양념 · 내가 주문')
    await expect(friendPage.locator('.table-notice')).toHaveText('치킨집팬님이 양념을 시켰어요')
    await friendPage.getByRole('button', { name: '주문', exact: true }).click()
    const friendPanel = friendPage.getByRole('region', { name: '5번 테이블 주문' })
    await expect(friendPanel.getByTestId('table-order-status')).toHaveText('우리 테이블: 양념 · 치킨집팬님이 주문')
    await expect(friendPanel.getByRole('button', { name: /^양념/ })).toHaveAttribute('aria-pressed', 'true')

    // The friend mock-orders the same menu to home: the host sees it, and a scooter leaves the alley.
    // The table's menu is already chosen, so the order window opens on its second step.
    await friendPanel.getByRole('button', { name: '집에도 양념 시키기', exact: true }).click()
    const order = friendPage.locator('dialog.stall-order')
    await expect(order.getByTestId('stall-order-step')).toContainText('새벽치킨 · 쿠팡이츠 배달 · 2/5 메뉴 선택')
    await order.getByRole('button', { name: '다음 · ₩20,000', exact: true }).click()
    await order.getByRole('switch', { name: '응원 친구와 함께 주문', exact: true }).click()
    await expect(order).toContainText('같은 테이블 일행 1명과 나눠 내요 · 1인 ₩10,000')
    await order.getByRole('button', { name: '주문 확인하기', exact: true }).click()
    await order.getByRole('button', { name: '쿠팡이츠에서 결제하기 →', exact: true }).click()
    await expect(order.getByRole('status')).toContainText('배달 오토바이가 출발했어요')
    await order.getByRole('button', { name: '돌아가기', exact: true }).click()
    await expect(order).toHaveCount(0)
    await expect(friendPanel.getByRole('button', { name: '같은 메뉴를 시켰어요' })).toBeDisabled()
    await expect(page.locator('.table-notice')).toHaveText('같이먹기님이 쿠팡이츠로 같은 메뉴를 시켰어요 (모의)')
    await expect(panel.getByRole('listitem').filter({ hasText: '같이먹기' })).toHaveAttribute('data-ordered', 'true')
    await expect(panel.getByRole('listitem').filter({ hasText: '치킨집팬' })).toHaveAttribute('data-ordered', 'false')
    await page.getByRole('button', { name: '주문 창 닫기' }).click()
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
    await page.waitForTimeout(1800)
    await screenshot(page, 'order-scooter-leaving.png')
    // Look down at the table in first person: the 양념 box, bottles and two glasses.
    await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    const t5 = layout.indoor!.tables.find(table => table.id === 't5')!
    await lookAt(page, { x: t5.x, y: 0.75, z: t5.z })
    await screenshot(page, 'order-table-food.png')

    // When the demo video really reaches the goal, the ordered table toasts.
    const toast = page.locator('.goal-toast')
    await expect(toast).toHaveText('골! 짠', { timeout: 75_000 })
    await expect(friendPage.locator('.goal-toast')).toHaveText('골! 짠')
    await page.waitForTimeout(700)
    await screenshot(page, 'order-goal-toast.png')
    await expect(toast).toBeHidden({ timeout: 6_000 })
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('치킨집: 390px 화면에서 장소와 경기를 고르고 터치 스틱으로 메인 화면 앞까지 걷는다', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  const errors: string[] = []
  try {
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    await page.getByRole('radio', { name: /새벽치킨/ }).check()
    await expect(page.getByRole('radio', { name: /아스널 vs 토트넘/ })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await mkdir(screenshots, { recursive: true })
    await page.locator('.entry-card').screenshot({ path: resolve(screenshots, 'mobile-lobby-picker.png') })
    const actor = await enter(page, '치킨집모바일')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    const session = await context.newCDPSession(page)
    const stick = page.getByRole('group', { name: '이동 스틱', exact: true })
    await stick.scrollIntoViewIfNeeded()
    const box = (await stick.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    // Forward is toward the wall screen; the start lane runs clear between the tables.
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 28 }] })
    try {
      await expect.poll(async () => (await actorPosition(actor)).z, { timeout: 30_000, intervals: [50, 100] })
        .toBeLessThan(-8.7)
    } finally { await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('메인 화면 앞')
    await expectCameraInsideRoom(page)
    await screenshot(page, 'mobile-screen-front.png')
    await session.detach()
    expect(errors).toEqual([])
  } finally { await context.close() }
})
