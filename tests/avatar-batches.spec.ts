import { expect, test, type Locator, type Page } from '@playwright/test'
import { io, type Socket } from 'socket.io-client'

// Avatars are drawn in batches per kit (client/src/player/avatarBatches.tsx): more fans in
// the same kit must not add draw calls, and a new kit adds at most one batch of parts.
async function enter(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
}

function guest(baseURL: string, roomId: string, nickname: string) {
  const socket: Socket = io(baseURL, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { Origin: baseURL } })
  return new Promise<Socket>((resolve, reject) => {
    socket.once('joined', () => resolve(socket))
    socket.once('notice', reject)
    socket.once('connect_error', reject)
    socket.emit('join', { nickname, roomId, direct: true })
  })
}

/** Draw calls of a settled frame; the canvas samples them every two seconds. */
async function settledCalls(canvas: Locator) {
  let previous = -1
  for (let tries = 0; tries < 8; tries++) {
    await canvas.page().waitForTimeout(2300)
    const calls = Number(await canvas.getAttribute('data-draw-calls'))
    if (calls === previous) return calls
    previous = calls
  }
  return previous
}

test('같은 유니폼 팬이 늘어도 아바타 그리기 호출이 늘지 않는다', async ({ page, baseURL }) => {
  await enter(page, '묶음팬')
  const canvas = page.locator('canvas')
  await expect(canvas).toHaveAttribute('data-avatar-model', 'blender')
  await expect.poll(async () => Number(await canvas.getAttribute('data-draw-calls'))).toBeGreaterThan(0)
  const alone = await settledCalls(canvas)
  const roomId = new URL(page.url()).searchParams.get('room')!
  const guests: Socket[] = []
  try {
    for (let i = 0; i < 6; i++) guests.push(await guest(baseURL!, roomId, '같은팀' + i))
    await expect(page.locator('[data-self="false"]')).toHaveCount(6)
    // Seven Liverpool fans: still one kit batch (body, arms, thighs, calves) and one shadow batch.
    expect(await settledCalls(canvas)).toBe(alone)
    guests[0].emit('team', 'tottenham')
    await expect(page.locator('[data-self="false"][data-team="tottenham"]')).toHaveCount(1)
    const twoKits = await settledCalls(canvas)
    expect(twoKits - alone).toBeLessThanOrEqual(4)
    // Fur colours are per-instance attributes: other furs in the same kit add no draw call.
    guests[1].emit('look', { fur: 'cocoa' })
    guests[2].emit('look', { fur: 'grey' })
    await expect(page.locator('[data-self="false"][data-fur="cocoa"]')).toHaveCount(1)
    await expect(page.locator('[data-self="false"][data-fur="grey"]')).toHaveCount(1)
    const withFur = await settledCalls(canvas)
    expect(withFur).toBe(twoKits)
    // Hats ride on the body: one style in one club's colours is one more draw call for all wearers.
    for (const index of [3, 4, 5]) guests[index].emit('look', { fur: 'honey', hat: 'cap' })
    await expect(page.locator('[data-self="false"][data-hat="cap"]')).toHaveCount(3)
    expect(await settledCalls(canvas) - withFur).toBe(1)
  } finally {
    for (const socket of guests) socket.disconnect()
  }
})
