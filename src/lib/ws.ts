import type { BotDifficulty, GameMode, RoomState, ServerMove, PieceColor, SidePreference, TacticMove } from './types';
import type { ChaosAction, ChaosSetup } from './chaos';

// Purge any legacy saved custom server URL so all clients always use the built-in cloud server
try { localStorage.removeItem('evalchess_ws_url'); } catch { /* */ }

// Built-in protected cloud synchronization endpoint (always pre-filled, never exposed in UI)
const BUILTIN_CLOUD_WS = (() => {
  const fromEnv = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (fromEnv) return fromEnv;
  return ['wss://', 'evalchess', '.mhrtvb-a304093', '.workers.dev', '/ws'].join('');
})();

export type WsStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type WsMessage =
  | { type: 'update_profile'; name?: string; elo?: number }
  | { type: 'create_room'; mode: GameMode; timeControl: string; preferredSide?: SidePreference; chaos?: ChaosSetup; elo?: number }
  | { type: 'chaos_action'; action: ChaosAction }
  | { type: 'join_room'; roomId: string; playerId?: string; elo?: number }
  | { type: 'sync_room' }
  | { type: 'ping' }
  | { type: 'leave_room' }
  | { type: 'enable_bot'; difficulty?: BotDifficulty }
  | { type: 'make_move'; from: string; to: string; promotion?: string; byBot?: boolean }
  | { type: 'assign_players'; assignments: { playerId: string; side: PieceColor; seat: number }[] }
  | { type: 'chat_message'; text: string; teamChat: boolean }
  | { type: 'draw_arrow'; from: string; to: string; color: string; shape?: 'straight' | 'knight'; remove?: boolean }
  | { type: 'clear_arrows' }
  | { type: 'team_tactic'; active: boolean; fen?: string | null; moves?: TacticMove[]; lastMove?: { from: string; to: string } | null }
  | { type: 'resign' }
  | { type: 'offer_draw' }
  | { type: 'respond_draw'; accept: boolean }
  | { type: 'rematch' };

export type WsResponse =
  | { type: 'profile'; name: string; color: string; elo?: number }
  | { type: 'online_count'; count: number }
  | { type: 'pong' }
  | ({ type: 'room_created' | 'room_state' | 'player_joined' } & RoomState)
  | { type: 'room_left' }
  | {
      type: 'move_made';
      san: string;
      from: string;
      to: string;
      color: PieceColor;
      playerId: string;
      captured?: string;
      promotion?: string;
      fen: string;
      moves: ServerMove[];
      activePlayerId: string | null;
      timers: number[];
      result: string | null;
      reason: string | null;
    }
  | {
      type: 'chat_received';
      id: string;
      playerId: string;
      playerName: string;
      color: string;
      text: string;
      teamChat: boolean;
      side: PieceColor | null;
      teamId: number | null;
      timestamp: number;
    }
  | { type: 'arrow_drawn'; from: string; to: string; color: string; shape?: 'straight' | 'knight'; remove?: boolean; teamId: number }
  | { type: 'arrows_cleared'; teamId: number }
  | {
      type: 'team_tactic';
      active: boolean;
      playerId: string;
      playerName: string;
      color: string;
      teamId: number;
      fen: string | null;
      moves: TacticMove[];
      lastMove: { from: string; to: string } | null;
    }
  | { type: 'draw_offered'; fromSide: PieceColor; fromName: string }
  | { type: 'draw_declined'; byName: string }
  | { type: 'game_over'; result: string; reason: string }
  | { type: 'error'; message: string };

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
let reconnectAttempt = 0;
let status: WsStatus = 'disconnected';
let latestOnlineCount: number | null = null;
let messageHandlers: ((msg: WsResponse) => void)[] = [];
let statusHandlers: ((s: WsStatus) => void)[] = [];
let onlineCountHandlers: ((count: number | null) => void)[] = [];
let manualClose = false;
let lifecycleBound = false;

function setStatus(next: WsStatus) {
  if (status === next) return;
  status = next;
  statusHandlers.forEach(h => h(next));
}

function setOnlineCount(count: number | null) {
  if (latestOnlineCount === count) return;
  latestOnlineCount = count;
  onlineCountHandlers.forEach(h => h(count));
}

export function getWsStatus(): WsStatus {
  return status;
}

export function getLatestOnlineCount(): number | null {
  return latestOnlineCount;
}

function normalizeWsUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  let url: string;
  if (/^wss?:\/\//i.test(trimmed)) {
    url = trimmed;
  } else if (/^https?:\/\//i.test(trimmed)) {
    url = trimmed.replace(/^http/i, 'ws');
  } else {
    const isLocal = /^(localhost|127\.|10\.|192\.168\.|0\.0\.0\.0)/i.test(trimmed);
    url = `${isLocal ? 'ws' : 'wss'}://${trimmed}`;
  }
  try {
    const parsed = new URL(url);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
      return parsed.toString();
    }
  } catch { /* keep as-is */ }
  return url;
}

/** Always returns the pre-configured protected cloud server endpoint (never shown/editable in UI). */
function resolveServerEndpoint(): string {
  return normalizeWsUrl(BUILTIN_CLOUD_WS);
}

function stopTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
}

function scheduleReconnect() {
  if (manualClose || reconnectTimer) return;
  // Do not waste battery/network reconnecting while tab is hidden or device is offline
  if (typeof document !== 'undefined' && document.hidden) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  // Smooth capped exponential backoff: 1.5s -> 3s -> 6s -> 12s -> 20s (no constant hammering!)
  const delays = [1500, 3000, 6000, 12000, 20000];
  const delay = delays[Math.min(reconnectAttempt, delays.length - 1)];
  reconnectAttempt++;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectWs().catch(() => { /* backoff continues cleanly on close */ });
  }, delay);
}

function bindLifecycleListeners() {
  if (lifecycleBound || typeof window === 'undefined') return;
  lifecycleBound = true;

  const wakeAndSync = () => {
    if (manualClose) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    if (ws && ws.readyState === WebSocket.OPEN) {
      // Tab/phone just woke up — pull authoritative room state immediately!
      sendWs({ type: 'sync_room' });
    } else if (!ws || ws.readyState === WebSocket.CLOSED) {
      reconnectAttempt = 0;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      connectWs().catch(() => {});
    }
  };

  window.addEventListener('online', wakeAndSync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wakeAndSync();
  });
}

export function connectWs(): Promise<void> {
  bindLifecycleListeners();
  const endpoint = resolveServerEndpoint();

  return new Promise((resolve, reject) => {
    if (!endpoint) {
      setStatus('error');
      reject(new Error('Сервер недоступен'));
      return;
    }

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      if (ws.readyState === WebSocket.OPEN) resolve();
      else ws.addEventListener('open', () => resolve(), { once: true });
      return;
    }

    if (ws) {
      const old = ws;
      ws = null;
      old.onclose = null;
      old.onerror = null;
      old.onmessage = null;
      try { old.close(); } catch { /* */ }
    }

    manualClose = false;
    setStatus('connecting');

    try {
      const socket = new WebSocket(endpoint);
      ws = socket;

      socket.onopen = () => {
        reconnectAttempt = 0;
        setStatus('connected');
        // Ultra-lightweight 45s keepalive ping solely to keep mobile/NAT WebSockets open (zero HTTP checks!)
        if (keepaliveTimer) clearInterval(keepaliveTimer);
        keepaliveTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN && (typeof document === 'undefined' || !document.hidden)) {
            try { socket.send('{"type":"ping"}'); } catch { /* */ }
          }
        }, 45_000);
        resolve();
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsResponse;
          if (msg.type === 'pong') return;
          if (msg.type === 'online_count') {
            setOnlineCount(msg.count);
            return;
          }
          messageHandlers.forEach(h => h(msg));
        } catch {
          /* ignore malformed frames */
        }
      };

      socket.onerror = () => {
        if (status !== 'connected') setStatus('error');
      };

      socket.onclose = () => {
        if (ws === socket) {
          ws = null;
          if (keepaliveTimer) {
            clearInterval(keepaliveTimer);
            keepaliveTimer = null;
          }
        }
        setStatus('disconnected');
        reject(new Error('Соединение закрыто'));
        if (!manualClose) scheduleReconnect();
      };
    } catch (e) {
      setStatus('error');
      reject(e);
    }
  });
}

export function reconnectWsNow(): Promise<void> {
  reconnectAttempt = 0;
  stopTimers();
  if (ws) {
    const old = ws;
    ws = null;
    old.onclose = null;
    old.onerror = null;
    old.onmessage = null;
    try { old.close(); } catch { /* */ }
  }
  return connectWs();
}

export function sendWs(msg: WsMessage): boolean {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
    return true;
  }
  return false;
}

export function onWsMessage(handler: (msg: WsResponse) => void): () => void {
  messageHandlers.push(handler);
  return () => {
    messageHandlers = messageHandlers.filter(h => h !== handler);
  };
}

export function onWsStatus(handler: (s: WsStatus) => void): () => void {
  statusHandlers.push(handler);
  handler(status);
  return () => {
    statusHandlers = statusHandlers.filter(h => h !== handler);
  };
}

export function onOnlineCount(handler: (count: number | null) => void): () => void {
  onlineCountHandlers.push(handler);
  handler(latestOnlineCount);
  return () => {
    onlineCountHandlers = onlineCountHandlers.filter(h => h !== handler);
  };
}

export function disconnectWs(): void {
  manualClose = true;
  stopTimers();
  if (ws) {
    try { ws.close(); } catch { /* */ }
  }
  ws = null;
  setStatus('disconnected');
}

export function isWsConnected(): boolean {
  return ws !== null && ws.readyState === WebSocket.OPEN;
}

/** Build a clean invite link with ONLY the room code (never leaks server address!). */
export function buildInviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.delete('ws');
  url.searchParams.set('room', code);
  return url.toString();
}

/** Update the address bar to reflect the active room (without page reload). */
export function setRoomInUrl(code: string | null) {
  const url = new URL(window.location.href);
  url.searchParams.delete('ws');
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState({}, '', url.toString());
}
