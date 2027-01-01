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
          <div className="eval-bar__white" style={{ width: '50%' }} />
          <div className="eval-bar__mid" />
        </div>
        <div style={{ fontSize: 13, color: '#6B7280', marginTop: 10 }}>
          Анализ позиции…
        </div>
      </div>
    );
  }

  const pct = evalToPercent(evalState.score);
  const whitePct = Math.round(pct);
  const blackPct = 100 - whitePct;
  const formatted = formatEval(evalState.score, evalState.mate);

  let advantage: 'white' | 'black' | 'equal' = 'equal';
  if (evalState.mate !== null) {
    advantage = evalState.mate >= 0 ? 'white' : 'black';
  } else if (evalState.score >= 50) {
    advantage = 'white';
  } else if (evalState.score <= -50) {
    advantage = 'black';
  }

  const advantageLabel =
    advantage === 'white'
      ? '♔ Перевес белых'
      : advantage === 'black'
        ? '♚ Перевес чёрных'
        : '⚖ Равная позиция';

  return (
    <div className="eval-section">
      <div className="eval-section__header">
        <span className={`eval-advantage eval-advantage--${advantage}`}>
          {advantageLabel}
        </span>
        <span
          className="eval-section__value"
          style={{ color: advantage === 'black' ? '#1E232D' : advantage === 'white' ? '#16A34A' : '#6B7280' }}
        >
          {formatted}
        </span>
      </div>

      <div className="eval-bar__sides">
        <span className={advantage === 'white' ? 'eval-bar__side eval-bar__side--lead' : 'eval-bar__side'}>
          ♔ Белые {whitePct}%{advantage === 'white' ? ' →' : ''}
        </span>
        <span className={advantage === 'black' ? 'eval-bar__side eval-bar__side--lead' : 'eval-bar__side'}>
          {advantage === 'black' ? '← ' : ''}{blackPct}% Чёрные ♚
        </span>
      </div>

      <div
        className="eval-bar"
        title={`Белые: ${whitePct}%, Чёрные: ${blackPct}% (${formatted})`}
      >
        <div className="eval-bar__white" style={{ width: `${pct}%` }} />
        <div className="eval-bar__mid" />
      </div>

      <div className="eval-section__best">
        <span>Лучший ход:</span>
        <span className="eval-section__best-move">{evalState.bestMove || '—'}</span>
      </div>
    </div>
  );
}
