import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import type { Socket } from 'socket.io-client'
import type { ClientToServerEvents, Player, ServerToClientEvents } from '../../shared/protocol'
import { voiceGain, voiceHeight, type VoicePeer, type VoiceSignal } from '../../shared/voice'
import type { StadiumLayout } from '../../shared/stadiums'
import { VoiceLink } from './voice/VoiceLink'
import { track } from './analytics'

type LoungeSocket = Socket<ServerToClientEvents, ClientToServerEvents>
type Status = 'off' | 'requesting' | 'on'
type Controls = { toggle: () => void; stop: () => void; updateAudio: () => void }
type MuteSettings = { micMuted: boolean; incomingMuted: boolean; mutedParticipants: ReadonlySet<string> }
const defaultMutes: MuteSettings = { micMuted: false, incomingMuted: false, mutedParticipants: new Set() }

function microphoneError(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return '마이크 권한을 허용한 뒤 다시 켜 주세요.'
    if (error.name === 'NotFoundError') return '사용할 마이크가 없습니다. 연결 후 다시 켜 주세요.'
    if (error.name === 'NotReadableError') return '마이크를 열 수 없습니다. 장치 설정을 확인해 주세요.'
  }
  return '음성을 시작할 수 없습니다. 마이크와 브라우저 설정을 확인한 뒤 다시 켜 주세요.'
}

