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
  type EvalResult,
} from './stockfish';
import { analyzePositionStockfish } from './stockfishWasm';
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
    label: 'Блестящий',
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
  excellent: {
    key: 'excellent',
    label: 'Отличный',
    icon: '✦',
    iconName: 'badge-excellent',
    color: '#22C55E',
    bg: 'rgba(34, 197, 94, 0.16)',
    badgeClass: 'badge--excellent',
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
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Неточность',
    icon: '?!',
    iconName: 'badge-inaccuracy',
    color: '#EAB308',
    bg: 'rgba(234, 179, 8, 0.18)',
    badgeClass: 'badge--inaccuracy',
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
    label: 'Грубая ошибка',
    icon: '??',
    iconName: 'badge-blunder',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.18)',
    badgeClass: 'badge--blunder',
  },
};

/** Exact Lichess sigmoid coefficient converting centipawns -> Win% (0..100). */
export const LICHESS_WIN_PCT_COEFF = 0.00368208;

/**
 * Exact Lichess Win% curve:
 *   Win%(cp) = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
 *
 * Strictly monotonic, symmetric (Win%(cp) + Win%(-cp) === 100), and compresses
 * extreme evaluations so losing a pawn at +0.0 is an error while losing a pawn
 * at +6.0 barely moves Win%.
 */
export function winProbability(cp: number, mate: number | null = null): number {
  if (mate !== null) {
    if (mate === 0) return cp >= 0 ? 100 : 0;
    return mate > 0 ? 100 : 0;
  }
  if (cp >= 9500) return 100;
  if (cp <= -9500) return 0;
  return 50 + 50 * (2 / (1 + Math.exp(-LICHESS_WIN_PCT_COEFF * cp)) - 1);
}

/**
 * Exact Lichess per-move accuracy formula from Win% loss:
 *   Accuracy% = clamp(103.1668 * exp(-0.04354 * loss) - 3.1669, 0, 100)
 */
