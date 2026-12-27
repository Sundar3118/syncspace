import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

function getCliPort(): number | null {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = Number.parseInt(args[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    if (arg.startsWith('--port=')) {
      const parsed = Number.parseInt(arg.slice('--port='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
const cliPort = getCliPort();

export const env = {
  PORT: cliPort || Number.parseInt(process.env.PORT || '3000', 10) || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_PROD: process.env.NODE_ENV === 'production',
  MONGODB_URI: (process.env.MONGODB_URI || '').trim(),
  JWT_SECRET: (process.env.JWT_SECRET || '').trim() || ephemeralJwtSecret,
  JWT_SECRET_IS_CONFIGURED: Boolean((process.env.JWT_SECRET || '').trim()),
  JWT_EXPIRES_IN: (process.env.JWT_EXPIRES_IN || '7d').trim(),
  APP_URL: (process.env.APP_URL || '').trim(),
} as const;
