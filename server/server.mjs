import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'ip-accounts.json');
const PORT = Number(process.env.PORT || 3001);

// ---------------------------------------------------------------------------
// Temporary accounts: IP -> nickname (persisted locally, no third-party DB)
// ---------------------------------------------------------------------------
const AVATAR_PALETTE = [
  '#4F46E5', '#0EA5E9', '#10B981', '#F59E0B',
  '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6',
];

const ipAccounts = new Map();

function loadAccounts() {
  try {
    const raw = JSON.parse(fs.readFileSync(ACCOUNTS_FILE, 'utf8'));
    for (const [ip, data] of Object.entries(raw)) {
      if (data && typeof data.name === 'string') ipAccounts.set(ip, data);
    }
  } catch { /* first run */ }
}

function saveAccounts() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const obj = Object.fromEntries(ipAccounts);
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify(obj, null, 2));
  } catch (e) {
    console.error('[DB] Could not save accounts:', e.message);
  }
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    req.socket.remoteAddress || 'unknown';
  return raw.replace(/^::ffff:/, '').replace(/^::1$/, '127.0.0.1');
}

function hashString(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function getOrCreateAccount(ip) {
  let account = ipAccounts.get(ip);
  if (!account) {
    const hash = hashString(ip);
    const num = hash.slice(0, 4).toUpperCase();
    const color = AVATAR_PALETTE[parseInt(hash.slice(4, 8), 16) % AVATAR_PALETTE.length];
    account = {
      name: `Игрок ${num}`,
      color,
      createdAt: Date.now(),
    };
    ipAccounts.set(ip, account);
    saveAccounts();
  }
  return account;
}

loadAccounts();

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------
const wss = new WebSocketServer({ noServer: true });
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, connections: wss.clients.size }));
    return;
  }
  res.writeHead(404);
  res.end();
});

