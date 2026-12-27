import { useState, useEffect, type FormEvent } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import { api } from '../lib/api.ts';
import type { Conversation, User } from '../types.ts';

interface NewConversationModalProps {
  onClose: () => void;
  onConversationReady: (conversation: Conversation) => void;
}

export function NewConversationModal({
  onClose,
  onConversationReady,
}: NewConversationModalProps) {
  const [tab, setTab] = useState<'direct' | 'group'>('direct');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<User[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoadingUsers(true);
      try {
        const res = await api.searchUsers(query);
        if (!cancelled) setUsers(res.users);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load team directory');
        }
      } finally {
        if (!cancelled) setLoadingUsers(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function startDirect(userId: string) {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createDirectConversation(userId);
      onConversationReady(res.conversation);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start conversation');
    } finally {
      setSubmitting(false);
    }
  }

  function toggleMember(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!groupName.trim()) {
      setError('Please enter a group name.');
      return;
    }
    if (selectedIds.length === 0) {
      setError('Select at least one team member.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createGroupConversation({
        name: groupName.trim(),
        description: groupDesc.trim(),
        memberIds: selectedIds,
      });
      onConversationReady(res.conversation);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0F17]/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-conv-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-[#E2E5EA] dark:border-slate-800 flex items-center justify-between">
          <h3 id="new-conv-title" className="text-base font-semibold text-[#111827] dark:text-white">
            New Conversation
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto sync-scroll flex-1">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-[#EEF0F4] dark:bg-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                setTab('direct');
                setError(null);
              }}
              className={`py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'direct'
                  ? 'bg-white dark:bg-[#0F172A] text-[#111827] dark:text-white shadow-sm'
                  : 'text-[#5B6472] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              Direct Message
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('group');
                setError(null);
              }}
              className={`py-1.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === 'group'
                  ? 'bg-white dark:bg-[#0F172A] text-[#111827] dark:text-white shadow-sm'
                  : 'text-[#5B6472] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              New Group
            </button>
          </div>

          {tab === 'group' && (
            <form id="create-group-form" onSubmit={handleCreateGroup} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="group-name"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
                >
                  Group name
                </label>
                <input
                  id="group-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Product Engineering"
                  className="w-full h-10 px-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white focus:border-[#1D4ED8]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="group-desc"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
                >
                  Description <span className="font-normal text-[#5B6472]">(optional)</span>
                </label>
                <input
                  id="group-desc"
                  type="text"
                  maxLength={240}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Daily engineering sync and release planning"
                  className="w-full h-10 px-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white focus:border-[#1D4ED8]"
                />
              </div>
            </form>
          )}

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search teammates by name or email..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-[#F6F7F9] dark:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:border-[#1D4ED8]"
            />
          </div>

          {error && (
            <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="space-y-1">
            {tab === 'group' && (
              <div className="text-xs font-medium text-[#5B6472] dark:text-slate-400 px-1 pb-1">
                Select members · {selectedIds.length} selected
              </div>
            )}

            {loadingUsers ? (
              <div className="py-8 flex justify-center text-[#5B6472]">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            ) : users.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#1E293B] dark:text-slate-200">
                  No teammates found
                </p>
                <p className="text-xs text-[#5B6472] dark:text-slate-400">
                  Invite a colleague to register an account in SyncSpace to start chatting.
                </p>
              </div>
            ) : (
              users.map((person) => {
                const selected = selectedIds.includes(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      tab === 'direct' ? void startDirect(person.id) : toggleMember(person.id)
                    }
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                      tab === 'group' && selected
                        ? 'bg-[#EEF2FF] dark:bg-blue-950/50'
                        : 'hover:bg-[#F6F7F9] dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Avatar
                      name={person.name}
                      color={person.avatarColor}
                      size="md"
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
                    {tab === 'group' && (
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          selected
                            ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                            : 'border-[#CBD5E1] dark:border-slate-600'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {tab === 'group' && (
          <div className="px-5 py-3.5 border-t border-[#E2E5EA] dark:border-slate-800 flex items-center justify-end gap-2 bg-[#F6F7F9] dark:bg-[#0B0F17]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg text-[#475569] dark:text-slate-300 hover:bg-[#E2E5EA] dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-group-form"
              disabled={submitting || !groupName.trim() || selectedIds.length === 0}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Create Group</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
