// client/src/pages/Chat.js
import React, { useEffect, useState } from 'react';
import API from '../api';
import { connectSocket, getSocket } from '../socket';
import MessageList from '../components/MessageList';
import MessageInput from '../components/MessageInput';
import RoomsList from '../components/RoomsList';
import RoomSettings from '../components/RoomSettings';
import JoinRoomDialog from '../components/JoinRoomDialog';
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              
function formatNameFromEmail(email) {
  if (!email) return 'Anonymous';
  const part = String(email).split('@')[0];
  return part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function Chat({ user, onLogout }) {
  const [rooms, setRooms] = useState([]);
  const [currentRoom, setCurrentRoom] = useState(() => {
    try {
      const raw = localStorage.getItem('currentRoom');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.name) return parsed;
      }
    } catch (e) { /* ignore */ }
    return { name: 'global', displayName: 'Global' };
  });
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [roomJoined, setRoomJoined] = useState(false);
  const [roomError, setRoomError] = useState(null);
  const [showJoinDialog, setShowJoinDialog] = useState(false);

  // initial load: get rooms and ensure socket connected
  useEffect(() => {
    loadRooms();
    connectSocket(user.token);
  }, [user.token]);

  // theme: read persisted theme and apply to body
  // Dark mode removed: theme toggling has been disabled.

  async function loadRooms() {
    try {
      const res = await API.get('/rooms');
      setRooms(res.data || []);
    } catch (err) {
      console.warn('Could not load rooms', err);
    }
  }

  // when currentRoom changes, load messages and join that room
  useEffect(() => {
    let mounted = true;
    setRoomJoined(false);
    setRoomError(null);

    (async () => {
      const roomName = currentRoom.name || 'global';
      try {
        const res = await API.get(`/messages/${encodeURIComponent(roomName)}`);
        if (mounted) setMessages(res.data || []);
      } catch (err) {
        console.error('Failed to load messages for room', err);
        if (mounted) setMessages([]);
      }

      // Emit join-room and wait for confirmation
      const socket = getSocket();
      if (socket) {
        console.log(`[Client] Attempting to join room: ${roomName}`);
        socket.emit('join-room', roomName);
      }
    })();

    return () => {
      mounted = false;
      const socket = getSocket();
      if (socket) {
        socket.emit('leave-room', currentRoom.name);
      }
    };
  }, [currentRoom.name]);

  // persist currentRoom so refresh restores it
  useEffect(() => {
    try {
      localStorage.setItem('currentRoom', JSON.stringify(currentRoom));
    } catch (e) {}
  }, [currentRoom]);

  // socket event handlers
  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const onNewMessage = (msg) => {
        console.log('[Client] onNewMessage', msg);
        if (msg.to === (currentRoom.name || 'global')) {
          setMessages(prev => {
            // If we have an optimistic local message that matches this server message (same text, same sender,
            // and createdAt within a short window), replace it with the server message to avoid duplicates.
            try {
              const senderId = (msg.from && (msg.from._id || msg.from)) || msg.from;
              const now = new Date(msg.createdAt).getTime();
              const threshold = 5000; // 5 seconds
              let replaced = false;
              const next = (prev || []).map(m => {
                if (!replaced && m._id && String(m._id).startsWith('local:') && String(m.text) === String(msg.text)) {
                  // match by text and user
                  const mFrom = (m.from && (m.from._id || m.from)) || m.from;
                  const mTime = new Date(m.createdAt).getTime();
                  if (String(mFrom) === String(senderId) || String(mFrom) === String(user.id) || String(senderId) === String(user.id)) {
                    if (Math.abs(now - mTime) <= threshold) {
                      replaced = true;
                      return msg; // replace optimistic with server message
                    }
                  }
                }
                return m;
              });
              if (replaced) return next;
            } catch (e) {
              // fallback to simple append
            }
            return [...(prev || []), msg];
          });
        }
    };

    const onTyping = ({ username, room }) => {
      if (room === (currentRoom.name || 'global')) {
        setTyping(username);
        setTimeout(() => setTyping(null), 1200);
      }
    };

    const onOnline = (list) => {
      const seen = new Set();
      const unique = [];
      for (const it of list || []) {
        const key = it.userId || it.username;
        if (!seen.has(key)) {
          seen.add(key);
          unique.push({
            userId: it.userId,
            username: it.username,
            displayName: it.displayName || formatNameFromEmail(it.username)
          });
        }
      }
      setOnlineUsers(unique);
    };

    // NEW: Handle room join confirmation
    const onJoinedRoom = ({ room, success }) => {
      console.log(`[Client] Joined room confirmation: ${room}, success: ${success}`);
      if (success) {
        setRoomJoined(true);
        setRoomError(null);
      }
    };

    // NEW: Handle room errors (including NOT_INVITED)
    const onRoomError = ({ code, message }) => {
      console.warn(`[Client] Room error (${code}): ${message}`);
      // Log full payload for debugging (server may include `detail` field)
      try { console.error('[Client] room-error payload', arguments[0] || { code, message }); } catch (e) {}
      // If the server indicates a send failure, remove optimistic local messages that match
      if (String(message || '').toLowerCase().includes('failed to send')) {
        setRoomError('Failed to send message');
        setMessages(prev => (prev || []).filter(m => !(String(m._id || '').startsWith('local:') && String(m.text) === String((arguments[0] && arguments[0].text) || ''))));
        setRoomJoined(false);
        return;
      }

      if (code === 'NOT_INVITED') {
        setRoomError('❌ You are not invited to this room. Ask the creator to invite you.');
      } else {
        setRoomError(message || 'Failed to join room');
      }
      setRoomJoined(false);
    };

    // NEW: Handle room deleted (server emits { roomId, roomName, message })
    const onRoomDeleted = ({ roomId, roomName, message }) => {
      console.log(`[Client] Room deleted: ${roomName} (${roomId})`);
      if (currentRoom.name === roomName) {
        setRoomError(`Room "${roomName}" has been deleted by the owner.`);
        setRoomJoined(false);
        setMessages([]);
        setCurrentRoom({ name: 'global', displayName: 'Global' });
      }
      loadRooms();
    };

    // NEW: Handle user left room (server emits { userId, roomId, roomName, message })
    const onUserLeftRoom = ({ userId, roomId, roomName }) => {
      console.log(`[Client] user-left: ${userId} from ${roomName} (${roomId})`);
      if (roomName === currentRoom.name) {
        // remove user from onlineUsers list
        setOnlineUsers(prev => (prev || []).filter(u => String(u.userId) !== String(userId)));
        // transient feedback
        setRoomError('A user left the room');
        setTimeout(() => setRoomError(null), 2800);
      }
    };

    // NEW: Handle being invited to a room by another user
    const onRoomInvited = (payload) => {
      console.log('[Client] room-invited', payload);
      // reload rooms so the invited room appears in the sidebar
      loadRooms();
      // brief UI feedback
      try {
        const rn = payload?.room?.displayName || payload?.room?.name || payload?.roomName || 'a room';
        setRoomError(`You were invited to ${rn}`);
        setTimeout(() => setRoomError(null), 3800);
      } catch (e) {}
    };

    const onMessageUpdated = (updated) => {
      console.log('[Client] message-updated', updated);
      setMessages(prev => (prev || []).map(m => (String(m._id) === String(updated._id) ? updated : m)));
    };

    const onMessageDeleted = ({ _id, room }) => {
      console.log('[Client] message-deleted', _id);
      // immutably remove the deleted message from state so UI re-renders cleanly
      setMessages(prev => (prev || []).filter(m => String(m._id) !== String(_id)));
    };

    socket.on('new-message', onNewMessage);
    socket.on('typing', onTyping);
    socket.on('online-users', onOnline);
    socket.on('joined-room', onJoinedRoom);
    socket.on('room-error', onRoomError);
    socket.on('room-deleted', onRoomDeleted);
    socket.on('user-left', onUserLeftRoom);
    socket.on('room-invited', onRoomInvited);
    socket.on('message-updated', onMessageUpdated);
    socket.on('message-deleted', onMessageDeleted);
    socket.on('send-ok', (out) => {
      console.log('[Client] send-ok received', out);
      // Server saved + broadcasted the message; our optimistic local message should be reconciled
      setMessages(prev => {
        try {
          const senderId = (out.from && (out.from._id || out.from)) || out.from;
          const now = new Date(out.createdAt).getTime();
          const threshold = 5000;
          let replaced = false;
          const next = (prev || []).map(m => {
            if (!replaced && m._id && String(m._id).startsWith('local:') && String(m.text) === String(out.text)) {
              const mFrom = (m.from && (m.from._id || m.from)) || m.from;
              const mTime = new Date(m.createdAt).getTime();
              if (String(mFrom) === String(senderId) || String(mFrom) === String(user.id) || String(senderId) === String(user.id)) {
                if (Math.abs(now - mTime) <= threshold) {
                  replaced = true;
                  return out; // replace optimistic with server message
                }
              }
            }
            return m;
          });
          if (replaced) return next;
        } catch (e) {}
        return [...(prev || []), out];
      });
    });
    // listen for alternative event names (compatibility)
    socket.on('messageEdited', onMessageUpdated);
    socket.on('messageDeleted', onMessageDeleted);

    // Ensure that when socket reconnects we rejoin the active room so we receive room-level emits
    const onSocketConnect = () => {
      try {
        const rn = currentRoom?.name || 'global';
        console.log('[Client] socket reconnected, rejoining room', rn);
        socket.emit('join-room', rn);
      } catch (e) {
        // ignore
      }
    };
    socket.on('connect', onSocketConnect);

    return () => {
      socket.off('new-message', onNewMessage);
      socket.off('typing', onTyping);
      socket.off('online-users', onOnline);
      socket.off('joined-room', onJoinedRoom);
      socket.off('room-error', onRoomError);
      socket.off('room-deleted', onRoomDeleted);
      socket.off('user-left', onUserLeftRoom);
      socket.off('room-invited', onRoomInvited);
      socket.off('message-updated', onMessageUpdated);
      socket.off('message-deleted', onMessageDeleted);
      socket.off('messageEdited', onMessageUpdated);
      socket.off('messageDeleted', onMessageDeleted);
      socket.off('connect', onSocketConnect);
    };
  }, [currentRoom.name]);

  async function handleSelectRoom(room) {
    // store the full room object so components (RoomSettings) can access _id and members
    if (!room) return;
    // Always keep the original properties and ensure `name` and `displayName` exist for compatibility
    const next = {
      ...room,
      name: room.name || room.displayName || (room._id ? String(room._id) : 'global'),
      displayName: room.displayName || room.name || (room._id ? String(room._id) : 'Global')
    };
    setCurrentRoom(next);
    try { localStorage.setItem('currentRoom', JSON.stringify(next)); } catch (e) {}
  }

  // Edit/Delete removed — message list is display-only

  async function  handleSend(text) {
    const socket = getSocket();
    if (!socket) {
      alert('Socket not connected');
      return;
    }

    // Global room is always allowed
    // Create an optimistic local message so user sees it immediately
    const localId = `local:${Date.now()}:${Math.floor(Math.random()*100000)}`;
    const localMsg = {
      _id: localId,
      from: { _id: user.id || user.userId || user.username, username: user.username },
      text,
      to: currentRoom.name || 'global',
      createdAt: new Date().toISOString(),
      displayName: user.name || user.username
    };
    setMessages(prev => [...(prev || []), localMsg]);

    // Log send attempt with socket state for debugging
    try {
      console.log('[Client] handleSend emitting send-message', { room: currentRoom.name, text, socketId: socket.id, connected: socket.connected });
    } catch (e) {}

    if (currentRoom.name === 'global') {
      socket.emit('send-message', { room: currentRoom.name, text });
      return;
    }

    // For custom rooms, verify membership
    if (!roomJoined) {
      alert('Still joining room... please wait or check room access');
      return;
    }

    console.log(`[Client] Sending to ${currentRoom.name}`);
    socket.emit('send-message', { room: currentRoom.name || 'global', text });
  }

  function handleTyping() {
    const socket = getSocket();
    if (!socket) return;
    socket.emit('typing', { room: currentRoom.name || 'global', username: user.name || user.username });
  }

  return (
    <div style={{ display: 'flex', gap: 16, padding: 16 }}>
      <RoomsList
        rooms={[{ name: 'global', displayName: 'Global' }, ...rooms]}
        onSelect={handleSelectRoom}
        onRoomsUpdate={loadRooms}
        user={user}
        currentRoom={currentRoom}
        onRoomDeleted={(room) => {
          // if current room was deleted, navigate to global and show message
          if ((room.name || room.displayName) === currentRoom.name) {
            setCurrentRoom({ name: 'global', displayName: 'Global' });
            setRoomError(`Room "${room.displayName || room.name}" deleted`);
          }
          // refresh rooms
          loadRooms();
        }}
        onRoomLeft={(room) => {
          // if user left the active room, navigate to global
          if ((room.name || room.displayName) === currentRoom.name) {
            setCurrentRoom({ name: 'global', displayName: 'Global' });
            setRoomError(`You left room "${room.displayName || room.name}"`);
          }
          loadRooms();
        }}
      />

      <div style={{ flex: 1 }}>
        <div className="chat-header">
          <div>
            <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              {currentRoom.displayName || currentRoom.name}
              {currentRoom.name !== 'global' && (
                <span style={{ fontSize: 12, padding: '2px 8px', borderRadius: 4, background: roomJoined ? '#10b981' : '#f59e0b', color: '#fff' }}>
                  {roomJoined ? '✓ Joined' : '⏳ Joining...'}
                </span>
              )}
            </h2>
          </div>
          <div className="user-controls">
            <span>Hello, <strong>{user.name || user.username}</strong></span>
            {/* theme toggle removed */}
            <button className="btn-plain" onClick={() => setShowJoinDialog(true)}>Join Room</button>
            <button className="btn-plain" onClick={() => setShowRoomSettings(true)}>Room Options</button>
            <button className="btn-plain" onClick={onLogout}>Logout</button>
          </div>
        </div>

        {roomError && (
          <div style={{ padding: 10, background: '#fee2e2', color: '#991b1b', borderRadius: 6, marginBottom: 8, fontSize: 13 }}>
            ⚠️ {roomError}
          </div>
        )}

        <div className="online-list">
          <strong>Online:</strong> {onlineUsers.length ? onlineUsers.map(u => u.displayName).join(', ') : 'No one online'}
        </div>

        <MessageList messages={messages} currentUser={user} onlineUsers={onlineUsers} />

        {typing && <div className="typing-indicator">{typing} is typing...</div>}

        <MessageInput onSend={handleSend} onTyping={handleTyping} disabled={currentRoom.name !== 'global' && !roomJoined} />
      </div>

      {showRoomSettings && (
        <RoomSettings
          room={currentRoom}
          user={user}
          onClose={() => setShowRoomSettings(false)}
          onRoomJoined={(room) => {
            // Refresh rooms list, close settings, and select the joined room so
            // the client emits join-room and loads messages (same behavior as Join dialog)
            loadRooms();
            setShowRoomSettings(false);
            try {
              if (room) {
                // optimistic: mark as joined and select room
                setRoomJoined(true);
                handleSelectRoom(room);
              }
            } catch (e) {
              // ignore
            }
          }}
        />
      )}

      {showJoinDialog && (
        <JoinRoomDialog
          user={user}
          onJoined={(room) => {
            console.log('[Chat] Room joined:', room);
            loadRooms();
            handleSelectRoom(room);
          }}
          onClose={() => setShowJoinDialog(false)}
        />
      )}
    </div>
  );
}
