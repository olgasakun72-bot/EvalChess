import type { PieceColor, PieceType, Player } from '../lib/types';
import { BOT_PRESETS } from '../lib/elo';
import PieceSvg from './PieceSvg';
import SvgIcon from './SvgIcon';

interface TeamBarProps {
  /** 1 slot in 1v1, 2 slots in 2v2 (merged into ONE unified bar!) */
  slots: (Player | null)[];
  /** Which side this bar represents ('w' or 'b') */
  side: PieceColor;
  /** ID of the player whose turn it currently is */
  activePlayerId: string | null;
  /** Whether the game is actively playing */
  isPlaying: boolean;
  /** Unified side clock in seconds */
  timer: number;
  position: 'top' | 'bottom';
  /** ID of the current user (adds subtle ring accent on their avatar) */
  myPlayerId?: string | null;
  /** True while a bot on this side is thinking */
  isThinking?: boolean;
  /** Pieces captured BY this side (rendered as mini SVG pieces of opponent's color) */
  capturedPieces: PieceType[];
  /** Color of the captured pieces (opposite of `side`) */
  capturedColor: PieceColor;
  /** Positive material advantage for this side (e.g. +3), 0 if equal/behind */
  materialAdvantage?: number;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).map(n => n[0]).join('').slice(0, 2).toUpperCase() || '?';
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${minutes}:${secs.toString().padStart(2, '0')}`;
}

function resolveElo(player: Player | null): number | null {
  if (!player) return null;
  if (typeof player.elo === 'number' && Number.isFinite(player.elo)) {
    return Math.round(player.elo);
  }
  if (player.isBot && player.botDifficulty) {
    return BOT_PRESETS[player.botDifficulty]?.elo ?? null;
  }
  return null;
}

export default function PlayerCard({
  slots,
  side,
  activePlayerId,
  isPlaying,
  timer,
  position,
  myPlayerId,
  isThinking = false,
  capturedPieces,
  capturedColor,
  materialAdvantage = 0,
}: TeamBarProps) {
  const is2v2 = slots.length > 1;
  const sideHasTurn = Boolean(
    isPlaying && activePlayerId && slots.some(s => s && s.id === activePlayerId),
  );

  // Combined team ELO formatted right in the top-right corner: "1800/2000" (2v2) or "1800" (1v1)
  const teamEloText = is2v2
    ? slots.map(s => {
        const val = resolveElo(s);
        return val !== null ? String(val) : '—';
      }).join('/')
    : (() => {
        const val = resolveElo(slots[0] ?? null);
        return val !== null ? String(val) : '—';
      })();

  return (
    <div
      className={[
        'card',
        'team-bar',
        `team-bar--${position}`,
        is2v2 ? 'team-bar--2v2' : 'team-bar--1v1',
        sideHasTurn ? 'team-bar--active' : '',
      ].filter(Boolean).join(' ')}
    >
      {/* Top-right corner combined ELO (e.g. 1800/2000) */}
      <div className="team-bar__elo-corner" title="Рейтинг ELO">
        {teamEloText}
      </div>

      {/* Left: closely touching / overlapping team avatars; active mover scales UP and rises in z-index! */}
      <div className="team-bar__left">
        <div className={`team-bar__avatars ${is2v2 ? 'team-bar__avatars--pair' : ''}`}>
          {slots.map((slot, idx) => {
            if (!slot) {
              return (
                <div
                  key={`wait-${idx}`}
                  className="team-bar__avatar team-bar__avatar--waiting"
                  style={{ zIndex: 1 }}
                  title="Ожидаем игрока"
                  aria-label="Ожидаем игрока"
                >
                  ?
                </div>
              );
            }

            const isMover = Boolean(isPlaying && activePlayerId === slot.id);
            const isMe = Boolean(myPlayerId && slot.id === myPlayerId);
            const isOffline = !slot.connected && !slot.isBot;

            return (
              <div
                key={slot.id}
                className={[
                  'team-bar__avatar',
                  isMover ? 'team-bar__avatar--active' : (is2v2 && sideHasTurn ? 'team-bar__avatar--resting' : ''),
                  isMe ? 'team-bar__avatar--me' : '',
                  isOffline ? 'team-bar__avatar--offline' : '',
                ].filter(Boolean).join(' ')}
                style={{
                  background: slot.color || '#6B7280',
                  zIndex: isMover ? 12 : (idx === 0 ? 4 : 3),
                }}
                title={slot.name}
                aria-label={slot.name}
              >
                {slot.isBot ? <SvgIcon name="bot" size={isMover ? 24 : 20} /> : initials(slot.name)}
                {isMover && <span className="team-bar__turn-dot" aria-hidden="true" />}
              </div>
            );
          })}
        </div>

        {/* Middle: Side color pill + Captured pieces row (NO nicknames during active play!) */}
        <div className="team-bar__center">
          <div className="team-bar__status-row">
            <span className={`team-bar__side-dot team-bar__side-dot--${side}`} aria-hidden="true" />
            <span className="team-bar__side-label">
              {side === 'w' ? 'Белые' : 'Чёрные'}
            </span>
            {isThinking && (
              <span className="team-bar__thinking-dots" aria-label="Обдумывает ход">
                <span />
                <span />
                <span />
              </span>
            )}
          </div>

          <div className="team-bar__captured" aria-label="Съеденные фигуры">
            {capturedPieces.length > 0 ? (
              <>
                <div className="team-bar__captured-list">
                  {capturedPieces.map((type, idx) => (
                    <span
                      key={`${type}-${idx}`}
                      className={`team-bar__captured-piece ${
                        idx > 0 && capturedPieces[idx - 1] === type ? 'team-bar__captured-piece--grouped' : ''
                      }`}
                    >
                      <PieceSvg color={capturedColor} type={type} className="team-bar__captured-svg" />
                    </span>
                  ))}
                </div>
                {materialAdvantage > 0 && (
                  <span className="team-bar__material">+{materialAdvantage}</span>
                )}
              </>
            ) : (
              <span className="team-bar__captured-empty">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Right: Unified side timer aligned cleanly under the top-right ELO badge */}
      <div className="team-bar__right">
        <div className={`team-bar__timer ${sideHasTurn ? 'team-bar__timer--active' : ''}`}>
          {formatTimer(timer)}
        </div>
      </div>
    </div>
  );
}
