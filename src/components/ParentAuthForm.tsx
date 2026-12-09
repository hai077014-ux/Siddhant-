import { useState, type FormEvent } from 'react';
import { KeyRound, Phone, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { t, type Language } from '../utils/i18n';

interface ParentAuthFormProps {
  language: Language;
  onAuthenticated: (token: string, mobile: string) => void;
}

export function ParentAuthForm({ language, onAuthenticated }: ParentAuthFormProps) {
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
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-500/12 border border-red-500/40 text-sm font-medium text-red-200"
        >
          {error}
        </div>
      )}

      {step === 'mobile' ? (
        <form onSubmit={handleSendOtp} className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="parent-mobile-input" className="block text-[0.85rem] font-medium text-[#a0a0a0]">
              {t(language, 'mobileLabel')}
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="parent-mobile-input"
                type="tel"
                inputMode="numeric"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder={t(language, 'mobilePlaceholder')}
                className="lamp-input w-full pl-10 pr-4 py-3.5 rounded-[10px] text-base font-mono-num placeholder:text-slate-500"
              />
            </div>
          </div>

          <button
            type="submit"
            data-ref-btn="get-started"
            disabled={loading}
            className="lamp-primary-btn w-full min-h-[50px] py-3.5 px-4 rounded-[10px] text-base font-semibold disabled:opacity-60 cursor-pointer"
          >
            {loading ? '...' : t(language, 'sendOtpBtn')}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} className="space-y-5">
          <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-slate-200 space-y-1.5">
            <p className="font-semibold">
              +91 {mobile} — {smsDelivered ? 'SMS OTP Sent' : 'OTP Generated'}
            </p>
            {previewOtp && (
              <p className="text-xs text-slate-300">
                One-time verification code:{' '}
                <strong className="font-mono-num text-base tracking-widest text-amber-300">
                  {previewOtp}
                </strong>
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="parent-otp-input" className="block text-[0.85rem] font-medium text-[#a0a0a0]">
              {t(language, 'enterOtpLabel')}
            </label>
            <div className="relative">
              <KeyRound
                className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="parent-otp-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                className="lamp-input w-full pl-10 pr-4 py-3.5 rounded-[10px] text-xl tracking-[0.35em] font-mono-num placeholder:text-slate-600"
              />
            </div>
          </div>

          <button
            type="submit"
            data-ref-btn="get-started"
            disabled={loading || otp.length !== 6}
            className="lamp-primary-btn w-full min-h-[50px] py-3.5 px-4 rounded-[10px] text-base font-semibold disabled:opacity-60 cursor-pointer"
          >
            {loading ? '...' : t(language, 'verifyOtpBtn')}
          </button>

          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm pt-1">
            <button
              type="button"
              data-ref-btn="continue"
              onClick={() => {
                setStep('mobile');
                setOtp('');
                setPreviewOtp(null);
                setError(null);
              }}
              className="px-3.5 py-1.5 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {t(language, 'changeNumberBtn')}
            </button>
            <button
              type="button"
              data-ref-btn="continue"
              onClick={handleSendOtp}
              disabled={loading}
              className="px-3.5 py-1.5 font-medium text-slate-200 hover:text-white transition-colors cursor-pointer"
            >
              {t(language, 'resendOtpBtn')}
            </button>
          </div>
        </form>
      )}

      <div className="pt-4 border-t border-white/[0.08] flex items-start gap-2.5 text-xs text-slate-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{t(language, 'parentPrivacyNote')}</span>
      </div>
    </div>
  );
}
