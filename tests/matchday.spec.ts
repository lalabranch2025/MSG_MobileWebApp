import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { actorPosition, walkToPoint } from './world-helpers'

const centreX = 2.45
const hub = (page: Page) => page.getByRole('region', { name: '경기일 팬 광장', exact: true })
const self = (page: Page) => page.locator('[data-self="true"]')
const peer = (page: Page, nickname: string) => page.locator('[data-self="false"]').filter({ hasText: nickname })

for (const stadium of ['anfield', 'old-trafford', 'emirates', 'tottenham']) test(`${stadium}: 전경 전환 중 안내 표식이 화면을 덮지 않는다`, async ({ page }) => {
  await entry(page, '전경확인팬', stadium)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await entered(page)
  await page.getByRole('button', { name: '카메라 시점 전환', exact: true }).click()
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'overview')
  const largestLabel = await page.evaluate(async () => {
    let width = 0, height = 0
    for (let frame = 0; frame < 30; frame++) {
      await new Promise(requestAnimationFrame)
      for (const label of document.querySelectorAll('.matchday-place-label')) {
        const box = label.getBoundingClientRect()
        width = Math.max(width, box.width); height = Math.max(height, box.height)
      }
    }
    return { width, height }
  })
  expect(largestLabel.width).toBeGreaterThan(0)
  expect(largestLabel.width).toBeLessThan(220)
  expect(largestLabel.height).toBeLessThan(65)
  await mkdir(resolve('.cache/matchday'), { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve('.cache/matchday', stadium + '-overview.png') })
  await page.screenshot({ path: resolve('.cache/matchday', stadium + '-page.png'), fullPage: true })
})

async function entry(page: Page, nickname: string, stadium = 'anfield', invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator(`input[name="stadium"][value="${stadium}"]`).check()
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
}

async function entered(page: Page) {
  await expect(self(page)).toHaveAttribute('data-z', /\d/)
  await expect(hub(page)).toBeVisible()
  return self(page)
}

async function firstPerson(page: Page) {
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
}

async function cityEntry(page: Page, actor: Locator) {
  await firstPerson(page)
  await walkToPoint(page, actor, { x: centreX, z: 20 }, true)
  await walkToPoint(page, actor, { x: centreX, z: 36 }, true)
}

async function openPlace(page: Page, name: string) {
  await hub(page).getByRole('button', { name: new RegExp('^' + name) }).click()
  const dialog = page.getByRole('dialog', { name, exact: true })
  await expect(dialog).toBeVisible()
  return dialog
}

