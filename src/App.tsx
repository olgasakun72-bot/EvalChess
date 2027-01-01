import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './components/ChessBoard';
import PlayerCard from './components/PlayerCard';
import MovesList from './components/MovesList';
import EvalSection from './components/EvalSection';
import ChatPanel from './components/ChatPanel';
import GameArchive from './components/GameArchive';
import CreateRoomModal from './components/CreateRoomModal';
import SettingsModal from './components/SettingsModal';
import VisitorCounter from './components/VisitorCounter';
import ErrorBoundary from './components/ErrorBoundary';
import Puzzles from './components/Puzzles';
import Trainer from './components/Trainer';
import TeamManager from './components/TeamManager';
import ReplayModal from './components/ReplayModal';
import { chooseBotMove, evaluatePositionWithBestMove } from './lib/stockfish';
import { evaluatePlayedMove } from './lib/evaluation';
import {
  BOT_DIFFICULTY_LIST,
  BOT_PRESETS,
  DEFAULT_ELO,
  calculateEloChange,
  formatEloDelta,
  loadEloRecord,
  saveEloRecord,
  type EloRecord,
} from './lib/elo';
import { recordPageView, recordTodayVisit } from './lib/counter';
import {
  buildInviteLink, setRoomInUrl, connectWs, disconnectWs, isWsConnected,
  onWsMessage, onWsStatus, sendWs, setWsUrl, clearWsUrl, getWsUrl,
  type WsResponse, type WsStatus,
} from './lib/ws';
import type {
  Player, ServerMove, MoveRecord, ChatMessage, Arrow, EvalState,
  ArchivedGame, GameMode, RoomState, PieceColor, SidePreference,
  BotDifficulty, ThemeMode,
} from './lib/types';

type AppMode = 'play' | 'puzzles' | 'trainer';

const ARCHIVES_KEY = 'evalchess_archives';
const PROFILE_KEY = 'evalchess_profile';
const ACTIVE_ROOM_KEY = 'evalchess_active_room';
const PREFS_KEY = 'evalchess_prefs';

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

function timersFromControl(timeControl: string): [number, number] {
  const m = /^(\d+)/.exec(timeControl);
  const seconds = (m ? Number(m[1]) : 10) * 60;
  return [seconds, seconds];
}

function resolveSide(pref: SidePreference): PieceColor {
  if (pref === 'w' || pref === 'b') return pref;
  return Math.random() < 0.5 ? 'w' : 'b';
}

function activePlayerOf(room: RoomState | null | undefined): Player | null {
  if (!room?.players) return null;
  return room.players.find(p => p.id === room.activePlayerId) || null;
}

function roomStatusOf(room: RoomState): 'waiting' | 'playing' | 'finished' {
  if (room.result) return 'finished';
  const hasW = room.players.some(p => p.side === 'w');
  const hasB = room.players.some(p => p.side === 'b');
  return hasW && hasB ? 'playing' : 'waiting';
}

function applyOfflineMove(room: RoomState, from: string, to: string, promotion?: string): RoomState | null {
  try {
    const game = new Chess(room.fen);
    const move = game.move({ from, to, promotion: promotion || 'q' });
    if (!move) return null;
    const active = activePlayerOf(room);
    const moves: ServerMove[] = [
      ...room.moves,
      { san: move.san, from: move.from, to: move.to, color: move.color, playerId: active?.id || '' },
    ];
    const nextSide: PieceColor = game.turn();
    const candidates = room.players.filter(p => p.side === nextSide).sort((a, b) => a.seat - b.seat);
    const turnOnSide = Math.floor(moves.length / 2);
    const nextActive = candidates.length ? candidates[turnOnSide % candidates.length].id : null;
    let result: string | null = null;
    if (game.isGameOver()) {
      result = game.isCheckmate() ? (move.color === 'w' ? 'white_wins' : 'black_wins') : 'draw';
    }
    return {
      ...room,
      fen: game.fen(),
      moves,
      activePlayerId: nextActive,
      status: result ? 'finished' : roomStatusOf({ ...room, result }),
      result,
    };
  } catch { return null; }
}

