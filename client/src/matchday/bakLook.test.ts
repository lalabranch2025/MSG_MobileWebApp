import { describe, expect, it } from 'vitest'
import { emptyBakState } from '../../../shared/bakGame'
import { MATCHES } from '../../../shared/match'
import { bakColors, claimDailyCoupon, localDay } from './bakLook'

function memoryStorage() {
  const items = new Map<string, string>()
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value) } }
}

describe('박터트리기 look', () => {
  it('never paints the two 박 of a stadium match alike', () => {
    for (const match of MATCHES.filter(item => item.stadiumId !== 'north-end')) {
      const colours = bakColors(emptyBakState(match.homeClubId, match.awayClubId), match.stadiumId)
      expect(colours.home, match.id).not.toBe(colours.away)
    }
    // Manchester United against Liverpool: both red, so the away side takes its trim colour.
    const united = bakColors(emptyBakState('manchester-united', 'liverpool'), 'old-trafford')
    expect(united.away).not.toBe(united.home)
  })

  it('gives one demo coupon a day in this browser', () => {
    const storage = memoryStorage()
    expect(claimDailyCoupon('2026-12-02', storage)).toBe('new')
    expect(claimDailyCoupon('2026-12-02', storage)).toBe('already')
    expect(claimDailyCoupon('2026-12-03', storage)).toBe('new')
    const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
    expect(claimDailyCoupon('2026-12-03', broken)).toBe('new')
    expect(localDay(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
