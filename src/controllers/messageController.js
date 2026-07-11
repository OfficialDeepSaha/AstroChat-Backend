import { query } from '../config/db.js';
import Message from '../models/Message.js';
import User from '../models/User.js';
import { HttpError } from '../middleware/errorHandler.js';

/**
 * POST /api/messages
 * body: { receiverId, content }
 *
 * The socket layer also creates messages in real time, but we expose this
 * REST endpoint so non-socket clients (e.g. the mobile wrapper) can still send.
 */
export const sendMessage = async (req, res, next) => {
  try {
    const { receiverId, content } = req.body || {};
    if (!receiverId || !content) throw new HttpError(400, 'receiverId and content are required');
    if (String(content).trim().length === 0) throw new HttpError(400, 'content cannot be empty');
    if (String(content).length > 4000) throw new HttpError(400, 'content too long (max 4000 chars)');
    if (receiverId === req.user.id) throw new HttpError(400, 'Cannot send messages to yourself');

    const receiver = await User.findById(receiverId);
    if (!receiver) throw new HttpError(404, 'Receiver not found');

    const conv = await Message.getOrCreateConversation(req.user.id, receiverId);
    const msg = await Message.create({
      conversationId: conv.id,
      senderId: req.user.id,
      receiverId,
      content: String(content).trim(),
    });

    // Attach sender info for clients that don't need a separate fetch
    const r = await query(
      `SELECT m.*, u.username AS sender_username, u.avatar_url AS sender_avatar
       FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = $1`,
      [msg.id],
    );
    res.status(201).json({ message: r.rows[0] });
  } catch (err) { next(err); }
};

/**
 * GET /api/conversations
 * Returns the current user's conversation list.
 */
export const listConversations = async (req, res, next) => {
  try {
    const rows = await Message.listConversationsForUser(req.user.id);
    res.json({ conversations: rows });
  } catch (err) { next(err); }
};

/**
 * GET /api/conversations/:userId/messages?limit=50&before=ISO_DATE
 * Returns the message history with another user.
 */
export const listMessages = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const limit  = Math.min(Number(req.query.limit) || 50, 200);
    const before = req.query.before || null;

    const other = await User.findById(userId);
    if (!other) throw new HttpError(404, 'User not found');

    const conv = await Message.getOrCreateConversation(req.user.id, userId);
    const messages = await Message.listForConversation(conv.id, { limit, before });

    // Mark incoming messages as read when the user opens the thread
    await Message.markRead(conv.id, req.user.id);

    res.json({
      conversationId: conv.id,
      otherUser: {
        id: other.id, username: other.username, avatarUrl: other.avatar_url,
        isOnline: other.is_online, lastSeen: other.last_seen,
      },
      messages,
    });
  } catch (err) { next(err); }
};

/**
 * POST /api/conversations/:userId/read
 * Marks all messages in this conversation as read.
 */
export const markRead = async (req, res, next) => {
  try {
    const conv = await Message.getOrCreateConversation(req.user.id, req.params.userId);
    await Message.markRead(conv.id, req.user.id);
    res.json({ ok: true });
  } catch (err) { next(err); }
};

/**
 * GET /api/users — list of other users (for the sidebar).
 */
export const listUsers = async (req, res, next) => {
  try {
    const users = await User.listOthers(req.user.id);
    res.json({
      users: users.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        avatarUrl: u.avatar_url,
        isOnline: u.is_online,
        lastSeen: u.last_seen,
      })),
    });
  } catch (err) { next(err); }
};
