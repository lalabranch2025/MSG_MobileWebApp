import { useEffect, useRef, useState } from 'react'
import type { Lounge } from '../useLounge'
import { track } from '../analytics'
import { getClub } from '../../../shared/clubs'
import { lookOf } from '../../../shared/avatarLook'
import { getMatch } from '../../../shared/match'
import { EQUIPMENT_LABELS, type MatchdayPhase } from '../../../shared/matchday'
import { TEAM_KITS } from '../../../shared/teamKits'
import type { PlazaStallId } from '../../../shared/plazaStalls'
import type { ScarfClub } from '../../../shared/pubGames'
import { PUB_ITEM_LABELS, type PubItem } from '../../../shared/pubGames'
import { changeQuantity, cleanMarkName, cleanMarkNumber, extrasPrice, FOOD_TIMING, foodMenuFor, foodOptionsFor, foodSlots, freshOrder, optionOf,
  goodsFor, goodsReward, LAST_STEP, MARKING_PRICE, MARKINGS, markingOf, nextStep, ORDER_STEPS, orderTotal, pickItem, previousStep,
  SHIPPING, SIZES, splitShare, toggleOption, withObject, won, type CatalogItem, type Choice, type GoodsId, type OrderState } from './stallOrder'
import './stallOrder.css'

const WORDMARK = [['c', 'brown'], ['o', 'brown'], ['u', 'brown'], ['p', 'red'], ['a', 'yellow'], ['n', 'green'], ['g', 'blue']] as const

/** Back of the shirt in the home kit's colours, with the chosen lettering. */
function ShirtBack({ clubId, name, number, size = 96 }: { clubId: string; name: string; number: string; size?: number }) {
  const kit = TEAM_KITS[clubId], shirt = kit?.shirt ?? '#c8323e', sleeves = kit?.sleeves ?? shirt, mark = kit?.number ?? '#ffffff'
  return <svg viewBox="0 0 120 120" width={size} height={size} role="img" aria-label={name || number ? `등 마킹 ${name} ${number}` : '마킹 없는 유니폼'}>
    <path d="M40 10 12 26l10 26 10-4v64h56V48l10 4 10-26-28-16c-4 10-12 14-20 14s-16-4-20-14Z" fill={shirt} stroke="#0d1420" strokeWidth="3" strokeLinejoin="round"/>
    <path d="M40 10 12 26l10 26 10-4V22Zm40 0 28 16-10 26-10-4V22Z" fill={sleeves} stroke="#0d1420" strokeWidth="3" strokeLinejoin="round"/>
    <text x="60" y="45" textAnchor="middle" fontWeight="800" fontSize={name.length > 7 ? 8 : 10} letterSpacing="1" fill={mark}>{name}</text>
    <text x="60" y="90" textAnchor="middle" fontWeight="800" fontSize="38" fill={mark}>{number}</text>
  </svg>
}

function ItemList({ items, onPick, disabled }: { items: readonly CatalogItem[]; onPick: (id: string) => void; disabled: boolean }) {
  return <div className="stall-items">{items.map(item => <button type="button" key={item.id} disabled={disabled} onClick={() => onPick(item.id)}>
    <span><strong>{item.name}{item.badge && <em>{item.badge}</em>}</strong><small>{item.desc}</small></span><b>{won(item.price)}</b>
  </button>)}</div>
}

function Choices({ label, choices, value, onChoose }: { label: string; choices: readonly Choice[]; value: string; onChoose: (id: string) => void }) {
  return <div className="stall-choices" role="group" aria-label={label}>{choices.map(choice =>
    <button type="button" key={choice.id} aria-pressed={value === choice.id} onClick={() => onChoose(choice.id)}>
      <strong>{choice.label}{choice.recommended && <em>추천</em>}</strong><small>{choice.sub}</small>
    </button>)}</div>
}

function Quantity({ value, onChange }: { value: number; onChange: (delta: number) => void }) {
  return <div className="stall-quantity"><button type="button" aria-label="수량 줄이기" onClick={() => onChange(-1)}>−</button>
    <b aria-label="수량">{value}</b><button type="button" aria-label="수량 늘리기" onClick={() => onChange(1)}>+</button></div>
}

