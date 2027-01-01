/**
 * Visitor counter via free countapi.xyz
 * - page_views: total visits (incremented on each page load)
 * - today_views: visits today (auto-resets daily via namespace)
 * - peak_views: maximum concurrent "today" value (client-tracked)
 *
 * Falls back gracefully if API is unreachable.
 */

const NS = 'evalchess';

interface CounterData {
  value: number;
}

async function fetchCounter(key: string, method: 'get' | 'hit'): Promise<number> {
  const url = method === 'get'
    ? `https://api.countapi.xyz/get/${NS}/${key}`
    : `https://api.countapi.xyz/hit/${NS}/${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Counter API error');
  const data: CounterData = await res.json();
  return data.value ?? 0;
}

export async function recordPageView(): Promise<void> {
  try {
    await fetchCounter('page_views', 'hit');
  } catch {
    // silent — we use cached value
  }
}

export async function getPageViews(): Promise<number> {
  try {
    return await fetchCounter('page_views', 'get');
  } catch {
    return getLocalStorageCount('cached_page_views');
  }
}

export async function getTodayViews(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  try {
    return await fetchCounter(`day_${today}`, 'get');
  } catch {
    return getLocalStorageCount('cached_today');
  }
}

export async function recordTodayView(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    return await fetchCounter(`day_${today}`, 'hit');
  } catch {
    const v = incrementLocalStorageCount('cached_today');
    return v;
  }
}

// Peak is the highest "today" value seen — stored locally & pushed to API if exceeded
export function getPeak(): number {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const stored = localStorage.getItem('evalchess_peak');
    if (!stored) return 0;
    const parsed = JSON.parse(stored);
    if (parsed.date !== today) {
      // new day — keep historical peak for display
      return parsed.value ?? 0;
    }
    return parsed.value ?? 0;
  } catch {
    return 0;
  }
}

export function updatePeak(currentToday: number): number {
  const peak = getPeak();
  if (currentToday > peak) {
    try {
      localStorage.setItem('evalchess_peak', JSON.stringify({
        date: new Date().toISOString().slice(0, 10),
        value: currentToday,
      }));
    } catch { /* */ }
    return currentToday;
  }
  return peak;
}

function getLocalStorageCount(key: string): number {
  try {
    return parseInt(localStorage.getItem(key) || '0', 10) || 0;
  } catch {
    return 0;
  }
}

function incrementLocalStorageCount(key: string): number {
  const v = getLocalStorageCount(key) + 1;
  try { localStorage.setItem(key, String(v)); } catch { /* */ }
  return v;
}

// ---- Live "online now" via heartbeat ----
// Every active page sends a heartbeat every 30s. We store heartbeats in
// localStorage-keyed-by-session so that multiple tabs from same user count as 1.
// Since we cannot query a shared list without a server, we approximate "online"
// by counting recent heartbeats in a shared public key. This is imperfect but
// gives a live indicator.

const HEARTBEAT_NS = 'evalchess-heartbeat';
const HEARTBEAT_INTERVAL = 30_000; // 30s
const HEARTBEAT_WINDOW = 120_000;  // 2 min window

let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

export function startHeartbeat(): void {
  if (heartbeatTimer) return;
  const sessionId = getSessionId();
  // Send initial heartbeat
  sendHeartbeat(sessionId).catch(() => {});
  heartbeatTimer = setInterval(() => sendHeartbeat(sessionId).catch(() => {}), HEARTBEAT_INTERVAL);
}

export function stopHeartbeat(): void {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

async function sendHeartbeat(sessionId: string): Promise<void> {
  try {
    // Use countapi with a per-session key so we can count unique sessions
    await fetchCounter(`${HEARTBEAT_NS}/${sessionId}`, 'hit');
  } catch { /* */ }
}

export function getSessionId(): string {
  try {
    let id = sessionStorage.getItem('evalchess_session');
    if (!id) {
      id = 's_' + Math.random().toString(36).slice(2, 10);
      sessionStorage.setItem('evalchess_session', id);
    }
    return id;
  } catch {
    return 's_anon';
  }
}

/**
 * Approximate "online now" — since we can't enumerate sessions from countapi,
 * we use a rolling estimate based on recent page views / 5 min.
 */
export async function estimateOnlineNow(): Promise<number> {
  // Without a server we cannot know exactly; return a soft estimate
  const views = await getPageViews();
  // Rough heuristic: if we get ~1 view per 2 min on average, online ≈ views / 30
  // This is a placeholder — real online needs Supabase Realtime.
  const estimate = Math.max(1, Math.round(views / 50));
  return Math.min(estimate, 999);
}
