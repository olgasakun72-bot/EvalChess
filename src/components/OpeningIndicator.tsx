import type { Chess } from 'chess.js';
import { identifyOpening } from '../lib/openings';

interface OpeningIndicatorProps {
  game: Chess;
  compact?: boolean;
}

/** Shows the opening/gambit family inferred from the actual move prefix. */
export default function OpeningIndicator({ game, compact = false }: OpeningIndicatorProps) {
  const opening = identifyOpening(game);
  const title = opening?.name || 'Начальная позиция';
  const subtitle = opening
    ? `${opening.kind === 'gambit' ? 'Гамбит' : 'Дебют'}${opening.eco ? ` · ${opening.eco}` : ''}${opening.specific ? '' : ' · по первым ходам'}`
    : 'Определится после первых ходов';

  return (
    <div className={`opening-indicator ${opening ? 'opening-indicator--detected' : ''} ${compact ? 'opening-indicator--compact' : ''}`}>
      <div className="opening-indicator__icon" aria-hidden="true">♞</div>
      <div className="opening-indicator__copy" key={opening?.id || 'initial'} aria-live="polite" aria-atomic="true">
        <span className="opening-indicator__eyebrow">Теория начала партии</span>
        <strong className="opening-indicator__title">{title}</strong>
        <span className="opening-indicator__subtitle">{subtitle}</span>
        {opening?.line && <span className="opening-indicator__line">{opening.line}</span>}
      </div>
    </div>
  );
}