export interface StallOrderProps {
  /** Which service the window opens on: 'truck' is food through Coupang Eats, 'stall' is merchandise through Coupang. */
  stall: PlazaStallId; lounge: Lounge; near: boolean; onClose: () => void;
  /** Indoor venues offer both services in one window; the squares have a pitch for each. */
  tabs?: boolean;
  /** An item already chosen where the window was opened (the table's menu): it starts on step 2. */
  startItem?: string;
  /**
   * What a food hand-off does here: a take-away box in hand (the truck, a counter); the
   * table's shared delivery order, which sends a scooter off and tells the table (chicken
   * shop); the same plate from the pub's bar, for the fan ('bar') or for everyone at their
   * table ('round'); or nothing, away from the pub's bar and tables.
   */
  foodReward?: 'box' | 'table' | 'bar' | 'round' | 'none';
  /** Who a group order is shared with, when it is not everyone in the room (the table's party). */
  party?: { count: number; label: string };
}

/**
 * Order window for food and merchandise: five steps ending in a hand-off to the Coupang Eats
 * or Coupang app. It serves the squares' food truck and market stall and, with both services
 * as tabs, the chicken shop. The hand-off is a demonstration; the only real effect is the
 * matching free virtual item.
 */
export function StallOrderDialog({ stall, lounge, near, onClose, tabs = false, startItem, foodReward = 'box', party }: StallOrderProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const phase: MatchdayPhase = lounge.room?.phase ?? 'pre'
  const stadiumId = lounge.stadium.id, venue = lounge.stadium.kind === 'venue'
  const self = lounge.players.find(player => player.id === lounge.selfId)
  // A stadium's stall sells the home club; an indoor venue sells the team the fan supports there.
  const club = getClub(venue ? self?.team ?? getMatch(lounge.matchId).homeClubId : lounge.stadium.clubId)
  const [service, setService] = useState(stall)
  const [order, setOrder] = useState<OrderState>(() => {
    const fresh = freshOrder(stall, phase)
    return startItem ? pickItem(fresh, startItem) : fresh
  })
  const truck = service === 'truck'
  const steps = ORDER_STEPS[service], stepName = steps[order.step - 1]
  const menu = foodMenuFor(stadiumId), goods = goodsFor(stadiumId)
  const item = truck ? menu.find(entry => entry.id === order.item) : goods.find(entry => entry.id === order.item)
  const jersey = !truck && item?.id === 'jersey'
  const total = orderTotal(service, order, stadiumId)
  const shared = party ?? { count: lounge.players.filter(player => player.id !== lounge.selfId).length, label: '같은 방 친구' }
  const online = lounge.status === 'online' && Boolean(self)
  const slots = truck ? foodSlots(phase) : SHIPPING
  const fulfilment = slots.find(choice => choice.id === order.fulfilment) ?? slots[0]
  const marking = markingOf(order)
  const reward = !truck && item ? goodsReward(item.id as GoodsId, stadiumId) : undefined
  const tableOrder = truck && foodReward === 'table'
  const plate = truck && item && (foodReward === 'bar' || foodReward === 'round') ? PUB_ITEM_LABELS[item.id as PubItem] : ''
  const options = foodOptionsFor(stadiumId)
  const rewardName = truck ? (tableOrder ? '배달 오토바이 출발' : foodReward === 'none' ? '' : foodReward === 'round' ? `일행 모두에게 ${plate}`
      : plate || '치킨 상자')
    : reward?.kind === 'team' ? `${club.nameKo} 홈 유니폼` : reward?.kind === 'hat' ? '응원 캡'
    : reward?.kind === 'hang' ? `${club.nameKo} 머플러` : reward ? EQUIPMENT_LABELS[reward.equipment] : ''
  const shopName = truck ? (venue ? lounge.stadium.name : 'kick-off chicken') + ' · 쿠팡이츠 배달' : `${club.nameKo} 굿즈 · 쿠팡 로켓배송`
  const title = venue ? (truck ? '쿠팡이츠 주문' : '굿즈 구매') : truck ? '쿠팡이츠 푸드트럭' : '굿즈 가판대'

  useEffect(() => { dialog.current?.showModal(); track('stall_open', { stall, place: stadiumId }) }, [stall, stadiumId])
  useEffect(() => {
    track('stall_step', { stall: service, place: stadiumId, step: order.step, item: order.item ?? undefined })
    dialog.current?.querySelector<HTMLElement>('.stall-body')?.scrollTo(0, 0)
  }, [service, stadiumId, order.step])

  function open(next: PlazaStallId) {
    if (next === service) return
    setService(next); setOrder(freshOrder(next, phase))
  }

  /** The hand-off: nothing is ordered or paid; the fan gets the matching virtual item. */
  function handOff() {
    if (!item || !online) return
    track('stall_handoff', { stall: service, place: stadiumId, item: item.id, quantity: order.quantity, value: total })
    if (truck) {
      if (tableOrder) lounge.eatsOrder()
      else if (foodReward === 'bar') lounge.pub.barOrder(item.id as PubItem)
      else if (foodReward === 'round') lounge.pub.buyRound(item.id as PubItem)
      else if (foodReward === 'box') lounge.snackTake('chicken')
    }
    else if (reward?.kind === 'hang') lounge.pub.scarfHang(club.id as ScarfClub)
    else if (reward?.kind === 'team') lounge.setTeam(club.id)
    else if (reward?.kind === 'hat' && self) lounge.setLook({ ...lookOf(self), hat: 'cap' })
    else if (reward?.kind === 'equip') lounge.equip(reward.equipment)
    setOrder(nextStep)
  }

  return <dialog ref={dialog} className="stall-order" data-stall={service} aria-label={`${title} · ${stepName}`}
    onCancel={event => { event.preventDefault(); onClose() }}>
    <header>
      <div className="stall-top">
        {order.step > 1 && order.step < LAST_STEP ? <button type="button" aria-label="이전 단계" onClick={() => setOrder(previousStep)}>‹</button> : <i/>}
        {truck ? <p className="stall-wordmark" aria-label="coupang eats">{WORDMARK.map(([letter, tone], index) => <span key={index} data-tone={tone}>{letter}</span>)}<span data-tone="blue"> eats</span></p>
          : <p className="stall-marketmark">MATCHDAY MARKET</p>}
        <button type="button" aria-label="주문 창 닫기" onClick={onClose}>×</button>
      </div>
      <p className="stall-sub" data-testid="stall-order-step">{shopName} · {order.step}/{LAST_STEP} {stepName}</p>
      <ol className="stall-steps" aria-hidden="true">{steps.map((name, index) => <li key={name} data-on={index < order.step}/>)}</ol>
      {tabs && order.step === 1 && <div className="stall-tabs" role="tablist" aria-label="서비스">
        <button type="button" role="tab" aria-selected={truck} onClick={() => open('truck')}>음식 주문</button>
        <button type="button" role="tab" aria-selected={!truck} onClick={() => open('stall')}>굿즈 구매</button>
      </div>}
    </header>

    <div className="stall-body">
      {!near && <p className="stall-note" role="status">창구 앞으로 오면 주문할 수 있어요.</p>}

      {order.step === 1 && <>
        <p className="stall-banner">{truck ? FOOD_TIMING[phase] : '지금 주문하면 로켓배송으로 내일 도착해요. 다음 홈경기에 입고 갈 수 있어요.'}</p>
        <ul className="stall-chips">{(truck ? ['와우 회원 무료배달', '쿠팡이츠 배달', '최소주문 ₩15,000'] : ['로켓배송', '와우 무료배송', '사면 아바타도 바로 착용']).map(chip => <li key={chip}>{chip}</li>)}</ul>
        <h3>{truck ? (venue ? `${lounge.stadium.name} 메뉴` : '경기일 메뉴') : `${club.nameKo} 굿즈`}</h3>
        <ItemList items={truck ? menu : goods} disabled={!near} onPick={id => setOrder(state => pickItem(state, id))}/>
      </>}

      {order.step === 2 && item && <>
        <div className="stall-hero">
          {jersey && <ShirtBack clubId={club.id} name={marking.name} number={marking.number}/>}
          <div><strong>{item.name}</strong><small>{item.desc}</small><b>{won(item.price)}</b></div>
          <Quantity value={order.quantity} onChange={delta => setOrder(state => changeQuantity(state, delta))}/>
        </div>
        {truck && <><h3>옵션 · 사이드</h3><div className="stall-options">{options.map(option => <label key={option.id}>
          <input type="checkbox" checked={order.options.includes(option.id)} onChange={() => setOrder(state => toggleOption(state, option.id))}/>
          <span>{option.name}</span><small>+{won(option.price)}</small></label>)}</div></>}
        {jersey && <>
          <h3>사이즈</h3>
          <div className="stall-segment" role="group" aria-label="사이즈">{SIZES.map(size => <button type="button" key={size} aria-pressed={order.size === size} onClick={() => setOrder(state => ({ ...state, size }))}>{size}</button>)}</div>
          <h3>마킹 <small>+{won(MARKING_PRICE)}</small></h3>
          <div className="stall-segment" role="group" aria-label="마킹">{MARKINGS.map(option => <button type="button" key={option.id} aria-pressed={order.marking === option.id} onClick={() => setOrder(state => ({ ...state, marking: option.id }))}>{option.label}</button>)}</div>
          {order.marking === 'mine' && <div className="stall-marking">
            <input aria-label="마킹 이름" placeholder="영문 이름" value={order.markName} maxLength={10} autoComplete="off" onChange={event => setOrder(state => ({ ...state, markName: cleanMarkName(event.target.value) }))}/>
            <input aria-label="마킹 번호" placeholder="번호" value={order.markNumber} maxLength={2} inputMode="numeric" autoComplete="off" onChange={event => setOrder(state => ({ ...state, markNumber: cleanMarkNumber(event.target.value) }))}/>
            <small>영문 10자, 번호 2자리까지 넣을 수 있어요. 위 미리보기에 바로 보여요.</small>
          </div>}
        </>}
        {!truck && (reward?.kind === 'hang' ? <p className="stall-reward">실물을 사면 <b>{rewardName}</b>가 펍 천장 보에도 걸려요.</p>
          : <p className="stall-reward">실물을 사면 아바타도 <b>{withObject(rewardName)}</b> 바로 착용해요.</p>)}
      </>}

      {order.step === 3 && item && <>
        <h3>언제 받을까요?</h3>
        <Choices label={truck ? '배달 시간' : '배송 방법'} choices={slots} value={fulfilment.id} onChoose={id => setOrder(state => ({ ...state, fulfilment: id }))}/>
        <h3>어디로 보낼까요?</h3>
        <p className="stall-address"><strong>{!truck && order.social ? '응원 친구에게' : '우리 집'}</strong>
          <small>{!truck && order.social ? '받는 친구가 쿠팡에서 주소를 직접 입력해요' : `${truck ? '쿠팡이츠' : '쿠팡'}에 저장된 주소를 그대로 써요`}</small></p>
        <button type="button" className="stall-toggle" role="switch" aria-checked={order.social} disabled={truck && !shared.count}
          onClick={() => setOrder(state => ({ ...state, social: !state.social }))}>
          <span>{truck ? '응원 친구와 함께 주문' : '응원 친구에게 선물하기'}</span><i/>
        </button>
        {truck && (shared.count
          ? order.social && <p className="stall-note">{shared.label} {shared.count}명과 나눠 내요 · 1인 {won(splitShare(total, shared.count + 1))}</p>
          : <p className="stall-note">{party ? '같은 테이블에 일행이 앉으면' : '같은 방에 친구가 오면'} 함께 주문하고 나눠 낼 수 있어요.</p>)}
      </>}

      {order.step === 4 && item && <>
        <dl className="stall-rows">
          <div><dt>{item.name} × {order.quantity}{jersey && <small>{order.size} · {order.marking === 'none' ? '마킹 없음' : `${marking.name} ${marking.number}`}</small>}</dt><dd>{won(item.price * order.quantity)}</dd></div>
          {truck && order.options.length > 0 && <div><dt><small>{order.options.map(id => optionOf(id)?.name).join(', ')}</small></dt><dd>{won(extrasPrice(order) * order.quantity)}</dd></div>}
          {jersey && order.marking !== 'none' && <div><dt><small>마킹</small></dt><dd>{won(MARKING_PRICE * order.quantity)}</dd></div>}
          <div><dt>{truck ? '배달비' : '배송비'}</dt><dd className="stall-free">와우 무료 ₩0</dd></div>
          <div className="stall-total"><dt>결제 예정 금액</dt><dd>{won(total)}</dd></div>
        </dl>
        <dl className="stall-rows">
          <div><dt>도착</dt><dd>{fulfilment.label}</dd></div>
          <div><dt>받는 곳</dt><dd>{!truck && order.social ? '응원 친구 (선물)' : '우리 집'}</dd></div>
          {truck && order.social && shared.count > 0 && <div><dt>함께 주문</dt><dd>{shared.label} {shared.count}명 · 1인 {won(splitShare(total, shared.count + 1))}</dd></div>}
          {rewardName && <div><dt>{truck && foodReward !== 'box' || reward?.kind === 'hang' ? '이 공간에서는' : '아바타 아이템'}</dt>
            <dd>{reward?.kind === 'hang' ? '천장 보에 머플러 걸기' : rewardName}{truck && foodReward !== 'box' || reward?.kind === 'hang' ? '' : ' · 바로 지급'}</dd></div>}
        </dl>
      </>}

      {order.step === LAST_STEP && item && <div className="stall-done">
        <span aria-hidden="true">✓</span>
        <h3>{truck ? '쿠팡이츠로' : '쿠팡으로'} 주문을 넘겼어요</h3>
        <p>앱에서 결제를 마치면 여기에서도 {truck ? '배달' : '배송'} 현황을 볼 수 있어요. <b>{fulfilment.label}</b></p>
        <ol className="stall-track">{(truck ? ['주문 접수', '조리 중', '라이더 출발', '도착'] : ['주문 접수', '출고', '배송 중', '도착']).map((name, index) => <li key={name} data-on={index === 0}>{name}</li>)}</ol>
        <p className="stall-reward" role="status">{tableOrder ? <>가게 앞 <b>배달 오토바이</b>가 출발했어요. 같은 테이블 일행에게도 알렸어요.</>
          : truck && foodReward === 'none' ? <>바 앞에서 주문하면 같은 메뉴를 여기서도 받아 들 수 있어요.</>
          : truck && foodReward === 'round' ? <>같은 테이블 일행 모두가 <b>{withObject(plate)}</b> 받았어요.</>
          : truck && plate ? <>바에서 <b>{withObject(plate)}</b> 받아 들었어요.</>
          : truck ? <>아바타가 <b>치킨 상자</b>를 들었어요.{venue ? '' : ' 가까운 친구에게 건넬 수도 있어요.'}</>
          : reward?.kind === 'hang' ? <><b>{rewardName}</b>가 펍 천장 보에 걸렸어요. 실물이 오기 전부터 함께 응원해요.</>
          : <>아바타가 <b>{withObject(rewardName)}</b> 착용했어요. 실물이 오기 전부터 함께 응원해요.</>}</p>
      </div>}
    </div>

    <footer>
      {order.step === 1 && <p>{truck ? '메뉴를' : '상품을'} 고르면 다음 단계로 넘어가요.</p>}
      {order.step === 2 && <button type="button" className="stall-cta" onClick={() => setOrder(nextStep)}>다음 · {won(total)}</button>}
      {order.step === 3 && <button type="button" className="stall-cta" onClick={() => setOrder(nextStep)}>주문 확인하기</button>}
      {order.step === 4 && <><button type="button" className="stall-cta" disabled={!near || !online} onClick={handOff}>{truck ? '쿠팡이츠' : '쿠팡'}에서 결제하기 →</button>
        <p>결제와 주소는 {truck ? '쿠팡이츠' : '쿠팡'} 앱에서 진행돼요. 지금은 시연이라 실제 주문·결제·배송은 일어나지 않고, 가격과 상품은 예시입니다.</p></>}
      {order.step === LAST_STEP && <button type="button" className="stall-cta" onClick={onClose}>{venue ? '돌아가기' : '광장으로 돌아가기'}</button>}
      {lounge.error && <p role="status">{lounge.error}</p>}
    </footer>
  </dialog>
}
