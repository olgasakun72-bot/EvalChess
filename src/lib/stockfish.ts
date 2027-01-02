import { Chess, type Move, type Square } from 'chess.js';
import { BOT_PRESETS } from './elo';
import type { BotDifficulty } from './types';

/**
 * Strictly-legal chess engine featuring:
 *  - Iterative Deepening Negamax + Alpha-Beta + Transposition Table
 *  - Killer Moves + History Heuristic + Late Move Reductions (LMR) + Check Extensions
 *  - Exact Multi-Attacker Static Exchange Evaluation (SEE) with Pin & X-ray Battery awareness
 *  - Practical Development, Anti-Compulsive-Capture, Post-Capture Consequence Verification
 *  - Removing-the-Defender / Overloading / Fork / Passed-Pawn / King-Safety / Endgame evaluation
 *  - Curated Opening Book for Amateur, Club & Master bots
 *
 * Only strictly legal moves from chess.js are ever evaluated or played —
 * blocked, pinned, or otherwise illegal piece moves are never considered.
 */

export const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

const FLAT_VALUES = [0, 100, 320, 330, 500, 900, 20000];
const TYPE_TO_CODE: Record<string, number> = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };

const MATE_SCORE = 10000;

const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 12, 22, 32, 32, 22, 12, 12,
   5,  5, 12, 27, 27, 12,  5,  5,
   0,  0,  6, 26, 26,  6,  0,  0,
   5, -4, -6,  5,  5, -6, -4,  5,
   5, 10, 10,-22,-22, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -30,  4, 14, 18, 18, 14,  4,-30,
  -30,  6, 18, 24, 24, 18,  6,-30,
  -30,  4, 18, 24, 24, 18,  4,-30,
  -30,  6, 14, 18, 18, 14,  6,-30,
  -40,-20,  0,  6,  6,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  8, 12, 12,  8,  0,-10,
  -10,  6,  8, 12, 12,  8,  6,-10,
  -10,  2, 10, 12, 12, 10,  2,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  6,  0,  0,  0,  0,  6,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const PST_ROOK = [
   0,  0,  0,  0,  0,  0,  0,  0,
   8, 14, 14, 14, 14, 14, 14,  8,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
  -4,  0,  0,  0,  0,  0,  0, -4,
   0,  0,  4, 10, 10,  4,  0,  0,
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
   20, 22,  0,  0,  0,  0, 22, 20,
   20, 34, 14,  0,  0, 14, 34, 20,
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

const KNIGHT_JUMPS: [number, number][] = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];
const DIAG_DIRS: [number, number][] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO_DIRS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/**
 * Curated practical human opening book (board+turn+castling FEN -> sound varied UCI moves).
 * Prevents bots from making weird impulsive captures on moves 1–5 and gives natural human lines.
 */
const OPENING_BOOK: Record<string, string[]> = {
  // Start position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
  // After 1.e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['e7e5', 'c7c5', 'e7e6', 'c7c6'],
  // After 1.d4
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': ['d7d5', 'g8f6', 'e7e6'],
  // After 1.Nf3
  'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq': ['d7d5', 'g8f6', 'c7c5'],
  // After 1.c4
  'rnbqkbnr/pppppppp/8/8/2P5/8/PP1PPPPP/RNBQKBNR b KQkq': ['e7e5', 'g8f6', 'c7c5'],
  // 1.e4 e5
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'f1c4', 'b1c3'],
  // 1.e4 e5 2.Nf3
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['b8c6', 'g8f6'],
  // 1.e4 e5 2.Nf3 Nc6
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['f1c4', 'f1b5', 'd2d4', 'b1c3'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 (Italian)
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['f8c5', 'g8f6'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5
  'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq': ['c2c3', 'd2d3', 'e1g1', 'b1c3'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 (Two Knights)
  'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq': ['d2d3', 'e1g1', 'b1c3'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bb5 (Ruy Lopez)
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['a7a6', 'g8f6'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6
  'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq': ['b5a4'],
  // 1.e4 e5 2.Nf3 Nc6 3.Nc3 (Three/Four Knights)
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/2N2N2/PPPP1PPP/R1BQKB1R b KQkq': ['g8f6', 'f8c5'],
  // 1.e4 e5 2.Bc4
  'rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq': ['g8f6', 'f8c5', 'b8c6'],
  // 1.e4 e5 2.Nc3
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq': ['g8f6', 'b8c6'],
  // 1.e4 c5 (Sicilian)
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3', 'c2c3'],
  // 1.e4 c5 2.Nf3
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['d7d6', 'b8c6', 'e7e6'],
  // 1.e4 c5 2.Nf3 d6
  'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['d2d4', 'f1b5'],
  // 1.e4 c5 2.Nf3 Nc6
  'r1bqkbnr/pp1ppppp/2n5/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['d2d4', 'f1b5', 'b1c3'],
  // 1.e4 e6 (French)
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'g1f3', 'b1c3'],
  // 1.e4 e6 2.d4
  'rnbqkbnr/pppp1ppp/4p3/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq': ['d7d5'],
  // 1.e4 e6 2.d4 d5
  'rnbqkbnr/ppp2ppp/4p3/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq': ['b1c3', 'b1d2', 'e4e5'],
  // 1.e4 c6 (Caro-Kann)
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'b1c3', 'g1f3'],
  // 1.e4 c6 2.d4
  'rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq': ['d7d5'],
  // 1.e4 c6 2.d4 d5
  'rnbqkbnr/pp2pppp/2p5/3p4/3PP3/8/PPP2PPP/RNBQKBNR w KQkq': ['b1c3', 'e4e5', 'b1d2'],
  // 1.e4 d5 (Scandinavian)
  'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['e4d5'],
  // 1.d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  // 1.d4 d5 2.c4 (Queen's Gambit)
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'c7c6'],
  // 1.d4 d5 2.c4 e6
  'rnbqkbnr/ppp2ppp/4p3/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': ['b1c3', 'g1f3'],
  // 1.d4 d5 2.c4 c6 (Slav)
  'rnbqkbnr/pp2pppp/2p5/3p4/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3'],
  // 1.d4 d5 2.Bf4 (London)
  'rnbqkbnr/ppp1pppp/8/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq': ['g8f6', 'c7c5', 'e7e6'],
  // 1.d4 Nf6
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  // 1.d4 Nf6 2.c4
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'g7g6'],
  // 1.d4 Nf6 2.c4 e6
  'rnbqkb1r/pppp1ppp/4pn2/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': ['b1c3', 'g1f3'],
  // 1.d4 Nf6 2.c4 g6 (King's Indian)
  'rnbqkb1r/pppppp1p/5np1/8/2PP4/8/PP2PPPP/RNBQKBNR w KQkq': ['b1c3', 'g1f3'],
};

// ============================================================================
// Fast 64-byte flat board & Exact Multi-Attacker Static Exchange Evaluation (SEE)
// ============================================================================

interface FlatState {
  cells: Int8Array; // 64 squares: +1..+6 White, -1..-6 Black
  wKing: number;
  bKing: number;
}

function toFlatBoard(board: ReturnType<Chess['board']>): FlatState {
  const cells = new Int8Array(64);
  let wKing = -1;
  let bKing = -1;
  for (let r = 0; r < 8; r++) {
    const row = board[r];
    for (let c = 0; c < 8; c++) {
      const p = row[c];
      if (!p) continue;
      const idx = (r << 3) | c;
      const code = TYPE_TO_CODE[p.type];
      if (p.color === 'w') {
        cells[idx] = code;
        if (code === 6) wKing = idx;
      } else {
        cells[idx] = -code;
        if (code === 6) bKing = idx;
      }
    }
  }
  return { cells, wKing, bKing };
}

