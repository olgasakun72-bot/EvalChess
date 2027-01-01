import { chooseBotMove, type BotMoveChoice } from './stockfish';
import type { BotDifficulty } from './types';

interface WorkerRequest {
  id: number;
  fen: string;
  difficulty: BotDifficulty;
}

interface WorkerResponse {
  id: number;
  move: BotMoveChoice | null;
}

self.addEventListener('message', (ev: MessageEvent<WorkerRequest>) => {
  const { id, fen, difficulty } = ev.data;
  try {
    const mv = chooseBotMove(fen, difficulty);
    const move: BotMoveChoice | null = mv
      ? { from: mv.from, to: mv.to, promotion: mv.promotion, san: mv.san }
      : null;
    const resp: WorkerResponse = { id, move };
    self.postMessage(resp);
  } catch {
    const resp: WorkerResponse = { id, move: null };
    self.postMessage(resp);
  }
});
