import { useState, useCallback } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { evaluatePositionWithBestMove } from '../lib/stockfish';
import { formatEval } from '../lib/evaluation';
import { playMove, playClick } from '../lib/sounds';

interface TrainerProps {
  onClose: () => void;
}

type TrainerMode = 'free' | 'mistakes';

export default function Trainer({ onClose }: TrainerProps) {
  const [mode, setMode] = useState<TrainerMode>('free');
  const [game, setGame] = useState(new Chess());
  const [moveHistory, setMoveHistory] = useState<{ san: string; eval: number; from: string; to: string; cpLoss?: number }[]>([]);
  const [showBestMove, setShowBestMove] = useState(false);
  const [currentEval, setCurrentEval] = useState<number>(0.25);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [bestMoveHint, setBestMoveHint] = useState<string>('');
  const [lastMistakeIdx, setLastMistakeIdx] = useState(-1);
  const [mistakes, setMistakes] = useState<number[]>([]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!move) return;

    playMove();
    const prevEval = mode === 'free' ? currentEval : (moveHistory.length > 0 ? moveHistory[moveHistory.length - 1].eval : 0.25);
    const evalResult = evaluatePositionWithBestMove(gameCopy.fen());
    const newEval = evalResult.score / 100;

    const cpLoss = Math.abs((prevEval * 100) - newEval * 100);
    const moveRecord = { san: move.san, eval: newEval, from, to, cpLoss };

    setMoveHistory(prev => [...prev, moveRecord]);
    setGame(gameCopy);
    setCurrentEval(newEval);
    setShowBestMove(false);
    setBestMoveHint('');

    if (mode === 'mistakes') {
      if (cpLoss > 200) {
        setMistakes(prev => [...prev, moveHistory.length]);
      }
    }
  }, [game, currentEval, moveHistory, mode]);

  function undoMove() {
    if (moveHistory.length === 0) return;
    const newHistory = moveHistory.slice(0, -1);
    setMoveHistory(newHistory);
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
    setLastMistakeIdx(-1);
    setMistakes([]);
  }

  function showBestMoveHint() {
    const evalResult = evaluatePositionWithBestMove(game.fen());
    setBestMoveHint(evalResult.bestMove || 'Нет хода');
    setShowBestMove(true);
  }

  function goToMistake(idx: number) {
    if (idx < 0 || idx >= moveHistory.length) return;
    const replayGame = new Chess();
    for (let i = 0; i < idx; i++) {
      const m = moveHistory[i];
      replayGame.move({ from: m.from, to: m.to });
    }
    setGame(replayGame);
    setLastMistakeIdx(idx);
    setCurrentEval(moveHistory[idx].eval);
  }

  function getEvalColor(v: number): string {
    const a = Math.abs(v);
    if (a < 0.3) return '#22C55E';
    if (a < 0.7) return '#84CC16';
    if (a < 1.5) return '#EAB308';
    if (a < 2.5) return '#F97316';
    return '#EF4444';
  }

  function getEvalLabel(v: number): string {
    const a = Math.abs(v);
    if (a < 0.3) return 'Отлично';
    if (a < 0.7) return 'Хорошо';
    if (a < 1.5) return 'Неточность';
    if (a < 2.5) return 'Ошибка';
    return 'Зевок';
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 900 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🎓 Режим тренера</h3>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className={`btn btn--sm ${mode === 'free' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setMode('free'); resetGame(); }}>
              ♟ Свободная игра
            </button>
            <button className={`btn btn--sm ${mode === 'mistakes' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setMode('mistakes'); resetGame(); }}>
              🎯 Работа над ошибками
            </button>
            <button className="modal__close" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="modal__body" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 20 }}>
          <div>
            <ChessBoard
              game={game}
              onMove={handleMove}
              playerColor={playerColor}
              lastMove={moveHistory.length > 0 ? { from: moveHistory[moveHistory.length - 1].from, to: moveHistory[moveHistory.length - 1].to } : null}
            />
            <div style={{ marginTop: 12, display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button className={`btn btn--sm ${playerColor === 'w' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setPlayerColor('w'); resetGame(); }}>
                ♔ Белые
              </button>
              <button className={`btn btn--sm ${playerColor === 'b' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setPlayerColor('b'); resetGame(); }}>
                ♚ Чёрные
              </button>
            </div>
            {lastMistakeIdx >= 0 && mode === 'mistakes' && (
              <div style={{ marginTop: 12, padding: 10, background: '#FEF3C7', borderRadius: 8, fontSize: 13 }}>
                🎯 Это позиция перед ошибкой. Найдите лучший ход вместо <strong>{moveHistory[lastMistakeIdx].san}</strong>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ padding: 12, background: '#F9FAFB', borderRadius: 10 }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>
                Оценка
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

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button className="btn btn--sm btn--primary" onClick={showBestMoveHint}>
                💡 Лучший ход
              </button>
              <button className="btn btn--sm btn--secondary" onClick={undoMove} disabled={moveHistory.length === 0}>
                ↩ Назад
              </button>
              <button className="btn btn--sm btn--secondary" onClick={resetGame}>
                🔄 Новая
              </button>
            </div>

            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{ fontSize: 11, color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
                История ({moveHistory.length})
                {mode === 'mistakes' && mistakes.length > 0 && <span style={{ color: '#EF4444' }}> • Ошибок: {mistakes.length}</span>}
              </div>
              <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                {moveHistory.length === 0 && (
                  <div style={{ fontSize: 12, color: '#9CA3AF', textAlign: 'center', padding: 20 }}>
                    Сделайте первый ход
                  </div>
                )}
                {moveHistory.map((m, i) => (
                  <div
                    key={i}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      padding: '6px 8px', fontSize: 13, borderBottom: '1px solid #F3F4F6',
                      background: mistakes.includes(i) ? '#FEE2E2' : 'transparent',
                      borderRadius: mistakes.includes(i) ? 4 : 0,
                      cursor: mode === 'mistakes' && mistakes.includes(i) ? 'pointer' : 'default',
                    }}
                    onClick={() => {
                      if (mode === 'mistakes' && mistakes.includes(i)) {
                        playClick();
                        goToMistake(i);
                      }
                    }}
                  >
                    <div>
                      <span style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 600, marginRight: 8 }}>
                        {Math.floor(i / 2) + 1}{i % 2 === 0 ? '.' : '...'} {m.san}
                      </span>
                      {m.cpLoss !== undefined && m.cpLoss > 200 && (
                        <span style={{ fontSize: 9, background: '#EF4444', color: 'white', padding: '1px 4px', borderRadius: 3 }}>
                          ЗЕВОК
                        </span>
                      )}
                    </div>
                    <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: getEvalColor(m.eval), fontWeight: 600 }}>
                      {m.eval > 0 ? '+' : ''}{m.eval.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: 12, background: '#FEF3C7', borderRadius: 10, fontSize: 12 }}>
              <strong>💡 Советы:</strong>
              <ul style={{ margin: '8px 0 0 16px', padding: 0 }}>
                <li>Контролируйте центр</li>
                <li>Развивайте лёгкие фигуры</li>
                <li>Делайте рокировку рано</li>
                <li>Не ходите одной фигурой дважды</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
