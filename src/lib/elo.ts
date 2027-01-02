import type { BotDifficulty } from './types';

export const DEFAULT_ELO = 1200;
export const MIN_ELO = 100;
const ELO_STORAGE_KEY = 'evalchess_elo_v1';
const ELO_STORE_KEY = 'evalchess_elo_store_v2';
const PLAYER_OVERRIDES_KEY = 'evalchess_player_overrides_v1';
const SELF_TITLE_KEY = 'evalchess_self_title_v1';

export type RatingCategory = 'bullet' | 'blitz' | 'rapid' | 'bot';

export const RATING_CATEGORY_LABELS: Record<RatingCategory, string> = {
  bullet: 'Пуля',
  blitz: 'Блиц',
  rapid: 'Рапид',
  bot: 'Бот',
};

export const PRESET_TITLES = ['GM', 'VIP', 'Чемпион', 'Beta'] as const;

export interface BotPreset {
  id: BotDifficulty;
  label: string;
  elo: number;
  depth: number;
  /** Time budget in ms for iterative deepening search */
  timeBudgetMs: number;
  /** Whether to consult opening book for early moves */
  useBook: boolean;
  /** Probability of making a suboptimal/blundery move */
  blunderRate: number;
  /** Centipawn jitter added to candidate move scores */
  noiseCp: number;
  desc: string;
}

export const BOT_PRESETS: Record<BotDifficulty, BotPreset> = {
  novice: {
    id: 'novice',
    label: 'Новичок',
    elo: 600,
    depth: 2,
    timeBudgetMs: 120,
    useBook: false,
    blunderRate: 0.28,
    noiseCp: 160,
    desc: 'Играет просто, иногда ошибается и зевает',
  },
  amateur: {
    id: 'amateur',
    label: 'Любитель',
    elo: 1100,
    depth: 3,
    timeBudgetMs: 280,
    useBook: true,
    blunderRate: 0.08,
    noiseCp: 55,
    desc: 'Развивает фигуры, видит взятия и базовую тактику',
  },
  club: {
    id: 'club',
    label: 'Клубный',
    elo: 1600,
    depth: 4,
    timeBudgetMs: 620,
    useBook: true,
    blunderRate: 0,
    noiseCp: 14,
    desc: 'Практичные ходы, расчёт разменов и перебой защиты',
  },
  master: {
    id: 'master',
    label: 'Мастер',
    elo: 2100,
    depth: 5,
    timeBudgetMs: 900,
    useBook: true,
    blunderRate: 0,
    noiseCp: 0,
    desc: 'Глубокий просчёт: отвлечение, связки, перегрузка и маты',
  },
};

export const BOT_DIFFICULTY_LIST: BotDifficulty[] = ['novice', 'amateur', 'club', 'master'];

export interface EloRecord {
  elo: number;
  peakElo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export type EloStore = Record<RatingCategory, EloRecord>;

function emptyRecord(seedElo = DEFAULT_ELO): EloRecord {
  const safe = Math.max(MIN_ELO, Math.round(seedElo));
  return { elo: safe, peakElo: safe, games: 0, wins: 0, draws: 0, losses: 0 };
}

function sanitizeRecord(raw: unknown, fallback = DEFAULT_ELO): EloRecord {
  if (!raw || typeof raw !== 'object') return emptyRecord(fallback);
  const p = raw as Record<string, unknown>;
  const elo = typeof p.elo === 'number' && Number.isFinite(p.elo)
    ? Math.max(MIN_ELO, Math.round(p.elo))
    : fallback;
  const peakRaw = typeof p.peakElo === 'number' && Number.isFinite(p.peakElo)
    ? Math.round(p.peakElo)
    : elo;
  return {
    elo,
    peakElo: Math.max(elo, peakRaw),
    games: Math.max(0, Number(p.games) || 0),
    wins: Math.max(0, Number(p.wins) || 0),
    draws: Math.max(0, Number(p.draws) || 0),
    losses: Math.max(0, Number(p.losses) || 0),
  };
}

/** Classify time control string ("1+0", "3+2", "10+5") into bullet / blitz / rapid or separate bot bucket. */
export function getRatingCategory(timeControl?: string | null, isBotMatch = false): RatingCategory {
  if (isBotMatch) return 'bot';
  const m = /^(\d+)\+(\d+)$/.exec(String(timeControl || '10+5').trim());
  if (!m) return 'rapid';
  const baseMin = Number(m[1]);
  const incSec = Number(m[2]);
  // Standard estimated game duration (base + 40 * increment)
  const estSeconds = baseMin * 60 + incSec * 40;
  if (estSeconds < 180) return 'bullet';
  if (estSeconds < 600) return 'blitz';
  return 'rapid';
}

export function loadEloStore(): EloStore {
  try {
    const raw = localStorage.getItem(ELO_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EloStore>;
      return {
        bullet: sanitizeRecord(parsed.bullet),
        blitz: sanitizeRecord(parsed.blitz),
        rapid: sanitizeRecord(parsed.rapid),
        bot: sanitizeRecord(parsed.bot),
      };
    }
    // Smooth migration from legacy single-record v1 key
    const legacy = loadEloRecord();
    return {
      bullet: emptyRecord(DEFAULT_ELO),
      blitz: emptyRecord(DEFAULT_ELO),
      rapid: legacy,
      bot: emptyRecord(DEFAULT_ELO),
    };
  } catch {
    return {
      bullet: emptyRecord(),
      blitz: emptyRecord(),
      rapid: emptyRecord(),
      bot: emptyRecord(),
    };
  }
}

export function saveEloStore(store: EloStore): void {
  try {
    localStorage.setItem(ELO_STORE_KEY, JSON.stringify(store));
    // Mirror rapid PvP record to legacy key for full backward compatibility
    localStorage.setItem(ELO_STORAGE_KEY, JSON.stringify(store.rapid));
  } catch { /* */ }
}

export function loadEloRecord(): EloRecord {
  try {
    const raw = localStorage.getItem(ELO_STORAGE_KEY);
    if (!raw) return emptyRecord();
    return sanitizeRecord(JSON.parse(raw));
  } catch {
    return emptyRecord();
  }
}

export function saveEloRecord(record: EloRecord) {
  try {
    localStorage.setItem(ELO_STORAGE_KEY, JSON.stringify(record));
  } catch { /* */ }
}

/**
 * Classic Elo expected score:
 *   E = 1 / (1 + 10^((R_opponent - R_player) / 400))
 */
export function expectedScore(myElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - myElo) / 400));
}

