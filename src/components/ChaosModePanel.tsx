import type { RoomState } from '../lib/types';
import type { ChaosAction, ChaosRoomState } from '../lib/chaos';

interface ChaosModePanelProps {
  room: RoomState;
  now: number;
  onAction: (action: ChaosAction) => void;
}

const PIECE_NAMES = {
  p: 'пешку',
  n: 'коня',
  b: 'слона',
  r: 'ладью',
  q: 'ферзя',
  k: 'короля',
} as const;

function handicapLabel(chaos: ChaosRoomState, preserveCurrentGame = false): string {
  if ((!chaos.enabled && !preserveCurrentGame) || chaos.handicap === 'none') return 'Фора: нет';
  const prefix = !chaos.enabled && preserveCurrentGame ? 'Текущая партия: ' : 'Фора: ';
  if (chaos.handicap === 'time') {
    return `${prefix}белые ${chaos.whiteMinutes} мин · чёрные ${chaos.blackMinutes} мин`;
  }
  const color = chaos.removedColor === 'w' ? 'белую' : 'чёрную';
  return `${prefix}убрана ${color} ${PIECE_NAMES[chaos.removedType]}${chaos.removedSquare ? ` (${chaos.removedSquare})` : ''}`;
}

export default function ChaosModePanel({ room, now, onAction }: ChaosModePanelProps) {
  const chaos = room.chaos;
  if (!chaos) return null;

  const me = room.players.find(player => player.id === room.myPlayerId);
  const accepted = Boolean(me && chaos.acceptedBy.includes(me.id));
  const humans = room.players.filter(player => !player.isBot);
  const allAccepted = humans.every(player => chaos.acceptedBy.includes(player.id));
  const active = chaos.active;
  const flipActive = Boolean(chaos.enabled && active.flipUntil && now < active.flipUntil);
  const fogActive = Boolean(chaos.enabled && active.fogUntilMove != null && room.moves.length < active.fogUntilMove);
  const invertActive = Boolean(chaos.enabled && active.invertUntilMove != null && room.moves.length < active.invertUntilMove);
  const shakeActive = Boolean(chaos.enabled && active.shakeUntil && now < active.shakeUntil);
  const remaining = active.flipUntil ? Math.max(0, Math.ceil((active.flipUntil - now) / 1000)) : 0;

  return (
    <section className={`chaos-panel ${chaos.enabled ? '' : 'chaos-panel--off'}`} aria-label="Шахматный хаос">
      <div className="chaos-panel__header">
        <div>
          <span className="chaos-panel__eyebrow">Chaos Mode</span>
          <h4>Шахматный хаос</h4>
        </div>
        <span className={`chaos-panel__status ${chaos.enabled ? 'is-on' : ''}`}>
          {chaos.enabled ? 'ВКЛЮЧЁН' : 'СТАНДАРТ'}
        </span>
      </div>

      <p className="chaos-panel__description">
        Приватный фановый режим. Все модификаторы видны участникам; авторитетные ходы сервера не изменяются.
      </p>

      {chaos.enabled && !accepted && (
        <div className="chaos-panel__consent">
          <strong>Подтвердите условия</strong>
          <span>{handicapLabel(chaos, room.moves.length > 0)}</span>
          <button type="button" className="btn btn--sm btn--primary" onClick={() => onAction('accept')}>
            Принять условия
          </button>
        </div>
      )}
      {chaos.enabled && accepted && !allAccepted && (
        <div className="chaos-panel__consent" role="status">
          <strong>Ожидаем согласия соперника</strong>
          <span>Эффекты включатся после подтверждения всех участников.</span>
        </div>
      )}

      {chaos.enabled && allAccepted && (
        <div className="chaos-panel__actions">
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction('flip')}>
            Переворот · 10 сек
          </button>
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction('fog')}>
            Туман войны · 1 ход
          </button>
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction('shake')}>
            Покачать доску
          </button>
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction('invert')}>
            Инверсия · 1 ход
          </button>
          <button type="button" className="btn btn--sm btn--secondary" onClick={() => onAction('sound')}>
            Звук для веселья
          </button>
        </div>
      )}

      {(flipActive || fogActive || invertActive || shakeActive) && (
        <div className="chaos-panel__active" aria-live="polite">
          <span>Активные модификаторы:</span>
          {flipActive && <strong>Переворот · {remaining} сек</strong>}
          {fogActive && <strong>Туман войны</strong>}
          {invertActive && <strong>Инверсия клеток</strong>}
          {shakeActive && <strong>Покачивание</strong>}
        </div>
      )}

      <div className="chaos-panel__footer">
        <span>{handicapLabel(chaos, room.moves.length > 0)}</span>
        <button type="button" className="btn btn--sm btn--ghost" onClick={() => onAction('reset')}>
          Вернуть стандартные настройки
        </button>
      </div>
      {chaos.handicap !== 'none' && (chaos.enabled || room.moves.length > 0) && (
        <p className="chaos-panel__note">
          {chaos.enabled
            ? 'Фора применяется при создании или реванше по согласию; текущая партия не перезаписывается.'
            : 'Режим эффектов выключен, но фора уже начатой партии сохранена для честного продолжения.'}
        </p>
      )}
    </section>
  );
}
