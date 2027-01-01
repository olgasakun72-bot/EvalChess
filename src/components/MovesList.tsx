import type { MoveRecord } from '../lib/types';
import { getBadgeClass, getBadgeLabel } from '../lib/evaluation';

interface MovesListProps {
  moves: MoveRecord[];
  activeMoveIndex: number;
  onMoveClick: (index: number) => void;
}

interface MovePair { number: number; white?: { move: MoveRecord; index: number }; black?: { move: MoveRecord; index: number } }

export default function MovesList({ moves, activeMoveIndex, onMoveClick }: MovesListProps) {
  const pairs: MovePair[] = [];
  moves.forEach((move, index) => {
    let pair = pairs[pairs.length - 1];
    if (move.color === 'w' || !pair || pair.white) {
      pair = { number: pairs.length + 1 };
      pairs.push(pair);
    }
    if (move.color === 'w') pair.white = { move, index };
    else pair.black = { move, index };
  });

  const renderMove = (entry?: { move: MoveRecord; index: number }) => {
    if (!entry) return <div className="moves-panel__move" />;
    const { move, index } = entry;
    return (
      <button
        key={`${move.id || index}-${move.san}`}
        type="button"
        className={`moves-panel__move ${activeMoveIndex === index ? 'moves-panel__move--active' : ''}`}
        onClick={() => onMoveClick(index)}
        title={move.cpLoss === null ? undefined : `Потеря оценки: ${move.cpLoss} centipawn`}
      >
        <span className="moves-panel__san">{move.san}</span>
        {move.classification && <span className={`moves-panel__badge ${getBadgeClass(move.classification)}`}>{getBadgeLabel(move.classification)}</span>}
      </button>
    );
  };

  return (
    <div className="moves-panel">
      <div className="moves-panel__grid">
        {pairs.map(pair => (
          <div key={pair.number} style={{ display: 'contents' }}>
            <div className="moves-panel__number">{pair.number}.</div>
            {renderMove(pair.white)}
            {renderMove(pair.black)}
          </div>
        ))}
      </div>
      {moves.length === 0 && <div className="moves-panel__empty">Ходы появятся здесь</div>}
    </div>
  );
}
