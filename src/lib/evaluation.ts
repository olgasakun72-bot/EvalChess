import { Chess } from 'chess.js';
import {
  PIECE_VALUES,
  evaluatePositionWithBestMove,
  isPieceEnPrise,
  maxProfitableThreatValue,
} from './stockfish';
import { ICON_URLS, type IconName } from './icons';
import type { MoveClassification } from './types';

export interface ClassificationMeta {
  key: Exclude<MoveClassification, null>;
  label: string;
  icon: string;
  iconName: IconName;
  color: string;
  bg: string;
  badgeClass: string;
}

export const CLASSIFICATION_META: Record<Exclude<MoveClassification, null>, ClassificationMeta> = {
  brilliant: {
    key: 'brilliant',
    label: 'Брильянтовый',
    icon: '!!',
    iconName: 'badge-brilliant',
    color: '#06B6D4',
    bg: 'rgba(6, 182, 212, 0.16)',
    badgeClass: 'badge--brilliant',
  },
  great: {
    key: 'great',
    label: 'Замечательный',
    icon: '!',
    iconName: 'badge-great',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.16)',
    badgeClass: 'badge--great',
  },
  best: {
    key: 'best',
    label: 'Лучший',
    icon: '★',
    iconName: 'badge-best',
    color: '#16A34A',
    bg: 'rgba(22, 163, 74, 0.16)',
    badgeClass: 'badge--best',
  },
  good: {
    key: 'good',
    label: 'Хороший',
    icon: '✓',
    iconName: 'badge-good',
    color: '#65A30D',
    bg: 'rgba(101, 163, 13, 0.16)',
    badgeClass: 'badge--good',
  },
  // Warm brown book badge for «Предусмотрительный»
  foresight: {
    key: 'foresight',
    label: 'Предусмотрительный',
    icon: '📖',
    iconName: 'badge-foresight',
    color: '#9C6B3B',
    bg: 'rgba(156, 107, 59, 0.18)',
    badgeClass: 'badge--foresight',
  },
  mistake: {
    key: 'mistake',
    label: 'Ошибка',
    icon: '?',
    iconName: 'badge-mistake',
    color: '#F97316',
    bg: 'rgba(249, 115, 22, 0.16)',
    badgeClass: 'badge--mistake',
  },
  blunder: {
    key: 'blunder',
    label: 'Зевок',
    icon: '??',
    iconName: 'badge-blunder',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.18)',
    badgeClass: 'badge--blunder',
  },
};

export interface DetailedClassifyInput {
  cpLoss: number;
  playedUci: string;
  bestUci: string;
  /** How many centipawns better the top move was compared to the 2nd-best move */
  bestGapCp?: number | null;
  isSacrifice?: boolean;
  /** Castling, prophylaxis, defensive/preparatory quiet move */
  isProphylactic?: boolean;
  /** Side-perspective eval after the move */
  evalAfterSide?: number;
}

/**
 * Rich move classification producing all 6 player-visible badges + Mistake:
 * Брильянтовый, Замечательный, Лучший, Хороший, Предусмотрительный (коричневая книжка), Ошибка, Зевок.
 */
export function classifyDetailedMove(input: DetailedClassifyInput): MoveClassification {
  const {
    cpLoss,
    playedUci,
    bestUci,
    bestGapCp = null,
    isSacrifice = false,
    isProphylactic = false,
    evalAfterSide = 0,
  } = input;

  const matchesBest = Boolean(bestUci && playedUci === bestUci);

  // Blunder (Зевок): huge centipawn drop
  if (cpLoss >= 200) return 'blunder';

  // Mistake (Ошибка): moderate error
  if (cpLoss >= 115) return 'mistake';

  // Brilliant (Брильянтовый): tactical sacrifice of a piece that wins a more valuable target or decisive advantage
  if (isSacrifice && cpLoss <= 30 && evalAfterSide >= -30) {
    return 'brilliant';
  }

  // Great (Замечательный): unique winning/saving tactical move clearly ahead of alternatives
  if (
    (matchesBest || cpLoss <= 18) &&
    bestGapCp !== null &&
    (isProphylactic ? bestGapCp >= 260 : bestGapCp >= 130)
  ) {
    return 'great';
  }

  // Foresight (Предусмотрительный — коричневая книжка): castling or quiet preparatory/defensive move
  if (isProphylactic && cpLoss <= 75) {
    return 'foresight';
  }

  // Best (Лучший): matches engine #1 or essentially identical
  if (matchesBest || cpLoss <= 15) {
    return 'best';
  }

  // Good (Хороший): solid accurate move
  if (cpLoss <= 55) {
    return 'good';
  }

  // Subtle / preparatory move (56–114 cp)
  return 'foresight';
}

/** Backward-compatible simpler classifier (used by Trainer) */
export function classifyMove(cpLoss: number | null, isSacrifice: boolean = false): MoveClassification {
  if (cpLoss === null) return null;
  return classifyDetailedMove({
    cpLoss,
    playedUci: '',
    bestUci: '',
    isSacrifice,
  });
}

export function getBadgeClass(classification: MoveClassification): string {
  if (!classification) return '';
  return CLASSIFICATION_META[classification]?.badgeClass || '';
}

