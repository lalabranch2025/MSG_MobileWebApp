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

export interface ClientToServerEvents {
  join: (nickname: string, resumeKey?: string) => void;
  leave: () => void;
  move: (pose: Pose) => void;
  chat: (text: string) => void;
  emote: (kind: Emote) => void;
}

export interface ServerToClientEvents {
  joined: (player: Player, resumeKey: string) => void;
  players: (players: Player[]) => void;
  corrected: (pose: Pose) => void;
  message: (message: ChatMessage) => void;
  notice: (text: string) => void;
}
