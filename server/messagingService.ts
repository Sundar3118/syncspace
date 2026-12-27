import mongoose, { type HydratedDocument } from 'mongoose';
import type { Server as SocketIOServer } from 'socket.io';
import { Conversation, type IConversation } from './models/Conversation.ts';
import { Message, type IMessage } from './models/Message.ts';
import { Notification, type INotification, type NotificationType } from './models/Notification.ts';
import { User, type IUser } from './models/User.ts';
import { AppError } from './errors.ts';
import { isUserOnline } from './presence.ts';
import {
  serializeConversation,
  serializeMessage,
  serializeNotification,
  type MessageDTO,
} from './serializers.ts';

let ioInstance: SocketIOServer | null = null;

export function setSocketIO(io: SocketIOServer | null): void {
  ioInstance = io;
}

export function getSocketIO(): SocketIOServer | null {
  return ioInstance;
}

export async function getAuthorizedConversation(
  conversationId: string,
  userId: string
): Promise<HydratedDocument<IConversation>> {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new AppError(400, 'Invalid conversation ID', 'INVALID_ID');
  }
  const conv = await Conversation.findById(conversationId);
  if (!conv) {
    throw new AppError(404, 'Conversation not found', 'NOT_FOUND');
  }
  const isMember = conv.participants.some((id: mongoose.Types.ObjectId) => String(id) === userId);
  if (!isMember) {
    throw new AppError(403, 'You do not have access to this conversation', 'FORBIDDEN');
  }
  return conv;
}

export async function loadPopulatedConversation(conversationId: string) {
  return Conversation.findById(conversationId)
    .populate('participants', '-passwordHash')
    .lean<IConversation & { participants: IUser[] }>();
}

export async function emitConversationToMembers(
  conversationId: string,
  eventName: 'conversation:created' | 'conversation:updated'
): Promise<void> {
  const io = getSocketIO();
  if (!io) return;
  const populated = await loadPopulatedConversation(conversationId);
  if (!populated) return;

  for (const participant of populated.participants) {
    const pid = String(participant._id);
    io.to(`user:${pid}`).emit(eventName, serializeConversation(populated, pid));
  }
}

export async function createAndEmitNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  conversationId?: string | null;
  actorId?: string | null;
}): Promise<INotification> {
  const created = await Notification.create({
    userId: new mongoose.Types.ObjectId(params.userId),
    type: params.type,
    title: params.title.slice(0, 120),
    body: params.body.slice(0, 280),
    conversationId: params.conversationId
      ? new mongoose.Types.ObjectId(params.conversationId)
      : null,
    actorId: params.actorId ? new mongoose.Types.ObjectId(params.actorId) : null,
    isRead: false,
  });

  const io = getSocketIO();
  if (io) {
    io.to(`user:${params.userId}`).emit('notification:new', serializeNotification(created));
  }
  return created;
}

