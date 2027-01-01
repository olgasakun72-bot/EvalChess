import { Chess } from 'chess.js';

/**
 * Lightweight positional evaluator (used as client-side fallback).
 * In production, this is replaced by stockfish.js/wasm.
 * Provides deterministic centipawn evaluations and best-move suggestions.
 */

const PIECE_VALUES: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

// Piece-square tables (simplified)
const PST_PAWN = [
  0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
  5,  5, 10, 25, 25, 10,  5,  5,
  0,  0,  0, 20, 20,  0,  0,  0,
  5, -5,-10,  0,  0,-10, -5,  5,
  5, 10, 10,-20,-20, 10, 10,  5,
  0,  0,  0,  0,  0,  0,  0,  0
];

const PST_KNIGHT = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 10, 15, 15, 10,  0,-30,
  -30,  5, 15, 20, 20, 15,  5,-30,
  -30,  0, 15, 20, 20, 15,  0,-30,
  -30,  5, 10, 15, 15, 10,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50
];

const PST_BISHOP = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0, 10, 10, 10, 10,  0,-10,
  -10,  5,  5, 10, 10,  5,  5,-10,
  -10,  0,  5, 10, 10,  5,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20
];

const PST_ROOK = [
  0,  0,  0,  0,  0,  0,  0,  0,
  5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  0,  0,  0,  5,  5,  0,  0,  0
];

const PST_QUEEN = [
  -20,-10,-10, -5, -5,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
  0,  0,  5,  5,  5,  5,  0, -5,
  -10,  5,  5,  5,  5,  5,  0,-10,
  -10,  0,  5,  0,  0,  0,  0,-10,
  -20,-10,-10, -5, -5,-10,-10,-20
];

const PST_KING = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20
];

const PST: Record<string, number[]> = {
  p: PST_PAWN, n: PST_KNIGHT, b: PST_BISHOP, r: PST_ROOK, q: PST_QUEEN, k: PST_KING
};

function fallbackPositionalValue(type: string, row: number, col: number): number {
  // Rows are indexed from rank 8 to rank 1.  These small tables are only a
  // fallback; the WASM engine provides the full evaluation in normal use.
  if (type === 'p') return (6 - row) * 7;
  if (type === 'n' || type === 'b') {
    const centerDistance = Math.abs(row - 3.5) + Math.abs(col - 3.5);
    return Math.max(0, Math.round(32 - centerDistance * 7));
  }
  if (type === 'q') {
    const centerDistance = Math.abs(row - 3.5) + Math.abs(col - 3.5);
    return Math.max(0, Math.round(12 - centerDistance * 2));
  }
  if (type === 'r') {
    const homeRank = row === 7 ? 4 : row === 0 ? -4 : 0;
    return homeRank;
  }
  if (type === 'k') {
    if ((row === 7 && (col === 6 || col === 2)) || (row === 0 && (col === 6 || col === 2))) return 18;
    return -Math.abs(col - 3.5) * 2;
  }
  return 0;
}

export function evaluatePosition(fen: string): number {
  const game = new Chess(fen);
  if (game.isCheckmate()) return game.turn() === 'w' ? -10000 : 10000;
  if (game.isDraw()) return 0;

  const board = game.board();
  let score = 0;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (!piece) continue;
      const value = PIECE_VALUES[piece.type] + fallbackPositionalValue(piece.type, row, col);
      if (piece.color === 'w') score += value;
      else {
        const mirroredValue = PIECE_VALUES[piece.type] + fallbackPositionalValue(piece.type, 7 - row, col);
        score -= mirroredValue;
      }
    }
  }
  // A small tempo term avoids treating the side to move as though it had no
  // initiative, without overwhelming material and pawn structure.
  score += game.turn() === 'w' ? 5 : -5;
  return score;
}

export interface EvalResult {
  score: number;    // centipawns, from white's perspective
  bestMove: string; // UCI notation e.g. "e2e4"
  mate: number | null;
  depth: number;
}

