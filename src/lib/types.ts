export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type GameMode = '1v1' | '2v2';
export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'good'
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
  /** CSS color or team color identifier */
  color: string;
  /** Chess side this player is playing; null when unassigned */
  side: PieceColor | null;
  /** 0 = white team, 1 = black team; null when unassigned */
  team: number | null;
  /** Turn order within the side (2v2: 0 or 1) */
  seat: number;
  isAdmin: boolean;
  isBot: boolean;
  connected: boolean;
  rating?: number;
}

export interface RoomState {
  roomId: string;
  code: string;
  mode: GameMode;
  timeControl: string;
  fen: string;
  moves: ServerMove[];
  players: Player[];
  activePlayerId: string | null;
  myPlayerId: string | null;
  timers: number[];
  status: 'waiting' | 'playing' | 'finished';
  result: string | null;
  reason?: string | null;
  drawOffers?: string[];
  botOwnerId?: string | null;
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

export interface MoveRecord {
  san: string;
  from: string;
  to: string;
  color: PieceColor;
  playerIndex: number;
  playerId?: string;
  id?: string;
  captured?: string;
  movedPiece?: string;
  promotion?: string;
  /** Evaluation after the move, in centipawns from White's perspective. */
  evaluation: number | null;
  /** Evaluation before the move, in centipawns from White's perspective. */
  evalBefore?: number | null;
  /** Best move for the position before this move (UCI). */
  bestMove: string | null;
  /** Best move for the position after this move (UCI). */
  nextBestMove?: string | null;
  cpLoss: number | null;
  classification: MoveClassification;
  /** Positions before/after this move, useful for replay and mistake review. */
  beforeFen?: string;
  fen?: string;
  accuracy?: number;
}

export interface Arrow {
  from: string;
  to: string;
  color: string;
  teamId: number;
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
  moves: MoveRecord[];
  accuracy: Record<string, number>;
  initialFen?: string;
  resultReason?: string;
}

export interface EvalState {
  score: number;
  bestMove: string;
  depth: number;
  mate: number | null;
  /** True while the Web Worker is refining the current position. */
  loading?: boolean;
  /** False when the lightweight chess.js fallback is being displayed. */
  engine?: boolean;
}

export interface Premove {
  from: string;
  to: string;
  promotion?: string;
}
