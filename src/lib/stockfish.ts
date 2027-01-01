import { Chess, type Move, type Square } from 'chess.js';
import { BOT_PRESETS } from './elo';
import type { BotDifficulty } from './types';

/**
 * Strictly-legal chess engine featuring:
 *  - Iterative Deepening Negamax + Alpha-Beta + Transposition Table
 *  - Killer Moves + History Heuristic + Late Move Reductions (LMR) + Check Extensions
 *  - Exact Multi-Attacker Static Exchange Evaluation (SEE) with Pin & X-ray Battery awareness
 *  - Removing-the-Defender / Overloading / Fork / Passed-Pawn / King-Safety / Endgame evaluation
 *  - Curated Opening Book for Club & Master bots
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
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

const PST_PAWN = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  12, 12, 22, 32, 32, 22, 12, 12,
   5,  5, 12, 27, 27, 12,  5,  5,
   0,  0,  6, 25, 25,  6,  0,  0,
   5, -4, -6,  4,  4, -6, -4,  5,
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
 * Curated opening book (normalized board+turn+castling FEN -> strong varied UCI moves).
 * Used by Club & Master bots so openings are solid, principled, and non-repetitive.
 */
const OPENING_BOOK: Record<string, string[]> = {
  // Start position
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
  // After 1.e4
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['c7c5', 'e7e5', 'e7e6', 'c7c6'],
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
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['f1b5', 'f1c4', 'd2d4'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 (Italian)
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['f8c5', 'g8f6'],
  // 1.e4 e5 2.Nf3 Nc6 3.Bb5 (Ruy Lopez)
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['a7a6', 'g8f6'],
  // 1.e4 c5 (Sicilian)
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3', 'c2c3'],
  // 1.e4 c5 2.Nf3
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['d7d6', 'b8c6', 'e7e6'],
  // 1.e4 e6 (French)
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'g1f3'],
  // 1.e4 e6 2.d4
  'rnbqkbnr/pppp1ppp/4p3/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq': ['d7d5'],
  // 1.e4 c6 (Caro-Kann)
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'b1c3'],
  // 1.e4 c6 2.d4
  'rnbqkbnr/pp1ppppp/2p5/8/3PP3/8/PPP2PPP/RNBQKBNR b KQkq': ['d7d5'],
  // 1.d4 d5
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  // 1.d4 d5 2.c4 (Queen's Gambit)
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'c7c6'],
  // 1.d4 Nf6
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  // 1.d4 Nf6 2.c4
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'g7g6'],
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
  // Quick geometry check: only pieces aligned orthogonally or diagonally with own king can be pinned!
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

  // 6. King (code 6) — legal only if square is not defended by opponent (SEE loop handles illegal king capture cleanly)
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
 *
 * Example: White Knight (320) on e5 defended by Pawn (100) on d4.
 *   - 1 attacker Rook (500) on e8 -> Rxe5 dxe5 => SEE = -180 (avoids blunder!).
 *   - 2 attackers Knight (320) + Rook (500) -> Nxe5 dxe5 Rxe5 => SEE = +100 (breaks through!).
 *   - Pinned pawn d4 -> pinned defender excluded => SEE = +320 (wins free knight!).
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

  // En-passant capture fallback (pawn moving diagonally onto empty square captures pawn)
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

  // Execute initial capture on scratch board (automatically uncovers X-ray sliders behind `fromIdx`!)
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

    // Stand-pat cutoff if even capturing without recapture cannot improve score
    if (Math.max(-gains[depth - 1], gains[depth]) < 0) break;

    if (nextSq === wKing) wKing = toIdx;
    if (nextSq === bKing) bKing = toIdx;
    cells[nextSq] = 0;
    cells[toIdx] = turnSign * nextCode;
    pieceOnTargetVal = FLAT_VALUES[nextCode];
    turnSign = -turnSign;
  }

  // Minimax backward propagation: either side may stop capturing if continuing loses material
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

