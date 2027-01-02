import { formatEval, evalToPercent } from '../lib/evaluation';
import SvgIcon from './SvgIcon';
import type { EvalState } from '../lib/types';

export interface AdminAutoMoveControls {
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  minSec: number;
  maxSec: number;
  /** Remaining seconds while thinking before executing the auto-move, or null when idle */
  countdownSec: number | null;
  /** Optional quick button to play immediately instead of waiting for countdown */
  onPlayNow?: () => void;
}

interface EvalBarProps {
  eval: EvalState | null;
  /** Enabled for History/Replay and for a verified global administrator. */
  showBestMove?: boolean;
  /** Marks the automatic admin live hint in the eval bar. */
  autoHint?: boolean;
  /** Indicates live Ctrl-calculation preview evaluation */
  isCalcPreview?: boolean;
  /** Strictly admin-only auto-move toggle shown inside hints (undefined for regular players!) */
  adminAutoMove?: AdminAutoMoveControls;
}

export default function EvalSection({
  eval: evalState,
  showBestMove = false,
  autoHint = false,
  isCalcPreview = false,
  adminAutoMove,
}: EvalBarProps) {
  if (!evalState) {
    return (
      <div className="eval-section">
        <div className="eval-section__header">
          <span className="eval-section__label">Преимущество</span>
        </div>
        <div className="eval-bar">
          <div className="eval-bar__white" style={{ width: '50%' }} />
          <div className="eval-bar__mid" />
        </div>
        <div className="eval-section__pending">Анализ позиции…</div>
        {adminAutoMove && (
          <div className="eval-section__admin-auto">
            <label className="eval-section__auto-toggle">
              <input
                type="checkbox"
                checked={adminAutoMove.enabled}
                onChange={e => adminAutoMove.onToggle(e.target.checked)}
              />
              <span>Авто-ходы ({adminAutoMove.minSec}–{adminAutoMove.maxSec}с)</span>
            </label>
            {adminAutoMove.enabled && adminAutoMove.countdownSec !== null && (
              <span className="eval-section__auto-countdown">
                Ход через {adminAutoMove.countdownSec}с…
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  const pct = evalToPercent(evalState.score, evalState.mate);
  const whitePct = Math.round(pct);
  const blackPct = 100 - whitePct;
  const formatted = formatEval(evalState.score, evalState.mate);

  let advantage: 'white' | 'black' | 'equal' = 'equal';
  if (evalState.mate !== null) {
    advantage = (evalState.mate === 0 ? evalState.score >= 0 : evalState.mate > 0) ? 'white' : 'black';
  } else if (whitePct >= 55) {
    advantage = 'white';
  } else if (blackPct >= 55) {
    advantage = 'black';
  }

  const advantageLabel =
    advantage === 'white'
      ? 'Перевес белых'
      : advantage === 'black'
        ? 'Перевес чёрных'
        : 'Равная позиция';

  const advantageIcon =
    advantage === 'white'
      ? 'king-white'
      : advantage === 'black'
        ? 'king-black'
        : 'balance';

  return (
    <div className={`eval-section ${isCalcPreview ? 'eval-section--calc' : ''}`}>
      <div className="eval-section__header">
        <span className={`eval-advantage eval-advantage--${advantage}`}>
          <SvgIcon name={isCalcPreview ? 'calc' : advantageIcon} size={15} />
          <span>{isCalcPreview ? `Расчёт: ${advantageLabel}` : advantageLabel}</span>
        </span>
        <span className={`eval-section__value eval-section__value--${advantage}`}>
          {formatted}
        </span>
      </div>

      <div className="eval-bar__sides">
        <span className={advantage === 'white' ? 'eval-bar__side eval-bar__side--lead' : 'eval-bar__side'}>
          <SvgIcon name="king-white" size={13} /> Белые {whitePct}%
        </span>
        <span className={advantage === 'black' ? 'eval-bar__side eval-bar__side--lead' : 'eval-bar__side'}>
          {blackPct}% Чёрные <SvgIcon name="king-black" size={13} />
        </span>
      </div>

      <div
        className="eval-bar"
        title={`Белые: ${whitePct}%, Чёрные: ${blackPct}% (${formatted})`}
      >
        <div className="eval-bar__white" style={{ width: `${pct}%` }} />
        <div className="eval-bar__mid" />
      </div>

      {showBestMove && (
        <div className="eval-section__best">
          <span>Лучший ход{autoHint ? ' · 4000 ELO' : ''}:</span>
          <span className="eval-section__best-move">
            {evalState.bestMoveSan
              ? `${evalState.bestMoveSan} (${evalState.bestMove})`
              : evalState.bestMove || '—'}
          </span>
        </div>
      )}

      {adminAutoMove && (
        <div className="eval-section__admin-auto">
          <label className="eval-section__auto-toggle">
            <input
              type="checkbox"
              checked={adminAutoMove.enabled}
              onChange={e => adminAutoMove.onToggle(e.target.checked)}
            />
            <span>Авто-ходы ({adminAutoMove.minSec}–{adminAutoMove.maxSec}с)</span>
          </label>
          {adminAutoMove.enabled && adminAutoMove.countdownSec !== null && (
            <div className="eval-section__auto-status">
              <span className="eval-section__auto-countdown">
                Ход через {adminAutoMove.countdownSec}с…
              </span>
              {adminAutoMove.onPlayNow && (
                <button
                  type="button"
                  className="eval-section__auto-now"
                  onClick={adminAutoMove.onPlayNow}
                  title="Сделать ход немедленно"
                >
                  Сейчас
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