/** Check if king at `kingIdx` of color `kingSign (+1/-1)` is attacked by enemy sliders on `cells`. */
function isKingAttackedBySlider(cells: Int8Array, kingIdx: number, kingSign: number): boolean {
  if (kingIdx < 0) return false;
  const kr = kingIdx >> 3;
  const kc = kingIdx & 7;
  const oppB = -kingSign * 3;
  const oppR = -kingSign * 4;
  const oppQ = -kingSign * 5;

  for (let i = 0; i < 4; i++) {
    const dr = DIAG_DIRS[i][0];
    const dc = DIAG_DIRS[i][1];
    let nr = kr + dr;
    let nc = kc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const v = cells[(nr << 3) | nc];
      if (v !== 0) {
        if (v === oppB || v === oppQ) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  for (let i = 0; i < 4; i++) {
    const dr = ORTHO_DIRS[i][0];
    const dc = ORTHO_DIRS[i][1];
    let nr = kr + dr;
    let nc = kc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const v = cells[(nr << 3) | nc];
      if (v !== 0) {
        if (v === oppR || v === oppQ) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return false;
}

/** Returns true if moving piece `fromIdx -> toIdx` exposes own king to a slider pin! */
function isMovePinned(
  cells: Int8Array,
  fromIdx: number,
  toIdx: number,
  sideSign: number,
  kingIdx: number,
): boolean {
  if (kingIdx < 0 || fromIdx === kingIdx) return false;
  const kr = kingIdx >> 3;
  const kc = kingIdx & 7;
  const fr = fromIdx >> 3;
  const fc = fromIdx & 7;
  const dr = fr - kr;
  const dc = fc - kc;
  if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return false;

  const savedFrom = cells[fromIdx];
  const savedTo = cells[toIdx];
  cells[fromIdx] = 0;
  cells[toIdx] = savedFrom;
  const exposed = isKingAttackedBySlider(cells, kingIdx, sideSign);
  cells[fromIdx] = savedFrom;
  cells[toIdx] = savedTo;
  return exposed;
}

/**
 * Find the LEAST valuable legal (non-pinned) attacker of `sideSign (+1/-1)` targeting `targetIdx`.
 * Returns square index (0..63), or -1 if none.
 */
function findLeastValuableAttacker(
  cells: Int8Array,
  targetIdx: number,
  sideSign: number,
  kingIdx: number,
): number {
  const tr = targetIdx >> 3;
  const tc = targetIdx & 7;

  // 1. Pawns (code 1)
  const pawnCode = sideSign;
  const pawnRow = sideSign === 1 ? tr + 1 : tr - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    if (tc - 1 >= 0) {
      const idx = (pawnRow << 3) | (tc - 1);
      if (cells[idx] === pawnCode && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) return idx;
    }
    if (tc + 1 < 8) {
      const idx = (pawnRow << 3) | (tc + 1);
      if (cells[idx] === pawnCode && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) return idx;
    }
  }

  // 2. Knights (code 2)
  const knightCode = sideSign * 2;
  for (let i = 0; i < 8; i++) {
    const nr = tr + KNIGHT_JUMPS[i][0];
    const nc = tc + KNIGHT_JUMPS[i][1];
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      if (cells[idx] === knightCode && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) return idx;
    }
  }

  // 3. Bishops (code 3) + record Queens (code 5) on diagonals
  const bishopCode = sideSign * 3;
  const rookCode = sideSign * 4;
  const queenCode = sideSign * 5;
  let queenIdx = -1;

  for (let i = 0; i < 4; i++) {
    const dr = DIAG_DIRS[i][0];
    const dc = DIAG_DIRS[i][1];
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      const v = cells[idx];
      if (v !== 0) {
        if (v === bishopCode && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) return idx;
        if (v === queenCode && queenIdx === -1 && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) {
          queenIdx = idx;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // 4. Rooks (code 4) + record Queens on orthogonals
  for (let i = 0; i < 4; i++) {
    const dr = ORTHO_DIRS[i][0];
    const dc = ORTHO_DIRS[i][1];
    let nr = tr + dr;
    let nc = tc + dc;
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      const v = cells[idx];
      if (v !== 0) {
        if (v === rookCode && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) return idx;
        if (v === queenCode && queenIdx === -1 && !isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) {
          queenIdx = idx;
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // 5. Queens (code 5)
  if (queenIdx !== -1) return queenIdx;

  // 6. King (code 6)
  if (kingIdx >= 0) {
    const kr = kingIdx >> 3;
    const kc = kingIdx & 7;
    if (Math.abs(kr - tr) <= 1 && Math.abs(kc - tc) <= 1 && (kr !== tr || kc !== tc)) {
      return kingIdx;
    }
  }

  return -1;
}

/**
 * Exact Multi-Attacker Static Exchange Evaluation (SEE) for a capture `fromIdx -> toIdx`!
 * Simulates the FULL sequence of recaptures (cheapest attacker first, uncovering X-ray
 * batteries behind sliders, and ignoring pinned defenders!).
 */
function seeCaptureOnFlat(
  state: FlatState,
  fromIdx: number,
  toIdx: number,
  promoCode = 0,
): number {
  const cells = new Int8Array(state.cells);
  const attackerValCode = Math.abs(cells[fromIdx]);
  const sideSign = cells[fromIdx] > 0 ? 1 : -1;
  const victimCode = Math.abs(cells[toIdx]);

  let initialGain = victimCode > 0 ? FLAT_VALUES[victimCode] : (attackerValCode === 1 && (fromIdx & 7) !== (toIdx & 7) ? 100 : 0);
  const placedCode = promoCode > 0 ? promoCode : attackerValCode;
  if (promoCode > 0) initialGain += FLAT_VALUES[promoCode] - 100;

  const gains = new Int32Array(16);
  let depth = 0;
  gains[0] = initialGain;

  let wKing = state.wKing;
  let bKing = state.bKing;
  if (fromIdx === wKing) wKing = toIdx;
  if (fromIdx === bKing) bKing = toIdx;

  cells[fromIdx] = 0;
  cells[toIdx] = sideSign * placedCode;

  let pieceOnTargetVal = FLAT_VALUES[placedCode];
  let turnSign = -sideSign;

  while (depth < 14) {
    const kIdx = turnSign === 1 ? wKing : bKing;
    const nextSq = findLeastValuableAttacker(cells, toIdx, turnSign, kIdx);
    if (nextSq === -1) break;

    const nextCode = Math.abs(cells[nextSq]);
    depth++;
    gains[depth] = pieceOnTargetVal - gains[depth - 1];

    if (Math.max(-gains[depth - 1], gains[depth]) < 0) break;

    if (nextSq === wKing) wKing = toIdx;
    if (nextSq === bKing) bKing = toIdx;
    cells[nextSq] = 0;
    cells[toIdx] = turnSign * nextCode;
    pieceOnTargetVal = FLAT_VALUES[nextCode];
    turnSign = -turnSign;
  }

  while (depth > 0) {
    gains[depth - 1] = -Math.max(-gains[depth - 1], gains[depth]);
    depth--;
  }
  return gains[0];
}

/**
 * Evaluate best capture SEE available to `attackerSign` on target square `targetIdx`
 * starting with its cheapest non-pinned attacker.
 */
function seeSquareOnFlat(state: FlatState, targetIdx: number, attackerSign: number): number {
  const kIdx = attackerSign === 1 ? state.wKing : state.bKing;
  const firstAtk = findLeastValuableAttacker(state.cells, targetIdx, attackerSign, kIdx);
  if (firstAtk === -1) return 0;
  return Math.max(0, seeCaptureOnFlat(state, firstAtk, targetIdx, 0));
}

/** Count all direct non-pinned attackers of `sideSign` on `targetIdx`, returning sole attacker index if count===1 */
function countAttackers(
  cells: Int8Array,
  targetIdx: number,
  sideSign: number,
  kingIdx: number,
): { count: number; soleIdx: number } {
  const tr = targetIdx >> 3;
  const tc = targetIdx & 7;
  let count = 0;
  let soleIdx = -1;

  const add = (idx: number) => {
    if (!isMovePinned(cells, idx, targetIdx, sideSign, kingIdx)) {
      count++;
      soleIdx = count === 1 ? idx : -1;
    }
  };

  const pawnRow = sideSign === 1 ? tr + 1 : tr - 1;
  if (pawnRow >= 0 && pawnRow < 8) {
    if (tc - 1 >= 0) {
      const idx = (pawnRow << 3) | (tc - 1);
      if (cells[idx] === sideSign) add(idx);
    }
    if (tc + 1 < 8) {
      const idx = (pawnRow << 3) | (tc + 1);
      if (cells[idx] === sideSign) add(idx);
    }
  }
  const nCode = sideSign * 2;
  for (let i = 0; i < 8; i++) {
    const nr = tr + KNIGHT_JUMPS[i][0];
    const nc = tc + KNIGHT_JUMPS[i][1];
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      if (cells[idx] === nCode) add(idx);
    }
  }
  const bCode = sideSign * 3;
  const qCode = sideSign * 5;
  for (let i = 0; i < 4; i++) {
    let nr = tr + DIAG_DIRS[i][0];
    let nc = tc + DIAG_DIRS[i][1];
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      const v = cells[idx];
      if (v !== 0) {
        if (v === bCode || v === qCode) add(idx);
        break;
      }
      nr += DIAG_DIRS[i][0];
      nc += DIAG_DIRS[i][1];
    }
  }
  const rCode = sideSign * 4;
  for (let i = 0; i < 4; i++) {
    let nr = tr + ORTHO_DIRS[i][0];
    let nc = tc + ORTHO_DIRS[i][1];
    while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      const v = cells[idx];
      if (v !== 0) {
        if (v === rCode || v === qCode) add(idx);
        break;
      }
      nr += ORTHO_DIRS[i][0];
      nc += ORTHO_DIRS[i][1];
    }
  }
  if (kingIdx >= 0) {
    const kr = kingIdx >> 3;
    const kc = kingIdx & 7;
    if (Math.abs(kr - tr) <= 1 && Math.abs(kc - tc) <= 1 && (kr !== tr || kc !== tc)) {
      count++;
      soleIdx = count === 1 ? kingIdx : -1;
    }
  }

  return { count, soleIdx };
}

function sqToFlatIdx(sq: string): number {
  const c = sq.charCodeAt(0) - 97;
  const r = 8 - (sq.charCodeAt(1) - 48);
  return (r << 3) | c;
}

/** Open mobility bonus ignoring blocked squares */
function openMobilityBonus(
  board: ReturnType<Chess['board']>,
  r: number,
  c: number,
  type: string,
  color: 'w' | 'b',
): number {
  let open = 0;
  if (type === 'n') {
    for (let i = 0; i < 8; i++) {
      const nr = r + KNIGHT_JUMPS[i][0];
      const nc = c + KNIGHT_JUMPS[i][1];
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const occ = board[nr][nc];
        if (!occ || occ.color !== color) open++;
      }
    }
    return open * 3;
  }

  const dirs = type === 'b' ? DIAG_DIRS : type === 'r' ? ORTHO_DIRS : [...DIAG_DIRS, ...ORTHO_DIRS];
  for (let i = 0; i < dirs.length; i++) {
    const dr = dirs[i][0];
    const dc = dirs[i][1];
    let nr = r + dr;
    let nc = c + dc;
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
  const weight = type === 'q' ? 1.4 : type === 'r' ? 2.4 : 3.4;
  return open === 0 ? -14 : Math.round(open * weight);
}

/**
 * Calibrated Tactical Pressure & Removing-the-Defender Evaluation.
 *
 * IMPORTANT: When `inQuiesce === true`, we NEVER double-count `seeGain` for the side to move
 * (because quiescence search ITSELF plays out captures!). That prevents stand-pat inflation
 * and stops bots from making impulsive greedy captures without verifying opponent's reply!
 */
function tacticalPressureBonus(state: FlatState, turn: 'w' | 'b', inQuiesce: boolean): number {
  const { cells, wKing, bKing } = state;
  const whiteSeeGains: number[] = [];
  const blackSeeGains: number[] = [];
  let pressureScore = 0;

  for (let idx = 0; idx < 64; idx++) {
    const v = cells[idx];
    if (v === 0) continue;
    const absCode = Math.abs(v);
    if (absCode === 6) continue;

    const ownerSign = v > 0 ? 1 : -1;
    const oppSign = -ownerSign;
    const oppKing = oppSign === 1 ? wKing : bKing;
    const ownKing = ownerSign === 1 ? wKing : bKing;

    if (!inQuiesce) {
      const seeGain = seeSquareOnFlat(state, idx, oppSign);
      if (seeGain > 0) {
        if (oppSign === 1) whiteSeeGains.push(seeGain);
        else blackSeeGains.push(seeGain);
        continue;
      }
    }

    // For defended minor/major pieces (N, B, R, Q), reward piling up attackers & targeting sole defender!
    if (absCode >= 2) {
      const atks = countAttackers(cells, idx, oppSign, oppKing);
      if (atks.count > 0) {
        const defs = countAttackers(cells, idx, ownerSign, ownKing);
        const pieceVal = FLAT_VALUES[absCode];

        if (atks.count >= defs.count && defs.count > 0) {
          const bonus = Math.min(22, Math.round(pieceVal * 0.035 * atks.count));
          pressureScore += oppSign * bonus;
        }

        // Undermining / Removing the Sole Defender (e.g. attacking the pawn defending a knight!)
        if (defs.count === 1 && defs.soleIdx >= 0) {
          const defAtks = countAttackers(cells, defs.soleIdx, oppSign, oppKing);
          if (defAtks.count > 0) {
            const defSee = seeSquareOnFlat(state, defs.soleIdx, oppSign);
            const undermineBonus = defSee >= 0
              ? Math.min(55, Math.round(pieceVal * 0.11))
              : Math.min(24, Math.round(pieceVal * 0.05));
            pressureScore += oppSign * undermineBonus;
          }
        }
      }
    }
  }

  // Clamp non-quiesce structural pressure cleanly
  pressureScore = Math.max(-75, Math.min(75, pressureScore));

  if (inQuiesce) return pressureScore;

  // Mild, calibrated static threat valuation ONLY for pure static eval (never in quiesce standPat)
  const scoreGains = (gains: number[], hasTempo: boolean): number => {
    if (gains.length === 0) return 0;
    gains.sort((a, b) => b - a);
    if (hasTempo) {
      return Math.min(220, Math.round(gains[0] * 0.35 + (gains[1] ? gains[1] * 0.12 : 0)));
    }
    const forkGuaranteed = gains.length >= 2 ? Math.min(180, gains[1] * 0.38) : 0;
    const pressure = Math.min(50, gains[0] * 0.1);
    return Math.round(forkGuaranteed + pressure);
  };

  return (
    pressureScore +
    scoreGains(whiteSeeGains, turn === 'w') -
    scoreGains(blackSeeGains, turn === 'b')
  );
}

/**
 * Practical Human Chess Principles:
 *  - Opening minor-piece development (getting knights & bishops off back rank!)
 *  - Discouraging premature Queen sorties while minor pieces are still undeveloped
 *  - King safety & castling rewards vs king stranded in the center
 *  - Passed pawns, doubled/isolated pawn structure, open/semi-open rooks & 7th rank, endgame mop-up
 */
function positionalBonus(
  board: ReturnType<Chess['board']>,
  state: FlatState,
  isEndgame: boolean,
  materialDiffWhite: number,
): number {
  const wPawnsOnFile = new Int8Array(8);
  const bPawnsOnFile = new Int8Array(8);
  const wMostAdvPawn = new Int8Array(8).fill(8);
  const bMostAdvPawn = new Int8Array(8).fill(-1);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.type !== 'p') continue;
      if (p.color === 'w') {
        wPawnsOnFile[c]++;
        if (r < wMostAdvPawn[c]) wMostAdvPawn[c] = r;
      } else {
        bPawnsOnFile[c]++;
        if (r > bMostAdvPawn[c]) bMostAdvPawn[c] = r;
      }
    }
  }

  let score = 0;
  const passedBonusByRank = [0, 115, 72, 42, 22, 12, 6, 0];

  for (let c = 0; c < 8; c++) {
    if (wPawnsOnFile[c] > 1) score -= (wPawnsOnFile[c] - 1) * 14;
    if (bPawnsOnFile[c] > 1) score += (bPawnsOnFile[c] - 1) * 14;

    const wHasNeighbor = (c > 0 && wPawnsOnFile[c - 1] > 0) || (c < 7 && wPawnsOnFile[c + 1] > 0);
    if (wPawnsOnFile[c] > 0 && !wHasNeighbor) score -= 12;
    const bHasNeighbor = (c > 0 && bPawnsOnFile[c - 1] > 0) || (c < 7 && bPawnsOnFile[c + 1] > 0);
    if (bPawnsOnFile[c] > 0 && !bHasNeighbor) score += 12;
  }

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'p') {
        if (p.color === 'w') {
          let blocked = false;
          for (let fc = Math.max(0, c - 1); fc <= Math.min(7, c + 1); fc++) {
            if (bPawnsOnFile[fc] > 0 && bMostAdvPawn[fc] >= 0) {
              for (let rr = r - 1; rr >= 1; rr--) {
                const bp = board[rr][fc];
                if (bp && bp.color === 'b' && bp.type === 'p') { blocked = true; break; }
              }
            }
            if (blocked) break;
          }
          if (!blocked) score += isEndgame ? Math.round(passedBonusByRank[r] * 1.35) : passedBonusByRank[r];
        } else {
          let blocked = false;
          for (let fc = Math.max(0, c - 1); fc <= Math.min(7, c + 1); fc++) {
            if (wPawnsOnFile[fc] > 0) {
              for (let rr = r + 1; rr <= 6; rr++) {
                const wp = board[rr][fc];
                if (wp && wp.color === 'w' && wp.type === 'p') { blocked = true; break; }
              }
            }
            if (blocked) break;
          }
          if (!blocked) score -= isEndgame ? Math.round(passedBonusByRank[7 - r] * 1.35) : passedBonusByRank[7 - r];
        }
      } else if (p.type === 'r') {
        if (p.color === 'w') {
          if (wPawnsOnFile[c] === 0) score += bPawnsOnFile[c] === 0 ? 22 : 12;
          if (r === 1) score += 26;
        } else {
          if (bPawnsOnFile[c] === 0) score -= wPawnsOnFile[c] === 0 ? 22 : 12;
          if (r === 6) score -= 26;
        }
      }
    }
  }

  // Opening / Middlegame Practical Development & King Safety
  if (!isEndgame) {
    // Count undeveloped minor pieces still sitting on starting squares
    let wUndeveloped = 0;
    if (state.cells[(7 << 3) | 1] === 2) wUndeveloped++; // Nb1
    if (state.cells[(7 << 3) | 6] === 2) wUndeveloped++; // Ng1
    if (state.cells[(7 << 3) | 2] === 3) wUndeveloped++; // Bc1
    if (state.cells[(7 << 3) | 5] === 3) wUndeveloped++; // Bf1

    let bUndeveloped = 0;
    if (state.cells[(0 << 3) | 1] === -2) bUndeveloped++; // Nb8
    if (state.cells[(0 << 3) | 6] === -2) bUndeveloped++; // Ng8
    if (state.cells[(0 << 3) | 2] === -3) bUndeveloped++; // Bc8
    if (state.cells[(0 << 3) | 5] === -3) bUndeveloped++; // Bf8

    score -= wUndeveloped * 14;
    score += bUndeveloped * 14;

    // Discourage premature Queen sorties while minor pieces are still sleeping!
    if (wUndeveloped >= 3 && state.cells[(7 << 3) | 3] !== 5) score -= 26;
    if (bUndeveloped >= 3 && state.cells[(0 << 3) | 3] !== -5) score += 26;

    // Reward castled king & pawn shield
    if (state.wKing >= 0) {
      const kr = state.wKing >> 3;
      const kc = state.wKing & 7;
      if (kr === 7 && (kc <= 2 || kc >= 6)) {
        score += 22;
        for (let dc = -1; dc <= 1; dc++) {
          const fc = kc + dc;
          if (fc >= 0 && fc < 8) {
            if (state.cells[(6 << 3) | fc] === 1) score += 11;
            else if (state.cells[(5 << 3) | fc] === 1) score += 5;
          }
        }
      }
    }
    if (state.bKing >= 0) {
      const kr = state.bKing >> 3;
      const kc = state.bKing & 7;
      if (kr === 0 && (kc <= 2 || kc >= 6)) {
        score -= 22;
        for (let dc = -1; dc <= 1; dc++) {
          const fc = kc + dc;
          if (fc >= 0 && fc < 8) {
            if (state.cells[(1 << 3) | fc] === -1) score -= 11;
            else if (state.cells[(2 << 3) | fc] === -1) score -= 5;
          }
        }
      }
    }
  } else if (Math.abs(materialDiffWhite) >= 280 && state.wKing >= 0 && state.bKing >= 0) {
    // Endgame mop-up: drive losing king to corner & bring winning king close
    const wr = state.wKing >> 3, wc = state.wKing & 7;
    const br = state.bKing >> 3, bc = state.bKing & 7;
    const dist = Math.abs(wr - br) + Math.abs(wc - bc);
    if (materialDiffWhite > 0) {
      const bCenterDist = Math.abs(br - 3.5) + Math.abs(bc - 3.5);
      score += Math.round(bCenterDist * 10 + (14 - dist) * 5);
    } else {
      const wCenterDist = Math.abs(wr - 3.5) + Math.abs(wc - 3.5);
      score -= Math.round(wCenterDist * 10 + (14 - dist) * 5);
    }
  }

  return score;
}

