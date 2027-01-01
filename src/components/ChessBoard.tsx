import { useState, useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react';
import type { Chess, Square as ChessJsSquare } from 'chess.js';
import PieceSvg from './PieceSvg';
import { getBadgeColor, getBadgeIcon, getBadgeLabel } from '../lib/evaluation';
import type { Arrow, MoveClassification, PieceType } from '../lib/types';

interface ChessBoardProps {
  game: Chess;
  onMove: (from: string, to: string, promotion?: string) => void | boolean;
  disabled?: boolean;
  arrows?: Arrow[];
  onArrowDraw?: (from: string, to: string) => void;
  /** Which color is at the bottom of the board */
  playerColor?: 'w' | 'b';
  lastMove?: { from: string; to: string } | null;
  moveBadge?: { sq: string; classification: MoveClassification } | null;
  coordinates?: boolean;
  animations?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PROMOTIONS: { type: PieceType; label: string }[] = [
  { type: 'q', label: 'Ферзь' },
  { type: 'r', label: 'Ладья' },
  { type: 'b', label: 'Слон' },
  { type: 'n', label: 'Конь' },
];

function arrowMarker(id: string, color: string) {
  return (
    <marker key={id} id={id} markerWidth="0.35" markerHeight="0.35" refX="0.15" refY="0.15" orient="auto">
      <polygon points="0,0 0.3,0.15 0,0.3" fill={color} />
    </marker>
  );
}

interface PieceGlide {
  dx: number;
  dy: number;
  seq: number;
}

interface CaptureFx {
  sq: string;
  color: 'w' | 'b';
  type: PieceType;
  seq: number;
}

function snapshotPieces(game: Chess): Map<string, { color: 'w' | 'b'; type: PieceType }> {
  const map = new Map<string, { color: 'w' | 'b'; type: PieceType }>();
  const b = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (p) map.set(FILES[c] + RANKS[r], { color: p.color, type: p.type });
    }
  }
  return map;
}

