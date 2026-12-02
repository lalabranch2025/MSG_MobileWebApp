import { devices, expect, test, type Page } from '@playwright/test'
import { inBakZone } from '../shared/bakGame'
import { getStadium } from '../shared/stadiums'
import { BAK_MODEL_READY } from '../client/src/world/bakModel'
import { actorPosition } from './world-helpers'

const field = getStadium('anfield').layout.field!
const hub = (page: Page) => page.getByRole('region', { name: '경기일 팬 광장', exact: true })
const self = (page: Page) => page.locator('[data-self="true"]')
const hud = (page: Page) => page.getByRole('region', { name: '하프타임 박터트리기', exact: true })

async function enter(page: Page, nickname: string, invite?: string) {
  await page.goto(invite ?? '/')
  if (!invite) await page.locator('input[name="stadium"][value="anfield"]').check()
  await page.getByLabel('닉네임', { exact: true }).fill(nickname)
  await page.getByRole('button', { name: '라운지 입장', exact: true }).click()
  await expect(self(page)).toHaveAttribute('data-z', /\d/)
  await expect(hub(page)).toBeVisible()
}

/**
 * Throw from inside the page in the same frame the needle is near the middle, as a fan with
 * good timing would, until `hits` more hits have landed. Returns the fan's hit count.
 */
async function throwHits(page: Page, hits: number) {
  await page.bringToFront()
  return page.evaluate(async target => {
    const count = () => Number(document.querySelector('[data-testid="bak-mine"]')?.textContent?.match(/명중 (\d+)회/)?.[1] ?? 0)
    const start = count(), until = performance.now() + 60_000
    while (performance.now() < until && count() - start < target) {
      await new Promise(resolve => requestAnimationFrame(resolve))
      const aim = document.querySelector<HTMLElement>('.bak-aim'), button = document.querySelector<HTMLButtonElement>('.bak-throw')
      if (aim?.dataset.ready === 'true' && button && !button.disabled && Math.abs(Number(aim.dataset.aim)) < 0.12) button.click()
    }
    return count()
  }, hits)
}

test('박터트리기: 하프타임에 열리고, 줄에서 바늘에 맞춰 던져 이기면 박이 열리고 두 화면에 같은 결과가 보인다', async ({ page, browser, baseURL }) => {
  const other = await browser.newContext({ baseURL })
  const errors: string[] = []
  try {
    const friend = await other.newPage()
    for (const tab of [page, friend]) tab.on('pageerror', error => errors.push(error.message))
    await enter(page, '박팬')
    await enter(friend, '관중팬', page.url())
    // Closed outside halftime.
    await expect(hud(page)).toHaveCount(0)

    await hub(page).getByText('시연 안내와 경기 단계', { exact: true }).click()
    await page.getByLabel('시연 경기 단계', { exact: true }).selectOption('halftime')
    for (const tab of [page, friend]) await expect(hud(tab)).toHaveAttribute('data-status', 'waiting')
    await expect(friend.getByRole('button', { name: /박터트리기 참가/ })).toBeVisible()

    // Joining puts the fan on Liverpool's line; the friend's screen counts them.
    await page.getByRole('button', { name: /박터트리기 참가/ }).click()
    await expect.poll(async () => { const p = await actorPosition(self(page)); return inBakZone(field, 'home', p.x, p.z) }).toBe(true)
    await expect(friend.getByTestId('bak-average-home')).toContainText('1명')
    await expect(hud(page)).toHaveAttribute('data-status', 'countdown')
    await expect(hud(page)).toHaveAttribute('data-status', 'playing', { timeout: 15_000 })
    // Nobody joined Tottenham, so one virtual participant plays for them.
    await expect(hud(page)).toContainText('가상 응원단')
    await expect(page.locator('canvas')).toHaveAttribute('data-bak', 'playing')
    // The teammate's model once it is switched on, the placeholder stands until then.
    await expect(page.locator('canvas')).toHaveAttribute('data-bak-model', BAK_MODEL_READY ? 'blender' : 'code')

    // Pressing at the far edge (right after the cooldown) misses; in the middle it hits.
    await page.bringToFront()
    // The friend's screen sees the thrower's arm swing too (sampled every frame: the swing lasts 0.6 s).
    const swungForFriend = friend.waitForFunction(() => [...document.querySelectorAll<HTMLElement>('[data-self="false"]')]
      .some(label => label.textContent?.includes('박팬') && label.dataset.throwing === 'true'), null, { polling: 'raf', timeout: 10_000 })
    const missed = await page.evaluate(async () => {
      const until = performance.now() + 5000
      while (performance.now() < until) {
        await new Promise(resolve => requestAnimationFrame(resolve))
        const aim = document.querySelector<HTMLElement>('.bak-aim'), button = document.querySelector<HTMLButtonElement>('.bak-throw')
        if (aim?.dataset.ready === 'true' && Number(aim.dataset.aim) > 0.95 && button && !button.disabled) { button.click(); return true }
      }
      return false
    })
    expect(missed).toBe(true)
    await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-self="true"]')?.dataset.throwing === 'true', null, { polling: 'raf', timeout: 3_000 })
    await swungForFriend
    await expect(page.getByTestId('bak-mine')).toContainText('내 명중 0회 / 1번')
    expect(await throwHits(page, 10)).toBe(10)

    // Ten hits for one thrower is an average of ten: the 박 opens and the whole ground applauds.
    await expect(page.locator('canvas')).toHaveAttribute('data-bak-open', 'home')
    await expect(page.locator('canvas')).toHaveAttribute('data-crowd-reaction', 'bak-applause', { timeout: 4_000 })
    // Liverpool wins on both screens.
    for (const tab of [page, friend]) {
      await expect(hud(tab)).toHaveAttribute('data-status', 'result')
      await expect(tab.getByTestId('bak-status')).toHaveText('리버풀 승리!')
      await expect(tab.getByTestId('bak-average-home')).toContainText('10.0')
      await expect(tab.locator('canvas')).toHaveAttribute('data-bak-open', 'home')
    }
    // Only the winner gets the demo coupon card, shortly after the 박 opens.
    await expect(page.getByRole('dialog', { name: '체험용 쿠폰' })).toContainText('오늘의 쿠폰을 받았어요')
    await expect(friend.getByRole('dialog', { name: '체험용 쿠폰' })).toHaveCount(0)

    // The second half closes the game for everyone.
    await page.getByLabel('시연 경기 단계', { exact: true }).selectOption('live')
    for (const tab of [page, friend]) await expect(hud(tab)).toHaveCount(0)
    await expect(page.locator('canvas')).not.toHaveAttribute('data-bak', /./)
    expect(errors).toEqual([])
  } finally {
    await other.close()
  }
})

