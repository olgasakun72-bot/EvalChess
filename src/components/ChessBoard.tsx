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
import { fogVisibleSquares } from '../lib/chaos';
import type {
  AdminOverlayArrow,
  Arrow,
  MoveClassification,
  PieceColor,
  PieceType,
  TacticMove,
  TeamTacticPreview,
} from '../lib/types';

export interface BoardIntroBanner {
  whiteName: string;
  blackName: string;
  whiteElo?: number | string;
  blackElo?: number | string;
  timeControl: string;
  mySide?: 'w' | 'b' | null;
}

export interface BoardGameEndFx {
  key: string;
  outcome: 'win' | 'loss' | 'draw';
  result: string;
  reason?: string | null;
}

interface ChessBoardProps {
  game: Chess;
  onMove: (from: string, to: string, promotion?: string) => void | boolean;
  disabled?: boolean;
  arrows?: Arrow[];
  onArrowDraw?: (from: string, to: string, color?: string, shape?: 'straight' | 'knight') => void;
  onClearArrows?: () => void;
  /** Local player's color, used for arrow ownership and interaction hints. */
  playerColor?: 'w' | 'b';
  /** Color at the bottom of the board; defaults to playerColor. */
  orientation?: PieceColor;
  lastMove?: { from: string; to: string } | null;
  moveBadge?: { sq: string; classification: MoveClassification } | null;
  coordinates?: boolean;
  animations?: boolean;
  /** Enables Ctrl + Left-Click temporary calculation sandbox */
  allowCalcMode?: boolean;
  /** True in 2v2 when there is an active teammate who can see Ctrl tactics */
  hasTeammate?: boolean;
  /** Called with temporary FEN during Ctrl calculation, or null when Ctrl is released */
  onPreviewFenChange?: (fen: string | null) => void;
  /** Called whenever local Ctrl calculation updates so teammates receive live tactics */
  onCalcTacticChange?: (tactic: {
    active: boolean;
    fen: string | null;
    moves: TacticMove[];
    lastMove: { from: string; to: string } | null;
  }) => void;
  /** Live Ctrl tactic currently being shown by a teammate */
  remoteTactic?: TeamTacticPreview | null;
  /** Allows teammate to dismiss the incoming tactic overlay locally */
  onDismissRemoteTactic?: () => void;
  /** Unique key that triggers the staggered piece-cascade & matchup start animation */
  introKey?: string | null;
  /** Matchup info rendered inside the non-blocking start-of-game banner */
  introBanner?: BoardIntroBanner | null;
  /** Triggers dramatic on-board victory / checkmate / draw finale animation */
  gameEndFx?: BoardGameEndFx | null;
  /** Temporary, consensual Chaos Mode visual modifiers. */
  chaosFlip?: boolean;
  chaosFlipExit?: boolean;
  fogOfWar?: boolean;
  fogColor?: PieceColor;
  invertSquares?: boolean;
  shakeSeq?: number;
  /** Fires when the player attempts an illegal target square with a selected/dragged piece */
  onIllegalMove?: () => void;
  /** Strictly local admin-only Stockfish dashed arrows (NEVER passed when !isAdmin) */
  adminOverlayArrows?: AdminOverlayArrow[];
  /** Visual palette for local admin overlay ('2v2' uses purple/turquoise; '1v1' uses emerald/blue) */
  adminOverlayMode?: '1v1' | '2v2';
  /** Translucent dimming when it is the opponents' turn */
  adminOverlayDimmed?: boolean;
  /** True in 2v2 during teammate's turn so clicking a dashed arrow sends a normal team arrow */
  adminOverlayCanRelay?: boolean;
  /** Relay handler: emits a standard manual team arrow (zero engine metadata) */
  onAdminRelayArrow?: (from: string, to: string) => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PROMOTIONS: { type: PieceType; label: string }[] = [
  { type: 'q', label: 'Ферзь' },
  { type: 'r', label: 'Ладья' },
  { type: 'b', label: 'Слон' },
  { type: 'n', label: 'Конь' },
];

const OWN_ARROW_COLOR = '#3B82F6';
const OPP_ARROW_COLOR = '#F97316';
const TACTIC_ARROW_COLOR = '#06B6D4';

function arrowMarker(id: string, color: string) {
  return (
    <marker
      key={id}
      id={id}
      markerUnits="userSpaceOnUse"
      markerWidth="0.46"
      markerHeight="0.46"
      refX="0.16"
      refY="0.23"
      orient="auto"
    >
      <polygon points="0,0 0.44,0.23 0,0.46" fill={color} />
    </marker>
  );
}

function isKnightJump(fromCol: number, fromRow: number, toCol: number, toRow: number): boolean {
  const dc = Math.abs(toCol - fromCol);
  const dr = Math.abs(toRow - fromRow);
  return (dc === 1 && dr === 2) || (dc === 2 && dr === 1);
}

/**
 * Builds an SVG path string in 0..8 board space:
 * - L-shaped rounded-elbow trajectory for knights (2 squares along main axis, 90° bend, 1 square)
 * - Crisp straight trajectory for sliding/single-step pieces
 */
function buildArrowPath(
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number,
  forceKnight?: boolean,
): { d: string; labelX: number; labelY: number } | null {
  const x1 = fromCol + 0.5;
  const y1 = fromRow + 0.5;
  const x2 = toCol + 0.5;
  const y2 = toRow + 0.5;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return null;

  const useKnight = Boolean(
    (forceKnight || isKnightJump(fromCol, fromRow, toCol, toRow)) &&
    Math.abs(dx) >= 0.5 &&
    Math.abs(dy) >= 0.5,
  );

  if (useKnight) {
    const startTrim = 0.22;
    const endTrim = 0.28;
    const cornerR = 0.22;

    if (Math.abs(dy) >= Math.abs(dx)) {
      const sySign = Math.sign(dy);
      const sxSign = Math.sign(dx);
      const sx = x1;
      const sy = y1 + sySign * startTrim;
      const c1y = y2 - sySign * cornerR;
      const c2x = x1 + sxSign * cornerR;
      const ex = x2 - sxSign * endTrim;
      const ey = y2;
      return {
        d: `M ${sx} ${sy} L ${x1} ${c1y} Q ${x1} ${y2} ${c2x} ${y2} L ${ex} ${ey}`,
        labelX: x1,
        labelY: y2,
      };
    } else {
      const sxSign = Math.sign(dx);
      const sySign = Math.sign(dy);
      const sx = x1 + sxSign * startTrim;
      const sy = y1;
      const c1x = x2 - sxSign * cornerR;
      const c2y = y1 + sySign * cornerR;
      const ex = x2;
      const ey = y2 - sySign * endTrim;
      return {
        d: `M ${sx} ${sy} L ${c1x} ${y1} Q ${x2} ${y1} ${x2} ${c2y} L ${ex} ${ey}`,
        labelX: x2,
        labelY: y1,
      };
    }
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const startTrim = Math.min(0.22, dist * 0.25);
  const endTrim = Math.min(0.28, dist * 0.35);
  const sx = x1 + ux * startTrim;
  const sy = y1 + uy * startTrim;
  const ex = x2 - ux * endTrim;
  const ey = y2 - uy * endTrim;
  return {
    d: `M ${sx} ${sy} L ${ex} ${ey}`,
    labelX: (sx + ex) / 2,
    labelY: (sy + ey) / 2,
  };
}

/**
 * Computes all valid target squares for ANY piece on the board (ours OR opponent's/bot's),
 * even when it is not that side's turn — used by the Hold-RMB smart arrow planner!
 */
function getPieceArrowTargets(game: Chess, sq: string): string[] {
  const piece = game.get(sq as ChessJsSquare);
  if (!piece) return [];

  // Exact legal moves when it's this piece's turn
  if (piece.color === game.turn()) {
    try {
      return Array.from(new Set(game.moves({ square: sq as ChessJsSquare, verbose: true }).map(m => m.to)));
    } catch { /* fallback below */ }
  }

  // Exact piece-geometry reachable squares for the off-turn side
  const board = game.board();
  const r0 = RANKS.indexOf(sq[1]);
  const c0 = FILES.indexOf(sq[0]);
  if (r0 < 0 || c0 < 0) return [];

  const targets: string[] = [];
  const inBounds = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const pushSq = (r: number, c: number) => targets.push(FILES[c] + RANKS[r]);

  const addRays = (dirs: [number, number][]) => {
    for (const [dr, dc] of dirs) {
      let r = r0 + dr;
      let c = c0 + dc;
      while (inBounds(r, c)) {
        const occ = board[r][c];
        if (!occ) {
          pushSq(r, c);
        } else {
          if (occ.color !== piece.color) pushSq(r, c);
          break;
        }
        r += dr;
        c += dc;
      }
    }
  };

  switch (piece.type) {
    case 'n': {
      const jumps: [number, number][] = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of jumps) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (inBounds(r, c)) {
          const occ = board[r][c];
          if (!occ || occ.color !== piece.color) pushSq(r, c);
        }
      }
      break;
    }
    case 'b':
      addRays([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
      break;
    case 'r':
      addRays([[-1, 0], [1, 0], [0, -1], [0, 1]]);
      break;
    case 'q':
      addRays([[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]);
      break;
    case 'k': {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const r = r0 + dr;
          const c = c0 + dc;
          if (inBounds(r, c)) {
            const occ = board[r][c];
            if (!occ || occ.color !== piece.color) pushSq(r, c);
          }
        }
      }
      break;
    }
    case 'p': {
      const dir = piece.color === 'w' ? -1 : 1;
      const startRow = piece.color === 'w' ? 6 : 1;
      const r1 = r0 + dir;
      if (inBounds(r1, c0) && !board[r1][c0]) {
        pushSq(r1, c0);
        const r2 = r0 + dir * 2;
        if (r0 === startRow && inBounds(r2, c0) && !board[r2][c0]) {
          pushSq(r2, c0);
        }
      }
      for (const dc of [-1, 1]) {
        const c1 = c0 + dc;
        if (inBounds(r1, c1)) {
          const occ = board[r1][c1];
          if (occ && occ.color !== piece.color) pushSq(r1, c1);
        }
      }
      break;
    }
  }

  return targets;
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

interface RmbPlanState {
  originSq: string;
  pieceType: PieceType | null;
  pieceColor: PieceColor | null;
  isOwn: boolean;
  color: string;
  shape: 'straight' | 'knight';
  targets: string[];
  hoverSq: string | null;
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

function endRibbonHeadline(fx: BoardGameEndFx): { title: string; subtitle: string } {
  const reasonMap: Record<string, string> = {
    checkmate: 'МАТ',
    resign: 'СДАЧА',
    timeout: 'ВРЕМЯ ВЫШЛО',
    stalemate: 'ПАТ',
    agreement: 'ПО СОГЛАШЕНИЮ',
    draw: 'НИЧЬЯ',
  };
  const subtitle = (fx.reason && reasonMap[fx.reason]) || 'ПАРТИЯ ЗАВЕРШЕНА';
  if (fx.outcome === 'win') return { title: 'ПОБЕДА!', subtitle };
  if (fx.outcome === 'loss') return { title: 'ПОРАЖЕНИЕ', subtitle };
  return { title: 'НИЧЬЯ', subtitle };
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
  onClearArrows,
  playerColor = 'w',
  orientation,
  lastMove,
  moveBadge,
  coordinates = true,
  animations = true,
  allowCalcMode = false,
  hasTeammate = false,
  onPreviewFenChange,
  onCalcTacticChange,
  remoteTactic = null,
  onDismissRemoteTactic,
  introKey = null,
  introBanner = null,
  gameEndFx = null,
  chaosFlip = false,
  chaosFlipExit = false,
  fogOfWar = false,
  fogColor,
  invertSquares = false,
  shakeSeq = 0,
  onIllegalMove,
  adminOverlayArrows = [],
  adminOverlayMode = '1v1',
  adminOverlayDimmed = false,
  adminOverlayCanRelay = false,
  onAdminRelayArrow,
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
  const [chaosShakePulse, setChaosShakePulse] = useState(false);

  useEffect(() => {
    if (!shakeSeq) {
      setChaosShakePulse(false);
      return;
    }
    setChaosShakePulse(true);
    const timer = setTimeout(() => setChaosShakePulse(false), 1_200);
    return () => clearTimeout(timer);
  }, [shakeSeq]);

  // ---- Hold-RMB Smart Piece Trajectory Arrow Planner ----
  const [rmbPlan, setRmbPlan] = useState<RmbPlanState | null>(null);

  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string; isCalc?: boolean } | null>(null);

  // ---- Cinematic start-of-game animation ----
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
    const timer = setTimeout(() => setIntroActive(false), 1950);
    return () => clearTimeout(timer);
  }, [introKey, animations]);

