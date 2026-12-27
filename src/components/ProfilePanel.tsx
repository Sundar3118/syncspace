import { useState, type FormEvent } from 'react';
import { Check, Loader2, LogOut, Moon, Sun, X } from 'lucide-react';
import { Avatar } from './Avatar.tsx';
import { api } from '../lib/api.ts';
import type { User } from '../types.ts';

interface ProfilePanelProps {
  user: User;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onProfileUpdated: (user: User) => void;
  onLogout: () => void;
  onClose: () => void;
}

const SWATCHES = [
  '#1D4ED8',
  '#0F766E',
  '#334155',
  '#4338CA',
  '#B45309',
  '#0369A1',
  '#475569',
  '#15803D',
];

export function ProfilePanel({
  user,
  darkMode,
  onToggleDarkMode,
  onProfileUpdated,
  onLogout,
  onClose,
}: ProfilePanelProps) {
  const [name, setName] = useState(user.name);
  const [title, setTitle] = useState(user.title);
  const [bio, setBio] = useState(user.bio);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(false);
    setSaving(true);
    try {
      const res = await api.updateProfile({
        name: name.trim(),
        title: title.trim(),
        bio: bio.trim(),
        avatarColor,
      });
      onProfileUpdated(res.user);
      setSavedMsg(true);
      window.setTimeout(() => setSavedMsg(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside className="w-full md:w-[320px] shrink-0 h-full flex flex-col border-l border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      <div className="h-16 px-4 border-b border-[#E2E5EA] dark:border-slate-800 flex items-center justify-between shrink-0">
        <h3 className="text-sm font-semibold text-[#111827] dark:text-white">Profile &amp; Settings</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close profile panel"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto sync-scroll p-5 space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <Avatar name={name || user.name} color={avatarColor} size="xl" />
          <div className="text-xs text-[#5B6472] dark:text-slate-400 break-all">{user.email}</div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="prof-name" className="block text-xs font-medium text-[#475569] dark:text-slate-300">
              Display name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-title" className="block text-xs font-medium text-[#475569] dark:text-slate-300">
              Role title
            </label>
            <input
              id="prof-title"
              type="text"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="prof-bio" className="block text-xs font-medium text-[#475569] dark:text-slate-300">
              Bio
            </label>
            <textarea
              id="prof-bio"
              rows={3}
              maxLength={240}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Share what your team should know about you..."
              className="w-full px-3 py-2 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white resize-none"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#475569] dark:text-slate-300">
              Avatar color
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              {SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAvatarColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform ${
                    avatarColor === hex ? 'ring-2 ring-offset-2 ring-[#1D4ED8] dark:ring-offset-[#0F172A] scale-105' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                >
                  {avatarColor === hex && <Check className="w-3.5 h-3.5 text-white" />}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {savedMsg && (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Profile updated.
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full h-10 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Save Changes</span>
          </button>
        </form>

        <div className="pt-4 border-t border-[#E2E5EA] dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={onToggleDarkMode}
            className="w-full h-10 px-3 rounded-lg border border-[#E2E5EA] dark:border-slate-700 hover:bg-[#F6F7F9] dark:hover:bg-slate-800 text-sm font-medium text-[#111827] dark:text-slate-200 flex items-center justify-between transition-colors"
          >
            <span>Appearance</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#5B6472] dark:text-slate-400">
              {darkMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{darkMode ? 'Dark' : 'Light'}</span>
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full h-10 px-3 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
