import { useState, useEffect, useRef, useCallback } from 'react';
import type { Socket } from 'socket.io-client';
import { X } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { ChatWindow } from './components/ChatWindow.tsx';
import { NewConversationModal } from './components/NewConversationModal.tsx';
import { GroupInfoPanel } from './components/GroupInfoPanel.tsx';
import { NotificationsPanel } from './components/NotificationsPanel.tsx';
import { ProfilePanel } from './components/ProfilePanel.tsx';
import { api, setAuthToken } from './lib/api.ts';
import { createSyncSpaceSocket } from './lib/socket.ts';
import type {
  Conversation,
  ConversationFilter,
  Message,
  NotificationItem,
  RightPanelMode,
  TypingEventPayload,
  User,
} from './types.ts';

interface ToastBanner {
  id: string;
  title: string;
  body: string;
  conversationId: string | null;
}

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const tA = new Date(a.lastMessage?.createdAt || a.updatedAt).getTime();
    const tB = new Date(b.lastMessage?.createdAt || b.updatedAt).getTime();
    return tB - tA;
  });
}

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return window.localStorage.getItem('syncspace_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [token, setToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<
    'connected' | 'connecting' | 'disconnected'
  >('disconnected');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoadingConversations, setIsLoadingConversations] = useState(false);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ConversationFilter>('all');

  const [messagesByConv, setMessagesByConv] = useState<Record<string, Message[]>>({});
  const [hasMoreByConv, setHasMoreByConv] = useState<Record<string, boolean>>({});
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [typingByConv, setTypingByConv] = useState<Record<string, Record<string, string>>>({});
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const [rightPanel, setRightPanel] = useState<RightPanelMode>('none');
  const [showNewModal, setShowNewModal] = useState(false);
  const [toast, setToast] = useState<ToastBanner | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const activeConvRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const typingClearTimersRef = useRef<Map<string, number>>(new Map());

  activeConvRef.current = activeConversationId;

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('syncspace_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  const showToast = useCallback((banner: Omit<ToastBanner, 'id'>) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ ...banner, id: `${Date.now()}` });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setIsLoadingConversations(true);
    try {
      const [convRes, notifRes] = await Promise.all([
        api.listConversations(),
        api.listNotifications(),
      ]);
      setConversations(sortConversations(convRes.conversations));
      setNotifications(notifRes.notifications);
      setUnreadNotifications(notifRes.unreadCount);
    } catch (err) {
      console.error('[SyncSpace] Failed to load workspace:', err);
    } finally {
      setIsLoadingConversations(false);
    }
  }, []);

  const markConversationRead = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('messages:read', { conversationId });
    } else {
      api.markConversationRead(conversationId).catch(() => {});
    }
    setNotifications((prev) => {
      const updated = prev.map((n) =>
        n.conversationId === conversationId && n.type === 'message'
          ? { ...n, isRead: true }
          : n
      );
      setUnreadNotifications(updated.filter((n) => !n.isRead).length);
      return updated;
    });
  }, []);

  const loadConversationMessages = useCallback(
    async (conversationId: string) => {
      setIsLoadingMessages(true);
      try {
        const res = await api.getMessages(conversationId, undefined, 50);
        setMessagesByConv((prev) => ({
          ...prev,
          [conversationId]: res.messages,
        }));
        setHasMoreByConv((prev) => ({
          ...prev,
          [conversationId]: res.hasMore,
        }));
      } catch (err) {
        console.error('[SyncSpace] Failed to load messages:', err);
      } finally {
        setIsLoadingMessages(false);
      }
    },
    []
  );

  // Connect real Socket.io client when authenticated
  useEffect(() => {
    if (!token || !currentUser) return;

    setConnectionStatus('connecting');
    const socket = createSyncSpaceSocket(token);
    socketRef.current = socket;

    void loadWorkspaceData();

    socket.on('connect', () => {
      setConnectionStatus('connected');
      void loadWorkspaceData();
      if (activeConvRef.current) {
        socket.emit('conversation:join', { conversationId: activeConvRef.current });
        void loadConversationMessages(activeConvRef.current);
      }
    });

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
    });

    socket.on('connect_error', () => {
      setConnectionStatus('disconnected');
    });

    // Authoritative presence snapshot
    socket.on('presence:snapshot', ({ onlineUserIds }: { onlineUserIds: string[] }) => {
      const onlineSet = new Set(onlineUserIds);
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) => ({
            ...p,
            isOnline: onlineSet.has(p.id),
          })),
        }))
      );
    });

    socket.on(
      'presence:update',
      ({ userId, isOnline, lastSeen }: { userId: string; isOnline: boolean; lastSeen: string }) => {
        setConversations((prev) =>
          prev.map((c) => ({
            ...c,
            participants: c.participants.map((p) =>
              p.id === userId ? { ...p, isOnline, lastSeen } : p
            ),
          }))
        );
      }
    );

    socket.on('user:updated', (updatedUser: User) => {
      if (updatedUser.id === currentUser.id) {
        setCurrentUser((prev) => (prev ? { ...prev, ...updatedUser } : updatedUser));
      }
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) =>
            p.id === updatedUser.id ? { ...p, ...updatedUser } : p
          ),
        }))
      );
    });

    socket.on('conversation:created', (conv: Conversation) => {
      socket.emit('conversation:join', { conversationId: conv.id });
      setConversations((prev) => {
        if (prev.some((c) => c.id === conv.id)) {
          return sortConversations(prev.map((c) => (c.id === conv.id ? conv : c)));
        }
        return sortConversations([conv, ...prev]);
      });
    });

    socket.on('conversation:updated', (conv: Conversation) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        const next = exists
          ? prev.map((c) =>
              c.id === conv.id
                ? {
                    ...conv,
                    unreadCount:
                      activeConvRef.current === conv.id ? 0 : conv.unreadCount,
                  }
                : c
            )
          : [conv, ...prev];
        return sortConversations(next);
      });
    });

    socket.on('conversation:removed', ({ conversationId }: { conversationId: string }) => {
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setMessagesByConv((prev) => {
        const next = { ...prev };
        delete next[conversationId];
        return next;
      });
      if (activeConvRef.current === conversationId) {
        setActiveConversationId(null);
        setRightPanel((p) => (p === 'info' ? 'none' : p));
      }
    });

    socket.on('message:new', (msg: Message) => {
      setMessagesByConv((prev) => {
        const list = prev[msg.conversationId] || [];
        // Idempotent guard: deduplicate by server id or clientTempId
        if (list.some((m) => m.id === msg.id)) {
          return prev;
        }
        if (msg.clientTempId) {
          const tempIdx = list.findIndex((m) => m.clientTempId === msg.clientTempId);
          if (tempIdx !== -1) {
            const replaced = [...list];
            replaced[tempIdx] = msg;
            return { ...prev, [msg.conversationId]: replaced };
          }
        }
        return { ...prev, [msg.conversationId]: [...list, msg] };
      });

      if (activeConvRef.current === msg.conversationId && msg.senderId !== currentUser.id) {
        markConversationRead(msg.conversationId);
      }
    });

    socket.on('message:updated', (updated: Message) => {
      setMessagesByConv((prev) => {
        const list = prev[updated.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [updated.conversationId]: list.map((m) => (m.id === updated.id ? updated : m)),
        };
      });
    });

    socket.on('message:deleted', (deleted: Message) => {
      setMessagesByConv((prev) => {
        const list = prev[deleted.conversationId];
        if (!list) return prev;
        return {
          ...prev,
          [deleted.conversationId]: list.map((m) => (m.id === deleted.id ? deleted : m)),
        };
      });
    });

    socket.on(
      'messages:delivered',
      ({
        conversationId,
        userId,
        messageIds,
      }: {
        conversationId: string;
        userId: string;
        messageIds: string[];
      }) => {
        const idSet = new Set(messageIds);
        setMessagesByConv((prev) => {
          const list = prev[conversationId];
          if (!list) return prev;
          return {
            ...prev,
            [conversationId]: list.map((m) =>
              idSet.has(m.id) && !m.deliveredTo.includes(userId)
                ? { ...m, deliveredTo: [...m.deliveredTo, userId] }
                : m
            ),
          };
        });
      }
    );

    socket.on(
      'messages:read',
      ({
        conversationId,
        userId,
        messageIds,
      }: {
        conversationId: string;
        userId: string;
        messageIds: string[];
      }) => {
        const idSet = new Set(messageIds);
        setMessagesByConv((prev) => {
          const list = prev[conversationId];
          if (!list) return prev;
          return {
            ...prev,
            [conversationId]: list.map((m) => {
              if (!idSet.has(m.id)) return m;
              const readBy = m.readBy.includes(userId) ? m.readBy : [...m.readBy, userId];
              const deliveredTo = m.deliveredTo.includes(userId)
                ? m.deliveredTo
                : [...m.deliveredTo, userId];
              return { ...m, readBy, deliveredTo };
            }),
          };
        });
      }
    );

    socket.on('typing:update', (payload: TypingEventPayload) => {
      if (payload.userId === currentUser.id) return;
      const timerKey = `${payload.conversationId}:${payload.userId}`;
      const existingTimer = typingClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        typingClearTimersRef.current.delete(timerKey);
      }

      setTypingByConv((prev) => {
        const current = { ...(prev[payload.conversationId] || {}) };
        if (payload.isTyping) {
          current[payload.userId] = payload.userName;
        } else {
          delete current[payload.userId];
        }
        return { ...prev, [payload.conversationId]: current };
      });

      if (payload.isTyping) {
        const autoClear = window.setTimeout(() => {
          setTypingByConv((prev) => {
            const current = { ...(prev[payload.conversationId] || {}) };
            delete current[payload.userId];
            return { ...prev, [payload.conversationId]: current };
          });
          typingClearTimersRef.current.delete(timerKey);
        }, 4500);
        typingClearTimersRef.current.set(timerKey, autoClear);
      }
    });

    socket.on('notification:new', (notif: NotificationItem) => {
      const isViewingMessageConv =
        notif.type === 'message' && notif.conversationId === activeConvRef.current;

      setNotifications((prev) => {
        if (prev.some((n) => n.id === notif.id)) return prev;
        const normalized = isViewingMessageConv ? { ...notif, isRead: true } : notif;
        const next = [normalized, ...prev].slice(0, 50);
        setUnreadNotifications(next.filter((n) => !n.isRead).length);
        return next;
      });

      if (!isViewingMessageConv) {
        showToast({
          title: notif.title,
          body: notif.body,
          conversationId: notif.conversationId,
        });
      }
    });

    return () => {
      for (const timer of typingClearTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingClearTimersRef.current.clear();
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      setConnectionStatus('disconnected');
    };
  }, [token, currentUser?.id, loadWorkspaceData, loadConversationMessages, markConversationRead, showToast]);

  const handleAuthenticated = useCallback((newToken: string, user: User) => {
    setAuthToken(newToken);
    setToken(newToken);
    setCurrentUser(user);
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore errors during logout
    }
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setAuthToken(null);
    setToken(null);
    setCurrentUser(null);
    setConversations([]);
    setMessagesByConv({});
    setHasMoreByConv({});
    setActiveConversationId(null);
    setNotifications([]);
    setUnreadNotifications(0);
    setTypingByConv({});
    setRightPanel('none');
    setToast(null);
  }, []);

  const handleSelectConversation = useCallback(
    (conversationId: string) => {
      setActiveConversationId(conversationId);
      socketRef.current?.emit('conversation:join', { conversationId });
      void loadConversationMessages(conversationId);
      markConversationRead(conversationId);
      if (rightPanel === 'notifications' || rightPanel === 'profile') {
        setRightPanel('none');
      }
    },
    [loadConversationMessages, markConversationRead, rightPanel]
  );

  const handleStartDirectWithUser = useCallback(
    async (userId: string) => {
      try {
        const res = await api.createDirectConversation(userId);
        const conv = res.conversation;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === conv.id);
          return sortConversations(exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev]);
        });
        handleSelectConversation(conv.id);
      } catch (err) {
        showToast({
          title: 'Could not start conversation',
          body: err instanceof Error ? err.message : 'Please try again.',
          conversationId: null,
        });
      }
    },
    [handleSelectConversation, showToast]
  );

  const handleConversationReady = useCallback(
    (conv: Conversation) => {
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conv.id);
        return sortConversations(exists ? prev.map((c) => (c.id === conv.id ? conv : c)) : [conv, ...prev]);
      });
      handleSelectConversation(conv.id);
    },
    [handleSelectConversation]
  );

  const handleLoadMore = useCallback(async () => {
    if (!activeConversationId) return;
    const current = messagesByConv[activeConversationId] || [];
    if (current.length === 0) return;
    setIsLoadingMore(true);
    try {
      const oldest = current[0].createdAt;
      const res = await api.getMessages(activeConversationId, oldest, 50);
      setMessagesByConv((prev) => {
        const existing = prev[activeConversationId] || [];
        const existingIds = new Set(existing.map((m) => m.id));
        const olderUnique = res.messages.filter((m) => !existingIds.has(m.id));
        return {
          ...prev,
          [activeConversationId]: [...olderUnique, ...existing],
        };
      });
      setHasMoreByConv((prev) => ({
        ...prev,
        [activeConversationId]: res.hasMore,
      }));
    } finally {
      setIsLoadingMore(false);
    }
  }, [activeConversationId, messagesByConv]);

  const handleSendMessage = useCallback(
    (content: string) => {
      if (!activeConversationId || !currentUser || !socketRef.current) return;
      const clientTempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const nowIso = new Date().toISOString();

      const optimistic: Message = {
        id: clientTempId,
        clientTempId,
        conversationId: activeConversationId,
        senderId: currentUser.id,
        sender: {
          id: currentUser.id,
          name: currentUser.name,
          avatarColor: currentUser.avatarColor,
          title: currentUser.title,
        },
        content,
        deliveredTo: [currentUser.id],
        readBy: [currentUser.id],
        editedAt: null,
        isDeleted: false,
        deletedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
        pending: true,
      };

      setMessagesByConv((prev) => ({
        ...prev,
        [activeConversationId]: [...(prev[activeConversationId] || []), optimistic],
      }));

      socketRef.current.emit(
        'message:send',
        {
          conversationId: activeConversationId,
          content,
          clientTempId,
        },
        (ack?: { ok: boolean; message?: Message }) => {
          if (ack?.ok && ack.message) {
            const confirmed = ack.message;
            setMessagesByConv((prev) => {
              const list = prev[activeConversationId] || [];
              if (list.some((m) => m.id === confirmed.id)) {
                return {
                  ...prev,
                  [activeConversationId]: list.filter((m) => m.id !== clientTempId),
                };
              }
              return {
                ...prev,
                [activeConversationId]: list.map((m) =>
                  m.clientTempId === clientTempId ? confirmed : m
                ),
              };
            });
          } else {
            setMessagesByConv((prev) => ({
              ...prev,
              [activeConversationId]: (prev[activeConversationId] || []).map((m) =>
                m.clientTempId === clientTempId ? { ...m, pending: false, failed: true } : m
              ),
            }));
          }
        }
      );
    },
    [activeConversationId, currentUser]
  );

  const handleEditMessage = useCallback(
    async (messageId: string, content: string) => {
      if (!activeConversationId || !socketRef.current) return;
      await new Promise<void>((resolve, reject) => {
        socketRef.current?.emit(
          'message:edit',
          { conversationId: activeConversationId, messageId, content },
          (ack?: { ok: boolean; message?: Message; error?: string }) => {
            if (ack?.ok && ack.message) {
              const updated = ack.message;
              setMessagesByConv((prev) => ({
                ...prev,
                [activeConversationId]: (prev[activeConversationId] || []).map((m) =>
                  m.id === updated.id ? updated : m
                ),
              }));
              resolve();
            } else {
              reject(new Error(ack?.error || 'Edit failed'));
            }
          }
        );
      });
    },
    [activeConversationId]
  );

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!activeConversationId || !socketRef.current) return;
      await new Promise<void>((resolve, reject) => {
        socketRef.current?.emit(
          'message:delete',
          { conversationId: activeConversationId, messageId },
          (ack?: { ok: boolean; message?: Message; error?: string }) => {
            if (ack?.ok && ack.message) {
              const deleted = ack.message;
              setMessagesByConv((prev) => ({
                ...prev,
                [activeConversationId]: (prev[activeConversationId] || []).map((m) =>
                  m.id === deleted.id ? deleted : m
                ),
              }));
              resolve();
            } else {
              reject(new Error(ack?.error || 'Delete failed'));
            }
          }
        );
      });
    },
    [activeConversationId]
  );

  const handleTypingStart = useCallback(() => {
    if (!activeConversationId || !socketRef.current?.connected) return;
    socketRef.current.emit('typing:start', { conversationId: activeConversationId });
  }, [activeConversationId]);

  const handleTypingStop = useCallback(() => {
    if (!activeConversationId || !socketRef.current?.connected) return;
    socketRef.current.emit('typing:stop', { conversationId: activeConversationId });
  }, [activeConversationId]);

  const handleSelectNotification = useCallback(
    async (item: NotificationItem) => {
      if (!item.isRead) {
        setNotifications((prev) => {
          const next = prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n));
          setUnreadNotifications(next.filter((n) => !n.isRead).length);
          return next;
        });
        api.markNotificationRead(item.id).catch(() => {});
      }
      if (item.conversationId) {
        handleSelectConversation(item.conversationId);
      }
    },
    [handleSelectConversation]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadNotifications(0);
    await api.markAllNotificationsRead().catch(() => {});
  }, []);

  const handleClearNotifications = useCallback(async () => {
    setNotifications([]);
    setUnreadNotifications(0);
    await api.clearNotifications().catch(() => {});
  }, []);

  if (!token || !currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || null;
  const activeMessages = activeConversationId
    ? messagesByConv[activeConversationId] || []
    : [];
  const activeTypingUsers = activeConversationId
    ? Object.values(typingByConv[activeConversationId] || {})
    : [];

  const typingNamesByConv: Record<string, string[]> = {};
  for (const [cid, usersMap] of Object.entries(typingByConv)) {
    typingNamesByConv[cid] = Object.values(usersMap);
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F6F7F9] dark:bg-[#0B0F17] text-[#111827] dark:text-[#F1F5F9]">
      {/* Sidebar — hidden on mobile when a conversation is actively open */}
      <div
        className={`${
          activeConversationId ? 'hidden md:flex' : 'flex'
        } w-full md:w-auto h-full shrink-0`}
      >
        <Sidebar
          currentUser={currentUser}
          conversations={conversations}
          activeConversationId={activeConversationId}
          filter={filter}
          onFilterChange={setFilter}
          onSelectConversation={handleSelectConversation}
          onStartDirectWithUser={(uid) => void handleStartDirectWithUser(uid)}
          onOpenNewModal={() => setShowNewModal(true)}
          unreadNotifications={unreadNotifications}
          rightPanel={rightPanel}
          onTogglePanel={(panel) => setRightPanel(panel)}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
          connectionStatus={connectionStatus}
          typingByConversation={typingNamesByConv}
          isLoadingConversations={isLoadingConversations}
        />
      </div>

      {/* Main chat pane */}
      <div
        className={`${
          activeConversationId ? 'flex' : 'hidden md:flex'
        } flex-1 min-w-0 h-full ${rightPanel !== 'none' ? 'hidden lg:flex' : 'flex'}`}
      >
        <ChatWindow
          currentUser={currentUser}
          conversation={activeConversation}
          messages={activeMessages}
          hasMore={Boolean(activeConversationId && hasMoreByConv[activeConversationId])}
          isLoadingMessages={isLoadingMessages}
          isLoadingMore={isLoadingMore}
          typingUsers={activeTypingUsers}
          onLoadMore={() => void handleLoadMore()}
          onSendMessage={handleSendMessage}
          onEditMessage={handleEditMessage}
          onDeleteMessage={handleDeleteMessage}
          onTypingStart={handleTypingStart}
          onTypingStop={handleTypingStop}
          onOpenInfo={() => setRightPanel((p) => (p === 'info' ? 'none' : 'info'))}
          onBackMobile={() => {
            setActiveConversationId(null);
            setRightPanel('none');
          }}
          onOpenNewModal={() => setShowNewModal(true)}
          isInfoOpen={rightPanel === 'info'}
        />
      </div>

      {/* Right contextual panels */}
      {rightPanel === 'info' && activeConversation && (
        <GroupInfoPanel
          currentUser={currentUser}
          conversation={activeConversation}
          onClose={() => setRightPanel('none')}
          onConversationUpdated={(updated) => {
            setConversations((prev) =>
              sortConversations(prev.map((c) => (c.id === updated.id ? updated : c)))
            );
          }}
          onLeftGroup={(convId) => {
            setConversations((prev) => prev.filter((c) => c.id !== convId));
            setActiveConversationId(null);
            setRightPanel('none');
          }}
        />
      )}

      {rightPanel === 'notifications' && (
        <NotificationsPanel
          notifications={notifications}
          unreadCount={unreadNotifications}
          onClose={() => setRightPanel('none')}
          onSelectNotification={(n) => void handleSelectNotification(n)}
          onMarkAllRead={() => void handleMarkAllNotificationsRead()}
          onClearAll={() => void handleClearNotifications()}
        />
      )}

      {rightPanel === 'profile' && (
        <ProfilePanel
          user={currentUser}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((prev) => !prev)}
          onProfileUpdated={(updated) => setCurrentUser(updated)}
          onLogout={() => void handleLogout()}
          onClose={() => setRightPanel('none')}
        />
      )}

      {/* New direct / group modal */}
      {showNewModal && (
        <NewConversationModal
          onClose={() => setShowNewModal(false)}
          onConversationReady={handleConversationReady}
        />
      )}

      {/* Subtle real-time notification toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 w-80 max-w-[calc(100vw-2.5rem)] rounded-xl border border-[#E2E5EA] dark:border-slate-700 bg-white dark:bg-[#0F172A] shadow-lg p-3.5 flex items-start gap-3"
        >
          <button
            type="button"
            onClick={() => {
              if (toast.conversationId) {
                handleSelectConversation(toast.conversationId);
              }
              setToast(null);
            }}
            className="flex-1 min-w-0 text-left"
          >
            <div className="text-sm font-semibold text-[#111827] dark:text-white truncate">
              {toast.title}
            </div>
            <div className="text-xs text-[#5B6472] dark:text-slate-400 mt-0.5 line-clamp-2">
              {toast.body}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
