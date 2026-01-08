// server/routes/messages.js
const express = require('express');
const Message = require('../models/Message');
const Room = require('../models/Rooms');
const jwt = require('jsonwebtoken');
const axios = require('axios');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret';

// helper: extract user id from Authorization header token
// Supports legacy JWTs and Clerk session tokens of the form `clerk:<sessionId>`
async function getUserIdFromReq(req) {
  try {
    const auth = req.headers.authorization;
    if (!auth) return null;
    const token = auth.split(' ')[1];
    if (!token) return null;

    if (String(token).startsWith('clerk:')) {
      const sessionId = String(token).slice('clerk:'.length);
      const clerkKey = process.env.CLERK_SECRET_KEY;
      if (!clerkKey) return null;
      try {
        const res = await axios.get(`https://api.clerk.com/v1/sessions/${encodeURIComponent(sessionId)}`, {
          headers: { Authorization: `Bearer ${clerkKey}` }
        });
        const data = res.data || {};
        if (!data || !data.user_id) return null;
        return data.user_id;
      } catch (e) {
        return null;
      }
    }

    const payload = jwt.verify(token, JWT_SECRET);
    return payload.id;
  } catch (e) {
    return null;
  }
}

module.exports = function(io) {
  const router = express.Router();

  // GET messages for a room by room name (room is a URL param)
  router.get('/:room', async (req, res) => {
    const room = req.params.room;
    const limit = parseInt(req.query.limit || '100', 10);
    try {
      const messages = await Message.find({ to: room })
        .sort({ createdAt: -1 })
        .limit(limit)
        .populate('from', 'username name');
      // Normalize messages so each message.from has a `name` field clients can use.
      const normalized = (messages || []).reverse().map(m => {
        const obj = m.toObject ? m.toObject() : m;
        if (obj.from) {
          if (!obj.from.name) {
            const username = obj.from.username || '';
            const part = String(username).split('@')[0] || username;
            obj.from.name = part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
          }
        }
        return obj;
      });
      res.json(normalized);
    } catch (err) {
      console.error('GET /api/messages/:room error', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

  // PUT /api/messages/:id -> edit a message (author only)
  router.put('/:id', async (req, res) => {
    const userId = await getUserIdFromReq(req);
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    const { id } = req.params;
    const { text } = req.body;
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ message: 'text required' });
    try {
      const msg = await Message.findById(id).populate('from', 'username name');
      if (!msg) return res.status(404).json({ message: 'Message not found' });
      if (String(msg.from._id || msg.from) !== String(userId)) return res.status(403).json({ message: 'Not allowed' });
      msg.text = text.trim();
      await msg.save();
      const populated = await msg.populate('from', 'username name');
      const out = populated.toObject ? populated.toObject() : populated;
      // ensure from.name exists
      if (out.from && !out.from.name) {
        const username = out.from.username || '';
        const part = String(username).split('@')[0] || username;
        out.from.name = part.replace(/[.\-_]/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      }
      // emit update to room
      io.to(out.to).emit('message-updated', out);
      // compatibility alias
      io.to(out.to).emit('messageEdited', out);
      try {
        const clients = await io.in(out.to).allSockets();
        console.log(`[PUT /api/messages/:id] emitting message-updated to room ${out.to} (sockets: ${clients ? clients.size : 0}) for message ${out._id}`);
      } catch (e) {
        console.log(`[PUT /api/messages/:id] emitting message-updated to room ${out.to} for message ${out._id}`);
      }

      // Also notify per-user rooms in case some members aren't joined to the room socket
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
          console.log(`[PUT /api/messages/:id] also emitted message-updated to ${roomDoc.members.length} member user rooms for message ${out._id}`);
        }
      } catch (e) {
        console.error('[PUT /api/messages/:id] per-member notify error', e);
      }
      res.json(out);
    } catch (err) {
      console.error('PUT /api/messages/:id error', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

  // DELETE /api/messages/:id -> delete a message (author only)
  router.delete('/:id', async (req, res) => {
    const userId = await getUserIdFromReq(req);
    if (!userId) return res.status(401).json({ message: 'Unauthorized' });
    const { id } = req.params;
    try {
      const msg = await Message.findById(id);
      if (!msg) return res.status(404).json({ message: 'Message not found' });
      // msg.from may be an ObjectId or a populated object { _id, username, name }
      const authorId = String((msg.from && (msg.from._id || msg.from)) || msg.from);
      if (authorId !== String(userId)) return res.status(403).json({ message: 'Not allowed' });
      const room = msg.to;
      await Message.findByIdAndDelete(id);
      io.to(room).emit('message-deleted', { _id: id, room });
      // compatibility alias
      io.to(room).emit('messageDeleted', { _id: id, room });
      try {
        const clients = await io.in(room).allSockets();
        console.log(`[DELETE /api/messages/:id] emitting message-deleted to room ${room} (sockets: ${clients ? clients.size : 0}) for message ${id}`);
      } catch (e) {
        console.log(`[DELETE /api/messages/:id] emitting message-deleted to room ${room} for message ${id}`);
      }

      // Also notify per-user rooms so invited members get the delete event even if not joined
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
          console.log(`[DELETE /api/messages/:id] also emitted message-deleted to ${roomDoc.members.length} member user rooms for message ${id}`);
        }
      } catch (e) {
        console.error('[DELETE /api/messages/:id] per-member notify error', e);
      }
      res.json({ message: 'Deleted' });
    } catch (err) {
      console.error('DELETE /api/messages/:id error', err);
      res.status(500).json({ message: 'Server error' });
    }
  });

  return router;
};
