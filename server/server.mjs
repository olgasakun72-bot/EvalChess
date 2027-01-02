import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  normalizeChaosSetup,
  createChaosRoomState,
  applyChaosSetup,
  emptyChaosActive,
  chaosReady,
} from '../cloudflare/chaos.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'ip-accounts.json');
const PORT = Number(process.env.PORT || 3001);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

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
function serveFile(res, filePath, isHead) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const cacheControl = filePath.includes(`${path.sep}assets${path.sep}`)
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
      'Cache-Control': cacheControl,
    });
    res.end(isHead ? undefined : data);
    return true;
  } catch {
    return false;
  }
}

const wss = new WebSocketServer({ noServer: true });
const server = http.createServer((req, res) => {
  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    res.writeHead(405);
    res.end();
    return;
  }

  let pathname = '/';
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  if (pathname === '/health') {
    const body = JSON.stringify({ ok: true, rooms: rooms.size, connections: wss.clients.size });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(isHead ? undefined : body);
    return;
  }

  // Serve built frontend from dist/ when available
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.resolve(DIST_DIR, rel);
    if (
      candidate.startsWith(DIST_DIR + path.sep) &&
      fs.existsSync(candidate) &&
      fs.statSync(candidate).isFile()
    ) {
      if (serveFile(res, candidate, isHead)) return;
    }
    // SPA fallback for client routes (e.g. /?room=XXXX-XX)
    if (!path.extname(pathname)) {
      if (serveFile(res, indexHtml, isHead)) return;
    }
    res.writeHead(404);
    res.end();
    return;
  }

  // Fallback page if only WS server is running without a frontend build
  const fallback = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>EvalChess Server</title></head><body style="font-family:sans-serif;padding:40px;max-width:600px;margin:0 auto"><h2>♛ EvalChess WebSocket-сервер работает</h2><p>Откройте сайт игры: <a href="https://olgasakun72-bot.github.io/EvalChess/">https://olgasakun72-bot.github.io/EvalChess/</a></p></body></html>`;
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(isHead ? undefined : fallback);
});

server.on('upgrade', (req, socket, head) => {
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws._clientIp = getClientIp(req);
    ws._isAlive = true;
    ws.on('pong', () => { ws._isAlive = true; });
    wss.emit('connection', ws, req);
  });
});

