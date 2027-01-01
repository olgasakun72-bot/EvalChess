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
import { evaluatePositionWithBestMove } from './lib/stockfish';
import { classifyMove, calculateCpLoss } from './lib/evaluation';
import type { 
  Player, MoveRecord, ChatMessage, Arrow, EvalState, 
  ArchivedGame, GameMode 
} from './lib/types';

function AppInner() {
  const [gameMode, setGameMode] = useState<GameMode>('1v1');
  const [game, setGame] = useState(new Chess());
  const [players, setPlayers] = useState<Player[]>([
    { id: '1', name: 'Вы', rating: 1500, color: 'orange', team: 1 },
    { id: '2', name: 'Соперник', rating: 1480, color: 'blue', team: 0 }
  ]);
  const [turnIndex, setTurnIndex] = useState(0);
  const [timers, setTimers] = useState<number[]>([600, 600]);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [evalState, setEvalState] = useState<EvalState | null>(null);
  const [roomCode, setRoomCode] = useState<string>('A8F2-C1');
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
  const [replayMode, setReplayMode] = useState(false);
  const [replayGame, setReplayGame] = useState<Chess | null>(null);
  const [replayMoves, setReplayMoves] = useState<MoveRecord[]>([]);
  const [replayIndex, setReplayIndex] = useState(0);

  const updateEval = useCallback((fen: string) => {
    try {
      const result = evaluatePositionWithBestMove(fen);
      setEvalState({
        score: result.score,
        bestMove: result.bestMove || '—',
        depth: result.depth,
        mate: result.mate
      });
    } catch { /* */ }
  }, []);

  useEffect(() => { updateEval(new Chess().fen()); }, []);

  useEffect(() => {
    if (game.isGameOver()) return;
    const interval = setInterval(() => {
      setTimers(prev => {
        const nt = [...prev];
        const cp = Math.floor(turnIndex / (gameMode === '2v2' ? 2 : 1));
        if (nt[cp] > 0) nt[cp]--;
        return nt;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [turnIndex, gameMode, game]);

  const handleMove = useCallback((from: string, to: string, promotion?: string) => {
    try {
      const gameCopy = new Chess(game.fen());
      const move = gameCopy.move({ from, to, promotion: (promotion as any) || 'q' });
      if (!move) return false;

      const evalBefore = evalState?.score || 0;
      setGame(gameCopy);
      setLastMove({ from, to });

      const newEval = evaluatePositionWithBestMove(gameCopy.fen());
      setEvalState({
        score: newEval.score,
        bestMove: newEval.bestMove || '—',
        depth: newEval.depth,
        mate: newEval.mate
      });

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
      setTurnIndex((turnIndex + 1) % players.length);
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
  }, [game, turnIndex, players, evalState, moves, gameMode]);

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

  const handleCreateRoom = useCallback((mode: GameMode, playerName: string) => {
    setGameMode(mode);
    const initialPlayers: Player[] = mode === '2v2' ? [
      { id: '1', name: 'Соперник 1', rating: 1480, color: 'blue', team: 0 },
      { id: '2', name: 'Соперник 2', rating: 1520, color: 'blue', team: 0 },
      { id: '3', name: playerName, rating: 1500, color: 'orange', team: 1 },
      { id: '4', name: 'Напарник', rating: 1450, color: 'orange', team: 1 }
    ] : [
      { id: '1', name: 'Соперник', rating: 1480, color: 'blue', team: 0 },
      { id: '2', name: playerName, rating: 1500, color: 'orange', team: 1 }
    ];
    setPlayers(initialPlayers);
    setGame(new Chess());
    setMoves([]);
    setChatMessages([]);
    setArrows([]);
    setTurnIndex(0);
    setTimers([600, 600]);
    setRoomCode(Math.random().toString(36).substring(2, 8).toUpperCase());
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
    setReplayIndex(direction === 'next'
      ? Math.min(replayIndex + 1, replayMoves.length)
      : Math.max(replayIndex - 1, 0));
  }, [replayGame, replayMoves, replayIndex]);

  const currentPlayer = players[turnIndex];
  const topPlayer = players[0];
  const bottomPlayer = players[players.length - 1];
  const activeTeamPlayer = gameMode === '2v2'
    ? players.filter(p => p.team === currentPlayer.team).map(p => p.name).join(' + ')
    : currentPlayer.name;

  return (
    <div className="app">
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
          {/* Mode Switcher */}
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

      <div className="game-layout">
        <div className="game-area">
          {/* Top Player — opponent (Blue) */}
          <PlayerCard
            player={topPlayer}
            isActive={turnIndex === 0}
            timer={timers[0]}
            position="top"
          />

          <div className="board-area">
            {replayMode ? (
              <div>
                <ChessBoard game={replayGame || new Chess()} onMove={() => {}} disabled={true} arrows={[]} playerColor="w" lastMove={null} />
                <div className="replay-controls">
                  <button className="replay-btn" onClick={() => handleReplayMove('prev')}>◀</button>
                  <span className="replay-move-number">{replayIndex} / {replayMoves.length}</span>
                  <button className="replay-btn" onClick={() => handleReplayMove('next')}>▶</button>
                  <button className="btn btn--sm btn--secondary" onClick={() => setReplayMode(false)}>Выйти</button>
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

          {/* Bottom Player — you (Orange) */}
          <PlayerCard
            player={bottomPlayer}
            isActive={turnIndex === players.length - 1}
            timer={timers[timers.length - 1]}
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
              playerName={currentPlayer?.name || 'Игрок'}
              teamId={currentPlayer?.team || 0}
            />

            <div className="invite-widget">
              <div className="invite-widget__title">Пригласить напарника</div>
              <div className="invite-widget__code">
                <div className="invite-widget__code-value">{roomCode}</div>
                <button className="invite-widget__copy" onClick={() => navigator.clipboard.writeText(roomCode).catch(() => {})}>
                  Копировать
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <GameArchive games={archives} onGameClick={handleGameClick} onCreateRoom={() => setShowCreateModal(true)} />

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
