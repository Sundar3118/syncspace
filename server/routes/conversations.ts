import { Router } from 'express';
import mongoose from 'mongoose';
import { Conversation, buildDirectKey, type IConversation } from '../models/Conversation.ts';
import { Message, type IMessage } from '../models/Message.ts';
import { User, type IUser } from '../models/User.ts';
import { AppError, asyncHandler } from '../errors.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  addMembersSchema,
  createDirectSchema,
  createGroupSchema,
  editMessageSchema,
  isValidObjectId,
  sendMessageSchema,
  updateGroupSchema,
} from '../validation.ts';
import {
  createAndBroadcastMessage,
  createAndEmitNotification,
  deleteAndBroadcastMessage,
  editAndBroadcastMessage,
  emitConversationToMembers,
  getAuthorizedConversation,
  getSocketIO,
  loadPopulatedConversation,
  markConversationReadAndBroadcast,
} from '../messagingService.ts';
import { serializeConversation, serializeMessage } from '../serializers.ts';

const conversationsRouter = Router();

conversationsRouter.use(requireAuth);

// List all conversations belonging to the authenticated user
conversationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const conversations = await Conversation.find({
      participants: new mongoose.Types.ObjectId(userId),
    })
      .populate('participants', '-passwordHash')
      .sort({ updatedAt: -1 })
      .lean<Array<IConversation & { participants: IUser[] }>>();

    res.json({
      conversations: conversations.map((c) => serializeConversation(c, userId)),
    });
  })
);

// Get a single conversation (authorized members only)
conversationsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    await getAuthorizedConversation(convId, userId);
    const populated = await loadPopulatedConversation(convId);
    if (!populated) {
      throw new AppError(404, 'Conversation not found', 'NOT_FOUND');
    }
    res.json({ conversation: serializeConversation(populated, userId) });
  })
);

// Start or retrieve a 1-to-1 conversation
conversationsRouter.post(
  '/direct',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const { userId: peerId } = createDirectSchema.parse(req.body);

    if (peerId === userId) {
      throw new AppError(400, 'Cannot start a direct conversation with yourself', 'INVALID_PEER');
    }

    const peer = await User.findById(peerId).select('-passwordHash').lean<IUser>();
    if (!peer) {
      throw new AppError(404, 'Team member not found', 'NOT_FOUND');
    }

    const directKey = buildDirectKey(userId, peerId);
    let conv = await Conversation.findOne({ directKey });
    let created = false;

    if (!conv) {
      try {
        conv = await Conversation.create({
          type: 'direct',
          name: '',
          description: '',
          participants: [
            new mongoose.Types.ObjectId(userId),
            new mongoose.Types.ObjectId(peerId),
          ],
          admins: [
            new mongoose.Types.ObjectId(userId),
            new mongoose.Types.ObjectId(peerId),
          ],
          createdBy: new mongoose.Types.ObjectId(userId),
          directKey,
          unreadCounts: new Map<string, number>([
            [userId, 0],
            [peerId, 0],
          ]),
        });
        created = true;
      } catch (err) {
        // Race-condition safety on unique directKey
        const maybeDup = err as { code?: number };
        if (maybeDup?.code === 11000) {
          conv = await Conversation.findOne({ directKey });
        } else {
          throw err;
        }
      }
    }

    const convId = String(conv!._id);
    const io = getSocketIO();
    if (io) {
      io.in(`user:${userId}`).socketsJoin(`conv:${convId}`);
      io.in(`user:${peerId}`).socketsJoin(`conv:${convId}`);
    }

    if (created) {
      await emitConversationToMembers(convId, 'conversation:created');
    }

    const populated = await loadPopulatedConversation(convId);
    res.status(created ? 201 : 200).json({
      conversation: serializeConversation(populated!, userId),
    });
  })
);