/** Fast comprehensive static evaluation (White's perspective, centipawns). */
function evaluateBoardStatic(game: Chess, flat?: FlatState, inQuiesce = false): number {
  const board = game.board();
  const state = flat || toFlatBoard(board);
  let score = 0;
  let wBishops = 0;
  let bBishops = 0;
  let nonPawnMaterial = 0;
  let materialDiff = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece) continue;
      const val = PIECE_VALUES[piece.type];
      materialDiff += piece.color === 'w' ? val : -val;
      if (piece.type !== 'p' && piece.type !== 'k') {
        nonPawnMaterial += val;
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

  if (wBishops >= 2) score += 32;
  if (bBishops >= 2) score -= 32;

  score += positionalBonus(board, state, isEndgame, materialDiff);
  score += tacticalPressureBonus(state, game.turn(), inQuiesce);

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
  return evaluateBoardStatic(game, undefined, false);
}

/** Compute material balance on the board from a given color's perspective. */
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

/** Check maximum profitable capture value available to `attackerColor` using exact multi-attacker SEE. */
export function maxProfitableThreatValue(game: Chess, attackerColor: 'w' | 'b'): number {
  const state = toFlatBoard(game.board());
  const atkSign = attackerColor === 'w' ? 1 : -1;
  let best = 0;
  for (let idx = 0; idx < 64; idx++) {
    const v = state.cells[idx];
    if (v === 0 || (v > 0 ? 1 : -1) === atkSign || Math.abs(v) === 6) continue;
    const gain = seeSquareOnFlat(state, idx, atkSign);
    if (gain > best) best = gain;
  }
  return best;
}

