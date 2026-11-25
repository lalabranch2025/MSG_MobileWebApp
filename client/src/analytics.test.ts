import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Layer = unknown[]
const layer = () => (window as unknown as { dataLayer: Layer }).dataLayer

describe('browser analytics', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('window', { location: { search: '' } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps events in the page and clears keys left by the previous event', async () => {
    const { initAnalytics, setAnalyticsContext, track } = await import('./analytics')
    expect(initAnalytics(undefined)).toBe(false)
    setAnalyticsContext({ stadium_id: 'anfield' })
    track('emote', { emote: 'cheer' })
    track('jump')
    setAnalyticsContext({})
    track('stadium_select', { stadium_id: 'tottenham' })
    const [emote, jump, select] = layer() as Record<string, unknown>[]
    expect(emote).toEqual({ event: 'emote', stadium_id: 'anfield', emote: 'cheer' })
    expect(jump).toMatchObject({ event: 'jump', stadium_id: 'anfield' })
    expect('emote' in jump && jump.emote === undefined).toBe(true)
    expect(select).toMatchObject({ event: 'stadium_select', stadium_id: 'tottenham' })
  })

  it('loads Tag Manager only for a well-formed id, with storage consent denied first', async () => {
    const appended: { src?: string; async?: boolean }[] = []
    vi.stubGlobal('document', { createElement: () => ({}), head: { appendChild: (node: object) => appended.push(node) } })
    const { initAnalytics } = await import('./analytics')
    expect(initAnalytics('GTM-<script>')).toBe(false)
    expect(appended).toHaveLength(0)
    expect(initAnalytics('GTM-AB12CD3')).toBe(true)
    const [consent, start] = layer()
    expect(Array.from(consent as ArrayLike<unknown>)).toEqual(['consent', 'default', {
      analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
    }])
    expect(start).toMatchObject({ event: 'gtm.js' })
    expect(appended).toEqual([{ async: true, src: 'https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD3' }])
  })
})
