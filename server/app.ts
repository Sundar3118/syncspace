import http from 'node:http';
import express, { type Request, type Response, type NextFunction } from 'express';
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

function apiCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;

  if (!isAllowedOrigin(origin, host)) {
    res.status(403).json({
      error: 'Origin not allowed',
      code: 'CORS_FORBIDDEN',
    });
    return;
  }

  cors({
    origin: origin ? true : false,
    credentials: true,
  })(req, res, next);
}

export function createSyncSpaceServer(options: { dbReady?: Promise<unknown> } = {}) {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview & same-origin assets
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Apply CORS strictly to /api routes so static assets (/assets/*) are never blocked
  app.use('/api', apiCorsMiddleware);

  // Lightweight health endpoint (always responds immediately; no secrets exposed)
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

  // Ensure DB initialization finishes before serving data routes during fast dev startup
  if (options.dbReady) {
    const dbReady = options.dbReady;
    app.use('/api', (_req, _res, next) => {
      dbReady.then(() => next()).catch(next);
    });
  }

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/notifications', notificationsRouter);

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  const httpServer = http.createServer(app);
  const io = attachSocketServer(httpServer);

  function finalizeErrorHandler(): void {
    app.use(errorMiddleware);
  }

  return { app, httpServer, io, finalizeErrorHandler };
}
