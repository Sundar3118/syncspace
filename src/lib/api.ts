import type { Conversation, Message, NotificationItem, User } from '../types.ts';

// Keep auth token strictly in memory (never written to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'SyncSpace');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error || `Request failed (${response.status})`,
      payload?.code || 'API_ERROR'
    );
  }

  return payload as T;
}

export const api = {
  register(body: { name: string; email: string; password: string; title?: string }) {
    return request<{ token: string; user: User }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  login(body: { email: string; password: string }) {
    return request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  getMe() {
    return request<{ user: User }>('/api/auth/me');
  },
  updateProfile(body: { name?: string; title?: string; bio?: string; avatarColor?: string }) {
    return request<{ user: User }>('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  searchUsers(q = '') {
    const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    return request<{ users: User[] }>(`/api/users${params}`);
  },
  listConversations() {
    return request<{ conversations: Conversation[] }>('/api/conversations');
  },
  createDirectConversation(userId: string) {
    return request<{ conversation: Conversation }>('/api/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },
  createGroupConversation(body: { name: string; description?: string; memberIds: string[] }) {
    return request<{ conversation: Conversation }>('/api/conversations/group', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  updateGroup(conversationId: string, body: { name?: string; description?: string }) {
    return request<{ conversation: Conversation }>(`/api/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  addGroupMembers(conversationId: string, memberIds: string[]) {
    return request<{ conversation: Conversation }>(`/api/conversations/${conversationId}/members`, {
      method: 'POST',
      body: JSON.stringify({ memberIds }),
    });
  },
  removeGroupMember(conversationId: string, memberId: string) {
    return request<{ conversation?: Conversation; ok?: boolean; left?: boolean; deleted?: boolean }>(
      `/api/conversations/${conversationId}/members/${memberId}`,
      { method: 'DELETE' }
    );
  },
  setMemberRole(conversationId: string, memberId: string, role: 'admin' | 'member') {
    return request<{ conversation: Conversation }>(
      `/api/conversations/${conversationId}/members/${memberId}/role`,
      {
        method: 'POST',
        body: JSON.stringify({ role }),
      }
    );
  },
  getMessages(conversationId: string, before?: string, limit = 50) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set('before', before);
    return request<{ messages: Message[]; hasMore: boolean }>(
      `/api/conversations/${conversationId}/messages?${params.toString()}`
    );
  },
  markConversationRead(conversationId: string) {
    return request<{ conversationId: string; userId: string; messageIds: string[] }>(
      `/api/conversations/${conversationId}/read`,
      { method: 'POST' }
    );
  },
  listNotifications() {
    return request<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications');
  },
  markNotificationRead(id: string) {
    return request<{ notification: NotificationItem }>(`/api/notifications/${id}/read`, {
      method: 'POST',
    });
  },
  markAllNotificationsRead() {
    return request<{ ok: boolean }>('/api/notifications/read-all', { method: 'POST' });
  },
  clearNotifications() {
    return request<{ ok: boolean }>('/api/notifications', { method: 'DELETE' });
  },
};
