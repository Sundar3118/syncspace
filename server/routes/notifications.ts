import { Router } from 'express';
import mongoose from 'mongoose';
import { Notification, type INotification } from '../models/Notification.ts';
import { AppError, asyncHandler } from '../errors.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { serializeNotification } from '../serializers.ts';
import { isValidObjectId } from '../validation.ts';

const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const docs = await Notification.find({
      userId: new mongoose.Types.ObjectId(userId),
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean<INotification[]>();

    const unreadCount = await Notification.countDocuments({
      userId: new mongoose.Types.ObjectId(userId),
      isRead: false,
    });

    res.json({
      notifications: docs.map((n) => serializeNotification(n)),
      unreadCount,
    });
  })
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    await Notification.updateMany(
      { userId: new mongoose.Types.ObjectId(userId), isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ ok: true });
  })
);

notificationsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const id = String(req.params.id);
    if (!isValidObjectId(id)) {
      throw new AppError(400, 'Invalid notification ID', 'INVALID_ID');
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, userId: new mongoose.Types.ObjectId(userId) },
      { $set: { isRead: true } },
      { returnDocument: 'after' }
    ).lean<INotification>();

    if (!updated) {
      throw new AppError(404, 'Notification not found', 'NOT_FOUND');
    }

    res.json({ notification: serializeNotification(updated) });
  })
);

notificationsRouter.delete(
  '/',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    await Notification.deleteMany({ userId: new mongoose.Types.ObjectId(userId) });
    res.json({ ok: true });
  })
);

export { notificationsRouter };
