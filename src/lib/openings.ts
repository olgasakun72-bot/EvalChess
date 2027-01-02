import { Chess } from 'chess.js';
import type { Move } from 'chess.js';
import { moveToUci } from './game';

export type OpeningKind = 'opening' | 'gambit';

export interface OpeningPattern {
  id: string;
  name: string;
  kind?: OpeningKind;
  eco?: string;
  /** UCI prefix. The longest matching prefix wins. */
  moves: string[];
}

export interface OpeningInfo {
  id: string;
  name: string;
  kind: OpeningKind;
  eco?: string;
  line: string;
  matchedPlies: number;
  specific: boolean;
}

/*
 * A deliberately small, offline opening book.  It identifies the beginning of
 * a game, rather than pretending to be a full opening database.  Prefixes are
 * intentional: once a known beginning is reached, later theoretical variations
 * do not make the label disappear.
 */
export const OPENING_PATTERNS: OpeningPattern[] = [
  // Open games and common first-move families.
  { id: 'open-game', name: 'Открытое начало', kind: 'opening', moves: ['e2e4'] },
  { id: 'open-game-e5', name: 'Открытое начало', kind: 'opening', moves: ['e2e4', 'e7e5'] },
  { id: 'italian', name: 'Итальянская партия', eco: 'C50', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'] },
  { id: 'ruy-lopez', name: 'Испанская партия (Руй Лопес)', eco: 'C60', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'] },
  { id: 'kings-gambit', name: 'Королевский гамбит', kind: 'gambit', eco: 'C30', moves: ['e2e4', 'e7e5', 'f2f4'] },
  { id: 'kings-gambit-accepted', name: 'Королевский гамбит, принятый', kind: 'gambit', eco: 'C33', moves: ['e2e4', 'e7e5', 'f2f4', 'e5f4'] },
  { id: 'danish-gambit', name: 'Датский гамбит', kind: 'gambit', eco: 'C21', moves: ['e2e4', 'e7e5', 'd2d4', 'e5d4', 'c2c3'] },
  { id: 'scotch', name: 'Шотландская партия', eco: 'C45', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4'] },
  { id: 'scotch-gambit', name: 'Шотландский гамбит', kind: 'gambit', eco: 'C44', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'd2d4', 'e5d4'] },
  { id: 'four-knights', name: 'Четырёхконная партия', eco: 'C47', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'b1c3', 'g8f6'] },
  { id: 'petrov', name: 'Защита Петрова', eco: 'C42', moves: ['e2e4', 'e7e5', 'g1f3', 'g8f6'] },
  { id: 'philidor', name: 'Защита Филидора', eco: 'C41', moves: ['e2e4', 'e7e5', 'g1f3', 'd7d6'] },
  { id: 'ruy-marshall', name: 'Атака Маршалла', kind: 'gambit', eco: 'C89', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7', 'f1e1', 'b7b5'] },

  // Sicilian and related defences.
  { id: 'sicilian', name: 'Сицилианская защита', eco: 'B20', moves: ['e2e4', 'c7c5'] },
  { id: 'sicilian-alapin', name: 'Сицилианская защита, вариант Алапина', eco: 'B22', moves: ['e2e4', 'c7c5', 'c2c3'] },
  { id: 'smith-morra', name: 'Гамбит Смита–Морра', kind: 'gambit', eco: 'B21', moves: ['e2e4', 'c7c5', 'd2d4', 'c5d4', 'c2c3'] },
  { id: 'najdorf', name: 'Сицилианская защита, вариант Найдорфа', eco: 'B90', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'] },
  { id: 'dragon', name: 'Сицилианская защита, Дракон', eco: 'B70', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'g7g6'] },
  { id: 'scheveningen', name: 'Сицилианская защита, Шевенинген', eco: 'B80', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'e7e6'] },
  { id: 'sicilian-classical', name: 'Сицилианская защита, классический вариант', eco: 'B56', moves: ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'b8c6'] },

  // French, Caro–Kann and other e4 defences.
  { id: 'french', name: 'Французская защита', eco: 'C00', moves: ['e2e4', 'e7e6'] },
  { id: 'french-winawer', name: 'Французская защита, вариант Винавера', eco: 'C15', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'f8b4'] },
  { id: 'french-classical', name: 'Французская защита, классический вариант', eco: 'C11', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6'] },
  { id: 'french-exchange', name: 'Французская защита, обменный вариант', eco: 'C01', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4d5', 'e6d5'] },
  { id: 'french-advance', name: 'Французская защита, вариант продвижения', eco: 'C02', moves: ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'e4e5'] },
  { id: 'caro-kann', name: 'Защита Каро–Канн', eco: 'B10', moves: ['e2e4', 'c7c6'] },
  { id: 'caro-advance', name: 'Каро–Канн, вариант продвижения', eco: 'B12', moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4e5'] },
  { id: 'caro-classical', name: 'Каро–Канн, классический вариант', eco: 'B18', moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'b1c3', 'd5e4', 'c3e4', 'c8f5'] },
  { id: 'caro-exchange', name: 'Каро–Канн, обменный вариант', eco: 'B13', moves: ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4d5', 'c6d5'] },
  { id: 'scandinavian', name: 'Скандинавская защита', eco: 'B01', moves: ['e2e4', 'd7d5'] },
  { id: 'pirc', name: 'Защита Пирца', eco: 'B07', moves: ['e2e4', 'd7d6', 'd2d4', 'g8f6', 'b1c3', 'g7g6'] },
  { id: 'modern', name: 'Современная защита', eco: 'B06', moves: ['e2e4', 'g7g6'] },
  { id: 'alekhine', name: 'Защита Алехина', eco: 'B02', moves: ['e2e4', 'g8f6'] },
  { id: 'nimzowitsch', name: 'Защита Нимцовича', eco: 'B00', moves: ['e2e4', 'b8c6'] },

  // Queen's pawn, Indian defences and gambits.
  { id: 'closed-game', name: 'Закрытое начало', kind: 'opening', moves: ['d2d4'] },
  { id: 'queens-gambit', name: 'Ферзевый гамбит', kind: 'gambit', eco: 'D06', moves: ['d2d4', 'd7d5', 'c2c4'] },
  { id: 'queens-gambit-accepted', name: 'Ферзевый гамбит, принятый', kind: 'gambit', eco: 'D20', moves: ['d2d4', 'd7d5', 'c2c4', 'd5c4'] },
  { id: 'qgd', name: 'Ферзевый гамбит, отказ', eco: 'D30', moves: ['d2d4', 'd7d5', 'c2c4', 'e7e6'] },
  { id: 'slav', name: 'Славянская защита', eco: 'D10', moves: ['d2d4', 'd7d5', 'c2c4', 'c7c6'] },
  { id: 'semi-slav', name: 'Полуславянская защита', eco: 'D43', moves: ['d2d4', 'd7d5', 'c2c4', 'c7c6', 'g1f3', 'g8f6', 'b1c3', 'e7e6'] },
  { id: 'catalan', name: 'Каталонское начало', eco: 'E00', moves: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g2g3'] },
  { id: 'london', name: 'Лондонская система', eco: 'D02', moves: ['d2d4', 'd7d5', 'c1f4'] },
  { id: 'kings-indian', name: 'Защита Королевского индианца', eco: 'E60', moves: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'f8g7', 'e2e4'] },
  { id: 'nimzo-indian', name: 'Нимцо-индийская защита', eco: 'E20', moves: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'b1c3', 'f8b4'] },
  { id: 'queens-indian', name: 'Ферзево-индийская защита', eco: 'E12', moves: ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3', 'b7b6'] },
  { id: 'grunfeld', name: 'Защита Грюнфельда', eco: 'D80', moves: ['d2d4', 'g8f6', 'c2c4', 'g7g6', 'b1c3', 'd7d5'] },
  { id: 'indian', name: 'Индийская защита', kind: 'opening', moves: ['d2d4', 'g8f6'] },
  { id: 'dutch', name: 'Голландская защита', eco: 'A80', moves: ['d2d4', 'f7f5'] },
  { id: 'budapest', name: 'Гамбит Будапешта', kind: 'gambit', eco: 'A51', moves: ['d2d4', 'g8f6', 'c2c4', 'e7e5'] },
  { id: 'benko', name: 'Гамбит Бенко', kind: 'gambit', eco: 'A57', moves: ['d2d4', 'g8f6', 'c2c4', 'c7c5', 'd4d5', 'b7b5'] },
  { id: 'benoni', name: 'Бенони-защита', eco: 'A60', moves: ['d2d4', 'g8f6', 'c2c4', 'c7c5', 'd4d5'] },

  // Flank openings.
  { id: 'english', name: 'Английское начало', eco: 'A10', moves: ['c2c4'] },
  { id: 'english-symmetric', name: 'Английское начало, симметричный вариант', eco: 'A30', moves: ['c2c4', 'c7c5'] },
  { id: 'english-reversed', name: 'Английское начало, обратная сицилианская', eco: 'A20', moves: ['c2c4', 'e7e5'] },
  { id: 'reti', name: 'Начало Рети', eco: 'A04', moves: ['g1f3'] },
  { id: 'bird', name: 'Начало Bird', eco: 'A02', moves: ['f2f4'] },
  { id: 'larsen', name: 'Начало Нимцовича–Ларсена', eco: 'A01', moves: ['b2b3'] },
  { id: 'grob', name: 'Гамбит Гроба', kind: 'gambit', eco: 'A00', moves: ['g2g4'] },
];

function replayLine(moves: string[]): string {
  const chess = new Chess();
  const sans: string[] = [];
  for (const uci of moves) {
    try {
      const move: Move = chess.move({
        from: uci.slice(0, 2) as any,
        to: uci.slice(2, 4) as any,
        promotion: (uci[4] || 'q') as any,
      });
      sans.push(move.san);
    } catch {
      return '';
    }
  }
  return sans.join(' ');
}

function makeInfo(pattern: OpeningPattern, matchedPlies: number, specific = true): OpeningInfo {
  return {
    id: pattern.id,
    name: pattern.name,
    kind: pattern.kind || 'opening',
    eco: pattern.eco,
    line: replayLine(pattern.moves.slice(0, matchedPlies)),
    matchedPlies,
    specific,
  };
}

/**
 * Identify the theoretical beginning from the moves actually played.
 * Returns null for the initial position and a generic family label when the
 * first moves do not yet match a more specific line.
 */
export function identifyOpening(game: Chess): OpeningInfo | null {
  const history = game.history({ verbose: true });
  if (history.length === 0) return null;
  const played = history.map(moveToUci);
  let best: { pattern: OpeningPattern; matched: number } | null = null;

  for (const pattern of OPENING_PATTERNS) {
    if (played.length < pattern.moves.length) continue;
    const matches = pattern.moves.every((uci, index) => played[index] === uci);
    if (matches && (!best || pattern.moves.length > best.pattern.moves.length)) {
      best = { pattern, matched: pattern.moves.length };
    }
  }

  if (best) return makeInfo(best.pattern, best.matched);

  // A short generic label is useful during the first few plies.  It is marked
  // as non-specific in the UI so it is not presented as a fully identified line.
  const first = played[0];
  const generic = OPENING_PATTERNS.find(pattern => pattern.moves.length === 1 && pattern.moves[0] === first);
  if (generic) return makeInfo(generic, 1, false);

  return {
    id: 'unclassified',
    name: 'Дебют не классифицирован',
    kind: 'opening',
    line: history.slice(0, 2).map(move => move.san).join(' '),
    matchedPlies: history.length,
    specific: false,
  };
}