server.on('upgrade', (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws._clientIp = getClientIp(req);
    wss.emit('connection', ws, req);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[EvalChess] WS + health server on 0.0.0.0:${PORT}`);
});

const rooms = new Map(); // roomId -> room
let playerSeq = 0;

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    const bytes = crypto.randomBytes(6);
    const code = Array.from(bytes, b => chars[b % chars.length]).join('');
    const formatted = code.slice(0, 4) + '-' + code.slice(4);
    if (!Array.from(rooms.values()).some(r => r.code === formatted)) return formatted;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function normalizeCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function makePlayer(account, { isBot = false } = {}) {
  return {
    id: `p${++playerSeq}_${crypto.randomBytes(3).toString('hex')}`,
    name: isBot ? 'Бот EvalChess' : account.name,
    color: account.color,
    isAdmin: false,
    isBot,
    side: null,   // 'w' | 'b' | null
    seat: 0,      // 0 | 1 (2v2 turn order within a side)
    connected: !isBot,
    ws: null,
    disconnectTimer: null,
  };
}

function teamOfSide(side) { return side === 'w' ? 0 : 1; }

/** Choose the free side/seat for a newly joined player.
 *  Rule: if black is taken -> white, if white is taken -> black.
 *  In 2v2 prefer balancing both teams (w0, b0, w1, b1). */
function assignFreeSlot(room, player) {
  const taken = room.players.filter(p => p.side);
  const countOf = (side) => taken.filter(p => p.side === side).length;

  let side;
  if (countOf('w') === 0 && countOf('b') === 0) {
    side = 'w'; // creator starts as white
  } else if (countOf('b') > countOf('w')) {
    side = 'w';
  } else if (countOf('w') > countOf('b')) {
    side = 'b';
  } else {
    // Equal: in 1v1 the joiner takes black; in 2v2 fill the admin's side
    // second so the final slots alternate w0, b0, w1, b1.
    const adminSide = room.players.find(p => p.isAdmin)?.side;
    side = room.mode === '1v1' ? 'b' : (adminSide || 'w');
  }

  const usedSeats = new Set(
    room.players.filter(p => p.side === side).map(p => p.seat)
  );
  const maxSeats = room.mode === '2v2' ? 2 : 1;
  let seat = 0;
  for (let s = 0; s < maxSeats; s++) {
    if (!usedSeats.has(s)) { seat = s; break; }
  }

  player.side = side;
  player.seat = seat;
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    side: p.side,
    team: p.side ? teamOfSide(p.side) : null,
    seat: p.seat,
    isAdmin: p.isAdmin,
    isBot: p.isBot,
    connected: p.connected,
  };
}

const TEAM_TURN_ORDER = [
  { side: 'w', seat: 0 }, // White 1
  { side: 'b', seat: 0 }, // Black 1
  { side: 'w', seat: 1 }, // White 2
  { side: 'b', seat: 1 }, // Black 2
];

/** Active player based on the exact rotation W1 -> B1 -> W2 -> B2. */
function getActivePlayer(room) {
  const ply = room.moves.length;
  if (room.mode === '1v1') {
    const side = room.game.turn();
    return room.players.find(p => p.side === side) || null;
  }
  const expected = TEAM_TURN_ORDER[ply % 4];
  if (!TEAM_TURN_ORDER.every(slot => room.players.some(p => p.side === slot.side && p.seat === slot.seat))) return null;
  return room.players.find(p => p.side === expected.side && p.seat === expected.seat) || null;
}

function roomStatus(room) {
  if (room.result) return 'finished';
  if (room.mode === '2v2') {
    return TEAM_TURN_ORDER.every(slot => room.players.some(p => p.side === slot.side && p.seat === slot.seat)) ? 'playing' : 'waiting';
  }
  const hasWhite = room.players.some(p => p.side === 'w');
  const hasBlack = room.players.some(p => p.side === 'b');
  return hasWhite && hasBlack ? 'playing' : 'waiting';
}

function serializeRoom(room, recipientId = null) {
  return {
    roomId: room.id,
    code: room.code,
    mode: room.mode,
    timeControl: room.timeControl,
    fen: room.game.fen(),
    moves: room.moves,
    players: room.players.map(publicPlayer),
    activePlayerId: getActivePlayer(room)?.id ?? null,
    myPlayerId: recipientId,
    timers: room.timers,
    status: roomStatus(room),
    result: room.result,
    reason: room.reason || null,
    drawOffers: room.drawOffers || [],
    botOwnerId: room.botOwnerId,
    createdAt: room.createdAt,
  };
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function broadcast(room, msg) {
  const payload = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.connected && p.ws && p.ws.readyState === 1) p.ws.send(payload);
  }
}

function broadcastTeam(room, side, msg) {
  const payload = JSON.stringify(msg);
  for (const p of room.players) {
    if (p.side === side && p.connected && p.ws && p.ws.readyState === 1) p.ws.send(payload);
  }
}

function broadcastState(room, type = 'room_state') {
  for (const p of room.players) {
    if (p.connected && p.ws && p.ws.readyState === 1) {
      send(p.ws, { type, ...serializeRoom(room, p.id) });
    }
  }
}

function detachPlayer(ws) {
  const { roomId, playerId } = ws.session || {};
  if (!roomId || !playerId) return;
  const room = rooms.get(roomId);
  if (!room) return;
  const player = room.players.find(p => p.id === playerId);
  if (!player || player.ws !== ws) return;

  player.ws = null;
  player.connected = false;
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  if (player.isBot) return;

  // Grace period so a page refresh keeps the seat; after that free the slot.
  player.disconnectTimer = setTimeout(() => {
    const current = rooms.get(roomId);
    if (!current) return;
    const idx = current.players.findIndex(p => p.id === playerId);
    if (idx === -1 || current.players[idx].connected) return;
    current.players.splice(idx, 1);
    if (current.players.length === 0) {
      rooms.delete(roomId);
    } else {
      // Promote a new admin if the creator left permanently
      if (!current.players.some(p => p.isAdmin)) current.players[0].isAdmin = true;
      broadcastState(current, 'player_joined');
    }
  }, 60_000);

  broadcastState(room, 'player_joined');
  ws.session = null;
}

function getTimeControlSeconds(tc) {
  const match = /^(\d+)\+(\d+)$/.exec(String(tc || '10+5'));
  if (!match) return [600, 0];
  return [Number(match[1]) * 60, Number(match[2])];
}

// Server-authoritative clock (only ticks while a game is in progress)
setInterval(() => {
  for (const room of rooms.values()) {
    if (roomStatus(room) !== 'playing' || room.moves.length === 0 || room.result) continue;
    const active = getActivePlayer(room);
    if (!active) continue;
    const idx = teamOfSide(active.side);
    if (room.timers[idx] > 0) {
      room.timers[idx] = Math.max(0, room.timers[idx] - 1);
      broadcast(room, {
        type: 'timers_updated',
        timers: room.timers,
        activePlayerId: active.id,
      });
      if (room.timers[idx] === 0) {
        room.result = teamOfSide(active.side) === 0 ? 'black_wins' : 'white_wins';
        room.reason = 'timeout';
        broadcast(room, { type: 'game_over', result: room.result, reason: 'timeout' });
        broadcastState(room, 'room_state');
      }
    }
  }
}, 1000);

// ---------------------------------------------------------------------------
// Message handling
// ---------------------------------------------------------------------------
wss.on('connection', (ws, req) => {
  const ip = ws._clientIp || getClientIp(req);
  const account = getOrCreateAccount(ip);
  ws.session = null;
  console.log(`[WS] connected ${ip} as ${account.name}`);

  send(ws, { type: 'profile', name: account.name, color: account.color });

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data.toString()); }
    catch { return send(ws, { type: 'error', message: 'Неверный формат сообщения' }); }

    try {
      switch (msg.type) {
        case 'update_profile': {
          const name = String(msg.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
          if (name.length < 2) {
            return send(ws, { type: 'error', message: 'Имя должно содержать минимум 2 символа' });
          }
          account.name = name;
          ipAccounts.set(ip, account);
          saveAccounts();
          send(ws, { type: 'profile', name: account.name, color: account.color });
          const session = ws.session;
          if (session) {
            const room = rooms.get(session.roomId);
            const me = room?.players.find(p => p.id === session.playerId);
            if (me && !me.isBot) {
              me.name = name;
              me.color = account.color;
              broadcastState(room, 'player_joined');
            }
          }
          break;
        }

        case 'create_room': {
          if (ws.session?.roomId) detachPlayer(ws);
          const mode = msg.mode === '2v2' ? '2v2' : '1v1';
          const timeControl = String(msg.timeControl || '10+5').slice(0, 10);
          const [initial] = getTimeControlSeconds(timeControl);

          const room = {
            id: crypto.randomBytes(6).toString('hex'),
            code: generateCode(),
            mode,
            timeControl,
            game: new Chess(),
            players: [],
            moves: [],
            timers: [initial, initial],
            result: null,
            reason: null,
            drawOffers: [],
            botOwnerId: null,
            createdAt: Date.now(),
          };

          const me = makePlayer(account);
          me.isAdmin = true;
          if (msg.preferredColor === 'w' || msg.preferredColor === 'b') {
            me.side = msg.preferredColor;
            me.seat = 0;
          } else {
            assignFreeSlot(room, me);
          }
          me.ws = ws;
          room.players.push(me);

          rooms.set(room.id, room);
          ws.session = { roomId: room.id, playerId: me.id };
          send(ws, { type: 'room_created', ...serializeRoom(room, me.id) });
          break;
        }

        case 'join_room': {
          const code = normalizeCode(msg.roomId);
          const room = Array.from(rooms.values()).find(r => normalizeCode(r.code) === code);
          if (!room) {
            return send(ws, { type: 'error', message: 'Комната не найдена или уже закрыта' });
          }
          const maxPlayers = room.mode === '2v2' ? 4 : 2;

          // Reconnect to an existing seat after refresh
          const existing = msg.playerId && room.players.find(p => p.id === msg.playerId && !p.isBot);
          if (existing) {
            if (existing.disconnectTimer) clearTimeout(existing.disconnectTimer);
            existing.ws = ws;
            existing.connected = true;
            existing.name = account.name;
            existing.color = account.color;
            ws.session = { roomId: room.id, playerId: existing.id };
            broadcastState(room, 'player_joined');
            break;
          }

          if (room.players.filter(p => !p.isBot).length >= maxPlayers) {
            return send(ws, { type: 'error', message: 'Комната заполнена' });
          }

          if (ws.session?.roomId) detachPlayer(ws);

          // If a human joins a room where a bot was filling in, replace the bot
          if (room.players.some(p => p.isBot)) {
            room.players = room.players.filter(p => !p.isBot);
            room.botOwnerId = null;
          }

          const me = makePlayer(account);
          assignFreeSlot(room, me);
          me.ws = ws;
          room.players.push(me);
          ws.session = { roomId: room.id, playerId: me.id };

          broadcastState(room, 'player_joined');
          break;
        }

        case 'leave_room': {
          detachPlayer(ws);
          send(ws, { type: 'room_left' });
          break;
        }

        case 'enable_bot': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          if (!room || room.mode !== '1v1' || room.players.length > 1) {
            return send(ws, { type: 'error', message: 'Бот доступен только в одиночной комнате 1×1' });
          }
          const me = room.players.find(p => p.id === session.playerId);
          if (!me) break;
          const bot = makePlayer(account, { isBot: true });
          bot.side = me.side === 'w' ? 'b' : 'w';
          bot.seat = 0;
          room.players.push(bot);
          room.botOwnerId = me.id;
          broadcastState(room, 'player_joined');
          break;
        }

        case 'make_move': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          if (!room || room.result) break;
          const active = getActivePlayer(room);
          if (!active) break;
          const me = room.players.find(p => p.id === session.playerId);
          if (!me) break;

          // Only the player whose turn it is can move; for a bot slot,
          // only the human who started the bot sends moves on its behalf.
          const isBotController = active.isBot && room.botOwnerId === me.id && msg.byBot === true;
          if (active.id !== me.id && !isBotController) {
            return send(ws, { type: 'error', message: 'Сейчас не ваш ход' });
          }

          let move;
          try {
            move = room.game.move({
              from: String(msg.from || ''),
              to: String(msg.to || ''),
              promotion: msg.promotion || 'q',
            });
          } catch {
            move = null;
          }
          if (!move) {
            return send(ws, { type: 'error', message: 'Нелегальный ход' });
          }

          const record = {
            san: move.san,
            from: move.from,
            to: move.to,
            color: move.color,
            playerId: active.id,
            captured: move.captured || undefined,
            promotion: move.promotion || undefined,
          };
          room.moves.push(record);

          // Apply time-control increment to the side that just moved
          const [, increment] = getTimeControlSeconds(room.timeControl);
          if (increment > 0) {
            room.timers[teamOfSide(move.color)] += increment;
          }

          let result = null;
          let reason = null;
          if (room.game.isGameOver()) {
            reason = room.game.isCheckmate() ? 'checkmate' : 'stalemate';
            result = room.game.isCheckmate()
              ? (move.color === 'w' ? 'white_wins' : 'black_wins')
              : 'draw';
            room.result = result;
            room.reason = reason;
          }

          broadcast(room, {
            type: 'move_made',
            ...record,
            fen: room.game.fen(),
            moves: room.moves,
            activePlayerId: getActivePlayer(room)?.id ?? null,
            timers: room.timers,
            result,
            reason,
          });
          // Tactical notes belong to the moving team and expire with the move.
          broadcastTeam(room, move.color, { type: 'arrows_cleared', teamId: teamOfSide(move.color) });
          room.drawOffers = [];
          if (result) broadcastState(room, 'room_state');
          break;
        }

        case 'assign_players': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          if (!room || room.mode !== '2v2') break;
          const admin = room.players.find(p => p.id === session.playerId);
          if (!admin?.isAdmin) {
            return send(ws, { type: 'error', message: 'Распределять команды может только администратор' });
          }
          if (!Array.isArray(msg.assignments)) break;

          // Validate: no duplicate (side, seat) and all players accounted for
          const used = new Set();
          const next = new Map();
          for (const item of msg.assignments) {
            const side = item.side === 'b' ? 'b' : 'w';
            const seat = Number(item.seat) === 1 ? 1 : 0;
            const key = `${side}:${seat}`;
            if (used.has(key)) {
              return send(ws, { type: 'error', message: 'Одно место не может занимать два игрока' });
            }
            used.add(key);
            next.set(String(item.playerId), { side, seat });
          }
          if (next.size !== room.players.length) {
            return send(ws, { type: 'error', message: 'Нужно распределить всех игроков' });
          }
          for (const p of room.players) {
            const slot = next.get(p.id);
            if (slot) { p.side = slot.side; p.seat = slot.seat; }
          }
          broadcastState(room, 'player_joined');
          break;
        }

        case 'chat_message': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          const text = String(msg.text || '').trim().slice(0, 300);
          if (!room || !me || !text) break;
          const isTeamChat = Boolean(msg.teamChat);
          const payload = {
            type: 'chat_received',
            id: crypto.randomBytes(6).toString('hex'),
            playerId: me.id,
            playerName: me.name,
            color: me.color,
            text,
            teamChat: isTeamChat,
            side: me.side,
            teamId: me.side ? teamOfSide(me.side) : null,
            timestamp: Date.now(),
          };
          if (isTeamChat) {
            if (!me.side) break;
            broadcastTeam(room, me.side, payload);
          } else {
            broadcast(room, payload);
          }
          break;
        }

        case 'draw_arrow': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result) break;
          const active = getActivePlayer(room);
          // Notes are a team tactic, not a way to move out of turn.
          if (!active || active.side !== me.side) break;
          const from = String(msg.from || '').toLowerCase();
          const to = String(msg.to || '').toLowerCase();
          const squarePattern = /^[a-h][1-8]$/;
          if (!squarePattern.test(from) || !squarePattern.test(to)) break;
          const payload = {
            type: 'arrow_drawn',
            from,
            to,
            color: String(msg.color || '#4F46E5').slice(0, 30),
            teamId: teamOfSide(me.side),
          };
          // Only players on the same side receive the payload. Opponents never
          // see private teammate arrows.
          broadcastTeam(room, me.side, payload);
          break;
        }

        case 'clear_arrows': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (room && me?.side) {
            broadcastTeam(room, me.side, { type: 'arrows_cleared', teamId: teamOfSide(me.side) });
          }
          break;
        }

        case 'offer_draw': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result || roomStatus(room) !== 'playing') break;
          room.drawOffers = room.drawOffers || [];
          if (!room.drawOffers.includes(me.id)) room.drawOffers.push(me.id);
          broadcast(room, {
            type: 'draw_offered',
            playerId: me.id,
            playerName: me.name,
            teamId: teamOfSide(me.side),
          });
          broadcastState(room, 'room_state');
          break;
        }

        case 'accept_draw': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result || !(room.drawOffers || []).some(id => id !== me.id)) break;
          room.result = 'draw';
          room.reason = 'agreement';
          room.drawOffers = [];
          broadcast(room, { type: 'game_over', result: 'draw', reason: 'agreement' });
          broadcastState(room, 'room_state');
          break;
        }

        case 'resign': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result) break;
          room.result = me.side === 'w' ? 'black_wins' : 'white_wins';
          room.reason = 'resignation';
          room.drawOffers = [];
          broadcast(room, { type: 'game_over', result: room.result, reason: 'resignation' });
          broadcastState(room, 'room_state');
          break;
        }
      }
    } catch (e) {
      console.error('[WS] message error:', e);
      send(ws, { type: 'error', message: 'Ошибка обработки сообщения' });
    }
  });

  ws.on('close', () => {
    console.log(`[WS] disconnected ${ip}`);
    detachPlayer(ws);
  });
});