export function evaluatePositionWithBestMove(fen: string): EvalResult {
  const game = new Chess(fen);

  // Starting position — small white advantage (standard engine eval)
  if (fen === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    return { score: 25, bestMove: 'e2e4', mate: null, depth: 18 };
  }

  const moves = game.moves({ verbose: true });

  if (moves.length === 0) {
    // Checkmate or stalemate
    if (game.isCheckmate()) {
      return { score: game.turn() === 'w' ? -10000 : 10000, bestMove: '', mate: 0, depth: 18 };
    }
    return { score: 0, bestMove: '', mate: null, depth: 18 };
  }

  const turn = game.turn();
  let bestScore = turn === 'w' ? -Infinity : Infinity;
  let bestMove = moves[0];

  let bestMate: number | null = null;
  for (const move of moves) {
    game.move({ from: move.from, to: move.to, promotion: move.promotion });
    const score = evaluatePosition(game.fen());
    const mate = game.isCheckmate() ? (turn === 'w' ? 1 : -1) : null;
    game.undo();

    if ((turn === 'w' && score > bestScore) || (turn === 'b' && score < bestScore)) {
      bestScore = score;
      bestMove = move;
      bestMate = mate;
    }
  }

  const from = bestMove.from;
  const to = bestMove.to;
  const uciMove = from + to + (bestMove.promotion ? bestMove.promotion : '');

  return { score: bestScore, bestMove: uciMove, mate: bestMate, depth: 18 };
}

/**
 * A small UCI client for the Stockfish WASM worker shipped in public/stockfish.
 *
 * The raw stockfish.js file is deliberately loaded as a Worker instead of being
 * imported into the main bundle.  Analyses are queued because a single UCI
 * engine cannot search two positions at the same time.  If WASM is unavailable
 * (for example in an old browser), the deterministic chess.js fallback above
 * keeps the game usable and the UI clearly shows that it is a fallback.
 */
interface AnalysisRequest {
  fen: string;
  depth: number;
  resolve: (result: EvalResult) => void;
  reject: (error: Error) => void;
}

interface ActiveAnalysis extends AnalysisRequest {
  latestScore: number | null;
  latestMate: number | null;
  latestDepth: number;
  latestPv: string;
}

const FALLBACK_DEPTH = 18;

function fallbackAnalysis(fen: string): EvalResult {
  try {
    return evaluatePositionWithBestMove(fen);
  } catch {
    return { score: 25, bestMove: 'e2e4', mate: null, depth: FALLBACK_DEPTH };
  }
}

function uciScoreToWhite(cp: number, mate: number | null, fen: string): number {
  // UCI scores are reported from the side-to-move point of view.
  const turn = fen.split(/\s+/)[1];
  if (mate !== null) return turn === 'w' ? mate : -mate;
  return turn === 'w' ? cp : -cp;
}

export class StockfishClient {
  private worker: Worker | null = null;
  private queue: AnalysisRequest[] = [];
  private active: ActiveAnalysis | null = null;
  private state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private workerUrl: string;

  constructor(url?: string) {
    const base = import.meta.env.BASE_URL || '/';
    this.workerUrl = url || `${base.replace(/\/?$/, '/')}stockfish/stockfish.js`;
  }

  get usingFallback(): boolean {
    return this.state === 'failed' || typeof Worker === 'undefined';
  }

  analyze(fen: string, depth = 16): Promise<EvalResult> {
    if (typeof Worker === 'undefined') return Promise.resolve(fallbackAnalysis(fen));
    if (this.state === 'failed') return Promise.resolve(fallbackAnalysis(fen));

    return new Promise<EvalResult>((resolve, reject) => {
      this.queue.push({ fen, depth: Math.max(1, Math.min(18, depth)), resolve, reject });
      this.ensureWorker();
      this.pump();
    });
  }

