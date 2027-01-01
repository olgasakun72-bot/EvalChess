import { useState, useEffect } from 'react';
import { measureServerPing, type WsStatus } from '../lib/ws';
import { BOT_DIFFICULTY_LIST, BOT_PRESETS, type EloRecord } from '../lib/elo';
import SvgIcon from './SvgIcon';
import type { IconName } from '../lib/icons';
import type { BotDifficulty, SidePreference, ThemeMode } from '../lib/types';

interface SettingsModalProps {
  onClose: () => void;
  wsStatus: WsStatus;
  wsUrl: string;
  onConnectServer: (url: string) => void;
  onResetServer: () => void;
  profile: { name: string; color: string };
  eloRecord: EloRecord;
  onSaveNickname: (name: string) => void;
  showCoordinates: boolean;
  onToggleCoordinates: (v: boolean) => void;
  animations: boolean;
  onToggleAnimations: (v: boolean) => void;
  theme: ThemeMode;
  onChangeTheme: (t: ThemeMode) => void;
  defaultSide: SidePreference;
  onChangeDefaultSide: (s: SidePreference) => void;
  botDifficulty: BotDifficulty;
  onChangeBotDifficulty: (d: BotDifficulty) => void;
}

const STATUS_TEXT: Record<WsStatus, string> = {
  connected: 'Подключён',
  connecting: 'Подключение…',
  disconnected: 'Отключён',
  error: 'Нет соединения',
};

const THEME_OPTIONS: { value: ThemeMode; icon: IconName; label: string }[] = [
  { value: 'light', icon: 'sun', label: 'Светлая' },
  { value: 'night', icon: 'moon', label: 'Ночная' },
  { value: 'black', icon: 'oled', label: 'Чёрная' },
];

const SIDE_OPTIONS: { value: SidePreference; icon: IconName; label: string }[] = [
  { value: 'random', icon: 'dice', label: 'Случайно' },
  { value: 'w', icon: 'king-white', label: 'Белые' },
  { value: 'b', icon: 'king-black', label: 'Чёрные' },
];

export default function SettingsModal({
  onClose,
  wsStatus,
  wsUrl,
  onConnectServer,
  onResetServer,
  profile,
  eloRecord,
  onSaveNickname,
  showCoordinates,
  onToggleCoordinates,
  animations,
  onToggleAnimations,
  theme,
  onChangeTheme,
  defaultSide,
  onChangeDefaultSide,
  botDifficulty,
  onChangeBotDifficulty,
}: SettingsModalProps) {
  const [urlInput, setUrlInput] = useState(wsUrl);
  const [nickInput, setNickInput] = useState(profile.name);
  const [pingResult, setPingResult] = useState<string | null>(null);
  const [pinging, setPinging] = useState(false);

  useEffect(() => {
    setUrlInput(wsUrl);
  }, [wsUrl]);

  useEffect(() => {
    setNickInput(profile.name);
  }, [profile.name]);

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
          <h3 className="modal__title">
            <SvgIcon name="settings" size={18} /> Настройки
          </h3>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">
            <SvgIcon name="close" size={16} />
          </button>
        </div>

        <div className="modal__body">
          {/* Server section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">
                <SvgIcon name="globe" size={16} /> Сервер синхронизации
              </span>
              <span className={`settings-status settings-status--${wsStatus}`}>
                <span className={`conn-dot conn-dot--${wsStatus}`} />
                {STATUS_TEXT[wsStatus]}
              </span>
            </div>

            <label>Адрес сервера (Cloudflare Workers / Render / локальный)</label>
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
                Сохранить и подключиться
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
              Можно вставлять адрес Cloudflare Workers как с <code>https://</code>, так и с{' '}
              <code>wss://</code> — путь <code>/ws</code> добавится автоматически.
            </p>
          </div>

          {/* Profile + ELO section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Временный аккаунт (IP → ник)</span>
              <span className="settings-elo-pill">
                ELO {eloRecord.elo} · {eloRecord.wins}В / {eloRecord.draws}Н / {eloRecord.losses}П
              </span>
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

          {/* Theme + Bot + Preferences section */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Внешний вид и партии</span>
            </div>

            <label>Тема оформления</label>
            <div className="side-picker">
              {THEME_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`side-picker__btn ${theme === opt.value ? 'side-picker__btn--active' : ''}`}
                  onClick={() => onChangeTheme(opt.value)}
                >
                  <SvgIcon name={opt.icon} size={15} /> {opt.label}
                </button>
              ))}
            </div>

            <label>Сложность бота по умолчанию</label>
            <div className="bot-picker">
              {BOT_DIFFICULTY_LIST.map(id => {
                const p = BOT_PRESETS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    className={`bot-picker__btn ${botDifficulty === id ? 'bot-picker__btn--active' : ''}`}
                    onClick={() => onChangeBotDifficulty(id)}
                    title={p.desc}
                  >
                    <span className="bot-picker__name">{p.label}</span>
                    <span className="bot-picker__elo">{p.elo}</span>
                  </button>
                );
              })}
            </div>

            <label>Сторона по умолчанию</label>
            <div className="side-picker">
              {SIDE_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`side-picker__btn ${defaultSide === opt.value ? 'side-picker__btn--active' : ''}`}
                  onClick={() => onChangeDefaultSide(opt.value)}
                >
                  <SvgIcon name={opt.icon} size={15} /> {opt.label}
                </button>
              ))}
            </div>

            <div className="settings-toggles">
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={showCoordinates}
                  onChange={e => onToggleCoordinates(e.target.checked)}
                />
                <span>Показывать координаты (a–h, 1–8)</span>
              </label>
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={animations}
                  onChange={e => onToggleAnimations(e.target.checked)}
                />
                <span>Плавные анимации ходов и взятий</span>
              </label>
            </div>
          </div>
        </div>

        <div className="modal__footer">
          <button className="btn btn--primary" onClick={onClose}>Готово</button>
        </div>
      </div>
    </div>
  );
}
