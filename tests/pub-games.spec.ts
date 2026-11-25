import { expect, test, type Page } from '@playwright/test'
import { QUIZ_QUESTIONS } from '../shared/pubGames'
import { QUIZ_ANSWERS } from '../server/src/pubGames'
import { actorPosition, lookAt, walkToPoint } from './world-helpers'
import { enter, layout, screenshot, sitAt, spec } from './pub-helpers'

const panel = (page: Page) => page.getByRole('region', { name: '펍 활동' })
async function openPanel(page: Page) {
  if (!await panel(page).isVisible()) await page.getByRole('button', { name: '펍', exact: true }).click()
  await expect(panel(page)).toBeVisible()
}

test('펍: 바에서 받아 들고, 라운드를 사고, 퀴즈 점수와 다트 결과와 스카프를 같은 방에서 함께 본다', async ({ page, browser, baseURL }) => {
  test.setTimeout(300_000)
  const other = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const errors: string[] = []
  try {
    const friendPage = await other.newPage()
    for (const tab of [page, friendPage]) tab.on('pageerror', error => errors.push(error.message))
    const host = await enter(page, '펍방장')
    const friend = await enter(friendPage, '펍친구', page.url())

    // The bar: away from it the menu is off; at the cross aisle the host takes a lemonade.
    await openPanel(page)
    const bar = panel(page).getByRole('region', { name: '바 주문' })
    await expect(bar.getByRole('button', { name: '레모네이드' })).toBeDisabled()
    await page.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
    await walkToPoint(page, host, { x: 0, z: -5.3 })
    await bar.getByRole('button', { name: '레모네이드' }).click()
    await expect(panel(page).getByTestId('pub-carry')).toHaveText('들고 있는 것: 레모네이드')
    await expect(friendPage.locator('[data-self="false"]').filter({ hasText: '펍방장' })).toHaveAttribute('data-carry', 'lemonade')

    // A round: both sit at table 1; the friend buys colas and the host is told and served.
    const seat = await sitAt(page, host, 't1', { x: -1.2, z: -1.9 })
    await sitAt(friendPage, friend, 't1', { x: -1.2, z: -1.9 }, [{ x: -0.4, z: -3.0 }], [seat.id])
    await expect(friendPage.locator('[data-self="false"]').filter({ hasText: '펍방장' })).toHaveAttribute('data-seat-id', seat.id)
    await openPanel(friendPage)
    const round = panel(friendPage).getByRole('region', { name: '라운드 사기' })
    await round.getByLabel('라운드 메뉴').selectOption('cola')
    await round.getByRole('button', { name: '한 잔씩 사기' }).click()
    await expect(page.locator('.table-notice')).toHaveText('펍친구님이 우리 테이블에 콜라를 한 잔씩 샀어요')
    await expect(panel(page).getByTestId('pub-carry')).toHaveText('들고 있는 것: 콜라')
    await expect(panel(page).getByTestId('pub-rounds')).toHaveText('이 테이블 라운드 1번 · 최근: 펍친구 · 다음 차례: 나')
    await expect(page.locator('[data-self="true"]')).toHaveAttribute('data-carry', 'cola')

    // The halftime quiz: only the host has the start button; the table answers as one team.
    await expect(panel(friendPage).getByRole('button', { name: '하프타임 퀴즈 시작' })).toHaveCount(0)
    await panel(page).getByRole('button', { name: '하프타임 퀴즈 시작' }).click()
    await expect(friendPage.locator('.table-notice')).toHaveText('하프타임 퀴즈가 시작됐어요 · 펍 패널에서 테이블 팀으로 답해요')
    const questionText = (await panel(page).getByTestId('quiz-question').textContent())!.replace(/^1\/5 · /, '')
    const question = QUIZ_QUESTIONS.find(item => item.text === questionText)!
    expect(question, questionText).toBeDefined()
    const answer = question.options[QUIZ_ANSWERS[question.id]]
    await panel(page).getByRole('button', { name: new RegExp(`^[A-D]\\. ${answer}$`) }).click()
    const friendOption = panel(friendPage).getByRole('button', { name: new RegExp(`^[A-D]\\. ${answer}$`) })
    await expect(friendOption).toHaveAttribute('aria-pressed', 'true')
    // Both screens show the same board once the question closes (15 s).
    for (const view of [page, friendPage]) {
      await expect(panel(view).getByRole('list', { name: '퀴즈 점수' }).getByRole('listitem')).toHaveText(['1번 테이블1점'], { timeout: 25_000 })
    }
    await expect(friendOption).toHaveAttribute('data-correct', 'true')
    await lookAt(page, { x: spec.room.maxX, y: 1.7, z: -4.4 })
    await screenshot(page, 'pub-quiz-board.png')

    // Darts: both stand, go to the oche and play one game; the result is the same on both screens.
    for (const [view, actor] of [[page, host], [friendPage, friend]] as const) {
      await view.getByRole('button', { name: '일어서기', exact: true }).click()
      await expect(view.getByRole('button', { name: '일어서기', exact: true })).toHaveCount(0)
      if (await view.locator('canvas').getAttribute('data-camera-mode') !== 'first-person') {
        await view.getByRole('button', { name: '1인칭으로 전환', exact: true }).click()
      }
      for (const point of [{ x: 0.4, z: -4.6 }, { x: 5.2, z: -5.3 }, { x: 5.9, z: view === page ? -9.0 : -9.5 }]) await walkToPoint(view, actor, point)
      await openPanel(view)
      await panel(view).getByRole('region', { name: '다트' }).getByRole('button', { name: '참가하기' }).click()
    }
    const pages = [page, friendPage]
    for (let index = 0; index < 6; index++) {
      const thrower = pages[index % 2]
      const button = panel(thrower).getByRole('region', { name: '다트' }).getByRole('button', { name: '던지기' })
      await expect(button).toBeEnabled({ timeout: 10_000 })
      await thrower.waitForTimeout(100 + index * 90)
      await button.click()
      await expect.poll(async () => (await panel(page).getByRole('list', { name: '다트 점수' }).locator('small').allTextContents())
        .join(' · ').split(' · ').filter(Boolean).length).toBe(index + 1)
    }
    // Same totals on both screens; the result names the winner relative to each viewer.
    const totals = (view: Page) => panel(view).getByRole('list', { name: '다트 점수' }).locator('b').allTextContents()
    expect(await totals(friendPage)).toEqual(await totals(page))
    const status = (await panel(page).getByTestId('darts-status').textContent())!
    expect(status).toMatch(/^(나|펍친구) 승리!$|^무승부!$/)
    await expect(panel(friendPage).getByTestId('darts-status')).toHaveText(status === '무승부!' ? status : status.startsWith('나 ') ? '펍방장 승리!' : '나 승리!')
    for (const view of pages) await expect(view.locator('.table-notice')).toHaveText(/^다트: /)
    await lookAt(page, { x: spec.room.maxX, y: 1.7, z: -8.6 })
    await screenshot(page, 'pub-darts-board.png')
    const position = await actorPosition(host)
    expect(position.x).toBeLessThan(6.6)

    // Scarves: the host hangs an Arsenal scarf; both see it counted.
    await panel(page).getByRole('region', { name: '스카프 걸기' }).getByRole('button', { name: '아스널' }).click()
    for (const view of pages) await expect(panel(view).getByTestId('pub-scarves')).toContainText('천장 보에 걸린 팬 스카프 1개')
    await expect(panel(page).getByTestId('pub-scarves')).toHaveText('천장 보에 걸린 팬 스카프 1개 · 내 스카프: 아스널')
    await page.getByRole('button', { name: '펍 패널 닫기' }).click()
    await lookAt(page, { x: 5.9, y: spec.ceilingY, z: -8.4 })
    await screenshot(page, 'pub-scarf.png')
    expect(errors).toEqual([])
    expect(layout.seats.length).toBe(40)
  } finally { await other.close() }
})
