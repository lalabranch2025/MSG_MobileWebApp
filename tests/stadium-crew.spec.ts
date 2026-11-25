import { expect, test, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { getStadiumAtmosphere } from '../shared/stadiumAtmosphere'
import { populateCrowd, type CrowdSlot } from '../client/src/world/atmosphere/npcVisibility'
import { crowdDensity } from '../client/src/world/atmosphere/crowdOutfits'
import { CREW_LINES } from '../client/src/world/atmosphere/crewSpeech'
import { createStadiumCrew } from '../shared/stadiumCrew'
import { chairOnScreen, lookAt, walkToPoint } from './world-helpers'

const anfield = getStadium('anfield')
const seed = getStadiumAtmosphere('anfield')!.seed

async function directEntry(page: Page, name: string, invitation = '/', stadiumId?: string) {
  await page.goto(invitation)
  if (stadiumId) await page.locator('input[name="stadium"][value="' + stadiumId + '"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
  await expect(page.locator('canvas')).toHaveAttribute('data-camera-mode', 'follow')
}

const canvasNumber = (page: Page, key: string) => async () => Number(await page.locator('canvas').getAttribute('data-' + key))

test('앉은 좌석의 관중만 비고 이웃 관중은 남으며, 일어나 멀어지면 그 관중이 돌아온다', async ({ page, browser, baseURL }) => {
  // Pick a populated front-row chair beside the entrance aisle where direct entry arrives.
  const seat = ['12', '11', '10', '9', '8', '16', '17', '18'].map(column => anfield.layout.seatById.get('bowl-near-left-0-' + column)!)
    .find(chair => populateCrowd([{ id: chair.id, seatId: chair.id, x: chair.x, y: 0, z: chair.z, yaw: chair.yaw }], seed, false,
      (point: CrowdSlot) => crowdDensity(point, anfield)).length)!
  expect(seat).toBeTruthy()
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  try {
    const friend = await other.newPage()
    await directEntry(page, '좌석팬')
    await directEntry(friend, '구경팬', page.url())
    for (const viewer of [page, friend]) {
      await expect.poll(canvasNumber(viewer, 'crew-count')).toBe(30)
      await expect.poll(canvasNumber(viewer, 'crowd-populated')).toBeGreaterThan(2000)
      await expect.poll(canvasNumber(viewer, 'crowd-held')).toBe(0)
      // The away block beside the entrance holds the visiting supporters.
      await expect.poll(canvasNumber(viewer, 'crowd-away')).toBeGreaterThan(50)
    }
    expect(await canvasNumber(page, 'crowd-populated')()).toBe(await canvasNumber(friend, 'crowd-populated')())
    const populated = await canvasNumber(page, 'crowd-populated')()

    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await lookAt(page, { x: seat.x, y: seat.y + 0.2, z: seat.z })
    const chair = await chairOnScreen(page, seat)
    await page.mouse.click(chair.x, chair.y)
    const self = page.locator('[data-self="true"]')
    await expect(self).toHaveAttribute('data-seat-id', seat.id)
    // Exactly one fan leaves on both screens: the one in the taken seat, not a ring of neighbours.
    for (const viewer of [page, friend]) {
      await expect.poll(canvasNumber(viewer, 'crowd-held')).toBe(1)
      expect(await canvasNumber(viewer, 'crowd-populated')()).toBe(populated)
    }

    await page.getByRole('button', { name: '일어서기', exact: true }).click()
    await expect(self).not.toHaveAttribute('data-seat-id', /.+/)
    // Standing beside the seat keeps it empty, so the fan never appears inside the person who stood up.
    await page.waitForTimeout(2600)
    expect(await canvasNumber(friend, 'crowd-held')()).toBe(1)
    // Both people arrived beside this chair; the fan returns only when everyone has moved 6 m away.
    await walkToPoint(page, self, { x: seat.x, z: seat.z - 9 }, true)
    expect(await canvasNumber(friend, 'crowd-held')()).toBe(1)
    await friend.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await walkToPoint(friend, friend.locator('[data-self="true"]'), { x: seat.x + 3, z: seat.z - 9 }, true)
    for (const viewer of [page, friend]) await expect.poll(canvasNumber(viewer, 'crowd-held')).toBe(0)
  } finally { await other.close() }
})

test('토트넘에도 경기장 직원과 기존 좌석의 관중이 배치된다', async ({ page }) => {
  await directEntry(page, '토트넘팬', '/', 'tottenham')
  await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', 'tottenham')
  await expect.poll(canvasNumber(page, 'crew-count')).toBe(30)
  await expect.poll(canvasNumber(page, 'crew-visible')).toBeGreaterThan(20)
  await expect.poll(canvasNumber(page, 'crowd-populated')).toBeGreaterThan(1000)
})

test('스튜어드 가까이 가면 내 화면에만 짧은 말풍선이 뜨고, 조용한 관람에서는 뜨지 않는다', async ({ page }) => {
  // The near-left steward stays in the saver profile and stands by the direct-entry arrival.
  const steward = createStadiumCrew(anfield.layout).stations.find(station => station.id === 'steward-near-left')!
  expect(steward.low).toBe(true)
  // Stewards watch the stands; their after-match facing points at the pitch. Stand 2.3 m that way:
  // inside the 3 m speaking range, outside the 1.5 m fade.
  const spot = { x: steward.x + Math.sin(steward.postYaw) * 2.3, z: steward.z + Math.cos(steward.postYaw) * 2.3 }
  await directEntry(page, '인사팬')
  await page.locator('canvas').scrollIntoViewIfNeeded()
  const bubble = page.locator('[data-crew-speech="steward"]')
  await expect(bubble).toHaveCount(0)
  await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  await walkToPoint(page, page.locator('[data-self="true"]'), spot, true)
  await expect(bubble).toHaveCount(1)
  // Like players' bubbles, it shows only while the speaker is in front of the camera.
  await lookAt(page, { x: steward.x, y: 1.6, z: steward.z })
  await expect(bubble).toBeVisible()
  const lines = Object.values(CREW_LINES.steward).flat()
  expect(lines).toContain((await bubble.textContent())?.trim())
  // The bubble ends after four seconds; quiet viewing keeps every crew member silent.
  await expect(bubble).toHaveCount(0, { timeout: 8_000 })
  await page.getByLabel('조용한 관람').check()
  await page.waitForTimeout(1500)
  await expect(page.locator('[data-crew-speech]')).toHaveCount(0)
})

