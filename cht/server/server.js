// server/server.js
require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const authRoutes = require('./routes/auth');
const messageRoutes = require('./routes/messages');
const roomsRoutes = require('./routes/rooms');
const Message = require('./models/Message');
const User = require('./models/User');
const Room = require('./models/Rooms');

const app = express();
app.use(cors());
app.use(express.json());

// mount API routes
app.use('/api/auth', authRoutes);
// Note: `/api/rooms` routes need the socket.io `io` instance. They are mounted
// after `io` is created further down in this file.

// create HTTP server + socket.io
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' } // restrict in production
});

// mount rooms routes which require the `io` instance
app.use('/api/rooms', roomsRoutes(io));
// mount messages routes which require the `io` instance
app.use('/api/messages', messageRoutes(io));

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/mern-chat';
mongoose.connect(MONGO_URI, { autoIndex: true })
  .then(() => console.log('MongoDB connected'))
  .catch(err => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';

// presence bookkeeping (dedup by userId)
const onlineByUserId = new Map();   // userId -> { userId, username, displayName, count }
const socketToUserId = new Map();   // socketId -> userId

// socket auth: require valid token
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication error: token required'));
  // Support two token types:
  //  - regular JWTs signed with JWT_SECRET (legacy)
  //  - Clerk session tokens prefixed with `clerk:<sessionId>`
  try {
    if (String(token).startsWith('clerk:')) {
      const sessionId = String(token).slice('clerk:'.length);
      // Call Clerk API to fetch session details. Requires CLERK_SECRET_KEY in env.
      const clerkKey = process.env.CLERK_SECRET_KEY;
      if (!clerkKey) return next(new Error('Authentication error: Clerk secret not configured'));
      return axios.get(`https://api.clerk.com/v1/sessions/${encodeURIComponent(sessionId)}`, {
        headers: { Authorization: `Bearer ${clerkKey}` }
      }).then(res => {
        const data = res.data || {};
        // data should contain a `user_id` for the session
        if (!data || !data.user_id) return next(new Error('Authentication error: invalid Clerk session'));
        // Normalize socket.user to match existing app expectations
        socket.user = { id: data.user_id, username: data.user_id, name: null };
        return next();
      }).catch(err => {
        console.error('Clerk session verify error', err && err.response ? err.response.data : err.message || err);
        return next(new Error('Authentication error: invalid Clerk session'));
      });
    }

    // Fallback: verify legacy JWT
    const payload = jwt.verify(token, JWT_SECRET);
    socket.user = payload; // { id, username, name? }
    return next();
  } catch (err) {
    return next(new Error('Authentication error: invalid token'));
  }
});

