import { expect, test, type Page } from '@playwright/test'

test.use({ launchOptions: {
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'],
} })

declare global {
  interface Window {
    voiceTest: { peers: RTCPeerConnection[]; microphones: MediaStreamTrack[]; gains: GainNode[]; outputs: AnalyserNode[] }
    finishMicPrompt: () => void
  }
}

async function observeVoice(page: Page) {
  await page.addInitScript(() => {
    const probe: Window['voiceTest'] = { peers: [], microphones: [], gains: [], outputs: [] }
    window.voiceTest = probe
    const NativePeer = window.RTCPeerConnection
    window.RTCPeerConnection = class extends NativePeer {
      constructor(configuration?: RTCConfiguration) {
        super(configuration)
        probe.peers.push(this)
      }
    }
    const createGain = AudioContext.prototype.createGain
    AudioContext.prototype.createGain = function () {
      const gain = createGain.call(this)
      probe.gains.push(gain)
      const analyser = this.createAnalyser()
      analyser.fftSize = 8192
      gain.connect(analyser)
      probe.outputs.push(analyser)
      return gain
    }
    const devices = navigator.mediaDevices
    const getUserMedia = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async constraints => {
      const stream = await getUserMedia(constraints)
      probe.microphones.push(...stream.getAudioTracks())
      return stream
    }
  })
}

async function enter(page: Page, url: string, nickname: string) {
  await page.goto(url)
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(nickname)
}

async function incomingAudioBytes(page: Page) {
  return page.evaluate(async () => {
    let bytes = 0
    for (const peer of window.voiceTest.peers) {
      if (peer.connectionState !== 'connected') continue
      const stats = await peer.getStats()
      stats.forEach(stat => {
        if (stat.type === 'inbound-rtp' && stat.kind === 'audio') bytes += stat.bytesReceived
      })
    }
    return bytes
  })
}

const micOn = (page: Page) => page.getByRole('button', { name: '근거리 음성 켜기', exact: true })
const micOff = (page: Page) => page.getByRole('button', { name: '근거리 음성 끄기', exact: true })

// Sample decoded sound after the listener's per-peer gain.
function audioPeak(page: Page, index: number, readings = 1) {
  return page.evaluate(async ({ index, readings }) => {
    const output = window.voiceTest.outputs.at(index)
    if (!output || output.context.state !== 'running') return null
    const samples = new Float32Array(output.fftSize)
    let peak = 0
    for (let i = 0; i < readings; i++) {
      if (i > 0) await new Promise(resolve => setTimeout(resolve, 150))
      output.getFloatTimeDomainData(samples)
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
    }
    return peak
  }, { index, readings })
}

function expectAudible(page: Page, index = -1) {
  return expect.poll(() => audioPeak(page, index), { intervals: [60, 90, 120] }).toBeGreaterThan(0.001)
}

