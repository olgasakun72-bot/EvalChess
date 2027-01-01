/**
 * Lightweight visitor counters via countapi.xyz with a localStorage fallback.
 * No fake "online" heuristics — live connections come from our WS /health.
 */

const NS = 'evalchess';
const SEEN_TODAY_KEY = 'evalchess_seen_today';

interface CounterData { value: number }

async function fetchCounter(key: string, method: 'get' | 'hit'): Promise<number> {
  try {
    const url = `https://api.countapi.xyz/${method}/${NS}/${key}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('fail');
    const data: CounterData = await res.json();
    return data.value ?? 0;
  } catch {
    const stored = parseInt(localStorage.getItem(`lc_${key}`) || '0', 10);
    if (method === 'hit') localStorage.setItem(`lc_${key}`, String(stored + 1));
    return stored + (method === 'hit' ? 1 : 0);
  }
}

let sessionCounted = false;

export function getSessionId(): string {
  try {
    let id = sessionStorage.getItem('evalchess_session_v2');
    if (!id) {
      id = 's_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      sessionStorage.setItem('evalchess_session_v2', id);
    }
    return id;
  } catch {
    return 's_anon_' + Date.now();
  }
}

export async function recordPageView(): Promise<void> {
  if (sessionCounted) return;
  sessionCounted = true;
  await fetchCounter('page_views', 'hit');
}

export async function getPageViews(): Promise<number> {
  return fetchCounter('page_views', 'get');
}

export async function recordTodayVisit(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(SEEN_TODAY_KEY) === today) return;
    localStorage.setItem(SEEN_TODAY_KEY, today);
    await fetchCounter(`day_${today}`, 'hit');
  } catch { /* */ }
}

export async function getTodayViews(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  return fetchCounter(`day_${today}`, 'get');
}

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
        value: currentToday,
      }));
    } catch { /* */ }
    return currentToday;
  }
  return peak;
}
