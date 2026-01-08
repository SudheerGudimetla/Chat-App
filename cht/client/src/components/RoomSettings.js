import React, { useState, useEffect } from 'react';
import API from '../api';

export default function RoomSettings({ room, onClose, onRoomJoined }) {
  const [joinCode, setJoinCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [foundRooms, setFoundRooms] = useState([]);
  const [tab, setTab] = useState('join'); // 'join' or 'info'
  const [copied, setCopied] = useState(false);

  async function handleSearchRoom(e) {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setSearching(true);
    try {
      const res = await API.get('/rooms/public/search', { params: { code: joinCode.trim() } });
      setFoundRooms(res.data || []);
    } catch (err) {
      console.error('Search error', err);
      const serverMsg = err.response?.data?.message || err.response?.data || err.message || 'Failed to search rooms';
      alert(serverMsg);
    } finally {
      setSearching(false);
    }
  }

  async function handleJoinRoom(roomId) {
    try {
      const res = await API.post(`/rooms/${roomId}/join`);
      alert('Joined room successfully!');
      setJoinCode('');
      setFoundRooms([]);
      if (onRoomJoined) onRoomJoined(res.data);
    } catch (err) {
      console.error('Join error', err);
      const serverMsg = err.response?.data?.message || err.response?.data || err.message || 'Could not join room';
      alert(serverMsg);
    }
  }

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1400);
    return () => clearTimeout(t);
  }, [copied]);

  // No longer fetching full room details here — Members list removed from Info view

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <h2 className="modal-title">Room Options</h2>
          <button onClick={onClose} className="modal-close" aria-label="Close">✕</button>
        </div>

        {/* Tabs */}
        <div className="tabs">
          <button className={`tab-btn ${tab === 'join' ? 'tab-btn--active' : 'tab-btn--inactive'}`} onClick={() => setTab('join')}>Join Room</button>
          <button className={`tab-btn ${tab === 'info' ? 'tab-btn--active' : 'tab-btn--inactive'}`} onClick={() => setTab('info')}>Room Info</button>
        </div>

        {/* Join Tab */}
        {tab === 'join' && (
          <div className="tab-content">
            <p className="small-muted">Search for a room by name or enter its ID to join:</p>
            <form onSubmit={handleSearchRoom} className="form-row">
              <input className="input" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Room name or ID" />
              <button type="submit" disabled={searching} className={`btn-primary ${searching ? 'loading' : ''}`}>
                {searching ? <span className="spinner" aria-hidden></span> : 'Search'}
              </button>
            </form>

            {/* Found Rooms */}
            {foundRooms.length > 0 && (
              <div className="found-list">
                <p className="found-meta">Found {foundRooms.length} room(s):</p>
                {foundRooms.map(r => (
                  <div key={r._id} className="card" style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{r.displayName || r.name}</div>
                      <div className="small-muted">ID: {r._id}</div>
                    </div>
                    <button onClick={() => handleJoinRoom(r._id)} className="btn-primary">Join</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Info Tab */}
        {tab === 'info' && (
          <div className="tab-content">
            {room && (
              <>
                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600 }}>Room Name:</label>
                  <div style={{ fontSize: 14, fontWeight: 600, padding: '8px 0' }}>
                    {room.displayName || room.name}
                  </div>
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ fontSize: 12, color: 'var(--color-text-muted)', fontWeight: 600 }}>Room ID (Share this to invite):</label>
                  <div className="room-id-wrap">
                    <div className="room-id-box" onClick={() => navigator.clipboard.writeText(room._id)}>
                      {room._id || ''}
                    </div>
                    {copied && <div className="copy-toast">Copied!</div>}
                  </div>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(room._id);
                      setCopied(true);
                    }}
                    className="btn-accent copy-btn"
                  >
                    Copy to Clipboard
                  </button>
                </div>

                {/* Members list removed per user request */}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
