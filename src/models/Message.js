import { query, withTransaction } from '../config/db.js';

const orderedPair = (a, b) => (a < b ? [a, b] : [b, a]);

const Message = {
  /**
   * Find or create a 1:1 conversation between two user IDs.
   */
  async getOrCreateConversation(userId1, userId2) {
    const [a, b] = orderedPair(userId1, userId2);
    const found = await query(
      `SELECT * FROM conversations WHERE user_a = $1 AND user_b = $2 LIMIT 1`,
      [a, b],
    );
    if (found.rows[0]) return found.rows[0];

    const ins = await query(
      `INSERT INTO conversations (user_a, user_b) VALUES ($1, $2)
       RETURNING *`,
      [a, b],
    );
    return ins.rows[0];
  },

  /**
   * Insert a new message and bump the conversation's last_message pointer.
   */
  async create({ conversationId, senderId, receiverId, content }) {
    return withTransaction(async (client) => {
      const m = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, receiver_id, content, delivered_at)
         VALUES ($1, $2, $3, $4, NOW())
         RETURNING *`,
        [conversationId, senderId, receiverId, content],
      );
      const msg = m.rows[0];

      await client.query(
        `UPDATE conversations
         SET last_message = $2, last_message_at = $3
         WHERE id = $1`,
        [conversationId, content, msg.created_at],
      );
      return msg;
    });
  },

  /**
   * Paginated history for a 1:1 conversation.
   * Returns rows in chronological order.
   */
  async listForConversation(conversationId, { limit = 50, before = null } = {}) {
    let rows;
    if (before) {
      const r = await query(
        `SELECT m.*, u.username AS sender_username, u.avatar_url AS sender_avatar
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.conversation_id = $1 AND m.created_at < $2
         ORDER BY m.created_at DESC
         LIMIT $3`,
        [conversationId, before, limit],
      );
      rows = r.rows.reverse();
    } else {
      const r = await query(
        `SELECT m.*, u.username AS sender_username, u.avatar_url AS sender_avatar
         FROM messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.conversation_id = $1
         ORDER BY m.created_at ASC
         LIMIT $2`,
        [conversationId, limit],
      );
      rows = r.rows;
    }
    return rows;
  },

  /**
   * All conversations involving a user, with last message + other participant.
   */
  async listConversationsForUser(userId) {
    const r = await query(
      `SELECT
         c.id            AS conversation_id,
         c.last_message,
         c.last_message_at,
         CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END AS other_user_id,
         u.username      AS other_username,
         u.avatar_url    AS other_avatar,
         u.is_online     AS other_is_online,
         u.last_seen     AS other_last_seen,
         (SELECT COUNT(*) FROM messages m
            WHERE m.conversation_id = c.id
              AND m.receiver_id = $1
              AND m.read_at IS NULL) AS unread_count
       FROM conversations c
       JOIN users u
         ON u.id = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END
       WHERE c.user_a = $1 OR c.user_b = $1
       ORDER BY c.last_message_at DESC NULLS LAST`,
      [userId],
    );
    return r.rows;
  },

  async markRead(conversationId, receiverId) {
    await query(
      `UPDATE messages
       SET read_at = NOW()
       WHERE conversation_id = $1
         AND receiver_id = $2
         AND read_at IS NULL`,
      [conversationId, receiverId],
    );
  },

  async markDelivered(conversationId, receiverId) {
    await query(
      `UPDATE messages
       SET delivered_at = NOW()
       WHERE conversation_id = $1
         AND receiver_id = $2
         AND delivered_at IS NULL`,
      [conversationId, receiverId],
    );
  },
};

export default Message;
