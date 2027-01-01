import type { Player } from '../lib/types';

interface PlayerCardProps {
  player: Player;
  isActive: boolean;
  timer: number;
  position: 'top' | 'bottom';
}

export default function PlayerCard({ player, isActive, timer, position }: PlayerCardProps) {
  const colorClass = player.color === 'blue' ? 'blue' : player.color === 'orange' ? 'orange' : 'neutral';
  const initials = player.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  const minutes = Math.floor(timer / 60);
  const seconds = timer % 60;
  const timerStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;

  return (
    <div className={`card player-card ${isActive ? 'player-card--active' : ''}`}>
      <div className={`player-card__avatar player-card__avatar--${colorClass}`}>
        {initials}
      </div>
      <div className="player-card__info">
        <div className="player-card__name">
          {player.name}
          {player.team > 0 && (
            <span className={`player-card__badge player-card__badge--${player.color}`}>
              {player.color === 'blue' ? 'Синие' : 'Оранжевые'}
            </span>
          )}
        </div>
        <div className="player-card__rating">Рейтинг: {player.rating}</div>
      </div>
      <div className={`player-card__timer ${isActive ? 'player-card__timer--active' : ''}`}>
        {timerStr}
      </div>
    </div>
  );
}
