import { useState, useMemo } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './ChessBoard';
import type { ArchivedGame } from '../lib/types';

interface ReplayModalProps {
  game: ArchivedGame;
  onClose: () => void;
}

interface ReplayStep {
  fen: string;
  from: string;
  to: string;
}

export default function ReplayModal({ game, onClose }: ReplayModalProps) {
  const [ply, setPly] = useState(0);

  const steps = useMemo(() => {
    const list: ReplayStep[] = [];
    try {
      const chess = new Chess();
      for (const token of game.pgn.split(/\s+/)) {
        if (!token || /^\d+\.$/.test(token) || token === '...') continue;
        let mv;
        try { mv = chess.move(token); } catch { break; }
        if (!mv) break;
        list.push({ fen: chess.fen(), from: mv.from, to: mv.to });
      }
    } catch { /* empty pgn */ }
    return list;
  }, [game.pgn]);

  const current = ply === 0 ? null : steps[ply - 1];
  const boardGame = useMemo(() => current ? new Chess(current.fen) : new Chess(), [current]);
  const lastMove = current ? { from: current.from, to: current.to } : null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 620 }} onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Разбор партии — {game.players.join(' vs ')}</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>
        <div className="modal__body">
          <ChessBoard
            game={boardGame}
            onMove={() => false}
            disabled
            lastMove={lastMove}
          />
        </div>
        <div className="replay-controls">
          <button className="replay-btn" onClick={() => setPly(0)} disabled={ply === 0}>⏮</button>
          <button className="replay-btn" onClick={() => setPly(p => Math.max(0, p - 1))} disabled={ply === 0}>◀</button>
          <span className="replay-move-number">{ply} / {steps.length}</span>
          <button
            className="replay-btn"
            onClick={() => setPly(p => Math.min(steps.length, p + 1))}
            disabled={ply >= steps.length}
          >▶</button>
          <button
            className="replay-btn"
            onClick={() => setPly(steps.length)}
            disabled={ply >= steps.length}
          >⏭</button>
        </div>
      </div>
    </div>
  );
}
