import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  Info,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DynamicQrPaymentRequestResponse, StudentWithSummary } from '../types';
import { apiRequest } from '../utils/api';
import { buildDocumentFilename } from '../utils/documentFilename';
import { triggerDataUrlDownload } from '../utils/exporters';
import { validatePartialPaymentRequest } from '../utils/paymentLedger';

interface OwnerFeeQrModalProps {
  student: StudentWithSummary;
  instituteName: string;
  token: string;
  onClose: () => void;
}

export function OwnerFeeQrModal({
  student,
  instituteName,
  token,
  onClose,
}: OwnerFeeQrModalProps) {
  const remainingFee = Math.max(0, student.feeSummary.remainingFee);
  // Never pre-fill a hardcoded amount (e.g. ₹300); Owner chooses exact fee amount dynamically.
  const [amountInput, setAmountInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qrRequest, setQrRequest] = useState<DynamicQrPaymentRequestResponse | null>(null);

  const liveValidation = useMemo(() => {
    if (!amountInput.trim()) return null;
    return validatePartialPaymentRequest({
      amount: amountInput,
      totalCourseFee: student.feeSummary.totalFeeDue,
      currentTotalPaid: student.feeSummary.totalFeePaid,
      allowExcess: false,
    });
  }, [amountInput, student.feeSummary.totalFeeDue, student.feeSummary.totalFeePaid]);

  async function handleGenerateQr(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);

    const check = validatePartialPaymentRequest({
      amount: amountInput,
      totalCourseFee: student.feeSummary.totalFeeDue,
      currentTotalPaid: student.feeSummary.totalFeePaid,
      allowExcess: false,
    });

    if (!check.ok || !check.amount) {
      setError(check.error || 'Please enter a valid amount up to the remaining fee.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<DynamicQrPaymentRequestResponse>(
        `/api/owner/students/${student.id}/qr-request`,
        {
          method: 'POST',
          token,
          body: { amount: check.amount },
        }
      );
      setQrRequest(res);
    } catch (err: any) {
      setError(err?.message || 'Could not generate dynamic UPI QR code.');
    } finally {
      setLoading(false);
    }
  }

  function handleDownloadQr() {
    const src = qrRequest?.qrDataUrl || qrRequest?.qrImageUrl;
    if (!src || !qrRequest) return;
    const filename = buildDocumentFilename({
      schoolName: instituteName,
      documentType: 'Fee QR',
      studentName: student.studentName,
      fallbackStudentIdentifier: student.studentCode,
      date: qrRequest.createdAt || new Date(),
      extension: 'png',
    });
    triggerDataUrlDownload(src, filename);
  }

  const whatsappShareUrl = useMemo(() => {
    if (!qrRequest) return null;
    const phone = `91${student.parentMobile.replace(/\D/g, '').slice(-10)}`;
    const msg =
      `Namaste! ${instituteName} Fee Payment Request for ${student.studentName} (${student.studentCode}).\n` +
      `Exact Amount: ₹${qrRequest.requestedAmount.toLocaleString('en-IN')}\n` +
      `UPI ID: ${qrRequest.recipientUpiId} (${qrRequest.recipientName})\n` +
      `Request Ref: ${qrRequest.requestRef}\n` +
      `Please pay the exact ₹${qrRequest.requestedAmount.toLocaleString('en-IN')} using the Parent Portal QR code and share the UPI UTR number for verification.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }, [qrRequest, instituteName, student.parentMobile, student.studentCode, student.studentName]);

  const qrImageSrc = qrRequest?.qrDataUrl || qrRequest?.qrImageUrl || null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="owner-fee-qr-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto shadow-2xl">
        <div className="px-5 py-4 bg-indigo-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <QrCode className="w-5 h-5 text-amber-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 id="owner-fee-qr-title" className="text-base sm:text-lg font-extrabold truncate">
                Generate Exact-Amount UPI QR — {student.studentName}
              </h3>
              <p className="text-xs text-indigo-200 font-mono-num truncate">
                {student.studentCode} · Remaining Fee: ₹{remainingFee.toLocaleString('en-IN')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR generator"
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {remainingFee <= 0 ? (
            <div className="py-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <p className="text-base font-bold text-slate-950 dark:text-white">
                All due fees are already paid (Remaining Fee: ₹0)
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Payment requests above remaining balance are blocked.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : (
            <>
              <form onSubmit={handleGenerateQr} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1">
                    <label htmlFor="owner-qr-amount" className="block text-xs font-bold mb-1.5">
                      Exact Payment Amount to Encode in QR (₹) — Max ₹{remainingFee.toLocaleString('en-IN')}
                    </label>
                    <input
                      id="owner-qr-amount"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={remainingFee}
                      step={1}
                      required
                      placeholder="Enter exact ₹ amount"
                      value={amountInput}
                      onChange={(e) => {
                        setAmountInput(e.target.value);
                        setError(null);
                      }}
                      className="w-full px-3.5 py-2.5 text-base font-mono-num font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAmountInput(String(remainingFee));
                      setError(null);
                    }}
                    className="px-3.5 py-2.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    Full Remaining (₹{remainingFee.toLocaleString('en-IN')})
                  </button>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {error}
                  </div>
                )}

                {liveValidation && !liveValidation.ok && (
                  <div
                    role="alert"
                    className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                  >
                    {liveValidation.error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !amountInput.trim() || (liveValidation != null && !liveValidation.ok)}
                  className="w-full py-3 px-4 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Generating Exact-Amount QR...</span>
                    </>
                  ) : (
                    <>
                      {qrRequest ? <RefreshCw className="w-4 h-4" /> : <QrCode className="w-4 h-4" />}
                      <span>{qrRequest ? 'Generate New QR for Amount' : 'Generate Exact-Amount UPI QR Code'}</span>
                    </>
                  )}
                </button>
              </form>

              {qrRequest && qrImageSrc && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                  <div className="sm:col-span-5 flex flex-col items-center">
                    <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs w-full max-w-[230px]">
                      <img
                        src={qrImageSrc}
                        alt={`Dynamic UPI QR Code for exactly ₹${qrRequest.requestedAmount}`}
                        className="w-full h-auto rounded-lg"
                      />
                      <div className="mt-2 pt-2 border-t border-slate-100 text-center">
                        <p className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                          Exact QR Amount
                        </p>
                        <p className="text-xl font-mono-num font-extrabold text-indigo-950">
                          ₹{qrRequest.requestedAmount.toLocaleString('en-IN')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="sm:col-span-7 space-y-3 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        {qrRequest.amountLockedByGateway
                          ? `Gateway-Locked Single-Use QR (${qrRequest.gatewayProvider})`
                          : `Dynamic UPI QR Encoded for ₹${qrRequest.requestedAmount.toLocaleString('en-IN')}`}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-1.5 font-mono-num">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 font-sans">Recipient</span>
                        <span className="font-bold text-slate-950 dark:text-white">{qrRequest.recipientName}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 font-sans">UPI ID</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-200">{qrRequest.recipientUpiId}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 font-sans">Request Ref</span>
                        <span className="font-bold text-indigo-700 dark:text-indigo-300">{qrRequest.requestRef}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-500 font-sans">Remaining After Verify</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">
                          ₹{qrRequest.projectedRemainingFee.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{qrRequest.limitationNotice}</span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadQr}
                        className="flex-1 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download QR</span>
                      </button>
                      {whatsappShareUrl && (
                        <a
                          href={whatsappShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold inline-flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Parent</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
