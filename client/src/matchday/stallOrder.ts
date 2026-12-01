import { equipmentForStadium, type Equipment, type MatchdayPhase } from '../../../shared/matchday'
import type { PlazaStallId } from '../../../shared/plazaStalls'

/**
 * Order windows of the square's food truck and merchandise stall. Both follow one five-step
 * frame: shop, item, fulfilment, confirmation, hand-off. Checkout itself belongs to the
 * Coupang Eats and Coupang apps; here it is a demonstration, so no order, payment, address
 * or delivery is real and every price is an example.
 */
export const ORDER_STEPS: Readonly<Record<PlazaStallId, readonly string[]>> = {
  truck: ['매장', '메뉴 선택', '배달 시간', '주문 확인', '주문 완료'],
  stall: ['스토어', '상품 선택', '배송', '주문 확인', '주문 완료'],
}
export const LAST_STEP = 5
export const MAX_QUANTITY = 9

export interface CatalogItem { id: string; name: string; desc: string; price: number; badge?: string }
export interface Choice { id: string; label: string; sub: string; recommended?: boolean }

// The square serves no alcohol (project rule), so the set pairs chicken with soft drinks.
export const FOOD_MENU: readonly CatalogItem[] = [
  { id: 'fried', name: '킥오프 후라이드', desc: '경기 전 그대로의 바삭함', price: 19000 },
  { id: 'yangnyeom', name: '하프타임 양념', desc: '달콤 매콤 양념 치킨', price: 20000 },
  { id: 'half', name: '골든골 반반', desc: '후라이드 반 + 양념 반', price: 21000, badge: '인기' },
  { id: 'set', name: '응원석 세트', desc: '반반 + 감자튀김 + 콜라 1.25L', price: 25000 },
]
/** The chicken shop sells its own table menu; ids are the table bell's (shared/venueOrders.ts). */
export const SHOP_MENU: readonly CatalogItem[] = [
  { id: 'fried', name: '후라이드', desc: '콜라·사이다 포함', price: 19000 },
  { id: 'yangnyeom', name: '양념', desc: '콜라·사이다 포함', price: 20000 },
  { id: 'half', name: '반반', desc: '후라이드 반 + 양념 반', price: 21000, badge: '인기' },
  { id: 'pa', name: '파닭', desc: '파채와 겨자 소스', price: 21000 },
]
/** The pub's kitchen; ids are the bar's items (shared/pubGames.ts), so the same plate can be carried. No alcohol. */
export const PUB_MENU: readonly CatalogItem[] = [
  { id: 'fish-chips', name: '피시앤칩스', desc: '대구 튀김과 두꺼운 칩스', price: 16000, badge: '인기' },
  { id: 'pie', name: '미트 파이', desc: '그레이비를 얹은 파이와 매시', price: 13000 },
  { id: 'tea', name: '크림 티 세트', desc: '홍차와 스콘 2개', price: 9000 },
  { id: 'lemonade', name: '레모네이드 피처', desc: '1L · 얼음과 레몬', price: 7000 },
]
/** The food a place sells: the truck's matchday menu in the squares, each venue's own indoors. */
export const foodMenuFor = (stadiumId: string) => stadiumId === 'chicken-shop' ? SHOP_MENU : stadiumId === 'corner-flag' ? PUB_MENU : FOOD_MENU
export const FOOD_OPTIONS: readonly { id: string; name: string; price: number }[] = [
  { id: 'boneless', name: '순살로 변경', price: 2000 },
  { id: 'sauce', name: '허니갈릭 소스 추가', price: 500 },
  { id: 'fries', name: '감자튀김', price: 3000 },
  { id: 'cola', name: '콜라 1.25L', price: 2500 },
]

