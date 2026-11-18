import { createHmac, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import type { ClientToServerEvents, Player, ServerToClientEvents } from '../../shared/protocol.js';
import { VOICE_MAX_DISTANCE, type VoiceIceServer, type VoiceSignal } from '../../shared/voice.js';

type VoiceServer = Server<ClientToServerEvents, ServerToClientEvents>;
type IceServers = (playerId: string) => VoiceIceServer[];

export function createIceServers(env: NodeJS.ProcessEnv = process.env): IceServers {
  const urls = (value: string | undefined) => (value ?? '').split(',').map(url => url.trim()).filter(Boolean);
  const stun = urls(env.VOICE_STUN_URLS);
  const turn = urls(env.VOICE_TURN_URLS);
  const secret = env.VOICE_TURN_SECRET;
  if (stun.some(url => !/^stuns?:[^\s/]+$/i.test(url)) ||
      turn.some(url => !/^turns?:[^\s/]+$/i.test(url))) {
    throw new Error('Voice ICE URLs must use the appropriate STUN or TURN scheme.');
  }
  if (turn.length && !secret) throw new Error('VOICE_TURN_URLS requires VOICE_TURN_SECRET.');

  return playerId => {
    const servers: VoiceIceServer[] = [];
    if (stun.length) servers.push({ urls: stun });
    if (turn.length && secret) {
      // coturn REST credentials are scoped by socket and expire one hour after issuance.
      const username = `${Math.floor(Date.now() / 1000) + 3600}:${playerId}`;
      const credential = createHmac('sha1', secret).update(username).digest('base64');
      servers.push({ urls: turn, username, credential });
    }
    return servers;
  };
}

interface Pair {
  id: string;
  initiator: string;
  responder: string;
}

// Copy only the wire fields needed by WebRTC; this channel negotiates one audio track.
function readSignal(raw: VoiceSignal | null): VoiceSignal | null {
  if (raw?.type === 'offer' || raw?.type === 'answer') {
    const sdp = raw.sdp;
    if (typeof sdp !== 'string' || sdp.length > 7_500 || !sdp.startsWith('v=0')) return null;
    const media = sdp.split(/\r?\n/).filter(line => line.startsWith('m='));
    return media.length === 1 && media[0].startsWith('m=audio ') ? { type: raw.type, sdp } : null;
  }
  if (raw?.type !== 'candidate' || !raw.candidate) return null;
  const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = raw.candidate;
  if (typeof candidate !== 'string' || candidate.length > 1_024 ||
      (candidate !== '' && !candidate.startsWith('candidate:')) ||
      (sdpMid != null && (typeof sdpMid !== 'string' || sdpMid.length > 64)) ||
      (usernameFragment != null && (typeof usernameFragment !== 'string' || usernameFragment.length > 256)) ||
      (sdpMLineIndex != null && (!Number.isInteger(sdpMLineIndex) || sdpMLineIndex < 0 || sdpMLineIndex > 255))) return null;
  return { type: 'candidate', candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } };
}

export class RoomVoice {
  // Socket-local consent and pair IDs are deliberately discarded on exit or reconnection.
  private readonly members = new Map<string, Map<string, Pair>>();
  private readonly pairs = new Map<string, Pair>();

  constructor(private readonly io: VoiceServer, private readonly iceServers: IceServers,
    private readonly heightOf: (player: Player) => number = () => 0) {}

  enable(player: Player, players: Map<string, Player>) {
    if (this.members.has(player.id)) return;
    this.members.set(player.id, new Map());
    this.updatePosition(player, players);
  }

  updatePosition(player: Player, players: Map<string, Player>) {
    const local = this.members.get(player.id);
    if (!local) return;
    for (const [peerId, remote] of this.members) {
      if (peerId === player.id) continue;
      const peer = players.get(peerId);
      if (!peer) continue;
      const pair = local.get(peerId);
      if (Math.hypot(peer.x - player.x, peer.z - player.z, this.heightOf(peer) - this.heightOf(player)) >= VOICE_MAX_DISTANCE) {
        if (pair) this.endPair(pair);
      } else if (!pair) {
        const created = { id: randomUUID(), initiator: player.id, responder: peerId };
        this.pairs.set(created.id, created);
        local.set(peerId, created);
        remote.set(player.id, created);
        this.io.to(peerId).emit('voicePeer', {
          pairId: created.id, playerId: player.id, initiator: false, iceServers: this.iceServers(peerId),
        });
        this.io.to(player.id).emit('voicePeer', {
          pairId: created.id, playerId: peerId, initiator: true, iceServers: this.iceServers(player.id),
        });
      }
    }
  }

  disable(id: string) {
    const local = this.members.get(id);
    if (!local) return;
    for (const pair of local.values()) this.endPair(pair);
    this.members.delete(id);
  }

  private endPair(pair: Pair) {
    this.pairs.delete(pair.id);
    this.members.get(pair.initiator)?.delete(pair.responder);
    this.members.get(pair.responder)?.delete(pair.initiator);
    this.io.to(pair.initiator).to(pair.responder).emit('voicePeerLeft', pair.id);
  }

  relay(from: string, pairId: string, raw: VoiceSignal) {
    const pair = this.pairs.get(pairId);
    if (!pair || (from !== pair.initiator && from !== pair.responder)) return;
    const signal = readSignal(raw);
    if (!signal || (signal.type === 'offer' && from !== pair.initiator) ||
        (signal.type === 'answer' && from !== pair.responder)) return;
    const recipient = from === pair.initiator ? pair.responder : pair.initiator;
    this.io.to(recipient).emit('voiceSignal', pair.id, signal);
  }
}
