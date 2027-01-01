export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface Piece {
  type: PieceType;
  color: PieceColor;
}

export interface Square {
  row: number;
  col: number;
  piece: Piece | null;
}

export type GameMode = '1v1' | '2v2';

export interface Player {
  id: string;
  name: string;
  rating: number;
  color: 'white' | 'blue' | 'orange';
  team: number;
}

export interface RoomState {
  id: string;
  code: string;
  mode: GameMode;
  players: Player[];
  turnIndex: number;
  timeControl: string;
  timers: number[];
}

export interface MoveRecord {
  san: string;
  from: string;
  to: string;
  color: PieceColor;
  playerIndex: number;
  evaluation: number | null;
  bestMove: string | null;
  cpLoss: number | null;
  classification: MoveClassification;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | null;

export interface Arrow {
  from: string;
  to: string;
  color: string;
  teamId: number;
}

export interface ChatMessage {
  id: string;
  playerName: string;
  text: string;
  teamChat: boolean;
  teamId: number;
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
}

export interface EvalState {
  score: number;
  bestMove: string;
  depth: number;
  mate: number | null;
}
