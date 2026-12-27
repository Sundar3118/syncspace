export interface User {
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

export interface LastMessageSummary {
  id: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
  isDeleted: boolean;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  participants: User[];
  admins: string[];
  createdBy: string;
  lastMessage: LastMessageSummary | null;
  unreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MessageSender {
  id: string;
  name: string;
  avatarColor: string;
  title: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  sender: MessageSender | null;
  content: string;
  deliveredTo: string[];
  readBy: string[];
  editedAt: string | null;
  isDeleted: boolean;
  deletedAt: string | null;
  clientTempId?: string;
  createdAt: string;
  updatedAt: string;
  pending?: boolean;
  failed?: boolean;
}

export type NotificationType =
  | 'message'
  | 'group_added'
  | 'group_removed'
  | 'group_updated'
  | 'member_left';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  conversationId: string | null;
  actorId: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface TypingEventPayload {
  conversationId: string;
  userId: string;
  userName: string;
  isTyping: boolean;
}

export type ConversationFilter = 'all' | 'direct' | 'group' | 'unread';
export type RightPanelMode = 'none' | 'info' | 'notifications' | 'profile';
