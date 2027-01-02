import type { Player } from '../lib/types';
import { BOT_PRESETS } from '../lib/elo';
import SvgIcon from './SvgIcon';
import CapturedPieces from './CapturedPieces';

interface PlayerCardProps {
  player: Player | null;
  isActive: boolean;
  timer: number;
  position: 'top' | 'bottom';
  /** Shown when the seat has no player yet */
  waitingText?: string;
  isMe?: boolean;
  isThinking?: boolean;
  /** Pieces captured by this player's team and the material advantage. */
  captured?: string[];
  materialDiff?: number;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';
}

function formatTimer(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

export default function PlayerCard({
  player,
  isActive,
  timer,
  waitingText = 'Ожидаем соперника…',
  isMe = false,
  isThinking = false,
  captured = [],
  materialDiff = 0,
}: PlayerCardProps) {
  if (!player) {
    return (
      <div className="card player-card player-card--waiting">
        <div className="player-card__avatar player-card__avatar--waiting">?</div>
        <div className="player-card__info">
          <div className="player-card__name">{waitingText}</div>
          <div className="player-card__rating">Отправьте ссылку другу или выберите бота</div>
        </div>
        <div className="player-card__timer">{formatTimer(timer)}</div>
      </div>
    );
  }

  const sideLabel = player.side === 'w' ? 'Белые' : player.side === 'b' ? 'Чёрные' : 'Без цвета';
  const seatLabel = player.seat > 0 ? ` · ${player.seat + 1}-й ход` : '';
  const botPreset = player.isBot && player.botDifficulty ? BOT_PRESETS[player.botDifficulty] : null;
  const eloVal = typeof player.elo === 'number' ? player.elo : botPreset?.elo;

  return (
    <div className={`card player-card ${isActive ? 'player-card--active' : ''}`}>
      <div
        className="player-card__avatar"
        style={{ background: player.color || '#6B7280' }}
      >
        {player.isBot ? <SvgIcon name="bot" size={24} /> : initials(player.name)}
      </div>
      <div className="player-card__info">
        <div className="player-card__name">
          <span className="player-card__name-text">{player.name}</span>
          {isMe && <span className="player-card__badge player-card__badge--me">Вы</span>}
          {player.isAdmin && <span className="player-card__badge player-card__badge--admin">Админ</span>}
          {player.isBot && (
            <span className="player-card__badge player-card__badge--bot">
              {botPreset ? `Бот · ${botPreset.label}` : 'Бот'}
            </span>
          )}
        </div>
        <div className="player-card__rating">
          {sideLabel}{seatLabel}
          {typeof eloVal === 'number' && <span className="player-card__elo"> · ELO {eloVal}</span>}
          {isThinking && (
            <span className="player-card__thinking"> · обдумывает ход…</span>
          )}
          {!player.connected && !player.isBot && ' · не в сети'}
        </div>
        <CapturedPieces pieces={captured} materialDiff={materialDiff} />
      </div>
      <div className={`player-card__timer ${isActive ? 'player-card__timer--active' : ''}`}>
        {formatTimer(timer)}
      </div>
    </div>
  );
}
