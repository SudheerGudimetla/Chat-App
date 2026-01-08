// client/src/pages/Login.js
import React, { useEffect } from 'react';
import { SignedIn, SignedOut, SignIn, useUser, useSession, useClerk } from '@clerk/clerk-react';

// Clerk-only Login page. When the user signs in via Clerk we persist a small
// `user` object into localStorage with `token: clerk:<sessionId>` so the
// existing client/socket code continues to work without further changes.
export default function Login({ onLogin, onBack }) {
  return (
    <div className="login-page">
      <div className="login-card" role="dialog" aria-labelledby="login-title">
        <SignedIn>
          <ClerkSignedInHandler onLogin={onLogin} />
        </SignedIn>

        <SignedOut>
          <SignedOutArea onBack={onBack} />
        </SignedOut>
      </div>
    </div>
  );
}

function SignedOutArea({ onBack }) {
  // when the SignedOut view mounts we remove any stale stored user data
  React.useEffect(() => {
    try { localStorage.removeItem('user'); } catch (e) {}
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div />
        {onBack && <button className="btn-plain" onClick={onBack}>Back</button>}
      </div>
      <div>
        <SignIn />
      </div>
    </div>
  );
}

function ClerkSignedInHandler({ onLogin }) {
  const { user } = useUser();
  const { session } = useSession();
  const clerk = useClerk();

  useEffect(() => {
    if (!user || !session) return;
    const u = {
      id: user.id,
      username: (user.primaryEmailAddress && user.primaryEmailAddress.emailAddress) ||
                (user.emailAddresses && user.emailAddresses[0] && user.emailAddresses[0].emailAddress) ||
                user.identifier || '',
      name: user.firstName || user.fullName || user.username || null,
      token: `clerk:${session.id}`
    };
    try { localStorage.setItem('user', JSON.stringify(u)); } catch (e) { /* ignore */ }
    if (onLogin) {
      onLogin(u);
      // Ensure app navigates to the main page (chat) after OTP/magic link flows
      try { window.location.replace('/'); } catch (e) { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, session]);

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ color: 'var(--color-text-muted)' }}>Signed in as {user?.firstName || user?.fullName || user?.identifier}</div>
      <div>
        <button className="btn" onClick={() => clerk.signOut()}>Sign out</button>
      </div>
    </div>
  );
}
