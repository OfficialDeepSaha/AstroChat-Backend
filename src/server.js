import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';

import { ping } from './config/db.js';
import { configurePassport } from './config/passport.js';
import passport from 'passport';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { initSocket } from './socket/index.js';
import authRoutes from './routes/auth.js';
import messageRoutes from './routes/messages.js';

dotenv.config();

const app = express();
const httpServer = http.createServer(app);

const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

// ----- Global middleware -----
app.use(helmet({ crossSiteEmbedderPolicy: false }));
app.use(cors({ origin: CLIENT_ORIGIN.split(',').map((s) => s.trim()), credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate-limit auth endpoints (brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth attempts, please slow down' },
});

// Passport (Google OAuth flow)
configurePassport();
app.use(passport.initialize());

// ----- Health check -----
app.get('/api/health', async (_req, res) => {
  try {
    const dbOk = await ping();
    res.json({
      status: 'ok',
      uptime: process.uptime(),
      db: dbOk ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({ status: 'degraded', db: 'down', error: err.message });
  }
});

// ----- Routes -----
app.use('/api/auth',     authLimiter, authRoutes);
app.use('/api',                     messageRoutes);

// ----- 404 + error handler -----
app.use(notFound);
app.use(errorHandler);

// ----- Socket.io -----
initSocket(httpServer, CLIENT_ORIGIN);

// ----- Start -----
const start = async () => {
  try {
    const dbOk = await ping();
    if (!dbOk) throw new Error('Database ping failed');
    console.log('✅ Database reachable');
  } catch (err) {
    console.error('❌ Cannot reach PostgreSQL. Did you run `npm run db:init` ?');
    console.error('   ', err.message);
    process.exit(1);
  }

  httpServer.listen(PORT, () => {
    console.log(`\n🚀  Chat backend ready`);
    console.log(`    http://localhost:${PORT}`);
    console.log(`    CORS origin: ${CLIENT_ORIGIN}`);
  });
};

// Graceful shutdown
const shutdown = async (signal) => {
  console.log(`\n${signal} received, closing server…`);
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
