import { Chess, type Move, type Square } from 'chess.js';
import { BOT_PRESETS } from './elo';
import type { BotDifficulty } from './types';

/**
 * Strictly-legal client-side chess engine (Negamax + Alpha-Beta + Quiescence + Piece-Value Exchange Awareness).
 * Only legal moves from chess.js are ever evaluated or suggested — blocked,
 * pinned, or otherwise illegal piece moves are never considered.
 */

export const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const MATE_SCORE = 10000;
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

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
function openMobilityBonus(
  board: ReturnType<Chess['board']>,
  r: number,
  c: number,
  type: string,
  color: 'w' | 'b',
): number {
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
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  const weight = type === 'q' ? 1.5 : type === 'r' ? 2.5 : 3.5;
  return open === 0 ? -12 : Math.round(open * weight);
}

/**
 * Find the value of the CHEAPEST attacker of `color` targeting square (r, c),
 * respecting blocking pieces (never looking through pieces!).
 * Returns 0 if no piece of `color` attacks (r, c).
 */
function cheapestAttackerValue(
  board: ReturnType<Chess['board']>,
  r: number,
  c: number,
  attackerColor: 'w' | 'b',
): number {
  // 1. Pawn attack (cheapest: 100)
  const pawnRow = attackerColor === 'w' ? r + 1 : r - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    if (c - 1 >= 0) {
      const p = board[pawnRow][c - 1];
      if (p && p.color === attackerColor && p.type === 'p') return PIECE_VALUES.p;
    }
    if (c + 1 < 8) {
      const p = board[pawnRow][c + 1];
      if (p && p.color === attackerColor && p.type === 'p') return PIECE_VALUES.p;
    }
  }

  // 2. Knight attack (320)
  const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for (const [dr, dc] of jumps) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr][nc];
      if (p && p.color === attackerColor && p.type === 'n') return PIECE_VALUES.n;
    }
  }

  // 3. Bishop / Queen diagonal rays (330 vs 900)
  let best = Infinity;
  const diagDirs: [number, number][] = [[-1,-1],[-1,1],[1,-1],[1,1]];
  for (const [dr, dc] of diagDirs) {
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === attackerColor) {
          if (p.type === 'b') return PIECE_VALUES.b;
          if (p.type === 'q' && PIECE_VALUES.q < best) best = PIECE_VALUES.q;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // 4. Rook / Queen orthogonal rays (500 vs 900)
  const orthoDirs: [number, number][] = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr, dc] of orthoDirs) {
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === attackerColor) {
          if (p.type === 'r' && PIECE_VALUES.r < best) best = PIECE_VALUES.r;
          if (p.type === 'q' && PIECE_VALUES.q < best) best = PIECE_VALUES.q;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // 5. King attack (only if no cheaper attacker)
  if (best === Infinity) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const p = board[nr][nc];
          if (p && p.color === attackerColor && p.type === 'k') return 1000;
        }
      }
    }
  }

  return best === Infinity ? 0 : best;
}

/**
 * Piece-value trade & fork awareness:
 * Evaluates hanging high-value pieces and favorable lower-for-higher exchanges
 * (e.g., sacrificing a minor piece or pawn to win a Rook/Queen, or forking two
 * valuable pieces where at least one high-value target cannot escape).
 */
