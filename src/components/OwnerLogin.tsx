import { useState, type FormEvent } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowLeft, KeyRound, Lock, Shield, User } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest } from '../utils/api';
import { BRAND_LOGO_URL } from '../utils/brand';
import { t, type Language } from '../utils/i18n';

interface OwnerLoginProps {
  language: Language;
  ownerSetupRequired: boolean;
  instituteName: string;
  onBack: () => void;
  onAuthenticated: (token: string, username: string) => void;
  onSetupComplete: () => void;
}

export function OwnerLogin({
  language,
  ownerSetupRequired,
  instituteName,
  onBack,
  onAuthenticated,
  onSetupComplete,
}: OwnerLoginProps) {
  const [mode, setMode] = useState<'login' | 'setup' | 'recover'>(
    ownerSetupRequired ? 'setup' : 'login'
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [customInstituteName, setCustomInstituteName] = useState(instituteName || 'विद्यासेतु कोचिंग संस्थान');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; owner: { username: string } }>(
        '/api/auth/owner/login',
        { method: 'POST', body: { username, password } }
      );
      onAuthenticated(res.token, res.owner.username);
    } catch (err: any) {
      setError(err?.message || 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleInitialSetup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; owner: { username: string } }>(
        '/api/auth/owner/setup',
        {
          method: 'POST',
          body: { username, password, recoveryCode, instituteName: customInstituteName },
        }
      );
      onSetupComplete();
      onAuthenticated(res.token, res.owner.username);
    } catch (err: any) {
      setError(err?.message || 'Owner setup failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRecover(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/owner/recover', {
        method: 'POST',
        body: { username, recoveryCode, newPassword },
      });
      setSuccessMsg(res.message);
      setMode('login');
      setPassword('');
      setNewPassword('');
    } catch (err: any) {
      setError(err?.message || 'Password recovery failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleOwnerLogin() {
    setError(null);
    if (!auth || !googleAuthProvider) {
      setError('Google Sign-In is not configured in this environment. Please sign in with your Owner Username & Password.');
      return;
    }
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();
      const res = await apiRequest<{ token: string; owner: { username: string } }>(
        '/api/auth/owner/firebase',
        { method: 'POST', body: { idToken } }
      );
      onAuthenticated(res.token, res.owner.username);
    } catch (err: any) {
      setError(err?.message || 'Google Sign-In was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] hero-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="bg-[#F6F7FB]/80 dark:bg-[#050811]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08]">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t(language, 'backToWelcome')}</span>
          </button>
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName || t(language, 'brandName')}
              className="w-8 h-8 rounded-lg object-cover object-top bg-black ring-1 ring-sky-400/50 shrink-0"
            />
            <span className="text-xs font-semibold text-sky-800 dark:text-sky-300 truncate">
              {instituteName || t(language, 'brandName')}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated">
          <div className="h-[2px] bg-gradient-to-r from-sky-500 via-amber-400 to-sky-400" />
          <div className="p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-3.5">
              <img
                src={BRAND_LOGO_URL}
                alt={instituteName || t(language, 'brandName')}
                className="w-14 h-14 rounded-2xl object-cover object-top bg-black ring-1 ring-sky-400/50 shadow-[0_0_24px_-6px_rgba(56,189,248,0.5)] shrink-0 mt-0.5"
              />
              <div className="space-y-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
                  <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Admin Access</span>
                </div>
                <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white leading-tight tracking-tight">
                  {mode === 'setup'
                    ? 'First-Run Owner Account Setup'
                    : mode === 'recover'
                    ? 'Owner Password Recovery'
                    : t(language, 'ownerLoginTitle')}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {mode === 'setup'
                    ? 'Create your private Owner username, password, and recovery PIN. You can also override credentials via OWNER_USERNAME & OWNER_PASSWORD secrets.'
                    : t(language, 'ownerLoginSubtitle')}
                </p>
              </div>
            </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/80 text-sm text-red-800 dark:text-red-200 font-medium"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/80 text-sm text-emerald-800 dark:text-emerald-200 font-medium">
              {successMsg}
            </div>
          )}

          {mode === 'setup' && (
            <form onSubmit={handleInitialSetup} className="space-y-4">
              <div>
                <label htmlFor="setup-institute" className="block text-sm font-semibold mb-1.5">
                  Coaching Institute Name
                </label>
                <input
                  id="setup-institute"
                  type="text"
                  required
                  value={customInstituteName}
                  onChange={(e) => setCustomInstituteName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="setup-username" className="block text-sm font-semibold mb-1.5">
                  {t(language, 'usernameLabel')}
                </label>
                <input
                  id="setup-username"
                  type="text"
                  required
                  minLength={3}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. guddu_admin"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="setup-password" className="block text-sm font-semibold mb-1.5">
                  {t(language, 'passwordLabel')} (min 6 characters)
                </label>
                <input
                  id="setup-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="setup-recovery" className="block text-sm font-semibold mb-1.5">
                  Secret Recovery PIN / Code (for Forgot Password)
                </label>
                <input
                  id="setup-recovery"
                  type="text"
                  required
                  minLength={4}
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  placeholder="Save this safely"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 font-extrabold transition-all shadow-sm dark:shadow-[0_10px_28px_-8px_rgba(56,189,248,0.45)] cursor-pointer"
              >
                {loading ? '...' : 'Claim Owner Account & Open Dashboard'}
              </button>
            </form>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="owner-username" className="block text-sm font-semibold mb-1.5">
                  {t(language, 'usernameLabel')}
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="owner-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="owner-password" className="block text-sm font-semibold mb-1.5">
                  {t(language, 'passwordLabel')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="owner-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[50px] py-3 px-4 rounded-xl bg-slate-950 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-60 text-white dark:text-slate-950 font-extrabold transition-all shadow-sm dark:shadow-[0_10px_28px_-8px_rgba(56,189,248,0.45)] cursor-pointer"
              >
                {loading ? '...' : t(language, 'loginBtn')}
              </button>

              <div className="text-right">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('recover');
                  }}
                  className="text-xs font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                >
                  {t(language, 'forgotPasswordBtn')}
                </button>
              </div>
            </form>
          )}

          {mode === 'recover' && (
            <form onSubmit={handleRecover} className="space-y-4">
              <div>
                <label htmlFor="recover-username" className="block text-sm font-semibold mb-1.5">
                  {t(language, 'usernameLabel')}
                </label>
                <input
                  id="recover-username"
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <div>
                <label htmlFor="recover-code" className="block text-sm font-semibold mb-1.5">
                  Recovery Code
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="recover-code"
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="recover-new-pass" className="block text-sm font-semibold mb-1.5">
                  New Password (min 6 characters)
                </label>
                <input
                  id="recover-new-pass"
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 dark:border-white/[0.14] font-semibold cursor-pointer"
                >
                  {t(language, 'cancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 font-bold cursor-pointer"
                >
                  Reset Password
                </button>
              </div>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.08] space-y-3">
            <button
              type="button"
              onClick={handleGoogleOwnerLogin}
              disabled={loading}
              className="w-full min-h-[46px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white/75 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-sm font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              {t(language, 'googleOwnerBtn')}
            </button>
          </div>
          </div>
        </div>
      </main>
    </div>
  );
}
