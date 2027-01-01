import { useState, useCallback } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { evaluatePositionWithBestMove } from '../lib/stockfish';
import { formatEval } from '../lib/evaluation';

interface TrainerProps {
  onClose: () => void;
}

export default function Trainer({ onClose }: TrainerProps) {
  const [game, setGame] = useState(new Chess());
  const [moveHistory, setMoveHistory] = useState<{ san: string; eval: number; from: string; to: string }[]>([]);
  const [showBestMove, setShowBestMove] = useState(false);
  const [currentEval, setCurrentEval] = useState<number>(0.25);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [bestMoveHint, setBestMoveHint] = useState<string>('');

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!move) return;

    // Evaluate position after move
    const evalResult = evaluatePositionWithBestMove(gameCopy.fen());
    const newEval = evalResult.score / 100;

    setMoveHistory(prev => [...prev, { san: move.san, eval: newEval, from, to }]);
    setGame(gameCopy);
    setCurrentEval(newEval);
    setShowBestMove(false);
    setBestMoveHint('');
  }, [game]);

  function getEvalColor(evalScore: number): string {
    const absEval = Math.abs(evalScore);
    if (absEval < 0.3) return '#22C55E';
    if (absEval < 0.7) return '#84CC16';
    if (absEval < 1.5) return '#EAB308';
    if (absEval < 2.5) return '#F97316';
    return '#EF4444';
  }

  function getEvalLabel(evalScore: number): string {
    const absEval = Math.abs(evalScore);
    if (absEval < 0.3) return 'Отлично';
    if (absEval < 0.7) return 'Хорошо';
    if (absEval < 1.5) return 'Неточность';
    if (absEval < 2.5) return 'Ошибка';
    return 'Зевок';
  }

  function undoMove() {
    if (moveHistory.length === 0) return;
    const newHistory = moveHistory.slice(0, -1);
    setMoveHistory(newHistory);
    
    // Replay from start
    const replayGame = new Chess();
    for (const m of newHistory) {
      replayGame.move({ from: m.from, to: m.to });
    }
    setGame(replayGame);
    
    const lastEval = newHistory.length > 0 ? newHistory[newHistory.length - 1].eval : 0.25;
    setCurrentEval(lastEval);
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
    setBestMoveHint(evalResult.bestMove || 'Нет хода');
    setShowBestMove(true);
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 900 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🎓 Режим тренера</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>
        
        <div className="modal__body" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20 }}>
          {/* Board */}
          <div>
            <ChessBoard
              game={game}
              onMove={handleMove}
              playerColor={playerColor}
              lastMove={moveHistory.length > 0 ? { from: moveHistory[moveHistory.length - 1].from, to: moveHistory[moveHistory.length - 1].to } : null}
            />
            
            {/* Color switcher */}
            <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                className={`btn btn--sm ${playerColor === 'w' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => { setPlayerColor('w'); resetGame(); }}
              >
                ♔ Играть белыми
              </button>
              <button
                className={`btn btn--sm ${playerColor === 'b' ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => { setPlayerColor('b'); resetGame(); }}
              >
                ♚ Играть чёрными
              </button>
            </div>
          </div>

          {/* Analysis panel */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* Current evaluation */}
            <div style={{ padding: 12, background: '#F9FAFB', borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                Оценка позиции
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 24, fontWeight: 700, color: getEvalColor(currentEval) }}>
                  {currentEval > 0 ? '+' : ''}{currentEval.toFixed(2)}
                </span>
                <span style={{ fontSize: 12, color: getEvalColor(currentEval), fontWeight: 600 }}>
                  {getEvalLabel(currentEval)}
                </span>
              </div>
            </div>

            {/* Best move hint */}
            {showBestMove && bestMoveHint && (
              <div style={{ padding: 12, background: '#EEF2FF', borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                  Лучший ход
                </div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: '#4F46E5' }}>
                  {bestMoveHint}
                </div>
              </div>
            )}

            {/* Controls */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn btn--sm btn--primary" onClick={showBestMoveHint}>
                💡 Показать лучший ход
              </button>
              <button className="btn btn--sm btn--secondary" onClick={undoMove} disabled={moveHistory.length === 0}>
                ↩ Отменить ход
              </button>
              <button className="btn btn--sm btn--secondary" onClick={resetGame}>
                🔄 Новая партия
              </button>
            </div>

            {/* Move history */}
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                История ходов ({moveHistory.length})
              </div>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                {moveHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: '#9CA3AF', textAlign: 'center', padding: 20 }}>
                    Сделайте первый ход
                  </div>
                )}
                {moveHistory.map((m, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', fontSize: 13, borderBottom: '1px solid #F3F4F6' }}>
                    <div>
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, marginRight: 8 }}>
                        {Math.floor(i / 2) + 1}{i % 2 === 0 ? '.' : '...'} {m.san}
                      </span>
                    </div>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: getEvalColor(m.eval), fontWeight: 600 }}>
                      {m.eval > 0 ? '+' : ''}{m.eval.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Tips */}
            <div style={{ padding: 12, background: '#FEF3C7', borderRadius: 10, fontSize: 12 }}>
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
