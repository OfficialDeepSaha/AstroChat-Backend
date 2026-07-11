# Pulse — Real-time Chat

A modern, full-stack real-time chat application built with:

- **Frontend:** React 18 + Vite + Tailwind CSS + Socket.io-client
- **Backend:** Node.js + Express + Socket.io + PostgreSQL
- **Auth:** Local (email + password, bcrypt) and Google (ID-token & OAuth-code flows)

> Repository layout
>
> ```
> chat-app/
> ├── backend/    Node.js + Express + Socket.io API
> └── frontend/   React + Vite + Tailwind client
> ```

---

## ✨ Features

| Capability | Status |
| --- | --- |
| Real-time messaging via **Socket.io** | ✅ |
| **Manual** signup/login (bcrypt + JWT) | ✅ |
| **Google** sign-in (ID-token + Passport OAuth code) | ✅ |
| Persistent message history (PostgreSQL) | ✅ |
| Typing indicator | ✅ |
| Online / offline presence | ✅ |
| Read & delivered receipts | ✅ |
| Multi-device session per user | ✅ |
| Searchable user list | ✅ |
| Mobile responsive UI | ✅ |
| Rate-limited auth endpoints | ✅ |

---

## 1. Prerequisites

| Tool | Version |
| --- | --- |
| Node.js | ≥ 18 |
| npm | ≥ 9 (or pnpm / yarn) |
| PostgreSQL | ≥ 13 |

---

## 2. Database setup

```bash
# Create the database
psql -U postgres -c "CREATE DATABASE chatapp;"
```

The schema is applied automatically by:

```bash
cd backend
npm install
cp .env.example .env       # then edit values
npm run db:init             # idempotent
# or, to drop & rebuild:  npm run db:reset
```

A handful of seed users (`ada`, `grace`, `linus`) are inserted so the UI has someone to chat with on first run.

---

## 3. Backend setup

```bash
cd backend
npm install
cp .env.example .env
```

Edit **`backend/.env`**:

```env
# Server
PORT=5000
CLIENT_ORIGIN=http://localhost:5173

# PostgreSQL
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/chatapp
# (or use DB_HOST / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD)

# JWT
JWT_SECRET=please-change-me-to-a-long-random-string
JWT_EXPIRES_IN=7d

# Google OAuth — leave blank to disable Google login
GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxx
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
GOOGLE_WEB_CLIENT_ID=xxx.apps.googleusercontent.com
```

Start:

```bash
npm run dev
# Server on http://localhost:5000
# Health:  http://localhost:5000/api/health
```

### Google OAuth — getting credentials

1. Visit <https://console.cloud.google.com/apis/credentials>
2. **Create OAuth client ID** → *Web application*
3. Authorised JavaScript origins:
   - `http://localhost:5173`
4. Authorised redirect URIs:
   - `http://localhost:5000/api/auth/google/callback`
5. Copy the **Client ID** and **Client secret** into `.env`.
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — used by the backend.
   - `GOOGLE_WEB_CLIENT_ID` — copy the same Client ID; used by `@react-oauth/google` for the ID-token flow.

### REST API

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | – | Create account, returns `{ token, user }` |
| `POST` | `/api/auth/login` | – | Email/username + password |
| `POST` | `/api/auth/google` | – | Body `{ idToken }` (web ID-token) |
| `GET`  | `/api/auth/google` | – | Starts Passport OAuth-code flow |
| `GET`  | `/api/auth/google/callback` | – | OAuth-code callback |
| `GET`  | `/api/auth/me` | ✅ | Current user |
| `GET`  | `/api/users` | ✅ | All other users |
| `GET`  | `/api/conversations` | ✅ | User's conversation list |
| `GET`  | `/api/conversations/:userId/messages` | ✅ | Message history |
| `POST` | `/api/conversations/:userId/read` | ✅ | Mark thread as read |
| `POST` | `/api/messages` | ✅ | REST fallback to send a message |
| `GET`  | `/api/health` | – | Health probe |

### Socket.io events

**Client → Server**

| Event | Payload |
| --- | --- |
| `message:send` | `{ receiverId, content, clientTempId? }` → ack `{ ok, message?, error? }` |
| `typing:start` | `{ receiverId }` |
| `typing:stop`  | `{ receiverId }` |
| `message:read` | `{ conversationId?, otherUserId }` |

**Server → Client**