  useEffect(() => {
    if (lastMove && introActive) {
      setIntroActive(false);
    }
  }, [lastMove, introActive]);

  // ---- Dramatic end-of-game on-board ribbon + king spotlight ----
  const [endRibbonActive, setEndRibbonActive] = useState(false);
  const lastEndKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!gameEndFx || !animations) {
      setEndRibbonActive(false);
      return;
    }
    if (lastEndKeyRef.current === gameEndFx.key) return;
    lastEndKeyRef.current = gameEndFx.key;
    setEndRibbonActive(true);
    const timer = setTimeout(() => setEndRibbonActive(false), 1400);
    return () => clearTimeout(timer);
  }, [gameEndFx, animations]);

  // ---- Ctrl + LMB interactive calculation sandbox (+ teammate broadcast!) ----
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [calcFen, setCalcFen] = useState<string | null>(null);
  const [calcLastMove, setCalcLastMove] = useState<{ from: string; to: string } | null>(null);
  const [calcMoves, setCalcMoves] = useState<TacticMove[]>([]);

  // ---- Smooth Web Animations glide + capture fx ----
  const [glideItems, setGlideItems] = useState<GlideItem[]>([]);
  const [captureFx, setCaptureFx] = useState<CaptureFx | null>(null);

  const boardRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const lastDragMoveRef = useRef<{ from: string; to: string; at: number } | null>(null);
  const animSeqRef = useRef(0);
  const wasBroadcastingTacticRef = useRef(false);

  const boardSide = orientation ?? playerColor;
  const flipped = boardSide === 'b';
  const liveFen = game.fen();
  const isCalcMode = allowCalcMode && ctrlHeld;
  const isRemoteTacticMode = Boolean(!isCalcMode && remoteTactic && remoteTactic.fen && remoteTactic.moves.length > 0);

  // Displayed position priority: local Ctrl sandbox -> teammate's live Ctrl tactic -> real game
  const displayGame = useMemo(() => {
    if (isCalcMode && calcFen) {
      try { return new Chess(calcFen); } catch { /* fallback */ }
    }
    if (isRemoteTacticMode && remoteTactic?.fen) {
      try { return new Chess(remoteTactic.fen); } catch { /* fallback */ }
    }
    return game;
  }, [isCalcMode, calcFen, isRemoteTacticMode, remoteTactic?.fen, game]);

  const currentFen = displayGame.fen();
  const fogVisible = useMemo(
    () => fogOfWar ? fogVisibleSquares(displayGame, fogColor || displayGame.turn()) : null,
    [fogOfWar, fogColor, displayGame, currentFen],
  );
  const effectiveLastMove = isCalcMode && calcLastMove
    ? calcLastMove
    : isRemoteTacticMode && remoteTactic?.lastMove
      ? remoteTactic.lastMove
      : lastMove;

  const prevFenRef = useRef<string>(currentFen);
  const prevPiecesRef = useRef<Map<string, PieceInfo>>(snapshotPieces(displayGame));

  // Notify parent when local Ctrl preview FEN changes so Eval Bar reflects calculated line
  useEffect(() => {
    if (!onPreviewFenChange) return;
    onPreviewFenChange(isCalcMode && calcFen ? calcFen : null);
  }, [isCalcMode, calcFen, onPreviewFenChange]);

  // Broadcast live Ctrl tactics to teammates in 2v2!
  useEffect(() => {
    if (!onCalcTacticChange) return;
    if (isCalcMode && calcFen && calcMoves.length > 0) {
      wasBroadcastingTacticRef.current = true;
      onCalcTacticChange({
        active: true,
        fen: calcFen,
        moves: calcMoves,
        lastMove: calcLastMove,
      });
    } else if (wasBroadcastingTacticRef.current) {
      wasBroadcastingTacticRef.current = false;
      onCalcTacticChange({
        active: false,
        fen: null,
        moves: [],
        lastMove: null,
      });
    }
  }, [isCalcMode, calcFen, calcMoves, calcLastMove, onCalcTacticChange]);

  // Global Ctrl press / release listeners: releasing Ctrl ALWAYS snaps back to real game
  useEffect(() => {
    if (!allowCalcMode) {
      setCtrlHeld(false);
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcMoves([]);
      return;
    }

    const resetCalc = () => {
      setCtrlHeld(false);
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcMoves([]);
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

  useEffect(() => {
    if (!ctrlHeld) {
      setCalcFen(null);
      setCalcLastMove(null);
      setCalcMoves([]);
    }
  }, [liveFen, ctrlHeld]);

  const board = displayGame.board();
  const turn = displayGame.turn();
  const inCheck = displayGame.inCheck();
  const interactionGame = displayGame;
  const interactionTurn: PieceColor = turn;

  let kingSquare: string | null = null;
  let whiteKingSq: string | null = null;
  let blackKingSq: string | null = null;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k') {
        const sq = FILES[c] + RANKS[r];
        if (p.color === 'w') whiteKingSq = sq;
        else blackKingSq = sq;
        if (inCheck && p.color === turn) kingSquare = sq;
      }
    }
  }

  const winnerKingSq = useMemo(() => {
    if (!gameEndFx || isCalcMode || isRemoteTacticMode) return null;
    if (gameEndFx.result === 'white_wins') return whiteKingSq;
    if (gameEndFx.result === 'black_wins') return blackKingSq;
    return null;
  }, [gameEndFx, isCalcMode, isRemoteTacticMode, whiteKingSq, blackKingSq]);

  const defeatedKingSq = useMemo(() => {
    if (!gameEndFx || isCalcMode || isRemoteTacticMode) return null;
    if (gameEndFx.result === 'white_wins') return blackKingSq;
    if (gameEndFx.result === 'black_wins') return whiteKingSq;
    return null;
  }, [gameEndFx, isCalcMode, isRemoteTacticMode, whiteKingSq, blackKingSq]);

  const isDrawEnd = Boolean(gameEndFx && gameEndFx.result === 'draw' && !isCalcMode && !isRemoteTacticMode);

  const coordToSq = (row: number, col: number) => FILES[col] + RANKS[row];
  const sqToVisualCoord = useCallback((sq: string) => {
    const row = RANKS.indexOf(sq[1]);
    const col = FILES.indexOf(sq[0]);
    return flipped ? { row: 7 - row, col: 7 - col } : { row, col };
  }, [flipped]);

  const getLegalMovesFrom = useCallback((sq: string, g: Chess = interactionGame): string[] => {
    try {
      return g.moves({ square: sq as ChessJsSquare, verbose: true }).map(m => m.to);
    } catch { return []; }
  }, [interactionGame]);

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
      setCalcMoves(prev => [...prev, { from: mv.from, to: mv.to, san: mv.san, color: mv.color }]);
    } catch { /* ignore illegal preview move */ }
  }, [calcFen, liveFen]);

  const attemptMove = useCallback((from: string, to: string, viaDrag = false, forceCalc = false) => {
    const useCalc = forceCalc || isCalcMode;
    if (!useCalc && disabled) return;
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
  }, [isCalcMode, disabled, displayGame, game, executeCalcMove, onMove]);

  // Strictly prevent any leftover selection or pre-move whenever it is NOT our turn
  useEffect(() => {
    if (disabled && !isCalcMode) {
      setSelected(null);
      setLegalMoves([]);
      setDragPiece(null);
      setDragOver(null);
      setPendingPromotion(null);
    }
  }, [disabled, isCalcMode]);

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
    if (fogVisible && !fogVisible.has(sq)) {
      clearSelection();
      return;
    }
    const piece = board[row][col];

    if (selected) {
      if (selected === sq) {
        clearSelection();
      } else if (legalMoves.includes(sq)) {
        attemptMove(selected, sq, false, wantCalc);
        clearSelection();
      } else if (piece && piece.color === interactionTurn) {
        setSelected(sq);
        setLegalMoves(getLegalMovesFrom(sq));
      } else {
        onIllegalMove?.();
        clearSelection();
      }
    } else if (piece && piece.color === interactionTurn) {
      setSelected(sq);
      setLegalMoves(getLegalMovesFrom(sq));
    }
  }, [allowCalcMode, ctrlHeld, disabled, pendingPromotion, selected, legalMoves, interactionTurn, board, attemptMove, clearSelection, getLegalMovesFrom, fogVisible, onIllegalMove]);

  const handleMouseDown = useCallback((e: React.MouseEvent, row: number, col: number) => {
    if (pendingPromotion) return;

    // ---- RIGHT MOUSE BUTTON: Hold on ANY piece to reveal its move targets & drag its exact trajectory arrow! ----
    if (e.button === 2) {
      e.preventDefault();
      if (!onArrowDraw) return;
      const sq = coordToSq(row, col);
      if (fogVisible && !fogVisible.has(sq)) return;
      const piece = board[row][col];
      if (piece) {
        const isOwn = piece.color === playerColor;
        const targets = getPieceArrowTargets(displayGame, sq);
        setRmbPlan({
          originSq: sq,
          pieceType: piece.type,
          pieceColor: piece.color,
          isOwn,
          color: isOwn ? OWN_ARROW_COLOR : OPP_ARROW_COLOR,
          shape: piece.type === 'n' ? 'knight' : 'straight',
          targets,
          hoverSq: sq,
        });
      } else {
        setRmbPlan({
          originSq: sq,
          pieceType: null,
          pieceColor: null,
          isOwn: true,
          color: OWN_ARROW_COLOR,
          shape: 'straight',
          targets: [],
          hoverSq: sq,
        });
      }
      return;
    }

    if (e.button !== 0) return;
    const wantCalc = allowCalcMode && (e.ctrlKey || ctrlHeld);
    if (wantCalc && !ctrlHeld) setCtrlHeld(true);
    if (!wantCalc && disabled) return;

    const piece = board[row][col];
    if (!piece || piece.color !== interactionTurn) return;
    const sq = coordToSq(row, col);
    if (fogVisible && !fogVisible.has(sq)) return;
    setDragPiece({ sq, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, active: false, isTouch: false });
  }, [allowCalcMode, ctrlHeld, disabled, pendingPromotion, board, interactionTurn, onArrowDraw, playerColor, displayGame, fogVisible]);

  // Keep latest state in refs so window mouse/touch listeners attach ONCE per gesture (zero lost mouseup drops!)
  const rmbPlanRef = useRef(rmbPlan);
  rmbPlanRef.current = rmbPlan;
  const isRmbPlanning = rmbPlan !== null;

  useEffect(() => {
    if (!isRmbPlanning) return;

    const onMouseMove = (e: MouseEvent) => {
      const hoverSq = getSquareFromClient(e.clientX, e.clientY);
      setRmbPlan(prev => (prev && prev.hoverSq !== hoverSq ? { ...prev, hoverSq } : prev));
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button !== 2) return;
      const plan = rmbPlanRef.current;
      if (!plan) return;
      const targetSq = getSquareFromClient(e.clientX, e.clientY);

      if (targetSq && targetSq !== plan.originSq) {
        if (plan.pieceType) {
          if (plan.targets.includes(targetSq)) {
            onArrowDraw?.(plan.originSq, targetSq, plan.color, plan.shape);
          }
        } else {
          const fromVis = sqToVisualCoord(plan.originSq);
          const toVis = sqToVisualCoord(targetSq);
          const shape = isKnightJump(fromVis.col, fromVis.row, toVis.col, toVis.row) ? 'knight' : 'straight';
          onArrowDraw?.(plan.originSq, targetSq, plan.color, shape);
        }
      } else if (!plan.pieceType && targetSq === plan.originSq && arrows.length > 0) {
        onClearArrows?.();
      }

      setRmbPlan(null);
    };

    const onCancel = () => setRmbPlan(null);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onCancel);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onCancel);
    };
  }, [isRmbPlanning, getSquareFromClient, onArrowDraw, onClearArrows, arrows.length, sqToVisualCoord]);

  const handleTouchStart = useCallback((e: React.TouchEvent, row: number, col: number) => {
    if (disabled || pendingPromotion || e.touches.length !== 1) return;
    const sq = coordToSq(row, col);
    if (fogVisible && !fogVisible.has(sq)) return;
    if (selected && legalMoves.includes(sq)) return;
    const piece = board[row][col];
    if (!piece || piece.color !== interactionTurn) return;
    const t = e.touches[0];
    setDragPiece({ sq, startX: t.clientX, startY: t.clientY, x: t.clientX, y: t.clientY, active: false, isTouch: true });
  }, [disabled, pendingPromotion, selected, legalMoves, board, interactionTurn, fogVisible]);

  // Ref-backed LMB / Touch drag listeners: attached ONCE on mousedown/touchstart (100% immediate move registration!)
  const dragPieceRef = useRef(dragPiece);
  dragPieceRef.current = dragPiece;
  const isDraggingPiece = dragPiece !== null;

  useEffect(() => {
    if (!isDraggingPiece) return;

    const handleMovePos = (clientX: number, clientY: number) => {
      const curr = dragPieceRef.current;
      if (!curr) return;
      const dx = clientX - curr.startX;
      const dy = clientY - curr.startY;
      const threshold = curr.isTouch ? 8 : 9;
      const isActive = curr.active || Math.hypot(dx, dy) > threshold;
      if (isActive && !curr.active) {
        setSelected(curr.sq);
        setLegalMoves(getLegalMovesFrom(curr.sq));
      }
      const next = { ...curr, x: clientX, y: clientY, active: isActive };
      dragPieceRef.current = next;
      setDragPiece(next);
      if (isActive) {
        setDragOver(getSquareFromClient(clientX, clientY));
      }
    };

    const handleFinish = (clientX: number, clientY: number, ctrlKey = false) => {
      const curr = dragPieceRef.current;
      if (curr?.active) {
        const targetSq = getSquareFromClient(clientX, clientY);
        const moves = getLegalMovesFrom(curr.sq);
        suppressClickRef.current = true;
        const wantCalc = allowCalcMode && (ctrlKey || ctrlHeld);
        if (targetSq && targetSq !== curr.sq && moves.includes(targetSq)) {
          attemptMove(curr.sq, targetSq, true, wantCalc);
          setSelected(null);
          setLegalMoves([]);
        } else if (targetSq === curr.sq) {
          // Released on the same square -> keep piece selected so click-to-move never gets dropped!
          setSelected(curr.sq);
          setLegalMoves(moves);
        } else {
          if (targetSq) onIllegalMove?.();
          setSelected(null);
          setLegalMoves([]);
        }
      }
      dragPieceRef.current = null;
      setDragPiece(null);
      setDragOver(null);
    };

    const onMouseMove = (e: MouseEvent) => handleMovePos(e.clientX, e.clientY);
    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) handleFinish(e.clientX, e.clientY, e.ctrlKey);
    };

    const onTouchMove = (e: TouchEvent) => {
      const curr = dragPieceRef.current;
      if (!curr?.isTouch || e.touches.length === 0) return;
      e.preventDefault();
      const t = e.touches[0];
      handleMovePos(t.clientX, t.clientY);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const curr = dragPieceRef.current;
      if (!curr?.isTouch) return;
      const t = e.changedTouches[0];
      if (t) handleFinish(t.clientX, t.clientY, false);
      else {
        dragPieceRef.current = null;
        setDragPiece(null);
        setDragOver(null);
      }
    };

    const onTouchCancel = () => {
      dragPieceRef.current = null;
      setDragPiece(null);
      setDragOver(null);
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
  }, [isDraggingPiece, attemptMove, getSquareFromClient, getLegalMovesFrom, allowCalcMode, ctrlHeld, onIllegalMove]);

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const glidingTargetSet = useMemo(() => new Set(glideItems.map(g => g.toSq)), [glideItems]);
  const rmbTargetSet = useMemo(() => new Set(rmbPlan?.targets || []), [rmbPlan]);

  // Active Ctrl tactical move sequence to draw as numbered cyan arrows (local OR teammate!)
  const activeTacticMoves = isCalcMode
    ? calcMoves
    : isRemoteTacticMode && remoteTactic
      ? remoteTactic.moves
      : [];

  // Preview arrow while holding RMB and hovering over a valid destination
  const rmbPreviewTarget = useMemo(() => {
    if (!rmbPlan?.hoverSq || rmbPlan.hoverSq === rmbPlan.originSq) return null;
    if (rmbPlan.pieceType && !rmbPlan.targets.includes(rmbPlan.hoverSq)) return null;
    return rmbPlan.hoverSq;
  }, [rmbPlan]);

  const endRibbonText = gameEndFx ? endRibbonHeadline(gameEndFx) : null;

  return (
    <div
      className={[
        'board-wrapper',
        isCalcMode ? 'board-wrapper--calc' : '',
        isRemoteTacticMode ? 'board-wrapper--teammate-tactic' : '',
        introActive ? 'board-wrapper--intro' : '',
        chaosFlip ? 'board-wrapper--chaos-flip' : '',
        chaosFlipExit ? 'board-wrapper--chaos-flip-exit' : '',
        fogOfWar ? 'board-wrapper--fog-of-war' : '',
        invertSquares ? 'board-wrapper--chaos-invert' : '',
        chaosShakePulse ? 'board-wrapper--chaos-shake' : '',
        gameEndFx && animations ? `board-wrapper--end-${gameEndFx.outcome}` : '',
      ].filter(Boolean).join(' ')}
      onContextMenu={e => e.preventDefault()}
    >
      {fogOfWar && <div className="chaos-board-badge">Туман войны · свои фигуры и возможные клетки</div>}
      <div className="chess-board" ref={boardRef}>
        {rows.map((row, vRow) => cols.map((col, vCol) => {
          const sq = coordToSq(row, col);
          const piece = board[row][col];
          const fogHidden = Boolean(fogVisible && !fogVisible.has(sq));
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

          // Hold-RMB smart target highlight classes
          const isRmbOrigin = rmbPlan?.originSq === sq;
          const isRmbTarget = rmbTargetSet.has(sq);
          const isRmbHover = rmbPreviewTarget === sq;
          const isRmbTargetCapture = isRmbTarget && piece !== null;

          // Game-end king spotlight classes
          const isWinKing = winnerKingSq === sq;
          const isLoseKing = defeatedKingSq === sq;
          const isDrawKing = isDrawEnd && (sq === whiteKingSq || sq === blackKingSq);

          let className = `square ${light ? 'square--light' : 'square--dark'}`;
          if (fogHidden) className += ' square--fog-hidden';
          if (isSelected) className += ' square--selected';
          if (isLegal && !isCapture) className += ' square--legal';
          if (isLegal && isCapture) className += ' square--legal-capture';
          if (isCheck) className += ' square--check';
          if (isLastMove) {
            className += (isCalcMode && calcLastMove) || isRemoteTacticMode
              ? ' square--calc-move'
              : ' square--last-move';
          }
          if (dragOver === sq && dragPiece?.active) className += ' square--drag-over';

          if (isRmbOrigin && rmbPlan) {
            className += rmbPlan.isOwn ? ' square--rmb-origin-own' : ' square--rmb-origin-opp';
          }
          if (isRmbTarget && rmbPlan) {
            className += rmbPlan.isOwn
              ? (isRmbTargetCapture ? ' square--rmb-capture-own' : ' square--rmb-target-own')
              : (isRmbTargetCapture ? ' square--rmb-capture-opp' : ' square--rmb-target-opp');
          }
          if (isRmbHover && rmbPlan) {
            className += rmbPlan.isOwn ? ' square--rmb-hover-own' : ' square--rmb-hover-opp';
          }

          if (isWinKing) className += ' square--king-winner';
          if (isLoseKing) className += ' square--king-defeated';
          if (isDrawKing) className += ' square--king-draw';

          const isCaptureHere = captureFx && captureFx.sq === sq;
          // Staggered royal wave from center files outward for dramatic entrance
          const centerDist = Math.abs(vCol - 3.5);
          const rankOrder = piece?.color === boardSide ? (7 - vRow) : vRow;
          const introDelayMs = Math.round(rankOrder * 55 + centerDist * 36);
          const introDirClass = piece?.color === boardSide
            ? 'square__piece-wrap--intro-bottom'
            : 'square__piece-wrap--intro-top';

          return (
            <div
              key={sq}
              data-square={sq}
              className={className}
              onClick={(e) => handleSquareClick(e, row, col)}
              onContextMenu={(e) => e.preventDefault()}
              onMouseDown={(e) => handleMouseDown(e, row, col)}
              onTouchStart={(e) => handleTouchStart(e, row, col)}
            >
              {isCaptureHere && !fogHidden && (
                <>
                  <span key={`burst-${captureFx.seq}`} className="capture-burst" />
                  <span key={`ghost-${captureFx.seq}`} className="captured-ghost">
                    <PieceSvg color={captureFx.color} type={captureFx.type} className="square__piece" />
                  </span>
                </>
              )}
              {piece && !fogHidden && !isDraggingThis && (
                <span
                  key={introActive ? `intro-${introKey}-${sq}` : `static-${sq}`}
                  className={[
                    'square__piece-wrap',
                    introActive ? `square__piece-wrap--intro ${introDirClass}` : '',
                    isLoseKing && animations ? 'square__piece-wrap--defeated-king' : '',
                    isWinKing && animations ? 'square__piece-wrap--winner-king' : '',
                  ].filter(Boolean).join(' ')}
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
              {fogHidden && <span className="square__fog-marker" aria-hidden="true">?</span>}
              {isWinKing && (
                <span className="king-crown-badge" aria-hidden="true">
                  <SvgIcon name="crown" size={14} />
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

      {/* Elevated Cinematic Game-Start Animation (Dual Shimmer + Halo + Clash Matchup Banner) */}
      {introActive && (
        <>
          <div key={`shimmer-${introKey}`} className="board-intro-shimmer" aria-hidden="true" />
          <div key={`rings-${introKey}`} className="board-intro-burst" aria-hidden="true" />
          {introBanner && (
            <div key={`banner-${introKey}`} className="board-intro-overlay" aria-hidden="true">
              <div className="board-intro-card">
                <div className="board-intro-card__emblem-wrap">
                  <span className="board-intro-card__halo" />
                  <div className="board-intro-card__emblem">
                    <SvgIcon name="crown" size={26} />
                  </div>
                </div>
                <div className="board-intro-card__eyebrow">Партия началась</div>
                <div className="board-intro-card__matchup">
                  <div className="board-intro-card__player board-intro-card__player--left">
                    <span className="board-intro-card__dot board-intro-card__dot--w" />
                    <span className="board-intro-card__name">{introBanner.whiteName}</span>
                    {typeof introBanner.whiteElo === 'number' && (
                      <span className="board-intro-card__elo">{introBanner.whiteElo}</span>
                    )}
                  </div>
                  <span className="board-intro-card__vs">VS</span>
                  <div className="board-intro-card__player board-intro-card__player--right">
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
                <div className="board-intro-card__bar" />
              </div>
            </div>
          )}
        </>
      )}

      {/* Dramatic On-Board End-of-Game Ribbon + Victory Sparkles (non-blocking!) */}
      {endRibbonActive && gameEndFx && endRibbonText && (
        <div key={`end-fx-${gameEndFx.key}`} className={`board-end-overlay board-end-overlay--${gameEndFx.outcome}`} aria-hidden="true">
          {gameEndFx.outcome === 'win' && (
            <div className="board-end-sparkles">
              {Array.from({ length: 12 }).map((_, idx) => (
                <span key={idx} className={`board-end-sparkle board-end-sparkle--${idx + 1}`} />
              ))}
            </div>
          )}
          <div className={`board-end-ribbon board-end-ribbon--${gameEndFx.outcome}`}>
            <span className="board-end-ribbon__icon">
              <SvgIcon
                name={gameEndFx.outcome === 'win' ? 'trophy' : gameEndFx.outcome === 'loss' ? 'defeat' : 'draw-medal'}
                size={26}
              />
            </span>
            <div className="board-end-ribbon__text">
              <div className="board-end-ribbon__title">{endRibbonText.title}</div>
              <div className="board-end-ribbon__sub">{endRibbonText.subtitle}</div>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated GPU-composited top-level piece glide layer */}
      {glideItems.length > 0 && (
        <div className="piece-glide-layer" aria-hidden="true">
          {glideItems.map(item => (
            <GlideActor key={item.id} item={item} onDone={handleGlideDone} />
          ))}
        </div>
      )}

      {/* Team / Piece-Trajectory / Tactical / Local Admin Coach Arrows SVG overlay */}
      <svg className="arrows-overlay" viewBox="0 0 8 8" preserveAspectRatio="none">
        <defs>
          {arrows.map((arrow, i) => arrowMarker(`arrow-head-${i}`, arrow.color))}
          {rmbPlan && arrowMarker('arrow-head-rmb-preview', rmbPlan.color)}
          {activeTacticMoves.map((mv, i) =>
            arrowMarker(
              `arrow-head-tactic-${i}`,
              mv.color === playerColor ? OWN_ARROW_COLOR : OPP_ARROW_COLOR,
            ),
          )}
          {adminOverlayArrows.map((arrow) => {
            const color = adminOverlayMode === '2v2'
              ? (arrow.rank === 1 ? '#A855F7' : '#06B6D4')
              : (arrow.rank === 1 ? '#10B981' : '#3B82F6');
            return arrowMarker(`arrow-head-admin-${arrow.rank}`, color);
          })}
        </defs>

        {/* Strictly local admin-only Stockfish dashed arrows (never sent over WS) */}
        {!isCalcMode && !isRemoteTacticMode && adminOverlayArrows.map((arrow) => {
          const fromCoord = sqToVisualCoord(arrow.from);
          const toCoord = sqToVisualCoord(arrow.to);
          const geom = buildArrowPath(fromCoord.col, fromCoord.row, toCoord.col, toCoord.row, false);
          if (!geom) return null;
          const color = adminOverlayMode === '2v2'
            ? (arrow.rank === 1 ? '#A855F7' : '#06B6D4')
            : (arrow.rank === 1 ? '#10B981' : '#3B82F6');
          const strokeWidth = arrow.rank === 1 ? '0.17' : '0.115';
          const baseOpacity = arrow.rank === 1 ? 0.88 : 0.68;
          const opacity = adminOverlayDimmed ? Math.min(0.28, baseOpacity * 0.35) : baseOpacity;
          const clickable = Boolean(adminOverlayCanRelay && onAdminRelayArrow && !adminOverlayDimmed);
          return (
            <g key={`admin-coach-${arrow.rank}-${arrow.from}-${arrow.to}`} opacity={opacity}>
              <path
                d={geom.d}
                fill="none"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="0.28 0.16"
                markerEnd={`url(#arrow-head-admin-${arrow.rank})`}
              />
              {clickable && (
                <path
                  d={geom.d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth="0.46"
                  strokeLinecap="round"
                  style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdminRelayArrow?.(arrow.from, arrow.to);
                  }}
                >
                  <title>{`Передать подсказку напарнику: ${arrow.san || `${arrow.from}→${arrow.to}`} (или нажмите T)`}</title>
                </path>
              )}
            </g>
          );
        })}

        {/* Persistent team / tactical RMB arrows */}
        {!isCalcMode && !isRemoteTacticMode && arrows.map((arrow, i) => {
          const fromCoord = sqToVisualCoord(arrow.from);
          const toCoord = sqToVisualCoord(arrow.to);
          const geom = buildArrowPath(
            fromCoord.col,
            fromCoord.row,
            toCoord.col,
            toCoord.row,
            arrow.shape === 'knight',
          );
          if (!geom) return null;
          return (
            <path
              key={`${arrow.from}-${arrow.to}-${i}`}
              d={geom.d}
              fill="none"
              stroke={arrow.color}
              strokeWidth="0.17"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.86"
              markerEnd={`url(#arrow-head-${i})`}
            />
          );
        })}

        {/* Numbered Ctrl-tactic sequence arrows (visible both to you AND live to your teammate!) */}
        {activeTacticMoves.map((mv, i) => {
          const fromCoord = sqToVisualCoord(mv.from);
          const toCoord = sqToVisualCoord(mv.to);
          const geom = buildArrowPath(fromCoord.col, fromCoord.row, toCoord.col, toCoord.row);
          if (!geom) return null;
          const color = mv.color === playerColor ? OWN_ARROW_COLOR : OPP_ARROW_COLOR;
          return (
            <g key={`tactic-${i}-${mv.from}-${mv.to}`} opacity={i === activeTacticMoves.length - 1 ? 0.94 : 0.68}>
              <path
                d={geom.d}
                fill="none"
                stroke={color}
                strokeWidth="0.16"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={i < activeTacticMoves.length - 1 ? '0.22 0.14' : undefined}
                markerEnd={`url(#arrow-head-tactic-${i})`}
              />
              <circle
                cx={geom.labelX}
                cy={geom.labelY}
                r="0.2"
                fill={color}
                stroke="#FFFFFF"
                strokeWidth="0.045"
              />
              <text
                x={geom.labelX}
                y={geom.labelY + 0.075}
                textAnchor="middle"
                fontSize="0.22"
                fontWeight="800"
                fill="#FFFFFF"
              >
                {i + 1}
              </text>
            </g>
          );
        })}

        {/* Live preview arrow while holding RMB on a piece and hovering a valid target */}
        {rmbPlan && rmbPreviewTarget && (() => {
          const fromCoord = sqToVisualCoord(rmbPlan.originSq);
          const toCoord = sqToVisualCoord(rmbPreviewTarget);
          const geom = buildArrowPath(
            fromCoord.col,
            fromCoord.row,
            toCoord.col,
            toCoord.row,
            rmbPlan.shape === 'knight',
          );
          if (!geom) return null;
          return (
            <path
              d={geom.d}
              fill="none"
              stroke={rmbPlan.color}
              strokeWidth="0.19"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.78"
              markerEnd="url(#arrow-head-rmb-preview)"
            />
          );
        })()}
      </svg>

      {/* Circular move-quality badge — ICON ONLY */}
      {!isCalcMode && !isRemoteTacticMode && moveBadge && moveBadge.classification && (() => {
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

      {/* Local Ctrl + LMB Calculation Mode banner (+ live teammate indicator in 2v2!) */}
      {isCalcMode && (
        <div className="calc-mode-banner">
          <SvgIcon name="calc" size={16} />
          <span>
            {calcMoves.length > 0
              ? `Расчёт: ${calcMoves.slice(-6).map(m => m.san).join(' ')}${hasTeammate ? ' · видно союзнику' : ''} — отпустите Ctrl`
              : hasTeammate
                ? 'Тактика (Ctrl + ЛКМ) — ходы видит союзник по команде!'
                : 'Режим расчёта (Ctrl + ЛКМ) — отпустите Ctrl для возврата'}
          </span>
        </div>
      )}

      {/* Incoming Live Teammate Ctrl Tactic banner */}
      {isRemoteTacticMode && remoteTactic && (
        <div className="calc-mode-banner calc-mode-banner--teammate">
          <span
            className="calc-mode-banner__dot"
            style={{ background: remoteTactic.color || TACTIC_ARROW_COLOR }}
          />
          <span>
            <strong>{remoteTactic.playerName}</strong> показывает тактику:{' '}
            {remoteTactic.moves.slice(-6).map(m => m.san).join(' ')}
          </span>
          {onDismissRemoteTactic && (
            <button
              type="button"
              className="calc-mode-banner__close"
              onClick={onDismissRemoteTactic}
              title="Скрыть предпросмотр"
            >
              ×
            </button>
          )}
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
