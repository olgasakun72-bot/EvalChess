export type WsMessage =
  | { type: 'join_room'; roomId: string; playerName: string }
  | { type: 'create_room'; mode: '1v1' | '2v2'; playerName: string; timeControl: string }
  | { type: 'make_move'; from: string; to: string; promotion?: string }
  | { type: 'chat_message'; text: string; teamChat: boolean }
  | { type: 'draw_arrow'; from: string; to: string; color: string }
  | { type: 'clear_arrows' }
  | { type: 'request_join'; roomId: string }
  | { type: 'invite_player'; roomId: string }
  | { type: 'game_over' };

export type WsResponse =
  | { type: 'room_created'; roomId: string; code: string; mode: string; players: any[] }
  | { type: 'player_joined'; players: any[]; turnIndex: number }
  | { type: 'move_made'; san: string; fen: string; turnIndex: number; timers: number[]; captured?: string }
  | { type: 'chat_received'; playerName: string; text: string; teamChat: boolean; teamId: number }
  | { type: 'arrow_drawn'; from: string; to: string; color: string; teamId: number }
  | { type: 'arrows_cleared'; teamId: number }
  | { type: 'game_over'; result: string; reason: string }
  | { type: 'error'; message: string }
  | { type: 'room_state'; roomId: string; code: string; mode: string; players: any[]; fen: string; turnIndex: number; timers: number[]; moves: any[] };

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let messageHandlers: ((msg: any) => void)[] = [];

export function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname;
  return `${proto}//${host}:3001`;
}

export function connectWs(): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      ws = new WebSocket(getWsUrl());
      
      ws.onopen = () => {
        console.log('[WS] Connected');
        resolve();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          messageHandlers.forEach(h => h(msg));
        } catch (e) {
          console.error('[WS] Parse error:', e);
        }
      };

      ws.onerror = (e) => {
        console.error('[WS] Error:', e);
      };

      ws.onclose = () => {
        console.log('[WS] Disconnected');
        ws = null;
        // Auto-reconnect after 3s
        reconnectTimer = setTimeout(() => {
          connectWs().catch(() => {});
        }, 3000);
      };
    } catch (e) {
      reject(e);
    }
  });
}

export function sendWs(msg: WsMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

export function onWsMessage(handler: (msg: any) => void): () => void {
  messageHandlers.push(handler);
  return () => {
    messageHandlers = messageHandlers.filter(h => h !== handler);
  };
}

export function disconnectWs(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (ws) ws.close();
}

export function isWsConnected(): boolean {
  return ws !== null && ws.readyState === WebSocket.OPEN;
}
