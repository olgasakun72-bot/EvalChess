import { useState, useEffect } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import { getRandomPuzzle, type Puzzle } from '../lib/puzzles';
import { playMove, playCapture, playGameOver } from '../lib/sounds';

interface PuzzlesProps {
  onClose: () => void;
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('easy');
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [game, setGame] = useState<Chess | null>(null);
  const [moveIdx, setMoveIdx] = useState(0);
  const [solved, setSolved] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [solvedCount, setSolvedCount] = useState(() => {
    try { return parseInt(localStorage.getItem('ec_puzzles_solved') || '0', 10); } catch { return 0; }
  });
  const [streak, setStreak] = useState(0);

  const loadNewPuzzle = (diff?: 'easy' | 'medium' | 'hard') => {
    const level = diff || difficulty;
    const p = getRandomPuzzle(level, puzzle?.id);
    setPuzzle(p);
    setGame(new Chess(p.fen));
    setMoveIdx(0);
    setSolved(false);
    setWrongMove(false);
    setShowHint(false);
  };

  useEffect(() => { loadNewPuzzle(); /* eslint-disable-next-line */ }, []);

  function handleDifficulty(d: 'easy' | 'medium' | 'hard') {
    setDifficulty(d);
    setStreak(0);
    loadNewPuzzle(d);
  }

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved || !game || !puzzle) return;
    const expected = puzzle.solution[moveIdx];
    const made = from + to;

    if (made !== expected) {
      setWrongMove(true);
      setTimeout(() => setWrongMove(false), 1500);
      setStreak(0);
      return;
    }

    playMove();
    const gameCopy = new Chess(game.fen());
    const m = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    if (!m) return;
    if (m.captured) playCapture();

    setGame(gameCopy);
    const next = moveIdx + 1;
    setMoveIdx(next);

    if (next >= puzzle.solution.length) {
      setSolved(true);
      setSolvedCount(prev => {
        const n = prev + 1;
        localStorage.setItem('ec_puzzles_solved', String(n));
        return n;
      });
      setStreak(s => s + 1);
      playGameOver(true);
    }
  }

  if (!puzzle || !game) return <div>Загрузка...</div>;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 700 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🧩 Шахматные задачи</h3>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: '#6B7280' }}>
              Решено: <strong style={{ color: '#22C55E' }}>{solvedCount}</strong>
            </span>
            {streak > 1 && (
              <span style={{ fontSize: 12, color: '#F97316', fontWeight: 600 }}>
                🔥 Серия: {streak}
              </span>
            )}
            <button className="modal__close" onClick={onClose}>×</button>
          </div>
        </div>

        <div className="modal__body">
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {(['easy', 'medium', 'hard'] as const).map(d => (
              <button
                key={d}
                className={`btn btn--sm ${difficulty === d ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => handleDifficulty(d)}
              >
                {d === 'easy' ? '🟢 Лёгкие' : d === 'medium' ? '🟡 Средние' : '🔴 Сложные'}
              </button>
            ))}
          </div>

          <div style={{ padding: 12, background: '#F9FAFB', borderRadius: 10, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <strong>{puzzle.title}</strong>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: '#6B7280' }}>
                ⭐ {puzzle.rating}
              </span>
            </div>
            <div style={{ fontSize: 12, color: '#6B7280' }}>
              {puzzle.theme} • Ход {moveIdx + 1} из {puzzle.solution.length}
            </div>
          </div>

          <div style={{ position: 'relative', maxWidth: 560, margin: '0 auto' }}>
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved}
              playerColor={game.turn() === 'w' ? 'w' : 'b'}
              lastMove={null}
            />
            {wrongMove && (
              <div className="puzzle-feedback puzzle-feedback--wrong">✗ Неправильно!</div>
            )}
            {solved && (
              <div className="puzzle-feedback puzzle-feedback--correct">✓ Решено!</div>
            )}
          </div>

          {!solved && !showHint && (
            <button className="btn btn--sm btn--secondary" style={{ marginTop: 16 }} onClick={() => setShowHint(true)}>
              💡 Подсказка
            </button>
          )}
          {showHint && (
            <div style={{ marginTop: 12, padding: 10, background: '#FEF3C7', borderRadius: 8, fontSize: 13 }}>
              <strong>Подсказка:</strong> {puzzle.hint}
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between' }}>
          <button className="btn btn--secondary" onClick={() => loadNewPuzzle()}>
            🔄 Другая задача
          </button>
          {solved && (
            <button className="btn btn--primary" onClick={() => loadNewPuzzle()}>
              Следующая →
            </button>
          )}
          {!solved && <button className="btn btn--ghost" onClick={onClose}>Выйти</button>}
        </div>
      </div>
    </div>
  );
}
