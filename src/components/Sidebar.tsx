import { useState, useEffect } from 'react';
import { Bell, MessageSquarePlus, Moon, Search, Sun, X } from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import { api } from '../lib/api.ts';
import { formatRelativeTime, getConversationTitle, getDirectPeer } from '../lib/format.ts';
import type {
  Conversation,
  ConversationFilter,
  RightPanelMode,
  User,
} from '../types.ts';

interface SidebarProps {
  currentUser: User;
  conversations: Conversation[];
  activeConversationId: string | null;
  filter: ConversationFilter;
  onFilterChange: (filter: ConversationFilter) => void;
  onSelectConversation: (id: string) => void;
  onStartDirectWithUser: (userId: string) => void;
  onOpenNewModal: () => void;
  unreadNotifications: number;
  rightPanel: RightPanelMode;
  onTogglePanel: (panel: RightPanelMode) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  connectionStatus: 'connected' | 'connecting' | 'disconnected';
  typingByConversation: Record<string, string[]>;
  isLoadingConversations: boolean;
}

export function Sidebar({
  currentUser,
  conversations,
  activeConversationId,
  filter,
  onFilterChange,
  onSelectConversation,
  onStartDirectWithUser,
  onOpenNewModal,
  unreadNotifications,
  rightPanel,
  onTogglePanel,
  darkMode,
  onToggleDarkMode,
  connectionStatus,
  typingByConversation,
  isLoadingConversations,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [matchingUsers, setMatchingUsers] = useState<User[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  const trimmed = search.trim().toLowerCase();

  useEffect(() => {
    if (!trimmed) {
      setMatchingUsers([]);
      setSearchingUsers(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await api.searchUsers(trimmed);
        if (!cancelled) {
          setMatchingUsers(res.users);
        }
      } catch {
        if (!cancelled) setMatchingUsers([]);
      } finally {
        if (!cancelled) setSearchingUsers(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const filteredConversations = conversations.filter((conv) => {
    if (filter === 'direct' && conv.type !== 'direct') return false;
    if (filter === 'group' && conv.type !== 'group') return false;
    if (filter === 'unread' && conv.unreadCount <= 0) return false;
    if (!trimmed) return true;
    const title = getConversationTitle(conv, currentUser.id).toLowerCase();
    const lastContent = conv.lastMessage?.content?.toLowerCase() || '';
    const participantHit = conv.participants.some(
      (p) => p.name.toLowerCase().includes(trimmed) || p.email.toLowerCase().includes(trimmed)
    );
    return title.includes(trimmed) || lastContent.includes(trimmed) || participantHit;
  });

  const existingDirectPeerIds = new Set(
    conversations
      .filter((c) => c.type === 'direct')
      .map((c) => getDirectPeer(c, currentUser.id)?.id)
      .filter((id): id is string => Boolean(id))
  );

  const discoverUsers = matchingUsers.filter((u) => !existingDirectPeerIds.has(u.id));

  const filterOptions: Array<{ key: ConversationFilter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'direct', label: 'Direct' },
    { key: 'group', label: 'Groups' },
    { key: 'unread', label: 'Unread' },
  ];

  return (
    <aside className="w-full md:w-[300px] lg:w-[320px] shrink-0 h-full flex flex-col border-r border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E5EA] dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true" className="shrink-0">
            <rect width="28" height="28" rx="7" fill="#1D4ED8" />
            <path
              d="M8.5 11.5C8.5 9.843 9.843 8.5 11.5 8.5H16.5C18.157 8.5 19.5 9.843 19.5 11.5V14.5C19.5 16.157 18.157 17.5 16.5 17.5H12.5L9.5 20V17.1C8.88 16.55 8.5 15.77 8.5 14.9V11.5Z"
              fill="white"
            />
          </svg>
          <span className="font-display text-base font-semibold tracking-tight text-[#111827] dark:text-white whitespace-nowrap shrink-0">
            SyncSpace
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenNewModal}
            aria-label="New conversation"
            title="New conversation"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800 transition-colors"
          >
            <MessageSquarePlus className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={() => onTogglePanel(rightPanel === 'notifications' ? 'none' : 'notifications')}
            aria-label="Notifications"
            title="Notifications"
            className={`relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              rightPanel === 'notifications'
                ? 'bg-[#EEF2FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800'
            }`}
          >
            <Bell className="w-[18px] h-[18px]" />
            {unreadNotifications > 0 && (
              <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#1D4ED8] text-white text-[10px] font-mono font-semibold tabular-nums flex items-center justify-center">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Light theme' : 'Dark theme'}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>
        </div>
      </div>

      {/* Search & filter controls */}
      <div className="p-3 space-y-2.5 border-b border-[#E2E5EA] dark:border-slate-800 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people or chats..."
            aria-label="Search conversations and users"
            className="w-full h-9 pl-9 pr-8 rounded-lg bg-[#F6F7F9] dark:bg-[#1E293B] border border-transparent focus:border-[#1D4ED8] dark:focus:border-blue-500 text-sm text-[#111827] dark:text-white placeholder:text-slate-400 transition-colors"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#F1F3F6] dark:bg-[#1E293B]">
          {filterOptions.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => onFilterChange(opt.key)}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === opt.key
                  ? 'bg-white dark:bg-[#0F172A] text-[#111827] dark:text-white shadow-sm'
                  : 'text-[#5B6472] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto sync-scroll">
        {isLoadingConversations ? (
          <div className="p-3 space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="flex items-center gap-3 p-2.5 rounded-lg animate-pulse">
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-4/5 rounded bg-slate-100 dark:bg-slate-800/70" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-1.5">
            {filteredConversations.length > 0 && (
              <div className="px-2 space-y-0.5">
                {filteredConversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const title = getConversationTitle(conv, currentUser.id);
                  const peer = getDirectPeer(conv, currentUser.id);
                  const typingNames = typingByConversation[conv.id] || [];

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-lg text-left transition-colors ${
                        isActive
                          ? 'bg-[#EEF2FF] dark:bg-blue-950/50'
                          : 'hover:bg-[#F6F7F9] dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <Avatar
                        name={title}
                        color={peer?.avatarColor}
                        isGroup={conv.type === 'group'}
                        showPresence={conv.type === 'direct' && Boolean(peer)}
                        isOnline={Boolean(peer?.isOnline)}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm truncate ${
                              conv.unreadCount > 0 || isActive
                                ? 'font-semibold text-[#111827] dark:text-white'
                                : 'font-medium text-[#1E293B] dark:text-slate-200'
                            }`}
                          >
                            {title}
                          </span>
                          {conv.lastMessage && (
                            <span className="text-[11px] font-mono tabular-nums text-[#5B6472] dark:text-slate-400 shrink-0">
                              {formatRelativeTime(conv.lastMessage.createdAt)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              typingNames.length > 0
                                ? 'text-[#1D4ED8] dark:text-blue-400 font-medium'
                                : conv.unreadCount > 0
                                ? 'text-[#1E293B] dark:text-slate-200 font-medium'
                                : 'text-[#5B6472] dark:text-slate-400'
                            }`}
                          >
                            {typingNames.length > 0
                              ? `${typingNames.join(', ')} typing...`
                              : conv.lastMessage
                              ? conv.type === 'group' && !conv.lastMessage.isDeleted
                                ? `${conv.lastMessage.senderId === currentUser.id ? 'You' : conv.lastMessage.senderName.split(' ')[0]}: ${conv.lastMessage.content}`
                                : conv.lastMessage.content
                              : conv.type === 'group'
                              ? `${conv.participants.length} members · No messages yet`
                              : 'No messages yet'}
                          </p>
                          {conv.unreadCount > 0 && (
                            <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#1D4ED8] text-white text-[11px] font-mono font-semibold tabular-nums flex items-center justify-center shrink-0">
                              {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Search results for people without an existing DM */}
            {trimmed && (discoverUsers.length > 0 || searchingUsers) && (
              <div className="mt-3 pt-3 border-t border-[#E2E5EA] dark:border-slate-800 px-2">
                <div className="px-2.5 pb-1.5 text-xs font-medium text-[#5B6472] dark:text-slate-400">
                  Start a conversation
                </div>
                {searchingUsers ? (
                  <p className="px-2.5 py-2 text-xs text-slate-400">Searching people...</p>
                ) : (
                  <div className="space-y-0.5">
                    {discoverUsers.map((person) => (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => {
                          setSearch('');
                          onStartDirectWithUser(person.id);
                        }}
                        className="w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-[#F6F7F9] dark:hover:bg-slate-800/60 transition-colors"
                      >
                        <Avatar
                          name={person.name}
                          color={person.avatarColor}
                          size="sm"
                          showPresence
                          isOnline={person.isOnline}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-[#111827] dark:text-white truncate">
                            {person.name}
                          </div>
                          <div className="text-xs text-[#5B6472] dark:text-slate-400 truncate">
                            {person.title} · {person.email}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Empty state */}
            {filteredConversations.length === 0 && (!trimmed || (discoverUsers.length === 0 && !searchingUsers)) && (
              <div className="px-6 py-12 text-center space-y-3">
                <p className="text-sm font-medium text-[#1E293B] dark:text-slate-200">
                  {trimmed
                    ? 'No matching people or chats'
                    : filter === 'unread'
                    ? 'All caught up'
                    : 'No conversations yet'}
                </p>
                <p className="text-xs text-[#5B6472] dark:text-slate-400 leading-relaxed">
                  {trimmed
                    ? 'Try a different name or email address.'
                    : filter === 'unread'
                    ? 'Every conversation has been read.'
                    : 'Start a direct message or create a group channel with teammates.'}
                </p>
                {!trimmed && filter === 'all' && (
                  <button
                    type="button"
                    onClick={onOpenNewModal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>New Conversation</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Current user profile footer */}
      <button
        type="button"
        onClick={() => onTogglePanel(rightPanel === 'profile' ? 'none' : 'profile')}
        className={`p-3 border-t border-[#E2E5EA] dark:border-slate-800 flex items-center gap-3 text-left transition-colors shrink-0 ${
          rightPanel === 'profile'
            ? 'bg-[#EEF2FF] dark:bg-blue-950/40'
            : 'hover:bg-[#F6F7F9] dark:hover:bg-slate-800/60'
        }`}
      >
        <Avatar
          name={currentUser.name}
          color={currentUser.avatarColor}
          size="md"
          showPresence
          isOnline={connectionStatus === 'connected'}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-[#111827] dark:text-white truncate">
            {currentUser.name}
          </div>
          <div className="text-xs text-[#5B6472] dark:text-slate-400 truncate">
            {currentUser.title} ·{' '}
            {connectionStatus === 'connected'
              ? 'Connected'
              : connectionStatus === 'connecting'
              ? 'Connecting'
              : 'Reconnecting'}
          </div>
        </div>
      </button>
    </aside>
  );
}
