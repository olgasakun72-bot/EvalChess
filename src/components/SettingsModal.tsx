import type { WsStatus } from '../lib/ws';
import { BOT_DIFFICULTY_LIST, BOT_PRESETS, type EloRecord } from '../lib/elo';
import SvgIcon from './SvgIcon';
import type { IconName } from '../lib/icons';
import type { BotDifficulty, SidePreference, ThemeMode } from '../lib/types';

type ActiveSection = 'play' | 'archive' | 'puzzles' | 'trainer';

interface SettingsModalProps {
  onClose: () => void;
  wsStatus: WsStatus;
  onReconnectServer: () => void;
  eloRecord: EloRecord;
  showCoordinates: boolean;
  onToggleCoordinates: (v: boolean) => void;
  animations: boolean;
  onToggleAnimations: (v: boolean) => void;
  soundEnabled: boolean;
  onToggleSound: (v: boolean) => void;
  theme: ThemeMode;
  onChangeTheme: (t: ThemeMode) => void;
  defaultSide: SidePreference;
  onChangeDefaultSide: (s: SidePreference) => void;
  botDifficulty: BotDifficulty;
  onChangeBotDifficulty: (d: BotDifficulty) => void;
  activeSection: ActiveSection;
  onChangeSection: (s: ActiveSection) => void;
  onNewGame: () => void;
}

const STATUS_TEXT: Record<WsStatus, string> = {
  connected: 'Подключён',
  connecting: 'Подключение…',
  disconnected: 'Переподключение…',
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

const SECTION_OPTIONS: { value: ActiveSection; label: string }[] = [
  { value: 'play', label: 'Игра' },
  { value: 'archive', label: 'История' },
  { value: 'puzzles', label: 'Задачи' },
  { value: 'trainer', label: 'Тренер' },
];

export default function SettingsModal({
  onClose,
  wsStatus,
  onReconnectServer,
  eloRecord,
  showCoordinates,
  onToggleCoordinates,
  animations,
  onToggleAnimations,
  soundEnabled,
  onToggleSound,
  theme,
  onChangeTheme,
  defaultSide,
  onChangeDefaultSide,
  botDifficulty,
  onChangeBotDifficulty,
  activeSection,
  onChangeSection,
  onNewGame,
}: SettingsModalProps) {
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
          {/* Quick Game Actions: New Game + Navigation moved from top bar */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Партия и разделы</span>
              <span className="settings-elo-pill">
                ELO {eloRecord.elo} · {eloRecord.wins}В / {eloRecord.draws}Н / {eloRecord.losses}П
              </span>
            </div>

            <button
              type="button"
              className="btn btn--primary settings-new-game-btn"
              onClick={() => {
                onClose();
                onNewGame();
              }}
            >
              <SvgIcon name="plus" size={16} /> Новая партия
            </button>

            <label>Раздел</label>
            <div className="side-picker settings-nav-picker">
              {SECTION_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  className={`side-picker__btn ${activeSection === opt.value ? 'side-picker__btn--active' : ''}`}
                  onClick={() => {
                    onChangeSection(opt.value);
                    onClose();
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Themes + Board preferences (Themes moved from top bar into Settings) */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Темы и внешний вид</span>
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

            <div className="settings-toggles">
              <label className="settings-toggle">
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={e => onToggleSound(e.target.checked)}
                />
                <span>Звуки ходов и уведомлений</span>
              </label>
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

          {/* Match Preferences: Bot & Side */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">Параметры партий</span>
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
          </div>

          {/* Live Server Status */}
          <div className="settings-section">
            <div className="settings-section__head">
              <span className="settings-section__title">
                <SvgIcon name="globe" size={16} /> Live-сервер
              </span>
              <span className={`settings-status settings-status--${wsStatus}`}>
                {STATUS_TEXT[wsStatus]}
              </span>
            </div>

            <div
              className="protected-server-field"
              aria-label="Защищённый Live-сервер подключён автоматически"
              onCopy={e => e.preventDefault()}
              onCut={e => e.preventDefault()}
              onContextMenu={e => e.preventDefault()}
            >
              <SvgIcon name="lock" size={16} />
              <span className="protected-server-field__mask" aria-hidden="true">
                ••••••••••••••••••••••••••••
              </span>
              <span className="protected-server-field__tag">Live</span>
            </div>

            <div className="settings-actions">
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={onReconnectServer}
              >
                Переподключиться
              </button>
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
