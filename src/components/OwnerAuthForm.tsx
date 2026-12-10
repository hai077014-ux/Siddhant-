import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { t, type Language } from '../utils/i18n';

interface OwnerAuthFormProps {
  language: Language;
  ownerSetupRequired: boolean;
  instituteName: string;
  onAuthenticated: (token: string, username: string) => void;
  onSetupComplete: () => void;
}

export function OwnerAuthForm({
  language,
  ownerSetupRequired,
  instituteName,
  onAuthenticated,
  onSetupComplete,
}: OwnerAuthFormProps) {
  const [mode, setMode] = useState<'login' | 'setup' | 'recover'>(
    ownerSetupRequired ? 'setup' : 'login'
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [customInstituteName, setCustomInstituteName] = useState(
    instituteName || 'SIDDHANT MATHEMATICS CLASS'
  );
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
      setError(err?.message || 'Invalid username or password.');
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

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/40 text-sm text-red-200 font-medium"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-500/12 border border-emerald-500/40 text-sm text-emerald-200 font-medium"
        >
          {successMsg}
        </div>
      )}

      {mode === 'setup' && (
        <form onSubmit={handleInitialSetup} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="setup-institute" className="block text-xs font-medium text-[#a0a0a0]">
              Coaching Institute Name
            </label>
            <input
              id="setup-institute"
              type="text"
              required
              value={customInstituteName}
              onChange={(e) => setCustomInstituteName(e.target.value)}
              className="lamp-input w-full px-4 py-3.5 rounded-[10px] text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setup-username" className="block text-xs font-medium text-[#a0a0a0]">
              {t(language, 'usernameLabel')}
            </label>
            <input
              id="setup-username"
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="lamp-input w-full px-4 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setup-password" className="block text-xs font-medium text-[#a0a0a0]">
              {t(language, 'passwordLabel')} (min 6 characters)
            </label>
            <div className="relative">
              <input
                id="setup-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a secure password"
                className="lamp-input w-full pl-4 pr-11 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
              />
              <button
                type="button"
                data-ref-btn="none"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setup-recovery" className="block text-xs font-medium text-[#a0a0a0]">
              Secret Recovery PIN / Code
            </label>
            <input
              id="setup-recovery"
              type="text"
              required
              minLength={4}
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              placeholder="Save this safely for password recovery"
              className="lamp-input w-full px-4 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
            />
          </div>

          <button
            type="submit"
            data-ref-btn="get-started"
            disabled={loading}
            className="lamp-primary-btn w-full min-h-[48px] py-3.5 px-4 rounded-[10px] text-base font-semibold disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Setting up...' : 'Claim Owner Account'}
          </button>
        </form>
      )}

      {mode === 'login' && (
        <form onSubmit={handleLogin} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="owner-username" className="block text-[0.85rem] font-medium text-[#a0a0a0]">
              {t(language, 'usernameLabel')}
            </label>
            <input
              id="owner-username"
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="lamp-input w-full px-4 py-3.5 rounded-[10px] text-sm sm:text-[0.95rem] placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="owner-password" className="block text-[0.85rem] font-medium text-[#a0a0a0]">
              {t(language, 'passwordLabel')}
            </label>
            <div className="relative">
              <input
                id="owner-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="lamp-input w-full pl-4 pr-11 py-3.5 rounded-[10px] text-sm sm:text-[0.95rem] placeholder:text-slate-500"
              />
              <button
                type="button"
                data-ref-btn="none"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((p) => !p)}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            data-ref-btn="get-started"
            disabled={loading}
            className="lamp-primary-btn w-full min-h-[50px] py-3.5 px-4 rounded-[10px] text-base font-semibold disabled:opacity-60 cursor-pointer"
          >
            {loading ? 'Signing in...' : t(language, 'loginBtn')}
          </button>

          <div className="text-center pt-1">
            <button
              type="button"
              data-ref-btn="continue"
              onClick={() => {
                setError(null);
                setSuccessMsg(null);
                setMode('recover');
              }}
              className="min-h-[44px] px-4 py-2 text-xs sm:text-sm text-[#c8cfd8] hover:text-white transition-colors cursor-pointer"
            >
              {t(language, 'forgotPasswordBtn')}
            </button>
          </div>
        </form>
      )}

      {mode === 'recover' && (
        <form onSubmit={handleRecover} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="recover-username" className="block text-xs font-medium text-[#a0a0a0]">
              {t(language, 'usernameLabel')}
            </label>
            <input
              id="recover-username"
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="lamp-input w-full px-4 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="recover-code" className="block text-xs font-medium text-[#a0a0a0]">
              Recovery PIN / Code
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="recover-code"
                type="text"
                required
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Enter secret recovery code"
                className="lamp-input w-full pl-10 pr-4 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="recover-new-pass" className="block text-xs font-medium text-[#a0a0a0]">
              New Password (min 6 characters)
            </label>
            <div className="relative">
              <input
                id="recover-new-pass"
                type={showNewPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="lamp-input w-full pl-4 pr-11 py-3.5 rounded-[10px] text-sm placeholder:text-slate-500"
              />
              <button
                type="button"
                data-ref-btn="none"
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                onClick={() => setShowNewPassword((p) => !p)}
                className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              data-ref-btn="continue"
              onClick={() => {
                setError(null);
                setMode('login');
              }}
              className="flex-1 min-h-[46px] py-2.5 px-4 rounded-[10px] border border-white/15 text-slate-300 hover:text-white hover:border-white/30 text-sm font-medium transition-colors cursor-pointer"
            >
              {t(language, 'cancelBtn')}
            </button>
            <button
              type="submit"
              data-ref-btn="get-started"
              disabled={loading}
              className="lamp-primary-btn flex-1 min-h-[46px] py-2.5 px-4 rounded-[10px] text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Updating...' : 'Reset Password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
