import { DurableObject } from 'cloudflare:workers';
import { Chess } from 'chess.js';
import {
  normalizeChaosSetup,
  createChaosRoomState,
  applyChaosSetup,
  emptyChaosActive,
  chaosReady,
} from './chaos.mjs';

const AVATAR_PALETTE = [
  '#4F46E5', '#0EA5E9', '#10B981', '#F59E0B',
  '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6',
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function randomBytesHex(len) {
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function randomBit() {
  const arr = new Uint8Array(1);
  crypto.getRandomValues(arr);
  return arr[0] & 1;
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(input);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

function normalizeCode(input) {
  return String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function teamOfSide(side) {
  return side === 'w' ? 0 : 1;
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
      const game = new Chess();
      const applied = applyChaosSetup(game, room.timeControl, { ...room.chaos, enabled: false });
      room.initialFen = applied.fen;
      room.fen = applied.fen;
      room.timers = applied.timers;
      room.lastTickAt = null;
    }
    return true;
  }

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

function getActivePlayer(room) {
  const game = new Chess(room.fen);
  const side = game.turn();
  const candidates = room.players
    .filter(p => p.side === side)
    .sort((a, b) => a.seat - b.seat);
  if (candidates.length === 0) return null;
  const turnOnSide = Math.floor(room.moves.length / 2);
  return candidates[turnOnSide % candidates.length];
}

function roomStatus(room) {
  if (room.result) return 'finished';
  if (!chaosReady(room)) return 'waiting';
  const hasW = room.players.some(p => p.side === 'w');
  const hasB = room.players.some(p => p.side === 'b');
  if (!hasW || !hasB) return 'waiting';
  const isStarted = room.started === true || room.moves.length > 0;
  return isStarted ? 'playing' : 'waiting';
}

function requiredRematchVoters(room) {
  return room.players.filter(p => !p.isBot && p.side);
}

const BOT_META = {
  novice: { name: 'Бот · Новичок', elo: 600 },
  amateur: { name: 'Бот · Любитель', elo: 1100 },
  club: { name: 'Бот · Клубный', elo: 1600 },
  master: { name: 'Бот · Мастер', elo: 2100 },
};

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    color: p.color,
    side: p.side,
    team: p.side ? teamOfSide(p.side) : null,
    seat: p.seat,
    isAdmin: Boolean(p.isAdmin),
    isBot: Boolean(p.isBot),
    botDifficulty: p.botDifficulty,
    elo: p.elo,
    title: p.title ?? null,
    connected: Boolean(p.connected),
  };
}

function liveTimersOf(room) {
  const timers = [room.timers[0], room.timers[1]];
  if (roomStatus(room) === 'playing' && room.moves.length > 0 && !room.result && room.lastTickAt) {
    const active = getActivePlayer(room);
    if (active?.side) {
      const elapsed = Math.max(0, Math.floor((Date.now() - room.lastTickAt) / 1000));
      const idx = teamOfSide(active.side);
      timers[idx] = Math.max(0, timers[idx] - elapsed);
    }
  }
  return timers;
}

const INACTIVITY_ABORT_MS = 60_000;

function serializeRoom(room, recipientId = null) {
  const status = roomStatus(room);
  const now = Date.now();
  return {
    roomId: room.id,
    code: room.code,
    mode: room.mode,
    timeControl: room.timeControl,
    initialFen: room.initialFen ?? new Chess().fen(),
    fen: room.fen,
    moves: room.moves,
    players: room.players.map(publicPlayer),
    activePlayerId: getActivePlayer(room)?.id ?? null,
    myPlayerId: recipientId,
    timers: liveTimersOf(room),
    status,
    result: room.result,
    reason: room.reason ?? null,
    botOwnerId: room.botOwnerId ?? null,
    botDifficulty: room.botDifficulty ?? null,
    chaos: room.chaos ?? null,
    started: Boolean(room.started || room.moves.length > 0),
    rematchVotes: Array.isArray(room.rematchVotes) ? room.rematchVotes : [],
    turnStartedAt: status === 'playing' ? (room.turnStartedAt || room.lastTickAt || room.createdAt) : null,
    lastActivityAt: status === 'playing' ? (room.lastActivityAt || room.turnStartedAt || room.lastTickAt || room.createdAt) : null,
    inactivityAbortMs: INACTIVITY_ABORT_MS,
    serverNow: now,
    createdAt: room.createdAt,
  };
}

function assignFreeSlot(room, player) {
  const taken = room.players.filter(p => p.side);
  const countOf = (side) => taken.filter(p => p.side === side).length;

  let side;
  if (countOf('w') === 0 && countOf('b') === 0) {
    side = 'w';
  } else if (countOf('b') > countOf('w')) {
    side = 'w';
  } else if (countOf('w') > countOf('b')) {
    side = 'b';
  } else {
    const adminSide = room.players.find(p => p.isAdmin)?.side;
    side = room.mode === '1v1' ? 'b' : (adminSide || 'w');
  }

  const usedSeats = new Set(room.players.filter(p => p.side === side).map(p => p.seat));
  const maxSeats = room.mode === '2v2' ? 2 : 1;
  let seat = 0;
  for (let s = 0; s < maxSeats; s++) {
    if (!usedSeats.has(s)) { seat = s; break; }
  }

  player.side = side;
  player.seat = seat;
}

/**
 * Durable Object hosting all EvalChess rooms and IP-based temporary accounts.
 * Persists state to SQLite so WebSocket hibernation never loses active games.
 */
export class EvalChessHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS ip_accounts (
        ip TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        color TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS rooms (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);
    try { this.sql.exec('ALTER TABLE ip_accounts ADD COLUMN elo INTEGER DEFAULT 1200'); } catch { /* column already exists */ }
    this.rooms = new Map();
    for (const row of this.sql.exec('SELECT id, data FROM rooms')) {
      try {
        this.rooms.set(row.id, JSON.parse(row.data));
      } catch { /* ignore corrupt row */ }
    }
  }

  saveRoom(room) {
    this.rooms.set(room.id, room);
    this.sql.exec(
      'INSERT OR REPLACE INTO rooms (id, code, data, updated_at) VALUES (?, ?, ?, ?)',
      room.id,
      room.code,
      JSON.stringify(room),
      Date.now(),
    );
  }

  deleteRoom(roomId) {
    this.rooms.delete(roomId);
    this.sql.exec('DELETE FROM rooms WHERE id = ?', roomId);
  }

  async getOrCreateAccount(ip) {
    const rows = [...this.sql.exec('SELECT name, color, elo, created_at FROM ip_accounts WHERE ip = ?', ip)];
    if (rows.length > 0) {
      return {
        name: rows[0].name,
        color: rows[0].color,
        elo: typeof rows[0].elo === 'number' && rows[0].elo >= 100 ? rows[0].elo : 1200,
        createdAt: rows[0].created_at,
      };
    }
    const hash = await sha256Hex(ip);
    const num = hash.slice(0, 4).toUpperCase();
    const color = AVATAR_PALETTE[parseInt(hash.slice(4, 8), 16) % AVATAR_PALETTE.length];
    const account = { name: `Игрок ${num}`, color, elo: 1200, createdAt: Date.now() };
    this.sql.exec(
      'INSERT OR REPLACE INTO ip_accounts (ip, name, color, elo, created_at) VALUES (?, ?, ?, ?, ?)',
      ip,
      account.name,
      account.color,
      account.elo,
      account.createdAt,
    );
    return account;
  }

  updateAccount(ip, name, color, elo) {
    this.sql.exec(
      'UPDATE ip_accounts SET name = ?, color = ?, elo = ? WHERE ip = ?',
      name,
      color,
      elo,
      ip,
    );
  }

  generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 50; attempt++) {
      const bytes = new Uint8Array(6);
      crypto.getRandomValues(bytes);
      const raw = Array.from(bytes, b => chars[b % chars.length]).join('');
      const code = raw.slice(0, 4) + '-' + raw.slice(4);
      if (![...this.rooms.values()].some(r => r.code === code)) return code;
    }
    return randomBytesHex(4).toUpperCase();
  }

  getAttachment(ws) {
    return ws.deserializeAttachment() || { ip: 'unknown', roomId: null, playerId: null };
  }

  setAttachment(ws, att) {
    ws.serializeAttachment(att);
  }

  send(ws, msg) {
    try { ws.send(JSON.stringify(msg)); } catch { /* socket closed */ }
  }

  socketsInRoom(roomId) {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (att.roomId === roomId && att.playerId) {
        out.push({ ws, att });
      }
    }
    return out;
  }

  broadcast(room, msg) {
    const payload = JSON.stringify(msg);
    for (const { ws } of this.socketsInRoom(room.id)) {
      try { ws.send(payload); } catch { /* */ }
    }
  }

  broadcastState(room, type = 'room_state') {
    for (const { ws, att } of this.socketsInRoom(room.id)) {
      this.send(ws, { type, ...serializeRoom(room, att.playerId) });
    }
  }

  broadcastOnlineCount() {
    const sockets = this.ctx.getWebSockets();
    const payload = JSON.stringify({ type: 'online_count', count: sockets.length });
    for (const ws of sockets) {
      try { ws.send(payload); } catch { /* socket closed */ }
    }
  }

  async ensureAlarm() {
    const hasActiveWork = [...this.rooms.values()].some(r =>
      (roomStatus(r) === 'playing' && !r.result) ||
      r.players.some(p => !p.connected && !p.isBot && p.disconnectedAt)
    );
    if (hasActiveWork) {
      const existing = await this.ctx.storage.getAlarm();
      if (!existing) await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  async alarm() {
    const now = Date.now();
    let keepRunning = false;

    for (const room of [...this.rooms.values()]) {
      let changed = false;

      // Auto-abort active game ONLY if a human player disconnected >= 60s or had zero mouse/input activity >= 60s
      if (roomStatus(room) === 'playing' && !room.result) {
        const longDisconnected = room.players.some(
          p => !p.connected && !p.isBot && p.disconnectedAt && (now - p.disconnectedAt) >= INACTIVITY_ABORT_MS,
        );
        const active = getActivePlayer(room);
        const lastAct = room.lastActivityAt || room.turnStartedAt || room.lastTickAt || room.createdAt;
        const afkTimedOut = Boolean(active && !active.isBot && (now - lastAct) >= INACTIVITY_ABORT_MS);

        if (longDisconnected || afkTimedOut) {
          room.result = 'aborted';
          room.reason = 'inactivity';
          room.rematchVotes = [];
          this.saveRoom(room);
          this.broadcast(room, { type: 'game_over', result: 'aborted', reason: 'inactivity' });
          this.broadcastState(room, 'room_state');
          continue;
        }
      }

      // Remove waiting/finished players who stayed disconnected past 60s grace period
      const beforeCount = room.players.length;
      room.players = room.players.filter(p =>
        p.connected || p.isBot || !p.disconnectedAt || (now - p.disconnectedAt) < 60_000
      );
      if (room.players.length !== beforeCount) {
        changed = true;
        if (room.players.filter(p => !p.isBot).length === 0) {
          this.deleteRoom(room.id);
          continue;
        }
        if (!room.players.some(p => p.isAdmin)) room.players[0].isAdmin = true;
        this.broadcastState(room, 'player_joined');
      }

      if (room.players.some(p => !p.connected && !p.isBot && p.disconnectedAt)) {
        keepRunning = true;
      }

      // Tick authoritative clock for active games
      if (roomStatus(room) === 'playing' && !room.result) {
        keepRunning = true;
        if (!room.turnStartedAt) {
          room.turnStartedAt = now;
          changed = true;
        }
        if (!room.lastActivityAt) {
          room.lastActivityAt = room.turnStartedAt || now;
          changed = true;
        }
        if (room.moves.length > 0) {
          const active = getActivePlayer(room);
          if (active) {
            const elapsed = room.lastTickAt ? Math.max(1, Math.floor((now - room.lastTickAt) / 1000)) : 1;
            room.lastTickAt = now;
            const idx = teamOfSide(active.side);
            room.timers[idx] = Math.max(0, room.timers[idx] - elapsed);
            changed = true;
            if (room.timers[idx] === 0) {
              room.result = idx === 0 ? 'black_wins' : 'white_wins';
              room.reason = 'timeout';
              this.saveRoom(room);
              this.broadcast(room, { type: 'game_over', result: room.result, reason: 'timeout' });
              this.broadcastState(room, 'room_state');
              continue;
            }
          }
        }
      }

      // Expire idle empty/finished rooms older than 6 hours
      if (now - room.createdAt > 6 * 3600 * 1000 && this.socketsInRoom(room.id).length === 0) {
        this.deleteRoom(room.id);
        continue;
      }

      if (changed) this.saveRoom(room);
    }

    if (keepRunning) {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
    }
  }

  detachSocket(ws) {
    const att = this.getAttachment(ws);
    if (!att.roomId || !att.playerId) return;
    const room = this.rooms.get(att.roomId);
    this.setAttachment(ws, { ip: att.ip, roomId: null, playerId: null });
    if (!room) return;
    const player = room.players.find(p => p.id === att.playerId);
    if (!player || player.isBot) return;
    player.connected = false;
    player.disconnectedAt = Date.now();
    this.saveRoom(room);
    this.broadcastState(room, 'player_joined');
    this.ensureAlarm();
  }

  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      const body = JSON.stringify({
        ok: true,
        rooms: this.rooms.size,
        connections: this.ctx.getWebSockets().length,
        runtime: 'cloudflare',
      });
      return new Response(request.method === 'HEAD' ? null : body, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
      });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const ip =
        request.headers.get('CF-Connecting-IP') ||
        (request.headers.get('X-Forwarded-For') || '').split(',')[0].trim() ||
        'unknown';
      const account = await this.getOrCreateAccount(ip);

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      this.setAttachment(server, { ip, roomId: null, playerId: null });
      this.send(server, { type: 'profile', name: account.name, color: account.color, elo: account.elo ?? 1200 });
      this.broadcastOnlineCount();

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response(
      '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>EvalChess WS</title></head><body style="font-family:sans-serif;padding:40px"><h2>♛ EvalChess Sync Service</h2><p>Online.</p></body></html>',
      { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...CORS_HEADERS } },
    );
  }

  async webSocketMessage(ws, raw) {
    let msg;
    try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); }
    catch { return this.send(ws, { type: 'error', message: 'Неверный формат сообщения' }); }

    // Ultra-fast keepalive without touching SQLite
    if (msg.type === 'ping') {
      return this.send(ws, { type: 'pong' });
    }

    const att = this.getAttachment(ws);
    if (msg.type === 'sync_room') {
      let room = att.roomId && this.rooms.get(att.roomId);
      let playerId = att.playerId;
      if (!room && msg.roomCode && msg.playerId) {
        const code = normalizeCode(msg.roomCode);
        const found = [...this.rooms.values()].find(r => normalizeCode(r.code) === code);
        const existing = found?.players.find(p => p.id === msg.playerId && !p.isBot);
        if (found && existing) {
          room = found;
          playerId = existing.id;
          existing.connected = true;
          existing.disconnectedAt = null;
          this.setAttachment(ws, { ip: att.ip, roomId: room.id, playerId: existing.id });
          this.saveRoom(room);
        }
      }
      if (room && playerId) {
        this.send(ws, { type: 'room_state', ...serializeRoom(room, playerId) });
      }
      return;
    }

    const ip = att.ip || 'unknown';
    const account = await this.getOrCreateAccount(ip);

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
              return this.send(ws, { type: 'error', message: 'Имя должно содержать минимум 2 символа' });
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
          this.updateAccount(ip, account.name, account.color, account.elo ?? 1200);
          this.send(ws, { type: 'profile', name: account.name, color: account.color, elo: account.elo ?? 1200 });
          if (att.roomId && att.playerId) {
            const room = this.rooms.get(att.roomId);
            const me = room?.players.find(p => p.id === att.playerId);
            if (me && !me.isBot) {
              me.name = account.name;
              me.color = account.color;
              me.elo = account.elo ?? 1200;
              if (hasTitleField) me.title = account.title ?? null;
              this.saveRoom(room);
              this.broadcastState(room, 'room_state');
            }
          }
          break;
        }

        case 'admin_update_player': {
          const room = att.roomId && this.rooms.get(att.roomId);
          if (!room) break;
          const target = room.players.find(p => p.id === String(msg.targetPlayerId || ''));
          if (!target) break;
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) target.elo = nextElo;
          if (Object.prototype.hasOwnProperty.call(msg, 'title')) {
            target.title = cleanTitle(msg.title);
          }
          this.saveRoom(room);
          this.broadcastState(room, 'room_state');
          break;
        }

        case 'create_room': {
          if (att.roomId) this.detachSocket(ws);
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) {
            account.elo = nextElo;
            this.updateAccount(ip, account.name, account.color, account.elo);
          }
          const mode = msg.mode === '2v2' ? '2v2' : '1v1';
          const timeControl = String(msg.timeControl || '10+5').slice(0, 10);
          const chaosSetup = normalizeChaosSetup(msg.chaos);
          const game = new Chess();
          const applied = applyChaosSetup(game, timeControl, chaosSetup);

          const room = {
            id: randomBytesHex(6),
            code: this.generateCode(),
            mode,
            timeControl,
            initialFen: applied.fen,
            fen: applied.fen,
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
            lastTickAt: null,
            turnStartedAt: null,
            lastActivityAt: null,
            createdAt: Date.now(),
          };

          const me = {
            id: `p_${randomBytesHex(5)}`,
            name: account.name,
            color: account.color,
            elo: account.elo ?? 1200,
            isAdmin: true,
            isBot: false,
            side: 'w',
            seat: 0,
            connected: true,
            disconnectedAt: null,
          };
          if (room.chaos) room.chaos.acceptedBy = [me.id];
          if (msg.preferredSide === 'w' || msg.preferredSide === 'b') {
            me.side = msg.preferredSide;
          } else if (msg.preferredSide === 'random') {
            me.side = randomBit() === 0 ? 'w' : 'b';
          }
          room.players.push(me);

          this.saveRoom(room);
          this.setAttachment(ws, { ip, roomId: room.id, playerId: me.id });
          this.send(ws, { type: 'room_created', ...serializeRoom(room, me.id) });
          break;
        }

        case 'join_room': {
          const nextElo = clampElo(msg.elo);
          if (nextElo !== null) {
            account.elo = nextElo;
            this.updateAccount(ip, account.name, account.color, account.elo);
          }
          const code = normalizeCode(msg.roomId);
          const room = [...this.rooms.values()].find(r => normalizeCode(r.code) === code);
          if (!room) {
            return this.send(ws, { type: 'error', message: 'Комната не найдена или уже закрыта' });
          }
          const maxPlayers = room.mode === '2v2' ? 4 : 2;

          // Reconnect to existing seat (detach any stale duplicate socket for same playerId first)
          const existing = msg.playerId && room.players.find(p => p.id === msg.playerId && !p.isBot);
          if (existing) {
            for (const { ws: oldWs, att: oldAtt } of this.socketsInRoom(room.id)) {
              if (oldWs !== ws && oldAtt.playerId === existing.id) {
                this.setAttachment(oldWs, { ip: oldAtt.ip, roomId: null, playerId: null });
              }
            }
            existing.connected = true;
            existing.disconnectedAt = null;
            existing.name = account.name;
            existing.color = account.color;
            existing.elo = account.elo ?? existing.elo ?? 1200;
            this.saveRoom(room);
            this.setAttachment(ws, { ip, roomId: room.id, playerId: existing.id });
            this.broadcastState(room, 'room_state');
            break;
          }

          if (room.players.filter(p => !p.isBot).length >= maxPlayers) {
            return this.send(ws, { type: 'error', message: 'Комната заполнена' });
          }

          if (att.roomId) this.detachSocket(ws);

          if (room.players.some(p => p.isBot)) {
            room.players = room.players.filter(p => !p.isBot);
            room.botOwnerId = null;
            if (room.moves.length === 0) room.started = false;
          }

          const me = {
            id: `p_${randomBytesHex(5)}`,
            name: account.name,
            color: account.color,
            elo: account.elo ?? 1200,
            title: account.title ?? null,
            isAdmin: false,
            isBot: false,
            side: null,
            seat: 0,
            connected: true,
            disconnectedAt: null,
          };
          assignFreeSlot(room, me);
          room.players.push(me);
          this.saveRoom(room);
          this.setAttachment(ws, { ip, roomId: room.id, playerId: me.id });
          this.broadcastState(room, 'player_joined');
          await this.ensureAlarm();
          break;
        }

        case 'leave_room': {
          this.detachSocket(ws);
          this.send(ws, { type: 'room_left' });
          break;
        }

        case 'enable_bot': {
          const room = att.roomId && this.rooms.get(att.roomId);
          if (!room || room.mode !== '1v1' || room.players.length > 1) {
            return this.send(ws, { type: 'error', message: 'Бот доступен только в одиночной комнате 1×1' });
          }
          const me = room.players.find(p => p.id === att.playerId);
          if (!me) break;
          const diff = BOT_META[msg.difficulty] ? msg.difficulty : 'club';
          const meta = BOT_META[diff];
          room.players.push({
            id: `bot_${randomBytesHex(4)}`,
            name: meta.name,
            color: '#64748B',
            isAdmin: false,
            isBot: true,
            botDifficulty: diff,
            elo: meta.elo,
            side: me.side === 'w' ? 'b' : 'w',
            seat: 0,
            connected: true,
            disconnectedAt: null,
          });
          room.botOwnerId = me.id;
          room.botDifficulty = diff;
          // Solo vs Bot launches smoothly right away
          const now = Date.now();
          room.started = true;
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          room.lastTickAt = now;
          this.saveRoom(room);
          this.broadcastState(room, 'player_joined');
          await this.ensureAlarm();
          break;
        }

        case 'start_game': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me || room.result) break;
          const hasW = room.players.some(p => p.side === 'w');
          const hasB = room.players.some(p => p.side === 'b');
          if (!hasW || !hasB) {
            return this.send(ws, { type: 'error', message: 'Нужны игроки за Белых и Чёрных, чтобы начать партию' });
          }
          if (!chaosReady(room)) {
            return this.send(ws, { type: 'error', message: 'Сначала все игроки должны подтвердить условия Chaos Mode' });
          }
          const now = Date.now();
          room.started = true;
          room.rematchVotes = [];
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          room.lastTickAt = now;
          this.saveRoom(room);
          this.broadcastState(room, 'room_state');
          await this.ensureAlarm();
          break;
        }

        case 'player_activity': {
          const room = att.roomId && this.rooms.get(att.roomId);
          if (!room || room.result || roomStatus(room) !== 'playing') break;
          const active = getActivePlayer(room);
          const me = room.players.find(p => p.id === att.playerId);
          if (!active || !me || active.id !== me.id) break;
          const now = Date.now();
          if (!room.lastActivityAt || now - room.lastActivityAt >= 2000) {
            room.lastActivityAt = now;
            this.saveRoom(room);
            this.broadcast(room, { type: 'activity_updated', lastActivityAt: now, serverNow: now });
          }
          break;
        }

        case 'chaos_action': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me) break;
          if (!applyChaosAction(room, me, String(msg.action || ''))) {
            return this.send(ws, { type: 'error', message: 'Сначала подтвердите условия Chaos Mode' });
          }
          if (roomStatus(room) === 'playing' && !room.turnStartedAt) {
            room.turnStartedAt = Date.now();
          }
          this.saveRoom(room);
          this.broadcastState(room, 'room_state');
          await this.ensureAlarm();
          break;
        }

        case 'make_move': {
          let room = att.roomId && this.rooms.get(att.roomId);
          let playerId = att.playerId;
          // Self-heal socket attachment if client reconnected right as the move was sent
          if ((!room || !playerId) && msg.roomCode && msg.playerId) {
            const code = normalizeCode(msg.roomCode);
            const found = [...this.rooms.values()].find(r => normalizeCode(r.code) === code);
            const seat = found?.players.find(p => p.id === msg.playerId && !p.isBot);
            if (found && seat) {
              room = found;
              playerId = seat.id;
              seat.connected = true;
              seat.disconnectedAt = null;
              this.setAttachment(ws, { ip, roomId: room.id, playerId: seat.id });
            }
          }
          if (!room || !playerId) {
            return this.send(ws, { type: 'error', message: 'Соединение с комнатой восстановлено — повторите ход' });
          }
          const me = room.players.find(p => p.id === playerId);
          if (!me) break;
          if (room.result || roomStatus(room) !== 'playing') {
            this.send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
            break;
          }
          const active = getActivePlayer(room);
          if (!active) break;

          const isBotController = active.isBot && room.botOwnerId === me.id && msg.byBot === true;
          if (active.id !== me.id && !isBotController) {
            this.send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
            return this.send(ws, { type: 'error', message: 'Сейчас не ваш ход' });
          }

          const game = new Chess(room.fen);
          let move;
          try {
            move = game.move({
              from: String(msg.from || ''),
              to: String(msg.to || ''),
              promotion: msg.promotion || 'q',
            });
          } catch {
            move = null;
          }
          if (!move) {
            this.send(ws, { type: 'room_state', ...serializeRoom(room, me.id) });
            return this.send(ws, { type: 'error', message: 'Нелегальный ход' });
          }

          const now = Date.now();
          if (room.moves.length > 0 && room.lastTickAt) {
            const elapsed = Math.floor((now - room.lastTickAt) / 1000);
            if (elapsed > 0) {
              const idx = teamOfSide(move.color);
              room.timers[idx] = Math.max(0, room.timers[idx] - elapsed);
            }
          }
          room.lastTickAt = now;
          room.turnStartedAt = now;
          room.lastActivityAt = now;

          const [, inc] = getTimeControlSeconds(room.timeControl);
          if (inc > 0) room.timers[teamOfSide(move.color)] += inc;

          const record = {
            san: move.san,
            from: move.from,
            to: move.to,
            color: move.color,
            playerId: active.id,
            captured: move.captured,
            promotion: move.promotion,
          };
          room.fen = game.fen();
          room.moves.push(record);
          if (room.chaos?.active) {
            if (room.chaos.active.fogUntilMove != null && room.chaos.active.fogUntilMove <= room.moves.length) room.chaos.active.fogUntilMove = null;
            if (room.chaos.active.invertUntilMove != null && room.chaos.active.invertUntilMove <= room.moves.length) room.chaos.active.invertUntilMove = null;
          }

          let result = null;
          let reason = null;
          if (game.isGameOver()) {
            reason = game.isCheckmate() ? 'checkmate' : 'stalemate';
            result = game.isCheckmate()
              ? (move.color === 'w' ? 'white_wins' : 'black_wins')
              : 'draw';
            room.result = result;
            room.reason = reason;
            room.rematchVotes = [];
          }

          this.saveRoom(room);
          this.broadcast(room, {
            type: 'move_made',
            ...record,
            fen: room.fen,
            moves: room.moves,
            activePlayerId: getActivePlayer(room)?.id ?? null,
            timers: room.timers,
            turnStartedAt: room.turnStartedAt,
            lastActivityAt: room.lastActivityAt,
            serverNow: now,
            result,
            reason,
          });
          if (result) this.broadcastState(room, 'room_state');
          await this.ensureAlarm();
          break;
        }

        case 'assign_players': {
          const room = att.roomId && this.rooms.get(att.roomId);
          if (!room || room.mode !== '2v2') break;
          const admin = room.players.find(p => p.id === att.playerId);
          if (!admin?.isAdmin) {
            return this.send(ws, { type: 'error', message: 'Распределять команды может только администратор' });
          }
          if (!Array.isArray(msg.assignments)) break;

          const used = new Set();
          const next = new Map();
          for (const item of msg.assignments) {
            const side = item.side === 'b' ? 'b' : 'w';
            const seat = Number(item.seat) === 1 ? 1 : 0;
            const key = `${side}:${seat}`;
            if (used.has(key)) {
              return this.send(ws, { type: 'error', message: 'Одно место не может занимать два игрока' });
            }
            used.add(key);
            next.set(String(item.playerId), { side, seat });
          }
          if (next.size !== room.players.length) {
            return this.send(ws, { type: 'error', message: 'Нужно распределить всех игроков' });
          }
          for (const p of room.players) {
            const slot = next.get(p.id);
            if (slot) { p.side = slot.side; p.seat = slot.seat; }
          }
          this.saveRoom(room);
          this.broadcastState(room, 'player_joined');
          break;
        }

        case 'chat_message': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          const text = String(msg.text || '').trim().slice(0, 300);
          if (!room || !me || !text) break;
          const isTeamChat = Boolean(msg.teamChat);
          const payload = {
            type: 'chat_received',
            id: randomBytesHex(6),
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
            const sideIds = new Set(room.players.filter(p => p.side === me.side).map(p => p.id));
            for (const { ws: peer, att: pAtt } of this.socketsInRoom(room.id)) {
              if (sideIds.has(pAtt.playerId)) this.send(peer, payload);
            }
          } else {
            this.broadcast(room, payload);
          }
          break;
        }

        case 'draw_arrow': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me?.side) break;
          const payload = {
            type: 'arrow_drawn',
            from: String(msg.from || ''),
            to: String(msg.to || ''),
            color: String(msg.color || '#3B82F6'),
            shape: msg.shape === 'knight' ? 'knight' : 'straight',
            remove: Boolean(msg.remove),
            teamId: teamOfSide(me.side),
          };
          const sideIds = new Set(room.players.filter(p => p.side === me.side).map(p => p.id));
          for (const { ws: peer, att: pAtt } of this.socketsInRoom(room.id)) {
            if (sideIds.has(pAtt.playerId)) this.send(peer, payload);
          }
          break;
        }

        case 'clear_arrows': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (room && me?.side) {
            const sideIds = new Set(room.players.filter(p => p.side === me.side).map(p => p.id));
            for (const { ws: peer, att: pAtt } of this.socketsInRoom(room.id)) {
              if (sideIds.has(pAtt.playerId)) {
                this.send(peer, { type: 'arrows_cleared', teamId: teamOfSide(me.side) });
              }
            }
          }
          break;
        }

        case 'team_tactic': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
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
          const payload = {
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
          };
          const teammateIds = new Set(
            room.players.filter(p => p.side === me.side && p.id !== me.id).map(p => p.id),
          );
          for (const { ws: peer, att: pAtt } of this.socketsInRoom(room.id)) {
            if (teammateIds.has(pAtt.playerId)) this.send(peer, payload);
          }
          break;
        }

        case 'resign': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me?.side || room.result) break;
          room.result = me.side === 'w' ? 'black_wins' : 'white_wins';
          room.reason = 'resign';
          room.drawOfferFrom = null;
          this.saveRoom(room);
          this.broadcast(room, { type: 'game_over', result: room.result, reason: 'resign' });
          this.broadcastState(room, 'room_state');
          break;
        }

        case 'offer_draw': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me?.side || room.result) break;
          const hasBot = room.players.some(p => p.isBot);
          if (hasBot) {
            room.result = 'draw';
            room.reason = 'agreement';
            this.saveRoom(room);
            this.broadcast(room, { type: 'game_over', result: 'draw', reason: 'agreement' });
            this.broadcastState(room, 'room_state');
            break;
          }
          room.drawOfferFrom = me.side;
          this.saveRoom(room);
          this.broadcast(room, { type: 'draw_offered', fromSide: me.side, fromName: me.name });
          break;
        }

        case 'respond_draw': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me?.side || room.result || !room.drawOfferFrom || room.drawOfferFrom === me.side) break;
          room.drawOfferFrom = null;
          if (msg.accept) {
            room.result = 'draw';
            room.reason = 'agreement';
            this.saveRoom(room);
            this.broadcast(room, { type: 'game_over', result: 'draw', reason: 'agreement' });
            this.broadcastState(room, 'room_state');
          } else {
            this.saveRoom(room);
            this.broadcast(room, { type: 'draw_declined', byName: me.name });
          }
          break;
        }

        case 'rematch': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me || me.isBot || !me.side || !room.result) break;

          const required = requiredRematchVoters(room);
          const votes = new Set(Array.isArray(room.rematchVotes) ? room.rematchVotes : []);
          votes.add(me.id);
          // Prune votes from players no longer seated
          const validIds = new Set(required.map(p => p.id));
          room.rematchVotes = [...votes].filter(id => validIds.has(id));

          const everyoneConfirmed =
            required.length > 0 && required.every(p => room.rematchVotes.includes(p.id));

          if (!everyoneConfirmed) {
            this.saveRoom(room);
            this.broadcastState(room, 'room_state');
            break;
          }

          const game = new Chess();
          const chaosSetup = room.chaos?.enabled ? room.chaos : normalizeChaosSetup(null);
          const applied = applyChaosSetup(game, room.timeControl, chaosSetup);
          room.initialFen = applied.fen;
          room.fen = applied.fen;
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
          room.lastTickAt = now;
          room.turnStartedAt = now;
          room.lastActivityAt = now;
          for (const p of room.players) {
            if (p.side === 'w') p.side = 'b';
            else if (p.side === 'b') p.side = 'w';
          }
          this.saveRoom(room);
          this.broadcastState(room, 'room_state');
          await this.ensureAlarm();
          break;
        }

        case 'cancel_rematch': {
          const room = att.roomId && this.rooms.get(att.roomId);
          const me = room?.players.find(p => p.id === att.playerId);
          if (!room || !me || !room.result) break;
          room.rematchVotes = (Array.isArray(room.rematchVotes) ? room.rematchVotes : []).filter(id => id !== me.id);
          this.saveRoom(room);
          this.broadcastState(room, 'room_state');
          break;
        }
      }
    } catch (e) {
      console.error('[CF-WS] error:', e);
      this.send(ws, { type: 'error', message: 'Ошибка обработки сообщения' });
    }
  }

  webSocketClose(ws) {
    this.detachSocket(ws);
    this.broadcastOnlineCount();
  }

  webSocketError(ws) {
    this.detachSocket(ws);
    this.broadcastOnlineCount();
  }
}

export default {
  async fetch(request, env) {
    const id = env.EVALCHESS.idFromName('global');
    const stub = env.EVALCHESS.get(id);
    return stub.fetch(request);
  },
};