test('두 팬이 동의한 뒤 음성이 전달되고 거리·관람 전환·마이크 끄기·퇴장이 반영된다', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL, permissions: ['microphone'] })
  const second = await browser.newContext({ baseURL, permissions: ['microphone'] })
  try {
    const a = await first.newPage()
    const b = await second.newPage()
    await Promise.all([observeVoice(a), observeVoice(b)])
    await enter(a, '/', '음성홈')
    await enter(b, a.url(), '음성원정')
    expect(await a.evaluate(() => window.voiceTest.microphones.length)).toBe(0)
    await micOn(a).click()
    await expect(micOff(a)).toContainText('대화 0명')
    expect(await b.evaluate(() => window.voiceTest.microphones.length)).toBe(0)
    await micOn(b).click()
    for (const page of [a, b]) {
      await expect(micOff(page)).toContainText('대화 1명')
      await expect.poll(() => incomingAudioBytes(page)).toBeGreaterThan(0)
      await expectAudible(page)
    }
    const gain = () => b.evaluate(() => window.voiceTest.gains.at(-1)?.gain.value ?? -1)
    await expect.poll(gain).toBeCloseTo(1, 1)
    await a.getByRole('button', { name: '집중 보기' }).click()
    const before = await incomingAudioBytes(a)
    await a.getByRole('button', { name: '소리 켜기', exact: true }).click()
    await expect.poll(() => incomingAudioBytes(a)).toBeGreaterThan(before)
    await a.getByRole('button', { name: '관람 조작 표시' }).click({ force: true })
    await a.getByRole('button', { name: '응원석으로', exact: true }).click()
    // The new home grounds seat friends beside one another so conversation continues.
    await a.getByRole('button', { name: '앉기', exact: true }).click()
    await b.bringToFront()
    await expect(b.locator('[data-self="false"]')).toHaveAttribute('data-seat-id', /.+/)
    await b.getByRole('button', { name: '앉기', exact: true }).click()
    await expect(b.getByRole('button', { name: '일어서기', exact: true })).toBeVisible()
    const distance = () => b.evaluate(() => {
      const self = document.querySelector<HTMLElement>('[data-self="true"]')!.dataset
      const peer = document.querySelector<HTMLElement>('[data-self="false"]')!.dataset
      return Math.hypot(Number(self.x) - Number(peer.x), Number(self.z) - Number(peer.z))
    })
    await expect.poll(distance).toBeLessThan(2)
    await expect.poll(gain).toBeCloseTo(1, 1)
    await expect(micOff(b)).toContainText('대화 1명')
    await expectAudible(b)
    await b.getByRole('button', { name: '일어서기', exact: true }).click()
    // Standing is acknowledged by the server and resets held movement keys.
    await expect(b.locator('[data-self="true"]')).not.toHaveAttribute('data-seat-id', /.+/)
    // Face the pitch: forwards leaves the stand through its open forecourt;
    // backwards returns along the same first-person heading without entering chair rows.
    await b.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await expect(b.locator('canvas')).toHaveAttribute('data-camera-mode', 'first-person')
    async function walkUntil(key: string, reached: (distance: number) => boolean) {
      await b.keyboard.down(key)
      try {
        await expect.poll(async () => reached(await distance()), { timeout: 6000, intervals: [35, 50] }).toBe(true)
      } finally { await b.keyboard.up(key) }
    }
    await walkUntil('KeyW', value => value >= 2.65)
    await expect(async () => {
      const separation = await distance()
      const value = await gain()
      expect(separation).toBeGreaterThan(2)
      expect(separation).toBeLessThan(4)
      expect(value, `gain at avatar distance ${separation}`).toBeCloseTo((4 - separation) / 2, 1)
    }).toPass({ timeout: 6000, intervals: [100, 250] })
    await walkUntil('KeyW', value => value > 4.3)
    await expect(micOff(b)).toContainText('대화 0명')
    await expect.poll(() => b.evaluate(() => window.voiceTest.peers.every(p => p.connectionState === 'closed'))).toBe(true)
    await walkUntil('KeyS', value => value < 3.4)
    await expect(micOff(b)).toContainText('대화 1명')
    await expect.poll(() => incomingAudioBytes(b)).toBeGreaterThan(0)
    await expectAudible(b)
    await micOff(a).click()
    await expect(micOn(a)).toBeVisible()
    await expect(micOff(b)).toContainText('대화 0명')
    expect(await a.evaluate(() => window.voiceTest.microphones.every(t => t.readyState === 'ended'))).toBe(true)
    await micOn(a).click()
    await expect(micOff(b)).toContainText('대화 1명')
    await a.getByRole('button', { name: '나가기', exact: true }).click()
    await expect(micOff(b)).toContainText('대화 0명')
    expect(await a.evaluate(() => window.voiceTest.microphones.every(t => t.readyState === 'ended'))).toBe(true)
  } finally { await Promise.all([first.close(), second.close()]) }
})

