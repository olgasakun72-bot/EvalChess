import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { Chess, type Square as ChessJsSquare } from 'chess.js';
import PieceSvg from './PieceSvg';
import SvgIcon from './SvgIcon';
import { getBadgeColor, getBadgeIconUrl, getBadgeLabel } from '../lib/evaluation';
import type { Arrow, MoveClassification, PieceColor, PieceType } from '../lib/types';

export interface BoardIntroBanner {
  whiteName: string;
  blackName: string;
  whiteElo?: number;
  blackElo?: number;
  timeControl: string;
  mySide?: 'w' | 'b' | null;
}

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
  /** Enables Ctrl + Left-Click temporary calculation sandbox */
  allowCalcMode?: boolean;
  /** Called with temporary FEN during Ctrl calculation, or null when Ctrl is released */
  onPreviewFenChange?: (fen: string | null) => void;
  /** Unique key that triggers the staggered piece-cascade & matchup start animation */
  introKey?: string | null;
  /** Matchup info rendered inside the non-blocking start-of-game banner */
  introBanner?: BoardIntroBanner | null;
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

interface PieceInfo {
  color: PieceColor;
  type: PieceType;
}

interface GlideItem {
  id: string;
  toSq: string;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  color: PieceColor;
  type: PieceType;
  seq: number;
}

interface CaptureFx {
  sq: string;
  color: PieceColor;
  type: PieceType;
  seq: number;
}

function snapshotPieces(game: Chess): Map<string, PieceInfo> {
  const map = new Map<string, PieceInfo>();
  const b = game.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = b[r][c];
      if (p) map.set(FILES[c] + RANKS[r], { color: p.color, type: p.type });
    }
  }
  return map;
}

/**
 * GPU-composited floating piece glider rendered on top of the board via Web Animations API.
 * Smooth 60fps flight that never clips behind neighboring squares and never glitches.
 */
function GlideActor({ item, onDone }: { item: GlideItem; onDone: (seq: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const dxPct = (item.fromCol - item.toCol) * 100;
    const dyPct = (item.fromRow - item.toRow) * 100;

    if (typeof el.animate === 'function') {
      const anim = el.animate(
        [
          { transform: `translate3d(${dxPct}%, ${dyPct}%, 0) scale(1.03)` },
          {
            transform: `translate3d(${dxPct * 0.44}%, ${dyPct * 0.44 - 5}%, 0) scale(1.1)`,
            offset: 0.46,
          },
          { transform: 'translate3d(0%, 0%, 0) scale(1)' },
        ],
        {
          duration: 300,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        },
      );
      anim.onfinish = () => onDone(item.seq);
      return () => {
        anim.cancel();
      };
    }
    const timer = setTimeout(() => onDone(item.seq), 310);
    return () => clearTimeout(timer);
  }, [item, onDone]);

  return (
    <div
      ref={ref}
      className="piece-glide-actor"
      style={{
        left: `${item.toCol * 12.5}%`,
        top: `${item.toRow * 12.5}%`,
      }}
    >
      <PieceSvg color={item.color} type={item.type} className="square__piece" />
    </div>
  );
}

