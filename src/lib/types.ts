import type { ChaosRoomState } from './chaos';

export type PieceColor = 'w' | 'b';
export type SidePreference = 'random' | PieceColor;
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type GameMode = '1v1' | '2v2';
export type BotDifficulty = 'novice' | 'amateur' | 'club' | 'master';
export type ThemeMode = 'light' | 'night' | 'black';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'foresight'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | null;

export interface Piece {
  type: PieceType;
  color: PieceColor;
}

export interface Player {
  id: string;
  name: string;
  /** Deterministic avatar color derived from the player's IP */
  color: string;
  /** Chess side this player is playing; null when unassigned */
  side: PieceColor | null;
  /** 0 = white team, 1 = black team; null when unassigned */
  team: number | null;
  /** Turn order within the side (2v2: 0 or 1) */
  seat: number;
  isAdmin: boolean;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  elo?: number;
  /** Decorative title / badge (e.g. GM, VIP, Чемпион, Beta) */
  title?: string | null;
  connected: boolean;
}

export interface RoomState {
  roomId: string;
  code: string;
  mode: GameMode;
  timeControl: string;
  /** Initial position, including an agreed handicap; optional for legacy rooms. */
  initialFen?: string;
  fen: string;
  moves: ServerMove[];
  players: Player[];
  activePlayerId: string | null;
  myPlayerId: string | null;
  timers: number[];
  status: 'waiting' | 'playing' | 'finished';
  result: string | null;
  reason?: string | null;
  botOwnerId?: string | null;
  botDifficulty?: BotDifficulty;
  /** Optional consensual fun-mode state for a private room. */
  chaos?: ChaosRoomState | null;
  /** Epoch ms when the current active player's turn began */
  turnStartedAt?: number | null;
  /** Epoch ms of the active player's latest mouse/input activity (prevents abort while thinking!) */
  lastActivityAt?: number | null;
  /** Inactivity abort threshold in ms (default 60_000) */
  inactivityAbortMs?: number;
  /** True once players explicitly pressed «Начать партию» (or vs-bot auto-started) */
  started?: boolean;
  /** Player IDs who confirmed a rematch after game over (every seated human must confirm) */
  rematchVotes?: string[];
  /** Server timestamp for synchronized timers & inactivity clocks */
  serverNow?: number;
  createdAt: number;
}

export interface ServerMove {
  san: string;
  from: string;
  to: string;
  color: PieceColor;
  playerId: string;
  captured?: string;
  promotion?: string;
}

export interface Premove {
  from: string;
  to: string;
  promotion?: string;
}

export interface MoveRecord {
  san: string;
  from: string;
  to: string;
  color: PieceColor;
  playerIndex: number;
  evaluation: number | null;
  /** White-perspective centipawn evaluation right before this move */
  evalBeforeWhite?: number | null;
  /** Lichess Win% surrendered on this move (0..100) */
  winPctLoss?: number | null;
  bestMove: string | null;
  bestMoveSan?: string | null;
  cpLoss: number | null;
  classification: MoveClassification;
}

export interface Arrow {
  from: string;
  to: string;
  color: string;
  teamId: number;
  shape?: 'straight' | 'knight';
}

export interface TacticMove {
  from: string;
  to: string;
  san: string;
  color: PieceColor;
}

export interface TeamTacticPreview {
  playerId: string;
  playerName: string;
  color: string;
  fen: string;
  moves: TacticMove[];
  lastMove: { from: string; to: string } | null;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  color: string;
  text: string;
  teamChat: boolean;
  side: PieceColor | null;
  teamId: number | null;
  timestamp: number;
}

export interface ArchivedGame {
  id: string;
  date: string;
  mode: GameMode;
  players: string[];
  result: 'win' | 'loss' | 'draw';
  pgn: string;
  /** Initial FEN for handicap games; legacy archives default to the standard start. */
  initialFen?: string;
  moves: MoveRecord[];
  accuracy: Record<string, number>;
  eloDelta?: number;
  newElo?: number;
}

export interface AdminOverlayArrow {
  from: string;
  to: string;
  /** 1 = bestmove (primary), 2 = alternative (secondary) */
  rank: 1 | 2;
  san?: string;
}

export interface EvalState {
  score: number;
  bestMove: string;
  bestMoveSan?: string;
  secondBestMove?: string;
  secondBestMoveSan?: string;
  depth: number;
  mate: number | null;
}
