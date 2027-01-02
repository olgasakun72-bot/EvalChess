import { Chess } from 'chess.js';
import { evaluatePositionAsync, type EvalResult } from './stockfish';

export interface WasmSearchOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  /** 'live' supersedes prior live requests immediately; 'background' queues behind live work */
  priority?: 'live' | 'background';
}

interface PendingJob {
  fen: string;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  priority: 'live' | 'background';
  resolve: (res: EvalResult) => void;
  reject: (err: Error) => void;
  pv1?: { uci: string; scoreWhite: number; mateWhite: number | null; depth: number };
  pv2?: { uci: string; scoreWhite: number; mateWhite: number | null; depth: number };
  timer?: ReturnType<typeof setTimeout>;
}

const MATE_CP = 10000;
const MAX_CACHE_ENTRIES = 260;

function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return '';
  try {
    const g = new Chess(fen);
    const mv = g.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? uci[4] : undefined,
    });
    return mv ? mv.san : uci;
  } catch {
    return uci;
  }
}

class StockfishWasmClient {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private ready = false;
  private failed = false;
  private activeJob: PendingJob | null = null;
  private liveQueuedJob: PendingJob | null = null;
  private bgQueue: PendingJob[] = [];
  private currentMultiPv = 2;
  private cache = new Map<string, EvalResult>();

  private getWorkerUrl(): string {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    return `${base}stockfish/stockfish.js`;
  }

  getCached(fen: string, minDepth = 12): EvalResult | null {
    const hit = this.cache.get(fen);
    if (hit && hit.depth >= minDepth) return hit;
    return null;
  }

