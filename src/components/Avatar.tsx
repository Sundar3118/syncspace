import { Users } from 'lucide-react';
import { getInitials } from '../lib/format.ts';

interface AvatarProps {
  name: string;
  color?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  showPresence?: boolean;
  isGroup?: boolean;
}

const SIZE_MAP = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-11 h-11 text-sm',
  xl: 'w-16 h-16 text-lg',
};

const DOT_MAP = {
  sm: 'w-2.5 h-2.5',
  md: 'w-2.5 h-2.5',
  lg: 'w-3 h-3',
  xl: 'w-3.5 h-3.5',
};

export function Avatar({
  name,
  color = '#1D4ED8',
  size = 'md',
  isOnline = false,
  showPresence = false,
  isGroup = false,
}: AvatarProps) {
  return (
    <div className={`relative shrink-0 ${SIZE_MAP[size]}`}>
      <div
        className="w-full h-full rounded-full flex items-center justify-center font-semibold text-white select-none"
        style={{ backgroundColor: isGroup ? '#334155' : color }}
        aria-hidden="true"
      >
        {isGroup ? <Users className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} /> : getInitials(name)}
      </div>
      {showPresence && (
        <span
          title={isOnline ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 rounded-full ring-2 ring-white dark:ring-[#111827] ${DOT_MAP[size]} ${
            isOnline ? 'bg-emerald-600' : 'bg-slate-400 dark:bg-slate-600'
          }`}
        />
      )}
    </div>
  );
}
