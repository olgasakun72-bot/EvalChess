import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './components/ChessBoard';
import PlayerCard from './components/PlayerCard';
import MovesList from './components/MovesList';
import EvalSection from './components/EvalSection';
import ChatPanel from './components/ChatPanel';
import GameArchive from './components/GameArchive';
import CreateRoomModal from './components/CreateRoomModal';
import VisitorCounter from './components/VisitorCounter';
import ErrorBoundary from './components/ErrorBoundary';
import Puzzles from './components/Puzzles';
import Trainer from './components/Trainer';
import TeamManager from './components/TeamManager';
import ReplayModal from './components/ReplayModal';
import { evaluatePositionWithBestMove } from './lib/stockfish';
import { classifyMove, calculateCpLoss } from './lib/evaluation';
import { recordPageView, recordTodayVisit } from './lib/counter';
import {
  buildInviteLink, setRoomInUrl, connectWs, disconnectWs, isWsConnected,
  onWsMessage, onWsStatus, sendWs, setWsUrl, clearWsUrl, getWsUrl,
  type WsResponse, type WsStatus,
} from './lib/ws';
import type {
  Player, ServerMove, ChatMessage, Arrow, EvalState,
  ArchivedGame, GameMode, RoomState, PieceColor,
} from './lib/types';

type AppMode = 'play' | 'puzzles' | 'trainer';

const ARCHIVES_KEY = 'evalchess_archives';
const PROFILE_KEY = 'evalchess_profile';
const ACTIVE_ROOM_KEY = 'evalchess_active_room';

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

function createOfflineRoom(profile: { name: string; color: string }, mode: GameMode, timeControl: string): RoomState {
  const [w, b] = timersFromControl(timeControl);
  const me: Player = {
    id: 'local-me',
    name: profile.name || 'Вы',
    color: profile.color,
    side: 'w',
    team: 0,
    seat: 0,
    isAdmin: true,
    isBot: false,
    connected: true,
  };
  return {
    roomId: 'local',
    code: 'ЛОКАЛЬНО',
    mode,
    timeControl,
    fen: new Chess().fen(),
    moves: [],
    players: [me],
    activePlayerId: me.id,
    myPlayerId: me.id,
    timers: [w, b],
    status: 'waiting',
    result: null,
    createdAt: Date.now(),
  };
}

