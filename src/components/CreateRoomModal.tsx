import { useState } from 'react';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreate: (mode: '1v1' | '2v2', playerName: string, timeControl: string) => void;
}

export default function CreateRoomModal({ onClose, onCreate }: CreateRoomModalProps) {
  const [mode, setMode] = useState<'1v1' | '2v2'>('2v2');
  const [playerName, setPlayerName] = useState('Игрок');
  const [timeControl, setTimeControl] = useState('10+5');

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Создать комнату</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>
        <div className="modal__body">
          <label>Ваше имя</label>
          <input 
            value={playerName} 
            onChange={e => setPlayerName(e.target.value)} 
            placeholder="Введите имя"
          />
          
          <label>Режим игры</label>
          <select value={mode} onChange={e => setMode(e.target.value as any)}>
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
        </div>
        <div className="modal__footer">
          <button className="btn btn--secondary" onClick={onClose}>Отмена</button>
          <button className="btn btn--primary" onClick={() => onCreate(mode, playerName || 'Игрок', timeControl)}>
            Создать
          </button>
        </div>
      </div>
    </div>
  );
}
