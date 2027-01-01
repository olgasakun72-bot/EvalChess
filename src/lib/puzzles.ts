import { Chess } from 'chess.js';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  solution: string[];
  rating: number;
  theme: string;
  hint: string;
}

export const PUZZLES: Puzzle[] = [
  // ===== MATES IN 1 — Easy =====
  {
    id: 'p01', title: 'Мат ладьёй', rating: 600, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья идёт на последнюю горизонталь',
  },
  {
    id: 'p02', title: 'Мат ферзём', rating: 600, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/8/5PPP/5QK1 w - - 0 1',
    solution: ['f1f8'], hint: 'Ферзь ставит мат на f8',
  },
  {
    id: 'p03', title: 'Мат по последней горизонтали', rating: 700, theme: 'Мат',
    fen: '6k1/5p1p/6p1/8/8/8/5QPP/6K1 w - - 0 1',
    solution: ['f2f8'], hint: 'Ферзь прорывается на f8',
  },
  {
    id: 'p04', title: 'Мат ладьёй по вертикали', rating: 700, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['g1g7'], hint: '...подумайте о ладье. Ладья?',
  },
  {
    id: 'p05', title: 'Мат в углу', rating: 800, theme: 'Мат',
    fen: '7k/6pp/8/8/8/8/6PP/5R1K w - - 0 1',
    solution: ['f1f8'], hint: 'Ладья на f8',
  },
  // ===== MATES IN 2 — Medium =====
  {
    id: 'p06', title: 'Мат в 2 хода', rating: 1100, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/1Q6/5PPP/6K1 w - - 0 1',
    solution: ['b3b8', 'g7g6', 'b8g8'], hint: 'Ферзь на b8, затем после ответа...',
  },
  {
    id: 'p07', title: 'Мат в 2 хода', rating: 1200, theme: 'Мат',
    fen: '6k1/5ppp/8/8/8/8/5QPP/5RK1 w - - 0 1',
    solution: ['f1f8', 'g7f8', 'f2f8'], hint: 'Ладья жертвуется!',
  },
  // ===== FORKS =====
  {
    id: 'p08', title: 'Коневая вилка', rating: 1000, theme: 'Вилка',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь берёт пешку e5',
  },
  {
    id: 'p09', title: 'Вилка конём на ферзя и ладью', rating: 1300, theme: 'Вилка',
    fen: '4k3/8/8/8/3N4/8/5p2/4K2r w - - 0 1',
    solution: ['d4f5'], hint: 'Конь прыгает на f5',
  },
  {
    id: 'p10', title: 'Вилка конём', rating: 1100, theme: 'Вилка',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь bьёт в центре',
  },
  // ===== PINS & DISCOVERED ATTACKS =====
  {
    id: 'p11', title: 'Связка', rating: 1200, theme: 'Связка',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['c4f7'], hint: 'Слон жертвует себя на f7',
  },
  {
    id: 'p12', title: 'Вскрытая атака', rating: 1400, theme: 'Вскрытая атака',
    fen: 'r1b1kb1r/ppppqppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['c4f7'], hint: 'Слон на f7 — вскрытие!',
  },
  // ===== QUEEN SACRIFICES =====
  {
    id: 'p13', title: 'Жертва ферзя', rating: 1600, theme: 'Жертва',
    fen: 'r1bq1rk1/pppp1ppp/5n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 w - - 4 6',
    solution: ['c4f7', 'f8f7', 'f3e5'], hint: 'Жертва на f7!',
  },
  {
    id: 'p14', title: 'Мат с жертвой', rating: 1500, theme: 'Жертва',
    fen: 'r1b1k2r/ppppqppp/2n5/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5',
    solution: ['c4f7', 'e8f7', 'f3e5', 'c6e5', 'd1h5'], hint: 'Классическая жертва слона',
  },
  // ===== BACK RANK =====
  {
    id: 'p15', title: 'Мат по последней горизонтали', rating: 900, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'], hint: 'Ладья на e8',
  },
  {
    id: 'p16', title: 'Мат по последней горизонтали', rating: 900, theme: 'Мат',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья на a8',
  },
  // ===== SMOTHERED MATE =====
  {
    id: 'p17', title: 'Удушенный мат', rating: 1800, theme: 'Мат',
    fen: '5rk1/5ppp/8/8/8/5N2/5PPP/6K1 w - - 0 1',
    solution: ['f3h4'], hint: 'Конь к краю',
  },
  // ===== MATERIAL WINS =====
  {
    id: 'p18', title: 'Выиграй качество', rating: 1000, theme: 'Материал',
    fen: 'r3k2r/ppp2ppp/8/3q4/3Q4/8/PPP2PPP/R3K2R w KQkq - 0 1',
    solution: ['d4d5'], hint: 'Ферзь берёт ферзя',
  },
  {
    id: 'p19', title: 'Выиграй фигуру', rating: 900, theme: 'Материал',
    fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь берёт пешку',
  },
  // ===== DEFLECTION =====
  {
    id: 'p20', title: 'Отвлечение', rating: 1400, theme: 'Отвлечение',
    fen: 'r1b2rk1/ppppqppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 4 7',
    solution: ['c4f7', 'f8f7', 'f3g5'], hint: 'Жертва на f7!',
  },
  // ===== INTERFERENCE =====
  {
    id: 'p21', title: 'Завлечение', rating: 1500, theme: 'Завлечение',
    fen: 'r1b1k2r/ppppqppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    solution: ['c4f7', 'e8f7'], hint: 'Жертва слона на f7',
  },
  // ===== CLEARANCE =====
  {
    id: 'p22', title: 'Освобождение поля', rating: 1600, theme: 'Освобождение',
    fen: 'r1b1k2r/ppppqppp/2n5/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 4 5',
    solution: ['c4f7', 'e8f7', 'f3e5'], hint: 'Слон жертвуется',
  },
  // ===== DOUBLE ATTACK =====
  {
    id: 'p23', title: 'Двойное нападение', rating: 1200, theme: 'Двойное нападение',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/3P1N2/PPP2PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f3e5'], hint: 'Конь в центре',
  },
  // ===== X-RAY =====
  {
    id: 'p24', title: 'Рентген', rating: 1500, theme: 'Рентген',
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4',
    solution: ['c5f2', 'f1f2', 'f6e4'], hint: 'Жертва слона',
  },
];

export function getPuzzlesByDifficulty(level: 'easy' | 'medium' | 'hard'): Puzzle[] {
  switch (level) {
    case 'easy': return PUZZLES.filter(p => p.rating < 1000);
    case 'medium': return PUZZLES.filter(p => p.rating >= 1000 && p.rating < 1500);
    case 'hard': return PUZZLES.filter(p => p.rating >= 1500);
    default: return PUZZLES;
  }
}

export function getRandomPuzzle(level: 'easy' | 'medium' | 'hard', excludeId?: string): Puzzle {
  const pool = getPuzzlesByDifficulty(level).filter(p => p.id !== excludeId);
  return pool[Math.floor(Math.random() * pool.length)];
}
