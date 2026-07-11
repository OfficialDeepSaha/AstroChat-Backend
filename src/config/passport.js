import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import User from '../models/User.js';

/**
 * Google OAuth 2.0 — only registered when credentials are present.
 * Uses the Authorization-Code flow via Passport.
 */
export const configurePassport = () => {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    console.warn('⚠️  Google OAuth not configured (missing GOOGLE_CLIENT_ID/SECRET). Skipping.');
    return;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback',
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error('No email returned by Google'));

          const avatar = profile.photos?.[0]?.value || null;
          const username = await deriveUsername(profile.displayName || email.split('@')[0]);

          const user = await User.upsertOAuthUser({
            email,
            username,
            avatarUrl: avatar,
            googleId: profile.id,
          });
          return done(null, user);
        } catch (err) {
          return done(err);
        }
      },
    ),
  );
  console.log('🔐 Google OAuth strategy registered');
};

const deriveUsername = async (base) => {
  const clean = String(base)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 32) || `user${Date.now().toString(36)}`;
  let candidate = clean;
  let n = 0;
  // eslint-disable-next-line no-await-in-loop
  while (await User.findByUsername(candidate)) {
    n += 1;
    candidate = `${clean}${n}`;
    if (n > 99) {
      candidate = `${clean}${Date.now().toString(36)}`;
      break;
    }
  }
  return candidate;
};

export default passport;
