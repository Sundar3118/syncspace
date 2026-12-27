import { Router } from 'express';
import { User, type IUser } from '../models/User.ts';
import { asyncHandler } from '../errors.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { serializeUser } from '../serializers.ts';

const usersRouter = Router();

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

usersRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const filter: Record<string, unknown> = {
      _id: { $ne: userId },
    };

    if (rawQuery) {
      const safeRegex = new RegExp(escapeRegex(rawQuery), 'i');
      filter.$or = [{ name: safeRegex }, { email: safeRegex }, { title: safeRegex }];
    }

    const users = await User.find(filter)
      .select('-passwordHash')
      .sort({ name: 1 })
      .limit(50)
      .lean<IUser[]>();

    res.json({
      users: users.map((u) => serializeUser(u)),
    });
  })
);

export { usersRouter };
