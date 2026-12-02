import { describe, expect, it } from 'vitest'
import { storeGreeting } from './clubStore'

describe('club store greeting', () => {
  it('offers a prop to a fan who came in empty-handed', () => {
    expect(storeGreeting(null)).toContain('빈손으로 오셨네요')
    expect(storeGreeting(undefined)).toContain('빈손으로 오셨네요')
  })

  it('names the prop in hand with the right object particle', () => {
    expect(storeGreeting('chicken-lightstick')).toBe('지금 치킨 응원봉을 들고 계시네요. 다른 소품으로 바꿔 드릴까요?')
    expect(storeGreeting('taegeukgi')).toContain('지금 태극기를 들고')
    expect(storeGreeting('hand-clapper')).toContain('손바닥 짝짝이를')
    expect(storeGreeting('scarf')).toContain('응원 스카프를')
    expect(storeGreeting('flag-stripes')).toContain('줄무늬 깃발을')
  })
})
