import type { AnalyticsEvent, AnalyticsParams } from '../../shared/analytics'

type DataLayerWindow = Window & { dataLayer?: unknown[] }

const containerPattern = /^GTM-[A-Z0-9]{4,12}$/
let context: AnalyticsParams = {}
let previousKeys: string[] = []
let debug = false

const dataLayer = () => {
  const target = window as DataLayerWindow
  target.dataLayer ??= []
  return target.dataLayer
}

/**
 * Prepares window.dataLayer and loads Google Tag Manager only when a container id
 * is built in (VITE_GTM_ID). Without one, events stay in this tab and nothing leaves it.
 */
export function initAnalytics(containerId: string | undefined = import.meta.env.VITE_GTM_ID) {
  const layer = dataLayer()
  debug = new URLSearchParams(window.location.search).has('analytics-debug')
  if (!containerId || !containerPattern.test(containerId)) return false
  // Consent Mode: storage stays denied until a consent banner grants it. GTM only
  // accepts this command as an Arguments object, hence the classic function.
  function gtag(..._command: unknown[]) { layer.push(arguments) }
  gtag('consent', 'default', {
    analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
  })
  layer.push({ 'gtm.start': Date.now(), event: 'gtm.js' })
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(containerId)
  document.head.appendChild(script)
  return true
}

/** Values added to every event until the next change, such as the current stadium. */
export function setAnalyticsContext(next: AnalyticsParams) { context = next }

export function track(event: AnalyticsEvent, params: AnalyticsParams = {}) {
  const payload: Record<string, unknown> = { event, ...context, ...params }
  // GTM merges pushes into one data model; clear keys the previous event set so a
  // GA4 tag never reports, say, an old emote on a later jump.
  for (const key of previousKeys) if (!(key in payload)) payload[key] = undefined
  previousKeys = Object.keys(payload).filter(key => key !== 'event' && payload[key] !== undefined)
  dataLayer().push(payload)
  if (debug) console.info('[analytics]', event, payload)
}
