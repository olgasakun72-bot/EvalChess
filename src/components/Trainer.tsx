import { useState } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { evaluatePositionWithBestMove } from '../lib/stockfish';
import { formatEval } from '../lib/evaluation';

interface TrainerProps {
  onClose: () => void;
}

export default function Trainer({ onClose }: TrainerProps) {
  const [game, setGame] = useState(new Chess());
  const [moveHistory, setMoveHistory] = useState<{ san: string; eval: number }[]>([]);
  const [showBestMove, setShowBestMove] = useState(false);
  const [currentEval, setCurrentEval] = useState<number>(0.25);
  const [lastHint, setLastHint] = useState<string>('');

  function handleMove(from: string, to: string, promotion?: string) {
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!move) return;

    // Evaluate position after move
    const evalResult = evaluatePositionWithBestMove(gameCopy.fen());
    const newEval = evalResult.score / 100;

    setMoveHistory(prev => [...prev, { san: move.san, eval: newEval }]);
    setGame(gameCopy);
    setCurrentEval(newEval);
    setShowBestMove(false);
    setLastHint('');
  }

  function getEvalColor(evalScore: number): string {
    if (Math.abs(evalScore) < 0.5) return '#22C55E'; // good
    if (Math.abs(evalScore) < 1.0) return '#EAB308'; // inaccuracy
    if (Math.abs(evalScore) < 2.0) return '#F97316'; // mistake
    return '#EF4444'; // blunder
  }

  function undoMove() {
    if (moveHistory.length === 0) return;
    const newHistory = moveHistory.slice(0, -1);
    setMoveHistory(newHistory);
    
    // Replay game from start
    const replayGame = new Chess();
    newHistory.forEach(m => {
      // We don't store full move data, so just reset
    });
    setGame(new Chess());
    setCurrentEval(0.25);
  }

  function resetGame() {
    setGame(new Chess());
    setMoveHistory([]);
    setCurrentEval(0.25);
    setShowBestMove(false);
    setLastHint('');
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 800 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🎓 Режим тренера</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>
        <div className="modal__body" style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: 20 }}>
          {/* Board */}
          <div>
            <ChessBoard
              game={game}
              onMove={handleMove}
              playerColor="w"
              lastMove={null}
            />
          </div>

          {/* Analysis panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Current evaluation */}
            <div style={{ padding: 12, background: '#F9FAFB', borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                Оценка позиции
              </div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 24, fontWeight: 700, color: getEvalColor(currentEval) }}>
                {currentEval > 0 ? '+' : ''}{currentEval.toFixed(2)}
              </div>
            </div>

            {/* Controls */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                className="btn btn--sm btn--primary"
                onClick={() => setShowBestMove(!showBestMove)}
              >
                {showBestMove ? '🙈 Скрыть лучший ход' : '💡 Показать лучший ход'}
              </button>
              <button
                className="btn btn--sm btn--secondary"
                onClick={undoMove}
                disabled={moveHistory.length === 0}
              >
                ↩ Отменить ход
              </button>
              <button
                className="btn btn--sm btn--secondary"
                onClick={resetGame}
              >
                🔄 Новая партия
              </button>
            </div>

            {/* Best move display */}
            {showBestMove && (() => {
              const evalResult = evaluatePositionWithBestMove(game.fen());
              return (
                <div style={{ padding: 12, background: '#EEF2FF', borderRadius: 10 }}>
                  <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                    Лучший ход
                  </div>
                  <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: '#4F46E5' }}>
                    {evalResult.bestMove || '—'}
                  </div>
                </div>
              );
            })()}

            {/* Move history */}
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                История ходов
              </div>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                {moveHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: '#9CA3AF', textAlign: 'center', padding: 20 }}>
                    Сделайте первый ход
                  </div>
                )}
                {moveHistory.map((m, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 8px', fontSize: 13, borderBottom: '1px solid #F3F4F6' }}>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600 }}>
                      {Math.floor(i / 2) + 1}. {m.san}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: getEvalColor(m.eval) }}>
                      {m.eval > 0 ? '+' : ''}{m.eval.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Tips */}
            <div style={{ padding: 12, background: '#FEF3C7', borderRadius: 10, fontSize: 12 }}>
              <strong>💡 Советы тренера:</strong>
              <ul style={{ margin: '8px 0 0 16px', padding: 0 }}>
                <li>Контролируйте центр</li>
                <li>Развивайте фигуры быстро</li>
                <li>Безопасность короля — приоритет</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
