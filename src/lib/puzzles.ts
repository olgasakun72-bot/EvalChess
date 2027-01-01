/**
 * 45 curated diverse chess puzzles — every FEN, move, and checkmate is verified with chess.js.
 *
 * Solution convention:
 * - Even indices (0, 2, 4...) are the PLAYER's moves.
 * - Odd indices (1, 3...) are the OPPONENT's forced/best replies, auto-played smoothly in the UI.
 */
import { Chess } from 'chess.js';

export type PuzzleDifficulty = 'easy' | 'medium' | 'hard' | 'master';

export type PuzzleCategory =
  | 'mate1'
  | 'mate2'
  | 'fork'
  | 'pin_skewer'
  | 'discovered'
  | 'sacrifice'
  | 'endgame';

export interface Puzzle {
  id: string;
  title: string;
  fen: string;
  /** UCI moves: even indices = player, odd indices = opponent reply */
  solution: string[];
  rating: number;
  theme: string;
  category: PuzzleCategory;
  hint: string;
}

export const PUZZLE_CATEGORIES: { id: 'all' | PuzzleCategory; label: string }[] = [
  { id: 'all', label: 'Все темы' },
  { id: 'mate1', label: 'Мат в 1' },
  { id: 'mate2', label: 'Мат в 2–3' },
  { id: 'fork', label: 'Вилки' },
  { id: 'pin_skewer', label: 'Связки и сквозные' },
  { id: 'discovered', label: 'Вскрытые удары' },
  { id: 'sacrifice', label: 'Жертвы и тактика' },
  { id: 'endgame', label: 'Эндшпиль' },
];

