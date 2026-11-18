import { useCallback, useEffect, useRef, useState } from 'react'
import { MATCH, getMatch } from '../../shared/match'
import type { WatchRoom } from '../../shared/protocol'

// Shortest signed difference also works when one clock is just past kickoff.
export function matchDrift(target: number, current: number, duration = MATCH.duration) {
  const half = duration / 2
  return ((target - current + duration + half) % duration) - half
}

export function useMatchPlayback(
  video: HTMLVideoElement | null, room: WatchRoom | null, serverNow: () => number, online: boolean,
) {
  const [seconds, setSeconds] = useState(0)
  const [muted, setMuted] = useState(true)
  const [blocked, setBlocked] = useState(false)
  const [failed, setFailed] = useState(false)
  const restart = useRef<() => void>(() => {})
  const clock = useRef(serverNow)
  clock.current = serverNow
  const mutedPref = useRef(true)
  const onlineRef = useRef(online)
  onlineRef.current = online
  const roomId = room?.id
  const start = room?.startedAt
  const match = getMatch(room?.matchId)

  useEffect(() => {
    setSeconds(0)
    setFailed(false)
    setBlocked(false)
    if (!video || !roomId || start === undefined) return
    let active = true
    let pendingPlay = false
    let needsGesture = false
    let lastSeek = -Infinity
    let aligned = false
    video.playsInline = true
    video.muted = mutedPref.current
    video.loop = true
    video.preload = 'auto'
    video.src = match.src

    function play() {
      if (pendingPlay || needsGesture || !active || !video || !video.paused) return
      pendingPlay = true
      void video.play().then(() => {
        if (active) setBlocked(false)
      }).catch((error: DOMException) => {
        if (!active || error.name === 'AbortError') return
        if (error.name === 'NotAllowedError') {
          needsGesture = true
          setBlocked(true)
        } else {
          setFailed(true)
        }
      }).finally(() => { pendingPlay = false })
    }
    function sync(force: boolean) {
      if (!video || !active || start === undefined || document.hidden || !onlineRef.current) return
      const target = (Math.max(0, clock.current() - start) / 1000) % match.duration
      if (video.readyState < HTMLMediaElement.HAVE_METADATA || video.error) return
      const diff = matchDrift(target, video.currentTime, match.duration)
      const correcting = Math.abs(diff) > 0.85 || (force && Math.abs(diff) > 0.12)
      if (!video.seeking && correcting && (!aligned ||
          (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA && performance.now() - lastSeek >= 3000))) {
        lastSeek = performance.now()
        aligned = true
        video.currentTime = target
        video.playbackRate = 1
      } else if (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        aligned = true
        const rate = Math.abs(diff) > 0.12 ? 1 + Math.sign(diff) * 0.04 : 1
        if (video.playbackRate !== rate) video.playbackRate = rate
      }
      if (!video.seeking) setSeconds(Math.floor(video.currentTime) % match.duration)
      play()
    }
    const recover = () => sync(true)
    // canplay also fires after a seek. Repeated forced corrections there can starve playback.
    const canPlay = () => sync(false)
    const onError = () => { if (active) setFailed(true) }
    const retry = () => {
      needsGesture = false
      setFailed(false)
      if (video.error) video.load()
      recover()
      play() // call inside the trusted gesture, even if metadata is still loading
    }
    restart.current = retry
    video.addEventListener('loadedmetadata', recover)
    video.addEventListener('canplay', canPlay)
    video.addEventListener('error', onError)
    document.addEventListener('visibilitychange', recover)
    const timer = window.setInterval(() => sync(false), 250)
    video.load()
    return () => {
      active = false
      restart.current = () => {}
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', recover)
      video.removeEventListener('loadedmetadata', recover)
      video.removeEventListener('canplay', canPlay)
      video.removeEventListener('error', onError)
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }, [video, roomId, start, match])

  const resume = useCallback(() => restart.current(), [])
  const toggleMute = () => {
    if (!video) return
    mutedPref.current = !video.muted
    video.muted = mutedPref.current
    setMuted(video.muted)
    if (video.paused) restart.current()
  }
  return { seconds, muted, blocked, failed, resume, toggleMute }
}
