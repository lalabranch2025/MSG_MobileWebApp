import { useEffect, useRef } from 'react'
import type { MatchDefinition } from '../../../shared/match'

/** An original, filtered crowd texture. It never opens a microphone or uses a chant recording. */
export function useCrowdAudio(video: HTMLVideoElement | null, match: MatchDefinition, active: boolean, volume: number, quiet: boolean, voiceActive: boolean) {
  const state = useRef<{ context: AudioContext; gain: GainNode; source: AudioBufferSourceNode } | null>(null)
  const settings = useRef({ volume, quiet, voiceActive })
  settings.current = { volume, quiet, voiceActive }
  useEffect(() => {
    if (!active || volume <= 0) return
    let audio: AudioContext
    try { audio = new AudioContext() } catch { return }
    const buffer = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate)
    const data = buffer.getChannelData(0)
    let smoothed = 0
    for (let i = 0; i < data.length; i++) {
      smoothed = smoothed * 0.94 + (Math.random() * 2 - 1) * 0.06
      data[i] = smoothed * (0.65 + 0.2 * Math.sin(i / audio.sampleRate * 3.2))
    }
    const source = audio.createBufferSource(); source.buffer = buffer; source.loop = true
    const low = audio.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 950
    const high = audio.createBiquadFilter(); high.type = 'highpass'; high.frequency.value = 180
    const gain = audio.createGain(); gain.gain.value = 0
    source.connect(low).connect(high).connect(gain).connect(audio.destination); source.start()
    state.current = { context: audio, source, gain }
    const resume = () => { if (audio.state === 'suspended') void audio.resume().catch(() => {}) }
    resume(); document.addEventListener('pointerdown', resume); document.addEventListener('keydown', resume)
    return () => { state.current = null; source.stop(); void audio.close(); document.removeEventListener('pointerdown', resume); document.removeEventListener('keydown', resume) }
  }, [active, volume > 0])
  useEffect(() => {
    let previous = video?.currentTime ?? 0
    let cheeringUntil = 0
    const update = () => {
      const node = state.current
      if (!node) return
      const prefs = settings.current
      const time = video?.currentTime ?? 0
      const playing = video && !video.paused && !video.seeking && video.readyState >= 3 && !document.hidden
      if (playing && time >= previous && time - previous < 0.8 && previous < match.goalAt && time >= match.goalAt) cheeringUntil = performance.now() + 1800
      if (!playing) cheeringUntil = 0
      previous = time
      const lift = performance.now() < cheeringUntil ? 2.5 : 1
      const target = document.hidden ? 0 : prefs.volume * (prefs.quiet ? 0.12 : 0.65) * (prefs.voiceActive ? 0.3 : 1) * lift
      node.gain.gain.setTargetAtTime(target, node.context.currentTime, 0.25)
    }
    const interval = window.setInterval(update, 150)
    return () => window.clearInterval(interval)
  }, [video, match.goalAt, active])
}
