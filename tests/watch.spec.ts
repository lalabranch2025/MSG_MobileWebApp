import { chromium, devices, expect, test, type Page } from '@playwright/test'
import { MATCH } from '../shared/match'

async function admit(page: Page, name: string, url = '/') {
  await page.goto(url)
  await page.getByLabel('닉네임', { exact: true }).fill(name)
  await page.getByRole('button', { name: '바로 관람', exact: true }).click()
  await expect(page.locator('[data-self="true"]')).toHaveText(name)
  await expect(page).toHaveURL(/\?room=/)
  await expect.poll(() => page.locator('video').evaluate(v => !v.paused && v.readyState >= 2)).toBe(true)
}

async function waitForPhase(page: Page, seconds: number) {
  await page.waitForFunction(s => {
    const v = document.querySelector('video')
    return v && !v.paused && !v.seeking && v.currentTime >= s && v.currentTime < s + 4
  }, seconds, { polling: 100, timeout: 80_000 })
}

async function observeGoal(page: Page) {
  // Compare visible media frames with a common epoch, independent of the room clock implementation.
  await page.evaluate(goal => {
    const v = document.querySelector('video')!
    const check: VideoFrameRequestCallback = (now, frame) => {
      if (frame.mediaTime >= goal) v.dataset.goalPresented = String(performance.timeOrigin + now)
      else v.requestVideoFrameCallback(check)
    }
    v.requestVideoFrameCallback(check)
  }, MATCH.goalAt)
}

test('초대받은 친구가 20초 늦게 합류해 다른 보기에서 같은 골을 보고 응원한다', async ({ page: host, baseURL }, info) => {
  test.setTimeout(175_000)
  // Separate browser processes keep both viewers foreground, as on separate devices.
  const secondBrowser = await chromium.launch(info.project.use.launchOptions)
  const friend = await secondBrowser.newContext({ baseURL, viewport: { width: 1040, height: 720 } })
  const guest = await friend.newPage()
  try {
    await admit(host, '홈팬')
    await guest.goto(host.url())
    await guest.getByLabel('닉네임', { exact: true }).fill('원정팬')
    await expect(guest.getByRole('button', { name: '바로 관람', exact: true })).toBeEnabled()
    await host.bringToFront()
    await waitForPhase(host, 20)
    await guest.bringToFront()
    await guest.getByRole('button', { name: '바로 관람', exact: true }).click()
    await expect(guest.locator('[data-self="true"]')).toBeVisible()
    await expect.poll(() => guest.locator('video').evaluate(v => !v.seeking && !v.paused && v.currentTime >= 19)).toBe(true)
    const mediaTime = (p: Page) => p.locator('video').evaluate(v => v.currentTime)
    await expect.poll(async () => {
      const [a, b] = await Promise.all([mediaTime(host), mediaTime(guest)])
      return Math.abs(a - b)
    }).toBeLessThan(1)
    const startPose = await guest.locator('[data-self="true"]').evaluate(el => [el.getAttribute('data-x'),el.getAttribute('data-z'),el.getAttribute('data-yaw')])
    const original = await guest.locator('video').elementHandle()
    await guest.getByRole('button', { name: '소리 켜기', exact: true }).click()
    const score = (p: Page) => p.locator('[data-home][data-away]')
    await expect(score(guest)).toHaveAttribute('data-home','0')
    await Promise.all([observeGoal(host), observeGoal(guest)])
    await waitForPhase(host, 35)
    const before = await mediaTime(guest)
    await guest.getByRole('button', { name: '집중 보기', exact: true }).click()
    await expect(guest.locator('[data-view="focus"]')).toBeVisible()
    expect(await guest.locator('video').evaluate((v, previous) => previous === v && !v.muted, original)).toBe(true)
    expect(await mediaTime(guest)).toBeGreaterThanOrEqual(before - 0.2)
    await expect(guest.locator('video')).toHaveCount(1)
    const goalTimes = await Promise.all([host, guest].map(async p => {
      await expect(p.locator('video')).toHaveAttribute('data-goal-presented', /\d+/, { timeout: 20_000 })
      return Number(await p.locator('video').getAttribute('data-goal-presented'))
    }))
    const skew = Math.abs(goalTimes[0] - goalTimes[1])
    console.log('Presented goal frame difference (ms):', Math.round(skew))
    expect(skew).toBeLessThanOrEqual(1000)
    for (const tab of [host,guest]) {
      await expect(score(tab)).toHaveAttribute('data-home','1')
      await expect(score(tab)).toHaveAttribute('data-away','0')
    }
    const focus = guest.locator('[data-view="focus"]')
    await expect(focus).toHaveAttribute('data-controls','hidden')
    await Promise.all([
      host.screenshot({ path: info.outputPath('night-terrace.png') }),
      guest.screenshot({ path: info.outputPath('focus-hidden.png') }),
    ])
    await guest.getByRole('button',{name:'관람 조작 표시'}).click()
    await expect(focus).toHaveAttribute('data-controls','shown')
    await expect(focus.locator('.stage-tools')).toHaveCSS('opacity','1')
    await guest.screenshot({ path: info.outputPath('focus-controls.png') })
    await host.getByRole('button', { name: '응원하기', exact: true }).click()
    await expect(guest.getByTestId('focus-reaction').filter({hasText:'홈팬'})).toBeVisible()
    if (await focus.getAttribute('data-controls') === 'hidden') await guest.getByRole('button',{name:'관람 조작 표시'}).click()
    await guest.getByRole('button', { name:'응원석으로',exact:true }).click()
    expect(await guest.locator('[data-self="true"]').evaluate(el => [el.getAttribute('data-x'),el.getAttribute('data-z'),el.getAttribute('data-yaw')])).toEqual(startPose)
  } catch (error) {
    for (const p of [host, guest]) {
      const state=await p.locator('video').evaluate(v=>({ t:v.currentTime, paused:v.paused,seeking:v.seeking,ready:v.readyState,
        visibility:document.visibilityState, buffered:v.buffered.length?[v.buffered.start(0),v.buffered.end(0)]:[], error:v.error?.message }))
      console.log('Viewer playback at failure:',p.url(),state)
    }
    throw error
  } finally { await secondBrowser.close() }
})