export function getBadgeLabel(classification: MoveClassification): string {
  if (!classification) return '';
  return CLASSIFICATION_META[classification]?.label || '';
}

export function getBadgeIcon(classification: MoveClassification): string {
  if (!classification) return '';
  return (CLASSIFICATION_META[classification]?.icon || '').trim();
}

export function getBadgeIconName(classification: MoveClassification): IconName | null {
  if (!classification) return null;
  return CLASSIFICATION_META[classification]?.iconName || null;
}

export function getBadgeIconUrl(classification: MoveClassification): string | null {
  const name = getBadgeIconName(classification);
  return name ? ICON_URLS[name] : null;
}

export function getBadgeColor(classification: MoveClassification): string {
  if (!classification) return '#6B7280';
  return CLASSIFICATION_META[classification]?.color || '#6B7280';
}

export function calculateCpLoss(evalBefore: number, evalAfter: number): number {
  return Math.max(0, Math.round(evalBefore - evalAfter));
}

export function evalToPercent(cp: number): number {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  return Math.max(2, Math.min(98, pct));
}

export function formatEval(cp: number, mate: number | null = null): string {
  if (mate !== null) {
    if (mate === 0) return cp >= 0 ? 'Мат' : '-Мат';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/**
 * Evaluate a single transition from fenBefore -> move -> fenAfter and classify it.
 * Strictly legal moves + full piece-value trade/sacrifice calculation!
 */
export function evaluatePlayedMove(
  fenBefore: string,
  from: string,
  to: string,
  promotion?: string,
): {
  classification: MoveClassification;
  cpLoss: number;
  evalAfterWhite: number;
  mateAfter: number | null;
  bestMoveBefore: string;
  bestMoveBeforeSan: string;
} {
  const afterGame = new Chess(fenBefore);
  const side = afterGame.turn();
  const sign = side === 'w' ? 1 : -1;

  const mv = afterGame.move({ from, to, promotion: promotion || 'q' });
  if (!mv) {
    const evalBefore = evaluatePositionWithBestMove(fenBefore, 2);
    return {
      classification: null,
      cpLoss: 0,
      evalAfterWhite: evalBefore.score,
      mateAfter: evalBefore.mate,
      bestMoveBefore: evalBefore.bestMove,
      bestMoveBeforeSan: evalBefore.bestMoveSan,
    };
  }

  const playedUci = mv.from + mv.to + (mv.promotion || '');
  // Single same-depth root evaluation: compares bestMove & playedMove cleanly with ZERO horizon artifact
  const evalBefore = evaluatePositionWithBestMove(fenBefore, 2, playedUci);
  const playedWhiteScore = typeof evalBefore.playedScore === 'number' ? evalBefore.playedScore : evalBefore.score;

  const sideBefore = sign * evalBefore.score;
  const sideAfter = sign * playedWhiteScore;
  const cpLoss = calculateCpLoss(sideBefore, sideAfter);

  const bestGapCp = evalBefore.secondBestScore !== null
    ? Math.max(0, sign * (evalBefore.score - evalBefore.secondBestScore))
    : null;

  // Piece-value sacrifice detection:
  // Leaving a piece en prise (or offering a lower-value piece) while gaining/threatening
  // a significantly higher-value piece or decisive attack!
  const movedVal = PIECE_VALUES[mv.piece] || 0;
  const capturedVal = mv.captured ? (PIECE_VALUES[mv.captured] || 0) : 0;
  const targetStatus = isPieceEnPrise(afterGame, mv.to);
  const profitableThreat = maxProfitableThreatValue(afterGame, side);
  const givesMaterialToWinMore =
    movedVal >= 100 &&
    movedVal > capturedVal &&
    targetStatus.attacked &&
    (!targetStatus.defended || targetStatus.cheapestAttacker < movedVal) &&
    (sideAfter >= sideBefore - 30 || profitableThreat > movedVal);
  const isSacrifice = givesMaterialToWinMore && (movedVal >= 300 || profitableThreat >= 450);

  // Detect prophylactic / preparatory move: castling or quiet king/pawn safety/defense move
  const isCastle = mv.flags.includes('k') || mv.flags.includes('q');
  const isQuietProphylaxis =
    !mv.captured &&
    !mv.san.includes('+') &&
    (isCastle || (mv.piece === 'p' && (mv.to === 'h3' || mv.to === 'a3' || mv.to === 'h6' || mv.to === 'a6')));

  const classification = classifyDetailedMove({
    cpLoss,
    playedUci,
    bestUci: evalBefore.bestMove,
    bestGapCp,
    isSacrifice,
    isProphylactic: isQuietProphylaxis,
    evalAfterSide: sideAfter,
  });

  const mateAfter = Math.abs(playedWhiteScore) >= 9800
    ? (playedWhiteScore >= 0
      ? Math.max(1, Math.ceil((10000 - Math.abs(playedWhiteScore)) / 2))
      : -Math.max(1, Math.ceil((10000 - Math.abs(playedWhiteScore)) / 2)))
    : null;

  return {
    classification,
    cpLoss,
    evalAfterWhite: playedWhiteScore,
    mateAfter,
    bestMoveBefore: evalBefore.bestMove,
    bestMoveBeforeSan: evalBefore.bestMoveSan,
  };
}
