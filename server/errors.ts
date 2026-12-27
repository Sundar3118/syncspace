import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';

export class AppError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.length ? `${firstIssue.path.join('.')}: ` : ''}${firstIssue.message}`
      : 'Validation failed';
    res.status(400).json({
      error: message,
      code: 'VALIDATION_ERROR',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      error: 'Invalid resource identifier',
      code: 'INVALID_ID',
    });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      error: 'Database validation failed',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  const maybeErr = err as { code?: number; name?: string; message?: string };
  if (maybeErr?.code === 11000) {
    res.status(409).json({
      error: 'A record with that unique value already exists',
      code: 'DUPLICATE_KEY',
    });
    return;
  }

  if (maybeErr?.name === 'JsonWebTokenError' || maybeErr?.name === 'TokenExpiredError') {
    res.status(401).json({
      error: 'Your session is invalid or has expired. Please sign in again.',
      code: 'UNAUTHORIZED',
    });
    return;
  }

  console.error('[SyncSpace Error]', err);
  res.status(500).json({
    error: 'An unexpected server error occurred',
    code: 'INTERNAL_ERROR',
  });
}
