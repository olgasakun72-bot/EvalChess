import { useState, useEffect, useRef } from 'react';
import { Chess, type Move } from 'chess.js';
import ChessBoard from './ChessBoard';
import { getRandomPuzzle, type Puzzle } from '../lib/puzzles';
import { makeMove, moveToUci } from '../lib/game';
import { playMove, playCapture, playGameOver, playClick } from '../lib/sounds';

interface PuzzlesProps { onClose: () => void }
type Difficulty = 'easy' | 'medium' | 'hard';

const SOLVED_KEY = 'evalchess_puzzle_solved_ids';

function loadSolvedIds(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(SOLVED_KEY) || '[]');
    return Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
  } catch { return []; }
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>('easy');
  const [puzzle, setPuzzle] = useState<Puzzle>(() => getRandomPuzzle('easy'));
  const [game, setGame] = useState(() => new Chess(puzzle.fen));
  const [moveIdx, setMoveIdx] = useState(0);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [solved, setSolved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [solvedIds, setSolvedIds] = useState<string[]>(loadSolvedIds);
  const [streak, setStreak] = useState(0);
  const timersRef = useRef<number[]>([]);

  useEffect(() => () => { timersRef.current.forEach(window.clearTimeout); }, []);

  function later(callback: () => void, delay: number) {
    const timer = window.setTimeout(callback, delay);
    timersRef.current.push(timer);
  }

  function loadNewPuzzle(level: Difficulty = difficulty) {
    timersRef.current.forEach(window.clearTimeout);
    timersRef.current = [];
    const next = getRandomPuzzle(level, puzzle.id);
    setPuzzle(next);
    setGame(new Chess(next.fen));
    setMoveIdx(0);
    setLastMove(null);
    setSolved(false);
    setBusy(false);
    setWrongMove(false);
    setShowHint(false);
  }

  function handleDifficulty(level: Difficulty) {
    setDifficulty(level);
    setStreak(0);
    loadNewPuzzle(level);
  }

  function completePuzzle() {
    setSolved(true);
    setBusy(false);
    setSolvedIds(previous => {
      if (previous.includes(puzzle.id)) return previous;
      const next = [...previous, puzzle.id];
      try { localStorage.setItem(SOLVED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    setStreak(value => value + 1);
    playGameOver(true);
  }

  function showWrongMove() {
    setWrongMove(true);
    setStreak(0);
    later(() => setWrongMove(false), 1400);
  }

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved || busy || moveIdx % 2 === 1) return;
    const expected = puzzle.solution[moveIdx];
    const copy = new Chess(game.fen());
    let made: Move;
    try { made = makeMove(copy, from, to, promotion); } catch { showWrongMove(); return; }
    if (moveToUci(made) !== expected) { showWrongMove(); return; }

    if (made.captured) playCapture(); else playMove();
    setGame(copy);
    setLastMove({ from: made.from, to: made.to });
    const next = moveIdx + 1;
    setMoveIdx(next);

    if (next >= puzzle.solution.length) {
      completePuzzle();
      return;
    }

    // Odd plies are the forced opponent reply in our puzzle lines.  Play it
    // automatically instead of asking the solver to move both sides.
    if (next % 2 === 1) {
      setBusy(true);
      const replyUci = puzzle.solution[next];
      later(() => {
        try {
          const replyGame = new Chess(copy.fen());
          const reply = makeMove(replyGame, replyUci.slice(0, 2), replyUci.slice(2, 4), replyUci[4]);
          setGame(replyGame);
          setLastMove({ from: reply.from, to: reply.to });
          setMoveIdx(next + 1);
        } catch {
          showWrongMove();
        } finally {
          setBusy(false);
        }
      }, 350);
    }
  }

  const playerColor = puzzle.fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
  const currentPly = Math.min(moveIdx + 1, puzzle.solution.length);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal puzzle-modal" onClick={event => event.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🧩 Шахматные задачи</h3>
          <div className="puzzle-header-stats">
            <span>Решено: <strong>{solvedIds.length}</strong> / 18</span>
            {streak > 1 && <span>🔥 Серия: {streak}</span>}
            <button className="modal__close" onClick={onClose} aria-label="Закрыть">×</button>
          </div>
        </div>

        <div className="modal__body">
          <div className="puzzle-difficulty">
            {(['easy', 'medium', 'hard'] as Difficulty[]).map(level => (
              <button key={level} className={`btn btn--sm ${difficulty === level ? 'btn--primary' : 'btn--secondary'}`} onClick={() => handleDifficulty(level)}>
                {level === 'easy' ? '🟢 Лёгкие' : level === 'medium' ? '🟡 Средние' : '🔴 Сложные'}
              </button>
            ))}
          </div>

          <div className="puzzle-meta">
            <div><strong>{puzzle.title}</strong><span> ⭐ {puzzle.rating}</span></div>
            <div>{puzzle.theme} • Ход {currentPly} из {puzzle.solution.length}{busy ? ' • противник отвечает…' : ''}</div>
          </div>

          <div className="puzzle-board-wrap">
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved || busy}
              playerColor={playerColor}
              lastMove={lastMove}
            />
            {wrongMove && <div className="puzzle-feedback puzzle-feedback--wrong">✗ Неправильно, попробуйте ещё</div>}
            {solved && <div className="puzzle-feedback puzzle-feedback--correct">✓ Решено!</div>}
          </div>

          {!solved && !showHint && <button className="btn btn--sm btn--secondary puzzle-hint-button" onClick={() => setShowHint(true)}>💡 Подсказка</button>}
          {showHint && <div className="puzzle-hint"><strong>Подсказка:</strong> {puzzle.hint}</div>}
        </div>

        <div className="modal__footer puzzle-footer">
          <button className="btn btn--secondary" onClick={() => loadNewPuzzle()}>🔄 Другая задача</button>
          {solved ? <button className="btn btn--primary" onClick={() => loadNewPuzzle()}>Следующая →</button> : <button className="btn btn--ghost" onClick={() => { playClick(); onClose(); }}>Выйти</button>}
        </div>
      </div>
    </div>
  );
}
