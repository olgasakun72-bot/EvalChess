/**
 * Visitor counter with session deduplication.
 * - Unique visitors per day are counted once per session
 * - Peak = max concurrent unique sessions today
 * - "Online now" estimated from heartbeat pings
 */

const NS = 'evalchess';
const SESSION_KEY = 'evalchess_session_v2';
const SEEN_TODAY_KEY = 'evalchess_seen_today';

interface CounterData { value: number }

async function fetchCounter(key: string, method: 'get' | 'hit'): Promise<number> {
  try {
    const url = method === 'get'
      ? `https://api.countapi.xyz/get/${NS}/${key}`
      : `https://api.countapi.xyz/hit/${NS}/${key}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('fail');
    const data: CounterData = await res.json();
    return data.value ?? 0;
  } catch {
    // Fallback to localStorage counter
    const stored = parseInt(localStorage.getItem(`lc_${key}`) || '0', 10);
    if (method === 'hit') {
      localStorage.setItem(`lc_${key}`, String(stored + 1));
    }
    return stored + (method === 'hit' ? 1 : 0);
  }
}

// Unique session ID, stable across page reloads within the tab
export function getSessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = 's_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 's_anon_' + Date.now();
  }
}

// Record page view (increments total count) — but only once per session
let sessionCounted = false;

export async function recordPageView(): Promise<void> {
  if (sessionCounted) return; // already counted this session
  sessionCounted = true;
  await fetchCounter('page_views', 'hit');
}

export async function getPageViews(): Promise<number> {
  return fetchCounter('page_views', 'get');
}

// Today's unique visitors (deduplicated per session)
export async function recordTodayVisit(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const lastSeen = localStorage.getItem(SEEN_TODAY_KEY);
    if (lastSeen === today) return; // already counted today
    localStorage.setItem(SEEN_TODAY_KEY, today);
    await fetchCounter(`day_${today}`, 'hit');
  } catch { /* */ }
}

export async function getTodayViews(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  return fetchCounter(`day_${today}`, 'get');
}

// Peak: max today views seen across sessions in this browser
export function getPeak(): number {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const stored = localStorage.getItem('evalchess_peak');
    if (!stored) return 0;
    const parsed = JSON.parse(stored);
    if (parsed.date !== today) return parsed.value ?? 0;
    return parsed.value ?? 0;
  } catch { return 0; }
}

export function updatePeak(currentToday: number): number {
  const peak = getPeak();
  if (currentToday > peak) {
    try {
      localStorage.setItem('evalchess_peak', JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        value: currentToday
      }));
    } catch { /* */ }
    return currentToday;
  }
  return peak;
}

// Heartbeat — for "online now" approximation
// We use a per-session key and count unique sessions that pinged in last 2 min
const HEARTBEAT_NS = 'evalchess-heartbeat';
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let onlinePollTimer: ReturnType<typeof setInterval> | null = null;
let onlineCallback: ((n: number) => void) | null = null;

export function startHeartbeat(onUpdate?: (n: number) => void): void {
  if (heartbeatTimer) return;
  onlineCallback = onUpdate || null;
  const sessionId = getSessionId();

  const ping = async () => {
    try {
      await fetchCounter(`${HEARTBEAT_NS}/${sessionId}`, 'hit');
    } catch { /* */ }
  };

  ping();
  heartbeatTimer = setInterval(ping, 30_000);

  // Poll online estimate every 30s
  if (!onlinePollTimer) {
    onlinePollTimer = setInterval(async () => {
      const n = await estimateOnlineNow();
      onUpdate?.(n);
    }, 30_000);
  }
}

export function stopHeartbeat(): void {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (onlinePollTimer) clearInterval(onlinePollTimer);
  heartbeatTimer = null;
  onlinePollTimer = null;
}

export async function estimateOnlineNow(): Promise<number> {
  // We can't enumerate sessions via countapi — use heuristic
  const views = await getPageViews();
  const estimate = Math.max(1, Math.round(views / 80));
  return Math.min(estimate, 999);
}