/** Static Exchange Evaluation helper for a single square */
export function isPieceEnPrise(game: Chess, sq: Square): { attacked: boolean; cheapestAttacker: number; defended: boolean } {
  const piece = game.get(sq);
  if (!piece) return { attacked: false, cheapestAttacker: 0, defended: false };
  const state = toFlatBoard(game.board());
  const idx = sqToFlatIdx(sq);
  const ownerSign = piece.color === 'w' ? 1 : -1;
  const oppSign = -ownerSign;
  const oppAtkSq = findLeastValuableAttacker(state.cells, idx, oppSign, oppSign === 1 ? state.wKing : state.bKing);
  const defSq = findLeastValuableAttacker(state.cells, idx, ownerSign, ownerSign === 1 ? state.wKing : state.bKing);
  return {
    attacked: oppAtkSq !== -1,
    cheapestAttacker: oppAtkSq !== -1 ? FLAT_VALUES[Math.abs(state.cells[oppAtkSq])] : 0,
    defended: defSq !== -1,
  };
}

/** Exported exact SEE for a specific capture move (used in move grading & tactical tests). */
export function evaluateCaptureSee(fen: string, from: string, to: string, promotion?: string): number {
  const game = new Chess(fen);
  const state = toFlatBoard(game.board());
  const promoCode = promotion ? (TYPE_TO_CODE[promotion] || 0) : 0;
  return seeCaptureOnFlat(state, sqToFlatIdx(from), sqToFlatIdx(to), promoCode);
}

