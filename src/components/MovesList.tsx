import type { MoveRecord } from '../lib/types';
import { getBadgeClass, getBadgeLabel } from '../lib/evaluation';

interface MovesListProps {
  moves: MoveRecord[];
  activeMoveIndex: number;
  onMoveClick: (index: number) => void;
}

export default function MovesList({ moves, activeMoveIndex, onMoveClick }: MovesListProps) {
  // Group moves by pairs (white, black)
  const movePairs: { number: number; white?: MoveRecord; black?: MoveRecord; whiteIdx?: number; blackIdx?: number }[] = [];
  
  for (let i = 0; i < moves.length; i++) {
    const pairIndex = Math.floor(i / 2);
    if (!movePairs[pairIndex]) {
      movePairs[pairIndex] = { number: pairIndex + 1 };
    }
    if (i % 2 === 0) {
      movePairs[pairIndex].white = moves[i];
      movePairs[pairIndex].whiteIdx = i;
    } else {
      movePairs[pairIndex].black = moves[i];
      movePairs[pairIndex].blackIdx = i;
    }
  }

  const renderMove = (move: MoveRecord | undefined, idx: number | undefined) => {
    if (!move || idx === undefined) return <div className="moves-panel__move" />;
    
    return (
      <div 
        className={`moves-panel__move ${activeMoveIndex === idx ? 'moves-panel__move--active' : ''}`}
        onClick={() => onMoveClick(idx)}
      >
        <span className="moves-panel__san">{move.san}</span>
        {move.classification && (
          <span className={`moves-panel__badge ${getBadgeClass(move.classification)}`}>
            {getBadgeLabel(move.classification)}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="moves-panel">
      <div className="moves-panel__grid">
        {movePairs.map((pair) => (
          <div key={pair.number} style={{ display: 'contents' }}>
            <div className="moves-panel__number">{pair.number}.</div>
            {renderMove(pair.white, pair.whiteIdx)}
            {renderMove(pair.black, pair.blackIdx)}
          </div>
        ))}
      </div>
    </div>
  );
}
