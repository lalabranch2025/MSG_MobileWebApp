import { useEffect, useState } from 'react'
import type { MatchDefinition } from '../../../shared/match'
import { toastProgress } from '../../../shared/venueOrders'
import { createPlaybackReactionState, playbackCanReact } from '../world/atmosphere/playbackReaction'

/**
 * True while the match video really plays through the goal toast (three seconds after the
 * goal). Paused, seeking or stalled playback never toasts, like the stadium goal reaction.
 */
export function useGoalToast(video: HTMLVideoElement | null, match: MatchDefinition, enabled: boolean) {
  const [toasting, setToasting] = useState(false)
  useEffect(() => {
    setToasting(false)
    if (!enabled || !video || !match.demo) return
    const state = createPlaybackReactionState()
    const timer = window.setInterval(() => {
      const ready = playbackCanReact(state, { time: video.currentTime, readyState: video.readyState,
        paused: video.paused, seeking: video.seeking }, performance.now() / 1000)
      setToasting(ready && toastProgress(video.currentTime % match.duration - match.goalAt) !== null)
    }, 100)
    return () => window.clearInterval(timer)
  }, [video, match, enabled])
  return toasting
}
