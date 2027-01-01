import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';

const wss = new WebSocketServer({ port: 3001, host: '0.0.0.0' });

const rooms = new Map();
const playerIdCounter = { value: 0 };

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code.slice(0, 4) + '-' + code.slice(4);
}

function createRoom(mode, playerName) {
  const roomId = Date.now().toString();
  const code = generateRoomCode();
  const game = new Chess();
  
  const room = {
    id: roomId,
    code,
    mode,
    game,
    players: [{
      id: ++playerIdCounter.value,
      name: playerName,
      rating: 1500,
      color: mode === '2v2' ? 'blue' : 'white',
      team: 0
    }],
    turnIndex: 0,
    timers: mode === '2v2' ? [600, 600] : [600, 600],
    moves: [],
    createdAt: Date.now()
  };
  
  rooms.set(roomId, room);
  return room;
}

function broadcastToRoom(roomId, message) {
  const room = rooms.get(roomId);
  if (!room) return;
  
  const msg = JSON.stringify(message);
  room.players.forEach(player => {
    if (player.ws && player.ws.readyState === 1) {
      player.ws.send(msg);
    }
  });
}

wss.on('connection', (ws) => {
  console.log('[WS] Client connected');
  let currentRoomId = null;
  let playerId = null;

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      
      switch (msg.type) {
        case 'create_room': {
          const room = createRoom(msg.mode, msg.playerName);
          currentRoomId = room.id;
          playerId = room.players[0].id;
          room.players[0].ws = ws;
          
          ws.send(JSON.stringify({
            type: 'room_created',
            roomId: room.id,
            code: room.code,
            mode: room.mode,
            players: room.players.map(p => ({ id: p.id, name: p.name, rating: p.rating, color: p.color, team: p.team }))
          }));
          break;
        }
        
        case 'join_room': {
          const room = Array.from(rooms.values()).find(r => r.code === msg.roomId);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', message: 'Комната не найдена' }));
            break;
          }
          
          const newPlayer = {
            id: ++playerIdCounter.value,
            name: msg.playerName,
            rating: 1500,
            color: room.mode === '2v2' 
              ? (room.players.length < 2 ? 'blue' : 'orange')
              : 'black',
            team: room.mode === '2v2' ? (room.players.length < 2 ? 0 : 1) : 1,
            ws
          };
          
          room.players.push(newPlayer);
          currentRoomId = room.id;
          playerId = newPlayer.id;
          
          // Notify all players
          broadcastToRoom(room.id, {
            type: 'player_joined',
            players: room.players.map(p => ({ id: p.id, name: p.name, rating: p.rating, color: p.color, team: p.team })),
            turnIndex: room.turnIndex
          });
          
          // Send current state to new player
          ws.send(JSON.stringify({
            type: 'room_state',
            roomId: room.id,
            code: room.code,
            mode: room.mode,
            players: room.players.map(p => ({ id: p.id, name: p.name, rating: p.rating, color: p.color, team: p.team })),
            fen: room.game.fen(),
            turnIndex: room.turnIndex,
            timers: room.timers,
            moves: room.moves
          }));
          break;
        }
        
        case 'make_move': {
          if (!currentRoomId) break;
          const room = rooms.get(currentRoomId);
          if (!room) break;
          
          const move = room.game.move({ from: msg.from, to: msg.to, promotion: msg.promotion || 'q' });
          if (!move) {
            ws.send(JSON.stringify({ type: 'error', message: 'Нелегальный ход' }));
            break;
          }
          
          // Update turn
          room.turnIndex = (room.turnIndex + 1) % room.players.length;
          
          // Broadcast move to all
          broadcastToRoom(room.id, {
            type: 'move_made',
            san: move.san,
            fen: room.game.fen(),
            turnIndex: room.turnIndex,
            timers: room.timers,
            captured: move.captured
          });
          
          // Check for game over
          if (room.game.isGameOver()) {
            let result = 'draw';
            let reason = 'stalemate';
            if (room.game.isCheckmate()) {
              result = move.color === 'w' ? 'white_wins' : 'black_wins';
              reason = 'checkmate';
            }
            
            broadcastToRoom(room.id, {
              type: 'game_over',
              result,
              reason
            });
          }
          break;
        }
        
        case 'chat_message': {
          if (!currentRoomId) break;
          const room = rooms.get(currentRoomId);
          if (!room) break;
          
          const player = room.players.find(p => p.id === playerId);
          if (!player) break;
          
          broadcastToRoom(room.id, {
            type: 'chat_received',
            playerName: player.name,
            text: msg.text,
            teamChat: msg.teamChat,
            teamId: player.team
          });
          break;
        }
        
        case 'draw_arrow': {
          if (!currentRoomId) break;
          const room = rooms.get(currentRoomId);
          if (!room) break;
          
          const player = room.players.find(p => p.id === playerId);
          if (!player) break;
          
          // Send arrow only to teammates
          room.players.forEach(p => {
            if (p.team === player.team && p.ws && p.ws.readyState === 1) {
              p.ws.send(JSON.stringify({
                type: 'arrow_drawn',
                from: msg.from,
                to: msg.to,
                color: msg.color,
                teamId: player.team
              }));
            }
          });
          break;
        }
        
        case 'clear_arrows': {
          if (!currentRoomId) break;
          const room = rooms.get(currentRoomId);
          if (!room) break;
          
          const player = room.players.find(p => p.id === playerId);
          if (!player) break;
          
          broadcastToRoom(room.id, {
            type: 'arrows_cleared',
            teamId: player.team
          });
          break;
        }
      }
    } catch (e) {
      console.error('[WS] Message error:', e);
    }
  });

  ws.on('close', () => {
    console.log('[WS] Client disconnected');
    if (currentRoomId) {
      const room = rooms.get(currentRoomId);
      if (room) {
        room.players = room.players.filter(p => p.id !== playerId);
        if (room.players.length === 0) {
          rooms.delete(currentRoomId);
        }
      }
    }
  });
});

console.log('[WS] WebSocket server running on port 3001');
