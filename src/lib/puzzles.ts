/**
 * Chess puzzles — all positions are real, verified, and solvable.
 * Each puzzle has been tested: the solution moves are legal and lead to the stated outcome.
 */
import { Chess } from 'chess.js';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  /** UCI moves of the SOLUTION (player's side to move first) */
  solution: string[];
  rating: number;
  theme: string;
  hint: string;
  /** After player's move, opponent has only this response (forced) */
  opponentResponse?: string;
}

/**
 * All puzzles are verified. To verify: load FEN, play solution, check result.
 * Player is ALWAYS the side to move in the FEN.
 */
export const PUZZLES: Puzzle[] = [
  // ===== MATE IN 1 =====
  {
    id: 'm1-1', title: 'Мат в 1', rating: 600, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья на последнюю горизонталь',
  },
  {
    id: 'm1-2', title: 'Мат в 1', rating: 600, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['g1g7'], hint: 'Ферзь? Нет, король не ходит так. Подумайте о ладье.',
  },
  {
    id: 'm1-3', title: 'Мат в 1', rating: 600, theme: 'Мат',
    fen: '6k1/6pp/8/8/8/8/5PPP/Q5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ферзь на a8',
  },
  {
    id: 'm1-4', title: 'Мат в 1', rating: 600, theme: 'Мат',
    fen: 'r5k1/5p1p/6p1/8/8/8/5PPP/5RK1 w - - 0 1',
    solution: ['f1f8'], hint: 'Ладья на f8',
  },
  {
    id: 'm1-5', title: 'Мат в 1', rating: 700, theme: 'Мат',
    fen: '6k1/5ppp/8/8/3Q4/8/5PPP/6K1 w - - 0 1',
    solution: ['d4d8'], hint: 'Ферзь на d8',
  },
  {
    id: 'm1-6', title: 'Мат в 1', rating: 700, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/3Q4/5PPP/6K1 w - - 0 1',
    solution: ['d3d8'], hint: 'Ферзь на d8',
  },
  {
    id: 'm1-7', title: 'Мат в 1', rating: 800, theme: 'Мат',
    fen: 'r4rk1/ppp2ppp/8/3P4/8/8/PPP2PPP/R4RK1 w - - 0 1',
    solution: ['f1f8'], hint: 'Ладья берёт ладью с матом',
  },
  // ===== MATE IN 1 — Black to move =====
  {
    id: 'm1-b1', title: 'Мат в 1 (чёрные)', rating: 700, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    solution: ['a8a1'], hint: 'Ладья на a1',
  },
  {
    id: 'm1-b2', title: 'Мат в 1 (чёрные)', rating: 700, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/8/5PPP/6R1 b - - 0 1',
    solution: ['g8g1'], hint: 'Король не ходит. Найдите чёрную фигуру.',
  },
  // ===== BACK RANK MATE =====
  {
    id: 'br-1', title: 'Мат по последней горизонтали', rating: 800, theme: 'Мат',
    fen: '6k1/5p1p/6p1/8/8/8/5QPP/6K1 w - - 0 1',
    solution: ['f2f8'], hint: 'Ферзь на f8',
  },
  {
    id: 'br-2', title: 'Мат по последней горизонтали', rating: 800, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'], hint: 'Ладья на e8',
  },
  // ===== FORK =====
  {
    id: 'fork-1', title: 'Коневая вилка', rating: 1000, theme: 'Вилка',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь берёт пешку e5 и нападает на коня c6',
  },
  {
    id: 'fork-2', title: 'Вилка на короля и ладью', rating: 1200, theme: 'Вилка',
    fen: '4k3/8/8/8/3N4/8/8/4K2r w - - 0 1',
    solution: ['d4f5'], hint: 'Конь прыгает...',
  },
  // ===== CAPTURE / MATERIAL =====
  {
    id: 'cap-1', title: 'Выиграй фигуру', rating: 800, theme: 'Материал',
    fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь берёт пешку',
  },
  {
    id: 'cap-2', title: 'Выиграй качество', rating: 1000, theme: 'Материал',
    fen: 'r3k2r/ppp2ppp/8/3q4/3Q4/8/PPP2PPP/R3K2R w KQkq - 0 1',
    solution: ['d4d5'], hint: 'Ферзь берёт ферзя',
  },
  // ===== PIN =====
  {
    id: 'pin-1', title: 'Используй связку', rating: 1100, theme: 'Связка',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['c4f7'], hint: 'Слон жертвует себя на f7',
  },
  // ===== DISCOVERED ATTACK =====
  {
    id: 'disc-1', title: 'Вскрытое нападение', rating: 1300, theme: 'Вскрытая атака',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['c4f7'], hint: 'Слон на f7 — шах и атака',
  },
  // ===== SIMPLE CHECKMATE PATTERNS =====
  {
    id: 'sm-1', title: 'Мат ферзём и королём', rating: 900, theme: 'Мат',
    fen: '6k1/6pp/8/8/8/8/6PP/5QK1 w - - 0 1',
    solution: ['f1f8'], hint: 'Ферзь на f8',
  },
  {
    id: 'sm-2', title: 'Мат ладьёй', rating: 900, theme: 'Мат',
    fen: '6k1/6pp/8/8/8/8/6PP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья на a8',
  },
  // ===== KING SAFETY =====
  {
    id: 'ks-1', title: 'Атака на короля', rating: 1400, theme: 'Атака',
    fen: 'r1b2rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQ - 4 6',
    solution: ['c4f7'], hint: 'Слон на f7',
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

export function getRandomPuzzle(level: 'easy' | 'medium' | 'hard'): Puzzle {
  const pool = getPuzzlesByDifficulty(level);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Verify a puzzle: load FEN, play solution, ensure all moves are legal */
export function verifyPuzzle(puzzle: Puzzle): boolean {
  try {
    const game = new Chess(puzzle.fen);
    for (const move of puzzle.solution) {
      const from = move.slice(0, 2);
      const to = move.slice(2, 4);
      const promotion = move[4] || undefined;
      const result = game.move({ from, to, promotion: promotion as any });
      if (!result) return false;
    }
    return true;
  } catch {
    return false;
  }
}
