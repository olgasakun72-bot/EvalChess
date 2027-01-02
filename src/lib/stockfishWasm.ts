import { Chess } from 'chess.js';
import { evaluatePositionAsync, type EvalResult } from './stockfish';

interface WasmSearchOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
}

interface PendingJob {
  fen: string;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  resolve: (res: EvalResult) => void;
  reject: (err: Error) => void;
  pv1?: { uci: string; scoreWhite: number; mateWhite: number | null; depth: number };
  pv2?: { uci: string; scoreWhite: number; mateWhite: number | null; depth: number };
  timer?: ReturnType<typeof setTimeout>;
}

const MATE_CP = 10000;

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

class Stockfish4000Client {
  private worker: Worker | null = null;
  private initPromise: Promise<void> | null = null;
  private ready = false;
  private failed = false;
  private activeJob: PendingJob | null = null;
  private queuedJob: PendingJob | null = null;
  private currentMultiPv = 2;

  private getWorkerUrl(): string {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    return `${base}stockfish/stockfish.js`;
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
    if (this.queuedJob) {
      this.queuedJob.reject(err);
      this.queuedJob = null;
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

      // UCI scores are always from side-to-move perspective -> convert cleanly to White's perspective!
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

      this.activeJob = null;
      job.resolve(result);
      this.pumpNext();
    }
  }

  private pumpNext() {
    if (!this.ready || !this.worker || this.activeJob || !this.queuedJob) return;
    const job = this.queuedJob;
    this.queuedJob = null;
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

    try {
      await this.ensureInit();
    } catch {
      return evaluatePositionAsync(fen, 4);
    }

    const depth = opts.depth ?? 18;
    const movetimeMs = opts.movetimeMs ?? 1500;
    const multiPv = opts.multiPv ?? 2;

    return new Promise<EvalResult>((resolve, reject) => {
      // Replace any waiting job so we ALWAYS analyze the latest FEN cleanly
      if (this.queuedJob) {
        this.queuedJob.reject(new Error('superseded'));
        this.queuedJob = null;
      }

      const job: PendingJob = { fen, depth, movetimeMs, multiPv, resolve, reject };
      this.queuedJob = job;

      if (this.activeJob && this.worker) {
        // Stop stale in-flight search immediately so the new FEN starts right away
        this.worker.postMessage('stop');
      } else {
        this.pumpNext();
      }
    }).catch((err) => {
      if (err instanceof Error && err.message === 'superseded') {
        throw err;
      }
      return evaluatePositionAsync(fen, 4);
    });
  }
}

const sharedAdminStockfish = new Stockfish4000Client();

/**
 * Real Stockfish 19 NNUE WASM (~4000 ELO) analysis — strictly for verified global administrators.
 * Runs off-thread in its own Web Worker and never loads for regular players.
 */
export function analyzeAdminStockfish4000(
  fen: string,
  options: WasmSearchOptions = {},
): Promise<EvalResult> {
  return sharedAdminStockfish.analyze(fen, options);
}