export function perMoveAccuracy(winPctLoss: number): number {
  const loss = Math.max(0, winPctLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

/**
 * Exact Lichess game accuracy: volatility-weighted harmonic mean of per-move accuracies.
 * Weights each move by the local standard deviation (volatility) of Win% across a
 * sliding window so sharp tactical moments carry more weight than dead positions.
 */
export function calculateGameAccuracy(
  moves: { winPctBefore: number; winPctLoss: number }[],
): number {
  if (moves.length === 0) return 100;
  const n = moves.length;
  const windowSize = Math.max(2, Math.min(8, Math.floor(n / 10) || 2));

  let weightSum = 0;
  let weightedHarmonicDenom = 0;

  for (let i = 0; i < n; i++) {
    const start = Math.max(0, i - Math.floor(windowSize / 2));
    const end = Math.min(n, start + windowSize);
    const sliceLen = Math.max(1, end - start);

    let mean = 0;
    for (let j = start; j < end; j++) mean += moves[j].winPctBefore;
    mean /= sliceLen;

    let variance = 0;
    for (let j = start; j < end; j++) {
      const diff = moves[j].winPctBefore - mean;
      variance += diff * diff;
    }
    const stdDev = Math.sqrt(variance / sliceLen);
    // Volatility weight clamped cleanly per Lichess bounds [0.5, 12]
    const weight = Math.max(0.5, Math.min(12, stdDev));

    const moveAcc = perMoveAccuracy(moves[i].winPctLoss);
    // Safe floor inside reciprocal prevents division by 0 on a 0% blunder
    const safeAcc = Math.max(1, moveAcc);
    weightSum += weight;
    weightedHarmonicDenom += weight / safeAcc;
  }

  if (weightSum <= 0 || weightedHarmonicDenom <= 0) return 100;
  const harmonicMean = weightSum / weightedHarmonicDenom;
  return Math.max(0, Math.min(100, Math.round(harmonicMean * 10) / 10));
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
  /** Side-perspective eval of the best move (cp_best) */
  evalBeforeSide?: number;
  /** Side-perspective eval after the played move (cp_made) */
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
 * Exact Lichess / Chess.com Win%-based move classifier:
 *   loss = max(0, win_pct(cp_best) - win_pct(cp_made))
 *   - Brilliant (!!): material sacrifice leading to significant advantage with noticeably worse alternatives
 *   - Great (!): only good move (loss <= 2) where all alternatives noticeably worsen position
 *   - Foresight (brown book): quiet prophylactic/preparatory move within excellent range (loss <= 5)
 *   - Best:       loss <= 2
 *   - Excellent:  2 < loss <= 5
 *   - Good:       5 < loss <= 10
 *   - Inaccuracy: 10 < loss <= 15
 *   - Mistake:    15 < loss <= 25
 *   - Blunder:    loss > 25 (or allowing brand-new forced mate / missing forced Mate-in-1)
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
    isNormalOpeningMove = false,
    isCheckmateMove = false,
    missedMateInOne = false,
  } = input;

  if (isCheckmateMove) {
    return isSacrifice ? 'brilliant' : 'best';
  }

  const matchesBest = Boolean(bestUci && playedUci === bestUci);
  const cpBest = typeof evalBeforeSide === 'number' ? evalBeforeSide : evalAfterSide + cpLoss;
  const cpMade = evalAfterSide;

  const wpBest = winProbability(cpBest);
  const wpMade = winProbability(cpMade);
  const loss = matchesBest ? 0 : Math.max(0, wpBest - wpMade);
  const wpGap = bestGapCp !== null
    ? Math.max(0, wpBest - winProbability(cpBest - bestGapCp))
    : null;

  // Walking into a brand-new forced checkmate or missing an immediate Mate-in-1 without keeping forced mate
  const allowedNewMate = cpMade <= -9500 && cpBest > -9500;
  if (allowedNewMate) return 'blunder';
  if (missedMateInOne && cpMade < 9500) return 'blunder';

  // --- BRILLIANT (Блестящий !!): material sacrifice -> significant advantage & alternatives noticeably worse ---
  const leadsToAdvantage = cpMade >= 100 || (cpBest <= -120 && cpMade >= 0);
  const alternativesNoticeablyWorse = wpGap === null ? matchesBest : wpGap >= 8;
  if (isSacrifice && loss <= 2 && leadsToAdvantage && alternativesNoticeablyWorse) {
    return 'brilliant';
  }

  // --- GREAT (Замечательный !): ONLY good move where all alternatives noticeably worsen position ---
  if (!isNormalOpeningMove && loss <= 2 && wpGap !== null && wpGap >= 12) {
    return 'great';
  }

  // --- FORESIGHT (Предусмотрительный — коричневая книжка): quiet prophylactic / preparatory move ---
  if (isProphylactic && loss <= 5 && !matchesBest) {
    return 'foresight';
  }

  // --- EXACT LICHESS WIN% LOSS THRESHOLDS ---
  if (loss <= 2) return 'best';
  if (loss <= 5) return 'excellent';
  if (loss <= 10) return 'good';
  if (loss <= 15) return 'inaccuracy';
  if (loss <= 25) return 'mistake';
  return 'blunder';
}

/** Backward-compatible simpler classifier (used by Trainer) */
export function classifyMove(cpLoss: number | null, isSacrifice: boolean = false): MoveClassification {
  if (cpLoss === null) return null;
  return classifyDetailedMove({
    cpLoss,
    playedUci: '',
    bestUci: '',
    isSacrifice,
    evalBeforeSide: 0,
    evalAfterSide: -cpLoss,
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

/**
 * White's Win% bar fill (0..100%) using the exact Lichess Win% curve.
 * Forced mates show full 100% / 0% cleanly instead of getting stuck at 98% / 2%.
 */
export function evalToPercent(cp: number, mate: number | null = null): number {
  if (mate !== null || Math.abs(cp) >= 9500) {
    return winProbability(cp, mate);
  }
  const pct = winProbability(cp, null);
  return Math.max(1, Math.min(99, pct));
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
 * Evaluate a single transition from fenBefore -> move -> fenAfter and classify it
 * using exact Lichess Win% thresholds + Chess.com Brilliant/Great/Foresight rules.
 */
export function evaluatePlayedMove(
  fenBefore: string,
  from: string,
  to: string,
  promotion?: string,
): {
  classification: MoveClassification;
  cpLoss: number;
  winPctLoss: number;
  evalBeforeWhite: number;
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
    const evalBefore = evaluatePositionWithBestMove(fenBefore, 3);
    return {
      classification: null,
      cpLoss: 0,
      winPctLoss: 0,
      evalBeforeWhite: evalBefore.score,
      evalAfterWhite: evalBefore.score,
      mateAfter: evalBefore.mate,
      bestMoveBefore: evalBefore.bestMove,
      bestMoveBeforeSan: evalBefore.bestMoveSan,
    };
  }

  const playedUci = mv.from + mv.to + (mv.promotion || '');
  const isCheckmateMove = afterGame.isCheckmate();

  // Consistent depth-3 same-budget evaluation comparing cp_best vs cp_made fairly!
  const evalBefore = evaluatePositionWithBestMove(fenBefore, 3, playedUci);
  const playedWhiteScore = isCheckmateMove
    ? sign * 10000
    : (typeof evalBefore.playedScore === 'number' ? evalBefore.playedScore : evalBefore.score);

  const sideBefore = sign * evalBefore.score;
  const sideAfter = sign * playedWhiteScore;
  const cpLoss = isCheckmateMove ? 0 : calculateCpLoss(sideBefore, sideAfter);
  const matchesBest = Boolean(evalBefore.bestMove && playedUci === evalBefore.bestMove);
  const winPctLoss = isCheckmateMove || matchesBest
    ? 0
    : Math.max(0, winProbability(sideBefore) - winProbability(sideAfter));

  const bestGapCp = evalBefore.secondBestScore !== null
    ? Math.max(0, sign * (evalBefore.score - evalBefore.secondBestScore))
    : null;

  // Exact SEE checks on capture AND destination square after the move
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
    winPctLoss,
    evalBeforeWhite: evalBefore.score,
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

/**
 * Classify a move using REAL Stockfish 19 NNUE WASM evaluations (depth 15–16)
 * for `fenBefore` and `fenAfter`, combining exact Stockfish Centipawn Loss with
 * Lichess Win% thresholds and Brilliant/Great/Foresight rules.
 */
export function classifyMoveFromStockfish(
  fenBefore: string,
  from: string,
  to: string,
  promotion: string | undefined,
  evalBefore: EvalResult,
  evalAfter: EvalResult,
): {
  classification: MoveClassification;
  cpLoss: number;
  winPctLoss: number;
  evalBeforeWhite: number;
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
    return {
      classification: null,
      cpLoss: 0,
      winPctLoss: 0,
      evalBeforeWhite: evalBefore.score,
      evalAfterWhite: evalBefore.score,
      mateAfter: evalBefore.mate,
      bestMoveBefore: evalBefore.bestMove,
      bestMoveBeforeSan: evalBefore.bestMoveSan,
    };
  }

  const playedUci = mv.from + mv.to + (mv.promotion || '');
  const isCheckmateMove = afterGame.isCheckmate();
  const playedWhiteScore = isCheckmateMove ? sign * 10000 : evalAfter.score;

  const sideBefore = sign * evalBefore.score;
  const sideAfter = sign * playedWhiteScore;
  const cpLoss = isCheckmateMove ? 0 : calculateCpLoss(sideBefore, sideAfter);
  const matchesBest = Boolean(evalBefore.bestMove && playedUci === evalBefore.bestMove);
  const winPctLoss = isCheckmateMove || matchesBest
    ? 0
    : Math.max(0, winProbability(sideBefore, evalBefore.mate) - winProbability(sideAfter, evalAfter.mate));

  const bestGapCp = evalBefore.secondBestScore !== null
    ? Math.max(0, sign * (evalBefore.score - evalBefore.secondBestScore))
    : null;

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

  const isCastle = mv.flags.includes('k') || mv.flags.includes('q');
  const isMinorDeveloping =
    (mv.piece === 'n' || mv.piece === 'b') &&
    ((side === 'w' && mv.from[1] === '1') || (side === 'b' && mv.from[1] === '8'));
  const isCenterPawn = mv.piece === 'p' && OPENING_PAWN_TARGETS.has(mv.to);
  const isNormalOpeningMove =
    fullMoveNum <= 6 &&
    !isHangingPieceMove &&
    (isMinorDeveloping || isCenterPawn || isCastle);

  const movedVal = PIECE_VALUES[mv.piece] || 0;
  const capturedVal = mv.captured ? (PIECE_VALUES[mv.captured] || 0) : 0;
  const targetStatus = isPieceEnPrise(afterGame, mv.to);
  const profitableThreat = maxProfitableThreatValue(afterGame, side);
  const isSacrifice =
    movedVal >= 300 &&
    movedVal > capturedVal &&
    (destHangingLoss >= 220 || (targetStatus.attacked && (!targetStatus.defended || targetStatus.cheapestAttacker < movedVal))) &&
    (sideAfter >= sideBefore - 30 || profitableThreat > movedVal || isCheckmateMove);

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

  return {
    classification,
    cpLoss,
    winPctLoss,
    evalBeforeWhite: evalBefore.score,
    evalAfterWhite: playedWhiteScore,
    mateAfter: isCheckmateMove ? 0 : evalAfter.mate,
    bestMoveBefore: evalBefore.bestMove,
    bestMoveBeforeSan: evalBefore.bestMoveSan,
  };
}

/**
 * Real Stockfish 19 WASM (depth 15–16) move evaluation for live move lists and replays.
 * Uses FEN cache when `fenBefore` was already analyzed live, falling back gracefully on error.
 */
export async function evaluatePlayedMoveStockfishAsync(
  fenBefore: string,
  from: string,
  to: string,
  promotion?: string,
  depth = 15,
) {
  try {
    const afterGame = new Chess(fenBefore);
    const mv = afterGame.move({ from, to, promotion: promotion || 'q' });
    if (!mv) return evaluatePlayedMoveAsync(fenBefore, from, to, promotion);
    const fenAfter = afterGame.fen();
    const evalBefore = await analyzePositionStockfish(fenBefore, {
      depth,
      movetimeMs: 650,
      multiPv: 2,
      priority: 'background',
    });
    const evalAfter = afterGame.isCheckmate() || afterGame.isDraw()
      ? {
          score: afterGame.isCheckmate() ? (mv.color === 'w' ? 10000 : -10000) : 0,
          bestMove: '',
          bestMoveSan: '',
          mate: afterGame.isCheckmate() ? 0 : null,
          depth: 0,
          secondBestScore: null,
        }
      : await analyzePositionStockfish(fenAfter, {
          depth,
          movetimeMs: 650,
          multiPv: 1,
          priority: 'background',
        });
    return classifyMoveFromStockfish(fenBefore, from, to, mv.promotion, evalBefore, evalAfter);
  } catch {
    return evaluatePlayedMoveAsync(fenBefore, from, to, promotion);
  }
}