function createOfflineRoom(
  profile: { name: string; color: string },
  mode: GameMode,
  timeControl: string,
  preferredSide: SidePreference = 'random',
  elo: number = DEFAULT_ELO,
  vsBot?: BotDifficulty,
): RoomState {
  const [w, b] = timersFromControl(timeControl);
  const mySide = resolveSide(preferredSide);
  const me: Player = {
    id: 'local-me',
    name: profile.name || 'Вы',
    color: profile.color,
    side: mySide,
    team: mySide === 'w' ? 0 : 1,
    seat: 0,
    isAdmin: true,
    isBot: false,
    elo,
    connected: true,
  };
  const players: Player[] = [me];
  if (vsBot && mode === '1v1') {
    const preset = BOT_PRESETS[vsBot] || BOT_PRESETS.club;
    const botSide: PieceColor = mySide === 'w' ? 'b' : 'w';
    players.push({
      id: 'local-bot',
      name: `Бот · ${preset.label}`,
      color: '#64748B',
      side: botSide,
      team: botSide === 'w' ? 0 : 1,
      seat: 0,
      isAdmin: false,
      isBot: true,
      botDifficulty: vsBot,
      elo: preset.elo,
      connected: true,
    });
  }
  const whitePlayer = players.find(p => p.side === 'w');
  return {
    roomId: `local-${Date.now()}`,
    code: 'ЛОКАЛЬНО',
    mode,
    timeControl,
    fen: new Chess().fen(),
    moves: [],
    players,
    activePlayerId: whitePlayer?.id || null,
    myPlayerId: me.id,
    timers: [w, b],
    status: players.length >= 2 ? 'playing' : 'waiting',
    result: null,
    botDifficulty: vsBot,
    createdAt: Date.now(),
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

const THEME_ORDER: ThemeMode[] = ['light', 'night', 'black'];
const THEME_ICON: Record<ThemeMode, string> = { light: '☀️', night: '🌙', black: '⬛' };
const THEME_TITLE: Record<ThemeMode, string> = {
  light: 'Тема: Светлая (нажмите для Ночной)',
  night: 'Тема: Ночная (нажмите для Чёрной)',
  black: 'Тема: Чёрная AMOLED (нажмите для Светлой)',
};

function AppInner() {
  useEffect(() => {
    recordPageView();
    recordTodayVisit();
  }, []);

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [profile, setProfile] = useState(loadLocalProfile);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [eloRecord, setEloRecord] = useState<EloRecord>(loadEloRecord);
  const [lastEloDelta, setLastEloDelta] = useState<number | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [offlineRoom, setOfflineRoom] = useState<RoomState | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [joinCode, setJoinCode] = useState(() => new URLSearchParams(window.location.search).get('room') || '');
  const [toast, setToast] = useState<{ text: string; error: boolean } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [wsUrlInput, setWsUrlInput] = useState(() => getWsUrl() || '');
  const [rightTab, setRightTab] = useState<'moves' | 'chat'>('moves');
  const [reviewIndex, setReviewIndex] = useState(-1);
  const [archives, setArchives] = useState<ArchivedGame[]>(loadArchives);
  const [replayGame, setReplayGame] = useState<ArchivedGame | null>(null);
  const [nicknameInput, setNicknameInput] = useState(() => loadLocalProfile().name);

  const roomIdRef = useRef<string | null>(null);
  const archivedResultRef = useRef<string | null>(null);
  const manualLeaveRef = useRef(false);
  const pendingBotDiffRef = useRef<BotDifficulty | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moveAnalysisCacheRef = useRef<Map<string, MoveRecord>>(new Map());
  const createDefaultsRef = useRef<{ mode: GameMode; timeControl: string; preferredSide: SidePreference }>({
    mode: '1v1',
    timeControl: '10+5',
    preferredSide: loadPrefs().defaultSide,
  });

  const notify = useCallback((text: string, error = false) => {
    setToast({ text, error });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const effectiveRoom = room || offlineRoom;
  const isOnline = wsStatus === 'connected' && room !== null;
  const myPlayer = effectiveRoom?.players.find(p => p.id === effectiveRoom.myPlayerId) || null;
  const mySide = myPlayer?.side ?? null;
  const isAdmin = Boolean(myPlayer?.isAdmin);

  // -------------------------------------------------------------------------
  // WebSocket connection & message handling
  // -------------------------------------------------------------------------
  const handleServerMessage = useCallback((msg: WsResponse) => {
    switch (msg.type) {
      case 'profile': {
        const next = { name: msg.name, color: msg.color };
        setProfile(next);
        setNicknameInput(next.name);
        try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { /* */ }
        break;
      }
      case 'room_created':
      case 'room_state':
      case 'player_joined': {
        const isNewRoom = roomIdRef.current !== msg.roomId;
        roomIdRef.current = msg.roomId;
        if (isNewRoom) {
          setChatMessages([]);
          setArrows([]);
          setLastEloDelta(null);
        }
        setOfflineRoom(null);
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
      case 'room_left': {
        roomIdRef.current = null;
        setRoom(null);
        setChatMessages([]);
        setArrows([]);
        setLastEloDelta(null);
        setRoomInUrl(null);
        clearSavedRoom();
        break;
      }
      case 'move_made': {
        setRoom(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            fen: msg.fen,
            moves: msg.moves,
            activePlayerId: msg.activePlayerId,
            timers: msg.timers,
            result: msg.result,
            status: msg.result ? 'finished' : prev.status,
          };
        });
        setReviewIndex(-1);
        setArrows([]);
        break;
      }
      case 'game_over': {
        setRoom(prev => prev ? { ...prev, result: msg.result, status: 'finished' } : prev);
        break;
      }
      case 'chat_received': {
        setChatMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
        break;
      }
      case 'arrow_drawn': {
        setArrows(prev => [...prev.filter(a => !(a.from === msg.from && a.to === msg.to)), {
          from: msg.from, to: msg.to, color: msg.color, teamId: msg.teamId,
        }]);
        break;
      }
      case 'arrows_cleared': {
        setArrows(prev => prev.filter(a => a.teamId !== msg.teamId));
        break;
      }
      case 'error': {
        notify(msg.message, true);
        break;
      }
    }
  }, [notify]);

  useEffect(() => {
    const offMsg = onWsMessage(handleServerMessage);
    const offStatus = onWsStatus((status) => {
      setWsStatus(status);
      if (status === 'connected' && !manualLeaveRef.current) {
        const urlCode = new URLSearchParams(window.location.search).get('room');
        const saved = readSavedRoom();
        const code = urlCode || saved?.code;
        if (code) {
          sendWs({
            type: 'join_room',
            roomId: code,
            playerId: saved?.code === code ? saved.playerId : undefined,
          });
        } else {
          sendWs({
            type: 'create_room',
            mode: createDefaultsRef.current.mode,
            timeControl: createDefaultsRef.current.timeControl,
            preferredSide: createDefaultsRef.current.preferredSide,
          });
        }
      }
    });

    const url = getWsUrl();
    if (url) connectWs(url).catch(() => { /* status indicator in top bar */ });

    return () => {
      offMsg();
      offStatus();
      disconnectWs();
    };
  }, [handleServerMessage]);

  // -------------------------------------------------------------------------
  // Incremental per-move analysis (strictly legal) for badges & move list
  // -------------------------------------------------------------------------
  const analyzedMoves: MoveRecord[] = useMemo(() => {
    const raw = effectiveRoom?.moves || [];
    const rId = effectiveRoom?.roomId || 'none';
    if (raw.length === 0) return [];

    const cache = moveAnalysisCacheRef.current;
    const result: MoveRecord[] = [];
    const replay = new Chess();

    for (let i = 0; i < raw.length; i++) {
      const m = raw[i];
      const fenBefore = replay.fen();
      const cacheKey = `${rId}:${i}:${m.from}${m.to}:${m.san}`;

      let mv;
      try {
        mv = replay.move({ from: m.from, to: m.to, promotion: 'q' });
      } catch {
        mv = null;
      }

      const cached = cache.get(cacheKey);
      if (cached) {
        result.push(cached);
        continue;
      }

      let record: MoveRecord;
      if (mv) {
        const ev = evaluatePlayedMove(fenBefore, m.from, m.to, mv.promotion);
        record = {
          san: m.san,
          from: m.from,
          to: m.to,
          color: m.color,
          playerIndex: i,
          evaluation: ev.evalAfterWhite,
          bestMove: ev.bestMoveBefore,
          bestMoveSan: ev.bestMoveBeforeSan,
          cpLoss: ev.cpLoss,
          classification: ev.classification,
        };
      } else {
        record = {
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
      }
      if (cache.size > 400) cache.clear();
      cache.set(cacheKey, record);
      result.push(record);
    }
    return result;
  }, [effectiveRoom?.roomId, effectiveRoom?.moves]);

  // -------------------------------------------------------------------------
  // Live evaluation (advantage bar ONLY — no best-move hints in live play!)
  // -------------------------------------------------------------------------
  const displayedFen = useMemo(() => {
    if (!effectiveRoom) return new Chess().fen();
    if (reviewIndex >= 0) {
      const chess = new Chess();
      for (let i = 0; i <= reviewIndex && i < effectiveRoom.moves.length; i++) {
        try {
          chess.move({ from: effectiveRoom.moves[i].from, to: effectiveRoom.moves[i].to, promotion: 'q' });
        } catch { break; }
      }
      return chess.fen();
    }
    return effectiveRoom.fen;
  }, [effectiveRoom?.fen, effectiveRoom?.moves, reviewIndex]);

  useEffect(() => {
    try {
      const result = evaluatePositionWithBestMove(displayedFen, 2);
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '',
        bestMoveSan: result.bestMoveSan || '',
        depth: result.depth,
        mate: result.mate,
      });
    } catch { /* */ }
  }, [displayedFen]);

  // Local clock (offline mode only; server owns online clocks)
  useEffect(() => {
    if (!offlineRoom || offlineRoom.result || offlineRoom.status !== 'playing') return;
    const interval = setInterval(() => {
      setOfflineRoom(prev => {
        if (!prev || prev.result) return prev;
        const active = activePlayerOf(prev);
        if (!active) return prev;
        const idx = active.side === 'w' ? 0 : 1;
        const timers = [...prev.timers];
        if (timers[idx] <= 0) return prev;
        timers[idx] -= 1;
        const result = timers[idx] === 0 ? (idx === 0 ? 'black_wins' : 'white_wins') : null;
        return { ...prev, timers, result: result || prev.result, status: result ? 'finished' : prev.status };
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [offlineRoom?.roomId, offlineRoom?.status, offlineRoom?.result]);

  // Bot reply in an online room (uses chosen bot difficulty!)
  useEffect(() => {
    if (!room || room.result || !isWsConnected()) return;
    const active = activePlayerOf(room);
    if (!active?.isBot || room.botOwnerId !== room.myPlayerId) return;
    const diff: BotDifficulty = active.botDifficulty || room.botDifficulty || prefs.botDifficulty;
    const timer = setTimeout(() => {
      const mv = chooseBotMove(room.fen, diff);
      if (!mv) return;
      sendWs({
        type: 'make_move',
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        byBot: true,
      });
    }, 480);
    return () => clearTimeout(timer);
  }, [room, prefs.botDifficulty]);

  // Bot reply in offline mode (uses chosen bot difficulty!)
  useEffect(() => {
    if (!offlineRoom || offlineRoom.result) return;
    const active = activePlayerOf(offlineRoom);
    if (!active?.isBot) return;
    const diff: BotDifficulty = active.botDifficulty || offlineRoom.botDifficulty || prefs.botDifficulty;
    const timer = setTimeout(() => {
      const mv = chooseBotMove(offlineRoom.fen, diff);
      if (!mv) return;
      setOfflineRoom(prev => prev ? applyOfflineMove(prev, mv.from, mv.to, mv.promotion) : null);
    }, 480);
    return () => clearTimeout(timer);
  }, [offlineRoom, prefs.botDifficulty]);

  // Archive finished games & update real FIDE ELO once
  useEffect(() => {
    if (!effectiveRoom?.result) return;
    const key = `${effectiveRoom.roomId}:${effectiveRoom.moves.length}:${effectiveRoom.result}`;
    if (archivedResultRef.current === key) return;
    archivedResultRef.current = key;

    const whiteWon = effectiveRoom.result === 'white_wins';
    const outcome: 'win' | 'loss' | 'draw' = effectiveRoom.result === 'draw'
      ? 'draw'
      : (whiteWon ? (mySide === 'b' ? 'loss' : 'win') : (mySide === 'w' ? 'loss' : 'win'));

    // Compute accurate opponent ELO (bot preset ELO or human opponent ELO)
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
    const { newElo, delta } = calculateEloChange(eloRecord.elo, avgOppElo, actualScore, eloRecord.games);
    const nextEloRecord: EloRecord = {
      elo: newElo,
      games: eloRecord.games + 1,
      wins: eloRecord.wins + (outcome === 'win' ? 1 : 0),
      draws: eloRecord.draws + (outcome === 'draw' ? 1 : 0),
      losses: eloRecord.losses + (outcome === 'loss' ? 1 : 0),
    };
    saveEloRecord(nextEloRecord);
    setEloRecord(nextEloRecord);
    setLastEloDelta(delta);

    const playerNameById = new Map(effectiveRoom.players.map(p => [p.id, p.name]));
    const lossByPlayer: Record<string, number[]> = {};
    for (let i = 0; i < effectiveRoom.moves.length; i++) {
      const m = effectiveRoom.moves[i];
      const rec = analyzedMoves[i];
      if (rec?.cpLoss !== null && rec?.cpLoss !== undefined) {
        const pName = playerNameById.get(m.playerId) || (m.color === 'w' ? 'Белые' : 'Чёрные');
        (lossByPlayer[pName] ||= []).push(rec.cpLoss);
      }
    }

    const accuracy: Record<string, number> = {};
    for (const [name, losses] of Object.entries(lossByPlayer)) {
      const avgLoss = losses.reduce((a, b) => a + b, 0) / Math.max(1, losses.length);
      accuracy[name] = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-0.004 * avgLoss))));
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
      moves: analyzedMoves,
      accuracy,
      eloDelta: delta,
      newElo,
    };
    setArchives(prev => {
      const next = [archive, ...prev].slice(0, 30);
      try { localStorage.setItem(ARCHIVES_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
  }, [effectiveRoom?.result, effectiveRoom?.roomId, effectiveRoom?.moves.length]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const handleCreateRoom = useCallback((
    mode: GameMode,
    timeControl: string,
    nickname?: string,
    preferredSide: SidePreference = prefs.defaultSide,
    vsBot?: BotDifficulty,
  ) => {
    createDefaultsRef.current = { mode, timeControl, preferredSide };
    manualLeaveRef.current = false;
    setShowCreateModal(false);
    setReviewIndex(-1);
    setReplayGame(null);
    setLastEloDelta(null);
    setAppMode('play');

    if (vsBot) {
      updatePrefs({ botDifficulty: vsBot });
    }

    if (nickname && nickname !== profile.name && isWsConnected()) {
      sendWs({ type: 'update_profile', name: nickname });
    }
    if (isWsConnected()) {
      pendingBotDiffRef.current = mode === '1v1' && vsBot ? vsBot : null;
      setRoomInUrl(null);
      roomIdRef.current = null;
      setRoom(null);
      setOfflineRoom(null);
      sendWs({ type: 'create_room', mode, timeControl, preferredSide });
    } else {
      const local = createOfflineRoom(
        { ...profile, name: nickname || profile.name },
        mode,
        timeControl,
        preferredSide,
        eloRecord.elo,
        mode === '1v1' ? vsBot : undefined,
      );
      roomIdRef.current = null;
      setRoom(null);
      setRoomInUrl(null);
      clearSavedRoom();
      setOfflineRoom(local);
      notify(vsBot ? `Запущена партия с ботом (${BOT_PRESETS[vsBot].label})` : 'Сервер не подключён — запущена локальная партия');
    }
  }, [profile, prefs.defaultSide, eloRecord.elo, notify]);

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
    if (!isWsConnected()) {
      setShowSettingsModal(true);
      notify('Для входа в комнату подключите сервер в настройках', true);
      return;
    }
    manualLeaveRef.current = false;
    notify(`Подключаемся к ${code}…`);
    sendWs({ type: 'join_room', roomId: code });
  }, [joinCode, notify]);

  const handleLeaveRoom = useCallback(() => {
    manualLeaveRef.current = true;
    if (isWsConnected()) {
      sendWs({ type: 'leave_room' });
    } else {
      setOfflineRoom(null);
      setArrows([]);
      setLastEloDelta(null);
      roomIdRef.current = null;
    }
    clearSavedRoom();
    setRoomInUrl(null);
  }, []);

  const handleConnectToServer = useCallback((url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setWsUrlInput(trimmed);
    setWsUrl(trimmed);
    manualLeaveRef.current = false;
    notify('Подключаемся к серверу…');
    connectWs(trimmed)
      .then(() => notify('Сервер подключён'))
      .catch(() => notify('Не удалось подключиться к серверу', true));
  }, [notify]);

  const handleResetServer = useCallback(() => {
    clearWsUrl();
    disconnectWs();
    const url = getWsUrl();
    setWsUrlInput(url || '');
    manualLeaveRef.current = false;
    if (url) {
      connectWs(url)
        .then(() => notify('Подключено к серверу по умолчанию'))
        .catch(() => notify('Сервер по умолчанию не ответил', true));
    }
  }, [notify]);

  const handleMove = useCallback((from: string, to: string, promotion?: string): boolean => {
    if (!effectiveRoom || reviewIndex >= 0) return false;
    const active = activePlayerOf(effectiveRoom);
    if (!active || active.id !== effectiveRoom.myPlayerId) return false;
    if (mySide && effectiveRoom.fen.split(' ')[1] !== mySide) return false;

    if (room && isWsConnected()) {
      return sendWs({ type: 'make_move', from, to, promotion });
    }
    if (offlineRoom) {
      const next = applyOfflineMove(offlineRoom, from, to, promotion);
      if (!next) return false;
      setOfflineRoom(next);
      return true;
    }
    return false;
  }, [effectiveRoom, reviewIndex, mySide, room, offlineRoom]);

  const handlePlayWithBot = useCallback((difficulty: BotDifficulty = prefs.botDifficulty) => {
    const preset = BOT_PRESETS[difficulty] || BOT_PRESETS.club;
    if (room && isWsConnected()) {
      sendWs({ type: 'enable_bot', difficulty });
      return;
    }
    setOfflineRoom(prev => {
      const base = prev || createOfflineRoom(profile, '1v1', '10+5', prefs.defaultSide, eloRecord.elo);
      if (base.players.length > 1) return base;
      const botSide: PieceColor = base.players[0].side === 'w' ? 'b' : 'w';
      const bot: Player = {
        id: 'local-bot',
        name: `Бот · ${preset.label}`,
        color: '#64748B',
        side: botSide,
        team: botSide === 'w' ? 0 : 1,
        seat: 0,
        isAdmin: false,
        isBot: true,
        botDifficulty: difficulty,
        elo: preset.elo,
        connected: true,
      };
      const players = [...base.players, bot];
      const whitePlayer = players.find(p => p.side === 'w');
      return {
        ...base,
        players,
        activePlayerId: whitePlayer?.id || null,
        status: 'playing',
        botDifficulty: difficulty,
      };
    });
  }, [room, profile, prefs.defaultSide, prefs.botDifficulty, eloRecord.elo]);

  const handleAssignPlayers = useCallback((assignments: { playerId: string; side: PieceColor; seat: number }[]) => {
    sendWs({ type: 'assign_players', assignments });
  }, []);

  const handleChatSend = useCallback((text: string, teamChat: boolean) => {
    if (isWsConnected()) {
      sendWs({ type: 'chat_message', text, teamChat });
      return;
    }
    setChatMessages(prev => [...prev, {
      id: `local-${Date.now()}`,
      playerId: 'local-me',
      playerName: profile.name || 'Вы',
      color: profile.color,
      text,
      teamChat,
      side: mySide,
      teamId: mySide === 'w' ? 0 : 1,
      timestamp: Date.now(),
    }]);
  }, [profile, mySide]);

  const handleArrowDraw = useCallback((from: string, to: string) => {
    if (!mySide) return;
    const arrow: Arrow = {
      from, to,
      color: mySide === 'w' ? '#3B82F6' : '#F97316',
      teamId: mySide === 'w' ? 0 : 1,
    };
    setArrows(prev => [...prev, arrow]);
    if (isWsConnected()) sendWs({ type: 'draw_arrow', from, to, color: arrow.color });
  }, [mySide]);

  const handleSaveNickname = useCallback((overrideName?: string) => {
    const name = (overrideName ?? nicknameInput).trim();
    if (name.length < 2) {
      notify('Имя должно содержать минимум 2 символа', true);
      return;
    }
    setNicknameInput(name);
    if (isWsConnected()) {
      sendWs({ type: 'update_profile', name });
    } else {
      const next = { ...profile, name };
      setProfile(next);
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(next)); } catch { /* */ }
      setOfflineRoom(prev => prev ? {
        ...prev,
        players: prev.players.map(p => p.id === prev.myPlayerId ? { ...p, name } : p),
      } : null);
    }
    notify('Ник сохранён для вашего IP');
  }, [nicknameInput, profile, notify]);

  const updatePrefs = useCallback((patch: Partial<AppPrefs>) => {
    setPrefs(prev => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      createDefaultsRef.current.preferredSide = next.defaultSide;
      return next;
    });
  }, []);

  useEffect(() => {
    if (prefs.theme === 'light') {
      delete document.documentElement.dataset.theme;
    } else {
      document.documentElement.dataset.theme = prefs.theme;
    }
  }, [prefs.theme]);

  const cycleTheme = useCallback(() => {
    const nextIdx = (THEME_ORDER.indexOf(prefs.theme) + 1) % THEME_ORDER.length;
    updatePrefs({ theme: THEME_ORDER[nextIdx] });
  }, [prefs.theme, updatePrefs]);

  const copyInvite = useCallback(() => {
    if (!effectiveRoom) return;
    const link = isOnline ? buildInviteLink(effectiveRoom.code) : window.location.href;
    navigator.clipboard.writeText(link)
      .then(() => notify('Ссылка-приглашение скопирована'))
      .catch(() => notify(link));
  }, [effectiveRoom, isOnline, notify]);

  // -------------------------------------------------------------------------
  // Derived board / player display
  // -------------------------------------------------------------------------
  const boardGame = useMemo(() => {
    try { return new Chess(displayedFen); }
    catch { return new Chess(); }
  }, [displayedFen]);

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

  const activePlayer = activePlayerOf(effectiveRoom);
  const playerColor: PieceColor = mySide || 'w';
  const bottomSide: PieceColor = playerColor;
  const topSide: PieceColor = playerColor === 'w' ? 'b' : 'w';
  const is2v2 = effectiveRoom?.mode === '2v2';

  const sideSlots = (side: PieceColor): (Player | null)[] => {
    const count = is2v2 ? 2 : 1;
    const list = (effectiveRoom?.players || [])
      .filter(p => p.side === side)
      .sort((a, b) => a.seat - b.seat)
      .map(p => (p.id === effectiveRoom?.myPlayerId ? { ...p, elo: eloRecord.elo } : p));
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
    activePlayer &&
    activePlayer.id === effectiveRoom.myPlayerId
  );

  const waitingMode = !effectiveRoom || effectiveRoom.status === 'waiting';
  const activeTeamText = activePlayer && is2v2
    ? effectiveRoom.players.filter(p => p.side === activePlayer.side).map(p => p.name).join(' и ')
    : null;

  const resultText = effectiveRoom?.result === 'white_wins'
    ? 'Белые победили!'
    : effectiveRoom?.result === 'black_wins'
      ? 'Чёрные победили!'
      : effectiveRoom?.result === 'draw'
        ? 'Ничья!'
        : null;

  const serverTitle = wsStatus === 'connected'
    ? 'Сервер подключён — открыть настройки'
    : wsStatus === 'connecting'
      ? 'Подключаемся к серверу…'
      : 'Сервер не подключён — открыть настройки';

  return (
    <div className="app">
      <div className="top-bar">
        <div className="top-bar__left">
          <div className="top-bar__logo">♛ EvalChess</div>
          <div className="top-bar__mode">
            {effectiveRoom?.mode === '2v2' ? '2 на 2' : '1 на 1'}
          </div>
          <div className="top-bar__control">{effectiveRoom?.timeControl || '10+5'}</div>
          <div className="top-bar__elo" title={`Сыграно партий: ${eloRecord.games}`}>
            ELO {eloRecord.elo}
          </div>
          <VisitorCounter />
        </div>
        <div className="top-bar__actions">
          <div className="segmented">
            <button
              className={`btn btn--sm ${appMode === 'play' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('play')}
            >♟ Игра</button>
            <button
              className={`btn btn--sm ${appMode === 'puzzles' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('puzzles')}
            >🧩 Задачи</button>
            <button
              className={`btn btn--sm ${appMode === 'trainer' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('trainer')}
            >🎓 Тренер</button>
          </div>

          {appMode === 'play' && (
            <div className="segmented">
              <button
                className={`btn btn--sm ${(effectiveRoom?.mode || '1v1') === '1v1' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => handleCreateRoom('1v1', effectiveRoom?.timeControl || '10+5', undefined, prefs.defaultSide)}
              >1 × 1</button>
              <button
                className={`btn btn--sm ${effectiveRoom?.mode === '2v2' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => handleCreateRoom('2v2', effectiveRoom?.timeControl || '10+5', undefined, prefs.defaultSide)}
              >2 × 2</button>
            </div>
          )}

          <button
            className="btn btn--secondary btn--icon"
            onClick={cycleTheme}
            title={THEME_TITLE[prefs.theme]}
            aria-label={THEME_TITLE[prefs.theme]}
          >
            {THEME_ICON[prefs.theme]}
          </button>
          <button
            className="btn btn--secondary btn--settings"
            onClick={() => setShowSettingsModal(true)}
            title={serverTitle}
          >
            <span className={`conn-dot conn-dot--${wsStatus}`} />
            ⚙ Настройки
          </button>
          <button className="btn btn--primary" onClick={() => setShowCreateModal(true)}>
            Новая партия
          </button>
        </div>
      </div>

      {appMode === 'puzzles' && <Puzzles onClose={() => setAppMode('play')} />}
      {appMode === 'trainer' && <Trainer onClose={() => setAppMode('play')} />}

      {appMode === 'play' && (
        <>
          <div className="game-layout">
            <div className="game-area">
              <div className={is2v2 ? 'player-cards-row' : undefined}>
                {topSlots.map((slot, idx) => (
                  <PlayerCard
                    key={`top-${idx}`}
                    player={slot}
                    isActive={Boolean(slot && activePlayer?.id === slot.id && effectiveRoom?.status === 'playing')}
                    timer={effectiveRoom?.timers[topSide === 'w' ? 0 : 1] ?? 600}
                    position="top"
                    waitingText={is2v2 ? `Ожидаем соперника (${idx + 1}-й)…` : 'Ожидаем соперника…'}
                    isMe={Boolean(slot && slot.id === effectiveRoom?.myPlayerId)}
                  />
                ))}
              </div>

              <div className="board-area">
                <ChessBoard
                  game={boardGame}
                  onMove={handleMove}
                  disabled={!canMove}
                  arrows={arrows}
                  onArrowDraw={handleArrowDraw}
                  playerColor={playerColor}
                  lastMove={lastMove}
                  moveBadge={lastMoveBadge}
                  coordinates={prefs.showCoordinates}
                  animations={prefs.animations}
                />

                {reviewIndex >= 0 && (
                  <div className="board-overlay-pill board-overlay-pill--review">
                    <span>Просмотр хода {reviewIndex + 1}</span>
                    <button className="btn btn--sm btn--secondary" onClick={() => setReviewIndex(-1)}>
                      Вернуться
                    </button>
                  </div>
                )}

                {resultText && (
                  <div className="board-overlay-pill board-overlay-pill--result">
                    <strong>{resultText}</strong>
                    {lastEloDelta !== null && (
                      <span className="board-overlay-pill__elo">{formatEloDelta(lastEloDelta)}</span>
                    )}
                    <button
                      className="btn btn--sm btn--primary"
                      onClick={() => handleCreateRoom(effectiveRoom!.mode, effectiveRoom!.timeControl, undefined, prefs.defaultSide)}
                    >
                      Новая партия
                    </button>
                  </div>
                )}

                {activePlayer?.isBot && !resultText && reviewIndex === -1 && (
                  <div className="board-overlay-pill board-overlay-pill--bot">
                    Бот думает…
                  </div>
                )}
              </div>

              <div className={is2v2 ? 'player-cards-row' : undefined}>
                {bottomSlots.map((slot, idx) => (
                  <PlayerCard
                    key={`bot-${idx}`}
                    player={slot}
                    isActive={Boolean(slot && activePlayer?.id === slot.id && effectiveRoom?.status === 'playing')}
                    timer={effectiveRoom?.timers[bottomSide === 'w' ? 0 : 1] ?? 600}
                    position="bottom"
                    waitingText={is2v2 ? `Ожидаем союзника (${idx + 1}-й)…` : 'Вы'}
                    isMe={Boolean(slot && slot.id === effectiveRoom?.myPlayerId)}
                  />
                ))}
              </div>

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
                          🤖 Играть с ботом ({BOT_PRESETS[prefs.botDifficulty].label})
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="waiting-banner__title">
                        {is2v2
                          ? `⏳ Ожидаем игроков (${effectiveRoom.players.length}/4)`
                          : '⏳ Ожидаем соперника'}
                      </div>
                      <div className="waiting-banner__desc">
                        Отправьте ссылку-приглашение другу или начните партию против бота нужной сложности.
                      </div>
                      {!is2v2 && (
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
                        <button className="btn btn--sm btn--primary" onClick={copyInvite}>
                          Скопировать ссылку
                        </button>
                        {!is2v2 && (
                          <button className="btn btn--sm btn--secondary" onClick={() => handlePlayWithBot(prefs.botDifficulty)}>
                            🤖 Играть с ботом ({BOT_PRESETS[prefs.botDifficulty].label})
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
                      {wsStatus === 'connecting'
                        ? 'ПОДКЛЮЧЕНИЕ…'
                        : wsStatus === 'connected'
                          ? (effectiveRoom?.status === 'waiting' ? 'ОЖИДАНИЕ' : 'LIVE')
                          : 'ЛОКАЛЬНО'}
                    </span>
                    <span className="status-bar__gear">⚙</span>
                  </button>
                  <div className="status-bar__room" onClick={copyInvite} title="Скопировать ссылку-приглашение">
                    {isOnline ? effectiveRoom?.code : 'Локальная'}
                  </div>
                </div>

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
                  />
                )}

                {/* Eval bar KEPT in live play, best-move hints REMOVED (History only!) */}
                <EvalSection eval={evalState} showBestMove={false} />

                {effectiveRoom?.mode === '2v2' && activeTeamText && (
                  <div className="team-activity">
                    <div className="team-activity__icon">💭</div>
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
          />
        </>
      )}

      {showCreateModal && (
        <CreateRoomModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateRoom}
          profileName={profile.name || nicknameInput}
          defaultSide={prefs.defaultSide}
          defaultBotDifficulty={prefs.botDifficulty}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          onClose={() => setShowSettingsModal(false)}
          wsStatus={wsStatus}
          wsUrl={wsUrlInput}
          onConnectServer={handleConnectToServer}
          onResetServer={handleResetServer}
          profile={profile}
          eloRecord={eloRecord}
          onSaveNickname={handleSaveNickname}
          showCoordinates={prefs.showCoordinates}
          onToggleCoordinates={v => updatePrefs({ showCoordinates: v })}
          animations={prefs.animations}
          onToggleAnimations={v => updatePrefs({ animations: v })}
          theme={prefs.theme}
          onChangeTheme={t => updatePrefs({ theme: t })}
          defaultSide={prefs.defaultSide}
          onChangeDefaultSide={s => updatePrefs({ defaultSide: s })}
          botDifficulty={prefs.botDifficulty}
          onChangeBotDifficulty={d => updatePrefs({ botDifficulty: d })}
        />
      )}

      {replayGame && <ReplayModal game={replayGame} onClose={() => setReplayGame(null)} />}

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
