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
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export default function ChessBoard({ 
  game, onMove, disabled = false, arrows = [], onArrowDraw, playerColor = 'w', lastMove 
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [arrowStart, setArrowStart] = useState<string | null>(null);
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

  const rows = flipped ? [...Array(8)].map((_, i) => 7 - i) : [...Array(8)].map((_, i) => i);
  const cols = flipped ? [...Array(8)].map((_, i) => 7 - i) : [...Array(8)].map((_, i) => i);

  return (
    <div className="board-wrapper">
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
          const isFile = flipped ? row === 7 : row === 7;
          const isRank = flipped ? col === 0 : col === 0;

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) className += ' square--last-move';

          return (
            <div
              key={sq}
              className={className}
              onClick={() => handleSquareClick(row, col)}
              onContextMenu={(e) => handleContextMenu(e, row, col)}
            >
              {piece && (() => {
                const svg = getPieceSvg(piece);
                return svg ? (
                  <div className="square__piece" dangerouslySetInnerHTML={{ __html: svg }} />
                ) : null;
              })()}
              {isFile && (
                <span className="square__coord square__coord--file">{FILES[col]}</span>
              )}
              {isRank && (
                <span className="square__coord square__coord--rank">{RANKS[row]}</span>
              )}
            </div>
          );
        }))}
      </div>
      
      {/* Arrows overlay */}
      <svg className="arrows-overlay" viewBox="0 0 8 8" preserveAspectRatio="none">
        {arrows.map((arrow, i) => {
          const fromCoord = sqToCoord(arrow.from);
          const toCoord = sqToCoord(arrow.to);
          return (
            <line
              key={i}
              x1={fromCoord.col + 0.5}
              y1={fromCoord.row + 0.5}
              x2={toCoord.col + 0.5}
              y2={toCoord.row + 0.5}
              stroke={arrow.color}
              strokeWidth="0.12"
              strokeLinecap="round"
              opacity="0.7"
            />
          );
        })}
        {arrowStart && (
          <circle
            cx={sqToCoord(arrowStart).col + 0.5}
            cy={sqToCoord(arrowStart).row + 0.5}
            r="0.2"
            fill="rgba(79, 70, 229, 0.5)"
          />
        )}
      </svg>
    </div>
  );
}
