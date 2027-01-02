import { Chess } from 'chess.js';
import {
  PIECE_VALUES,
  dispatchWorkerEvalMove,
  evaluateCaptureSee,
  evaluateDestinationHangingLoss,
  evaluatePositionWithBestMove,
  findMateInOne,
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

/**
 * Expected win probability (0..100%) from centipawns — calibrated to real human chess
 * (prevents fake blunders when already +8.00 winning or already -9.00 lost!).
 */
export function winProbability(cp: number): number {
  if (cp >= 9500) return 100;
  if (cp <= -9500) return 0;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export interface DetailedClassifyInput {
  cpLoss: number;
  playedUci: string;
  bestUci: string;
  /** How many centipawns better the top move was compared to the 2nd-best move */
  bestGapCp?: number | null;
  isSacrifice?: boolean;
  /** Castling, prophylaxis, defensive/preparatory quiet move */
  isProphylactic?: boolean;
  /** Side-perspective eval BEFORE the move */
  evalBeforeSide?: number;
  /** Side-perspective eval AFTER the move */
  evalAfterSide?: number;
  /** Direct bad capture (negative SEE) or moved piece left hanging */
  isHangingPieceMove?: boolean;
  /** Fair equal trade / normal recapture */
  isFairTradeOrRecapture?: boolean;
  /** Sound early opening development / center move without hanging material */
  isNormalOpeningMove?: boolean;
  /** Mover delivered checkmate */
  isCheckmateMove?: boolean;
  /** Mover missed an immediate Mate-in-1 and failed to keep forced mate */
  missedMateInOne?: boolean;
}

/**
 * Human-calibrated move classification producing all 7 grades:
 * Брильянтовый, Замечательный, Лучший, Хороший, Предусмотрительный (коричневая книжка), Ошибка, Зевок.
 *
 * Uses Win-Probability drop + Centipawn Loss + SEE hanging-piece / mate checks so:
 *  - Real human opening moves, equal trades, recaptures, and simplifying wins are graded fairly
 *  - True blunders (hanging pieces, losing captures, allowing mate, missing mate-in-1) are caught reliably
 */
export function classifyDetailedMove(input: DetailedClassifyInput): MoveClassification {
  const {
    cpLoss,
    playedUci,
    bestUci,
    bestGapCp = null,
    isSacrifice = false,
    isProphylactic = false,
    evalBeforeSide,
    evalAfterSide = 0,
    isHangingPieceMove = false,
    isFairTradeOrRecapture = false,
    isNormalOpeningMove = false,
    isCheckmateMove = false,
    missedMateInOne = false,
  } = input;

  if (isCheckmateMove) {
    return isSacrifice ? 'brilliant' : 'best';
  }

  const matchesBest = Boolean(bestUci && playedUci === bestUci);
  const sideBefore = typeof evalBeforeSide === 'number' ? evalBeforeSide : evalAfterSide + cpLoss;
  const sideAfter = evalAfterSide;

  const wpBefore = winProbability(sideBefore);
  const wpAfter = winProbability(sideAfter);
  const wpLoss = Math.max(0, wpBefore - wpAfter);
  const wpGap = bestGapCp !== null
    ? Math.max(0, wpBefore - winProbability(sideBefore - bestGapCp))
    : null;

  // Did mover walk into a brand-new forced checkmate?
  const allowedNewMate = sideAfter <= -9500 && sideBefore > -9500;
  if (allowedNewMate) return 'blunder';

  // Did mover miss an immediate Mate-in-1 and fail to keep a forced mate?
  if (missedMateInOne && sideAfter < 9500) {
    return 'blunder';
  }

  // Already completely won (+5.5 -> still +4.2+) or already completely lost (-6.5 or worse)
  const isAlreadyCompletelyWon = sideBefore >= 550 && sideAfter >= 420;
  const isAlreadyCompletelyLost = sideBefore <= -650 && !allowedNewMate;

  // --- BLUNDER (Зевок) ---
  if (!isAlreadyCompletelyWon && !isAlreadyCompletelyLost) {
    const threwWinningIntoLost = sideBefore >= 200 && sideAfter <= -150;
    const directHangingBlunder = isHangingPieceMove && cpLoss >= 165 && wpLoss >= 10;
    const severeWinCollapse = wpLoss >= 19 && cpLoss >= 200;
    const hugeMaterialDrop = cpLoss >= 270 && wpLoss >= 14;

    if (threwWinningIntoLost || directHangingBlunder || severeWinCollapse || hugeMaterialDrop) {
      return 'blunder';
    }
  }

  // --- MISTAKE (Ошибка) ---
  if (!isAlreadyCompletelyWon && !isAlreadyCompletelyLost) {
    const clearWinDrop = wpLoss >= 10 && cpLoss >= 115;
    const hangingSlip = isHangingPieceMove && cpLoss >= 105 && wpLoss >= 7;
    const materialSlip = cpLoss >= 165 && wpLoss >= 8 && !(isNormalOpeningMove && cpLoss < 185);

    if (clearWinDrop || hangingSlip || materialSlip) {
      return 'mistake';
    }
  }

  // --- BRILLIANT (Брильянтовый) ---
  if (
    isSacrifice &&
    !isAlreadyCompletelyWon &&
    cpLoss <= 30 &&
    wpLoss <= 2.5 &&
    sideAfter >= -40
  ) {
    return 'brilliant';
  }

  // --- GREAT (Замечательный) ---
  if (
    !isNormalOpeningMove &&
    (matchesBest || cpLoss <= 18) &&
    bestGapCp !== null &&
    (isProphylactic ? bestGapCp >= 260 : bestGapCp >= 145) &&
    (wpGap === null || wpGap >= 9)
  ) {
    return 'great';
  }

  // --- FORESIGHT (Предусмотрительный — коричневая книжка) ---
  if (isProphylactic && cpLoss <= 85 && wpLoss < 9) {
    return 'foresight';
  }

  // --- BEST (Лучший) ---
  if (matchesBest || (cpLoss <= 18 && wpLoss <= 2) || (isAlreadyCompletelyWon && cpLoss <= 55)) {
    return 'best';
  }

  // --- GOOD (Хороший) ---
  if (
    (cpLoss <= 70 && wpLoss < 7.5) ||
    (isNormalOpeningMove && cpLoss <= 105 && wpLoss < 9) ||
    (isFairTradeOrRecapture && cpLoss <= 95 && wpLoss < 9) ||
    isAlreadyCompletelyWon
  ) {
    return 'good';
  }

  // --- Subtle / practical preparatory move (doesn't cross into Mistake) ---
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

const OPENING_PAWN_TARGETS = new Set([
  'e4', 'd4', 'c4', 'e3', 'd3', 'c3', 'g3', 'b3',
  'e5', 'd5', 'c5', 'e6', 'd6', 'c6', 'g6', 'b6',
]);

/**
 * Evaluate a single transition from fenBefore -> move -> fenAfter and classify it.
 * Accounts for real human chess: opening development, fair trades/recaptures,
 * castling/prophylaxis, hanging pieces, losing captures, sacrifices, and missed mates!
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
  const fullMoveNum = Number(fenBefore.split(' ')[5]) || 1;

  const mateInOneUci = findMateInOne(fenBefore);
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
  const isCheckmateMove = afterGame.isCheckmate();

  // Single fair same-depth evaluation comparing bestMove & playedMove cleanly
  const evalBefore = evaluatePositionWithBestMove(fenBefore, 2, playedUci);
  const playedWhiteScore = isCheckmateMove
    ? sign * 10000
    : (typeof evalBefore.playedScore === 'number' ? evalBefore.playedScore : evalBefore.score);

  const sideBefore = sign * evalBefore.score;
  const sideAfter = sign * playedWhiteScore;
  const cpLoss = isCheckmateMove ? 0 : calculateCpLoss(sideBefore, sideAfter);

  const bestGapCp = evalBefore.secondBestScore !== null
    ? Math.max(0, sign * (evalBefore.score - evalBefore.secondBestScore))
    : null;

  // Exact SEE checks on capture AND destination square after the move!
  const captureSee = mv.captured
    ? evaluateCaptureSee(fenBefore, mv.from, mv.to, mv.promotion)
    : 0;
  const destHangingLoss = !isCheckmateMove
    ? evaluateDestinationHangingLoss(afterGame, mv.to)
    : 0;

  const isHangingPieceMove =
    (Boolean(mv.captured) && captureSee <= -150) ||
    (!mv.captured && destHangingLoss >= 200);

  const isFairTradeOrRecapture = Boolean(mv.captured) && captureSee >= -30;

  // Sound human opening development (moves 1–6) without hanging a piece
  const isCastle = mv.flags.includes('k') || mv.flags.includes('q');
  const isMinorDeveloping =
    (mv.piece === 'n' || mv.piece === 'b') &&
    ((side === 'w' && mv.from[1] === '1') || (side === 'b' && mv.from[1] === '8'));
  const isCenterPawn = mv.piece === 'p' && OPENING_PAWN_TARGETS.has(mv.to);
  const isNormalOpeningMove =
    fullMoveNum <= 6 &&
    !isHangingPieceMove &&
    (isMinorDeveloping || isCenterPawn || isCastle);

  // Piece-value sacrifice detection (for Brilliant `!!`)
  const movedVal = PIECE_VALUES[mv.piece] || 0;
  const capturedVal = mv.captured ? (PIECE_VALUES[mv.captured] || 0) : 0;
  const targetStatus = isPieceEnPrise(afterGame, mv.to);
  const profitableThreat = maxProfitableThreatValue(afterGame, side);
  const givesMaterialToWinMore =
    movedVal >= 300 &&
    movedVal > capturedVal &&
    (destHangingLoss >= 220 || (targetStatus.attacked && (!targetStatus.defended || targetStatus.cheapestAttacker < movedVal))) &&
    (sideAfter >= sideBefore - 30 || profitableThreat > movedVal || isCheckmateMove);
  const isSacrifice = givesMaterialToWinMore;

  // Prophylactic / preparatory move: castling, luft/edge prevention (h3/a3/h6/a6), or safe piece retreat
  const beforeGame = new Chess(fenBefore);
  const wasAttackedBefore = evaluateDestinationHangingLoss(beforeGame, mv.from) >= 150;
  const isSafeRetreat = !mv.captured && wasAttackedBefore && destHangingLoss === 0;
  const isQuietProphylaxis =
    !mv.captured &&
    !mv.san.includes('+') &&
    !isHangingPieceMove &&
    (isCastle || isSafeRetreat || (mv.piece === 'p' && (mv.to === 'h3' || mv.to === 'a3' || mv.to === 'h6' || mv.to === 'a6')));

  const missedMateInOne = Boolean(mateInOneUci && !isCheckmateMove);

  const classification = classifyDetailedMove({
    cpLoss,
    playedUci,
    bestUci: evalBefore.bestMove,
    bestGapCp,
    isSacrifice,
    isProphylactic: isQuietProphylaxis,
    evalBeforeSide: sideBefore,
    evalAfterSide: sideAfter,
    isHangingPieceMove,
    isFairTradeOrRecapture,
    isNormalOpeningMove,
    isCheckmateMove,
    missedMateInOne,
  });

  const mateAfter = isCheckmateMove
    ? 0
    : Math.abs(playedWhiteScore) >= 9800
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

/** Async off-thread move evaluation via Web Worker (0ms main-thread freeze on mobile & desktop!) */
export function evaluatePlayedMoveAsync(
  fenBefore: string,
  from: string,
  to: string,
  promotion?: string,
) {
  return dispatchWorkerEvalMove(
    fenBefore,
    from,
    to,
    promotion,
    () => evaluatePlayedMove(fenBefore, from, to, promotion),
  );
}
