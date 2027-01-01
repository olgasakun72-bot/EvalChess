import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import Auth from './Auth';
import ProfileCard from './ProfileCard';
import { supabase } from '../lib/supabase';
import { profileFromUser } from '../lib/auth-profile';

interface AccountControlsProps {
  onUserChange: (user: User | null) => void;
}

/** Lazy-loaded account UI. Supabase remains out of the chess bundle. */
export default function AccountControls({ onUserChange }: AccountControlsProps) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [showAuth, setShowAuth] = useState(false);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      setAuthUser(data.session?.user || null);
      setAuthReady(true);
      const authState = supabase.auth.onAuthStateChange((_event, session) => {
        if (!mounted) return;
        setAuthUser(session?.user || null);
        setAuthReady(true);
      });
      unsubscribe = () => authState.data.subscription.unsubscribe();
    })().catch(() => {
      if (mounted) setAuthReady(true);
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    onUserChange(authUser);
  }, [authUser, onUserChange]);

  const authProfile = authUser ? profileFromUser(authUser) : null;

  async function handleLogout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setAuthUser(null);
      setShowAccount(false);
    } catch (error) {
      // Keep the current session visible if the network sign-out failed.
      console.warn('Could not sign out', error);
    }
  }

  if (!authReady) return <span className="account-chip account-chip--loading">Аккаунт…</span>;

  return (
    <>
      {authProfile ? (
        <button type="button" className="account-chip" onClick={() => setShowAccount(true)} title="Открыть профиль">
          <span className="account-chip__avatar" aria-hidden="true">{authProfile.username.slice(0, 2).toUpperCase()}</span>
          <span className="account-chip__name">{authProfile.username}</span>
        </button>
      ) : (
        <button type="button" className="btn btn--sm btn--secondary" onClick={() => setShowAuth(true)}>Войти</button>
      )}

      {showAuth && (
        <Auth onClose={() => setShowAuth(false)} onSuccess={() => setShowAuth(false)} />
      )}
      {showAccount && authProfile && (
        <div className="modal-overlay" onClick={() => setShowAccount(false)}>
          <div className="modal account-modal" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={event => event.stopPropagation()}>
            <div className="modal__header">
              <h3 className="modal__title" id="account-title">Мой аккаунт</h3>
              <button type="button" className="modal__close" onClick={() => setShowAccount(false)} aria-label="Закрыть">×</button>
            </div>
            <div className="modal__body">
              <ProfileCard profile={authProfile} onLogout={() => { void handleLogout(); }} />
              <p className="account-modal__hint">Сессия Supabase сохраняется на этом устройстве. Партии по-прежнему доступны в локальном архиве.</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
