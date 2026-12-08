import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { validateOwnerCredentialUpdate } from '../utils/ownerCredentials';

interface OwnerCredentialsCardProps {
  token: string;
  currentUsername: string;
  credentialsManagedByEnv?: boolean;
  onCredentialsUpdated: (token: string, username: string) => void;
  onFlash: (type: 'success' | 'error', text: string) => void;
}

export function OwnerCredentialsCard({
  token,
  currentUsername,
  credentialsManagedByEnv = false,
  onCredentialsUpdated,
  onFlash,
}: OwnerCredentialsCardProps) {
  const [newUsername, setNewUsername] = useState(currentUsername);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [newRecoveryCode, setNewRecoveryCode] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setNewUsername(currentUsername);
  }, [currentUsername]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateOwnerCredentialUpdate({
      currentUsername,
      currentPassword,
      newUsername,
      newPassword,
      confirmNewPassword,
      newRecoveryCode,
    });

    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        ok: true;
        token: string;
        username: string;
        message: string;
      }>('/api/owner/credentials', {
        method: 'PUT',
        token,
        body: {
          currentPassword,
          newUsername: validation.data.nextUsername,
          newPassword: validation.data.newPassword,
          confirmNewPassword,
          newRecoveryCode: validation.data.newRecoveryCode,
        },
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setNewRecoveryCode('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setSuccess(res.message);
      onCredentialsUpdated(res.token, res.username);
      onFlash('success', res.message);
    } catch (err: any) {
      setError(err?.message || 'Failed to update login credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      id="owner-credentials-card"
      aria-labelledby="owner-credentials-heading"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400">
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>Account Security</span>
          </div>
          <h2 id="owner-credentials-heading" className="text-lg font-extrabold mt-0.5">
            Owner Login Credentials
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Update your admin username, password, or recovery PIN. Passwords are stored using salted one-way hashing and old sessions are revoked automatically.
          </p>
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-slate-600 dark:text-slate-400 font-medium">Active Login Username</span>
        <span className="font-mono-num font-bold text-slate-900 dark:text-white break-all">
          {currentUsername}
        </span>
      </div>

      {credentialsManagedByEnv ? (
        <div
          role="status"
          className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-sm text-amber-900 dark:text-amber-200 space-y-2"
        >
          <p className="font-semibold">
            Owner login credentials are currently controlled by server environment secrets (
            <span className="font-mono-num">OWNER_USERNAME</span> and{' '}
            <span className="font-mono-num">OWNER_PASSWORD</span>).
          </p>
          <p className="text-xs leading-relaxed">
            To update your active username or password, update{' '}
            <span className="font-mono-num font-semibold">OWNER_USERNAME</span> and{' '}
            <span className="font-mono-num font-semibold">OWNER_PASSWORD</span> in{' '}
            <strong>Settings &rarr; Secrets</strong> and restart the app. To manage credentials directly from this form instead, clear those two environment secrets and restart.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 font-medium"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200 font-medium flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label htmlFor="cred-username" className="block text-xs font-bold mb-1">
              Login Username
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="cred-username"
                type="text"
                required
                minLength={3}
                maxLength={50}
                autoComplete="username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cred-current-password" className="block text-xs font-bold mb-1">
              Current Password <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="cred-current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your existing password to confirm"
                className="w-full pl-10 pr-11 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cred-new-password" className="block text-xs font-bold mb-1">
                New Password (min 6 characters)
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="cred-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  minLength={6}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="w-full pl-10 pr-11 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="cred-confirm-password" className="block text-xs font-bold mb-1">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="cred-confirm-password"
                  type={showNewPassword ? 'text' : 'password'}
                  minLength={6}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="cred-recovery-pin" className="block text-xs font-bold mb-1">
              New Recovery PIN / Code (Optional — for Forgot Password)
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="cred-recovery-pin"
                type="password"
                minLength={4}
                maxLength={64}
                autoComplete="off"
                value={newRecoveryCode}
                onChange={(e) => setNewRecoveryCode(e.target.value)}
                placeholder="Leave blank to keep existing recovery PIN"
                className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Updating Credentials...' : 'Update Login Credentials'}
          </button>
        </form>
      )}
    </section>
  );
}
