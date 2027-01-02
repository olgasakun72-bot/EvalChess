import { useState, useMemo, useEffect } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import EvalSection from './EvalSection';
import MovesList from './MovesList';
import SvgIcon from './SvgIcon';
import { evaluatePositionWithBestMove } from '../lib/stockfish';
import { analyzePositionStockfish } from '../lib/stockfishWasm';
import {
  calculateGameAccuracy,
  evaluatePlayedMove,
  getBadgeColor,
  getBadgeIconUrl,
  getBadgeLabel,
  winProbability,
} from '../lib/evaluation';
import type { ArchivedGame, Arrow, EvalState, MoveClassification, MoveRecord } from '../lib/types';

interface ReplayModalProps {
  game: ArchivedGame;
  onClose: () => void;
}

interface AnalyzedStep {
  fenBefore: string;
  fenAfter: string;
  from: string;
  to: string;
  san: string;
  color: 'w' | 'b';
  classification: MoveClassification;
  cpLoss: number;
  winPctLoss: number;
  evalBeforeWhite: number;
  evalAfterWhite: number;
  mateAfter: number | null;
  bestMoveBefore: string;
  bestMoveBeforeSan: string;
}

export default function ReplayModal({ game, onClose }: ReplayModalProps) {
  const [ply, setPly] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Instant analysis: reuse already-analyzed MoveRecords stored on ArchivedGame.moves,
  // only running engine evaluation for any un-analyzed moves (e.g. legacy PGN-only archives).
  const { steps, initialEval } = useMemo(() => {
    const list: AnalyzedStep[] = [];
    const startChess = new Chess(game.initialFen || undefined);
    const initEv = evaluatePositionWithBestMove(startChess.fen(), 3);

    try {
      const chess = new Chess(game.initialFen || undefined);
      const rawMoves: {
        from: string;
        to: string;
        promotion?: string;
        san?: string;
        cached?: MoveRecord;
      }[] = [];

      if (game.moves && game.moves.length > 0) {
        for (const m of game.moves) {
          rawMoves.push({ from: m.from, to: m.to, san: m.san, cached: m });
        }
      } else if (game.pgn) {
        const tmp = new Chess(game.initialFen || undefined);
        for (const token of game.pgn.split(/\s+/)) {
          if (!token || /^\d+\.$/.test(token) || token === '...') continue;
          let mv;
          try { mv = tmp.move(token); } catch { break; }
          if (!mv) break;
          rawMoves.push({ from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san });
        }
      }

      for (const item of rawMoves) {
        const fenBefore = chess.fen();
        let mv;
        try {
          mv = chess.move({ from: item.from, to: item.to, promotion: item.promotion || 'q' });
        } catch {
          break;
        }
        if (!mv) break;

        const c = item.cached;
        if (
          c &&
          c.classification &&
          typeof c.evaluation === 'number' &&
          typeof c.cpLoss === 'number' &&
          c.bestMove
        ) {
          const mateAfter = Math.abs(c.evaluation) >= 9800
            ? (c.evaluation >= 0 ? 1 : -1)
            : null;
          const sign = mv.color === 'w' ? 1 : -1;
          const evalBeforeWhite = typeof c.evalBeforeWhite === 'number'
            ? c.evalBeforeWhite
            : c.evaluation + sign * c.cpLoss;
          const winPctLoss = typeof c.winPctLoss === 'number'
            ? c.winPctLoss
            : Math.max(0, winProbability(sign * evalBeforeWhite) - winProbability(sign * c.evaluation));
          list.push({
            fenBefore,
            fenAfter: chess.fen(),
            from: mv.from,
            to: mv.to,
            san: mv.san,
            color: mv.color,
            classification: c.classification,
            cpLoss: c.cpLoss,
            winPctLoss,
            evalBeforeWhite,
            evalAfterWhite: c.evaluation,
            mateAfter,
            bestMoveBefore: c.bestMove,
            bestMoveBeforeSan: c.bestMoveSan || c.bestMove,
          });
        } else {
          const analyzed = evaluatePlayedMove(fenBefore, mv.from, mv.to, mv.promotion);
          list.push({
            fenBefore,
            fenAfter: chess.fen(),
            from: mv.from,
            to: mv.to,
            san: mv.san,
            color: mv.color,
            classification: analyzed.classification,
            cpLoss: analyzed.cpLoss,
            winPctLoss: analyzed.winPctLoss,
            evalBeforeWhite: analyzed.evalBeforeWhite,
            evalAfterWhite: analyzed.evalAfterWhite,
            mateAfter: analyzed.mateAfter,
            bestMoveBefore: analyzed.bestMoveBefore,
            bestMoveBeforeSan: analyzed.bestMoveBeforeSan,
          });
        }
      }
    } catch { /* fallback to empty */ }

    return { steps: list, initialEval: initEv };
  }, [game]);

  // Keyboard navigation (← / → / Home / End / Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); setPly(p => Math.max(0, p - 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setPly(p => Math.min(steps.length, p + 1)); }
      else if (e.key === 'Home') { e.preventDefault(); setPly(0); }
      else if (e.key === 'End') { e.preventDefault(); setPly(steps.length); }
      else if (e.key === 'Escape') { onClose(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [steps.length, onClose]);

  const currentStep = ply === 0 ? null : steps[ply - 1];
  const nextStep = ply < steps.length ? steps[ply] : null;

  const boardGame = useMemo(
    () => (currentStep ? new Chess(currentStep.fenAfter) : new Chess(game.initialFen || undefined)),
    [currentStep, game.initialFen],
  );
  const displayedReplayFen = boardGame.fen();
  const [liveSfEval, setLiveSfEval] = useState<{ fen: string; eval: EvalState } | null>(null);

  useEffect(() => {
    let cancelled = false;
    analyzePositionStockfish(displayedReplayFen, {
      depth: 15,
      movetimeMs: 750,
      multiPv: 2,
      priority: 'live',
    }).then(res => {
      if (cancelled) return;
      setLiveSfEval({
        fen: displayedReplayFen,
        eval: {
          score: res.score,
          bestMove: res.bestMove || '',
          bestMoveSan: res.bestMoveSan || '',
          secondBestMove: res.secondBestMove,
          secondBestMoveSan: res.secondBestMoveSan,
          mate: res.mate,
          depth: res.depth,
        },
      });
    }).catch(() => { /* keep cached/fallback eval */ });
    return () => { cancelled = true; };
  }, [displayedReplayFen]);

  // Best move for the CURRENT displayed position (real Stockfish 19 WASM when ready, instant fallback otherwise)
  const currentEval: EvalState = useMemo(() => {
    if (liveSfEval && liveSfEval.fen === displayedReplayFen) {
      return liveSfEval.eval;
    }
    if (!currentStep) {
      return {
        score: initialEval.score,
        bestMove: initialEval.bestMove,
        bestMoveSan: initialEval.bestMoveSan,
        mate: initialEval.mate,
        depth: initialEval.depth,
      };
    }
    if (nextStep) {
      return {
        score: currentStep.evalAfterWhite,
        bestMove: nextStep.bestMoveBefore,
        bestMoveSan: nextStep.bestMoveBeforeSan,
        mate: currentStep.mateAfter,
        depth: 15,
      };
    }
    const endEval = evaluatePositionWithBestMove(currentStep.fenAfter, 2);
    return {
      score: endEval.score,
      bestMove: endEval.bestMove,
      bestMoveSan: endEval.bestMoveSan,
      mate: endEval.mate,
      depth: endEval.depth,
    };
  }, [liveSfEval, displayedReplayFen, currentStep, nextStep, initialEval]);

  // Draw green arrow for strictly-legal best move in current position (History only!)
  const bestMoveArrows: Arrow[] = useMemo(() => {
    const bm = currentEval.bestMove;
    if (!bm || bm.length < 4) return [];
    return [{ from: bm.slice(0, 2), to: bm.slice(2, 4), color: '#16A34A', teamId: 0 }];
  }, [currentEval.bestMove]);

  const moveRecords: MoveRecord[] = useMemo(
    () =>
      steps.map((s, idx) => ({
        san: s.san,
        from: s.from,
        to: s.to,
        color: s.color,
        playerIndex: idx,
        evaluation: s.evalAfterWhite,
        bestMove: s.bestMoveBefore,
        bestMoveSan: s.bestMoveBeforeSan,
        cpLoss: s.cpLoss,
        classification: s.classification,
      })),
    [steps],
  );

  const summary = useMemo(() => {
    const counts: Record<string, number> = {
      brilliant: 0, great: 0, best: 0, excellent: 0, good: 0, foresight: 0, inaccuracy: 0, mistake: 0, blunder: 0,
    };
    for (const s of steps) {
      if (s.classification && counts[s.classification] !== undefined) {
        counts[s.classification]++;
      }
    }
    return counts;
  }, [steps]);

  const displayedAccuracy = useMemo(() => {
    if (Object.keys(game.accuracy).length > 0) return game.accuracy;
    const whiteEntries = steps
      .filter(s => s.color === 'w')
      .map(s => ({ winPctBefore: winProbability(s.evalBeforeWhite), winPctLoss: s.winPctLoss }));
    const blackEntries = steps
      .filter(s => s.color === 'b')
      .map(s => ({ winPctBefore: winProbability(-s.evalBeforeWhite), winPctLoss: s.winPctLoss }));
    const out: Record<string, number> = {};
    if (whiteEntries.length > 0) out['Белые'] = calculateGameAccuracy(whiteEntries);
    if (blackEntries.length > 0) out['Чёрные'] = calculateGameAccuracy(blackEntries);
    return out;
  }, [game.accuracy, steps]);

  const lastMove = currentStep ? { from: currentStep.from, to: currentStep.to } : null;
  const moveBadge = currentStep?.classification
    ? { sq: currentStep.to, classification: currentStep.classification }
    : null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--replay" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h3 className="modal__title">
              <SvgIcon name="history" size={19} /> Разбор партии — {game.players.join(' vs ')}
            </h3>
            <div className="replay-subtitle">
              <span>{game.date}</span>
              <span>· {game.mode === '2v2' ? '2×2' : '1×1'}</span>
            </div>
          </div>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">
            <SvgIcon name="close" size={16} />
          </button>
        </div>

        <div className="modal__body replay-layout">
          <div className="replay-board-col">
            <ChessBoard
              game={boardGame}
              onMove={() => false}
              disabled
              playerColor={flipped ? 'b' : 'w'}
              lastMove={lastMove}
              moveBadge={moveBadge}
              arrows={bestMoveArrows}
            />

            <div className="replay-controls">
              <button className="replay-btn" onClick={() => setPly(0)} disabled={ply === 0} title="В начало (Home)">
                <SvgIcon name="step-first" size={16} />
              </button>
              <button className="replay-btn" onClick={() => setPly(p => Math.max(0, p - 1))} disabled={ply === 0} title="Назад (←)">
                <SvgIcon name="step-prev" size={16} />
              </button>
              <span className="replay-move-number">{ply} / {steps.length}</span>
              <button className="replay-btn" onClick={() => setPly(p => Math.min(steps.length, p + 1))} disabled={ply >= steps.length} title="Вперёд (→)">
                <SvgIcon name="step-next" size={16} />
              </button>
              <button className="replay-btn" onClick={() => setPly(steps.length)} disabled={ply >= steps.length} title="В конец (End)">
                <SvgIcon name="step-last" size={16} />
              </button>
              <button className="replay-btn" onClick={() => setFlipped(f => !f)} title="Перевернуть доску">
                <SvgIcon name="flip" size={16} />
              </button>
            </div>
          </div>

          <div className="replay-info-col">
            {/* Advantage + Best Move (shown ONLY in History!) */}
            <div className="card replay-eval-card">
              <EvalSection eval={currentEval} showBestMove />
            </div>

            {/* Played move breakdown */}
            {currentStep && (
              <div className="replay-move-card">
                <div className="replay-move-card__top">
                  <span className="replay-move-card__played">
                    Ход {Math.floor((ply - 1) / 2) + 1}{currentStep.color === 'w' ? '.' : '…'} <strong>{currentStep.san}</strong>
                  </span>
                  {currentStep.classification && (() => {
                    const iconUrl = getBadgeIconUrl(currentStep.classification);
                    return (
                      <span
                        className="replay-move-card__badge"
                        style={{ background: getBadgeColor(currentStep.classification) }}
                        title={getBadgeLabel(currentStep.classification)}
                      >
                        {iconUrl && <img src={iconUrl} alt="" className="replay-badge-svg" draggable={false} />}
                        <span>{getBadgeLabel(currentStep.classification)}</span>
                      </span>
                    );
                  })()}
                </div>
                <div className="replay-move-card__meta">
                  <span>
                    Лучший ход был:{' '}
                    <strong>
                      {currentStep.bestMoveBeforeSan || currentStep.bestMoveBefore || '—'}
                    </strong>
                  </span>
                  {currentStep.winPctLoss > 0.5 && (
                    <span>Потеря: −{currentStep.winPctLoss.toFixed(1)}% Win</span>
                  )}
                </div>
              </div>
            )}

            {/* Full clickable move list */}
            <div className="card replay-moves-card">
              <div className="replay-moves-card__title">Список ходов (нажмите на любой ход)</div>
              <MovesList
                moves={moveRecords}
                activeMoveIndex={ply - 1}
                onMoveClick={idx => setPly(idx + 1)}
              />
            </div>

            {/* Badge & accuracy summary */}
            <div className="replay-summary">
              {Object.entries(displayedAccuracy).map(([name, acc]) => (
                <div key={name} className="replay-summary__acc">
                  <span>{name}</span>
                  <strong>{acc.toFixed(1)}%</strong>
                </div>
              ))}
              <div className="replay-summary__badges">
                {(['brilliant', 'great', 'best', 'excellent', 'good', 'foresight', 'inaccuracy', 'mistake', 'blunder'] as const).map(key => {
                  if (summary[key] <= 0) return null;
                  const iconUrl = getBadgeIconUrl(key);
                  return (
                    <span
                      key={key}
                      className="replay-summary__pill"
                      style={{ background: getBadgeColor(key) }}
                      title={getBadgeLabel(key)}
                    >
                      {iconUrl && <img src={iconUrl} alt="" className="replay-badge-svg" draggable={false} />}
                      <span>{summary[key]}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
