import { query, withTransaction } from '../config/db.js';

/**
 * User model — thin data-access layer over the `users` table.
 */
const User = {
  async findById(id) {
    const r = await query(
      `SELECT id, email, username, avatar_url, provider, is_online, last_seen, created_at
       FROM users WHERE id = $1`,
      [id],
    );
    return r.rows[0] || null;
  },

  async findByEmail(email) {
    const r = await query(
      `SELECT * FROM users WHERE email = $1 LIMIT 1`,
      [email.toLowerCase()],
    );
    return r.rows[0] || null;
  },

  async findByUsername(username) {
    const r = await query(
      `SELECT * FROM users WHERE username = $1 LIMIT 1`,
      [username.toLowerCase()],
    );
    return r.rows[0] || null;
  },

  async findByGoogleId(googleId) {
    const r = await query(
      `SELECT * FROM users WHERE google_id = $1 LIMIT 1`,
      [googleId],
    );
    return r.rows[0] || null;
  },

  async create({ email, username, passwordHash = null, avatarUrl = null, provider = 'local', googleId = null }) {
    const r = await query(
      `INSERT INTO users (email, username, password_hash, avatar_url, provider, google_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, email, username, avatar_url, provider, is_online, last_seen, created_at`,
      [email.toLowerCase(), username.toLowerCase(), passwordHash, avatarUrl, provider, googleId],
    );
    return r.rows[0];
  },

  async listOthers(currentUserId) {
    const r = await query(
      `SELECT id, username, email, avatar_url, provider, is_online, last_seen
       FROM users
       WHERE id <> $1
       ORDER BY is_online DESC, username ASC`,
      [currentUserId],
    );
    return r.rows;
  },

  async setOnline(id, isOnline) {
    await query(
      `UPDATE users SET is_online = $2, last_seen = NOW() WHERE id = $1`,
      [id, isOnline],
    );
  },

  async updateAvatar(id, avatarUrl) {
    const r = await query(
      `UPDATE users SET avatar_url = $2 WHERE id = $1
       RETURNING id, email, username, avatar_url, provider, is_online, last_seen`,
      [id, avatarUrl],
    );
    return r.rows[0];
  },

  async upsertOAuthUser({ email, username, avatarUrl, googleId }) {
    return withTransaction(async (client) => {
      const existing = await client.query(
        `SELECT * FROM users WHERE google_id = $1 OR email = $2 LIMIT 1`,
        [googleId, email.toLowerCase()],
      );
      if (existing.rows[0]) {
        const u = existing.rows[0];
        // Link google_id if this was originally a local account
        if (!u.google_id) {
          const upd = await client.query(
            `UPDATE users
             SET google_id = $2,
                 avatar_url = COALESCE($3, avatar_url)
             WHERE id = $1
             RETURNING id, email, username, avatar_url, provider, is_online, last_seen`,
            [u.id, googleId, avatarUrl],
          );
          return upd.rows[0];
        }
        // Strip sensitive fields
        const { password_hash, ...safe } = u;
        return safe;
      }
      // New user
      const ins = await client.query(
        `INSERT INTO users (email, username, avatar_url, provider, google_id)
         VALUES ($1, $2, $3, 'google', $4)
         RETURNING id, email, username, avatar_url, provider, is_online, last_seen`,
        [email.toLowerCase(), username.toLowerCase(), avatarUrl, googleId],
      );
      return ins.rows[0];
    });
  },
};

export default User;
