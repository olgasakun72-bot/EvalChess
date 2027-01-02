// Shared, dependency-free room setup helpers for the Node and Cloudflare servers.
export const DEFAULT_CHAOS_SETUP = {
  enabled: false,
  handicap: 'none',
  whiteMinutes: 10,
  blackMinutes: 5,
  removedColor: 'b',
  removedType: 'q',
};

export function emptyChaosActive() {
  return {
    flipUntil: null,
    fogUntilMove: null,
    invertUntilMove: null,
    shakeUntil: null,
    shakeSeq: 0,
    soundSeq: 0,
  };
}

function boundedMinutes(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(180, Math.max(1, Math.round(number)));
}

export function normalizeChaosSetup(value) {
  if (!value || typeof value !== 'object') return { ...DEFAULT_CHAOS_SETUP };
  const input = value;
  const handicap = input.handicap === 'time' || input.handicap === 'piece' ? input.handicap : 'none';
  const removedType = ['p', 'n', 'b', 'r', 'q'].includes(input.removedType)
    ? input.removedType
    : DEFAULT_CHAOS_SETUP.removedType;
  return {
    enabled: input.enabled === true,
    handicap,
    whiteMinutes: boundedMinutes(input.whiteMinutes, DEFAULT_CHAOS_SETUP.whiteMinutes),
    blackMinutes: boundedMinutes(input.blackMinutes, DEFAULT_CHAOS_SETUP.blackMinutes),
    removedColor: input.removedColor === 'w' ? 'w' : 'b',
    removedType,
  };
}

export function createChaosRoomState(setup, creatorId, removedSquare = null) {
  return {
    ...setup,
    acceptedBy: creatorId ? [creatorId] : [],
    active: emptyChaosActive(),
    removedSquare,
  };
}

function baseTimers(timeControl) {
  const match = /^(\d+)\+(\d+)$/.exec(String(timeControl || '10+5'));
  if (!match) return [600, 600];
  const seconds = Number(match[1]) * 60;
  return [seconds, seconds];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export function applyChaosSetup(game, timeControl, setup) {
  const base = baseTimers(timeControl);
  const timers = setup.enabled && setup.handicap === 'time'
    ? [setup.whiteMinutes * 60, setup.blackMinutes * 60]
    : [base[0], base[1]];
  let removedSquare = null;

  if (setup.enabled && setup.handicap === 'piece') {
    const board = game.board();
    outer: for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const piece = board[row][col];
        if (piece?.color === setup.removedColor && piece.type === setup.removedType) {
          removedSquare = FILES[col] + RANKS[row];
          game.remove(removedSquare);
          break outer;
        }
      }
    }
  }
  return { fen: game.fen(), timers, removedSquare };
}

export function chaosReady(room) {
  if (!room.chaos?.enabled) return true;
  const humans = room.players.filter(player => !player.isBot);
  const acceptedBy = Array.isArray(room.chaos.acceptedBy) ? room.chaos.acceptedBy : [];
  return humans.every(player => acceptedBy.includes(player.id));
}
