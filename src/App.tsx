import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Chess, type Move } from 'chess.js';
import type { User } from '@supabase/supabase-js';
import ChessBoard from './components/ChessBoard';
import PlayerCard from './components/PlayerCard';
import MovesList from './components/MovesList';
import EvalSection from './components/EvalSection';
import GameArchive from './components/GameArchive';
import NewGameModal, { type GameSettings } from './components/NewGameModal';
import Puzzles from './components/Puzzles';
import Trainer from './components/Trainer';
import OpeningIndicator from './components/OpeningIndicator';
import VisitorCounter from './components/VisitorCounter';
import ErrorBoundary from './components/ErrorBoundary';
import ChatPanel from './components/ChatPanel';
import TeamManager from './components/TeamManager';
import ReplayModal from './components/ReplayModal';
import {
  analyzePosition, getFallbackAnalysis, getStockfishClient,
} from './lib/stockfish';
import { classifyMove, calculateCpLoss, isPieceSacrifice } from './lib/evaluation';
import {
  playMove, playCapture, playCastle, playCheck, playGameOver, playClick, setSoundsEnabled, areSoundsEnabled,
} from './lib/sounds';
import {
  START_FEN, activeForSnapshot, accuracyFromLosses, capturedSetsFromGame, getCapturedSets,
  makeMove, materialAdvantage, moveToUci, resultForSide, teamOfSide,
} from './lib/game';
import type {
  Player, MoveRecord, Arrow, EvalState, ArchivedGame, GameMode, PieceColor,
  ChatMessage, Premove, RoomState, ServerMove,
} from './lib/types';
import { recordPageView, recordTodayVisit } from './lib/counter';
import { usernameFromUser } from './lib/auth-profile';
import {
  connectWs, disconnectWs, sendWs, onWsMessage, onWsStatus, buildInviteLink,
  setRoomInUrl, type WsResponse, type WsStatus,
} from './lib/ws';

const AccountControls = lazy(() => import('./components/AccountControls'));

type AppMode = 'play' | 'puzzles' | 'trainer';
type RoomStatus = 'waiting' | 'playing' | 'finished';
type Toast = { text: string; error: boolean };

const INITIAL_EVAL: EvalState = { score: 25, bestMove: 'e2e4', depth: 0, mate: null, engine: true };
const ARCHIVE_KEY = 'evalchess_games_v1';

function makePlayer(id: string, name: string, side: PieceColor | null, team: number | null, seat = 0, isBot = false): Player {
  return {
    id, name,
    color: side === 'w' ? '#F97316' : side === 'b' ? '#3B82F6' : '#6B7280',
    side, team, seat, isAdmin: false, isBot, connected: true, rating: 1500,
  };
}

function opposite(color: PieceColor): PieceColor { return color === 'w' ? 'b' : 'w'; }

function resolveColor(color: GameSettings['color']): PieceColor {
  if (color === 'random') return Math.random() < 0.5 ? 'w' : 'b';
  return color === 'black' ? 'b' : 'w';
}

function timeSeconds(timeControl: string): number {
  const [minutes, seconds] = timeControl.split('+').map(Number);
  return Math.max(1, (minutes || 10) * 60 + (seconds || 0));
}

function timeIncrement(timeControl: string): number {
  return Number(timeControl.split('+')[1] || 0);
}

function localCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const raw = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function loadArchives(): ArchivedGame[] {
  try {
    const value = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]');
    return Array.isArray(value) ? value as ArchivedGame[] : [];
  } catch { return []; }
}