export default function ChessBoard({
  game, onMove, disabled = false, arrows = [], onArrowDraw,
  playerColor = 'w', lastMove, moveBadge, coordinates = true, animations = true,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [dragPiece, setDragPiece] = useState<{ sq: string; startX: number; startY: number; x: number; y: number; active: boolean } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [arrowStart, setArrowStart] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);
  const [glides, setGlides] = useState<Record<string, PieceGlide>>({});
  const [captureFx, setCaptureFx] = useState<CaptureFx | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const lastDragMoveRef = useRef<{ from: string; to: string; at: number } | null>(null);
  const prevFenRef = useRef<string>(game.fen());
  const prevPiecesRef = useRef<Map<string, { color: 'w' | 'b'; type: PieceType }>>(snapshotPieces(game));
  const animSeqRef = useRef(0);
  const flipped = playerColor === 'b';
  const currentFen = game.fen();

  const board = game.board();
  const turn = game.turn();
  const inCheck = game.inCheck();
  let kingSquare: string | null = null;
  if (inCheck) {
    outer: for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (p && p.type === 'k' && p.color === turn) {
          kingSquare = FILES[c] + RANKS[r];
          break outer;
        }
      }
    }
  }

  const coordToSq = (row: number, col: number) => FILES[col] + RANKS[row];
  const sqToVisualCoord = (sq: string) => {
    const row = RANKS.indexOf(sq[1]);
    const col = FILES.indexOf(sq[0]);
    return flipped ? { row: 7 - row, col: 7 - col } : { row, col };
  };

  const getLegalMovesFrom = (sq: string): string[] => {
    try {
      return game.moves({ square: sq as ChessJsSquare, verbose: true }).map(m => m.to);
    } catch { return []; }
  };

  const getSquareFromClient = useCallback((clientX: number, clientY: number): string | null => {
    if (!boardRef.current) return null;
    const rect = boardRef.current.getBoundingClientRect();
    if (rect.width === 0) return null;
    const sqSize = rect.width / 8;
    const visualCol = Math.floor((clientX - rect.left) / sqSize);
    const visualRow = Math.floor((clientY - rect.top) / sqSize);
    if (visualRow < 0 || visualRow > 7 || visualCol < 0 || visualCol > 7) return null;
    const row = flipped ? 7 - visualRow : visualRow;
    const col = flipped ? 7 - visualCol : visualCol;
    return coordToSq(row, col);
  }, [flipped]);

  const clearSelection = useCallback(() => {
    setSelected(null);
    setLegalMoves([]);
    setDragPiece(null);
    setDragOver(null);
    setMousePos(null);
  }, []);

  // Clear selection whenever the board position changes (e.g. opponent move)
  useEffect(() => {
    clearSelection();
    setPendingPromotion(null);
  }, [currentFen, clearSelection]);

  // Trigger smooth glide + capture burst animation when a piece moves
  useLayoutEffect(() => {
    if (prevFenRef.current === currentFen) return;
    prevFenRef.current = currentFen;
    const prevPieces = prevPiecesRef.current;
    prevPiecesRef.current = snapshotPieces(game);

    if (!animations || !lastMove?.from || !lastMove?.to) {
      setGlides({});
      setCaptureFx(null);
      return;
    }

    const seq = ++animSeqRef.current;
    const movedPiece = game.get(lastMove.to as ChessJsSquare);

    // Detect regular capture or en-passant capture
    let nextCapture: CaptureFx | null = null;
    const prevAtTo = prevPieces.get(lastMove.to);
    if (prevAtTo && movedPiece && prevAtTo.color !== movedPiece.color) {
      nextCapture = { sq: lastMove.to, color: prevAtTo.color, type: prevAtTo.type, seq };
    } else if (
      movedPiece?.type === 'p' &&
      lastMove.from[0] !== lastMove.to[0] &&
      !prevAtTo
    ) {
      const epSq = lastMove.to[0] + lastMove.from[1];
      const epVictim = prevPieces.get(epSq);
      if (epVictim && epVictim.color !== movedPiece.color) {
        nextCapture = { sq: epSq, color: epVictim.color, type: epVictim.type, seq };
      }
    }
    setCaptureFx(nextCapture);

    const recentDrag = lastDragMoveRef.current;
    const wasDragged = Boolean(
      recentDrag &&
      recentDrag.from === lastMove.from &&
      recentDrag.to === lastMove.to &&
      Date.now() - recentDrag.at < 450
    );

    const prevAtFrom = prevPieces.get(lastMove.from);
    const isGenuineForwardMove = Boolean(prevAtFrom && movedPiece && prevAtFrom.color === movedPiece.color);

    if (wasDragged || !isGenuineForwardMove) {
      if (wasDragged) lastDragMoveRef.current = null;
      setGlides({});
      if (!isGenuineForwardMove) setCaptureFx(null);
    } else {
      const fromVis = sqToVisualCoord(lastMove.from);
      const toVis = sqToVisualCoord(lastMove.to);
      const nextGlides: Record<string, PieceGlide> = {
        [lastMove.to]: {
          dx: (fromVis.col - toVis.col) * 100,
          dy: (fromVis.row - toVis.row) * 100,
          seq,
        },
      };

      // Animate castling rook alongside the king
      if (movedPiece?.type === 'k') {
        const castleMap: Record<string, [string, string]> = {
          'e1-g1': ['h1', 'f1'],
          'e1-c1': ['a1', 'd1'],
          'e8-g8': ['h8', 'f8'],
          'e8-c8': ['a8', 'd8'],
        };
        const rookPair = castleMap[`${lastMove.from}-${lastMove.to}`];
        if (rookPair) {
          const [rFrom, rTo] = rookPair;
          const rFromVis = sqToVisualCoord(rFrom);
          const rToVis = sqToVisualCoord(rTo);
          nextGlides[rTo] = {
            dx: (rFromVis.col - rToVis.col) * 100,
            dy: (rFromVis.row - rToVis.row) * 100,
            seq,
          };
        }
      }
      setGlides(nextGlides);
    }

    const timer = setTimeout(() => {
      setGlides(curr => (curr[lastMove.to]?.seq === seq ? {} : curr));
      setCaptureFx(curr => (curr?.seq === seq ? null : curr));
    }, 360);
    return () => clearTimeout(timer);
  }, [currentFen, lastMove?.from, lastMove?.to, flipped, animations]);

  const attemptMove = useCallback((from: string, to: string, viaDrag = false) => {
    const piece = game.get(from as ChessJsSquare);
    if (piece?.type === 'p' && (to[1] === '1' || to[1] === '8')) {
      setPendingPromotion({ from, to });
      return;
    }
    if (viaDrag) {
      lastDragMoveRef.current = { from, to, at: Date.now() };
    }
    onMove(from, to);
  }, [game, onMove]);

  const handleSquareClick = useCallback((row: number, col: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (disabled || pendingPromotion) return;
    const sq = coordToSq(row, col);
    const piece = board[row][col];

    if (selected) {
      if (selected === sq) {
        clearSelection();
      } else if (legalMoves.includes(sq)) {
        attemptMove(selected, sq);
        clearSelection();
      } else if (piece && piece.color === turn) {
        setSelected(sq);
        setLegalMoves(getLegalMovesFrom(sq));
      } else {
        clearSelection();
      }
    } else if (piece && piece.color === turn) {
      setSelected(sq);
      setLegalMoves(getLegalMovesFrom(sq));
    }
  }, [disabled, pendingPromotion, selected, legalMoves, turn, game, board, attemptMove, clearSelection]);

  const handleMouseDown = useCallback((e: React.MouseEvent, row: number, col: number) => {
    if (disabled || e.button !== 0 || pendingPromotion) return;
    const piece = board[row][col];
    if (!piece || piece.color !== turn) return;
    const sq = coordToSq(row, col);
    setDragPiece({ sq, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false });
  }, [disabled, pendingPromotion, board, turn]);

  // Global listeners so dragging outside the board still works
  useEffect(() => {
    if (!dragPiece) return;

    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragPiece.startX;
      const dy = e.clientY - dragPiece.startY;
      const isActive = dragPiece.active || Math.hypot(dx, dy) > 4;
      if (isActive && !dragPiece.active) {
        setSelected(dragPiece.sq);
        setLegalMoves(getLegalMovesFrom(dragPiece.sq));
      }
      setDragPiece(prev => prev ? { ...prev, x: e.clientX, y: e.clientY, active: prev.active || isActive } : null);
      if (isActive) {
        setMousePos({ x: e.clientX, y: e.clientY });
        setDragOver(getSquareFromClient(e.clientX, e.clientY));
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (dragPiece.active) {
        const targetSq = getSquareFromClient(e.clientX, e.clientY);
        const moves = getLegalMovesFrom(dragPiece.sq);
        suppressClickRef.current = true;
        if (targetSq && targetSq !== dragPiece.sq && moves.includes(targetSq)) {
          attemptMove(dragPiece.sq, targetSq, true);
        }
        setSelected(null);
        setLegalMoves([]);
      }
      setDragPiece(null);
      setDragOver(null);
      setMousePos(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [dragPiece, attemptMove, getSquareFromClient]);

  const handleContextMenu = useCallback((e: React.MouseEvent, row: number, col: number) => {
    e.preventDefault();
    const sq = coordToSq(row, col);
    if (arrowStart) {
      if (onArrowDraw && sq !== arrowStart) onArrowDraw(arrowStart, sq);
      setArrowStart(null);
      setMousePos(null);
    } else {
      setArrowStart(sq);
    }
  }, [arrowStart, onArrowDraw]);

  const handleBoardMouseMove = (e: React.MouseEvent) => {
    if (arrowStart) setMousePos({ x: e.clientX, y: e.clientY });
  };

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div
      className="board-wrapper"
      onMouseMove={handleBoardMouseMove}
      onContextMenu={e => e.preventDefault()}
    >
      <div className="chess-board" ref={boardRef}>
        {rows.map(row => cols.map(col => {
          const sq = coordToSq(row, col);
          const piece = board[row][col];
          const light = (row + col) % 2 === 0;
          const isSelected = selected === sq;
          const isLegal = legalMoves.includes(sq);
          const isCapture = isLegal && piece !== null;
          const isLastMove = lastMove && (sq === lastMove.from || sq === lastMove.to);
          const isCheck = kingSquare === sq;
          const isDraggingThis = Boolean(dragPiece?.active && dragPiece.sq === sq);
          const isFile = flipped ? row === 0 : row === 7;
          const isRank = flipped ? col === 7 : col === 0;

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) className += ' square--last-move';
          if (dragOver === sq && dragPiece?.active) className += ' square--drag-over';

          const glide = glides[sq];
          const glideStyle = glide
            ? ({ '--from-x': `${glide.dx}%`, '--from-y': `${glide.dy}%` } as CSSProperties)
            : undefined;
          const isCaptureHere = captureFx && captureFx.sq === sq;

          return (
            <div
              key={sq}
              className={className}
              onClick={() => handleSquareClick(row, col)}
              onContextMenu={(e) => handleContextMenu(e, row, col)}
              onMouseDown={(e) => handleMouseDown(e, row, col)}
            >
              {isCaptureHere && (
                <>
                  <span key={`burst-${captureFx.seq}`} className="capture-burst" />
                  <span key={`ghost-${captureFx.seq}`} className="captured-ghost">
                    <PieceSvg color={captureFx.color} type={captureFx.type} className="square__piece" />
                  </span>
                </>
              )}
              {piece && !isDraggingThis && (
                <span
                  key={glide ? `g-${glide.seq}` : 'static'}
                  className={`square__piece-wrap ${glide ? 'square__piece-wrap--glide' : ''}`}
                  style={glideStyle}
                >
                  <PieceSvg color={piece.color} type={piece.type} className="square__piece" />
                </span>
              )}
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

      {/* Team arrows overlay */}
      <svg className="arrows-overlay" viewBox="0 0 8 8" preserveAspectRatio="none">
        <defs>
          {arrows.map((arrow, i) => arrowMarker(`arrow-head-${i}`, arrow.color))}
        </defs>
        {arrows.map((arrow, i) => {
          const fromCoord = sqToVisualCoord(arrow.from);
          const toCoord = sqToVisualCoord(arrow.to);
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
              markerEnd={`url(#arrow-head-${i})`}
            />
          );
        })}
        {arrowStart && mousePos && boardRef.current && (() => {
          const rect = boardRef.current.getBoundingClientRect();
          const sqSize = rect.width / 8;
          const fromCoord = sqToVisualCoord(arrowStart);
          return (
            <line
              x1={fromCoord.col + 0.5}
              y1={fromCoord.row + 0.5}
              x2={(mousePos.x - rect.left) / sqSize}
              y2={(mousePos.y - rect.top) / sqSize}
              stroke="rgba(79, 70, 229, 0.7)"
              strokeWidth="0.15"
              strokeLinecap="round"
              opacity="0.7"
            />
          );
        })()}
      </svg>

      {/* Circular move-quality badge on the played piece's square */}
      {moveBadge && moveBadge.classification && (() => {
        const coord = sqToVisualCoord(moveBadge.sq);
        const bg = getBadgeColor(moveBadge.classification);
        const icon = getBadgeIcon(moveBadge.classification);
        const label = getBadgeLabel(moveBadge.classification);
        const alignRight = coord.col >= 5;
        const alignBottom = coord.row === 0;
        return (
          <div
            key={`${moveBadge.sq}-${moveBadge.classification}-${currentFen}`}
            className={`move-quality-overlay ${alignRight ? 'move-quality-overlay--left' : ''} ${alignBottom ? 'move-quality-overlay--below' : ''}`}
            style={{
              left: `${(coord.col + 1) * 12.5}%`,
              top: `${coord.row * 12.5}%`,
            }}
            title={label}
          >
            <span className="move-quality-circle" style={{ background: bg }}>
              {icon}
            </span>
            <span className="move-quality-label" style={{ background: bg }}>
              {label}
            </span>
          </div>
        );
      })()}

      {/* Dragged piece follows cursor */}
      {dragPiece?.active && (() => {
        const piece = game.get(dragPiece.sq as ChessJsSquare);
        if (!piece || !boardRef.current) return null;
        const rect = boardRef.current.getBoundingClientRect();
        const sqSize = rect.width / 8;
        return (
          <div
            className="dragged-piece"
            style={{
              position: 'absolute',
              left: dragPiece.x - rect.left - sqSize / 2,
              top: dragPiece.y - rect.top - sqSize / 2,
              width: sqSize,
              height: sqSize,
              pointerEvents: 'none',
              zIndex: 100,
            }}
          >
            <PieceSvg color={piece.color} type={piece.type} />
          </div>
        );
      })()}

      {/* Promotion picker */}
      {pendingPromotion && (
        <div className="promotion-overlay" onClick={() => setPendingPromotion(null)}>
          <div className="promotion-picker" onClick={e => e.stopPropagation()}>
            {PROMOTIONS.map(p => (
              <button
                key={p.type}
                className="promotion-picker__btn"
                title={p.label}
                onClick={() => {
                  onMove(pendingPromotion.from, pendingPromotion.to, p.type);
                  setPendingPromotion(null);
                }}
              >
                <PieceSvg color={turn} type={p.type} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