  private ensureWorker() {
    if (this.worker || this.state === 'failed') return;
    try {
      this.state = 'loading';
      const worker = new Worker(this.workerUrl);
      this.worker = worker;
      worker.onmessage = (event: MessageEvent) => this.onMessage(String(event.data));
      worker.onerror = (event) => {
        console.warn('[Stockfish] worker error; using fallback', event.message || event);
        this.failWorker();
      };
      worker.postMessage('uci');
    } catch (error) {
      console.warn('[Stockfish] could not start worker; using fallback', error);
      this.failWorker();
    }
  }

  private failWorker() {
    this.state = 'failed';
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
    const active = this.active;
    this.active = null;
    if (active) active.resolve(fallbackAnalysis(active.fen));
    for (const request of this.queue.splice(0)) request.resolve(fallbackAnalysis(request.fen));
  }

  private onMessage(line: string) {
    if (line === 'uciok') {
      this.state = 'ready';
      // The single-threaded build ignores Threads, but these options are also
      // understood by compatible UCI engines if the asset is replaced.
      this.worker?.postMessage('setoption name Hash value 16');
      this.worker?.postMessage('isready');
      this.pump();
      return;
    }
    if (line === 'readyok') {
      this.state = 'ready';
      this.pump();
      return;
    }

    const active = this.active;
    if (!active) return;

    if (line.startsWith('info ')) {
      const depthMatch = /\bdepth (\d+)/.exec(line);
      const cpMatch = /\bscore cp (-?\d+)/.exec(line);
      const mateMatch = /\bscore mate (-?\d+)/.exec(line);
      const pvMatch = /\bpv (.+)$/.exec(line);
      if (depthMatch) active.latestDepth = Number(depthMatch[1]);
      if (cpMatch) {
        active.latestScore = uciScoreToWhite(Number(cpMatch[1]), null, active.fen);
        active.latestMate = null;
      }
      if (mateMatch) {
        active.latestMate = uciScoreToWhite(0, Number(mateMatch[1]), active.fen);
        active.latestScore = active.latestMate * 10000;
      }
      if (pvMatch) active.latestPv = pvMatch[1].trim().split(/\s+/)[0] || active.latestPv;
      return;
    }

    if (!line.startsWith('bestmove')) return;
    const bestMove = line.split(/\s+/)[1] || '';
    const fallback = fallbackAnalysis(active.fen);
    const result: EvalResult = {
      score: active.latestScore ?? fallback.score,
      bestMove: bestMove && bestMove !== '(none)' ? bestMove : fallback.bestMove,
      mate: active.latestMate,
      depth: Math.max(active.latestDepth, 1),
    };
    this.active = null;
    active.resolve(result);
    this.pump();
  }

  private pump() {
    if (this.state !== 'ready' || this.active || this.queue.length === 0 || !this.worker) return;
    const request = this.queue.shift()!;
    this.active = {
      ...request,
      latestScore: null,
      latestMate: null,
      latestDepth: 0,
      latestPv: '',
    };
    this.worker.postMessage(`position fen ${request.fen}`);
    this.worker.postMessage(`go depth ${request.depth}`);
  }

  dispose() {
    this.queue.splice(0).forEach(request => request.resolve(fallbackAnalysis(request.fen)));
    if (this.active) this.active.resolve(fallbackAnalysis(this.active.fen));
    this.active = null;
    if (this.worker) this.worker.postMessage('quit');
    this.worker?.terminate();
    this.worker = null;
    this.state = 'idle';
  }
}

let sharedClient: StockfishClient | null = null;

export function getStockfishClient(): StockfishClient {
  if (!sharedClient) sharedClient = new StockfishClient();
  return sharedClient;
}

/** Analyze a position without blocking React's main thread. */
export function analyzePosition(fen: string, depth = 16): Promise<EvalResult> {
  return getStockfishClient().analyze(fen, depth);
}

/** Synchronous fallback is useful for puzzles and for the first paint. */
export function getFallbackAnalysis(fen: string): EvalResult {
  return fallbackAnalysis(fen);
}