| Event | Payload |
| --- | --- |
| `online:list`     | `[userId, ...]` |
| `user:status`     | `{ userId, isOnline, lastSeen }` |
| `message:new`     | Full message row, plus `clientTempId` if known |
| `typing:update`   | `{ userId, isTyping }` |
| `message:read`    | `{ conversationId, readerId, readAt }` |

---

## 4. Frontend setup

```bash
cd frontend
npm install
cp .env.example .env
```

Edit **`frontend/.env`**:

```env
VITE_API_URL=http://localhost:5000
VITE_GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
```

Start:

```bash
npm run dev
# Open http://localhost:5173
```

Build for production:

```bash
npm run build
npm run preview      # serve the built bundle
```

---

## 5. End-to-end test

1. Open <http://localhost:5173>
2. Create an account (or sign in with Google) — *Sign up*
3. In another browser / private window, sign in as one of the seed users, e.g. **`ada`**.  
   (You can sign up a quick password for them, or use the manual login form after creating their password via `psql`.)
4. Pick the first user from the sidebar → type a message.
5. Observe: typing indicator, instant delivery, blue double-tick (read receipt), online dot.

---

## 6. Design decisions

- **PostgreSQL** for storage: production-grade, supports `gen_random_uuid()` via `pgcrypto`, easy to scale.
- **JWT in `Authorization: Bearer …`** (not cookies) — keeps the API stateless and works identically for native/wrapper clients. The browser stores the token in `localStorage`; on 401 we auto-redirect to `/login`.
- **Socket.io auth in handshake** — same JWT verified in REST, so the WS channel is just as secure.
- **Multi-device per user** — a `userId → Set<socketId>` map. The user stays "online" until their last socket disconnects.
- **One-to-one conversations table** — keeps schema simple; `UNIQUE(user_a, user_b)` plus canonical (sorted) ordering makes "find or create" trivial.
- **Optimistic UI** — outgoing messages get a `clientTempId` and are reconciled when the server echoes them back. This makes the UI feel instant even on slow networks.
- **Google sign-in supports both flows**:
  - `@react-oauth/google` ID-token (primary on the web, no redirect).
  - Passport authorization-code (available for future native apps and as a fallback).
- **No dummy / hardcoded auth** — every account is real (manual or Google) and persisted.

## 7. Assumptions

- One-to-one chat only (group chat is a natural extension — see below).
- Users are pre-existing contacts — the app does not include friend requests / invite links.
- "Read receipt" = the receiver opened the conversation while online, and the socket sent `message:read`. (A `delivered_at` column is also written when the receiver is online at delivery time.)
- Frontend assumes the backend at `VITE_API_URL` (default `http://localhost:5000`).

## 8. Possible next steps

- Group chats (extend `conversations` with `is_group` + `conversation_members`).
- File / image attachments (S3 or local disk + signed URLs).
- Push notifications when the user is offline.
- Message edit / delete.
- Pagination / infinite scroll for older messages.

---

## 9. Project scripts

### Backend

| Command | What it does |
| --- | --- |
| `npm run dev`        | Start with nodemon |
| `npm start`          | Start in production mode |
| `npm run db:init`    | Apply migration (idempotent) |
| `npm run db:reset`   | Drop & recreate chat tables, then migrate |

### Frontend

| Command | What it does |
| --- | --- |
| `npm run dev`     | Vite dev server on :5173 |
| `npm run build`   | Production bundle in `dist/` |
| `npm run preview` | Serve the built bundle |

---

## 10. Folder structure

```
backend/
├── migrations/init.sql         # PostgreSQL schema + seed
└── src/
    ├── config/{db,passport}.js
    ├── controllers/{auth,message}Controller.js
    ├── middleware/{auth,errorHandler}.js
    ├── models/{User,Message}.js
    ├── routes/{auth,messages}.js
    ├── socket/index.js          # Socket.io
    ├── utils/initDb.js          # migration runner
    └── server.js

frontend/
└── src/
    ├── components/{Avatar,MessageBubble,TypingIndicator}.jsx
    ├── context/{Auth,Socket}Context.jsx
    ├── hooks/useEscapeKey.js
    ├── pages/{Login,Signup,Chat,OAuthCallback}.jsx
    ├── services/api.js
    ├── styles/index.css
    ├── utils/format.js
    ├── App.jsx
    └── main.jsx
```

---

## 11. License

MIT — do whatever, just don't blame me.
