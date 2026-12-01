import type { Lounge } from '../useLounge'
import type { VenueTable } from '../../../shared/venues'
import type { PlazaStallId } from '../../../shared/plazaStalls'
import { CHICKEN_MENU_LABELS, CHICKEN_MENUS } from '../../../shared/venueOrders'
import './venue.css'

/**
 * The table bell for fans sitting at a venue table: in-shop virtual chicken for the whole
 * table, and two ways on to the order window (see StallOrderDialog): the table's menu
 * delivered to each friend's own home through Coupang Eats, and the merchandise tab.
 * Both are demonstrations; nothing real is ordered.
 */
export function TablePanel({ lounge, table, onClose, onShop }: {
  lounge: Lounge; table: VenueTable; onClose: () => void;
  /** Opens the order window on a service, with the table's menu already chosen for food. */
  onShop: (service: PlazaStallId, startItem?: string) => void;
}) {
  const self = lounge.players.find(player => player.id === lounge.selfId)
  const order = lounge.tableOrders?.find(item => item.tableId === table.id)
  const party = lounge.players.filter(player => player.seatId && lounge.stadium.layout.seatById.get(player.seatId)?.tableId === table.id)
  const online = lounge.status === 'online'
  const orderer = order && (order.orderedBy === self?.participantId ? '내가'
    : (lounge.players.find(player => player.participantId === order.orderedBy)?.nickname ?? '일행') + '님이')
  const mine = Boolean(order?.eats.some(entry => entry.participantId === self?.participantId))
  return <section className="table-panel" aria-label={table.label + ' 주문'}>
    <header><h2>{table.label}</h2><button type="button" aria-label="주문 창 닫기" onClick={onClose}>×</button></header>
    <p className="table-panel-status" data-testid="table-order-status">
      {order ? `우리 테이블: ${CHICKEN_MENU_LABELS[order.menu]} · ${orderer} 주문` : '아직 주문 전이에요.'}
    </p>
    <div className="table-panel-menu" role="group" aria-label="치킨 메뉴">
      {CHICKEN_MENUS.map(menu => <button key={menu} type="button" aria-pressed={order?.menu === menu} disabled={!online}
        onClick={() => lounge.tableOrder(menu)}>{CHICKEN_MENU_LABELS[menu]}<small>콜라·사이다 포함</small></button>)}
    </div>
    <p className="table-panel-note">벨을 누르면 우리 테이블에 바로 나와요. 같은 테이블 일행 모두의 것이고, 가상 메뉴라 결제가 없어요.</p>
    {lounge.error && <p className="table-panel-note" role="status">{lounge.error}</p>}
    {order && <div className="table-panel-eats">
      <h3>쿠팡이츠로 집에도 시키기 <span>시연</span></h3>
      <p>같은 메뉴를 각자의 집으로 시켜 함께 먹으며 보는 흐름이에요. 실제 주문·결제·배달은 일어나지 않아요.</p>
      <ul aria-label="일행 주문 현황">{party.map(player => {
        const ordered = order.eats.some(entry => entry.participantId === player.participantId)
        return <li key={player.participantId} data-ordered={ordered}>
          <span>{player.nickname}{player.id === lounge.selfId ? ' (나)' : ''}</span><b>{ordered ? '주문함' : '아직'}</b>
        </li>
      })}</ul>
      <button type="button" className="table-panel-eats-button" disabled={!online || mine} onClick={() => onShop('truck', order.menu)}>
        {mine ? '같은 메뉴를 시켰어요' : `집에도 ${CHICKEN_MENU_LABELS[order.menu]} 시키기`}
      </button>
    </div>}
    <div className="table-panel-shop">
      <button type="button" disabled={!online} onClick={() => onShop('stall')}>굿즈 보기<small>유니폼·응원 캡 · 쿠팡 로켓배송</small></button>
    </div>
  </section>
}
