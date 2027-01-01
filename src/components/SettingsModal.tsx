import { useState } from 'react';
import { measureServerPing, type WsStatus } from '../lib/ws';
import type { SidePreference } from '../lib/types';

interface SettingsModalProps {
  onClose: () => void;
  wsStatus: WsStatus;
  wsUrl: string;
  onConnectServer: (url: string) => void;
  onResetServer: () => void;
  profile: { name: string; color: string };
  onSaveNickname: (name: string) => void;
  showCoordinates: boolean;
  onToggleCoordinates: (v: boolean) => void;
  defaultSide: SidePreference;
  onChangeDefaultSide: (s: SidePreference) => void;
}

const STATUS_TEXT: Record<WsStatus, string> = {
  connected: 'Подключён',
  connecting: 'Подключение…',
  disconnected: 'Отключён',
  error: 'Нет соединения',
};

export default function SettingsModal({
  onClose,
  wsStatus,
  wsUrl,
  onConnectServer,
  onResetServer,
  profile,
  onSaveNickname,
  showCoordinates,
  onToggleCoordinates,
  defaultSide,
  onChangeDefaultSide,
}: SettingsModalProps) {
  const [urlInput, setUrlInput] = useState(wsUrl);
  const [nickInput, setNickInput] = useState(profile.name);
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);

  const handleTestPing = async () => {
    const target = urlInput.trim();
    if (!target) return;
    setPinging(true);
    setPingResult(null);
    const res = await measureServerPing(target);
    setPinging(false);
    if (res.ok && res.ms !== null) {
      setPingResult(`Ответ: ${res.ms} мс${res.connections !== null ? ` · онлайн: ${res.connections}` : ''}`);
    } else {
      setPingResult('Сервер не ответил (проверьте адрес или подождите пробуждения)');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--settings" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">⚙ Настройки</h3>
          <button className="modal__close" onClick={onClose}>×</button>
        </div>

        <div className="modal__body">
          {/* Server section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Сервер синхронизации</span>
              <span className={`settings-status settings-status--${wsStatus}`}>
                <span className={`conn-dot conn-dot--${wsStatus}`} />
                {STATUS_TEXT[wsStatus]}
              </span>
            </div>

            <label>Адрес WebSocket-сервера (Cloudflare Workers / Render / локальный)</label>
            <input
              value={urlInput}
              onChange={e => setUrlInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && onConnectServer(urlInput)}
              placeholder="wss://evalchess-ws.ваш-аккаунт.workers.dev/ws"
            />

            <div className="settings-presets">
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={() => setUrlInput('wss://evalchess.onrender.com/ws')}
              >
                Render
              </button>
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={() => setUrlInput('ws://localhost:3001/ws')}
              >
                Локальный
              </button>
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={handleTestPing}
                disabled={pinging || !urlInput.trim()}
              >
                {pinging ? 'Проверка…' : 'Проверить пинг'}
              </button>
            </div>

            {pingResult && <div className="settings-ping">{pingResult}</div>}

            <div className="settings-actions">
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => onConnectServer(urlInput)}
              >
                Подключиться
              </button>
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={() => {
                  onResetServer();
                  setPingResult(null);
                }}
              >
                По умолчанию
              </button>
            </div>

            <p className="modal__hint">
              Для мгновенного отклика (20–50 мс без «сна») задеплойте готовый воркер из папки{' '}
              <code>cloudflare/</code> на бесплатный Cloudflare Workers и вставьте сюда выданный адрес{' '}
              <code>wss://….workers.dev/ws</code>.
            </p>
          </div>

          {/* Profile section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Временный аккаунт (IP → ник)</span>
            </div>
            <div className="profile-panel__row">
              <span
                className="profile-panel__avatar"
                style={{ background: profile.color || '#4F46E5' }}
              >
                {(nickInput || profile.name || '?').slice(0, 1).toUpperCase()}
              </span>
              <input
                value={nickInput}
                maxLength={24}
                onChange={e => setNickInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && onSaveNickname(nickInput)}
                placeholder="Ваш ник"
              />
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={() => onSaveNickname(nickInput)}
              >
                Сохранить
              </button>
            </div>
          </div>

          {/* Interface section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Интерфейс и партии</span>
            </div>

            <label>Сторона по умолчанию при новой партии</label>
            <div className="side-picker">
              {([
                { value: 'random', label: '🎲 Случайно' },
                { value: 'w', label: '♔ Белые' },
                { value: 'b', label: '♚ Чёрные' },
              ] as const).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`side-picker__btn ${defaultSide === opt.value ? 'side-picker__btn--active' : ''}`}
                  onClick={() => onChangeDefaultSide(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={showCoordinates}
                onChange={e => onToggleCoordinates(e.target.checked)}
              />
              <span>Показывать координаты на доске (a–h, 1–8)</span>
            </label>
          </div>
        </div>

        <div className="modal__footer">
          <button className="btn btn--primary" onClick={onClose}>Готово</button>
        </div>
      </div>
    </div>
  );
}
