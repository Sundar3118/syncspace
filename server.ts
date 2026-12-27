import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { connectDatabase, disconnectDatabase } from './server/db.ts';
import { createSyncSpaceServer } from './server/app.ts';
import { env } from './server/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const STATIC_ASSET_EXT_RE =
  /\.(css|js|mjs|cjs|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|json|txt|xml)$/i;

async function bootstrap() {
  // In production, fail fast if MongoDB is unavailable.
  // In development, start connecting immediately in the background so port 3000 opens fast.
  const dbReady = connectDatabase();
  if (env.IS_PROD) {
    await dbReady;
  } else {
    dbReady.catch((err) => {
      console.error('[SyncSpace DB] Initialization failed:', err);
    });
  }

  const { app, httpServer, io, finalizeErrorHandler } = createSyncSpaceServer({
    dbReady: env.IS_PROD ? undefined : dbReady,
  });

  // Resolve dist/ relative to server.ts location (safe regardless of process.cwd())
  const distDir = path.resolve(__dirname, 'dist');
  const assetsDir = path.join(distDir, 'assets');
  const indexHtmlPath = path.join(distDir, 'index.html');
  const hasProdBuild = fs.existsSync(indexHtmlPath);
  const useStaticProd = env.IS_PROD || (hasProdBuild && process.env.SERVE_DIST === 'true');

  if (!useStaticProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (!hasProdBuild) {
      console.error(`[SyncSpace] Production build missing at ${indexHtmlPath}. Run "npm run build" before starting.`);
    }

    // Serve hashed Vite bundles from dist/assets with proper MIME types and 404 on miss
    app.use(
      '/assets',
      express.static(assetsDir, {
        fallthrough: true,
        immutable: true,
        maxAge: '1y',
      })
    );
    app.use('/assets', (_req, res) => {
      res.status(404).type('text/plain').send('Asset not found');
    });

    // Serve remaining static files in dist/ (including dist/src/assets/...)
    app.use(
      express.static(distDir, {
        fallthrough: true,
        index: false,
      })
    );

    // Return 404 (not index.html) for missing static files or /src/assets/* paths
    app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)).*/, (req, res, next) => {
      if (req.path.startsWith('/src/assets/') || STATIC_ASSET_EXT_RE.test(req.path)) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      if (!hasProdBuild) {
        res.status(503).type('text/plain').send('Application build not found');
        return;
      }
      res.sendFile(indexHtmlPath, (err) => {
        if (err) next(err);
      });
    });
  }

  // Register centralized error handler strictly after all API, static, and SPA routes
  finalizeErrorHandler();

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(
      `[SyncSpace] Server listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV}) | dist: ${
        useStaticProd ? distDir : 'vite-dev-middleware'
      }`
    );
  });

  const shutdown = async () => {
    io.close();
    httpServer.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

bootstrap().catch((err) => {
  console.error('[SyncSpace] Fatal startup error:', err);
  process.exit(1);
});
