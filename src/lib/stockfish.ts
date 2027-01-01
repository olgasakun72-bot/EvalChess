import { Chess, type Move } from 'chess.js';
import { BOT_PRESETS } from './elo';
import type { BotDifficulty } from './types';

/**
 * Strictly-legal client-side chess engine (Negamax + Alpha-Beta + Quiescence).
 * Only legal moves from chess.js are ever evaluated or suggested — blocked,
 * pinned, or otherwise illegal piece moves are never considered.
 */

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const MATE_SCORE = 10000;

const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 12, 22, 32, 32, 22, 12, 12,
   5,  5, 12, 27, 27, 12,  5,  5,
   0,  0,  4, 24, 24,  4,  0,  0,
   5, -4, -8,  2,  2, -8, -4,  5,
   5, 10, 10,-22,-22, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  4,  4,  0,-20,-40,
  -30,  2, 12, 16, 16, 12,  2,-30,
  -30,  5, 16, 22, 22, 16,  5,-30,
  -30,  2, 16, 22, 22, 16,  2,-30,
  -30,  5, 12, 16, 16, 12,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  8, 12, 12,  8,  0,-10,
  -10,  6,  6, 12, 12,  6,  6,-10,
  -10,  2,  8, 12, 12,  8,  2,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  6,  0,  0,  0,  0,  6,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   6, 12, 12, 12, 12, 12, 12,  6,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
   0,  0,  2,  8,  8,  2,  0,  0,
];

const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
   -5,  0,  5,  6,  6,  5,  0, -5,
    0,  0,  5,  6,  6,  5,  0, -5,
  -10,  4,  5,  5,  5,  5,  0,-10,
  -10,  0,  4,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20,
];

const PST_KING_MID = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 32, 12,  0,  0, 12, 32, 20,
];

const PST_KING_END = [
  -40,-30,-20,-15,-15,-20,-30,-40,
  -25,-10,  0,  5,  5,  0,-10,-25,
  -20,  0, 15, 22, 22, 15,  0,-20,
  -15,  5, 22, 30, 30, 22,  5,-15,
  -15,  5, 22, 30, 30, 22,  5,-15,
  -20,  0, 15, 22, 22, 15,  0,-20,
  -25,-10,  0,  5,  5,  0,-10,-25,
  -40,-30,-20,-15,-15,-20,-30,-40,
];

const PST: Record<string, number[]> = {
  p: PST_PAWN,
  n: PST_KNIGHT,
  b: PST_BISHOP,
  r: PST_ROOK,
  q: PST_QUEEN,
};

/**
 * Count unobstructed open squares for sliding pieces / knights, strictly
 * ignoring blocked squares behind friendly pieces so closed/trapped pieces
 * do NOT get unearned activity bonuses.
 */
function openMobilityBonus(board: ReturnType<Chess['board']>, r: number, c: number, type: string, color: 'w' | 'b'): number {
  let open = 0;
  if (type === 'n') {
    const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    for (const [dr, dc] of jumps) {
      const nr = r + dr, nc = c + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const occ = board[nr][nc];
        if (!occ || occ.color !== color) open++;
      }
    }
    return open * 3;
  }

  const dirs: [number, number][] = [];
  if (type === 'b' || type === 'q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
  if (type === 'r' || type === 'q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);

  for (const [dr, dc] of dirs) {
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const occ = board[nr][nc];
      if (!occ) {
        open++;
      } else {
        if (occ.color !== color) open++;
        break; // blocked — never look through pieces!
      }
      nr += dr;
      nc += dc;
    }
  }
  const weight = type === 'q' ? 1.5 : type === 'r' ? 2.5 : 3.5;
  // Penalize completely closed/trapped minor/major pieces
  return open === 0 ? -12 : Math.round(open * weight);
}

/** Fast static evaluation (assumes game-over already checked by search). */
function evaluateBoardStatic(game: Chess): number {
  const board = game.board();
  let score = 0;
  let wBishops = 0;
  let bBishops = 0;
  let nonPawnMaterial = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      if (piece.type !== 'p' && piece.type !== 'k') {
        nonPawnMaterial += PIECE_VALUES[piece.type];
      }
      if (piece.type === 'b') {
        if (piece.color === 'w') wBishops++;
        else bBishops++;
      }
    }
  }

  const isEndgame = nonPawnMaterial <= 2600;
  const kingPst = isEndgame ? PST_KING_END : PST_KING_MID;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const idx = piece.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const base = PIECE_VALUES[piece.type];
      const pos = piece.type === 'k' ? kingPst[idx] : (PST[piece.type]?.[idx] ?? 0);
      const mob = (piece.type === 'n' || piece.type === 'b' || piece.type === 'r' || piece.type === 'q')
        ? openMobilityBonus(board, r, c, piece.type, piece.color)
        : 0;
      const total = base + pos + mob;
      score += piece.color === 'w' ? total : -total;
    }
  }

  if (wBishops >= 2) score += 28;
  if (bBishops >= 2) score -= 28;

  score += game.turn() === 'w' ? 8 : -8;
  return score;
}