test('박터트리기: 320px 휴대폰에서도 던지기 버튼과 점수판이 이동·음성·응원 조작과 겹치지 않는다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 320, height: 640 }, deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    await page.goto('/')
    await page.locator('input[name="stadium"][value="anfield"]').check()
    await page.getByLabel('닉네임', { exact: true }).fill('작은화면팬')
    await page.getByRole('button', { name: '바로 관람', exact: true }).tap()
    await expect(hub(page)).toBeVisible()
    await hub(page).getByText('시연 안내와 경기 단계', { exact: true }).tap()
    await page.getByLabel('시연 경기 단계', { exact: true }).selectOption('halftime')
    await page.getByRole('button', { name: /박터트리기 참가/ }).tap()
    await expect(hud(page)).toHaveAttribute('data-status', 'playing', { timeout: 15_000 })
    const stage = page.getByRole('region', { name: '공동관람 화면' }).locator('.stage')
    await stage.scrollIntoViewIfNeeded()
    const problems = await stage.evaluate(el => {
      const frame = el.getBoundingClientRect()
      const controls = Array.from(el.querySelectorAll<HTMLElement>('.stage-tools button, .stage-bottom button, .touch-movement button, .movement-stick'))
        .filter(target => target.getClientRects().length && getComputedStyle(target).visibility === 'visible')
      const name = (target: HTMLElement) => target.getAttribute('aria-label') || target.innerText.trim()
      const overlap = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      const errors: string[] = []
      const throwButton = el.querySelector<HTMLElement>('.bak-throw'), card = el.querySelector<HTMLElement>('.bak-hud')
      if (!throwButton || !card) return ['던지기 버튼이나 점수판이 없음']
      const button = throwButton.getBoundingClientRect(), hudBox = card.getBoundingClientRect()
      if (button.width < 44 || button.height < 44) errors.push('던지기 터치 영역이 44px보다 작음')
      if (button.left < frame.left || button.right > frame.right || button.top < frame.top || button.bottom > frame.bottom) errors.push('던지기 버튼이 경기장 밖으로 잘림')
      if (!throwButton.contains(document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2))) errors.push('던지기 버튼 중앙이 가려짐')
      if (overlap(button, hudBox)) errors.push('던지기 · 점수판 겹침')
      for (const control of controls) {
        const box = control.getBoundingClientRect()
        if (overlap(button, box)) errors.push('던지기 · ' + name(control) + ' 겹침')
        if (overlap(hudBox, box) && !control.closest('.stage-tools')) errors.push('점수판 · ' + name(control) + ' 겹침')
      }
      return errors
    })
    expect(problems).toEqual([])
  } finally {
    await phone.close()
  }
})
