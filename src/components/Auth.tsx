import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

interface AuthProps {
  onClose: () => void;
  onSuccess: () => void;
}

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || '');
  if (/invalid login credentials/i.test(message)) return 'Неверный email или пароль.';
  if (/user already registered|already been registered/i.test(message)) return 'Аккаунт с этим email уже существует. Войдите в него.';
  if (/email not confirmed/i.test(message)) return 'Сначала подтвердите email в письме.';
  if (/password/i.test(message) && /six|6|short/i.test(message)) return 'Пароль должен содержать не менее 6 символов.';
  if (/rate limit/i.test(message)) return 'Слишком много попыток. Попробуйте немного позже.';
  return message || 'Не удалось выполнить вход. Проверьте данные и попробуйте ещё раз.';
}

export default function Auth({ onClose, onSuccess }: AuthProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function switchMode(next: 'login' | 'register') {
    setMode(next);
    setError('');
    setNotice('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const cleanEmail = email.trim();
    const cleanUsername = username.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Введите корректный email.');
      return;
    }
    if (password.length < 6) {
      setError('Пароль должен содержать не менее 6 символов.');
      return;
    }
    if (mode === 'register' && cleanUsername.length < 2) {
      setError('Имя пользователя должно содержать не менее 2 символов.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (authError) throw authError;
        if (!data.session) throw new Error('Сессия не создана. Попробуйте войти ещё раз.');
        onSuccess();
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { username: cleanUsername } },
        });
        if (authError) throw authError;
        if (data.session) {
          onSuccess();
        } else {
          setNotice('Аккаунт создан. Проверьте почту для подтверждения, затем войдите.');
          setMode('login');
          setPassword('');
        }
      }
    } catch (authError) {
      setError(errorMessage(authError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onClick={event => event.stopPropagation()}>
        <div className="modal__header">
          <div>
            <h3 className="modal__title" id="auth-title">Вход в EvalChess</h3>
            <p className="auth-modal__subtitle">Сохраните профиль и сессию на этом устройстве</p>
          </div>
          <button type="button" className="modal__close" onClick={onClose} aria-label="Закрыть">×</button>
        </div>

        <div className="modal__body">
          <div className="auth-mode-switch" role="group" aria-label="Вход или регистрация">
            <button type="button" className={`btn btn--sm ${mode === 'login' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => switchMode('login')}>Вход</button>
            <button type="button" className={`btn btn--sm ${mode === 'register' ? 'btn--primary' : 'btn--secondary'}`} onClick={() => switchMode('register')}>Регистрация</button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode === 'register' && (
              <label className="auth-field" htmlFor="auth-username">
                Имя пользователя
                <input id="auth-username" type="text" value={username} onChange={event => setUsername(event.target.value)} placeholder="Как вас видят соперники" autoComplete="nickname" minLength={2} maxLength={24} required />
              </label>
            )}
            <label className="auth-field" htmlFor="auth-email">
              Email
              <input id="auth-email" type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required />
            </label>
            <label className="auth-field" htmlFor="auth-password">
              Пароль
              <input id="auth-password" type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Не менее 6 символов" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={6} required />
            </label>

            {error && <div className="auth-message auth-message--error" role="alert">{error}</div>}
            {notice && <div className="auth-message auth-message--success" role="status">{notice}</div>}

            <button className="btn btn--primary auth-submit" type="submit" disabled={loading}>
              {loading ? 'Подключаемся…' : mode === 'login' ? 'Войти' : 'Создать аккаунт'}
            </button>
          </form>

          <div className="auth-switch-hint">
            {mode === 'login' ? 'Ещё нет аккаунта?' : 'Уже зарегистрированы?'}{' '}
            <button type="button" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? 'Зарегистрироваться' : 'Войти'}
            </button>
          </div>
          <p className="auth-modal__hint">Вход по email и паролю через Supabase. Игра без аккаунта остаётся доступной.</p>
        </div>
      </div>
    </div>
  );
}
