import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import { formatRelativeTime } from '../lib/format.ts';
import type { NotificationItem } from '../types.ts';

interface NotificationsPanelProps {
  notifications: NotificationItem[];
  unreadCount: number;
  onClose: () => void;
  onSelectNotification: (notification: NotificationItem) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

export function NotificationsPanel({
  notifications,
  unreadCount,
  onClose,
  onSelectNotification,
  onMarkAllRead,
  onClearAll,
}: NotificationsPanelProps) {
  return (
    <aside className="w-full md:w-[320px] shrink-0 h-full flex flex-col border-l border-[#E2E5EA] dark:border-slate-800 bg-white dark:bg-[#0F172A]">
      <div className="h-16 px-4 border-b border-[#E2E5EA] dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-[#111827] dark:text-white">Notifications</h3>
          {unreadCount > 0 && (
            <span className="text-xs font-mono tabular-nums text-[#1D4ED8] dark:text-blue-400">
              {unreadCount} unread
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notifications"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5B6472] hover:bg-[#EEF0F4] dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {notifications.length > 0 && (
        <div className="px-4 py-2 border-b border-[#E2E5EA] dark:border-slate-800 flex items-center justify-between shrink-0">
          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] dark:text-blue-400 disabled:text-slate-400 hover:underline"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark all read</span>
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#5B6472] dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto sync-scroll">
        {notifications.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-2.5">
            <div className="w-10 h-10 rounded-full bg-[#F1F3F6] dark:bg-slate-800 flex items-center justify-center mx-auto text-[#5B6472] dark:text-slate-400">
              <Bell className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-[#1E293B] dark:text-slate-200">
              No notifications yet
            </p>
            <p className="text-xs text-[#5B6472] dark:text-slate-400 leading-relaxed">
              New messages and group updates will appear here in real time.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E5EA] dark:divide-slate-800">
            {notifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNotification(item)}
                className={`w-full px-4 py-3.5 text-left transition-colors ${
                  item.isRead
                    ? 'hover:bg-[#F6F7F9] dark:hover:bg-slate-800/50'
                    : 'bg-[#EEF2FF]/60 dark:bg-blue-950/25 hover:bg-[#EEF2FF] dark:hover:bg-blue-950/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`text-sm truncate ${
                      item.isRead
                        ? 'font-medium text-[#1E293B] dark:text-slate-200'
                        : 'font-semibold text-[#111827] dark:text-white'
                    }`}
                  >
                    {item.title}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-[#5B6472] dark:text-slate-400 shrink-0">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-[#5B6472] dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                  {item.body}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
