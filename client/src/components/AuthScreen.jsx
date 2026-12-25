import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { api } from '../api.js';

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z" />
      <path fill="#FBBC05" d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
    </svg>
  );
}

export default function AuthScreen({ authConfig, onLoggedIn }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showGoogleHint, setShowGoogleHint] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('authError');
    if (err) {
      if (err === 'google_not_configured') {
        setShowGoogleHint(true);
      } else {
        setError(`Ошибка входа через Google: ${err}`);
      }
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const handleGoogleClick = () => {
    if (authConfig?.googleEnabled) {
      window.location.href = '/api/auth/google';
    } else {
      setShowGoogleHint(true);
    }
  };

  const handleDemoSubmit = async (e, preset = null) => {
    if (e) e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const payload = preset || { name: name.trim(), email: email.trim() };
      const { user } = await api.demoLogin(payload);
      onLoggedIn(user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo">
            <Send size={34} color="#fff" style={{ transform: 'translate(-1px, 1px)' }} />
          </div>
          <h1>TelePulse</h1>
          <p>Быстрый веб-мессенджер в стиле Telegram с реальным временем, голосовыми и входом через Google.</p>
        </div>

        {error && <div className="auth-error">{error}</div>}

        <button type="button" className="btn-google" onClick={handleGoogleClick}>
          <GoogleIcon />
          <span>Войти через Google</span>
        </button>

        {(!authConfig?.googleEnabled || showGoogleHint) && (
          <div className="auth-note">
            <strong>Google OAuth готов к подключению!</strong> Чтобы включить настоящий вход через Google, создайте OAuth-ключи в Google Cloud Console и добавьте <code>GOOGLE_CLIENT_ID</code> и <code>GOOGLE_CLIENT_SECRET</code> в файл <code>.env</code> (Redirect URI: <code>{authConfig?.redirectUri || 'http://localhost:3001/api/auth/google/callback'}</code>).
          </div>
        )}

        {authConfig?.allowDemoAuth !== false && (
          <>
            <div className="auth-divider">или локальный / демо-вход</div>

            <form className="auth-form" onSubmit={handleDemoSubmit}>
              <div className="field">
                <label>Ваше имя</label>
                <input
                  className="input"
                  placeholder="Например, Алексей"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Email (необязательно)</label>
                <input
                  className="input"
                  type="email"
                  placeholder="alex@gmail.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading || !name.trim()}>
                {loading ? 'Входим…' : 'Войти в мессенджер'}
              </button>
            </form>

            <div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                Быстрый тест (откройте второе окно инкогнито для переписки в реальном времени):
              </div>
              <div className="quick-demo-list">
                <button
                  type="button"
                  className="chip-btn"
                  disabled={loading}
                  onClick={() => handleDemoSubmit(null, { name: 'Алексей', email: 'alex@demo.local' })}
                >
                  👤 Алексей
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  disabled={loading}
                  onClick={() => handleDemoSubmit(null, { name: 'Мария', email: 'maria@demo.local' })}
                >
                  👤 Мария
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