function pgnFromMoves(moves: ServerMove[]): string {
  return moves.map((m, i) => `${i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ` : ''}${m.san}`).join(' ');
}

function AppInner() {
  useEffect(() => {
    recordPageView();
    recordTodayVisit();
  }, []);

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [profile, setProfile] = useState(loadLocalProfile);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [offlineRoom, setOfflineRoom] = useState<RoomState | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [joinCode, setJoinCode] = useState(() => new URLSearchParams(window.location.search).get('room') || '');
  const [joinMessage, setJoinMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showServerSetup, setShowServerSetup] = useState(false);
  const [wsUrlInput, setWsUrlInput] = useState(() => getWsUrl() || '');
  const [rightTab, setRightTab] = useState<'moves' | 'chat'>('moves');
  const [reviewIndex, setReviewIndex] = useState(-1);
  const [archives, setArchives] = useState<ArchivedGame[]>(loadArchives);
  const [replayGame, setReplayGame] = useState<ArchivedGame | null>(null);
  const [nicknameInput, setNicknameInput] = useState(() => loadLocalProfile().name);

  const roomIdRef = useRef<string | null>(null);
  const archivedResultRef = useRef<string | null>(null);
  const manualLeaveRef = useRef(false);
  const createDefaultsRef = useRef<{ mode: GameMode; timeControl: string }>({ mode: '1v1', timeControl: '10+5' });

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
        }
        setOfflineRoom(null);
        setRoom(msg);
        setReviewIndex(-1);
        setJoinMessage(null);
        if (msg.myPlayerId) saveRoom(msg.code, msg.myPlayerId);
        if (isNewRoom || new URLSearchParams(window.location.search).get('room') !== msg.code) {
          setRoomInUrl(msg.code);
        }
        break;
      }
      case 'room_left': {
        roomIdRef.current = null;
        setRoom(null);
        setChatMessages([]);
        setArrows([]);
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
        setJoinMessage({ text: msg.message, error: true });
        break;
      }
    }
  }, []);

  useEffect(() => {
    const offMsg = onWsMessage(handleServerMessage);
    const offStatus = onWsStatus((status) => {
      setWsStatus(status);
      if (status === 'error') setShowServerSetup(true);
      // Rejoin/resume on every successful connection (including auto-reconnect)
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
          });
        }
      }
    });

    const url = getWsUrl();
    if (url) connectWs(url).catch(() => { /* status already updated */ });
    else setShowServerSetup(true);

    return () => {
      offMsg();
      offStatus();
      disconnectWs();
    };
  }, [handleServerMessage]);

  // -------------------------------------------------------------------------
  // Evaluation & local clock (offline mode only; server owns online clocks)
  // -------------------------------------------------------------------------
  const boardFen = effectiveRoom?.fen || new Chess().fen();

  useEffect(() => {
    try {
      const result = evaluatePositionWithBestMove(boardFen);
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '—',
        depth: 1,
        mate: result.mate,
      });
    } catch { /* */ }
  }, [boardFen]);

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

  // Bot reply in an online room (server-enabled bot)
  useEffect(() => {
    if (!room || room.result || !isWsConnected()) return;
    const active = activePlayerOf(room);
    if (!active?.isBot || room.botOwnerId !== room.myPlayerId) return;
    const timer = setTimeout(() => {
      const best = evaluatePositionWithBestMove(room.fen).bestMove;
      if (!best) return;
      sendWs({
        type: 'make_move',
        from: best.slice(0, 2),
        to: best.slice(2, 4),
        promotion: best[4],
        byBot: true,
      });
    }, 550);
    return () => clearTimeout(timer);
  }, [room]);

  // Bot reply in offline mode
  useEffect(() => {
    if (!offlineRoom || offlineRoom.result) return;
    const active = activePlayerOf(offlineRoom);
    if (!active?.isBot) return;
    const timer = setTimeout(() => {
      const best = evaluatePositionWithBestMove(offlineRoom.fen).bestMove;
      if (!best) return;
      setOfflineRoom(prev => prev ? applyOfflineMove(prev, best.slice(0, 2), best.slice(2, 4), best[4]) : null);
    }, 550);
    return () => clearTimeout(timer);
  }, [offlineRoom]);

  // Archive finished games once
  useEffect(() => {
    if (!effectiveRoom?.result) return;
    const key = `${effectiveRoom.code}:${effectiveRoom.moves.length}:${effectiveRoom.result}`;
    if (archivedResultRef.current === key) return;
    archivedResultRef.current = key;

    const whiteWon = effectiveRoom.result === 'white_wins';
    const outcome = effectiveRoom.result === 'draw' ? 'draw'
      : (whiteWon ? (mySide === 'b' ? 'loss' : 'win') : (mySide === 'w' ? 'loss' : 'win'));

    const gameCopy = new Chess();
    const lossByPlayer: Record<string, number[]> = {};
    const playerNameById = new Map(effectiveRoom.players.map(p => [p.id, p.name]));

    const moveRecords = effectiveRoom.moves.map((m, idx) => {
      let cpLoss: number | null = null;
      let classification = null;
      try {
        const evBefore = evaluatePositionWithBestMove(gameCopy.fen()).score;
        gameCopy.move({ from: m.from, to: m.to, promotion: 'q' });
        const evAfter = evaluatePositionWithBestMove(gameCopy.fen()).score;
        const sign = m.color === 'w' ? 1 : -1;
        cpLoss = calculateCpLoss(sign * evBefore, sign * evAfter);
        classification = classifyMove(cpLoss);
        const pName = playerNameById.get(m.playerId) || (m.color === 'w' ? 'Белые' : 'Чёрные');
        (lossByPlayer[pName] ||= []).push(cpLoss);
      } catch { /* */ }
      return {
        san: m.san, from: m.from, to: m.to, color: m.color,
        playerIndex: idx, evaluation: null, bestMove: null, cpLoss, classification,
      };
    });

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
      moves: moveRecords,
      accuracy,
    };
    setArchives(prev => {
      const next = [archive, ...prev].slice(0, 30);
      try { localStorage.setItem(ARCHIVES_KEY, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
  }, [effectiveRoom?.result, effectiveRoom?.code, effectiveRoom?.moves.length]);

  // -------------------------------------------------------------------------
  // Actions
  // -------------------------------------------------------------------------
  const handleCreateRoom = useCallback((mode: GameMode, timeControl: string, nickname?: string) => {
    createDefaultsRef.current = { mode, timeControl };
    manualLeaveRef.current = false;
    setShowCreateModal(false);
    setJoinMessage(null);
    setReviewIndex(-1);
    setReplayGame(null);
    setAppMode('play');

    if (nickname && nickname !== profile.name && isWsConnected()) {
      sendWs({ type: 'update_profile', name: nickname });
    }
    if (isWsConnected()) {
      setRoomInUrl(null);
      roomIdRef.current = null;
      setRoom(null);
      setOfflineRoom(null);
      sendWs({ type: 'create_room', mode, timeControl });
    } else {
      const local = createOfflineRoom({ ...profile, name: nickname || profile.name }, mode, timeControl);
      roomIdRef.current = null;
      setRoom(null);
      setRoomInUrl(null);
      clearSavedRoom();
      setOfflineRoom(local);
      setJoinMessage({ text: 'Сервер не подключён: запущена локальная игра с ботом', error: false });
    }
  }, [profile]);

  const handleJoinRoom = useCallback((rawCode?: string) => {
    const code = (rawCode ?? joinCode).trim().toUpperCase();
    if (!code) {
      setJoinMessage({ text: 'Введите код комнаты', error: true });
      return;
    }
    if (code.length < 6) {
      setJoinMessage({ text: 'Код должен содержать 6 символов', error: true });
      return;
    }
    if (!isWsConnected()) {
      setShowServerSetup(true);
      setJoinMessage({ text: 'Для входа в комнату нужно подключение к серверу', error: true });
      return;
    }
    manualLeaveRef.current = false;
    setJoinMessage({ text: `Подключаемся к ${code}…`, error: false });
    sendWs({ type: 'join_room', roomId: code });
  }, [joinCode]);

  const handleLeaveRoom = useCallback(() => {
    manualLeaveRef.current = true;
    if (isWsConnected()) {
      sendWs({ type: 'leave_room' });
    } else {
      setOfflineRoom(null);
      setArrows([]);
      roomIdRef.current = null;
    }
    clearSavedRoom();
    setRoomInUrl(null);
    setJoinMessage(null);
  }, []);

  const handleConnectToServer = useCallback((url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setWsUrlInput(trimmed);
    setWsUrl(trimmed);
    manualLeaveRef.current = false;
    connectWs(trimmed).catch(() => { /* status shown in UI */ });
  }, []);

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

  const handlePlayWithBot = useCallback(() => {
    if (room && isWsConnected()) {
      sendWs({ type: 'enable_bot' });
      return;
    }
    setOfflineRoom(prev => {
      const base = prev || createOfflineRoom(profile, '1v1', '10+5');
      if (base.players.length > 1) return base;
      const bot: Player = {
        id: 'local-bot',
        name: 'Бот EvalChess',
        color: '#64748B',
        side: 'w',
        team: 1,
        seat: 0,
        isAdmin: false,
        isBot: true,
        connected: true,
      };
      bot.side = base.players[0].side === 'w' ? 'b' : 'w';
      bot.team = bot.side === 'w' ? 0 : 1;
      return { ...base, players: [...base.players, bot], status: 'playing' };
    });
  }, [room, profile]);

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

  const handleSaveNickname = useCallback(() => {
    const name = nicknameInput.trim();
    if (name.length < 2) {
      setJoinMessage({ text: 'Имя должно содержать минимум 2 символа', error: true });
      return;
    }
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
    setJoinMessage({ text: 'Ник сохранён для вашего IP', error: false });
  }, [nicknameInput, profile]);

  const copyInvite = useCallback(() => {
    if (!effectiveRoom) return;
    const link = isOnline ? buildInviteLink(effectiveRoom.code) : window.location.href;
    navigator.clipboard.writeText(link)
      .then(() => setJoinMessage({ text: 'Ссылка-приглашение скопирована', error: false }))
      .catch(() => setJoinMessage({ text: link, error: false }));
  }, [effectiveRoom, isOnline]);

  // -------------------------------------------------------------------------
  // Derived board / player display
  // -------------------------------------------------------------------------
  const boardGame = useMemo(() => {
    if (!effectiveRoom) return new Chess();
    if (reviewIndex >= 0) {
      const chess = new Chess();
      for (let i = 0; i <= reviewIndex && i < effectiveRoom.moves.length; i++) {
        try {
          chess.move({
            from: effectiveRoom.moves[i].from,
            to: effectiveRoom.moves[i].to,
            promotion: 'q',
          });
        } catch { break; }
      }
      return chess;
    }
    try { return new Chess(effectiveRoom.fen); }
    catch { return new Chess(); }
  }, [effectiveRoom?.fen, effectiveRoom?.moves, reviewIndex]);

  const lastMove = useMemo(() => {
    if (!effectiveRoom?.moves.length) return null;
    const idx = reviewIndex >= 0 ? Math.min(reviewIndex, effectiveRoom.moves.length - 1) : effectiveRoom.moves.length - 1;
    const m = effectiveRoom.moves[idx];
    return m ? { from: m.from, to: m.to } : null;
  }, [effectiveRoom?.moves, reviewIndex]);

  const playerColor: 'w' | 'b' = mySide === 'b' ? 'b' : 'w';
  const topSide: PieceColor = playerColor === 'w' ? 'b' : 'w';
  const bottomSide: PieceColor = playerColor;

  const playersOn = useCallback((side: PieceColor) =>
    (effectiveRoom?.players || []).filter(p => p.side === side).sort((a, b) => a.seat - b.seat),
    [effectiveRoom?.players]
  );

  const topPlayers = playersOn(topSide);
  const bottomPlayers = playersOn(bottomSide);
  const is2v2 = effectiveRoom?.mode === '2v2';
  const topSlots: (Player | null)[] = is2v2
    ? [topPlayers.find(p => p.seat === 0) || null, topPlayers.find(p => p.seat === 1) || null]
    : [topPlayers[0] || null];
  const bottomSlots: (Player | null)[] = is2v2
    ? [bottomPlayers.find(p => p.seat === 0) || null, bottomPlayers.find(p => p.seat === 1) || null]
    : [bottomPlayers[0] || null];
  const activePlayer = activePlayerOf(effectiveRoom);
  const isMyTurn = Boolean(
    effectiveRoom && effectiveRoom.status === 'playing' &&
    activePlayer?.id === effectiveRoom.myPlayerId && reviewIndex === -1
  );
  const waitingMode = !effectiveRoom || effectiveRoom.status === 'waiting';
  const canMove = isMyTurn && !boardGame.isGameOver() && reviewIndex === -1;

  const activeTeamText = useMemo(() => {
    if (!effectiveRoom || effectiveRoom.mode !== '2v2' || !activePlayer?.side) return '';
    return playersOn(activePlayer.side).map(p => p.name).join(' + ');
  }, [effectiveRoom, activePlayer, playersOn]);

  const resultText = effectiveRoom?.result
    ? effectiveRoom.result === 'draw' ? 'Ничья'
      : effectiveRoom.result === 'white_wins' ? 'Победа белых' : 'Победа чёрных'
    : null;

  const serverBanner = wsStatus === 'connected'
    ? null
    : wsStatus === 'connecting'
      ? 'Подключаемся к серверу синхронизации…'
      : 'Сервер синхронизации не подключён — доступна локальная игра с ботом';

  return (
    <div className="app">
      {/* Top Bar */}
      <div className="top-bar">
        <div className="top-bar__left">
          <div className="top-bar__logo">♛ EvalChess</div>
          <div className="top-bar__mode">
            {effectiveRoom?.mode === '2v2' ? 'Дуэль на четверых' : 'Классика 1×1'}
          </div>
          <div className="top-bar__control">{effectiveRoom?.timeControl || '10+5'}</div>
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
                onClick={() => handleCreateRoom('1v1', effectiveRoom?.timeControl || '10+5')}
              >1 × 1</button>
              <button
                className={`btn btn--sm ${effectiveRoom?.mode === '2v2' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => handleCreateRoom('2v2', effectiveRoom?.timeControl || '10+5')}
              >2 × 2</button>
            </div>
          )}

          <button className="btn btn--secondary" onClick={() => setShowServerSetup(v => !v)}>
            <span className={`conn-dot conn-dot--${wsStatus}`} />
            {wsStatus === 'connected' ? 'Сервер онлайн' : 'Настроить сервер'}
          </button>
          <button className="btn btn--primary" onClick={() => setShowCreateModal(true)}>
            Новая партия
          </button>
        </div>
      </div>

      {serverBanner && wsStatus === 'connecting' && (
        <div className="info-banner info-banner--warn">{serverBanner}</div>
      )}
      {showServerSetup && wsStatus !== 'connecting' && (
        <div className="server-setup">
          <div>
            <strong>Сервер синхронизации (без Supabase)</strong>
            <div className="server-setup__desc">
              Сайт на GitHub Pages статический, поэтому для игры с другим человеком нужен
              адрес нашего WebSocket-сервера (<code>node server/server.mjs</code>).
              Адрес также можно передать в ссылке через <code>?ws=wss://...</code>.
            </div>
          </div>
          <div className="server-setup__form">
            <input
              value={wsUrlInput}
              onChange={e => setWsUrlInput(e.target.value)}
              placeholder="ws://localhost:3001"
            />
            <button className="btn btn--sm btn--primary" onClick={() => handleConnectToServer(wsUrlInput)}>
              Подключиться
            </button>
            {wsStatus === 'connected' && (
              <button className="btn btn--sm btn--secondary" onClick={() => {
                clearWsUrl();
                disconnectWs();
                const url = getWsUrl();
                if (url) connectWs(url).catch(() => {});
              }}>Сбросить</button>
            )}
          </div>
        </div>
      )}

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
                />

                {waitingMode && (
                  <div className="waiting-banner">
                    {!effectiveRoom ? (
                      <>
                        <div className="waiting-banner__title">Вы не в комнате</div>
                        <div className="waiting-banner__desc">
                          Создайте новую партию, войдите по коду справа или сыграйте с ботом.
                        </div>
                        <div className="waiting-banner__actions">
                          <button className="btn btn--sm btn--primary" onClick={() => setShowCreateModal(true)}>
                            Создать партию
                          </button>
                          <button className="btn btn--sm btn--secondary" onClick={handlePlayWithBot}>
                            Играть с ботом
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
                          Отправьте ссылку-приглашение другу. Как только он зайдёт,
                          доска и данные игрока обновятся автоматически.
                        </div>
                        <div className="waiting-banner__actions">
                          <button className="btn btn--sm btn--primary" onClick={copyInvite}>
                            Скопировать ссылку
                          </button>
                          {!is2v2 && (
                            <button className="btn btn--sm btn--secondary" onClick={handlePlayWithBot}>
                              Играть с ботом
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {reviewIndex >= 0 && (
                  <div className="review-banner">
                    Просмотр хода {reviewIndex + 1}
                    <button className="btn btn--sm btn--secondary" onClick={() => setReviewIndex(-1)}>
                      Вернуться к партии
                    </button>
                  </div>
                )}

                {resultText && (
                  <div className="result-banner">
                    <strong>{resultText}</strong>
                    <button className="btn btn--sm btn--secondary" onClick={() => handleCreateRoom(effectiveRoom!.mode, effectiveRoom!.timeControl)}>
                      Новая партия
                    </button>
                  </div>
                )}

                {activePlayer?.isBot && !resultText && (
                  <div className="bot-thinking">Бот думает…</div>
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
            </div>

            <div className="right-column">
              <div className="card">
                <div className="status-bar">
                  <div className="status-bar__live">
                    <span className={`status-bar__dot ${
                      wsStatus !== 'connected' ? 'status-bar__dot--off'
                        : effectiveRoom?.status === 'waiting' ? 'status-bar__dot--wait' : ''
                    }`} />
                    <span className="status-bar__text">
                      {wsStatus === 'connected' ? (effectiveRoom?.status === 'waiting' ? 'ОЖИДАНИЕ' : 'LIVE') : 'ЛОКАЛЬНО'}
                    </span>
                  </div>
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
                    moves={effectiveRoom?.moves.map((m, i) => ({
                      san: m.san, from: m.from, to: m.to, color: m.color,
                      playerIndex: i, evaluation: null, bestMove: null,
                      cpLoss: null, classification: null,
                    })) || []}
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

                <EvalSection eval={evalState} />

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

                {/* Temporary IP account */}
                <div className="profile-panel">
                  <div className="profile-panel__title">Временный аккаунт (IP → ник)</div>
                  <div className="profile-panel__row">
                    <span
                      className="profile-panel__avatar"
                      style={{ background: profile.color || '#4F46E5' }}
                    >
                      {(profile.name || '?').slice(0, 1).toUpperCase()}
                    </span>
                    <input
                      value={nicknameInput}
                      maxLength={24}
                      onChange={e => setNicknameInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && handleSaveNickname()}
                      placeholder="Ваш ник"
                    />
                    <button className="btn btn--sm btn--secondary" onClick={handleSaveNickname}>Сохранить</button>
                  </div>
                </div>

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
                  {joinMessage && (
                    <div className={`invite-message ${joinMessage.error ? 'invite-message--error' : ''}`}>
                      {joinMessage.text}
                    </div>
                  )}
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
        />
      )}
      {replayGame && <ReplayModal game={replayGame} onClose={() => setReplayGame(null)} />}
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
