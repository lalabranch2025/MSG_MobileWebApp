import { devices, expect, test, type Page } from '@playwright/test'

async function join(page: Page, url: string) {
  await page.goto(url)
  await page.getByLabel('닉네임', { exact: true }).fill('같은닉네임')
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toBeVisible()
}

test('같은 닉네임도 발화자 위에 최신 말풍선 하나를 표시하고 전문은 채팅창에 남긴다', async ({ page, browser, baseURL }, info) => {
  const mobile = await browser.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1, baseURL })
  try {
    await join(page, '/')
    const peer = await mobile.newPage()
    await join(peer, page.url())
    await expect(page.locator('[data-player-id]')).toHaveCount(2)
    await peer.getByRole('button', { name: '카메라 시점 전환' }).tap()
    await page.getByRole('button', { name: '채팅', exact: true }).click()

    const ownBubble = page.locator('.avatar-label-anchor:has([data-self="true"]) .avatar-speech')
    const peerBubble = peer.locator('.avatar-label-anchor:has([data-self="false"]) .avatar-speech')
    const message = '<b>같이 응원해요!</b> ' + '다음 골도 기대돼요. '.repeat(15)
    const send = async (text: string) => {
      await page.getByRole('textbox', { name: '채팅 메시지' }).fill(text)
      await page.getByRole('button', { name: '전송', exact: true }).click()
    }
    await send(message)
    await expect(ownBubble).toHaveText(message.trim())
    await expect(peerBubble).toBeVisible()
    await expect(peerBubble).toHaveText(message.trim())
    await expect(peerBubble.locator('b')).toHaveCount(0)
    await expect(peer.locator('.avatar-label-anchor:has([data-self="true"]) .avatar-speech')).toHaveCount(0)
    const content = peerBubble.locator('.avatar-speech-text')
    expect(await content.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true)

    await send('골!')
    await expect(ownBubble).toHaveText('골!')
    await expect(peerBubble).toHaveText('골!')
    await peer.locator('.stage').screenshot({ path: info.outputPath('chat-bubble.png') })
    await peer.getByRole('button', { name: '집중 보기', exact: true }).tap()
    await expect(peerBubble).toHaveCount(0)
    await peer.getByRole('button', { name: '응원석으로', exact: true }).tap()
    await expect(peerBubble).toHaveCount(0)

    await expect(ownBubble).toHaveCount(0, { timeout: 8000 })
    await peer.getByRole('button', { name: '채팅', exact: true }).tap()
    const log = peer.getByRole('log', { name: '채팅 기록' })
    await expect(log.getByText(message.trim(), { exact: true })).toBeVisible()
    await expect(log.getByText('골!', { exact: true })).toBeVisible()
  } finally { await mobile.close() }
})