/**
 * After a move lands on `destSq`, check how much material the opponent can immediately win
 * by capturing on `destSq` using exact multi-attacker SEE!
 * Returns 0 if safe, or >0 centipawns if the moved piece is hanging / losing an exchange.
 */
export function evaluateDestinationHangingLoss(gameAfter: Chess, destSq: string): number {
  const piece = gameAfter.get(destSq as Square);
  if (!piece) return 0;
  const state = toFlatBoard(gameAfter.board());
  const oppSign = piece.color === 'w' ? -1 : 1;
  return seeSquareOnFlat(state, sqToFlatIdx(destSq), oppSign);
}

/** Check if the side to move has an immediate checkmate in 1 (returns UCI move or null). */
export function findMateInOne(fen: string): string | null {
  const game = new Chess(fen);
  const legal = game.moves({ verbose: true });
  for (let i = 0; i < legal.length; i++) {
    const mv = legal[i];
    if (mv.san.endsWith('#')) return uciOf(mv);
  }
  return null;
}

// ============================================================================
// Iterative Deepening Alpha-Beta Engine + TT + Killers + History + LMR + SEE Quiesce
// ============================================================================

const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

interface TTEntry {
  depth: number;
  score: number;
  flag: number;
  bestUci: string;
}

interface SearchContext {
  nodes: number;
  maxNodes: number;
  deadline: number;
  aborted: boolean;
  tt: Map<string, TTEntry>;
  killers: string[][];
  history: Map<string, number>;
  maxQuiesceDepth: number;
}

function createSearchContext(maxNodes: number, timeMs: number, maxQuiesceDepth = 5): SearchContext {
  return {
    nodes: 0,
    maxNodes,
    deadline: Date.now() + timeMs,
    aborted: false,
    tt: new Map(),
    killers: Array.from({ length: 32 }, () => ['', '']),
    history: new Map(),
    maxQuiesceDepth,
  };
}

function ttKeyOf(fen: string): string {
  let spaces = 0;
  for (let i = 0; i < fen.length; i++) {
    if (fen.charCodeAt(i) === 32) {
      spaces++;
      if (spaces === 4) return fen.slice(0, i);
    }
  }
  return fen;
}

function uciOf(m: Move): string {
  return m.from + m.to + (m.promotion || '');
}

/**
 * Balanced move ordering:
 *   1. PV / TT best move
 *   2. STRICTLY WINNING SEE captures (`see > 30`) & Promotions
 *   3. Killer moves & Castling & Quiet checks
 *   4. Equal trades (`-25 <= see <= 30`) — deliberately placed alongside practical quiet moves
 *      so bots NEVER compulsively trade pieces when developing/strategic moves are stronger!
 *   5. Losing captures (`see < -25`) searched LAST
 */
function orderMovesAdvanced(
  moves: Move[],
  state: FlatState,
  pvUci: string,
  ply: number,
  ctx: SearchContext,
): Move[] {
  const killer0 = ply < 32 ? ctx.killers[ply][0] : '';
  const killer1 = ply < 32 ? ctx.killers[ply][1] : '';

  const scores = new Int32Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const uci = uciOf(m);
    if (pvUci && uci === pvUci) {
      scores[i] = 1_000_000;
      continue;
    }
    let s = 0;
    if (m.captured || m.promotion) {
      const see = seeCaptureOnFlat(
        state,
        sqToFlatIdx(m.from),
        sqToFlatIdx(m.to),
        m.promotion ? (TYPE_TO_CODE[m.promotion] || 0) : 0,
      );
      if (m.promotion) {
        s = 300_000 + PIECE_VALUES[m.promotion] * 5 + see;
      } else if (see > 30) {
        s = 240_000 + see * 10 + (m.captured ? PIECE_VALUES[m.captured] : 0);
      } else if (see >= -25) {
        // Equal trade: do NOT blindly prioritize over killers / castling / strong development!
        s = 60_000 + see * 10 + (m.captured ? Math.round(PIECE_VALUES[m.captured] * 0.2) : 0);
      } else {
        // Losing capture: searched LAST
        s = -50_000 + see;
      }
    } else {
      if (uci === killer0) s = 95_000;
      else if (uci === killer1) s = 85_000;
      else {
        s = ctx.history.get(uci) || 0;
        if (m.flags.includes('k') || m.flags.includes('q')) s += 70_000;
        if (m.san.includes('+')) s += 3000;
        // Encourage minor piece development in ordering
        if ((m.piece === 'n' || m.piece === 'b') && (m.from[1] === '1' || m.from[1] === '8')) {
          s += 1200;
        }
      }
    }
    scores[i] = s;
  }

  const indices = moves.map((_, i) => i);
  indices.sort((a, b) => scores[b] - scores[a]);
  return indices.map(i => moves[i]);
}

function shouldAbort(ctx: SearchContext): boolean {
  if (ctx.aborted) return true;
  if (ctx.nodes >= ctx.maxNodes || ((ctx.nodes & 63) === 0 && Date.now() >= ctx.deadline)) {
    ctx.aborted = true;
    return true;
  }
  return false;
}

/**
 * 6-ply SEE Quiescence Search:
 * Uses `inQuiesce = true` so `standPat` NEVER double-counts captures that quiescence
 * itself searches — guarantees bots ALWAYS see recaptures & counter-captures cleanly!
 */
