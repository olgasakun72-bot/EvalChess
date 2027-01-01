interface CapturedPiecesProps {
  pieces: string[];
  materialDiff?: number;
}

const PIECE_ORDER: Record<string, number> = { Q: 5, R: 4, B: 3, N: 2, P: 1 };

const PIECE_SYMBOLS: Record<string, string> = {
  wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

export default function CapturedPieces({ pieces, materialDiff = 0 }: CapturedPiecesProps) {
  if (pieces.length === 0) return null;
  
  const sorted = [...pieces].sort((a, b) => {
    const aType = a[1];
    const bType = b[1];
    return (PIECE_ORDER[bType] || 0) - (PIECE_ORDER[aType] || 0);
  });

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 0, fontSize: 16, lineHeight: 1 }}>
        {sorted.map((pieceKey, i) => (
          <span key={i} style={{ opacity: 0.7 }}>{PIECE_SYMBOLS[pieceKey] || '?'}</span>
        ))}
      </div>
      {materialDiff > 0 && (
        <span style={{ fontSize: 11, fontWeight: 700, color: '#22C55E', fontFamily: "'JetBrains Mono', monospace" }}>
          +{materialDiff}
        </span>
      )}
    </div>
  );
}