  private putCache(fen: string, result: EvalResult) {
    const prev = this.cache.get(fen);
    if (prev && prev.depth > result.depth && prev.secondBestMove && !result.secondBestMove) {
      return;
    }
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) this.cache.delete(oldestKey);
    }
    this.cache.set(fen, result);
  }

  private ensureInit(): Promise<void> {
    if (this.failed) return Promise.reject(new Error('Stockfish WASM unavailable'));
    if (this.ready && this.worker) return Promise.resolve();
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      if (typeof Worker === 'undefined') {
        this.failed = true;
        reject(new Error('Web Workers unsupported'));
        return;
      }

      try {
        const url = this.getWorkerUrl();
        const w = new Worker(url);
        this.worker = w;

        const bootTimeout = setTimeout(() => {
          if (!this.ready) {
            this.failEngine(new Error('Stockfish WASM boot timeout'));
            reject(new Error('Stockfish WASM boot timeout'));
          }
        }, 12_000);

        w.onerror = () => {
          clearTimeout(bootTimeout);
          this.failEngine(new Error('Stockfish WASM worker failed'));
          reject(new Error('Stockfish WASM worker failed'));
        };

        w.onmessage = (ev: MessageEvent) => {
          const line = String(ev.data || '').trim();
          if (!line) return;

          if (!this.ready) {
            if (line === 'uciok') {
              w.postMessage('setoption name Skill Level value 20');
              w.postMessage('setoption name Hash value 32');
              w.postMessage('setoption name MultiPV value 2');
              w.postMessage('isready');
              return;
            }
            if (line === 'readyok') {
              clearTimeout(bootTimeout);
              this.ready = true;
              resolve();
              this.pumpNext();
              return;
            }
          }

          this.handleEngineLine(line);
        };

        w.postMessage('uci');
      } catch (err) {
        this.failed = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });

    return this.initPromise;
  }

  private failEngine(err: Error) {
    this.failed = true;
    this.ready = false;
    try { this.worker?.terminate(); } catch { /* */ }
    this.worker = null;
    if (this.activeJob) {
      if (this.activeJob.timer) clearTimeout(this.activeJob.timer);
      this.activeJob.reject(err);
      this.activeJob = null;
    }
    if (this.liveQueuedJob) {
      this.liveQueuedJob.reject(err);
      this.liveQueuedJob = null;
    }
    while (this.bgQueue.length > 0) {
      const j = this.bgQueue.shift();
      j?.reject(err);
    }
  }

  private handleEngineLine(line: string) {
    const job = this.activeJob;
    if (!job) return;

    if (line.startsWith('info ') && line.includes(' score ') && line.includes(' pv ')) {
      const isBound = line.includes(' upperbound') || line.includes(' lowerbound');
      const depthMatch = /\bdepth\s+(\d+)/.exec(line);
      const mpvMatch = /\bmultipv\s+(\d+)/.exec(line);
      const scoreMatch = /\bscore\s+(cp|mate)\s+(-?\d+)/.exec(line);
      const pvMatch = /\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
      if (!scoreMatch || !pvMatch) return;

      const depth = depthMatch ? Number(depthMatch[1]) : 1;
      const mpv = mpvMatch ? Number(mpvMatch[1]) : 1;
      if (isBound && ((mpv === 1 && job.pv1) || (mpv === 2 && job.pv2))) {
        return;
      }
      const kind = scoreMatch[1];
      const rawVal = Number(scoreMatch[2]);
      const uci = pvMatch[1];

      // UCI scores are side-to-move perspective -> convert cleanly to White's perspective
      const side = job.fen.split(' ')[1] === 'b' ? 'b' : 'w';
      const sign = side === 'w' ? 1 : -1;

      let scoreWhite: number;
      let mateWhite: number | null = null;
      if (kind === 'mate') {
        mateWhite = sign * rawVal;
        if (rawVal === 0) {
          scoreWhite = -sign * MATE_CP;
        } else {
          scoreWhite = mateWhite > 0
            ? MATE_CP - Math.min(180, Math.abs(rawVal) * 2)
            : -(MATE_CP - Math.min(180, Math.abs(rawVal) * 2));
        }
      } else {
        scoreWhite = sign * rawVal;
      }

      const entry = { uci, scoreWhite, mateWhite, depth };
      if (mpv === 1) job.pv1 = entry;
      else if (mpv === 2) job.pv2 = entry;
      return;
    }

    if (line.startsWith('bestmove ')) {
      if (job.timer) clearTimeout(job.timer);
      const parts = line.split(/\s+/);
      const bestUci = parts[1] && parts[1] !== '(none)' ? parts[1] : (job.pv1?.uci || '');
      const pv1 = job.pv1;
      const pv2 = job.pv2;

      const finalBestUci = bestUci || pv1?.uci || '';
      const scoreWhite = pv1 ? pv1.scoreWhite : 0;
      const mateWhite = pv1 ? pv1.mateWhite : null;
      const depthReached = pv1 ? pv1.depth : job.depth;
      const secondUci = pv2 && pv2.uci !== finalBestUci ? pv2.uci : undefined;

      const result: EvalResult = {
        score: scoreWhite,
        bestMove: finalBestUci,
        bestMoveSan: uciToSan(job.fen, finalBestUci),
        secondBestMove: secondUci,
        secondBestMoveSan: secondUci ? uciToSan(job.fen, secondUci) : undefined,
        mate: mateWhite,
        depth: depthReached,
        secondBestScore: pv2 ? pv2.scoreWhite : null,
      };

      this.putCache(job.fen, result);
      this.activeJob = null;
      job.resolve(result);
      this.pumpNext();
    }
  }

  private pumpNext() {
    if (!this.ready || !this.worker || this.activeJob) return;
    const job = this.liveQueuedJob ?? this.bgQueue.shift() ?? null;
    if (!job) return;
    if (job === this.liveQueuedJob) this.liveQueuedJob = null;

    // Cache check right before running in case an earlier job already analyzed the same FEN
    const cached = this.getCached(job.fen, Math.min(14, job.depth));
    if (cached && (job.multiPv <= 1 || cached.secondBestMove !== undefined)) {
      job.resolve(cached);
      this.pumpNext();
      return;
    }

    this.activeJob = job;

    if (job.multiPv !== this.currentMultiPv) {
      this.currentMultiPv = job.multiPv;
      this.worker.postMessage(`setoption name MultiPV value ${job.multiPv}`);
    }

    this.worker.postMessage(`position fen ${job.fen}`);
    this.worker.postMessage(`go depth ${job.depth} movetime ${job.movetimeMs}`);

    job.timer = setTimeout(() => {
      if (this.activeJob === job && this.worker) {
        this.worker.postMessage('stop');
      }
    }, job.movetimeMs + 1200);
  }

  async analyze(fen: string, opts: WasmSearchOptions = {}): Promise<EvalResult> {
    const depth = opts.depth ?? 16;
    const movetimeMs = opts.movetimeMs ?? 900;
    const multiPv = opts.multiPv ?? 2;
    const priority = opts.priority ?? 'live';

    // Immediate terminal / draw short-circuit
    try {
      const g = new Chess(fen);
      if (g.isCheckmate()) {
        const s = g.turn() === 'w' ? -MATE_CP : MATE_CP;
        return { score: s, bestMove: '', bestMoveSan: '', mate: 0, depth: 0, secondBestScore: null };
      }
      if (g.isDraw()) {
        const legal = g.moves({ verbose: true });
        const first = legal[0];
        return {
          score: 0,
          bestMove: first ? `${first.from}${first.to}${first.promotion || ''}` : '',
          bestMoveSan: first?.san || '',
          mate: null,
          depth: 0,
          secondBestScore: null,
        };
      }
    } catch { /* let fallback handle invalid FEN */ }

    // Instant FEN cache hit when depth & MultiPV already satisfied
    const cached = this.getCached(fen, Math.min(14, depth));
    if (cached && (multiPv <= 1 || cached.secondBestMove !== undefined)) {
      return cached;
    }

    try {
      await this.ensureInit();
    } catch {
      return evaluatePositionAsync(fen, 3);
    }

    return new Promise<EvalResult>((resolve, reject) => {
      const job: PendingJob = { fen, depth, movetimeMs, multiPv, priority, resolve, reject };

      if (priority === 'live') {
        if (this.liveQueuedJob) {
          this.liveQueuedJob.reject(new Error('superseded'));
          this.liveQueuedJob = null;
        }
        this.liveQueuedJob = job;
        // Stop any stale in-flight job immediately so live position updates right away
        if (this.activeJob && this.worker) {
          this.worker.postMessage('stop');
        } else {
          this.pumpNext();
        }
      } else {
        // Keep background queue bounded so rapid game switches stay fast
        if (this.bgQueue.length >= 12) {
          const stale = this.bgQueue.shift();
          stale?.reject(new Error('superseded'));
        }
        this.bgQueue.push(job);
        if (!this.activeJob) this.pumpNext();
      }
    }).catch((err) => {
      if (err instanceof Error && err.message === 'superseded') {
        throw err;
      }
      return evaluatePositionAsync(fen, 3);
    });
  }
}

const sharedStockfish = new StockfishWasmClient();

/**
 * Real Stockfish 19 NNUE WASM analysis (single-threaded, GitHub Pages compatible, depth 15–16 default).
 * Powers live advantage bar, real centipawn move classification, and admin overlays.
 */
export function analyzePositionStockfish(
  fen: string,
  options: WasmSearchOptions = {},
): Promise<EvalResult> {
  return sharedStockfish.analyze(fen, {
    depth: 16,
    movetimeMs: 900,
    multiPv: 2,
    priority: 'live',
    ...options,
  });
}

/**
 * High-depth Stockfish 19 NNUE WASM (~4000 ELO) for verified global admin hints & auto-moves.
 */
export function analyzeAdminStockfish4000(
  fen: string,
  options: WasmSearchOptions = {},
): Promise<EvalResult> {
  return sharedStockfish.analyze(fen, {
    depth: 18,
    movetimeMs: 1500,
    multiPv: 2,
    priority: 'live',
    ...options,
  });
}

export function getCachedStockfishEval(fen: string, minDepth = 12): EvalResult | null {
  return sharedStockfish.getCached(fen, minDepth);
}
