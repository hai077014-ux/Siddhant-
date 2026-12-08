import {
  Calendar,
  CreditCard,
  Download,
  Edit3,
  History,
  IdCard,
  MapPin,
  Phone,
  ShieldAlert,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { StudentWithSummary } from '../types';
import { exportAdmissionFormPdf, exportStudentIdCardPdf } from '../utils/exporters';
import { formatDateDDMMYYYY, type Language } from '../utils/i18n';

interface StudentProfileModalProps {
  student: StudentWithSummary;
  language: Language;
  instituteName?: string;
  ownerName?: string;
  contactPhone?: string;
  contactAddress?: string;
  onClose: () => void;
  onEdit: (student: StudentWithSummary) => void;
  onOpenLedger: (student: StudentWithSummary) => void;
  onRecordPayment: (student: StudentWithSummary) => void;
  onOpenIdCard: (student: StudentWithSummary) => void;
  onRequestDelete: (student: StudentWithSummary) => void;
}

export function StudentProfileModal({
  student,
  instituteName,
  ownerName,
  contactPhone,
  contactAddress,
  onClose,
  onEdit,
  onOpenLedger,
  onRecordPayment,
  onOpenIdCard,
  onRequestDelete,
}: StudentProfileModalProps) {
  const attendanceTotal = student.attendance?.length ?? 0;
  const presentDays = student.attendance?.filter((a) => a.status === 'present').length ?? 0;
  const absentDays = student.attendance?.filter((a) => a.status === 'absent').length ?? 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-profile-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden my-auto shadow-2xl">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-[#070E22] via-[#0B1736] to-[#0D2149] text-white flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {student.photoUrl ? (
              <img
                src={student.photoUrl}
                alt={student.studentName}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-sky-400/50 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0">
                <User className="w-8 h-8 text-sky-300" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 font-mono-num text-xs font-bold">
                  {student.studentCode}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                    student.status === 'active'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'bg-slate-500/20 text-slate-300 border border-slate-400/30'
                  }`}
                >
                  {student.status === 'active' ? 'Active' : 'Inactive'}
                </span>
              </div>
              <h2 id="student-profile-modal-title" className="text-xl font-extrabold mt-1 truncate">
                {student.studentName}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                Father: {student.fatherName} · {student.className}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student profile"
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Personal & Admission Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Parent Mobile</span>
              </p>
              <p className="font-mono-num font-bold text-slate-950 dark:text-white">
                +91 {student.parentMobile}
              </p>
              {student.altMobile && (
                <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                  Alt: +91 {student.altMobile}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Village / Address</span>
              </p>
              <p className="font-bold text-slate-950 dark:text-white">{student.village}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Class: {student.className}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Admission &amp; Monthly Fee</span>
              </p>
              <p className="font-mono-num font-bold text-slate-950 dark:text-white">
                {formatDateDDMMYYYY(student.admissionDate)} · ₹{student.monthlyFee.toLocaleString('en-IN')}/mo
              </p>
              <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                Next Due: {formatDateDDMMYYYY(student.feeSummary.nextDueDate)}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Attendance Summary
              </p>
              <p className="font-mono-num font-bold text-slate-950 dark:text-white">
                {attendanceTotal} Marked Days
              </p>
              <p className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                Present: {presentDays} · Absent: {absentDays}
              </p>
            </div>
          </div>

          {/* Fee KPI Strip */}
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">Total Course Fee</p>
              <p className="text-base sm:text-lg font-mono-num font-extrabold text-slate-950 dark:text-white mt-0.5">
                ₹{student.feeSummary.totalFeeDue.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/50 dark:bg-emerald-950/25">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">Total Paid</p>
              <p className="text-base sm:text-lg font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                ₹{student.feeSummary.totalFeePaid.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/25">
              <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400">Remaining Fee</p>
              <p className="text-base sm:text-lg font-mono-num font-extrabold text-rose-700 dark:text-rose-400 mt-0.5">
                ₹{student.feeSummary.remainingFee.toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onRecordPayment(student)}
              className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Record Payment</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenLedger(student)}
              className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Payment Ledger</span>
            </button>
            <button
              type="button"
              onClick={() => onEdit(student)}
              className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit Profile</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenIdCard(student)}
              className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <IdCard className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ID Card</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportAdmissionFormPdf({
                  student,
                  instituteName,
                  ownerName,
                  contactPhone,
                  contactAddress,
                })
              }
              className="px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Admission Form</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportStudentIdCardPdf({
                  student,
                  instituteName,
                  contactPhone,
                })
              }
              className="px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download ID Card</span>
            </button>
          </div>

          {/* Admin Danger Zone — Delete Student inside Individual Student Profile */}
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-red-700 dark:text-red-400 inline-flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Danger Zone — Permanent Student Removal</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Permanently remove {student.studentName} ({student.studentCode}) and associated active records. Admin confirmation required.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onRequestDelete(student)}
              aria-label={`Delete ${student.studentName} (${student.studentCode})`}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shrink-0 shadow-xs cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete Student</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
