import type { Player } from '../lib/types';
import CapturedPieces from './CapturedPieces';

interface PlayerCardProps {
  player: Player;
  isActive: boolean;
  timer: number;
  position: 'top' | 'bottom';
  captured?: string[];
  materialDiff?: number;
  isMe?: boolean;
  teamLabel?: string;
  seatLabel?: string;
  displayName?: string;
  tone?: 'orange' | 'blue';
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export default function PlayerCard({
  player, isActive, timer, position, captured = [], materialDiff = 0,
  isMe = false, teamLabel, seatLabel, displayName, tone: toneProp,
}: PlayerCardProps) {
  const initials = player.name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';
  const tone = toneProp || (position === 'bottom' ? 'orange' : 'blue');
  const label = teamLabel || (player.side === 'w' ? 'Оранжевые' : player.side === 'b' ? 'Синие' : 'Ожидание');
  const name = displayName || (isMe ? 'Вы' : player.name);

  return (
    <div className={`card player-card ${isActive ? 'player-card--active' : ''} ${position === 'bottom' ? 'player-card--bottom' : ''}`}>
      <div className={`player-card__avatar player-card__avatar--${tone}`}>
        {initials}
      </div>
      <div className="player-card__info">
        <div className="player-card__name">
          <span className="player-card__name-text" title={player.name}>{name} <span className="player-card__dot" aria-hidden="true">•</span> </span>
          <span className={`player-card__badge player-card__badge--${tone}`}>{label}</span>
          {seatLabel && <span className="player-card__seat">{seatLabel}</span>}
        </div>
        <div className="player-card__rating">
          {player.name !== name ? `${player.name} · ` : ''}{typeof player.rating === 'number' ? `Рейтинг: ${player.rating}` : player.connected ? 'Онлайн' : 'Отключён'}
        </div>
        <CapturedPieces pieces={captured} materialDiff={materialDiff} />
      </div>
      <div className={`player-card__timer ${isActive ? 'player-card__timer--active' : ''}`}>
        {formatTimer(timer)}
      </div>
    </div>
  );
}
