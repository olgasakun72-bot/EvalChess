/**
 * Chess puzzles — all positions are verified legal and solvable with chess.js.
 */
import { Chess } from 'chess.js';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  /** UCI moves of the solution (side to move in FEN plays first) */
  solution: string[];
  rating: number;
  theme: string;
  hint: string;
}

export const PUZZLES: Puzzle[] = [
  // ===== EASY (< 900) =====
  {
    id: 'e1', title: 'Мат по 8-й горизонтали', rating: 600, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья идёт на последнюю горизонталь (a8)',
  },
  {
    id: 'e2', title: 'Мат ферзём', rating: 650, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1',
    solution: ['d1d8'], hint: 'Ферзь спускается на d8',
  },
  {
    id: 'e3', title: 'Детский мат', rating: 700, theme: 'Мат в 1',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'], hint: 'Ферзь берёт пешку f7 под защитой слона c4',
  },
  {
    id: 'e4', title: 'Мат на g7 с поддержкой слона', rating: 750, theme: 'Мат в 1',
    fen: '5rk1/5p1p/6pQ/8/8/2B5/5PPP/6K1 w - - 0 1',
    solution: ['h6g7'], hint: 'Ферзь бьёт на g7 под защитой слона c3',
  },
  {
    id: 'e5', title: 'Мат по 1-й горизонтали (чёрные)', rating: 750, theme: 'Мат в 1',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    solution: ['a8a1'], hint: 'Чёрная ладья забирает белую ладью на a1 с матом',
  },
  {
    id: 'e6', title: 'Мат ферзём (чёрные)', rating: 800, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/5q2/5PPP/6K1 b - - 0 1',
    solution: ['f3d1'], hint: 'Чёрный ферзь спускается на d1',
  },

  // ===== MEDIUM (900 - 1299) =====
  {
    id: 'm1', title: 'Спёртый мат конём', rating: 950, theme: 'Спёртый мат',
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'], hint: 'Конь прыгает на f7 — королю мешают собственные фигуры',
  },
  {
    id: 'm2', title: 'Арабский мат', rating: 1000, theme: 'Мат в 1',
    fen: '7k/5R2/5N2/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['f7h7'], hint: 'Ладья идёт на h7 под защитой коня f6',
  },
  {
    id: 'm3', title: 'Мат на h7 с конём', rating: 1050, theme: 'Мат в 1',
    fen: 'r4rk1/ppp2ppp/8/6N1/8/3Q4/PPP2PPP/R5K1 w - - 0 1',
    solution: ['d3h7'], hint: 'Ферзь берёт пешку h7 под защитой коня g5',
  },
  {
    id: 'm4', title: 'Вилка конём на короля и ладью', rating: 1100, theme: 'Вилка',
    fen: 'r3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5c7'], hint: 'Конь прыгает на c7 — шах королю и нападение на ладью a8',
  },
  {
    id: 'm5', title: 'Вилка конём на короля и ферзя', rating: 1150, theme: 'Вилка',
    fen: 'q3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5c7'], hint: 'Конь на c7 атакует одновременно короля и ферзя',
  },
  {
    id: 'm6', title: 'Линейный удар (сквозной шах)', rating: 1200, theme: 'Линейный удар',
    fen: '4k2r/8/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Шах ладьёй на a8 заставит короля отойти и оставит ладью h8 под боем',
  },

  // ===== HARD (>= 1300) =====
  {
    id: 'h1', title: 'Мат Бодена', rating: 1350, theme: 'Мат двумя слонами',
    fen: '2kr4/p2p4/8/8/5B2/8/PPP2PPP/5BK1 w - - 0 1',
    solution: ['f1a6'], hint: 'Слон идёт на a6, перерезая последнюю диагональ короля',
  },
  {
    id: 'h2', title: 'Мат превращением в ферзя', rating: 1350, theme: 'Превращение',
    fen: '6k1/3P1ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d7d8q'], hint: 'Превратите пешку d7 в ферзя на d8',
  },
  {
    id: 'h3', title: 'Мат Анастасии', rating: 1400, theme: 'Мат в 1',
    fen: '8/4N1pk/8/3R4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5h5'], hint: 'Ладья переходит на линию h (h5), а конь e7 отнимает поля g8 и g6',
  },
  {
    id: 'h4', title: 'Мат на g2 (чёрные)', rating: 1450, theme: 'Мат в 1',
    fen: '6k1/1b3ppp/8/8/8/5q2/5PPP/5R1K b - - 0 1',
    solution: ['f3g2'], hint: 'Ферзь берёт на g2 под защитой слона b7',
  },
  {
    id: 'h5', title: 'Эполетный мат', rating: 1500, theme: 'Эполетный мат',
    fen: '3rkr2/8/8/8/8/4Q3/5PPP/6K1 w - - 0 1',
    solution: ['e3e6'], hint: 'Ферзь ставит мат с e6 — чёрные ладьи запирают собственного короля',
  },
  {
    id: 'h6', title: 'Спёртый мат (чёрные)', rating: 1550, theme: 'Спёртый мат',
    fen: '6k1/5ppp/8/8/8/7n/6PP/6RK b - - 0 1',
    solution: ['h3f2'], hint: 'Чёрный конь прыгает на f2 с матом',
  },
];

export function getPuzzlesByDifficulty(level: 'easy' | 'medium' | 'hard'): Puzzle[] {
  switch (level) {
    case 'easy': return PUZZLES.filter(p => p.rating < 900);
    case 'medium': return PUZZLES.filter(p => p.rating >= 900 && p.rating < 1300);
    case 'hard': return PUZZLES.filter(p => p.rating >= 1300);
    default: return PUZZLES;
  }
}

export function getRandomPuzzle(level: 'easy' | 'medium' | 'hard', excludeId?: string): Puzzle {
  const pool = getPuzzlesByDifficulty(level);
  const filtered = excludeId && pool.length > 1 ? pool.filter(p => p.id !== excludeId) : pool;
  return filtered[Math.floor(Math.random() * filtered.length)];
}

/** Verify a puzzle: load FEN, play solution, ensure all moves are legal */
export function verifyPuzzle(puzzle: Puzzle): boolean {
  try {
    const game = new Chess(puzzle.fen);
    for (const move of puzzle.solution) {
      const from = move.slice(0, 2);
      const to = move.slice(2, 4);
      const promotion = move[4] || undefined;
      const result = game.move({ from, to, promotion });
      if (!result) return false;
    }
    return true;
  } catch {
    return false;
  }
}
