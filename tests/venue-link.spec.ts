import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { getStadium } from '../shared/stadiums'
import { lookAt, walkToPoint } from './world-helpers'

const emirates = getStadium('emirates')
const pub = getStadium('corner-flag')
const door = emirates.layout.cityDistrict!.pubDoor.door
const screenshots = resolve('.cache/link')

async function screenshot(page: Page, filename: string) {
  await mkdir(screenshots, { recursive: true })
  await page.locator('.world-card').screenshot({ path: resolve(screenshots, filename) })
}
async function firstPerson(page: Page) {
  if (await page.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
  }
}
const participant = (actor: Locator) => actor.getAttribute('data-participant-id')
const roomOf = (page: Page) => new URL(page.url()).searchParams.get('room')

test('경기장 도시의 펍 문으로 일행이 함께 펍에 갔다가 경기장으로 행진해 돌아오고 참가자 ID가 유지된다', async ({ page, browser, baseURL }) => {
  test.setTimeout(240_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friendPage = await other.newPage()
    for (const tab of [page, friendPage]) tab.on('pageerror', error => errors.push(error.message))
    await page.goto('/')
    await page.getByRole('radio', { name: /에미레이츠/ }).check()
    await page.getByLabel('닉네임', { exact: true }).fill('경기장팬')
    await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const host = page.locator('[data-self="true"]')
    await expect(host).toHaveText('경기장팬')
    const stadiumRoom = roomOf(page)!
    await friendPage.goto(page.url())
    await friendPage.getByLabel('닉네임', { exact: true }).fill('펍친구')
    await friendPage.getByRole('button', { name: '라운지 입장', exact: true }).click()
    const friend = friendPage.locator('[data-self="true"]')
    await expect(friend).toHaveText('펍친구')
    const hostId = await participant(host), friendId = await participant(friend)
    expect(hostId).toBeTruthy()

    // Through the tunnel to the city square and the pub door between the right-hand buildings.
    await firstPerson(page)
    for (const point of [{ x: 2.45, z: 30 }, { x: door.x - 7, z: door.z }]) await walkToPoint(page, host, point)
    await lookAt(page, { x: door.x + 0.8, y: 3.2, z: door.z })
    await screenshot(page, 'city-pub-door.png')
    await walkToPoint(page, host, { x: door.x - 0.4, z: door.z })
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('The Corner Flag 앞')
    await page.getByRole('button', { name: '펍으로 가기', exact: true }).click()
    await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', pub.id)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(pub.name)
    const pubRoom = roomOf(page)!
    expect(pubRoom).not.toBe(stadiumRoom)
    await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-participant-id', hostId!)
    await expect(page.locator('video')).toHaveAttribute('src', '/media/emirates-demo.mp4')

    // The friend, still at the stadium, is told and follows straight into the same pub room.
    const prompt = friendPage.locator('.travel-prompt')
    await expect(prompt).toContainText('경기장팬님이 펍으로 갔어요')
    await prompt.getByRole('button', { name: '함께 가기' }).click()
    await expect(friendPage.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', pub.id)
    expect(roomOf(friendPage)).toBe(pubRoom)
    await expect(friendPage.locator('[data-self="true"]')).toHaveAttribute('data-participant-id', friendId!)
    await expect(page.locator(`[data-self="false"][data-participant-id="${friendId}"]`)).toHaveText('펍친구')
    await expect(friendPage.locator(`[data-self="false"][data-participant-id="${hostId}"]`)).toHaveText('경기장팬')

    // The side TV over the west booths shows another match.
    const tv = pub.layout.indoor!.sideScreens[0]
    await firstPerson(page)
    await lookAt(page, { x: tv.x, y: tv.y, z: tv.z })
    await page.waitForTimeout(1200)
    await screenshot(page, 'pub-side-tv.png')

    // Out on the street the host marches the party back to the stadium.
    for (const point of [{ x: 0, z: -1 }, { x: 0, z: 1.6 }]) await walkToPoint(page, page.locator('[data-self="true"]'), point)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText(pub.layout.indoor!.outdoor!.label)
    await page.getByRole('button', { name: '경기장으로 행진', exact: true }).click()
    await expect(page.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', emirates.id)
    expect(roomOf(page)).toBe(stadiumRoom)
    await expect(page.locator('.world-card > .preview-tag')).toHaveText('The Corner Flag 앞')
    await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-participant-id', hostId!)
    await expect(friendPage.locator('.travel-prompt')).toContainText('경기장팬님이 경기장으로 행진했어요')
    await friendPage.locator('.travel-prompt').getByRole('button', { name: '함께 가기' }).click()
    await expect(friendPage.locator('[data-stadium-id]')).toHaveAttribute('data-stadium-id', emirates.id)
    expect(roomOf(friendPage)).toBe(stadiumRoom)
    await expect(page.locator(`[data-self="false"][data-participant-id="${friendId}"]`)).toHaveText('펍친구')
    // A friend arriving later by the stadium invitation is offered to follow while anyone is in the pub.
    await expect(page.getByRole('button', { name: '펍으로 가기', exact: true })).toBeVisible()
    await walkToPoint(page, page.locator('[data-self="true"]'), { x: door.x - 6, z: door.z })
    await lookAt(page, { x: door.x + 0.8, y: 3.2, z: door.z })
    await screenshot(page, 'back-at-the-pub-door.png')
    expect(errors).toEqual([])
  } finally { await other.close() }
})
