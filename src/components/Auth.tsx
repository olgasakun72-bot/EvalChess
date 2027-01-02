import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import SvgIcon from './SvgIcon';

interface AuthProps {
  onClose?: () => void;
  onSuccess?: () => void;
  /** When true, renders as a mandatory non-dismissible auth gate before entering EvalChess */
  required?: boolean;
}

export default function Auth({ onClose, onSuccess, required = false }: AuthProps) {
  const [mode, setMode] = useState<'login' | 'register'>(required ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'register') {
        const cleanUser = username.trim().replace(/\s+/g, ' ').slice(0, 24);
        if (cleanUser.length < 2) {
          throw new Error('Никнейм должен содержать минимум 2 символа');
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { username: cleanUser } },
        });
        if (err) throw err;
        if (data.session) {
          onSuccess?.();
        } else {
          setInfo('Аккаунт создан! Подтвердите email по ссылке из письма, либо войдите, если подтверждение не требуется.');
          setMode('login');
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) throw err;
        onSuccess?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось выполнить запрос');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={required ? 'auth-gate-screen' : 'ec-overlay'}
      onClick={required ? undefined : onClose}
    >
      <div
        className={`ec-modal ec-auth-modal ${required ? 'ec-auth-modal--gate' : ''}`}
        onClick={e => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div className="ec-auth-brand">
            <span className="ec-auth-brand__icon">
              <SvgIcon name="crown" size={20} />
            </span>
            <div>
              <h2>{required ? 'EvalChess' : (mode === 'login' ? 'Вход в аккаунт' : 'Регистрация')}</h2>
              {required && (
                <p className="ec-auth-brand__sub">
                  Для игры в Live-режиме требуется аккаунт
                </p>
              )}
            </div>
          </div>
          {!required && onClose && (
            <button type="button" className="ec-icon-btn" onClick={onClose} aria-label="Закрыть">
              ×
            </button>
          )}
        </div>

        <div className="ec-tabs">
          <button
            type="button"
            className={mode === 'register' ? 'is-active' : ''}
            onClick={() => { setMode('register'); setError(''); setInfo(''); }}
          >
            Регистрация
          </button>
          <button
            type="button"
            className={mode === 'login' ? 'is-active' : ''}
            onClick={() => { setMode('login'); setError(''); setInfo(''); }}
          >
            Вход
          </button>
        </div>

        <form className="ec-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <label className="ec-field">
              <span>Никнейм</span>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="GrandMaster99"
                minLength={2}
                maxLength={24}
                required
                autoFocus
              />
            </label>
          )}
          <label className="ec-field">
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="player@evalchess.com"
              required
              autoFocus={mode === 'login'}
            />
          </label>
          <label className="ec-field">
            <span>Пароль</span>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Минимум 6 символов"
              minLength={6}
              required
            />
          </label>

          {error && <div className="ec-msg ec-msg--error">{error}</div>}
          {info && <div className="ec-msg ec-msg--info">{info}</div>}

          <button type="submit" className="ec-btn ec-btn--primary" disabled={loading}>
            {loading ? 'Подождите...' : mode === 'login' ? 'Войти' : 'Создать аккаунт и играть'}
          </button>
        </form>
      </div>
    </div>
  );
}