// Create a group conversation
conversationsRouter.post(
  '/group',
  asyncHandler(async (req, res) => {
    const { userId, user } = req as AuthenticatedRequest;
    const data = createGroupSchema.parse(req.body);

    const uniqueIds = Array.from(new Set([userId, ...data.memberIds]));
    const validUsers = await User.find({
      _id: { $in: uniqueIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select('_id')
      .lean<Array<{ _id: mongoose.Types.ObjectId }>>();

    const participantObjectIds = validUsers.map((u) => u._id);
    if (participantObjectIds.length < 2) {
      throw new AppError(400, 'Please add at least one other member to create a group', 'MIN_MEMBERS');
    }

    const unreadCounts = new Map<string, number>();
    for (const pid of participantObjectIds) {
      unreadCounts.set(String(pid), 0);
    }

    const conv = await Conversation.create({
      type: 'group',
      name: data.name,
      description: data.description || '',
      participants: participantObjectIds,
      admins: [new mongoose.Types.ObjectId(userId)],
      createdBy: new mongoose.Types.ObjectId(userId),
      unreadCounts,
    });

    const convId = String(conv._id);
    const io = getSocketIO();
    for (const pid of participantObjectIds) {
      const pidStr = String(pid);
      if (io) {
        io.in(`user:${pidStr}`).socketsJoin(`conv:${convId}`);
      }
      if (pidStr !== userId) {
        await createAndEmitNotification({
          userId: pidStr,
          type: 'group_added',
          title: `Added to ${data.name}`,
          body: `${user.name} created a new group conversation with you.`,
          conversationId: convId,
          actorId: userId,
        });
      }
    }

    await emitConversationToMembers(convId, 'conversation:created');
    const populated = await loadPopulatedConversation(convId);

    res.status(201).json({
      conversation: serializeConversation(populated!, userId),
    });
  })
);

// Update group details (admins only)
conversationsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const { userId, user } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const conv = await getAuthorizedConversation(convId, userId);

    if (conv.type !== 'group') {
      throw new AppError(400, 'Only group conversations can be updated', 'NOT_GROUP');
    }
    const isAdmin = conv.admins.some((a) => String(a) === userId);
    if (!isAdmin) {
      throw new AppError(403, 'Only group admins can update group settings', 'FORBIDDEN');
    }

    const data = updateGroupSchema.parse(req.body);
    if (data.name !== undefined) conv.name = data.name;
    if (data.description !== undefined) conv.description = data.description;
    await conv.save();

    await emitConversationToMembers(convId, 'conversation:updated');

    const others = conv.participants.map((p) => String(p)).filter((p) => p !== userId);
    await Promise.all(
      others.map((oid) =>
        createAndEmitNotification({
          userId: oid,
          type: 'group_updated',
          title: `${conv.name} updated`,
          body: `${user.name} updated group details.`,
          conversationId: convId,
          actorId: userId,
        })
      )
    );

    const populated = await loadPopulatedConversation(convId);
    res.json({ conversation: serializeConversation(populated!, userId) });
  })
);

