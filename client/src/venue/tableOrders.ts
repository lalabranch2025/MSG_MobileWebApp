import type { Player } from '../../../shared/protocol'
import { CHICKEN_MENU_OBJECT, type TableOrder } from '../../../shared/venueOrders'

/**
 * The notice for the table's party when its order changes. `previous` is null before the
 * room's first order list arrives; nothing is announced for orders that were already there.
 */
export function tableNotice(previous: readonly TableOrder[] | null, next: readonly TableOrder[] | null, tableId: string | undefined,
  players: readonly Player[], selfParticipantId: string | undefined): string | undefined {
  if (!previous || !next || !tableId) return undefined
  const before = previous.find(order => order.tableId === tableId), after = next.find(order => order.tableId === tableId)
  if (!after) return undefined
  const name = (participantId: string) => participantId === selfParticipantId ? undefined
    : players.find(player => player.participantId === participantId)?.nickname ?? '일행'
  if (!before || before.orderedAt !== after.orderedAt) {
    const who = name(after.orderedBy)
    return who ? `${who}님이 ${CHICKEN_MENU_OBJECT[after.menu]} 시켰어요` : `${CHICKEN_MENU_OBJECT[after.menu]} 시켰어요. 테이블에 나왔어요`
  }
  const added = after.eats.filter(entry => !before.eats.some(old => old.participantId === entry.participantId)).at(-1)
  if (!added) return undefined
  const who = name(added.participantId)
  return who ? `${who}님이 쿠팡이츠로 같은 메뉴를 시켰어요 (모의)` : '쿠팡이츠로 같은 메뉴를 시켰어요 (모의) · 배달 오토바이가 출발했어요'
}
