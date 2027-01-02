import { chooseBotMove, evaluatePositionWithBestMove, type BotMoveChoice, type EvalResult } from './stockfish';
import { evaluatePlayedMove } from './evaluation';
import type { BotDifficulty, MoveClassification } from './types';

type WorkerRequest =
  | { id: number; kind?: 'bot'; fen: string; difficulty: BotDifficulty }
  | { id: number; kind: 'eval_pos'; fen: string; depth?: number }
  | { id: number; kind: 'eval_move'; fenBefore: string; from: string; to: string; promotion?: string };

export interface EvalMoveWorkerPayload {
  classification: MoveClassification;
  cpLoss: number;
  evalAfterWhite: number;
  mateAfter: number | null;
  bestMoveBefore: string;
  bestMoveBeforeSan: string;
}

type WorkerResponse =
  | { id: number; kind: 'bot'; move: BotMoveChoice | null }
  | { id: number; kind: 'eval_pos'; result: EvalResult | null }
  | { id: number; kind: 'eval_move'; result: EvalMoveWorkerPayload | null };

self.addEventListener('message', (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  try {
    if (req.kind === 'eval_pos') {
      const result = evaluatePositionWithBestMove(req.fen, req.depth ?? 2);
      const resp: WorkerResponse = { id: req.id, kind: 'eval_pos', result };
      self.postMessage(resp);
      return;
    }
    if (req.kind === 'eval_move') {
      const result = evaluatePlayedMove(req.fenBefore, req.from, req.to, req.promotion);
      const resp: WorkerResponse = { id: req.id, kind: 'eval_move', result };
      self.postMessage(resp);
      return;
    }
    const mv = chooseBotMove(req.fen, req.difficulty);
    const move: BotMoveChoice | null = mv
      ? { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san }
      : null;
    const resp: WorkerResponse = { id: req.id, kind: 'bot', move };
    self.postMessage(resp);
  } catch {
    if (req.kind === 'eval_pos') {
      self.postMessage({ id: req.id, kind: 'eval_pos', result: null });
    } else if (req.kind === 'eval_move') {
      self.postMessage({ id: req.id, kind: 'eval_move', result: null });
    } else {
      self.postMessage({ id: req.id, kind: 'bot', move: null });
    }
  }
});