export function useProximityVoice(
  socketRef: RefObject<LoungeSocket | null>, selfId: string | null, players: Player[],
  roomId: string | null, layout: StadiumLayout,
) {
  const controls = useRef<Controls | null>(null)
  const roster = useRef(players)
  const [mutes, setMutes] = useState(defaultMutes)
  const preferences = useRef(defaultMutes)
  const [status, setStatus] = useState<Status>('off')
  const [error, setError] = useState('')
  const [connectedCount, setConnectedCount] = useState(0)

  const applyMutes = useCallback((next: MuteSettings) => {
    preferences.current = next
    controls.current?.updateAudio()
    setMutes(next)
  }, [])

  useEffect(() => {
    applyMutes(defaultMutes)
  }, [roomId, applyMutes])

  useEffect(() => {
    const socket = socketRef.current
    if (!socket || !selfId || !roomId) return
    let phase: Status = 'off'
    let attempt = 0
    let advertised = false
    let microphone: MediaStream | null = null
    let context: AudioContext | null = null
    const links = new Map<string, VoiceLink>()

    const refreshCount = () => setConnectedCount([...links.values()].filter(link => link.connected).length)

    function audioFor(playerId: string) {
      const self = roster.current.find(player => player.id === selfId)
      const peer = roster.current.find(player => player.id === playerId)
      const gain = self && peer ? voiceGain(Math.hypot(peer.x - self.x, peer.z - self.z,
        voiceHeight(peer, layout) - voiceHeight(self, layout))) : 0
      const { micMuted, incomingMuted, mutedParticipants } = preferences.current
      return {
        sendEnabled: gain > 0 && !micMuted,
        receiveGain: peer && !incomingMuted && !mutedParticipants.has(peer.participantId ?? peer.id) ? gain : 0,
      }
    }

    function stop(reason = '') {
      ++attempt
      if (phase === 'on') track('voice_off')
      phase = 'off'
      for (const link of links.values()) link.close()
      links.clear()
      if (microphone) {
        for (const track of microphone.getTracks()) { track.onended = null; track.stop() }
        microphone = null
      }
      if (context && context.state !== 'closed') void context.close().catch(() => {})
      context = null
      if (advertised && socket?.connected && socket.id === selfId) socket.emit('voiceSet', false, () => {})
      advertised = false
      setStatus('off')
      setError(reason)
      setConnectedCount(0)
    }

    async function start() {
      if (!socket?.connected || socket.id !== selfId) return
      if (!window.isSecureContext) { stop('주변 음성은 HTTPS 또는 localhost에서 사용할 수 있습니다.'); return }
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection || !window.AudioContext) {
        stop('이 브라우저에서는 주변 음성을 사용할 수 없습니다.')
        return
      }
      const current = ++attempt
      phase = 'requesting'
      setStatus(phase)
      setError('')
      try {
        // Both operations start in the click handler so Safari can unlock the
        // audio device. A dismissed room or cancelled prompt may still resolve later.
        context = new AudioContext()
        const ready = context.resume()
        const capture = navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true }, video: false,
        }).then(stream => {
          if (attempt !== current) {
            for (const track of stream.getTracks()) track.stop()
          } else {
            microphone = stream
            const track = stream.getAudioTracks()[0]
            if (!track || track.readyState !== 'live') throw new Error('No live microphone')
            track.enabled = !preferences.current.micMuted
            track.onended = () => stop('마이크 연결이 끊겼습니다. 다시 연결한 뒤 켜 주세요.')
          }
        })
        await Promise.all([ready, capture])
        if (attempt !== current) return
        if (!socket.connected || socket.id !== selfId) { stop(); return }
        advertised = true
        socket.timeout(6000).emit('voiceSet', true, (ackError, accepted) => {
          if (attempt !== current) return
          if (ackError || !accepted) { stop('음성 연결을 시작하지 못했습니다. 다시 켜 주세요.'); return }
          phase = 'on'
          setStatus(phase)
          track('voice_on')
        })
      } catch (cause) {
        if (attempt === current) stop(microphoneError(cause))
      }
    }

    function removePeer(pairId: string) {
      const link = links.get(pairId)
      if (!link) return
      links.delete(pairId)
      link.close()
      refreshCount()
    }

    function addPeer(peer: VoicePeer) {
      const track = microphone?.getAudioTracks()[0]
      if (phase !== 'on' || !context || !track || links.has(peer.pairId)) return
      const failLink = () => {
        removePeer(peer.pairId)
        setError('주변 참가자와 음성이 연결되지 않았습니다. 음성을 껐다가 다시 켜 주세요.')
      }
      try {
        const link = new VoiceLink(peer, track, context, audioFor(peer.playerId),
          signal => { if (socket?.connected && socket.id === selfId) socket.emit('voiceSignal', peer.pairId, signal) },
          refreshCount, failLink)
        links.set(peer.pairId, link)
      } catch { failLink() }
    }
    const receive = (pairId: string, signal: VoiceSignal) => links.get(pairId)?.receive(signal)
    const reset = () => stop()
    const wakeAudio = () => {
      if (phase === 'on' && context && context.state !== 'running' && document.visibilityState === 'visible') {
        void context.resume().catch(() => {})
      }
    }
    controls.current = {
      toggle: () => { if (phase === 'off') void start(); else stop() },
      stop: reset,
      updateAudio: () => {
        const track = microphone?.getAudioTracks()[0]
        if (track) track.enabled = !preferences.current.micMuted
        for (const link of links.values()) link.setAudio(audioFor(link.playerId))
      },
    }
    socket.on('voicePeer', addPeer)
    socket.on('voicePeerLeft', removePeer)
    socket.on('voiceSignal', receive)
    socket.on('disconnect', reset)
    window.addEventListener('pagehide', reset)
    document.addEventListener('visibilitychange', wakeAudio)
    document.addEventListener('pointerdown', wakeAudio)
    return () => {
      socket.off('voicePeer', addPeer)
      socket.off('voicePeerLeft', removePeer)
      socket.off('voiceSignal', receive)
      socket.off('disconnect', reset)
      window.removeEventListener('pagehide', reset)
      document.removeEventListener('visibilitychange', wakeAudio)
      document.removeEventListener('pointerdown', wakeAudio)
      controls.current = null
      stop()
    }
  }, [socketRef, selfId, roomId, layout])

  useEffect(() => {
    roster.current = players
    controls.current?.updateAudio()
  }, [players])

  const toggle = useCallback(() => controls.current?.toggle(), [])
  const stop = useCallback(() => controls.current?.stop(), [])
  const toggleMicMute = () => {
    const current = preferences.current
    applyMutes({ ...current, micMuted: !current.micMuted })
  }
  const toggleIncomingMute = () => {
    const current = preferences.current
    applyMutes({ ...current, incomingMuted: !current.incomingMuted })
  }
  const toggleParticipantMute = (participantId: string) => {
    const current = preferences.current
    const mutedParticipants = new Set(current.mutedParticipants)
    if (mutedParticipants.has(participantId)) mutedParticipants.delete(participantId)
    else mutedParticipants.add(participantId)
    applyMutes({ ...current, mutedParticipants })
  }
  return { status, error, connectedCount, toggle, stop, ...mutes, toggleMicMute, toggleIncomingMute, toggleParticipantMute }
}
