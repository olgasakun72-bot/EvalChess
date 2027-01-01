import type { BotDifficulty } from './types';

export const DEFAULT_ELO = 1200;
const MIN_ELO = 100;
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
    timeBudgetMs: 140,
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
    timeBudgetMs: 380,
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
    timeBudgetMs: 950,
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
    timeBudgetMs: 2200,
    useBook: true,
    blunderRate: 0,
    noiseCp: 0,
    desc: 'Глубокий просчёт: отвлечение, связки, перегрузка и маты',
  },
};

export const BOT_DIFFICULTY_LIST: BotDifficulty[] = ['novice', 'amateur', 'club', 'master'];

export interface EloRecord {
  elo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export function loadEloRecord(): EloRecord {
  try {
    const raw = localStorage.getItem(ELO_STORAGE_KEY);
    if (!raw) return { elo: DEFAULT_ELO, games: 0, wins: 0, draws: 0, losses: 0 };
    const p = JSON.parse(raw);
    return {
      elo: typeof p.elo === 'number' && Number.isFinite(p.elo) ? Math.max(MIN_ELO, Math.round(p.elo)) : DEFAULT_ELO,
      games: Math.max(0, Number(p.games) || 0),
      wins: Math.max(0, Number(p.wins) || 0),
      draws: Math.max(0, Number(p.draws) || 0),
      losses: Math.max(0, Number(p.losses) || 0),
    };
  } catch {
    return { elo: DEFAULT_ELO, games: 0, wins: 0, draws: 0, losses: 0 };
  }
}

export function saveEloRecord(record: EloRecord) {
  try {
    localStorage.setItem(ELO_STORAGE_KEY, JSON.stringify(record));
  } catch { /* */ }
}

/** Standard FIDE expected score E = 1 / (1 + 10^((R_opp - R_me)/400)) */
export function expectedScore(myElo: number, opponentElo: number): number {
  return 1 / (1 + Math.pow(10, (opponentElo - myElo) / 400));
}

/** Standard FIDE K-factor: 40 provisional (<30 games), 20 regular (<2400), 10 master */
export function kFactor(myElo: number, gamesPlayed: number): number {
  if (gamesPlayed < 30) return 40;
  if (myElo < 2400) return 20;
  return 10;
}

/** Compute exact FIDE Elo rating update */
export function calculateEloChange(
  myElo: number,
  opponentElo: number,
  actualScore: 1 | 0.5 | 0,
  gamesPlayed: number,
): { newElo: number; delta: number; expected: number } {
  const expected = expectedScore(myElo, opponentElo);
  const k = kFactor(myElo, gamesPlayed);
  const rawDelta = Math.round(k * (actualScore - expected));
  const newElo = Math.max(MIN_ELO, myElo + rawDelta);
  return { newElo, delta: newElo - myElo, expected };
}

export function formatEloDelta(delta: number): string {
  if (delta > 0) return `+${delta} ELO`;
  if (delta < 0) return `${delta} ELO`;
  return `±0 ELO`;
}
