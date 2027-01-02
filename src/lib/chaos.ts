import { Chess, type Square as ChessSquare } from 'chess.js';
import type { PieceColor, PieceType, RoomState } from './types';

export type ChaosHandicap = 'none' | 'time' | 'piece';
export type ChaosAction = 'accept' | 'flip' | 'fog' | 'shake' | 'invert' | 'sound' | 'reset';

export interface ChaosSetup {
  enabled: boolean;
  handicap: ChaosHandicap;
  whiteMinutes: number;
  blackMinutes: number;
  removedColor: PieceColor;
  removedType: PieceType;
}

export interface ChaosActiveState {
  flipUntil: number | null;
  fogUntilMove: number | null;
  invertUntilMove: number | null;
  shakeUntil: number | null;
  shakeSeq: number;
  soundSeq: number;
}

export interface ChaosRoomState extends ChaosSetup {
  acceptedBy: string[];
  active: ChaosActiveState;
  removedSquare?: string | null;
}

export const DEFAULT_CHAOS_SETUP: ChaosSetup = {
  enabled: false,
  handicap: 'none',
  whiteMinutes: 10,
  blackMinutes: 5,
  removedColor: 'b',
  removedType: 'q',
};

export function emptyChaosActive(): ChaosActiveState {
  return {
    flipUntil: null,
    fogUntilMove: null,
    invertUntilMove: null,
    shakeUntil: null,
    shakeSeq: 0,
    soundSeq: 0,
  };
}

function boundedMinutes(value: unknown, fallback: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(180, Math.max(1, Math.round(number)));
}

/** Validate settings at the trust boundary (WebSocket input is not trusted). */
export function normalizeChaosSetup(value: unknown): ChaosSetup {
  if (!value || typeof value !== 'object') return { ...DEFAULT_CHAOS_SETUP };
  const input = value as Partial<ChaosSetup>;
  const handicap: ChaosHandicap = input.handicap === 'time' || input.handicap === 'piece'
    ? input.handicap
    : 'none';
  const removedType = input.removedType;
  return {
    enabled: input.enabled === true,
    handicap,
    whiteMinutes: boundedMinutes(input.whiteMinutes, DEFAULT_CHAOS_SETUP.whiteMinutes),
    blackMinutes: boundedMinutes(input.blackMinutes, DEFAULT_CHAOS_SETUP.blackMinutes),
    removedColor: input.removedColor === 'w' ? 'w' : 'b',
    removedType: removedType === 'p' || removedType === 'n' || removedType === 'b' ||
      removedType === 'r' || removedType === 'q'
      ? removedType
      : DEFAULT_CHAOS_SETUP.removedType,
  };
}

export function createChaosRoomState(
  setup: ChaosSetup,
  creatorId: string,
  removedSquare: string | null = null,
): ChaosRoomState {
  return {
    ...setup,
    acceptedBy: creatorId ? [creatorId] : [],
    active: emptyChaosActive(),
    removedSquare,
  };
}

function baseTimers(timeControl: string): [number, number] {
  const match = /^(\d+)\+(\d+)$/.exec(String(timeControl || '10+5'));
  if (!match) return [600, 600];
  const seconds = Number(match[1]) * 60;
  return [seconds, seconds];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

/**
 * Apply the agreed setup only while creating/rematching a room. The returned
 * FEN is still validated by chess.js and remains the authoritative position.
 */
export function applyChaosSetup(
  game: Chess,
  timeControl: string,
  setup: ChaosSetup,
): { fen: string; timers: [number, number]; removedSquare: string | null } {
  const base = baseTimers(timeControl);
  const timers: [number, number] = setup.enabled && setup.handicap === 'time'
    ? [setup.whiteMinutes * 60, setup.blackMinutes * 60]
    : [base[0], base[1]];
  let removedSquare: string | null = null;

  if (setup.enabled && setup.handicap === 'piece') {
    const board = game.board();
    outer: for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = board[row][col];
        if (piece?.color === setup.removedColor && piece.type === setup.removedType) {
          removedSquare = FILES[col] + RANKS[row];
          game.remove(removedSquare as ChessSquare);
          break outer;
        }
      }
    }
  }

  return { fen: game.fen(), timers, removedSquare };
}