/**
 * Classic Elo K-factor:
 * - K = 40: calibration for novices (< 20 rated games)
 * - K = 10: masters with rating strictly above 2400
 * - K = 20: all other rated players
 */
export function kFactor(myElo: number, gamesPlayed: number, _peakElo?: number): number {
  if (myElo > 2400) return 10;
  if (gamesPlayed < 20) return 40;
  return 20;
}

/**
 * Pure classic Elo calculation:
 *   ΔR = Math.round(K * (S - E)), where S ∈ {1, 0.5, 0}
 *   R' = Math.max(100, R + ΔR)
 */
export function calculateEloChange(
  myElo: number,
  opponentElo: number,
  actualScore: 1 | 0.5 | 0,
  gamesPlayed: number,
  peakElo: number = myElo,
): { newElo: number; peakElo: number; delta: number; expected: number; k: number } {
  const expected = expectedScore(myElo, opponentElo);
  const k = kFactor(myElo, gamesPlayed, peakElo);
  const deltaRaw = Math.round(k * (actualScore - expected));
  const newElo = Math.max(MIN_ELO, myElo + deltaRaw);
  const nextPeak = Math.max(peakElo, myElo, newElo);
  return { newElo, peakElo: nextPeak, delta: newElo - myElo, expected, k };
}

/** Format Elo change cleanly as "1218 (+18)" or "1186 (-14)" */
export function formatEloWithDelta(newElo: number, delta: number): string {
  const sign = delta > 0 ? `+${delta}` : String(delta);
  return `${Math.round(newElo)} (${sign})`;
}

// ---------------------------------------------------------------------------
// Saved profile overrides & decorative titles (admin player management)
// ---------------------------------------------------------------------------
export interface PlayerOverride {
  name: string;
  elo: number;
  title: string | null;
  updatedAt: number;
}

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

export function loadPlayerOverrides(): PlayerOverride[] {
  try {
    const raw = localStorage.getItem(PLAYER_OVERRIDES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x): x is PlayerOverride => Boolean(x && typeof x.name === 'string'))
      .map(x => ({
        name: x.name.trim(),
        elo: Math.max(MIN_ELO, Math.min(4000, Math.round(Number(x.elo) || DEFAULT_ELO))),
        title: typeof x.title === 'string' && x.title.trim() ? x.title.trim().slice(0, 16) : null,
        updatedAt: Number(x.updatedAt) || Date.now(),
      }));
  } catch {
    return [];
  }
}

export function savePlayerOverride(name: string, patch: { elo?: number; title?: string | null }): PlayerOverride[] {
  const cleanName = name.trim();
  if (!cleanName) return loadPlayerOverrides();
  const key = normalizeKey(cleanName);
  const list = loadPlayerOverrides();
  const idx = list.findIndex(item => normalizeKey(item.name) === key);
  const existing = idx >= 0 ? list[idx] : { name: cleanName, elo: DEFAULT_ELO, title: null, updatedAt: Date.now() };
  const next: PlayerOverride = {
    name: cleanName,
    elo: typeof patch.elo === 'number' && Number.isFinite(patch.elo)
      ? Math.max(MIN_ELO, Math.min(4000, Math.round(patch.elo)))
      : existing.elo,
    title: patch.title !== undefined
      ? (patch.title && patch.title.trim() ? patch.title.trim().slice(0, 16) : null)
      : existing.title,
    updatedAt: Date.now(),
  };
  if (idx >= 0) list[idx] = next;
  else list.unshift(next);
  try {
    localStorage.setItem(PLAYER_OVERRIDES_KEY, JSON.stringify(list.slice(0, 60)));
  } catch { /* */ }
  return list;
}

export function findPlayerOverride(name: string): PlayerOverride | null {
  const key = normalizeKey(name);
  return loadPlayerOverrides().find(item => normalizeKey(item.name) === key) || null;
}

export function loadSelfTitle(): string | null {
  try {
    const val = localStorage.getItem(SELF_TITLE_KEY);
    return val && val.trim() ? val.trim().slice(0, 16) : null;
  } catch {
    return null;
  }
}

export function saveSelfTitle(title: string | null): void {
  try {
    if (title && title.trim()) localStorage.setItem(SELF_TITLE_KEY, title.trim().slice(0, 16));
    else localStorage.removeItem(SELF_TITLE_KEY);
  } catch { /* */ }
}