// Add members to a group (admins only)
conversationsRouter.post(
  '/:id/members',
  asyncHandler(async (req, res) => {
    const { userId, user } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const conv = await getAuthorizedConversation(convId, userId);

    if (conv.type !== 'group') {
      throw new AppError(400, 'Cannot add members to a direct conversation', 'NOT_GROUP');
    }
    const isAdmin = conv.admins.some((a) => String(a) === userId);
    if (!isAdmin) {
      throw new AppError(403, 'Only group admins can add members', 'FORBIDDEN');
    }

    const { memberIds } = addMembersSchema.parse(req.body);
    const existingSet = new Set(conv.participants.map((p) => String(p)));
    const newIds = Array.from(new Set(memberIds)).filter((id) => !existingSet.has(id));

    if (newIds.length === 0) {
      const populated = await loadPopulatedConversation(convId);
      res.json({ conversation: serializeConversation(populated!, userId) });
      return;
    }

    const validUsers = await User.find({
      _id: { $in: newIds.map((id) => new mongoose.Types.ObjectId(id)) },
    })
      .select('_id name')
      .lean<Array<{ _id: mongoose.Types.ObjectId; name: string }>>();

    if (validUsers.length === 0) {
      throw new AppError(404, 'No valid users found to add', 'NOT_FOUND');
    }

    const io = getSocketIO();
    for (const u of validUsers) {
      conv.participants.push(u._id);
      if (!(conv.unreadCounts instanceof Map)) {
        conv.unreadCounts = new Map<string, number>();
      }
      conv.unreadCounts.set(String(u._id), 0);
      if (io) {
        io.in(`user:${String(u._id)}`).socketsJoin(`conv:${convId}`);
      }
    }
    conv.markModified('unreadCounts');
    await conv.save();

    await emitConversationToMembers(convId, 'conversation:updated');

    for (const u of validUsers) {
      const addedId = String(u._id);
      const populatedForNew = await loadPopulatedConversation(convId);
      if (io && populatedForNew) {
        io.to(`user:${addedId}`).emit(
          'conversation:created',
          serializeConversation(populatedForNew, addedId)
        );
      }
      await createAndEmitNotification({
        userId: addedId,
        type: 'group_added',
        title: `Added to ${conv.name}`,
        body: `${user.name} added you to ${conv.name}.`,
        conversationId: convId,
        actorId: userId,
      });
    }

    const populated = await loadPopulatedConversation(convId);
    res.json({ conversation: serializeConversation(populated!, userId) });
  })
);

// Remove a member (admin only) or leave group (self)
conversationsRouter.delete(
  '/:id/members/:memberId',
  asyncHandler(async (req, res) => {
    const { userId, user } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const memberId = String(req.params.memberId);

    if (!isValidObjectId(memberId)) {
      throw new AppError(400, 'Invalid member ID', 'INVALID_ID');
    }

    const conv = await getAuthorizedConversation(convId, userId);
    if (conv.type !== 'group') {
      throw new AppError(400, 'Cannot remove members from a direct conversation', 'NOT_GROUP');
    }

    const isSelf = memberId === userId;
    const isAdmin = conv.admins.some((a) => String(a) === userId);
    if (!isSelf && !isAdmin) {
      throw new AppError(403, 'Only group admins can remove other members', 'FORBIDDEN');
    }

    const wasMember = conv.participants.some((p) => String(p) === memberId);
    if (!wasMember) {
      throw new AppError(404, 'Member is not in this group', 'NOT_FOUND');
    }

    conv.participants = conv.participants.filter((p) => String(p) !== memberId);
    conv.admins = conv.admins.filter((a) => String(a) !== memberId);
    if (conv.unreadCounts instanceof Map) {
      conv.unreadCounts.delete(memberId);
      conv.markModified('unreadCounts');
    }

    const io = getSocketIO();

    if (conv.participants.length === 0) {
      await Message.deleteMany({ conversationId: conv._id });
      await Conversation.deleteOne({ _id: conv._id });
      if (io) {
        io.in(`user:${memberId}`).socketsLeave(`conv:${convId}`);
        io.to(`user:${memberId}`).emit('conversation:removed', { conversationId: convId });
      }
      res.json({ ok: true, deleted: true });
      return;
    }

    // Ensure at least one admin remains
    if (conv.admins.length === 0) {
      conv.admins = [conv.participants[0]];
    }
    await conv.save();

    if (io) {
      io.in(`user:${memberId}`).socketsLeave(`conv:${convId}`);
      io.to(`user:${memberId}`).emit('conversation:removed', { conversationId: convId });
    }

    await emitConversationToMembers(convId, 'conversation:updated');

    if (isSelf) {
      await Promise.all(
        conv.participants.map((p) =>
          createAndEmitNotification({
            userId: String(p),
            type: 'member_left',
            title: `${user.name} left ${conv.name}`,
            body: `${user.name} is no longer a member of ${conv.name}.`,
            conversationId: convId,
            actorId: userId,
          })
        )
      );
    } else {
      await createAndEmitNotification({
        userId: memberId,
        type: 'group_removed',
        title: `Removed from ${conv.name}`,
        body: `${user.name} removed you from ${conv.name}.`,
        conversationId: null,
        actorId: userId,
      });
    }

    if (isSelf) {
      res.json({ ok: true, left: true });
      return;
    }

    const populated = await loadPopulatedConversation(convId);
    res.json({ conversation: serializeConversation(populated!, userId) });
  })
);