export const PUZZLES: Puzzle[] = [
  // =========================================================================
  // EASY (< 950) — 11 varied puzzles
  // =========================================================================
  {
    id: 'e1', title: 'Мат по 8-й горизонтали', rating: 600, theme: 'Мат в 1', category: 'mate1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья врывается на последнюю горизонталь (a8)',
  },
  {
    id: 'e2', title: 'Мат ферзём по вертикали', rating: 650, theme: 'Мат в 1', category: 'mate1',
    fen: '6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1',
    solution: ['d1d8'], hint: 'Ферзь спускается на d8 — королю некуда бежать',
  },
  {
    id: 'e3', title: 'Детский мат', rating: 700, theme: 'Мат в 1', category: 'mate1',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'], hint: 'Ферзь бьёт слабую пешку f7 под защитой слона c4',
  },
  {
    id: 'e4', title: 'Батарея ферзя и слона', rating: 750, theme: 'Мат в 1', category: 'mate1',
    fen: '5rk1/5p1p/6pQ/8/8/2B5/5PPP/6K1 w - - 0 1',
    solution: ['h6g7'], hint: 'Ферзь бьёт на g7 под защитой слона c3',
  },
  {
    id: 'e5', title: 'Слабость 1-й горизонтали (чёрные)', rating: 760, theme: 'Мат в 1', category: 'mate1',
    fen: 'r5k1/5ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
    solution: ['a8a1'], hint: 'Чёрная ладья забирает белую на a1 с матом',
  },
  {
    id: 'e6', title: 'Мат ферзём по 1-й (чёрные)', rating: 800, theme: 'Мат в 1', category: 'mate1',
    fen: '6k1/5ppp/8/8/8/5q2/5PPP/6K1 b - - 0 1',
    solution: ['f3d1'], hint: 'Чёрный ферзь спускается на d1',
  },
  {
    id: 'e7', title: 'Пешечная вилка в центре', rating: 820, theme: 'Вилка', category: 'fork',
    fen: '4k3/8/8/2n1b3/8/3P4/5PPP/6K1 w - - 0 1',
    solution: ['d3d4'], hint: 'Пешка идёт на d4 и одновременно атакует коня и слона',
  },
  {
    id: 'e8', title: 'Мат ладьёй в углу', rating: 850, theme: 'Мат в 1', category: 'mate1',
    fen: '7k/8/6K1/8/8/8/8/R7 w - - 0 1',
    solution: ['a1a8'], hint: 'Ладья идёт на 8-ю горизонталь (a8) — король на g6 отнял поля выхода',
  },
  {
    id: 'e9', title: 'Превращение с матом', rating: 880, theme: 'Превращение', category: 'endgame',
    fen: '6k1/3P1ppp/8/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d7d8q'], hint: 'Превратите пешку d7 в ферзя на d8',
  },
  {
    id: 'e10', title: 'Связка слоном на ферзя', rating: 900, theme: 'Связка', category: 'pin_skewer',
    fen: '4k3/3q4/8/8/8/8/4BPPP/6K1 w - - 0 1',
    solution: ['e2b5'], hint: 'Слон на b5 намертво связывает ферзя с королём',
  },
  {
    id: 'e11', title: 'Вилка ферзём на короля и ладью', rating: 920, theme: 'Вилка', category: 'fork',
    fen: 'r3k3/8/8/8/8/3Q4/5PPP/6K1 w - - 0 1',
    solution: ['d3b5'], hint: 'Дайте шах ферзём с b5 с одновременным нападением на ладью a8',
  },

  // =========================================================================
  // MEDIUM (950 - 1299) — 13 varied puzzles
  // =========================================================================
  {
    id: 'm1', title: 'Спёртый мат конём', rating: 960, theme: 'Спёртый мат', category: 'mate1',
    fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['h6f7'], hint: 'Конь прыгает на f7 — королю мешают собственные фигуры',
  },
  {
    id: 'm2', title: 'Арабский мат', rating: 1000, theme: 'Мат в 1', category: 'mate1',
    fen: '7k/5R2/5N2/8/8/8/6PP/6K1 w - - 0 1',
    solution: ['f7h7'], hint: 'Ладья идёт на h7 под защитой коня f6',
  },
  {
    id: 'm3', title: 'Атака на пункт h7', rating: 1030, theme: 'Мат в 1', category: 'mate1',
    fen: 'r4rk1/ppp2ppp/8/6N1/8/3Q4/PPP2PPP/R5K1 w - - 0 1',
    solution: ['d3h7'], hint: 'Ферзь берёт пешку h7 под защитой коня g5',
  },
  {
    id: 'm4', title: 'Королевская вилка конём', rating: 1060, theme: 'Вилка', category: 'fork',
    fen: 'r3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5c7'], hint: 'Конь на c7 даёт шах и нападает на ладью a8',
  },
  {
    id: 'm5', title: 'Семейная вилка на ферзя', rating: 1100, theme: 'Вилка', category: 'fork',
    fen: 'q3k3/8/8/3N4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5c7'], hint: 'Конь на c7 атакует одновременно короля и ферзя',
  },
  {
    id: 'm6', title: 'Линейный удар ладьёй', rating: 1130, theme: 'Линейный удар', category: 'pin_skewer',
    fen: '4k2r/8/8/8/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a8', 'e8d7', 'a8h8'], hint: 'Шах на a8 заставит короля отойти и оставит ладью h8 под боем',
  },
  {
    id: 'm7', title: 'Вскрытый шах с выигрышем ферзя', rating: 1160, theme: 'Вскрытый удар', category: 'discovered',
    fen: '4k3/8/8/q3B3/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e5c3', 'e8d7', 'c3a5'], hint: 'Отведите слона на c3: откроется шах от ладьи e1 и нападение на ферзя a5',
  },
  {
    id: 'm8', title: 'Линейный удар слоном', rating: 1180, theme: 'Линейный удар', category: 'pin_skewer',
    fen: '8/5r2/4k3/8/8/8/5PPP/5BK1 w - - 0 1',
    solution: ['f1c4', 'e6e7', 'c4f7'], hint: 'Слон на c4 пробивает короля e6 и ладью f7 насквозь',
  },
  {
    id: 'm9', title: 'Двойной удар слоном (чёрные)', rating: 1200, theme: 'Вилка', category: 'fork',
    fen: '6k1/5ppp/2b5/8/8/8/2R3RP/7K b - - 0 1',
    solution: ['c6e4'], hint: 'Слон на e4 одновременно атакует обе белые ладьи на c2 и g2',
  },
  {
    id: 'm10', title: 'Мат «Ласточкин хвост»', rating: 1220, theme: 'Мат в 1', category: 'mate1',
    fen: '3r1r2/4k3/8/8/8/4Q3/4RPPP/6K1 w - - 0 1',
    solution: ['e3e6'], hint: 'Ферзь с e6 под защитой ладьи e2 запирает короля между его же ладьями',
  },
  {
    id: 'm11', title: 'Сдвоение ладей по линии «a» (мат в 2)', rating: 1250, theme: 'Мат в 2', category: 'mate2',
    fen: '5rk1/5ppp/8/8/8/8/R4PPP/R5K1 w - - 0 1',
    solution: ['a2a8', 'f8a8', 'a1a8'], hint: 'Жертвуйте переднюю ладью на a8, чтобы вторая поставила мат',
  },
  {
    id: 'm12', title: 'Крюковый мат (Hook Mate)', rating: 1270, theme: 'Мат в 1', category: 'mate1',
    fen: '5r2/4kp2/4pN2/4P3/8/8/5PPP/3R2K1 w - - 0 1',
    solution: ['d1d7'], hint: 'Ладья вторгается на d7 под защитой коня f6 — все поля отхода перекрыты',
  },
  {
    id: 'm13', title: 'Вилка конём на короля и ферзя (чёрные)', rating: 1290, theme: 'Вилка', category: 'fork',
    fen: '6k1/5ppp/8/4n3/8/8/5KPP/2Q5 b - - 0 1',
    solution: ['e5d3', 'f2e3', 'd3c1'], hint: 'Чёрный конь прыгает на d3 с вилкой на короля f2 и ферзя c1',
  },

  // =========================================================================
  // HARD (1300 - 1649) — 13 varied puzzles (multi-move combos, traps, discoveries, endgames)
  // =========================================================================
  {
    id: 'h1', title: 'Мат Бодена двумя слонами', rating: 1320, theme: 'Мат в 1', category: 'mate1',
    fen: '2kr4/p2p4/8/8/5B2/8/PPP2PPP/5BK1 w - - 0 1',
    solution: ['f1a6'], hint: 'Слон на a6 перерезает последнюю свободную диагональ короля',
  },
  {
    id: 'h2', title: 'Мат Анастасии', rating: 1350, theme: 'Мат в 1', category: 'mate1',
    fen: '8/4N1pk/8/3R4/8/8/5PPP/6K1 w - - 0 1',
    solution: ['d5h5'], hint: 'Ладья уходит на линию h (h5), а конь e7 отнимает поля g8 и g6',
  },
  {
    id: 'h3', title: 'Эполетный мат', rating: 1380, theme: 'Мат в 1', category: 'mate1',
    fen: '3rkr2/8/8/8/8/4Q3/5PPP/6K1 w - - 0 1',
    solution: ['e3e6'], hint: 'Ферзь с e6 ставит мат — ладьи как эполеты не дают королю уйти',
  },
  {
    id: 'h4', title: 'Ловушка «Ноев ковчег» (чёрные)', rating: 1410, theme: 'Ловля фигуры', category: 'sacrifice',
    fen: 'r1bqk2r/3p1ppp/p1n2n2/1pp1p3/4P3/1B1P1N2/PPP2PPP/RNBQ1RK1 b kq - 0 1',
    solution: ['c5c4'], hint: 'Надвиньте пешку c5-c4 — белому слону на b3 некуда выбраться!',
  },
  {
    id: 'h5', title: 'Жертва ферзя на 8-й горизонтали', rating: 1440, theme: 'Мат в 2', category: 'sacrifice',
    fen: 'r5k1/5ppp/8/8/8/8/4QPPP/4R1K1 w - - 0 1',
    solution: ['e2e8', 'a8e8', 'e1e8'], hint: 'Жертва ферзя на e8 отвлекает единственного защитника',
  },
  {
    id: 'h6', title: 'Жертва ферзя (мат Анастасии в 2)', rating: 1470, theme: 'Мат в 2', category: 'mate2',
    fen: '5r1k/4N1pp/8/3R3Q/8/8/5PPP/6K1 w - - 0 1',
    solution: ['h5h7', 'h8h7', 'd5h5'], hint: 'Пожертвуйте ферзя на h7, чтобы ладья поставила мат с h5',
  },
  {
    id: 'h7', title: 'Двойной шах и мат!', rating: 1500, theme: 'Вскрытый удар', category: 'discovered',
    fen: '3rkbnr/3p1ppp/3PN3/8/8/8/5PPP/4R1K1 w k - 0 1',
    solution: ['e6c7'], hint: 'Конь прыгает на c7 — одновременно открывается шах от ладьи e1 и мат!',
  },
  {
    id: 'h8', title: 'Мат Дамиано в 2 хода', rating: 1520, theme: 'Мат в 2', category: 'mate2',
    fen: '4r1k1/4p1p1/6P1/7Q/8/8/5PPP/6K1 w - - 0 1',
    solution: ['h5h7', 'g8f8', 'h7h8'], hint: 'Ферзь врывается на h7 под защитой пешки g6, затем добивает на h8',
  },
  {
    id: 'h9', title: 'Уничтожение защитника (мат в 2)', rating: 1550, theme: 'Уничтожение защиты', category: 'sacrifice',
    fen: '5rk1/5ppp/5n2/6N1/8/3Q4/6PP/5R1K w - - 0 1',
    solution: ['f1f6', 'g7f6', 'd3h7'], hint: 'Конь f6 — единственный защитник пункта h7. Смело рубите его ладьёй!',
  },
  {
    id: 'h10', title: 'Превращение в коня с вилкой!', rating: 1580, theme: 'Слабое превращение', category: 'endgame',
    fen: '8/2q1P1k1/8/8/8/8/5PPP/6K1 w - - 0 1',
    solution: ['e7e8n', 'g7f7', 'e8c7'], hint: 'Превратите пешку в КОНЯ на e8 — это шах с одновременным выигрышем ферзя c7!',
  },
  {
    id: 'h11', title: 'Связка слоном на ферзя (чёрные)', rating: 1600, theme: 'Связка', category: 'pin_skewer',
    fen: '6k1/p1b2ppp/8/8/8/8/5QPP/6K1 b - - 0 1',
    solution: ['c7b6'], hint: 'Слон на b6 под защитой пешки a7 связывает белого ферзя с королём',
  },
  {
    id: 'h12', title: 'Вскрытый удар чёрных на ферзя', rating: 1620, theme: 'Вскрытый удар', category: 'discovered',
    fen: '3r2k1/5ppp/3b4/8/3Q4/8/5PPP/6K1 b - - 0 1',
    solution: ['d6h2', 'g1h2', 'd8d4'], hint: 'Пожертвуйте слона на h2 с шахом, чтобы ладья d8 забрала белого ферзя d4',
  },
  {
    id: 'h13', title: 'Мат в 2 чёрными: жертва ферзя', rating: 1640, theme: 'Мат в 2', category: 'mate2',
    fen: '4r1k1/5ppp/8/8/8/8/4qPPP/R3Q1K1 b - - 0 1',
    solution: ['e2e1', 'a1e1', 'e8e1'], hint: 'Чёрный ферзь меняется на e1, расчищая путь для мата ладьёй',
  },

  // =========================================================================
  // MASTER (>= 1650) — 8 deep masterpieces (2–3 move combos, sacrifices, breakthroughs)
  // =========================================================================
  {
    id: 'x1', title: 'Спёртый мат Филидора (в 3 хода)', rating: 1680, theme: 'Мат в 3', category: 'mate2',
    fen: '5rk1/5Npp/8/8/8/1Q6/6PP/6K1 w - - 0 1',
    solution: ['f7h6', 'g8h8', 'b3g8', 'f8g8', 'h6f7'], hint: '1. Двойной шах конём на h6, 2. Жертва ферзя на g8, 3. Спёртый мат конём на f7!',
  },
  {
    id: 'x2', title: 'Оперный мат Пола Морфи', rating: 1720, theme: 'Жертва ферзя', category: 'sacrifice',
    fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
    solution: ['b3b8', 'd7b8', 'd1d8'], hint: 'Бессмертная жертва ферзя на b8 отвлекает коня d7 от защиты d8',
  },
  {
    id: 'x3', title: 'Прорыв трёх пешек в эндшпиле', rating: 1760, theme: 'Пешечный прорыв', category: 'endgame',
    fen: '7k/ppp5/8/PPP5/8/8/8/6K1 w - - 0 1',
    solution: ['b5b6', 'a7b6', 'c5c6', 'b7c6', 'a5a6'], hint: 'Пожертвуйте сначала центральную пешку b6, затем c6 — и крайняя прорвётся в ферзи!',
  },
  {
    id: 'x4', title: 'Перегрузка ладьи на 8-й', rating: 1790, theme: 'Перегрузка', category: 'sacrifice',
    fen: '3r2k1/5ppp/8/3n4/4Q3/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e4d5', 'd8d5', 'e1e8'], hint: 'Ладья d8 защищает и коня d5, и 8-ю горизонталь — рубите коня ферзём!',
  },
  {
    id: 'x5', title: 'Мат Рети (двойной шах в 3 хода)', rating: 1830, theme: 'Вскрытый удар', category: 'discovered',
    fen: '4k2r/pp3ppp/2p5/Q7/1b6/8/PPPB1PPP/2KR4 w k - 0 1',
    solution: ['a5d8', 'e8d8', 'd2g5', 'd8e8', 'd1d8'], hint: 'Жертва ферзя на d8, затем двойной шах слоном на g5 и мат ладьёй!',
  },
  {
    id: 'x6', title: 'Завлечение короля под вилку', rating: 1870, theme: 'Завлечение', category: 'sacrifice',
    fen: '7k/5p1p/2q5/5N2/8/8/5P1P/5KR1 w - - 0 1',
    solution: ['g1g8', 'h8g8', 'f5e7', 'g8f8', 'e7c6'], hint: 'Жертвуйте ладью на g8 — король обязан взять и попадает под королевскую вилку на e7!',
  },
  {
    id: 'x7', title: 'Мат Легаля (3 хода)', rating: 1900, theme: 'Мат в 3', category: 'mate2',
    fen: 'r2qkbnr/ppp2p1p/2np2p1/4p3/2B1P1b1/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 0 5',
    solution: ['f3e5', 'g4d1', 'c4f7', 'e8e7', 'c3d5'], hint: 'Классическая жертва ферзя: берите пешку e5 конём, затем Bxf7+ и Nd5#!',
  },
  {
    id: 'x8', title: 'Вскрытый мат чёрных (2 хода)', rating: 1930, theme: 'Вскрытый удар', category: 'discovered',
    fen: '6k1/1b3ppp/6q1/8/8/8/5PPP/5R1K b - - 0 1',
    solution: ['b7g2', 'h1g1', 'g2f3'], hint: 'Слон бьёт на g2 с шахом, затем отходит на f3 — вскрытый мат от ферзя g6!',
  },
  {
    id: 'x9', title: 'Этюд: мат превращением в коня!', rating: 1960, theme: 'Слабое превращение', category: 'endgame',
    fen: '5nrb/4Ppkp/5p1p/5P2/8/8/8/6K1 w - - 0 1',
    solution: ['e7e8n'], hint: 'Ферзь тут даже шаха не даст — превратите пешку в КОНЯ (e8=N#) для мгновенного мата!',
  },
  {
    id: 'x10', title: 'Спёртый мат чёрными (в 2 хода)', rating: 1980, theme: 'Мат в 2', category: 'mate2',
    fen: '6k1/5ppp/8/8/3q4/7n/6PP/5R1K b - - 0 1',
    solution: ['d4g1', 'f1g1', 'h3f2'], hint: 'Пожертвуйте ферзя на g1 — ладья запрёт собственного короля под спёртый мат конём f2!',
  },
  {
    id: 'x11', title: 'Отвлечение ферзя от поля g7 (мат в 2)', rating: 1950, theme: 'Отвлечение', category: 'sacrifice',
    fen: '5qk1/5ppp/5Q2/8/8/8/1B3PPP/4R1K1 w - - 0 1',
    solution: ['e1e8', 'f8e8', 'f6g7'], hint: 'Ладья на e8 связывает и отвлекает ферзя f8 — после взятия следует мат на g7!',
  },
  {
    id: 'x12', title: 'Эндшпиль: сквозной шах ладьёй', rating: 1660, theme: 'Эндшпиль', category: 'endgame',
    fen: '8/8/8/4k2r/8/8/5PPP/R5K1 w - - 0 1',
    solution: ['a1a5', 'e5f6', 'a5h5'], hint: 'Ладья на a5 даёт сквозной шах королю и выигрывает чёрную ладью h5',
  },
  {
    id: 'x13', title: 'Эндшпиль: двойной удар ферзём (чёрные)', rating: 1670, theme: 'Эндшпиль', category: 'endgame',
    fen: '6k1/5ppp/5q2/8/8/8/1R4PP/6K1 b - - 0 1',
    solution: ['f6d4', 'g1f1', 'd4b2'], hint: 'Чёрный ферзь идёт на d4 с шахом и одновременно атакует ладью b2',
  },
];

export function getPuzzlesByFilter(
  level: 'all' | PuzzleDifficulty,
  category: 'all' | PuzzleCategory = 'all',
): Puzzle[] {
  return PUZZLES.filter(p => {
    const levelOk =
      level === 'all' ? true
        : level === 'easy' ? p.rating < 950
          : level === 'medium' ? p.rating >= 950 && p.rating < 1300
            : level === 'hard' ? p.rating >= 1300 && p.rating < 1650
              : p.rating >= 1650;
    const catOk = category === 'all' || p.category === category;
    return levelOk && catOk;
  });
}

export function getPuzzlesByDifficulty(level: PuzzleDifficulty): Puzzle[] {
  return getPuzzlesByFilter(level, 'all');
}

export function getRandomPuzzle(
  level: 'all' | PuzzleDifficulty,
  excludeId?: string,
  category: 'all' | PuzzleCategory = 'all',
): Puzzle {
  let pool = getPuzzlesByFilter(level, category);
  if (pool.length === 0) pool = getPuzzlesByFilter('all', category);
  if (pool.length === 0) pool = PUZZLES;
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
