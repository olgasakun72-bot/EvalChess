import type { BotDifficulty, GameMode, RoomState, ServerMove, PieceColor, SidePreference } from './types';

const WS_URL_STORAGE_KEY = 'evalchess_ws_url';

export type WsStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type WsMessage =
  | { type: 'update_profile'; name: string }
  | { type: 'create_room'; mode: GameMode; timeControl: string; preferredSide?: SidePreference }
  | { type: 'join_room'; roomId: string; playerId?: string }
  | { type: 'leave_room' }
  | { type: 'enable_bot'; difficulty?: BotDifficulty }
  | { type: 'make_move'; from: string; to: string; promotion?: string; byBot?: boolean }
  | { type: 'assign_players'; assignments: { playerId: string; side: PieceColor; seat: number }[] }
  | { type: 'chat_message'; text: string; teamChat: boolean }
  | { type: 'draw_arrow'; from: string; to: string; color: string }
  | { type: 'clear_arrows' }
  | { type: 'resign' }
  | { type: 'offer_draw' }
  | { type: 'respond_draw'; accept: boolean }
  | { type: 'rematch' };

export type WsResponse =
  | { type: 'profile'; name: string; color: string; elo?: number }
  | ({ type: 'room_created' | 'room_state' | 'player_joined' } & RoomState)
  | { type: 'room_left' }
  | {
      type: 'move_made';
      san: string;
      from: string;
      to: string;
      color: PieceColor;
      playerId: string;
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
  | { type: 'arrow_drawn'; from: string; to: string; color: string; teamId: number }
  | { type: 'arrows_cleared'; teamId: number }
  | { type: 'draw_offered'; fromSide: PieceColor; fromName: string }
  | { type: 'draw_declined'; byName: string }
  | { type: 'game_over'; result: string; reason: string }
  | { type: 'error'; message: string };

let ws: WebSocket | null = null;
let currentUrl: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let status: WsStatus = 'disconnected';
let messageHandlers: ((msg: WsResponse) => void)[] = [];
let statusHandlers: ((s: WsStatus) => void)[] = [];
let manualClose = false;

function setStatus(next: WsStatus) {
  if (status === next) return;
  status = next;
  statusHandlers.forEach(h => h(next));
}

export function getWsStatus(): WsStatus {
  return status;
}

/** Resolve server URL: ?ws=... > saved setting > VITE_WS_URL > local proxy/host.
 *  Returns null on GitHub Pages when no external server is configured. */
export function getWsUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get('ws');
  if (fromQuery) return normalizeWsUrl(fromQuery);

  try {
    const stored = localStorage.getItem(WS_URL_STORAGE_KEY);
    if (stored) return normalizeWsUrl(stored);
  } catch { /* */ }

  const fromEnv = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (fromEnv) return normalizeWsUrl(fromEnv);

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;

  if (host.endsWith('.github.io')) return null;
  // Dev server, live preview, and hosted Node server (e.g. Render) all serve WS at same-origin /ws
  return `${proto}//${window.location.host}/ws`;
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
  // Ensure bare host URLs (e.g. https://evalchess-ws.foo.workers.dev) point to /ws
  try {
    const parsed = new URL(url);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
      return parsed.toString();
    }
  } catch { /* keep as-is */ }
  return url;
}

export function setWsUrl(url: string) {
  try {
    localStorage.setItem(WS_URL_STORAGE_KEY, normalizeWsUrl(url));
  } catch { /* */ }
}

export function clearWsUrl() {
  try {
    localStorage.removeItem(WS_URL_STORAGE_KEY);
  } catch { /* */ }
}

export function connectWs(urlOverride?: string | null): Promise<void> {
  const url = urlOverride === undefined ? getWsUrl() : urlOverride;
  return new Promise((resolve, reject) => {
    if (!url) {
      setStatus('error');
      reject(new Error('Адрес сервера не задан'));
      return;
    }
    const normalized = normalizeWsUrl(url);
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws && currentUrl === normalized && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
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
      old.close();
    }

    manualClose = false;
    currentUrl = normalized;
    setStatus('connecting');
    try {
      const socket = new WebSocket(normalized);
      ws = socket;

      socket.onopen = () => {
        setStatus('connected');
        resolve();
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsResponse;
          messageHandlers.forEach(h => h(msg));
        } catch (e) {
          console.error('[WS] parse error:', e);
        }
      };

      socket.onerror = () => {
        setStatus('error');
      };

      socket.onclose = () => {
        if (ws === socket) {
          ws = null;
          currentUrl = null;
        }
        setStatus('disconnected');
        reject(new Error('Нет соединения с сервером'));
        if (!manualClose) {
          reconnectTimer = setTimeout(() => {
            connectWs(normalized).catch(() => {});
          }, 3000);
        }
      };
    } catch (e) {
      setStatus('error');
      reject(e);
    }
  });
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

export function disconnectWs(): void {
  manualClose = true;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  if (ws) ws.close();
  ws = null;
  currentUrl = null;
  setStatus('disconnected');
}

export function isWsConnected(): boolean {
  return ws !== null && ws.readyState === WebSocket.OPEN;
}

/** Measure HTTP /health round-trip latency (ms) for a given WebSocket server URL. */
export async function measureServerPing(wsUrl: string): Promise<{ ok: boolean; ms: number | null; connections: number | null }> {
  const trimmed = wsUrl.trim();
  if (!trimmed) return { ok: false, ms: null, connections: null };
  try {
    const normalized = normalizeWsUrl(trimmed);
    const base = normalized.replace(/^ws/i, 'http').replace(/\/ws\/?$/, '').replace(/\/+$/, '');
    const httpUrl = base + '/health';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const t0 = performance.now();
    const res = await fetch(httpUrl, { signal: controller.signal, cache: 'no-store' });
    const ms = Math.round(performance.now() - t0);
    clearTimeout(timer);
    if (!res.ok) return { ok: false, ms: null, connections: null };
    const data = await res.json();
    return {
      ok: Boolean(data.ok),
      ms,
      connections: typeof data.connections === 'number' ? data.connections : null,
    };
  } catch {
    return { ok: false, ms: null, connections: null };
  }
}

/** Number of connected clients on our own WS server (real data, not a guess). */
export async function getServerOnline(): Promise<number | null> {
  const url = getWsUrl();
  if (!url) return null;
  try {
    const base = url.replace(/^ws/, 'http').replace(/\/ws\/?$/, '').replace(/\/+$/, '');
    const httpUrl = base + '/health';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(httpUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.connections === 'number' ? data.connections : null;
  } catch { return null; }
}

/** Build an invite link with the room code (and custom WS address if needed). */
export function buildInviteLink(code: string): string {
  const url = new URL(window.location.href);
  url.hash = '';
  url.searchParams.set('room', code);
  const queryWs = new URLSearchParams(window.location.search).get('ws');
  let customWs = queryWs;
  if (!customWs) {
    try { customWs = localStorage.getItem(WS_URL_STORAGE_KEY); } catch { /* */ }
  }
  if (customWs) url.searchParams.set('ws', customWs);
  return url.toString();
}

/** Update the address bar to reflect the active room (without page reload). */
export function setRoomInUrl(code: string | null) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState({}, '', url.toString());
}
