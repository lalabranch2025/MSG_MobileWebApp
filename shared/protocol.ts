export const NICKNAME_MAX = 16;
export const CHAT_MAX = 240;
export const EMOTES = ['wave', 'cheer', 'heart'] as const;
export type Emote = (typeof EMOTES)[number];

export interface Pose {
  x: number;
  z: number;
  yaw: number;
}

export interface Player extends Pose {
  id: string;
  seatId: string | null;
  nickname: string;
  color: string;
  emote: Emote | null;
  emoteAt: number;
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
  startedAt: number;
}

export interface JoinRequest {
  nickname: string;
  roomId?: string;
  resumeKey?: string;
  direct?: boolean;
}

export interface ClientToServerEvents {
  join: (request: JoinRequest) => void;
  clock: (reply: (serverTime: number) => void) => void;
  leave: () => void;
  move: (pose: Pose) => void;
  sit: (seatId: string) => void;
  stand: () => void;
  chat: (text: string) => void;
  emote: (kind: Emote) => void;
}

export interface ServerToClientEvents {
  joined: (player: Player, resumeKey: string, room: WatchRoom, serverTime: number) => void;
  roomExpired: () => void;
  players: (players: Player[]) => void;
  corrected: (pose: Pose) => void;
  message: (message: ChatMessage) => void;
  notice: (text: string) => void;
}