io.on('connection', async (socket) => {
  try {
    const userId = String(socket.user?.id);
    const username = socket.user?.username || 'unknown';

    // compute displayName: prefer token name, then DB name, then friendly email part
    let displayName = socket.user?.name || null;
    if (!displayName && userId) {
      try {
        const dbUser = await User.findById(userId).select('name username').lean();
        if (dbUser) displayName = dbUser.name || dbUser.username;
      } catch (err) {
        // ignore DB errors for displayName fallback
      }
    }
    if (!displayName && username) {
      const part = String(username).split('@')[0] || username;
      displayName = part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }

    // map socket -> user and maintain counts
    socketToUserId.set(socket.id, userId);
    // join a per-user private room so server-side routes can notify this user directly
    try {
      if (userId) socket.join(`user:${userId}`);
    } catch (e) {
      // ignore
    }
    const existing = onlineByUserId.get(userId);
    if (existing) {
      existing.count += 1;
      // make sure displayName is present
      existing.displayName = existing.displayName || displayName;
    } else {
      onlineByUserId.set(userId, { userId, username, displayName, count: 1 });
    }

    // emit deduplicated online list with displayName
    io.emit('online-users', Array.from(onlineByUserId.values()).map(u => ({ userId: u.userId, username: u.username, displayName: u.displayName })));

    // join default room
    socket.join('global');

    console.log(`Socket connected: ${socket.id} (user: ${displayName})`);

    // join a room (name passed from client)
    socket.on('join-room', async (roomName) => {
      try {
        if (!roomName) {
          socket.emit('room-error', { code: 'INVALID_ROOM', message: 'Room name required' });
          return;
        }

        const uid = String(socket.user?.id);

        // Special handling for global room (no DB check needed)
        if (roomName === 'global') {
          socket.join(roomName);
          socket.emit('joined-room', { room: roomName, success: true });
          console.log(`[join-room] User ${uid} joined global`);
          return;
        }

        // For custom rooms, verify invitation
        const roomDoc = await Room.findOne({ name: roomName });
        if (!roomDoc) {
          console.log(`[join-room] Room ${roomName} not found`);
          socket.emit('room-error', { code: 'ROOM_NOT_FOUND', message: 'Room not found' });
          return;
        }

        // Check if user is invited (use string comparison)
        const memberIds = roomDoc.members.map(m => String(m));
        const isInvited = memberIds.includes(uid);
        
        if (!isInvited) {
          console.log(`[join-room] User ${uid} NOT_INVITED to ${roomName}. Room members: ${memberIds.join(', ')}`);
          socket.emit('room-error', { code: 'NOT_INVITED', message: 'You are not invited to this room.' });
          return;
        }

        // User is invited, allow join
        socket.join(roomName);
        socket.emit('joined-room', { room: roomName, success: true });
        socket.to(roomName).emit('user-joined', { displayName: displayName, room: roomName });
        console.log(`[join-room] User ${uid} successfully joined ${roomName} (members: ${memberIds.join(', ')})`);
      } catch (err) {
        console.error('[join-room] error', err);
        socket.emit('room-error', { code: 'SERVER_ERROR', message: 'Failed to join room' });
      }
    });

    // socket: edit-message -> author edits a message; server validates and broadcasts
    socket.on('edit-message', async ({ id, text }) => {
      try {
        if (!id || typeof text !== 'string' || !text.trim()) {
          socket.emit('room-error', { message: 'Invalid edit payload' });
          return;
        }
        const uid = String(socket.user?.id);
        const msg = await Message.findById(id).populate('from', 'username name');
        if (!msg) {
          socket.emit('room-error', { message: 'Message not found' });
          return;
        }
        if (String(msg.from._id || msg.from) !== String(uid)) {
          socket.emit('room-error', { message: 'Not allowed to edit this message' });
          return;
        }
        msg.text = text.trim();
        await msg.save();
        const populated = await msg.populate('from', 'username name');
        const out = populated.toObject ? populated.toObject() : populated;
        if (out.from && !out.from.name) {
          const username = out.from.username || '';
          const part = String(username).split('@')[0] || username;
          out.from.name = part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        }
        io.to(out.to).emit('message-updated', out);
        // compatibility alias
        io.to(out.to).emit('messageEdited', out);
        // diagnostic: how many sockets are currently in the room?
        try {
          const clients = await io.in(out.to).allSockets();
          console.log(`[edit-message] emitted message-updated to room ${out.to} (sockets: ${clients ? clients.size : 0}) for message ${out._id}`);
        } catch (e) {
          console.log(`[edit-message] emitted message-updated to room ${out.to} for message ${out._id}`);
        }

        // Also notify invited/room members directly (per-user rooms) in case they are not joined to the room socket
        try {
          const roomDoc = await Room.findOne({ name: out.to }).select('members');
          if (roomDoc && Array.isArray(roomDoc.members)) {
            roomDoc.members.forEach(mid => {
              try {
                io.to(`user:${String(mid)}`).emit('message-updated', out);
                io.to(`user:${String(mid)}`).emit('messageEdited', out);
              } catch (e) {
                // ignore per-user emit errors
              }
            });
            console.log(`[edit-message] also emitted message-updated to ${roomDoc.members.length} member user rooms for message ${out._id}`);
          }
        } catch (e) {
          console.error('[edit-message] per-member notify error', e);
        }
        socket.emit('edit-ok', out);
      } catch (err) {
        console.error('[edit-message] error', err);
        socket.emit('room-error', { message: 'Failed to edit message' });
      }
    });

    // socket: delete-message -> author deletes a message; server validates and broadcasts
    socket.on('delete-message', async ({ id }) => {
      try {
        if (!id) {
          socket.emit('room-error', { message: 'Invalid delete payload' });
          return;
        }
        const uid = String(socket.user?.id);
        const msg = await Message.findById(id);
        if (!msg) {
          socket.emit('room-error', { message: 'Message not found' });
          return;
        }
        if (String(msg.from || msg.from) !== String(uid)) {
          socket.emit('room-error', { message: 'Not allowed to delete this message' });
          return;
        }
        const room = msg.to;
        await Message.findByIdAndDelete(id);
        io.to(room).emit('message-deleted', { _id: id, room });
        // compatibility alias
        io.to(room).emit('messageDeleted', { _id: id, room });
        try {
          const clients = await io.in(room).allSockets();
          console.log(`[delete-message] emitted message-deleted to room ${room} (sockets: ${clients ? clients.size : 0}) for message ${id}`);
        } catch (e) {
          console.log(`[delete-message] emitted message-deleted to room ${room} for message ${id}`);
        }

        // Also notify invited/room members directly (per-user rooms) in case they are not joined to the room socket
        try {
          const roomDoc = await Room.findOne({ name: room }).select('members');
          if (roomDoc && Array.isArray(roomDoc.members)) {
            roomDoc.members.forEach(mid => {
              try {
                io.to(`user:${String(mid)}`).emit('message-deleted', { _id: id, room });
                io.to(`user:${String(mid)}`).emit('messageDeleted', { _id: id, room });
              } catch (e) {
                // ignore per-user emit errors
              }
            });
            console.log(`[delete-message] also emitted message-deleted to ${roomDoc.members.length} member user rooms for message ${id}`);
          }
        } catch (e) {
          console.error('[delete-message] per-member notify error', e);
        }
        socket.emit('delete-ok', { _id: id });
      } catch (err) {
        console.error('[delete-message] error', err);
        socket.emit('room-error', { message: 'Failed to delete message' });
      }
    });

    socket.on('leave-room', (roomName) => {
      try {
        if (!roomName) return;
        socket.leave(roomName);
        const uid = String(socket.user?.id);
        // emit a consistent payload: { userId, displayName, roomName }
        socket.to(roomName).emit('user-left', { userId: uid, displayName: displayName, roomName: roomName });
      } catch (err) {
        console.error('leave-room error', err);
      }
    });

    socket.on('typing', ({ room = 'global', username: typingUser }) => {
      // For global typing notifications, broadcast to all sockets except sender
      if (room === 'global') {
        socket.broadcast.emit('typing', { username: typingUser || displayName, room });
      } else {
        socket.to(room).emit('typing', { username: typingUser || displayName, room });
      }
    });

    // send-message -> verify membership (if room exists), save & broadcast only to room
    socket.on('send-message', async ({ room = 'global', text }) => {
      if (typeof text !== 'string' || !text.trim()) {
        socket.emit('room-error', { message: 'Empty message' });
        return;
      }

      try {
        const uid = String(socket.user?.id);

        // Membership check: only required for non-global custom rooms
        if (room !== 'global') {
          const roomDoc = await Room.findOne({ name: room });
          if (!roomDoc) {
            console.log(`[send-message] Room ${room} not found`);
            socket.emit('room-error', { message: 'Room not found' });
            return;
          }

          const isMember = roomDoc.members.map(String).includes(uid);
          if (!isMember) {
            console.log(`[send-message] User ${uid} NOT in members of ${room}, rejecting send`);
            socket.emit('room-error', { message: 'You are not a member of this room' });
            return;
          }
        }

        // User is member, save and broadcast
        const fromId = socket.user?.id || null;
        const msg = new Message({ from: fromId, to: room, text: text.trim() });
        await msg.save();
        const populated = await msg.populate('from', 'username name');
        // compute a displayName for realtime delivery: prefer DB name, then token name, then formatted username
        let senderName = (populated.from && populated.from.name) || socket.user?.name || null;
        if (!senderName && populated.from && populated.from.username) {
          const part = String(populated.from.username).split('@')[0] || populated.from.username;
          senderName = part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        }
        // Convert to plain object and ensure from.name exists so clients can display it
        const out = populated.toObject ? populated.toObject() : populated;
        if (out.from && !out.from.name) out.from.name = senderName;
        // also include a top-level displayName for convenience
        out.displayName = senderName;
        console.log(`[send-message] User ${uid} sent to ${room} (displayName: ${senderName})`);
        // If this is the global room, broadcast to all connected sockets.
        // Use io.emit for global so messages are delivered even if some sockets
        // haven't explicitly joined the "global" room for any reason.
        if (room === 'global') {
          io.emit('new-message', out);
          try {
            const total = io.sockets && io.sockets.sockets ? io.sockets.sockets.size : null;
            console.log(`[send-message] emitted global new-message (connected sockets: ${total}) for message ${out._id}`);
          } catch (e) {
            console.log(`[send-message] emitted global new-message for message ${out._id}`);
          }
          // Also emit to per-user rooms as a fallback in case some clients are not joined to the
          // shared 'global' room or have mismatched join state. This leverages the fact that
          // each socket joins `user:<userId>` on connect in this server.
          try {
            let notified = 0;
            for (const [uid, info] of onlineByUserId) {
              try {
                io.to(`user:${String(uid)}`).emit('new-message', out);
                notified += 1;
              } catch (e) {
                // ignore per-user emission errors
              }
            }
            console.log(`[send-message] also emitted new-message to ${notified} per-user rooms for message ${out._id}`);
          } catch (e) {
            console.error('[send-message] per-user emit error', e && e.stack ? e.stack : e);
          }
            // Confirm to the sender that the send completed and include the saved message
            try { socket.emit('send-ok', out); } catch (e) {}
        } else {
          io.to(room).emit('new-message', out);
          try {
            const clients = await io.in(room).allSockets();
            console.log(`[send-message] emitted new-message to room ${room} (sockets: ${clients ? clients.size : 0}) for message ${out._id}`);
          } catch (e) {
            console.log(`[send-message] emitted new-message to room ${room} for message ${out._id}`);
          }
          // Confirm to the sender that the send completed
          try { socket.emit('send-ok', out); } catch (e) {}
        }
      } catch (err) {
        console.error('send-message error', err && err.stack ? err.stack : err);
        // Temporarily include error detail in the room-error payload to aid debugging.
        // In production avoid sending internal errors to clients.
        const detail = (err && err.message) ? String(err.message) : String(err);
        socket.emit('room-error', { message: 'Failed to send message', detail });
      }
    });

    socket.on('disconnect', () => {
      const uid = socketToUserId.get(socket.id);
      socketToUserId.delete(socket.id);
      if (uid) {
        const entry = onlineByUserId.get(uid);
        if (entry) {
          entry.count -= 1;
          if (entry.count <= 0) onlineByUserId.delete(uid);
          else onlineByUserId.set(uid, entry);
        }
        io.emit('online-users', Array.from(onlineByUserId.values()).map(u => ({ userId: u.userId, username: u.username, displayName: u.displayName })));
      }
      console.log(`Socket disconnected: ${socket.id} (userId: ${uid})`);
    });

  } catch (err) {
    console.error('Socket connection handler error', err);
  }
});

const PORT = process.env.PORT || 5000;

// Temporary debug endpoint to inspect socket rooms and connected sockets.
// Hit GET /__debug/rooms in your browser or with curl while debugging.
app.get('/__debug/rooms', (req, res) => {
  try {
    const roomsInfo = {};
    const adapterRooms = io.sockets.adapter.rooms;
    for (const [roomName, setOfSockets] of adapterRooms) {
      roomsInfo[roomName] = { size: setOfSockets.size, sockets: Array.from(setOfSockets) };
    }

    const socketsInfo = {};
    for (const [socketId, socketObj] of io.sockets.sockets) {
      socketsInfo[socketId] = { rooms: Array.from(socketObj.rooms), id: socketId, connected: socketObj.connected };
    }

    return res.json({ ok: true, rooms: roomsInfo, sockets: socketsInfo });
  } catch (err) {
    console.error('Debug rooms error', err);
    return res.status(500).json({ ok: false, error: String(err) });
  }
});

server.listen(PORT, () => console.log(`Server listening on ${PORT}`));
