import type { VoicePeer, VoiceSignal } from './voice.js';
import type { DemoAccess, Equipment, MatchdayMood, MatchdayPhase, RoomVisibility, Snack } from './matchday.js';

export const NICKNAME_MAX = 16;
export const JUMP_DURATION_MS = 650;
export const CHAT_MAX = 240;
export const EMOTES = ['wave', 'cheer', 'heart'] as const;
export type Emote = (typeof EMOTES)[number];

export interface Pose {
  x: number;
  z: number;
  yaw: number;
}

export interface MoveRequest extends Pose {
  sprinting?: boolean;
}

export interface Player extends Pose {
  id: string;
  /** Public guest identity within the room, retained when a socket reconnects. */
  participantId: string;
  jumpAt: number | null;
  seatId: string | null;
  nickname: string;
  color: string;
  emote: Emote | null;
  emoteAt: number;
  equipment?: Equipment | null;
  snack?: Snack | null;
  access?: DemoAccess;
  /** Supported club (home or away of the room's match); its kit is worn. Null = no team. */
  team?: string | null;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  text: string;
  at: number;
}

export interface WatchRoom {
  id: string;
  matchId: string;
  stadiumId: string;
  startedAt: number;
  visibility?: RoomVisibility;
  mood?: MatchdayMood;
  hostParticipantId?: string;
  phase?: MatchdayPhase;
  phaseChangedAt?: number;
  ritualAt?: number;
}

export interface PublicRoomSummary extends WatchRoom {
  participantCount: number;
  capacity: number;
}

export interface BallSnapshot {
  roomId: string;
  sequence: number;
  serverTime: number;
  resetId: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  phase: 'playing' | 'goal' | 'out';
  goalId: 'near' | 'far' | null;
  resetAt: number | null;
}

export interface JoinRequest {
  nickname: string;
  roomId?: string;
  resumeKey?: string;
  direct?: boolean;
  stadiumId?: string;
  visibility?: RoomVisibility;
  mood?: MatchdayMood;
  access?: DemoAccess;
}

export interface ClientToServerEvents {
  join: (request: JoinRequest) => void;
  clock: (reply: (serverTime: number) => void) => void;
  leave: () => void;
  move: (pose: MoveRequest) => void;
  sit: (seatId: string) => void;
  jump: () => void;
  stand: () => void;
  chat: (text: string) => void;
  emote: (kind: Emote) => void;
  equip: (equipment: Equipment | null) => void;
  team: (clubId: string | null) => void;
  snackTake: (snack: Snack) => void;
  snackGive: (targetParticipantId: string) => void;
  ritual: () => void;
  matchdayPhase: (phase: MatchdayPhase) => void;
  voiceSet: (enabled: boolean, ack: (accepted: boolean) => void) => void;
  voiceSignal: (pairId: string, signal: VoiceSignal) => void;
}

export interface ServerToClientEvents {
  ball: (state: BallSnapshot) => void;
  joined: (player: Player, resumeKey: string, room: WatchRoom, serverTime: number) => void;
  roomUpdated: (room: WatchRoom) => void;
  roomExpired: () => void;
  players: (players: Player[]) => void;
  jumped: (playerId: string, at: number) => void;
  corrected: (pose: Pose) => void;
  message: (message: ChatMessage) => void;
  notice: (text: string) => void;
  voicePeer: (peer: VoicePeer) => void;
  voicePeerLeft: (pairId: string) => void;
  voiceSignal: (pairId: string, signal: VoiceSignal) => void;
}
