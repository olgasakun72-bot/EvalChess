import type { Player, PieceColor } from '../lib/types';

interface TeamManagerProps {
  players: Player[];
  isAdmin: boolean;
  onAssign: (assignments: { playerId: string; side: PieceColor; seat: number }[]) => void;
}

const SLOTS: { key: string; side: PieceColor; seat: number; label: string }[] = [
  { key: 'w:0', side: 'w', seat: 0, label: '♔ Белые · 1-й' },
  { key: 'w:1', side: 'w', seat: 1, label: '♔ Белые · 2-й' },
  { key: 'b:0', side: 'b', seat: 0, label: '♚ Чёрные · 1-й' },
  { key: 'b:1', side: 'b', seat: 1, label: '♚ Чёрные · 2-й' },
];

function slotLabel(side: PieceColor | null, seat: number): string {
  const found = SLOTS.find(s => s.side === side && s.seat === seat);
  return found ? found.label : 'Не назначен';
}

/** 2x2 team roster: admin can assign any player to any team/color/seat; others view read-only. */
export default function TeamManager({ players, isAdmin, onAssign }: TeamManagerProps) {
  if (players.length === 0) return null;

  const changeSlot = (playerId: string, side: PieceColor, seat: number) => {
    const me = players.find(x => x.id === playerId);
    if (!me) return;
    const target = players.find(p => p.side === side && p.seat === seat && p.id !== playerId);
    const next = players.map(p => {
      if (p.id === playerId) return { playerId: p.id, side, seat };
      if (target && p.id === target.id) {
        return { playerId: p.id, side: me.side || 'w', seat: me.seat };
      }
      return { playerId: p.id, side: p.side || 'w', seat: p.seat };
    });
    onAssign(next);
  };

  // Swap whole teams: whites <-> blacks (keeping seat)
  const swapTeams = () => {
    onAssign(players.map(p => ({
      playerId: p.id,
      side: p.side === 'w' ? 'b' : 'w',
      seat: p.seat,
    })));
  };

  return (
    <div className="team-manager">
      <div className="team-manager__header">
        <span className="team-manager__title">
          {isAdmin ? `Команды 2×2 (админ · ${players.length}/4)` : `Команды 2×2 (${players.length}/4)`}
        </span>
        {isAdmin && (
          <button className="btn btn--sm btn--secondary" onClick={swapTeams}>
            ⇄ Поменять цвета
          </button>
        )}
      </div>
      {players.map(p => (
        <div key={p.id} className="team-manager__row">
          <span className="team-manager__name">
            <span className="team-manager__dot" style={{ background: p.color || '#6B7280' }} />
            {p.name}
            {p.isAdmin && <span className="player-card__badge player-card__badge--admin">Админ</span>}
          </span>
          {isAdmin ? (
            <select
              value={`${p.side || 'w'}:${p.seat}`}
              onChange={e => {
                const [side, seatStr] = e.target.value.split(':');
                changeSlot(p.id, side as PieceColor, Number(seatStr));
              }}
              aria-label={`Команда и цвет игрока ${p.name}`}
            >
              {SLOTS.map(s => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          ) : (
            <span className="team-manager__slot">{slotLabel(p.side, p.seat)}</span>
          )}
        </div>
      ))}
      <div className="team-manager__hint">
        Порядок ходов: Белые 1 → Чёрные 1 → Белые 2 → Чёрные 2
      </div>
    </div>
  );
}
