import mongoose from 'mongoose';
import { env } from './env.ts';

export type DbMode = 'atlas' | 'embedded' | 'disconnected';

let currentMode: DbMode = 'disconnected';
let lastFallbackReason: string | null = null;
let memoryServer: { getUri: () => string; stop: () => Promise<boolean> } | null = null;

export function getDbMode(): DbMode {
  return currentMode;
}

export function getDbFallbackReason(): string | null {
  return lastFallbackReason;
}

function summarizeConnectionError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  if (lower.includes('whitelist') || lower.includes('replicasetnoprimary') || lower.includes('could not connect to any servers')) {
    return 'MongoDB Atlas could not be reached. Add 0.0.0.0/0 to Atlas Network Access (IP Access List) to allow cloud preview connections.';
  }
  if (lower.includes('authentication failed') || lower.includes('bad auth')) {
    return 'MongoDB Atlas authentication failed. Check the database username and password in MONGODB_URI.';
  }
  if (lower.includes('querysrv') || lower.includes('enotfound')) {
    return 'MongoDB Atlas hostname could not be resolved. Verify your MONGODB_URI connection string.';
  }
  return 'Could not connect to MongoDB Atlas. Verify your MONGODB_URI and Atlas Network Access settings.';
}

async function startEmbeddedMongo(): Promise<DbMode> {
  const mod = await import('mongodb-memory-server');
  const instance = await mod.MongoMemoryServer.create({
    instance: {
      dbName: 'syncspace',
    },
  });
  memoryServer = instance;
  const embeddedUri = instance.getUri();
  await mongoose.connect(embeddedUri, {
    dbName: 'syncspace',
  });
  currentMode = 'embedded';
  return currentMode;
}

export async function connectDatabase(overrideUri?: string): Promise<DbMode> {
  const targetUri = (overrideUri ?? env.MONGODB_URI).trim();

  if (mongoose.connection.readyState === 1) {
    return currentMode;
  }

  mongoose.set('strictQuery', true);

  if (targetUri) {
    try {
      await mongoose.connect(targetUri, {
        serverSelectionTimeoutMS: 5000,
      });
      currentMode = 'atlas';
      lastFallbackReason = null;
      console.log('[SyncSpace DB] Connected to MongoDB via MONGODB_URI');
      return currentMode;
    } catch (err) {
      const reason = summarizeConnectionError(err);
      if (env.IS_PROD) {
        throw new Error(reason);
      }
      // Clean up any partial Mongoose state before switching to local embedded MongoDB
      await mongoose.disconnect().catch(() => {});
      lastFallbackReason = reason;
      console.warn(`[SyncSpace DB] ${reason}`);
      console.warn('[SyncSpace DB] Falling back to embedded local MongoDB so preview remains available.');
      return startEmbeddedMongo();
    }
  }

  if (env.IS_PROD) {
    throw new Error(
      'MONGODB_URI is required in production. Please configure your MongoDB Atlas connection string.'
    );
  }

  lastFallbackReason = null;
  await startEmbeddedMongo();
  console.log(
    '[SyncSpace DB] Connected to embedded local MongoDB (set MONGODB_URI in Secrets or .env for MongoDB Atlas persistence)'
  );
  return currentMode;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  currentMode = 'disconnected';
  lastFallbackReason = null;
}