test('내 마이크와 참가자별·전체 음소거는 서로 독립적이며 새 음성 연결에도 적용된다', async ({ browser, baseURL }) => {
  const contexts = await Promise.all(Array.from({ length: 3 }, () => browser.newContext({
    baseURL, permissions: ['microphone'], viewport: { width: 960, height: 640 },
  })))
  try {
    const [a, b, c] = await Promise.all(contexts.map(context => context.newPage()))
    await Promise.all([a, b, c].map(observeVoice))
    await enter(a, '/', '음성홈')
    await enter(b, a.url(), '음성원정')
    const settings = a.getByRole('button', { name: '음성 설정', exact: true })
    const button = (name: string) => a.getByRole('button', { name, exact: true })
    async function toggle(name: string, pressed: boolean) {
      const control = button(name)
      await control.click()
      await expect(control).toHaveAttribute('aria-pressed', String(pressed))
    }
    const receivedGain = (index: number) => a.evaluate(i => window.voiceTest.gains.at(i)?.gain.value ?? -1, index)
    const outgoingTracks = () => a.evaluate(() => window.voiceTest.peers
      .filter(p => p.connectionState === 'connected')
      .flatMap(p => p.getSenders().map(sender => sender.track?.enabled)))
    const capture = () => a.evaluate(() => window.voiceTest.microphones.map(track => track.enabled))

    await settings.click()
    await toggle('내 마이크 음소거', true)
    expect(await capture()).toEqual([])
    await a.keyboard.press('Escape')
    await micOn(a).click()
    await micOn(b).click()
    await expect(micOff(a)).toContainText('대화 1명')
    await expect.poll(capture).toEqual([false])
    await expect.poll(outgoingTracks).toEqual([false])
    await expectAudible(a, 0)
    await expect.poll(() => incomingAudioBytes(b)).toBeGreaterThan(0)
    await expect.poll(() => audioPeak(b, 0, 4)).toBeLessThan(0.001)

    await settings.click()
    await toggle('내 마이크 음소거', false)
    await toggle('음성원정 음소거', true)
    await expect.poll(() => receivedGain(0)).toBe(0)
    await expectAudible(b, 0)

    await toggle('모든 참가자 음소거', true)
    await enter(c, a.url(), '음성신입')
    await micOn(c).click()
    // A created B's link first, then C's after enabling global mute.
    await expect.poll(() => receivedGain(1)).toBe(0)
    await toggle('모든 참가자 음소거', false)
    await expect(button('음성원정 음소거')).toHaveAttribute('aria-pressed', 'true')
    await expectAudible(a, 1)
    expect(await receivedGain(0)).toBe(0)
    await toggle('내 마이크 음소거', true)
    await expect.poll(outgoingTracks).toEqual([false, false])
    await expectAudible(a, 1)
    await toggle('내 마이크 음소거', false)
    await expect.poll(outgoingTracks).toEqual([true, true])

    // A reconnecting participant gets another socket and a fresh WebRTC pair.
    await b.reload()
    await expect(b.locator('[data-self="true"]')).toHaveText('음성원정')
    await micOn(b).click()
    await expect.poll(() => receivedGain(2)).toBe(0)
    await expect(button('음성원정 음소거')).toHaveAttribute('aria-pressed', 'true')
    await toggle('음성원정 음소거', false)
    await expectAudible(a, 2)
    expect(await capture()).toEqual([true])
    await button('음성 설정 닫기').click()
    await expect(micOff(a)).toContainText('대화 2명')
  } finally {
    await Promise.all(contexts.map(context => context.close()))
  }
})

test('모바일 집중 보기에서 음성 설정을 터치로 열고 닫는다', async ({ browser, baseURL }) => {
  const mobile = await browser.newContext({
    baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
  })
  try {
    const page = await mobile.newPage()
    await enter(page, '/', '모바일팬')
    await page.getByRole('button', { name: '집중 보기', exact: true }).tap()
    await page.getByRole('button', { name: '관람 조작 표시' }).tap({ force: true })
    const settings = page.getByRole('button', { name: '음성 설정', exact: true })
    const dialog = page.getByRole('dialog', { name: '음성 설정' })
    await settings.tap()
    const mute = dialog.getByRole('button', { name: '모든 참가자 음소거' })
    await mute.tap()
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await dialog.getByRole('button', { name: '음성 설정 닫기' }).tap()
    await expect(dialog).toBeHidden()
    await settings.tap()
    await expect(mute).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(settings).toHaveAttribute('aria-expanded', 'false')
    await expect(page.getByRole('button', { name: '응원석으로' })).toBeVisible()
  } finally { await mobile.close() }
})

test('마이크 권한을 거절해도 채팅을 계속 쓸 수 있다', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError') }
  })
  await enter(page, '/', '텍스트팬')
  await page.getByRole('button', { name: '근거리 음성 켜기' }).click()
  await expect(page.getByRole('alert')).toContainText('마이크')
  await page.getByRole('button', { name: '채팅', exact: true }).click()
  await page.getByRole('textbox', { name: '채팅 메시지' }).fill('글로 응원할게요')
  await page.getByRole('button', { name: '전송' }).click()
  await expect(page.getByRole('log')).toContainText('글로 응원할게요')
})

test('권한 요청을 취소한 뒤 늦게 허용된 마이크도 해제한다', async ({ context, page }) => {
  await context.grantPermissions(['microphone'])
  await observeVoice(page)
  await enter(page, '/', '취소팬')
  await page.evaluate(() => {
    const devices = navigator.mediaDevices
    const capture = devices.getUserMedia.bind(devices)
    devices.getUserMedia = async constraints => {
      await new Promise<void>(resolve => { window.finishMicPrompt = resolve })
      return capture(constraints)
    }
  })
  await page.getByRole('button', { name: '근거리 음성 켜기' }).click()
  await page.getByRole('button', { name: '마이크 연결 취소' }).click()
  await page.evaluate(() => window.finishMicPrompt())
  await expect.poll(() => page.evaluate(() => window.voiceTest.microphones.map(t => t.readyState))).toEqual(['ended'])
  await expect(page.getByRole('button', { name: '근거리 음성 켜기' })).toBeVisible()
})
