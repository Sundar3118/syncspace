import { isUserOnline } from './presence.ts';
import type { IUser } from './models/User.ts';
import type { IConversation } from './models/Conversation.ts';
import type { IMessage } from './models/Message.ts';
import type { INotification } from './models/Notification.ts';

export interface PublicUserDTO {
  id: string;
  name: string;
  email: string;
  title: string;
  bio: string;
  avatarColor: string;
  isOnline: boolean;
  lastSeen: string;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  participants: PublicUserDTO[];
  admins: string[];
  createdBy: string;
  lastMessage: {
    id: string;
    senderId: string;
    senderName: string;
    content: string;
    createdAt: string;
    isDeleted: boolean;
  } | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderId: string;
  sender: {
    id: string;
    name: string;
    avatarColor: string;
    title: string;
  } | null;
  content: string;
  deliveredTo: string[];
  readBy: string[];
  editedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  clientTempId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDTO {
  id: string;
  type: INotification['type'];
  title: string;
  body: string;
  conversationId: string | null;
  actorId: string | null;
  isRead: boolean;
  createdAt: string;
}

export function serializeUser(user: Partial<IUser> & { _id: unknown }): PublicUserDTO {
  const id = String(user._id);
  const online = isUserOnline(id);
  return {
    id,
    name: user.name || 'Unknown User',
    email: user.email || '',
    title: user.title || 'Team Member',
    bio: user.bio || '',
    avatarColor: user.avatarColor || '#1D4ED8',
    isOnline: online,
    lastSeen: user.lastSeen ? new Date(user.lastSeen).toISOString() : new Date().toISOString(),
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : new Date().toISOString(),
  };
}

function getUnreadForUser(
  unreadCounts: IConversation['unreadCounts'] | Record<string, number> | undefined,
  viewerId: string
): number {
  if (!unreadCounts) return 0;
  if (unreadCounts instanceof Map) {
    return Number(unreadCounts.get(viewerId) || 0);
  }
  return Number((unreadCounts as Record<string, number>)[viewerId] || 0);
}

export function serializeConversation(
  conv: IConversation & { participants: Array<IUser | { _id: unknown }> },
  viewerId: string
): ConversationDTO {
  const participants = (conv.participants || [])
    .filter((p) => p && typeof p === 'object' && '_id' in p)
    .map((p) => serializeUser(p as unknown as IUser));

  return {
    id: String(conv._id),
    type: conv.type,
    name: conv.name || '',
    description: conv.description || '',
    participants,
    admins: (conv.admins || []).map((a) => String(a)),
    createdBy: String(conv.createdBy),
    lastMessage: conv.lastMessage
      ? {
          id: String(conv.lastMessage.id),
          senderId: String(conv.lastMessage.senderId),
          senderName: conv.lastMessage.senderName,
          content: conv.lastMessage.isDeleted ? 'This message was deleted' : conv.lastMessage.content,
          createdAt: new Date(conv.lastMessage.createdAt).toISOString(),
          isDeleted: Boolean(conv.lastMessage.isDeleted),
        }
      : null,
    unreadCount: getUnreadForUser(conv.unreadCounts, viewerId),
    createdAt: conv.createdAt ? new Date(conv.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: conv.updatedAt ? new Date(conv.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export function serializeMessage(
  msg: IMessage & { senderId: unknown }
): MessageDTO {
  const populatedSender =
    msg.senderId && typeof msg.senderId === 'object' && 'name' in msg.senderId
      ? (msg.senderId as unknown as IUser)
      : null;
  const senderId = populatedSender ? String(populatedSender._id) : String(msg.senderId);

  return {
    id: String(msg._id),
    conversationId: String(msg.conversationId),
    senderId,
    sender: populatedSender
      ? {
          id: senderId,
          name: populatedSender.name,
          avatarColor: populatedSender.avatarColor || '#1D4ED8',
          title: populatedSender.title || 'Team Member',
        }
      : null,
    content: msg.isDeleted ? 'This message was deleted' : msg.content,
    deliveredTo: (msg.deliveredTo || []).map((id) => String(id)),
    readBy: (msg.readBy || []).map((id) => String(id)),
    editedAt: msg.editedAt ? new Date(msg.editedAt).toISOString() : null,
    isDeleted: Boolean(msg.isDeleted),
    deletedAt: msg.deletedAt ? new Date(msg.deletedAt).toISOString() : null,
    clientTempId: msg.clientTempId,
    createdAt: msg.createdAt ? new Date(msg.createdAt).toISOString() : new Date().toISOString(),
    updatedAt: msg.updatedAt ? new Date(msg.updatedAt).toISOString() : new Date().toISOString(),
  };
}

export function serializeNotification(notif: INotification): NotificationDTO {
  return {
    id: String(notif._id),
    type: notif.type,
    title: notif.title,
    body: notif.body,
    conversationId: notif.conversationId ? String(notif.conversationId) : null,
    actorId: notif.actorId ? String(notif.actorId) : null,
    isRead: Boolean(notif.isRead),
    createdAt: notif.createdAt ? new Date(notif.createdAt).toISOString() : new Date().toISOString(),
  };
}