/** Count all direct non-pinned attackers of `sideSign` on `targetIdx`, returning up to 2 indices */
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

  // Pawns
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
  // Knights
  const nCode = sideSign * 2;
  for (let i = 0; i < 8; i++) {
    const nr = tr + KNIGHT_JUMPS[i][0];
    const nc = tc + KNIGHT_JUMPS[i][1];
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const idx = (nr << 3) | nc;
      if (cells[idx] === nCode) add(idx);
    }
  }
  // Diagonal sliders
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
  // Orthogonal sliders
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
  // King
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
  const weight = type === 'q' ? 1.5 : type === 'r' ? 2.5 : 3.5;
  return open === 0 ? -14 : Math.round(open * weight);
}

/**
 * Tactical Pressure, Multi-Attacker Breakthroughs, Pinned-Defender & Undermining Evaluation!
 *
 * Explicitly rewards:
 *  1. Winning multi-piece SEE captures (e.g. 2 attackers breaking through a pawn-defended knight!)
 *  2. Forking / attacking ≥2 targets simultaneously
 *  3. Attacking / undermining the SOLE defender of an enemy Knight/Bishop/Rook/Queen
 *     (e.g., attacking the pawn that defends a knight -> removes the defender!)
 *  4. Piling up multiple attackers onto a defended enemy piece to prepare a breakthrough!
 */
function tacticalPressureBonus(state: FlatState, turn: 'w' | 'b'): number {
  const { cells, wKing, bKing } = state;
  const whiteSeeGains: number[] = [];
  const blackSeeGains: number[] = [];
  let pressureScore = 0;

  for (let idx = 0; idx < 64; idx++) {
    const v = cells[idx];
    if (v === 0) continue;
    const absCode = Math.abs(v);
    if (absCode === 6) continue; // skip kings

    const ownerSign = v > 0 ? 1 : -1;
    const oppSign = -ownerSign;
    const oppKing = oppSign === 1 ? wKing : bKing;
    const ownKing = ownerSign === 1 ? wKing : bKing;

    // 1. Check exact multi-attacker SEE (respecting pinned defenders & X-ray batteries!)
    const seeGain = seeSquareOnFlat(state, idx, oppSign);
    if (seeGain > 0) {
      if (oppSign === 1) whiteSeeGains.push(seeGain);
      else blackSeeGains.push(seeGain);
      continue;
    }

    // 2. For defended minor/major pieces (N, B, R, Q), check tactical pressure & undermining!
    if (absCode >= 2) {
      const atks = countAttackers(cells, idx, oppSign, oppKing);
      if (atks.count > 0) {
        const defs = countAttackers(cells, idx, ownerSign, ownKing);
        const pieceVal = FLAT_VALUES[absCode];

        // Piling up attackers (e.g., 2 pieces pressuring a 1-defender or 2-defender square)
        if (atks.count >= defs.count && defs.count > 0) {
          const bonus = Math.min(28, Math.round(pieceVal * 0.045 * atks.count));
          pressureScore += oppSign * bonus;
        }

        // Undermining / Removing the Defender:
        // If this piece has ONLY ONE defender (e.g., a pawn defending a knight!),
        // and the opponent is attacking that defender square too -> huge tactical target!
        if (defs.count === 1 && defs.soleIdx >= 0) {
          const defAtks = countAttackers(cells, defs.soleIdx, oppSign, oppKing);
          if (defAtks.count > 0) {
            const defSee = seeSquareOnFlat(state, defs.soleIdx, oppSign);
            const undermineBonus = defSee >= 0
              ? Math.min(75, Math.round(pieceVal * 0.14))
              : Math.min(35, Math.round(pieceVal * 0.07));
            pressureScore += oppSign * undermineBonus;
          }
        }
      }
    }
  }

  const scoreGains = (gains: number[], hasTempo: boolean): number => {
    if (gains.length === 0) return 0;
    gains.sort((a, b) => b - a);
    if (hasTempo) {
      return Math.round(gains[0] * 0.68 + (gains[1] ? gains[1] * 0.2 : 0));
    }
    // Opponent can save at most 1 threatened piece; 2nd-largest target in a fork still falls!
    const forkGuaranteed = gains.length >= 2 ? gains[1] * 0.58 : 0;
    const pressure = gains[0] * 0.18;
    return Math.round(forkGuaranteed + pressure);
  };

  return (
    pressureScore +
    scoreGains(whiteSeeGains, turn === 'w') -
    scoreGains(blackSeeGains, turn === 'b')
  );
}

