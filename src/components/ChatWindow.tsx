import { useState, useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Info,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import {
  formatDayLabel,
  formatLastSeen,
  formatTime,
  getConversationTitle,
  getDirectPeer,
} from '../lib/format.ts';
import type { Conversation, Message, User } from '../types.ts';

interface ChatWindowProps {
  currentUser: User;
  conversation: Conversation | null;
  messages: Message[];
  hasMore: boolean;
  isLoadingMessages: boolean;
  isLoadingMore: boolean;
  typingUsers: string[];
  onLoadMore: () => void;
  onSendMessage: (content: string) => void;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onTypingStart: () => void;
  onTypingStop: () => void;
  onOpenInfo: () => void;
  onBackMobile: () => void;
  onOpenNewModal: () => void;
  isInfoOpen: boolean;
}

export function ChatWindow({
  currentUser,
  conversation,
  messages,
  hasMore,
  isLoadingMessages,
  isLoadingMore,
  typingUsers,
  onLoadMore,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onTypingStart,
  onTypingStop,
  onOpenInfo,
  onBackMobile,
  onOpenNewModal,
  isInfoOpen,
}: ChatWindowProps) {
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [messageFilter, setMessageFilter] = useState('');
  const [emptyImgFailed, setEmptyImgFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isTypingActiveRef = useRef(false);
  const prevConvIdRef = useRef<string | null>(null);
  const prevMessageCountRef = useRef(0);

  // Reset local composer/search state on conversation change
  useEffect(() => {
    setEditingId(null);
    setConfirmDeleteId(null);
    setSearchOpen(false);
    setMessageFilter('');
    setActionError(null);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingActiveRef.current) {
      onTypingStop();
      isTypingActiveRef.current = false;
    }
  }, [conversation?.id, onTypingStop]);

  // Auto-scroll when switching conversations or when new messages arrive near the bottom
  useEffect(() => {
    const convChanged = prevConvIdRef.current !== (conversation?.id || null);
    const added = messages.length > prevMessageCountRef.current;
    const container = scrollContainerRef.current;
    const nearBottom =
      !container || container.scrollHeight - container.scrollTop - container.clientHeight < 180;

    if (convChanged || (added && nearBottom)) {
      window.requestAnimationFrame(() => {
        bottomRef.current?.scrollIntoView({ behavior: convChanged ? 'auto' : 'smooth' });
      });
    }

    prevConvIdRef.current = conversation?.id || null;
    prevMessageCountRef.current = messages.length;
  }, [conversation?.id, messages.length]);

  // Auto-size textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [draft]);

  if (!conversation) {
    return (
      <main className="flex-1 flex flex-col items-center justify-center p-8 bg-[#F6F7F9] dark:bg-[#0B0F17] text-center">
        <div className="max-w-md w-full space-y-6">
          <div className="w-full aspect-[4/3] rounded-xl overflow-hidden border border-[#E2E5EA] dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
            {!emptyImgFailed ? (
              <img
                src="/src/assets/images/empty_chat_desk_1798339156451.jpg"
                alt="Minimalist workspace desk"
                referrerPolicy="no-referrer"
                onError={() => setEmptyImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-slate-200 to-slate-300 dark:from-slate-800 dark:to-slate-900" />
            )}
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-semibold tracking-tight text-[#111827] dark:text-white">
              Select a conversation
            </h2>
            <p className="text-sm text-[#5B6472] dark:text-slate-400 leading-relaxed">
              Choose a thread from the sidebar or start a new direct message or group channel with your team.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors whitespace-nowrap"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Start a Conversation</span>
          </button>
        </div>
      </main>
    );
  }

  const title = getConversationTitle(conversation, currentUser.id);
  const peer = getDirectPeer(conversation, currentUser.id);
  const onlineMemberCount = conversation.participants.filter((p) => p.isOnline).length;
  const otherParticipantIds = conversation.participants
    .map((p) => p.id)
    .filter((id) => id !== currentUser.id);

  function handleDraftChange(value: string) {
    setDraft(value);
    if (value.trim()) {
      if (!isTypingActiveRef.current) {
        isTypingActiveRef.current = true;
        onTypingStart();
      }
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = window.setTimeout(() => {
        isTypingActiveRef.current = false;
        onTypingStop();
      }, 2200);
    } else if (isTypingActiveRef.current) {
      isTypingActiveRef.current = false;
      onTypingStop();
    }
  }

  function submitDraft() {
    const content = draft.trim();
    if (!content) return;
    setDraft('');
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isTypingActiveRef.current) {
      isTypingActiveRef.current = false;
      onTypingStop();
    }
    onSendMessage(content);
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitDraft();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitDraft();
    }
  }

  async function saveEdit() {
    if (!editingId || !editingText.trim()) return;
    setActionError(null);
    setEditSaving(true);
    try {
      await onEditMessage(editingId, editingText.trim());
      setEditingId(null);
      setEditingText('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to edit message.');
    } finally {
      setEditSaving(false);
    }
  }

  async function confirmDelete() {
    if (!confirmDeleteId) return;
    setActionError(null);
    setDeleteBusy(true);
    try {
      await onDeleteMessage(confirmDeleteId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete message.');
    } finally {
      setDeleteBusy(false);
    }
  }

  function renderReceipt(msg: Message) {
    if (msg.pending) {
      return (
        <span title="Sending" className="text-slate-300">
          <Check className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (msg.failed) {
      return (
        <span className="text-[11px] text-red-200 font-medium">Failed</span>
      );
    }
    const readByOthers = otherParticipantIds.length > 0 && otherParticipantIds.some((id) => msg.readBy.includes(id));
    const allRead =
      otherParticipantIds.length > 0 && otherParticipantIds.every((id) => msg.readBy.includes(id));
    const deliveredToOther =
      otherParticipantIds.length > 0 && otherParticipantIds.some((id) => msg.deliveredTo.includes(id));

    if (allRead || (conversation!.type === 'direct' && readByOthers)) {
      return (
        <span title="Read" aria-label="Read" className="text-sky-200">
          <CheckCheck className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (deliveredToOther) {
      return (
        <span title="Delivered" aria-label="Delivered" className="text-blue-200/80">
          <CheckCheck className="w-3.5 h-3.5" />
        </span>
      );
    }
    return (
      <span title="Sent" aria-label="Sent" className="text-blue-200/70">
        <Check className="w-3.5 h-3.5" />
      </span>
    );
  }

  const visibleMessages = messageFilter.trim()
    ? messages.filter(
        (m) =>
          !m.isDeleted &&
          m.content.toLowerCase().includes(messageFilter.trim().toLowerCase())
      )
    : messages;

  return (
    <main className="flex-1 min-w-0 h-full flex flex-col bg-[#F6F7F9] dark:bg-[#0B0F17]">
      {/* Chat header */}
      <header className="h-16 px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Back to conversations"
            className="md:hidden w-9 h-9 -ml-1 rounded-lg flex items-center justify-center text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <Avatar
            name={title}
            color={peer?.avatarColor}
            isGroup={conversation.type === 'group'}
            showPresence={conversation.type === 'direct' && Boolean(peer)}
            isOnline={Boolean(peer?.isOnline)}
          />

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white truncate">
              {title}
            </h2>
            <p className="text-xs text-[#5B6472] dark:text-slate-400 truncate">
              {typingUsers.length > 0 ? (
                <span className="text-[#1D4ED8] dark:text-blue-400 font-medium">
                  {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
                </span>
              ) : conversation.type === 'group' ? (
                `${conversation.participants.length} members · ${onlineMemberCount} online`
              ) : peer ? (
                formatLastSeen(peer.lastSeen, peer.isOnline)
              ) : (
                'Direct message'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              setMessageFilter('');
            }}
            aria-label="Search in conversation"
            title="Search messages"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              searchOpen
                ? 'bg-[#EEF2FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800'
            }`}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>
          <button
            type="button"
            onClick={onOpenInfo}
            aria-label={conversation.type === 'group' ? 'Group info' : 'Contact info'}
            title={conversation.type === 'group' ? 'Group info' : 'Contact info'}
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
              isInfoOpen
                ? 'bg-[#EEF2FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-400'
                : 'text-[#475569] dark:text-slate-300 hover:bg-[#EEF0F4] dark:hover:bg-slate-800'
            }`}
          >
            <Info className="w-[18px] h-[18px]" />
          </button>
        </div>
      </header>

      {/* Inline message search bar */}
      {searchOpen && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={messageFilter}
            onChange={(e) => setMessageFilter(e.target.value)}
            placeholder="Filter messages in this conversation..."
            className="flex-1 bg-transparent text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:outline-none"
          />
          {messageFilter && (
            <span className="text-xs font-mono tabular-nums text-[#5B6472] dark:text-slate-400 shrink-0">
              {visibleMessages.length} found
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setMessageFilter('');
            }}
            aria-label="Close search"
            className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Message stream */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto sync-scroll px-4 sm:px-6 py-5"
      >
        <div className="max-w-3xl mx-auto space-y-4">
          {hasMore && !messageFilter.trim() && (
            <div className="flex justify-center pb-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={onLoadMore}
                className="px-3.5 py-1.5 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#0F172A] text-xs font-medium text-[#475569] dark:text-slate-300 hover:bg-[#F6F7F9] dark:hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {isLoadingMore ? 'Loading earlier messages...' : 'Load earlier messages'}
              </button>
            </div>
          )}

          {isLoadingMessages ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[#5B6472] dark:text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-xs">Loading conversation history...</span>
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm font-medium text-[#1E293B] dark:text-slate-200">
                {messageFilter.trim() ? 'No messages match your search' : `Start talking in ${title}`}
              </p>
              <p className="text-xs text-[#5B6472] dark:text-slate-400">
                {messageFilter.trim()
                  ? 'Try searching for another word or clear the filter.'
                  : 'Messages are delivered instantly and saved to the conversation history.'}
              </p>
            </div>
          ) : (
            visibleMessages.map((msg, idx) => {
              const isMine = msg.senderId === currentUser.id;
              const prev = idx > 0 ? visibleMessages[idx - 1] : null;
              const showDayDivider =
                !prev ||
                new Date(prev.createdAt).toDateString() !==
                  new Date(msg.createdAt).toDateString();
              const isGrouped =
                !showDayDivider &&
                prev?.senderId === msg.senderId &&
                new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                  5 * 60 * 1000;
              const isEditing = editingId === msg.id;
              const isConfirmingDelete = confirmDeleteId === msg.id;

              return (
                <div key={msg.id}>
                  {showDayDivider && (
                    <div className="flex items-center gap-4 my-5">
                      <div className="flex-1 h-px bg-[#E2E5EA] dark:bg-slate-800" />
                      <span className="text-xs font-medium text-[#5B6472] dark:text-slate-400 whitespace-nowrap">
                        {formatDayLabel(msg.createdAt)}
                      </span>
                      <div className="flex-1 h-px bg-[#E2E5EA] dark:bg-slate-800" />
                    </div>
                  )}

                  <div
                    className={`group flex items-end gap-2.5 ${
                      isMine ? 'justify-end' : 'justify-start'
                    } ${isGrouped ? 'mt-1' : 'mt-3'}`}
                  >
                    {!isMine && (
                      <div className="w-8 shrink-0">
                        {!isGrouped && (
                          <Avatar
                            name={msg.sender?.name || 'User'}
                            color={msg.sender?.avatarColor}
                            size="sm"
                          />
                        )}
                      </div>
                    )}

                    <div
                      className={`max-w-[78%] sm:max-w-[70%] flex flex-col ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      {!isMine && !isGrouped && conversation.type === 'group' && (
                        <span className="text-xs font-medium text-[#475569] dark:text-slate-400 mb-1 ml-1">
                          {msg.sender?.name || 'Team Member'}
                        </span>
                      )}

                      <div className="flex items-center gap-1.5">
                        {/* Edit / Delete hover actions for own messages */}
                        {isMine && !msg.isDeleted && !msg.pending && !isEditing && !isConfirmingDelete && (
                          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 mr-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditingText(msg.content);
                              }}
                              aria-label="Edit message"
                              title="Edit"
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#5B6472] hover:text-[#111827] hover:bg-[#E8ECF2] dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(msg.id)}
                              aria-label="Delete message"
                              title="Delete"
                              className="w-7 h-7 rounded-md flex items-center justify-center text-[#5B6472] hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {isEditing ? (
                          <div className="w-72 sm:w-96 p-2.5 rounded-xl border border-[#1D4ED8] bg-white dark:bg-[#0F172A] space-y-2">
                            <textarea
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              rows={2}
                              autoFocus
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void saveEdit();
                                } else if (e.key === 'Escape') {
                                  setEditingId(null);
                                }
                              }}
                              className="w-full bg-transparent text-sm text-[#111827] dark:text-white resize-none focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 text-xs font-medium rounded-md text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={editSaving || !editingText.trim()}
                                onClick={() => void saveEdit()}
                                className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-60"
                              >
                                {editSaving ? 'Saving...' : 'Save'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`px-3.5 py-2 rounded-2xl text-sm leading-relaxed break-words whitespace-pre-wrap ${
                              msg.isDeleted
                                ? 'bg-[#EEF0F4] dark:bg-slate-800/70 text-[#5B6472] dark:text-slate-400 italic border border-[#E2E5EA] dark:border-slate-700'
                                : isMine
                                ? 'bg-[#1D4ED8] text-white rounded-br-sm'
                                : 'bg-white dark:bg-[#111827] text-[#111827] dark:text-slate-100 border border-[#E2E5EA] dark:border-slate-800 rounded-bl-sm'
                            }`}
                          >
                            <p>{msg.content}</p>
                            <div
                              className={`mt-1 flex items-center justify-end gap-1.5 text-[11px] font-mono tabular-nums ${
                                msg.isDeleted
                                  ? 'text-[#5B6472] dark:text-slate-500'
                                  : isMine
                                  ? 'text-blue-100/90'
                                  : 'text-[#5B6472] dark:text-slate-400'
                              }`}
                            >
                              {msg.editedAt && !msg.isDeleted && <span>edited</span>}
                              <span>{formatTime(msg.createdAt)}</span>
                              {isMine && !msg.isDeleted && renderReceipt(msg)}
                            </div>
                          </div>
                        )}
                      </div>

                      {isConfirmingDelete && (
                        <div className="mt-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#0F172A] flex items-center gap-3 text-xs">
                          <span className="text-[#1E293B] dark:text-slate-200">Delete this message?</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="font-medium text-[#5B6472] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deleteBusy}
                            onClick={() => void confirmDelete()}
                            className="font-medium text-red-600 hover:text-red-700 dark:text-red-400"
                          >
                            {deleteBusy ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Message composer */}
      <form
        onSubmit={handleFormSubmit}
        className="px-4 sm:px-6 py-3.5 border-t border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A] shrink-0"
      >
        <div className="max-w-3xl mx-auto">
          {actionError && (
            <div
              role="alert"
              className="mb-2 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
                className="text-red-500 hover:text-red-700 dark:hover:text-red-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-end gap-2.5 p-2 rounded-xl border border-[#D4D9E2] dark:border-slate-700 bg-[#F6F7F9] dark:bg-[#111827] focus-within:border-[#1D4ED8] dark:focus-within:border-blue-500 transition-colors">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Message ${title}...`}
              aria-label="Message input"
              className="flex-1 max-h-36 px-2 py-1.5 bg-transparent text-sm text-[#111827] dark:text-white placeholder:text-slate-400 resize-none focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send message"
              className="h-9 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-40 text-white text-sm font-medium flex items-center gap-1.5 transition-colors shrink-0 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#5B6472] dark:text-slate-500 px-1">
            <span>Enter to send · Shift + Enter for new line</span>
            {typingUsers.length > 0 && (
              <span className="text-[#1D4ED8] dark:text-blue-400 font-medium">
                {typingUsers.join(', ')} typing...
              </span>
            )}
          </div>
        </div>
      </form>
    </main>
  );
}