/** Static evaluation from White's perspective (centipawns). */
export function evaluatePosition(fenOrGame: string | Chess): number {
  const game = typeof fenOrGame === 'string' ? new Chess(fenOrGame) : fenOrGame;
  if (game.isCheckmate()) {
    return game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  }
  if (game.isDraw()) return 0;
  return evaluateBoardStatic(game);
}

/** MVV-LVA + promotion move ordering for fast alpha-beta cutoffs */
function scoreMoveOrder(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece] + 1000;
  }
  if (m.promotion) {
    s += PIECE_VALUES[m.promotion] + 800;
  }
  if (m.san.includes('+')) s += 80;
  if (m.flags.includes('k') || m.flags.includes('q')) s += 60;
  return s;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));
}

interface SearchBudget {
  nodes: number;
  maxNodes: number;
  deadline: number;
}

/**
 * Lightweight quiescence check at leaf nodes — resolves immediate legal captures
 * so pieces never walk onto attacked squares, while staying fast (<45ms).
 */
function quiesce(game: Chess, alpha: number, beta: number, qDepth: number, budget: SearchBudget): number {
  budget.nodes++;
  const sign = game.turn() === 'w' ? 1 : -1;
  const standPat = sign * evaluateBoardStatic(game);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0 || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadline) return alpha;

  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return game.inCheck() ? -MATE_SCORE : 0;
  }

  const captures = orderMoves(legalMoves.filter(m => m.captured || m.promotion));
  for (const mv of captures) {
    const gain = (mv.captured ? PIECE_VALUES[mv.captured] : 0) + (mv.promotion ? 800 : 0);
    if (standPat + gain + 150 < alpha) continue;

    game.move(mv);
    const score = -quiesce(game, -beta, -alpha, qDepth - 1, budget);
    game.undo();
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
    if (budget.nodes >= budget.maxNodes || Date.now() >= budget.deadline) break;
  }
  return alpha;
}

/** Negamax with Alpha-Beta pruning over strictly legal moves only */
function negamax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  budget: SearchBudget,
  wasTactical = false,
): number {
  budget.nodes++;
  if (game.isInsufficientMaterial() || game.isThreefoldRepetition()) return 0;

  if (depth <= 0 || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadline) {
    if (wasTactical && Date.now() < budget.deadline) {
      return quiesce(game, alpha, beta, 1, budget);
    }
    const sign = game.turn() === 'w' ? 1 : -1;
    return sign * evaluateBoardStatic(game);
  }

  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return game.inCheck() ? -MATE_SCORE + ply : 0;
  }

  const ordered = orderMoves(legalMoves);
  let best = -Infinity;

  for (const mv of ordered) {
    const tactical = Boolean(mv.captured || mv.promotion || mv.san.includes('+'));
    game.move(mv);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, budget, tactical);
    game.undo();
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadline) break;
  }
  return best;
}

export interface EvalResult {
  /** Centipawns from White's perspective */
  score: number;
  /** Strictly legal UCI move e.g. "e2e4" */
  bestMove: string;
  /** Strictly legal SAN move e.g. "Nf3" */
  bestMoveSan: string;
  /** Mate in N full moves (+ for White, - for Black), or null */
  mate: number | null;
  depth: number;
  /** Score of the 2nd-best legal move (White's perspective), if ≥2 legal moves */
  secondBestScore: number | null;
  /** If playedUci was provided, its exact same-depth score from White's perspective */
  playedScore?: number | null;
}

function scoreToMate(whiteScore: number): number | null {
  if (Math.abs(whiteScore) < MATE_SCORE - 200) return null;
  const plies = Math.max(0, MATE_SCORE - Math.abs(whiteScore));
  const fullMoves = Math.max(1, Math.ceil(plies / 2));
  return whiteScore > 0 ? fullMoves : -fullMoves;
}

