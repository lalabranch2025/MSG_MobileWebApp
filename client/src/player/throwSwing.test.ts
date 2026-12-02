import { describe, expect, it } from 'vitest'
import { THROW_RELEASE_S as RELEASE_S, THROW_SWING_S, throwSwing } from './throwSwing'

describe('bean bag toss', () => {
  it('winds back, swings forward through the release and settles back to rest', () => {
    expect(throwSwing(-0.01)).toBeNull()
    expect(throwSwing(Number.NaN)).toBeNull()
    expect(throwSwing(0)).toBeCloseTo(0)
    expect(throwSwing(0.12)!).toBeGreaterThan(0.8)
    // The bag leaves the hand while the arm is coming forward past the body.
    const before = throwSwing(RELEASE_S - 0.02)!, after = throwSwing(RELEASE_S + 0.02)!
    expect(after).toBeLessThan(before)
    expect(Math.abs(throwSwing(RELEASE_S)!)).toBeLessThan(1)
    expect(throwSwing(0.3)!).toBeCloseTo(-1.9)
    expect(Math.abs(throwSwing(THROW_SWING_S - 0.001)!)).toBeLessThan(0.01)
    expect(throwSwing(THROW_SWING_S)).toBeNull()
  })
})
