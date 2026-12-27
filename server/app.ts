import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { authRouter } from './routes/auth.ts';
import { usersRouter } from './routes/users.ts';
import { conversationsRouter } from './routes/conversations.ts';
import { notificationsRouter } from './routes/notifications.ts';
import { errorMiddleware } from './errors.ts';
import { attachSocketServer, isAllowedOrigin } from './socket.ts';
import { getDbMode, getDbFallbackReason } from './db.ts';
import { env } from './env.ts';

export function createSyncSpaceServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
        } else {
          callback(new Error('Origin not allowed by CORS'));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Lightweight health endpoint (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    const fallbackReason = getDbFallbackReason();
    res.json({
      status: 'ok',
      service: 'SyncSpace',
      database: getDbMode(),
      ...(fallbackReason ? { databaseNote: fallbackReason } : {}),
      environment: env.NODE_ENV,
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/notifications', notificationsRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  app.use(errorMiddleware);

  const httpServer = http.createServer(app);
  const io = attachSocketServer(httpServer);

  return { app, httpServer, io };
}
