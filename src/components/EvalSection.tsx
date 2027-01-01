import { formatEval, evalToPercent } from '../lib/evaluation';
import type { EvalState } from '../lib/types';

interface EvalBarProps {
  eval: EvalState | null;
}

export default function EvalSection({ eval: evalState }: EvalBarProps) {
  if (!evalState) {
    return (
      <div className="eval-section">
        <div className="eval-section__header">
          <span className="eval-section__label">Оценка позиции</span>
        </div>
        <div className="eval-bar">
          <div className="eval-bar__fill" style={{ width: '50%' }} />
        </div>
        <div style={{ fontSize: 13, color: '#6B7280', marginTop: 10 }}>
          Stockfish анализирует…
        </div>
      </div>
    );
  }

  const pct = evalToPercent(evalState.score);
  const formatted = formatEval(evalState.score, evalState.mate);

  return (
    <div className="eval-section">
      <div className="eval-section__header">
        <span className="eval-section__label">Оценка позиции</span>
        <span className="eval-section__value" style={{ color: evalState.score >= 0 ? '#1A1D23' : '#6B7280' }}>
          {formatted}
        </span>
      </div>
      <div className="eval-bar">
        <div className="eval-bar__fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="eval-section__best">
        <span>Лучший ход:</span>
        <span className="eval-section__best-move">{evalState.bestMove}</span>
      </div>
      <div className="eval-section__accuracy">
        <div className="eval-section__acc-item">
          <div className="eval-section__acc-label">Глубина</div>
          <div className="eval-section__acc-value">{evalState.depth}</div>
        </div>
        <div className="eval-section__acc-item">
          <div className="eval-section__acc-label">Точность</div>
          <div className="eval-section__acc-value">{Math.max(0, 100 - Math.abs(evalState.score) / 10).toFixed(0)}%</div>
        </div>
      </div>
    </div>
  );
}