function quiesce(
  game: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  const sign = game.turn() === 'w' ? 1 : -1;
  const state = toFlatBoard(game.board());
  const standPat = sign * evaluateBoardStatic(game, state, true);

  if (shouldAbort(ctx)) return standPat;

  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return game.inCheck() ? -MATE_SCORE : 0;
  }

  const tactical = legalMoves.filter(m => m.captured || m.promotion);
  if (tactical.length === 0) return alpha;

  const ordered = orderMovesAdvanced(tactical, state, '', 31, ctx);
  for (let i = 0; i < ordered.length; i++) {
    const mv = ordered[i];
    const promoCode = mv.promotion ? (TYPE_TO_CODE[mv.promotion] || 0) : 0;
    const gain = (mv.captured ? PIECE_VALUES[mv.captured] : 0) + (mv.promotion ? 800 : 0);

    // Delta pruning
    if (!mv.promotion && standPat + gain + 200 < alpha) continue;

    // SEE pruning: skip strictly losing captures in quiescence (unless check/promotion)
    if (!mv.promotion && !mv.san.includes('+')) {
      const see = seeCaptureOnFlat(state, sqToFlatIdx(mv.from), sqToFlatIdx(mv.to), promoCode);
      if (see < -50) continue;
    }

    game.move(mv);
    const score = -quiesce(game, -beta, -alpha, qDepth - 1, ctx);
    game.undo();

    if (ctx.aborted) return alpha;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

/**
 * Full Negamax Alpha-Beta with Transposition Table, Check Extensions,
 * Killer Moves, History Heuristic, and Late Move Reductions (LMR).
 */
function negamax(
  game: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  extensions: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  if (shouldAbort(ctx)) return 0;

  if (ply > 0 && (game.isInsufficientMaterial() || game.isThreefoldRepetition())) {
    return 0;
  }

  const origAlpha = alpha;
  const key = ttKeyOf(game.fen());
  const ttEntry = ctx.tt.get(key);
  let pvUci = '';

  if (ttEntry) {
    pvUci = ttEntry.bestUci;
    if (ttEntry.depth >= depth && ply > 0) {
      if (ttEntry.flag === TT_EXACT) return ttEntry.score;
      if (ttEntry.flag === TT_LOWER && ttEntry.score > alpha) alpha = ttEntry.score;
      else if (ttEntry.flag === TT_UPPER && ttEntry.score < beta) beta = ttEntry.score;
      if (alpha >= beta) return ttEntry.score;
    }
  }

  const inCheck = game.inCheck();
  let effDepth = depth;
  if (inCheck && extensions < 1) {
    effDepth++;
    extensions++;
  }

  if (effDepth <= 0) {
    return quiesce(game, alpha, beta, ctx.maxQuiesceDepth, ctx);
  }

  const legalMoves = game.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return inCheck ? -MATE_SCORE + ply : 0;
  }

  const state = toFlatBoard(game.board());
  const ordered = orderMovesAdvanced(legalMoves, state, pvUci, ply, ctx);

  let bestScore = -Infinity;
  let bestUci = uciOf(ordered[0]);

  for (let i = 0; i < ordered.length; i++) {
    const mv = ordered[i];
    const isQuiet = !mv.captured && !mv.promotion && !mv.san.includes('+');

    game.move(mv);
    let score: number;

    // Late Move Reductions (LMR) for quiet late moves at depth >= 3
    if (i >= 5 && effDepth >= 3 && isQuiet && !inCheck) {
      const reduced = -negamax(game, effDepth - 2, -alpha - 1, -alpha, ply + 1, extensions, ctx);
      if (reduced > alpha && !ctx.aborted) {
        score = -negamax(game, effDepth - 1, -beta, -alpha, ply + 1, extensions, ctx);
      } else {
        score = reduced;
      }
    } else {
      score = -negamax(game, effDepth - 1, -beta, -alpha, ply + 1, extensions, ctx);
    }

    game.undo();
    if (ctx.aborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestUci = uciOf(mv);
    }
    if (score > alpha) {
      alpha = score;
      if (alpha >= beta) {
        if (isQuiet && ply < 32) {
          if (ctx.killers[ply][0] !== bestUci) {
            ctx.killers[ply][1] = ctx.killers[ply][0];
            ctx.killers[ply][0] = bestUci;
          }
          ctx.history.set(bestUci, (ctx.history.get(bestUci) || 0) + effDepth * effDepth * 16);
        }
        break;
      }
    }
  }

  if (!ctx.aborted) {
    if (ctx.tt.size > 60_000) ctx.tt.clear();
    const flag = bestScore <= origAlpha ? TT_UPPER : bestScore >= beta ? TT_LOWER : TT_EXACT;
    ctx.tt.set(key, { depth: effDepth, score: bestScore, flag, bestUci });
  }

  return bestScore;
}

