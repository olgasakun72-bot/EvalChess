import type { Player } from '../lib/types';
import CapturedPieces from './CapturedPieces';

interface PlayerCardProps {
  player: Player;
  isActive: boolean;
  timer: number;
  position: 'top' | 'bottom';
  captured?: string[];
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function PlayerCard({ player, isActive, timer, position, captured = [] }: PlayerCardProps) {
  const initials = player.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
  const isBlue = player.color === 'blue';

  return (
    <div className={`card player-card ${isActive ? 'player-card--active' : ''} ${position === 'bottom' ? 'player-card--bottom' : ''}`}>
      <div
        className={`player-card__avatar ${isBlue ? 'player-card__avatar--blue' : 'player-card__avatar--orange'}`}
      >
        {initials}
      </div>
      <div className="player-card__info">
        <div className="player-card__name">
          <span>{player.name}</span>
          <span className={`player-card__badge ${isBlue ? 'player-card__badge--blue' : 'player-card__badge--orange'}`}>
            {isBlue ? 'Синие' : 'Оранжевые'}
          </span>
        </div>
        <div className="player-card__rating">Рейтинг: {player.rating}</div>
        {captured.length > 0 && (
          <CapturedPieces pieces={captured} />
        )}
      </div>
      <div className={`player-card__timer ${isActive ? 'player-card__timer--active' : ''}`}>
        {formatTimer(timer)}
      </div>
    </div>
  );
}
