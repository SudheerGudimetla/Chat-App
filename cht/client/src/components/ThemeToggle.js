import React, { useEffect, useState } from 'react';

export default function ThemeToggle({ user, onLogout }) {
  const [theme, setTheme] = useState(() => {
    try {
      const stored = localStorage.getItem('theme');
      if (stored) return stored;
    } catch (e) {}
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
    return 'light';
  });

  useEffect(() => {
    try {
      const root = document.documentElement;
      if (theme === 'dark') root.classList.add('dark'); else root.classList.remove('dark');
      localStorage.setItem('theme', theme);
    } catch (e) {}
  }, [theme]);

  function toggle() {
    setTheme(prev => prev === 'dark' ? 'light' : 'dark');
  }

  const style = {
    position: 'fixed',
    right: 18,
    top: 18,
    zIndex: 2000,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    background: 'var(--color-chat-surface)',
    border: '1px solid var(--color-border)',
    padding: '6px 10px',
    borderRadius: 10,
    boxShadow: '0 6px 18px var(--card-shadow-alpha)'
  };

  const btnStyle = {
    background: 'transparent',
    border: 'none',
    cursor: 'pointer',
    padding: 6,
    borderRadius: 8,
    fontSize: 14
  };

  const logoutStyle = {
    background: 'var(--btn-bg)',
    color: 'var(--btn-fg)',
    border: 'none',
    padding: '6px 10px',
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: 13
  };

  return (
    <div style={style} role="group" aria-label="Theme toggle">
      <button onClick={toggle} aria-pressed={theme === 'dark'} title="Toggle theme" style={btnStyle}>
        {theme === 'dark' ? '🌙 Dark' : '☀️ Light'}
      </button>
      {user && typeof onLogout === 'function' && (
        <button onClick={onLogout} title="Logout" style={logoutStyle}>
          Logout
        </button>
      )}
    </div>
  );
}