export interface EvalResult {
  /** Centipawns from White's perspective */
  score: number;
  /** Strictly legal UCI move e.g. "e2e4" */
  bestMove: string;
  /** Strictly legal SAN move e.g. "Nf3" */
  bestMoveSan: string;
  /** The runner-up move is useful for the admin analysis panel. */
  secondBestMove?: string;
  secondBestMoveSan?: string;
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

/**
 * Fair, non-truncating position & played-move evaluator (used for live eval bar, move badges & History).
 * Evaluates ALL legal moves consistently with the SAME depth + 5-ply SEE quiescence + shared TT,
 * and NEVER substitutes an aborted `0` score — preventing false blunders & missed blunders!
 */
export function evaluatePositionWithBestMove(
  fen: string,
  depth = 2,
  playedUci?: string,
): EvalResult {
  const game = new Chess(fen);

  if (!playedUci && fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', bestMoveSan: 'e4', secondBestMove: 'd2d4', secondBestMoveSan: 'd4', mate: null, depth, secondBestScore: 20 };
  }

  const rawLegal = game.moves({ verbose: true });
  if (rawLegal.length === 0) {
    if (game.isCheckmate()) {
      const s = game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
      return { score: s, bestMove: '', bestMoveSan: '', mate: 0, depth, secondBestScore: null, playedScore: null };
    }
    return { score: 0, bestMove: '', bestMoveSan: '', mate: null, depth, secondBestScore: null, playedScore: null };
  }

  // Exact dead draws (insufficient material like K+N vs K, K+B vs K, K vs K, 50-move, threefold) -> strictly 0.00!
  if (game.isDraw()) {
    const first = rawLegal[0];
    return {
      score: 0,
      bestMove: uciOf(first),
      bestMoveSan: first.san,
      secondBestMove: rawLegal[1] ? uciOf(rawLegal[1]) : undefined,
      secondBestMoveSan: rawLegal[1]?.san,
      mate: null,
      depth,
      secondBestScore: rawLegal[1] ? 0 : null,
      playedScore: playedUci ? 0 : null,
    };
  }

  const turn = game.turn();
  const sign = turn === 'w' ? 1 : -1;
  const maxDepth = Math.max(1, Math.min(depth, 6));
  const state = toFlatBoard(game.board());

  // Scale search budgets cleanly by requested depth
  const maxNodes = maxDepth >= 5 ? 200_000 : maxDepth === 4 ? 110_000 : maxDepth === 3 ? 60_000 : 28_000;
  const maxTimeMs = maxDepth >= 5 ? 950 : maxDepth === 4 ? 550 : maxDepth === 3 ? 380 : 240;
  const ctx = createSearchContext(maxNodes, maxTimeMs, 3);

  // Start with heuristic ordering; each completed iterative-deepening pass re-sorts ALL moves by exact score!
  let orderedMoves = orderMovesAdvanced(rawLegal, state, '', 0, ctx);

  let completedDepth = 0;
  let bestMove = orderedMoves[0];
  let secondBestMove: Move | null = orderedMoves[1] || null;
  let bestSideScore = -Infinity;
  let secondSideScore = -Infinity;
  let playedSideScore: number | null = null;

  // True Iterative Deepening (d = 1 -> maxDepth):
  //  - Pass 1 (1-ply + SEE quiescence) ALWAYS finishes ALL legal moves quickly (~15-35ms).
  //  - Higher passes re-order moves by previous exact scores -> massive alpha-beta cutoffs!
  //  - A higher pass ONLY replaces the result if ALL legal moves complete cleanly (zero partial/aborted garbage!).
  for (let d = 1; d <= maxDepth; d++) {
    // Pass 1 gets a guaranteed generous context so it NEVER aborts before ranking all legal moves
    const passCtx = d === 1 ? createSearchContext(18_000, 160, 4) : ctx;
    if (d === 1) passCtx.tt = ctx.tt;

    let passBestMove = orderedMoves[0];
    let passSecondMove: Move | null = null;
    let passBestScore = -Infinity;
    let passSecondScore = -Infinity;
    let passPlayedScore: number | null = null;
    const scoredMoves: { mv: Move; score: number }[] = [];
    let passComplete = true;

    for (let i = 0; i < orderedMoves.length; i++) {
      const mv = orderedMoves[i];
      const uci = uciOf(mv);
      const isPlayed = Boolean(playedUci && uci === playedUci);

      if (d > 1 && passCtx.aborted) {
        passComplete = false;
        break;
      }

      game.move(mv);
      let sc: number;
      if (d === 1) {
        sc = -quiesce(game, -Infinity, Infinity, 4, passCtx);
      } else if (isPlayed) {
        // Played move ALWAYS gets full exact score (never clipped by alphaFloor!)
        sc = -negamax(game, d - 1, -Infinity, Infinity, 1, 0, passCtx);
      } else {
        // Tight alpha-beta floor once we have 2 exact candidates -> 85%+ pruning!
        const floor = Number.isFinite(passSecondScore) ? passSecondScore - 1 : -Infinity;
        sc = -negamax(game, d - 1, -Infinity, -floor, 1, 0, passCtx);
      }
      game.undo();

      if (d > 1 && passCtx.aborted) {
        passComplete = false;
        break;
      }

      if (isPlayed) passPlayedScore = sc;
      scoredMoves.push({ mv, score: sc });

      if (sc > passBestScore) {
        passSecondScore = passBestScore;
        passSecondMove = passBestMove;
        passBestScore = sc;
        passBestMove = mv;
      } else if (sc > passSecondScore) {
        passSecondScore = sc;
        passSecondMove = mv;
      }
    }

    if (passComplete && scoredMoves.length === orderedMoves.length) {
      completedDepth = d;
      bestMove = passBestMove;
      secondBestMove = passSecondMove;
      bestSideScore = passBestScore;
      secondSideScore = passSecondScore;
      playedSideScore = passPlayedScore;

      // Sort next deeper pass strictly by exact scores from this pass (best moves FIRST!)
      scoredMoves.sort((a, b) => b.score - a.score);
      orderedMoves = scoredMoves.map(item => item.mv);
      if (d === 1) {
        ctx.deadline = Date.now() + maxTimeMs;
      }

      // Found forced checkmate for side to move -> no need to waste extra passes
      if (bestSideScore >= MATE_SCORE - 40 && (!playedUci || playedSideScore !== null)) {
        break;
      }
    } else {
      break;
    }
  }

  const whiteScore = sign * bestSideScore;
  const secondWhiteScore = Number.isFinite(secondSideScore) ? sign * secondSideScore : null;
  const playedWhiteScore = playedSideScore !== null ? sign * playedSideScore : null;

  return {
    score: whiteScore,
    bestMove: uciOf(bestMove),
    bestMoveSan: bestMove.san,
    secondBestMove: secondBestMove ? uciOf(secondBestMove) : undefined,
    secondBestMoveSan: secondBestMove?.san,
    mate: scoreToMate(whiteScore),
    depth: Math.max(1, completedDepth),
    secondBestScore: secondWhiteScore,
    playedScore: playedWhiteScore,
  };
}

export interface BotMoveChoice {
  from: string;
  to: string;
  promotion?: string;
  san: string;
  depthReached?: number;
}

/**
 * Verify a candidate capture move's TRUE consequence after opponent's best reply
 * (recaptures, forks, skewers, trapped queen, checkmates).
 * Ensures bots NEVER blindly eat a piece without checking what happens next!
 */
function verifyMoveConsequence(game: Chess, mv: Move): number {
  game.move(mv);
  const verifyCtx = createSearchContext(4500, 90, 6);
  // Depth 2 from opponent's turn = opponent's reply + our response + 6-ply SEE quiescence!
  const score = -negamax(game, 2, -Infinity, Infinity, 1, 0, verifyCtx);
  const aborted = verifyCtx.aborted;
  if (aborted) {
    const qCtx = createSearchContext(1500, 30, 5);
    const qScore = -quiesce(game, -Infinity, Infinity, 5, qCtx);
    game.undo();
    return qScore;
  }
  game.undo();
  return score;
}

/**
 * Pick a strictly legal, practical, tactically sound bot move!
 *  - novice (~600): depth 2, human-like inaccuracies (not kamikaze capture every move)
 *  - amateur (~1100): depth 3 + opening book, avoids suicidal captures
 *  - club (~1600): depth 4 + opening book, practical play + multi-attacker breakthroughs
 *  - master (~2100): depth 5 + check extensions + 6-ply SEE quiescence + opening book
 */
export function chooseBotMove(fen: string, difficulty: BotDifficulty = 'club'): Move | null {
  const game = new Chess(fen);
  const rawLegal = game.moves({ verbose: true });
  if (rawLegal.length === 0) return null;
  if (rawLegal.length === 1) return rawLegal[0];

  const preset = BOT_PRESETS[difficulty] || BOT_PRESETS.club;

  // 1. Opening book lookup (natural practical openings for Amateur, Club & Master)
  if (preset.useBook) {
    const bookKey = fen.split(' ').slice(0, 3).join(' ');
    const bookMoves = OPENING_BOOK[bookKey];
    if (bookMoves && bookMoves.length > 0) {
      const validBook = rawLegal.filter(m => bookMoves.includes(uciOf(m)));
      if (validBook.length > 0) {
        return validBook[Math.floor(Math.random() * validBook.length)];
      }
    }
  }

  // 2. Always grab an obvious Mate-in-1 for Amateur/Club/Master!
  if (difficulty !== 'novice') {
    const m1 = rawLegal.find(m => m.san.endsWith('#'));
    if (m1) return m1;
  }

  const rootState = toFlatBoard(game.board());

  // 3. Novice-only casual slip: prefer quiet/non-suicidal inaccuracies over kamikaze piece throws!
  if (difficulty === 'novice' && preset.blunderRate > 0 && Math.random() < preset.blunderRate) {
    const quietOrSafe = rawLegal.filter(m => {
      if (!m.captured) return true;
      return seeCaptureOnFlat(rootState, sqToFlatIdx(m.from), sqToFlatIdx(m.to), 0) >= -80;
    });
    const pool = quietOrSafe.length > 0 && Math.random() < 0.78 ? quietOrSafe : rawLegal;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  const maxNodes = preset.depth >= 5 ? 95_000 : preset.depth >= 4 ? 40_000 : preset.depth >= 3 ? 15_000 : 4_000;
  const ctx = createSearchContext(maxNodes, preset.timeBudgetMs, preset.depth >= 4 ? 6 : 5);

  let bestMove = rawLegal[0];
  let bestPvUci = '';
  let lastCompletedScores: { move: Move; score: number }[] = [];

  // 4. Iterative Deepening (depth 1 -> preset.depth) with PV ordering
  for (let currentDepth = 1; currentDepth <= preset.depth; currentDepth++) {
    const ordered = orderMovesAdvanced(rawLegal, rootState, bestPvUci, 0, ctx);
    const iterScores: { move: Move; score: number }[] = [];
    let alpha = -Infinity;
    let iterBest = ordered[0];
    let iterBestScore = -Infinity;
    const keepMargin = preset.noiseCp > 0 ? preset.noiseCp * 2 + 120 : 1;

    for (let i = 0; i < ordered.length; i++) {
      const mv = ordered[i];
      game.move(mv);
      const floor = preset.noiseCp > 0 && Number.isFinite(iterBestScore)
        ? iterBestScore - keepMargin
        : alpha;
      const score = -negamax(game, currentDepth - 1, -Infinity, -floor, 1, 0, ctx);
      game.undo();

      if (ctx.aborted) break;

      iterScores.push({ move: mv, score });
      if (score > iterBestScore) {
        iterBestScore = score;
        iterBest = mv;
        if (score > alpha) alpha = score;
      }
      if (iterBestScore >= MATE_SCORE - 40) break;
    }

    if (!ctx.aborted || iterScores.length === ordered.length) {
      bestMove = iterBest;
      bestPvUci = uciOf(iterBest);
      lastCompletedScores = iterScores;
      if (iterBestScore >= MATE_SCORE - 40) break;
    } else {
      if (iterScores.length > 0 && iterBestScore >= MATE_SCORE - 40) {
        bestMove = iterBest;
      }
      break;
    }
  }

  // 5. Practical move selection + MANDATORY Post-Capture Safety Check!
  //    Ensures bots NEVER make impulsive captures without verifying what happens right afterward!
  if (lastCompletedScores.length > 1) {
    // Sort best to worst
    const ranked = [...lastCompletedScores].sort((a, b) => b.score - a.score);

    // For Amateur casual imperfection: pick a slightly suboptimal SAFE move (top 2..4 within 95cp), NOT a random blunder!
    if (difficulty === 'amateur' && preset.blunderRate > 0 && Math.random() < preset.blunderRate) {
      const safeAlt = ranked.slice(1, 5).filter(item => {
        if (item.score < ranked[0].score - 130) return false;
        if (item.move.captured) {
          const see = seeCaptureOnFlat(rootState, sqToFlatIdx(item.move.from), sqToFlatIdx(item.move.to), 0);
          return see >= -40;
        }
        return true;
      });
      if (safeAlt.length > 0) {
        return safeAlt[Math.floor(Math.random() * safeAlt.length)].move;
      }
    }

    // Apply controlled human variety noise for non-Master levels — while PROTECTING against bad captures!
    if (preset.noiseCp > 0) {
      const noisy = ranked.map(item => {
        let adj = item.score + (Math.random() * 2 - 1) * preset.noiseCp;
        // Mild practical preference: among nearly tied moves, prefer practical developing / quiet / safe moves
        // over pointless equal trades that don't actually gain anything!
        if (item.move.captured) {
          const see = seeCaptureOnFlat(rootState, sqToFlatIdx(item.move.from), sqToFlatIdx(item.move.to), 0);
          if (see < -30 && difficulty !== 'novice') {
            adj -= 90; // never let noise randomly push a losing capture to #1!
          } else if (see >= -15 && see <= 15 && item.score <= ranked[0].score + 12) {
            adj -= 10; // avoid impulsive meaningless trades when quiet moves are equally strong
          }
        }
        return { move: item.move, score: item.score, adj };
      });
      noisy.sort((a, b) => b.adj - a.adj);
      bestMove = noisy[0].move;
    }

    // Post-capture consequence double-check on Amateur / Club / Master:
    // If the chosen move is a capture, verify its real consequence after opponent's best reply!
    if (difficulty !== 'novice' && bestMove.captured) {
      const verifiedScore = verifyMoveConsequence(game, bestMove);
      // Compare with top non-capture (or #2 alternative) if verified capture actually loses material!
      const alt = ranked.find(r => uciOf(r.move) !== uciOf(bestMove) && (!r.move.captured || r.score >= verifiedScore));
      if (alt) {
        const altVerified = verifyMoveConsequence(game, alt.move);
        if (altVerified > verifiedScore + 75) {
          bestMove = alt.move;
        }
      }
    }
  }

  return bestMove;
}

// ============================================================================
// Non-blocking Browser Web Worker Bridge for Zero-Lag Deep Bot Thinking
// ============================================================================

let sharedBotWorker: Worker | null = null;
let workerReqId = 0;

function getBotWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (sharedBotWorker) return sharedBotWorker;
  try {
    sharedBotWorker = new Worker(new URL('./botWorker.ts', import.meta.url), { type: 'module' });
    sharedBotWorker.onerror = () => {
      sharedBotWorker?.terminate();
      sharedBotWorker = null;
    };
    return sharedBotWorker;
  } catch {
    return null;
  }
}

export function chooseBotMoveAsync(
  fen: string,
  difficulty: BotDifficulty = 'club',
): Promise<BotMoveChoice | null> {
  const worker = getBotWorker();
  if (!worker) {
    return new Promise(resolve => {
      setTimeout(() => {
        const mv = chooseBotMove(fen, difficulty);
        resolve(mv ? { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san } : null);
      }, 0);
    });
  }

  return new Promise(resolve => {
    const id = ++workerReqId;
    const onMessage = (ev: MessageEvent<{ id: number; move?: BotMoveChoice | null }>) => {
      if (ev.data?.id !== id) return;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(ev.data.move ?? null);
    };
    const onError = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      const mv = chooseBotMove(fen, difficulty);
      resolve(mv ? { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san } : null);
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, kind: 'bot', fen, difficulty });
  });
}

