import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase, type Profile } from '../lib/supabase';
import ProfileCard from './ProfileCard';
import SvgIcon from './SvgIcon';

interface AccountControlsProps {
  user: User;
  username: string;
  elo: number;
  isAdmin: boolean;
  onOpenAdmin?: () => void;
  onUsernameUpdated?: (newUsername: string) => void;
}

export default function AccountControls({
  user,
  username,
  elo,
  isAdmin,
  onOpenAdmin,
  onUsernameUpdated,
}: AccountControlsProps) {
  const [showProfile, setShowProfile] = useState(false);
  const [editNick, setEditNick] = useState(username);
  const [savingNick, setSavingNick] = useState(false);
  const [nickMsg, setNickMsg] = useState('');

  const handleOpen = () => {
    setEditNick(username);
    setNickMsg('');
    setShowProfile(true);
  };

  const handleLogout = async () => {
    setShowProfile(false);
    await supabase.auth.signOut();
  };

  const handleSaveNickname = async () => {
    const clean = editNick.trim().replace(/\s+/g, ' ').slice(0, 24);
    if (clean.length < 2) {
      setNickMsg('Минимум 2 символа');
      return;
    }
    setSavingNick(true);
    setNickMsg('');
    try {
      await supabase.auth.updateUser({ data: { username: clean } });
      await supabase.from('profiles').update({ username: clean }).eq('id', user.id);
      onUsernameUpdated?.(clean);
      setNickMsg('Никнейм сохранён');
    } catch {
      setNickMsg('Не удалось сохранить');
    } finally {
      setSavingNick(false);
    }
  };

  const profileObj: Profile = {
    id: user.id,
    username,
    email: user.email || '',
    rating: elo,
    created_at: user.created_at || '',
  };

  return (
    <>
      <button
        type="button"
        className="btn-ghost top-bar__action-btn"
        onClick={handleOpen}
        title="Профиль аккаунта"
      >
        <SvgIcon name="user" size={16} />
        <span>Профиль</span>
      </button>

      {showProfile && (
        <div className="ec-overlay" onClick={() => setShowProfile(false)}>
          <div className="ec-modal ec-profile-modal" onClick={e => e.stopPropagation()}>
            <div className="ec-modal__head">
              <h2>Профиль</h2>
              <button
                type="button"
                className="ec-icon-btn"
                onClick={() => setShowProfile(false)}
                aria-label="Закрыть"
              >
                ×
              </button>
            </div>

            <ProfileCard profile={profileObj} onLogout={handleLogout} />

            <div className="ec-profile-nick">
              <label className="ec-field">
                <span>Никнейм в партиях</span>
                <div className="ec-profile-nick__row">
                  <input
                    type="text"
                    value={editNick}
                    onChange={e => setEditNick(e.target.value)}
                    maxLength={24}
                    minLength={2}
                    placeholder="Ваш никнейм"
                  />
                  <button
                    type="button"
                    className="ec-btn ec-btn--primary"
                    onClick={handleSaveNickname}
                    disabled={savingNick || editNick.trim().length < 2}
                  >
                    {savingNick ? '...' : 'Сохранить'}
                  </button>
                </div>
              </label>
              {nickMsg && <div className="ec-msg ec-msg--info">{nickMsg}</div>}
            </div>

            <div className="ec-modal__foot">
              {isAdmin && onOpenAdmin && (
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost"
                  onClick={() => {
                    setShowProfile(false);
                    onOpenAdmin();
                  }}
                >
                  Админ-панель
                </button>
              )}
              <button type="button" className="ec-btn ec-btn--danger" onClick={handleLogout}>
                Выйти
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