// Promote or demote a group admin
conversationsRouter.post(
  '/:id/members/:memberId/role',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const memberId = String(req.params.memberId);
    const role = req.body?.role === 'admin' ? 'admin' : 'member';

    if (!isValidObjectId(memberId)) {
      throw new AppError(400, 'Invalid member ID', 'INVALID_ID');
    }

    const conv = await getAuthorizedConversation(convId, userId);
    if (conv.type !== 'group') {
      throw new AppError(400, 'Roles apply only to group conversations', 'NOT_GROUP');
    }
    if (!conv.admins.some((a) => String(a) === userId)) {
      throw new AppError(403, 'Only group admins can change roles', 'FORBIDDEN');
    }
    if (!conv.participants.some((p) => String(p) === memberId)) {
      throw new AppError(404, 'Member is not in this group', 'NOT_FOUND');
    }

    if (role === 'admin') {
      if (!conv.admins.some((a) => String(a) === memberId)) {
        conv.admins.push(new mongoose.Types.ObjectId(memberId));
      }
    } else {
      if (conv.admins.length <= 1 && conv.admins.some((a) => String(a) === memberId)) {
        throw new AppError(400, 'A group must have at least one admin', 'LAST_ADMIN');
      }
      conv.admins = conv.admins.filter((a) => String(a) !== memberId);
    }

    await conv.save();
    await emitConversationToMembers(convId, 'conversation:updated');
    const populated = await loadPopulatedConversation(convId);
    res.json({ conversation: serializeConversation(populated!, userId) });
  })
);

// Get paginated messages for a conversation
conversationsRouter.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    await getAuthorizedConversation(convId, userId);

    const limitParam = Number.parseInt(String(req.query.limit || '50'), 10);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 50;

    const filter: Record<string, unknown> = {
      conversationId: new mongoose.Types.ObjectId(convId),
    };

    if (typeof req.query.before === 'string' && req.query.before) {
      const beforeDate = new Date(req.query.before);
      if (!Number.isNaN(beforeDate.getTime())) {
        filter.createdAt = { $lt: beforeDate };
      }
    }

    const docs = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate('senderId', 'name avatarColor title')
      .lean<Array<IMessage & { senderId: IUser }>>();

    const hasMore = docs.length > limit;
    const sliced = hasMore ? docs.slice(0, limit) : docs;
    sliced.reverse();

    res.json({
      messages: sliced.map((m) => serializeMessage(m)),
      hasMore,
    });
  })
);

// Send a message via REST (shares exact DB + Socket.io broadcast logic)
conversationsRouter.post(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const data = sendMessageSchema.parse(req.body);

    const message = await createAndBroadcastMessage({
      conversationId: convId,
      senderId: userId,
      content: data.content,
      clientTempId: data.clientTempId,
    });

    res.status(201).json({ message });
  })
);

// Edit message via REST
conversationsRouter.patch(
  '/:id/messages/:messageId',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const messageId = String(req.params.messageId);
    const data = editMessageSchema.parse(req.body);

    const message = await editAndBroadcastMessage({
      conversationId: convId,
      messageId,
      userId,
      content: data.content,
    });

    res.json({ message });
  })
);

// Delete message via REST
conversationsRouter.delete(
  '/:id/messages/:messageId',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const messageId = String(req.params.messageId);

    const message = await deleteAndBroadcastMessage({
      conversationId: convId,
      messageId,
      userId,
    });

    res.json({ message });
  })
);

// Mark conversation read via REST
conversationsRouter.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const { userId } = req as AuthenticatedRequest;
    const convId = String(req.params.id);
    const result = await markConversationReadAndBroadcast({
      conversationId: convId,
      userId,
    });
    res.json(result);
  })
);

export { conversationsRouter };
