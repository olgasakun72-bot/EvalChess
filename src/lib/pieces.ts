import type { Piece, PieceType } from './types';

/**
 * Clean vector geometry for all 12 chess pieces (Cburnett-style silhouettes).
 * Same silhouette for both colors with inverted outline so every piece stays
 * clearly visible on both light and dark squares.
 */
export interface PieceGeometry {
  body: string[];
  lines: string[];
  dots: [number, number, number][];
}

const geometry: Record<PieceType, PieceGeometry> = {
  k: {
    body: [
      'M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5',
      'M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z',
    ],
    lines: [
      'M22.5 11.63V6M20 8h5',
      'M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0',
    ],
    dots: [],
  },
  q: {
    body: [
      'M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z',
      'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z',
    ],
    lines: ['M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0'],
    dots: [[6, 12, 2], [14, 9, 2], [22.5, 8, 2], [31, 9, 2], [39, 12, 2]],
  },
  r: {
    body: [
      'M9 39h27v-3H9v3z',
      'M12 36v-4h21v4H12z',
      'M11 14V9h4v2h5V9h5v2h5V9h4v5H11z',
      'M14 17h17v12.5H14z',
      'M14 16.5L11 14h23l-3 2.5H14z',
    ],
    lines: ['M17.5 20v6.5M27.5 20v6.5'],
    dots: [],
  },
  b: {
    body: [
      'M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 3.83 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z',
      'M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z',
      'M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z',
    ],
    lines: ['M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5'],
    dots: [],
  },
  n: {
    body: [
      'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21',
      'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3',
    ],
    lines: [],
    dots: [[9, 25.5, 1.1], [14.4, 15.6, 0.9]],
  },
  p: {
    body: [
      'M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03C15.41 27.09 11 33.83 11 41h23c0-7.17-4.41-13.91-7.41-14.97C28.06 24.84 29 23.03 29 21c0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z',
    ],
    lines: [],
    dots: [],
  },
};

export const PIECE_FILL = { w: '#FFFFFF', b: '#232835' } as const;
export const PIECE_STROKE = { w: '#232835', b: '#F8FAFC' } as const;

export function getPieceGeometry(color: string, type: string): PieceGeometry | null {
  if (color !== 'w' && color !== 'b') return null;
  return geometry[type as PieceType] || null;
}

export function getPieceLabel(piece: Pick<Piece, 'color' | 'type'>): string {
  const names: Record<PieceType, string> = {
    k: 'Король', q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь', p: 'Пешка',
  };
  return `${piece.color === 'w' ? 'Белый' : 'Чёрный'} ${names[piece.type].toLowerCase()}`;
}