export async function createAndBroadcastMessage(params: {
  conversationId: string;
  senderId: string;
  content: string;
  clientTempId?: string;
}): Promise<MessageDTO> {
  const conv = await getAuthorizedConversation(params.conversationId, params.senderId);
  const senderObjectId = new mongoose.Types.ObjectId(params.senderId);

  // Idempotency check if client sent a temp ID
  if (params.clientTempId) {
    const existing = await Message.findOne({
      conversationId: conv._id,
      senderId: senderObjectId,
      clientTempId: params.clientTempId,
    })
      .populate('senderId', 'name avatarColor title')
      .lean<IMessage & { senderId: IUser }>();
    if (existing) {
      return serializeMessage(existing);
    }
  }

  const senderUser = await User.findById(params.senderId)
    .select('name avatarColor title')
    .lean<IUser>();
  if (!senderUser) {
    throw new AppError(404, 'Sender account not found', 'NOT_FOUND');
  }

  const recipientIds = conv.participants
    .map((id: mongoose.Types.ObjectId) => String(id))
    .filter((id: string) => id !== params.senderId);

  // Mark delivered immediately for recipients who currently have an active WebSocket connection
  const deliveredIds = recipientIds
    .filter((id: string) => isUserOnline(id))
    .map((id: string) => new mongoose.Types.ObjectId(id));

  const created = await Message.create({
    conversationId: conv._id,
    senderId: senderObjectId,
    content: params.content,
    deliveredTo: [senderObjectId, ...deliveredIds],
    readBy: [senderObjectId],
    clientTempId: params.clientTempId,
  });

  // Update conversation lastMessage & increment unreadCounts for recipients
  conv.lastMessage = {
    id: created._id,
    senderId: senderObjectId,
    senderName: senderUser.name,
    content: created.content.slice(0, 140),
    createdAt: created.createdAt,
    isDeleted: false,
  };

  if (!(conv.unreadCounts instanceof Map)) {
    conv.unreadCounts = new Map<string, number>();
  }
  conv.unreadCounts.set(params.senderId, 0);
  for (const rid of recipientIds) {
    const current = Number(conv.unreadCounts.get(rid) || 0);
    conv.unreadCounts.set(rid, current + 1);
  }
  conv.markModified('unreadCounts');
  conv.updatedAt = new Date();
  await conv.save();

  const messageDTO = serializeMessage({
    ...created.toObject(),
    senderId: senderUser,
  } as IMessage & { senderId: IUser });

  const io = getSocketIO();
  if (io) {
    io.to(`conv:${params.conversationId}`).emit('message:new', messageDTO);
    await emitConversationToMembers(params.conversationId, 'conversation:updated');
  }

  // Persist & emit real-time notifications to recipients
  const preview =
    created.content.length > 90 ? `${created.content.slice(0, 90)}…` : created.content;
  const notifTitle =
    conv.type === 'group' ? `${senderUser.name} in ${conv.name}` : senderUser.name;

  await Promise.all(
    recipientIds.map((rid: string) =>
      createAndEmitNotification({
        userId: rid,
        type: 'message',
        title: notifTitle,
        body: preview,
        conversationId: params.conversationId,
        actorId: params.senderId,
      })
    )
  );

  return messageDTO;
}

export async function editAndBroadcastMessage(params: {
  conversationId: string;
  messageId: string;
  userId: string;
  content: string;
}): Promise<MessageDTO> {
  const conv = await getAuthorizedConversation(params.conversationId, params.userId);
  if (!mongoose.Types.ObjectId.isValid(params.messageId)) {
    throw new AppError(400, 'Invalid message ID', 'INVALID_ID');
  }

  const msg = await Message.findOne({
    _id: params.messageId,
    conversationId: conv._id,
  });
  if (!msg) {
    throw new AppError(404, 'Message not found', 'NOT_FOUND');
  }
  if (String(msg.senderId) !== params.userId) {
    throw new AppError(403, 'You can only edit your own messages', 'FORBIDDEN');
  }
  if (msg.isDeleted) {
    throw new AppError(400, 'Cannot edit a deleted message', 'MESSAGE_DELETED');
  }

  msg.content = params.content;
  msg.editedAt = new Date();
  await msg.save();

  if (conv.lastMessage && String(conv.lastMessage.id) === String(msg._id)) {
    conv.lastMessage.content = msg.content.slice(0, 140);
    await conv.save();
  }

  const populated = await Message.findById(msg._id)
    .populate('senderId', 'name avatarColor title')
    .lean<IMessage & { senderId: IUser }>();
  const dto = serializeMessage(populated!);

  const io = getSocketIO();
  if (io) {
    io.to(`conv:${params.conversationId}`).emit('message:updated', dto);
    await emitConversationToMembers(params.conversationId, 'conversation:updated');
  }

  return dto;
}

