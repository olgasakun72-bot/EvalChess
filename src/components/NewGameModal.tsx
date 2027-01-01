import { useState } from 'react';
import type { GameMode } from '../lib/types';

interface NewGameModalProps {
  onClose: () => void;
  onCreate: (settings: GameSettings) => void;
  error?: string;
}

export type BotLevel = 'easy' | 'medium' | 'hard';
export type TimeControl = '1+0' | '3+2' | '5+0' | '10+5';
export type PlayerColor = 'white' | 'black' | 'random';
export type Opponent = 'friend' | 'bot';

export interface GameSettings {
  mode: GameMode;
  opponent: Opponent;
  botLevel: BotLevel;
  timeControl: TimeControl;
  color: PlayerColor;
}

export default function NewGameModal({ onClose, onCreate, error }: NewGameModalProps) {
  const [mode, setMode] = useState<GameMode>('1v1');
  const [opponent, setOpponent] = useState<Opponent>('bot');
  const [botLevel, setBotLevel] = useState<BotLevel>('medium');
  const [timeControl, setTimeControl] = useState<TimeControl>('10+5');
  const [color, setColor] = useState<PlayerColor>('white');

  function handleCreate() {
    onCreate({ mode, opponent, botLevel, timeControl, color });
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Новая партия</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>

        <div className="modal__body">
          {/* Mode */}
          <label style={labelStyle}>Режим игры</label>
          <div style={btnGroupStyle}>
            <button
              className={`btn btn--sm ${mode === '1v1' ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setMode('1v1')}
            >
              ♟ 1 × 1 Классика
            </button>
            <button
              className={`btn btn--sm ${mode === '2v2' ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setMode('2v2')}
            >
              ⚔️ 2 × 2 Командная
            </button>
          </div>

          {/* Opponent */}
          <label style={labelStyle}>Противник</label>
          <div style={btnGroupStyle}>
            <button
              className={`btn btn--sm ${opponent === 'bot' ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setOpponent('bot')}
            >
              🤖 Играть с ботом
            </button>
            <button
              className={`btn btn--sm ${opponent === 'friend' ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setOpponent('friend')}
            >
              👥 С другом по ссылке
            </button>
          </div>

          {/* Bot level (only if bot) */}
          {opponent === 'bot' && (
            <>
              <label style={labelStyle}>Уровень бота (Stockfish)</label>
              <div style={btnGroupStyle}>
                {(['easy', 'medium', 'hard'] as BotLevel[]).map(l => (
                  <button
                    key={l}
                    className={`btn btn--sm ${botLevel === l ? 'btn--primary' : 'btn--secondary'}`}
                    onClick={() => setBotLevel(l)}
                  >
                    {l === 'easy' ? '🟢 Лёгкий' : l === 'medium' ? '🟡 Средний' : '🔴 Сложный'}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Time control */}
          <label style={labelStyle}>Контроль времени</label>
          <div style={btnGroupStyle}>
            {([
              { v: '1+0', l: '🚀 Пуля 1+0' },
              { v: '3+2', l: '⚡ Блиц 3+2' },
              { v: '5+0', l: '⚡ Блиц 5+0' },
              { v: '10+5', l: '🕐 Рапид 10+5' },
            ] as { v: TimeControl; l: string }[]).map(tc => (
              <button
                key={tc.v}
                className={`btn btn--sm ${timeControl === tc.v ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setTimeControl(tc.v)}
              >
                {tc.l}
              </button>
            ))}
          </div>

          {/* Color */}
          <label style={labelStyle}>Цвет фигур</label>
          <div style={btnGroupStyle}>
            {([
              { v: 'white', l: '⬜ Белые' },
              { v: 'black', l: '⬛ Чёрные' },
              { v: 'random', l: '🎲 Случайно' },
            ] as { v: PlayerColor; l: string }[]).map(c => (
              <button
                key={c.v}
                className={`btn btn--sm ${color === c.v ? 'btn--primary' : 'btn--secondary'}`}
                onClick={() => setColor(c.v)}
              >
                {c.l}
              </button>
            ))}
          </div>
        </div>

        {error && <div className="modal__error" role="alert">{error}</div>}
        <div className="modal__footer">
          <button className="btn btn--secondary" onClick={onClose}>Отмена</button>
          <button className="btn btn--primary" onClick={handleCreate}>Создать партию</button>
        </div>
      </div>
    </div>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: 13,
  fontWeight: 600,
  color: '#6B7280',
  marginBottom: 6,
  marginTop: 12,
};

const btnGroupStyle: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  flexWrap: 'wrap',
};
