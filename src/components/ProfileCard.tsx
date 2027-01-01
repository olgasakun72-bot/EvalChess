import type { Profile } from '../lib/supabase';

interface ProfileCardProps {
  profile: Profile;
  onLogout: () => void;
}

export default function ProfileCard({ profile, onLogout }: ProfileCardProps) {
  const winRate = profile.games_played > 0 
    ? Math.round((profile.games_won / profile.games_played) * 100) 
    : 0;

  return (
    <div style={{ 
      display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', 
      background: 'var(--card)', borderRadius: 12, boxShadow: 'var(--shadow-sm)' 
    }}>
      <div style={{
        width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg, #4F46E5, #7C3AED)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: 14
      }}>
        {profile.username.slice(0, 2).toUpperCase()}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}>{profile.username}</div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          Рейтинг: <strong style={{ color: 'var(--accent)' }}>{profile.rating}</strong>
        </div>
      </div>
      <div style={{ textAlign: 'right', fontSize: 11, color: 'var(--text-muted)' }}>
        <div>Игр: {profile.games_played}</div>
        <div>Побед: {winRate}%</div>
      </div>
      <button 
        className="btn btn--sm btn--ghost"
        onClick={onLogout}
        style={{ padding: '4px 8px', fontSize: 11 }}
      >
        Выйти
      </button>
    </div>
  );
}