export async function deleteAndBroadcastMessage(params: {
  conversationId: string;
  messageId: string;
  userId: string;
}): Promise<MessageDTO> {
  const conv = await getAuthorizedConversation(params.conversationId, params.userId);
  if (!mongoose.Types.ObjectId.isValid(params.messageId)) {
    throw new AppError(400, 'Invalid message ID', 'INVALID_ID');
  }

  const msg = await Message.findOne({
    _id: params.messageId,
    conversationId: conv._id,
  });
  if (!msg) {
    throw new AppError(404, 'Message not found', 'NOT_FOUND');
  }
  if (String(msg.senderId) !== params.userId) {
    throw new AppError(403, 'You can only delete your own messages', 'FORBIDDEN');
  }

  if (!msg.isDeleted) {
    msg.isDeleted = true;
    msg.content = 'This message was deleted';
    msg.deletedAt = new Date();
    await msg.save();

    if (conv.lastMessage && String(conv.lastMessage.id) === String(msg._id)) {
      conv.lastMessage.isDeleted = true;
      conv.lastMessage.content = 'This message was deleted';
      await conv.save();
    }
  }

  const populated = await Message.findById(msg._id)
    .populate('senderId', 'name avatarColor title')
    .lean<IMessage & { senderId: IUser }>();
  const dto = serializeMessage(populated!);

  const io = getSocketIO();
  if (io) {
    io.to(`conv:${params.conversationId}`).emit('message:deleted', dto);
    await emitConversationToMembers(params.conversationId, 'conversation:updated');
  }

  return dto;
}

export async function markConversationReadAndBroadcast(params: {
  conversationId: string;
  userId: string;
}): Promise<{ conversationId: string; userId: string; messageIds: string[] }> {
  const conv = await getAuthorizedConversation(params.conversationId, params.userId);
  const userObjectId = new mongoose.Types.ObjectId(params.userId);

  const unreadMessages = await Message.find({
    conversationId: conv._id,
    readBy: { $ne: userObjectId },
  })
    .select('_id')
    .lean<Array<{ _id: mongoose.Types.ObjectId }>>();

  const messageIds = unreadMessages.map((m) => String(m._id));

  if (messageIds.length > 0) {
    await Message.updateMany(
      { _id: { $in: unreadMessages.map((m) => m._id) } },
      {
        $addToSet: {
          readBy: userObjectId,
          deliveredTo: userObjectId,
        },
      }
    );
  }

  // Always reset caller's unread counter and mark related message notifications read
  if (!(conv.unreadCounts instanceof Map)) {
    conv.unreadCounts = new Map<string, number>();
  }
  conv.unreadCounts.set(params.userId, 0);
  conv.markModified('unreadCounts');
  await conv.save();

  await Notification.updateMany(
    {
      userId: userObjectId,
      conversationId: conv._id,
      type: 'message',
      isRead: false,
    },
    { $set: { isRead: true } }
  );

  const io = getSocketIO();
  if (io && messageIds.length > 0) {
    io.to(`conv:${params.conversationId}`).emit('messages:read', {
      conversationId: params.conversationId,
      userId: params.userId,
      messageIds,
    });
  }
  if (io) {
    await emitConversationToMembers(params.conversationId, 'conversation:updated');
  }

  return {
    conversationId: params.conversationId,
    userId: params.userId,
    messageIds,
  };
}

export async function markPendingMessagesDeliveredForUser(userId: string): Promise<void> {
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const convs = await Conversation.find({ participants: userObjectId })
    .select('_id')
    .lean<Array<{ _id: mongoose.Types.ObjectId }>>();

  if (convs.length === 0) return;

  const convIds = convs.map((c) => c._id);
  const pending = await Message.find({
    conversationId: { $in: convIds },
    senderId: { $ne: userObjectId },
    deliveredTo: { $ne: userObjectId },
  })
    .select('_id conversationId')
    .lean<Array<{ _id: mongoose.Types.ObjectId; conversationId: mongoose.Types.ObjectId }>>();

  if (pending.length === 0) return;

  await Message.updateMany(
    { _id: { $in: pending.map((m) => m._id) } },
    { $addToSet: { deliveredTo: userObjectId } }
  );

  const io = getSocketIO();
  if (!io) return;

  const grouped = new Map<string, string[]>();
  for (const item of pending) {
    const cid = String(item.conversationId);
    const list = grouped.get(cid) || [];
    list.push(String(item._id));
    grouped.set(cid, list);
  }

  for (const [cid, messageIds] of grouped.entries()) {
    io.to(`conv:${cid}`).emit('messages:delivered', {
      conversationId: cid,
      userId,
      messageIds,
    });
  }
}
