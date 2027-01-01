import { useState, useEffect, useCallback, useRef } from 'react';
import { Chess } from 'chess.js';
import ChessBoard from './components/ChessBoard';
import PlayerCard from './components/PlayerCard';
import MovesList from './components/MovesList';
import EvalSection from './components/EvalSection';
import GameArchive from './components/GameArchive';
import NewGameModal, { type GameSettings } from './components/NewGameModal';
import Puzzles from './components/Puzzles';
import Trainer from './components/Trainer';
import VisitorCounter from './components/VisitorCounter';
import ErrorBoundary from './components/ErrorBoundary';
import { evaluatePositionWithBestMove } from './lib/stockfish';
import { classifyMove, calculateCpLoss } from './lib/evaluation';
import { playMove, playCapture, playCastle, playCheck, playGameOver, playClick, setSoundsEnabled, areSoundsEnabled } from './lib/sounds';
import type { Player, MoveRecord, Arrow, EvalState, ArchivedGame, GameMode, PieceColor } from './lib/types';
import { recordPageView, recordTodayVisit } from './lib/counter';

type AppMode = 'play' | 'puzzles' | 'trainer';

function makePlayer(id: string, name: string, side: PieceColor | null, team: number | null, isBot = false): Player {
  return {
    id, name,
    color: side === 'w' ? '#F97316' : '#3B82F6',
    side, team, seat: 0,
    isAdmin: false, isBot, connected: true,
    rating: 1500
  };
}

