import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { connectDatabase, disconnectDatabase } from './server/db.ts';
import { createSyncSpaceServer } from './server/app.ts';
import { env } from './server/env.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap() {
  await connectDatabase();

  const { app, httpServer, io } = createSyncSpaceServer();

  // Remove the API error handler temporarily? No — static/SPA routes sit before fallback error middleware.
  // Mount Vite middleware in development, or serve built dist/ in production.
  const distDir = path.resolve(__dirname, 'dist');
  const useStaticProd = env.IS_PROD || fs.existsSync(path.join(distDir, 'index.html')) && process.env.SERVE_DIST === 'true';

  if (!useStaticProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(env.PORT, '0.0.0.0', () => {
    console.log(`[SyncSpace] Server listening on http://0.0.0.0:${env.PORT} (${env.NODE_ENV})`);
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
