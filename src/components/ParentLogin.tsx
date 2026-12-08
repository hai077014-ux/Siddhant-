import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, Phone, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { BRAND_LOGO_URL } from '../utils/brand';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';

interface ParentLoginProps {
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  onBack: () => void;
  onSwitchOwner: () => void;
  onAuthenticated: (token: string, mobile: string) => void;
  instituteName: string;
}

export function ParentLogin({
  language,
  onSelectLanguage,
  onBack,
  onSwitchOwner,
  onAuthenticated,
  instituteName,
}: ParentLoginProps) {
  const [step, setStep] = useState<'mobile' | 'otp'>('mobile');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [smsDelivered, setSmsDelivered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        mobile: string;
        smsDelivered: boolean;
        previewOtp?: string;
      }>('/api/auth/parent/send-otp', {
        method: 'POST',
        body: { mobile, language },
      });
      setMobile(res.mobile);
      setSmsDelivered(res.smsDelivered);
      setPreviewOtp(res.previewOtp || null);
      setStep('otp');
    } catch (err: any) {
      setError(err?.message || 'OTP भेजने में समस्या आई।');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; mobile: string }>('/api/auth/parent/verify-otp', {
        method: 'POST',
        body: { mobile, otp },
      });
      onAuthenticated(res.token, res.mobile);
    } catch (err: any) {
      setError(err?.message || 'गलत OTP। कृपया पुनः प्रयास करें।');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] hero-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="bg-[#F6F7FB]/80 dark:bg-[#050811]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08]">
        <div className="max-w-5xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t(language, 'backToWelcome')}</span>
          </button>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => onSelectLanguage(opt.code)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  language === opt.code
                    ? 'bg-slate-950 dark:bg-sky-500 text-white dark:text-slate-950 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.07]'
                }`}
              >
                {opt.nativeLabel}
              </button>
            ))}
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
              <div className="space-y-1.5 min-w-0">
                <p className="text-xs font-semibold text-sky-800 dark:text-sky-300 truncate">
                  {instituteName || t(language, 'brandName')}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white leading-tight tracking-tight">
                  {t(language, 'parentLoginTitle')}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
                  {t(language, 'parentLoginSubtitle')}
                </p>
              </div>
            </div>

          {error && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/80 text-sm font-medium text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          {step === 'mobile' ? (
            <form onSubmit={handleSendOtp} className="space-y-5">
              <div>
                <label
                  htmlFor="parent-mobile-input"
                  className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-2"
                >
                  {t(language, 'mobileLabel')}
                </label>
                <div className="relative">
                  <Phone className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="parent-mobile-input"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder={t(language, 'mobilePlaceholder')}
                    className="w-full pl-11 pr-4 py-3.5 text-lg font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[54px] px-5 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 text-slate-950 text-base sm:text-lg font-extrabold tracking-tight border border-amber-300/40 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.45)] transition-all cursor-pointer"
              >
                {loading ? '...' : t(language, 'sendOtpBtn')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-5">
              <div className="p-4 rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-400/25 text-sm text-sky-950 dark:text-sky-100 space-y-1.5">
                <p className="font-semibold">
                  +91 {mobile} — {smsDelivered ? 'SMS OTP Sent' : 'OTP Generated'}
                </p>
                {previewOtp && (
                  <p className="text-xs sm:text-sm">
                    SMS Gateway not configured in server secrets yet. One-time verification code:{' '}
                    <strong className="font-mono-num text-base tracking-widest text-sky-800 dark:text-amber-300">
                      {previewOtp}
                    </strong>
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="parent-otp-input"
                  className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-2"
                >
                  {t(language, 'enterOtpLabel')}
                </label>
                <div className="relative">
                  <KeyRound className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    id="parent-otp-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full pl-11 pr-4 py-3.5 text-2xl tracking-[0.35em] font-mono-num rounded-xl border border-slate-300 dark:border-white/[0.14] bg-white/90 dark:bg-[#050811]/80 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/70 focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || otp.length !== 6}
                className="w-full min-h-[54px] px-5 py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 disabled:opacity-60 text-slate-950 text-base sm:text-lg font-extrabold tracking-tight border border-amber-300/40 shadow-[0_10px_28px_-8px_rgba(245,158,11,0.45)] transition-all cursor-pointer"
              >
                {loading ? '...' : t(language, 'verifyOtpBtn')}
              </button>

              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setStep('mobile');
                    setOtp('');
                    setPreviewOtp(null);
                    setError(null);
                  }}
                  className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  {t(language, 'changeNumberBtn')}
                </button>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={loading}
                  className="font-semibold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                >
                  {t(language, 'resendOtpBtn')}
                </button>
              </div>
            </form>
          )}

          <div className="pt-4 border-t border-slate-200/80 dark:border-white/[0.08] space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{t(language, 'parentPrivacyNote')}</span>
            </div>
            <button
              type="button"
              onClick={onSwitchOwner}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t(language, 'ownerPortalBtn')}</span>
            </button>
          </div>
          </div>
        </div>
      </main>
    </div>
  );
}
