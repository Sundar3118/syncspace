import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { User, pickAvatarColor, type IUser } from '../models/User.ts';
import { AppError, asyncHandler } from '../errors.ts';
import { loginSchema, registerSchema, updateProfileSchema } from '../validation.ts';
import { requireAuth, signToken, type AuthenticatedRequest } from '../middleware/auth.ts';
import { serializeUser } from '../serializers.ts';
import { getSocketIO } from '../messagingService.ts';

const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.', code: 'RATE_LIMITED' },
});

authRouter.post(
  '/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const data = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: data.email }).select('_id').lean();
    if (existing) {
      throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      name: data.name,
      email: data.email,
      passwordHash,
      title: data.title?.trim() || 'Team Member',
      avatarColor: pickAvatarColor(data.email),
    });

    const token = signToken(user);
    const publicUser = serializeUser(user.toObject() as IUser);

    // Let connected teammates discover the new workspace member if they search/refresh
    const io = getSocketIO();
    if (io) {
      io.emit('user:joined', publicUser);
    }

    res.status(201).json({
      token,
      user: publicUser,
    });
  })
);

authRouter.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const data = loginSchema.parse(req.body);
    const user = await User.findOne({ email: data.email })
      .select('+passwordHash')
      .lean<IUser>();

    if (!user) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const isMatch = await bcrypt.compare(data.password, user.passwordHash);
    if (!isMatch) {
      throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const token = signToken(user);
    res.json({
      token,
      user: serializeUser(user),
    });
  })
);

authRouter.post(
  '/logout',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    await User.findByIdAndUpdate(userId, {
      $set: { lastSeen: new Date() },
    });
    res.json({ ok: true });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { user } = req as AuthenticatedRequest;
    res.json({ user: serializeUser(user) });
  })
);

authRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const data = updateProfileSchema.parse(req.body);

    const updates: Record<string, unknown> = {};
    if (data.name !== undefined) updates.name = data.name;
    if (data.title !== undefined) updates.title = data.title || 'Team Member';
    if (data.bio !== undefined) updates.bio = data.bio;
    if (data.avatarColor !== undefined) updates.avatarColor = data.avatarColor;

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    )
      .select('-passwordHash')
      .lean<IUser>();

    if (!updated) {
      throw new AppError(404, 'Account not found', 'NOT_FOUND');
    }

    const publicUser = serializeUser(updated);
    const io = getSocketIO();
    if (io) {
      io.emit('user:updated', publicUser);
    }

    res.json({ user: publicUser });
  })
);

export { authRouter };
