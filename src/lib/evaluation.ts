import type { MoveClassification, PieceColor } from './types';

/** Classify a move using centipawn loss and, when available, engine agreement. */
export function classifyMove(
  cpLoss: number | null,
  isSacrifice = false,
  isBestMove = false,
): MoveClassification {
  if (cpLoss === null || !Number.isFinite(cpLoss)) return null;
  const loss = Math.max(0, cpLoss);

  // A quiet, engine-approved sacrifice is the closest client-side equivalent
  // of a brilliant move.  Keep it rare so the badge remains meaningful.
  if (isSacrifice && isBestMove && loss <= 40) return 'brilliant';
  if (isBestMove && loss <= 8) return 'great';
  if (loss <= 25) return 'good';
  if (loss <= 80) return 'inaccuracy';
  if (loss <= 200) return 'mistake';
  return 'blunder';
}

export function getBadgeClass(classification: MoveClassification): string {
  switch (classification) {
    case 'brilliant': return 'badge--brilliant';
    case 'great': return 'badge--great';
    case 'good': return 'badge--good';
    case 'inaccuracy': return 'badge--inaccuracy';
    case 'mistake': return 'badge--mistake';
    case 'blunder': return 'badge--blunder';
    default: return '';
  }
}

export function getBadgeLabel(classification: MoveClassification): string {
  switch (classification) {
    case 'brilliant': return 'БРИЛЛИАНТ';
    case 'great': return 'ОТЛИЧНО';
    case 'good': return 'ХОРОШО';
    case 'inaccuracy': return 'НЕТОЧНОСТЬ';
    case 'mistake': return 'ОШИБКА';
    case 'blunder': return 'ЗЕВОК';
    default: return '';
  }
}

/**
 * Calculate centipawn loss for the player who made the move.
 * Engine scores are stored from White's perspective; Black's losses therefore
 * need both values negated before subtracting.
 */
export function calculateCpLoss(
  evalBefore: number,
  evalAfter: number,
  color: PieceColor = 'w',
): number {
  const sign = color === 'w' ? 1 : -1;
  return Math.max(0, Math.round((evalBefore - evalAfter) * sign));
}

/** Convert a White-perspective centipawn score to the eval-bar width. */
export function evalToPercent(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(2, Math.min(98, pct));
}

export function formatEval(cp: number, mate: number | null = null): string {
  if (mate !== null) {
    if (mate === 0) return '#0';
    return mate > 0 ? `#${mate}` : `#-${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  const sign = pawns >= 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/** A conservative sacrifice heuristic used only for the brilliant badge. */
export function isPieceSacrifice(
  pieceMoved: string,
  capturedPiece: string | null,
  evalBefore: number,
  evalAfter: number,
  color: PieceColor = 'w',
): boolean {
  if (capturedPiece) return false;
  const values: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const movedValue = values[pieceMoved.toLowerCase()] || 0;
  if (movedValue < 3) return false;
  const loss = calculateCpLoss(evalBefore, evalAfter, color);
  return loss <= 40;
}
