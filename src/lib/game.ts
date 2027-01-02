import { Chess, type Move, type Square } from 'chess.js';
import type { Player, PieceColor, ServerMove } from './types';

export const START_FEN = new Chess().fen();
export const TEAM_TURN_ORDER: { side: PieceColor; seat: number }[] = [
  { side: 'w', seat: 0 },
  { side: 'b', seat: 0 },
  { side: 'w', seat: 1 },
  { side: 'b', seat: 1 },
];

export function cloneGame(fen = START_FEN): Chess {
  return new Chess(fen);
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return `${move.from}${move.to}${move.promotion || ''}`;
}

export function makeMove(game: Chess, from: string, to: string, promotion?: string): Move {
  return game.move({ from: from as Square, to: to as Square, promotion: (promotion || 'q') as 'q' | 'r' | 'b' | 'n' });
}

export function teamOfSide(side: PieceColor | null): number | null {
  return side === 'w' ? 0 : side === 'b' ? 1 : null;
}

/** The exact 2v2 rotation is W1 -> B1 -> W2 -> B2, repeated by ply. */
export function getExpectedSlot(ply: number, mode: '1v1' | '2v2'): { side: PieceColor; seat: number } | null {
  if (mode === '1v1') return { side: ply % 2 === 0 ? 'w' : 'b', seat: 0 };
  return TEAM_TURN_ORDER[ply % 4];
}

export function getActivePlayer(players: Player[], ply: number, mode: '1v1' | '2v2'): Player | null {
  const expected = getExpectedSlot(ply, mode);
  if (!expected) return null;
  const exact = players.find(player => player.side === expected.side && player.seat === expected.seat && player.connected);
  if (exact) return exact;
  // During a partially filled room, keep the card useful without allowing an
  // unassigned seat to move. Online rooms wait for all four slots in 2v2.
  if (mode === '1v1') return players.find(player => player.side === expected.side && player.connected) || null;
  return null;
}

export function activeForSnapshot(players: Player[], game: Chess, ply: number, mode: '1v1' | '2v2'): Player | null {
  if (mode === '1v1') {
    return players.find(player => player.side === game.turn() && player.connected)
      || players.find(player => player.side === game.turn()) || null;
  }
  return getActivePlayer(players, ply, mode);
}

export function isRoomFull(players: Player[], mode: '1v1' | '2v2'): boolean {
  if (mode === '1v1') return players.some(p => p.side === 'w') && players.some(p => p.side === 'b');
  return TEAM_TURN_ORDER.every(slot => players.some(p => p.side === slot.side && p.seat === slot.seat));
}

export interface CapturedMove {
  color: PieceColor;
  captured?: string;
}

export interface CapturedSets {
  /** Black pieces captured by White. */
  white: string[];
  /** White pieces captured by Black. */
  black: string[];
}

export function getCapturedSets(moves: CapturedMove[]): CapturedSets {
  const result: CapturedSets = { white: [], black: [] };
  for (const move of moves) {
    if (!move.captured) continue;
    const key = `${move.color === 'w' ? 'b' : 'w'}${move.captured.toUpperCase()}`;
    if (move.color === 'w') result.white.push(key);
    else result.black.push(key);
  }
  return result;
}

export function capturedSetsFromGame(game: Chess): CapturedSets {
  return getCapturedSets(game.history({ verbose: true }));
}

/** Rebuild captured material from the authoritative move list, including older
 * server rooms whose records did not yet contain the captured piece field. */
export function capturedSetsFromServerMoves(moves: ServerMove[]): CapturedSets {
  const replay = new Chess();
  const capturedMoves: CapturedMove[] = [];
  for (const serverMove of moves) {
    try {
      const move = replay.move({
        from: serverMove.from,
        to: serverMove.to,
        promotion: serverMove.promotion || 'q',
      });
      capturedMoves.push({ color: move.color, captured: move.captured || serverMove.captured });
    } catch {
      break;
    }
  }
  return getCapturedSets(capturedMoves);
}

const PIECE_VALUES: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };

export function capturedValue(pieces: string[]): number {
  return pieces.reduce((sum, key) => sum + (PIECE_VALUES[key[1]] || 0), 0);
}

/** Material advantage from one team's point of view, in pawns. */
export function materialAdvantage(capturedBy: string[], capturedAgainst: string[]): number {
  return capturedValue(capturedBy) - capturedValue(capturedAgainst);
}

export function accuracyFromLosses(losses: (number | null)[]): number {
  const valid = losses.filter((loss): loss is number => typeof loss === 'number' && Number.isFinite(loss));
  if (valid.length === 0) return 100;
  // A smooth, chess.com-like penalty: small losses are barely penalised,
  // while a blunder has a visible effect on the player's accuracy.
  const average = valid.reduce((sum, loss) => sum + Math.min(loss, 1000), 0) / valid.length;
  return Math.max(0, Math.min(100, Math.round(100 - average / 25)));
}

export function resultForSide(result: string | null, side: PieceColor): 'win' | 'loss' | 'draw' {
  if (!result || result === 'draw') return 'draw';
  if (result === 'white_wins' || result === 'win') return side === 'w' ? 'win' : 'loss';
  if (result === 'black_wins' || result === 'loss') return side === 'b' ? 'win' : 'loss';
  return 'draw';
}

/** Build a fresh game and apply a list of UCI moves, stopping at the first error. */
export function gameFromUciMoves(moves: string[], initialFen = START_FEN): { game: Chess; applied: string[] } {
  const game = new Chess(initialFen);
  const applied: string[] = [];
  for (const uci of moves) {
    try {
      const move = makeMove(game, uci.slice(0, 2), uci.slice(2, 4), uci[4]);
      applied.push(moveToUci(move));
    } catch {
      break;
    }
  }
  return { game, applied };
}
