import { Router } from 'express';
import passport from 'passport';
import {
  signup,
  login,
  googleIdTokenLogin,
  googleOAuthCallback,
  me,
} from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.post('/signup',            signup);
router.post('/login',             login);
router.post('/google',            googleIdTokenLogin);   // ID-token flow (web)
router.get ('/google',            passport.authenticate('google', { scope: ['profile', 'email'] }));
router.get ('/google/callback',   passport.authenticate('google', { session: false, failureRedirect: `${process.env.CLIENT_ORIGIN}/login?error=google` }), googleOAuthCallback);
router.get ('/me',                requireAuth, me);

export default router;