test('모바일 가로 전체화면에서 채팅을 닫고 같은 영상을 계속 본다', async ({ browser,baseURL },info) => {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL,viewport:{width:915,height:412}, deviceScaleFactor:1 })
  try {
    const page=await ctx.newPage()
    await admit(page,'모바일팬')
    await page.getByRole('button',{name:'집중 보기',exact:true}).tap()
    await page.getByRole('button',{name:'전체 화면',exact:true}).tap()
    const focus=page.locator('[data-view="focus"]')
    if (await focus.getAttribute('data-controls') === 'hidden') await page.getByRole('button',{name:'관람 조작 표시'}).tap()
    const chat=page.getByRole('button',{name:'채팅',exact:true})
    const box=await chat.boundingBox()
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.height).toBeGreaterThanOrEqual(44)
    await chat.tap()
    await page.getByRole('textbox',{name:'채팅 메시지'}).fill('골 장면 봤어?')
    await page.getByRole('button',{name:'전송',exact:true}).tap()
    await expect(page.getByRole('log').getByText('골 장면 봤어?',{exact:true})).toBeVisible()
    const chatBounds = await page.locator('#watch-chat').boundingBox()
    const pictureBounds = await page.locator('video').boundingBox()
    expect(pictureBounds!.x + pictureBounds!.width).toBeLessThanOrEqual(chatBounds!.x + 1)
    await page.screenshot({path:info.outputPath('mobile-chat.png')})
    await page.waitForTimeout(3200)
    await expect(focus).toHaveAttribute('data-controls','shown')
    await page.getByRole('button',{name:'채팅 닫기',exact:true}).tap()
    const t = await page.locator('video').evaluate(v => v.currentTime)
    await expect.poll(() => page.locator('video').evaluate(v=>v.currentTime)).not.toBe(t)
    await page.screenshot({path:info.outputPath('mobile-landscape.png')})
    await page.getByRole('button',{name:'전체 화면 닫기',exact:true}).tap()
    await page.getByRole('button',{name:'응원석으로',exact:true}).tap()
    await expect(page.getByRole('group',{name:'이동 스틱',exact:true})).toBeVisible()
  } finally { await ctx.close() }
})

test('초대방을 새로고침하면 경기로 복귀하고 다른 방의 대화와 응원은 도착하지 않는다', async ({page:home,browser,baseURL}) => {
  const separate = await browser.newContext({baseURL,viewport:{width:900,height:650}})
  try {
    await admit(home,'홈관중')
    const invite = home.url()
    const away = await separate.newPage()
    await admit(away,'다른방관중')
    expect(away.url()).not.toBe(invite)
    await away.getByRole('button',{name:'집중 보기',exact:true}).click()
    await away.getByRole('button',{name:'채팅',exact:true}).click()
    await home.getByRole('button',{name:'채팅',exact:true}).click()
    await home.getByRole('textbox',{name:'채팅 메시지'}).fill('이 방에만 보이는 대화')
    await home.getByRole('button',{name:'전송',exact:true}).click()
    await expect(home.getByRole('log').getByText('이 방에만 보이는 대화')).toBeVisible()
    await home.getByRole('button',{name:'채팅 닫기'}).click()
    await home.getByRole('button',{name:'응원하기',exact:true}).click()
    await expect(home.locator('[data-self="true"]')).toHaveAttribute('data-emote','cheer')
    await expect(away.getByRole('log').getByText('이 방에만 보이는 대화')).toHaveCount(0)
    await expect(away.getByTestId('focus-reaction')).toHaveCount(0)
    const prior = await home.locator('video').evaluate(v=>v.currentTime)
    const time = Date.now()
    await home.reload()
    await expect(home.locator('[data-self="true"]')).toHaveText('홈관중')
    await expect(home).toHaveURL(invite)
    await expect.poll(async () => {
      const phase=await home.locator('video').evaluate(v=>v.paused || v.seeking ? null : v.currentTime)
      if (phase===null) return Infinity
      const expected=(prior+(Date.now()-time)/1000)%MATCH.duration
      const delta=Math.abs(phase-expected)
      return Math.min(delta,MATCH.duration-delta)
    }).toBeLessThan(1)
  } finally { await separate.close() }
})
