import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Info,
  Loader2,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  StudentDeletePreviewResponse,
  StudentDeleteResultResponse,
  StudentWithSummary,
} from '../types';
import { apiRequest } from '../utils/api';
import {
  BACKUP_RETENTION_POLICY_NOTICE,
  validateStudentDeletionConfirmation,
} from '../utils/studentDeletion';

interface DeleteStudentModalProps {
  student: StudentWithSummary;
  token: string;
  onClose: () => void;
  onDeleted: (result: StudentDeleteResultResponse) => void;
}

export function DeleteStudentModal({
  student,
  token,
  onClose,
  onDeleted,
}: DeleteStudentModalProps) {
  const [preview, setPreview] = useState<StudentDeletePreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [deletePaymentHistory, setDeletePaymentHistory] = useState(true);
  const [acknowledgedIrreversible, setAcknowledgedIrreversible] = useState(false);
  const [typedStudentCode, setTypedStudentCode] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingPreview(true);
    setError(null);
    apiRequest<StudentDeletePreviewResponse>(`/api/owner/students/${student.id}/delete-preview`, {
      token,
    })
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch((err: any) => {
        if (active) {
          setError(err?.message || 'Could not inspect associated student records.');
        }
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [student.id, token]);

  const confirmationCheck = validateStudentDeletionConfirmation({
    expectedStudentCode: student.studentCode,
    typedConfirmation: typedStudentCode,
    acknowledgedIrreversible,
  });

  async function handleConfirmDelete() {
    if (!confirmationCheck.valid || deleting) {
      setError(confirmationCheck.error || 'Please complete confirmation before deleting.');
      return;
    }

    setError(null);
    setDeleting(true);
    try {
      const result = await apiRequest<StudentDeleteResultResponse>(
        `/api/owner/students/${student.id}`,
        {
          method: 'DELETE',
          token,
          body: {
            confirmStudentCode: typedStudentCode.trim(),
            acknowledgedIrreversible: true,
            deletePaymentHistory,
          },
        }
      );
      onDeleted(result);
    } catch (err: any) {
      setError(err?.message || 'Failed to permanently delete student.');
      setDeleting(false);
    }
  }

  const counts = preview?.counts;
  const sharedSiblingCount = counts?.siblingStudentsSharingMobile ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-student-modal-title"
      className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/70 rounded-2xl overflow-hidden my-auto shadow-2xl">
        {/* Danger Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-red-700 via-red-800 to-rose-900 text-white flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-red-100">
                Permanent Admin Action
              </p>
              <h2 id="delete-student-modal-title" className="text-base sm:text-lg font-extrabold leading-snug">
                Are you sure you want to permanently delete this student?
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Cancel deletion"
            className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Target Student Identity Banner */}
          <div className="p-4 rounded-xl bg-red-50/90 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt={student.studentName}
                  className="w-11 h-11 rounded-xl object-cover border border-red-300 dark:border-red-800 shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-red-600/15 text-red-700 dark:text-red-300 font-extrabold text-sm flex items-center justify-center shrink-0">
                  {student.studentName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-950 dark:text-white truncate">
                  {student.studentName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  S/o {student.fatherName} · {student.className} · {student.village}
                </p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="inline-block px-2.5 py-1 rounded-lg bg-red-600 text-white font-mono-num text-xs font-extrabold">
                ID: {student.studentCode}
              </span>
              <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-1">
                +91 {student.parentMobile}
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-300 dark:border-red-800 text-xs sm:text-sm text-red-800 dark:text-red-200 font-semibold"
            >
              {error}
            </div>
          )}

          {/* Database Impact Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                <span>Records to Be Removed from Active Database</span>
              </h3>
              {loadingPreview && (
                <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Loading impact summary" />
              )}
            </div>

            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-300">
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>Profile, Contact, Village & Admission</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">1</span>
              </li>
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>Uploaded Student Photo</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">
                  {counts ? (counts.hasUploadedPhoto ? '1' : '0') : '—'}
                </span>
              </li>
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>Attendance Records</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">
                  {counts ? counts.attendance : '—'}
                </span>
              </li>
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>Fee Cycles & Adjustments</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">
                  {counts ? counts.feeCycles + counts.feeAdjustments : '—'}
                </span>
              </li>
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>SMS / WhatsApp / Voice Logs</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">
                  {counts ? counts.notifications : '—'}
                </span>
              </li>
              <li className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800">
                <span>Login Account / OTP Records</span>
                <span className="font-mono-num font-bold text-red-600 dark:text-red-400">
                  {counts
                    ? sharedSiblingCount > 0
                      ? 'Kept (Sibling)'
                      : String(counts.otpRecords)
                    : '—'}
                </span>
              </li>
            </ul>

            {sharedSiblingCount > 0 && (
              <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2">
                <Users className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                <span>
                  <strong>Sibling Protection Active:</strong> {sharedSiblingCount} other student record(s) share mobile{' '}
                  <span className="font-mono-num">+91 {student.parentMobile}</span>. Only{' '}
                  <strong>{student.studentName}</strong>&apos;s data will be deleted; sibling records and parent login remain intact.
                </span>
              </div>
            )}
          </div>

          {/* Option for Associated Fee & Payment History */}
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={deletePaymentHistory}
                onChange={(e) => setDeletePaymentHistory(e.target.checked)}
                disabled={deleting}
                className="w-4 h-4 mt-0.5 accent-red-600 shrink-0"
              />
              <div className="text-xs sm:text-sm space-y-1">
                <span className="font-extrabold text-slate-950 dark:text-white block">
                  Also permanently delete associated fee &amp; payment history
                  {counts ? (
                    <span className="font-mono-num font-bold text-amber-800 dark:text-amber-300">
                      {' '}
                      ({counts.payments} transaction{counts.payments === 1 ? '' : 's'} · ₹
                      {counts.verifiedPaymentsTotal.toLocaleString('en-IN')} verified)
                    </span>
                  ) : null}
                </span>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {deletePaymentHistory
                    ? 'All fee payments and receipt rows linked to this student will be completely removed from the active database.'
                    : 'Student profile & personal details will be permanently deleted, while existing payment rows will be anonymized (unlinked with no personal info) so accounting totals remain preserved.'}
                </p>
              </div>
            </label>
          </div>

          {/* Additional 2-Step Permanent Deletion Confirmation */}
          <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-950 p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-extrabold text-red-700 dark:text-red-400">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Additional Confirmation Required</span>
            </div>

            <label className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={acknowledgedIrreversible}
                onChange={(e) => setAcknowledgedIrreversible(e.target.checked)}
                disabled={deleting}
                className="w-4 h-4 mt-0.5 accent-red-600 shrink-0"
              />
              <span>
                I confirm that I want to permanently delete <strong>{student.studentName}</strong> (
                <span className="font-mono-num font-bold">{student.studentCode}</span>) and understand this cannot be undone.
              </span>
            </label>

            <div>
              <label
                htmlFor="confirm-delete-student-code"
                className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Type Student ID{' '}
                <span className="font-mono-num font-extrabold text-red-700 dark:text-red-400 select-all">
                  {student.studentCode}
                </span>{' '}
                to unlock permanent deletion:
              </label>
              <input
                id="confirm-delete-student-code"
                type="text"
                autoComplete="off"
                disabled={deleting}
                value={typedStudentCode}
                onChange={(e) => setTypedStudentCode(e.target.value)}
                placeholder={student.studentCode}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num text-sm font-bold uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-red-500/60"
              />
            </div>
          </div>

          {/* Backup Retention Policy Notice */}
          <div className="p-3 rounded-xl bg-slate-100/90 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span>{preview?.backupRetentionNotice || BACKUP_RETENTION_POLICY_NOTICE}</span>
          </div>
        </div>

        {/* Footer Buttons */}
        <div className="px-5 py-4 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={!confirmationCheck.valid || deleting || loadingPreview}
            className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:bg-red-400/60 dark:disabled:bg-red-950/80 disabled:text-red-100/70 disabled:cursor-not-allowed text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm cursor-pointer transition-colors"
          >
            {deleting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Deleting Permanently...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                <span>Permanently Delete</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
