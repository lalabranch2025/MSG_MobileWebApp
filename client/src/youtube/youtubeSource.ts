const VIDEO_ID = /^[\w-]{11}$/

/** Accepts a bare 11-character video id or any common YouTube link shape. */
export function parseYouTubeId(input: string | null | undefined): string | null {
  const value = input?.trim()
  if (!value) return null
  if (VIDEO_ID.test(value)) return value
  let url: URL
  try { url = new URL(value.includes('://') ? value : 'https://' + value) } catch { return null }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.split('/')[1] ?? null
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const [, kind, segment] = url.pathname.split('/')
    id = kind === 'watch' ? url.searchParams.get('v') : ['embed', 'shorts', 'live', 'v'].includes(kind) ? segment ?? null : null
  }
  return id && VIDEO_ID.test(id) ? id : null
}

/**
 * Picks the jumbotron video. `?youtube=` wins so a demo can swap clips without a rebuild
 * (`?youtube=off` keeps the bundled MP4). Automated browsers stay on the local MP4 unless
 * a test asks for YouTube, so the e2e suite never depends on a third-party player.
 */
export function resolveYouTubeId(configured: string | undefined, search: string, automated: boolean): string | null {
  const requested = new URLSearchParams(search).get('youtube')
  if (requested !== null) return requested === 'off' ? null : parseYouTubeId(requested)
  return automated ? null : parseYouTubeId(configured)
}

export function youTubeThumbnails(id: string) {
  return [`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${id}/mqdefault.jpg`]
}
