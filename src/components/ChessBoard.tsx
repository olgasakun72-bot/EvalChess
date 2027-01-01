import { useState, useCallback, useRef } from 'react';
import { Chess } from 'chess.js';
import { getPieceSvg } from '../lib/pieces';
import type { Arrow } from '../lib/types';

interface ChessBoardProps {
  game: Chess;
  onMove: (from: string, to: string, promotion?: string) => void;
  disabled?: boolean;
  arrows?: Arrow[];
  onArrowDraw?: (from: string, to: string) => void;
  playerColor?: 'w' | 'b';
  lastMove?: { from: string; to: string } | null;
  /** Callback when a square is right-clicked (for drawing) */
  onRightClick?: (sq: string) => void;
  /** Show coordinate labels */
  coordinates?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

// Arrow marker SVG
const ARROW_MARKER = (id: string, color: string) => (
  <marker
    key={id}
    id={id}
    markerWidth="0.35"
    markerHeight="0.35"
    refX="0.15"
    refY="0.15"
    orient="auto"
  >
    <polygon points="0,0 0.3,0.15 0,0.3" fill={color} />
  </marker>
);

export default function ChessBoard({ 
  game, onMove, disabled = false, arrows = [], onArrowDraw, playerColor = 'w', lastMove,
  coordinates = true
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [dragPiece, setDragPiece] = useState<{ sq: string; x: number; y: number } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [arrowStart, setArrowStart] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const flipped = playerColor === 'b';

  const board = game.board();
  const turn = game.turn();
  const inCheck = game.inCheck();
  const kingSquare = inCheck ? findKingSquare(game) : null;

  function findKingSquare(g: Chess): string | null {
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === g.turn()) {
          return FILES[c] + RANKS[r];
        }
      }
    }
    return null;
  }

  function getLegalMovesFrom(sq: string): string[] {
    const moves = game.moves({ square: sq as any, verbose: true });
    return moves.map(m => m.to);
  }

  function sqToCoord(sq: string): { row: number; col: number } {
    const col = FILES.indexOf(sq[0]);
    const row = RANKS.indexOf(sq[1]);
    return { row, col };
  }

  function coordToSq(row: number, col: number): string {
    return FILES[col] + RANKS[row];
  }

  function getSquare(row: number, col: number) {
    return board[row][col];
  }

  function isLight(row: number, col: number): boolean {
    return (row + col) % 2 === 0;
  }

  function getSquareFromClient(clientX: number, clientY: number): string | null {
    if (!boardRef.current) return null;
    const rect = boardRef.current.getBoundingClientRect();
    const sqSize = rect.width / 8;
    const col = Math.floor((clientX - rect.left) / sqSize);
    const row = Math.floor((clientY - rect.top) / sqSize);
    if (row < 0 || row > 7 || col < 0 || col > 7) return null;
    return coordToSq(row, col);
  }

  const handleSquareClick = useCallback((row: number, col: number) => {
    if (disabled) return;
    const sq = coordToSq(row, col);
    const piece = getSquare(row, col);

    if (selected) {
      if (legalMoves.includes(sq)) {
        const selPiece = game.get(selected as any);
        if (selPiece?.type === 'p' && (sq[1] === '1' || sq[1] === '8')) {
          onMove(selected, sq, 'q');
        } else {
          onMove(selected, sq);
        }
        setSelected(null);
        setLegalMoves([]);
      } else if (piece && piece.color === turn) {
        setSelected(sq);
        setLegalMoves(getLegalMovesFrom(sq));
      } else {
        setSelected(null);
        setLegalMoves([]);
      }
    } else if (piece && piece.color === turn) {
      setSelected(sq);
      setLegalMoves(getLegalMovesFrom(sq));
    }
  }, [disabled, selected, legalMoves, turn, game, onMove]);

  const handleContextMenu = useCallback((e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault();
    const sq = coordToSq(row, col);
    if (arrowStart) {
      if (onArrowDraw && sq !== arrowStart) {
        onArrowDraw(arrowStart, sq);
      }
      setArrowStart(null);
    } else {
      setArrowStart(sq);
    }
  }, [arrowStart, onArrowDraw]);

  // ---- Drag and Drop ----
  const handleMouseDown = useCallback((e: React.MouseEvent, row: number, col: number) => {
    if (disabled || e.button !== 0) return;
    const piece = getSquare(row, col);
    if (piece && piece.color === turn) {
      const sq = coordToSq(row, col);
      // Don't drag if square is selected and has legal moves showing
      if (selected !== sq) {
        setSelected(sq);
        setLegalMoves(getLegalMovesFrom(sq));
      }
      setDragPiece({ sq, x: e.clientX, y: e.clientY });
    }
  }, [disabled, turn, selected]);

  const handleDragMove = useCallback((e: React.MouseEvent) => {
    if (dragPiece) {
      setDragPiece(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
      setMousePos({ x: e.clientX, y: e.clientY });
      const sq = getSquareFromClient(e.clientX, e.clientY);
      setDragOver(sq);
    }
  }, [dragPiece]);

  const handleDragEnd = useCallback((e: React.MouseEvent) => {
    if (!dragPiece) return;
    const targetSq = getSquareFromClient(e.clientX, e.clientY);
    if (targetSq && targetSq !== dragPiece.sq && legalMoves.includes(targetSq)) {
      const selPiece = game.get(dragPiece.sq as any);
      if (selPiece?.type === 'p' && (targetSq[1] === '1' || targetSq[1] === '8')) {
        onMove(dragPiece.sq, targetSq, 'q');
      } else {
        onMove(dragPiece.sq, targetSq);
      }
    }
    setDragPiece(null);
    setDragOver(null);
    setMousePos(null);
    setSelected(null);
    setLegalMoves([]);
  }, [dragPiece, legalMoves, game, onMove]);

  const handleGlobalMouseMove = useCallback((e: MouseEvent) => {
    if (dragPiece) {
      setDragPiece(prev => prev ? { ...prev, x: e.clientX, y: e.clientY } : null);
      setMousePos({ x: e.clientX, y: e.clientY });
      const sq = getSquareFromClient(e.clientX, e.clientY);
      setDragOver(sq);
    }
  }, [dragPiece]);

  const handleGlobalMouseUp = useCallback((e: MouseEvent) => {
    if (!dragPiece) return;
    const targetSq = getSquareFromClient(e.clientX, e.clientY);
    if (targetSq && targetSq !== dragPiece.sq && legalMoves.includes(targetSq)) {
      const selPiece = game.get(dragPiece.sq as any);
      if (selPiece?.type === 'p' && (targetSq[1] === '1' || targetSq[1] === '8')) {
        onMove(dragPiece.sq, targetSq, 'q');
      } else {
        onMove(dragPiece.sq, targetSq);
      }
    }
    setDragPiece(null);
    setDragOver(null);
    setMousePos(null);
    setSelected(null);
    setLegalMoves([]);
  }, [dragPiece, legalMoves, game, onMove]);

  // Attach global listeners for drag
  const isDragging = dragPiece !== null;

  const rows = flipped ? [...Array(8)].map((_, i) => 7 - i) : [...Array(8)].map((_, i) => i);
  const cols = flipped ? [...Array(8)].map((_, i) => 7 - i) : [...Array(8)].map((_, i) => i);

  return (
    <div 
      className="board-wrapper"
      onMouseMove={handleDragMove}
      onMouseUp={handleDragEnd}
      onMouseLeave={() => { if (dragPiece) { setDragPiece(null); setDragOver(null); setMousePos(null); } }}
    >
      <div className="chess-board" ref={boardRef}>
        {rows.map(row => cols.map(col => {
          const sq = coordToSq(row, col);
          const piece = getSquare(row, col);
          const light = isLight(row, col);
          const isSelected = selected === sq;
          const isLegal = legalMoves.includes(sq);
          const isCapture = isLegal && piece !== null;
          const isLastMove = lastMove && (sq === lastMove.from || sq === lastMove.to);
          const isCheck = kingSquare === sq;
          const isDraggingThis = dragPiece?.sq === sq;
          const isDragOver = dragOver === sq;
          const isFile = flipped ? row === 7 : row === 7;
          const isRank = flipped ? col === 0 : col === 0;

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) className += ' square--last-move';
          if (isDragOver && dragPiece) className += ' square--drag-over';

          return (
            <div
              key={sq}
              className={className}
              onClick={() => !isDragging && handleSquareClick(row, col)}
              onContextMenu={(e) => handleContextMenu(e, row, col)}
              onMouseDown={(e) => !isDragging && handleMouseDown(e, row, col)}
            >
              {piece && !isDraggingThis && (() => {
                const svg = getPieceSvg(piece);
                return svg ? (
                  <div className="square__piece" dangerouslySetInnerHTML={{ __html: svg }} />
                ) : null;
              })()}
              {coordinates && isFile && (
                <span className="square__coord square__coord--file">{FILES[col]}</span>
              )}
              {coordinates && isRank && (
                <span className="square__coord square__coord--rank">{RANKS[row]}</span>
              )}
            </div>
          );
        }))}
      </div>
      
      {/* Arrows overlay — chess.com style SVG */}
      <svg className="arrows-overlay" viewBox="0 0 8 8" preserveAspectRatio="none">
        <defs>
          {arrows.map((arrow, i) => {
            const markerId = `arrow-head-${i}`;
            return ARROW_MARKER(markerId, arrow.color);
          })}
        </defs>
        {arrows.map((arrow, i) => {
          const fromCoord = sqToCoord(arrow.from);
          const toCoord = sqToCoord(arrow.to);
          const markerId = `arrow-head-${i}`;
          return (
            <line
              key={i}
              x1={fromCoord.col + 0.5}
              y1={fromCoord.row + 0.5}
              x2={toCoord.col + 0.5}
              y2={toCoord.row + 0.5}
              stroke={arrow.color}
              strokeWidth="0.18"
              strokeLinecap="round"
              opacity="0.85"
              markerEnd={`url(#${markerId})`}
            />
          );
        })}
        {arrowStart && mousePos && boardRef.current && (() => {
          const rect = boardRef.current.getBoundingClientRect();
          const sqSize = rect.width / 8;
          const fromCoord = sqToCoord(arrowStart);
          const mx = (mousePos.x - rect.left) / sqSize;
          const my = (mousePos.y - rect.top) / sqSize;
          return (
            <line
              x1={fromCoord.col + 0.5}
              y1={fromCoord.row + 0.5}
              x2={mx}
              y2={my}
              stroke="rgba(79, 70, 229, 0.7)"
              strokeWidth="0.15"
              strokeLinecap="round"
              opacity="0.7"
            />
          );
        })()}
      </svg>

      {/* Dragged piece overlay */}
      {dragPiece && (() => {
        const piece = game.get(dragPiece.sq as any);
        if (!piece) return null;
        const svg = getPieceSvg(piece);
        if (!svg) return null;
        if (!boardRef.current) return null;
        const rect = boardRef.current.getBoundingClientRect();
        const sqSize = rect.width / 8;
        const x = dragPiece.x - rect.left - sqSize / 2;
        const y = dragPiece.y - rect.top - sqSize / 2;
        return (
          <div
            className="dragged-piece"
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: sqSize,
              height: sqSize,
              pointerEvents: 'none',
              zIndex: 100,
            }}
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        );
      })()}
    </div>
  );
}
