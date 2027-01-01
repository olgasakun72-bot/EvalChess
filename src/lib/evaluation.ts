import type { MoveClassification } from './types';

/**
 * Classify a move based on centipawn loss
 */
export function classifyMove(cpLoss: number | null, isSacrifice: boolean = false): MoveClassification {
  if (cpLoss === null) return null;
  
  // Brilliant: very low loss with sacrifice, or exceptionally strong move
  if (isSacrifice && cpLoss <= 10) return 'brilliant';
  
  // Great: top engine move (0-10 cp loss)
  if (cpLoss <= 10) return 'great';
  
  // Good: within 25 cp of best
  if (cpLoss <= 30) return 'good';
  
  // Inaccuracy: 30-100 cp loss
  if (cpLoss <= 100) return 'inaccuracy';
  
  // Mistake: 100-250 cp loss
  if (cpLoss <= 250) return 'mistake';
  
  // Blunder: > 250 cp loss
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
    case 'brilliant': return 'BRILLIANT';
    case 'great': return 'ОТЛИЧНО';
    case 'good': return 'ХОРОШО';
    case 'inaccuracy': return 'НЕТОЧНО';
    case 'mistake': return 'ОШИБКА';
    case 'blunder': return 'ЗЕВОК';
    default: return '';
  }
}

/**
 * Calculate centipawn loss between two evaluations.
 * evalBefore = evaluation before the move (from current player's perspective)
 * evalAfter = evaluation after the move (from current player's perspective)
 */
export function calculateCpLoss(evalBefore: number, evalAfter: number): number {
  return Math.max(0, Math.round(evalBefore - evalAfter));
}

/**
 * Convert engine centipawn score to a normalized 0-100 scale for the eval bar.
 * Uses a sigmoid-like function.
 */
export function evalToPercent(cp: number): number {
  // Clamp extreme values
  const clamped = Math.max(-1000, Math.min(1000, cp));
  // Sigmoid mapping
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(2, Math.min(98, pct));
}

/**
 * Format evaluation score for display
 */
export function formatEval(cp: number, mate: number | null = null): string {
  if (mate !== null) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/**
 * Detect if a move is a sacrifice (based on piece values)
 */
export function isPieceSacrifice(
  pieceMoved: string,
  capturedPiece: string | null,
  evalBefore: number,
  evalAfter: number
): boolean {
  if (capturedPiece) return false;
  const pieceValues: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const movedValue = pieceValues[pieceMoved.toLowerCase()] || 0;
  if (movedValue < 3) return false;
  // If eval didn't drop significantly, it might be a sacrifice
  const drop = evalBefore - evalAfter;
  return drop < 100 && movedValue >= 3;
}
