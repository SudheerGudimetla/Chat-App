// client/src/socket.js
import { io } from 'socket.io-client';

let socket = null;

export function connectSocket(token) {
  if (socket && socket.connected) return socket;
  socket = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:5000', {
    auth: { token }
  });

  socket.on('connect', () => {
    console.log('Socket connected', socket.id);
  });

  // Ensure client is in the global room on connect — helpful if other logic didn't join.
  socket.on('connect', () => {
    try {
      socket.emit('join-room', 'global');
      console.log('Socket emitted join-room global on connect');
    } catch (e) {
      // ignore
    }
  });

  // Log room-error events at socket level to catch send failures early
  socket.on('room-error', (payload) => {
    console.warn('[Socket] room-error', payload);
  });

  // expose for debugging in browser console: `window.__chtSocket`
  try {
    if (typeof window !== 'undefined') window.__chtSocket = socket;
  } catch (e) {
    // ignore
  }

  socket.on('connect_error', (err) => {
    console.error('Socket connect_error', err.message || err);
  });

  return socket;
}

export function getSocket() {
  return socket;
}
