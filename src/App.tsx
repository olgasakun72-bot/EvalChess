import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { Chess } from 'chess.js';
import type { User } from '@supabase/supabase-js';
import ChessBoard, { type BoardGameEndFx } from './components/ChessBoard';
import PlayerCard from './components/PlayerCard';
import MovesList from './components/MovesList';
import EvalSection from './components/EvalSection';
import ChatPanel from './components/ChatPanel';
import GameArchive from './components/GameArchive';
import CreateRoomModal from './components/CreateRoomModal';
import ChaosModePanel from './components/ChaosModePanel';
import SettingsModal from './components/SettingsModal';
import Auth from './components/Auth';
import ErrorBoundary from './components/ErrorBoundary';
import Puzzles from './components/Puzzles';
import Trainer from './components/Trainer';
import TeamManager from './components/TeamManager';
import ReplayModal from './components/ReplayModal';
import SvgIcon from './components/SvgIcon';
import OpeningIndicator from './components/OpeningIndicator';
import ChangelogModal, { MajorUpdateBanner } from './components/ChangelogModal';
import { supabase } from './lib/supabase';
import { usernameFromUser } from './lib/auth-profile';
import {
  playMoveSoundByPriority, playIllegal, playClockTick, playGameOver, playClick, playChaos,
  setSoundsEnabled,
} from './lib/sounds';
import { chooseBotMoveAsync, evaluatePositionWithBestMove } from './lib/stockfish';
import { analyzeAdminStockfish4000, analyzePositionStockfish } from './lib/stockfishWasm';
import type { ChaosAction, ChaosSetup } from './lib/chaos';
import {
  calculateGameAccuracy,
  evaluatePlayedMove,
  evaluatePlayedMoveStockfishAsync,
  winProbability,
} from './lib/evaluation';
import {
  BOT_DIFFICULTY_LIST,
  BOT_PRESETS,
  DEFAULT_ELO,
  RATING_CATEGORY_LABELS,
  calculateEloChange,
  findPlayerOverride,
  formatEloWithDelta,
  getRatingCategory,
  loadEloStore,
  loadSelfTitle,
  saveEloStore,
  savePlayerOverride,
  saveSelfTitle,
  type EloRecord,
  type EloStore,
  type RatingCategory,
} from './lib/elo';
import {
  CURRENT_APP_VERSION,
  CURRENT_VERSION_SHORT,
  compareVersions,
  fetchRemoteVersion,
  getSeenVersion,
  markVersionSeen,
  type RemoteVersionInfo,
} from './lib/changelog';
import { recordPageView, recordTodayVisit } from './lib/counter';
import {
  buildInviteLink, setRoomInUrl, connectWs, reconnectWsNow, disconnectWs, isWsConnected,
  onWsMessage, onWsStatus, sendWs,
  type WsResponse, type WsStatus,
} from './lib/ws';
import type {
  AdminOverlayArrow, Player, ServerMove, MoveRecord, ChatMessage, Arrow, EvalState,
  ArchivedGame, GameMode, RoomState, PieceColor, PieceType, SidePreference,
  BotDifficulty, ThemeMode, TacticMove, TeamTacticPreview,
} from './lib/types';

type AppMode = 'play' | 'history' | 'puzzles' | 'trainer';

// Supabase is loaded only when the account control is rendered, so it does not
// become another large dependency in the main gameplay bundle.
const AccountControls = lazy(() => import('./components/AccountControls'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));

const ARCHIVES_KEY = 'evalchess_archives';
const PROFILE_KEY = 'evalchess_profile';
const ACTIVE_ROOM_KEY = 'evalchess_active_room';
const PREFS_KEY = 'evalchess_prefs';

/** Snappy 1-second bot response delay */
const BOT_MOVE_DELAY_MS = 1000;

interface AppPrefs {
  showCoordinates: boolean;
  defaultSide: SidePreference;
  theme: ThemeMode;
  animations: boolean;
  botDifficulty: BotDifficulty;
}

function normalizeTheme(val: unknown): ThemeMode {
  if (val === 'black') return 'black';
  if (val === 'night' || val === 'dark') return 'night';
  return 'light';
}

function normalizeDifficulty(val: unknown): BotDifficulty {
  if (val === 'novice' || val === 'amateur' || val === 'club' || val === 'master') return val;
  return 'club';
}

function loadPrefs(): AppPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) {
      return { showCoordinates: true, defaultSide: 'random', theme: 'light', animations: true, botDifficulty: 'club' };
    }
    const parsed = JSON.parse(raw);
    const side: SidePreference = parsed.defaultSide === 'w' || parsed.defaultSide === 'b' ? parsed.defaultSide : 'random';
    return {
      showCoordinates: parsed.showCoordinates !== false,
      defaultSide: side,
      theme: normalizeTheme(parsed.theme),
      animations: parsed.animations !== false,
      botDifficulty: normalizeDifficulty(parsed.botDifficulty),
    };
  } catch {
    return { showCoordinates: true, defaultSide: 'random', theme: 'light', animations: true, botDifficulty: 'club' };
  }
}

function savePrefs(prefs: AppPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* */ }
}

function readSavedRoom(): { code: string; playerId: string } | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_ROOM_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveRoom(code: string, playerId: string | null) {
  try { sessionStorage.setItem(ACTIVE_ROOM_KEY, JSON.stringify({ code, playerId })); }
  catch { /* */ }
}

function clearSavedRoom() {
  try { sessionStorage.removeItem(ACTIVE_ROOM_KEY); }
  catch { /* */ }
}

function loadArchives(): ArchivedGame[] {
  try {
    const raw = localStorage.getItem(ARCHIVES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function loadLocalProfile(): { name: string; color: string } {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : { name: '', color: '#4F46E5' };
  } catch { return { name: '', color: '#4F46E5' }; }
}

function activePlayerOf(room: RoomState | null | undefined): Player | null {
  if (!room?.players) return null;
  return room.players.find(p => p.id === room.activePlayerId) || null;
}

const CAPTURE_ORDER: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
const CAPTURE_VALUE: Record<PieceType, number> = { q: 9, r: 5, b: 3, n: 3, p: 1, k: 0 };

/**
 * Computes exact pieces captured BY White (black pieces taken) and BY Black (white pieces taken)
 * plus net material advantage for each side from the live / reviewed move list (with board-diff fallback).
 */
function computeCapturedInfo(
  moves: ServerMove[],
  upToIndex: number,
  fallbackGame: Chess,
  initialFen?: string,
): {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  whiteAdvantage: number;
  blackAdvantage: number;
} {
  const byWhite: PieceType[] = [];
  const byBlack: PieceType[] = [];

  if (moves.length > 0 && upToIndex >= 0) {
    let replay: Chess;
    try { replay = initialFen ? new Chess(initialFen) : new Chess(); }
    catch { replay = new Chess(); }
    const limit = Math.min(upToIndex, moves.length - 1);
    for (let i = 0; i <= limit; i++) {
      const m = moves[i];
      if (m.captured && (m.color === 'w' || m.color === 'b')) {
        const cap = m.captured.toLowerCase() as PieceType;
        if (cap !== 'k') {
          if (m.color === 'w') byWhite.push(cap);
          else byBlack.push(cap);
        }
        try { replay.move({ from: m.from, to: m.to, promotion: 'q' }); } catch { /* */ }
        continue;
      }
      try {
        const res = replay.move({ from: m.from, to: m.to, promotion: 'q' });
        if (res?.captured) {
          const cap = res.captured as PieceType;
          if (res.color === 'w') byWhite.push(cap);
          else byBlack.push(cap);
        }
      } catch {
        break;
      }
    }
  } else {
    // Fallback board diff against standard starting material
    const startCounts: Record<PieceType, number> = { q: 1, r: 2, b: 2, n: 2, p: 8, k: 1 };
    const wCurr: Record<PieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 };
    const bCurr: Record<PieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0, k: 0 };
    for (const row of fallbackGame.board()) {
      for (const cell of row) {
        if (!cell) continue;
        if (cell.color === 'w') wCurr[cell.type]++;
        else bCurr[cell.type]++;
      }
    }
    for (const t of CAPTURE_ORDER) {
      for (let i = 0; i < Math.max(0, startCounts[t] - bCurr[t]); i++) byWhite.push(t);
      for (let i = 0; i < Math.max(0, startCounts[t] - wCurr[t]); i++) byBlack.push(t);
    }
  }

  const rankOf = (t: PieceType) => CAPTURE_ORDER.indexOf(t);
  byWhite.sort((a, b) => rankOf(a) - rankOf(b));
  byBlack.sort((a, b) => rankOf(a) - rankOf(b));

  // Net material advantage from current board pieces (accurately handles pawn promotions!)
  let wMat = 0;
  let bMat = 0;
  for (const row of fallbackGame.board()) {
    for (const cell of row) {
      if (!cell) continue;
      const val = CAPTURE_VALUE[cell.type] || 0;
      if (cell.color === 'w') wMat += val;
      else bMat += val;
    }
  }

  return {
    capturedByWhite: byWhite,
    capturedByBlack: byBlack,
    whiteAdvantage: Math.max(0, wMat - bMat),
    blackAdvantage: Math.max(0, bMat - wMat),
  };
}

function pgnFromMoves(moves: ServerMove[]): string {
  const parts: string[] = [];
  for (let i = 0; i < moves.length; i++) {
    if (i % 2 === 0) parts.push(`${Math.floor(i / 2) + 1}.`);
    parts.push(moves[i].san);
  }
  return parts.join(' ');
}

function playMoveFeedback(san: string, captured: string | undefined, afterFen: string): void {
  let isCheck = false;
  let isGameOver = false;
  try {
    const g = new Chess(afterFen);
    isCheck = g.inCheck();
    isGameOver = g.isGameOver();
  } catch { /* ignore invalid FEN */ }
  playMoveSoundByPriority({
    isGameOver,
    isCheck,
    isCastle: san.includes('O-O'),
    isCapture: Boolean(captured),
  });
}

function reasonToRussian(reason?: string | null): string {
  switch (reason) {
    case 'checkmate': return 'Мат';
    case 'resign': return 'Игрок сдался';
    case 'timeout': return 'Время вышло';
    case 'inactivity': return 'Авто-отмена: бездействие более 1 минуты (нет движения мыши)';
    case 'agreement': return 'Ничья по соглашению';
    case 'stalemate': return 'Пат';
    case 'draw': return 'Ничья';
    default: return 'Партия завершена';
  }
}

function AppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authUsername, setAuthUsername] = useState('');
  const [isGlobalAdmin, setIsGlobalAdmin] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [adminRefreshKey, setAdminRefreshKey] = useState(0);
  const [adminAutoHints, setAdminAutoHints] = useState(true);
  const [adminBoardOverlay, setAdminBoardOverlay] = useState<boolean>(() => {
    try { return localStorage.getItem('evalchess_admin_board_arrows') === 'on'; } catch { return false; }
  });
  const handleAdminBoardOverlayChange = useCallback((enabled: boolean) => {
    setAdminBoardOverlay(enabled);
    try { localStorage.setItem('evalchess_admin_board_arrows', enabled ? 'on' : 'off'); } catch { /* */ }
  }, []);
  const [adminAutoMove, setAdminAutoMove] = useState(false);
  const [adminAutoMoveMinSec, setAdminAutoMoveMinSec] = useState(10);
  const [adminAutoMoveMaxSec, setAdminAutoMoveMaxSec] = useState(20);
  const [adminAutoCountdown, setAdminAutoCountdown] = useState<number | null>(null);
  const adminAutoPlayNowRef = useRef<(() => void) | null>(null);
  const openAdminPanel = useCallback(() => setShowAdminPanel(true), []);
  const handleAdminAccessChanged = useCallback(() => setAdminRefreshKey(value => value + 1), []);
  const handleAdminAutoDelayChange = useCallback((minSec: number, maxSec: number) => {
    const cleanMin = Math.max(1, Math.min(120, Math.round(minSec)));
    const cleanMax = Math.max(cleanMin, Math.min(120, Math.round(maxSec)));
    setAdminAutoMoveMinSec(cleanMin);
    setAdminAutoMoveMaxSec(cleanMax);
  }, []);
  const [soundsEnabled, setSoundsEnabledState] = useState(() => {
    try { return localStorage.getItem('evalchess_sounds') !== 'off'; } catch { return true; }
  });
  const authDisplayName = authUsername || (authUser ? usernameFromUser(authUser) : '');
  const authDisplayNameRef = useRef(authDisplayName);
  authDisplayNameRef.current = authDisplayName;

  // Mandatory Supabase session & admin role listener (single source of truth)
  useEffect(() => {
    let active = true;

    const hydrateUser = async (user: User | null) => {
      if (!active) return;
      setAuthUser(user);
      if (!user) {
        setAuthUsername('');
        setIsGlobalAdmin(false);
        setAuthReady(true);
        return;
      }

      const fallbackName = usernameFromUser(user);
      setAuthUsername(fallbackName);
      setAuthReady(true);

      // Load profile username + verify global admin strictly via Supabase RPC
      try {
        const [{ data: prof }, { data: adminFlag }] = await Promise.all([
          supabase.from('profiles').select('username').eq('id', user.id).maybeSingle(),
          supabase.rpc('evalchess_is_admin'),
        ]);
        if (!active) return;
        const dbName = typeof prof?.username === 'string' && prof.username.trim().length >= 2
          ? prof.username.trim()
          : fallbackName;
        setAuthUsername(dbName);
        setIsGlobalAdmin(Boolean(adminFlag));
      } catch {
        if (active) setIsGlobalAdmin(false);
      }
    };

    supabase.auth.getSession()
      .then(({ data }) => hydrateUser(data.session?.user ?? null))
      .catch(() => { if (active) setAuthReady(true); });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      hydrateUser(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Refresh admin status when changed inside AdminPanel
  useEffect(() => {
    if (!authUser || adminRefreshKey === 0) return;
    let active = true;
    Promise.resolve(supabase.rpc('evalchess_is_admin'))
      .then(({ data }) => { if (active) setIsGlobalAdmin(Boolean(data)); })
      .catch(() => { if (active) setIsGlobalAdmin(false); });
    return () => { active = false; };
  }, [authUser, adminRefreshKey]);

  useEffect(() => {
    recordPageView();
    recordTodayVisit();
  }, []);

  useEffect(() => {
    if (!isGlobalAdmin) {
      setShowAdminPanel(false);
      setAdminAutoMove(false);
      setAdminAutoCountdown(null);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setShowAdminPanel(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isGlobalAdmin]);

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [profile, setProfile] = useState(loadLocalProfile);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [eloStore, setEloStore] = useState<EloStore>(loadEloStore);
  const [selfTitle, setSelfTitle] = useState<string | null>(loadSelfTitle);
  const [lastEloOutcome, setLastEloOutcome] = useState<{
    newElo: number;
    delta: number;
    category: RatingCategory;
  } | null>(null);
  const [showChangelogModal, setShowChangelogModal] = useState(false);
  const [remoteVersion, setRemoteVersion] = useState<RemoteVersionInfo | null>(null);
  const [majorUpdateBanner, setMajorUpdateBanner] = useState<RemoteVersionInfo | null>(null);
  const [hasMinorUpdateBadge, setHasMinorUpdateBadge] = useState(false);
  const [movePending, setMovePending] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);

  const activeRatingCategory: RatingCategory = useMemo(() => {
    const isBotMatch = Boolean(room?.players.some(p => p.isBot));
    return getRatingCategory(room?.timeControl || '10+5', isBotMatch);
  }, [room?.timeControl, room?.players]);

  const eloRecord: EloRecord = eloStore[activeRatingCategory] || eloStore.rapid;

  // Poll public/version.json every 30s without reloading the page
  useEffect(() => {
    let active = true;
    const poll = async () => {
      const info = await fetchRemoteVersion();
      if (!active || !info) return;
      setRemoteVersion(info);
      const seen = getSeenVersion();
      if (!seen) {
        // First visit: silently mark current build seen unless server already moved ahead of CURRENT_APP_VERSION
        if (compareVersions(info.version, CURRENT_APP_VERSION) > 0) {
          if (info.isMajor) setMajorUpdateBanner(info);
          else setHasMinorUpdateBadge(true);
        } else {
          markVersionSeen(info.version);
        }
        return;
      }
      if (compareVersions(info.version, seen) > 0) {
        if (info.isMajor) {
          setMajorUpdateBanner(info);
        } else {
          setHasMinorUpdateBadge(true);
        }
      }
    };
    void poll();
    const timer = window.setInterval(() => { void poll(); }, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [adminLiveHint, setAdminLiveHint] = useState<{ fen: string; eval: EvalState } | null>(null);
  const [calcPreviewFen, setCalcPreviewFen] = useState<string | null>(null);
  const [analyzedMoves, setAnalyzedMoves] = useState<MoveRecord[]>([]);
  const [joinCode, setJoinCode] = useState(() => new URLSearchParams(window.location.search).get('room') || '');
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [incomingDrawOffer, setIncomingDrawOffer] = useState<{ fromSide: PieceColor; fromName: string } | null>(null);
  const [drawOfferedByMe, setDrawOfferedByMe] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [rightTab, setRightTab] = useState<'moves' | 'chat'>('moves');
  const [reviewIndex, setReviewIndex] = useState(-1);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [chaosNow, setChaosNow] = useState(() => Date.now());
  const [chaosFlipExit, setChaosFlipExit] = useState(false);
  const [inactivityRemainingSec, setInactivityRemainingSec] = useState<number | null>(null);
  const [archives, setArchives] = useState<ArchivedGame[]>(loadArchives);
  const [replayGame, setReplayGame] = useState<ArchivedGame | null>(null);

  const roomIdRef = useRef<string | null>(null);
  const archivedResultRef = useRef<string | null>(null);
  const lastArchivedGameRef = useRef<ArchivedGame | null>(null);
  const manualLeaveRef = useRef(false);
  const pendingBotDiffRef = useRef<BotDifficulty | null>(null);
  const [remoteTactic, setRemoteTactic] = useState<TeamTacticPreview | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gameOverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingMoveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveAnalysisCacheRef = useRef<Map<string, MoveRecord>>(new Map());
  const latestRoomRef = useRef<RoomState | null>(null);
  const serverClockOffsetRef = useRef<number>(0);
  const eloRecordRef = useRef<EloRecord>(eloRecord);
  const previousChaosFlipRef = useRef(false);
  const chaosSoundRoomRef = useRef<string | null>(null);
  const chaosSoundSeqRef = useRef(0);
  const createDefaultsRef = useRef<{ mode: GameMode; timeControl: string; preferredSide: SidePreference }>({
    mode: '1v1',
    timeControl: '10+5',
    preferredSide: loadPrefs().defaultSide,
  });

  latestRoomRef.current = room;
  eloRecordRef.current = eloRecord;

  const clearPendingMove = useCallback(() => {
    if (pendingMoveTimerRef.current) {
      clearTimeout(pendingMoveTimerRef.current);
      pendingMoveTimerRef.current = null;
    }
    setMovePending(false);
  }, []);

  useEffect(() => {
    setSoundsEnabled(soundsEnabled);
    try { localStorage.setItem('evalchess_sounds', soundsEnabled ? 'on' : 'off'); } catch { /* storage may be disabled */ }
  }, [soundsEnabled]);

  useEffect(() => {
    // Sync authorized account name, ELO & decorative title to Live server whenever connected or updated
    if (!authDisplayName || wsStatus !== 'connected') return;
    sendWs({
      type: 'update_profile',
      name: authDisplayName,
      elo: eloRecordRef.current.elo,
      ...(selfTitle ? { title: selfTitle } : {}),
    });
  }, [authDisplayName, wsStatus, selfTitle]);

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  // Always Live Online — zero local/offline fallback
  const effectiveRoom = room;
  const isOnline = wsStatus === 'connected' && room !== null;
  const myPlayer = effectiveRoom?.players.find(p => p.id === effectiveRoom.myPlayerId) || null;
  const mySide = myPlayer?.side ?? null;
  const isAdmin = Boolean(myPlayer?.isAdmin);
  const chaos = effectiveRoom?.chaos || null;
  const chaosFlipActive = Boolean(
    chaos?.enabled && chaos.active?.flipUntil && chaosNow < chaos.active.flipUntil,
  );
  const chaosFogActive = Boolean(
    chaos?.enabled && chaos.active?.fogUntilMove != null &&
    (effectiveRoom?.moves.length || 0) < chaos.active.fogUntilMove,
  );
  const chaosInvertActive = Boolean(
    chaos?.enabled && chaos.active?.invertUntilMove != null &&
    (effectiveRoom?.moves.length || 0) < chaos.active.invertUntilMove,
  );
  const chaosSoundSeq = chaos?.active?.soundSeq || 0;

  useEffect(() => {
    if (!chaos?.enabled || (!chaos.active?.flipUntil && !chaos.active?.shakeUntil)) return;
    const update = () => setChaosNow(Date.now());
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [chaos?.enabled, chaos?.active?.flipUntil, chaos?.active?.shakeUntil, effectiveRoom?.roomId]);

  useEffect(() => {
    if (chaosFlipActive) {
      previousChaosFlipRef.current = true;
      setChaosFlipExit(false);
      return;
    }
    if (!previousChaosFlipRef.current) return;
    previousChaosFlipRef.current = false;
    setChaosFlipExit(true);
    const timer = setTimeout(() => setChaosFlipExit(false), 450);
    return () => clearTimeout(timer);
  }, [chaosFlipActive]);

  useEffect(() => {
    const roomId = effectiveRoom?.roomId || 'none';
    if (chaosSoundRoomRef.current !== roomId) {
      chaosSoundRoomRef.current = roomId;
      chaosSoundSeqRef.current = chaosSoundSeq;
      return;
    }
    if (chaosSoundSeq !== chaosSoundSeqRef.current) {
      chaosSoundSeqRef.current = chaosSoundSeq;
      if (chaosSoundSeq > 0) playChaos();
    }
  }, [effectiveRoom?.roomId, chaosSoundSeq]);

  const handleChaosAction = useCallback((action: ChaosAction) => {
    if (room) {
      sendWs({ type: 'chaos_action', action });
    }
  }, [room]);

  // -------------------------------------------------------------------------
  // WebSocket connection & message handling (100% stable, zero spurious reconnects!)
  // -------------------------------------------------------------------------
  const handleServerMessage = useCallback((msg: WsResponse) => {
    switch (msg.type) {
      case 'profile': {
        const next = { name: authDisplayNameRef.current || msg.name, color: msg.color };
        setProfile(next);
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { /* */ }
        break;
      }
      case 'room_created':
      case 'room_state':
      case 'player_joined': {
        clearPendingMove();
        if (typeof msg.serverNow === 'number') {
          serverClockOffsetRef.current = msg.serverNow - Date.now();
        }
        const isNewRoom = roomIdRef.current !== msg.roomId;
        roomIdRef.current = msg.roomId;
        if (isNewRoom) {
          setChatMessages([]);
          setArrows([]);
          setRemoteTactic(null);
        }
        if (!msg.result) {
          if (gameOverTimerRef.current) {
            clearTimeout(gameOverTimerRef.current);
            gameOverTimerRef.current = null;
          }
          setShowGameOverModal(false);
          setConfirmResign(false);
          setIncomingDrawOffer(null);
          setDrawOfferedByMe(false);
        } else if (Array.isArray(msg.rematchVotes) && msg.rematchVotes.length > 0) {
          const prevVotes = new Set(latestRoomRef.current?.rematchVotes || []);
          const newlyAdded = msg.rematchVotes.find(id => id !== msg.myPlayerId && !prevVotes.has(id));
          if (newlyAdded) {
            const voter = msg.players.find(p => p.id === newlyAdded);
            const iConfirmed = Boolean(msg.myPlayerId && msg.rematchVotes.includes(msg.myPlayerId));
            notify(
              iConfirmed
                ? `${voter?.name || 'Игрок'} подтвердил(а) реванш`
                : `${voter?.name || 'Соперник'} предлагает реванш — подтвердите!`,
            );
          }
        }
        setRoom(msg);
        setReviewIndex(-1);
        if (msg.myPlayerId) saveRoom(msg.code, msg.myPlayerId);
        if (isNewRoom || new URLSearchParams(window.location.search).get('room') !== msg.code) {
          setRoomInUrl(msg.code);
        }
        if (msg.type === 'room_created' && pendingBotDiffRef.current) {
          const diff = pendingBotDiffRef.current;
          pendingBotDiffRef.current = null;
          sendWs({ type: 'enable_bot', difficulty: diff });
        }
        break;
      }
      case 'activity_updated': {
        if (typeof msg.serverNow === 'number') {
          serverClockOffsetRef.current = msg.serverNow - Date.now();
        }
        setRoom(prev => (prev ? { ...prev, lastActivityAt: msg.lastActivityAt, serverNow: msg.serverNow } : prev));
        break;
      }
      case 'room_left': {
        clearPendingMove();
        roomIdRef.current = null;
        setRoom(null);
        setChatMessages([]);
        setArrows([]);
        setRemoteTactic(null);
        setShowGameOverModal(false);
        setIncomingDrawOffer(null);
        setDrawOfferedByMe(false);
        setRoomInUrl(null);
        clearSavedRoom();
        break;
      }
      case 'move_made': {
        clearPendingMove();
        if (typeof msg.serverNow === 'number') {
          serverClockOffsetRef.current = msg.serverNow - Date.now();
        }
        setRoom(prev => {
          if (!prev) return prev;
          const syncedNow = Date.now() + serverClockOffsetRef.current;
          return {
            ...prev,
            fen: msg.fen,
            moves: msg.moves,
            activePlayerId: msg.activePlayerId,
            timers: msg.timers,
            turnStartedAt: msg.turnStartedAt ?? syncedNow,
            lastActivityAt: msg.lastActivityAt ?? msg.turnStartedAt ?? syncedNow,
            serverNow: msg.serverNow ?? prev.serverNow,
            result: msg.result,
            reason: msg.reason,
            status: msg.result ? 'finished' : prev.status,
          };
        });
        setReviewIndex(-1);
        setArrows([]);
        setRemoteTactic(null);
        setConfirmResign(false);
        setIncomingDrawOffer(null);
        setDrawOfferedByMe(false);
        playMoveFeedback(msg.san, msg.captured, msg.fen);
        break;
      }
      case 'draw_offered': {
        const curr = latestRoomRef.current;
        const me = curr?.players.find(p => p.id === curr.myPlayerId);
        if (me?.side && msg.fromSide !== me.side) {
          setIncomingDrawOffer({ fromSide: msg.fromSide, fromName: msg.fromName });
          notify(`${msg.fromName} предлагает ничью`);
        }
        break;
      }
      case 'draw_declined': {
        setDrawOfferedByMe(false);
        setIncomingDrawOffer(null);
        notify(`${msg.byName} отклонил(а) предложение ничьей`);
        break;
      }
      case 'game_over': {
        clearPendingMove();
        setIncomingDrawOffer(null);
        setDrawOfferedByMe(false);
        setConfirmResign(false);
        setRemoteTactic(null);
        setRoom(prev => prev ? { ...prev, result: msg.result, reason: msg.reason, status: 'finished' } : prev);
        break;
      }
      case 'chat_received': {
        setChatMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        break;
      }
      case 'arrow_drawn': {
        if (msg.remove) {
          setArrows(prev => prev.filter(a => !(a.from === msg.from && a.to === msg.to)));
        } else {
          setArrows(prev => [...prev.filter(a => !(a.from === msg.from && a.to === msg.to)), {
            from: msg.from,
            to: msg.to,
            color: msg.color,
            teamId: msg.teamId,
            shape: msg.shape,
          }]);
        }
        break;
      }
      case 'arrows_cleared': {
        setArrows(prev => prev.filter(a => a.teamId !== msg.teamId));
        break;
      }
      case 'team_tactic': {
        if (!msg.active || !msg.fen || !msg.moves?.length) {
          setRemoteTactic(prev => (prev && prev.playerId === msg.playerId ? null : prev));
        } else {
          setRemoteTactic({
            playerId: msg.playerId,
            playerName: msg.playerName,
            color: msg.color,
            fen: msg.fen,
            moves: msg.moves,
            lastMove: msg.lastMove,
          });
        }
        break;
      }
      case 'error': {
        clearPendingMove();
        notify(msg.message, true);
        break;
      }
    }
  }, [notify, clearPendingMove]);

  const handleServerMessageRef = useRef(handleServerMessage);
  handleServerMessageRef.current = handleServerMessage;

  // Connect Live WebSocket ONCE per authenticated user session — NEVER tears down on profile updates!
  const authUserId = authUser?.id || null;
  useEffect(() => {
    if (!authUserId) {
      disconnectWs();
      setRoom(null);
      return;
    }

    const offMsg = onWsMessage((msg) => handleServerMessageRef.current(msg));
    const offStatus = onWsStatus((status) => {
      setWsStatus(status);
      if (status !== 'connected') {
        clearPendingMove();
      }
      if (status === 'connected' && !manualLeaveRef.current) {
        const myElo = eloRecordRef.current.elo;
        const nameToSync = authDisplayNameRef.current;
        if (nameToSync) {
          sendWs({ type: 'update_profile', name: nameToSync, elo: myElo });
        }
        const active = latestRoomRef.current;
        const urlCode = new URLSearchParams(window.location.search).get('room');
        const saved = readSavedRoom();
        const code = active?.code || urlCode || saved?.code;
        const pid = active?.myPlayerId || (saved && saved.code === code ? saved.playerId : undefined);
        if (code) {
          sendWs({
            type: 'join_room',
            roomId: code,
            playerId: pid || undefined,
            elo: myElo,
          });
        } else {
          sendWs({
            type: 'create_room',
            mode: createDefaultsRef.current.mode,
            timeControl: createDefaultsRef.current.timeControl,
            preferredSide: createDefaultsRef.current.preferredSide,
            elo: myElo,
          });
        }
      }
    });

    connectWs().catch(() => { /* quiet reconnect backoff */ });

    return () => {
      offMsg();
      offStatus();
      clearPendingMove();
      disconnectWs();
    };
  }, [authUserId, clearPendingMove]);

  // -------------------------------------------------------------------------
  // Off-thread Web Worker move analysis (0ms main-thread lag on mobile & desktop!)
  // -------------------------------------------------------------------------
  useEffect(() => {
    const raw = effectiveRoom?.moves || [];
    const rId = `${effectiveRoom?.roomId || 'none'}:${effectiveRoom?.initialFen || 'standard'}`;
    if (raw.length === 0) {
      setAnalyzedMoves([]);
      return;
    }

    const cache = moveAnalysisCacheRef.current;

    // Immediately show cached moves + bare SAN so piece glide & move list update in <1ms
    const quick: MoveRecord[] = raw.map((m, i) => {
      const key = `${rId}:${i}:${m.from}${m.to}:${m.san}`;
      const cached = cache.get(key);
      if (cached) return cached;
      return {
        san: m.san,
        from: m.from,
        to: m.to,
        color: m.color,
        playerIndex: i,
        evaluation: null,
        bestMove: null,
        cpLoss: null,
        classification: null,
      };
    });
    setAnalyzedMoves(quick);

    const needsWork = quick.some(r => r.classification === null);
    if (!needsWork) return;

    let cancelled = false;
    (async () => {
      const full: MoveRecord[] = [...quick];
      const replay = new Chess(effectiveRoom?.initialFen || undefined);

      for (let i = 0; i < raw.length; i++) {
        if (cancelled) return;
        const m = raw[i];
        const fenBefore = replay.fen();
        const cacheKey = `${rId}:${i}:${m.from}${m.to}:${m.san}`;

        let mv;
        try { mv = replay.move({ from: m.from, to: m.to, promotion: 'q' }); }
        catch { mv = null; }

        const cached = cache.get(cacheKey);
        if (cached) {
          full[i] = cached;
          continue;
        }

        if (mv) {
          const ev = await evaluatePlayedMoveStockfishAsync(fenBefore, m.from, m.to, mv.promotion, 15);
          if (cancelled) return;
          const record: MoveRecord = {
            san: m.san,
            from: m.from,
            to: m.to,
            color: m.color,
            playerIndex: i,
            evaluation: ev.evalAfterWhite,
            evalBeforeWhite: ev.evalBeforeWhite,
            winPctLoss: ev.winPctLoss,
            bestMove: ev.bestMoveBefore,
            bestMoveSan: ev.bestMoveBeforeSan,
            cpLoss: ev.cpLoss,
            classification: ev.classification,
          };
          if (cache.size > 500) cache.clear();
          cache.set(cacheKey, record);
          full[i] = record;
        }
      }

      if (!cancelled) setAnalyzedMoves(full);
    })();

    return () => {
      cancelled = true;
    };
  }, [effectiveRoom?.roomId, effectiveRoom?.moves, effectiveRoom?.initialFen]);

  // -------------------------------------------------------------------------
  // Real Stockfish 19 NNUE WASM live evaluation (depth 15–16, zero UI freeze)
  // -------------------------------------------------------------------------
  const displayedFen = useMemo(() => {
    if (!effectiveRoom) return new Chess().fen();
    if (reviewIndex >= 0) {
      const chess = new Chess(effectiveRoom.initialFen || undefined);
      for (let i = 0; i <= reviewIndex && i < effectiveRoom.moves.length; i++) {
        try {
          chess.move({ from: effectiveRoom.moves[i].from, to: effectiveRoom.moves[i].to, promotion: 'q' });
        } catch { break; }
      }
      return chess.fen();
    }
    return effectiveRoom.fen;
  }, [effectiveRoom?.fen, effectiveRoom?.initialFen, effectiveRoom?.moves, reviewIndex]);

  const evalTargetFen = calcPreviewFen || displayedFen;

  useEffect(() => {
    // Admin live hints have their own current-FEN Stockfish 19 pipeline below.
    if (isGlobalAdmin) return;
    let cancelled = false;
    analyzePositionStockfish(evalTargetFen, {
      depth: 16,
      movetimeMs: 900,
      multiPv: 1,
      priority: 'live',
    }).then(result => {
      if (cancelled) return;
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '',
        bestMoveSan: result.bestMoveSan || '',
        depth: result.depth,
        mate: result.mate,
      });
    }).catch(() => { /* */ });
    return () => {
      cancelled = true;
    };
  }, [evalTargetFen, isGlobalAdmin]);

  // Admin-only Stockfish 19 NNUE WASM (MultiPV 2, depth 16–18) for live hints & local board overlay
  useEffect(() => {
    if (!isGlobalAdmin) {
      setAdminLiveHint(null);
      return;
    }
    let cancelled = false;
    const fen = evalTargetFen;
    setAdminLiveHint(null);
    analyzeAdminStockfish4000(fen, { depth: 16, movetimeMs: 1100, multiPv: 2 }).then(result => {
      if (cancelled) return;
      setAdminLiveHint({
        fen,
        eval: {
          score: result.score,
          bestMove: result.bestMove || '',
          bestMoveSan: result.bestMoveSan || '',
          secondBestMove: result.secondBestMove,
          secondBestMoveSan: result.secondBestMoveSan,
          depth: result.depth,
          mate: result.mate,
        },
      });
    }).catch((err) => {
      if (cancelled) return;
      if (err instanceof Error && err.message === 'superseded') return;
      setAdminLiveHint(null);
    });
    return () => { cancelled = true; };
  }, [isGlobalAdmin, evalTargetFen]);

  // Smooth 1s synchronized clock tick + 60s AFK auto-abort ONLY when active player has ZERO mouse/input activity
  const localTurnAnchorRef = useRef<{ sig: string; startedAt: number }>({ sig: '', startedAt: 0 });
  const lastActivityPingSentRef = useRef<number>(0);

  // Track real mouse / pointer / touch / keyboard activity while it is MY turn so thinking NEVER triggers abort!
  useEffect(() => {
    if (!room || room.result || room.status !== 'playing') return;
    const active = activePlayerOf(room);
    if (!active || active.isBot || active.id !== room.myPlayerId) return;

    const onUserActivity = () => {
      const now = Date.now();
      localTurnAnchorRef.current.startedAt = now;
      if (now - lastActivityPingSentRef.current >= 4000) {
        lastActivityPingSentRef.current = now;
        const syncedNow = now + serverClockOffsetRef.current;
        setRoom(prev => (prev ? { ...prev, lastActivityAt: syncedNow } : prev));
        if (isWsConnected()) {
          sendWs({ type: 'player_activity' });
        }
      }
    };

    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('mousemove', onUserActivity, opts);
    window.addEventListener('pointermove', onUserActivity, opts);
    window.addEventListener('mousedown', onUserActivity, opts);
    window.addEventListener('touchstart', onUserActivity, opts);
    window.addEventListener('keydown', onUserActivity, opts);
    window.addEventListener('wheel', onUserActivity, opts);
    return () => {
      window.removeEventListener('mousemove', onUserActivity);
      window.removeEventListener('pointermove', onUserActivity);
      window.removeEventListener('mousedown', onUserActivity);
      window.removeEventListener('touchstart', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      window.removeEventListener('wheel', onUserActivity);
    };
  }, [room?.roomId, room?.status, room?.result, room?.activePlayerId, room?.myPlayerId, room?.moves.length]);

  useEffect(() => {
    if (!room || room.result || room.status !== 'playing') {
      setInactivityRemainingSec(null);
      return;
    }
    const turnSig = `${room.roomId}:${room.moves.length}:${room.activePlayerId || ''}`;
    if (localTurnAnchorRef.current.sig !== turnSig) {
      localTurnAnchorRef.current = { sig: turnSig, startedAt: Date.now() };
      lastActivityPingSentRef.current = 0;
    }

    const computeRemainingMs = (r: RoomState): number | null => {
      const active = activePlayerOf(r);
      if (!active || active.isBot) return null;
      const abortMs = r.inactivityAbortMs ?? 60_000;
      const serverAnchor = r.lastActivityAt || r.turnStartedAt;
      const isMyTurn = active.id === r.myPlayerId;
      if (typeof serverAnchor === 'number' && serverAnchor > 0) {
        const serverNow = Date.now() + serverClockOffsetRef.current;
        const effectiveAnchor = isMyTurn
          ? Math.max(serverAnchor, localTurnAnchorRef.current.startedAt + serverClockOffsetRef.current)
          : serverAnchor;
        return abortMs - (serverNow - effectiveAnchor);
      }
      return abortMs - (Date.now() - localTurnAnchorRef.current.startedAt);
    };

    const initialRem = computeRemainingMs(room);
    setInactivityRemainingSec(initialRem === null ? null : Math.max(0, Math.ceil(initialRem / 1000)));

    const interval = setInterval(() => {
      setRoom(prev => {
        if (!prev || prev.result || prev.status !== 'playing') return prev;
        const remMs = computeRemainingMs(prev);
        if (remMs !== null) {
          const remSec = Math.max(0, Math.ceil(remMs / 1000));
          setInactivityRemainingSec(remSec);
          // Fallback client-side AFK abort if server hasn't closed after 62s of zero mouse/input activity
          if (remMs <= -2000) {
            return {
              ...prev,
              result: 'aborted',
              reason: 'inactivity',
              status: 'finished',
            };
          }
        } else {
          setInactivityRemainingSec(null);
        }
        if (prev.moves.length === 0) return prev;
        const active = activePlayerOf(prev);
        if (!active?.side) return prev;
        const idx = active.side === 'w' ? 0 : 1;
        if (prev.timers[idx] <= 0) return prev;
        const timers = [...prev.timers];
        timers[idx] = Math.max(0, timers[idx] - 1);
        // Play subtle clock-tick ONLY on the last 10 seconds of the active clock
        if (timers[idx] > 0 && timers[idx] <= 10) {
          playClockTick();
        }
        return { ...prev, timers };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [room?.roomId, room?.status, room?.result, room?.moves.length, room?.activePlayerId, room?.turnStartedAt, room?.lastActivityAt]);

  // Bot reply in Live room — snappy 1-second delay + parallel Web Worker search!
  const onlineActive = activePlayerOf(room);
  const onlineBotShouldMove = Boolean(
    room &&
    !room.result &&
    room.status === 'playing' &&
    onlineActive?.isBot &&
    room.botOwnerId === room.myPlayerId,
  );

  useEffect(() => {
    if (!onlineBotShouldMove || !room) {
      setBotThinking(false);
      return;
    }
    let cancelled = false;
    setBotThinking(true);
    const targetFen = room.fen;
    const diff: BotDifficulty = onlineActive?.botDifficulty || room.botDifficulty || prefs.botDifficulty;

    // Run deep Web Worker search IN PARALLEL with crisp 1-second delay (0ms UI lag!)
    const waitDelay = new Promise<void>(resolve => setTimeout(resolve, BOT_MOVE_DELAY_MS));
    Promise.all([chooseBotMoveAsync(targetFen, diff), waitDelay]).then(([mv]) => {
      if (cancelled) return;
      setBotThinking(false);
      const latest = latestRoomRef.current;
      if (!mv || !latest || latest.result || latest.fen !== targetFen) return;
      sendWs({
        type: 'make_move',
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        byBot: true,
        roomCode: latest.code,
        playerId: latest.myPlayerId || undefined,
      });
    });

    return () => {
      cancelled = true;
      setBotThinking(false);
    };
  }, [onlineBotShouldMove, room?.roomId, room?.fen, room?.activePlayerId, room?.result, prefs.botDifficulty]);

  // Archive finished games, update real FIDE ELO (aborted games carry zero ELO change!), and open centered Game Over modal
  useEffect(() => {
    if (!effectiveRoom?.result) return;
    const key = `${effectiveRoom.roomId}:${effectiveRoom.moves.length}:${effectiveRoom.result}`;
    if (archivedResultRef.current === key) return;
    archivedResultRef.current = key;

    // Aborted games (e.g., 1-minute inactivity auto-abort) never affect ELO
    if (effectiveRoom.result === 'aborted') {
      setLastEloOutcome(null);
      playGameOver(false);
      setShowGameOverModal(true);
      return;
    }

    const whiteWon = effectiveRoom.result === 'white_wins';
    const outcome: 'win' | 'loss' | 'draw' = effectiveRoom.result === 'draw'
      ? 'draw'
      : (whiteWon ? (mySide === 'b' ? 'loss' : 'win') : (mySide === 'w' ? 'loss' : 'win'));

    playGameOver(outcome === 'win');

    const isBotMatch = effectiveRoom.players.some(p => p.isBot);
    const matchCategory = getRatingCategory(effectiveRoom.timeControl, isBotMatch);
    const currentBucket = eloStore[matchCategory] || eloRecord;

    const opponents = effectiveRoom.players.filter(p => p.side && p.side !== mySide);
    const oppElos = opponents.map(op => {
      if (typeof op.elo === 'number') return op.elo;
      if (op.isBot) return BOT_PRESETS[op.botDifficulty || effectiveRoom.botDifficulty || prefs.botDifficulty].elo;
      return DEFAULT_ELO;
    });
    const avgOppElo = oppElos.length > 0
      ? Math.round(oppElos.reduce((a, b) => a + b, 0) / oppElos.length)
      : DEFAULT_ELO;

    const actualScore: 1 | 0.5 | 0 = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
    const { newElo, peakElo, delta } = calculateEloChange(
      currentBucket.elo,
      avgOppElo,
      actualScore,
      currentBucket.games,
      currentBucket.peakElo,
    );
    const nextBucket: EloRecord = {
      elo: newElo,
      peakElo,
      games: currentBucket.games + 1,
      wins: currentBucket.wins + (outcome === 'win' ? 1 : 0),
      draws: currentBucket.draws + (outcome === 'draw' ? 1 : 0),
      losses: currentBucket.losses + (outcome === 'loss' ? 1 : 0),
    };
    const nextStore: EloStore = { ...eloStore, [matchCategory]: nextBucket };
    saveEloStore(nextStore);
    setEloStore(nextStore);
    setLastEloOutcome({ newElo, delta, category: matchCategory });
    if (isWsConnected()) {
      sendWs({ type: 'update_profile', elo: newElo, title: selfTitle });
    }

    // Ensure every move has full analysis saved into the archive so History Replay opens instantly
    const cache = moveAnalysisCacheRef.current;
    const finalMoves: MoveRecord[] = [];
    const replay = new Chess(effectiveRoom.initialFen || undefined);
    for (let i = 0; i < effectiveRoom.moves.length; i++) {
      const m = effectiveRoom.moves[i];
      const fenBefore = replay.fen();
      const cacheKey = `${effectiveRoom.roomId}:${effectiveRoom.initialFen || 'standard'}:${i}:${m.from}${m.to}:${m.san}`;
      let mv;
      try { mv = replay.move({ from: m.from, to: m.to, promotion: 'q' }); } catch { mv = null; }
      const cached = cache.get(cacheKey);
      if (cached && cached.classification) {
        finalMoves.push(cached);
      } else if (mv) {
        const ev = evaluatePlayedMove(fenBefore, m.from, m.to, mv.promotion);
        const rec: MoveRecord = {
          san: m.san,
          from: m.from,
          to: m.to,
          color: m.color,
          playerIndex: i,
          evaluation: ev.evalAfterWhite,
          evalBeforeWhite: ev.evalBeforeWhite,
          winPctLoss: ev.winPctLoss,
          bestMove: ev.bestMoveBefore,
          bestMoveSan: ev.bestMoveBeforeSan,
          cpLoss: ev.cpLoss,
          classification: ev.classification,
        };
        cache.set(cacheKey, rec);
        finalMoves.push(rec);
      }
    }

    const playerNameById = new Map(effectiveRoom.players.map(p => [p.id, p.name]));
    const statsByPlayer: Record<string, { winPctBefore: number; winPctLoss: number }[]> = {};
    for (let i = 0; i < effectiveRoom.moves.length; i++) {
      const m = effectiveRoom.moves[i];
      const rec = finalMoves[i];
      if (rec && typeof rec.cpLoss === 'number') {
        const sign = m.color === 'w' ? 1 : -1;
        const evalAfter = typeof rec.evaluation === 'number' ? rec.evaluation : 0;
        const evalBefore = typeof rec.evalBeforeWhite === 'number'
          ? rec.evalBeforeWhite
          : evalAfter + sign * rec.cpLoss;
        const winPctBefore = winProbability(sign * evalBefore);
        const winPctLoss = typeof rec.winPctLoss === 'number'
          ? rec.winPctLoss
          : Math.max(0, winPctBefore - winProbability(sign * evalAfter));
        const pName = playerNameById.get(m.playerId) || (m.color === 'w' ? 'Белые' : 'Чёрные');
        (statsByPlayer[pName] ||= []).push({ winPctBefore, winPctLoss });
      }
    }

    const accuracy: Record<string, number> = {};
    for (const [name, entries] of Object.entries(statsByPlayer)) {
      accuracy[name] = calculateGameAccuracy(entries);
    }
    if (Object.keys(accuracy).length === 0) {
      accuracy[profile.name || 'Вы'] = 100;
    }

    const archive: ArchivedGame = {
      id: `${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      mode: effectiveRoom.mode,
      players: effectiveRoom.players.map(p => p.name),
      result: outcome,
      pgn: pgnFromMoves(effectiveRoom.moves),
      initialFen: effectiveRoom.initialFen,
      moves: finalMoves,
      accuracy,
      eloDelta: delta,
      newElo,
    };
    lastArchivedGameRef.current = archive;
    setArchives(prev => {
      const next = [archive, ...prev].slice(0, 40);
      try { localStorage.setItem(ARCHIVES_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
    if (gameOverTimerRef.current) clearTimeout(gameOverTimerRef.current);
    if (prefs.animations) {
      gameOverTimerRef.current = setTimeout(() => {
        gameOverTimerRef.current = null;
        setShowGameOverModal(true);
      }, 950);
    } else {
      setShowGameOverModal(true);
    }
  }, [effectiveRoom?.result, effectiveRoom?.roomId, effectiveRoom?.moves.length, effectiveRoom?.initialFen]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const updatePrefs = useCallback((patch: Partial<AppPrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      createDefaultsRef.current.preferredSide = next.defaultSide;
      return next;
    });
  }, []);

  const handleCreateRoom = useCallback((
    mode: GameMode,
    timeControl: string,
    nickname?: string,
    preferredSide: SidePreference = prefs.defaultSide,
    vsBot?: BotDifficulty,
    chaosSetup?: ChaosSetup,
  ) => {
    const effectiveChaos = vsBot ? undefined : chaosSetup;
    createDefaultsRef.current = { mode, timeControl, preferredSide };
    manualLeaveRef.current = false;
    setShowCreateModal(false);
    setShowGameOverModal(false);
    setConfirmResign(false);
    setIncomingDrawOffer(null);
    setDrawOfferedByMe(false);
    setReviewIndex(-1);
    setBoardFlipped(false);
    setReplayGame(null);
    clearPendingMove();
    setAppMode('play');

    if (vsBot) {
      updatePrefs({ botDifficulty: vsBot });
    }

    const roomName = authDisplayName || nickname || profile.name;
    if (roomName) {
      sendWs({ type: 'update_profile', name: roomName, elo: eloRecord.elo });
    }
    pendingBotDiffRef.current = mode === '1v1' && vsBot ? vsBot : null;
    setRoomInUrl(null);
    roomIdRef.current = null;
    sendWs({ type: 'create_room', mode, timeControl, preferredSide, chaos: effectiveChaos, elo: eloRecord.elo });
  }, [profile, authDisplayName, prefs.defaultSide, eloRecord.elo, updatePrefs, clearPendingMove]);

  const handleResign = useCallback(() => {
    if (!effectiveRoom || effectiveRoom.result || effectiveRoom.status !== 'playing') return;
    setConfirmResign(false);
    sendWs({ type: 'resign' });
  }, [effectiveRoom]);

  const handleOfferDraw = useCallback(() => {
    if (!effectiveRoom || effectiveRoom.result || effectiveRoom.status !== 'playing') return;
    const hasBot = effectiveRoom.players.some(p => p.isBot);

    if (hasBot) {
      const ev = evaluatePositionWithBestMove(effectiveRoom.fen, 2);
      const botPlayer = effectiveRoom.players.find(p => p.isBot);
      const botSign = botPlayer?.side === 'w' ? 1 : -1;
      const botAdvantage = botSign * ev.score;
      const accepts = (effectiveRoom.moves.length >= 6 && botAdvantage <= 45) || botAdvantage <= -90;

      if (!accepts) {
        notify('Бот отклонил предложение ничьей — позиция в его пользу');
        return;
      }
      sendWs({ type: 'offer_draw' });
      notify('Бот принял предложение ничьей');
      return;
    }

    setDrawOfferedByMe(true);
    sendWs({ type: 'offer_draw' });
    notify('Предложение ничьей отправлено сопернику');
  }, [effectiveRoom, notify]);

  const handleRespondDraw = useCallback((accept: boolean) => {
    setIncomingDrawOffer(null);
    sendWs({ type: 'respond_draw', accept });
  }, []);

  const handleStartGame = useCallback(() => {
    if (!effectiveRoom || effectiveRoom.result) return;
    playClick();
    sendWs({ type: 'start_game' });
  }, [effectiveRoom]);

  const handleRematch = useCallback(() => {
    if (!effectiveRoom || !effectiveRoom.result) return;
    if (gameOverTimerRef.current) {
      clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
    clearPendingMove();
    setConfirmResign(false);
    setIncomingDrawOffer(null);
    setDrawOfferedByMe(false);

    const requiredHumans = effectiveRoom.players.filter(p => !p.isBot && p.side);
    const existingVotes = new Set(effectiveRoom.rematchVotes || []);
    if (effectiveRoom.myPlayerId) existingVotes.add(effectiveRoom.myPlayerId);
    const willStartImmediately = requiredHumans.length <= 1 || requiredHumans.every(p => existingVotes.has(p.id));

    sendWs({ type: 'rematch' });
    if (willStartImmediately) {
      setShowGameOverModal(false);
      setReviewIndex(-1);
      setArrows([]);
      setRemoteTactic(null);
      notify('Все игроки подтвердили — реванш начался!');
    } else {
      notify('Вы подтвердили реванш — ожидаем остальных игроков');
    }
  }, [effectiveRoom, notify, clearPendingMove]);

  const handleCancelRematch = useCallback(() => {
    if (!effectiveRoom || !effectiveRoom.result) return;
    sendWs({ type: 'cancel_rematch' });
    notify('Подтверждение реванша отменено');
  }, [effectiveRoom, notify]);

  const handleJoinRoom = useCallback((rawCode?: string) => {
    const code = (rawCode ?? joinCode).trim().toUpperCase();
    if (!code) {
      notify('Введите код комнаты', true);
      return;
    }
    if (code.length < 6) {
      notify('Код должен содержать 6 символов', true);
      return;
    }
    manualLeaveRef.current = false;
    clearPendingMove();
    notify(`Подключаемся к ${code}…`);
    sendWs({ type: 'join_room', roomId: code, elo: eloRecord.elo });
  }, [joinCode, notify, clearPendingMove, eloRecord.elo]);

  const handleLeaveRoom = useCallback(() => {
    manualLeaveRef.current = true;
    clearPendingMove();
    setShowGameOverModal(false);
    setConfirmResign(false);
    setIncomingDrawOffer(null);
    setDrawOfferedByMe(false);
    sendWs({ type: 'leave_room' });
    setRoom(null);
    setArrows([]);
    roomIdRef.current = null;
    clearSavedRoom();
    setRoomInUrl(null);
  }, [clearPendingMove]);

  const handleReconnectServer = useCallback(() => {
    manualLeaveRef.current = false;
    notify('Переподключаемся к Live-серверу…');
    reconnectWsNow()
      .then(() => notify('Live-сервер подключён'))
      .catch(() => notify('Не удалось подключиться к Live-серверу', true));
  }, [notify]);

  const handleMove = useCallback((from: string, to: string, promotion?: string): boolean => {
    if (!room || room.status !== 'playing' || room.result) return false;
    if (reviewIndex >= 0 || movePending) return false;
    const active = activePlayerOf(room);
    if (!active || active.id !== room.myPlayerId) return false;
    if (mySide && room.fen.split(' ')[1] !== mySide) return false;

    setConfirmResign(false);
    setDrawOfferedByMe(false);

    // Validate legality locally first without mutating room state (prevents any desync!)
    try {
      const probe = new Chess(room.fen);
      const mv = probe.move({ from, to, promotion: promotion || 'q' });
      if (!mv) return false;
    } catch {
      return false;
    }

    const sent = sendWs({
      type: 'make_move',
      from,
      to,
      promotion,
      roomCode: room.code,
      playerId: room.myPlayerId || undefined,
    });
    if (!sent) return false;

    // Lock board briefly until authoritative server confirms move_made; auto-sync if network hiccups
    setMovePending(true);
    setArrows([]);
    if (pendingMoveTimerRef.current) clearTimeout(pendingMoveTimerRef.current);
    pendingMoveTimerRef.current = setTimeout(() => {
      pendingMoveTimerRef.current = null;
      setMovePending(false);
      const cur = latestRoomRef.current;
      sendWs({
        type: 'sync_room',
        roomCode: cur?.code,
        playerId: cur?.myPlayerId || undefined,
      });
    }, 1800);
    return true;
  }, [room, reviewIndex, movePending, mySide]);

  const handlePlayWithBot = useCallback((difficulty: BotDifficulty = prefs.botDifficulty) => {
    setShowGameOverModal(false);
    if (room && room.mode === '1v1' && room.players.length <= 1) {
      sendWs({ type: 'enable_bot', difficulty });
      return;
    }
    // Create a fresh Live 1v1 room with bot seamlessly
    handleCreateRoom('1v1', '10+5', authDisplayName, prefs.defaultSide, difficulty);
  }, [room, prefs.botDifficulty, prefs.defaultSide, authDisplayName, handleCreateRoom]);

  const handleAssignPlayers = useCallback((assignments: { playerId: string; side: PieceColor; seat: number }[]) => {
    sendWs({ type: 'assign_players', assignments });
  }, []);

  const handleChatSend = useCallback((text: string, teamChat: boolean) => {
    sendWs({ type: 'chat_message', text, teamChat });
  }, []);

  const arrowsRef = useRef<Arrow[]>([]);
  arrowsRef.current = arrows;

  const handleArrowDraw = useCallback((
    from: string,
    to: string,
    color?: string,
    shape?: 'straight' | 'knight',
  ) => {
    const teamId = mySide === 'b' ? 1 : 0;
    const resolvedColor = color || '#3B82F6';
    const removed = arrowsRef.current.some(a => a.from === from && a.to === to);
    setArrows(prev => (
      removed
        ? prev.filter(a => !(a.from === from && a.to === to))
        : [...prev.filter(a => !(a.from === from && a.to === to)), { from, to, color: resolvedColor, teamId, shape }]
    ));
    if (room) {
      sendWs({
        type: 'draw_arrow',
        from,
        to,
        color: resolvedColor,
        shape,
        remove: removed,
      });
    }
  }, [mySide, room]);

  const handleClearArrows = useCallback(() => {
    setArrows([]);
    if (room) {
      sendWs({ type: 'clear_arrows' });
    }
  }, [room]);

  const handleCalcTacticChange = useCallback((tactic: {
    active: boolean;
    fen: string | null;
    moves: TacticMove[];
    lastMove: { from: string; to: string } | null;
  }) => {
    if (!room) return;
    sendWs({
      type: 'team_tactic',
      active: tactic.active,
      fen: tactic.fen,
      moves: tactic.moves,
      lastMove: tactic.lastMove,
    });
  }, [room]);

  const handleUsernameUpdated = useCallback((newName: string) => {
    setAuthUsername(newName);
    setProfile(prev => {
      const next = { ...prev, name: newName };
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
    sendWs({ type: 'update_profile', name: newName, elo: eloRecordRef.current.elo });
  }, []);

  useEffect(() => {
    if (prefs.theme === 'light') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = prefs.theme;
    }
  }, [prefs.theme]);

  const copyInvite = useCallback(() => {
    if (!effectiveRoom) return;
    const link = buildInviteLink(effectiveRoom.code);
    navigator.clipboard.writeText(link)
      .then(() => notify('Ссылка-приглашение скопирована'))
      .catch(() => notify(link));
  }, [effectiveRoom, notify]);

  // -------------------------------------------------------------------------
  // Derived board / player display
  // -------------------------------------------------------------------------
  const boardGame = useMemo(() => {
    try { return new Chess(displayedFen); }
    catch { return new Chess(); }
  }, [displayedFen]);

  // Opening detection needs SAN/UCI history, not just a FEN snapshot.
  const openingGame = useMemo(() => {
    const replay = new Chess(effectiveRoom?.initialFen || undefined);
    for (const move of effectiveRoom?.moves || []) {
      try {
        replay.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
      } catch { break; }
    }
    return replay;
  }, [effectiveRoom?.roomId, effectiveRoom?.initialFen, effectiveRoom?.moves]);

  const displayedMoveIdx = useMemo(() => {
    if (!effectiveRoom?.moves.length) return -1;
    return reviewIndex >= 0
      ? Math.min(reviewIndex, effectiveRoom.moves.length - 1)
      : effectiveRoom.moves.length - 1;
  }, [effectiveRoom?.moves, reviewIndex]);

  const lastMove = useMemo(() => {
    if (displayedMoveIdx < 0 || !effectiveRoom) return null;
    const m = effectiveRoom.moves[displayedMoveIdx];
    return m ? { from: m.from, to: m.to } : null;
  }, [effectiveRoom?.moves, displayedMoveIdx]);

  const lastMoveBadge = useMemo(() => {
    if (displayedMoveIdx < 0) return null;
    const rec = analyzedMoves[displayedMoveIdx];
    if (!rec?.classification) return null;
    return { sq: rec.to, classification: rec.classification };
  }, [analyzedMoves, displayedMoveIdx]);

  // Live snapshot of the current game so the user can ALWAYS inspect it in History/Replay!
  const currentGamePreview: ArchivedGame | null = useMemo(() => {
    if (!effectiveRoom || effectiveRoom.moves.length === 0) return null;
    const whiteWon = effectiveRoom.result === 'white_wins';
    const outcome: 'win' | 'loss' | 'draw' = !effectiveRoom.result || effectiveRoom.result === 'draw'
      ? 'draw'
      : (whiteWon ? (mySide === 'b' ? 'loss' : 'win') : (mySide === 'w' ? 'loss' : 'win'));
    return {
      id: `live-${effectiveRoom.roomId}`,
      date: new Date().toISOString().slice(0, 10),
      mode: effectiveRoom.mode,
      players: effectiveRoom.players.map(p => p.name),
      result: outcome,
      pgn: pgnFromMoves(effectiveRoom.moves),
      initialFen: effectiveRoom.initialFen,
      moves: analyzedMoves,
      accuracy: {},
    };
  }, [effectiveRoom, analyzedMoves, mySide]);

  const capturedInfo = useMemo(
    () => computeCapturedInfo(effectiveRoom?.moves || [], displayedMoveIdx, boardGame, effectiveRoom?.initialFen),
    [effectiveRoom?.moves, displayedMoveIdx, boardGame, effectiveRoom?.initialFen],
  );

  const activePlayer = activePlayerOf(effectiveRoom);
  const playerColor: PieceColor = mySide || 'w';
  const manualBoardOrientation: PieceColor = boardFlipped ? (playerColor === 'w' ? 'b' : 'w') : playerColor;
  const boardOrientation: PieceColor = chaosFlipActive
    ? (manualBoardOrientation === 'w' ? 'b' : 'w')
    : manualBoardOrientation;
  const bottomSide: PieceColor = playerColor;
  const topSide: PieceColor = playerColor === 'w' ? 'b' : 'w';
  const is2v2 = effectiveRoom?.mode === '2v2';

  const sideSlots = (side: PieceColor): (Player | null)[] => {
    const count = is2v2 ? 2 : 1;
    const list = (effectiveRoom?.players || [])
      .filter(p => p.side === side)
      .sort((a, b) => a.seat - b.seat)
      .map(p => {
        if (p.id === effectiveRoom?.myPlayerId) {
          return { ...p, elo: eloRecord.elo, title: p.title ?? selfTitle };
        }
        const ov = !p.isBot ? findPlayerOverride(p.name) : null;
        return ov
          ? { ...p, elo: typeof p.elo === 'number' ? p.elo : ov.elo, title: p.title ?? ov.title }
          : p;
      });
    const slots: (Player | null)[] = [];
    for (let i = 0; i < count; i++) slots.push(list[i] || null);
    return slots;
  };

  const topSlots = sideSlots(topSide);
  const bottomSlots = sideSlots(bottomSide);

  const canMove = Boolean(
    effectiveRoom &&
    effectiveRoom.status === 'playing' &&
    !effectiveRoom.result &&
    reviewIndex === -1 &&
    !movePending &&
    activePlayer &&
    activePlayer.id === effectiveRoom.myPlayerId &&
    (!mySide || boardGame.turn() === mySide),
  );

  const isGameActive = Boolean(
    effectiveRoom &&
    effectiveRoom.status === 'playing' &&
    !effectiveRoom.result,
  );

  // Lobby gathering & explicit «Начать партию» readiness
  const hasWhitePlayer = Boolean(effectiveRoom?.players.some(p => p.side === 'w'));
  const hasBlackPlayer = Boolean(effectiveRoom?.players.some(p => p.side === 'b'));
  const chaosConsentReady = useMemo(() => {
    const ch = effectiveRoom?.chaos;
    if (!ch?.enabled) return true;
    const humans = (effectiveRoom?.players || []).filter(p => !p.isBot);
    const accepted = new Set(ch.acceptedBy || []);
    return humans.length > 0 && humans.every(p => accepted.has(p.id));
  }, [effectiveRoom?.chaos, effectiveRoom?.players]);
  const canStartMatch = Boolean(
    effectiveRoom &&
    effectiveRoom.status === 'waiting' &&
    !effectiveRoom.result &&
    hasWhitePlayer &&
    hasBlackPlayer &&
    chaosConsentReady,
  );
  const expectedSeats = is2v2 ? 4 : 2;
  const seatedCount = (effectiveRoom?.players || []).filter(p => p.side).length;

  // All-player rematch confirmation tracking (every seated human must confirm)
  const rematchVoters = useMemo(
    () => (effectiveRoom?.players || []).filter(p => !p.isBot && p.side),
    [effectiveRoom?.players],
  );
  const rematchVoteSet = useMemo(
    () => new Set(effectiveRoom?.rematchVotes || []),
    [effectiveRoom?.rematchVotes],
  );
  const rematchConfirmedCount = rematchVoters.filter(p => rematchVoteSet.has(p.id)).length;
  const rematchTotalRequired = rematchVoters.length;
  const myRematchConfirmed = Boolean(effectiveRoom?.myPlayerId && rematchVoteSet.has(effectiveRoom.myPlayerId));
  const otherRematchPending = rematchTotalRequired > 1 && rematchConfirmedCount > 0 && !myRematchConfirmed;

  // Strictly per-user local admin coach overlay arrows (NEVER enabled when !isGlobalAdmin)
  const isTeammateTurn = Boolean(
    is2v2 &&
    isGameActive &&
    mySide &&
    boardGame.turn() === mySide &&
    activePlayer &&
    activePlayer.id !== effectiveRoom?.myPlayerId,
  );
  const isOpponentTurn = Boolean(
    isGameActive &&
    mySide &&
    boardGame.turn() !== mySide,
  );

  const adminOverlayArrows: AdminOverlayArrow[] = useMemo(() => {
    if (!isGlobalAdmin || !adminBoardOverlay || appMode !== 'play' || reviewIndex !== -1) {
      return [];
    }
    if (!adminLiveHint || adminLiveHint.fen !== evalTargetFen) return [];
    const list: AdminOverlayArrow[] = [];
    const best = adminLiveHint.eval.bestMove;
    if (best && best.length >= 4) {
      list.push({
        from: best.slice(0, 2),
        to: best.slice(2, 4),
        rank: 1,
        san: adminLiveHint.eval.bestMoveSan,
      });
    }
    const second = adminLiveHint.eval.secondBestMove;
    if (second && second.length >= 4 && second.slice(0, 4) !== best?.slice(0, 4)) {
      list.push({
        from: second.slice(0, 2),
        to: second.slice(2, 4),
        rank: 2,
        san: adminLiveHint.eval.secondBestMoveSan,
      });
    }
    return list;
  }, [isGlobalAdmin, adminBoardOverlay, appMode, reviewIndex, adminLiveHint, evalTargetFen]);

  const adminOverlayCanRelay = Boolean(
    isGlobalAdmin && adminBoardOverlay && isTeammateTurn && adminOverlayArrows.length > 0,
  );

  // Relay dashed local admin arrow to teammate as an ORDINARY manual team arrow (zero engine metadata!)
  const handleAdminRelayArrow = useCallback((from: string, to: string) => {
    if (!isGlobalAdmin || !adminBoardOverlay || !isTeammateTurn) return;
    handleArrowDraw(from, to, '#3B82F6', 'straight');
    notify('Командная стрелка отправлена напарнику');
  }, [isGlobalAdmin, adminBoardOverlay, isTeammateTurn, handleArrowDraw, notify]);

  // Hotkey `T` in 2v2 during teammate's turn — strictly active ONLY for verified global admins!
  useEffect(() => {
    if (!adminOverlayCanRelay) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key.toLowerCase() === 't' || e.key.toLowerCase() === 'е') {
        const primary = adminOverlayArrows[0];
        if (!primary) return;
        e.preventDefault();
        handleAdminRelayArrow(primary.from, primary.to);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [adminOverlayCanRelay, adminOverlayArrows, handleAdminRelayArrow]);

  // Admin player management: update manual Elo & decorative Title (persisted + synced over WS)
  const handleAdminUpdatePlayer = useCallback(
    (target: { playerId?: string; name: string; elo?: number; title?: string | null }) => {
      if (!isGlobalAdmin) return;
      savePlayerOverride(target.name, { elo: target.elo, title: target.title });

      const cleanTarget = target.name.trim().toLowerCase();
      const myNameLower = (authDisplayName || profile.name).trim().toLowerCase();
      const isSelf = Boolean(
        (target.playerId && room?.myPlayerId && target.playerId === room.myPlayerId) ||
        (cleanTarget && cleanTarget === myNameLower),
      );

      if (isSelf) {
        if (typeof target.elo === 'number' && Number.isFinite(target.elo)) {
          const safeElo = Math.max(100, Math.min(4000, Math.round(target.elo)));
          setEloStore(prev => {
            const curr = prev[activeRatingCategory] || prev.rapid;
            const updated: EloStore = {
              ...prev,
              [activeRatingCategory]: {
                ...curr,
                elo: safeElo,
                peakElo: Math.max(curr.peakElo, safeElo),
              },
            };
            saveEloStore(updated);
            return updated;
          });
        }
        if (target.title !== undefined) {
          saveSelfTitle(target.title);
          setSelfTitle(target.title);
        }
        if (isWsConnected()) {
          sendWs({
            type: 'update_profile',
            ...(typeof target.elo === 'number' ? { elo: target.elo } : {}),
            ...(target.title !== undefined ? { title: target.title } : {}),
          });
        }
      }

      if (target.playerId) {
        if (isWsConnected()) {
          sendWs({
            type: 'admin_update_player',
            targetPlayerId: target.playerId,
            ...(typeof target.elo === 'number' ? { elo: target.elo } : {}),
            ...(target.title !== undefined ? { title: target.title } : {}),
          });
        }
        setRoom(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            players: prev.players.map(p => (
              p.id === target.playerId
                ? {
                    ...p,
                    elo: typeof target.elo === 'number' ? target.elo : p.elo,
                    title: target.title !== undefined ? target.title : p.title,
                  }
                : p
            )),
          };
        });
      }
    },
    [isGlobalAdmin, authDisplayName, profile.name, room?.myPlayerId, activeRatingCategory],
  );

  // Admin-only automatic move execution with human-like 10–20s thinking delay (strictly verified global admins!)
  const handleMoveRef = useRef(handleMove);
  handleMoveRef.current = handleMove;

  useEffect(() => {
    adminAutoPlayNowRef.current = null;
    if (
      !isGlobalAdmin ||
      !adminAutoMove ||
      appMode !== 'play' ||
      !canMove ||
      !effectiveRoom ||
      effectiveRoom.status !== 'playing' ||
      effectiveRoom.result
    ) {
      setAdminAutoCountdown(null);
      return;
    }

    let cancelled = false;
    let executed = false;
    const targetFen = effectiveRoom.fen;
    const minSec = Math.max(1, Math.min(120, adminAutoMoveMinSec));
    const maxSec = Math.max(minSec, Math.min(120, adminAutoMoveMaxSec));

    // Human-like bell-curved thinking time inside [minSec, maxSec] (default 10–20s),
    // with low-clock protection so the admin does not flag in extreme time trouble.
    const bell = (Math.random() + Math.random()) / 2;
    let delaySec = minSec + bell * (maxSec - minSec);
    const myTimerSec = mySide ? (effectiveRoom.timers[mySide === 'w' ? 0 : 1] ?? 600) : 600;
    if (myTimerSec > 0 && myTimerSec < minSec + 4) {
      delaySec = Math.max(1.2, Math.min(delaySec, myTimerSec * 0.35));
    }
    const delayMs = Math.round(delaySec * 1000);
    const deadline = Date.now() + delayMs;
    setAdminAutoCountdown(Math.max(1, Math.ceil(delayMs / 1000)));

    let readyMove: { from: string; to: string; promotion?: string } | null = null;
    let wantImmediate = false;

    const executeMove = (mv: { from: string; to: string; promotion?: string }) => {
      if (cancelled || executed) return;
      const latest = latestRoomRef.current;
      if (!latest || latest.result || latest.status !== 'playing' || latest.fen !== targetFen) return;
      executed = true;
      setAdminAutoCountdown(null);
      handleMoveRef.current(mv.from, mv.to, mv.promotion);
    };

    // Compute ~4000 ELO move with Stockfish 19 NNUE WASM while the 10–20s thinking timer runs
    const movePromise = analyzeAdminStockfish4000(targetFen, { depth: 20, movetimeMs: 2500, multiPv: 1 })
      .then(async (sf) => {
        if (sf.bestMove && sf.bestMove.length >= 4) {
          return {
            from: sf.bestMove.slice(0, 2),
            to: sf.bestMove.slice(2, 4),
            promotion: sf.bestMove.length > 4 ? sf.bestMove[4] : undefined,
          };
        }
        const fallback = await chooseBotMoveAsync(targetFen, 'master');
        return fallback ? { from: fallback.from, to: fallback.to, promotion: fallback.promotion } : null;
      })
      .catch(async () => {
        const fallback = await chooseBotMoveAsync(targetFen, 'master');
        return fallback ? { from: fallback.from, to: fallback.to, promotion: fallback.promotion } : null;
      });

    movePromise.then((mv) => {
      if (cancelled || !mv) return;
      readyMove = mv;
      if (wantImmediate || Date.now() >= deadline) {
        executeMove(mv);
      }
    });

    const playTimer = setTimeout(() => {
      if (cancelled) return;
      wantImmediate = true;
      if (readyMove) {
        executeMove(readyMove);
      }
    }, delayMs);

    const tickInterval = setInterval(() => {
      if (cancelled || executed) return;
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setAdminAutoCountdown(rem > 0 ? rem : 1);
    }, 250);

    adminAutoPlayNowRef.current = () => {
      if (cancelled || executed) return;
      wantImmediate = true;
      clearTimeout(playTimer);
      if (readyMove) executeMove(readyMove);
    };

    return () => {
      cancelled = true;
      adminAutoPlayNowRef.current = null;
      clearTimeout(playTimer);
      clearInterval(tickInterval);
      setAdminAutoCountdown(null);
    };
  }, [
    isGlobalAdmin,
    adminAutoMove,
    adminAutoMoveMinSec,
    adminAutoMoveMaxSec,
    appMode,
    canMove,
    effectiveRoom?.roomId,
    effectiveRoom?.fen,
    effectiveRoom?.status,
    effectiveRoom?.result,
    mySide,
  ]);

  // Trigger beautiful start-of-game animation whenever a fresh game starts (bot, online join, or rematch)
  const [gameIntroKey, setGameIntroKey] = useState<string | null>(null);
  const introSeqRef = useRef(0);
  const wasFreshPlayingRef = useRef(false);
  const lastIntroRoomSigRef = useRef<string | null>(null);
  useEffect(() => {
    const isFreshPlaying = Boolean(
      effectiveRoom &&
      effectiveRoom.status === 'playing' &&
      !effectiveRoom.result &&
      effectiveRoom.moves.length === 0,
    );
    if (!isFreshPlaying || !effectiveRoom) {
      wasFreshPlayingRef.current = false;
      return;
    }
    const sig = `${effectiveRoom.roomId}:${effectiveRoom.players.map(p => `${p.id}:${p.side}`).sort().join('|')}`;
    if (!wasFreshPlayingRef.current || lastIntroRoomSigRef.current !== sig) {
      wasFreshPlayingRef.current = true;
      lastIntroRoomSigRef.current = sig;
      introSeqRef.current += 1;
      setGameIntroKey(`${sig}#${introSeqRef.current}`);
    }
  }, [effectiveRoom?.roomId, effectiveRoom?.status, effectiveRoom?.result, effectiveRoom?.moves.length, effectiveRoom?.players]);

  const introBanner = useMemo(() => {
    if (!effectiveRoom || effectiveRoom.status !== 'playing') return null;
    const whitePlayers = effectiveRoom.players.filter(p => p.side === 'w').sort((a, b) => a.seat - b.seat);
    const blackPlayers = effectiveRoom.players.filter(p => p.side === 'b').sort((a, b) => a.seat - b.seat);
    const formatSideElo = (list: Player[]): number | string | undefined => {
      if (list.length === 0) return undefined;
      const elos = list
        .map(p => (p.id === effectiveRoom.myPlayerId ? eloRecord.elo : p.elo))
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        .map(v => Math.round(v));
      if (elos.length === 0) return undefined;
      return elos.length > 1 ? elos.join('/') : elos[0];
    };
    return {
      whiteName: whitePlayers.map(p => p.name).join(' & ') || 'Белые',
      blackName: blackPlayers.map(p => p.name).join(' & ') || 'Чёрные',
      whiteElo: formatSideElo(whitePlayers),
      blackElo: formatSideElo(blackPlayers),
      timeControl: effectiveRoom.timeControl,
      mySide,
    };
  }, [effectiveRoom, eloRecord.elo, mySide]);

  const waitingMode = !effectiveRoom || effectiveRoom.status === 'waiting';
  const activeTeamText = activePlayer && is2v2
    ? (activePlayer.side === 'w' ? 'Команда Белых' : 'Команда Чёрных')
    : null;

  const myOutcome: 'win' | 'loss' | 'draw' | null = useMemo(() => {
    if (!effectiveRoom?.result) return null;
    if (effectiveRoom.result === 'draw' || effectiveRoom.result === 'aborted') return 'draw';
    const whiteWon = effectiveRoom.result === 'white_wins';
    if (!mySide) return 'win';
    return (whiteWon && mySide === 'w') || (!whiteWon && mySide === 'b') ? 'win' : 'loss';
  }, [effectiveRoom?.result, mySide]);

  const hasTeammate = Boolean(
    is2v2 &&
    mySide &&
    effectiveRoom &&
    effectiveRoom.players.some(p => p.side === mySide && p.id !== effectiveRoom.myPlayerId),
  );

  const gameEndFx: BoardGameEndFx | null = useMemo(() => {
    if (!effectiveRoom?.result || !myOutcome) return null;
    return {
      key: `${effectiveRoom.roomId}:${effectiveRoom.moves.length}:${effectiveRoom.result}`,
      outcome: myOutcome,
      result: effectiveRoom.result,
      reason: effectiveRoom.reason,
    };
  }, [effectiveRoom?.roomId, effectiveRoom?.moves.length, effectiveRoom?.result, effectiveRoom?.reason, myOutcome]);

  const resultHeadline = effectiveRoom?.result === 'aborted'
    ? 'Партия отменена'
    : effectiveRoom?.result === 'white_wins'
      ? (myOutcome === 'win' ? 'Победа! Белые выиграли' : 'Поражение — белые победили')
      : effectiveRoom?.result === 'black_wins'
        ? (myOutcome === 'win' ? 'Победа! Чёрные выиграли' : 'Поражение — чёрные победили')
        : effectiveRoom?.result === 'draw'
          ? 'Ничья!'
          : null;

  // Mandatory Supabase registration / login gate before entering the Live chess app
  if (!authReady) {
    return (
      <div className="auth-gate-screen">
        <div className="auth-gate-loading">
          <SvgIcon name="crown" size={32} />
          <span>EvalChess…</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <Auth required />;
  }

  return (
    <div className="app">
      <div className="top-bar">
        <div className="top-bar__left">
          <button
            type="button"
            className="top-bar__logo"
            onClick={() => setAppMode('play')}
            title="EvalChess — главная"
          >
            <span className="top-bar__avatar" aria-hidden="true">
              <SvgIcon name="crown" size={18} />
            </span>
            <span>EvalChess</span>
          </button>
          <button
            type="button"
            className={`top-bar__version-pill ${hasMinorUpdateBadge ? 'is-unread' : ''}`}
            onClick={() => {
              setShowChangelogModal(true);
              setHasMinorUpdateBadge(false);
              markVersionSeen(remoteVersion?.version || CURRENT_APP_VERSION);
            }}
            title="История обновлений EvalChess"
          >
            <span>{CURRENT_VERSION_SHORT} • Что нового</span>
            {hasMinorUpdateBadge && <span className="top-bar__version-dot" aria-label="Есть обновление" />}
          </button>
        </div>

        <div className="top-bar__center">
          <div
            className="top-bar__elo"
            title={`${RATING_CATEGORY_LABELS[activeRatingCategory]} · Сыграно партий: ${eloRecord.games}`}
          >
            ELO {eloRecord.elo}
          </div>
        </div>

        <div className="top-bar__actions">
          <Suspense fallback={<span className="btn-ghost top-bar__action-btn">Профиль</span>}>
            <AccountControls
              user={authUser}
              username={authDisplayName}
              elo={eloRecord.elo}
              isAdmin={isGlobalAdmin}
              onOpenAdmin={openAdminPanel}
              onUsernameUpdated={handleUsernameUpdated}
            />
          </Suspense>
          <button
            type="button"
            className="btn-ghost top-bar__action-btn"
            onClick={() => setShowSettingsModal(true)}
            title="Настройки, темы и новая партия"
          >
            <SvgIcon name="settings" size={16} />
            <span>Настройки</span>
          </button>
        </div>
      </div>

      {showAdminPanel && (
        <Suspense fallback={null}>
          <AdminPanel
            currentFen={displayedFen}
            onClose={() => setShowAdminPanel(false)}
            onAccessChanged={handleAdminAccessChanged}
            autoHintsEnabled={adminAutoHints}
            onAutoHintsChange={setAdminAutoHints}
            boardOverlayEnabled={adminBoardOverlay}
            onBoardOverlayChange={handleAdminBoardOverlayChange}
            autoMoveEnabled={adminAutoMove}
            onAutoMoveChange={setAdminAutoMove}
            autoMoveMinSec={adminAutoMoveMinSec}
            autoMoveMaxSec={adminAutoMoveMaxSec}
            onAutoMoveDelayChange={handleAdminAutoDelayChange}
            roomPlayers={effectiveRoom?.players || []}
            myPlayerName={authDisplayName || profile.name}
            myPlayerElo={eloRecord.elo}
            myPlayerTitle={selfTitle}
            onAdminUpdatePlayer={handleAdminUpdatePlayer}
          />
        </Suspense>
      )}

      {appMode === 'puzzles' && <Puzzles onClose={() => setAppMode('play')} />}
      {appMode === 'trainer' && <Trainer onClose={() => setAppMode('play')} />}

      {appMode === 'history' && (
        <GameArchive
          games={archives}
          onGameClick={setReplayGame}
          onCreateRoom={() => setShowCreateModal(true)}
          currentGamePreview={currentGamePreview}
          fullPage
          onBackToPlay={() => setAppMode('play')}
        />
      )}

      {appMode === 'play' && (
        <>
          <div className="game-layout">
            <div className="game-area">
              <div className="board-stack">
                <PlayerCard
                  slots={topSlots}
                  side={topSide}
                  activePlayerId={activePlayer?.id ?? null}
                  isPlaying={effectiveRoom?.status === 'playing'}
                  timer={effectiveRoom?.timers[topSide === 'w' ? 0 : 1] ?? 600}
                  position="top"
                  myPlayerId={effectiveRoom?.myPlayerId}
                  isThinking={Boolean(botThinking && topSlots.some(s => s?.isBot && activePlayer?.id === s.id))}
                  capturedPieces={topSide === 'w' ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack}
                  capturedColor={topSide === 'w' ? 'b' : 'w'}
                  materialAdvantage={topSide === 'w' ? capturedInfo.whiteAdvantage : capturedInfo.blackAdvantage}
                />

                <div className="board-area">
                  <ChessBoard
                    game={boardGame}
                    onMove={handleMove}
                    disabled={!canMove}
                    arrows={arrows}
                    onArrowDraw={handleArrowDraw}
                    onClearArrows={handleClearArrows}
                    playerColor={playerColor}
                    orientation={boardOrientation}
                    lastMove={lastMove}
                    moveBadge={lastMoveBadge}
                    coordinates={prefs.showCoordinates}
                    animations={prefs.animations}
                    allowCalcMode={Boolean(effectiveRoom && reviewIndex === -1)}
                    hasTeammate={hasTeammate}
                    onPreviewFenChange={setCalcPreviewFen}
                    onCalcTacticChange={handleCalcTacticChange}
                    remoteTactic={remoteTactic}
                    onDismissRemoteTactic={() => setRemoteTactic(null)}
                    introKey={gameIntroKey}
                    introBanner={introBanner}
                    gameEndFx={gameEndFx}
                    chaosFlip={chaosFlipActive}
                    chaosFlipExit={chaosFlipExit}
                    fogOfWar={chaosFogActive && reviewIndex === -1}
                    fogColor={mySide || undefined}
                    invertSquares={chaosInvertActive && reviewIndex === -1}
                    shakeSeq={chaos?.active?.shakeSeq || 0}
                    onIllegalMove={playIllegal}
                    adminOverlayArrows={adminOverlayArrows}
                    adminOverlayMode={is2v2 ? '2v2' : '1v1'}
                    adminOverlayDimmed={isOpponentTurn}
                    adminOverlayCanRelay={adminOverlayCanRelay}
                    onAdminRelayArrow={handleAdminRelayArrow}
                  />

                  {reviewIndex >= 0 && (
                    <div className="board-overlay-pill board-overlay-pill--review">
                      <span>Просмотр хода {reviewIndex + 1}</span>
                      <button className="btn btn--sm btn--secondary" onClick={() => setReviewIndex(-1)}>
                        Вернуться
                      </button>
                    </div>
                  )}

                  {canStartMatch && reviewIndex === -1 && (
                    <div className="board-overlay-pill board-overlay-pill--start">
                      <span>
                        Игроки собрались ({seatedCount}/{expectedSeats})
                      </span>
                      <button type="button" className="btn btn--sm btn--primary" onClick={handleStartGame}>
                        Начать партию
                      </button>
                    </div>
                  )}

                  {effectiveRoom?.result && !showGameOverModal && (
                    <div className="board-overlay-pill board-overlay-pill--result">
                      <strong>{resultHeadline}</strong>
                      {rematchTotalRequired > 1 ? (
                        myRematchConfirmed ? (
                          <>
                            <span className="rematch-pill-status">
                              Реванш: {rematchConfirmedCount}/{rematchTotalRequired}
                            </span>
                            <button type="button" className="btn btn--sm btn--ghost" onClick={handleCancelRematch}>
                              Отменить
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className={`btn btn--sm ${otherRematchPending ? 'btn--success' : 'btn--primary'}`}
                            onClick={handleRematch}
                          >
                            <SvgIcon name="rematch" size={14} />{' '}
                            {otherRematchPending
                              ? `Подтвердить реванш (${rematchConfirmedCount}/${rematchTotalRequired})`
                              : 'Реванш'}
                          </button>
                        )
                      ) : (
                        <button type="button" className="btn btn--sm btn--primary" onClick={handleRematch}>
                          <SvgIcon name="rematch" size={14} /> Реванш
                        </button>
                      )}
                      <button type="button" className="btn btn--sm btn--secondary" onClick={() => setShowGameOverModal(true)}>
                        Итог
                      </button>
                    </div>
                  )}

                  {botThinking && !effectiveRoom?.result && reviewIndex === -1 && (
                    <div className="board-overlay-pill board-overlay-pill--bot">
                      <SvgIcon name="bot" size={15} />
                      <span>Бот обдумывает ход…</span>
                    </div>
                  )}

                  {inactivityRemainingSec !== null &&
                    inactivityRemainingSec <= 15 &&
                    effectiveRoom?.status === 'playing' &&
                    !effectiveRoom.result &&
                    reviewIndex === -1 && (
                    <div className="board-overlay-pill board-overlay-pill--inactivity">
                      <SvgIcon name="clock" size={14} />
                      <span>
                        {activePlayer?.id === effectiveRoom.myPlayerId
                          ? `Бездействие ${inactivityRemainingSec}с — пошевелите мышкой`
                          : `Авто-отмена из-за бездействия через ${inactivityRemainingSec}с`}
                      </span>
                    </div>
                  )}
                </div>

                <PlayerCard
                  slots={bottomSlots}
                  side={bottomSide}
                  activePlayerId={activePlayer?.id ?? null}
                  isPlaying={effectiveRoom?.status === 'playing'}
                  timer={effectiveRoom?.timers[bottomSide === 'w' ? 0 : 1] ?? 600}
                  position="bottom"
                  myPlayerId={effectiveRoom?.myPlayerId}
                  isThinking={Boolean(botThinking && bottomSlots.some(s => s?.isBot && activePlayer?.id === s.id))}
                  capturedPieces={bottomSide === 'w' ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack}
                  capturedColor={bottomSide === 'w' ? 'b' : 'w'}
                  materialAdvantage={bottomSide === 'w' ? capturedInfo.whiteAdvantage : capturedInfo.blackAdvantage}
                />
              </div>

              <button
                type="button"
                className="btn btn--sm btn--secondary board-flip-button"
                onClick={() => setBoardFlipped(value => !value)}
                title={boardFlipped ? 'Вернуть исходную ориентацию доски' : 'Перевернуть доску'}
                aria-pressed={boardFlipped}
              >
                <SvgIcon name="flip" size={14} />
                {boardFlipped ? 'Исходная ориентация' : 'Перевернуть доску'}
              </button>

              {waitingMode && (
                <div className="waiting-banner">
                  {!effectiveRoom ? (
                    <>
                      <div className="waiting-banner__title">Вы не в комнате</div>
                      <div className="waiting-banner__desc">
                        Создайте новую партию, войдите по коду справа или выберите сложность бота.
                      </div>
                      <div className="waiting-banner__bots">
                        {BOT_DIFFICULTY_LIST.map(id => (
                          <button
                            key={id}
                            className={`btn btn--sm ${prefs.botDifficulty === id ? 'btn--primary' : 'btn--secondary'}`}
                            onClick={() => updatePrefs({ botDifficulty: id })}
                          >
                            {BOT_PRESETS[id].label} ({BOT_PRESETS[id].elo})
                          </button>
                        ))}
                      </div>
                      <div className="waiting-banner__actions">
                        <button className="btn btn--sm btn--primary" onClick={() => setShowCreateModal(true)}>
                          Создать партию
                        </button>
                        <button className="btn btn--sm btn--secondary" onClick={() => handlePlayWithBot(prefs.botDifficulty)}>
                          <SvgIcon name="bot" size={15} /> Играть с ботом ({BOT_PRESETS[prefs.botDifficulty].label})
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="waiting-banner__title">
                        <SvgIcon name="clock" size={17} />
                        <span>
                          {canStartMatch
                            ? `Игроки собрались (${seatedCount}/${expectedSeats}) — можно начинать!`
                            : is2v2
                              ? `Собираем игроков (${seatedCount}/4)`
                              : 'Ожидаем соперника'}
                        </span>
                      </div>
                      <div className="waiting-banner__desc">
                        {canStartMatch
                          ? (is2v2 && seatedCount < 4
                              ? 'Обе стороны уже заполнены. Можно подождать остальных игроков, распределить команды или нажать «Начать партию» прямо сейчас.'
                              : 'Все игроки на месте! Нажмите «Начать партию», когда будете готовы.')
                          : 'Отправьте ссылку-приглашение другу или начните партию против бота нужной сложности.'}
                      </div>
                      {!is2v2 && !canStartMatch && (
                        <div className="waiting-banner__bots">
                          {BOT_DIFFICULTY_LIST.map(id => (
                            <button
                              key={id}
                              className={`btn btn--sm ${prefs.botDifficulty === id ? 'btn--primary' : 'btn--secondary'}`}
                              onClick={() => updatePrefs({ botDifficulty: id })}
                            >
                              {BOT_PRESETS[id].label} ({BOT_PRESETS[id].elo})
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="waiting-banner__actions">
                        {canStartMatch && (
                          <button type="button" className="btn btn--sm btn--primary waiting-banner__start-btn" onClick={handleStartGame}>
                            Начать партию
                          </button>
                        )}
                        <button className={`btn btn--sm ${canStartMatch ? 'btn--secondary' : 'btn--primary'}`} onClick={copyInvite}>
                          <SvgIcon name="copy" size={14} /> Скопировать ссылку
                        </button>
                        {!is2v2 && !canStartMatch && (
                          <button className="btn btn--sm btn--secondary" onClick={() => handlePlayWithBot(prefs.botDifficulty)}>
                            <SvgIcon name="bot" size={15} /> Играть с ботом ({BOT_PRESETS[prefs.botDifficulty].label})
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="right-column">
              <div className="card">
                <div className="status-bar">
                  <button
                    type="button"
                    className="status-bar__live status-bar__live--btn"
                    onClick={() => setShowSettingsModal(true)}
                    title="Открыть настройки сервера синхронизации"
                  >
                    <span className={`status-bar__dot ${
                      wsStatus === 'connecting' ? 'status-bar__dot--wait'
                        : wsStatus !== 'connected' ? 'status-bar__dot--off'
                          : effectiveRoom?.status === 'waiting' ? 'status-bar__dot--wait' : ''
                    }`} />
                    <span className="status-bar__text">
                      {wsStatus === 'connected'
                        ? (effectiveRoom?.status === 'waiting' ? 'ОЖИДАНИЕ' : 'LIVE')
                        : 'ПОДКЛЮЧЕНИЕ…'}
                    </span>
                    <SvgIcon name="settings" size={13} className="status-bar__gear" />
                  </button>
                  <div className="status-bar__room" onClick={copyInvite} title="Скопировать ссылку-приглашение">
                    {effectiveRoom?.code || '…'}
                  </div>
                </div>

                {effectiveRoom && (
                  <ChaosModePanel
                    room={effectiveRoom}
                    now={chaosNow}
                    onAction={handleChaosAction}
                  />
                )}

                <OpeningIndicator game={openingGame} />

                {/* Incoming online Draw Offer banner */}
                {incomingDrawOffer && isGameActive && (
                  <div className="draw-offer-banner">
                    <div className="draw-offer-banner__text">
                      <SvgIcon name="handshake" size={16} />
                      <span><strong>{incomingDrawOffer.fromName}</strong> предлагает ничью</span>
                    </div>
                    <div className="draw-offer-banner__actions">
                      <button className="btn btn--sm btn--primary" onClick={() => handleRespondDraw(true)}>
                        Принять
                      </button>
                      <button className="btn btn--sm btn--secondary" onClick={() => handleRespondDraw(false)}>
                        Отклонить
                      </button>
                    </div>
                  </div>
                )}

                <div className="tabs">
                  <button
                    className={`tab ${rightTab === 'moves' ? 'tab--active' : ''}`}
                    onClick={() => setRightTab('moves')}
                  >Ходы</button>
                  <button
                    className={`tab ${rightTab === 'chat' ? 'tab--active' : ''}`}
                    onClick={() => setRightTab('chat')}
                  >
                    Чат {chatMessages.length > 0 && <span className="tab__count">{chatMessages.length}</span>}
                  </button>
                </div>

                {rightTab === 'moves' ? (
                  <MovesList
                    moves={analyzedMoves}
                    activeMoveIndex={reviewIndex}
                    onMoveClick={idx => setReviewIndex(prev => prev === idx ? -1 : idx)}
                  />
                ) : (
                  <ChatPanel
                    messages={chatMessages}
                    onSend={handleChatSend}
                    mySide={mySide}
                    teamEnabled={is2v2}
                  />
                )}

                {/* Game Action Bar: Offer Draw + Resign (during active game) / Rematch + Analyze (after finish) */}
                {isGameActive && (
                  <div className="game-controls-bar">
                    <button
                      type="button"
                      className="btn btn--sm btn--secondary game-controls-bar__btn"
                      onClick={handleOfferDraw}
                      disabled={drawOfferedByMe}
                    >
                      <SvgIcon name="handshake" size={15} />
                      <span>{drawOfferedByMe ? 'Ничья предложена…' : 'Предложить ничью'}</span>
                    </button>

                    {!confirmResign ? (
                      <button
                        type="button"
                        className="btn btn--sm btn--danger-outline game-controls-bar__btn"
                        onClick={() => setConfirmResign(true)}
                      >
                        <SvgIcon name="flag" size={15} />
                        <span>Сдаться</span>
                      </button>
                    ) : (
                      <div className="game-controls-bar__confirm">
                        <button
                          type="button"
                          className="btn btn--sm btn--danger"
                          onClick={handleResign}
                        >
                          Да, сдаться
                        </button>
                        <button
                          type="button"
                          className="btn btn--sm btn--secondary"
                          onClick={() => setConfirmResign(false)}
                        >
                          Отмена
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {effectiveRoom?.result && (
                  <div className="game-controls-bar">
                    <button
                      type="button"
                      className="btn btn--sm btn--primary game-controls-bar__btn"
                      onClick={handleRematch}
                    >
                      <SvgIcon name="rematch" size={15} />
                      <span>Реванш</span>
                    </button>
                    {currentGamePreview && (
                      <button
                        type="button"
                        className="btn btn--sm btn--secondary game-controls-bar__btn"
                        onClick={() => setReplayGame(lastArchivedGameRef.current || currentGamePreview)}
                      >
                        <SvgIcon name="analyze" size={15} />
                        <span>Разбор</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Best moves & auto-moves stay strictly hidden from regular players; verified global admin only. */}
                <EvalSection
                  eval={isGlobalAdmin
                    ? (adminLiveHint?.fen === evalTargetFen ? adminLiveHint.eval : null)
                    : evalState}
                  showBestMove={isGlobalAdmin && adminAutoHints && adminLiveHint?.fen === evalTargetFen}
                  autoHint={isGlobalAdmin && adminAutoHints}
                  isCalcPreview={Boolean(calcPreviewFen)}
                  adminAutoMove={isGlobalAdmin ? {
                    enabled: adminAutoMove,
                    onToggle: setAdminAutoMove,
                    minSec: adminAutoMoveMinSec,
                    maxSec: adminAutoMoveMaxSec,
                    countdownSec: adminAutoCountdown,
                    onPlayNow: () => adminAutoPlayNowRef.current?.(),
                  } : undefined}
                />

                {effectiveRoom?.mode === '2v2' && activeTeamText && (
                  <div className="team-activity">
                    <div className="team-activity__icon">
                      <SvgIcon name="chat" size={18} />
                    </div>
                    <div className="team-activity__text">
                      <strong>{activeTeamText}</strong> — думают вместе
                    </div>
                  </div>
                )}

                {effectiveRoom?.mode === '2v2' && isOnline && (
                  <TeamManager
                    players={effectiveRoom.players}
                    isAdmin={isAdmin}
                    onAssign={handleAssignPlayers}
                  />
                )}

                <div className="invite-widget">
                  <div className="invite-widget__title">
                    {isOnline ? 'Пригласить игроков' : 'Приглашение'}
                  </div>
                  <div className="invite-widget__code">
                    <div className="invite-widget__code-value">
                      {isOnline ? effectiveRoom?.code : '—'}
                    </div>
                    <button className="invite-widget__copy" onClick={copyInvite}>
                      Копировать ссылку
                    </button>
                  </div>
                  <div className="invite-join-row">
                    <input
                      className="invite-widget__input"
                      placeholder="Код комнаты"
                      value={joinCode}
                      onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 7))}
                      onKeyDown={e => e.key === 'Enter' && handleJoinRoom()}
                    />
                    <button className="invite-widget__copy" onClick={() => handleJoinRoom()} style={{ whiteSpace: 'nowrap' }}>
                      Войти
                    </button>
                  </div>
                  {effectiveRoom && (
                    <button className="invite-leave" onClick={handleLeaveRoom}>
                      Выйти из комнаты
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <GameArchive
            games={archives}
            onGameClick={setReplayGame}
            onCreateRoom={() => setShowCreateModal(true)}
            currentGamePreview={currentGamePreview}
          />
        </>
      )}

      {/* Centered Game Over Modal in the middle of the screen with celebratory / dramatic animations */}
      {showGameOverModal && effectiveRoom?.result && (
        <div className="modal-overlay game-over-overlay" onClick={() => setShowGameOverModal(false)}>
          <div
            className={`modal game-over-modal game-over-modal--${myOutcome || 'draw'}`}
            onClick={e => e.stopPropagation()}
          >
            {myOutcome === 'win' && prefs.animations && (
              <div className="game-over-confetti" aria-hidden="true">
                {Array.from({ length: 18 }).map((_, idx) => (
                  <span key={idx} className={`game-over-confetti__piece game-over-confetti__piece--${idx + 1}`} />
                ))}
              </div>
            )}
            <button
              className="modal__close game-over-modal__close"
              onClick={() => setShowGameOverModal(false)}
              aria-label="Закрыть"
            >
              <SvgIcon name="close" size={16} />
            </button>
            <div className={`game-over-modal__emblem-wrap game-over-modal__emblem-wrap--${myOutcome || 'draw'}`}>
              <span className="game-over-modal__rays" aria-hidden="true" />
              <span className="game-over-modal__ring" aria-hidden="true" />
              <div className={`game-over-modal__emblem game-over-modal__emblem--${myOutcome || 'draw'}`}>
                <SvgIcon
                  name={myOutcome === 'win' ? 'trophy' : myOutcome === 'loss' ? 'defeat' : 'draw-medal'}
                  size={48}
                />
              </div>
            </div>
            <h2 className="game-over-modal__title">{resultHeadline}</h2>
            <p className="game-over-modal__reason">{reasonToRussian(effectiveRoom.reason)}</p>

            <div className="game-over-modal__stats">
              <div className="game-over-modal__stat">
                <span className="game-over-modal__stat-label">
                  {lastEloOutcome
                    ? `Эло · ${RATING_CATEGORY_LABELS[lastEloOutcome.category]}`
                    : `Ваш ELO (${RATING_CATEGORY_LABELS[activeRatingCategory]})`}
                </span>
                <span className="game-over-modal__stat-value">
                  {lastEloOutcome ? (
                    <span
                      className={`game-over-elo ${
                        lastEloOutcome.delta > 0
                          ? 'game-over-elo--up'
                          : lastEloOutcome.delta < 0
                            ? 'game-over-elo--down'
                            : 'game-over-elo--flat'
                      }`}
                    >
                      {formatEloWithDelta(lastEloOutcome.newElo, lastEloOutcome.delta)}
                    </span>
                  ) : (
                    eloRecord.elo
                  )}
                </span>
              </div>
              <div className="game-over-modal__stat">
                <span className="game-over-modal__stat-label">Сделано ходов</span>
                <span className="game-over-modal__stat-value">
                  {Math.ceil(effectiveRoom.moves.length / 2)}
                </span>
              </div>
            </div>

            {rematchTotalRequired > 1 && rematchConfirmedCount > 0 && (
              <div className="rematch-votes-box" aria-live="polite">
                <div className="rematch-votes-box__title">
                  Подтверждение реванша ({rematchConfirmedCount}/{rematchTotalRequired})
                </div>
                <div className="rematch-votes-box__chips">
                  {rematchVoters.map(player => {
                    const ready = rematchVoteSet.has(player.id);
                    return (
                      <span
                        key={player.id}
                        className={`rematch-vote-chip ${ready ? 'is-ready' : 'is-waiting'}`}
                      >
                        <span aria-hidden="true">{ready ? '✓' : '…'}</span>
                        <span>{player.name}</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="game-over-modal__actions">
              {rematchTotalRequired > 1 ? (
                myRematchConfirmed ? (
                  <div className="game-over-rematch-wait-row">
                    <button
                      type="button"
                      className="btn btn--secondary game-over-modal__rematch"
                      disabled
                    >
                      <SvgIcon name="clock" size={16} /> Ожидаем игроков ({rematchConfirmedCount}/{rematchTotalRequired})
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost"
                      onClick={handleCancelRematch}
                    >
                      Отменить
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`btn ${otherRematchPending ? 'btn--success' : 'btn--primary'} game-over-modal__rematch`}
                    onClick={handleRematch}
                  >
                    <SvgIcon name="rematch" size={17} />{' '}
                    {otherRematchPending
                      ? `Подтвердить реванш (${rematchConfirmedCount}/${rematchTotalRequired})`
                      : 'Предложить реванш'}
                  </button>
                )
              ) : (
                <button type="button" className="btn btn--primary game-over-modal__rematch" onClick={handleRematch}>
                  <SvgIcon name="rematch" size={17} /> Реванш
                </button>
              )}
              <div className="game-over-modal__secondary-row">
                {(lastArchivedGameRef.current || currentGamePreview) && (
                  <button
                    className="btn btn--secondary"
                    onClick={() => {
                      setShowGameOverModal(false);
                      setReplayGame(lastArchivedGameRef.current || currentGamePreview);
                    }}
                  >
                    <SvgIcon name="analyze" size={15} /> Разбор партии
                  </button>
                )}
                <button
                  className="btn btn--secondary"
                  onClick={() => {
                    setShowGameOverModal(false);
                    setShowCreateModal(true);
                  }}
                >
                  Новая партия
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCreateModal && (
        <CreateRoomModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateRoom}
          profileName={authDisplayName || profile.name}
          defaultSide={prefs.defaultSide}
          defaultBotDifficulty={prefs.botDifficulty}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          onClose={() => setShowSettingsModal(false)}
          wsStatus={wsStatus}
          onReconnectServer={handleReconnectServer}
          eloRecord={eloRecord}
          showCoordinates={prefs.showCoordinates}
          onToggleCoordinates={v => updatePrefs({ showCoordinates: v })}
          animations={prefs.animations}
          onToggleAnimations={v => updatePrefs({ animations: v })}
          soundEnabled={soundsEnabled}
          onToggleSound={v => {
            setSoundsEnabledState(v);
            setSoundsEnabled(v);
            if (v) playClick();
          }}
          theme={prefs.theme}
          onChangeTheme={t => updatePrefs({ theme: t })}
          defaultSide={prefs.defaultSide}
          onChangeDefaultSide={s => updatePrefs({ defaultSide: s })}
          botDifficulty={prefs.botDifficulty}
          onChangeBotDifficulty={d => updatePrefs({ botDifficulty: d })}
          activeSection={appMode === 'history' ? 'archive' : appMode}
          onChangeSection={sec => setAppMode(sec === 'archive' ? 'history' : sec)}
          onNewGame={() => setShowCreateModal(true)}
        />
      )}

      {replayGame && <ReplayModal game={replayGame} onClose={() => setReplayGame(null)} />}

      {showChangelogModal && (
        <ChangelogModal
          onClose={() => setShowChangelogModal(false)}
          latestRemote={remoteVersion}
        />
      )}

      {majorUpdateBanner && !showChangelogModal && (
        <MajorUpdateBanner
          update={majorUpdateBanner}
          hasNewerBuild={compareVersions(majorUpdateBanner.version, CURRENT_APP_VERSION) > 0}
          onDismiss={() => {
            markVersionSeen(majorUpdateBanner.version);
            setMajorUpdateBanner(null);
            setHasMinorUpdateBadge(false);
          }}
          onReload={() => {
            markVersionSeen(majorUpdateBanner.version);
            window.location.reload();
          }}
        />
      )}

      {toast && (
        <div className={`toast ${toast.error ? 'toast--error' : ''}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
