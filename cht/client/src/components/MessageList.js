// client/src/components/MessageList.js
import React, { useEffect, useRef } from 'react';
// MessageList: display-only component — edit/delete UI removed

function formatNameFromEmail(email) {
  if (!email) return 'Anonymous';
  const part = String(email).split('@')[0];
  return part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

export default function MessageList({ messages = [], currentUser, onlineUsers = [] }) {
  const endRef = useRef(null);

  useEffect(() => {
    if (endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length]);

  return (
    <div className="messages">
      {messages.length === 0 && <div className="no-messages">No messages yet — say hi 👋</div>}

      {messages.map((m) => {
        // m.from may be populated object { _id, username, name } or just an id
        const fromObj = (m.from && typeof m.from === 'object') ? m.from : null;
        // prefer explicit name, then currentUser name (if this is the current user's message),
        // then try onlineUsers mapping, then username, then formatted email
        let senderName = fromObj?.name || null;
        if (!senderName && currentUser) {
          // if this message is from the current user, prefer the signed-in display name
          const mFromId = (fromObj && (fromObj._id || fromObj)) || m.from;
          const currentIds = [currentUser.id, currentUser._id, currentUser.userId, currentUser.username].filter(Boolean).map(String);
          if (mFromId && currentIds.includes(String(mFromId))) {
            senderName = currentUser.name || currentUser.displayName || currentUser.username || senderName;
          }
        }
        if (!senderName && fromObj?.username) {
          const match = onlineUsers.find(u => String(u.userId) === String(fromObj._id) || u.username === fromObj.username);
          if (match && match.displayName) senderName = match.displayName;
        }
        if (!senderName && fromObj?.username) senderName = fromObj.username;
        if (!senderName && !fromObj && m.from) senderName = String(m.from);
        if (!senderName) senderName = formatNameFromEmail(fromObj?.username || m.from);

        const isMine = currentUser && (() => {
          try {
            const curIds = [currentUser.id, currentUser._id, currentUser.userId, currentUser.username].filter(Boolean).map(String);
            const msgFrom = (fromObj && (fromObj._id || fromObj.username || fromObj)) || m.from;
            return curIds.includes(String(msgFrom)) || curIds.includes(String(m.from));
          } catch (e) { return false; }
        })();

        return (
          <div key={m._id} className={`message-row ${isMine ? 'mine' : ''}`}>
            <div className="align">
              <div className={`message-bubble ${isMine ? 'mine' : ''}`}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="message-author">{senderName}</div>
                  {/* edit/delete controls removed per request */}
                </div>
                <div className="message-text">{m.text}</div>
                <div className="message-time">
                  {new Date(m.createdAt).toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <div ref={endRef} />
    </div>
  );
}
