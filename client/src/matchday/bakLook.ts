import { BAK_SIDES, type BakSide, type BakState } from '../../../shared/bakGame'
import { fanPropsFor } from '../../../shared/matchday'

function rgb(hex: string) {
  const value = parseInt(hex.replace('#', ''), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}
const distance = (a: string, b: string) => Math.hypot(...rgb(a).map((channel, index) => channel - rgb(b)[index]))

/**
 * Each side's colour for its 박, line and score bar: the club's prop colour. When both
 * clubs share one (Liverpool and Manchester United are both red), the away side takes its
 * trim colour so the two 박 never look alike.
 */
export function bakColors(state: Pick<BakState, 'teams'>, stadiumId: string): Record<BakSide, string> {
  const [home, away] = BAK_SIDES.map(side => fanPropsFor(state.teams[side].clubId, stadiumId))
  return { home: home.prop, away: distance(home.prop, away.prop) < 90 ? away.trim : away.prop }
}

const COUPON_KEY = 'sportverse.bakCoupon'
/** Today's date in the fan's own time zone, as the coupon's one-a-day key. */
export function localDay(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
}

/**
 * The demo coupon a winner gets: one a day in this browser (no account, nothing is issued).
 * 'new' the first time today, 'already' after that. Without storage every win is 'new'.
 */
export function claimDailyCoupon(today = localDay(), storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage): 'new' | 'already' {
  try {
    if (storage?.getItem(COUPON_KEY) === today) return 'already'
    storage?.setItem(COUPON_KEY, today)
  } catch { /* Private browsing: show the coupon without remembering it. */ }
  return 'new'
}
