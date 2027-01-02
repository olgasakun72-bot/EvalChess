import { useState } from 'react';
import { BOT_DIFFICULTY_LIST, BOT_PRESETS } from '../lib/elo';
import SvgIcon from './SvgIcon';
import type { IconName } from '../lib/icons';
import type { BotDifficulty, GameMode, PieceType, SidePreference } from '../lib/types';
import { DEFAULT_CHAOS_SETUP, type ChaosHandicap, type ChaosSetup } from '../lib/chaos';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreate: (
    mode: GameMode,
    timeControl: string,
    nickname: string,
    preferredSide: SidePreference,
    vsBot?: BotDifficulty,
    chaos?: ChaosSetup,
  ) => void;
  profileName: string;
  defaultSide?: SidePreference;
  defaultBotDifficulty?: BotDifficulty;
}

const SIDE_OPTIONS: { value: SidePreference; icon: IconName; label: string; desc: string }[] = [
  { value: 'random', icon: 'dice', label: 'Случайно', desc: 'Стороны выбираются случайно' },
  { value: 'w', icon: 'king-white', label: 'Белые', desc: 'Вы ходите первым' },
  { value: 'b', icon: 'king-black', label: 'Чёрные', desc: 'Соперник получает белые' },
];

export default function CreateRoomModal({
  onClose,
  onCreate,
  profileName,
  defaultSide = 'random',
  defaultBotDifficulty = 'club',
}: CreateRoomModalProps) {
  const [mode, setMode] = useState<GameMode>('1v1');
  const [opponent, setOpponent] = useState<'friend' | 'bot'>('friend');
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>(defaultBotDifficulty);
  const [timeControl, setTimeControl] = useState('10+5');
  const [nickname, setNickname] = useState(profileName);
  const [preferredSide, setPreferredSide] = useState<SidePreference>(defaultSide);
  const [chaos, setChaos] = useState<ChaosSetup>({ ...DEFAULT_CHAOS_SETUP });
  const updateChaos = (patch: Partial<ChaosSetup>) => setChaos(prev => ({ ...prev, ...patch }));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">
            <SvgIcon name="swords" size={18} /> Создать новую партию
          </h3>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">
            <SvgIcon name="close" size={16} />
          </button>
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
          <select
            value={mode}
            onChange={e => {
              const next = e.target.value as GameMode;
              setMode(next);
              if (next === '2v2') setOpponent('friend');
            }}
          >
            <option value="1v1">Классика 1×1</option>
            <option value="2v2">Дуэль на четверых 2×2</option>
          </select>

          {mode === '1v1' && (
            <>
              <label>Соперник</label>
              <div className="theme-picker">
                <button
                  type="button"
                  className={`side-picker__btn ${opponent === 'friend' ? 'side-picker__btn--active' : ''}`}
                  onClick={() => setOpponent('friend')}
                >
                  <SvgIcon name="users" size={15} /> Друг по ссылке
                </button>
                <button
                  type="button"
                  className={`side-picker__btn ${opponent === 'bot' ? 'side-picker__btn--active' : ''}`}
                  onClick={() => setOpponent('bot')}
                >
                  <SvgIcon name="bot" size={15} /> Против бота
                </button>
              </div>
            </>
          )}

          {mode === '1v1' && opponent === 'bot' && (
            <>
              <label>Сложность бота</label>
              <div className="bot-picker">
                {BOT_DIFFICULTY_LIST.map(id => {
                  const p = BOT_PRESETS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`bot-picker__btn ${botDifficulty === id ? 'bot-picker__btn--active' : ''}`}
                      onClick={() => setBotDifficulty(id)}
                      title={p.desc}
                    >
                      <span className="bot-picker__name">{p.label}</span>
                      <span className="bot-picker__elo">{p.elo} ELO</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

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
                <SvgIcon name={opt.icon} size={15} /> {opt.label}
              </button>
            ))}
          </div>

          {opponent === 'friend' && (
            <div className="chaos-setup">
              <label className="chaos-setup__toggle">
                <input
                  type="checkbox"
                  checked={chaos.enabled}
                  onChange={event => updateChaos({ enabled: event.target.checked })}
                />
                <span>
                  <strong>Шахматный хаос (Chaos Mode)</strong>
                  <small>Фановый режим для приватной дружеской комнаты</small>
                </span>
              </label>

              {chaos.enabled && (
                <div className="chaos-setup__fields">
                  <label>Фора по обоюдному согласию</label>
                  <select
                    value={chaos.handicap}
                    onChange={event => updateChaos({ handicap: event.target.value as ChaosHandicap })}
                  >
                    <option value="none">Без форы</option>
                    <option value="time">Разное стартовое время</option>
                    <option value="piece">Убрать одну фигуру</option>
                  </select>

                  {chaos.handicap === 'time' && (
                    <div className="chaos-setup__minutes">
                      <label>
                        Белые, минут
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={chaos.whiteMinutes}
                          onChange={event => updateChaos({ whiteMinutes: Number(event.target.value) })}
                        />
                      </label>
                      <label>
                        Чёрные, минут
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={chaos.blackMinutes}
                          onChange={event => updateChaos({ blackMinutes: Number(event.target.value) })}
                        />
                      </label>
                    </div>
                  )}

                  {chaos.handicap === 'piece' && (
                    <div className="chaos-setup__piece">
                      <label>
                        Цвет
                        <select
                          value={chaos.removedColor}
                          onChange={event => updateChaos({ removedColor: event.target.value as 'w' | 'b' })}
                        >
                          <option value="w">Белые</option>
                          <option value="b">Чёрные</option>
                        </select>
                      </label>
                      <label>
                        Фигура
                        <select
                          value={chaos.removedType}
                          onChange={event => updateChaos({ removedType: event.target.value as PieceType })}
                        >
                          <option value="q">Ферзь</option>
                          <option value="r">Ладья</option>
                          <option value="b">Слон</option>
                          <option value="n">Конь</option>
                          <option value="p">Пешка</option>
                        </select>
                      </label>
                    </div>
                  )}
                  <p className="modal__hint">
                    Условия видны обоим игрокам. Партия начнётся после подтверждения обоих;
                    короля убрать нельзя.
                  </p>
                </div>
              )}
            </div>
          )}

          <label>Контроль времени</label>
          <select value={timeControl} onChange={e => setTimeControl(e.target.value)}>
            <option value="5+0">5+0 (Блиц)</option>
            <option value="10+5">10+5 (Рапид)</option>
            <option value="15+10">15+10 (Рапид)</option>
            <option value="30+0">30+0 (Классика)</option>
          </select>

          <p className="modal__hint">
            {opponent === 'bot' && mode === '1v1'
              ? `Партия сразу начнётся против бота «${BOT_PRESETS[botDifficulty].label}» (${BOT_PRESETS[botDifficulty].elo} ELO). Бот обдумывает ходы 7–12 сек, как живой соперник.`
              : preferredSide === 'random'
                ? 'При создании стороны распределяются случайно (50/50), а соперник автоматически получит противоположный цвет.'
                : 'После создания вы получите новую ссылку. Пока соперник не зайдёт, в карточке будет «Ожидаем соперника».'}
          </p>
        </div>
        <div className="modal__footer">
          <button className="btn btn--secondary" onClick={onClose}>Отмена</button>
          <button
            className="btn btn--primary"
            onClick={() =>
              onCreate(
                mode,
                timeControl,
                nickname.trim() || profileName,
                preferredSide,
                mode === '1v1' && opponent === 'bot' ? botDifficulty : undefined,
                opponent === 'friend' ? chaos : undefined,
              )
            }
          >
            {mode === '1v1' && opponent === 'bot' ? 'Начать с ботом' : 'Создать'}
          </button>
        </div>
      </div>
    </div>
  );
}