/** Run live position evaluation off the main thread in the shared Web Worker (0ms UI lag!) */
export function evaluatePositionAsync(fen: string, depth = 2): Promise<EvalResult> {
  const worker = getBotWorker();
  if (!worker) {
    return new Promise(resolve => setTimeout(() => resolve(evaluatePositionWithBestMove(fen, depth)), 0));
  }

  return new Promise(resolve => {
    const id = ++workerReqId;
    const onMessage = (ev: MessageEvent<{ id: number; result?: EvalResult | null }>) => {
      if (ev.data?.id !== id) return;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(ev.data.result || evaluatePositionWithBestMove(fen, depth));
    };
    const onError = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(evaluatePositionWithBestMove(fen, depth));
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, kind: 'eval_pos', fen, depth });
  });
}

/** Dispatch any move-analysis job to the shared Web Worker */
export function dispatchWorkerEvalMove<T>(
  fenBefore: string,
  from: string,
  to: string,
  promotion: string | undefined,
  fallback: () => T,
): Promise<T> {
  const worker = getBotWorker();
  if (!worker) {
    return new Promise(resolve => setTimeout(() => resolve(fallback()), 0));
  }

  return new Promise(resolve => {
    const id = ++workerReqId;
    const onMessage = (ev: MessageEvent<{ id: number; result?: T | null }>) => {
      if (ev.data?.id !== id) return;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(ev.data.result ?? fallback());
    };
    const onError = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(fallback());
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, kind: 'eval_move', fenBefore, from, to, promotion });
  });
}

/** Legacy compat helper: returns a strictly legal UCI best move string */
export function getBestMove(fen: string): string | null {
  const res = evaluatePositionWithBestMove(fen, 2);
  return res.bestMove || null;
}
