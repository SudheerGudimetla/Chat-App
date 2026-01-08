import React from 'react';

export default function Welcome({ onStart }) {
  return (
    <div style={{ maxWidth: 720, margin: '40px auto', padding: 20, textAlign: 'center' }}>
      <div style={{ fontSize: 72, fontWeight: 700, marginBottom: 8 }}>C</div>
      <h1 style={{ marginTop: 0 }}>Welcome to Chat</h1>
      <p style={{ color: 'var(--color-text-muted)', maxWidth: 600, margin: '12px auto' }}>
        A simple real-time chat experience. Sign in with Clerk to join rooms, message others, and collaborate.
      </p>
      <div style={{ marginTop: 20 }}>
        <button className="btn-primary" onClick={onStart} style={{ padding: '10px 18px', fontSize: 16 }}>
          Start Chatting
        </button>
      </div>
    </div>
  );
}
