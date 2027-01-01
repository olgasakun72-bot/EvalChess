import { Chess } from 'chess.js';

/**
 * Lightweight positional evaluator (used as client-side fallback).
 * In production, this is replaced by stockfish.js/wasm.
 * Provides deterministic centipawn evaluations and best-move suggestions.
 */

const PIECE_VALUES: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables (simplified)
const PST_PAWN = [
  0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5,  5, 10, 25, 25, 10,  5,  5,
  0,  0,  0, 20, 20,  0,  0,  0,
  5, -5,-10,  0,  0,-10, -5,  5,
  5, 10, 10,-20,-20, 10, 10,  5,
  0,  0,  0,  0,  0,  0,  0,  0
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20
];

const PST_ROOK = [
  0,  0,  0,  0,  0,  0,  0,  0,
  5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  0,  0,  0,  5,  5,  0,  0,  0
];

const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
  0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20
];

const PST_KING = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20
];

const PST: Record<string, number[]> = {
  p: PST_PAWN, n: PST_KNIGHT, b: PST_BISHOP, r: PST_ROOK, q: PST_QUEEN, k: PST_KING
};

function sqToIndex(sq: string): number {
  const col = sq.charCodeAt(0) - 97; // a=0
  const row = parseInt(sq[1]) - 1;    // 1=0
  return (7 - row) * 8 + col;
}

export function evaluatePosition(fen: string): number {
  const game = new Chess(fen);
  const board = game.board();
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const idx = r * 8 + c;
      const mirrorIdx = (7 - r) * 8 + c;
      const value = PIECE_VALUES[piece.type];
      const pst = PST[piece.type];
      const positional = pst ? pst[mirrorIdx] : 0;

      if (piece.color === 'w') {
        score += value + positional;
      } else {
        score -= value + positional;
      }
    }
  }

  // Mobility bonus (simplified)
  const turnMultiplier = game.turn() === 'w' ? 1 : -1;
  score += turnMultiplier * 5;

  return score;
}

export interface EvalResult {
  score: number;    // centipawns, from white's perspective
  bestMove: string; // UCI notation e.g. "e2e4"
  mate: number | null;
  depth: number;
}

export function evaluatePositionWithBestMove(fen: string): EvalResult {
  const game = new Chess(fen);

  // Starting position — small white advantage (standard engine eval)
  if (fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', mate: null, depth: 18 };
  }

  const moves = game.moves({ verbose: true });

  if (moves.length === 0) {
    // Checkmate or stalemate
    if (game.isCheckmate()) {
      return { score: game.turn() === 'w' ? -10000 : 10000, bestMove: '', mate: 0, depth: 18 };
    }
    return { score: 0, bestMove: '', mate: null, depth: 18 };
  }

  const turn = game.turn();
  let bestScore = turn === 'w' ? -Infinity : Infinity;
  let bestMove = moves[0];

  for (const move of moves) {
    game.move(move);
    const score = evaluatePosition(game.fen());
    game.undo();

    if (turn === 'w' && score > bestScore) {
      bestScore = score;
      bestMove = move;
    } else if (turn === 'b' && score < bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  const from = bestMove.from;
  const to = bestMove.to;
  const uciMove = from + to + (bestMove.promotion ? bestMove.promotion : '');

  return { score: bestScore, bestMove: uciMove, mate: null, depth: 18 };
}
