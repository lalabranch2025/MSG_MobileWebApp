import { devices, expect, test, type Locator } from '@playwright/test'

async function checkTouchTargets(stage: Locator) {
  await stage.scrollIntoViewIfNeeded()
  const problems = await stage.evaluate(el => {
    const frame = el.getBoundingClientRect()
    const targets = Array.from(el.querySelectorAll<HTMLElement>(
      '.stage-tools button, .stage-bottom button, .seat-action button, .touch-movement button, .movement-stick',
    )).filter(target => target.getClientRects().length && getComputedStyle(target).visibility === 'visible')
    const errors: string[] = []
    const name = (target: HTMLElement) => target.getAttribute('aria-label') || target.innerText
    for (const [index, target] of targets.entries()) {
      const box = target.getBoundingClientRect()
      const label = name(target)
      if (box.width < 44 || box.height < 44) errors.push(label + ' 터치 영역이 44px보다 작음')
      if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom) {
        errors.push(label + ' 경기장 밖으로 잘림')
      }
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      if (!target.contains(top)) errors.push(label + ' 중앙이 다른 요소에 가려짐')
      for (const other of targets.slice(index + 1)) {
        const next = other.getBoundingClientRect()
        if (next.left < box.right && next.right > box.left && next.top < box.bottom && next.bottom > box.top) {
          errors.push(label + ' · ' + name(other) + ' 겹침')
        }
      }
    }
    return errors
  })
  expect(problems).toEqual([])
}

test('320px 경기장에서 패드를 어느 쪽에 두어도 좌석·음성·응원 버튼을 누를 수 있다', async ({ browser, baseURL }) => {
  const phone = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 320, height: 640 }, deviceScaleFactor: 1, baseURL })
  try {
    const page = await phone.newPage()
    await page.goto('/')
    await page.getByLabel('닉네임', { exact: true }).fill('작은화면팬')
    await page.getByRole('button', { name: '바로 관람', exact: true }).tap()
    const stage = page.getByRole('region', { name: '공동관람 화면' }).locator('.stage')
    const pad = stage.getByRole('group', { name: '터치 이동', exact: true })
    const sit = stage.getByRole('button', { name: '앉기', exact: true })
    const more = stage.getByRole('button', { name: '감정 표현', exact: true })
    await expect(sit).toBeVisible()
    for (const [layout, side] of [['stick', 'left'], ['stick', 'right'], ['buttons', 'left'], ['buttons', 'right']]) {
      if (layout !== 'stick' || side !== 'left') {
        await page.getByRole('button', { name: '조작 설정', exact: true }).tap()
        await page.getByLabel(/^이동 방식/).selectOption(layout)
        await page.getByLabel(/^이동 패드 위치/).selectOption(side)
        await page.getByRole('button', { name: '가이드 닫기', exact: true }).tap()
      }
      await expect(pad).toHaveAttribute('data-layout', layout)
      const [movement, social, seat] = await Promise.all([pad.boundingBox(), more.boundingBox(), sit.boundingBox()])
      if (!movement || !social || !seat) throw new Error('이동·응원·착석 조작을 찾을 수 없습니다.')
      if (side === 'left') expect(movement.x + movement.width).toBeLessThanOrEqual(Math.min(social.x, seat.x))
      else expect(movement.x).toBeGreaterThanOrEqual(Math.max(social.x + social.width, seat.x + seat.width))
      await checkTouchTargets(stage)
      await more.tap()
      await expect(stage.getByRole('button', { name: '손 흔들기', exact: true })).toBeVisible()
      await checkTouchTargets(stage)
      await more.tap()
    }
    await stage.getByRole('button', { name: '음성 설정', exact: true }).tap()
    const voice = page.getByRole('dialog', { name: '음성 설정' })
    await expect(voice).toBeVisible()
    await voice.getByRole('button', { name: '음성 설정 닫기', exact: true }).tap()
    await sit.tap()
    await expect(stage.getByRole('button', { name: '전광판 바라보기', exact: true })).toBeVisible()
    await checkTouchTargets(stage)
    const tag = page.locator('.world-card > .preview-tag')
    const [frame, location] = await Promise.all([stage.boundingBox(), tag.boundingBox()])
    if (!frame || !location) throw new Error('경기장 또는 현재 좌석 표시가 없습니다.')
    expect(location.y).toBeGreaterThanOrEqual(frame.y + frame.height - 1)
    expect(location.height).toBeLessThan(32)
    await stage.getByRole('button', { name: '일어서기', exact: true }).tap()
    await expect(pad).toBeVisible()
    await page.reload()
    await expect(pad).toHaveAttribute('data-layout', 'buttons')
    await expect(pad).toHaveAttribute('data-side', 'right')
  } finally { await phone.close() }
})
