import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
  XCircle,
} from 'lucide-react';
import type { DynamicQrPaymentRequestResponse, StudentWithSummary } from '../types';
import { apiRequest } from '../utils/api';
import { t, type Language } from '../utils/i18n';
import {
  createClientIdempotencyKey,
  validatePartialPaymentRequest,
} from '../utils/paymentLedger';
import {
  buildAppSpecificUpiLinks,
  buildAvailableFeeAmountPresets,
  getUpiAppOption,
  UPI_PAYMENT_APPS,
  type UpiAppId,
} from '../utils/upiQr';
import { UpiAppLogo } from './UpiAppLogos';

interface PhonePePaymentModalProps {
  student: StudentWithSummary;
  upiAccountName: string;
  instituteName?: string;
  language: Language;
  token: string;
  onClose: () => void;
  onSubmitted: () => void;
}

type PaymentStep = 'amount' | 'method' | 'status';

type PaymentStatusMode =
  | 'awaiting_verification'
  | 'submitted_pending'
  | 'failed_cancelled'
  | 'gateway_verified';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: unknown) => void) => void;
    };
  }
}

function getTodayIso(): string {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(now);
}

function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PhonePePaymentModal({
  student,
  upiAccountName,
  instituteName,
  language,
  token,
  onClose,
  onSubmitted,
}: PhonePePaymentModalProps) {
  const remainingFee = Math.max(0, student.feeSummary.remainingFee);

  // CRITICAL: Never pre-fill a hardcoded or default amount (e.g. ₹300).
  const [step, setStep] = useState<PaymentStep>('amount');
  const [amountInput, setAmountInput] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayIso);
  const [selectedApp, setSelectedApp] = useState<UpiAppId>('phonepe');
  const [utrNumber, setUtrNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => createClientIdempotencyKey('parent'));

  const [generatingRequest, setGeneratingRequest] = useState(false);
  const [qrRequest, setQrRequest] = useState<DynamicQrPaymentRequestResponse | null>(null);
  const [appLaunchWarning, setAppLaunchWarning] = useState<{
    appId: UpiAppId;
    appName: string;
    message: string;
  } | null>(null);
  const [launchingApp, setLaunchingApp] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showQrOnMobile, setShowQrOnMobile] = useState(false);

  const [statusMode, setStatusMode] = useState<PaymentStatusMode>('awaiting_verification');
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [gatewayBusy, setGatewayBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [submittedRecord, setSubmittedRecord] = useState<{
    receiptNo: string;
    amount: number;
    utrNumber: string | null;
    requestRef: string | null;
    paymentMethod: string;
    balanceAfter?: number | null;
  } | null>(null);

  const appSwitchTimerRef = useRef<number | null>(null);
  const awaitingReturnRef = useRef(false);
  const leftForUpiAppRef = useRef(false);

  const availablePresets = useMemo(
    () =>
      buildAvailableFeeAmountPresets({
        remainingFee,
        monthlyFee: student.monthlyFee,
      }),
    [remainingFee, student.monthlyFee]
  );

  const liveValidation = useMemo(() => {
    if (!amountInput.trim()) return null;
    return validatePartialPaymentRequest({
      amount: amountInput,
      totalCourseFee: student.feeSummary.totalFeeDue,
      currentTotalPaid: student.feeSummary.totalFeePaid,
      paymentDate,
      allowExcess: false,
    });
  }, [amountInput, paymentDate, student.feeSummary.totalFeeDue, student.feeSummary.totalFeePaid]);

  const resolvedAppLinks = useMemo(() => {
    if (!qrRequest) return null;
    if (qrRequest.appLinks) return qrRequest.appLinks;
    if (qrRequest.upiUri) return buildAppSpecificUpiLinks(qrRequest.upiUri);
    return null;
  }, [qrRequest]);

  const selectedAppInfo = useMemo(
    () => getUpiAppOption(selectedApp) || UPI_PAYMENT_APPS[0],
    [selectedApp]
  );

  const selectedDeepLink = useMemo(() => {
    if (!resolvedAppLinks) return null;
    return resolvedAppLinks[selectedApp] || resolvedAppLinks.other_upi;
  }, [resolvedAppLinks, selectedApp]);

  // Detect return from external UPI app -> automatically open Payment Status Screen (NEVER fake success!)
  useEffect(() => {
    function handleAppReturn() {
      if (!awaitingReturnRef.current) return;
      if (document.visibilityState === 'hidden') {
        leftForUpiAppRef.current = true;
        if (appSwitchTimerRef.current) {
          window.clearTimeout(appSwitchTimerRef.current);
          appSwitchTimerRef.current = null;
        }
        return;
      }

      if (document.visibilityState === 'visible' && leftForUpiAppRef.current) {
        awaitingReturnRef.current = false;
        leftForUpiAppRef.current = false;
        setLaunchingApp(false);
        setAppLaunchWarning(null);
        setStatusMode('awaiting_verification');
        setStep('status');
      }
    }

    function handleWindowBlur() {
      if (awaitingReturnRef.current) {
        leftForUpiAppRef.current = true;
        if (appSwitchTimerRef.current) {
          window.clearTimeout(appSwitchTimerRef.current);
          appSwitchTimerRef.current = null;
        }
      }
    }

    document.addEventListener('visibilitychange', handleAppReturn);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      document.removeEventListener('visibilitychange', handleAppReturn);
      window.removeEventListener('blur', handleWindowBlur);
      if (appSwitchTimerRef.current) {
        window.clearTimeout(appSwitchTimerRef.current);
      }
    };
  }, []);

  async function requestPaymentForAmount(rawAmount: string | number) {
    if (generatingRequest) return;
    setError(null);
    setAppLaunchWarning(null);

    const check = validatePartialPaymentRequest({
      amount: rawAmount,
      totalCourseFee: student.feeSummary.totalFeeDue,
      currentTotalPaid: student.feeSummary.totalFeePaid,
      paymentDate,
      allowExcess: false,
    });

    if (!check.ok || !check.amount) {
      setError(check.error || 'Please enter a valid payment amount within the remaining fee.');
      return;
    }

    setAmountInput(String(check.amount));
    setGeneratingRequest(true);
    try {
      const res = await apiRequest<DynamicQrPaymentRequestResponse>(
        '/api/parent/payments/qr-request',
        {
          method: 'POST',
          token,
          body: {
            studentId: student.id,
            amount: check.amount,
          },
        }
      );
      setQrRequest(res);
      setUtrNumber('');
      setIdempotencyKey(`qr_${res.requestRef}`);
      setStatusMode('awaiting_verification');
      setStep('method');
    } catch (err: any) {
      setError(err?.message || 'Failed to generate exact-amount UPI payment request.');
    } finally {
      setGeneratingRequest(false);
    }
  }

  function handleCustomAmountContinue(e: FormEvent) {
    e.preventDefault();
    void requestPaymentForAmount(amountInput);
  }

  function handleBackToAmountSelection() {
    if (appSwitchTimerRef.current) {
      window.clearTimeout(appSwitchTimerRef.current);
      appSwitchTimerRef.current = null;
    }
    awaitingReturnRef.current = false;
    leftForUpiAppRef.current = false;
    setLaunchingApp(false);
    setAppLaunchWarning(null);
    setError(null);
    setQrRequest(null);
    setStep('amount');
  }

  function handleLaunchUpiApp(appIdToLaunch: UpiAppId) {
    if (!qrRequest || !resolvedAppLinks) return;

    const appOption = getUpiAppOption(appIdToLaunch) || UPI_PAYMENT_APPS[0];
    setSelectedApp(appOption.id);
    setError(null);
    setAppLaunchWarning(null);

    const primaryHref = resolvedAppLinks[appOption.id] || resolvedAppLinks.other_upi;
    const launchHref =
      isAndroidDevice() && appOption.id !== 'other_upi'
        ? resolvedAppLinks.androidIntent[appOption.id] || primaryHref
        : primaryHref;

    if (!isMobileDevice()) {
      setAppLaunchWarning({
        appId: appOption.id,
        appName: appOption.name,
        message: `${appOption.name} app links open directly on Android/iOS mobile devices. If ${appOption.name} is not installed on this device, select another UPI app or scan the exact-amount ₹${qrRequest.requestedAmount.toLocaleString('en-IN')} QR code on the right.`,
      });
      return;
    }

    setLaunchingApp(true);
    awaitingReturnRef.current = true;
    leftForUpiAppRef.current = false;

    if (appSwitchTimerRef.current) {
      window.clearTimeout(appSwitchTimerRef.current);
    }

    // Trigger secure UPI app deep link via anchor element (works cleanly in Android WebView & mobile browsers)
    const link = document.createElement('a');
    link.href = launchHref;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // If the browser stays visible & focused after 1800ms, the chosen app is likely not installed
    appSwitchTimerRef.current = window.setTimeout(() => {
      appSwitchTimerRef.current = null;
      if (!leftForUpiAppRef.current && document.visibilityState === 'visible') {
        awaitingReturnRef.current = false;
        setLaunchingApp(false);
        setAppLaunchWarning({
          appId: appOption.id,
          appName: appOption.name,
          message: `${appOption.name} does not appear to be installed on this phone. Please choose another available UPI app below or scan the exact-amount QR code.`,
        });
      }
    }, 1800);
  }

  async function handleCopyUpiId() {
    if (!qrRequest?.recipientUpiId || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(qrRequest.recipientUpiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  }

  async function handleGatewayAutoPay() {
    if (!qrRequest || gatewayBusy) return;
    setError(null);
    setGatewayBusy(true);
    try {
      const order = await apiRequest<{
        orderId: string;
        amountRupees: number;
        amountPaise: number;
        currency: string;
        keyId: string;
        requestRef: string;
        coachingName: string;
        studentName: string;
        studentCode: string;
        parentMobile: string;
      }>('/api/parent/payments/gateway/order', {
        method: 'POST',
        token,
        body: {
          studentId: student.id,
          amount: qrRequest.requestedAmount,
          requestRef: qrRequest.requestRef,
        },
      });

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setError('Could not load Razorpay Checkout script. Please pay via your UPI app and submit UTR.');
        setGatewayBusy(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        name: order.coachingName || instituteName || 'Siddhant Mathematics Class',
        description: `Fee Payment · ${order.studentName} (${order.studentCode})`,
        order_id: order.orderId,
        prefill: {
          contact: order.parentMobile,
        },
        method: {
          upi: true,
        },
        theme: { color: '#1e1b4b' },
        handler: async (resp: {
          razorpay_order_id?: string;
          razorpay_payment_id?: string;
          razorpay_signature?: string;
        }) => {
          try {
            const verified = await apiRequest<{
              payment: {
                receiptNo: string;
                amount: number;
                utrNumber: string | null;
                paymentMethod: string;
              };
              balanceAfter: number;
            }>('/api/parent/payments/gateway/verify', {
              method: 'POST',
              token,
              body: {
                studentId: student.id,
                razorpayOrderId: resp.razorpay_order_id,
                razorpayPaymentId: resp.razorpay_payment_id,
                razorpaySignature: resp.razorpay_signature,
                expectedAmount: qrRequest.requestedAmount,
                requestRef: qrRequest.requestRef,
                paymentApp: selectedApp,
              },
            });
            setSubmittedRecord({
              receiptNo: verified.payment.receiptNo,
              amount: Number(verified.payment.amount),
              utrNumber: verified.payment.utrNumber,
              requestRef: qrRequest.requestRef,
              paymentMethod: verified.payment.paymentMethod,
              balanceAfter: verified.balanceAfter,
            });
            setStatusMode('gateway_verified');
            setStep('status');
            onSubmitted();
          } catch (verifyErr: any) {
            setError(
              verifyErr?.message ||
                'Gateway verification did not complete. Remaining fee balance was not reduced.'
            );
            setStatusMode('failed_cancelled');
            setStep('status');
          } finally {
            setGatewayBusy(false);
          }
        },
        modal: {
          ondismiss: () => {
            setGatewayBusy(false);
            setStatusMode('failed_cancelled');
            setStep('status');
          },
        },
      });

      rzp.on('payment.failed', () => {
        setGatewayBusy(false);
        setStatusMode('failed_cancelled');
        setStep('status');
      });

      rzp.open();
    } catch (err: any) {
      setError(err?.message || 'Unable to start automatic gateway checkout.');
      setGatewayBusy(false);
    }
  }

  async function handleSubmitUtr(e: FormEvent) {
    e.preventDefault();
    if (submittingUtr || !qrRequest) return;
    setError(null);

    const check = validatePartialPaymentRequest({
      amount: qrRequest.requestedAmount,
      totalCourseFee: student.feeSummary.totalFeeDue,
      currentTotalPaid: student.feeSummary.totalFeePaid,
      paymentDate,
      allowExcess: false,
    });
    if (!check.ok || !check.amount) {
      setError(check.error || 'Payment amount exceeds remaining fee.');
      return;
    }

    const cleanUtr = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{6,36}$/.test(cleanUtr)) {
      setError('Please enter a valid UPI Transaction Reference / UTR number (6–36 letters or digits).');
      return;
    }

    setSubmittingUtr(true);
    try {
      const res = await apiRequest<{
        payment: {
          receiptNo: string;
          amount: number;
          utrNumber: string | null;
          paymentMethod: string;
        };
        message: string;
      }>('/api/parent/payments', {
        method: 'POST',
        token,
        body: {
          studentId: student.id,
          amount: qrRequest.requestedAmount,
          paymentDate,
          paymentApp: selectedApp,
          utrNumber: cleanUtr,
          requestRef: qrRequest.requestRef,
          idempotencyKey,
          notes,
        },
      });

      setSubmittedRecord({
        receiptNo: res.payment.receiptNo,
        amount: Number(res.payment.amount),
        utrNumber: res.payment.utrNumber,
        requestRef: qrRequest.requestRef,
        paymentMethod: res.payment.paymentMethod,
      });
      setIdempotencyKey(createClientIdempotencyKey('parent'));
      setStatusMode('submitted_pending');
      setStep('status');
      onSubmitted();
    } catch (err: any) {
      setError(err?.message || 'भुगतान विवरण भेजने में त्रुटि हुई।');
    } finally {
      setSubmittingUtr(false);
    }
  }

  const qrImageSrc = qrRequest?.qrDataUrl || qrRequest?.qrImageUrl || null;
  const coachingLabel = qrRequest?.coachingName || instituteName || 'Siddhant Mathematics Class';
  const otherUpiApps = UPI_PAYMENT_APPS.filter((a) => a.id !== appLaunchWarning?.appId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-payment-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="w-full sm:max-w-[840px] bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl overflow-hidden my-0 sm:my-auto max-h-[94dvh] flex flex-col">
        {/* Compact Modal Header */}
        <div className="px-4 sm:px-6 py-4 bg-indigo-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {step !== 'amount' && statusMode !== 'submitted_pending' && statusMode !== 'gateway_verified' && (
              <button
                type="button"
                onClick={handleBackToAmountSelection}
                aria-label="Back to amount selection"
                className="min-h-[40px] min-w-[40px] -ml-1.5 rounded-xl hover:bg-white/10 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <h2
                id="upi-payment-modal-title"
                className="text-base sm:text-lg font-bold tracking-tight truncate"
              >
                {step === 'amount'
                  ? 'Pay Coaching Fees via UPI'
                  : step === 'method'
                    ? 'Choose UPI Payment App'
                    : 'Payment Status & Verification'}
              </h2>
              <p className="text-xs text-indigo-200 truncate">
                {coachingLabel} · {student.studentName} ({student.studentCode})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t(language, 'cancelBtn')}
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean 3-step Progress Indicator */}
        {remainingFee > 0 && (
          <div className="px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs shrink-0">
            <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto">
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'amount'
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                1. Amount
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'method'
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : step === 'status'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                2. UPI App
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span
                className={`font-semibold whitespace-nowrap ${
                  step === 'status'
                    ? 'text-indigo-700 dark:text-indigo-300'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                3. Status & Verify
              </span>
            </div>
            <div className="font-mono-num tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 pl-2">
              Due:{' '}
              <strong className="text-red-700 dark:text-red-400">
                ₹{remainingFee.toLocaleString('en-IN')}
              </strong>
            </div>
          </div>
        )}

        {/* Scrollable Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {remainingFee <= 0 ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-extrabold text-slate-950 dark:text-white">
                सभी बकाया फीस जमा हो चुकी है (Remaining Fee: ₹0)
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                {student.studentName} has ₹0 remaining balance. No additional payment is required right now.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : step === 'amount' ? (
            /* STEP 1: Select Fee Amount (Presets + Owner-Configured Monthly/Full + Custom) */
            <div className="space-y-5">
              {/* Student Fee Summary Strip */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4 p-3.5 sm:p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Total Fee</p>
                  <p className="text-sm sm:text-lg font-mono-num tabular-nums font-bold text-slate-900 dark:text-white">
                    ₹{student.feeSummary.totalFeeDue.toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Paid Verified</p>
                  <p className="text-sm sm:text-lg font-mono-num tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    ₹{student.feeSummary.totalFeePaid.toLocaleString('en-IN')}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                    {t(language, 'remainingFee')}
                  </p>
                  <p className="text-sm sm:text-lg font-mono-num tabular-nums font-extrabold text-red-700 dark:text-red-400">
                    ₹{remainingFee.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 font-medium"
                >
                  {error}
                </div>
              )}

              {/* Quick Fee Amount Selection Grid */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Select Fee Amount to Pay
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Tap an amount to choose UPI app
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {availablePresets.map((preset, idx) => {
                    const isSelected = amountInput === String(preset.amount);
                    const isLastFull = preset.tag === 'full' && idx === availablePresets.length - 1;
                    const mobileSpan = isLastFull && availablePresets.length % 2 === 1 ? 'col-span-2' : '';
                    const desktopSpan =
                      isLastFull && availablePresets.length % 3 === 1
                        ? 'sm:col-span-3'
                        : isLastFull && availablePresets.length % 3 === 2
                          ? 'sm:col-span-2'
                          : 'sm:col-span-1';
                    return (
                      <button
                        key={preset.amount}
                        type="button"
                        disabled={generatingRequest}
                        onClick={() => void requestPaymentForAmount(preset.amount)}
                        className={`min-h-[68px] p-3.5 rounded-xl border text-left transition-all cursor-pointer flex ${
                          isLastFull && availablePresets.length % 3 === 1
                            ? 'flex-row items-center justify-between'
                            : 'flex-col justify-between'
                        } gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 disabled:opacity-60 ${mobileSpan} ${desktopSpan} ${
                          isSelected
                            ? 'border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 dark:border-indigo-500'
                            : preset.tag === 'full'
                              ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 hover:border-indigo-600'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-indigo-400 dark:hover:border-indigo-600'
                        }`}
                      >
                        <span className="text-lg sm:text-xl font-mono-num tabular-nums font-extrabold text-slate-950 dark:text-white">
                          ₹{preset.amount.toLocaleString('en-IN')}
                        </span>
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
                          {preset.tag === 'full'
                            ? preset.label
                            : preset.tag === 'monthly'
                              ? 'Monthly Fee'
                              : 'Quick Fee Option'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Divider */}
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Or enter another exact amount
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              {/* Custom Amount Input Form */}
              <form onSubmit={handleCustomAmountContinue} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor="upi-custom-amount"
                      className="block text-sm font-bold text-slate-900 dark:text-white mb-1.5"
                    >
                      {t(language, 'enterAmountLabel')} (Max ₹{remainingFee.toLocaleString('en-IN')})
                    </label>
                    <input
                      id="upi-custom-amount"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={remainingFee}
                      step={1}
                      placeholder="Enter exact ₹ amount"
                      value={amountInput}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        setError(null);
                      }}
                      className="w-full min-h-[48px] px-4 py-2.5 text-base font-mono-num tabular-nums font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={
                      generatingRequest ||
                      !amountInput.trim() ||
                      (liveValidation != null && !liveValidation.ok)
                    }
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {generatingRequest ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Preparing UPI...</span>
                      </>
                    ) : (
                      <span>Continue to UPI Apps</span>
                    )}
                  </button>
                </div>

                {liveValidation && (
                  <div
                    role={liveValidation.ok ? undefined : 'alert'}
                    className={`p-3 rounded-xl border text-xs font-mono-num ${
                      liveValidation.ok
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                        : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {liveValidation.ok ? (
                      <span>
                        Exact payment request for{' '}
                        <strong>₹{liveValidation.amount?.toLocaleString('en-IN')}</strong> · Remaining
                        after verification:{' '}
                        <strong>₹{liveValidation.projectedRemainingFee?.toLocaleString('en-IN')}</strong>
                      </span>
                    ) : (
                      <span>{liveValidation.error}</span>
                    )}
                  </div>
                )}
              </form>

              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <span>
                  Paid directly to <strong>{upiAccountName || 'GUDDU SIR'}</strong> ({coachingLabel}).
                  Remaining fee updates only after verified payment confirmation.
                </span>
              </p>
            </div>
          ) : step === 'method' && qrRequest ? (
            /* STEP 2: Locked Amount Summary + Payment Method Selection (4 Branded UPI Apps) + Dynamic QR */
            <div className="space-y-5">
              {/* Locked Selected Amount Banner + Clear Back Button */}
              <div className="p-4 rounded-2xl bg-indigo-950 text-white flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs text-indigo-200">
                    <Lock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    <span>Locked Payment Amount · Ref {qrRequest.requestRef}</span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-mono-num tabular-nums font-extrabold">
                    ₹{qrRequest.requestedAmount.toLocaleString('en-IN')}
                  </div>
                  <p className="text-xs text-indigo-200">
                    To {qrRequest.recipientName} ({qrRequest.recipientUpiId}) · After verification due:{' '}
                    <strong className="text-white font-mono-num">
                      ₹{qrRequest.projectedRemainingFee.toLocaleString('en-IN')}
                    </strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleBackToAmountSelection}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Amounts</span>
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 font-medium"
                >
                  {error}
                </div>
              )}

              {/* Responsive 2-column layout on desktop, clean stacked flow on mobile */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                {/* Primary Zone: Payment Method Selection (4 UPI Apps + Launch CTA) */}
                <div className="md:col-span-7 space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      Select Your Preferred UPI App
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Exact amount ₹{qrRequest.requestedAmount.toLocaleString('en-IN')} and unique
                      reference ID are pre-filled automatically.
                    </p>
                  </div>

                  {/* 4 Branded UPI App Selection Cards */}
                  <div
                    role="radiogroup"
                    aria-label="Choose UPI Payment App"
                    className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                  >
                    {UPI_PAYMENT_APPS.map((app) => {
                      const isActive = selectedApp === app.id;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          role="radio"
                          aria-checked={isActive}
                          onClick={() => {
                            setSelectedApp(app.id);
                            setAppLaunchWarning(null);
                            setError(null);
                          }}
                          className={`min-h-[68px] p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                            isActive
                              ? 'border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/60 dark:border-indigo-500'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          <UpiAppLogo appId={app.id} className="w-10 h-10 shrink-0" />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] sm:text-sm font-bold text-slate-950 dark:text-white leading-snug">
                              {app.name}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {app.subtitle}
                            </div>
                          </div>
                          <span
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                              isActive
                                ? 'bg-indigo-700 border-indigo-700 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                            aria-hidden="true"
                          >
                            {isActive && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Primary Action: Launch Selected UPI App */}
                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      disabled={launchingApp || !selectedDeepLink}
                      onClick={() => handleLaunchUpiApp(selectedApp)}
                      className="w-full min-h-[52px] px-5 py-3.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      {launchingApp ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>Opening {selectedAppInfo.shortName}...</span>
                        </>
                      ) : (
                        <>
                          <Smartphone className="w-5 h-5 shrink-0" />
                          <span>
                            Pay ₹{qrRequest.requestedAmount.toLocaleString('en-IN')} via{' '}
                            {selectedAppInfo.shortName}
                          </span>
                          <ExternalLink className="w-4 h-4 shrink-0 opacity-80" />
                        </>
                      )}
                    </button>

                    {/* Optional Gateway Auto-Verification CTA when Razorpay keys are configured on server */}
                    {qrRequest.gatewayConfigured && qrRequest.razorpayKeyId && (
                      <button
                        type="button"
                        disabled={gatewayBusy}
                        onClick={() => void handleGatewayAutoPay()}
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-emerald-900 dark:text-emerald-200 text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        {gatewayBusy ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Connecting Payment Gateway...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4" />
                            <span>Pay & Auto-Verify via Razorpay UPI</span>
                          </>
                        )}
                      </button>
                    )}

                    {/* App Not Installed Fallback Message + Instant App Switcher */}
                    {appLaunchWarning && (
                      <div
                        role="alert"
                        className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2.5"
                      >
                        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-200">
                          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          <p className="leading-relaxed">{appLaunchWarning.message}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {otherUpiApps.map((alt) => (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => handleLaunchUpiApp(alt.id)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-100 dark:hover:bg-amber-950 text-xs font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <UpiAppLogo appId={alt.id} className="w-4 h-4" />
                              <span>Try {alt.shortName}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Direct button to open Payment Status & UTR Verification Screen */}
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setStatusMode('awaiting_verification');
                        setStep('status');
                      }}
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold transition-colors cursor-pointer"
                    >
                      Already Paid? Check Payment Status & Submit UTR
                    </button>
                  </div>
                </div>

                {/* Secondary Zone: Exact-Amount Dynamic UPI QR Scanner + Verified Payment Details */}
                <div className="md:col-span-5 space-y-3">
                  <div className="md:hidden">
                    <button
                      type="button"
                      onClick={() => setShowQrOnMobile((prev) => !prev)}
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span>
                        {showQrOnMobile
                          ? 'Hide Exact-Amount UPI QR Code'
                          : 'Or Scan Exact-Amount UPI QR Code'}
                      </span>
                    </button>
                  </div>

                  <div
                    className={`${
                      showQrOnMobile ? 'flex' : 'hidden md:flex'
                    } flex-col items-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800`}
                  >
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2.5 text-center">
                      Scan with PhonePe, GPay, Paytm or any UPI App
                    </p>
                    <div className="w-full max-w-[205px] bg-white rounded-xl border border-slate-200 p-2.5">
                      {qrImageSrc && (
                        <img
                          src={qrImageSrc}
                          alt={`Dynamic UPI QR Code for ₹${qrRequest.requestedAmount} to ${qrRequest.recipientName}`}
                          className="w-full h-auto rounded-lg object-contain"
                        />
                      )}
                      <div className="mt-2 pt-1.5 border-t border-slate-100 text-center">
                        <p className="text-[11px] font-medium text-slate-500">Exact Amount in QR</p>
                        <p className="text-lg font-mono-num tabular-nums font-extrabold text-indigo-950">
                          ₹{qrRequest.requestedAmount.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Verified UPI Payment Details (Coaching Name, UPI ID, Recipient, Ref ID) */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Coaching</span>
                      <span className="font-bold text-slate-900 dark:text-white text-right truncate">
                        {coachingLabel}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">UPI ID</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                          {qrRequest.recipientUpiId}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyUpiId()}
                          aria-label="Copy Coaching UPI ID"
                          className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
                        >
                          {copiedUpi ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Recipient</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {qrRequest.recipientName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Ref ID</span>
                      <span className="font-mono-num font-semibold text-indigo-700 dark:text-indigo-300">
                        {qrRequest.requestRef}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 3: Honest Payment Status & Verification Screen (NEVER fakes success!) */
            qrRequest && (
              <div className="space-y-5">
                {statusMode === 'gateway_verified' && submittedRecord ? (
                  <div className="py-5 text-center space-y-4">
                    <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-9 h-9" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xl font-extrabold text-slate-950 dark:text-white">
                        Payment Verified & Balance Updated
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        Verified by payment gateway for{' '}
                        <strong className="font-mono-num">
                          ₹{submittedRecord.amount.toLocaleString('en-IN')}
                        </strong>
                      </p>
                    </div>
                    <div className="max-w-md mx-auto p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs sm:text-sm space-y-1.5 text-left">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-400">Receipt No</span>
                        <strong className="font-mono-num text-slate-950 dark:text-white">
                          {submittedRecord.receiptNo}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-600 dark:text-slate-400">Amount Verified</span>
                        <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                          ₹{submittedRecord.amount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      {submittedRecord.balanceAfter != null && (
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-600 dark:text-slate-400">New Remaining Fee</span>
                          <strong className="font-mono-num text-slate-950 dark:text-white">
                            ₹{submittedRecord.balanceAfter.toLocaleString('en-IN')}
                          </strong>
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[48px] px-8 py-3 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white font-bold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                ) : statusMode === 'submitted_pending' && submittedRecord ? (
                  <div className="py-5 text-center space-y-4">
                    <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto">
                      <Clock className="w-9 h-9" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xl font-extrabold text-slate-950 dark:text-white">
                        Payment Submitted — Pending Owner Verification
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                        Your UPI payment details have been recorded as <strong>Pending</strong>.
                        Remaining fee balance has <strong>not</strong> been reduced yet.
                      </p>
                    </div>

                    <div className="max-w-md mx-auto p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm space-y-1.5 text-left">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Transaction ID</span>
                        <strong className="font-mono-num text-slate-950 dark:text-white">
                          {submittedRecord.receiptNo}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Payment Method</span>
                        <strong className="text-slate-950 dark:text-white">
                          {submittedRecord.paymentMethod}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Requested Amount</span>
                        <strong className="font-mono-num text-slate-950 dark:text-white">
                          ₹{submittedRecord.amount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">UPI UTR / Ref</span>
                        <strong className="font-mono-num text-slate-950 dark:text-white">
                          {submittedRecord.utrNumber}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400">Current Remaining Fee</span>
                        <strong className="font-mono-num text-red-700 dark:text-red-400">
                          ₹{remainingFee.toLocaleString('en-IN')} (Unchanged)
                        </strong>
                      </div>
                    </div>

                    <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl p-3.5 max-w-md mx-auto leading-relaxed">
                      The Owner will verify that ₹{submittedRecord.amount.toLocaleString('en-IN')} was
                      received in the coaching Bank/UPI account before reducing your remaining fee.
                    </p>

                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-[48px] px-8 py-3 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white font-bold cursor-pointer"
                    >
                      OK, Back to Dashboard
                    </button>
                  </div>
                ) : statusMode === 'failed_cancelled' ? (
                  <div className="py-5 text-center space-y-4">
                    <div className="w-16 h-16 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 flex items-center justify-center mx-auto">
                      <XCircle className="w-9 h-9" />
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-xl font-extrabold text-slate-950 dark:text-white">
                        Payment Not Completed / Cancelled
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                        No amount was deducted from your fee record. Your remaining fee is still{' '}
                        <strong className="font-mono-num text-red-700 dark:text-red-400">
                          ₹{remainingFee.toLocaleString('en-IN')}
                        </strong>
                        .
                      </p>
                    </div>
                    {error && (
                      <p className="text-xs text-red-700 dark:text-red-300 max-w-md mx-auto">{error}</p>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setStep('method');
                        }}
                        className="min-h-[46px] px-5 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
                      >
                        Try Another UPI App
                      </button>
                      <button
                        type="button"
                        onClick={handleBackToAmountSelection}
                        className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-sm font-bold cursor-pointer"
                      >
                        Back to Amount Selection
                      </button>
                    </div>
                  </div>
                ) : (
                  /* Default Step 3 state: Awaiting Verification (Pending) — NEVER auto-marked successful */
                  <form onSubmit={handleSubmitUtr} className="space-y-4">
                    <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-start gap-3">
                      <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs sm:text-sm">
                        <p className="font-extrabold text-amber-950 dark:text-amber-200">
                          Payment Status: Awaiting Verification (Pending)
                        </p>
                        <p className="text-amber-900 dark:text-amber-300 leading-relaxed">
                          Returning from {selectedAppInfo.name} does not automatically confirm payment.
                          Your remaining fee stays{' '}
                          <strong className="font-mono-num">
                            ₹{remainingFee.toLocaleString('en-IN')}
                          </strong>{' '}
                          until the Owner verifies your UPI transaction reference (UTR).
                        </p>
                      </div>
                    </div>

                    {/* Locked Payment Summary */}
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Selected App</span>
                        <strong className="text-slate-900 dark:text-white">
                          {selectedAppInfo.shortName}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Exact Amount</span>
                        <strong className="font-mono-num text-slate-900 dark:text-white">
                          ₹{qrRequest.requestedAmount.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Request Ref</span>
                        <strong className="font-mono-num text-indigo-700 dark:text-indigo-300">
                          {qrRequest.requestRef}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Remaining Fee</span>
                        <strong className="font-mono-num text-red-700 dark:text-red-400">
                          ₹{remainingFee.toLocaleString('en-IN')}
                        </strong>
                      </div>
                    </div>

                    {error && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 font-medium"
                      >
                        {error}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div>
                        <label
                          htmlFor="upi-locked-amount"
                          className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Locked Payment Amount (₹)
                        </label>
                        <input
                          id="upi-locked-amount"
                          type="text"
                          readOnly
                          value={`₹${qrRequest.requestedAmount.toLocaleString('en-IN')}`}
                          className="w-full min-h-[46px] px-3.5 py-2.5 text-base font-mono-num font-extrabold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-950 dark:text-white"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="upi-payment-date"
                          className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          {t(language, 'date')}
                        </label>
                        <input
                          id="upi-payment-date"
                          type="date"
                          required
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                          className="w-full min-h-[46px] px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="upi-utr-number"
                        className="block text-sm font-bold text-slate-900 dark:text-white mb-1.5"
                      >
                        {t(language, 'enterUtrLabel')}
                      </label>
                      <input
                        id="upi-utr-number"
                        type="text"
                        required
                        minLength={6}
                        maxLength={36}
                        value={utrNumber}
                        onChange={(e) =>
                          setUtrNumber(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase())
                        }
                        placeholder={t(language, 'utrPlaceholder')}
                        className="w-full min-h-[48px] px-4 py-3 text-base font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="upi-notes"
                        className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1"
                      >
                        Note (Optional / वैकल्पिक टिप्पणी)
                      </label>
                      <input
                        id="upi-notes"
                        type="text"
                        maxLength={200}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="e.g. Monthly fee installment"
                        className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                      <span>{qrRequest.limitationNotice}</span>
                    </div>

                    <button
                      type="submit"
                      disabled={submittingUtr || utrNumber.trim().length < 6}
                      className="w-full min-h-[52px] py-3.5 px-5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-60 text-white text-base font-bold transition-colors cursor-pointer"
                    >
                      {submittingUtr ? 'Submitting...' : t(language, 'submitPaymentBtn')}
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep('method')}
                        className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to UPI Apps</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setStatusMode('failed_cancelled');
                        }}
                        className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        Payment Failed or Cancelled
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
