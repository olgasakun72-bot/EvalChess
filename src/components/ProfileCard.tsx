import type { Profile } from '../lib/supabase';

interface ProfileCardProps {
  profile: Profile;
  onLogout: () => void;
}

export default function ProfileCard({ profile, onLogout }: ProfileCardProps) {
  const hasGames = typeof profile.games_played === 'number';
  const winRate = hasGames && profile.games_played! > 0
    ? Math.round(((profile.games_won || 0) / profile.games_played!) * 100)
    : null;
  const initials = profile.username.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase() || '?';

  return (
    <div className="profile-card">
      <div className="profile-card__avatar" aria-hidden="true">{initials}</div>
      <div className="profile-card__info">
        <div className="profile-card__name">{profile.username}</div>
        <div className="profile-card__email">{profile.email || 'Email не указан'}</div>
        <div className="profile-card__stats">
          {typeof profile.rating === 'number' && <span>Рейтинг: <strong>{profile.rating}</strong></span>}
          {hasGames && <span>Игр: {profile.games_played}</span>}
          {winRate !== null && <span>Побед: {winRate}%</span>}
        </div>
      </div>
      <button type="button" className="btn btn--sm btn--ghost profile-card__logout" onClick={onLogout}>Выйти</button>
    </div>
  );
}
