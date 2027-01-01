import { useState, useMemo, useEffect } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import type { ArchivedGame, Arrow } from '../lib/types';
import { analyzePosition, getFallbackAnalysis } from '../lib/stockfish';
import { START_FEN } from '../lib/game';

interface ReplayModalProps {
  game: ArchivedGame;
  onClose: () => void;
}

interface ReplayStep {
  fen: string;
  from: string;
  to: string;
  san: string;
}

export default function ReplayModal({ game, onClose }: ReplayModalProps) {
  const [ply, setPly] = useState(0);
  const [bestMove, setBestMove] = useState('');
  const initialFen = game.initialFen || START_FEN;

  const steps = useMemo(() => {
    const list: ReplayStep[] = [];
    try {
      const chess = new Chess(initialFen);
      const tokens = (game.pgn || '').split(/\s+/).filter(token => token && !/^\d+\.(?:\.\.)?$/.test(token) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
      for (const token of tokens) {
        try {
          const move = chess.move(token);
          list.push({ fen: chess.fen(), from: move.from, to: move.to, san: move.san });
        } catch {
          // Some archived PGNs contain comments or annotations.  Fall back to
          // the structured move list rather than losing the whole replay.
          const structured = (game.moves || [])[list.length];
          if (!structured) break;
          try {
            const move = chess.move({ from: structured.from, to: structured.to, promotion: 'q' });
            list.push({ fen: chess.fen(), from: move.from, to: move.to, san: move.san });
          } catch { break; }
        }
      }
    } catch { /* invalid old archive */ }
    return list;
  }, [game.pgn, game.moves, initialFen]);

  const current = ply === 0 ? null : steps[ply - 1];
  const boardGame = useMemo(() => new Chess(current?.fen || initialFen), [current, initialFen]);
  const lastMove = current ? { from: current.from, to: current.to } : null;

  useEffect(() => {
    let cancelled = false;
    const fen = boardGame.fen();
    const fallback = getFallbackAnalysis(fen);
    setBestMove(fallback.bestMove || '');
    if (boardGame.isGameOver()) return;
    analyzePosition(fen, 16).then(result => {
      if (!cancelled) setBestMove(result.bestMove || '');
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [boardGame]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); setPly(value => Math.max(0, value - 1)); }
      if (event.key === 'ArrowRight') { event.preventDefault(); setPly(value => Math.min(steps.length, value + 1)); }
      if (event.key === 'Home') setPly(0);
      if (event.key === 'End') setPly(steps.length);
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [steps.length, onClose]);

  const arrows: Arrow[] = bestMove && bestMove.length >= 4 && !boardGame.isGameOver()
    ? [{ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), color: '#4F46E5', teamId: 0 }]
    : [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--replay" onClick={event => event.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Разбор партии — {game.players.join(' vs ')}</h3>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">×</button>
        </div>
        <div className="modal__body">
          <ChessBoard game={boardGame} onMove={() => false} disabled lastMove={lastMove} arrows={arrows} />
          <div className="replay-caption">
            {current ? `${current.san} · ход ${ply} из ${steps.length}` : 'Начальная позиция'}
            {bestMove && !boardGame.isGameOver() ? ` · лучший ход: ${bestMove}` : ''}
          </div>
        </div>
        <div className="replay-controls">
          <button className="replay-btn" onClick={() => setPly(0)} disabled={ply === 0} title="В начало">⏮</button>
          <button className="replay-btn" onClick={() => setPly(value => Math.max(0, value - 1))} disabled={ply === 0} title="Предыдущий ход (←)">◀</button>
          <span className="replay-move-number">{ply} / {steps.length}</span>
          <button className="replay-btn" onClick={() => setPly(value => Math.min(steps.length, value + 1))} disabled={ply >= steps.length} title="Следующий ход (→)">▶</button>
          <button className="replay-btn" onClick={() => setPly(steps.length)} disabled={ply >= steps.length} title="В конец">⏭</button>
        </div>
      </div>
    </div>
  );
}
