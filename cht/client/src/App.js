import React, { useState, useEffect } from 'react';
import { useClerk } from '@clerk/clerk-react';
import './index.css';
import './App.css';
import ThemeToggle from './components/ThemeToggle';
import Login from './pages/Login';
import Chat from './pages/Chat';
import Welcome from './pages/Welcome';
import { connectSocket, getSocket } from './socket';
import { setAuthToken, decodeToken } from './api';


export default function App() {
const [user, setUser] = useState(() => {
	try {
		const raw = JSON.parse(localStorage.getItem('user'));
		if (!raw) return null;
		// If token present, decode to ensure id and name are populated
		if (raw.token) {
			try {
				const payload = decodeToken(raw.token) || {};
				raw.id = raw.id || payload.id || raw.id;
				// prefer an explicit name stored, but fall back to token payload name
				raw.name = raw.name || payload.name || null;
				// persist updated user object
				localStorage.setItem('user', JSON.stringify(raw));
			} catch (e) {
				// ignore decode errors
			}
		}
		return raw;
	} catch { return null; }
});

// Show a welcome/landing page before presenting Clerk sign-in
const [showWelcome, setShowWelcome] = useState(() => {
	try {
		const v = localStorage.getItem('showWelcome');
		if (v === '0') return false;
		if (v === '1') return true;
	} catch (e) {}
	return true;
});

useEffect(() => {
	try {
		localStorage.setItem('showWelcome', showWelcome ? '1' : '0');
	} catch (e) {}
}, [showWelcome]);

// Clerk instance (used for signOut when user logs out)
const clerk = useClerk();

function handleLogout() {
	try { localStorage.removeItem('user'); } catch (e) {}
	try { localStorage.removeItem('currentRoom'); } catch (e) {}
	setUser(null);
	const s = getSocket(); if (s) s.disconnect();
	setShowWelcome(true);
	try { clerk?.signOut(); } catch (e) { /* ignore */ }
}


useEffect(() => {
if (user?.token) {
setAuthToken(user.token);
connectSocket(user.token);
}
}, [user]);

// If a user has just logged in, hide the welcome page so we go directly to Chat
useEffect(() => {
	if (user) setShowWelcome(false);
}, [user]);


return (
	<div style={{ fontFamily: 'Arial, sans-serif', padding: 20, position: 'relative' }}>
		<ThemeToggle user={user} onLogout={handleLogout} />
		{user ? (
			<Chat
				user={user}
				onLogout={handleLogout}
			/>
		) : (
			showWelcome ? (
				<Welcome onStart={() => setShowWelcome(false)} />
			) : (
				<Login onLogin={setUser} onBack={() => setShowWelcome(true)} />
			)
		)}
	</div>
);
}