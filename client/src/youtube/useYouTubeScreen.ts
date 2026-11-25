import { useCallback, useEffect, useRef, useState } from 'react'
import type { WatchRoom } from '../../../shared/protocol'
import { loadYouTubeApi, PlayerState, type YouTubePlayer } from './iframeApi'
import type { ScreenLayerHandle } from './screenTransform'
import { youTubeCorrection, youTubeTarget } from './youtubeSync'

/** off: no clip or no room · loading: player booting · live: playing on the screen · failed: fall back to the MP4. */
export type YouTubeStatus = 'off' | 'loading' | 'live' | 'failed'

export function useYouTubeScreen(videoId: string | null, room: WatchRoom | null, serverNow: () => number, online: boolean) {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [status, setStatus] = useState<YouTubeStatus>('off')
  const [muted, setMuted] = useState(true)
  const layer = useRef<ScreenLayerHandle | null>(null)
  const player = useRef<YouTubePlayer | null>(null)
  const mutedPref = useRef(true)
  const clock = useRef(serverNow)
  clock.current = serverNow
  const onlineRef = useRef(online)
  onlineRef.current = online
  const roomId = room?.id
  const start = room?.startedAt

  useEffect(() => {
    player.current = null
    if (!videoId || !host || !roomId || start === undefined) { setStatus('off'); return }
    setStatus('loading')
    let active = true, timer = 0, lastSeek = -Infinity
    let instance: YouTubePlayer | null = null
    // The API replaces this element with its iframe, so the host node React owns stays intact.
    const mount = document.createElement('div')
    host.replaceChildren(mount)

    // Every client derives the clip position from the room's start time, like the MP4 path.
    function sync() {
      const yt = player.current
      if (!active || !yt || document.hidden || !onlineRef.current) return
      const duration = yt.getDuration()
      if (!(duration > 0)) return
      const seek = youTubeCorrection(youTubeTarget(clock.current(), start!, duration), yt.getCurrentTime(), duration,
        performance.now() - lastSeek)
      if (seek !== null) { lastSeek = performance.now(); yt.seekTo(seek, true) }
      const state = yt.getPlayerState()
      if (state !== PlayerState.PLAYING && state !== PlayerState.BUFFERING) yt.playVideo()
    }
    loadYouTubeApi().then(YT => {
      if (!active) return
      instance = new YT.Player(mount, {
        videoId, width: '100%', height: '100%',
        playerVars: {
          autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3,
          loop: 1, playlist: videoId, origin: location.origin,
        },
        events: {
          onReady: () => {
            if (!active || !instance) return
            player.current = instance
            if (mutedPref.current) instance.mute(); else instance.unMute()
            setMuted(mutedPref.current)
            sync()
            timer = window.setInterval(sync, 500)
            setStatus('live')
          },
          // 101/150: the uploader blocks embedding; 100: removed; 2/5: bad id or player error.
          // Stop driving the broken player; the jumbotron goes back to the MP4 texture.
          onError: () => {
            if (!active) return
            window.clearInterval(timer)
            player.current = null
            setStatus('failed')
          },
        },
      })
    }).catch(() => { if (active) setStatus('failed') })
    const resync = () => { lastSeek = -Infinity; sync() }
    document.addEventListener('visibilitychange', resync)
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', resync)
      instance?.destroy()
      player.current = null
      host.replaceChildren()
    }
  }, [videoId, host, roomId, start])

  // Called from the sound button, so unmuting happens inside the user's gesture.
  const toggleMute = useCallback(() => {
    mutedPref.current = !mutedPref.current
    const yt = player.current
    if (yt) {
      if (mutedPref.current) yt.mute()
      else { yt.unMute(); yt.playVideo() }
    }
    setMuted(mutedPref.current)
  }, [])

  return { videoId, status, muted, toggleMute, setHost, layer }
}

export type YouTubeScreen = ReturnType<typeof useYouTubeScreen>
