import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import SvgIcon from './SvgIcon';
import {
  PUZZLES,
  PUZZLE_CATEGORIES,
  getPuzzlesByFilter,
  getRandomPuzzle,
  type Puzzle,
  type PuzzleCategory,
  type PuzzleDifficulty,
} from '../lib/puzzles';
import type { Arrow } from '../lib/types';
import { playMove, playCapture, playGameOver, playClick } from '../lib/sounds';

interface PuzzlesProps {
  onClose: () => void;
}

const SOLVED_KEY = 'evalchess_solved_puzzles';

function loadSolvedIds(): string[] {
  try {
    const raw = localStorage.getItem(SOLVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export default function Puzzles({ onClose }: PuzzlesProps) {
  const [difficulty, setDifficulty] = useState<'all' | PuzzleDifficulty>('all');
  const [category, setCategory] = useState<'all' | PuzzleCategory>('all');
  const [currentPuzzle, setCurrentPuzzle] = useState<Puzzle | null>(null);
  const [game, setGame] = useState<Chess | null>(null);
  const [moveIdx, setMoveIdx] = useState(0);
  const [opponentReplying, setOpponentReplying] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [solved, setSolved] = useState(false);
  const [wrongMove, setWrongMove] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [streak, setStreak] = useState(0);
  const [solvedIds, setSolvedIds] = useState<string[]>(() => loadSolvedIds());

  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const filteredPool = useMemo(
    () => getPuzzlesByFilter(difficulty, category),
    [difficulty, category],
  );

  const loadNewPuzzle = useCallback(
    (level: 'all' | PuzzleDifficulty, cat: 'all' | PuzzleCategory, excludeId?: string) => {
      if (replyTimerRef.current) {
        clearTimeout(replyTimerRef.current);
        replyTimerRef.current = null;
      }
      // Prefer an unsolved puzzle from the filtered pool when available
      const pool = getPuzzlesByFilter(level, cat);
      const unsolved = pool.filter(p => !solvedIds.includes(p.id) && p.id !== excludeId);
      const puzzle = unsolved.length > 0
        ? unsolved[Math.floor(Math.random() * unsolved.length)]
        : getRandomPuzzle(level, excludeId, cat);

      setCurrentPuzzle(puzzle);
      setGame(new Chess(puzzle.fen));
      setMoveIdx(0);
      setOpponentReplying(false);
      setLastMove(null);
      setArrows([]);
      setSolved(false);
      setWrongMove(false);
      setShowHint(false);
    },
    [solvedIds],
  );

  // Initial load & when filters change
  useEffect(() => {
    loadNewPuzzle(difficulty, category);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [difficulty, category]);

  useEffect(() => () => {
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
  }, []);

  const markSolved = useCallback((id: string) => {
    setSolved(true);
    playGameOver(true);
    setStreak(prev => prev + 1);
    setSolvedIds(prev => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try { localStorage.setItem(SOLVED_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
  }, []);

  function handleMove(from: string, to: string, promotion?: string) {
    if (solved || opponentReplying || !game || !currentPuzzle) return;

    const expectedMove = currentPuzzle.solution[moveIdx];
    if (!expectedMove) return;

    const madeMove = from + to + (expectedMove.length === 5 ? (promotion || 'q') : '');

    const gameCopy = new Chess(game.fen());
    let move;
    try {
      move = gameCopy.move({ from, to, promotion: promotion || 'q' });
    } catch {
      move = null;
    }
    if (!move) return;

    const isExpected = madeMove === expectedMove;
    const isAltMate =
      (currentPuzzle.category === 'mate1' || currentPuzzle.category === 'mate2') &&
      gameCopy.isCheckmate();

    if (!isExpected && !isAltMate) {
      setWrongMove(true);
      setStreak(0);
      setTimeout(() => setWrongMove(false), 1250);
      playClick();
      return;
    }

    if (move.captured) playCapture();
    else playMove();
    setGame(gameCopy);
    setLastMove({ from, to });
    setArrows([]);

    const nextIdx = moveIdx + 1;
    setMoveIdx(nextIdx);

    if (isAltMate || nextIdx >= currentPuzzle.solution.length) {
      markSolved(currentPuzzle.id);
      return;
    }

    // Multi-move puzzle: auto-play opponent's reply smoothly after a crisp 420ms pause!
    const oppUci = currentPuzzle.solution[nextIdx];
    if (oppUci) {
      setOpponentReplying(true);
      const puzzleId = currentPuzzle.id;
      const totalLen = currentPuzzle.solution.length;
      replyTimerRef.current = setTimeout(() => {
        const afterReply = new Chess(gameCopy.fen());
        const rFrom = oppUci.slice(0, 2);
        const rTo = oppUci.slice(2, 4);
        const rPromo = oppUci[4] || undefined;
        try {
          const mv = afterReply.move({ from: rFrom, to: rTo, promotion: rPromo });
          if (mv) {
            if (mv.captured) playCapture();
            else playMove();
            setGame(afterReply);
            setLastMove({ from: mv.from, to: mv.to });
            const afterIdx = nextIdx + 1;
            setMoveIdx(afterIdx);
            if (afterIdx >= totalLen) {
              markSolved(puzzleId);
            }
          }
        } catch { /* */ }
        setOpponentReplying(false);
      }, 420);
    }
  }

  function handleArrowDraw(from: string, to: string, color?: string, shape?: 'straight' | 'knight') {
    const c = color || '#3B82F6';
    setArrows(prev => {
      const exists = prev.some(a => a.from === from && a.to === to);
      if (exists) return prev.filter(a => !(a.from === from && a.to === to));
      return [...prev, { from, to, color: c, teamId: 0, shape }];
    });
  }

  function handleClearArrows() {
    setArrows([]);
  }

  if (!currentPuzzle || !game) return null;

  const puzzleSide: 'w' | 'b' = currentPuzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const totalPlayerMoves = Math.ceil(currentPuzzle.solution.length / 2);
  const currentPlayerStep = Math.min(totalPlayerMoves, Math.floor(moveIdx / 2) + 1);
  const alreadySolvedBefore = solvedIds.includes(currentPuzzle.id);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal puzzles-modal" style={{ maxWidth: 740 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">
            <SvgIcon name="puzzle" size={18} /> Шахматные задачи
          </h3>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="puzzles-stat-pill">
              Решено: <strong>{solvedIds.length}/{PUZZLES.length}</strong>
            </span>
            {streak > 0 && (
              <span className="puzzles-stat-pill puzzles-stat-pill--streak">
                Серия: <strong>{streak}</strong>
              </span>
            )}
            <button className="modal__close" onClick={onClose} aria-label="Закрыть">
              <SvgIcon name="close" size={16} />
            </button>
          </div>
        </div>

        <div className="modal__body">
          {/* Difficulty filter */}
          <div className="puzzles-filter-row">
            {([
              { id: 'all', label: 'Все уровни' },
              { id: 'easy', label: 'Лёгкие' },
              { id: 'medium', label: 'Средние' },
              { id: 'hard', label: 'Сложные' },
              { id: 'master', label: 'Мастер' },
            ] as const).map(d => (
              <button
                key={d.id}
                className={`btn btn--sm ${difficulty === d.id ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setDifficulty(d.id)}
              >
                {d.label}
              </button>
            ))}
          </div>

          {/* Theme / Category filter */}
          <div className="puzzles-category-row">
            {PUZZLE_CATEGORIES.map(c => (
              <button
                key={c.id}
                className={`puzzles-cat-chip ${category === c.id ? 'puzzles-cat-chip--active' : ''}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* Puzzle info header */}
          <div className="puzzles-info-card">
            <div className="puzzles-info-card__top">
              <span className="puzzles-info-card__title">
                {currentPuzzle.title}
                {alreadySolvedBefore && !solved && (
                  <span className="puzzles-solved-tag" title="Уже решено ранее">✓</span>
                )}
              </span>
              <span className="puzzles-info-card__rating">
                ELO {currentPuzzle.rating}
              </span>
            </div>
            <div className="puzzles-info-card__meta">
              <span>Тема: <strong>{currentPuzzle.theme}</strong></span>
              <span>·</span>
              <span>Ход {puzzleSide === 'w' ? 'белых' : 'чёрных'}</span>
              {totalPlayerMoves > 1 && (
                <>
                  <span>·</span>
                  <span className="puzzles-step-pill">
                    {solved
                      ? `Комбинация из ${totalPlayerMoves} ходов решена!`
                      : opponentReplying
                        ? 'Ответ соперника…'
                        : `Ход ${currentPlayerStep} из ${totalPlayerMoves}`}
                  </span>
                </>
              )}
              <span style={{ marginLeft: 'auto', opacity: 0.75 }}>
                В подборке: {filteredPool.length}
              </span>
            </div>
          </div>

          <div style={{ position: 'relative', maxWidth: 500, margin: '0 auto' }}>
            <ChessBoard
              game={game}
              onMove={handleMove}
              disabled={solved || opponentReplying}
              arrows={arrows}
              onArrowDraw={handleArrowDraw}
              onClearArrows={handleClearArrows}
              playerColor={puzzleSide}
              lastMove={lastMove}
            />
            {wrongMove && (
              <div className="puzzles-toast puzzles-toast--wrong">
                <SvgIcon name="defeat" size={18} /> Неправильный ход — попробуйте ещё!
              </div>
            )}
            {solved && (
              <div className="puzzles-toast puzzles-toast--ok">
                <SvgIcon name="check" size={18} /> Блестяще решено!
              </div>
            )}
          </div>

          <div className="puzzles-hint-bar">
            {!solved && !showHint && (
              <button
                className="btn btn--sm btn--secondary"
                onClick={() => setShowHint(true)}
              >
                <SvgIcon name="analyze" size={14} /> Подсказка
              </button>
            )}
            {solved && (
              <button
                className="btn btn--sm btn--primary"
                onClick={() => loadNewPuzzle(difficulty, category, currentPuzzle.id)}
              >
                <SvgIcon name="check" size={14} /> Следующая задача
              </button>
            )}
          </div>

          {showHint && (
            <div className="puzzles-hint-box">
              <strong>Подсказка:</strong> {currentPuzzle.hint}
            </div>
          )}
        </div>

        <div className="modal__footer" style={{ justifyContent: 'space-between' }}>
          <button
            className="btn btn--secondary"
            onClick={() => loadNewPuzzle(difficulty, category, currentPuzzle.id)}
          >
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
