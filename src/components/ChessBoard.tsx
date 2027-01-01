import { useState, useCallback, useEffect, useRef, useId, type MouseEvent as ReactMouseEvent, type CSSProperties } from 'react';
import { Chess, type Square as ChessJsSquare } from 'chess.js';
import PieceSvg from './PieceSvg';
import type { Arrow, PieceType, Premove } from '../lib/types';

interface ChessBoardProps {
  game: Chess;
  onMove: (from: string, to: string, promotion?: string) => unknown;
  disabled?: boolean;
  arrows?: Arrow[];
  onArrowDraw?: (from: string, to: string) => void;
  arrowsEnabled?: boolean;
  /** Which color is at the bottom of the board. */
  playerColor?: 'w' | 'b';
  lastMove?: { from: string; to: string } | null;
  coordinates?: boolean;
  /** Color controlled by the local player, used for pre-moves. */
  myColor?: 'w' | 'b';
  premoveEnabled?: boolean;
  premove?: Premove | null;
  onPremove?: (premove: Premove) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PROMOTIONS: { type: PieceType; label: string }[] = [
  { type: 'q', label: 'Ферзь' },
  { type: 'r', label: 'Ладья' },
  { type: 'b', label: 'Слон' },
  { type: 'n', label: 'Конь' },
];

interface DragCandidate { sq: string; startX: number; startY: number }
interface DragVisual extends DragCandidate { x: number; y: number; active: boolean }
interface ArrowCandidate { from: string; startX: number; startY: number }
interface ArrowVisual extends ArrowCandidate { x: number; y: number; active: boolean }

function arrowMarker(id: string, color: string) {
  return (
    <marker key={id} id={id} markerWidth="0.35" markerHeight="0.35" refX="0.15" refY="0.15" orient="auto">
      <polygon points="0,0 0.3,0.15 0,0.3" fill={color} />
    </marker>
  );
}

export default function ChessBoard({
  game, onMove, disabled = false, arrows = [], onArrowDraw, arrowsEnabled = false,
  playerColor = 'w', lastMove, coordinates = true, myColor = 'w',
  premoveEnabled = false, premove = null, onPremove,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [dragCandidate, setDragCandidate] = useState<DragCandidate | null>(null);
  const [dragVisual, setDragVisual] = useState<DragVisual | null>(null);
  const [arrowCandidate, setArrowCandidate] = useState<ArrowCandidate | null>(null);
  const [arrowVisual, setArrowVisual] = useState<ArrowVisual | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; premove: boolean } | null>(null);
  const [capturedGhost, setCapturedGhost] = useState<{ sq: string; color: 'w' | 'b'; type: PieceType; key: number } | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const dragRef = useRef<DragVisual | null>(null);
  const arrowRef = useRef<ArrowVisual | null>(null);
  const previousBoardRef = useRef(game.board());
  const ghostKeyRef = useRef(0);
  const reactId = useId().replace(/:/g, '');
  const flipped = playerColor === 'b';

  const board = game.board();
  const turn = game.turn();
  const inCheck = game.inCheck();
  const isPremoveInteraction = Boolean(disabled && premoveEnabled && onPremove && myColor && turn !== myColor);
  const selectableColor = isPremoveInteraction ? myColor : turn;
  let kingSquare: string | null = null;
  if (inCheck) {
    outer: for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === 'k' && piece.color === turn) {
          kingSquare = FILES[c] + RANKS[r];
          break outer;
        }
      }
    }
  }

  const coordToSq = useCallback((row: number, col: number) => FILES[col] + RANKS[row], []);
  const sqToVisualCoord = useCallback((sq: string) => {
    const row = RANKS.indexOf(sq[1]);
    const col = FILES.indexOf(sq[0]);
    return flipped ? { row: 7 - row, col: 7 - col } : { row, col };
  }, [flipped]);
  const sqToBoardCoord = useCallback((sq: string) => ({ row: RANKS.indexOf(sq[1]), col: FILES.indexOf(sq[0]) }), []);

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
  }, [flipped, coordToSq]);

  const getLegalMovesFrom = useCallback((sq: string, forPremove = isPremoveInteraction): string[] => {
    try {
      if (!forPremove) return game.moves({ square: sq as ChessJsSquare, verbose: true }).map(move => move.to);
      // chess.js generates moves for the side to move.  Switch only the FEN
      // turn field to inspect what the local player could play next.
      const parts = game.fen().split(' ');
      parts[1] = myColor;
      const premoveGame = new Chess(parts.join(' '));
      return premoveGame.moves({ square: sq as ChessJsSquare, verbose: true }).map(move => move.to);
    } catch {
      return [];
    }
  }, [game, isPremoveInteraction, myColor]);

  const clearSelection = useCallback(() => {
    setSelected(null);
    setLegalMoves([]);
    setDragCandidate(null);
    setDragVisual(null);
    dragRef.current = null;
  }, []);

  useEffect(() => {
    clearSelection();
    setPendingPromotion(null);
    setArrowCandidate(null);
    setArrowVisual(null);
    arrowRef.current = null;
  }, [game.fen(), clearSelection]);

  // Keep a short-lived ghost of a captured piece so its fade-out is visible.
  useEffect(() => {
    const previous = previousBoardRef.current;
    const current = game.board();
    if (lastMove) {
      const { row, col } = sqToBoardCoord(lastMove.to);
      const oldPiece = previous?.[row]?.[col];
      const newPiece = current[row]?.[col];
      if (oldPiece && (!newPiece || newPiece.color !== oldPiece.color || newPiece.type !== oldPiece.type)) {
        ghostKeyRef.current += 1;
        setCapturedGhost({ sq: lastMove.to, color: oldPiece.color, type: oldPiece.type, key: ghostKeyRef.current });
      }
    }
    previousBoardRef.current = current;
  }, [game.fen(), lastMove?.from, lastMove?.to, sqToBoardCoord]);

  useEffect(() => {
    if (!capturedGhost) return;
    const timer = window.setTimeout(() => setCapturedGhost(null), 120);
    return () => window.clearTimeout(timer);
  }, [capturedGhost]);

  const executeMove = useCallback((from: string, to: string, promotion?: string, premove = isPremoveInteraction) => {
    if (premove) onPremove?.({ from, to, promotion });
    else onMove(from, to, promotion);
    clearSelection();
  }, [isPremoveInteraction, onPremove, onMove, clearSelection]);

  const attemptMove = useCallback((from: string, to: string) => {
    const piece = game.get(from as ChessJsSquare);
    if (piece?.type === 'p' && (to[1] === '1' || to[1] === '8')) {
      setPendingPromotion({ from, to, premove: isPremoveInteraction });
      return;
    }
    executeMove(from, to, undefined, isPremoveInteraction);
  }, [game, executeMove, isPremoveInteraction]);

  const canSelectSquare = useCallback((sq: string) => {
    if (disabled && !isPremoveInteraction) return false;
    const piece = game.get(sq as ChessJsSquare);
    return Boolean(piece && piece.color === selectableColor);
  }, [disabled, isPremoveInteraction, game, selectableColor]);

  const handleSquareClick = useCallback((row: number, col: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (pendingPromotion || (disabled && !isPremoveInteraction)) return;
    const sq = coordToSq(row, col);
    if (selected) {
      if (selected === sq) {
        clearSelection();
      } else if (legalMoves.includes(sq)) {
        attemptMove(selected, sq);
      } else if (canSelectSquare(sq)) {
        setSelected(sq);
        setLegalMoves(getLegalMovesFrom(sq));
      } else {
        clearSelection();
      }
    } else if (canSelectSquare(sq)) {
      setSelected(sq);
      setLegalMoves(getLegalMovesFrom(sq));
    }
  }, [pendingPromotion, disabled, isPremoveInteraction, selected, legalMoves, coordToSq, attemptMove, canSelectSquare, getLegalMovesFrom, clearSelection]);

  const handleMouseDown = useCallback((event: ReactMouseEvent, row: number, col: number) => {
    const sq = coordToSq(row, col);
    if (event.button === 2) {
      event.preventDefault();
      if (!arrowsEnabled || !onArrowDraw || disabled) return;
      const visual = { from: sq, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false };
      arrowRef.current = visual;
      setArrowCandidate({ from: sq, startX: event.clientX, startY: event.clientY });
      setArrowVisual(visual);
      return;
    }
    if (event.button !== 0 || pendingPromotion || !canSelectSquare(sq)) return;
    const visual = { sq, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false };
    dragRef.current = visual;
    setDragCandidate({ sq, startX: event.clientX, startY: event.clientY });
    setDragVisual(visual);
  }, [coordToSq, arrowsEnabled, onArrowDraw, disabled, pendingPromotion, canSelectSquare]);

  // Left-button dragging.  A click without movement remains a normal selection.
  useEffect(() => {
    if (!dragCandidate) return;
    const onMouseMove = (event: MouseEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const active = current.active || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 4;
      const next = { ...current, x: event.clientX, y: event.clientY, active };
      dragRef.current = next;
      setDragVisual(next);
      if (active) {
        setSelected(current.sq);
        setLegalMoves(getLegalMovesFrom(current.sq));
      }
    };
    const onMouseUp = (event: MouseEvent) => {
      const current = dragRef.current;
      if (current?.active) {
        const target = getSquareFromClient(event.clientX, event.clientY);
        const moves = getLegalMovesFrom(current.sq);
        suppressClickRef.current = true;
        if (target && target !== current.sq && moves.includes(target)) attemptMove(current.sq, target);
        setSelected(null);
        setLegalMoves([]);
      }
      dragRef.current = null;
      setDragCandidate(null);
      setDragVisual(null);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [dragCandidate, getLegalMovesFrom, getSquareFromClient, attemptMove]);

  // Right-button dragging draws an arrow.  A right click without movement
  // toggles a one-square highlight, which is useful for tactical notes.
  useEffect(() => {
    if (!arrowCandidate) return;
    const onMouseMove = (event: MouseEvent) => {
      const current = arrowRef.current;
      if (!current) return;
      const active = current.active || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 4;
      const next = { ...current, x: event.clientX, y: event.clientY, active };
      arrowRef.current = next;
      setArrowVisual(next);
    };
    const onMouseUp = (event: MouseEvent) => {
      const current = arrowRef.current;
      if (current) {
        const target = getSquareFromClient(event.clientX, event.clientY) || current.from;
        onArrowDraw?.(current.from, target);
      }
      arrowRef.current = null;
      setArrowCandidate(null);
      setArrowVisual(null);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [arrowCandidate, getSquareFromClient, onArrowDraw]);

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const markerPrefix = `arrow-${reactId}`;

  return (
    <div className="board-wrapper" onContextMenu={event => event.preventDefault()}>
      <div className="chess-board" ref={boardRef}>
        {rows.map(row => cols.map(col => {
          const sq = coordToSq(row, col);
          const piece = board[row][col];
          const light = (row + col) % 2 === 0;
          const isSelected = selected === sq;
          const isLegal = legalMoves.includes(sq);
          const isCapture = isLegal && piece !== null;
          const isLastMove = Boolean(lastMove && (sq === lastMove.from || sq === lastMove.to));
          const isCheck = kingSquare === sq;
          const isDraggingThis = Boolean(dragVisual?.active && dragVisual.sq === sq);
          const isFile = flipped ? row === 0 : row === 7;
          const isRank = flipped ? col === 7 : col === 0;
          const isPremoveFrom = premove?.from === sq;
          const isPremoveTo = premove?.to === sq;
          const isMoving = Boolean(lastMove?.to === sq);

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) className += ' square--last-move';
          if (isPremoveFrom) className += ' square--premove-from';
          if (isPremoveTo) className += ' square--premove-to';

          let pieceStyle: CSSProperties | undefined;
          if (isMoving && lastMove) {
            const from = sqToVisualCoord(lastMove.from);
            const to = sqToVisualCoord(lastMove.to);
            pieceStyle = {
              '--piece-slide-x': `${(from.col - to.col) * 100}%`,
              '--piece-slide-y': `${(from.row - to.row) * 100}%`,
            } as CSSProperties;
          }

          return (
            <div
              key={sq}
              data-square={sq}
              aria-label={sq}
              className={className}
              onClick={() => handleSquareClick(row, col)}
              onMouseDown={event => handleMouseDown(event, row, col)}
            >
              {piece && !isDraggingThis && (
                <PieceSvg
                  key={`${sq}-${game.fen()}-${isMoving ? 'moving' : 'still'}`}
                  color={piece.color}
                  type={piece.type}
                  className={`square__piece ${isMoving ? 'square__piece--moving' : ''}`}
                  style={pieceStyle}
                />
              )}
              {capturedGhost?.sq === sq && (
                <PieceSvg
                  key={`ghost-${capturedGhost.key}`}
                  color={capturedGhost.color}
                  type={capturedGhost.type}
                  className="square__piece square__piece--captured"
                />
              )}
              {coordinates && isFile && <span className="square__coord square__coord--file">{FILES[col]}</span>}
              {coordinates && isRank && <span className="square__coord square__coord--rank">{RANKS[row]}</span>}
            </div>
          );
        }))}
      </div>

      <svg className="arrows-overlay" viewBox="0 0 8 8" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          {arrows.map((arrow, index) => arrowMarker(`${markerPrefix}-${index}`, arrow.color))}
          {premove && arrowMarker(`${markerPrefix}-premove`, '#3B82F6')}
        </defs>
        {arrows.map((arrow, index) => {
          const from = sqToVisualCoord(arrow.from);
          const to = sqToVisualCoord(arrow.to);
          if (arrow.from === arrow.to) {
            return <circle key={`arrow-${index}`} cx={from.col + 0.5} cy={from.row + 0.5} r="0.32" fill="none" stroke={arrow.color} strokeWidth="0.12" opacity="0.8" />;
          }
          return (
            <line
              key={`arrow-${index}`}
              x1={from.col + 0.5} y1={from.row + 0.5}
              x2={to.col + 0.5} y2={to.row + 0.5}
              stroke={arrow.color} strokeWidth="0.16" strokeLinecap="round" opacity="0.85"
              markerEnd={`url(#${markerPrefix}-${index})`}
            />
          );
        })}
        {premove && (() => {
          const from = sqToVisualCoord(premove.from);
          const to = sqToVisualCoord(premove.to);
          if (premove.from === premove.to) return null;
          return <line x1={from.col + 0.5} y1={from.row + 0.5} x2={to.col + 0.5} y2={to.row + 0.5} stroke="#3B82F6" strokeWidth="0.12" strokeDasharray="0.18 0.12" strokeLinecap="round" opacity="0.8" markerEnd={`url(#${markerPrefix}-premove)`} />;
        })()}
        {arrowVisual?.active && boardRef.current && (() => {
          const rect = boardRef.current.getBoundingClientRect();
          const sqSize = rect.width / 8;
          const from = sqToVisualCoord(arrowVisual.from);
          return <line x1={from.col + 0.5} y1={from.row + 0.5} x2={(arrowVisual.x - rect.left) / sqSize} y2={(arrowVisual.y - rect.top) / sqSize} stroke="#4F46E5" strokeWidth="0.14" strokeLinecap="round" opacity="0.75" />;
        })()}
      </svg>

      {dragVisual?.active && boardRef.current && (() => {
        const piece = game.get(dragVisual.sq as ChessJsSquare);
        if (!piece) return null;
        const rect = boardRef.current.getBoundingClientRect();
        const sqSize = rect.width / 8;
        return (
          <div className="dragged-piece" style={{ position: 'absolute', left: dragVisual.x - rect.left - sqSize / 2, top: dragVisual.y - rect.top - sqSize / 2, width: sqSize, height: sqSize, pointerEvents: 'none', zIndex: 100 }}>
            <PieceSvg color={piece.color} type={piece.type} />
          </div>
        );
      })()}

      {pendingPromotion && (
        <div className="promotion-overlay" onClick={() => setPendingPromotion(null)}>
          <div className="promotion-picker" onClick={event => event.stopPropagation()}>
            {PROMOTIONS.map(option => (
              <button
                key={option.type}
                className="promotion-picker__btn"
                title={option.label}
                onClick={() => {
                  executeMove(pendingPromotion.from, pendingPromotion.to, option.type, pendingPromotion.premove);
                  setPendingPromotion(null);
                }}
              >
                <PieceSvg color={pendingPromotion.premove ? myColor : turn} type={option.type} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
