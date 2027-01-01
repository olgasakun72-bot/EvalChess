import { useState, useEffect, useCallback } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import SvgIcon from './SvgIcon';
import { getRandomPuzzle, type Puzzle } from '../lib/puzzles';

interface PuzzlesProps {
  onClose: () => void;
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [currentPuzzle, setCurrentPuzzle] = useState<Puzzle | null>(null);
  const [game, setGame] = useState<Chess | null>(null);
  const [moveIdx, setMoveIdx] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [solved, setSolved] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [solvedCount, setSolvedCount] = useState(0);

  const loadNewPuzzle = useCallback((level: 'easy' | 'medium' | 'hard', excludeId?: string) => {
    const puzzle = getRandomPuzzle(level, excludeId);
    setCurrentPuzzle(puzzle);
    setGame(new Chess(puzzle.fen));
    setMoveIdx(0);
    setLastMove(null);
    setSolved(false);
    setWrongMove(false);
    setShowHint(false);
  }, []);

  useEffect(() => {
    loadNewPuzzle(difficulty);
  }, [difficulty, loadNewPuzzle]);

  function handleDifficultyChange(d: 'easy' | 'medium' | 'hard') {
    setDifficulty(d);
    setSolvedCount(0);
  }

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved || !game || !currentPuzzle) return;

    const expectedMove = currentPuzzle.solution[moveIdx];
    const madeMove = from + to + (expectedMove.length === 5 ? (promotion || 'q') : '');

    // Try executing the move to also accept any alternate mate-in-1 if applicable
    const gameCopy = new Chess(game.fen());
    let move;
    try {
      move = gameCopy.move({ from, to, promotion: promotion || 'q' });
    } catch {
      move = null;
    }
    if (!move) return;

    const isExpected = madeMove === expectedMove;
    const isAltMate = currentPuzzle.solution.length === 1 && currentPuzzle.theme.includes('Мат') && gameCopy.isCheckmate();

    if (!isExpected && !isAltMate) {
      setWrongMove(true);
      setTimeout(() => setWrongMove(false), 1500);
      return;
    }

    setGame(gameCopy);
    setLastMove({ from, to });
    const nextIdx = moveIdx + 1;
    setMoveIdx(nextIdx);

    if (nextIdx >= currentPuzzle.solution.length) {
      setSolved(true);
      setSolvedCount(prev => prev + 1);
    }
  }

  if (!currentPuzzle || !game) {
    return null;
  }

  // Keep orientation fixed to the side to move in the starting puzzle position
  const puzzleSide: 'w' | 'b' = currentPuzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">
            <SvgIcon name="puzzle" size={18} /> Шахматные задачи
          </h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: '#6B7280' }}>
              Решено: <strong style={{ color: '#22C55E' }}>{solvedCount}</strong>
            </span>
            <button className="modal__close" onClick={onClose} aria-label="Закрыть">
              <SvgIcon name="close" size={16} />
            </button>
          </div>
        </div>

        <div className="modal__body">
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {(['easy', 'medium', 'hard'] as const).map(d => (
              <button
                key={d}
                className={`btn btn--sm ${difficulty === d ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => handleDifficultyChange(d)}
              >
                {d === 'easy' ? 'Лёгкие' : d === 'medium' ? 'Средние' : 'Сложные'}
              </button>
            ))}
          </div>

          <div style={{ marginBottom: 16, padding: 12, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontWeight: 600 }}>{currentPuzzle.title}</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: 'var(--text-muted)' }}>
                Рейтинг: {currentPuzzle.rating}
              </span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Тема: {currentPuzzle.theme} · Ход {puzzleSide === 'w' ? 'белых' : 'чёрных'}
            </div>
          </div>

          <div style={{ position: 'relative', maxWidth: 520, margin: '0 auto' }}>
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved}
              playerColor={puzzleSide}
              lastMove={lastMove}
            />
            {wrongMove && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(239, 68, 68, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <SvgIcon name="defeat" size={18} /> Неправильно!
              </div>
            )}
            {solved && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(34, 197, 94, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', gap: 8,
              }}>
                <SvgIcon name="check" size={18} /> Решено!
              </div>
            )}
          </div>

          {!solved && !showHint && (
            <button
              className="btn btn--sm btn--secondary"
              style={{ marginTop: 16 }}
              onClick={() => setShowHint(true)}
            >
              <SvgIcon name="analyze" size={14} /> Подсказка
            </button>
          )}
          {showHint && (
            <div style={{ marginTop: 12, padding: 10, background: 'var(--yellow-light)', borderRadius: 8, fontSize: 13 }}>
              <strong>Подсказка:</strong> {currentPuzzle.hint}
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn--secondary" onClick={() => loadNewPuzzle(difficulty, currentPuzzle.id)}>
            <SvgIcon name="flip" size={14} /> Другая задача
          </button>
          <button className="btn btn--primary" onClick={onClose}>
            Выйти
          </button>
        </div>
      </div>
    </div>
  );
}
