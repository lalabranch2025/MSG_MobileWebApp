import type { VoicePeer, VoiceSignal } from '../../../shared/voice'

type LinkAudio = { sendEnabled: boolean; receiveGain: number }

// One server-issued pair represents one encounter. A fresh approach or rejoin
// gets its own pair ID, so delayed signaling cannot affect the next call.
export class VoiceLink {
  readonly playerId: string
  private pc: RTCPeerConnection
  private outgoing: MediaStreamTrack | null = null
  private output: GainNode | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private playback: HTMLAudioElement | null = null
  private closed = false
  private pendingIce: RTCIceCandidateInit[] = []
  private signaling = Promise.resolve()
  private timeout?: number

  constructor(
    private peer: VoicePeer,
    microphone: MediaStreamTrack,
    private context: AudioContext,
    initialAudio: LinkAudio,
    private send: (signal: VoiceSignal) => void,
    private changed: () => void,
    private failed: () => void,
  ) {
    this.playerId = peer.playerId
    this.pc = new RTCPeerConnection({ iceServers: peer.iceServers })
    try {
      this.outgoing = microphone.clone()
      this.output = context.createGain()
      const output = this.output
      output.gain.value = initialAudio.receiveGain
      this.setAudio(initialAudio)
      output.connect(context.destination)
      this.timeout = window.setTimeout(failed, 40_000)
      this.pc.addTrack(this.outgoing, new MediaStream([this.outgoing]))
      this.pc.ontrack = ({ track }) => {
        if (this.closed || track.kind !== 'audio') return
        if (this.source) return
        try {
          const stream = new MediaStream([track])
          // Keep a muted media sink attached for browsers that start decoding
          // remote audio only when a media element consumes the stream.
          this.playback = new Audio()
          this.playback.muted = true
          this.playback.autoplay = true
          this.playback.srcObject = stream
          this.source = context.createMediaStreamSource(stream)
          this.source.connect(output)
        } catch { this.failed() }
      }
      this.pc.onicecandidate = ({ candidate }) => {
        if (!candidate || this.closed) return
        this.send({ type: 'candidate', candidate: {
          candidate: candidate.candidate, sdpMid: candidate.sdpMid,
          sdpMLineIndex: candidate.sdpMLineIndex, usernameFragment: candidate.usernameFragment,
        } })
      }
      this.pc.onconnectionstatechange = () => {
        if (this.closed) return
        if (this.connected) window.clearTimeout(this.timeout)
        if (this.pc.connectionState === 'failed') this.failed()
        else this.changed()
      }
      if (peer.initiator) this.enqueue(() => this.describe('offer'))
    } catch (error) {
      this.close()
      throw error
    }
  }

  get connected() { return this.pc.connectionState === 'connected' }

  setAudio({ sendEnabled, receiveGain }: LinkAudio) {
    if (!this.outgoing || !this.output) return
    this.outgoing.enabled = sendEnabled
    // Silence immediately at the boundary. Smooth the audible volume changes
    // between successive server positions to avoid clicks during movement.
    const now = this.context.currentTime
    this.output.gain.cancelScheduledValues(now)
    if (receiveGain === 0) this.output.gain.setValueAtTime(0, now)
    else this.output.gain.setTargetAtTime(receiveGain, now, 0.025)
  }

  private enqueue(action: () => Promise<void>) {
    this.signaling = this.signaling.then(() => {
      if (!this.closed) return action()
    }).catch(() => {
      if (!this.closed) this.failed()
    })
  }

  private async describe(type: 'offer' | 'answer') {
    const description = type === 'offer' ? await this.pc.createOffer() : await this.pc.createAnswer()
    if (this.closed) return
    await this.pc.setLocalDescription(description)
    if (!this.closed && description.sdp) this.send({ type, sdp: description.sdp })
  }

  receive(signal: VoiceSignal) {
    this.enqueue(async () => {
      if (signal.type === 'candidate') {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(signal.candidate)
        else if (this.pendingIce.length < 64) this.pendingIce.push(signal.candidate)
        return
      }
      if ((signal.type === 'offer') === this.peer.initiator) return
      await this.pc.setRemoteDescription({ type: signal.type, sdp: signal.sdp })
      if (this.closed) return
      for (const candidate of this.pendingIce.splice(0)) {
        if (this.closed) return
        await this.pc.addIceCandidate(candidate)
      }
      if (!this.closed && signal.type === 'offer') await this.describe('answer')
    })
  }

  close() {
    if (this.closed) return
    this.closed = true
    window.clearTimeout(this.timeout)
    this.pc.onicecandidate = null
    this.pc.onconnectionstatechange = null
    this.pc.ontrack = null
    this.outgoing?.stop()
    this.pc.close()
    this.source?.disconnect()
    this.output?.disconnect()
    if (this.playback) {
      this.playback.pause()
      this.playback.srcObject = null
      this.playback = null
    }
    this.pendingIce.length = 0
  }
}