async function closePlace(page: Page) {
  await page.getByRole('button', { name: '팬 광장 닫기', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('공개 팬 모임: 다른 브라우저가 성향으로 합류하고 생성자의 경기 단계를 공유한다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const guest = await other.newPage()
    for (const tab of [page, guest]) tab.on('pageerror', error => errors.push(error.message))
    await entry(page, '공개모임개설팬')
    await page.getByRole('radio', { name: '혼자 와서 팬들과', exact: true }).check()
    await page.getByRole('combobox', { name: '관람 성향', exact: true }).selectOption('quiet')
    await page.getByRole('radio', { name: '경기별 온라인 관람권', exact: true }).check()
    await page.getByRole('button', { name: '공개 모임 시작', exact: true }).click()
    await entered(page)
    const roomId = new URL(page.url()).searchParams.get('room')!
    await expect(page.locator('.member-count')).toHaveText('1명')
    await expect(page.locator('.meeting-label')).toContainText('조용히 관람')

    // Join through the actual public list, without an invitation or a synthetic socket.
    await entry(guest, '혼자온동행팬')
    await guest.getByRole('radio', { name: '혼자 와서 팬들과', exact: true }).check()
    await guest.getByRole('combobox', { name: '관람 성향', exact: true }).selectOption('quiet')
    await guest.getByRole('button', { name: new RegExp('조용히 관람.*' + roomId.slice(-4) + '.*1/6명.*합류') }).click()
    await entered(guest)
    expect(new URL(guest.url()).searchParams.get('room')).toBe(roomId)
    await expect(page.locator('.member-count')).toHaveText('2명')
    await expect(guest.locator('.member-count')).toHaveText('2명')
    await expect(peer(guest, '공개모임개설팬')).toHaveCount(1)
    await expect(page.locator('[data-player-id]')).toHaveCount(2)

    for (const tab of [page, guest]) await hub(tab).getByText('시연 안내와 경기 단계', { exact: true }).click()
    await expect(guest.getByLabel('시연 경기 단계', { exact: true })).toBeDisabled()
    await page.getByLabel('시연 경기 단계', { exact: true }).selectOption('halftime')
    await expect(guest.getByLabel('시연 경기 단계', { exact: true })).toHaveValue('halftime')
    await expect(hub(guest).locator('.matchday-phase')).toHaveText('하프타임')
    await page.getByLabel('시연 경기 단계', { exact: true }).selectOption('live')
    await expect(guest.getByLabel('시연 경기 단계', { exact: true })).toHaveValue('live')
    // Playback sync resumes on visibilitychange when the guest returns to the room.
    await guest.bringToFront()
    await expect.poll(() => guest.locator('video').evaluate(video => ({
      visibility: document.visibilityState, ready: video.readyState >= 2, paused: video.paused, error: video.error?.code ?? null,
    }))).toEqual({ visibility: 'visible', ready: true, paused: false, error: null })
    await guest.getByRole('button', { name: '나가기', exact: true }).click()
    await expect(page.locator('.member-count')).toHaveText('1명')
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('안필드: 스카프와 간식을 공유하고 실제 수변 사진이 담긴 관람권을 보관한다', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(240_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    await entry(page, '스카프팬')
    await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const actor = await entered(page)
    const invite = page.url()
    await entry(friend, '간식동행팬', 'anfield', invite)
    await friend.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const companion = await entered(friend)

    // With walking chosen, a distant destination only guides the walker; it must not open the shop remotely.
    await hub(page).getByRole('button', { name: '걸어서 가기', exact: true }).click()
    await hub(page).getByRole('button', { name: /^서포터 스토어/ }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await cityEntry(page, actor)
    await walkToPoint(page, actor, { x: -16, z: 36 }, true)
    const store = await openPlace(page, '서포터 스토어')
    await store.getByRole('button', { name: /^응원 스카프/ }).click()
    await expect(actor).toHaveAttribute('data-equipment', 'scarf')
    await expect(peer(friend, '스카프팬')).toHaveAttribute('data-equipment', 'scarf')
    await store.getByText('쿠팡 × 실물 굿즈 연결 제안', { exact: true }).click()
    await store.getByRole('button', { name: '예시 머플러 살펴보기', exact: true }).click()
    await expect(store.getByRole('status')).toContainText('실제 구매·결제는 진행되지 않습니다')
    await closePlace(page)

    await page.reload()
    await entered(page)
    expect(page.url()).toBe(invite)
    await expect(actor).toHaveAttribute('data-equipment', 'scarf')
    await expect(peer(friend, '스카프팬')).toHaveAttribute('data-equipment', 'scarf')
    await firstPerson(page)
    await walkToPoint(page, actor, { x: -16, z: 54 }, true)
    await cityEntry(friend, companion)
    await walkToPoint(friend, companion, { x: centreX, z: 50 }, true)
    await walkToPoint(friend, companion, { x: -15, z: 50 }, true)
    await walkToPoint(friend, companion, { x: -15, z: 54 }, true)
    await expect.poll(async () => {
      const a = await actorPosition(actor), b = await actorPosition(companion)
      return Math.hypot(a.x - b.x, a.z - b.z)
    }).toBeLessThan(2)

    const cafe = await openPlace(page, '경기일 카페')
    await cafe.getByRole('button', { name: /^가상 팝콘 받기/ }).click()
    await expect(actor).toHaveAttribute('data-snack', 'popcorn')
    await cafe.getByRole('button', { name: '모의 음식 주문 살펴보기', exact: true }).click()
    await expect(cafe.getByRole('status')).toContainText('실제 주문·결제·배달은 발생하지 않았습니다')
    await cafe.getByRole('button', { name: '간식동행팬에게 간식 건네기', exact: true }).click()
    await expect(companion).toHaveAttribute('data-snack', 'popcorn')
    await expect(actor).toHaveAttribute('data-snack', '')
    await expect(cafe.getByText('내 간식: 아직 없어요', { exact: true })).toBeVisible()
    await closePlace(page)

    for (const [tab, person, x] of [[page, actor, 5], [friend, companion, 6]] as const) {
      // The real fan table occupies x=-10,z=54; walk around its north side.
      const position = await actorPosition(person)
      await walkToPoint(tab, person, { x: position.x, z: 58 }, true)
      await walkToPoint(tab, person, { x: centreX, z: 58 }, true)
      await walkToPoint(tab, person, { x, z: 61 }, true)
    }
    await page.bringToFront()
    await page.getByRole('button', { name: '3인칭으로 전환', exact: true }).click()
    await page.locator('.world-card').screenshot({ path: info.outputPath('anfield-matchday-waterfront.png') })
    await hub(page).getByRole('button', { name: /^수변 포토존/ }).click()
    const memory = page.getByRole('dialog', { name: '오늘의 경기일을 남겨요', exact: true })
    await expect(memory).toBeVisible()
    await expect(memory.locator('.memory-people')).toContainText('함께한 팬 2명')
    await expect(memory.locator('.memory-people')).toContainText('스카프팬')
    await expect(memory.locator('.memory-people')).toContainText('간식동행팬')
    await memory.getByLabel(/오늘의 한마디/).fill('머지강에서 함께한 첫 경기일')
    await memory.getByRole('button', { name: '사진 찍고 관람권 만들기', exact: true }).click()
    const ticket = memory.getByRole('img', { name: /안필드.*경기일 사진 포함/ })
    await expect(ticket).toBeVisible()
    await expect(memory.getByRole('status')).toContainText('사진과 기념 관람권을 이 브라우저에 보관했어요')
    await expect.poll(() => ticket.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(1200)
    // Inspect only the captured photo area, excluding the card's text and decoration.
    // A cleared WebGL buffer can produce a valid PNG but must not pass as a scene photo.
    expect(await ticket.evaluate(image => {
      const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = 1520
      const context = canvas.getContext('2d')!
      context.drawImage(image as HTMLImageElement, 0, 0)
      const colors = new Set<string>()
      for (let y = 260; y < 810; y += 32) for (let x = 96; x < 1100; x += 32) {
        const pixel = context.getImageData(x, y, 1, 1).data
        colors.add(`${pixel[0]},${pixel[1]},${pixel[2]}`)
      }
      return colors.size
    })).toBeGreaterThan(12)
    const downloadEvent = page.waitForEvent('download')
    await memory.getByRole('button', { name: 'PNG로 내려받기', exact: true }).click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toMatch(/\.png$/)
    const bytes = await readFile((await download.path())!)
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    expect(bytes.readUInt32BE(16)).toBe(1200)
    expect(bytes.readUInt32BE(20)).toBe(1520)
    await download.saveAs(info.outputPath('anfield-matchday-ticket.png'))
    await page.getByRole('button', { name: '기념 관람권 닫기', exact: true }).click()
    await page.reload()
    await entered(page)
    await hub(page).getByRole('button', { name: '나의 기념 기록', exact: true }).click()
    const library = page.getByRole('region', { name: '이 브라우저의 경기일 보관함', exact: true })
    await expect(library.locator('.memory-record')).toHaveCount(1)
    await library.locator('.memory-record').click()
    await expect(page.getByRole('img', { name: /안필드.*경기일 사진 포함/ })).toBeVisible()
    expect(errors).toEqual([])
  } finally { await other.close() }
})

test('토트넘: 광장 직원에게 남색 스카프를 받고 관중이 채워진 경기장으로 돌아간다', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await entry(page, '토트넘스카프팬', 'tottenham')
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = await entered(page)
  await expect.poll(async () => Number(await page.locator('canvas').getAttribute('data-crowd-populated'))).toBeGreaterThan(1000)
  await cityEntry(page, actor)
  await walkToPoint(page, actor, { x: centreX, z: 54 }, true)
  await walkToPoint(page, actor, { x: 16, z: 54 }, true)
  const workshop = await openPlace(page, '팬 제작소')
  await expect(workshop.getByRole('button', { name: /^체크 깃발/ })).toHaveCount(0)
  await workshop.getByRole('button', { name: /^응원 스카프/ }).click()
  await expect(actor).toHaveAttribute('data-equipment', 'scarf')
  await closePlace(page)
  await page.locator('.world-card').screenshot({ path: info.outputPath('tottenham-fan-scarf.png') })
  expect(errors).toEqual([])
})

test('올드 트래퍼드: 팬 제작소의 깃발로 입장 의식에 참여하고 집중 관람으로 돌아간다', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await entry(page, '맨유깃발팬', 'old-trafford')
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  const actor = await entered(page)
  await cityEntry(page, actor)
  await walkToPoint(page, actor, { x: centreX, z: 54 }, true)
  await walkToPoint(page, actor, { x: 16, z: 54 }, true)
  const workshop = await openPlace(page, '팬 제작소')
  await workshop.getByRole('button', { name: /^체크 깃발/ }).click()
  await expect(actor).toHaveAttribute('data-equipment', 'flag-checks')
  await closePlace(page)
  await page.locator('.world-card').screenshot({ path: info.outputPath('old-trafford-fan-flag.png') })
  await walkToPoint(page, actor, { x: 16, z: 28.5 }, true)
  await walkToPoint(page, actor, { x: 7, z: 28.5 }, true)
  await hub(page).getByRole('button', { name: '게이트에서 함께 입장', exact: true }).click()
  const gate = page.getByRole('dialog', { name: '함께 입장', exact: true })
  await gate.getByRole('button', { name: '함께 입장 응원하기', exact: true }).click()
  await expect(actor).toHaveAttribute('data-emote', 'cheer')
  await closePlace(page)
  await page.getByRole('button', { name: '집중 보기', exact: true }).click()
  await expect(page.locator('[data-view="focus"]')).toBeVisible()
  await expect.poll(() => page.locator('video').evaluate(video => video.readyState >= 2 && !video.paused && !video.error)).toBe(true)
  await expect(page.locator('video')).toHaveCount(1)
  expect(errors).toEqual([])
})
