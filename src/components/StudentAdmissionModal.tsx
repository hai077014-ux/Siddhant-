import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Loader2, Trash2, Upload, X } from 'lucide-react';
import type { NotificationItem, StudentWithSummary } from '../types';
import {
  compressStudentPhotoFile,
  formatBytesLabel,
  validateAdmissionDraft,
} from '../utils/admissionPerformance';
import { apiRequest } from '../utils/api';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';

export interface StudentAdmissionSaveResult {
  isEdit: boolean;
  student: StudentWithSummary;
  admissionSms?: NotificationItem | null;
  admissionSmsQueued?: boolean;
  pendingPhotoDataUrl?: string | null;
  processingMs?: number;
}

interface StudentAdmissionModalProps {
  token: string;
  language: Language;
  editingStudent?: StudentWithSummary | null;
  onClose: () => void;
  onSaved: (result: StudentAdmissionSaveResult) => void;
  onRequestDelete?: (student: StudentWithSummary) => void;
}

export function StudentAdmissionModal({
  token,
  language,
  editingStudent,
  onClose,
  onSaved,
  onRequestDelete,
}: StudentAdmissionModalProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [studentName, setStudentName] = useState(editingStudent?.studentName || '');
  const [fatherName, setFatherName] = useState(editingStudent?.fatherName || '');
  const [parentMobile, setParentMobile] = useState(editingStudent?.parentMobile || '');
  const [altMobile, setAltMobile] = useState(editingStudent?.altMobile || '');
  const [village, setVillage] = useState(editingStudent?.village || '');
  const [className, setClassName] = useState(editingStudent?.className || '');
  const [monthlyFee, setMonthlyFee] = useState(String(editingStudent?.monthlyFee || 500));
  const [admissionDate, setAdmissionDate] = useState(editingStudent?.admissionDate || todayIso);
  const [status, setStatus] = useState<'active' | 'inactive'>(editingStudent?.status || 'active');
  const [preferredLanguage, setPreferredLanguage] = useState<Language>(
    editingStudent?.preferredLanguage || 'hi'
  );
  const [callConsent, setCallConsent] = useState(editingStudent?.callConsent ?? true);
  const [photoUrl, setPhotoUrl] = useState<string | null>(editingStudent?.photoUrl || null);
  const [photoChanged, setPhotoChanged] = useState(false);
  const [photoCompressing, setPhotoCompressing] = useState(false);
  const [photoSizeNote, setPhotoSizeNote] = useState<string | null>(null);
  const [feeChangeReason, setFeeChangeReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  async function handlePhotoFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file after error still triggers onChange
    e.target.value = '';
    if (!file) return;

    setError(null);
    setPhotoCompressing(true);
    try {
      const compressed = await compressStudentPhotoFile(file, { maxEdge: 360, quality: 0.78 });
      setPhotoUrl(compressed.dataUrl);
      setPhotoChanged(true);
      setPhotoSizeNote(
        `${formatBytesLabel(compressed.originalBytes)} → ${formatBytesLabel(compressed.compressedBytes)}`
      );
    } catch (err: any) {
      setError(err?.message || 'Could not process the selected photo.');
    } finally {
      setPhotoCompressing(false);
    }
  }

  function handleRemovePhoto() {
    setPhotoUrl(null);
    setPhotoChanged(true);
    setPhotoSizeNote(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current || photoCompressing) return;

    // Instant client-side validation prevents wasted server round-trips
    const validation = validateAdmissionDraft({
      studentName,
      fatherName,
      parentMobile,
      altMobile,
      village,
      className,
      monthlyFee,
      admissionDate,
    });
    if (!validation.ok) {
      setError(validation.error || 'Please fill in all required fields correctly.');
      return;
    }

    submittingRef.current = true;
    setError(null);
    setLoading(true);
    try {
      const hasNewPhotoToUpload = photoChanged && Boolean(photoUrl);

      if (editingStudent) {
        const updatePayload: Record<string, unknown> = {
          studentName: studentName.trim(),
          fatherName: fatherName.trim(),
          parentMobile: validation.normalizedMobile,
          altMobile: validation.normalizedAltMobile || '',
          village: village.trim(),
          className: className.trim(),
          monthlyFee: validation.parsedMonthlyFee,
          admissionDate,
          status,
          preferredLanguage,
          callConsent,
          feeChangeReason: feeChangeReason.trim() || undefined,
        };
        // Only send photoUrl=null when explicitly cleared; never resend unchanged photo bytes
        // and upload newly chosen photos asynchronously so the form saves instantly.
        if (photoChanged && !photoUrl) {
          updatePayload.photoUrl = null;
        }

        const res = await apiRequest<{ student: StudentWithSummary }>(
          `/api/owner/students/${editingStudent.id}`,
          {
            method: 'PUT',
            token,
            body: updatePayload,
            timeoutMs: 15_000,
          }
        );

        onSaved({
          isEdit: true,
          student: res.student,
          pendingPhotoDataUrl: hasNewPhotoToUpload ? photoUrl : null,
        });
      } else {
        // Keep the main admission POST payload tiny (< 1 KB) for instant database save;
        // compressed student photo uploads immediately after in the background without blocking.
        const createPayload = {
          studentName: studentName.trim(),
          fatherName: fatherName.trim(),
          parentMobile: validation.normalizedMobile,
          altMobile: validation.normalizedAltMobile || '',
          village: village.trim(),
          className: className.trim(),
          monthlyFee: validation.parsedMonthlyFee,
          admissionDate,
          status,
          preferredLanguage,
          callConsent,
          photoUrl: null,
        };

        const res = await apiRequest<{
          student: StudentWithSummary;
          admissionSms?: NotificationItem | null;
          admissionSmsQueued?: boolean;
          processingMs?: number;
        }>('/api/owner/students', {
          method: 'POST',
          token,
          body: createPayload,
          timeoutMs: 15_000,
        });

        onSaved({
          isEdit: false,
          student: res.student,
          admissionSms: res.admissionSms ?? null,
          admissionSmsQueued: Boolean(res.admissionSmsQueued),
          pendingPhotoDataUrl: hasNewPhotoToUpload ? photoUrl : null,
          processingMs: res.processingMs,
        });
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not save student. Your entered details are preserved — please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  const feeChanged = editingStudent && Number(monthlyFee) !== editingStudent.monthlyFee;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admission-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-indigo-950 text-white flex items-center justify-between">
          <div>
            <h2 id="admission-modal-title" className="text-lg font-extrabold">
              {editingStudent ? `Edit Student (${editingStudent.studentCode})` : t(language, 'addNewStudent')}
            </h2>
            <p className="text-xs text-indigo-200 mt-0.5">
              Student ID is generated automatically · Billing follows Admission Date
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label={t(language, 'cancelBtn')}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 font-medium"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="adm-name" className="block text-xs font-bold mb-1">
                1. {t(language, 'studentName')} *
              </label>
              <input
                id="adm-name"
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-father" className="block text-xs font-bold mb-1">
                2. {t(language, 'fatherName')} *
              </label>
              <input
                id="adm-father"
                type="text"
                required
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-mobile" className="block text-xs font-bold mb-1">
                3. Parent Mobile Number (10 digits) *
              </label>
              <input
                id="adm-mobile"
                type="tel"
                inputMode="numeric"
                required
                value={parentMobile}
                onChange={(e) => setParentMobile(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-alt-mobile" className="block text-xs font-bold mb-1">
                4. Alternative Mobile (Optional)
              </label>
              <input
                id="adm-alt-mobile"
                type="tel"
                inputMode="numeric"
                value={altMobile}
                onChange={(e) => setAltMobile(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-village" className="block text-xs font-bold mb-1">
                5. {t(language, 'village')} *
              </label>
              <input
                id="adm-village"
                type="text"
                required
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-class" className="block text-xs font-bold mb-1">
                6. {t(language, 'classLabel')} *
              </label>
              <input
                id="adm-class"
                type="text"
                required
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="e.g. Class 10th"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-fee" className="block text-xs font-bold mb-1">
                7. {t(language, 'monthlyFee')} (₹) *
              </label>
              <input
                id="adm-fee"
                type="number"
                inputMode="numeric"
                min={1}
                required
                value={monthlyFee}
                onChange={(e) => setMonthlyFee(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num font-bold rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-date" className="block text-xs font-bold mb-1">
                8. {t(language, 'admissionDate')} *
              </label>
              <input
                id="adm-date"
                type="date"
                required
                value={admissionDate}
                onChange={(e) => setAdmissionDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm font-mono-num rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="adm-lang" className="block text-xs font-bold mb-1">
                Parent Preferred Language (for SMS & AI Calls)
              </label>
              <select
                id="adm-lang"
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as Language)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.nativeLabel} ({opt.subLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="adm-photo" className="block text-xs font-bold">
                  9. Student Photo (Optional)
                </label>
                {photoUrl && !photoCompressing && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              <label className="w-full px-3.5 py-2 text-xs font-semibold rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-between gap-2 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <span className="inline-flex items-center gap-2 min-w-0">
                  {photoCompressing ? (
                    <Loader2 className="w-4 h-4 shrink-0 animate-spin text-indigo-600 dark:text-indigo-400" />
                  ) : (
                    <Upload className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">
                    {photoCompressing
                      ? 'Optimizing photo...'
                      : photoUrl
                      ? photoSizeNote
                        ? `Photo ready (${photoSizeNote})`
                        : 'Photo Attached (Change)'
                      : 'Upload Photo (Auto-compressed)'}
                  </span>
                </span>
                <input
                  id="adm-photo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={photoCompressing || loading}
                  onChange={handlePhotoFile}
                  className="hidden"
                />
                {photoUrl && (
                  <img src={photoUrl} alt="Preview" className="w-7 h-7 rounded-md object-cover shrink-0" />
                )}
              </label>
            </div>
          </div>

          {feeChanged && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                Monthly fee changed from ₹{editingStudent.monthlyFee} to ₹{monthlyFee}. Past fee cycles remain unchanged.
              </p>
              <input
                type="text"
                value={feeChangeReason}
                onChange={(e) => setFeeChangeReason(e.target.value)}
                placeholder="Reason for monthly fee change (recorded in audit trail)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={callConsent}
                onChange={(e) => setCallConsent(e.target.checked)}
                className="w-4 h-4 accent-indigo-700"
              />
              <span>Parent consent for AI Voice & SMS fee reminders</span>
            </label>

            {editingStudent && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xs font-bold text-slate-500">Status:</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="active">{t(language, 'statusActive')}</option>
                  <option value="inactive">{t(language, 'statusInactive')}</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div>
              {editingStudent && onRequestDelete && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onRequestDelete(editingStudent)}
                  aria-label={`Delete ${editingStudent.studentName} (${editingStudent.studentCode})`}
                  className="px-4 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-950/60 dark:hover:bg-red-950 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  <span>Delete Student</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={loading}
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {t(language, 'cancelBtn')}
              </button>
              <button
                type="submit"
                disabled={loading || photoCompressing}
                className="px-6 py-2.5 rounded-xl bg-indigo-900 hover:bg-indigo-800 dark:bg-indigo-600 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {(loading || photoCompressing) && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>
                  {photoCompressing
                    ? 'Optimizing Photo...'
                    : loading
                    ? editingStudent
                      ? 'Saving Changes...'
                      : 'Saving Admission...'
                    : t(language, 'saveBtn')}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface AdjustmentModalProps {
  token: string;
  student: StudentWithSummary;
  onClose: () => void;
  onSaved: () => void;
}

export function FeeAdjustmentModal({ token, student, onClose, onSaved }: AdjustmentModalProps) {
  const [type, setType] = useState<'discount' | 'extra_charge'>('discount');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest(`/api/owner/students/${student.id}/adjustments`, {
        method: 'POST',
        token,
        body: { type, amount: Number(amount), reason },
      });
      onSaved();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save adjustment.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold">Fee Discount / Adjustment — {student.studentName}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <p className="text-sm text-red-700 dark:text-red-400">{error}</p>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setType('discount')}
              className={`py-2.5 rounded-xl text-sm font-bold border cursor-pointer ${
                type === 'discount'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              Fee Discount (-)
            </button>
            <button
              type="button"
              onClick={() => setType('extra_charge')}
              className={`py-2.5 rounded-xl text-sm font-bold border cursor-pointer ${
                type === 'extra_charge'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'border-slate-300 dark:border-slate-700'
              }`}
            >
              Extra Charge (+)
            </button>
          </div>

          <div>
            <label htmlFor="adj-amount" className="block text-xs font-bold mb-1">
              Amount (₹)
            </label>
            <input
              id="adj-amount"
              type="number"
              min={1}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono-num"
            />
          </div>

          <div>
            <label htmlFor="adj-reason" className="block text-xs font-bold mb-1">
              Reason (Saved in Audit History)
            </label>
            <input
              id="adj-reason"
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Sibling discount / Scholarship / Exam notes"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-xl bg-indigo-900 dark:bg-indigo-600 text-white text-sm font-bold cursor-pointer"
            >
              {loading ? '...' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
