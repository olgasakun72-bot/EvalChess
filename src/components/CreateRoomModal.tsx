import { useState } from 'react';
import type { GameMode } from '../lib/types';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreate: (mode: GameMode, timeControl: string, nickname: string) => void;
  profileName: string;
}

export default function CreateRoomModal({ onClose, onCreate, profileName }: CreateRoomModalProps) {
  const [mode, setMode] = useState<GameMode>('1v1');
  const [timeControl, setTimeControl] = useState('10+5');
  const [nickname, setNickname] = useState(profileName);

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

          <label>Контроль времени</label>
          <select value={timeControl} onChange={e => setTimeControl(e.target.value)}>
            <option value="5+0">5+0 (Блиц)</option>
            <option value="10+5">10+5 (Рапид)</option>
            <option value="15+10">15+10 (Рапид)</option>
            <option value="30+0">30+0 (Классика)</option>
          </select>

          <p className="modal__hint">
            После создания вы получите новую ссылку. Пока соперник не зайдёт,
            в карточке будет «Ожидаем соперника».
          </p>
        </div>
        <div className="modal__footer">
          <button className="btn btn--secondary" onClick={onClose}>Отмена</button>
          <button
            className="btn btn--primary"
            onClick={() => onCreate(mode, timeControl, nickname.trim() || profileName)}
          >
            Создать
          </button>
        </div>
      </div>
    </div>
  );
}
