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
import { evaluatePositionWithBestMove } from './lib/stockfish';
import { classifyMove, calculateCpLoss } from './lib/evaluation';
import type { 
  Player, MoveRecord, ChatMessage, Arrow, EvalState, 
  ArchivedGame, GameMode 
} from './lib/types';

function App() {
  const [game, setGame] = useState(new Chess());
  const [players, setPlayers] = useState<Player[]>([]);
  const [turnIndex, setTurnIndex] = useState(0);
  const [timers, setTimers] = useState<number[]>([600, 600]);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [roomCode, setRoomCode] = useState<string>('');
  const [gameMode, setGameMode] = useState<GameMode>('1v1');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [activeMoveIndex, setActiveMoveIndex] = useState(-1);
  const [archives, setArchives] = useState<ArchivedGame[]>([
    // Sample archived game
    {
      id: '1',
      date: '2024-12-28',
      mode: '2v2',
      players: ['Алексей', 'Мария', 'Дмитрий', 'Елена'],
      result: 'win',
      pgn: '1. e4 e5 2. Nf3 Nc6',
      moves: [],
      accuracy: { 'Алексей': 85, 'Мария': 78 }
    }
  ]);
  const [replayMode, setReplayMode] = useState(false);
  const [replayGame, setReplayGame] = useState<Chess | null>(null);
  const [replayMoves, setReplayMoves] = useState<MoveRecord[]>([]);
  const [replayIndex, setReplayIndex] = useState(0);

  // Initialize game with players
  useEffect(() => {
    const initialPlayers: Player[] = [
      { id: '1', name: 'Вы', rating: 1500, color: 'blue', team: 0 },
      { id: '2', name: 'Соперник', rating: 1480, color: 'orange', team: 1 }
    ];
    setPlayers(initialPlayers);
    setRoomCode('A8F2-C1');
    updateEval(new Chess().fen());
  }, []);

  // Update evaluation after each move
  const updateEval = useCallback((fen: string) => {
    setTimeout(() => {
      const result = evaluatePositionWithBestMove(fen);
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '—',
        depth: result.depth,
        mate: result.mate
      });
    }, 100);
  }, []);

  // Timer countdown
  useEffect(() => {
    if (game.isGameOver()) return;
    
    const interval = setInterval(() => {
      setTimers(prev => {
        const newTimers = [...prev];
        const currentPlayer = Math.floor(turnIndex / (gameMode === '2v2' ? 2 : 1));
        if (newTimers[currentPlayer] > 0) {
          newTimers[currentPlayer]--;
        }
        return newTimers;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [turnIndex, gameMode, game]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    const gameCopy = new Chess(game.fen());
    const move = gameCopy.move({ from, to, promotion: promotion as any || 'q' });
    
    if (!move) return false;

    // Calculate evaluation before move
    const evalBefore = evalState?.score || 0;
    
    // Update game state
    setGame(gameCopy);
    setLastMove({ from, to });
    
    // Evaluate new position
    const newEval = evaluatePositionWithBestMove(gameCopy.fen());
    setEvalState({
      score: newEval.score,
      bestMove: newEval.bestMove || '—',
      depth: newEval.depth,
      mate: newEval.mate
    });

    // Calculate centipawn loss and classify move
    const cpLoss = calculateCpLoss(evalBefore, newEval.score);
    const classification = classifyMove(cpLoss, false);

    const moveRecord: MoveRecord = {
      san: move.san,
      from,
      to,
      color: move.color,
      playerIndex: turnIndex,
      evaluation: newEval.score,
      bestMove: newEval.bestMove,
      cpLoss,
      classification
    };

    setMoves(prev => [...prev, moveRecord]);
    setActiveMoveIndex(moves.length);

    // Update turn index
    const nextTurn = (turnIndex + 1) % players.length;
    setTurnIndex(nextTurn);

    // Clear arrows after move
    setArrows([]);

    // Check for game over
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
  }, [game, turnIndex, players, evalState, moves, gameMode]);

  const handleArrowDraw = useCallback((from: string, to: string) => {
    // In 2v2 mode, only teammates can see each other's arrows
    const currentPlayer = players[turnIndex];
    const arrow: Arrow = {
      from,
      to,
      color: currentPlayer.color === 'blue' ? '#3B82F6' : '#F97316',
      teamId: currentPlayer.team
    };
    setArrows(prev => [...prev, arrow]);
  }, [turnIndex, players]);

  const handleChatSend = useCallback((text: string, teamChat: boolean) => {
    const msg: ChatMessage = {
      id: Date.now().toString(),
      playerName: players[turnIndex].name,
      text,
      teamChat,
      teamId: players[turnIndex].team,
      timestamp: Date.now()
    };
    setChatMessages(prev => [...prev, msg]);
  }, [turnIndex, players]);

  const handleCreateRoom = useCallback((mode: GameMode, playerName: string, timeControl: string) => {
    setGameMode(mode);
    const initialPlayers: Player[] = mode === '2v2' ? [
      { id: '1', name: playerName, rating: 1500, color: 'blue', team: 0 },
      { id: '2', name: 'Напарник', rating: 1450, color: 'blue', team: 0 },
      { id: '3', name: 'Соперник 1', rating: 1480, color: 'orange', team: 1 },
      { id: '4', name: 'Соперник 2', rating: 1520, color: 'orange', team: 1 }
    ] : [
      { id: '1', name: playerName, rating: 1500, color: 'blue', team: 0 },
      { id: '2', name: 'Соперник', rating: 1480, color: 'orange', team: 1 }
    ];
    
    setPlayers(initialPlayers);
    setGame(new Chess());
    setMoves([]);
    setChatMessages([]);
    setArrows([]);
    setTurnIndex(0);
    setTimers(mode === '2v2' ? [600, 600] : [600, 600]);
    
    const code = Math.random().toString(36).substring(2, 8).toUpperCase();
    setRoomCode(code);
    setShowCreateModal(false);
  }, []);

  const handleGameClick = useCallback((archive: ArchivedGame) => {
    setReplayMode(true);
    setReplayGame(new Chess());
    setReplayMoves(archive.moves);
    setReplayIndex(0);
  }, []);

  const handleReplayMove = useCallback((direction: 'prev' | 'next') => {
    if (!replayGame || replayMoves.length === 0) return;
    
    const newIndex = direction === 'next' 
      ? Math.min(replayIndex + 1, replayMoves.length)
      : Math.max(replayIndex - 1, 0);
    
    setReplayIndex(newIndex);
  }, [replayGame, replayMoves, replayIndex]);

  const currentPlayer = players[turnIndex];
  const topPlayer = players[0];
  const bottomPlayer = players[players.length - 1];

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
          <button className="btn btn--secondary" onClick={() => setShowCreateModal(true)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="20" y1="8" x2="20" y2="14" />
              <line x1="23" y1="11" x2="17" y2="11" />
            </svg>
            Пригласить игроков
          </button>
          <button className="btn btn--primary" onClick={() => setShowCreateModal(true)}>
            Новая партия
          </button>
        </div>
      </div>

      {/* Game Layout */}
      <div className="game-layout">
        {/* Left Column - Game Area */}
        <div className="game-area">
          {/* Top Player */}
          <PlayerCard 
            player={topPlayer} 
            isActive={turnIndex === 0} 
            timer={timers[0]}
            position="top"
          />

          {/* Chess Board */}
          <div className="board-area">
            {replayMode ? (
              <div>
                <ChessBoard 
                  game={replayGame || new Chess()}
                  onMove={() => {}}
                  disabled={true}
                  arrows={[]}
                  playerColor="w"
                  lastMove={null}
                />
                <div className="replay-controls">
                  <button className="replay-btn" onClick={() => handleReplayMove('prev')}>◀</button>
                  <span className="replay-move-number">
                    {replayIndex} / {replayMoves.length}
                  </span>
                  <button className="replay-btn" onClick={() => handleReplayMove('next')}>▶</button>
                  <button className="btn btn--sm btn--secondary" onClick={() => setReplayMode(false)}>
                    Выйти
                  </button>
                </div>
              </div>
            ) : (
              <ChessBoard 
                game={game}
                onMove={handleMove}
                disabled={game.isGameOver()}
                arrows={arrows}
                onArrowDraw={handleArrowDraw}
                playerColor="w"
                lastMove={lastMove}
              />
            )}
          </div>

          {/* Bottom Player */}
          <PlayerCard 
            player={bottomPlayer} 
            isActive={turnIndex === players.length - 1} 
            timer={timers[timers.length - 1]}
            position="bottom"
          />
        </div>

        {/* Right Column - Analytics */}
        <div className="right-column">
          {/* Status Card */}
          <div className="card">
            <div className="status-bar">
              <div className="status-bar__live">
                <div className="status-bar__dot" />
                <span className="status-bar__text">LIVE</span>
              </div>
              <div 
                className="status-bar__room"
                onClick={() => navigator.clipboard.writeText(roomCode)}
                title="Нажмите чтобы скопировать"
              >
                {roomCode}
              </div>
            </div>

            {/* Tabs */}
            <div className="tabs">
              <button className="tab tab--active">
                Ходы
              </button>
              <button className="tab">
                Чат
                {chatMessages.length > 0 && (
                  <span className="tab__count">{chatMessages.length}</span>
                )}
              </button>
            </div>

            {/* Moves List */}
            <MovesList 
              moves={moves} 
              activeMoveIndex={activeMoveIndex}
              onMoveClick={setActiveMoveIndex}
            />

            {/* Evaluation */}
            <EvalSection eval={evalState} />

            {/* Team Activity (2v2 only) */}
            {gameMode === '2v2' && (
              <div className="team-activity">
                <div className="team-activity__icon">💭</div>
                <div className="team-activity__text">
                  <strong>Синие</strong> вместе думают
                </div>
              </div>
            )}

            {/* Chat Panel */}
            <ChatPanel 
              messages={chatMessages}
              onSend={handleChatSend}
              playerName={currentPlayer.name}
              teamId={currentPlayer.team}
            />

            {/* Invite Widget */}
            <div className="invite-widget">
              <div className="invite-widget__title">Пригласить напарника</div>
              <div className="invite-widget__code">
                <div className="invite-widget__code-value">{roomCode}</div>
                <button 
                  className="invite-widget__copy"
                  onClick={() => navigator.clipboard.writeText(roomCode)}
                >
                  Копировать
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Archive Section */}
      <GameArchive 
        games={archives}
        onGameClick={handleGameClick}
        onCreateRoom={() => setShowCreateModal(true)}
      />

      {/* Create Room Modal */}
      {showCreateModal && (
        <CreateRoomModal 
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateRoom}
        />
      )}
    </div>
  );
}

export default App;
