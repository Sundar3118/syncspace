import { useState, useEffect, type FormEvent } from 'react';
import {
  Check,
  Loader2,
  LogOut,
  Pencil,
  Shield,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import { api } from '../lib/api.ts';
import { formatLastSeen, getDirectPeer } from '../lib/format.ts';
import type { Conversation, User } from '../types.ts';

interface GroupInfoPanelProps {
  currentUser: User;
  conversation: Conversation;
  onClose: () => void;
  onConversationUpdated: (conversation: Conversation) => void;
  onLeftGroup: (conversationId: string) => void;
}

export function GroupInfoPanel({
  currentUser,
  conversation,
  onClose,
  onConversationUpdated,
  onLeftGroup,
}: GroupInfoPanelProps) {
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(conversation.name);
  const [descDraft, setDescDraft] = useState(conversation.description);
  const [saving, setSaving] = useState(false);
  const [addingOpen, setAddingOpen] = useState(false);
  const [availableUsers, setAvailableUsers] = useState<User[]>([]);
  const [selectedNewIds, setSelectedNewIds] = useState<string[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setNameDraft(conversation.name);
    setDescDraft(conversation.description);
    setEditing(false);
    setAddingOpen(false);
    setConfirmLeave(false);
    setError(null);
  }, [conversation.id, conversation.name, conversation.description]);

  const isGroup = conversation.type === 'group';
  const isAdmin = conversation.admins.includes(currentUser.id);
  const peer = getDirectPeer(conversation, currentUser.id);

  async function openAddMembers() {
    setAddingOpen(true);
    setSelectedNewIds([]);
    setError(null);
    setLoadingUsers(true);
    try {
      const res = await api.searchUsers('');
      const existing = new Set(conversation.participants.map((p) => p.id));
      setAvailableUsers(res.users.filter((u) => !existing.has(u.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users');
    } finally {
      setLoadingUsers(false);
    }
  }

  async function handleSaveDetails(e: FormEvent) {
    e.preventDefault();
    if (!nameDraft.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.updateGroup(conversation.id, {
        name: nameDraft.trim(),
        description: descDraft.trim(),
      });
      onConversationUpdated(res.conversation);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update group');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmAddMembers() {
    if (selectedNewIds.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.addGroupMembers(conversation.id, selectedNewIds);
      onConversationUpdated(res.conversation);
      setAddingOpen(false);
      setSelectedNewIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add members');
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    setBusyMemberId(memberId);
    setError(null);
    try {
      const res = await api.removeGroupMember(conversation.id, memberId);
      if (res.conversation) {
        onConversationUpdated(res.conversation);
      } else {
        onLeftGroup(conversation.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member');
    } finally {
      setBusyMemberId(null);
    }
  }

  async function handleToggleAdmin(memberId: string, currentlyAdmin: boolean) {
    setBusyMemberId(memberId);
    setError(null);
    try {
      const res = await api.setMemberRole(
        conversation.id,
        memberId,
        currentlyAdmin ? 'member' : 'admin'
      );
      onConversationUpdated(res.conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role');
    } finally {
      setBusyMemberId(null);
    }
  }

  return (
    <aside className="w-full md:w-[320px] shrink-0 h-full flex flex-col border-l border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      <div className="h-16 px-4 border-b border-[#E2E5EA] dark:border-slate-800 flex items-center justify-between shrink-0">
        <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
          {isGroup ? 'Group Details' : 'Contact Info'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details panel"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto sync-scroll p-5 space-y-6">
        {error && (
          <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!isGroup && peer ? (
          <div className="flex flex-col items-center text-center space-y-3">
            <Avatar
              name={peer.name}
              color={peer.avatarColor}
              size="xl"
              showPresence
              isOnline={peer.isOnline}
            />
            <div className="space-y-1">
              <h4 className="text-lg font-semibold text-[#111827] dark:text-white">{peer.name}</h4>
              <p className="text-xs text-[#5B6472] dark:text-slate-400">
                {peer.title} · {formatLastSeen(peer.lastSeen, peer.isOnline)}
              </p>
            </div>
            <div className="w-full pt-4 border-t border-[#E2E5EA] dark:border-slate-800 text-left space-y-3">
              <div>
                <div className="text-xs font-medium text-[#5B6472] dark:text-slate-400">Email</div>
                <div className="text-sm text-[#111827] dark:text-slate-200 mt-0.5 break-all">
                  {peer.email}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium text-[#5B6472] dark:text-slate-400">About</div>
                <div className="text-sm text-[#111827] dark:text-slate-200 mt-0.5">
                  {peer.bio || 'No bio added yet.'}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Group identity */}
            <div className="flex flex-col items-center text-center space-y-3">
              <Avatar name={conversation.name} isGroup size="xl" />
              {!editing ? (
                <div className="space-y-1.5 w-full">
                  <div className="flex items-center justify-center gap-2">
                    <h4 className="text-lg font-semibold text-[#111827] dark:text-white truncate">
                      {conversation.name}
                    </h4>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        aria-label="Edit group details"
                        className="w-7 h-7 rounded-md flex items-center justify-center text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#5B6472] dark:text-slate-400">
                    {conversation.participants.length} members ·{' '}
                    {conversation.participants.filter((p) => p.isOnline).length} online
                  </p>
                  {conversation.description && (
                    <p className="text-sm text-[#475569] dark:text-slate-300 leading-relaxed pt-1">
                      {conversation.description}
                    </p>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveDetails} className="w-full space-y-2.5 text-left">
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white"
                  />
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={descDraft}
                    onChange={(e) => setDescDraft(e.target.value)}
                    placeholder="Add a short description..."
                    className="w-full px-3 py-2 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white resize-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-60"
                    >
                      {saving ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </form>
              )}
            </div>

            {/* Members list */}
            <div className="pt-4 border-t border-[#E2E5EA] dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#475569] dark:text-slate-300">
                  Members ({conversation.participants.length})
                </span>
                {isAdmin && !addingOpen && (
                  <button
                    type="button"
                    onClick={() => void openAddMembers()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                )}
              </div>

              {addingOpen && (
                <div className="p-3 rounded-lg border border-[#E2E5EA] dark:border-slate-800 bg-[#F6F7F9] dark:bg-[#111827] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#111827] dark:text-white">
                      Add teammates
                    </span>
                    <button
                      type="button"
                      onClick={() => setAddingOpen(false)}
                      className="text-xs text-[#5B6472] hover:text-[#111827] dark:hover:text-white"
                    >
                      Cancel
                    </button>
                  </div>
                  {loadingUsers ? (
                    <div className="py-4 flex justify-center text-[#5B6472]">
                      <Loader2 className="w-4 h-4 animate-spin" />
                    </div>
                  ) : availableUsers.length === 0 ? (
                    <p className="text-xs text-[#5B6472] dark:text-slate-400 py-2">
                      All registered teammates are already in this group.
                    </p>
                  ) : (
                    <>
                      <div className="max-h-40 overflow-y-auto sync-scroll space-y-1">
                        {availableUsers.map((u) => {
                          const selected = selectedNewIds.includes(u.id);
                          return (
                            <button
                              key={u.id}
                              type="button"
                              onClick={() =>
                                setSelectedNewIds((prev) =>
                                  prev.includes(u.id)
                                    ? prev.filter((id) => id !== u.id)
                                    : [...prev, u.id]
                                )
                              }
                              className="w-full flex items-center gap-2.5 p-1.5 rounded-md hover:bg-white dark:hover:bg-slate-800 text-left"
                            >
                              <Avatar name={u.name} color={u.avatarColor} size="sm" />
                              <span className="text-xs font-medium text-[#111827] dark:text-white truncate flex-1">
                                {u.name}
                              </span>
                              <div
                                className={`w-4 h-4 rounded border flex items-center justify-center ${
                                  selected
                                    ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                                    : 'border-slate-300 dark:border-slate-600'
                                }`}
                              >
                                {selected && <Check className="w-3 h-3" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={selectedNewIds.length === 0 || saving}
                        onClick={() => void handleConfirmAddMembers()}
                        className="w-full py-1.5 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-xs font-medium"
                      >
                        {saving ? 'Adding...' : `Add Selected (${selectedNewIds.length})`}
                      </button>
                    </>
                  )}
                </div>
              )}

              <div className="space-y-1">
                {conversation.participants.map((member) => {
                  const memberIsAdmin = conversation.admins.includes(member.id);
                  const isSelf = member.id === currentUser.id;
                  const busy = busyMemberId === member.id;
                  return (
                    <div
                      key={member.id}
                      className="flex items-center gap-2.5 py-2 px-1 rounded-lg hover:bg-[#F6F7F9] dark:hover:bg-slate-800/50"
                    >
                      <Avatar
                        name={member.name}
                        color={member.avatarColor}
                        size="sm"
                        showPresence
                        isOnline={member.isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-[#111827] dark:text-white truncate">
                          {member.name}
                          {isSelf && (
                            <span className="text-xs font-normal text-[#5B6472] dark:text-slate-400">
                              {' '}
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#5B6472] dark:text-slate-400 truncate">
                          {memberIsAdmin ? 'Admin' : member.title} ·{' '}
                          {member.isOnline ? 'Online' : 'Offline'}
                        </div>
                      </div>

                      {isAdmin && !isSelf && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleAdmin(member.id, memberIsAdmin)}
                            title={memberIsAdmin ? 'Remove admin role' : 'Make admin'}
                            aria-label={memberIsAdmin ? `Remove admin role from ${member.name}` : `Make ${member.name} admin`}
                            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
                              memberIsAdmin
                                ? 'text-[#1D4ED8] dark:text-blue-400 hover:bg-[#EEF2FF] dark:hover:bg-blue-950/60'
                                : 'text-[#5B6472] hover:bg-[#E2E5EA] dark:text-slate-400 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveMember(member.id)}
                            title="Remove from group"
                            aria-label={`Remove ${member.name} from group`}
                            className="w-7 h-7 rounded-md flex items-center justify-center text-[#5B6472] hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/40 transition-colors"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Leave group */}
            <div className="pt-4 border-t border-[#E2E5EA] dark:border-slate-800">
              {!confirmLeave ? (
                <button
                  type="button"
                  onClick={() => setConfirmLeave(true)}
                  className="w-full py-2 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Leave Group</span>
                </button>
              ) : (
                <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 space-y-2.5">
                  <p className="text-xs text-red-800 dark:text-red-200">
                    Leave <strong>{conversation.name}</strong>? You will stop receiving new messages from this group.
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md text-[#475569] dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busyMemberId === currentUser.id}
                      onClick={() => void handleRemoveMember(currentUser.id)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-red-600 hover:bg-red-700 text-white"
                    >
                      {busyMemberId === currentUser.id ? 'Leaving...' : 'Confirm Leave'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