/** What the shop says first: when an order placed now would arrive, by matchday phase. */
export const FOOD_TIMING: Readonly<Record<MatchdayPhase, string>> = {
  pre: '킥오프 전이에요. 지금 주문하면 경기 시작에 맞춰 받을 수 있어요.',
  live: '경기 중이에요. 지금 주문하면 하프타임 무렵 도착해요.',
  halftime: '하프타임이에요. 지금 주문하면 후반전 중에 도착해요.',
  post: '경기가 끝났어요. 뒤풀이로 먹을 메뉴를 골라 보세요.',
}
const NOW: Choice = { id: 'now', label: '지금 바로', sub: '약 35분 뒤 도착' }
/** Delivery times offered in each phase; the first is the default. */
export function foodSlots(phase: MatchdayPhase): readonly Choice[] {
  if (phase === 'pre') return [
    { id: 'kickoff', label: '킥오프에 맞춰 도착', sub: '경기 시작 전에 받아 두기', recommended: true }, NOW,
    { id: 'halftime', label: '하프타임 도착', sub: '후반전 간식으로' }]
  if (phase === 'live') return [{ id: 'halftime', label: '하프타임 도착', sub: '쉬는 시간에 받기', recommended: true }, NOW]
  return [{ ...NOW, sub: phase === 'halftime' ? '후반전 중 도착' : '경기 뒤 도착', recommended: true }]
}

export type GoodsId = 'jersey' | 'muffler' | 'cap' | 'flag'
const GOODS: readonly (CatalogItem & { id: GoodsId })[] = [
  { id: 'jersey', name: '홈 유니폼', desc: '사이즈와 마킹을 고를 수 있어요', price: 89000, badge: 'BEST' },
  { id: 'muffler', name: '응원 머플러', desc: '팀 컬러 니트 머플러', price: 25000 },
  { id: 'cap', name: '엠블럼 볼캡', desc: '자수 엠블럼 · 프리 사이즈', price: 32000 },
  { id: 'flag', name: '응원 깃발', desc: '손깃발 · 접이식 깃대', price: 12000 },
]

/** What buying an item puts on the avatar straight away. */
export type GoodsReward = { kind: 'team' } | { kind: 'hat' } | { kind: 'equip'; equipment: Equipment } | { kind: 'hang' }
export function goodsReward(item: GoodsId, stadiumId: string): GoodsReward | undefined {
  if (item === 'jersey') return { kind: 'team' }
  if (item === 'cap') return { kind: 'hat' }
  // In the pub a bought scarf goes up on the ceiling beams with the other fans' scarves.
  if (item === 'muffler' && stadiumId === 'corner-flag') return { kind: 'hang' }
  const props = equipmentForStadium(stadiumId)
  const equipment = item === 'muffler' ? props.find(prop => prop === 'scarf') : props.find(prop => prop.startsWith('flag-'))
  return equipment && { kind: 'equip', equipment }
}
/** Each ground's stall sells only what its fans can also wear in the square. */
export function goodsFor(stadiumId: string) {
  return GOODS.filter(item => goodsReward(item.id, stadiumId))
}

export const SIZES = ['S', 'M', 'L', 'XL', '2XL'] as const
export const MARKING_PRICE = 15000
export const MARKINGS: readonly { id: string; label: string; name?: string; number?: string }[] = [
  { id: 'none', label: '없음' },
  { id: 'p7', label: '7번', name: 'PLAYER', number: '7' },
  { id: 'p10', label: '10번', name: 'PLAYER', number: '10' },
  { id: 'mine', label: '내 이름' },
]
export const SHIPPING: readonly Choice[] = [
  { id: 'rocket', label: '로켓배송', sub: '내일 도착 · 다음 홈경기 전에 받기', recommended: true },
  { id: 'normal', label: '일반배송', sub: '2~4일 소요 · 경기 뒤에 올 수 있어요' },
]

export interface OrderState {
  step: number; item: string | null; quantity: number;
  /** Truck: chosen extras. */
  options: readonly string[];
  /** Stall, shirts only. */
  size: string; marking: string; markName: string; markNumber: string;
  /** Delivery slot or shipping method. */
  fulfilment: string;
  /** Truck: order together with the friends in the room. Stall: send as a gift. */
  social: boolean;
}