function AppInner() {
  useEffect(() => { recordPageView(); recordTodayVisit(); }, []);

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [sideTab, setSideTab] = useState<'moves' | 'chat'>('moves');
  const [gameMode, setGameMode] = useState<GameMode>('1v1');
  const [opponentType, setOpponentType] = useState<GameSettings['opponent']>('bot');
  const [game, setGame] = useState(() => new Chess());
  const [players, setPlayers] = useState<Player[]>(() => [
    makePlayer('bot', 'Соперник (бот)', 'b', 1, 0, true),
    makePlayer('me', 'Вы', 'w', 0, 0, false),
  ]);
  const [myPlayerId, setMyPlayerId] = useState<string | null>('me');
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [flipped, setFlipped] = useState(false);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [timers, setTimers] = useState<number[]>([600, 600]);
  const [timeControl, setTimeControl] = useState('10+5');
  const [gameStarted, setGameStarted] = useState(false);
  const [gameResult, setGameResult] = useState<string | null>(null);
  const [resultReason, setResultReason] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<RoomStatus>('playing');
  const [online, setOnline] = useState(false);
  const [wsStatus, setWsStatus] = useState<WsStatus>('disconnected');
  const [activePlayerId, setActivePlayerId] = useState<string | null>('me');
  const [roomCode, setRoomCode] = useState('A8F2-C1');
  const [botThinking, setBotThinking] = useState(false);
  const [botLevel, setBotLevel] = useState<GameSettings['botLevel']>('medium');
  const [evalState, setEvalState] = useState<EvalState>(INITIAL_EVAL);
  const [archives, setArchives] = useState<ArchivedGame[]>(loadArchives);
  const [replayGame, setReplayGame] = useState<ArchivedGame | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [premove, setPremove] = useState<Premove | null>(null);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [activeMoveIndex, setActiveMoveIndex] = useState(-1);
  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinMessage, setJoinMessage] = useState<Toast | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [drawOffer, setDrawOffer] = useState<{ playerId: string; playerName: string; teamId: number | null } | null>(null);
  const [soundsEnabled, setSoundsEnabledState] = useState(true);
  const [profileName, setProfileName] = useState('');
  const [profileColor, setProfileColor] = useState('');
  const [authUser, setAuthUser] = useState<User | null>(null);

  // Refs make WebSocket callbacks and engine callbacks independent of render
  // timing, which is important when several moves arrive in quick succession.
  const gameRef = useRef(game); gameRef.current = game;
  const playersRef = useRef(players); playersRef.current = players;
  const movesRef = useRef(moves); movesRef.current = moves;
  const timersRef = useRef(timers); timersRef.current = timers;
  const myPlayerIdRef = useRef(myPlayerId); myPlayerIdRef.current = myPlayerId;
  const playerColorRef = useRef(playerColor); playerColorRef.current = playerColor;
  const gameModeRef = useRef(gameMode); gameModeRef.current = gameMode;
  const timeControlRef = useRef(timeControl); timeControlRef.current = timeControl;
  const onlineRef = useRef(online); onlineRef.current = online;
  const roomCodeRef = useRef(roomCode); roomCodeRef.current = roomCode;
  const activePlayerIdRef = useRef(activePlayerId); activePlayerIdRef.current = activePlayerId;
  const gameResultRef = useRef(gameResult); gameResultRef.current = gameResult;
  const botThinkingRef = useRef(false);
  const moveSequenceRef = useRef(0);
  const evalRequestRef = useRef(0);
  const recordAnalysisRef = useRef(new Map<string, number>());
  const archiveKeysRef = useRef(new Set<string>());
  const pendingRoomCodeRef = useRef<string | null>(null);
  const pendingCreateRef = useRef<{ settings: GameSettings; color: PieceColor } | null>(null);
  const premoveExecutingRef = useRef(false);

  const me = players.find(player => player.id === myPlayerId) || players.find(player => !player.isBot) || players[0];
  const activePlayer = online
    ? players.find(player => player.id === activePlayerId) || null
    : activeForSnapshot(players, game, moves.length, gameMode);
  const myTeam = teamOfSide(playerColor);
  const boardColor: PieceColor = flipped ? opposite(playerColor) : playerColor;
  const bottomIsMySide = boardColor === playerColor;
  const clockRunning = gameStarted && moves.length > 0 && !gameResult && (online ? roomStatus === 'playing' : true);

  const archiveSnapshot = useCallback((
    snapshotGame: Chess,
    snapshotMoves: MoveRecord[],
    snapshotPlayers: Player[],
    result: string,
    reason: string,
  ) => {
    const key = `${roomCodeRef.current}:${snapshotMoves.length}:${snapshotGame.fen()}:${result}:${reason}`;
    if (archiveKeysRef.current.has(key)) return;
    archiveKeysRef.current.add(key);
    const accuracy: Record<string, number> = {};
    for (const player of snapshotPlayers) {
      const playerMoves = snapshotMoves.filter(move => move.playerId ? move.playerId === player.id : move.color === player.side);
      accuracy[player.name] = accuracyFromLosses(playerMoves.map(move => move.cpLoss));
    }
    const entry: ArchivedGame = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date: new Date().toISOString().slice(0, 10),
      mode: gameModeRef.current,
      players: snapshotPlayers.map(player => player.name),
      result: resultForSide(result, playerColorRef.current),
      pgn: snapshotGame.pgn(),
      moves: snapshotMoves,
      accuracy,
      initialFen: START_FEN,
      resultReason: reason,
    };
    setArchives(previous => [entry, ...previous].slice(0, 100));
  }, []);

  const finishGame = useCallback((
    result: string,
    reason: string,
    snapshotGame?: Chess,
    snapshotMoves?: MoveRecord[],
    snapshotPlayers?: Player[],
  ) => {
    if (gameResultRef.current) return;
    const finishedGame = snapshotGame || gameRef.current;
    const finishedMoves = snapshotMoves || movesRef.current;
    const finishedPlayers = snapshotPlayers || playersRef.current;
    gameResultRef.current = result;
    setGameResult(result);
    setResultReason(reason);
    setRoomStatus('finished');
    setGameStarted(true);
    setPremove(null);
    setArrows([]);
    botThinkingRef.current = false;
    setBotThinking(false);
    playGameOver(resultForSide(result, playerColorRef.current) === 'win');
    archiveSnapshot(finishedGame, finishedMoves, finishedPlayers, result, reason);
  }, [archiveSnapshot]);

  const updateEval = useCallback((fen: string, initial = false) => {
    const request = ++evalRequestRef.current;
    if (initial || (fen === START_FEN && movesRef.current.length === 0)) {
      setEvalState({ ...INITIAL_EVAL, engine: !getStockfishClient().usingFallback });
      return;
    }
    const fallback = getFallbackAnalysis(fen);
    setEvalState({ ...fallback, bestMove: fallback.bestMove || '—', loading: true, engine: false });
    analyzePosition(fen, 16).then(result => {
      if (request !== evalRequestRef.current || gameRef.current.fen() !== fen) return;
      setEvalState({ ...result, bestMove: result.bestMove || '—', loading: false, engine: !getStockfishClient().usingFallback });
    }).catch(() => {
      if (request === evalRequestRef.current) setEvalState({ ...fallback, loading: false, engine: false });
    });
  }, []);

  const analyzeRecord = useCallback((record: MoveRecord) => {
    if (!record.id || !record.fen) return;
    const beforeFen = record.beforeFen || START_FEN;
    const afterFen = record.fen;
    const uci = `${record.from}${record.to}${record.promotion || ''}`;
    const token = (recordAnalysisRef.current.get(record.id) || 0) + 1;
    recordAnalysisRef.current.set(record.id, token);

    const updateRecord = (before: ReturnType<typeof getFallbackAnalysis>, after: ReturnType<typeof getFallbackAnalysis>) => {
      const loss = calculateCpLoss(before.score, after.score, record.color);
      const isBest = before.bestMove === uci;
      const sacrifice = isPieceSacrifice(record.movedPiece || 'p', record.captured || null, before.score, after.score, record.color);
      setMoves(previous => previous.map(item => item.id === record.id ? {
        ...item,
        evaluation: after.score,
        evalBefore: before.score,
        bestMove: before.bestMove,
        nextBestMove: after.bestMove,
        cpLoss: loss,
        classification: classifyMove(loss, sacrifice, isBest),
        fen: afterFen,
        beforeFen,
      } : item));
    };

    const fallbackBefore = getFallbackAnalysis(beforeFen);
    const fallbackAfter = getFallbackAnalysis(afterFen);
    updateRecord(fallbackBefore, fallbackAfter);
    Promise.all([analyzePosition(beforeFen, 16), analyzePosition(afterFen, 16)]).then(([before, after]) => {
      if (recordAnalysisRef.current.get(record.id!) !== token) return;
      updateRecord(before, after);
      if (gameRef.current.fen() === afterFen) {
        setEvalState({ ...after, bestMove: after.bestMove || '—', loading: false, engine: !getStockfishClient().usingFallback });
      }
    }).catch(() => {
      // The synchronous fallback has already provided a usable classification.
    });
  }, []);

  const performLocalMove = useCallback((from: string, to: string, promotion: string | undefined, actor: Player) => {
    if (gameResultRef.current) return false;
    const current = gameRef.current;
    const copy = new Chess(current.fen());
    let move: Move;
    try {
      move = makeMove(copy, from, to, promotion);
    } catch { return false; }

    const beforeFen = current.fen();
    const afterFen = copy.fen();
    const before = getFallbackAnalysis(beforeFen);
    const after = getFallbackAnalysis(afterFen);
    const uci = moveToUci(move);
    const fallbackLoss = calculateCpLoss(before.score, after.score, move.color);
    const record: MoveRecord = {
      id: `local-${Date.now()}-${++moveSequenceRef.current}`,
      san: move.san,
      from: move.from,
      to: move.to,
      color: move.color,
      playerIndex: Math.max(0, playersRef.current.findIndex(player => player.id === actor.id)),
      playerId: actor.id,
      captured: move.captured,
      movedPiece: move.piece,
      promotion: move.promotion,
      evaluation: after.score,
      evalBefore: before.score,
      bestMove: before.bestMove,
      nextBestMove: after.bestMove,
      cpLoss: fallbackLoss,
      classification: classifyMove(fallbackLoss, isPieceSacrifice(move.piece, move.captured || null, before.score, after.score, move.color), before.bestMove === uci),
      beforeFen,
      fen: afterFen,
    };
    const nextMoves = [...movesRef.current, record];
    const nextActive = activeForSnapshot(playersRef.current, copy, nextMoves.length, gameModeRef.current);

    gameRef.current = copy;
    movesRef.current = nextMoves;
    activePlayerIdRef.current = nextActive?.id || null;
    setGame(copy);
    setMoves(nextMoves);
    setActivePlayerId(nextActive?.id || null);
    setLastMove({ from: move.from, to: move.to });
    setActiveMoveIndex(nextMoves.length - 1);
    setGameStarted(true);
    setArrows([]);
    if (actor.id === myPlayerIdRef.current) setPremove(null);

    if (!onlineRef.current) {
      const increment = timeIncrement(timeControlRef.current);
      if (increment > 0) {
        const timerIndex = teamOfSide(move.color);
        if (timerIndex !== null) {
          const nextTimers = [...timersRef.current];
          nextTimers[timerIndex] += increment;
          timersRef.current = nextTimers;
          setTimers(nextTimers);
        }
      }
    }

    if (move.captured) playCapture();
    else if (move.san.includes('O-O')) playCastle();
    else playMove();
    if (copy.inCheck()) window.setTimeout(() => playCheck(), 100);
    setEvalState({ ...after, bestMove: after.bestMove || '—', loading: true, engine: false });
    analyzeRecord(record);

    if (copy.isGameOver()) {
      const result = copy.isCheckmate() ? (move.color === 'w' ? 'white_wins' : 'black_wins') : 'draw';
      const reason = copy.isCheckmate() ? 'checkmate' : copy.isStalemate() ? 'stalemate' : 'draw';
      finishGame(result, reason, copy, nextMoves, playersRef.current);
    }
    return true;
  }, [analyzeRecord, finishGame]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    if (gameResultRef.current) return false;
    if (onlineRef.current) {
      if (!myPlayerIdRef.current || activePlayerIdRef.current !== myPlayerIdRef.current) {
        setToast({ text: 'Сейчас не ваш ход', error: true });
        return false;
      }
      const sent = sendWs({ type: 'make_move', from, to, promotion });
      if (!sent) setToast({ text: 'Сервер недоступен', error: true });
      return sent;
    }
    const active = activeForSnapshot(playersRef.current, gameRef.current, movesRef.current.length, gameModeRef.current);
    if (!active || active.id !== myPlayerIdRef.current) return false;
    return performLocalMove(from, to, promotion, active);
  }, [performLocalMove]);

  // Bot turns are driven by the same chess.js + Stockfish path as human moves.
  useEffect(() => {
    if (onlineRef.current || gameResultRef.current || botThinkingRef.current) return;
    const active = activeForSnapshot(players, game, moves.length, gameMode);
    if (!active?.isBot) return;
    let cancelled = false;
    const fen = game.fen();
    botThinkingRef.current = true;
    setBotThinking(true);
    const delay = botLevel === 'easy' ? 450 : botLevel === 'medium' ? 800 : 1200;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          let chosen: Move | null = null;
          if (botLevel === 'easy' && Math.random() < 0.4) {
            const legal = new Chess(fen).moves({ verbose: true });
            chosen = legal[Math.floor(Math.random() * legal.length)] || null;
          } else {
            const result = await analyzePosition(fen, botLevel === 'hard' ? 16 : botLevel === 'medium' ? 10 : 6);
            if (cancelled || gameRef.current.fen() !== fen) return;
            if (result.bestMove && result.bestMove.length >= 4) {
              const candidate = new Chess(fen);
              chosen = candidate.move({
                from: result.bestMove.slice(0, 2) as any,
                to: result.bestMove.slice(2, 4) as any,
                promotion: (result.bestMove[4] || 'q') as any,
              });
            }
          }
          if (!chosen) chosen = new Chess(fen).moves({ verbose: true })[0] || null;
          if (!chosen || cancelled || gameRef.current.fen() !== fen) return;
          const actor = playersRef.current.find(player => player.id === active.id) || active;
          performLocalMove(chosen.from, chosen.to, chosen.promotion, actor);
        } catch { /* try the next legal move on the next render */ }
        finally {
          if (!cancelled) {
            botThinkingRef.current = false;
            setBotThinking(false);
          }
        }
      })();
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (botThinkingRef.current) {
        botThinkingRef.current = false;
        setBotThinking(false);
      }
    };
  }, [game, players, moves.length, gameMode, gameResult, botLevel, performLocalMove, online]);

  // Local clocks are team clocks. They do not tick before the first move.
  useEffect(() => {
    if (!clockRunning || onlineRef.current) return;
    const interval = window.setInterval(() => {
      if (gameResultRef.current || movesRef.current.length === 0) return;
      const side = gameRef.current.turn();
      const timerIndex = teamOfSide(side);
      if (timerIndex === null) return;
      const next = [...timersRef.current];
      if (next[timerIndex] <= 0) return;
      next[timerIndex] -= 1;
      timersRef.current = next;
      setTimers(next);
      if (next[timerIndex] === 0) finishGame(side === 'w' ? 'black_wins' : 'white_wins', 'timeout');
    }, 1000);
    return () => window.clearInterval(interval);
  }, [clockRunning, finishGame]);

  const rebuildMoves = useCallback((serverMoves: ServerMove[], code: string) => {
    const replay = new Chess(START_FEN);
    const records: MoveRecord[] = [];
    serverMoves.forEach((serverMove, index) => {
      const beforeFen = replay.fen();
      const before = getFallbackAnalysis(beforeFen);
      let move: Move;
      try {
        move = replay.move({
          from: serverMove.from as any,
          to: serverMove.to as any,
          promotion: (serverMove.promotion || 'q') as any,
        });
      } catch { return; }
      const afterFen = replay.fen();
      const after = getFallbackAnalysis(afterFen);
      const uci = moveToUci(move);
      const loss = calculateCpLoss(before.score, after.score, move.color);
      records.push({
        id: `${code}-${index}`,
        san: move.san,
        from: move.from,
        to: move.to,
        color: move.color,
        playerIndex: index,
        playerId: serverMove.playerId,
        captured: move.captured,
        movedPiece: move.piece,
        promotion: move.promotion,
        evaluation: after.score,
        evalBefore: before.score,
        bestMove: before.bestMove,
        nextBestMove: after.bestMove,
        cpLoss: loss,
        classification: classifyMove(loss, isPieceSacrifice(move.piece, move.captured || null, before.score, after.score, move.color), before.bestMove === uci),
        beforeFen,
        fen: afterFen,
      });
    });
    return { game: replay, records };
  }, []);

  const applyRoomState = useCallback((message: RoomState & { type: string }) => {
    const serverMoves = Array.isArray(message.moves) ? message.moves : [];
    const rebuilt = rebuildMoves(serverMoves, message.code);
    const existing = movesRef.current;
    const prefixMatches = existing.length <= serverMoves.length && existing.every((record, index) => {
      const serverMove = serverMoves[index];
      return serverMove && record.from === serverMove.from && record.to === serverMove.to && record.color === serverMove.color;
    });
    const nextRecords = prefixMatches ? [...existing, ...rebuilt.records.slice(existing.length)] : rebuilt.records;
    const nextGame = rebuilt.game.fen() === message.fen ? rebuilt.game : new Chess(message.fen);
    const isNewRoom = !onlineRef.current || roomCodeRef.current !== message.code;
    const nextMe = message.players.find(player => player.id === message.myPlayerId);
    const nextColor = nextMe?.side || playerColorRef.current;
    const previousColor = playerColorRef.current;
    const nextPlayers = message.players.map(player => ({
      ...player,
      team: player.team ?? teamOfSide(player.side),
      rating: player.rating ?? 1500,
    }));

    onlineRef.current = true;
    roomCodeRef.current = message.code;
    myPlayerIdRef.current = message.myPlayerId;
    playerColorRef.current = nextColor;
    gameModeRef.current = message.mode;
    timeControlRef.current = message.timeControl;
    playersRef.current = nextPlayers;
    activePlayerIdRef.current = message.activePlayerId;
    gameRef.current = nextGame;
    movesRef.current = nextRecords;
    timersRef.current = message.timers;
    if (isNewRoom || !message.result || gameResultRef.current !== message.result) gameResultRef.current = null;

    setOnline(true);
    setRoomCode(message.code);
    setMyPlayerId(message.myPlayerId);
    setPlayerColor(nextColor);
    setGameMode(message.mode);
    setPlayers(nextPlayers);
    setTimeControl(message.timeControl);
    setActivePlayerId(message.activePlayerId);
    setGame(nextGame);
    setMoves(nextRecords);
    setTimers(message.timers);
    setRoomStatus(message.status);
    setGameStarted(serverMoves.length > 0);
    setGameResult(message.result);
    setResultReason(message.reason || null);
    setActiveMoveIndex(nextRecords.length - 1);
    setLastMove(serverMoves.length ? { from: serverMoves[serverMoves.length - 1].from, to: serverMoves[serverMoves.length - 1].to } : null);
    setRoomInUrl(message.code);
    if (isNewRoom || nextColor !== previousColor) setFlipped(false);
    if (isNewRoom) {
      setChatMessages([]);
      setArrows([]);
      setPremove(null);
      setDrawOffer(null);
    } else {
      setArrows(previous => previous.filter(arrow => arrow.teamId === teamOfSide(nextColor)));
    }
    if (message.myPlayerId) {
      try { localStorage.setItem(`evalchess_player_${message.code}`, message.myPlayerId); } catch { /* storage may be disabled */ }
    }
    if (message.type === 'room_created') {
      const pending = pendingCreateRef.current;
      if (pending) {
        setOpponentType(pending.settings.opponent);
        setBotLevel(pending.settings.botLevel);
        pendingCreateRef.current = null;
      }
      setShowNewGameModal(false);
      setJoinMessage({ text: `Комната ${message.code} создана`, error: false });
    } else if (isNewRoom) {
      setJoinMessage({ text: `Вы подключились к комнате ${message.code}`, error: false });
    }
    pendingRoomCodeRef.current = null;

    const newRecords = prefixMatches ? nextRecords.slice(existing.length) : nextRecords;
    newRecords.forEach(analyzeRecord);
    if (serverMoves.length === 0) updateEval(message.fen, true);
    if (message.result) {
      finishGame(message.result, message.reason || 'finished', nextGame, nextRecords, message.players);
    }
  }, [rebuildMoves, analyzeRecord, updateEval, finishGame]);

  const applyMoveMade = useCallback((message: Extract<WsResponse, { type: 'move_made' }>) => {
    const syntheticRoom: RoomState & { type: string } = {
      type: 'room_state',
      roomId: roomCodeRef.current,
      code: roomCodeRef.current,
      mode: gameModeRef.current,
      timeControl: timeControlRef.current,
      fen: message.fen,
      moves: message.moves,
      players: playersRef.current,
      activePlayerId: message.activePlayerId,
      myPlayerId: myPlayerIdRef.current,
      timers: message.timers,
      status: message.result ? 'finished' : 'playing',
      result: message.result,
      reason: message.reason,
      createdAt: Date.now(),
    };
    applyRoomState(syntheticRoom);
    setArrows([]);
    if (message.playerId === myPlayerIdRef.current) setPremove(null);
    setDrawOffer(null);
    if (message.captured) playCapture();
    else if (message.san.includes('O-O')) playCastle();
    else playMove();
    if (new Chess(message.fen).inCheck()) window.setTimeout(() => playCheck(), 100);
  }, [applyRoomState]);

  const handleWsMessage = useCallback((message: WsResponse) => {
    if (message.type === 'profile') {
      setProfileName(message.name);
      setProfileColor(message.color);
      return;
    }
    if (message.type === 'room_created' || message.type === 'room_state' || message.type === 'player_joined') {
      applyRoomState(message);
      return;
    }
    if (message.type === 'move_made') {
      applyMoveMade(message);
      return;
    }
    if (message.type === 'chat_received') {
      const chatMessage: ChatMessage = {
        id: message.id, playerId: message.playerId, playerName: message.playerName,
        color: message.color, text: message.text, teamChat: message.teamChat,
        side: message.side, teamId: message.teamId, timestamp: message.timestamp,
      };
      setChatMessages(previous => previous.some(item => item.id === chatMessage.id) ? previous : [...previous, chatMessage]);
      return;
    }
    if (message.type === 'arrow_drawn') {
      if (message.teamId !== teamOfSide(playerColorRef.current)) return;
      setArrows(previous => [...previous, { from: message.from, to: message.to, color: message.color, teamId: message.teamId }]);
      return;
    }
    if (message.type === 'arrows_cleared') {
      setArrows(previous => previous.filter(arrow => arrow.teamId !== message.teamId));
      return;
    }
    if (message.type === 'timers_updated') {
      timersRef.current = message.timers;
      setTimers(message.timers);
      activePlayerIdRef.current = message.activePlayerId;
      setActivePlayerId(message.activePlayerId);
      return;
    }
    if (message.type === 'draw_offered') {
      setDrawOffer({ playerId: message.playerId, playerName: message.playerName, teamId: message.teamId });
      setToast({ text: message.playerId === myPlayerIdRef.current ? 'Ничья предложена' : `${message.playerName} предлагает ничью`, error: false });
      return;
    }
    if (message.type === 'game_over') {
      finishGame(message.result, message.reason);
      return;
    }
    if (message.type === 'error') {
      setToast({ text: message.message, error: true });
      if (pendingRoomCodeRef.current || pendingCreateRef.current) setJoinMessage({ text: message.message, error: true });
      return;
    }
    if (message.type === 'room_left') {
      onlineRef.current = false;
      setOnline(false);
      setRoomStatus('waiting');
    }
  }, [applyRoomState, applyMoveMade, finishGame]);

  useEffect(() => onWsMessage(handleWsMessage), [handleWsMessage]);
  useEffect(() => onWsStatus(setWsStatus), []);
  useEffect(() => {
    if (!authUser || !online || wsStatus !== 'connected') return;
    const name = usernameFromUser(authUser);
    if (name) sendWs({ type: 'update_profile', name });
  }, [authUser, online, wsStatus]);

  const createOnlineRoom = useCallback(async (settings: GameSettings) => {
    const chosenColor = resolveColor(settings.color);
    pendingCreateRef.current = { settings, color: chosenColor };
    setJoinMessage({ text: 'Подключаемся к серверу…', error: false });
    try {
      await connectWs();
      const sent = sendWs({ type: 'create_room', mode: settings.mode, timeControl: settings.timeControl, preferredColor: chosenColor });
      if (!sent) throw new Error('Не удалось отправить запрос');
    } catch {
      pendingCreateRef.current = null;
      setJoinMessage({ text: 'Сервер недоступен. Проверьте адрес WS или запустите npm run server.', error: true });
      setToast({ text: 'Не удалось создать онлайн-комнату', error: true });
    }
  }, []);

  const joinRoom = useCallback(async (code: string) => {
    const normalized = normalizeCode(code);
    if (normalized.length < 6) {
      setJoinMessage({ text: 'Введите корректный код комнаты (6 символов)', error: true });
      return;
    }
    pendingRoomCodeRef.current = normalized;
    setJoinMessage({ text: 'Подключаемся к комнате…', error: false });
    let playerId: string | undefined;
    try { playerId = localStorage.getItem(`evalchess_player_${normalized}`) || undefined; } catch { /* ignore */ }
    try {
      await connectWs();
      const sent = sendWs({ type: 'join_room', roomId: normalized, playerId });
      if (!sent) throw new Error('Не удалось отправить запрос');
    } catch {
      setJoinMessage({ text: 'Сервер недоступен. Запустите npm run server или укажите ?ws=адрес.', error: true });
      setToast({ text: 'Не удалось войти в комнату', error: true });
    }
  }, []);

  const startLocalGame = useCallback((settings: GameSettings) => {
    disconnectWs();
    const chosenColor = resolveColor(settings.color);
    const fresh = new Chess();
    const initialPlayers: Player[] = settings.mode === '2v2'
      ? [
          makePlayer('opp1', 'Соперник 1', opposite(chosenColor), teamOfSide(opposite(chosenColor)), 0, true),
          makePlayer('opp2', 'Соперник 2', opposite(chosenColor), teamOfSide(opposite(chosenColor)), 1, true),
          makePlayer('me', 'Вы', chosenColor, teamOfSide(chosenColor), 0, false),
          makePlayer('mate', 'Напарник (бот)', chosenColor, teamOfSide(chosenColor), 1, true),
        ]
      : [
          makePlayer('me', 'Вы', chosenColor, teamOfSide(chosenColor), 0, false),
          makePlayer('bot', 'Соперник (бот)', opposite(chosenColor), teamOfSide(opposite(chosenColor)), 0, true),
        ];
    const initialActive = activeForSnapshot(initialPlayers, fresh, 0, settings.mode);
    const code = localCode();
    const initialTimers = [timeSeconds(settings.timeControl), timeSeconds(settings.timeControl)];

    onlineRef.current = false;
    roomCodeRef.current = code;
    myPlayerIdRef.current = 'me';
    playerColorRef.current = chosenColor;
    gameModeRef.current = settings.mode;
    timeControlRef.current = settings.timeControl;
    activePlayerIdRef.current = initialActive?.id || null;
    playersRef.current = initialPlayers;
    gameResultRef.current = null;
    gameRef.current = fresh;
    movesRef.current = [];
    timersRef.current = initialTimers;
    botThinkingRef.current = false;
    pendingCreateRef.current = null;
    pendingRoomCodeRef.current = null;

    setOnline(false);
    setRoomCode(code);
    setMyPlayerId('me');
    setPlayerColor(chosenColor);
    setFlipped(false);
    setGameMode(settings.mode);
    setOpponentType('bot');
    setBotLevel(settings.botLevel);
    setTimeControl(settings.timeControl);
    setPlayers(initialPlayers);
    setGame(fresh);
    setMoves([]);
    setTimers(initialTimers);
    setRoomStatus('playing');
    setActivePlayerId(initialActive?.id || null);
    setGameStarted(false);
    setGameResult(null);
    setResultReason(null);
    setEvalState({ ...INITIAL_EVAL, engine: !getStockfishClient().usingFallback });
    setChatMessages([]);
    setArrows([]);
    setPremove(null);
    setLastMove(null);
    setActiveMoveIndex(-1);
    setDrawOffer(null);
    setBotThinking(false);
    setShowNewGameModal(false);
    setJoinMessage(null);
    setRoomInUrl(null);
    evalRequestRef.current += 1;
  }, []);

  const handleCreateGame = useCallback((settings: GameSettings) => {
    playClick();
    if (settings.opponent === 'friend') void createOnlineRoom(settings);
    else startLocalGame(settings);
  }, [createOnlineRoom, startLocalGame]);

  useEffect(() => {
    const invite = new URLSearchParams(window.location.search).get('room');
    if (invite) {
      setJoinCode(invite);
      void joinRoom(invite);
    }
  }, [joinRoom]);

  useEffect(() => {
    try { localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archives)); } catch { /* storage may be disabled */ }
  }, [archives]);
  useEffect(() => { setSoundsEnabled(soundsEnabled); }, [soundsEnabled]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Execute a saved pre-move only on the local player's exact turn.
  useEffect(() => {
    if (!premove || gameResult || premoveExecutingRef.current) return;
    const active = online ? players.find(player => player.id === activePlayerId) || null : activeForSnapshot(players, game, moves.length, gameMode);
    const isMyTurn = online ? Boolean(myPlayerId) && activePlayerId === myPlayerId : active?.id === myPlayerId;
    if (!isMyTurn || game.turn() !== playerColor) return;
    premoveExecutingRef.current = true;
    try {
      const test = new Chess(game.fen());
      makeMove(test, premove.from, premove.to, premove.promotion);
      if (online) {
        if (!sendWs({ type: 'make_move', from: premove.from, to: premove.to, promotion: premove.promotion })) throw new Error('offline');
      } else {
        const actor = players.find(player => player.id === myPlayerId);
        if (!actor) throw new Error('no player');
        performLocalMove(premove.from, premove.to, premove.promotion, actor);
      }
      setPremove(null);
    } catch {
      setPremove(null);
      setToast({ text: 'Предход стал нелегальным и был отменён', error: true });
    } finally {
      premoveExecutingRef.current = false;
    }
  }, [game, premove, gameResult, online, players, activePlayerId, myPlayerId, playerColor, gameMode, moves.length, performLocalMove]);

  const sendChat = useCallback((text: string, teamChat: boolean) => {
    if (onlineRef.current) {
      if (!sendWs({ type: 'chat_message', text, teamChat })) setToast({ text: 'Сервер недоступен', error: true });
      return;
    }
    const actor = playersRef.current.find(player => player.id === myPlayerIdRef.current);
    const isTeam = teamChat && gameModeRef.current === '2v2';
    const message: ChatMessage = {
      id: `local-chat-${Date.now()}-${Math.random()}`,
      playerId: actor?.id || 'me', playerName: actor?.name || 'Вы', color: actor?.color || '#F97316',
      text, teamChat: isTeam, side: playerColorRef.current, teamId: teamOfSide(playerColorRef.current), timestamp: Date.now(),
    };
    setChatMessages(previous => [...previous, message]);
  }, []);

  const handleArrowDraw = useCallback((from: string, to: string) => {
    if (gameResultRef.current) return;
    if (onlineRef.current) {
      sendWs({ type: 'draw_arrow', from, to, color: '#4F46E5' });
      return;
    }
    if (gameModeRef.current !== '2v2') return;
    const active = activeForSnapshot(playersRef.current, gameRef.current, movesRef.current.length, gameModeRef.current);
    if (!active || active.team !== teamOfSide(playerColorRef.current)) return;
    setArrows(previous => [...previous, { from, to, color: '#4F46E5', teamId: teamOfSide(playerColorRef.current) || 0 }]);
  }, []);

  const copyText = useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setToast({ text: label, error: false });
    } catch {
      setToast({ text: `Скопируйте вручную: ${text}`, error: false });
    }
  }, []);

  const handleResign = useCallback(() => {
    if (!window.confirm('Сдаться? Это завершит партию.')) return;
    if (onlineRef.current) sendWs({ type: 'resign' });
    else finishGame(playerColorRef.current === 'w' ? 'black_wins' : 'white_wins', 'resignation');
  }, [finishGame]);

  const handleDraw = useCallback(() => {
    if (!window.confirm('Предложить ничью?')) return;
    if (onlineRef.current) sendWs({ type: 'offer_draw' });
    else finishGame('draw', 'agreement');
  }, [finishGame]);

  const captured = moves.length ? getCapturedSets(moves) : capturedSetsFromGame(game);
  const relevantMoves = moves.filter(move => move.playerId ? move.playerId === myPlayerId : move.color === playerColor);
  const accuracy = accuracyFromLosses(relevantMoves.map(move => move.cpLoss));

  const mySidePlayers = players.filter(player => player.side === playerColor);
  const otherSidePlayers = players.filter(player => player.side === opposite(playerColor));
  const bottomPool = bottomIsMySide ? mySidePlayers : otherSidePlayers;
  const topPool = bottomIsMySide ? otherSidePlayers : mySidePlayers;
  const bottomPlayer = (bottomIsMySide ? me : bottomPool.find(player => player.id === activePlayerId) || bottomPool[0]) || players[0] || makePlayer('me', 'Вы', playerColor, myTeam, 0, false);
  const topPlayer = (!bottomIsMySide ? me : topPool.find(player => player.id === activePlayerId) || topPool[0]) || players.find(player => player.id !== bottomPlayer.id) || makePlayer('opponent', 'Соперник', opposite(playerColor), myTeam === 0 ? 1 : 0, 0, true);

  const capturedFor = (player: Player) => {
    const by = player.side === 'w' ? captured.white : player.side === 'b' ? captured.black : [];
    const against = player.side === 'w' ? captured.black : player.side === 'b' ? captured.white : [];
    return { pieces: by, diff: materialAdvantage(by, against) };
  };

  const renderPlayerCard = (player: Player, position: 'top' | 'bottom') => {
    const capturedData = capturedFor(player);
    const timerIndex = teamOfSide(player.side) ?? 0;
    const isActive = clockRunning && (gameMode === '2v2' ? activePlayer?.side === player.side : game.turn() === player.side);
    const isMySide = player.side === playerColor;
    return (
      <PlayerCard
        player={player}
        position={position}
        isActive={isActive}
        timer={timers[timerIndex] ?? 0}
        captured={capturedData.pieces}
        materialDiff={capturedData.diff}
        isMe={player.id === myPlayerId}
        teamLabel={isMySide ? 'Оранжевые' : 'Синие'}
        displayName={player.id === myPlayerId ? 'Вы' : gameMode === '1v1' ? 'Соперник' : player.name}
        tone={isMySide ? 'orange' : 'blue'}
        seatLabel={gameMode === '2v2' && player.side ? `${player.side === 'w' ? 'Белые' : 'Чёрные'} ${player.seat + 1}` : undefined}
      />
    );
  };

  const boardDisabled = Boolean(gameResult) || (online ? !myPlayerId || activePlayerId !== myPlayerId : activePlayer?.id !== myPlayerId);
  const resultText = gameResult === 'draw' ? 'Ничья' : gameResult ? (resultForSide(gameResult, playerColor) === 'win' ? 'Победа' : 'Поражение') : '';

  return (
    <div className="app">
      <div className="top-bar">
        <div className="top-bar__left">
          <div className="top-bar__logo">♛ EvalChess</div>
          <div className="top-bar__mode">{gameMode === '2v2' ? 'Дуэль на четверых' : 'Классика 1×1'} · {opponentType === 'bot' ? 'бот' : 'онлайн'}</div>
          <VisitorCounter />
        </div>
        <div className="top-bar__actions">
          <Suspense fallback={<span className="account-chip account-chip--loading">Аккаунт…</span>}>
            <AccountControls onUserChange={setAuthUser} />
          </Suspense>
          <div className="app-tabs">
            {(['play', 'puzzles', 'trainer'] as AppMode[]).map(mode => (
              <button key={mode} className={`btn btn--sm ${appMode === mode ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setAppMode(mode)}>
                {mode === 'play' ? '♟ Игра' : mode === 'puzzles' ? '🧩 Задачи' : '🎓 Тренер'}
              </button>
            ))}
          </div>
          <button className="btn btn--sm btn--ghost" onClick={() => { const next = !areSoundsEnabled(); setSoundsEnabled(next); setSoundsEnabledState(next); playClick(); }} title={soundsEnabled ? 'Выключить звук' : 'Включить звук'}>
            {soundsEnabled ? '🔊' : '🔇'}
          </button>
          <button className="btn btn--primary" onClick={() => { setShowNewGameModal(true); playClick(); }}>Новая партия</button>
        </div>
      </div>

      {appMode === 'puzzles' && <Puzzles onClose={() => setAppMode('play')} />}
      {appMode === 'trainer' && <Trainer games={archives} onClose={() => setAppMode('play')} />}

      {appMode === 'play' && (
        <>
          <div className="game-layout">
            <div className="game-area">
              {renderPlayerCard(topPlayer, 'top')}
              <div className="board-area">
                <ChessBoard
                  game={game}
                  onMove={handleMove}
                  disabled={boardDisabled}
                  arrows={arrows}
                  onArrowDraw={handleArrowDraw}
                  arrowsEnabled={gameMode === '2v2' && !gameResult && Boolean(activePlayer && myTeam !== null && activePlayer.team === myTeam)}
                  playerColor={boardColor}
                  myColor={playerColor}
                  premoveEnabled={!gameResult && Boolean(myPlayerId) && (!online || wsStatus === 'connected')}
                  premove={premove}
                  onPremove={value => { setPremove(value); setToast({ text: 'Предход сохранён', error: false }); }}
                  lastMove={lastMove}
                />
                {botThinking && <div className="thinking-note"><span className="status-bar__dot" />Соперник думает…</div>}
                {premove && <div className="premove-note">Предход: {premove.from}→{premove.to}<button className="btn btn--sm btn--ghost" onClick={() => setPremove(null)}>Отменить</button></div>}
              </div>
              {renderPlayerCard(bottomPlayer, 'bottom')}
              <div className="game-actions">
                <button className="btn btn--sm btn--secondary" onClick={() => { setFlipped(value => !value); playClick(); }}>🔄 Перевернуть доску</button>
                <button className="btn btn--sm btn--secondary" onClick={handleDraw} disabled={Boolean(gameResult)}>½ Предложить ничью</button>
                <button className="btn btn--sm btn--secondary" onClick={handleResign} disabled={Boolean(gameResult)}>🏳️ Сдаться</button>
              </div>
              {drawOffer && (
                <div className="draw-offer">
                  <span>{drawOffer.playerName} предлагает ничью</span>
                  {online && drawOffer.playerId !== myPlayerId && <button className="btn btn--sm btn--primary" onClick={() => sendWs({ type: 'accept_draw' })}>Принять</button>}
                </div>
              )}
              {gameResult && <div className="result-banner"><strong>{resultText}</strong>{resultReason && <span> · {resultReason}</span>}<button className="btn btn--sm btn--primary" onClick={() => setShowNewGameModal(true)}>Новая партия</button></div>}
            </div>

            <div className="right-column">
              <div className="card game-side-card">
                <div className="status-bar">
                  <div className="status-bar__live"><div className="status-bar__dot" /><span className="status-bar__text">{online ? (wsStatus === 'connected' ? 'ONLINE' : 'CONNECTING') : 'LOCAL'}</span></div>
                  <button className="status-bar__room" onClick={() => copyText(roomCode, 'Код скопирован')}>{roomCode}</button>
                </div>
                <OpeningIndicator game={game} />
                <div className="side-tabs">
                  <button className={sideTab === 'moves' ? 'active' : ''} onClick={() => setSideTab('moves')}>Ходы и анализ</button>
                  <button className={sideTab === 'chat' ? 'active' : ''} onClick={() => setSideTab('chat')}>Чат</button>
                </div>
                {sideTab === 'chat' ? (
                  <ChatPanel messages={chatMessages} onSend={sendChat} mySide={playerColor} teamEnabled={gameMode === '2v2'} />
                ) : (
                  <>
                    <MovesList moves={moves} activeMoveIndex={activeMoveIndex} onMoveClick={setActiveMoveIndex} />
                    <EvalSection eval={evalState} accuracy={accuracy} />
                  </>
                )}
                <div className="invite-widget">
                  <div className="invite-widget__title">Пригласить в комнату</div>
                  <div className="invite-widget__code">
                    <span className="invite-widget__code-value">{roomCode}</span>
                    <button className="invite-widget__copy" onClick={() => copyText(buildInviteLink(roomCode), 'Ссылка скопирована')}>Копировать ссылку</button>
                  </div>
                  <div className="join-room-row">
                    <input className="invite-widget__input" placeholder="N4NS-MY" value={joinCode} onChange={event => setJoinCode(event.target.value.toUpperCase().slice(0, 7))} onKeyDown={event => event.key === 'Enter' && void joinRoom(joinCode)} />
                    <button className="invite-widget__copy" onClick={() => void joinRoom(joinCode)}>Войти</button>
                  </div>
                  {joinMessage && <div className={`join-message ${joinMessage.error ? 'join-message--error' : ''}`}>{joinMessage.text}</div>}
                  {profileName && <div className="profile-mini">{profileName}{profileColor ? ` · ${profileColor}` : ''}</div>}
                </div>
              </div>
              {gameMode === '2v2' && (
                <TeamManager
                  players={players}
                  isAdmin={online && Boolean(me?.isAdmin)}
                  onAssign={assignments => { sendWs({ type: 'assign_players', assignments }); }}
                />
              )}
            </div>
          </div>
          <GameArchive games={archives} onGameClick={setReplayGame} onCreateRoom={() => setShowNewGameModal(true)} />
        </>
      )}

      {showNewGameModal && <NewGameModal onClose={() => setShowNewGameModal(false)} onCreate={handleCreateGame} error={joinMessage?.error ? joinMessage.text : undefined} />}
      {replayGame && <ReplayModal game={replayGame} onClose={() => setReplayGame(null)} />}
      {toast && <div className={`copy-toast ${toast.error ? 'copy-toast--error' : ''}`} role="status">{toast.text}</div>}
    </div>
  );
}

export default function App() {
  return <ErrorBoundary><AppInner /></ErrorBoundary>;
}
