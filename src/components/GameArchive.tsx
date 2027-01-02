import type { ArchivedGame } from '../lib/types';
import { formatEloDelta } from '../lib/elo';
import SvgIcon from './SvgIcon';

interface ArchiveProps {
  games: ArchivedGame[];
  onGameClick: (game: ArchivedGame) => void;
  onCreateRoom: () => void;
  /** Optional current-game snapshot so user can inspect the current game right from History */
  currentGamePreview?: ArchivedGame | null;
  fullPage?: boolean;
  onBackToPlay?: () => void;
}

export default function GameArchive({
  games,
  onGameClick,
  onCreateRoom,
  currentGamePreview = null,
  fullPage = false,
  onBackToPlay,
}: ArchiveProps) {
  const resultIconName = (result: string) => {
    switch (result) {
      case 'win': return 'trophy' as const;
      case 'loss': return 'defeat' as const;
      default: return 'draw-medal' as const;
    }
  };

  const resultText = (result: string) => {
    switch (result) {
      case 'win': return 'Победа';
      case 'loss': return 'Поражение';
      default: return 'Ничья';
    }
  };

  return (
    <div className={`archive-section ${fullPage ? 'archive-section--full' : ''}`}>
      <div className="archive-section__header">
        <div className="archive-section__title-row">
          <SvgIcon name="history" size={22} />
          <h2 className="archive-section__title">История партий</h2>
          {games.length > 0 && <span className="archive-section__count">{games.length}</span>}
        </div>
        <div className="archive-section__header-actions">
          <span className="archive-section__hint">
            Нажмите на любую партию — откроется разбор ходов, преимущество и лучший ход
          </span>
          {fullPage && onBackToPlay && (
            <button className="btn btn--sm btn--secondary" onClick={onBackToPlay}>
              <SvgIcon name="play" size={14} /> К доске
            </button>
          )}
        </div>
      </div>

      {currentGamePreview && currentGamePreview.moves.length > 0 && (
        <div className="card archive-current-card" onClick={() => onGameClick(currentGamePreview)}>
          <div className="archive-current-card__left">
            <SvgIcon name="analyze" size={24} />
            <div>
              <div className="archive-current-card__title">
                Текущая партия ({currentGamePreview.players.join(' vs ')})
              </div>
              <div className="archive-current-card__meta">
                {currentGamePreview.moves.length} полуходов · открыть разбор и посмотреть лучшие ходы
              </div>
            </div>
          </div>
          <button type="button" className="btn btn--sm btn--primary">
            <SvgIcon name="analyze" size={14} /> Разобрать
          </button>
        </div>
      )}

      <div className="archive-grid">
        <div className="card archive-list">
          {games.length === 0 && (
            <div className="archive-list__empty">
              <SvgIcon name="history" size={32} />
              <div>Пока нет завершённых партий</div>
              <div className="archive-list__empty-sub">
                Сыграйте партию (или нажмите «Сдаться» / «Ничья»), и она сразу появится здесь с полным разбором лучших ходов.
              </div>
            </div>
          )}
          {games.map(game => (
            <div key={game.id} className="archive-item" onClick={() => onGameClick(game)}>
              <div className={`archive-item__result archive-item__result--${game.result}`}>
                <SvgIcon name={resultIconName(game.result)} size={20} />
              </div>
              <div className="archive-item__info">
                <div className="archive-item__title">
                  {resultText(game.result)} — {game.players.join(' vs ')}
                </div>
                <div className="archive-item__meta">
                  <span>{game.mode === '2v2' ? 'Дуэль 2×2' : 'Классика 1×1'}</span>
                  <span>{game.date}</span>
                  <span>{game.moves?.length || 0} полуходов</span>
                </div>
              </div>
              <div className="archive-item__score">
                {typeof game.eloDelta === 'number' && (
                  <div className={`archive-item__elo ${game.eloDelta >= 0 ? 'archive-item__elo--up' : 'archive-item__elo--down'}`}>
                    {formatEloDelta(game.eloDelta)}
                  </div>
                )}
                {Object.entries(game.accuracy).map(([name, acc]) => (
                  <div key={name} style={{ fontSize: 11 }}>
                    {name}: {acc.toFixed(0)}%
                  </div>
                ))}
              </div>
              <span className="archive-item__cta">
                <SvgIcon name="analyze" size={15} /> Разбор
              </span>
            </div>
          ))}
        </div>
        <div className="card quick-start">
          <div className="quick-start__icon">
            <SvgIcon name="swords" size={38} />
          </div>
          <div className="quick-start__title">Собери свою четвёрку</div>
          <div className="quick-start__desc">
            Создайте комнату и пригласите друзей для командной дуэли 2 на 2
          </div>
          <button className="btn btn--primary" onClick={onCreateRoom}>
            Создать комнату
          </button>
        </div>
      </div>
    </div>
  );
}