function pieceValueExchangeBonus(board: ReturnType<Chess['board']>, turn: 'w' | 'b'): number {
  const whiteThreats: number[] = [];
  const blackThreats: number[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      const val = PIECE_VALUES[p.type];
      const opp: 'w' | 'b' = p.color === 'w' ? 'b' : 'w';
      const minOppAtk = cheapestAttackerValue(board, r, c, opp);
      if (minOppAtk === 0) continue;

      const minDef = cheapestAttackerValue(board, r, c, p.color);
      let netGain = 0;
      if (minDef === 0) {
        // Completely undefended piece — attacker wins its full piece value
        netGain = val;
      } else if (minOppAtk < val) {
        // Attacked by a cheaper piece (e.g. Pawn -> Queen/Rook, Knight -> Rook/Queen)
        netGain = val - minOppAtk;
      }

      if (netGain > 0) {
        if (opp === 'w') whiteThreats.push(netGain);
        else blackThreats.push(netGain);
      }
    }
  }

  const scoreSideThreats = (threats: number[], hasTempo: boolean): number => {
    if (threats.length === 0) return 0;
    threats.sort((a, b) => b - a);
    if (hasTempo) {
      // Side to move can capture the top hanging/favorable target immediately
      return Math.round(threats[0] * 0.65 + (threats[1] ? threats[1] * 0.18 : 0));
    }
    // Opponent to move can save at most 1 piece; if ≥2 pieces are forked/hanging,
    // the second-largest valuable piece is still likely won!
    const forkGuaranteed = threats.length >= 2 ? threats[1] * 0.55 : 0;
    const pressure = threats[0] * 0.16;
    return Math.round(forkGuaranteed + pressure);
  };

  return (
    scoreSideThreats(whiteThreats, turn === 'w') -
    scoreSideThreats(blackThreats, turn === 'b')
  );
}

/** Fast static evaluation (White's perspective, centipawns). */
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

  // Piece-value exchange / sacrifice / fork threat awareness
  score += pieceValueExchangeBonus(board, game.turn());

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

/**
 * Compute material balance on the board from a given color's perspective.
 * Used to detect genuine sacrifices where a player gives up a lower-value piece
 * to capture or trap a higher-value piece.
 */
export function materialOfSide(game: Chess, color: 'w' | 'b'): number {
  const board = game.board();
  let sum = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color) sum += PIECE_VALUES[p.type];
    }
  }
  return sum;
}

/** Check if a given square has a valuable opponent piece currently threatened profitably. */
export function maxProfitableThreatValue(game: Chess, attackerColor: 'w' | 'b'): number {
  const board = game.board();
  const opp: 'w' | 'b' = attackerColor === 'w' ? 'b' : 'w';
  let best = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== opp || p.type === 'k') continue;
      const val = PIECE_VALUES[p.type];
      const minAtk = cheapestAttackerValue(board, r, c, attackerColor);
      if (minAtk === 0) continue;
      const minDef = cheapestAttackerValue(board, r, c, opp);
      const gain = minDef === 0 ? val : Math.max(0, val - minAtk);
      if (gain > best) best = gain;
    }
  }
  return best;
}

/** Static Exchange Evaluation helper for a single square */
export function isPieceEnPrise(game: Chess, sq: Square): { attacked: boolean; cheapestAttacker: number; defended: boolean } {
  const piece = game.get(sq);
  if (!piece) return { attacked: false, cheapestAttacker: 0, defended: false };
  const board = game.board();
  const c = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  const opp: 'w' | 'b' = piece.color === 'w' ? 'b' : 'w';
  const cheapestAttacker = cheapestAttackerValue(board, r, c, opp);
  const cheapestDefender = cheapestAttackerValue(board, r, c, piece.color);
  return {
    attacked: cheapestAttacker > 0,
    cheapestAttacker,
    defended: cheapestDefender > 0,
  };
}