export function evaluatePositionWithBestMove(
  fen: string,
  depth = 2,
  playedUci?: string,
): EvalResult {
  const game = new Chess(fen);

  // Starting position fast path (still strictly legal e2e4)
  if (!playedUci && fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', bestMoveSan: 'e4', mate: null, depth, secondBestScore: 20 };
  }

  // Only strictly legal moves — blocked/pinned illegal moves cannot appear here
  const legalMoves = orderMoves(game.moves({ verbose: true }));
  if (legalMoves.length === 0) {
    if (game.isCheckmate()) {
      const s = game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
      return { score: s, bestMove: '', bestMoveSan: '', mate: 0, depth, secondBestScore: null, playedScore: null };
    }
    return { score: 0, bestMove: '', bestMoveSan: '', mate: null, depth, secondBestScore: null, playedScore: null };
  }

  const turn = game.turn();
  const sign = turn === 'w' ? 1 : -1;
  const effectiveDepth = legalMoves.length <= 6 ? Math.min(depth + 1, 3) : depth;

  let bestMove = legalMoves[0];
  let bestSideScore = -Infinity;
  let secondSideScore = -Infinity;
  let playedSideScore: number | null = null;
  const now = Date.now();
  const budget: SearchBudget = { nodes: 0, maxNodes: 450, deadline: now + 55 };

  for (const mv of legalMoves) {
    const uci = mv.from + mv.to + (mv.promotion || '');
    const isPlayed = Boolean(playedUci && uci === playedUci);
    if (!isPlayed && Date.now() >= budget.deadline && bestSideScore > -Infinity) continue;

    const tactical = Boolean(mv.captured || mv.promotion || mv.san.includes('+'));
    game.move(mv);
    const alphaFloor = isPlayed ? -Infinity : (Number.isFinite(secondSideScore) ? secondSideScore : -Infinity);
    const moveBudget: SearchBudget = isPlayed
      ? { nodes: 0, maxNodes: 260, deadline: Date.now() + 35 }
      : budget;
    const sideScore = -negamax(game, effectiveDepth - 1, -Infinity, -alphaFloor, 1, moveBudget, tactical);
    game.undo();

    if (isPlayed) playedSideScore = sideScore;

    if (sideScore > bestSideScore) {
      secondSideScore = bestSideScore;
      bestSideScore = sideScore;
      bestMove = mv;
    } else if (sideScore > secondSideScore) {
      secondSideScore = sideScore;
    }
  }

  const whiteScore = sign * bestSideScore;
  const secondWhiteScore = Number.isFinite(secondSideScore) ? sign * secondSideScore : null;
  const playedWhiteScore = playedSideScore !== null ? sign * playedSideScore : null;
  const uci = bestMove.from + bestMove.to + (bestMove.promotion || '');

  return {
    score: whiteScore,
    bestMove: uci,
    bestMoveSan: bestMove.san,
    mate: scoreToMate(whiteScore),
    depth: effectiveDepth,
    secondBestScore: secondWhiteScore,
    playedScore: playedWhiteScore,
  };
}

/**
 * Pick a strictly legal bot move calibrated to the chosen difficulty level.
 */
export function chooseBotMove(fen: string, difficulty: BotDifficulty = 'club'): {
  from: string;
  to: string;
  promotion?: string;
  san: string;
} | null {
  const game = new Chess(fen);
  const legalMoves = orderMoves(game.moves({ verbose: true }));
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) {
    const m = legalMoves[0];
    return { from: m.from, to: m.to, promotion: m.promotion, san: m.san };
  }

  const preset = BOT_PRESETS[difficulty] || BOT_PRESETS.club;

  // Novice / Amateur occasionally make a random legal move (simulating human mistakes)
  if (preset.blunderRate > 0 && Math.random() < preset.blunderRate) {
    const idx = Math.floor(Math.random() * legalMoves.length);
    const m = legalMoves[idx];
    return { from: m.from, to: m.to, promotion: m.promotion, san: m.san };
  }

  const scored: { move: Move; score: number }[] = [];
  let bestSoFar = -Infinity;
  const keepMargin = preset.noiseCp > 0 ? preset.noiseCp * 2 + 120 : 10;
  const now = Date.now();
  const budget: SearchBudget = {
    nodes: 0,
    maxNodes: preset.depth >= 3 ? 1600 : 500,
    deadline: now + (preset.depth >= 3 ? 320 : 90),
  };

  for (const mv of legalMoves) {
    if (scored.length > 0 && Date.now() >= budget.deadline) break;
    const tactical = Boolean(mv.captured || mv.promotion || mv.san.includes('+'));
    game.move(mv);
    const floor = Number.isFinite(bestSoFar) ? bestSoFar - keepMargin : -Infinity;
    const raw = -negamax(game, preset.depth - 1, -Infinity, -floor, 1, budget, tactical);
    game.undo();
    if (raw > bestSoFar) bestSoFar = raw;
    const jitter = preset.noiseCp > 0 ? (Math.random() * 2 - 1) * preset.noiseCp : 0;
    scored.push({ move: mv, score: raw + jitter });
  }

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0].move;
  return {
    from: chosen.from,
    to: chosen.to,
    promotion: chosen.promotion,
    san: chosen.san,
  };
}
