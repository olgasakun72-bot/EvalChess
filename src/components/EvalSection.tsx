import { formatEval, evalToPercent } from '../lib/evaluation';
import type { EvalState } from '../lib/types';

interface EvalSectionProps {
  eval: EvalState | null;
  accuracy?: number;
}

export default function EvalSection({ eval: evalState, accuracy }: EvalSectionProps) {
  if (!evalState) {
    return (
      <div className="eval-section">
        <div className="eval-section__header"><span className="eval-section__label">Оценка позиции</span></div>
        <div className="eval-bar"><div className="eval-bar__fill" style={{ width: '50%' }} /></div>
        <div className="eval-section__loading">Анализ позиции…</div>
      </div>
    );
  }

  const pct = evalToPercent(evalState.score);
  return (
    <div className="eval-section">
      <div className="eval-section__header">
        <span className="eval-section__label">Оценка позиции</span>
        <span key={`${evalState.score}-${evalState.mate ?? 'cp'}`} className="eval-section__value">{formatEval(evalState.score, evalState.mate)}</span>
      </div>
      <div className="eval-bar" title="Белые — слева, чёрные — справа">
        <div className="eval-bar__fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="eval-section__best">
        <span>Лучший ход:</span>
        <span className="eval-section__best-move">{evalState.bestMove || '—'}</span>
      </div>
      <div className="eval-section__accuracy">
        <div className="eval-section__acc-item">
          <div className="eval-section__acc-label">Глубина</div>
          <div className="eval-section__acc-value">{evalState.depth || '—'}</div>
        </div>
        <div className="eval-section__acc-item">
          <div className="player-card__rating">{accuracy === undefined ? 'Точность' : 'Точность'}</div>
          <div className="eval-section__acc-value">{accuracy === undefined ? '—' : `${accuracy}%`}</div>
        </div>
        <div className="eval-section__acc-item">
          <div className="eval-section__acc-label">Движок</div>
          <div className="eval-section__acc-value">{evalState.loading ? '…' : evalState.engine === false ? 'fallback' : 'Stockfish'}</div>
        </div>
      </div>
    </div>
  );
}
