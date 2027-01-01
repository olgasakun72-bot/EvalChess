import { Chess } from 'chess.js';
import { makeMove } from './game';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  /** Complete legal line in UCI notation. Even plies are the solver's moves. */
  solution: string[];
  rating: number;
  theme: string;
  hint: string;
}

/**
 * Eighteen compact, chess.js-verified positions.  Mate-in-two lines include the
 * forced reply; the solver component plays that reply automatically.
 */
export const PUZZLES: Puzzle[] = [
  {
    id: 'p01', title: 'Мат ладьёй по последней горизонтали', rating: 600, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', solution: ['a1a8'],
    hint: 'Ладья должна попасть на последнюю горизонталь.',
  },
  {
    id: 'p02', title: 'Мат в углу', rating: 650, theme: 'Мат в 1',
    fen: '7k/6pp/8/8/8/8/6PP/5R1K w - - 0 1', solution: ['f1f8'],
    hint: 'Поставьте ладью на f8.',
  },
  {
    id: 'p03', title: 'Back-rank мат', rating: 700, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', solution: ['e1e8'],
    hint: 'Используйте линию e-файла.',
  },
  {
    id: 'p04', title: 'Мат ладьёй из угла доски', rating: 750, theme: 'Мат в 1',
    fen: '7k/6pp/8/8/8/8/8/R6K w - - 0 1', solution: ['a1a8'],
    hint: 'Ладья на a8 управляет всей восьмой горизонталью.',
  },
  {
    id: 'p05', title: 'Мат с краю', rating: 800, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/2R4K w - - 0 1', solution: ['c1c8'],
    hint: 'Ладья на c8 закрывает все поля короля.',
  },
  {
    id: 'p06', title: 'Мат ферзём', rating: 850, theme: 'Мат в 1',
    fen: '6k1/5ppp/8/8/8/1Q6/5PPP/6K1 w - - 0 1', solution: ['b3b8'],
    hint: 'Ферзь может сразу встать на b8.',
  },
  {
    id: 'p07', title: 'Принудительный мат в 2 хода', rating: 1100, theme: 'Мат в 2',
    fen: '6k1/5Rpp/8/8/2Q5/8/8/6K1 w - - 0 1', solution: ['f7f6', 'g8h8', 'f6f8'],
    hint: 'Сначала дайте шах ладьёй, затем вернитесь на f8.',
  },
  {
    id: 'p08', title: 'Мат в 2 хода: король уходит', rating: 1200, theme: 'Мат в 2',
    fen: '6k1/6pp/8/8/8/8/4R3/4Q1K1 w - - 0 1', solution: ['e2e8', 'g8f7', 'e1e6'],
    hint: 'После Re8+ король идёт на f7, а ферзь — на e6.',
  },
  {
    id: 'p09', title: 'Коневая вилка на ферзя и ладью', rating: 1000, theme: 'Вилка',
    fen: '1r1q3k/8/8/4N3/8/8/8/6K1 w - - 0 1', solution: ['e5c6'],
    hint: 'Из c6 конь атакует сразу b8 и d8.',
  },
  {
    id: 'p10', title: 'Вилка в центре', rating: 1100, theme: 'Вилка',
    fen: '7k/3q1r2/8/8/8/5N2/8/6K1 w - - 0 1', solution: ['f3e5'],
    hint: 'Конь на e5 атакует d7 и f7.',
  },
  {
    id: 'p11', title: 'Связка слоном', rating: 1200, theme: 'Связка',
    fen: '4k3/8/2n5/8/B7/8/8/6K1 w - - 0 1', solution: ['a4b5'],
    hint: 'Поставьте слона на b5, чтобы конь c6 остался связан.',
  },
  {
    id: 'p12', title: 'Вертикальная связка', rating: 1300, theme: 'Связка',
    fen: '4k3/4r3/8/8/8/8/8/R5K1 w - - 0 1', solution: ['a1e1'],
    hint: 'Ладья на e1 свяжет ладью e7 с королём.',
  },
  {
    id: 'p13', title: 'Вскрытая атака ладьёй', rating: 1500, theme: 'Вскрытая атака',
    fen: 'q6k/8/8/8/B7/8/8/RK6 w - - 0 1', solution: ['a4b5'],
    hint: 'Уберите слона с a4, открыв линию а-файла.',
  },
  {
    id: 'p14', title: 'Выиграй ферзя', rating: 1500, theme: 'Материал',
    fen: 'r3k2r/ppp2ppp/8/3q4/3Q4/8/PPP2PPP/R3K2R w KQkq - 0 1', solution: ['d4d5'],
    hint: 'Ферзь d4 может забрать незащищённого ферзя d5.',
  },
  {
    id: 'p15', title: 'Простая победа материалом', rating: 1550, theme: 'Материал',
    fen: '4k3/8/8/3q4/3Q4/8/8/4K3 w - - 0 1', solution: ['d4d5'],
    hint: 'Сделайте Qxd5.',
  },
  {
    id: 'p16', title: 'Ферзёвый мат', rating: 1600, theme: 'Мат в 1',
    fen: '7k/6pp/8/8/8/8/5Q2/6K1 w - - 0 1', solution: ['f2f8'],
    hint: 'Ферзь на f8 перекрывает королю все поля.',
  },
  {
    id: 'p17', title: 'Вилка на краю доски', rating: 1650, theme: 'Вилка',
    fen: 'k7/8/3q3r/8/3N4/8/8/6K1 w - - 0 1', solution: ['d4f5'],
    hint: 'Из f5 конь атакует d6 и h6.',
  },
  {
    id: 'p18', title: 'Связка на а-файле', rating: 1700, theme: 'Связка',
    fen: 'k7/r7/8/8/8/8/6K1/7R w - - 0 1', solution: ['h1a1'],
    hint: 'Поставьте ладью на a1 за ладью противника.',
  },
];

export function getPuzzlesByDifficulty(level: 'easy' | 'medium' | 'hard'): Puzzle[] {
  if (level === 'easy') return PUZZLES.filter(puzzle => puzzle.rating < 1000);
  if (level === 'medium') return PUZZLES.filter(puzzle => puzzle.rating >= 1000 && puzzle.rating < 1500);
  return PUZZLES.filter(puzzle => puzzle.rating >= 1500);
}

export function getRandomPuzzle(level: 'easy' | 'medium' | 'hard', excludeId?: string): Puzzle {
  const pool = getPuzzlesByDifficulty(level).filter(puzzle => puzzle.id !== excludeId);
  const source = pool.length ? pool : getPuzzlesByDifficulty(level);
  return source[Math.floor(Math.random() * source.length)];
}

/** Used by the puzzle tests and available to future puzzle editors. */
export function validatePuzzleSolution(puzzle: Puzzle): boolean {
  try {
    const game = new Chess(puzzle.fen);
    for (const uci of puzzle.solution) makeMove(game, uci.slice(0, 2), uci.slice(2, 4), uci[4]);
    return true;
  } catch { return false; }
}
