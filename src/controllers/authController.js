import bcrypt from 'bcryptjs';
import validator from 'validator';
import { OAuth2Client } from 'google-auth-library';
import User from '../models/User.js';
import { signToken } from '../middleware/auth.js';
import { HttpError } from '../middleware/errorHandler.js';

const googleClient = new OAuth2Client(process.env.GOOGLE_WEB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID);

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

const publicUser = (u) => ({
  id: u.id,
  email: u.email,
  username: u.username,
  avatarUrl: u.avatar_url,
  provider: u.provider,
  isOnline: u.is_online,
  lastSeen: u.last_seen,
  createdAt: u.created_at,
});

/* ---------------- Local signup / login ---------------- */

export const signup = async (req, res, next) => {
  try {
    const { email, username, password } = req.body || {};
    if (!email || !username || !password) {
      throw new HttpError(400, 'email, username and password are required');
    }
    if (!validator.isEmail(email))           throw new HttpError(400, 'Invalid email');
    if (!USERNAME_RE.test(username))         throw new HttpError(400, 'Username must be 3–32 chars, lowercase letters/numbers/underscore');
    if (password.length < 6)                 throw new HttpError(400, 'Password must be at least 6 characters');

    const exists = await User.findByEmail(email);
    if (exists) throw new HttpError(409, 'Email already in use');

    const usernameTaken = await User.findByUsername(username);
    if (usernameTaken) throw new HttpError(409, 'Username already taken');

    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ email, username, passwordHash: hash });
    const token = signToken(user);

    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) { next(err); }
};

export const login = async (req, res, next) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) throw new HttpError(400, 'identifier and password are required');

    const user =
      (identifier.includes('@') ? await User.findByEmail(identifier)
                                : await User.findByUsername(identifier));

    if (!user || !user.password_hash) {
      throw new HttpError(401, 'Invalid credentials');
    }
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) throw new HttpError(401, 'Invalid credentials');

    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) { next(err); }
};

/* ---------------- Google — ID token (web client) ---------------- */

export const googleIdTokenLogin = async (req, res, next) => {
  try {
    const { idToken } = req.body || {};
    if (!idToken) throw new HttpError(400, 'idToken is required');
    if (!process.env.GOOGLE_WEB_CLIENT_ID && !process.env.GOOGLE_CLIENT_ID) {
      throw new HttpError(500, 'Google OAuth is not configured on the server');
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_WEB_CLIENT_ID || process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload.email || !payload.email_verified) {
      throw new HttpError(401, 'Google account email is not verified');
    }

    const avatar = payload.picture || null;
    const baseUsername = (payload.name || payload.email.split('@')[0])
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 32) || `user${Date.now().toString(36)}`;

    // Ensure unique username
    let username = baseUsername;
    let n = 0;
    while (await User.findByUsername(username)) {
      n += 1;
      username = `${baseUsername}${n}`;
      if (n > 99) { username = `${baseUsername}${Date.now().toString(36)}`; break; }
    }

    const user = await User.upsertOAuthUser({
      email: payload.email,
      username,
      avatarUrl: avatar,
      googleId: payload.sub,
    });
    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    if (err.message?.includes('Wrong recipient')) {
      return next(new HttpError(401, 'Google token audience mismatch'));
    }
    next(err);
  }
};

/* ---------------- Google — Authorization Code (passport) ---------------- */

export const googleOAuthCallback = (req, res) => {
  // Passport has populated req.user
  const token = signToken(req.user);
  const redirectTo = `${process.env.CLIENT_ORIGIN}/oauth-callback#token=${encodeURIComponent(token)}`;
  res.redirect(redirectTo);
};

export const me = async (req, res) => {
  res.json({ user: publicUser(req.user) });
};
