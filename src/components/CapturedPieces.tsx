import PieceSvg from './PieceSvg';

interface CapturedPiecesProps {
  /** Piece keys such as bQ, wN, ... (the pieces captured by this player). */
  pieces: string[];
  materialDiff?: number;
}

const PIECE_ORDER: Record<string, number> = { Q: 5, R: 4, B: 3, N: 2, P: 1 };

export default function CapturedPieces({ pieces, materialDiff = 0 }: CapturedPiecesProps) {
  if (pieces.length === 0 && materialDiff === 0) return null;
  const sorted = [...pieces].sort((a, b) => (PIECE_ORDER[b[1]] || 0) - (PIECE_ORDER[a[1]] || 0));

  return (
    <div className="captured-pieces" aria-label="Срубленные фигуры">
      <div className="captured-pieces__list">
        {sorted.map((pieceKey, index) => (
          <PieceSvg
            key={`${pieceKey}-${index}`}
            color={pieceKey[0]}
            type={pieceKey[1].toLowerCase()}
            className="captured-pieces__piece"
          />
        ))}
      </div>
      {materialDiff !== 0 && (
        <span className={`captured-pieces__diff ${materialDiff > 0 ? 'captured-pieces__diff--positive' : 'captured-pieces__diff--negative'}`}>
          {materialDiff > 0 ? '+' : ''}{materialDiff}
        </span>
      )}
    </div>
  );
}
