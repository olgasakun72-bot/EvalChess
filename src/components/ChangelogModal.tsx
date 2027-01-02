import { publicChangelog, type RemoteVersionInfo } from '../lib/changelog';
import SvgIcon from './SvgIcon';

interface ChangelogModalProps {
  onClose: () => void;
  latestRemote?: RemoteVersionInfo | null;
}

export default function ChangelogModal({ onClose, latestRemote }: ChangelogModalProps) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--changelog" onClick={e => e.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h3 className="modal__title">
              <SvgIcon name="crown" size={18} /> Что нового в EvalChess
            </h3>
            {latestRemote && (
              <p className="changelog-subtitle">
                Актуальная версия: v{latestRemote.version}
              </p>
            )}
          </div>
          <button className="modal__close" onClick={onClose} aria-label="Закрыть">
            <SvgIcon name="close" size={16} />
          </button>
        </div>

        <div className="modal__body changelog-list">
          {publicChangelog.map((entry, idx) => (
            <article key={entry.version} className={`changelog-entry ${idx === 0 ? 'changelog-entry--latest' : ''}`}>
              <div className="changelog-entry__head">
                <span className="changelog-entry__ver">v{entry.version}</span>
                {entry.isMajor && <span className="changelog-entry__major">Крупное</span>}
                <span className="changelog-entry__date">{entry.date}</span>
              </div>
              <h4 className="changelog-entry__title">{entry.title}</h4>
              <ul className="changelog-entry__items">
                {entry.changes.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="modal__footer">
          <button type="button" className="btn btn--primary" onClick={onClose}>
            Отлично, понятно
          </button>
        </div>
      </div>
    </div>
  );
}

interface MajorUpdateBannerProps {
  update: RemoteVersionInfo;
  hasNewerBuild: boolean;
  onDismiss: () => void;
  onReload: () => void;
}

export function MajorUpdateBanner({
  update,
  hasNewerBuild,
  onDismiss,
  onReload,
}: MajorUpdateBannerProps) {
  return (
    <div className="major-update-banner" role="dialog" aria-live="polite" aria-label="Крупное обновление EvalChess">
      <div className="major-update-banner__head">
        <div className="major-update-banner__badge">
          <SvgIcon name="crown" size={15} />
          <span>Обновление v{update.version}</span>
        </div>
        <button
          type="button"
          className="major-update-banner__close"
          onClick={onDismiss}
          aria-label="Скрыть уведомление"
        >
          ×
        </button>
      </div>
      <h4 className="major-update-banner__title">{update.title}</h4>
      {update.highlights.length > 0 && (
        <ul className="major-update-banner__list">
          {update.highlights.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      )}
      <div className="major-update-banner__actions">
        <button type="button" className="btn btn--sm btn--primary" onClick={onDismiss}>
          Отлично, понятно
        </button>
        {hasNewerBuild && (
          <button type="button" className="btn btn--sm btn--secondary" onClick={onReload}>
            Обновить интерфейс
          </button>
        )}
      </div>
    </div>
  );
}
