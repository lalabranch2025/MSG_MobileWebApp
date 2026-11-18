import type { Player } from './protocol.js';
import type { StadiumLayout } from './stadiums.js';
import { groundHeight } from './movement.js';

export function voiceHeight(player: Player, layout: StadiumLayout): number {
  const seat = player.seatId ? layout.seatById.get(player.seatId) : undefined;
  return seat ? seat.y - 0.53 : groundHeight(player.x, player.z, layout);
}

export const VOICE_FULL_DISTANCE = 2;
export const VOICE_MAX_DISTANCE = 4;

export function voiceGain(distance: number): number {
  if (!Number.isFinite(distance) || distance >= VOICE_MAX_DISTANCE) return 0;
  if (distance <= VOICE_FULL_DISTANCE) return 1;
  return (VOICE_MAX_DISTANCE - distance) / (VOICE_MAX_DISTANCE - VOICE_FULL_DISTANCE);
}

export interface VoiceIceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

export interface VoicePeer {
  pairId: string;
  playerId: string;
  initiator: boolean;
  iceServers: VoiceIceServer[];
}

export interface VoiceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

export type VoiceSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'candidate'; candidate: VoiceCandidate };
