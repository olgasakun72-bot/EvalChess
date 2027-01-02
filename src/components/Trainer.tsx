import { useState, useCallback } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import SvgIcon from './SvgIcon';
import { evaluatePositionWithBestMove } from '../lib/stockfish';
import { calculateCpLoss, classifyMove, getBadgeColor, getBadgeLabel } from '../lib/evaluation';
import type { MoveClassification } from '../lib/types';
import { playMove, playCapture } from '../lib/sounds';

interface TrainerProps {
  onClose: () => void;
}

interface TrainerMove {
  san: string;
  eval: number;
  cpLoss: number;
  classification: MoveClassification;
  from: string;
  to: string;
  promotion?: string;
}

export default function Trainer({ onClose }: TrainerProps) {
  const [game, setGame] = useState(() => new Chess());
  const [moveHistory, setMoveHistory] = useState<TrainerMove[]>([]);
  const [showBestMove, setShowBestMove] = useState(false);
  const [currentEval, setCurrentEval] = useState<number>(0.25);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [bestMoveHint, setBestMoveHint] = useState<string>('');

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    const evalBefore = evaluatePositionWithBestMove(game.fen()).score;
    const gameCopy = new Chess(game.fen());
    let move;
    try {
      move = gameCopy.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return;
    }
    if (!move) return;
    if (move.captured) playCapture();
    else playMove();

    const evalAfter = evaluatePositionWithBestMove(gameCopy.fen()).score;
    const sign = move.color === 'w' ? 1 : -1;
    const cpLoss = calculateCpLoss(sign * evalBefore, sign * evalAfter);
    const classification = classifyMove(cpLoss);
    const newEval = evalAfter / 100;

    setMoveHistory(prev => [...prev, {
      san: move.san,
      eval: newEval,
      cpLoss,
      classification,
      from,
      to,
      promotion: move.promotion,
    }]);
    setGame(gameCopy);
    setCurrentEval(newEval);
    setShowBestMove(false);
    setBestMoveHint('');
  }, [game]);

  function getClassificationColor(cls: MoveClassification): string {
    return getBadgeColor(cls);
  }

  function undoMove() {
    if (moveHistory.length === 0) return;
    const newHistory = moveHistory.slice(0, -1);
    setMoveHistory(newHistory);

    const replayGame = new Chess();
    for (const m of newHistory) {
      replayGame.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
    }
    setGame(replayGame);
    setCurrentEval(newHistory.length > 0 ? newHistory[newHistory.length - 1].eval : 0.25);
    setShowBestMove(false);
    setBestMoveHint('');
  }

  function resetGame() {
    setGame(new Chess());
    setMoveHistory([]);
    setCurrentEval(0.25);
    setShowBestMove(false);
    setBestMoveHint('');
  }

  function showBestMoveHint() {
    const evalResult = evaluatePositionWithBestMove(game.fen());
    if (!evalResult.bestMove) {
      setBestMoveHint('Нет ходов');
    } else {
      let label = evalResult.bestMove;
      try {
        const tmp = new Chess(game.fen());
        const mv = tmp.move({
          from: evalResult.bestMove.slice(0, 2),
          to: evalResult.bestMove.slice(2, 4),
          promotion: evalResult.bestMove[4] || undefined,
        });
        if (mv) label = `${mv.san} (${evalResult.bestMove})`;
      } catch { /* fallback to UCI */ }
      setBestMoveHint(label);
    }
    setShowBestMove(true);
  }

  const lastEntry = moveHistory.length > 0 ? moveHistory[moveHistory.length - 1] : null;
  const lastColor = getClassificationColor(lastEntry?.classification ?? null);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 900 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">
            <SvgIcon name="trainer" size={18} /> Режим тренера
          </h3>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">
            <SvgIcon name="close" size={16} />
          </button>
        </div>

        <div className="modal__body trainer-layout">
          <div>
            <ChessBoard
              game={game}
              onMove={handleMove}
              playerColor={playerColor}
              lastMove={lastEntry ? { from: lastEntry.from, to: lastEntry.to } : null}
            />

            <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                className={`btn btn--sm ${playerColor === 'w' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => { setPlayerColor('w'); resetGame(); }}
              >
                <SvgIcon name="king-white" size={14} /> Вид за белых
              </button>
              <button
                className={`btn btn--sm ${playerColor === 'b' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => { setPlayerColor('b'); resetGame(); }}
              >
                <SvgIcon name="king-black" size={14} /> Вид за чёрных
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ padding: 12, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                Оценка позиции
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 24, fontWeight: 700, color: 'var(--text)' }}>
                  {currentEval > 0 ? '+' : ''}{currentEval.toFixed(2)}
                </span>
                {lastEntry?.classification && (
                  <span style={{ fontSize: 12, color: lastColor, fontWeight: 700 }}>
                    {getBadgeLabel(lastEntry.classification)}
                  </span>
                )}
              </div>
            </div>

            {showBestMove && bestMoveHint && (
              <div style={{ padding: 12, background: 'var(--accent-light)', borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                  Лучший ход
                </div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 16, fontWeight: 700, color: 'var(--accent)' }}>
                  {bestMoveHint}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn btn--sm btn--primary" onClick={showBestMoveHint}>
                <SvgIcon name="analyze" size={14} /> Показать лучший ход
              </button>
              <button className="btn btn--sm btn--secondary" onClick={undoMove} disabled={moveHistory.length === 0}>
                <SvgIcon name="step-prev" size={14} /> Отменить ход
              </button>
              <button className="btn btn--sm btn--secondary" onClick={resetGame}>
                <SvgIcon name="flip" size={14} /> Новая партия
              </button>
            </div>

            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                История ходов ({moveHistory.length})
              </div>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                {moveHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: 'var(--text-light)', textAlign: 'center', padding: 20 }}>
                    Сделайте первый ход
                  </div>
                )}
                {moveHistory.map((m, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
                      {Math.floor(i / 2) + 1}{i % 2 === 0 ? '.' : '...'} {m.san}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: getClassificationColor(m.classification), fontWeight: 600 }}>
                      {m.eval > 0 ? '+' : ''}{m.eval.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: 12, background: 'var(--yellow-light)', borderRadius: 10, fontSize: 12 }}>
              <strong>💡 Советы:</strong>
              <ul style={{ margin: '8px 0 0 16px', padding: 0 }}>
                <li>Контролируйте центр (e4, d4, e5, d5)</li>
                <li>Развивайте лёгкие фигуры (коней и слонов)</li>
                <li>Делайте рокировку рано</li>
                <li>Не ходите одной фигурой дважды в дебюте</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
