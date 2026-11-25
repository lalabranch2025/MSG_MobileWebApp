import { describe, expect, it } from 'vitest'
import { parseYouTubeId, resolveYouTubeId } from './youtubeSource'
import { pickFace, SEEK_COOLDOWN_MS, SEEK_LEAD, youTubeCorrection, youTubeTarget } from './youtubeSync'

const ID = 'SJOz3qjfQXU'

describe('parseYouTubeId', () => {
  it('accepts bare ids and the usual link shapes', () => {
    for (const input of [ID, ` ${ID} `, `https://www.youtube.com/watch?v=${ID}&t=42s`, `https://youtu.be/${ID}?si=x`,
      `youtube.com/embed/${ID}`, `https://m.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`]) {
      expect(parseYouTubeId(input)).toBe(ID)
    }
  })
  it('rejects other hosts and malformed ids', () => {
    for (const input of ['', 'short', `https://example.com/watch?v=${ID}`, 'https://www.youtube.com/watch?v=tooShort',
      'https://www.youtube.com/channel/UC1234567890', undefined, null]) {
      expect(parseYouTubeId(input)).toBeNull()
    }
  })
})

describe('resolveYouTubeId', () => {
  it('lets the address bar override or switch off the configured clip', () => {
    expect(resolveYouTubeId('aaaaaaaaaaa', `?youtube=${ID}`, false)).toBe(ID)
    expect(resolveYouTubeId('aaaaaaaaaaa', '?youtube=off', false)).toBeNull()
    expect(resolveYouTubeId('aaaaaaaaaaa', '', false)).toBe('aaaaaaaaaaa')
    expect(resolveYouTubeId(undefined, '', false)).toBeNull()
  })
  it('keeps automated browsers on the bundled MP4 unless they ask for YouTube', () => {
    expect(resolveYouTubeId(ID, '', true)).toBeNull()
    expect(resolveYouTubeId(undefined, `?youtube=${encodeURIComponent('https://youtu.be/' + ID)}`, true)).toBe(ID)
  })
})

describe('YouTube clock sync', () => {
  it('loops the room clock over the clip length', () => {
    expect(youTubeTarget(10_000 + 125_000, 10_000, 100)).toBeCloseTo(25)
    expect(youTubeTarget(5_000, 10_000, 100)).toBe(0)
  })
  it('seeks only on a clear drift and not again during the cooldown', () => {
    expect(youTubeCorrection(30, 29.2, 100, Infinity)).toBeNull()
    expect(youTubeCorrection(30, 20, 100, Infinity)).toBeCloseTo(30 + SEEK_LEAD)
    expect(youTubeCorrection(30, 20, 100, SEEK_COOLDOWN_MS - 1)).toBeNull()
    expect(youTubeCorrection(30, 20, 0, Infinity)).toBeNull()
  })
  it('measures drift across the loop point', () => {
    expect(youTubeCorrection(0.5, 99.8, 100, Infinity)).toBeNull()
    expect(youTubeCorrection(99.9, 3, 100, Infinity)).toBeCloseTo((99.9 + SEEK_LEAD) % 100)
  })
})

describe('pickFace', () => {
  it('picks the face turned most toward the viewer', () => {
    expect(pickFace([0.9, 0.1, -0.9, -0.1], -1)).toBe(0)
    expect(pickFace([-0.2, 0.3, 0.8, 0.1], 0)).toBe(2)
  })
  it('holds the current face near a corner so the player does not flicker', () => {
    expect(pickFace([0.70, 0.74, -0.7, -0.74], 0)).toBe(0)
    expect(pickFace([0.60, 0.74, -0.6, -0.74], 0)).toBe(1)
  })
  it('drops the player when no face points at the viewer', () => {
    expect(pickFace([0, 0, 0, 0], 2)).toBe(-1)
  })
})
