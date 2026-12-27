import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  PORT: Number.parseInt(process.env.PORT || '3000', 10) || 3000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  IS_PROD: process.env.NODE_ENV === 'production',
  MONGODB_URI: (process.env.MONGODB_URI || '').trim(),
  JWT_SECRET: (process.env.JWT_SECRET || '').trim() || ephemeralJwtSecret,
  JWT_SECRET_IS_CONFIGURED: Boolean((process.env.JWT_SECRET || '').trim()),
  JWT_EXPIRES_IN: (process.env.JWT_EXPIRES_IN || '7d').trim(),
  APP_URL: (process.env.APP_URL || '').trim(),
} as const;
