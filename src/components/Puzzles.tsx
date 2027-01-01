import { useState } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { PUZZLES, getPuzzlesByDifficulty, type Puzzle } from '../lib/puzzles';

interface PuzzlesProps {
  onClose: () => void;
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [currentPuzzleIdx, setCurrentPuzzleIdx] = useState(0);
  const [moveIdx, setMoveIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [hint, setHint] = useState('');

  const puzzles = getPuzzlesByDifficulty(difficulty);
  const puzzle: Puzzle = puzzles[currentPuzzleIdx] || puzzles[0];

  const [game, setGame] = useState(new Chess(puzzle.fen));

  function handleNewPuzzle() {
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setHint('');
    setGame(new Chess(puzzle.fen));
  }

  function handleDifficultyChange(d: 'easy' | 'medium' | 'hard') {
    setDifficulty(d);
    setCurrentPuzzleIdx(0);
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setHint('');
    setGame(new Chess(puzzle.fen));
  }

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved) return;
    
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!move) return;

    const expectedMove = puzzle.moves[moveIdx];
    const madeMove = from + to;

    if (madeMove === expectedMove) {
      setGame(gameCopy);
      const nextIdx = moveIdx + 1;
      setMoveIdx(nextIdx);
      setWrongMove(false);

      if (nextIdx >= puzzle.moves.length) {
        setSolved(true);
      }
    } else {
      setWrongMove(true);
      setTimeout(() => setWrongMove(false), 1500);
    }
  }

  function nextPuzzle() {
    const nextIdx = (currentPuzzleIdx + 1) % puzzles.length;
    setCurrentPuzzleIdx(nextIdx);
    const nextPuzzle = puzzles[nextIdx];
    setGame(new Chess(nextPuzzle.fen));
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setHint('');
  }

  function prevPuzzle() {
    const prevIdx = currentPuzzleIdx === 0 ? puzzles.length - 1 : currentPuzzleIdx - 1;
    setCurrentPuzzleIdx(prevIdx);
    const prevPuzzle = puzzles[prevIdx];
    setGame(new Chess(prevPuzzle.fen));
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setHint('');
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">♟ Шахматные задачи</h3>
          <button className="modal__close" onClick={onClose}>×</button>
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
              <span style={{ fontWeight: 600 }}>{puzzle.title}</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#6B7280' }}>
                Рейтинг: {puzzle.rating}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>
              Задача {currentPuzzleIdx + 1} из {puzzles.length} • Темы: {puzzle.themes.join(', ')}
            </div>
          </div>

          {/* Board */}
          <div style={{ position: 'relative', maxWidth: 560, margin: '0 auto' }}>
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved}
              playerColor="w"
              lastMove={null}
            />
            {wrongMove && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(239, 68, 68, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
              }}>
                Неправильно! Попробуй ещё раз
              </div>
            )}
            {solved && (
              <div style={{
                position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: 'rgba(34, 197, 94, 0.95)', color: 'white', padding: '12px 24px',
                borderRadius: 10, fontWeight: 700, fontSize: 16, zIndex: 200,
                boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
              }}>
                ✓ Решено! Отлично!
              </div>
            )}
          </div>

          {/* Hint */}
          {!solved && !hint && (
            <button
              className="btn btn--sm btn--secondary"
              style={{ marginTop: 16 }}
              onClick={() => setHint(puzzle.hint)}
            >
              💡 Подсказка
            </button>
          )}
          {hint && (
            <div style={{ marginTop: 12, padding: 10, background: '#FEF3C7', borderRadius: 8, fontSize: 13 }}>
              <strong>Подсказка:</strong> {hint}
            </div>
          )}
        </div>
        <div className="modal__footer" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn--secondary" onClick={prevPuzzle}>← Предыдущая</button>
          <button className="btn btn--primary" onClick={nextPuzzle}>Следующая →</button>
        </div>
      </div>
    </div>
  );
}
