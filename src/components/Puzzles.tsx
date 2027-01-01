import { useState, useEffect } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { PUZZLES, getRandomPuzzle, type Puzzle } from '../lib/puzzles';

interface PuzzlesProps {
  onClose: () => void;
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [currentPuzzle, setCurrentPuzzle] = useState<Puzzle | null>(null);
  const [game, setGame] = useState<Chess | null>(null);
  const [moveIdx, setMoveIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [solvedCount, setSolvedCount] = useState(0);

  // Load a new puzzle
  useEffect(() => {
    loadNewPuzzle();
  }, [difficulty]);

  function loadNewPuzzle() {
    const puzzle = getRandomPuzzle(difficulty);
    setCurrentPuzzle(puzzle);
    setGame(new Chess(puzzle.fen));
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setShowHint(false);
  }

  function handleDifficultyChange(d: 'easy' | 'medium' | 'hard') {
    setDifficulty(d);
    setSolvedCount(0);
  }

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved || !game || !currentPuzzle) return;
    
    const expectedMove = currentPuzzle.solution[moveIdx];
    const madeMove = from + to;

    if (madeMove !== expectedMove) {
      setWrongMove(true);
      setTimeout(() => setWrongMove(false), 1500);
      return;
    }

    // Correct move
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!move) return;

    setGame(gameCopy);
    const nextIdx = moveIdx + 1;
    setMoveIdx(nextIdx);

    if (nextIdx >= currentPuzzle.solution.length) {
      setSolved(true);
      setSolvedCount(prev => prev + 1);
    }
  }

  if (!currentPuzzle || !game) {
    return <div>Загрузка...</div>;
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🧩 Шахматные задачи</h3>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: '#6B7280' }}>
              Решено: <strong style={{ color: '#22C55E' }}>{solvedCount}</strong>
            </span>
            <button className="modal__close" onClick={onClose}>×</button>
          </div>
        </div>
        
        <div className="modal__body">
          {/* Difficulty selector */}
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

          {/* Puzzle info */}
          <div style={{ marginBottom: 16, padding: 12, background: '#F9FAFB', borderRadius: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontWeight: 600 }}>{currentPuzzle.title}</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#6B7280' }}>
                Рейтинг: {currentPuzzle.rating}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>
              Тема: {currentPuzzle.theme} • Ход {moveIdx + 1} из {currentPuzzle.solution.length}
            </div>
          </div>

          {/* Board */}
          <div style={{ position: 'relative', maxWidth: 560, margin: '0 auto' }}>
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved}
              playerColor={game.turn() === 'w' ? 'w' : 'b'}
              lastMove={null}
            />
            {wrongMove && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(239, 68, 68, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
              }}>
                ✗ Неправильно!
              </div>
            )}
            {solved && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(34, 197, 94, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
              }}>
                ✓ Решено!
              </div>
            )}
          </div>

          {/* Hint */}
          {!solved && !showHint && (
            <button
              className="btn btn--sm btn--secondary"
              style={{ marginTop: 16 }}
              onClick={() => setShowHint(true)}
            >
              💡 Подсказка
            </button>
          )}
          {showHint && (
            <div style={{ marginTop: 12, padding: 10, background: '#FEF3C7', borderRadius: 8, fontSize: 13 }}>
              <strong>Подсказка:</strong> {currentPuzzle.hint}
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn--secondary" onClick={loadNewPuzzle}>
            🔄 Другая задача
          </button>
          <button className="btn btn--primary" onClick={onClose}>
            Выйти
          </button>
        </div>
      </div>
    </div>
  );
}