export function freshOrder(stall: PlazaStallId, phase: MatchdayPhase): OrderState {
  return { step: 1, item: null, quantity: 1, options: [], size: 'L', marking: 'none', markName: '', markNumber: '',
    fulfilment: stall === 'truck' ? foodSlots(phase)[0].id : SHIPPING[0].id, social: false }
}

export const cleanMarkName = (value: string) => value.replace(/[^A-Za-z .-]/g, '').slice(0, 10).toUpperCase()
export const cleanMarkNumber = (value: string) => value.replace(/\D/g, '').slice(0, 2)

/** Lettering for the shirt back; an unfinished own-name marking shows placeholders. */
export function markingOf(state: Pick<OrderState, 'marking' | 'markName' | 'markNumber'>) {
  const marking = MARKINGS.find(item => item.id === state.marking)
  if (!marking || marking.id === 'none') return { name: '', number: '' }
  if (marking.id === 'mine') return { name: state.markName || 'MY NAME', number: state.markNumber || '00' }
  return { name: marking.name ?? '', number: marking.number ?? '' }
}

/** Price of one unit with its extras. */
export function unitPrice(stall: PlazaStallId, state: OrderState, stadiumId: string): number {
  if (stall === 'truck') {
    const menu = foodMenuFor(stadiumId).find(item => item.id === state.item)
    return menu ? menu.price + extrasPrice(state) : 0
  }
  const item = goodsFor(stadiumId).find(goods => goods.id === state.item)
  return item ? item.price + (item.id === 'jersey' && state.marking !== 'none' ? MARKING_PRICE : 0) : 0
}
export const PUB_OPTIONS: readonly { id: string; name: string; price: number }[] = [
  { id: 'mushy-peas', name: '머시 피', price: 2000 },
  { id: 'tartare', name: '타르타르 소스 추가', price: 500 },
  { id: 'chips', name: '칩스 추가', price: 3000 },
  { id: 'lemonade-glass', name: '레모네이드 한 잔', price: 2500 },
]
/** Extras offered with a place's food. */
export const foodOptionsFor = (stadiumId: string) => stadiumId === 'corner-flag' ? PUB_OPTIONS : FOOD_OPTIONS
export const optionOf = (id: string) => [...FOOD_OPTIONS, ...PUB_OPTIONS].find(option => option.id === id)
export const extrasPrice = (state: OrderState) =>
  state.options.reduce((sum, id) => sum + (optionOf(id)?.price ?? 0), 0)
export const orderTotal = (stall: PlazaStallId, state: OrderState, stadiumId: string) =>
  unitPrice(stall, state, stadiumId) * state.quantity

/** An even share for a group order, rounded up to the next 100 won. */
export const splitShare = (total: number, people: number) => Math.ceil(total / Math.max(1, people) / 100) * 100

export const won = (amount: number) => '₩' + amount.toLocaleString('ko-KR')

/** A Korean noun with its object particle: 스카프를, 유니폼을. */
export function withObject(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00
  return word + (code >= 0 && code <= 11171 && code % 28 === 0 ? '를' : '을')
}

/** Choosing an item starts its options afresh and moves to step 2. */
export function pickItem(state: OrderState, item: string): OrderState {
  return { ...state, step: 2, item, quantity: 1, options: [], size: 'L', marking: 'none', markName: '', markNumber: '' }
}
export const changeQuantity = (state: OrderState, delta: number): OrderState =>
  ({ ...state, quantity: Math.min(MAX_QUANTITY, Math.max(1, state.quantity + delta)) })
export const toggleOption = (state: OrderState, id: string): OrderState =>
  ({ ...state, options: state.options.includes(id) ? state.options.filter(option => option !== id) : [...state.options, id] })
/** Steps 2-4 go on only with an item chosen; the last step has nowhere further to go. */
export const nextStep = (state: OrderState): OrderState =>
  state.item && state.step >= 2 && state.step < LAST_STEP ? { ...state, step: state.step + 1 } : state
/** Back is offered on steps 2-4; a handed-off order cannot be walked back. */
export const previousStep = (state: OrderState): OrderState =>
  state.step > 1 && state.step < LAST_STEP ? { ...state, step: state.step - 1 } : state