export default function ChessBoard({
  game,
  onMove,
  disabled = false,
  arrows = [],
  onArrowDraw,
  playerColor = 'w',
  lastMove,
  moveBadge,
  coordinates = true,
  animations = true,
  allowCalcMode = false,
  onPreviewFenChange,
  introKey = null,
  introBanner = null,
}: ChessBoardProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [legalMoves, setLegalMoves] = useState<string[]>([]);
  const [dragPiece, setDragPiece] = useState<{
    sq: string;
    startX: number;
    startY: number;
    x: number;
    y: number;
    active: boolean;
    isTouch?: boolean;
  } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [arrowStart, setArrowStart] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; isCalc?: boolean } | null>(null);

  // ---- Cinematic start-of-game animation (staggered piece cascade + board shimmer + VS banner) ----
  const [introActive, setIntroActive] = useState(false);
  const lastIntroKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!introKey || !animations) {
      setIntroActive(false);
      return;
    }
    if (lastIntroKeyRef.current === introKey) return;
    lastIntroKeyRef.current = introKey;
    setIntroActive(true);
    const timer = setTimeout(() => setIntroActive(false), 1650);
    return () => clearTimeout(timer);
  }, [introKey, animations]);

  // Dismiss intro early as soon as a move is played so it never lingers during active play
  useEffect(() => {
    if (lastMove && introActive) {
      setIntroActive(false);
    }
  }, [lastMove, introActive]);

  // ---- Ctrl + LMB interactive calculation sandbox ----
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [calcFen, setCalcFen] = useState<string | null>(null);
  const [calcLastMove, setCalcLastMove] = useState<{ from: string; to: string } | null>(null);
  const [calcLine, setCalcLine] = useState<string[]>([]);

  // ---- Smooth Web Animations glide + capture fx ----
  const [glideItems, setGlideItems] = useState<GlideItem[]>([]);
  const [captureFx, setCaptureFx] = useState<CaptureFx | null>(null);

  const boardRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const lastDragMoveRef = useRef<{ from: string; to: string; at: number } | null>(null);
  const animSeqRef = useRef(0);

  const flipped = playerColor === 'b';
  const liveFen = game.fen();
  const isCalcMode = allowCalcMode && ctrlHeld;

  // Displayed position: temporary Ctrl variation while holding Ctrl, else live game
  const displayGame = useMemo(() => {
    if (isCalcMode && calcFen) {
      try { return new Chess(calcFen); } catch { /* fallback */ }
    }
    return game;
  }, [isCalcMode, calcFen, game]);

  const currentFen = displayGame.fen();
  const effectiveLastMove = isCalcMode && calcLastMove ? calcLastMove : lastMove;

  const prevFenRef = useRef<string>(currentFen);
  const prevPiecesRef = useRef<Map<string, PieceInfo>>(snapshotPieces(displayGame));

  // Notify parent when Ctrl preview FEN changes so Eval Bar reflects calculated line
  useEffect(() => {
    if (!onPreviewFenChange) return;
    onPreviewFenChange(isCalcMode && calcFen ? calcFen : null);
  }, [isCalcMode, calcFen, onPreviewFenChange]);

  // Global Ctrl press / release listeners: releasing Ctrl ALWAYS snaps back to real game
  useEffect(() => {
    if (!allowCalcMode) {
      setCtrlHeld(false);
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcLine([]);
      return;
    }

    const resetCalc = () => {
      setCtrlHeld(false);
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcLine([]);
      setSelected(null);
      setLegalMoves([]);
      setPendingPromotion(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control' && !e.repeat) {
        setCtrlHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        resetCalc();
      }
    };
    const onBlur = () => resetCalc();
    const onVisChange = () => {
      if (document.hidden) resetCalc();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [allowCalcMode]);

  // If live game changes while not holding Ctrl, ensure stale calc state is cleared
  useEffect(() => {
    if (!ctrlHeld) {
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcLine([]);
    }
  }, [liveFen, ctrlHeld]);

  const board = displayGame.board();
  const turn = displayGame.turn();
  const inCheck = displayGame.inCheck();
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
  const sqToVisualCoord = useCallback((sq: string) => {
    const row = RANKS.indexOf(sq[1]);
    const col = FILES.indexOf(sq[0]);
    return flipped ? { row: 7 - row, col: 7 - col } : { row, col };
  }, [flipped]);

  const getLegalMovesFrom = useCallback((sq: string, g: Chess = displayGame): string[] => {
    try {
      return g.moves({ square: sq as ChessJsSquare, verbose: true }).map(m => m.to);
    } catch { return []; }
  }, [displayGame]);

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

  useEffect(() => {
    clearSelection();
    setPendingPromotion(null);
  }, [currentFen, clearSelection]);

  const handleGlideDone = useCallback((seq: number) => {
    setGlideItems(curr => (curr.length > 0 && curr[0].seq === seq ? [] : curr));
  }, []);

  // Trigger guaranteed smooth 60fps overlay glide + capture burst whenever position transitions
  useLayoutEffect(() => {
    if (prevFenRef.current === currentFen) return;
    prevFenRef.current = currentFen;
    const prevPieces = prevPiecesRef.current;
    const currPieces = snapshotPieces(displayGame);
    prevPiecesRef.current = currPieces;

    if (!animations) {
      setGlideItems([]);
      setCaptureFx(null);
      return;
    }

    const seq = ++animSeqRef.current;

    // Resolve move transition: prefer explicit effectiveLastMove if it matches the board diff,
    // otherwise infer single-piece displacement (e.g. stepping back in replay).
    let moveFrom: string | null = null;
    let moveTo: string | null = null;
    let movedPiece: PieceInfo | undefined;

    if (effectiveLastMove?.from && effectiveLastMove?.to) {
      const prevAtFrom = prevPieces.get(effectiveLastMove.from);
      const currAtTo = currPieces.get(effectiveLastMove.to);
      if (prevAtFrom && currAtTo && prevAtFrom.color === currAtTo.color) {
        moveFrom = effectiveLastMove.from;
        moveTo = effectiveLastMove.to;
        movedPiece = currAtTo;
      }
    }

    // Fallback diff for reverse steps (undo / history step back) when exactly 1 piece relocated
    if (!moveFrom || !moveTo || !movedPiece) {
      const vanished: { sq: string; p: PieceInfo }[] = [];
      const appeared: { sq: string; p: PieceInfo }[] = [];
      prevPieces.forEach((p, sq) => {
        const now = currPieces.get(sq);
        if (!now || now.color !== p.color || now.type !== p.type) vanished.push({ sq, p });
      });
      currPieces.forEach((p, sq) => {
        const before = prevPieces.get(sq);
        if (!before || before.color !== p.color || before.type !== p.type) appeared.push({ sq, p });
      });
      if (vanished.length <= 2 && appeared.length <= 2) {
        const match = appeared.find(a => vanished.some(v => v.p.color === a.p.color && v.p.type === a.p.type));
        if (match) {
          const src = vanished.find(v => v.p.color === match.p.color && v.p.type === match.p.type)!;
          moveFrom = src.sq;
          moveTo = match.sq;
          movedPiece = match.p;
        }
      }
    }

    if (!moveFrom || !moveTo || !movedPiece) {
      setGlideItems([]);
      setCaptureFx(null);
      return;
    }

    // Detect regular capture or en-passant capture
    let nextCapture: CaptureFx | null = null;
    const prevAtTo = prevPieces.get(moveTo);
    if (prevAtTo && prevAtTo.color !== movedPiece.color) {
      nextCapture = { sq: moveTo, color: prevAtTo.color, type: prevAtTo.type, seq };
    } else if (movedPiece.type === 'p' && moveFrom[0] !== moveTo[0] && !prevAtTo) {
      const epSq = moveTo[0] + moveFrom[1];
      const epVictim = prevPieces.get(epSq);
      if (epVictim && epVictim.color !== movedPiece.color) {
        nextCapture = { sq: epSq, color: epVictim.color, type: epVictim.type, seq };
      }
    }
    setCaptureFx(nextCapture);

    // Skip glide ONLY if the user just dropped this exact piece via drag-and-drop
    const recentDrag = lastDragMoveRef.current;
    const wasDragged = Boolean(
      recentDrag &&
      recentDrag.from === moveFrom &&
      recentDrag.to === moveTo &&
      Date.now() - recentDrag.at < 500,
    );

    if (wasDragged) {
      lastDragMoveRef.current = null;
      setGlideItems([]);
    } else {
      const fromVis = sqToVisualCoord(moveFrom);
      const toVis = sqToVisualCoord(moveTo);
      const items: GlideItem[] = [
        {
          id: `${seq}-${moveTo}`,
          toSq: moveTo,
          fromCol: fromVis.col,
          fromRow: fromVis.row,
          toCol: toVis.col,
          toRow: toVis.row,
          color: movedPiece.color,
          type: movedPiece.type,
          seq,
        },
      ];

      // Animate castling rook simultaneously with the king
      if (movedPiece.type === 'k') {
        const castleMap: Record<string, [string, string]> = {
          'e1-g1': ['h1', 'f1'],
          'e1-c1': ['a1', 'd1'],
          'e8-g8': ['h8', 'f8'],
          'e8-c8': ['a8', 'd8'],
        };
        const rookPair = castleMap[`${moveFrom}-${moveTo}`];
        if (rookPair) {
          const [rFrom, rTo] = rookPair;
          const rPiece = currPieces.get(rTo);
          if (rPiece && rPiece.type === 'r' && rPiece.color === movedPiece.color) {
            const rFromVis = sqToVisualCoord(rFrom);
            const rToVis = sqToVisualCoord(rTo);
            items.push({
              id: `${seq}-${rTo}`,
              toSq: rTo,
              fromCol: rFromVis.col,
              fromRow: rFromVis.row,
              toCol: rToVis.col,
              toRow: rToVis.row,
              color: rPiece.color,
              type: rPiece.type,
              seq,
            });
          }
        }
      }
      setGlideItems(items);
    }

    const fallbackTimer = setTimeout(() => {
      setGlideItems(curr => (curr.length > 0 && curr[0].seq === seq ? [] : curr));
      setCaptureFx(curr => (curr?.seq === seq ? null : curr));
    }, 350);
    return () => clearTimeout(fallbackTimer);
  }, [currentFen, effectiveLastMove?.from, effectiveLastMove?.to, flipped, animations, displayGame, sqToVisualCoord]);

  const executeCalcMove = useCallback((from: string, to: string, promotion = 'q') => {
    try {
      const next = new Chess(calcFen || liveFen);
      const mv = next.move({ from, to, promotion });
      if (!mv) return;
      setCalcFen(next.fen());
      setCalcLastMove({ from: mv.from, to: mv.to });
      setCalcLine(prev => [...prev, mv.san]);
    } catch { /* ignore illegal preview move */ }
  }, [calcFen, liveFen]);

  const attemptMove = useCallback((from: string, to: string, viaDrag = false, forceCalc = false) => {
    const useCalc = forceCalc || isCalcMode;
    const activeGame = useCalc ? displayGame : game;
    const piece = activeGame.get(from as ChessJsSquare);
    if (piece?.type === 'p' && (to[1] === '1' || to[1] === '8')) {
      setPendingPromotion({ from, to, isCalc: useCalc });
      return;
    }
    if (viaDrag) {
      lastDragMoveRef.current = { from, to, at: Date.now() };
    }
    if (useCalc) {
      executeCalcMove(from, to);
    } else {
      onMove(from, to);
    }
  }, [isCalcMode, displayGame, game, executeCalcMove, onMove]);

  const handleSquareClick = useCallback((e: React.MouseEvent, row: number, col: number) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (pendingPromotion) return;

    const wantCalc = allowCalcMode && (e.ctrlKey || ctrlHeld);
    if (wantCalc && !ctrlHeld) setCtrlHeld(true);
    if (!wantCalc && disabled) return;

    const sq = coordToSq(row, col);
    const piece = board[row][col];

    if (selected) {
      if (selected === sq) {
        clearSelection();
      } else if (legalMoves.includes(sq)) {
        attemptMove(selected, sq, false, wantCalc);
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
  }, [allowCalcMode, ctrlHeld, disabled, pendingPromotion, selected, legalMoves, turn, board, attemptMove, clearSelection, getLegalMovesFrom]);

  const handleMouseDown = useCallback((e: React.MouseEvent, row: number, col: number) => {
    if (e.button !== 0 || pendingPromotion) return;
    const wantCalc = allowCalcMode && (e.ctrlKey || ctrlHeld);
    if (wantCalc && !ctrlHeld) setCtrlHeld(true);
    if (!wantCalc && disabled) return;

    const piece = board[row][col];
    if (!piece || piece.color !== turn) return;
    const sq = coordToSq(row, col);
    setDragPiece({ sq, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false, isTouch: false });
  }, [allowCalcMode, ctrlHeld, disabled, pendingPromotion, board, turn]);

  const handleTouchStart = useCallback((e: React.TouchEvent, row: number, col: number) => {
    if (disabled || pendingPromotion || e.touches.length !== 1) return;
    const sq = coordToSq(row, col);
    // If tapping a legal destination square for an already-selected piece, let tap-to-move handle it cleanly
    if (selected && legalMoves.includes(sq)) return;
    const piece = board[row][col];
    if (!piece || piece.color !== turn) return;
    const t = e.touches[0];
    setDragPiece({ sq, startX: t.clientX, startY: t.clientY, x: t.clientX, y: t.clientY, active: false, isTouch: true });
  }, [disabled, pendingPromotion, selected, legalMoves, board, turn]);

  // Global mouse & touch listeners so dragging works seamlessly on desktop AND mobile phones
  useEffect(() => {
    if (!dragPiece) return;

    const handleMovePos = (clientX: number, clientY: number) => {
      const dx = clientX - dragPiece.startX;
      const dy = clientY - dragPiece.startY;
      const threshold = dragPiece.isTouch ? 6 : 4;
      const isActive = dragPiece.active || Math.hypot(dx, dy) > threshold;
      if (isActive && !dragPiece.active) {
        setSelected(dragPiece.sq);
        setLegalMoves(getLegalMovesFrom(dragPiece.sq));
      }
      setDragPiece(prev => prev ? { ...prev, x: clientX, y: clientY, active: prev.active || isActive } : null);
      if (isActive) {
        setMousePos({ x: clientX, y: clientY });
        setDragOver(getSquareFromClient(clientX, clientY));
      }
    };

    const handleFinish = (clientX: number, clientY: number, ctrlKey = false) => {
      if (dragPiece.active) {
        const targetSq = getSquareFromClient(clientX, clientY);
        const moves = getLegalMovesFrom(dragPiece.sq);
        suppressClickRef.current = true;
        const wantCalc = allowCalcMode && (ctrlKey || ctrlHeld);
        if (targetSq && targetSq !== dragPiece.sq && moves.includes(targetSq)) {
          attemptMove(dragPiece.sq, targetSq, true, wantCalc);
        }
        setSelected(null);
        setLegalMoves([]);
      }
      setDragPiece(null);
      setDragOver(null);
      setMousePos(null);
    };

    const onMouseMove = (e: MouseEvent) => handleMovePos(e.clientX, e.clientY);
    const onMouseUp = (e: MouseEvent) => handleFinish(e.clientX, e.clientY, e.ctrlKey);

    const onTouchMove = (e: TouchEvent) => {
      if (!dragPiece.isTouch || e.touches.length === 0) return;
      e.preventDefault(); // Prevent page scroll while dragging piece on phone
      const t = e.touches[0];
      handleMovePos(t.clientX, t.clientY);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!dragPiece.isTouch) return;
      const t = e.changedTouches[0];
      if (t) handleFinish(t.clientX, t.clientY, false);
      else {
        setDragPiece(null);
        setDragOver(null);
        setMousePos(null);
      }
    };

    const onTouchCancel = () => {
      setDragPiece(null);
      setDragOver(null);
      setMousePos(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchcancel', onTouchCancel);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [dragPiece, attemptMove, getSquareFromClient, getLegalMovesFrom, allowCalcMode, ctrlHeld]);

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
  const glidingTargetSet = useMemo(() => new Set(glideItems.map(g => g.toSq)), [glideItems]);

  return (
    <div
      className={`board-wrapper ${isCalcMode ? 'board-wrapper--calc' : ''} ${introActive ? 'board-wrapper--intro' : ''}`}
      onMouseMove={handleBoardMouseMove}
      onContextMenu={e => e.preventDefault()}
    >
      <div className="chess-board" ref={boardRef}>
        {rows.map((row, vRow) => cols.map((col, vCol) => {
          const sq = coordToSq(row, col);
          const piece = board[row][col];
          const light = (row + col) % 2 === 0;
          const isSelected = selected === sq;
          const isLegal = legalMoves.includes(sq);
          const isCapture = isLegal && piece !== null;
          const isLastMove = effectiveLastMove && (sq === effectiveLastMove.from || sq === effectiveLastMove.to);
          const isCheck = kingSquare === sq;
          const isDraggingThis = Boolean(dragPiece?.active && dragPiece.sq === sq);
          const isGlidingHere = glidingTargetSet.has(sq);
          const isFile = flipped ? row === 0 : row === 7;
          const isRank = flipped ? col === 7 : col === 0;

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) className += isCalcMode && calcLastMove ? ' square--calc-move' : ' square--last-move';
          if (dragOver === sq && dragPiece?.active) className += ' square--drag-over';

          const isCaptureHere = captureFx && captureFx.sq === sq;
          const introDelayMs = (vRow + vCol) * 24;

          return (
            <div
              key={sq}
              className={className}
              onClick={(e) => handleSquareClick(e, row, col)}
              onContextMenu={(e) => handleContextMenu(e, row, col)}
              onMouseDown={(e) => handleMouseDown(e, row, col)}
              onTouchStart={(e) => handleTouchStart(e, row, col)}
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
                  key={introActive ? `intro-${introKey}-${sq}` : `static-${sq}`}
                  className={`square__piece-wrap ${introActive ? 'square__piece-wrap--intro' : ''}`}
                  style={
                    isGlidingHere
                      ? { opacity: 0 }
                      : introActive
                        ? { animationDelay: `${introDelayMs}ms` }
                        : undefined
                  }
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

      {/* Cinematic game-start shimmer + floating VS matchup card (non-blocking pointer-events: none) */}
      {introActive && (
        <>
          <div key={`shimmer-${introKey}`} className="board-intro-shimmer" aria-hidden="true" />
          {introBanner && (
            <div key={`banner-${introKey}`} className="board-intro-overlay" aria-hidden="true">
              <div className="board-intro-card">
                <div className="board-intro-card__emblem">
                  <SvgIcon name="crown" size={26} />
                </div>
                <div className="board-intro-card__eyebrow">Партия началась</div>
                <div className="board-intro-card__matchup">
                  <div className="board-intro-card__player">
                    <span className="board-intro-card__dot board-intro-card__dot--w" />
                    <span className="board-intro-card__name">{introBanner.whiteName}</span>
                    {typeof introBanner.whiteElo === 'number' && (
                      <span className="board-intro-card__elo">{introBanner.whiteElo}</span>
                    )}
                  </div>
                  <span className="board-intro-card__vs">VS</span>
                  <div className="board-intro-card__player">
                    <span className="board-intro-card__dot board-intro-card__dot--b" />
                    <span className="board-intro-card__name">{introBanner.blackName}</span>
                    {typeof introBanner.blackElo === 'number' && (
                      <span className="board-intro-card__elo">{introBanner.blackElo}</span>
                    )}
                  </div>
                </div>
                <div className="board-intro-card__meta">
                  <span className="board-intro-card__pill">{introBanner.timeControl}</span>
                  <span className="board-intro-card__side">
                    {introBanner.mySide === 'w'
                      ? 'Вы играете белыми — ваш ход!'
                      : introBanner.mySide === 'b'
                        ? 'Вы играете чёрными'
                        : 'Удачной партии!'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Dedicated GPU-composited top-level piece glide layer (never clips!) */}
      {glideItems.length > 0 && (
        <div className="piece-glide-layer" aria-hidden="true">
          {glideItems.map(item => (
            <GlideActor key={item.id} item={item} onDone={handleGlideDone} />
          ))}
        </div>
      )}

      {/* Team / best-move arrows overlay */}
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

      {/* Circular move-quality badge — ICON ONLY (no text label on board!) */}
      {!isCalcMode && moveBadge && moveBadge.classification && (() => {
        const coord = sqToVisualCoord(moveBadge.sq);
        const bg = getBadgeColor(moveBadge.classification);
        const iconUrl = getBadgeIconUrl(moveBadge.classification);
        const label = getBadgeLabel(moveBadge.classification);
        const alignBottom = coord.row === 0;
        return (
          <div
            key={`${moveBadge.sq}-${moveBadge.classification}-${currentFen}`}
            className={`move-quality-overlay ${alignBottom ? 'move-quality-overlay--below' : ''}`}
            style={{
              left: `${(coord.col + 1) * 12.5}%`,
              top: `${coord.row * 12.5}%`,
            }}
            title={label}
          >
            <span className="move-quality-circle" style={{ background: bg }}>
              {iconUrl && <img src={iconUrl} alt={label} className="move-quality-svg" draggable={false} />}
            </span>
          </div>
        );
      })()}

      {/* Ctrl + LMB Calculation Mode banner */}
      {isCalcMode && (
        <div className="calc-mode-banner">
          <SvgIcon name="calc" size={16} />
          <span>
            {calcLine.length > 0
              ? `Расчёт: ${calcLine.slice(-6).join(' ')} — отпустите Ctrl для возврата`
              : 'Режим расчёта (Ctrl + ЛКМ) — отпустите Ctrl для возврата'}
          </span>
        </div>
      )}

      {/* Dragged piece follows cursor / finger */}
      {dragPiece?.active && (() => {
        const piece = displayGame.get(dragPiece.sq as ChessJsSquare);
        if (!piece || !boardRef.current) return null;
        const rect = boardRef.current.getBoundingClientRect();
        const sqSize = rect.width / 8;
        const yOffset = dragPiece.isTouch ? sqSize * 0.9 : sqSize / 2;
        return (
          <div
            className="dragged-piece"
            style={{
              position: 'absolute',
              left: dragPiece.x - rect.left - sqSize / 2,
              top: dragPiece.y - rect.top - yOffset,
              width: dragPiece.isTouch ? sqSize * 1.15 : sqSize,
              height: dragPiece.isTouch ? sqSize * 1.15 : sqSize,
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
                  if (pendingPromotion.isCalc) {
                    executeCalcMove(pendingPromotion.from, pendingPromotion.to, p.type);
                  } else {
                    onMove(pendingPromotion.from, pendingPromotion.to, p.type);
                  }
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
