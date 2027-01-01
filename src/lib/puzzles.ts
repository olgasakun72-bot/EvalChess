import type { Chess } from 'chess.js';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  moves: string[]; // UCI moves of the solution
  rating: number;
  themes: string[];
  hint: string;
}

export const PUZZLES: Puzzle[] = [
  {
    id: 'mate-in-1-a',
    title: 'Мат в 1 ход',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    moves: ['a1a8'],
    rating: 800,
    themes: ['mate', 'endgame'],
    hint: 'Ладья на 8-ю горизонталь'
  },
  {
    id: 'mate-in-1-b',
    title: 'Мат в 1 ход',
    fen: 'r5k1/5p1p/6p1/8/8/8/5PPP/R5K1 w - - 0 1',
    moves: ['a1a8'],
    rating: 900,
    themes: ['mate', 'endgame'],
    hint: 'Мат на последней горизонтали'
  },
  {
    id: 'fork-1',
    title: 'Вилка конём',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    moves: ['f3e5'],
    rating: 1100,
    themes: ['fork', 'opening'],
    hint: 'Конь берёт центральную пешку'
  },
  {
    id: 'pin-1',
    title: 'Связка',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 3 4',
    moves: ['b5c6'],
    rating: 1200,
    themes: ['pin', 'opening'],
    hint: 'Слон бьёт коня'
  },
  {
    id: 'mate-in-2-a',
    title: 'Мат в 2 хода',
    fen: '6k1/5ppp/8/8/8/1Q6/5PPP/6K1 w - - 0 1',
    moves: ['b3b8', 'g7g6', 'b8g8'],
    rating: 1400,
    themes: ['mate', 'endgame'],
    hint: 'Ферзь идёт на 8-ю горизонталь'
  },
  {
    id: 'sacrifice-1',
    title: 'Жертва качества',
    fen: 'r2qk2r/ppp2ppp/2n1bn2/2bpp3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 7',
    moves: ['c4f7', 'e8f7', 'f3e5', 'c6e5', 'd1h5', 'g7g6', 'h5e5'],
    rating: 1700,
    themes: ['sacrifice', 'middlegame'],
    hint: 'Слон жертвует себя на f7'
  },
  {
    id: 'back-rank',
    title: 'Мат по последней горизонтали',
    fen: '6k1/5p1p/6p1/8/8/8/5QPP/6K1 w - - 0 1',
    moves: ['f2f8'],
    rating: 1000,
    themes: ['mate', 'back-rank'],
    hint: 'Ферзь на f8'
  },
  {
    id: 'smothered-mate',
    title: 'Удушенный мат',
    fen: '5rk1/5ppp/8/8/8/5N2/5PPP/6K1 w - - 0 1',
    moves: ['f3h4'],
    rating: 1600,
    themes: ['mate', 'smothered'],
    hint: 'Конь делает решающий ход'
  },
];

export function getPuzzlesByDifficulty(level: 'easy' | 'medium' | 'hard'): Puzzle[] {
  switch (level) {
    case 'easy': return PUZZLES.filter(p => p.rating < 1200);
    case 'medium': return PUZZLES.filter(p => p.rating >= 1200 && p.rating < 1600);
    case 'hard': return PUZZLES.filter(p => p.rating >= 1600);
    default: return PUZZLES;
  }
}
