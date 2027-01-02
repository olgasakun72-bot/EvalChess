import type { BotDifficulty } from './types';

export const DEFAULT_ELO = 1200;
const MIN_ELO = 100;
const FIDE_MAX_RATING_DIFF = 400;
const ELO_STORAGE_KEY = 'evalchess_elo_v1';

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
  /** Highest rating ever achieved (FIDE rule: reaching >= 2400 locks K = 10 permanently) */
  peakElo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export function loadEloRecord(): EloRecord {
  try {
    const raw = localStorage.getItem(ELO_STORAGE_KEY);
    if (!raw) {
      return { elo: DEFAULT_ELO, peakElo: DEFAULT_ELO, games: 0, wins: 0, draws: 0, losses: 0 };
    }
    const p = JSON.parse(raw);
    const elo = typeof p.elo === 'number' && Number.isFinite(p.elo)
      ? Math.max(MIN_ELO, Math.round(p.elo))
      : DEFAULT_ELO;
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
  } catch {
    return { elo: DEFAULT_ELO, peakElo: DEFAULT_ELO, games: 0, wins: 0, draws: 0, losses: 0 };
  }
}

export function saveEloRecord(record: EloRecord) {
  try {
    localStorage.setItem(ELO_STORAGE_KEY, JSON.stringify(record));
  } catch { /* */ }
}

/**
 * Exact FIDE expected score:
 *   E = 1 / (1 + 10^(clamp(R_opp - R_me, -400, 400) / 400))
 * Any rating difference greater than 400 points is capped at exactly 400 per FIDE rules.
 * (+200 => ~76%, +400 => ~91%)
 */
export function expectedScore(myElo: number, opponentElo: number): number {
  const diff = Math.max(-FIDE_MAX_RATING_DIFF, Math.min(FIDE_MAX_RATING_DIFF, opponentElo - myElo));
  return 1 / (1 + Math.pow(10, diff / 400));
}

/**
 * Exact FIDE K-factor:
 * - K = 10: masters whose rating has EVER reached 2400 (remains 10 permanently)
 * - K = 40: novices (first 30 games)
 * - K = 20: regular players below 2400
 */
export function kFactor(myElo: number, gamesPlayed: number, peakElo: number = myElo): number {
  if (Math.max(myElo, peakElo) >= 2400) return 10;
  if (gamesPlayed < 30) return 40;
  return 20;
}

/**
 * Compute exact FIDE Elo update:
 *   ΔR = K × (S - E), where S ∈ {1, 0.5, 0}
 *   R' = R + ΔR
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
  const rawDelta = Math.round(k * (actualScore - expected));
  const newElo = Math.max(MIN_ELO, myElo + rawDelta);
  const nextPeak = Math.max(peakElo, myElo, newElo);
  return { newElo, peakElo: nextPeak, delta: newElo - myElo, expected, k };
}
