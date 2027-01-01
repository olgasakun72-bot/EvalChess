import { useState } from 'react';
import type { GameMode, SidePreference } from '../lib/types';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreate: (mode: GameMode, timeControl: string, nickname: string, preferredSide: SidePreference) => void;
  profileName: string;
  defaultSide?: SidePreference;
}

const SIDE_OPTIONS: { value: SidePreference; label: string; desc: string }[] = [
  { value: 'random', label: '🎲 Случайно', desc: 'Стороны выбираются случайно' },
  { value: 'w', label: '♔ Белые', desc: 'Вы ходите первым' },
  { value: 'b', label: '♚ Чёрные', desc: 'Соперник получает белые' },
];

export default function CreateRoomModal({
  onClose, onCreate, profileName, defaultSide = 'random',
}: CreateRoomModalProps) {
  const [mode, setMode] = useState<GameMode>('1v1');
  const [timeControl, setTimeControl] = useState('10+5');
  const [nickname, setNickname] = useState(profileName);
  const [preferredSide, setPreferredSide] = useState<SidePreference>(defaultSide);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Создать новую партию</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>
        <div className="modal__body">
          <label>Ваш ник (временный аккаунт по IP)</label>
          <input
            value={nickname}
            maxLength={24}
            onChange={e => setNickname(e.target.value)}
            placeholder="Введите имя"
          />

          <label>Режим игры</label>
          <select value={mode} onChange={e => setMode(e.target.value as GameMode)}>
            <option value="1v1">Классика 1×1</option>
            <option value="2v2">Дуэль на четверых 2×2</option>
          </select>

          <label>Выбор стороны</label>
          <div className="side-picker">
            {SIDE_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                className={`side-picker__btn ${preferredSide === opt.value ? 'side-picker__btn--active' : ''}`}
                onClick={() => setPreferredSide(opt.value)}
                title={opt.desc}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label>Контроль времени</label>
          <select value={timeControl} onChange={e => setTimeControl(e.target.value)}>
            <option value="5+0">5+0 (Блиц)</option>
            <option value="10+5">10+5 (Рапид)</option>
            <option value="15+10">15+10 (Рапид)</option>
            <option value="30+0">30+0 (Классика)</option>
          </select>

          <p className="modal__hint">
            {preferredSide === 'random'
              ? 'При создании стороны распределяются случайно (50/50), а соперник автоматически получит противоположный цвет.'
              : 'После создания вы получите новую ссылку. Пока соперник не зайдёт, в карточке будет «Ожидаем соперника».'}
          </p>
        </div>
        <div className="modal__footer">
          <button className="btn btn--secondary" onClick={onClose}>Отмена</button>
          <button
            className="btn btn--primary"
            onClick={() => onCreate(mode, timeControl, nickname.trim() || profileName, preferredSide)}
          >
            Создать
          </button>
        </div>
      </div>
    </div>
  );
}
