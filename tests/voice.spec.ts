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
    const micOn = (page: Page) => page.getByRole('button', { name: '근거리 음성 켜기', exact: true })
    const micOff = (page: Page) => page.getByRole('button', { name: '근거리 음성 끄기', exact: true })
    await micOn(a).click()
    await expect(micOff(a)).toContainText('대화 0명')
    expect(await b.evaluate(() => window.voiceTest.microphones.length)).toBe(0)
    await micOn(b).click()
    for (const page of [a, b]) {
      await expect(micOff(page)).toContainText('대화 1명')
      await expect.poll(() => incomingAudioBytes(page)).toBeGreaterThan(0)
      // Sample the decoded sound after proximity gain, not just RTP traffic.
      await expect.poll(() => page.evaluate(() => {
        const output = window.voiceTest.outputs.at(-1)
        if (!output) return 0
        const samples = new Float32Array(output.fftSize)
        output.getFloatTimeDomainData(samples)
        return samples.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)
      }), { intervals: [60, 90, 120] }).toBeGreaterThan(0.001)
    }
    const gain = () => b.evaluate(() => window.voiceTest.gains.at(-1)?.gain.value ?? -1)
    await expect.poll(gain).toBeCloseTo(1, 1)
    await a.getByRole('button', { name: '집중 보기' }).click()
    const before = await incomingAudioBytes(a)
    await a.getByRole('button', { name: '소리 켜기', exact: true }).click()
    await expect.poll(() => incomingAudioBytes(a)).toBeGreaterThan(before)
    await a.getByRole('button', { name: '관람 조작 표시' }).click({ force: true })
    await a.getByRole('button', { name: '응원석으로', exact: true }).click()
    // Fixed aisle and chair positions give repeatable samples in each of the three distance bands.
    await a.getByRole('button', { name: '앉기', exact: true }).click()
    await b.bringToFront()
    await expect(async () => {
      const distance = await b.evaluate(() => {
        const self = document.querySelector<HTMLElement>('[data-self="true"]')!.dataset
        const peer = document.querySelector<HTMLElement>('[data-self="false"]')!.dataset
        return Math.hypot(Number(self.x) - Number(peer.x), Number(self.z) - Number(peer.z))
      })
      const value = await gain()
      expect(distance).toBeGreaterThan(2)
      expect(distance).toBeLessThan(4)
      expect(value, `gain at avatar distance ${distance}`).toBeCloseTo((4 - distance) / 2, 1)
    }).toPass({ timeout: 6000, intervals: [100, 250] })
    await b.getByRole('button', { name: '앉기', exact: true }).click()
    await expect(micOff(b)).toContainText('대화 0명')
    await expect.poll(() => b.evaluate(() => window.voiceTest.peers.every(p => p.connectionState === 'closed'))).toBe(true)
    await b.getByRole('button', { name: '일어서기', exact: true }).click()
    await expect(micOff(b)).toContainText('대화 1명')
    await expect.poll(() => incomingAudioBytes(b)).toBeGreaterThan(0)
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
