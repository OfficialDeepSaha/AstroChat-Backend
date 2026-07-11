import { Server } from 'socket.io';
import Message from '../models/Message.js';
import User from '../models/User.js';
import { verifySocketToken } from '../middleware/auth.js';
import { ping } from '../config/db.js';

/**
 * Map<userId, Set<socketId>> — supports multi-device sessions per user.
 */
const userSockets = new Map();

const addSocket = (userId, socketId) => {
  if (!userSockets.has(userId)) userSockets.set(userId, new Set());
  userSockets.get(userId).add(socketId);
};

const removeSocket = (userId, socketId) => {
  const set = userSockets.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size === 0) {
    userSockets.delete(userId);
    return true; // last socket gone
  }
  return false;
};

const isOnline = (userId) => userSockets.has(userId);

const emitToUser = (userId, event, payload) => {
  const set = userSockets.get(userId);
  if (!set) return;
  for (const sid of set) io.to(sid).emit(event, payload);
};

let io; // populated by init()

export const initSocket = (httpServer, corsOrigin) => {
  io = new Server(httpServer, {
    cors: {
      origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    },
    pingTimeout: 30000,
  });

  // ----- Auth handshake -----
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.query?.token;
      const user = await verifySocketToken(token);
      socket.user = user;
      return next();
    } catch (err) {
      return next(new Error('Unauthorized: ' + err.message));
    }
  });

  io.on('connection', async (socket) => {
    const user = socket.user;
    console.log(`🟢 ${user.username} connected (${socket.id})`);

    addSocket(user.id, socket.id);
    await User.setOnline(user.id, true);

    // Tell everyone this user is now online
    socket.broadcast.emit('user:status', { userId: user.id, isOnline: true, lastSeen: null });
    // Send the freshly-connected user the current online map
    socket.emit('online:list', Array.from(userSockets.keys()));

    // Allow clients to join their own "room" keyed by userId
    socket.join(`user:${user.id}`);

    // ---------- Typing indicator ----------
    socket.on('typing:start', ({ receiverId }) => {
      if (!receiverId) return;
      emitToUser(receiverId, 'typing:update', { userId: user.id, isTyping: true });
    });
    socket.on('typing:stop', ({ receiverId }) => {
      if (!receiverId) return;
      emitToUser(receiverId, 'typing:update', { userId: user.id, isTyping: false });
    });

    // ---------- Send message ----------
    socket.on('message:send', async ({ receiverId, content, clientTempId }, ack) => {
      try {
        if (!receiverId || !content) throw new Error('receiverId and content are required');
        const trimmed = String(content).trim();
        if (!trimmed) throw new Error('content cannot be empty');
        if (trimmed.length > 4000) throw new Error('content too long');
        if (receiverId === user.id) throw new Error('Cannot message yourself');

        const receiver = await User.findById(receiverId);
        if (!receiver) throw new Error('Receiver not found');

        const conv = await Message.getOrCreateConversation(user.id, receiverId);
        const message = await Message.create({
          conversationId: conv.id,
          senderId: user.id,
          receiverId,
          content: trimmed,
        });

        const payload = {
          ...message,
          sender_username: user.username,
          sender_avatar: user.avatar_url,
          clientTempId: clientTempId || null,
        };

        // Echo to sender (so multi-device stays in sync)
        emitToUser(user.id, 'message:new', payload);
        // Deliver to receiver
        if (isOnline(receiverId)) {
          await Message.markDelivered(conv.id, receiverId);
          const delivered = { ...payload, delivered_at: new Date().toISOString() };
          emitToUser(receiverId, 'message:new', delivered);
        }
        ack?.({ ok: true, message: payload });
      } catch (err) {
        ack?.({ ok: false, error: err.message });
      }
    });

    // ---------- Mark as read ----------
    socket.on('message:read', async ({ conversationId, otherUserId }) => {
      try {
        let convId = conversationId;
        if (!convId && otherUserId) {
          const conv = await Message.getOrCreateConversation(user.id, otherUserId);
          convId = conv.id;
        }
        if (!convId) return;
        await Message.markRead(convId, user.id);
        // Tell the other side its messages were just read
        const otherId = otherUserId || null;
        if (otherId) {
          emitToUser(otherId, 'message:read', {
            conversationId: convId,
            readerId: user.id,
            readAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        console.error('message:read error', err);
      }
    });

    // ---------- Disconnect ----------
    socket.on('disconnect', async (reason) => {
      console.log(`🔴 ${user.username} disconnected (${reason})`);
      const wasLast = removeSocket(user.id, socket.id);
      if (wasLast) {
        await User.setOnline(user.id, false);
        io.emit('user:status', { userId: user.id, isOnline: false, lastSeen: new Date().toISOString() });
      }
    });
  });

  return io;
};

export const getIo = () => io;
