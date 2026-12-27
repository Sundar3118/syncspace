import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { env } from '../env.ts';
import { AppError, asyncHandler } from '../errors.ts';
import { User, type IUser } from '../models/User.ts';
import { isValidObjectId } from '../validation.ts';

export interface AuthTokenPayload {
  sub: string;
  email: string;
}

export interface AuthenticatedRequest extends Request {
  userId: string;
  user: IUser;
}

export function signToken(user: Pick<IUser, '_id' | 'email'>): string {
  const payload: AuthTokenPayload = {
    sub: String(user._id),
    email: user.email,
  };
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): AuthTokenPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (typeof decoded !== 'object' || !decoded || typeof decoded.sub !== 'string') {
    throw new AppError(401, 'Invalid authentication token', 'UNAUTHORIZED');
  }
  return {
    sub: decoded.sub,
    email: typeof decoded.email === 'string' ? decoded.email : '',
  };
}

export function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const parts = headerValue.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer') return null;
  return parts[1].trim() || null;
}

export const requireAuth = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  let payload: AuthTokenPayload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new AppError(401, 'Your session has expired. Please sign in again.', 'UNAUTHORIZED');
  }

  if (!isValidObjectId(payload.sub)) {
    throw new AppError(401, 'Invalid session token', 'UNAUTHORIZED');
  }

  const user = await User.findById(payload.sub).select('-passwordHash').lean<IUser>();
  if (!user) {
    throw new AppError(401, 'Account not found. Please sign in again.', 'UNAUTHORIZED');
  }

  (req as AuthenticatedRequest).userId = String(user._id);
  (req as AuthenticatedRequest).user = user;
  next();
});
