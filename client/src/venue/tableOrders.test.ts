import { describe, expect, it } from 'vitest'
import type { Player } from '../../../shared/protocol'
import type { TableOrder } from '../../../shared/venueOrders'
import { tableNotice } from './tableOrders'

const player = (participantId: string, nickname: string) => ({ id: participantId, participantId, nickname }) as Player
const players = [player('me', '나'), player('friend', '치킨집팬')]
const order = (patch: Partial<TableOrder> = {}): TableOrder => ({ tableId: 't5', menu: 'yangnyeom', orderedBy: 'friend', orderedAt: 1, eats: [], ...patch })

describe('table order notices', () => {
  it('stays quiet for the first list and for other tables', () => {
    expect(tableNotice(null, [order()], 't5', players, 'me')).toBeUndefined()
    expect(tableNotice([], [order({ tableId: 't1' })], 't5', players, 'me')).toBeUndefined()
    expect(tableNotice([], [order()], undefined, players, 'me')).toBeUndefined()
  })

  it('names who ordered, or speaks to the orderer', () => {
    expect(tableNotice([], [order()], 't5', players, 'me')).toBe('치킨집팬님이 양념을 시켰어요')
    expect(tableNotice([order()], [order({ menu: 'fried', orderedBy: 'me', orderedAt: 2 })], 't5', players, 'me'))
      .toBe('후라이드를 시켰어요. 테이블에 나왔어요')
    expect(tableNotice([order()], [order()], 't5', players, 'me')).toBeUndefined()
  })

  it('announces each mock delivery order once', () => {
    const first = order({ eats: [{ participantId: 'friend', at: 5 }] })
    expect(tableNotice([order()], [first], 't5', players, 'me')).toBe('치킨집팬님이 쿠팡이츠로 같은 메뉴를 시켰어요 (모의)')
    const both = order({ eats: [{ participantId: 'friend', at: 5 }, { participantId: 'me', at: 6 }] })
    expect(tableNotice([first], [both], 't5', players, 'me')).toBe('쿠팡이츠로 같은 메뉴를 시켰어요 (모의) · 배달 오토바이가 출발했어요')
    expect(tableNotice([both], [both], 't5', players, 'me')).toBeUndefined()
  })
})
