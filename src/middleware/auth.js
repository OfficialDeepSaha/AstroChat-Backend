import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-secret-change-me';

/**
 * Verifies the JWT in the Authorization header (or socket handshake).
 * Sets `req.user` and `socket.user` on success.
 */
export const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const token =
      (header.startsWith('Bearer ') && header.slice(7)) ||
      req.cookies?.token ||
      null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ error: 'User no longer exists' });
    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
};

/**
 * For socket.io — verify JWT in handshake.auth.token.
 * Returns the user object or throws.
 */
export const verifySocketToken = async (token) => {
  if (!token) throw new Error('No token provided');
  const payload = jwt.verify(token, JWT_SECRET);
  const user = await User.findById(payload.sub);
  if (!user) throw new Error('User not found');
  return user;
};

export const signToken = (user) =>
  jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
