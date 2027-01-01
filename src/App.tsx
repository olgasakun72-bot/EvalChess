import { useState, useEffect, useCallback } from 'react';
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
import { evaluatePositionWithBestMove } from './lib/stockfish';
import { classifyMove, calculateCpLoss } from './lib/evaluation';
import type { 
  Player, MoveRecord, ChatMessage, Arrow, EvalState, 
  ArchivedGame, GameMode 
} from './lib/types';
import { recordPageView, recordTodayVisit, getSessionId } from './lib/counter';

type AppMode = 'play' | 'puzzles' | 'trainer';

function AppInner() {
  // Track unique session (for deduplication)
  useEffect(() => {
    recordPageView();
    recordTodayVisit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sessionId = getSessionId();
  void sessionId; // used by counter lib

  const [appMode, setAppMode] = useState<AppMode>('play');
  const [gameMode, setGameMode] = useState<GameMode>('1v1');
  const [game, setGame] = useState(new Chess());
  const [players, setPlayers] = useState<Player[]>([
    { id: '1', name: 'Вы', rating: 1500, color: 'orange', team: 1 },     // WHITE — bottom
    { id: '2', name: 'Соперник', rating: 1480, color: 'blue', team: 0 }  // BLACK — top
  ]);
  const [turnIndex, setTurnIndex] = useState(0);
  const [timers, setTimers] = useState<number[]>([600, 600]);
  const [gameStarted, setGameStarted] = useState(false);
  const [botThinking, setBotThinking] = useState(false);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [roomCode, setRoomCode] = useState<string>('A8F2-C1');
  const [joinCode, setJoinCode] = useState<string>('');
  const [joinMessage, setJoinMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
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

  const updateEval = useCallback((fen: string) => {
    try {
      const result = evaluatePositionWithBestMove(fen);
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '—',
        depth: result.depth,
        mate: result.mate
      });
      return result;
    } catch { return null; }
  }, []);

  useEffect(() => { updateEval(new Chess().fen()); }, []);

  // Timer countdown — only after first move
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

  // Bot opponent for 1v1 — plays for BLACK automatically
  useEffect(() => {
    if (gameMode !== '1v1' || game.isGameOver() || botThinking) return;
    if (game.turn() !== 'b') return;
    if (!gameStarted) return;

    setBotThinking(true);
    const timeout = setTimeout(() => {
      try {
        const gameCopy = new Chess(game.fen());
        const result = evaluatePositionWithBestMove(gameCopy.fen());
        if (!result.bestMove) { setBotThinking(false); return; }
        const from = result.bestMove.slice(0, 2);
        const to = result.bestMove.slice(2, 4);
        const promotion = result.bestMove[4] || 'q';
        const move = gameCopy.move({ from, to, promotion: promotion as any });
        if (!move) { setBotThinking(false); return; }

        const newEval = evaluatePositionWithBestMove(gameCopy.fen());
        setEvalState({
          score: newEval.score,
          bestMove: newEval.bestMove || '—',
          depth: newEval.depth,
          mate: newEval.mate
        });

        const moveRecord: MoveRecord = {
          san: move.san, from, to,
          color: move.color,
          playerIndex: 1,
          evaluation: newEval.score,
          bestMove: newEval.bestMove,
          cpLoss: 0,
          classification: null
        };

        setMoves(prev => [...prev, moveRecord]);
        setLastMove({ from, to });
        setGame(gameCopy);
        setTurnIndex(0);
        setArrows([]);
        setActiveMoveIndex(prev => prev + 1);

        if (gameCopy.isGameOver()) {
          const result = gameCopy.isCheckmate() ? 'loss' : 'draw';
          const archive: ArchivedGame = {
            id: Date.now().toString(),
            date: new Date().toISOString().split('T')[0],
            mode: gameMode,
            players: players.map(p => p.name),
            result: result as any,
            pgn: gameCopy.pgn(),
            moves: [...moves, moveRecord],
            accuracy: { 'Вы': 85, 'Соперник': 78 }
          };
          setArchives(prev => [archive, ...prev]);
        }
      } catch { /* */ }
      setBotThinking(false);
    }, 700 + Math.random() * 800); // Simulate thinking
    return () => clearTimeout(timeout);
  }, [game, gameMode, gameStarted, botThinking]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    // In 1v1 mode player can only move WHITE pieces
    if (gameMode === '1v1' && game.turn() !== 'w') return false;
    
    try {
      const gameCopy = new Chess(game.fen());
      const move = gameCopy.move({ from, to, promotion: (promotion as any) || 'q' });
      if (!move) return false;

      const evalBefore = evalState?.score || 0;
      const newEval = evaluatePositionWithBestMove(gameCopy.fen());

      const cpLoss = calculateCpLoss(evalBefore, newEval.score);
      const classification = classifyMove(cpLoss, false);

      const moveRecord: MoveRecord = {
        san: move.san, from, to,
        color: move.color,
        playerIndex: turnIndex,
        evaluation: newEval.score,
        bestMove: newEval.bestMove,
        cpLoss, classification
      };

      setMoves(prev => [...prev, moveRecord]);
      setActiveMoveIndex(moves.length);
      setLastMove({ from, to });
      setGame(gameCopy);
      setEvalState({
        score: newEval.score,
        bestMove: newEval.bestMove || '—',
        depth: newEval.depth,
        mate: newEval.mate
      });

      if (!gameStarted) setGameStarted(true);

      const nextTurn = gameCopy.turn() === 'w' ? 0 : 1;
      setTurnIndex(nextTurn);
      setArrows([]);

      if (gameCopy.isGameOver()) {
        const result = gameCopy.isCheckmate()
          ? (move.color === 'w' ? 'win' : 'loss')
          : 'draw';
        const archive: ArchivedGame = {
          id: Date.now().toString(),
          date: new Date().toISOString().split('T')[0],
          mode: gameMode,
          players: players.map(p => p.name),
          result: result as any,
          pgn: gameCopy.pgn(),
          moves: [...moves, moveRecord],
          accuracy: { 'Вы': 85, 'Соперник': 78 }
        };
        setArchives(prev => [archive, ...prev]);
      }
      return true;
    } catch { return false; }
  }, [game, turnIndex, players, evalState, moves, gameMode, gameStarted]);

  const handleArrowDraw = useCallback((from: string, to: string) => {
    const currentPlayer = players[turnIndex];
    const arrow: Arrow = {
      from, to,
      color: currentPlayer.team === 0 ? '#3B82F6' : '#F97316',
      teamId: currentPlayer.team
    };
    setArrows(prev => [...prev, arrow]);
  }, [turnIndex, players]);

  const handleChatSend = useCallback((text: string, teamChat: boolean) => {
    const msg: ChatMessage = {
      id: Date.now().toString(),
      playerName: players[turnIndex]?.name || 'Игрок',
      text, teamChat,
      teamId: players[turnIndex]?.team || 0,
      timestamp: Date.now()
    };
    setChatMessages(prev => [...prev, msg]);
  }, [turnIndex, players]);

  const handleJoinRoom = useCallback(() => {
    const code = joinCode.trim().toUpperCase();
    if (!code) { setJoinMessage({ text: 'Введите код комнаты', error: true }); return; }
    if (code.length < 6) { setJoinMessage({ text: 'Код должен содержать 6 символов', error: true }); return; }
    setRoomCode(code);
    setGameStarted(false);
    setGame(new Chess());
    setMoves([]);
    setChatMessages([]);
    setArrows([]);
    setTurnIndex(0);
    setTimers([600, 600]);
    setJoinMessage({ text: `Вы подключились к комнате ${code}`, error: false });
  }, [joinCode]);

  const handleCreateRoom = useCallback((mode: GameMode, playerName: string) => {
    setGameMode(mode);
    const initialPlayers: Player[] = mode === '2v2' ? [
      { id: '1', name: 'Соперник 1', rating: 1480, color: 'blue', team: 0 },
      { id: '2', name: 'Соперник 2', rating: 1520, color: 'blue', team: 0 },
      { id: '3', name: playerName, rating: 1500, color: 'orange', team: 1 },
      { id: '4', name: 'Напарник', rating: 1450, color: 'orange', team: 1 }
    ] : [
      { id: '1', name: 'Соперник (бот)', rating: 1480, color: 'blue', team: 0 },
      { id: '2', name: playerName, rating: 1500, color: 'orange', team: 1 }
    ];
    setPlayers(initialPlayers);
    setGame(new Chess());
    setMoves([]);
    setChatMessages([]);
    setArrows([]);
    setTurnIndex(0);
    setTimers([600, 600]);
    setGameStarted(false);
    setRoomCode(Math.random().toString(36).substring(2, 8).toUpperCase());
    setShowCreateModal(false);
  }, []);

  const topPlayer = players[1];     // Black — top
  const bottomPlayer = players[0];  // White — bottom
  const activeTeamPlayer = gameMode === '2v2'
    ? players.filter(p => p.team === players[turnIndex].team).map(p => p.name).join(' + ')
    : players[turnIndex].name;

  return (
    <div className="app">
      {/* Top Bar */}
      <div className="top-bar">
        <div className="top-bar__left">
          <div className="top-bar__logo">♛ EvalChess</div>
          <div className="top-bar__mode">
            {gameMode === '2v2' ? 'Дуэль на четверых' : 'Классика 1×1'}
          </div>
          <div className="top-bar__control">10+5</div>
          <VisitorCounter />
        </div>
        <div className="top-bar__actions">
          {/* Mode switcher: Play / Puzzles / Trainer */}
          <div style={{ display: 'flex', background: '#F3F4F6', borderRadius: 10, padding: 3, marginRight: 8 }}>
            <button
              className={`btn btn--sm ${appMode === 'play' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('play')}
            >
              ♟ Игра
            </button>
            <button
              className={`btn btn--sm ${appMode === 'puzzles' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('puzzles')}
            >
              🧩 Задачи
            </button>
            <button
              className={`btn btn--sm ${appMode === 'trainer' ? 'btn--primary' : 'btn--ghost'}`}
              onClick={() => setAppMode('trainer')}
            >
              🎓 Тренер
            </button>
          </div>

          {/* 1v1 / 2v2 switcher (only in play mode) */}
          {appMode === 'play' && (
            <div style={{ display: 'flex', background: '#F3F4F6', borderRadius: 10, padding: 3, marginRight: 8 }}>
              <button
                className={`btn btn--sm ${gameMode === '1v1' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => handleCreateRoom('1v1', 'Вы')}
              >
                1 × 1
              </button>
              <button
                className={`btn btn--sm ${gameMode === '2v2' ? 'btn--primary' : 'btn--ghost'}`}
                onClick={() => handleCreateRoom('2v2', 'Вы')}
              >
                2 × 2
              </button>
            </div>
          )}

          <button className="btn btn--secondary" onClick={() => setShowCreateModal(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="20" y1="8" x2="20" y2="14" />
              <line x1="23" y1="11" x2="17" y2="11" />
            </svg>
            Пригласить игроков
          </button>
          <button className="btn btn--primary" onClick={() => handleCreateRoom(gameMode, 'Вы')}>
            Новая партия
          </button>
        </div>
      </div>

      {/* Main content based on mode */}
      {appMode === 'puzzles' && <Puzzles onClose={() => setAppMode('play')} />}
      {appMode === 'trainer' && <Trainer onClose={() => setAppMode('play')} />}

      {appMode === 'play' && (
        <>
          <div className="game-layout">
            <div className="game-area">
              <PlayerCard
                player={topPlayer}
                isActive={game.turn() === 'b' && gameStarted && !botThinking}
                timer={timers[1]}
                position="top"
              />

              <div className="board-area">
                <ChessBoard
                  game={game}
                  onMove={handleMove}
                  disabled={game.isGameOver() || (gameMode === '1v1' && game.turn() === 'b') || botThinking}
                  arrows={arrows}
                  onArrowDraw={handleArrowDraw}
                  playerColor="w"
                  lastMove={lastMove}
                />
                {botThinking && (
                  <div style={{ textAlign: 'center', marginTop: 12, fontSize: 13, color: '#6B7280' }}>
                    <span className="status-bar__dot" style={{ display: 'inline-block', marginRight: 6 }} />
                    Соперник думает…
                  </div>
                )}
              </div>

              <PlayerCard
                player={bottomPlayer}
                isActive={game.turn() === 'w' && gameStarted}
                timer={timers[0]}
                position="bottom"
              />
            </div>

            <div className="right-column">
              <div className="card">
                <div className="status-bar">
                  <div className="status-bar__live">
                    <div className="status-bar__dot" />
                    <span className="status-bar__text">LIVE</span>
                  </div>
                  <div className="status-bar__room" onClick={() => navigator.clipboard.writeText(roomCode).catch(() => {})}>
                    {roomCode}
                  </div>
                </div>

                <div className="tabs">
                  <button className="tab tab--active">Ходы</button>
                  <button className="tab">
                    Чат {chatMessages.length > 0 && <span className="tab__count">{chatMessages.length}</span>}
                  </button>
                </div>

                <MovesList moves={moves} activeMoveIndex={activeMoveIndex} onMoveClick={setActiveMoveIndex} />
                <EvalSection eval={evalState} />

                {gameMode === '2v2' && (
                  <div className="team-activity">
                    <div className="team-activity__icon">💭</div>
                    <div className="team-activity__text">
                      <strong>{activeTeamPlayer}</strong> — вместе думают
                    </div>
                  </div>
                )}

                <ChatPanel
                  messages={chatMessages}
                  onSend={handleChatSend}
                  playerName={players[turnIndex]?.name || 'Игрок'}
                  teamId={players[turnIndex]?.team || 0}
                />

                <div className="invite-widget">
                  <div className="invite-widget__title">Пригласить напарника</div>
                  <div className="invite-widget__code">
                    <div className="invite-widget__code-value">{roomCode}</div>
                    <button className="invite-widget__copy" onClick={() => navigator.clipboard.writeText(roomCode).catch(() => {})}>
                      Копировать
                    </button>
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
                    <input
                      className="invite-widget__input"
                      placeholder="Введите код"
                      value={joinCode}
                      onChange={e => setJoinCode(e.target.value.toUpperCase().slice(0, 7))}
                      onKeyDown={e => e.key === 'Enter' && handleJoinRoom()}
                      style={{
                        flex: 1, padding: '8px 12px', border: '1px solid var(--border)',
                        borderRadius: 10, fontSize: 13, fontFamily: "'JetBrains Mono', monospace",
                        fontWeight: 700, letterSpacing: 1, outline: 'none'
                      }}
                    />
                    <button className="invite-widget__copy" onClick={handleJoinRoom} style={{ whiteSpace: 'nowrap' }}>
                      Войти
                    </button>
                  </div>
                  {joinMessage && (
                    <div style={{ marginTop: 8, fontSize: 12, color: joinMessage.error ? '#EF4444' : '#22C55E' }}>
                      {joinMessage.text}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          <GameArchive games={archives} onGameClick={() => {}} onCreateRoom={() => setShowCreateModal(true)} />
        </>
      )}

      {showCreateModal && (
        <CreateRoomModal onClose={() => setShowCreateModal(false)} onCreate={handleCreateRoom} />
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
