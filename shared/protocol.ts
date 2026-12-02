import type { VoicePeer, VoiceSignal } from './voice.js';
import type { DemoAccess, Equipment, MatchdayMood, MatchdayPhase, RoomVisibility, Snack } from './matchday.js';
import type { ChickenMenu, TableOrder } from './venueOrders.js';
import type { PubItem, PubState } from './pubGames.js';
import type { AvatarLook } from './avatarLook.js';
import type { BakSide, BakState } from './bakGame.js';
import type { PlazaPlace } from './plazaTeleport.js';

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
  /** Start of the gallery scarf gesture on the room's clock. */
  scarfRaisedAt?: number;
  equipment?: Equipment | null;
  snack?: Snack | null;
  access?: DemoAccess;
  /** Pub: the drink or dish in hand. */
  carry?: PubItem | null;
  /** Supported club (home or away of the room's match); its kit is worn. Null = no team. */
  team?: string | null;
  /** The bear's own look (fur colour); missing means the default honey bear. */
  look?: AvatarLook;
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
  /** Paired rooms for going to the pub and back: a stadium room's pub, a pub room's stadium. */
  pubRoomId?: string;
  stadiumRoomId?: string;
}

/** Where a guest can move the party: the paired pub room, or back to the stadium room. */
export type TravelTarget = 'pub' | 'stadium';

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
  /** Only used when creating a room; invitations and reconnects keep the room's match. */
  matchId?: string;
  visibility?: RoomVisibility;
  mood?: MatchdayMood;
  access?: DemoAccess;
  /**
   * Look chosen in the entry locker, applied to a new guest only (a reconnect keeps the
   * saved player). Team: one of the room match's clubs or null; anything else falls back to
   * the home side. Equipment: one of the stadium's props; anything else is left off.
   */
  team?: string | null;
  equipment?: Equipment | null;
  /** Fur colour from the locker; unknown values become the default. */
  look?: AvatarLook;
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
  /** Changes the parts sent (fur, hat); parts left out stay as they are. */
  look: (look: Partial<AvatarLook>) => void;
  snackTake: (snack: Snack) => void;
  snackGive: (targetParticipantId: string) => void;
  ritual: () => void;
  raiseScarf: () => void;
  matchdayPhase: (phase: MatchdayPhase) => void;
  /** Venue rooms: order for the table of the chair you sit on. */
  tableOrder: (menu: ChickenMenu) => void;
  /** Venue rooms: mock-order your table's menu to your own address (no real order). */
  eatsOrder: () => void;
  /** Pub (see shared/pubGames.ts). */
  barOrder: (item: PubItem) => void;
  buyRound: (item: PubItem) => void;
  quizStart: () => void;
  quizAnswer: (question: number, choice: number) => void;
  dartsJoin: () => void;
  dartsThrow: () => void;
  dartsLeave: () => void;
  scarfHang: (clubId: string) => void;
  /**
   * 박터트리기 (shared/bakGame.ts), halftime in stadium rooms. Join moves the fan to their
   * side's line; `side` is only read when they support neither club of the match.
   */
  bakJoin: (side?: BakSide) => void;
  /** `at`: the moment the fan pressed, in server time (see BAK_LATENCY_ALLOWANCE_MS). */
  bakThrow: (at: number) => void;
  bakLeave: () => void;
  /** Move to the paired room, keeping the participant ID (see docs/VENUE-LINK.md). */
  travel: (to: TravelTarget) => void;
  /** Matchday squares: go straight to a hub place; the server picks the spot (shared/plazaTeleport.ts). */
  teleport: (place: PlazaPlace) => void;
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
  /** Every table order in a venue room, sent on join and whenever one changes. */
  tables: (orders: TableOrder[]) => void;
  /** The pub's rounds, quiz, darts and scarves, sent on join and whenever they change. */
  pub: (state: PubState) => void;
  /** Stadium rooms' 박터트리기, sent on join, on changes and (batched) after throws. */
  bak: (state: BakState) => void;
  /** Someone in this room has gone to the paired room; the others may follow. */
  travelled: (traveller: { participantId: string; nickname: string }, to: TravelTarget) => void;
  voicePeer: (peer: VoicePeer) => void;
  voicePeerLeft: (pairId: string) => void;
  voiceSignal: (pairId: string, signal: VoiceSignal) => void;
}