/** Passed pawns, pawn structure, open files, 7th-rank rooks, king shield & endgame mop-up */
function positionalBonus(
  board: ReturnType<Chess['board']>,
  state: FlatState,
  isEndgame: boolean,
  materialDiffWhite: number,
): number {
  const wPawnsOnFile = new Int8Array(8);
  const bPawnsOnFile = new Int8Array(8);
  const wMostAdvPawn = new Int8Array(8).fill(8); // smaller r = closer to rank 8
  const bMostAdvPawn = new Int8Array(8).fill(-1); // larger r = closer to rank 1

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
  const passedBonusByRank = [0, 115, 72, 42, 22, 12, 6, 0]; // index = distance to promotion (r for white, 7-r for black)

  for (let c = 0; c < 8; c++) {
    // Doubled pawns penalty
    if (wPawnsOnFile[c] > 1) score -= (wPawnsOnFile[c] - 1) * 14;
    if (bPawnsOnFile[c] > 1) score += (bPawnsOnFile[c] - 1) * 14;

    // Isolated pawns penalty
    const wHasNeighbor = (c > 0 && wPawnsOnFile[c - 1] > 0) || (c < 7 && wPawnsOnFile[c + 1] > 0);
    if (wPawnsOnFile[c] > 0 && !wHasNeighbor) score -= 12;
    const bHasNeighbor = (c > 0 && bPawnsOnFile[c - 1] > 0) || (c < 7 && bPawnsOnFile[c + 1] > 0);
    if (bPawnsOnFile[c] > 0 && !bHasNeighbor) score += 12;
  }

  // Passed pawns + Rooks on open/semi-open files & 7th rank
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      if (p.type === 'p') {
        if (p.color === 'w') {
          let blocked = false;
          for (let fc = Math.max(0, c - 1); fc <= Math.min(7, c + 1); fc++) {
            if (bPawnsOnFile[fc] > 0 && bMostAdvPawn[fc] >= 0) {
              // Check if any black pawn is ahead of r (smaller row index)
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
          if (r === 1) score += 26; // 7th rank
        } else {
          if (bPawnsOnFile[c] === 0) score -= wPawnsOnFile[c] === 0 ? 22 : 12;
          if (r === 6) score -= 26; // 2nd rank
        }
      }
    }
  }

  // Middlegame King pawn shield
  if (!isEndgame) {
    if (state.wKing >= 0) {
      const kr = state.wKing >> 3;
      const kc = state.wKing & 7;
      if (kr === 7 && (kc <= 2 || kc >= 5)) {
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
      if (kr === 0 && (kc <= 2 || kc >= 5)) {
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
    // Endgame mop-up: push losing king to corner/edge and bring winning king close!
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
function evaluateBoardStatic(game: Chess, flat?: FlatState): number {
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

  if (wBishops >= 2) score += 30;
  if (bBishops >= 2) score -= 30;

  score += positionalBonus(board, state, isEndgame, materialDiff);
  score += tacticalPressureBonus(state, game.turn());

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

/** Exported exact SEE for a specific capture move (used in tests & tactical analysis). */
export function evaluateCaptureSee(fen: string, from: string, to: string, promotion?: string): number {
  const game = new Chess(fen);
  const state = toFlatBoard(game.board());
  const promoCode = promotion ? (TYPE_TO_CODE[promotion] || 0) : 0;
  return seeCaptureOnFlat(state, sqToFlatIdx(from), sqToFlatIdx(to), promoCode);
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
  // Position key: piece placement + turn + castling + en-passant (first 4 FEN fields)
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

/** Order moves using PV/TT best move -> Winning SEE Captures -> Promotions -> Killers -> History -> Checks */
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
      if (see >= 0) {
        s = 200_000 + see * 10 + (m.captured ? PIECE_VALUES[m.captured] : 0);
      } else {
        // Losing captures searched AFTER killers & good quiet moves!
        s = -50_000 + see;
      }
      if (m.promotion) s += PIECE_VALUES[m.promotion] * 5;
    } else {
      if (uci === killer0) s = 90_000;
      else if (uci === killer1) s = 80_000;
      else {
        s = ctx.history.get(uci) || 0;
        if (m.san.includes('+')) s += 1500;
        if (m.flags.includes('k') || m.flags.includes('q')) s += 900;
      }
    }
    scores[i] = s;
  }

  // Sort indices descending (fast for <= 60 legal moves)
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
 * Follows all profitable/equal tactical captures & promotions, pruning strictly losing
 * captures via exact multi-attacker SEE so deep capture chains (like breaking through
 * a pawn-defended knight with 2 attackers) resolve cleanly and rapidly!
 */
function quiesce(
  game: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext,
): number {
  ctx.nodes++;
  if (shouldAbort(ctx)) {
    const sign = game.turn() === 'w' ? 1 : -1;
    return sign * evaluateBoardStatic(game);
  }

  const sign = game.turn() === 'w' ? 1 : -1;
  const state = toFlatBoard(game.board());
  const standPat = sign * evaluateBoardStatic(game, state);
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
    if (!mv.promotion && standPat + gain + 180 < alpha) continue;

    // SEE pruning: skip strictly losing captures in quiescence (keeps search super deep & fast!)
    if (!mv.promotion) {
      const see = seeCaptureOnFlat(state, sqToFlatIdx(mv.from), sqToFlatIdx(mv.to), promoCode);
      if (see < -40) continue;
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
  // Check extension: never stop searching while king is in check (catches forced mates & checks!)
  let effDepth = depth;
  if (inCheck && extensions < 2) {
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
    if (i >= 4 && effDepth >= 3 && isQuiet && !inCheck) {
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
    if (ctx.aborted) return bestScore > -Infinity ? bestScore : 0;

    if (score > bestScore) {
      bestScore = score;
      bestUci = uciOf(mv);
    }
    if (score > alpha) {
      alpha = score;
      if (alpha >= beta) {
        // Record killer move & history bonus on beta cutoff for quiet moves!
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

  // Save in Transposition Table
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
 * Fast position & played-move evaluator (used for live eval bar, badges, and History).
 * Strictly legal moves + exact SEE & tactical pressure evaluation (< 70ms).
 */
export function evaluatePositionWithBestMove(
  fen: string,
  depth = 2,
  playedUci?: string,
): EvalResult {
  const game = new Chess(fen);

  if (!playedUci && fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', bestMoveSan: 'e4', mate: null, depth, secondBestScore: 20 };
  }

  const rawLegal = game.moves({ verbose: true });
  if (rawLegal.length === 0) {
    if (game.isCheckmate()) {
      const s = game.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
      return { score: s, bestMove: '', bestMoveSan: '', mate: 0, depth, secondBestScore: null, playedScore: null };
    }
    return { score: 0, bestMove: '', bestMoveSan: '', mate: null, depth, secondBestScore: null, playedScore: null };
  }

  const turn = game.turn();
  const sign = turn === 'w' ? 1 : -1;
  const effectiveDepth = rawLegal.length <= 6 ? Math.min(depth + 1, 3) : depth;
  const state = toFlatBoard(game.board());
  const ctx = createSearchContext(1000, 68, 3);
  const legalMoves = orderMovesAdvanced(rawLegal, state, '', 0, ctx);

  let bestMove = legalMoves[0];
  let bestSideScore = -Infinity;
  let secondSideScore = -Infinity;
  let playedSideScore: number | null = null;

  for (const mv of legalMoves) {
    const uci = uciOf(mv);
    const isPlayed = Boolean(playedUci && uci === playedUci);
    if (!isPlayed && ctx.aborted && bestSideScore > -Infinity) continue;

    game.move(mv);
    const alphaFloor = isPlayed ? -Infinity : (Number.isFinite(secondSideScore) ? secondSideScore : -Infinity);
    const moveCtx = isPlayed ? createSearchContext(500, 42, 3) : ctx;
    const sideScore = -negamax(game, effectiveDepth - 1, -Infinity, -alphaFloor, 1, 0, moveCtx);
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
    bestMove: uciOf(bestMove),
    bestMoveSan: bestMove.san,
    mate: scoreToMate(whiteScore),
    depth: effectiveDepth,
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
 * Pick a strictly legal bot move using Iterative Deepening + TT + SEE + Defender-Removal Tactics!
 *  - novice (~600): depth 2, high noise, frequent mistakes
 *  - amateur (~1100): depth 3, sees basic tactics & captures
 *  - club (~1600): depth 4 + opening book, calculates breakthroughs & removing the defender
 *  - master (~2100): depth 5 + check extensions + 6-ply SEE quiescence + opening book
 */
export function chooseBotMove(fen: string, difficulty: BotDifficulty = 'club'): Move | null {
  const game = new Chess(fen);
  const rawLegal = game.moves({ verbose: true });
  if (rawLegal.length === 0) return null;
  if (rawLegal.length === 1) return rawLegal[0];

  const preset = BOT_PRESETS[difficulty] || BOT_PRESETS.club;

  // 1. Opening book lookup for Club & Master bots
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

  // 2. Deliberate casual mistakes on lower difficulties (still strictly legal)
  if (preset.blunderRate > 0 && Math.random() < preset.blunderRate) {
    return rawLegal[Math.floor(Math.random() * rawLegal.length)];
  }

  const maxNodes = preset.depth >= 5 ? 90_000 : preset.depth >= 4 ? 35_000 : preset.depth >= 3 ? 12_000 : 3_000;
  const ctx = createSearchContext(maxNodes, preset.timeBudgetMs, preset.depth >= 4 ? 6 : 4);
  const rootState = toFlatBoard(game.board());

  let bestMove = rawLegal[0];
  let bestPvUci = '';
  let lastCompletedScores: { move: Move; score: number }[] = [];

  // 3. Iterative Deepening (depth 1 -> preset.depth) with PV ordering from previous depth!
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
      // For Master (zero noise), use tight alpha-beta window for maximum depth!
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
      // Immediate forced mate found — stop searching!
      if (iterBestScore >= MATE_SCORE - 40) break;
    }

    if (!ctx.aborted || iterScores.length === ordered.length) {
      bestMove = iterBest;
      bestPvUci = uciOf(iterBest);
      lastCompletedScores = iterScores;
      if (iterBestScore >= MATE_SCORE - 40) break;
    } else {
      // Partial deeper iteration: still trust its PV if it proved a strictly better top move on move 0+
      if (iterScores.length > 0 && iterBestScore >= MATE_SCORE - 40) {
        bestMove = iterBest;
      }
      break;
    }
  }

  // Apply controlled human-like noise ONLY for non-Master levels
  if (preset.noiseCp > 0 && lastCompletedScores.length > 1) {
    const noisy = lastCompletedScores.map(item => ({
      move: item.move,
      score: item.score + (Math.random() * 2 - 1) * preset.noiseCp,
    }));
    noisy.sort((a, b) => b.score - a.score);
    return noisy[0].move;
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

/**
 * Compute bot move asynchronously on a background Web Worker thread so deep Depth 4–5
 * tactical calculation NEVER stutters animations or UI during the bot's 7–12s turn!
 */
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
    const onMessage = (ev: MessageEvent<{ id: number; move: BotMoveChoice | null }>) => {
      if (ev.data?.id !== id) return;
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      resolve(ev.data.move);
    };
    const onError = () => {
      worker.removeEventListener('message', onMessage);
      worker.removeEventListener('error', onError);
      const mv = chooseBotMove(fen, difficulty);
      resolve(mv ? { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san } : null);
    };
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', onError);
    worker.postMessage({ id, fen, difficulty });
  });
}

/** Legacy compat helper: returns a strictly legal UCI best move string */
export function getBestMove(fen: string): string | null {
  const res = evaluatePositionWithBestMove(fen, 2);
  return res.bestMove || null;
}