// Keep WebSocket connections alive through reverse proxies (e.g. Render)
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws._isAlive === false) {
      ws.terminate();
      continue;
    }
    ws._isAlive = false;
    try { ws.ping(); } catch { /* */ }
  }
}, 25_000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[EvalChess] HTTP + WS server on 0.0.0.0:${PORT} (dist: ${fs.existsSync(path.join(DIST_DIR, 'index.html')) ? 'ready' : 'missing'})`);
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

const BOT_META = {
  novice: { name: 'Бот · Новичок', elo: 600 },
  amateur: { name: 'Бот · Любитель', elo: 1100 },
  club: { name: 'Бот · Клубный', elo: 1600 },
  master: { name: 'Бот · Мастер', elo: 2100 },
};

function makePlayer(account, { isBot = false, botDifficulty = 'club' } = {}) {
  const diff = BOT_META[botDifficulty] ? botDifficulty : 'club';
  const meta = BOT_META[diff];
  return {
    id: `p${++playerSeq}_${crypto.randomBytes(3).toString('hex')}`,
    name: isBot ? meta.name : account.name,
    color: isBot ? '#64748B' : account.color,
    isAdmin: false,
    isBot,
    botDifficulty: isBot ? diff : undefined,
    elo: isBot ? meta.elo : (typeof account.elo === 'number' ? account.elo : 1200),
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
    botDifficulty: p.botDifficulty,
    elo: p.elo,
    title: p.title ?? null,
    connected: p.connected,
  };
}

/** Active player based on chess turn and move count:
 *  1v1: player holding the side to move.
 *  2v2: seats alternate within the side to move (W1, B1, W2, B2, ...). */
function getActivePlayer(room) {
  const side = room.game.turn();
  const candidates = room.players
    .filter(p => p.side === side)
    .sort((a, b) => a.seat - b.seat);
  if (candidates.length === 0) return null;
  const turnOnSide = Math.floor(room.moves.length / 2);
  return candidates[turnOnSide % candidates.length];
}

function roomStatus(room) {
  if (room.result) return 'finished';
  // Chaos settings are a consent gate, not a way to start a game early.
  if (!chaosReady(room)) return 'waiting';
  const hasWhite = room.players.some(p => p.side === 'w');
  const hasBlack = room.players.some(p => p.side === 'b');
  if (!hasWhite || !hasBlack) return 'waiting';
  const isStarted = room.started === true || room.moves.length > 0;
  return isStarted ? 'playing' : 'waiting';
}

function requiredRematchVoters(room) {
  return room.players.filter(p => !p.isBot && p.side);
}

const INACTIVITY_ABORT_MS = 60_000;

function serializeRoom(room, recipientId = null) {
  const status = roomStatus(room);
  return {
    roomId: room.id,
    code: room.code,
    mode: room.mode,
    timeControl: room.timeControl,
    initialFen: room.initialFen ?? new Chess().fen(),
    fen: room.game.fen(),
    moves: room.moves,
    players: room.players.map(publicPlayer),
    activePlayerId: getActivePlayer(room)?.id ?? null,
    myPlayerId: recipientId,
    timers: room.timers,
    status,
    result: room.result,
    reason: room.reason ?? null,
    botOwnerId: room.botOwnerId,
    botDifficulty: room.botDifficulty ?? null,
    chaos: room.chaos ?? null,
    started: Boolean(room.started || room.moves.length > 0),
    rematchVotes: Array.isArray(room.rematchVotes) ? room.rematchVotes : [],
    turnStartedAt: status === 'playing' ? (room.turnStartedAt || room.createdAt) : null,
    lastActivityAt: status === 'playing' ? (room.lastActivityAt || room.turnStartedAt || room.createdAt) : null,
    inactivityAbortMs: INACTIVITY_ABORT_MS,
    serverNow: Date.now(),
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
  player.disconnectedAt = Date.now();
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

function applyChaosAction(room, player, action) {
  const chaos = room?.chaos;
  if (!chaos || !player) return false;
  const now = Date.now();

  if (action === 'accept') {
    if (!chaos.enabled) return false;
    if (!Array.isArray(chaos.acceptedBy)) chaos.acceptedBy = [];
    if (!chaos.acceptedBy.includes(player.id)) chaos.acceptedBy.push(player.id);
    return true;
  }

  if (action === 'reset') {
    const fresh = room.moves.length === 0;
    room.chaos = {
      ...chaos,
      enabled: false,
      handicap: fresh ? 'none' : chaos.handicap,
      acceptedBy: [],
      active: emptyChaosActive(),
      removedSquare: fresh ? null : chaos.removedSquare,
    };
    if (fresh) {
      room.game = new Chess();
      const applied = applyChaosSetup(room.game, room.timeControl, { ...room.chaos, enabled: false });
      room.initialFen = applied.fen;
      room.timers = applied.timers;
    }
    return true;
  }

  // Visual pranks are available only after every human has accepted the mode.
  if (!chaos.enabled || !chaosReady(room)) return false;
  const active = { ...emptyChaosActive(), ...chaos.active };
  switch (action) {
    case 'flip': active.flipUntil = now + 10_000; break;
    case 'fog': active.fogUntilMove = room.moves.length + 1; break;
    case 'invert': active.invertUntilMove = room.moves.length + 1; break;
    case 'shake':
      active.shakeUntil = now + 1_200;
      active.shakeSeq = (active.shakeSeq || 0) + 1;
      break;
    case 'sound': active.soundSeq = (active.soundSeq || 0) + 1; break;
    default: return false;
  }
  room.chaos.active = active;
  return true;
}

// Server-authoritative clock + 60s inactivity auto-abort (only when active player has ZERO mouse/input activity!)
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (roomStatus(room) !== 'playing' || room.result) continue;
    if (!room.turnStartedAt) room.turnStartedAt = now;
    if (!room.lastActivityAt) room.lastActivityAt = room.turnStartedAt;

    const active = getActivePlayer(room);
    if (!active) continue;

    // 60s AFK auto-abort (disconnected >= 60s or zero mouse/input activity >= 60s)
    const longDisconnected = room.players.some(
      p => !p.connected && !p.isBot && p.disconnectedAt && (now - p.disconnectedAt) >= INACTIVITY_ABORT_MS,
    );
    const lastAct = room.lastActivityAt || room.turnStartedAt;
    if (longDisconnected || (!active.isBot && (now - lastAct) >= INACTIVITY_ABORT_MS)) {
      room.result = 'aborted';
      room.reason = 'inactivity';
      room.rematchVotes = [];
      broadcast(room, { type: 'game_over', result: 'aborted', reason: 'inactivity' });
      broadcastState(room, 'room_state');
      continue;
    }

    if (room.moves.length === 0) continue;
    const idx = teamOfSide(active.side);
    if (room.timers[idx] > 0) {
      room.timers[idx] = Math.max(0, room.timers[idx] - 1);
      if (room.timers[idx] === 0) {
        room.result = teamOfSide(active.side) === 0 ? 'black_wins' : 'white_wins';
        room.reason = 'timeout';
        broadcast(room, { type: 'game_over', result: room.result, reason: 'timeout' });
        broadcastState(room, 'room_state');
      }
    }
  }
}, 1000);

function broadcastOnlineCount() {
  const payload = JSON.stringify({ type: 'online_count', count: wss.clients.size });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try { client.send(payload); } catch { /* */ }
    }
  }
}

// ---------------------------------------------------------------------------
// Message handling
// ---------------------------------------------------------------------------
wss.on('connection', (ws, req) => {
  const ip = ws._clientIp || getClientIp(req);
  const account = getOrCreateAccount(ip);
  ws.session = null;
  console.log(`[WS] connected ${ip} as ${account.name}`);

  send(ws, { type: 'profile', name: account.name, color: account.color, elo: account.elo ?? 1200 });
  broadcastOnlineCount();

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data.toString()); }
    catch { return send(ws, { type: 'error', message: 'Неверный формат сообщения' }); }

    if (msg.type === 'ping') return send(ws, { type: 'pong' });
    if (msg.type === 'sync_room') {
      let session = ws.session;
      let room = session && rooms.get(session.roomId);
      if (!room && msg.roomCode && msg.playerId) {
        const code = normalizeCode(msg.roomCode);
        const found = Array.from(rooms.values()).find(r => normalizeCode(r.code) === code);
        const existing = found?.players.find(p => p.id === msg.playerId && !p.isBot);
        if (found && existing) {
          if (existing.disconnectTimer) clearTimeout(existing.disconnectTimer);
          existing.ws = ws;
          existing.connected = true;
          existing.disconnectedAt = null;
          room = found;
          session = { roomId: found.id, playerId: existing.id };
          ws.session = session;
        }
      }
      if (room && session?.playerId) {
        send(ws, { type: 'room_state', ...serializeRoom(room, session.playerId) });
      }
      return;
    }

    try {
      const clampElo = (v) => (
        typeof v === 'number' && Number.isFinite(v)
          ? Math.max(100, Math.min(4000, Math.round(v)))
          : null
      );
      const cleanTitle = (v) => (
        typeof v === 'string' && v.trim()
          ? v.trim().slice(0, 16)
          : null
      );

      switch (msg.type) {
        case 'update_profile': {
          let changed = false;
          if (typeof msg.name === 'string') {
            const name = msg.name.trim().replace(/\s+/g, ' ').slice(0, 24);
            if (name.length < 2) {
              return send(ws, { type: 'error', message: 'Имя должно содержать минимум 2 символа' });
            }
            account.name = name;
            changed = true;
          }
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) {
            account.elo = nextElo;
            changed = true;
          }
          const hasTitleField = Object.prototype.hasOwnProperty.call(msg, 'title');
          if (hasTitleField) {
            account.title = cleanTitle(msg.title);
            changed = true;
          }
          if (!changed) break;
          ipAccounts.set(ip, account);
          saveAccounts();
          send(ws, { type: 'profile', name: account.name, color: account.color, elo: account.elo ?? 1200 });
          const session = ws.session;
          if (session) {
            const room = rooms.get(session.roomId);
            const me = room?.players.find(p => p.id === session.playerId);
            if (me && !me.isBot) {
              me.name = account.name;
              me.color = account.color;
              me.elo = account.elo ?? 1200;
              if (hasTitleField) me.title = account.title ?? null;
              broadcastState(room, 'room_state');
            }
          }
          break;
        }

        case 'admin_update_player': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          if (!room) break;
          const target = room.players.find(p => p.id === String(msg.targetPlayerId || ''));
          if (!target) break;
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) target.elo = nextElo;
          if (Object.prototype.hasOwnProperty.call(msg, 'title')) {
            target.title = cleanTitle(msg.title);
          }
          broadcastState(room, 'room_state');
          break;
        }

        case 'create_room': {
          if (ws.session?.roomId) detachPlayer(ws);
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) {
            account.elo = nextElo;
            ipAccounts.set(ip, account);
            saveAccounts();
          }
          const mode = msg.mode === '2v2' ? '2v2' : '1v1';
          const timeControl = String(msg.timeControl || '10+5').slice(0, 10);
          const chaosSetup = normalizeChaosSetup(msg.chaos);
          const game = new Chess();
          const applied = applyChaosSetup(game, timeControl, chaosSetup);

          const room = {
            id: crypto.randomBytes(6).toString('hex'),
            code: generateCode(),
            mode,
            timeControl,
            initialFen: applied.fen,
            game,
            players: [],
            moves: [],
            timers: applied.timers,
            result: null,
            reason: null,
            botOwnerId: null,
            botDifficulty: null,
            chaos: chaosSetup.enabled ? createChaosRoomState(chaosSetup, '', applied.removedSquare) : null,
            started: false,
            rematchVotes: [],
            turnStartedAt: null,
            lastActivityAt: null,
            createdAt: Date.now(),
          };

          const me = makePlayer(account);
          me.isAdmin = true;
          if (room.chaos) room.chaos.acceptedBy = [me.id];
          const pref = msg.preferredSide;
          if (pref === 'w' || pref === 'b') {
            me.side = pref;
            me.seat = 0;
          } else if (pref === 'random') {
            me.side = crypto.randomInt(2) === 0 ? 'w' : 'b';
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
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) {
            account.elo = nextElo;
            ipAccounts.set(ip, account);
            saveAccounts();
          }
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
            existing.disconnectedAt = null;
            existing.name = account.name;
            existing.color = account.color;
            existing.elo = account.elo ?? existing.elo ?? 1200;
            ws.session = { roomId: room.id, playerId: existing.id };
            broadcastState(room, 'room_state');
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
            if (room.moves.length === 0) room.started = false;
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
          const diff = BOT_META[msg.difficulty] ? msg.difficulty : 'club';
          const bot = makePlayer(account, { isBot: true, botDifficulty: diff });
          bot.side = me.side === 'w' ? 'b' : 'w';
          bot.seat = 0;
          room.players.push(bot);
          room.botOwnerId = me.id;
          room.botDifficulty = diff;
          const now = Date.now();
          room.started = true;
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          broadcastState(room, 'player_joined');
          break;
        }

        case 'start_game': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me || room.result) break;
          const hasWhite = room.players.some(p => p.side === 'w');
          const hasBlack = room.players.some(p => p.side === 'b');
          if (!hasWhite || !hasBlack) {
            return send(ws, { type: 'error', message: 'Нужны игроки за Белых и Чёрных, чтобы начать партию' });
          }
          if (!chaosReady(room)) {
            return send(ws, { type: 'error', message: 'Сначала все игроки должны подтвердить условия Chaos Mode' });
          }
          const now = Date.now();
          room.started = true;
          room.rematchVotes = [];
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          broadcastState(room, 'room_state');
          break;
        }

        case 'player_activity': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          if (!room || room.result || roomStatus(room) !== 'playing') break;
          const active = getActivePlayer(room);
          const me = room.players.find(p => p.id === session.playerId);
          if (!active || !me || active.id !== me.id) break;
          const now = Date.now();
          if (!room.lastActivityAt || now - room.lastActivityAt >= 2000) {
            room.lastActivityAt = now;
            broadcast(room, { type: 'activity_updated', lastActivityAt: now, serverNow: now });
          }
          break;
        }

        case 'chaos_action': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me) break;
          if (!applyChaosAction(room, me, String(msg.action || ''))) {
            return send(ws, { type: 'error', message: 'Сначала подтвердите условия Chaos Mode' });
          }
          if (roomStatus(room) === 'playing' && !room.turnStartedAt) {
            room.turnStartedAt = Date.now();
          }
          broadcastState(room, 'room_state');
          break;
        }

        case 'make_move': {
          let session = ws.session;
          let room = session && rooms.get(session.roomId);
          if ((!room || !session?.playerId) && msg.roomCode && msg.playerId) {
            const code = normalizeCode(msg.roomCode);
            const found = Array.from(rooms.values()).find(r => normalizeCode(r.code) === code);
            const seat = found?.players.find(p => p.id === msg.playerId && !p.isBot);
            if (found && seat) {
              if (seat.disconnectTimer) clearTimeout(seat.disconnectTimer);
              seat.ws = ws;
              seat.connected = true;
              seat.disconnectedAt = null;
              room = found;
              session = { roomId: found.id, playerId: seat.id };
              ws.session = session;
            }
          }
          if (!room || !session?.playerId) {
            return send(ws, { type: 'error', message: 'Соединение с комнатой восстановлено — повторите ход' });
          }
          const me = room.players.find(p => p.id === session.playerId);
          if (!me) break;
          if (room.result || roomStatus(room) !== 'playing') {
            send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
            break;
          }
          const active = getActivePlayer(room);
          if (!active) break;

          // Only the player whose turn it is can move; for a bot slot,
          // only the human who started the bot sends moves on its behalf.
          const isBotController = active.isBot && room.botOwnerId === me.id && msg.byBot === true;
          if (active.id !== me.id && !isBotController) {
            send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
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
            send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
            return send(ws, { type: 'error', message: 'Нелегальный ход' });
          }

          const now = Date.now();
          room.turnStartedAt = now;
          room.lastActivityAt = now;

          const record = {
            san: move.san,
            from: move.from,
            to: move.to,
            color: move.color,
            playerId: active.id,
            captured: move.captured,
            promotion: move.promotion,
          };
          room.moves.push(record);
          if (room.chaos?.active) {
            if (room.chaos.active.fogUntilMove != null && room.chaos.active.fogUntilMove <= room.moves.length) room.chaos.active.fogUntilMove = null;
            if (room.chaos.active.invertUntilMove != null && room.chaos.active.invertUntilMove <= room.moves.length) room.chaos.active.invertUntilMove = null;
          }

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
            room.rematchVotes = [];
          }

          broadcast(room, {
            type: 'move_made',
            ...record,
            fen: room.game.fen(),
            moves: room.moves,
            activePlayerId: getActivePlayer(room)?.id ?? null,
            timers: room.timers,
            turnStartedAt: room.turnStartedAt,
            lastActivityAt: room.lastActivityAt,
            serverNow: now,
            result,
            reason,
          });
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
          if (isTeamChat && me.side) {
            for (const p of room.players) {
              if (p.side === me.side && p.connected && p.ws?.readyState === 1) {
                send(p.ws, payload);
              }
            }
          } else {
            broadcast(room, payload);
          }
          break;
        }

        case 'draw_arrow': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me || !me.side) break;
          const payload = {
            type: 'arrow_drawn',
            from: String(msg.from || ''),
            to: String(msg.to || ''),
            color: String(msg.color || '#3B82F6'),
            shape: msg.shape === 'knight' ? 'knight' : 'straight',
            remove: Boolean(msg.remove),
            teamId: teamOfSide(me.side),
          };
          for (const p of room.players) {
            if (p.side === me.side && p.connected && p.ws?.readyState === 1) p.ws.send(JSON.stringify(payload));
          }
          break;
        }

        case 'clear_arrows': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (room && me?.side) {
            const payload = JSON.stringify({ type: 'arrows_cleared', teamId: teamOfSide(me.side) });
            for (const p of room.players) {
              if (p.side === me.side && p.connected && p.ws?.readyState === 1) p.ws.send(payload);
            }
          }
          break;
        }

        case 'team_tactic': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side) break;
          const active = Boolean(msg.active);
          const moves = Array.isArray(msg.moves)
            ? msg.moves.slice(0, 14).map(m => ({
                from: String(m?.from || '').slice(0, 2),
                to: String(m?.to || '').slice(0, 2),
                san: String(m?.san || '').slice(0, 10),
                color: m?.color === 'b' ? 'b' : 'w',
              }))
            : [];
          const payload = JSON.stringify({
            type: 'team_tactic',
            active,
            playerId: me.id,
            playerName: me.name,
            color: me.color,
            teamId: teamOfSide(me.side),
            fen: active && typeof msg.fen === 'string' ? msg.fen.slice(0, 120) : null,
            moves: active ? moves : [],
            lastMove: active && msg.lastMove?.from && msg.lastMove?.to
              ? { from: String(msg.lastMove.from).slice(0, 2), to: String(msg.lastMove.to).slice(0, 2) }
              : null,
          });
          for (const p of room.players) {
            if (p.side === me.side && p.id !== me.id && p.connected && p.ws?.readyState === 1) {
              p.ws.send(payload);
            }
          }
          break;
        }

        case 'resign': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result) break;
          room.result = me.side === 'w' ? 'black_wins' : 'white_wins';
          room.reason = 'resign';
          room.drawOfferFrom = null;
          broadcast(room, { type: 'game_over', result: room.result, reason: 'resign' });
          broadcastState(room, 'room_state');
          break;
        }

        case 'offer_draw': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result) break;
          const hasBot = room.players.some(p => p.isBot);
          if (hasBot) {
            // Bot accepts if user has played at least 6 half-moves, otherwise client handles smart bot decision
            room.result = 'draw';
            room.reason = 'agreement';
            broadcast(room, { type: 'game_over', result: 'draw', reason: 'agreement' });
            broadcastState(room, 'room_state');
            break;
          }
          room.drawOfferFrom = me.side;
          broadcast(room, { type: 'draw_offered', fromSide: me.side, fromName: me.name });
          break;
        }

        case 'respond_draw': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me?.side || room.result || !room.drawOfferFrom || room.drawOfferFrom === me.side) break;
          room.drawOfferFrom = null;
          if (msg.accept) {
            room.result = 'draw';
            room.reason = 'agreement';
            broadcast(room, { type: 'game_over', result: 'draw', reason: 'agreement' });
            broadcastState(room, 'room_state');
          } else {
            broadcast(room, { type: 'draw_declined', byName: me.name });
          }
          break;
        }

        case 'rematch': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me || me.isBot || !me.side || !room.result) break;

          const required = requiredRematchVoters(room);
          const votes = new Set(Array.isArray(room.rematchVotes) ? room.rematchVotes : []);
          votes.add(me.id);
          const validIds = new Set(required.map(p => p.id));
          room.rematchVotes = [...votes].filter(id => validIds.has(id));

          const everyoneConfirmed =
            required.length > 0 && required.every(p => room.rematchVotes.includes(p.id));

          if (!everyoneConfirmed) {
            broadcastState(room, 'room_state');
            break;
          }

          room.game = new Chess();
          const chaosSetup = room.chaos?.enabled ? room.chaos : normalizeChaosSetup(null);
          const applied = applyChaosSetup(room.game, room.timeControl, chaosSetup);
          room.initialFen = applied.fen;
          room.moves = [];
          room.timers = applied.timers;
          if (room.chaos) {
            room.chaos.active = emptyChaosActive();
            room.chaos.removedSquare = applied.removedSquare;
          }
          const now = Date.now();
          room.result = null;
          room.reason = null;
          room.drawOfferFrom = null;
          room.rematchVotes = [];
          room.started = true;
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          // Swap sides for a fair rematch!
          for (const p of room.players) {
            if (p.side === 'w') p.side = 'b';
            else if (p.side === 'b') p.side = 'w';
          }
          broadcastState(room, 'room_state');
          break;
        }

        case 'cancel_rematch': {
          const session = ws.session;
          const room = session && rooms.get(session.roomId);
          const me = room?.players.find(p => p.id === session.playerId);
          if (!room || !me || !room.result) break;
          room.rematchVotes = (Array.isArray(room.rematchVotes) ? room.rematchVotes : []).filter(id => id !== me.id);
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
    broadcastOnlineCount();
  });
});
