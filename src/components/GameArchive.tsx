import type { ArchivedGame } from '../lib/types';

interface ArchiveProps {
  games: ArchivedGame[];
  onGameClick: (game: ArchivedGame) => void;
  onCreateRoom: () => void;
}

export default function GameArchive({ games, onGameClick, onCreateRoom }: ArchiveProps) {
  const resultIcon = (result: string) => {
    switch (result) {
      case 'win': return '✓';
      case 'loss': return '✕';
      default: return '½';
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
    <div className="archive-section">
      <div className="archive-section__header">
        <h2 className="archive-section__title">Мои партии</h2>
      </div>
      <div className="archive-grid">
        <div className="card archive-list">
          {games.length === 0 && (
            <div style={{ textAlign: 'center', padding: 32, color: '#9CA3AF' }}>
              Пока нет завершённых партий
            </div>
          )}
          {games.map(game => (
            <div key={game.id} className="archive-item" onClick={() => onGameClick(game)}>
              <div className={`archive-item__result archive-item__result--${game.result}`}>
                {resultIcon(game.result)}
              </div>
              <div className="archive-item__info">
                <div className="archive-item__title">
                  {resultText(game.result)} — {game.players.join(' vs ')}
                </div>
                <div className="archive-item__meta">
                  <span>{game.mode === '2v2' ? 'Дуэль на четверых' : 'Классика 1×1'}</span>
                  <span>{game.date}</span>
                </div>
              </div>
              <div className="archive-item__score">
                {Object.entries(game.accuracy).map(([name, acc]) => (
                  <div key={name} style={{ fontSize: 11 }}>
                    {name}: {acc.toFixed(0)}%
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="card quick-start">
          <div className="quick-start__icon">⚔️</div>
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
