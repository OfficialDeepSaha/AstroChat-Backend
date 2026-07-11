-- =============================================================
-- Chat App — PostgreSQL schema
-- =============================================================
-- Run via:
--   psql -U postgres -d chatapp -f migrations/init.sql
-- or via the helper script:  npm run db:init
-- =============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------- USERS ----------
CREATE TABLE IF NOT EXISTS users (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  email         VARCHAR(255) UNIQUE NOT NULL,
  username      VARCHAR(64)  UNIQUE NOT NULL,
  password_hash VARCHAR(255),                 -- null for OAuth-only users
  avatar_url    TEXT,
  provider      VARCHAR(32)  NOT NULL DEFAULT 'local',  -- local | google
  google_id     VARCHAR(255) UNIQUE,
  is_online     BOOLEAN      NOT NULL DEFAULT false,
  last_seen     TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email    ON users(email);
CREATE INDEX IF NOT EXISTS idx_users_google   ON users(google_id);
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

-- ---------- CONVERSATIONS (1-to-1) ----------
-- Kept simple: one row per unique pair of users (sorted)
CREATE TABLE IF NOT EXISTS conversations (
  id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message  TEXT,
  last_message_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (user_a, user_b)
);

CREATE INDEX IF NOT EXISTS idx_conv_user_a ON conversations(user_a);
CREATE INDEX IF NOT EXISTS idx_conv_user_b ON conversations(user_b);
CREATE INDEX IF NOT EXISTS idx_conv_last_msg ON conversations(last_message_at DESC);

-- ---------- MESSAGES ----------
CREATE TABLE IF NOT EXISTS messages (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID         NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id     UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content         TEXT         NOT NULL,
  delivered_at    TIMESTAMPTZ,
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_msg_conversation_created
  ON messages(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_msg_sender    ON messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_msg_receiver  ON messages(receiver_id);

-- ---------- updated_at trigger ----------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =============================================================
-- Bootstrap data: a small set of starter users so the UI has
-- someone to chat with on first launch.
-- =============================================================
INSERT INTO users (email, username, password_hash, provider)
VALUES
  ('ada@chatapp.dev',    'ada',     NULL, 'local'),
  ('grace@chatapp.dev',  'grace',   NULL, 'local'),
  ('linus@chatapp.dev',  'linus',   NULL, 'local')
ON CONFLICT (email) DO NOTHING;