/** MVV-LVA + promotion move ordering for fast alpha-beta cutoffs */
function scoreMoveOrder(m: Move): number {
  let s = 0;
  if (m.captured) {
    // Strongly prioritize capturing high-value pieces with low-value pieces
    s += 12 * PIECE_VALUES[m.captured] - PIECE_VALUES[m.piece] + 1000;
  }
  if (m.promotion) {
    s += PIECE_VALUES[m.promotion] + 850;
  }
  if (m.san.includes('+')) s += 95;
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
 * Tactical quiescence search up to 4 plies over captures & promotions.
 * Follows full capture/recapture chains so sacrificing a minor piece or pawn
 * to win a Rook/Queen (or avoiding bad Queen-for-Knight trades) is scored accurately!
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
    // Delta pruning: skip captures that cannot improve alpha even optimistically
    if (standPat + gain + 180 < alpha) continue;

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
): number {
  budget.nodes++;
  if (game.isInsufficientMaterial() || game.isThreefoldRepetition()) return 0;

  if (depth <= 0 || budget.nodes >= budget.maxNodes || Date.now() >= budget.deadline) {
    if (Date.now() < budget.deadline && budget.nodes < budget.maxNodes) {
      return quiesce(game, alpha, beta, 3, budget);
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
    game.move(mv);
    const score = -negamax(game, depth - 1, -beta, -alpha, ply + 1, budget);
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
  /** Score of the 2nd-best legal move (White's perspective), if >= 2 legal moves */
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

  if (!playedUci && fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', bestMoveSan: 'e4', mate: null, depth, secondBestScore: 20 };
  }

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
  const budget: SearchBudget = { nodes: 0, maxNodes: 800, deadline: now + 70 };

  for (const mv of legalMoves) {
    const uci = mv.from + mv.to + (mv.promotion || '');
    const isPlayed = Boolean(playedUci && uci === playedUci);
    if (!isPlayed && Date.now() >= budget.deadline && bestSideScore > -Infinity) continue;

    game.move(mv);
    const alphaFloor = isPlayed ? -Infinity : (Number.isFinite(secondSideScore) ? secondSideScore : -Infinity);
    const moveBudget: SearchBudget = isPlayed
      ? { nodes: 0, maxNodes: 420, deadline: Date.now() + 45 }
      : budget;
    const sideScore = -negamax(game, effectiveDepth - 1, -Infinity, -alphaFloor, 1, moveBudget);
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

  return {
    score: whiteScore,
    bestMove: bestMove.from + bestMove.to + (bestMove.promotion || ''),
    bestMoveSan: bestMove.san,
    mate: scoreToMate(whiteScore),
    depth: effectiveDepth,
    secondBestScore: secondWhiteScore,
    playedScore: playedWhiteScore,
  };
}

/**
 * Pick a strictly legal bot move tuned to the selected difficulty level:
 *  - novice (~600): shallow search, high noise, occasional mistakes
 *  - amateur (~1100): depth 2 with noticeable noise
 *  - club (~1600): depth 2 with mild positional noise
 *  - master (~2100): depth 3 + full tactical quiescence, near-zero noise
 */
export function chooseBotMove(fen: string, difficulty: BotDifficulty = 'club'): Move | null {
  const game = new Chess(fen);
  const legalMoves = orderMoves(game.moves({ verbose: true }));
  if (legalMoves.length === 0) return null;
  if (legalMoves.length === 1) return legalMoves[0];

  const preset = BOT_PRESETS[difficulty] || BOT_PRESETS.club;

  if (preset.blunderRate > 0 && Math.random() < preset.blunderRate) {
    return legalMoves[Math.floor(Math.random() * legalMoves.length)];
  }

  const scored: { move: Move; score: number }[] = [];
  let bestSoFar = -Infinity;
  const keepMargin = preset.noiseCp > 0 ? preset.noiseCp * 2 + 120 : 10;
  const now = Date.now();
  const budget: SearchBudget = {
    nodes: 0,
    maxNodes: preset.depth >= 3 ? 2000 : 750,
    deadline: now + (preset.depth >= 3 ? 340 : 110),
  };

  for (const mv of legalMoves) {
    if (scored.length > 0 && Date.now() >= budget.deadline) break;
    game.move(mv);
    const floor = Number.isFinite(bestSoFar) ? bestSoFar - keepMargin : -Infinity;
    const raw = -negamax(game, preset.depth - 1, -Infinity, -floor, 1, budget);
    game.undo();
    if (raw > bestSoFar) bestSoFar = raw;
    const jitter = preset.noiseCp > 0 ? (Math.random() * 2 - 1) * preset.noiseCp : 0;
    scored.push({ move: mv, score: raw + jitter });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored[0].move;
}

/** Legacy compat helper: returns a strictly legal UCI best move string */
export function getBestMove(fen: string): string | null {
  const res = evaluatePositionWithBestMove(fen, 2);
  return res.bestMove || null;
}