function pseudoTargets(game: Chess, square: string): string[] {
  const piece = game.get(square as ChessSquare);
  if (!piece) return [];
  const board = game.board();
  const row = RANKS.indexOf(square[1]);
  const col = FILES.indexOf(square[0]);
  if (row < 0 || col < 0) return [];
  const targets = new Set<string>();
  const inside = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const add = (r: number, c: number) => {
    if (!inside(r, c)) return;
    const occupant = board[r][c];
    if (!occupant || occupant.color !== piece.color) targets.add(FILES[c] + RANKS[r]);
  };
  const rays = (directions: [number, number][]) => {
    for (const [dr, dc] of directions) {
      let r = row + dr;
      let c = col + dc;
      while (inside(r, c)) {
        const occupant = board[r][c];
        if (!occupant || occupant.color !== piece.color) targets.add(FILES[c] + RANKS[r]);
        if (occupant) break;
        r += dr;
        c += dc;
      }
    }
  };

  if (piece.type === 'n') {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]] as [number, number][]) add(row + dr, col + dc);
  } else if (piece.type === 'b') {
    rays([[-1, -1], [-1, 1], [1, -1], [1, 1]]);
  } else if (piece.type === 'r') {
    rays([[-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (piece.type === 'q') {
    rays([[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]);
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (dr || dc) add(row + dr, col + dc);
    }
  } else if (piece.type === 'p') {
    const direction = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    const oneRow = row + direction;
    if (inside(oneRow, col) && !board[oneRow][col]) {
      add(oneRow, col);
      const twoRow = row + direction * 2;
      if (row === startRow && inside(twoRow, col) && !board[twoRow][col]) add(twoRow, col);
    }
    for (const dc of [-1, 1]) {
      const targetCol = col + dc;
      if (inside(oneRow, targetCol) && board[oneRow][targetCol] && board[oneRow][targetCol]?.color !== piece.color) add(oneRow, targetCol);
    }
  }
  return [...targets];
}

/**
 * Fog of War is a render-only variant: own pieces and their possible destination
 * squares stay visible. It never changes the FEN or legal move validation.
 */
export function fogVisibleSquares(game: Chess, color: PieceColor): Set<string> {
  const visible = new Set<string>();
  const board = game.board();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (!piece || piece.color !== color) continue;
      const square = FILES[col] + RANKS[row];
      visible.add(square);
      let targets: string[] = [];
      if (game.turn() === color) {
        try {
          targets = game.moves({ square: square as ChessSquare, verbose: true }).map(move => move.to);
        } catch { targets = []; }
      }
      if (game.turn() !== color) targets = pseudoTargets(game, square);
      targets.forEach(target => visible.add(target));
    }
  }
  return visible;
}

function withLocalChaosStatus(room: RoomState, chaos: ChaosRoomState): RoomState {
  if (room.result) return { ...room, chaos };
  const humans = room.players.filter(player => !player.isBot);
  const accepted = !chaos.enabled || humans.every(player => chaos.acceptedBy.includes(player.id));
  const hasWhite = room.players.some(player => player.side === 'w');
  const hasBlack = room.players.some(player => player.side === 'b');
  return {
    ...room,
    chaos,
    status: accepted && hasWhite && hasBlack ? 'playing' : 'waiting',
  };
}

/** Local/private-room counterpart of the server-side chaos_action handler. */
export function applyLocalChaosAction(
  room: RoomState,
  action: ChaosAction,
  playerId: string,
  now = Date.now(),
): RoomState {
  const chaos = room.chaos;
  if (!chaos) return room;

  if (action === 'accept') {
    if (!chaos.enabled || chaos.acceptedBy.includes(playerId)) return room;
    return withLocalChaosStatus(room, {
      ...chaos,
      acceptedBy: [...chaos.acceptedBy, playerId],
    });
  }

  if (action === 'reset') {
    const fresh = room.moves.length === 0;
    const nextChaos: ChaosRoomState = {
      ...chaos,
      enabled: false,
      handicap: fresh ? 'none' : chaos.handicap,
      acceptedBy: [],
      active: emptyChaosActive(),
      removedSquare: fresh ? null : chaos.removedSquare,
    };
    if (fresh) {
      const game = new Chess();
      const applied = applyChaosSetup(game, room.timeControl, { ...nextChaos, enabled: false });
      return withLocalChaosStatus({ ...room, initialFen: applied.fen, fen: applied.fen, timers: applied.timers }, nextChaos);
    }
    return withLocalChaosStatus(room, nextChaos);
  }

  if (!chaos.enabled) return room;
  const active = { ...chaos.active };
  switch (action) {
    case 'flip': active.flipUntil = now + 10_000; break;
    case 'fog': active.fogUntilMove = room.moves.length + 1; break;
    case 'invert': active.invertUntilMove = room.moves.length + 1; break;
    case 'shake':
      active.shakeUntil = now + 1_200;
      active.shakeSeq += 1;
      break;
    case 'sound': active.soundSeq += 1; break;
    default: return room;
  }
  return { ...room, chaos: { ...chaos, active } };
}