function AppInner() {
  useEffect(() => { recordPageView(); recordTodayVisit(); }, []);

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [gameMode, setGameMode] = useState<GameMode>('1v1');
  const [game, setGame] = useState(new Chess());
  const [players, setPlayers] = useState<Player[]>([
    makePlayer('1', 'Соперник', 'b', 0, true),
    makePlayer('2', 'Вы', 'w', 1, false),
  ]);
  const [timers, setTimers] = useState<number[]>([600, 600]);
  const [gameStarted, setGameStarted] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [botLevel, setBotLevel] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [playerColor, setPlayerColor] = useState<'w' | 'b'>('w');
  const [flipped, setFlipped] = useState(false);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [roomCode, setRoomCode] = useState<string>('A8F2-C1');
  const [joinCode, setJoinCode] = useState<string>('');
  const [joinMessage, setJoinMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [showNewGameModal, setShowNewGameModal] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [activeMoveIndex, setActiveMoveIndex] = useState(-1);
  const [archives, setArchives] = useState<ArchivedGame[]>([
    {
      id: '1', date: '2024-12-28', mode: '2v2',
      players: ['Алексей', 'Мария', 'Дмитрий', 'Елена'],
      result: 'win', pgn: '1. e4 e5 2. Nf3 Nc6', moves: [],
      accuracy: { 'Алексей': 85, 'Мария': 78 }
    }
  ]);
  const [soundsEnabled, setSoundsEnabledState] = useState(true);
  const [capturedWhite, setCapturedWhite] = useState<string[]>([]);
  const [capturedBlack, setCapturedBlack] = useState<string[]>([]);

  const updateEval = useCallback((fen: string) => {
    try {
      const result = evaluatePositionWithBestMove(fen);
      setEvalState({ score: result.score, bestMove: result.bestMove || '—', depth: result.depth, mate: result.mate });
      return result;
    } catch { return null; }
  }, []);

  useEffect(() => { updateEval(new Chess().fen()); }, []);

  useEffect(() => {
    if (game.isGameOver() || !gameStarted) return;
    const interval = setInterval(() => {
      setTimers(prev => {
        const nt = [...prev];
        const activeIdx = game.turn() === 'w' ? 0 : 1;
        if (nt[activeIdx] > 0) nt[activeIdx]--;
        return nt;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [gameStarted, game]);

  useEffect(() => {
    if (gameMode !== '1v1' || game.isGameOver() || botThinking || !gameStarted) return;
    const botColor = playerColor === 'w' ? 'b' : 'w';
    if (game.turn() !== botColor) return;
    setBotThinking(true);
    const delay = botLevel === 'easy' ? 500 : botLevel === 'medium' ? 900 : 1400;
    const timeout = setTimeout(() => {
      try {
        const gameCopy = new Chess(game.fen());
        const result = evaluatePositionWithBestMove(gameCopy.fen());
        if (!result.bestMove) { setBotThinking(false); return; }
        let moveStr = result.bestMove;
        if (botLevel === 'easy' && Math.random() < 0.35) {
          const legal = gameCopy.moves({ verbose: true });
          const r = legal[Math.floor(Math.random() * legal.length)];
          moveStr = r.from + r.to;
        }
        const from = moveStr.slice(0, 2);
        const to = moveStr.slice(2, 4);
        const promotion = moveStr[4] || 'q';
        const move = gameCopy.move({ from, to, promotion: promotion as any });
        if (!move) { setBotThinking(false); return; }

        if (move.captured) playCapture();
        else if (move.san.includes('O-O')) playCastle();
        else playMove();
        if (gameCopy.inCheck()) setTimeout(() => playCheck(), 100);

        const newEval = evaluatePositionWithBestMove(gameCopy.fen());
        setEvalState({ score: newEval.score, bestMove: newEval.bestMove || '—', depth: newEval.depth, mate: newEval.mate });
        setMoves(prev => [...prev, { san: move.san, from, to, color: move.color, playerIndex: 1, evaluation: newEval.score, bestMove: newEval.bestMove, cpLoss: 0, classification: null }]);
        setLastMove({ from, to });
        setGame(gameCopy);
        setArrows([]);
        setActiveMoveIndex(prev => prev + 1);

        if (move.captured) {
          const key = move.color === 'w' ? 'b' + move.captured.toUpperCase() : 'w' + move.captured.toUpperCase();
          if (move.color === 'w') setCapturedWhite(p => [...p, key]);
          else setCapturedBlack(p => [...p, key]);
        }

        if (gameCopy.isGameOver()) {
          const isWin = move.color === playerColor;
          playGameOver(isWin);
          const resultStr = gameCopy.isCheckmate() ? (isWin ? 'win' : 'loss') : 'draw';
          setArchives(prev => [{ id: Date.now().toString(), date: new Date().toISOString().split('T')[0], mode: gameMode, players: players.map(p => p.name), result: resultStr as any, pgn: gameCopy.pgn(), moves: [], accuracy: { 'Вы': 85, 'Соперник': 78 } }, ...prev]);
        }
      } catch { /* */ }
      setBotThinking(false);
    }, delay);
    return () => clearTimeout(timeout);
  }, [game, gameMode, gameStarted, botThinking, botLevel, playerColor, players]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    try {
      const gameCopy = new Chess(game.fen());
      const move = gameCopy.move({ from, to, promotion: (promotion as any) || 'q' });
      if (!move) return false;

      if (move.captured) playCapture();
      else if (move.san.includes('O-O') || move.san.includes('O-O-O')) playCastle();
      else playMove();
      if (gameCopy.inCheck()) setTimeout(() => playCheck(), 100);

      if (move.captured) {
        const key = move.color === 'w' ? 'b' + move.captured.toUpperCase() : 'w' + move.captured.toUpperCase();
        if (move.color === 'w') setCapturedWhite(p => [...p, key]);
        else setCapturedBlack(p => [...p, key]);
      }

      const evalBefore = evalState?.score || 0;
      const newEval = evaluatePositionWithBestMove(gameCopy.fen());
      const cpLoss = calculateCpLoss(evalBefore, newEval.score);
      const classification = classifyMove(cpLoss, false);

      setMoves(prev => [...prev, { san: move.san, from, to, color: move.color, playerIndex: 0, evaluation: newEval.score, bestMove: newEval.bestMove, cpLoss, classification }]);
      setLastMove({ from, to });
      setGame(gameCopy);
      setEvalState({ score: newEval.score, bestMove: newEval.bestMove || '—', depth: newEval.depth, mate: newEval.mate });

      if (!gameStarted) setGameStarted(true);
      setArrows([]);
      setActiveMoveIndex(prev => prev + 1);

      if (gameCopy.isGameOver()) {
        const isWin = move.color === playerColor;
        playGameOver(isWin);
        const resultStr = gameCopy.isCheckmate() ? (isWin ? 'win' : 'loss') : 'draw';
        setArchives(prev => [{ id: Date.now().toString(), date: new Date().toISOString().split('T')[0], mode: gameMode, players: players.map(p => p.name), result: resultStr as any, pgn: gameCopy.pgn(), moves: [], accuracy: { 'Вы': 85, 'Соперник': 78 } }, ...prev]);
      }
      return true;
    } catch { return false; }
  }, [game, evalState, gameMode, playerColor, gameStarted, players]);

  const handleArrowDraw = useCallback((from: string, to: string) => {
    setArrows(prev => [...prev, { from, to, color: playerColor === 'w' ? '#3B82F6' : '#F97316', teamId: 0 }]);
  }, [playerColor]);

  const handleCreateGame = useCallback((settings: GameSettings) => {
    setGameMode(settings.mode);
    setBotLevel(settings.botLevel);
    const chosenColor: 'w' | 'b' = settings.color === 'random'
      ? (Math.random() < 0.5 ? 'w' : 'b')
      : (settings.color === 'white' ? 'w' : 'b');
    setPlayerColor(chosenColor);
    setFlipped(chosenColor === 'b');

    const initialPlayers = settings.mode === '2v2'
      ? [
          makePlayer('1', 'Соперник 1', 'b', 0, true),
          makePlayer('2', 'Соперник 2', 'b', 0, true),
          makePlayer('3', 'Вы', chosenColor, 1, false),
          makePlayer('4', 'Напарник', chosenColor, 1, false),
        ]
      : [
          makePlayer('1', 'Соперник' + (settings.opponent === 'bot' ? ' (бот)' : ''), chosenColor === 'w' ? 'b' : 'w', 0, settings.opponent === 'bot'),
          makePlayer('2', 'Вы', chosenColor, 1, false),
        ];
    setPlayers(initialPlayers);
    setGame(new Chess());
    setMoves([]);
    setArrows([]);
    const [min, sec] = settings.timeControl.split('+').map(Number);
    const total = min * 60 + (sec || 0);
    setTimers([total, total]);
    setGameStarted(false);
    setRoomCode(Math.random().toString(36).substring(2, 8).toUpperCase());
    setShowNewGameModal(false);
    setCapturedWhite([]);
    setCapturedBlack([]);
    updateEval(new Chess().fen());
  }, []);

  const handleJoinRoom = useCallback(() => {
    const code = joinCode.trim().toUpperCase();
    if (!code) { setJoinMessage({ text: 'Введите код комнаты', error: true }); return; }
    if (code.length < 6) { setJoinMessage({ text: 'Код должен содержать 6 символов', error: true }); return; }
    setRoomCode(code);
    setGameStarted(false);
    setGame(new Chess());
    setMoves([]);
    setArrows([]);
    setTimers([600, 600]);
    setJoinMessage({ text: `Вы подключились к комнате ${code}`, error: false });
    setCapturedWhite([]);
    setCapturedBlack([]);
    updateEval(new Chess().fen());
  }, [joinCode]);

  const topPlayer = players.find(p => p.side !== playerColor) || players[0];
  const bottomPlayer = players.find(p => p.side === playerColor) || players[1] || players[0];

  return (
    <div className="app">
      <div className="top-bar">
        <div className="top-bar__left">
          <div className="top-bar__logo">♛ EvalChess</div>
          <div className="top-bar__mode">{gameMode === '2v2' ? 'Дуэль на четверых' : 'Классика 1×1'}</div>
          <VisitorCounter />
        </div>
        <div className="top-bar__actions">
          <div style={{ display: 'flex', background: '#F3F4F6', borderRadius: 10, padding: 3, marginRight: 8 }}>
            {(['play', 'puzzles', 'trainer'] as AppMode[]).map(m => (
              <button key={m} className={`btn btn--sm ${appMode === m ? 'btn--primary' : 'btn--ghost'}`} onClick={() => setAppMode(m)}>
                {m === 'play' ? '♟ Игра' : m === 'puzzles' ? '🧩 Задачи' : '🎓 Тренер'}
              </button>
            ))}
          </div>
          <button className="btn btn--sm btn--ghost" onClick={() => { const n = !areSoundsEnabled(); setSoundsEnabled(n); setSoundsEnabledState(n); playClick(); }} title={soundsEnabled ? 'Выключить звук' : 'Включить звук'}>
            {soundsEnabled ? '🔊' : '🔇'}
          </button>
          <button className="btn btn--primary" onClick={() => { setShowNewGameModal(true); playClick(); }}>Новая партия</button>
        </div>
      </div>

      {appMode === 'puzzles' && <Puzzles onClose={() => setAppMode('play')} />}
      {appMode === 'trainer' && <Trainer onClose={() => setAppMode('play')} />}

      {appMode === 'play' && (
        <>
          <div className="game-layout">
            <div className="game-area">
              <PlayerCard player={topPlayer} isActive={game.turn() !== playerColor && gameStarted} timer={timers[playerColor === 'w' ? 0 : 1]} position="top" />
              <div className="board-area">
                <ChessBoard game={game} onMove={handleMove} disabled={game.isGameOver() || botThinking || (gameMode === '1v1' && game.turn() !== playerColor)} arrows={arrows} onArrowDraw={handleArrowDraw} playerColor={flipped ? 'b' : 'w'} lastMove={lastMove} />
                {botThinking && <div style={{ textAlign: 'center', marginTop: 12, fontSize: 13, color: '#6B7280' }}><span className="status-bar__dot" style={{ display: 'inline-block', marginRight: 6 }} />Соперник думает…</div>}
              </div>
              <PlayerCard player={bottomPlayer} isActive={game.turn() === playerColor && gameStarted} timer={timers[playerColor === 'w' ? 1 : 0]} position="bottom" />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
                <button className="btn btn--sm btn--secondary" onClick={() => setFlipped(f => !f)}>🔄 Перевернуть</button>
                <button className="btn btn--sm btn--secondary" onClick={() => alert('Ничья предложена')}>½ Ничья</button>
                <button className="btn btn--sm btn--secondary" onClick={() => { if (window.confirm('Сдаться?')) alert('Вы сдались'); }}>🏳️ Сдаться</button>
              </div>
            </div>

            <div className="right-column">
              <div className="card">
                <div className="status-bar">
                  <div className="status-bar__live"><div className="status-bar__dot" /><span className="status-bar__text">LIVE</span></div>
                  <div className="status-bar__room" onClick={() => navigator.clipboard.writeText(roomCode).catch(() => {})}>{roomCode}</div>
                </div>
                <MovesList moves={moves} activeMoveIndex={activeMoveIndex} onMoveClick={setActiveMoveIndex} />
                <EvalSection eval={evalState} />
                <div className="invite-widget">
                  <div className="invite-widget__title">Пригласить в комнату</div>
                  <div className="invite-widget__code">
                    <div className="invite-widget__code-value">{roomCode}</div>
                    <button className="invite-widget__copy" onClick={() => navigator.clipboard.writeText(roomCode).catch(() => {})}>Копировать</button>
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                    <input className="invite-widget__input" placeholder="Введите код" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 7))} onKeyDown={e => e.key === 'Enter' && handleJoinRoom()} style={{ flex: 1, padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 10, fontSize: 13, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, letterSpacing: 1, outline: 'none' }} />
                    <button className="invite-widget__copy" onClick={handleJoinRoom} style={{ whiteSpace: 'nowrap' }}>Войти</button>
                  </div>
                  {joinMessage && <div style={{ marginTop: 8, fontSize: 12, color: joinMessage.error ? '#EF4444' : '#22C55E' }}>{joinMessage.text}</div>}
                </div>
              </div>
            </div>
          </div>
          <GameArchive games={archives} onGameClick={() => {}} onCreateRoom={() => setShowNewGameModal(true)} />
        </>
      )}

      {showNewGameModal && <NewGameModal onClose={() => setShowNewGameModal(false)} onCreate={handleCreateGame} />}
    </div>
  );
}

export default function App() {
  return (<ErrorBoundary><AppInner /></ErrorBoundary>);
}
