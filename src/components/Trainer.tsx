import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Chess, type Move } from 'chess.js';
import ChessBoard from './ChessBoard';
import { analyzePosition, getFallbackAnalysis } from '../lib/stockfish';
import { calculateCpLoss, classifyMove, formatEval, getBadgeClass, getBadgeLabel, isPieceSacrifice } from '../lib/evaluation';
import { playMove, playCapture, playClick, playGameOver } from '../lib/sounds';
import { START_FEN, makeMove, moveToUci } from '../lib/game';
import type { ArchivedGame, EvalState, MoveRecord } from '../lib/types';

interface TrainerProps {
  onClose: () => void;
  games?: ArchivedGame[];
}

type TrainerMode = 'free' | 'mistakes';
interface MistakeStep {
  moveIndex: number;
  beforeFen: string;
  expectedBest: string;
  san: string;
  classification: MoveRecord['classification'];
}

const INITIAL_EVAL: EvalState = { score: 25, bestMove: 'e2e4', depth: 0, mate: null };

function archiveEntries(archive: ArchivedGame): { move: Move; record?: MoveRecord; beforeFen: string; afterFen: string }[] {
  const replay = new Chess(archive.initialFen || START_FEN);
  const entries: { move: Move; record?: MoveRecord; beforeFen: string; afterFen: string }[] = [];
  if (archive.moves?.length) {
    for (const record of archive.moves) {
      const beforeFen = replay.fen();
      try {
        const move = makeMove(replay, record.from, record.to, record.promotion);
        entries.push({ move, record, beforeFen, afterFen: replay.fen() });
      } catch { break; }
    }
    return entries;
  }
  const tokens = (archive.pgn || '').split(/\s+/).filter(token => token && !/^\d+\.(?:\.\.)?$/.test(token) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
  for (const token of tokens) {
    const beforeFen = replay.fen();
    try {
      const move = replay.move(token);
      entries.push({ move, beforeFen, afterFen: replay.fen() });
    } catch { break; }
  }
  return entries;
}

function mistakeSteps(archive?: ArchivedGame): MistakeStep[] {
  if (!archive) return [];
  const steps: MistakeStep[] = [];
  for (const [index, entry] of archiveEntries(archive).entries()) {
    const before = getFallbackAnalysis(entry.beforeFen);
    const after = getFallbackAnalysis(entry.afterFen);
    const loss = calculateCpLoss(before.score, after.score, entry.move.color);
    const classification = entry.record?.classification || classifyMove(
      loss,
      isPieceSacrifice(entry.move.piece, entry.move.captured || null, before.score, after.score, entry.move.color),
      before.bestMove === moveToUci(entry.move),
    );
    if (classification === 'mistake' || classification === 'blunder' || loss >= 100) {
      steps.push({
        moveIndex: index,
        beforeFen: entry.beforeFen,
        expectedBest: entry.record?.bestMove || before.bestMove,
        san: entry.move.san,
        classification,
      });
    }
  }
  return steps;
}

function evalColor(score: number): string {
  const value = Math.abs(score);
  if (value < 30) return '#22C55E';
  if (value < 70) return '#84CC16';
  if (value < 150) return '#EAB308';
  if (value < 250) return '#F97316';
  return '#EF4444';
}

export default function Trainer({ onClose, games = [] }: TrainerProps) {
  const [mode, setMode] = useState<TrainerMode>('free');
  const [freeGame, setFreeGame] = useState(() => new Chess());
  const [history, setHistory] = useState<MoveRecord[]>([]);
  const [freeEval, setFreeEval] = useState<EvalState>(INITIAL_EVAL);
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [bestMoveHint, setBestMoveHint] = useState('');
  const [selectedArchiveId, setSelectedArchiveId] = useState('');
  const [mistakeIndex, setMistakeIndex] = useState(0);
  const [mistakeStatus, setMistakeStatus] = useState<'idle' | 'wrong' | 'success'>('idle');
  const freeGameRef = useRef(freeGame);
  freeGameRef.current = freeGame;

  const selectedArchive = games.find(game => game.id === selectedArchiveId) || games[0];
  const steps = useMemo(() => mistakeSteps(selectedArchive), [selectedArchive]);
  const currentStep = steps[Math.min(mistakeIndex, Math.max(0, steps.length - 1))];
  const mistakeGame = useMemo(() => new Chess(currentStep?.beforeFen || START_FEN), [currentStep]);
  const displayEval = mode === 'free' ? freeEval : getFallbackAnalysis(currentStep?.beforeFen || START_FEN);
  const hintMove = mode === 'free' ? bestMoveHint : bestMoveHint;

  useEffect(() => {
    if (!selectedArchiveId && games[0]) setSelectedArchiveId(games[0].id);
  }, [games, selectedArchiveId]);

  useEffect(() => {
    setMistakeIndex(0);
    setMistakeStatus('idle');
    setBestMoveHint('');
  }, [selectedArchiveId, mode]);

  useEffect(() => {
    if (mode !== 'mistakes' || mistakeStatus !== 'success' || steps.length <= 1) return;
    const timer = window.setTimeout(() => {
      setMistakeIndex(index => Math.min(index + 1, steps.length - 1));
      setMistakeStatus('idle');
      setBestMoveHint('');
    }, 900);
    return () => window.clearTimeout(timer);
  }, [mode, mistakeStatus, steps.length]);

  const analyzeFreeRecord = useCallback((record: MoveRecord) => {
    if (!record.beforeFen || !record.fen) return;
    const uci = `${record.from}${record.to}${record.promotion || ''}`;
    Promise.all([analyzePosition(record.beforeFen, 16), analyzePosition(record.fen, 16)]).then(([before, after]) => {
      const loss = calculateCpLoss(before.score, after.score, record.color);
      const classification = classifyMove(loss, isPieceSacrifice(record.movedPiece || 'p', record.captured || null, before.score, after.score, record.color), before.bestMove === uci);
      setHistory(previous => previous.map(item => item.id === record.id ? { ...item, evaluation: after.score, evalBefore: before.score, bestMove: before.bestMove, nextBestMove: after.bestMove, cpLoss: loss, classification } : item));
      if (freeGameRef.current.fen() === record.fen) setFreeEval({ ...after, bestMove: after.bestMove || '—', loading: false, engine: true });
    }).catch(() => {});
  }, []);

  const handleFreeMove = useCallback((from: string, to: string, promotion?: string) => {
    if (freeGame.isGameOver()) return;
    const copy = new Chess(freeGame.fen());
    let move: Move;
    try { move = makeMove(copy, from, to, promotion); } catch { return; }
    const beforeFen = freeGame.fen();
    const afterFen = copy.fen();
    const before = getFallbackAnalysis(beforeFen);
    const after = getFallbackAnalysis(afterFen);
    const loss = calculateCpLoss(before.score, after.score, move.color);
    const record: MoveRecord = {
      id: `trainer-${Date.now()}-${history.length}`,
      san: move.san, from: move.from, to: move.to, color: move.color, playerIndex: history.length,
      playerId: move.color, captured: move.captured, movedPiece: move.piece, promotion: move.promotion,
      evaluation: after.score, evalBefore: before.score, bestMove: before.bestMove, nextBestMove: after.bestMove,
      cpLoss: loss,
      classification: classifyMove(loss, isPieceSacrifice(move.piece, move.captured || null, before.score, after.score, move.color), before.bestMove === moveToUci(move)),
      beforeFen, fen: afterFen,
    };
    if (move.captured) playCapture(); else playMove();
    setHistory(previous => [...previous, record]);
    setFreeGame(copy);
    setFreeEval({ ...after, bestMove: after.bestMove || '—', loading: true, engine: false });
    setBestMoveHint('');
    analyzeFreeRecord(record);
  }, [freeGame, history.length, analyzeFreeRecord]);

  const handleMistakeMove = useCallback((from: string, to: string, promotion?: string) => {
    if (!currentStep || mistakeStatus === 'success') return;
    const copy = new Chess(currentStep.beforeFen);
    let move: Move;
    try { move = makeMove(copy, from, to, promotion); } catch { return; }
    const expected = currentStep.expectedBest || getFallbackAnalysis(currentStep.beforeFen).bestMove;
    if (moveToUci(move) === expected) {
      playGameOver(true);
      setMistakeStatus('success');
      setBestMoveHint(expected);
    } else {
      playClick();
      setMistakeStatus('wrong');
    }
  }, [currentStep, mistakeStatus]);

  const showBestMoveHint = useCallback(() => {
    const fen = mode === 'free' ? freeGame.fen() : currentStep?.beforeFen;
    if (!fen) return;
    const fallback = getFallbackAnalysis(fen);
    setBestMoveHint(fallback.bestMove || 'Нет хода');
    analyzePosition(fen, 16).then(result => setBestMoveHint(result.bestMove || fallback.bestMove || 'Нет хода')).catch(() => {});
  }, [mode, freeGame, currentStep]);

  function resetFree() {
    setFreeGame(new Chess());
    setHistory([]);
    setFreeEval(INITIAL_EVAL);
    setBestMoveHint('');
  }

  function undoMove() {
    const next = history.slice(0, -1);
    const replay = new Chess();
    for (const record of next) {
      try { makeMove(replay, record.from, record.to, record.promotion); } catch { break; }
    }
    setHistory(next);
    setFreeGame(replay);
    setFreeEval(getFallbackAnalysis(replay.fen()));
    setBestMoveHint('');
  }

  function changeMode(next: TrainerMode) {
    setMode(next);
    setBestMoveHint('');
    setMistakeStatus('idle');
    if (next === 'free') resetFree();
  }

  const boardGame = mode === 'free' ? freeGame : mistakeGame;
  const hintArrows = hintMove && hintMove.length >= 4 && !boardGame.isGameOver()
    ? [{ from: hintMove.slice(0, 2), to: hintMove.slice(2, 4), color: '#4F46E5', teamId: 0 }]
    : [];
  const lastFreeMove = history.length ? history[history.length - 1] : null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal trainer-modal" onClick={event => event.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">🎓 Режим тренера</h3>
          <div className="trainer-header-actions">
            <button className={`btn btn--sm ${mode === 'free' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => changeMode('free')}>♟ Свободная игра</button>
            <button className={`btn btn--sm ${mode === 'mistakes' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => changeMode('mistakes')}>🎯 Работа над ошибками</button>
            <button className="modal__close" onClick={onClose} aria-label="Закрыть">×</button>
          </div>
        </div>

        <div className="modal__body trainer-body">
          <div className="trainer-board-column">
            <ChessBoard
              game={boardGame}
              onMove={mode === 'free' ? handleFreeMove : handleMistakeMove}
              disabled={mode === 'mistakes' && (!currentStep || mistakeStatus === 'success')}
              playerColor={mode === 'free' ? playerColor : boardGame.turn()}
              lastMove={mode === 'free' && lastFreeMove ? { from: lastFreeMove.from, to: lastFreeMove.to } : null}
              arrows={hintArrows}
            />
            {mode === 'free' ? (
              <div className="trainer-color-row">
                <button className={`btn btn--sm ${playerColor === 'w' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setPlayerColor('w'); resetFree(); }}>♔ Белые</button>
                <button className={`btn btn--sm ${playerColor === 'b' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setPlayerColor('b'); resetFree(); }}>♚ Чёрные</button>
              </div>
            ) : currentStep ? (
              <div className={`mistake-note mistake-note--${mistakeStatus}`}>
                <strong>Позиция перед {currentStep.classification === 'blunder' ? 'зевком' : 'ошибкой'} · {currentStep.san}</strong>
                <span>Найдите лучший ход. {mistakeStatus === 'wrong' ? 'Попробуйте ещё раз.' : mistakeStatus === 'success' ? 'Верно! Переходим к следующей позиции.' : `Ошибка ${mistakeIndex + 1} из ${steps.length}.`}</span>
              </div>
            ) : (
              <div className="mistake-note">В выбранной партии не найдено ошибок. Выберите другую партию или вернитесь в свободную игру.</div>
            )}
          </div>

          <div className="trainer-sidebar">
            {mode === 'mistakes' && games.length > 0 && (
              <label className="trainer-field">Партия для разбора
                <select value={selectedArchive?.id || ''} onChange={event => setSelectedArchiveId(event.target.value)}>
                  {games.map(archive => <option key={archive.id} value={archive.id}>{archive.date} · {archive.players.join(' vs ')}</option>)}
                </select>
              </label>
            )}
            <div className="trainer-eval">
              <span>Оценка позиции</span>
              <strong style={{ color: evalColor(displayEval.score) }}>{formatEval(displayEval.score, displayEval.mate)}</strong>
              <small>Глубина: {displayEval.depth || '—'}</small>
            </div>
            {bestMoveHint && <div className="trainer-hint">💡 Лучший ход: <strong>{bestMoveHint}</strong></div>}
            <div className="trainer-buttons">
              <button className="btn btn--sm btn--primary" onClick={showBestMoveHint}>💡 Лучший ход</button>
              {mode === 'free' ? (
                <>
                  <button className="btn btn--sm btn--secondary" onClick={undoMove} disabled={history.length === 0}>↩ Назад</button>
                  <button className="btn btn--sm btn--secondary" onClick={resetFree}>🔄 Новая</button>
                </>
              ) : (
                <>
                  <button className="btn btn--sm btn--secondary" onClick={() => { setMistakeIndex(index => Math.max(0, index - 1)); setMistakeStatus('idle'); setBestMoveHint(''); }} disabled={mistakeIndex === 0}>← Предыдущая</button>
                  <button className="btn btn--sm btn--secondary" onClick={() => { setMistakeIndex(index => Math.min(steps.length - 1, index + 1)); setMistakeStatus('idle'); setBestMoveHint(''); }} disabled={mistakeIndex >= steps.length - 1 || steps.length === 0}>Следующая →</button>
                </>
              )}
            </div>
            {mode === 'free' && (
              <div className="trainer-history">
                <div className="trainer-field">История ходов ({history.length})</div>
                <div className="trainer-history__list">
                  {history.length === 0 && <div className="trainer-empty">Сделайте первый ход</div>}
                  {history.map((record, index) => (
                    <div key={record.id} className="trainer-history__row">
                      <span>{Math.floor(index / 2) + 1}{index % 2 === 0 ? '.' : '...'} {record.san}</span>
                      {record.classification && <span className={`moves-panel__badge ${getBadgeClass(record.classification)}`}>{getBadgeLabel(record.classification)}</span>}
                      <span>{formatEval(record.evaluation || 0, null)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="trainer-tips"><strong>💡 Советы:</strong><ul><li>Контролируйте центр</li><li>Развивайте лёгкие фигуры</li><li>Рокируйтесь рано</li><li>Проверяйте вскрытые атаки</li></ul></div>
          </div>
        </div>
      </div>
    </div>
  );
}
