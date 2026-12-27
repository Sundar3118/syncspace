import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { api } from '../lib/api.ts';
import type { User } from '../types.ts';

interface AuthScreenProps {
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result =
        mode === 'login'
          ? await api.login({ email: email.trim(), password })
          : await api.register({
              name: name.trim(),
              email: email.trim(),
              password,
              title: title.trim() || undefined,
            });
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  }

  function switchMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setError(null);
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#0B0F17] text-[#111827] dark:text-[#F1F5F9]">
      {/* Left architectural studio visual */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-[#1E293B] items-stretch">
        {!imgFailed ? (
          <img
            src="/src/assets/images/auth_studio_scene_1798339155634.jpg"
            alt="Quiet modern team collaboration studio"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-[#0F172A]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F17]/85 via-[#0B0F17]/35 to-[#0B0F17]/15" />
        <div className="absolute inset-0 p-12 flex flex-col justify-between text-white">
          <div className="flex items-center gap-3">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <rect width="28" height="28" rx="7" fill="#1D4ED8" />
              <path
                d="M8.5 11.5C8.5 9.843 9.843 8.5 11.5 8.5H16.5C18.157 8.5 19.5 9.843 19.5 11.5V14.5C19.5 16.157 18.157 17.5 16.5 17.5H12.5L9.5 20V17.1C8.88 16.55 8.5 15.77 8.5 14.9V11.5Z"
                fill="white"
              />
            </svg>
            <span className="font-display text-lg font-semibold tracking-tight">SyncSpace</span>
          </div>

          <div className="max-w-md space-y-4">
            <h1 className="text-4xl font-semibold tracking-tight leading-tight text-white">
              Focused real-time communication for modern teams.
            </h1>
            <p className="text-sm text-slate-200 leading-relaxed">
              Instant direct messaging, structured group channels, live presence, delivery receipts, and persistent conversation history—built on real WebSocket connections.
            </p>
            <div className="pt-2 flex items-center gap-3 text-xs text-slate-300">
              <span>Direct &amp; group messaging</span>
              <span aria-hidden="true">·</span>
              <span>Read receipts</span>
              <span aria-hidden="true">·</span>
              <span>Live presence</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right authentication form */}
      <div className="col-span-1 lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="flex lg:hidden items-center gap-2.5 mb-6">
              <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                <rect width="28" height="28" rx="7" fill="#1D4ED8" />
                <path
                  d="M8.5 11.5C8.5 9.843 9.843 8.5 11.5 8.5H16.5C18.157 8.5 19.5 9.843 19.5 11.5V14.5C19.5 16.157 18.157 17.5 16.5 17.5H12.5L9.5 20V17.1C8.88 16.55 8.5 15.77 8.5 14.9V11.5Z"
                  fill="white"
                />
              </svg>
              <span className="font-display text-lg font-semibold tracking-tight">SyncSpace</span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#111827] dark:text-white">
              {mode === 'login' ? 'Sign in to SyncSpace' : 'Create your workspace account'}
            </h2>
            <p className="text-sm text-[#5B6472] dark:text-slate-400">
              {mode === 'login'
                ? 'Enter your credentials to reconnect with your team.'
                : 'Register with your work email to start messaging in real time.'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 p-1 rounded-lg bg-[#EEF0F4] dark:bg-[#1E293B]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#0F172A] text-[#111827] dark:text-white shadow-sm'
                  : 'text-[#5B6472] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#0F172A] text-[#111827] dark:text-white shadow-sm'
                  : 'text-[#5B6472] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-name"
                    className="block text-sm font-medium text-[#111827] dark:text-slate-200"
                  >
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    maxLength={60}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-blue-500 transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="auth-title"
                    className="block text-sm font-medium text-[#111827] dark:text-slate-200"
                  >
                    Role title <span className="text-xs font-normal text-[#5B6472] dark:text-slate-400">(optional)</span>
                  </label>
                  <input
                    id="auth-title"
                    type="text"
                    maxLength={60}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Product Engineer"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-blue-500 transition-colors"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-sm font-medium text-[#111827] dark:text-slate-200"
              >
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full h-11 px-3.5 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-blue-500 transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-sm font-medium text-[#111827] dark:text-slate-200"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                  className="w-full h-11 pl-3.5 pr-11 rounded-lg border border-[#D4D9E2] dark:border-slate-700 bg-white dark:bg-[#111827] text-sm text-[#111827] dark:text-white placeholder:text-slate-400 focus:border-[#1D4ED8] dark:focus:border-blue-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[#5B6472] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <p className="text-xs text-[#5B6472] dark:text-slate-400 leading-relaxed">
            Passwords are encrypted before storage and authenticated sessions stay strictly in memory. Open a second browser window with another account to experience instant two-way messaging, typing indicators, and read receipts.
          </p>
        </div>
      </div>
    </div>
  );
}
